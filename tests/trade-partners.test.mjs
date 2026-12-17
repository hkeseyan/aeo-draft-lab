import assert from 'node:assert/strict';
await import('../public/roto-forecast.js');
await import('../public/trade-partners.js');
const R=globalThis.RotoForecast,T=globalThis.TradePartners;

// Three teams, two categories. Me: strong REB, weak 3PM. Sunny: the mirror
// image -- weak REB, strong 3PM -- "loaded with bigs but last in threes"
// from the real Game of Zones review. Other: weak at both, so it has
// nothing I need and nothing to offer for what I have either.
const cats=[{key:'REB'},{key:'3PM'}];
const team=(id,mine,values)=>({id,name:id,mine,values});
const standings=R.standings([
  team('Me',true,{REB:100,'3PM':10}),
  team('Sunny',false,{REB:40,'3PM':90}),
  team('Other',false,{REB:50,'3PM':20}),
],cats);
const byId=Object.fromEntries(standings.map(t=>[t.id,t]));
const n=standings.length,avg=(n+1)/2; // categoryPoints runs 1 (worst) to n (best)
const edge=(t,k)=>t.categoryPoints[k]-avg;

const result=T.tradePartners(standings,cats,'Me');
assert.equal(result.teamName,'Me');
assert.deepEqual(result.partners.map(p=>p.teamName),['Sunny','Other'],'ranked by complementary fit, best first');

const sunny=result.partners.find(p=>p.teamName==='Sunny');
// Sunny needs REB (I'm strong, they're weak) and offers 3PM (they're strong,
// I'm weak) -- the two-sided fit the module exists to find.
assert.deepEqual(sunny.iGive.map(g=>g.key),['REB'],'what I have that Sunny lacks');
assert.deepEqual(sunny.iNeed.map(g=>g.key),['3PM'],'what Sunny has that I lack');
const expectedGive=Math.round(Math.max(0,edge(byId.Me,'REB'))*Math.max(0,-edge(byId.Sunny,'REB'))*100)/100;
const expectedNeed=Math.round(Math.max(0,-edge(byId.Me,'3PM'))*Math.max(0,edge(byId.Sunny,'3PM'))*100)/100;
assert.equal(sunny.iGive[0].magnitude,expectedGive);
assert.equal(sunny.iNeed[0].magnitude,expectedNeed);
assert.equal(sunny.score,Math.round((expectedGive+expectedNeed)*100)/100);

const other=result.partners.find(p=>p.teamName==='Other');
assert.ok(other.score<sunny.score,'a team weak everywhere I need help is a worse partner than one with a real complementary edge');

// Symmetry: from Sunny's side, I am exactly their mirror-image partner too.
const fromSunny=T.tradePartners(standings,cats,'Sunny');
const meFromSunny=fromSunny.partners.find(p=>p.teamName==='Me');
assert.deepEqual(meFromSunny.iGive.map(g=>g.key),['3PM']);
assert.deepEqual(meFromSunny.iNeed.map(g=>g.key),['REB']);

// topN limits the list; an unknown team id is an honest null.
assert.equal(T.tradePartners(standings,cats,'Me',{topN:1}).partners.length,1);
assert.equal(T.tradePartners(standings,cats,'nope'),null);

// A team with no categories where the other side is BOTH weak and the
// candidate is strong contributes nothing on that side -- no fabricated
// small-but-nonzero entries for a flat, non-complementary matchup.
const flat=R.standings([team('A',true,{X:10}),team('B',false,{X:10}),team('C',false,{X:10})],[{key:'X'}]);
const flatResult=T.tradePartners(flat,[{key:'X'}],'A');
assert.ok(flatResult.partners.every(p=>p.iGive.length===0&&p.iNeed.length===0&&p.score===0),'a three-way tie has no complementary edge to exploit');

console.log('Trade partners: two-sided complementary fit, ranking, symmetry, topN, and no-fabricated-edge-on-a-tie passed.');
