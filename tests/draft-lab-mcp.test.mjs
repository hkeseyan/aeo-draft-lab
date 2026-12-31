import assert from "node:assert/strict";
import { handleDraftLabMcp, readMcpReturn } from "../draft-lab-mcp.js";
import worker from "../worker.js";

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
  "consent CSP must allow OAuth redirect origin in form-action");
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
const initRes = (await res.json()).result;
assert.ok(initRes.capabilities.tools);
assert.equal(initRes.serverInfo.version, "1.7.0");
assert.match(initRes.instructions, /roto progression/i);
assert.match(initRes.instructions, /start-worthiness/i);
assert.match(initRes.instructions, /guillotine FAAB history/i);
assert.match(initRes.instructions, /Ranker valuation calibration/i);
assert.match(initRes.instructions, /saved player opinions/i);
assert.match(initRes.instructions, /claim-queue validation/i);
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
  getGuillotineHistory: async (slug, opts, subject) => ({
    leagueId: slug,
    season: opts.season || "2025",
    startingBudget: opts.startingBudget || 1000,
    initialTeams: opts.teams || 18,
    subject,
    eliminationsDetected: 14,
    totalFaabBids: 92,
  }),
  getRankerCalibration: async (opts, subject) => ({
    sport: opts.sport,
    filters: { format: opts.format || null, window: opts.window || null, superflex: opts.superflex ?? null },
    pairCount: 18,
    confidence: "medium",
    suggestedWeights: { volume: 0.55, efficiency: 0.28, profile: 0.17 },
    advisoryOnly: true,
    mutatesDefaultWeights: false,
    provenance: { readOnly: true, autoMutatesDefaults: false, source: "kv:rankings", sport: opts.sport, subject },
  }),
  getRotoStartWorthiness: async (slug, subject) => ({
    leagueId: slug,
    leagueName: "Game of Zones",
    sport: "nba",
    subject,
    capSummary: { paceStatus: "over_pace", surplusGames: 12 },
    contestedCategories: ["PTS", "AST"],
    evaluations: [{ name: "Nikola Jokic", verdict: "START", score: 94 }],
    provenance: { readOnly: true, leagueId: slug, source: "kv:roto_worthiness", generatedAt: 1700000000000 },
  }),
  getPlayerOpinions: async (opts, subject) => ({
    sport: opts.sport,
    count: 1,
    updatedAt: 1700000000000,
    opinions: [
      {
        player: "Malik Willis",
        sport: opts.sport,
        scope: opts.scope || "dynasty",
        stance: opts.stance || "target",
        reasoning: "Rushing upside.",
        excluded: opts.stance === "exclude",
      },
    ],
    filters: { scope: opts.scope || null, stance: opts.stance || null, player: opts.player || null },
    subject,
    provenance: {
      readOnly: true,
      source: "kv:playerOpinions",
      generatedAt: 1700000000000,
      note: "Opinions are timestamped reviewable hypotheses, never immutable filters.",
    },
  }),
  getRotoProgression: async (slug, teamId, subject) => ({
    tool: "roto_progression",
    leagueId: slug,
    teamId: teamId || "t1",
    subject,
    provenance: { snapshotAt: "2026-12-27T08:00:00Z", source: "yahoo_roto_current", readOnly: true },
    data: {
      team: { id: teamId || "t1", name: "My Team", rank: 1, points: 14, totalTeams: 2 },
      summaryText: "My Team — Rank 1/2, 14.0 pts"
    }
  }),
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
  [
    "list_yahoo_leagues",
    "get_coverage_summary",
    "get_daily_briefing",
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
// Cannot call trades tool with only coverage:read + analysis:read.
res = await handleDraftLabMcp(extRpc("tools/call", { name: "get_pending_trades", arguments: { league: "aeok-auction" } }, 61), env, new URL(origin + "/mcp"), extDeps);
assert.equal((await res.json()).error.code, -32602);
// Existing trade-only token cannot call briefing or analysis tools (including the 3 new analytics tools).
res = await handleDraftLabMcp(rpc("tools/call", { name: "get_daily_briefing", arguments: {} }, 62), env, new URL(origin + "/mcp"), extDeps);
assert.equal((await res.json()).error.code, -32602);
for (const blockedTool of [
  { name: "get_guillotine_history", arguments: { league: "guillotine-2025" } },
  { name: "get_waiver_opportunities", arguments: { league: "yahoo-exhibit-10" } },
  { name: "get_ranker_calibration", arguments: { sport: "nfl" } },
  { name: "get_roto_start_worthiness", arguments: { league: "game-of-zones-2026" } },
  { name: "get_roto_progression", arguments: { league: "game-of-zones-2026" } },
  { name: "get_player_opinions", arguments: { sport: "nfl" } },
  { name: "validate_claim_queue", arguments: { claims: [{ addPlayer: "Player A", dropPlayer: "Player B" }] } }
]) {
  res = await handleDraftLabMcp(rpc("tools/call", blockedTool, 620), env, new URL(origin + "/mcp"), extDeps);
  assert.equal((await res.json()).error.code, -32602, `${blockedTool.name} must require analysis:read`);
}
// Valid coverage + analysis tool calls succeed cleanly.
res = await handleDraftLabMcp(extRpc("tools/call", { name: "get_daily_briefing", arguments: {} }, 63), env, new URL(origin + "/mcp"), extDeps);
assert.match((await res.json()).result.structuredContent.textSummary, /Fantasy briefing/);
res = await handleDraftLabMcp(extRpc("tools/call", { name: "get_trade_partners", arguments: { league: "game-of-zones-2026", topN: 3 } }, 64), env, new URL(origin + "/mcp"), extDeps);
assert.equal((await res.json()).result.structuredContent.topN, 3);

// New analysis:read tool 1: get_guillotine_history
res = await handleDraftLabMcp(extRpc("tools/call", {
  name: "get_guillotine_history",
  arguments: { league: "guillotine-league", season: "2025", startingBudget: 1000, teams: 18 }
}, 65), env, new URL(origin + "/mcp"), extDeps);
const guillotineOut = (await res.json()).result.structuredContent;
assert.equal(guillotineOut.leagueId, "guillotine-league");
assert.equal(guillotineOut.season, "2025");
assert.equal(guillotineOut.startingBudget, 1000);
assert.equal(guillotineOut.initialTeams, 18);
assert.equal(guillotineOut.subject, "owner-id");
// Invalid get_guillotine_history arguments are cleanly rejected.
for (const badArgs of [
  { league: "BAD SLUG!" },
  { league: "guillotine-league", season: "25" },
  { league: "guillotine-league", startingBudget: 0 },
  { league: "guillotine-league", startingBudget: 200000 },
  { league: "guillotine-league", teams: 1 },
  { league: "guillotine-league", teams: 40 }
]) {
  res = await handleDraftLabMcp(extRpc("tools/call", { name: "get_guillotine_history", arguments: badArgs }, 651), env, new URL(origin + "/mcp"), extDeps);
  assert.equal((await res.json()).error.code, -32602);
}

// New analysis:read tool 2: get_ranker_calibration
res = await handleDraftLabMcp(extRpc("tools/call", {
  name: "get_ranker_calibration",
  arguments: { format: "dynasty", window: "rebuilding", decision: "trade", timeframe: "long_term", superflex: true, tePremium: false }
}, 66), env, new URL(origin + "/mcp"), extDeps);
const calOut = (await res.json()).result.structuredContent;
assert.equal(calOut.sport, "nfl", "sport defaults to nfl");
assert.equal(calOut.filters.format, "dynasty");
assert.equal(calOut.filters.window, "rebuilding");
assert.equal(calOut.filters.superflex, true);
assert.equal(calOut.provenance.readOnly, true);
assert.equal(calOut.provenance.autoMutatesDefaults, false);
for (const badCal of [
  { sport: "soccer" },
  { format: "invalid_fmt" },
  { window: "tanking" },
  { decision: "cut" },
  { timeframe: "decade" },
  { superflex: "yes" },
  { tePremium: 1 }
]) {
  res = await handleDraftLabMcp(extRpc("tools/call", { name: "get_ranker_calibration", arguments: badCal }, 661), env, new URL(origin + "/mcp"), extDeps);
  assert.equal((await res.json()).error.code, -32602);
}

// New analysis:read tool 4: get_roto_start_worthiness
res = await handleDraftLabMcp(extRpc("tools/call", {
  name: "get_roto_start_worthiness",
  arguments: { league: "game-of-zones-2026" }
}, 665), env, new URL(origin + "/mcp"), extDeps);
const worthOut = (await res.json()).result.structuredContent;
assert.equal(worthOut.leagueId, "game-of-zones-2026");
assert.equal(worthOut.subject, "owner-id");
assert.equal(worthOut.evaluations[0].verdict, "START");
assert.equal(worthOut.provenance.source, "kv:roto_worthiness");
for (const badWorth of [{}, { league: "" }, { league: "BAD SLUG!" }, { league: 123 }]) {
  res = await handleDraftLabMcp(extRpc("tools/call", { name: "get_roto_start_worthiness", arguments: badWorth }, 666), env, new URL(origin + "/mcp"), extDeps);
  assert.equal((await res.json()).error.code, -32602);
}

// New analysis:read tool 5: get_player_opinions
res = await handleDraftLabMcp(extRpc("tools/call", {
  name: "get_player_opinions",
  arguments: { scope: "dynasty", stance: "target", player: "Malik" }
}, 667), env, new URL(origin + "/mcp"), extDeps);
const opOut = (await res.json()).result.structuredContent;
assert.equal(opOut.sport, "nfl", "get_player_opinions defaults sport to nfl");
assert.equal(opOut.subject, "owner-id");
assert.equal(opOut.filters.scope, "dynasty");
assert.equal(opOut.filters.stance, "target");
assert.equal(opOut.filters.player, "Malik");
assert.equal(opOut.provenance.readOnly, true);
assert.equal(opOut.provenance.source, "kv:playerOpinions");
assert.match(opOut.provenance.note, /reviewable hypotheses/i);
for (const badOp of [
  { sport: "soccer" },
  { scope: "bestball" },
  { stance: "love" },
  { player: 123 },
  { player: "x".repeat(81) }
]) {
  res = await handleDraftLabMcp(extRpc("tools/call", { name: "get_player_opinions", arguments: badOp }, 668), env, new URL(origin + "/mcp"), extDeps);
  assert.equal((await res.json()).error.code, -32602);
}

// New analysis:read tool 16: get_roto_progression
res = await handleDraftLabMcp(extRpc("tools/call", {
  name: "get_roto_progression",
  arguments: { league: "game-of-zones-2026", teamId: "t2" }
}, 669), env, new URL(origin + "/mcp"), extDeps);
const progOut = (await res.json()).result.structuredContent;
assert.equal(progOut.tool, "roto_progression");
assert.equal(progOut.leagueId, "game-of-zones-2026");
assert.equal(progOut.teamId, "t2");
assert.equal(progOut.subject, "owner-id");
assert.equal(progOut.provenance.source, "yahoo_roto_current");
assert.equal(progOut.provenance.readOnly, true);
assert.match(progOut.data.summaryText, /My Team/);
for (const badProg of [
  {},
  { league: "" },
  { league: "BAD SLUG!" },
  { league: "game-of-zones-2026", teamId: 123 },
  { league: "game-of-zones-2026", teamId: "" },
  { league: "game-of-zones-2026", teamId: "x".repeat(81) }
]) {
  res = await handleDraftLabMcp(extRpc("tools/call", { name: "get_roto_progression", arguments: badProg }, 670), env, new URL(origin + "/mcp"), extDeps);
  assert.equal((await res.json()).error.code, -32602);
}

// New analysis:read tool 3: validate_claim_queue (REQ-18 shared-drop grouping + REQ-30 usableDates)
res = await handleDraftLabMcp(extRpc("tools/call", {
  name: "validate_claim_queue",
  arguments: {
    claims: [
      { priority: 1, addPlayer: "Target A", dropPlayer: "Bench Guy", bid: 15 },
      { priority: 2, addPlayer: "Target B", dropPlayer: "Bench Guy", bid: 8 },
      { priority: 3, addPlayer: "Target C", dropPlayer: "Bench Guy", bid: 3 }
    ],
    remainingPickups: 1,
    protectedPlayers: ["Core Star"],
    scheduledDates: ["2026-10-12", "2026-10-14", "2026-10-16", "2026-10-19"],
    clearDate: "2026-10-14",
    windowEnd: "2026-10-18"
  }
}, 67), env, new URL(origin + "/mcp"), extDeps);
const queueOut = (await res.json()).result.structuredContent;
assert.equal(queueOut.validation.ok, true);
assert.equal(queueOut.validation.totalClaims, 3);
assert.equal(queueOut.validation.uniqueReplacements, 1, "REQ-18: shared drop groups into 1 replacement");
assert.equal(queueOut.validation.maxAcquisitions, 1);
assert.equal(queueOut.validation.sharedDropGroups.length, 1);
assert.equal(queueOut.validation.sharedDropGroups[0].alternatives.length, 3);
assert.deepEqual(queueOut.usableDates, ["2026-10-14", "2026-10-16"], "REQ-30: filters before clearDate and after windowEnd");

// Protected drop warning & pickup cap error surface cleanly.
res = await handleDraftLabMcp(extRpc("tools/call", {
  name: "validate_claim_queue",
  arguments: {
    claims: [
      { addPlayer: "Streamer 1", dropPlayer: "Core Star" },
      { addPlayer: "Streamer 2", dropPlayer: "Other Bench" }
    ],
    remainingPickups: 1,
    protectedPlayers: ["Core Star"]
  }
}, 68), env, new URL(origin + "/mcp"), extDeps);
const queueWarnOut = (await res.json()).result.structuredContent;
assert.equal(queueWarnOut.validation.ok, false);
assert.ok(queueWarnOut.validation.errors.some(e => e.code === "exceeds_pickup_cap"));
assert.ok(queueWarnOut.validation.warnings.some(w => w.code === "protected_drop"));
assert.equal(queueWarnOut.usableDates, undefined);

// Invalid validate_claim_queue arguments are cleanly rejected.
for (const badQueue of [
  { claims: "not-an-array" },
  { claims: Array.from({ length: 51 }, (_, i) => ({ addPlayer: "P" + i, dropPlayer: "D" })) },
  { claims: [{ addPlayer: 123 }] },
  { claims: [{ addPlayer: "P1", bid: -5 }] },
  { claims: [{ addPlayer: "P1", dropPlayer: "D1" }], remainingPickups: 99 },
  { claims: [{ addPlayer: "P1", dropPlayer: "D1" }], scheduledDates: ["10/14/2026"] },
  { claims: [{ addPlayer: "P1", dropPlayer: "D1" }], clearDate: "tomorrow" },
  { claims: [{ addPlayer: "P1", dropPlayer: "D1" }], windowEnd: "2026-10" }
]) {
  res = await handleDraftLabMcp(extRpc("tools/call", { name: "validate_claim_queue", arguments: badQueue }, 681), env, new URL(origin + "/mcp"), extDeps);
  assert.equal((await res.json()).error.code, -32602);
}

// Multi-client OAuth: RFC 7591 Dynamic Client Registration (Claude, Gemini, localhost Antigravity)
// + default scopes/resource when omitted, while untrusted redirect hosts remain strictly blocked.
assert.equal(meta.registration_endpoint, origin + "/oauth/register");
const badReg = await invoke("/oauth/register", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ client_name: "Evil", redirect_uris: ["https://evil.example/cb"] })
});
assert.equal(badReg.status, 400, "untrusted redirect_uri must be rejected at registration");

