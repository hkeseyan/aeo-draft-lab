import assert from 'node:assert/strict';
import worker from '../worker.js';
import {
  detectOpinionTriggers,
  opinionsKey,
  upsertOpinion,
} from '../player-opinions.js';
import {
  BRIEF_INDEX_KEY,
  briefKey,
  briefSlotKey,
  briefingEmailHtml,
  buildDailyBriefing,
  collectOpinionCatalysts,
  shouldSendBriefingEmail,
} from '../daily-briefing.js';

const NOW = Date.parse('2026-12-27T10:00:00Z');

// 1. Versioned player opinions preserve history and separate scope/teamContext.
const v1 = upsertOpinion(
  null,
  {
    sport: 'nfl',
    player: 'Malik Willis',
    scope: 'dynasty',
    teamContext: 'rebuilding',
    stance: 'target',
    confidence: 'medium',
    reasoning: 'Rushing upside and youth over steady veterans.',
  },
  NOW
);
assert.equal(v1.entry.version, 1);
assert.equal(v1.entry.excluded, false);
assert.equal(v1.entry.history.length, 0);

const v2 = upsertOpinion(
  v1.doc,
  {
    player: 'Malik Willis',
    scope: 'dynasty',
    teamContext: 'rebuilding',
    stance: 'like',
    confidence: 'high',
    reasoning: 'Confirmed starting opportunity and strong rushing floor.',
  },
  NOW + 60_000
);
assert.equal(v2.entry.version, 2);
assert.equal(v2.entry.history.length, 1);
assert.equal(v2.entry.history[0].stance, 'target');
assert.equal(v2.entry.history[0].confidence, 'medium');

// Excluded player stays a reviewable hypothesis (not immutable!).
const excluded = upsertOpinion(
  v2.doc,
  {
    player: 'Backup TE',
    scope: 'dynasty',
    teamContext: 'rebuilding',
    stance: 'exclude',
    confidence: 'low',
    reasoning: 'Stuck behind clear starter.',
  },
  NOW + 120_000
);
assert.equal(excluded.entry.excluded, true);

// Reject invalid stance cleanly.
assert.throws(
  () => upsertOpinion(excluded.doc, { player: 'X', stance: 'bogus', reasoning: 'test' }),
  /Invalid stance/
);

// 2. Catalyst reassessment triggers surface even for excluded players and filter tiny rank noise.
const trig = detectOpinionTriggers(
  excluded.doc,
  [
    { player: 'Backup TE', type: 'injury', summary: 'Starter suffered multi-week injury; Backup TE promoted to TE1.', source: 'team report' },
    { player: 'Malik Willis', type: 'rank_divergence', rankDelta: 3, summary: 'Tiny 3-spot wiggle.' },
    { player: 'Malik Willis', type: 'rank_divergence', internalVsConsensusDelta: 22, summary: 'Large divergence vs. consensus.' },
  ],
  { rankDeltaThreshold: 15, now: NOW + 180_000 }
);
assert.equal(trig.count, 2, 'tiny 3-spot noise skipped; excluded player injury and 22-spot divergence both surfaced');
const exclTrig = trig.triggers.find((t) => t.player === 'Backup TE');
assert.equal(exclTrig.wasExcluded, true);
assert.equal(exclTrig.proposedAction, 'review_opinion');
assert.match(exclTrig.note, /excluded/i);

// Original opinion doc is never auto-mutated by trigger detection.
assert.equal(excluded.doc.records[exclTrig.opinionKey].excluded, true);

// 2b. Daily briefing opinion catalyst collection + rendering (including excluded players!).
const nbaOp1 = upsertOpinion(
  null,
  {
    sport: 'nba',
    player: 'Excluded Big',
    scope: 'redraft',
    teamContext: 'general',
    stance: 'exclude',
    confidence: 'high',
    reasoning: 'Low minutes in crowded frontcourt.',
  },
  NOW
);
const nbaOp2 = upsertOpinion(
  nbaOp1.doc,
  {
    sport: 'nba',
    player: 'Target Guard',
    scope: 'redraft',
    teamContext: 'contender',
    stance: 'target',
    confidence: 'medium',
    reasoning: 'Elite steals and assists per 36.',
  },
  NOW + 1000
);
const nbaOp3 = upsertOpinion(
  nbaOp2.doc,
  {
    sport: 'nba',
    player: 'Injured Star',
    scope: 'redraft',
    teamContext: 'contender',
    stance: 'like',
    confidence: 'high',
    reasoning: 'First-round per-game floor.',
  },
  NOW + 2000
);
const nbaOp4 = upsertOpinion(
  nbaOp3.doc,
  {
    sport: 'nba',
    player: 'Low Bid Stash',
    scope: 'redraft',
    teamContext: 'general',
    stance: 'neutral',
    confidence: 'low',
    reasoning: 'Deep bench flyer.',
  },
  NOW + 3000
);

