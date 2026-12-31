# AEO-Keepers Draft Lab — project brief

Interactive fantasy-football **keeper draft tool** for the "AEO-Keepers" league (plus
two auction/superflex leagues, see Multi-league below), deployed as a Cloudflare
Worker. This file orients a fresh session; read it first, then skim the files named
below.

## Feedback & specs workflow — check this every session

The user moves between Claude Cowork, Claude Code, and other environments, and
captures feedback in the moment while using the app rather than trying to remember
it later. To keep that from getting lost on handoff:

- **`FEEDBACK.md`** — running inbox of feedback/ideas, newest first, each tagged
  🆕 new / 🔧 in progress / ✅ done / ⛔ won't do. **Read it at the start of every
  session** and triage anything 🆕: act on it if small and unambiguous, ask the user
  if it's larger or ambiguous, or note why it's deferred.
- **`SPECS.md`** — the current, authoritative description of what the app does. When
  a `FEEDBACK.md` item is resolved, fold the resulting behavior into `SPECS.md` and
  mark the feedback entry ✅ (keep the line — it's history, don't delete it).
- Whenever the user gives feedback in conversation (in any environment), append it
  to `FEEDBACK.md` as a new 🆕 entry before doing anything else, even if you're also
  acting on it immediately in the same turn.

- **Daily OS, at milestones** (the user, 2026-12-25): when something ships or a PR
  opens, a decision or plan changes, work is stuck or needs the user, or the session
  ends, update the matching Daily OS card if that connection is available. Include
  new ideas and requests mentioned along the way. Not every turn. `FEEDBACK.md`
  still holds Draft Lab feedback; the card gets the result and the next step. This
  repo is public, so personal details go on the card, never here.

## What it is
A single-page web app (`public/index.html`) for pre-draft prep: ranked player board,
per-team rosters + keeper modeling, draft-pick & player trades, a need-aware
snake-draft simulator with per-owner tendencies, a strategy-comparison "lab," and
cloud-saved mock history — all synced across devices via Cloudflare KV. Multiple
leagues are served from one deployment via KV-backed league profiles, editable
in-app (see "Multi-league support" below) — no code change needed to add a league.

## Tech stack & deploy
- **Cloudflare Worker + Static Assets.** `worker.js` is authoritative for all
  server-side logic — routes `/api/*` to a KV-backed API and serves everything else
  from the `ASSETS` binding (`public/`). No build step; don't add one.
- **KV** namespace `mocks` (id `1d439dfe62f1412da95101491c170cef`) bound as
  **`MOCKS`** in `wrangler.toml`. `[assets] directory = "./public"` with
  `not_found_handling = "single-page-application"`.
- **Deploy:** `npx wrangler deploy` from this folder. Live at
  https://aeo-draft-lab.hkeseyan.workers.dev
- Local preview: `npx wrangler dev`.
- This repo also has a Cloudflare Workers Build integration connected via GitHub —
  pushes to the connected branch trigger an automatic build/deploy independent of
  running `wrangler deploy` locally (see the Cloudflare dashboard for that project's
  build status). Ship changes via a PR against `main`, not a force-push — this repo
  uses PRs (see closed PR history) and other sessions/devices may be working from
  the same `main`. **Merge your own PR as soon as its CI is green; don't ask the
  user to say "merge it"** (the user, 2026-10-17). Merging deploys, so CI and the
  local tests still have to pass first.
- `functions/` is a leftover Cloudflare Pages Functions implementation, superseded
  by `worker.js`. Left in place for reference only; unused by the current deploy.
  Don't touch it.

## Files
- `public/index.html` — the entire app (HTML+CSS+JS), self-contained (no external
  JS/CSS dependencies). AEO-Keepers' player data is embedded as `PLAYERS_CSV_AEO`
  and roster data as `ROSTERS_RAW_AEO` inside the hardcoded `LEAGUES_DEFAULT`
  registry — the offline/first-run fallback (see Multi-league support). Key
  globals: `LEAGUE` (active league's settings), `LEAGUES` (cloud-backed registry of
  all league profiles), `OWNER_SLOT` (draft order for the active league), `PLAYERS`,
  `ROSTERS`, `assigned` (keeper picks), `pickOwnerOverride`/`playerTrades` (trades),
  `TENDENCIES` (per-owner opponent-model bias). Views: Draft Room, Teams & Keepers,
  Trades, Mocks, Strategy Lab, Data, Leagues.
