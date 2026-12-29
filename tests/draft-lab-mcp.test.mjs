import assert from "node:assert/strict";
import { handleDraftLabMcp, readMcpReturn } from "../draft-lab-mcp.js";

const origin = "https://aeo-draft-lab.hkeseyan.workers.dev";
class MemoryKv {
  constructor() { this.records = new Map([["user:owner-id", JSON.stringify({ id: "owner-id", admin: true })]]); }
  async get(key, options) {
    const raw = this.records.get(key);
    return raw == null ? null : options?.type === "json" ? JSON.parse(raw) : raw;
  }
  async put(key, value) { this.records.set(key, String(value)); }
  async delete(key) { this.records.delete(key); }
}
const kv = new MemoryKv();
const env = { MOCKS: kv, GOOGLE_CLIENT_ID: "test-google-client", GOOGLE_CLIENT_SECRET: "test-google-secret",
  MCP_PUBLIC_ORIGIN: origin };
const calls = [];
const deps = {
  getUser: async req => req.headers.get("x-test-user") === "no" ? null :
    req.headers.get("x-test-user") === "ordinary" ? { id: "other", admin: false } :
    { id: "owner-id", email: "owner@example.test", admin: true },
  listLeagues: async () => ({ leagues: [{ league: "aeok-auction", name: "AEOK Auction League" }] }),
  getTrades: async league => { calls.push(league); return {
    source: "Yahoo Fantasy Sports API", verifiedLiveYahoo: true, leagueKey: "449.l.868349",
    team: { name: "Pennybags" }, count: 1, offers: [{ giving: ["X"], receiving: ["Y"] }]
  }; },
  getHockeySnapshot: async (league, subject, refresh) => {
    calls.push("hockey:" + league + ":" + subject + ":" + refresh);
    return {
      verifiedLiveYahoo: true, freshForCurrentRequest: refresh, cached: !refresh,
      syncedAt: "2026-11-30T08:00:00Z", myTeam: { name: "My Hockey Team" },
      league: { draftLabId: league, yahooLeagueKey: "476.l.135526", sport: "nhl", scoringMode: "h2h-points" },
      settings: { rosterPositions: [{ position: "D", count: 4 }], statModifiers: [{ statId: "1", points: 6 }] },
      roster: [{ name: "My Center", pos: "C", roster_slot: "BN" }],
      availablePlayers: [
        { name: "Waiver Wing", availability_status: "W" },
        { name: "Free Agent Wing", availability_status: "FA" },
        { name: "Waiver Defender", availability_status: "W" }
      ],
      availablePool: { returnedCount: 3 }, warnings: []
    };
  }
};
const invoke = async (path, init = {}, override = deps, e = env) =>
  handleDraftLabMcp(new Request(origin + path, init), e, new URL(origin + path), override);

let res = await invoke("/.well-known/oauth-protected-resource/mcp");
assert.equal(res.status, 200);
assert.equal((await res.json()).resource, origin + "/mcp");
res = await invoke("/.well-known/oauth-authorization-server");
const meta = await res.json();
assert.equal(meta.issuer, origin);
assert.equal(meta.registration_endpoint, origin + "/oauth/register");
assert.deepEqual(meta.code_challenge_methods_supported, ["S256"]);
assert.equal(meta.client_id_metadata_document_supported, true);
assert.ok(meta.authorization_response_iss_parameter_supported);
res = await invoke("/mcp", { method: "POST", body: '{"jsonrpc":"2.0","id":1,"method":"tools/list"}' });
assert.equal(res.status, 401);
assert.ok(res.headers.get("www-authenticate").includes("oauth-protected-resource"));

