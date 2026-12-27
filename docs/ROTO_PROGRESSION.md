# Roto progression & weekly note

Pure, deterministic module (`public/roto-progression.js`, exposed as `RotoProgression`) that turns an already-computed `RotoForecast` model, `CategoryGaps`, and `CategoryFit` into a weekly progression note for any NBA or NHL roto league. **Plain code only — no AI model, no ambient browser state.**

## What it produces

1. **Normalized on Me** (`normalizeToTeam`): compares the selected team against the league average, best, worst, and immediate team ahead/behind in every category. Signs are flipped for lower-is-better categories (`TO`, `GAA`) so positive always means better than league average.
2. **Cap pacing & streaming phase** (`pacingSummary`): reports used/total slot capacity, unfilled ("filler") games open, tight positions (`≥95%` used), open positions (`>2` games unfilled), and a deterministic streaming phase:
   - `over-cap` — planned starts exceed roster capacity and nothing is unfilled
   - `patient` — early season (`>35` days left, before January) with open cap
   - `ramp` — mid-season (Jan–Mar) with open cap
   - `push` — final stretch (`≤35` days left) with open cap
   - `weekly` — Fantrax-style weekly lineup lock (no shared season cap)
   - `balanced` — near cap
3. **Sure starts & injured list** (`playerBuckets`): groups rostered players by `CategoryFit` tier (`green` = sure start, `amber` = selective, `red` = avoid overstarting) with remaining scheduled games and planned/counted GP, and lists injured players with optional return-date / missed-game estimates when present.
4. **Filler target stat profile** (`fillerTargetLine`): derives per-game targets strictly from the team's own roster baselines and contested categories (no hardcoded stat numbers):
   - Contested counting categories target the **75th percentile** (25th for lower-is-better) of the roster's per-game rates.
   - Uncontested counting categories hold the roster average.
   - Ratio categories (`FG%`, `FT%`, `SV%`, `GAA`) target meeting/beating the roster's pooled rate so filler starts do not dilute team percentages.
5. **Copyable weekly note** (`buildWeeklyNote` / `formatWeeklyNote`): concise plain-text brief suitable for pasting or handing off to a future scheduled report (Story 5).

## Daily OS checklist mapping (Story 6)

| Checklist item | Status |
| --- | --- |
| API brings data in automatically | Partial — Yahoo roto rosters (`/api/yahoo/roto-rosters`) and live roto standings (`/api/roto-current`) exist; live per-position games-used counters are not yet pulled. |
| Normalized on Me | Built (`normalizeToTeam` + UI table in **In-season → Roto standings → Roto progression & weekly note**). |
| Players I'm starting for sure and how many games left | Built (`playerBuckets.sureStarts` with remaining schedule games & planned/counted GP). |
| How many games of filler and what stats to fill | Built (`pacingSummary.unfilled` + `fillerTargetLine`, with Jan–Mar `ramp` guidance). |
| Build for playoffs & injured players factor in | Adapted to roto: there are no playoffs — season ends on `seasonEndDate` (82-game position caps kept). Injured players surface in `playerBuckets.injured` with optional `gamesLikelyMissed` estimates. |
| When to start streaming harder + position balance | Built (`pacingSummary.phase`, `tightSlots`, `openSlots`). |
| Trade for stats I need or keepers | Existing `TradePartners` / `KeeperAnalysis` modules cover complementary needs; in-season Trade Lab UI remains planned. |
| Graph in an app | Already built as the **Distance from competition** chart on the same page. |
| Suggest what stats I need to start | Built (`fillerTargetLine` per-game target profile). |
| Project remaining games with manual GP overrides & daily auto-decrement | Already built in **Lineup Budget** (`RotoInput` + `projectTeamByCalendar`). |

## Still open (needs user / external data)

- Compare formulas against last season's Game of Zones Google Sheet (not stored in this public repo).
- Verify live Yahoo games-used counters per position once synced, so the weekly note can blend banked actual games used with remaining schedule capacity.
