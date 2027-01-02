// Per-league in-season coverage ledger and Yahoo league-settings change detector.
// Pure module (zero I/O): worker.js handles Yahoo fetches and KV persistence.
// Implements the canonical 5-state coverage contract from
// docs/IN_SEASON_OPERATIONS_ROADMAP.md: never equates a failed, stale, or
// unsupported read with VERIFIED_SAFE.

export const COVERAGE_STATUS = {
  VERIFIED_SAFE: 'VERIFIED_SAFE',
  ACTION_REQUIRED: 'ACTION_REQUIRED',
  PARTIAL: 'PARTIAL',
  UNVERIFIED: 'UNVERIFIED',
  ERROR: 'ERROR',
};

// Confirmed P1 narrow-pilot leagues (2026-12-26): 1 NBA, 1 NHL, 1 NFL (all Yahoo).
export const PILOT_LEAGUES = [
  'yahoo-exhibit-10',
  'yahoo-prize-cat-3175',
  'fantastic-auction',
];

export const DEFAULT_MAX_AGE_MS = 60 * 60 * 1000;
export const DEFAULT_SETTINGS_REFRESH_MS = 24 * 60 * 60 * 1000;

export const coverageKey = (lg) => `coverage:${lg}`;
export const settingsSnapshotKey = (lg) => `leagueSettingsSnapshot:${lg}`;

const IL_SLOT_RE = /^(IR|IL|LTIR)\+?$/i;
const IL_SETTING_KEY_RE = /(^|_)(il|ir|injured|injury|inj|il_plus|ir_plus|reserve|out_elig)(_|$)/i;

// Parse user-entered manual IL/IR statuses (e.g. "INJ, OFS, O" or "INJ/O").
export function parseIlStatusList(raw) {
  return [...new Set(
    String(raw || '')
      .toUpperCase()
      .split(/[\s,;/|]+/)
      .map((s) => s.trim())
      .filter(Boolean)
  )];
}

// Indirect detector for silent midseason commissioner IL-rule edits: Yahoo omits
// flexible NBA IL statuses from /settings, but still returns per-player
// `ir_eligible_positions` on live roster/available reads. When a manual rule
// has been recorded, flag any player whose live Yahoo IL/IR eligibility
// contradicts it (never fires when Yahoo omits IR flags altogether).
export function detectIlRuleDrift(snapshot, manualIlRaw) {
  const allowed = parseIlStatusList(manualIlRaw);
  if (!allowed.length || !snapshot) return [];
  const allowedSet = new Set(allowed);
  const rows = [
    ...(Array.isArray(snapshot.roster) ? snapshot.roster : []),
    ...(snapshot.freshness?.available?.current && Array.isArray(snapshot.available) ? snapshot.available : []),
  ];
  const sendsIrFlags = rows.some((p) => Array.isArray(p?.ir_eligible_positions) && p.ir_eligible_positions.length > 0);
  if (!sendsIrFlags) return [];

  const drifts = [];
  const seen = new Set();
  for (const p of rows) {
    const status = String(p?.injury_status || '').trim().toUpperCase();
    if (!status || !Array.isArray(p?.ir_eligible_positions)) continue;
    const key = String(p.player_key || p.name || '').toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);

    const yahooAllowsIr = p.ir_eligible_positions.some((pos) => IL_SLOT_RE.test(String(pos || '')));
    const manualAllowsIr = allowedSet.has(status);
    if (yahooAllowsIr && !manualAllowsIr) {
      drifts.push({
        kind: 'unexpected_il_eligible',
        player: p.name,
        status,
        yahooIrSlots: p.ir_eligible_positions,
      });
    } else if (!yahooAllowsIr && manualAllowsIr) {
      drifts.push({
        kind: 'unexpected_il_ineligible',
        player: p.name,
        status,
        yahooIrSlots: [],
      });
    }
  }
  return drifts.slice(0, 10);
}
const VOLATILE_SETTING_KEYS = new Set([
  'current_week',
  'current_date',
  'edit_key',
  'renew',
  'renewed',
  'felo_tier',
]);

function stableSortObject(obj) {
  if (!obj || typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) return obj.map(stableSortObject);
  return Object.fromEntries(
    Object.keys(obj)
      .sort()
      .map((k) => [k, stableSortObject(obj[k])])
  );
}

