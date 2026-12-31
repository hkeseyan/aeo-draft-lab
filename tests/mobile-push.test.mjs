import assert from 'node:assert/strict';
import worker from '../worker.js';
import {
  DEFAULT_PUSH_PREFS,
  buildApnsJwt,
  buildApnsPayload,
  buildPushDigest,
  extractInjuryDowngrades,
  isQuietHours,
  normalizeDeviceToken,
  normalizePushPrefs,
  sendApnsNotification,
} from '../mobile-push.js';
import { sha256Hex } from '../mobile-auth.js';

function makeKV(seed = {}) {
  const store = new Map(Object.entries(seed));
  const writes = [];
  return {
    store,
    writes,
    async get(key, opts) {
      if (!store.has(key)) return null;
      const val = store.get(key);
      if (opts && opts.type === 'json') {
        return typeof val === 'string' ? JSON.parse(val) : structuredClone(val);
      }
      return typeof val === 'string' ? val : JSON.stringify(val);
    },
    async put(key, value) {
      writes.push(key);
      store.set(key, typeof value === 'string' ? value : JSON.stringify(value));
    },
    async delete(key) {
      store.delete(key);
    },
    async list({ prefix = '' } = {}) {
      return {
        keys: [...store.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })),
        list_complete: true,
      };
    },
  };
}

// 1. Quiet hours calculation (overnight wrap-around 23:00-07:00 PT & daytime window).
{
  const prefs = { ...DEFAULT_PUSH_PREFS, quietHoursEnabled: true, quietStartHourPt: 23, quietEndHourPt: 7 };
  // 2026-12-29T08:30:00Z = 00:30 AM PST (inside quiet hours)
  assert.equal(isQuietHours(prefs, Date.parse('2026-12-29T08:30:00Z')), true);
  // 2026-12-29T16:30:00Z = 08:30 AM PST (outside quiet hours)
  assert.equal(isQuietHours(prefs, Date.parse('2026-12-29T16:30:00Z')), false);
  // Disabled quiet hours never block
  assert.equal(isQuietHours({ ...prefs, quietHoursEnabled: false }, Date.parse('2026-12-29T08:30:00Z')), false);
}

// 2. Injury downgrade extractor: ONLY newly OUT/INJ/OFS (never Q/GTD alone or O -> Q).
{
  const now = Date.parse('2026-12-29T18:00:00Z');
  const log = {
    changes: [
      { sport: 'nba', player: 'Stephen Curry', team: 'GSW', from: 'Q', to: 'O', seenAt: now - 10 * 60_000 },
      { sport: 'nba', player: 'Anthony Davis', team: 'LAL', from: '', to: 'Q', seenAt: now - 5 * 60_000 },
      { sport: 'nba', player: 'Kawhi Leonard', team: 'LAC', from: 'O', to: 'Q', seenAt: now - 5 * 60_000 },
      { sport: 'nba', player: 'Old News', team: 'BOS', from: 'Q', to: 'O', seenAt: now - 3 * 3600_000 },
      { sport: 'nhl', player: 'Auston Matthews', team: 'TOR', from: 'DTD', to: 'IR', seenAt: now - 15 * 60_000 },
    ],
  };
  const dgs = extractInjuryDowngrades(log, now);
  assert.equal(dgs.length, 2);
  assert.equal(dgs[0].player, 'Stephen Curry');
  assert.equal(dgs[0].from, 'Q');
  assert.equal(dgs[0].to, 'O');
  assert.equal(dgs[1].player, 'Auston Matthews');
  assert.equal(dgs[1].to, 'IR');
}

