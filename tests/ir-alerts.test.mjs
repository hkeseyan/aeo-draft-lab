import assert from 'node:assert/strict';
import worker from '../worker.js';
import { nextIrState, notCheckedReason } from '../ir-alerts.js';
import { setup, player } from './fixtures/yahoo-refresh.mjs';

console.log = () => {};
const errors = []; console.error = (e) => errors.push(e);

// Someone Yahoo does list as IR-eligible, so its eligibility can be trusted.
const hurt = player(9, 'Hurt Example', { status: 'IR', eligible: ['WR', 'IR'] });
const healthyInIr = (extra = {}) => player(1, 'Healthy Example', { slot: 'IR', ...extra });
const bench = (n) => player(20 + n, `Bench ${n}`, { slot: 'BN' });
const only = (state) => { const open = Object.values(state.open); assert.equal(open.length, 1); return open[0]; };

// Found, unchanged, cleared, then found again - and never emailed: leaving a
// player in an injury slot is often the plan.
{
  const { world, run } = setup();
  world.roster = [healthyInIr(), bench(1)]; world.available = [hurt];
  let state = await run();
  assert.equal(state.result, 'stuck'); assert.equal(only(state).uncertain, '');
  const { firstSeenAt } = only(state);
  assert.equal(only(await run()).firstSeenAt, firstSeenAt, 'unchanged keeps its first date');
  world.roster = [healthyInIr({ slot: 'WR' }), bench(1)];
  state = await run();
  assert.equal(state.result, 'clear'); assert.deepEqual(state.open, {}); assert.equal(state.resolved[0].name, 'Healthy Example');
  world.roster = [healthyInIr(), player(2, 'Second Example', { slot: 'IR' })];
  assert.equal(Object.keys((await run()).open).length, 2);
  assert.equal(world.mailTries.length, 0, 'nothing is ever sent');
  // Dropped players are fixed too.
  world.roster = [bench(1)]; assert.equal((await run()).result, 'clear');
}

// Still qualifies: not stuck. The keeper flag must not hide the injury status.
for (const keeper of [null, false, true]) {
  const { world, run } = setup();
  world.roster = [player(1, 'Injured Example', { slot: 'IR', status: 'IR', eligible: ['WR', 'IR'], keeper })];
  const state = await run();
  assert.equal(state.result, 'clear');
}

// Slot names in each sport, both ways round.
for (const [sport, slot, eligible, status] of [['nfl', 'IR', ['IR'], 'O'], ['nhl', 'IR', ['IR'], 'IR-LT'], ['nhl', 'IR+', ['IR+'], 'DTD'], ['nhl', 'IR+', ['IR'], 'IR'], ['nba', 'IL', ['IL', 'IL+'], 'INJ'], ['nba', 'IL+', ['IL+'], 'GTD']]) {
  const { world, run } = setup({ sport });
  world.available = [player(9, 'Hurt Example', { status, eligible: ['C', ...eligible] })];
  world.roster = [player(1, 'Case Example', { slot, status, eligible: ['C', ...eligible] })];
  assert.equal((await run()).result, 'clear', `${sport} ${slot} qualifies`);
  world.roster = [player(1, 'Case Example', { slot, eligible: ['C'] })];
  const p = only(await run());
  assert.deepEqual([p.slot, p.uncertain], [slot, ''], `${sport} ${slot} stuck`);
}
// Upgraded from IR to day-to-day: IR+ still fits, plain IR does not.
{
  const { world, run } = setup({ sport: 'nhl' });
  world.roster = [player(1, 'Better Example', { slot: 'IR', status: 'DTD', eligible: ['C', 'IR+'] })];
  assert.equal(only(await run()).uncertain, '');
}

// Missing or contradictory eligibility is labelled, never stated as fact.
for (const [label, roster, available] of [
  ['no eligibility at all', [healthyInIr({ eligible: null })], []],
  ['nobody listed as IR-eligible', [healthyInIr()], []],
  ['listed as eligible with no injury', [healthyInIr({ eligible: ['WR', 'IR'] })], [hurt]],
  ['on an injury list but not eligible', [healthyInIr({ status: 'IR' })], [hurt]]
]) {
  const { world, run } = setup();
  Object.assign(world, { roster, available });
  assert.ok(only(await run()).uncertain, label);
}
// Injured, and Yahoo sent no IR eligibility: recorded as unsettled, not as clear.
{
  const { world, run } = setup();
  world.roster = [player(1, 'Injured Example', { slot: 'IR', status: 'IR', eligible: null })];
  const state = await run();
  assert.equal(state.result, 'unverified'); assert.equal(state.unverified.length, 1);
}

