// Player Ranker -> Four-layer Valuation Engine empirical calibration (pure module, zero I/O).
//
// Consumes saved Player Ranker pairwise comparison events plus player V/E/P feature
// profiles (and optional tags/market baselines) to:
//   1. Map Player Ranker context cleanly onto valuation-engine.js Layers A–D.
//   2. Fit regularized empirical Volume / Efficiency / Profile weights anchored to
//      DEFAULT_VALUATION_WEIGHTS (Bradley-Terry / logistic preference likelihood on
//      the bounded probability simplex so small samples never overfit).
//   3. Derive an order-independent Bradley-Terry + chronological Elo player board
//      alongside Layer B Fair vs. Market gaps when market baselines are provided.
//   4. Surface the biggest disagreements against the default model with explanations.
//   5. Slice by context (e.g. dynasty+rebuilding vs. redraft+competing) to estimate
//      advisory Layer C windowAdjust hints (youthBoost / veteranDiscount) without
//      ever mutating Layer B fairValue or manual overrides.

import {
  COMPETITIVE_WINDOWS,
  DEFAULT_VALUATION_WEIGHTS,
  computeLeagueExternalValue,
  computePlayerAssessment,
} from './valuation-engine.js';

export const RANKER_FORMATS = ['generic', 'redraft', 'dynasty', 'keeper', 'guillotine', 'best_ball'];
export const RANKER_WINDOWS = ['neutral', 'competing', 'rebuilding', 'retooling', 'all_in'];
export const RANKER_DECISIONS = ['overall', 'trade', 'start_sit', 'waiver', 'draft'];
export const RANKER_TIMEFRAMES = ['season', 'week', 'long_term'];

export const MIN_PAIRS_FOR_CALIBRATION = 5;
export const MIN_TAGGED_PAIRS_FOR_WINDOW_HINT = 3;
export const WEIGHT_BOUNDS = Object.freeze({ min: 0.05, max: 0.85 });

const ELO_BASE = 1500;
const ELO_K = 28;
const ELO_SCALE = 400 / Math.LN10;

function num(v, fallback = 0) {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function round(v, digits = 4) {
  const factor = Math.pow(10, digits);
  return Math.round((Number(v) || 0) * factor) / factor;
}

function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}

function sigmoid(z) {
  if (z >= 35) return 1;
  if (z <= -35) return 0;
  return 1 / (1 + Math.exp(-z));
}

function softplusNeg(z) {
  // Computes log(1 + exp(-z)) stably.
  if (z > 35) return Math.exp(-z);
  if (z < -35) return -z;
  return Math.log1p(Math.exp(-z));
}

function normalizeBoolFlag(v) {
  if (typeof v === 'boolean') return v;
  const s = String(v ?? '').trim().toLowerCase();
  return s === 'on' || s === 'true' || s === '1' || s === 'yes';
}