const verifier = "v".repeat(64);
const digested = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
const challenge = btoa(String.fromCharCode(...new Uint8Array(digested)))
  .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const params = new URLSearchParams({
  client_id: "https://chatgpt.com/oauth/client.json",
  redirect_uri: "https://chatgpt.com/connector_platform_oauth_redirect",
  response_type: "code", code_challenge: challenge, code_challenge_method: "S256",
  resource: origin + "/mcp", scope: "trades:read", state: "client-state-123"
});
const authPath = "/oauth/authorize?" + params;
res = await invoke(authPath, { headers: { "x-test-user": "no" } });
assert.equal(res.status, 200);
assert.ok((await res.text()).includes("Sign in with Google"));
assert.equal(readMcpReturn(new Request(origin, { headers: { cookie: res.headers.get("set-cookie") } })), authPath);
res = await invoke(authPath, { headers: { "x-test-user": "ordinary" } });
assert.equal(res.status, 403);
res = await invoke(authPath);
assert.equal(res.status, 200);
assert.ok(res.headers.get("content-security-policy").includes("form-action 'self' https://chatgpt.com"),
  "consent CSP must allow redirect origin in form-action");
const cookie = res.headers.get("set-cookie").split(";")[0];
const formHtml = await res.text();
const consent = /name='consent' value='([a-f0-9]+)'/.exec(formHtml)?.[1];
assert.ok(consent);
res = await invoke("/oauth/authorize", { method: "POST",
  headers: { cookie, "Content-Type": "application/x-www-form-urlencoded", Origin: origin },
  body: new URLSearchParams({ consent, decision: "approve" })
});
assert.equal(res.status, 302);
const cb = new URL(res.headers.get("location"));
assert.equal(cb.origin, "https://chatgpt.com");
assert.equal(cb.searchParams.get("iss"), origin);
assert.equal(cb.searchParams.get("state"), "client-state-123");
const code = cb.searchParams.get("code");
assert.ok(code);
const tokenForm = new URLSearchParams({
  grant_type: "authorization_code", client_id: params.get("client_id"),
  redirect_uri: params.get("redirect_uri"), code, resource: origin + "/mcp", code_verifier: "z".repeat(64)
});
res = await invoke("/oauth/token", { method: "POST", body: tokenForm });
assert.equal(res.status, 400, "invalid PKCE must fail");
tokenForm.set("code_verifier", verifier);
res = await invoke("/oauth/token", { method: "POST", body: tokenForm });
assert.equal(res.status, 200);
const token = await res.json();
assert.equal(token.token_type, "Bearer");
assert.ok(token.access_token.length >= 64);
assert.ok(!JSON.stringify([...kv.records]).includes(token.access_token), "never persist raw OAuth access token");
res = await invoke("/oauth/token", { method: "POST", body: tokenForm });
assert.equal(res.status, 400, "authorization code must be consumed");

const rpc = (method, params = {}, id = 1) => new Request(origin + "/mcp", {
  method: "POST", headers: { Authorization: "Bearer " + token.access_token, "Content-Type": "application/json" },
  body: JSON.stringify({ jsonrpc: "2.0", method, params, id })
});
res = await handleDraftLabMcp(rpc("initialize"), env, new URL(origin + "/mcp"), deps);
assert.equal(res.status, 200);
assert.ok((await res.json()).result.capabilities.tools);
res = await handleDraftLabMcp(rpc("tools/list"), env, new URL(origin + "/mcp"), deps);
const listed = (await res.json()).result.tools;
assert.deepEqual(listed.map(x => x.name), ["list_yahoo_leagues", "get_pending_trades"]);
assert.ok(listed.every(x => x.annotations?.readOnlyHint === true));
res = await handleDraftLabMcp(rpc("tools/call", { name: "get_pending_trades", arguments: { league: "aeok-auction" } }),
  env, new URL(origin + "/mcp"), deps);
const trade = (await res.json()).result.structuredContent;
assert.equal(trade.team.name, "Pennybags");
assert.deepEqual(calls, ["aeok-auction"]);
// Previously issued trade-only grants MUST NOT gain roster-read capabilities.
res = await handleDraftLabMcp(rpc("tools/call", { name: "get_yahoo_hockey_snapshot", arguments: { league: "public-points-league-1" } }),
  env, new URL(origin + "/mcp"), deps);
assert.equal((await res.json()).error.code, -32602);
assert.deepEqual(calls, ["aeok-auction"]);