// 3. Actionable-only digest, noise suppression, grouping, and fingerprint deduplication.
{
  const now = Date.parse('2026-12-29T17:00:00Z'); // 9:00 AM PST on 2026-12-29
  const coverageSummary = {
    counts: { ACTION_REQUIRED: 2, VERIFIED_SAFE: 1, PARTIAL: 0, UNVERIFIED: 0, ERROR: 0 },
    leagues: [
      {
        leagueId: 'fantastic-auction',
        leagueName: 'Fantastic Keeper Auction',
        sport: 'nfl',
        status: 'ACTION_REQUIRED',
        issues: [
          {
            code: 'injured_starter_with_replacement',
            message: '2026-12-29: Chris Olave (O) is starting at FLEX while Tee Higgins plays.',
            detail: { date: '2026-12-29' },
          },
          {
            code: 'commissioner_settings_changed',
            message: 'League setting changed (rules.waiver_time): "2" -> "1"',
          },
        ],
        advisories: [
          { code: 'stuck_ir_context', message: '1 player in IR may no longer qualify (deliberate stash).' },
        ],
      },
      {
        leagueId: 'game-of-zones-dynasty',
        leagueName: 'Game of Zones',
        sport: 'nba',
        status: 'VERIFIED_SAFE',
        issues: [],
        advisories: [
          { code: 'idle_starter_with_playing_bench', message: '2026-12-29: idle swap [games-cap roto].' },
        ],
      },
      {
        leagueId: 'yahoo-exhibit-10',
        leagueName: 'Exhibit 10',
        sport: 'nba',
        status: 'ACTION_REQUIRED',
        issues: [
          // 2 days out idle swap should be suppressed from push (still in Today tab).
          {
            code: 'idle_starter_with_playing_bench',
            message: '2026-12-31: 1 playing bench player can replace idle starter.',
            detail: { date: '2026-12-31' },
          },
        ],
        advisories: [
          { code: 'il_rule_drift_detected', message: 'Possible silent IL-rule change vs. manual rule.' },
        ],
      },
    ],
  };

  const digest = await buildPushDigest({ coverageSummary, now });
  assert.equal(digest.inQuietHours, false);
  // Two grouped notifications: Fantastic (2 issues grouped into 1 push!) + Exhibit 10 (IL drift).
  // Game of Zones games-cap advisory & Fantastic stuck_ir_context & Exhibit 10 2-days-out idle swap all suppressed!
  assert.equal(digest.notifications.length, 2);
  const fant = digest.notifications.find((n) => n.leagueId === 'fantastic-auction');
  assert.ok(fant);
  assert.equal(fant.itemCount, 2);
  assert.equal(fant.interruptionLevel, 'time-sensitive');
  assert.ok(fant.body.includes('(+1 more)'));
  assert.equal(fant.deepLink, 'aeodraftlab://league/fantastic-auction');

  const ex10 = digest.notifications.find((n) => n.leagueId === 'yahoo-exhibit-10');
  assert.ok(ex10);
  assert.equal(ex10.category, 'commissioner_change');

  assert.ok(digest.suppressedReasons.some((r) => r.reason === 'advisory:stuck_ir_context'));
  assert.ok(digest.suppressedReasons.some((r) => r.reason === 'advisory:idle_starter_with_playing_bench'));
  assert.ok(digest.suppressedReasons.some((r) => r.reason === 'future_idle_swap'));

  // Repeat check with same fingerprints deduplicates to 0 new pushes.
  const sentState = {
    sentFingerprints: Object.fromEntries(digest.notifications.map((n) => [n.fingerprint, now])),
  };
  const second = await buildPushDigest({ coverageSummary, sentState, now: now + 60_000 });
  assert.equal(second.notifications.length, 0);
  assert.equal(second.alreadySentCount, 2);

  // Muted league suppresses notifications for that league cleanly.
  const muted = await buildPushDigest({
    coverageSummary,
    prefs: normalizePushPrefs({ mutedLeagues: ['fantastic-auction'] }),
    now,
  });
  assert.equal(muted.notifications.some((n) => n.leagueId === 'fantastic-auction'), false);
}

// 4. Web Crypto ES256 APNs JWT signing + mock HTTP/2 delivery (including 410 dead-token detection).
{
  const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const pkcs8 = await crypto.subtle.exportKey('pkcs8', kp.privateKey);
  const b64 = btoa(String.fromCharCode(...new Uint8Array(pkcs8)));
  const pem = `-----BEGIN PRIVATE KEY-----\n${b64.match(/.{1,64}/g).join('\n')}\n-----END PRIVATE KEY-----`;

  const jwt = await buildApnsJwt({ APNS_KEY_P8: pem, APNS_KEY_ID: 'KEY1234567', APNS_TEAM_ID: 'TEAM123456' }, 1700000000);
  const parts = jwt.split('.');
  assert.equal(parts.length, 3);
  const hdr = JSON.parse(atob(parts[0].replace(/-/g, '+').replace(/_/g, '/')));
  const clm = JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/')));
  assert.equal(hdr.alg, 'ES256');
  assert.equal(hdr.kid, 'KEY1234567');
  assert.equal(clm.iss, 'TEAM123456');
  assert.equal(clm.iat, 1700000000);

  const payload = buildApnsPayload({
    title: 'Exhibit 10 (NBA · TODAY)',
    body: 'Test alert',
    threadId: 'league:yahoo-exhibit-10',
    interruptionLevel: 'time-sensitive',
    leagueId: 'yahoo-exhibit-10',
    category: 'out_starter',
    deepLink: 'aeodraftlab://league/yahoo-exhibit-10',
    fingerprint: 'abc',
  }, 2);
  assert.equal(payload.aps.badge, 2);
  assert.equal(payload.aps['interruption-level'], 'time-sensitive');

  let calledUrl = '';
  let calledHeaders = null;
  const okRes = await sendApnsNotification({
    device: { token: 'a'.repeat(64), environment: 'sandbox', bundleId: 'com.hkeseyan.aeodraftlab' },
    notification: { title: 'T', body: 'B', collapseId: 'c1', threadId: 't1', interruptionLevel: 'time-sensitive' },
    jwt,
    fetchImpl: async (u, init) => {
      calledUrl = u;
      calledHeaders = init.headers;
      return new Response('', { status: 200, headers: { 'apns-id': 'apns-uuid-1' } });
    },
  });
  assert.equal(okRes.ok, true);
  assert.equal(okRes.apnsId, 'apns-uuid-1');
  assert.ok(calledUrl.startsWith('https://api.sandbox.push.apple.com/3/device/'));
  assert.equal(calledHeaders['apns-topic'], 'com.hkeseyan.aeodraftlab');
  assert.equal(calledHeaders['apns-priority'], '10');

  const deadRes = await sendApnsNotification({
    device: { token: 'b'.repeat(64), environment: 'production' },
    notification: { title: 'T', body: 'B', collapseId: 'c1', threadId: 't1' },
    jwt,
    fetchImpl: async () => new Response(JSON.stringify({ reason: 'Unregistered' }), { status: 410 }),
  });
  assert.equal(deadRes.ok, false);
  assert.equal(deadRes.invalidToken, true);
}

