import assert from 'node:assert/strict';
import {
  COMPETITIVE_WINDOWS,
  computeDecisionScore,
  computeLeagueExternalValue,
  computePlayerAssessment,
  computeTeamUtility,
  createNewsEvent,
} from '../valuation-engine.js';
import { effectiveUsableDates, validateClaimQueue } from '../claim-queue.js';

const NOW = Date.parse('2026-12-28T22:00:00Z');

// 1. Hard validation gate blocks unverified usage/stat claims and speculative items from moving V/E/P.
const badUsage = createNewsEvent({
  player: 'Ray Davis',
  evidenceTier: 'credible_report',
  freshness: 'new_today',
  confidence: 'high',
  claimsUsage: true,
  verifiedUsageSource: '',
  summary: 'Unverified TD claim from recap',
  deltas: { volume: 10, market: 4 },
}, NOW);
assert.equal(badUsage.watchOnly, true);
assert.equal(badUsage.deltas.volume, 0, 'unverified usage claim must not shift Volume');
assert.equal(badUsage.deltas.market, 4, 'market note remains separate');

const specEvt = createNewsEvent({
  player: 'Kyle Monangai',
  evidenceTier: 'speculative',
  freshness: 'new_today',
  confidence: 'low',
  summary: 'Camp rumor',
  deltas: { volume: -5, market: -3 },
}, NOW);
assert.equal(specEvt.watchOnly, true);
assert.equal(specEvt.deltas.volume, 0);

// 2. Monangai worked example: one fact, different valid outputs across redraft vs rebuilding vs competing dynasty.
const monangaiRedraftEvt = createNewsEvent({
  player: 'Kyle Monangai',
  evidenceTier: 'confirmed',
  freshness: 'new_today',
  confidence: 'high',
  source: 'official_injury_report',
  affectedFormats: ['redraft'],
  deltas: { volume: -6, efficiency: 0, profile: -4, market: -8 },
}, NOW);
const monangaiDynastyEvt = createNewsEvent({
  player: 'Kyle Monangai',
  evidenceTier: 'confirmed',
  freshness: 'new_today',
  confidence: 'high',
  source: 'official_injury_report',
  affectedFormats: ['dynasty'],
  deltas: { volume: 0, efficiency: 0, profile: 0, market: -10 },
}, NOW);

const base = { volume: 50, efficiency: 60, profile: 55 };
const redraftAssess = computePlayerAssessment({ player: 'Kyle Monangai', base, events: [monangaiRedraftEvt, monangaiDynastyEvt], format: 'redraft', now: NOW });
const dynastyAssess = computePlayerAssessment({ player: 'Kyle Monangai', base, events: [monangaiRedraftEvt, monangaiDynastyEvt], format: 'dynasty', now: NOW });
assert.ok(redraftAssess.score < dynastyAssess.score, 'near-term injury hits redraft more than dynasty talent');

const dynastyExt = computeLeagueExternalValue({ assessment: dynastyAssess, leagueId: 'peak-d23', marketBaseline: dynastyAssess.score });
assert.equal(dynastyExt.fairValue, dynastyAssess.score, 'Market drop never overwrites Fair value');
assert.equal(dynastyExt.gap, 10, 'Fair - Market exposes +10 buy discount');
assert.equal(dynastyExt.signal, 'buy_undervalued');

assert.deepEqual(COMPETITIVE_WINDOWS, ['rebuilding', 'retooling', 'neutral', 'competing', 'all_in']);
const rebuildUtil = computeTeamUtility({ externalValue: dynastyExt, competitiveWindow: 'rebuilding', playerTags: { youngUpside: true, nearTermInjured: true } });
const contendUtil = computeTeamUtility({ externalValue: dynastyExt, competitiveWindow: 'competing', playerTags: { youngUpside: true, nearTermInjured: true } });
assert.ok(rebuildUtil.teamUtility > contendUtil.teamUtility, 'rebuilding team values discounted injured youth higher than contender');

const decision = computeDecisionScore({ utility: rebuildUtil, action: 'trade_for', acquisitionCost: 45, dropPlayerUtility: 10 });
assert.equal(decision.recommendation, 'pursue');

