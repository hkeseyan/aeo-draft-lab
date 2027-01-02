// Server side of the keeper rules: reads a Yahoo keeper league's draft (and,
// where the league limits it, its keeper history) so trade and waiver advice can
// say what each player costs to keep next season. Read only. Yahoo access is
// passed in as `read(path)` returning parsed JSON.
import './public/keeper-rules.js';
import './public/next-season-prices.js';
import './public/draft-lean.js';
import { AGE_CURVE } from './dynasty-values.js';
import { NFL_PRODUCTION } from './nfl-production.js';

const Rules = globalThis.KeeperRules;
const CACHE_MS = 24 * 60 * 60 * 1000;
const cacheKey = (id) => `keeperBasis:${id}`;
const playerId = (key) => (/\.p\.(\d+)$/.exec(key || '') || [])[1] || null;
const previousKey = (renew) => { const m = /^(\d+)_(\d+)$/.exec(renew || ''); return m ? `${m[1]}.l.${m[2]}` : ''; };

// Dynasty and redraft leagues get no keeper costs. Hockey has no keeper rules.
export function isKeeperLeague(profile) {
  if (!['nfl', 'nba'].includes(profile?.sport || 'nfl')) return false;
  if (profile.leagueType) return profile.leagueType === 'keeper';
  return !!Rules.LEAGUE_DEFAULTS[profile.id] || profile.maxKeepers > 0 || Object.keys(profile.keeperRules || {}).length > 0;
}

// Who was kept, this season and before it, newest first.
export async function keeperSeasons(read, key, count, { collect, playerRows }) {
  const seasons = [];
  while (key && seasons.length < count) {
    const meta = collect(await read(`league/${key}/metadata`), 'league')[0] || {};
    const ids = new Set();
    const add = (p) => { const id = playerId(p.player_key); if (id) ids.add(id); };
    for (let start = 0; start < 100; start += 25) {
      const rows = playerRows(await read(`league/${key}/players;status=K;start=${start};count=25`));
      rows.forEach(add);
      if (rows.length < 25) break;
    }
    collect(await read(`league/${key}/draftresults`), 'draft_result').filter((p) => String(p.is_keeper || '') === '1').forEach(add);
    seasons.push({ key, season: meta.season || '', keepers: [...ids] });
    key = previousKey(meta.renew);
  }
  return seasons;
}

// The draft that prices next season: this season's, or last season's while a
// renewed league has not drafted yet.
export async function keeperBasis({ kv, profile, key, read, collect, playerRows, now = Date.now() }) {
  const cached = await kv.get(cacheKey(profile.id), { type: 'json' });
  if (cached && cached.leagueKey === key && now - cached.fetchedAt < CACHE_MS) return cached;
  const meta = collect(await read(`league/${key}/metadata`), 'league')[0] || {};
  const predraft = meta.draft_status === 'predraft';
  const priceKey = predraft ? previousKey(meta.renew) : key;
  const basis = { leagueKey: key, priceKey, fetchedAt: now, season: '', picks: {}, years: null, notes: [] };
  const rows = !priceKey || meta.draft_status === 'draft' ? [] :
    collect(await read(`league/${priceKey}/draftresults`), 'draft_result').filter((p) => playerId(p.player_key));
  if (!rows.length) {
    basis.notes.push('This league has not drafted, so there is nothing to price keepers from.');
    return basis;
  }
  basis.season = predraft ? '' : meta.season || '';
  for (const p of rows) {
    const price = p.cost != null && p.cost !== '' && Number.isFinite(Number(p.cost)) ? Number(p.cost) : null;
    basis.picks[playerId(p.player_key)] = { round: Number(p.round) || null, cost: price };
  }
  const max = Rules.rulesFor(profile.id, profile.keeperRules, profile.keeperCostType === 'dollar').maxKeeperSeasons;
  let complete = true;
  if (max) {
    try {
      const seasons = await keeperSeasons(read, priceKey, max, { collect, playerRows });
      if (seasons[0]?.keepers.length) basis.years = Object.fromEntries(Rules.yearsKept(seasons, max));
      else basis.notes.push(`Yahoo listed no keepers for that season, so check the ${max}-season limit by hand.`);
    } catch (e) {
      complete = false;
      basis.notes.push(`The ${max}-season keeper limit was not checked (${e.message}).`);
    }
  }
  // A failed history read is retried next time rather than cached for a day.
  if (complete) await kv.put(cacheKey(profile.id), JSON.stringify(basis));
  return basis;
}