const sampleActiveLeagues = [
  {
    leagueId: 'yahoo-exhibit-10',
    leagueName: 'Exhibit 10',
    sport: 'nba',
    status: 'ACTION_REQUIRED',
    issues: [
      {
        code: 'injured_starter_with_replacement',
        message: '2026-12-27: Injured Star (O) is starting at SF while healthy bench plays.',
        detail: { starter: { name: 'Injured Star', status: 'O' } },
      },
      {
        code: 'idle_starter_with_playing_bench',
        message: '2026-12-27: Target Guard has no game today.',
      },
    ],
    advisories: [],
    uncertainty: [],
  },
];
const sampleTxnScans = {
  'yahoo-exhibit-10': {
    scannedAt: NOW,
    recentDrops: [
      { transaction_key: 'tr.1', timestamp: Math.floor(NOW / 1000) - 300, name: 'Excluded Big' },
      { transaction_key: 'tr.1b', timestamp: Math.floor(NOW / 1000) - 200, name: 'Excluded Big' }, // duplicate drop should dedupe
      { transaction_key: 'tr.2', timestamp: Math.floor(NOW / 1000) - 100, name: 'Random Unopinionated Player' },
    ],
    recentWaiverOutcomes: [
      {
        transaction_key: 'tr.3',
        timestamp: Math.floor(NOW / 1000) - 500,
        faab_bid: 14,
        added: [{ name: 'Target Guard' }],
        dropped: [],
      },
      {
        transaction_key: 'tr.4',
        timestamp: Math.floor(NOW / 1000) - 400,
        faab_bid: 2, // below $5 threshold -> should not trigger
        added: [{ name: 'Low Bid Stash' }],
        dropped: [],
      },
    ],
  },
};

const collected = collectOpinionCatalysts({
  opinionsBySport: { nba: nbaOp4.doc },
  activeLeagues: sampleActiveLeagues,
  txnScansByLeague: sampleTxnScans,
  now: NOW,
});
assert.equal(collected.length, 3, 'excluded drop (deduped), >=$5 waiver claim, and injured starter all surface; <$5 bid & non-injury issue skipped');
const exclCat = collected.find((c) => c.player === 'Excluded Big');
assert.equal(exclCat.sport, 'nba');
assert.equal(exclCat.stance, 'exclude');
assert.equal(exclCat.excluded, true);
assert.equal(exclCat.catalystType, 'market_move');
assert.equal(exclCat.summary, 'Dropped in Exhibit 10');
assert.equal(exclCat.proposedAction, 'review_opinion');
assert.equal(exclCat.leagueName, 'Exhibit 10');

const claimCat = collected.find((c) => c.player === 'Target Guard');
assert.equal(claimCat.catalystType, 'market_move');
assert.equal(claimCat.summary, 'Claimed on waivers in Exhibit 10 ($14)');
assert.equal(claimCat.excluded, false);

const injCat = collected.find((c) => c.player === 'Injured Star');
assert.equal(injCat.catalystType, 'injury');
assert.equal(injCat.summary, 'Flagged injured in Exhibit 10');

// Roster stats slump/breakout catalyst detection surfaces usage_trend when live stats shift materially.
const statCatalysts = collectOpinionCatalysts({
  opinionsBySport: { nba: nbaOp4.doc },
  activeLeagues: [{ leagueId: 'yahoo-exhibit-10', leagueName: 'Exhibit 10', sport: 'nba', issues: [] }],
  txnScansByLeague: {},
  rosterStatsByLeague: {
    'yahoo-exhibit-10': {
      fetchedAt: NOW,
      season: { byKey: { '478.p.1': { name: 'Target Guard', gp: 20, mpg: 24.0, perGameStats: { pts: 12.0 } } } },
      recent: { byKey: { '478.p.1': { name: 'Target Guard', gp: 4, mpg: 32.0, perGameStats: { pts: 18.0 } } } },
    },
  },
  now: NOW,
});
assert.equal(statCatalysts.length, 1);
assert.equal(statCatalysts[0].catalystType, 'usage_trend');
assert.match(statCatalysts[0].summary, /breakout in Exhibit 10/i);

