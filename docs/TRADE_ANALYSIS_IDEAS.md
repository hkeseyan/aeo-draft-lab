# Trade analysis: unbuilt ideas

Written 2026-12-31, when [PR #93](https://github.com/hkeseyan/aeo-draft-lab/pull/93)
(November, never merged) was closed. None of this is built. It is here so it can
be picked up without reading the old branch first.

**Old code:** branch `codex/yahoo-auction-keeper-trades`, also kept by GitHub as
`refs/pull/93/head` (commit `fbcf7a9`). The main files are
`yahoo-trade-analysis.js`, `yahoo-auction-draft.js`,
`docs/YAHOO_TRADE_ANALYSIS.md` and `tests/yahoo-trade-analysis.test.mjs`. It
predates the current keeper code and conflicts with `main`, so **rebuild on
current code; don't merge the branch.** It was tested with fixtures only.

## What `main` already does

Pending offers with each player's keeper cost, eligibility and next-season
value; a next-season verdict (`SPECS.md` → "Next-season keeper value"); keeper
value in waiver bids and order. The keeper rules live in
`public/keeper-rules.js`; don't bring over the branch's copy.

## Ideas, in a suggested order

1. **Roster effect of a trade.** For each side: active players before and after
   (IR/IL not counted), cuts needed or spots opened against the draftable roster
   size, and position counts. A multi-position player counts at each position.
   *Needs:* both rosters (`/api/yahoo/roto-rosters` reads them already) and the
   league's roster size. Old code: `rosterContext()`.
2. **Auction budget effect.** Keeper cost of each side, plus the change in the
   $1-per-open-spot reserve. `main` totals each side but ignores the reserve.
   *Needs:* nothing new. Old code: `keeperScenario()`.
3. **This season, not only next.** Compare what each side gives for the rest of
   the season and for the playoff weeks, kept apart from next season's keeper
   value. Today's verdict ignores this season.
   *Needs:* a source of league-scored rest-of-season and playoff projections.
   That is the hard part; the old code only accepted numbers handed to it.
4. **Contending or rebuilding.** A dated note per team (intent, optional playoff
   odds, source) that decides whether this season or next leads the verdict.
   The standings give a record, not intent, so don't infer it silently.
   *Needs:* a place to set it in the app. `valuation-engine.js` already has
   `competitiveWindow`, and `player-opinions.js` has contender / rebuilding.
5. **Counteroffers.** Name a partner and up to 8 players a side; check them
   against both current rosters and analyse them like real offers, labelled
   hypothetical. The old tool took up to 6. Read only: nothing is sent to Yahoo.
6. **Market value and the 2-for-1 discount.** What the other manager is likely
   to think, separate from what the players are worth to you. The old rule, on
   one source's values:
   - sort each side's players, best first;
   - players who only fill the receiving team's open spots count in full; the
     rest count above a supplied replacement value, never below zero;
   - divide the player at rank *i* by *i*.

   With full rosters and replacement value 20: one player worth 100 scores 80;
   players worth 72 and 45 (117 raw) score 64.5; five worth 30 (150 raw) score
   about 22.8. **Never checked against real completed trades.** Dynasty values
   used on a keeper or redraft league are only a stand-in, and should say so.
   *Needs:* a market source whose terms allow it. KeepTradeCut bans automated
   collection; see `docs/DYNASTY_VALUATION.md`.
7. **A saved record of each auction's prices.** Keyed by Yahoo league and
   season, a new copy only when Yahoo's answer changes, so keeper costs survive
   Yahoo dropping or changing old data. `main` reads the draft live and caches
   it for a day. Old code: `saveYahooAuctionLedger()`.
8. **Assistant (MCP) tools.** `get_yahoo_draft_results` and
   `get_yahoo_trade_analysis`, the second behind its own consent
   (`trade-context:read`) because it returns more than `trades:read` does. Also
   answer the protocol version a client asks for, when supported
   (`2025-11-25`, `2025-06-18`, `2025-03-26`).
9. **Tie the saved Yahoo connection to the account that made it.** Only matters
   once a second admin exists.

Analysis output should list what was missing (rosters, projections, market
values, strategy) rather than give a verdict on partial inputs.
