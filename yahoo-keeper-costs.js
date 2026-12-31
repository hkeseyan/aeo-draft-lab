// Server side of the keeper rules: reads a Yahoo keeper league's draft (and,
// where the league limits it, its keeper history) so trade and waiver advice can
// say what each player costs to keep next season. Read only. Yahoo access is
// passed in as `read(path)` returning parsed JSON.
import './public/keeper-rules.js';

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

// Waiver reports name players, so match each back to the synced row that carries
// his Yahoo key. A pasted CSV has none, and two players sharing a name and
// position are left unlabelled rather than guessed.
export function labelWaiverReport(report, input, advice) {
  const rows = [...(input.roster || []), ...(input.available || [])].filter((p) => playerId(p.provider_player_id || p.player_key));
  const find = (name, pos) => {
    let hits = rows.filter((p) => p.name === name);
    if (hits.length > 1 && pos) hits = hits.filter((p) => String(p.pos || '').toUpperCase() === String(pos).toUpperCase());
    const keys = new Set(hits.map((p) => p.provider_player_id || p.player_key));
    return keys.size === 1 ? advice.player({ key: [...keys][0], pos: hits[0].pos }) : null;
  };
  const label = (list) => (list || []).forEach((p) => {
    p.keeper = find(p.name, p.pos);
    if (p.suggestedDrop) p.dropKeeper = find(p.suggestedDrop);
  });
  label(report.recommendations);
  label(report.rosterOpportunity);
  report.keeper = advice.summary;
  return report;
}

// What the advice tools attach to a response: {notes, maxKeepers} plus a lookup.
export async function keeperAdvice(options) {
  const { profile } = options;
  if (!isKeeperLeague(profile)) return null;
  try {
    const basis = await keeperBasis(options);
    return {
      summary: { costType: profile.keeperCostType === 'dollar' ? 'dollar' : 'round',
        maxKeepers: profile.maxKeepers ?? null, season: basis.season, notes: basis.notes },
      player: (p) => playerKeeper(basis, profile, p)
    };
  } catch (e) {
    // Keeper costs are extra context: never fail the advice over them.
    return { summary: { notes: [`Keeper costs could not be read (${e.message}).`] }, player: () => null };
  }
}
