import assert from 'node:assert/strict';
import fs from 'node:fs';
import {JSDOM} from 'jsdom';

let source=fs.readFileSync('public/index.html','utf8');
for(const file of ['auction-values','player-pools','sport-config','roto-forecast','roto-input','roto-ui','auction-review','category-gaps','trade-partners'])source=source.replace(`<script src="/${file}.js"></script>`,()=>'<script>'+fs.readFileSync(`public/${file}.js`,'utf8')+'</script>');
const puts=[],history=[],setups=new Map(),errors=[];
let cloud=[],adminDraftResults=null,publicAuctionCache=null;
// Real official Yahoo results for the completed Game of Zones 2026 auction
// (same TSV tests/auction-review.test.mjs checks), reshaped as the
// /api/yahoo/draft-results route returns them.
const realTsv=fs.readFileSync('docs/game-of-zones-2026-auction-results.tsv','utf8').trim().split('\n');
const realHeader=realTsv[0].split('\t');
const realResults=realTsv.slice(1).map(line=>{
  const cols=line.split('\t'),row=Object.fromEntries(realHeader.map((h,i)=>[h,cols[i]]));
  return {pick:null,round:null,teamKey:row.team,team:row.team,playerKey:row.player,name:row.player,cost:Number(row.cost),keeper:!!row.keeper};
});
const dom=new JSDOM(source,{url:'https://example.test/',runScripts:'dangerously',pretendToBeVisual:true,beforeParse(w){
  w.fetch=async(raw,options={})=>{
    const url=new URL(String(raw),'https://example.test/'),p=url.pathname,key=url.searchParams.get('league'),method=options.method||'GET',body=options.body?JSON.parse(options.body):null;
    if(p==='/api/yahoo/draft-results'){
      if(!adminDraftResults)return {ok:false,status:401,json:async()=>({error:'Yahoo account not connected.'}),text:async()=>'{}'};
      publicAuctionCache=adminDraftResults; // mirrors worker.js caching the admin sync into the shared public read
      return {ok:true,status:200,json:async()=>adminDraftResults,text:async()=>JSON.stringify(adminDraftResults)};
    }
    if(p==='/api/auction-results'){
      if(!publicAuctionCache)return {ok:false,status:404,json:async()=>({error:'No official auction results cached yet for this league.'}),text:async()=>'{}'};
      return {ok:true,status:200,json:async()=>publicAuctionCache,text:async()=>JSON.stringify(publicAuctionCache)};
    }
    let result={};
    if(p==='/api/me')result={accountsEnabled:false,signedIn:false,admin:true,user:null};
    else if(p==='/api/leagues')result=cloud;
    else if(p.startsWith('/api/leagues/')){if(method==='PUT')puts.push(body);result=body||{};}
    else if(p==='/api/setup'){
      if(method==='PUT'){if(setups.has(key))history.push(setups.get(key));setups.set(key,body);}
      result=setups.get(key)||{};
    }else if(p.endsWith('/history')||p==='/api/mocks')result=[];
    return {ok:true,status:200,json:async()=>result,text:async()=>JSON.stringify(result)};
  };
  w.addEventListener('error',e=>errors.push(e.message));
}});
await new Promise(r=>setTimeout(r,600));
const w=dom.window,ev=s=>w.eval(s);
ev('applyLeagueProfile("game-of-zones-2026")');
await new Promise(r=>setTimeout(r,50));
assert.equal(ev('KEEPERS.length'),61);
assert.equal(ev('leagueKeeperKeys().length'),61);
assert.equal(ev('auctionTeamState(mySlot).left'),99);
assert.equal(ev('auctionTeamState(mySlot).open'),10);
assert.equal(ev('LEAGUE.rosterSize'),18);
assert.equal(ev('Object.values(LEAGUE.starters).reduce((a,b)=>a+b,0)'),10);
assert.equal(ev('LEAGUE.starters.C'),1);
assert.equal(ev('LEAGUE.irSlots'),2);
assert.ok(w.document.querySelector('#keeperScenarioCard').textContent.includes('10 starters / 8 bench'));
assert.equal(ev('findPlayer("Trey Murphy III").drafted'),true);
assert.equal(ev('findPlayer("Scottie Barnes").drafted'),false);
assert.equal(ev('nbaCatWeight("TO")'),.25);
assert.equal(ev('nbaCatWeight("FT%")'),1);
assert.ok(ev('findPlayer("Cade Cunningham").categoryValue>findPlayer("Giannis Antetokounmpo").categoryValue'));
assert.ok(ev('auctionTargetValues().get(findPlayer("Cade Cunningham").id)>auctionTargetValues().get(findPlayer("Giannis Antetokounmpo").id)'));
for(const kind of ['auctionMarketValues()','auctionTargetValues()']){
  assert.equal(ev(`${kind}.size`),47);
  assert.equal(ev(`[...${kind}.values()].reduce((a,v)=>a+v,0)`),441);
}
assert.equal(w.document.querySelectorAll('#auctionPoolTable tbody tr').length,ev('available().filter(auctionEligible).length'));
assert.ok(w.document.querySelectorAll('#auctionPoolTable tbody tr').length>300);
assert.ok(w.document.querySelector('#auctionPoolTable thead').textContent.includes('Win est. $'));
assert.ok(w.document.querySelectorAll('#auctionPoolTable tr.nba-tier-break').length>0);
assert.ok([...w.document.querySelectorAll('.nba-tier-cell')].every(td=>/^(T\d+|Depth)$/.test(td.textContent)));
assert.ok(!w.document.querySelector('#auctionPoolTable tbody').textContent.includes('value drop'));
assert.equal(w.document.querySelectorAll('#auctionPoolTable thead .catcol').length,9);
assert.equal(w.document.querySelectorAll('#auctionPoolTable tbody tr:first-child .catcell').length,9);
assert.equal(w.document.querySelector('#catTeamCard').style.display,'');
assert.equal(w.document.querySelectorAll('#catTeamTable [data-cat-team]').length,6);
assert.equal(w.document.querySelectorAll('#catPuntControls [data-cat-weight]').length,9);
for(const select of w.document.querySelectorAll('#catPuntControls [data-cat-weight]')){
  assert.deepEqual([...select.options].map(o=>Number(o.value)),[0,.25,.5,.75,1,1.5,2]);
  assert.equal(Number(select.value),select.dataset.catWeight==='TO'?.25:1);
}
// All nine signed category contributions use the same weighting mechanism.
// Increasing any category raises its positive contributors and penalizes its
// negative contributors; this is not a special free-throw markdown.
assert.ok(ev(`(()=>{for(const cat of nhlCategoryConfig().skater){
  const old=nbaCatWeight(cat),before=new Map(PLAYERS.map(p=>[p.id,p.categoryValue]));
  CATEGORY_WEIGHT_OVERRIDES[cat]=2;computeMyRanks();
  if(!PLAYERS.every(p=>Math.abs(p.categoryValue-before.get(p.id)-(2-old)*p.categoryZ[cat])<1e-8))return false;
  delete CATEGORY_WEIGHT_OVERRIDES[cat];computeMyRanks();
}return true})()`));
const initialMarket=ev('JSON.stringify([...auctionMarketValues()])');
const beforePunt=ev('findPlayer("Giannis Antetokounmpo").categoryValue');
const ftSelect=w.document.querySelector('[data-cat-weight="FT%"]');
ftSelect.value='0';ftSelect.dispatchEvent(new w.Event('change'));
assert.equal(ev('nbaCatWeight("FT%")'),0);
assert.ok(ev('findPlayer("Giannis Antetokounmpo").categoryValue')>beforePunt);
assert.equal(ev('JSON.stringify([...auctionMarketValues()])'),initialMarket,'personal punts must not change opponent preferences');
assert.ok(w.document.querySelector('#auctionPoolTable thead .punted'));
w.document.querySelector('[data-cat-reset]').click();
assert.equal(ev('nbaCatWeight("FT%")'),1);
assert.equal(ev('nbaCatWeight("TO")'),.25);
assert.ok(ev('(()=>{const pool=available(),t=nbaAuctionTierMap(pool);return t.get(findPlayer("Cade Cunningham").id).tier<=t.get(findPlayer("Scottie Barnes").id).tier})()'));
assert.equal(ev('LEAGUE.auctionCompetitiveness'),4);
assert.ok(ev('PLAYERS.filter(p=>p.review?.sampleGames>0).length>300'));
assert.ok(ev('PLAYERS.every(p=>!p.review||p.review.rateWeight<=.1)'));
assert.ok(ev('findPlayer("Jalen Williams").gp<5&&findPlayer("Cason Wallace").gp<12'));
assert.ok(ev('(()=>{const p=findPlayer("Jalen Williams"),b=nbaAuctionBidGuide(p,auctionTargetValues(),auctionMarketValues());return b.target<=2&&b.stretch<=2})()'));
assert.ok(ev('findPlayer("Ajay Mitchell").review.mpg>30&&findPlayer("Jared McCain").review.mpg>26'));
assert.ok(ev('findPlayer("Ace Bailey").review.mpg>30&&findPlayer("Yaxel Lendeborg").review.mpg>29'));
assert.ok(ev('findPlayer("Anthony Black").review.mpg-findPlayer("Anthony Black").review.priorMpg<1'));
assert.ok(ev('findPlayer("Anthony Davis").categoryValue>findPlayer("AJ Dybantsa").categoryValue'));
// Prices, cash and opponent perceptions do not define contribution tiers.
assert.ok(ev(`(()=>{const pool=available(),before=JSON.stringify([...nbaAuctionTierMap(pool)]);return before===JSON.stringify([...nbaAuctionTierMap(pool,new Map(pool.map(p=>[p.id,Math.random()*10000])))])})()`));
// Applying the review again never compounds an injury or early-game adjustment.
assert.ok(ev(`(()=>{const p=findPlayer('Ajay Mitchell'),before=JSON.stringify([p.gp,p.minutes,p.st]);applyNbaRotoReview();return before===JSON.stringify([p.gp,p.minutes,p.st])})()`));
// Daily roto fills occasional absences fully, but a season-long stash cannot
// claim an entire replacement player's season as its own contribution.
assert.ok(ev(`(()=>{const fill=nbaRotoFill(),lines=nbaRotoFilledLines([],fill),ad=findPlayer('Anthony Davis'),stash=findPlayer('Jalen Williams');return Math.abs(lines.get(ad).missed-(fill.cap-ad.gp)*fill.rate)<.001&&lines.get(stash).missed<(fill.cap-stash.gp)*fill.rate*.1})()`));

