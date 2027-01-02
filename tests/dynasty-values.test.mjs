import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import worker from '../worker.js';
import {
  EXPERT_KEY, MARKET_GRID, MARKET_KEY, OUTLOOK_LIMIT, expertName, parseExpertValues, refreshExpert, availability, blendMine, blendedRate, blendedReplacement, buildDynastyBoard, dueMarketKeys, marketHistoryKey, marketKey,
  outlookFactor, ownedPicks, projectYears, refreshMarket, replacementLevels, seasonPoints, settingsFromSleeper, uncountedScoring,
} from '../dynasty-values.js';
import { NFL_PRODUCTION } from '../nfl-production.js';

const league = {
  name: 'Fixture', season: '2026', total_rosters: 12, roster_positions: ['QB', 'RB', 'WR', 'TE', 'FLEX', 'SUPER_FLEX', 'BN'],
  settings: { type: 2, draft_rounds: 3 },
  scoring_settings: { pass_yd: 0.04, pass_td: 6, rush_yd: 0.1, rush_td: 6, rec: 1, rec_yd: 0.1, rec_td: 6, bonus_rec_te: 0.5, bonus_pass_yd_300: 2 },
};

// Trade packages: even sides are plain sums; extra pieces count only above the
// roster spot they take, and never below zero.
const ui = { window: {} };
vm.runInNewContext(fs.readFileSync('public/dynasty-ui.js', 'utf8'), ui);
const pack = ui.window.dynastyPackageValue;
assert.equal(pack([3000, 2000], 2), 5000);
assert.equal(pack([2000, 3000], 1), 4200);
assert.equal(pack([3000, 500], 1), 3000);
assert.equal(pack([3000], 2), 3000);

// Settings: each league picks its own market combination.
assert.deepEqual(settingsFromSleeper(league), { qbs: 2, teams: 12, ppr: 1, tep: 'te+' });
assert.deepEqual(settingsFromSleeper({ total_rosters: 12, roster_positions: ['QB'], scoring_settings: { rec: 0.5, bonus_rec_te: 1 } }),
  { qbs: 1, teams: 12, ppr: 0.5, tep: 'te++' });
assert.equal(settingsFromSleeper({ scoring_settings: {} }).tep, 'none');
assert.equal(MARKET_GRID.length, 18);
assert.equal(new Set(MARKET_GRID.map(marketKey)).size, 18);

// Scoring: TE premium applies to tight ends only.
const row = [10, 0, 0, 0, 0, 0, 0, 0, 0, 0, 50, 500, 5, 0, 20, 0];
assert.equal(seasonPoints(row, league.scoring_settings, 'WR'), 130);
assert.equal(seasonPoints(row, league.scoring_settings, 'TE'), 155);
assert.equal(blendedRate({ pos: 'WR', seasons: { 2026: row } }, 2026, league.scoring_settings), 13);
assert.equal(blendedRate({ pos: 'WR', seasons: { 2026: [5, ...row.slice(1)] } }, 2026, league.scoring_settings), null);
assert.deepEqual(uncountedScoring(league.scoring_settings), ['bonus_pass_yd_300']);

// Replacement is the best player left after every lineup is filled.
const pool = ['QB', 'QB', 'QB', 'RB', 'RB', 'RB'].map((pos, i) => ({ pos, ppg: 20 - i }));
assert.deepEqual(replacementLevels(pool, ['QB', 'RB', 'SUPER_FLEX'], 1), { QB: 18, RB: 16, WR: 0, TE: 0 });
const young = projectYears(20, 'RB', 22, 10), old = projectYears(20, 'RB', 30, 10);
assert.ok(young[1] > young[0] && old[2] < old[0]);
assert.equal(young.length, 7);
// No growth for an established player below the peak age, and missed games count.
const established = projectYears(20, 'WR', 25, 10);
assert.equal(established[1], established[0]);
assert.equal(projectYears(20, 'WR', 25, 10, 0.5)[0], established[0] / 2);
const season = (games) => [games, ...Array(15).fill(0)];
assert.ok(availability({ seasons: { 2026: season(7), 2025: season(16) } }, 2026, 16) < availability({ seasons: { 2026: season(16), 2025: season(17) } }, 2026, 16));
assert.equal(availability({ seasons: { 2026: season(16) } }, 2026, 16), (1 + 0.85) / 2);
// Replacement sits between the lineup level and what is unowned.
assert.equal(blendedReplacement([{ id: 'a', pos: 'QB', ppg: 30 }, { id: 'b', pos: 'QB', ppg: 20, current: true }, { id: 'c', pos: 'QB', ppg: 10, current: true }],
  ['QB'], 1, new Set(['a', 'b'])).QB, 15);
