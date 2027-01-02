# AEO Draft Lab — feature specs

The current, authoritative description of what the app does. This is the
target of the feedback workflow: items resolved from `FEEDBACK.md` get their
resulting behavior folded in here, so the spec always matches what's
actually built (not what was originally planned).

**Pending import**: a prior Claude Cowork session specced out additional
features not yet reflected here — the user will bring those notes over from
another device and they need to be merged in. Until then, treat this doc as
incomplete, not final.

## Management areas and navigation (2026-11-07)

Navigation has four top-level areas with contextual pages underneath: **In-season** (Waiver Lab, Trade Lab, Roto standings, H2H matchups, applicable Add Radar); **Draft** (Draft Room, Teams & Keepers, Draft Trades, Mocks, Strategy Lab); **Commissioner** (Leagues, Members & dues, Data); **Tools** (Overview, Player lookup across NFL/NBA/NHL, and the existing NFL Player Ranker). Trade Lab and H2H calculations are marked planned. Draft Trades remains the keeper/draft roster/pick editing tool; it is distinct from in-season trade analysis. Tools Overview provides explicit access to the NFL ranker while its additional-sport/community evolution remains future work.

Roto projected standings now occupies its own In-season page, outside Draft Room, with the existing saved roster/GP/coverage state and an expandable category-priority control. Fresh signed-in visits start in In-season (Roto for roto leagues, Waiver Lab otherwise); guests keep Draft Room only. The browser remembers the selected area and per-league pages, retains the current area across league changes and chooses an applicable fallback there. League/page links and back/forward navigation are supported. Existing admin-only pages and removal of private guest DOM are preserved. Navigation changes never rewrite fantasy or projection state. See `docs/NAVIGATION.md`.

## Sports

### Private Hashtag+ ROS / BLEND / STREAM sync (2026-12-26)

Personal-only storage for daily Hashtag+ projections (`ros`, `blend7`, `blend14`, `blend30`, `stream7`, `stream14`, `stream30`) via shared parser/sanitizer `hashtag-parser.js`, Worker routes `GET`/`PUT`/`DELETE /api/nba/ros-projections`, and local Mac mini CLI `scripts/sync-hashtag-plus.mjs`. Every route requires either an active Google admin session or the dedicated `HASHTAG_SYNC_TOKEN` header (`x-sync-token`), responds with `Cache-Control: no-store` and no wildcard CORS, strips all non-stat fields before writing to KV (`nba:ros:hashtag-plus:<mode>`), and never stores Hashtag login cookies on Cloudflare Workers or in git. Clear all snapshots with `DELETE /api/nba/ros-projections?mode=all` before opening Draft Lab to other users or selling it. See `docs/HASHTAG_PLUS_SYNC.md`.

### Player-stat lookup (2026-12-26)

Available under **Tools → Player lookup** for NFL, NBA, and NHL via the pure module `public/player-lookup.js` (`PlayerLookup`) and controller `public/player-lookup-ui.js`. Defaults to **Season avg (per game)** with a **Season total** toggle, accent-insensitive search by name/team/position, multi-platform position filter and eligibility tooltips (Yahoo/Fantrax/Sleeper), ADP comparison tooltips, availability filtering (respecting a loaded Yahoo snapshot when present), clickable column sorting (with lower-is-better defaults for `TO`, `GA`, `ADP`, `ECR`, `Rank`), and side-by-side comparison of up to 4 pinned players highlighting best values per row. Where NFL's embedded pool omits a `gp` column, `Proj/g` is explicitly labeled `≈ /17g pace` (`avgBasis: 'pace_17'`) rather than inventing a player-level games projection. See `docs/PLAYER_LOOKUP.md`.

### Roto projected standings (2026-10-31)

Every existing NBA/NHL rotisserie page now has a full-season capacity forecast with category standings points, counted GP, rostered bench replacement GP and unfilled position capacity. Position-legal matching selects the primary lineup; bench players share one GP budget across eligible positions and fill only the configured fraction of uncovered capacity (daily default 75%, weekly 50%). No free agents are invented. Percentages/ratios pool their proper exposure, ties split roto points, and lower-is-better categories reverse direction. All actual scoring categories count equally regardless of personal punts or TO draft weights. Empty groups remain unknown. Clicking a category header (or "Roto points") re-sorts every row by it, best first, so finding where a team ranks in any one category is just a click, not a scan.

Use draft/mock rosters or load a separate, timestamped current Yahoo roster snapshot through the existing connection. This never replaces draft purchases or keepers. Missing projections and incomplete rosters are labeled. Expand player games to inspect each team's allocated starts, adjust projected GP while retaining per-game rates, or compare a bounded legal block of starts between two rostered players and see category/roto-point changes. Source/snapshot, coverage and GP assumptions persist privately per league and in configs/mocks. The former uncapped roster totals remain a collapsed reference for roto leagues.

This full-season aggregate model is what weekly-lineup leagues (Fantrax) use
permanently — a weekly lock has no daily congestion to simulate — and what
daily leagues (Yahoo) fall back to until every rostered player's own team
schedule has resolved. Once schedules resolve, Lineup Budget's day-by-day
calendar simulation replaces the aggregate Bench Coverage % estimate for
daily leagues, with specific dated injury-return scenarios layered on top;
see "Lineup Budget" below for the full planning tool this table now sits
inside. Unrostered replacement archetypes are designed but deferred. The
category-driven core also supports future sports once their
projection/league adapters exist; no new MLB product is claimed. See
`docs/ROTO_FORECAST.md` for the original math and `FEEDBACK.md`'s
2026-12-11 through 2026-12-25 entries for the planning-tool's design
history.

A **Current/Projection toggle** on the Distance-from-competition chart
(`rotoDistCurrentData()`/`syncRotoCurrentData()` in `roto-ui.js`) can show
actual season-to-date standings instead of the projection, synced live from
Yahoo (`GET /api/yahoo/roto-current`, cached and re-exposed read-only via
`GET /api/roto-current`). Yahoo's roto "Total Points" is the same
rank-points-per-category sum `RotoForecast.standings()` already computes —
confirmed from a real screenshot of a live Yahoo standings page — so
"Current" mode needed no new ranking logic, just real per-team category
totals fed through the already-tested `standings()` function. It falls back
to Projection and says so plainly whenever live data isn't available,
never silently relabeling a projected number as actual.

**Every team's own season-long slot capacity is visible right in the main
standings table**, not just the one team selected in Lineup Budget's player
panel — each row's Unfilled cell also shows that team's own total capacity
("of 820.0 GP cap"), with header tooltips explaining what Counted
GP/Bench GP/Unfilled mean. `Unfilled` can never go negative for any team,
rivals included — the allocator's own capacity constraint guarantees this
identically for every team, the same `RotoForecast.projectTeam()` call run
once per team — but before this, a rival's row showed a bare number with
no reference to what capacity it was a gap from, so there was no way to
confirm the guarantee held for a rival's own roster without switching
Lineup Budget's single-team selector over to them.

### Lineup Budget (2026-12-25)

The Roto standings page's "Player games and lineup scenarios" panel is a
full planning tool, not just a GP override. For each rostered player it
shows **Remaining** (a hard cap auto-computed from that player's own
team's real remaining schedule, through the fantasy league's own end date
— not the NBA/NHL season's; a league profile's own `seasonEndDate`,
editable in the Leagues tab, matters because some fantasy leagues end
their regular season before the real one does), **Planned starts** (an
editable number of those games to actually start him, separate from
Remaining and clamped down automatically as real games get played — the
originally stored intent is reinterpreted at read time, never overwritten,
so it isn't lost if the cap changes again), **Counted GP** (what the
lineup can actually use, including bench-fill), and **Bench fill GP** (the
portion of Counted GP that came from backfill rather than a primary
starting spot — still fully counted, never a discount). A "Max" button
sets Planned starts to the full Remaining count but only fires on click,
so it never silently overwrites a value already typed.

**Two engines, chosen automatically, no mode for the user to pick.** The
season-aggregate model described above is the fallback. Once every
rostered player's team schedule has actually resolved (daily leagues only
— Yahoo NBA/NHL roto), `RotoForecast.projectTeamByCalendar()` replaces it:
the same priority-driven allocator runs once per real remaining calendar
day against that day's real slot capacity, so "who's benched today" is an
emergent property of real daily contention rather than a probabilistic
guess, and a day with more scheduled players than slots simply caps at the
slot count — exactly like it would for real, with no separate knob needed
for high-volume-day crowding. Weekly-lineup leagues (Fantrax) keep their
own correct model regardless, since there's no daily contention for a
calendar sim to resolve there.

**Category-specific row color** (`public/category-fit.js`,
`CategoryFit.fitScores()`) replaced the original season-aggregate
honored-games color (green/amber/red by whether a player's plan was
actually honored by roster crowding) with a color that answers "is this
player worth starting," scored against whichever categories this team's
own standings race can still actually move — `category_gaps`' (see
"League report" below) closest-opportunity and most-at-risk categories, an
explainer line above the table naming exactly which ones for whichever
team is being viewed, not just "mine." A category outside that contested
set is already decided (safely ahead or hopelessly behind) and plays no
part in the color, however good or bad a player is in it — the direct
implementation of "Player A might be a better overall player, but if I'm
racing for rebounds and FG% and don't need his assists, I'll start Player
B instead." Per-category rate is z-scored within the roster's own position
group (hockey skaters and goalies are never compared against each other);
a ratio category (FG%, FT%, SV%) uses volume-weighted deviation from the
roster's own current rate rather than the raw percentage alone, so a
high-volume plus-shooter is rewarded and a high-volume below-average
shooter is correctly penalized. The old honored-ratio signal is preserved
as a ⚠ flag on the Counted GP cell instead of the row color.

**Real-available-player waiver testing.** The existing "Bench instead /
Favor" swap tool can target a real, currently-unowned player (the top 25
by market value), not just someone already rostered — correctly scoped to
actual ownership (a real Yahoo snapshot's own rosters when one is loaded,
the local mock draft board otherwise). It simulates the real decision
(drop the benched player, add the available one for N games) by re-running
the same allocator on the augmented roster rather than inventing new math.
Hypothetical category-archetype presets (e.g. "a rebounds/blocks/FG%
specialist") remain a deferred future layer.

**Quantified injury estimate.** A player already carrying some status
badge gets a `(≈N missed by <date>)` indicator: `GET
/api/injuries?sport=nba|nhl` pulls ESPN's public injuries feed (cached 4
hours) and counts how many of that player's own remaining real scheduled
dates fall before ESPN's `details.returnDate`. This is ESPN's own
editorial estimate, not a medical one (a season-ending injury gets a far
placeholder, a day-to-day case a near-term one), and the tooltip says so
plainly, surfacing ESPN's own short comment for context.

**Shared NBA schedule service (`BALLDONTLIE`, 2026-12-27).** `/api/nba/schedule?teams=...` (Lineup Budget) and Waiver Lab (`waiver-schedules.js`) now share one server-only normalized schedule cache built on `nba-schedule-source.js` and `BALLDONTLIE` (replacing the unofficial ESPN schedule endpoint and the NBA CDN feed). A resumable refresh (`advanceNbaSeasonRefresh`, run inside the 4-hour cron and exposed to admins via `POST /api/nba/schedule/refresh`) paginates `regular` + `ist` games respecting the 5 req/min free-tier spacing, excludes postseason/postponed/canceled/abandoned/Cup-championship games, validates matchup uniqueness, and publishes atomically to KV (`nba:schedule:v2:season:<season>`) without a short TTL so last-known-good schedules survive outages and rate limits (`stale: true` + `warning` after 24h). `/api/nba/schedule` normalizes team-code aliases via `nbaTeamCode()`. Waiver Lab reads from the canonical snapshot when available, or fetches just the requested 3–21 day window from `BALLDONTLIE` (`waiver:schedule:nba:<start>:<end>`, 6h fresh + last-known-good fallback), mapping Yahoo/NBA codes (`NOR`→`NOP`, `PHO`→`PHX`, `UTH`→`UTA`).

