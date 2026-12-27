# NBA schedule provider migration (2026-12-24)

## Agreed direction

**Updated 2026-12-27 — migrated in code (pending deploy + first live refresh):**
- `/api/nba/schedule` (Lineup Budget) and `waiver-schedules.js` (Waiver Lab / lineup audit) now share the canonical server-only **BALLDONTLIE** schedule service built on `nba-schedule-source.js`.
- Resumable refresh (`advanceNbaSeasonRefresh`, invoked by the 4-hour cron and admin-only `POST /api/nba/schedule/refresh`) paginates `regular` + `ist` respecting the 5 req/min spacing, excludes postseason/postponed/Cup-championship games, validates matchup uniqueness, and publishes atomically to KV `nba:schedule:v2:season:<season>` with no short KV TTL (24h fresh check, last-known-good retained indefinitely on outage/429).
- Waiver Lab reads the canonical season snapshot when available or fetches just the requested window directly from `BALLDONTLIE` (`waiver:schedule:nba:<start>:<end>`, 6h fresh + last-known-good fallback), mapping `NOR`→`NOP`, `PHO`→`PHX`, `UTH`→`UTA`.
- Live ESPN calls are removed from `/api/nba/schedule` (ESPN injuries remain in place separately per user decision until paid return-date data is added).

**Updated 2026-12-26 after live authenticated probe:**
- **API-SPORTS free tier is out for 2026–27** — live probe returned `{"plan":"Free plans do not have access to this season, try from 2022 to 2024."}`. Steer away from API-SPORTS for schedules now; revisit it as a backup only if a paid subscription is purchased later for other capabilities.
- **Primary ($0):** Use **BALLDONTLIE**'s documented free games endpoint (verified to return the full 2026–27 season) with a **24h KV cache + last-known-good fallback**. Use official NBA team listings and Hashtag Basketball for manual reconciliation only. Do not add scraping as a fallback or pay for a source yet.

*(Original 2026-12-24 plan below kept for reference.)*
Use BALLDONTLIE's documented free games endpoint as primary and API-SPORTS'
dedicated NBA free tier as the independent budget fallback. Use official NBA
team listings and Hashtag Basketball for manual reconciliation only. Consider
Sportradar as a licensed enterprise alternative if reliability requirements
justify its price. Do not add scraping as a fallback or pay for a source yet.

Current production is **unchanged**: `/api/nba/schedule` (Lineup Budget) uses
an unofficial ESPN endpoint with a per-team 24-hour cache; `waiver-schedules.js`
uses an NBA CDN schedule for Waiver Lab. They are not yet the same schedule.
The new adapters and CLI are a validation-only step, not evidence of a live
production migration. No API keys are included.

## Licensing and operational evidence