// {cost, canKeep, yearsKept, why, label}, or null when the player can't be priced.
export function playerKeeper(basis, profile, player) {
  const id = playerId(player.key);
  if (!id || !basis || !Object.keys(basis.picks).length) return null;
  const auction = profile.keeperCostType === 'dollar';
  const rules = Rules.rulesFor(profile.id, profile.keeperRules, auction);
  const kept = basis.years ? basis.years[id] || 0 : null;
  const pos = String(player.pos || '').split(/[ ,/]+/)[0].toUpperCase();
  const pick = basis.picks[id] || null;
  // The one rule that turns on position: an undrafted QB can cost more.
  if (!pick && !pos && rules.undraftedQbFirstKeeperCost != null) return null;
  const { cost, why } = Rules.outcome(pick, pos, auction, rules, kept);
  const canKeep = cost !== 'NONE';
  return { cost: canKeep ? cost : null, canKeep, yearsKept: kept, why,
    label: canKeep ? `keep ${auction ? '$' : 'R'}${cost}` : `can't keep: ${why}` };
}

// ---------- Next-season value ----------
// My own price calls for a league, which replace the early estimate.
export const myPricesKey = (leagueId) => `myPrices:${leagueId}`;
export const rosRanksKey = (sport, leagueId) => `rosRanks:${sport}${leagueId ? ':' + leagueId : ''}`;

// The league's own list, else the sport's; basketball falls back to the synced
// Hashtag rest-of-season table, which is in Hashtag's order.
export async function rosRanks(kv, profile, hashtagKey) {
  const sport = profile.sport || 'nfl';
  for (const [key, scope] of [[rosRanksKey(sport, profile.id), 'this league'], [rosRanksKey(sport), 'all ' + sport.toUpperCase() + ' leagues']]) {
    const saved = await kv.get(key, { type: 'json' });
    if (saved?.names?.length) return { names: saved.names, source: 'Pasted ranks', scope, updatedAt: saved.updatedAt };
  }
  const synced = sport === 'nba' && hashtagKey ? await kv.get(hashtagKey, { type: 'json' }) : null;
  return synced?.rows?.length ? { names: synced.rows.map((r) => r.name), source: 'Hashtag rest-of-season', scope: 'all NBA leagues', updatedAt: synced.updatedAt } : null;
}

// What the n-th ranked player costs at auction: the profile's own player values,
// else the prices paid in this league's last draft.
export function auctionCurve(profile, basis, slots) {
  const rows = String(profile.playersCsv || '').split('\n').map((l) => l.split(','));
  const columns = (rows[0] || []).map((c) => c.trim());
  const wanted = ['custom_value', 'fp_value', 'ds_value', 'rotowire_value'].map((c) => columns.indexOf(c)).filter((i) => i >= 0);
  const valued = rows.slice(1).map((r) => {
    const found = wanted.map((i) => Number(r[i])).filter((v) => v > 0);
    return found.length ? found.reduce((a, b) => a + b, 0) / found.length : 0;
  }).filter((v) => v > 0);
  const paid = Object.values(basis?.picks || {}).map((p) => p.cost).filter((v) => v > 0);
  const pick = valued.length >= slots / 2 ? valued : paid.length >= slots / 2 ? paid : null;
  return pick && pick.map(Math.round).sort((a, b) => b - a);
}

