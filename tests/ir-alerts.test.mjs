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

// One alert, silence, cleared, then a repeat alerts again.
{
  const { world, run, kv } = setup();
  world.roster = [healthyInIr(), bench(1)]; world.available = [hurt];
  let state = await run();
  assert.equal(world.emails.length, 1); assert.equal(state.result, 'stuck'); assert.equal(only(state).uncertain, '');
  const { subject, html, to, from } = world.emails[0];
  assert.deepEqual([to, from], [['admin-recipient'], 'test-sender'], 'falls back to the admin account address');
  assert.equal(subject, 'Stuck in IR: Healthy Example (Test League)');
  for (const text of ['Test League', 'Healthy Example', 'no injury status', 'block pickups', '1 bench spot is open', 'No action is needed unless you want to add someone or start this player', 'or anyone else']) assert.ok(html.includes(text), text);
  assert.match(html, /Yahoo was read \w{3}, \w{3} \d+, \d+:\d\d [AP]M P[SD]T/);
  assert.ok(world.mailTries[0].headers['User-Agent'], 'Resend refuses requests without one');
  state = await run(); await run();
  assert.equal(world.emails.length, 1, 'unchanged problem stays silent');
  world.roster = [healthyInIr({ slot: 'WR' }), bench(1)];
  state = await run();
  assert.equal(state.result, 'clear'); assert.deepEqual(state.open, {}); assert.equal(state.resolved[0].name, 'Healthy Example');
  assert.equal(world.emails.length, 1);
  world.roster = [healthyInIr(), bench(1)];
  await run();
  assert.equal(world.emails.length, 2, 'a repeat problem alerts again');
  assert.notEqual(world.mailTries[0].headers['Idempotency-Key'], world.mailTries[1].headers['Idempotency-Key']);
  // Dropped players are fixed too.
  world.roster = [bench(1)]; assert.equal((await run()).result, 'clear');
  assert.ok(!kv.data.get('irCheck:test-league').includes('admin-recipient'), 'the address is not copied into the saved check');
}

// Still qualifies: no alert. The keeper flag must not hide the injury status.
for (const keeper of [null, false, true]) {
  const { world, run } = setup();
  world.roster = [player(1, 'Injured Example', { slot: 'IR', status: 'IR', eligible: ['WR', 'IR'], keeper })];
  const state = await run();
  assert.equal(state.result, 'clear'); assert.equal(world.emails.length, 0);
}

// Slot names in each sport, both ways round.
for (const [sport, slot, eligible, status] of [['nfl', 'IR', ['IR'], 'O'], ['nhl', 'IR', ['IR'], 'IR-LT'], ['nhl', 'IR+', ['IR+'], 'DTD'], ['nhl', 'IR+', ['IR'], 'IR'], ['nba', 'IL', ['IL', 'IL+'], 'INJ'], ['nba', 'IL+', ['IL+'], 'GTD']]) {
  const { world, run } = setup({ sport });
  world.available = [player(9, 'Hurt Example', { status, eligible: ['C', ...eligible] })];
  world.roster = [player(1, 'Case Example', { slot, status, eligible: ['C', ...eligible] })];
  assert.equal((await run()).result, 'clear', `${sport} ${slot} qualifies`);
  world.roster = [player(1, 'Case Example', { slot, eligible: ['C'] })];
  await run();
  assert.equal(world.emails.length, 1, `${sport} ${slot} stuck`); assert.ok(world.emails[0].subject.startsWith(`Stuck in ${slot}:`));
}
// Upgraded from IR to day-to-day: IR+ still fits, plain IR does not.
{
  const { world, run } = setup({ sport: 'nhl' });
  world.slots = { C: 1, BN: 0, IR: 1, 'IR+': 1 };
  world.roster = [player(1, 'Better Example', { slot: 'IR', status: 'DTD', eligible: ['C', 'IR+'] })];
  const p = only(await run());
  assert.equal(p.uncertain, ''); assert.ok(p.fixes[0].includes('open IR+ slot'));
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
  assert.ok(world.emails[0].subject.startsWith('Possibly stuck') && world.emails[0].html.includes('Not certain'), label);
}
// Injured, and Yahoo sent no IR eligibility: recorded as unsettled, not as clear, no email.
{
  const { world, run } = setup();
  world.roster = [player(1, 'Injured Example', { slot: 'IR', status: 'IR', eligible: null })];
  const state = await run();
  assert.equal(state.result, 'unverified'); assert.equal(state.unverified.length, 1); assert.equal(world.emails.length, 0);
}

