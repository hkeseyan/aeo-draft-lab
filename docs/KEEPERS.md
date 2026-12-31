# Keeper leagues: where things stand and what's next

Pick-up notes, last updated 2026-12-31. Open questions are under "Next
steps". Behavior is specified in `SPECS.md`
("Yahoo NFL import" and "Keeper-adjusted round values"). Open requests are in
`FEEDBACK.md`.

## Rules, per league

Only the season's draft sets a player's cost. Adds, drops and trades never change
it. Every league may have its own rules; dynasty and redraft leagues get no
keeper costs.

| League | Draft | Cost to keep next season | Limits |
|---|---|---|---|
| Alpha Epsilon Omega (NFL) | snake | one round earlier; undrafted = 10th; a 1st-rounder can't be kept | 3 per team; 3 keeper seasons per player, not counting the one drafted or added; resets after a year not kept |
| Fantastic (NFL) | auction | price + $1; undrafted $2 | roster spots and $200, holding $1 per empty non-IR spot |
| AEOK (NFL) | auction | price + $1; undrafted $2, **QB $6** | same as Fantastic |
| Game of Zones (NBA) | auction | price + $1; undrafted $2 | same as Fantastic |

## Where the code is

`public/keeper-rules.js` holds the rules; `yahoo-keeper-costs.js` applies them
on the server.

In `public/index.html`:

- `yahooKnownKeeperLeague`, `yahooLeagueBoard`: costs from Yahoo's draft
  results.
- `showYahooKeeperCosts`: the next-season table on Draft → Teams & Keepers.
- `keeperDraftBoard`, `projectKeepers`, `valuationKeepers`, `keepValue`: the
  "Goes" round and value.
- `payKeepers`: which pick each keeper uses up.
- `roundColor`, `roundChip`: the round color scale.

In `worker.js`: `/api/yahoo/league-rosters`, `/api/yahoo/draft-results`,
`/api/yahoo/keeper-history`. Tests: `tests/yahoo-nfl.test.mjs` and the keeper
checks in `tests/boot-smoke.mjs`, and `tests/yahoo-keeper-costs.test.mjs`.

## Checked on real data, and not

- **Checked (at a glance, by the user):** AEO's next-season costs, including
  players already kept 3 seasons. Two redraft leagues imported fine.
- **Not checked:** auction keeper costs (Fantastic, AEOK, Game of Zones); the
  "Yrs kept" column player by player; pricing a renewed league from last
  season's draft before its own draft (only possible once Yahoo opens the next
  season).
- **Next season's import** carries each auction league's price model (see
  `SPECS.md`), not last season's dollar values. Tested with made-up Yahoo data
  only; check it when Yahoo opens the 2027 leagues.

## Next steps

1. **Keeper cost in trade and waiver decisions** (built 2026-12-31; `SPECS.md` →
   "Next-season keeper value"). Rules and values are in `public/keeper-rules.js`,
   the server side in `yahoo-keeper-costs.js`. Nothing is checked against real
   Yahoo data.
   - Waiting on the user: paste a football ROS ranking in Waiver Lab (for AEO;
     Fantastic and AEOK don't need one). Check that the basketball Hashtag sync
     has run.
   - **The bid rule is a first guess** (1% of budget per round, or per $2; cap
     10%). The user wants it tested against many examples and more data, then
     modelled. Change `BID_RULE` in `public/keeper-rules.js`.
   - **Proposed next, not built: multi-year keeper value** (the user wants a mix
     of dynasty and ROS rankings, without free or endless keeping). Value = the
     sum, over only the seasons the player can still be kept, of (what he would
     be worth that season minus what he would cost then), never below zero since
     he can be dropped, with later seasons counted less.
     - Cost each season comes from the league rules: +$1 a year, or one round
       earlier a year; AEO stops at 3 keeper seasons and at round 1.
     - Worth: next season from ROS rank (Fantastic and AEOK: the 2027 price
       estimate), the season after half ROS and half dynasty, the third from
       dynasty rank. Three seasons at most, weighted 1, 0.6, 0.36.
     - Those weights and the mix are guesses, to be tested on examples.
       Contending or rebuilding would change them
       (`docs/TRADE_ANALYSIS_IDEAS.md`).
     - Football may not need a pasted dynasty ranking: `dynasty-values.js`
       (PR #209) already projects three seasons under a league's scoring
       ("Mine": recent points per game and an age curve). Suggested for years 2
       and 3. It reads Sleeper leagues today, has no value for players with
       under 6 games (rookies included), and isn't built for basketball, where a
       dynasty ranking would be pasted.
     - FantasyCalc market values are also loaded, but its terms bar use as a
       substitute trade calculator, so don't total them
       (`docs/DYNASTY_VALUATION.md`). `keeperBreakEvenBid` in
       `public/index.html` already does a simpler version for auction targets.
   - To consider: have the model avoid suggesting a keeper-worthy player as the
     drop; today the bid only goes down for it.
   - Decided 2026-12-31: Fantastic and AEOK bids and trade verdicts use the
     middle of the 2027 price range, not ROS rank.
   - [PR #93](https://github.com/hkeseyan/aeo-draft-lab/pull/93) was never merged
     and is closed; its Yahoo sign-in check is now on `main`. Its unbuilt ideas
     are written up in `docs/TRADE_ANALYSIS_IDEAS.md`.
2. **League-specific lean for "Goes"**: built 2026-12-31 (`SPECS.md` → "League
   draft habit"). **Waiting on the user, once per league:** sign in, open the
   league, Draft → Teams & Keepers → **Read past drafts from Yahoo**. Until then
   "Goes" is ADP only. Not checked on real Yahoo data: that past drafts and their
   keeper marks read correctly, and that the result matches how AEO drafts. No
   lean was taken from the built-in AEO drafted-round column: it covers only
   players still rostered, and keepers show at their cost round.
3. **Dynasty valuation:** talk it through with the user before building. Options
   are in `docs/DYNASTY_VALUATION.md`.
   An early 2027 price range with a keep or drop call is shown beside the cost
   for Fantastic and AEOK (`docs/FANTASTIC_2026.md`). The user looked at Fantastic's column and
   said it looks right (2026-12-31); AEOK not checked.
4. **Per-league auction values:** part of the valuation models; see `CLAUDE.md`
   → "Auction pricing architecture".
