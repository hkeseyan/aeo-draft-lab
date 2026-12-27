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

function espnInjuries(entries) {
  // entries: [[team, [{name, status, fantasyStatus, returnDate, comment}]]]
  return {
    injuries: entries.map(([team, players]) => ({
      displayName: team,
      injuries: players.map((p) => ({
        athlete: { displayName: p.name },
        status: p.status,
        shortComment: p.comment || '',
        details: p.returnDate ? { fantasyStatus: { abbreviation: p.fantasyStatus || 'OUT' }, returnDate: p.returnDate } : undefined
      }))
    }))
  };
}

const nativeFetch = globalThis.fetch;
const calls = [];
globalThis.fetch = async (input) => {
  const url = String(input);
  calls.push(url);
  if (url.includes('/basketball/nba/injuries')) return new Response(JSON.stringify(espnInjuries([
    ['Atlanta Hawks', [{ name: 'Jalen Johnson', status: 'Out', fantasyStatus: 'OUT', returnDate: '2026-12-29', comment: 'Sprained ankle.' }]],
    ['Boston Celtics', [{ name: 'No Date Guy', status: 'Questionable' }]], // no details.returnDate at all -- must be dropped, not kept as an empty string
  ])), { status: 200 });
  if (url.includes('/hockey/nhl/injuries')) return new Response('', { status: 503 });
  throw new Error('Unexpected fetch: ' + url);
};

const kv = new MemoryKv();
const env = { MOCKS: kv };

// Unknown or missing sport is a clear 400, not a silent default.
let res = await worker.fetch(new Request('https://draft.test/api/injuries'), env, {});
assert.equal(res.status, 400);
res = await worker.fetch(new Request('https://draft.test/api/injuries?sport=nfl'), env, {});
assert.equal(res.status, 400);

// NBA: flattens team->injuries into one list, keyed by the exact fields the
// games-likely-missed estimate needs, and drops an entry that has no real
// returnDate rather than fabricating one.
res = await worker.fetch(new Request('https://draft.test/api/injuries?sport=nba'), env, {});
assert.equal(res.status, 200);
let data = await res.json();
assert.equal(data.players.length, 1, 'the entry with no details.returnDate is dropped, not kept as a fake unknown date');
assert.deepEqual(data.players[0], { name: 'Jalen Johnson', team: 'Atlanta Hawks', status: 'Out', fantasyStatus: 'OUT', returnDate: '2026-12-29', comment: 'Sprained ankle.' });
assert.equal(calls.length, 1);

// A repeat request for the same sport hits the cache, not ESPN again.
res = await worker.fetch(new Request('https://draft.test/api/injuries?sport=nba'), env, {});
data = await res.json();
assert.equal(data.players.length, 1);
assert.equal(calls.length, 1, 'cached sport is not re-fetched');

// NHL is a completely separate cache entry from NBA, and a real upstream
// failure is a clear 502, not a silently empty list.
res = await worker.fetch(new Request('https://draft.test/api/injuries?sport=nhl'), env, {});
assert.equal(res.status, 502);
assert.match((await res.json()).error, /ESPN injuries request failed/);
assert.equal(calls.length, 2);

globalThis.fetch = nativeFetch;
console.log('ESPN injuries: sport validation, team->player flattening, missing-returnDate exclusion, per-sport caching and upstream-failure tests passed.');
