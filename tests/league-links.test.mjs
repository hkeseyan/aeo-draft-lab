import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import worker from '../worker.js';

const calls = [];
let commish = {};
const context = { window: {}, fetch: async (path, options = {}) => {
  calls.push([options.method || 'GET', path, options.body && JSON.parse(options.body)]);
  return { ok: true, json: async () => (path.startsWith('/api/commish') ? commish : options.body ? JSON.parse(options.body) : { ok: true }) };
} };
vm.runInNewContext(fs.readFileSync('public/league-links.js', 'utf8'), context);
const { LeagueLinks: links } = context.window;

const leagues = () => ({
  hand: { id: 'hand', name: 'Peak D23', sport: 'nfl', leagueType: 'dynasty', irSlots: 3, scoringLabel: 'TBD', starters: { QB: 1 } },
  imported: { id: 'imported', name: 'Peak D23 [Dynasty] $25 ', sport: 'nfl', sleeperLeagueId: '1', leagueType: 'redraft', irSlots: 0, scoringLabel: 'Imported', starters: { QB: 2 }, meOwner: 'me' },
  other: { id: 'other', name: 'Peak D24', sport: 'nfl' },
  basketball: { id: 'basketball', name: 'Peak D23', sport: 'nba' },
  practice: { id: 'practice', name: 'Peak D23', sport: 'nfl', mock: true },
});
assert.equal(links.label(leagues().imported), 'Peak D23 [Dynasty] $25  — Sleeper ✓');
assert.equal(links.label(leagues().hand), 'Peak D23 — not linked');
const groups = links.duplicates(leagues());
assert.equal(groups.length, 1);
assert.equal(groups[0].keep.id, 'imported');
assert.deepEqual(groups[0].remove.map((p) => p.id).join(), 'hand');

// The linked copy takes the hand-made settings, keeps its link and team.
const all = leagues();
const done = await links.removeCopies(links.duplicates(all), all, {});
assert.equal(done.removed.join(), 'Peak D23');
assert.equal(all.hand, undefined);
assert.equal(all.imported.leagueType, 'dynasty');
assert.equal(all.imported.irSlots, 3);
assert.equal(all.imported.scoringLabel, 'Imported');
assert.equal(all.imported.sleeperLeagueId, '1');
assert.equal(all.imported.meOwner, 'me');
assert.deepEqual(calls.map((c) => c[0] + ' ' + c[1]), ['GET /api/commish?league=hand', 'PUT /api/leagues/imported', 'DELETE /api/leagues/hand']);

// A copy with members or dues is never deleted.
calls.length = 0;
commish = { members: [{ name: 'x' }] };
const kept = leagues();
assert.equal((await links.removeCopies(links.duplicates(kept), kept, {})).removed.length, 0);
assert.ok(kept.hand && !calls.some((c) => c[0] === 'DELETE'));

// The schedule refreshes a linked Sleeper football league without extra setup,
// unless it was switched off.
const data = new Map([
  ['league:on', JSON.stringify({ id: 'on', name: 'On', sport: 'nfl', sleeperLeagueId: '111' })],
  ['league:off', JSON.stringify({ id: 'off', name: 'Off', sport: 'nfl', sleeperLeagueId: '222' })],
  ['leagueSource:off', JSON.stringify({ enabled: false })],
  ['league:nba', JSON.stringify({ id: 'nba', name: 'Nba', sport: 'nba', sleeperLeagueId: '333' })],
]);
const kv = {
  get: async (k, o) => (data.has(k) ? (o?.type === 'json' ? JSON.parse(data.get(k)) : data.get(k)) : null),
  put: async (k, v) => data.set(k, v),
  delete: async (k) => data.delete(k),
  list: async ({ prefix }) => ({ keys: [...data.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })) }),
};
const seen = [];
const native = globalThis.fetch;
globalThis.fetch = async (input) => {
  seen.push(String(input));
  return { ok: true, json: async () => ({}) };
};
const log = console.error;
console.error = () => {};
let pending;
worker.scheduled({ scheduledTime: Date.parse('2027-01-05T12:17:00Z') }, { MOCKS: kv }, { waitUntil(p) { pending = p; } });
await pending;
console.error = log;
globalThis.fetch = native;
assert.ok(seen.some((u) => u.includes('/league/111')));
assert.ok(!seen.some((u) => u.includes('/league/222') || u.includes('/league/333')));
console.log('League links: labels, duplicate detection, safe removal and default Sleeper refresh passed.');