function normalizeNameKey(name) {
  return String(name || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function slugValue(raw, allowed, fallback) {
  const v = String(raw ?? '').trim().toLowerCase();
  return allowed.includes(v) ? v : fallback;
}

// Normalize a Player Ranker event context (supports both `teamWindow` from
// worker.js/index.html and `window` alias from API/callers).
export function normalizeRankerContext(raw = {}) {
  const ctx = raw && typeof raw === 'object' ? raw : {};
  const rawWindow = ctx.teamWindow != null && ctx.teamWindow !== '' ? ctx.teamWindow : ctx.window;
  const window = slugValue(rawWindow, RANKER_WINDOWS, 'neutral');
  const format = slugValue(ctx.format, RANKER_FORMATS, 'generic');
  const decision = slugValue(ctx.decision, RANKER_DECISIONS, 'overall');
  const timeframe = slugValue(ctx.timeframe, RANKER_TIMEFRAMES, 'season');
  const superflex = normalizeBoolFlag(ctx.superflex);
  const tePremium = normalizeBoolFlag(ctx.tePremium);
  const rawMatchup = String(ctx.matchupType || '').trim().toLowerCase();
  const matchupType = rawMatchup === 'same_position' ? 'same_position' : 'cross_position';

  return {
    decision,
    timeframe,
    window,
    teamWindow: window,
    format,
    superflex,
    tePremium,
    matchupType,
  };
}

// Map Player Ranker context cleanly onto valuation-engine.js Layers A–D.
export function mapRankerContextToValuation(rawContext = {}) {
  const norm = normalizeRankerContext(rawContext);
  const valuationFormat = norm.format === 'generic' ? 'redraft' : norm.format;
  const horizon =
    norm.timeframe === 'week'
      ? 'short_term'
      : norm.timeframe === 'long_term'
        ? 'multi_year'
        : 'in_season';

  const competitiveWindow = COMPETITIVE_WINDOWS.includes(norm.window) ? norm.window : 'neutral';
  const defaultWindowAdjust = {
    ...(DEFAULT_VALUATION_WEIGHTS.windowAdjust[competitiveWindow] ||
      DEFAULT_VALUATION_WEIGHTS.windowAdjust.neutral),
  };

  const decisionActionMap = {
    overall: 'evaluate',
    trade: 'trade_for',
    start_sit: 'start',
    waiver: 'add',
    draft: 'draft',
  };

  const formatNotes = {
    generic: 'Baseline redraft-aligned value without format-specific skew.',
    redraft: 'Single-season value emphasizing current-year volume and role security.',
    dynasty: 'Multi-year asset value; youth/longevity shifts apply at Layer C competitive window.',
    keeper: 'Multi-year keeper value balancing current production and surplus longevity.',
    guillotine: 'Survival format emphasizing weekly floor and near-term availability.',
    best_ball: 'No-lineup-set format emphasizing spike-week ceiling and tournament upside.',
  };

  return {
    normalized: norm,
    sliceKey: `${norm.format}:${competitiveWindow}`,
    layerA: {
      format: valuationFormat,
      rawFormat: norm.format,
      isGeneric: norm.format === 'generic',
      horizon,
      timeframe: norm.timeframe,
    },
    layerB: {
      format: valuationFormat,
      superflex: norm.superflex,
      tePremium: norm.tePremium,
      scarcityRegime: {
        QB: norm.superflex ? 'elevated' : 'standard',
        TE: norm.tePremium ? 'elevated' : 'standard',
      },
      positionScarcityHints: {
        QB: norm.superflex ? 8 : 0,
        TE: norm.tePremium ? 5 : 0,
      },
      formatNote: formatNotes[norm.format] || formatNotes.generic,
    },
    layerC: {
      competitiveWindow,
      defaultWindowAdjust,
      appliesToFairValue: false,
    },
    layerD: {
      decision: norm.decision,
      action: decisionActionMap[norm.decision] || 'evaluate',
      matchupType: norm.matchupType,
    },
  };
}

// Filter saved Ranker events by optional context attributes.
export function filterRankerEvents(events = [], filters = {}) {
  const list = Array.isArray(events) ? events : [];
  if (!filters || typeof filters !== 'object') return list.slice();

  const wantFormat = String(filters.format || '').trim().toLowerCase();
  const rawWin = filters.window != null && filters.window !== '' ? filters.window : filters.teamWindow;
  const wantWindow = String(rawWin || '').trim().toLowerCase();
  const wantDecision = String(filters.decision || '').trim().toLowerCase();
  const wantTimeframe = String(filters.timeframe || '').trim().toLowerCase();
  const wantMatchup = String(filters.matchupType || '').trim().toLowerCase();
  const wantSport = String(filters.sport || '').trim().toLowerCase();
  const hasSuperflex = filters.superflex != null && filters.superflex !== '' && filters.superflex !== 'all';
  const wantSuperflex = hasSuperflex ? normalizeBoolFlag(filters.superflex) : null;
  const hasTePremium = filters.tePremium != null && filters.tePremium !== '' && filters.tePremium !== 'all';
  const wantTePremium = hasTePremium ? normalizeBoolFlag(filters.tePremium) : null;

  return list.filter((e) => {
    if (!e || !e.winner || !e.loser) return false;
    if (wantSport && wantSport !== 'all' && String(e.sport || '').toLowerCase() !== wantSport) return false;
    const ctx = normalizeRankerContext(e.context);
    if (wantFormat && wantFormat !== 'all' && ctx.format !== wantFormat) return false;
    if (wantWindow && wantWindow !== 'all' && ctx.window !== wantWindow) return false;
    if (wantDecision && wantDecision !== 'all' && ctx.decision !== wantDecision) return false;
    if (wantTimeframe && wantTimeframe !== 'all' && ctx.timeframe !== wantTimeframe) return false;
    if (wantMatchup && wantMatchup !== 'all' && ctx.matchupType !== wantMatchup) return false;
    if (wantSuperflex !== null && ctx.superflex !== wantSuperflex) return false;
    if (wantTePremium !== null && ctx.tePremium !== wantTePremium) return false;
    return true;
  });
}

function normalizeProfileEntry(raw, fallbackKey = '') {
  if (!raw || typeof raw !== 'object') return null;
  const pSrc = raw.pillars && typeof raw.pillars === 'object' ? raw.pillars : raw;
  const hasV = Number.isFinite(Number(pSrc.volume));
  const hasE = Number.isFinite(Number(pSrc.efficiency));
  const hasP = Number.isFinite(Number(pSrc.profile));
  const hasPillars = hasV && hasE && hasP;

  const tSrc = raw.tags && typeof raw.tags === 'object' ? raw.tags : raw;
  const youngUpside = Boolean(tSrc.youngUpside || raw.youngUpside);
  const veteran = Boolean(tSrc.veteran || raw.veteran);
  const nearTermInjured = Boolean(tSrc.nearTermInjured || raw.nearTermInjured);

  const marketRaw = raw.marketBaseline != null ? raw.marketBaseline : raw.marketValue;
  const marketBaseline = marketRaw != null && marketRaw !== '' && Number.isFinite(Number(marketRaw))
    ? Number(marketRaw)
    : null;

  return {
    id: raw.id != null ? String(raw.id) : (fallbackKey ? String(fallbackKey) : ''),
    name: String(raw.name || raw.player || '').trim(),
    pos: String(raw.pos || '').trim().toUpperCase(),
    team: String(raw.team || '').trim().toUpperCase(),
    hasPillars,
    pillars: hasPillars
      ? {
          volume: Number(pSrc.volume),
          efficiency: Number(pSrc.efficiency),
          profile: Number(pSrc.profile),
        }
      : null,
    tags: {
      youngUpside,
      veteran,
      nearTermInjured,
    },
    marketBaseline,
  };
}

// Build a resilient lookup index from player feature profiles (Map, plain Object, or Array).
export function buildPlayerProfileIndex(playerProfiles = {}) {
  const byId = new Map();
  const byName = new Map();

  const register = (entry, keyHint = '') => {
    const norm = normalizeProfileEntry(entry, keyHint);
    if (!norm) return;
    if (norm.id) byId.set(norm.id, norm);
    if (keyHint && !byId.has(String(keyHint))) byId.set(String(keyHint), norm);
    if (norm.name) byName.set(normalizeNameKey(norm.name), norm);
    if (keyHint && !norm.name) byName.set(normalizeNameKey(keyHint), norm);
  };

  if (playerProfiles instanceof Map) {
    for (const [k, v] of playerProfiles.entries()) register(v, String(k));
  } else if (Array.isArray(playerProfiles)) {
    for (const item of playerProfiles) register(item);
  } else if (playerProfiles && typeof playerProfiles === 'object') {
    const container =
      playerProfiles.profiles && typeof playerProfiles.profiles === 'object' && !Array.isArray(playerProfiles.profiles)
        ? playerProfiles.profiles
        : playerProfiles;
    if (Array.isArray(playerProfiles.profiles)) {
      for (const item of playerProfiles.profiles) register(item);
    } else {
      for (const [k, v] of Object.entries(container)) register(v, k);
    }
  }

  return {
    byId,
    byName,
    lookup(playerRef, inlineFeatures = null) {
      const id = playerRef && playerRef.id != null ? String(playerRef.id) : '';
      const name = playerRef && playerRef.name ? normalizeNameKey(playerRef.name) : '';
      const found = (id && byId.get(id)) || (name && byName.get(name)) || null;
      const inline = inlineFeatures ? normalizeProfileEntry(inlineFeatures, id) : null;
      const embedded = playerRef && (playerRef.pillars || Number.isFinite(Number(playerRef.volume)))
        ? normalizeProfileEntry(playerRef, id)
        : null;
      const chosen = found || inline || embedded;
      if (!chosen) return null;
      return {
        ...chosen,
        id: chosen.id || id,
        name: chosen.name || String(playerRef?.name || ''),
        pos: chosen.pos || String(playerRef?.pos || '').toUpperCase(),
        team: chosen.team || String(playerRef?.team || '').toUpperCase(),
      };
    },
  };
}

// Euclidean projection onto the bounded simplex { w in [lo, hi]^3 : sum(w) = 1 }.
function projectBoundedSimplex(v, lo = WEIGHT_BOUNDS.min, hi = WEIGHT_BOUNDS.max) {
  let left = Math.min(...v) - hi - 1;
  let right = Math.max(...v) - lo + 1;
  for (let iter = 0; iter < 50; iter++) {
    const mid = 0.5 * (left + right);
    let sum = 0;
    for (let k = 0; k < v.length; k++) sum += clamp(v[k] - mid, lo, hi);
    if (sum > 1) left = mid;
    else right = mid;
  }
  const tau = 0.5 * (left + right);
  return v.map((x) => clamp(x - tau, lo, hi));
}

function finalizeWeights(vec) {
  const proj = projectBoundedSimplex(vec);
  const volume = round(proj[0], 4);
  const efficiency = round(proj[1], 4);
  const profile = round(1 - volume - efficiency, 4);
  return { volume, efficiency, profile };
}

function resolvePriorWeights(baseWeights = DEFAULT_VALUATION_WEIGHTS) {
  const raw = [
    num(baseWeights?.volume, DEFAULT_VALUATION_WEIGHTS.volume),
    num(baseWeights?.efficiency, DEFAULT_VALUATION_WEIGHTS.efficiency),
    num(baseWeights?.profile, DEFAULT_VALUATION_WEIGHTS.profile),
  ];
  const sum = raw[0] + raw[1] + raw[2];
  if (sum <= 0) return [DEFAULT_VALUATION_WEIGHTS.volume, DEFAULT_VALUATION_WEIGHTS.efficiency, DEFAULT_VALUATION_WEIGHTS.profile];
  return projectBoundedSimplex(raw.map((x) => x / sum));
}

export function calibrationConfidence(pairCount) {
  const n = Math.max(0, Math.floor(num(pairCount, 0)));
  if (n < MIN_PAIRS_FOR_CALIBRATION) return 'insufficient';
  if (n < 15) return 'low';
  if (n < 35) return 'medium';
  return 'high';
}

function evaluateAgreement(matchedPairs, weights) {
  if (!matchedPairs.length) return { agreement: null, agreementPct: null, correct: 0, ties: 0, wrong: 0 };
  let scoreSum = 0;
  let correct = 0;
  let ties = 0;
  let wrong = 0;
  for (const pair of matchedPairs) {
    const m =
      weights.volume * pair.diff.volume +
      weights.efficiency * pair.diff.efficiency +
      weights.profile * pair.diff.profile;
    if (m > 1e-9) {
      scoreSum += 1;
      correct += 1;
    } else if (m < -1e-9) {
      wrong += 1;
    } else {
      scoreSum += 0.5;
      ties += 1;
    }
  }
  const agreement = round(scoreSum / matchedPairs.length, 4);
  return {
    agreement,
    agreementPct: round(agreement * 100, 1),
    correct,
    ties,
    wrong,
  };
}

// Fit regularized V/E/P weights via L2-penalized Bradley-Terry / logistic preference
// likelihood on the bounded simplex, with Bayesian prior shrinkage for small samples.
export function fitRegularizedVepWeights(matchedPairs = [], options = {}) {
  const w0Vec = resolvePriorWeights(options.baseWeights || DEFAULT_VALUATION_WEIGHTS);
  const priorWeights = finalizeWeights(w0Vec);
  const n = matchedPairs.length;
  const confidence = calibrationConfidence(n);

  if (n === 0) {
    return {
      pairCount: 0,
      confidence,
      priorWeights,
      rawFitWeights: { ...priorWeights },
      suggestedWeights: { ...priorWeights },
      shrinkageToPrior: 1,
      agreementBefore: null,
      agreementAfter: null,
      agreementBeforePct: null,
      agreementAfterPct: null,
      agreementDelta: 0,
      logLossBefore: null,
      logLossAfter: null,
    };
  }

  // Scale-normalize pillar differences so temperature beta behaves consistently
  // regardless of whether pillars are scored on 0–10 or 0–100 scales.
  let sumSq = 0;
  for (const pair of matchedPairs) {
    sumSq += pair.diff.volume ** 2 + pair.diff.efficiency ** 2 + pair.diff.profile ** 2;
  }
  const rmsScale = Math.max(Math.sqrt(sumSq / (3 * n)), 1);
  const scaledDiffs = matchedPairs.map((pair) => [
    pair.diff.volume / rmsScale,
    pair.diff.efficiency / rmsScale,
    pair.diff.profile / rmsScale,
  ]);

  const beta = num(options.beta, 3.0);
  const mapLambda = num(options.regularization, 4.0);

  // Guaranteed-descent step size from Lipschitz upper bound of smooth convex objective.
  let sumNormSq = 0;
  for (const d of scaledDiffs) sumNormSq += d[0] * d[0] + d[1] * d[1] + d[2] * d[2];
  const lipschitz = 0.25 * beta * beta * sumNormSq + mapLambda;
  const step = 1 / Math.max(lipschitz, 1);

  let w = [...w0Vec];
  for (let iter = 0; iter < 250; iter++) {
    let g0 = mapLambda * (w[0] - w0Vec[0]);
    let g1 = mapLambda * (w[1] - w0Vec[1]);
    let g2 = mapLambda * (w[2] - w0Vec[2]);

    for (let i = 0; i < n; i++) {
      const d = scaledDiffs[i];
      const z = beta * (w[0] * d[0] + w[1] * d[1] + w[2] * d[2]);
      const coeff = -beta * (1 - sigmoid(z));
      g0 += coeff * d[0];
      g1 += coeff * d[1];
      g2 += coeff * d[2];
    }

    const next = projectBoundedSimplex([w[0] - step * g0, w[1] - step * g1, w[2] - step * g2]);
    const delta = Math.abs(next[0] - w[0]) + Math.abs(next[1] - w[1]) + Math.abs(next[2] - w[2]);
    w = next;
    if (delta < 1e-9) break;
  }

  // Empirical-Bayes shrinkage toward DEFAULT_VALUATION_WEIGHTS so tiny samples
  // (< MIN_PAIRS_FOR_CALIBRATION) stay tightly anchored near the prior while
  // larger samples converge smoothly toward the empirical preference optimum.
  const dataShare =
    n < MIN_PAIRS_FOR_CALIBRATION
      ? 0.08 * (n / MIN_PAIRS_FOR_CALIBRATION)
      : n / (n + num(options.priorEffectivePairs, 8));

  const shrunkVec = [
    (1 - dataShare) * w0Vec[0] + dataShare * w[0],
    (1 - dataShare) * w0Vec[1] + dataShare * w[1],
    (1 - dataShare) * w0Vec[2] + dataShare * w[2],
  ];

  const rawFitWeights = finalizeWeights(w);
  const suggestedWeights = finalizeWeights(shrunkVec);

  const beforeEval = evaluateAgreement(matchedPairs, priorWeights);
  const afterEval = evaluateAgreement(matchedPairs, suggestedWeights);

  const meanLogLoss = (wt) => {
    let total = 0;
    for (let i = 0; i < n; i++) {
      const d = scaledDiffs[i];
      const z = beta * (wt.volume * d[0] + wt.efficiency * d[1] + wt.profile * d[2]);
      total += softplusNeg(z);
    }
    return round(total / n, 4);
  };

  return {
    pairCount: n,
    confidence,
    priorWeights,
    rawFitWeights,
    suggestedWeights,
    shrinkageToPrior: round(1 - dataShare, 4),
    agreementBefore: beforeEval.agreement,
    agreementAfter: afterEval.agreement,
    agreementBeforePct: beforeEval.agreementPct,
    agreementAfterPct: afterEval.agreementPct,
    agreementDelta: round((afterEval.agreement ?? 0) - (beforeEval.agreement ?? 0), 4),
    logLossBefore: meanLogLoss(priorWeights),
    logLossAfter: meanLogLoss(suggestedWeights),
  };
}

// Compute order-independent L2-regularized Bradley-Terry ratings alongside
// chronological Elo ratings (matching public/index.html K=28, base=1500).
export function computeBradleyTerryRatings(events = [], options = {}) {
  const valid = (Array.isArray(events) ? events : []).filter(
    (e) => e && e.winner && e.loser && String(e.winner.id || e.winner.name) !== String(e.loser.id || e.loser.name)
  );
  if (!valid.length) return [];

  const players = new Map();
  const ensure = (p) => {
    const key = String(p.id != null && p.id !== '' ? p.id : normalizeNameKey(p.name));
    if (!players.has(key)) {
      players.set(key, {
        id: String(p.id != null && p.id !== '' ? p.id : key),
        name: String(p.name || key),
        pos: String(p.pos || '').toUpperCase(),
        team: String(p.team || '').toUpperCase(),
        wins: 0,
        losses: 0,
        comparisons: 0,
        eloRating: ELO_BASE,
        theta: 0,
      });
    }
    const rec = players.get(key);
    if (!rec.pos && p.pos) rec.pos = String(p.pos).toUpperCase();
    if (!rec.team && p.team) rec.team = String(p.team).toUpperCase();
    return key;
  };

  // Chronological Elo pass (matches Player Ranker UI board).
  const ordered = valid.slice().sort((a, b) => num(a.createdAt) - num(b.createdAt));
  const pairs = [];
  for (const e of ordered) {
    const wKey = ensure(e.winner);
    const lKey = ensure(e.loser);
    const w = players.get(wKey);
    const l = players.get(lKey);
    const expected = 1 / (1 + Math.pow(10, (l.eloRating - w.eloRating) / 400));
    w.eloRating += ELO_K * (1 - expected);
    l.eloRating -= ELO_K * (1 - expected);
    w.wins += 1;
    w.comparisons += 1;
    l.losses += 1;
    l.comparisons += 1;
    pairs.push([wKey, lKey]);
  }

  // Order-independent L2-regularized Bradley-Terry MAP fit via gradient ascent.
  const keys = [...players.keys()];
  const idxOf = new Map(keys.map((k, i) => [k, i]));
  const m = keys.length;
  const theta = new Float64Array(m);
  const btLambda = num(options.regularization, 0.5);
  const degree = new Float64Array(m);
  for (const [wk, lk] of pairs) {
    degree[idxOf.get(wk)] += 1;
    degree[idxOf.get(lk)] += 1;
  }
  const maxDeg = Math.max(...degree, 1);
  const step = 1 / (0.5 * maxDeg + btLambda);

  for (let iter = 0; iter < 200; iter++) {
    const grad = new Float64Array(m);
    for (let i = 0; i < m; i++) grad[i] = -btLambda * theta[i];
    for (const [wk, lk] of pairs) {
      const wi = idxOf.get(wk);
      const li = idxOf.get(lk);
      const p = sigmoid(theta[wi] - theta[li]);
      const diff = 1 - p;
      grad[wi] += diff;
      grad[li] -= diff;
    }
    let maxMove = 0;
    for (let i = 0; i < m; i++) {
      const move = step * grad[i];
      theta[i] += move;
      if (Math.abs(move) > maxMove) maxMove = Math.abs(move);
    }
    // Re-center mean theta to 0 so 1500 stays the board midpoint.
    let mean = 0;
    for (let i = 0; i < m; i++) mean += theta[i];
    mean /= m;
    for (let i = 0; i < m; i++) theta[i] -= mean;
    if (maxMove < 1e-7) break;
  }

  const profileIndex = options.profileIndex || null;
  const defaultWeights = options.defaultWeights || DEFAULT_VALUATION_WEIGHTS;
  const suggestedWeights = options.suggestedWeights || defaultWeights;
  const valuationFormat = options.valuationFormat || 'redraft';

  const rows = keys.map((k, i) => {
    const rec = players.get(k);
    const btRating = round(ELO_BASE + ELO_SCALE * theta[i], 1);
    const eloRating = round(rec.eloRating, 1);
    const profile = profileIndex ? profileIndex.lookup(rec) : null;

    let fairValue = null;
    let defaultFairValue = null;
    let marketValue = null;
    let fairVsMarketGap = null;
    let marketSignal = null;
    let pillars = null;
    let tags = null;

    if (profile) {
      tags = { ...profile.tags };
      if (profile.hasPillars) {
        pillars = { ...profile.pillars };
        const defAssess = computePlayerAssessment({
          player: rec.name,
          base: profile.pillars,
          format: valuationFormat,
          weights: defaultWeights,
        });
        const calAssess = computePlayerAssessment({
          player: rec.name,
          base: profile.pillars,
          format: valuationFormat,
          weights: suggestedWeights,
        });
        const calExternal = computeLeagueExternalValue({
          assessment: calAssess,
          leagueId: options.leagueId || 'ranker-calibration',
          marketBaseline: profile.marketBaseline,
        });
        defaultFairValue = defAssess.score;
        fairValue = calExternal.fairValue;
        if (profile.marketBaseline != null) {
          marketValue = calExternal.marketValue;
          fairVsMarketGap = calExternal.gap;
          marketSignal = calExternal.signal;
        }
      } else if (profile.marketBaseline != null) {
        marketValue = round(profile.marketBaseline, 2);
      }
    }

    return {
      id: rec.id,
      name: rec.name,
      pos: rec.pos || profile?.pos || '',
      team: rec.team || profile?.team || '',
      btRating,
      eloRating,
      wins: rec.wins,
      losses: rec.losses,
      comparisons: rec.comparisons,
      winRate: rec.comparisons ? round(rec.wins / rec.comparisons, 4) : 0,
      pillars,
      tags,
      defaultFairValue,
      fairValue,
      marketValue,
      fairVsMarketGap,
      marketSignal,
    };
  });

  rows.sort(
    (a, b) =>
      b.btRating - a.btRating ||
      b.eloRating - a.eloRating ||
      b.comparisons - a.comparisons ||
      a.name.localeCompare(b.name)
  );
  return rows.map((r, idx) => ({ rank: idx + 1, ...r }));
}

// Fit a single Layer C multiplicative hint (youthBoost or veteranDiscount) from
// contrasting tagged pairs without mutating Layer B fairValue.
function fitTagMultiplier(contrastingPairs, defaultMult) {
  const n = contrastingPairs.length;
  if (n < MIN_TAGGED_PAIRS_FOR_WINDOW_HINT) {
    return {
      taggedPairCount: n,
      taggedWins: contrastingPairs.filter((p) => p.taggedWon).length,
      taggedWinRate: n ? round(contrastingPairs.filter((p) => p.taggedWon).length / n, 4) : null,
      hasSufficientData: false,
      confidence: 'insufficient',
      defaultValue: defaultMult,
      empiricalValue: null,
      suggestedValue: defaultMult,
      direction: 'insufficient_data',
    };
  }

  const taggedWins = contrastingPairs.filter((p) => p.taggedWon).length;
  const taggedWinRate = round(taggedWins / n, 4);

  // Maximize regularized preference log-likelihood for multiplier m in [0.70, 1.35]
  // centered around neutral prior 1.0 (purely data-driven direction!).
  const beta = 2.0;
  const scale = 10.0;
  const lambda = 12.0;
  let m = 1.0;

  for (let iter = 0; iter < 120; iter++) {
    let grad = -lambda * (m - 1.0);
    let hess = -lambda;
    for (const pair of contrastingPairs) {
      const u = (m * pair.taggedFair - pair.otherFair) / scale;
      const p = sigmoid(beta * u);
      const du = (beta * pair.taggedFair) / scale;
      grad += ((pair.taggedWon ? 1 : 0) - p) * du;
      hess -= p * (1 - p) * du * du;
    }
    const step = grad / Math.max(Math.abs(hess), 1);
    const next = clamp(m + step, 0.72, 1.32);
    if (Math.abs(next - m) < 1e-7) {
      m = next;
      break;
    }
    m = next;
  }

  // Smooth shrinkage toward 1.0 proportional to sample size.
  const dataShare = n / (n + 5);
  const empirical = round(1.0 + dataShare * (m - 1.0), 3);
  const direction =
    empirical > 1.015 ? 'boost' : empirical < 0.985 ? 'discount' : 'neutral';
  const confidence = n >= 12 ? 'high' : n >= 6 ? 'medium' : 'low';

  return {
    taggedPairCount: n,
    taggedWins,
    taggedWinRate,
    hasSufficientData: true,
    confidence,
    defaultValue: defaultMult,
    empiricalValue: empirical,
    suggestedValue: empirical,
    direction,
  };
}

// Estimate empirical Layer C competitive-window hints (`youthBoost` / `veteranDiscount`)
// from tagged comparisons grouped by competitive window. Never mutates Fair Value.
export function estimateWindowAdjustHints(events = [], profileIndex, options = {}) {
  const baseWeights = options.baseWeights || DEFAULT_VALUATION_WEIGHTS;
  const windowDefaults = baseWeights.windowAdjust || DEFAULT_VALUATION_WEIGHTS.windowAdjust;
  const byWindow = new Map();

  for (const e of events || []) {
    if (!e || !e.winner || !e.loser) continue;
    const ctx = normalizeRankerContext(e.context);
    const win = COMPETITIVE_WINDOWS.includes(ctx.window) ? ctx.window : 'neutral';
    const wp = profileIndex.lookup(e.winner, e.winnerFeatures);
    const lp = profileIndex.lookup(e.loser, e.loserFeatures);
    if (!wp || !lp) continue;

    // Layer B base Fair Value computed strictly from Layer A/B (zero window mutation!).
    const fairOf = (prof, playerRef) => {
      if (!prof.hasPillars) return 50;
      const assess = computePlayerAssessment({
        player: playerRef.name || prof.name,
        base: prof.pillars,
        format: ctx.format === 'generic' ? 'redraft' : ctx.format,
        weights: baseWeights,
      });
      return computeLeagueExternalValue({ assessment: assess }).fairValue;
    };

    const wFair = fairOf(wp, e.winner);
    const lFair = fairOf(lp, e.loser);

    if (!byWindow.has(win)) byWindow.set(win, { youthPairs: [], veteranPairs: [], totalEvents: 0 });
    const bucket = byWindow.get(win);
    bucket.totalEvents += 1;

    if (wp.tags.youngUpside !== lp.tags.youngUpside) {
      bucket.youthPairs.push({
        taggedWon: wp.tags.youngUpside,
        taggedFair: wp.tags.youngUpside ? wFair : lFair,
        otherFair: wp.tags.youngUpside ? lFair : wFair,
      });
    }
    if (wp.tags.veteran !== lp.tags.veteran) {
      bucket.veteranPairs.push({
        taggedWon: wp.tags.veteran,
        taggedFair: wp.tags.veteran ? wFair : lFair,
        otherFair: wp.tags.veteran ? lFair : wFair,
      });
    }
  }

  const hints = {};
  for (const [win, bucket] of byWindow.entries()) {
    const def = windowDefaults[win] || windowDefaults.neutral;
    const youthBoost = fitTagMultiplier(bucket.youthPairs, def.youthBoost);
    const veteranDiscount = fitTagMultiplier(bucket.veteranPairs, def.veteranDiscount);
    hints[win] = {
      competitiveWindow: win,
      totalWindowEvents: bucket.totalEvents,
      youthBoost,
      veteranDiscount,
      mutatesFairValue: false,
      autoApply: false,
      note: 'Advisory Layer C Team Utility hint only. Never mutates Layer B fairValue or overwrites manual overrides.',
    };
  }
  return hints;
}

function buildDisagreementExplanation(item) {
  const { winner, loser, defaultMargin, diff, context, winnerTags, loserTags } = item;
  const pillars = [
    { key: 'Volume', val: diff.volume },
    { key: 'Efficiency', val: diff.efficiency },
    { key: 'Profile', val: diff.profile },
  ];
  const favoringUser = pillars.filter((p) => p.val > 0).sort((a, b) => b.val - a.val);
  const favoringDefault = pillars.filter((p) => p.val < 0).sort((a, b) => a.val - b.val);

  const fmtSigned = (v) => `${v >= 0 ? '+' : ''}${round(v, 1)}`;
  const parts = [
    `Chose ${winner.name} over ${loser.name} even though default V/E/P favored ${loser.name} by ${round(Math.abs(defaultMargin), 2)} pts (ΔV ${fmtSigned(diff.volume)}, ΔE ${fmtSigned(diff.efficiency)}, ΔP ${fmtSigned(diff.profile)}).`,
  ];

  if (favoringUser.length && favoringDefault.length) {
    parts.push(
      `Choice prioritized ${favoringUser[0].key} (${fmtSigned(favoringUser[0].val)}) over default model's ${favoringDefault[0].key} edge (${fmtSigned(favoringDefault[0].val)}).`
    );
  } else if (!favoringUser.length) {
    parts.push(
      `All three base pillars favored ${loser.name}, indicating an unmodeled factor, market intuition, or Layer C context preference.`
    );
  }

  if (context.window === 'rebuilding' && winnerTags?.youngUpside && loserTags?.veteran) {
    parts.push('Rebuilding window + youngUpside vs. veteran tags suggest a Layer C Team Utility preference rather than base Fair Value.');
  } else if ((context.window === 'competing' || context.window === 'all_in') && winnerTags?.veteran && loserTags?.youngUpside) {
    parts.push(`${context.window} window + veteran vs. youngUpside tags suggest a Layer C win-now utility preference.`);
  }

  return parts.join(' ');
}

function collectMatchedPairs(events, profileIndex) {
  const matched = [];
  let unmatchedCount = 0;

  for (const e of events) {
    if (!e || !e.winner || !e.loser) continue;
    if (String(e.winner.id || e.winner.name) === String(e.loser.id || e.loser.name)) continue;
    const wp = profileIndex.lookup(e.winner, e.winnerFeatures);
    const lp = profileIndex.lookup(e.loser, e.loserFeatures);
    if (!wp || !lp || !wp.hasPillars || !lp.hasPillars) {
      unmatchedCount += 1;
      continue;
    }
    const context = normalizeRankerContext(e.context);
    matched.push({
      eventId: e.id || null,
      createdAt: e.createdAt || null,
      winner: { id: wp.id || String(e.winner.id || ''), name: e.winner.name || wp.name, pos: wp.pos, team: wp.team },
      loser: { id: lp.id || String(e.loser.id || ''), name: e.loser.name || lp.name, pos: lp.pos, team: lp.team },
      winnerPillars: wp.pillars,
      loserPillars: lp.pillars,
      winnerTags: wp.tags,
      loserTags: lp.tags,
      context,
      diff: {
        volume: wp.pillars.volume - lp.pillars.volume,
        efficiency: wp.pillars.efficiency - lp.pillars.efficiency,
        profile: wp.pillars.profile - lp.pillars.profile,
      },
    });
  }

  return { matched, unmatchedCount };
}

function findBiggestDisagreements(matchedPairs, defaultWeights, suggestedWeights, maxDisagreements = 10) {
  const scoreWith = (pillars, wt) =>
    round(pillars.volume * wt.volume + pillars.efficiency * wt.efficiency + pillars.profile * wt.profile, 2);

  const items = [];
  for (const pair of matchedPairs) {
    const defaultWinnerScore = scoreWith(pair.winnerPillars, defaultWeights);
    const defaultLoserScore = scoreWith(pair.loserPillars, defaultWeights);
    const defaultMargin = round(defaultWinnerScore - defaultLoserScore, 2);
    if (defaultMargin >= 0) continue;

    const calibratedWinnerScore = scoreWith(pair.winnerPillars, suggestedWeights);
    const calibratedLoserScore = scoreWith(pair.loserPillars, suggestedWeights);
    const calibratedMargin = round(calibratedWinnerScore - calibratedLoserScore, 2);

    const pillarEntries = [
      ['volume', pair.diff.volume],
      ['efficiency', pair.diff.efficiency],
      ['profile', pair.diff.profile],
    ];
    const bestUser = pillarEntries.slice().sort((a, b) => b[1] - a[1])[0];
    const bestDefault = pillarEntries.slice().sort((a, b) => a[1] - b[1])[0];

    items.push({
      eventId: pair.eventId,
      createdAt: pair.createdAt,
      winner: pair.winner,
      loser: pair.loser,
      context: pair.context,
      defaultWinnerScore,
      defaultLoserScore,
      defaultMargin,
      disagreementMagnitude: round(Math.abs(defaultMargin), 2),
      calibratedWinnerScore,
      calibratedLoserScore,
      calibratedMargin,
      resolvedByCalibration: calibratedMargin > 0,
      pillarDiffs: {
        volume: round(pair.diff.volume, 2),
        efficiency: round(pair.diff.efficiency, 2),
        profile: round(pair.diff.profile, 2),
      },
      dominantUserPillar: bestUser[1] > 0 ? bestUser[0] : null,
      dominantDefaultPillar: bestDefault[1] < 0 ? bestDefault[0] : null,
      explanation: buildDisagreementExplanation({ ...pair, defaultMargin }),
    });
  }

  items.sort((a, b) => b.disagreementMagnitude - a.disagreementMagnitude || (b.createdAt || 0) - (a.createdAt || 0));
  return items.slice(0, Math.max(0, Math.floor(num(maxDisagreements, 10))));
}

// Main entry point: calibrate Valuation Engine weights, player ratings,
// disagreements, and per-context Layer C window hints from Ranker events.
export function calibrateValuationFromRanker({
  events = [],
  playerProfiles = {},
  filters = {},
  sport = 'nfl',
  baseWeights = DEFAULT_VALUATION_WEIGHTS,
  maxDisagreements = 10,
} = {}) {
  const allValidEvents = (Array.isArray(events) ? events : []).filter(
    (e) => e && e.winner && e.loser && String(e.winner.id || e.winner.name) !== String(e.loser.id || e.loser.name)
  );
  const filteredEvents = filterRankerEvents(allValidEvents, filters);
  const profileIndex = buildPlayerProfileIndex(playerProfiles);

  const valuationContext = mapRankerContextToValuation({
    format: filters.format && filters.format !== 'all' ? filters.format : undefined,
    window: filters.window && filters.window !== 'all' ? filters.window : filters.teamWindow,
    decision: filters.decision && filters.decision !== 'all' ? filters.decision : undefined,
    timeframe: filters.timeframe && filters.timeframe !== 'all' ? filters.timeframe : undefined,
    superflex: filters.superflex,
    tePremium: filters.tePremium,
  });

  const { matched, unmatchedCount } = collectMatchedPairs(filteredEvents, profileIndex);
  const fit = fitRegularizedVepWeights(matched, { baseWeights });

  const defaultFullWeights = {
    ...DEFAULT_VALUATION_WEIGHTS,
    ...baseWeights,
    volume: fit.priorWeights.volume,
    efficiency: fit.priorWeights.efficiency,
    profile: fit.priorWeights.profile,
  };
  const calibratedFullWeights = {
    ...defaultFullWeights,
    volume: fit.suggestedWeights.volume,
    efficiency: fit.suggestedWeights.efficiency,
    profile: fit.suggestedWeights.profile,
  };

  const playerRatings = computeBradleyTerryRatings(filteredEvents, {
    profileIndex,
    defaultWeights: defaultFullWeights,
    suggestedWeights: calibratedFullWeights,
    valuationFormat: valuationContext.layerA.format,
  });

  const biggestDisagreements = findBiggestDisagreements(
    matched,
    fit.priorWeights,
    fit.suggestedWeights,
    maxDisagreements
  );

  const windowAdjustHints = estimateWindowAdjustHints(filteredEvents, profileIndex, {
    baseWeights: defaultFullWeights,
  });

  // Per-context slicing (e.g. `dynasty:rebuilding` vs `redraft:competing`).
  const sliceGroups = new Map();
  for (const e of filteredEvents) {
    const mapped = mapRankerContextToValuation(e.context);
    if (!sliceGroups.has(mapped.sliceKey)) {
      sliceGroups.set(mapped.sliceKey, { mapped, events: [] });
    }
    sliceGroups.get(mapped.sliceKey).events.push(e);
  }

  const contextSlices = {};
  for (const [sliceKey, group] of sliceGroups.entries()) {
    const sliceMatched = collectMatchedPairs(group.events, profileIndex);
    const sliceFit = fitRegularizedVepWeights(sliceMatched.matched, { baseWeights });
    const sliceWindowHints = estimateWindowAdjustHints(group.events, profileIndex, {
      baseWeights: defaultFullWeights,
    });
    const winKey = group.mapped.layerC.competitiveWindow;
    contextSlices[sliceKey] = {
      sliceKey,
      format: group.mapped.normalized.format,
      window: winKey,
      valuationContext: group.mapped,
      totalComparisons: group.events.length,
      pairCount: sliceFit.pairCount,
      unmatchedComparisons: sliceMatched.unmatchedCount,
      confidence: sliceFit.confidence,
      suggestedWeights: sliceFit.suggestedWeights,
      agreementBefore: sliceFit.agreementBefore,
      agreementAfter: sliceFit.agreementAfter,
      agreementDelta: sliceFit.agreementDelta,
      windowAdjustHint: sliceWindowHints[winKey] || null,
    };
  }

  return {
    sport,
    filters: {
      format: filters.format || null,
      window: filters.window || filters.teamWindow || null,
      decision: filters.decision || null,
      timeframe: filters.timeframe || null,
      superflex: filters.superflex ?? null,
      tePremium: filters.tePremium ?? null,
    },
    valuationContext,
    totalComparisons: filteredEvents.length,
    totalStoredComparisons: allValidEvents.length,
    pairCount: fit.pairCount,
    unmatchedComparisons: unmatchedCount,
    confidence: fit.confidence,
    priorWeights: fit.priorWeights,
    suggestedWeights: fit.suggestedWeights,
    rawFitWeights: fit.rawFitWeights,
    shrinkageToPrior: fit.shrinkageToPrior,
    agreementBefore: fit.agreementBefore,
    agreementAfter: fit.agreementAfter,
    agreementBeforePct: fit.agreementBeforePct,
    agreementAfterPct: fit.agreementAfterPct,
    agreementDelta: fit.agreementDelta,
    logLossBefore: fit.logLossBefore,
    logLossAfter: fit.logLossAfter,
    playerRatings,
    biggestDisagreements,
    windowAdjustHints,
    contextSlices,
    advisoryOnly: true,
    mutatesDefaultWeights: false,
  };
}