// Update the exact existing imported league, retaining its ID, Yahoo linkage,
// nomination order and date, with no duplicate profile and no stale points mode.
const def=ev('LEAGUES_DEFAULT["game-of-zones-2026"]');
puts.length=0;
cloud=[{...def,id:'fixture-existing-goz',name:'Game of Zones Dynasty',keeperDataRevision:null,leagueKeepers:[],rostersRaw:'',playersCsv:'',scoringMode:'points',categoryWeights:{TO:1},teams:8,rosterSize:18,yahooLeagueKey:'fixture-nba.l.fixture',draftDateLabel:'Fixture draft date',ownerSlot:Object.fromEntries(def.owners.map((o,i)=>[o,[3,1,2,4,5,6][i]]))}];
const migrated=await ev('fetchCloudLeagues()');
assert.ok(migrated['fixture-existing-goz']);
assert.equal(migrated['game-of-zones-2026'],undefined);
const profile=migrated['fixture-existing-goz'];
assert.equal(profile.yahooLeagueKey,'fixture-nba.l.fixture');
assert.equal(profile.draftDateLabel,'Fixture draft date');
assert.equal(profile.mySlot,3);
assert.equal(profile.scoringMode,'roto');
assert.equal(profile.categoryWeights.TO,.25);
assert.equal(profile.leagueKeepers.length,61);
assert.equal(profile.rosterSize,18);
assert.equal(profile.rounds,18);
assert.equal(profile.rosterSettingsRevision,def.rosterSettingsRevision);
assert.ok(puts.some(p=>p.id==='fixture-existing-goz'&&p.leagueKeepers.length===61));
assert.ok(!puts.some(p=>p.id==='game-of-zones-2026'));
w.__migrated=migrated;ev('LEAGUES=window.__migrated;delete window.__migrated;');
const stale={assigned:["Ball Don't Lie|Scottie Barnes"],auctionPicks:[{playerId:1,owner:1,price:90}],puntCats:['FT%'],picks:[]};
setups.set('fixture-existing-goz',stale);
ev('applyLeagueProfile("fixture-existing-goz")');
await new Promise(r=>setTimeout(r,100));
assert.equal(ev('KEEPERS.length'),61);
assert.equal(ev('auctionTeamState(mySlot).left'),99);
assert.equal(ev('auctionPicks.length'),0);
assert.equal(ev('PUNT_CATS.size'),0);
assert.ok(history.includes(stale),'old setup backed up before final baseline replaces it');
assert.equal(setups.get('fixture-existing-goz').keeperDataRevision,def.keeperDataRevision);

