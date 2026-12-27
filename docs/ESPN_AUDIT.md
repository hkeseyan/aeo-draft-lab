# ESPN Dependency Audit & Replacement Plan

**Status:** Audit complete (2026-12-26). No production code changed yet — timing of the replacement (now vs. before sharing/commercializing) still needs the user's decision.

## Why this matters

ESPN properties are covered by [The Walt Disney Company Terms of Use](https://disneytermsofuse.com/), which prohibit accessing, monitoring, copying, or extracting the services using a "robot, spider, script, or other automated means" and prohibit building datasets/databases or AI tools from automated extraction (aside from public search-engine indexing permitted by `robots.txt`).

All three live Worker integrations below call undocumented/public ESPN endpoints automatically. They are acceptable to understand as existing personal prototypes, but **every live automated ESPN fetch must be replaced before the app is shared with friends or sold.**

---

## 1. Live automated ESPN calls (must replace before sharing/selling)

| Feature / Route | Code location | Upstream URL | Cache & cadence | What breaks if removed |
| --- | --- | --- | --- | --- |
| **NBA team full-season schedules** (`GET /api/nba/schedule?teams=...`) | `worker.js` `nbaTeamSchedule()` (L1801–1810), `NBA_TEAM_ESPN_SLUG` / `nbaEspnSlug()` (L1792–1800), route handler (L2568–2593); client `public/roto-ui.js` `loadTeamSchedules()` (L48–68) | `https://site.api.espn.com/apis/site/v2/sports/basketball/nba/teams/${slug}/schedule` | KV `nba:sched:${team}`, 24h TTL | NBA Lineup Budget loses per-team remaining game counts and real dates; day-by-day calendar simulation (`RotoForecast.projectTeamByCalendar`) falls back to the season-aggregate model with the flat 82-game horizon and `Bench Coverage %`. Weekly NBA leagues lose `weeksRemaining` / `gamesPerWeek`. |
| **NBA & NHL injury return dates** (`GET /api/injuries?sport=nba\|nhl`) | `worker.js` `espnInjuries()` (L1835–1850), route handler (L2594–2611); client `public/roto-ui.js` `loadInjuries()` / `injuryGamesLikelyMissed()` (L75–103, L388, L480–481) | `https://site.api.espn.com/apis/site/v2/sports/{basketball/nba\|hockey/nhl}/injuries` | KV `espn:injuries:${sport}`, 4h TTL | Lineup Budget loses the `(≈X missed by YYYY-MM-DD)` badge and editorial comment tooltip next to injured players' names. Core allocation, Yahoo injury status badges (`O`, `GTD`, `INJ`, etc.), and the quiet Yahoo 15-minute injury log (`injury-log.js`) continue to work untouched. |
| **NBA preseason projection blend (25% weight)** (`GET /api/nba/preseason-projections`) | `worker.js` `nbaEspnProjections()` / `parseNbaEspn()` (L1958–1983), route handler (L2504–2522); client `public/index.html` `loadNbaPreseasonProjections()` (L5118–5133) | `https://lm-api-reads.fantasy.espn.com/apis/v3/games/fba/seasons/${season}/segments/0/leaguedefaults/1?view=kona_player_info` | KV `nba:preseason-projections:v2`, 6h TTL | The live re-blend loses its 25% ESPN source (and its projected GP anchor alongside Hashtag; note that live re-blending is already gated on Hashtag returning full rows, which became Premium-only in Oct 2026). Remaining weights would re-normalize over Hashtag (when available) + CBS Sports (currently rate-only). Embedded snapshot stays in force on failure. |

---

## 2. Manual script & static/historical references (not live Worker fetches)

| Artifact | Location | What it is | Action needed |
| --- | --- | --- | --- |
| **NBA observations refresh script** | `scripts/refresh-nba-observations.mjs` | Manual CLI script fetching `lm-api-reads.fantasy.espn.com` season-to-date totals to write `data/nba-observations-YYYY-MM-DD.json`. | Replace with a permitted stats source (e.g., BALLDONTLIE paid tier) before automating or distributing fresh refreshes. |
| **Oct 28 Game of Zones observations snapshot** | `data/nba-observations-2026-10-28.json` and `NBA_ROTO_REVIEW.observations` in `public/index.html` (L5018) | Static snapshot of 403 early-season NBA stat lines embedded for the Oct 28 review. | Re-source or drop before commercializing/redistributing; historical record only. |
| **Oct 2026 embedded NBA projection pool (`PLAYERS_CSV_NBA`)** | `public/index.html` (L2550–3120+, L5022, L5141) | Embedded preseason snapshot containing `espn_adp` column, `proj_src` tokens citing `espn`, and `{id:'espn', weight:0.25}` in `NBA_PROJECTION_SOURCES`. | Re-build the 2027-28 embedded pool without ESPN ADP/projections before sharing/selling. |
| **Team-code crosswalk docs** | `docs/NBA_TEAM_CODES.md` | Reference mapping `GSW`/`NOR`/`NYK`/`PHO`/`SAS`/`UTH`/`WAS` across our pool, ESPN, Fantrax, and Yahoo. | Keep as crosswalk history; add columns for replacement providers (e.g., BALLDONTLIE, API-SPORTS) as they are adopted. |
| **League profile `scg-irs`** | KV / `FEEDBACK.md` note; `public/index.html` L8022 comment | Manual ESPN draft-room profile (RB/WR-only flex). Makes **zero** ESPN API calls. | No API change needed; keep flex handling intact. |
| **Docs & tests** | `SPECS.md` (L130–135, L158, L369–374, L856, L1159), `CLAUDE.md` (L167), `tests/injuries.test.mjs`, `tests/boot-smoke.mjs` | Specs, prior notes, and fixture tests mocking ESPN payloads. | Update specs and tests as each live route migrates. |

*(NHL full-season schedules already use `api-web.nhle.com` and do **not** touch ESPN. Rolling waiver schedules in `waiver-schedules.js` use `cdn.nba.com` / `api-web.nhle.com`, not ESPN.)*

---

## 3. Permitted replacement options

### A. NBA schedules (`/api/nba/schedule`)
- **Primary plan (already drafted in [PR #111](https://github.com/hkeseyan/aeo-draft-lab/pull/111)):** **BALLDONTLIE** primary + **API-SPORTS (API-NBA)** backup behind a single shared server-side schedule service, with cached last-known-good dates, explicit source/freshness metadata, and postponement handling.
- **Terms & cost:**
  - [BALLDONTLIE API](https://www.balldontlie.io/): requires a free account & API key. Free tier is 5 req/min and covers core teams/players/games; BALLDONTLIE Terms permit lawful personal and commercial use within rate limits.
  - [API-SPORTS](https://api-sports.io/) (API-NBA): free tier includes 100 req/day; commercial use is permitted under API-SPORTS terms.
- **Gate:** Run PR #111's authenticated validation script (`npm run validate:nba-schedule`) once API keys are configured in a secret manager, confirm 30-team 82-game totals and Cup handling, and observe latency before switching production.

### B. Injury status & return dates (`/api/injuries?sport=nba|nhl`) — *hardest gap*
Return dates are the one field free/authenticated fantasy platform APIs do **not** expose cleanly:
- **Free status-only (already live):** **Yahoo Fantasy API** gives current injury statuses (`O`, `GTD`, `Q`, `INJ`, `IR`, `IR-LT`, `OFS`, etc.) for players on connected Yahoo rosters, with **no return date**. Sleeper's player endpoint (once/day limit) also gives status without a structured return date.
- **NBA paid low-cost option:** **BALLDONTLIE All-Star** (~$9.99/mo for NBA, 60 req/min) exposes NBA player injuries (and webhooks on higher tiers). Verify whether its injury response includes a reliable structured return date before migrating.
- **Commercial / licensed structured `estimated_return_date` (NBA & NHL):**
  - **[Sportradar](https://sportradar.com/)**: provides official league-backed NBA and NHL injury feeds that explicitly include an `estimated_return_date` field alongside status. Quote-based enterprise pricing; 30-day trial available.
  - **[SportsDataIO](https://sportsdata.io/)**: NBA and NHL injury endpoints with status, start date, body part, and editorial notes (structured return-date availability varies by sport). Discovery Lab / entry tiers exist for delayed/non-live dev; commercial production is license-based.
  - **RotoWire** (B2B syndication): strong beat-reporter notes and expected return timelines; quote-based pricing.
- **Recommended graceful degradation:** Decouple `/api/injuries` into a provider interface returning `{name, team, status, returnDate: string|null, comment, source, fetchedAt}`. Keep `injuryGamesLikelyMissed()` strictly optional (`returnDate != null`): when no licensed return-date source is configured, show the Yahoo/Sleeper status badge cleanly without inventing a date or silently falling back to ESPN.

### C. NBA projections (`/api/nba/preseason-projections`) & observations (`scripts/refresh-nba-observations.mjs`)
- **Preseason projections:** Remove `nbaEspnProjections()` from the live blend route.
  - **Near-term (personal):** Re-weight remaining sources (CBS Sports rate-only + Hashtag Basketball when user supplies a licensed export/Premium pull) and add Yahoo/Fantrax ADP as the `adp` source instead of `espn_adp`. *(Confirm CBS Sports' and Hashtag Basketball's terms before redistributing automated scrapes in a shared/commercial product.)*
  - **Before sharing/selling:** Switch to a licensed projection feed (e.g., SportsDataIO projections, FantasyPros commercial license, or user-uploaded CSV imports so users bring their own projections).
- **Season-to-date observations (`refresh-nba-observations.mjs`):** Replace ESPN with BALLDONTLIE stats (All-Star/GOAT tier) or API-SPORTS API-NBA game logs, both of which permit commercial use within plan limits.

---

## 4. Recommended phased migration

1. **Now (no risk to existing personal app, zero new spend):**
   - Keep this audit as the reference checklist.
   - Define a clean `returnDate: string | null` contract so the UI works cleanly when return dates are unavailable (`null`), rather than hard-coding ESPN wording in tooltips/comments.
2. **Next (schedules — lowest cost, already designed):**
   - Finish authenticated validation in PR #111 (BALLDONTLIE free key + API-SPORTS free key) and migrate `/api/nba/schedule` to the shared schedule service. This removes the heaviest per-team ESPN request volume.
3. **Before inviting friends or selling:**
   - Remove `nbaEspnProjections()` from `worker.js` and `refresh-nba-observations.mjs`.
   - Rebuild the embedded NBA pool without `espn_adp` or ESPN projection rows.
   - Replace `espnInjuries()` with Yahoo/Sleeper status-only + optional paid BALLDONTLIE ($9.99/mo NBA) or licensed Sportradar/SportsDataIO return-date feed (and confirm NHL injury return-date budget vs. dropping NHL return-date estimates).
   - Confirm terms for CBS Sports and Hashtag Basketball before enabling any automated scrape for other users.
