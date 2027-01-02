// Football dynasty values (see docs/DYNASTY_VALUATION.md). Market is FantasyCalc's
// trade-based value for the league's settings. Mine starts from Market and moves
// with our stats model, scored from real production with the league's scoring.
// Pure except refreshMarket(), which takes its fetch as an argument.

export const MARKET_KEY = 'market:dynasty:nfl';
export const marketHistoryKey = (date) => `${MARKET_KEY}:${date}`;
export const MARKET_CREDIT = { source: 'FantasyCalc', url: 'https://fantasycalc.com' };

// FantasyCalc allows one refresh per parameter set every 3 hours, and only
// GET /values/current.
export const MARKET_MAX_AGE_MS = 4 * 60 * 60 * 1000;
export const MARKET_GRID = [1, 2].flatMap((qbs) => [0, 0.5, 1].flatMap((ppr) =>
  ['none', 'te+', 'te++'].map((tep) => ({ qbs, teams: 12, ppr, tep }))));

export const marketKey = ({ qbs, teams, ppr, tep }) => `q${qbs}-t${teams}-p${ppr}-${tep}`;

function parseMarketKey(key) {
  const m = /^q(\d)-t(\d+)-p([\d.]+)-(none|te\+\+?)$/.exec(key);
  return m ? { qbs: Number(m[1]), teams: Number(m[2]), ppr: Number(m[3]), tep: m[4] } : null;
}

export function marketUrl({ qbs, teams, ppr, tep }) {
  const q = new URLSearchParams({ isDynasty: 'true', numQbs: String(qbs), numTeams: String(teams), ppr: String(ppr), tep });
  return `https://api.fantasycalc.com/values/current?${q}`;
}

const nearest = (value, options) => options.reduce((best, o) => (Math.abs(o - value) < Math.abs(best - value) ? o : best));

export function settingsFromSleeper(league) {
  const slots = league?.roster_positions || [];
  const scoring = league?.scoring_settings || {};
  const bonus = Number(scoring.bonus_rec_te) || 0;
  return {
    qbs: slots.includes('SUPER_FLEX') || slots.filter((s) => s === 'QB').length > 1 ? 2 : 1,
    teams: nearest(Number(league?.total_rosters) || 12, [8, 10, 12, 14]),
    ppr: nearest(Number(scoring.rec) || 0, [0, 0.5, 1]),
    // FantasyCalc does not define its two premium levels; this split is ours.
    tep: bonus <= 0 ? 'none' : bonus < 0.75 ? 'te+' : 'te++',
  };
}

export function dueMarketKeys(store, now, limit) {
  const keys = new Set([...MARKET_GRID.map(marketKey), ...Object.keys(store?.combos || {})]);
  const at = (key) => store?.combos?.[key]?.attemptedAt || 0;
  return [...keys].filter((key) => now - at(key) >= MARKET_MAX_AGE_MS).sort((a, b) => at(a) - at(b)).slice(0, limit);
}

// Mutates and returns `store`. A failed combo keeps its last good values.
export async function refreshMarket(store, keys, fetchImpl, now) {
  store.players ||= {};
  store.combos ||= {};
  for (const key of keys) {
    const params = parseMarketKey(key);
    if (!params) continue;
    const combo = store.combos[key] ||= {};
    combo.attemptedAt = now;
    try {
      const res = await fetchImpl(marketUrl(params), { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(15000) });
      if (!res.ok) throw new Error(`FantasyCalc returned ${res.status}`);
      const rows = await res.json();
      const values = {};
      for (const row of Array.isArray(rows) ? rows : []) {
        const p = row?.player;
        if (!p?.name || !Number.isFinite(row.value)) continue;
        const id = p.position === 'PICK' ? `pick:${p.name}` : p.sleeperId;
        if (!id) continue;
        store.players[id] = [p.name, p.position, p.maybeAge ?? null];
        values[id] = [row.value, row.trend30Day || 0, row.redraftValue || 0];
      }
      if (Object.keys(values).length < 100) throw new Error('FantasyCalc returned too few players');
      Object.assign(combo, { values, fetchedAt: now, error: '' });
    } catch (e) {
      combo.error = String(e.message || e);
    }
  }
  return store;
}

