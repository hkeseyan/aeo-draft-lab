import assert from 'node:assert/strict';
import worker from '../worker.js';
import { computeWaiverClearInfo, evaluateWaiverOpportunities } from '../waiver-opportunities.js';
import { buildDailyBriefing, briefingEmailHtml } from '../daily-briefing.js';

const NOW = Date.parse('2026-12-30T20:00:00-08:00'); // 2026-12-30 PT

// 1. Waiver clear date math (Yahoo 2-day waivers: dropped Dec 30 -> clears Jan 2 PT).
{
  const dropDec30 = Math.floor(Date.parse('2026-12-30T14:00:00-08:00') / 1000);
  const info2d = computeWaiverClearInfo(dropDec30, 2, NOW, 'waivers');
  assert.equal(info2d.dropDate, '2026-12-30');
  assert.equal(info2d.clearDate, '2027-01-02');
  assert.equal(info2d.isLocked, true);
  assert.match(info2d.label, /clears 2027-01-02 \(2d waivers\)/);

  const dropDec25 = Math.floor(Date.parse('2026-12-25T14:00:00-08:00') / 1000);
  const cleared = computeWaiverClearInfo(dropDec25, 2, NOW, 'waivers');
  assert.equal(cleared.clearDate, '2026-12-28');
  assert.equal(cleared.isLocked, false);
  assert.match(cleared.label, /cleared 2026-12-28/);

  const fa = computeWaiverClearInfo(dropDec30, 0, NOW, 'freeagents');
  assert.equal(fa.isLocked, false);
  assert.match(fa.label, /Free agent/);

  const unknown = computeWaiverClearInfo(dropDec30, null, NOW, 'waivers');
  assert.equal(unknown.clearDate, null);
  assert.equal(unknown.isLocked, true);
  assert.match(unknown.label, /clear time unknown/);
}

// 2. Story 2/3 stuck-IR drop cost: 2 stuck IR players on a full roster -> 3 drops for 1 add
//    -> NO_MOVE_RECOMMENDED unless an extraordinary target is available.
{
  const report = evaluateWaiverOpportunities({
    leagueId: 'fantastic-auction',
    profile: { id: 'fantastic-auction', name: 'Fantastic Auction', sport: 'nfl', rosterSize: 2 },
    snapshot: {
      roster: [
        { player_key: '461.p.1', name: 'Jonathan Taylor', pos: 'RB', roster_slot: 'RB' },
        { player_key: '461.p.2', name: 'Tyrone Tracy', pos: 'RB', roster_slot: 'BN' },
        { player_key: '461.p.3', name: 'Ollie Gordon', pos: 'RB', roster_slot: 'IR' },
        { player_key: '461.p.4', name: 'Seth McGowan', pos: 'RB', roster_slot: 'IR' },
      ],
      available: [
        { player_key: '461.p.90', name: 'Ordinary WR', pos: 'WR', team: 'TEN', roster_pct: 18, roster_trend: 2, availability_status: 'FA' },
      ],
    },
    irState: {
      result: 'open',
      open: {
        '461.p.3': { name: 'Ollie Gordon', slot: 'IR', status: 'healthy' },
        '461.p.4': { name: 'Seth McGowan', slot: 'IR', status: 'healthy' },
      },
    },
    settingsRecord: { summary: { rules: { waiver_time: '2', uses_faab: '1' } } },
    now: NOW,
  });

  assert.equal(report.dropCost.stuckIrCount, 2);
  assert.equal(report.dropCost.requiredDropsForOneAdd, 3);
  assert.match(report.dropCost.warning, /requires 3 drop\(s\)/);
  assert.equal(report.recommendation, 'NO_MOVE_RECOMMENDED');
  assert.match(report.recommendationReason, /3 drops/);
}

