import assert from 'node:assert/strict';
import worker from '../worker.js';
import {
  NBA_SCHEDULE_TTL_MS,
  advanceNbaSeasonRefresh,
  buildNbaSeasonSnapshot,
  currentNbaSeason,
  fetchGameSchedule,
  nbaRefreshKey,
  nbaSeasonKey,
  nbaTeamsScheduleResponse,
} from '../waiver-schedules.js';

class MemoryKv {
  constructor(entries = {}) { this.data = new Map(Object.entries(entries)); }
  async get(key, options) {
    const value = this.data.get(key);
    if (value == null) return null;
    return options && options.type === 'json' ? JSON.parse(value) : value;
  }
  async put(key, value) { this.data.set(key, String(value)); }
  async delete(key) { this.data.delete(key); }
}

const bdlGame = ({ id, season = 2026, away, home, datetime, status = 'scheduled', postseason = false, istStage = null, postponed = false }) => ({
  id,
  season,
  postseason,
  postponed,
  ist_stage: istStage,
  status_state: status,
  datetime,
  date: datetime ? datetime.slice(0, 10) : null,
  visitor_team: { abbreviation: away },
  home_team: { abbreviation: home },
});

const season = currentNbaSeason();
const now = Date.parse('2026-12-27T12:00:00Z');
const kv = new MemoryKv();
const env = { MOCKS: kv, BALLDONTLIE_API_KEY: 'test-key' };

// 1. Missing ?teams= returns 400.
let res = await worker.fetch(new Request('https://draft.test/api/nba/schedule'), env, {});
assert.equal(res.status, 400);

// 2. Cold cache returns 503 with clear message (never calls ESPN).
const nativeFetch = globalThis.fetch;
globalThis.fetch = async (url) => { throw new Error('Unexpected live fetch during read: ' + url); };
try {
  res = await worker.fetch(new Request('https://draft.test/api/nba/schedule?teams=GSW,LAL'), env, {});
  assert.equal(res.status, 503);
} finally {
  globalThis.fetch = nativeFetch;
}

// 3. Resumable refresh paginates regular + IST, excludes postseason/postponed/Cup final, publishes snapshot.
const regularPage1 = {
  data: [
    bdlGame({ id: 1, season, away: 'GSW', home: 'LAL', datetime: '2026-12-28T03:00:00Z' }), // Dec 27 ET
    bdlGame({ id: 2, season, away: 'NOP', home: 'PHX', datetime: '2026-12-29T02:00:00Z' }), // Dec 28 ET
    bdlGame({ id: 3, season, away: 'UTA', home: 'BOS', datetime: '2026-12-29T23:00:00Z', postponed: true }), // excluded
  ],
  meta: { next_cursor: 100 },
};
const regularPage2 = {
  data: [
    bdlGame({ id: 4, season, away: 'UTA', home: 'BOS', datetime: '2026-12-30T00:00:00Z' }), // Dec 29 ET
    bdlGame({ id: 5, season, away: 'BOS', home: 'LAL', datetime: '2027-04-20T00:00:00Z', postseason: true }), // excluded
  ],
  meta: { next_cursor: null },
};
const istPage1 = {
  data: [
    bdlGame({ id: 6, season, away: 'LAL', home: 'GSW', datetime: '2026-12-09T03:00:00Z', istStage: 'quarterfinal' }), // Dec 8 ET (counts)
    bdlGame({ id: 7, season, away: 'BOS', home: 'LAL', datetime: '2026-12-16T01:00:00Z', istStage: 'championship' }), // excluded
  ],
  meta: { next_cursor: null },
};

const fetchCalls = [];
const stubFetch = async (input) => {
  const url = new URL(String(input));
  fetchCalls.push(`${url.searchParams.get('season_type')}:${url.searchParams.get('cursor') || 'start'}`);
  if (url.searchParams.get('season_type') === 'regular' && !url.searchParams.get('cursor')) return Response.json(regularPage1);
  if (url.searchParams.get('season_type') === 'regular' && url.searchParams.get('cursor') === '100') return Response.json(regularPage2);
  if (url.searchParams.get('season_type') === 'ist') return Response.json(istPage1);
  throw new Error('Unexpected URL: ' + url);
};

