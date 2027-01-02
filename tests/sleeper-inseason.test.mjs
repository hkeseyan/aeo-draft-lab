import assert from 'node:assert/strict';
import worker from '../worker.js';
import {
  buildSleeperAvailablePool,
  extractSleeperSettingsSummary,
  findSleeperInjuryMismatches,
  findSleeperStuckIr,
  nextSleeperIrState,
  normalizeInjuryBucket,
  normalizeSleeperRosterSnapshot,
  normalizeSleeperTransactions,
  starterCountsFromSleeper,
} from '../sleeper-inseason.js';
import { COVERAGE_STATUS, diffLeagueSettings } from '../coverage-ledger.js';
import { auditSingleDayLineup, normalizeSlotKey } from '../lineup-audit.js';

const NOW = Date.parse('2026-12-28T08:00:00Z');

// 1. Sleeper slot normalization (SUPER_FLEX -> SUPERFLEX, REC_FLEX -> FLEX, TAXI ignored).
assert.equal(normalizeSlotKey('SUPER_FLEX', 'nfl'), 'SUPERFLEX');
assert.equal(normalizeSlotKey('REC_FLEX', 'nfl'), 'FLEX');

const league = {
  league_id: '1400256257905987584',
  name: 'Peak D23 [Dynasty] $25 ',
  season: '2026',
  status: 'post_season',
  total_rosters: 12,
  sport: 'nfl',
  roster_positions: ['QB', 'RB', 'WR', 'FLEX', 'SUPER_FLEX', 'BN', 'IR', 'TAXI'],
  settings: { leg: 16, type: 2, waiver_type: 2, waiver_budget: 100, reserve_slots: 1, taxi_slots: 1 },
  scoring_settings: { rec: 1 },
};
assert.deepEqual(starterCountsFromSleeper(league.roster_positions), { QB: 1, RB: 1, WR: 1, FLEX: 1, SUPERFLEX: 1 });
const settings = extractSleeperSettingsSummary(league);
assert.equal(settings.ilSlots[0].count, 1);
assert.equal(settings.rules.status, 'post_season');

const playersById = {
  'p1': { full_name: 'Josh Allen', position: 'QB', team: 'BUF', injury_status: '' },
  'p2': { full_name: 'Bijan Robinson', position: 'RB', team: 'ATL', injury_status: '' },
  'p3': { full_name: 'CeeDee Lamb', position: 'WR', team: 'DAL', injury_status: '' },
  'p4': { full_name: 'Trey McBride', position: 'TE', team: 'ARI', injury_status: '' },
  'p5': { full_name: 'Lamar Jackson', position: 'QB', team: 'BAL', injury_status: '' },
  'p6': { full_name: 'Bench WR', position: 'WR', team: 'KC', injury_status: '' },
  'p7': { full_name: 'IR RB', position: 'RB', team: 'SF', injury_status: 'IR' },
  'p8': { full_name: 'Taxi Rookie', position: 'WR', team: 'GB', injury_status: '', years_exp: 1 },
};
const users = [
  { user_id: 'u1', display_name: 'kyos' },
  { user_id: 'u2', display_name: 'EAS103' },
];
const rosters = [
  {
    roster_id: 7,
    owner_id: 'u1',
    starters: ['p1', 'p2', 'p3', 'p4', 'p5'],
    reserve: ['p7'],
    taxi: ['p8'],
    players: ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8'],
  },
];

// 2. Clean roster normalization + zero false positives against Sleeper SUPER_FLEX / TAXI.
const snap = normalizeSleeperRosterSnapshot({ leagueId: 'peak-d23-dynasty-25', league, users, rosters, playersById, meOwner: 'kyos', now: NOW });
assert.equal(snap.sourceStatus.sleeper.ok, true);
assert.equal(snap.myTeam.key, '7');
assert.equal(snap.roster.find((p) => p.player_key === 'p8').roster_slot, 'TAXI');
const auditClean = auditSingleDayLineup({
  date: '2026-12-28',
  roster: snap.roster,
  profile: { sport: 'nfl', starters: snap.starterCounts },
  currentWeek: 16,
});
assert.equal(auditClean.issues.length, 0, 'Sleeper SUPER_FLEX, IR, and TAXI must produce zero false positives');