// 3. NBA waiver opportunity ranking with REQ-30 usable games after clear date,
//    contested category fit, injured-player down-ranking, and reviewable opinions.
{
  const dropDec30 = Math.floor(Date.parse('2026-12-30T10:00:00-08:00') / 1000);
  const report = evaluateWaiverOpportunities({
    leagueId: 'yahoo-exhibit-10',
    profile: { id: 'yahoo-exhibit-10', name: 'Exhibit 10', sport: 'nba', scoringMode: 'categories' },
    snapshot: {
      roster: [{ player_key: '478.p.1', name: 'Nikola Jokic', pos: 'C', roster_slot: 'C' }],
      available: [
        { player_key: '478.p.20', name: 'Alex Caruso', pos: 'PG/SG', team: 'OKC', roster_pct: 55, roster_trend: 8, availability_status: 'FA' },
        { player_key: '478.p.21', name: 'Injured Star', pos: 'SF', team: 'MIA', roster_pct: 80, injury_status: 'O', availability_status: 'FA' },
      ],
    },
    settingsRecord: { summary: { rules: { waiver_time: '2', max_weekly_adds: '4' } } },
    txnScan: {
      recentDrops: [
        { transaction_key: 'tr.1', timestamp: dropDec30, player_key: '478.p.22', name: 'Dyson Daniels', pos: 'PG/SG', team: 'ATL', destination_type: 'waivers', byMe: false },
      ],
    },
    schedulesByTeam: {
      OKC: ['2026-12-30', '2026-12-31', '2027-01-02', '2027-01-04'],
      ATL: ['2026-12-30', '2026-12-31', '2027-01-02', '2027-01-04'], // Dec 30 & 31 blocked by Jan 2 clear date!
    },
    opinionsDoc: {
      records: {
        'alex caruso::redraft::general': { player: 'Alex Caruso', stance: 'target', confidence: 'high', reasoning: 'Elite steals anchor', scope: 'redraft' },
      },
    },
    now: NOW,
  });

  assert.equal(report.recommendation, 'CANDIDATES_FOUND');
  const caruso = report.candidates.find((c) => c.name === 'Alex Caruso');
  const daniels = report.candidates.find((c) => c.name === 'Dyson Daniels');
  const injured = report.candidates.find((c) => c.name === 'Injured Star');
  assert.ok(caruso && daniels && injured);
  assert.equal(caruso.usableGames7d, 4, 'FA unlocked immediately gets all 4 games in window');
  assert.equal(daniels.clearDate, '2027-01-02');
  assert.equal(daniels.usableGames7d, 2, 'REQ-30: locked waiver player only counts games on/after Jan 2 clear date');
  assert.equal(injured.injuredLongTerm, true);
  assert.ok(caruso.score > injured.score, 'healthy target outranks OUT player for immediate help');
  assert.ok(caruso.reasons.some((r) => /saved opinion: target/i.test(r)));
}

// 4. Daily briefing enriches newlyDropped watchlist with clearDate & clearLabel.
{
  const dropDec30 = Math.floor(Date.parse('2026-12-30T10:00:00-08:00') / 1000);
  const brief = buildDailyBriefing({
    coverageEntries: [
      {
        leagueId: 'yahoo-exhibit-10',
        leagueName: 'Exhibit 10',
        sport: 'nba',
        status: 'VERIFIED_SAFE',
        settings: { rules: { waiver_time: '2' } },
        issues: [],
        advisories: [],
        uncertainty: [],
      },
    ],
    txnScansByLeague: {
      'yahoo-exhibit-10': {
        scannedAt: NOW,
        recentDrops: [{ name: 'Jake LaRavia', pos: 'SF,PF', team: 'LAL', timestamp: dropDec30, destination_type: 'waivers' }],
      },
    },
    now: NOW,
  });
  assert.equal(brief.newlyDropped[0].clearDate, '2027-01-02');
  assert.equal(brief.newlyDropped[0].waiverLocked, true);
  assert.match(brief.textSummary, /Jake LaRavia .* clears 2027-01-02 \(2d waivers\)/);
  assert.match(briefingEmailHtml(brief), /clears 2027-01-02 \(2d waivers\)/);
}

