import assert from 'node:assert/strict';
import worker from '../worker.js';
import {
  COVERAGE_STATUS,
  buildCoverageEntry,
  detectIlRuleDrift,
  parseIlStatusList,
  summarizeCoverage,
} from '../coverage-ledger.js';
import { buildDailyBriefing } from '../daily-briefing.js';

const NOW = Date.parse('2026-12-27T09:00:00Z');

// 1. Indirect flexible-IL rule drift detection.
assert.deepEqual(parseIlStatusList('inj, ofs / o'), ['INJ', 'OFS', 'O']);

const baseSnapshot = {
  leagueId: 'yahoo-exhibit-10',
  leagueName: 'Exhibit 10',
  syncedAt: NOW - 60_000,
  roster: [
    { player_key: 'p1', name: 'Healthy Star', pos: 'PG', roster_slot: 'PG', injury_status: '', ir_eligible_positions: [] },
    { player_key: 'p2', name: 'Out Guard', pos: 'SG', roster_slot: 'IL', injury_status: 'O', ir_eligible_positions: ['IL'] },
    { player_key: 'p3', name: 'Injured Big', pos: 'C', roster_slot: 'BN', injury_status: 'INJ', ir_eligible_positions: [] },
  ],
  available: [],
  coverage: { roster: 'yahoo', available: 'yahoo' },
  freshness: {
    roster: { current: true, source: 'yahoo', syncedAt: NOW - 60_000 },
    available: { current: true, source: 'yahoo', syncedAt: NOW - 60_000 },
  },
  sourceStatus: { yahoo: { ok: true, syncedAt: NOW - 60_000, yahooLeagueKey: '478.l.69840' } },
};

// When manual rule is 'INJ, OFS', Yahoo allowing 'O' and blocking 'INJ' flags BOTH drifts.
const drifts = detectIlRuleDrift(baseSnapshot, 'INJ, OFS');
assert.equal(drifts.length, 2);
assert.equal(drifts[0].kind, 'unexpected_il_eligible');
assert.equal(drifts[0].player, 'Out Guard');
assert.equal(drifts[1].kind, 'unexpected_il_ineligible');
assert.equal(drifts[1].player, 'Injured Big');

// Stays completely quiet when Yahoo sends no IR eligibility flags at all.
const noFlagsSnap = {
  ...baseSnapshot,
  roster: baseSnapshot.roster.map((p) => ({ ...p, ir_eligible_positions: [] })),
};
assert.equal(detectIlRuleDrift(noFlagsSnap, 'INJ, OFS').length, 0);

// Surfaces il_rule_drift_detected advisory inside buildCoverageEntry.
const driftEntry = buildCoverageEntry({
  profile: { id: 'yahoo-exhibit-10', name: 'Exhibit 10', platform: 'yahoo', sport: 'nba', irSlots: 2 },
  snapshot: baseSnapshot,
  settingsRecord: { checkedAt: NOW, summary: { ilSlots: [{ position: 'IL', count: 2 }], ilEligibility: {} }, manualIlEligibleStatuses: 'INJ, OFS' },
  now: NOW,
});
assert.ok(driftEntry.advisories.some((a) => a.code === 'il_rule_drift_detected'));

