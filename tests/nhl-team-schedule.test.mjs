import assert from 'node:assert/strict';
import worker from '../worker.js';

class MemoryKv {
  constructor(entries = {}) { this.data = new Map(Object.entries(entries)); }
  async get(key, options) {
    const value = this.data.get(key);
    if (value == null) return null;
    return options && options.type === 'json' ? JSON.parse(value) : value;
  }
  async put(key, value) { this.data.set(key, String(value)); }
}

// Mirrors the real club-schedule-season shape: a mix of preseason (gameType 1)
// and regular-season (gameType 2) games - only the latter should ever surface.
function nhlSeasonSchedule(regularDates) {
  return {
    games: [
      { gameType: 1, gameDate: '2026-09-20' },
      ...regularDates.map((d) => ({ gameType: 2, gameDate: d }))
    ]
  };
}

const nativeFetch = globalThis.fetch;
const calls = [];
globalThis.fetch = async (input) => {
  const url = String(input);
  calls.push(url);
  if (url.includes('/club-schedule-season/TOR/now')) return new Response(JSON.stringify(nhlSeasonSchedule(['2026-12-15', '2026-12-17', '2026-12-20'])), { status: 200 });
  if (url.includes('/club-schedule-season/MTL/now')) return new Response(JSON.stringify(nhlSeasonSchedule(['2026-12-16', '2026-12-18'])), { status: 200 });
  if (url.includes('/club-schedule-season/XYZ/now')) return new Response('', { status: 404 });
  throw new Error('Unexpected fetch: ' + url);
};

const kv = new MemoryKv();
const env = { MOCKS: kv };

// No ?teams= at all.
let res = await worker.fetch(new Request('https://draft.test/api/nhl/team-schedule'), env, {});
assert.equal(res.status, 400);

res = await worker.fetch(new Request('https://draft.test/api/nhl/team-schedule?teams=TOR,MTL'), env, {});
assert.equal(res.status, 200);
let data = await res.json();
assert.deepEqual(data.teams.TOR, ['2026-12-15', '2026-12-17', '2026-12-20'], 'preseason games are excluded, only regular season counts');
assert.deepEqual(data.teams.MTL, ['2026-12-16', '2026-12-18']);
assert.equal(calls.length, 2);

// A repeat request hits the per-team cache, not the NHL API again.
res = await worker.fetch(new Request('https://draft.test/api/nhl/team-schedule?teams=TOR,MTL'), env, {});
data = await res.json();
assert.deepEqual(data.teams.TOR, ['2026-12-15', '2026-12-17', '2026-12-20']);
assert.equal(calls.length, 2, 'cached teams are not re-fetched');

// A team sharing an already-cached one only fetches the new one.
res = await worker.fetch(new Request('https://draft.test/api/nhl/team-schedule?teams=TOR,XYZ'), env, {});
assert.equal(calls.length, 3, 'TOR reused from cache; only XYZ is a new fetch');
data = await res.json();
assert.deepEqual(data.teams.TOR, ['2026-12-15', '2026-12-17', '2026-12-20']);
assert.equal(data.teams.XYZ, undefined);
assert.ok(data.errors.XYZ);
assert.equal(res.status, 200, 'a partial failure still returns the teams that succeeded');

globalThis.fetch = nativeFetch;
console.log('NHL full-season team schedule: regular-season filtering, per-team caching and partial-failure handling passed.');