// Outlook: a rebuilding team pays up for later value, a contender for now.
assert.equal(outlookFactor({ market: 1000, redraft: 200, pos: 'QB', age: 23 }, 'neutral'), 1);
assert.equal(outlookFactor({ market: 1000, redraft: 800, pos: 'QB', age: 23 }, 'rebuilding'), 1.15);
assert.equal(outlookFactor({ market: 1000, redraft: 800, pos: 'QB', age: 23 }, 'contending'), 0.85);
assert.equal(outlookFactor({ market: 1000, redraft: 2500, pos: 'RB', age: 31 }, 'contending'), 1 + OUTLOOK_LIMIT);
assert.equal(outlookFactor({ market: 1000, redraft: 0, pos: 'RB', age: 33 }, 'rebuilding'), 0.8);
assert.equal(outlookFactor({ market: 1000, redraft: null, pos: 'WR', age: 22 }, 'rebuilding'), 1.2);
assert.equal(outlookFactor({ market: 1000, pos: 'PICK' }, 'contending'), 1 - OUTLOOK_LIMIT);

// Mine starts from the market: stats and experts each move it, a missing part
// leaves its share with the market, and a zero never lifts a player.
const flat = (n) => ({ contending: n, neutral: n, rebuilding: n });
const mixed = blendMine({ a: { market: 1000, stats: flat(0) }, b: { market: 500, stats: flat(90) }, c: { market: 100, stats: flat(0) }, d: { market: 800, stats: null }, e: { market: null, stats: flat(50) } });
assert.equal(mixed.b.mine.neutral, 600);
assert.equal(mixed.a.mine.neutral, 900);
assert.equal(mixed.c.mine.neutral, 100);
assert.equal(mixed.d.mine.neutral, 800);
assert.equal(mixed.e.mine, null);
const judged = blendMine({ a: { market: 1000, stats: null, expert: 10 }, b: { market: 500, stats: null, expert: 90 } });
assert.equal(judged.a.mine.neutral, 900);
assert.equal(judged.b.mine.neutral, 600);

// The expert file: both formats, picks skipped, a short file rejected, once a day.
const sheet = (n) => ['"player","pos","team","age","draft_year","ecr_1qb","ecr_2qb","ecr_pos","value_1qb","value_2qb","scrape_date","fp_id"',
  '"2027 Pick 1.01","PICK",NA,NA,NA,1,1,NA,6158,7831,"2027-01-01",NA',
  ...Array.from({ length: n }, (_, i) => `"P${i} Jr.","WR","SEA",24.9,2023,1,1,1,${i},${i * 2},"2027-01-01","${i}"`)].join('\n');
const parsed = parseExpertValues(sheet(300));
assert.equal(parsed.date, '2027-01-01');
assert.deepEqual(parsed.values[expertName('P7', 'WR')], [7, 14]);
assert.equal(Object.keys(parsed.values).length, 300);
assert.throws(() => parseExpertValues(sheet(10)), /too few/);
const opinions = {};
const textOk = async () => ({ ok: true, text: async () => sheet(300) });
assert.equal(await refreshExpert(opinions, textOk, 1e12), true);
assert.equal(await refreshExpert(opinions, textOk, 1e12 + 3600000), false);
await refreshExpert(opinions, async () => ({ ok: false, status: 500 }), 1e12 + 90000000);
assert.equal(Object.keys(opinions.values).length, 300);
assert.match(opinions.error, /500/);

