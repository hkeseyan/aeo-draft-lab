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
   - No football ROS ranking is needed while the 2027 estimates last. Check
     that the basketball Hashtag sync has run.
   - **The bid rule is a first guess** (1% of budget per round, or per $2; cap
     10%). The user wants it tested against many examples and more data, then
     modelled. Change `BID_RULE` in `public/keeper-rules.js`.
   - **This season and the season after are built for the football auction
     leagues** (`SPECS.md` → "Next-season keeper value"). The user's direction:
     this season counts by far the most, then next; later seasons little, and
     keeping costs something, unlike dynasty. Weights (`LATER_WEIGHT`,
     `TRADE_WEIGHTS` in `public/keeper-rules.js`) are unfitted; test them on
     real trades. AEO (snake) has the season after too (2026-12-31), and
     basketball has this season and the season after (age curve `NBA_AGE` in
     `yahoo-keeper-costs.js`, a guess; no early price estimate or bids; not
     checked on real data). Still to do: a value for next season's rookies at
     draft prep. The age step stands in for a dynasty
     ranking in the later season.
   - The user's own price calls go in the app (**My price calls**, private), not
     in this repo. The early estimates are rough; expect corrections.
   - Built 2026-12-31: Waiver Lab never suggests a keeper-worthy player as the
     drop. The assistant's waiver opportunities tool
     (`waiver-opportunities.js`) leaves them out too.
   - Decided 2026-12-31: Fantastic and AEOK bids and trade verdicts use the
     middle of the 2027 price range, not ROS rank.
   - [PR #93](https://github.com/hkeseyan/aeo-draft-lab/pull/93) was never merged
     and is closed; its Yahoo sign-in check is now on `main`. Its unbuilt ideas
     are written up in `docs/TRADE_ANALYSIS_IDEAS.md`.
2. **League-specific lean for "Goes"**: built 2026-12-31 (`SPECS.md` → "League
   draft habit" and "AEO keeper habits"). The user read AEO's real drafts: the
   past-draft counts look right while the usual players are kept. A version that
   measured against each season's ADP looked worse to them and was reverted the
   same day. **Habits are calibrated, not
   hard-coded** (the user, 2026-12-31): a one-RB-one-WR rule for rounds 1-2 was
   built and removed the same day. Over 200 mocks on the built-in rosters the
   mock rivals already behave as described: teams keeping 1 RB took 2 RBs with
   their first two picks 17% of the time, teams keeping 2+ did so 2% of the
   time. Since 2027-01-02 mock rivals also rank players by where the league
   takes them. A nudge to keep each position on the league's pace was tried and
   dropped: teams keeping 1 RB then took 2 about 40% of the time. With a made-up
   RB-heavy history, teams keeping no RB take 2 about 70% of the time, which may
   be more than the user expects. Not yet compared with the real past drafts. No one in AEO keeps a kicker or a defence (the
   user, 2026-12-31): built, on screen and in trade and waiver advice.
   - **Next season's "Goes"** uses the early 2027 estimate for the order within
     each position (the user's choice, 2026-12-31). The estimate rates Sean
     Tucker low, so he still shows undrafted there, against the user's R8-12.
     The user checked both on 2026-12-31: next season's list looks right, and
     the "Gone by end of" table looked good at a glance.
     **My round calls** (private) sets the user's own round for a player, and
     the server values AEO trades and bids on the same order. Its scoring half
     is full PPR, not AEO's half.
3. **Dynasty valuation:** talk it through with the user before building. Options
   are in `docs/DYNASTY_VALUATION.md`.
   An early 2027 price range with a keep or drop call is shown beside the cost
   for Fantastic and AEOK (`docs/FANTASTIC_2026.md`). The user looked at Fantastic's column and
   said it looks right (2026-12-31); AEOK not checked.
4. **Per-league auction values:** part of the valuation models; see `CLAUDE.md`
   → "Auction pricing architecture".