// NHL skater & goalie roster-stat catalysts surface automatically too.
const nhlOp1 = upsertOpinion(
  null,
  { sport: 'nhl', player: 'Hot Center', scope: 'redraft', stance: 'like', confidence: 'medium', reasoning: 'Top-6 upside' },
  NOW
);
const nhlOp2 = upsertOpinion(
  nhlOp1.doc,
  { sport: 'nhl', player: 'Slumping Goalie', scope: 'redraft', stance: 'target', confidence: 'medium', reasoning: 'Volume starter' },
  NOW + 1000
);
const nhlStatCatalysts = collectOpinionCatalysts({
  opinionsBySport: { nhl: nhlOp2.doc },
  activeLeagues: [{ leagueId: 'yahoo-prize-cat-3175', leagueName: 'Yahoo Prize H2H-Cat 3175', sport: 'nhl', issues: [] }],
  txnScansByLeague: {},
  rosterStatsByLeague: {
    'yahoo-prize-cat-3175': {
      fetchedAt: NOW,
      season: {
        byKey: {
          '465.p.1': { name: 'Hot Center', gp: 25, perGameStats: { g: 0.25, a: 0.35, sog: 2.3 } },
          '465.p.2': { name: 'Slumping Goalie', gp: 20, totals: { svPct: 0.915 }, perGameStats: { sv: 28, _shotsAgainst: 30.6 } },
        },
      },
      recent: {
        byKey: {
          '465.p.1': { name: 'Hot Center', gp: 6, perGameStats: { g: 0.5, a: 0.6, sog: 3.5 } },
          '465.p.2': { name: 'Slumping Goalie', gp: 5, totals: { svPct: 0.875 }, perGameStats: { sv: 24, _shotsAgainst: 27.4 } },
        },
      },
    },
  },
  now: NOW,
});
assert.equal(nhlStatCatalysts.length, 2);
assert.ok(nhlStatCatalysts.some((c) => c.player === 'Hot Center' && /NHL scoring surge/i.test(c.summary)));
assert.ok(nhlStatCatalysts.some((c) => c.player === 'Slumping Goalie' && /NHL goalie slump/i.test(c.summary)));

// Story 5 morning + nightly cadence scheduler (Pacific Time, zero duplicate sends).
{
  const amPt = Date.parse('2026-12-31T08:30:00-08:00');
  const pmPt = Date.parse('2026-12-31T19:30:00-08:00');
  const earlyPt = Date.parse('2026-12-31T06:30:00-08:00');
  const cfg = { enabled: true, to: 'user@example.test', cadence: 'morning_and_night', hourPt: 8, nightHourPt: 19 };
  assert.equal(shouldSendBriefingEmail(cfg, earlyPt).send, false);
  const m1 = shouldSendBriefingEmail(cfg, amPt);
  assert.equal(m1.send, true);
  assert.equal(m1.slot, 'morning');
  assert.equal(briefSlotKey(m1.date, m1.slot), 'brief:2026-12-31');

  const afterMorning = { ...cfg, lastSentDate: m1.date, lastSentMorningDate: m1.date };
  assert.equal(shouldSendBriefingEmail(afterMorning, amPt).send, false, 'morning deduped');
  const n1 = shouldSendBriefingEmail(afterMorning, pmPt);
  assert.equal(n1.send, true);
  assert.equal(n1.slot, 'night');
  assert.equal(briefSlotKey(n1.date, n1.slot), 'brief:2026-12-31:night');

  const afterNight = { ...afterMorning, lastSentNightDate: n1.date };
  assert.equal(shouldSendBriefingEmail(afterNight, pmPt).send, false, 'night deduped');
  assert.equal(shouldSendBriefingEmail({ ...afterMorning, cadence: 'morning' }, pmPt).send, false, 'morning-only cadence skips night');
}