- `worker.js` — API, all KV-backed, league-scoped via `?league=`: `GET/PUT
  /api/setup` (keepers/trades/tendencies/in-progress picks) with rolling backup
  history (`GET /api/setup/history`, `POST /api/setup/restore`); `GET/POST
  /api/leagues`, `PUT/DELETE /api/leagues/:id` (league profile CRUD); `GET
  /api/import/sleeper/:id` (best-effort structure import); `GET/POST /api/mocks`,
  `GET/DELETE /api/mocks/:id`. Optional `AUTH_TOKEN` env var gates the API.
- `wrangler.toml` — Worker + assets (`./public`) + KV binding.
- `players-2026.csv` — AEO-Keepers source player data (source of truth for the
  `PLAYERS_CSV_AEO` embed); not served directly.
- `.assetsignore` — keeps dotfiles/non-public files out of the servable asset set
  (defense-in-depth; the `public/` directory boundary does the structural work).
- Domain context lives one level up in the parent project `../` (Google Drive):
  `../football/leagues/aeo-keepers/{settings,keepers,strategy}.md`,
  `../football/leagues/aeo-keepers/data/{team-rosters-2026,keeper-pool-2026,players-2026}.csv`,
  `../shared/{strategy-principles,data-sources,glossary}.md`,
  `../football/_shared/strategy.md`.

## League facts (AEO-Keepers)
- 12-team, **Half-PPR**, **snake**, keeper league. Draft **Sept 8 2026**; keeper deadline **Sept 1**.
- Scoring quirks: **6-pt passing TDs** + 300/450 passing-yard bonuses (FantasyPros proj assumes 4-pt pass TDs → our QBs outscore `proj`); **0.5 per rushing first down**; **40+ yard play bonuses**; FG by yardage. Roster: QB, 3WR, 2RB, TE, W/R/T flex, K, DEF, 6 BN, 2 IR. No superflex.
- **Draft order (slot→owner):** 1 Mher, 2 Sako, 3 Savada, 4 Taron, 5 Dirty, **6 Hovo (the user)**, 7 Shant, 8 Edward, 9 Aren, 10 Jiro, 11 Haiko, 12 Robert. Editable in-app via the Leagues tab (see Multi-league support) — this list reflects the current default, not a hardcoded ceiling.
- User = **Hovo**, drafts 6th. Keepers (editable in app): JSN 5.06, Judkins 8.07, Burden 11.06 (Tuten 5th and Herbert 10th are alternates).
- Keeper rules: up to 3; cost = one round earlier than last year's draft round (escalates yearly); FA keeper = 10th; a player can be kept 3 seasons (not counting the one drafted or added), resetting after a year not kept; keeper rights move with an offseason trade; declare 7 days pre-draft. Rules WATCH: a pending league vote may add superflex (would ban QB keepers) and/or remove DEF+K — confirm status before relying on QB strategy.
- Data sources: FantasyPros ECR/ADP + projections (primary) blended with Yahoo ADP weighted <50% (`adp = 0.67*FP + 0.33*Yahoo`). **There is no automated refresh job** — checked `RemoteTrigger` on 2026-08-24 and found none (a routine description to that effect existed only as unverified prior documentation). Refreshing ADP/ECR/projections is a manual pull from fantasypros.com's half-PPR rankings/ADP/projections pages (see FEEDBACK.md, 2026-08-24 "ADP/ECR data feels stale" for the method: `ecrData` embedded in the rankings page HTML goes 882 deep; the ADP page's per-site breakdown loads via JS and needs a browser fetch, not curl; season-long FPTS projections are paywalled beyond the top 10 per position without a FantasyPros login). Do this refresh by hand when the pool feels stale — there's no cron to rely on.

