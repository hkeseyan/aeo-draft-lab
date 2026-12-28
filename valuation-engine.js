// Four-layer Fantasy Valuation Engine (pure module, zero I/O).
// Implements the contract in docs/IN_SEASON_P0_CAPABILITY_AUDIT.md (Section 4)
// and the historical Google Drive specs:
//   Layer A: Player Assessment (base "My Value": Volume > Efficiency > Profile)
//   Layer B: League External Value (separate Fair Value vs. Market Value)
//   Layer C: Team Utility (team-specific "My Ranking" + competitiveWindow)
//   Layer D: Decision Score (situational action vs. acquisition cost)
//
// Default numeric weights below are starting placeholders for calibration —
// callers may pass custom `weights` at any layer without modifying code.

export const EVIDENCE_TIERS = ['confirmed', 'credible_report', 'speculative'];
export const FRESHNESS_TAGS = ['new_today', 'new_since_prior', 'carryover'];
export const COMPETITIVE_WINDOWS = ['rebuilding', 'retooling', 'neutral', 'competing', 'all_in'];

export const DEFAULT_VALUATION_WEIGHTS = {
  // Volume > Efficiency > Profile (user-calibrated ordering).
  volume: 0.5,
  efficiency: 0.3,
  profile: 0.2,
  confidenceMultiplier: { low: 0.35, medium: 0.7, high: 1.0 },
  // Dynasty window adjustments applied only to Layer C (Team Utility), never Fair Value.
  windowAdjust: {
    rebuilding: { youthBoost: 1.15, veteranDiscount: 0.85, injuredDiscountBuy: 1.1 },
    retooling: { youthBoost: 1.08, veteranDiscount: 0.94, injuredDiscountBuy: 1.05 },
    neutral: { youthBoost: 1.0, veteranDiscount: 1.0, injuredDiscountBuy: 1.0 },
    competing: { youthBoost: 0.95, veteranDiscount: 1.06, injuredDiscountBuy: 0.9 },
    all_in: { youthBoost: 0.88, veteranDiscount: 1.12, injuredDiscountBuy: 0.8 },
  },
};