res = await handleDraftLabMcp(rpc("tools/call", { name: "accept_trade", arguments: {} }),
  env, new URL(origin + "/mcp"), deps);
assert.equal((await res.json()).error.code, -32602, "no transaction writes");

const refresh = new URLSearchParams({ grant_type: "refresh_token", client_id: params.get("client_id"),
  resource: origin + "/mcp", refresh_token: token.refresh_token });
res = await invoke("/oauth/token", { method: "POST", body: refresh });
assert.equal(res.status, 200);
res = await invoke("/oauth/token", { method: "POST", body: refresh });
assert.equal(res.status, 400, "refresh token rotates");
const noGoogle = { ...env, GOOGLE_CLIENT_ID: "", GOOGLE_CLIENT_SECRET: "" };
res = await invoke(authPath, {}, deps, noGoogle);
assert.equal(res.status, 503, "MCP authorizations require Google sign-in");
const wrongClient = new URLSearchParams(params);
wrongClient.set("client_id", "https://untrusted.example/client.json");
res = await invoke("/oauth/authorize?" + wrongClient);
assert.equal(res.status, 400);
res = await handleDraftLabMcp(new Request("https://wrong.example/mcp"), env, new URL("https://wrong.example/mcp"), deps);
assert.equal(res.status, 400);

// New explicit roster consent grants only requested scopes. OAuth tokens from
// the old trade-only version cannot access this new data.
const hockeyParams = new URLSearchParams(params);
hockeyParams.set("scope", "rosters:read");
let hockeyAuth = await invoke("/oauth/authorize?" + hockeyParams);
assert.equal(hockeyAuth.status, 200);
assert.ok((await hockeyAuth.clone().text()).includes("Yahoo NHL rosters"));
const hockeyCookie = hockeyAuth.headers.get("set-cookie").split(";")[0];
const hockeyConsent = /name='consent' value='([a-f0-9]+)'/.exec(await hockeyAuth.text())?.[1];
hockeyAuth = await invoke("/oauth/authorize", { method: "POST",
  headers: { cookie: hockeyCookie, "Content-Type": "application/x-www-form-urlencoded", Origin: origin },
  body: new URLSearchParams({ consent: hockeyConsent, decision: "approve" })
});
assert.equal(hockeyAuth.status, 302);
const hockeyCode = new URL(hockeyAuth.headers.get("location")).searchParams.get("code");
const hockeyForm = new URLSearchParams({ grant_type: "authorization_code", client_id: params.get("client_id"),
  redirect_uri: params.get("redirect_uri"), code: hockeyCode, resource: origin + "/mcp", code_verifier: verifier
});
hockeyAuth = await invoke("/oauth/token", { method: "POST", body: hockeyForm });
assert.equal(hockeyAuth.status, 200);
const hockeyToken = await hockeyAuth.json();
assert.equal(hockeyToken.scope, "rosters:read");
const hockeyRpc = (method, rpcParams = {}) => new Request(origin + "/mcp", {
  method: "POST", headers: { Authorization: "Bearer " + hockeyToken.access_token, "Content-Type": "application/json" },
  body: JSON.stringify({ jsonrpc: "2.0", method, params: rpcParams, id: 35 })
});
res = await handleDraftLabMcp(hockeyRpc("tools/list"), env, new URL(origin + "/mcp"), deps);
assert.deepEqual((await res.json()).result.tools.map(t=>t.name), ["list_yahoo_leagues","get_yahoo_hockey_snapshot"]);
res = await handleDraftLabMcp(hockeyRpc("tools/call", { name: "get_pending_trades", arguments: { league: "aeok-auction" } }), env, new URL(origin + "/mcp"), deps);
assert.equal((await res.json()).error.code, -32602, "roster-only scope must not see trades");
res = await handleDraftLabMcp(hockeyRpc("tools/call", { name: "get_yahoo_hockey_snapshot", arguments: { league: "public-points-league-1" } }), env, new URL(origin + "/mcp"), deps);
let hockey = (await res.json()).result.structuredContent;
assert.equal(hockey.myTeam.name, "My Hockey Team");
assert.equal(hockey.roster[0].name, "My Center");
assert.equal(hockey.availablePlayers, undefined, "compact roster response excludes available pool");
assert.equal(hockey.freshForCurrentRequest, true);
res = await handleDraftLabMcp(hockeyRpc("tools/call", { name: "get_yahoo_hockey_snapshot", arguments: {
  league: "public-points-league-1", view: "waivers", available_status: "W", offset: 1, limit: 1, refresh: false
} }), env, new URL(origin + "/mcp"), deps);
hockey = (await res.json()).result.structuredContent;
assert.deepEqual(hockey.availablePlayers.map(p=>p.name), ["Waiver Defender"]);
assert.deepEqual(hockey.pagination, { offset: 1, limit: 1, matchedCount: 2, hasMore: false });
assert.equal(hockey.cached, true);
res = await handleDraftLabMcp(hockeyRpc("tools/call", { name: "get_yahoo_hockey_snapshot", arguments: { league: "public-points-league-1", limit: 500 } }), env, new URL(origin + "/mcp"), deps);
assert.equal((await res.json()).error.code, -32602);
assert.ok(calls.includes("hockey:public-points-league-1:owner-id:true"));
assert.ok(calls.includes("hockey:public-points-league-1:owner-id:false"));

