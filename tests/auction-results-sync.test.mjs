import assert from 'node:assert/strict';
import worker from '../worker.js';

async function runScheduled(env) {
  let pending;
  await worker.scheduled({ scheduledTime: Date.now() }, env, { waitUntil(p) { pending = p; } });
  await pending;
}

class MemoryKv {
  constructor(entries = {}) { this.data = new Map(Object.entries(entries)); }
  async get(key, options) {
    const value = this.data.get(key);
    if (value == null) return null;
    return options && options.type === 'json' ? JSON.parse(value) : value;
  }
  async put(key, value) { this.data.set(key, String(value)); }
  async list({ prefix = '' } = {}) {
    return { keys: [...this.data.keys()].filter((key) => key.startsWith(prefix)).map((name) => ({ name })) };
  }
}

function draftResultsPayload(pick) {
  return { fantasy_content: { league: [{}, { draft_results: { 0: { draft_result: pick } } }] } };
}
function teamsPayload(teams) {
  return { fantasy_content: { league: [{}, { teams: Object.fromEntries(teams.map((t, i) => [i, { team: [t] }])) }] } };
}
function playersPayload(players) {
  return { fantasy_content: { players: Object.fromEntries(players.map((p, i) => [i, { player: [p] }])) } };
}
function stubYahoo({ pick, teamName, playerKey, playerName }) {
  globalThis.fetch = async (input) => {
    const url = String(input);
    if (url.includes('/league/478.l.98050/draftresults')) return new Response(JSON.stringify(draftResultsPayload(pick)), { status: 200 });
    if (url.includes('/league/478.l.98050/teams')) return new Response(JSON.stringify(teamsPayload([{ team_key: '478.l.98050.t.1', name: teamName }])), { status: 200 });
    if (url.includes('/players;player_keys=')) return new Response(JSON.stringify(playersPayload([{ player_key: playerKey, name: { full: playerName } }])), { status: 200 });
    throw new Error('Unexpected fetch: ' + url);
  };
}

const leagueId = 'goz-test';
const kv = new MemoryKv({
  [`league:${leagueId}`]: JSON.stringify({ id: leagueId, name: 'Game of Zones Dynasty', platform: 'yahoo', draftType: 'auction', yahooLeagueKey: '478.l.98050', sport: 'nba' }),
  'yahooAuth:default': JSON.stringify({ access_token: 'tok', refresh_token: 'r', expires_at: Date.now() + 36e5 })
});
const env = { MOCKS: kv, PUBLIC_ORIGIN: 'https://draft.test' };
const nativeFetch = globalThis.fetch;

stubYahoo({ pick: { pick: '1', round: '1', team_key: '478.l.98050.t.1', player_key: '466.p.1', cost: '45' }, teamName: 'Jenna Jameson', playerKey: '466.p.1', playerName: 'Cade Cunningham' });

// No cache yet: the public read route says so without needing Yahoo at all.
let response = await worker.fetch(new Request(`https://draft.test/api/auction-results?league=${leagueId}`), env, {});
assert.equal(response.status, 404);

// The scheduled refresh (no admin session, no manual click) populates the
// cache using only the stored app-level Yahoo token.
await runScheduled(env);
response = await worker.fetch(new Request(`https://draft.test/api/auction-results?league=${leagueId}`), env, {});
assert.equal(response.status, 200);
let data = await response.json();
assert.equal(data.results.length, 1);
assert.equal(data.results[0].name, 'Cade Cunningham');
assert.equal(data.results[0].team, 'Jenna Jameson');
assert.equal(data.results[0].cost, 45);
assert.equal(data.results[0].keeper, false);

// The admin-only manual route still works standalone, and also refreshes the
// same public cache (so a forced sync doesn't go stale relative to it).
stubYahoo({ pick: { pick: '1', round: '1', team_key: '478.l.98050.t.1', player_key: '466.p.2', cost: '50' }, teamName: 'Jenna Jameson', playerKey: '466.p.2', playerName: 'Giannis Antetokounmpo' });
response = await worker.fetch(new Request(`https://draft.test/api/yahoo/draft-results?league=${leagueId}`), env, {});
assert.equal(response.status, 200);
data = await response.json();
assert.equal(data.results[0].name, 'Giannis Antetokounmpo');
response = await worker.fetch(new Request(`https://draft.test/api/auction-results?league=${leagueId}`), env, {});
data = await response.json();
assert.equal(data.results[0].name, 'Giannis Antetokounmpo', 'manual sync refreshed the shared public cache too');

// An explicit ?key= probe of a different Yahoo league must not overwrite this
// league's own cached results.
response = await worker.fetch(new Request(`https://draft.test/api/yahoo/draft-results?league=${leagueId}&key=478.l.99999`), env, {});
assert.equal(response.status, 502, 'a different league key is not resolvable against these stubbed responses');
response = await worker.fetch(new Request(`https://draft.test/api/auction-results?league=${leagueId}`), env, {});
data = await response.json();
assert.equal(data.results[0].name, 'Giannis Antetokounmpo', 'untouched by the failed probe');

globalThis.fetch = nativeFetch;
console.log('Official Yahoo auction results: scheduled auto-sync, admin manual sync and public read-only caching passed.');
