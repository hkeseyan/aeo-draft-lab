import assert from 'node:assert/strict';
import worker from '../worker.js';
import { detectEliminations, reconstructGuillotineMarket } from '../guillotine-faab-history.js';
import { actionUrgency, briefingEmailHtml, buildDailyBriefing } from '../daily-briefing.js';

const ts = (iso) => Math.floor(Date.parse(iso) / 1000);

// 1. Synthetic 4-team guillotine ($1000 budget each = $4000 market):
//    - Team 1 (budget hoarder, spent $0) gets eliminated Week 1 (6 drops) -> $1000 dead cash removed!
//    - Remaining 3 teams have $3000 market cash before Week 2 bid ($300 by Team 2 = 30% of winner, 10% of market).
//    - Team 2 (now $700 left) gets eliminated Week 2 (6 drops) -> $700 dead cash removed!
//    - Remaining 2 teams have $2000 market cash before Week 3 bid ($200 by Team 3 = 20% of winner, 10% of market).
const makeElimTxns = (teamKey, iso, count = 6) =>
  Array.from({ length: count }, (_, i) => ({
    transaction_key: `tr.elim.${teamKey}.${i}`,
    type: 'drop',
    timestamp: ts(iso),
    players: [{ type: 'drop', source_team_key: teamKey, name: `Player ${teamKey}-${i}`, pos: 'WR' }],
  }));

const archive = {
  leagueId: 'off-with-their-heads',
  leagueName: 'Off with their Heads',
  leagueKey: '470.l.274725',
  season: '2026',
  transactions: [
    ...makeElimTxns('t.1', '2026-09-15T08:00:00Z', 6),
    {
      transaction_key: 'tr.bid.1',
      type: 'add/drop',
      timestamp: ts('2026-09-16T08:00:00Z'),
      faab_bid: 300,
      players: [
        { type: 'add', destination_type: 'team', destination_team_key: 't.2', name: 'Star RB', pos: 'RB', team: 'SF' },
        { type: 'drop', source_team_key: 't.2', name: 'Bench WR', pos: 'WR' },
      ],
    },
    ...makeElimTxns('t.2', '2026-09-22T08:00:00Z', 6),
    {
      transaction_key: 'tr.bid.2',
      type: 'add/drop',
      timestamp: ts('2026-09-23T08:00:00Z'),
      faab_bid: 200,
      players: [
        { type: 'add', destination_type: 'team', destination_team_key: 't.3', name: 'Elite WR', pos: 'WR', team: 'MIN' },
        { type: 'drop', source_team_key: 't.3', name: 'Depth TE', pos: 'TE' },
      ],
    },
    {
      transaction_key: 'tr.add.t4',
      type: 'add',
      timestamp: ts('2026-09-14T08:00:00Z'),
      players: [{ type: 'add', destination_type: 'team', destination_team_key: 't.4', name: 'Free Agent', pos: 'QB' }],
    },
  ],
};

const elims = detectEliminations(archive.transactions);
assert.equal(elims.length, 2);
assert.deepEqual(elims.map((e) => e.teamKey), ['t.1', 't.2']);

const mkt = reconstructGuillotineMarket(archive, { startingBudget: 1000, initialTeams: 4 });
assert.equal(mkt.initialTeams, 4);
assert.equal(mkt.startingMarketCash, 4000);
assert.equal(mkt.eliminationsDetected, 2);
assert.equal(mkt.teamsRemaining, 2);
assert.equal(mkt.cumulativeDeadBudget, 1700, '$1000 from t.1 + $700 remaining from t.2');
assert.equal(mkt.totalFaabSpent, 500);
assert.equal(mkt.survivingMarketCashFinal, 1800, '$4000 - $1700 dead - $500 spent');

// Bid 1: after t.1 chopped -> 3 alive, $3000 market cash, $300 bid = 30% winner / 10% market.
assert.equal(mkt.bids[0].teamsAlive, 3);
assert.equal(mkt.bids[0].totalMarketCashBefore, 3000);
assert.equal(mkt.bids[0].winnerBudgetBefore, 1000);
assert.equal(mkt.bids[0].winnerBudgetAfter, 700);
assert.equal(mkt.bids[0].pctOfWinnerBudget, 30);
assert.equal(mkt.bids[0].pctOfMarketCash, 10);
assert.equal(mkt.bids[0].seasonPhase, 'early');