**NHL gets the same schedule-driven games cap as NBA**
(`/api/nhl/team-schedule`, full-season per-team dates from the NHL public
stats API's `club-schedule-season`), kept in a separate cache from NBA's
own schedule store — team codes collide across sports (BOS is both the
Celtics and the Bruins), so a league switch must never let one sport's
cached dates answer for the other's team of the same code.

### Roto progression & weekly note (2026-12-26)

In **In-season → Roto standings**, the collapsible **Roto progression & weekly note** panel turns the current `RotoForecast` model, `CategoryGaps`, and `CategoryFit` into a deterministic, copyable weekly brief via the pure module `public/roto-progression.js` (`RotoProgression`, no AI model, no ambient browser state):

- **Normalized on Me** (`normalizeToTeam`): shows each category alongside the league average, a signed `vs Avg` column (flipped for lower-is-better categories like TO/GAA so positive always means better than average), gap to pass the next team ahead, and cushion over the team behind.
- **Cap pacing & streaming phase** (`pacingSummary`): reports used/total slot capacity, unfilled ("filler") games open, tight slots (≥95% used), open slots (>2 unfilled), and a deterministic pace phase (`over-cap`, `patient`, `ramp` for Jan–Mar, `push` within 35 days of `seasonEndDate`, `weekly`, or `balanced`).
- **Sure starts & injured list** (`playerBuckets`): groups rostered players by `CategoryFit` tier with remaining scheduled games and planned/counted GP, and lists injured players with optional return-date/missed-game estimates when available.
- **Filler target per-game profile** (`fillerTargetLine`): derived strictly from the team's own roster baselines (no hardcoded stat numbers) — contested counting categories target the roster's 75th percentile (25th for lower-is-better), uncontested categories hold the roster average, and ratio categories target the roster's pooled rate so filler starts do not dilute percentages.
- **Copy weekly note**: plain-text summary ready to paste or hand off to a future scheduled report. Live per-position Yahoo games-used counters and reconciliation against prior-season spreadsheet formulas remain open. See `docs/ROTO_PROGRESSION.md`.

### Game of Zones keeper auction (2026-10-27)

NBA category draft pages offer per-category priority dropdowns: 0, 0.25, 0.5, 0.75, 1, 1.5 and 2. Defaults are 1 except TO at 0.25; zero is a hard punt. Draft-specific overrides are saved in setup and config/mock snapshots, reset on league switches, and immediately update personal category values, ranks, tiers and bids. Opponent market weights retain default category priorities. These preferences never alter the league's scoring or projected raw category totals. All nine signed contributions follow the same z-score weighting; FT receives no additional special markdown.

Category analysis is visible in auctions as well as snake drafts. Game of Zones shows the existing color-coded own-team averages/totals plus six-team projected totals, ranks and roster counts. Percentages pool makes/attempts; turnovers reverse the good/bad direction. Auction player rows expose all nine colored category columns instead of a special FT warning. Current-roster totals are labeled as incomplete while rosters are filling.

An admin can load official Yahoo auction results from the connected league directly in the auction room. The read-only route resolves team/player names and actual Yahoo salaries without altering mock purchases. Unknown costs remain unknown. API and OAuth paths run through the Worker before SPA navigation fallback, so sign-in links and callbacks reach the existing handlers.

Game of Zones loads all six final keeper lists: 61 players / $759, leaving a pre-auction baseline of $441 for 47 spots. On October 31 the user confirmed the actual Yahoo roster is final: six teams, $200, **18 draftable spots (3 G / 3 F / 1 C / 3 Util = 10 starters plus eight bench)** and two IL, with the 82-game cap. The proposed extra C and bench were never added before the auction and are superseded. All nine actual roto standings categories count equally; TO at quarter weight is a personal valuation preference. The existing imported league is upgraded in place, preserving its ID, Yahoo connection, draft date and any valid six-team nomination order; no duplicate profile is added. `game-of-zones-2026` is the fallback when no matching current league exists.

Murphy is finalized at $15; Ball Don't Lie's pre-auction baseline is $99 / 10 spots. Barnes is released; Sunny releases Powell, Davis and Zion; Mamba's 13 keepers cost $143. Versioned declarations override old keeper guesses once, with the previous setup backed up; subsequent sales and saved mocks persist. The independent roster-settings revision corrects finalized cloud profiles once without resetting purchases, keeper declarations, custom projections or category priorities. Historical mocks remain as saved. The entire available NBA pool appears with personal target, projected winning bid, stretch, category value, tier-drop labels and colored categories. Category-derived prices conserve the actual remaining cash across remaining roster slots; the opponent market is a separate ADP/category blend. Cade ranks above Giannis with the full FT penalty retained. NBA auctions use basketball eligibility and composite-position roster needs. No complex recommender or automatic scarcity bid escalator was added. See `docs/GAME_OF_ZONES_2026.md`.

Planned in-season roto management is specified in `docs/NBA_PLAN.md`: actual games used and remaining by Yahoo cap group, legal schedule-based replacement starts, injury return scenarios, pooled category projections and marginal standings gains. Game of Zones prioritizes REB/BLK/FG% waiver improvements while preserving existing strengths. Injury-triggered recalculation, cap-pacing alerts and future mobile notifications are requirements, not currently operating features.

The October 28 Game of Zones model review uses 403 fresh ESPN observations, verified injury windows and conservative role scenarios on the existing projection prior. Tiny performance samples are strongly shrunk; sustained minutes/attempt opportunities can move faster. Competitiveness 4/5 prioritizes current production, permits small keeper options for ascending players, and limits pure future stashes to 1% of budget. Roto fills short absences while reducing replacement credit for huge missed-season chunks. Tiers use only category contributions, shown in a narrow tier-only column with horizontal separators. Market perception affects estimated winning bids separately. Valuation-only migration preserves keeper declarations and recorded sales. See `docs/NBA_ROTO_REVIEW_2026-10-28.md`.

The app serves more than one sport from one deployment. A league profile names its
sport (`sport:'nfl'|'nhl'|'nba'`, defaulting to `'nfl'` so every pre-existing football
profile keeps working untouched), and a **sport pack** in `SPORTS` supplies
everything that used to be hardcoded football: the position list and colours, the
tendency positions, the flex default, position aliases, the roster depth-cap rule,
the late-round quirk (football's "nobody drafts a kicker in round 3"), auction
position multipliers, and whether the sport has daily lineups.

A segmented control in the header switches sport and **scopes the league dropdown to
that sport** — a flat list of every league across several sports is unusable. The
last-used league is remembered per sport, so switching back returns you where you
were, not to the first league alphabetically.

Nothing in `/api/*` changed to support this: every route was already `?league=`-scoped
and every KV entity already per-league, so a new sport is just more league profiles.

**The NHL pool's three sources.** Hockey has no single feed that gives both a
market and a projection, so the pool merges three and keeps them as separate
columns rather than blending them into one number:

- `adp` — **real Yahoo average draft position**, taken from FantasyPros' ADP table
  (which breaks ADP out per host site). This is the backbone the rival model drafts
  against, so mocks play out against the market the league actually drafts in.
- `ecr` — FantasyPros expert consensus rank. Thin (2 experts, roto-flavoured), but
  it's an outside opinion sitting next to ours, which is the point of having it.
- `proj` — ours: the NHL's public stats API, prior-season per-game rates shrunk
  toward the positional mean by games played (so a short call-up can't out-rank a
  full season on rate alone), times projected games, scored through the league's own
  point values.

The gap between `adp` and `proj` is the useful signal — it's where our numbers
disagree with the market. The standing caveat is that `proj` carries no aging curve
or role change, so it overrates declining veterans; treat a big gap on a 34-year-old
as a flag on our projection, not a bargain. Players FantasyPros doesn't rank sort in
behind those it does, ordered by our projection, so the deep pool the Add Radar needs
doesn't interleave with real draft picks.

**My Rank (hockey)** is the order of the model's value from the active league
settings, nothing more. The temporary ADP guardrail (moves capped at ±5/10/15 picks
in points leagues, ±6/15/25 in categories) was **removed on 2026-10-02** at the
user's direction: My Rank is the order of a player's total value, and the model does
no math on it. The usual caveat stands: the component projection is still mostly a
one-season baseline, so a big gap from ADP on an older player is a question for the
projection, not automatically a bargain.

For **points leagues**, projected component stats are rescored through the active
league's scoring settings. The model then estimates replacement at each position
from team count, starter demand, bench depth, and the player's active-platform
eligibility. Core value is VORP at the best eligible position, with a modest
projection-confidence discount and a small option-value bonus for extra positions.
`myRankWhy` exposes league projection, replacement level, VORP, eligibility,
confidence, and any dated health-watch adjustment.

For **H2H Categories and Rotisserie**, the same architecture uses standardized
category value before positional replacement. The Yahoo **Public Prize** references
are 12-team: H2H uses skater G/A/+/-/PPP/SOG/HIT and goalie W/GAA/SV%/SHO; Roto
changes HIT to BLK and records the 82-game position cap. Yahoo Public Free is a
separate product and may use a different league size, so imported leagues trust
Yahoo's reported team count rather than inheriting the Prize size. The joined
**Yahoo Prize H2H-Cat 3175** (`yahoo-prize-cat-3175`) carries that league's exact
settings and starts with no draft slot; the user sets it with "My slot".

- **Category value.** Each category is a z-score against the *draftable
  population* of its group (skaters, or roughly 2.75 goalies per team), sized first
  by market ADP and then re-sized by model value. Goalie SV% and GAA are
  volume-weighted (saves above average, goals prevented), so a backup's small-sample
  rate cannot beat a workhorse. Goalie z-scores carry a damped team-share weight
  (`NHL_CAT_MODEL.goalieScale`, 1.15). My Rank is value over replacement at the
  best eligible position plus a small multi-position bonus; My Rank is the order of
  that value (no ADP guardrail since 2026-10-02).
- **Punts.** In category leagues the streaming sliders are replaced by one checkbox
  per category. A punted category is removed from category value, My Rank, the
  recommendation fit and the colour scales. Punting every goalie category drops
  goalies to "roster two bodies late". Punts are saved in the league's setup.
- **Draft list.** Best Available adds one projected whole-season column per
  category after Player (counting stats one decimal, GAA two, SV% three), sortable
  best-first. Cells use the spreadsheet red-white-green scale by percentile within
  the draftable population: 80% and up dark green, 55-80% light green, 20-55%
  white, 8-20% light red, below 8% dark red. On the current pool that gives rounds
  1-3 about 3.9 green / 1.2 white / 0.6 red cells per player, rounds 7-12 an even
  mix and rounds 13-16 about one green. The positional-rank column is hidden in
  these leagues.
- **My projected categories.** A table under the draft board shows my team's
  average-per-player and team-total projections for every category. White is the
  league median across all twelve rosters; the scale runs to green at the best team
  and red at the worst. Team GAA is games-weighted and team SV% pools saves over
  shots faced. Hover a cell for the median, range and my rank.
- **Recommendations.** The live list weights a candidate's category z-scores toward
  categories where my team total trails the league (in league standard deviations)
  and away from ones I already lead, with a small push toward whichever group
  (skater or goalie) is weaker overall. Streaming confidence plays no part, the
  points-tuned D urgency is halved because replacement already prices D scarcity,
  and each suggestion shows a coloured category strip.

The built-in **Fantrax Classic weekly points** mock is 12 teams, 5 F / 3 D / 2 G,
six reserves and no IR. It scores skaters G 4, A 3, +/- 1, PPP 1, SOG 0.5 and HIT
0.25; goalies W 5, GA -1, SV 0.25 and SHO 5. My Rank uses generic-F replacement
rather than Yahoo's C/LW/RW scarcity. Market timing comes from Fantrax's public NHL
ADP feed, with an explicit Yahoo-ADP fallback warning. The live shortlist adds a
bounded seven-day game-count modifier and low weekly-lineup streaming priors; the
daily Add Radar is hidden. Exact live-league rules and league-scoped eligibility
remain confirmation TODOs. See `docs/NHL_FORMAT_PROFILES.md`.

**Live pick recommendations are separate from the rank calculation.** The existing
NHL live shortlist starts from My Rank, then adds draft-state inputs: ADP/VONA timing
to the next turn, tier cliffs, open starter urgency, progressive position
saturation, health/IR context, upside catalysts, and user-adjustable streaming
confidence for C/LW/RW/D/G. Streaming confidence can reduce the urgency of filling
an open slot, but never changes My Rank. There are no hard round rules.

**Platform-specific position eligibility.** Players can carry independent Yahoo,
Fantrax, and fallback eligibility sets. `eligiblePositions()` uses the active
league platform first and falls back only when platform-specific data is absent.
Yahoo eligibility is fetched with league settings once OAuth works; Fantrax imports
retain league `eligiblePos` values. Display, filters, roster fitting, scarcity, and
recommendations all use the same eligibility. The old green `F` pip is removed
because the full position string is already shown.

**Yahoo references and imported leagues.** Yahoo's current Public Prize Hockey
settings require **12 managers**, so the H2H Points, H2H Categories, and Rotisserie
Prize reference profiles are all 12-team. The completed
`public-points-league-1` / **Yahoo Prize H2H-Pts 135526** is the first official
drafted NHL league and stores all 192 picks, the exact 12 team names/slots, and
Yahoo-observed multi-position eligibility supplied with the draft results. Public
Free remains distinct; the Yahoo importer accepts either 10 or 12 teams when Yahoo
reports those settings instead of forcing one size. `public-points-league-2` /
**Yahoo Prize H2H-Pts 141304** is the second official points league, inherits the
same tested reference settings, places the user in slot 4, and starts with a blank
192-pick board plus placeholder opponents until live team names/results arrive.
Custom/bangers formats are imported rather than guessed.

**Yahoo NFL import (2026-12-27).** **Add to Draft Lab** also builds a football
league from its own Yahoo settings. Two real redraft leagues imported fine
(2026-12-29); what is still unchecked for keeper leagues is in `docs/KEEPERS.md`.
- **Slots:** QB, RB, WR, TE, K; DEF → DST; W/R/T, W/R and W/T → FLEX (eligible
  positions follow the slot types); Q/W/R/T → SUPERFLEX; BN → bench; IR → IR.
  Other slots (IDP) are warned about and left out.
- **Format:** snake or auction (budget from the team record, else $200), and a
  label from the reception and pass-TD values.
- **Board:** current rosters (`GET /api/yahoo/league-rosters?key=`), with this
  season's drafted round or auction cost per player, else FA. A defence gets the
  pool's full name. Draft order comes from Yahoo's team positions, else from
  round one of the draft.
- **Keeper costs (2026-12-29),** only for a keeper league: one Draft Lab already
  knows (same Yahoo id, this season or last), or one whose draft Yahoo marks with
  keepers. Each league uses its own `keeperRules`. Dynasty and redraft leagues
  get none. A known keeper **basketball** league (Game of Zones) gets rosters and
  costs the same way.
  - **Next season's auction prices (2026-12-31):** the import of a known auction
    keeper league copies how that league prices (`auctionDecay`, `auctionShape`,
    `auctionMaxPriceShare`, `keeperHorizon`, `auctionCompetitiveness`, category
    weights, scoring rules, `marketTargetBlend`, and Game of Zones' category price model when the
    league is still roto). Last season's dollar columns, injury review and keeper
    lists are not copied, so NFL prices start from the fallback curve until new
    market and expert values are added. The built-in 2026 Game of Zones rosters
    and keepers are never applied to a later season's Yahoo league.
  - **Market $ blend (2026-12-31):** a league with `marketTargetBlend` shows
    Market $ as that share of Target $ plus the rest of the sourced market price,
    both after keeper inflation. Fantastic uses 0.5; other leagues use none.
  - **Early next-season price (2026-12-31):** Fantastic and AEOK show a price
    range for next season and a Keep, Close or Drop call beside the keeper cost,
    in the next-season table and in waiver and trade labels. Built by hand with
    `scripts/build-next-season-prices.mjs`; see `docs/FANTASTIC_2026.md`.
  - **Auction:** price + $1, unchanged by adds, drops or trades; undrafted $2
    (AEOK: undrafted QB $6). No limit on seasons or count beyond the non-IR
    roster and $200, with $1 held per empty non-IR spot.
  - **AEO (snake):** one round earlier; a first-rounder can't be kept; undrafted
    a 10th. At most 3 keepers per team, and 3 keeper seasons per player, not
    counting the season drafted or added; the count resets after a year not
    kept. Keeper rights move with an offseason trade. Past seasons are read from
    Yahoo (`GET /api/yahoo/keeper-history`); looked right at a glance on AEO's
    real data (2026-12-30), not checked player by player, and the import says when Yahoo lists no keepers.
- **Where to see them:** Draft → Teams & Keepers shows the costs saved in the
  league. For a Yahoo keeper league, **Show next season's keeper costs** reads
  this season's draft and lists each team's players in a table: drafted, years
  kept running (leagues with a limit), keep cost (✕ = can't be kept), and for
  snake leagues where he'd go and the value, best first. It saves nothing.
- **Round colours:** every snake keeper cost is a chip on one scale, pale yellow
  (round 1) through orange, red and purple to deep blue (last round). Team cards
  head their Cost / Goes / Val columns once instead of repeating words per row.
- **Renewed league before its draft:** rosters and costs come from last season's
  league, if it has the same number of teams.
- **Pool:** the 2026 half-PPR preseason pool, not rescored to the league.
  Superflex leagues also get the AEOK superflex ADP overrides.
- **Built-in profiles** that know only a Yahoo league id offer **Open** and
  **Import a fresh copy**. The copy is a new profile.

**Keeper costs in advice (2026-12-31).** The rules live in
`public/keeper-rules.js`, loaded by the app and the Worker.
`yahoo-keeper-costs.js` reads a keeper league's draft (last season's while a
renewed league has not drafted) and any keeper history, cached a day in KV
(`keeperBasis:<league>`). Trade Lab's pending offers, and the MCP
`get_pending_trades` result, give each player's cost to keep next season, years
kept, or why he can't be kept; auction offers also total each side. Waiver Lab
reports (and the scheduled FAAB email) label pickups, suggested drops and, for
basketball, the roster table the same way, for synced Yahoo players only; only
the admin's reports carry them. A player
whose price is unknown gets no label, and a failed read adds a note without
failing the offers. The labels are information only: they accept or reject
nothing.

**Next-season keeper value (2026-12-31).** Judged from rest-of-season (ROS)
ranks, not preseason ADP. The ranks are pasted under In-season → Waiver Lab →
League data sources (`GET/PUT /api/ros-ranks`, admin only; for one league or all
leagues of that sport); basketball otherwise uses the synced Hashtag table. A
player's value is the rounds saved (snake: cost round minus the round his rank
would go, with other teams' likely keepers off the board and a keeper taken to
use the middle of his round) or dollars saved (auction: the price of that rank
on the profile's player values, else on the last draft's prices, minus cost;
keeper inflation is not modelled). Without ranks nothing is valued, and there is
no fall-back to preseason numbers.

**Fantastic and AEOK use the early 2027 price estimate instead** (chosen
2026-12-31): the middle of the player's range minus keeper cost, so bids and
verdicts agree with the Keep / Close / Drop call. No pasted ranks are needed. A
kicker or defence counts at the minimum bid; a skill player outside the estimate
has no value. After the estimate expires these leagues fall back to ROS ranks.

**My price calls (2026-12-31).** Draft → Teams & Keepers, for a league with a
price estimate (admin only): one player per line with your own price or range.
A call replaces the estimate for that player in that league's keeper table,
labels, bids and trade verdicts, and marks the price as yours. Saved in KV
(`myPrices:<league>`, `GET/PUT /api/my-prices`), never in the repo.

**Snake keeper leagues behind the advice (2026-12-31).** The order described
under “Next season's Goes” also values AEO keepers for trade verdicts and bids
on the server, ahead of pasted ROS ranks; it expires with the estimate.
**My round calls** (the same private box, in rounds) replaces the estimate for a
player in the keeper table and in that advice, including who is assumed kept.

- **Trade offers:** each pending offer says whether the best players you could
  keep, up to the league's limit, are worth more or less after it. It says it
  can't judge when a traded player has no value or the offer includes draft
  picks.
- **The season after next (2026-12-31, football auction leagues):** next
  season's price, moved a step by age (the dynasty age curve), less the cost a
  year on. It adds 30% of any gain to keeper value, and only when the player is
  worth keeping next season. No value without a known age. A verdict says when
  this is what decides the keeping side.
- **The season after next in AEO (snake):** the round he'd go next season is
  priced on the auction estimate's curve, moved by the same age step and turned
  back into a round; the rounds saved against keeping him again (one round
  earlier) count at 30%, and only when he is worth keeping next season. Nothing
  when that would pass the three keeper seasons, or without a known age.
- **Basketball (Game of Zones):** next season comes from the rest-of-season
  ranks priced on the league's last auction, as above. The season after moves
  that price by age from the league's player list (up 8% through age 27, down
  10% after), and this season counts in trade verdicts over about Oct 20 to
  April 12. The age curve is a starting guess. No early price estimate and no
  suggested bids.
- **This season (football auction leagues):** while the season priced by the
  draft is under way and ROS ranks are pasted, each traded player is worth the
  auction price of his rank, above the minimum, times the share of 17 weeks
  left. The verdict then reads overall: this season in full plus keeping at
  half; with **My season: rebuilding** (saved per league) this
  season counts a quarter. These weights are starting choices, not fitted.
  Snake verdicts cover keeping only.
- **FAAB bids (first pass, not fitted to data):** the suggested bid moves by 1%
  of the season budget per round of keeper value gained (auction: per $2),
  capped at 10% either way, net of the suggested drop, and claims are reordered
  by the new bid. A pickup who would not crack your keepers adds nothing. A bid
  or verdict set by hand, and a player with no rank, are left alone.
