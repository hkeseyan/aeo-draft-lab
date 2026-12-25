import assert from 'node:assert/strict';
await import('../public/category-fit.js');
const F=globalThis.CategoryFit;

// The Wendell-vs-Fred case from the original ask: a player with a clearly
// higher overall value (priority) but weak in the two categories actually
// contested can end up BEHIND a lower-overall-value player who's strong in
// exactly those categories, because AST (Fred's strength) isn't contested
// here and so contributes nothing either way.
const cats=[
  {key:'REB',stat:'reb'},
  {key:'AST',stat:'ast'}, // not contested below -- must not move the outcome
  {key:'FG%',ratio:{numerator:'fgm',denominator:'fga'}},
];
const fred={id:'fred',group:'player',priority:20,perGameStats:{reb:4,ast:7,fgm:4,fga:9}};   // 44.4%
const wendell={id:'wendell',group:'player',priority:8,perGameStats:{reb:9,ast:1,fgm:5,fga:9}}; // 55.6%
const filler={id:'filler',group:'player',priority:12,perGameStats:{reb:6,ast:4,fgm:4,fga:9}}; // 44.4%
const team={players:[fred,wendell,filler]};
const contested=[{key:'REB',weight:1},{key:'FG%',weight:1}]; // AST deliberately excluded

const scores=F.fitScores(team,cats,contested);
const byId=Object.fromEntries(scores.map(s=>[s.playerId,s]));

assert.ok(byId.wendell.categoryFitZ>byId.fred.categoryFitZ,'wendell leads on the two contested categories despite trailing overall');
assert.ok(byId.fred.overallValueZ>byId.wendell.overallValueZ,'fred still leads on raw overall value alone');
assert.ok(byId.wendell.compositeZ>byId.fred.compositeZ,'category fit outweighs the overall-value gap here, flipping the ranking');
assert.equal(byId.fred.tier,'red');
assert.equal(byId.wendell.tier,'green');

// AST was excluded from `contested` on purpose -- confirm it truly had no
// effect by checking the same two categories alone reproduce the identical
// categoryFitZ (not just a plausible final ranking).
const noAst=F.fitScores(team,[cats[0],cats[2]],contested);
assert.deepEqual(F.fitScores(team,cats,contested).map(s=>s.categoryFitZ),noAst.map(s=>s.categoryFitZ),'an uncontested category must not change categoryFitZ at all');

// Ratio categories: volume-weighted deviation from the roster's own current
// rate, not the raw percentage alone. Team FG% here = (5+1+3)/(10+2+8) = .45.
const ratioCats=[{key:'FG%',ratio:{numerator:'fgm',denominator:'fga'}}];
const highVolSamePct={id:'a',group:'player',priority:10,perGameStats:{fgm:5,fga:10}};  // 50%, 10 att
const lowVolSamePct={id:'b',group:'player',priority:10,perGameStats:{fgm:1,fga:2}};    // 50%, 2 att
const highVolBadPct={id:'c',group:'player',priority:10,perGameStats:{fgm:3,fga:8}};    // 37.5%, 8 att
const ratioScores=F.fitScores({players:[highVolSamePct,lowVolSamePct,highVolBadPct]},ratioCats,[{key:'FG%',weight:1}]);
const rById=Object.fromEntries(ratioScores.map(s=>[s.playerId,s]));
assert.ok(rById.a.categoryFitZ>rById.b.categoryFitZ,'same percentage, more volume is worth more');
assert.ok(rById.b.categoryFitZ>rById.c.categoryFitZ,'a below-team-average shooter on real volume hurts the ratio, not just "contributes less"');
assert.ok(rById.c.categoryFitZ<0,'a real volume below-team-average shooter actively hurts, a genuinely negative fit');

// No attempts at all is an honest zero (no volume to help or hurt the
// ratio), not a crash from dividing by zero.
const noAttempts={id:'d',group:'player',priority:10,perGameStats:{fgm:0,fga:0}};
const zeroVolScore=F.fitScores({players:[highVolSamePct,noAttempts]},ratioCats,[{key:'FG%',weight:1}]).find(s=>s.playerId==='d');
assert.equal(zeroVolScore.categoryFitZ,0);

// Lower-better categories (TO, GAA) flip direction: fewer turnovers must
// score as the stronger fit, not the weaker one.
const toCats=[{key:'TO',stat:'to',lowerBetter:true}];
const fewTo={id:'low',group:'player',priority:10,perGameStats:{to:1}};
const manyTo={id:'high',group:'player',priority:10,perGameStats:{to:4}};
const toScores=F.fitScores({players:[fewTo,manyTo]},toCats,[{key:'TO',weight:1}]);
assert.ok(toScores.find(s=>s.playerId==='low').categoryFitZ>toScores.find(s=>s.playerId==='high').categoryFitZ,'fewer turnovers is the stronger fit for a lower-better category');

// Position groups (hockey skaters vs. goalies) are scored independently --
// a goalie-only category must never pull in or compare against skaters, and
// vice versa, even when both share a roster.
const skater={id:'skater',group:'skater',priority:15,perGameStats:{g:1}};
const goalieHi={id:'goalieHi',group:'goalie',priority:5,perGameStats:{sv:30,ga:2}};
const goalieLo={id:'goalieLo',group:'goalie',priority:5,perGameStats:{sv:20,ga:3}};
const mixedCats=[{key:'G',stat:'g',group:'skater'},{key:'SV%',ratio:{numerator:'sv',denominator:'_shotsAgainst'},group:'goalie'}];
const mixedTeam={players:[skater,goalieHi,goalieLo].map(p=>p.group==='goalie'?{...p,perGameStats:{...p.perGameStats,_shotsAgainst:p.perGameStats.sv+p.perGameStats.ga}}:p)};
const mixedScores=F.fitScores(mixedTeam,mixedCats,[{key:'G',weight:1},{key:'SV%',weight:1}]);
const mById=Object.fromEntries(mixedScores.map(s=>[s.playerId,s]));
assert.equal(mById.skater.categoryFitZ,0,'the lone skater has no teammate to compare G against, so it cannot be scored -- not a crash or a borrowed goalie comparison');
assert.ok(mById.goalieHi.categoryFitZ>mById.goalieLo.categoryFitZ,'the better SV% goalie scores higher, uncontaminated by the skater');

// A category not present in the contested list at all must leave every
// player's categoryFitZ untouched (already exercised above via AST), and an
// empty contested list collapses purely to overall value ordering.
const overallOnly=F.fitScores(team,cats,[]);
assert.ok(overallOnly.every(s=>s.categoryFitZ===0));
const ooById=Object.fromEntries(overallOnly.map(s=>[s.playerId,s]));
assert.ok(ooById.fred.compositeZ>ooById.wendell.compositeZ,'with nothing contested, overall value alone decides the ranking');

console.log('Category fit: Wendell/Fred contested-vs-uncontested ranking, volume-weighted ratio categories, lower-better direction, and group isolation passed.');