// 3. Unmatched meOwner fails closed.
const badOwner = normalizeSleeperRosterSnapshot({ leagueId: 'peak-d23-dynasty-25', league, users, rosters, playersById, meOwner: 'nobody', now: NOW });
assert.equal(badOwner.sourceStatus.sleeper.ok, false);
assert.equal(badOwner.coverage.roster, 'none');

// 4. Empty starter slot ("0") is caught cleanly.
const emptyStarterSnap = normalizeSleeperRosterSnapshot({
  leagueId: 'peak-d23-dynasty-25',
  league,
  users,
  rosters: [{ ...rosters[0], starters: ['p1', 'p2', '0', 'p4', 'p5'] }],
  playersById,
  meOwner: 'kyos',
  now: NOW,
});
const auditEmpty = auditSingleDayLineup({
  date: '2026-12-28',
  roster: emptyStarterSnap.roster,
  profile: { sport: 'nfl', starters: emptyStarterSnap.starterCounts },
  currentWeek: 16,
});
assert.ok(auditEmpty.issues.some((i) => i.code === 'empty_starter_slot' && i.slot === 'WR'));

// 5. Sleeper transaction normalization handles waivers, FAAB bids, drops, and skips incomplete claims.
const txns = normalizeSleeperTransactions([
  { transaction_id: '100', type: 'waiver', status: 'complete', status_updated: NOW, settings: { waiver_bid: 7 }, adds: { p6: 7 }, drops: { p8: 7 } },
  { transaction_id: '101', type: 'waiver', status: 'failed', status_updated: NOW, adds: { p6: 7 } },
], playersById);
assert.equal(txns.length, 1);
assert.equal(txns[0].faab_bid, 7);
assert.equal(txns[0].players.length, 2);

// 5b. Sleeper trending pool subtracts rostered players across all teams.
const poolRes = buildSleeperAvailablePool({
  trendingAdds: [{ player_id: 'p6', count: 500 }, { player_id: 'p99', count: 300 }],
  trendingDrops: [{ player_id: 'p99', count: 100 }, { player_id: 'p100', count: 80 }],
  rosters,
  playersById: { ...playersById, 'p99': { full_name: 'Free Agent WR', position: 'WR', team: 'MIA' }, 'p100': { full_name: 'Dropped RB', position: 'RB', team: 'NYJ' } },
});
assert.deepEqual(poolRes.available.map((p) => p.player_key), ['p99', 'p100'], 'rostered p6 excluded and p99 deduplicated');

// 6. Worker route integration: ?runAudit=1 reaches VERIFIED_SAFE when trending succeeds,
// and stays honest PARTIAL when trending endpoints fail.
function makeKv(initial = {}) {
  const store = new Map(Object.entries(initial).map(([k, v]) => [k, JSON.stringify(v)]));
  return {
    async get(k, opts) {
      if (!store.has(k)) return null;
      const raw = store.get(k);
      return opts?.type === 'json' ? JSON.parse(raw) : raw;
    },
    async put(k, v) { store.set(k, v); },
    async delete(k) { store.delete(k); },
    async list({ prefix = '' } = {}) {
      return { keys: [...store.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })) };
    },
  };
}

