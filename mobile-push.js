// Actionable-only APNs push notification engine for AEO Draft Lab iOS.
// Pure filtering/deduplication logic + zero-dependency Web Crypto ES256 HTTP/2
// APNs client. Strictly read-only toward fantasy platforms, fail-closed on
// quiet hours and deduplication, and zero-KV-write when unconfigured or idle.

import { sha256Hex } from './coverage-ledger.js';
import { actionUrgency } from './daily-briefing.js';

export const DEFAULT_BUNDLE_ID = 'com.hkeseyan.aeodraftlab';
export const MAX_DEVICES_PER_USER = 10;
export const MAX_SENT_FINGERPRINTS = 200;
export const SENT_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;
export const INJURY_DOWNGRADE_WINDOW_MS = 60 * 60 * 1000;

export const mobileDevicesKey = (userId) => `mobile:devices:${userId}`;
export const mobilePushPrefsKey = (userId) => `mobile:pushPrefs:${userId}`;
export const mobilePushStateKey = (userId) => `mobile:pushState:${userId}`;

const OUT_STATUSES = new Set(['O', 'OUT', 'INJ', 'IR', 'IL', 'IL+', 'IR+', 'OFS', 'SUSP']);

export const DEFAULT_PUSH_PREFS = {
  enabled: true,
  quietHoursEnabled: true,
  quietStartHourPt: 23,
  quietEndHourPt: 7,
  notifyOutStarter: true,
  notifyEmptySlot: true,
  notifyLineupReset: true,
  notifyIdleSwap: true,
  notifyCommissionerChange: true,
  notifyInjuryDowngrade: true,
  mutedLeagues: [],
  updatedAt: null,
};

const NO_STORE_JSON = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
  'Pragma': 'no-cache',
  'X-Content-Type-Options': 'nosniff',
};

export function privateJson(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: NO_STORE_JSON });
}

export function apnsConfigured(env) {
  return Boolean(
    env &&
      String(env.APNS_KEY_P8 || '').trim() &&
      String(env.APNS_KEY_ID || '').trim() &&
      String(env.APNS_TEAM_ID || '').trim()
  );
}

export function normalizePushPrefs(raw = {}, previous = DEFAULT_PUSH_PREFS, now = Date.now()) {
  const base = { ...DEFAULT_PUSH_PREFS, ...(previous || {}) };
  const clampHour = (val, fallback) => {
    const n = Number(val);
    return Number.isFinite(n) ? Math.max(0, Math.min(23, Math.floor(n))) : fallback;
  };
  const mutedRaw = raw?.mutedLeagues !== undefined ? raw.mutedLeagues : base.mutedLeagues;
  const mutedLeagues = [...new Set(
    (Array.isArray(mutedRaw) ? mutedRaw : [])
      .map((s) => String(s || '').trim())
      .filter((s) => /^[a-z0-9-]{1,40}$/.test(s))
  )].sort();

  return {
    enabled: raw?.enabled !== undefined ? raw.enabled === true : Boolean(base.enabled),
    quietHoursEnabled: raw?.quietHoursEnabled !== undefined ? raw.quietHoursEnabled === true : Boolean(base.quietHoursEnabled),
    quietStartHourPt: clampHour(raw?.quietStartHourPt, base.quietStartHourPt),
    quietEndHourPt: clampHour(raw?.quietEndHourPt, base.quietEndHourPt),
    notifyOutStarter: raw?.notifyOutStarter !== undefined ? raw.notifyOutStarter === true : Boolean(base.notifyOutStarter),
    notifyEmptySlot: raw?.notifyEmptySlot !== undefined ? raw.notifyEmptySlot === true : Boolean(base.notifyEmptySlot),
    notifyLineupReset: raw?.notifyLineupReset !== undefined ? raw.notifyLineupReset === true : Boolean(base.notifyLineupReset),
    notifyIdleSwap: raw?.notifyIdleSwap !== undefined ? raw.notifyIdleSwap === true : Boolean(base.notifyIdleSwap),
    notifyCommissionerChange: raw?.notifyCommissionerChange !== undefined ? raw.notifyCommissionerChange === true : Boolean(base.notifyCommissionerChange),
    notifyInjuryDowngrade: raw?.notifyInjuryDowngrade !== undefined ? raw.notifyInjuryDowngrade === true : Boolean(base.notifyInjuryDowngrade),
    mutedLeagues,
    updatedAt: now,
  };
}

