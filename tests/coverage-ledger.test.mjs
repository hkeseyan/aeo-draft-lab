import assert from 'node:assert/strict';
import worker from '../worker.js';
import {
  COVERAGE_STATUS,
  PILOT_LEAGUES,
  buildCoverageEntry,
  coverageContentHash,
  coverageKey,
  diffLeagueSettings,
  extractYahooSettingsSummary,
  settingsSnapshotKey,
  summarizeCoverage,
} from '../coverage-ledger.js';

const NOW = Date.parse('2026-12-26T20:00:00Z');

function yahooSettingsPayload({ ilStatuses = 'INJ,OFS', ilCount = '2', tradeEnd = '2027-02-25', currentWeek = '10' } = {}) {
  return {
    fantasy_content: {
      league: [
        {
          league_key: '478.l.69840',
          name: 'Exhibit 10',
          scoring_type: 'head',
          start_date: '2026-10-20',
          end_date: '2027-03-28',
          start_week: '1',
          end_week: '21',
          current_week: currentWeek,
        },
        {
          settings: [
            {
              scoring_type: 'head',
              draft_type: 'live',
              waiver_type: 'R',
              waiver_time: '2',
              max_weekly_adds: '4',
              trade_end_date: tradeEnd,
              current_week: currentWeek,
              il_eligible_statuses: ilStatuses,
              roster_positions: [
                { roster_position: { position: 'PG', position_type: 'P', count: '1', is_starting_position: '1' } },
                { roster_position: { position: 'IL', position_type: 'P', count: ilCount, is_starting_position: '0', eligible_statuses: ilStatuses } },
              ],
              stat_categories: {
                stats: [
                  { stat: { stat_id: '12', display_name: 'PTS', enabled: '1' } },
                  { stat: { stat_id: '5', display_name: 'FG%', enabled: '1' } },
                ],
              },
              stat_modifiers: {
                stats: [{ stat: { stat_id: '12', value: '1' } }],
              },
            },
          ],
        },
      ],
    },
  };
}

function makeFreshSnapshot(overrides = {}) {
  return {
    leagueId: 'yahoo-exhibit-10',
    leagueName: 'Exhibit 10',
    syncedAt: NOW - 5 * 60 * 1000,
    roster: [
      { player_key: '478.p.1', name: 'Nikola Jokic', pos: 'C', roster_slot: 'C', injury_status: '' },
    ],
    available: [{ player_key: '478.p.2', name: 'Waiver Guy', pos: 'PG' }],
    coverage: { roster: 'yahoo', available: 'yahoo' },
    freshness: {
      roster: { current: true, source: 'yahoo', syncedAt: NOW - 5 * 60 * 1000 },
      available: { current: true, source: 'yahoo', syncedAt: NOW - 5 * 60 * 1000, kind: 'waivers_plus_free_agents' },
    },
    sourceStatus: { yahoo: { ok: true, syncedAt: NOW - 5 * 60 * 1000, yahooLeagueKey: '478.l.69840' } },
    ...overrides,
  };
}

// 1. Confirmed pilot trio includes Exhibit 10, NHL 3175, Fantastic Auction.
assert.deepEqual(PILOT_LEAGUES, ['yahoo-exhibit-10', 'yahoo-prize-cat-3175', 'fantastic-auction']);

// 2. Yahoo settings extraction captures flexible NBA IL statuses & ignores volatile keys.
const s1 = extractYahooSettingsSummary(yahooSettingsPayload({ ilStatuses: 'INJ,OFS', currentWeek: '10' }));
const s1NextWeek = extractYahooSettingsSummary(yahooSettingsPayload({ ilStatuses: 'INJ,OFS', currentWeek: '11' }));
assert.equal(s1.ilSlots.length, 1);
assert.equal(s1.ilSlots[0].position, 'IL');
assert.equal(s1.ilEligibility.il_eligible_statuses, 'INJ,OFS');
assert.equal(diffLeagueSettings(null, s1).length, 0, 'baseline capture produces no false change');
assert.equal(diffLeagueSettings(s1, s1NextWeek).length, 0, 'volatile current_week changes are ignored');