// A manual sale changes the actual pool and both price layers, respects legal
// bids, survives reload, and updates the last-player-in-tier signal.
ev('el("auctionPlayerInput").value="Cade Cunningham";el("auctionWinner").value=ME_OWNER;el("auctionPrice").value=30;recordAuctionSale()');
assert.equal(ev('auctionPicks.length'),1);
assert.equal(ev('auctionTeamState(mySlot).left'),69);
assert.equal(ev('auctionTargetValues().size'),46);
assert.equal(ev('[...auctionTargetValues().values()].reduce((a,v)=>a+v,0)'),411);
assert.ok(!w.document.querySelector('#auctionPoolTable tbody').textContent.includes('Cade Cunningham'));
await new Promise(r=>setTimeout(r,700));
await ev('loadSetup()');
assert.equal(ev('auctionPicks.length'),1);
assert.equal(ev('auctionTeamState(mySlot).left'),69);
assert.equal(ev('KEEPERS.length'),61);
// A valuation-only migration retains purchases under the same keeper revision.
for(const [cat,value] of [['FT%','0'],['AST','1.5']]){
  const select=w.document.querySelector(`[data-cat-weight="${cat}"]`);select.value=value;select.dispatchEvent(new w.Event('change'));
}
await new Promise(r=>setTimeout(r,700));
assert.equal(setups.get('fixture-existing-goz').categoryWeights.AST,1.5);
assert.equal(setups.get('fixture-existing-goz').categoryWeights['FT%'],0);
assert.equal(ev('getConfig().categoryWeights.AST'),1.5);
ev('applyCategoryPreferences(null);computeMyRanks()');await ev('loadSetup()');
assert.equal(ev('nbaCatWeight("AST")'),1.5);assert.equal(ev('nbaCatWeight("FT%")'),0);
assert.equal(ev('auctionPicks.length'),1);
ev('applyCategoryPreferences(null);computeMyRanks();render();saveSetup()');
await new Promise(r=>setTimeout(r,700));
cloud=[{...profile,auctionModelRevision:'older-model'}];
const reviewed=await ev('fetchCloudLeagues()');
assert.equal(reviewed['fixture-existing-goz'].keeperDataRevision,def.keeperDataRevision);
assert.equal(reviewed['fixture-existing-goz'].auctionModelRevision,ev('NBA_ROTO_REVIEW.revision'));
await ev('loadSetup()');
assert.equal(ev('auctionPicks.length'),1);
// Correct an already-current 20-player cloud profile once, without replacing
// its custom projections/priorities or touching the saved auction purchases.
cloud=[{...reviewed['fixture-existing-goz'],rosterSettingsRevision:null,rounds:20,rosterSize:20,starters:{G:3,F:3,C:2,UTIL:3},categoryWeights:{TO:.25,REB:1.5},poolDataRevision:'custom-projection-snapshot',customNote:'preserve me',assumptions:[...def.assumptions,'My custom league note']}];
const beforeRosterSetup=JSON.stringify(setups.get('fixture-existing-goz'));
const corrected=await ev('fetchCloudLeagues()');
assert.equal(corrected['fixture-existing-goz'].rosterSize,18);
assert.equal(corrected['fixture-existing-goz'].starters.C,1);
assert.equal(corrected['fixture-existing-goz'].keeperDataRevision,def.keeperDataRevision);
assert.equal(corrected['fixture-existing-goz'].poolDataRevision,'custom-projection-snapshot');
assert.equal(corrected['fixture-existing-goz'].categoryWeights.REB,1.5);
assert.equal(corrected['fixture-existing-goz'].customNote,'preserve me');
assert.ok(corrected['fixture-existing-goz'].assumptions.includes('My custom league note'));
assert.equal(JSON.stringify(setups.get('fixture-existing-goz')),beforeRosterSetup);
cloud=Object.values(corrected);puts.length=0;
await ev('fetchCloudLeagues()');
assert.equal(puts.length,0,'roster migration must be one-time');
assert.ok(ev(`(()=>{const t=auctionTargetValues(),m=auctionMarketValues();return available().every(p=>{const b=nbaAuctionBidGuide(p,t,m);return b.target<=b.stretch&&b.stretch<=auctionTeamState(mySlot).maxBid})})()`));
assert.ok(ev(`(()=>{for(let i=0;i<46;i++){if(!simAuctionSale()||OWNERS.some(o=>!auctionTeamState(OWNER_SLOT[o]).valid))return false;}return auctionPicks.length===47&&OWNERS.every(o=>auctionTeamState(OWNER_SLOT[o]).used===18)&&!simAuctionSale()})()`));

