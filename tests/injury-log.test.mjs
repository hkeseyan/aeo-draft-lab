import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import worker from '../worker.js';
import { INJURY_LOG_CRON, isInjuryLogTime, nextInjuryLog } from '../injury-log.js';
import { MemoryKv, player } from './fixtures/yahoo-refresh.mjs';

const list = (rows) => ({ ...Object.fromEntries(rows.map((r, i) => [i, r])), count: rows.length });
const team = (key, rows) => ({ team: [[{ team_key: key }, { name: 'Test Team' }], { roster: { 0: { players: list(rows) } } }] });
const game = (code, teams) => ({ game: [{ game_key: '900', code }, { teams: list(teams) }] });

const kv = new MemoryKv({
  'yahooAuth:default': { access_token: 'test-token', refresh_token: 'test-refresh', expires_at: Date.now() + 864e5 },
  'league:test-league': { id: 'test-league', name: 'Test League', platform: 'yahoo', sport: 'nba', yahooLeagueKey: '900.l.1' }
});
const world = { nba: [], nhl: [], fails: false, calls: [], other: [] };
globalThis.fetch = async (url, options = {}) => {
  url = String(url);
  if (!url.startsWith('https://fantasysports.yahooapis.com/') || (options.method && options.method !== 'GET')) { world.other.push(url); throw new Error('unexpected request'); }
  world.calls.push(url);
  if (world.fails) return new Response('unavailable', { status: 503 });
  return Response.json({ fantasy_content: { users: list([{ user: [{ guid: 'x' }, { games: list([game('nba', world.nba), game('nhl', world.nhl)]) }] }]) } });
};
const env = { MOCKS: kv };
const tick = async (iso, cron = INJURY_LOG_CRON) => {
  const waits = [];
  await worker.scheduled({ cron, scheduledTime: Date.parse(iso) }, env, { waitUntil: (p) => waits.push(p) });
  await Promise.all(waits);
  return kv.json('injuryLog');
};

// The code only routes on the exact text in wrangler.toml.
assert.ok(readFileSync(new URL('../wrangler.toml', import.meta.url), 'utf8').includes(`"${INJURY_LOG_CRON}"`));

// Pacific hours, in standard and daylight time.
for (const [iso, on] of [['2026-12-26T13:05:00Z', true], ['2026-12-26T12:50:00Z', false], ['2026-12-27T07:50:00Z', true], ['2026-12-27T08:05:00Z', false], ['2026-10-26T12:05:00Z', true], ['2026-10-26T11:50:00Z', false]]) assert.equal(isInjuryLogTime(new Date(iso)), on, iso);
assert.equal(await tick('2026-12-26T10:05:00Z'), null, 'nothing is read overnight');
assert.equal(world.calls.length, 0);

// The first read is a starting point. A player on two teams counts once.
const a = (status, note) => player(1, 'Player A', { status, note, eligible: ['PG'] });
world.nba = [team('900.l.1.t.1', [a('GTD', 'Knee'), player(2, 'Player B', { eligible: ['C'] })]), team('900.l.2.t.4', [a('GTD', 'Knee')])];
world.nhl = [team('901.l.1.t.1', [player(3, 'Player C', { eligible: ['D'] })])];
let log = await tick('2026-12-26T18:05:00Z');
assert.equal(world.calls.length, 1, 'one Yahoo request, and no league refresh');
assert.ok(world.calls[0].includes('users;use_login=1/games;game_keys=nba,nhl/teams/roster'));
assert.deepEqual(log.changes, []);
assert.deepEqual([Object.keys(log.sports.nba.players).length, Object.keys(log.sports.nhl.players).length], [2, 1]);
assert.equal(log.sports.nba.players['p.1'].status, 'GTD');

// A change is logged once, with the check before it.
world.nba = [team('900.l.1.t.1', [a('O', 'Knee'), player(4, 'New Pickup', { status: 'INJ', eligible: ['C'] })]), team('900.l.2.t.4', [a('O', 'Knee')])];
log = await tick('2026-12-26T18:20:00Z');
assert.equal(log.changes.length, 1, 'a pickup or a drop is not a status change');
assert.deepEqual(log.changes[0], { sport: 'nba', player: 'Player A', team: 'TST', from: 'GTD', to: 'O', fromNote: 'Knee', toNote: 'Knee', lastSeenBeforeAt: Date.parse('2026-12-26T18:05:00Z'), seenAt: Date.parse('2026-12-26T18:20:00Z') });
log = await tick('2026-12-26T18:35:00Z');
assert.equal(log.changes.length, 1);

// A failed read is counted, changes nothing, and widens the next window.
world.fails = true;
log = await tick('2026-12-26T18:50:00Z');
assert.equal(log.failedChecks, 1);
assert.match(log.lastFailure.reason, /503/);
assert.equal(log.sports.nba.players['p.1'].status, 'O');
world.fails = false;
world.nba = [team('900.l.1.t.1', [a()])];
log = await tick('2026-12-26T19:05:00Z');
assert.deepEqual([log.changes[1].from, log.changes[1].to, log.changes[1].lastSeenBeforeAt], ['O', '', Date.parse('2026-12-26T18:35:00Z')]);

// One sport going missing keeps its last statuses.
world.nhl = [];
log = await tick('2026-12-26T19:20:00Z');
assert.equal(log.failedChecks, 2);
assert.ok(log.sports.nhl.players['p.3']);

// Old changes are dropped after three weeks.
const later = nextInjuryLog(log, { nba: [], nhl: [] }, Date.parse('2027-02-01T18:05:00Z'), 'down');
assert.deepEqual([later.changes.length, later.checks], [0, log.checks + 1]);

// The four-hour refresh doesn't touch the log, and nothing was sent anywhere.
const saved = kv.data.get('injuryLog');
await tick('2026-12-26T20:17:00Z', '17 */4 * * *');
assert.equal(kv.data.get('injuryLog'), saved);
assert.deepEqual(world.other.filter((u) => /resend|mail/.test(u)), []);

// Reading the log is not open to everyone.
const gated = await worker.fetch(new Request('https://lab.test/api/injury-log'), { ...env, AUTH_TOKEN: 'fixture' }, {});
assert.equal(gated.status, 401);
console.log('injury log tests passed');