// Commissioner changes flexible IL eligibility + trade deadline -> caught cleanly.
const s2 = extractYahooSettingsSummary(yahooSettingsPayload({ ilStatuses: 'INJ,OFS,O,GTD', ilCount: '3', tradeEnd: '2027-03-04' }));
const changes = diffLeagueSettings(s1, s2, NOW);
assert.ok(changes.some((c) => c.area === 'ilEligibility' && c.field === 'il_eligible_statuses'), 'detects flexible IL status rule change');
assert.ok(changes.some((c) => c.area === 'rosterPositions' && c.field === 'IL:P'), 'detects IL slot count change');
assert.ok(changes.some((c) => c.area === 'rules' && c.field === 'trade_end_date'), 'detects trade deadline change');

// 3. Fail-closed 5-state coverage contract.
const profile = { id: 'yahoo-exhibit-10', name: 'Exhibit 10', platform: 'yahoo', sport: 'nba', scoringMode: 'categories', leagueType: 'redraft', irSlots: 2 };

// ERROR: failed sync never looks safe.
const errEntry = buildCoverageEntry({ profile, snapshot: null, failure: 'Yahoo OAuth 401', now: NOW });
assert.equal(errEntry.status, COVERAGE_STATUS.ERROR);
assert.equal(errEntry.pilot, true);

// UNVERIFIED: missing snapshot, stale read (>60m), FP-only fallback, missing roster_slot, or unsupported platform.
assert.equal(buildCoverageEntry({ profile, snapshot: null, now: NOW }).status, COVERAGE_STATUS.UNVERIFIED);
assert.equal(
  buildCoverageEntry({
    profile,
    snapshot: makeFreshSnapshot({
      freshness: {
        roster: { current: true, source: 'yahoo', syncedAt: NOW - 90 * 60 * 1000 },
        available: { current: true, source: 'yahoo', syncedAt: NOW - 90 * 60 * 1000 },
      },
    }),
    now: NOW,
  }).status,
  COVERAGE_STATUS.UNVERIFIED,
  'stale >60m read must be UNVERIFIED'
);
assert.equal(
  buildCoverageEntry({
    profile,
    snapshot: makeFreshSnapshot({
      coverage: { roster: 'fantasypros', available: 'saved' },
      freshness: { roster: { current: true, source: 'fantasypros', syncedAt: NOW - 5 * 60 * 1000 }, available: { current: false, source: 'saved' } },
    }),
    now: NOW,
  }).status,
  COVERAGE_STATUS.UNVERIFIED,
  'FantasyPros fallback must not pass as verified Yahoo read'
);
assert.equal(
  buildCoverageEntry({
    profile,
    snapshot: makeFreshSnapshot({ roster: [{ player_key: '478.p.1', name: 'Nikola Jokic', pos: 'C' }] }),
    now: NOW,
  }).status,
  COVERAGE_STATUS.UNVERIFIED,
  'missing roster_slot must be UNVERIFIED'
);
assert.equal(
  buildCoverageEntry({ profile: { id: 'trax50-nba-classic-12', name: 'TRAX50', platform: 'fantrax', sport: 'nba' }, snapshot: null, now: NOW }).status,
  COVERAGE_STATUS.UNVERIFIED,
  'unsupported Fantrax in-season sync must be UNVERIFIED'
);

