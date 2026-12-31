import assert from 'node:assert/strict';
import worker from '../worker.js';
import {
  DEFAULT_VALUATION_WEIGHTS,
  computeLeagueExternalValue,
  computePlayerAssessment,
} from '../valuation-engine.js';
import {
  MIN_PAIRS_FOR_CALIBRATION,
  WEIGHT_BOUNDS,
  calibrateValuationFromRanker,
  computeBradleyTerryRatings,
  mapRankerContextToValuation,
} from '../ranker-calibration.js';

const DEFAULT_SNAPSHOT = JSON.stringify(DEFAULT_VALUATION_WEIGHTS);

function makeEvent(id, winner, loser, context = {}, createdAt = 1735600000000) {
  return {
    id,
    createdAt,
    sport: 'nfl',
    winner: { id: winner.id, name: winner.name, pos: winner.pos || 'WR', team: winner.team || 'KC' },
    loser: { id: loser.id, name: loser.name, pos: loser.pos || 'WR', team: loser.team || 'BUF' },
    context: {
      decision: 'overall',
      timeframe: 'season',
      teamWindow: 'neutral',
      format: 'redraft',
      superflex: 'off',
      tePremium: 'off',
      matchupType: 'same_position',
      ...context,
    },
  };
}

// 1. Context mapping cleanly bridges Player Ranker context -> Valuation Engine Layers A-D.
{
  const mapped = mapRankerContextToValuation({
    format: 'dynasty',
    teamWindow: 'rebuilding',
    decision: 'trade',
    timeframe: 'long_term',
    superflex: 'on',
    tePremium: 'on',
    matchupType: 'cross_position',
  });
  assert.equal(mapped.sliceKey, 'dynasty:rebuilding');
  assert.equal(mapped.layerA.format, 'dynasty');
  assert.equal(mapped.layerA.horizon, 'multi_year');
  assert.equal(mapped.layerB.superflex, true);
  assert.equal(mapped.layerB.tePremium, true);
  assert.equal(mapped.layerB.scarcityRegime.QB, 'elevated');
  assert.equal(mapped.layerB.scarcityRegime.TE, 'elevated');
  assert.equal(mapped.layerC.competitiveWindow, 'rebuilding');
  assert.equal(mapped.layerC.appliesToFairValue, false);
  assert.equal(mapped.layerD.action, 'trade_for');

  // Supports `window` alias as well as `teamWindow`.
  const aliasMapped = mapRankerContextToValuation({ format: 'generic', window: 'competing', decision: 'waiver' });
  assert.equal(aliasMapped.layerA.format, 'redraft');
  assert.equal(aliasMapped.layerA.isGeneric, true);
  assert.equal(aliasMapped.layerC.competitiveWindow, 'competing');
  assert.equal(aliasMapped.layerD.action, 'add');
}

// 2. Empty and small samples (< 5 pairs) stay safely anchored near DEFAULT_VALUATION_WEIGHTS with confidence: 'insufficient'.
{
  const emptyReport = calibrateValuationFromRanker({ events: [], playerProfiles: {} });
  assert.equal(emptyReport.pairCount, 0);
  assert.equal(emptyReport.confidence, 'insufficient');
  assert.deepEqual(emptyReport.suggestedWeights, {
    volume: DEFAULT_VALUATION_WEIGHTS.volume,
    efficiency: DEFAULT_VALUATION_WEIGHTS.efficiency,
    profile: DEFAULT_VALUATION_WEIGHTS.profile,
  });
  assert.equal(emptyReport.agreementBefore, null);
  assert.equal(emptyReport.agreementAfter, null);
  assert.equal(emptyReport.advisoryOnly, true);
  assert.equal(emptyReport.mutatesDefaultWeights, false);

  const pVol = { id: 'p-vol', name: 'Workhorse RB', pos: 'RB', volume: 90, efficiency: 35, profile: 35 };
  const pEff = { id: 'p-eff', name: 'Hyper-Eff RB', pos: 'RB', volume: 35, efficiency: 95, profile: 85 };
  const smallEvents = [
    makeEvent('s1', pEff, pVol, {}, 1000),
    makeEvent('s2', pEff, pVol, {}, 2000),
    makeEvent('s3', pEff, pVol, {}, 3000),
  ];
  assert.ok(smallEvents.length < MIN_PAIRS_FOR_CALIBRATION);
  const smallReport = calibrateValuationFromRanker({
    events: smallEvents,
    playerProfiles: [pVol, pEff],
  });
  assert.equal(smallReport.pairCount, 3);
  assert.equal(smallReport.confidence, 'insufficient');
  const sumW =
    smallReport.suggestedWeights.volume +
    smallReport.suggestedWeights.efficiency +
    smallReport.suggestedWeights.profile;
  assert.ok(Math.abs(sumW - 1) < 1e-6, 'suggested weights must sum to 1.0');
  assert.ok(
    Math.abs(smallReport.suggestedWeights.volume - DEFAULT_VALUATION_WEIGHTS.volume) < 0.04,
    'small sample must stay anchored near default volume weight'
  );
  assert.ok(
    Math.abs(smallReport.suggestedWeights.efficiency - DEFAULT_VALUATION_WEIGHTS.efficiency) < 0.04,
    'small sample must stay anchored near default efficiency weight'
  );
  assert.ok(
    Math.abs(smallReport.suggestedWeights.profile - DEFAULT_VALUATION_WEIGHTS.profile) < 0.04,
    'small sample must stay anchored near default profile weight'
  );
}