// Picks follow Sleeper's trades.
const rosters = [{ roster_id: 1, owner_id: 'a', players: [] }, { roster_id: 2, owner_id: 'b', players: [] }];
const picks = ownedPicks(league, rosters, [{ season: '2027', round: 1, roster_id: 2, owner_id: 1 }]);
assert.equal(picks.length, 3 * 3 * 2);
assert.equal(picks.filter((p) => p.owner === 1 && p.name === '2027 1st').length, 2);

// Market refresh: stale or missing combinations only, failures keep old values.
const [starId, star] = Object.entries(NFL_PRODUCTION.players).filter(([, p]) => p.pos === 'WR' && p.seasons[2026])
  .sort(([, a], [, b]) => b.seasons[2026][11] - a.seasons[2026][11])[0];
const feed = [
  { player: { sleeperId: starId, name: star.name, position: 'WR', maybeAge: 25.2 }, value: 5000, trend30Day: 10 },
  { player: { sleeperId: null, name: '2027 1st', position: 'PICK' }, value: 3000 },
  ...Array.from({ length: 100 }, (_, i) => ({ player: { sleeperId: `x${i}`, name: `X ${i}`, position: 'RB' }, value: i + 1 })),
];
const ok = async () => ({ ok: true, json: async () => feed });
const now = Date.parse('2027-01-01T00:00:00Z');
const store = await refreshMarket({}, ['q2-t12-p1-te+'], ok, now);
assert.deepEqual(store.combos['q2-t12-p1-te+'].values[starId], [5000, 10, 0]);
assert.deepEqual(store.combos['q2-t12-p1-te+'].values['pick:2027 1st'], [3000, 0, 0]);
assert.equal(dueMarketKeys(store, now + 3600000, 99).includes('q2-t12-p1-te+'), false);
assert.equal(dueMarketKeys(store, now + 5 * 3600000, 99).includes('q2-t12-p1-te+'), true);
await refreshMarket(store, ['q2-t12-p1-te+'], async () => ({ ok: false, status: 500 }), now + 5 * 3600000);
assert.equal(store.combos['q2-t12-p1-te+'].values[starId][0], 5000);
assert.match(store.combos['q2-t12-p1-te+'].error, /500/);

const board = buildDynastyBoard({ league, users: [{ user_id: 'a', display_name: 'Alpha' }], traded: [],
  rosters: [{ roster_id: 1, owner_id: 'a', players: [starId, 'nobody'] }], store, production: NFL_PRODUCTION });
assert.equal(board.teams[0].name, 'Alpha');
assert.equal(board.players[starId].market, 5000);
assert.ok(board.players[starId].stats.neutral > 0);
assert.equal(board.players[starId].mine.neutral, 5000);
assert.equal(board.teams[0].picks.find((p) => p.name === '2027 1st').market, 3000);
assert.deepEqual(board.teams[0].picks.find((p) => p.name === '2027 1st').mine, { contending: 2100, neutral: 3000, rebuilding: 3900 });
assert.equal(board.unmatched, 1);

// Taxi squad metadata and player IDs pass through buildDynastyBoard cleanly.
const taxiLeague = {
  ...league,
  settings: { ...league.settings, taxi_slots: 4, taxi_years: 2, taxi_deadline: 4, taxi_allow_vets: 1 },
};
const taxiBoard = buildDynastyBoard({
  league: taxiLeague,
  users: [{ user_id: 'a', display_name: 'Alpha' }],
  traded: [],
  rosters: [{ roster_id: 1, owner_id: 'a', players: [starId, 'x0'], taxi: ['x0', 'unmatched_id'] }],
  store,
  production: NFL_PRODUCTION,
});
assert.equal(taxiBoard.league.taxiSlots, 4);
assert.equal(taxiBoard.league.taxiYears, 2);
assert.equal(taxiBoard.league.taxiDeadline, 4);
assert.equal(taxiBoard.league.taxiAllowVets, 1);
assert.deepEqual(taxiBoard.teams[0].taxi, ['x0']);