// Wire into buildDailyBriefing JSON, textSummary, and briefingEmailHtml.
const briefingWithCatalysts = buildDailyBriefing({
  coverageEntries: sampleActiveLeagues,
  txnScansByLeague: sampleTxnScans,
  opinionsBySport: { nba: nbaOp4.doc },
  now: NOW,
});
assert.equal(briefingWithCatalysts.opinionCatalysts.length, 3);
assert.match(briefingWithCatalysts.textSummary, /Opinion catalysts \/ review queue \(3\):/);
assert.match(briefingWithCatalysts.textSummary, /Excluded Big \[EXCLUDED — review\]: Dropped in Exhibit 10/);
assert.match(briefingWithCatalysts.textSummary, /Target Guard \[target\]: Claimed on waivers in Exhibit 10 \(\$14\)/);
assert.match(briefingWithCatalysts.textSummary, /Injured Star \[like\]: Flagged injured in Exhibit 10/);

const htmlWithCatalysts = briefingEmailHtml(briefingWithCatalysts);
assert.match(htmlWithCatalysts, /Opinion catalysts \/ review queue \(3\)/);
assert.match(htmlWithCatalysts, /Excluded Big \[EXCLUDED — review\]: Dropped in Exhibit 10/);

// When no catalysts match, briefing stays completely clean/silent.
const quietBriefing = buildDailyBriefing({
  coverageEntries: sampleActiveLeagues,
  txnScansByLeague: {},
  opinionsBySport: { nfl: excluded.doc },
  now: NOW,
});
assert.deepEqual(quietBriefing.opinionCatalysts, []);
assert.doesNotMatch(quietBriefing.textSummary, /Opinion catalysts \/ review queue/);
assert.doesNotMatch(briefingEmailHtml(quietBriefing), /Opinion catalysts \/ review queue/);

// 3. Worker route integration: /api/opinions, /api/opinions/review-triggers, and /api/inseason/briefings*.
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

const kv = makeKv();
const env = { MOCKS: kv, AUTH_TOKEN: 'secret' };
const auth = { 'x-auth-token': 'secret' };

// Auth gates enforced.
assert.equal((await worker.fetch(new Request('https://example.test/api/opinions?sport=nba'), env)).status, 401);
assert.equal((await worker.fetch(new Request('https://example.test/api/inseason/briefings'), env)).status, 401);

// Save and retrieve a versioned opinion.
const postOp = await worker.fetch(
  new Request('https://example.test/api/opinions?sport=nba', {
    method: 'POST',
    headers: { ...auth, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      player: 'Derik Queen',
      scope: 'redraft',
      teamContext: 'contender',
      stance: 'like',
      confidence: 'medium',
      reasoning: 'High per-minute rebounding and assist upside.',
    }),
  }),
  env
);
assert.equal(postOp.status, 201);
const listOp = await worker.fetch(
  new Request('https://example.test/api/opinions?sport=nba', { headers: auth }),
  env
);
const opData = await listOp.json();
assert.equal(opData.count, 1);
assert.equal(opData.opinions[0].player, 'Derik Queen');
assert.ok(await kv.get(opinionsKey('nba'), { type: 'json' }));

// Trigger endpoint surfaces reviewable exception.
const trigRes = await worker.fetch(
  new Request('https://example.test/api/opinions/review-triggers?sport=nba', {
    method: 'POST',
    headers: { ...auth, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      catalysts: [{ player: 'Derik Queen', type: 'role_change', summary: 'Moved into starting lineup.' }],
    }),
  }),
  env
);
assert.equal(trigRes.status, 200);
const trigBody = await trigRes.json();
assert.equal(trigBody.count, 1);

// Seed a transaction drop for Derik Queen and verify /api/inseason/briefing loads playerOpinions:nba automatically.
await kv.put('coverage:yahoo-exhibit-10', JSON.stringify({
  leagueId: 'yahoo-exhibit-10',
  leagueName: 'Exhibit 10',
  sport: 'nba',
  platform: 'yahoo',
  status: 'VERIFIED_SAFE',
  issues: [],
  advisories: [],
  uncertainty: [],
}));
await kv.put('txnScan:yahoo-exhibit-10', JSON.stringify({
  scannedAt: NOW,
  recentDrops: [{ transaction_key: 'tr.99', timestamp: Math.floor(NOW / 1000) - 60, name: 'Derik Queen' }],
  recentWaiverOutcomes: [],
}));
const liveBriefRes = await worker.fetch(new Request('https://example.test/api/inseason/briefing', { headers: auth }), env);
assert.equal(liveBriefRes.status, 200);
const liveBrief = await liveBriefRes.json();
assert.equal(liveBrief.opinionCatalysts.length, 1);
assert.equal(liveBrief.opinionCatalysts[0].player, 'Derik Queen');
assert.equal(liveBrief.opinionCatalysts[0].summary, 'Dropped in Exhibit 10');
assert.match(liveBrief.textSummary, /Opinion catalysts \/ review queue \(1\):/);

