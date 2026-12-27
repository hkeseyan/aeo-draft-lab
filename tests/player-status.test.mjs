import assert from 'node:assert/strict';
import { analyzeFaab } from '../worker.js';
import { playerAvailability } from '../player-status.js';
import { analyzeScheduleWaivers } from '../waiver-planner.js';
import { setup, player } from './fixtures/yahoo-refresh.mjs';

console.log = () => {}; console.error = () => {};

for (const s of ['O', 'OUT', 'out', 'INJ', 'OFS', 'IR', 'IR-R', 'IR-LT', 'IR-NR', 'IR+', 'IL', 'IL+', 'PUP-R', 'PUP-P', 'NFI-R', 'SUSP', 'NA', 'LTIR']) assert.equal(playerAvailability(s), 'out', s);
for (const s of ['Q', 'D', 'DTD', 'GTD', 'Questionable', 'day-to-day']) assert.equal(playerAvailability(s), 'questionable', s);
// `true` is what the old bug saved; waiver flags are not injuries.
for (const s of ['', null, undefined, true, 'TRUE', 'W', 'FA', 'P', 'ILL']) assert.equal(playerAvailability(s), '', String(s));

// Yahoo's keeper flag, in every form it takes, leaves the injury status alone.
for (const keeper of [null, false, true]) {
  const { world, run, kv } = setup();
  world.roster = [player(1, 'Hurt Keeper', { slot: 'BN', status: 'PUP-R', keeper }), player(2, 'Healthy Keeper', { slot: 'WR', keeper })];
  world.available = [player(3, 'Hurt Pickup', { status: 'O', keeper }), player(4, 'Healthy Pickup', { keeper })];
  await run();
  const { roster, available } = kv.json('leagueSnapshot:test-league');
  assert.deepEqual(roster.map((p) => p.status), ['PUP-R', '']);
  assert.deepEqual(available.map((p) => [p.status, p.injury_status, p.availability_status]), [['O', 'O', 'W'], ['W', '', 'W']], 'the waiver flag stays separate');
}

// Football planner: an injured player neither fills a lineup spot nor draws a full bid.
{
  const profile = { id: 'x', teams: 12, starters: { WR: 1 } };
  const wr = (name, status, week_proj, ros_rank) => ({ name, pos: 'WR', team: 'TST', status, week_proj, ros_rank });
  const plan = (mine, target) => analyzeFaab({ week: 5, startingBudget: 100, remainingBudget: 100, roster: [wr('Starter', mine, 15, 10)], available: [wr('Target', target, 12, 12)] }, profile).recommendations[0];
  assert.equal(plan('', 'W').lineupUpgrade, 0);
  for (const out of ['O', 'OUT', 'IR-R', 'PUP-R']) {
    assert.ok(plan(out, 'W').lineupUpgrade > 10, `${out}: the replacement now improves the lineup`);
    assert.ok(plan(out, 'W').recommendedBid > plan('', 'W').recommendedBid, out);
    assert.equal(plan('O', out).adjustedWeekProjection, 0, `${out}: no points from an injured pickup`);
  }
  const healthy = plan('O', 'W'), questionable = plan('O', 'Q');
  assert.ok(questionable.adjustedWeekProjection < healthy.adjustedWeekProjection && questionable.adjustedWeekProjection > 0);
  assert.ok(questionable.reasons.includes('material injury/availability risk'));
}

// Hockey and basketball planner: injured means no usable games.
{
  const days = ['2030-01-07', '2030-01-08', '2030-01-09', '2030-01-10', '2030-01-11', '2030-01-12', '2030-01-13'];
  const run = (status, sport = 'nba') => analyzeScheduleWaivers({
    planningMode: 'next_week', gameSchedule: { days, teams: { TST: days.slice(0, 4) } },
    roster: [{ name: 'Mine', pos: 'C', team: 'TST', status, fppg: 1, roster_slot: 'C' }],
    available: [{ name: 'Target', pos: 'C', team: 'TST', status, fppg: 1 }]
  }, { sport, starters: { C: 1 } }, () => [], new Date('2030-01-04T20:00:00Z'));
  for (const out of ['INJ', 'OFS', 'IR-LT']) {
    assert.equal(run(out).rosterOpportunity[0].usableGames, 0, out); assert.equal(run(out).recommendations[0].lane, 'injury_watch', out);
  }
  assert.equal(run('').rosterOpportunity[0].usableGames, 4);
  // One missed game is common in basketball, so O keeps its games and says so.
  assert.equal(run('O').rosterOpportunity[0].usableGames, 4);
  assert.notEqual(run('O').recommendations[0].lane, 'injury_watch');
  assert.ok(run('O').recommendations[0].reasons.some((r) => r.includes('often one game')));
  assert.equal(run('O', 'nhl').rosterOpportunity[0].usableGames, 0);
  assert.ok(run('GTD').recommendations[0].reasons.some((r) => r.includes('day-to-day')));
}
process.stdout.write('player-status tests passed\n');