// 3. Volume-heavy choices push calibrated `volume` weight up and raise agreementAfter > agreementBefore.
{
  const profiles = {
    v1: { id: 'v1', name: 'Volume Alpha', pos: 'WR', volume: 88, efficiency: 38, profile: 35, marketBaseline: 55 },
    v2: { id: 'v2', name: 'Volume Beta', pos: 'WR', volume: 84, efficiency: 40, profile: 38, marketBaseline: 58 },
    v3: { id: 'v3', name: 'Volume Gamma', pos: 'RB', volume: 90, efficiency: 35, profile: 34, marketBaseline: 60 },
    e1: { id: 'e1', name: 'Eff Star A', pos: 'WR', volume: 42, efficiency: 92, profile: 82, marketBaseline: 72 },
    e2: { id: 'e2', name: 'Eff Star B', pos: 'WR', volume: 44, efficiency: 90, profile: 80, marketBaseline: 70 },
    e3: { id: 'e3', name: 'Eff Star C', pos: 'RB', volume: 40, efficiency: 94, profile: 84, marketBaseline: 71 },
  };
  // Under default (0.5/0.3/0.2): v1 = 62.4 < e1 = 65.0; v2 = 61.6 < e2 = 65.0; v3 = 62.3 < e3 = 65.0.
  // So default model disagrees with every single volume-first choice!
  const volEvents = [];
  const pairs = [
    ['v1', 'e1'], ['v1', 'e2'], ['v1', 'e3'],
    ['v2', 'e1'], ['v2', 'e2'], ['v2', 'e3'],
    ['v3', 'e1'], ['v3', 'e2'], ['v3', 'e3'],
    ['v1', 'e1'], ['v2', 'e2'], ['v3', 'e3'],
  ];
  pairs.forEach(([w, l], idx) => {
    volEvents.push(makeEvent(`vol-${idx}`, profiles[w], profiles[l], { format: 'redraft' }, 10_000 + idx * 1000));
  });

  const report = calibrateValuationFromRanker({ events: volEvents, playerProfiles: profiles });
  assert.equal(report.pairCount, 12);
  assert.equal(report.confidence, 'low');
  assert.ok(
    report.suggestedWeights.volume > DEFAULT_VALUATION_WEIGHTS.volume + 0.08,
    `expected volume weight to rise sharply above ${DEFAULT_VALUATION_WEIGHTS.volume}, got ${report.suggestedWeights.volume}`
  );
  assert.ok(report.suggestedWeights.volume <= WEIGHT_BOUNDS.max);
  assert.ok(report.suggestedWeights.efficiency >= WEIGHT_BOUNDS.min);
  assert.ok(report.suggestedWeights.profile >= WEIGHT_BOUNDS.min);
  const weightSum =
    report.suggestedWeights.volume +
    report.suggestedWeights.efficiency +
    report.suggestedWeights.profile;
  assert.ok(Math.abs(weightSum - 1.0) < 1e-6);
  assert.equal(report.agreementBefore, 0);
  assert.ok(
    report.agreementAfter > report.agreementBefore,
    `expected agreementAfter (${report.agreementAfter}) > agreementBefore (${report.agreementBefore})`
  );
  assert.ok(report.logLossAfter < report.logLossBefore);

  // Biggest disagreements explain why user diverged from default model.
  assert.ok(report.biggestDisagreements.length > 0);
  const topDis = report.biggestDisagreements[0];
  assert.ok(topDis.defaultMargin < 0);
  assert.equal(topDis.dominantUserPillar, 'volume');
  assert.equal(topDis.resolvedByCalibration, true);
  assert.match(topDis.explanation, /Volume/i);

  // Player ratings include Bradley-Terry / Elo board + Fair vs Market gap.
  assert.equal(report.playerRatings.length, 6);
  const topPlayer = report.playerRatings[0];
  assert.equal(topPlayer.rank, 1);
  assert.ok(['v1', 'v2', 'v3'].includes(topPlayer.id), 'volume winners should top the Bradley-Terry board');
  assert.ok(topPlayer.btRating > 1500);
  assert.ok(topPlayer.fairValue != null && topPlayer.marketValue != null);
  assert.equal(
    topPlayer.fairVsMarketGap,
    Number((topPlayer.fairValue - topPlayer.marketValue).toFixed(2)),
    'fairVsMarketGap must equal Fair - Market without overwriting Fair Value'
  );
  assert.equal(topPlayer.marketSignal, 'buy_undervalued');

  // Bradley-Terry ratings are order-independent even if event order is reversed.
  const reversedBt = computeBradleyTerryRatings(volEvents.slice().reverse());
  const origBt = computeBradleyTerryRatings(volEvents);
  const origMap = new Map(origBt.map((r) => [r.id, r.btRating]));
  for (const r of reversedBt) {
    assert.ok(Math.abs(r.btRating - origMap.get(r.id)) < 0.2, `BT rating for ${r.id} should be order-independent`);
  }
}