// Daily briefing persistence: save once, skip unchanged write on repeat save.
const save1Res = await worker.fetch(
  new Request('https://example.test/api/inseason/briefings/save', { method: 'POST', headers: auth }),
  env
);
assert.equal(save1Res.status, 200);
const save1 = await save1Res.json();
assert.equal(save1.written, true);
assert.match(save1.date, /^\d{4}-\d{2}-\d{2}$/);
const putsAfterSave1 = kv.puts;

const save2Res = await worker.fetch(
  new Request('https://example.test/api/inseason/briefings/save', { method: 'POST', headers: auth }),
  env
);
const save2 = await save2Res.json();
assert.equal(save2.written, false, 'unchanged daily briefing skips KV put');
assert.equal(kv.puts, putsAfterSave1);

// List & fetch saved briefing by date + validation errors.
const listBr = await (await worker.fetch(new Request('https://example.test/api/inseason/briefings', { headers: auth }), env)).json();
assert.equal(listBr.count, 1);
assert.equal(listBr.entries[0].date, save1.date);
assert.ok(await kv.get(briefKey(save1.date), { type: 'json' }));
assert.ok(await kv.get(BRIEF_INDEX_KEY, { type: 'json' }));

const byDate = await worker.fetch(new Request(`https://example.test/api/inseason/briefings?date=${save1.date}`, { headers: auth }), env);
assert.equal(byDate.status, 200);
assert.equal((await byDate.json()).date, save1.date);

assert.equal((await worker.fetch(new Request('https://example.test/api/inseason/briefings?date=not-a-date', { headers: auth }), env)).status, 400);
assert.equal((await worker.fetch(new Request('https://example.test/api/inseason/briefings?date=2025-01-01', { headers: auth }), env)).status, 404);

// Consolidated daily email config & test send (admin-only, opt-in).
const cfgGet = await (await worker.fetch(new Request('https://example.test/api/inseason/briefing/email-config', { headers: auth }), env)).json();
assert.equal(cfgGet.enabled, false);
const cfgBad = await worker.fetch(new Request('https://example.test/api/inseason/briefing/email-config', {
  method: 'POST',
  headers: { ...auth, 'Content-Type': 'application/json' },
  body: JSON.stringify({ enabled: true, to: '' }),
}), env);
assert.equal(cfgBad.status, 400, 'enabling email briefing without recipient must fail');
const cfgOk = await (await worker.fetch(new Request('https://example.test/api/inseason/briefing/email-config', {
  method: 'POST',
  headers: { ...auth, 'Content-Type': 'application/json' },
  body: JSON.stringify({ enabled: true, to: 'owner@example.test', hourPt: 8 }),
}), env)).json();
assert.equal(cfgOk.ok, true);
assert.equal(cfgOk.config.hourPt, 8);