function normalizeScalar(value) {
  if (value == null) return null;
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return String(value).trim();
  }
  if (Array.isArray(value)) {
    const simple = value.every((x) => x == null || ['string', 'number', 'boolean'].includes(typeof x));
    if (simple) return value.map((x) => String(x ?? '').trim()).filter(Boolean).sort();
  }
  return null;
}

function collectKeyedNodes(node, targetKey, out = []) {
  if (!node || typeof node !== 'object') return out;
  if (Array.isArray(node)) {
    for (const item of node) collectKeyedNodes(item, targetKey, out);
    return out;
  }
  for (const [k, v] of Object.entries(node)) {
    if (k === targetKey && v != null) {
      if (Array.isArray(v)) {
        for (const item of v) {
          if (item && typeof item === 'object') out.push(item);
        }
      } else if (typeof v === 'object') {
        out.push(v);
      }
    } else if (v && typeof v === 'object') {
      collectKeyedNodes(v, targetKey, out);
    }
  }
  return out;
}

function flattenShallow(node) {
  if (!node || typeof node !== 'object') return {};
  if (Array.isArray(node)) {
    return Object.assign({}, ...node.filter((x) => x && typeof x === 'object' && !Array.isArray(x)));
  }
  return node;
}

// Extract a deterministic, diffable summary of Yahoo's league/{key}/settings
// payload, capturing roster slots, IL/IR slot rules, commissioner-configurable
// IL eligibility keys (new in 2026-27 NBA), scoring categories/modifiers,
// waivers/trade settings, and season dates.
export function extractYahooSettingsSummary(rawOrBundle) {
  let meta = {};
  let settings = {};
  if (rawOrBundle?.fantasy_content?.league) {
    const league = rawOrBundle.fantasy_content.league;
    meta = Array.isArray(league) ? flattenShallow(league[0]) : flattenShallow(league);
    settings = Array.isArray(league) ? flattenShallow(league[1]?.settings?.[0] || league[1]?.settings) : {};
  } else if (rawOrBundle && typeof rawOrBundle === 'object') {
    meta = flattenShallow(rawOrBundle.meta);
    settings = flattenShallow(rawOrBundle.settings || rawOrBundle);
  }

  // 1. Roster positions (including IL/IR slots and any extra per-slot fields).
  const rosterPositions = collectKeyedNodes(settings.roster_positions, 'roster_position')
    .map((node) => {
      const rp = flattenShallow(node);
      const pos = String(rp.position || '').trim();
      if (!pos) return null;
      const extra = {};
      for (const [k, v] of Object.entries(rp)) {
        if (['position', 'position_type', 'count', 'is_starting_position', 'abbreviation'].includes(k)) continue;
        const val = normalizeScalar(v);
        if (val != null) extra[k] = val;
      }
      const entry = {
        position: pos,
        positionType: String(rp.position_type || ''),
        count: Number(rp.count) || 0,
        isStarting: String(rp.is_starting_position ?? '') === '1',
      };
      if (Object.keys(extra).length) entry.extra = stableSortObject(extra);
      return entry;
    })
    .filter(Boolean)
    .sort((a, b) => a.position.localeCompare(b.position) || a.positionType.localeCompare(b.positionType));

  const ilSlots = rosterPositions.filter((rp) => IL_SLOT_RE.test(rp.position));

  // 2. Scalar rules + explicit IL/IR eligibility keys.
  const rules = {};
  const ilEligibility = {};
  for (const [k, v] of Object.entries(settings)) {
    if (VOLATILE_SETTING_KEYS.has(k)) continue;
    if (['roster_positions', 'stat_categories', 'stat_modifiers', 'divisions', 'pickem_enabled'].includes(k)) continue;
    const scalar = normalizeScalar(v);
    if (scalar != null) {
      rules[k] = scalar;
      if (IL_SETTING_KEY_RE.test(k)) ilEligibility[k] = scalar;
    } else if (v && typeof v === 'object' && IL_SETTING_KEY_RE.test(k)) {
      // Preserve nested IL eligibility structures verbatim (sorted) so flexible
      // NBA IL rules are never dropped regardless of Yahoo's nested shape.
      ilEligibility[k] = stableSortObject(v);
    }
  }
  for (const slot of ilSlots) {
    if (slot.extra && Object.keys(slot.extra).length) {
      ilEligibility[`slot:${slot.position}`] = slot.extra;
    }
  }

  // 3. Scoring categories and modifiers.
  const statCategories = collectKeyedNodes(settings.stat_categories, 'stat')
    .map((node) => {
      const st = flattenShallow(node);
      if (st.stat_id == null) return null;
      return {
        statId: String(st.stat_id),
        displayName: String(st.display_name || st.name || ''),
        enabled: String(st.enabled ?? '1') !== '0',
        displayOnly: String(st.is_only_display_stat ?? '0') === '1',
      };
    })
    .filter(Boolean)
    .sort((a, b) => Number(a.statId) - Number(b.statId) || a.statId.localeCompare(b.statId));

  const statModifiers = collectKeyedNodes(settings.stat_modifiers, 'stat')
    .map((node) => {
      const st = flattenShallow(node);
      if (st.stat_id == null) return null;
      return { statId: String(st.stat_id), value: String(st.value ?? '') };
    })
    .filter(Boolean)
    .sort((a, b) => Number(a.statId) - Number(b.statId) || a.statId.localeCompare(b.statId));

  const seasonDates = {
    startDate: String(meta.start_date || ''),
    endDate: String(meta.end_date || ''),
    startWeek: String(meta.start_week || ''),
    endWeek: String(meta.end_week || ''),
  };

  return stableSortObject({
    leagueKey: String(meta.league_key || ''),
    scoringType: String(meta.scoring_type || settings.scoring_type || ''),
    rosterPositions,
    ilSlots,
    ilEligibility,
    rules,
    statCategories,
    statModifiers,
    seasonDates,
  });
}

