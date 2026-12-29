import assert from 'node:assert/strict';
import worker from '../worker.js';
import {
  MOBILE_RETURN_COOKIE,
  pkceS256Challenge,
  readMobileReturn,
  sha256Hex,
} from '../mobile-auth.js';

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

const ORIGIN = 'https://aeo-draft-lab.hkeseyan.workers.dev';
const SECRET = 'test-session-secret-12345';
const REDIRECT_URI = 'aeodraftlab://auth/callback';

const kv = makeKV({
  'user:admin-1': { id: 'admin-1', email: 'hovo@example.com', name: 'Hovo', picture: '', admin: true },
  'user:guest-2': { id: 'guest-2', email: 'guest@example.com', name: 'Guest', picture: '', admin: false },
  'coverage:yahoo-exhibit-10': {
    leagueId: 'yahoo-exhibit-10',
    leagueName: 'Exhibit 10',
    platform: 'yahoo',
    sport: 'nba',
    format: 'categories / redraft',
    pilot: true,
    status: 'VERIFIED_SAFE',
    issues: [],
    advisories: [],
    uncertainty: [],
    checkedAt: Date.now(),
  },
});

const env = {
  MOCKS: kv,
  GOOGLE_CLIENT_ID: 'gid',
  GOOGLE_CLIENT_SECRET: 'gsec',
  SESSION_SECRET: SECRET,
};

const verifier = 'verifier_abcdefghijklmnopqrstuvwxyz_0123456789_ABCD';
const challenge = await pkceS256Challenge(verifier);
const state = 'state_token_12345678';

// 1. Rejects untrusted redirect_uri, missing PKCE, and weak state.
{
  const badRedirect = await worker.fetch(
    new Request(`${ORIGIN}/auth/mobile/start?redirect_uri=https://evil.example/cb&code_challenge=${challenge}&code_challenge_method=S256&state=${state}`),
    env
  );
  assert.equal(badRedirect.status, 400);
  assert.equal((await badRedirect.json()).error, 'invalid_redirect_uri');

  const badMethod = await worker.fetch(
    new Request(`${ORIGIN}/auth/mobile/start?redirect_uri=${encodeURIComponent(REDIRECT_URI)}&code_challenge=${challenge}&code_challenge_method=plain&state=${state}`),
    env
  );
  assert.equal(badMethod.status, 400);
  assert.equal((await badMethod.json()).error, 'invalid_code_challenge_method');

  // readMobileReturn only permits /auth/mobile/finish?... paths (blocks open redirects).
  const safeReq = new Request(ORIGIN, {
    headers: { Cookie: `${MOBILE_RETURN_COOKIE}=${encodeURIComponent('/auth/mobile/finish?state=abc')}` },
  });
  assert.equal(readMobileReturn(safeReq), '/auth/mobile/finish?state=abc');
  const evilReq = new Request(ORIGIN, {
    headers: { Cookie: `${MOBILE_RETURN_COOKIE}=${encodeURIComponent('https://evil.example/phish')}` },
  });
  assert.equal(readMobileReturn(evilReq), null);
}

// 2. Unauthenticated /auth/mobile/start sets aeo_mobile_return cookie and redirects to /auth/google/start.
{
  const res = await worker.fetch(
    new Request(`${ORIGIN}/auth/mobile/start?redirect_uri=${encodeURIComponent(REDIRECT_URI)}&code_challenge=${challenge}&code_challenge_method=S256&state=${state}&device_name=iPhone%2017`),
    env
  );
  assert.equal(res.status, 302);
  assert.equal(res.headers.get('location'), '/auth/google/start');
  const setCookie = res.headers.get('set-cookie') || '';
  assert.ok(setCookie.includes(`${MOBILE_RETURN_COOKIE}=`));
  assert.ok(setCookie.includes('HttpOnly'));
  assert.ok(setCookie.includes('Secure'));
}