// 2. Five-minute briefing pure assembly (structured urgency + archiveOnly exclusion).
const summary = summarizeCoverage([
  {
    ...driftEntry,
    status: COVERAGE_STATUS.ACTION_REQUIRED,
    issues: [
      { code: 'future_swap', message: '2026-12-30: Future bench swap available.' },
      { code: 'idle_starter_with_playing_bench', message: '2026-12-28: 2 playing bench player(s) can replace idle starters.' },
      { code: 'injured_starter', message: '2026-12-27: Injured starter locked in active slot.' },
    ],
  },
  {
    leagueId: 'yahoo-prize-cat-3175',
    leagueName: 'Yahoo Prize H2H-Cat 3175',
    sport: 'nhl',
    status: COVERAGE_STATUS.UNVERIFIED,
    issues: [],
    advisories: [],
    uncertainty: ['No league snapshot has been synced yet.'],
  },
  {
    leagueId: 'off-with-their-heads',
    leagueName: 'Off with their Heads',
    sport: 'nfl',
    archiveOnly: true,
    status: COVERAGE_STATUS.UNVERIFIED,
    issues: [{ code: 'sync_error', message: '2026-12-27: Eliminated archive league should never alert.' }],
    advisories: [{ code: 'old_note', message: 'Historical advisory.' }],
    uncertainty: ['No league snapshot has been synced yet.'],
  },
  {
    leagueId: 'eliminated-guillotine-2',
    leagueName: 'Eliminated Chop 2',
    sport: 'nfl',
    monitoringMode: 'archive_only',
    status: COVERAGE_STATUS.UNVERIFIED,
    issues: [],
    advisories: [],
    uncertainty: ['No league snapshot has been synced yet.'],
  },
]);
const briefing = buildDailyBriefing({
  coverageSummary: summary,
  txnScansByLeague: {
    'yahoo-exhibit-10': {
      scannedAt: NOW,
      recentWaiverOutcomes: [{ transaction_key: 'tr.1', timestamp: Math.floor(NOW / 1000) - 600, faab_bid: 11, mine: true, added: [{ name: 'Waiver Hero' }], dropped: [{ name: 'Cut Guy' }] }],
      recentDrops: [{ transaction_key: 'tr.2', timestamp: Math.floor(NOW / 1000) - 300, name: 'Dropped Star', pos: 'C', team: 'DEN' }],
    },
  },
  now: NOW,
});
assert.equal(briefing.coverage.total, 2, 'archiveOnly leagues excluded from active coverage total');
assert.equal(briefing.coverage.counts.ACTION_REQUIRED, 1);
assert.equal(briefing.coverage.counts.UNVERIFIED, 1, 'archiveOnly leagues excluded from UNVERIFIED count');
assert.equal(briefing.coverage.archivedCount, 2);
assert.deepEqual(briefing.coverage.archivedLeagues, [
  { leagueId: 'eliminated-guillotine-2', leagueName: 'Eliminated Chop 2' },
  { leagueId: 'off-with-their-heads', leagueName: 'Off with their Heads' },
]);
assert.equal(briefing.uncertainty.some((u) => u.leagueId === 'off-with-their-heads' || u.leagueId === 'eliminated-guillotine-2'), false);
assert.equal(briefing.actionItems.length, 3);
assert.deepEqual(
  briefing.actionItems.map((item) => item.urgency),
  [
    { tier: 0, label: 'TODAY', date: '2026-12-27' },
    { tier: 1, label: 'TOMORROW', date: '2026-12-28' },
    { tier: 2, label: '2026-12-30', date: '2026-12-30' },
  ],
  'actionItems carry structured urgency { tier, label, date } sorted TODAY < TOMORROW < future date'
);
assert.equal(briefing.waiverOutcomes.length, 1);
assert.equal(briefing.newlyDropped.length, 1);
assert.match(briefing.textSummary, /1 action required/);
assert.match(briefing.textSummary, /Waiver Hero \(\$11\)/);
assert.match(briefing.textSummary, /Dropped Star/);
assert.match(briefing.textSummary, /Possible silent IL-rule change/);

// 3. Worker routes: /api/inseason/briefing and /api/tools/* (P1 of ASSISTANT_ARCHITECTURE.md).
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

const kv = makeKv({
  'league:game-of-zones-2026': {
    id: 'game-of-zones-2026',
    name: 'Game of Zones',
    sport: 'nba',
    platform: 'yahoo',
    scoringMode: 'roto',
    lineupPeriod: 'daily',
    teams: 2,
    rosterSize: 2,
    rounds: 2,
    maxGamesPlayed: 82,
    starters: { G: 1, C: 1 },
  },
  'rotoCurrent:game-of-zones-2026': {
    fetchedAt: '2026-12-27T08:00:00Z',
    teams: [
      { id: 't1', name: 'My Team', mine: true, values: { 'FG%': 0.49, 'FT%': 0.81, '3PM': 120, PTS: 1000, REB: 400, AST: 300, STL: 70, BLK: 30, TO: 110 } },
      { id: 't2', name: 'Rival', mine: false, values: { 'FG%': 0.47, 'FT%': 0.78, '3PM': 150, PTS: 950, REB: 460, AST: 260, STL: 65, BLK: 60, TO: 130 } },
    ],
  },
  'auctionResults:game-of-zones-2026': {
    fetchedAt: '2026-11-01T08:00:00Z',
    count: 2,
    results: [
      { team: 'My Team', name: 'Nikola Jokic', cost: 65, keeper: false },
      { team: 'Rival', name: 'Victor Wembanyama', cost: 55, keeper: false },
    ],
  },
});
const env = { MOCKS: kv, AUTH_TOKEN: 'secret' };
const auth = { 'x-auth-token': 'secret' };

// Auth gates enforced on briefing & tools.
assert.equal((await worker.fetch(new Request('https://example.test/api/inseason/briefing'), env)).status, 401);
assert.equal((await worker.fetch(new Request('https://example.test/api/tools/league_snapshot?league=game-of-zones-2026'), env)).status, 401);

// Briefing endpoint returns structured JSON + textSummary, excluding archiveOnly leagues from UNVERIFIED noise.
await kv.put('league:eliminated-chop', JSON.stringify({ id: 'eliminated-chop', name: 'Eliminated Chop', sport: 'nfl', platform: 'yahoo' }));
await kv.put('coverage:eliminated-chop', JSON.stringify({
  leagueId: 'eliminated-chop',
  leagueName: 'Eliminated Chop',
  sport: 'nfl',
  status: COVERAGE_STATUS.UNVERIFIED,
  issues: [],
  advisories: [],
  uncertainty: ['No league snapshot has been synced yet.'],
}));
const toggleArchiveRes = await worker.fetch(new Request('https://example.test/api/inseason/coverage/lineup-mode?league=eliminated-chop', {
  method: 'POST',
  headers: { ...auth, 'Content-Type': 'application/json' },
  body: JSON.stringify({ archiveOnly: true }),
}), env);
assert.equal(toggleArchiveRes.status, 200);
const toggled = await toggleArchiveRes.json();
assert.equal(toggled.archiveOnly, true);
assert.equal(toggled.coverage.archiveOnly, true);