export function currentHourPt(now = Date.now()) {
  return Number(
    new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/Los_Angeles',
      hour: 'numeric',
      hourCycle: 'h23',
    }).format(new Date(now))
  );
}

export function isQuietHours(prefs = DEFAULT_PUSH_PREFS, now = Date.now()) {
  if (!prefs?.quietHoursEnabled) return false;
  const start = Number(prefs.quietStartHourPt);
  const end = Number(prefs.quietEndHourPt);
  if (!Number.isFinite(start) || !Number.isFinite(end) || start === end) return false;
  const hour = currentHourPt(now);
  if (start > end) {
    // Overnight window, e.g. 23:00 -> 07:00 PT.
    return hour >= start || hour < end;
  }
  return hour >= start && hour < end;
}

export function normalizeDeviceToken(raw) {
  const cleaned = String(raw || '').replace(/[\s<>-]+/g, '').toLowerCase();
  if (!/^[a-f0-9]{64,200}$/.test(cleaned)) return null;
  return cleaned;
}

export function sanitizeDeviceRecord(record) {
  if (!record) return null;
  const token = String(record.token || '');
  return {
    tokenHash: record.tokenHash,
    tokenHint: token.length >= 12 ? `${token.slice(0, 6)}…${token.slice(-6)}` : '••••',
    environment: record.environment === 'sandbox' ? 'sandbox' : 'production',
    deviceName: record.deviceName || 'iPhone',
    bundleId: record.bundleId || DEFAULT_BUNDLE_ID,
    registeredAt: record.registeredAt || null,
    updatedAt: record.updatedAt || null,
  };
}

function classifyIssue(code) {
  switch (String(code || '')) {
    case 'injured_starter_with_replacement':
    case 'injured_starter_weekly':
      return { category: 'out_starter', prefKey: 'notifyOutStarter', urgent: true };
    case 'empty_starter_slot':
    case 'empty_starter_slot_no_bench_fit':
      return { category: 'empty_slot', prefKey: 'notifyEmptySlot', urgent: true };
    case 'post_transaction_lineup_reset':
    case 'post_acquisition_benched':
    case 'dropped_player_in_lineup':
    case 'sleeper_stuck_ir_blocks_lineup':
      return { category: 'lineup_reset', prefKey: 'notifyLineupReset', urgent: true };
    case 'idle_starter_with_playing_bench':
    case 'bye_starter_with_replacement':
    case 'zero_game_starter_weekly':
      return { category: 'idle_swap', prefKey: 'notifyIdleSwap', urgent: false };
    case 'commissioner_settings_changed':
    case 'il_rule_drift_detected':
      return { category: 'commissioner_change', prefKey: 'notifyCommissionerChange', urgent: false };
    default:
      return null;
  }
}

export function extractInjuryDowngrades(injuryLog, now = Date.now(), windowMs = INJURY_DOWNGRADE_WINDOW_MS) {
  const changes = Array.isArray(injuryLog?.changes) ? injuryLog.changes : [];
  const downgrades = [];
  const seen = new Set();

  for (const ch of changes) {
    if (!ch || !ch.player) continue;
    const seenAt = Number(ch.seenAt) || 0;
    if (seenAt <= 0 || now - seenAt > windowMs) continue;
    const from = String(ch.from || '').trim().toUpperCase();
    const to = String(ch.to || '').trim().toUpperCase();
    // Only notify when newly ruled OUT/INJ/OFS (never Q/GTD alone or O->Q).
    if (!OUT_STATUSES.has(to) || OUT_STATUSES.has(from)) continue;
    const key = `${String(ch.sport || '').toLowerCase()}|${String(ch.player).toLowerCase()}|${to}`;
    if (seen.has(key)) continue;
    seen.add(key);
    downgrades.push({
      sport: String(ch.sport || '').toLowerCase(),
      player: String(ch.player),
      team: String(ch.team || ''),
      from: from || 'Healthy',
      to,
      note: String(ch.toNote || ''),
      seenAt,
    });
  }
  return downgrades;
}

