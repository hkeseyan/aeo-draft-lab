import assert from 'node:assert/strict';
import fs from 'node:fs';
await import('../public/auction-review.js');
const A=globalThis.AuctionReview;

// Basic surplus math: value - cost, summed correctly per team.
let purchases=[
  {team:'Red',player:'Ace',cost:30},
  {team:'Red',player:'Bo',cost:5},
  {team:'Blue',player:'Cy',cost:20},
  {team:'Blue',player:'Dee',cost:10},
];
let values={Ace:44,Bo:4,Cy:14,Dee:3};
let r=A.reviewAuction(purchases,values);
assert.equal(r.rows.find(x=>x.player==='Ace').surplus,14);
assert.equal(r.rows.find(x=>x.player==='Dee').surplus,-7);
const red=r.teams.find(t=>t.team==='Red'), blue=r.teams.find(t=>t.team==='Blue');
assert.equal(red.spent,35);assert.equal(red.value,48);assert.equal(red.surplus,13);assert.equal(red.players,2);
assert.equal(blue.spent,30);assert.equal(blue.value,17);assert.equal(blue.surplus,-13);
// Teams rank by surplus, best first.
assert.deepEqual(r.teams.map(t=>t.team),['Red','Blue']);
// Bargains/overpays sort by surplus, opposite directions.
assert.deepEqual(r.bargains.map(x=>x.player),['Ace','Bo','Cy','Dee']);
assert.deepEqual(r.overpays.map(x=>x.player),['Dee','Cy','Bo','Ace']);
assert.equal(r.totals.players,4);assert.equal(r.totals.spent,65);assert.equal(r.totals.value,65);assert.equal(r.totals.unvalued,0);

// A Map works the same as a plain object, and topN limits the lists.
r=A.reviewAuction(purchases,new Map(Object.entries(values)),{topN:1});
assert.equal(r.bargains.length,1);assert.equal(r.bargains[0].player,'Ace');
assert.equal(r.overpays.length,1);assert.equal(r.overpays[0].player,'Dee');

// A player with no supplied value is excluded from value/surplus totals and
// from bargains/overpays, but still counted and still costs money.
r=A.reviewAuction([...purchases,{team:'Red',player:'Unscouted',cost:7}],values);
assert.equal(r.teams.find(t=>t.team==='Red').players,3);
assert.equal(r.teams.find(t=>t.team==='Red').spent,42);
assert.equal(r.teams.find(t=>t.team==='Red').unvalued,1);
assert.equal(r.teams.find(t=>t.team==='Red').value,48,'unvalued player contributes no value, not zero surplus');
assert.ok(!r.bargains.some(x=>x.player==='Unscouted'));
assert.ok(!r.overpays.some(x=>x.player==='Unscouted'));
assert.equal(r.totals.unvalued,1);

// Ties break alphabetically for a deterministic order.
r=A.reviewAuction([{team:'T',player:'Zed',cost:10},{team:'T',player:'Ann',cost:10}],{Zed:15,Ann:15});
assert.deepEqual(r.bargains.map(x=>x.player),['Ann','Zed']);

// Integration: the real Game of Zones 2026 auction results reproduce the
// known per-team purchase totals from the completed auction (not keepers --
// FEEDBACK.md 2026-11-01's "spent $X" figures are new-money purchases only).
const tsv=fs.readFileSync('docs/game-of-zones-2026-auction-results.tsv','utf8').trim().split('\n');
const header=tsv[0].split('\t');
const realPurchases=tsv.slice(1).map(line=>{
  const cols=line.split('\t'),row=Object.fromEntries(header.map((h,i)=>[h,cols[i]]));
  return {team:row.team,player:row.player,cost:Number(row.cost),keeper:row.keeper};
}).filter(row=>!row.keeper);
assert.equal(realPurchases.length,47);
const real=A.reviewAuction(realPurchases,{});
assert.equal(real.totals.players,47);
assert.equal(real.totals.spent,399);
assert.equal(real.totals.unvalued,47,'no personal-value snapshot is bundled with the TSV; this only checks spend arithmetic');
const bySpend=Object.fromEntries(real.teams.map(t=>[t.team,t.spent]));
assert.deepEqual(bySpend,{
  "Ball Don't Lie":99,
  "It's Always Sunny in Philly":58,
  "Jenna Jameson":108,
  "Aspire LLC":46,
  "MambaMentality":57,
  "Xcho's Team":31,
},'matches FEEDBACK.md 2026-11-01\'s reported spend per team');

console.log('Auction review: surplus math, team totals, bargains/overpays ordering, unvalued players, ties, and real Game of Zones 2026 purchase totals passed.');