const claudeReg = await invoke("/oauth/register", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ client_name: "Claude", redirect_uris: ["https://claude.ai/api/mcp/auth_callback"] })
});
assert.equal(claudeReg.status, 201);
const claudeClient = await claudeReg.json();
assert.match(claudeClient.client_id, /^dcr_[a-f0-9]{32}$/);

// Authorize with omitted scope & omitted resource (common in Claude/Gemini/Antigravity) -> defaults cleanly!
const claudeAuthParams = new URLSearchParams({
  client_id: claudeClient.client_id,
  redirect_uri: "https://claude.ai/api/mcp/auth_callback",
  response_type: "code",
  code_challenge: challenge,
  code_challenge_method: "S256",
  state: "claude-st"
});
let claudeAuth = await invoke("/oauth/authorize?" + claudeAuthParams, {}, extDeps);
assert.equal(claudeAuth.status, 200);
const claudeHtml = await claudeAuth.clone().text();
assert.ok(claudeHtml.includes("Connect AEO Draft Lab to Claude?"));
const claudeCookie = claudeAuth.headers.get("set-cookie").split(";")[0];
const claudeConsent = /name='consent' value='([a-f0-9]+)'/.exec(claudeHtml)?.[1];
claudeAuth = await invoke("/oauth/authorize", {
  method: "POST",
  headers: { cookie: claudeCookie, "Content-Type": "application/x-www-form-urlencoded", Origin: origin },
  body: new URLSearchParams({ consent: claudeConsent, decision: "approve" })
}, extDeps);
assert.equal(claudeAuth.status, 302);
const claudeCode = new URL(claudeAuth.headers.get("location")).searchParams.get("code");
const claudeTokRes = await invoke("/oauth/token", {
  method: "POST",
  body: new URLSearchParams({
    grant_type: "authorization_code",
    client_id: claudeClient.client_id,
    redirect_uri: "https://claude.ai/api/mcp/auth_callback",
    code: claudeCode,
    code_verifier: verifier
  })
}, extDeps);
assert.equal(claudeTokRes.status, 200);
const claudeTok = await claudeTokRes.json();
assert.equal(claudeTok.scope, "trades:read rosters:read coverage:read analysis:read");
const claudeRpc = new Request(origin + "/mcp", {
  method: "POST",
  headers: { Authorization: "Bearer " + claudeTok.access_token, "Content-Type": "application/json" },
  body: JSON.stringify({ jsonrpc: "2.0", method: "tools/list", id: 70 })
});
const claudeTools = (await (await handleDraftLabMcp(claudeRpc, env, new URL(origin + "/mcp"), extDeps)).json()).result.tools;
assert.equal(claudeTools.length, 16, "default multi-client consent grants all 16 read-only tools");
assert.ok(claudeTools.some(t => t.name === "get_roto_start_worthiness"));
assert.ok(claudeTools.some(t => t.name === "get_roto_progression"));
assert.ok(claudeTools.some(t => t.name === "get_player_opinions"));