// PARTIAL: live fresh Yahoo read, but transaction diff + multi-day lineup audit haven't run yet.
const partialEntry = buildCoverageEntry({
  profile,
  snapshot: makeFreshSnapshot(),
  irState: { result: 'clear', open: {}, unverified: [], checkedAt: NOW },
  settingsRecord: { checkedAt: NOW, hash: 'h1', summary: s1, unacknowledgedChanges: [], changeHistory: [] },
  now: NOW,
});
assert.equal(partialEntry.status, COVERAGE_STATUS.PARTIAL, 'without lineupAudit & transactionScan, live read is truthfully PARTIAL');
assert.ok(partialEntry.uncertainty.some((u) => /lineup audit/i.test(u)));
assert.ok(partialEntry.uncertainty.some((u) => /Transaction diff/i.test(u)));

// Deliberate Yahoo stuck-IR stays advisory, not noisy ACTION_REQUIRED.
const stuckIrAdvisory = buildCoverageEntry({
  profile,
  snapshot: makeFreshSnapshot(),
  irState: { result: 'stuck', open: { p1: { name: 'Healthy Guy', slot: 'IL', status: '' } }, unverified: [], checkedAt: NOW },
  settingsRecord: { checkedAt: NOW, hash: 'h1', summary: s1, unacknowledgedChanges: [], changeHistory: [] },
  now: NOW,
});
assert.equal(stuckIrAdvisory.status, COVERAGE_STATUS.PARTIAL);
assert.equal(stuckIrAdvisory.advisories.length, 1);

// VERIFIED_SAFE: only when fresh live Yahoo read + transaction scan + complete multi-day lineup audit + clear IR + settings baseline.
const safeEntry = buildCoverageEntry({
  profile,
  snapshot: makeFreshSnapshot(),
  irState: { result: 'clear', open: {}, unverified: [], checkedAt: NOW },
  settingsRecord: { checkedAt: NOW, hash: 'h1', summary: s1, unacknowledgedChanges: [], changeHistory: [] },
  transactionScan: {
    scannedAt: NOW - 2 * 60 * 1000,
    recentMyMoves: [],
    recentWaiverOutcomes: [
      { transaction_key: 't1', mine: true },
      { transaction_key: 't2', mine: false },
      { transaction_key: 't3', mine: true },
    ],
  },
  lineupAudit: { days: 3, dates: ['2026-12-26', '2026-12-27', '2026-12-28'], complete: true, issues: [] },
  now: NOW,
});
assert.equal(safeEntry.status, COVERAGE_STATUS.VERIFIED_SAFE);
assert.equal(safeEntry.issues.length, 0);
assert.equal(safeEntry.uncertainty.length, 0);
assert.equal(safeEntry.transactions.recentMyMovesCount, 0);
assert.equal(safeEntry.transactions.recentMyWaiverOutcomesCount, 2, 'counts mine:true waivers separately from post-baseline myMoves');

// ACTION_REQUIRED: commissioner changed a league setting (or lineup issue found).
const actionEntry = buildCoverageEntry({
  profile,
  snapshot: makeFreshSnapshot(),
  irState: { result: 'clear', open: {}, unverified: [], checkedAt: NOW },
  settingsRecord: { checkedAt: NOW, hash: 'h2', summary: s2, unacknowledgedChanges: changes, changeHistory: changes },
  transactionScan: { scannedAt: NOW - 2 * 60 * 1000 },
  lineupAudit: { days: 3, dates: ['2026-12-26', '2026-12-27', '2026-12-28'], complete: true, issues: [] },
  now: NOW,
});
assert.equal(actionEntry.status, COVERAGE_STATUS.ACTION_REQUIRED);
assert.ok(actionEntry.issues.some((i) => i.code === 'commissioner_settings_changed'));

// Content hash ignores volatile checkedAt so unchanged polls skip KV writes.
const h1 = await coverageContentHash(safeEntry);
const h2 = await coverageContentHash({ ...safeEntry, checkedAt: NOW + 4 * 60 * 60 * 1000, settings: { ...safeEntry.settings, checkedAt: NOW + 4 * 60 * 60 * 1000 } });
assert.equal(h1, h2, 'contentHash ignores volatile poll timestamps');