// ---------- The season after next ----------
let births;
// What a season's price does a year on, by age: a step up before the position's
// peak, down after it. null when the age isn't known.
function ageStep(name, pos, season) {
  births ||= new Map(Object.values(NFL_PRODUCTION.players).map((p) => [Rules.nameKey(p.name) + '|' + p.pos, Date.parse(p.born || '')]));
  const born = births.get(Rules.nameKey(name) + '|' + pos), curve = AGE_CURVE[pos];
  if (!curve || !Number.isFinite(born)) return null;
  const age = Math.floor((Date.UTC(season, 8, 1) - born) / (365.25 * 864e5));
  return age <= curve.peak ? 1 + curve.rise : 1 - curve.fall;
}
// Basketball ages come from the league's own player list, as of the season its
// pool was built for. A starting guess at the curve, not fitted.
const NBA_AGE = { peak: 27, rise: 0.08, fall: 0.10 };
const NBA_POOL_SEASON = 2026;
function nbaAgeStep(profile, name, season) {
  const [head, ...rows] = String(profile.playersCsv || '').split('\n').map((l) => l.split(','));
  const at = (c) => head.findIndex((h) => h.trim() === c);
  const key = Rules.nameKey(name), nameAt = at('name'), ageAt = at('age');
  const age = Number(rows.find((r) => Rules.nameKey(r[nameAt]) === key)?.[ageAt]);
  if (!(age > 0)) return null;
  return age + season - NBA_POOL_SEASON <= NBA_AGE.peak ? 1 + NBA_AGE.rise : 1 - NBA_AGE.fall;
}
// Surplus the season after next: that price less one more year's increase.
function laterSurplus(profile, name, pos, season, nextPrice, cost) {
  const step = profile.sport === 'nba' ? nbaAgeStep(profile, name, season) : ageStep(name, pos, season);
  if (step == null) return null;
  const rules = Rules.rulesFor(profile.id, profile.keeperRules, true);
  return Math.max(Number(profile.minBid) || 1, Math.round(nextPrice * step)) - (cost + rules.annualIncrease);
}
// The same for a snake league, in rounds saved. His round next season is priced
// on the estimate's curve (worths, best first), aged a year, and turned back into
// a round; keeping him again costs one round earlier. null when he can't be kept
// a second time or his age isn't known.
function laterRounds({ name, pos, season, next, keeper, rules, worths, teams, rounds }) {
  const step = ageStep(name, pos, season), max = rules.maxKeeperSeasons;
  if (step == null || !worths?.length || keeper.cost <= 1) return null;
  if (max && keeper.yearsKept != null && keeper.yearsKept + 2 > max) return null;
  const pick = Math.round((keeper.cost - next - 0.5) * teams);
  const worth = worths[Math.max(0, Math.min(worths.length - 1, pick - 1))] * step;
  const later = worths.filter((w) => w > worth).length + 1;
  return keeper.cost - 1 - Math.min(rounds + 1, Math.ceil(later / teams));
}
const position = (pos) => String(pos || '').split(/[ ,/]+/)[0].toUpperCase();
// {value, next, later} from next season's price; value is what bids and
// verdicts use.
const parts = (next, later) => ({ value: next == null ? null : Rules.keeperTotal(next, later), next, later });

// What a player is worth for the rest of this season, in auction dollars above
// the minimum, or null when the season isn't live or there is nothing to go on.
export function thisSeason({ profile, advice, ranks, now = Date.now() }) {
  const season = Number(advice?.basis?.season);
  if (!ranks || !season || profile.keeperCostType !== 'dollar' || !['nfl', 'nba'].includes(profile.sport || 'nfl')) return null;
  const left = Rules.seasonLeft(season, now, profile.sport);
  const slots = (Number(profile.teams) || 12) * (Number(profile.rounds || profile.rosterSize) || 16);
  const curve = auctionCurve(profile, advice.basis, slots);
  if (!left || !curve) return null;
  const min = Number(profile.minBid) || 1, place = new Map(ranks.names.map((n, i) => [Rules.nameKey(n), i]));
  return (name, pos) => {
    if (['K', 'DEF', 'DST'].includes(position(pos))) return 0;
    const at = place.get(Rules.nameKey(name));
    return at == null ? null : Math.round(Math.max(0, (curve[at] ?? min) - min) * left);
  };
}