## Opponent model (need-aware rival picks + per-owner tendencies)
Rivals score a consideration set (top 40 available by ADP) on `-ADP + 26×needScore
(pos) - 8×tendencyBias(owner,pos) - 90 if K/DST before round (rounds-2) ± noise`.
`needScore` is 1 while a starter slot is open, 0.6 if FLEX-eligible and FLEX is
open, -1 once at depth cap (vetoed outright, not just penalized — no tendency bias
can make a team stockpile a 4th QB), else 0.15 bench depth. Tendencies are hand-set
per owner (same people every year) rather than mined from history: an enable
checkbox + QB/RB/WR/TE bias (-3..+3) on Teams & Keepers, persisted in saved config
and cloud setup. Shared by Draft Room and Strategy Lab (`rivalScore`/
`bestRivalChoice` in `public/index.html`) so their results don't diverge. See
`SPECS.md` → "Opponent model" for the full writeup.

## Multi-league support
League profiles (settings + owners/rosters/players) live in KV (`league:<id>`),
editable from the **Leagues** tab — create/edit/delete without a code change or
redeploy. `LEAGUES_DEFAULT` in `public/index.html` remains as the offline/first-run
fallback (and what seeds the cloud on a truly empty KV store) but the cloud copy is
authoritative once it exists. A header dropdown switches the active league;
`/api/*` routes take `?league=` to scope their data. Auction-type keeper leagues
now have an MVP salary-cap Draft Room: adjustable keeper scenarios across all teams,
keeper/draft spend + money-left/max-bid accounting, manual winning-bid entry, undo,
market-value-driven simulated sales, and auction mock persistence. Strategy Lab is
still unavailable for auction leagues. The market-dollar curve is intentionally
provisional until the league-aware custom ranking/projection engine calibrates it.
A Sleeper-league-ID import pulls owners/rosters into
the Leagues tab's edit form for review (never auto-saves). See `SPECS.md` → "League
profiles" for the full writeup.


## Newly confirmed league-domain rules (2026-08-27)

Use the following definitions globally in league-aware keeper/rankings work unless a specific league overrides them: **redraft** = no cross-season player-retention element; **dynasty** = retaining a player has no explicit keeper price beyond the roster slot; **keeper** = retaining a player consumes an explicit resource such as a draft round/pick or auction dollars. Keeper leagues may still allow effectively unlimited keepers; the economic retention cost is the key distinction from dynasty.

**IR slots modify draft/keeper ranking value, not the underlying player projection.** Zero IR should produce the strongest injury-risk downgrade; one IR still penalizes injury but less; two or more IR slots should make the engine more willing to buy injured-player discounts / accept injury-prone profiles.

**Fantastic Keeper Auction:** Yahoo 835427; 14 teams; 16 draftable roster spots + 2 preseason-noncounting IR; full PPR / 6-point pass TD; $200 auction budget; effectively unlimited keepers subject to roster/budget; reserve $1 for every open draftable slot; keeper salary = prior auction price + $1 every year; kept salary becomes next year's prior price; drafted-player cost provenance survives trades/drops/reacquisition; undrafted players use $1 prior cost → $2 first keeper. Deadline **2026-08-30 12:00am PDT**; live draft **2026-09-07 7:00pm PDT**. The 2026 authoritative roster/cost source is the Google Sheet `Fantastic Football Auction Keeper League Tracker 2026`; costs were already reconstructed manually from 2025 Yahoo roster + auction-result text.

Fantastic's 2026 keeper declaration is final and embedded as versioned app data (`fantastic-2026-final-2026-08-31`): 106 keepers / $1,454, leaving 118 spots / $1,346. Use stable manager keys for roster joins, `teamNames` for Yahoo display names, and `ownerSlot` for final nomination order. Hovo is nomination 11 with 8 keepers costing $111 and $89 remaining. See `docs/FANTASTIC_2026.md`; do not replace final keepers with a pre-deadline saved setup/mock.

