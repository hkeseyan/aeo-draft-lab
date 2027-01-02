import { analyzeScheduleWaivers, planningWindow, localDate, shiftDate } from './waiver-planner.js';
import { advanceNbaSeasonRefresh, currentNbaSeason, fetchGameSchedule, manualGameSchedule, nbaSeasonKey, nbaTeamsScheduleResponse } from './waiver-schedules.js';
import { buildYahooHockeyWaiverExport } from './yahoo-hockey-export.js';
import { normalizeYahooPendingTrades } from './yahoo-pending-trades.js';
import { isKeeperLeague, keeperAdvice, keeperHolds, keeperSeasons, keeperValuer, labelWaiverReport, myPricesKey, rosRanks, rosRanksKey, stanceKey, thisSeason } from './yahoo-keeper-costs.js';
import { chooseSleeperDraft, needsSleeperPlayerLookup, normalizeSleeperDraft } from './sleeper-draft.js';
import { extractSleeperSettingsSummary, findSleeperInjuryMismatches, nextSleeperIrState, normalizeSleeperRosterSnapshot, normalizeSleeperTransactions } from './sleeper-inseason.js';
import { normalizeFantraxDraft } from './fantrax-draft.js';
import { auditFantraxWeeklyLineup, extractFantraxSettingsSummary, fantraxScoringWeekDates, normalizeFantraxRosterSnapshot } from './fantrax-inseason.js';
import { EXPERT_KEY, MARKET_GRID, MARKET_KEY, buildDynastyBoard, dueMarketKeys, marketHistoryKey, marketKey, refreshExpert, refreshMarket, settingsFromSleeper } from './dynasty-values.js';
import { NFL_PRODUCTION } from './nfl-production.js';
import { IR_SLOTS, nextIrState } from './ir-alerts.js';
import { INJURY_LOG_CRON, INJURY_LOG_KEY, INJURY_LOG_SPORTS, isInjuryLogTime, nextInjuryLog } from './injury-log.js';
import { buildFootballCopy } from './football-copies.js';
import { playerAvailability } from './player-status.js';
import { handleDraftLabMcp, readMcpReturn, clearMcpReturnCookie } from './draft-lab-mcp.js';
import {
  clearMobileReturnCookie,
  handleMobileAuth,
  readMobileReturn,
  resolveMobileBearerUser
} from './mobile-auth.js';
import {
  DEFAULT_BUNDLE_ID,
  DEFAULT_PUSH_PREFS,
  MAX_DEVICES_PER_USER,
  apnsConfigured,
  buildApnsJwt,
  buildPushDigest,
  mobileDevicesKey,
  mobilePushPrefsKey,
  mobilePushStateKey,
  nextSentPushState,
  normalizeDeviceToken,
  normalizePushPrefs,
  privateJson,
  sanitizeDeviceRecord,
  sendApnsNotification
} from './mobile-push.js';
import './public/keeper-rules.js';
import { PlayerPools, SportConfig, AuctionReview, CategoryFit, CategoryGaps, RotoForecast, RotoProgression, TradePartners, loadSportPool, buildServerRotoInput, projectServerRoto } from './roto-server.js';
import { BRIEF_EMAIL_CONFIG_KEY, BRIEF_INDEX_KEY, MAX_SAVED_BRIEFINGS, briefContentHash, briefKey, briefSlotKey, briefingEmailHtml, buildDailyBriefing, shouldSendBriefingEmail } from './daily-briefing.js';
import { reconstructGuillotineMarket } from './guillotine-faab-history.js';
import { detectOpinionTriggers, normPlayerKey, opinionsKey, upsertOpinion } from './player-opinions.js';
import {
  COVERAGE_STATUS,
  DEFAULT_SETTINGS_REFRESH_MS,
  PILOT_LEAGUES,
  buildCoverageEntry,
  coverageContentHash,
  coverageKey,
  diffLeagueSettings,
  extractYahooSettingsSummary,
  settingsSnapshotKey,
  sha256Hex,
  summarizeCoverage
} from './coverage-ledger.js';
import { diffTransactions, txnScanContentHash, txnScanKey } from './transaction-diff.js';
import { auditMultiDayLineups, falseNegativesKey, lineupAuditContentHash, lineupAuditKey, normalizeIntentionalBench, starterCountsFromSettings } from './lineup-audit.js';
import { deriveRecentFormFromHashtag, evaluateRotoRosterWorthiness } from './games-cap-worthiness.js';
import { mergeYahooStatBuckets, parseYahooPlayerStatsPayload, rosterStatsKey } from './yahoo-player-stats.js';
import { buildContestedNeeds, evaluateWaiverOpportunities } from './waiver-opportunities.js';
import { FinanceLedger } from './finance-store.js';
import { HASHTAG_MODES, hashtagRosKey, parseNbaHashtag, validateHashtagSnapshot } from './hashtag-parser.js';
import {
  RANKER_DECISIONS,
  RANKER_FORMATS,
  RANKER_TIMEFRAMES,
  RANKER_WINDOWS,
  calibrateValuationFromRanker,
} from './ranker-calibration.js';
export { FinanceLedger };
var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// worker.js
var CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,POST,PUT,DELETE,OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type,x-auth-token"
};
var J = /* @__PURE__ */ __name((obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { "Content-Type": "application/json; charset=utf-8", ...CORS } }), "J");
function authed(request, env) {
  if (!env.AUTH_TOKEN) return true;
  return request.headers.get("x-auth-token") === env.AUTH_TOKEN;
}
__name(authed, "authed");
function leagueId(url) {
  const l = url.searchParams.get("league");
  return l && /^[a-z0-9-]{1,40}$/.test(l) ? l : "aeo-keepers";
}
__name(leagueId, "leagueId");
var setupKey = /* @__PURE__ */ __name((lg) => lg === "aeo-keepers" ? "setup:main" : `setup:${lg}`, "setupKey");
var historyKey = /* @__PURE__ */ __name((lg) => `history:${lg}`, "historyKey");
var mocksIndexKey = /* @__PURE__ */ __name((lg) => lg === "aeo-keepers" ? "index" : `index:${lg}`, "mocksIndexKey");
var mockRecordKey = /* @__PURE__ */ __name((lg, id) => lg === "aeo-keepers" ? `mock:${id}` : `mock:${lg}:${id}`, "mockRecordKey");
var leagueProfileKey = /* @__PURE__ */ __name((id) => `league:${id}`, "leagueProfileKey");
var leagueHistoryKey = /* @__PURE__ */ __name((id) => `leagueHistory:${id}`, "leagueHistoryKey");
var commishKey = /* @__PURE__ */ __name((lg) => `commish:${lg}`, "commishKey");
var commishHistoryKey = /* @__PURE__ */ __name((lg) => `commishHistory:${lg}`, "commishHistoryKey");
var inSeasonStateKey = /* @__PURE__ */ __name((lg) => `inseason:${lg}`, "inSeasonStateKey");
var inSeasonReportsKey = /* @__PURE__ */ __name((lg) => `inseasonReports:${lg}`, "inSeasonReportsKey");
var inSeasonReportKey = /* @__PURE__ */ __name((lg, id) => `inseasonReport:${lg}:${id}`, "inSeasonReportKey");
var inSeasonTicketsKey = /* @__PURE__ */ __name((lg) => `inseasonTickets:${lg}`, "inSeasonTicketsKey");
var inSeasonTicketKey = /* @__PURE__ */ __name((lg, id) => `inseasonTicket:${lg}:${id}`, "inSeasonTicketKey");
var leagueSourceConfigKey = /* @__PURE__ */ __name((lg) => `leagueSource:${lg}`, "leagueSourceConfigKey");
var leagueSnapshotKey = /* @__PURE__ */ __name((lg) => `leagueSnapshot:${lg}`, "leagueSnapshotKey");
var irCheckKey = /* @__PURE__ */ __name((lg) => `irCheck:${lg}`, "irCheckKey");
var footballCopyKey = /* @__PURE__ */ __name((lg, savedAt) => `footballCopy:${lg}:${savedAt}`, "footballCopyKey");
var footballCopyLatestKey = /* @__PURE__ */ __name((lg) => `footballCopyLatest:${lg}`, "footballCopyLatestKey");
var auctionResultsKey = /* @__PURE__ */ __name((lg) => `auctionResults:${lg}`, "auctionResultsKey");
var rotoCurrentKey = /* @__PURE__ */ __name((lg) => `rotoCurrent:${lg}`, "rotoCurrentKey");
// Fantrax's public fxea/general API started requiring an API key (not needed as
// of 2026-09-27, confirmed required as of 2026-12-24). A single-league key is
// scoped to one real Fantrax league - not a Draft Lab profile id, since the
// import route needs to resolve a key before any Draft Lab profile exists yet
// - stored under the real Fantrax league id it was issued for. A multiple-
// league key (env.FANTRAX_API_KEY) works for any league, and for the two
// calls (getPlayerIds/getAdp) that aren't scoped to a league at all.
var fantraxAuthKey = /* @__PURE__ */ __name((fxId) => `fantraxAuth:${fxId}`, "fantraxAuthKey");
var FANTRAX_UA = "AEO-Draft-Lab/1.0 (+https://aeo-draft-lab.hkeseyan.workers.dev)";
async function fantraxApiKeyFor(kv, env, fxId) {
  if (fxId) {
    const perLeague = await kv.get(fantraxAuthKey(fxId), { type: "json" });
    if (perLeague && perLeague.apiKey) return perLeague.apiKey;
  }
  if (env.FANTRAX_API_KEY) return env.FANTRAX_API_KEY;
  // No global key yet - any already-issued single-league key also works for
  // the two league-agnostic calls (getPlayerIds/getAdp) per Fantrax's own
  // docs, and is at least worth trying for a league-specific call too.
  const list = await kv.list({ prefix: "fantraxAuth:" });
  for (const k of list.keys) {
    const v = await kv.get(k.name, { type: "json" });
    if (v && v.apiKey) return v.apiKey;
  }
  return null;
}
__name(fantraxApiKeyFor, "fantraxApiKeyFor");
function fantraxUrl(base, params, apiKey) {
  const usp = new URLSearchParams(params);
  usp.set("apiKey", apiKey);
  return `${base}?${usp.toString()}`;
}
__name(fantraxUrl, "fantraxUrl");
var rankingsKey = /* @__PURE__ */ __name((sport) => `rankings:${sport}`, "rankingsKey");
var valuationProfilesKey = /* @__PURE__ */ __name((sport) => `valuationProfiles:${sport}`, "valuationProfilesKey");
var faabCalibrationKey = /* @__PURE__ */ __name((lg) => `faabCalibration:${lg}`, "faabCalibrationKey");
var FAAB_CALIBRATION_VERSION = "off-with-their-heads-through-2026-09-30-v2";
// The preserved bid stacks are observations, not universal price rules. Keeping
// the winner and the lower stack separate lets the model distinguish a broadly
// competitive market from one manager's outlier bid.
var FAAB_CALIBRATION_SEED = [
  { date: "2026-09-16", week: 2, team_count: 18, player: "Caleb Douglas", pos: "WR", tier: "depth", winning_bid: 0, losing_bids: [0, 0], winning_manager: "Ilyn Payne", notes: "Won on waiver priority." },
  { date: "2026-09-16", week: 2, team_count: 18, player: "Josh Jacobs", pos: "RB", tier: "starter", winning_bid: 11, losing_bids: [1], winning_manager: "Gamble Play Edward" },
  { date: "2026-09-16", week: 2, team_count: 18, player: "Tucker Kraft", pos: "TE", tier: "starter", winning_bid: 21, losing_bids: [19, 12, 7], winning_manager: "Ilyn Payne" },
  { date: "2026-09-16", week: 2, team_count: 18, player: "Emeka Egbuka", pos: "WR", tier: "starter", winning_bid: 57, losing_bids: [50, 17, 5], winning_manager: "Ilyn Payne" },
  { date: "2026-09-16", week: 2, team_count: 18, player: "Jeremiyah Love", pos: "RB", tier: "starter", winning_bid: 200, losing_bids: [200, 75, 53, 50, 15], winning_manager: "Trick Play taron", notes: "Tie won on waiver priority; clear outlier above the next cluster." },
  { date: "2026-09-16", week: 2, team_count: 18, player: "Malik Nabers", pos: "WR", tier: "core", winning_bid: 200, losing_bids: [200, 170, 150, 86, 39, 36, 25], winning_manager: "ArtTakesNote", notes: "Tie won on waiver priority." },
  { date: "2026-09-16", week: 2, team_count: 18, player: "Puka Nacua", pos: "WR", tier: "elite", winning_bid: 400, losing_bids: [350, 306, 299, 278, 200, 150, 67, 51, 50], winning_manager: "Trick Play taron", notes: "Endgame WR; deep consensus market." },
  { date: "2026-09-23", week: 3, team_count: 18, player: "Jameson Williams", pos: "WR", tier: "starter", winning_bid: 17, losing_bids: [], winning_manager: "Ilyn Payne", complete_stack: false },
  { date: "2026-09-30", week: 4, team_count: 18, player: "Jaylen Wright", pos: "RB", tier: "depth", winning_bid: 3, losing_bids: [2], winning_manager: "Ilyn Payne" },
  { date: "2026-09-30", week: 4, team_count: 18, player: "Braelon Allen", pos: "RB", tier: "starter", winning_bid: 125, losing_bids: [24, 3, 0], winning_manager: "Beast Mode roberto", notes: "Outlier winner; competitive market was near $24." },
  { date: "2026-09-30", week: 4, team_count: 18, player: "Rashee Rice", pos: "WR", tier: "core", winning_bid: 126, losing_bids: [75, 64, 17], winning_manager: "Puka di Beppo" },
  { date: "2026-09-30", week: 4, team_count: 18, player: "Matthew Golden", pos: "WR", tier: "starter", winning_bid: 150, losing_bids: [75, 58, 50, 43, 5, 3, 0], winning_manager: "Beast Mode roberto", notes: "Outlier winner above a $75 competitive market." },
  { date: "2026-09-30", week: 4, team_count: 18, player: "Saquon Barkley", pos: "RB", tier: "elite", winning_bid: 203, losing_bids: [100, 76, 76, 27], winning_manager: "Ilyn Payne", notes: "User won; endgame RB2 profile, but the next bid was $100." },
  { date: "2026-09-30", week: 4, team_count: 18, player: "Kyren Williams", pos: "RB", tier: "core", winning_bid: 300, losing_bids: [276, 266, 133, 118, 100, 76, 50, 27], winning_manager: "3rd Down 4 What!", notes: "Consensus competitive market, not a lone outlier." },
  { date: "2026-09-16", week: 2, team_count: 12, player: "Dalton Kincaid", pos: "TE", tier: "starter", winning_bid: 5, losing_bids: [2], winning_manager: "Overtime Emin" },
  { date: "2026-09-16", week: 2, team_count: 12, player: "Cam Skattebo", pos: "RB", tier: "starter", winning_bid: 47, losing_bids: [36, 26, 25, 17], winning_manager: "Daejon Loves U" },
  { date: "2026-09-16", week: 2, team_count: 12, player: "Tee Higgins", pos: "WR", tier: "core", winning_bid: 51, losing_bids: [32, 10], winning_manager: "Goal Line David" },
  { date: "2026-09-16", week: 2, team_count: 12, player: "Davante Adams", pos: "WR", tier: "core", winning_bid: 75, losing_bids: [16], winning_manager: "P's Buffalo Wings" },
  { date: "2026-09-16", week: 2, team_count: 12, player: "Saquon Barkley", pos: "RB", tier: "elite", winning_bid: 199, losing_bids: [175, 127, 77, 67, 56, 20], winning_manager: "Bootleg David", notes: "Deep 12-team bid stack." },
  { date: "2026-09-16", week: 2, team_count: 12, player: "Brock Bowers", pos: "TE", tier: "elite", winning_bid: 250, losing_bids: [56, 53, 15, 11], winning_manager: "Beast Mode Paul", notes: "Large outlier winner." },
  { date: "2026-09-16", week: 2, team_count: 12, player: "Parker Washington", pos: "WR", tier: "starter", winning_bid: 300, losing_bids: [111, 57, 20, 17, 9], winning_manager: "P's Buffalo Wings", notes: "Large outlier winner." },
  { date: "2026-09-16", week: 2, team_count: 12, player: "George Kittle", pos: "TE", tier: "elite", winning_bid: 13, losing_bids: [], winning_manager: "Daejon Loves U", complete_stack: false }
];
var WAIVER_TICKET_STATUSES = /* @__PURE__ */ new Set(["draft", "approved", "submitted", "verified", "not_won", "cancelled"]);
var WAIVER_TICKET_ACTIONS = /* @__PURE__ */ new Set(["add", "drop", "hold", "wait"]);
function slugify(s) {
  return String(s || "").toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/(^-+|-+$)/g, "").slice(0, 40) || "league";
}
__name(slugify, "slugify");
function rankingSport(url) {
  const sport = String(url.searchParams.get("sport") || "nfl").toLowerCase();
  return /^[a-z0-9-]{1,20}$/.test(sport) ? sport : null;
}
__name(rankingSport, "rankingSport");
function rankingPlayer(raw) {
  const id = String(raw && raw.id || "").slice(0, 80);
  const name = String(raw && raw.name || "").trim().slice(0, 100);
  if (!id || !name) return null;
  return {
    id,
    name,
    pos: String(raw && raw.pos || "").toUpperCase().slice(0, 20),
    team: String(raw && raw.team || "").toUpperCase().slice(0, 20)
  };
}
__name(rankingPlayer, "rankingPlayer");
function rankingContext(raw) {
  const value = (key, fallback) => {
    const v = String(raw && raw[key] || fallback).trim().toLowerCase();
    return /^[a-z0-9_-]{1,40}$/.test(v) ? v : fallback;
  };
  // Context is deliberately recorded with every event even though the first board
  // is one-dimensional. Future views can filter/re-weight the same raw events
  // without guessing what a past choice meant.
  const matchupType = value("matchupType", "cross_position");
  return {
    decision: value("decision", "overall"),
    timeframe: value("timeframe", "season"),
    teamWindow: value("teamWindow", "neutral"),
    format: value("format", "generic"),
    superflex: value("superflex", "off") === "on" ? "on" : "off",
    tePremium: value("tePremium", "off") === "on" ? "on" : "off",
    matchupType: matchupType === "same_position" || matchupType === "cross_position" ? matchupType : "cross_position"
  };
}
__name(rankingContext, "rankingContext");
var ACCOUNTS_ON = /* @__PURE__ */ __name((env) => !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET), "ACCOUNTS_ON");
var SESSION_COOKIE = "aeo_session";
var OAUTH_STATE_COOKIE = "aeo_oauth_state";
var SESSION_DAYS = 30;
var userKey = /* @__PURE__ */ __name((uid) => `user:${uid}`, "userKey");
var USERS_INDEX = "users:index";
var googleRedirectUri = /* @__PURE__ */ __name((url) => `${url.origin}/auth/google/callback`, "googleRedirectUri");
var sessionSecret = /* @__PURE__ */ __name((env) => env.SESSION_SECRET || env.GOOGLE_CLIENT_SECRET || "", "sessionSecret");
function b64urlEncode(str) {
  return btoa(str).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
__name(b64urlEncode, "b64urlEncode");
function b64urlDecode(str) {
  const pad = str.replace(/-/g, "+").replace(/_/g, "/");
  return atob(pad + "=".repeat((4 - pad.length % 4) % 4));
}
__name(b64urlDecode, "b64urlDecode");
async function hmacHex(secret, msg) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(msg));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
__name(hmacHex, "hmacHex");
function safeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
__name(safeEqual, "safeEqual");
async function signSession(env, uid) {
  const exp = Date.now() + SESSION_DAYS * 864e5;
  const body = `${b64urlEncode(uid)}.${exp}`;
  return `${body}.${await hmacHex(sessionSecret(env), body)}`;
}
__name(signSession, "signSession");
async function verifySession(env, value) {
  const parts = String(value || "").split(".");
  if (parts.length !== 3) return null;
  const [uidPart, expPart, sig] = parts;
  const expected = await hmacHex(sessionSecret(env), `${uidPart}.${expPart}`);
  if (!safeEqual(sig, expected)) return null;
  if (Date.now() > Number(expPart)) return null;
  try {
    return b64urlDecode(uidPart);
  } catch {
    return null;
  }
}
__name(verifySession, "verifySession");
function readCookie(request, name) {
  const raw = request.headers.get("Cookie") || "";
  for (const part of raw.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return decodeURIComponent(v.join("="));
  }
  return null;
}
__name(readCookie, "readCookie");
function setCookie(name, value, maxAgeSeconds) {
  return `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAgeSeconds}`;
}
__name(setCookie, "setCookie");
async function cookieUser(request, env, kv) {
  if (!ACCOUNTS_ON(env)) return { id: "owner", name: "Owner", admin: true, accountsOff: true };
  const raw = readCookie(request, SESSION_COOKIE);
  if (!raw) return null;
  const uid = await verifySession(env, raw);
  if (!uid) return null;
  return await kv.get(userKey(uid), { type: "json" }) || null;
}
__name(cookieUser, "cookieUser");
async function currentUser(request, env, kv) {
  if (!ACCOUNTS_ON(env)) return { id: "owner", name: "Owner", admin: true, accountsOff: true };
  const mobileUser = await resolveMobileBearerUser(request, kv);
  if (mobileUser) return mobileUser;
  return cookieUser(request, env, kv);
}
__name(currentUser, "currentUser");
async function upsertUser(kv, profile) {
  const existing = await kv.get(userKey(profile.id), { type: "json" });
  if (existing) {
    const updated = { ...existing, email: profile.email, name: profile.name, picture: profile.picture };
    await kv.put(userKey(profile.id), JSON.stringify(updated));
    return updated;
  }
  const idx = await kv.get(USERS_INDEX, { type: "json" }) || [];
  const rec = {
    id: profile.id,
    email: profile.email,
    name: profile.name,
    picture: profile.picture,
    admin: idx.length === 0,
    createdAt: Date.now()
  };
  await kv.put(userKey(rec.id), JSON.stringify(rec));
  idx.push({ id: rec.id, email: rec.email, name: rec.name, admin: rec.admin, createdAt: rec.createdAt });
  await kv.put(USERS_INDEX, JSON.stringify(idx));
  return rec;
}
__name(upsertUser, "upsertUser");
var scoped = /* @__PURE__ */ __name((base, me) => me && me.admin ? base : `${base}:u:${me.id}`, "scoped");
var YAHOO_AUTH_KEY = "yahooAuth:default";
var YAHOO_STATE_COOKIE = "aeo_yahoo_oauth_state";
var yahooRedirectUri = /* @__PURE__ */ __name((url) => `${url.origin}/auth/yahoo/callback`, "yahooRedirectUri");
async function yahooTokenRequest(env, params) {
  const basic = btoa(`${env.YAHOO_CLIENT_ID}:${env.YAHOO_CLIENT_SECRET}`);
  const r = await fetch("https://api.login.yahoo.com/oauth2/get_token", {
    method: "POST",
    headers: { Authorization: `Basic ${basic}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(params).toString()
  });
  if (!r.ok) throw new Error("Yahoo token endpoint returned " + r.status + ": " + (await r.text()).slice(0, 300));
  return r.json();
}
__name(yahooTokenRequest, "yahooTokenRequest");
async function getYahooAccessToken(env, kv, url) {
  const auth = await kv.get(YAHOO_AUTH_KEY, { type: "json" });
  if (!auth) return null;
  if (env.YAHOO_CLIENT_ID && auth.client_id !== env.YAHOO_CLIENT_ID) {
    await kv.delete(YAHOO_AUTH_KEY);
    return null;
  }
  if (Date.now() < auth.expires_at - 6e4) return auth.access_token;
  const tok = await yahooTokenRequest(env, {
    grant_type: "refresh_token",
    redirect_uri: yahooRedirectUri(url),
    refresh_token: auth.refresh_token
  });
  const updated = {
    access_token: tok.access_token,
    refresh_token: tok.refresh_token || auth.refresh_token,
    expires_at: Date.now() + tok.expires_in * 1e3,
    connected_at: auth.connected_at || null,
    client_id: env.YAHOO_CLIENT_ID || auth.client_id || null
  };
  await kv.put(YAHOO_AUTH_KEY, JSON.stringify(updated));
  return updated.access_token;
}
__name(getYahooAccessToken, "getYahooAccessToken");
function csvMatrix(text) {
  const rows = [];
  let row = [], field = "", quoted = false;
  const src = String(text || "").replace(/\r\n?/g, "\n");
  for (let i = 0; i <= src.length; i++) {
    const ch = i < src.length ? src[i] : "\n";
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(field.trim());
      field = "";
    } else if (ch === "\n") {
      row.push(field.trim());
      field = "";
      if (row.some((v) => v !== "")) rows.push(row);
      row = [];
    } else field += ch;
  }
  return rows;
}
__name(csvMatrix, "csvMatrix");
function parseCsvObjects(text) {
  const rows = csvMatrix(text);
  if (rows.length < 2) return [];
  const header = rows[0].map((h) => String(h).toLowerCase().trim().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, ""));
  return rows.slice(1).map((r) => Object.fromEntries(header.map((h, i) => [h, r[i] == null ? "" : r[i]]))).filter((r) => r.name || r.player);
}
__name(parseCsvObjects, "parseCsvObjects");
var KeeperRules = globalThis.KeeperRules;
var n = /* @__PURE__ */ __name((v, fallback = 0) => Number.isFinite(Number(v)) ? Number(v) : fallback, "n");
var clamp = /* @__PURE__ */ __name((v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v)), "clamp");
function ratio(v, fallback = 0) {
  const x = n(v, fallback);
  return clamp(x > 1 ? x / 100 : x);
}
__name(ratio, "ratio");
function numberList(value) {
  if (Array.isArray(value)) return value.map((x) => n(x, NaN)).filter(Number.isFinite).map((x) => Math.max(0, x));
  return String(value == null ? "" : value).split(/[|;/ ]+/).map((x) => n(x, NaN)).filter(Number.isFinite).map((x) => Math.max(0, x));
}
__name(numberList, "numberList");
function median(values = []) {
  const rows = values.filter(Number.isFinite).slice().sort((a, b) => a - b);
  if (!rows.length) return null;
  const middle = Math.floor(rows.length / 2);
  return rows.length % 2 ? rows[middle] : (rows[middle - 1] + rows[middle]) / 2;
}
__name(median, "median");
function normalizeCalibrationRow(raw = {}, source = "custom") {
  const losingBids = numberList(raw.losing_bids ?? raw.losingBids ?? raw.lower_offers ?? raw.lowerOffers);
  const winningBid = Math.max(0, n(raw.winning_bid ?? raw.winningBid, 0));
  const player = String(raw.player || raw.name || "").trim();
  return {
    id: String(raw.id || `${raw.date || "unknown"}|${raw.team_count || raw.teamCount || "?"}|${player}`).slice(0, 180),
    date: String(raw.date || "").slice(0, 10),
    season: Math.max(0, n(raw.season, String(raw.date || "").slice(0, 4) || 2026)),
    week: Math.max(0, n(raw.week, 0)) || null,
    teamCount: Math.max(2, n(raw.team_count ?? raw.teamCount, 18)),
    teamsAlive: Math.max(2, n(raw.teams_alive ?? raw.teamsAlive, raw.team_count ?? raw.teamCount ?? 18)),
    startingBudget: Math.max(1, n(raw.starting_budget ?? raw.startingBudget, 1e3)),
    player,
    pos: String(raw.pos || raw.position || "").toUpperCase(),
    tier: String(raw.tier || "").toLowerCase(),
    winningBid,
    losingBids,
    competitiveBid: losingBids.length ? Math.max(...losingBids) : winningBid,
    winningManager: String(raw.winning_manager ?? raw.winningManager ?? "").trim(),
    notes: String(raw.notes || "").trim(),
    completeStack: raw.complete_stack == null && raw.completeStack == null ? losingBids.length > 0 : ![false, "false", "0", 0].includes(raw.complete_stack ?? raw.completeStack),
    source
  };
}
__name(normalizeCalibrationRow, "normalizeCalibrationRow");
function calibrationRows(input = {}) {
  const custom = Array.isArray(input.bidHistory) ? input.bidHistory : parseCsvObjects(input.bidHistoryCsv || input.bid_history_csv || "");
  const seen = new Set();
  return [...FAAB_CALIBRATION_SEED.map((row) => normalizeCalibrationRow(row, "baseline")), ...custom.map((row) => normalizeCalibrationRow(row, "custom"))].filter((row) => {
    if (!row.player) return false;
    const key = `${row.date}|${row.teamCount}|${row.player.toLowerCase()}|${row.winningBid}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
__name(calibrationRows, "calibrationRows");
function historicalMarketFor(player, tier, initialTeams, startingBudget, rows) {
  // League size and teams alive are different signals. An 18-team guillotine
  // league does not become the separate 12-team market merely because six
  // teams have been eliminated. Mixing those histories produced repeated
  // position-wide prices that ignored the actual player tier.
  const sameLeague = rows.filter((row) => Math.abs(row.teamCount - initialTeams) <= 1);
  const exact = sameLeague.filter((row) => row.player.toLowerCase() === player.name.toLowerCase());
  const tierPos = sameLeague.filter((row) => row.pos === player.pos && row.tier === tier);
  // A broad position-only median is too coarse for guillotine bidding: an RB1
  // and a replacement-level RB are not useful comparables. Fall back to the
  // player model when no same-player or same-tier sample exists.
  const matches = exact.length ? exact : tierPos;
  if (!matches.length) return { sampleSize: 0, match: "fallback", competitiveBid: null, winningBid: null, outlierRate: null };
  const normalize = (row, value) => value / row.startingBudget * startingBudget;
  const competitive = matches.map((row) => normalize(row, row.competitiveBid));
  const winning = matches.map((row) => normalize(row, row.winningBid));
  const outliers = matches.filter((row) => row.competitiveBid >= 0 && row.winningBid >= row.competitiveBid + Math.max(20, row.competitiveBid * 0.5)).length;
  return {
    sampleSize: matches.length,
    match: exact.length ? "same player" : "same position and tier",
    competitiveBid: Math.round(median(competitive)),
    winningBid: Math.round(median(winning)),
    outlierRate: Number((outliers / matches.length).toFixed(2))
  };
}
__name(historicalMarketFor, "historicalMarketFor");
function managerOverrides(input = {}) {
  const rows = Array.isArray(input.playerOverrides) ? input.playerOverrides : parseCsvObjects(input.playerOverridesCsv || input.player_overrides_csv || "");
  return new Map(rows.map((row) => [String(row.name || row.player || "").trim().toLowerCase(), row]).filter(([name]) => name).map(([name, row]) => [name, {
      targetBid: row.suggested_bid === "" || row.suggested_bid == null ? null : Math.max(0, n(row.suggested_bid, 0)),
      maxBid: row.max_bid === "" || row.max_bid == null ? null : Math.max(0, n(row.max_bid, 0)),
      primaryDrop: String(row.drop_first || row.primary_drop || "").trim(),
      secondaryDrop: String(row.drop_second || row.secondary_drop || "").trim(),
      secondaryMultiplier: clamp(n(row.secondary_multiplier, 0.5), 0, 1),
      decision: String(row.decision || "").trim().toLowerCase(),
      notes: String(row.notes || "").trim()
    }]));
}
__name(managerOverrides, "managerOverrides");
function playerPoolMap(profile) {
  const map = new Map();
  parseCsvObjects(profile && profile.playersCsv || "").forEach((p) => {
    const name = String(p.name || p.player || "").trim();
    if (!name) return;
    map.set(name.toLowerCase(), {
      name,
      pos: String(p.pos || p.position || "").toUpperCase(),
      team: String(p.team || "").toUpperCase(),
      rosRank: n(p.ros_rank || p.ecr || p.adp, 999),
      seasonProjection: n(p.proj || p.projection, 0),
      weekProjection: n(p.week_proj || p.week_projection, 0)
    });
  });
  return map;
}
__name(playerPoolMap, "playerPoolMap");
function inferredRosRankFromOwnership(pos, rosterPct) {
  if (rosterPct == null || rosterPct < 20) return null;
  const positionOffset = pos === "QB" || pos === "TE" ? 8 : 16;
  const positionSlope = pos === "QB" || pos === "TE" ? 0.9 : 1.55;
  return Math.max(1, Math.round(positionOffset + (99 - rosterPct) * positionSlope));
}
__name(inferredRosRankFromOwnership, "inferredRosRankFromOwnership");
function inferredWeekProjection(pos, rank) {
  if (!Number.isFinite(rank) || rank >= 999) return 0;
  const curves = {
    QB: [23, 0.35, 8],
    RB: [18, 0.27, 2],
    WR: [16, 0.21, 2],
    TE: [14, 0.28, 2],
    K: [9, 0.08, 4],
    DST: [9, 0.08, 4]
  };
  const [ceiling, slope, floor] = curves[pos] || curves.WR;
  return Number(Math.max(floor, ceiling - (rank - 1) * slope).toFixed(2));
}
__name(inferredWeekProjection, "inferredWeekProjection");
function normalizeDropClass(value, pos = "") {
  const raw = String(value || "").trim().toLowerCase().replace(/[ -]+/g, "_");
  if (["dead", "drop", "drop_now", "outright"].includes(raw)) return "dead";
  if (["replaceable", "replace_soon", "churn", "streamer"].includes(raw)) return "replaceable";
  if (["conditional", "upgrade_only"].includes(raw)) return "conditional";
  if (["protected", "strong_hold", "hold"].includes(raw)) return "protected";
  if (!raw && (pos === "K" || pos === "DST")) return "replaceable";
  return "unknown";
}
__name(normalizeDropClass, "normalizeDropClass");
function normalizeFaabPlayer(raw, pool, currentWeek) {
  const named = String(raw.name || raw.player || "").trim();
  const base = pool.get(named.toLowerCase()) || {};
  const pos = String(raw.pos || raw.position || base.pos || "").toUpperCase();
  const rosterPctRaw = raw.roster_pct ?? raw.roster_percent ?? raw.percent_owned ?? raw.ownership_pct;
  const rosterPct = rosterPctRaw === "" || rosterPctRaw == null ? null : clamp(n(rosterPctRaw, 0), 0, 100);
  const explicitRank = raw.ros_rank ?? raw.rank ?? raw.ecr;
  const hasExplicitRank = explicitRank !== "" && explicitRank != null;
  const hasPoolRank = base.rosRank < 999;
  const ownershipRank = inferredRosRankFromOwnership(pos, rosterPct);
  const rank = hasExplicitRank ? n(explicitRank, 999) : hasPoolRank ? base.rosRank : ownershipRank || 999;
  const seasonProjection = n(raw.season_projection || raw.proj, base.seasonProjection || 0);
  const explicitWeek = raw.week_proj ?? raw.week_projection;
  const hasExplicitWeek = explicitWeek !== "" && explicitWeek != null;
  const pooledWeek = base.weekProjection || (seasonProjection ? seasonProjection / 17 : 0);
  const weekProjection = hasExplicitWeek ? n(explicitWeek, 0) : pooledWeek || inferredWeekProjection(pos, rank);
  const status = String(raw.status || "").toUpperCase();
  const rosterSlot = String(raw.roster_slot || raw.selected_position || "").toUpperCase();
  const byeWeek = n(raw.bye_week || raw.bye, 0);
  const availability = playerAvailability(status);
  const unavailable = availability === "out" || byeWeek === currentWeek;
  const injuryRisk = raw.injury === "" || raw.injury == null ? availability === "questionable" ? 0.45 : unavailable ? 1 : 0.08 : ratio(raw.injury);
  const trendRaw = raw.roster_trend ?? raw.trend ?? raw.adds ?? raw.add_count ?? raw.percent_change ?? raw.roster_pct_delta;
  const rosterTrend = trendRaw === "" || trendRaw == null ? null : n(trendRaw, 0);
  const trendMetric = String(raw.trend_metric || (raw.adds !== "" && raw.adds != null ? "adds" : raw.add_count !== "" && raw.add_count != null ? "adds" : raw.percent_change !== "" && raw.percent_change != null ? "roster_pct_delta" : raw.roster_pct_delta !== "" && raw.roster_pct_delta != null ? "roster_pct_delta" : "")).trim().toLowerCase();
  const trendWindowHours = Math.max(0, n(raw.trend_window_hours || raw.lookback_hours, 0)) || null;
  const trendSource = String(raw.trend_source || raw.market_source || "").trim().toLowerCase();
  const metadataUpdatedAt = String(raw.metadata_updated_at || raw.market_updated_at || "").trim();
  let derivedEndgame = rank <= 5 ? 0.95 : rank <= 12 ? 0.75 : rank <= 30 ? 0.5 : rank <= 60 ? 0.25 : 0.08;
  if (pos === "QB" || pos === "TE") derivedEndgame *= 0.75;
  return {
    name: named || base.name || "Unknown",
    pos,
    team: String(raw.team || base.team || "").toUpperCase(),
    rosRank: rank,
    weekProjection,
    rosRankSource: hasExplicitRank ? "supplied" : hasPoolRank ? "player pool" : ownershipRank ? "ownership proxy" : "missing",
    weekProjectionSource: hasExplicitWeek ? "supplied" : pooledWeek ? "player pool" : weekProjection ? "ownership proxy" : "missing",
    endgame: raw.endgame === "" || raw.endgame == null ? derivedEndgame : ratio(raw.endgame),
    role: raw.role === "" || raw.role == null ? 0.75 : ratio(raw.role),
    schedule: clamp(n(raw.schedule || raw.schedule_grade, 3), 1, 5),
    injuryRisk,
    teammateOpportunity: raw.teammate === "" || raw.teammate == null ? ratio(raw.teammate_opportunity, 0) : ratio(raw.teammate),
    rosterPct,
    rosterTrend,
    trendMetric,
    trendWindowHours,
    trendSource,
    metadataUpdatedAt,
    byeWeek,
    status,
    rosterSlot,
    unavailable,
    dropClass: normalizeDropClass(raw.drop_class || raw.drop_disposition, pos),
    dropNotes: String(raw.drop_notes || "").trim(),
    notes: String(raw.notes || "").trim()
  };
}
__name(normalizeFaabPlayer, "normalizeFaabPlayer");
function starterLineup(roster, profile) {
  const used = new Set(), starters = [];
  const pick = /* @__PURE__ */ __name((eligible) => {
    const p = roster.filter((x) => !used.has(x) && eligible.includes(x.pos)).sort((a, b) => b.adjustedWeek - a.adjustedWeek)[0];
    if (p) {
      used.add(p);
      starters.push(p);
    }
  }, "pick");
  const slots = profile && profile.starters || { QB: 1, RB: 2, WR: 2, TE: 1, FLEX: 2 };
  ["QB", "RB", "WR", "TE", "K", "DST"].forEach((pos) => {
    for (let i = 0; i < n(slots[pos], 0); i++) pick([pos]);
  });
  const flexEligible = profile && profile.flexEligible || ["RB", "WR", "TE"];
  for (let i = 0; i < n(slots.FLEX || slots.flex, 0); i++) pick(flexEligible);
  for (let i = 0; i < n(slots.SUPERFLEX || slots.superflex, 0); i++) pick(["QB", "RB", "WR", "TE"]);
  return { starters, total: starters.reduce((sum, p) => sum + p.adjustedWeek, 0) };
}
__name(starterLineup, "starterLineup");
function marketShareFor(player, tier, teamsAlive) {
  const is12 = teamsAlive <= 13;
  const table18 = {
    elite: { QB: 0.055, RB: 0.351, WR: 0.351, TE: 0.065 },
    core: { QB: 0.03, RB: 0.201, WR: 0.201, TE: 0.03 },
    starter: { QB: 0.02, RB: 0.076, WR: 0.057, TE: 0.021 },
    depth: { QB: 0.005, RB: 0.012, WR: 0.01, TE: 0.005 }
  };
  const table12 = {
    elite: { QB: 0.04, RB: 0.2, WR: 0.18, TE: 0.057 },
    core: { QB: 0.025, RB: 0.1, WR: 0.075, TE: 0.025 },
    starter: { QB: 0.012, RB: 0.047, WR: 0.051, TE: 0.013 },
    depth: { QB: 0.003, RB: 0.007, WR: 0.005, TE: 0.003 }
  };
  const lo = table12[tier][player.pos] || table12[tier].WR;
  const hi = table18[tier][player.pos] || table18[tier].WR;
  const t = clamp((teamsAlive - 12) / 6);
  return is12 ? lo : lo + (hi - lo) * t;
}
__name(marketShareFor, "marketShareFor");
function marketQualityFactor(player, tier) {
  if (tier === "elite") {
    if (player.rosRank <= 3 || player.endgame >= 0.95) return 1.12;
    if (player.rosRank <= 6 || player.endgame >= 0.85) return 1.06;
  }
  if (tier === "core" && (player.rosRank <= 10 || player.endgame >= 0.75)) return 1.04;
  if (tier === "core" && player.rosRank > 12 && player.endgame < 0.65) return 0.7;
  if (tier === "starter" && player.rosRank > 35) return 0.9;
  return 1;
}
__name(marketQualityFactor, "marketQualityFactor");
function tierFor(player, upgrade) {
  if ((player.pos === "RB" || player.pos === "WR") && (player.endgame >= 0.85 || player.rosRank <= 5)) return "elite";
  if ((player.pos === "RB" || player.pos === "WR") && (player.endgame >= 0.65 || player.rosRank <= 20)) return "core";
  // Market tier is a property of the player, not this particular roster. A
  // replacement-level player can improve an incomplete lineup without
  // suddenly acquiring a starter-tier league-wide clearing price.
  if (player.rosRank <= 50 || player.endgame >= 0.4 || player.role >= 0.8 && player.rosRank < 60) return "starter";
  return "depth";
}
__name(tierFor, "tierFor");
function maxShareFor(player, tier, teamsAlive) {
  const t = clamp((teamsAlive - 12) / 6);
  const lo = { elite: 0.24, core: 0.14, starter: player.pos === "RB" ? 0.07 : player.pos === "WR" ? 0.06 : 0.025, depth: 0.015 }[tier];
  const hi = { elite: 0.36, core: 0.22, starter: player.pos === "RB" ? 0.1 : player.pos === "WR" ? 0.08 : player.pos === "TE" ? 0.04 : 0.05, depth: 0.02 }[tier];
  return lo + (hi - lo) * t;
}
__name(maxShareFor, "maxShareFor");
function suggestedWaiverDrop(roster, baseLineup, candidate, holds = new Set()) {
  const starters = new Set((baseLineup.starters || []).map((p) => p.name));
  const classOrder = { dead: 0, replaceable: 1, conditional: 2 };
  const eligible = roster.filter((p) => {
    if (!(p.dropClass in classOrder) || holds.has(p.name)) return false;
    if (p.dropClass === "conditional") {
      if (!(candidate.rosRank < 999 && p.rosRank < 999 && candidate.rosRank < p.rosRank)) return false;
    }
    return true;
  });
  eligible.sort((a, b) =>
    classOrder[a.dropClass] - classOrder[b.dropClass] ||
    Number(starters.has(a.name)) - Number(starters.has(b.name)) ||
    b.rosRank - a.rosRank ||
    a.adjustedWeek - b.adjustedWeek
  );
  return eligible[0] || null;
}
__name(suggestedWaiverDrop, "suggestedWaiverDrop");
function analyzeFaab(input, profile = {}) {
  if (profile.sport === 'nhl' || profile.sport === 'nba') return analyzeScheduleWaivers(input, profile, parseCsvObjects);
  const currentWeek = Math.max(1, n(input.week, 1));
  const startingBudget = Math.max(1, n(input.startingBudget || input.starting_budget, 1e3));
  const remainingBudget = clamp(n(input.remainingBudget || input.remaining_budget, startingBudget), 0, startingBudget);
  const teamsAlive = Math.max(2, n(input.teamsAlive || input.teams_alive, profile.teams || 18));
  const initialTeams = Math.max(teamsAlive, n(input.initialTeams || input.initial_teams, profile.teams || teamsAlive));
  const openRosterSpots = Math.max(0, n(input.openRosterSpots ?? input.open_roster_spots, 0));
  const aggression = clamp(n(input.aggression, 0.8), 0.4, 1.1);
  const historyRows = calibrationRows(input);
  const overrides = managerOverrides(input);
  const budgetRows = Array.isArray(input.competitorBudgets) ? input.competitorBudgets : input.budgets && Array.isArray(input.budgets.teams) ? input.budgets.teams : [];
  const competitorBalances = budgetRows.filter((row) => !row.mine).map((row) => n(row.faabBalance ?? row.balance, NaN)).filter(Number.isFinite);
  const competitorMedian = median(competitorBalances);
  const competitorMax = competitorBalances.length ? Math.max(...competitorBalances) : null;
  const expectedBudgetShare = clamp(1 - (currentWeek - 1) * 0.055, 0.35, 1);
  const budgetPressure = competitorMedian == null ? 1 : clamp(competitorMedian / startingBudget / expectedBudgetShare, 0.65, 1.12);
  const pool = playerPoolMap(profile);
  const rosterRaw = Array.isArray(input.roster) ? input.roster : parseCsvObjects(input.rosterCsv || input.roster_csv || "");
  const availableRaw = Array.isArray(input.available) ? input.available : parseCsvObjects(input.availableCsv || input.available_csv || "");
  const roster = rosterRaw.map((p) => normalizeFaabPlayer(p, pool, currentWeek)).map((p) => ({ ...p, adjustedWeek: p.unavailable ? 0 : p.weekProjection * (1 - p.injuryRisk * 0.28) }));
  const baseLineup = starterLineup(roster, profile);
  const recommendations = availableRaw.map((raw) => {
    const p = normalizeFaabPlayer(raw, pool, currentWeek);
    const adjustedWeek = p.unavailable ? 0 : p.weekProjection * (1 - p.injuryRisk * 0.32);
    const withPlayer = starterLineup([...roster, { ...p, adjustedWeek }], profile);
    const upgrade = Math.max(0, withPlayer.total - baseLineup.total);
    const displaced = baseLineup.starters.find((x) => !withPlayer.starters.some((y) => y.name === x.name));
    const holds = new Set(input.keeperHolds || []);
    (input.holdReleases?.[p.name] || []).forEach((name) => holds.delete(name));
    const modelDrop = suggestedWaiverDrop(roster, baseLineup, p, holds);
    const manager = overrides.get(p.name.toLowerCase()) || {};
    const suggestedDropName = manager.primaryDrop || (modelDrop ? modelDrop.name : null);
    const suggestedDropClass = manager.primaryDrop ? "manager priority" : modelDrop ? modelDrop.dropClass : null;
    const heldDrop = !suggestedDropName && !openRosterSpots ? suggestedWaiverDrop(roster, baseLineup, p)?.name : null;
    const need = clamp(upgrade / 6 + (displaced ? 0.12 : 0));
    const immediate = clamp(adjustedWeek / 18);
    const tier = tierFor(p, upgrade);
    const scarcity = clamp((teamsAlive - 10) / 10) * ({ RB: 1, WR: 0.88, TE: 0.55, QB: 0.35 }[p.pos] || 0.5);
    const phaseFactor = 0.78 + 0.22 * teamsAlive / initialTeams;
    const weeksToBye = p.byeWeek ? p.byeWeek - currentWeek : null;
    const marketByeFactor = weeksToBye === 0 ? 0.45 : weeksToBye === 1 ? 0.96 : 1;
    const managerByeFactor = weeksToBye === 0 ? 0.2 : weeksToBye === 1 ? 0.85 : weeksToBye === 2 ? 0.94 : 1;
    // Initial league size describes the bidding culture and scarcity. Teams
    // alive affects phase and available budgets, but must not import a
    // different league's calibration table.
    const marketShare = marketShareFor(p, tier, initialTeams) * marketQualityFactor(p, tier) * phaseFactor * (0.82 + 0.18 * p.role) * (1 + (p.schedule - 3) * 0.025) * (1 - p.injuryRisk * 0.2) * marketByeFactor;
    const baseMarketBid = Math.max(0, Math.round(startingBudget * marketShare));
    const historicalMarket = historicalMarketFor(p, tier, initialTeams, startingBudget, historyRows);
    const historicalExpected = historicalMarket.sampleSize ? historicalMarket.competitiveBid + 0.35 * Math.max(0, historicalMarket.winningBid - historicalMarket.competitiveBid) : baseMarketBid;
    const samePlayerHistory = historicalMarket.match === "same player";
    const historyWeight = samePlayerHistory ? Math.min(0.85, 0.65 + historicalMarket.sampleSize * 0.05) : Math.min(0.4, 0.1 + historicalMarket.sampleSize * 0.08);
    const competitiveBase = baseMarketBid * 0.95;
    let competitiveMarketBid = samePlayerHistory ? Math.round(historicalMarket.competitiveBid * budgetPressure) : historicalMarket.sampleSize ? Math.round((competitiveBase * (1 - historyWeight) + historicalMarket.competitiveBid * historyWeight) * budgetPressure) : Math.round(competitiveBase * budgetPressure);
    let projectedWinningBid = Math.max(0, Math.round((samePlayerHistory ? historicalExpected : historicalMarket.sampleSize ? baseMarketBid * (1 - historyWeight) + historicalExpected * historyWeight : baseMarketBid) * budgetPressure));
    const outlierMultiplier = tier === "core" ? 1.7 : tier === "elite" ? 1.4 : 1.28;
    let outlierWinningBid = samePlayerHistory ? Math.max(projectedWinningBid, Math.round(historicalMarket.winningBid * budgetPressure)) : Math.max(Math.round(projectedWinningBid * outlierMultiplier), historicalMarket.sampleSize ? Math.round(historicalMarket.winningBid * budgetPressure) : 0);
    if (competitorMax != null) {
      const beatMax = Math.max(0, Math.min(startingBudget, competitorMax + 1));
      projectedWinningBid = Math.min(projectedWinningBid, beatMax);
      competitiveMarketBid = Math.min(competitiveMarketBid, beatMax);
      outlierWinningBid = Math.min(outlierWinningBid, beatMax);
    }
    let utilityMultiplier = 0.2 + 0.6 * need + 0.25 * p.endgame + 0.12 * immediate + 0.06 * scarcity + 0.05 * p.teammateOpportunity;
    if (upgrade < 0.25) utilityMultiplier *= tier === "elite" ? 0.75 : tier === "core" ? 0.6 : tier === "starter" ? 0.35 : 0.2;
    if (upgrade < 0.25 && adjustedWeek < 3) utilityMultiplier *= 0.35;
    let rawFair = Math.min(maxShareFor(p, tier, initialTeams), marketShare * utilityMultiplier) * remainingBudget * aggression * managerByeFactor;
    if (upgrade < 0.25 && p.endgame < 0.4 && adjustedWeek < 3) rawFair = Math.min(rawFair, input.zeroBidAllowed ? 0 : 1);
    const samePositionCount = roster.filter((player) => player.pos === p.pos).length;
    const blockedByRosterDepth = upgrade < 0.25 && (p.pos === "TE" && samePositionCount >= 2 && p.rosRank > 12 || p.pos === "QB" && samePositionCount >= 1 && p.rosRank > 10);
    const lowPrioritySpeculation = upgrade < 0.25 && p.rosterPct != null && p.rosterPct < 40 && p.rosRank >= 35;
    if (blockedByRosterDepth || lowPrioritySpeculation) rawFair = 0;
    const fairBid = Math.max(0, Math.round(rawFair));
    const chaseThreshold = tier === "elite" ? 1.15 : tier === "core" ? 1.2 : 1.6;
    const marketReachable = projectedWinningBid + 1 <= fairBid * chaseThreshold;
    let recommendedBid = Math.min(remainingBudget, Math.max(0, Math.round(marketReachable ? Math.max(fairBid, projectedWinningBid + 1) : fairBid)));
    let stretchBid = Math.min(remainingBudget, Math.max(recommendedBid, Math.round(marketReachable ? Math.max(fairBid * 1.2, projectedWinningBid + (tier === "starter" ? 3 : 1)) : fairBid * 1.15)));
    if (!marketReachable && tier === "core" && upgrade >= 0.25) {
      stretchBid = Math.min(remainingBudget, Math.max(stretchBid, Math.round(fairBid * 1.35)));
    }
    if (!marketReachable && tier === "starter" && upgrade >= 0.25) {
      stretchBid = Math.min(remainingBudget, Math.max(stretchBid, Math.round(projectedWinningBid * 0.45)));
    }
    if (!blockedByRosterDepth && !lowPrioritySpeculation && tier === "starter" && upgrade < 0.25 && adjustedWeek >= 5) {
      stretchBid = Math.min(remainingBudget, Math.max(stretchBid, Math.round(projectedWinningBid * 0.2)));
    }
    if (manager.targetBid != null) {
      recommendedBid = Math.min(remainingBudget, manager.targetBid);
      stretchBid = Math.max(stretchBid, recommendedBid);
    }
    if (manager.maxBid != null) {
      stretchBid = Math.min(manager.maxBid, remainingBudget);
      recommendedBid = Math.min(recommendedBid, stretchBid);
    }
    const managerPass = ["pass", "exclude", "no_bid", "no bid"].includes(manager.decision);
    if (managerPass) recommendedBid = stretchBid = 0;
    const viableFreeClaim = p.pos === "RB" || p.pos === "WR" ? p.rosRank <= 60 : p.pos === "TE" || p.pos === "QB" ? p.rosRank <= 15 : false;
    const claimAction = managerPass ? "pass" : recommendedBid > 0 ? "bid" : input.zeroBidAllowed && openRosterSpots > 0 && viableFreeClaim ? "zero_claim" : "pass";
    const backupBid = manager.secondaryDrop ? Math.min(stretchBid, Math.round(recommendedBid * manager.secondaryMultiplier)) : null;
    const reasons = [];
    if (p.endgame >= 0.8) reasons.push("endgame-caliber profile");
    else if (p.endgame >= 0.55) reasons.push("possible long-term starter");
    if (upgrade >= 2) reasons.push(`adds ${upgrade.toFixed(1)} projected lineup points this week`);
    else if (upgrade > 0) reasons.push(`small ${upgrade.toFixed(1)}-point immediate upgrade`);
    else reasons.push("does not currently improve the optimal starting lineup");
    if (p.byeWeek === currentWeek) reasons.push("on bye this week");
    else if (p.byeWeek === currentWeek + 1) reasons.push(`Week ${p.byeWeek} bye is a guaranteed next-week zero and lowers this roster's bid ceiling`);
    else if (p.byeWeek === currentWeek + 2) reasons.push(`Week ${p.byeWeek} bye slightly lowers near-term roster value`);
    if (p.injuryRisk >= 0.45) reasons.push("material injury/availability risk");
    if (p.schedule >= 4) reasons.push("favorable upcoming schedule input");
    if (p.teammateOpportunity >= 0.4) reasons.push("teammate news raises opportunity");
    if (p.rosterPct != null) reasons.push(`${p.rosterPct.toFixed(1)}% rostered`);
    if (p.rosterTrend != null) reasons.push(p.trendMetric === "adds" ? `${Math.round(p.rosterTrend)} recent adds` : p.trendMetric === "roster_pct_delta" ? `${p.rosterTrend >= 0 ? "+" : ""}${p.rosterTrend.toFixed(1)} ownership-point trend` : `market trend ${p.rosterTrend}`);
    if (suggestedDropName) reasons.push(`drop candidate: ${suggestedDropName} (${suggestedDropClass})`);
    if (heldDrop) reasons.push("no drop suggested: everyone droppable is worth holding");
    else reasons.push("drop path is unresolved; do not infer a cut from lineup displacement");
    if (manager.secondaryDrop) reasons.push(`backup claim: $${backupBid} dropping ${manager.secondaryDrop}`);
    if (historicalMarket.sampleSize) reasons.push(`${historicalMarket.match} history: $${historicalMarket.competitiveBid} competitive / $${historicalMarket.winningBid} winner (${historicalMarket.sampleSize} observation${historicalMarket.sampleSize === 1 ? "" : "s"})`);
    if (manager.maxBid != null) reasons.push(`manager ceiling applied at $${manager.maxBid}`);
    if (manager.targetBid != null) reasons.push(`manager target applied at $${manager.targetBid}`);
    if (managerPass) reasons.push("manager marked this player as a pass");
    else if (claimAction === "zero_claim") reasons.push(`worth a $0 speculative claim with ${openRosterSpots} open roster spot${openRosterSpots === 1 ? "" : "s"}`);
    else if (claimAction === "pass" && recommendedBid === 0) reasons.push("leave unclaimed; not worth using a roster spot even at $0");
    if (!marketReachable) reasons.push("projected market exceeds this roster's disciplined price");
    return {
      ...p,
      tier,
      replacement: displaced ? displaced.name : null,
      replacementProjection: displaced ? Number(displaced.adjustedWeek.toFixed(1)) : null,
      lineupDisplaced: displaced ? displaced.name : null,
      suggestedDrop: suggestedDropName,
      suggestedDropClass,
      heldDrop,
      backupDrop: manager.secondaryDrop || null,
      backupBid,
      adjustedWeekProjection: Number(adjustedWeek.toFixed(1)),
      lineupUpgrade: Number(upgrade.toFixed(1)),
      projectedWinningBid,
      competitiveMarketBid,
      outlierWinningBid,
      historicalMarket,
      fairBid,
      recommendedBid,
      stretchBid,
      marketReachable,
      claimAction,
      reasons,
      managerNotes: manager.notes || "",
      // A bid or verdict the manager set by hand is left as it is.
      bidFixed: Boolean(manager.targetBid != null || manager.maxBid != null || manager.decision),
      managerOverrideApplied: Boolean(manager.targetBid != null || manager.maxBid != null || manager.primaryDrop || manager.secondaryDrop || manager.decision || manager.notes),
      confidence: p.weekProjection && p.rosRank < 999 && p.weekProjectionSource !== "ownership proxy" ? "medium" : "low"
    };
  }).sort((a, b) => b.recommendedBid - a.recommendedBid || ({ bid: 2, zero_claim: 1, pass: 0 }[b.claimAction] - { bid: 2, zero_claim: 1, pass: 0 }[a.claimAction]) || b.lineupUpgrade - a.lineupUpgrade || a.rosRank - b.rosRank);

  // Market-attention is a discovery/triage layer, not player value. Trend counts
  // are normalized only against candidates with the same source + metric so we
  // never pretend "Sleeper adds" and "Yahoo ownership delta" share a scale.
  const trendGroups = new Map();
  recommendations.forEach((p) => {
    if (p.rosterTrend == null) return;
    const key = `${p.trendSource || "unknown"}|${p.trendMetric || "unknown"}`;
    if (!trendGroups.has(key)) trendGroups.set(key, []);
    trendGroups.get(key).push(p);
  });
  trendGroups.forEach((rows) => {
    const sorted = rows.slice().sort((a, b) => a.rosterTrend - b.rosterTrend);
    sorted.forEach((p, i) => {
      p.trendPercentile = sorted.length <= 1 ? 100 : Number((100 * i / (sorted.length - 1)).toFixed(1));
    });
  });
  recommendations.forEach((p) => {
    const parts = [];
    if (p.rosterPct != null) parts.push(clamp(p.rosterPct, 0, 100));
    if (p.trendPercentile != null) parts.push(p.trendPercentile);
    p.discoveryScore = parts.length ? Number((parts.reduce((a, b) => a + b, 0) / parts.length).toFixed(1)) : null;
  });
  recommendations.slice().sort((a, b) =>
    (b.discoveryScore ?? -1) - (a.discoveryScore ?? -1) ||
    (b.rosterPct ?? -1) - (a.rosterPct ?? -1) ||
    (b.rosterTrend ?? -Infinity) - (a.rosterTrend ?? -Infinity)
  ).forEach((p, i) => { p.discoveryRank = i + 1; });

  recommendations.forEach((p, i) => {
    p.claimOrder = i + 1;
    p.claimOrderRule = "bid_descending";
    p.bidOrderLocked = true;
  });
  return {
    id: `${Date.now().toString(36)}-${crypto.randomUUID().slice(0, 8)}`,
    createdAt: Date.now(),
    leagueId: profile.id || "",
    leagueName: profile.name || "League",
    week: currentWeek,
    teamsAlive,
    startingBudget,
    remainingBudget,
    openRosterSpots,
    competitorBudgetSummary: competitorBalances.length ? { count: competitorBalances.length, median: competitorMedian, max: competitorMax, pressure: Number(budgetPressure.toFixed(2)) } : null,
    managerNotes: String(input.managerNotes || input.manager_notes || "").trim(),
    claimOrderRule: "bid_descending",
    bidOrderLocked: true,
    calibrationVersion: FAAB_CALIBRATION_VERSION,
    assumptions: [
      "Market-discovery rank uses roster percentage plus source/metric-local trend percentile only to decide who deserves review; it is not a player-value score.",
      "For bid-based waivers, higher dollar bids execute before lower dollar bids; a lower bid cannot be manually promoted ahead of a higher bid.",
      "The market view separates the next-highest competitive bid from the actual winner so a single aggressive manager does not silently redefine every future recommendation.",
      `Projected winning bids use ${historyRows.length} preserved Off With Their Heads observations through Sep. 30, 2026, split by league size, position, tier, and same-player history when available.`,
      competitorBalances.length ? `Yahoo supplied ${competitorBalances.length} competitor FAAB balances; the market adjustment uses their median and caps the win estimate at one dollar above the largest balance.` : "Competitor remaining budgets were unavailable, so market prices use calibrated opening-budget shares with a season-phase adjustment.",
      "Schedule, injury, bye, role, and teammate-opportunity inputs are applied when supplied; missing fields use conservative defaults."
    ],
    recommendations
  };
}
__name(analyzeFaab, "analyzeFaab");
function flattenYahooMeta(value, out = {}) {
  if (Array.isArray(value)) value.forEach((v) => flattenYahooMeta(v, out));
  else if (value && typeof value === "object") Object.entries(value).forEach(([k, v]) => {
    if (v == null || typeof v !== "object") out[k] = v;
    // Its own `status` (true/false/null) must not replace the injury status.
    else if (k === "is_keeper") {
      const { status, ...rest } = v;
      flattenYahooMeta(rest, out);
    }
    else if (k === "name" && v.full) out.name = v.full;
    else if (k === "bye_weeks" && v.week) out.bye_week = v.week;
    else if (k === "selected_position") {
      const selected = flattenYahooMeta(v, {});
      if (selected.position) out.roster_slot = selected.position;
    }
    else if (k === 'eligible_positions') {
      const positions=[];
      const collect=x=>{if(Array.isArray(x))x.forEach(collect);else if(x&&typeof x==='object')Object.entries(x).forEach(([key,val])=>key==='position'&&typeof val==='string'?positions.push(val):collect(val));};
      collect(v);out.eligible_positions=[...new Set(positions)].filter(pos=>!['BN','IR','IR+','IL','IL+'].includes(pos));
      // null when Yahoo sent no positions at all: unknown, not "not eligible".
      out.ir_eligible_positions=positions.length?[...new Set(positions)].filter(pos=>IR_SLOTS.includes(pos)):null;
    }
    else if (k === "percent_owned") {
      const pct = flattenYahooMeta(v, {});
      if (pct.value != null) out.percent_owned = pct.value;
      if (pct.delta != null) out.percent_owned_delta = pct.delta;
      if (pct.coverage_type != null) out.percent_owned_coverage = pct.coverage_type;
      if (pct.week != null) out.percent_owned_week = pct.week;
    } else flattenYahooMeta(v, out);
  });
  return out;
}
__name(flattenYahooMeta, "flattenYahooMeta");
function collectYahooEntities(value, entityName, found = []) {
  if (Array.isArray(value)) value.forEach((v) => collectYahooEntities(v, entityName, found));
  else if (value && typeof value === "object") Object.entries(value).forEach(([k, v]) => {
    if (k === entityName) found.push(flattenYahooMeta(v));
    collectYahooEntities(v, entityName, found);
  });
  return found;
}
__name(collectYahooEntities, "collectYahooEntities");
function collectYahooEntityNodes(value, entityName, found = []) {
  if (Array.isArray(value)) value.forEach((v) => collectYahooEntityNodes(v, entityName, found));
  else if (value && typeof value === "object") Object.entries(value).forEach(([k, v]) => {
    if (k === entityName) found.push(v);
    collectYahooEntityNodes(v, entityName, found);
  });
  return found;
}
__name(collectYahooEntityNodes, "collectYahooEntityNodes");
function extractYahooTeamStats(raw) {
  return collectYahooEntityNodes(raw, "team").map((node) => {
    const meta = flattenYahooMeta(node);
    // A real team node carries BOTH team_stats (raw season category totals, what
    // we want) and team_points (Yahoo's own precomputed 1..n roto rank per
    // category, plus a "total") side by side - confirmed against a real league's
    // response 2026-12-24. Both nest a "stat" key the same way, so collecting
    // "stat" from the whole node (rather than from team_stats specifically)
    // silently doubled every team's stats with team_points' rank values mixed in.
    // Within team_stats, each category is "stat": [...] (an array of {stat_id,
    // value} entries), so each match must be flattened one level before filtering.
    const stats = [];
    collectYahooEntityNodes(node, "team_stats").forEach((tsNode) => {
      collectYahooEntityNodes(tsNode, "stat").forEach((group) => {
        (Array.isArray(group) ? group : [group]).forEach((s) => {
          if (s && typeof s === "object" && s.stat_id != null) stats.push({ stat_id: String(s.stat_id), value: s.value });
        });
      });
    });
    return { team_key: meta.team_key || "", name: meta.name || "", mine: String(meta.is_owned_by_current_login || "") === "1", stats };
  });
}
__name(extractYahooTeamStats, "extractYahooTeamStats");
function yahooErrorDetails(error) {
  const message = String(error && error.message || error || "Yahoo source failed.");
  if (/Yahoo API 403/.test(message) && /not authorized to perform this action/i.test(message)) {
    return { ok: false, code: "YAHOO_FANTASY_ACCESS_DENIED", error: "Yahoo rejected Fantasy Sports access for this application (HTTP 403).", action: "Confirm the AEO Draft Lab Client ID is approved for Yahoo Fantasy Sports, then disconnect and reconnect Yahoo." };
  }
  if (/Yahoo account is not connected/i.test(message)) return { ok: false, code: "YAHOO_NOT_CONNECTED", error: message, action: "Connect Yahoo from the Leagues tab." };
  return { ok: false, code: "YAHOO_SYNC_FAILED", error: message };
}
__name(yahooErrorDetails, "yahooErrorDetails");
async function yahooJson(token, endpoint) {
  const r = await fetch(`https://fantasysports.yahooapis.com/fantasy/v2/${endpoint}${endpoint.includes("?") ? "&" : "?"}format=json`, { headers: { Authorization: `Bearer ${token}` } });
  const text = await r.text();
  if (!r.ok) throw new Error(`Yahoo API ${r.status}: ${text.slice(0, 240)}`);
  return JSON.parse(text);
}
__name(yahooJson, "yahooJson");
async function resolveYahooLeagueKey(token, profile) {
  if (profile.yahooLeagueKey) return profile.yahooLeagueKey;
  const game = ['nhl','nba','mlb'].includes(profile.sport) ? profile.sport : 'nfl';
  const raw = await yahooJson(token, `users;use_login=1/games;game_keys=${game}/leagues`);
  const leagues = collectYahooEntities(raw, "league");
  const id = String(profile.yahooLeagueId || "");
  const byId = leagues.find((l) => id && String(l.league_key || "").endsWith(`.l.${id}`));
  const byName = leagues.find((l) => String(l.name || "").toLowerCase() === String(profile.name || "").toLowerCase());
  const hit = byId || byName;
  if (!hit || !hit.league_key) throw new Error("Could not match this Draft Lab profile to a connected Yahoo league.");
  return hit.league_key;
}
__name(resolveYahooLeagueKey, "resolveYahooLeagueKey");
function yahooPlayerRows(raw, availabilityStatus = "", sport = 'nfl') {
  const seen = new Set();
  return collectYahooEntities(raw, "player").filter((p) => p.player_key && !seen.has(p.player_key) && seen.add(p.player_key)).map((p) => ({
    name: p.name || "Unknown",
    player_key: p.player_key || "",
    provider_player_id: p.player_key || "",
    pos: ['nhl','nba'].includes(sport)&&p.eligible_positions?.length ? p.eligible_positions.join('/') : String(p.display_position || p.position || "").replace(/\s*,\s*/g, "/"),
    team: p.editorial_team_abbr || "",
    status: p.status || availabilityStatus,
    availability_status: availabilityStatus || p.status || "",
    bye_week: p.bye_week || "",
    roster_pct: p.percent_owned == null ? "" : p.percent_owned,
    roster_trend: p.percent_owned_delta == null ? "" : p.percent_owned_delta,
    trend_metric: p.percent_owned_delta == null ? "" : "roster_pct_delta",
    trend_source: p.percent_owned == null ? "" : "yahoo",
    metadata_updated_at: p.percent_owned == null ? "" : new Date().toISOString(),
    roster_slot: p.roster_slot || "",
    notes: p.injury_note || "",
    // Unlike status, never falls back to the waiver flag (W/FA).
    injury_status: p.status || "",
    ir_eligible_positions: p.ir_eligible_positions || null
  }));
}
__name(yahooPlayerRows, "yahooPlayerRows");
function yahooRecentDrops(raw, available, now = Date.now()) {
  const availableByKey = new Map((available || []).map((p) => [p.provider_player_id || p.player_key, p]));
  const cutoffSeconds = Math.floor(now / 1e3) - 36 * 60 * 60;
  const drops = [];
  for (const transactionNode of collectYahooEntityNodes(raw, "transaction")) {
    const transaction = flattenYahooMeta(transactionNode);
    const timestamp = n(transaction.timestamp, 0);
    if (!timestamp || timestamp < cutoffSeconds) continue;
    for (const playerNode of collectYahooEntityNodes(transactionNode, "player")) {
      const player = flattenYahooMeta(playerNode);
      const transactionData = collectYahooEntityNodes(playerNode, "transaction_data").map((v) => flattenYahooMeta(v))[0] || {};
      const transactionType = String(transactionData.type || player.type || transaction.type || "").toLowerCase();
      if (transactionType !== "drop" && transactionType !== "add/drop" && String(transaction.type || "").toLowerCase() !== "commish") continue;
      const current = availableByKey.get(player.player_key);
      if (!current) continue;
      drops.push({ ...current, newly_dropped: true, dropped_at: timestamp * 1e3, source_team_key: transactionData.source_team_key || "" });
    }
  }
  if (!drops.length) return [];
  const groups = new Map();
  for (const drop of drops) {
    const groupKey = drop.source_team_key || "unknown";
    const group = groups.get(groupKey) || [];
    group.push(drop);
    groups.set(groupKey, group);
  }
  const candidates = [...groups.values()].map((group) => {
    const latest = Math.max(...group.map((p) => p.dropped_at));
    return { latest, batch: group.filter((p) => latest - p.dropped_at <= 2 * 60 * 60 * 1e3) };
  }).filter((group) => group.batch.length >= 3).sort((a, b) => b.latest - a.latest || b.batch.length - a.batch.length);
  if (!candidates.length) return [];
  const seen = new Set();
  return candidates[0].batch.filter((p) => !seen.has(p.provider_player_id) && seen.add(p.provider_player_id));
}
__name(yahooRecentDrops, "yahooRecentDrops");
async function yahooLeagueEligibility(token, leagueKey, limit = 500) {
  const rows = [], seen = new Set(), batch = 25;
  for (let start = 0; start < limit; start += batch) {
    const raw = await yahooJson(token, `league/${leagueKey}/players;start=${start};count=${batch}`);
    const got = yahooPlayerRows(raw).filter((p) => {
      const key = String(p.name || "").trim().toLowerCase();
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    rows.push(...got);
    if (got.length < batch) break;
  }
  return rows;
}
__name(yahooLeagueEligibility, "yahooLeagueEligibility");
async function yahooAvailablePlayers(token, leagueKey, status, limit = 100, sport = 'nfl') {
  const rows = [], seen = new Set(), batch = 25;
  for (let start = 0; start < limit; start += batch) {
    const raw = await yahooJson(token, `league/${leagueKey}/players;status=${status};sort=OR;start=${start};count=${batch}/percent_owned`);
    const got = yahooPlayerRows(raw, status, sport).filter((p) => {
      const key = p.provider_player_id || p.player_key;
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    rows.push(...got);
    if (got.length < batch) break;
  }
  return rows;
}
__name(yahooAvailablePlayers, "yahooAvailablePlayers");
function clientPlayerIdNameMap(profile) {
  const rows = csvMatrix(profile && profile.playersCsv || "");
  const out = new Map();
  if (!rows.length) return out;
  const header = rows[0].map((h) => String(h).toLowerCase().trim());
  const hasHeader = header.includes("name");
  const nameIdx = hasHeader ? header.indexOf("name") : 0;
  const start = hasHeader ? 1 : 0;
  for (let i = start; i < rows.length; i++) {
    const name = String(rows[i] && rows[i][nameIdx] || "").trim();
    if (name) out.set(i, name);
  }
  return out;
}
__name(clientPlayerIdNameMap, "clientPlayerIdNameMap");
function profileSlotForOverall(profile, ov) {
  const teams = Number(profile && profile.teams) || 12;
  const round = Math.ceil(ov / teams);
  const idx = ov - (round - 1) * teams;
  if (String(profile && profile.draftType || "snake") === "linear") return idx;
  return round % 2 === 1 ? idx : teams - idx + 1;
}
__name(profileSlotForOverall, "profileSlotForOverall");
function savedRosterNames(profile, setup) {
  // A setup saved before a completed official board was added (e.g. mock picks)
  // never seeded that board, so it cannot speak for the real roster.
  const board = profile && profile.officialDraft === true && Array.isArray(profile.initialPickNames) ? profile.initialPickNames : null;
  const complete = board && board.length >= Number(profile.teams || 12) * Number(profile.rounds || 16);
  if (complete && !(setup && setup.seededLiveSnapshot)) setup = null;
  if (setup && Array.isArray(setup.myRosterNames) && setup.myRosterNames.length) {
    return [...new Set(setup.myRosterNames.map(String).map((x) => x.trim()).filter(Boolean))];
  }
  const mySlot = Number(profile && profile.mySlot);
  if (!mySlot) return [];
  const names = [];
  if (setup) {
    const idToName = clientPlayerIdNameMap(profile);
    const overrides = setup.pickOwnerOverride || {};
    (setup.picks || []).forEach((pk) => {
      const ov = Number(pk.overall);
      const owner = Number(overrides[ov] || profileSlotForOverall(profile, ov));
      const name = idToName.get(Number(pk.playerId));
      if (owner === mySlot && name) names.push(name);
    });
    (setup.auctionPicks || []).forEach((pk) => {
      const name = idToName.get(Number(pk.playerId));
      if (Number(pk.owner) === mySlot && name) names.push(name);
    });
  }
  // Completed built-in/imported official drafts can carry their canonical board
  // directly on the profile. Use it as a durable fallback so exposure does not
  // disappear merely because a browser-specific setup record was never saved.
  if (!names.length && profile && profile.officialDraft === true && Array.isArray(profile.initialPickNames)) {
    profile.initialPickNames.forEach((name, idx) => {
      const ov = idx + 1;
      // Drop a position qualifier ("Elias Pettersson (C)") so exposure keys match player names.
      if (profileSlotForOverall(profile, ov) === mySlot && name) names.push(String(name).replace(/\s*\([A-Za-z/ ]{1,9}\)\s*$/, "").trim());
    });
  }
  return [...new Set(names.filter(Boolean))];
}
__name(savedRosterNames, "savedRosterNames");
function fantasyProsLeagueKey(value) {
  const raw = String(value || "").trim();
  let candidate = raw;
  try {
    if (/^https?:\/\//i.test(raw)) candidate = new URL(raw).searchParams.get("key") || raw;
  } catch {
  }
  return /^nfl~[0-9a-f-]{36}$/i.test(candidate) ? candidate : "";
}
__name(fantasyProsLeagueKey, "fantasyProsLeagueKey");
function fantasyProsPlayerRow(player, slot) {
  const ecrMatch = String(player && player.ecr || "").match(/(\d+)/);
  return {
    name: String(player && (player.full || player.player_name) || "").trim(),
    pos: String(player && (player.real_position || player.player_pos) || "").toUpperCase(),
    team: String(player && (player.real_team || player.player_team) || "").toUpperCase(),
    week_proj: n(player && (player.original_proj ?? player.week_proj), 0),
    ros_rank: ecrMatch ? Number(ecrMatch[1]) : "",
    status: String(player && (player.injuryStatus || player.injury_status) || "").toUpperCase(),
    schedule: n(player && player.sos, 3),
    opponent: String(player && player.opponent || ""),
    roster_slot: slot || String(player && player.position || ""),
    source: "fantasypros"
  };
}
__name(fantasyProsPlayerRow, "fantasyProsPlayerRow");
function normalizeFantasyProsMatchup(raw, profile = {}) {
  const matchup = raw && raw.matchup || {};
  const candidates = [matchup.team1, matchup.team2].filter(Boolean);
  const wanted = String(raw && raw.teamName || profile.meOwner || "").trim().toLowerCase();
  const team = candidates.find((t) => String(t.name || "").trim().toLowerCase() === wanted) || candidates[0];
  if (!team) throw new Error("FantasyPros returned no matchup roster for this league.");
  const starters = (team.starters || []).map((p) => fantasyProsPlayerRow(p, p.position || "START"));
  const bench = (team.bench || []).map((p) => fantasyProsPlayerRow(p, "BN"));
  const roster = [...starters, ...bench].filter((p) => p.name);
  if (!roster.length) throw new Error("FantasyPros returned an empty roster for this league.");
  return {
    fantasyProsLeagueKey: fantasyProsLeagueKey(raw && raw.key),
    syncedAt: Date.now(),
    teamName: team.name || raw.teamName || profile.meOwner || "",
    roster,
    available: [],
    lineup: { starters: starters.map((p) => p.name), bench: bench.map((p) => p.name) }
  };
}
__name(normalizeFantasyProsMatchup, "normalizeFantasyProsMatchup");
async function fantasyProsSnapshot(key, profile) {
  const validKey = fantasyProsLeagueKey(key);
  if (!validKey) throw new Error("FantasyPros MyPlaybook needs a valid NFL league URL or key.");
  const r = await fetch(`https://mpbnfl.fantasypros.com/json/matchup?key=${encodeURIComponent(validKey)}`, {
    headers: { "User-Agent": "aeo-draft-lab/1.0", Accept: "application/json" }
  });
  const text = await r.text();
  if (!r.ok) throw new Error(`FantasyPros MyPlaybook returned ${r.status}: ${text.slice(0, 180)}`);
  let raw;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error("FantasyPros MyPlaybook returned invalid JSON.");
  }
  return normalizeFantasyProsMatchup(raw, profile);
}
__name(fantasyProsSnapshot, "fantasyProsSnapshot");
function mergePlayerRows(primary, enrichment) {
  const extras = new Map((enrichment || []).map((p) => [String(p.name || "").trim().toLowerCase(), p]));
  return (primary || []).map((p) => {
    const extra = extras.get(String(p.name || "").trim().toLowerCase());
    return extra ? { ...extra, ...p, week_proj: p.week_proj || extra.week_proj, ros_rank: p.ros_rank || extra.ros_rank, schedule: p.schedule || extra.schedule, opponent: p.opponent || extra.opponent, status: p.status || extra.status } : p;
  });
}
__name(mergePlayerRows, "mergePlayerRows");
async function yahooPendingTradesLive(env, kv, originUrl, profile) {
  if (profile.platform !== "yahoo" && !profile.yahooLeagueId && !profile.yahooLeagueKey) {
    throw new Error("League profile is not connected to Yahoo.");
  }
  const token = await getYahooAccessToken(env, kv, originUrl);
  if (!token) throw new Error("Yahoo account not connected. Reconnect Yahoo from the Leagues tab.");
  const key = await resolveYahooLeagueKey(token, profile);
  if (!/^\d+\.l\.\d+$/.test(key)) throw new Error("Invalid Yahoo league key.");
  const teamRaw = await yahooJson(token, "league/" + key + "/teams");
  const teams = collectYahooEntities(teamRaw, "team").filter(t => t.team_key && String(t.team_key).startsWith(key + ".t."));
  const ownTeams = teams.filter(t => String(t.is_owned_by_current_login) === "1");
  if (ownTeams.length !== 1) throw new Error("Could not identify exactly one Yahoo team owned by the connected account.");
  const mine = ownTeams[0];
  const raw = await yahooJson(token, "league/" + key + "/transactions;types=pending_trade;team_key=" + mine.team_key);
  const offers = normalizeYahooPendingTrades(raw, mine.team_key, teams);
  const keeper = offers.length ? await yahooKeeperAdvice(token, kv, profile, key) : null;
  if (keeper) for (const offer of offers) for (const side of [offer.giving, offer.receiving, offer.unassigned]) {
    for (const player of side) player.keeper = keeper.player({ key: player.key, pos: player.position });
  }
  // My whole roster, priced too: a trade only changes next season as far as it
  // changes which players I would keep.
  let summary = keeper?.summary;
  if (keeper) {
    try {
      const rows = yahooPlayerRows(await yahooJson(token, "team/" + mine.team_key + "/roster"), "", profile.sport);
      summary = { ...summary, roster: rows.map(p => ({ key: p.player_key, name: p.name, pos: p.pos, keeper: keeper.player({ key: p.player_key, pos: p.pos }) })) };
    } catch (e) {
      summary = { ...summary, notes: [...summary.notes, "Your roster could not be read, so offers are not judged for next season."] };
    }
    const { valuer, note, now } = await yahooKeeperValues(kv, token, profile, key, keeper);
    if (valuer?.from) summary = { ...summary, valueFrom: valuer.from };
    if (note) summary = { ...summary, valueNote: note };
    const traded = offers.flatMap(o => [...o.giving, ...o.receiving, ...o.unassigned]);
    if (valuer?.parts) {
      for (const p of [...traded, ...(summary.roster || [])]) if (p.keeper) Object.assign(p.keeper, valuer.parts(p.name, p.keeper, p.position || p.pos));
    }
    // This season counts for every player, whether or not they can be kept.
    if (now) {
      summary = { ...summary, thisSeason: true };
      for (const p of traded) p.now = now(p.name, p.position);
    }
  }
  return { ...(summary && { keeper: summary }), source: "Yahoo Fantasy Sports API", verifiedLiveYahoo: true, fetchedAt: new Date().toISOString(),
    leagueKey: key, leagueName: profile.name || "", team: { key: mine.team_key, name: mine.name || "" },
    count: offers.length, offers };
}
__name(yahooPendingTradesLive, "yahooPendingTradesLive");
function yahooKeeperAdvice(token, kv, profile, key) {
  return keeperAdvice({ kv, profile, key, read: (path) => yahooJson(token, path), collect: collectYahooEntities, playerRows: yahooPlayerRows });
}
__name(yahooKeeperAdvice, "yahooKeeperAdvice");
// Runs a waiver analysis and adds next season's keeper costs to its report in a
// Yahoo keeper league. Players worth keeping are never offered as the drop.
async function withKeeperCosts(env, kv, originUrl, profile, input, analyze) {
  let advice = null, valuer, note, failed, holds = [], releases = {};
  if (isKeeperLeague(profile) && (profile.yahooLeagueKey || profile.yahooLeagueId || profile.platform === "yahoo")) {
    try {
      const token = await getYahooAccessToken(env, kv, originUrl);
      if (token) {
        const key = input.dataSourceStatus?.yahoo?.yahooLeagueKey || await resolveYahooLeagueKey(token, profile);
        advice = await yahooKeeperAdvice(token, kv, profile, key);
        if (advice) {
          let ranks;
          ({ valuer, note, ranks } = await yahooKeeperValues(kv, token, profile, key, advice));
          if (valuer?.value) ({ holds, releases } = keeperHolds(input.roster, advice, valuer, { ranks, stance: await kv.get(stanceKey(profile.id), { type: "json" }), available: input.available, fit: await rosterCategoryFit(kv, profile, input.roster) }));
        }
      }
    } catch (e) {
      failed = e;
    }
  }
  const report = analyze({ ...input, keeperHolds: holds, holdReleases: releases });
  if (advice) {
    try {
      labelWaiverReport(report, input, advice, valuer);
      const said = [
        note || (valuer?.from && `Keeper value is from ${valuer.from.source} (${valuer.from.date}).`),
        holds.length && `Held from drops (a better pickup can release some): ${holds.join(", ")}.`
      ].filter(Boolean);
      if (said.length) report.keeper = { ...report.keeper, notes: [...(report.keeper.notes || []), ...said] };
    } catch (e) {
      failed = e;
    }
  }
  if (failed) report.keeper = { notes: [`Keeper costs could not be read (${failed.message}).`] };
  return report;
}
__name(withKeeperCosts, "withKeeperCosts");
async function yahooKeeperValues(kv, token, profile, key, advice) {
  try {
    const ranks = await rosRanks(kv, profile, hashtagRosKey("ros"));
    const valuer = await keeperValuer({ kv, profile, advice, ranks, teamRosters: () => yahooTeamRosters(token, key, profile.sport || "nfl") });
    return { valuer, ranks, note: valuer.why, now: thisSeason({ profile, advice, ranks }) };
  } catch (e) {
    return { note: `Next-season values could not be worked out (${e.message}).` };
  }
}
__name(yahooKeeperValues, "yahooKeeperValues");
async function yahooFaabSnapshot(env, kv, originUrl, profile, options = {}) {
  const token = await getYahooAccessToken(env, kv, originUrl);
  if (!token) throw new Error("Yahoo account is not connected.");
  const key = await resolveYahooLeagueKey(token, profile);
  const teamsRaw = await yahooJson(token, `league/${key}/teams`);
  const teams = collectYahooEntities(teamsRaw, "team").filter((t) => t.team_key);
  const mine = teams.find((t) => String(t.is_owned_by_current_login) === "1") || teams.find((t) => String(t.name || "").toLowerCase() === String(profile.meOwner || "").toLowerCase());
  if (!mine || !mine.team_key) throw new Error("Yahoo league matched, but the current user's team could not be identified.");
  // The default 100-per-status pool hides viable deep-league streamers.
  // Extend only NHL, retain a cap and disclose potential truncation.
  const poolLimitPerStatus = profile.sport === "nhl" && options.poolLimitPerStatus === 200 ? 200 : 100;
  const [rosterRaw, waivers, freeAgents] = await Promise.all([
    yahooJson(token, `team/${mine.team_key}/roster`),
    yahooAvailablePlayers(token, key, "W", poolLimitPerStatus, profile.sport),
    yahooAvailablePlayers(token, key, "FA", poolLimitPerStatus, profile.sport)
  ]);
  let transactionsRaw = null;
  let transactionError = "";
  try {
    transactionsRaw = await yahooJson(token, `league/${key}/transactions;types=drop,commish;count=50`);
  } catch (e) {
    transactionError = e.message;
  }
  const roster = yahooPlayerRows(rosterRaw, '', profile.sport);
  const seen = new Set();
  const fullAvailable = [...waivers, ...freeAgents].filter((p) => !seen.has(p.provider_player_id) && seen.add(p.provider_player_id));
  const newlyDropped = transactionsRaw ? yahooRecentDrops(transactionsRaw, fullAvailable) : [];
  const recentIds = new Set(newlyDropped.map((p) => p.provider_player_id));
  const available = [...newlyDropped, ...fullAvailable.filter((p) => !recentIds.has(p.provider_player_id))];
  const teamBudgets = teams.map((team) => ({
    teamKey: team.team_key,
    name: team.name || "",
    faabBalance: team.faab_balance === "" || team.faab_balance == null ? null : Math.max(0, n(team.faab_balance, 0)),
    mine: team.team_key === mine.team_key
  })).filter((team) => team.faabBalance != null);
  return {
    yahooLeagueKey: key,
    syncedAt: Date.now(),
    myTeam: { key: mine.team_key, name: mine.name || "" },
    roster,
    available,
    availabilityKind: newlyDropped.length ? "newly_dropped_plus_available" : waivers.length ? "waivers_plus_free_agents" : freeAgents.length ? "free_agents" : "none",
    newlyDroppedCount: newlyDropped.length,
    waiverCount: waivers.length,
    freeAgentCount: freeAgents.length,
    poolLimitPerStatus,
    poolPotentiallyTruncated: waivers.length === poolLimitPerStatus || freeAgents.length === poolLimitPerStatus,
    budgets: { mine: teamBudgets.find((team) => team.mine)?.faabBalance ?? null, teams: teamBudgets },
    marketMetadata: available.some((p) => p.roster_pct !== "" || p.roster_trend !== "") ? "yahoo" : "none",
    transactionError
  };
}
__name(yahooFaabSnapshot, "yahooFaabSnapshot");
// Official draft/auction results -- a completed auction's prices never change,
// so unlike yahooFaabSnapshot (which needs the connected user's own team),
// this only needs the stored app-level Yahoo token, not a per-request session.
// That's what lets it run from the scheduled refresh as well as the admin route.
async function yahooDraftResultsSnapshot(env, kv, originUrl, profile, suppliedKey) {
  const token = await getYahooAccessToken(env, kv, originUrl);
  if (!token) throw new Error("Yahoo account not connected.");
  const key = suppliedKey || await resolveYahooLeagueKey(token, profile);
  if (!/^\d+\.l\.\d+$/.test(key)) throw new Error("invalid Yahoo league key");
  const [draftRaw, teamsRaw] = await Promise.all([yahooJson(token, `league/${key}/draftresults`), yahooJson(token, `league/${key}/teams`)]);
  const teams = collectYahooEntities(teamsRaw, "team").filter((t) => t.team_key).map((t) => ({ key: t.team_key, name: t.name || "", mine: String(t.is_owned_by_current_login || "") === "1" }));
  const teamNames = new Map(teams.map((t) => [t.key, t.name]));
  const allEntries = collectYahooEntities(draftRaw, "draft_result");
  // Whoever Yahoo says holds each pick number, made or not -- the only place a traded pick can show up
  // before it is used. Not confirmed that Yahoo lists unmade picks; the client treats an empty list as "unknown".
  const pickOwners = allEntries.filter((p) => Number(p.pick) && p.team_key).map((p) => ({ pick: Number(p.pick), round: Number(p.round) || null, teamKey: p.team_key }));
  const picks = allEntries.filter((p) => p.player_key && p.team_key);
  const playerKeys = [...new Set(picks.map((p) => p.player_key))];
  const batches = [];
  for (let i = 0; i < playerKeys.length; i += 25) batches.push(playerKeys.slice(i, i + 25));
  const playerRaw = await Promise.all(batches.map((keys) => yahooJson(token, `players;player_keys=${keys.join(",")}`)));
  const names = new Map(playerRaw.flatMap((raw) => collectYahooEntities(raw, "player")).filter((p) => p.player_key).map((p) => [p.player_key, p.name]));
  const results = picks.map((p) => ({ pick: Number(p.pick) || null, round: Number(p.round) || null, teamKey: p.team_key, team: teamNames.get(p.team_key) || p.team_key, playerKey: p.player_key, name: names.get(p.player_key) || p.player_key, cost: p.cost != null && p.cost !== "" && Number.isFinite(Number(p.cost)) ? Number(p.cost) : null, keeper: String(p.is_keeper || "") === "1" })).sort((a, b) => (a.pick || 0) - (b.pick || 0));
  // Declared keepers that Yahoo hasn't assigned a pick number yet.
  const keepers = results.filter((r) => r.keeper && !r.pick).map((r) => ({ playerKey: r.playerKey, name: r.name, teamKey: r.teamKey, round: r.round, cost: r.cost }));
  return { key, source: "Yahoo official draft results", fetchedAt: new Date().toISOString(), teams, results, pickOwners, keepers, count: results.length };
}
__name(yahooDraftResultsSnapshot, "yahooDraftResultsSnapshot");
async function yahooDraftSeason(token, key) {
  const meta = collectYahooEntities(await yahooJson(token, `league/${key}/metadata`), "league")[0] || {};
  const prev = /^(\d+)_(\d+)$/.exec(meta.renew || "");
  const all = collectYahooEntities(await yahooJson(token, `league/${key}/draftresults`), "draft_result");
  const made = all.filter((p) => p.player_key && Number(p.pick));
  let picks = [];
  if (made.length) {
    const [season] = await keeperSeasons((path) => yahooJson(token, path), key, 1, { collect: collectYahooEntities, playerRows: yahooPlayerRows });
    const kept = new Set(season.keepers);
    const keys = [...new Set(made.map((p) => p.player_key))], pos = new Map();
    for (let i = 0; i < keys.length; i += 25) {
      yahooPlayerRows(await yahooJson(token, `players;player_keys=${keys.slice(i, i + 25).join(",")}`))
        .forEach((p) => pos.set(p.player_key, p.pos.split("/")[0]));
    }
    picks = made.map((p) => ({ pick: Number(p.pick), pos: pos.get(p.player_key) || "", keeper: kept.has((/\.p\.(\d+)$/.exec(p.player_key) || [])[1]) }));
  }
  return { key, season: meta.season || "", teams: Number(meta.num_teams) || 0, previous: prev ? `${prev[1]}.l.${prev[2]}` : "", picks };
}
__name(yahooDraftSeason, "yahooDraftSeason");
// Every team in a Yahoo league with its current roster.
async function yahooTeamRosters(token, key, sport) {
  const raw = await yahooJson(token, `league/${key}/teams`);
  const meta = collectYahooEntities(raw, "team").filter(t => new RegExp('^'+key.replaceAll('.', '\\.')+'\\.t\\.\\d+$').test(t.team_key||''));
  if (!meta.length || meta.length > 30) throw Error("Yahoo did not return a complete supported team list.");
  return Promise.all(meta.map(async t => ({
    id:t.team_key, name:t.name||t.team_key, mine:String(t.is_owned_by_current_login||'')==='1',
    players:yahooPlayerRows(await yahooJson(token, `team/${t.team_key}/roster`), '', sport)
  })));
}
__name(yahooTeamRosters, "yahooTeamRosters");
function yahooStatCategoryRows(node) {
  if (!node || typeof node !== "object") return [];
  if (node.stat && typeof node.stat === "object") return [node.stat];
  return Object.values(node).flatMap(yahooStatCategoryRows);
}
__name(yahooStatCategoryRows, "yahooStatCategoryRows");
// Mirrors YAHOO_NBA_CATS in public/index.html (validated there against real
// Yahoo NBA settings when NBA league import was built) plus the two combined
// "makes/attempts" display stats Yahoo uses to back FG%/FT% - confirmed
// against a real league's settings on 2026-12-24 (display_name "FGM/A" /
// "FTM/A", is_only_display_stat=1, never part of the scored category list).
var YAHOO_NBA_CAT_BY_NAME = { "FG%": "FG%", "FT%": "FT%", "3PTM": "3PM", PTS: "PTS", REB: "REB", AST: "AST", ST: "STL", BLK: "BLK", TO: "TO" };
var YAHOO_NBA_RATIO_BY_NAME = { "FGM/A": "FG%", "FTM/A": "FT%" };
function yahooNbaStatIdMap(statCategoriesRaw) {
  const catById = {}, ratioById = {};
  yahooStatCategoryRows(statCategoriesRaw).forEach((r) => {
    const name = String(r.display_name || r.name || "").toUpperCase().trim();
    if (YAHOO_NBA_CAT_BY_NAME[name]) catById[String(r.stat_id)] = YAHOO_NBA_CAT_BY_NAME[name];
    else if (YAHOO_NBA_RATIO_BY_NAME[name]) ratioById[String(r.stat_id)] = YAHOO_NBA_RATIO_BY_NAME[name];
  });
  return { catById, ratioById };
}
__name(yahooNbaStatIdMap, "yahooNbaStatIdMap");
// Live season-to-date roto standings for the "Current" mode of the Distance-
// from-Competition chart. Mirrors yahooDraftResultsSnapshot: a completed call
// needing only the stored app-level token, usable from both the admin route
// and the scheduled refresh. Returns only {id, name, mine, values} per team -
// never the raw Yahoo payload, which carries manager emails and other PII.
async function yahooRotoCurrentSnapshot(env, kv, originUrl, profile, suppliedKey) {
  const token = await getYahooAccessToken(env, kv, originUrl);
  if (!token) throw new Error("Yahoo account not connected.");
  const key = suppliedKey || await resolveYahooLeagueKey(token, profile);
  if (!/^\d+\.l\.\d+$/.test(key)) throw new Error("invalid Yahoo league key");
  const settingsRaw = await yahooJson(token, `league/${key}/settings`);
  const leagueNode = settingsRaw.fantasy_content && settingsRaw.fantasy_content.league || [];
  const settings = Array.isArray(leagueNode) ? leagueNode[1] && leagueNode[1].settings && leagueNode[1].settings[0] || {} : {};
  const { catById, ratioById } = yahooNbaStatIdMap(settings.stat_categories);
  let teamsRaw = null;
  try { teamsRaw = await yahooJson(token, `league/${key}/teams/stats`); } catch (e) { teamsRaw = null; }
  let teamRows = teamsRaw ? extractYahooTeamStats(teamsRaw) : [];
  if (!teamRows.length || !teamRows.every((t) => t.stats.length)) {
    const listRaw = await yahooJson(token, `league/${key}/teams`);
    const teamKeys = collectYahooEntities(listRaw, "team").filter((t) => t && t.team_key).map((t) => ({ key: t.team_key, name: t.name || "" }));
    teamRows = [];
    for (const t of teamKeys) {
      const statsRaw = await yahooJson(token, `team/${t.key}/stats`);
      const [parsed] = extractYahooTeamStats(statsRaw);
      teamRows.push({ team_key: t.key, name: t.name, mine: parsed ? parsed.mine : false, stats: parsed ? parsed.stats : [] });
    }
  }
  const teams = teamRows.map((t) => {
    const values = {}, ratioRaw = {};
    t.stats.forEach((s) => {
      const id = s.stat_id;
      if (catById[id]) { const n = Number(s.value); if (Number.isFinite(n)) values[catById[id]] = n; }
      else if (ratioById[id]) {
        const [m, a] = String(s.value || "").split("/").map(Number);
        if (Number.isFinite(m) && Number.isFinite(a)) ratioRaw[ratioById[id]] = { m, a };
      }
    });
    // FG%/FT% are the team's season-long aggregate ratio (summed makes over
    // summed attempts across every rostered player-game Yahoo counted), never
    // an average of individual percentages - the same "valued by volume"
    // philosophy NBA_CAT_DEFS already documents for Projection mode.
    Object.entries(ratioRaw).forEach(([cat, { m, a }]) => { values[cat] = a > 0 ? m / a : null; });
    return { id: t.team_key, name: t.name, mine: t.mine, values };
  });
  return { key, source: "Yahoo live season-to-date stats", fetchedAt: new Date().toISOString(), teams };
}
__name(yahooRotoCurrentSnapshot, "yahooRotoCurrentSnapshot");
async function syncLeagueSnapshot(env, kv, originUrl, profile, options = {}) {
  const config = await kv.get(leagueSourceConfigKey(profile.id), { type: "json" }) || {};
  const previous = await kv.get(leagueSnapshotKey(profile.id), { type: "json" }) || {};
  const sourceStatus = {};
  let yahoo = null;
  let fantasyPros = null;
  if (config.yahooEnabled !== false) {
    try {
      yahoo = await yahooFaabSnapshot(env, kv, originUrl, profile, options);
      sourceStatus.yahoo = {
        ok: true,
        syncedAt: yahoo.syncedAt,
        yahooLeagueKey: yahoo.yahooLeagueKey,
        availabilityKind: yahoo.availabilityKind,
        availableCount: yahoo.available.length,
        newlyDroppedCount: yahoo.newlyDroppedCount,
        waiverCount: yahoo.waiverCount,
        freeAgentCount: yahoo.freeAgentCount,
        poolLimitPerStatus: yahoo.poolLimitPerStatus,
        poolPotentiallyTruncated: yahoo.poolPotentiallyTruncated,
        budgetCount: yahoo.budgets && yahoo.budgets.teams.length || 0,
        warning: [
          !yahoo.roster.length ? "Yahoo returned an empty roster; Draft Lab used the configured roster fallback." : "",
          yahoo.transactionError ? `Recent-drop transactions failed: ${yahoo.transactionError}` : "",
          !(yahoo.budgets && yahoo.budgets.teams.length) ? "Yahoo did not expose FAAB balances for this league." : ""
        ].filter(Boolean).join(" ") || void 0
      };
    } catch (e) {
      sourceStatus.yahoo = yahooErrorDetails(e);
    }
  }
  if (config.fantasyProsEnabled !== false && config.fantasyProsLeagueKey) {
    try {
      fantasyPros = await fantasyProsSnapshot(config.fantasyProsLeagueKey, profile);
      sourceStatus.fantasypros = { ok: true, syncedAt: fantasyPros.syncedAt };
    } catch (e) {
      sourceStatus.fantasypros = { ok: false, error: e.message };
    }
  }
  let roster = yahoo && yahoo.roster && yahoo.roster.length ? yahoo.roster : fantasyPros && fantasyPros.roster && fantasyPros.roster.length ? fantasyPros.roster : previous.roster || [];
  if (fantasyPros && fantasyPros.roster && roster.length) roster = mergePlayerRows(roster, fantasyPros.roster);
  const available = yahoo && yahoo.available && yahoo.available.length ? yahoo.available : previous.available || [];
  const rosterCurrent = !!(yahoo && yahoo.roster && yahoo.roster.length || fantasyPros && fantasyPros.roster && fantasyPros.roster.length);
  const availableCurrent = !!(yahoo && yahoo.available && yahoo.available.length);
  const rosterSource = yahoo && yahoo.roster && yahoo.roster.length ? "yahoo" : fantasyPros && fantasyPros.roster && fantasyPros.roster.length ? "fantasypros" : roster.length ? "saved" : "none";
  const availabilitySource = availableCurrent ? "yahoo" : available.length ? "saved" : "none";
  if (!roster.length && !available.length) {
    const failures = Object.entries(sourceStatus).filter(([, s]) => !s.ok).map(([name, s]) => `${name}: ${s.error}`).join("; ");
    throw new Error(failures || "No configured data source returned league data.");
  }
  const snapshot = {
    leagueId: profile.id,
    leagueName: profile.name || "League",
    syncedAt: Date.now(),
    roster,
    available,
    myTeam: yahoo && yahoo.myTeam || previous.myTeam || null,
    budgets: yahoo && yahoo.budgets || previous.budgets || null,
    lineup: fantasyPros && fantasyPros.lineup || previous.lineup || null,
    coverage: {
      roster: rosterSource,
      available: availabilitySource,
      projections: fantasyPros ? "fantasypros roster; waiver pool falls back to embedded data or Yahoo ownership" : previous.coverage && previous.coverage.projections || "embedded / Yahoo ownership fallback",
      marketMetadata: yahoo && yahoo.marketMetadata && yahoo.marketMetadata !== "none" ? yahoo.marketMetadata : previous.coverage && previous.coverage.marketMetadata || "none",
      budgets: yahoo && yahoo.budgets && yahoo.budgets.teams.length ? "yahoo" : previous.coverage && previous.coverage.budgets || "none"
    },
    freshness: {
      roster: rosterCurrent ? { current: true, source: rosterSource, syncedAt: Date.now() } : { ...(previous.freshness && previous.freshness.roster || {}), current: false, source: roster.length ? "saved" : "none" },
      available: availableCurrent ? { current: true, source: "yahoo", syncedAt: Date.now(), kind: yahoo.availabilityKind } : { ...(previous.freshness && previous.freshness.available || {}), current: false, source: available.length ? "saved" : "none" }
    },
    sourceStatus
  };
  await kv.put(leagueSnapshotKey(profile.id), JSON.stringify(snapshot));
  return snapshot;
}
__name(syncLeagueSnapshot, "syncLeagueSnapshot");
// The MCP and browser export paths share the same explicit live-data contract.
// Read-only. No Yahoo API write endpoints are called.
async function yahooHockeySnapshotForAssistant(env, kv, originUrl, leagueSlug, refresh = true) {
  const profile = await kv.get(leagueProfileKey(leagueSlug), { type: "json" });
  if (!profile) throw new Error("Draft Lab league profile not found.");
  if (profile.platform !== "yahoo" || profile.sport !== "nhl")
    throw new Error("Select a Yahoo NHL league from list_yahoo_leagues.");
  const exportKey = `hockeyWaiverExport:${profile.id}`;
  if (!refresh) {
    const saved = await kv.get(exportKey, { type: "json" });
    if (!saved) throw new Error("No cached Yahoo NHL export available. Request refresh=true.");
    return { ...saved, cached: true, freshForCurrentRequest: false,
      cacheAgeMs: Math.max(0, Date.now() - Date.parse(saved.syncedAt)) };
  }
  const snapshot = await syncLeagueSnapshot(env, kv, originUrl, profile, { poolLimitPerStatus: 200 });
  if (!snapshot.sourceStatus?.yahoo?.ok || !snapshot.freshness?.roster?.current ||
      !snapshot.freshness?.available?.current || snapshot.coverage?.roster !== "yahoo" ||
      snapshot.coverage?.available !== "yahoo") {
    const reason = snapshot.sourceStatus?.yahoo?.error || "Yahoo roster/waiver-pool response was not authoritative and fresh.";
    throw new Error(reason + " Historical fallback must not be treated as a live read.");
  }
  const key = snapshot.sourceStatus.yahoo.yahooLeagueKey;
  if (!/^\d+\.l\.\d+$/.test(key || "")) throw new Error("Invalid Yahoo NHL league key.");
  const token = await getYahooAccessToken(env, kv, originUrl);
  if (!token) throw new Error("Yahoo is not connected. Reconnect Yahoo inside AEO Draft Lab.");
  const rawSettings = await yahooJson(token, `league/${key}/settings`);
  const exported = buildYahooHockeyWaiverExport(profile, snapshot, rawSettings);
  await kv.put(exportKey, JSON.stringify(exported));
  return { ...exported, cached: false, freshForCurrentRequest: true };
}
__name(yahooHockeySnapshotForAssistant, "yahooHockeySnapshotForAssistant");

async function saveInSeasonReport(kv, lg, report, me = null) {
  const reportKey = me ? scoped(inSeasonReportKey(lg, report.id), me) : inSeasonReportKey(lg, report.id);
  const reportsKey = me ? scoped(inSeasonReportsKey(lg), me) : inSeasonReportsKey(lg);
  await kv.put(reportKey, JSON.stringify(report));
  const idx = await kv.get(reportsKey, { type: "json" }) || [];
  idx.unshift({ id: report.id, createdAt: report.createdAt, week: report.week, window:report.window?`${report.window.start} – ${report.window.end}`:null, count: report.recommendations.length, top: report.recommendations.slice(0, 3).map((p) => report.planner==='schedule'?`${p.name}: ${p.usableGames} usable (${p.netGames} net)`:`${p.name} $${p.recommendedBid}`).join(", ") });
  await kv.put(reportsKey, JSON.stringify(idx.slice(0, 30)));
  return report;
}
__name(saveInSeasonReport, "saveInSeasonReport");
function waiverTicketSummary(ticket) {
  return {
    id: ticket.id,
    createdAt: ticket.createdAt,
    updatedAt: ticket.updatedAt,
    status: ticket.status,
    action: ticket.action,
    player: ticket.player,
    pos: ticket.pos,
    team: ticket.team,
    suggestedDrop: ticket.suggestedDrop,
    suggestedDropClass: ticket.suggestedDropClass,
    claimOrder: ticket.claimOrder,
    claimOrderRule: ticket.claimOrderRule,
    bidOrderLocked: ticket.bidOrderLocked,
    recommendedBid: ticket.recommendedBid,
    projectedWinningBid: ticket.projectedWinningBid,
    stretchBid: ticket.stretchBid,
    waiverProcessing: ticket.waiverProcessing,
    waiverMethod: ticket.waiverMethod,
    waiverPriorityBehavior: ticket.waiverPriorityBehavior,
    zeroBidAllowed: ticket.zeroBidAllowed,
    deadline: ticket.deadline,
    teamDirection: ticket.teamDirection,
    draftOrderRule: ticket.draftOrderRule,
    trigger: ticket.trigger,
    rationale: ticket.rationale,
    reportId: ticket.reportId,
    snapshotAt: ticket.snapshotAt,
    submittedAt: ticket.submittedAt,
    verifiedAt: ticket.verifiedAt,
    closedAt: ticket.closedAt
  };
}
__name(waiverTicketSummary, "waiverTicketSummary");
function ticketText(value, max = 500) {
  return String(value == null ? "" : value).trim().slice(0, max);
}
__name(ticketText, "ticketText");
function normalizeWaiverTicket(body = {}, previous = null) {
  const now = Date.now();
  const requestedStatus = String(body.status || previous && previous.status || "draft").toLowerCase();
  const requestedAction = String(body.action || previous && previous.action || "add").toLowerCase();
  const status = WAIVER_TICKET_STATUSES.has(requestedStatus) ? requestedStatus : "draft";
  const action = WAIVER_TICKET_ACTIONS.has(requestedAction) ? requestedAction : "add";
  const ticket = {
    ...(previous || {}),
    id: previous && previous.id || `${now.toString(36)}-${crypto.randomUUID().slice(0, 8)}`,
    createdAt: previous && previous.createdAt || now,
    updatedAt: now,
    status,
    action,
    player: ticketText(body.player == null ? previous && previous.player : body.player, 120),
    pos: ticketText(body.pos == null ? previous && previous.pos : body.pos, 24).toUpperCase(),
    team: ticketText(body.team == null ? previous && previous.team : body.team, 24).toUpperCase(),
    suggestedDrop: ticketText(body.suggestedDrop == null ? previous && previous.suggestedDrop : body.suggestedDrop, 120),
    suggestedDropClass: ticketText(body.suggestedDropClass == null ? previous && previous.suggestedDropClass : body.suggestedDropClass, 40),
    claimOrder: Math.max(0, n(body.claimOrder == null ? previous && previous.claimOrder : body.claimOrder, 0)) || null,
    claimOrderRule: ticketText(body.claimOrderRule == null ? previous && previous.claimOrderRule : body.claimOrderRule, 40) || "bid_descending",
    bidOrderLocked: body.bidOrderLocked == null ? previous && previous.bidOrderLocked !== false : Boolean(body.bidOrderLocked),
    recommendedBid: Math.max(0, n(body.recommendedBid == null ? previous && previous.recommendedBid : body.recommendedBid, 0)),
    projectedWinningBid: Math.max(0, n(body.projectedWinningBid == null ? previous && previous.projectedWinningBid : body.projectedWinningBid, 0)),
    stretchBid: Math.max(0, n(body.stretchBid == null ? previous && previous.stretchBid : body.stretchBid, 0)),
    waiverProcessing: ticketText(body.waiverProcessing == null ? previous && previous.waiverProcessing : body.waiverProcessing, 40) || "unknown",
    waiverMethod: ticketText(body.waiverMethod == null ? previous && previous.waiverMethod : body.waiverMethod, 40) || "unknown",
    waiverPriorityBehavior: ticketText(body.waiverPriorityBehavior == null ? previous && previous.waiverPriorityBehavior : body.waiverPriorityBehavior, 40) || "unknown",
    zeroBidAllowed: Boolean(body.zeroBidAllowed == null ? previous && previous.zeroBidAllowed : body.zeroBidAllowed),
    deadline: ticketText(body.deadline == null ? previous && previous.deadline : body.deadline, 80),
    teamDirection: ticketText(body.teamDirection == null ? previous && previous.teamDirection : body.teamDirection, 40) || "unspecified",
    draftOrderRule: ticketText(body.draftOrderRule == null ? previous && previous.draftOrderRule : body.draftOrderRule, 160),
    trigger: ticketText(body.trigger == null ? previous && previous.trigger : body.trigger, 500),
    rationale: ticketText(body.rationale == null ? previous && previous.rationale : body.rationale, 2e3),
    executionNote: ticketText(body.executionNote == null ? previous && previous.executionNote : body.executionNote, 1e3),
    reportId: ticketText(body.reportId == null ? previous && previous.reportId : body.reportId, 80),
    planningStart: ticketText(body.planningStart ?? previous?.planningStart, 10),
    planningEnd: ticketText(body.planningEnd ?? previous?.planningEnd, 10),
    acquisitionsActiveFrom: ticketText(body.acquisitionsActiveFrom ?? previous?.acquisitionsActiveFrom, 10),
    usableDates: Array.isArray(body.usableDates) ? body.usableDates.slice(0,21).map(d=>ticketText(d,10)) : previous?.usableDates || [],
    snapshotAt: Math.max(0, n(body.snapshotAt == null ? previous && previous.snapshotAt : body.snapshotAt, 0)) || null
  };
  if (!ticket.player && action !== "hold" && action !== "wait") throw new Error("A player is required for an add or drop ticket.");
  if (status === "submitted" && !ticket.submittedAt) ticket.submittedAt = now;
  if (status === "verified" && !ticket.verifiedAt) ticket.verifiedAt = now;
  if ((status === "not_won" || status === "cancelled") && !ticket.closedAt) ticket.closedAt = now;
  return ticket;
}
__name(normalizeWaiverTicket, "normalizeWaiverTicket");
async function saveWaiverTicket(kv, lg, ticket, me) {
  const ticketKey = scoped(inSeasonTicketKey(lg, ticket.id), me);
  const ticketsKey = scoped(inSeasonTicketsKey(lg), me);
  await kv.put(ticketKey, JSON.stringify(ticket));
  const current = await kv.get(ticketsKey, { type: "json" }) || [];
  const index = [waiverTicketSummary(ticket), ...current.filter((x) => x.id !== ticket.id)].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 100);
  await kv.put(ticketsKey, JSON.stringify(index));
  return ticket;
}
__name(saveWaiverTicket, "saveWaiverTicket");
function reportEmailHtml(report) {
  const h = /* @__PURE__ */ __name((v) => String(v == null ? "" : v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]), "h");
  if(report.planner==='schedule') return `<h1>${h(report.leagueName)} — ${h(report.window.start)} through ${h(report.window.end)}</h1><p>${h((report.warnings||[]).join(' '))}</p><table border="1" cellpadding="6"><tr><th>Player</th><th>Usable games</th><th>Net games</th><th>Drop</th><th>Reason</th></tr>${report.recommendations.slice(0,20).map(p=>`<tr><td>${h(p.name)}</td><td>${p.usableGames}</td><td>${p.netGames}</td><td>${h(p.suggestedDrop)}</td><td>${h(p.reasons.join('; '))}</td></tr>`).join('')}</table>`;
  const rows = report.recommendations.slice(0, 20).map((p) => `<tr><td>${h(p.name)}${p.keeper ? ` (${h(p.keeper.label)})` : ""}</td><td>${h(p.pos)}</td><td>$${p.recommendedBid}</td><td>$${p.competitiveMarketBid}</td><td>$${p.projectedWinningBid}</td><td>$${p.outlierWinningBid}</td><td>$${p.stretchBid}</td><td>${h(p.reasons.join("; "))}</td></tr>`).join("");
  return `<h1>${h(report.leagueName)} — Week ${report.week} FAAB</h1><p>Budget remaining: $${report.remainingBudget}. Calibration: ${h(report.calibrationVersion)}</p><table border="1" cellpadding="6" cellspacing="0"><thead><tr><th>Player</th><th>Pos</th><th>Suggested</th><th>Competitive market</th><th>Projected win</th><th>Outlier winner</th><th>Stretch</th><th>Why</th></tr></thead><tbody>${rows}</tbody></table><p>${h(report.assumptions.join(" "))}</p>`;
}
__name(reportEmailHtml, "reportEmailHtml");
// Resend answers 403 to any request without a User-Agent, and Workers' fetch
// does not add one.
async function sendEmail(env, to, { subject, html }) {
  if (!env.RESEND_API_KEY || !env.FAAB_REPORT_FROM) return { sent: false, reason: "Email is not configured (RESEND_API_KEY and FAAB_REPORT_FROM are required)." };
  if (!to) return { sent: false, reason: "No report email address is configured." };
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json", "User-Agent": "fantasy-alerts/1.0" },
    body: JSON.stringify({ from: env.FAAB_REPORT_FROM, to: [to], subject, html })
  });
  if (!r.ok) throw new Error(`Email provider returned ${r.status}: ${(await r.text()).slice(0, 240)}`);
  return { sent: true };
}
__name(sendEmail, "sendEmail");
async function emailInSeasonReport(env, to, report) {
  return sendEmail(env, to, { subject: report.planner==='schedule'?`${report.leagueName} ${report.window.start} waiver opportunities`:`${report.leagueName} Week ${report.week} FAAB recommendations`, html: reportEmailHtml(report) });
}
__name(emailInSeasonReport, "emailInSeasonReport");
function pacificParts(date = /* @__PURE__ */ new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", weekday: "short", hour: "numeric", hour12: false }).formatToParts(date);
  return Object.fromEntries(parts.map((p) => [p.type, p.value]));
}
__name(pacificParts, "pacificParts");
function sourceFailureSummary(sourceStatus = {}) {
  return Object.entries(sourceStatus).filter(([, status]) => status && !status.ok).map(([name, status]) => `${name}: ${status.error}`).join("; ");
}
__name(sourceFailureSummary, "sourceFailureSummary");
function faabAvailableRows(input = {}) {
  const csvRows = parseCsvObjects(input.availableCsv || input.available_csv || "");
  if (csvRows.length) return csvRows;
  return Array.isArray(input.available) ? input.available.filter((p) => p && (p.name || p.player)) : [];
}
__name(faabAvailableRows, "faabAvailableRows");
async function savedCalibrationRows(kv, lg) {
  const saved = await kv.get(faabCalibrationKey(lg), { type: "json" }) || [];
  return Array.isArray(saved) ? saved.map((row) => normalizeCalibrationRow(row, "custom")) : [];
}
__name(savedCalibrationRows, "savedCalibrationRows");
async function runScheduledFaab(env, scheduledDate = /* @__PURE__ */ new Date()) {
  if (!env.MOCKS) return;
  const local = pacificParts(scheduledDate);
  const localHour = n(local.hour, -1);
  if (local.weekday !== "Tue" || localHour < 1 || localHour > 5) return;
  const kv = env.MOCKS;
  const list = await kv.list({ prefix: "league:" });
  const profiles = (await Promise.all(list.keys.map((k) => kv.get(k.name, { type: "json" })))).filter((p) => p && p.leagueType === "guillotine");
  const originUrl = new URL(env.PUBLIC_ORIGIN || "https://aeo-draft-lab.hkeseyan.workers.dev");
  for (const profile of profiles) {
    const state = await kv.get(inSeasonStateKey(profile.id), { type: "json" }) || {};
    if (state.scheduleEnabled === false) continue;
    const dateKey = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit" }).format(scheduledDate);
    if (state.lastScheduledDate === dateKey && state.lastScheduledRun && state.lastScheduledRun.status === "created") continue;
    let input = { ...state };
    let outcome = { date: dateKey, ranAt: Date.now(), status: "skipped", reason: "No current authoritative Yahoo available-player pool was returned." };
    try {
      const snapshot = await syncLeagueSnapshot(env, kv, originUrl, profile);
      input = {
        ...input,
        roster: snapshot.roster && snapshot.roster.length ? snapshot.roster : input.roster,
        remainingBudget: snapshot.budgets && snapshot.budgets.mine != null ? snapshot.budgets.mine : input.remainingBudget,
        competitorBudgets: snapshot.budgets && snapshot.budgets.teams || [],
        bidHistory: await savedCalibrationRows(kv, profile.id),
        dataSyncedAt: snapshot.syncedAt,
        dataCoverage: snapshot.coverage,
        dataFreshness: snapshot.freshness,
        dataSourceStatus: snapshot.sourceStatus,
        dataSyncError: sourceFailureSummary(snapshot.sourceStatus)
      };
      const currentPool = snapshot.freshness && snapshot.freshness.available && snapshot.freshness.available.current && snapshot.coverage && snapshot.coverage.available === "yahoo" ? snapshot.available : [];
      if (currentPool.length) {
        input.available = currentPool;
        const report = await saveInSeasonReport(kv, profile.id, await withKeeperCosts(env, kv, originUrl, profile, input, (i) => analyzeFaab(i, profile)));
        outcome = { date: dateKey, ranAt: Date.now(), status: "created", reportId: report.id, count: report.recommendations.length, source: "yahoo", poolKind: snapshot.freshness.available.kind || "available" };
        if (state.emailEnabled) {
          try {
            report.email = await emailInSeasonReport(env, state.emailTo, report);
          } catch (e) {
            report.email = { sent: false, reason: e.message };
            outcome.emailError = e.message;
          }
          await kv.put(inSeasonReportKey(profile.id, report.id), JSON.stringify(report));
        }
      }
    } catch (e) {
      input.dataSyncError = e.message;
      outcome = { date: dateKey, ranAt: Date.now(), status: "failed", reason: e.message };
    }
    console.log({ event: "scheduled_faab", leagueId: profile.id, ...outcome });
    await kv.put(inSeasonStateKey(profile.id), JSON.stringify({
      ...state,
      remainingBudget: input.remainingBudget ?? state.remainingBudget,
      competitorBudgets: input.competitorBudgets || state.competitorBudgets || [],
      dataSyncedAt: input.dataSyncedAt || state.dataSyncedAt,
      dataCoverage: input.dataCoverage || state.dataCoverage,
      dataFreshness: input.dataFreshness || state.dataFreshness,
      dataSourceStatus: input.dataSourceStatus || state.dataSourceStatus,
      dataSyncError: input.dataSyncError || "",
      lastScheduledAttemptDate: dateKey,
      lastScheduledDate: outcome.status === "created" ? dateKey : state.lastScheduledDate,
      lastScheduledRun: outcome
    }));
  }
}
__name(runScheduledFaab, "runScheduledFaab");

async function runScheduledSportsWaivers(env, date) {
  if (!env.MOCKS) return;
  const local = pacificParts(date);
  if (local.weekday !== 'Sun' || Number(local.hour) !== 9) return;
  const kv=env.MOCKS, list=await kv.list({prefix:'league:'});
  for(const key of list.keys){
    const profile=await kv.get(key.name,{type:'json'});
    if(!profile||!['nhl','nba'].includes(profile.sport))continue;
    const state=await kv.get(inSeasonStateKey(profile.id),{type:'json'})||{};
    // Sunday planning is explicitly enabled per league; never inherit a legacy
    // Tuesday checkbox as authorization for a different scheduled job.
    if(!state.sportsScheduleEnabled)continue;
    const dateKey=localDate(date);
    if(state.lastSportsScheduledDate===dateKey)continue;
    let outcome;
    try{
      const snapshot=await syncLeagueSnapshot(env,kv,new URL(env.PUBLIC_ORIGIN||'https://aeo-draft-lab.hkeseyan.workers.dev'),profile);
      if(!snapshot.freshness?.available?.current||!snapshot.freshness?.roster?.current)throw new Error('Fresh roster and available-player pool required for Sunday planning.');
      const tagged=parseCsvObjects(state.rosterCsv||'');
      const roster=snapshot.roster.map(p=>{
        const tag=tagged.find(t=>t.name===p.name&&t.pos===p.pos);
        return tag?{...p,drop_class:tag.drop_class,drop_notes:tag.drop_notes,lineup_priority:tag.lineup_priority,start_dates:tag.start_dates}:p;
      });
      const input={...state,planningMode:'next_week',planStart:'',planEnd:'',gameScheduleCsv:'',rosterCsv:'',availableCsv:'',roster,available:snapshot.available};
      // Old add limits/effective dates are not reliable next-week state.
      input.acquisitionsRemaining=null; input.acquisitionsActiveFrom='';
      const window=planningWindow(input,date);
      input.gameSchedule=await fetchGameSchedule(kv,profile.sport,window,{env});
      const report=await saveInSeasonReport(kv,profile.id,await withKeeperCosts(env,kv,new URL(env.PUBLIC_ORIGIN||'https://aeo-draft-lab.hkeseyan.workers.dev'),profile,input,i=>analyzeScheduleWaivers(i,profile,parseCsvObjects,date)));
      outcome={status:'created',date:dateKey,reportId:report.id};
    }catch(e){outcome={status:'failed',date:dateKey,reason:e.message};}
    await kv.put(inSeasonStateKey(profile.id),JSON.stringify({...state,lastSportsScheduledRun:outcome,...(outcome.status==='created'?{lastSportsScheduledDate:dateKey}:{})}));
  }
}
// snapshot is null when the refresh itself failed; failure then says why.
async function runIrCheck(kv, profile, snapshot, failure) {
  const state = nextIrState(await kv.get(irCheckKey(profile.id), { type: "json" }), profile, snapshot, Date.now(), failure);
  await kv.put(irCheckKey(profile.id), JSON.stringify(state));
  console.log({ event: "ir_check", leagueId: profile.id, result: state.result, open: Object.keys(state.open).length });
  return state;
}
__name(runIrCheck, "runIrCheck");
async function refreshLeagueSettingsSnapshot(env, kv, originUrl, profile, { force = false, now = Date.now() } = {}) {
  const existing = await kv.get(settingsSnapshotKey(profile.id), { type: "json" });
  if (!force && existing && existing.checkedAt && now - existing.checkedAt < DEFAULT_SETTINGS_REFRESH_MS) {
    return existing;
  }
  const token = await getYahooAccessToken(env, kv, originUrl);
  if (!token) return existing || null;
  const key = await resolveYahooLeagueKey(token, profile);
  if (!/^\d+\.l\.\d+$/.test(key || "")) return existing || null;
  const raw = await yahooJson(token, `league/${key}/settings`);
  const summary = extractYahooSettingsSummary(raw);
  const hash = await sha256Hex(summary);
  const changes = existing?.summary ? diffLeagueSettings(existing.summary, summary, now) : [];
  if (existing && existing.hash === hash && !changes.length) {
    // Only refresh checkedAt once the 24h window expires, avoiding unnecessary
    // KV writes on every 4-hour cron.
    const touched = { ...existing, checkedAt: now };
    await kv.put(settingsSnapshotKey(profile.id), JSON.stringify(touched));
    return touched;
  }
  const nextRecord = {
    leagueId: profile.id,
    yahooLeagueKey: key,
    checkedAt: now,
    updatedAt: now,
    hash,
    summary,
    unacknowledgedChanges: [...changes, ...(existing?.unacknowledgedChanges || [])].slice(0, 25),
    changeHistory: [...changes, ...(existing?.changeHistory || [])].slice(0, 25)
  };
  await kv.put(settingsSnapshotKey(profile.id), JSON.stringify(nextRecord));
  if (changes.length) {
    console.log({ event: "league_settings_changed", leagueId: profile.id, count: changes.length });
  }
  return nextRecord;
}
__name(refreshLeagueSettingsSnapshot, "refreshLeagueSettingsSnapshot");
async function updateCoverageLedger(kv, profile, { snapshot = null, irState = null, settingsRecord = null, transactionScan = null, lineupAudit = null, lineupMode = undefined, failure = "", now = Date.now() } = {}) {
  const previous = await kv.get(coverageKey(profile.id), { type: "json" });
  const resolvedLineupMode = lineupMode !== undefined
    ? lineupMode
    : ((await kv.get(leagueSourceConfigKey(profile.id), { type: "json" }))?.lineupMode || null);
  const entry = buildCoverageEntry({
    profile,
    snapshot,
    irState,
    settingsRecord,
    transactionScan,
    lineupAudit,
    lineupMode: resolvedLineupMode,
    previousEntry: previous,
    now,
    failure
  });
  const contentHash = await coverageContentHash(entry);
  if (previous && previous.contentHash === contentHash) {
    return { entry: previous, written: false };
  }
  const stored = { ...entry, contentHash };
  await kv.put(coverageKey(profile.id), JSON.stringify(stored));
  return { entry: stored, written: true };
}
__name(updateCoverageLedger, "updateCoverageLedger");
async function runTransactionScan(env, kv, originUrl, profile, snapshot, { now = Date.now() } = {}) {
  const existing = await kv.get(txnScanKey(profile.id), { type: "json" });
  if (!snapshot?.sourceStatus?.yahoo?.ok || !snapshot.sourceStatus.yahoo.yahooLeagueKey) {
    return { state: existing || null, diff: null, written: false };
  }
  const token = await getYahooAccessToken(env, kv, originUrl);
  if (!token) return { state: existing || null, diff: null, written: false };
  const raw = await yahooJson(token, `league/${snapshot.sourceStatus.yahoo.yahooLeagueKey}/transactions;types=add,drop,trade,commish;count=50`);
  const txns = yahooTransactionRows(raw);
  const { nextState, diff } = diffTransactions(existing, txns, snapshot.myTeam?.key || "", now);
  const contentHash = await txnScanContentHash(nextState);
  if (existing && existing.contentHash === contentHash) {
    return { state: { ...existing, scannedAt: now }, diff, written: false };
  }
  const stored = { ...nextState, contentHash };
  await kv.put(txnScanKey(profile.id), JSON.stringify(stored));
  return { state: stored, diff, written: true };
}
__name(runTransactionScan, "runTransactionScan");
async function yahooRosterForDate(token, teamKey, dateStr, sport = "nba") {
  const raw = await yahooJson(token, `team/${teamKey}/roster;date=${dateStr}`);
  return yahooPlayerRows(raw, "", sport);
}
__name(yahooRosterForDate, "yahooRosterForDate");
var ROSTER_STATS_SCHEMA_VERSION = 2;
async function refreshYahooRosterStats(env, kv, originUrl, profile, snapshot, settingsRecord, { maxAgeMs = 6 * 60 * 60 * 1000, now = Date.now() } = {}) {
  const sport = profile?.sport || "nba";
  const key = rosterStatsKey(profile.id);
  const existing = await kv.get(key, { type: "json" });
  if (existing && existing.schemaVersion === ROSTER_STATS_SCHEMA_VERSION && existing.fetchedAt && now - existing.fetchedAt < maxAgeMs) {
    return { stats: existing, written: false };
  }
  const leagueKey = snapshot?.sourceStatus?.yahoo?.yahooLeagueKey || profile?.yahooLeagueKey || "";
  if (!/^\d+\.l\.\d+$/.test(leagueKey)) return { stats: existing || null, written: false };
  const playerKeys = [...new Set(
    (Array.isArray(snapshot?.roster) ? snapshot.roster : [])
      .map((p) => String(p?.player_key || "").trim())
      .filter((k) => /^\d+\.p\.\d+$/.test(k))
  )].slice(0, 25);
  if (!playerKeys.length) return { stats: existing || null, written: false };

  const token = await getYahooAccessToken(env, kv, originUrl);
  if (!token) return { stats: existing || null, written: false };

  const statCategories = settingsRecord?.summary?.statCategories || [];
  const joined = playerKeys.join(",");
  const hasPerGame = (bucket) => Boolean(bucket && Object.values(bucket.byKey || {}).some((r) => r?.gp > 0 || Object.keys(r?.perGameStats || {}).length > 0));

  // Query Yahoo's top-level `players` resource first (includes stat_id "0" GP &
  // "2" MIN, which league-scoped endpoints omit when GP/MIN aren't scored).
  // Fall back to league-scoped `average_*` + totals merge if GP is still absent.
  const fetchWindow = async (type, avgType) => {
    let parsed = null;
    try {
      const raw = await yahooJson(token, `players;player_keys=${joined}/stats;type=${type}`);
      parsed = parseYahooPlayerStatsPayload(raw, { sport, statCategories });
    } catch (e) {
      console.error({ event: `yahoo_roster_stats_${type}_failed`, leagueId: profile.id, error: e.message });
    }
    if (!hasPerGame(parsed)) {
      try {
        const avgRaw = await yahooJson(token, `league/${leagueKey}/players;player_keys=${joined}/stats;type=${avgType}`);
        const avgParsed = parseYahooPlayerStatsPayload(avgRaw, { sport, statCategories, isAverage: true });
        parsed = mergeYahooStatBuckets(parsed, avgParsed);
      } catch (e) {
        console.error({ event: `yahoo_roster_stats_${avgType}_failed`, leagueId: profile.id, error: e.message });
      }
    }
    return parsed;
  };

  const season = (await fetchWindow("season", "average_season")) || existing?.season || null;
  const recent = (await fetchWindow("lastmonth", "average_lastmonth")) || existing?.recent || null;
  if (!season && !recent) return { stats: existing || null, written: false };

  const payload = { schemaVersion: ROSTER_STATS_SCHEMA_VERSION, leagueId: profile.id, leagueKey, sport, season, recent };
  const contentHash = await sha256Hex(payload);
  if (existing && existing.schemaVersion === ROSTER_STATS_SCHEMA_VERSION && existing.contentHash === contentHash) {
    return { stats: existing, written: false };
  }
  const stored = { ...payload, fetchedAt: now, contentHash };
  await kv.put(key, JSON.stringify(stored));
  return { stats: stored, written: true };
}
__name(refreshYahooRosterStats, "refreshYahooRosterStats");
// What each rostered basketball player adds in the roto categories still in
// play, against his own teammates: live season rates once he has ten games,
// else the league pool's projection. null when there is no category race.
async function rosterCategoryFit(kv, profile, roster) {
  if (profile.sport !== "nba" || !roster?.length) return null;
  try {
    const [rotoCurrent, live] = await Promise.all([
      kv.get(rotoCurrentKey(profile.id), { type: "json" }),
      kv.get(rosterStatsKey(profile.id), { type: "json" })
    ]);
    const contested = buildContestedNeeds(rotoCurrent, "nba", profile);
    if (!contested.length) return null;
    const pool = loadSportPool("nba", { playersCsv: profile.playersCsv, platformEligibility: profile.platformEligibility });
    const players = roster.map((p) => {
      const row = live?.season?.byKey?.[p.player_key || p.provider_player_id];
      const listed = SportConfig.findPlayer(pool, p.name, p.pos, "yahoo", PlayerPools);
      const perGameStats = row?.gp >= 10 ? row.perGameStats : listed && SportConfig.scaledStats("nba", listed, 1, SportConfig.statGames(listed));
      return { id: p.name, group: "player", priority: 0, perGameStats };
    }).filter((p) => p.perGameStats);
    const scores = CategoryFit.fitScores({ players }, SportConfig.rotoCategories("nba", profile), contested);
    return new Map(scores.map((s) => [s.playerId, s.categoryFitZ]));
  } catch {
    return null;
  }
}
__name(rosterCategoryFit, "rosterCategoryFit");
// Who on the synced roster is worth keeping, in a Yahoo keeper league, and why
// nobody could be judged when that is so: the drop list is then as it was.
async function snapshotKeeperHolds(env, kv, profile, roster, available) {
  const none = (note) => ({ holds: [], releases: {}, note });
  if (!env || !roster?.length || !isKeeperLeague(profile) || !(profile.yahooLeagueKey || profile.yahooLeagueId || profile.platform === "yahoo")) return none(null);
  try {
    const originUrl = new URL(env.PUBLIC_ORIGIN || "https://aeo-draft-lab.hkeseyan.workers.dev");
    const token = await getYahooAccessToken(env, kv, originUrl);
    if (!token) return none("Yahoo is not connected, so keeper value was not checked.");
    const key = await resolveYahooLeagueKey(token, profile);
    const advice = await yahooKeeperAdvice(token, kv, profile, key);
    const { valuer, note, ranks } = await yahooKeeperValues(kv, token, profile, key, advice);
    if (!valuer?.value) return none(`Keeper value was not checked. ${[note, ...(advice.summary.notes || [])].filter(Boolean).join(" ")}`.trim());
    const explain = [];
    const stance = await kv.get(stanceKey(profile.id), { type: "json" }) || "contending";
    // A player parked on IL can't be the drop, so he isn't one of the comparisons.
    const active = roster.filter((p) => !/^(IR|IL)/i.test(p.roster_slot || ""));
    const { holds, releases } = keeperHolds(active, advice, valuer, { ranks, stance, available, explain, fit: await rosterCategoryFit(kv, profile, active) });
    const priced = roster.some((p) => advice.player({ key: p.player_key || p.provider_player_id, pos: p.pos }));
    return { holds, releases, explain, stance, note: priced ? null : `Keeper value was not checked. ${(advice.summary.notes || []).join(" ")}`.trim() };
  } catch (e) {
    return none(`Keeper value was not checked (${e.message}).`);
  }
}
__name(snapshotKeeperHolds, "snapshotKeeperHolds");
async function computeWaiverOpportunitiesForLeague(kv, targetId, { limit = 15, now = Date.now(), requireProfile = false, env = null } = {}) {
  const profile = await kv.get(leagueProfileKey(targetId), { type: "json" });
  if (requireProfile && !profile) {
    throw new Error(`Draft Lab league profile not found for ${targetId}.`);
  }
  const resolvedProfile = profile || { id: targetId, name: targetId, sport: "nfl", platform: "yahoo" };
  const sport = resolvedProfile.sport || "nfl";
  const today = localDate(new Date(now));
  const [snapshot, settingsRecord, txnScan, irState, rotoCurrent, opinionsDoc, yahooRosterStats, nbaSeasonSnap, nhlSched7d, nhlSched3d] = await Promise.all([
    kv.get(leagueSnapshotKey(targetId), { type: "json" }),
    kv.get(settingsSnapshotKey(targetId), { type: "json" }),
    kv.get(txnScanKey(targetId), { type: "json" }),
    kv.get(irCheckKey(targetId), { type: "json" }),
    sport === "nba" || sport === "nhl" ? kv.get(rotoCurrentKey(targetId), { type: "json" }) : Promise.resolve(null),
    kv.get(opinionsKey(sport), { type: "json" }),
    sport === "nba" || sport === "nhl" ? kv.get(rosterStatsKey(targetId), { type: "json" }) : Promise.resolve(null),
    sport === "nba" ? kv.get(nbaSeasonKey(currentNbaSeason(new Date(now))), { type: "json" }) : Promise.resolve(null),
    sport === "nhl" ? kv.get(`waiver:schedule:nhl:${today}:${shiftDate(today, 6)}`, { type: "json" }) : Promise.resolve(null),
    sport === "nhl" ? kv.get(`waiver:schedule:nhl:${today}:${shiftDate(today, 2)}`, { type: "json" }) : Promise.resolve(null)
  ]);
  if (!snapshot && !txnScan) return null;
  const schedulesByTeam = sport === "nba"
    ? (nbaSeasonSnap?.teams || null)
    : (sport === "nhl" ? (nhlSched7d?.teams || nhlSched3d?.teams || null) : null);
  const keeping = await snapshotKeeperHolds(env, kv, resolvedProfile, snapshot?.roster, snapshot?.available);
  const report = evaluateWaiverOpportunities({
    leagueId: targetId,
    profile: resolvedProfile,
    snapshot,
    settingsRecord,
    txnScan,
    irState,
    rotoCurrent,
    schedulesByTeam,
    opinionsDoc,
    yahooRosterStats,
    keeperHolds: keeping.holds,
    holdReleases: keeping.releases,
    now,
    limit
  });
  return {
    ...report,
    ...(keeping.note && { keeperNote: keeping.note }),
    ...(keeping.explain?.length && { holdDetail: keeping.explain, teamStance: keeping.stance === "out" ? "rebuilding" : "contending" }),
    provenance: {
      readOnly: true,
      source: "kv:inseason_waiver_opportunities",
      rosterSyncedAt: snapshot?.syncedAt || null,
      txnScannedAt: txnScan?.scannedAt || null,
      hasRotoCurrent: Boolean(rotoCurrent?.teams?.length),
      hasSchedule: Boolean(schedulesByTeam),
      hasLiveYahooStats: Boolean(yahooRosterStats?.season?.count || yahooRosterStats?.recent?.count),
      yahooStatsFetchedAt: yahooRosterStats?.fetchedAt || null,
      generatedAt: now
    }
  };
}
__name(computeWaiverOpportunitiesForLeague, "computeWaiverOpportunitiesForLeague");
async function computeRotoStartWorthinessForLeague(kv, profile, roster, { settingsRecord = null, yahooRosterStats = undefined, now = Date.now() } = {}) {
  const sport = profile?.sport || "nba";
  const [rotoCurrent, opinionsDoc, nbaSeasonSnap, hashtagRos, hashtagStream14, hashtagBlend14, cachedYahooStats] = await Promise.all([
    kv.get(rotoCurrentKey(profile.id), { type: "json" }),
    kv.get(opinionsKey(sport), { type: "json" }),
    sport === "nba" ? kv.get(nbaSeasonKey(currentNbaSeason(new Date(now))), { type: "json" }) : Promise.resolve(null),
    sport === "nba" ? kv.get(hashtagRosKey("ros"), { type: "json" }) : Promise.resolve(null),
    sport === "nba" ? kv.get(hashtagRosKey("stream14"), { type: "json" }) : Promise.resolve(null),
    sport === "nba" ? kv.get(hashtagRosKey("blend14"), { type: "json" }) : Promise.resolve(null),
    yahooRosterStats !== undefined ? Promise.resolve(yahooRosterStats) : kv.get(rosterStatsKey(profile.id), { type: "json" })
  ]);
  const liveStarters = (!profile?.starters || !Object.keys(profile.starters).length)
    ? starterCountsFromSettings(settingsRecord?.summary?.rosterPositions, sport)
    : null;
  const liveMaxGp = Number(settingsRecord?.summary?.rules?.max_games_played);
  const effectiveProfile = {
    ...profile,
    sport,
    ...(liveStarters ? { starters: liveStarters } : {}),
    ...(profile?.maxGamesPlayed == null && profile?.gamesCap == null && liveMaxGp > 0 ? { maxGamesPlayed: liveMaxGp } : {})
  };
  const playerPool = loadSportPool(sport, {
    playersCsv: effectiveProfile.playersCsv,
    platformEligibility: effectiveProfile.platformEligibility
  });
  const schedulesByTeam = nbaSeasonSnap?.teams && typeof nbaSeasonSnap.teams === "object" ? nbaSeasonSnap.teams : null;
  const recentFormByPlayer = deriveRecentFormFromHashtag(hashtagRos, hashtagStream14 || hashtagBlend14);
  const result = evaluateRotoRosterWorthiness({
    roster: Array.isArray(roster) ? roster : [],
    profile: effectiveProfile,
    rotoCurrent,
    schedulesByTeam,
    playerPool,
    recentFormByPlayer,
    yahooRosterStats: cachedYahooStats || null,
    opinionsDoc,
    now
  });
  return {
    result,
    meta: {
      hasRotoCurrent: Boolean(rotoCurrent?.teams?.length),
      rotoCurrentFetchedAt: rotoCurrent?.fetchedAt || null,
      hasSchedule: Boolean(schedulesByTeam),
      hasRecentForm: Boolean((recentFormByPlayer && Object.keys(recentFormByPlayer).length) || cachedYahooStats?.recent?.count || cachedYahooStats?.season?.count),
      hasLiveYahooStats: Boolean(cachedYahooStats?.season?.count || cachedYahooStats?.recent?.count),
      yahooStatsFetchedAt: cachedYahooStats?.fetchedAt || null,
      hasOpinions: Boolean(opinionsDoc && Object.keys(opinionsDoc.records || {}).length)
    }
  };
}
__name(computeRotoStartWorthinessForLeague, "computeRotoStartWorthinessForLeague");
async function runLineupAudit(env, kv, originUrl, profile, snapshot, txnScanState, { now = Date.now() } = {}) {
  const existing = await kv.get(lineupAuditKey(profile.id), { type: "json" });
  if (!snapshot?.sourceStatus?.yahoo?.ok || !snapshot?.myTeam?.key) {
    return { audit: existing || null, written: false };
  }
  const settingsRecord = await kv.get(settingsSnapshotKey(profile.id), { type: "json" });
  const sourceCfg = await kv.get(leagueSourceConfigKey(profile.id), { type: "json" }) || {};
  const lineupMode = sourceCfg.lineupMode || null;
  const sport = profile.sport || "nfl";
  const today = localDate(new Date(now));
  const rostersByDate = {};
  const schedulesByDate = {};
  if (sport === "nba" || sport === "nhl") {
    const token = await getYahooAccessToken(env, kv, originUrl);
    if (!token) return { audit: existing || null, written: false };
    const dates = [today, shiftDate(today, 1), shiftDate(today, 2)];
    for (const dateStr of dates) {
      try {
        rostersByDate[dateStr] = await yahooRosterForDate(token, snapshot.myTeam.key, dateStr, sport);
      } catch (e) {
        if (dateStr === today && Array.isArray(snapshot.roster) && snapshot.roster.length) {
          rostersByDate[dateStr] = snapshot.roster;
        }
      }
    }
    try {
      const sched = await fetchGameSchedule(kv, sport, { start: dates[0], end: dates[2], days: dates }, { env });
      for (const dateStr of dates) {
        const playing = [];
        for (const [teamCode, teamDates] of Object.entries(sched.teams || {})) {
          if (Array.isArray(teamDates) && teamDates.includes(dateStr)) playing.push(teamCode);
        }
        schedulesByDate[dateStr] = playing;
      }
    } catch (e) {
      console.error({ event: "lineup_audit_schedule_failed", leagueId: profile.id, sport, error: e.message });
      // Fallback only if fetchGameSchedule() (BALLDONTLIE primary since PR #148,
      // api-web.nhle.com for NHL) fails or returns incomplete data. Uses date-exact
      // NBA scoreboard (3 cached calls, local slate date without UTC midnight shift);
      // fail closed on error. Per docs/ESPN_AUDIT.md, replace/retire once BALLDONTLIE
      // reliability is verified across full season cadence.
      if (sport === "nba") {
        await Promise.all(dates.map(async (dateStr) => {
          const cacheKey = `nba:daysched:${dateStr}`;
          let playing = await kv.get(cacheKey, { type: "json" });
          if (!Array.isArray(playing)) {
            try {
              const compact = dateStr.replace(/-/g, "");
              const r = await fetch(`https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?dates=${compact}`, { headers: { "User-Agent": NBA_UA } });
              if (!r.ok) return;
              const data = await r.json();
              const teams = new Set();
              for (const ev of data?.events || []) {
                for (const comp of ev?.competitions || []) {
                  for (const c of comp?.competitors || []) {
                    const ab = String(c?.team?.abbreviation || "").trim().toUpperCase();
                    if (ab) teams.add(ab);
                  }
                }
              }
              playing = [...teams];
              await kv.put(cacheKey, JSON.stringify(playing), { expirationTtl: 6 * 60 * 60 });
            } catch {
              return;
            }
          }
          schedulesByDate[dateStr] = playing;
        }));
      }
    }
  } else {
    rostersByDate[today] = Array.isArray(snapshot.roster) ? snapshot.roster : [];
  }
  const cutoffTs = existing?.auditedAt
    ? Math.floor((existing.auditedAt - 60 * 1000) / 1000)
    : Math.floor((now - 24 * 60 * 60 * 1000) / 1000);
  const recentMyMoves = (txnScanState?.recentMyMoves || []).filter((m) => !m.timestamp || m.timestamp >= cutoffTs);
  let yahooStats = undefined;
  if (sport === "nba" || sport === "nhl") {
    const statsRoster = Array.isArray(rostersByDate[today]) && rostersByDate[today].length
      ? rostersByDate[today]
      : (Array.isArray(snapshot.roster) ? snapshot.roster : []);
    if (statsRoster.length) {
      try {
        const statsRes = await refreshYahooRosterStats(env, kv, originUrl, profile, { ...snapshot, roster: statsRoster }, settingsRecord, { now });
        yahooStats = statsRes?.stats || null;
      } catch (e) {
        console.error({ event: "yahoo_roster_stats_refresh_failed", leagueId: profile.id, error: e.message });
      }
    }
  }
  let startWorthiness = null;
  const shouldEvaluateRotoWorthiness =
    (sport === "nba" || sport === "nhl") &&
    (profile.scoringMode === "roto" ||
      profile.gamesCap != null ||
      profile.maxGamesPlayed != null ||
      lineupMode?.ignoreIdleSwaps === true);
  if (shouldEvaluateRotoWorthiness) {
    try {
      const worthinessRoster = Array.isArray(rostersByDate[today]) && rostersByDate[today].length
        ? rostersByDate[today]
        : (Array.isArray(snapshot.roster) ? snapshot.roster : []);
      if (worthinessRoster.length) {
        const { result } = await computeRotoStartWorthinessForLeague(kv, profile, worthinessRoster, { settingsRecord, yahooRosterStats: yahooStats, now });
        startWorthiness = result;
      }
    } catch (e) {
      console.error({ event: "roto_start_worthiness_failed", leagueId: profile.id, sport, error: e.message });
      startWorthiness = null;
    }
  }
  const audit = auditMultiDayLineups({
    rostersByDate,
    schedulesByDate,
    profile,
    previousLineupsByDate: existing?.lineupsByDate || {},
    recentMyMoves,
    settingsRosterPositions: settingsRecord?.summary?.rosterPositions || null,
    lineupMode,
    startWorthiness,
    now
  });
  const contentHash = await lineupAuditContentHash(audit);
  if (existing && existing.contentHash === contentHash) {
    return { audit: { ...existing, auditedAt: now }, written: false };
  }
  const stored = { ...audit, contentHash };
  await kv.put(lineupAuditKey(profile.id), JSON.stringify(stored));
  return { audit: stored, written: true };
}
__name(runLineupAudit, "runLineupAudit");
const SLEEPER_PLAYERS_TTL_MS = 24 * 60 * 60 * 1e3;
const SLEEPER_INJURY_REFRESH_COOLDOWN_MS = 2 * 60 * 60 * 1e3;
const ESPN_NFL_INJURIES_TTL_SEC = 20 * 60;

async function loadEspnNflInjuriesCached(kv) {
  const cacheKey = "espn:injuries:nfl";
  try {
    const cached = await kv.get(cacheKey, { type: "json" });
    if (Array.isArray(cached?.players)) return cached.players;
    const players = await espnInjuries("nfl");
    await kv.put(cacheKey, JSON.stringify({ fetchedAt: new Date().toISOString(), players }), { expirationTtl: ESPN_NFL_INJURIES_TTL_SEC });
    return players;
  } catch {
    return [];
  }
}
__name(loadEspnNflInjuriesCached, "loadEspnNflInjuriesCached");

async function loadSleeperPlayersCached(kv, sport = "nfl", { forceRefresh = false, now = Date.now() } = {}) {
  const cacheKey = sport === "nfl" ? "sleeper:players:cache" : `sleeper:players:${sport}:cache`;
  const tsKey = sport === "nfl" ? "sleeper:players:ts" : `sleeper:players:${sport}:ts`;
  let players = forceRefresh ? null : await kv.get(cacheKey, { type: "json" });
  const rawTs = await kv.get(tsKey);
  const parsedTs = rawTs == null ? NaN : Number(String(rawTs).replace(/^"|"$/g, ""));
  let cachedAt = Number.isFinite(parsedTs) ? parsedTs : 0;
  const stale = !cachedAt || now - cachedAt > SLEEPER_PLAYERS_TTL_MS;
  let refreshed = false;
  if (!players || stale) {
    const r = await fetch(`https://api.sleeper.app/v1/players/${encodeURIComponent(sport)}`);
    if (!r.ok) throw new Error(`Sleeper players HTTP ${r.status}`);
    players = await r.json();
    cachedAt = now;
    refreshed = true;
    await kv.put(cacheKey, JSON.stringify(players));
    await kv.put(tsKey, String(cachedAt));
  }
  return { players, cachedAt, refreshed };
}
__name(loadSleeperPlayersCached, "loadSleeperPlayersCached");
async function syncSleeperInseason(kv, profile, { now = Date.now(), forceSettings = false } = {}) {
  const sid = String(profile?.sleeperLeagueId || "").trim();
  if (!sid) return { snapshot: null, settingsRecord: null, txnScan: null, lineupAudit: null, failure: "Missing sleeperLeagueId." };
  const sport = profile?.sport || "nfl";
  const [stateRes, leagueRes, usersRes, rostersRes, addTrendRes, dropTrendRes] = await Promise.all([
    fetch(`https://api.sleeper.app/v1/state/${encodeURIComponent(sport)}`),
    fetch(`https://api.sleeper.app/v1/league/${encodeURIComponent(sid)}`),
    fetch(`https://api.sleeper.app/v1/league/${encodeURIComponent(sid)}/users`),
    fetch(`https://api.sleeper.app/v1/league/${encodeURIComponent(sid)}/rosters`),
    fetch(`https://api.sleeper.app/v1/players/${encodeURIComponent(sport)}/trending/add?lookback_hours=24&limit=50`).catch(() => null),
    fetch(`https://api.sleeper.app/v1/players/${encodeURIComponent(sport)}/trending/drop?lookback_hours=24&limit=50`).catch(() => null)
  ]);
  if (!leagueRes.ok) throw new Error(`Sleeper league HTTP ${leagueRes.status}`);
  const league = await leagueRes.json();
  const users = usersRes.ok ? await usersRes.json() : [];
  const rosters = rostersRes.ok ? await rostersRes.json() : [];
  const state = stateRes.ok ? await stateRes.json() : null;
  const trendingAdds = addTrendRes && addTrendRes.ok ? await addTrendRes.json().catch(() => null) : null;
  const trendingDrops = dropTrendRes && dropTrendRes.ok ? await dropTrendRes.json().catch(() => null) : null;
  let { players: playersById, cachedAt } = await loadSleeperPlayersCached(kv, sport, { now });

  let snapshot = normalizeSleeperRosterSnapshot({
    leagueId: profile.id,
    league,
    users,
    rosters,
    playersById,
    meOwner: profile.meOwner || "",
    trendingAdds,
    trendingDrops,
    now
  });

  // If the 24h Sleeper player dictionary is >= 2h old, cross-check our active starters
  // and IR-slotted players against ESPN's lightweight NFL injury feed (20m KV cache).
  // When ESPN shows a newer status (e.g. Questionable -> Out), perform one bounded
  // refresh of Sleeper's dictionary so Sleeper IR locks & OUT starters stay current.
  if (sport === "nfl" && snapshot.sourceStatus?.sleeper?.ok && now - cachedAt >= SLEEPER_INJURY_REFRESH_COOLDOWN_MS) {
    const espnNfl = await loadEspnNflInjuriesCached(kv);
    const mismatches = findSleeperInjuryMismatches(snapshot.roster, espnNfl);
    if (mismatches.length > 0) {
      try {
        const refreshed = await loadSleeperPlayersCached(kv, sport, { forceRefresh: true, now });
        playersById = refreshed.players;
        snapshot = normalizeSleeperRosterSnapshot({
          leagueId: profile.id,
          league,
          users,
          rosters,
          playersById,
          meOwner: profile.meOwner || "",
          trendingAdds,
          trendingDrops,
          now
        });
      } catch {
        // Keep existing cached snapshot if Sleeper /players refresh transiently fails.
      }
    }
  }

  await kv.put(leagueSnapshotKey(profile.id), JSON.stringify(snapshot));

  // Settings baseline & commissioner change diff (24h TTL unless forced).
  let settingsRecord = await kv.get(settingsSnapshotKey(profile.id), { type: "json" });
  const settingsStale = forceSettings || !settingsRecord?.checkedAt || now - settingsRecord.checkedAt > DEFAULT_SETTINGS_REFRESH_MS;
  if (settingsStale) {
    const summary = extractSleeperSettingsSummary(league);
    const hash = await sha256Hex(summary);
    const prevSummary = settingsRecord?.summary || null;
    const changes = prevSummary && settingsRecord?.hash !== hash ? diffLeagueSettings(prevSummary, summary, now) : [];
    settingsRecord = {
      leagueId: profile.id,
      checkedAt: now,
      hash,
      summary,
      unacknowledgedChanges: [...changes, ...(settingsRecord?.unacknowledgedChanges || [])].slice(0, 50),
      changeHistory: [...changes, ...(settingsRecord?.changeHistory || [])].slice(0, 50),
      manualIlEligibleStatuses: settingsRecord?.manualIlEligibleStatuses || "",
      manualIlNote: settingsRecord?.manualIlNote || "",
      manualIlUpdatedAt: settingsRecord?.manualIlUpdatedAt || null
    };
    await kv.put(settingsSnapshotKey(profile.id), JSON.stringify(settingsRecord));
  }

  // Transactions (current week + previous week) through shared diffTransactions().
  const week = Number(state?.week || league?.settings?.leg || 1);
  const weeks = week > 1 ? [week, week - 1] : [week];
  const rawTxns = [];
  for (const w of weeks) {
    const r = await fetch(`https://api.sleeper.app/v1/league/${encodeURIComponent(sid)}/transactions/${w}`);
    if (r.ok) {
      const list = await r.json();
      if (Array.isArray(list)) rawTxns.push(...list);
    }
  }
  const normalizedTxns = normalizeSleeperTransactions(rawTxns, playersById);
  const existingTxn = await kv.get(txnScanKey(profile.id), { type: "json" });
  const { nextState: nextTxn } = diffTransactions(existingTxn, normalizedTxns, snapshot.myTeam?.key || "", now);
  const txnHash = await txnScanContentHash(nextTxn);
  let txnScan = existingTxn;
  if (!existingTxn || existingTxn.contentHash !== txnHash) {
    txnScan = { ...nextTxn, contentHash: txnHash };
    await kv.put(txnScanKey(profile.id), JSON.stringify(txnScan));
  } else {
    txnScan = { ...existingTxn, scannedAt: now };
  }

  // Weekly NFL lineup audit using live Sleeper roster_positions (not stale imported placeholders).
  let lineupAudit = await kv.get(lineupAuditKey(profile.id), { type: "json" });
  if (snapshot.sourceStatus?.sleeper?.ok && snapshot.myTeam?.key) {
    const today = localDate(new Date(now));
    const cutoffTs = lineupAudit?.auditedAt
      ? Math.floor((lineupAudit.auditedAt - 60 * 1000) / 1000)
      : Math.floor((now - 24 * 60 * 60 * 1000) / 1000);
    const recentMyMoves = (txnScan?.recentMyMoves || []).filter((m) => !m.timestamp || m.timestamp >= cutoffTs);
    const sourceCfg = await kv.get(leagueSourceConfigKey(profile.id), { type: "json" }) || {};
    const audit = auditMultiDayLineups({
      rostersByDate: { [today]: snapshot.roster },
      schedulesByDate: {},
      profile: { ...profile, platform: "sleeper", starters: snapshot.starterCounts || profile.starters },
      previousLineupsByDate: lineupAudit?.lineupsByDate || {},
      recentMyMoves,
      currentWeek: week,
      settingsRosterPositions: settingsRecord?.summary?.rosterPositions || null,
      lineupMode: sourceCfg.lineupMode || null,
      now
    });
    const auditHash = await lineupAuditContentHash(audit);
    if (!lineupAudit || lineupAudit.contentHash !== auditHash) {
      lineupAudit = { ...audit, contentHash: auditHash };
      await kv.put(lineupAuditKey(profile.id), JSON.stringify(lineupAudit));
    } else {
      lineupAudit = { ...lineupAudit, auditedAt: now };
    }
  }

  // Sleeper stuck-IR check (Story 4: Sleeper blocks lineup changes & adds while an ineligible player sits in IR).
  let irState = await kv.get(irCheckKey(profile.id), { type: "json" });
  const nextIr = nextSleeperIrState(irState, { ...profile, platform: "sleeper" }, snapshot, settingsRecord?.summary, now);
  const irChanged = !irState || irState.result !== nextIr.result || JSON.stringify(irState.open || {}) !== JSON.stringify(nextIr.open || {});
  if (irChanged) {
    await kv.put(irCheckKey(profile.id), JSON.stringify(nextIr));
  }
  irState = nextIr;

  return { snapshot, irState, settingsRecord, txnScan, lineupAudit, failure: snapshot.sourceStatus?.sleeper?.ok ? "" : (snapshot.sourceStatus?.sleeper?.error || "") };
}
__name(syncSleeperInseason, "syncSleeperInseason");
async function syncFantraxInseason(env, kv, profile, { now = Date.now(), forceSettings = false } = {}) {
  const fxId = String(profile?.fantraxLeagueId || "").trim();
  if (!fxId) return { snapshot: null, settingsRecord: null, lineupAudit: null, failure: "Missing fantraxLeagueId." };
  const apiKey = await fantraxApiKeyFor(kv, env, fxId);
  if (!apiKey) {
    return {
      snapshot: null,
      settingsRecord: null,
      lineupAudit: null,
      failure: `No Fantrax API key configured for league ${fxId}.`
    };
  }
  const sport = String(profile?.sport || "nhl").toLowerCase();
  const sportUpper = sport.toUpperCase();
  const base = "https://www.fantrax.com/fxea/general";
  const fxHeaders = { "user-agent": FANTRAX_UA };
  const fxGet = async (endpoint, params) => {
    const r = await fetch(fantraxUrl(`${base}/${endpoint}`, params, apiKey), { headers: fxHeaders });
    if (r.status === 429) throw new Error("Fantrax rate limit hit (HTTP 429)");
    if (!r.ok) throw new Error(`Fantrax ${endpoint} returned HTTP ${r.status}`);
    return r.json();
  };

  const idsCacheKey = `fantrax:playerIds:${sportUpper}:cache`;
  const idsTsKey = `fantrax:playerIds:${sportUpper}:ts`;
  let playerIdsRaw = await kv.get(idsCacheKey, { type: "json" });
  const idsCachedAt = await kv.get(idsTsKey);
  const idsStale = !playerIdsRaw || !idsCachedAt || now - Number(idsCachedAt) > 24 * 60 * 60 * 1000;

  const [leagueInfo, teamRosters, freshIds, injuryLogDoc] = await Promise.all([
    fxGet("getLeagueInfo", { leagueId: fxId }),
    fxGet("getTeamRosters", { leagueId: fxId }),
    idsStale ? fxGet("getPlayerIds", { sport: sportUpper }).catch(() => null) : Promise.resolve(null),
    kv.get(INJURY_LOG_KEY, { type: "json" }).catch(() => null)
  ]);
  if (freshIds && !freshIds.error) {
    playerIdsRaw = freshIds;
    await kv.put(idsCacheKey, JSON.stringify(freshIds));
    await kv.put(idsTsKey, String(now));
  }

  const knownInjuryStatusByName = {};
  const sportInjuryPlayers = injuryLogDoc?.sports?.[sport]?.players || {};
  for (const row of Object.values(sportInjuryPlayers)) {
    const st = String(row?.status || "").trim();
    const nk = normPlayerKey(row?.name);
    if (nk && st && !knownInjuryStatusByName[nk]) knownInjuryStatusByName[nk] = st;
  }

  const snapshot = normalizeFantraxRosterSnapshot({
    leagueId: profile.id,
    fantraxLeagueId: fxId,
    leagueInfo,
    teamRosters,
    playerIdsRaw: playerIdsRaw || {},
    knownInjuryStatusByName,
    meOwner: profile.meOwner || "",
    fantraxTeamId: profile.fantraxTeamId || "",
    sport,
    profileStarters: profile.starters || null,
    now
  });
  await kv.put(leagueSnapshotKey(profile.id), JSON.stringify(snapshot));

  let settingsRecord = await kv.get(settingsSnapshotKey(profile.id), { type: "json" });
  const settingsStale = forceSettings || !settingsRecord?.checkedAt || now - settingsRecord.checkedAt > DEFAULT_SETTINGS_REFRESH_MS;
  if (settingsStale && snapshot.sourceStatus?.fantrax?.ok) {
    const summary = extractFantraxSettingsSummary(leagueInfo, sport);
    const hash = await sha256Hex(summary);
    const prevSummary = settingsRecord?.summary || null;
    const changes = prevSummary && settingsRecord?.hash !== hash ? diffLeagueSettings(prevSummary, summary, now) : [];
    settingsRecord = {
      leagueId: profile.id,
      checkedAt: now,
      hash,
      summary,
      unacknowledgedChanges: [...changes, ...(settingsRecord?.unacknowledgedChanges || [])].slice(0, 50),
      changeHistory: [...changes, ...(settingsRecord?.changeHistory || [])].slice(0, 50),
      manualIlEligibleStatuses: settingsRecord?.manualIlEligibleStatuses || "",
      manualIlNote: settingsRecord?.manualIlNote || "",
      manualIlUpdatedAt: settingsRecord?.manualIlUpdatedAt || null
    };
    await kv.put(settingsSnapshotKey(profile.id), JSON.stringify(settingsRecord));
  }

  let lineupAudit = await kv.get(lineupAuditKey(profile.id), { type: "json" });
  if (snapshot.sourceStatus?.fantrax?.ok && snapshot.myTeam?.key) {
    const week = fantraxScoringWeekDates(now);
    let schedulesByTeam = null;
    if (sport === "nba") {
      const nbaSeasonSnap = await kv.get(nbaSeasonKey(currentNbaSeason(new Date(now))), { type: "json" });
      schedulesByTeam = nbaSeasonSnap?.teams || null;
    } else if (sport === "nhl") {
      try {
        const sched = await fetchGameSchedule(kv, "nhl", { start: week.start, end: week.end, days: week.dates }, { env });
        schedulesByTeam = sched?.teams || null;
      } catch (e) {
        console.error({ event: "fantrax_nhl_schedule_failed", leagueId: profile.id, error: e.message });
      }
    }
    const audit = auditFantraxWeeklyLineup({
      snapshot,
      schedulesByTeam,
      profile,
      settingsRecord,
      now
    });
    const auditHash = await lineupAuditContentHash(audit);
    if (!lineupAudit || lineupAudit.contentHash !== auditHash) {
      lineupAudit = { ...audit, contentHash: auditHash };
      await kv.put(lineupAuditKey(profile.id), JSON.stringify(lineupAudit));
    } else {
      lineupAudit = { ...lineupAudit, auditedAt: now };
    }
  }

  return {
    snapshot,
    settingsRecord,
    lineupAudit,
    failure: snapshot.sourceStatus?.fantrax?.ok ? "" : (snapshot.sourceStatus?.fantrax?.error || "")
  };
}
__name(syncFantraxInseason, "syncFantraxInseason");
function yahooTransactionRows(raw) {
  return collectYahooEntityNodes(raw, "transaction").map((node) => {
    // Players hang off the same node, so read the transaction's own fields from
    // a copy without them.
    const own = flattenYahooMeta(JSON.parse(JSON.stringify(node, (k, v) => k === "players" ? void 0 : v)));
    const players = collectYahooEntityNodes(node, "player").map((playerNode) => {
      const p = flattenYahooMeta(playerNode);
      const move = collectYahooEntityNodes(playerNode, "transaction_data").map((v) => flattenYahooMeta(v))[0] || {};
      return { player_key: p.player_key || "", name: p.name || "", pos: p.display_position || "", team: p.editorial_team_abbr || "", type: move.type || "", source_type: move.source_type || "", source_team_key: move.source_team_key || "", destination_type: move.destination_type || "", destination_team_key: move.destination_team_key || "" };
    });
    return { transaction_key: own.transaction_key || "", type: own.type || "", status: own.status || "", timestamp: n(own.timestamp, 0), faab_bid: own.faab_bid ?? null, players };
  }).filter((t) => t.transaction_key);
}
__name(yahooTransactionRows, "yahooTransactionRows");
async function saveFootballCopy(env, kv, originUrl, profile, snapshot) {
  if (!snapshot.sourceStatus.yahoo || !snapshot.sourceStatus.yahoo.ok) return;
  let transactions = null;
  try {
    const raw = await yahooJson(await getYahooAccessToken(env, kv, originUrl), `league/${snapshot.sourceStatus.yahoo.yahooLeagueKey}/transactions;types=add,drop,trade,commish;count=50`);
    transactions = yahooTransactionRows(raw);
  } catch (e) {
    console.error({ event: "football_copy_transactions_failed", leagueId: profile.id, error: e.message });
  }
  const latest = await kv.get(footballCopyLatestKey(profile.id), { type: "json" }) || {};
  const next = await buildFootballCopy(profile, snapshot, transactions, latest.hashes);
  if (!next) return;
  const key = footballCopyKey(profile.id, next.copy.savedAt);
  await kv.put(key, JSON.stringify(next.copy));
  await kv.put(footballCopyLatestKey(profile.id), JSON.stringify({ key, hashes: next.hashes }));
}
__name(saveFootballCopy, "saveFootballCopy");
// One Yahoo request covers every team the connected account has in these sports.
async function runInjuryLog(env, date) {
  if (!env.MOCKS || !isInjuryLogTime(date)) return;
  const kv = env.MOCKS;
  const reads = {};
  let failure = "";
  try {
    const token = await getYahooAccessToken(env, kv, new URL(env.PUBLIC_ORIGIN || "https://aeo-draft-lab.hkeseyan.workers.dev"));
    if (!token) throw new Error("Yahoo account is not connected.");
    const raw = await yahooJson(token, `users;use_login=1/games;game_keys=${INJURY_LOG_SPORTS.join(",")}/teams/roster`);
    for (const node of collectYahooEntityNodes(raw, "game")) {
      const sport = (Array.isArray(node) ? node : [node]).map((v) => v && v.code).find(Boolean);
      if (INJURY_LOG_SPORTS.includes(sport)) reads[sport] = (reads[sport] || []).concat(yahooPlayerRows(node, "", sport));
    }
    if (!Object.values(reads).some((rows) => rows.length)) throw new Error("Yahoo returned no NBA or NHL players.");
  } catch (e) {
    failure = e.message;
    console.error({ event: "injury_log_failed", error: e.message });
  }
  const log = nextInjuryLog(await kv.get(INJURY_LOG_KEY, { type: "json" }), reads, date.getTime(), failure);
  await kv.put(INJURY_LOG_KEY, JSON.stringify(log));
  if (apnsConfigured(env)) {
    try {
      await dispatchScheduledMobilePush(env, kv, { source: "injury_log", injuryLog: log });
    } catch (e) {
      console.error({ event: "mobile_push_injury_log_failed", error: e.message });
    }
  }
}
__name(runInjuryLog, "runInjuryLog");
// Keeps every QB/PPR/TE-premium market combination current, a few per 15-minute
// tick so one run never makes many requests. One dated copy a day is kept.
// DynastyProcess, for Mine only: fetched once a day.
async function loadExpert(kv, now) {
  const store = await kv.get(EXPERT_KEY, { type: "json" }) || {};
  if (await refreshExpert(store, fetch, now)) await kv.put(EXPERT_KEY, JSON.stringify(store));
  return store;
}
async function runDynastyMarket(env, date) {
  if (!env.MOCKS) return;
  const kv = env.MOCKS;
  try {
    const now = date.getTime();
    await loadExpert(kv, now);
    const store = await kv.get(MARKET_KEY, { type: "json" }) || {};
    const due = dueMarketKeys(store, now, 3);
    if (!due.length) return;
    await refreshMarket(store, due, fetch, now);
    const today = date.toISOString().slice(0, 10);
    if (store.historyDate !== today && MARKET_GRID.every((c) => now - (store.combos[marketKey(c)]?.fetchedAt || 0) < 86400000)) {
      store.historyDate = today;
      await kv.put(marketHistoryKey(today), JSON.stringify(store));
    }
    await kv.put(MARKET_KEY, JSON.stringify(store));
  } catch (e) {
    console.error({ event: "dynasty_market_failed", error: e.message });
  }
}
async function dynastyBoard(kv, sleeperLeagueId) {
  const read = async (path) => {
    const res = await fetch(`https://api.sleeper.app/v1/league/${sleeperLeagueId}${path}`);
    if (!res.ok) throw new Error(`Sleeper returned ${res.status}`);
    return res.json();
  };
  const [league, rosters, users, traded] = await Promise.all([read(""), read("/rosters"), read("/users"), read("/traded_picks")]);
  if (!league?.scoring_settings || !Array.isArray(rosters)) throw new Error("Sleeper league not found.");
  const store = await kv.get(MARKET_KEY, { type: "json" }) || {};
  const key = marketKey(settingsFromSleeper(league));
  const now = Date.now();
  // Before the schedule has reached this combination, or for another team count.
  if (!store.combos?.[key]?.values && now - (store.combos?.[key]?.attemptedAt || 0) >= 3 * 60 * 60 * 1000) {
    await refreshMarket(store, [key], fetch, now);
    await kv.put(MARKET_KEY, JSON.stringify(store));
  }
  const adjust = await kv.get(DYNASTY_ADJUST_KEY, { type: "json" }) || {};
  const expert = await loadExpert(kv, now);
  return buildDynastyBoard({ league, rosters, users, traded, store, production: NFL_PRODUCTION, adjust, expert });
}
// The user's own percentage adjustment per player, shared by every league.
const DYNASTY_ADJUST_KEY = "dynasty:adjust";
async function loadCoverageOverview(kv) {
  const covList = await kv.list({ prefix: "coverage:" });
  const entriesById = new Map();
  const resolvedIds = new Set();
  for (const k of covList.keys) {
    const rec = await kv.get(k.name, { type: "json" });
    if (rec && rec.leagueId) entriesById.set(rec.leagueId, rec);
  }
  for (const pid of PILOT_LEAGUES) {
    if (entriesById.has(pid)) continue;
    const [profileRaw, snapshot, irState, settingsRecord, txnScan, lineupAudit, sourceCfg] = await Promise.all([
      kv.get(leagueProfileKey(pid), { type: "json" }),
      kv.get(leagueSnapshotKey(pid), { type: "json" }),
      kv.get(irCheckKey(pid), { type: "json" }),
      kv.get(settingsSnapshotKey(pid), { type: "json" }),
      kv.get(txnScanKey(pid), { type: "json" }),
      kv.get(lineupAuditKey(pid), { type: "json" }),
      kv.get(leagueSourceConfigKey(pid), { type: "json" })
    ]);
    const profile = profileRaw || { id: pid, name: pid, platform: "yahoo" };
    const archiveOnly = Boolean(sourceCfg?.archiveOnly || profile?.monitoringMode === "archive_only");
    const monitoringMode = profile?.monitoringMode || (archiveOnly ? "archive_only" : undefined);
    entriesById.set(pid, {
      ...buildCoverageEntry({ profile, snapshot, irState, settingsRecord, transactionScan: txnScan, lineupAudit, lineupMode: sourceCfg?.lineupMode || null }),
      archiveOnly,
      ...(monitoringMode ? { monitoringMode } : {})
    });
    resolvedIds.add(pid);
  }
  const enriched = await Promise.all([...entriesById.values()].map(async (entry) => {
    if (resolvedIds.has(entry.leagueId)) return entry;
    const [sourceCfg, profile] = await Promise.all([
      kv.get(leagueSourceConfigKey(entry.leagueId), { type: "json" }),
      kv.get(leagueProfileKey(entry.leagueId), { type: "json" })
    ]);
    const archiveOnly = Boolean(sourceCfg?.archiveOnly || profile?.monitoringMode === "archive_only");
    const monitoringMode = profile?.monitoringMode || (archiveOnly ? "archive_only" : undefined);
    return {
      ...entry,
      archiveOnly,
      ...(monitoringMode ? { monitoringMode } : {})
    };
  }));
  return summarizeCoverage(enriched);
}
__name(loadCoverageOverview, "loadCoverageOverview");
async function buildCurrentDailyBriefing(kv) {
  const [coverageSummary, nflOpinions, nbaOpinions, nhlOpinions] = await Promise.all([
    loadCoverageOverview(kv),
    kv.get(opinionsKey("nfl"), { type: "json" }),
    kv.get(opinionsKey("nba"), { type: "json" }),
    kv.get(opinionsKey("nhl"), { type: "json" })
  ]);
  const opinionsBySport = {
    ...(nflOpinions ? { nfl: nflOpinions } : {}),
    ...(nbaOpinions ? { nba: nbaOpinions } : {}),
    ...(nhlOpinions ? { nhl: nhlOpinions } : {})
  };
  const txnScansByLeague = {};
  const rosterStatsByLeague = {};
  const activeEntries = coverageSummary.leagues.filter(
    (entry) => !(entry.archiveOnly || entry.monitoringMode === "archive_only")
  );
  await Promise.all(activeEntries.map(async (entry) => {
    const sport = String(entry.sport || "nfl").toLowerCase();
    const [scan, stats] = await Promise.all([
      kv.get(txnScanKey(entry.leagueId), { type: "json" }),
      sport === "nba" || sport === "nhl" ? kv.get(rosterStatsKey(entry.leagueId), { type: "json" }) : Promise.resolve(null)
    ]);
    if (scan) txnScansByLeague[entry.leagueId] = scan;
    if (stats) rosterStatsByLeague[entry.leagueId] = stats;
  }));
  return buildDailyBriefing({ coverageSummary, txnScansByLeague, opinionsBySport, rosterStatsByLeague });
}
__name(buildCurrentDailyBriefing, "buildCurrentDailyBriefing");
async function persistDailyBriefing(kv, now = Date.now(), slot = "morning") {
  const date = localDate(new Date(now));
  const brief = await buildCurrentDailyBriefing(kv);
  const contentHash = await briefContentHash(brief);
  const key = briefSlotKey(date, slot);
  const existing = await kv.get(key, { type: "json" });
  if (existing && existing.contentHash === contentHash) {
    return { date, slot, written: false, briefing: existing };
  }
  const stored = { date, slot, ...brief, contentHash };
  await kv.put(key, JSON.stringify(stored));
  const idxKey = slot === "night" ? `${date}:night` : date;
  const idx = await kv.get(BRIEF_INDEX_KEY, { type: "json" }) || [];
  const nextIdx = [
    { date: idxKey, slot, generatedAt: stored.generatedAt, counts: stored.coverage.counts, actionCount: stored.actionItems.length },
    ...idx.filter((r) => r && r.date !== idxKey)
  ].slice(0, MAX_SAVED_BRIEFINGS);
  await kv.put(BRIEF_INDEX_KEY, JSON.stringify(nextIdx));
  return { date, slot, written: true, briefing: stored };
}
__name(persistDailyBriefing, "persistDailyBriefing");
function safeToolProfile(profile) {
  return {
    id: profile.id,
    name: profile.name || profile.id,
    sport: profile.sport || "nfl",
    platform: profile.platform || "yahoo",
    scoringMode: profile.scoringMode || null,
    leagueType: profile.leagueType || null,
    draftType: profile.draftType || null,
    teams: profile.teams || null,
    irSlots: profile.irSlots || 0,
    lineupPeriod: profile.lineupPeriod || null,
    seasonEndDate: profile.seasonEndDate || null
  };
}
__name(safeToolProfile, "safeToolProfile");
async function toolLeagueSnapshot(kv, lg) {
  const profile = await kv.get(leagueProfileKey(lg), { type: "json" });
  if (!profile) throw new Error("League profile not found.");
  const safeProfile = safeToolProfile(profile);
  const [snapshot, coverage, settings, txnScan, irCheck, rotoCurrent, auctionResults] = await Promise.all([
    kv.get(leagueSnapshotKey(lg), { type: "json" }),
    kv.get(coverageKey(lg), { type: "json" }),
    kv.get(settingsSnapshotKey(lg), { type: "json" }),
    kv.get(txnScanKey(lg), { type: "json" }),
    kv.get(irCheckKey(lg), { type: "json" }),
    kv.get(rotoCurrentKey(lg), { type: "json" }),
    kv.get(auctionResultsKey(lg), { type: "json" })
  ]);
  return {
    tool: "league_snapshot",
    leagueId: lg,
    provenance: {
      snapshotAt: snapshot?.syncedAt || coverage?.checkedAt || null,
      source: snapshot?.coverage?.roster || safeProfile.platform,
      readOnly: true,
      assumptions: ["Cached KV snapshot only; never triggers live platform writes."]
    },
    data: {
      profile: safeProfile,
      coverage: coverage || null,
      snapshot: snapshot || null,
      irCheck: irCheck || null,
      settings: settings ? { checkedAt: settings.checkedAt, summary: settings.summary, manualIlEligibleStatuses: settings.manualIlEligibleStatuses || null, unacknowledgedChanges: settings.unacknowledgedChanges || [] } : null,
      transactions: txnScan || null,
      hasRotoCurrent: !!rotoCurrent,
      rotoCurrentFetchedAt: rotoCurrent?.fetchedAt || null,
      auctionResultsCount: auctionResults?.count || 0
    }
  };
}
__name(toolLeagueSnapshot, "toolLeagueSnapshot");
async function toolCategoryGapsFromCache(kv, lg, teamId) {
  const profile = await kv.get(leagueProfileKey(lg), { type: "json" });
  if (!profile) throw new Error("League profile not found.");
  if (!["nba", "nhl"].includes(profile.sport || "")) throw new Error("category_gaps supports NBA and NHL roto leagues.");
  const current = await kv.get(rotoCurrentKey(lg), { type: "json" });
  if (!current?.teams?.length) throw new Error("No live Yahoo roto standings cached yet for this league (rotoCurrent).");
  const categories = SportConfig.rotoCategories(profile.sport, profile);
  const standings = RotoForecast.standings(current.teams, categories);
  const result = CategoryGaps.categoryGaps(standings, categories, teamId);
  if (!result) throw new Error("Target team not found in standings.");
  return {
    tool: "category_gaps",
    leagueId: lg,
    provenance: { snapshotAt: current.fetchedAt || null, source: "yahoo_roto_current", readOnly: true, assumptions: ["Computed directly from cached Yahoo season-to-date category totals."] },
    data: { ...result, closestOpportunities: CategoryGaps.closestOpportunities(result, 3), mostAtRisk: CategoryGaps.mostAtRisk(result, 3) }
  };
}
__name(toolCategoryGapsFromCache, "toolCategoryGapsFromCache");
async function toolRotoProgressionFromCache(kv, lg, teamId) {
  const profile = await kv.get(leagueProfileKey(lg), { type: "json" });
  if (!profile) throw new Error("League profile not found.");
  if (!["nba", "nhl"].includes(profile.sport || "")) throw new Error("roto_progression supports NBA and NHL roto leagues.");
  const now = Date.now();
  const asOfDate = localDate(new Date(now));
  const [current, snapshot, nbaSeasonSnap] = await Promise.all([
    kv.get(rotoCurrentKey(lg), { type: "json" }),
    kv.get(leagueSnapshotKey(lg), { type: "json" }),
    profile.sport === "nba" ? kv.get(nbaSeasonKey(currentNbaSeason(new Date(now))), { type: "json" }) : Promise.resolve(null)
  ]);
  if (!current?.teams?.length) throw new Error("No live Yahoo roto standings cached yet for this league (rotoCurrent).");
  const categories = SportConfig.rotoCategories(profile.sport, profile);
  const standings = RotoForecast.standings(current.teams, categories);
  const gapsResult = CategoryGaps.categoryGaps(standings, categories, teamId);
  if (!gapsResult) throw new Error("Target team not found in standings.");

  const resolvedTeamId = gapsResult.teamId || teamId;
  const targetStanding = standings.find((t) => resolvedTeamId ? t.id === resolvedTeamId : t.mine) || standings[0];
  const schedulesByTeam = nbaSeasonSnap?.teams && typeof nbaSeasonSnap.teams === "object" ? nbaSeasonSnap.teams : null;
  let enrichedStandings = standings;
  let fitScores = [];
  let hasProjectedRoster = false;

  try {
    const rawTeamsWithPlayers = current.teams.some((t) => Array.isArray(t.players) && t.players.length)
      ? current.teams
      : (Array.isArray(snapshot?.roster) && snapshot.roster.length && targetStanding?.mine
        ? [{
          id: targetStanding.id,
          name: targetStanding.name,
          mine: true,
          players: snapshot.roster.map((p) => ({
            name: p.name,
            pos: p.pos,
            team: p.team,
            status: p.injury_status || p.status || ""
          }))
        }]
        : null);
    if (rawTeamsWithPlayers) {
      const projected = projectServerRoto({
        league: profile,
        sportId: profile.sport,
        rawTeams: rawTeamsWithPlayers,
        schedulesByTeam,
        today: asOfDate
      });
      const projById = new Map((projected.teams || []).map((t) => [t.id, t]));
      enrichedStandings = standings.map((row) => {
        const proj = projById.get(row.id);
        return proj ? { ...row, usage: proj.usage || [], players: proj.players || [] } : row;
      });
      const enrichedTarget = enrichedStandings.find((t) => t.id === resolvedTeamId) || null;
      if (enrichedTarget?.players?.length) {
        hasProjectedRoster = true;
        const opps = CategoryGaps.closestOpportunities(gapsResult, 3);
        const risks = CategoryGaps.mostAtRisk(gapsResult, 3);
        const weights = new Map();
        opps.concat(risks).forEach((g) => weights.set(g.key, (weights.get(g.key) || 0) + 1));
        const contested = [...weights.entries()].map(([key, weight]) => ({ key, weight }));
        fitScores = CategoryFit.fitScores(enrichedTarget, categories, contested) || [];
      }
    }
  } catch {
    enrichedStandings = standings;
    fitScores = [];
    hasProjectedRoster = false;
  }

  const model = {
    teams: enrichedStandings,
    standings: enrichedStandings,
    categories,
    weekly: profile.lineupPeriod === "weekly",
    seasonEndDate: profile.seasonEndDate || null
  };
  const note = RotoProgression.buildWeeklyNote({
    model,
    teamId: resolvedTeamId,
    fitScores,
    gapsResult,
    asOfDate,
    seasonEndDate: profile.seasonEndDate || null
  });
  if (!note) throw new Error("Could not build roto progression note.");

  return {
    tool: "roto_progression",
    leagueId: lg,
    provenance: {
      snapshotAt: current.fetchedAt || null,
      source: "yahoo_roto_current",
      readOnly: true,
      assumptions: [
        hasProjectedRoster
          ? "Standings and gaps computed from cached Yahoo season-to-date totals; cap pacing, player buckets, and filler targets enriched via server roto projection."
          : "Computed directly from cached Yahoo season-to-date category totals."
      ]
    },
    data: note
  };
}
__name(toolRotoProgressionFromCache, "toolRotoProgressionFromCache");
async function toolTradePartnersFromCache(kv, lg, teamId, topN = 5) {
  const profile = await kv.get(leagueProfileKey(lg), { type: "json" });
  if (!profile) throw new Error("League profile not found.");
  if (!["nba", "nhl"].includes(profile.sport || "")) throw new Error("trade_partners supports NBA and NHL roto leagues.");
  const current = await kv.get(rotoCurrentKey(lg), { type: "json" });
  if (!current?.teams?.length) throw new Error("No live Yahoo roto standings cached yet for this league (rotoCurrent).");
  const categories = SportConfig.rotoCategories(profile.sport, profile);
  const standings = RotoForecast.standings(current.teams, categories);
  const partners = TradePartners.tradePartners(standings, categories, teamId, { topN });
  if (!partners) throw new Error("Target team not found in standings.");
  return {
    tool: "trade_partners",
    leagueId: lg,
    provenance: { snapshotAt: current.fetchedAt || null, source: "yahoo_roto_current", readOnly: true, assumptions: ["Computed directly from cached Yahoo season-to-date category totals."] },
    data: partners
  };
}
__name(toolTradePartnersFromCache, "toolTradePartnersFromCache");
async function toolAuctionReviewFromCache(kv, lg, topN = 5) {
  const profile = await kv.get(leagueProfileKey(lg), { type: "json" });
  if (!profile) throw new Error("League profile not found.");
  const cached = await kv.get(auctionResultsKey(lg), { type: "json" });
  const rawPurchases = (cached?.results || []).filter((r) => !r.keeper && r.cost != null).map((r) => ({ team: r.team, player: r.name, cost: r.cost }));
  if (!rawPurchases.length) throw new Error("No auction purchases found in cache.");
  return {
    tool: "auction_review",
    leagueId: lg,
    provenance: { snapshotAt: cached?.fetchedAt || null, source: "yahoo_auction_results", readOnly: true, assumptions: ["Unvalued players are explicitly excluded from surplus totals rather than assigned guessed values."] },
    data: AuctionReview.reviewAuction(rawPurchases, {}, { topN })
  };
}
__name(toolAuctionReviewFromCache, "toolAuctionReviewFromCache");
async function dispatchMobilePushForUser(env, kv, userId, {
  dryRun = false,
  force = false,
  ignoreQuietHours = false,
  coverageSummary = null,
  injuryLog = null,
  now = Date.now(),
  fetchImpl = fetch
} = {}) {
  const [devicesDoc, prefsDoc, sentState] = await Promise.all([
    kv.get(mobileDevicesKey(userId), { type: "json" }),
    kv.get(mobilePushPrefsKey(userId), { type: "json" }),
    kv.get(mobilePushStateKey(userId), { type: "json" })
  ]);
  const devices = Array.isArray(devicesDoc?.devices) ? devicesDoc.devices : [];
  const prefs = { ...DEFAULT_PUSH_PREFS, ...(prefsDoc || {}) };
  const summary = coverageSummary || await loadCoverageOverview(kv);
  const injLog = injuryLog !== undefined && injuryLog !== null ? injuryLog : await kv.get(INJURY_LOG_KEY, { type: "json" });
  const digest = await buildPushDigest({
    coverageSummary: summary,
    injuryLog: injLog,
    prefs,
    sentState: force ? null : sentState,
    now
  });
  const configured = apnsConfigured(env);
  if (dryRun || !configured || !devices.length || !digest.notifications.length || (digest.inQuietHours && !ignoreQuietHours)) {
    return {
      ok: true,
      dryRun: dryRun || !configured,
      apnsConfigured: configured,
      inQuietHours: digest.inQuietHours,
      deferredForQuietHours: digest.inQuietHours && !ignoreQuietHours && digest.notifications.length > 0,
      registeredDevices: devices.length,
      readyToSend: digest.notifications.length,
      sentCount: 0,
      failedCount: 0,
      alreadySentCount: digest.alreadySentCount,
      suppressedCount: digest.suppressedCount,
      suppressedReasons: digest.suppressedReasons,
      notifications: digest.notifications
    };
  }
  const jwt = await buildApnsJwt(env, Math.floor(now / 1e3));
  const bundleId = String(env.APNS_BUNDLE_ID || DEFAULT_BUNDLE_ID).trim();
  const badgeCount = (summary?.counts?.ACTION_REQUIRED || 0);
  const deliveredFingerprints = new Set();
  const deadTokenHashes = new Set();
  const results = [];
  let sentCount = 0;
  let failedCount = 0;
  for (const notif of digest.notifications) {
    let anyDelivered = false;
    for (const dev of devices) {
      if (deadTokenHashes.has(dev.tokenHash)) continue;
      const res = await sendApnsNotification({
        device: dev,
        notification: notif,
        jwt,
        bundleId,
        badgeCount,
        fetchImpl
      });
      results.push({ leagueId: notif.leagueId, tokenHash: dev.tokenHash, ...res });
      if (res.ok) {
        sentCount += 1;
        anyDelivered = true;
      } else {
        failedCount += 1;
        if (res.invalidToken) deadTokenHashes.add(dev.tokenHash);
      }
    }
    if (anyDelivered) deliveredFingerprints.add(notif.fingerprint);
  }
  if (deadTokenHashes.size > 0) {
    const remaining = devices.filter((d) => !deadTokenHashes.has(d.tokenHash));
    await kv.put(mobileDevicesKey(userId), JSON.stringify({ devices: remaining, updatedAt: now }));
  }
  if (deliveredFingerprints.size > 0) {
    const nextState = nextSentPushState(sentState, [...deliveredFingerprints], now);
    await kv.put(mobilePushStateKey(userId), JSON.stringify(nextState));
  }
  return {
    ok: true,
    dryRun: false,
    apnsConfigured: true,
    inQuietHours: digest.inQuietHours,
    deferredForQuietHours: false,
    registeredDevices: devices.length - deadTokenHashes.size,
    readyToSend: digest.notifications.length,
    sentCount,
    failedCount,
    prunedDevices: deadTokenHashes.size,
    alreadySentCount: digest.alreadySentCount,
    suppressedCount: digest.suppressedCount,
    suppressedReasons: digest.suppressedReasons,
    notifications: digest.notifications,
    results
  };
}
__name(dispatchMobilePushForUser, "dispatchMobilePushForUser");
async function dispatchScheduledMobilePush(env, kv, { source = "scheduled", injuryLog = null } = {}) {
  if (!apnsConfigured(env) || !kv) return { skipped: true, reason: "apns_not_configured" };
  const idx = await kv.get(USERS_INDEX, { type: "json" }) || [];
  const admins = idx.filter((u) => u && u.admin && u.id);
  if (!admins.length) return { skipped: true, reason: "no_admins" };
  const coverageSummary = await loadCoverageOverview(kv);
  const summaries = [];
  for (const admin of admins) {
    const res = await dispatchMobilePushForUser(env, kv, admin.id, {
      dryRun: false,
      coverageSummary,
      injuryLog
    });
    summaries.push({ userId: admin.id, source, sentCount: res.sentCount, readyToSend: res.readyToSend });
  }
  return { skipped: false, summaries };
}
__name(dispatchScheduledMobilePush, "dispatchScheduledMobilePush");
async function runScheduledLeagueRefresh(env) {
  if (!env.MOCKS) return;
  const kv = env.MOCKS;
  const list = await kv.list({ prefix: "league:" });
  const profiles = (await Promise.all(list.keys.map((k) => kv.get(k.name, { type: "json" })))).filter(Boolean);
  const originUrl = new URL(env.PUBLIC_ORIGIN || "https://aeo-draft-lab.hkeseyan.workers.dev");
  for (const profile of profiles) {
    const config = await kv.get(leagueSourceConfigKey(profile.id), { type: "json" }) || {};
    const isSleeper = profile.platform === "sleeper" || !!profile.sleeperLeagueId;
    const isPilotOrAudited = PILOT_LEAGUES.includes(profile.id) || config.lineupAuditEnabled === true;
    // A linked Sleeper football league is live without any further switch.
    const linkedSleeper = !!profile.sleeperLeagueId && String(profile.sport || "nfl") === "nfl" && !config.fantasyProsLeagueKey;
    if (isSleeper && config.enabled !== false && (isPilotOrAudited || linkedSleeper) && !(config.archiveOnly || profile.monitoringMode === "archive_only")) {
      let snapshot = null, irState = null, settingsRecord = null, txnScan = null, lineupAudit = null, failure = "";
      try {
        ({ snapshot, irState, settingsRecord, txnScan, lineupAudit, failure } = await syncSleeperInseason(kv, profile));
      } catch (e) {
        failure = e.message;
        console.error({ event: "sleeper_inseason_refresh_failed", leagueId: profile.id, error: e.message });
      }
      try {
        await updateCoverageLedger(kv, { ...profile, platform: "sleeper" }, { snapshot, irState, settingsRecord, transactionScan: txnScan, lineupAudit, failure });
      } catch (e) {
        console.error({ event: "coverage_ledger_failed", leagueId: profile.id, error: e.message });
      }
      continue;
    }
    const isFantrax = profile.platform === "fantrax" || !!profile.fantraxLeagueId;
    if (isFantrax && config.enabled !== false && isPilotOrAudited && !(config.archiveOnly || profile.monitoringMode === "archive_only")) {
      let snapshot = null, settingsRecord = null, lineupAudit = null, failure = "";
      try {
        ({ snapshot, settingsRecord, lineupAudit, failure } = await syncFantraxInseason(env, kv, profile));
      } catch (e) {
        failure = e.message;
        console.error({ event: "fantrax_inseason_refresh_failed", leagueId: profile.id, error: e.message });
      }
      try {
        await updateCoverageLedger(kv, { ...profile, platform: "fantrax" }, { snapshot, irState: null, settingsRecord, transactionScan: null, lineupAudit, failure });
      } catch (e) {
        console.error({ event: "coverage_ledger_failed", leagueId: profile.id, error: e.message });
      }
      continue;
    }
    if (config.enabled !== false && (config.fantasyProsLeagueKey || profile.yahooLeagueId || profile.yahooLeagueKey || profile.leagueType === "guillotine")) {
      let snapshot = null, failure = "";
      try {
        snapshot = await syncLeagueSnapshot(env, kv, originUrl, profile);
      } catch (e) {
        failure = e.message;
        console.error({ event: "scheduled_league_refresh_failed", leagueId: profile.id, error: e.message });
      }
      let irState = null;
      try {
        irState = await runIrCheck(kv, profile, snapshot, failure);
      } catch (e) {
        console.error({ event: "ir_check_failed", leagueId: profile.id, error: e.message });
      }
      let settingsRecord = await kv.get(settingsSnapshotKey(profile.id), { type: "json" });
      const isPilotOrAudited = PILOT_LEAGUES.includes(profile.id) || config.lineupAuditEnabled === true;
      if ((profile.platform === "yahoo" || profile.yahooLeagueId || profile.yahooLeagueKey) && (isPilotOrAudited || !settingsRecord)) {
        try {
          settingsRecord = await refreshLeagueSettingsSnapshot(env, kv, originUrl, profile);
        } catch (e) {
          console.error({ event: "league_settings_refresh_failed", leagueId: profile.id, error: e.message });
        }
      }
      let txnScan = await kv.get(txnScanKey(profile.id), { type: "json" });
      let lineupAudit = await kv.get(lineupAuditKey(profile.id), { type: "json" });
      const isArchiveOnly = Boolean(config.archiveOnly || profile.monitoringMode === "archive_only");
      if (snapshot && isPilotOrAudited && !isArchiveOnly && (profile.platform === "yahoo" || profile.yahooLeagueId || profile.yahooLeagueKey)) {
        try {
          const res = await runTransactionScan(env, kv, originUrl, profile, snapshot);
          if (res.state) txnScan = res.state;
        } catch (e) {
          console.error({ event: "txn_scan_failed", leagueId: profile.id, error: e.message });
        }
        try {
          const res = await runLineupAudit(env, kv, originUrl, profile, snapshot, txnScan);
          if (res.audit) lineupAudit = res.audit;
        } catch (e) {
          console.error({ event: "lineup_audit_failed", leagueId: profile.id, error: e.message });
        }
      }
      try {
        await updateCoverageLedger(kv, profile, { snapshot, irState, settingsRecord, transactionScan: txnScan, lineupAudit, failure });
      } catch (e) {
        console.error({ event: "coverage_ledger_failed", leagueId: profile.id, error: e.message });
      }
      if (snapshot && (profile.sport || "nfl") === "nfl") {
        try {
          await saveFootballCopy(env, kv, originUrl, profile, snapshot);
        } catch (e) {
          console.error({ event: "football_copy_failed", leagueId: profile.id, error: e.message });
        }
      }
    }
    // A real auction's prices are a one-time historical fact once the draft is
    // complete, not an in-season data source -- cached independently of the
    // FAAB/waiver source config above so it never needs a manual admin sync.
    if (profile.platform === "yahoo" && profile.draftType === "auction" && (profile.yahooLeagueKey || profile.yahooLeagueId)) {
      try {
        const payload = await yahooDraftResultsSnapshot(env, kv, originUrl, profile);
        const { fetchedAt, syncedAt, updatedAt, ...stable } = payload || {};
        const hash = await sha256Hex(stable);
        const prev = await kv.get(auctionResultsKey(profile.id), { type: "json" });
        if (!prev || prev._contentHash !== hash) {
          await kv.put(auctionResultsKey(profile.id), JSON.stringify({ ...payload, _contentHash: hash }));
        }
      } catch (e) {
        console.error({ event: "scheduled_auction_results_failed", leagueId: profile.id, error: e.message });
      }
    }
    // Season-to-date roto standings for the Distance-from-Competition chart's
    // "Current" mode - same cached-read / scheduled-write split as auction results.
    if (profile.platform === "yahoo" && profile.scoringMode === "roto" && (profile.yahooLeagueKey || profile.yahooLeagueId)) {
      try {
        const payload = await yahooRotoCurrentSnapshot(env, kv, originUrl, profile);
        const { fetchedAt, syncedAt, updatedAt, ...stable } = payload || {};
        const hash = await sha256Hex(stable);
        const prev = await kv.get(rotoCurrentKey(profile.id), { type: "json" });
        if (!prev || prev._contentHash !== hash) {
          await kv.put(rotoCurrentKey(profile.id), JSON.stringify({ ...payload, _contentHash: hash }));
        }
      } catch (e) {
        console.error({ event: "scheduled_roto_current_failed", leagueId: profile.id, error: e.message });
      }
    }
  }
  try {
    const nowMs = Date.now();
    const emailCfg = await kv.get(BRIEF_EMAIL_CONFIG_KEY, { type: "json" });
    const decision = shouldSendBriefingEmail(emailCfg, nowMs);
    const activeSlot = decision.slot === "night" ? "night" : "morning";
    const saved = await persistDailyBriefing(kv, nowMs, activeSlot);
    if (decision.send && emailCfg?.to && saved?.briefing) {
      const actions = (saved.briefing.actionItems || []).length;
      const slotTag = decision.slot === "night" ? " Nightly" : "";
      const subject = `AEO Draft Lab${slotTag} Briefing (${decision.date})${actions ? ` — ${actions} action item${actions === 1 ? "" : "s"}` : " — all clear"}`;
      const sent = await sendEmail(env, emailCfg.to, { subject, html: briefingEmailHtml(saved.briefing) });
      if (sent.sent) {
        const patch = decision.slot === "night"
          ? { lastSentNightDate: decision.date, lastSentAt: nowMs }
          : { lastSentDate: decision.date, lastSentMorningDate: decision.date, lastSentAt: nowMs };
        await kv.put(BRIEF_EMAIL_CONFIG_KEY, JSON.stringify({ ...emailCfg, ...patch }));
      }
    }
  } catch (e) {
    console.error({ event: "daily_briefing_persist_failed", error: e.message });
  }
  try {
    const refresh = await advanceNbaSeasonRefresh(kv, { key: env.BALLDONTLIE_API_KEY, maxPages: 4 });
    if (refresh.status !== "fresh") console.log({ event: "nba_schedule_refresh", ...refresh });
  } catch (e) {
    console.error({ event: "nba_schedule_refresh_failed", error: e.message });
  }
  if (apnsConfigured(env)) {
    try {
      await dispatchScheduledMobilePush(env, kv, { source: "league_refresh" });
    } catch (e) {
      console.error({ event: "mobile_push_refresh_failed", error: e.message });
    }
  }
}
__name(runScheduledLeagueRefresh, "runScheduledLeagueRefresh");
// ---------- NBA PRESEASON PROJECTION SOURCES ----------
// Each returns raw SEASON-TOTAL stat lines: {name, team, pos, gp, min, pts, reb,
// ast, stl, blk, to, tpm, fgm?, fga?, ftm?, fta?}. League scoring and the blend
// weights belong to the browser, exactly as for the NHL preseason feed.
var NBA_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";
// Full-season equivalent of the NBA schedule cache, for NHL Lineup Budget. Distinct
// from /api/nhl/schedule below, which is deliberately a short (<=21-day)
// window for Add Radar/streaming decisions - club-schedule-season returns a
// team's entire season in one call, same shape of need as NBA's per-team
// ESPN pull. "now" redirects (307) to the current season automatically, so
// this never needs a hardcoded season string.
async function nhlTeamSeasonSchedule(team) {
  const r = await fetch(`https://api-web.nhle.com/v1/club-schedule-season/${team}/now`);
  if (!r.ok) throw new Error(`NHL schedule for ${team} returned ${r.status}`);
  const data = await r.json();
  const games = (data.games || []).filter((g) => g.gameType === 2).map((g) => String(g.gameDate || "").slice(0, 10)).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort();
  if (!games.length) throw new Error(`NHL returned no regular-season games for ${team}`);
  return games;
}
__name(nhlTeamSeasonSchedule, "nhlTeamSeasonSchedule");
// ESPN's public injuries feed, verified 2026-12-25: no auth, one call covers
// every team in the sport (not per-team like the schedule endpoints above),
// and details.returnDate is a real dated estimate -- 100% populated across
// both NBA (115/115) and NHL (114/114) live entries sampled, not a sparse
// field. It is ESPN's own editorial estimate, not a medical one: a season-
// ending injury (details.fantasyStatus.abbreviation === "OFS") gets a far
// placeholder (next season's start) rather than a literal return date, and
// a day-to-day case can get a near-term placeholder too -- callers should
// treat it as a rough planning signal, not a guarantee.
async function espnInjuries(sport) {
  const apiPath = sport === "nba" ? "basketball/nba" : (sport === "nfl" ? "football/nfl" : "hockey/nhl");
  const r = await fetch(`https://site.api.espn.com/apis/site/v2/sports/${apiPath}/injuries`, { headers: { "User-Agent": NBA_UA } });
  if (!r.ok) throw new Error(`ESPN injuries for ${sport} returned ${r.status}`);
  const data = await r.json();
  const players = (data.injuries || []).flatMap((team) => (team.injuries || []).map((p) => ({
    name: p.athlete?.displayName || "",
    team: team.displayName || "",
    status: p.status || "",
    fantasyStatus: p.details?.fantasyStatus?.abbreviation || "",
    returnDate: p.details?.returnDate || "",
    comment: p.shortComment || ""
  })).filter((p) => p.name && (sport === "nfl" ? Boolean(p.status) : Boolean(p.returnDate))));
  return players;
}
__name(espnInjuries, "espnInjuries");
function nbaText(html) {
  return String(html || "").replace(/<[^>]*>/g, " ").replace(/&amp;/g, "&").replace(/&#39;|&#039;/g, "'").replace(/&[a-z#0-9]+;/gi, " ").replace(/\s+/g, " ").trim();
}
__name(nbaText, "nbaText");
function nbaNum(v) {
  const x = Number(String(v || "").replace(/,/g, ""));
  return Number.isFinite(x) ? x : NaN;
}
__name(nbaNum, "nbaNum");
// Hashtag Basketball shows 30 players by default; the page's own "show All" postback
// returns everyone, with positions taken from Yahoo. Per-game rates become season
// totals with Hashtag's projected games.
async function nbaHashtagProjections() {
  const url = "https://hashtagbasketball.com/fantasy-basketball-projections";
  const first = await fetch(url, { headers: { "User-Agent": NBA_UA } });
  if (!first.ok) throw new Error("Hashtag returned " + first.status);
  const page = await first.text();
  const form = new URLSearchParams();
  for (const name of ["__EVENTTARGET", "__EVENTARGUMENT", "__LASTFOCUS", "__VIEWSTATE", "__VIEWSTATEGENERATOR", "__EVENTVALIDATION"]) {
    const m = page.match(new RegExp(`name="${name}"[^>]*value="([^"]*)"`));
    form.set(name, m ? m[1] : "");
  }
  for (const m of page.matchAll(/<select[^>]*name="([^"]+)"[^>]*>([\s\S]*?)<\/select>/g)) {
    const sel = m[2].match(/<option[^>]*selected="selected"[^>]*value="([^"]*)"/) || m[2].match(/<option[^>]*value="([^"]*)"/);
    if (sel) form.set(m[1], sel[1]);
  }
  for (const m of page.matchAll(/<input[^>]*type="checkbox"[^>]*>/g)) {
    const name = (m[0].match(/name="([^"]+)"/) || [])[1];
    if (name && m[0].includes('checked="checked"')) form.set(name, "on");
  }
  form.set("ctl00$ContentPlaceHolder1$DDSHOW", "900");
  form.set("ctl00$ContentPlaceHolder1$DDPOSFROM", "1");
  form.set("__EVENTTARGET", "ctl00$ContentPlaceHolder1$DDSHOW");
  const r = await fetch(url, { method: "POST", headers: { "User-Agent": NBA_UA, "Content-Type": "application/x-www-form-urlencoded", Referer: url }, body: form.toString() });
  if (!r.ok) throw new Error("Hashtag postback returned " + r.status);
  const rows = parseNbaHashtag(await r.text());
  // Since 2026-10 a logged-out visitor is offered only the top 30; the show-All
  // postback then fails and only a Premium session would return everyone.
  if (!rows.length) throw new Error("Hashtag show-All returned no rows (Premium-only view)");
  return rows;
}
__name(nbaHashtagProjections, "nbaHashtagProjections");
// CBS Sports' 2026-27 projections: one page per position (a multi-eligible player
// is listed on several), season totals with attempts. CBS projects near-full
// seasons, so the route flags it rate-only and the browser keeps only its per-game
// line, scaled to the other sources' games.
var NBA_CBS_TOTALS = { pts: "pts", reb: "reb", ast: "ast", stl: "stl", blk: "blk", to: "to", "3pm": "tpm", fgm: "fgm", fga: "fga", ftm: "ftm", fta: "fta", min: "min" };
async function nbaCbsProjections() {
  const pages = await Promise.all(["PG", "SG", "SF", "PF", "C"].map(async (pos) => {
    const r = await fetch(`https://www.cbssports.com/fantasy/basketball/stats/${pos}/2027/season/projections/`, { headers: { "User-Agent": NBA_UA } });
    if (!r.ok) throw new Error(`CBS ${pos} returned ${r.status}`);
    return parseNbaCbs(await r.text());
  }));
  const byId = new Map();
  pages.flat().forEach((row) => byId.set(row.cbsId, row));
  return [...byId.values()];
}
__name(nbaCbsProjections, "nbaCbsProjections");
function parseNbaCbs(html) {
  const s = String(html || ""), start = s.indexOf("<table");
  if (start < 0) return [];
  const table = s.slice(start, s.indexOf("</table>", start));
  const heads = (table.match(/<th[^>]*>[\s\S]*?<\/th>/g) || []).map((h) => nbaText(h).split(" ")[0].toLowerCase());
  if (heads[0] !== "player" || !heads.includes("fga")) return [];
  return table.split(/<tr[^>]*>/).slice(1).map((row) => {
    const cells = row.match(/<td[^>]*>[\s\S]*?<\/td>/g) || [];
    if (cells.length !== heads.length) return null;
    const m = cells[0].match(/CellPlayerName--long[\s\S]*?href="\/nba\/players\/(\d+)\/[^"]*"[^>]*>([^<]+)<\/a>[\s\S]*?CellPlayerName-position">([^<]*)<[\s\S]*?CellPlayerName-team">([^<]*)</);
    if (!m) return null;
    const v = {};
    heads.forEach((h, i) => {
      if (i) v[h] = nbaNum(nbaText(cells[i]));
    });
    if (!(v.gp > 0)) return null;
    const out = { cbsId: m[1], name: nbaText(m[2]), pos: nbaText(m[3]), team: nbaText(m[4]), gp: v.gp };
    Object.entries(NBA_CBS_TOTALS).forEach(([col, key]) => {
      out[key] = Number.isFinite(v[col]) ? v[col] : 0;
    });
    if (out.fga > 50 && !(out.fgm / out.fga >= 0.3 && out.fgm / out.fga <= 0.8)) return null;
    return out;
  }).filter(Boolean);
}
__name(parseNbaCbs, "parseNbaCbs");
// ESPN's (unofficial) fantasy API: 2026-27 projected season totals, stat source 1.
var NBA_ESPN_STAT = { pts: "0", blk: "1", stl: "2", ast: "3", reb: "6", to: "11", fgm: "13", fga: "14", ftm: "15", fta: "16", tpm: "17", min: "40", gp: "42" };
async function nbaEspnProjections(season = 2027) {
  const filter = { players: { limit: 1000, filterStatsForSourceIds: { value: [1] }, filterStatsForExternalIds: { value: [season] }, sortPercOwned: { sortPriority: 1, sortAsc: false } } };
  const r = await fetch(`https://lm-api-reads.fantasy.espn.com/apis/v3/games/fba/seasons/${season}/segments/0/leaguedefaults/1?view=kona_player_info`, {
    headers: { "User-Agent": NBA_UA, Accept: "application/json", "X-Fantasy-Filter": JSON.stringify(filter) }
  });
  if (!r.ok) throw new Error("ESPN returned " + r.status);
  return parseNbaEspn(await r.json(), season);
}
__name(nbaEspnProjections, "nbaEspnProjections");
function parseNbaEspn(raw, season = 2027) {
  return (raw && raw.players || []).map((x) => {
    const p = x.player || {};
    const line = (p.stats || []).find((s) => s.seasonId === season && s.statSourceId === 1 && s.statSplitTypeId === 0);
    const st = line && line.stats || {};
    if (!p.fullName || !(Number(st["42"]) > 0)) return null;
    const row = { name: p.fullName, team: "", pos: "" };
    Object.entries(NBA_ESPN_STAT).forEach(([k, id]) => {
      row[k] = Number(st[id]) || 0;
    });
    // Reject an implausible line (one 17% FG projection was seen) rather than blend it.
    if (row.fga > 50 && !(row.fgm / row.fga >= 0.3 && row.fgm / row.fga <= 0.8)) return null;
    return row;
  }).filter(Boolean);
}
__name(parseNbaEspn, "parseNbaEspn");
var worker_default = {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const path = url.pathname;
    if (path === "/mcp" || path.startsWith("/oauth/") || path.startsWith("/.well-known/oauth-")) {
      return handleDraftLabMcp(request, env, url, {
        getUser: req => env.MOCKS ? currentUser(req, env, env.MOCKS) : null,
        listLeagues: async () => {
          // Only configured Yahoo profiles; do not reveal other cloud records.
          const page = await env.MOCKS.list({ prefix: "league:", limit: 500 });
          const profiles = await Promise.all(page.keys.map(x => env.MOCKS.get(x.name, { type: "json" })));
          return { leagues: profiles.filter(p => p && (p.platform === "yahoo" || p.yahooLeagueKey || p.yahooLeagueId))
            .map(p => ({ league: p.id, name: p.name, sport: p.sport || "nfl" })),
            potentiallyTruncated: page.list_complete === false };
        },
        getTrades: async slug => {
          const profile = await env.MOCKS.get(leagueProfileKey(slug), { type: "json" });
          if (!profile) throw new Error("Draft Lab league profile not found.");
          return yahooPendingTradesLive(env, env.MOCKS, url, profile);
        },
        getHockeySnapshot: (slug, _subject, refresh) =>
          yahooHockeySnapshotForAssistant(env, env.MOCKS, url, slug, refresh),
        getCoverageSummary: () => loadCoverageOverview(env.MOCKS),
        getDailyBriefing: () => buildCurrentDailyBriefing(env.MOCKS),
        getLeagueSnapshot: (slug) => toolLeagueSnapshot(env.MOCKS, slug),
        getCategoryGaps: (slug, teamId) => toolCategoryGapsFromCache(env.MOCKS, slug, teamId),
        getTradePartners: (slug, teamId, topN) => toolTradePartnersFromCache(env.MOCKS, slug, teamId, topN),
        getAuctionReview: (slug, topN) => toolAuctionReviewFromCache(env.MOCKS, slug, topN),
        getGuillotineHistory: async (lg, opts = {}) => {
          const season = opts?.season ? String(opts.season).trim() : "";
          const archiveKey = season ? `transactionArchive:${lg}:${season}` : `transactionArchive:${lg}`;
          const archived = await env.MOCKS.get(archiveKey, { type: "json" });
          if (!archived) {
            throw new Error(`No transaction archive found for ${lg}${season ? ` (${season})` : ""}. Archive it first via POST /api/inseason/archive-transactions.`);
          }
          const profile = await env.MOCKS.get(leagueProfileKey(lg), { type: "json" });
          const startingBudget = Number(opts?.startingBudget) || Number(profile?.faabBudget) || 1000;
          const initialTeams = Number(opts?.teams) || Number(profile?.teams) || null;
          return reconstructGuillotineMarket(archived, { startingBudget, initialTeams });
        },
        getRankerCalibration: async (opts = {}, subject) => {
          const sport = ["nfl", "nba", "nhl", "mlb"].includes(String(opts?.sport || "nfl").toLowerCase())
            ? String(opts?.sport || "nfl").toLowerCase()
            : "nfl";
          const userObj = subject ? await env.MOCKS.get("user:" + subject, { type: "json" }) : null;
          const rKey = userObj ? scoped(rankingsKey(sport), userObj) : rankingsKey(sport);
          const pKey = userObj ? scoped(valuationProfilesKey(sport), userObj) : valuationProfilesKey(sport);
          const [rankState, profilesDoc] = await Promise.all([
            env.MOCKS.get(rKey, { type: "json" }),
            env.MOCKS.get(pKey, { type: "json" })
          ]);
          const events = Array.isArray(rankState?.events) ? rankState.events : [];
          const filters = {
            ...(opts?.format && opts.format !== "all" ? { format: opts.format } : {}),
            ...(opts?.window && opts.window !== "all" ? { window: opts.window } : {}),
            ...(opts?.decision && opts.decision !== "all" ? { decision: opts.decision } : {}),
            ...(opts?.timeframe && opts.timeframe !== "all" ? { timeframe: opts.timeframe } : {}),
            ...(typeof opts?.superflex === "boolean" ? { superflex: opts.superflex } : {}),
            ...(typeof opts?.tePremium === "boolean" ? { tePremium: opts.tePremium } : {})
          };
          const report = calibrateValuationFromRanker({
            events,
            playerProfiles: profilesDoc || {},
            filters,
            sport
          });
          return {
            ...report,
            provenance: {
              readOnly: true,
              autoMutatesDefaults: false,
              source: "kv:rankings",
              sport,
              generatedAt: Date.now()
            }
          };
        },
        getRotoStartWorthiness: async (slug) => {
          const [profile, snapshot, settingsRecord, lineupAudit] = await Promise.all([
            env.MOCKS.get(leagueProfileKey(slug), { type: "json" }),
            env.MOCKS.get(leagueSnapshotKey(slug), { type: "json" }),
            env.MOCKS.get(settingsSnapshotKey(slug), { type: "json" }),
            env.MOCKS.get(lineupAuditKey(slug), { type: "json" })
          ]);
          if (!profile) {
            throw new Error(`Draft Lab league profile not found for ${slug}.`);
          }
          const sport = String(profile.sport || "").toLowerCase();
          if (sport !== "nba" && sport !== "nhl") {
            throw new Error(`Roto start-worthiness is only supported for NBA and NHL leagues (got ${sport || "unknown"}).`);
          }
          const roster = Array.isArray(snapshot?.roster) ? snapshot.roster : [];
          if (!snapshot || !roster.length) {
            throw new Error(`No cached roster snapshot found for ${slug}. Sync the league snapshot first.`);
          }
          const { result, meta } = await computeRotoStartWorthinessForLeague(env.MOCKS, profile, roster, { settingsRecord });
          const report = {
            leagueId: slug,
            leagueName: profile.name || slug,
            sport,
            capSummary: result.capSummary,
            contestedCategories: result.contestedCategories,
            evaluations: result.evaluations,
            evaluationsByKey: result.evaluationsByKey,
            evaluationsByName: result.evaluationsByName,
            ...(lineupAudit?.auditedAt ? { lastLineupAuditAt: lineupAudit.auditedAt } : {})
          };
          return {
            ...report,
            provenance: {
              readOnly: true,
              leagueId: slug,
              source: "kv:roto_worthiness",
              evaluatedAt: result.evaluatedAt,
              rosterSyncedAt: snapshot?.syncedAt || null,
              generatedAt: Date.now(),
              ...meta
            }
          };
        },
        getPlayerOpinions: async (opts = {}) => {
          const sport = ["nfl", "nba", "nhl", "mlb"].includes(String(opts?.sport || "nfl").toLowerCase())
            ? String(opts?.sport || "nfl").toLowerCase()
            : "nfl";
          const doc = (await env.MOCKS.get(opinionsKey(sport), { type: "json" })) || { sport, updatedAt: null, records: {} };
          let opinions = Object.values(doc.records || {});
          const scope = opts?.scope ? String(opts.scope).trim().toLowerCase() : "";
          const stance = opts?.stance ? String(opts.stance).trim().toLowerCase() : "";
          const playerQuery = opts?.player ? String(opts.player).trim().toLowerCase() : "";
          const playerQueryNorm = playerQuery ? normPlayerKey(playerQuery) : "";
          if (scope) {
            opinions = opinions.filter((o) => String(o?.scope || "").toLowerCase() === scope);
          }
          if (stance) {
            opinions = opinions.filter((o) => String(o?.stance || "").toLowerCase() === stance);
          }
          if (playerQuery) {
            opinions = opinions.filter((o) => {
              const raw = String(o?.player || "").toLowerCase();
              if (raw.includes(playerQuery)) return true;
              return playerQueryNorm ? normPlayerKey(o?.player).includes(playerQueryNorm) : false;
            });
          }
          opinions.sort((a, b) => (Number(b?.updatedAt) || 0) - (Number(a?.updatedAt) || 0));
          return {
            sport,
            count: opinions.length,
            updatedAt: doc.updatedAt || null,
            opinions,
            provenance: {
              readOnly: true,
              source: "kv:playerOpinions",
              generatedAt: Date.now(),
              note: "Opinions are timestamped reviewable hypotheses, never immutable filters."
            }
          };
        },
        getWaiverOpportunities: async (slug, limit = 10) => {
          const report = await computeWaiverOpportunitiesForLeague(env.MOCKS, slug, { limit, requireProfile: true, env });
          if (!report) {
            throw new Error(`No cached league snapshot or transaction scan found for ${slug}.`);
          }
          return report;
        },
        getRotoProgression: (slug, teamId) => toolRotoProgressionFromCache(env.MOCKS, slug, teamId)
      });
    }
    if (path.startsWith("/auth/mobile/")) {
      return handleMobileAuth(request, env, url, {
        accountsOn: ACCOUNTS_ON(env),
        getCookieUser: (req) => env.MOCKS ? cookieUser(req, env, env.MOCKS) : null
      });
    }
    if (path === "/auth/google/start") {
      if (!ACCOUNTS_ON(env)) return new Response("Accounts aren't configured (missing GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET secrets).", { status: 500 });
      const state = crypto.randomUUID();
      const authUrl = "https://accounts.google.com/o/oauth2/v2/auth?" + new URLSearchParams({
        client_id: env.GOOGLE_CLIENT_ID,
        redirect_uri: googleRedirectUri(url),
        response_type: "code",
        scope: "openid email profile",
        state,
        prompt: "select_account"
      }).toString();
      return new Response(null, {
        status: 302,
        headers: { Location: authUrl, "Set-Cookie": setCookie(OAUTH_STATE_COOKIE, state, 600) }
      });
    }
    if (path === "/auth/google/callback") {
      if (!ACCOUNTS_ON(env)) return new Response("Accounts aren't configured.", { status: 500 });
      if (!env.MOCKS) return new Response("KV namespace 'MOCKS' is not bound.", { status: 500 });
      const code = url.searchParams.get("code");
      const state = url.searchParams.get("state");
      const expectedState = readCookie(request, OAUTH_STATE_COOKIE);
      if (!code) return new Response("Missing ?code from Google.", { status: 400 });
      if (!state || !expectedState || !safeEqual(state, expectedState)) {
        return new Response("Sign-in state mismatch \u2014 start again from the app.", { status: 400 });
      }
      try {
        const r = await fetch("https://oauth2.googleapis.com/token", {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({
            code,
            client_id: env.GOOGLE_CLIENT_ID,
            client_secret: env.GOOGLE_CLIENT_SECRET,
            redirect_uri: googleRedirectUri(url),
            grant_type: "authorization_code"
          }).toString()
        });
        if (!r.ok) throw new Error("Google token endpoint returned " + r.status + ": " + (await r.text()).slice(0, 300));
        const tok = await r.json();
        const payload = JSON.parse(b64urlDecode(String(tok.id_token || "").split(".")[1] || ""));
        if (!payload.sub) throw new Error("Google id_token had no subject claim.");
        const me = await upsertUser(env.MOCKS, {
          id: payload.sub,
          email: payload.email || "",
          name: payload.name || payload.email || "User",
          picture: payload.picture || ""
        });
        const next = readMobileReturn(request) || readMcpReturn(request);
        const headers = new Headers({ Location: next });
        headers.append("Set-Cookie", setCookie(SESSION_COOKIE, await signSession(env, me.id), SESSION_DAYS * 86400));
        headers.append("Set-Cookie", setCookie(OAUTH_STATE_COOKIE, "", 0));
        headers.append("Set-Cookie", clearMcpReturnCookie());
        headers.append("Set-Cookie", clearMobileReturnCookie());
        return new Response(null, { status: 302, headers });
      } catch (e) {
        return new Response("Google sign-in failed: " + e.message, { status: 500 });
      }
    }
    if (path === "/auth/signout") {
      return new Response(null, {
        status: 302,
        headers: { Location: "/", "Set-Cookie": setCookie(SESSION_COOKIE, "", 0) }
      });
    }
    if (path === "/auth/yahoo/start") {
      if (!env.YAHOO_CLIENT_ID) return new Response("Yahoo OAuth isn't configured (missing YAHOO_CLIENT_ID secret).", { status: 500 });
      const yme = env.MOCKS ? await currentUser(request, env, env.MOCKS) : null;
      if (!yme || !yme.admin) return new Response("Only the admin can connect a Yahoo account.", { status: 403 });
      if (url.searchParams.get("force") === "1" && env.MOCKS) await env.MOCKS.delete(YAHOO_AUTH_KEY);
      // Ties the reply from Yahoo to the admin and browser that asked for it.
      const state = crypto.randomUUID();
      const authUrl = "https://api.login.yahoo.com/oauth2/request_auth?" + new URLSearchParams({
        client_id: env.YAHOO_CLIENT_ID,
        redirect_uri: yahooRedirectUri(url),
        response_type: "code",
        language: "en-us",
        prompt: "consent",
        state
      }).toString();
      return new Response(null, { status: 302, headers: { Location: authUrl, "Set-Cookie": setCookie(YAHOO_STATE_COOKIE, state + ":" + yme.id, 600) } });
    }
    if (path === "/auth/yahoo/callback") {
      const code = url.searchParams.get("code");
      if (!code) return new Response("Missing ?code from Yahoo.", { status: 400 });
      if (!env.MOCKS) return new Response("KV namespace 'MOCKS' is not bound.", { status: 500 });
      const owner = await currentUser(request, env, env.MOCKS);
      const state = url.searchParams.get("state");
      const expectedState = readCookie(request, YAHOO_STATE_COOKIE);
      if (!owner?.admin || !state || !expectedState || !safeEqual(state + ":" + owner.id, expectedState)) {
        return new Response("Yahoo sign-in could not be verified. Start again from the Leagues tab.", { status: 403 });
      }
      try {
        const tok = await yahooTokenRequest(env, {
          grant_type: "authorization_code",
          redirect_uri: yahooRedirectUri(url),
          code
        });
        await env.MOCKS.put(YAHOO_AUTH_KEY, JSON.stringify({
          access_token: tok.access_token,
          refresh_token: tok.refresh_token,
          expires_at: Date.now() + tok.expires_in * 1e3,
          // When the *grant* was made, not when the token was last refreshed. A
          // refresh preserves the scopes of the original consent, so a grant
          // made before the Yahoo app had Fantasy Sports permission stays
          // permission-less no matter how many times it is refreshed. This
          // timestamp is what tells us to stop refreshing and re-consent.
          connected_at: Date.now(),
          client_id: env.YAHOO_CLIENT_ID || null
        }));
        return new Response("Yahoo account connected. You can close this tab and go back to the app's Leagues tab.", { headers: { "Content-Type": "text/plain", "Set-Cookie": setCookie(YAHOO_STATE_COOKIE, "", 0) } });
      } catch (e) {
        return new Response("Yahoo auth failed: " + e.message, { status: 500 });
      }
    }
    if (path.startsWith("/api/")) {
      if (request.method === "OPTIONS") return J({}, 204);
      if (!authed(request, env)) return J({ error: "unauthorized" }, 401);
      if (!env.MOCKS) return J({ error: "KV namespace 'MOCKS' is not bound." }, 500);
      const kv = env.MOCKS;
      const lg = leagueId(url);
      const me = await currentUser(request, env, kv);
      if (path === "/api/me") {
        if (request.method === "GET") {
          return J({
            accountsEnabled: ACCOUNTS_ON(env),
            signedIn: !!me && !me.accountsOff,
            admin: !!(me && me.admin),
            user: me && !me.accountsOff ? { id: me.id, email: me.email, name: me.name, picture: me.picture } : null
          });
        }
        return J({ error: "method" }, 405);
      }
      if (path === "/api/nba/ros-projections") {
        // Strictly private, personal-only Hashtag+ storage (never cached publicly,
        // no wildcard CORS). Authorized by either an active Google admin session
        // or a dedicated HASHTAG_SYNC_TOKEN header for local Mac mini sync.
        const priv = (obj, status = 200) => Response.json(obj, { status, headers: { "Cache-Control": "no-store" } });
        const syncTok = request.headers.get("x-sync-token") || "";
        const syncOk = !!(env.HASHTAG_SYNC_TOKEN && syncTok && syncTok.length === env.HASHTAG_SYNC_TOKEN.length && [...syncTok].reduce((acc, ch, i) => acc | (ch.charCodeAt(0) ^ env.HASHTAG_SYNC_TOKEN.charCodeAt(i)), 0) === 0);
        const adminOk = !!(me && me.admin && !me.accountsOff);
        if (!syncOk && !adminOk) return priv({ error: "admin or sync token required" }, 403);
        if (request.method === "PUT") {
          let body = null;
          try { body = await request.json(); } catch { return priv({ error: "Invalid JSON body." }, 400); }
          const { snapshot, error } = validateHashtagSnapshot(body);
          if (error) return priv({ error }, 400);
          await kv.put(hashtagRosKey(snapshot.mode), JSON.stringify(snapshot));
          return priv({ ok: true, mode: snapshot.mode, source: snapshot.source, count: snapshot.count, sourceUpdatedAt: snapshot.sourceUpdatedAt, updatedAt: snapshot.updatedAt });
        }
        if (request.method === "GET") {
          const mode = (url.searchParams.get("mode") || "").toLowerCase().trim();
          if (mode) {
            if (!HASHTAG_MODES.includes(mode)) return priv({ error: `Invalid mode. Use one of: ${HASHTAG_MODES.join(", ")}.` }, 400);
            const snap = await kv.get(hashtagRosKey(mode), { type: "json" });
            return snap ? priv(snap) : priv({ error: "No snapshot stored for mode " + mode }, 404);
          }
          const modes = await Promise.all(HASHTAG_MODES.map(async (m) => {
            const snap = await kv.get(hashtagRosKey(m), { type: "json" });
            return snap ? { mode: m, present: true, source: snap.source, count: snap.count, sourceUpdatedAt: snap.sourceUpdatedAt, updatedAt: snap.updatedAt } : { mode: m, present: false };
          }));
          return priv({ modes });
        }
        if (request.method === "DELETE") {
          const mode = (url.searchParams.get("mode") || "").toLowerCase().trim();
          if (mode === "all") {
            await Promise.all(HASHTAG_MODES.map((m) => kv.delete(hashtagRosKey(m))));
            return priv({ ok: true, deleted: HASHTAG_MODES });
          }
          if (!HASHTAG_MODES.includes(mode)) return priv({ error: `Pass ?mode=all or one of: ${HASHTAG_MODES.join(", ")}.` }, 400);
          await kv.delete(hashtagRosKey(mode));
          return priv({ ok: true, deleted: [mode] });
        }
        return priv({ error: "method" }, 405);
      }
      if (!me) return J({ error: "sign-in required" }, 401);
      const requireAdmin = /* @__PURE__ */ __name(() => me.admin ? null : J({ error: "admin only" }, 403), "requireAdmin");
      if (path === "/api/finance" || path === "/api/finance/history") {
        if (!me.admin || me.accountsOff) return Response.json({ error: "Administrator sign-in required." }, {
          status: 403, headers: { "Cache-Control": "no-store" }
        });
        if (request.method === "POST" && (request.headers.get("origin") !== url.origin ||
            !/^application\/json(?:;|$)/i.test(request.headers.get("content-type") || ""))) {
          return Response.json({ error: "Submit changes from Draft Lab." }, { status: 403 });
        }
        if (!env.FINANCE_LEDGER) return Response.json({ error: "Finance storage is unavailable." }, { status: 503 });
        return env.FINANCE_LEDGER.get(env.FINANCE_LEDGER.idFromName(me.id)).fetch(request);
      }
      if (path === "/api/users") {
        const denied = requireAdmin();
        if (denied) return denied;
        if (request.method === "GET") return J(await kv.get(USERS_INDEX, { type: "json" }) || []);
        return J({ error: "method" }, 405);
      }
      if (path === "/api/setup") {
        if (request.method === "GET") {
          const s = await kv.get(scoped(setupKey(lg), me), { type: "json" });
          return J(s || {});
        }
        if (request.method === "PUT") {
          let b;
          try {
            b = await request.json();
          } catch {
            return J({ error: "bad json" }, 400);
          }
          const prev = await kv.get(scoped(setupKey(lg), me), { type: "json" });
          if (prev) {
            const hist = await kv.get(scoped(historyKey(lg), me), { type: "json" }) || [];
            hist.unshift({ ts: Date.now(), data: prev });
            await kv.put(scoped(historyKey(lg), me), JSON.stringify(hist.slice(0, 30)));
          }
          await kv.put(scoped(setupKey(lg), me), JSON.stringify(b));
          return J({ ok: true });
        }
        return J({ error: "method" }, 405);
      }
      if (path === "/api/setup/history") {
        if (request.method === "GET") {
          return J(await kv.get(scoped(historyKey(lg), me), { type: "json" }) || []);
        }
        return J({ error: "method" }, 405);
      }
      if (path === "/api/setup/restore") {
        if (request.method === "POST") {
          let b;
          try {
            b = await request.json();
          } catch {
            return J({ error: "bad json" }, 400);
          }
          const hist = await kv.get(scoped(historyKey(lg), me), { type: "json" }) || [];
          const entry = hist.find((h) => h.ts === b.ts);
          if (!entry) return J({ error: "snapshot not found" }, 404);
          const current = await kv.get(scoped(setupKey(lg), me), { type: "json" });
          if (current) hist.unshift({ ts: Date.now(), data: current });
          await kv.put(scoped(historyKey(lg), me), JSON.stringify(hist.slice(0, 30)));
          await kv.put(scoped(setupKey(lg), me), JSON.stringify(entry.data));
          return J(entry.data);
        }
        return J({ error: "method" }, 405);
      }
      if (path === "/api/commish") {
        const denied = requireAdmin();
        if (denied) return denied;
        if (request.method === "GET") {
          const s = await kv.get(commishKey(lg), { type: "json" });
          return J(s || {});
        }
        if (request.method === "PUT") {
          let b;
          try {
            b = await request.json();
          } catch {
            return J({ error: "bad json" }, 400);
          }
          const prev = await kv.get(commishKey(lg), { type: "json" });
          if (prev) {
            const hist = await kv.get(commishHistoryKey(lg), { type: "json" }) || [];
            hist.unshift({ ts: Date.now(), data: prev });
            await kv.put(commishHistoryKey(lg), JSON.stringify(hist.slice(0, 30)));
          }
          await kv.put(commishKey(lg), JSON.stringify(b));
          return J({ ok: true });
        }
        return J({ error: "method" }, 405);
      }
      if (path === "/api/commish/history") {
        const denied = requireAdmin();
        if (denied) return denied;
        if (request.method === "GET") {
          return J(await kv.get(commishHistoryKey(lg), { type: "json" }) || []);
        }
        return J({ error: "method" }, 405);
      }
      if (path === "/api/commish/restore") {
        const denied = requireAdmin();
        if (denied) return denied;
        if (request.method === "POST") {
          let b;
          try {
            b = await request.json();
          } catch {
            return J({ error: "bad json" }, 400);
          }
          const hist = await kv.get(commishHistoryKey(lg), { type: "json" }) || [];
          const entry = hist.find((h) => h.ts === b.ts);
          if (!entry) return J({ error: "snapshot not found" }, 404);
          const current = await kv.get(commishKey(lg), { type: "json" });
          if (current) hist.unshift({ ts: Date.now(), data: current });
          await kv.put(commishHistoryKey(lg), JSON.stringify(hist.slice(0, 30)));
          await kv.put(commishKey(lg), JSON.stringify(entry.data));
          return J(entry.data);
        }
        return J({ error: "method" }, 405);
      }
      if (path === "/api/mocks") {
        if (request.method === "GET") {
          return J(await kv.get(scoped(mocksIndexKey(lg), me), { type: "json" }) || []);
        }
        if (request.method === "POST") {
          let b;
          try {
            b = await request.json();
          } catch {
            return J({ error: "bad json" }, 400);
          }
          const id = Date.now().toString(36) + "-" + crypto.randomUUID().slice(0, 8);
          const ts = Date.now();
          const name = b.name && String(b.name).slice(0, 80) || "Mock " + new Date(ts).toISOString().slice(0, 16).replace("T", " ");
          const summary = b.summary && String(b.summary).slice(0, 300) || "";
          const rec = { id, name, ts, summary, data: b.data || {} };
          await kv.put(scoped(mockRecordKey(lg, id), me), JSON.stringify(rec));
          const idx = await kv.get(scoped(mocksIndexKey(lg), me), { type: "json" }) || [];
          idx.unshift({ id, name, ts, summary });
          await kv.put(scoped(mocksIndexKey(lg), me), JSON.stringify(idx.slice(0, 500)));
          return J({ ok: true, id, name, ts, summary });
        }
        return J({ error: "method" }, 405);
      }
      if (path.startsWith("/api/mocks/")) {
        const id = path.split("/").pop();
        if (request.method === "GET") {
          const rec = await kv.get(scoped(mockRecordKey(lg, id), me), { type: "json" });
          return rec ? J(rec) : J({ error: "not found" }, 404);
        }
        if (request.method === "DELETE") {
          await kv.delete(scoped(mockRecordKey(lg, id), me));
          const idx = (await kv.get(scoped(mocksIndexKey(lg), me), { type: "json" }) || []).filter((x) => x.id !== id);
          await kv.put(scoped(mocksIndexKey(lg), me), JSON.stringify(idx));
          return J({ ok: true });
        }
        return J({ error: "method" }, 405);
      }
      if (path === "/api/rankings") {
        const sport = rankingSport(url);
        if (!sport) return J({ error: "bad sport" }, 400);
        const key = scoped(rankingsKey(sport), me);
        if (request.method === "GET") {
          const state = await kv.get(key, { type: "json" }) || { version: 1, sport, events: [] };
          return J({ version: 1, sport, events: Array.isArray(state.events) ? state.events : [] });
        }
        if (request.method === "POST") {
          let body;
          try {
            body = await request.json();
          } catch {
            return J({ error: "bad json" }, 400);
          }
          const winner = rankingPlayer(body.winner);
          const loser = rankingPlayer(body.loser);
          if (!winner || !loser || winner.id === loser.id) return J({ error: "winner and loser must be different players" }, 400);
          const state = await kv.get(key, { type: "json" }) || { version: 1, sport, events: [] };
          const events = Array.isArray(state.events) ? state.events : [];
          const event = {
            id: Date.now().toString(36) + "-" + crypto.randomUUID().slice(0, 8),
            createdAt: Date.now(),
            sport,
            winner,
            loser,
            context: rankingContext(body.context)
          };
          // A compact event ledger is both auditable and cheap to recompute. It is
          // intentionally capped before community aggregation moves to a database.
          events.push(event);
          await kv.put(key, JSON.stringify({ version: 1, sport, events: events.slice(-2000) }));
          return J({ ok: true, event });
        }
        return J({ error: "method" }, 405);
      }
      if (path.startsWith("/api/rankings/")) {
        const sport = rankingSport(url);
        if (!sport) return J({ error: "bad sport" }, 400);
        if (request.method !== "DELETE") return J({ error: "method" }, 405);
        const id = decodeURIComponent(path.split("/").pop()).slice(0, 80);
        const key = scoped(rankingsKey(sport), me);
        const state = await kv.get(key, { type: "json" }) || { version: 1, sport, events: [] };
        const events = Array.isArray(state.events) ? state.events : [];
        if (!events.some((event) => event.id === id)) return J({ error: "not found" }, 404);
        await kv.put(key, JSON.stringify({ version: 1, sport, events: events.filter((event) => event.id !== id) }));
        return J({ ok: true });
      }
      if (path === "/api/valuation/calibrate-ranker") {
        const denied = requireAdmin();
        if (denied) return denied;
        if (request.method !== "GET") return J({ error: "method" }, 405);
        const sport = rankingSport(url);
        if (!sport) return J({ error: "bad sport" }, 400);
        const formatParam = String(url.searchParams.get("format") || "").trim().toLowerCase();
        const windowParam = String(url.searchParams.get("window") || url.searchParams.get("teamWindow") || "").trim().toLowerCase();
        const decisionParam = String(url.searchParams.get("decision") || "").trim().toLowerCase();
        const timeframeParam = String(url.searchParams.get("timeframe") || "").trim().toLowerCase();
        const superflexParam = String(url.searchParams.get("superflex") || "").trim().toLowerCase();
        const tePremiumParam = String(url.searchParams.get("tePremium") || "").trim().toLowerCase();
        if (formatParam && formatParam !== "all" && !RANKER_FORMATS.includes(formatParam)) {
          return J({ error: `Invalid format; expected one of: ${RANKER_FORMATS.join(", ")}.` }, 400);
        }
        if (windowParam && windowParam !== "all" && !RANKER_WINDOWS.includes(windowParam)) {
          return J({ error: `Invalid window; expected one of: ${RANKER_WINDOWS.join(", ")}.` }, 400);
        }
        if (decisionParam && decisionParam !== "all" && !RANKER_DECISIONS.includes(decisionParam)) {
          return J({ error: `Invalid decision; expected one of: ${RANKER_DECISIONS.join(", ")}.` }, 400);
        }
        if (timeframeParam && timeframeParam !== "all" && !RANKER_TIMEFRAMES.includes(timeframeParam)) {
          return J({ error: `Invalid timeframe; expected one of: ${RANKER_TIMEFRAMES.join(", ")}.` }, 400);
        }
        const rKey = scoped(rankingsKey(sport), me);
        const pKey = scoped(valuationProfilesKey(sport), me);
        const [rankState, profilesDoc] = await Promise.all([
          kv.get(rKey, { type: "json" }),
          kv.get(pKey, { type: "json" }),
        ]);
        const events = Array.isArray(rankState?.events) ? rankState.events : [];
        const filters = {
          ...(formatParam && formatParam !== "all" ? { format: formatParam } : {}),
          ...(windowParam && windowParam !== "all" ? { window: windowParam } : {}),
          ...(decisionParam && decisionParam !== "all" ? { decision: decisionParam } : {}),
          ...(timeframeParam && timeframeParam !== "all" ? { timeframe: timeframeParam } : {}),
          ...(superflexParam && superflexParam !== "all" ? { superflex: superflexParam } : {}),
          ...(tePremiumParam && tePremiumParam !== "all" ? { tePremium: tePremiumParam } : {}),
        };
        const report = calibrateValuationFromRanker({
          events,
          playerProfiles: profilesDoc || {},
          filters,
          sport,
        });
        return J({
          ...report,
          provenance: {
            readOnly: true,
            autoMutatesDefaults: false,
            source: "kv:rankings",
            sport,
            rankingsKey: rKey,
            profilesKey: profilesDoc ? pKey : null,
            generatedAt: Date.now(),
            note: "Read-only empirical calibration report derived from saved Player Ranker comparisons. DEFAULT_VALUATION_WEIGHTS and manual overrides are never mutated automatically.",
          },
        });
      }
      if (path === "/api/leagues") {
        if (request.method !== "GET") {
          const denied = requireAdmin();
          if (denied) return denied;
        }
        if (request.method === "GET") {
          const list = await kv.list({ prefix: "league:" });
          const profiles = await Promise.all(list.keys.map((k) => kv.get(k.name, { type: "json" })));
          return J(profiles.filter(Boolean));
        }
        if (request.method === "POST") {
          let b;
          try {
            b = await request.json();
          } catch {
            return J({ error: "bad json" }, 400);
          }
          const name = b.name && String(b.name).trim() || "New League";
          const base = slugify(name);
          let id = base, n = 2;
          while (await kv.get(leagueProfileKey(id))) {
            id = `${base}-${n++}`;
          }
          const profile = { ...b, id, name };
          await kv.put(leagueProfileKey(id), JSON.stringify(profile));
          return J(profile, 201);
        }
        return J({ error: "method" }, 405);
      }
      if (/^\/api\/leagues\/[^/]+\/history$/.test(path)) {
        if (request.method !== "GET") return J({ error: "method" }, 405);
        const id = decodeURIComponent(path.split("/")[3]);
        return J(await kv.get(leagueHistoryKey(id), { type: "json" }) || []);
      }
      if (/^\/api\/leagues\/[^/]+\/restore$/.test(path)) {
        if (request.method !== "POST") return J({ error: "method" }, 405);
        const id = decodeURIComponent(path.split("/")[3]);
        let b;
        try {
          b = await request.json();
        } catch {
          return J({ error: "bad json" }, 400);
        }
        const hist = await kv.get(leagueHistoryKey(id), { type: "json" }) || [];
        const entry = hist.find((h) => h.ts === b.ts);
        if (!entry) return J({ error: "snapshot not found" }, 404);
        const current = await kv.get(leagueProfileKey(id), { type: "json" });
        if (current) hist.unshift({ ts: Date.now(), data: current });
        await kv.put(leagueHistoryKey(id), JSON.stringify(hist.slice(0, 30)));
        await kv.put(leagueProfileKey(id), JSON.stringify(entry.data));
        return J(entry.data);
      }
      if (path.startsWith("/api/leagues/")) {
        const denied = requireAdmin();
        if (denied) return denied;
        const id = decodeURIComponent(path.split("/").pop());
        if (request.method === "PUT") {
          let b;
          try {
            b = await request.json();
          } catch {
            return J({ error: "bad json" }, 400);
          }
          const profile = { ...b, id };
          const prev = await kv.get(leagueProfileKey(id), { type: "json" });
          if (prev) {
            const hist = await kv.get(leagueHistoryKey(id), { type: "json" }) || [];
            hist.unshift({ ts: Date.now(), data: prev });
            await kv.put(leagueHistoryKey(id), JSON.stringify(hist.slice(0, 30)));
          }
          await kv.put(leagueProfileKey(id), JSON.stringify(profile));
          return J(profile);
        }
        if (request.method === "DELETE") {
          if (id === "aeo-keepers") return J({ error: "cannot delete aeo-keepers" }, 400);
          await kv.delete(leagueProfileKey(id));
          await kv.delete(leagueHistoryKey(id));
          await kv.delete(setupKey(id));
          await kv.delete(historyKey(id));
          await kv.delete(mocksIndexKey(id));
          await kv.delete(inSeasonStateKey(id));
          await kv.delete(inSeasonReportsKey(id));
          const mockList = await kv.list({ prefix: `mock:${id}:` });
          const reportList = await kv.list({ prefix: `inseasonReport:${id}:` });
          await Promise.all([...mockList.keys, ...reportList.keys].map((k) => kv.delete(k.name)));
          return J({ ok: true });
        }
        return J({ error: "method" }, 405);
      }
      if (path === "/api/nhl/fantrax-adp") {
        if (request.method !== "GET") return J({ error: "method" }, 405);
        // Draft-room ADP moves quickly before a contest starts. Keep this cache
        // short and version it so a prior failed/stale response is never reused.
        const cacheKey = "nhl:fantrax-adp:v2";
        const cached = await kv.get(cacheKey, { type: "json" });
        if (cached) return J(cached);
        try {
          const apiKey = await fantraxApiKeyFor(kv, env, null);
          if (!apiKey) return J({ error: "No Fantrax API key configured yet. Set one via PUT /api/fantrax-auth/<fantrax league id>, or configure the FANTRAX_API_KEY secret once a multi-league key is approved." }, 400);
          const r = await fetch(fantraxUrl("https://www.fantrax.com/fxea/general/getAdp", { sport: "NHL", start: 1, limit: 2000, order: "ADP", showAllPositions: true }, apiKey), {
            headers: {
              "accept": "application/json, text/plain, */*",
              "user-agent": FANTRAX_UA,
              "referer": "https://www.fantrax.com/"
            }
          });
          if (!r.ok) return J({ error: "Fantrax ADP returned " + r.status }, 502);
          const raw = await r.json();
          if (!Array.isArray(raw)) return J({ error: "Fantrax ADP response was not a list" }, 502);
          const out = raw.map((row) => ({
            name: row && row.name || "",
            adp: Number(row && (row.ADP != null ? row.ADP : row.adp)),
            pos: row && row.pos || "",
            id: row && (row.id || row.fantraxId) || ""
          })).filter((row) => row.name && Number.isFinite(row.adp) && row.adp > 0);
          await kv.put(cacheKey, JSON.stringify(out), { expirationTtl: 10 * 60 });
          return J(out);
        } catch (e) {
          return J({ error: "Fantrax ADP fetch failed: " + e.message }, 502);
        }
      }
      if (path === "/api/nhl/preseason-projections") {
        if (request.method !== "GET") return J({ error: "method" }, 405);
        // This is deliberately raw-stat data, not another provider's fantasy-point
        // ranking. The browser owns the league scoring conversion and blends this
        // feed with the other configured preseason sources.
        const cacheKey = "nhl:preseason-projections:nhl-fantasy-data:v2";
        const cached = await kv.get(cacheKey, { type: "json" });
        if (cached) return J(cached);
        try {
          const [r, hashtagResponse] = await Promise.all([
            fetch("https://nhlfantasydata.com/data/preseason.json"),
            fetch("https://hashtaghockey.com/fantasy-hockey-projections")
          ]);
          if (!r.ok) return J({ error: "NHL Fantasy Data returned " + r.status }, 502);
          const raw = await r.json();
          const rows = (raw.players || []).map((p) => ({
            id: String(p.id || ""), name: p.n || "", gp: Number(p.gp),
            g: Number(p.g), a: Number(p.a), pm: Number(p.pm), ppp: Number(p.ppp),
            sog: Number(p.sog), hit: Number(p.hit), blk: Number(p.blk),
            w: Number(p.w), sv: Number(p.sv), ga: Number(p.ga), sho: Number(p.so),
            // Goalie GAA per 60 minutes, for the categories GAA column.
            gaa: Number(p.gaa)
          })).filter((p) => p.name && Object.values(p).some((v) => typeof v === "number" && Number.isFinite(v)));
          // Hashtag publishes projected rate stats in its public table. Keep this
          // adapter deliberately conservative: only a row with name + projected
          // games is admitted, and all rate stats are converted back to seasonal
          // raw totals before the browser blends/scales them.
          let hashtagRows = [];
          if (hashtagResponse.ok) {
            const html = await hashtagResponse.text();
            const value = (row, key) => {
              const m = row.match(new RegExp(`id=["'][^"']*L${key}_[^"']*["'][^>]*>\\s*([-+]?\\d+(?:\\.\\d+)?)`, "i"));
              return m ? Number(m[1]) : NaN;
            };
            hashtagRows = html.split(/<tr[^>]*>/i).map((row) => {
              const nameMatch = row.match(/Label2_\d+[^>]*>\s*([^<]+?)\s*<\/span>/i);
              const plain = row.replace(/<[^>]*>/g, " ").replace(/&[^;]+;/g, " ").replace(/\s+/g, " ");
              const detail = plain.match(/\s([-+]?\d+(?:\.\d+)?)\s+(?:C|LW|RW|D|G|F)(?:\/[A-Z]+)?\s+[A-Z]{2,3}\s+(\d+(?:\.\d+)?)/);
              const gp = detail ? Number(detail[2]) : NaN;
              const total = (key) => { const n = value(row, key); return Number.isFinite(n) && Number.isFinite(gp) ? n * gp : NaN; };
              return { name: nameMatch && nameMatch[1].trim(), gp, g: total("GOALS"), a: total("ASSISTS"), pm: total("PLUS_MINUS"), ppp: total("PP_POINTS"), sog: total("SHOTS_ON_GOAL"), hit: total("HITS"), blk: total("BLOCKED_SHOTS"), w: total("WIN") };
            }).filter((row) => row.name && Number.isFinite(row.gp));
          }
          const out = {
            generatedAt: raw.generated_at || null,
            sources: [
              { id: "nhl-fantasy-data", label: "NHL Fantasy Data", weight: 1, rows },
              { id: "hashtag-hockey", label: "Hashtag Hockey", weight: 1, rows: hashtagRows }
            ]
          };
          await kv.put(cacheKey, JSON.stringify(out), { expirationTtl: 6 * 60 * 60 });
          return J(out);
        } catch (e) {
          return J({ error: "Preseason projection fetch failed: " + e.message }, 502);
        }
      }
      if (path === "/api/nba/preseason-projections") {
        if (request.method !== "GET") return J({ error: "method" }, 405);
        // Raw season-total stat lines from each source; the browser applies the
        // user's blend weights and the league's scoring. A failed source is reported
        // and skipped, never allowed to sink the others.
        const cacheKey = "nba:preseason-projections:v2";
        const cached = await kv.get(cacheKey, { type: "json" });
        if (cached) return J(cached);
        const results = await Promise.allSettled([nbaHashtagProjections(), nbaCbsProjections(), nbaEspnProjections()]);
        const ids = ["hashtag", "cbs", "espn"];
        const sources = [], errors = {};
        results.forEach((r, i) => {
          if (r.status === "fulfilled" && r.value.length) sources.push({ id: ids[i], rows: r.value, rateOnly: ids[i] === "cbs" });
          else errors[ids[i]] = r.status === "rejected" ? String(r.reason && r.reason.message || r.reason) : "no rows";
        });
        const out = { generatedAt: new Date().toISOString(), sources, errors };
        if (sources.length) await kv.put(cacheKey, JSON.stringify(out), { expirationTtl: 6 * 60 * 60 });
        return J(out, sources.length ? 200 : 502);
      }
      if (path === "/api/nhl/schedule") {
        if (request.method !== "GET") return J({ error: "method" }, 405);
        const start = url.searchParams.get("start") || (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
        const days = Math.min(21, Math.max(1, Number(url.searchParams.get("days")) || 7));
        if (!/^\d{4}-\d{2}-\d{2}$/.test(start)) return J({ error: "start must be YYYY-MM-DD" }, 400);
        const cacheKey = `nhl:sched:${start}:${days}`;
        const cached = await kv.get(cacheKey, { type: "json" });
        if (cached) return J(cached);
        try {
          // NHL's endpoint answers with one game-week per call and hands back the
          // next week's start date, so walk it until `days` are covered. gameType 2
          // is regular season — preseason and playoffs don't score in fantasy.
          const byDate = {};
          let cursor = start;
          let seasonStart = null;
          for (let i = 0; i < 4 && Object.keys(byDate).length < days; i++) {
            const r = await fetch(`https://api-web.nhle.com/v1/schedule/${cursor}`);
            if (!r.ok) return J({ error: "NHL API returned " + r.status }, 502);
            const d = await r.json();
            if (seasonStart === null) seasonStart = d.regularSeasonStartDate || null;
            (d.gameWeek || []).forEach((day) => {
              if (byDate[day.date]) return;
              byDate[day.date] = (day.games || []).filter((g) => g.gameType === 2).map((g) => [g.awayTeam && g.awayTeam.abbrev, g.homeTeam && g.homeTeam.abbrev]);
            });
            if (!d.nextStartDate || d.nextStartDate === cursor) break;
            cursor = d.nextStartDate;
          }
          const dates = Object.keys(byDate).sort().slice(0, days);
          const teams = {};
          const dayCounts = {};
          dates.forEach((date) => {
            const games = byDate[date] || [];
            dayCounts[date] = games.length;
            games.forEach((pair) => pair.forEach((ab) => {
              if (!ab) return;
              (teams[ab] = teams[ab] || []).push(date);
            }));
          });
          const out = { start, seasonStart, days: dates, dayCounts, teams };
          await kv.put(cacheKey, JSON.stringify(out), { expirationTtl: 6 * 60 * 60 });
          return J(out);
        } catch (e) {
          return J({ error: "NHL schedule fetch failed: " + e.message }, 502);
        }
      }
      if (path === "/api/nba/schedule/refresh") {
        const denied = requireAdmin();
        if (denied) return denied;
        if (request.method !== "POST") return J({ error: "method" }, 405);
        let b = {};
        try { b = await request.json(); } catch {}
        const rawSeason = b.season ?? url.searchParams.get("season");
        const parsedSeason = rawSeason != null && rawSeason !== "" ? Number(rawSeason) : NaN;
        const season = Number.isInteger(parsedSeason) && parsedSeason >= 1946 && parsedSeason <= 2100 ? parsedSeason : currentNbaSeason();
        const maxPages = Number(b.maxPages ?? url.searchParams.get("maxPages")) || 4;
        const force = b.force === true || url.searchParams.get("force") === "1";
        const result = await advanceNbaSeasonRefresh(kv, { key: env.BALLDONTLIE_API_KEY, season, maxPages, force });
        return new Response(JSON.stringify(result), {
          status: result.status === "error" ? 502 : 200,
          headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }
        });
      }
      if (path === "/api/nba/schedule") {
        if (request.method !== "GET") return J({ error: "method" }, 405);
        // Reads from the shared BALLDONTLIE canonical season snapshot (24h fresh
        // window, last-known-good fallback retained on outage/stale). Team code
        // aliases are normalized by nba-schedule-source.js.
        const teams = [...new Set((url.searchParams.get("teams") || "").toUpperCase().split(",").map((t) => t.trim()).filter(Boolean))].slice(0, 30);
        if (!teams.length) return J({ error: "Pass ?teams=TEAM1,TEAM2,..." }, 400);
        const { status, body } = await nbaTeamsScheduleResponse(kv, teams);
        return J(body, status);
      }
      if (path === "/api/injuries") {
        if (request.method !== "GET") return J({ error: "method" }, 405);
        const sport = url.searchParams.get("sport");
        if (!["nba", "nhl"].includes(sport)) return J({ error: "Pass ?sport=nba or ?sport=nhl" }, 400);
        // One call covers the whole sport (unlike the per-team schedule
        // routes above), so a single short-lived cache entry per sport is
        // enough -- injury news changes often enough in-season that a long
        // TTL like the season schedules' would go stale fast.
        const cacheKey = `espn:injuries:${sport}`;
        const cached = await kv.get(cacheKey, { type: "json" });
        if (cached) return J(cached);
        try {
          const players = await espnInjuries(sport);
          const out = { fetchedAt: new Date().toISOString(), players };
          await kv.put(cacheKey, JSON.stringify(out), { expirationTtl: 4 * 60 * 60 });
          return J(out);
        } catch (e) { return J({ error: "ESPN injuries request failed: " + e.message }, 502); }
      }
      if (path === "/api/nhl/team-schedule") {
        if (request.method !== "GET") return J({ error: "method" }, 405);
        // Full-season per-team games, for NHL Lineup Budget - mirrors
        // /api/nba/schedule exactly. Distinct from /api/nhl/schedule, which is
        // a short rolling window for Add Radar/streaming, not a season cap.
        const teams = [...new Set((url.searchParams.get("teams") || "").toUpperCase().split(",").map((t) => t.trim()).filter(Boolean))].slice(0, 32);
        if (!teams.length) return J({ error: "Pass ?teams=TEAM1,TEAM2,..." }, 400);
        const errors = {};
        const results = await Promise.all(teams.map(async (team) => {
          const cacheKey = `nhl:fullsched:${team}`;
          const cached = await kv.get(cacheKey, { type: "json" });
          if (cached) return [team, cached];
          try {
            const games = await nhlTeamSeasonSchedule(team);
            await kv.put(cacheKey, JSON.stringify(games), { expirationTtl: 24 * 60 * 60 });
            return [team, games];
          } catch (e) {
            errors[team] = e.message;
            return [team, null];
          }
        }));
        const out = { fetchedAt: new Date().toISOString(), teams: Object.fromEntries(results.filter(([, games]) => games)) };
        if (Object.keys(errors).length) out.errors = errors;
        return J(out, Object.keys(out.teams).length ? 200 : 502);
      }
      if (path.startsWith("/api/import/sleeper/")) {
        const denied = requireAdmin();
        if (denied) return denied;
        if (request.method !== "GET") return J({ error: "method" }, 405);
        const sleeperId = decodeURIComponent(path.split("/").pop());
        try {
          const [league, rosters, users] = await Promise.all([
            fetch(`https://api.sleeper.app/v1/league/${sleeperId}`).then((r) => r.json()),
            fetch(`https://api.sleeper.app/v1/league/${sleeperId}/rosters`).then((r) => r.json()),
            fetch(`https://api.sleeper.app/v1/league/${sleeperId}/users`).then((r) => r.json())
          ]);
          if (!league || league.error) return J({ error: "Sleeper league not found" }, 404);
          let players = await kv.get("sleeper:players:cache", { type: "json" });
          const cachedAt = await kv.get("sleeper:players:ts");
          const stale = !cachedAt || Date.now() - Number(cachedAt) > 24 * 60 * 60 * 1e3;
          if (!players || stale) {
            players = await fetch("https://api.sleeper.app/v1/players/nfl").then((r) => r.json());
            await kv.put("sleeper:players:cache", JSON.stringify(players));
            await kv.put("sleeper:players:ts", String(Date.now()));
          }
          const nameFor = /* @__PURE__ */ __name((userId, rosterId) => {
            const u = (users || []).find((x) => x.user_id === userId);
            return u && (u.display_name || u.username) || `Team ${rosterId}`;
          }, "nameFor");
          const owners = [];
          const ownerSlot = {};
          const rosterLines = [];
          (rosters || []).forEach((r) => {
            const owner = nameFor(r.owner_id, r.roster_id);
            if (!owners.includes(owner)) owners.push(owner);
            ownerSlot[owner] = r.roster_id;
            const keeperIds = new Set((r.keepers || []).map(String));
            (r.players || []).forEach((pid) => {
              const meta = players ? players[pid] : null;
              const name = meta ? `${meta.first_name || ""} ${meta.last_name || ""}`.trim() : String(pid);
              const keeper = keeperIds.has(String(pid)) ? "1" : "NONE";
              rosterLines.push(`${owner}|${name}|FA|${keeper}`);
            });
          });
          return J({
            name: league.name || "Imported League",
            teams: league.total_rosters || owners.length || 12,
            owners,
            ownerSlot,
            rostersRaw: rosterLines.join("\n"),
            platform: "sleeper",
            sleeperLeagueId: sleeperId,
            sport: league.sport ? String(league.sport).toLowerCase() : "nfl",
            // Sleeper's settings.type: 0 redraft, 1 keeper, 2 dynasty.
            leagueType: ["redraft", "keeper", "dynasty"][league.settings?.type],
            _source: "sleeper",
            _sleeperLeagueId: sleeperId,
            _note: "Structure only \u2014 review draft type, superflex, scoring, keeper rules, and dates before saving. Keeper flags reflect Sleeper's keeper list where available; drafted round is not tracked by Sleeper so it's marked FA."
          });
        } catch (e) {
          return J({ error: "Sleeper import failed: " + e.message }, 502);
        }
      }
      if (path === "/api/dynasty/adjust") {
        const denied = requireAdmin();
        if (denied) return denied;
        if (request.method !== "PUT") return J({ error: "method" }, 405);
        let body;
        try { body = await request.json(); } catch { return J({ error: "Invalid JSON body." }, 400); }
        const id = String(body?.id || ""), pct = body?.pct;
        if (!/^\d{1,12}$/.test(id) || !Number.isInteger(pct) || Math.abs(pct) > 50) {
          return J({ error: "Need a player id and a whole percentage from -50 to 50." }, 400);
        }
        const adjust = await kv.get(DYNASTY_ADJUST_KEY, { type: "json" }) || {};
        if (pct) adjust[id] = pct;
        else delete adjust[id];
        await kv.put(DYNASTY_ADJUST_KEY, JSON.stringify(adjust));
        return J({ adjust });
      }
      if (path === "/api/dynasty/leagues" || path === "/api/dynasty/board") {
        const denied = requireAdmin();
        if (denied) return denied;
        if (request.method !== "GET") return J({ error: "method" }, 405);
        const listed = await kv.list({ prefix: "league:" });
        const linked = (await Promise.all(listed.keys.map((k) => kv.get(k.name, { type: "json" }))))
          .filter((p) => p && p.sleeperLeagueId && String(p.sport || "nfl") === "nfl");
        if (path === "/api/dynasty/leagues") return J({ leagues: linked.map((p) => ({ id: p.id, name: p.name || p.id })) });
        const profile = linked.find((p) => p.id === url.searchParams.get("league"));
        if (!profile) return J({ error: "Not a Sleeper-linked NFL league." }, 404);
        try {
          return J(await dynastyBoard(kv, encodeURIComponent(String(profile.sleeperLeagueId))));
        } catch (e) {
          return J({ error: "Dynasty values failed: " + e.message }, 502);
        }
      }
      if (path === "/api/exposure") {
        if (request.method !== "GET") return J({ error: "method" }, 405);
        const current = await kv.get(leagueProfileKey(lg), { type: "json" });
        if (!current) return J({ denominator: 0, counts: {}, leagues: [] });
        const sport = String(current.sport || "nfl");
        const listed = await kv.list({ prefix: "league:" });
        const profiles = (await Promise.all(listed.keys.map((k) => kv.get(k.name, { type: "json" })))).filter(Boolean);
        const counts = {};
        const leagues = [];
        for (const profile of profiles) {
          if (!profile || profile.id === lg || String(profile.sport || "nfl") !== sport) continue;
          // Exposure is portfolio ownership, not mock-draft repetition. Only
          // leagues explicitly marked as official drafted teams contribute.
          if (profile.officialDraft !== true) continue;
          const setup = await kv.get(scoped(setupKey(profile.id), me), { type: "json" });
          const names = savedRosterNames(profile, setup);
          if (!names.length) continue;
          leagues.push({ id: profile.id, name: profile.name || profile.id, rostered: names.length });
          names.forEach((name) => {
            const key = String(name).trim().toLowerCase();
            if (key) counts[key] = (counts[key] || 0) + 1;
          });
        }
        return J({ denominator: leagues.length, counts, leagues });
      }
      if (path.startsWith("/api/fantrax-auth/")) {
        const denied = requireAdmin();
        if (denied) return denied;
        const fxId = decodeURIComponent(path.split("/").pop());
        if (!fxId) return J({ error: "Missing Fantrax league ID" }, 400);
        if (request.method === "PUT") {
          let b;
          try { b = await request.json(); } catch { return J({ error: "bad json" }, 400); }
          const apiKey = String(b.apiKey || "").trim();
          if (!apiKey) return J({ error: "apiKey is required" }, 400);
          await kv.put(fantraxAuthKey(fxId), JSON.stringify({ apiKey, savedAt: new Date().toISOString() }));
          return J({ fxId, saved: true });
        }
        if (request.method === "DELETE") {
          await kv.delete(fantraxAuthKey(fxId));
          return J({ fxId, deleted: true });
        }
        return J({ error: "method" }, 405);
      }
      if (path.startsWith("/api/import/fantrax/")) {
        const denied = requireAdmin();
        if (denied) return denied;
        if (request.method !== "GET") return J({ error: "method" }, 405);
        const fxId = decodeURIComponent(path.split("/").pop());
        if (!fxId) return J({ error: "Missing Fantrax league ID" }, 400);
        try {
          const apiKey = await fantraxApiKeyFor(kv, env, fxId);
          if (!apiKey) return J({ error: "No Fantrax API key configured yet. Set one via PUT /api/fantrax-auth/" + encodeURIComponent(fxId) + ", or configure the FANTRAX_API_KEY secret once a multi-league key is approved." }, 400);
          const base = "https://www.fantrax.com/fxea/general";
          const fxHeaders = { "user-agent": FANTRAX_UA };
          const [info, rosterResp, playerIdsResp] = await Promise.all([
            fetch(fantraxUrl(`${base}/getLeagueInfo`, { leagueId: fxId }, apiKey), { headers: fxHeaders }).then((r) => r.json()),
            fetch(fantraxUrl(`${base}/getTeamRosters`, { leagueId: fxId }, apiKey), { headers: fxHeaders }).then((r) => r.json()),
            fetch(fantraxUrl(`${base}/getPlayerIds`, { sport: "NHL" }, apiKey), { headers: fxHeaders }).then((r) => r.ok ? r.json() : ({})).catch(() => ({}))
          ]);
          const errOf = /* @__PURE__ */ __name((x) => x && x.error && (x.error.message || x.error.code), "errOf");
          if (errOf(info)) return J({ error: "Fantrax: " + errOf(info) }, 404);
          const rostersRaw = rosterResp && rosterResp.rosters || {};
          if (errOf(rosterResp) && !Object.keys(rostersRaw).length) {
            return J({ error: "Fantrax: " + errOf(rosterResp) }, 404);
          }
          const playerInfo = info && info.playerInfo || {};
          const rawIds = playerIdsResp && (playerIdsResp.players || playerIdsResp.playerInfo || playerIdsResp) || {};
          const idMeta = {};
          if (Array.isArray(rawIds)) {
            rawIds.forEach((m) => {
              const id = m && (m.fantraxId || m.id || m.playerId);
              if (id) idMeta[String(id)] = m;
            });
          } else if (rawIds && typeof rawIds === "object") {
            Object.entries(rawIds).forEach(([key, m]) => {
              if (!m || typeof m !== "object") return;
              const id = m.fantraxId || m.id || m.playerId || key;
              idMeta[String(id)] = m;
            });
          }
          const nameOf = /* @__PURE__ */ __name((pid) => {
            const m = idMeta[String(pid)] || {};
            const legacy = playerInfo[pid] || playerInfo[String(pid)] || {};
            return m.name || m.playerName || m.fullName || legacy.name || legacy.playerName || legacy.fullName ||
              [m.firstName, m.lastName].filter(Boolean).join(" ").trim() ||
              [legacy.firstName, legacy.lastName].filter(Boolean).join(" ").trim() || String(pid);
          }, "nameOf");
          const posOf = /* @__PURE__ */ __name((pid, rosterItem) => {
            const m = playerInfo[pid] || playerInfo[String(pid)] || {};
            const global = idMeta[String(pid)] || {};
            const raw = m.eligiblePos || m.eligiblePositions || m.positions || m.positionEligibility || m.position ||
              rosterItem && (rosterItem.eligiblePos || rosterItem.eligiblePositions || rosterItem.positions || rosterItem.position) ||
              global.positions || global.position || "";
            const vals = Array.isArray(raw) ? raw : String(raw).split(/[,/|+]/);
            return [...new Set(vals.map((x) => String(x && (x.position || x) || "").trim().toUpperCase()).filter(Boolean))].join("/");
          }, "posOf");
          const teamInfo = info && info.teamInfo || {};
          const teamIds = Object.keys(rostersRaw).length ? Object.keys(rostersRaw) : Object.keys(teamInfo);
          const owners = [];
          const ownerSlot = {};
          const rosterLines = [];
          const platformEligibility = {};
          Object.keys(playerInfo).forEach((pid) => {
            const nm = nameOf(pid), pos = posOf(pid, null);
            if (nm && nm !== String(pid) && pos) platformEligibility[String(nm).toLowerCase()] = pos;
          });
          let unresolved = 0;
          teamIds.forEach((tid, i) => {
            const entry = rostersRaw[tid] || {};
            const meta = teamInfo[tid] || {};
            let owner = entry.teamName || meta.name || `Team ${i + 1}`;
            let uniq = owner, suffix = 2;
            while (owners.includes(uniq)) uniq = `${owner} (${suffix++})`;
            owner = uniq;
            owners.push(owner);
            ownerSlot[owner] = i + 1;
            (entry.rosterItems || []).forEach((it) => {
              const pid = it && it.id;
              const nm = nameOf(pid), pos = posOf(pid, it);
              if (nm === String(pid)) unresolved++;
              if (nm && nm !== String(pid) && pos) platformEligibility[String(nm).toLowerCase()] = pos;
              rosterLines.push(`${owner}|${nm}|FA|NONE`);
            });
          });
          const fxDraft = String(info && (info.draftType || info.draftSettings && info.draftSettings.draftType) || "").toUpperCase();
          const draftType = fxDraft.includes("AUCTION") ? "auction" : fxDraft.includes("SNAKE") ? "snake" : fxDraft.includes("LINEAR") || fxDraft.includes("STRAIGHT") ? "linear" : "";
          const rosterSize = info && info.rosterInfo && info.rosterInfo.maxTotalPlayers || null;
          const notes = ["Structure only — review scoring, keeper rules and dates before saving."];
          if (draftType) notes.push(`Fantrax reports a ${draftType} draft.`);
          if (unresolved) notes.push(`${unresolved} roster entries kept their Fantrax player id because the player dictionary did not name them.`);
          notes.push("Fantrax roster data carries no drafted round or keeper flag, so players are marked FA/NONE.");
          // A Fantrax league declares the slots it actually rosters, and hockey leagues
          // there commonly use one combined forward slot (F) rather than C/LW/RW. Read
          // that from the league's own constraints rather than assuming either shape —
          // the built-in Fantrax profile hardcodes F/D/G, but a real league may differ.
          // rosterPositions is the field the app already resolves positions through.
          const constraintCodes = (() => {
            const pc = info && info.rosterInfo && info.rosterInfo.positionConstraints;
            if (!pc) return [];
            const raw = Array.isArray(pc) ? pc.map((x) => x && (x.position || x.posId || x.code || x.id)) : Object.keys(pc);
            const known = ["C", "LW", "RW", "F", "W", "D", "G"];
            return [...new Set(raw.map((x) => String(x || "").toUpperCase().trim()))].filter((x) => known.includes(x));
          })();
          let rosterPositions = null;
          if (constraintCodes.includes("F") && !constraintCodes.includes("C")) {
            rosterPositions = ["F", "D", "G"].filter((x) => constraintCodes.includes(x));
            notes.push("This league rosters one combined forward slot (F), so forwards are treated as F and nobody is multi-eligible.");
          } else if (constraintCodes.length) {
            rosterPositions = ["C", "LW", "RW", "D", "G"].filter((x) => constraintCodes.includes(x));
          }
          return J({
            name: info && info.leagueName || "Imported Fantrax League",
            teams: teamIds.length || 12,
            owners,
            ownerSlot,
            rostersRaw: rosterLines.join("\n"),
            draftType,
            rosterSize,
            sport: "nhl",
            platform: "fantrax",
            platformEligibility: { fantrax: platformEligibility },
            rosterPositions,
            _source: "fantrax",
            _fantraxLeagueId: fxId,
            _note: notes.join(" ")
          });
        } catch (e) {
          return J({ error: "Fantrax import failed: " + e.message }, 502);
        }
      }
      if (path.startsWith("/api/import/mfl/")) {
        const denied = requireAdmin();
        if (denied) return denied;
        if (request.method !== "GET") return J({ error: "method" }, 405);
        const mflId = decodeURIComponent(path.split("/").pop());
        const year = url.searchParams.get("year") || String((/* @__PURE__ */ new Date()).getFullYear());
        const mflGet = /* @__PURE__ */ __name((type) => fetch(`https://api.myfantasyleague.com/${year}/export?TYPE=${type}&L=${mflId}&JSON=1`, {
          headers: { "User-Agent": "aeo-draft-lab/1.0" }
        }).then((r) => r.json()), "mflGet");
        try {
          const [leagueData, rostersData] = await Promise.all([mflGet("league"), mflGet("rosters")]);
          const league = leagueData && leagueData.league;
          if (!league || leagueData.error) return J({ error: "MFL league not found" }, 404);
          const playersCacheKey = `mfl:players:${year}`;
          let players = await kv.get(playersCacheKey, { type: "json" });
          const cachedAt = await kv.get(`${playersCacheKey}:ts`);
          const stale = !cachedAt || Date.now() - Number(cachedAt) > 24 * 60 * 60 * 1e3;
          if (!players) {
            const pd = await mflGet("players");
            const list = pd && pd.players && pd.players.player || [];
            players = {};
            list.forEach((p) => {
              players[p.id] = p;
            });
            await kv.put(playersCacheKey, JSON.stringify(players));
            await kv.put(`${playersCacheKey}:ts`, String(Date.now()));
          } else if (stale) {
            ctx.waitUntil(mflGet("players").then((pd) => {
              const list = pd && pd.players && pd.players.player || [];
              const fresh = {};
              list.forEach((p) => {
                fresh[p.id] = p;
              });
              return Promise.all([
                kv.put(playersCacheKey, JSON.stringify(fresh)),
                kv.put(`${playersCacheKey}:ts`, String(Date.now()))
              ]);
            }));
          }
          const nameFor = /* @__PURE__ */ __name((id) => {
            const p = players[id];
            if (!p) return `Player ${id}`;
            const [last, first] = String(p.name || "").split(",").map((s) => s.trim());
            return first ? `${first} ${last}` : p.name || `Player ${id}`;
          }, "nameFor");
          const divisionDefs = league.conferences && league.conferences.conference && league.conferences.conference.length && league.conferences.conference || league.divisions && league.divisions.division || [];
          const franchisesAll = league.franchises && league.franchises.franchise || [];
          const requestedDivision = url.searchParams.get("division");
          if (divisionDefs.length > 1 && !requestedDivision) {
            const counts = {};
            franchisesAll.forEach((f) => {
              counts[f.division] = (counts[f.division] || 0) + 1;
            });
            return J({
              name: league.name || "Imported League",
              needsDivision: true,
              divisions: divisionDefs.map((d) => ({ id: d.id, name: d.name, teams: counts[d.id] || 0 })),
              _note: "This league has multiple divisions/conferences, each independently drafted/managed. Pick one to import as its own league profile \u2014 re-request with ?division=<id>."
            });
          }
          const franchises = requestedDivision ? franchisesAll.filter((f) => f.division === requestedDivision) : franchisesAll;
          const divisionName = requestedDivision ? (divisionDefs.find((d) => d.id === requestedDivision) || {}).name || requestedDivision : null;
          const ownerById = {};
          const owners = [];
          const ownerSlot = {};
          franchises.forEach((f, i) => {
            const owner = f.name || `Team ${f.id}`;
            ownerById[f.id] = owner;
            owners.push(owner);
            ownerSlot[owner] = i + 1;
          });
          const rosterFranchises = (rostersData && rostersData.rosters && rostersData.rosters.franchise || []).filter(
            (f) => ownerById[f.id]
          );
          const rosterLines = [];
          rosterFranchises.forEach((f) => {
            const owner = ownerById[f.id];
            const list = f.player ? Array.isArray(f.player) ? f.player : [f.player] : [];
            list.forEach((p) => {
              rosterLines.push(`${owner}|${nameFor(p.id)}|FA|NONE`);
            });
          });
          return J({
            name: divisionName ? `${league.name || "Imported League"} \u2014 ${divisionName}` : league.name || "Imported League",
            teams: franchises.length || 12,
            owners,
            ownerSlot,
            rostersRaw: rosterLines.join("\n"),
            _source: "mfl",
            _mflLeagueId: mflId,
            _mflYear: year,
            _mflDivision: requestedDivision || null,
            _note: "Structure only \u2014 review draft type, superflex, scoring, keeper rules, and dates before saving. MFL doesn't expose a keeper flag or draft round via this export, so every player comes back FA/NONE \u2014 set keepers on Teams & Keepers after saving."
          });
        } catch (e) {
          return J({ error: "MFL import failed: " + e.message }, 502);
        }
      }
      if (path === "/api/data-sources/sync") {
        const denied = requireAdmin();
        if (denied) return denied;
        if (request.method !== "POST") return J({ error: "method" }, 405);
        const profile = await kv.get(leagueProfileKey(lg), { type: "json" });
        if (!profile) return J({ error: "league profile not found" }, 404);
        try {
          return J(await syncLeagueSnapshot(env, kv, url, profile), 201);
        } catch (e) {
          return J({ error: e.message }, 502);
        }
      }
      if (path === "/api/injury-log") {
        const denied = requireAdmin();
        if (denied) return denied;
        if (request.method !== "GET") return J({ error: "method" }, 405);
        return J(await kv.get(INJURY_LOG_KEY, { type: "json" }) || {});
      }
      if (path === "/api/data-sources") {
        const denied = requireAdmin();
        if (denied) return denied;
        const configKey = leagueSourceConfigKey(lg);
        if (request.method === "GET") {
          const config = await kv.get(configKey, { type: "json" }) || {};
          const snapshot = await kv.get(leagueSnapshotKey(lg), { type: "json" });
          return J({
            enabled: config.enabled !== false,
            yahooEnabled: config.yahooEnabled !== false,
            fantasyProsEnabled: config.fantasyProsEnabled !== false,
            fantasyProsConfigured: !!config.fantasyProsLeagueKey,
            syncedAt: snapshot && snapshot.syncedAt || null,
            coverage: snapshot && snapshot.coverage || null,
            freshness: snapshot && snapshot.freshness || null,
            budgets: snapshot && snapshot.budgets || null,
            sourceStatus: snapshot && snapshot.sourceStatus || null,
            irCheck: await kv.get(irCheckKey(lg), { type: "json" })
          });
        }
        if (request.method === "PUT") {
          let b;
          try {
            b = await request.json();
          } catch {
            return J({ error: "bad json" }, 400);
          }
          const existing = await kv.get(configKey, { type: "json" }) || {};
          const supplied = b.fantasyProsUrlOrKey || b.fantasyProsLeagueKey || "";
          const parsed = supplied ? fantasyProsLeagueKey(supplied) : "";
          if (supplied && !parsed) return J({ error: "Paste a valid FantasyPros NFL MyPlaybook league URL or nfl~ league key." }, 400);
          const config = {
            ...existing,
            enabled: b.enabled == null ? existing.enabled !== false : !!b.enabled,
            yahooEnabled: b.yahooEnabled == null ? existing.yahooEnabled !== false : !!b.yahooEnabled,
            fantasyProsEnabled: b.fantasyProsEnabled == null ? existing.fantasyProsEnabled !== false : !!b.fantasyProsEnabled,
            updatedAt: Date.now()
          };
          if (parsed) config.fantasyProsLeagueKey = parsed;
          if (b.clearFantasyProsKey) delete config.fantasyProsLeagueKey;
          await kv.put(configKey, JSON.stringify(config));
          return J({ ok: true, fantasyProsConfigured: !!config.fantasyProsLeagueKey });
        }
        return J({ error: "method" }, 405);
      }
      if (path === "/api/league-data") {
        if (request.method !== "GET") return J({ error: "method" }, 405);
        const snapshot = await kv.get(leagueSnapshotKey(lg), { type: "json" });
        return snapshot ? J(snapshot) : J({ error: "no league snapshot yet" }, 404);
      }
      if (path === "/api/mobile/devices" || path.startsWith("/api/mobile/devices/")) {
        const denied = requireAdmin();
        if (denied) return denied;
        const key = mobileDevicesKey(me.id);
        const existingDoc = await kv.get(key, { type: "json" }) || { devices: [] };
        const existingDevices = Array.isArray(existingDoc.devices) ? existingDoc.devices : [];
        if (path === "/api/mobile/devices") {
          if (request.method === "GET") {
            return privateJson({
              apnsConfigured: apnsConfigured(env),
              count: existingDevices.length,
              devices: existingDevices.map(sanitizeDeviceRecord)
            });
          }
          if (request.method === "POST") {
            let b;
            try { b = await request.json(); } catch { return privateJson({ error: "bad json" }, 400); }
            const token = normalizeDeviceToken(b?.deviceToken || b?.token);
            if (!token) return privateJson({ error: "Valid hex APNs deviceToken is required." }, 400);
            const tokenHash = await sha256Hex(token);
            const now = Date.now();
            const environment = String(b?.environment || "production").toLowerCase() === "sandbox" ? "sandbox" : "production";
            const deviceName = String(b?.deviceName || "iPhone").replace(/[\r\n\t]+/g, " ").trim().slice(0, 64) || "iPhone";
            const bundleId = String(b?.bundleId || env.APNS_BUNDLE_ID || DEFAULT_BUNDLE_ID).trim().slice(0, 128);
            const prev = existingDevices.find((d) => d.tokenHash === tokenHash);
            const nextRec = {
              tokenHash,
              token,
              environment,
              deviceName,
              bundleId,
              registeredAt: prev?.registeredAt || now,
              updatedAt: now
            };
            const merged = [nextRec, ...existingDevices.filter((d) => d.tokenHash !== tokenHash)].slice(0, MAX_DEVICES_PER_USER);
            await kv.put(key, JSON.stringify({ devices: merged, updatedAt: now }));
            return privateJson({
              ok: true,
              apnsConfigured: apnsConfigured(env),
              device: sanitizeDeviceRecord(nextRec),
              count: merged.length
            }, prev ? 200 : 201);
          }
          return privateJson({ error: "method" }, 405);
        }
        if (request.method === "DELETE") {
          const targetHash = decodeURIComponent(path.slice("/api/mobile/devices/".length)).trim().toLowerCase();
          if (!/^[a-f0-9]{64}$/.test(targetHash)) return privateJson({ error: "Invalid device tokenHash." }, 400);
          const remaining = existingDevices.filter((d) => d.tokenHash !== targetHash);
          if (remaining.length !== existingDevices.length) {
            await kv.put(key, JSON.stringify({ devices: remaining, updatedAt: Date.now() }));
          }
          return privateJson({ ok: true, removed: remaining.length !== existingDevices.length, count: remaining.length });
        }
        return privateJson({ error: "method" }, 405);
      }
      if (path === "/api/mobile/push/prefs") {
        const denied = requireAdmin();
        if (denied) return denied;
        const pKey = mobilePushPrefsKey(me.id);
        const devicesDoc = await kv.get(mobileDevicesKey(me.id), { type: "json" });
        const registeredDevices = Array.isArray(devicesDoc?.devices) ? devicesDoc.devices.length : 0;
        if (request.method === "GET") {
          const stored = await kv.get(pKey, { type: "json" });
          const prefs = { ...DEFAULT_PUSH_PREFS, ...(stored || {}) };
          return privateJson({
            apnsConfigured: apnsConfigured(env),
            registeredDevices,
            prefs
          });
        }
        if (request.method === "PUT" || request.method === "POST") {
          let b;
          try { b = await request.json(); } catch { return privateJson({ error: "bad json" }, 400); }
          const existing = await kv.get(pKey, { type: "json" });
          const prefs = normalizePushPrefs(b, existing || DEFAULT_PUSH_PREFS);
          await kv.put(pKey, JSON.stringify(prefs));
          return privateJson({
            ok: true,
            apnsConfigured: apnsConfigured(env),
            registeredDevices,
            prefs
          });
        }
        return privateJson({ error: "method" }, 405);
      }
      if (path === "/api/mobile/push/preview") {
        const denied = requireAdmin();
        if (denied) return denied;
        if (request.method !== "GET") return privateJson({ error: "method" }, 405);
        const includeSent = url.searchParams.get("includeSent") === "1";
        const res = await dispatchMobilePushForUser(env, kv, me.id, {
          dryRun: true,
          force: includeSent,
          ignoreQuietHours: true
        });
        return privateJson(res);
      }
      if (path === "/api/mobile/push/dispatch") {
        const denied = requireAdmin();
        if (denied) return denied;
        if (request.method !== "POST") return privateJson({ error: "method" }, 405);
        let b = {};
        try { b = await request.json(); } catch {}
        const dryRun = b?.dryRun === true || url.searchParams.get("dryRun") === "1";
        const force = b?.force === true;
        const ignoreQuietHours = b?.ignoreQuietHours === true;
        const res = await dispatchMobilePushForUser(env, kv, me.id, {
          dryRun,
          force,
          ignoreQuietHours
        });
        return privateJson(res);
      }
      if (path === "/api/inseason/briefing") {
        const denied = requireAdmin();
        if (denied) return denied;
        if (request.method !== "GET") return J({ error: "method" }, 405);
        return J(await buildCurrentDailyBriefing(kv));
      }
      if (path === "/api/inseason/briefings") {
        const denied = requireAdmin();
        if (denied) return denied;
        if (request.method !== "GET") return J({ error: "method" }, 405);
        const dateParam = url.searchParams.get("date");
        if (dateParam) {
          if (!/^\d{4}-\d{2}-\d{2}(?::night)?$/.test(dateParam)) return J({ error: "date must be YYYY-MM-DD (optional :night)" }, 400);
          const rec = await kv.get(briefKey(dateParam), { type: "json" });
          return rec ? J(rec) : J({ error: "No saved briefing for " + dateParam }, 404);
        }
        const entries = await kv.get(BRIEF_INDEX_KEY, { type: "json" }) || [];
        return J({ count: entries.length, entries });
      }
      if (path === "/api/inseason/briefings/save") {
        const denied = requireAdmin();
        if (denied) return denied;
        if (request.method !== "POST") return J({ error: "method" }, 405);
        const res = await persistDailyBriefing(kv);
        return J({ ok: true, date: res.date, written: res.written, briefing: res.briefing });
      }
      if (path === "/api/opinions") {
        const denied = requireAdmin();
        if (denied) return denied;
        const sport = String(url.searchParams.get("sport") || "nba").toLowerCase();
        if (!["nfl", "nba", "nhl"].includes(sport)) return J({ error: "sport must be nfl, nba, or nhl" }, 400);
        const key = opinionsKey(sport);
        if (request.method === "GET") {
          const doc = await kv.get(key, { type: "json" }) || { sport, updatedAt: null, records: {} };
          return J({ sport, updatedAt: doc.updatedAt, count: Object.keys(doc.records || {}).length, opinions: Object.values(doc.records || {}) });
        }
        if (request.method === "POST") {
          let b;
          try { b = await request.json(); } catch { return J({ error: "bad json" }, 400); }
          const existing = await kv.get(key, { type: "json" }) || { sport, updatedAt: null, records: {} };
          try {
            const { doc, entry } = upsertOpinion(existing, { ...b, sport });
            await kv.put(key, JSON.stringify(doc));
            return J({ ok: true, opinion: entry }, 201);
          } catch (e) {
            return J({ error: e.message }, 400);
          }
        }
        return J({ error: "method" }, 405);
      }
      if (path === "/api/opinions/review-triggers") {
        const denied = requireAdmin();
        if (denied) return denied;
        if (request.method !== "POST") return J({ error: "method" }, 405);
        const sport = String(url.searchParams.get("sport") || "nba").toLowerCase();
        if (!["nfl", "nba", "nhl"].includes(sport)) return J({ error: "sport must be nfl, nba, or nhl" }, 400);
        let b;
        try { b = await request.json(); } catch { return J({ error: "bad json" }, 400); }
        const doc = await kv.get(opinionsKey(sport), { type: "json" }) || { sport, updatedAt: null, records: {} };
        const catalysts = Array.isArray(b?.catalysts) ? b.catalysts : [];
        const rankDeltaThreshold = Number.isFinite(Number(b?.rankDeltaThreshold)) ? Number(b.rankDeltaThreshold) : undefined;
        return J(detectOpinionTriggers(doc, catalysts, rankDeltaThreshold != null ? { rankDeltaThreshold } : {}));
      }
      if (path.startsWith("/api/tools/")) {
        const denied = requireAdmin();
        if (denied) return denied;
        const tool = path.slice("/api/tools/".length);
        const profile = await kv.get(leagueProfileKey(lg), { type: "json" });
        if (!profile) return J({ error: "League profile not found.", leagueId: lg }, 404);
        const safeProfile = {
          id: profile.id,
          name: profile.name || profile.id,
          sport: profile.sport || "nfl",
          platform: profile.platform || "yahoo",
          scoringMode: profile.scoringMode || null,
          leagueType: profile.leagueType || null,
          draftType: profile.draftType || null,
          teams: profile.teams || null,
          irSlots: profile.irSlots || 0,
          lineupPeriod: profile.lineupPeriod || null,
          seasonEndDate: profile.seasonEndDate || null
        };
        if (tool === "league_snapshot") {
          if (request.method !== "GET") return J({ error: "method" }, 405);
          const [snapshot, coverage, settings, txnScan, irCheck, rotoCurrent, auctionResults] = await Promise.all([
            kv.get(leagueSnapshotKey(lg), { type: "json" }),
            kv.get(coverageKey(lg), { type: "json" }),
            kv.get(settingsSnapshotKey(lg), { type: "json" }),
            kv.get(txnScanKey(lg), { type: "json" }),
            kv.get(irCheckKey(lg), { type: "json" }),
            kv.get(rotoCurrentKey(lg), { type: "json" }),
            kv.get(auctionResultsKey(lg), { type: "json" })
          ]);
          return J({
            tool,
            leagueId: lg,
            provenance: {
              snapshotAt: snapshot?.syncedAt || coverage?.checkedAt || null,
              source: snapshot?.coverage?.roster || safeProfile.platform,
              readOnly: true,
              assumptions: ["Cached KV snapshot only; never triggers live platform writes."]
            },
            data: {
              profile: safeProfile,
              coverage: coverage || null,
              snapshot: snapshot || null,
              irCheck: irCheck || null,
              settings: settings ? { checkedAt: settings.checkedAt, summary: settings.summary, manualIlEligibleStatuses: settings.manualIlEligibleStatuses || null, unacknowledgedChanges: settings.unacknowledgedChanges || [] } : null,
              transactions: txnScan || null,
              hasRotoCurrent: !!rotoCurrent,
              rotoCurrentFetchedAt: rotoCurrent?.fetchedAt || null,
              auctionResultsCount: auctionResults?.count || 0
            }
          });
        }
        if (tool === "standings_forecast" || tool === "category_gaps" || tool === "trade_partners") {
          const teamId = url.searchParams.get("teamId") || undefined;
          const topN = Math.min(20, Math.max(1, Number(url.searchParams.get("topN")) || 5));
          const sourceParam = url.searchParams.get("source") || "current";
          if (!["nba", "nhl"].includes(safeProfile.sport)) {
            return J({ error: `${tool} supports NBA and NHL roto leagues.` }, 400);
          }
          const categories = SportConfig.rotoCategories(safeProfile.sport, profile);
          let standings = null;
          let provenanceSource = "";
          let snapshotAt = null;
          let assumptions = [];

          if (request.method === "POST") {
            let b;
            try { b = await request.json(); } catch { return J({ error: "bad json" }, 400); }
            if (!Array.isArray(b?.rawTeams) || !b.rawTeams.length) {
              return J({ error: "POST body must include rawTeams: [{id,name,mine,players:[...]}]." }, 400);
            }
            const projected = projectServerRoto({
              league: profile,
              sportId: safeProfile.sport,
              rawTeams: b.rawTeams,
              schedulesByTeam: b.schedulesByTeam || null,
              overrides: b.overrides || {},
              coverage: b.coverage
            });
            standings = projected.standings;
            provenanceSource = projected.calendarMode ? "server_roto_calendar" : "server_roto_aggregate";
            snapshotAt = Date.now();
            assumptions = [
              projected.calendarMode
                ? "Day-by-day calendar allocation from caller-supplied schedules."
                : "Season-aggregate allocation (no complete team schedules supplied).",
              "Uses shared public/player-pools.js and public/sport-config.js."
            ];
            if (tool === "standings_forecast") {
              return J({
                tool,
                leagueId: lg,
                provenance: { snapshotAt, source: provenanceSource, readOnly: true, assumptions },
                data: {
                  calendarMode: projected.calendarMode,
                  unmatched: projected.unmatched,
                  categories: projected.categories,
                  standings
                }
              });
            }
          } else if (request.method === "GET") {
            if (sourceParam === "current" && tool !== "standings_forecast") {
              const current = await kv.get(rotoCurrentKey(lg), { type: "json" });
              if (!current?.teams?.length) {
                return J({ error: "No live Yahoo roto standings cached yet for this league (rotoCurrent). Sync standings or POST rawTeams." }, 404);
              }
              standings = RotoForecast.standings(current.teams, categories);
              provenanceSource = "yahoo_roto_current";
              snapshotAt = current.fetchedAt || null;
              assumptions = ["Computed directly from cached Yahoo season-to-date category totals."];
            } else {
              return J({ error: "Pass POST rawTeams for server-side forecast projection, or use GET on category_gaps/trade_partners with cached Yahoo rotoCurrent." }, 400);
            }
          } else {
            return J({ error: "method" }, 405);
          }

          if (tool === "category_gaps") {
            const result = CategoryGaps.categoryGaps(standings, categories, teamId);
            if (!result) return J({ error: "Target team not found in standings." }, 404);
            return J({
              tool,
              leagueId: lg,
              provenance: { snapshotAt, source: provenanceSource, readOnly: true, assumptions },
              data: {
                ...result,
                closestOpportunities: CategoryGaps.closestOpportunities(result, 3),
                mostAtRisk: CategoryGaps.mostAtRisk(result, 3)
              }
            });
          }
          const partners = TradePartners.tradePartners(standings, categories, teamId, { topN });
          if (!partners) return J({ error: "Target team not found in standings." }, 404);
          return J({
            tool,
            leagueId: lg,
            provenance: { snapshotAt, source: provenanceSource, readOnly: true, assumptions },
            data: partners
          });
        }
        if (tool === "roto_progression") {
          if (request.method !== "GET") return J({ error: "method" }, 405);
          const teamId = url.searchParams.get("teamId") || undefined;
          try {
            return J(await toolRotoProgressionFromCache(kv, lg, teamId));
          } catch (err) {
            const msg = String(err?.message || "Failed to compute roto progression.");
            const status = /not found|No live Yahoo roto standings/i.test(msg) ? 404 : 400;
            return J({ error: msg }, status);
          }
        }
        if (tool === "auction_review") {
          if (request.method !== "GET" && request.method !== "POST") return J({ error: "method" }, 405);
          const cached = await kv.get(auctionResultsKey(lg), { type: "json" });
          const body = request.method === "POST" ? await request.json().catch(() => ({})) : {};
          const rawPurchases = Array.isArray(body?.purchases)
            ? body.purchases
            : (cached?.results || []).filter((r) => !r.keeper && r.cost != null).map((r) => ({ team: r.team, player: r.name, cost: r.cost }));
          if (!rawPurchases.length) {
            return J({ error: "No auction purchases found in cache; sync official Yahoo draft results or POST purchases." }, 404);
          }
          const valuesByPlayer = body?.valuesByPlayer || {};
          const topN = Math.min(20, Math.max(1, Number(url.searchParams.get("topN") || body?.topN) || 5));
          return J({
            tool,
            leagueId: lg,
            provenance: {
              snapshotAt: cached?.fetchedAt || null,
              source: Array.isArray(body?.purchases) ? "caller_supplied" : "yahoo_auction_results",
              readOnly: true,
              assumptions: ["Unvalued players are explicitly excluded from surplus totals rather than assigned guessed values."]
            },
            data: AuctionReview.reviewAuction(rawPurchases, valuesByPlayer, { topN })
          });
        }
        return J({ error: `Unknown tool: ${tool}` }, 404);
      }
      if (path === "/api/inseason/waiver-opportunities") {
        const denied = requireAdmin();
        if (denied) return denied;
        if (request.method !== "GET") return J({ error: "method" }, 405);
        const targetId = leagueId(url);
        const limitParam = Math.min(50, Math.max(1, Number(url.searchParams.get("limit")) || 15));
        const report = await computeWaiverOpportunitiesForLeague(kv, targetId, { limit: limitParam, env });
        if (!report) {
          return J({ error: "No league snapshot or transaction scan cached for this league yet." }, 404);
        }
        return J(report);
      }
      if (path === "/api/inseason/roto-start-worthiness") {
        const denied = requireAdmin();
        if (denied) return denied;
        if (request.method !== "GET") return J({ error: "method" }, 405);
        const targetId = leagueId(url);
        const [profile, snapshot, settingsRecord] = await Promise.all([
          kv.get(leagueProfileKey(targetId), { type: "json" }),
          kv.get(leagueSnapshotKey(targetId), { type: "json" }),
          kv.get(settingsSnapshotKey(targetId), { type: "json" })
        ]);
        const resolvedProfile = profile || { id: targetId, name: targetId, sport: "nba", platform: "yahoo" };
        const sport = resolvedProfile.sport || "nba";
        if (sport !== "nba" && sport !== "nhl") {
          return J({ error: "Roto start-worthiness is only supported for NBA and NHL leagues." }, 400);
        }
        const roster = Array.isArray(snapshot?.roster) ? snapshot.roster : [];
        if (!roster.length) {
          return J({ error: "No roster snapshot cached for this league." }, 404);
        }
        const { result, meta } = await computeRotoStartWorthinessForLeague(kv, resolvedProfile, roster, { settingsRecord });
        return J({
          leagueId: targetId,
          leagueName: resolvedProfile.name || targetId,
          sport,
          provenance: {
            readOnly: true,
            evaluatedAt: result.evaluatedAt,
            rosterSyncedAt: snapshot?.syncedAt || null,
            ...meta
          },
          capSummary: result.capSummary,
          contestedCategories: result.contestedCategories,
          evaluations: result.evaluations,
          evaluationsByKey: result.evaluationsByKey,
          evaluationsByName: result.evaluationsByName
        });
      }
      if (path === "/api/inseason/coverage") {
        const denied = requireAdmin();
        if (denied) return denied;
        if (request.method !== "GET") return J({ error: "method" }, 405);
        const requestedLeague = url.searchParams.get("league");
        const refreshSettings = url.searchParams.get("refreshSettings") === "1";
        const runAudit = url.searchParams.get("runAudit") === "1";
        if (requestedLeague) {
          const targetId = leagueId(url);
          const profile = await kv.get(leagueProfileKey(targetId), { type: "json" }) || { id: targetId, name: targetId, platform: "yahoo" };
          const isSleeper = profile.platform === "sleeper" || !!profile.sleeperLeagueId;
          if (isSleeper && (refreshSettings || runAudit)) {
            try {
              const res = await syncSleeperInseason(kv, profile, { forceSettings: refreshSettings });
              const { entry } = await updateCoverageLedger(kv, { ...profile, platform: "sleeper" }, { snapshot: res.snapshot, irState: res.irState || null, settingsRecord: res.settingsRecord, transactionScan: res.txnScan, lineupAudit: res.lineupAudit, failure: res.failure });
              return J(entry);
            } catch (e) {
              return J({ error: "Sleeper in-season sync failed: " + e.message }, 502);
            }
          }
          const isFantrax = profile.platform === "fantrax" || !!profile.fantraxLeagueId;
          if (isFantrax && (refreshSettings || runAudit)) {
            try {
              const res = await syncFantraxInseason(env, kv, profile, { forceSettings: refreshSettings });
              const { entry } = await updateCoverageLedger(kv, { ...profile, platform: "fantrax" }, { snapshot: res.snapshot, irState: null, settingsRecord: res.settingsRecord, transactionScan: null, lineupAudit: res.lineupAudit, failure: res.failure });
              return J(entry);
            } catch (e) {
              return J({ error: "Fantrax in-season sync failed: " + e.message }, 502);
            }
          }
          let settingsRecord = await kv.get(settingsSnapshotKey(targetId), { type: "json" });
          if (refreshSettings && (profile.platform === "yahoo" || profile.yahooLeagueId || profile.yahooLeagueKey)) {
            try {
              settingsRecord = await refreshLeagueSettingsSnapshot(env, kv, url, profile, { force: true });
            } catch (e) {
              return J({ error: "Yahoo settings refresh failed: " + e.message }, 502);
            }
          }
          const stored = await kv.get(coverageKey(targetId), { type: "json" });
          if (stored && !refreshSettings && !runAudit) return J(stored);
          const snapshot = await kv.get(leagueSnapshotKey(targetId), { type: "json" });
          const irState = await kv.get(irCheckKey(targetId), { type: "json" });
          let txnScan = await kv.get(txnScanKey(targetId), { type: "json" });
          let lineupAudit = await kv.get(lineupAuditKey(targetId), { type: "json" });
          if (runAudit && snapshot && (profile.platform === "yahoo" || profile.yahooLeagueId || profile.yahooLeagueKey)) {
            try {
              const res = await runTransactionScan(env, kv, url, profile, snapshot);
              if (res.state) txnScan = res.state;
            } catch (e) {
              return J({ error: "Yahoo transaction scan failed: " + e.message }, 502);
            }
            try {
              const res = await runLineupAudit(env, kv, url, profile, snapshot, txnScan);
              if (res.audit) lineupAudit = res.audit;
            } catch (e) {
              return J({ error: "Lineup audit failed: " + e.message }, 502);
            }
          }
          const { entry } = await updateCoverageLedger(kv, profile, { snapshot, irState, settingsRecord, transactionScan: txnScan, lineupAudit });
          return J(entry);
        }
        return J(await loadCoverageOverview(kv));
      }
      if (path === "/api/inseason/coverage/ack-settings") {
        const denied = requireAdmin();
        if (denied) return denied;
        if (request.method !== "POST") return J({ error: "method" }, 405);
        const existing = await kv.get(settingsSnapshotKey(lg), { type: "json" });
        if (!existing) return J({ error: "No league settings snapshot recorded for this league." }, 404);
        const updated = { ...existing, unacknowledgedChanges: [], acknowledgedAt: Date.now() };
        await kv.put(settingsSnapshotKey(lg), JSON.stringify(updated));
        const profile = await kv.get(leagueProfileKey(lg), { type: "json" }) || { id: lg, name: lg, platform: "yahoo" };
        const snapshot = await kv.get(leagueSnapshotKey(lg), { type: "json" });
        const irState = await kv.get(irCheckKey(lg), { type: "json" });
        const txnScan = await kv.get(txnScanKey(lg), { type: "json" });
        const lineupAudit = await kv.get(lineupAuditKey(lg), { type: "json" });
        const { entry } = await updateCoverageLedger(kv, profile, { snapshot, irState, settingsRecord: updated, transactionScan: txnScan, lineupAudit });
        return J({ ok: true, coverage: entry });
      }
      if (path === "/api/inseason/briefing/email-config") {
        const denied = requireAdmin();
        if (denied) return denied;
        if (request.method === "GET") {
          const cfg = await kv.get(BRIEF_EMAIL_CONFIG_KEY, { type: "json" }) || { enabled: false, to: "", cadence: "morning", hourPt: 8, nightHourPt: 19, lastSentDate: null, lastSentMorningDate: null, lastSentNightDate: null, lastSentAt: null };
          return J({ cadence: "morning", nightHourPt: 19, ...cfg, emailConfigured: Boolean(env.RESEND_API_KEY && env.FAAB_REPORT_FROM) });
        }
        if (request.method === "POST") {
          let b;
          try { b = await request.json(); } catch { return J({ error: "bad json" }, 400); }
          const existing = await kv.get(BRIEF_EMAIL_CONFIG_KEY, { type: "json" }) || {};
          const to = String(b?.to ?? existing.to ?? "").trim();
          const enabled = b?.enabled === true;
          if (enabled && !to) return J({ error: "Recipient email address (to) is required when enabling email briefings." }, 400);
          const hourPt = Number.isFinite(Number(b?.hourPt)) ? Math.max(0, Math.min(23, Math.floor(Number(b.hourPt)))) : (existing.hourPt ?? 8);
          const nightHourPt = Number.isFinite(Number(b?.nightHourPt)) ? Math.max(0, Math.min(23, Math.floor(Number(b.nightHourPt)))) : (existing.nightHourPt ?? 19);
          const cadence = b?.cadence === "morning_and_night"
            ? "morning_and_night"
            : (b?.cadence === "morning" ? "morning" : (existing.cadence || "morning"));
          const updated = { ...existing, enabled, to, cadence, hourPt, nightHourPt, updatedAt: Date.now() };
          await kv.put(BRIEF_EMAIL_CONFIG_KEY, JSON.stringify(updated));
          return J({ ok: true, config: updated, emailConfigured: Boolean(env.RESEND_API_KEY && env.FAAB_REPORT_FROM) });
        }
        return J({ error: "method" }, 405);
      }
      if (path === "/api/inseason/briefing/send-email") {
        const denied = requireAdmin();
        if (denied) return denied;
        if (request.method !== "POST") return J({ error: "method" }, 405);
        let b = {};
        try { b = await request.json(); } catch {}
        const cfg = await kv.get(BRIEF_EMAIL_CONFIG_KEY, { type: "json" }) || {};
        const to = String(b?.to || cfg.to || "").trim();
        if (!to) return J({ error: "Recipient email address (to) is required." }, 400);
        const { briefing, date } = await persistDailyBriefing(kv);
        const actions = (briefing.actionItems || []).length;
        const subject = `AEO Draft Lab Briefing (${date})${actions ? ` — ${actions} action item${actions === 1 ? "" : "s"}` : " — all clear"}`;
        const sent = await sendEmail(env, to, { subject, html: briefingEmailHtml(briefing) });
        if (!sent.sent) return J({ ok: false, reason: sent.reason }, 502);
        return J({ ok: true, date, subject, actionCount: actions });
      }
      if (path === "/api/inseason/guillotine-history") {
        const denied = requireAdmin();
        if (denied) return denied;
        if (request.method !== "GET") return J({ error: "method" }, 405);
        const seasonParam = String(url.searchParams.get("season") || "").trim();
        const archiveKey = seasonParam ? `transactionArchive:${lg}:${seasonParam}` : `transactionArchive:${lg}`;
        const archived = await kv.get(archiveKey, { type: "json" });
        if (!archived) return J({ error: "No transaction archive found for this league/season. Archive it first via POST /api/inseason/archive-transactions." }, 404);
        const profile = await kv.get(leagueProfileKey(lg), { type: "json" });
        const startingBudget = Number(url.searchParams.get("startingBudget")) || Number(profile?.faabBudget) || 1000;
        const initialTeams = Number(url.searchParams.get("teams")) || Number(profile?.teams) || null;
        return J(reconstructGuillotineMarket(archived, { startingBudget, initialTeams }));
      }
      if (path === "/api/inseason/archive-transactions") {
        const denied = requireAdmin();
        if (denied) return denied;
        const seasonParam = String(url.searchParams.get("season") || "").trim();
        const archiveKey = seasonParam ? `transactionArchive:${lg}:${seasonParam}` : `transactionArchive:${lg}`;
        if (request.method === "GET") {
          const archived = await kv.get(archiveKey, { type: "json" });
          if (!archived) return J({ leagueId: lg, season: seasonParam || null, archived: false, count: 0, faabBidsCount: 0, transactions: [], faabBids: [] });
          return J({ archived: true, ...archived });
        }
        if (request.method === "POST") {
          const profile = await kv.get(leagueProfileKey(lg), { type: "json" });
          const explicitKey = String(url.searchParams.get("yahooLeagueKey") || "").trim();
          if (!explicitKey && (!profile || (!profile.yahooLeagueKey && !profile.yahooLeagueId))) {
            return J({ error: "Yahoo league profile not found." }, 404);
          }
          try {
            const token = await getYahooAccessToken(env, kv, url);
            const leagueKey = explicitKey || await resolveYahooLeagueKey(token, profile);
            if (!leagueKey) return J({ error: "Could not resolve Yahoo league key." }, 404);

            const normalizeRenewKey = (rawRenew) => {
              const s = String(rawRenew || "").trim();
              if (!s) return "";
              if (/^\d+\.l\.\d+$/i.test(s)) return s;
              const m = /^(\d+)_(\d+)$/.exec(s);
              return m ? `${m[1]}.l.${m[2]}` : "";
            };
            const fetchLeagueMeta = async (lk) => {
              try {
                const raw = await yahooJson(token, `league/${lk}`);
                const lgNode = raw?.fantasy_content?.league;
                const flat = Array.isArray(lgNode)
                  ? Object.assign({}, ...lgNode.filter((x) => x && typeof x === "object" && !Array.isArray(x)))
                  : (lgNode && typeof lgNode === "object" ? lgNode : {});
                return {
                  season: flat.season != null ? String(flat.season) : "",
                  name: flat.name ? String(flat.name) : "",
                  renewRaw: flat.renew != null ? String(flat.renew) : "",
                  renewKey: normalizeRenewKey(flat.renew)
                };
              } catch {
                return { season: "", name: "", renewRaw: "", renewKey: "" };
              }
            };
            const archiveOne = async (lk, targetKey, fallbackName) => {
              const byKey = new Map();
              const existingArchive = await kv.get(targetKey, { type: "json" });
              for (const prev of existingArchive?.transactions || []) {
                if (prev?.transaction_key) byKey.set(prev.transaction_key, prev);
              }
              for (let page = 0; page < 10; page += 1) {
                const start = page * 100;
                const raw = await yahooJson(token, `league/${lk}/transactions;types=add,drop,trade,commish;count=100;start=${start}`);
                const rows = yahooTransactionRows(raw);
                if (!rows.length) break;
                let addedThisPage = 0;
                for (const row of rows) {
                  if (row?.transaction_key && !byKey.has(row.transaction_key)) {
                    byKey.set(row.transaction_key, row);
                    addedThisPage += 1;
                  }
                }
                if (rows.length < 100 || addedThisPage === 0) break;
              }
              const transactions = [...byKey.values()].sort((a, b) => (Number(b.timestamp) || 0) - (Number(a.timestamp) || 0));
              const faabBids = transactions
                .filter((t) => t.faab_bid != null && t.faab_bid !== "")
                .map((t) => {
                  const added = (t.players || []).filter((p) => p.type === "add" || p.destination_type === "team");
                  const dropped = (t.players || []).filter((p) => p.type === "drop");
                  return {
                    transaction_key: t.transaction_key,
                    timestamp: Number(t.timestamp) || 0,
                    date: t.timestamp ? localDate(new Date(Number(t.timestamp) * 1000)) : "",
                    faab_bid: Number(t.faab_bid),
                    added: added.map((p) => ({ name: p.name, pos: p.pos, team: p.team, team_key: p.destination_team_key || "" })),
                    dropped: dropped.map((p) => ({ name: p.name, pos: p.pos, team: p.team, team_key: p.source_team_key || "" }))
                  };
                });
              const meta = await fetchLeagueMeta(lk);
              const record = {
                leagueId: lg,
                leagueName: meta.name || fallbackName || lg,
                leagueKey: lk,
                season: meta.season || "",
                renewRaw: meta.renewRaw || "",
                archivedAt: Date.now(),
                count: transactions.length,
                faabBidsCount: faabBids.length,
                transactions,
                faabBids
              };
              await kv.put(targetKey, JSON.stringify(record));
              return { record, meta };
            };

            const primary = await archiveOne(leagueKey, archiveKey, profile?.name || lg);
            const previousSeasons = [];
            let nextKey = primary.meta.renewKey;
            const visited = new Set([leagueKey]);
            for (let depth = 0; depth < 3 && nextKey && !visited.has(nextKey); depth += 1) {
              visited.add(nextKey);
              try {
                const priorMeta = await fetchLeagueMeta(nextKey);
                const priorLabel = priorMeta.season || nextKey.replace(/\./g, "_");
                const priorKey = `transactionArchive:${lg}:${priorLabel}`;
                const prior = await archiveOne(nextKey, priorKey, priorMeta.name || profile?.name || lg);
                previousSeasons.push({
                  season: prior.record.season || priorLabel,
                  leagueKey: nextKey,
                  archiveKey: priorKey,
                  count: prior.record.count,
                  faabBidsCount: prior.record.faabBidsCount
                });
                nextKey = prior.meta.renewKey;
              } catch (err) {
                previousSeasons.push({ leagueKey: nextKey, error: err.message });
                break;
              }
            }
            if (previousSeasons.length) {
              await kv.put(archiveKey, JSON.stringify({ ...primary.record, previousSeasons }));
            }
            return J({
              ok: true,
              leagueId: lg,
              leagueName: primary.record.leagueName,
              leagueKey,
              season: primary.record.season || null,
              renewRaw: primary.meta.renewRaw || null,
              count: primary.record.count,
              faabBidsCount: primary.record.faabBidsCount,
              previousSeasons,
              archivedAt: primary.record.archivedAt
            });
          } catch (e) {
            return J({ error: "Archive transactions failed: " + e.message }, 502);
          }
        }
        return J({ error: "method" }, 405);
      }
      if (path === "/api/inseason/coverage/lineup-mode") {
        const denied = requireAdmin();
        if (denied) return denied;
        if (request.method !== "POST") return J({ error: "method" }, 405);
        let b;
        try { b = await request.json(); } catch { return J({ error: "bad json" }, 400); }
        const existingCfg = await kv.get(leagueSourceConfigKey(lg), { type: "json" }) || {};
        const prevMode = existingCfg.lineupMode || {};
        const lineupMode = {
          ignoreIdleSwaps: b?.ignoreIdleSwaps !== undefined ? b.ignoreIdleSwaps === true : Boolean(prevMode.ignoreIdleSwaps),
          efficiencyMode: b?.efficiencyMode !== undefined ? b.efficiencyMode === true : Boolean(prevMode.efficiencyMode),
          intentionalBench: b?.intentionalBench !== undefined
            ? normalizeIntentionalBench(b.intentionalBench)
            : normalizeIntentionalBench(prevMode.intentionalBench),
          note: b?.note !== undefined ? String(b.note || "").trim() : String(prevMode.note || ""),
          updatedAt: Date.now()
        };
        const hasArchiveOnly = typeof b?.archiveOnly === "boolean";
        const updatedCfg = hasArchiveOnly
          ? { ...existingCfg, lineupMode, archiveOnly: b.archiveOnly }
          : { ...existingCfg, lineupMode };
        await kv.put(leagueSourceConfigKey(lg), JSON.stringify(updatedCfg));
        const profile = await kv.get(leagueProfileKey(lg), { type: "json" }) || { id: lg, name: lg, platform: "yahoo" };
        const [snapshot, irState, settingsRecord, txnScan, lineupAudit] = await Promise.all([
          kv.get(leagueSnapshotKey(lg), { type: "json" }),
          kv.get(irCheckKey(lg), { type: "json" }),
          kv.get(settingsSnapshotKey(lg), { type: "json" }),
          kv.get(txnScanKey(lg), { type: "json" }),
          kv.get(lineupAuditKey(lg), { type: "json" })
        ]);
        const { entry } = await updateCoverageLedger(kv, profile, {
          snapshot,
          irState,
          settingsRecord,
          transactionScan: txnScan,
          lineupAudit,
          lineupMode
        });
        const resolvedArchiveOnly = Boolean(updatedCfg.archiveOnly || profile?.monitoringMode === "archive_only");
        return J({
          ok: true,
          leagueId: lg,
          lineupMode,
          archiveOnly: resolvedArchiveOnly,
          coverage: {
            ...entry,
            archiveOnly: resolvedArchiveOnly,
            ...(profile?.monitoringMode ? { monitoringMode: profile.monitoringMode } : (resolvedArchiveOnly ? { monitoringMode: "archive_only" } : {}))
          }
        });
      }
      if (path === "/api/inseason/coverage/il-rules") {
        const denied = requireAdmin();
        if (denied) return denied;
        if (request.method !== "POST") return J({ error: "method" }, 405);
        let b;
        try { b = await request.json(); } catch { return J({ error: "bad json" }, 400); }
        const statuses = String(b?.statuses || "").trim();
        const note = String(b?.note || "").trim();
        const existing = await kv.get(settingsSnapshotKey(lg), { type: "json" }) || { leagueId: lg, checkedAt: null, hash: null, summary: null, unacknowledgedChanges: [], changeHistory: [] };
        const updated = {
          ...existing,
          manualIlEligibleStatuses: statuses,
          manualIlNote: note,
          manualIlUpdatedAt: Date.now()
        };
        await kv.put(settingsSnapshotKey(lg), JSON.stringify(updated));
        const profile = await kv.get(leagueProfileKey(lg), { type: "json" }) || { id: lg, name: lg, platform: "yahoo" };
        const snapshot = await kv.get(leagueSnapshotKey(lg), { type: "json" });
        const irState = await kv.get(irCheckKey(lg), { type: "json" });
        const txnScan = await kv.get(txnScanKey(lg), { type: "json" });
        const lineupAudit = await kv.get(lineupAuditKey(lg), { type: "json" });
        const { entry } = await updateCoverageLedger(kv, profile, { snapshot, irState, settingsRecord: updated, transactionScan: txnScan, lineupAudit });
        return J({ ok: true, coverage: entry });
      }
      if (path === "/api/inseason/coverage/false-negatives") {
        const denied = requireAdmin();
        if (denied) return denied;
        const key = falseNegativesKey(lg);
        if (request.method === "GET") {
          const entries = await kv.get(key, { type: "json" }) || [];
          return J({ leagueId: lg, count: entries.length, entries });
        }
        if (request.method === "POST") {
          let b;
          try { b = await request.json(); } catch { return J({ error: "bad json" }, 400); }
          const description = String(b?.description || "").trim();
          const category = String(b?.category || "lineup").trim();
          const date = String(b?.date || localDate()).trim();
          if (!description) return J({ error: "description is required" }, 400);
          const entries = await kv.get(key, { type: "json" }) || [];
          const record = {
            id: `fn-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
            loggedAt: Date.now(),
            date,
            category,
            player: String(b?.player || "").trim(),
            expectedStatus: String(b?.expectedStatus || "ACTION_REQUIRED").trim(),
            actualStatus: String(b?.actualStatus || "").trim(),
            description
          };
          const next = [record, ...entries].slice(0, 100);
          await kv.put(key, JSON.stringify(next));
          return J({ ok: true, record, count: next.length }, 201);
        }
        return J({ error: "method" }, 405);
      }
      if (path === "/api/inseason/calibration") {
        const custom = await savedCalibrationRows(kv, lg);
        if (request.method === "GET") return J({ version: FAAB_CALIBRATION_VERSION, baseline: FAAB_CALIBRATION_SEED.map((row) => normalizeCalibrationRow(row, "baseline")), custom, baselineCount: FAAB_CALIBRATION_SEED.length, customCount: custom.length });
        if (request.method === "PUT") {
          const denied = requireAdmin();
          if (denied) return denied;
          let b;
          try {
            b = await request.json();
          } catch {
            return J({ error: "bad json" }, 400);
          }
          const rows = Array.isArray(b.rows) ? b.rows : parseCsvObjects(b.historyCsv || "");
          const normalized = rows.map((row) => normalizeCalibrationRow(row, "custom")).filter((row) => row.player);
          await kv.put(faabCalibrationKey(lg), JSON.stringify(normalized.slice(0, 500)));
          return J({ ok: true, version: FAAB_CALIBRATION_VERSION, baselineCount: FAAB_CALIBRATION_SEED.length, customCount: normalized.length });
        }
        return J({ error: "method" }, 405);
      }
      if (path === "/api/inseason/state") {
        const key = scoped(inSeasonStateKey(lg), me);
        if (request.method === "GET") {
          const state = await kv.get(key, { type: "json" }) || {};
          return J({ ...state, emailDefault: state.emailTo || me.email || "" });
        }
        if (request.method === "PUT") {
          let b;
          try {
            b = await request.json();
          } catch {
            return J({ error: "bad json" }, 400);
          }
          const state = {
            ...await kv.get(key, { type: 'json' }) || {},
            ...b,
            week: Math.max(1, n(b.week, 1)),
            startingBudget: Math.max(1, n(b.startingBudget, 1e3)),
            remainingBudget: Math.max(0, n(b.remainingBudget, 1e3)),
            teamsAlive: Math.max(2, n(b.teamsAlive, 12)),
            aggression: clamp(n(b.aggression, 0.8), 0.4, 1.1),
            timezone: "America/Los_Angeles",
            updatedAt: Date.now()
          };
          await kv.put(key, JSON.stringify(state));
          return J(state);
        }
        return J({ error: "method" }, 405);
      }
      if (path === "/api/my-prices") {
        const denied = requireAdmin();
        if (denied) return denied;
        const storeKey = myPricesKey(lg);
        if (request.method === "PUT") {
          let body;
          try { body = await request.json(); } catch { return J({ error: "bad json" }, 400); }
          const text = String(body.text || "").slice(0, 5000);
          if (!text.trim()) await kv.delete(storeKey);
          else {
            const { prices, bad } = KeeperRules.parsePrices(text);
            if (bad.length) return J({ error: "Write one player and price per line, such as Jane Doe 12-20. Not read: " + bad.slice(0, 3).join("; ") }, 400);
            await kv.put(storeKey, JSON.stringify({ updatedAt: new Date().toISOString(), text, prices }));
          }
        } else if (request.method !== "GET") return J({ error: "method" }, 405);
        return J(await kv.get(storeKey, { type: "json" }) || { text: "", prices: {} });
      }
      if (path === "/api/team-stance") {
        const denied = requireAdmin();
        if (denied) return denied;
        if (request.method === "PUT") {
          let body;
          try { body = await request.json(); } catch { return J({ error: "bad json" }, 400); }
          await kv.put(stanceKey(lg), JSON.stringify(body.stance === "out" ? "out" : "contending"));
        } else if (request.method !== "GET") return J({ error: "method" }, 405);
        return J({ stance: await kv.get(stanceKey(lg), { type: "json" }) || "contending" });
      }
      if (path === "/api/ros-ranks") {
        const denied = requireAdmin();
        if (denied) return denied;
        const profile = await kv.get(leagueProfileKey(lg), { type: "json" });
        if (!profile) return J({ error: "league profile not found" }, 404);
        const sport = profile.sport || "nfl";
        if (request.method === "PUT") {
          let body;
          try { body = await request.json(); } catch { return J({ error: "bad json" }, 400); }
          const storeKey = rosRanksKey(sport, body.leagueOnly ? profile.id : "");
          if (!String(body.text || "").trim()) await kv.delete(storeKey);
          else {
            const names = KeeperRules.parseRanks(String(body.text).slice(0, 200000)).slice(0, 1000);
            if (names.length < 20) return J({ error: "Paste at least 20 ranked players: a CSV with a player column, or one name per line." }, 400);
            await kv.put(storeKey, JSON.stringify({ updatedAt: new Date().toISOString(), names }));
          }
        } else if (request.method !== "GET") return J({ error: "method" }, 405);
        const ranks = await rosRanks(kv, profile, hashtagRosKey("ros"));
        return J(ranks ? { source: ranks.source, scope: ranks.scope, updatedAt: ranks.updatedAt, count: ranks.names.length, top: ranks.names.slice(0, 3) } : { count: 0 });
      }
      if (path === "/api/inseason/reports") {
        const reportsKey = scoped(inSeasonReportsKey(lg), me);
        if (request.method === "GET") return J(await kv.get(reportsKey, { type: "json" }) || []);
        if (request.method === "POST") {
          let b;
          try {
            b = await request.json();
          } catch {
            return J({ error: "bad json" }, 400);
          }
          const profile = await kv.get(leagueProfileKey(lg), { type: "json" });
          if (!profile) return J({ error: "league profile not found" }, 404);
          const stateKey = scoped(inSeasonStateKey(lg), me);
          const saved = await kv.get(stateKey, { type: "json" }) || {};
          let input = { ...saved, ...b };
          input.bidHistory = await savedCalibrationRows(kv, lg);
          if (b.syncSources || b.syncYahoo) {
            const denied = requireAdmin();
            if (denied) return denied;
            try {
              const snapshot = await syncLeagueSnapshot(env, kv, url, profile);
              input = {
                ...input,
                roster: snapshot.roster && snapshot.roster.length ? snapshot.roster : input.roster,
                available: snapshot.available && snapshot.available.length ? snapshot.available : input.available,
                remainingBudget: snapshot.budgets && snapshot.budgets.mine != null ? snapshot.budgets.mine : input.remainingBudget,
                competitorBudgets: snapshot.budgets && snapshot.budgets.teams || input.competitorBudgets || [],
                dataSyncedAt: snapshot.syncedAt,
                dataCoverage: snapshot.coverage,
                dataFreshness: snapshot.freshness,
                dataSourceStatus: snapshot.sourceStatus,
                dataSyncError: sourceFailureSummary(snapshot.sourceStatus)
              };
            } catch (e) {
              return J({ error: e.message, fallback: "Use the most recent saved snapshot or paste the roster and waiver pool CSV, then run without source sync." }, 502);
            }
          }
          if (!faabAvailableRows(input).length) return J({ error: "No current available-player pool was provided, so no report was stored.", sourceStatus: input.dataSourceStatus || null, fallback: "Refresh Yahoo after the eliminated roster is released, or paste the current available-player CSV and run the pasted pool." }, 422);
          let analysis;
          try {
            if (profile.sport === 'nhl' || profile.sport === 'nba') {
              if (b.syncSources || b.syncYahoo) {
                const tagged=parseCsvObjects(input.rosterCsv||'');
                input.roster=(input.roster||[]).map(p=>{
                  const tag=tagged.find(t=>t.name===p.name&&t.pos===p.pos);
                  return tag?{...p,drop_class:tag.drop_class,drop_notes:tag.drop_notes,fppg:tag.fppg,lineup_priority:tag.lineup_priority,start_dates:tag.start_dates}:p;
                });
                input.rosterCsv='';input.availableCsv='';
              }
              const window = planningWindow(input);
              input.gameSchedule = input.gameScheduleCsv?.trim() ? manualGameSchedule(csvMatrix(input.gameScheduleCsv), window) : await fetchGameSchedule(kv, profile.sport, window, { env });
            }
            // Draft prices are the owner's Yahoo data, so only the admin's reports carry keeper costs.
            const analyze = (i) => analyzeFaab(i, profile);
            analysis = requireAdmin() ? analyze(input) : await withKeeperCosts(env, kv, url, profile, input, analyze);
          } catch(e) { return J({error:e.message,fallback:'Check planning dates, roster slots and schedule coverage; paste schedule CSV if the live feed is unavailable.'},422); }
          const report = await saveInSeasonReport(kv, lg, analysis, me);
          const nextState = { ...saved, ...b, remainingBudget: input.remainingBudget, competitorBudgets: input.competitorBudgets || saved.competitorBudgets || [], dataSyncedAt: input.dataSyncedAt || saved.dataSyncedAt, dataCoverage: input.dataCoverage || saved.dataCoverage, dataFreshness: input.dataFreshness || saved.dataFreshness, dataSourceStatus: input.dataSourceStatus || saved.dataSourceStatus, dataSyncError: input.dataSyncError || "", updatedAt: Date.now() };
          delete nextState.syncYahoo;
          delete nextState.syncSources;
          if ((profile.sport==='nhl'||profile.sport==='nba') && (b.syncSources||b.syncYahoo)) {nextState.rosterCsv='';nextState.availableCsv='';}
          if (input.roster) nextState.roster = input.roster;
          if (input.available) nextState.available = input.available;
          await kv.put(stateKey, JSON.stringify(nextState));
          return J(report, 201);
        }
        return J({ error: "method" }, 405);
      }
      if (/^\/api\/inseason\/reports\/[^/]+$/.test(path)) {
        if (request.method !== "GET") return J({ error: "method" }, 405);
        const id = decodeURIComponent(path.split("/").pop());
        const report = await kv.get(scoped(inSeasonReportKey(lg, id), me), { type: "json" });
        return report ? J(report) : J({ error: "report not found" }, 404);
      }
      if (path === "/api/inseason/tickets") {
        const ticketsKey = scoped(inSeasonTicketsKey(lg), me);
        if (request.method === "GET") return J(await kv.get(ticketsKey, { type: "json" }) || []);
        if (request.method === "POST") {
          let b;
          try {
            b = await request.json();
          } catch {
            return J({ error: "bad json" }, 400);
          }
          try {
            return J(await saveWaiverTicket(kv, lg, normalizeWaiverTicket(b), me), 201);
          } catch (e) {
            return J({ error: e.message }, 400);
          }
        }
        return J({ error: "method" }, 405);
      }
      if (/^\/api\/inseason\/tickets\/[^/]+$/.test(path)) {
        const id = decodeURIComponent(path.split("/").pop());
        const ticketKey = scoped(inSeasonTicketKey(lg, id), me);
        if (request.method === "GET") {
          const ticket = await kv.get(ticketKey, { type: "json" });
          return ticket ? J(ticket) : J({ error: "ticket not found" }, 404);
        }
        if (request.method === "PUT") {
          let b;
          try {
            b = await request.json();
          } catch {
            return J({ error: "bad json" }, 400);
          }
          const current = await kv.get(ticketKey, { type: "json" });
          if (!current) return J({ error: "ticket not found" }, 404);
          try {
            return J(await saveWaiverTicket(kv, lg, normalizeWaiverTicket(b, current), me));
          } catch (e) {
            return J({ error: e.message }, 400);
          }
        }
        return J({ error: "method" }, 405);
      }
      if (path === "/api/inseason/email") {
        if (request.method !== "POST") return J({ error: "method" }, 405);
        let b;
        try {
          b = await request.json();
        } catch {
          return J({ error: "bad json" }, 400);
        }
        const idx = await kv.get(scoped(inSeasonReportsKey(lg), me), { type: "json" }) || [];
        const id = b.id || idx[0] && idx[0].id;
        if (!id) return J({ error: "no report to email" }, 404);
        const report = await kv.get(scoped(inSeasonReportKey(lg, id), me), { type: "json" });
        if (!report) return J({ error: "report not found" }, 404);
        try {
          return J(await emailInSeasonReport(env, b.to || me.email, report));
        } catch (e) {
          return J({ error: e.message }, 502);
        }
      }
      if (path === "/api/yahoo/hockey-waiver-export") {
        // Never expose this roster/pool export to anonymous users or non-admins.
        // On deployments with no Google login and no AUTH_TOKEN, currentUser()
        // treats everyone as owner; do not publish private roster exports there.
        if (!ACCOUNTS_ON(env) && !env.AUTH_TOKEN) return J({ error: "Configure Google sign-in or AUTH_TOKEN before exporting private league data." }, 403);
        const denied = requireAdmin();
        if (denied) return denied;
        if (request.method !== "GET" && request.method !== "POST") return J({ error: "method" }, 405);
        const profile = await kv.get(leagueProfileKey(lg), { type: "json" });
        if (!profile) return J({ error: "Draft Lab league profile not found." }, 404);
        if (profile.platform !== "yahoo" || profile.sport !== "nhl") return J({ error: "Choose a connected Yahoo NHL league." }, 400);
        const exportKey = `hockeyWaiverExport:${profile.id}`;
        if (request.method === "GET") {
          const saved = await kv.get(exportKey, { type: "json" });
          if (!saved) return J({ error: "No Yahoo hockey export yet. POST to refresh." }, 404);
          return J({ ...saved, cached: true, cacheAgeMs: Math.max(0, Date.now() - Date.parse(saved.syncedAt)), freshForCurrentRequest: false });
        }
        try {
          // The generic sync may legitimately fall back to saved data. For waiver
          // analysis that is NOT a live read: refuse the export if Yahoo failed.
          const snapshot = await syncLeagueSnapshot(env, kv, url, profile, { poolLimitPerStatus: 200 });
          if (!snapshot.sourceStatus?.yahoo?.ok ||
              !snapshot.freshness?.roster?.current || !snapshot.freshness?.available?.current ||
              snapshot.coverage?.roster !== "yahoo" || snapshot.coverage?.available !== "yahoo") {
            return J({ error: "Current Yahoo roster and available players are required.", sourceStatus: snapshot.sourceStatus, fallbackOnly: true }, 503);
          }
          const key = snapshot.sourceStatus.yahoo.yahooLeagueKey;
          if (!/^\d+\.l\.\d+$/.test(key || "")) return J({ error: "Invalid Yahoo NHL league key." }, 502);
          const token = await getYahooAccessToken(env, kv, url);
          if (!token) return J({ error: "Yahoo account not connected." }, 401);
          const rawSettings = await yahooJson(token, `league/${key}/settings`);
          const exported = buildYahooHockeyWaiverExport(profile, snapshot, rawSettings);
          await kv.put(exportKey, JSON.stringify(exported));
          return J({ ...exported, cached: false, freshForCurrentRequest: true }, 201);
        } catch (e) {
          return J({ error: "Yahoo hockey refresh failed: " + e.message, verifiedLiveYahoo: false }, 502);
        }
      }
      if (path === "/api/yahoo/pending-trades") {
        // Browser access uses the existing session; MCP uses its own OAuth scope.
        if (!ACCOUNTS_ON(env) && !env.AUTH_TOKEN) return J({ error: "Configure app sign-in before reading private trades." }, 403);
        const denied = requireAdmin();
        if (denied) return denied;
        if (request.method !== "GET") return J({ error: "method" }, 405);
        const profile = await kv.get(leagueProfileKey(lg), { type: "json" });
        if (!profile) return J({ error: "Draft Lab league profile not found." }, 404);
        try {
          const result = await yahooPendingTradesLive(env, kv, url, profile);
          return new Response(JSON.stringify(result), {
            status: 200, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...CORS }
          });
        } catch (e) {
          return J({ error: "Yahoo pending trades request failed: " + e.message, verifiedLiveYahoo: false }, 502);
        }
      }
      if (path === "/api/yahoo/status") {
        const denied = requireAdmin();
        if (denied) return denied;
        if (request.method !== "GET") return J({ error: "method" }, 405);
        const auth = await kv.get(YAHOO_AUTH_KEY, { type: "json" });
        const cid = env.YAHOO_CLIENT_ID || "";
        const clientMatch = !!auth && (!cid || auth.client_id === cid);
        const hint = (x) => x ? `${x.slice(0, 12)}…${x.slice(-8)} (${x.length} chars)` : null;
        return J({
          connected: !!auth && clientMatch,
          stale_grant: !!auth && !clientMatch,
          connected_at: auth ? auth.connected_at || null : null,
          expires_at: auth ? auth.expires_at || null : null,
          grant_client_id_hint: auth ? hint(auth.client_id || "") : null,
          client_id_hint: hint(cid)
        });
      }
      if (path === "/api/yahoo/disconnect") {
        const denied = requireAdmin();
        if (denied) return denied;
        if (request.method !== "POST") return J({ error: "method" }, 405);
        await kv.delete(YAHOO_AUTH_KEY);
        return J({ ok: true });
      }
      if (path === "/api/yahoo/leagues") {
        const denied = requireAdmin();
        if (denied) return denied;
        if (request.method !== "GET") return J({ error: "method" }, 405);
        try {
          const token = await getYahooAccessToken(env, kv, url);
          if (!token) return J({ error: "Yahoo account not connected. Visit /auth/yahoo/start first." }, 401);
          const requested = url.searchParams.get("game");
          const game = ["nhl", "nba"].includes(requested) ? requested : "nfl";
          const r = await fetch(
            `https://fantasysports.yahooapis.com/fantasy/v2/users;use_login=1/games;game_keys=${game}/leagues?format=json`,
            { headers: { Authorization: `Bearer ${token}` } }
          );
          const text = await r.text();
          if (!r.ok) {
            const needsPerm = /additional_authorization_required/.test(text);
            return J({
              error: needsPerm ? "Yahoo says this app isn't authorized for Fantasy Sports data." : "Yahoo API returned " + r.status,
              hint: needsPerm ? "In the Yahoo Developer console, open this app, tick Fantasy Sports \u2192 Read under API Permissions, save, then click Connect Yahoo account again to re-consent." : void 0,
              body: text.slice(0, 1e3)
            }, 502);
          }
          let raw;
          try {
            raw = JSON.parse(text);
          } catch {
            return J({ error: "Yahoo response wasn't valid JSON", body: text.slice(0, 1e3) }, 502);
          }
          let leagues = [];
          try {
            const games = raw.fantasy_content.users[0].user[1].games;
            for (const gk of Object.keys(games)) {
              if (gk === "count") continue;
              const game = games[gk].game;
              const leaguesObj = game[1] && game[1].leagues || {};
              for (const lk of Object.keys(leaguesObj)) {
                if (lk === "count") continue;
                const league = leaguesObj[lk].league[0];
                leagues.push({ key: league.league_key, name: league.name, season: league.season });
              }
            }
          } catch (e) {
            leagues = null;
          }
          return J({ leagues, raw });
        } catch (e) {
          return J({ error: "Yahoo leagues request failed: " + e.message }, 502);
        }
      }
      if (path === "/api/yahoo/roto-rosters") {
        const denied = requireAdmin();
        if (denied) return denied;
        if (request.method !== "GET") return J({ error: "method" }, 405);
        try {
          const profile = await kv.get(leagueProfileKey(lg), { type: "json" });
          if (!profile) return J({ error: "Draft Lab league profile not found." }, 404);
          if (profile.scoringMode !== "roto") return J({ error: "Choose a rotisserie league." }, 400);
          if (profile.platform !== "yahoo") return J({ error: "This league is not connected through Yahoo." }, 400);
          const token = await getYahooAccessToken(env, kv, url);
          if (!token) return J({ error: "Yahoo account not connected." }, 401);
          const key = await resolveYahooLeagueKey(token, profile);
          if (!/^\d+\.l\.\d+$/.test(key)) return J({ error: "invalid Yahoo league key" }, 400);
          const teams = await yahooTeamRosters(token, key, profile.sport);
          return J({key,source:'Yahoo current rosters',fetchedAt:new Date().toISOString(),teams});
        } catch (e) { return J({ error: "Yahoo roster request failed: " + e.message }, 502); }
      }
      if (path === "/api/yahoo/league-rosters") {
        // Rosters by league key, for a league that has no Draft Lab profile yet.
        const denied = requireAdmin();
        if (denied) return denied;
        if (request.method !== "GET") return J({ error: "method" }, 405);
        const key = url.searchParams.get("key") || "";
        if (!/^\d+\.l\.\d+$/.test(key)) return J({ error: "invalid Yahoo league key" }, 400);
        try {
          const token = await getYahooAccessToken(env, kv, url);
          if (!token) return J({ error: "Yahoo account not connected." }, 401);
          return J({ key, teams: await yahooTeamRosters(token, key, "nfl") });
        } catch (e) { return J({ error: "Yahoo roster request failed: " + e.message }, 502); }
      }
      if (path === "/api/yahoo/keeper-history") {
        // Who was kept in this league and the seasons before it, newest first,
        // for leagues that limit how long a player can be kept.
        const denied = requireAdmin();
        if (denied) return denied;
        if (request.method !== "GET") return J({ error: "method" }, 405);
        let key = url.searchParams.get("key") || "";
        if (!/^\d+\.l\.\d+$/.test(key)) return J({ error: "invalid Yahoo league key" }, 400);
        const count = Math.min(5, Math.max(1, Number(url.searchParams.get("seasons")) || 3));
        try {
          const token = await getYahooAccessToken(env, kv, url);
          if (!token) return J({ error: "Yahoo account not connected." }, 401);
          const seasons = await keeperSeasons((path) => yahooJson(token, path), key, count, { collect: collectYahooEntities, playerRows: yahooPlayerRows });
          return J({ seasons });
        } catch (e) { return J({ error: "Yahoo keeper history request failed: " + e.message }, 502); }
      }
      if (path === "/api/yahoo/draft-history") {
        // One past draft, by position only, so the client can learn how this
        // league drafts. One season per call keeps Yahoo requests under the
        // Worker's per-request limit; `previous` is the season before it.
        const denied = requireAdmin();
        if (denied) return denied;
        if (request.method !== "GET") return J({ error: "method" }, 405);
        const key = url.searchParams.get("key") || "";
        if (!/^\d+\.l\.\d+$/.test(key)) return J({ error: "invalid Yahoo league key" }, 400);
        try {
          const token = await getYahooAccessToken(env, kv, url);
          if (!token) return J({ error: "Yahoo account not connected." }, 401);
          return J(await yahooDraftSeason(token, key));
        } catch (e) { return J({ error: "Yahoo draft history request failed: " + e.message }, 502); }
      }
      if (path === "/api/yahoo/draft-results") {
        const denied = requireAdmin();
        if (denied) return denied;
        if (request.method !== "GET") return J({ error: "method" }, 405);
        const suppliedKey = url.searchParams.get("key");
        if (suppliedKey && !/^\d+\.l\.\d+$/.test(suppliedKey)) return J({ error: "invalid Yahoo league key" }, 400);
        try {
          const profile = suppliedKey ? null : await kv.get(leagueProfileKey(lg), { type: "json" });
          if (!suppliedKey && !profile) return J({ error: "Draft Lab league profile not found." }, 404);
          const payload = await yahooDraftResultsSnapshot(env, kv, url, profile, suppliedKey);
          // Only cache under this league's own id -- an explicit ?key= override
          // (used to probe an arbitrary Yahoo league) isn't necessarily this one.
          if (!suppliedKey) await kv.put(auctionResultsKey(lg), JSON.stringify(payload));
          return J(payload);
        } catch (e) { return J({ error: "Yahoo draft results request failed: " + e.message }, 502); }
      }
      if (path === "/api/sleeper/live-draft") {
        // Sleeper's API is public/read-only and free for non-commercial use only
        // (docs.sleeper.com) -- commercial use needs a license from Sleeper. Kept
        // admin-only like the Yahoo route so guests can't drive upstream traffic.
        const denied = requireAdmin();
        if (denied) return denied;
        if (request.method !== "GET") return J({ error: "method" }, 405);
        try {
          const profile = await kv.get(leagueProfileKey(lg), { type: "json" });
          if (!profile) return J({ error: "Draft Lab league profile not found." }, 404);
          const leagueId = profile.sleeperLeagueId;
          if (profile.platform !== "sleeper" || !/^\d+$/.test(String(leagueId || ""))) return J({ error: "This league has no Sleeper league id on its profile." }, 400);
          const get = async (p) => {
            const r = await fetch("https://api.sleeper.app/v1" + p, { headers: { accept: "application/json" } });
            if (r.status === 429) throw new Error("Sleeper rate limit hit (HTTP 429)");
            if (!r.ok) throw new Error("Sleeper " + p + " returned HTTP " + r.status);
            return r.json();
          };
          const drafts = await get(`/league/${leagueId}/drafts`);
          const chosen = chooseSleeperDraft(drafts, profile.sleeperDraftId);
          if (!chosen) return J({ error: "No Sleeper draft found for this league yet." }, 404);
          const [draft, picks, rosters, users, traded] = await Promise.all([get(`/draft/${chosen.draft_id}`), get(`/draft/${chosen.draft_id}/picks`), get(`/league/${leagueId}/rosters`), get(`/league/${leagueId}/users`), get(`/draft/${chosen.draft_id}/traded_picks`)]);
          if (draft.type && draft.type !== "snake" && draft.type !== "linear" && draft.type !== "auction") return J({ error: `Sleeper ${draft.type} drafts are not supported by live sync yet.` }, 400);
          let playersById = null;
          // Only touch Sleeper's ~5MB /players/<sport> endpoint when an unslotted keeper needs a name.
          if (needsSleeperPlayerLookup(rosters, picks)) {
            const sport = /^[a-z]+$/.test(String(draft.sport || profile.sport || "nfl").toLowerCase()) ? String(draft.sport || profile.sport || "nfl").toLowerCase() : "nfl";
            const cacheKey = sport === "nfl" ? "sleeper:players:cache" : `sleeper:players:${sport}:cache`;
            const tsKey = sport === "nfl" ? "sleeper:players:ts" : `sleeper:players:${sport}:ts`;
            try {
              playersById = await kv.get(cacheKey, { type: "json" });
              const cachedAt = await kv.get(tsKey);
              const stale = !cachedAt || Date.now() - Number(cachedAt) > 24 * 60 * 60 * 1e3;
              if (!playersById || stale) {
                playersById = await get(`/players/${sport}`);
                if (playersById && !playersById.error) {
                  await kv.put(cacheKey, JSON.stringify(playersById));
                  await kv.put(tsKey, String(Date.now()));
                }
              }
            } catch (_) { /* keep going with unresolved keepers instead of failing the whole poll */ }
          }
          return new Response(JSON.stringify(normalizeSleeperDraft(draft, picks, rosters, users, traded, playersById)), { headers: { "content-type": "application/json", "cache-control": "no-store" } });
        } catch (e) { return J({ error: "Sleeper live draft request failed: " + e.message }, 502); }
      }
      if (path === "/api/fantrax/live-draft") {
        // Admin-only & uncached during live snake/linear drafts. Reuses the existing
        // fantraxApiKeyFor/fantraxUrl helpers (3 single-league keys live in KV per PR #134).
        const denied = requireAdmin();
        if (denied) return denied;
        if (request.method !== "GET") return J({ error: "method" }, 405);
        try {
          const profile = await kv.get(leagueProfileKey(lg), { type: "json" });
          if (!profile) return J({ error: "Draft Lab league profile not found." }, 404);
          const fxId = String(profile.fantraxLeagueId || "").trim();
          if (profile.platform !== "fantrax" || !fxId) return J({ error: "This league has no Fantrax league id on its profile." }, 400);
          const apiKey = await fantraxApiKeyFor(kv, env, fxId);
          if (!apiKey) return J({ error: "No Fantrax API key configured yet. Set one via PUT /api/fantrax-auth/" + encodeURIComponent(fxId) + ", or configure the FANTRAX_API_KEY secret once a multi-league key is approved." }, 400);
          const base = "https://www.fantrax.com/fxea/general";
          const fxHeaders = { "user-agent": FANTRAX_UA };
          const fxGet = async (endpoint, params) => {
            const r = await fetch(fantraxUrl(`${base}/${endpoint}`, params, apiKey), { headers: fxHeaders });
            if (r.status === 429) throw new Error("Fantrax rate limit hit (HTTP 429)");
            if (!r.ok) throw new Error(`Fantrax ${endpoint} returned HTTP ${r.status}`);
            return r.json();
          };
          const sport = String(profile.sport || "nhl").toUpperCase();
          const idsCacheKey = `fantrax:playerIds:${sport}:cache`;
          const idsTsKey = `fantrax:playerIds:${sport}:ts`;
          const [draftResults, leagueInfo, draftPicks] = await Promise.all([
            fxGet("getDraftResults", { leagueId: fxId }),
            fxGet("getLeagueInfo", { leagueId: fxId }),
            fxGet("getDraftPicks", { leagueId: fxId }).catch(() => null),
          ]);
          const errOf = (x) => x && x.error && (x.error.message || x.error.code);
          if (errOf(draftResults)) return J({ error: "Fantrax: " + errOf(draftResults) }, 502);
          const dtype = draftResults && draftResults.draftType ? String(draftResults.draftType).toLowerCase() : "";
          if (dtype && dtype !== "snake" && dtype !== "linear" && dtype !== "auction") return J({ error: `Fantrax ${draftResults.draftType} drafts are not supported by live sync yet.` }, 400);
          let playerIds = null;
          try {
            playerIds = await kv.get(idsCacheKey, { type: "json" });
            const cachedAt = await kv.get(idsTsKey);
            if (!playerIds || !cachedAt || Date.now() - Number(cachedAt) > 24 * 60 * 60 * 1e3) {
              playerIds = await fxGet("getPlayerIds", { sport });
              if (playerIds && !errOf(playerIds)) {
                await kv.put(idsCacheKey, JSON.stringify(playerIds));
                await kv.put(idsTsKey, String(Date.now()));
              }
            }
          } catch (_) { playerIds = null; }
          return new Response(JSON.stringify(normalizeFantraxDraft(draftResults, leagueInfo, playerIds || {}, draftPicks)), { headers: { "content-type": "application/json", "cache-control": "no-store" } });
        } catch (e) { return J({ error: "Fantrax live draft request failed: " + e.message }, 502); }
      }
      if (path === "/api/yahoo/live-draft") {
        // Uncached on purpose: the Draft Room polls this during a live auction and
        // must never be handed a stale snapshot as "current". Admin-only because it
        // spends the connected Yahoo account's API quota.
        const denied = requireAdmin();
        if (denied) return denied;
        if (request.method !== "GET") return J({ error: "method" }, 405);
        try {
          const profile = await kv.get(leagueProfileKey(lg), { type: "json" });
          if (!profile) return J({ error: "Draft Lab league profile not found." }, 404);
          if (profile.platform !== "yahoo") return J({ error: "Live draft sync is only available for Yahoo leagues." }, 400);
          const payload = await yahooDraftResultsSnapshot(env, kv, url, profile);
          return new Response(JSON.stringify({ ...payload, source: "Yahoo live draft results" }), { headers: { "content-type": "application/json", "cache-control": "no-store" } });
        } catch (e) { return J({ error: "Yahoo live draft request failed: " + e.message }, 502); }
      }
      if (path === "/api/auction-results") {
        if (request.method !== "GET") return J({ error: "method" }, 405);
        const cached = await kv.get(auctionResultsKey(lg), { type: "json" });
        return cached ? J(cached) : J({ error: "No official auction results cached yet for this league." }, 404);
      }
      if (path === "/api/yahoo/roto-current") {
        const denied = requireAdmin();
        if (denied) return denied;
        if (request.method !== "GET") return J({ error: "method" }, 405);
        const suppliedKey = url.searchParams.get("key");
        if (suppliedKey && !/^\d+\.l\.\d+$/.test(suppliedKey)) return J({ error: "invalid Yahoo league key" }, 400);
        try {
          const profile = suppliedKey ? null : await kv.get(leagueProfileKey(lg), { type: "json" });
          if (!suppliedKey && !profile) return J({ error: "Draft Lab league profile not found." }, 404);
          const payload = await yahooRotoCurrentSnapshot(env, kv, url, profile, suppliedKey);
          if (!suppliedKey) await kv.put(rotoCurrentKey(lg), JSON.stringify(payload));
          return J(payload);
        } catch (e) { return J({ error: "Yahoo live standings request failed: " + e.message }, 502); }
      }
      if (path === "/api/roto-current") {
        if (request.method !== "GET") return J({ error: "method" }, 405);
        const cached = await kv.get(rotoCurrentKey(lg), { type: "json" });
        return cached ? J(cached) : J({ error: "No live Yahoo roto standings cached yet for this league." }, 404);
      }
      if (path === "/api/yahoo/league-settings") {
        const denied = requireAdmin();
        if (denied) return denied;
        if (request.method !== "GET") return J({ error: "method" }, 405);
        const key = url.searchParams.get("key") || "";
        if (!/^\d+\.l\.\d+$/.test(key)) return J({ error: "invalid Yahoo league key" }, 400);
        try {
          const token = await getYahooAccessToken(env, kv, url);
          if (!token) return J({ error: "Yahoo account not connected." }, 401);
          const raw = await yahooJson(token, `league/${key}/settings`);
          const league = raw.fantasy_content && raw.fantasy_content.league || [];
          const meta = Array.isArray(league) ? league[0] || {} : league;
          const settings = Array.isArray(league) ? league[1] && league[1].settings && league[1].settings[0] || {} : {};
          const platformEligibility = {};
          try {
            const players = await yahooLeagueEligibility(token, key, 500);
            players.forEach((p) => {
              if (p && p.name && p.pos) platformEligibility[String(p.name).trim().toLowerCase()] = p.pos;
            });
          } catch (eligErr) {
            // Settings comparison can still proceed if the optional full player
            // sweep is temporarily unavailable. The reference eligibility remains
            // the explicit fallback until a later refresh succeeds.
          }
          // Team names, draft positions once Yahoo sets them, and which team is the
          // connected user's. Optional, like the eligibility sweep.
          let teams = [];
          try {
            teams = collectYahooEntities(await yahooJson(token, `league/${key}/teams`), "team")
              .filter((t) => t && t.team_key)
              .map((t) => ({ key: t.team_key, name: t.name || "", draftPosition: Number(t.draft_position) || null, mine: String(t.is_owned_by_current_login || "") === "1", ...(Number(t.auction_budget_total) ? { budget: Number(t.auction_budget_total) } : {}) }));
          } catch (teamErr) {}
          return J({ key, name: meta.name || "", teams: Number(meta.num_teams)||null, teamList: teams,
            meta: { game_code: meta.game_code || "", season: meta.season || "", url: meta.url || "", draft_status: meta.draft_status || "", renew: meta.renew || "", start_date: meta.start_date || "", end_date: meta.end_date || "", start_week: meta.start_week || "", end_week: meta.end_week || "" },
            draftType: settings.draft_type || null, scoringType: settings.scoring_type || null,
            rosterPositions: settings.roster_positions || null,
            statCategories: settings.stat_categories || null,
            statModifiers: settings.stat_modifiers || null,
            platformEligibility,
            settings, raw });
        } catch (e) {
          return J({ error: "Yahoo settings request failed: " + e.message }, 502);
        }
      }
      if (path === "/api/yahoo/roto-team-stats") {
        const denied = requireAdmin();
        if (denied) return denied;
        if (request.method !== "GET") return J({ error: "method" }, 405);
        const key = url.searchParams.get("key") || "";
        if (!/^\d+\.l\.\d+$/.test(key)) return J({ error: "invalid Yahoo league key" }, 400);
        try {
          const token = await getYahooAccessToken(env, kv, url);
          if (!token) return J({ error: "Yahoo account not connected." }, 401);
          // The batch form (all teams' category totals in one call) isn't documented
          // by Yahoo, only inferred from a third-party wrapper, so it's tried first and
          // verified by shape — any team missing its per-category stats falls back to
          // one call per team, which is both documented and already used elsewhere here.
          let batchRaw = null, batchErr = null;
          try { batchRaw = await yahooJson(token, `league/${key}/teams/stats`); }
          catch (e) { batchErr = String(e.message || e); }
          let teams = batchRaw ? extractYahooTeamStats(batchRaw) : [];
          let mode = "batch";
          if (!teams.length || !teams.every((t) => t.stats.length)) {
            mode = "per-team";
            const teamsRaw = await yahooJson(token, `league/${key}/teams`);
            const teamKeys = collectYahooEntities(teamsRaw, "team").filter((t) => t && t.team_key)
              .map((t) => ({ key: t.team_key, name: t.name || "" }));
            const rawByTeam = {};
            teams = [];
            for (const t of teamKeys) {
              try {
                const statsRaw = await yahooJson(token, `team/${t.key}/stats`);
                rawByTeam[t.key] = statsRaw;
                const [parsed] = extractYahooTeamStats(statsRaw);
                teams.push({ team_key: t.key, name: t.name, mine: parsed ? parsed.mine : false, stats: parsed ? parsed.stats : [] });
              } catch (teamErr) {
                teams.push({ team_key: t.key, name: t.name, mine: false, stats: [], error: String(teamErr.message || teamErr) });
              }
            }
            return J({ key, mode, teams, batchError: batchErr, rawByTeam });
          }
          return J({ key, mode, teams, raw: batchRaw });
        } catch (e) {
          return J({ error: "Yahoo team stats request failed: " + e.message }, 502);
        }
      }
      return J({ error: "not found" }, 404);
    }
    if (env.ASSETS) return env.ASSETS.fetch(request);
    return new Response("Not found", { status: 404 });
  },
  async scheduled(event, env, ctx) {
    ctx.waitUntil((async () => {
      const scheduledDate = new Date(event.scheduledTime || Date.now());
      // Its own schedule: the heavier league refresh must not run every 15 minutes.
      if (event.cron === INJURY_LOG_CRON) {
        await runDynastyMarket(env, scheduledDate);
        return runInjuryLog(env, scheduledDate);
      }
      await runScheduledLeagueRefresh(env);
      await runScheduledFaab(env, scheduledDate);
      await runScheduledSportsWaivers(env, scheduledDate);
    })());
  }
};
export {
  PlayerPools,
  SportConfig,
  analyzeFaab,
  buildServerRotoInput,
  fantasyProsLeagueKey,
  loadSportPool,
  normalizeFantasyProsMatchup,
  parseCsvObjects,
  projectServerRoto,
  worker_default as default
};
//# sourceMappingURL=worker.js.map