// A snake league's early order for next season: the same rule as the keeper
// table, mixed the way the league drafts.
function estimatedOrder(profile, table) {
  const [head, ...rows] = String(profile.playersCsv || '').split('\n').map((l) => l.split(',').map((c) => c.trim()));
  const at = (c) => head.indexOf(c);
  const players = rows.map((r) => ({ name: r[at('name')], pos: r[at('pos')], adp: Number(r[at('adp')]) })).filter((p) => p.name && p.adp > 0);
  if (players.length < 100) return null;
  const slots = Rules.nextSeasonAdp(players, table);
  const sorted = players.map((p, i) => ({ ...p, adp: slots[i] })).sort((a, b) => a.adp - b.adp);
  const lean = profile.draftLean;
  return (lean && lean.teams === (Number(profile.teams) || 12) ? globalThis.DraftLean.order(sorted, lean) : sorted).map((p) => p.name);
}

const PROJECTION_MS = 24 * 60 * 60 * 1000;
// value(player{name, key, pos}) for this league, or null when it can't be had.
export async function keeperValuer({ kv, profile, advice, ranks, teamRosters, now = Date.now() }) {
  // A league with an early price estimate for next season is judged on that, so
  // bids and verdicts agree with its Keep / Close / Drop call.
  const table = Rules.priceTable(globalThis.NextSeasonPrices, profile?.id, new Date(now).toISOString().slice(0, 10));
  if (table) {
    const { season, asOf } = globalThis.NextSeasonPrices;
    const mine = (await kv?.get(myPricesKey(profile.id), { type: 'json' }))?.prices;
    const price = (name, keeper, pos) => {
      if (!keeper?.canKeep) return parts(0, null);
      const at = position(pos);
      const range = Rules.priceRange(table, name, at, mine);
      // The estimate covers skill players; kickers and defences go for the minimum.
      if (!range && ['K', 'DEF', 'DST'].includes(at)) return parts((Number(profile.minBid) || 1) - keeper.cost, null);
      if (!range) return parts(null, null);
      const mid = Math.round((range[0] + range[1]) / 2);
      return parts(mid - keeper.cost, laterSurplus(profile, name, at, season + 1, mid, keeper.cost));
    };
    const calls = Object.keys(mine || {}).length ? ', with your price calls' : '';
    return { from: { source: `the ${season} price estimate, middle of each range${calls}`, date: asOf },
      parts: price, value: (name, keeper, pos) => price(name, keeper, pos).value };
  }
  // A snake league is ordered by the early estimate too, ahead of pasted ranks,
  // and my own round calls beat it.
  let calls = null, callsAt = '', worths = null;
  if (profile?.keeperCostType === 'round' && (profile.sport || 'nfl') === 'nfl') {
    const data = globalThis.NextSeasonPrices;
    const table = Rules.priceTable(data, Rules.estimateLeague(profile.superflex), new Date(now).toISOString().slice(0, 10));
    const names = table && estimatedOrder(profile, table);
    if (names) {
      if ((profile.sport || 'nfl') === 'nfl') worths = Object.values(table).map((r) => (r[0] + r[1]) / 2).sort((a, b) => b - a);
      ranks = { names, updatedAt: data.asOf, source: `the early ${data.season} draft estimate` };
      const mine = await kv?.get(myPricesKey(profile.id), { type: 'json' });
      calls = mine?.prices || null;
      callsAt = mine?.updatedAt || '';
    }
  }
  if (!ranks) return { why: 'No rest-of-season ranks are loaded. Paste them in Waiver Lab.' };
  if (!advice?.basis || !Object.keys(advice.basis.picks).length) return { why: 'Keeper costs are not available.' };
  const auction = profile.keeperCostType === 'dollar';
  const teams = Number(profile.teams) || 12, rounds = Number(profile.rounds || profile.rosterSize) || 16;
  const curve = auction ? auctionCurve(profile, advice.basis, teams * rounds) : [];
  if (!curve) return { why: 'No auction values to price players with.' };
  const options = { names: ranks.names, teams, rounds, auction, curve, minBid: Number(profile.minBid) || 1, calls };
  const rules = Rules.rulesFor(profile.id, profile.keeperRules, auction);
  // Other teams' rosters take one Yahoo read each, so their likely keepers are
  // worked out once a day, and again when new ranks are saved.
  const key = `keeperProjection:${profile.id}`;
  let saved = await kv.get(key, { type: 'json' });
  if (!saved || saved.ranksAt !== ranks.updatedAt || saved.callsAt !== callsAt || saved.leagueKey !== advice.basis.leagueKey || now - saved.at >= PROJECTION_MS) {
    const lists = (await teamRosters()).map((team) => team.players.map((p) => {
      const keep = advice.player({ key: p.player_key, pos: p.pos });
      return keep?.canKeep && !Rules.neverKept(rules, p.pos) ? { name: p.name, cost: keep.cost } : null;
    }).filter(Boolean));
    saved = { at: now, ranksAt: ranks.updatedAt, callsAt, leagueKey: advice.basis.leagueKey, kept: Rules.projectKept(lists, profile.maxKeepers, options) };
    await kv.put(key, JSON.stringify(saved));
  }
  const value = Rules.nextSeasonValue({ ...options, kept: saved.kept });
  const upcoming = (Number(advice.basis.season) || new Date(now).getUTCFullYear()) + 1;
  const price = (name, keeper, pos) => {
    if (!keeper?.canKeep || Rules.neverKept(rules, pos)) return parts(0, null);
    const next = value({ name, cost: keeper.cost });
    if (next == null) return parts(null, null);
    return parts(next, auction
      ? laterSurplus(profile, name, position(pos), upcoming + 1, next + keeper.cost, keeper.cost)
      : laterRounds({ name, pos: position(pos), season: upcoming + 1, next, keeper, rules, worths, teams, rounds }));
  };
  return { from: { source: ranks.source + (Object.keys(calls || {}).length ? ', with your round calls' : ''), date: String(ranks.updatedAt || '').slice(0, 10) },
    parts: price, value: (name, keeper, pos) => price(name, keeper, pos).value };
}