// 4. Efficiency-heavy choices push calibrated `efficiency` weight up.
{
  const profiles = {
    eff1: { id: 'eff1', name: 'Route Technician A', pos: 'WR', volume: 42, efficiency: 94, profile: 48 },
    eff2: { id: 'eff2', name: 'Route Technician B', pos: 'WR', volume: 45, efficiency: 91, profile: 46 },
    vol1: { id: 'vol1', name: 'Inefficient Target Hog A', pos: 'WR', volume: 86, efficiency: 40, profile: 45 },
    vol2: { id: 'vol2', name: 'Inefficient Target Hog B', pos: 'WR', volume: 84, efficiency: 42, profile: 46 },
  };
  const effEvents = [];
  for (let i = 0; i < 16; i++) {
    const w = i % 2 === 0 ? profiles.eff1 : profiles.eff2;
    const l = i % 3 === 0 ? profiles.vol1 : profiles.vol2;
    effEvents.push(makeEvent(`eff-${i}`, w, l, { format: 'best_ball' }, 20_000 + i * 1000));
  }
  const report = calibrateValuationFromRanker({ events: effEvents, playerProfiles: profiles });
  assert.equal(report.pairCount, 16);
  assert.equal(report.confidence, 'medium');
  assert.ok(
    report.suggestedWeights.efficiency > DEFAULT_VALUATION_WEIGHTS.efficiency + 0.1,
    `expected efficiency weight to rise clearly above ${DEFAULT_VALUATION_WEIGHTS.efficiency}, got ${report.suggestedWeights.efficiency}`
  );
  assert.ok(report.suggestedWeights.volume < DEFAULT_VALUATION_WEIGHTS.volume);
  assert.ok(report.agreementAfter > report.agreementBefore);
}