function compactIssueLine(item) {
  const urg = item.urgencyLabel && item.urgencyLabel !== 'NOW' ? `[${item.urgencyLabel}] ` : '';
  const cleaned = String(item.message || '').replace(/^\d{4}-\d{2}-\d{2}:\s*/, '');
  return `${urg}${cleaned}`.slice(0, 160);
}

// Build grouped, deduplicated, actionable-only APNs notifications from live
// coverage + injury-log data. Never pushes Q/GTD alone, deliberate Yahoo IL
// stashes, or games-cap/efficiency/intentionalBench advisories.
export async function buildPushDigest({
  coverageSummary,
  injuryLog = null,
  prefs = DEFAULT_PUSH_PREFS,
  sentState = null,
  now = Date.now(),
}) {
  const effectivePrefs = { ...DEFAULT_PUSH_PREFS, ...(prefs || {}) };
  const mutedSet = new Set(effectivePrefs.mutedLeagues || []);
  const sentMap = sentState?.sentFingerprints || {};

  const notifications = [];
  const alreadySent = [];
  const suppressed = [];

  if (!effectivePrefs.enabled) {
    return {
      generatedAt: now,
      inQuietHours: isQuietHours(effectivePrefs, now),
      notifications: [],
      alreadySentCount: 0,
      suppressedCount: 1,
      suppressedReasons: [{ reason: 'push_disabled', count: 1 }],
    };
  }

  const suppressCounts = new Map();
  const addSuppressed = (reason) => {
    suppressCounts.set(reason, (suppressCounts.get(reason) || 0) + 1);
    suppressed.push(reason);
  };

  const leagues = Array.isArray(coverageSummary?.leagues) ? coverageSummary.leagues : [];

  for (const entry of leagues) {
    const leagueId = entry.leagueId;
    const leagueName = entry.leagueName || leagueId;

    // Archive-only (eliminated / ended-season) leagues stay muted across all push dispatches.
    if (entry.archiveOnly === true || entry.monitoringMode === 'archive_only') {
      addSuppressed(`archive_only:${leagueId}`);
      continue;
    }

    // Deliberate IL stashes and games-cap/efficiency/intentionalBench advisories
    // stay quiet by design. Only `il_rule_drift_detected` surfaces as a pushable
    // commissioner-change signal.
    const driftAdvisories = [];
    for (const adv of entry.advisories || []) {
      if (adv?.code === 'il_rule_drift_detected') {
        driftAdvisories.push(adv);
      } else {
        addSuppressed(`advisory:${adv?.code || 'quiet'}`);
      }
    }

    const candidates = [
      ...(entry.issues || []).map((i) => ({ ...i, _fromAdvisory: false })),
      ...driftAdvisories.map((a) => ({ ...a, _fromAdvisory: true })),
    ];

    if (!candidates.length) continue;
    if (mutedSet.has(leagueId)) {
      addSuppressed(`muted_league:${leagueId}`);
      continue;
    }

    const actionable = [];
    for (const item of candidates) {
      const cls = classifyIssue(item.code);
      if (!cls) {
        addSuppressed(`non_actionable:${item.code || 'unknown'}`);
        continue;
      }
      if (!effectivePrefs[cls.prefKey]) {
        addSuppressed(`pref_disabled:${cls.category}`);
        continue;
      }
      const urg = actionUrgency(item, now);
      // Do not ping on low-urgency idle swaps more than 1 day out (2+ days out stays in Today tab).
      if (cls.category === 'idle_swap' && urg.tier >= 2) {
        addSuppressed('future_idle_swap');
        continue;
      }
      actionable.push({
        code: item.code,
        category: cls.category,
        urgent: cls.urgent || urg.tier === 0,
        urgencyTier: urg.tier,
        urgencyLabel: urg.label,
        date: urg.date,
        message: item.message,
      });
    }

    if (!actionable.length) continue;

    actionable.sort((a, b) => a.urgencyTier - b.urgencyTier || a.code.localeCompare(b.code) || a.message.localeCompare(b.message));

    const fingerprintInput = {
      kind: 'league_action',
      leagueId,
      items: actionable.map((a) => ({ code: a.code, date: a.date, message: a.message })),
    };
    const fingerprint = await sha256Hex(fingerprintInput);

    const primary = actionable[0];
    const extraCount = actionable.length - 1;
    const sportTag = entry.sport ? `${String(entry.sport).toUpperCase()} · ` : '';
    const title = `${leagueName} (${sportTag}${primary.urgencyLabel || 'Action'})`;
    const body = extraCount > 0
      ? `${compactIssueLine(primary)} (+${extraCount} more)`
      : compactIssueLine(primary);

    const isTimeSensitive = actionable.some((a) => a.urgent && a.urgencyTier <= 0);
    const notif = {
      fingerprint,
      leagueId,
      leagueName,
      sport: entry.sport || '',
      category: primary.category,
      urgencyLabel: primary.urgencyLabel,
      collapseId: `aeo-${leagueId}`.slice(0, 64),
      threadId: `league:${leagueId}`,
      interruptionLevel: isTimeSensitive ? 'time-sensitive' : 'active',
      title,
      body,
      deepLink: `aeodraftlab://league/${leagueId}`,
      itemCount: actionable.length,
    };

    if (sentMap[fingerprint]) {
      alreadySent.push(notif);
    } else {
      notifications.push(notif);
    }
  }

  // Pre-lock Q/GTD -> OUT/INJ downgrade alerts from 15-min injury-log cron.
  if (injuryLog) {
    const downgrades = extractInjuryDowngrades(injuryLog, now);
    if (downgrades.length && !effectivePrefs.notifyInjuryDowngrade) {
      addSuppressed('pref_disabled:injury_downgrade');
    } else if (downgrades.length) {
      for (const dg of downgrades) {
        const fingerprint = await sha256Hex({
          kind: 'injury_downgrade',
          sport: dg.sport,
          player: dg.player.toLowerCase(),
          to: dg.to,
          // Bucket by PT calendar date so a same-day re-flip doesn't spam.
          day: new Date(dg.seenAt).toISOString().slice(0, 10),
        });
        const notif = {
          fingerprint,
          leagueId: null,
          leagueName: null,
          sport: dg.sport,
          category: 'injury_downgrade',
          urgencyLabel: 'NOW',
          collapseId: `aeo-inj-${dg.sport}-${dg.player.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 24)}`,
          threadId: `injury:${dg.sport}`,
          interruptionLevel: 'time-sensitive',
          title: `${dg.player} ruled ${dg.to} (${dg.sport.toUpperCase()})`,
          body: `${dg.team ? `${dg.team} · ` : ''}Downgraded from ${dg.from} → ${dg.to}. Check active lineups before lock.`,
          deepLink: 'aeodraftlab://today',
          itemCount: 1,
        };
        if (sentMap[fingerprint]) {
          alreadySent.push(notif);
        } else {
          notifications.push(notif);
        }
      }
    }
  }

  return {
    generatedAt: now,
    inQuietHours: isQuietHours(effectivePrefs, now),
    notifications,
    alreadySentCount: alreadySent.length,
    suppressedCount: suppressed.length,
    suppressedReasons: [...suppressCounts.entries()]
      .map(([reason, count]) => ({ reason, count }))
      .sort((a, b) => b.count - a.count || a.reason.localeCompare(b.reason)),
  };
}