// Combined-scope consent is supported for a unified fantasy plugin.
const bothParams = new URLSearchParams(params);
bothParams.set("scope", "trades:read rosters:read");
let bothAuth = await invoke("/oauth/authorize?" + bothParams);
assert.equal(bothAuth.status, 200);
const bothCookie = bothAuth.headers.get("set-cookie").split(";")[0];
const bothConsent = /name='consent' value='([a-f0-9]+)'/.exec(await bothAuth.text())?.[1];
bothAuth = await invoke("/oauth/authorize", { method: "POST",
  headers: { cookie: bothCookie, "Content-Type": "application/x-www-form-urlencoded", Origin: origin },
  body: new URLSearchParams({ consent: bothConsent, decision: "approve" })
});
const bothForm = new URLSearchParams({ grant_type: "authorization_code", client_id: params.get("client_id"),
  redirect_uri: params.get("redirect_uri"), code: new URL(bothAuth.headers.get("location")).searchParams.get("code"),
  resource: origin + "/mcp", code_verifier: verifier
});
bothAuth = await invoke("/oauth/token", { method: "POST", body: bothForm });
assert.equal(bothAuth.status, 200);
const bothToken = await bothAuth.json();
assert.equal(bothToken.scope, "trades:read rosters:read");
const bothRpc = new Request(origin + "/mcp", { method: "POST",
  headers: { Authorization: "Bearer " + bothToken.access_token, "Content-Type": "application/json" },
  body: JSON.stringify({ jsonrpc: "2.0", method: "tools/list", id: 50 })
});
res = await handleDraftLabMcp(bothRpc, env, new URL(origin + "/mcp"), deps);
assert.deepEqual((await res.json()).result.tools.map(t=>t.name),
  ["list_yahoo_leagues","get_pending_trades","get_yahoo_hockey_snapshot"]);

