# Dynasty valuation: options to talk through

Written 2026-12-31. **Nothing here is built.** It is the starting point for a
conversation, and source terms were read on that date.

Dynasty means keeping a player costs nothing beyond the roster spot (see
`SPECS.md` → "League profiles"). So a player's value is what they give over
several seasons, not this season's value minus a keeper price.

## The dynasty leagues the app knows

| League | Where | Format |
|---|---|---|
| Peak D23 | Sleeper, NFL | 12 teams, superflex, PPR, 6-pt pass TD, TE premium (+1); QB, 2 RB, 3 WR, TE, 2 FLEX, SF; 3 IR, 3 taxi |
| Peak D24 | Sleeper, NFL | 12 teams, superflex, PPR, 6-pt pass TD, TE premium (+0.5); QB, 2 RB, 3 WR, TE, 3 FLEX, SF; 4 IR, 4 taxi |
| GSB Dynasty Football | Sleeper, NFL | 12 teams, 1 QB, PPR, 4-pt pass TD; QB, 2 RB, 3 WR, TE, 2 FLEX, K, DEF; 2 IR, 3 taxi |
| SBCFBL | Fantrax, NBA | dynasty with player contracts and a salary cap, H2H categories. Fantrax's public API returns no contract or salary fields |
| NCAA Power 5 Football | MFL | imported as dynasty on 2026-08-24; not in in-season coverage, so current status is unknown |

Game of Zones Dynasty is **not** in this list: despite the name it is a keeper
league (`docs/KEEPERS.md`).

The three Sleeper rows come from the in-season connector's cached Sleeper
settings (`league_type` 2, which is Sleeper's dynasty). **Their saved profiles
say `redraft`**: the Sleeper importer (`GET /api/import/sleeper/:id`) sets no
`leagueType`. The importer was fixed on 2026-12-31 and now sets it, but the three
saved profiles still say `redraft`; change them on the Leagues tab before any
valuation reads them.

## What data is available

### Football

| Source | What it gives | Terms |
|---|---|---|
| [FantasyCalc](https://fantasycalc.com/terms-of-usage) | Market values built from real trades. Settings for 1QB or superflex, team count, PPR and TE premium. Includes rookie picks, age and Sleeper IDs (one superflex call returned 421 rows, 24 of them picks). Updates every 3 hours | Free under 1,000 monthly users. Only `GET /values/current` may be called; cache at least 3 hours; visible credit and link on every page showing the values or anything derived from them. **May not be used to make a substitute for their trade calculator.** No scraping |
| [KeepTradeCut](https://keeptradecut.com/terms-and-conditions) | Crowd-voted market values, 1QB and superflex | **Bans automated collection** and reuse of its data on other sites. Numbers can only be looked up by hand |
| [DynastyProcess](https://github.com/dynastyprocess/data) | Weekly `values.csv` with 1QB and 2QB values and age | GPL-3.0. Its values are derived from FantasyPros rankings, so it is not an independent opinion |
| Sleeper API (already used) | Rosters, ages, league settings, traded picks | Public, no key |

### Basketball

| Source | What it gives | Terms |
|---|---|---|
| [Hashtag dynasty rankings](https://hashtagbasketball.com/fantasy-basketball-dynasty-rankings) | Overall, contending, rebuilding and points views, with ages | Visible without a login. No terms page found (`/terms` is a 404), so no permission for automated pulls is assumed |
| [FantasyPros dynasty rankings](https://www.fantasypros.com/nba/rankings/dynasty-overall.php) | Expert consensus | The page exists; its rows did not load in a plain fetch. Terms not read |
| The app's NBA pool | This season's projections, with an `age` column | Already in the app |

No trade-based basketball market comparable to FantasyCalc turned up in a short
search.

### Already in the repo

- `ageTrajectory()` in `public/index.html`: a simple year-over-year trend by
  position and age, football only, used for keeper auction targets.
- `valuation-engine.js`: separates fair value from market value and has
  contending / rebuilding adjustments.
- PR #93 (open): a package rule for 2-for-1 and 3-for-1 trades. Each extra
  player counts for less, after subtracting what a replacement would give. It has
  not been checked against real completed trades.

## Approaches

### A. Market values only

Show FantasyCalc's value for every rostered player and pick, matched to each
league's settings.

- **For:** small to build; says what other managers are likely to accept;
  includes picks.
- **Against:** no opinion of its own; football only; ignores most league
  scoring details; closest to the "substitute for their trade calculator" limit.

### B. Our own multi-year model

League-scored value over replacement this season, projected forward with an age
curve and discounted by year. The discount depends on whether the team is
contending or rebuilding.

- **For:** uses each league's real scoring and lineup; works for both sports;
  the reasoning is visible.
- **Against:** the age curves are crude; rookies and picks have no projections,
  so they need a separate method; nothing to check it against.

### C. Both, side by side (recommended)

Two numbers per player: **Market** (FantasyCalc) and **Mine** (a simple version
of B). The gap between them is the useful part: sell what the market rates above
Mine, buy what it rates below. Keep the two separate, the same way auction
leagues keep Market $ and Target $ apart. Picks use the market value only at
first.

- **For:** useful after the first step (market values), and Mine can improve
  without breaking anything.
- **Against:** the most work of the three; two numbers to read.
- **Order:** fix the Sleeper league type, add Market with its credit line and a
  3-hour cache, then add Mine.

On the FantasyCalc limit: a private tool showing their value next to our own,
with credit, looks like permitted use. A full trade calculator running on their
numbers would not. If Trade Finder grows that way, ask them first
(fantasycalcff@gmail.com).

## Decisions needed

1. **Approach?** Recommended: C.
2. **First use:** trades, rookie drafts, or deciding who to cut? Recommended:
   trades, including picks.
3. **First sport?** Recommended: the three Sleeper football leagues. The NBA
   side has no open market source, and SBCFBL also needs contract data.
4. **How far ahead should Mine look?** Recommended: three seasons, with each
   team marked contending, neutral or rebuilding by you.
5. **Is FantasyCalc enough as the market, with KeepTradeCut only checked by
   hand?** Recommended: yes.