// League report: available for any NBA roto auction league regardless of
// whether official results have been synced yet (auctionPicks, the in-app
// draft-room simulator's own state, is NOT the source -- a real auction run
// on Yahoo never populates it). With nothing cached server-side yet (no
// admin click, no scheduled run), it auto-attempts the public cache, finds
// nothing, and says so rather than silently showing nothing.
assert.equal(ev('leagueReportAvailable()'),true);
ev('showAppPage("report")');
await new Promise(r=>setTimeout(r,50)); // let the auto-triggered fetch settle
assert.equal(ev('ACTIVE_PAGE'),'report');
assert.equal(w.document.querySelector('#reportAuctionCard').style.display,'');
assert.match(w.document.querySelector('#reportAuctionStatus').textContent,/No official auction results cached yet/);
assert.equal(w.document.querySelectorAll('#reportAuctionTeams tbody tr').length,0);
assert.equal(w.document.querySelector('#reportAuctionSync').style.display,'');

// The admin Sync button pulls the real official Yahoo results (not the
// draft room's own simulated picks), reviews price vs. a budget-wide target
// value, and writes through to the same shared cache the scheduled refresh
// uses -- so a manual click is never the only way in.
adminDraftResults={key:'fixture-nba.l.fixture',source:'Yahoo official draft results',fetchedAt:'2026-11-01T12:00:00Z',teams:[],results:realResults,count:realResults.length};
await ev('loadLeagueReportAuctionResults(true)');
assert.match(w.document.querySelector('#reportAuctionStatus').textContent,/Official Yahoo results.*47 purchases/);
assert.equal(w.document.querySelectorAll('#reportAuctionTeams tbody tr').length,6);
assert.equal(w.document.querySelectorAll('#reportAuctionBargains li').length,5);
assert.equal(w.document.querySelectorAll('#reportAuctionOverpays li').length,5);
assert.ok(publicAuctionCache,"the manual sync wrote through to the shared cache the scheduled job also populates");