// A player saving this much is worth keeping (dollars, or rounds).
const HOLD_FLOOR = { dollar: 3, round: 1 };
// Where the team sits: contending (the default) or rebuilding ('out').
export const stanceKey = (leagueId) => `teamStance:${leagueId}`;
const SOFT_KEEPERS = 2;
// How much each part counts in what losing a player would cost this team. All
// three are compared within my own roster, so no league-wide cut-off is needed.
const DROP_WEIGHTS = {
  contending: { now: 1, fit: 0.5, keep: 0.35 },
  out: { now: 0.5, fit: 0.25, keep: 1 }
};
const spread = (values) => {
  const mean = values.reduce((a, b) => a + b, 0) / (values.length || 1);
  const sd = Math.sqrt(values.reduce((a, b) => a + (b - mean) ** 2, 0) / (values.length || 1));
  return (v) => (sd ? (v - mean) / sd : 0);
};

// Who on my roster waiver advice won't offer as the drop.
// - Players are ranked against each other: rest-of-season value, what they add
//   in the roto categories still in play (`fit`, name -> score), and keeper
//   value, weighted by contending or rebuilding. Only the weakest quarter of
//   the roster (at least three) can be offered, so a better player never comes
//   up while weaker ones remain.
// - Contending: the two best keepers are held softly; a pickup that is better
//   both to keep and right now releases them.
// - Rebuilding: every keeper worth at least breaking even is held.
// Returns { holds: [names], releases: { pickupName: [names it may replace] } }.
export function keeperHolds(roster, advice, valuer, { ranks, stance, available, fit, explain } = {}) {
  const profile = advice.profile, dollar = profile.keeperCostType === 'dollar';
  const rebuilding = stance === 'out';
  const teams = Number(profile.teams) || 12;
  const place = new Map((ranks?.names || []).map((n, i) => [Rules.nameKey(n), i]));
  const at = (p) => place.get(Rules.nameKey(p.name)) ?? Infinity;
  const keeping = (p) => {
    const key = p.provider_player_id || p.player_key;
    const keeper = playerId(key) && advice.player({ key, pos: p.pos });
    return keeper?.canKeep ? valuer.value(p.name, keeper, p.pos) : null;
  };
  const players = (roster || []).map((p) => ({ name: p.name, place: at(p), keep: keeping(p) }));
  const floor = rebuilding ? 0 : HOLD_FLOOR[dollar ? 'dollar' : 'round'];
  const keepers = players.filter((p) => p.keep != null && p.keep >= floor).sort((a, b) => b.keep - a.keep);
  const best = keepers.slice(0, rebuilding ? keepers.length : Math.min(SOFT_KEEPERS, profile.maxKeepers || SOFT_KEEPERS));

  // Without rest-of-season ranks only keeper value is known.
  const hard = new Set(), soft = new Set();
  if (place.size) {
    // What a place is worth: its auction price, or else how early it is.
    const slots = teams * (Number(profile.rounds || profile.rosterSize) || 16);
    const curve = dollar ? auctionCurve(profile, advice.basis, slots) : null;
    const worth = (p) => p.place === Infinity ? 0 : curve ? (curve[p.place] ?? Number(profile.minBid) ?? 1) : Math.max(0, slots - p.place);
    const w = DROP_WEIGHTS[rebuilding ? 'out' : 'contending'];
    const zNow = spread(players.map(worth)), zKeep = spread(players.map((p) => Math.max(0, p.keep || 0)));
    const zFit = spread(players.map((p) => fit?.get(p.name) || 0));
    players.forEach((p) => {
      p.score = w.now * zNow(worth(p)) + w.fit * zFit(fit?.get(p.name) || 0) + w.keep * zKeep(Math.max(0, p.keep || 0));
    });
    const open = new Set([...players].sort((a, b) => a.score - b.score).slice(0, Math.max(3, Math.round(players.length / 4))));
    players.filter((p) => !open.has(p)).forEach((p) => hard.add(p.name));
  }
  if (rebuilding) best.forEach((p) => hard.add(p.name));
  else best.forEach((p) => { hard.delete(p.name); soft.add(p.name); });

  const releases = {};
  for (const pickup of available || []) {
    const now = at(pickup), keep = keeping(pickup);
    if (keep == null) continue;
    const beaten = players.filter((p) => soft.has(p.name) && now < p.place && keep > (p.keep ?? -Infinity)).map((p) => p.name);
    if (beaten.length) releases[pickup.name] = beaten;
  }
  players.forEach((p) => explain?.push({ name: p.name, rosRank: p.place === Infinity ? null : p.place + 1, keep: p.keep,
    fit: fit?.get(p.name) ?? null, score: p.score == null ? null : Math.round(p.score * 100) / 100,
    status: hard.has(p.name) ? 'held' : soft.has(p.name) ? 'held unless beaten' : 'droppable' }));
  return { holds: [...hard, ...soft], releases };
}