// 5. End-to-end Worker routes: /api/mobile/devices, /api/mobile/push/prefs, /api/mobile/push/preview, /api/mobile/push/dispatch.
{
  const ORIGIN = 'https://aeo-draft-lab.hkeseyan.workers.dev';
  const bearerToken = `dlm_${'f'.repeat(64)}`;
  const bearerHash = await sha256Hex(bearerToken);
  const kv = makeKV({
    'user:admin-1': { id: 'admin-1', email: 'hovo@example.com', name: 'Hovo', admin: true },
    [`mobile:access:${bearerHash}`]: { userId: 'admin-1', expiresAt: Date.now() + 3600_000 },
    'coverage:fantastic-auction': {
      leagueId: 'fantastic-auction',
      leagueName: 'Fantastic Keeper Auction',
      sport: 'nfl',
      platform: 'yahoo',
      status: 'ACTION_REQUIRED',
      issues: [
        {
          code: 'empty_starter_slot',
          message: '2026-12-29: 1 empty FLEX slot while Tee Higgins plays.',
          detail: { date: '2026-12-29' },
        },
      ],
      advisories: [],
      uncertainty: [],
    },
  });
  const env = {
    MOCKS: kv,
    GOOGLE_CLIENT_ID: 'gid',
    GOOGLE_CLIENT_SECRET: 'gsec',
    SESSION_SECRET: 'sec',
  };
  const authHdr = { Authorization: `Bearer ${bearerToken}` };

  // Unauthenticated access rejected.
  const unauth = await worker.fetch(new Request(`${ORIGIN}/api/mobile/push/preview`), env);
  assert.equal(unauth.status, 401);

  // Register device token.
  const devTok = '0123456789abcdef'.repeat(4);
  assert.equal(normalizeDeviceToken(devTok), devTok);
  const regRes = await worker.fetch(
    new Request(`${ORIGIN}/api/mobile/devices`, {
      method: 'POST',
      headers: { ...authHdr, 'Content-Type': 'application/json' },
      body: JSON.stringify({ deviceToken: devTok, environment: 'sandbox', deviceName: 'Platinum' }),
    }),
    env
  );
  assert.equal(regRes.status, 201);
  assert.equal(regRes.headers.get('cache-control'), 'no-store');
  const regBody = await regRes.json();
  assert.equal(regBody.count, 1);
  assert.equal(regBody.device.deviceName, 'Platinum');
  assert.equal(regBody.device.environment, 'sandbox');
  const tokenHash = regBody.device.tokenHash;

  // Update push preferences.
  const putPrefs = await worker.fetch(
    new Request(`${ORIGIN}/api/mobile/push/prefs`, {
      method: 'PUT',
      headers: { ...authHdr, 'Content-Type': 'application/json' },
      body: JSON.stringify({ quietStartHourPt: 22, quietEndHourPt: 7, notifyIdleSwap: false }),
    }),
    env
  );
  assert.equal(putPrefs.status, 200);
  const prefsBody = await putPrefs.json();
  assert.equal(prefsBody.prefs.quietStartHourPt, 22);
  assert.equal(prefsBody.prefs.notifyIdleSwap, false);
  assert.equal(prefsBody.apnsConfigured, false);

  // Preview dry-run performs ZERO KV writes and returns actionable notifications.
  const writesBefore = kv.writes.length;
  const prevRes = await worker.fetch(
    new Request(`${ORIGIN}/api/mobile/push/preview`, { headers: authHdr }),
    env
  );
  assert.equal(prevRes.status, 200);
  const prevBody = await prevRes.json();
  assert.equal(kv.writes.length, writesBefore);
  assert.equal(prevBody.dryRun, true);
  assert.equal(prevBody.apnsConfigured, false);
  assert.equal(prevBody.registeredDevices, 1);
  assert.equal(prevBody.readyToSend, 1);
  assert.equal(prevBody.notifications[0].leagueId, 'fantastic-auction');

  // Dispatch while APNs secrets are unset fails gracefully to dry-run (never crashes).
  const dispRes = await worker.fetch(
    new Request(`${ORIGIN}/api/mobile/push/dispatch`, {
      method: 'POST',
      headers: { ...authHdr, 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    }),
    env
  );
  assert.equal(dispRes.status, 200);
  const dispBody = await dispRes.json();
  assert.equal(dispBody.dryRun, true);
  assert.equal(dispBody.sentCount, 0);

  // Delete device by tokenHash.
  const delRes = await worker.fetch(
    new Request(`${ORIGIN}/api/mobile/devices/${tokenHash}`, { method: 'DELETE', headers: authHdr }),
    env
  );
  assert.equal(delRes.status, 200);
  assert.equal((await delRes.json()).removed, true);
}

// 6. Sleeper stuck-IR blocker (PR #245), Fantrax weekly-lock issues (PR #247), and Archive-only suppression.
{
  const now = Date.parse('2026-12-31T18:00:00Z'); // 10:00 AM PST
  const coverageSummary = {
    counts: { ACTION_REQUIRED: 3, VERIFIED_SAFE: 0, PARTIAL: 0, UNVERIFIED: 0, ERROR: 0 },
    leagues: [
      {
        leagueId: 'peak-d23-dynasty-25',
        leagueName: 'Peak D23 Dynasty',
        platform: 'sleeper',
        sport: 'nfl',
        status: 'ACTION_REQUIRED',
        issues: [
          {
            code: 'sleeper_stuck_ir_blocks_lineup',
            message: '1 ineligible player in Sleeper IR (Rashee Rice (healthy)) — blocks lineup edits.',
          },
        ],
        advisories: [],
      },
      {
        leagueId: 'fantrax-classic-nhl',
        leagueName: 'Fantrax Classic NHL',
        platform: 'fantrax',
        sport: 'nhl',
        status: 'ACTION_REQUIRED',
        issues: [
          {
            code: 'injured_starter_weekly',
            message: 'Weekly lock: Auston Matthews (IR) is starting at C.',
          },
          {
            code: 'empty_starter_slot_no_bench_fit',
            message: 'Weekly lock: 1 empty D slot with no bench fit.',
          },
        ],
        advisories: [
          { code: 'fantrax_best_ball', message: 'Best Ball advisory stays quiet.' },
        ],
      },
      {
        leagueId: 'guillotine-eliminated',
        leagueName: 'Off With Their Heads',
        platform: 'yahoo',
        sport: 'nfl',
        archiveOnly: true,
        monitoringMode: 'archive_only',
        status: 'ACTION_REQUIRED',
        issues: [
          {
            code: 'empty_starter_slot',
            message: 'Old empty slot in eliminated league should stay muted.',
          },
        ],
        advisories: [],
      },
    ],
  };

  const digest = await buildPushDigest({ coverageSummary, now });
  assert.equal(digest.notifications.length, 2);

  const sleeperNotif = digest.notifications.find((n) => n.leagueId === 'peak-d23-dynasty-25');
  assert.ok(sleeperNotif);
  assert.equal(sleeperNotif.category, 'lineup_reset');
  assert.equal(sleeperNotif.interruptionLevel, 'time-sensitive');

  const fantraxNotif = digest.notifications.find((n) => n.leagueId === 'fantrax-classic-nhl');
  assert.ok(fantraxNotif);
  assert.equal(fantraxNotif.itemCount, 2);
  assert.equal(fantraxNotif.interruptionLevel, 'time-sensitive');

  assert.equal(digest.notifications.some((n) => n.leagueId === 'guillotine-eliminated'), false);
  assert.ok(digest.suppressedReasons.some((r) => r.reason === 'archive_only:guillotine-eliminated'));
  assert.ok(digest.suppressedReasons.some((r) => r.reason === 'advisory:fantrax_best_ball'));
}

console.log('mobile-push tests passed (6/6 suites).');