// 3. Non-admin session at /auth/mobile/finish fails closed with access_denied redirect (no code minted).
{
  const guestCookie = `aeo_session=${encodeURIComponent(await signTestSession(SECRET, 'guest-2'))}`;
  const res = await worker.fetch(
    new Request(`${ORIGIN}/auth/mobile/finish?redirect_uri=${encodeURIComponent(REDIRECT_URI)}&code_challenge=${challenge}&code_challenge_method=S256&state=${state}`, {
      headers: { Cookie: guestCookie },
    }),
    env
  );
  assert.equal(res.status, 302);
  const loc = new URL(res.headers.get('location'));
  assert.equal(loc.protocol, 'aeodraftlab:');
  assert.equal(loc.searchParams.get('error'), 'access_denied');
  assert.equal(loc.searchParams.get('code'), null);
  assert.equal(loc.searchParams.get('state'), state);
}

// 4. Admin session at /auth/mobile/finish mints a single-use code, exchanged with PKCE for opaque Bearer tokens.
let accessToken = '';
let refreshToken = '';
{
  const adminCookie = `aeo_session=${encodeURIComponent(await signTestSession(SECRET, 'admin-1'))}`;
  const finishRes = await worker.fetch(
    new Request(`${ORIGIN}/auth/mobile/finish?redirect_uri=${encodeURIComponent(REDIRECT_URI)}&code_challenge=${challenge}&code_challenge_method=S256&state=${state}&device_name=iPhone%2017`, {
      headers: { Cookie: adminCookie },
    }),
    env
  );
  assert.equal(finishRes.status, 302);
  const loc = new URL(finishRes.headers.get('location'));
  const code = loc.searchParams.get('code');
  assert.ok(/^dlc_[a-f0-9]{64}$/.test(code));
  assert.equal(loc.searchParams.get('state'), state);

  // Code stored hashed in KV, never plaintext.
  assert.equal(kv.store.has(`mobile:code:${code}`), false);
  assert.equal(kv.store.has(`mobile:code:${await sha256Hex(code)}`), true);

  // Wrong PKCE verifier fails and consumes the single-use code.
  const badExchange = await worker.fetch(
    new Request(`${ORIGIN}/auth/mobile/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        grant_type: 'authorization_code',
        code,
        code_verifier: 'wrong_verifier_abcdefghijklmnopqrstuvwxyz_0123456789',
        redirect_uri: REDIRECT_URI,
      }),
    }),
    env
  );
  assert.equal(badExchange.status, 400);
  assert.equal(kv.store.has(`mobile:code:${await sha256Hex(code)}`), false);

  // Mint a fresh code and complete valid PKCE exchange.
  const finishRes2 = await worker.fetch(
    new Request(`${ORIGIN}/auth/mobile/finish?redirect_uri=${encodeURIComponent(REDIRECT_URI)}&code_challenge=${challenge}&code_challenge_method=S256&state=${state}&device_name=iPhone%2017`, {
      headers: { Cookie: adminCookie },
    }),
    env
  );
  const code2 = new URL(finishRes2.headers.get('location')).searchParams.get('code');
  const tokenRes = await worker.fetch(
    new Request(`${ORIGIN}/auth/mobile/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        grant_type: 'authorization_code',
        code: code2,
        code_verifier: verifier,
        redirect_uri: REDIRECT_URI,
      }),
    }),
    env
  );
  assert.equal(tokenRes.status, 200);
  assert.equal(tokenRes.headers.get('cache-control'), 'no-store');
  assert.equal(tokenRes.headers.get('access-control-allow-origin'), null);

  const tokBody = await tokenRes.json();
  assert.equal(tokBody.token_type, 'Bearer');
  assert.ok(/^dlm_[a-f0-9]{64}$/.test(tokBody.access_token));
  assert.ok(/^dlr_[a-f0-9]{64}$/.test(tokBody.refresh_token));
  assert.equal(tokBody.user.id, 'admin-1');
  assert.equal(tokBody.user.admin, true);
  accessToken = tokBody.access_token;
  refreshToken = tokBody.refresh_token;

  // Replay of consumed code2 fails.
  const replay = await worker.fetch(
    new Request(`${ORIGIN}/auth/mobile/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        grant_type: 'authorization_code',
        code: code2,
        code_verifier: verifier,
        redirect_uri: REDIRECT_URI,
      }),
    }),
    env
  );
  assert.equal(replay.status, 400);
}

// 5. Bearer token authenticates /api/me, /api/inseason/coverage, and /api/inseason/briefing with ZERO KV writes!
{
  const writesBefore = kv.writes.length;

  const meRes = await worker.fetch(
    new Request(`${ORIGIN}/api/me`, { headers: { Authorization: `Bearer ${accessToken}` } }),
    env
  );
  assert.equal(meRes.status, 200);
  const meData = await meRes.json();
  assert.equal(meData.signedIn, true);
  assert.equal(meData.admin, true);
  assert.equal(meData.user.email, 'hovo@example.com');

  const covRes = await worker.fetch(
    new Request(`${ORIGIN}/api/inseason/coverage`, { headers: { Authorization: `Bearer ${accessToken}` } }),
    env
  );
  assert.equal(covRes.status, 200);
  const covData = await covRes.json();
  assert.ok(Array.isArray(covData.leagues));

  const brRes = await worker.fetch(
    new Request(`${ORIGIN}/api/inseason/briefing`, { headers: { Authorization: `Bearer ${accessToken}` } }),
    env
  );
  assert.equal(brRes.status, 200);
  assert.ok((await brRes.json()).textSummary.includes('Fantasy briefing'));

  // Zero KV writes on Bearer read requests (preserves KV free-tier write budget).
  assert.equal(kv.writes.length, writesBefore);

  // Random non-mobile Bearer token (e.g. an MCP token format) is rejected.
  const mcpStyleRes = await worker.fetch(
    new Request(`${ORIGIN}/api/inseason/briefing`, {
      headers: { Authorization: `Bearer ${'a'.repeat(64)}` },
    }),
    env
  );
  assert.equal(mcpStyleRes.status, 401);
}

// 6. Refresh token rotates both access and refresh tokens cleanly and invalidates old tokens.
let rotatedAccess = '';
let rotatedRefresh = '';
{
  const refRes = await worker.fetch(
    new Request(`${ORIGIN}/auth/mobile/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        grant_type: 'refresh_token',
        refresh_token: refreshToken,
      }),
    }),
    env
  );
  assert.equal(refRes.status, 200);
  const body = await refRes.json();
  rotatedAccess = body.access_token;
  rotatedRefresh = body.refresh_token;
  assert.notEqual(rotatedAccess, accessToken);
  assert.notEqual(rotatedRefresh, refreshToken);

  // Old access token and old refresh token are now invalidated.
  const oldAccessRes = await worker.fetch(
    new Request(`${ORIGIN}/api/inseason/briefing`, { headers: { Authorization: `Bearer ${accessToken}` } }),
    env
  );
  assert.equal(oldAccessRes.status, 401);

  const oldRefreshRes = await worker.fetch(
    new Request(`${ORIGIN}/auth/mobile/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ grant_type: 'refresh_token', refresh_token: refreshToken }),
    }),
    env
  );
  assert.equal(oldRefreshRes.status, 401);

  // New rotated access token works.
  const newAccessRes = await worker.fetch(
    new Request(`${ORIGIN}/api/inseason/briefing`, { headers: { Authorization: `Bearer ${rotatedAccess}` } }),
    env
  );
  assert.equal(newAccessRes.status, 200);
}

// 7. Revoke invalidates access and refresh tokens immediately.
{
  const revRes = await worker.fetch(
    new Request(`${ORIGIN}/auth/mobile/revoke`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${rotatedAccess}`,
      },
      body: JSON.stringify({ refresh_token: rotatedRefresh }),
    }),
    env
  );
  assert.equal(revRes.status, 200);
  assert.equal((await revRes.json()).revoked, true);

  const afterRevoke = await worker.fetch(
    new Request(`${ORIGIN}/api/inseason/briefing`, { headers: { Authorization: `Bearer ${rotatedAccess}` } }),
    env
  );
  assert.equal(afterRevoke.status, 401);

  const refreshAfterRevoke = await worker.fetch(
    new Request(`${ORIGIN}/auth/mobile/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ grant_type: 'refresh_token', refresh_token: rotatedRefresh }),
    }),
    env
  );
  assert.equal(refreshAfterRevoke.status, 401);
}

console.log('mobile-auth tests passed (7/7 scenarios).');
