import assert from 'node:assert/strict';
await import('../public/auction-review.js');
await import('../public/keeper-analysis.js');
const K=globalThis.KeeperAnalysis;

// Price formula alone, against the real 2025->2026 Game of Zones keeper
// rule (docs/GAME_OF_ZONES_2026.md): prior drafted value + $1; undrafted
// uses a $1 prior, so a first-time undrafted keeper costs $2.
assert.equal(K.keeperPrice(64),65,'Jokic: $64 prior -> $65');
assert.equal(K.keeperPrice(null),2,'undrafted: $1 prior -> $2');
assert.equal(K.keeperPrice(undefined),2);
assert.equal(K.keeperPrice(3),4,'Haliburton: $3 prior -> $4');
// AEOK's undrafted-QB exception ($5 prior -> $6) is a caller-supplied
// opts.undraftedPrior, never hardcoded by position in this module.
assert.equal(K.keeperPrice(null,{undraftedPrior:5}),6);
// A round-cost league's formula isn't built -- an honest null, not a
// silently-wrong dollar number.
assert.equal(K.keeperPrice(50,{costType:'round'}),null);

// Validated against all 8 of Ball Don't Lie's real declared 2026 keepers
// (docs/GAME_OF_ZONES_2026.md final declarations + the 2025 roster TSV's
// "drafted" column): every single one matches the posted $ exactly.
const realRoster=[
  {player:'Nikola Jokic',priorValue:64}, // declared 65
  {player:'Tyrese Haliburton',priorValue:3}, // declared 4
  {player:'Trey Murphy III',priorValue:14}, // declared 15
  {player:'Donovan Clingan',priorValue:5}, // declared 6
  {player:'Dejounte Murray',priorValue:4}, // declared 5
  {player:'Ryan Rollins',priorValue:null}, // declared 2 (undrafted)
  {player:'Kon Knueppel',priorValue:null}, // declared 2 (undrafted)
  {player:'Jaden McDaniels',priorValue:null}, // declared 2 (undrafted)
];
const expectedPrices={Jokic:65,Haliburton:4,Murphy:15,Clingan:6,Murray:5,Rollins:2,Knueppel:2,McDaniels:2};
for(const r of realRoster){
  const last=r.player.split(' ').pop();
  const key=Object.keys(expectedPrices).find(k=>r.player.includes(k));
  assert.equal(K.keeperPrice(r.priorValue),expectedPrices[key],`${r.player} should price at ${expectedPrices[key]}`);
}

// analyzeKeepers reuses AuctionReview's exact surplus math -- cross-checked
// independently here, not just trusted from calling the module once.
const values={'Nikola Jokic':80,'Tyrese Haliburton':2,'Trey Murphy III':15,'Donovan Clingan':40};
const roster=[
  {player:'Nikola Jokic',priorValue:64},      // price 65, value 80 -> surplus +15 -> keep
  {player:'Tyrese Haliburton',priorValue:3},  // price 4, value 2 -> surplus -2 -> borderline (band=2)
  {player:'Trey Murphy III',priorValue:14},   // price 15, value 15 -> surplus 0 -> borderline
  {player:'Donovan Clingan',priorValue:5},    // price 6, value 40 -> surplus +34 -> keep
  {player:'Ryan Rollins',priorValue:null},    // price 2, no value -> unknown
];
const result=K.analyzeKeepers(roster,values,{team:'Ball Don\'t Lie'});
assert.deepEqual(result.rows.find(r=>r.player==='Nikola Jokic'),{team:'Ball Don\'t Lie',player:'Nikola Jokic',cost:65,value:80,surplus:15,verdict:'keep'});
assert.deepEqual(result.keep.map(r=>r.player),['Nikola Jokic','Donovan Clingan']);
assert.deepEqual(result.borderline.map(r=>r.player).sort(),['Trey Murphy III','Tyrese Haliburton']);
assert.deepEqual(result.unknown.map(r=>r.player),['Ryan Rollins']);
assert.equal(result.release.length,0);
assert.equal(result.totals.spent,65+4+15+6+2);

// A custom borderline band changes the classification boundary, not the
// underlying surplus math.
const tight=K.analyzeKeepers(roster,values,{borderlineBand:0});
assert.deepEqual(tight.release.map(r=>r.player),['Tyrese Haliburton'],'surplus -2 is a clear release once the band is 0');
assert.deepEqual(tight.borderline.map(r=>r.player),['Trey Murphy III'],'surplus exactly 0 (Murphy) is still borderline at the boundary itself, even with a zero band');

// A roster that mixes in a round-cost league is an honest null for the
// whole analysis, not a silently wrong result for the players it could price.
assert.equal(K.analyzeKeepers(roster,values,{costType:'round'}),null);

console.log('Keeper analysis: price formula validated against all 8 real Game of Zones 2026 keepers, caller-supplied undrafted-prior exception, round-cost non-support, surplus-reuse cross-check, and borderline-band sensitivity passed.');