// Loopback registration (Antigravity / local desktop MCP) & Gemini trusted host metadata document work too.
const localReg = await invoke("/oauth/register", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ client_name: "Antigravity", redirect_uris: ["http://127.0.0.1:43123/oauth/callback"] })
});
assert.equal(localReg.status, 201);
const geminiMetaAuth = await invoke("/oauth/authorize?" + new URLSearchParams({
  client_id: "https://gemini.google.com/oauth/client.json",
  redirect_uri: "https://gemini.google.com/mcp/oauth/callback",
  response_type: "code",
  code_challenge: challenge,
  code_challenge_method: "S256"
}), {}, extDeps);
assert.equal(geminiMetaAuth.status, 200);

// Gemini Connected Apps / Enterprise multi-URI DCR (6+ Google OAuth relay URIs on
// oauth-redirect*.googleusercontent.com and vertexaisearch.cloud.google.com) succeeds,
// while arbitrary googleusercontent.com subdomains remain strictly blocked.
const geminiDcrRes = await invoke("/oauth/register", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    redirect_uris: [
      "https://oauth-redirect.googleusercontent.com/r/gemini-prod",
      "https://oauth-redirect.googleusercontent.com/a/gemini-prod",
      "https://oauth-redirect-sandbox.googleusercontent.com/r/gemini-sbx",
      "https://oauth-redirect-sandbox.googleusercontent.com/a/gemini-sbx",
      "https://oauth-redirect-test.googleusercontent.com/r/gemini-test",
      "https://oauth-redirect-test.googleusercontent.com/a/gemini-test",
      "https://vertexaisearch.cloud.google.com/oauth-redirect"
    ]
  })
});
assert.equal(geminiDcrRes.status, 201, "Gemini multi-URI Google relay DCR must succeed");
const geminiClient = await geminiDcrRes.json();
assert.equal(geminiClient.client_name, "Gemini");
assert.equal(geminiClient.redirect_uris.length, 7);
const geminiRelayAuth = await invoke("/oauth/authorize?" + new URLSearchParams({
  client_id: geminiClient.client_id,
  redirect_uri: "https://oauth-redirect.googleusercontent.com/r/gemini-prod",
  response_type: "code",
  code_challenge: challenge,
  code_challenge_method: "S256"
}), {}, extDeps);
assert.equal(geminiRelayAuth.status, 200);
assert.ok((await geminiRelayAuth.text()).includes("Connect AEO Draft Lab to Gemini?"));