// Summary counts match canonical 5 states.
const summary = summarizeCoverage([safeEntry, actionEntry, partialEntry, errEntry]);
assert.equal(summary.counts.VERIFIED_SAFE, 1);
assert.equal(summary.counts.ACTION_REQUIRED, 1);
assert.equal(summary.counts.PARTIAL, 1);
assert.equal(summary.counts.ERROR, 1);
assert.equal(summary.counts.UNVERIFIED, 0);

// 4. Worker route integration: /api/inseason/coverage + refreshSettings + ack-settings + KV write skipping.
function makeKv(initial = {}) {
  const store = new Map(Object.entries(initial).map(([k, v]) => [k, JSON.stringify(v)]));
  let puts = 0;
  return {
    get puts() { return puts; },
    async get(k, opts) {
      if (!store.has(k)) return null;
      const raw = store.get(k);
      return opts?.type === 'json' ? JSON.parse(raw) : raw;
    },
    async put(k, v) { puts += 1; store.set(k, v); },
    async delete(k) { store.delete(k); },
    async list({ prefix = '' } = {}) {
      return { keys: [...store.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })) };
    },
  };
}

const origFetch = globalThis.fetch;
let yahooSettingsCall = 0;
globalThis.fetch = async (url) => {
  const u = String(url);
  if (u.includes('/league/478.l.69840/settings')) {
    yahooSettingsCall += 1;
    const payload = yahooSettingsCall === 1
      ? yahooSettingsPayload({ ilStatuses: 'INJ,OFS' })
      : yahooSettingsPayload({ ilStatuses: 'INJ,OFS,O' });
    return new Response(JSON.stringify(payload), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }
  throw new Error('Unexpected fetch: ' + u);
};

try {
  const kv = makeKv({
    'yahooAuth:default': { access_token: 'tok', expires_at: Date.now() + 3600_000 },
    'league:yahoo-exhibit-10': { ...profile, yahooLeagueKey: '478.l.69840', yahooLeagueId: '69840' },
    'leagueSnapshot:yahoo-exhibit-10': { ...makeFreshSnapshot(), syncedAt: Date.now() - 60_000, freshness: { roster: { current: true, source: 'yahoo', syncedAt: Date.now() - 60_000 }, available: { current: true, source: 'yahoo', syncedAt: Date.now() - 60_000 } } },
  });
  const env = { MOCKS: kv, AUTH_TOKEN: 'secret' };

  // Unauthorized blocked.
  const unauth = await worker.fetch(new Request('https://example.test/api/inseason/coverage'), env);
  assert.equal(unauth.status, 401);

  // Consolidated overview always surfaces all 3 confirmed pilot leagues.
  const overviewRes = await worker.fetch(
    new Request('https://example.test/api/inseason/coverage', { headers: { 'x-auth-token': 'secret' } }),
    env
  );
  assert.equal(overviewRes.status, 200);
  const overview = await overviewRes.json();
  assert.equal(overview.pilotCount, 3);
  assert.deepEqual(overview.leagues.map((l) => l.leagueId).sort(), [...PILOT_LEAGUES].sort());

  // First refreshSettings establishes the baseline (no false change alert).
  const firstRes = await worker.fetch(
    new Request('https://example.test/api/inseason/coverage?league=yahoo-exhibit-10&refreshSettings=1', { headers: { 'x-auth-token': 'secret' } }),
    env
  );
  assert.equal(firstRes.status, 200);
  const first = await firstRes.json();
  assert.equal(first.status, COVERAGE_STATUS.PARTIAL);
  assert.equal(first.settings.ilEligibility.il_eligible_statuses, 'INJ,OFS');
  assert.equal(first.settings.unacknowledgedChangeCount, 0);

  // Second refreshSettings sees commissioner added 'O' to IL -> ACTION_REQUIRED!
  const secondRes = await worker.fetch(
    new Request('https://example.test/api/inseason/coverage?league=yahoo-exhibit-10&refreshSettings=1', { headers: { 'x-auth-token': 'secret' } }),
    env
  );
  const second = await secondRes.json();
  assert.equal(second.status, COVERAGE_STATUS.ACTION_REQUIRED);
  assert.equal(second.settings.ilEligibility.il_eligible_statuses, 'INJ,OFS,O');
  assert.ok(second.issues.some((i) => i.code === 'commissioner_settings_changed'));

  // Acknowledge commissioner setting change -> returns to PARTIAL (no longer ACTION_REQUIRED).
  const ackRes = await worker.fetch(
    new Request('https://example.test/api/inseason/coverage/ack-settings?league=yahoo-exhibit-10', { method: 'POST', headers: { 'x-auth-token': 'secret' } }),
    env
  );
  assert.equal(ackRes.status, 200);
  assert.match(ackRes.headers.get('content-type') || '', /charset=utf-8/i, 'JSON responses declare UTF-8 charset');
  const acked = await ackRes.json();
  assert.equal(acked.coverage.status, COVERAGE_STATUS.PARTIAL);
  assert.equal(acked.coverage.settings.unacknowledgedChangeCount, 0);

  // Manual start-of-season IL rules clear flexible-IL uncertainty honestly.
  const ilRes = await worker.fetch(
    new Request('https://example.test/api/inseason/coverage/il-rules?league=yahoo-exhibit-10', {
      method: 'POST',
      headers: { 'x-auth-token': 'secret', 'Content-Type': 'application/json' },
      body: JSON.stringify({ statuses: 'INJ, OFS, O', note: 'Checked on Yahoo settings page' }),
    }),
    env
  );
  assert.equal(ilRes.status, 200);
  const ilSaved = await ilRes.json();
  assert.equal(ilSaved.coverage.settings.manualIlEligibleStatuses, 'INJ, OFS, O');
  assert.equal(ilSaved.coverage.settings.manualIlNote, 'Checked on Yahoo settings page');

  // Lineup mode & deliberate bench holds persist cleanly onto coverage entry.
  const modeRes = await worker.fetch(
    new Request('https://example.test/api/inseason/coverage/lineup-mode?league=yahoo-exhibit-10', {
      method: 'POST',
      headers: { 'x-auth-token': 'secret', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        efficiencyMode: true,
        ignoreIdleSwaps: true,
        intentionalBench: 'Dejounte Murray,  dejounte murray , Trey Murphy',
        note: 'Protecting tight games cap',
      }),
    }),
    env
  );
  assert.equal(modeRes.status, 200);
  const modeSaved = await modeRes.json();
  assert.equal(modeSaved.lineupMode.efficiencyMode, true);
  assert.equal(modeSaved.lineupMode.ignoreIdleSwaps, true);
  assert.deepEqual(modeSaved.lineupMode.intentionalBench, ['Dejounte Murray', 'Trey Murphy']);
  assert.deepEqual(modeSaved.coverage.lineupMode.intentionalBench, ['Dejounte Murray', 'Trey Murphy']);

  // Repeated GET without refreshSettings reads stored coverage entry with 0 extra KV writes.
  const putsBefore = kv.puts;
  const cachedRes = await worker.fetch(
    new Request('https://example.test/api/inseason/coverage?league=yahoo-exhibit-10', { headers: { 'x-auth-token': 'secret' } }),
    env
  );
  assert.equal(cachedRes.status, 200);
  assert.equal(kv.puts, putsBefore, 'cached coverage read performs zero KV writes');
  assert.ok(await kv.get(coverageKey('yahoo-exhibit-10'), { type: 'json' }));
  assert.ok(await kv.get(settingsSnapshotKey('yahoo-exhibit-10'), { type: 'json' }));
} finally {
  globalThis.fetch = origFetch;
}

console.log('Coverage ledger: 5-state fail-closed contract, Yahoo flexible-IL settings diffing, KV hash-skipping, and /api/inseason/coverage routes passed.');
