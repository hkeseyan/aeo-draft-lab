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

function espnSchedule(dates) {
  return { events: dates.map((date) => ({ date: date + 'T02:00Z' })) };
}

const nativeFetch = globalThis.fetch;
const calls = [];
globalThis.fetch = async (input) => {
  const url = String(input);
  calls.push(url);
  if (url.includes('/teams/gs/schedule')) return new Response(JSON.stringify(espnSchedule(['2026-12-15', '2026-12-17', '2026-12-20'])), { status: 200 });
  if (url.includes('/teams/lal/schedule')) return new Response(JSON.stringify(espnSchedule(['2026-12-16', '2026-12-18'])), { status: 200 });
  if (url.includes('/teams/xyz/schedule')) return new Response('', { status: 404 });
  throw new Error('Unexpected fetch: ' + url);
};

const kv = new MemoryKv();
const env = { MOCKS: kv };

// No ?teams= at all.
let res = await worker.fetch(new Request('https://draft.test/api/nba/schedule'), env, {});
assert.equal(res.status, 400);

// The pool's own team codes get translated to ESPN's slugs (GSW -> gs, LAL -> lal).
res = await worker.fetch(new Request('https://draft.test/api/nba/schedule?teams=GSW,LAL'), env, {});
assert.equal(res.status, 200);
let data = await res.json();
assert.deepEqual(data.teams.GSW, ['2026-12-15', '2026-12-17', '2026-12-20']);
assert.deepEqual(data.teams.LAL, ['2026-12-16', '2026-12-18']);
assert.equal(calls.length, 2);

// A repeat request for the same teams hits the per-team cache, not ESPN again.
res = await worker.fetch(new Request('https://draft.test/api/nba/schedule?teams=GSW,LAL'), env, {});
data = await res.json();
assert.deepEqual(data.teams.GSW, ['2026-12-15', '2026-12-17', '2026-12-20']);
assert.equal(calls.length, 2, 'cached teams are not re-fetched');

// A team sharing an already-cached one only fetches the new one.
res = await worker.fetch(new Request('https://draft.test/api/nba/schedule?teams=GSW,XYZ'), env, {});
assert.equal(calls.length, 3, 'GSW reused from cache; only XYZ is a new fetch');
data = await res.json();
assert.deepEqual(data.teams.GSW, ['2026-12-15', '2026-12-17', '2026-12-20']);
assert.equal(data.teams.XYZ, undefined);
assert.ok(data.errors.XYZ);
assert.equal(res.status, 200, 'a partial failure still returns the teams that succeeded');

globalThis.fetch = nativeFetch;
console.log('NBA schedule: team-code translation, per-team caching and partial-failure handling passed.');