**Fantastic 2027 auction-model follow-up (documented, NOT yet implemented; review by 2027-07-15):** `docs/FANTASTIC_2026.md` contains the full 2026 post-draft tendencies, manager budget-use table, price-phase analysis, Achane $49 case study, data-quality notes and a 2027 checklist. `docs/fantastic-2026-auction-results.tsv` stores the 118 live auction purchases; the other 106 rostered players were keepers, already preserved in `FANTASTIC_FINAL_TEAMS`. For 2027: (1) normalize aliases and stable player/team IDs; (2) model live market shifts by position, ADP/ECR tier, scarcity and phase while accounting for managers' remaining budgets and observed utilization; (3) measure youth/rookie/keeper-option premiums; (4) re-test the prior balanced-build assumption against elevated middle-tier WR bidding. Preserve four distinct concepts: intrinsic player value, external Yahoo / projected **Market $**, user **My $ / Target $**, and dynamically budget-constrained **roster-fit max**. This is research/feature backlog, NOT a claim that live calibration exists. Do not use 2026 prices as automatic 2027 targets without refreshing keeper declarations and current projections.

**AEOK Auction League:** Yahoo 868349; 12 teams; 18 draftable roster spots + 2 IR; full-PPR Superflex; Live Salary Cap Draft **2026-09-08 9:00pm PDT**, keeper deadline **2026-09-08 12:00am PDT**, $200, 30s nomination / 20s bid. Same keeper economics as Fantastic except an undrafted QB uses a $5 prior price → **$6** first keeper; non-QBs use $1 → $2. The authoritative 2026 cost source is `AEOK Auction League Tracker 2026`; consume manager-tab calculated costs rather than the hidden raw `Rosters` tab because the manager tabs apply the special QB rule.

Current auction workflow: model projected rival keepers before deadlines, manually adjust each team's scenario, then replace projections with actual declared keepers after deadlines and run repeated auction mocks before each draft. Do not finalize the user's keepers from the provisional market-dollar model alone; mocks + the league-aware ranking/projection work are inputs to the final decision.

### Auction pricing architecture (2026-08-27)
For auction leagues, never collapse opponent behavior and Hovo valuation into one dollar column. One exception the user chose on 2026-12-31: Fantastic's Market $ is half Target $ (`marketTargetBlend`); the two columns stay separate. **Market $** is the draft-against layer: prefer Yahoo league-specific default/Pre-Draft Value and Yahoo Average Salary when available, optionally supplemented by Draft Sharks Auction Market Value. **Target $** is Hovo's bid/value layer: blend independent expert/custom sources (FantasyPros, Draft Sharks DS Auction Value, RotoWire, future custom model) and league-aware adjustments. Player CSV supports optional `yahoo_default`, `yahoo_avg_salary`, `fp_value`, `ds_market`, `ds_value`, `rotowire_value`, `custom_value`. Missing source data falls back to the provisional scarcity curve; sourced values are dynamically re-scaled to remaining league money/open slots after keepers.

The embedded 2026 auction inputs use authenticated Yahoo **League Value** plus Yahoo **Average Salary** for Market $, separately captured inside each league. Target $ uses FantasyPros Salary Cap Calculator results configured to the actual budget, team count, roster size, and flex/superflex slots for each league. The available FantasyPros account does not unlock Custom Scoring, so FantasyPros uses its default full-PPR scoring (including 4-point passing TDs); Draft Lab's league-specific roster economics and remaining-budget rescaling still apply. Do not label that component as exact custom-scoring output. RotoWire is omitted when authenticated data is unavailable.