// Mock Resend + Yahoo transactions archive endpoint.
const origFetch2 = globalThis.fetch;
let sentPayload = null;
globalThis.fetch = async (url, init) => {
  const u = String(url);
  if (u === 'https://api.resend.com/emails') {
    sentPayload = JSON.parse(init.body);
    return new Response(JSON.stringify({ id: 'em_1' }), { status: 200 });
  }
  if (u.endsWith('/league/470.l.274725?format=json')) {
    return new Response(JSON.stringify({
      fantasy_content: { league: [{ league_key: '470.l.274725', name: 'Off with their Heads', season: '2026', renew: '461_999999' }] },
    }), { status: 200 });
  }
  if (u.endsWith('/league/461.l.999999?format=json')) {
    return new Response(JSON.stringify({
      fantasy_content: { league: [{ league_key: '461.l.999999', name: 'Off with their Heads', season: '2025', renew: '' }] },
    }), { status: 200 });
  }
  if (u.includes('/league/461.l.999999/transactions;types=add,drop,trade,commish;count=100;start=0')) {
    return new Response(JSON.stringify({
      fantasy_content: {
        league: [
          { league_key: '461.l.999999' },
          {
            transactions: {
              0: {
                transaction: [
                  { transaction_key: '461.l.999999.tr.5', type: 'add/drop', status: 'successful', timestamp: '1760000000', faab_bid: '143' },
                  {
                    players: {
                      0: { player: [[{ player_key: '461.p.2' }, { name: { full: 'Nico Collins' } }, { display_position: 'WR' }, { editorial_team_abbr: 'HOU' }], { transaction_data: [{ type: 'add', destination_type: 'team', destination_team_key: '461.l.999999.t.1' }] }] },
                    },
                  },
                ],
              },
            },
          },
        ],
      },
    }), { status: 200 });
  }
  if (u.includes('/league/470.l.274725/transactions;types=add,drop,trade,commish;count=100;start=0')) {
    return new Response(JSON.stringify({
      fantasy_content: {
        league: [
          { league_key: '470.l.274725' },
          {
            transactions: {
              0: {
                transaction: [
                  { transaction_key: '470.l.274725.tr.10', type: 'add/drop', status: 'successful', timestamp: '1795000000', faab_bid: '42' },
                  {
                    players: {
                      0: { player: [[{ player_key: '470.p.1' }, { name: { full: 'Archived RB' } }, { display_position: 'RB' }, { editorial_team_abbr: 'SF' }], { transaction_data: [{ type: 'add', destination_type: 'team', destination_team_key: '470.l.274725.t.1' }] }] },
                    },
                  },
                ],
              },
            },
          },
        ],
      },
    }), { status: 200 });
  }
  throw new Error('Unexpected fetch: ' + u);
};
try {
  const emailEnv = { ...env, RESEND_API_KEY: 'rk_test', FAAB_REPORT_FROM: 'alerts@example.test' };
  const sendRes = await worker.fetch(new Request('https://example.test/api/inseason/briefing/send-email', {
    method: 'POST',
    headers: { ...auth, 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
  }), emailEnv);
  assert.equal(sendRes.status, 200);
  assert.ok(sentPayload && sentPayload.to[0] === 'owner@example.test');
  assert.match(sentPayload.html, /AEO Draft Lab — Daily Fantasy Briefing/);

  await kv.put('yahooAuth:default', JSON.stringify({ access_token: 'tok', expires_at: Date.now() + 3600_000 }));
  await kv.put('league:off-with-their-heads', JSON.stringify({ id: 'off-with-their-heads', name: 'Off with their Heads', yahooLeagueKey: '470.l.274725', leagueType: 'guillotine' }));
  const archPost = await worker.fetch(new Request('https://example.test/api/inseason/archive-transactions?league=off-with-their-heads', {
    method: 'POST',
    headers: auth,
  }), emailEnv);
  assert.equal(archPost.status, 200);
  const arch = await archPost.json();
  assert.equal(arch.count, 1);
  assert.equal(arch.faabBidsCount, 1);
  assert.equal(arch.previousSeasons.length, 1);
  assert.equal(arch.previousSeasons[0].season, '2025');
  assert.equal(arch.previousSeasons[0].leagueKey, '461.l.999999');
  assert.equal(arch.previousSeasons[0].faabBidsCount, 1);
  const archGet = await (await worker.fetch(new Request('https://example.test/api/inseason/archive-transactions?league=off-with-their-heads', { headers: auth }), emailEnv)).json();
  assert.equal(archGet.archived, true);
  assert.equal(archGet.faabBids[0].faab_bid, 42);
  const arch2025 = await (await worker.fetch(new Request('https://example.test/api/inseason/archive-transactions?league=off-with-their-heads&season=2025', { headers: auth }), emailEnv)).json();
  assert.equal(arch2025.archived, true);
  assert.equal(arch2025.faabBids[0].faab_bid, 143);
} finally {
  globalThis.fetch = origFetch2;
}

console.log('Versioned player opinions, catalyst reassessment triggers, scheduled brief:<date> persistence, daily briefing email, and transaction archiving passed.');
