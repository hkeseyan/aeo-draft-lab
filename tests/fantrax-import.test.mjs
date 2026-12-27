import assert from 'node:assert/strict';
import worker from '../worker.js';

// Accounts are off when GOOGLE_CLIENT_ID/SECRET are absent, which makes the
// caller an admin — enough to reach the import route without a real session.
const kv = { get: async () => null, put: async () => {}, delete: async () => {}, list: async () => ({ keys: [] }) };
// FANTRAX_API_KEY stands in for an approved multi-league key so the existing
// behavior below can still be tested; the key-resolution/missing-key paths
// get their own dedicated section at the end of this file.
const env = { MOCKS: kv, FANTRAX_API_KEY: 'test-fantrax-key' };

function stubFantrax(responses) {
  globalThis.fetch = async (url) => {
    const u = String(url);
    assert.match(u, /[?&]apiKey=test-fantrax-key(&|$)/, 'every Fantrax call must carry the resolved apiKey: ' + u);
    const key = u.includes('getLeagueInfo') ? 'info' : u.includes('getTeamRosters') ? 'rosters' : u.includes('getPlayerIds') ? 'ids' : u.includes('getAdp') ? 'adp' : null;
    assert.ok(key, 'unexpected outbound request: ' + u);
    return { ok: true, status: 200, json: async () => responses[key] || {} };
  };
}
const call = (id) => worker.fetch(new Request(`https://x.test/api/import/fantrax/${id}`), env, {});
const callAdp = () => worker.fetch(new Request('https://x.test/api/nhl/fantrax-adp'), env, {});

// ---- public NHL market ADP ------------------------------------------------
stubFantrax({ adp: [
  { name: 'MacKinnon, Nathan', pos: 'C', id: '02f9l', ADP: 1.55 },
  { name: 'McDavid, Connor', pos: 'C', id: '02un4', ADP: 1.64 },
  { name: 'Bad Row', pos: 'D', id: 'bad', ADP: null },
] });
let adpRes = await callAdp();
let adpBody = await adpRes.json();
assert.equal(adpRes.status, 200);
assert.deepEqual(adpBody, [
  { name: 'MacKinnon, Nathan', adp: 1.55, pos: 'C', id: '02f9l' },
  { name: 'McDavid, Connor', adp: 1.64, pos: 'C', id: '02un4' },
]);

// ---- happy path -----------------------------------------------------------
stubFantrax({
  info: {
    leagueName: 'Puck Dynasty',
    draftType: 'SNAKE_DRAFT',
    rosterInfo: { maxTotalPlayers: 20 },
    teamInfo: { t1: { name: 'Ice Cold', id: 't1' }, t2: { name: 'Blue Line', id: 't2' } },
    playerInfo: {
      p1: { name: 'Connor McDavid', eligiblePos: 'C/LW' },
      p2: { firstName: 'Cale', lastName: 'Makar', eligiblePos: 'D' },
      p3: { fullName: 'Igor Shesterkin', eligiblePos: 'G' },
      p4: { eligiblePos: 'LW/RW' },
    },
  },
  rosters: {
    period: 1,
    rosters: {
      t1: { teamName: 'Ice Cold', rosterItems: [{ id: 'p1', position: 'C' }, { id: 'p2', position: 'D' }] },
      t2: { teamName: 'Blue Line', rosterItems: [{ id: 'p3', position: 'G' }] },
    },
  },
});
let res = await call('abc123');
let body = await res.json();
assert.equal(res.status, 200, 'happy path should succeed');
assert.equal(body.name, 'Puck Dynasty');
assert.equal(body.teams, 2);
assert.deepEqual(body.owners, ['Ice Cold', 'Blue Line']);
assert.deepEqual(body.ownerSlot, { 'Ice Cold': 1, 'Blue Line': 2 });
assert.equal(body.draftType, 'snake', 'SNAKE_DRAFT should map to snake');
assert.equal(body.rosterSize, 20);
assert.equal(body.rostersRaw,
  'Ice Cold|Connor McDavid|FA|NONE\nIce Cold|Cale Makar|FA|NONE\nBlue Line|Igor Shesterkin|FA|NONE',
  'all three name spellings should resolve');
assert.equal(body.platform, 'fantrax');
assert.equal(body.platformEligibility.fantrax['connor mcdavid'], 'C/LW');

// ---- Fantrax reports failure in the body, with HTTP 200 -------------------
stubFantrax({
  info: { error: { code: 'WARNING', message: "Invalid 'leagueId' parameter - league ID: nope not found" } },
  rosters: { error: { code: 'INVALID_LEAGUE_ID', message: 'Missing or invalid league ID.' } },
});
res = await call('nope');
body = await res.json();
assert.equal(res.status, 404, 'a 200-with-error body must not be treated as success');
assert.match(body.error, /Invalid 'leagueId'/);

// ---- two franchises sharing a display name -------------------------------
stubFantrax({
  info: { leagueName: 'Dupes', teamInfo: {}, playerInfo: { p1: { name: 'A Player' }, p2: { name: 'B Player' } } },
  rosters: {
    rosters: {
      t1: { teamName: 'The Kings', rosterItems: [{ id: 'p1' }] },
      t2: { teamName: 'The Kings', rosterItems: [{ id: 'p2' }] },
    },
  },
});
res = await call('dupes');
body = await res.json();
assert.deepEqual(body.owners, ['The Kings', 'The Kings (2)'], 'duplicate names must not collapse two rosters into one');
assert.equal(body.rostersRaw, 'The Kings|A Player|FA|NONE\nThe Kings (2)|B Player|FA|NONE');