function num(v, fallback = 0) {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

// Create a structured NewsEvent with the evidence/freshness standard and the
// hard validation gate for player-stat / usage conclusions.
export function createNewsEvent(input = {}, now = Date.now()) {
  const player = String(input.player || '').trim();
  if (!player) throw new Error('player is required.');
  const evidenceTier = String(input.evidenceTier || 'speculative').trim().toLowerCase();
  if (!EVIDENCE_TIERS.includes(evidenceTier)) {
    throw new Error(`Invalid evidenceTier; expected one of: ${EVIDENCE_TIERS.join(', ')}.`);
  }
  const freshness = String(input.freshness || 'new_today').trim().toLowerCase();
  if (!FRESHNESS_TAGS.includes(freshness)) {
    throw new Error(`Invalid freshness; expected one of: ${FRESHNESS_TAGS.join(', ')}.`);
  }
  const confidence = String(input.confidence || 'medium').trim().toLowerCase();
  if (!Object.hasOwn(DEFAULT_VALUATION_WEIGHTS.confidenceMultiplier, confidence)) {
    throw new Error('Invalid confidence; expected low, medium, or high.');
  }

  const claimsUsage = Boolean(input.claimsUsage);
  const verifiedUsageSource = String(input.verifiedUsageSource || '').trim();
  // Hard validation gate: never shift V/E/P from speculative items or from
  // unverified individual usage/stat claims lacking a primary box-score source.
  const usageGateFailed = claimsUsage && !verifiedUsageSource;
  const watchOnly = evidenceTier === 'speculative' || usageGateFailed;

  const rawDeltas = input.deltas || {};
  const deltas = {
    volume: watchOnly ? 0 : num(rawDeltas.volume),
    efficiency: watchOnly ? 0 : num(rawDeltas.efficiency),
    profile: watchOnly ? 0 : num(rawDeltas.profile),
    market: num(rawDeltas.market),
  };

  return {
    eventId: String(input.eventId || `evt_${now}_${Math.random().toString(36).slice(2, 8)}`),
    player,
    team: String(input.team || '').trim().toUpperCase(),
    pos: String(input.pos || '').trim().toUpperCase(),
    summary: String(input.summary || '').trim(),
    userTake: String(input.userTake || '').trim(),
    evidenceTier,
    freshness,
    confidence,
    source: String(input.source || 'unspecified').trim(),
    claimsUsage,
    verifiedUsageSource,
    watchOnly,
    usageGateReason: usageGateFailed
      ? 'Individual usage/stat claim lacks a primary box-score or official transaction source; held as watch-only.'
      : evidenceTier === 'speculative'
        ? 'Speculative item creates a watch flag / market note only; V/E/P unchanged.'
        : '',
    deltas,
    affectedFormats: Array.isArray(input.affectedFormats) ? input.affectedFormats : null,
    observedAt: input.observedAt || now,
    expiresAt: input.expiresAt || null,
    supersedesEventId: input.supersedesEventId || null,
  };
}

// Layer A — Base "My Value" (shared football/basketball/hockey assessment,
// zero league scoring, zero roster need, zero ADP).
export function computePlayerAssessment({
  player,
  base = { volume: 50, efficiency: 50, profile: 50 },
  events = [],
  format = 'redraft',
  weights = DEFAULT_VALUATION_WEIGHTS,
  now = Date.now(),
}) {
  const supersededIds = new Set(
    (events || []).map((e) => e?.supersedesEventId).filter(Boolean)
  );
  const activeEvents = [];
  const ignoredEvents = [];
  let dv = 0, de = 0, dp = 0, dm = 0;

  for (const e of events || []) {
    if (!e || e.player?.toLowerCase() !== String(player || '').toLowerCase()) continue;
    if (supersededIds.has(e.eventId)) {
      ignoredEvents.push({ eventId: e.eventId, reason: 'superseded' });
      continue;
    }
    if (e.expiresAt && now > e.expiresAt) {
      ignoredEvents.push({ eventId: e.eventId, reason: 'expired' });
      continue;
    }
    if (Array.isArray(e.affectedFormats) && e.affectedFormats.length && !e.affectedFormats.includes(format)) {
      ignoredEvents.push({ eventId: e.eventId, reason: `format_scoped:${e.affectedFormats.join(',')}` });
      continue;
    }
    const mult = (weights.confidenceMultiplier || DEFAULT_VALUATION_WEIGHTS.confidenceMultiplier)[e.confidence] ?? 0.7;
    dv += num(e.deltas?.volume) * mult;
    de += num(e.deltas?.efficiency) * mult;
    dp += num(e.deltas?.profile) * mult;
    dm += num(e.deltas?.market) * mult;
    activeEvents.push({ eventId: e.eventId, summary: e.summary, evidenceTier: e.evidenceTier, freshness: e.freshness, watchOnly: Boolean(e.watchOnly), usageGateReason: e.usageGateReason || '' });
  }

  const volume = num(base.volume) + dv;
  const efficiency = num(base.efficiency) + de;
  const profile = num(base.profile) + dp;
  const score = Number((volume * weights.volume + efficiency * weights.efficiency + profile * weights.profile).toFixed(2));

  return {
    player,
    format,
    pillars: {
      volume: Number(volume.toFixed(2)),
      efficiency: Number(efficiency.toFixed(2)),
      profile: Number(profile.toFixed(2)),
    },
    score,
    marketDelta: Number(dm.toFixed(2)),
    activeEvents,
    ignoredEvents,
  };
}

// Layer B — League External Value: separate Fair Value ("My Ranking" adjusted
// for this league's format/scarcity) and Market Value (ADP/auction/sentiment).
// Market Value NEVER overwrites Fair Value; their gap measures leverage.
export function computeLeagueExternalValue({
  assessment,
  leagueId,
  formatMultiplier = 1,
  positionScarcityAdjust = 0,
  keeperValueAdjust = 0,
  marketBaseline = null,
}) {
  const fairValue = Number((num(assessment?.score) * num(formatMultiplier, 1) + num(positionScarcityAdjust) + num(keeperValueAdjust)).toFixed(2));
  const marketValue = Number(((marketBaseline == null ? fairValue : num(marketBaseline)) + num(assessment?.marketDelta)).toFixed(2));
  const gap = Number((fairValue - marketValue).toFixed(2));
  return {
    leagueId: leagueId || 'default',
    player: assessment?.player || '',
    fairValue,
    marketValue,
    gap,
    signal: gap > 3 ? 'buy_undervalued' : (gap < -3 ? 'sell_or_avoid_overpay' : 'fairly_priced'),
  };
}

// Layer C — Team Utility Value: team-specific "My Ranking" incorporating the
// user's exact roster needs and competitiveWindow override (never mutates Fair Value).
export function computeTeamUtility({
  externalValue,
  competitiveWindow = 'neutral',
  playerTags = {},
  positionalNeedAdjust = 0,
  fragilityAdjust = 0,
  weights = DEFAULT_VALUATION_WEIGHTS,
}) {
  const win = COMPETITIVE_WINDOWS.includes(competitiveWindow) ? competitiveWindow : 'neutral';
  const w = (weights.windowAdjust || DEFAULT_VALUATION_WEIGHTS.windowAdjust)[win];
  let windowMult = 1;
  if (playerTags.youngUpside) windowMult *= w.youthBoost;
  if (playerTags.veteran) windowMult *= w.veteranDiscount;
  if (playerTags.nearTermInjured && externalValue.gap > 0) windowMult *= w.injuredDiscountBuy;

  const teamUtility = Number((num(externalValue.fairValue) * windowMult + num(positionalNeedAdjust) + num(fragilityAdjust)).toFixed(2));
  return {
    leagueId: externalValue.leagueId,
    player: externalValue.player,
    competitiveWindow: win,
    fairValue: externalValue.fairValue,
    marketValue: externalValue.marketValue,
    teamUtility,
    windowMult: Number(windowMult.toFixed(3)),
    explanation: [
      `Fair value ${externalValue.fairValue} (market ${externalValue.marketValue}, gap ${externalValue.gap >= 0 ? '+' : ''}${externalValue.gap})`,
      `Window [${win}] multiplier ${windowMult.toFixed(3)}`,
      positionalNeedAdjust ? `Positional need ${positionalNeedAdjust >= 0 ? '+' : ''}${positionalNeedAdjust}` : '',
      fragilityAdjust ? `Fragility/depth ${fragilityAdjust >= 0 ? '+' : ''}${fragilityAdjust}` : '',
    ].filter(Boolean),
  };
}

// Layer D — Situational Decision Score (not a stored player value).
export function computeDecisionScore({
  utility,
  action = 'add',
  acquisitionCost = 0,
  dropPlayerUtility = 0,
}) {
  const netEdge = Number((num(utility?.teamUtility) - num(dropPlayerUtility) - num(acquisitionCost)).toFixed(2));
  return {
    leagueId: utility?.leagueId || 'default',
    player: utility?.player || '',
    action,
    teamUtility: utility?.teamUtility ?? 0,
    dropPlayerUtility: num(dropPlayerUtility),
    acquisitionCost: num(acquisitionCost),
    netEdge,
    recommendation: netEdge > 1 ? 'pursue' : (netEdge < -1 ? 'pass' : 'marginal_hold'),
    explanation: [
      ...(utility?.explanation || []),
      `Cost ${acquisitionCost}, outgoing utility ${dropPlayerUtility} -> net edge ${netEdge >= 0 ? '+' : ''}${netEdge}`,
    ],
  };
}