// Moves waiver bids (and, where there are none, the order) by what each pickup
// does to the best players I could keep, net of the player dropped for him.
export function weighKeepers(report, profile, mine) {
  const auction = profile.keeperCostType === 'dollar';
  const max = profile.maxKeepers;
  const known = (v) => (v > 0 ? v : 0);
  const before = Rules.best(mine.map((p) => known(p.value)), max);
  for (const p of report.recommendations || []) {
    // A missing rank may only be a name mismatch, so it never moves a bid.
    if (p.keeper?.value == null) {
      if (p.keeper?.canKeep) p.reasons = [...(p.reasons || []), 'no next-season value: not weighed for keeper value'];
      continue;
    }
    // Where every possible drop is worth keeping, the cheapest of them is still
    // what the pickup would cost.
    const out = p.suggestedDrop || p.heldDrop;
    const after = [...mine.filter((m) => m.name !== out).map((m) => known(m.value)), known(p.keeper.value)];
    p.keeperGain = Rules.best(after, max) - before;
    if (typeof p.recommendedBid !== 'number' || p.bidFixed || !p.keeperGain) continue;
    const bid = Math.max(0, Math.min(report.remainingBudget, p.recommendedBid + Rules.bidChange(p.keeperGain, auction, report.startingBudget)));
    if (bid === p.recommendedBid) continue;
    p.reasons = [...(p.reasons || []), `keeper value ${p.keeperGain > 0 ? '+' : ''}${p.keeperGain}${auction ? ' dollars' : ' rounds'}: bid $${p.recommendedBid} to $${bid}`];
    p.recommendedBid = bid;
    p.stretchBid = Math.max(p.stretchBid || 0, bid);
    if (bid > 0) p.claimAction = 'bid';
    else if (p.claimAction === 'bid') p.claimAction = 'pass';
  }
  const gain = (p) => p.keeperGain || 0;
  if (report.planner === 'schedule') {
    // Keeper value reorders players within a group, never across groups.
    const lanes = [...new Set(report.recommendations.map((p) => p.lane))];
    report.recommendations.sort((a, b) => lanes.indexOf(a.lane) - lanes.indexOf(b.lane) || gain(b) - gain(a));
  } else if (report.claimOrderRule === 'bid_descending') {
    report.recommendations.sort((a, b) => b.recommendedBid - a.recommendedBid || gain(b) - gain(a));
    report.recommendations.forEach((p, i) => { p.claimOrder = i + 1; });
  }
  return report;
}

