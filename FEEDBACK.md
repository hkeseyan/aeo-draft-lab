- 🔧 2026-12-11 — **"Lineup Budget" for roto lineup planning** (named by the user; was "games count adjustor"). For a roto league (e.g. Game of Zones), extend the existing Roto standings page's per-player "Projected GP" input into something richer: (1) a hard per-player cap auto-computed from that player's team's remaining NBA schedule up to **the fantasy league's own end date** (not the NBA season's), not today's flat manual-override number; (2) a one-click "set to max" button per player that only fires on click, so it never silently overwrites a value the user already typed; (3) that cap should auto-decrement as real games get played, so a premium player set to "start all 52 remaining" naturally counts down game by game; (4) a *separate* number from the cap — "how many of these remaining games will I actually start him" — e.g. a bench-type player with 50 games left might only get 30 planned starts; (5) hitting enter/submit recomputes projected category standings (reusing the existing roto model) so the user can see, with N games left to allocate, which categories they're close to gaining/losing a spot in (close/reachable/unreachable) and test different player profiles or mixes against that; (6) color-code each rostered player by how "safe" a start they are: green = sure/premium starts to always maximize (Jokic/Curry/Haliburton-type), yellow/orange = selective/careful (don't overstart, cutoff should flex with how many team games-played budget remain), red = avoid starting more; waiver/hypothetical streaming options get purple as a first pass; (7) show games likely to be missed to a current injury as a small indicator next to the remaining-games number, so the cap isn't assumed fully healthy. Explicitly deferred by the user for later: category-specific color-coding (a player might rank below another overall but be the better start for a specific category need), modeling high-volume-day tradeoffs, and deciding whether streaming/waiver comparisons use real top-5-10 available players or hypothetical archetype profiles covering a range of category shapes.
  *Scoping note, 2026-12-11:* the existing Roto standings page already has three of the needed pieces -- a per-player games-override input (`data-roto-gp`, persisted in `ROTO_FORECAST.games`), a live-recomputing roto model, and a "swap games between two players, see the standings delta" tool (`RotoForecast.transfer`) that's already close in spirit to "test a few games on player A vs player B." What's genuinely new and not yet built: a per-NBA-team remaining-games-to-a-date schedule source (no NBA equivalent of `/api/nhl/schedule` exists yet), a stored fantasy-league end date (Yahoo's own league settings already expose `end_date`/`end_week` via `/api/yahoo/league-settings`, not yet persisted on the league profile), the start-count-vs-hard-cap split, the auto-decrement-as-played mechanic, the color-coding, and the injury-games-missed indicator.
  *User confirmed, 2026-12-11:* name is "Lineup Budget"; evolving the existing Roto standings page (rather than a new page) is the right call. NBA schedule source research not started yet -- next step before any of the actual build.
  *Build, 2026-12-11 (v1 shipped):* `/api/nba/schedule` (ESPN's hidden team-schedule API, per-team cached, with a verified team-code crosswalk -- `docs/NBA_TEAM_CODES.md` -- since 7 of 30 NBA teams use different short codes across sources); a `seasonEndDate` field on league profiles (Leagues tab); and the Roto standings page's player table now shows a real schedule-driven "Remaining" cap (not the flat season horizon) with a "Max" button, a separate "Planned starts" number that auto-clamps down as the cap shrinks without losing the original stored plan, and row color from whether the model's allocator is actually honoring the plan or cutting it for roster crowding. Found and fixed a real bug along the way: the schedule auto-load could loop forever if a team's fetch never resolved (ESPN down, or a league with no schedule data yet) -- now marked attempted-but-unknown after one try, falling back to the flat horizon rather than retrying every render or wrongly treating "unknown" as "zero games left."
  *Still open, deliberately deferred by the user:* category-specific color-coding, high-volume-day modeling, and real-vs-hypothetical waiver/streaming comparisons. Also not yet built: auto-pulling `seasonEndDate` from Yahoo's own league settings (it's a manual field for now) and surfacing actual injury-games-missed estimates (today it's just the existing status text next to the remaining-games number, not a projected miss count).

- 🔧 2026-12-11 — **Auction review required a manual admin click every time; make it automatic.** User asked why Draft Lab couldn't sync the official Yahoo auction results itself instead of requiring a browser click every time. It genuinely couldn't: `GET /api/yahoo/draft-results` was gated on the signed-in admin's own session cookie, which an agent session has no way to obtain (nor should it try to). Fixed properly instead of just explaining the limit: extracted the route's Yahoo-fetching logic into `yahooDraftResultsSnapshot()`, which only needs the already-stored app-level Yahoo token (no per-request session) -- the same reason the existing scheduled league refresh can already pull FAAB/waiver data with nobody's browser open. Wired it into that same scheduled job (`runScheduledLeagueRefresh`) for any Yahoo auction-type league, caching the result under a new `auctionResults:<id>` KV key read through a new, unauthenticated `GET /api/auction-results` route (same openness as the existing `/api/league-data`). The League report page's Auction review now auto-loads from that public cache with no admin action ever required; the admin "Sync" button remains as a manual override for an immediate forced refresh, and now also writes through to the same shared cache. Tests: `tests/auction-results-sync.test.mjs` (worker-level: scheduled auto-sync, manual sync, public read, and that an explicit `?key=` probe can't clobber the league's own cached entry).

- ✅ 2026-12-10 — **Preserve PR #35's ideas before closing it unmerged.** PR #35 (branch `claude/aeo-draft-lab-tonight-setup-pfnpb0`) bundled three things done around the Sept 2026 AEO-Keepers/AEOK Auction drafts: a board-height tweak, clickable ADP/ECR/My Rank sort headers on Best Available, and a live ADP/ECR refresh for those two leagues. Checked each against current `main` before closing: the board-height fix and sortable headers were both independently rebuilt on `main` already (the sortable-headers version there is more capable — it also sorts by Proj and extends to NHL category columns), so nothing was lost there. The one thing missing from `main` was this reusable finding from the Sept 2026 refresh, logged here instead: **FantasyPros' ADP page (`/nfl/adp/half-point-ppr-overall.php`) needs JS rendering and is not curl-fetchable; it also failed via headless Chromium/Playwright in this proxy environment** (`net::ERR_CONNECTION_RESET` / `ws_closed_mid_exchange` on every host tested, including unrelated ones — a proxy-level limitation, not site-specific). **Use the FantasyFootballCalculator public API instead** (`https://fantasyfootballcalculator.com/api/v1/adp/half-ppr?teams=12&year=<year>`, no auth) for ADP, paired with FantasyPros' rankings page `ecrData` JSON blob (embedded directly in HTML, plain-curl-fetchable) for ECR. The live refreshed data itself was pushed straight to KV at the time and never got lost; only this method note needed preserving for the next preseason refresh.

- 🔧 2026-11-30 — **Read my Yahoo hockey rosters directly inside ChatGPT, without screenshots, manual CSV, or opening Draft Lab.** The existing AEO Draft Lab private ChatGPT MCP bridge supports pending trades only; extend it with explicit read-only roster scope, league-specific live NHL roster, scoring, acquisition candidates, freshness, and unambiguous cached/error states. Preserve trade-only OAuth grants, require re-consent for the extra scope, and update the existing private ChatGPT plugin. Work begins in PR #95 (or later branch PR); finish by verifying live Yahoo authorization and tool availability inside a ChatGPT session.

- 🔧 2026-11-15 — **Live Yahoo NHL waiver data for ChatGPT analysis.** Use existing authorized Yahoo OAuth connection in AEO Draft Lab to refresh league-specific Yahoo H2H points/category settings, current roster, available waivers/free agents, and provider freshness/coverage; provide an owner-only, exportable read-only JSON snapshot for external waiver analysis. Never pass stale fallback results as live. Target the two H2H points and one H2H categories prize leagues before Fantrax.

- ✅ 2026-10-18 — **Sleeper NBA Lock-In ceiling rankings and league profile.** The user joined Sleeper's **Fantasy Basketball League** under KYOS (league `1417317310334578688`) and wants its exact Lock-In scoring and roster imported into AO Draft Lab. For Lock-In My Rank, rank a projected single-game ceiling rather than season totals, preferring upside/volatility over consistency; use the existing Hashtag 50% / CBS 25% / ESPN 25% NBA raw-stat projection blend. Keep this ceiling-first approach for future Sleeper Lock-In leagues, while reading each league's own scoring and roster settings. Done — added the league-specific profile and a general Lock-In ceiling proxy using the existing NBA projection blend. See `SPECS.md` → Basketball (NBA) and `docs/NBA_PLAN.md`.

- ✅ 2026-09-26 — **Correction: Yahoo NHL Public Prize leagues are 12-team.** Yahoo's current Prize help/default-settings material requires 12 managers for Public Prize Hockey, and the user's first official league, **Yahoo Prize H2H-Pts 135526**, completed with 12 teams. The earlier 10-team note conflated Public Free/default-public material with Public Prize. Draft Lab Prize references for H2H Points, H2H Categories, and Rotisserie are now 12-team; imported Yahoo leagues still trust the league's reported size because Public Free is a separate product. League 135526 remains the canonical completed draft for exposure and draft-history purposes; league 141304 was subsequently added as the second official Yahoo Prize H2H Points league.

# Feedback inbox

A running log of feedback and improvement ideas captured while actually using
the app — meant to survive switching between devices and sessions (Claude
Cowork, Claude Code, etc.) without relying on memory.

**Claude: read this file at the start of every session.** Anything marked 🆕
is unaddressed. Triage it — fix now if small and unambiguous, ask the user if
it's ambiguous or larger, or note why it's deferred. When an item is acted
on, update its status in place here (don't delete the line — it's the
history) and fold the resulting behavior into `SPECS.md`.

Status legend: 🆕 new · 🔧 in progress · ✅ done (see SPECS.md) · ⛔ won't do

## Entries

- 🔧 2026-11-29 — **Build the Game of Zones-style analysis into Draft Lab as an assistant.** The analysis that helped in the Game of Zones draft (keeper values and inflation, auction results vs prices, projected standings, category gaps and trade directions) should become part of AEO Draft Lab, even if that needs more architecture. Plan: `docs/ASSISTANT_ARCHITECTURE.md` (PR #94). Phase P0 (lift the analysis into standalone, tested engine modules): `standings_forecast`'s engine (`public/roto-forecast.js`) already existed and is pure/tested; `auction_review` (price vs. value by team, bargains, overpays — `public/auction-review.js`) is built and tested against the real `docs/game-of-zones-2026-auction-results.tsv` purchase totals. A minimal **League report page** (new In-season nav entry, visible for roto leagues and NBA roto auction leagues) surfaces both in the app. Still open: `keeper_analysis`, `category_gaps`, `trade_partners`; porting the roster→`RotoForecast`-input assembly (`rotoForecastInput()` in `public/roto-ui.js`) out of index.html's global state so it's server/tool-callable, not just browser-callable. The 5 Nexus-scoping questions from the architecture doc were moved to Daily OS as separate tasks rather than blocking this.
  *Correction, 2026-12-11, after the user tested it live:* the first version was broken for the real league. It gated the Auction review card on `auctionPicks`, the in-app draft-room simulator's own state -- but Game of Zones Dynasty's real auction happened on Yahoo, never through the simulator, so `auctionPicks` was `[]` in production KV and the card never showed. Fixed by reading the real official results through the existing `GET /api/yahoo/draft-results` route (already built, already used to do the original Nov-1 analysis by hand) instead, with a "Sync official results from Yahoo" button and a cached/persisted copy (`ROTO_FORECAST.auction`) so it doesn't need re-fetching every visit. Also: the roto section only showed team/points/rank, not the per-category breakdown the user actually wanted (where they stand in each category) -- the full Roto standings page already had that table, just not reused here. Fixed by extracting it into a shared `rotoStandingsTableHtml()` so both pages render identically. Added brief explanatory text to both cards so the numbers aren't unexplained.
  - **Local models:** possibly run on the user's **Nexus** platform, working alongside the app for future drafts.
  - **Later extensions:** start/sit, waivers/adds/drops and trades.
  - *2026-11-29:* architecture proposal written in `docs/ASSISTANT_ARCHITECTURE.md`, nothing built yet. It covers:
    - Principles: the engine computes and the model narrates; one engine behind the UI, the worker API and MCP tools; read-only by default.
    - Layers: data, engine modules, tool API plus MCP (extending `draft-lab-mcp.js`), and three assistants (MCP chat, scheduled briefs, an in-app panel).
    - Three Nexus patterns: outbound agent runner (first), Cloudflare-Tunnel model endpoint, KV job queue.
    - Phases: P0, lift the Game of Zones analysis into tested tools; P1, a League report page plus MCP tools; P2, Nexus briefs; P3, start/sit, H2H, trades and waiver need-weighting; P4, the in-app panel with model routing.
    - Open questions to the user: Nexus specifics, preferred surface, first decision area, cloud budget, write actions.

- ✅ 2026-11-07 — **Organize navigation by Draft, In-season, Commissioner and Tools.** Added four management areas with contextual pages, remembered area/per-league page selection, direct links and browser history. Moved the single existing roto forecast out of Draft Room into In-season → Roto standings, retaining saved rosters, GP/coverage assumptions and category priorities. Draft Trades remains keeper/draft roster/pick editing; in-season Trade Lab and H2H projections have clearly marked planned pages. Commissioner retains admin restrictions; Tools houses the existing NFL Player Ranker, with community aggregation still future work. Guest mode stays Draft Room only. Full test suite passes, including navigation/state preservation, sport/league fallbacks, deep links, reloads and access boundaries. See `docs/NAVIGATION.md` and `SPECS.md`.

- ✅ 2026-10-31 — **Projected roto standings across sports, with roster replacement games.** All existing NBA/NHL roto leagues now show category standings from legal primary-lineup GP plus rostered bench replacement games, with an explicit coverage assumption and shared player/position game budgets. Player-level GP assumptions and bounded lineup swaps show category and standings-point effects without changing real lineups or draft records. A separate current Yahoo roster snapshot uses the existing connection and persists privately; incomplete/missing projections remain visible. Actual category scoring includes every category equally, independently of personal punts/TO draft weights. Unrostered replacement archetypes are designed and deferred. This is a full-season capacity forecast; remaining schedules, actual games-used counters and dated switch recommendations are still the next phase. Full test suite passes, including NBA/NHL UI, generic ratios, legal allocation, replacement limits, ties, swaps, source isolation and persistence. See `docs/ROTO_FORECAST.md` and `SPECS.md`.

- ✅ 2026-10-31 — **Game of Zones keeps its actual 18-player roster.** The extra C and bench were never added before the auction; the league agreed to retain 3 G / 3 F / 1 C / 3 Util (10 starters), eight bench, two IL and $200. Corrected the abandoned 20-player proposal in Draft Lab with a one-time roster-only migration that preserves purchases, keepers, custom projections/priorities and mocks. Extra bench would tie up useful waiver players and add cap-management work without more starting opportunities. The independent roster revision leaves the keeper revision unchanged; the full test suite passes, including migration preservation, exact remaining cash and a complete 47-purchase / 108-player auction. See `SPECS.md` and `docs/GAME_OF_ZONES_2026.md`.

- 🆕 2026-10-31 — **NBA in-season roto management and future mobile notifications.** Track injuries such as Haliburton's against actual games used/remaining by position group, projected legal starts, replacement coverage, pooled FG%/FT%, all nine category forecasts and standings gaps. Help the user reach the end of the season near the games cap with a competitive category balance instead of maximizing starts immediately. Favor marginal waiver improvements in REB, BLK and FG% while protecting current strengths; retain modest young-player keeper upside without shifting into a rebuild. Capture the requirements now; injury-driven refresh, in-season dashboards and mobile notifications belong to the next implementation phase.

- ✅ 2026-11-01 — **Game of Zones: pull the auction results and analyze them.** The 6-team auction was held (scheduled Tue Oct 27, 8:00 PM PT). User: "you can try to pull the auction results now and analyze."
  *Done:*
  - **Pull:** Yahoo's official results for 478.l.98050, fetched read-only with the connected grant: draftresults, teams, players, rosters.
  - **Keepers:** all 61 final keepers matched at their recorded salaries.
  - **Purchases:** 47 (18 drafted per team). Saved in `docs/game-of-zones-2026-auction-results.tsv`.
  - **Price vs the room's own pre-sale personal value**, by team: Ball Don't Lie +$34 (spent $99), Sunny +$18, Mamba +$10, Xcho +$3, Aspire −$16, Jenna Jameson −$33.
  - **Biggest bargains:** Curry $14 and Kawhi $4 (both +$18 vs personal value), Garland $3, Durant $27, LeBron $7.
  - **Biggest overpays:** Giannis $43, Duren $19, Cade $45, LaMelo $24, Banchero $9.
  - **Projected roto table**, today's rosters, 11 slots × 82 filled best-first: Sunny 37, Ball Don't Lie 36, Mamba 35, Aspire / Xcho / Jenna 27.
  - **The user's team:** 1st in FT% and 3PM, 2nd in PTS and AST, last in REB and BLK. Prioritizing Clingan's games projects 37.

- ✅ 2026-10-31 — **Analyze completed Game of Zones auction through the existing Draft Lab connection.** User requests actual results and costs, value versus prices paid, and category balance across six teams. Use the server-side Yahoo grant already connected in Draft Lab. Added a read-only official-results route/view and fixed OAuth navigation being swallowed by the SPA. Actual retrieval/analysis remains pending an authenticated Draft Lab session; do not substitute pre-draft keepers or mocks for official results. *Done 2026-11-01:* official results pulled and analysed; see the entry above.

- ✅ 2026-10-27 — **Live category weights and auction category comparison.** Replace NBA punt checkboxes with 0 / 0.25 / 0.5 / 0.75 / 1 / 1.5 / 2 dropdowns, default 1 except TO 0.25; zero is a hard punt. Persist draft-specific choices and recompute personal values/tier contributions immediately. Show the color-coded category team analysis in Game of Zones auctions, including all six rosters, and expose all nine category contributions consistently instead of singling out FT weaknesses. Preserve actual scoring, opponent perception, keepers and purchases. Completed October 31: all nine dropdowns and colored player/team analysis, independent rival estimates, saved preference round trips and category-symmetry checks pass the full suite.

- ✅ 2026-10-28 — **Game of Zones compact tiers and injury-led projection refresh.** Restore a narrow tier-only first column and separators between contribution tiers; no dollar-gap explanations in that column. Update verified availability and role/minutes inputs as of today, shrink four-game performance strongly toward the prior, and let prices follow the projections instead of assigning desired player-specific prices. Competitive stance 4/5 (contend with limited keeper upside), not rebuilding: current contributors such as Davis preferred over long waits on rookies. Roto covers occasional missed games but must penalize season-long absences and stash occupancy. Verify JDub/Wallace, Mitchell/McCain, JJJ/Bailey, Yaxel and Suggs/Black; keep final keepers and completed sales intact. Implemented and verified with the full suite, exact budget conservation, compact tier DOM, capped small-sample influence, idempotent review, saved-sale migration and a complete auction. Sources/method: `docs/NBA_ROTO_REVIEW_2026-10-28.md`.

- ✅ 2026-10-27 — **Publish Game of Zones final auction room into the existing league.** User confirms Murphy $15 kept, Barnes $33 released; all six final lists and budgets now form the versioned league baseline. The entire available NBA pool uses 9-cat roto with TO at 0.25 and no FT punt, with tier drops and separate target / estimated winning / stretch bids. The existing imported league migrates in place without a duplicate; stale guesses are backed up and superseded once. No complex recommender was added. Full test suite passes, including all six budgets, exact remaining-cash conservation, migration and a complete legal auction. This supersedes the previous offline-only preparation. See `docs/GAME_OF_ZONES_2026.md`.

- ✅ 2026-10-27 — **Game of Zones final keeper mock preparation.** Confirmed six teams, $200, 20 draftable spots (3 G / 3 F / 2 C / 3 Util + 9 bench), two post-draft IR. All six managers submitted; Sunny releases Powell, Davis and Zion. Ball Don't Lie releases Barnes and is reconsidering Murphy at $15. Added `game-of-zones-2026` with all submitted lists, exact remaining budgets, an editable Murphy scenario, and separate estimated market / preferred / stretch bids for mock practice. Earlier 12-starter proposals and simulated keeper lists below are superseded. Verified all six budgets, scenario save/reload, and a full legal 59-purchase NBA auction; full test suite passes. See `docs/GAME_OF_ZONES_2026.md`. Unrelated feedback is deferred during this league-specific change.

- 🆕 2026-10-24 — **Game of Zones keeper data provided.** The user pasted every team's 2025-26 finishing roster with Yahoo's "Cost / Drafted Value". Rules:
  - The **2025 draft value** is the basis.
  - **Undrafted players count as $1.**
  - **Keeper price = 2025 value + $1.**
  - **Aych Gang and Detroit SZN are leaving**; their players return to the pool.
  - The user is **Ball Don't Lie**.
  - Settings now leaning: $200 budget, 12 starters (4G/4F/2C/2U) + 8 bench, 2 IL that don't count at the draft.
  - Asked for the user's worth-keeping and borderline players, given the players thrown back into the pool.
  - Rosters preserved in `docs/game-of-zones-2025-rosters.tsv`.

  *Analysis 2026-10-24 (the user decides).* Method:
  - Roto values for 6 teams, 4G/4F/2C/2U, 20 spots.
  - Market prices on a top-heavy curve fitted to last year's $59-64 stars (#1 ≈ $58).
  - Every remaining team's keepers simulated rationally, then auction inflation solved from the money and value left. It comes out at **×1.37**, or ×1.26 if each team also keeps its two biggest stars.

  Recommendation for the user:
  - **Keep (8, $105, leaving $95 for 12 spots):** Jokic $65, Haliburton $4, Trey Murphy $15, Jalen Williams $10, Dejounte Murray $5, McDaniels $2, Knueppel $2, Rollins $2.
  - **Borderline:**
    - Barnes $33: about $4-6 above his auction price, but Yahoo C-eligible. Keeping him leaves $62 for 11 spots, so no room for a star.
    - Quickley $10: ~$1 over. Clingan $6: ~$1 over; C, age 22. Buzelis $11: ~$3-4 over; age 22.
  - **Release:** Sheppard, Nembhard, Gillespie, Tre Jones, Coulibaly, da Silva, Achiuwa, O'Neale.
  - **Pool is star-rich if their teams release them:** Luka ($62 keeper), Edwards ($38), Cade (Detroit leaving), Durant and Mobley (Aych leaving), Kawhi, Flagg ($43), Curry, Giannis.
  - **Biggest rival bargains:** SGA $21, Sengun $5, Amen Thompson $4, Brunson $6, Jalen Johnson $5.

- 🆕 2026-10-24 — **Game of Zones: user now leaning toward a $200 budget and 12 starters + 8 bench, and is keeping Jokic.** Asked for the user's players worth keeping and the borderline decisions, given the value of the players thrown back into the pool (the departing teams' players plus everything not kept).
  *2026-10-24:* the Yahoo import carries settings but **no rosters or keeper salaries**, so the user's own keepers can't be judged yet. Asked the user to paste his roster with salaries and the escalation rule. Meanwhile computed linear auction $ for these settings (6 × $200 = $1,200; 120 roster spots; $1 minimums; value above the #121 player, roto category value):
  - Top of the board: Jokic $44, SGA $38, Wembanyama $35, Luka $31, Maxey $24.
  - Further down: #25 ~$14, #50 ~$10, #72 ~$7, #96 ~$4, #108 ~$2.
  - Last year's salaries were set in an 8-team, 144-spot economy, so many now sit above these values.
  - Keep rule of thumb: keep when salary ≤ value plus a 10-20% keeper-inflation allowance (more for young risers the escalation keeps cheap); salary within ~$3 of value is borderline.

- 🆕 2026-10-24 — **Game of Zones balance goal: an elite keeper list and elite streaming should be worth about the same.** Three archetypes should all be able to compete for the title:
  - (a) the best keeper roster, adding a player every 2-3 weeks;
  - (b) a competitive but not unbelievable keeper list, catching a strong trending player about once a week;
  - (c) only a couple of star keepers, catching strong streamers several times a week.

  *Analysis 2026-10-24.* Roto value units are season category value from Draft Lab's model for 6 teams with 4G/4F/2C/2U:
  - **Keeper edge** over a #75-level player: a top-12 keeper ≈ 6.7, a #13-25 keeper ≈ 3.4.
  - **One good pickup** (wire level to #75 level, held half a season) ≈ 0.9-1.0, about 27% of a #13-25 keeper's edge.
  - **(b), assumed ~4 lasting hits a season:** ≈ one #13-25 keeper.
  - **(c), assumed ~8 hits:** ≈ one top-12 keeper, or two #13-25 keepers.
  - **Volume streaming** is ~3-6 games a season under the 82 cap whether bench is 8 or 9.
  - **Conclusion:** roster settings barely move this balance. The keeper rules do. To make (a), (b) and (c) contenders:
    - the best keeper list should sit about one #13-25 keeper above a competitive one, and about one top-12 keeper above a couple-of-stars one, after salaries;
    - test bargain-keeper limits, an elite floor or escalation, a max keeper count, and a budget near last year's ~$11 per rostered player ($220 for 20-man, $233 for 21-man) against the real keeper list once it's provided.

- 🆕 2026-10-24 — **Game of Zones decisions: keep the 82-game cap; lineup leaning 4 G / 4 F / 2 C / 2 Util.**
  - **Cap:** keep 82 games per slot.
  - **Games:** assume players can play at most 78, averaging 68-70 (sitting back-to-backs, small injuries, shutdowns).
  - **Lineup:** G and F should be equal; the user is thinking 4 G / 4 F / 2 C / 2 Util.
  - **Streaming** should give only a very small advantage.
  - **Bench count** still to settle.
  - *Analysis 2026-10-24.* Simulation setup:
    - Per-position 82 caps, as Yahoo counts them.
    - Each player plays ~69 of his team's remaining games, max 78.
    - 2 non-playing stashes per team.
    - Passive manager = best daily lineup from his own roster. The streamer bound fills every empty slot daily with a free agent.

    | Setup | Passive cap fill | Last position full | Streamer edge | Benched before caps |
    |---|---|---|---|---|
    | Last year (8 teams, 3G/3F/1C/3U + 8) | 99.9% | Mar 25 | ~1 game | 1.7/wk |
    | 4G/4F/2C/2U + 7 (19) | 98.5% | never | ~14 games | 1.0/wk |
    | 4G/4F/2C/2U + 8 (20) | 99.4% | Apr 4 | ~6 games | 1.5/wk |
    | **4G/4F/2C/2U + 9 (21)** | 99.7% | Mar 31 | ~3 games | 2.0/wk |

    - An all-out streamer burns the whole cap by ~Jan 26 and adds nothing after. Under the 82 cap, heavy streaming swaps the team's own later games for free-agent games, so it's a trap, not an edge.
    - **Recommended:** 4G/4F/2C/2U + 9 BN (21) + 2 IL. Its rotation-to-starter ratio, 19/12, matches last year's 16/10. 8 BN (20) also keeps the streaming edge tiny if the user prefers +2.

- 🆕 2026-10-24 — **Game of Zones: the design logic behind 10 starters + 8 bench, and constraints for the 6-team change.** User's reasons for the current setup:
  - **No premium waiver players:** in an 8-team league, very premium players shouldn't always sit on the wire.
  - **Light streaming:** some managers don't want to stream daily, one reason for roto. The league started as H2H 9-cat with the same roster, and the deep bench cut streaming's value a little: on heavy nights you sit players anyway, so active managers gain less than in a start-10/sit-3 league.
  - **Keeper stashing:** nobody should feel forced to drop a young player or rookie still earning minutes; holding him shouldn't be a losing proposition.
  - **Rookies bought, not claimed:** a top rookie like AJ Dybantsa shouldn't sit on the wire until someone grabs him free and keeps him cheaply for years. Managers should spend real auction money and hold them, not forever, but less chaotically.

  Assumptions for the analysis:
  - Each manager carries ~2 injured keepers in the IL slots and ~2 young players he isn't compelled to start.
  - The rest is the regular rotation.

  Constraints for the change:
  - **Don't add 4 roster slots.** Add at least 2, possibly 3, and decide the starter/bench mix, even converting a current bench spot to a starter.
  - **If 2 or more starters are added, at least one is a 2nd C.**
  - **No plain Util additions:** positions should mean something; G and F are already easy to navigate instead of PG/SG/SF/PF.

  *Analysis 2026-10-24 (the user decides).* Simulation setup:
  - Position-legal snake rosters by Yahoo ADP, 2 non-playing stashes per team, IL outside the roster.
  - Real NBA team schedules from Oct 26 to Apr 11; daily lineup is a maximum matching of players to G/F/C/Util slots; no streaming.

  Per team, last year's 8-team setup vs the 6-team options:

  | Option | Roster | Benched games/wk | Uncapped use of 82 | Median cap date |
  |---|---|---|---|---|
  | Now, 8 teams: 10 = 3G/3F/1C/3U + 8 BN | 18 | 1.8 | 119% | Mar 18 |
  | A: 11 = 3G/3F/2C/3U + 9 | 20 | 2.3 | 123% | Mar 14 |
  | B: 12 = 4G/3F/2C/3U + 8 | 20 | 1.4 | 115% | Mar 23 |
  | **C: 12 = 4G/3F/2C/3U + 9** | 21 | 1.9 | 119% | Mar 18 |
  | D: 11 + 10 | 21 | 3.1 | 127% | Mar 10 |
  | E: 13 = 4G/4F/2C/3U + 8 | 21 | 1.2 | 112% | Mar 26 |

  - **Wire line** (rotation players rostered): now 128 (#129 John Collins / McCain types), 6×20 → 108 (#109 Drummond / Caruso / DeRozan), 6×21 → 114 (#115 Aday Mara / Klay / McCollum).
  - **C supply:** 40 Yahoo C-eligible players in the top 120 by ADP, so a 2nd C slot is easily filled.
  - **Recommended: C.** 12 starters (4G/3F/2C/3U) + 9 BN = 21, 2 IL. It reproduces last year's feel on benching, cap use and cap date. The extra G balances the 2nd C (4 backcourt vs 5 frontcourt).
  - **Cap caveat:** an 82 cap is reached around Mar 18 with the season running to Apr 11. Last year's season ended around weeks 20-22, which masked this. For option C:

    | Cap per slot | Median date reached | Teams reaching it |
    |---|---|---|
    | 90 | Mar 30 | all |
    | 95 | Apr 6 | 90% |
    | 98 | Apr 9 | half |

- 🆕 2026-10-24 — **Game of Zones: roster spots first, then budget and keeper fairness.** User added **Game of Zones Dynasty** from the Yahoo card and cut it to 6 teams; no other settings changed yet. Today it has **10 starters + 8 bench** (8 teams). User's proposal: add 2 starters and no bench, so 20 active players at the draft, plus 2 IL that don't count during keepers/draft, starting 12. Keep the **82-game cap per slot** even though a late start leaves players ~78 games: bench players fill the rest. That worked last year (started week 1, ended weeks 20-22 for playoffs), but some teams hit the cap early, so extra starting slots are welcome, especially going to the end of the regular season with no playoffs. Late-season shutdowns let bench players play more, offset by going to the very end. **Budget** has always been $200 minus keeper costs. User agrees fewer managers, more spots and a constant budget may be too punishing for keeping expensive players. User also wants to **reduce the edge of very cheap premium keepers** (top-25 players for under $10) without banning them: no team should walk in with 12-15 outstanding keepers and then add 3-4 premium players. Target shape: keep **4-6 core + 4-8 cheap contributors**, draft **~2 more core** and fill the rest with auxiliary players. Settle the optimal spots first, then the budget if necessary. *Analysis 2026-10-24 (the user decides):*
  - Read from the imported profile: Yahoo 478.l.98050, 9-cat roto, 3 G / 3 F / 1 C / 3 Util + 8 BN + 2 IL, **auction Tue Oct 27 8:00 PM PT**.
  - **Cap timing is driven by bench size, not starter count.** Simulation: 150 game days from Oct 26 to Apr 11, 20-man rosters on random teams, availability from projected GP, best players start daily, no streaming. Median date a team hits the 82 cap:
    - 10+8: Mar 7. 12+8: Mar 13. 13+7: Mar 22. 14+6: Mar 30. 15+5: Apr 7.
    - 12+8 needs a cap of ~95 to last to about Apr 2.
    - Active streamers hit it earlier in every case.
  - **Depth:** 8×18 rostered 144 players; 6×20 rosters 120, so players #121-144 become free agents. They average ~13 pts, 28 mpg (Grimes, Peyton Watson, Gillespie, Demin types), so injuries are coverable from the wire.
  - **Starters:** 6×13 = 78 and 6×14 = 84 match last year's 80; 6×12 = 72.
  - **Proposed:** 14 starters (4 G / 4 F / 1 C / 5 Util) + 6 BN + 2 IL, cap 82. It keeps 20 at the draft and last year's starter count, the cap lasts to ~season end, and stars are diluted across more slots. 13+7 is the closer-to-current alternative.
  - **Budget preview:** a higher budget helps teams with expensive keepers compete but doesn't stop cheap-star stacking. Keeper-cost rules (tiered escalation or a floor for elite players) and/or a max-keeper count are the targeted levers. To be modelled with the real keeper list and costs.

- 🆕 2026-10-24 — **Add Game of Zones (Yahoo NBA auction keeper Roto) — now 6 teams, down from 8.** User needs to: (1) add it to Draft Lab as an auction keeper league; (2) **discuss** how to re-set the league's starting and bench slots for 6 teams, and how to calculate the games-played cap given the modified schedule (the league starts after the NBA season has begun — what's fair for games available per player/slot); (3) analyse every team's keepers, look at the available players, estimate the user's preferred bids, and generally do what was done for the football auction keeper leagues (AEOK Auction and Fantastic Football: keeper analysis, Market $ vs Target $, auction mocks). *Discussed 2026-10-24 (proposals; the user decides):*
  - **Roster slots:** keep league-wide depth near the 8-team league's, so replacement level, keeper value and auction prices keep their meaning. If it was Yahoo's default 10 starters + 3 BN (80 starters, 104 rostered), go to **13 starters (add G, F, Util) + 4 BN**: 78 starters, 102 rostered for 6 teams. Keeping 10 + 3 would leave 60 starters and a waiver wire deep enough that streaming outweighs drafting and keepers.
  - **Budget:** 8 × $200 over ~104 players averages $15.4; 6 × $200 over ~102 averages $11.8, so existing keeper salaries get ~30% dearer relative to the auction. About $265 per team preserves the old $ per player; staying at $200 deliberately deflates keepers. The two departing teams' players returning to the pool also matters here.
  - **Games cap** (Yahoo max games per slot): pro-rate 82 to the scoring start, using the ESPN schedule pulled 2026-10-24.
    - Week 2 (Mon Oct 26): **79**. Teams have 78-80 left; 24 of 30 have exactly 79.
    - Week 3 (Nov 2): **76** (75-78 left).
    - Week 4 (Nov 9): **72** (71-74 left).
    - A lower cap rewards per-game quality over streaming in a deep 6-team wire.
  - **Needed from the user:** current settings (or click Add on the league in the Leagues tab's Yahoo card); keeper rules (cost escalation, max keepers, deadline, auction date); each team's keepers and salaries (or the tracker sheet); what happens to the two departing teams' players.

- ✅ 2026-10-24 — **Early-season NBA update before the user's Sleeper Lock-In draft "$60 Fantasy Basketball" (added in-app, drafting within minutes).** Update the player list for what changed in the first days of the season. Do **not** move rankings much on small-sample performance (one game of missed threes means nothing). **Do** adjust for major injury news and for minutes/role news, especially fringe later-round players whose roles were uncertain. *Done:* teams had played 1 game (OKC/PHI 2), so nothing moved on performance and per-minute rates are untouched. Injuries cut projected games (Knueppel 60, Porzingis 42 with POTS out to at least Dec 1, Dybantsa, Coby White, Claxton, Tobias Harris, Cam Johnson, Nurkic, Raynaud, Anthony Black, Beal, Aldama, Lively). Half of each Sleeper projected-minutes move since 2026-10-13 was adopted (Kuminga, Gui Santos, LaVine, Poeltl up; Raynaud, Pippen, Kuzma, Eason down). Unsigned free agents keep 30% of their games, and Chris Paul and Westbrook (retired) go to 0. Row order is unchanged so in-progress picks survive a reload. In-app NBA leagues holding an unedited copy of the built-in pool now refresh with it.

- ✅ 2026-10-17 — **Per-game / totals toggle on Best Available.** The user wants to switch the draft list's stat columns between per-game and season totals. *Done:* a **Stats: Season totals / Per game** selector on Best Available, shown for NBA and NHL and remembered per browser. Per game divides counting-stat columns by projected games, and colours and sorting follow. Percentages and goalie rates read the same either way. In points leagues the Proj column becomes league points per game ("Proj / G"). Display and sorting only: My Rank stays season-based.

- ✅ 2026-10-17 — **Add Yahoo Prize Roto 252068 too.** One of the user's Yahoo NBA leagues listed alongside Showtime and Exhibit 10 (478.l.252068); import it the same way. *Done:* added as `yahoo-prize-roto-252068` once the Yahoo grant renewed. It is Yahoo's default 9-cat roto with an 82-game cap: PG/SG/G/SF/PF/F, 2 C, 2 Util, 3 BN, 3 IL, so 13 rounds. FAAB with continuous waivers. Draft **Sat Oct 17 6:00 PM PT**, 60 sec per pick. No draft order yet, so the board is generic and "My slot" sets the seat.

- ✅ 2026-10-17 — **"Don't ask me to merge it every time."** The user doesn't want to send another message just to merge a PR. *Done:* Claude merges its own PRs once CI is green, without asking, since merging deploys. Recorded in `CLAUDE.md` → Tech stack & deploy.

- ✅ 2026-10-17 — **"I clicked List my leagues. I don't know how to add a league after that."** The user wants the Yahoo import process changed. Adding a league took a hidden sequence: pick from a dropdown, then Compare settings, enter a slot, and Create profile. *Done:* each listed league now gets its own **Add to Draft Lab** button, or **Open** once it is in. One click reads the league's settings, creates the profile and opens it. The card spells out the three steps. Compare-first and the troubleshooting notes moved under an "Advanced" fold.

- ✅ 2026-10-17 — **Yahoo NBA: no NBA option to connect a league; pull in Showtime and Exhibit 10.** User has a Yahoo NBA league **Showtime** drafting Sun Oct 18 at 4:00 PM PDT, and **Exhibit 10**, still filling, to import as a 12-team league with all its settings. **Game of Zones** is not needed yet (may not draft).
  - The Leagues tab's Yahoo card only listed NHL/NFL, and its compare/create flow only matched the NHL reference.
  - *Built:* NBA listing, and an NBA profile built from the league's own Yahoo settings (see `SPECS.md` → Yahoo NBA import).
  - *Pending (then done):* pulling both leagues. The stored Yahoo grant had expired, and only the worker can refresh it: the 4-hourly cron, or any Yahoo button in the app.
  - *Done:* once the user's click renewed the grant, both leagues were pulled and added as built-in profiles:
    - **Showtime League** `yahoo-showtime-league` (478.l.42091): 9-cat H2H, PG/SG/G/SF/PF/F + 4 Util (no C slot), 3 BN, 2 IL. Draft Sun Oct 18 4:00 PM PT, 90 sec. Real teams in Yahoo's order; the user is "Stone Cold Reaves Austin 🍻", pick 4.
    - **Exhibit 10** `yahoo-exhibit-10` (478.l.69840): 12 teams, 9-cat H2H, one C + 3 Util. Offline draft with no time or order yet.
  - The user's Yahoo account also lists "The Show", "Game of Zones Dynasty" and "Yahoo Prize Roto 252068". None were imported.

- ✅ 2026-10-17 — **Generic Fantrax TRAX50 Classic NBA H2H Points league type.** User will join one of Fantrax's public $50 TRAX50 Classic H2H Points leagues on Sunday or Monday, not necessarily the one pasted (`ffvbb7mbmuhrtn7v`, "TRAX50 Classic Draft (39)", draft Sun Oct 18 11:00 AM PDT). Wants a generic league type to mock with. The rules match the roto league's roster setup (4 G / 4 F / 1 C / 1 Flx, 6 reserves, no IR, 16-round snake, no trades, the same waivers). The differences:
  - **Scoring:** PTS 1, REB 1.25, AST 1.5, ST 2, BLK 2, TO -1.
  - **Lineup lock:** each player locks at his own team's first game of the week.
  - **2-week matchups:** Cup knockout week plus the next, the two All-Star weeks, and the Championship.
  - **Season:** stats end Apr 4, a week before the NBA season.
  - **Playoffs:** periods 19-21, top 6 of 12, seeds 1-2 get a bye, reseeded each round.
  - **Prizes:** $370 / $120 / $50. 3rd goes to the semi-final loser with more points.
  - **Standings tiebreak:** points for.

  *Done:* added as `fantrax-nba-classic-h2h-points`. The rules match the league's `getLeagueInfo`, and its eligibility is identical to the roto league's. A full 192-pick mock fills every lineup. See `SPECS.md` → Basketball templates.

- ✅ 2026-10-17 — **Roto: penalize missed games less, by filling them with replacement-level games.** User: in roto drafts, take each player's projected games played, and fill every game below the games cap with that many games of a replacement player at his position. So Kyrie, Embiid and Kawhi should be worth more in roto than in H2H, while more games still wins when all else is equal. Same message: the full TRAX50 Classic rules text (whole lineup locks five minutes before the first game of each weekly period, not per player; WW claims process at 10:00am ET; "churning" means a player claimed and dropped within one lineup period becomes a free agent instead of going to waivers; a Can't Drop List of elite players; only full 12-team leagues draft, and an unfilled league is dissolved and refunded; the draft order is set when the 12th team joins; no quitting within 12 hours of the draft). Follow-up, same session: with no games cap in TRAX50, durability should sit **between H2H and daily roto**, and players who sit back-to-backs (Embiid, maybe LeBron) take a big hit, because in a 4- or 5-game week you have to treat them as 3-game players. *Done:*
  - Roto fills missed games below the cap (82 where none is stated) with the replacement line at the player's position: 100% under daily lineups, 50% under weekly lineups.
  - Embiid and LeBron (`NBA_B2B_RESTERS`) get nothing filled under weekly lineups.
  - The TRAX50 profile now says the whole lineup locks at the period's first game, and it carries the waiver, churning, Can't Drop and league-fill rules.
  - Kawhi and Butler were suggested as further back-to-back resters for the user to confirm.

  See `SPECS.md` → category value.

- ✅ 2026-10-17 — **Fantrax TRAX50 Classic Draft (12), weekly NBA roto: check the rules, flag what's different, add it to the app for mocking.** User is looking at joining Fantrax league `igipngyxmuhscxf5` (draft today, Sat Oct 17 5:00 PM PDT, 16 rounds, 45 sec, random snake; $50 entry, $370/$120/$50 to the top three season totals). They pasted the rules summary and have never played weekly roto, though they expect it to be close to daily roto. Asked: do these look like Fantrax defaults, what else might differ from expectations, and if it checks out, add it so they can mock. *Done:* the league's public `getLeagueInfo` matched the paste (10 of 12 teams joined at the time). Added as `trax50-nba-classic-12` with 8-cat roto (no TO), no games cap, 4 G / 4 F / 1 C / 1 Flx, 6 reserves, no IR, weekly lineups, Fantrax multi-position eligibility and Fantrax ADP. A full 192-pick mock fills every lineup. The Util/Flx slot no longer shows on the board's position cell, and My Rank no longer mentions TO where TO isn't a category. Not modelled: weekly game counts and the cost of a mid-week injury. See `SPECS.md` → Basketball templates.

- ✅ 2026-10-13 — **Swap CBS Sports in for FantasyPros in the NBA projection blend ("yes, for now"), and make NBA mock drafting usable in the live app this week.** User answered "Want me to swap CBS in for FantasyPros?" with "Yes for now", and wants to see how the app mock drafts so they can run multiple NBA drafts through the rest of this week. So: CBS takes FantasyPros' 25% of the Hashtag 50 / ESPN 25 blend (provisional; revisit when a better source is settled), and the NBA work (PR #53) has to reach `main` — which the Cloudflare build deploys — with full mocks verified to run end to end on each NBA template. *Done:* CBS is in at 25% (rate-only, over Hashtag/ESPN games) in the embedded pool and the live route. All sources were refreshed today; the pool is now 547 players because FantasyPros' ECR list grew. Hashtag's show-All went Premium-only, so the pool keeps its 2026-10-01 lines with the free top 30 refreshed, and the page re-blends live only with a full Hashtag pull. Full mocks were verified through the real Draft Room buttons on all six NBA templates, with save/reload. **2026-10-15:** user: "merge it and finish this off so I can start running a mock draft" — PR #53 merged to `main` (the Cloudflare build deploys it). Later option, not built: keep Hashtag live via the user's Premium session cookie as a worker secret.

- 🔧 2026-10-11 — **Capture causes and counterfactuals, not a permanent named-player list.** Separate intrinsic remaining-season value from team-specific holding value. Inputs include ownership, prior/current production, deployment/ice time/PP role and confidence/freshness. Positional shortage raises hold value; crowding lowers usable games, especially at surplus positions. A third D on a roster short of D is costly to cut even if modest overall. Reliable goalie volume is a separate scarce role: Gibson is harder to replace than Skinner while Hellebuyck is unavailable, and this protection should be reevaluated when healthy volume returns. Healthy elite players like Kucherov should trigger a review failure if suggested as streaming drops. Confirmed season-ending absence is a generic current-season pickup exclusion, with player-specific news only serving as evidence; OUT/IR alone does not prove season-ending. Q/DTD remains assumed playing. Named choices are manager calibration examples with reasons and change conditions, not the future valuation formula. See docs/WAIVER_DECISION_LOGIC.md.

- ✅ 2026-10-11 — **Roster-first streaming for Yahoo NHL 135526.** Protect Mark Stone, Moritz Seider, Erik Karlsson, Shea Theodore, Filip Forsberg, Auston Matthews and Nikita Kucherov. Protect John Gibson specifically because this team is thin at goalie. Tommy Novak, Egor Chinakhov and Josh Doan are schedule-dependent drop candidates. Display each roster player’s full schedule/position fit before add suggestions. Crowded-day games have contingent utility (provisional 0.1 each), separate from guaranteed usable starts. Favor early-week usable games when one streaming slot can cycle within the four-add weekly budget; splitting that budget over two slots changes the plan. Calculate congestion from this roster, never hardcode Tue/Thu/Sat as universally unusable. Later: overall/team-specific ROS valuation and multi-step streaming paths.

- ✅ 2026-10-11 — **Waiver Lab follow-up: zero usable games, Sunday/Monday focus, injury and acquisition intent.** User reports every candidate showing zero usable games. Separate positional opportunity from an unresolved drop path. Default to Sunday claims effective Monday; retain explicit remaining-week planning for later cycling. Optimize all C/LW/RW eligibilities. Assume Q/DTD players play; definite OUT/IR players do not. Preserve one/two rostered IR stashes as holds, not streaming drops. Exclude confirmed season-ending injured targets (Igor Shesterkin), with sourced evidence; temporary injuries belong in a clearly labeled longer-term/IR watch lane. Elevate schedule-independent long-term acquisitions (Sidney Crosby example), then distinguish schedule streamers from good-schedule longer-term watch targets. Later: investigate slow starts via line/PP deployment, minutes, shots and shooting percentage versus career baseline; do not infer rebound from reputation alone.

- ✅ 2026-10-11 — **NHL now, NBA next: schedule-aware Waiver Lab.** Plan next week on Sundays and recalculate remaining games during the week. Among explicitly droppable players, count only games that fit the actual positional lineup after stronger players start; rank lowest usable games as drop options. Evaluate adds against the resulting open days/positions. Use league-specific waiver timing rather than NFL Tuesday assumptions; preserve daily versus weekly lineup semantics and long-term holds. Implemented shared NHL/NBA positional schedule matching, roster coverage/drop tables, per-swap net starts, acquisition-effective-date and add-limit inputs, manual sports bids, persisted ticket dates, daily/weekly separation, expected goalie-start inputs, complete-schedule validation/manual fallback and opt-in Sunday reports. Engine/API fixtures cover crowded nights, multi-eligibility, conditional/protected drops, delayed acquisition, weekly locks, goalies and NBA normalization. NBA live CDN returned 403 during development; verify its feed in deployment. Category impact, Roto caps and goalie minimum optimization remain separate work. See docs/SCHEDULE_WAIVERS.md.

- ✅ 2026-10-03 — **Turn the Off With Their Heads weekly process into reusable Waiver Lab calibration and verify Yahoo sync.** Preserved 22 complete/partial 18-team and 12-team bid observations through Week 4, including the user's $57 Egbuka, $21 Kraft, $0 Douglas, $17 Jameson Williams, $203 Saquon and $3 Jaylen Wright wins. The engine now separates the competitive lower-bid cluster, expected clearing price and outlier winner; uses same-player history first; consumes Yahoo team FAAB balances when supplied; and accepts per-player suggested bids, hard maximums, pass decisions, manager notes and primary/backup drop ladders. Yahoo sync now pages waivers/free agents, reads recent drop/commissioner transactions, identifies the eliminated roster batch, retains Yahoo roster slots/IR, and exposes current FAAB balances. Tuesday reports require a fresh Yahoo pool, record created/skipped/failed outcomes, and retry through 5am Pacific after a late player release. Both guillotine profiles are present and the live Yahoo grant refreshed them on 10/3; the 18-team roster reflected Saquon/Jaylen Wright, while the 12-team profile also returned a current available pool. Operating instructions are in `docs/FAAB_AUTOMATION.md`.

- 🔧 2026-10-02 — **NBA direction, part 3: Yahoo defaults confirmed, FP replacement, TO weight, recommender paths, Minus-1/H2H, Best Ball league, Sleeper template, hockey guardrail.** **(1)** User pasted Yahoo's default settings (help SLN6919) — all leagues: PG, SG, G, SF, PF, F, 2 C, 2 Util, 3 IL, 3 BN; H2H Points PTS 1 / REB 1.2 / AST 1.5 / BLK 3 / ST 3 / TO -1; H2H Categories and Roto: PTS, REB, AST, ST, TO, BLK, 3PTM, FG%, FT%. **(2)** Look for a **replacement for FantasyPros' 25%** of the projection blend; asked for candidates. **(3) Turnovers weigh 25% of a normal category** by default (Hashtag does this; user has agreed with Hashtag's rankings for years): equal weight overvalues low-TO, low-volume players, and fantasy basketball is volume-driven. Fits the default soft-punt of TO; user may punt it fully (0) or chase it (raise it, usually while punting AST) depending on keepers/dynasty, draft flow, or injuries in-season. **Draft UI: punt checkboxes only** — no clunky mid-draft weight tinkering; the recommender should adapt category emphasis live. Hashtag-style multipliers (0.25x-3x) are wanted later for in-season management. **(4) Recommender paths:** among ~6 suggestions, give options for the path ahead. Example after 3 rounds — strong PTS/REB/BLK/FG%, decent AST/FT%, weak 3PM/STL: 2-3 best absolute-value players early (only ~1 late, when builds matter more; sortable columns show BPA anyway), 2 that fill what's missing (labels like "BALANCE", "AST TIER DROP", "3PM TIER DROP"), 1-2 that lean harder into the build (high value on out-of-position players for that build when a position is crowded; labels like "PUNT 3PM OPTION", "OUT OF POSITION FG%"). **(5) Minus-1 / H2H.** User doesn't use Minus-1 (ignore each player's worst category) for the whole board, but Giannis shouldn't sit in the 30s without a punt: once Jokic/Wemby/SGA are gone, among flawed options (Edwards, Cade, Giannis) a total-anchor flaw matters less early because it can be punted; later, actual punt checkboxes handle it. Hashtag's "H2H" setting is some compromise (soft-punt the worst category? cap outlier z-scores?) — research how to not bury valuable players while still recognising the cost, and make it fit real draft flow (Giannis at 34 means never drafting him since he goes by ~10; thrilled at 8, not at 4). **(6) Best Ball and Lock-In are always points.** **Priorities:** finish the generic draft strategy, then lock in **Best Ball** strategy (draft-only format — more high-variance/high-ceiling players, maybe stacking; research wanted, user tried it once in football without success), then return to the finer details of the other drafts. **Lock-In:** discuss draft strategy first (maybe also favour variance), then in-season: which games to lock in, and reminder notifications. **(7) SBCFBL:** not until drafting is solid elsewhere; needs trade help, occasional deep-waiver evaluation; contracts tracked elsewhere (user will point to them). **(8) DARKO:** a good goal on top of our own availability layer, but too much before drafts. **(9) Remove the ADP guardrail in hockey too.** **(10) Sleeper Lock-In template:** commissioner-configured leagues, details per league as joined; for now 9 starters (PG, SG, G, SF, PF, F, C, 2 Util), 6 bench, 1 IR. **(11) Real Fantrax Best Ball league, TRAX10 Best Ball, ID 2g9d05jbmuaop7st:** $10, 12 teams, points; stats Tue Oct 20 2026 - Sun Apr 11 2027; draft limits 12 G / 12 F / 5 C; top 4 G + 4 F + 2 C count each period; **players eligible ONLY at their initial Fantrax primary position**; scoring AST 1.5, BLK 2, PTS 1, REB 1.25, ST 2, TO -1; no lineup changes, trades or claims; stats accumulate weekly Monday-Sunday; postponed games outside the period score nothing for it; **draft Sat Oct 3 2026 10:00 AM PDT, live online slow, 20 rounds, 2 hours per pick**, sleep 9pm-6am PDT, random snake order set when the league fills, autopick from queue then pre-rank then Fantrax rankings, roster can't be all one NBA team; prizes $100 / $10; NBA Cup games count except the championship. *Done so far:* (1) confirmed — the templates already match. (3) TO weight 25% (punt = 0; `categoryWeights` reserved for in-season). (4) basketball live recommender with BEST VALUE / BALANCE (`<CAT> TIER DROP`) / BUILD (`PUNT <CAT> OPTION`, `OUT OF POSITION <CAT>`) paths, and points NEED/CROWDED lean detection. (5) researched — adopted Hashtag's H2H −2 category floor (Giannis 5th, matching Hashtag's default list); G-scores, H-scoring, Minus-1 and DURANT H2H documented as options. (9) hockey guardrail removed. (10) Sleeper working roster. (11) the real TRAX10 Best Ball (5) league added with primary-only G/F/C eligibility; 'My slot' now names the user's team on a fixed real board. Research for (2) — CBS Sports is the best free FantasyPros replacement (season totals with attempts; GP optimistic) — and for (6) Best Ball strategy is in `docs/NBA_PLAN.md`. Open: which TRAX10 team is the user's; adopt CBS?; Best Ball strategy build; Lock-In strategy discussion.

- 🔧 2026-10-01 — **NBA direction, part 2: My Rank is pure value order, projection blend, league templates, data questions.** User, verbatim intent: **(1) No ADP guardrail on My Rank.** "Don't hold onto a rule that a player can't have a MyRank greater than 5-15 picks from the ADP" — that should absolutely be possible, especially late. The model performs no math on My Rank; **My Rank is simply the order of the player's total value to me right now** (league value plus factors such as VORP, scarcity, etc.). **(2) Make the league value column sortable** like ADP, ECR and My Rank. **(3) Cs get no inherent bonus.** If they score more fantasy points, don't double-count; if elite vs middle vs replacement tiers really differ, let the valuation metrics show it — never a flat "if C then +1 fppg". **(4) Points vs categories confirmed:** Sabonis/Adebayo over Holmgren/Kessler matches expectations for points leagues, which reward counting-stat volume (usage and minutes correlate highly; rebounds are well rewarded) unless a league heavily penalizes misses/TO/fouls or overvalues specialist stats. The **stretch big** (Holmgren, Brook Lopez of old) is a top category archetype: 3PM from a C slot where rivals' Cs give zeros, 5-8 rebounds while guards like Harden cover the rest, team-carrying blocks (win BLK with one elite blocker plus 1-2 strong ones), and an elite blocker who isn't a FT% anchor is worth more than the one-dimensional points sum. Sabonis/Zion brute-force points; in categories, their FT% (punt it, or stack FT% impact to offset), missing 3PM, or a C logjam that piles up unneeded rebounds while tanking FT% are real costs. **(5) Leagues.** Synced in FantasyPros (pull from there if possible): 4 Yahoo + 1 Fantrax. Fantrax **SBCFBL** is a dynasty contract league whose rookie draft already happened (days after the NBA draft) — add it for **in-season management soon**. **Game of Zones** (Yahoo) is an **8-team auction keeper Rotisserie** league run much like the two football auction keeper leagues (the idea came from this one). The other 3 Yahoo leagues are H2H Categories with differing settings/sizes; details later if FantasyPros can't supply them. **Templates wanted for public prize types to join in the coming days after mocks:** Yahoo H2H Points, Yahoo H2H Categories, Yahoo Rotisserie, Fantrax Best Ball, Fantrax H2H Points, Fantrax Roto, Sleeper Lock-In — say so if settings can't be found publicly. **(6) Sources.** Keeps supporting Hashtag's creator. May subscribe to Basketball Monster for projections; weighing its value over what we have. Test Fantrax projections with league ID **xna4w7nnmona530f** (does the ID need to match?). DARKO: does it cover our exact categories, project forward in our time frame, and react to injuries/role growth within ~2 days (something BBM is trusted for)? A home-grown system is a later, massive lift. **Agrees with the two columns** (our blend for My Rank; the platform's own projection as the opponent view). **Blend now: Hashtag plus two other reliably available sources**, preferring the fastest-updating; Sleeper and/or ESPN together at most **25%**. Still to assess: BBM worth paying for, DARKO sufficient, Fantrax or Yahoo tappable. **(7) Schedule.** NBA Cup: user recalls only the Cup final doesn't count for fantasy. Platforms treat weeks differently (e.g. is the All-Star break one long week?) — affects transaction resets, streaming and matchups; model per platform/league. **(8) Later, in-season:** a blend of projections and actual averages for pickup decisions. *Done so far:*
- **Built:** (1) and (3): basketball My Rank is the order of value, with no ADP guardrail and no positional premium. (2): league value column sorts. (6): blend is Hashtag 50 / FantasyPros 25 / ESPN 25, attempts without FantasyPros, plus a live `/api/nba/preseason-projections` refresh.
- **Added on the way:** per-platform positions (Yahoo via Hashtag, Fantrax via a league's playerInfo, Sleeper) and per-platform ADP (Fantrax, Sleeper) so each template drafts against its own market.
- **Category engine and templates:** ungated for basketball with volume-weighted FG%/FT%. Templates built: Yahoo H2H Cat, Yahoo Roto, Fantrax Best Ball (provisional, from the only public league found, 2019 TRAX25) and Sleeper Lock-In (provisional roster). Fantrax H2H Points and Roto settings aren't public — asked for a lobby league ID.
- **Research:** answered in `docs/NBA_PLAN.md` → Progress. Fantrax league `xna4w7nnmona530f` is SBCFBL: eligibility, periods and rosters come through, but no projections and no contracts. DARKO is next-game per-100, updates after every game, has no games played and names no injury news. Yahoo's Week 7 and All-Star Week 17 are 14 days; only the Cup final doesn't count; Fantrax's All-Star break is one long period. FantasyPros sync needs each league's MyPlaybook link and returns rosters, not settings.
- **Open:** hockey's ADP guardrail; SBCFBL import needs NBA names in the Fantrax importer; Game of Zones and the three Yahoo H2H Cat leagues await settings; in-season projection/average blend; schedule grid; position-balance recommender.

- 🔧 2026-10-01 — **NBA direction, part 1 of several (user is still reading and will add more): projection sources, schedule, positions, categories.** Full writeup in `docs/NBA_PLAN.md` → "User direction (2026-10-01)". In short: **(1) Sources.** User doesn't see FantasyPros as a reliable NBA source; it's fine as one input to a collective average only if it projects its own stats. Trusts **Yahoo and Fantrax** more, partly because opponents mostly see those platforms' projections in-app. Likes **Hashtag Basketball** (has Premium) and rates **Basketball Monster** similar or better (no subscription known); asked what's accessible with/without a subscription and for other projection sources to vet. **(2) Schedule.** Uses Hashtag's **Advanced Schedule Grid** constantly for NBA, NHL and MLB; we can build our own from schedule data. Critical in-season for all three sports; minor at the draft. **Playoff-schedule tiebreak for My Rank (low-medium priority):** only sways a near-tie (e.g. one player plays 3-5 more games across 2-3 fantasy-playoff weeks), never something like Giannis over Wembanyama. Needs a solid schedule integration and per-league confirmed playoff weeks; **weight is 0 when the playoff weeks are unknown or uncertain.** **(3) Positions: don't repeat the NHL F/C treatment.** In basketball, F and C are different positions (in hockey C is a subset of F); Yahoo hockey has no Flex/Util so eligibility mattered hugely there; basketball contributions are more even, players are often F and C, and Util adds flexibility. Multi-eligibility is slightly more valuable but evens out on a balanced roster; it matters in heavy punt builds (example: hard-punt FT%, soft-punt 3PM and AST — anchors like Giannis/Zion/Gobert, then value guards who supply AST/3PM regardless of FT%, inflated over yet another mid-round C because late Cs are easy to find). **Points-league recommender:** ignore position until the roster leans too far (e.g. six rounds in, three PG-only and no PF-eligible → stop recommending PG-only and boost PF increasingly until one is taken), judged on full multi-eligibility (three PG/SG still wants a PF but barely penalizes another PG-only; with three PG-only, a PG/SG counts as an SG). **(4) Categories (H2H and Roto).** Category scarcity matters more than position: z-scores (as Hashtag and BBM do), VORP/VORS-style metrics. FG%/FT% must be **volume-weighted** (10 FTA/g at 88% beats 4 FTA/g at 92%; 10 FTA/g at 65% forces a FT% punt; 1.5 FTA/g at 65% barely matters). Value scarce categories earlier. User's experience, to be checked against data: 3PM easy on waivers, steals somewhat, mid-level points/rebounds too; anchor-volume FT% and FG% almost impossible to find late or free; elite assists and blocks hard to find free; 20+ ppg rare after the mid-rounds without baggage; a strong points foundation can then be won by streaming. Usually soft-punts TO, especially early, then reassesses — but punting AST means not punting TO. Punting and dynamic draft strategy to be discussed during live drafts later. *Documented, nothing built yet.* Answered: the current `proj` is FantasyPros' stat projection (season totals), not its rankings. Checked access: Hashtag's full projections with attempts and Yahoo/ESPN/Fantrax eligibility are free via the page's show-All postback; Basketball Monster's free page is 2025-26 actuals and its projections are subscriber-only; ESPN's unofficial API and Sleeper carry free 2026-27 projections; Yahoo waits on API provisioning; Fantrax projections not found publicly. Sleeper's NBA schedule has 80 of 82 games per team (NBA Cup knockout games come in December). Data check on Hashtag projections agrees on FT%, elite AST and points, steals and 3PM, and adds that FG% and ~1.5 bpg are available late through low-usage centres. Open: drop the small C positional premium from the points My Rank? (proposed yes).

- ✅ 2026-10-01 — **NBA build kicks off (new session).** User: start with step 1 of `docs/NBA_PLAN.md`'s build order — the `nba` sport pack plus a points-scoring Yahoo reference league, since it needs none of their league details — and ask the plan's §Open questions in parallel; they'll answer as they join leagues. Three NHL findings restated up front: `isCategoryLeague()` is hardcoded to `SPORT.id==='nhl'` (the main blocker, 9-cat is NBA-native); `leagueType:'bestball'` exists but behaves as redraft (Fantrax Best Ball needs semantics, not a new type); draft order lives only in `overall`/`posInRound`/`slotForOverall`, so 3rd-round reversal is localized. Working agreements: ship via PR against `main`, never force-push; other sessions edit `main` concurrently, so sync before starting and before pushing and prefer an existing mechanism over a parallel one; `npm test` (all nine suites, same as CI, from the repo root after `npm install`) must pass before any push; fetch external data with curl, not python urllib (the agent proxy 403s it); nothing between `FANTASTIC_2026_STRATEGY` and the `// ---------- LEAGUE PROFILES` banner. **NHL tail:** user may still join a Yahoo Roto Public Prize league in the next day or two; the roto profile already exists, so no new work — **don't pre-emptively touch NHL code.** *Done: step 1.* Built the `nba` sport pack, composite G/F/Util roster slots (one `slotGroups` mechanism shared with hockey's Fantrax F, which keeps its exact behaviour — the only NHL-side edits are pack data plus `addRadar`, all NHL suites unchanged and green), a 335-player 2026-27 pool (Yahoo ADP / FantasyPros ECR / FantasyPros projections rescored through league points, with Sleeper attempt rates), the `yahoo-nba-public-points` 12-team Public Prize reference league on Yahoo's documented default points and roster, an NBA points My Rank with the same draft-safe ADP guardrail, NBA headshots and the "My slot" control. Also fixed a pre-existing trap found on the way: the Leagues tab's starters editor listed football positions only, so saving any hockey or basketball profile from the form wiped its lineup; it now lists that sport's own slots. Open questions asked in chat; research sharpened two of them — "Lock-In" is Sleeper's mode, and Yahoo's similar High Score is not offered for Public Prize. Behaviour in `SPECS.md` → "Basketball (NBA)"; findings, what step 2 still owes and the hand-refresh method in `docs/NBA_PLAN.md` → "Progress".

- 🔧 2026-10-01 — **NHL drafting winding down; NBA is next, in a fresh session.** *(NBA build in progress — step 1 shipped 2026-10-01; see the entry above and `docs/NBA_PLAN.md`.)* User may be done drafting NHL. Still hunting a **Yahoo Roto Public Prize** league for ~2 more days, but those are having trouble filling; if none fills, NHL drafting is done and NBA begins. Asked to wrap up this session, fold anything unfinished in, and prepare a handoff. **NBA requirements captured for that session** (full writeup in `docs/NBA_PLAN.md`): platforms **Yahoo, Fantrax and Sleeper for certain**, possibly one or two more depending on factors. **Fantrax Best Ball** must be implemented — NHL had no equivalent, its roots are in NFL fantasy, the user knows the format, and the app does not support it at all yet. **NBA "Lock In"** (or similarly named per-league feature) must be planned for. League types: **H2H Points, season-long Points, H2H Categories, Roto**. Lineup cadence: **daily-changers, weekly-lineups, Lock-In, Best Ball** — mostly in-season concerns but they still matter at the draft. Draft formats: **snake, auction, snake with 3rd-round reversal, and linear** (non-snaking, common in dynasty). Retention: **redraft, dynasty, keeper, possibly with a salary/contract component**. Explicit direction: **start with the simple use cases, then build out.** Also closed the last loose end from the NHL work — `tests/yahoo-nhl.test.mjs` existed but was missing from `npm test`, so CI never ran it; all nine suites now run.

- 🔧 2026-09-29 — **Ship a testable Waiver Lab partial now, then calibrate it against this week's already-made claims.** User wants a working version they can critique before next week's waiver run rather than waiting for the full projection/transaction engine. Implemented on PR #51: a **market-discovery rank** that combines roster % with a source+metric-local trend percentile for triage only; report sorting by model recommendation, discovery, roster %, recent trend, or ROS rank; and persistent per-player verdicts (`agree`, `too_high`, `too_low`, `wrong_drop`, `would_not_claim`, `needs_context`). This creates a concrete supervised-feedback loop without pretending the current guillotine-calibrated FAAB formula is a universal waiver model. Immediate test goal: does the candidate set surface the same players the user considered, does the proposed drop make sense, and where is the model materially too aggressive/passive? Use this week's historical/manual claims as labels, then improve the general waiver ranking and bid logic before next week.

- 🔧 2026-09-29 — **Waiver candidate discovery: roster percentage + recent add momentum first; projections need a freshness/scenario layer before we trust them heavily.** User explained the practical mobile workflow: after evaluating their own roster/drop values, they sort the platform's available-player list by **roster %** and by the platform's recent **adds/trend** field, then scan deep enough to catch almost every relevant candidate. These metrics are primarily a fast discovery filter, not proof of player quality. They can lag on Tuesday/very soon after games because many leagues have not processed waivers and breaking news has not yet propagated through manager behavior. First implementation now supports generic market metadata fields on available-player rows: `roster_pct`, `roster_trend`, `trend_metric`, `trend_window_hours`, `trend_source`, `metadata_updated_at`; the Waiver Lab report displays them with source/window intact and does **not** collapse different metrics into one score. Yahoo source sync now requests its official `percent_owned` sub-resource and records ownership value + delta when available. Source research: Yahoo official API directly supports percent-owned and league transactions; Sleeper's official public API directly supports trending add/drop counts with configurable lookback (default 24h) but does not document global roster %; ESPN's widely used fantasy endpoints expose percent-owned/percent-change but are unofficial/unsupported, so use with health checks/fallbacks; FantasyPros remains useful for synced-league waiver availability/recommendations, injuries/news, rankings and projections but is not equivalent to platform add momentum. **Projection warning captured:** platform point/stat projections can update slowly and can blur mutually exclusive injury outcomes. Example discussed: with Breece Hall uncertain, a useful model is not simply "Hall 7-8 / Braelon Allen 9"; it should preserve scenarios such as Hall active → Hall ~normal workload and Allen backup workload, versus Hall inactive → Hall 0 and Allen lead-back workload, with an availability probability/confidence. Future projection requirements: incorporate yesterday's game, material news from the last several hours, source timestamp/confidence, and scenario branches for unresolved role/injury outcomes. For v1, projections remain secondary context; roster/drop logic + fresh news + market discovery can override a stale host projection. **Do not bake in** a season-stage kicker/DST tendency yet: user sometimes finds a strong K or DST after another manager drops them and then holds that player ROS, so K/DST churn behavior should emerge from player value/roster state rather than a hardcoded early/late-season rule.

- 🔧 2026-09-29 — **Generalize Waiver Lab beyond the guillotine FAAB engine and price the transaction path.** User clarified three separate league-rule dimensions that must not be collapsed into one "waiver" setting: (1) **continuous waivers** (public-prize hockey; user's Sleeper dynasty leagues; likely some MFL) where there is no post-clear free-agent window, versus **waivers → free agency** (user's Yahoo football and ESPN examples) where a low-demand player may rationally be left unclaimed; (2) **FAAB** versus a **rolling/persistent waiver-priority list**; and (3) whether a successful priority claim sends the manager to the back / whether priority later resets. Waiver Lab now records `waiverProcessing`, `waiverMethod`, `waiverPriorityBehavior`, and `zeroBidAllowed` per league and copies them onto tickets. **New hard constraint from 9/29:** in the user's bid-based leagues, bid dollars also determine processing order — a $10 claim runs before a $6 claim and the user cannot manually promote the $6 claim ahead of it without changing the bid. The plan therefore sorts by bid descending and records `bidOrderLocked:true`; price and preference cannot be modeled independently. **Drop logic also clarified:** evaluate the roster before the waiver pool and classify players as `dead` (drop outright), `replaceable` (churn/streaming slot), `conditional` (drop only for a meaningful upgrade), or `protected` (no generic auto-cut; acquisition must justify it). The engine now separates **lineup displaced** from **suggested drop**; it no longer treats the player leaving the optimal starting lineup as the roster cut. K/DST default to replaceable when unclassified, conditional cuts require the incoming player's ROS rank to be better, and protected/unclassified players remain unresolved instead of being invented as cuts. Decision policy remains: do **not** normally spend FAAB on a player expected to be dropped again before the Sunday slate, especially a temporary K/DST slot cycle; $0 is the default for that class, with ~$1 (occasionally $2) defensible only when the contingency payoff is meaningful. Treat season-long targets separately. Search free optionality first: open IR, pending OUT/IR eligibility, or an expendable IR occupant can make a claim effectively no-drop. **Pre-drop insight:** a truly dead player can sometimes be dropped before claims to collapse claim complexity (e.g. two dead roster spots × 15 desired candidates can otherwise require duplicated branch claims); preserve the rostered player only when its branch flexibility is worth that extra work. Claims sharing the same drop form a mutually exclusive waterfall, and position caps can add "take at most one of these RBs" branches. **Do not yet model** the observed early-season tendency to hold drafted/speculative players and use K/DST as churn slots more often; record it and calibrate later. **Still to build:** automatic transaction-path/hold-horizon classification, explicit open-slot/IR capacities, dependent claim waterfalls with positional caps, and the weekly multi-league "waiver ticket list" view comparable to FantasyPros' beta planner.

- ✅ 2026-09-28 — **Make the page a little wider (5-10%) to see more without scrolling.** *Done.* The main content column's cap went from 1500px to 1620px (+8%); every card, the draft board and the category columns scale with it, so on screens wider than 1500px more of the Best Available stat columns fit before horizontal scrolling.

- ✅ 2026-09-28 — **Load the completed TRAX50 Fantrax draft so it counts toward exposure.** User supplied the Fantrax draft-results CSV for TRAX50 Classic Draft (76); their team drafted 8th with Kaprizov, Sorokin and Kempe. *Done.* The `trax50-classic-draft-76` profile now carries all 192 picks as `initialPickNames` (verified against snake order for every row), the real team names, slot 8 / **Tkachuk Norris** as the user, and board-only fallback rows for four picks missing from the pool (Barkov, McKenna, Stenberg, DiVincentiis). Spelling mapped to the pool (Stützle, Slafkovský, Lafrenière, Dan Vladar) and the forward is written `Elias Pettersson (C)` so he can't resolve to the Vancouver defenceman. `mySlot` joined the fields a `liveDraftRevision` bump upgrades, since the already-seeded cloud copy had no slot. Found and fixed along the way: a setup saved before an official board existed (mock picks in the same league) would have replaced the real board in the Draft Room and fed exposure the mock roster; a complete official board now wins whenever the saved setup never seeded it, in both the client and the worker's exposure route, and exposure strips position qualifiers from names.

- ✅ 2026-09-28 — **Yahoo H2H Categories draft tooling (league 3175, drafting Mon Sep 28 10:00pm PDT), then Roto.** User wants: (1) a test H2H Cat league if missing plus a profile for **Yahoo Prize H2H-Cat 3175 PRIZE 50** (12 teams, C/C/LW/LW/RW/RW/D/D/D/D/G/G + 4 BN + 2 IR; G, A, +/-, PPP, SOG, HIT; W, GAA, SV%, SHO; daily lineups, 4 adds/week, 3-goalie-game minimum); (2) per-category projection columns on the draft list, category leagues only, whole-season blended projections (≤1 decimal counting stats, ≤3 decimals rate stats); (3) red-white-green 3-colour scale per column, thresholds chosen so rounds 1-3 read mostly green, rounds 7-12 mixed, late picks show only a couple of greens; (4) My Rank rebuilt on category scarcity/value + positional replacement like the points model; (5) recommendations that react to which categories my team is strong/weak in; (6) replace the streaming sliders in category leagues with per-category **punt** checkboxes that remove a category from projections, My Rank and recommendations; (7) a my-team table under the draft board (average row + total row, coloured with white = league median). Roto (BLK instead of HIT) next, for a draft Tue/Wed; reuse the same machinery for NBA later this week. *Done for H2H Cat; Roto inherits it.* The test league already existed (`yahoo-nhl-public-categories`); added `yahoo-prize-cat-3175` with the exact settings and an unset draft slot (set it with "My slot"). Category leagues (H2H Cat and Roto) now show ten projected whole-season columns on Best Available from the blended NHL Fantasy Data + Hashtag Hockey feed (GAA now carried through from NHL Fantasy Data), coloured by percentile within the draftable population with buckets tuned on the live pool: rounds 1-3 average ~3.9 green / 1.2 white / 0.6 red cells, rounds 7-12 ~1.8 / 2.0 / 1.9, rounds 13-16 ~1.1 green. My Rank now uses draftable-pool z-scores (goalie SV%/GAA volume-weighted), a damped goalie weight, positional replacement VORP, and the same draft-safe ADP anchor as points leagues with wider caps (6/15/25). Punt checkboxes replace the streaming sliders; a punted category leaves My Rank, the fit logic and the colours. Recommendations weight categories where my team trails the league and down-weight ones I lead; each shows a coloured category strip. New "My projected categories" table under the board: average and total rows, white = league median. **Roto still to confirm:** same engine with BLK; H2H-specific punting is available there but untuned.

- ✅ 2026-09-28 — **Distinguish same-name players by position.** User: "just distinguish them by the positions they play. the older Pettersson plays forward, the younger plays D." So `findPlayer()` should stop being purely name-keyed and use position to break a tie between two real players who share a name (Elias Pettersson F, id 8480012, and Elias Pettersson D, id 8483678, both Vancouver). *Done.* `findPlayer(name,pos)` takes an optional position, and also parses a qualifier written into the name (`Elias Pettersson (D)`) so saved keeper/trade/queue strings can disambiguate themselves. Each match tier now collects every candidate and picks: by position when one is supplied, otherwise the better-ranked player deterministically, so a bare name always resolves to the same person instead of depending on pool row order. Four new assertions cover both Petterssons by position, the parenthetical form, stability of the bare lookup, and that unambiguous lookups are unchanged.

- ✅ 2026-09-28 — **Fantrax NHL league is F/D/G, not C/LW/RW — plus a colour tweak.** User confirmed their one Fantrax NHL league (the only one they expect to join this season) rosters **F, D, G** only: forwards are not split into C/LW/RW. That independently confirms the single-position finding from 2026-09-27 — nobody is both F and D, and nothing intersects G, so there is genuinely no multi-eligibility to fetch there. Wants **F in blue** and F/D/G used throughout that league's mocks, recommendations, lineups and waivers; and after using the new colours, **C green and LW blue** (swapping yesterday's two), RW purple / D yellow / G red unchanged. **Fantrax ADP: another session may already be on it — user will confirm first, so deliberately NOT built.** *Done.* Recoloured, with a new `--posf` blue for F (shares LW's blue since a league uses one or the other). **Note another session had already built F/D/G support on main while this was in flight** — `rosterPositions` + `rosterPositionOrder()` + `rosterEligiblePositions()`, a `fantrax-nhl-weekly-points` profile, and Fantrax ADP (so the ADP hold was right). Theirs is better than the mechanism drafted here: it *projects* eligibility onto the league's slots at point of use instead of destructively folding the pool, so switching leagues can't corrupt it. Dropped the duplicate and kept theirs. What remained mine: the recolour; making `posCell()` render the **roster projection** so the Fantrax board actually shows **F** (main deliberately kept displaying C/LW there, which conflicts with what the user asked for — the underlying eligibility is still untouched, so switching back restores C/LW); and having the Fantrax importer derive `rosterPositions` from the league's own `rosterInfo.positionConstraints` instead of relying on the hardcoded profile. Confirmed the VORP My Rank needs no change: replacement level is computed per active position, so an F/D/G league prices against F/D/G replacement and the centre-only idea has nothing to attach to. **Three pre-existing pool defects found while testing and fixed:** (1) **Tarasenko and Martinook each appeared as two rows** sharing one `nhl_id` — the NHL feed lists a traded player once per team and the original build never deduped, so either could be drafted twice in a single mock; (2) **two different Elias Petterssons play for Vancouver**, and the name-keyed ADP/ECR merge gave the defenceman the forward's market rank plus his C eligibility, producing an impossible `D/C` — repaired to plain `D` with the borrowed rank removed; (3) the categories and roto reference profiles share `PLAYERS_CSV_NHL` but carried **no `poolDataRevision`**, so a corrected pool would never have reached their already-seeded cloud copies — added. Pool 400 → 398. boot-smoke now asserts no duplicate id, no D-plus-forward eligibility and no multi-eligible goalie. Caveat recorded: `findPlayer()` is name-keyed app-wide, so the two Petterssons remain indistinguishable to keeper/trade/queue lookups.

- ✅ 2026-09-27 — **Added Yahoo Prize H2H-Pts 141304 at draft slot 4.** New profile `public-points-league-2` inherits the existing 12-team Yahoo Public Prize H2H Points roster, scoring, daily-lineup, acquisition and goalie-minimum behavior. It is linked to Yahoo league ID 141304, starts with an empty 192-pick board, and uses placeholder team names until the live board/API supplies the actual opponents. The completed 135526 profile and its draft history are unchanged.

- ✅ 2026-09-27 — **Added three mock-ready NHL format profiles with format-specific advice.** Preserved the existing Yahoo Public Prize daily H2H Points scoring and behavior; added a Fantrax Classic weekly H2H Points reference using Fantrax scoring, 5F/3D/2G, six reserves, no IR, low weekly streaming priors, live Fantrax ADP and a bounded seven-day game-count modifier; and completed the Yahoo Public Prize Categories/Rotisserie path with per-category z-scores, breadth/floor, positional replacement, roster-balance fit and goalie-category construction. Category profiles now show `Cat` rather than leaking the Yahoo fantasy-points projection. My Rank remains intrinsic/format-specific while the live shortlist adds platform market timing and roster context. Exact live-league IDs, eligibility, lineup locks and template drift are documented in `docs/NHL_FORMAT_PROFILES.md` for confirmation after the user joins tomorrow's leagues.

- ✅ 2026-09-26 — **Started the in-season Waiver Operating System with the requested two-pilot workflow.** The existing FAAB Lab is now **Waiver Lab**, preserving the guillotine bid engine while adding saved decision context and per-user/per-league waiver tickets. A recommendation can become a ticket carrying the candidate/drop, bid range or waiver route, deadline, team direction, draft-order rule, trigger, rationale, originating report, and snapshot timestamp. Tickets move `draft → approved → submitted → verified`, or to `not_won`/`cancelled`; the app deliberately requires manual host-platform submission and a fresh source readback before verification. No private FantasyPros keys or live roster data are committed. The first pilots are **Off With Their Heads** — the original Yahoo 18-team guillotine, currently 16 alive, with Josh Allen and De'Von Achane — and **GSB Fantasy Football**, the Sleeper dynasty league; dynasty direction and waiver rules default to unknown rather than being assumed. Next league-intake priority remains **AEO Keepers**, then **AEOK Auction**.

- ✅ 2026-09-27 — **Drop the F chip, recolour positions, and make eligibility league-accurate.** (1) No F chip and no bare F — just list every eligible position slash-separated. (2) Recolour keeping the same shades: **G red, C blue, LW green, RW purple, D yellow** (so C and RW swap, G takes C's old red, RW takes C's old blue... net: C red→blue, RW blue→purple, G purple→red; LW/D unchanged). (3) **Eligibility must match the platform/league currently selected** — Fantrax may list a player C/LW while Yahoo lists the same player C/LW/RW, and the right one must show per league. Matters for the draft and for in-season pickups/trades/start decisions. User asks whether we can pull eligibility from Yahoo and Fantrax yet, and whether the Yahoo API read has to be fixed first. *Done / answered.* (1) **F chip was already gone** — another session removed it (`5769c62`), `posCell` already renders slash-separated positions only. (2) **Recoloured**: `--posc` blue `#60a5fa`, `--posrw` purple `#c084fc`, `--posg` red `#f97066`; LW green and D yellow unchanged. (3) **The per-platform eligibility mechanism already existed** and is complete end to end — `p.eligibility{yahoo,fantrax,fallback}`, `eligiblePositions(p,platform)`, `applyPlatformEligibility`, `platform` on league profiles, `yahoo_pos`/`fantrax_pos` CSV columns, and `platformEligibility` in the cloud BACKFILL list. What is missing is **data**, not plumbing: only one hand-entered player (Jason Robertson). So the Best Available header now states which source the position column is showing and warns when no platform eligibility is loaded, rather than passing FantasyPros off as Yahoo's. **Can we pull it? Fantrax: no.** Verified its public feeds — `getPlayerIds?sport=NHL` (9045 players) and `getAdp?sport=NHL` (926 rows) both carry exactly ONE position per player, zero multi-position entries, so filling `fantrax_pos` from them would wrongly *narrow* genuinely multi-eligible players. League-scoped `getLeagueInfo.playerInfo` might carry more but needs a real Fantrax league ID. **Yahoo: no, and not because of our code** — `yahooLeagueEligibility()` already exists in worker.js and pulls per-league `eligible_positions`; it is blocked on Yahoo provisioning the app, per the 2026-09-26 entry (confirmation form submitted 9/26, Yahoo says 1-2 weeks, so roughly 2026-10-03 to 10-10). So yes — the Yahoo read has to clear before Yahoo-accurate eligibility is possible, and there is nothing to fix on our side. **Bonus finding:** Fantrax publishes its own ADP with no auth, which would be the correct market anchor for a Fantrax league (we only have Yahoo ADP). **Also fixed a pre-existing red test on main**: `tests/yahoo-nhl.test.mjs` asserted 2 outbound Yahoo calls, but `/api/yahoo/league-settings` now also pulls eligibility, making 3. Count corrected, behaviour untouched.

- 🆕 2026-09-27 — **Resolved: skip the FAAB Lab's downloadable `.ics`, go
  straight for agent-placed Calendar events naming the actual weekly bids.**
  User: *"I don't care about downloading a new ics. I have calendar events
  now, agents also have access to my Google calendar, we can setup those
  calendar events and reminders from the FAAB Lab results each week. as in,
  the agents will place on my Google Calendar the players I plan to bid on
  and how much to bid on them."* Concretely: instead of (or before) a code
  path that generates a static `.ics`, a session with Calendar access reads
  that week's FAAB Lab recommendations and creates/updates the relevant
  event(s) directly — via `mcp__Google_Calendar__create_event`/
  `update_event`, the same tool used for the 5 generic reminders above —
  with the specific players + bid amounts in the title/description, not just
  "waivers due." **Explicit fallback if that proves too ambitious**, in the
  user's own words: *"we will just keep the repeating generic reminders on
  the calendar, and I will log into the app to check the waiver suggestions
  and just enter them manually until we get it more automated later."* So
  the 5 existing generic recurring events (see the entry below) are the
  floor, not a placeholder to be torn out — they stay working exactly as-is
  regardless of how far the automation gets. **Not built yet** — this is the
  direction, not an implementation. Whoever picks this up next needs: (1) a
  read path into that week's FAAB Lab output (recommended bids per league),
  (2) a decision on whether to update the existing 5 generic events in place
  (adding specifics into the description) or create separate per-league
  "your claims" events alongside them, and (3) confirmation this runs
  automatically on some schedule (a Routine/cron) rather than requiring a
  human to manually trigger a session each week — which is the actual point,
  since manual-trigger-required isn't meaningfully more automated than
  logging into the app.
- ✅ 2026-09-18 — **5 live Google Calendar waiver-deadline reminders, created
  directly via the Calendar MCP tool (not stored in this app).** Once the user
  connected a Google Calendar connector, real recurring events were created on
  their **Fantasy** calendar (`nhi222bkao6k4lkpqe051rv5c4@group.calendar.google.com`),
  each with a 1-hour-before popup: **"Waivers due — Yahoo ×4, ESPN, Die-Nasty,
  Peak D (Wed run)"** (Tue 10–11:59pm PT — covers Corrupt Commish, Degenerates
  Anonymous, Fantastic Keeper Auction, AEOK Auction, SCG IRS/ESPN, Die-Nasty's
  weekly clear, and Peak D23/24/27/28's Wednesday unlock), **"⚠ GSB waivers due
  (1 day earlier than the rest!)"** (Mon 10–11:59pm PT), **"NCAA (MFL) waivers
  due"** (Wed 4–5pm PT), **"Peak D waivers due (Thu→Fri run)"** (Thu
  10–11:59pm PT), and **"Peak D waivers due (Sat→Sun run)"** (Sat
  10–11:59pm PT) — Peak's three-times-a-week 1-day-hold cycle needed all three.
  Exact times came from screenshots of each platform's real waiver settings
  (Yahoo's own help docs confirm "Game Time - Tuesday" = claims clear
  11:59pm PT Tuesday; Sleeper/MFL/ESPN times were user-supplied from the
  actual settings screens). **These live outside this repo entirely** — no
  code, no KV, nothing `git log` or a KV dump will ever show — so a future
  session has no way to discover them except this note. **Known overlap risk:**
  a *separate*, later-built feature also touches this ground — the in-season
  FAAB Lab's Tuesday reports (✅ 2026-09-16 entry below) offer a **downloadable
  recurring `.ics`** for the same guillotine-league Tuesday timing. As of this
  writing the user hasn't imported that file (checked: only the 5 events above
  exist on the Fantasy calendar), but if they ever do, that guillotine slice
  would double up with the "Waivers due — Yahoo ×4..." event above. Worth
  reconciling into one system before both are actually in use — either fold
  the FAAB Lab's leagues into these live events, or have the live events step
  aside for whatever the FAAB Lab produces.
- 🆕 2026-09-26 — **Yahoo "List my leagues" still 403s after Yahoo approved API access.** User got Yahoo's approval email, signed and returned the agreement several days ago, but the Leagues tab's Yahoo league listing still fails with a 403. Diagnosis (no code change yet): the stored grant in KV (`yahooAuth:default`) is almost certainly from *before* Fantasy access was granted. `getYahooAccessToken` only refreshes that grant, and a refresh keeps the original consent's scopes, so it never gains Fantasy permission. Fix is user-side: Disconnect in the app → revoke the app under Yahoo Account Security → Connect Yahoo account again (fresh consent) → List leagues. If it still 403s, check the Yahoo Developer console that the app now shows Fantasy Sports → Read and that its Client ID matches the one "Status" reports. If Yahoo says the agreement is still pending, it's a Yahoo-side wait. A 403 saying `admin only` / "Only the admin can connect" is the app's own admin check instead. **Update, same day:** user did the full re-consent (revoked at Yahoo, Disconnect, Connect). Yahoo's consent page listed Fantasy Sports Read, and Status shows a grant made today, but NHL league listing still 403s with `"This application is not authorized to perform this action."` So the token's scope is now fine, and the denial is on Yahoo's side for the app (client ID) itself. Either Yahoo hasn't turned on Fantasy API access for this app after the signed agreement, or the approval covers a different app/client ID than the one deployed as `YAHOO_CLIENT_ID`. Nothing to fix in Draft Lab code; next step is with Yahoo. **Yahoo's approval email (pasted by user)** lists three steps before provisioning: (1) sign the DocuSign agreement, (2) confirm Fantasy Sports permissions on the app in the Yahoo Developer page, (3) submit the *Developer Application Confirmation Form* with name, email and **client ID**, and any other emails used, in its notes field. Access is provisioned only after both the agreement and the form are received. The user mentioned only signing, so the form is the likely missing step. The client ID on the form must be the one the Worker uses (compare with the Status hint). User submitted the confirmation form on 2026-09-26 (unsure whether they had before). Now waiting on Yahoo to provision; test by clicking **List my leagues**, no reconnect needed. Yahoo auto-replied the same day: "application received… review typically takes 1-2 weeks." Expect access around 2026-10-03 to 10-10.
- ✅ 2026-09-18 — **NHL ranking metrics don't cohere, and My Rank should encode roster construction.** User reports ECR / My Rank / proj varying wildly from Yahoo ADP, with concrete cases: players projected ~400 sitting next to ~600 at the same position; a case of <200 next to 400+; and Hellebuyck vs Oettinger adjacent in ADP (G2/G3, both ~24) while ECR/My Rank put Hellebuyck at 24/23 and Oettinger at 42/41 despite Hellebuyck projecting >10% more points. Wants the algorithm explained, not just patched. Also gave detailed roster-construction strategy for Yahoo default points: **C-only is the least valuable forward** (only 2 C start per night, and C is the most streamable position because offence flows through centres) — prefer 1-2 strong C-only and stream the rest, strongly favour C+W dual eligibility; elite players (McDavid/MacKinnon) transcend the rule, so it should bite from roughly picks 6-10 onward, not at 1.01. **G**: streaming-friendly; 1st premium starter very valuable, 2nd is value-based, a 3rd must be an unpassable value. **D**: not streaming-friendly by preference (forwards win a contested slot) but may be streamed when forwards are gone; wants 4-5 solid D, 2 of them mid-level-forward equivalent, and a premium D or two early without reaching. Asks: use My Rank to build on ADP/ECR/proj with positional inflation; show **all** eligible positions in the draft list; possibly display multi-forward-eligible players as F rather than C. *Answered and built.* **Diagnosis, all verified against the data:** (1) **My Rank was literally ECR order** — `computeMyRanks()` only knew football adjustments (elite QB/TE bump, rookie fade), both no-ops in hockey, so it passed ECR straight through. That is the whole Hellebuyck/Oettinger puzzle. (2) **ECR is 2 experts scoring ROTO**, a different game — exactly the Tkachuk/banger effect the user already intuited, and the reason it is now weight 0 in My Rank while staying a visible column. (3) The **board sorts by market ADP**, so same-position neighbours reflect the market, not projections. (4) The big proj gaps are our projection being weak on low-sample players — Hagens 54, Cole Hutson 150, Yakemchuk 74 are prospects; M. Tkachuk 320 is an injury season. (5) On the specific goalie case: **Oettinger actually projects ~10% ABOVE Hellebuyck**, not below — Hellebuyck posted .895 with 0 shutouts and 23 wins in 2025-26 (verified against the raw NHL feed, not a data bug), so our projection is right about last year and the market is right that he bounces back. Our model has no mean reversion; recorded as a known gap. **Built:** hockey-specific `computeMyRanksNhl` — ADP/proj blend with the projection trusted in proportion to sample (`gp`), then PROPORTIONAL positional adjustments (flat rank offsets were badly wrong: 8 spots is the whole elite tier at pick 5 and nothing at pick 200). Centre-only marked down with the penalty phasing in past the elite tier (replaceability, not slot count, is the real argument); dual/triple forward eligibility marked up; elite tier exempt from BOTH so a C/LW can't leapfrog McDavid; goalie premium for volume starters and a markdown past `teams x G slots`; small bump for elite D. Result: top 5 is pure merit, C-only averages -10 spots vs ADP and C+wing +9. Every player carries a plain-language `myRankWhy` tooltip. **Display:** Best Available now shows all eligible positions (`C/LW`) with an **F** chip for multi-forward eligibility, and the position filter matches eligibility so LW surfaces C/LW too.

- ✅ 2026-09-17 — **Next after NHL v1: real market ADP for the hockey pool, then a Fantrax import.** User approved both. (1) The NHL pool currently uses *our projection rank* as `adp`/`ecr`, so mock rivals draft to our own board and mocks feel too agreeable — needs a real market ADP layered in. (2) Fantrax has a usable league-ID-keyed external API (`fxea`), unlike Yahoo whose approval has been silent a month, so it's the right next integration and also covers hockey dynasty. *Both done.* **ADP:** found two usable FantasyPros NHL feeds — the rankings page embeds `ecrData` as JSON in the HTML (349 players, with a `player_positions` field carrying real multi-position eligibility), and the ADP page is a plain HTML table broken out **per host site, including a Yahoo column**. The pool now carries `adp` = real Yahoo ADP (264 matched), `ecr` = FantasyPros consensus (340 matched), and `proj` = ours, as three separate columns rather than one blended number — the gap between `adp` and `proj` is the signal. 58 multi-position players in the top 400 (Draisaitl C/LW etc.). Board is now market-ordered: McDavid 1, MacKinnon 2 (our projection has MacKinnon first — that disagreement is exactly what the tool is for). Honest caveat recorded in SPECS: `proj` has no aging curve, so it overrates declining veterans (John Gibson, Malkin and Mantha all show huge fake 'value'). **Fantrax:** `GET /api/import/fantrax/:leagueId` added, mirroring the Sleeper/MFL importers (review-before-save, always creates a NEW league). Verified the `fxea` API is live and needs no auth. Two real traps handled and tested: Fantrax returns **HTTP 200 with an `error` body** on a bad league id, and two franchises can share a display name, which would merge two rosters under the app's name-keyed model (duplicates get suffixed). Unnamed players keep their Fantrax id and are counted in the import note rather than silently vanishing. Fantrax does report draft type and roster size, so the importer fills those too. New `tests/fantrax-import.test.mjs` drives the real worker route with stubbed responses; boot-smoke is now 45 assertions.

- ✅ 2026-09-17 — **GO: build and deploy hockey. Plus: Yahoo API is dead in the water, Fantrax as alternative, possible Best Puck (NHL best ball), and a hard requirement for OUR OWN logic.** User gave the go-ahead to build and deploy. Four things attached: (1) **Yahoo's Fantasy API approval has been radio silent for a month** — so "just connect to Yahoo" is not a plan we can lean on; asked about **Fantrax** as an alternative. (2) They'll email the Hashtag dev about data access. (3) May join **NHL Best Ball / "Best Puck"** — draft-only, zero in-season management, which would be the lowest-effort league type to support. (4) **The important one:** they explicitly do NOT want to just consume someone else's waiver lists and rankings — "otherwise I would be complacent with the tools I am already paying for from them." They want **our own logic**, concretely: *a daily shortlist of which players to add, based on schedule and point-scoring opportunity*. That reframes the whole in-season piece — Hashtag is a data input at most, not the product. Our differentiator is the daily add-radar driven by our own scoring model. *Built and deployed the same day.* Sport packs replace the hardcoded football positions (`blankCounts`, depth caps, the K/DST lateness rule, tendency positions, auction multipliers, position colours and filters); a header sport switcher scopes the league dropdown per sport and remembers the last league within each; multi-position eligibility (`C/LW`) flows through roster slotting, roster-need scoring and flex filling; a **Yahoo NHL Public** profile ships with the verified defaults; a 400-player pool is projected from the NHL's own public stats API (2025-26 rates shrunk toward positional means by games played, times projected games) and scored through Yahoo's point values; and the **Add Radar** gives the daily shortlist the user asked for — opportunity = projected points per game x games in the window x a light-night bonus, with the 4-adds-per-week and 3-goalie-games constraints shown alongside. New `GET /api/nhl/schedule` route proxies and caches the NHL schedule. Also fixed the long-standing `collectLeagueForm()` bug that reverted `flexEligible` to football's `['RB','WR','TE']` on every save. New `tests/boot-smoke.mjs` boots the page in jsdom and asserts 37 behaviours across both sports. **Answers to the two questions raised:** (a) **Fantrax does have a usable API** — `fantrax.com/fxea/general/getTeamRosters?leagueId=...&period=N`, plus `getLeagueInfo`, standings, draft picks and draft results, keyed by league ID much like Sleeper and MFL rather than gated behind an OAuth approval queue, with community Python/Go wrappers proving it works. That makes Fantrax a far better integration target than Yahoo while Yahoo's approval stays silent, and it's also the dynasty platform of choice for hockey. (b) **Best Puck is Underdog Fantasy's NHL best ball** — snake draft, best scorers counted automatically, no waivers or lineups at all, regular-season points phase then playoff weeks. Draft-only, so it fits the existing Draft Room with zero in-season burden; `leagueType:'bestball'` already exists as a selectable value. **Known gaps, deliberate:** the pool's `adp`/`ecr` are our projection rank, not market ADP (no free NHL ADP feed), so mock rivals draft to our board rather than a real market; the projection is prior-season rates with no aging curve or role/line context; category scoring is not built because Yahoo's default is points.

- 🆕 2026-09-17 — **User is on Hashtag premium ($2.50/mo); asks about Hashtag → own DB → Draft Lab as an architecture. Also asked why no hockey is visible on the live site.** Answered: (a) there is still no Hashtag API — their "import" is one-directional (you paste a Yahoo/ESPN League ID, *they* ingest it into *their* tools), so there's nothing to pull from; and the league/roster half of what they ingest comes from Yahoo, which we can read at the source instead of adding a hop through a third party. The part worth wanting is Hashtag's own derived content (projections, waiver rankings, schedule grid), which has no API and is covered by their redistribution clause. (b) **Nothing about hockey is built or deployed — by design.** Everything so far is planning/research docs; the Cloudflare builds that went green were docs-only commits that never touched `public/index.html` or `worker.js`, and PR #18 is still open against `main`. Waiting on a go-ahead to start the day-1 foundation (offered twice).

- 🆕 2026-09-17 — **Hashtag Hockey as a data/sync source.** User has an account at hashtaghockey.com and says it has an API to pull and sync their teams; asks whether we can feed that into Draft Lab. Relevant because Hashtag's basketball sibling is the category/z-score gold standard, and because FantasyPros has no NHL league sync (see the entry above). **Researched, same day: there is no public API.** Nothing on the site, the premium page, the basketball sibling, or anywhere findable documents one, and no developer access is offered. What looks like an API is their **league import** — you paste a Yahoo/ESPN *League ID* into their site and *they* pull your league in for use inside *their* tools. An import into their product, not an interface we can call. **But the find still matters, and it corrects two earlier conclusions.** (1) Free tier includes category **and points-league** rankings/projections, an Advanced NHL Schedule Grid, Trade Analyzer, Auction Values, Sleepers, ADP and Starting Goalies; premium is **$2.50/mo via Patreon** (Patreon email must match a site account) for Premium Schedule Grid with waiver availability, Waiver Wire Rankings, Draft Tracker, Trade Machine, Waiver Machine, League Scouting Report and Beast Mode. So the earlier "in-season management for NHL is ours to build or it doesn't exist" is **too strong** — Hashtag covers a real share of it cheaply; what stays ours is management *across* several leagues at once, driven by our own valuation. (2) Their points-league projections already carry **exactly the component stats Yahoo's default scoring needs** (GP, TOI, G, A, +/-, SOG, BLK, PPP; goalie SV, GA, SHO, W) — not customizable to league point values, but that's fine because we apply the values ourselves. That's the scoring-aware projection the plan asked for **without building one from raw MoneyPuck data** — a meaningful week-1 shortcut. Also noted: **Hashtag Basketball is further along than the hockey site** (syncs Yahoo, ESPN, **Fantrax and Sleeper**, plus a Mock Draft Simulator and Matchup Planner) — relevant to the NBA month. Path to get data in, in order: **manual paste into the existing Data tab works today with zero code**; Yahoo's own API for roster sync (better than routing through Hashtag, which doesn't expose what it imports); scraping is possible but contract-free, fragile, and their terms bar "redistribution or republication" without consent while saying nothing explicit about automated access — personal use in a private tool isn't republication on a plain reading, but the guest-link sharing this app supports is where that would stop being true; and simply emailing them, since it's a small operator with an active Patreon/Slack. Plan doc updated with a new §6.1 plus revisions to §6, §7, the open questions and sources. New open question: **is the user on the premium tier or only the free tools?**

- 🆕 2026-09-17 — **NHL direction: Yahoo public default leagues, and in-season team management is a gating requirement.** User: build against **Yahoo default public leagues**; will join **at least 2** (possibly points scoring — "whichever is easiest for us to manage"), then maybe other public prize leagues (roto etc.), then custom commissioner-run prize leagues. Two open questions they raised that change scope: (1) can we rely on a **FantasyPros MyPlaybook** equivalent for NHL the way they do for NFL — this **determines how many leagues they join**, so it's a gating research question, not a nice-to-have; (2) are other platforms good for hockey, **especially dynasty**. Note this moves in-season team management from "deferred past the drafts" (see the 2026-09-17 multi-sport plan entry) toward a first-class requirement — the number of leagues they commit to depends on whether management is automatable. **Researched and answered, same day.** (a) **FantasyPros My Playbook does not exist for NHL** — `/nhl/myplaybook/` returns HTTP 404, while NFL, MLB and NBA all have it. FantasyPros' hockey section is **draft-only**: consensus rankings by C/LW/RW/D/G plus a Draft Mode, no league sync, no start/sit, no waiver or trade assistant. So for hockey, in-season management is ours to build or it doesn't exist — which promotes it from "deferred past the drafts" to a real requirement. Silver lining: NBA *does* have My Playbook, so the Oct–Nov phase has a fallback hockey lacks. (b) **Yahoo's default public NHL league is Head-to-Head POINTS**, 10 teams, 2C/2LW/2RW/4D/2G + 4 bench + 2 IR (18 max), daily roster changes, **4 acquisitions/week**, **3 goalie games/team/week minimum**, skaters G6/A4/+-2/PPP2/SOG0.9/BLK1, goalies W5/GA-3/SV0.6/SHO5, playoffs weeks 23-25. **This reverses the earlier categories-first call** — the user's first leagues need one number per player, which the existing engine already does, so the z-score category engine drops out of the two-week window entirely and moves to the NBA month (still needed for the roto prize leagues later, and NBA/MLB are category-native). Biggest de-risking finding in the plan. Also note the default has **no Util/flex slot** (flex code path unused), a tight 4-spot bench against the 4-add cap, and SOG/BLK scoring that rewards volume shooters and shot-blocking D — a naive goals+assists board would be wrong. (c) **Dynasty platform: Fantrax** is the hockey dynasty/keeper standard (automated salaries/contracts, tradeable future picks, deep customization); Yahoo/ESPN are weaker; **Sleeper doesn't do NHL at all**. Cross-platform ADP differs meaningfully (Yahoo/ESPN/Fantrax/CBS), so anchor on Yahoo's own ADP since that's where we're drafting. Management automation is unusually tractable for hockey because Yahoo's constraints are arithmetic — free machine-readable inputs exist (NHL public API for schedule/games-per-week/rosters, Daily Faceoff and Left Wing Lock for light nights, starting goalies and line combos). **Recommendation: start with the 2 default Yahoo points leagues, add more only after the management tool ships and survives real use.** `docs/MULTISPORT_PLAN.md` rewritten around all of this with sources.

- 🆕 2026-09-17 — **Multi-sport expansion: NHL now, NBA next, MLB later.** User wants to reuse this app for fantasy hockey (drafts imminent), then basketball, then baseball. Yahoo confirmed for NHL; other platforms still being researched. User proposed a sport toggle at the top of the existing site to switch between sports. Stated schedule: **NHL over the next 2 weeks, NBA for the full month+ after that, MLB a few months later.** Wrote `docs/MULTISPORT_PLAN.md` — full plan, recommendation, sequencing and risks. Summary of the recommendation: **yes to the toggle, but sport becomes a field on the league profile** (`sport:'nfl'|'nhl'|'nba'|'mlb'`, default `nfl`) with a header sport filter scoping the existing league dropdown — one deployment, one codebase, no `/api/*` changes needed (every route is already `?league=`-scoped). Sport drives a **sport pack** config (positions, colors, flex/util defaults, depth-cap rule, late-round-position rule, tendency positions, auction posMult, data adapter) that replaces today's hardcoded QB/RB/WR/TE/K/DST constants — a bounded ~dozen call sites, because the app was already generalized once for multi-league. Key finding: **NFL is the outlier, not the template** — NHL/NBA/MLB all share multi-category scoring (value is a vector, needs z-scores, not one `proj` number), multi-position eligibility (`pos` → `posEligible[]`), daily lineups + games-played/schedule as a real resource, and a separate goalie/pitcher economy. So build the category core **once, for NHL**, and NBA 9-cat + MLB 5x5 become mostly configuration. Corollary: this **forces roadmap item 5** (league-aware custom rankings/projections engine) — hockey is unusable without a version of it — so the sport expansion and item 5 are one project, not two. Cheapest concrete win found: `worker.js:697` hardcodes `game_keys=nfl` on `/api/yahoo/leagues`; Yahoo's Fantasy API is the same shape across sports, so that's a one-word change to start listing NHL leagues. Open questions put to the user: per-league NHL facts (cats vs points, roto vs H2H, keeper vs redraft, teams/slots/draft date/draft type), and whether the Yahoo developer app's Fantasy Sports API access ever cleared its manual review (blocked as of 2026-08-23 — everything Yahoo-dependent needs a manual-entry fallback). **User answers, same day:** NHL scoring format not settled and may vary by league (so we build categories first — points falls out of it free); **redraft only for now**, no existing keeper/dynasty hockey leagues, and they'd join one *only if we build great in-season management automation*; if a keeper/dynasty league does happen it would be a **startup** (first-year draft, no existing keepers). First NHL draft is **1–2 weeks out**, so the sequencing stands. Two consequences folded into the plan: (1) week 1 touches no keeper/dynasty code for hockey at all — a startup draft is mechanically an ordinary redraft draft, and what differs is *valuation* (age curves, multi-year value), which is the rankings engine's job, so dynasty is cheap on the draft side and expensive on the in-season side — the opposite of how it looks from the football profiles; (2) the "in-season tools are out of scope" non-goal now has a condition on it — it's the specific thing that would unlock a whole league type for this user, so it's deferred past the drafts rather than written off, and belongs in the NBA month's scope conversation. Nothing built yet — this entry and the plan doc are the whole change.

- ✅ 2026-09-17 — **Shared in-season league-data layer + FantasyPros fallback.** Added a normalized KV snapshot and provider coverage/status metadata for use by FAAB and future lineup/waiver/trade/roster tools. Configured leagues refresh every four hours. Yahoo remains authoritative for ownership and the complete newly dropped pool; FantasyPros MyPlaybook can securely supply roster, lineup, weekly projection, injury, opponent, ECR, and schedule context when Yahoo fails. The MyPlaybook league key is stored separately and never echoed to the client. Empty partial feeds cannot erase the last good/manual waiver pool. A complete FantasyPros available-player feed remains the next source-integration gap.

- ✅ 2026-09-16 — **In-season guillotine FAAB Lab + Tuesday reports.** Added a league-aware FAAB Lab with Yahoo roster/waiver sync plus manual CSV fallback, saved weekly inputs/report history, calibrated recommended/projected-winning/stretch bids, lineup-upgrade and endgame reasoning, schedule/bye/injury/teammate-opportunity inputs, 18-team versus 12-team market bands, and Tuesday 1:00am America/Los_Angeles scheduling that handles DST. Calendar reminders download as recurring `.ics`; email-now/automatic Tuesday delivery is wired through optional Resend secrets. Competitor remaining budgets are deliberately disclosed as not-yet-modeled and remain the next calibration layer; native iPhone push is still a later evolution.

- ✅ 2026-08-31 — **Fantastic 2026 keepers finalized and mock-ready.** Normalized all 14 Yahoo teams into stable manager IDs + current team names + final nomination order; validated 106 keepers, $1,454 keeper salary, $1,346 remaining, and 118 open slots. Added version-aware defaults/migrations so stale pre-deadline setup, config, or mock state cannot replace the final pool, while unrelated profile fields and independent setup data remain intact. Captured Hovo's balanced-build preference, premium-lock rule, target/roster-fit max concepts, QB2 shortlist/budget, and Ravens-only $1 defense preference in the Fantastic profile and `docs/FANTASTIC_2026.md`.

- ✅ 2026-08-27 — **Separate auction market-price model from Hovo target-bid model; add external price sources.** Market $ and Target $ are separate layers. Yahoo league-aware values anchor opponent behavior; FantasyPros league-structure calculations anchor Hovo's independent one-year value; replacement level, keeper retention and remaining-budget inflation are applied by league. Optional source columns remain extensible without rewriting auction mechanics.

- ✅ 2026-08-27 — **Auction keeper profiles + mock-draft MVP, with corrected league facts.** Global keeper/dynasty/redraft definitions and IR-as-value-overlay remain as captured. Fantastic is Yahoo 835427, **14 teams / 16 draftable + 2 IR**, $200, full-PPR/6pt-pass-TD, deadline **Sun 2026-08-30 12:00am PDT**; 2026 costs come from the completed `Fantastic Football Auction Keeper League Tracker 2026` Sheet. AEOK Auction is Yahoo 868349, **12 teams / 18 draftable + 2 IR**, full-PPR Superflex, Live Salary Cap draft **Tue 2026-09-08 9:00pm PDT**, keeper deadline **2026-09-08 12:00am PDT**; its Sheet's manager tabs are authoritative because they apply the special undrafted-QB $6 rule. Added both built-in league profiles plus an auction Draft Room MVP: editable projected/actual keepers for every team, keeper budget legality, team money-left/max-bid views, manual sale recording, undo/reset, simulated market sales, and auction mock persistence. Provisional market-dollar estimates are scenario aids only until the custom rankings/projections/auction-value engine is calibrated; keeper decisions are intentionally not finalized from these values alone.
- ✅ 2026-09-02 — **League-calibrated auction price inputs.** Market $ embeds authenticated Yahoo League Value and Average Salary separately for Fantastic and AEOK. Target $ embeds FantasyPros Salary Cap Calculator output separately configured for each league's team count, $200 budget, draftable roster size, and flex/superflex structure. FantasyPros Custom Scoring is unavailable on the current account, so its component is accurately labeled as default full PPR; RotoWire is omitted. Source prices retain their published starting scale and are adjusted only for keeper/sale inflation relative to that baseline. Fantastic's keeper choices were subsequently finalized in the separate 2026 keeper snapshot above.

- ✅ 2026-09-03 — **Production/repository divergence reconciled.** The recovered production Worker and UI are now the reconciliation base, retaining Google sign-in, per-user scoping, Yahoo diagnostics, board-on-top layout, My Rank, draft cues/grades, player media, and the richer auction room. The auction source data and finalized Fantastic snapshot were layered onto that base with versioned, bounded profile migrations. Future production changes must merge through this reconciled Git line; do not deploy an older branch directly.
- 🔧 2026-09-03 — **New leagues for tonight's 7pm drafts: added as skeletons, need real data.** User is drafting two leagues tonight at 7pm: **"Off With Their Heads"** (guillotine, 12-team-style, user is commissioner, currently 14 of up to 18 team slots filled, doesn't need to fill all the way) and **"SCG IRS"** (ESPN, user's work league, "basic"/standard redraft — full settings pending, user will supply when at a computer). Added `league:off-with-their-heads` (`leagueType:"guillotine"`) and `league:scg-irs` (`leagueType:"redraft"`) directly via KV with placeholder settings (teams/starters/scoring all flagged TBD, `owners:[]`) so both leagues exist in the Leagues tab — **not yet usable in the Draft Room until real owners/settings are added**. Still needed before 7pm: owner/team list for both (ask whether "Off With Their Heads" is hosted on Sleeper — this app already has a Sleeper import that could pull real owners/rosters automatically instead of manual entry), and ESPN scoring/roster settings for SCG IRS. Also mentioned, not yet started: a second guillotine league **"Off With Their Heads Too"** (~12 people, same rules, drafts Saturday noon, needs dues tracking via Commish tab), plus more leagues drafting Sat 9/5, Sun 9/6, Mon 9/7 (details pending), and ~10-12 leagues total eventually. Two dynasty slow drafts already exist and look fine as-is (`league:die-nasty`, `league:gsb-dynasty-football`, both show user as owner handle `EAS103`) — user says not urgent, "doing okay," lots of time between picks.
- 🔧 2026-09-03 — **Real settings captured for all 3 tonight/Saturday leagues; owners still missing.** Both guillotine leagues are Yahoo, not Sleeper (no auto-import available; Yahoo OAuth in this app is diagnostic-only, no full league import built). Wrote real settings into `league:off-with-their-heads` (Yahoo 274725, 18 teams assumed, draft **Thu 9/3 7:00pm PDT**), `league:off-with-their-heads-too` (Yahoo 1494181, "Off with their heads pt 2", 16 teams assumed pending Friday update, draft **Sat 9/5 12:00pm PDT**), and `league:scg-irs` (ESPN "SoCalGas IRS", 12 teams, draft **Thu 9/3 7:00pm PDT** — same night/time as Off With Their Heads #1, two simultaneous live drafts). Both guillotine leagues: no K/DST rostered at all, QB/2WR/2RB/TE/2xW-R-T flex/2BN/1IR (11 rounds), half-PPR, 4pt pass TD/-1 INT, 6pt rush-rec-return TD, no trades allowed all season, and a **league rule not modeled by this app**: 1 roster spot added after every 4th week (season-long waiver-relief mechanic, doesn't affect draft night). ESPN: QB/2RB/2WR/RB-WR-flex/TE/K/DST starters + 5 bench drafted (14 rounds) + 3 IR filled via waivers only, half-PPR, 4pt pass TD/-2 INT +1 bonus on 50yd+ TDs, distance-tiered FG/full DST scoring, flex is RB/WR only (no TE-flex) — **note for later:** if this profile is ever re-saved through the in-app League Manager form, `collectLeagueForm()` in `index.html` hardcodes `flexEligible` back to `['RB','WR','TE']` on every save, which would silently break ESPN's narrower flex; needs a code fix, not done tonight (data-only session). Also logged each league's user-stated strategy (guillotine: favor safe-floor over ceiling, fade rookies, value elite QB/TE, keep 1 flex-worthy RB/WR insurance in bench for the 4-week no-trade window; ESPN: weak waiver competition so lock in 1 premium RB/WR + a QB/TE he trusts, don't rush filling RB2/3 or WR2/3) as `notes` fields on each profile — not yet turned into ranking/valuation logic. **Still blocking real draft-room use: no owner/team names for any of the three leagues** — asked user to send team lists (screenshots or pasted text are fine; draft order/slot numbers can come later or live at draft time).

- 🔧 2026-09-04 — **"My Rank" column: reconciled repo with live prod, built it, then made it formulaic per user pushback.** Pulled the real deployed `worker.js`/`index.html` straight from Cloudflare (Scripts API `GET /accounts/:id/workers/scripts/aeo-draft-lab` returns the bundled source; the live asset URL gives the real `index.html`) to close the divergence gap logged above — confirmed it's a full multi-user system (Google OAuth sign-in, per-user KV scoping via `scoped(base,me)`, Yahoo OAuth for the admin) built by another session, not in git until now. Added a "My" column to the Draft Room's Best Available table, separate from ADP/ECR. First pass baked specific players' ranks in by hand (Godwin over MHJ, per user's example) via a static `my_rank` CSV column — user explicitly rejected this: a hand-edited list goes stale the moment news changes (e.g. Godwin gets hurt and should NOT stay artificially ahead). Replaced with `computeMyRanks()`: derives My Rank live every pool load from each player's `ecr`/`pos`/`rookie` fields — elite QB/TE (top 6 by ECR) bumped up 8 spots, current rookie class bumped down 10 spots, weights as named constants (`MY_RANK_WEIGHTS`) for easy retuning. Filled real player pools (237 players, no K/DST, for both guillotine leagues; 250 including K/DST for SCG IRS) into all three leagues via KV, reusing the same base ADP/ECR/proj/tier/rookie data that backs AEO-Keepers (`PLAYERS_CSV_AEO`), matching the existing cross-league reuse pattern (Fantastic/AEOK auctions do the same). **Not modeled yet, by design:** a floor-vs-ceiling/consistency preference (user wants safer/more established players over high-variance boom-bust ones) — there's no volatility/target-share/injury-history data in the pool to compute it from formulaically. User: work on it "maybe tomorrow," use today's draft(s) on the fly in the meantime. Code changes committed locally, not yet deployed — `wrangler deploy` requires explicit user go-ahead (blocked by the auto-mode permission classifier as a live production action).

<!-- Newest first. One line per item: date, status, short description. -->

- 🔧 2026-08-25 — **Roadmap/priority order, as of today.** User wants friends
  actively using the app now for feedback. Stated order: (1) this push —
  board row/header fixes, keeper cost/value view, friendlier roster entry
  UI, guillotine/bestball categories [all below]; (2) commissioner mode,
  started today; (3) league-aware custom rankings/projections engine, 2-4
  days, needs several discussions (phone/Remote Control), the real blocker
  for guillotine/bestball; (4) live draft capability (see the 2026-08-24
  "Live draft assistance" entry — was deprioritized, now scheduled for the
  next 2-3 days); (5) multiple people/separate save files, fits in after
  commissioner mode, alongside league-aware and live draft work. Recorded
  here so a future session picks up the right thread without re-asking.
- ✅ 2026-08-25 — **Commissioner mode** (roadmap item 4 in `CLAUDE.md`) —
  track per-league membership: returning y/n, dues owed/paid, contact info.
  Not started as of this morning; user asked to start today.
  *Done (v1) — new **Commish** tab, one row per owner (returning
  yes/no/unsure, dues owed/paid in $, contact, notes), auto-saves to the
  cloud via a new `GET/PUT /api/commish` endpoint — a separate KV entity
  (`commish:<league>`) from `/api/setup` on purpose, since this is league
  administration, not draft/roster state, and shouldn't get mixed into
  keeper/trade backups or wiped by a league-profile restore. Same
  versioned-backup pattern as `/api/setup`/`/api/leagues`. Scoped per league
  like everything else. Hidden entirely in guest mode. First pass — no
  polish pass on what fields matter most yet, revisit if asked.*
- 🆕 2026-08-25 — **Multiple people logging in with separate save files** —
  user's friend is now testing the app (via the guest link) and this came up
  as a "maybe later" idea: real multi-user accounts, each with their own
  save data, rather than one shared setup per league. Explicitly low
  priority ("not that important"). Would need real auth (the app currently
  has none beyond the optional `AUTH_TOKEN` env var that gates the whole
  API, not per-user) — a bigger lift than guest mode's UI-only trick. Not
  started.
- ✅ 2026-08-25 — **AEO-Keepers draft order was wrong: Edward/Aren slots
  swapped** — user's friend (testing via the guest link) caught that Edward
  should be slot 9 and Aren slot 8, not the reverse. Real keepers and pick
  trades already existed for both, so the fix had to touch more than just
  `ownerSlot` — a pick trade recorded as "overall #53 belongs to slot 9"
  meant slot *9* at the time (Aren, under the wrong order), and after
  swapping the slots that same stored `9` would silently point at Edward
  instead. *Done — swapped `ownerSlot.Edward`/`ownerSlot.Aren` on the league
  profile, then remapped every `pickOwnerOverride` value and every
  `picks[].slot` field that was `8` or `9` (swapping them) so trades and the
  6 pre-placed keeper picks still point at the right person under the
  corrected order. Applied directly via the API (pure data fix, no code
  change, nothing to deploy) — verified counts unchanged (34 keepers, 20
  pick-trade entries, 33 picks) and both `/api/leagues/aeo-keepers` and
  `/api/setup` auto-backed-up the pre-fix state first, so it's a one-click
  restore away if anything looks wrong.*
- ✅ 2026-08-25 — **Guest/demo mode for the Draft Room** — user wants to show
  a friend the app without exposing other leagues' data, real keepers/trades
  beyond the Draft Room, or letting them save/change anything (trades,
  keepers, mocks). Wants a separate URL or a "guest login." Scoping the
  robustness (hide-the-UI only vs. also blocking the API itself from guest
  writes) with the user before building — see conversation.
  *Done — `?guest=1` locks the app to AEO-Keepers, Draft Room only. User
  chose UI-only enforcement (not a real auth/API lockdown) as the right
  tradeoff for "just show a friend." `saveSetup()` no-ops in guest mode so
  no pick/undo/queue action ever reaches the cloud; the other views'
  `<section>`s are removed from the DOM entirely at boot (not just
  CSS-hidden) so a right-click "Inspect" doesn't leak trades/keepers/other
  leagues either. A technically motivated friend could still hit the API
  directly from devtools — accepted, not in scope.
- ✅ 2026-08-25 — **SEC-only view for NCAA Power 5 Football** — that league is
  5 conferences × 12 teams, unique rosters *within* a conference only (so a
  given player can be legitimately owned by up to 5 different teams
  league-wide, one per conference). User is in the SEC (Auburn) and this
  league is already post-draft, so it's in-season-management territory now,
  not draft prep. Explicitly optional ("if you can view specifically SEC
  then good, otherwise don't worry about it") — deferred, not started.
  *Done 2026-08-25 — generalized beyond just this one league: user pointed
  out "NFL Promotion & Relegation" has the identical shape (3 divisions ×
  12 teams, English-football-style; promotion/relegation between seasons
  isn't modeled, only the current season's division scoping matters). This
  also explained a bug from the earlier MFL-import session: the "A.J. Brown
  owned by 5 different franchises" case wasn't a name collision — verified
  via MFL's raw data that all 5 rosters carry the identical MFL player id
  (14104), one real A.J. Brown legitimately rostered once per
  division/conference, since each runs its own independent draft. That
  session's "fix" (renaming repeats to "Name (TEAM)") was actively wrong —
  it fragmented one real player into 4 fake ghost copies. Replaced with
  proper division scoping: `GET /api/import/mfl/:id` now detects multiple
  divisions/conferences (MFL models both; friendlier conference names like
  "SEC"/"ACC" are preferred over the more common generic "Division 1..5"
  labels when a commissioner set them) and returns a division picker
  instead of guessing; re-requesting with `&division=<id>` imports just
  that division's 12 teams as its own ordinary league profile — no new
  in-app "conference" concept needed. Re-imported both of the user's
  leagues correctly scoped: NCAA Power 5 → SEC (Auburn's conference), NFL
  Promotion & Relegation → League One (Arsenal's division).*
- ✅ 2026-08-25 — **Roster panel doesn't sort by ECR within a position** — a
  worse-ECR keeper (e.g. a earlier-drafted keeper) was camping the exact
  starter slot ahead of a better-ECR player drafted later, who should have
  bumped the keeper to FLEX instead. Example: Quinshon Judkins (keeper)
  showing as RB1 ahead of James Cook and Josh Jacobs despite both having
  better ECR.
  *Done — `slotRosterPlayers()` sorts the roster by ECR (best first) before
  filling exact-position slots, so better-ECR players win the exact slot and
  push worse-ECR ones down to FLEX/bench.*
- ✅ 2026-08-24 — **MFL (MyFantasyLeague.com) import** — user has leagues
  there, wants the same kind of import Sleeper already has. MFL is an old,
  long-running platform with a historically simple export API (often no
  OAuth needed for a commissioner-enabled public export) — worth checking
  before assuming it's as involved as Yahoo's OAuth flow.
  *Done 2026-08-24 — `GET /api/import/mfl/:leagueId?year=` (mirrors the
  Sleeper route exactly: structure-only, review-before-save, never
  auto-saves). Tested live against the user's two leagues: league 42578
  ("NCAA Power 5 Football", 60 franchises, 1404 rostered players — college
  team names as owners) and league 49263 ("NFL Promotion & Relegation", 36
  franchises, no rosters yet — pre-draft). MFL's player export uses
  numeric IDs ("Last, First" names) cached 24h in KV like Sleeper's
  dictionary. MFL doesn't expose a keeper flag or draft round via this
  export, so every player comes back FA/NONE — set keepers on Teams &
  Keepers after saving, same limitation Sleeper import already has. New UI
  card on the Leagues tab, right below the Sleeper one.*
- 🆕 2026-08-24 — **Live draft assistance synced to an external platform**
  (Yahoo/Sleeper/MFL) — during an actual draft happening on one of those
  sites, refresh in this app to pull the live picks so far and use it as a
  real-time companion (not just a one-time structure import). User
  explicitly deprioritized this ("can probably make do without it") —
  curious whether it's possible, not asking for it now.
- 🆕 2026-08-24 — **ESPN / FanTracks import** — no current leagues on either
  platform; might join one in the next week or two. Explicitly deferred,
  lowest priority of the platform-import requests.

- ✅ 2026-08-24 — **Roster panel rework** (elaborates the 2026-08-24 "can't see
  a rival's roster" entry above): dropdown to view any owner's roster
  (defaults to mine); reposition so it's next to Best Available instead of
  requiring a scroll — move "My picks & projected availability" down (below
  the draft board is fine); slot players into starters-then-bench (not a
  flat list) so you can see how full a starting lineup is at a glance.
  *Done — "Roster" card promoted to the top of the right column with an
  owner dropdown (defaults to you); starters shown slot-by-slot (empty ones
  say "— empty —"), bench below; "My picks & projected availability" moved
  to a new card below the draft board.*
- ✅ 2026-08-24 — **Player pool size to ~200, later 250+ for some leagues** —
  wants to see what happens with a bigger pool (current AEO CSV has 184,
  draft is 192 slots). This needs sourcing more ranked players, not just a
  code change — flagged to the user rather than fabricating ADP/ECR values
  for extra players, since accuracy here matters for real draft prep.
  *Done — see the 2026-08-24 "ADP/ECR data feels stale" entry below for the
  full investigation; pool expanded 184 → 250 rows using a live FantasyPros
  pull, which has real ADP-consensus depth to ~338 players so 250 has
  headroom before hitting fabricated/synthetic data. 250+ for other leagues
  is just a matter of pulling more rows the same way.*
- ✅ 2026-08-24 — **League *type* beyond keeper/redraft: dynasty, guillotine,
  bestball.** Dynasty: no keeper cost/value — every rostered player is
  assumed kept by default, removable individually later (e.g. a roster-space
  cut), rather than today's opt-in "choose up to N keepers" model. Applies
  now to the two new Sleeper-imported leagues. Guillotine and bestball are
  "maybe later," not scoped — explicitly deferred by the user. This is a new
  concept distinct from `draftType` (snake/auction/linear) and needs a
  design pass before building (see conversation — proposed as a `leagueType`
  field, confirming with the user before implementing).
  *Done 2026-08-24 — new `leagueType` field (`keeper`/`redraft`/`dynasty`) on
  the league profile, editable in the Leagues tab. Dynasty: Teams & Keepers
  shows every rostered player pre-checked ("kept"); unchecking one cuts them
  back to the draft pool (`cutPlayers`, opt-out — the inverse of classic
  keepers' opt-in `assigned`). No cost round is needed or used. Redraft: the
  keeper UI is hidden entirely, nobody's ever eligible. Confirmed against the
  user's real MFL leagues: 42578 "NCAA Power 5 Football" → dynasty, 49263
  "NFL Promotion & Relegation" → redraft. Surfaced and fixed a real bug along
  the way: MFL's ~2600-player pool has genuine name collisions (multiple
  different players named "A.J. Brown"), which the app's name-keyed roster
  model would silently resolve to whichever franchise's import line
  processed last — fixed by having the MFL import disambiguate repeat names
  with the colliding player's MFL team in parens.*
  *Update 2026-08-25 — added `guillotine` and `bestball` as selectable
  `leagueType` values too, per the user: what actually differentiates them
  (how players get ranked/valued, e.g. bestball caring about weekly ceiling
  more than season-long ADP) needs the league-aware custom
  rankings/projections engine, which is a bigger multi-day design effort
  (see FEEDBACK entry below) — not built yet. For now they're categorized
  the same as `redraft` (no keeper concept) so leagues of these types can
  exist and run ordinary mock drafts; real differentiation comes later.*
- ✅ 2026-08-24 — **Linear draft type** — a third `draftType` alongside snake/
  auction: same team order every round, no snaking. Trades must still work.
  User notes dynasty drafts using this will have far fewer available players
  (most already kept) and doesn't think that needs special handling.
  *Done — `overall()`/`slotForOverall()`/`posInRound()` branch on
  `draftType==='linear'` to skip the round-reversal; every other part of the
  engine (trades, board, Strategy Lab) is built on those three functions, so
  it inherited linear support automatically. Selectable in the Leagues tab.*

- 🆕 2026-08-24 — **Player headshots** — next to drafted picks, possibly in
  Best Available too, for faster visual scanning. User explicitly deferred
  this themselves, anticipating it's a bigger lift — correctly: our player
  list is name-keyed with no image source. Would likely need a name→image
  crosswalk via Sleeper's player IDs (already integrated) rather than a
  simple UI change. Not started.

- ✅ 2026-08-24 — **Incident: Sleeper import overwrote the AEO-Keepers league
  profile.** User was viewing AEO-Keepers in the Leagues tab, used "Import
  from Sleeper" intending to create a new league, and Save silently PUT the
  imported data over AEO-Keepers instead — the import pre-filled the form
  but never cleared which league was being edited. Restored immediately from
  the hardcoded fallback still embedded in `public/index.html` (owners,
  ownerSlot, rostersRaw, name all recovered); the separate `/api/setup`
  data — keepers, trades, tendencies, in-progress picks — was never touched,
  since it's a different KV key entirely.
  *Done — two fixes shipped: (1) `importFromSleeper()` now resets
  `editingLeagueId` to null so an import always creates a new league,
  never overwrites whatever was selected; (2) league profiles now get the
  same rolling 30-snapshot backup history as `/api/setup`
  (`GET/POST /api/leagues/:id/history|restore`), with a restore panel in the
  Leagues tab, so a future mistake here is a one-click undo instead of a
  manual data-recovery exercise. See SPECS.md → "League profiles".

- 🔧 2026-08-24 — **Live walkthrough, in progress.** User is running a draft
  on-screen and narrating friction points. Entries below are from that
  session; more may follow as it continues.
- ✅ 2026-08-25 — **Draft board row misalignment** — when a cell's content
  wraps to a different height than its neighbors (e.g. a longer player name),
  rows across team columns fall out of sync, making the grid hard to read
  across teams at a glance.
  *Done — root cause: each team was its own independent block-stacked `.col`
  div, so a taller cell only pushed *that* column's later cells down, not the
  row as a whole. Rebuilt `#boardGrid` as a true CSS grid (explicit
  `grid-template-columns`, header + every round's cells appended as direct
  grid children in row-major order) so a row's height is shared across every
  column natively — no JS height-syncing needed.*
- ✅ 2026-08-25 — **Draft board column headers show "T1"/"T2" instead of
  owner names** — hard to tell at a glance whose team a column is without
  cross-referencing the draft order elsewhere.
  *Done — headers and traded-pick tags (`→T4`) both now show the real owner
  name via a new `ownerLabel(slot)` helper, falling back to `T<slot>` only if
  `SLOT_OWNER` genuinely has no name for that slot.*
- ✅ 2026-08-24 — **Traded picks are hard to track on the board** — a traded
  pick shows in its original slot's column with a "→T4" tag; user finds this
  hard to parse and considered wanting it to show under the new owner's
  column instead, but wasn't sure that's actually better on reflection —
  showing owner names instead of "T4" (see above) may be enough to fix this
  without restructuring where traded picks appear. Revisit after that ships.
  *Done 2026-08-25 — resolved by the column-header fix above: the tag now
  reads `→<Owner Name>` instead of `→T4`. Not restructuring where traded
  picks physically appear on the board — that idea was already shelved by
  the user pending this fix, and this fix was enough.*
- 🆕 2026-08-24 — **Can't see a rival's roster without scrolling, and can only
  see "my" roster** — wants a dropdown to pull up any owner's roster (not
  just mine), and wants the roster panel repositioned/prioritized ahead of
  "My picks & projected availability" so it's visible without scrolling —
  specifically so they can check the on-the-clock team's roster/needs while
  deciding a pick.
- ✅ 2026-08-24 — **ADP/ECR data feels stale** — user has specific players in
  mind whose ADP should have dropped and ECR should have changed due to
  recent injuries, but the app doesn't reflect it. CLAUDE.md says a Cowork
  scheduled task refreshes this every Friday — worth checking whether that
  task is actually running/succeeding, or whether the lag is upstream
  (FantasyPros itself), before assuming the pipeline is broken.
  *Investigated 2026-08-24 — the "Cowork scheduled task" doesn't exist: no
  such routine turned up in `RemoteTrigger`'s list (only a daily KV-backup
  routine and unrelated other-repo check-ins). CLAUDE.md's claim was
  aspirational, not real — will correct it there. Separately, `proj` had
  never actually been populated in `players-2026.csv` (100% zero across all
  184 rows) despite CLAUDE.md describing a projections blend; the *embedded*
  copy in `index.html` did have real projections for 175/184 rows from an
  earlier one-off pull (2026-08-03) that was never written back to the CSV
  file — the two had quietly diverged. Fixed by pulling live from
  fantasypros.com directly (ECR + blended FP/Yahoo ADP, confirmed their
  half-PPR consensus rankings go 882 deep) and rebuilding both files at 250
  rows; also recovered season-long FPTS projections for the 59 players
  FantasyPros exposes without a login (full projections are paywalled).
  Shipped as PR #4 on `hkeseyan/aeo-draft-lab`, pending merge/deploy.*
- 🆕 2026-08-24 — **Custom/personal rankings** — wants the ability to enter
  their own player rankings instead of relying solely on ECR. User explicitly
  deferred this themselves ("we can keep it that way until we develop a
  different page or something") — not blocking, revisit later.
- 🔧 2026-08-25 — **League-aware custom projections/rankings engine** — a
  projections model unique to each league type's actual scoring incentives
  (e.g. bestball caring about weekly ceiling more than season-long value,
  guillotine caring about early-season floor since a bad week can eliminate
  you, a keeper league weighting age/contract-years higher). User explicitly
  deferred this themselves ("maybe that's something we can build later, not
  in this next iteration") — bigger idea, not scoped yet.
  *Elevated 2026-08-25 — this is now the actual blocker for guillotine/
  bestball leagues having any real identity beyond a label (see the
  leagueType entry above): "the main difference... is really going to be how
  I rank the players." User wants to spend the next 2-4 days designing this
  together via several discussions (planned over phone/Remote Control) —
  not a solo build. Nothing implemented yet; this entry is the anchor for
  that design work across sessions.*
- ✅ 2026-08-24 — **Friendlier roster/keeper entry UI for new leagues** —
  today, populating League B/C's rosters/keepers means pasting pipe-delimited
  text into the Leagues tab's raw textarea (works, but not friendly). User is
  fine continuing to paste data via chat for now (or using the existing raw
  textarea directly) until either Yahoo import lands or this gets a proper
  form — explicitly deferred, not needed yet.
  *Done 2026-08-25 — "Edit rosters with a form instead of raw text" button on
  the Leagues tab builds a per-owner card (add-player row + a table of
  existing entries with a remove button) from the current Owners +
  Rosters-raw fields; every add/remove immediately re-serializes back into
  `#lgRostersRaw` in the same `owner|player|drafted|keeper` format, so
  nothing else about saving/loading a league profile had to change — this is
  a friendlier editor for the exact same data, not a new data model. One-way
  sync (raw → builder) on open; re-click the button to resync after a manual
  raw edit.*
- ✅ 2026-08-24 — **Tendency bias granularity too fine** — half-point steps
  (-3 to +3 by 0.5) were more precision than the user ever actually uses.
  *Done — step is now whole integers only (-3..3 by 1); typed-in fractional
  values round to the nearest integer on change.*
- 🆕 2026-08-24 — **Possible future: bulk-set a league-wide baseline
  tendency** — e.g. "RBs go earlier / QBs go later than usual in this
  league" as a market-wide adjustment, separate from per-owner tendencies.
  User plans to hand-edit individual owner values for now and says that's
  fine; would only want tooling here if hand-editing across a whole league
  becomes too much work. Explicitly deferred, revisit if asked.
- 🆕 2026-08-24 — **Rookie flag on players** — wants to see rookie status
  alongside position, not just POS tags. No data source for this in the
  current CSV pipeline (`players-2026.csv` has no rookie/experience column)
  — would need sourcing (FantasyPros data often carries this) before this
  can be built, not just a UI change.

- 🆕 2026-08-20 — **Planned: live walkthrough.** User offered to run a draft
  on-screen and talk through how they actually use the features. Worth doing
  before building more UI — the Draft Wizard research had to be done from
  search results (fantasypros.com is blocked by the sandbox egress proxy), so
  first-hand observation is the best calibration available. Capture what comes
  out of it as new entries here.
- 🆕 2026-08-20 — Overall direction: make the app look/feel/behave closer to
  **FantasyPros Draft Wizard** (a working baseline, not a clone — it stays
  custom to this league). Researched their feature set and wrote a gap
  analysis into `SPECS.md` → "Target feature set (Draft Wizard baseline)".
  The individual features below are the broken-out backlog from that.
- ✅ 2026-08-20 — **Player queue** — pre-rank/star players you want, shown as
  an ordered shortlist during the draft; Draft Wizard queues players and
  surfaces the top queued option when you're on the clock.
  *Done 2026-08-24 — a "Q" checkbox column in Best Available adds/removes a
  player from a "My Queue" card (ADP order); queue entries drop out of view
  once that player is drafted (by anyone) and reappear automatically on
  undo, since it's a display filter over the live pool, not a one-time
  removal. Persists via /api/setup like keepers/trades/tendencies.*
- 🆕 2026-08-20 — **Tiers** — group players into tiers with a visible break
  in the pool list, plus a "N left in this tier" counter that turns red as a
  tier empties. Currently `players-2026.csv` has a `tier` column that the app
  parses but never displays.
- ✅ 2026-08-20 — **Smarter rival pick logic** — today rivals pick randomly
  within an ADP noise window. Draft Wizard weighs roster needs + positional
  scarcity per team, and offers Basic vs Advanced modes. Wants: rivals
  respect starting-lineup needs and stop taking a 3rd QB in round 8.
  *Done — rivals now score on ADP + roster need + tendency, with a hard veto
  on positions at their depth cap. See SPECS.md → Opponent model.*
- ✅ 2026-08-20 — **Per-owner draft tendencies** (our version of "Draft
  Intel") — since this is the same 12 guys every year, let each owner carry a
  tendency profile (e.g. "Taron reaches for QB early", "Jiro is RB-heavy
  rounds 1-3") that biases their sim picks. Toggle per owner.
  *Done — per-owner QB/RB/WR/TE bias with enable toggles on the Teams &
  Keepers tab; persisted in saved config.*
- ✅ 2026-08-20 — **Player pool is smaller than the draft** — `players-2026.csv`
  has 184 players but the draft is 192 slots (12 × 16), so mocks run dry ~8
  picks early and the last round or two become forced scavenging. Either
  extend the CSV past 192 or shorten `LEAGUE.rounds`. Surfaced while testing
  the new opponent model.
  *Done 2026-08-24 — pool extended to 250, see the "ADP/ECR data feels
  stale" entry above.*
- 🆕 2026-08-20 — **Post-draft analysis / draft grade** — after a mock: grade,
  projected standings/finish vs the other 11 rosters, positional ranks,
  strengths & weaknesses, and biggest steals/reaches vs ADP.
- 🆕 2026-08-20 — **Pick-value & scarcity cues on the clock** — show runs
  ("4 RBs gone since your last pick"), positional scarcity warnings, and
  who's likely gone before your next pick (already partly present as
  "projected availability" — wants to be more prominent).
- 🆕 2026-08-20 — **Redo / rewind to any point** — Draft Wizard can restart a
  mock from any earlier pick to test a different branch. Today there's only a
  single-step `undo()`.
- ✅ 2026-08-20 — **Keeper cost/value view** — a dedicated read on each
  keeper: cost round vs ADP round, surplus value, and which rival keepers are
  bargains. The math exists (`keepValue`) but isn't surfaced as its own view.
  *Done 2026-08-25 — new "Keeper cost/value" card on the Data tab: every
  currently-kept player league-wide, owner/pos/cost round/ADP round/value,
  sorted best-value-first. Only shown for classic round-cost keeper leagues
  (`leagueType==='keeper' && keeperCostType==='round'`) — dynasty has no cost
  round, dollar-cost auction keepers aren't comparable to a round, redraft
  has no keepers at all.*
- ✅ 2026-08-23 — **Multi-league support, League Manager, versioned backups,
  Sleeper import.** Built independently (local Claude Code session, no
  network access to this repo at the time) alongside today's PR #2 merge —
  reconciled together once both were discovered. League profiles (settings,
  owners/slots, rosters, player pool) moved from hardcoded consts into
  KV, editable from a new **Leagues** tab (create/edit/delete, no code
  changes needed); a header dropdown switches the active league and every
  `/api/*` route scopes by `?league=`. Also adds: draft-pick and player/
  keeper trades (new **Trades** tab); full cloud persistence of keepers/
  trades/tendencies/in-progress picks (previously only keepers+trades
  round-tripped, a real draft-in-progress could be lost on reload); a
  rolling 30-snapshot backup history with one-click restore; and a
  best-effort Sleeper-league import (owners + rosters, reviewed before
  saving — Sleeper doesn't expose ADP/projections or draft type). See
  SPECS.md → "League profiles".
- ✅ 2026-08-18 — Draft order should be editable from within the app (today
  it's a hardcoded constant, `OWNER_SLOT`, in `public/index.html`; no UI to
  change it).
  *Done — solved by the above: the Leagues tab's owner/slot editor.*
- 🆕 2026-08-18 — More feature ideas exist from a prior Claude Cowork spec
  session, not yet transcribed here — user will bring them over from another
  device. Once added, triage each into its own entry below.
- ✅ 2026-09-27 — **Made NHL points rankings draft-safe while projections are still one-season based.** Yahoo and Fantrax points My Rank now anchor to the active platform's ADP and cap the raw model's movement at ±5 picks in the top 25, ±10 from 26-100, and ±15 later. The raw league/VORP rank remains visible in the tooltip, capped disagreements receive a warning marker, and the projection column is explicitly labeled `2025 Proj`. Fantrax ranks recalculate when live Fantrax ADP arrives. Yahoo Categories/Roto remains category-native and is not translated into points-market rank.

