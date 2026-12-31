import assert from 'node:assert/strict';
import '../public/draft-lean.js';
const { build, order, goneBy } = globalThis.DraftLean;

const picks = (positions, keepers = []) => positions.split(' ').map((pos, i) => ({ pick: i + 1, pos, keeper: keepers.includes(i + 1) }));
// Newest first; keeper picks do not count, and the picks left are renumbered.
const lean = build([
  { season: '2026', teams: 12, picks: picks('QB RB WR QB DEF', [1]) },
  { season: '2025', teams: 12, picks: picks('QB QB RB WR') },
  { season: '2024', teams: 10, picks: picks('WR WR') }
], 12);
assert.deepEqual(lean.seasons, ['2026', '2025']);
assert.deepEqual(lean.counts, [{ season: '2026', picks: 5, keepers: 1 }, { season: '2025', picks: 4, keepers: 0 }]);
assert.equal(goneBy(lean, 'QB', 2), 2);
assert.deepEqual(lean.curve.QB, [2, 2]);   // (3rd + 1st) / 2; only 2025 had a second
assert.deepEqual(lean.curve.RB, [2]);
assert.deepEqual(lean.curve.DST, [4]);
assert.equal(build([{ season: '2024', teams: 10, picks: picks('WR') }], 12), null);
assert.equal(build([{ season: '2026', teams: 12, picks: picks('WR', [1]) }], 12), null);

// Positions mix the league's way; within a position ADP order holds.
const p = name => ({ name, pos: name.replace(/\d/, '') });
const names = list => list.map(x => x.name);
assert.deepEqual(names(order(['RB1', 'RB2', 'WR1', 'QB1', 'QB2'].map(p), { curve: { QB: [1, 3], RB: [2, 5], WR: [4] } })), ['QB1', 'RB1', 'QB2', 'WR1', 'RB2']);
// Past what the history covers, a player never passes the last one it covers.
assert.deepEqual(names(order(['QB1', 'QB2', 'QB3', 'WR1', 'TE1'].map(p), { curve: { QB: [5, 9] } })), ['WR1', 'QB1', 'TE1', 'QB2', 'QB3']);
// The league can take a position far earlier than ADP, but nobody falls more
// than a round: a tight end taken late in the past does not bury an elite one.
const deep = { teams: 2, curve: { TE: [30], QB: [1] } };
const board = ['RB1', 'TE1', 'RB2', 'RB3', 'RB4', 'RB5', 'RB6', 'QB1'].map(p);
assert.deepEqual(names(order(board, deep)), ['RB1', 'QB1', 'RB2', 'TE1', 'RB3', 'RB4', 'RB5', 'RB6']);
console.log('draft lean: ok');
