// Native iOS companion OAuth2 PKCE + opaque Bearer token authentication.
// Reuses the existing Google OAuth callback (/auth/google/callback) via a
// short-lived return cookie so no new Google Cloud Console redirect URI is
// required. All tokens are opaque, SHA-256 hashed in KV, strictly admin-only,
// isolated from MCP and Yahoo tokens, and verified with read-only KV lookups
// to protect the Cloudflare KV daily write budget.

export const MOBILE_RETURN_COOKIE = "aeo_mobile_return";
export const MOBILE_REDIRECT_URIS = new Set(["aeodraftlab://auth/callback"]);

const CODE_PREFIX = "dlc_";
const ACCESS_PREFIX = "dlm_";
const REFRESH_PREFIX = "dlr_";

export const MOBILE_CODE_TTL_SEC = 120;
export const MOBILE_ACCESS_TTL_SEC = 7 * 86400;
export const MOBILE_REFRESH_TTL_SEC = 90 * 86400;

const NO_STORE_JSON = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
  "Pragma": "no-cache",
  "X-Content-Type-Options": "nosniff",
};

function jsonRes(body, status = 200, extra = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...NO_STORE_JSON, ...extra },
  });
}

function redirectRes(location, cookies = []) {
  const headers = new Headers({
    Location: location,
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  for (const c of cookies) headers.append("Set-Cookie", c);
  return new Response(null, { status: 302, headers });
}

function randomHex(bytes = 32) {
  const raw = new Uint8Array(bytes);
  crypto.getRandomValues(raw);
  return [...raw].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function sha256Hex(value) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(value)));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function pkceS256Challenge(verifier) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(verifier)));
  const binary = String.fromCharCode(...new Uint8Array(buf));
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function safeEqual(a, b) {
  const sa = String(a || "");
  const sb = String(b || "");
  if (sa.length !== sb.length) return false;
  let diff = 0;
  for (let i = 0; i < sa.length; i++) diff |= sa.charCodeAt(i) ^ sb.charCodeAt(i);
  return diff === 0;
}

function readCookie(req, name) {
  const raw = req.headers.get("Cookie") || req.headers.get("cookie") || "";
  for (const part of raw.split(";")) {
    const trimmed = part.trim();
    if (!trimmed.startsWith(name + "=")) continue;
    try {
      return decodeURIComponent(trimmed.slice(name.length + 1));
    } catch {
      return "";
    }
  }
  return "";
}

function makeCookie(name, value, maxAgeSeconds) {
  return `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAgeSeconds}`;
}

export function readMobileReturn(req) {
  const target = readCookie(req, MOBILE_RETURN_COOKIE);
  if (!target.startsWith("/auth/mobile/finish?") || target.length > 2048) return null;
  return target;
}

export function clearMobileReturnCookie() {
  return makeCookie(MOBILE_RETURN_COOKIE, "", 0);
}

function sanitizeDeviceName(raw) {
  return String(raw || "")
    .replace(/[\r\n\t]+/g, " ")
    .trim()
    .slice(0, 64);
}

function validateAuthParams(q) {
  const redirectUri = String(q.get("redirect_uri") || "").trim();
  if (!MOBILE_REDIRECT_URIS.has(redirectUri)) {
    return { error: "invalid_redirect_uri" };
  }
  const method = String(q.get("code_challenge_method") || "").trim();
  if (method !== "S256") {
    return { error: "invalid_code_challenge_method" };
  }
  const codeChallenge = String(q.get("code_challenge") || "").trim();
  if (!/^[A-Za-z0-9_-]{43,128}$/.test(codeChallenge)) {
    return { error: "invalid_code_challenge" };
  }
  const state = String(q.get("state") || "").trim();
  if (!/^[A-Za-z0-9._~-]{8,512}$/.test(state)) {
    return { error: "invalid_state" };
  }
  const deviceName = sanitizeDeviceName(q.get("device_name"));
  return { redirectUri, codeChallenge, state, deviceName };
}

function buildCallbackUrl(redirectUri, params) {
  const target = new URL(redirectUri);
  for (const [k, v] of Object.entries(params)) {
    if (v != null && v !== "") target.searchParams.set(k, String(v));
  }
  return target.toString();
}

async function parseTokenBody(req) {
  const ct = String(req.headers.get("content-type") || "").toLowerCase();
  if (ct.includes("application/json")) {
    const obj = await req.json().catch(() => null);
    return obj && typeof obj === "object" ? obj : null;
  }
  if (ct.includes("application/x-www-form-urlencoded")) {
    const text = await req.text().catch(() => "");
    const usp = new URLSearchParams(text);
    return Object.fromEntries(usp.entries());
  }
  // Fallback: try JSON if content-type was omitted or generic.
  const obj = await req.json().catch(() => null);
  return obj && typeof obj === "object" ? obj : null;
}