const evilGoogleUserContent = await invoke("/oauth/register", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ redirect_uris: ["https://attacker-bucket.googleusercontent.com/cb"] })
});
assert.equal(evilGoogleUserContent.status, 400, "arbitrary googleusercontent.com hosts must stay blocked");

// Worker integration: verify worker.js MCP deps for get_guillotine_history and get_ranker_calibration.
{
  const wKv = new MemoryKv();
  const wEnv = { ...env, MOCKS: wKv };
  // Seed a valid MCP access token for owner-id with analysis:read.
  const rawAccess = "a".repeat(64);
  const accessHashBytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(rawAccess));
  const accessHash = [...new Uint8Array(accessHashBytes)].map(x => x.toString(16).padStart(2, "0")).join("");
  await wKv.put("mcp:access:" + accessHash, JSON.stringify({
    subject: "owner-id",
    clientId: "https://chatgpt.com/oauth/client.json",
    resource: origin + "/mcp",
    scope: "analysis:read",
    expiresAt: Date.now() + 60000
  }));

  const callWorkerMcp = (name, args, id = 90) => worker.fetch(new Request(origin + "/mcp", {
    method: "POST",
    headers: { Authorization: "Bearer " + rawAccess, "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: args } })
  }), wEnv);

  // Missing guillotine archive returns an explicit tool error.
  let wRes = await callWorkerMcp("get_guillotine_history", { league: "my-chop", season: "2025" }, 91);
  let wJson = await wRes.json();
  assert.equal(wJson.result.isError, true);
  assert.match(wJson.result.content[0].text, /No transaction archive found/);

  // Seed league profile + archived guillotine transactions.
  await wKv.put("league:my-chop", JSON.stringify({ id: "my-chop", name: "My Chop", faabBudget: 1000, teams: 4 }));
  await wKv.put("transactionArchive:my-chop:2025", JSON.stringify({
    leagueId: "my-chop",
    leagueName: "My Chop",
    season: "2025",
    transactions: [
      {
        transaction_key: "449.l.1.tr.1",
        type: "drop",
        timestamp: 1758000000,
        players: Array.from({ length: 6 }, (_, i) => ({ type: "drop", name: "Chopped " + i, source_team_key: "449.l.1.t.4" }))
      },
      {
        transaction_key: "449.l.1.tr.2",
        type: "add/drop",
        timestamp: 1758100000,
        faab_bid: 250,
        players: [{ type: "add", name: "Star RB", pos: "RB", team: "DET", destination_team_key: "449.l.1.t.1" }]
      }
    ]
  }));
  wRes = await callWorkerMcp("get_guillotine_history", { league: "my-chop", season: "2025" }, 92);
  wJson = await wRes.json();
  assert.equal(wJson.result.isError, undefined);
  assert.equal(wJson.result.structuredContent.startingBudget, 1000);
  assert.equal(wJson.result.structuredContent.initialTeams, 4);
  assert.equal(wJson.result.structuredContent.eliminationsDetected, 1);
  assert.equal(wJson.result.structuredContent.totalFaabBids, 1);
  assert.equal(wJson.result.structuredContent.cumulativeDeadBudget, 1000);

  // Seed rankings + valuation profiles for admin owner-id (admin uses unscoped rankings:nfl).
  await wKv.put("rankings:nfl", JSON.stringify({
    version: 1,
    sport: "nfl",
    events: [
      { id: "e1", createdAt: 1000, sport: "nfl", winner: { id: "p1", name: "Alpha WR", pos: "WR" }, loser: { id: "p2", name: "Beta WR", pos: "WR" }, context: { format: "dynasty", teamWindow: "rebuilding" } }
    ]
  }));
  await wKv.put("valuationProfiles:nfl", JSON.stringify({
    p1: { id: "p1", name: "Alpha WR", pos: "WR", volume: 80, efficiency: 75, profile: 70, youngUpside: true },
    p2: { id: "p2", name: "Beta WR", pos: "WR", volume: 65, efficiency: 70, profile: 60, veteran: true }
  }));
  wRes = await callWorkerMcp("get_ranker_calibration", { sport: "nfl", format: "dynasty", window: "rebuilding" }, 93);
  wJson = await wRes.json();
  assert.equal(wJson.result.isError, undefined);
  const wCal = wJson.result.structuredContent;
  assert.equal(wCal.pairCount, 1);
  assert.equal(wCal.confidence, "insufficient");
  assert.equal(wCal.provenance.readOnly, true);
  assert.equal(wCal.provenance.autoMutatesDefaults, false);
  assert.equal(wCal.provenance.source, "kv:rankings");
  assert.equal(wCal.provenance.sport, "nfl");

  // Worker integration for get_roto_start_worthiness: missing profile, unsupported sport, missing snapshot, and valid NBA roto league.
  wRes = await callWorkerMcp("get_roto_start_worthiness", { league: "missing-league" }, 94);
  wJson = await wRes.json();
  assert.equal(wJson.result.isError, true);
  assert.match(wJson.result.content[0].text, /league profile not found/i);

  await wKv.put("league:nfl-league", JSON.stringify({ id: "nfl-league", name: "NFL League", sport: "nfl" }));
  wRes = await callWorkerMcp("get_roto_start_worthiness", { league: "nfl-league" }, 95);
  wJson = await wRes.json();
  assert.equal(wJson.result.isError, true);
  assert.match(wJson.result.content[0].text, /only supported for NBA and NHL/i);

  await wKv.put("league:goz-roto", JSON.stringify({
    id: "goz-roto",
    name: "Game of Zones",
    sport: "nba",
    scoringMode: "roto",
    maxGamesPlayed: 82,
    starters: { G: 1, C: 1 }
  }));
  wRes = await callWorkerMcp("get_roto_start_worthiness", { league: "goz-roto" }, 96);
  wJson = await wRes.json();
  assert.equal(wJson.result.isError, true);
  assert.match(wJson.result.content[0].text, /No cached roster snapshot/i);

  await wKv.put("leagueSnapshot:goz-roto", JSON.stringify({
    leagueId: "goz-roto",
    syncedAt: Date.now() - 60_000,
    roster: [
      { player_key: "478.p.1", name: "Nikola Jokic", pos: "C", team: "DEN", roster_slot: "C" },
      { player_key: "478.p.2", name: "Luka Doncic", pos: "PG/SG", team: "LAL", roster_slot: "G" }
    ]
  }));
  await wKv.put("rotoCurrent:goz-roto", JSON.stringify({
    fetchedAt: "2026-12-27T08:00:00Z",
    teams: [
      { id: "t1", name: "My Team", mine: true, values: { "FG%": 0.49, "FT%": 0.81, "3PM": 120, PTS: 1000, REB: 400, AST: 300, STL: 70, BLK: 30, TO: 110 } },
      { id: "t2", name: "Rival", mine: false, values: { "FG%": 0.47, "FT%": 0.78, "3PM": 150, PTS: 950, REB: 460, AST: 260, STL: 65, BLK: 60, TO: 130 } }
    ]
  }));
  await wKv.put("lineupAudit:goz-roto", JSON.stringify({ auditedAt: 1766820000000 }));
  wRes = await callWorkerMcp("get_roto_start_worthiness", { league: "goz-roto" }, 97);
  wJson = await wRes.json();
  assert.equal(wJson.result.isError, undefined);
  const wWorth = wJson.result.structuredContent;
  assert.equal(wWorth.leagueId, "goz-roto");
  assert.equal(wWorth.sport, "nba");
  assert.equal(wWorth.evaluations.length, 2);
  assert.equal(wWorth.lastLineupAuditAt, 1766820000000);
  assert.equal(wWorth.provenance.readOnly, true);
  assert.equal(wWorth.provenance.leagueId, "goz-roto");
  assert.equal(wWorth.provenance.source, "kv:roto_worthiness");
  assert.equal(typeof wWorth.provenance.generatedAt, "number");

  // Worker integration for get_player_opinions: empty sport + filtered seeded opinions.
  wRes = await callWorkerMcp("get_player_opinions", { sport: "nhl" }, 98);
  wJson = await wRes.json();
  assert.equal(wJson.result.isError, undefined);
  assert.equal(wJson.result.structuredContent.sport, "nhl");
  assert.equal(wJson.result.structuredContent.count, 0);
  assert.equal(wJson.result.structuredContent.updatedAt, null);
  assert.deepEqual(wJson.result.structuredContent.opinions, []);
  assert.equal(wJson.result.structuredContent.provenance.readOnly, true);
  assert.equal(wJson.result.structuredContent.provenance.source, "kv:playerOpinions");
  assert.match(wJson.result.structuredContent.provenance.note, /never immutable filters/i);

  await wKv.put("playerOpinions:nba", JSON.stringify({
    sport: "nba",
    updatedAt: 1766900000000,
    records: {
      "nikola jokic::dynasty::contender": {
        key: "nikola jokic::dynasty::contender",
        player: "Nikola Jokić",
        sport: "nba",
        scope: "dynasty",
        teamContext: "contender",
        stance: "target",
        confidence: "high",
        reasoning: "Unrivaled 9-cat floor.",
        excluded: false,
        updatedAt: 1766900000000
      },
      "dejounte murray::dynasty::general": {
        key: "dejounte murray::dynasty::general",
        player: "Dejounte Murray",
        sport: "nba",
        scope: "dynasty",
        teamContext: "general",
        stance: "avoid",
        confidence: "medium",
        reasoning: "Wait-and-see post-injury efficiency ramp-up.",
        excluded: false,
        updatedAt: 1766850000000
      },
      "bench guard::redraft::general": {
        key: "bench guard::redraft::general",
        player: "Bench Guard",
        sport: "nba",
        scope: "redraft",
        teamContext: "general",
        stance: "exclude",
        confidence: "low",
        reasoning: "Low minutes unless injury opens a role.",
        excluded: true,
        updatedAt: 1766800000000
      }
    }
  }));

  // All NBA opinions sorted newest-first.
  wRes = await callWorkerMcp("get_player_opinions", { sport: "nba" }, 99);
  wJson = await wRes.json();
  assert.equal(wJson.result.structuredContent.count, 3);
  assert.equal(wJson.result.structuredContent.updatedAt, 1766900000000);
  assert.deepEqual(
    wJson.result.structuredContent.opinions.map(o => o.player),
    ["Nikola Jokić", "Dejounte Murray", "Bench Guard"]
  );

  // Filter by scope.
  wRes = await callWorkerMcp("get_player_opinions", { sport: "nba", scope: "dynasty" }, 100);
  wJson = await wRes.json();
  assert.equal(wJson.result.structuredContent.count, 2);

  // Filter by stance.
  wRes = await callWorkerMcp("get_player_opinions", { sport: "nba", stance: "exclude" }, 101);
  wJson = await wRes.json();
  assert.equal(wJson.result.structuredContent.count, 1);
  assert.equal(wJson.result.structuredContent.opinions[0].player, "Bench Guard");
  assert.equal(wJson.result.structuredContent.opinions[0].excluded, true);

  // Case-insensitive + diacritic-friendly player substring filter.
  wRes = await callWorkerMcp("get_player_opinions", { sport: "nba", player: "jokic" }, 102);
  wJson = await wRes.json();
  assert.equal(wJson.result.structuredContent.count, 1);
  assert.equal(wJson.result.structuredContent.opinions[0].player, "Nikola Jokić");

  // Combined scope + player filter returning 0 matches cleanly.
  wRes = await callWorkerMcp("get_player_opinions", { sport: "nba", scope: "redraft", player: "murray" }, 103);
  wJson = await wRes.json();
  assert.equal(wJson.result.structuredContent.count, 0);
  assert.deepEqual(wJson.result.structuredContent.opinions, []);

  // Worker integration for get_waiver_opportunities (validation, missing profile, and live cached NHL/NBA results).
  wRes = await callWorkerMcp("get_waiver_opportunities", { league: "BAD SLUG" }, 104);
  assert.equal((await wRes.json()).error.code, -32602);
  wRes = await callWorkerMcp("get_waiver_opportunities", { league: "goz-roto", limit: 99 }, 105);
  assert.equal((await wRes.json()).error.code, -32602);

  await wKv.put("leagueSnapshot:goz-roto", JSON.stringify({
    leagueId: "goz-roto",
    syncedAt: Date.now() - 60_000,
    roster: [
      { player_key: "478.p.1", name: "Nikola Jokic", pos: "C", team: "DEN", roster_slot: "C" },
      { player_key: "478.p.99", name: "Deep Bench Guy", pos: "SG", team: "WAS", roster_slot: "BN" }
    ],
    available: [
      { player_key: "478.p.20", name: "Alex Caruso", pos: "PG/SG", team: "OKC", roster_pct: 55, roster_trend: 7, availability_status: "FA" }
    ]
  }));
  await wKv.put("leagueSettingsSnapshot:goz-roto", JSON.stringify({ summary: { rules: { waiver_time: "2" } } }));
  wRes = await callWorkerMcp("get_waiver_opportunities", { league: "goz-roto", limit: 5 }, 106);
  wJson = await wRes.json();
  assert.equal(wJson.result.isError, undefined);
  const wWaiv = wJson.result.structuredContent;
  assert.equal(wWaiv.leagueId, "goz-roto");
  assert.equal(wWaiv.provenance.readOnly, true);
  assert.equal(wWaiv.candidates[0].name, "Alex Caruso");
  assert.equal(wWaiv.suggestedDrops[0].name, "Deep Bench Guy");
  assert.equal(wWaiv.pairings[0].addPlayer, "Alex Caruso");
  assert.deepEqual(wWaiv.pairings[0].suggestedDrops, ["Deep Bench Guy"]);

  // Worker integration for get_roto_progression (MCP tool #16) and GET /api/tools/roto_progression.
  wRes = await callWorkerMcp("get_roto_progression", { league: "missing-league" }, 107);
  wJson = await wRes.json();
  assert.equal(wJson.result.isError, true);
  assert.match(wJson.result.content[0].text, /League profile not found/i);

  wRes = await callWorkerMcp("get_roto_progression", { league: "nfl-league" }, 108);
  wJson = await wRes.json();
  assert.equal(wJson.result.isError, true);
  assert.match(wJson.result.content[0].text, /supports NBA and NHL roto leagues/i);

  wRes = await callWorkerMcp("get_roto_progression", { league: "goz-roto" }, 109);
  wJson = await wRes.json();
  assert.equal(wJson.result.isError, undefined);
  const wProg = wJson.result.structuredContent;
  assert.equal(wProg.tool, "roto_progression");
  assert.equal(wProg.leagueId, "goz-roto");
  assert.equal(wProg.provenance.source, "yahoo_roto_current");
  assert.equal(wProg.provenance.readOnly, true);
  assert.equal(wProg.provenance.snapshotAt, "2026-12-27T08:00:00Z");
  assert.equal(wProg.data.team.id, "t1");
  assert.equal(wProg.data.team.totalTeams, 2);
  assert.equal(wProg.data.normalized.categories.length, 9);
  assert.ok(wProg.data.opportunities.length > 0);
  assert.ok(wProg.data.risks.length > 0);
  assert.match(wProg.data.summaryText, /My Team — Rank/);

  // Explicit teamId targeting Rival works too.
  wRes = await callWorkerMcp("get_roto_progression", { league: "goz-roto", teamId: "t2" }, 110);
  wJson = await wRes.json();
  assert.equal(wJson.result.isError, undefined);
  assert.equal(wJson.result.structuredContent.data.team.id, "t2");

  // HTTP endpoint GET /api/tools/roto_progression works with admin auth.
  const wHttpEnv = { MOCKS: wKv, AUTH_TOKEN: "secret" };
  const httpProgRes = await worker.fetch(
    new Request("https://example.test/api/tools/roto_progression?league=goz-roto&teamId=t1", {
      headers: { "x-auth-token": "secret" }
    }),
    wHttpEnv
  );
  assert.equal(httpProgRes.status, 200);
  const httpProg = await httpProgRes.json();
  assert.equal(httpProg.tool, "roto_progression");
  assert.equal(httpProg.leagueId, "goz-roto");
  assert.equal(httpProg.provenance.source, "yahoo_roto_current");
  assert.equal(httpProg.data.team.id, "t1");
}

console.log("Draft Lab MCP OAuth, multi-client DCR (ChatGPT/Claude/Gemini/Antigravity), independent consent, read-only tool and security tests passed.");