// Waiver reports name players, so match each back to the synced row that carries
// his Yahoo key. A pasted CSV has none, and two players sharing a name and
// position are left unlabelled rather than guessed.
export function labelWaiverReport(report, input, advice, valuer) {
  const rows = [...(input.roster || []), ...(input.available || [])].filter((p) => playerId(p.provider_player_id || p.player_key));
  const find = (name, pos) => {
    let hits = rows.filter((p) => p.name === name);
    if (hits.length > 1 && pos) hits = hits.filter((p) => String(p.pos || '').toUpperCase() === String(pos).toUpperCase());
    const keys = new Set(hits.map((p) => p.provider_player_id || p.player_key));
    const keeper = keys.size === 1 ? advice.player({ key: [...keys][0], pos: hits[0].pos }) : null;
    if (keeper && valuer?.parts) Object.assign(keeper, valuer.parts(name, keeper, hits[0].pos));
    return keeper;
  };
  const label = (list) => (list || []).forEach((p) => {
    p.keeper = find(p.name, p.pos);
    if (p.suggestedDrop) p.dropKeeper = find(p.suggestedDrop);
  });
  label(report.recommendations);
  label(report.rosterOpportunity);
  report.keeper = advice.summary;
  if (valuer?.value) {
    const mine = (input.roster || []).map((p) => ({ name: p.name, value: find(p.name, p.pos)?.value }));
    weighKeepers(report, advice.profile, mine);
  }
  return report;
}

// What the advice tools attach to a response: {notes, maxKeepers} plus a lookup.
export async function keeperAdvice(options) {
  const { profile } = options;
  if (!isKeeperLeague(profile)) return null;
  try {
    const basis = await keeperBasis(options);
    return {
      basis, profile,
      summary: { costType: profile.keeperCostType === 'dollar' ? 'dollar' : 'round',
        maxKeepers: profile.maxKeepers ?? null, season: basis.season, notes: basis.notes },
      player: (p) => playerKeeper(basis, profile, p)
    };
  } catch (e) {
    // Keeper costs are extra context: never fail the advice over them.
    return { profile, summary: { notes: [`Keeper costs could not be read (${e.message}).`] }, player: () => null };
  }
}