// 3. Superseded and expired events are ignored cleanly.
const superseded = createNewsEvent({ eventId: 'e1', player: 'P', evidenceTier: 'confirmed', confidence: 'high', deltas: { volume: 20 } }, NOW);
const correction = createNewsEvent({ eventId: 'e2', player: 'P', evidenceTier: 'confirmed', confidence: 'high', supersedesEventId: 'e1', deltas: { volume: 0 } }, NOW);
const expired = createNewsEvent({ eventId: 'e3', player: 'P', evidenceTier: 'confirmed', confidence: 'high', expiresAt: NOW - 1000, deltas: { volume: 30 } }, NOW);
const corrAssess = computePlayerAssessment({ player: 'P', base: { volume: 50, efficiency: 50, profile: 50 }, events: [superseded, correction, expired], now: NOW });
assert.equal(corrAssess.score, 50);
assert.equal(corrAssess.ignoredEvents.length, 2);

// 4. REQ-18 shared-drop fallback claim validator: 3 alternatives dropping Lindholm = ONE pickup.
const q = validateClaimQueue([
  { priority: 1, addPlayer: 'Timo Meier', dropPlayer: 'Elias Lindholm', bid: 0 },
  { priority: 2, addPlayer: 'Gavin McKenna', dropPlayer: 'Elias Lindholm', bid: 0 },
  { priority: 3, addPlayer: 'Sam Bennett', dropPlayer: 'Elias Lindholm', bid: 0 },
], { remainingPickups: 1, protectedPlayers: ['Mark Stone'] });
assert.equal(q.ok, true);
assert.equal(q.uniqueReplacements, 1);
assert.equal(q.maxAcquisitions, 1);
assert.equal(q.sharedDropGroups[0].alternatives.length, 3);

// Exceeding cap & dropping protected player caught cleanly.
const badQ = validateClaimQueue([
  { priority: 1, addPlayer: 'Player A', dropPlayer: 'Mark Stone' },
  { priority: 2, addPlayer: 'Player B', dropPlayer: 'Drop B' },
], { remainingPickups: 1, protectedPlayers: ['Mark Stone'] });
assert.equal(badQ.ok, false);
assert.ok(badQ.errors.some((e) => e.code === 'exceeds_pickup_cap'));
assert.ok(badQ.warnings.some((w) => w.code === 'protected_drop'));

// 5. REQ-30 waiver-lockout effective date filter (Kadri clearing Wed Nov 11 misses Tue Nov 10).
const usable = effectiveUsableDates(['2026-11-10', '2026-11-12', '2026-11-14'], '2026-11-11', '2026-11-15');
assert.deepEqual(usable, ['2026-11-12', '2026-11-14']);

// 6. validateClaimQueue edge cases.
const noAdd = validateClaimQueue([{ priority: 1, dropPlayer: 'Drop A' }]);
assert.equal(noAdd.ok, false);
assert.ok(noAdd.errors.some((e) => e.code === 'missing_add'));

const dupAdd = validateClaimQueue([
  { priority: 1, addPlayer: 'Player A', dropPlayer: 'Drop A' },
  { priority: 2, addPlayer: 'player a', dropPlayer: 'Drop B' },
]);
assert.ok(dupAdd.warnings.some((w) => w.code === 'duplicate_add'));

const noDrop = validateClaimQueue([{ priority: 1, addPlayer: 'Player A' }], { hasEmptySlot: false });
assert.equal(noDrop.ok, false);
assert.ok(noDrop.errors.some((e) => e.code === 'missing_drop'));
const emptySlot = validateClaimQueue([{ priority: 1, addPlayer: 'Player A' }], { hasEmptySlot: true });
assert.equal(emptySlot.ok, true);
assert.equal(emptySlot.emptySlotClaims, 1);

// 7. effectiveUsableDates edge cases.
assert.deepEqual(effectiveUsableDates(['2026-11-12', 'bad', '11/13/2026', null, '2026-11-14']), ['2026-11-12', '2026-11-14']);
assert.deepEqual(effectiveUsableDates(['2026-11-12'], null), ['2026-11-12']);
assert.deepEqual(effectiveUsableDates('2026-11-12'), []);
assert.deepEqual(effectiveUsableDates(['2026-11-12', '2026-11-14', '2026-11-16'], null, '2026-11-14'), ['2026-11-12', '2026-11-14']);

console.log('Valuation engine (4 layers + evidence/usage gates) & claim queue (REQ-18/REQ-30) passed.');