// Extended coverage:read and analysis:read scopes stay strictly isolated from trade/roster scopes.
const extDeps = {
  ...deps,
  getCoverageSummary: async () => ({ counts: { VERIFIED_SAFE: 1, ACTION_REQUIRED: 0, PARTIAL: 0, UNVERIFIED: 0, ERROR: 0 }, leagues: [] }),
  getDailyBriefing: async () => ({ textSummary: "Fantasy briefing — all clear", coverage: { total: 1 } }),
  getLeagueSnapshot: async slug => ({ tool: "league_snapshot", leagueId: slug, provenance: { readOnly: true } }),
  getCategoryGaps: async (slug, teamId) => ({ tool: "category_gaps", leagueId: slug, teamId: teamId || "mine" }),
  getTradePartners: async (slug, teamId, topN) => ({ tool: "trade_partners", leagueId: slug, teamId: teamId || "mine", topN }),
  getAuctionReview: async (slug, topN) => ({ tool: "auction_review", leagueId: slug, topN }),
};
const extParams = new URLSearchParams(params);
extParams.set("scope", "coverage:read analysis:read");
let extAuth = await invoke("/oauth/authorize?" + extParams, {}, extDeps);
assert.equal(extAuth.status, 200);
const extCookie = extAuth.headers.get("set-cookie").split(";")[0];
const extConsent = /name='consent' value='([a-f0-9]+)'/.exec(await extAuth.text())?.[1];
extAuth = await invoke("/oauth/authorize", { method: "POST",
  headers: { cookie: extCookie, "Content-Type": "application/x-www-form-urlencoded", Origin: origin },
  body: new URLSearchParams({ consent: extConsent, decision: "approve" })
}, extDeps);
const extForm = new URLSearchParams({ grant_type: "authorization_code", client_id: params.get("client_id"),
  redirect_uri: params.get("redirect_uri"), code: new URL(extAuth.headers.get("location")).searchParams.get("code"),
  resource: origin + "/mcp", code_verifier: verifier
});
extAuth = await invoke("/oauth/token", { method: "POST", body: extForm }, extDeps);
assert.equal(extAuth.status, 200);
const extToken = await extAuth.json();
assert.equal(extToken.scope, "coverage:read analysis:read");
const extRpc = (method, p = {}, id = 60) => new Request(origin + "/mcp", { method: "POST",
  headers: { Authorization: "Bearer " + extToken.access_token, "Content-Type": "application/json" },
  body: JSON.stringify({ jsonrpc: "2.0", method, params: p, id })
});
res = await handleDraftLabMcp(extRpc("tools/list"), env, new URL(origin + "/mcp"), extDeps);
assert.deepEqual((await res.json()).result.tools.map(t => t.name),
  ["list_yahoo_leagues", "get_coverage_summary", "get_daily_briefing", "get_league_snapshot", "get_category_gaps", "get_trade_partners", "get_auction_review"]);
// Cannot call trades tool with only coverage:read + analysis:read.
res = await handleDraftLabMcp(extRpc("tools/call", { name: "get_pending_trades", arguments: { league: "aeok-auction" } }, 61), env, new URL(origin + "/mcp"), extDeps);
assert.equal((await res.json()).error.code, -32602);
// Existing trade-only token cannot call briefing or analysis tools.
res = await handleDraftLabMcp(rpc("tools/call", { name: "get_daily_briefing", arguments: {} }, 62), env, new URL(origin + "/mcp"), extDeps);
assert.equal((await res.json()).error.code, -32602);
// Valid coverage + analysis tool calls succeed cleanly.
res = await handleDraftLabMcp(extRpc("tools/call", { name: "get_daily_briefing", arguments: {} }, 63), env, new URL(origin + "/mcp"), extDeps);
assert.match((await res.json()).result.structuredContent.textSummary, /Fantasy briefing/);
res = await handleDraftLabMcp(extRpc("tools/call", { name: "get_trade_partners", arguments: { league: "game-of-zones-2026", topN: 3 } }, 64), env, new URL(origin + "/mcp"), extDeps);
assert.equal((await res.json()).result.structuredContent.topN, 3);

// Dynamic Client Registration (RFC 7591) allows loopback desktop MCP clients (e.g. Antigravity)
// while rejecting untrusted external redirect URIs.
res = await invoke("/oauth/register", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ client_name: "Evil Client", redirect_uris: ["https://evil.example/callback"] })
});
assert.equal(res.status, 400, "untrusted external redirect_uri must be rejected");

const dcrRedirect = "http://127.0.0.1:54321/oauth/callback";
res = await invoke("/oauth/register", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    client_name: "Antigravity",
    redirect_uris: [dcrRedirect],
    token_endpoint_auth_method: "none"
  })
});
assert.equal(res.status, 201);
const dcrClient = await res.json();
assert.match(dcrClient.client_id, /^mcp_[a-f0-9]{32}$/);
assert.deepEqual(dcrClient.redirect_uris, [dcrRedirect]);
assert.equal(dcrClient.token_endpoint_auth_method, "none");