// Worker: the schedule pulls a few combinations per tick from GET values/current
// only, and the routes are private.
const data = new Map([['league:sl', JSON.stringify({ id: 'sl', name: 'Sleeper League', sport: 'nfl', sleeperLeagueId: '123' })]]);
const kv = {
  get: async (k, o) => (data.has(k) ? (o?.type === 'json' ? JSON.parse(data.get(k)) : data.get(k)) : null),
  put: async (k, v) => data.set(k, v),
  delete: async (k) => data.delete(k),
  list: async ({ prefix }) => ({ keys: [...data.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })) }),
};
const calls = [];
const native = globalThis.fetch;
globalThis.fetch = async (input) => {
  const url = new URL(input);
  calls.push(url.href);
  if (url.hostname === 'api.fantasycalc.com') return ok();
  if (url.hostname === 'raw.githubusercontent.com') return textOk();
  if (url.hostname === 'api.sleeper.app') {
    const body = url.pathname.endsWith('/rosters') ? [{ roster_id: 1, owner_id: 'a', players: [starId] }]
      : url.pathname.endsWith('/users') ? [{ user_id: 'a', display_name: 'Alpha' }]
        : url.pathname.endsWith('/traded_picks') ? [] : league;
    return { ok: true, json: async () => body };
  }
  throw new Error(`Unexpected fetch: ${url}`);
};
const env = { MOCKS: kv };
const tick = async (iso) => {
  let pending;
  worker.scheduled({ cron: '5,20,35,50 * * * *', scheduledTime: Date.parse(iso) }, env, { waitUntil(p) { pending = p; } });
  await pending;
};
for (let i = 0; i < 6; i++) await tick(`2027-01-01T1${i}:05:00Z`.replace(/T1(\d)/, (_, n) => `T0${n}`));
const market = calls.filter((c) => c.includes('fantasycalc'));
assert.ok(market.every((c) => c.startsWith('https://api.fantasycalc.com/values/current?')));
assert.equal(new Set(market).size, 18);
assert.equal(Object.keys((await kv.get(MARKET_KEY, { type: 'json' })).combos).length, 18);
assert.ok(data.has(marketHistoryKey('2027-01-01')));
assert.equal(calls.filter((c) => c.includes('dynastyprocess')).length, 1);
assert.equal(Object.keys((await kv.get(EXPERT_KEY, { type: 'json' })).values).length, 300);

const get = (path, extra = {}) => worker.fetch(new Request(`https://lab.test${path}`), { ...env, ...extra }, {});
assert.equal((await get('/api/dynasty/board?league=sl', { AUTH_TOKEN: 'fixture' })).status, 401);
assert.deepEqual((await (await get('/api/dynasty/leagues')).json()).leagues, [{ id: 'sl', name: 'Sleeper League' }]);
const res = await get('/api/dynasty/board?league=sl');
assert.equal(res.status, 200);
const body = await res.json();
assert.equal(body.players[starId].market, 5000);
assert.equal(body.market.url, 'https://fantasycalc.com');
assert.equal((await get('/api/dynasty/board?league=nope')).status, 404);

// Own adjustments: private, bounded, shared by every league, removed at zero.
const put = (body, extra = {}) => worker.fetch(new Request('https://lab.test/api/dynasty/adjust', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }), { ...env, ...extra }, {});
assert.equal((await put({ id: '123', pct: 10 }, { AUTH_TOKEN: 'fixture' })).status, 401);
assert.equal((await put({ id: '123', pct: 90 })).status, 400);
assert.equal((await put({ id: '__proto__', pct: 10 })).status, 400);
assert.deepEqual((await (await put({ id: '123', pct: -20 })).json()).adjust, { 123: -20 });
assert.deepEqual((await (await get('/api/dynasty/board?league=sl')).json()).adjust, { 123: -20 });
assert.deepEqual((await (await put({ id: '123', pct: 0 })).json()).adjust, {});
globalThis.fetch = native;
console.log('Dynasty values: settings, scoring, projections, picks, market refresh schedule and private routes passed.');