- **Drops (the user, 2027-01-02):** players are ranked against the rest of the
  roster on rest-of-season value, contribution to the roto categories still in
  play (basketball: live season rates after ten games, else the pool's
  projection) and keeper value, weighted by contending or rebuilding
  (`DROP_WEIGHTS`, unfitted). Only the weakest quarter (at least three) can be
  offered; there is no league-wide top-X cut and no hand-kept list.
  **Contending:** the two best keepers are held softly, released by a pickup
  better both to keep and on rank. **Rebuilding:** every keeper at least
  breaking even is held. The lean is **My season** on Pending trade offers, saved
  per league. Without rest-of-season ranks only keeper value holds anyone. A
  drop set by hand is left alone. The report names who is held. This covers Waiver
  Lab reports, the scheduled ones included, and the assistant's waiver
  opportunities tool.
- **Basketball waiver reports** have no suggested bid, so keeper value only
  reorders players within their group.
- The MCP trade result carries each player's value but not the verdict.

**Yahoo NBA import (2026-10-17).** The Leagues tab's Yahoo card lists **NBA**
leagues too; its sport dropdown starts on the active sport. An NBA league is
built from its own Yahoo settings, not checked against a reference profile,
because Yahoo NBA leagues vary.
- **From the settings:** roster slots (BN → bench rounds, IL/IL+ → IR slots).
  Scoring type: head → H2H categories, headpoint/point → points, roto → roto.
- **Scoring:** categories from enabled, non-display-only stats; points values from
  the stat modifiers.
- **Draft:** time in Pacific and seconds per pick. Also read: weekly adds, playoff
  start, and the league's own Yahoo eligibility sweep.
- **Owners:** real team names in Yahoo's draft order, with the user's team
  marked, once Yahoo has set the order. Until then, "Me" goes in the chosen slot.
- **Warnings:** anything unmodelled (an auction draft, an unprojected stat or
  category) is listed in the compare status.
- **Worker:** `/api/yahoo/leagues?game=nba` lists NBA leagues, and
  `/api/yahoo/league-settings` now also returns `teamList` and league `meta`.
- **One click per league:** after **List my leagues**, each league has **Add to
  Draft Lab** (or **Open** once it is in). Compare-first and troubleshooting sit
  under an "Advanced" fold.
- **Eligibility:** Yahoo's per-league positions name only that league's slots.
  With no C slot, a centre reads "Util". The importer keeps base positions only,
  and matches names without accents.
- **Imported as built-ins (2026-10-17):**
  - `yahoo-showtime-league`: Showtime League, no C slot, 4 Util, real draft order.
  - `yahoo-exhibit-10`: Exhibit 10, 12 teams, no draft order yet.
  - `yahoo-prize-roto-252068`: Yahoo Prize Roto 252068, Yahoo's default 9-cat roto
    with the 82-game cap, no draft order yet.
  
  Both keep only the Yahoo positions the pool lacks.

**TRAX50 Classic Draft (76)** is an official
completed Fantrax board as well: 192 picks from the Fantrax results CSV, the user
as Tkachuk Norris in slot 8. When a league carries a complete official board and
its saved setup never seeded it (for example, mock picks saved earlier), the board
wins in the Draft Room and in exposure; exposure also strips position qualifiers
such as `Elias Pettersson (C)` from names.

### Basketball (NBA)

The `nba` sport pack (positions PG/SG/SF/PF/C), a 547-player 2026-27 pool and five
league templates are built. Category leagues run on the shared category engine.
The remaining NBA work is sequenced in `docs/NBA_PLAN.md`.

**Composite roster slots.** One mechanism covers two cases:
- Basketball rosters G (PG/SG), F (SF/PF) and Util (any) *alongside* the base
  positions (Yahoo).
- Fantrax Best Ball's G/F/C, like hockey's Fantrax F, *replaces* them.

A sport pack's `slotGroups` names the positions a composite slot accepts, and
`playerFillsPos()` / `rosterEligiblePositions()` read it. Hockey's F is
`slotGroups.F=['C','LW','RW','F']`, with unchanged behaviour.
- **F and C are separate positions.** A basketball centre does not fill F; a PF/C
  fills both.
- **What the board shows:** a player's own rostered positions, plus a composite
  only where it stands in for a position the league doesn't roster. In a Yahoo
  league Doncic shows PG/SG. In Best Ball he shows G and Towns shows F/C.
- **Counting rostered players:** basketball counts a player into the first slot he
  can still start in, own positions before composites (`slotCounting:'capacity'`).
  A second PG/SG lands at SG.
- **Depth caps:**
  - A composite that sits beside its members is simply full once filled.
  - One that replaces them is a real position.
  - A league's own draft limits (`positionLimits`, Best Ball's 12 G / 12 F / 5 C)
    override the default cap of starters + 2.
- **No flat positional bonus anywhere.**

**My Rank (basketball)** is simply the order of the player's total value to the
user in this league. There is no ADP guardrail and no flat positional bonus, so a
player can sit any distance from ADP, especially late (the user, 2026-10-01).
- **Points leagues:** value is the projected season stat line rescored through the
  league's own point values.
- **Category leagues:** value is the category value described below.

The tooltip names the projection sources. The league value column ("Preseason
Proj" in points, "Cat" in categories) **sorts best-first** like ADP, ECR and My.

**Projections: a raw-stat blend before league scoring.** The user's choice
(2026-10-01) is Hashtag first plus two reliably available sources, preferring fast
updates, with Sleeper/ESPN together at most 25%.
- **Weights:** **Hashtag Basketball 50%, CBS Sports 25%, ESPN 25%**, re-weighted
  over whichever sources carry a player. CBS replaced FantasyPros on 2026-10-13
  ("for now", the user); it is free and publishes attempts.
- **CBS is rate-only:** it projects near-full seasons (Luka 79 GP), so only its
  per-game line counts, played over the games Hashtag and ESPN project. Its own
  games count only for a player neither of them carries.
- **Double-/triple-doubles:** Sleeper's per-game rates times games.
- **Fallback:** players none of the three project use Sleeper's per-game
  projection times estimated games.
- **Embedded snapshot and live refresh:**
  - The embedded pool is the 2026-10-13 blend.
  - **Hashtag's show-All view became Premium-only in October** (a logged-out
    visitor gets the top 30). The snapshot therefore uses Hashtag's 2026-10-01
    show-All lines, with today's free top 30 refreshed over them. Those 30 had
    barely moved in 12 days (2 small changes).
  - `GET /api/nba/preseason-projections` re-fetches the three sources (six-hour KV
    cache; a failing source is reported and skipped, and a gated Hashtag is named
    as Premium-only).
  - The page re-blends only when that pull includes a full Hashtag source (150+
    rows). Without one, a re-blend would silently drop half the weight, so the
    snapshot, which carries Hashtag, stays in force.
  - The tooltip says whether a line is live or the snapshot.
  - **2026-10-24 early-season pass:**
    - Injury news cuts projected games.
    - Half of Sleeper's projected-minutes moves are adopted.
    - Unsigned free agents keep 30% of their games, and retired players go to 0.
    - Early box scores change nothing: per-minute rates stay put.
    - Rows keep their order across refreshes, so saved picks keep their players.
    - A league added in the Leagues tab with an unedited copy of the built-in NBA pool refreshes along with the built-in profiles.
- **Joins:** the player list is FantasyPros' rankings and ADP pages (542 deep),
  joined on FantasyPros' player id. Projection sources join on name with a
  team/position check and a short spelling-equivalence list (Alex/Alexandre Sarr,
  Nic/Nicolas Claxton, Ron/Ronald Holland).
- **Sanity filter:** an implausible source line (a 17% FG projection) is dropped.

