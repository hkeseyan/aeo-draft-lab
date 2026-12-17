import assert from 'node:assert/strict';
await import('../public/roto-forecast.js');
await import('../public/category-gaps.js');
const R=globalThis.RotoForecast,G=globalThis.CategoryGaps;

// Four teams, three categories (two higher-better, one lower-better), with a
// tie in REB between A and B so "ahead"/"behind" has to skip past it rather
// than treat the tied team as either -- the same convention the Distance
// from Competition chart already uses.
const cats=[{key:'PTS'},{key:'REB'},{key:'TO',lowerBetter:true}];
const team=(id,mine,values)=>({id,name:id,mine,values});
const teams=[
  team('A',true,{PTS:100,REB:50,TO:20}),
  team('B',false,{PTS:110,REB:50,TO:15}),
  team('C',false,{PTS:90,REB:60,TO:25}),
  team('D',false,{PTS:80,REB:40,TO:10}),
];
const standings=R.standings(teams,cats);
const result=G.categoryGaps(standings,cats,'A');
const byKey=Object.fromEntries(result.gaps.map(g=>[g.key,g]));

// PTS (higher better): B(110) > A(100) > C(90) > D(80).
assert.equal(byKey.PTS.gapToAhead,10,'10 points behind B');
assert.equal(byKey.PTS.aheadTeam.id,'B');
assert.equal(byKey.PTS.cushionToBehind,10,'10 points ahead of C');
assert.equal(byKey.PTS.behindTeam.id,'C');

// REB (higher better, tied with B at 50): C(60) is ahead; the tie with B is
// skipped entirely rather than counted as "behind" -- D(40) is the real next
// team down.
assert.equal(byKey.REB.gapToAhead,10);
assert.equal(byKey.REB.aheadTeam.id,'C');
assert.equal(byKey.REB.cushionToBehind,10);
assert.equal(byKey.REB.behindTeam.id,'D');

// TO (lower better): D(10) < B(15) < A(20) < C(25) -- B is "ahead" (better),
// C is "behind" (worse), even though B's raw number is smaller.
assert.equal(byKey.TO.gapToAhead,5);
assert.equal(byKey.TO.aheadTeam.id,'B');
assert.equal(byKey.TO.cushionToBehind,5);
assert.equal(byKey.TO.behindTeam.id,'C');

// The point swing for passing/losing to a team is the real tie-aware
// standings-point math from RotoForecast.standings() itself, not a
// hand-rolled "+1" -- cross-checked independently here rather than trusting
// the module's own arithmetic twice.
const byId=Object.fromEntries(standings.map(t=>[t.id,t]));
for(const g of result.gaps){
  if(g.aheadTeam)assert.equal(g.pointsIfPassAhead,Math.round((byId[g.aheadTeam.id].categoryPoints[g.key]-byId.A.categoryPoints[g.key])*100)/100);
  if(g.behindTeam)assert.equal(g.pointsAtRiskFromBehind,Math.round((byId.A.categoryPoints[g.key]-byId[g.behindTeam.id].categoryPoints[g.key])*100)/100);
}

// First place in a category has no "ahead"; last place has no "behind".
const dResult=G.categoryGaps(standings,cats,'D'); // best TO, worst REB/PTS
const dByKey=Object.fromEntries(dResult.gaps.map(g=>[g.key,g]));
assert.equal(dByKey.TO.aheadTeam,null,'D already leads TO -- nothing to pass');
assert.ok(dByKey.TO.behindTeam,'but D still has a cushion over whoever is behind in TO');
assert.equal(dByKey.PTS.behindTeam,null,'D is last in PTS -- nothing left to lose to');

// closestOpportunities / mostAtRisk sort by the smallest real gap/cushion,
// excluding categories with no ahead/behind team at all.
const closest=G.closestOpportunities(result,2);
assert.deepEqual(closest.map(g=>g.key),['TO','PTS'].sort((a,b)=>byKey[a].gapToAhead-byKey[b].gapToAhead));
assert.ok(G.closestOpportunities(dResult,5).every(g=>g.key!=='TO'),'a category you already lead is never a closest opportunity');
const atRisk=G.mostAtRisk(result,2);
assert.ok(atRisk.every(g=>g.cushionToBehind!=null));

// Fewer than two valid teams in a category (or no value for the team asked
// about) is an honest "no comparison possible", not a crash or a fabricated
// zero.
const sparse=[team('X',true,{PTS:50,ONLY:5}),team('Y',false,{PTS:40})];
const sparseStandings=R.standings(sparse,[{key:'PTS'},{key:'ONLY'}]);
const sparseResult=G.categoryGaps(sparseStandings,[{key:'PTS'},{key:'ONLY'}],'X');
const onlyGap=sparseResult.gaps.find(g=>g.key==='ONLY');
assert.equal(onlyGap.gapToAhead,null);assert.equal(onlyGap.cushionToBehind,null);assert.equal(onlyGap.myValue,5);

// An unknown team id is an honest null, not a crash or a silent first-team fallback.
assert.equal(G.categoryGaps(standings,cats,'nope'),null);

console.log('Category gaps: ahead/behind/tie handling, lower-better direction, real tie-aware point math, first/last-place edges, and sparse-data safety passed.');