// A brand-new visit to this same league's report (no admin click involved
// at all) now auto-loads straight from that shared cache -- this is what
// lets the scheduled server-side refresh keep everyone current with zero
// manual syncing, ever, once the first sync (by anyone, or the schedule) has run.
ev('delete LEAGUE_REPORT_AUCTION["fixture-existing-goz"]');
ev('renderLeagueReport()');
await new Promise(r=>setTimeout(r,50));
assert.match(w.document.querySelector('#reportAuctionStatus').textContent,/Official Yahoo results.*47 purchases/);

// Switching leagues and back must not clear this league's own cached entry.
ev('applyLeagueProfile("yahoo-nba-public-cat")');
await new Promise(r=>setTimeout(r,100));
ev('applyLeagueProfile("fixture-existing-goz")');
await new Promise(r=>setTimeout(r,100));
assert.equal(ev('LEAGUE_REPORT_AUCTION["fixture-existing-goz"].results.length'),108);

assert.equal(w.document.querySelector('#reportRotoCard').style.display,'');
assert.ok(w.document.querySelectorAll('#reportRotoStandings tbody tr').length>0);
assert.equal(w.document.querySelectorAll('#reportRotoStandings thead th').length,6+ev('rotoForecastCategories().length'),'category columns match the full Roto standings page');
assert.equal(w.document.querySelector('#reportEmptyCard').style.display,'none');

// Category gaps and Trade partners ride the same League report page and the
// same gate as Roto standings -- one row per category / per other team.
// NBA schedules keep loading asynchronously in the background, which can
// shift the standings slightly between this render and a later recompute,
// so this checks row counts and real team/category names actually appear
// (proving it's wired to the live engine, not hardcoded) rather than
// pinning down exactly which team ends up ahead or behind.
assert.equal(w.document.querySelector('#reportGapsCard').style.display,'');
assert.equal(w.document.querySelector('#reportTradeCard').style.display,'');
// Team and category lists are stable regardless of schedule-load timing --
// only specific values/rankings shift -- so a fresh call is safe to use for
// structural checks (names, row counts) even though it isn't the exact
// model instance the render used.
const reportModel=JSON.parse(ev('JSON.stringify(rotoForecastModel())'));
const teamNames=reportModel.teams.map(t=>t.name).filter(Boolean);
const escRe=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');

const gapsRows=[...w.document.querySelectorAll('#reportGapsTable tbody tr')];
assert.equal(gapsRows.length,ev('rotoForecastCategories().length'));
assert.ok(gapsRows.every(tr=>teamNames.some(n=>n && reportModel.categories.some(c=>tr.textContent.includes(c.label)))),'every row names its category');
assert.ok(gapsRows.some(tr=>teamNames.some(n=>n&&tr.textContent.includes(n))),'at least one row names a real team as ahead or behind');

