# NBA team code crosswalk

Verified live 2026-12-11 while building Lineup Budget, which needs to translate
our embedded pool's team code into ESPN's team-schedule API's own code
(`public/worker.js`'s `NBA_TEAM_ESPN_SLUG`). Kept here as the full reference
since the four sources disagree in more places than just the ones that
mattered for that one lookup.

**Checked the premise first:** no source collapses two different teams onto
the same short code — every mismatch below is a spelling/length variant of
the *same* team (`GS` vs `GSW` is still the Warriors on both sides), never one
code meaning different teams on different sites. 23 of 30 teams use the exact
same code everywhere; the other 7 are listed below.

| Team | Our pool | ESPN | Fantrax | Yahoo |
|---|---|---|---|---|
| Golden State Warriors | GSW | GS | GS | GSW |
| New Orleans Pelicans | NOR | NO | NO | NOP |
| New York Knicks | NYK | NY | NY | NYK |
| Phoenix Suns | PHO | PHX | PHO | PHX |
| San Antonio Spurs | SAS | SA | SA | SAS |
| Utah Jazz | UTH | UTAH | UTA | UTA |
| Washington Wizards | WAS | WSH | WAS | WAS |

All other 23 teams (ATL, BOS, BKN, CHA, CHI, CLE, DAL, DEN, DET, HOU, IND, LAC,
LAL, MEM, MIA, MIL, MIN, OKC, ORL, PHI, POR, SAC, TOR) use the identical code
across every source checked.

## How each was checked

- **ESPN**: `GET https://site.api.espn.com/apis/site/v2/sports/basketball/nba/teams`
  (live, unauthenticated, reachable from this environment).
- **Fantrax**: `GET https://www.fantrax.com/fxea/general/getPlayerIds?sport=NBA`
  (live, unauthenticated, public player feed — same one `docs/MULTISPORT_PLAN.md`
  already documents for NHL).
- **Yahoo**: read from real production data already synced by this app
  (`leagueSnapshot:game-of-zones-dynasty`'s `roster`/`available` rows, which
  carry Yahoo's own `editorial_team_abbr` field) — not a fresh API probe, since
  that needs an authenticated session this agent doesn't have. Genuinely live,
  just sourced from an existing sync rather than a new call.
- **Our pool**: read directly from `PLAYERS_CSV_NBA` in `public/index.html`.
- **NBA.com**: not checked. Every endpoint tried (`stats.nba.com`,
  `cdn.nba.com`) returned a 403 or connection failure from this environment —
  likely Akamai bot protection, unrelated to the specifics of this task. If a
  real need for the literal official-site code ever comes up, this needs
  retrying from an environment NBA.com doesn't block, not assumed from memory.

## If another source gets added later

Add it as a new column here, and if it doesn't match our pool's code for one
of the 7 teams above, add that translation to `NBA_TEAM_ESPN_SLUG`-style maps
wherever that source's codes get consumed (don't assume a new source follows
either convention without checking it the same way).