// Diff two normalized Yahoo settings summaries to catch any commissioner edit
// (flexible IL eligibility, roster slots, waiver/trade rules, scoring, dates).
// Returns [] when previous is null (initial baseline capture).
export function diffLeagueSettings(previous, next, detectedAt = Date.now()) {
  if (!previous || !next) return [];
  const changes = [];
  const pushIfChanged = (area, field, before, after) => {
    const a = JSON.stringify(before ?? null);
    const b = JSON.stringify(after ?? null);
    if (a !== b) changes.push({ area, field, before: before ?? null, after: after ?? null, detectedAt });
  };

  const diffMaps = (area, prevMap = {}, nextMap = {}) => {
    const keys = [...new Set([...Object.keys(prevMap || {}), ...Object.keys(nextMap || {})])].sort();
    for (const k of keys) pushIfChanged(area, k, prevMap?.[k], nextMap?.[k]);
  };

  if (previous.ilEligibility != null) {
    diffMaps('ilEligibility', previous.ilEligibility, next.ilEligibility);
  }
  if (previous.taxiRules != null) {
    diffMaps('taxiRules', previous.taxiRules, next.taxiRules);
  }
  diffMaps('rules', previous.rules, next.rules);
  diffMaps('seasonDates', previous.seasonDates, next.seasonDates);

  const indexBy = (arr, keyFn) =>
    Array.isArray(arr)
      ? Object.fromEntries(arr.map((item) => [keyFn(item), item]))
      : (arr && typeof arr === 'object' ? arr : {});
  diffMaps(
    'rosterPositions',
    indexBy(previous.rosterPositions, (r) => `${r.position}:${r.positionType || ''}`),
    indexBy(next.rosterPositions, (r) => `${r.position}:${r.positionType || ''}`)
  );
  diffMaps(
    'statCategories',
    indexBy(previous.statCategories, (s) => s.statId),
    indexBy(next.statCategories, (s) => s.statId)
  );
  diffMaps(
    'statModifiers',
    indexBy(previous.statModifiers, (s) => s.statId),
    indexBy(next.statModifiers, (s) => s.statId)
  );

  return changes;
}

export async function sha256Hex(value) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(value)));
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

// Hash a coverage entry excluding volatile poll timestamps so unchanged 4-hour
// refreshes skip KV writes cleanly (preserving the 1,000 writes/day budget).
export async function coverageContentHash(entry) {
  const { checkedAt, contentHash, lastTransactionScanAt, settings, transactions, ...rest } = entry || {};
  const stableSettings = settings ? { ...settings, checkedAt: undefined } : null;
  const stableTransactions = transactions ? { ...transactions, scannedAt: undefined } : null;
  return sha256Hex(stableSortObject({ ...rest, settings: stableSettings, transactions: stableTransactions }));
}