const tradeRows=[...w.document.querySelectorAll('#reportTradeTable tbody tr')];
assert.equal(tradeRows.length,reportModel.teams.length-1,'every other team is a candidate partner');
assert.ok(tradeRows.every(tr=>teamNames.some(n=>n&&new RegExp('^'+escRe(n)).test(tr.textContent))),'every row names a real team');

// Next season: a newly imported Game of Zones keeps the pricing model, but none
// of 2026's rosters, keepers, budgets or injury review. Yahoo's import is made up.
const carried=ev('yahooAuctionCarryover(LEAGUES_DEFAULT["game-of-zones-2026"],{scoringMode:"roto"})');
assert.equal(carried.auctionValuation,'nba-roto-v1');
assert.equal(carried.auctionCompetitiveness,4);
assert.equal(carried.auctionModelRevision,undefined);
assert.equal(carried.keeperDataRevision,undefined);
assert.equal(ev('yahooAuctionCarryover(LEAGUES_DEFAULT["game-of-zones-2026"],{scoringMode:"points"}).auctionValuation'),undefined);
assert.equal(ev('yahooAuctionCarryover(LEAGUES_DEFAULT["fantastic-auction"],{}).auctionDecay'),42);
const nextOwners=Object.fromEntries(def.owners.map((o,i)=>[o,i+1]));
const next={...def,...carried,id:'fixture-next-season',name:'Game of Zones Dynasty (Yahoo)',yahooLeagueKey:'999.l.1',ownerSlot:nextOwners,
  keeperDataRevision:undefined,auctionModelRevision:undefined,rosterSettingsRevision:undefined,leagueKeepers:[],
  rostersRaw:"Ball Don't Lie|Scottie Barnes|32|40"};
cloud=[JSON.parse(JSON.stringify(next))];puts.length=0;
const later=await ev('fetchCloudLeagues()');
assert.equal(later['fixture-next-season'].rostersRaw,next.rostersRaw,'2026 data must not overwrite a later season');
assert.ok(!puts.some(p=>p.id==='fixture-next-season'));
w.__later=later;ev('LEAGUES=window.__later;delete window.__later;');
setups.set('fixture-next-season',{assigned:["Ball Don't Lie|Scottie Barnes"],picks:[],auctionPicks:[]});
ev('applyLeagueProfile("fixture-next-season")');
await new Promise(r=>setTimeout(r,100));
assert.equal(ev('isNbaRotoAuction()'),true);
assert.equal(ev('PLAYERS.some(p=>p.review)'),false,'the 2026 injury review stays with 2026');
assert.equal(ev('KEEPERS.length'),1,'keepers chosen by hand survive a reload');
assert.equal(ev('auctionTeamState(mySlot).left'),160);
const scenario=w.document.querySelector('#keeperScenarioCard').textContent;
assert.ok(!scenario.includes('Murphy')&&!scenario.includes('final keepers'));
const open=ev('OWNERS.reduce((n,o)=>n+auctionTeamState(OWNER_SLOT[o]).open,0)');
assert.equal(ev('auctionTargetValues().size'),open);
assert.equal(ev('[...auctionTargetValues().values()].reduce((a,v)=>a+v,0)'),6*200-40);
// Fantastic's Market $ is half the sourced market price and half Target $.
ev('LEAGUES["fantastic-auction"]=LEAGUES_DEFAULT["fantastic-auction"];applyLeagueProfile("fantastic-auction")');
await new Promise(r=>setTimeout(r,100));
assert.equal(ev('yahooAuctionCarryover(LEAGUES_DEFAULT["fantastic-auction"],{}).marketTargetBlend'),.5);
assert.ok(ev(`(()=>{const blend=auctionMarketValues(),target=auctionTargetValues();LEAGUE.marketTargetBlend=0;const raw=auctionMarketValues();LEAGUE.marketTargetBlend=.5;
  return blend.size>0&&[...blend].every(([id,v])=>v===Math.round(.5*(raw.get(id)||1)+.5*(target.get(id)||1)))&&[...raw].some(([id,v])=>v!==blend.get(id))})()`));
assert.deepEqual(errors,[]);
dom.window.close();
console.log('Game of Zones: final keepers, existing-league migration, category tiers, exact budgets, persistence and complete auction passed.');
