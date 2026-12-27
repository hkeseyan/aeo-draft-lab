# In-Season Operations — P0 Capability Audit & P1 Pilot Checklist

**Date:** 2026-12-26  
**Scope:** Repo-side audit of `hkeseyan/aeo-draft-lab` on `main` (`a66120e`) against `docs/IN_SEASON_OPERATIONS_ROADMAP.md` (P0 acceptance gate).  
**Important boundary:** All capabilities below are verified from repository code (`worker.js`, `wrangler.toml`, `ir-alerts.js`, `injury-log.js`, `football-copies.js`, `waiver-planner.js`, `waiver-schedules.js`, `player-status.js`, `player-context.js`, `draft-lab-mcp.js`, `roto-server.js`, `public/*`). Google Drive documents listed in the roadmap are outside this git repository and are called out explicitly in Section 4 rather than assumed.

---

## 1. Built vs. Proposed Matrix

| Area | Built & Live in Repo | Partially Built / Narrow Scope | Not Built (Proposal Only) |
| --- | --- | --- | --- |
| **League registry** | KV-backed profiles (`league:<id>`, `GET/POST /api/leagues`, `PUT/DELETE /api/leagues/:id`) + 23 embedded fallback profiles in `LEAGUES_DEFAULT` (`public/index.html`). Per-league source config in `leagueSource:<id>` (`GET/PUT /api/data-sources`). | League profiles do not store a standardized per-league in-season coverage contract (lock cadence, waiver clear schedule, acquisition cap remaining, or explicit pilot opt-in flag across all sports). | Unified multi-league registry covering 20–50+ active leagues across Yahoo, Fantrax, and Sleeper with lock/waiver metadata. |
| **Platform reads (read-only)** | **Yahoo:** OAuth2 (`getYahooAccessToken`), live roster + available W/FA + recent drop/commish transactions + FAAB balances (`yahooFaabSnapshot`), league settings (`/api/yahoo/league-settings`), roto rosters (`/api/yahoo/roto-rosters`), season-to-date roto standings (`/api/yahoo/roto-current`), official draft results (`/api/yahoo/draft-results`), pending trades (`/api/yahoo/pending-trades`), NHL waiver export (`/api/yahoo/hockey-waiver-export`), multi-sport roster injury scan (`runInjuryLog`).<br>**FantasyPros:** MyPlaybook matchup/roster JSON (`GET /api/data-sources/sync`, fallback projections/lineup).<br>**Fantrax:** Import (`getLeagueInfo`, `getTeamRosters`, `getPlayerIds`) and NHL ADP (`getAdp`), using per-league KV keys (`fantraxAuth:<fxId>`).<br>**Sleeper / MFL:** Draft/league structure import only (`/api/import/sleeper/:id`, `/api/import/mfl/:id`). | **Yahoo:** `yahooFaabSnapshot` fetches only `types=drop,commish;count=50` (not adds/trades, except `saveFootballCopy` which reads `types=add,drop,trade,commish;count=50` for NFL only). Available pools cap at 100/status (200 for NHL export) and flag `poolPotentiallyTruncated`.<br>**Fantrax:** 3 single-league keys live in KV; multi-league key is IP-locked and unusable from Workers edge without egress-IP solution; no scheduled Fantrax in-season sync yet.<br>**Sleeper:** No in-season roster/transaction/lineup sync yet (also non-commercial API restriction). | Live multi-day future lineup reads (`team/{key}/roster;date=YYYY-MM-DD` for today + next 2–3 days); Fantrax/Sleeper in-season sync; Yahoo football standings/playoff matchup reads; authorized platform write operations (explicitly out of scope until approved). |
| **Scheduled crons (`wrangler.toml`)** | Four active Worker crons:<br>1. `17 */4 * * *` — `runScheduledLeagueRefresh`: refreshes enabled Yahoo/FP snapshots (`leagueSnapshot:<id>`), runs quiet `irCheck:<id>`, saves content-hashed NFL copies (`footballCopy:<id>:<ts>`), syncs completed Yahoo auction results (`auctionResults:<id>`), syncs Yahoo roto current standings (`rotoCurrent:<id>`).<br>2. `0 8,9 * * 2` — `runScheduledFaab`: Tuesday 1–5am PT FAAB report for `leagueType === 'guillotine'` only.<br>3. `0 16,17 * * SUN` — `runScheduledSportsWaivers`: Sunday 9am PT NHL/NBA next-week waiver plan (opt-in via `sportsScheduleEnabled`).<br>4. `5,20,35,50 * * * *` — `runInjuryLog`: 5am–11:50pm PT quiet Yahoo NBA/NHL injury-status change log (`injuryLog`). | 4-hour cadence is too coarse for imminent lineup lock checks; 15-minute cron logs Yahoo injury changes only (no alerts, no lineup audit, Yahoo NBA/NHL only). | Hourly/game-aware Mac mini scheduler (`Nexus`), morning/nightly consolidated cross-league briefings, post-transaction re-verification trigger. |
| **Coverage contract & freshness** | `syncLeagueSnapshot()` records `coverage` (`roster`, `available`, `projections`, `marketMetadata`, `budgets`), `freshness` (`current`, `source`, `syncedAt`, `kind`), and `sourceStatus` per provider. `ir-alerts.js` enforces strict fail-closed `notCheckedReason()` (rejects stale >60m reads, fallback rosters, or missing `roster_slot`) and outputs `stuck | unverified | clear | not_checked`. `yahooHockeySnapshotForAssistant` refuses stale fallback for live assistant reads. | Spread across `leagueSnapshot:<id>`, `irCheck:<id>`, and `inseason:<id>` rather than one unified per-league coverage ledger. | Canonical 5-state per-league ledger (`VERIFIED_SAFE`, `ACTION_REQUIRED`, `PARTIAL`, `UNVERIFIED`, `ERROR`) with `lastTransactionScanAt`, `lineupHorizonChecked`, lock deadlines, and resumable league-by-league review state. |
| **Waiver history, FAAB & decision tickets** | `inseason:<id>` state, `inseasonReports:<id>` / `inseasonReport:<id>:<rid>` (last 30 reports), `inseasonTickets:<id>` / `inseasonTicket:<id>:<tid>` (claim order, suggested drop, FAAB bid tiers, deadlines), `faabCalibration:<id>` (up to 500 historical bid rows via `/api/inseason/calibration`), `footballCopy:<id>:<ts>` (NFL roster/available/transaction snapshots including `faab_bid` when changed). | Automatic Tuesday FAAB report runs only for **guillotine** leagues; non-guillotine NFL leagues have no automated bid-price calibration. Yahoo `transactions` are saved for NFL copies only—no cross-sport transaction diff or automated waiver-outcome/winning-bid ingestion into `faabCalibration`. | Automated cross-league waiver win/loss & competing FAAB market tracking; exact dropped-player waiver-clear countdown & unlock alerts; shared-drop claim conflict validator across active tickets. |
| **Schedules** | **NHL:** `api-web.nhle.com` rolling window (`/api/nhl/schedule`, `waiver-schedules.js`, 6h KV cache) and full-season per-team (`/api/nhl/team-schedule`, 24h KV cache).<br>**NBA:** `cdn.nba.com` rolling schedule in `waiver-schedules.js` (6h KV cache) + manual CSV fallback; ESPN per-team full-season schedule (`/api/nba/schedule`, 24h KV cache, flagged for replacement in `docs/ESPN_AUDIT.md`). | NBA full-season schedule depends on ESPN (Disney ToS prohibits automated scraping; replacement drafted in PR #111). No game-level **tip-off / puck-drop / kickoff lock timestamps** stored—only `YYYY-MM-DD` game dates. | Game-start lock timestamps per team/day for imminent-lock alerts; MLB daily/probable-pitcher schedules; NHL confirmed starting goalies (no clearly permitted free source found yet). |
| **Lineup coverage & start/sit** | `waiver-planner.js` (`fitLineup()`) computes legal daily slot matching for NHL/NBA streaming windows. `public/roto-forecast.js` (`projectTeamByCalendar()`) + `roto-server.js` (`projectServerRoto()`) run exact day-by-day roto slot allocation. `ir-alerts.js` detects healthy/ineligible players occupying `IR`/`IR+`/`IL`/`IL+` slots on Yahoo. | `yahooFaabSnapshot` reads **only today's default roster** (`team/{key}/roster`), not future days (`date=YYYY-MM-DD`), and does not verify whether a starter is out while an eligible healthy bench player has a game today or in the next 2–3 days. `ir-alerts.js` runs quietly with notifications disabled (PR #128). | Post-acquisition lineup audit across today + next 2–3 days; empty-starter / injured-starter / stale-post-transaction lineup detector; deliberate IL-rotation grace rule (NBA 5–8 day pre-set lineups); Fantrax weekly lock checker; Sleeper early-game IR lock warning. |
| **Injury & status handling** | Unified `playerAvailability()` in `player-status.js` (`OUT`/`INJ`/`OFS`/`SUSP`/`NA`/`LTIR`/`IR*`/`IL*`/`PUP*`/`NFI*` vs `Q`/`D`/`DTD`/`GTD`), bug fix separating `injury_status` from `is_keeper` (`flattenYahooMeta`), basketball `O` stopgap in `waiver-planner.js`, quiet 15-min Yahoo change logger (`injury-log.js`), and ESPN return-date badge (`/api/injuries`, 4h cache, flagged for replacement in `docs/ESPN_AUDIT.md`). | ESPN `/api/injuries` is ToS-restricted for sharing/selling; Yahoo gives status without return dates; `injuryLog` needs multi-day latency audit vs. official NBA PDFs before building alerts. | Return-date provider abstraction (`returnDate: string \| null`); probabilistic handling of `Q`/`GTD`/`O` short absences; back-to-back rest / late-scratch detection near lock. |
| **Player opinions & change detection** | `player-context.js` supports season-scoped `REVIEWED_PLAYER_CONTEXT` entries (`validFrom`/`validThrough`, `injury_outlook`, `injury_confidence`, `injury_source`, `target_class`) plus per-league `playerContext` overrides and `leagueRosterPreference()` holds (currently hard-coded to Yahoo NHL `135526`). | Static JS array + ad-hoc per-league array; no UI/API for timestamped confidence-tagged opinions, no dynasty-vs-redraft scoping, and no automatic reassessment triggers. | Versioned player-opinion store separated from league urgency; catalyst-based reassessment triggers (injury/depth-chart/usage/rank divergence) surfacing reviewable exceptions even on excluded players. |
| **Notifications & briefings** | Resend email helper (`sendEmail()` in `worker.js`, requires `RESEND_API_KEY` + `FAAB_REPORT_FROM`) wired only to `runScheduledFaab` (when `state.emailEnabled`) and manual `/api/inseason/email`. Stuck-IR emails were deliberately removed (PR #128). | Email is a stand-in only; no delivery receipt tracking beyond HTTP 200; no cross-league aggregation. | Glanceable consolidated 5-minute briefing across 50+ leagues (coverage counts, waiver wins/losses, newly dropped watchlist, actionable lineup/IR/lock exceptions, rank disagreements, research queue) via in-app inbox / mobile push (Pushover/Web Push/Daily OS app — undecided). |
| **MCP / Assistant bridge** | OAuth2-secured read-only `/mcp` server (`draft-lab-mcp.js`) with scopes `trades:read` and `rosters:read` (currently ChatGPT client only; tools for Yahoo pending trades and NHL waiver export). Server-side `roto-server.js` (PR #140) now exposes `loadSportPool`, `buildServerRotoInput`, `projectServerRoto`, `CategoryGaps`, `CategoryFit`, `TradePartners` directly in `worker.js`. | Narrow MCP toolset (trades + NHL export only) and single allowed OAuth client (ChatGPT). | Expanded MCP tools (`league_snapshot`, `standings_forecast`, `category_gaps`, `trade_partners`, `waiver_candidates`, `lineup_plan`, coverage ledger) + Claude client + Nexus service-token path. |

---

## 2. Operational Constraints Confirmed in Code

1. **Read-only boundary intact:** No Yahoo, Fantrax, Sleeper, or FantasyPros write endpoint is called anywhere in `worker.js`. All roster, waiver, lineup, and trade outputs are advisory.
2. **Cloudflare KV write budget (1,000 writes/day on free tier):**
   - Current writes per 4-hour cron (`6 runs/day`): 1 `leagueSnapshot:<id>` + 1 `irCheck:<id>` per enabled league (plus `footballCopy` only on hash change, plus `auctionResults` and `rotoCurrent` unconditionally for matching Yahoo leagues!).
   - Current writes for `injuryLog` (`5am–11:50pm PT` every 15m = `76 runs/day`): writes `injuryLog` on every run (`76 writes/day`), even if unchanged.
   - **Audit finding:** Unconditional writes for `leagueSnapshot`, `irCheck`, `auctionResults`, `rotoCurrent`, and `injuryLog` will scale poorly at 20–50+ leagues on the 1,000 writes/day free tier. P1 should skip KV writes when payload hashes are unchanged (matching `football-copies.js`'s SHA-256 diff pattern) and evaluate D1/SQLite or Mac mini storage for append-only history.
3. **External provider terms:**
   - **ESPN** (`/api/nba/schedule`, `/api/injuries`, `/api/nba/preseason-projections`): Disney ToS prohibits automated reading; see `docs/ESPN_AUDIT.md` for full replacement plan.
   - **Sleeper:** Free API is non-commercial only per `docs.sleeper.com`, and `/v1/players/<sport>` should be fetched at most once/day.
   - **Fantrax:** 3 single-league keys are live in KV (`fantraxAuth:<id>`); multi-league key is IP-locked to home network and cannot run from Cloudflare edge without an egress-IP proxy/Aegis (tracked separately).

---

## 3. Coverage Contract Gap Analysis

`docs/IN_SEASON_OPERATIONS_ROADMAP.md` defines a strict per-league coverage contract:
- Required metadata: `platform`, `leagueId`, `format`, `source`, `lastSuccessfulReadAt`, `lastTransactionScanAt`, `lineupHorizonChecked`, `status` ∈ `{VERIFIED_SAFE, ACTION_REQUIRED, PARTIAL, UNVERIFIED, ERROR}`, plus evidence, data freshness, lock deadlines, and uncertainty.

**What exists today vs. what is missing:**
- **Exists:** `syncLeagueSnapshot()` tracks `coverage`, `freshness`, and `sourceStatus`; `ir-alerts.js` enforces fail-closed `not_checked` when Yahoo fails, falls back to cached/FP data, is >60m old, or omits `roster_slot`.
- **Missing for P1:**
  1. No unified per-league `coverageLedger:<leagueId>` record combining roster sync, transaction scan, and multi-day lineup audit into the canonical 5 states.
  2. `syncLeagueSnapshot()` does **not** fetch full transactions (`add`, `drop`, `trade`, `commish`) for non-NFL leagues, nor does it store a `lastTransactionScanAt` or compute a transaction diff since the previous scan.
  3. Yahoo roster fetches read only the current default day (`team/{key}/roster`)—never `team/{key}/roster;date=YYYY-MM-DD` for today + next 2–3 days—so `lineupHorizonChecked` is currently `0 days` (lineup legality is not audited at all).
  4. No check for empty active starter slots when an eligible healthy bench player has a scheduled game on that date.
  5. No detection of post-transaction lineup resets (Yahoo can reset future pre-set daily lineups after an add/drop/trade).

---

## 4. Google Drive Specs Still to Compare (Outside This Repo)

P0 in `docs/IN_SEASON_OPERATIONS_ROADMAP.md` calls for comparing three historical Google Drive documents without replacing them:
1. `fantasy-daily-briefing-protocol.md`
2. `fantasy-valuation-engine-handoff-2026-09-07.md`
3. `02 - Integration, Automation, and Scaling Notes` (Sections 14+)

**Status:** These three files are **not checked into `hkeseyan/aeo-draft-lab`** (and were not accessible from this workspace). They should be compared in a Drive-connected session (or exported summaries cross-checked) before freezing P2/P3 schemas—especially fair-value vs. market-value separation and REQ-01..REQ-36 hockey rules (already partially reflected in `docs/WAIVER_DECISION_LOGIC.md`).

---

## 5. P1 Narrow-Pilot Implementation Checklist

Target scope from roadmap: **1 Yahoo NFL waiver league + 1 Yahoo NHL or NBA league**, safety verification first (no automated claims/lineup writes; no noisy emails until alert rules are agreed by voice).

### Step 0 — User decisions before coding P1
- [x] **Confirm pilot leagues (2026-12-26):**
  - **NBA:** Exhibit 10 (`yahoo-exhibit-10`, Yahoo `478.l.69840`, 12-team 9-cat H2H, daily lineups, 2 IL)
  - **NHL:** Yahoo Prize H2H-Cat `3175` (`yahoo-prize-cat-3175`, Yahoo `3175`, 12-team H2H Categories, daily lineups, 2 IR)
  - **NFL:** Fantastic Auction (`fantastic-auction`, Yahoo `835427`, 14-team keeper auction, FAAB, 2 IR)
- [ ] **Confirm baseline measurement:** log one week of actual manual check time per pilot league so the >=50% mandatory-time-reduction target can be measured honestly.
- [ ] **Compare Google Drive specs** (`fantasy-daily-briefing-protocol.md`, `fantasy-valuation-engine-handoff-2026-09-07.md`, Sections 14+) in a Drive-connected session to verify no existing requirement is missed.
- [ ] **Verify Yahoo flexible-IL settings JSON live (new 2026-12-26 requirement):** inspect a live `league/478.l.69840/settings` response (Exhibit 10) to confirm the exact JSON key Yahoo uses for per-league commissioner-configured IL status eligibility, and check whether Yahoo's API exposes a commissioner settings-change log endpoint or requires diffing cached `settings` snapshots.

### Step 1 — Per-league Coverage Ledger (pure module + KV) — **Built (2026-12-26)**
- [x] Create pure module `coverage-ledger.js` implementing the canonical 5-state contract (`VERIFIED_SAFE`, `ACTION_REQUIRED`, `PARTIAL`, `UNVERIFIED`, `ERROR`) with fields: `leagueId`, `platform`, `sport`, `format`, `source`, `lastSuccessfulReadAt`, `lastTransactionScanAt`, `lineupHorizonChecked`, `locks`, `settings` (including per-league IL/IR eligibility & commissioner change diffs), `issues[]`, `advisories[]`, `uncertainty[]`, `evidence`.
- [x] Enforce fail-closed transitions: failed Yahoo read, expired OAuth token, missing `roster_slot`, stale >60m read, or fallback-only roster **never** yields `VERIFIED_SAFE` (yields `ERROR`, `UNVERIFIED`, or `PARTIAL` with explicit reason).
- [x] Store per-league ledger in KV (`coverage:<leagueId>`) using SHA-256 content-hash diffing (skip `kv.put` when unchanged, protecting the 1,000 writes/day budget), snapshot/diff Yahoo `league/{key}/settings` at most once per 24h (`leagueSettingsSnapshot:<leagueId>`), and expose admin-only `GET /api/inseason/coverage` (+ `?refreshSettings=1` and `POST /api/inseason/coverage/ack-settings`).

### Step 2 — Transaction Diff (Yahoo read-only)
- [ ] Generalize `yahooTransactionRows()` in `worker.js` beyond NFL `saveFootballCopy` so pilot leagues read `league/{key}/transactions;types=add,drop,trade,commish;count=50`.
- [ ] Build pure `diffTransactions(prevSeenKeys, currentTxns, myTeamKey)` returning: (a) newly acquired/dropped players on my team, (b) newly dropped league-wide players (for watchlist), (c) processed waiver/FAAB outcomes (`faab_bid`, winner), and (d) whether my roster changed since the last lineup check (`requiresLineupReaudit: true`).
- [ ] Persist minimal watermark (`lastTransactionKey` / `lastTransactionScanAt`) per pilot league.

### Step 3 — Multi-Day & Post-Acquisition Lineup Audit (Yahoo NHL/NBA + NFL)
- [ ] Add Yahoo dated roster read helper `yahooRosterForDate(token, teamKey, dateStr)` (`team/{key}/roster;date=YYYY-MM-DD`) for today + next 2 days (3-day horizon) on daily leagues (NHL/NBA) and current scoring week on NFL.
- [ ] Build pure `auditLineup(rosterByDate, scheduleByDate, leagueProfile, { recentTransactionAt, previousLineups })` checking:
  - Open legal starter slots where a healthy/eligible benched player has a scheduled game that day.
  - Active starters with confirmed `OUT`/`INJ`/`OFS`/`IR` status (using `player-status.js`) when an eligible healthy replacement sits on the bench (respecting basketball `O`/rest uncertainty and never alerting on `Q` alone).
  - Post-acquisition stale/reset lineup detection: newly acquired player sitting on bench while a starter slot is open, or future-day lineup unexpectedly reverting after a transaction.
  - Stuck-IR status cross-referenced from `ir-alerts.js` (flagged as informational/pickup-cost context rather than standalone urgent alert unless adds/lineups are blocked).
- [ ] Record exact `lineupHorizonChecked` (dates verified + whether each day had resolved schedule data) into the coverage ledger.

### Step 4 — Verification, Edge-Case Tests & False-Negative Log
- [ ] Unit + Worker integration tests (`tests/coverage-ledger.test.mjs`) covering all mandatory P1 negative cases:
  1. Missing Yahoo OAuth / 401 / 403 permission error → `ERROR` (never `VERIFIED_SAFE`).
  2. Stale snapshot (>60m) or FantasyPros-only fallback → `UNVERIFIED` / `PARTIAL`.
  3. Newly acquired player landing on bench with an open legal slot → `ACTION_REQUIRED`.
  4. Waived/dropped player still referenced in prior saved lineup or reset future-day lineup → `ACTION_REQUIRED`.
  5. Healthy player deliberately kept in IR with no pending pickup → surfaced as context, does not spam false-positive urgent alerts.
  6. Unresolved team schedule on a future date → `PARTIAL` with explicit uncertainty note (never treated as zero games).
- [ ] Add a lightweight `falseNegativeLog` review workflow (or log entries on the pilot card) during the first 1–2 live weeks so any missed lineup/waiver issue is captured and turned into a regression test before P2 briefings begin.
