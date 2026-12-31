// Football dynasty values (see docs/DYNASTY_VALUATION.md). Two numbers, never
// merged: Market is FantasyCalc's trade-based value for the league's settings;
// Mine is our own, scored from real production with the league's scoring.
// Pure except refreshMarket(), which takes its fetch as an argument.

export const MARKET_KEY = 'market:dynasty:nfl';
export const marketHistoryKey = (date) => `${MARKET_KEY}:${date}`;
export const MARKET_CREDIT = { source: 'FantasyCalc', url: 'https://fantasycalc.com' };

// FantasyCalc allows one refresh per parameter set every 3 hours, and only
// GET /values/current. KeepTradeCut bans automated collection: never add it here.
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
        values[id] = [row.value, row.trend30Day || 0];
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

// Starting guesses, to be tuned against disagreements.
export const AGE_CURVE = {
  QB: { peak: 30, rise: 0.05, fall: 0.05 }, RB: { peak: 25, rise: 0.06, fall: 0.15 },
  WR: { peak: 27, rise: 0.08, fall: 0.09 }, TE: { peak: 28, rise: 0.08, fall: 0.08 },
};
export const SEASON_GAMES = 15;
export const DIRECTION_WEIGHTS = {
  contending: [1, 0.55, 0.3], neutral: [1, 0.8, 0.65], rebuilding: [0.65, 0.85, 1],
};

function ageAt(born, year) {
  const t = Date.parse(born || '');
  return Number.isFinite(t) ? Math.floor((Date.UTC(year, 8, 1) - t) / (365.25 * 86400000)) : null;
}

// Points above replacement in each of the next three seasons, undiscounted.
export function projectYears(ppg, pos, age, replacement) {
  const curve = AGE_CURVE[pos];
  let rate = ppg;
  return [1, 2, 3].map((k) => {
    if (curve && age != null) rate *= age + k <= curve.peak ? 1 + curve.rise : 1 - curve.fall;
    return Math.round(Math.max(0, rate - replacement) * SEASON_GAMES);
  });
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

export function buildDynastyBoard({ league, rosters, users, traded, store, production }) {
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
    .map(([id, ppg]) => ({ pos: production.players[id].pos, ppg }));
  const replacement = replacementLevels(pool, league.roster_positions || [], Number(league.total_rosters) || rosters.length);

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
      players[id] = {
        name: produced?.name || listed[0], pos, age,
        market: values[id]?.[0] ?? null, trend: values[id]?.[1] ?? null,
        ppg: ppg == null ? null : Math.round(ppg * 10) / 10,
        years: ppg == null ? null : projectYears(ppg, pos, age, replacement[pos] ?? 0),
      };
      ids.push(id);
    }
    return {
      rosterId: r.roster_id,
      name: userName.get(r.owner_id) || `Team ${r.roster_id}`,
      players: ids,
      picks: picks.filter((p) => p.owner === r.roster_id).map((p) => ({
        id: `${p.year}-${p.round}-${p.from}`, name: p.name, from: p.from,
        market: values[`pick:${p.name}`]?.[0] ?? null,
      })),
    };
  });

  return {
    league: { name: league.name, season: league.season, dynasty: league.settings?.type === 2, settings,
      passTd: Number(scoring.pass_td) || 0, tePremium: Number(scoring.bonus_rec_te) || 0 },
    market: { ...MARKET_CREDIT, key, fetchedAt: store?.combos?.[key]?.fetchedAt || null, error: store?.combos?.[key]?.error || '' },
    production: { season: production.season, maxGames: production.maxGames, builtAt: production.builtAt },
    uncounted: uncountedScoring(scoring),
    weights: DIRECTION_WEIGHTS,
    teams,
    players,
    unmatched,
  };
}