## Keeper leagues
Before touching keeper costs, or player value in trades or waivers for a keeper
league, read `docs/KEEPERS.md`: rules per league, where the code is, what is not
yet checked on real data, next steps. Unbuilt trade-analysis ideas
(from the closed PR #93) are in `docs/TRADE_ANALYSIS_IDEAS.md`.

## Roadmap
Check `FEEDBACK.md` for unaddressed 🆕 items first — that's the live backlog, more
current than this list.

**Current priority (2026-10-01): NBA — see `docs/NBA_PLAN.md` first.** NHL drafting
is winding down (one possible Yahoo Roto Public Prize league still filling). The NBA
requirements, what transfers from the NHL build, what genuinely needs work, the data
sources to establish and a simple-first build order are all in `docs/NBA_PLAN.md`.
The single biggest blocker named there: **`isCategoryLeague()` is hardcoded to
`SPORT.id==='nhl'`**, and 9-cat NBA is category-native. Note also that
`leagueType:'bestball'` already exists but behaves as redraft, so Fantrax Best Ball
needs semantics rather than a new type. **Build step 1 is done (2026-10-01):** the
`nba` sport pack, composite G/F/Util roster slots (`slotGroups`, shared with
hockey's Fantrax F), a 335-player 2026-27 pool (547 since 2026-10-13) and the `yahoo-nba-public-points`
reference league with an NBA points My Rank — see `SPECS.md` → "Basketball (NBA)"
and the status section at the top of `docs/NBA_PLAN.md` for what is next. The user's direction on projection sources (Hashtag over
FantasyPros; Yahoo/Fantrax as the opponent view), the schedule grid, positions
(**don't repeat the hockey F/C treatment**) and category valuation is in
`docs/NBA_PLAN.md` → "User direction (2026-10-01)". Later the same day: basketball My Rank became
pure value order (no ADP guardrail, no positional bonus), projections became a
Hashtag 50 / FantasyPros 25 / ESPN 25 raw-stat blend (CBS Sports took FantasyPros' 25% on 2026-10-13; Hashtag's show-All is Premium-only since, so its lines are the 2026-10-01 pull) with a live
`/api/nba/preseason-projections` refresh, each platform got its own eligibility and
ADP, the category engine was ungated for basketball (volume-weighted FG%/FT%), and
templates exist for Yahoo H2H Points/Cat/Roto, Fantrax Best Ball and Sleeper
Lock-In. `npm test` now runs ten suites (adds `tests/nba-projections.test.mjs`). On 2026-10-02: turnovers weigh 25%, H2H category
value floors each category at −2 (Hashtag's H2H), a basketball live recommender
offers BEST VALUE / BALANCE / BUILD paths, hockey's guardrail is gone too, and the
user's real Fantrax league **TRAX10 Best Ball (5)** (`trax10-best-ball-5`) is in with
Fantrax primary-position eligibility. Next per the user: Best Ball draft strategy.

**Multi-sport history: NHL shipped, NBA next, then MLB.**
Plan and reasoning live in `docs/MULTISPORT_PLAN.md`; built behaviour is in
`SPECS.md` → "Sports" and "Add Radar". **NHL v1 is built and deployed**: a `sport`
field on league profiles, per-sport "sport packs" replacing the hardcoded football
positions, a header sport switcher scoping the league dropdown, multi-position
eligibility, a Yahoo-default NHL league profile, a 400-player pool projected from
the NHL's public stats API and scored through Yahoo's point values, and the **Add
Radar** daily pickup shortlist backed by `GET /api/nhl/schedule`.

The NHL pool merges three sources kept as separate columns: `adp` is **real Yahoo
ADP** (FantasyPros' ADP table breaks it out per host site), `ecr` is FantasyPros
expert consensus, `proj` is ours from the NHL public stats API scored through the
league's point values. Rivals draft against `adp`, so mocks run against the real
market. Refresh method: FantasyPros' NHL rankings page embeds `ecrData` as JSON in
the HTML (same trick as the NFL page) and its ADP page is a plain HTML table with a
Yahoo column; the NHL stats API needs no key but **must be fetched with curl, not
python urllib — the agent proxy 403s the latter**.

A **Fantrax import** (`GET /api/import/fantrax/:leagueId`) is the recommended
integration path over Yahoo: league-ID keyed, no OAuth, no approval queue. Note
Fantrax returns HTTP 200 with an `error` body on a bad id.

**A Fantrax NHL league rosters F/D/G rather than C/LW/RW** (the user's confirmed
2026-27 league does). Positions resolve per league through `rosterPositionOrder()`
(a profile's `rosterPositions` beats the sport pack), and `rosterEligiblePositions()`
projects a player's eligibility onto those slots rather than rewriting the pool — so
a C/LW shows and counts as F there, and switching leagues restores C/LW. `posCell()`
renders that projection, so the board shows what the league can actually honour. The
Fantrax importer derives `rosterPositions` from
`rosterInfo.positionConstraints`, staying null when no constraints are reported.

**Pool data integrity — three defects found and fixed 2026-09-28, worth not
reintroducing.** The NHL stats feed lists a traded player once per team, and the
original build never deduped by id, so Tarasenko and Martinook each appeared as two
rows and could be drafted twice in one mock. Separately, the ADP/ECR merge is keyed
on **name**, and two different Elias Petterssons play for Vancouver — the defenceman
inherited the forward's market rank and his C eligibility, producing an impossible
`D/C`. On any future pool refresh: **dedupe by `nhl_id`, and require position
compatibility before accepting a name match.** `tests/boot-smoke.mjs` now asserts no
duplicate id, no D-plus-forward eligibility, and no multi-eligible goalie. `findPlayer(name, pos)` now takes an optional position to tell same-name
players apart, and also accepts the qualifier inside the name
(`Elias Pettersson (D)`); a bare ambiguous name resolves to the better-ranked
player deterministically.

**Fantrax public feeds, verified 2026-09-27** (no auth, no league ID needed):
`getPlayerIds?sport=NHL` returns 9045 players as `{fantraxId,name,team,position}`
and `getAdp?sport=NHL` returns 926 rows of real Fantrax ADP. Both carry **exactly one
position per player — zero multi-position entries**, so neither can supply Fantrax
*eligibility*; populating `fantrax_pos` from them would wrongly narrow players who
are genuinely multi-eligible there. Per-league eligibility would have to come from
`getLeagueInfo`'s `playerInfo` for a real league ID. Fantrax ADP is, however, the
right market anchor for a Fantrax league (we only have Yahoo ADP today).

**My Rank (hockey)** is the roster-construction layer — see `SPECS.md` → "My Rank
(hockey)". It first computes a raw league-specific rank from projected value and
replacement; **My Rank is that order, with no ADP guardrail** (removed 2026-10-02 at
the user's direction, for hockey and basketball alike: My Rank is the order of total
value and the model does no math on it). The underlying model applies proportional positional adjustments: centre-only marked down
(streamable, only two start), dual/triple forward eligibility marked up, the elite
tier exempt from both, a premium bump for volume-starter goalies and a markdown past
the league's startable goalie count, a small bump for elite D. Weights are named
constants in `NHL_MY_RANK`. `ecr` is deliberately NOT an input: FantasyPros' NHL
consensus is two experts scoring ROTO, a different game from a points league.

Known gaps, deliberate: `proj` is prior-season rates with no aging curve, role
change, or line/PP context, so it overrates declining veterans and underrates
prospects and role-changers — a large `adp` vs `proj` gap on an older player is a
flag on our projection, not a bargain. It also has **no mean reversion**: a star
coming off a bad year (Hellebuyck 2025-26: .895, 0 shutouts) projects on that year
alone, while the market correctly bets on a bounce-back.

**NHL format profiles (2026-09-27):** the three target mocks are Yahoo Public
Prize daily H2H Points, Fantrax Classic weekly H2H Points, and Yahoo Public Prize
Rotisserie; the H2H Categories fallback remains available. Fantrax uses 5F/3D/2G,
Fantrax scoring, public Fantrax ADP, weekly game-count context and low streaming
priors. Categories keep per-stat z-scores, category breadth/floor, positional
replacement, roster-balance fit and goalie-category construction; they do not show
or optimize Yahoo fantasy points. Exact assumptions and live-league TODOs are in
`docs/NHL_FORMAT_PROFILES.md`.

**Category leagues (2026-09-28):** the joined Yahoo Prize H2H-Cat **3175** has its
own profile (`yahoo-prize-cat-3175`). Category leagues show one colour-scaled
projected column per category on Best Available, a "My projected categories" team
table under the board (white = league median), punt checkboxes instead of the
streaming sliders, and a category My Rank (draftable-pool z-scores, volume-weighted
goalie rates, positional VORP; no ADP caps since 2026-10-02). Tunables live in
`NHL_CAT_MODEL` and `NHL_CAT_BUCKETS`; details in `SPECS.md`. Roto reuses all of it
with BLK; NBA should reuse the same shape.

Testing, before any push: `node tests/boot-smoke.mjs` (boots the whole page in
jsdom, 195 assertions across all three sports; needs `npm install` for jsdom),
`node tests/fantrax-import.test.mjs` (drives the real worker route with stubbed
Fantrax responses), plus the existing `faab-engine`, `source-sync` and
`validate-fantastic-data` tests.

Careful with `tests/validate-fantastic-data.mjs`: it slices
`FANTASTIC_2026_STRATEGY` out of `index.html` by scanning forward to the
`// ---------- LEAGUE PROFILES` banner, so **nothing may be inserted between those
two markers** or it breaks.

1. ~~Get `wrangler deploy` working and verify KV~~ — done.
2. ~~Multi-league support~~ — done (see above); auction keeper profiles and the
   salary-cap mock Draft Room MVP are now built. Advanced auction valuation/nomination
   strategy remains tied to the custom ranking/projection roadmap.
3. ~~A **standard redraft** profile for quick drafts (no keepers)~~ — done via
   `leagueType==='redraft'` (see SPECS.md → "League profiles").
4. ~~**Commissioner mode**~~ — v1 done 2026-08-25: a **Commish** tab, its own
   `commish:<league>` KV entity, `GET/PUT /api/commish` (+ history/restore).
   No restore-panel UI yet; revisit fields/polish if asked.
5. **League-aware custom rankings/projections engine** — in active design as
   of 2026-08-25, planned over several sessions/days (user wants to discuss
   via phone/Remote Control, not a solo build). This is what actually
   differentiates `guillotine`/`bestball` from plain `redraft` (they exist as
   selectable `leagueType`s already but behave identically to redraft until
   this lands). See `FEEDBACK.md` for the live state of that design thread.
6. **Live draft capability** (real-time sync with an in-progress draft on
   Yahoo/Sleeper/MFL) — was explicitly deprioritized earlier, now scheduled
   for the next 2-3 days per the user (2026-08-25).
7. **Multiple people / separate save files** — real per-user accounts, each
   with their own save data (today it's one shared setup per league; guest
   mode is read-only and doesn't address this). Explicitly low priority;
   user wants it after commissioner mode, alongside the two items above.
8. **In-season tools** — FAAB v1 is now built on a normalized league snapshot:
   Yahoo is the authoritative ownership/waiver source, FantasyPros MyPlaybook
   is the roster/projection/injury/schedule fallback, and the last good/manual
   pool is retained when a partial source is empty. Configured sources refresh
   every four hours; Tuesday reports, calendar reminders, and optional email
   remain in place. `/api/league-data` is the shared read model for the next
   start/sit, waiver, trade, and roster-management modules. Next: complete
   FantasyPros availability ingestion and competitor remaining-budget modeling,
   then start/sit and trade analysis. Native iPhone push is a later evolution.

## Conventions
- Keep `public/index.html` self-contained (data embedded) — no external JS/CSS
  dependencies, no build step.
- `worker.js` is authoritative for all server-side logic; don't resurrect
  `functions/`.
- When ADP/projection data changes, update `players-2026.csv` AND re-embed it into
  the `PLAYERS_CSV_AEO` template literal in `public/index.html` (or, going forward,
  PUT it directly to the `aeo-keepers` league profile via `/api/leagues/aeo-keepers`
  — the Data tab's "Save players CSV to this league" button does this from the UI).
- Test after edits: `node --check worker.js`; for `public/index.html`'s inline
  scripts, extract with a regex and run through `node --check`, or boot the whole
  page in `jsdom` (`runScripts: 'dangerously'`) with `fetch`/`localStorage` stubbed,
  to catch reference/runtime errors before they hit production. `npx wrangler
  deploy --dry-run` validates `wrangler.toml` + bindings without needing auth or
  pushing anything live. Verify `/api/*` after deploy (`GET /api/setup` returns
  `{}` or the real saved data, not a 404).
- Don't add features/abstractions beyond what's asked — this is a personal
  fantasy-football tool, not a product.