// Column order of nfl-production.js season rows, after games.
export const PRODUCTION_STATS = [
  'pass_yd', 'pass_td', 'pass_int', 'pass_2pt', 'pass_fd',
  'rush_yd', 'rush_td', 'rush_2pt', 'rush_fd',
  'rec', 'rec_yd', 'rec_td', 'rec_2pt', 'rec_fd', 'fum_lost',
];
const POSITION_BONUSES = ['qb', 'rb', 'wr', 'te'].flatMap((p) => [`bonus_rec_${p}`, `bonus_fd_${p}`]);
const SUPPORTED_SCORING = new Set([...PRODUCTION_STATS, ...POSITION_BONUSES]);

// Offensive scoring the league uses that season totals cannot reproduce.
export function uncountedScoring(scoring = {}) {
  return Object.keys(scoring).filter((key) => Number(scoring[key])
    && /^(pass_|rush_|rec|bonus_(pass|rush|rec|fd))/.test(key) && !SUPPORTED_SCORING.has(key)).sort();
}

export function seasonPoints(row, scoring, pos) {
  const stat = (name) => row[1 + PRODUCTION_STATS.indexOf(name)] || 0;
  const s = (name) => Number(scoring[name]) || 0;
  const p = String(pos).toLowerCase();
  return PRODUCTION_STATS.reduce((sum, name) => sum + stat(name) * s(name), 0)
    + stat('rec') * s(`bonus_rec_${p}`) + (stat('rush_fd') + stat('rec_fd')) * s(`bonus_fd_${p}`);
}

export const MIN_GAMES = 6;

// Per-game points over the last two seasons, the latest counting double.
export function blendedRate(player, latest, scoring) {
  let points = 0, weighted = 0, games = 0;
  for (const [year, weight] of [[latest, 2], [latest - 1, 1]]) {
    const row = player.seasons[year];
    if (!row) continue;
    points += weight * seasonPoints(row, scoring, player.pos);
    weighted += weight * row[0];
    games += row[0];
  }
  return games >= MIN_GAMES ? points / weighted : null;
}

// Share of games the player has been available for, latest season counting
// double, pulled halfway to a typical 85%. A latest season with no games counts
// as missed; a missing earlier season is left out, since it may predate him.
export function availability(player, latest, latestGames) {
  let played = 0, possible = 0;
  for (const [year, weight, games] of [[latest, 2, latestGames], [latest - 1, 1, 17]]) {
    const row = player.seasons[year];
    if (!row && year !== latest) continue;
    played += weight * Math.min(row?.[0] || 0, games);
    possible += weight * games;
  }
  return (played / possible + 0.85) / 2;
}

const FLEX_SLOTS = [
  ['REC_FLEX', ['WR', 'TE']], ['WRRB_FLEX', ['RB', 'WR']],
  ['FLEX', ['RB', 'WR', 'TE']], ['SUPER_FLEX', ['QB', 'RB', 'WR', 'TE']],
];

// Fill every team's starting lineup from the best rates; the best player left
// at each position is replacement level.
export function replacementLevels(pool, rosterPositions, teams) {
  const left = [...pool].sort((a, b) => b.ppg - a.ppg);
  const take = (positions, count) => {
    for (let i = 0; i < left.length && count > 0;) {
      if (positions.includes(left[i].pos)) { left.splice(i, 1); count--; } else i++;
    }
  };
  const slots = (name) => rosterPositions.filter((s) => s === name).length * teams;
  for (const pos of ['QB', 'RB', 'WR', 'TE']) take([pos], slots(pos));
  for (const [name, positions] of FLEX_SLOTS) take(positions, slots(name));
  return Object.fromEntries(['QB', 'RB', 'WR', 'TE'].map((pos) => [pos, left.find((p) => p.pos === pos)?.ppg || 0]));
}

// Halfway between the best player no lineup needs and what is actually unowned
// (the average of the three best), so scarce positions are not flattered by a
// replacement nobody could pick up.
export function blendedReplacement(pool, rosterPositions, teams, rostered) {
  const lineup = replacementLevels(pool, rosterPositions, teams);
  return Object.fromEntries(Object.entries(lineup).map(([pos, level]) => {
    const free = pool.filter((p) => p.pos === pos && p.current && !rostered.has(p.id))
      .map((p) => p.ppg).sort((a, b) => b - a).slice(0, 3);
    return [pos, free.length ? (level + free.reduce((a, b) => a + b, 0) / free.length) / 2 : level];
  }));
}