let trendingFails = false;
const origFetch = globalThis.fetch;
globalThis.fetch = async (url) => {
  const u = String(url);
  if (u.endsWith('/v1/state/nfl')) return new Response(JSON.stringify({ season: '2026', week: 16 }), { status: 200 });
  if (u.endsWith('/v1/league/1400256257905987584')) return new Response(JSON.stringify(league), { status: 200 });
  if (u.endsWith('/v1/league/1400256257905987584/users')) return new Response(JSON.stringify(users), { status: 200 });
  if (u.endsWith('/v1/league/1400256257905987584/rosters')) return new Response(JSON.stringify(rosters), { status: 200 });
  if (u.includes('/trending/')) return trendingFails ? new Response('err', { status: 503 }) : new Response(JSON.stringify([{ player_id: 'p99', count: 100 }]), { status: 200 });
  if (u.includes('/transactions/')) return new Response(JSON.stringify([]), { status: 200 });
  throw new Error('Unexpected fetch: ' + u);
};
try {
  const kv = makeKv({
    'sleeper:players:cache': { ...playersById, 'p99': { full_name: 'Free Agent WR', position: 'WR', team: 'MIA' } },
    'sleeper:players:ts': String(Date.now()),
    'league:peak-d23-dynasty-25': { id: 'peak-d23-dynasty-25', name: 'Peak D23 [Dynasty] $25 ', sport: 'nfl', sleeperLeagueId: '1400256257905987584', meOwner: 'kyos' },
  });
  const res = await worker.fetch(
    new Request('https://example.test/api/inseason/coverage?league=peak-d23-dynasty-25&runAudit=1', {
      headers: { 'x-auth-token': 'secret' },
    }),
    { MOCKS: kv, AUTH_TOKEN: 'secret' }
  );
  assert.equal(res.status, 200);
  const entry = await res.json();
  assert.equal(entry.platform, 'sleeper');
  assert.equal(entry.status, COVERAGE_STATUS.VERIFIED_SAFE);
  assert.equal(entry.issues.length, 0);
  assert.equal(entry.evidence.availableSource, 'sleeper_trending');

  trendingFails = true;
  const res2 = await worker.fetch(
    new Request('https://example.test/api/inseason/coverage?league=peak-d23-dynasty-25&runAudit=1', {
      headers: { 'x-auth-token': 'secret' },
    }),
    { MOCKS: kv, AUTH_TOKEN: 'secret' }
  );
  const entry2 = await res2.json();
  assert.equal(entry2.status, COVERAGE_STATUS.PARTIAL);
  assert.ok(entry2.uncertainty.some((u) => /Free-agent pool not scanned for Sleeper/i.test(u)));

  // 7. Sleeper stuck-IR escalation (Story 4): healthy or non-eligible status in Sleeper IR
  //    escalates to ACTION_REQUIRED because Sleeper blocks lineup changes & adds.
  trendingFails = false;
  const leagueWithOutAllowed = {
    ...league,
    settings: { ...league.settings, reserve_allow_out: 1, reserve_allow_doubtful: 0 },
  };
  const summaryWithOut = extractSleeperSettingsSummary(leagueWithOutAllowed);
  assert.equal(summaryWithOut.ilEligibility.reserve_allow_out, '1');
  assert.equal(summaryWithOut.ilEligibility.reserve_allow_doubtful, '0');

  const outIrSnap = normalizeSleeperRosterSnapshot({
    leagueId: 'peak-d23-dynasty-25',
    league: leagueWithOutAllowed,
    users,
    rosters,
    playersById: { ...playersById, p7: { full_name: 'Out RB', position: 'RB', team: 'SF', injury_status: 'Out' } },
    meOwner: 'kyos',
    now: NOW,
  });
  assert.equal(findSleeperStuckIr(outIrSnap, summaryWithOut).stuck.length, 0, 'Out qualifies when reserve_allow_out=1');

  const healthyIrPlayers = { ...playersById, p7: { full_name: 'Healthy IR RB', position: 'RB', team: 'SF', injury_status: '' } };
  const healthyIrSnap = normalizeSleeperRosterSnapshot({
    leagueId: 'peak-d23-dynasty-25',
    league: leagueWithOutAllowed,
    users,
    rosters,
    playersById: healthyIrPlayers,
    meOwner: 'kyos',
    now: NOW,
  });
  const irNext = nextSleeperIrState(null, { id: 'peak-d23-dynasty-25', name: 'Peak D23' }, healthyIrSnap, summaryWithOut, NOW);
  assert.equal(irNext.result, 'stuck');
  assert.equal(Object.values(irNext.open)[0].name, 'Healthy IR RB');

  // Verify live coverage route escalates Sleeper stuck-IR to ACTION_REQUIRED.
  const kvStuck = makeKv({
    'sleeper:players:cache': { ...healthyIrPlayers, p99: { full_name: 'Free Agent WR', position: 'WR', team: 'MIA' } },
    'sleeper:players:ts': String(Date.now()),
    'league:peak-d23-dynasty-25': { id: 'peak-d23-dynasty-25', name: 'Peak D23 [Dynasty] $25 ', sport: 'nfl', sleeperLeagueId: '1400256257905987584', meOwner: 'kyos' },
  });
  const resStuck = await worker.fetch(
    new Request('https://example.test/api/inseason/coverage?league=peak-d23-dynasty-25&runAudit=1', {
      headers: { 'x-auth-token': 'secret' },
    }),
    { MOCKS: kvStuck, AUTH_TOKEN: 'secret' }
  );
  assert.equal(resStuck.status, 200);
  const entryStuck = await resStuck.json();
  assert.equal(entryStuck.status, COVERAGE_STATUS.ACTION_REQUIRED, 'Sleeper stuck-IR must escalate to ACTION_REQUIRED');
  assert.ok(entryStuck.issues.some((i) => i.code === 'sleeper_stuck_ir_blocks_lineup'));
  assert.ok(entryStuck.locks?.nextLockLabel, 'coverage entry carries Pacific lock timing label');

  // 8. diffLeagueSettings handles Sleeper/Fantrax plain-object rosterPositions without crashing
  //    (regression test for "(arr || []).map is not a function") AND co-owner matching resolves Die-Nasty.
  const sPrev = extractSleeperSettingsSummary(league);
  const sNext = extractSleeperSettingsSummary(leagueWithOutAllowed);
  const diffed = diffLeagueSettings(sPrev, sNext, NOW);
  assert.ok(Array.isArray(diffed) && diffed.some((c) => c.area === 'ilEligibility' && c.field === 'reserve_allow_out'));

  const coOwnerSnap = normalizeSleeperRosterSnapshot({
    leagueId: 'die-nasty-2',
    league,
    users: [
      { user_id: 'u_eas', display_name: 'EAS10', metadata: { team_name: 'Team EAS' } },
      { user_id: 'u_kyos', display_name: 'kyos' },
    ],
    rosters: [
      { roster_id: 3, owner_id: 'u_eas', co_owners: ['u_kyos'], starters: ['p1', 'p2', 'p3', 'p4', 'p5'], reserve: [], taxi: [], players: ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'] },
    ],
    playersById,
    meOwner: 'kyos',
    now: NOW,
  });
  assert.equal(coOwnerSnap.sourceStatus.sleeper.ok, true, 'co-owner user matches roster via co_owners[]');
  assert.equal(coOwnerSnap.myTeam.name, 'Team EAS');

  // 9. Taxi Squad modeling + schema migration guard on diffLeagueSettings.
  assert.equal(entry.taxiSlots, 1);
  assert.equal(entry.taxiSquad.length, 1);
  assert.equal(entry.taxiSquad[0].name, 'Taxi Rookie');
  assert.equal(entry.taxiSquad[0].yearsExp, 1);
  assert.equal(entry.settings.taxiRules.taxi_slots, '1');

  const legacyPrev = {
    ilSlots: sPrev.ilSlots,
    rosterPositions: sPrev.rosterPositions,
    rules: sPrev.rules,
  };
  const migratedDiff = diffLeagueSettings(legacyPrev, sNext, NOW);
  assert.equal(
    migratedDiff.some((c) => c.area === 'ilEligibility' || c.area === 'taxiRules'),
    false,
    'pre-schema snapshots without ilEligibility/taxiRules must not trigger false commissioner diffs'
  );
  const leagueWithMoreTaxi = { ...league, settings: { ...league.settings, taxi_slots: 4, taxi_years: 2 } };
  const taxiDiff = diffLeagueSettings(extractSleeperSettingsSummary(league), extractSleeperSettingsSummary(leagueWithMoreTaxi), NOW);
  assert.ok(taxiDiff.some((c) => c.area === 'taxiRules' && c.field === 'taxi_slots'));

  // 10. Bounded ESPN NFL injury cross-check detects stale Sleeper cache (DJ Moore case:
  //     cached Questionable >= 2h old while ESPN reports Out) and forces 1 Sleeper player refresh.
  assert.equal(normalizeInjuryBucket('Questionable'), 'QUESTIONABLE');
  assert.equal(normalizeInjuryBucket('Out'), 'OUT');
  assert.equal(normalizeInjuryBucket('IR'), 'IR');
  assert.equal(normalizeInjuryBucket(''), 'HEALTHY');

  const mismatches = findSleeperInjuryMismatches(
    [
      { name: 'DJ Moore', roster_slot: 'IR', injury_status: 'Questionable' },
      { name: 'Bench Guy', roster_slot: 'BN', injury_status: 'Questionable' },
      { name: 'Taxi Rookie', roster_slot: 'TAXI', injury_status: '' },
    ],
    [{ name: 'DJ Moore', status: 'Out' }, { name: 'Bench Guy', status: 'Out' }]
  );
  assert.equal(mismatches.length, 1, 'only starters and IR trigger ESPN mismatch refresh');
  assert.equal(mismatches[0].name, 'DJ Moore');
  assert.equal(mismatches[0].sleeperStatus, 'Questionable');
  assert.equal(mismatches[0].espnStatus, 'Out');

  let espnCalls = 0;
  let sleeperPlayersCalls = 0;
  const staleIrPlayers = {
    ...playersById,
    p7: { full_name: 'DJ Moore', position: 'WR', team: 'CHI', injury_status: 'Questionable' },
    p99: { full_name: 'Free Agent WR', position: 'WR', team: 'MIA' },
  };
  const freshIrPlayers = {
    ...staleIrPlayers,
    p7: { full_name: 'DJ Moore', position: 'WR', team: 'CHI', injury_status: 'Out' },
  };
  const prevMock = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.endsWith('/v1/league/1400256257905987584')) return new Response(JSON.stringify(leagueWithOutAllowed), { status: 200 });
    if (u.includes('site.api.espn.com') && u.includes('football/nfl/injuries')) {
      espnCalls += 1;
      return new Response(JSON.stringify({
        injuries: [
          {
            displayName: 'Chicago Bears',
            injuries: [
              { status: 'Out', athlete: { displayName: 'DJ Moore', position: { abbreviation: 'WR' } } },
            ],
          },
        ],
      }), { status: 200 });
    }
    if (u.endsWith('/v1/players/nfl')) {
      sleeperPlayersCalls += 1;
      return new Response(JSON.stringify(freshIrPlayers), { status: 200 });
    }
    return prevMock(url);
  };
  try {
    const kvStale = makeKv({
      'sleeper:players:cache': staleIrPlayers,
      'sleeper:players:ts': String(Date.now() - 3 * 3600 * 1000),
      'league:peak-d23-dynasty-25': { id: 'peak-d23-dynasty-25', name: 'Peak D23 [Dynasty] $25 ', sport: 'nfl', sleeperLeagueId: '1400256257905987584', meOwner: 'kyos' },
    });
    const resFresh = await worker.fetch(
      new Request('https://example.test/api/inseason/coverage?league=peak-d23-dynasty-25&runAudit=1', {
        headers: { 'x-auth-token': 'secret' },
      }),
      { MOCKS: kvStale, AUTH_TOKEN: 'secret' }
    );
    assert.equal(resFresh.status, 200);
    const entryFresh = await resFresh.json();
    assert.equal(espnCalls, 1, 'stale Sleeper cache (>= 2h) checks ESPN NFL injuries once');
    assert.equal(sleeperPlayersCalls, 1, 'status mismatch triggers 1 fresh Sleeper /v1/players/nfl refresh');
    assert.equal(entryFresh.status, COVERAGE_STATUS.VERIFIED_SAFE, 'fresh Out status clears DJ Moore stuck-IR false positive');
    assert.equal(entryFresh.issues.length, 0);
  } finally {
    globalThis.fetch = prevMock;
  }
} finally {
  globalThis.fetch = origFetch;
}

console.log('Sleeper in-season sync: slot normalization, TAXI/SUPER_FLEX/IR handling, fail-closed owner matching, transaction diff normalization, and coverage route passed.');

// The league import says which kind of league Sleeper has, so a dynasty league
// is not saved as a keeper or redraft one.
{
  const { default: api } = await import('../worker.js');
  const realFetch = globalThis.fetch;
  const kvStub = { async get(key) { return key === 'sleeper:players:cache' ? {} : key === 'sleeper:players:ts' ? String(Date.now()) : null; }, async put() {} };
  const imported = async settings => {
    globalThis.fetch = async url => new Response(JSON.stringify(String(url).endsWith('/league/77') ? { name: 'L', sport: 'nfl', total_rosters: 2, settings } : []));
    return (await api.fetch(new Request('http://localhost/api/import/sleeper/77'), { MOCKS: kvStub }, { waitUntil() {} })).json();
  };
  assert.deepEqual([(await imported({ type: 0 })).leagueType, (await imported({ type: 1 })).leagueType, (await imported({ type: 2 })).leagueType], ['redraft', 'keeper', 'dynasty']);
  assert.equal((await imported(undefined)).leagueType, undefined);
  globalThis.fetch = realFetch;
  console.log('sleeper league import type: ok');
}