// Failed, empty and saved-fallback reads say not checked and keep the problem.
{
  const { world, run } = setup();
  world.yahooFails = true;
  let state = await run();
  assert.equal(state.result, 'not_checked'); assert.match(state.reason, /503/, 'says what Yahoo answered'); assert.equal(state.lastGoodReadAt, null);
  world.yahooFails = false; world.roster = [healthyInIr()]; world.available = [hurt];
  await run(); assert.equal(world.emails.length, 1);
  for (const broken of [{ yahooFails: true }, { roster: [] }]) {
    const saved = { yahooFails: world.yahooFails, roster: world.roster };
    Object.assign(world, broken); state = await run();
    assert.equal(state.result, 'not_checked'); assert.ok(state.reason); assert.equal(only(state).name, 'Healthy Example'); assert.ok(state.lastGoodReadAt);
    Object.assign(world, saved);
  }
  await run(); assert.equal(world.emails.length, 1, 'an outage does not cause a second alert');
}
{
  const readAt = 1e12;
  const snapshot = { roster: [{ player_key: 'p.1', name: 'A', roster_slot: 'BN' }], available: [], coverage: { roster: 'yahoo' }, freshness: { roster: { current: true, source: 'yahoo' } }, sourceStatus: { yahoo: { ok: true, syncedAt: readAt } } };
  assert.equal(notCheckedReason(snapshot, readAt), '');
  assert.equal(nextIrState(null, { id: 'x' }, snapshot, readAt + 2 * 36e5).result, 'not_checked', 'stale read');
  assert.ok(notCheckedReason({ ...snapshot, freshness: { roster: { current: true, source: 'fantasypros' } }, coverage: { roster: 'fantasypros' } }, readAt));
  assert.ok(notCheckedReason({ ...snapshot, roster: [{ name: 'A', roster_slot: '' }] }, readAt));
}

// A failed send is retried under a new key; so is one from before email was set up.
{
  const { world, run } = setup();
  world.roster = [healthyInIr()]; world.available = [hurt]; world.mailStatus = 403;
  let state = await run();
  assert.equal(only(state).emailedAt, null); assert.ok(only(state).emailError.includes('[address]') && !only(state).emailError.includes('@'));
  world.mailStatus = 200; state = await run();
  assert.equal(world.emails.length, 1); assert.ok(only(state).emailedAt); assert.equal(only(state).emailError, '');
  assert.notEqual(world.mailTries[0].headers['Idempotency-Key'], world.mailTries[1].headers['Idempotency-Key']);
  await run(); assert.equal(world.emails.length, 1);
}
{
  const { world, run, env } = setup({ env: { RESEND_API_KEY: '', ALERT_EMAIL_TO: 'chosen-recipient' } });
  world.roster = [healthyInIr()]; world.available = [hurt];
  const state = await run();
  assert.equal(state.result, 'stuck'); assert.match(only(state).emailError, /not configured/); assert.equal(world.mailTries.length, 0);
  env.RESEND_API_KEY = 'test-key'; await run();
  assert.deepEqual(world.emails[0].to, ['chosen-recipient'], 'ALERT_EMAIL_TO wins');
}
// Sent, but saving that fact failed: the next run reuses the key so Resend drops it.
{
  const { world, run, kv } = setup();
  world.roster = [healthyInIr()]; world.available = [hurt];
  const put = kv.put; kv.put = async function (key, value) { if (key.startsWith('irCheck:')) throw new Error('KV write limit'); return put.call(this, key, value); };
  await run(); kv.put = put; await run();
  assert.equal(world.mailTries[0].headers['Idempotency-Key'], world.mailTries[1].headers['Idempotency-Key']);
}