// 5. Rebuilding vs. competing tagged choices surface directional youthBoost / veteranDiscount hints
//    without mutating fairValue.
{
  const profiles = {
    y1: { id: 'y1', name: 'Rookie Upside A', pos: 'WR', volume: 60, efficiency: 60, profile: 60, youngUpside: true, marketBaseline: 58 },
    y2: { id: 'y2', name: 'Rookie Upside B', pos: 'RB', volume: 58, efficiency: 62, profile: 60, youngUpside: true, marketBaseline: 57 },
    v1: { id: 'v1', name: 'Steady Vet A', pos: 'WR', volume: 64, efficiency: 64, profile: 64, veteran: true, marketBaseline: 62 },
    v2: { id: 'v2', name: 'Steady Vet B', pos: 'RB', volume: 63, efficiency: 63, profile: 63, veteran: true, marketBaseline: 61 },
  };

  const mixedEvents = [
    // Dynasty + rebuilding: user prefers youngUpside over slightly higher Fair Value veterans (6 pairs).
    ...Array.from({ length: 6 }, (_, i) =>
      makeEvent(
        `reb-${i}`,
        i % 2 === 0 ? profiles.y1 : profiles.y2,
        i % 2 === 0 ? profiles.v1 : profiles.v2,
        { format: 'dynasty', teamWindow: 'rebuilding', decision: 'trade', timeframe: 'long_term' },
        30_000 + i * 1000
      )
    ),
    // Redraft + competing: user prefers veterans over youngUpside (6 pairs).
    ...Array.from({ length: 6 }, (_, i) =>
      makeEvent(
        `cmp-${i}`,
        i % 2 === 0 ? profiles.v1 : profiles.v2,
        i % 2 === 0 ? profiles.y1 : profiles.y2,
        { format: 'redraft', teamWindow: 'competing', decision: 'trade', timeframe: 'season' },
        40_000 + i * 1000
      )
    ),
  ];

  const report = calibrateValuationFromRanker({ events: mixedEvents, playerProfiles: profiles });
  assert.ok(report.contextSlices['dynasty:rebuilding'], 'dynasty:rebuilding slice present');
  assert.ok(report.contextSlices['redraft:competing'], 'redraft:competing slice present');

  const rebHint = report.windowAdjustHints.rebuilding;
  assert.ok(rebHint, 'rebuilding window hints present');
  assert.equal(rebHint.mutatesFairValue, false);
  assert.equal(rebHint.autoApply, false);
  assert.equal(rebHint.youthBoost.hasSufficientData, true);
  assert.ok(rebHint.youthBoost.empiricalValue > 1.0, `rebuilding youthBoost should be > 1.0, got ${rebHint.youthBoost.empiricalValue}`);
  assert.equal(rebHint.youthBoost.direction, 'boost');
  assert.ok(rebHint.veteranDiscount.empiricalValue < 1.0, `rebuilding veteranDiscount should be < 1.0, got ${rebHint.veteranDiscount.empiricalValue}`);
  assert.equal(rebHint.veteranDiscount.direction, 'discount');

  const cmpHint = report.windowAdjustHints.competing;
  assert.ok(cmpHint, 'competing window hints present');
  assert.equal(cmpHint.mutatesFairValue, false);
  assert.equal(cmpHint.autoApply, false);
  assert.equal(cmpHint.veteranDiscount.hasSufficientData, true);
  assert.ok(cmpHint.veteranDiscount.empiricalValue > 1.0, `competing veteranDiscount should be > 1.0, got ${cmpHint.veteranDiscount.empiricalValue}`);
  assert.equal(cmpHint.veteranDiscount.direction, 'boost');
  assert.ok(cmpHint.youthBoost.empiricalValue < 1.0, `competing youthBoost should be < 1.0, got ${cmpHint.youthBoost.empiricalValue}`);
  assert.equal(cmpHint.youthBoost.direction, 'discount');

  // Verify Layer B fairValue on rebuilding slice is NEVER mutated by windowAdjustHints.
  const rebSliceReport = calibrateValuationFromRanker({
    events: mixedEvents,
    playerProfiles: profiles,
    filters: { format: 'dynasty', window: 'rebuilding' },
  });
  const y1Row = rebSliceReport.playerRatings.find((r) => r.id === 'y1');
  const expectedY1Assess = computePlayerAssessment({
    player: 'Rookie Upside A',
    base: { volume: 60, efficiency: 60, profile: 60 },
    format: 'dynasty',
    weights: { ...DEFAULT_VALUATION_WEIGHTS, ...rebSliceReport.suggestedWeights },
  });
  const expectedY1Fair = computeLeagueExternalValue({
    assessment: expectedY1Assess,
    marketBaseline: 58,
  }).fairValue;
  assert.equal(y1Row.fairValue, expectedY1Fair, 'windowAdjust hints must never mutate Layer B fairValue');
  assert.equal(y1Row.defaultFairValue, 60);
}