// Starting guesses, to be tuned against disagreements. Keeper advice reads
// AGE_CURVE too, so dynasty-only changes go in DYNASTY_CURVE.
export const AGE_CURVE = {
  QB: { peak: 30, rise: 0.05, fall: 0.05 }, RB: { peak: 25, rise: 0.06, fall: 0.15 },
  WR: { peak: 27, rise: 0.08, fall: 0.09 }, TE: { peak: 28, rise: 0.08, fall: 0.08 },
};
// Quarterbacks last longer over seven seasons. Only players up to
// RISE_THROUGH_AGE are projected to improve; an established player is held flat
// until the position's peak age, then declines.
const DYNASTY_CURVE = { ...AGE_CURVE, QB: { peak: 33, rise: 0.03, fall: 0.07 } };
const RISE_THROUGH_AGE = 24;
export const SEASON_GAMES = 15;
export const PROJECTION_YEARS = 7;
const discount = (rate) => Array.from({ length: PROJECTION_YEARS }, (_, i) => rate ** i);
export const DIRECTION_WEIGHTS = {
  contending: discount(0.6), neutral: discount(0.82),
  rebuilding: discount(0.95).map((w, i) => w * ([0.7, 0.9][i] ?? 1)),
};

function ageAt(born, year) {
  const t = Date.parse(born || '');
  return Number.isFinite(t) ? Math.floor((Date.UTC(year, 8, 1) - t) / (365.25 * 86400000)) : null;
}

// Points above replacement in each coming season, undiscounted.
export function projectYears(ppg, pos, age, replacement, available = 1) {
  const curve = DYNASTY_CURVE[pos];
  let rate = ppg;
  return Array.from({ length: PROJECTION_YEARS }, (_, i) => {
    if (curve && age != null) {
      const then = age + i + 1;
      if (then > curve.peak) rate *= 1 - curve.fall;
      else if (then <= RISE_THROUGH_AGE) rate *= 1 + curve.rise;
    }
    return Math.max(0, rate - replacement) * SEASON_GAMES * available;
  });
}

// A second opinion for Mine only: DynastyProcess values (from expert rankings,
// GPL-3.0), updated weekly. They have no PPR or TE premium settings.
export const EXPERT_KEY = 'market:dynasty:dp';
export const EXPERT_URL = 'https://raw.githubusercontent.com/dynastyprocess/data/master/files/values.csv';
export const EXPERT_CREDIT = { source: 'DynastyProcess', url: 'https://github.com/dynastyprocess/data' };
const EXPERT_MAX_AGE_MS = 24 * 60 * 60 * 1000;

export const expertName = (name, pos) => `${String(name).toLowerCase().replace(/[.']/g, '')
  .replace(/\b(jr|sr|ii|iii|iv)\b/g, '').replace(/[^a-z0-9]/g, '')}|${pos}`;

export function parseExpertValues(text) {
  const [head, ...lines] = String(text).trim().split(/\r?\n/)
    .map((line) => line.split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/).map((cell) => cell.replace(/^"|"$/g, '')));
  const at = (name) => head.indexOf(name);
  const values = {};
  let date = '';
  for (const row of lines) {
    const oneQb = Number(row[at('value_1qb')]), superflex = Number(row[at('value_2qb')]);
    if (row[at('pos')] === 'PICK' || !Number.isFinite(oneQb) || !Number.isFinite(superflex)) continue;
    values[expertName(row[at('player')], row[at('pos')])] = [oneQb, superflex];
    date = row[at('scrape_date')] || date;
  }
  if (Object.keys(values).length < 300) throw new Error('DynastyProcess returned too few players');
  return { date, values };
}

// Mutates `store` once a day at most; returns whether it tried.
export async function refreshExpert(store, fetchImpl, now) {
  if (now - (store.attemptedAt || 0) < EXPERT_MAX_AGE_MS) return false;
  store.attemptedAt = now;
  try {
    const res = await fetchImpl(EXPERT_URL, { signal: AbortSignal.timeout(15000) });
    if (!res.ok) throw new Error(`DynastyProcess returned ${res.status}`);
    Object.assign(store, parseExpertValues(await res.text()), { fetchedAt: now, error: '' });
  } catch (e) {
    store.error = String(e.message || e);
  }
  return true;
}