// Dynamically registered client can authorize without explicit resource/scope (defaults to all read-only scopes).
const dcrParams = new URLSearchParams({
  client_id: dcrClient.client_id,
  redirect_uri: dcrRedirect,
  response_type: "code",
  code_challenge: challenge,
  code_challenge_method: "S256",
  state: "agy-state-1"
});
let dcrAuth = await invoke("/oauth/authorize?" + dcrParams, {}, extDeps);
assert.equal(dcrAuth.status, 200);
assert.ok(dcrAuth.headers.get("content-security-policy").includes("form-action 'self' http://127.0.0.1:54321"),
  "DCR consent CSP must allow loopback redirect origin in form-action");
const dcrCookie = dcrAuth.headers.get("set-cookie").split(";")[0];
const dcrHtml = await dcrAuth.text();
assert.ok(dcrHtml.includes("Connect AEO Draft Lab to Antigravity?"));
const dcrConsent = /name='consent' value='([a-f0-9]+)'/.exec(dcrHtml)?.[1];
assert.ok(dcrConsent);
dcrAuth = await invoke("/oauth/authorize", {
  method: "POST",
  headers: { cookie: dcrCookie, "Content-Type": "application/x-www-form-urlencoded", Origin: origin },
  body: new URLSearchParams({ consent: dcrConsent, decision: "approve" })
}, extDeps);
assert.equal(dcrAuth.status, 302);
const dcrCb = new URL(dcrAuth.headers.get("location"));
assert.equal(dcrCb.origin, "http://127.0.0.1:54321");
assert.equal(dcrCb.searchParams.get("state"), "agy-state-1");
const dcrCode = dcrCb.searchParams.get("code");
assert.ok(dcrCode);

// Another client cannot redeem a DCR authorization code.
res = await invoke("/oauth/token", {
  method: "POST",
  body: new URLSearchParams({
    grant_type: "authorization_code",
    client_id: params.get("client_id"),
    redirect_uri: dcrRedirect,
    code: dcrCode,
    resource: origin + "/mcp",
    code_verifier: verifier
  })
});
assert.equal(res.status, 400, "cross-client code redemption must fail");

// Valid DCR token exchange (without resource param) succeeds and grants all read-only tools.
res = await invoke("/oauth/token", {
  method: "POST",
  body: new URLSearchParams({
    grant_type: "authorization_code",
    client_id: dcrClient.client_id,
    redirect_uri: dcrRedirect,
    code: dcrCode,
    code_verifier: verifier
  })
});
assert.equal(res.status, 200);
const dcrToken = await res.json();
assert.equal(dcrToken.scope, "trades:read rosters:read coverage:read analysis:read");

const dcrRpc = (method, p = {}, id = 70) => new Request(origin + "/mcp", {
  method: "POST",
  headers: { Authorization: "Bearer " + dcrToken.access_token, "Content-Type": "application/json" },
  body: JSON.stringify({ jsonrpc: "2.0", method, params: p, id })
});
res = await handleDraftLabMcp(dcrRpc("tools/list"), env, new URL(origin + "/mcp"), extDeps);
assert.equal((await res.json()).result.tools.length, 9);

// DCR refresh token rotation works.
const dcrRefresh = new URLSearchParams({
  grant_type: "refresh_token",
  client_id: dcrClient.client_id,
  refresh_token: dcrToken.refresh_token
});
res = await invoke("/oauth/token", { method: "POST", body: dcrRefresh });
assert.equal(res.status, 200);
res = await invoke("/oauth/token", { method: "POST", body: dcrRefresh });
assert.equal(res.status, 400, "DCR refresh token rotates");

console.log("Draft Lab MCP OAuth, independent trade/roster/coverage/analysis consent, DCR, read-only tool and security tests passed.");