**Market and eligibility per platform:**
- **`adp`** is Yahoo ADP from FantasyPros' ADP table. Fantrax leagues draft against
  `fantrax_adp` (Fantrax's public `getAdp`) and Sleeper leagues against
  `sleeper_adp`, both 2026-10-13 snapshots. Players a platform doesn't rank keep
  Yahoo ADP.
- **Positions:** Yahoo from Hashtag's Yahoo position setting, Fantrax from a live
  Fantrax NBA league's `playerInfo`, Sleeper from Sleeper's player dictionary.
  Yahoo and Fantrax disagree for about 100 players. The board header says which
  source it shows.

**Category value (H2H Categories and Rotisserie).**
- **Z-scores:** each category is a z-score against the draftable population (every
  roster spot), sized first by market ADP and then by model value.
- **FG% and FT% are valued by volume:** makes above the draftable pool's rate on the
  player's own attempts. 10 FTA a game at 88% outweighs 4 at 92%, 10 at 65% sinks a
  team, and 1.5 at 65% barely registers. The draft-list colours for those two
  columns use the same impact, not the bare percentage.
- **Turnovers** count against, at **25% of a normal category** by default, as on
  Hashtag (the user, 2026-10-02). At full weight they overrate low-usage players.
  The punt box takes any category to 0. Per-league `categoryWeights` exist for
  in-season tuning; the draft UI stays checkbox-only.
- **H2H floor:** in H2H categories each category's z is floored at **−2** before
  weighting, which is Hashtag's default H2H ranking. One lost weekly category is one
  category, so an anchor flaw costs a lot but can't bury an elite player.
  - Calibrated against Hashtag's own default list on 2026-10-02: Giannis 5th there
    and here (19th without the floor), Edwards 8 vs 6, Trae 20 vs 19.
  - Rotisserie keeps the full penalty.
  - Minus-1 (dropping each player's worst category) was not adopted for the board.
- **Roto fills missed games** (the user, 2026-10-17). Each game a player is
  projected to miss below the games cap is valued as a game of replacement-level
  play at his position, because the bench covers it. The cap is the league's own,
  else 82, the schedule.
  - Replacement line: the per-game line of the six best players outside the
    draftable pool eligible at that position. A multi-position player gets the mean
    of his positions' lines.
  - Valuing runs in two stages. Two passes on raw totals find the pool and
    replacement level; two more passes value the filled lines. The board's category
    columns still show the player's own projection.
  - How much is filled: **daily lineups 100%** (Yahoo roto, 82-game cap). **Weekly
    lineups 50%** (TRAX50: no cap, the lineup locks for the week): halfway between
    H2H, which fills nothing, and daily roto (`NBA_ROTO_FILL`).
  - Players who sit back-to-backs get **nothing filled under weekly lineups**. In
    a 4- or 5-game week he is a 3-game player in an active slot. The list is the
    user's: Embiid and LeBron (`NBA_B2B_RESTERS`).
  - Effect: daily roto lifts Embiid, Kyrie and Kawhi well above their H2H ranks.
    In TRAX50, Kawhi went 35→22 and Kyrie 80→53, while Embiid fell 101→119 and
    LeBron 55→76. The same player on fewer games is still worth less.
  - H2H categories and points leagues are unchanged.
- **Category value** is the weighted sum of the non-punted (floored) z-scores.
  Position plays no part; category scarcity matters more (the user).
- **Shared with hockey's engine:**
  - one colour-scaled column per category on Best Available (whole-season totals,
    percentages to three places);
  - the "My projected categories" team table, with FG%/FT% pooled as makes over
    attempts;
  - punt checkboxes. Basketball shows these in that card because it has no
    live-pick card yet.
- **Punting still moves players:** punting FT% lifts Giannis and drops Curry,
  checked in boot-smoke.

**Live recommendations (basketball).** The "Who to pick now" card gives six players
split by path rather than one list (the user, 2026-10-02).
- **BEST VALUE:** the top of My Rank. Three in the first third of the draft, two in
  the middle, one late; the sortable columns show the rest.
- **Two BALANCE picks (categories):**
  - They weight categories where the team is weak (per-player average standing
    against the league, shrunk by how much of the roster is set).
  - They drop categories the team leads or has effectively conceded.
  - Labelled `<CAT> TIER DROP` when the best one likely left at the next turn is at
    least 0.75 z worse, otherwise `BALANCE · <CAT>`.
- **One to two BUILD picks:**
  - `PUNT <CAT> OPTION`: a player poor in one of the team's weak categories but
    strong elsewhere, valued without that category. Turnovers are never offered,
    being soft-punted already.
  - `OUT OF POSITION <CAT>`: a player whose best category usually comes from a
    position group the roster already crowds.
  - Otherwise `BUILD`, which leans into the team's strengths.
- **Round 1:** the balance path shows the most balanced players and the build path
  the anchor whose one flaw can be punted.
- **In reach:** balance and build suggestions are limited to players the market
  won't leave for the next turn.
- **Basis:** this is a simplified form of Rosenof's H-scoring idea: emphasis follows
  where the team stands, so punts emerge without being declared.
- **Points leagues** are position-blind until the roster leans:
  - From round 4, a base position with no eligible player gets `NEED <POS>`
    suggestions, boosted 3% per round. Single-position players at a position the
    roster already holds three of are marked `CROWDED` and held back. Coverage
    counts full eligibility.
  - Best Ball aims for about twice the counting slots by the end (8 G / 8 F / 4 C,
    within its draft limits) and flags a position running behind that pace.
  - Best-value suggestions always stay in plain value order.

**Templates** (the public prize formats the user means to mock):

| Profile | Settings source |
|---|---|
| `yahoo-nba-public-points`: Yahoo H2H Points | Yahoo's documented defaults at Public Prize size (12 teams): PG, SG, G, SF, PF, F, C, C, Util, Util; 3 BN; 3 IL; PTS 1 / REB 1.2 / AST 1.5 / STL 3 / BLK 3 / TO −1; daily; 4 adds a week |
| `yahoo-nba-public-cat`: Yahoo H2H Categories | Same roster; Yahoo's nine categories (FG%, FT%, 3PTM, PTS, REB, AST, ST, BLK, TO) |
| `yahoo-nba-public-roto`: Yahoo Rotisserie | Same nine; 82 games per position; no playoffs |
| `fantrax-nba-best-ball`: Fantrax Best Ball | Confirmed 2026-27 rules (TRAX10): 12 teams, 20-round snake, G/F/C with 12/12/5 draft limits, top 4 G + 4 F + 2 C count each Mon–Sun period, **eligible only at a player's initial Fantrax primary position**, no moves; PTS 1 / REB 1.25 / AST 1.5 / STL 2 / BLK 2 / TO −1 |
| `trax10-best-ball-5`: **TRAX10 Best Ball (5)**, the user's real league | Fantrax ID `2g9d05jbmuaop7st`; real team names in Fantrax's random draft order; slow draft from Sat Oct 3 10:00 AM PDT, 2 h per pick; prizes $100 / $10. Primary G/F/C for 332 pool players comes from the league's own `playerInfo` (`FANTRAX_NBA_BEST_BALL_PRIMARY`) |
| `trax50-nba-classic-12`: **TRAX50 Classic Draft (12)**, Fantrax weekly roto (added 2026-10-17, not yet joined) | Fantrax ID `igipngyxmuhscxf5`, read from the league's public `getLeagueInfo`: 12 teams, 16-round snake, 45 sec per pick, draft Sat Oct 17 5:00 PM PDT; **8-cat roto with no turnovers** (PTS, REB, AST, ST, BLK, 3PTM, FG%, FT%); no games-played cap; active 4 G / 4 F / 1 C / 1 Flx (our Util), 6 reserves, no IR; 25 weekly Monday periods, the whole lineup locking five minutes before the period's first game; no trades; unlimited claims, 2-day rotating-priority waivers, then free agents first come first served; $50 entry, $370 / $120 / $50. Fantrax multi-position eligibility, which equals the pool's `fantrax_pos` collapsed to G/F/C for every pooled player; Fantrax ADP market. Owners are generic because only 10 of 12 teams had joined, so "My slot" sets the seat; `officialDraft` stays off until the user has drafted it |
| `fantrax-nba-classic-h2h-points`: **Fantrax TRAX50 Classic H2H Points** (generic, added 2026-10-17) | The public $50 format, read from league `ffvbb7mbmuhrtn7v`'s `getLeagueInfo`. Same roster, draft, waivers and eligibility as TRAX50 roto (4 G / 4 F / 1 C / 1 Flx, 6 reserves, no IR, 16 rounds). Scoring PTS 1 / REB 1.25 / AST 1.5 / ST 2 / BLK 2 / TO −1. Weekly lineups, each player locking at his team's first game. 21 matchups; 7 (Cup knockouts) and 17 (All-Star) are two weeks. Stats end Apr 4. Playoffs are periods 19–21: top 6, reseeded, seeds 1–2 get a bye, two-week final Mar 22–Apr 4. Points-for breaks standings ties. $370 / $120 / $50, 3rd to the higher-scoring semi-final loser. My Rank is season league points; the playoff-week schedule is not weighted |
| `sleeper-nba-lock-in`: Sleeper Lock-In (working setup) | Sleeper's documented default scoring; Lock-In rules recorded; Sleeper leagues are commissioner-configured, so the user's working roster is used: 9 starters (PG, SG, G, SF, PF, F, C, 2 Util), 6 bench, 1 IR; 12 teams assumed |

Fantrax public settings come from any public league ID through the same API, as
the two TRAX50 Classic templates did for roto and H2H Points.

**Season totals or per game on Best Available (2026-10-17).** A "Stats" selector
in the Best Available row, shown for NBA and NHL and remembered per browser,
switches the list between season totals and per game.
- Counting-stat columns divide by projected games. FG%/FT% and goalie GAA/SV% read
  the same either way.
- Colours rank against the per-game draftable population. FG%/FT% colour by volume
  impact per game.
- Column sorts follow the view.
- In points leagues the Proj column becomes league points per game ("Proj / G").
- It changes display and sorting only: category value and My Rank stay
  season-based.

**A Util or Flx slot is left off the board's position cell.** Every player can fill
it, so it says nothing about him: a Fantrax Classic guard shows `G`, not `G/UTIL`.
Composite slots that only some positions fill (G, F, hockey's Fantrax F) still show.

**TRAX50 lineup and waiver rules (full rules text, 2026-10-17).**
- **Lineup lock:** the whole lineup locks five minutes before the period's first
  game. It is not a per-player lock.
- **Waivers:** claims process at 10:00am ET. A player claimed and dropped within one
  period goes straight to free agency.
- **Can't Drop List:** Fantrax keeps one of elite players.
- **League fill:** only a full league of 12 drafts. The order is set when the 12th
  team joins; an unfilled league is dissolved and refunded.

**Category value names turnovers only where they count.** A league without TO
(TRAX50's 8-cat roto) has no turnover term and its My Rank note doesn't mention one.

Best Ball and Lock-In are points formats with distinct ranking objectives. Best Ball
leans toward weekly ceiling and depth. Sleeper Lock-In ranks by a single-game ceiling
proxy from the existing NBA raw-stat projection blend: projected per-game mean plus
a variance-weighted upside premium and estimated 40+/50+ bonus value. This is an
explicit heuristic until game-log distributions are integrated; it is used only when
the active points league has `lineupMode:'lockin'`. Future Sleeper Lock-In profiles
use this objective while retaining their own scoring and roster settings.

The joined Sleeper **Fantasy Basketball League** (`sleeper-nba-1417317310334578688`)
uses 12 teams, 9 starters (PG, SG, G, SF, PF, F, C, 2 Util), 5 bench, and 1 IR.
Its Lock-In mode is Sleeper's default for new NBA leagues, while its scoring is
custom relative to Sleeper's commonly shown points example: PTS 0.5, REB 1, AST 1,
STL/BLK 2, TO -1, 3PM 0.5, DD +1, TD +2, 40+/50+ +2 each, technical/flagrant -2.
Missed shots and shooting percentages are not scored. The API league metadata says
3 draft rounds, but the linked draft endpoint reports 14; the draft endpoint is
used. Draft order is not assigned yet. Strategy therefore favors players with
high single-game upside across scoring, rebounds, assists and stocks; pure scorers
and three-point volume lose relative value, and scoring efficiency carries no direct
penalty.

**"My slot" on a real board.** When a profile's owners are real team names in a
fixed (Fantrax-random) order and none of them is marked as the user, choosing a slot
marks that team as the user's. It does not move a placeholder into someone else's
seat.

**Leagues tab lineup inputs follow the sport.** The starters editor used to list
football positions only, so saving a hockey or basketball profile from the form
replaced its lineup with an empty one. It now lists the edited profile's own sport
slots (plus any the profile already carries, such as Fantrax hockey's F), and
changing the Sport dropdown swaps in that sport's slots.

**Not yet for basketball:**
- Best Ball and Lock-In draft strategy (variance, weekly ceiling, games per week);
- Add Radar and the schedule grid (needs an NBA schedule feed);
- a Fantrax import that resolves NBA player names (the importer still reads the
  NHL player dictionary);
- Yahoo's own projections;
- team logos.

## Dynasty values (added 2026-12-31)

In-season → **Dynasty values** (NFL, admin only) covers every Sleeper-linked
league profile. Rosters, traded picks, lineup slots and scoring are read live
from Sleeper. Code: `dynasty-values.js`, `public/dynasty-ui.js`, routes
`GET /api/dynasty/leagues` and `GET /api/dynasty/board?league=`. Background and
open points: `docs/DYNASTY_VALUATION.md`.

Each player has two values, built this way:

- **Market:** FantasyCalc's dynasty value for the league's QB format (1 or
  superflex), team count, PPR and TE premium (under 0.75 per catch = `te+`, else
  `te++`; this split is ours). All 18 QB/PPR/TE combinations at 12 teams are
  pulled by the 15-minute cron, three per tick, each at most every 4 hours, into
  KV `market:dynasty:nfl`, with one dated copy a day. It does not reflect passing
  TD points. Only `GET /values/current` is called. Every page showing it carries
  a FantasyCalc credit link.
- **Mine:** 60% Market, 20% our stats rank, 20% the DynastyProcess rank (both
  ranks priced on Market's own curve), then outlook, then the user's adjustment
  (-50% to +50% per player, shared by all leagues, saved in KV `dynasty:adjust`
  through `PUT /api/dynasty/adjust`). A missing part (under 6 games, not listed)
  leaves its share with Market. A player with no points above replacement can be
  lowered by the stats, never raised.
- **DynastyProcess** `values.csv` (GPL-3.0, from expert rankings) is fetched once
  a day into KV `market:dynasty:dp`, matched by name and position, superflex or
  1QB. It has no PPR or TE premium settings, so tight ends skip it in TE-premium
  leagues. It is never part of Market.
- **Stats rank:** players are ranked by projected points, from points per game over the last two seasons (latest counts
  double) under the league's scoring, above a replacement halfway between the best
  player no lineup needs and the best unowned ones, over seven seasons of 15
  games. Only players up to 24 are projected to improve; decline starts after
  QB 33, RB 25, WR 27, TE 28; games missed reduce the total. Each team's outlook
  (contending, neutral, rebuilding; set on the page, kept in the browser) weights
  the seasons. Production is `nfl-production.js`, rebuilt by hand with
  `node scripts/build-nfl-production.mjs <season>` (nflverse stats, CC-BY-4.0).

**Outlook** (contending, neutral, rebuilding; set per team, kept in the browser)
moves the blended Mine by up to 30%: rebuilding raises what is worth more later
than now, contending the reverse. "Now" is FantasyCalc's single-season value
(`redraftValue`); where it has none, age against a prime age (QB 29, RB 25, WR
and TE 27) moves it up to 20%. Picks move the full 30%. **Gap** is Mine minus
Market. **Trade check** totals Market and Mine for each side, under that side's
outlook. When one side has more pieces (2-for-1), its extra, smallest ones count
only above 800, for the roster spot each takes; the plain sum is shown beside it.
800 was fitted on 39 uneven 2026 trades in the user's superflex leagues, using
values from 2026-12-31: a rough check, not a model. Picks are the next three
drafts, after Sleeper's trades.

## App shape

Single-page app (`public/index.html`), ten tabs:

### Draft Room
Live mock draft UI. Snake/linear leagues use the best-available pool, roster
viewer, queue, full draft board (dashed cells = keepers), and projected
availability. Auction leagues use a dedicated salary-cap room: editable
player/winner/price sale entry, undo/reset, simulated market sales, a live
best-available table with provisional market dollars, per-team keeper spend /
draft spend / remaining budget / max bid, and the user's auction roster.
Auction state is saved with mocks/setup just like snake picks.

The auction simulator is deliberately an MVP rather than a claim of precise
market forecasting: remaining league dollars are redistributed over the
available player pool after keepers and sales, then opponent need/tendencies
and noise influence simulated bids. The displayed market dollars are scenario
estimates until the league-aware custom rankings/projections and auction-value
engine replace them.

The board is a genuine CSS grid (`grid-template-columns` set per league's
team count, every header/cell a direct grid child in row-major order) so a
row's height is shared across every column — a wrapped long name doesn't
push just its own column out of alignment with its neighbors, which a
per-column block-stacked layout couldn't guarantee. Column headers and
traded-pick tags show the real owner name (`ownerLabel(slot)`, falling back
to `T<slot>` only if a slot genuinely has no owner name), not a bare `T1`/
`T2`/`→T4`.

**Roster**: next to Best Available, a dropdown shows any owner's roster in fixed
rows for every starter **and every bench slot**, including empty rows. An augmenting
matching pass re-slots multi-position players after each pick, so a C/LW can move
from C to LW when a C-only player is drafted. Roster rows show the same full
active-platform position eligibility, portrait, and team logo as the draft list.

**Exposure**: Best Available includes `Exp` such as `2/4`: the numerator is how many
of the user's other **official drafted** leagues in the same sport roster that
player; the denominator is the number of prior same-sport leagues explicitly marked
"Official drafted league." The active draft, reference profiles, and practice mocks
are excluded. Yahoo Prize H2H-Pts 135526 is currently the first and only official
NHL league. Exposure is context only and does not silently alter My Rank.

**Queue**: check "Q" next to any player in Best Available to add them to
"My Queue" — a shortlist of upcoming targets, shown in ADP order with a
one-click draft action. A queued player disappears from the queue once
they're drafted (by you or a rival) and reappears automatically on undo,
since the queue is a live filter over the pool's `drafted` flag rather than
a one-time removal — nothing to manually re-add after backing up a pick.
Persists via `/api/setup` alongside keepers/trades/tendencies.

**Auction price layers**: auction leagues deliberately maintain two dollar concepts. **Market $** models what opponents are likely to pay; Yahoo league-specific default/Pre-Draft Value and Yahoo Average Salary are the preferred anchors when loaded, with market-source fallbacks. **Target $** is Hovo's independent bid ceiling/value layer and does not inherit Yahoo by default; it can blend FantasyPros, Draft Sharks, RotoWire, and the future custom league-aware valuation. Both are dynamically rescaled to the actual money and open roster slots remaining after projected/confirmed keepers and auction sales. If source columns are absent, each layer falls back to the existing rank/scarcity curve and is visibly labeled as an estimate. Supported optional player-CSV columns: `yahoo_default`, `yahoo_avg_salary`, `fp_value`, `ds_market`, `ds_value`, `rotowire_value`, `custom_value`.

The 2026 embedded inputs are league-specific: Yahoo League Value/Average Salary were captured independently for each Yahoo league, while FantasyPros was calculated as 14 teams/$200/16 slots/2 flex for Fantastic and 12 teams/$200/18 slots/2 flex/1 superflex for AEOK. FantasyPros Custom Scoring is not available on the authenticated account, so the FantasyPros component uses default full PPR rather than claiming exact support for Fantastic's 6-point passing TDs or AEOK's bonuses. RotoWire values are absent rather than estimated without access.

### Teams & Keepers
Rival roster view and keeper assignment/modeling across the league, plus
the owner-tendency controls (see Opponent model below). For dollar-cost
auction keeper leagues, every rostered player's keeper cost is shown and
keepers can be toggled for every team. The UI enforces the auction budget and
minimum-dollar reserve for each open draftable roster slot, and shows each
team's selected keeper spend, money left, and maximum legal bid. Rival keepers
can be auto-projected as a starting scenario and then manually adjusted; the
user's own keeper selections are never cleared by "clear rival keepers."

### Trades
Reassign a draft pick to another manager (by round), or move a player/keeper
to a different roster — both change who's on the clock, who owns which
pick, and keeper eligibility. Saved to the cloud (`/api/setup`) alongside
keepers so trades only need entering once. Includes a "backup history"
panel that lists the last 30 auto-saved snapshots of this league's
keepers/trades/tendencies/picks with one-click restore, for when something
gets overwritten by mistake.

### Mocks
Cloud-saved mock draft history (KV-backed via `/api/mocks`), synced across
devices. Save the current draft, list saved mocks newest-first, load or
delete one. Snake/linear mocks persist pick state; auction mocks persist
winning team + price for every completed sale. Falls back to local-only
("Save config" in the Data tab) when the cloud API isn't reachable.

**Eligibility on the board.** Best Available shows *every* position a player is
eligible for, slash-separated (`C/LW`), coloured by his primary — no chips or
abbreviations. The position filter matches eligibility rather than the primary
position, so filtering to LW surfaces every C/LW too.

Hockey position colours: **C green, LW blue, RW purple, D yellow, G red**, plus
**F blue** — F shares LW's blue because a league uses one or the other, never both.

**Same-name players are told apart by position.** Two different real players can
share a name — both Elias Petterssons play for Vancouver, one a forward and one a
defenceman. Saved data references players by name, so `findPlayer(name, pos)` takes an
optional position, and a qualifier can also be written into the name itself
(`Elias Pettersson (D)`). With no qualifier an ambiguous name resolves to the
better-ranked player, deterministically, rather than to whichever pool row happens to
come first.

**Positions are a league question, not only a sport one.** Platforms differ: a Fantrax
Classic hockey league rosters **F/D/G** and never splits forwards into C/LW/RW. A
league profile declares `rosterPositions`, and `rosterPositionOrder()` resolves
league-first with the sport pack as fallback. `rosterEligiblePositions()` then
*projects* a player's underlying eligibility onto those slots — a C/LW becomes F in
such a league — without rewriting the pool, so switching leagues never corrupts it.
Roster counts, starter slots and replacement levels all work from that projection.

The board **displays the positions as the active league rosters them**: F in an F/D/G
league, C/LW elsewhere. Showing "C/LW" in a league that cannot honour the distinction
would imply a lineup choice that does not exist there. The underlying per-platform
eligibility is untouched, so switching back restores C/LW immediately.

That projection is also why such a league has no multi-eligibility to look up: with
every forward collapsing to F, nobody is both F and D and nothing intersects G. The
Fantrax importer derives `rosterPositions` from the league's own
`rosterInfo.positionConstraints` and leaves it null when no constraints are reported,
rather than inventing a position list.

**Eligibility is per platform, because it differs per platform.** Fantrax may list a
forward `C/LW` where Yahoo lists the same player `C/LW/RW`, and the wrong one is
actively misleading for draft-day tiebreaks and for in-season pickups, trades and
start decisions. Each player therefore carries an `eligibility` map keyed by platform
(`yahoo`, `fantrax`, plus a `fallback`), a league profile names its `platform`, and
`eligiblePositions(p, platform)` resolves platform-specific first and falls back only
when nothing platform-specific exists. Sources, in order of precedence: the
`yahoo_pos` / `fantrax_pos` player-CSV columns, then a `platformEligibility`
override map on the league profile (keyed platform → player name), then the generic
fallback parsed from the `pos` column.

Because the fallback is **FantasyPros'** — neither Yahoo's nor Fantrax's — the Best
Available header states which source the position column is actually showing, and
warns outright when no platform eligibility is loaded for the active league. A
third-party guess must never be mistaken for the league's own truth.

### League report (2026-11-29)
A new In-season nav entry, visible for NBA roto auction leagues and any
category-roto league with Roto standings available (not NBA-only), surfaces
the kind of analysis that used to mean manually asking across a chat
session for Game of Zones — as pure, tested engine modules rather than
one-off answers:

- **`auction_review`** (`public/auction-review.js`): price vs. value by
  team, bargains/overpays ranked by surplus, tested against the real Game
  of Zones 2026 purchase totals. Auto-loads from the public,
  scheduled-refresh auction-results cache (no admin click required) and
  falls back to a provisional market-dollar curve when a player has no
  sourced value.
- **`category_gaps`** (`public/category-gaps.js`): for whichever team is
  being viewed, the real gap-to-pass the team ahead and cushion before
  losing a point to the team behind, per category, tie-aware, using
  `RotoForecast.standings()`'s own point math rather than a hand-rolled
  approximation. `closestOpportunities()`/`mostAtRisk()` surface the
  categories actually worth chasing or defending right now — the same
  selection Lineup Budget's category-fit row color reuses (see "Lineup
  Budget" above).
- **`trade_partners`** (`public/trade-partners.js`): two-sided
  complementary-fit scoring between every other team and the viewed team's
  own category strengths/weaknesses, ranked, with no fabricated edge on a
  tie.
- **`keeper_analysis`** (`public/keeper-analysis.js`): keeper-price-formula
  validation against real keeper costs, with a surplus-reuse cross-check —
  built and tested, but **not yet wired into any UI**.

The page also shows a sortable copy of the Roto standings table itself.
**Server-side shared modules (P0 complete, 2026-12-26):** the embedded
NBA/NHL player pools (`public/player-pools.js`), pure sport packs and
category definitions (`public/sport-config.js`), and dependency-injected
roto input assembly (`public/roto-input.js`) are shared by both the
browser UI and `worker.js` via `roto-server.js` (`loadSportPool()`,
`buildServerRotoInput()`, `projectServerRoto()`). That completes P0 of
`docs/ASSISTANT_ARCHITECTURE.md` and unblocks P1 (exposing these engines
over `/api/tools/*` and the MCP assistant bridge).

### Add Radar
Only shown for sports whose pack sets `addRadar` and has a schedule source (hockey
today; basketball has daily lineups but no NBA schedule feed yet, so it stays hidden) and hidden entirely in guest mode. A daily pickup shortlist built from **our
own logic rather than a republished waiver list**: every player is scored on how many
games their team plays in a chosen window and how many of those fall on a **light
night** (few teams playing league-wide, so a bench slot is actually free to start
them), multiplied by what they project to score per game under this league's own
point values.

```
opportunity = fppg × games_in_window × (1 + 0.35 × light_nights / games_in_window)
```

Controls: start date, window length (today / 3 / 7 / 14 days), the light-night
threshold, and how many top-ranked players to assume are already rostered (defaults
to `teams × rosterSize`, since without league sync the app can't know who's taken).
The league's own in-season constraints are shown alongside — Yahoo's default 4 adds
per week and 3-goalie-games minimum — because the add cap is what makes the ranking
matter: you only get a few, so they should be the right few.

Schedule data comes from `GET /api/nhl/schedule?start=&days=` (see `worker.js`),
which proxies the NHL's public API, keeps only regular-season games, and caches for
six hours. Before opening night there is nothing to rank, so the view detects an
empty window and jumps to the season opener rather than showing a blank table.

### FAAB Lab

League-specific in-season management for guillotine waivers. The page stores the user's current FAAB, teams alive, risk/discipline setting, roster and available-player pool. A normalized league snapshot sits in front of providers so FAAB and future lineup/waiver/trade/roster modules consume one schema instead of provider-specific payloads. Yahoo is preferred for authoritative ownership and the complete waiver pool. A privately stored FantasyPros MyPlaybook league key provides fallback roster/lineup data plus weekly projections, injuries, opponents, ECR, and schedule context. The last good snapshot and manual CSV remain available when a provider is late or unavailable. Each recommendation keeps six separate concepts visible: independent fair value, the exact suggested bid for this roster, the competitive market, the projected winning bid, the outlier-winner band, and the stretch/absolute maximum.

The deterministic engine accounts for optimal-lineup improvement, the current player displaced, immediate weekly projection, rest-of-season/endgame tier, role certainty, upcoming-schedule grade, candidate injury/bye availability, teammate-driven opportunity, position scarcity, league size, season phase, and remaining user budget. Market priors are versioned (`off-with-their-heads-through-2026-09-30-v2`) and contain 22 preserved bid-stack observations split between the 18-team and 12-team leagues. The model exposes the next-highest competitive bid separately from the actual/outlier winner, prefers same-player history when a previously auctioned player returns, and uses Yahoo competitor FAAB balances when available. Per-player manager targets, maximums, passes, notes, and primary/backup drop ladders are authoritative over the roster-value recommendation without hiding the independent market estimate.

Yahoo source sync pages through current waivers and free agents, reads the latest drop/commissioner transactions, identifies the eliminated roster as a same-team batch of at least three recent drops, and puts that batch ahead of the rest of the available pool. Tuesday automation will not create a new report from a stale saved pool. Scheduled outcomes are persisted as created/skipped/failed and can retry through 5:00am Pacific if Yahoo releases the eliminated roster after the 1:00am attempt. Full operating instructions and the preserved lessons are in `docs/FAAB_AUTOMATION.md`.

Inputs live at `GET/PUT /api/inseason/state`; reports are created/listed/read through `/api/inseason/reports` and retain the latest 30 index entries per user/league. Source configuration and manual refresh use `/api/data-sources` and `/api/data-sources/sync`; the normalized read model is `GET /api/league-data`. Provider credentials/keys are stored in separate KV records and are not echoed back to the client. Cloudflare cron refreshes configured league sources every four hours, and also runs at both UTC hours that may correspond to Tuesday 1:00am Pacific. The FAAB path performs a timezone and idempotency check so exactly one report runs across PDT/PST. The UI generates an 18-week recurring `.ics` reminder. `/api/inseason/email` and scheduled delivery use Resend only when `RESEND_API_KEY` and `FAAB_REPORT_FROM` are configured.

### Injury status in the pickup planners

`player-status.js` decides what a status means for every sport. **Out:** `O`, `OUT`, `INJ`, `OFS`, `SUSP`, `NA`, `LTIR`, and `IR`, `IL`, `PUP` or `NFI` with any suffix. **Questionable:** `Q`, `D`, `DTD`, `GTD`. The football planner gives an out player no points this week and lowers bids for out and questionable pickups. The hockey and basketball planner gives an out player no usable games in the whole planning window and lists an out pickup as an injury watch. The exception is a basketball `O`, which Yahoo uses for one missed game and for long absences alike: those games still count and the reason says to check the return news. This is a stopgap until short absences are modelled (see FEEDBACK.md).

### Stuck-IR check

Every scheduled refresh records, for each Yahoo league it covers (football, hockey, basketball), any player who sits in an `IR`, `IR+`, `IL` or `IL+` slot but no longer qualifies for it. **It sends nothing** (emails removed 2026-12-25): leaving a player there is often the user's plan, and it only matters when a pickup is worth its drops. Plain code, no AI model, and it never changes a roster. Logic is in `ir-alerts.js`; `runIrCheck` in `worker.js` saves the result to `irCheck:<league>`, shown as `irCheck` in the admin-only `GET /api/data-sources`.

- **Deciding.** Yahoo's own eligibility decides: `eligible_positions` contains the IR-type slot only while a player qualifies. Rows keep that in `ir_eligible_positions` (null = Yahoo sent no positions), and `pos` is unchanged. An IR+/IL+ slot also accepts an IR/IL-eligible player. If nobody on the roster or in the player pool is listed as IR-eligible, Yahoo is treated as not having sent it. Missing eligibility, or eligibility that contradicts the injury status, sets `uncertain` with the reason. A player on an injury list whose eligibility Yahoo did not send is saved as `unverified`.
- **Injury status.** `status` is Yahoo's injury status, or the waiver flag (`W`/`FA`) for a healthy available player. `injury_status` is the same without that fallback. Yahoo's keeper flag (`is_keeper.status`) no longer overwrites either.
- **Not checked.** If Yahoo fails, returns no roster, or the snapshot fell back to a saved or FantasyPros roster, the result is `not_checked` with a reason. Open entries stay open.
- **Not covered:** the `NA` slot, and leagues whose profile has no Yahoo league ID.

### Dated football copies

After each scheduled refresh of a football league, `football-copies.js` saves the roster, available players and last 50 transactions to `footballCopy:<league>:<ISO time>`, only when one of them changed. `footballCopyLatest:<league>` holds the hashes it compares. A part Yahoo did not return live is saved as null and never counts as a change. Copies are not deleted automatically.

### Waiver ticket workflow

The Waiver Lab turns a report recommendation into a user-owned, per-league ticket with the following lifecycle: `draft → approved → submitted → verified`, with `not_won` and `cancelled` terminal outcomes. Tickets are created/listed at `GET/POST /api/inseason/tickets` and read/updated at `GET/PUT /api/inseason/tickets/:id`; the latest 100 are indexed per user and league in KV.

Waiver mechanics are modeled as separate facts because "waivers" is not one transaction type. `waiverProcessing` distinguishes continuous waivers, waivers that later open into free agency, and free-agency-only access. `waiverMethod` separately records FAAB, waiver priority, or no waiver cost. `waiverPriorityBehavior` distinguishes a persistent list where a successful claim moves the manager to the back from systems that reset periodically/by standings, and `zeroBidAllowed` records whether a $0 FAAB claim can be used. These settings live in the per-league in-season state and are copied into every ticket so later claim-order logic can reason from the rules that actually apply.

Each ticket retains the candidate, optional suggested drop, bid levels, waiver mechanics, deadline, team direction, draft-order rule, trigger, rationale, originating report, and snapshot timestamp. This makes an in-session recommendation reviewable after the fact rather than turning a one-off chat answer into an untraceable action. The app never submits a transaction to Yahoo, Sleeper, or FantasyPros: the manager performs the actual claim manually, refreshes the host/FantasyPros snapshot, then records `verified` only after that readback. For non-guillotine leagues, team direction and waiver mechanics intentionally default to unknown unless the league profile/source can establish them.

#### Claim-cost and speculative-add policy

The planner must price the *transaction path*, not just the player. Continuous waivers remove the "wait for free agency" option, while waivers→free agency can make passing on a claim rational when demand is low and the claim currency is valuable. A persistent waiver priority is a scarce season-long asset because a successful claim sends the manager to the back; FAAB has an explicit dollar cost; a $0 claim has low monetary cost but can still carry tie-break/priority consequences depending on the host.

A player expected to be cut again before the Sunday slate should normally receive a $0 recommendation, not a paid speculative bid, especially when the add requires temporarily dropping a kicker/defense and later spending the same roster slot to reacquire one. Small exceptions (often $1, occasionally $2) are defensible only when the contingency payoff is meaningful — for example a backup RB who could inherit a large workload before the manager must decide whether to keep him. A season-long hold or a player the manager actively wants is a different class and may justify real FAAB.

IR creates free optionality and must be evaluated before a drop is priced. An open IR slot, a rostered player expected to become IR/OUT eligible, or an expendable IR occupant can make a speculative claim effectively no-drop; those paths should be favored over burning FAAB/priority on a player likely to be churned. Claim waterfalls must be recomputed after each hypothetical success because two claims can compete for the same open slot, IR move, kicker/defense placeholder, or drop candidate.


#### Claim execution order and drop disposition

For the user's leagues, treat **bid amount as execution priority whenever claims use a dollar bid**. A $10 claim is processed before a $6 claim; the manager cannot manually promote the $6 claim ahead of it while leaving the amounts unchanged. Therefore price and preference are coupled: the planner must not output a nominal preference order that contradicts its own bids. Recommendations are sorted by descending recommended bid, with any same-dollar ordering treated only as a secondary plan order unless the host's exact tie behavior is known.

Do not confuse **lineup displacement** with **roster cut choice**. The player pushed out of the optimal starting lineup is useful information, but it is not automatically the player to drop. Roster evaluation happens first and assigns a drop disposition:
- `dead`: safe to drop outright; no meaningful reason to preserve the player on this roster.
- `replaceable`: a churn/streaming slot that should be replaced when there is a useful opportunity; K and DST may default here when no stronger league-specific reason exists.
- `conditional`: not an outright cut, but eligible to drop when the incoming player is a meaningful upgrade.
- `protected`: do not auto-cut from generic waiver logic; dropping this player requires a specific acquisition-driven case.

Unclassified players remain unresolved rather than being silently assigned a cut. Early-season reluctance to churn kickers/defenses or recent speculative draft picks is an observation to monitor, **not yet a model coefficient**.

A player that is truly `dead` can sometimes be dropped **before** entering claims. The main benefit is operational: converting one or more dead rostered players into actual open spots can dramatically reduce duplicate claim construction. Example: with two otherwise-dead roster spots and 15 candidate adds, preserving both players for branch flexibility can force roughly two alternative claim paths per candidate; dropping them first can collapse that into one ordered list filling two open spots. The planner should recommend a pre-drop only when the lost branch optionality is negligible relative to the reduction in claim complexity.

When several claims use the same drop player, they form a mutually exclusive branch: the first successful claim consumes that drop path, and later claims tied to that player should naturally fail/skip rather than cause an additional unrelated cut. Position-specific caps can create another branch rule (for example, "take at most one of these RB claims"); those caps are part of the waterfall, not independent player rankings.


#### Candidate discovery metadata

Waiver Lab separates **discovery/triage** from **valuation**. Before the projection model is trusted enough to drive the entire candidate list, the fastest reliable way to make the pool manageable is to surface the same two market-attention signals the user already uses on host apps:

1. **Roster percentage** — how broadly a player is held.
2. **Recent trend** — how quickly managers are adding/roster­ing the player now.

These are not player-value inputs by default. They answer "who deserves inspection?" rather than "who is the best player?" A low-rostered breakout with fresh injury-driven opportunity can be more valuable than a highly rostered veteran, and early Tuesday data can lag because many leagues have not processed waivers or reacted to new information yet.

The normalized available-player schema supports:
- `roster_pct`
- `roster_trend`
- `trend_metric` (e.g. `adds` or `roster_pct_delta`)
- `trend_window_hours`
- `trend_source`
- `metadata_updated_at`

Do **not** combine unlike trend metrics into one universal number without source-specific calibration. "134 Sleeper adds in 24h" and "+1.8 Yahoo ownership percentage points this week" are displayed with their source/window intact.

Source plan:
- **Yahoo:** official Fantasy API `percent_owned`; current responses include ownership value and a delta. The Waiver Lab Yahoo snapshot now requests this sub-resource for its returned waiver pool and stores the metadata on each row.
- **Sleeper:** official public trending endpoint provides recent add/drop counts with configurable `lookback_hours`; no documented global roster-percentage field should be assumed. Add-count ingestion still needs a stable Sleeper-ID mapping into the Draft Lab player identity layer.
- **ESPN:** ownership percentage/change are available through the widely used fantasy endpoints, but those endpoints are not officially supported. Treat them as an opportunistic source with health checks and fallbacks, not a contractual dependency.
- **FantasyPros:** useful for league-specific availability, waiver recommendations, rankings, injury/news context and projections; use as enrichment/fallback rather than pretending its waiver recommendation percentage is the same thing as host-platform roster/add momentum.

The interactive waiver run should explicitly refresh sources before planning. A fetch timestamp proves when Draft Lab retrieved a value, not when the provider last incorporated news, so provider projection freshness must not be inferred merely from a recent HTTP response.

#### Projection freshness and conditional opportunity

Host-platform projections are supplemental until the in-season projection layer is event-aware. They can update slowly and can blur mutually exclusive outcomes. For injury contingencies, do not treat a single blended point projection as the full decision model.

Example pattern: if a starting RB is uncertain, the true useful scenarios may be approximately:
- starter active → starter projects normally, backup remains a low-volume reserve;
- starter inactive → starter projects zero, backup inherits a large workload.

A platform may temporarily show both players at middling values while the injury is unresolved. Draft Lab should eventually model the conditional scenarios separately and attach a probability/confidence to the starter's availability, rather than blindly trusting the host's blended projection.

Projection/news requirements for the future engine:
- incorporate the latest completed game before the next waiver decision;
- incorporate material role/injury news from the last several hours;
- track source timestamp and confidence;
- retain scenario branches when an injury/role outcome is unresolved;
- prefer authoritative late information for status, while allowing earlier probabilistic assumptions for planning;
- keep market metadata (roster %, add trend) separate from the football-value projection.

For the current first version, projections remain useful context, but market discovery + roster/drop logic + current news can outrank a stale platform point projection.


#### Weekly calibration loop

The first working Waiver Lab does not need to be fully autonomous to be useful. Its immediate purpose is to produce a **reviewable candidate set and transaction hypothesis** that the user can critique against the claims they already made manually.

The report supports alternative inspection sorts:
- model recommendation order;
- market-discovery order;
- roster percentage;
- recent host-platform trend;
- ROS rank.

Market-discovery order is calculated from roster percentage plus a **source + metric-local trend percentile**. That normalization exists only to prioritize review within the current candidate pool; it is not a fantasy-value score and must not be used as a universal comparison across providers.

Each report row accepts one persistent calibration verdict: `agree`, `too_high`, `too_low`, `wrong_drop`, `would_not_claim`, or `needs_context`. Feedback is stored in the league's in-season state keyed to the report and player so future sessions can compare the model's hypothesis to the user's actual decision. The purpose is to accumulate concrete disagreement labels before adding more complexity to the ranking/bid model.

The current FantasyPros direct feed covers the user's roster/matchup and decision context but not the complete free-agent pool. Therefore the normalized snapshot tracks coverage per field (`roster`, `available`, `projections`) and never presents a partial provider as complete. Yahoo or the last saved/manual pool remains the availability authority until a supported complete FantasyPros availability feed is added.

### Strategy Lab
Compares draft paths/strategies side by side (`renderStratCards`). Rival picks
here use the same opponent model as the Draft Room, so Lab results and live
mocks don't diverge. Not available for auction-type leagues yet.

### Data
Player pool view (ADP/ECR/projection) and keeper list, plus config
export/import (JSON) as an offline backup independent of the cloud Mocks
feature. Also has a button to save the pasted player-pool CSV directly onto
the active league's cloud profile (see "League profiles").

**Keeper-adjusted round values (2026-12-30, snake keeper leagues).** A player's
value is his cost round minus the round he'd really go in this league: the
picks keepers are paid with are used up, everyone not kept fills the rest in
ADP order, and a kept player is priced with his own pick handed back. Rivals
with none ticked are assumed to keep their best 3 by that value (switch on
Teams & Keepers; off once the league's declarations are locked). Next season's
keeper-cost list shows the same figure with every team assumed.

**League draft habit in "Goes" (2026-12-31, Yahoo snake keeper leagues).**
Until the league's past drafts have been read, "Goes" is ADP only. **Read past
drafts from Yahoo** (Draft → Teams & Keepers, signed in) reads up to three past
drafts of the same size (`GET /api/yahoo/draft-history?key=`, one season per
call) and saves the result on the league as `draftLean`: for each position, the
average pick at which the league took its 1st, 2nd, 3rd… one, with keeper picks
left out and the rest renumbered. "Goes" then mixes positions that way; players
of one position stay in ADP order, and ADP and ECR are not changed. Past the
most ever taken at a position, ADP decides. No player goes more than a round
later than ADP has him, so a position whose best players were usually kept is
not pushed down when they are not.

A switch turns it off (remembered in the browser), and **What it changes compared
with ADP only** shows QB/RB/WR/TE gone by the end of rounds 2, 4, 6, 9 and 12
(each cell: past drafts · this board · ADP only) and every rostered player who changes
round. It affects keeper values, assumed rival keepers and mock rivals (see
"Opponent model"). The line beside the switch says how many picks and keeper picks
were read from each season. Code: `public/draft-lean.js`.

**Next season's "Goes" uses the early 2027 estimate (the user, 2026-12-31).**
August's ADP knows nothing of the season since. In **Show next season's keeper
costs** for a football snake league, each position keeps its places on the board
and its players fill them in the estimate's order
(`public/next-season-prices.js`: the middle of the range; the 1QB table, or the
superflex one for a superflex league). Players it does not cover follow in ADP
order; kickers and defences are unchanged. The mix of positions still follows the
league's past drafts when read, else ADP. It lapses with the estimate, back to
ADP. The current season's "Goes" is unchanged.

**AEO keeper habits (2026-12-31).** When likely keepers are picked (assumed
rivals and **Auto-assign**), a running back counts 2 rounds more than his value,
and a tight end worth under 6 rounds counts 2 less. The value shown is not
changed. It applies to AEO, copies included (the one league with a keeper-season
limit), follows the same switch, and the panel lists who it puts in and takes out.
**No one in AEO keeps a kicker or a defence** (the user, 2026-12-31): none is
assumed kept, on the screen or in trade and waiver advice, whether the switch is
on or off, and they show no keeper value (`KeeperRules.neverKept`).
**Balancing RB and WR is not a rule** (the user, 2026-12-31). Teams tend to
balance, but nothing forces it: "Goes" gets the mix of positions from the past
drafts, and mock rivals weigh what their roster still needs ("Opponent model").
Model such habits by matching observed behaviour, never as "a team must". Not
modelled: trading for better keepers.

**Keeper cost/value**: a dedicated table, every currently-kept player
league-wide with owner, position, cost round, ADP round, the round he'd go
here, and surplus value (cost round − that round; positive = a bargain),
sorted best value first — the same `keepValue()` math Teams & Keepers shows
inline per-team, surfaced as its own cross-league view. Only shown for
classic round-cost keeper leagues (`leagueType==='keeper' &&
keeperCostType==='round'`) — not meaningful for dynasty (no cost round),
dollar-cost auction keepers, or redraft/guillotine/bestball (no keepers).

### Commish
Per-league membership tracking, separate from the fantasy-roster concerns
of Teams & Keepers: one row per owner — returning next year (yes/no/
unsure), dues owed and paid (in dollars), contact info, and free-text notes.
Auto-saves to the cloud (`GET/PUT /api/commish`), scoped per league like
everything else, with the same rolling 30-snapshot backup pattern as
`/api/setup`/`/api/leagues` (`GET/POST /api/commish/history|restore`; its
own KV entity, `commish:<league>`, kept separate from `/api/setup` on
purpose so a keeper/trade backup or restore never touches membership data
and vice versa) — the API exists but there's no restore panel in the
Commish tab UI yet, unlike Trades'/Leagues'. Hidden entirely in guest mode.

### Leagues
Create, edit, or delete league profiles — see "League profiles" below.

## Opponent model

How simulated rivals pick, used by both the Draft Room and the Strategy Lab.

Each rival scores a consideration set (the top 40 available by ADP — nobody
scans the whole board) and takes the highest scorer:

```
score = −ADP                       // ADP is the backbone
      + 26 × needScore(pos)        // roster need
      −  8 × biasFor(owner, pos)   // per-owner tendency, if enabled
      − 90 if K/DST before round 14
      ± noise-slider jitter
```

**The league's draft habit (2027-01-02).** When a snake league's past drafts
have been read and its switch is on ("League draft habit"), "ADP" in the score,
the top 40 and the "likely gone before your pick" cue are instead the player's
place in that league's mix of positions, among everyone not kept, counted from
the start of the draft. Need and owner tendencies still apply, so nothing is
forced: a team keeping two running backs rarely takes two more early. The Draft
Room says when this is on.

**`needScore`** answers "how badly does this team need another of this
position?" — `1` while a starting slot is unfilled, `0.6` if it can still fill
FLEX, `0.15` for ordinary bench depth, and `−1` once the team is at its depth
cap (starters + 3 for RB/WR, starters + 1 for everyone else).

A position at its depth cap is **vetoed outright**, not merely penalized, so
no tendency bias — however strong — makes a team stockpile a 4th QB. The veto
falls back to the full candidate list only when every option is capped, which
is what produces plausible scavenging in the final rounds.

### Owner tendencies

Draft Wizard's Draft Intel mines 5 years of synced league history. We don't
need that: it's the same 12 owners every year and their habits are known, so
tendencies are hand-set instead. On **Teams & Keepers**, each rival owner has
an enable checkbox and a bias per position (QB/RB/WR/TE, range −3 to +3;
positive = reaches, negative = fades). Unchecked owners draft on value and
roster need alone. Biases persist in saved config and in exported JSON.

## Draft order

Part of each league's profile (`ownerSlot`, e.g.
`{Robert:1,Edward:2,...,Hovo:6,...}`) — editable from the **Leagues** tab's
owner/slot editor, no code change or redeploy needed. See "League profiles".

## League profiles

The app serves multiple leagues from one deployment. A league profile bundles
everything that used to be hardcoded — team count, scoring label, draft type
(snake/linear/auction — linear keeps the same team order every round, no
snaking; the draft engine only needs `overall()`/`slotForOverall()`/
`posInRound()` to know the difference, so trades/board/Strategy Lab all work
unchanged), superflex flag, starting lineup + flex eligibility, max
keepers, keeper-cost type (round/dollar), draft/keeper dates, owners, draft
order (`ownerSlot`), locked/known keepers, the roster data (`rostersRaw`,
pipe-delimited `owner|player|drafted_round|keeper_round`), and the player
pool CSV (`playersCsv`), plus a `seasonEndDate` (when this fantasy
league's own regular season ends — not necessarily the real sport's — used
by Lineup Budget to cap a player's remaining real schedule at the right
boundary) and a `mock` flag marking a practice/mock league with no real
stakes. A mock league is hidden from the header's league switcher by
default; a "Mocks" toggle there (a per-browser preference, not synced)
shows them in a separate `<optgroup>`, kept visually apart from real
leagues rather than mixed into one flat list. The league currently active
never disappears from the switcher, even if it's a mock one and the
toggle is off.

**League type** (`leagueType`, separate from `draftType`): `keeper` (default)
— today's model, pick up to `maxKeepers` at a per-player cost round, opt-in
via checkboxes on Teams & Keepers. `redraft` — no keepers at all; the keeper
UI on Teams & Keepers is hidden. `dynasty` — the opposite of opt-in: every
rostered player is assumed kept with no cost round, shown pre-checked on
Teams & Keepers, and unchecking one cuts them back to the draft pool
(tracked in `cutPlayers`, separate from classic keepers' `assigned`). Dynasty
keepers don't occupy a slot on the draft board the way classic keepers do —
there's no "cost round" to place them at — so they're excluded from the
incoming draft's `picks[]`/board entirely and merged back in for display by
`rosterOf()` reading the roster data directly. This matters for the two
Sleeper-imported dynasty leagues and MFL-imported leagues like "NCAA Power 5
Football" (dynasty) vs. "NFL Promotion & Relegation" (redraft).
`guillotine` and `bestball` also exist as selectable values, currently
treated identically to `redraft` (no keeper concept) — they're categorized
so those leagues can exist and run ordinary mock drafts, but what should
actually differentiate them (how players get ranked/valued for that format)
needs the league-aware custom rankings/projections engine, which isn't
built yet (see `FEEDBACK.md`).

Profiles live in KV (`league:<id>`), fetched via `GET /api/leagues` on boot.
The **Leagues** tab is full CRUD: create a new league, edit any field on an
existing one (including pasting in roster/player CSVs), or delete a league
(refused for `aeo-keepers` — the one with real, currently-in-use data). A
header dropdown switches the active league; `/api/*` routes take a `?league=`
param so setup/trades/mocks/backups are all scoped per league. AEO-Keepers'
hardcoded values remain in the code as an offline/first-run fallback (this
app still works if the API is unreachable, or the very first time it's ever
booted against an empty KV store) but the cloud copy is authoritative once
it exists.

**Backup history**: every save to a league profile keeps a rolling 30-snapshot
history (`GET/POST /api/leagues/:id/history|restore`), restorable from a
panel in the Leagues tab — the same pattern `/api/setup` already had for
keepers/trades. This exists because an import can otherwise silently
overwrite the wrong league (see FEEDBACK.md, 2026-08-24 incident): **Sleeper
import always targets a new league**, never whatever league happens to be
selected in the form — `editingLeagueId` is explicitly cleared before an
import runs, so Save can only create, never silently overwrite.

**Sleeper import**: paste a public Sleeper league ID into the Leagues tab to
pull that league's owners and current rosters into the edit form for review.
Sleeper doesn't expose ADP/ECR/projections or a reliable draft-type/superflex
flag, so those aren't guessed. It does report the league type (redraft, keeper
or dynasty), which is filled in with the owners and rosters; nothing saves until
you review the form and click Save, same as manual entry.

**Fantrax import**: paste a Fantrax league ID to pull owners and rosters via
Fantrax's `fxea` external API — no login, no OAuth, and no app-approval queue, which
is what makes it a more dependable integration target than Yahoo. Unlike Sleeper and
MFL it does report draft type and roster size, so those are filled in too. Two
details the importer has to handle: Fantrax answers **HTTP 200 with an `error`
object** when a league ID is wrong, so the body is the only failure signal; and two
franchises may share a display name, which would merge two rosters into one under
the app's name-keyed roster model, so duplicates are suffixed. Its roster endpoint
carries no drafted round or keeper flag, so players import as FA/NONE and any that
the league's player dictionary doesn't name keep their Fantrax id (counted in the
import note) rather than silently vanishing. Review-before-save, same as the others.

**MFL import**: same idea, for MyFantasyLeague.com — paste a league ID (and
year, defaults to the current one) to pull owners/rosters via MFL's public
export API (no OAuth needed). MFL doesn't expose ADP/ECR/projections, a
draft-type/superflex flag, or a keeper flag either, so imported rosters land
as FA/NONE for you to set on Teams & Keepers after saving — same
review-before-save policy as Sleeper import.

**Divisioned/conference leagues**: some MFL leagues run several
independently-drafted divisions or conferences under one umbrella (an
English-football-style promotion/relegation league with Premier
League/Championship/League One divisions; a big multi-conference dynasty
with SEC/ACC/Big Ten-style conferences). Each division shares the same NFL
player pool but only has unique rosters *within* itself — the same real
player can legitimately be owned by one team in every division. Importing
all divisions at once would collide under this app's name-keyed roster
model, so when `GET /api/import/mfl/:id` detects more than one
division/conference it returns a picker (`needsDivision`, a `divisions`
list) instead of guessing; the Leagues tab shows a dropdown for it.
Re-requesting with `&division=<id>` imports just that division's teams as
an ordinary league profile, same as any non-divisioned league from there
on — no separate in-app "conference" concept, no promotion/relegation
movement between seasons modeled (that's a future season's problem, not
this one's).


### Live links and duplicate copies (added 2026-12-31)

The Leagues tab labels every profile with its live source (Sleeper, Yahoo,
Fantrax) or "not linked", and shows the selected Sleeper league's ID. When one
linked profile and one or more unlinked profiles have the same name (ignoring
"[...]" and "$" amounts) and sport, a **Remove unlinked copies** button copies the
hand-made settings (type, draft type, rounds, roster and IR spots, starters,
flex, scoring label, draft date) to the linked profile and deletes the copies,
with their saved draft setup and mocks. A copy holding members or dues is kept.
Code: `public/league-links.js`.

A Sleeper-linked NFL profile is refreshed by the scheduled in-season sync with no
further switch (`enabled: false` in its source config turns it off).

## Cross-league retention, IR, and auction-keeper rules

These are domain rules for the league-aware rankings/keeper engine, separate from the existing draft-room mechanics.

### League-type semantics

- **Redraft**: no player-retention element across seasons; the player pool is effectively a fresh start for the incoming draft. Draft capital/budget usually resets as well, but that is not required by the definition.
- **Dynasty**: retained players have no explicit keeper price beyond using a roster slot. A dynasty league may still cap the roster/number retained; the defining point is that keeping a player does not consume a draft round, auction dollars, or another retention-specific resource.
- **Keeper**: retaining a player consumes an explicit resource beyond the roster slot (draft pick/round, auction budget, etc.). The keeper count may be capped or effectively unlimited; the cost, not the number retained, is the main distinction from dynasty for this system.

### IR-aware draft value

IR capacity changes **ranking/decision value**, not the player's underlying projection. The league-aware rankings engine should therefore apply an IR-capacity modifier to injury-risk and currently-injured profiles:

- **0 IR**: strongest downgrade; avoid carrying injury risk when possible because every unavailable player consumes a normal roster slot.
- **1 IR**: injury remains a meaningful negative, but the roster can absorb one unavailable player.
- **2+ IR**: tolerate more injury risk and lean further into discounted injured players than in a baseline league.

This is intentionally a value/ranking overlay. Do not inflate projected games, points, efficiency, or other player-level projections because a league has more IR slots.

### Fantastic Keeper Auction — confirmed 2026 profile

- Yahoo league **835427**, 14 teams, full-PPR H2H, 6-point passing TDs.
- **16 draftable roster spots + 2 IR**. The IR spots do **not** count against preseason keeper/budget accounting. Starting lineup: QB, 2 WR, 2 RB, TE, 2 W/R/T, DEF; 7 bench.
- **$200 auction budget**; effectively unlimited keepers subject to the 16 draftable slots and budget.
- Every unfilled draftable roster slot must reserve at least **$1**. Example: 5 keepers costing $60 leave $140 for 11 open slots, so the maximum legal first bid is $130.
- Keeper salary is **prior auction/acquisition price + $1**. A kept salary becomes the next year's assumed prior price, so the player escalates another $1 each year.
- Drafted-player cost provenance survives trades, drops, waivers, and reacquisition; those transactions do **not** reset cost.
- An undrafted/free-agent player has a **$1 prior price**, so the first keeper salary is **$2**.
- Keeper deadline: **Sunday, August 30, 2026 at 12:00am PDT** (the Saturday-night boundary). Draft: **Monday, September 7, 2026 at 7:00pm PDT**; Yahoo lists the league's draft format as Offline Draft.
- 2026 authoritative keeper-eligible roster/cost source: Google Sheet **Fantastic Football Auction Keeper League Tracker 2026**. Those costs were manually reconstructed from 2025 end-of-season rosters plus 2025 auction results and already include the +$1 escalation. Draft Lab should consume the calculated 2026 costs rather than re-derive 2025 history this season.
- The finalized 2026 declaration is versioned as `fantastic-2026-final-2026-08-31`: 106 keepers, $1,454 committed, $1,346 remaining, and 118 open draftable slots. The profile retains stable manager keys but separately stores current Yahoo team display names and the 1–14 nomination order. Final records and validated per-team totals are documented in `docs/FANTASTIC_2026.md`.
- Built-in final keeper data is the first-run/mock baseline. Setup, config, and saved-mock payloads carry the keeper-data revision; a stale revision may retain independent tendencies/trades/queue state but must not restore pre-deadline keeper selections or draft sales into the final pool.
- Hovo auction guidance distinguishes **Market $**, intrinsic value, preferred **Target $**, roster-fit max, and optional break-glass max. The current portfolio preference and player/QB2/DEF ceilings live in `FANTASTIC_2026_STRATEGY` and are summarized in `docs/FANTASTIC_2026.md`.

### AEOK Auction League — confirmed 2026 profile

- Yahoo league **868349**, 12 teams, full-PPR H2H, **Superflex**, Live Salary Cap Draft.
- Draft: **Tuesday, September 8, 2026 at 9:00pm PDT**; $200 budget; 30-second nomination / 20-second bid timers. Keeper deadline: **Tuesday, September 8, 2026 at 12:00am PDT**.
- **18 draftable roster spots + 2 IR**. Starting lineup: QB, 2 WR, 2 RB, TE, 2 W/R/T, Q/W/R/T; 9 bench. No K/DEF slot.
- Uses the same $200-budget, $1-per-open-slot reserve, effectively unlimited keeper count, annual **prior price + $1** escalation, and persistent drafted-player cost provenance as Fantastic.
- Special case: an **undrafted QB** has a $5 assumed prior price and therefore costs **$6** to keep the first time. Other undrafted players use the normal $1 → $2 rule.
- Scoring includes 4-point pass TDs, -1 INT, +2 at 350 passing yards, +2 at 100 rushing/receiving yards, +2 for 40+ yard completions/runs/receptions, and 0.5 per rushing first down.
- 2026 authoritative keeper-eligible roster/cost source: Google Sheet **AEOK Auction League Tracker 2026**. Use the individual manager-tab calculated costs: its hidden consolidated `Rosters` tab preserves raw $2 entries for some undrafted QBs, while the manager tabs correctly apply the league's $6 QB keeper rule.

## Target feature set (Draft Wizard baseline)

FantasyPros' **Draft Wizard** is the agreed working baseline for where this
app is headed — the look, feel, and capability bar. This is not a clone: it
stays custom to this 12-team keeper league (real owner names, real rosters,
our keeper rules). Researched 2026-08-20; individual items are tracked as 🆕
entries in `FEEDBACK.md`.

### What Draft Wizard does, and where we stand

| Draft Wizard capability | What it does | Our status |
|---|---|---|
| **Mock Draft Simulator** | Fast mocks vs simulated opponents, no waiting between picks | ✅ Have it — Draft Room |
| **Keeper support** | Enter keepers per team with the round each costs; mocks account for them | ✅ Have it, and ours is more specific (real rosters + locked keepers) |
| **Opponent pick logic** | Weighs rankings + team needs + positional scarcity; Basic vs Advanced modes | ✅ Have it — ADP, roster need and per-owner tendencies (see "Opponent model"); no Basic/Advanced modes |
| **Draft Intel** | Analyzes leaguemates' past drafts for tendencies; toggle per team into mocks | ⚠️ Partial — per-owner tendencies are set by hand; "Goes" can learn how the league drafts by position, not owner by owner |
| **Player queue** | Shortlist of targets, surfaced when you're on the clock | ✅ Have it — queued players are starred when likely gone |
| **Tiers** | Tier breaks in rankings + "players left in tier" counter that reddens | ✅ Have it — tier breaks with an "N left" count in Best Available |
| **Draft Analyzer** | Post-draft grade, projected standings, positional ranks, strengths/weaknesses, steals & reaches | ✅ Mostly — grades, order by value, positional ranks, steals & reaches; snake only |
| **Redo / restart from any pick** | Branch a mock from an earlier point to test alternatives | ✅ Have it — click a filled board cell to rewind there |
| **Cheat Sheet Creator** | Import/blend rankings from any source, drag-drop reorder, custom tiers | ⚠️ Partial — Data tab imports a CSV; no reordering or blending UI |
| **Strategy comparison** | — (not a distinct DW tool) | ✅ Ours already exceeds this — Strategy Lab compares draft paths over N sims |

### Design direction

Draft Wizard's during-draft screen is dense and information-forward: best
available on the left with per-player value context, your roster and needs
alongside, the board underneath, and always-visible "what should I do right
now" guidance. Our Draft Room is already shaped this way — the gap is mostly
in the *decision support* (tiers, queue, scarcity/run signals, need-aware
opponents) and the *after-action review* (grade, steals/reaches, projected
finish), not in the overall layout.

### Deliberately out of scope

- Live-draft sync with ESPN/MFL (Yahoo, Sleeper, and Fantrax (auction + snake/linear, with
  3rd-round reversal support via `reversalRound` / full-order detection) now
  have an admin-only live-draft
  polling MVP via `/api/{yahoo,sleeper,fantrax}/live-draft`, `sleeper-draft.js`,
  `fantrax-draft.js`, and `public/live-draft-sync.js`; live responses are not
  yet verified against active drafts; Fantrax single-league keys are live in KV per PR #134, though `getDraftResults`/`getDraftPicks` shapes are not yet live-verified). Note:
  Yahoo only exposes completed sales/picks (no current nomination or live bid);
  manual `pickOwnerOverride` trades take precedence over the platform and are
  shown as pending until the platform matches; slotted keepers reserve their
  pick slot (`keeper: true`) and unslotted pre-draft keepers live in
  `SYNCED_KEEPERS` so rosters display them and the pool hides them before the
  draft starts.
- Advanced auction realism beyond the current MVP — exact nomination-order
  strategy, live bid-timer behavior, price-enforcement against a real Yahoo
  room, and calibrated custom auction values still depend on future ranking /
  projection / live-draft work. The core salary-cap mock room itself is built.
- Accounts, subscriptions, tiers of access — personal tool.

## Guest mode

`?guest=1` on the app URL gives a read-only, single-league, Draft-Room-only
view for sharing with someone who shouldn't see (or touch) anything else —
locked to AEO-Keepers, every other nav tab hidden, and their `<section>`s
removed from the DOM entirely at boot rather than just CSS-hidden, so
inspecting the page doesn't leak trades/keepers/other leagues either. Picks,
undo, and the queue all still work locally for a live demo feel, but
`saveSetup()` is a no-op in guest mode so nothing a guest does ever reaches
the cloud or touches the real setup data. This is a UI-level restriction, not
a real auth boundary — someone hitting the API directly from devtools isn't
blocked — which is an accepted tradeoff for "show a friend," not a security
posture for a hostile viewer.

## Deployment

See `CLAUDE.md` for the Worker/KV architecture — not a feature spec concern,
kept there to avoid duplication.

# NHL/NBA schedule-aware Waiver Lab (2026-10-11)

NHL and NBA reports use a schedule planner instead of the NFL guillotine pricing engine. Sunday defaults to the upcoming Monday–Sunday; weekdays default to the remaining local Pacific week. Users can choose either window or a custom range (up to 21 days).

The report first fits the roster into the league’s positional starter slots for each day, using supplied lineup_priority, per-game points, then ROS rank as fallback. Multi-position players can be reassigned but never counted twice. NHL F/D/G and NBA PG/SG/SF/PF/C/G/F/UTIL slots are supported. Points rates use supplied fppg or the embedded raw-stat projection rescored through league scoring and divided by projected games. These remain the existing projection inputs, not fresh news-aware forecasts.

Only explicitly dead, replaceable or conditional roster players appear as drop candidates, sorted by fewest usable starts. Protected/unclassified players are never automatic cuts. Conditional cuts require the incoming player’s supplied ROS rank to be better. The add/drop simulation recomputes the full roster and reports candidate usable dates, net starting games and net points when both rosters have complete points inputs. Open roster capacity needs no drop. Each candidate is an independent alternative, not a simultaneous claim plan; rerun after a successful add.

Continuous waivers require a first scoring date after host processing/lineup locks (global acquisitionsActiveFrom or per-player available_from). Games before that date do not count for the incoming player; outgoing players retain those earlier games. The league’s submission deadline is separate. Known zero acquisitions remaining blocks claims; an unknown weekly add balance is flagged. NHL/NBA FAAB bids are entered manually, not copied from NFL calibration. Tickets preserve the planning range, effective date and usable dates.

Weekly lineups select one roster for the whole period rather than cycling by day. Current locked lineups are not inferred, so weekly tickets require a next-week plan and acquisition by the period start. Lock-In/Best Ball are explicitly unsupported by this planner. Category/Roto reports are usable-game opportunity reports; matchup category needs, goalie minimums, rate-stat effects and season games caps still require review. NHL goalie team games are shown as schedule context only; explicit start_dates are required for usable goalie starts. IR/IL and out statuses exclude current playing opportunity, without inventing a recovery date.

Schedules use the NHL regular-season API and the shared `BALLDONTLIE` NBA adapter (reading the canonical 24h KV season snapshot when available, or fetching just the requested window with 6h freshness and last-known-good fallback, excluding postseason, postponed/canceled/abandoned games, and the Cup championship). A manual date,team CSV fallback requires every date, with blank-team rows for off days. Incomplete/failed feeds with no last-known-good cache stop report creation rather than producing a zero-game ranking.

Optional per-league sportsScheduleEnabled runs a fresh Sunday 9am Pacific report; the former Tuesday schedule checkbox is not inherited. Sunday cron covers both DST offsets, with local-time gating and daily idempotency. Existing NFL Tuesday guillotine processing remains unchanged. On-demand remaining-week calculation is available from the same tab. Calendar exports use Sunday planning for NHL/NBA and Tuesday for NFL. This feature creates reports/draft tickets and does not submit host transactions.

# Roster-first waiver refinement (2026-10-11)

Schedule planner version 2 defaults to Sunday claims for the upcoming Monday–Sunday, including the current Monday when opened after midnight. Remaining-week/custom windows remain explicit options. Sunday effective dates default to that Monday; the host cutoff still requires review. Older saved reports are labeled for recalculation.

Candidate usable-game counts are computed from positional lineup fit even when there is no permitted cut; `netGames` is null and the transaction remains unresolved until a drop/open roster slot exists. Unknown goalie starts are null, not false zeros. Yahoo sync retains its eligible_positions list instead of only display_position. Daily reports expose assignments and the full roster's date-by-date start/bench status; roster hold/drop dispositions are editable in the report.

For Yahoo NHL 135526, manager-confirmed defaults protect Stone, Seider, Karlsson, Theodore, Forsberg, Matthews, Kucherov and Gibson. Gibson is a team-specific goalie-depth hold, not a universal player classification. Thomas Novak, Egor Chinakhov and Josh Doan default to schedule-dependent replacement candidates. Explicit per-league rosterPreferences can change those defaults. IR/IL occupants remain protected from streaming cuts and do not consume an active-lineup slot.

Guaranteed starts, contingent bench games and their dates are separate. Contingent games carry provisional 0.1 option credit; this does not inflate guaranteed starts or points. One-slot streamer ranking adds a provisional 0.15 preference per usable Monday/Tuesday game. The weekly acquisition budget shows initial versus follow-up adds for the selected number of streaming slots, with an explicit assumption when the remaining balance is unknown. Keeping an already-rostered Monday streamer costs no add; next-leg alternatives can preserve its early game and replace it afterward for one add. These alternatives are mutually competing, not a complete executable weekly claim chain; host deadlines and recalc remain necessary.

Targets are grouped into schedule-independent long-term adds, schedule streamers, longer-term watch targets, injured/IR watch, and excluded pickups. Manager targetPreferences override the provisional high-ownership/established-value core heuristic (95% ownership, pool ROS rank ≤60 and ADP ≤75). Ownership alone does not designate a core add. Long-term priority can remain relevant with zero immediate starts but still needs a legal roster path. Crosby has a season-scoped explicit manager preference; this is not a claim that rebound, current line assignment or shooting regression was modeled.

Q/DTD players are assumed to play. Definite OUT/IR players are not immediate streaming adds. Reviewed, confirmed season-ending evidence excludes a player regardless of stale ownership/ranks or target preference. Shesterkin's 2026–27 exclusion has NHL.com evidence and a checked date; contexts expire by season and can receive newer per-league playerContext entries. Other targets explicitly show when recent injury news was not independently checked. This is reviewed context plus host statuses, not an automated complete NHL news feed. Temporary injuries remain in a separate longer-term/IR watch lane with return-news/capacity review.

Later valuation work: league/team-specific ROS value, line/PP deployment, ice time, shot volume, shooting percentage versus a stabilized baseline, confirmed recovery dates, joint multi-slot streaming sequences and acquisition-budget optimization.

# Decision reasoning reference (2026-10-11)

`docs/WAIVER_DECISION_LOGIC.md` preserves the manager's reusable rationale and counterfactual acceptance cases. Named hold/drop examples are temporary supervised labels. Future valuation must distinguish intrinsic ROS value from team holding value, account for positional shortage and reliable goalie volume, and reevaluate conditional holds as injured teammates return. The existing confirmed-season-out exclusion is player-independent; tests include previously unknown 99%-owned core targets plus a temporary IR case. Dynamic value/role protection and comprehensive news ingestion are not yet implemented and must not be presented as learned behavior.



## Yahoo NHL live waiver snapshot export (November 2026)

In-season → Waiver Lab → League data sources shows **Yahoo NHL: verified live waiver snapshot** for a selected Yahoo hockey league. It reuses the existing private Yahoo OAuth grant; no parallel token store, claim write API, or new provider credentials. The owner clicks **Refresh live Yahoo + prepare export**, then **Copy JSON** or **Download JSON** to share current league information with the fantasy assistant.

- `POST /api/yahoo/hockey-waiver-export?league=<draft-lab-id>` performs a Yahoo refresh and returns a versioned, read-only JSON document. A `GET` returns only the previous cached export with an explicit `cached=true` and `freshForCurrentRequest=false`; GET never refreshes silently.
- The export includes the Yahoo league key, scoring type, exact stat categories and point modifiers, roster positions, waiver rule fields, user's identified team, current roster with selected Yahoo positions, available waiver and free-agent player lists with availability status, own/competitor FAAB balances if exposed, source timestamps, and pool coverage warnings.
- NHL pools request up to 200 waiver-eligible and 200 free-agent players, ordered by Yahoo ownership, with a visible truncation warning at the cap. This is a candidate discovery pool, **not guaranteed complete**. Waiver eligibility/injury flags, roster/player positions, and source freshness must be kept distinct.
- Do **not** issue a live export when Yahoo fails or either roster or pool is a historical fallback; return an error instead. A cached export is marked cached and must not be presented as a new read.
- The route requires admin permissions and enabled authentication (Google accounts or `AUTH_TOKEN`). Tokens and Yahoo OAuth credentials are never included in the export; the export is not anonymously link-shared.
- This is a private export handoff for ChatGPT. The current ChatGPT conversation does **not** automatically acquire app-session cookies, so using the result here still requires pasting/uploading the copied JSON or an explicit separately authorized connector. Never put private league payloads into the public GitHub repository.
- It **does not** establish how many weekly adds remain, read pending claims/future-day lineups, execute add/drop transactions, or prove projected goalie starts. Those require separate verified data or manager review before final waiver submission.


## ChatGPT direct Yahoo NHL roster and waiver access (2026-11-30)

The existing private Draft Lab MCP server at `/mcp` now supports **scoped, read-only roster access** in addition to pending trades. It reuses the **same Yahoo OAuth credentials** already held by Draft Lab. Google sign-in and an explicit ChatGPT OAuth consent remain mandatory; the user must reauthorize to grant the new scope. No Yahoo API tokens are disclosed to ChatGPT.

### MCP OAuth scopes and tools

- `trades:read`: `list_yahoo_leagues`, `get_pending_trades`. Older trade-only tokens remain valid for trades but **cannot** call the hockey tool.
- `rosters:read`: `list_yahoo_leagues`, `get_yahoo_hockey_snapshot`. Hockey-only tokens cannot read pending trades.
- Tokens with both scopes see all three read-only tools. The official ChatGPT OAuth client remains the sole permitted client; authorization/refresh retain the scopes actually consented. No write methods are exposed.

Call `get_yahoo_hockey_snapshot({league:"public-points-league-1",view:"roster"})` for a fresh Yahoo NHL roster and actual scoring/roster rules, or `view:"waivers"` for the roster plus available players. League slugs can be discovered with `list_yahoo_leagues`; the other Yahoo prize examples are `public-points-league-2` and `yahoo-prize-cat-3175`. The default `refresh:true` **always** requests a live Yahoo snapshot and fails on Yahoo errors; `refresh:false` returns an explicitly marked cached export, never a silently substituted current roster. Waiver player output supports `available_status` (`all`, `W`, `FA`), `offset`, and `limit` (max 200) for manageable assistant calls. Yahoo discovery itself caps each status at 200, with truncation flags and source timestamps.

The tool is read-only: no add/drop transaction, trade execution or lineup writes. It does not assert which queued claims are already submitted, remaining weekly acquisitions or confirmed goalie starts. After any transaction, validate the updated roster and next 2–3 days of lineups directly in Yahoo.

The private ChatGPT plugin previously named `aeo-draft-lab-trades` should be updated (not cloned) to request both scopes, expose a hockey-waiver skill and explain required reauthorization. Repository code deployment and plugin release are separate; verify both independently.

## Injury status log (added 2026-12-25)

A quiet record of when Yahoo changes a player's injury status. It measures how
quickly Yahoo updates; it never sends an alert and has no screen in the app.

- **When:** :05, :20, :35 and :50, from 5:05am to 11:50pm Pacific. Nothing overnight.
- **Who:** every player on the connected Yahoo account's NBA and NHL teams, read in
  one request. A player on several teams counts once.
- **What it keeps:** each change of status or injury note, with the time it was
  first seen and the time of the last check before it, so the change happened between
  the two. Three weeks of changes, at most 2,000. A pickup, a drop or the first
  read is not a change.
- **Failures:** a failed read, or a sport that suddenly comes back empty, is counted
  and leaves the last statuses alone. The next change then shows a wider window.
- **Where:** `injury-log.js`, saved under the `injuryLog` key, read by the admin at
  `GET /api/injury-log`. Its schedule in `wrangler.toml` must match
  `INJURY_LOG_CRON`; it runs alone, without the four-hour league refresh.

## In-season coverage ledger & Yahoo settings diff (P1 Step 1, added 2026-12-26)

A fail-closed per-league safety ledger implementing the canonical 5-state
coverage contract from `docs/IN_SEASON_OPERATIONS_ROADMAP.md` (`VERIFIED_SAFE`,
`ACTION_REQUIRED`, `PARTIAL`, `UNVERIFIED`, `ERROR`).

- **Confirmed pilot leagues:** `yahoo-exhibit-10` (NBA H2H Cat),
  `yahoo-prize-cat-3175` (NHL H2H Cat), and `fantastic-auction` (NFL).
- **Fail-closed semantics (`coverage-ledger.js`):** failed reads yield `ERROR`;
  missing snapshots, stale reads (>60m), FantasyPros-only fallbacks, missing
  `roster_slot`, or unsupported platforms yield `UNVERIFIED`; live Yahoo reads
  missing a multi-day lineup audit, transaction diff, or settings baseline
  truthfully yield `PARTIAL` (never `VERIFIED_SAFE`). Deliberate Yahoo stuck-IR
  remains an advisory rather than a noisy urgent alert.
- **Per-league IL eligibility & commissioner settings change detection:**
  `refreshLeagueSettingsSnapshot()` snapshots `league/{key}/settings` at most
  once every 24 hours (or on demand via `refreshSettings=1`) under
  `leagueSettingsSnapshot:<leagueId>`, extracting IL/IR slot rules, flexible IL
  status keys, roster slots, scoring categories/modifiers, waiver/trade rules,
  and season dates while ignoring volatile fields (`current_week`). Any
  commissioner edit between snapshots triggers `commissioner_settings_changed`
  (`ACTION_REQUIRED`) until reviewed and acknowledged via
  `POST /api/inseason/coverage/ack-settings?league=<id>`.
- **KV write protection:** `coverage:<leagueId>`, `txnScan:<leagueId>`, and
  `lineupAudit:<leagueId>` are content-hashed excluding volatile poll
  timestamps; unchanged 4-hour refreshes skip `kv.put`.
- **Cross-sport transaction diff (`transaction-diff.js`, P1 Step 2):**
  `runTransactionScan()` polls Yahoo `add,drop,trade,commish` transactions for
  pilot/opted-in leagues, establishes a quiet baseline on first run, and on
  subsequent runs tracks my roster moves (`requiresLineupReaudit`), league-wide
  newly dropped players, FAAB/waiver outcomes, and commissioner transactions.
- **Multi-day & post-acquisition lineup audit (`lineup-audit.js`, P1 Step 3):**
  `runLineupAudit()` fetches Yahoo dated rosters (`team/{key}/roster;date=...`)
  for today + next 2 days on daily NBA/NHL leagues (using `cdn.nba.com` /
  `api-web.nhle.com` rolling schedules via `fetchGameSchedule`, zero ESPN calls)
  and current week on NFL. Detects empty starter slots, confirmed `OUT`/`INJ`
  starters with healthy playing bench replacements (never `Q`/`GTD` alone),
  idle daily starters, bye-week NFL starters, newly acquired players stranded
  on `BN`, post-transaction lineup resets against previously saved future
  lineups, and dropped players still listed in active slots—while keeping
  deliberate healthy IL stashes quiet. Fails closed (`PARTIAL`) if any date's
  schedule is unresolved.
- **Admin routes:** `GET /api/inseason/coverage` (consolidated summary across
  stored + pilot leagues, or single-league `?league=<id>` with optional
  `&refreshSettings=1` and/or `&runAudit=1`),
  `POST /api/inseason/coverage/ack-settings?league=<id>`,
  `POST /api/inseason/coverage/il-rules?league=<id>`,
  `GET /api/inseason/briefing` (P2 5-minute consolidated briefing + voice-ready
  `textSummary` backed by `daily-briefing.js`), and
  `GET`/`POST /api/inseason/coverage/false-negatives?league=<id>` (pilot
  false-negative log, KV `falseNegatives:<leagueId>`).
- **Indirect IL-rule drift detection:** when `manualIlEligibleStatuses` is set
  for a league and Yahoo returns per-player `ir_eligible_positions` flags,
  `detectIlRuleDrift()` flags any player whose live Yahoo IL eligibility
  contradicts the manual status list (`il_rule_drift_detected` advisory).
- **Read-only tool API (`/api/tools/*`, Assistant Architecture P1):**
  admin-gated JSON endpoints returning `{ tool, leagueId, provenance, data }`:
  `GET /api/tools/league_snapshot`,
  `POST /api/tools/standings_forecast`,
  `GET`/`POST /api/tools/category_gaps`,
  `GET`/`POST /api/tools/trade_partners`, and
  `GET`/`POST /api/tools/auction_review`.
- **MCP OAuth scope expansion (v1.2.0):** `draft-lab-mcp.js` adds two
  read-only scopes alongside `trades:read` and `rosters:read` —
  `coverage:read` (`get_coverage_summary`, `get_daily_briefing`) and
  `analysis:read` (`get_league_snapshot`, `get_category_gaps`,
  `get_trade_partners`, `get_auction_review`). Existing tokens remain strictly
  scoped to their originally granted permissions.
- **Saved daily briefings (`brief:YYYY-MM-DD`):** `runScheduledLeagueRefresh()`
  quietly persists one content-hashed briefing per PT date (indexed in
  `briefIndex`, last 30 days; skips `kv.put` when unchanged, zero emails sent).
  Admin routes: `GET /api/inseason/briefings` (list or `?date=YYYY-MM-DD`) and
  `POST /api/inseason/briefings/save`, surfaced via the **Saved briefings**
  dropdown on **In-season → Safety & Coverage**.
- **Versioned player opinions & catalyst triggers (`player-opinions.js`, P3):**
  stores scoped (`redraft`/`dynasty`/`keeper`, `contender`/`rebuilding`/`general`),
  confidence-tagged, reasoned, version-chained opinions per sport in KV
  (`playerOpinions:<sport>`), separate from league urgency and market value.
  Strong dislikes and exclusions remain reviewable hypotheses: material
  catalysts (injury, depth chart, usage, role, contract, market move, or rank
  divergence above threshold) always surface reviewable exceptions via
  `POST /api/opinions/review-triggers` without auto-mutating any opinion.

## Native iOS companion & mobile Bearer auth

- **Mobile OAuth2 PKCE + opaque Bearer tokens (`mobile-auth.js`):**
  - `GET /auth/mobile/start` validates `redirect_uri` (strictly allowlisted to
    `aeodraftlab://auth/callback`), `code_challenge_method=S256`, PKCE
    `code_challenge`, and `state`, sets an `HttpOnly; Secure; SameSite=Lax`
    `aeo_mobile_return` cookie, and delegates sign-in to the existing
    `/auth/google/start` → `/auth/google/callback` flow (zero Google Cloud
    Console redirect URI changes).
  - `GET /auth/mobile/finish` enforces fail-closed admin verification and mints
    a single-use 120-second `dlc_...` authorization code (stored SHA-256 hashed
    in KV `mobile:code:<hash>`).
  - `POST /auth/mobile/token` supports `grant_type=authorization_code` (PKCE
    S256 verified, single-use) and rotating `grant_type=refresh_token`, issuing
    opaque Bearer access tokens (`dlm_...`, 7d TTL) and refresh tokens
    (`dlr_...`, 90d TTL) stored SHA-256 hashed in KV (`mobile:access:<hash>`,
    `mobile:refresh:<hash>`) with `Cache-Control: no-store` and no wildcard CORS.
  - `POST /auth/mobile/revoke` deletes hashed access/refresh tokens on sign-out.
  - `resolveMobileBearerUser()` resolves `Authorization: Bearer dlm_...` in
    `currentUser()` via read-only KV lookups (zero KV writes per API call),
    strictly isolated from MCP tokens (`mcp:access:*`) and Yahoo tokens.
- **SwiftUI iOS companion (`ios/`):**
  - Generated via `xcodegen` from `ios/project.yml` (`com.hkeseyan.aeodraftlab`,
    iOS 18.0+, Swift 6, zero third-party packages; completely excluded from
    Cloudflare `[assets] directory = "./public"`).
  - Authenticates via `ASWebAuthenticationSession` + PKCE S256, persists opaque
    tokens only in iOS Keychain, and auto-rotates once on HTTP 401.
  - Strictly read-only toward Yahoo, Sleeper, and Fantrax; implements **Today**
    (5-minute briefing, 5-state strip, `TODAY`/`TOMORROW`/`NOW` urgency badges,
    grouped Action Required cards, auto-scanned **Opinion Catalysts** with
    1-tap deep-link into Opinions, 24h Injury Watch via `/api/injury-log`,
    Newly Dropped watchlist with waiver-clear countdown pills, 30-day history
    with 1-tap **Save Snapshot Now** (`/api/inseason/briefings/save`),
    copy + `ShareLink`), **Leagues**
    (urgency-sorted coverage with sport/status/platform filters, **Hide Archived**
    toggle, `.searchable` search, Archive-only league muting/sorting, and 1-tap
    sequential **Re-check Flagged** with live `X/Y` progress),
    **League Detail & Tools** (live check, ack-settings, collapsible **Weekly
    Starter Games** breakdown for Fantrax weekly-lock leagues, read-only Pending
    Yahoo Trades with next-season keeper cost & eligibility badges, auction cost
    totals, and deterministic **Keeper Trade Verdicts** supporting Contending vs.
    Out-of-it weights, read-only live
    **Waiver Targets** via `/api/inseason/waiver-opportunities` with stuck-IR
    drop cost, keeper-protected drop guards, and 1-tap private **Draft Ticket**
    creation, Waiver Lab saved reports history picker & active private checklist
    tickets (`POST`/`PUT /api/inseason/tickets`: Draft → Approve → Submitted →
    Verified/Not Won/Cancel) with pickup/drop keeper cost badges, read-only
    **Games-Cap Start Worthiness** via `/api/inseason/roto-start-worthiness`,
    read-only Guillotine
    FAAB Market history with phase/position medians, contextual bids, chop waves,
    and 1-tap **Archive Waiver History** via `/api/inseason/archive-transactions`,
    NFL **Dynasty Values & Trade Check** for Sleeper NFL leagues via
    `/api/dynasty/board` & `/api/dynasty/adjust` (Market vs. Mine, Gap,
    Contending/Neutral/Rebuilding outlook, personal % adjustments, picks, and
    uneven-package trade calculator), Current Roster preview with cross-league
    **Portfolio Exposure** badges via `/api/exposure` and 1-tap
    Intentional Bench Holds, hydrated
    `lineupMode` + Archive-only toggle, manual IL rules, private **Keeper Price
    / Round Calls** (`GET`/`PUT /api/my-prices`) + ROS ranks freshness
    (`GET /api/ros-ranks`), false-negative logging
    with prior history via `/api/inseason/coverage/false-negatives`,
    deterministic + server-enriched **Roto Progression** via `/api/roto-current`
    & `/api/tools/roto_progression`, contextual Category Gaps / Trade Partners /
    Auction Review, and Open-in-Web link), **Opinions** (P3 search, inline
    version history, 1-tap update, and Catalyst Trigger Check scanning
    24h Injury Watch or custom catalysts via `/api/opinions/review-triggers`),
    **Account & Safety** (live Yahoo OAuth health via `/api/yahoo/status`),
    **Alert Preferences & Dry-Run Push
    Preview** (including registered iOS device list/remove via `/api/mobile/devices`,
    temporary morning/nightly email cadence, 1-tap **Send
    Now** via `/api/inseason/briefing/send-email`, & device permission
    controls), `scenePhase` foreground staleness auto-refresh + Home Screen
    badge sync, native Siri & Apple Shortcuts (`AppIntents`: `CheckLineupSafetyIntent`
    & `OpenTodayBriefingIntent` in `AppShortcuts.swift`), cross-screen Roster /
    Injury Watch → Opinions quick-add & Leagues context menus, `AppDelegate` APNs/deep-link wiring, stale-while-revalidate
    `LocalCache` (cleared on sign-out), native `AppIcon`, `AEODraftLabTests`
    XCTest target, and an explicitly badged offline Sample Preview mode.
- **Actionable-only APNs push engine (`mobile-push.js`):**
  - Pure filtering and SHA-256 fingerprint deduplication (`buildPushDigest()`)
    grouping multiple issues per league into one notification — covering Yahoo,
    Sleeper (including `sleeper_stuck_ir_blocks_lineup`), and Fantrax weekly-lock
    issues (`injured_starter_weekly`, `empty_starter_slot_no_bench_fit`,
    `zero_game_starter_weekly`) — while suppressing `archiveOnly` leagues,
    `Q`/`GTD` alone, deliberate Yahoo IL stashes, `fantrax_best_ball`,
    games-cap/efficiency/intentionalBench advisories, and unchanged repeat checks,
    with configurable Pacific Time quiet hours and pre-lock `Q/GTD → OUT`
    downgrade detection from `injuryLog`.
  - Zero-dependency Cloudflare Worker Web Crypto ES256 HTTP/2 APNs client
    (`buildApnsJwt()`, `sendApnsNotification()`) with dead-token (`410`) pruning
    and graceful dry-run fallback until `APNS_KEY_P8`, `APNS_KEY_ID`, and
    `APNS_TEAM_ID` secrets are configured.
  - Admin-only `Cache-Control: no-store` routes: `GET`/`POST /api/mobile/devices`,
    `DELETE /api/mobile/devices/:tokenHash`, `GET`/`PUT /api/mobile/push/prefs`,
    `GET /api/mobile/push/preview` (zero KV writes), and
    `POST /api/mobile/push/dispatch`.
- **In-season Fantrax weekly-lock coverage, Sleeper stuck-IR escalation, & briefing cadence:**
  - `fantrax-inseason.js` provides read-only weekly pre-lock coverage (`getLeagueInfo`,
    `getTeamRosters`, 24h KV-cached `getPlayerIds`, NBA/NHL 7-day schedules, and
    `injuryLog` status cross-reference), catching `OUT`/`INJ` starters, empty starter
    slots, and 0-game weekly starters while staying silent on `Q`/`DTD`/`GTD` alone
    and Best Ball leagues. Honestly remains `PARTIAL` when clean while Fantrax
    transactions/FA pool remain unscanned.
  - `sleeper-inseason.js` evaluates Sleeper IR slots against each league's exact
    `reserve_allow_*` flags, escalates ineligible players to `ACTION_REQUIRED`
    (`sleeper_stuck_ir_blocks_lineup`) because Sleeper blocks lineup changes/adds,
    tracks `taxiRules` (`taxi_slots`, `taxi_years`, `taxi_deadline`, `taxi_allow_vets`),
    exposes `taxiSquad` / `taxiSlots` on coverage entries and `team.taxi` /
    `league.taxi*` on Dynasty boards (with dedicated **Taxi Squad** UI sections
    in both Web and iOS), and cross-checks NFL starters/IR against 20-minute
    KV-cached ESPN NFL injuries (`espn:injuries:nfl`) whenever `sleeper:players:cache`
    is ≥ 2h old to trigger a bounded single refresh of `/v1/players/nfl` on
    status mismatches. `diffLeagueSettings()` skips `ilEligibility` / `taxiRules`
    keys when absent on a pre-schema baseline snapshot.
  - `fantrax-inseason.js` also computes the exact Mon–Sun `weeklySchedule`
    (this week on Monday PT, next week Tue–Sun PT) grouped by position across
    both starters and bench, rendered in both Web Safety & Coverage and iOS
    **League Detail**.
  - `daily-briefing.js` supports `cadence: "morning" | "morning_and_night"` with
    deduplicated Pacific `(date, slot)` sends and `brief:YYYY-MM-DD:night` persistence,
    configurable directly from **Safety & Coverage** alongside sport/status/archive
    filters, 1-click **Re-check flagged**, and collapsible **Weekly starter games**.
    Under a tight cap the best-scored players start until the remaining games
    are used, whatever the score line says; a clear category hurt or a non-core
    slump still sits.


