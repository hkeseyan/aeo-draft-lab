# Player-stat lookup

**Status:** v1 built (2026-12-26) under **Tools → Player lookup**, available across **NFL, NBA, and NHL**. Pure client module `public/player-lookup.js` (`PlayerLookup`) + thin browser controller `public/player-lookup-ui.js`.

## Problem it solves

Fantasy platform UIs omit useful views or hide them behind inconsistent screens — for example, Yahoo Fantasy Football's mobile Players list hides **Season (average)**, whereas Yahoo Basketball mobile and Yahoo Football web both show it.

## What v1 includes

1. **Season Average (per-game) default + Season Total toggle** across all three sports:
   - **NBA:** `MIN`, `PTS`, `REB`, `AST`, `STL`, `BLK`, `TO`, `3PM`, `FG%`, `FT%`
   - **NHL:** skater (`G`, `A`, `+/-`, `PPP`, `SOG`, `BLK`, `HIT`) and goalie (`W`, `SV`, `GA`, `SHO`, `SV%`) views
   - **NFL:** `Proj/g` and `Total` side by side. **Honest denominator:** NFL's embedded pool does not carry a `gp` column, so `Proj/g` is explicitly labeled `≈ /17g pace` (`avgBasis: 'pace_17'`) rather than pretending to be a player-level games projection.
2. **Search, filter & sort** — accent-insensitive search by name/team/position, multi-platform position filter, availability filter (`All` / `Available` / `Rostered`), and clickable column sorting (with lower-is-better defaults for `TO`, `GA`, `ADP`, `ECR`, `Rank`).
3. **Cross-platform context** — hover tooltips show Yahoo / Fantrax / Sleeper position eligibility and ADP differences; injury status badges surface when loaded.
4. **Side-by-side comparison** — pin up to 4 players and compare every metric with the best value highlighted per row (ties are not all highlighted).

## Next discovery steps (needs user walkthrough)

- Walk through specific mobile pain points across Yahoo Football, Hashtag Basketball, and NFL Next Gen Stats to add requested columns/views.
- Add actual season-to-date vs. last-3 / last-7 game trends once a permitted live game-log source is chosen (see `docs/ESPN_AUDIT.md`).
- Expose lookup through the read-only API/MCP layer once the sport pools move out of `public/index.html`.