// 5. Worker GET /api/inseason/waiver-opportunities enforces auth & performs 0 KV writes.
{
  const store = new Map([
    ['league:yahoo-exhibit-10', { id: 'yahoo-exhibit-10', name: 'Exhibit 10', sport: 'nba', scoringMode: 'categories' }],
    ['leagueSnapshot:yahoo-exhibit-10', { leagueId: 'yahoo-exhibit-10', syncedAt: NOW, roster: [{ player_key: '478.p.1', name: 'Jokic', roster_slot: 'C' }], available: [{ player_key: '478.p.20', name: 'Alex Caruso', pos: 'PG', team: 'OKC', roster_pct: 55, availability_status: 'FA' }] }],
    ['leagueSettingsSnapshot:yahoo-exhibit-10', { summary: { rules: { waiver_time: '2' } } }],
  ]);
  let puts = 0;
  const kv = {
    async get(k, opts) {
      const v = store.get(k);
      if (v === undefined) return null;
      return opts?.type === 'json' ? structuredClone(v) : JSON.stringify(v);
    },
    async put() { puts += 1; },
  };
  const unauth = await worker.fetch(new Request('https://example.test/api/inseason/waiver-opportunities?league=yahoo-exhibit-10'), { MOCKS: kv, AUTH_TOKEN: 'secret' });
  assert.equal(unauth.status, 401);
  const res = await worker.fetch(
    new Request('https://example.test/api/inseason/waiver-opportunities?league=yahoo-exhibit-10', { headers: { 'x-auth-token': 'secret' } }),
    { MOCKS: kv, AUTH_TOKEN: 'secret' }
  );
  assert.equal(res.status, 200);
  assert.equal(puts, 0, 'read-only waiver opportunities performs zero KV writes');
  const data = await res.json();
  assert.equal(data.provenance.readOnly, true);
  assert.equal(data.candidates[0].name, 'Alex Caruso');
}

// 6. Drop-candidate ordering (K/DST replaceable, saved like/target protected, stuck-IR assessed) + pairings.
{
  const report = evaluateWaiverOpportunities({
    leagueId: 'fantastic-auction',
    profile: { id: 'fantastic-auction', name: 'Fantastic Auction', sport: 'nfl', rosterSize: 4 },
    snapshot: {
      roster: [
        { player_key: '461.p.1', name: 'Jonathan Taylor', pos: 'RB', roster_slot: 'RB' },
        { player_key: '461.p.2', name: 'Bills', pos: 'DEF', roster_slot: 'DEF' },
        { player_key: '461.p.3', name: 'Tyrone Tracy', pos: 'RB', roster_slot: 'BN' },
        { player_key: '461.p.4', name: 'Christian Watson', pos: 'WR', roster_slot: 'WR' },
        { player_key: '461.p.5', name: 'Valid IR Player', pos: 'WR', roster_slot: 'IR', injury_status: 'IR' },
      ],
      available: [
        { player_key: '461.p.88', name: 'Breakout RB', pos: 'RB', team: 'DET', roster_pct: 60, roster_trend: 15, availability_status: 'FA' },
      ],
    },
    opinionsDoc: {
      records: {
        'christian watson::redraft::general': { player: 'Christian Watson', stance: 'like', confidence: 'high', reasoning: 'Great keeper value', scope: 'redraft' },
      },
    },
    now: NOW,
  });

  assert.equal(report.suggestedDrops[0].name, 'Bills', 'DST/K ranked replaceable first by default');
  assert.equal(report.suggestedDrops[0].tier, 'replaceable');
  assert.ok(!report.suggestedDrops.some((d) => d.name === 'Valid IR Player'), 'validly injured IR player never suggested as a drop');
  const watsonDrop = report.suggestedDrops.find((d) => d.name === 'Christian Watson');
  assert.equal(watsonDrop.tier, 'protected', 'saved like opinion marks player protected');
  assert.equal(report.pairings[0].addPlayer, 'Breakout RB');
  assert.deepEqual(report.pairings[0].suggestedDrops, ['Bills']);
}

console.log('Waiver opportunity intelligence: clear dates, stuck-IR drop cost, drop pairings, REQ-30 usable games, briefing enrichment, and worker route passed.');
