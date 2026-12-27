import assert from 'node:assert/strict';
import { setup, player } from './fixtures/yahoo-refresh.mjs';

console.log = () => {}; console.error = () => {};
const copies = (kv) => [...kv.data.keys()].filter((k) => k.startsWith('footballCopy:')).sort();
const pause = () => new Promise((r) => setTimeout(r, 5)); // copies are keyed by the millisecond

const add = { transaction: [{ transaction_key: 'tr.1', type: 'add', status: 'successful', timestamp: '1700000000', faab_bid: '7' }, { players: { 0: { player: [[{ player_key: 'p.5' }, { name: { full: 'Added Example' } }, { display_position: 'RB' }], { transaction_data: [{ type: 'add', source_type: 'waivers', destination_team_key: 't.2' }] }] }, count: 1 } }] };

const { kv, world, run } = setup();
world.roster = [player(1, 'Roster Example', { slot: 'WR', status: 'Q' })];
world.available = [player(5, 'Pool Example')]; world.transactions = [add];
await run();
assert.equal(copies(kv).length, 1);
const copy = kv.json(copies(kv)[0]);
assert.match(copies(kv)[0], /^footballCopy:test-league:\d{4}-\d\d-\d\dT/);
assert.equal(copy.roster[0].injury_status, 'Q'); assert.equal(copy.available[0].name, 'Pool Example');
assert.deepEqual(copy.transactions[0], { transaction_key: 'tr.1', type: 'add', status: 'successful', timestamp: 1700000000, faab_bid: '7', players: [{ player_key: 'p.5', name: 'Added Example', pos: 'RB', team: '', type: 'add', source_type: 'waivers', source_team_key: '', destination_type: '', destination_team_key: 't.2' }] });

await pause(); kv.writes.length = 0; await run();
assert.equal(copies(kv).length, 1, 'nothing changed, nothing saved');
assert.ok(!kv.writes.some((k) => k.startsWith('footballCopy')));

await pause(); world.roster = [player(1, 'Roster Example', { slot: 'BN', status: 'Q' })]; await run();
assert.equal(copies(kv).length, 2, 'a lineup change is saved'); assert.equal(kv.json(copies(kv)[0]).roster[0].roster_slot, 'WR', 'the older copy is kept');

// Failures are gaps, not changes.
await pause(); world.transactionsFail = true; await run(); assert.equal(copies(kv).length, 2);
await pause(); world.yahooFails = true; await run(); assert.equal(copies(kv).length, 2);
world.yahooFails = false; world.transactionsFail = false;
await pause(); world.available = []; world.roster = [player(1, 'Roster Example', { slot: 'WR' })]; await run();
assert.equal(kv.json(copies(kv)[2]).available, null, 'a saved fallback is not passed off as a fresh copy');

for (const sport of ['nhl', 'nba']) {
  const other = setup({ sport }); other.world.roster = [player(1, 'Other Example', { slot: 'BN' })];
  await other.run(); assert.equal(copies(other.kv).length, 0, `${sport} is not copied`);
}
process.stdout.write('football-copies tests passed\n');
