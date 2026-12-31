// Private, read-only MCP bridge for Draft Lab's authenticated fantasy data.
// OAuth tokens are opaque, SHA-256 indexed in KV, user-bound, short-lived, scoped,
// and never contain Yahoo credentials. Supports ChatGPT, Claude, Gemini, and
// localhost desktop MCP clients (e.g. Antigravity) via RFC 7591 dynamic client
// registration restricted to an explicit allowlist of trusted callback hosts.
import { validateClaimQueue, effectiveUsableDates } from "./claim-queue.js";
import { RANKER_FORMATS, RANKER_WINDOWS, RANKER_DECISIONS, RANKER_TIMEFRAMES } from "./ranker-calibration.js";
import { OPINION_SCOPES, OPINION_STANCES } from "./player-opinions.js";

const CLIENT = "https://chatgpt.com/oauth/client.json";
const REDIRECT = "https://chatgpt.com/connector_platform_oauth_redirect";
const STATIC_CLIENTS = new Map([
  [CLIENT, { clientId: CLIENT, clientName: "ChatGPT", redirectUris: [REDIRECT, "https://chat.openai.com/aip/oauth/callback"] }]
]);
const TRUSTED_HTTPS_HOSTS = new Set([
  "chatgpt.com",
  "chat.openai.com",
  "platform.openai.com",
  "claude.ai",
  "claude.com",
  "gemini.google.com",
  "aistudio.google.com",
  "codeassist.google.com",
  "antigravity.google",
  "vertexaisearch.cloud.google.com",
  "oauth.googleusercontent.com",
  "oauth-redirect.googleusercontent.com",
  "oauth-redirect-sandbox.googleusercontent.com",
  "oauth-redirect-test.googleusercontent.com"
]);
const GOOGLE_OAUTH_REDIRECT_HOST_RE = /^oauth-redirect(?:-[a-z0-9-]+)?\.googleusercontent\.com$/;
const CLIENT_TTL = 2592000;
const SCOPE = "trades:read";
const ROSTER_SCOPE = "rosters:read";
const COVERAGE_SCOPE = "coverage:read";
const ANALYSIS_SCOPE = "analysis:read";
const SCOPES = [SCOPE, ROSTER_SCOPE, COVERAGE_SCOPE, ANALYSIS_SCOPE];
const ALLOWED_SCOPES = new Set(SCOPES);
function isTrustedHttpsHost(hostname) {
  const host = String(hostname || "").toLowerCase();
  return TRUSTED_HTTPS_HOSTS.has(host) || GOOGLE_OAUTH_REDIRECT_HOST_RE.test(host);
}
function isTrustedRedirectUri(raw) {
  try {
    const u = new URL(String(raw || ""));
    if (u.protocol === "https:" && isTrustedHttpsHost(u.hostname)) return true;
    if (u.protocol === "http:" && (u.hostname === "127.0.0.1" || u.hostname === "localhost")) return true;
    return false;
  } catch {
    return false;
  }
}
function inferClientName(redirectUris = [], provided = "") {
  const clean = String(provided || "").trim().slice(0, 64);
  if (clean) return clean;
  const first = String(redirectUris[0] || "").toLowerCase();
  if (first.includes("claude.ai") || first.includes("claude.com")) return "Claude";
  if (first.includes("chatgpt.com") || first.includes("openai.com")) return "ChatGPT";
  if (
    first.includes("gemini.google.com") ||
    first.includes("vertexaisearch.cloud.google.com") ||
    first.includes("oauth-redirect") ||
    first.includes("google")
  ) return "Gemini";
  if (first.includes("127.0.0.1") || first.includes("localhost")) return "Local MCP Client";
  return "MCP Client";
}
function normalizeResource(raw, origin) {
  if (raw == null || String(raw).trim() === "") return origin + "/mcp";
  const cleaned = String(raw).trim().replace(/\/+$/, "");
  if (cleaned === origin + "/mcp" || cleaned === origin) return origin + "/mcp";
  return null;
}
async function resolveClient(kv, clientId, redirectUri = "") {
  const id = String(clientId || "").trim();
  if (!id) return null;
  if (STATIC_CLIENTS.has(id)) return STATIC_CLIENTS.get(id);
  if (/^dcr_[a-f0-9]{32}$/.test(id)) {
    return await kv.get("mcp:client:" + id, { type: "json" });
  }
  // Support MCP Client ID Metadata Documents hosted on explicitly trusted domains
  // (e.g. claude.ai, gemini.google.com, chatgpt.com) without requiring prior /oauth/register.
  try {
    const u = new URL(id);
    if (u.protocol === "https:" && isTrustedHttpsHost(u.hostname)) {
      const uris = redirectUri && isTrustedRedirectUri(redirectUri) ? [redirectUri] : [];
      return { clientId: id, clientName: inferClientName(uris.length ? uris : [id]), redirectUris: uris, isMetadataDoc: true };
    }
  } catch {}
  return null;
}
function scopeAllowed(scope, required) {
  return String(scope || "").split(/\s+/).includes(required);
}
const CONSENT_COOKIE = "aeo_mcp_consent";
const RETURN_COOKIE = "aeo_mcp_return";
const JSON_HEADERS = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
const AUTH_TTL = 120;
const ACCESS_TTL = 3600;
const REFRESH_TTL = 2592000;
function response(value, status = 200, extra = {}) {
  return new Response(JSON.stringify(value), { status, headers: { ...JSON_HEADERS, ...extra } });
}
function html(body, status = 200, extra = {}) {
  return new Response(body, { status, headers: {
    "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store",
    "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
    "X-Content-Type-Options": "nosniff", ...extra
  } });
}
function randomToken() {
  const raw = new Uint8Array(32);
  crypto.getRandomValues(raw);
  return [...raw].map(x => x.toString(16).padStart(2, "0")).join("");
}
async function digest(value) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(bytes)].map(x => x.toString(16).padStart(2, "0")).join("");
}
async function pkce(verifier) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  const binary = String.fromCharCode(...new Uint8Array(bytes));
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function cookie(req, key) {
  const raw = req.headers.get("cookie") || "";
  const found = raw.split(";").map(x => x.trim()).find(x => x.startsWith(key + "="));
  if (!found) return "";
  try { return decodeURIComponent(found.substring(key.length + 1)); } catch { return ""; }
}
function setCookie(key, value, age, sameSite = "Lax") {
  return key + "=" + encodeURIComponent(value) + "; Path=/; Secure; HttpOnly; SameSite=" + sameSite + "; Max-Age=" + age;
}
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
function redirect(uri, cookies = []) {
  const headers = new Headers({ Location: uri, "Cache-Control": "no-store" });
  for (const item of cookies) headers.append("Set-Cookie", item);
  return new Response(null, { status: 302, headers });
}
function OAuthError(name, code = 400) {
  return response({ error: name }, code);
}
async function oauthRegister(req, kv) {
  if (req.method !== "POST") return OAuthError("method_not_allowed", 405);
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return OAuthError("invalid_client_metadata");
  const uris = Array.isArray(body.redirect_uris) ? body.redirect_uris.map(u => String(u || "").trim()).filter(Boolean) : [];
  if (!uris.length || uris.length > 20 || uris.some(u => !isTrustedRedirectUri(u))) {
    const rejectedHosts = uris
      .filter(u => !isTrustedRedirectUri(u))
      .map(u => { try { return new URL(u).hostname; } catch { return "invalid-url"; } });
    console.warn({ event: "mcp_dcr_rejected_redirect", count: uris.length, rejectedHosts });
    return OAuthError("invalid_redirect_uri");
  }
  const clientId = "dcr_" + randomToken().slice(0, 32);
  const clientName = inferClientName(uris, body.client_name);
  const rec = { clientId, clientName, redirectUris: uris, createdAt: Date.now() };
  await kv.put("mcp:client:" + clientId, JSON.stringify(rec), { expirationTtl: CLIENT_TTL });
  return response({
    client_id: clientId,
    client_id_issued_at: Math.floor(rec.createdAt / 1000),
    client_name: clientName,
    redirect_uris: uris,
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
    token_endpoint_auth_method: "none"
  }, 201);
}
async function authorizeParameters(url, origin, kv) {
  const q = url.searchParams;
  const redirectUri = String(q.get("redirect_uri") || "").trim();
  const client = await resolveClient(kv, q.get("client_id"), redirectUri);
  if (!client || !redirectUri || !client.redirectUris.includes(redirectUri) || !isTrustedRedirectUri(redirectUri)) return null;
  if (q.get("response_type") !== "code" || q.get("code_challenge_method") !== "S256") return null;
  const challenge = q.get("code_challenge") || "";
  if (!/^[A-Za-z0-9_-]{43,128}$/.test(challenge)) return null;
  const resource = normalizeResource(q.get("resource"), origin);
  if (!resource) return null;
  const rawScopes = (q.get("scope") || "").split(/\s+/).filter(Boolean);
  const scopes = rawScopes.length ? [...new Set(rawScopes)] : [...SCOPES];
  if (scopes.some(scope => !ALLOWED_SCOPES.has(scope))) return null;
  const state = q.get("state") || "";
  if (state.length > 2048) return null;
  return { clientId: client.clientId, clientName: client.clientName, redirectUri, resource, challenge, state, scope: scopes.join(" ") };
}
function responseToClient(params, origin, additional) {
  const target = new URL(params.redirectUri);
  for (const [key, value] of Object.entries(additional)) if (value != null) target.searchParams.set(key, value);
  if (params.state) target.searchParams.set("state", params.state);
  target.searchParams.set("iss", origin);
  return redirect(target.toString(), [setCookie(CONSENT_COOKIE, "", 0, "Strict")]);
}
async function issueTokens(kv, origin, subject, scope = SCOPE, clientId = CLIENT) {
  const accessToken = randomToken(), refreshToken = randomToken();
  const base = { subject, clientId, resource: origin + "/mcp", scope };
  await Promise.all([
    kv.put("mcp:access:" + await digest(accessToken), JSON.stringify({ ...base, expiresAt: Date.now() + ACCESS_TTL * 1000 }), { expirationTtl: ACCESS_TTL }),
    kv.put("mcp:refresh:" + await digest(refreshToken), JSON.stringify({ ...base, expiresAt: Date.now() + REFRESH_TTL * 1000 }), { expirationTtl: REFRESH_TTL })
  ]);
  return response({ access_token: accessToken, token_type: "Bearer", expires_in: ACCESS_TTL, refresh_token: refreshToken, scope },
    200, { Pragma: "no-cache" });
}
function readTokenClientId(req, form) {
  const fromForm = String(form.get("client_id") || "").trim();
  if (fromForm) return fromForm;
  const auth = req.headers.get("authorization") || "";
  const m = /^Basic\s+([A-Za-z0-9+/=]+)$/i.exec(auth);
  if (!m) return "";
  try {
    const decoded = atob(m[1]);
    return decoded.split(":")[0] || "";
  } catch {
    return "";
  }
}
async function oauthToken(req, kv, origin) {
  if (req.method !== "POST") return OAuthError("method_not_allowed", 405);
  const form = await req.formData().catch(() => null);
  if (!form) return OAuthError("invalid_request");
  const grant = String(form.get("grant_type") || "");
  const clientId = readTokenClientId(req, form);
  const client = await resolveClient(kv, clientId, String(form.get("redirect_uri") || "").trim());
  const resource = normalizeResource(form.get("resource"), origin);
  if (!client || !resource) return OAuthError("invalid_client", 401);
  if (grant === "authorization_code") {
    const code = String(form.get("code") || ""), verifier = String(form.get("code_verifier") || "");
    if (!/^[a-f0-9]{64}$/.test(code) || !/^[A-Za-z0-9._~\-]{43,128}$/.test(verifier)) return OAuthError("invalid_grant");
    const key = "mcp:code:" + await digest(code);
    const rec = await kv.get(key, { type: "json" });
    if (!rec || rec.expiresAt < Date.now() || rec.clientId !== client.clientId ||
        rec.redirectUri !== form.get("redirect_uri") || rec.resource !== resource ||
        rec.challenge !== await pkce(verifier)) return OAuthError("invalid_grant");
    await kv.delete(key);
    return issueTokens(kv, origin, rec.subject, rec.scope, client.clientId);
  }
  if (grant === "refresh_token") {
    const token = String(form.get("refresh_token") || "");
    if (!/^[a-f0-9]{64}$/.test(token)) return OAuthError("invalid_grant");
    const key = "mcp:refresh:" + await digest(token);
    const rec = await kv.get(key, { type: "json" });
    if (!rec || rec.expiresAt < Date.now() || rec.clientId !== client.clientId ||
        rec.resource !== resource || !rec.scope ||
        rec.scope.split(/\s+/).some(scope => !ALLOWED_SCOPES.has(scope))) return OAuthError("invalid_grant");
    await kv.delete(key);
    return issueTokens(kv, origin, rec.subject, rec.scope, client.clientId);
  }
  return OAuthError("unsupported_grant_type");
}
async function oauthAuthorize(req, env, kv, origin, deps) {
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) return html("Draft Lab Google sign-in is required for this connector.", 503);
  if (req.method === "GET") {
    const url = new URL(req.url);
    const params = await authorizeParameters(url, origin, kv);
    if (!params) return html("Unsupported OAuth client, redirect, resource, scope or PKCE request.", 400);
    const me = await deps.getUser(req);
    if (!me) {
      const relativeReturn = url.pathname + url.search;
      if (relativeReturn.length > 2500) return html("OAuth request is too long.", 400);
      return html("<!doctype html><meta charset='utf-8'><title>Draft Lab sign-in</title>" +
        "<h2>Sign in to Draft Lab</h2><p>Only the Draft Lab owner can authorize read-only fantasy data access.</p>" +
        "<p><a href='/auth/google/start'>Sign in with Google</a></p>", 200,
        { "Set-Cookie": setCookie(RETURN_COOKIE, relativeReturn, 600) });
    }
    if (!me.admin || me.accountsOff) return html("Only the signed-in Draft Lab administrator may authorize this connection.", 403);
    const consent = randomToken();
    await kv.put("mcp:consent:" + await digest(consent),
      JSON.stringify({ params, subject: me.id, expiresAt: Date.now() + 600000 }), { expirationTtl: 600 });
    const accessDescription = [
      scopeAllowed(params.scope, SCOPE) ? "pending Yahoo fantasy trade offers" : "",
      scopeAllowed(params.scope, ROSTER_SCOPE) ? "Yahoo NHL rosters, scoring settings and available players" : "",
      scopeAllowed(params.scope, COVERAGE_SCOPE) ? "in-season coverage status and 5-minute briefings" : "",
      scopeAllowed(params.scope, ANALYSIS_SCOPE) ? "league snapshots, category gaps, trade partners, roto progression, roto games-cap start-worthiness, waiver opportunities, auction reviews, guillotine FAAB history, Ranker calibration, saved player opinions and claim-queue validation" : ""
    ].filter(Boolean).join(", ");
    const clientLabel = escapeHtml(params.clientName || "MCP client");
    const redirectOrigin = new URL(params.redirectUri).origin;
    return html("<!doctype html><html><head><meta charset='utf-8'><title>Authorize Draft Lab</title></head><body>" +
      "<h2>Connect AEO Draft Lab to " + clientLabel + "?</h2><p>Signed in as " + escapeHtml(me.email || me.name || "Draft Lab administrator") + ".</p>" +
      "<p>This grants " + clientLabel + " <strong>read-only access to " + escapeHtml(accessDescription) + "</strong> in connected Draft Lab leagues.</p>" +
      "<p>" + clientLabel + " will not receive your Yahoo credentials. Roster changes, waiver claims, and trade actions are not supported.</p>" +
      "<form method='post' action='/oauth/authorize'><input type='hidden' name='consent' value='" + consent + "'>" +
      "<button type='submit' name='decision' value='approve'>Authorize read-only access</button> " +
      "<button type='submit' name='decision' value='deny'>Cancel</button></form></body></html>",
      200, {
        "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self' " + redirectOrigin + "; base-uri 'none'; frame-ancestors 'none'",
        "Set-Cookie": setCookie(CONSENT_COOKIE, consent, 600, "Strict")
      });
  }
  if (req.method !== "POST") return OAuthError("method_not_allowed", 405);
  const requestOrigin = req.headers.get("origin");
  if (requestOrigin && requestOrigin !== origin) return OAuthError("invalid_request", 403);
  const me = await deps.getUser(req);
  if (!me || !me.admin || me.accountsOff) return OAuthError("access_denied", 403);
  const body = await req.formData().catch(() => null);
  const consent = String(body?.get("consent") || "");
  if (!/^[a-f0-9]{64}$/.test(consent) || cookie(req, CONSENT_COOKIE) !== consent) return OAuthError("invalid_request", 403);
  const key = "mcp:consent:" + await digest(consent);
  const rec = await kv.get(key, { type: "json" });
  if (!rec || rec.subject !== me.id || rec.expiresAt < Date.now()) return OAuthError("access_denied", 403);
  await kv.delete(key);
  if (body.get("decision") !== "approve") return responseToClient(rec.params, origin, { error: "access_denied" });
  const code = randomToken();
  await kv.put("mcp:code:" + await digest(code),
    JSON.stringify({ ...rec.params, subject: me.id, expiresAt: Date.now() + AUTH_TTL * 1000 }), { expirationTtl: AUTH_TTL });
  return responseToClient(rec.params, origin, { code });
}
function challenge(origin) {
  return response({ error: "unauthorized" }, 401, {
    "WWW-Authenticate": 'Bearer resource_metadata="' + origin + '/.well-known/oauth-protected-resource/mcp", scope="' + SCOPES.join(" ") + '"'
  });
}
async function mcpAccess(req, kv, origin) {
  const match = /^Bearer ([a-f0-9]{64})$/i.exec(req.headers.get("authorization") || "");
  if (!match) return null;
  const rec = await kv.get("mcp:access:" + await digest(match[1]), { type: "json" });
  if (!rec || rec.expiresAt < Date.now() || !rec.clientId ||
      rec.resource !== origin + "/mcp" || !rec.scope ||
      rec.scope.split(/\s+/).some(scope => !ALLOWED_SCOPES.has(scope))) return null;
  const user = await kv.get("user:" + rec.subject, { type: "json" });
  if (!user || !user.admin) return null;
  return rec;
}
const TOOLS = [
  { name: "list_yahoo_leagues", description: "List your Yahoo league profiles configured in AEO Draft Lab, with the exact league ID to use for pending trade reads. Read only.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } },
  { name: "get_pending_trades", description: "Fetch the live incoming and outgoing pending Yahoo fantasy trade proposals for your own team in an AEO Draft Lab league. Returns the players on each side. Use this when asked about trade offers; this is NOT FantasyPros Trade Finder and does not place or approve trades.",
    inputSchema: { type: "object", properties: { league: { type: "string", description: "Draft Lab league profile slug, e.g. aeok-auction." } }, required: ["league"], additionalProperties: false },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: false, openWorldHint: true } },
  { name: "get_yahoo_hockey_snapshot", description: "Read your actual Yahoo NHL team roster, league scoring and lineup slots, FAAB and available waiver players through the existing Yahoo OAuth connection. Use view=roster for a compact team-only result, view=waivers to also get paginated available players. Default is a fresh Yahoo read, and failed reads cannot silently return stale data. Read-only: no lineup or claim transactions.",
    inputSchema: { type: "object", properties: {
      league: { type: "string", description: "Draft Lab league slug, discovered through list_yahoo_leagues." },
      view: { type: "string", enum: ["roster", "waivers"], description: "roster=team and scoring only; waivers=also available candidates. Defaults to roster." },
      refresh: { type: "boolean", description: "True/default fetches Yahoo live; false reads the last cached export, clearly marked as historical." },
      available_status: { type: "string", enum: ["all", "W", "FA"], description: "Filter available players by waiver, free agency or all." },
      offset: { type: "integer", minimum: 0, maximum: 400, description: "Offset into matching available candidates." },
      limit: { type: "integer", minimum: 1, maximum: 200, description: "Maximum candidates returned per call; defaults to 100." }
    }, required: ["league"], additionalProperties: false },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: false, openWorldHint: true } },
  { name: "get_coverage_summary", description: "Read the consolidated 5-state in-season safety coverage ledger across pilot and tracked leagues (VERIFIED_SAFE, ACTION_REQUIRED, PARTIAL, UNVERIFIED, ERROR). Read only.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } },
  { name: "get_daily_briefing", description: "Read the 5-minute consolidated fantasy briefing (coverage counts, grouped lineup/settings actions, recent waiver/FAAB outcomes, newly dropped watchlist, advisories, and uncertainty notes) plus a voice-ready text summary. Read only.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } },
  { name: "get_league_snapshot", description: "Read the cached league snapshot bundle (safe profile metadata, coverage, roster/pool freshness, IR check, settings summary, and transaction scan) with provenance. Read only.",
    inputSchema: { type: "object", properties: { league: { type: "string", description: "Draft Lab league slug." } }, required: ["league"], additionalProperties: false },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } },
  { name: "get_category_gaps", description: "Compute per-category gap-to-ahead and cushion-to-behind for an NBA or NHL roto league using cached live Yahoo standings (rotoCurrent). Read only.",
    inputSchema: { type: "object", properties: {
      league: { type: "string", description: "Draft Lab league slug." },
      teamId: { type: "string", description: "Optional team id; defaults to the team marked mine." }
    }, required: ["league"], additionalProperties: false },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } },
  { name: "get_trade_partners", description: "Rank complementary trade partners for an NBA or NHL roto league using cached live Yahoo standings (rotoCurrent). Read only.",
    inputSchema: { type: "object", properties: {
      league: { type: "string", description: "Draft Lab league slug." },
      teamId: { type: "string", description: "Optional team id; defaults to the team marked mine." },
      topN: { type: "integer", minimum: 1, maximum: 20, description: "Max partners to return; defaults to 5." }
    }, required: ["league"], additionalProperties: false },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } },
  { name: "get_auction_review", description: "Review cached official auction purchase totals (excludes unvalued players honestly unless values are supplied). Read only.",
    inputSchema: { type: "object", properties: {
      league: { type: "string", description: "Draft Lab league slug." },
      topN: { type: "integer", minimum: 1, maximum: 20, description: "Max bargains/overpays; defaults to 5." }
    }, required: ["league"], additionalProperties: false },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } },
  { name: "get_guillotine_history", description: "Reconstruct guillotine FAAB historical market liquidity, surviving team counts, eliminated dead budget, and contextualized bids from archived Yahoo transactions. Read only.",
    inputSchema: { type: "object", properties: {
      league: { type: "string", description: "Draft Lab league slug." },
      season: { type: "string", description: "Optional 4-digit season year (YYYY) for a prior archived season." },
      startingBudget: { type: "integer", minimum: 1, maximum: 100000, description: "Optional starting FAAB budget per team." },
      teams: { type: "integer", minimum: 2, maximum: 32, description: "Optional initial team count." }
    }, required: ["league"], additionalProperties: false },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } },
  { name: "get_ranker_calibration", description: "Run read-only empirical Valuation Engine calibration from saved Player Ranker comparisons (inferred V/E/P weights, pairwise agreement, Bradley-Terry ratings, biggest disagreements, and advisory Layer C window hints). Never mutates defaults.",
    inputSchema: { type: "object", properties: {
      sport: { type: "string", enum: ["nfl", "nba", "nhl", "mlb"], description: "Sport key; defaults to nfl." },
      format: { type: "string", enum: ["all", ...RANKER_FORMATS], description: "Optional format filter." },
      window: { type: "string", enum: ["all", ...RANKER_WINDOWS], description: "Optional competitive window filter." },
      decision: { type: "string", enum: ["all", ...RANKER_DECISIONS], description: "Optional decision filter." },
      timeframe: { type: "string", enum: ["all", ...RANKER_TIMEFRAMES], description: "Optional timeframe filter." },
      superflex: { type: "boolean", description: "Optional Superflex filter." },
      tePremium: { type: "boolean", description: "Optional TE Premium filter." }
    }, additionalProperties: false },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } },
  { name: "get_roto_start_worthiness", description: "Evaluate automatic games-cap start-worthiness for every player on your roster in an NBA or NHL roto league using cap pace, contested category gaps/fit, recent form/slump, and stash/roster-tier signals. Read only.",
    inputSchema: { type: "object", properties: {
      league: { type: "string", description: "Draft Lab league slug." }
    }, required: ["league"], additionalProperties: false },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } },
  { name: "get_player_opinions", description: "Read your saved timestamped player opinions, stances, reasoning, and exclusions for a sport (remember: strong dislikes and exclusions are reviewable hypotheses, never immutable filters). Read only.",
    inputSchema: { type: "object", properties: {
      sport: { type: "string", enum: ["nfl", "nba", "nhl", "mlb"], description: "Sport key; defaults to nfl." },
      scope: { type: "string", enum: [...OPINION_SCOPES], description: "Optional league scope filter (redraft, dynasty, keeper)." },
      stance: { type: "string", enum: [...OPINION_STANCES], description: "Optional stance filter (like, neutral, dislike, exclude, target, avoid)." },
      player: { type: "string", maxLength: 80, description: "Optional case-insensitive player name substring filter (max 80 chars)." }
    }, additionalProperties: false },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } },
  { name: "get_waiver_opportunities", description: "Rank waiver and free-agent opportunities for a league with exact Pacific-time waiver clear dates, stuck-IR N+1 drop cost, suggested own-roster drops, REQ-30 usable games after unlock, contested category fit, and honest NO_MOVE_RECOMMENDED gating. Read only.",
    inputSchema: { type: "object", properties: {
      league: { type: "string", description: "Draft Lab league slug." },
      limit: { type: "integer", minimum: 1, maximum: 25, description: "Max ranked candidates to return (1..25); defaults to 10." }
    }, required: ["league"], additionalProperties: false },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } },
  { name: "get_roto_progression", description: "Compute Story 6 roto progression and weekly note for an NBA or NHL roto league (normalized standings vs league average, games-cap pacing & streaming phase, contested opportunities/risks, roster player buckets, filler target profile, and plain-text weekly note) from cached Yahoo roto standings and roster data. Read only.",
    inputSchema: { type: "object", properties: {
      league: { type: "string", description: "Draft Lab league slug." },
      teamId: { type: "string", description: "Optional team id; defaults to the team marked mine." }
    }, required: ["league"], additionalProperties: false },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } },
  { name: "validate_claim_queue", description: "Validate an ordered waiver claim queue locally (groups shared-drop fallback alternatives into one acquisition, checks pickup caps, duplicate adds, and protected drops, and optionally filters scheduled game dates against clearDate/windowEnd). Read only.",
    inputSchema: { type: "object", properties: {
      claims: { type: "array", maxItems: 50, description: "Ordered waiver claims to validate (max 50).",
        items: { type: "object", properties: {
          priority: { type: "integer", minimum: 1 },
          addPlayer: { type: "string" },
          dropPlayer: { type: "string" },
          bid: { type: "number", minimum: 0 }
        }, required: ["addPlayer"], additionalProperties: false } },
      remainingPickups: { type: "integer", minimum: 0, maximum: 50, description: "Optional remaining weekly acquisition cap (0..50)." },
      protectedPlayers: { type: "array", maxItems: 100, items: { type: "string" }, description: "Optional list of protected player names (max 100)." },
      hasEmptySlot: { type: "boolean", description: "Whether an open roster slot is available for claims without dropPlayer." },
      scheduledDates: { type: "array", maxItems: 100, items: { type: "string" }, description: "Optional candidate scheduled game dates (YYYY-MM-DD)." },
      clearDate: { type: "string", description: "Optional waiver clear/effective date (YYYY-MM-DD)." },
      windowEnd: { type: "string", description: "Optional scoring window end date (YYYY-MM-DD)." }
    }, required: ["claims"], additionalProperties: false },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } }
];
const ANALYSIS_TOOLS = new Set([
  "get_league_snapshot",
  "get_category_gaps",
  "get_trade_partners",
  "get_auction_review",
  "get_guillotine_history",
  "get_ranker_calibration",
  "get_roto_start_worthiness",
  "get_player_opinions",
  "get_waiver_opportunities",
  "get_roto_progression",
  "validate_claim_queue"
]);
const RANKER_SPORTS = new Set(["nfl", "nba", "nhl", "mlb"]);
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
async function mcpPost(req, deps, access) {
  if (req.method === "GET") return response({ error: "SSE streaming not implemented; use POST" }, 405, { Allow: "POST" });
  if (req.method !== "POST") return response({ error: "method not allowed" }, 405, { Allow: "POST" });
  const rpc = await req.json().catch(() => null);
  if (!rpc || Array.isArray(rpc) || rpc.jsonrpc !== "2.0" || typeof rpc.method !== "string") return response({
    jsonrpc: "2.0", id: null, error: { code: -32600, message: "Invalid JSON-RPC request" }
  }, 400);
  if (rpc.id == null) return new Response(null, { status: 202, headers: { "Cache-Control": "no-store" } });
  const send = result => response({ jsonrpc: "2.0", id: rpc.id, result });
  const fail = (code, message) => response({ jsonrpc: "2.0", id: rpc.id, error: { code, message } });
  if (rpc.method === "initialize") {
    return send({ protocolVersion: "2025-11-25", capabilities: { tools: { listChanged: false } },
      serverInfo: { name: "aeo-draft-lab", version: "1.7.0" }, instructions: "Read-only Yahoo fantasy trades, NHL rosters/waivers, in-season coverage/briefings, roto/auction analysis, roto progression weekly notes, roto games-cap start-worthiness, waiver opportunities with drop pairings and unlock dates, guillotine FAAB history, Ranker valuation calibration, saved player opinions, and claim-queue validation tools. No roster or transaction writes are available." });
  }
  if (rpc.method === "ping") return send({});
  if (rpc.method === "tools/list") return send({ tools: TOOLS.filter(t =>
    t.name === "list_yahoo_leagues" ||
    (t.name === "get_pending_trades" && scopeAllowed(access.scope, SCOPE)) ||
    (t.name === "get_yahoo_hockey_snapshot" && scopeAllowed(access.scope, ROSTER_SCOPE)) ||
    ((t.name === "get_coverage_summary" || t.name === "get_daily_briefing") && scopeAllowed(access.scope, COVERAGE_SCOPE)) ||
    (ANALYSIS_TOOLS.has(t.name) && scopeAllowed(access.scope, ANALYSIS_SCOPE))) });
  if (rpc.method !== "tools/call") return fail(-32601, "Method not found");
  const toolName = rpc.params?.name;
  const args = rpc.params?.arguments || {};
  try {
    let data;
    if (toolName === "list_yahoo_leagues") data = await deps.listLeagues(access.subject);
    else if (toolName === "get_pending_trades" && scopeAllowed(access.scope, SCOPE)) {
      if (typeof args.league !== "string" || !/^[a-z0-9-]{1,40}$/.test(args.league)) return fail(-32602, "A valid league slug is required");
      data = await deps.getTrades(args.league, access.subject);
    } else if (toolName === "get_yahoo_hockey_snapshot" && scopeAllowed(access.scope, ROSTER_SCOPE)) {
      if (typeof args.league !== "string" || !/^[a-z0-9-]{1,40}$/.test(args.league)) return fail(-32602, "A valid league slug is required");
      if (args.view != null && !["roster", "waivers"].includes(args.view)) return fail(-32602, "Invalid view");
      if (args.refresh != null && typeof args.refresh !== "boolean") return fail(-32602, "Invalid refresh parameter");
      if (args.available_status != null && !["all", "W", "FA"].includes(args.available_status)) return fail(-32602, "Invalid availability status");
      if (args.offset != null && (!Number.isInteger(args.offset) || args.offset < 0 || args.offset > 400)) return fail(-32602, "Invalid offset");
      if (args.limit != null && (!Number.isInteger(args.limit) || args.limit < 1 || args.limit > 200)) return fail(-32602, "Invalid limit");
      const snapshot = await deps.getHockeySnapshot(args.league, access.subject, args.refresh !== false);
      const view = args.view || "roster";
      const offset = args.offset || 0, limit = args.limit || 100;
      const selected = view === "waivers" ?
        (snapshot.availablePlayers || []).filter(p => !args.available_status || args.available_status === "all" || p.availability_status === args.available_status) : [];
      const { availablePlayers: _wholePool, ...base } = snapshot;
      data = { ...base, view,
        ...(view === "waivers" ? { availablePlayers: selected.slice(offset, offset + limit),
          pagination: { offset, limit, matchedCount: selected.length, hasMore: offset + limit < selected.length } } : {}) };
    } else if (toolName === "get_coverage_summary" && scopeAllowed(access.scope, COVERAGE_SCOPE)) {
      data = await deps.getCoverageSummary(access.subject);
    } else if (toolName === "get_daily_briefing" && scopeAllowed(access.scope, COVERAGE_SCOPE)) {
      data = await deps.getDailyBriefing(access.subject);
    } else if (toolName === "get_league_snapshot" && scopeAllowed(access.scope, ANALYSIS_SCOPE)) {
      if (typeof args.league !== "string" || !/^[a-z0-9-]{1,40}$/.test(args.league)) return fail(-32602, "A valid league slug is required");
      data = await deps.getLeagueSnapshot(args.league, access.subject);
    } else if (toolName === "get_category_gaps" && scopeAllowed(access.scope, ANALYSIS_SCOPE)) {
      if (typeof args.league !== "string" || !/^[a-z0-9-]{1,40}$/.test(args.league)) return fail(-32602, "A valid league slug is required");
      data = await deps.getCategoryGaps(args.league, args.teamId, access.subject);
    } else if (toolName === "get_trade_partners" && scopeAllowed(access.scope, ANALYSIS_SCOPE)) {
      if (typeof args.league !== "string" || !/^[a-z0-9-]{1,40}$/.test(args.league)) return fail(-32602, "A valid league slug is required");
      const topN = args.topN == null ? 5 : args.topN;
      if (!Number.isInteger(topN) || topN < 1 || topN > 20) return fail(-32602, "Invalid topN");
      data = await deps.getTradePartners(args.league, args.teamId, topN, access.subject);
    } else if (toolName === "get_auction_review" && scopeAllowed(access.scope, ANALYSIS_SCOPE)) {
      if (typeof args.league !== "string" || !/^[a-z0-9-]{1,40}$/.test(args.league)) return fail(-32602, "A valid league slug is required");
      const topN = args.topN == null ? 5 : args.topN;
      if (!Number.isInteger(topN) || topN < 1 || topN > 20) return fail(-32602, "Invalid topN");
      data = await deps.getAuctionReview(args.league, topN, access.subject);
    } else if (toolName === "get_guillotine_history" && scopeAllowed(access.scope, ANALYSIS_SCOPE)) {
      if (typeof args.league !== "string" || !/^[a-z0-9-]{1,40}$/.test(args.league)) return fail(-32602, "A valid league slug is required");
      if (args.season != null && (typeof args.season !== "string" || !/^\d{4}$/.test(args.season))) return fail(-32602, "Invalid season (expected YYYY)");
      if (args.startingBudget != null && (!Number.isInteger(args.startingBudget) || args.startingBudget < 1 || args.startingBudget > 100000)) return fail(-32602, "Invalid startingBudget");
      if (args.teams != null && (!Number.isInteger(args.teams) || args.teams < 2 || args.teams > 32)) return fail(-32602, "Invalid teams");
      data = await deps.getGuillotineHistory(args.league, {
        ...(args.season != null ? { season: args.season } : {}),
        ...(args.startingBudget != null ? { startingBudget: args.startingBudget } : {}),
        ...(args.teams != null ? { teams: args.teams } : {})
      }, access.subject);
    } else if (toolName === "get_ranker_calibration" && scopeAllowed(access.scope, ANALYSIS_SCOPE)) {
      const sport = args.sport == null ? "nfl" : args.sport;
      if (typeof sport !== "string" || !RANKER_SPORTS.has(sport)) return fail(-32602, "Invalid sport");
      if (args.format != null && (typeof args.format !== "string" || (args.format !== "all" && !RANKER_FORMATS.includes(args.format)))) return fail(-32602, "Invalid format");
      if (args.window != null && (typeof args.window !== "string" || (args.window !== "all" && !RANKER_WINDOWS.includes(args.window)))) return fail(-32602, "Invalid window");
      if (args.decision != null && (typeof args.decision !== "string" || (args.decision !== "all" && !RANKER_DECISIONS.includes(args.decision)))) return fail(-32602, "Invalid decision");
      if (args.timeframe != null && (typeof args.timeframe !== "string" || (args.timeframe !== "all" && !RANKER_TIMEFRAMES.includes(args.timeframe)))) return fail(-32602, "Invalid timeframe");
      if (args.superflex != null && typeof args.superflex !== "boolean") return fail(-32602, "Invalid superflex");
      if (args.tePremium != null && typeof args.tePremium !== "boolean") return fail(-32602, "Invalid tePremium");
      data = await deps.getRankerCalibration({ ...args, sport }, access.subject);
    } else if (toolName === "get_roto_start_worthiness" && scopeAllowed(access.scope, ANALYSIS_SCOPE)) {
      if (typeof args.league !== "string" || !/^[a-z0-9-]{1,40}$/.test(args.league)) return fail(-32602, "A valid league slug is required");
      data = await deps.getRotoStartWorthiness(args.league, access.subject);
    } else if (toolName === "get_player_opinions" && scopeAllowed(access.scope, ANALYSIS_SCOPE)) {
      const sport = args.sport == null ? "nfl" : args.sport;
      if (typeof sport !== "string" || !RANKER_SPORTS.has(sport)) return fail(-32602, "Invalid sport");
      if (args.scope != null && (typeof args.scope !== "string" || !OPINION_SCOPES.includes(args.scope))) return fail(-32602, "Invalid scope");
      if (args.stance != null && (typeof args.stance !== "string" || !OPINION_STANCES.includes(args.stance))) return fail(-32602, "Invalid stance");
      if (args.player != null && (typeof args.player !== "string" || args.player.length > 80)) return fail(-32602, "Invalid player filter");
      data = await deps.getPlayerOpinions({
        sport,
        ...(args.scope != null ? { scope: args.scope } : {}),
        ...(args.stance != null ? { stance: args.stance } : {}),
        ...(args.player != null && args.player.trim() ? { player: args.player.trim() } : {})
      }, access.subject);
    } else if (toolName === "get_waiver_opportunities" && scopeAllowed(access.scope, ANALYSIS_SCOPE)) {
      if (typeof args.league !== "string" || !/^[a-z0-9-]{1,40}$/.test(args.league)) return fail(-32602, "A valid league slug is required");
      const limit = args.limit == null ? 10 : args.limit;
      if (!Number.isInteger(limit) || limit < 1 || limit > 25) return fail(-32602, "Invalid limit");
      data = await deps.getWaiverOpportunities(args.league, limit, access.subject);
    } else if (toolName === "get_roto_progression" && scopeAllowed(access.scope, ANALYSIS_SCOPE)) {
      if (typeof args.league !== "string" || !/^[a-z0-9-]{1,40}$/.test(args.league)) return fail(-32602, "A valid league slug is required");
      if (args.teamId != null && (typeof args.teamId !== "string" || !args.teamId.trim() || args.teamId.length > 80)) return fail(-32602, "Invalid teamId");
      data = await deps.getRotoProgression(args.league, args.teamId ? args.teamId.trim() : undefined, access.subject);
    } else if (toolName === "validate_claim_queue" && scopeAllowed(access.scope, ANALYSIS_SCOPE)) {
      if (!Array.isArray(args.claims) || args.claims.length > 50) return fail(-32602, "claims must be an array of at most 50 items");
      for (const c of args.claims) {
        if (!c || typeof c !== "object" || Array.isArray(c)) return fail(-32602, "Each claim must be an object");
        if (typeof c.addPlayer !== "string") return fail(-32602, "Each claim requires a string addPlayer");
        if (c.dropPlayer != null && typeof c.dropPlayer !== "string") return fail(-32602, "Invalid dropPlayer");
        if (c.priority != null && (!Number.isInteger(c.priority) || c.priority < 1)) return fail(-32602, "Invalid claim priority");
        if (c.bid != null && (typeof c.bid !== "number" || !Number.isFinite(c.bid) || c.bid < 0)) return fail(-32602, "Invalid claim bid");
      }
      if (args.remainingPickups != null && (!Number.isInteger(args.remainingPickups) || args.remainingPickups < 0 || args.remainingPickups > 50)) return fail(-32602, "Invalid remainingPickups");
      if (args.protectedPlayers != null && (!Array.isArray(args.protectedPlayers) || args.protectedPlayers.length > 100 || args.protectedPlayers.some(p => typeof p !== "string"))) return fail(-32602, "Invalid protectedPlayers");
      if (args.hasEmptySlot != null && typeof args.hasEmptySlot !== "boolean") return fail(-32602, "Invalid hasEmptySlot");
      if (args.scheduledDates != null && (!Array.isArray(args.scheduledDates) || args.scheduledDates.length > 100 || args.scheduledDates.some(d => typeof d !== "string" || !ISO_DATE_RE.test(d)))) return fail(-32602, "Invalid scheduledDates");
      if (args.clearDate != null && (typeof args.clearDate !== "string" || !ISO_DATE_RE.test(args.clearDate))) return fail(-32602, "Invalid clearDate");
      if (args.windowEnd != null && (typeof args.windowEnd !== "string" || !ISO_DATE_RE.test(args.windowEnd))) return fail(-32602, "Invalid windowEnd");
      const validation = validateClaimQueue(args.claims, {
        ...(args.remainingPickups != null ? { remainingPickups: args.remainingPickups } : {}),
        ...(args.protectedPlayers != null ? { protectedPlayers: args.protectedPlayers } : {}),
        ...(args.hasEmptySlot != null ? { hasEmptySlot: args.hasEmptySlot } : {})
      });
      data = {
        validation,
        ...(args.scheduledDates != null ? { usableDates: effectiveUsableDates(args.scheduledDates, args.clearDate || null, args.windowEnd || null) } : {})
      };
    } else return fail(-32602, "Unknown or unauthorized tool");
    return send({ content: [{ type: "text", text: JSON.stringify(data) }], structuredContent: data });
  } catch (err) {
    const message = String(err?.message || "Provider request failed").slice(0,300);
    return send({ content: [{ type: "text", text: "Could not retrieve live Yahoo data: " + message }],
      isError: true });
  }
}
export function readMcpReturn(req) {
  const target = cookie(req, RETURN_COOKIE);
  return target.startsWith("/oauth/authorize?") && target.length < 2501 ? target : "/";
}
export function clearMcpReturnCookie() { return setCookie(RETURN_COOKIE, "", 0); }
export async function handleDraftLabMcp(req, env, url, deps) {
  const origin = env.MCP_PUBLIC_ORIGIN || "https://aeo-draft-lab.hkeseyan.workers.dev";
  if (url.origin !== origin) return response({ error: "invalid origin" }, 400);
  const path = url.pathname, kv = env.MOCKS;
  if (path === "/.well-known/oauth-protected-resource" || path === "/.well-known/oauth-protected-resource/mcp") {
    return response({ resource: origin + "/mcp", authorization_servers: [origin], scopes_supported: SCOPES });
  }
  if (path === "/.well-known/oauth-authorization-server") {
    return response({ issuer: origin, authorization_endpoint: origin + "/oauth/authorize",
      token_endpoint: origin + "/oauth/token", registration_endpoint: origin + "/oauth/register",
      response_types_supported: ["code"],
      grant_types_supported: ["authorization_code","refresh_token"], scopes_supported: SCOPES,
      code_challenge_methods_supported: ["S256"], token_endpoint_auth_methods_supported: ["none"],
      client_id_metadata_document_supported: true, authorization_response_iss_parameter_supported: true });
  }
  if (!kv) return response({ error: "KV unavailable" }, 503);
  if (path === "/oauth/register") return oauthRegister(req, kv);
  if (path === "/oauth/authorize") return oauthAuthorize(req, env, kv, origin, deps);
  if (path === "/oauth/token") return oauthToken(req, kv, origin);
  if (path === "/mcp") {
    const access = await mcpAccess(req, kv, origin);
    if (!access) return challenge(origin);
    return mcpPost(req, deps, access);
  }
  return response({ error: "not found" }, 404);
}