// What Mine is made of. The stats and expert ranks are each priced on the
// market's own curve, so all three are on one scale. A part with nothing to say
// (too few games, not listed) leaves its share with the market.
export const MINE_SHARES = { market: 0.6, stats: 0.2, expert: 0.2 };

// How far an outlook moves a value. A rebuilding team pays up for what is worth
// more later than now, a contending team the reverse. "Now" is FantasyCalc's
// single-season value; where it has none (injured, stashes), age stands in.
export const OUTLOOK_LIMIT = 0.3;
const PRIME_AGE = { QB: 29, RB: 25, WR: 27, TE: 27 };
const clamp = (v, limit) => Math.max(-limit, Math.min(limit, v));

export function outlookFactor({ market, redraft, pos, age }, direction) {
  const sign = { rebuilding: 1, contending: -1 }[direction];
  if (!sign) return 1;
  let later = 0;
  if (pos === 'PICK') later = OUTLOOK_LIMIT;
  else if (redraft > 0 && market > 0) later = clamp(0.75 * (market - redraft) / market, OUTLOOK_LIMIT);
  else if (PRIME_AGE[pos] && age != null) later = 0.2 * clamp((PRIME_AGE[pos] - age) / 4, 1);
  return 1 + sign * later;
}

// The market value sitting at `own`'s place among `rated`, ranked by `score`.
function priced(rated, score) {
  const curve = rated.map((p) => p.market).sort((a, b) => b - a);
  const order = rated.map(score).sort((a, b) => b - a);
  const scoring = order.filter((v) => v > 0).length;
  // All players at zero tie, so a zero can lower a player but never lift.
  return (p, own) => (own > 0 ? curve[order.indexOf(own)] : Math.min(p.market, curve[scoring] ?? p.market));
}

export function blendMine(players) {
  const list = Object.values(players);
  for (const p of list) p.mine = p.market == null ? null : {};
  const expertPrice = priced(list.filter((p) => p.market != null && p.expert > 0), (p) => p.expert);
  for (const direction of Object.keys(DIRECTION_WEIGHTS)) {
    const statsPrice = priced(list.filter((p) => p.market != null && p.stats), (p) => p.stats[direction]);
    for (const p of list) {
      if (p.market == null) continue;
      const stats = p.stats ? statsPrice(p, p.stats[direction]) : p.market;
      const expert = p.expert > 0 ? expertPrice(p, p.expert) : p.market;
      const blend = MINE_SHARES.market * p.market + MINE_SHARES.stats * stats + MINE_SHARES.expert * expert;
      p.mine[direction] = Math.round(blend * outlookFactor(p, direction));
    }
  }
  return players;
}

const ORDINAL = { 1: '1st', 2: '2nd', 3: '3rd', 4: '4th', 5: '5th' };

// Each team's next three drafts, after Sleeper's traded picks.
export function ownedPicks(league, rosters, traded = []) {
  const season = Number(league.season);
  const rounds = Math.min(5, Number(league.settings?.draft_rounds) || 4);
  const moved = new Map(traded.map((t) => [`${t.season}:${t.round}:${t.roster_id}`, t.owner_id]));
  const picks = [];
  for (let year = season + 1; year <= season + 3; year++) {
    for (let round = 1; round <= rounds; round++) {
      for (const r of rosters) {
        picks.push({ year, round, from: r.roster_id, owner: moved.get(`${year}:${round}:${r.roster_id}`) ?? r.roster_id,
          name: `${year} ${ORDINAL[round]}` });
      }
    }
  }
  return picks;
}