// Fixes fit the roster.
for (const [label, change, expected] of [
  ['full roster', { slots: { WR: 1, BN: 1, IR: 1 }, roster: [healthyInIr(), bench(1), player(2, 'Starter', { slot: 'WR' })] }, 'Your roster is full. Drop any one player'],
  ['open lineup spot', { slots: { WR: 1, BN: 1, IR: 1 }, roster: [healthyInIr(), bench(1)] }, 'a lineup spot is open (WR)'],
  ['swap', { roster: [healthyInIr(), player(3, 'Swap Example', { slot: 'BN', status: 'O', eligible: ['WR', 'IR'] })] }, 'Swap Example can go in IR'],
  ['settings unavailable', { settingsFail: true }, 'If you have an open bench spot']
]) {
  const { world, run } = setup();
  world.roster = [healthyInIr()]; world.available = [hurt]; Object.assign(world, change);
  await run(); assert.ok(world.emails[0].html.includes(expected), label);
}
// Two stuck players get one email each, and one open spot is not promised twice.
{
  const { world, run } = setup();
  world.slots.BN = 1; world.roster = [healthyInIr(), player(2, 'Second Example', { slot: 'IR' })]; world.available = [hurt];
  await run(); assert.equal(world.emails.length, 2); assert.ok(world.emails[0].html.includes('does not cover them all'));
}

// What one add costs: a drop for the new player and each stuck one, less open spots.
{
  const second = player(2, 'Second Example', { slot: 'IR' }), starter = player(3, 'Starter', { slot: 'WR' });
  const full = { WR: 1, BN: 1, IR: 2 };
  for (const [label, change, expected] of [
    ['full, one stuck', { slots: full, roster: [healthyInIr(), bench(1), starter] }, 'have to drop 2 players. This counts 1 stuck player and no open spots.'],
    ['full, two stuck', { slots: full, roster: [healthyInIr(), second, bench(1), starter] }, 'have to drop 3 players. This counts 2 stuck players and no open spots.'],
    ['one open bench spot', { slots: { ...full, BN: 2 }, roster: [healthyInIr(), bench(1), starter] }, 'have to drop 1 player. This counts 1 stuck player and 1 open spot.'],
    ['open bench spots', { slots: { ...full, BN: 3 }, roster: [healthyInIr(), bench(1), starter] }, 'would not have to drop anyone. This counts 1 stuck player and 2 open spots.'],
    ['open lineup spot', { slots: full, roster: [healthyInIr(), bench(1)] }, 'have to drop 1 player. This counts 1 stuck player and 1 open spot, if the positions fit.'],
    ['one of two is uncertain', { slots: full, roster: [healthyInIr(), player(2, 'Second Example', { slot: 'IR', status: 'IR' }), bench(1), starter] }, 'have to drop up to 3 players.'],
    ['swap available', { slots: full, roster: [healthyInIr(), bench(1), player(3, 'Swap Example', { slot: 'WR', status: 'O', eligible: ['WR', 'IR'] })] }, 'would lower it'],
    ['settings unavailable', { settingsFail: true }, 'to add one is unknown']
  ]) {
    const { world, run } = setup();
    world.roster = [healthyInIr()]; world.available = [hurt]; Object.assign(world, change);
    await run();
    for (const { html } of world.emails) assert.ok(html.includes(expected), `${label}: ${html}`);
    assert.ok(world.emails.length && !world.emails[0].html.includes('Or drop'), label);
  }
}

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
