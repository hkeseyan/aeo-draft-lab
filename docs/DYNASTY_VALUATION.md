# Dynasty valuation: decisions and open points

Written 2026-12-31 and updated the same day. The football Market and Mine values
are built (`SPECS.md` → "Dynasty values"); the rest is not. Source terms were
read on that date.

Dynasty means keeping a player costs nothing beyond the roster spot (see
`SPECS.md` → "League profiles"). So a player's value is what they give over
several seasons, not this season's value minus a keeper price.

## Decided (2026-12-31)

1. **Two values per player:** Market and Mine.
2. **Order of use:** trades, then cuts, then rookie drafts.
3. **Football first.**
4. **Mine looks three seasons ahead,** to start; adjust after seeing how good it is.
5. **FantasyCalc as the market source** is fine. Disagreements get talked through
   player by player. KeepTradeCut can start as a hand copy, with the aim of
   working out its method later (see "Replicating KeepTradeCut").

## The leagues

Six Sleeper NFL dynasty leagues, each reporting `league_type` 2 (dynasty) on
Sleeper. All have 12 teams and full or half PPR.

| League | QB | Scoring | Starters | IR / taxi |
|---|---|---|---|---|
| Peak D23 | superflex | PPR, 6-pt pass TD, TE +1 | QB, 2 RB, 3 WR, TE, 2 FLEX, SF | 3 / 3 |
| Peak D24, D27, D28 | superflex | PPR, 6-pt pass TD, TE +0.5 | QB, 2 RB, 3 WR, TE, 3 FLEX, SF | 4 / 4 |
| GSB Dynasty Football | 1 QB | PPR, 4-pt pass TD | QB, 2 RB, 3 WR, TE, 2 FLEX, K, DEF | 2 / 3 |
| Die-Nasty | superflex | half PPR, 6-pt pass TD, TE +1 | QB, 2 RB, 3 WR, TE, 2 FLEX, SF | 5 / 3 |

Only Peak D23, Peak D24 and GSB have profiles in in-season coverage, and those
are **saved as `redraft`**. The Sleeper importer (`GET /api/import/sleeper/:id`)
was fixed on 2026-12-31 and now sets the type, but those saved profiles do not
change by themselves: set them to dynasty on the Leagues tab, and import the
other three, before any valuation reads a profile.

Also known: an MFL league imported as dynasty on 2026-08-24, current status
unknown. Game of Zones Dynasty is a keeper league despite its name
(`docs/KEEPERS.md`). SBCFBL is a contract league (below).

## SBCFBL: a contract league

Fantrax, NBA, H2H categories, salary cap. Players are held on contracts, so it is
neither dynasty (held indefinitely) nor keeper (a bad price can simply be
dropped). Value has to count:

- production over each remaining contract year;
- that year's salary, turned into the same units as production using the
  league's cap;
- **negative totals:** an expensive multi-year contract is a liability. A keeper
  or auction surplus stops at zero because the player can be released; a contract
  surplus must not.

**Proposed:** give it its own league type, `contract`, even as the only such
league, because both existing types get its economics wrong. Football comes
first.

**Needed before building:** the contract list (Fantrax's public API has no salary
or contract fields), the cap, maximum length and yearly raises, what cutting a
player costs, whether contracts move with trades, and the rookie and extension
rules.

## What data is available

### Football