// First tick with maxPages=2 pauses cleanly in IST without publishing partial season.
let refresh = await advanceNbaSeasonRefresh(kv, { key: 'test-key', season, fetchImpl: stubFetch, intervalMs: 0, maxPages: 2, now });
assert.equal(refresh.status, 'in_progress');
assert.equal(refresh.kind, 'ist');
assert.equal(await kv.get(nbaSeasonKey(season), { type: 'json' }), null);
assert.ok(await kv.get(nbaRefreshKey(season), { type: 'json' }));

// Second tick finishes IST and publishes canonical snapshot.
refresh = await advanceNbaSeasonRefresh(kv, { key: 'test-key', season, fetchImpl: stubFetch, intervalMs: 0, maxPages: 2, now });
assert.equal(refresh.status, 'published');
assert.equal(refresh.gameCount, 4); // ids 1, 2, 4, 6
assert.equal(await kv.get(nbaRefreshKey(season), { type: 'json' }), null);

// Fresh snapshot skips API calls.
const callsBeforeFresh = fetchCalls.length;
refresh = await advanceNbaSeasonRefresh(kv, { key: 'test-key', season, fetchImpl: stubFetch, intervalMs: 0, now: now + 60_000 });
assert.equal(refresh.status, 'fresh');
assert.equal(fetchCalls.length, callsBeforeFresh);

// 4. Failed refresh (429) never overwrites last-known-good canonical snapshot.
const priorSnap = await kv.get(nbaSeasonKey(season), { type: 'json' });
refresh = await advanceNbaSeasonRefresh(kv, {
  key: 'test-key',
  season,
  fetchImpl: async () => new Response('', { status: 429 }),
  intervalMs: 0,
  now: now + NBA_SCHEDULE_TTL_MS + 1000,
});
assert.equal(refresh.status, 'error');
assert.deepEqual(await kv.get(nbaSeasonKey(season), { type: 'json' }), priorSnap);

// 5. GET /api/nba/schedule reads canonical snapshot, normalizes aliases, handles partial failure.
res = await worker.fetch(new Request('https://draft.test/api/nba/schedule?teams=GSW,NOP,PHX,UTAH,XYZ'), env, {});
assert.equal(res.status, 200);
let data = await res.json();
assert.equal(data.provider, 'balldontlie');
assert.deepEqual(data.teams.GSW, ['2026-12-08', '2026-12-27']);
assert.deepEqual(data.teams.NOP, ['2026-12-28']);
assert.deepEqual(data.teams.PHX, ['2026-12-28']);
assert.deepEqual(data.teams.UTAH, ['2026-12-29']);
assert.equal(data.teams.XYZ, undefined);
assert.ok(data.errors.XYZ);

// 6. Stale canonical snapshot is still served with stale: true.
const staleKv = new MemoryKv({
  [nbaSeasonKey(season)]: JSON.stringify({ ...priorSnap, fetchedAt: Date.now() - NBA_SCHEDULE_TTL_MS - 5000 }),
});
res = await worker.fetch(new Request('https://draft.test/api/nba/schedule?teams=GSW'), { MOCKS: staleKv }, {});
assert.equal(res.status, 200);
data = await res.json();
assert.equal(data.stale, true);
assert.ok(data.warning);
assert.deepEqual(data.teams.GSW, ['2026-12-08', '2026-12-27']);

// 7. Admin gate on POST /api/nba/schedule/refresh.
const authEnv = {
  MOCKS: kv,
  GOOGLE_CLIENT_ID: 'cid',
  GOOGLE_CLIENT_SECRET: 'csec',
  BALLDONTLIE_API_KEY: 'test-key',
};
res = await worker.fetch(new Request('https://draft.test/api/nba/schedule/refresh', { method: 'POST' }), authEnv, {});
assert.equal(res.status, 401);