export function nextSentPushState(previousState, deliveredFingerprints = [], now = Date.now()) {
  const prevMap = previousState?.sentFingerprints || {};
  const nextMap = {};
  for (const [fp, ts] of Object.entries(prevMap)) {
    if (now - Number(ts) < SENT_RETENTION_MS) nextMap[fp] = Number(ts);
  }
  for (const fp of deliveredFingerprints) {
    if (fp) nextMap[fp] = now;
  }
  // Keep only the most recent MAX_SENT_FINGERPRINTS entries.
  const trimmed = Object.fromEntries(
    Object.entries(nextMap)
      .sort((a, b) => b[1] - a[1])
      .slice(0, MAX_SENT_FINGERPRINTS)
  );
  return {
    sentFingerprints: trimmed,
    lastDispatchedAt: now,
  };
}

// ---------- Zero-Dependency Web Crypto APNs ES256 Client ----------

function b64urlBytes(bytes) {
  const bin = String.fromCharCode(...new Uint8Array(bytes));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function b64urlJson(obj) {
  return b64urlBytes(new TextEncoder().encode(JSON.stringify(obj)));
}

function pemToDer(pem) {
  const body = String(pem || '')
    .replace(/\\n/g, '\n')
    .replace(/-----BEGIN PRIVATE KEY-----/g, '')
    .replace(/-----END PRIVATE KEY-----/g, '')
    .replace(/\s+/g, '');
  const binary = atob(body);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out.buffer;
}

export async function buildApnsJwt(env, nowSec = Math.floor(Date.now() / 1000)) {
  if (!apnsConfigured(env)) throw new Error('APNs credentials not configured.');
  const key = await crypto.subtle.importKey(
    'pkcs8',
    pemToDer(env.APNS_KEY_P8),
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign']
  );
  const header = b64urlJson({ alg: 'ES256', kid: String(env.APNS_KEY_ID).trim() });
  const claims = b64urlJson({ iss: String(env.APNS_TEAM_ID).trim(), iat: nowSec });
  const signingInput = `${header}.${claims}`;
  const sig = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    key,
    new TextEncoder().encode(signingInput)
  );
  return `${signingInput}.${b64urlBytes(sig)}`;
}