| Source | What it gives | Terms |
|---|---|---|
| [FantasyCalc](https://fantasycalc.com/terms-of-usage) | Market values built from real trades. Settings for 1QB or superflex, team count, PPR and TE premium. Includes rookie picks, age and Sleeper IDs (one superflex call returned 421 rows, 24 of them picks). Updates every 3 hours | Free under 1,000 monthly users. Only `GET /values/current` may be called; cache at least 3 hours; visible credit and link on every page showing the values or anything derived from them. **May not be used to make a substitute for their trade calculator.** No scraping |
| [KeepTradeCut](https://keeptradecut.com/) | Crowd-voted & trade-sourced market values (1QB and superflex, TEP off / TE+ / TE++ / TE+++; 12-team 0.5 PPR baseline) | No official public API or CSV export |
| [DynastyProcess](https://github.com/dynastyprocess/data) | Weekly `values.csv` with 1QB and 2QB values and age | GPL-3.0. Its values are derived from FantasyPros rankings, so it is not an independent opinion |
| Sleeper API (already used) | Rosters, ages, league settings, traded picks | Public, no key. See the terms note under "Replicating KeepTradeCut" |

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
- PR #93 (closed; the rule is in `docs/TRADE_ANALYSIS_IDEAS.md`): a package rule for 2-for-1 and 3-for-1 trades. Each extra
  player counts for less, after subtracting what a replacement would give. It has
  not been checked against real completed trades.

## Approaches

- **A. Market only:** show FantasyCalc's value. Small, but no opinion of its own.
- **B. Own model only:** league-scored value over replacement, an age curve and a
  discount per year. No market to compare against, and nothing to check it.
- **C. Both, side by side (chosen):** Market and Mine stay separate, as Market $
  and Target $ do in auction leagues. The gap is the trade signal.

Built: Market with its credit line, Mine, and a first trade check (it totals both). The
screen reads each league's type and scoring live from Sleeper, so the saved
`redraft` setting does not affect it. Mine now starts from the market (with DynastyProcess at 20% since 2027-01-02) (`SPECS.md`
→ "Dynasty values").

Not built: stats-based values for picks, the KeepTradeCut hand copy, cuts and
rookie-draft views, basketball and contracts.

## Replicating KeepTradeCut

[Its own FAQ](https://keeptradecut.com/frequently-asked-questions) describes
three parts:

| Part | What KeepTradeCut does | What we can do |
|---|---|---|
| Crowd | "Keep, trade, cut" votes scored with an adapted Elo | Build the same vote screen. It reflects only who votes, so it tunes Mine rather than measuring the market |
| Trades | A private formula over millions of real trades | Not on our own. The six leagues hold 230 completed trades (193 players), and collecting other leagues' trades runs into Sleeper's terms. Use FantasyCalc, which is already built from real trades |
| Package adjustment | Adds value to the side giving up the better player; no formula published | Built: a side's extra pieces count only above 800, fitted on 39 uneven 2026 trades from those leagues |

**Sleeper's terms.** The [API docs](https://docs.sleeper.com/) say the API is
free for non-commercial use, under 1,000 calls a minute. The
[terms of use](https://support.sleeper.com/en/articles/5486620-terms-of-use)
(updated 2026-12-22, section 12) bar automated access to data from the service
without Sleeper's written consent. Ask Sleeper before collecting trades from
leagues the user is not in.

**Private storage note.** Keep any external market snapshots or fitted models in private storage (KV), never committed into this public repository or exposed on a public page.

**FantasyCalc limit.** Its terms bar using its data or derivatives to make a
substitute for its trade calculator. The user decided on 2026-12-31 that this
private tool is not recreating the site, so the trade check totals Market and
Mine. Revisit that if the tool is ever opened to other people.

## Later: model how others value players

Requested 2026-12-31, not started. **For a strong model, run when the user says.**
Goal: predict how KeepTradeCut, FantasyCalc and others move a player's value as
settings change (superflex, PPR, TE premium, team count, pass TD points), so
fewer settings need pulling and unoffered ones (6-pt pass TD) can be covered.

- Inputs: the daily FantasyCalc snapshots this app keeps (KV keys
  `market:dynasty:nfl:<date>`, all 18 QB/PPR/TE combinations), each site's own
  description of its method, and any KeepTradeCut values the user copies by hand.
- Report: the fitted adjustment per setting and position, how far off it is on
  settings held out of the fit, and which settings still need pulling.
- Keep fitted numbers and private market snapshots out of this repository.

## Still open (handoff, 2027-01-02)

What the app does today is in `SPECS.md` → "Dynasty values".

Waiting on the user:

- Is the contending/rebuilding swing (up to 30%) the right size?
- SBCFBL: the `contract` type, its contract list, cap, cut cost, whether
  contracts move in trades, and the rookie and extension rules.

Known weaknesses, raised with the user and not fixed:

- Stats and DynastyProcess ranks are priced on the market's own curve, so the
  market's top players can only be marked down (Gibbs is the example).
- The stats model declines running backs 15% a year after 25 over seven seasons,
  which may be harsh.
- DynastyProcess assumes 12-team full PPR (its 2020 methodology page), and how it
  builds superflex values today is not public.
- The 800 package value was fitted on 39 superflex trades with present-day
  values; it is untested on 1QB.

To build, in the user's order:

- Cuts view, then rookie drafts. Picks have no stats-based value.
- How to blend further market sources, including KeepTradeCut. The user believes
  most leaguemates go by KeepTradeCut and wants Market to reflect that.
- The modelling task above (also on the Daily OS board).

Upkeep:

- After week 18, rebuild the stats file:
  `node scripts/build-nfl-production.mjs 2026` (it runs through 16 games).