async function issueMobileTokens(kv, user, deviceName, now = Date.now()) {
  const accessToken = ACCESS_PREFIX + randomHex(32);
  const refreshToken = REFRESH_PREFIX + randomHex(32);
  const [accessHash, refreshHash] = await Promise.all([
    sha256Hex(accessToken),
    sha256Hex(refreshToken),
  ]);
  const accessExpiresAt = now + MOBILE_ACCESS_TTL_SEC * 1000;
  const refreshExpiresAt = now + MOBILE_REFRESH_TTL_SEC * 1000;

  await Promise.all([
    kv.put(
      `mobile:access:${accessHash}`,
      JSON.stringify({
        userId: user.id,
        deviceName,
        createdAt: now,
        expiresAt: accessExpiresAt,
      }),
      { expirationTtl: MOBILE_ACCESS_TTL_SEC }
    ),
    kv.put(
      `mobile:refresh:${refreshHash}`,
      JSON.stringify({
        userId: user.id,
        deviceName,
        accessHash,
        createdAt: now,
        expiresAt: refreshExpiresAt,
      }),
      { expirationTtl: MOBILE_REFRESH_TTL_SEC }
    ),
  ]);

  return {
    access_token: accessToken,
    refresh_token: refreshToken,
    token_type: "Bearer",
    expires_in: MOBILE_ACCESS_TTL_SEC,
    refresh_expires_in: MOBILE_REFRESH_TTL_SEC,
    user: {
      id: user.id,
      email: user.email || "",
      name: user.name || "",
      picture: user.picture || "",
      admin: true,
    },
  };
}

// Read-only KV lookup for mobile Bearer tokens (`Authorization: Bearer dlm_...`).
// Ignores MCP tokens or any other Bearer token format so auth scopes stay strictly isolated.
export async function resolveMobileBearerUser(request, kv, now = Date.now()) {
  if (!kv) return null;
  const auth = request.headers.get("Authorization") || request.headers.get("authorization") || "";
  const m = /^Bearer\s+(dlm_[a-f0-9]{64})$/i.exec(auth.trim());
  if (!m) return null;
  const token = m[1].toLowerCase();
  const hash = await sha256Hex(token);
  const rec = await kv.get(`mobile:access:${hash}`, { type: "json" });
  if (!rec || !rec.userId || Number(rec.expiresAt) <= now) return null;
  const user = await kv.get(`user:${rec.userId}`, { type: "json" });
  if (!user || !user.admin) return null;
  return user;
}