- [BALLDONTLIE NBA API](https://docs.balldontlie.io/):
  free Games endpoint; 5 requests/min; cursor pagination, max 100 records;
  scheduled/final/postponed and other normalized lifecycle states. Live data
  is best effort, and schedule-change latency has not been measured.
- [BALLDONTLIE terms](https://www.balldontlie.io/terms):
  permits fantasy apps and commercial data use, subject to third-party rights.
- [API-SPORTS NBA API](https://api-sports.io/documentation/nba/v2) and
  [pricing](https://api-sports.io/sports/nba): free 100 requests/day; statuses
  1-6 include postponed and canceled; free-data availability can be limited.
  [Terms](https://api-sports.io/terms) permit apps but restrict direct resale;
  user remains responsible for third-party rights.
- [API-SPORTS 2026-27 guide](https://www.api-football.com/news/post/2026-2027-nba-season-guide-to-using-data-with-api-sports):
  query with league=standard, season=2026. The stage-2 regular-season mapping
  is provisional until live fixture validation; Cup classification also
  must reconcile to 82 games/team before production.
- [Sportradar schedule](https://developer.sportradar.com/basketball/reference/nba-schedule):
  active-season cache TTL 10 min, updates as changes occur. Its
  [status workflow](https://developer.sportradar.com/basketball/docs/nba-ig-game-status-workflow)
  explicitly uses a new ID for a makeup game, leaving the old postponed ID.
- [NBA terms](https://www.nba.com/termsofuse): public/commercial reuse and
  fantasy-statistics restrictions; website access is not an app data license.

## Fixed official benchmark

Use Eastern calendar dates (not raw UTC dates), starting December 23, 2026:

| Team | Dec 23–27 | Dec 28–Jan 3 |
|---|---|---|
| LAL | 23 DEN, 25 PHI, 27 MEM (3) | 29 HOU, 31 @NOR, Jan 2 @CHI, Jan 3 @TOR (4) |
| BOS | 23 POR, 25 MIA (2) | 28 CLE, 30 @CHI, Jan 1 @UTH, Jan 2 @POR (4) |

Official evidence: [Lakers](https://www.nba.com/lakers/schedule),
[Celtics](https://www.nba.com/schedule/celtics),
[additional Celtics fixtures](https://www.nba.com/celtics/game/0022600459-cavaliers-vs-celtics-boston-ma-12-28-2026/event-details).
Public cross-checks matched all 13 team-game listings:
[CBS LAL](https://www.cbssports.com/nba/teams/lal/los-angeles-lakers/schedule/),
[CBS BOS](https://www.cbssports.com/nba/teams/BOS/boston-celtics/schedule/regular/),
[RealGM LAL](https://basketball.realgm.com/nba/teams/Los-Angeles-Lakers/13/Schedule/9047),
[RealGM BOS](https://basketball.realgm.com/nba/teams/Boston-Celtics/2/Schedule/),
[StatMuse LAL](https://www.statmuse.com/nba/ask/lakers-schedule-this-year),
[StatMuse BOS](https://www.statmuse.com/nba/ask/celtics-upcoming-games).
[Hashtag advanced grid](https://hashtagbasketball.com/advanced-nba-schedule-grid)
also matched the first date range. Those checks were public human-viewable
schedule pages, **not authenticated API validation**.

Historic edge case: [NBA Jan 15, 2025 schedule adjustments](https://www.nba.com/news/nba-game-schedule-adjustments-2024-25):
CHA at LAL was postponed from Jan 9 to Feb 19. Exclude the original,
include the makeup exactly once. Cup group/knockout regular-season games
count, but the [NBA Cup championship](https://www.nba.com/news/nba-cup-frequently-asked-questions)
does not; 80 announced games/team before Cup assignments are not a
complete 82-game schedule.

## Run the acceptance tool

1. Create free accounts at [BALLDONTLIE](https://app.balldontlie.io/) and
   [API-SPORTS](https://dashboard.api-football.com/). Confirm current NBA
   data is available on the free backup plan.
2. Set `BALLDONTLIE_API_KEY` and `API_SPORTS_KEY` locally via a secret manager
   or a shell environment. Do not send tokens in chat, commit keys, or create
   client-side variables.
3. Run `node tests/nba-provider-validation.test.mjs` for offline tests.
4. Run `node scripts/validate-nba-schedule.mjs` for the actual read-only audit.
   The full-season BDL scan intentionally takes several minutes (13s minimum
   spacing); the historical test may require additional pages.

The script exits nonzero for provider errors, missing/unexpected official
sample matchups, a non-82 total (after Cup assignment), duplicate matchups,
provider disagreement, or missing/duplicate makeup-game representation.
A genuine calendar change after the stated benchmark should be investigated,
not overwritten to force a passing test. The fixed benchmark is deliberately
for the 2026-27 season and will need refreshing for future seasons.

## Next implementation after live validation

- Replace both NBA paths with one server-only normalized schedule cache,
  using a provider adapter and stable provider-game IDs. Retain last-known-good
  rows and fetchedAt; never substitute an empty feed for an error. On
  disagreement consult official schedule/mark uncertain rather than silently
  combining providers. API-SPORTS stage/Cup mapping, team aliases, and free
  current-season availability must be verified first.
- Daily full season refresh, hourly near-term refresh, and targeted status
  refresh at game times (while respecting limits). Measure actual status/change
  lag over at least one week and handle 429/failed pages without publishing
  incomplete snapshots. Scheduled jobs should not run full-season scans every
  five minutes. Do not activate integrations until credentials and staging
  results are verified.
- Reuse the existing Lineup Budget (daily and weekly variants), Waiver Lab,
  matchup and future lock-in tools. Preserve planned-start user overrides;
  count only eligible games within each league's start/end dates and scoring
  timezone; keep status ambiguity explicit. League-specific lock-in windows
  and already-started games are not interchangeable with total schedule.
- Wire stale/unknown UI indicators, retry/backoff, and production tests before
  enabling the provider switch. Store provider secrets in Worker secret
  storage only when the live gate passes.