// Failed, empty and saved-fallback reads say not checked and keep the problem.
{
  const { world, run } = setup();
  world.yahooFails = true;
  let state = await run();
  assert.equal(state.result, 'not_checked'); assert.match(state.reason, /503/, 'says what Yahoo answered'); assert.equal(state.lastGoodReadAt, null);
  world.yahooFails = false; world.roster = [healthyInIr()]; world.available = [hurt];
  await run();
  for (const broken of [{ yahooFails: true }, { roster: [] }]) {
    const saved = { yahooFails: world.yahooFails, roster: world.roster };
    Object.assign(world, broken); state = await run();
    assert.equal(state.result, 'not_checked'); assert.ok(state.reason); assert.equal(only(state).name, 'Healthy Example'); assert.ok(state.lastGoodReadAt);
    Object.assign(world, saved);
  }
}
{
  const readAt = 1e12;
  const snapshot = { roster: [{ player_key: 'p.1', name: 'A', roster_slot: 'BN' }], available: [], coverage: { roster: 'yahoo' }, freshness: { roster: { current: true, source: 'yahoo' } }, sourceStatus: { yahoo: { ok: true, syncedAt: readAt } } };
  assert.equal(notCheckedReason(snapshot, readAt), '');
  assert.equal(nextIrState(null, { id: 'x' }, snapshot, readAt + 2 * 36e5).result, 'not_checked', 'stale read');
  assert.ok(notCheckedReason({ ...snapshot, freshness: { roster: { current: true, source: 'fantasypros' } }, coverage: { roster: 'fantasypros' } }, readAt));
  assert.ok(notCheckedReason({ ...snapshot, roster: [{ name: 'A', roster_slot: '' }] }, readAt));
}

// Direct checks of the pure functions.
{
  const readAt = 1e12;
  const mk = (roster, yahoo = { ok: true, syncedAt: readAt }) => ({ roster, available: [], coverage: { roster: 'yahoo' }, freshness: { roster: { current: true, source: 'yahoo' } }, sourceStatus: { yahoo } });
  // Already open and now unverified: stays open, is not resolved.
  const was = { playerKey: 'p.1', name: 'A', slot: 'IR', firstSeenAt: 5 };
  const unverifiedSnap = mk([{ player_key: 'p.1', name: 'A', roster_slot: 'IR', injury_status: 'IR' }]);
  const kept = nextIrState({ open: { 'p.1': was } }, { id: 'x' }, unverifiedSnap, readAt);
  assert.equal(kept.result, 'stuck'); assert.deepEqual(kept.open['p.1'], was); assert.equal(kept.resolved.length, 0); assert.equal(kept.unverified.length, 1);
  // Resolved history is capped at 20.
  const old = Array.from({ length: 25 }, (_, i) => ({ playerKey: `old.${i}`, name: `Old ${i}` }));
  const capped = nextIrState({ resolved: old }, { id: 'x' }, mk([{ player_key: 'p.2', name: 'B', roster_slot: 'BN' }]), readAt);
  assert.equal(capped.resolved.length, 20);
  // notCheckedReason: Yahoo off, and failed with no error text.
  assert.match(notCheckedReason({ ...mk([]), sourceStatus: {} }, readAt), /turned off/);
  assert.equal(notCheckedReason(mk([], { ok: false }), readAt), 'The Yahoo read failed.');
}
// playerAvailability is not exported from ir-alerts.js, so it is not tested.

// Existing position output is unchanged; the new facts are separate.
for (const [sport, pos] of [['nfl', 'WR/RB'], ['nhl', 'C/LW'], ['nba', 'C/LW']]) {
  const { world, run, kv } = setup({ sport });
  world.roster = [player(1, 'Multi Example', { slot: 'BN', status: 'O', display: 'WR,RB', eligible: ['C', 'LW', 'BN', 'IR', 'IR+', 'IL', 'IL+'], keeper: true })];
  await run();
  const [row] = kv.json('leagueSnapshot:test-league').roster;
  assert.equal(row.pos, pos); assert.equal(row.status, 'O', 'the keeper flag does not replace it'); assert.equal(row.injury_status, 'O');
  assert.deepEqual(row.ir_eligible_positions, ['IR', 'IR+', 'IL', 'IL+']);
}

// The saved result can be read back through the existing data-sources route.
{
  const { world, run, env } = setup();
  world.roster = [bench(1)]; await run();
  const res = await worker.fetch(new Request('https://draft.test/api/data-sources?league=test-league'), env, {});
  assert.equal((await res.json()).irCheck.result, 'clear');
}
assert.ok(!errors.some((e) => ['football_copy_failed'].includes(e.event)), JSON.stringify(errors));
process.stdout.write('ir-alerts tests passed\n');
