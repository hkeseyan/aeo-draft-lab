import assert from 'node:assert/strict';
import fs from 'node:fs';
import {JSDOM} from 'jsdom';

const source=fs.readFileSync('public/index.html','utf8')
  .replace(/<script src="\/([\w-]+\.js)"><\/script>/g,(tag,file)=>`<script>${fs.readFileSync('public/'+file,'utf8')}</script>`);
const dom=new JSDOM(source,{url:'https://example.test/',runScripts:'dangerously',pretendToBeVisual:true,beforeParse(w){
  w.fetch=async()=>({ok:false,status:503,json:async()=>({}),text:async()=>''});
}});
await new Promise(r=>setTimeout(r,600));
const w=dom.window,ev=s=>w.eval(s);

// Both NFL auction leagues have a table, with sane ranges under each league's cap.
const data=ev('NextSeasonPrices');
assert.equal(data.season,2027);
assert.deepEqual(Object.keys(data.leagues).sort(),['aeok-auction','fantastic-auction']);
for(const [league,table] of Object.entries(data.leagues)){
  const cap=league==='fantastic-auction'?72:64;
  assert.ok(Object.keys(table).length>300,league);
  for(const [id,[low,high]] of Object.entries(table))assert.ok(low>=1&&high>=low&&high<=cap,`${league} ${id} ${low}-${high}`);
}

ev('applyLeagueProfile("fantastic-auction")');
await new Promise(r=>setTimeout(r,100));
// Made-up ranges, so the test does not move when the rankings are rebuilt.
ev(`NextSeasonPrices.expires='2999-01-01';NextSeasonPrices.leagues['fantastic-auction']['testrunner|RB']=[20,30]`);
assert.deepEqual([...ev('nextSeasonPrice("Test Runner Jr.","RB")')],[20,30]);
assert.equal(ev('nextSeasonPrice("Test Runner","WR")'),null);
assert.deepEqual([19,20,30,31].map(c=>ev(`keepCall(${c},[20,30])`)),['Keep','Close','Close','Drop']);
const tag=cost=>ev(`keeperTag({label:'$${cost} to keep',canKeep:true,cost:${cost}},{name:'Test Runner',pos:'RB'})`);
assert.ok(tag(2).includes('2027 price $20–30: keep'));
assert.ok(tag(45).includes(': drop'));
assert.ok(!ev(`keeperTag({label:'Cannot keep',canKeep:false,cost:null},{name:'Test Runner',pos:'RB'})`).includes('price'));
assert.ok(ev(`keeperNote({costType:'dollar',notes:[]})`).includes('rough range'));

// The next-season cost table shows the range and the call beside each cost.
ev('applyLeagueProfile("fantastic-auction")');
await new Promise(r=>setTimeout(r,100));
ev(`NextSeasonPrices.expires='2999-01-01';
  window.yahooKeyFor=async()=>'461.l.1';
  window.yahooLeagueBoard=async()=>({priced:true,notes:[],rows:[
    {owner:'Me',mine:true,name:'No Range',pos:'WR',got:'FA',cost:2},
    {owner:'Me',mine:true,name:'Test Runner',pos:'RB',got:'$44',cost:45},
    {owner:'Me',mine:true,name:'Cheap Runner',pos:'RB',got:'FA',cost:2}]});
  NextSeasonPrices.leagues['fantastic-auction']['cheaprunner|RB']=[20,30]`);
await ev('showYahooKeeperCosts()');
const table=w.document.querySelector('#nextKeeperCosts table');
assert.ok(table.tHead.textContent.includes('2027 price'),w.document.querySelector('#nextKeeperStatus').textContent);
const cells=[...table.tBodies[0].rows].map(tr=>[...tr.cells].map(td=>td.textContent));
// Best value first; a player with no range is listed without a call.
assert.ok(cells[0][0].includes('Cheap Runner'));
assert.deepEqual(cells[0].slice(2),['$2','$20–30','Keep']);
assert.deepEqual(cells.find(c=>c[0].includes('Test Runner')).slice(2),['$45','$20–30','Drop']);
assert.deepEqual(cells.find(c=>c[0].includes('No Range')).slice(2),['$2','—','—']);
assert.ok(w.document.querySelector('#nextKeeperStatus').textContent.includes('rough range'));

// Gone once that season's real values are due, and never in another league.
ev(`NextSeasonPrices.expires='2000-01-01'`);
assert.ok(!tag(2).includes('price $'));
ev(`NextSeasonPrices.expires='2999-01-01';applyLeagueProfile("aeo-keepers")`);
await new Promise(r=>setTimeout(r,100));
assert.equal(ev('nextSeasonPrice("Test Runner","RB")'),null);

dom.window.close();
console.log('Next-season price ranges: both auction leagues, keep/close/drop call, labels and expiry passed.');
process.exit(0);