// ---- player dictionary missing an entry ----------------------------------
stubFantrax({
  info: { leagueName: 'Sparse', teamInfo: {}, playerInfo: { p1: { name: 'Known Guy' } } },
  rosters: { rosters: { t1: { teamName: 'T', rosterItems: [{ id: 'p1' }, { id: 'p9' }] } } },
});
res = await call('sparse');
body = await res.json();
assert.match(body.rostersRaw, /T\|Known Guy\|FA\|NONE/);
assert.match(body.rostersRaw, /T\|p9\|FA\|NONE/, 'an unnamed player keeps its id rather than vanishing');
assert.match(body._note, /1 roster entries kept their Fantrax player id/);

// ---- auction leagues -----------------------------------------------------
stubFantrax({
  info: { leagueName: 'Cap', draftSettings: { draftType: 'AUCTION' }, teamInfo: {}, playerInfo: {} },
  rosters: { rosters: { t1: { teamName: 'T', rosterItems: [] } } },
});
body = await (await call('cap')).json();
assert.equal(body.draftType, 'auction', 'draftType should also be read from draftSettings');

// ---- a hockey league that rosters one combined forward slot ---------------
stubFantrax({
  info: {
    leagueName: 'Forwards Only',
    rosterInfo: { maxTotalPlayers: 18, positionConstraints: { F: {}, D: {}, G: {}, Res: {} } },
    teamInfo: {}, playerInfo: { p1: { name: 'A Forward' } },
  },
  rosters: { rosters: { t1: { teamName: 'T', rosterItems: [{ id: 'p1' }] } } },
});
body = await (await call('fdg')).json();
assert.deepEqual(body.rosterPositions, ['F', 'D', 'G'], 'F/D/G leagues report their own roster positions');
assert.match(body._note, /combined forward slot/);

// ---- a league that does split the forwards keeps the sport's positions ----
stubFantrax({
  info: {
    leagueName: 'Split Forwards',
    rosterInfo: { maxTotalPlayers: 20, positionConstraints: { C: {}, LW: {}, RW: {}, D: {}, G: {} } },
    teamInfo: {}, playerInfo: {},
  },
  rosters: { rosters: { t1: { teamName: 'T', rosterItems: [] } } },
});
body = await (await call('split')).json();
assert.deepEqual(body.rosterPositions, ['C','LW','RW','D','G'], 'a league that splits forwards keeps C/LW/RW');

// ---- no constraints reported at all --------------------------------------
stubFantrax({
  info: { leagueName: 'Bare', teamInfo: {}, playerInfo: {} },
  rosters: { rosters: { t1: { teamName: 'T', rosterItems: [] } } },
});
body = await (await call('bare')).json();
assert.equal(body.rosterPositions, null, 'missing constraints must not invent a position list');

// ---- no API key configured anywhere: a clear local error, no network call ---
globalThis.fetch = async (url) => { throw new Error('should never call Fantrax with no key resolved: ' + url); };
const noKeyEnv = { MOCKS: kv };
let noKeyRes = await worker.fetch(new Request('https://x.test/api/import/fantrax/anyid'), noKeyEnv, {});
assert.equal(noKeyRes.status, 400);
assert.match((await noKeyRes.json()).error, /No Fantrax API key configured/);
noKeyRes = await worker.fetch(new Request('https://x.test/api/nhl/fantrax-adp'), noKeyEnv, {});
assert.equal(noKeyRes.status, 400);
assert.match((await noKeyRes.json()).error, /No Fantrax API key configured/);

// ---- admin can set/clear a per-league key, stored separately from any public profile ---
const keyStore = {};
const authKv = {
  get: async (k, opts) => { const v = keyStore[k]; return v == null ? null : (opts?.type === 'json' ? v : JSON.stringify(v)); },
  put: async (k, v) => { keyStore[k] = JSON.parse(v); },
  delete: async (k) => { delete keyStore[k]; },
  list: async ({ prefix }) => ({ keys: Object.keys(keyStore).filter((k) => k.startsWith(prefix)).map((name) => ({ name })) })
};
const authEnv = { MOCKS: authKv };
let putRes = await worker.fetch(new Request('https://x.test/api/fantrax-auth/single123', { method: 'PUT', body: JSON.stringify({ apiKey: 'solo-key' }) }), authEnv, {});
assert.equal(putRes.status, 200);
assert.equal((await putRes.json()).saved, true);

// A per-league key takes priority over any global key, and is resolved even
// with no FANTRAX_API_KEY secret configured at all (the single-league case).
globalThis.fetch = async (url) => {
  assert.match(String(url), /[?&]apiKey=solo-key(&|$)/, 'the per-league key must be used: ' + url);
  return { ok: true, status: 200, json: async () => ({}) };
};
let importRes = await worker.fetch(new Request('https://x.test/api/import/fantrax/single123'), authEnv, {});
assert.equal(importRes.status, 200);

// The league-agnostic ADP call falls back to any already-issued single-league
// key when no global multi-league key is configured yet, per Fantrax's own
// docs (a single-league key also works for Retrieve Player Info/getAdp).
globalThis.fetch = async (url) => {
  assert.match(String(url), /[?&]apiKey=solo-key(&|$)/, 'ADP must fall back to an available single-league key: ' + url);
  return { ok: true, status: 200, json: async () => ([]) };
};
let fallbackAdpRes = await worker.fetch(new Request('https://x.test/api/nhl/fantrax-adp'), authEnv, {});
assert.equal(fallbackAdpRes.status, 200);

let delRes = await worker.fetch(new Request('https://x.test/api/fantrax-auth/single123', { method: 'DELETE' }), authEnv, {});
assert.equal(delRes.status, 200);
assert.equal((await delRes.json()).deleted, true);
assert.equal(keyStore['fantraxAuth:single123'], undefined, 'the per-league key is gone after delete');

console.log('Fantrax import: all checks passed.');
