import assert from 'node:assert/strict';
import { diffTransactions, txnScanContentHash } from '../transaction-diff.js';

const NOW = Date.parse('2026-12-26T22:00:00Z');
const SEC = (minsAgo) => Math.floor((NOW - minsAgo * 60_000) / 1000);
const MY_TEAM = '478.l.69840.t.1';
const RIVAL_TEAM = '478.l.69840.t.2';

const baseTxns = [
  {
    transaction_key: '478.l.69840.tr.10',
    type: 'add/drop',
    status: 'successful',
    timestamp: SEC(120),
    faab_bid: 14,
    players: [
      { player_key: '478.p.100', name: 'Waiver Star', pos: 'PG', team: 'BOS', type: 'add', source_type: 'waivers', destination_type: 'team', destination_team_key: RIVAL_TEAM },
      { player_key: '478.p.101', name: 'Dropped Vet', pos: 'SF', team: 'LAL', type: 'drop', source_type: 'team', source_team_key: RIVAL_TEAM, destination_type: 'waivers' },
    ],
  },
];

// 1. Baseline scan records watermark & recent drops/FAAB without firing new alerts.
const b1 = diffTransactions(null, baseTxns, MY_TEAM, NOW);
assert.equal(b1.diff.isBaseline, true);
assert.equal(b1.diff.newCount, 0);
assert.equal(b1.diff.requiresLineupReaudit, false);
assert.equal(b1.nextState.seenKeys.length, 1);
assert.equal(b1.nextState.recentDrops.length, 1);
assert.equal(b1.nextState.recentWaiverOutcomes.length, 1);
assert.equal(b1.nextState.recentWaiverOutcomes[0].faab_bid, 14);

// 2. Identical repeat poll produces 0 new moves and identical contentHash (KV write skipped).
const h1 = await txnScanContentHash(b1.nextState);
const b2 = diffTransactions(b1.nextState, baseTxns, MY_TEAM, NOW + 4 * 3600_000);
assert.equal(b2.diff.isBaseline, false);
assert.equal(b2.diff.newCount, 0);
assert.equal(b2.diff.requiresLineupReaudit, false);
const h2 = await txnScanContentHash(b2.nextState);
assert.equal(h1, h2, 'contentHash ignores volatile scannedAt');

// 3. Rival drop only -> captured in newlyDropped watchlist, does NOT trigger my lineup re-audit.
const rivalDropTxn = {
  transaction_key: '478.l.69840.tr.11',
  type: 'drop',
  status: 'successful',
  timestamp: SEC(30),
  faab_bid: null,
  players: [
    { player_key: '478.p.202', name: 'Cut Upside Guy', pos: 'C', team: 'DEN', type: 'drop', source_type: 'team', source_team_key: RIVAL_TEAM, destination_type: 'waivers' },
  ],
};
const s3 = diffTransactions(b2.nextState, [rivalDropTxn, ...baseTxns], MY_TEAM, NOW + 5 * 60_000);
assert.equal(s3.diff.newCount, 1);
assert.equal(s3.diff.myMoves.length, 0);
assert.equal(s3.diff.newlyDropped.length, 1);
assert.equal(s3.diff.newlyDropped[0].byMe, false);
assert.equal(s3.diff.requiresLineupReaudit, false);

// 4. My team wins a FAAB claim (add/drop) -> triggers requiresLineupReaudit & records FAAB bid.
const myClaimTxn = {
  transaction_key: '478.l.69840.tr.12',
  type: 'add/drop',
  status: 'successful',
  timestamp: SEC(5),
  faab_bid: 9,
  players: [
    { player_key: '478.p.300', name: 'New Pickup', pos: 'SG/SF', team: 'OKC', type: 'add', source_type: 'waivers', destination_type: 'team', destination_team_key: MY_TEAM },
    { player_key: '478.p.301', name: 'My Cut', pos: 'PF', team: 'MIA', type: 'drop', source_type: 'team', source_team_key: MY_TEAM, destination_type: 'waivers' },
  ],
};
const s4 = diffTransactions(s3.nextState, [myClaimTxn, rivalDropTxn, ...baseTxns], MY_TEAM, NOW + 10 * 60_000);
assert.equal(s4.diff.requiresLineupReaudit, true);
assert.equal(s4.diff.myMoves.length, 2);
assert.equal(s4.diff.myMoves[0].direction, 'acquired');
assert.equal(s4.diff.myMoves[0].name, 'New Pickup');
assert.equal(s4.diff.myMoves[1].direction, 'dropped_or_traded');
assert.equal(s4.diff.waiverOutcomes.length, 1);
assert.equal(s4.diff.waiverOutcomes[0].mine, true);
assert.equal(s4.nextState.lastMyRosterChangeAt, NOW + 10 * 60_000);