export async function handleMobileAuth(request, env, url, deps) {
  const path = url.pathname;
  const kv = env.MOCKS;
  const now = typeof deps?.now === "function" ? deps.now() : Date.now();

  if (path === "/auth/mobile/start") {
    if (request.method !== "GET") return jsonRes({ error: "method_not_allowed" }, 405);
    if (!deps?.accountsOn) {
      return jsonRes({ error: "accounts_not_configured" }, 500);
    }
    const parsed = validateAuthParams(url.searchParams);
    if (parsed.error) return jsonRes({ error: parsed.error }, 400);

    const finishParams = new URLSearchParams({
      redirect_uri: parsed.redirectUri,
      code_challenge: parsed.codeChallenge,
      code_challenge_method: "S256",
      state: parsed.state,
    });
    if (parsed.deviceName) finishParams.set("device_name", parsed.deviceName);
    const finishPath = `/auth/mobile/finish?${finishParams.toString()}`;

    const forceLogin = url.searchParams.get("prompt") === "login";
    const me = !forceLogin && deps?.getCookieUser ? await deps.getCookieUser(request) : null;
    if (me && !me.accountsOff && me.admin) {
      return redirectRes(finishPath, [clearMobileReturnCookie()]);
    }
    return redirectRes("/auth/google/start", [makeCookie(MOBILE_RETURN_COOKIE, finishPath, 600)]);
  }

  if (path === "/auth/mobile/finish") {
    if (request.method !== "GET") return jsonRes({ error: "method_not_allowed" }, 405);
    if (!deps?.accountsOn) return jsonRes({ error: "accounts_not_configured" }, 500);
    if (!kv) return jsonRes({ error: "kv_unavailable" }, 503);

    const parsed = validateAuthParams(url.searchParams);
    if (parsed.error) return jsonRes({ error: parsed.error }, 400);

    const me = deps?.getCookieUser ? await deps.getCookieUser(request) : null;
    if (!me || me.accountsOff) {
      return redirectRes(
        buildCallbackUrl(parsed.redirectUri, {
          error: "login_required",
          state: parsed.state,
        }),
        [clearMobileReturnCookie()]
      );
    }
    if (!me.admin) {
      return redirectRes(
        buildCallbackUrl(parsed.redirectUri, {
          error: "access_denied",
          error_description: "admin_required",
          state: parsed.state,
        }),
        [clearMobileReturnCookie()]
      );
    }

    const code = CODE_PREFIX + randomHex(32);
    const codeHash = await sha256Hex(code);
    await kv.put(
      `mobile:code:${codeHash}`,
      JSON.stringify({
        userId: me.id,
        redirectUri: parsed.redirectUri,
        codeChallenge: parsed.codeChallenge,
        deviceName: parsed.deviceName,
        expiresAt: now + MOBILE_CODE_TTL_SEC * 1000,
      }),
      { expirationTtl: MOBILE_CODE_TTL_SEC }
    );

    return redirectRes(
      buildCallbackUrl(parsed.redirectUri, {
        code,
        state: parsed.state,
      }),
      [clearMobileReturnCookie()]
    );
  }

  if (path === "/auth/mobile/token") {
    if (request.method !== "POST") return jsonRes({ error: "method_not_allowed" }, 405);
    if (!deps?.accountsOn) return jsonRes({ error: "accounts_not_configured" }, 500);
    if (!kv) return jsonRes({ error: "kv_unavailable" }, 503);

    const body = await parseTokenBody(request);
    if (!body) return jsonRes({ error: "invalid_request" }, 400);

    const grantType = String(body.grant_type || "").trim();

    if (grantType === "authorization_code") {
      const code = String(body.code || "").trim();
      const verifier = String(body.code_verifier || "").trim();
      const redirectUri = String(body.redirect_uri || "").trim();
      if (
        !/^dlc_[a-f0-9]{64}$/.test(code) ||
        !/^[A-Za-z0-9._~-]{43,128}$/.test(verifier) ||
        !MOBILE_REDIRECT_URIS.has(redirectUri)
      ) {
        return jsonRes({ error: "invalid_grant" }, 400);
      }

      const codeKey = `mobile:code:${await sha256Hex(code)}`;
      const rec = await kv.get(codeKey, { type: "json" });
      if (!rec) return jsonRes({ error: "invalid_grant" }, 400);
      // Delete immediately so authorization codes are strictly single-use.
      await kv.delete(codeKey);

      if (Number(rec.expiresAt) <= now || rec.redirectUri !== redirectUri) {
        return jsonRes({ error: "invalid_grant" }, 400);
      }
      const computedChallenge = await pkceS256Challenge(verifier);
      if (!safeEqual(computedChallenge, rec.codeChallenge)) {
        return jsonRes({ error: "invalid_grant" }, 400);
      }

      const user = await kv.get(`user:${rec.userId}`, { type: "json" });
      if (!user || !user.admin) {
        return jsonRes({ error: "access_denied" }, 403);
      }

      const deviceName = sanitizeDeviceName(body.device_name || rec.deviceName);
      const tokens = await issueMobileTokens(kv, user, deviceName, now);
      return jsonRes(tokens, 200);
    }

    if (grantType === "refresh_token") {
      const refreshToken = String(body.refresh_token || "").trim();
      if (!/^dlr_[a-f0-9]{64}$/.test(refreshToken)) {
        return jsonRes({ error: "invalid_grant" }, 401);
      }
      const refreshKey = `mobile:refresh:${await sha256Hex(refreshToken)}`;
      const rec = await kv.get(refreshKey, { type: "json" });
      if (!rec) return jsonRes({ error: "invalid_grant" }, 401);

      // Rotate: always invalidate prior refresh token (and its paired access token).
      const deletions = [kv.delete(refreshKey)];
      if (rec.accessHash) deletions.push(kv.delete(`mobile:access:${rec.accessHash}`));
      await Promise.all(deletions);

      if (Number(rec.expiresAt) <= now) {
        return jsonRes({ error: "invalid_grant" }, 401);
      }

      const user = await kv.get(`user:${rec.userId}`, { type: "json" });
      if (!user || !user.admin) {
        return jsonRes({ error: "access_denied" }, 403);
      }

      const deviceName = sanitizeDeviceName(body.device_name || rec.deviceName);
      const tokens = await issueMobileTokens(kv, user, deviceName, now);
      return jsonRes(tokens, 200);
    }

    return jsonRes({ error: "unsupported_grant_type" }, 400);
  }

  if (path === "/auth/mobile/revoke") {
    if (request.method !== "POST") return jsonRes({ error: "method_not_allowed" }, 405);
    if (!kv) return jsonRes({ error: "kv_unavailable" }, 503);

    const body = (await parseTokenBody(request)) || {};
    const auth = request.headers.get("Authorization") || request.headers.get("authorization") || "";
    const bearerMatch = /^Bearer\s+(dlm_[a-f0-9]{64})$/i.exec(auth.trim());

    const accessToken = String(body.access_token || (bearerMatch ? bearerMatch[1] : "") || "").trim().toLowerCase();
    const refreshToken = String(body.refresh_token || "").trim().toLowerCase();

    const deletions = [];
    if (/^dlm_[a-f0-9]{64}$/.test(accessToken)) {
      deletions.push(kv.delete(`mobile:access:${await sha256Hex(accessToken)}`));
    }
    if (/^dlr_[a-f0-9]{64}$/.test(refreshToken)) {
      const rKey = `mobile:refresh:${await sha256Hex(refreshToken)}`;
      const existing = await kv.get(rKey, { type: "json" });
      deletions.push(kv.delete(rKey));
      if (existing?.accessHash) {
        deletions.push(kv.delete(`mobile:access:${existing.accessHash}`));
      }
    }
    await Promise.all(deletions);
    return jsonRes({ ok: true, revoked: deletions.length > 0 }, 200);
  }

  return jsonRes({ error: "not_found" }, 404);
}