export function buildDynastyBoard({ league, rosters, users, traded, store, production, adjust = {}, expert = {} }) {
  const scoring = league.scoring_settings || {};
  const settings = settingsFromSleeper(league);
  const key = marketKey(settings);
  const values = store?.combos?.[key]?.values || {};

  const rates = new Map();
  for (const [id, p] of Object.entries(production.players)) {
    const ppg = blendedRate(p, production.season, scoring);
    if (ppg != null) rates.set(id, ppg);
  }
  // Retired players would still hold a starting spot in the replacement pool.
  const pool = [...rates].filter(([id]) => production.players[id].seasons[production.season] || values[id])
    .map(([id, ppg]) => ({ id, pos: production.players[id].pos, ppg, current: (production.players[id].seasons[production.season]?.[0] || 0) >= MIN_GAMES }));
  const rostered = new Set(rosters.flatMap((r) => r.players || []));
  const replacement = blendedReplacement(pool, league.roster_positions || [], Number(league.total_rosters) || rosters.length, rostered);

  const userName = new Map((users || []).map((u) => [u.user_id, u.metadata?.team_name || u.display_name]));
  const players = {};
  let unmatched = 0;
  const picks = ownedPicks(league, rosters, traded);
  const teams = rosters.map((r) => {
    const ids = [];
    for (const id of r.players || []) {
      const produced = production.players[id];
      const listed = store?.players?.[id];
      if (!produced && !listed) { unmatched++; continue; }
      const pos = produced?.pos || listed[1];
      const age = ageAt(produced?.born, production.season) ?? (listed?.[2] != null ? Math.floor(listed[2]) : null);
      const ppg = rates.get(id);
      const years = ppg == null ? null
        : projectYears(ppg, pos, age, replacement[pos] ?? 0, availability(produced, production.season, production.maxGames));
      const name = produced?.name || listed[0];
      // Its values have no TE premium, so they are left out where the league pays one.
      const opinion = pos === 'TE' && Number(scoring.bonus_rec_te) > 0 ? null
        : expert.values?.[expertName(listed?.[0] || name, pos)]?.[settings.qbs === 2 ? 1 : 0] ?? null;
      players[id] = {
        name, pos, age, expert: opinion,
        market: values[id]?.[0] ?? null, trend: values[id]?.[1] ?? null, redraft: values[id]?.[2] ?? null,
        ppg: ppg == null ? null : Math.round(ppg * 10) / 10,
        stats: years && Object.fromEntries(Object.entries(DIRECTION_WEIGHTS)
          .map(([direction, weights]) => [direction, Math.round(years.reduce((sum, v, i) => sum + v * weights[i], 0))])),
      };
      ids.push(id);
    }
    const taxiSet = new Set((Array.isArray(r.taxi) ? r.taxi : []).map(String));
    const taxiIds = ids.filter((id) => taxiSet.has(String(id)));
    return {
      rosterId: r.roster_id,
      name: userName.get(r.owner_id) || `Team ${r.roster_id}`,
      players: ids,
      taxi: taxiIds,
      picks: picks.filter((p) => p.owner === r.roster_id).map((p) => {
        const market = values[`pick:${p.name}`]?.[0] ?? null;
        return {
          id: `${p.year}-${p.round}-${p.from}`, name: p.name, from: p.from, market,
          mine: market == null ? null : Object.fromEntries(Object.keys(DIRECTION_WEIGHTS)
            .map((direction) => [direction, Math.round(market * outlookFactor({ market, pos: 'PICK' }, direction))])),
        };
      }),
    };
  });

  blendMine(players);
  return {
    league: {
      name: league.name, season: league.season, dynasty: league.settings?.type === 2, settings,
      passTd: Number(scoring.pass_td) || 0, tePremium: Number(scoring.bonus_rec_te) || 0,
      taxiSlots: Number(league.settings?.taxi_slots) || 0,
      taxiYears: Number(league.settings?.taxi_years) || 0,
      taxiDeadline: Number(league.settings?.taxi_deadline) || 0,
      taxiAllowVets: Number(league.settings?.taxi_allow_vets) || 0,
    },
    market: { ...MARKET_CREDIT, key, fetchedAt: store?.combos?.[key]?.fetchedAt || null, error: store?.combos?.[key]?.error || '' },
    production: { season: production.season, maxGames: production.maxGames, builtAt: production.builtAt },
    uncounted: uncountedScoring(scoring),
    shares: MINE_SHARES,
    expert: { ...EXPERT_CREDIT, date: expert.date || '' },
    adjust,
    teams,
    players,
    unmatched,
  };
}