// 5. Commissioner transaction affecting my team is flagged and requests lineup re-audit.
const commishTxn = {
  transaction_key: '478.l.69840.tr.13',
  type: 'commish',
  status: 'successful',
  timestamp: SEC(1),
  faab_bid: null,
  players: [
    { player_key: '478.p.400', name: 'Commish Add', pos: 'C', team: 'SAS', type: 'add', destination_type: 'team', destination_team_key: MY_TEAM },
  ],
};
const s5 = diffTransactions(s4.nextState, [commishTxn, myClaimTxn, rivalDropTxn, ...baseTxns], MY_TEAM, NOW + 15 * 60_000);
assert.equal(s5.diff.commishActions.length, 1);
assert.equal(s5.diff.commishActions[0].involvesMyTeam, true);
assert.equal(s5.diff.requiresLineupReaudit, true);

// 6. Pending/failed status or empty transaction_key are ignored; successful and missing status are kept.
const emptyBase = diffTransactions(null, [], MY_TEAM, NOW).nextState;
const myDrop = (key, extra) => ({
  transaction_key: key,
  type: 'drop',
  timestamp: SEC(10),
  players: [{ player_key: '478.p.500', name: 'Mine', pos: 'C', team: 'DEN', type: 'drop', source_type: 'team', source_team_key: MY_TEAM, destination_type: 'waivers' }],
  ...extra,
});
const ignored = diffTransactions(
  emptyBase,
  [myDrop('478.l.69840.tr.20', { status: 'pending' }), myDrop('478.l.69840.tr.21', { status: 'failed' }), myDrop('', { status: 'successful' })],
  MY_TEAM,
  NOW,
);
assert.equal(ignored.diff.newCount, 0);
assert.equal(ignored.diff.myMoves.length, 0);
assert.equal(ignored.diff.requiresLineupReaudit, false);
const kept = diffTransactions(
  emptyBase,
  [myDrop('478.l.69840.tr.22', { status: 'successful' }), myDrop('478.l.69840.tr.23', {})],
  MY_TEAM,
  NOW,
);
assert.equal(kept.diff.newCount, 2);
assert.equal(kept.diff.requiresLineupReaudit, true);

// 7. Plain drop by me: dropped_or_traded move, byMe true, re-audit.
const plainDrop = diffTransactions(emptyBase, [myDrop('478.l.69840.tr.24', { status: 'successful' })], MY_TEAM, NOW);
assert.equal(plainDrop.diff.myMoves.length, 1);
assert.equal(plainDrop.diff.myMoves[0].direction, 'dropped_or_traded');
assert.equal(plainDrop.diff.newlyDropped[0].byMe, true);
assert.equal(plainDrop.diff.requiresLineupReaudit, true);

// 8. Trade where my team is the source: dropped_or_traded move and re-audit (trades are not "drops").
const tradeTxn = {
  transaction_key: '478.l.69840.tr.25',
  type: 'trade',
  status: 'successful',
  timestamp: SEC(10),
  players: [
    { player_key: '478.p.600', name: 'Traded Away', pos: 'PF', team: 'MIA', type: 'trade', source_type: 'team', source_team_key: MY_TEAM, destination_type: 'team', destination_team_key: RIVAL_TEAM },
  ],
};
const trade = diffTransactions(emptyBase, [tradeTxn], MY_TEAM, NOW);
assert.equal(trade.diff.myMoves.length, 1);
assert.equal(trade.diff.myMoves[0].direction, 'dropped_or_traded');
assert.equal(trade.diff.requiresLineupReaudit, true);

// 9. Baseline leaves out drops older than 48h and waiver results older than 7 days.
const oldDrop = myDrop('478.l.69840.tr.26', { status: 'successful', timestamp: SEC(49 * 60) });
const oldWaiver = { ...baseTxns[0], transaction_key: '478.l.69840.tr.27', timestamp: SEC(8 * 24 * 60) };
const oldBase = diffTransactions(null, [oldDrop, oldWaiver], MY_TEAM, NOW);
assert.equal(oldBase.nextState.recentDrops.length, 0);
assert.equal(oldBase.nextState.recentWaiverOutcomes.length, 0);

console.log('Transaction diff: baseline watermark, KV hash stability, rival drops, FAAB claims, and commissioner overrides passed.');