// Subsequent lineup-mode POST omitting archiveOnly preserves the existing archiveOnly flag.
const preserveArchiveRes = await worker.fetch(new Request('https://example.test/api/inseason/coverage/lineup-mode?league=eliminated-chop', {
  method: 'POST',
  headers: { ...auth, 'Content-Type': 'application/json' },
  body: JSON.stringify({ note: 'Kept for FAAB history' }),
}), env);
assert.equal(preserveArchiveRes.status, 200);
assert.equal((await preserveArchiveRes.json()).archiveOnly, true);

const brRes = await worker.fetch(new Request('https://example.test/api/inseason/briefing', { headers: auth }), env);
assert.equal(brRes.status, 200);
const br = await brRes.json();
assert.ok(br.coverage.total >= 3);
assert.equal(br.coverage.archivedCount, 1);
assert.deepEqual(br.coverage.archivedLeagues, [{ leagueId: 'eliminated-chop', leagueName: 'Eliminated Chop' }]);
assert.equal(br.uncertainty.some((u) => u.leagueId === 'eliminated-chop'), false);
assert.match(br.textSummary, /Fantasy briefing/);

// league_snapshot
const snapRes = await worker.fetch(new Request('https://example.test/api/tools/league_snapshot?league=game-of-zones-2026', { headers: auth }), env);
assert.equal(snapRes.status, 200);
const snapTool = await snapRes.json();
assert.equal(snapTool.tool, 'league_snapshot');
assert.equal(snapTool.provenance.readOnly, true);
assert.equal(snapTool.data.hasRotoCurrent, true);
assert.equal(snapTool.data.auctionResultsCount, 2);

// category_gaps & trade_partners on cached live Yahoo rotoCurrent
const gapsRes = await worker.fetch(new Request('https://example.test/api/tools/category_gaps?league=game-of-zones-2026&teamId=t1', { headers: auth }), env);
assert.equal(gapsRes.status, 200);
const gapsTool = await gapsRes.json();
assert.equal(gapsTool.provenance.source, 'yahoo_roto_current');
assert.equal(gapsTool.data.gaps.length, 9);
assert.ok(gapsTool.data.closestOpportunities.length > 0);

const tpRes = await worker.fetch(new Request('https://example.test/api/tools/trade_partners?league=game-of-zones-2026&teamId=t1', { headers: auth }), env);
assert.equal(tpRes.status, 200);
const tpTool = await tpRes.json();
assert.equal(tpTool.data.partners.length, 1);
assert.equal(tpTool.data.partners[0].teamId, 't2');

// standings_forecast via POST rawTeams (uses shared player-pools.js + sport-config.js)
const sfRes = await worker.fetch(new Request('https://example.test/api/tools/standings_forecast?league=game-of-zones-2026', {
  method: 'POST',
  headers: { ...auth, 'Content-Type': 'application/json' },
  body: JSON.stringify({
    rawTeams: [
      { id: 't1', name: 'My Team', mine: true, players: [{ name: 'Nikola Jokic', pos: 'C' }, { name: 'Luka Doncic', pos: 'PG/SG' }] },
      { id: 't2', name: 'Rival', mine: false, players: [{ name: 'Victor Wembanyama', pos: 'C' }, { name: 'Shai Gilgeous-Alexander', pos: 'PG' }] },
    ],
  }),
}), env);
assert.equal(sfRes.status, 200);
const sfTool = await sfRes.json();
assert.equal(sfTool.data.unmatched.length, 0);
assert.equal(sfTool.data.standings.length, 2);

// auction_review with caller-supplied values
const arRes = await worker.fetch(new Request('https://example.test/api/tools/auction_review?league=game-of-zones-2026', {
  method: 'POST',
  headers: { ...auth, 'Content-Type': 'application/json' },
  body: JSON.stringify({ valuesByPlayer: { 'Nikola Jokic': 75 } }),
}), env);
assert.equal(arRes.status, 200);
const arTool = await arRes.json();
assert.equal(arTool.data.totals.unvalued, 1, 'unvalued player excluded from surplus honestly');
assert.equal(arTool.data.bargains[0].player, 'Nikola Jokic');
assert.equal(arTool.data.bargains[0].surplus, 10);

// unknown tool -> 404
assert.equal((await worker.fetch(new Request('https://example.test/api/tools/nonexistent?league=game-of-zones-2026', { headers: auth }), env)).status, 404);

console.log('IL rule drift, 5-minute daily briefing, and /api/tools/* read-only endpoints passed.');