// 8. Waiver Lab fetchGameSchedule reads canonical snapshot, maps Yahoo codes (NOR->NOP, PHO->PHX, UTH->UTA), counts each game once.
const window = { start: '2026-12-27', end: '2026-12-29', days: ['2026-12-27', '2026-12-28', '2026-12-29'] };
let sched = await fetchGameSchedule(kv, 'nba', window, { env, season, now });
assert.equal(sched.provider, 'balldontlie');
assert.equal(sched.stale, false);
assert.deepEqual(sched.dayCounts, { '2026-12-27': 1, '2026-12-28': 1, '2026-12-29': 1 });
assert.deepEqual(sched.teams.NOP, ['2026-12-28']);
assert.deepEqual(sched.teams.PHX, ['2026-12-28']);
assert.deepEqual(sched.teams.UTA, ['2026-12-29']);
assert.deepEqual(sched.teams.GSW, ['2026-12-27']);

// 9. When canonical snapshot is absent, Waiver Lab fetches just the window from BALLDONTLIE and caches it.
const windowKv = new MemoryKv();
let windowCalls = 0;
sched = await fetchGameSchedule(windowKv, 'nba', window, {
  env,
  season,
  now,
  intervalMs: 0,
  fetchImpl: async (input) => {
    windowCalls++;
    const u = new URL(String(input));
    assert.equal(u.searchParams.get('start_date'), '2026-12-27');
    assert.equal(u.searchParams.get('end_date'), '2026-12-29');
    return Response.json({
      data: u.searchParams.get('season_type') === 'regular'
        ? [bdlGame({ id: 9, season, away: 'NOR', home: 'PHO', datetime: '2026-12-29T02:00:00Z' })]
        : [],
      meta: { next_cursor: null },
    });
  },
});
assert.equal(windowCalls, 2); // regular + ist
assert.equal(sched.dayCounts['2026-12-28'], 1);
assert.deepEqual(sched.teams.NOP, ['2026-12-28']);

// Failing refresh returns last-known-good window cache as stale.
sched = await fetchGameSchedule(windowKv, 'nba', window, {
  env,
  season,
  now: now + 7 * 60 * 60 * 1000,
  intervalMs: 0,
  fetchImpl: async () => new Response('', { status: 500 }),
});
assert.equal(sched.stale, true);
assert.ok(sched.warning);
assert.deepEqual(sched.teams.NOP, ['2026-12-28']);

// No key and no cache throws explicit fallback message.
await assert.rejects(
  () => fetchGameSchedule(new MemoryKv(), 'nba', window, { season, now }),
  /paste schedule CSV/i
);

// Refresh without an API key is skipped.
refresh = await advanceNbaSeasonRefresh(new MemoryKv(), { season, intervalMs: 0, now });
assert.equal(refresh.status, 'skipped');

// A paging cursor that repeats returns an error result.
refresh = await advanceNbaSeasonRefresh(new MemoryKv(), {
  key: 'test-key',
  season,
  fetchImpl: async () => Response.json({ data: [], meta: { next_cursor: 100 } }),
  intervalMs: 0,
  now,
});
assert.equal(refresh.status, 'error');
assert.match(refresh.error, /cursor loop/i);

// No team matching the snapshot returns 502.
const teamsKv = new MemoryKv({ [nbaSeasonKey(season)]: JSON.stringify({ ...priorSnap, fetchedAt: now }) });
const teamsRes = await nbaTeamsScheduleResponse(teamsKv, ['XYZ'], { season, now });
assert.equal(teamsRes.status, 502);
assert.ok(teamsRes.body.errors.XYZ);

// Reject empty snapshot publication.
assert.throws(() => buildNbaSeasonSnapshot([], { season }), /refusing to publish an empty snapshot/i);

console.log('NBA schedule: BALLDONTLIE canonical cache, resumable refresh, stale fallback, alias mapping and Waiver Lab integration passed.');