// Bid 2: after t.2 chopped -> 2 alive, $2000 market cash, $200 bid = 20% winner / 10% market.
assert.equal(mkt.bids[1].teamsAlive, 2);
assert.equal(mkt.bids[1].totalMarketCashBefore, 2000);
assert.equal(mkt.bids[1].pctOfWinnerBudget, 20);
assert.equal(mkt.bids[1].pctOfMarketCash, 10);
assert.equal(mkt.bids[1].cumulativeDeadBudget, 1700);
assert.equal(mkt.byPosition.RB.medianBid, 300);
assert.equal(mkt.byPosition.WR.medianBid, 200);

// 2. Visual day urgency sorting & badges: TODAY > TOMORROW > future date.
const now = Date.parse('2026-12-30T18:00:00Z'); // 10:00 AM PT on 2026-12-30
assert.equal(actionUrgency({ message: '2026-12-30: Curry out' }, now).label, 'TODAY');
assert.equal(actionUrgency({ message: '2026-12-31: Empty UTIL' }, now).label, 'TOMORROW');
assert.equal(actionUrgency({ message: '2027-01-01: Future swap' }, now).label, '2027-01-01');

const brief = buildDailyBriefing({
  now,
  coverageSummary: {
    counts: { VERIFIED_SAFE: 0, ACTION_REQUIRED: 1, PARTIAL: 0, UNVERIFIED: 0, ERROR: 0 },
    leagues: [
      {
        leagueId: 'yahoo-showtime-league',
        leagueName: 'Showtime League',
        sport: 'nba',
        status: 'ACTION_REQUIRED',
        issues: [
          { code: 'idle', message: '2027-01-01: Future issue' },
          { code: 'empty', message: '2026-12-31: Tomorrow issue' },
          { code: 'injured', message: '2026-12-30: Today issue' },
        ],
      },
    ],
  },
});
assert.deepEqual(
  brief.actionItems.map((a) => a.urgencyLabel),
  ['TODAY', 'TOMORROW', '2027-01-01'],
  'actionItems must sort TODAY -> TOMORROW -> future'
);
assert.match(brief.textSummary, /\[TODAY\] Showtime League: 2026-12-30/);
assert.match(brief.textSummary, /\[TOMORROW\] Showtime League: 2026-12-31/);
const html = briefingEmailHtml(brief);
assert.match(html, />TODAY<\/span>/);
assert.match(html, />TOMORROW<\/span>/);

// 3. Worker route GET /api/inseason/guillotine-history (auth + reconstruction).
const kvStore = new Map([
  ['league:off-with-their-heads', JSON.stringify({ id: 'off-with-their-heads', name: 'Off with their Heads', teams: 4 })],
  ['transactionArchive:off-with-their-heads', JSON.stringify(archive)],
]);
const kv = {
  async get(k, o) { const v = kvStore.get(k); return v == null ? null : (o?.type === 'json' ? JSON.parse(v) : v); },
  async put(k, v) { kvStore.set(k, v); },
  async list() { return { keys: [] }; },
};
const env = { MOCKS: kv, AUTH_TOKEN: 'secret' };
assert.equal((await worker.fetch(new Request('https://example.test/api/inseason/guillotine-history?league=off-with-their-heads'), env)).status, 401);
const histRes = await worker.fetch(new Request('https://example.test/api/inseason/guillotine-history?league=off-with-their-heads', { headers: { 'x-auth-token': 'secret' } }), env);
assert.equal(histRes.status, 200);
const hist = await histRes.json();
assert.equal(hist.cumulativeDeadBudget, 1700);
assert.equal(hist.bids.length, 2);

console.log('Guillotine FAAB backwards budget/liquidity analyzer & TODAY/TOMORROW urgency badges passed.');