export function buildCoverageEntry({
  profile,
  snapshot = null,
  irState = null,
  settingsRecord = null,
  transactionScan = null,
  lineupAudit = null,
  lineupMode = null,
  previousEntry = null,
  now = Date.now(),
  failure = '',
  maxAgeMs = DEFAULT_MAX_AGE_MS,
}) {
  const leagueId = profile?.id || previousEntry?.leagueId || 'unknown';
  const leagueName = profile?.name || previousEntry?.leagueName || leagueId;
  const platform = profile?.platform
    || (profile?.yahooLeagueId || profile?.yahooLeagueKey
      ? 'yahoo'
      : (profile?.sleeperLeagueId ? 'sleeper' : (profile?.fantraxLeagueId ? 'fantrax' : 'unknown')));
  const sport = profile?.sport || 'nfl';
  const format = [profile?.scoringMode || profile?.scoringLabel || '', profile?.leagueType || ''].filter(Boolean).join(' / ') || 'standard';
  const pilot = PILOT_LEAGUES.includes(leagueId);

  const issues = [];
  const advisories = [];
  const uncertainty = [];

  const providerStatus = snapshot?.sourceStatus?.[platform] || snapshot?.sourceStatus?.yahoo || null;
  const rosterFresh = snapshot?.freshness?.roster || null;
  const availFresh = snapshot?.freshness?.available || null;
  const rosterSource = snapshot?.coverage?.roster || 'none';
  const availableSource = snapshot?.coverage?.available || 'none';
  const rosterSyncedAt = rosterFresh?.syncedAt || providerStatus?.syncedAt || null;
  const availableSyncedAt = availFresh?.syncedAt || null;

  // Settings & commissioner change tracking.
  const unackedSettingsChanges = Array.isArray(settingsRecord?.unacknowledgedChanges)
    ? settingsRecord.unacknowledgedChanges
    : [];
  for (const ch of unackedSettingsChanges) {
    issues.push({
      code: 'commissioner_settings_changed',
      severity: 'action',
      message: `League setting changed (${ch.area}.${ch.field}): ${JSON.stringify(ch.before)} -> ${JSON.stringify(ch.after)}`,
      detail: ch,
    });
  }

  // Evaluate read health strictly fail-closed.
  let readState = 'ok';
  let readReason = '';

  const platformLabel = platform === 'sleeper' ? 'Sleeper' : (platform === 'fantrax' ? 'Fantrax' : 'Yahoo');

  if (failure) {
    readState = 'error';
    readReason = failure;
  } else if (platform !== 'yahoo' && platform !== 'sleeper' && platform !== 'fantrax') {
    readState = 'unverified';
    readReason = `Live in-season coverage reads are not built for ${platform} yet.`;
  } else if (!snapshot) {
    readState = 'unverified';
    readReason = 'No league snapshot has been synced yet.';
  } else if (providerStatus && !providerStatus.ok) {
    readState = 'error';
    readReason = providerStatus.error || `${platformLabel} read failed.`;
  } else if (!rosterFresh?.current || rosterSource !== platform) {
    readState = 'unverified';
    readReason = rosterSource === 'saved' || rosterSource === 'fantasypros'
      ? `Roster came from ${rosterSource} fallback, not a live ${platformLabel} read.`
      : `${platformLabel} did not return a current roster.`;
  } else if (!rosterSyncedAt || now - rosterSyncedAt > maxAgeMs) {
    readState = 'unverified';
    readReason = `Last live ${platformLabel} roster read is older than the freshness window.`;
  } else if (!Array.isArray(snapshot.roster) || !snapshot.roster.some((p) => p.roster_slot)) {
    readState = 'unverified';
    readReason = `${platformLabel} roster response did not include lineup slots (roster_slot).`;
  }

  // IR check context: Yahoo allows lineup edits while an ineligible player sits
  // in IR (advisory only), whereas Sleeper blocks lineup changes & adds until
  // resolved (escalated to ACTION_REQUIRED per Story 4).
  if (irState) {
    const openList = Object.values(irState.open || {});
    if (openList.length) {
      if (platform === 'sleeper') {
        issues.push({
          code: 'sleeper_stuck_ir_blocks_lineup',
          severity: 'action',
          message: `${openList.length} ineligible player(s) in Sleeper IR (${openList.map((p) => `${p.name}${p.status ? ` (${p.status})` : ' (healthy)'}`).join(', ')}) — Sleeper blocks lineup changes and adds until resolved.`,
          detail: {
            code: 'sleeper_stuck_ir_blocks_lineup',
            players: openList.map((p) => ({ name: p.name, slot: p.slot, status: p.status })),
          },
        });
      } else {
        advisories.push({
          code: 'stuck_ir_context',
          message: `${openList.length} player(s) in IR/IL slots may no longer qualify (${openList.map((p) => p.name).join(', ')}). Leaving them is legal on Yahoo until making an add.`,
          players: openList.map((p) => ({ name: p.name, slot: p.slot, status: p.status, uncertain: p.uncertain || '' })),
        });
      }
    }
    if (irState.result === 'unverified') {
      uncertainty.push('Yahoo did not return IR slot eligibility flags for one or more players in IR/IL slots.');
    }
  }

  // Lineup audit results (when P1 Step 3 supplies them).
  const lineupHorizonChecked = lineupAudit
    ? {
        days: Number(lineupAudit.days) || 0,
        dates: Array.isArray(lineupAudit.dates) ? lineupAudit.dates : [],
        complete: !!lineupAudit.complete,
      }
    : { days: 0, dates: [], complete: false };

  if (lineupAudit?.issues?.length) {
    for (const item of lineupAudit.issues) {
      issues.push({ code: item.code || 'lineup_issue', severity: 'action', message: item.message, detail: item });
    }
  }
  if (lineupAudit?.advisories?.length) {
    for (const item of lineupAudit.advisories) {
      advisories.push({ code: item.code || 'lineup_advisory', message: item.message, detail: item });
    }
  }
  if (lineupAudit?.uncertainty?.length) {
    for (const u of lineupAudit.uncertainty) {
      if (u && !uncertainty.includes(u)) uncertainty.push(u);
    }
  }
  if (!lineupHorizonChecked.days || !lineupHorizonChecked.complete) {
    const fallbackNote = lineupHorizonChecked.days
      ? `Lineup audit checked ${lineupHorizonChecked.days} day(s) with incomplete schedule or roster data.`
      : 'Multi-day lineup audit has not run for this league yet.';
    if (!uncertainty.includes(fallbackNote)) uncertainty.push(fallbackNote);
  }

  // Transaction scan status (P1 Step 2).
  const lastTransactionScanAt = transactionScan?.scannedAt || null;
  if (!lastTransactionScanAt) {
    uncertainty.push('Transaction diff scan has not run for this league yet.');
  }
  const commishActions = Array.isArray(transactionScan?.recentCommishActions)
    ? transactionScan.recentCommishActions
    : [];
  if (commishActions.length) {
    advisories.push({
      code: 'commish_transactions_seen',
      message: `${commishActions.length} recent commissioner transaction(s) recorded in league history.`,
      count: commishActions.length,
    });
  }

  // Settings baseline / flexible IL verification.
  const hasIrSlots = (profile?.irSlots || 0) > 0 || (settingsRecord?.summary?.ilSlots?.length || 0) > 0;
  const manualIlStatuses = String(settingsRecord?.manualIlEligibleStatuses || '').trim();
  const manualIlNote = String(settingsRecord?.manualIlNote || '').trim();
  const hasYahooIlRules = Object.keys(settingsRecord?.summary?.ilEligibility || {}).length > 0;
  if (platform === 'yahoo' && !settingsRecord?.summary) {
    uncertainty.push(
      hasIrSlots
        ? 'Yahoo league settings not yet snapshotted (per-league IL/IR eligibility and commissioner setting baseline unverified).'
        : 'Yahoo league settings baseline not yet snapshotted for commissioner change detection.'
    );
  } else if (platform === 'yahoo' && hasIrSlots && sport === 'nba' && !hasYahooIlRules && !manualIlStatuses) {
    uncertainty.push('Yahoo league settings did not expose an explicit flexible-IL status list; record it manually on Safety & Coverage or rely on per-player Yahoo IR eligibility flags.');
  }
  if (manualIlStatuses && readState === 'ok') {
    const drifts = detectIlRuleDrift(snapshot, manualIlStatuses);
    if (drifts.length) {
      const sample = drifts
        .slice(0, 3)
        .map((d) =>
          d.kind === 'unexpected_il_eligible'
            ? `${d.player} (${d.status}) is IL-eligible on Yahoo`
            : `${d.player} (${d.status}) is NOT IL-eligible on Yahoo`
        )
        .join('; ');
      advisories.push({
        code: 'il_rule_drift_detected',
        message: `Possible silent IL-rule change vs. manual rule [${manualIlStatuses}]: ${sample}${drifts.length > 3 ? ` (+${drifts.length - 3} more)` : ''}. Double-check Yahoo league settings.`,
        drifts,
      });
    }
  }

  if (snapshot?.poolPotentiallyTruncated) {
    uncertainty.push('Available-player pool hit the Yahoo query limit and may be truncated.');
  }
  if (readState === 'ok' && platform === 'yahoo' && (!availFresh?.current || availableSource !== 'yahoo')) {
    uncertainty.push('Available-player pool was not freshly read from Yahoo.');
  } else if (readState === 'ok' && platform === 'sleeper' && (!availFresh?.current || availableSource !== 'sleeper_trending')) {
    uncertainty.push('Free-agent pool not scanned for Sleeper (roster, lineups, and transactions verified).');
  } else if (readState === 'ok' && platform === 'fantrax') {
    uncertainty.push('Fantrax free-agent pool and transaction diff are not yet scanned (weekly roster and lineup lock audit verified).');
  }

  // Determine canonical 5-state status (strictly fail-closed).
  let status;
  if (readState === 'error') {
    status = COVERAGE_STATUS.ERROR;
    issues.unshift({ code: 'sync_error', severity: 'error', message: readReason });
  } else if (readState === 'unverified') {
    status = COVERAGE_STATUS.UNVERIFIED;
    uncertainty.unshift(readReason);
  } else if (issues.length > 0) {
    status = COVERAGE_STATUS.ACTION_REQUIRED;
  } else if (uncertainty.length > 0) {
    status = COVERAGE_STATUS.PARTIAL;
  } else {
    status = COVERAGE_STATUS.VERIFIED_SAFE;
  }

  const lastSuccessfulReadAt = readState === 'ok'
    ? rosterSyncedAt
    : (previousEntry?.lastSuccessfulReadAt || irState?.lastGoodReadAt || null);

  return {
    leagueId,
    leagueName,
    platform,
    sport,
    format,
    pilot,
    status,
    source: platform,
    lastSuccessfulReadAt,
    lastTransactionScanAt,
    lineupHorizonChecked,
    locks: (() => {
      const lineupPeriod = profile?.lineupPeriod || (sport === 'nfl' ? 'weekly' : 'daily');
      const explicit = String(profile?.lineupLock || lineupAudit?.nextLockLabel || '').trim();
      const nextLockLabel = explicit || (
        sport === 'nfl'
          ? 'Weekly — player lock at kickoff (Thu / Sun 10:00 AM PT)'
          : (lineupPeriod === 'weekly'
              ? 'Weekly — locks before first game of scoring period (PT)'
              : 'Daily — locks before each game tip/puck drop (PT)')
      );
      return {
        lineupPeriod,
        nextLockAt: lineupAudit?.nextLockAt || null,
        nextLockLabel,
      };
    })(),
    lineupMode: lineupMode
      ? {
          efficiencyMode: Boolean(lineupMode.efficiencyMode),
          ignoreIdleSwaps: Boolean(lineupMode.ignoreIdleSwaps),
          intentionalBench: Array.isArray(lineupMode.intentionalBench) ? lineupMode.intentionalBench : [],
          note: String(lineupMode.note || ''),
          updatedAt: lineupMode.updatedAt || null,
        }
      : null,
    irStatus: irState
      ? {
          result: irState.result,
          openCount: Object.keys(irState.open || {}).length,
          unverifiedCount: (irState.unverified || []).length,
          checkedAt: irState.checkedAt || null,
        }
      : null,
    settings: settingsRecord?.summary || manualIlStatuses
      ? {
          checkedAt: settingsRecord?.checkedAt || null,
          hash: settingsRecord?.hash || null,
          ilSlots: settingsRecord?.summary?.ilSlots || [],
          ilEligibility: settingsRecord?.summary?.ilEligibility || {},
          ...(settingsRecord?.summary?.taxiRules && Object.keys(settingsRecord.summary.taxiRules).length
            ? { taxiRules: settingsRecord.summary.taxiRules }
            : {}),
          manualIlEligibleStatuses: manualIlStatuses || null,
          manualIlNote: manualIlNote || null,
          manualIlUpdatedAt: settingsRecord?.manualIlUpdatedAt || null,
          rules: settingsRecord?.summary?.rules || {},
          unacknowledgedChangeCount: unackedSettingsChanges.length,
          recentChanges: (settingsRecord?.changeHistory || []).slice(0, 10),
        }
      : null,
    transactions: transactionScan
      ? {
          scannedAt: transactionScan.scannedAt || null,
          lastTransactionKey: transactionScan.lastTransactionKey || null,
          lastMyRosterChangeAt: transactionScan.lastMyRosterChangeAt || null,
          recentMyMovesCount: (transactionScan.recentMyMoves || []).length,
          recentMyWaiverOutcomesCount: (transactionScan.recentWaiverOutcomes || []).filter((w) => w && w.mine).length,
          recentDropsCount: (transactionScan.recentDrops || []).length,
          recentWaiverOutcomesCount: (transactionScan.recentWaiverOutcomes || []).length,
          recentCommishActionsCount: commishActions.length,
        }
      : null,
    issues,
    advisories,
    uncertainty,
    ...(Array.isArray(lineupAudit?.gamesByStarter) && lineupAudit.gamesByStarter.length
      ? { weeklyGames: lineupAudit.gamesByStarter }
      : {}),
    ...(lineupAudit?.weeklySchedule?.players?.length
      ? { weeklySchedule: lineupAudit.weeklySchedule }
      : {}),
    ...(() => {
      const taxiRows = (Array.isArray(snapshot?.roster) ? snapshot.roster : [])
        .filter((p) => String(p?.roster_slot || '').trim().toUpperCase() === 'TAXI')
        .map((p) => ({
          playerKey: String(p.player_key || p.name),
          name: p.name,
          pos: p.pos || '',
          team: p.team || '',
          status: String(p.injury_status || p.status || '').trim() || null,
          ...(p.years_exp != null ? { yearsExp: Number(p.years_exp) } : {}),
        }));
      const taxiSlots = Number(
        settingsRecord?.summary?.taxiRules?.taxi_slots ?? settingsRecord?.summary?.rules?.taxi_slots ?? 0
      ) || 0;
      if (!taxiRows.length && taxiSlots <= 0) return {};
      return {
        taxiSquad: taxiRows,
        taxiSlots,
      };
    })(),
    evidence: {
      rosterSource,
      availableSource,
      rosterSyncedAt,
      availableSyncedAt,
      poolPotentiallyTruncated: !!snapshot?.poolPotentiallyTruncated,
      failure: failure || '',
    },
    checkedAt: now,
  };
}

export function summarizeCoverage(entries = []) {
  const counts = {
    VERIFIED_SAFE: 0,
    ACTION_REQUIRED: 0,
    PARTIAL: 0,
    UNVERIFIED: 0,
    ERROR: 0,
  };
  for (const entry of entries) {
    if (entry && Object.hasOwn(counts, entry.status)) counts[entry.status] += 1;
  }
  const sorted = entries
    .slice()
    .sort((a, b) => Number(!!b.pilot) - Number(!!a.pilot) || String(a.leagueName || a.leagueId).localeCompare(String(b.leagueName || b.leagueId)));
  return {
    generatedAt: Date.now(),
    total: sorted.length,
    pilotCount: sorted.filter((e) => e.pilot).length,
    counts,
    actionRequiredLeagues: sorted.filter((e) => e.status === COVERAGE_STATUS.ACTION_REQUIRED).map((e) => e.leagueId),
    errorLeagues: sorted.filter((e) => e.status === COVERAGE_STATUS.ERROR).map((e) => e.leagueId),
    leagues: sorted,
  };
}
