import assert from 'node:assert/strict';
import fs from 'node:fs';
import {JSDOM} from 'jsdom';

await import('../public/player-lookup.js');
const {normalizePlayer,statColumnsFor,filterAndSort,comparePlayers}=globalThis.PlayerLookup;

// 1. NFL without gp labels per-game pace honestly as /17g pace.
const nflNoGp=normalizePlayer({id:1,name:'Jahmyr Gibbs',pos:'RB',posEligible:['RB'],team:'DET',adp:1.0,ecr:1.0,proj:340,st:{}},'nfl');
assert.equal(nflNoGp.avgBasis,'pace_17');
assert.equal(nflNoGp.avgBasisLabel,'≈ /17g pace');
assert.equal(nflNoGp.projTotal,340);
assert.equal(nflNoGp.projAvg,20);
assert.equal(nflNoGp.gp,null);

// NFL with explicit gp uses projected GP rather than 17.
const nflWithGp=normalizePlayer({id:2,name:'Test WR',pos:'WR',posEligible:['WR'],team:'MIN',adp:10,ecr:12,proj:240,gp:15,st:{}},'nfl');
assert.equal(nflWithGp.avgBasis,'projected_gp');
assert.equal(nflWithGp.projAvg,16);

// 2. NBA computes per-game rates and pooled ratios cleanly.
const jokic=normalizePlayer({
  id:10,name:'Nikola Jokić',pos:'C',posEligible:['C'],team:'DEN',adp:1,ecr:1,gp:70,minutes:2450,proj:4200,
  st:{pts:2100,reb:840,ast:700,stl:105,blk:70,to:210,tpm:140,fgm:700,fga:1250,ftm:350,fta:420},
  eligibility:{yahoo:['C'],fantrax:['C'],sleeper:['C']},
},'nba');
assert.equal(jokic.projAvg,60);
assert.equal(jokic.stats.PTS.perGame,30);
assert.equal(jokic.stats.PTS.total,2100);
assert.equal(jokic.stats['FG%'].perGame,0.56);
assert.equal(jokic.stats['FG%'].total,0.56,'ratio stays identical in avg and total modes');
assert.equal(jokic.stats.MIN.perGame,35);

// 3. NHL splits skater and goalie columns cleanly and computes SV%.
const goalie=normalizePlayer({
  id:20,name:'Connor Hellebuyck',pos:'G',posEligible:['G'],team:'WPG',adp:15,ecr:14,gp:60,proj:300,
  st:{w:38,sv:1650,ga:150,sho:6},
},'nhl');
assert.equal(goalie.stats['SV%'].perGame,0.9167);
assert.equal(goalie.stats.G,undefined,'goalies do not get skater columns');
assert.equal(statColumnsFor('nhl','G').map(c=>c.key).includes('SV%'),true);
assert.equal(statColumnsFor('nhl','C').map(c=>c.key).includes('SOG'),true);

// 4. Filter, accent-insensitive search, availability, and sorting (including lower-is-better).
const curry=normalizePlayer({id:11,name:'Stephen Curry',pos:'PG',posEligible:['PG'],team:'GSW',adp:20,ecr:18,gp:60,proj:2400,st:{pts:1500,reb:300,ast:360,stl:60,blk:15,to:180,tpm:270,fgm:500,fga:1100,ftm:230,fta:250}},'nba',{ownedByPlayerId:new Map([[11,{ownerName:'Rival'}]])});
assert.equal(curry.availability,'rostered');
assert.equal(curry.ownerName,'Rival');
assert.equal(filterAndSort([jokic,curry],{query:'jokic'}).rows[0].id,10,'accent-insensitive search matches Jokić');
assert.equal(filterAndSort([jokic,curry],{availability:'available'}).rows.length,1);
assert.equal(filterAndSort([jokic,curry],{sortBy:'stat:3PM',viewMode:'avg'}).rows[0].id,11);
assert.equal(filterAndSort([jokic,curry],{sortBy:'stat:TO',viewMode:'avg'}).rows[0].id,10,'lower TO sorts first by default');

// 5. Side-by-side comparison highlights winners and skips full ties.
const cmp=comparePlayers([jokic,curry],[10,11],'avg');
assert.equal(cmp.players.length,2);
const ptsCmp=cmp.rows.find(r=>r.key==='PTS');
assert.deepEqual(ptsCmp.bestIndices,[0],'Jokic leads PPG');
const tpmCmp=cmp.rows.find(r=>r.key==='3PM');
assert.deepEqual(tpmCmp.bestIndices,[1],'Curry leads 3PM/g');
const ftCmp=cmp.rows.find(r=>r.key==='FT%');
assert.deepEqual(ftCmp.bestIndices,[1],'Curry leads FT%');

// 6. End-to-end jsdom UI check across NFL and NBA under Tools -> Player lookup.
let html=fs.readFileSync('public/index.html','utf8');
for(const file of ['auction-values','player-pools','sport-config','roto-forecast','roto-input','roto-ui','player-lookup','player-lookup-ui']){
  html=html.replace(`<script src="/${file}.js"></script>`,()=>'<script>'+fs.readFileSync(`public/${file}.js`,'utf8')+'</script>');
}
const errors=[];
const dom=new JSDOM(html,{url:'https://example.test/?league=aeo-keepers#tools/lookup',runScripts:'dangerously',pretendToBeVisual:true,beforeParse(w){
  w.fetch=async raw=>{
    const p=new URL(String(raw),'https://example.test').pathname;
    const data=p==='/api/me'?{accountsEnabled:false,admin:true,signedIn:false}:p==='/api/leagues'?[]:p==='/api/rankings'?{events:[]}:[];
    return {ok:true,status:200,json:async()=>data,text:async()=>JSON.stringify(data)};
  };
  w.addEventListener('error',e=>errors.push(e.message));
}});
await new Promise(r=>setTimeout(r,650));
const {document}=dom.window;
assert.equal(document.querySelector('main .view.active')?.id,'view-lookup');
assert.match(document.querySelector('#lookupStatus').textContent,/NFL/);
assert.match(document.querySelector('#lookupStatus').textContent,/\/17g pace/);
assert.ok(document.querySelectorAll('#lookupTable tbody tr').length>50,'renders NFL lookup rows');
dom.window.eval('switchLeague("game-of-zones-2026")');
await new Promise(r=>setTimeout(r,200));
assert.match(document.querySelector('#lookupStatus').textContent,/NBA/);
assert.ok(document.querySelector('#lookupTable thead').textContent.includes('FG%'));
const boxes=[...document.querySelectorAll('[data-lookup-cmp]')].slice(0,2);
boxes.forEach(cb=>{cb.checked=true;cb.dispatchEvent(new dom.window.Event('change'));});
assert.match(document.querySelector('#lookupCompareWrap').textContent,/Side-by-side comparison \(2\/4\)/);
assert.deepEqual(errors,[]);
dom.window.close();

console.log('Player lookup: NFL /17g pace honesty, NBA/NHL stats & ratios, filtering/sorting, comparison and UI passed.');
