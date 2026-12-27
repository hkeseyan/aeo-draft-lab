// Versioned player opinions and catalyst-based reassessment triggers (P3).
// Pure module (zero I/O): stores player assessments separately from
// league-specific urgency and market value. Strong dislikes and exclusions are
// reviewable hypotheses, never immutable filters — material catalysts always
// surface exceptions for human confirmation.

export const opinionsKey = (sport) => `playerOpinions:${sport}`;

export const OPINION_SCOPES = ['redraft', 'dynasty', 'keeper'];
export const TEAM_CONTEXTS = ['general', 'contender', 'rebuilding'];
export const OPINION_STANCES = ['like', 'neutral', 'dislike', 'exclude', 'target', 'avoid'];
export const CONFIDENCE_LEVELS = ['low', 'medium', 'high'];

export const CATALYST_TYPES = [
  'injury',
  'depth_chart',
  'usage_trend',
  'role_change',
  'contract',
  'market_move',
  'rank_divergence',
];

const DEFAULT_RANK_DELTA_THRESHOLD = 15;
const MAX_HISTORY_PER_PLAYER = 20;

export function normPlayerKey(name) {
  return String(name || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+(jr|sr|ii|iii|iv)\.?$/, '')
    .replace(/[.'’`-]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

// Upsert a versioned player opinion. Updates append the prior version to
// `history` rather than overwriting it silently.
export function upsertOpinion(existingDoc, input, now = Date.now()) {
  const player = String(input?.player || '').trim();
  if (!player) throw new Error('player name is required.');
  const reasoning = String(input?.reasoning || '').trim();
  if (!reasoning) throw new Error('reasoning is required.');

  const stance = String(input?.stance || 'neutral').trim().toLowerCase();
  if (!OPINION_STANCES.includes(stance)) {
    throw new Error(`Invalid stance; expected one of: ${OPINION_STANCES.join(', ')}.`);
  }
  const confidence = String(input?.confidence || 'medium').trim().toLowerCase();
  if (!CONFIDENCE_LEVELS.includes(confidence)) {
    throw new Error(`Invalid confidence; expected one of: ${CONFIDENCE_LEVELS.join(', ')}.`);
  }
  const scope = String(input?.scope || 'redraft').trim().toLowerCase();
  if (!OPINION_SCOPES.includes(scope)) {
    throw new Error(`Invalid scope; expected one of: ${OPINION_SCOPES.join(', ')}.`);
  }
  const teamContext = String(input?.teamContext || 'general').trim().toLowerCase();
  if (!TEAM_CONTEXTS.includes(teamContext)) {
    throw new Error(`Invalid teamContext; expected one of: ${TEAM_CONTEXTS.join(', ')}.`);
  }

  const sport = existingDoc?.sport || String(input?.sport || 'nfl').trim().toLowerCase();
  const key = `${normPlayerKey(player)}::${scope}::${teamContext}`;
  const records = { ...(existingDoc?.records || {}) };
  const prev = records[key] || null;

  const entry = {
    key,
    player,
    sport,
    scope,
    teamContext,
    stance,
    confidence,
    reasoning,
    excluded: Boolean(input?.excluded || stance === 'exclude'),
    version: prev ? (prev.version || 1) + 1 : 1,
    updatedAt: now,
    createdAt: prev?.createdAt || now,
    source: String(input?.source || 'user').trim(),
    history: prev
      ? [
          {
            version: prev.version || 1,
            stance: prev.stance,
            confidence: prev.confidence,
            reasoning: prev.reasoning,
            excluded: prev.excluded,
            updatedAt: prev.updatedAt,
            source: prev.source,
          },
          ...(prev.history || []),
        ].slice(0, MAX_HISTORY_PER_PLAYER)
      : [],
  };

  records[key] = entry;
  return {
    doc: { sport, updatedAt: now, records },
    entry,
  };
}

// Detect catalyst-based reassessment triggers against stored player opinions.
// Never mutates opinions — returns reviewable exceptions even for excluded
// players so the user decides whether to revise or reaffirm their take.
export function detectOpinionTriggers(
  opinionsDoc,
  catalysts = [],
  { rankDeltaThreshold = DEFAULT_RANK_DELTA_THRESHOLD, now = Date.now() } = {}
) {
  const records = Object.values(opinionsDoc?.records || {});
  if (!records.length || !Array.isArray(catalysts) || !catalysts.length) {
    return { generatedAt: now, count: 0, triggers: [] };
  }

  const byPlayer = new Map();
  for (const r of records) {
    const pk = normPlayerKey(r.player);
    const list = byPlayer.get(pk) || [];
    list.push(r);
    byPlayer.set(pk, list);
  }

  const triggers = [];
  for (const raw of catalysts) {
    const player = String(raw?.player || '').trim();
    if (!player) continue;
    const matches = byPlayer.get(normPlayerKey(player));
    if (!matches || !matches.length) continue;

    const type = String(raw?.type || 'role_change').trim().toLowerCase();
    const summary = String(raw?.summary || '').trim();
    const rankDelta = Number.isFinite(Number(raw?.rankDelta)) ? Number(raw.rankDelta) : null;
    const internalVsConsensus = Number.isFinite(Number(raw?.internalVsConsensusDelta))
      ? Number(raw.internalVsConsensusDelta)
      : null;

    // Filter out tiny rank fluctuations below threshold unless it's another material catalyst.
    const isMaterialRankShift =
      (rankDelta != null && Math.abs(rankDelta) >= rankDeltaThreshold) ||
      (internalVsConsensus != null && Math.abs(internalVsConsensus) >= rankDeltaThreshold);
    if (type === 'rank_divergence' && !isMaterialRankShift) continue;

    for (const op of matches) {
      const scopeMatch = !raw?.scope || raw.scope === op.scope;
      if (!scopeMatch) continue;
      // Material catalysts must ALWAYS surface exceptions even for excluded/disliked players.
      triggers.push({
        player: op.player,
        opinionKey: op.key,
        scope: op.scope,
        teamContext: op.teamContext,
        currentStance: op.stance,
        currentConfidence: op.confidence,
        wasExcluded: Boolean(op.excluded),
        catalystType: type,
        whatChanged: summary || (rankDelta != null ? `Rank moved by ${rankDelta > 0 ? '+' : ''}${rankDelta}.` : `${type} catalyst reported.`),
        rankDelta,
        internalVsConsensusDelta: internalVsConsensus,
        source: String(raw?.source || 'unspecified').trim(),
        observedAt: raw?.observedAt || now,
        proposedAction: 'review_opinion',
        note: op.excluded
          ? 'Player is marked excluded — verify whether this catalyst invalidates the exclusion.'
          : 'Reassess stance/confidence based on new evidence; opinion will not auto-change.',
      });
    }
  }

  return {
    generatedAt: now,
    count: triggers.length,
    triggers,
  };
}