// 6. Worker route GET /api/valuation/calibrate-ranker auth checks, filtering, and zero-write provenance.
{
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

  async function signTestSession(secret, uid) {
    const b64url = (str) => btoa(str).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const exp = Date.now() + 86400 * 1000;
    const body = `${b64url(uid)}.${exp}`;
    const key = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(secret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign']
    );
    const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body));
    const hex = [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
    return `${body}.${hex}`;
  }

  const profiles = {
    v1: { id: 'v1', name: 'Workhorse One', pos: 'RB', volume: 90, efficiency: 35, profile: 35, marketBaseline: 60 },
    e1: { id: 'e1', name: 'Efficient One', pos: 'RB', volume: 40, efficiency: 92, profile: 84, marketBaseline: 72 },
  };
  const storedEvents = [
    ...Array.from({ length: 6 }, (_, i) =>
      makeEvent(`k-dyn-${i}`, profiles.v1, profiles.e1, { format: 'dynasty', teamWindow: 'rebuilding', decision: 'trade' }, 50_000 + i * 1000)
    ),
    ...Array.from({ length: 2 }, (_, i) =>
      makeEvent(`k-red-${i}`, profiles.e1, profiles.v1, { format: 'redraft', teamWindow: 'competing', decision: 'waiver' }, 60_000 + i * 1000)
    ),
  ];

  // Mode A: AUTH_TOKEN gate (401 unauth, 200 admin).
  const kvToken = makeKv({
    'rankings:nfl': { version: 1, sport: 'nfl', events: storedEvents },
    'valuationProfiles:nfl': profiles,
  });
  const tokenEnv = { MOCKS: kvToken, AUTH_TOKEN: 'secret-token' };

  const unauthRes = await worker.fetch(new Request('https://example.test/api/valuation/calibrate-ranker'), tokenEnv);
  assert.equal(unauthRes.status, 401, 'unauthenticated request must return 401');

  const adminRes = await worker.fetch(
    new Request('https://example.test/api/valuation/calibrate-ranker?format=dynasty&window=rebuilding&decision=trade', {
      headers: { 'x-auth-token': 'secret-token' },
    }),
    tokenEnv
  );
  assert.equal(adminRes.status, 200, 'admin request must return 200');
  const body = await adminRes.json();
  assert.equal(body.totalComparisons, 6);
  assert.equal(body.totalStoredComparisons, 8);
  assert.equal(body.pairCount, 6);
  assert.equal(body.filters.format, 'dynasty');
  assert.equal(body.filters.window, 'rebuilding');
  assert.equal(body.filters.decision, 'trade');
  assert.ok(body.suggestedWeights.volume > DEFAULT_VALUATION_WEIGHTS.volume);
  assert.equal(body.provenance.readOnly, true);
  assert.equal(body.provenance.autoMutatesDefaults, false);
  assert.equal(kvToken.puts, 0, 'calibration endpoint must be strictly read-only (zero KV writes)');

  // Invalid query params return 400; non-GET returns 405.
  const badFormat = await worker.fetch(
    new Request('https://example.test/api/valuation/calibrate-ranker?format=invalid_fmt', {
      headers: { 'x-auth-token': 'secret-token' },
    }),
    tokenEnv
  );
  assert.equal(badFormat.status, 400);

  const postRes = await worker.fetch(
    new Request('https://example.test/api/valuation/calibrate-ranker', {
      method: 'POST',
      headers: { 'x-auth-token': 'secret-token' },
    }),
    tokenEnv
  );
  assert.equal(postRes.status, 405);

  // Mode B: Google OAuth session accounts mode (401 unauth, 403 non-admin, 200 admin).
  const SECRET = 'session-secret-ranker-test';
  const kvAccounts = makeKv({
    'user:admin-1': { id: 'admin-1', email: 'admin@example.test', name: 'Admin', admin: true },
    'user:guest-2': { id: 'guest-2', email: 'guest@example.test', name: 'Guest', admin: false },
    'rankings:nfl': { version: 1, sport: 'nfl', events: storedEvents },
    'valuationProfiles:nfl': profiles,
  });
  const accountsEnv = {
    MOCKS: kvAccounts,
    GOOGLE_CLIENT_ID: 'gid',
    GOOGLE_CLIENT_SECRET: 'gsec',
    SESSION_SECRET: SECRET,
  };

  const noCookieRes = await worker.fetch(new Request('https://example.test/api/valuation/calibrate-ranker'), accountsEnv);
  assert.equal(noCookieRes.status, 401);

  const guestCookie = `aeo_session=${encodeURIComponent(await signTestSession(SECRET, 'guest-2'))}`;
  const guestRes = await worker.fetch(
    new Request('https://example.test/api/valuation/calibrate-ranker', { headers: { Cookie: guestCookie } }),
    accountsEnv
  );
  assert.equal(guestRes.status, 403, 'non-admin signed-in user must receive 403');

  const adminCookie = `aeo_session=${encodeURIComponent(await signTestSession(SECRET, 'admin-1'))}`;
  const adminCookieRes = await worker.fetch(
    new Request('https://example.test/api/valuation/calibrate-ranker', { headers: { Cookie: adminCookie } }),
    accountsEnv
  );
  assert.equal(adminCookieRes.status, 200);
  assert.equal(kvAccounts.puts, 0);
}

// 7. Global invariant: DEFAULT_VALUATION_WEIGHTS was never mutated.
assert.equal(JSON.stringify(DEFAULT_VALUATION_WEIGHTS), DEFAULT_SNAPSHOT);

console.log('Ranker -> Valuation Engine calibration (context map, V/E/P regularized fit, BT ratings, window hints, admin API) passed.');
