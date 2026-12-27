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

console.log('Transaction diff: baseline watermark, KV hash stability, rival drops, FAAB claims, and commissioner overrides passed.');
