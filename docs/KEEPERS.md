# Keeper leagues: where things stand and what's next

Pick-up notes, last updated 2026-12-31. Trade and waiver labels are in PRs that
wait on the user to allow or do the merge; see "Next steps". Behavior is specified in `SPECS.md`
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
- **Known gap:** a newly imported Game of Zones season does not carry over the
  league's custom auction values.

## Next steps

1. **Use keeper costs in trade and waiver decisions** (requested 2026-12-30;
   labels built, not yet merged).
   - Done: the rules are in `public/keeper-rules.js`; Trade Lab's pending offers
     and MCP `get_pending_trades` show each player's cost and eligibility
     (`yahoo-keeper-costs.js`). Not yet checked on real Yahoo data.
   - Done: Waiver Lab reports label pickups and drops the same way. Also not
     checked on real data.
   - Waiting on the user: merging [PR #184](https://github.com/hkeseyan/aeo-draft-lab/pull/184)
     (trade offers), then the waiver PR stacked on it.
   - Questions for the user, with the recommended answer:
     1. Should keeper cost change bids, rankings or trade verdicts? Recommended:
        not yet. Keep labels until next-season values exist (item 4).
     2. Close PR #93? Recommended: yes. Its cost rules are covered; its market
        value and projection analysis can be read from the branch later.
   - [PR #93](https://github.com/hkeseyan/aeo-draft-lab/pull/93) is **open,
     unmerged and conflicting with `main`**. It has server-side keeper costs and
     trade analysis for the two NFL auction leagues (`yahoo-auction-draft.js`,
     `yahoo-trade-analysis.js`, `docs/YAHOO_TRADE_ANALYSIS.md`, tests). Its cost
     rules match the table above. Reuse the parts rather than merging the branch
     as is, and don't write a third copy of the rules.
2. **League-specific lean for "Goes"** (for example, QBs going early). Deferred:
   ECR and ADP are good enough for now. "Goes" orders by ADP only today.
3. **Dynasty valuation:** talk it through with the user before building. Options
   are in `docs/DYNASTY_VALUATION.md`.
4. **Per-league auction values:** part of the valuation models; see `CLAUDE.md`
   → "Auction pricing architecture".