export function buildApnsPayload(notif, badgeCount = null) {
  const aps = {
    alert: {
      title: notif.title,
      body: notif.body,
    },
    sound: 'default',
    'thread-id': notif.threadId,
    'interruption-level': notif.interruptionLevel || 'active',
  };
  if (Number.isInteger(badgeCount) && badgeCount >= 0) {
    aps.badge = badgeCount;
  }
  return {
    aps,
    leagueId: notif.leagueId,
    category: notif.category,
    deepLink: notif.deepLink,
    fingerprint: notif.fingerprint,
  };
}

export async function sendApnsNotification({
  device,
  notification,
  jwt,
  bundleId = DEFAULT_BUNDLE_ID,
  badgeCount = null,
  fetchImpl = fetch,
}) {
  const host = device.environment === 'sandbox'
    ? 'https://api.sandbox.push.apple.com'
    : 'https://api.push.apple.com';
  const url = `${host}/3/device/${device.token}`;
  const payload = buildApnsPayload(notification, badgeCount);

  const res = await fetchImpl(url, {
    method: 'POST',
    headers: {
      authorization: `bearer ${jwt}`,
      'apns-topic': device.bundleId || bundleId,
      'apns-push-type': 'alert',
      'apns-priority': notification.interruptionLevel === 'time-sensitive' ? '10' : '5',
      'apns-collapse-id': notification.collapseId,
      'content-type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  if (res.ok) {
    return { ok: true, status: res.status, apnsId: res.headers.get('apns-id') || null, invalidToken: false };
  }
  const errBody = await res.json().catch(() => ({}));
  const reason = String(errBody?.reason || `HTTP ${res.status}`);
  const invalidToken = res.status === 410 || reason === 'Unregistered' || reason === 'BadDeviceToken';
  return { ok: false, status: res.status, reason, invalidToken };
}
