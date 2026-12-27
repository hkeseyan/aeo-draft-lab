import assert from 'node:assert/strict';
import fs from 'node:fs';
import {JSDOM} from 'jsdom';
await import('../public/roto-forecast.js');
const R=globalThis.RotoForecast;
const cats=[{key:'PTS',stat:'pts'},{key:'TO',stat:'to',lowerBetter:true},{key:'FG%',ratio:{numerator:'fgm',denominator:'fga'}}];
const player=(id,eligibleSlots,games,priority,stats={pts:games*10,to:games,fgm:games*4,fga:games*8})=>({id,name:id,eligibleSlots,games,priority,stats});
const slot=(key,count=1,gamesPerSlot=82)=>({key,count,gamesPerSlot,capacity:count*gamesPerSlot});

// Weighted matching protects the best legal core and reroutes dual eligibility.
let t=R.projectTeam({id:'a',name:'A',players:[player('star',['G','F'],40,20),player('guard',['G'],82,15),player('reserve',['F'],60,1)]},[slot('G'),slot('F')],cats,.75);
assert.equal(t.players.find(p=>p.id==='star').countedGames,40);
assert.equal(t.players.find(p=>p.id==='guard').countedGames,82);
assert.equal(t.players.find(p=>p.id==='reserve').replacementGames,31.5);
assert.equal(t.games,153.5);
assert.equal(t.values.PTS,1535);
assert.equal(t.values['FG%'],.5);
assert.ok(t.usage.every(s=>s.used<=s.capacity));

// Lineup Budget: a deliberate manual plan (forced) is the user's own choice
// of who starts, not just a soft availability cap -- it must outrank the
// market-priority ordering that otherwise decides the legal lineup, or
// setting a planned-starts number for a lower-priority player has no way to
// ever change anything, which is exactly the bug this guards against.
let forcedWins=R.projectTeam({id:'forced-wins',players:[player('highpri',['G'],30,50),{...player('planned',['G'],30,5),forced:true}]},[slot('G',1)],cats,0);
assert.equal(forcedWins.players.find(p=>p.id==='planned').countedGames,30,'a forced manual plan outranks an unforced higher-priority player');
assert.equal(forcedWins.players.find(p=>p.id==='highpri').countedGames,0);
let unforced=R.projectTeam({id:'priority-still-decides',players:[player('highpri',['G'],30,50),player('planned',['G'],30,5)]},[slot('G',1)],cats,0);
assert.equal(unforced.players.find(p=>p.id==='highpri').countedGames,30,'priority alone still decides when neither player has a manual plan');
assert.equal(unforced.players.find(p=>p.id==='planned').countedGames,0);
assert.ok(t.players.every(p=>p.countedGames<=p.games));
const pooled=R.projectTeam({id:'pooled',players:[player('best',['C'],84,20),player('second',['C'],84,10)]},[slot('C',2,82)],cats,1);
assert.equal(pooled.games,164);
assert.equal(pooled.players.find(p=>p.id==='best').countedGames,84,'multiple same-position spots share a cap; it is not an individual player limit');
assert.equal(pooled.players.find(p=>p.id==='second').countedGames,80);

const limited=[player('g',['G'],40,9),player('f',['F'],40,8),player('dual',['G','F'],10,1)];
t=R.projectTeam({id:'limited',players:limited},[slot('G'),slot('F')],cats,1);
assert.equal(t.replacementGames,10,'one reserve GP budget is shared across positions');
assert.equal(t.games,90);
const weekly=R.projectTeam({id:'weekly',players:[player('core',['G'],42,5),player('bench',['G'],82,1)]},[slot('G')],cats,.5);
assert.equal(weekly.replacementGames,20,'weekly coverage is an explicit partial gap assumption');
assert.equal(R.projectTeam({id:'out',players:[player('out',['G'],0,100,{pts:999}),player('healthy',['G'],40,1)]},[slot('G')],cats,1).games,40,'no synthetic replacement credit for an absent player');

const rateTeam=R.projectTeam({id:'rate',players:[player('volume',['G'],1,5,{pts:10,to:1,fgm:100,fga:200}),player('small',['F'],1,5,{pts:10,to:1,fgm:90,fga:100})]},[slot('G'),slot('F')],cats,0);
assert.ok(Math.abs(rateTeam.values['FG%']-190/300)<1e-10,'percentages pool attempts');
let standings=R.standings([{id:'x',name:'x',values:{PTS:10,TO:5,'FG%':.5}},{id:'y',name:'y',values:{PTS:10,TO:2,'FG%':.6}},{id:'z',name:'z',values:{PTS:1,TO:2,'FG%':.4}}],cats);
assert.equal(standings.find(t=>t.id==='x').categoryPoints.PTS,2.5,'tied positions split points');
assert.equal(standings.find(t=>t.id==='y').categoryPoints.TO,2.5,'turnovers reverse direction at full standings weight');
assert.equal(standings.reduce((n,t)=>n+t.points,0),18,'three categories each distribute six points');
const empty=R.projectTeam({id:'empty',players:[]},[slot('G')],cats,1);
assert.equal(empty.values.TO,null,'empty teams must not win lower-is-better categories');

const swapBase=R.projectTeam({id:'swap',players:[player('from',['G'],82,10),player('to',['G'],60,1,{pts:1200,to:30,fgm:300,fga:500})]},[slot('G')],cats,0);
const swap=R.transfer(swapBase,[slot('G')],cats,'from','to',20);
assert.equal(swap.moved,20);assert.equal(swap.team.games,82);assert.equal(swap.team.values.PTS,1020);
assert.equal(swap.team.players.find(p=>p.id==='to').countedGames,20);
assert.equal(R.transfer(swapBase,[slot('G')],cats,'from','to',99).moved,60,'replacement cannot exceed projected availability');
assert.equal(R.transfer(swapBase,[slot('G')],cats,'from','unowned',20).moved,0);
assert.equal(R.transfer({...swapBase,players:swapBase.players.map(p=>p.id==='to'?{...p,eligibleSlots:['C']}:p)},[slot('G')],cats,'from','to',20).moved,0);
assert.equal(swapBase.players.find(p=>p.id==='to').countedGames,0,'scenarios never mutate the baseline');

// Hockey and future sports use category definitions, never NBA-specific math.
const goalieCats=[{key:'W',stat:'w',group:'goalie'},{key:'SV%',group:'goalie',ratio:{numerator:'sv',denominator:'sa'}},{key:'GAA',group:'goalie',lowerBetter:true,ratio:{numerator:'ga',denominator:'minutes',multiplier:60}}];
const hockey=R.projectTeam({id:'hockey',players:[{...player('g1',['G'],40,10,{w:20,sv:1000,sa:1100,ga:100,minutes:2400}),group:'goalie'},{...player('g2',['G'],30,5,{w:10,sv:500,sa:600,ga:100,minutes:1800}),group:'goalie'}]},[slot('G',2)],goalieCats,1);
assert.equal(hockey.values.W,30);assert.equal(hockey.values['SV%'],1500/1700);assert.equal(hockey.values.GAA,200/4200*60);
const baseballCats=[{key:'HR',stat:'hr'},{key:'ERA',lowerBetter:true,ratio:{numerator:'er',denominator:'ip',multiplier:9}}];
const baseball=R.projectTeam({id:'baseball',players:[player('pitcher',['P'],30,10,{er:60,ip:180,hr:0})]},[slot('P',1,162)],baseballCats,0);
assert.equal(baseball.values.ERA,3);

// Day-by-day calendar simulation: a hand-verifiable schedule. Star (higher
// priority, budget 3) and bench share one G slot. Both are scheduled on
// 01-01 and 01-02 -- star wins both, using up his whole budget. 01-03 is
// star-only, but his budget is already exhausted, so the slot goes unused
// that day even though bench would gladly take it (bench has no game then) --
// exactly the "no fallback once a plan is spent" behavior Lineup Budget
// needs, with no coverage % required to get there. 01-05/01-06 are bench-only
// and count fully once star is out of the way.
const calStar={...player('star',['G'],3,20),scheduleDates:['2027-01-01','2027-01-02','2027-01-03','2027-01-04']};
const calBench={...player('bench',['G'],10,1),scheduleDates:['2027-01-01','2027-01-02','2027-01-05','2027-01-06']};
const cal=R.projectTeamByCalendar({id:'cal',players:[calStar,calBench]},[slot('G',1)],cats);
assert.equal(cal.players.find(p=>p.id==='star').countedGames,3,'star used his whole budget on the two shared days plus the one star-only day');
assert.equal(cal.players.find(p=>p.id==='bench').countedGames,2,'bench only wins the two days star has no game at all');
assert.equal(cal.games,5);
assert.equal(cal.values.PTS,3*10+2*10);
// A player missing scheduleDates entirely (schedule not resolved for his
// team) is simply excluded, not a crash and not a silent zero-budget claim --
// callers decide whether every roster is ready before using this engine.
const calPartial=R.projectTeamByCalendar({id:'partial',players:[calStar,player('nodata',['G'],5,30)]},[slot('G',1)],cats);
assert.equal(calPartial.players.find(p=>p.id==='nodata').countedGames,0);
assert.equal(calPartial.players.find(p=>p.id==='star').countedGames,3,'a player with real scheduleDates is unaffected by a roster-mate missing his');

let html=fs.readFileSync('public/index.html','utf8');
for(const script of ['auction-values','player-pools','sport-config','roto-forecast','roto-input','roto-ui','category-gaps','category-fit','roto-progression'])html=html.replace(`<script src="/${script}.js"></script>`,()=>'<script>'+fs.readFileSync(`public/${script}.js`,'utf8')+'</script>');
const errors=[],saves=[];let snapshot=null,nbaSchedules=null,nhlTeamSchedules=null,espnInjuriesStub=null;
const dom=new JSDOM(html,{url:'https://example.test/',runScripts:'dangerously',pretendToBeVisual:true,beforeParse(w){
  w.fetch=async(raw,options={})=>{
    const u=String(raw);let data={};
    if(u==='/api/me')data={accountsEnabled:false,admin:true};
    else if(u==='/api/leagues')data=[];
    else if(u.startsWith('/api/yahoo/roto-rosters'))data=snapshot;
    else if(u.startsWith('/api/setup')&&options.method==='PUT')saves.push(JSON.parse(options.body));
    else if(u.includes('/history')||u.startsWith('/api/mocks'))data=[];
    else if(u.startsWith('/api/nba/schedule')){
      // Mirrors the real route's contract: a team only ever appears with a
      // real, non-empty schedule; one ESPN can't resolve is simply absent
      // (the real route errors rather than returning an empty array for it).
      const teams=new URL(u,'https://example.test/').searchParams.get('teams').split(',');
      data={teams:Object.fromEntries(teams.filter(t=>nbaSchedules&&nbaSchedules[t]?.length).map(t=>[t,nbaSchedules[t]]))};
    }
    else if(u.startsWith('/api/nhl/team-schedule')){
      const teams=new URL(u,'https://example.test/').searchParams.get('teams').split(',');
      data={teams:Object.fromEntries(teams.filter(t=>nhlTeamSchedules&&nhlTeamSchedules[t]?.length).map(t=>[t,nhlTeamSchedules[t]]))};
    }
    else if(u.startsWith('/api/injuries'))data=espnInjuriesStub&&new URL(u,'https://example.test/').searchParams.get('sport')==='nba'?espnInjuriesStub:{players:[]};
    return {ok:true,status:200,json:async()=>data,text:async()=>JSON.stringify(data)};
  };
  w.addEventListener('error',e=>errors.push(e.message));
}});
await new Promise(r=>setTimeout(r,600));
const w=dom.window,ev=s=>w.eval(s);
ev('applyLeagueProfile("game-of-zones-2026")');
await new Promise(r=>setTimeout(r,50));
assert.equal(w.document.querySelector('#rotoForecastCard').style.display,'');
assert.equal(w.document.querySelectorAll('#rotoStandingsTable [data-roto-team]').length,6);
assert.match(w.document.querySelector('#rotoForecastStatus').textContent,/Incomplete rosters/);

// Clicking a category header re-sorts the standings rows by it, best first,
// so "where do I rank in PTS" is just reading down to your own row.
assert.equal(w.document.querySelector('#rotoStandingsTable [data-sort="points"]').classList.contains('active'),true);
const expectedPtsOrder=JSON.parse(ev('JSON.stringify(ROTO_LAST_MODEL.standings.slice().sort((a,b)=>(b.values.PTS??-Infinity)-(a.values.PTS??-Infinity)).map(t=>t.id))'));
w.document.querySelector('#rotoStandingsTable [data-sort="cat:PTS"]').click();
const actualPtsOrder=[...w.document.querySelectorAll('#rotoStandingsTable [data-roto-team]')].map(tr=>String(tr.dataset.rotoTeam));
assert.deepEqual(actualPtsOrder,expectedPtsOrder);
assert.equal(w.document.querySelector('#rotoStandingsTable [data-sort="cat:PTS"]').classList.contains('active'),true);
assert.equal(w.document.querySelector('#rotoStandingsTable [data-sort="points"]').classList.contains('active'),false);
w.document.querySelector('#rotoStandingsTable [data-sort="points"]').click();
const expectedPointsOrder=JSON.parse(ev('JSON.stringify(ROTO_LAST_MODEL.standings.map(t=>t.id))'));
assert.deepEqual([...w.document.querySelectorAll('#rotoStandingsTable [data-roto-team]')].map(tr=>String(tr.dataset.rotoTeam)),expectedPointsOrder);

// No team here -- mine or a rival's -- can ever be credited with more games
// than its own roster slots can hold: Unfilled must never go negative, and
// a rival's own season-long slot capacity is visible right in the standings
// table (next to Unfilled) so that's checkable for any rival at a glance,
// not just by switching the single-team selector to look at it alone.
for(const t of JSON.parse(ev('JSON.stringify(ROTO_LAST_MODEL.standings)')))assert.ok(t.unfilled>=-0.01,`${t.name} unfilled games went negative: ${t.unfilled}`);
const rivalId=JSON.parse(ev('JSON.stringify(ROTO_LAST_MODEL.standings.find(t=>!t.mine).id)'));
const rivalCapacity=ev(`ROTO_LAST_MODEL.teams.find(t=>t.id===${JSON.stringify(rivalId)}).usage.reduce((s,u)=>s+u.capacity,0)`);
const rivalCell=w.document.querySelector(`#rotoStandingsTable [data-roto-team="${rivalId}"]`).children[5];
assert.match(rivalCell.innerHTML,new RegExp(`of ${rivalCapacity.toFixed(1)} GP cap`));
assert.match(w.document.querySelectorAll('#rotoStandingsTable th')[5].title,/no team is ever credited with more games than its own roster slots can hold/);

// Distance from competition: pure series math first -- a tied leader has
// nothing "ahead" of it, and a category where fewer than two teams have a
// real value renders as an explicit empty track rather than crashing.
const [ptsSeries,ftSeries]=JSON.parse(ev(`JSON.stringify(rotoDistanceSeries(
  [{id:'b',name:'B',mine:false,values:{PTS:9,'FT%':null},points:9},
   {id:'a',name:'A',mine:true,values:{PTS:10,'FT%':.8},points:10},
   {id:'c',name:'C',mine:false,values:{PTS:10,'FT%':null},points:10},
   {id:'d',name:'D',mine:false,values:{PTS:7,'FT%':null},points:7}],
  [{key:'PTS'},{key:'FT%'}],'a'))`));
assert.equal(ptsSeries.mine.value,10);
assert.equal(ptsSeries.ahead,null,'nothing is ahead of a tied leader');
assert.equal(ptsSeries.behind.id,'b');
assert.deepEqual(ptsSeries.tiedWith.map(e=>e.id),['c']);
assert.equal(ftSeries.empty,true,'fewer than two teams with a real value is an explicit empty track, not a crash');

// Same thing wired into the live chart against the real fixture above: one
// track per category plus TOTAL, and "our" marker on every track where we
// actually have a comparable value (derived from the model, since which
// categories clear that bar depends on this fixture's own roster data).
const distModel=JSON.parse(ev('JSON.stringify(ROTO_LAST_MODEL)'));
const myId=distModel.teams.find(t=>t.mine).id,mine=distModel.standings.find(t=>t.id===myId);
const expectedTracks=distModel.categories.length+1;
const expectedMineTracks=[...distModel.categories.map(c=>c.key),'TOTAL'].filter(key=>{
  if(key==='TOTAL')return true;
  return Number.isFinite(mine.values[key])&&distModel.standings.filter(t=>Number.isFinite(t.values[key])).length>=2;
}).length;
assert.equal(w.document.querySelectorAll('#rotoDistChart .roto-dist-track').length,expectedTracks);
assert.equal(w.document.querySelectorAll('#rotoDistChart .roto-dist-mine').length,expectedMineTracks);
assert.match(w.document.querySelector('#rotoDistStatus').textContent,/Projected full-season standings/);

// "Current" (actual season-to-date) kicks off a live Yahoo standings fetch;
// while it's in flight (and if it never resolves to real data, as here where
// the fetch stub has no /api/roto-current case) it must say so plainly and
// fall back to showing Projection, never relabel projected numbers as actual.
const distMode=w.document.querySelector('#rotoDistMode');
distMode.value='current';distMode.dispatchEvent(new w.Event('change'));
assert.match(w.document.querySelector('#rotoDistStatus').textContent,/Loading live standings/);
assert.equal(w.document.querySelectorAll('#rotoDistChart .roto-dist-track').length,expectedTracks,'falls back to the projection chart rather than an empty one while loading');
await new Promise(r=>setTimeout(r,50));
assert.match(w.document.querySelector('#rotoDistStatus').textContent,/Live standings aren.t available/);
assert.equal(w.document.querySelectorAll('#rotoDistChart .roto-dist-track').length,expectedTracks,'falls back to the projection chart rather than an empty one once unavailable');
distMode.value='projection';distMode.dispatchEvent(new w.Event('change'));
assert.match(w.document.querySelector('#rotoDistStatus').textContent,/Projected full-season standings/);

const beforePicks=ev('JSON.stringify(auctionPicks)');
snapshot={source:'Yahoo current rosters',fetchedAt:'2026-10-31T12:00:00Z',teams:[
  {id:'live-a',name:'My live team',mine:true,players:[{name:'Nikola Jokic',player_key:'n.1',pos:'C'},{name:'Keyonte George',player_key:'n.2',pos:'PG'},{name:'Paul George',player_key:'n.3',pos:'SG/SF',status:'true',injury_status:'Out'}]},
  ...['Stephen Curry','Anthony Davis','Jalen Johnson','Shai Gilgeous-Alexander','Victor Wembanyama'].map((name,i)=>({id:'live-'+i,name:'Fixture '+i,players:[{name,player_key:'f.'+i}]}))]};
await ev('loadRotoYahooRosters()');
assert.equal(ev('ROTO_FORECAST.source'),'yahoo');
assert.equal(ev('JSON.stringify(auctionPicks)'),beforePicks);
assert.match(w.document.querySelector('#rotoForecastStatus').textContent,/Yahoo roster snapshot/);
assert.equal(w.document.querySelectorAll('#rotoPlayerGames tbody tr').length,3);

// Category-fit row color (replaces the old honored-games ratio color
// entirely, 2026-12-25): cross-check against the real engine functions run
// against this exact model, rather than hand-asserting a specific tier --
// which real player is "green" here depends on this fixture's own embedded
// stats and this league's own standings race, not something to hardcode.
const fitCheck=JSON.parse(ev('JSON.stringify(CategoryFit.fitScores(ROTO_LAST_MODEL.teams.find(t=>t.id==="live-a"),ROTO_LAST_MODEL.categories,rotoContestedCategories(ROTO_LAST_MODEL,"live-a")))'));
const fitById=Object.fromEntries(fitCheck.map(f=>[f.playerId,f]));
const tierColor={green:'rgba(34,197,94,.12)',amber:'rgba(245,158,11,.14)',red:'rgba(239,68,68,.14)'};
w.document.querySelectorAll('#rotoPlayerGames tbody tr').forEach(tr=>{
  const id=tr.querySelector('[data-roto-gp]').dataset.rotoGp,fit=fitById[id];
  assert.equal(tr.getAttribute('style'),fit?`background:${tierColor[fit.tier]}`:'',`row color for ${id} must exactly match the independently-recomputed CategoryFit tier`);
});
// The honored-games ratio (roster crowding cutting a plan short) is no
// longer the row color, but it must still be visible -- as a ⚠ flag on
// Counted GP -- for exactly the players the model itself says are cut,
// never more or fewer.
const livePlayers=JSON.parse(ev('JSON.stringify(ROTO_LAST_MODEL.teams.find(t=>t.id==="live-a").players)'));
livePlayers.forEach(p=>{
  const tr=[...w.document.querySelectorAll('#rotoPlayerGames tbody tr')].find(tr=>tr.querySelector('[data-roto-gp]').dataset.rotoGp===p.id);
  const honored=p.games>0.05?p.countedGames/p.games:1;
  assert.equal(tr.textContent.includes('⚠'),honored<0.95,`Counted GP cut-flag mismatch for ${p.id}`);
});
// The contested-categories explainer above the table must list exactly the
// categories rotoContestedCategories() itself picked for this team -- or,
// when none clear the bar, say plainly that color falls back to overall
// value alone, never silently show a stale or empty list.
const contestedCheck=JSON.parse(ev('JSON.stringify(rotoContestedCategories(ROTO_LAST_MODEL,"live-a"))'));
const categories=JSON.parse(ev('JSON.stringify(ROTO_LAST_MODEL.categories)'));
const fitExplainer=w.document.querySelector('#rotoCategoryFit').textContent;
if(contestedCheck.length)contestedCheck.forEach(c=>assert.ok(fitExplainer.includes(categories.find(x=>x.key===c.key)?.label||c.key),`contested category ${c.key} missing from the explainer text`));
else assert.match(fitExplainer,/overall value only/);

// Lineup Budget: a roster-wide "games over/open" total, independent of how
// the allocator split anything across slots or bench fill -- the one number
// that's always exact and explains why one player's edit can stop moving
// Unfilled once the whole roster is over capacity.
const plannedTotal=ev('ROTO_LAST_MODEL.teams.find(t=>t.id==="live-a").players.reduce((s,p)=>s+p.games,0)');
const slotCapacity=ev('ROTO_LAST_MODEL.teams.find(t=>t.id==="live-a").usage.reduce((s,u)=>s+u.capacity,0)');
const budgetText=w.document.querySelector('#rotoGamesBudget').textContent;
const delta=Math.abs(plannedTotal-slotCapacity).toFixed(1);
if(plannedTotal>slotCapacity+0.05){assert.match(budgetText,/games over budget/);assert.ok(budgetText.includes(delta),`expected ${delta} over in "${budgetText}"`);}
else{assert.match(budgetText,/season-long slot capacity still open/);assert.ok(budgetText.includes(delta),`expected ${delta} open in "${budgetText}"`);}

const input=w.document.querySelector('[data-roto-gp="n.2"]');input.value='20';input.dispatchEvent(new w.Event('change'));
assert.equal(ev('ROTO_FORECAST.games["live-a|n.2"]'),20);
await new Promise(r=>setTimeout(r,700));
assert.equal(saves.at(-1).rotoForecast.games['live-a|n.2'],20);
const cfg=ev('getConfig()');assert.equal(cfg.rotoForecast.source,'yahoo');

// Lineup Budget: once a team's real remaining schedule is known, it replaces
// the flat season horizon as the player's cap, and a stale override above
// the new (smaller) cap is clamped down automatically on the very next render
// -- nobody has to notice and fix it by hand as games get played.
// Relative to whenever the test actually runs, not a hardcoded calendar
// date that silently drifts into the past as real time passes (and once
// did: this used literal 2026-12-20..28 dates, which quietly dropped below
// 5 remaining the moment the real date passed 2026-12-20).
const futureDay=n=>{const d=new Date();d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);};
nbaSchedules={UTH:[2,4,6,8,10].map(futureDay)};
ev('NBA_SCHEDULE={}');ev('renderRotoForecast()');
await new Promise(r=>setTimeout(r,50));
assert.equal(ev('ROTO_LAST_MODEL.teams.find(t=>t.id==="live-a").players.find(p=>p.id==="n.2").scheduleCap'),5);
assert.equal(w.document.querySelector('[data-roto-gp="n.2"]').max,'5');
assert.equal(w.document.querySelector('[data-roto-gp="n.2"]').value,'5.0','the stale plan of 20 is clamped to the real 5 remaining in what is actually used and shown');
assert.equal(ev('ROTO_FORECAST.games["live-a|n.2"]'),20,'the original stored intent is left alone -- it is reinterpreted at read time, not overwritten, so it is not lost if the cap ever changes again');
assert.match(w.document.querySelector('#rotoPlayerGames').textContent,/Max/);
// A lower manual plan survives until Max is clicked, which resets to the
// full cap -- the one-click "start him every remaining game" shortcut.
w.document.querySelector('[data-roto-gp="n.2"]').value='2';
w.document.querySelector('[data-roto-gp="n.2"]').dispatchEvent(new w.Event('change'));
assert.equal(ev('ROTO_FORECAST.games["live-a|n.2"]'),2);
w.document.querySelector('[data-roto-max="n.2"]').click();
assert.equal(ev('ROTO_FORECAST.games["live-a|n.2"]'),5);
assert.equal(w.document.querySelector('[data-roto-gp="n.2"]').value,'5.0');

// Waiver testing: the "Favor" dropdown can target a real available player,
// not just someone already on the roster -- benching a rostered player and
// testing an unowned one re-projects the team with that actual add/drop,
// reusing the same allocator every other scenario here already uses.
const planTeam=w.document.querySelector('#rotoPlanTeam');planTeam.value='live-a';planTeam.dispatchEvent(new w.Event('change'));
const swapFrom=w.document.querySelector('#rotoSwapFrom');
swapFrom.value='n.3';swapFrom.dispatchEvent(new w.Event('change'));
const swapTo=w.document.querySelector('#rotoSwapTo');
const wireOpt=[...swapTo.querySelectorAll('optgroup[label="Available (waiver)"] option')].find(o=>o.textContent.startsWith('Luka Doncic'));
assert.ok(wireOpt,'Luka Doncic should appear as a real available (unowned), top-ADP player in this tiny fixture');
swapTo.value=wireOpt.value;swapTo.dispatchEvent(new w.Event('change'));
const swapGames=w.document.querySelector('#rotoSwapGames');swapGames.value='10';swapGames.dispatchEvent(new w.Event('change'));
await new Promise(r=>setTimeout(r,20));
assert.match(w.document.querySelector('#rotoSwapSummary').textContent,/Testing: drop Paul George, add Luka Doncic for 10\.0 games/);
assert.ok([...w.document.querySelectorAll('#rotoSwapTable tbody tr')].length>0,'category delta table renders for a wire-player test');
// The roster-to-roster swap (both already-rostered players) still works
// exactly as before -- the new wire-player path is additive, not a
// replacement for the existing RotoForecast.transfer()-backed behavior.
swapTo.value='n.1';swapTo.dispatchEvent(new w.Event('change'));
await new Promise(r=>setTimeout(r,20));
assert.doesNotMatch(w.document.querySelector('#rotoSwapSummary').textContent,/Testing: drop/,'a roster-to-roster target takes the original transfer() path, not the wire-player one');

// Day-by-day calendar simulation, wired through the real page: once every
// rostered team's real schedule has resolved (all 8 real teams across this
// fixture's 6 teams), the model switches on its own from the season-
// aggregate estimate to the exact calendar simulation -- no separate mode
// for the user to pick.
const calSchedules={
  DEN:[0,2,4,7,9].map(futureDay), UTH:[1,3,5,8,10].map(futureDay), BOS:[0,2,4,7,9].map(futureDay),
  GSW:[0,2,5,8].map(futureDay), WAS:[1,4,6,9].map(futureDay), ATL:[0,3,6,9].map(futureDay),
  OKC:[1,4,7,10].map(futureDay), SAS:[0,3,5,8].map(futureDay)
};
ev(`NBA_SCHEDULE=${JSON.stringify(calSchedules)};renderRotoForecast();`);
await new Promise(r=>setTimeout(r,50));
const calModel=JSON.parse(ev('JSON.stringify(ROTO_LAST_MODEL)'));
assert.equal(calModel.calendarMode,true,'every rostered team\'s schedule has resolved, so calendar mode engages on its own');
assert.equal(w.document.getElementById('rotoBenchCoverageRow').style.display,'none','no probabilistic knob once the exact simulation is running');
assert.match(w.document.querySelector('#rotoForecastMethod').textContent,/Day-by-day calendar simulation/);
// Same invariant the season-aggregate model already guarantees: no team can
// ever be credited with more games than its own roster slots can hold.
for(const t of calModel.standings)assert.ok(t.unfilled>=-0.01,`${t.name} unfilled games went negative in calendar mode: ${t.unfilled}`);
// Every counted game actually sits on one of that player's own real
// scheduled dates -- not just a plausible total, but traceable to the
// specific days the simulation actually used.
const calMine=calModel.teams.find(t=>t.mine);
calMine.players.forEach(p=>assert.ok(p.countedGames<=(p.scheduleDates?.length||0)+1e-6,`${p.name} counted more games than his team has real dates for`));
// The waiver test keeps working once calendar mode is on, and correctly
// defers (rather than silently running with zero games) when the wire
// player's own team schedule hasn't been fetched -- Luka Doncic's team
// (LAL) was never stubbed above, unlike every rostered player's team.
swapTo.value=wireOpt.value;swapTo.dispatchEvent(new w.Event('change'));
await new Promise(r=>setTimeout(r,50));
assert.match(w.document.querySelector('#rotoSwapSummary').textContent,/LAL.s schedule/,'defers rather than silently running the simulation with zero games for an unresolved team');

// Quantified injury estimate: ESPN's own injuries feed, matched by name
// (normName handles spelling drift) against the real scheduled dates
// already resolved above for BOS (Paul George's own team). Resetting
// ESPN_INJURIES forces a fresh fetch -- it was already attempted (and came
// back empty) on the very first render, long before this stub was set.
espnInjuriesStub={players:[{name:'Paul George',team:'Boston Celtics',status:'Out',fantasyStatus:'OUT',returnDate:futureDay(4),comment:'Left knee soreness.'}]};
ev('ESPN_INJURIES={};renderRotoForecast();');
await new Promise(r=>setTimeout(r,50));
const rowFor=id=>[...w.document.querySelectorAll('#rotoPlayerGames tbody tr')].find(tr=>tr.querySelector('[data-roto-gp]').dataset.rotoGp===id);
const pgRow=rowFor('n.3');
// BOS's stubbed dates above are futureDay(0,2,4,7,9) -- exactly 2 (day 0
// and day 2) fall strictly before the stubbed returnDate of day 4.
assert.ok(pgRow.textContent.includes(`≈2 missed by ${futureDay(4)}`),`expected the injury badge text in "${pgRow.textContent}"`);
assert.match(pgRow.textContent,/Out/,'the real injury_status is shown');
assert.doesNotMatch(pgRow.textContent,/\btrue\b/,'the row\'s corrupted status field ("true", simulating the is_keeper-flag collision) is never shown as the player\'s own status');
const badgeTitle=pgRow.querySelector('.val-bad').title;
assert.match(badgeTitle,/editorial estimate/,'the tooltip is honest that this is ESPN\'s own estimate, not a medical one');
assert.match(badgeTitle,/Left knee soreness/,'ESPN\'s own short comment is surfaced for context');
// A healthy player (no status at all) never gets an injury lookup
// attempted, even though matching is purely by name -- avoids a
// coincidental false match on an unrelated retired or same-named player.
assert.doesNotMatch(rowFor('n.1').textContent,/missed by/,'Jokic has no status, so no injury badge is ever shown for him');

// Weekly-lineup roto (Fantrax: one lineup locked per Monday-Sunday period,
// no shared season-long games budget -- user correction, 2026-12-15). Real
// league, real roster names (trax50-nba-classic-12's own myRosterNames),
// a synthetic-but-real schedule for two of them so the weeks-based math is
// hand-verifiable, and the rest left unresolved to exercise the same
// games-unit fallback the daily model already uses.
ev('applyLeagueProfile("trax50-nba-classic-12")');
await new Promise(r=>setTimeout(r,100));
assert.equal(ev('ROTO_FORECAST.yahoo'),undefined,'a fresh league switch starts with no leftover scenario');
const weeklySnapshot={source:'test',fetchedAt:'2026-12-15T00:00:00Z',teams:[
  {id:'weekly-mine',name:'My weekly team',mine:true,players:[
    {name:'Jayson Tatum',player_key:'w.1'},{name:'Karl-Anthony Towns',player_key:'w.2'},
    {name:'LaMelo Ball',player_key:'w.3'},{name:'James Harden',player_key:'w.4'},{name:'Pascal Siakam',player_key:'w.5'}]},
  {id:'weekly-rival',name:'Weekly rival',players:[{name:'Stephen Curry',player_key:'w.6'}]}]};
ev(`ROTO_FORECAST.yahoo=${JSON.stringify(weeklySnapshot)};ROTO_FORECAST.source='yahoo';`);
// 11 real game dates for BOS (Tatum) over 4 real calendar weeks -- any week
// containing at least one of those dates counts, so this is deliberately
// uneven (3,3,4,1) rather than a clean round number, the same way an NBA
// team's actual week-to-week game count usually is.
const mon=(d)=>{const x=new Date(d);x.setUTCDate(x.getUTCDate()+((8-x.getUTCDay())%7||7));return x;};
const w1=mon(new Date());
const addDays=(base,n)=>{const d=new Date(base);d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);};
nbaSchedules={BOS:[0,2,4, 7,9,11, 14,16,18,20, 28].map(n=>addDays(w1,n))};
ev('NBA_SCHEDULE={};renderRotoForecast()');
await new Promise(r=>setTimeout(r,250));
const weeklyModel=JSON.parse(ev('JSON.stringify(ROTO_LAST_MODEL)'));
assert.equal(weeklyModel.weekly,true);
assert.equal(w.document.getElementById('rotoBenchCoverageRow').style.display,'none','no probabilistic setting for a format with no probability to tune');
assert.deepEqual([...w.document.querySelectorAll('#rotoPlayerGames thead th')].map(th=>th.textContent),
  ['Player','Weeks remaining','Planned weeks','Counted GP','Bench fill GP','Position allocation']);
const tatum=weeklyModel.teams.find(t=>t.mine).players.find(p=>p.name==='Jayson Tatum');
assert.equal(tatum.weeksRemaining,4,'4 distinct Monday-Sunday weeks contain a BOS game');
assert.ok(Math.abs(tatum.gamesPerWeek-11/4)<1e-9);
assert.equal(tatum.plannedWeeks,4,'unset defaults to every remaining week, not a market-priority fraction');
assert.ok(Math.abs(tatum.games-11)<1e-9,'4 planned weeks at 11 total games means his full schedule counts');
const kat=weeklyModel.teams.find(t=>t.mine).players.find(p=>p.name==='Karl-Anthony Towns');
assert.equal(kat.weeksRemaining,null,'schedule not provided for this team');
assert.equal(kat.games,kat.sourceGames,'falls back to the flat games-unit model exactly like the daily case, not a misleading zero');
const katInput=[...w.document.querySelectorAll('[data-roto-gp]')].find(i=>i.dataset.rotoGp==='w.2');
assert.equal(Number(katInput.value),kat.sourceGames,'the fallback row shows real games, never "0 weeks planned"');
// A manual plan of fewer weeks scales games down proportionally; Max resets
// to every remaining week -- the exact weeks-unit equivalents of the daily
// model's Planned-starts input and Max button.
const tatumInput=[...w.document.querySelectorAll('[data-roto-gp]')].find(i=>i.dataset.rotoGp==='w.1');
tatumInput.value='2';tatumInput.dispatchEvent(new w.Event('change'));
assert.equal(ev('ROTO_FORECAST.weeks["weekly-mine|w.1"]'),2);
assert.equal(ev('ROTO_FORECAST.games'),undefined,'weeks and games use separate storage -- the units never mix');
const tatumAfter=JSON.parse(ev('JSON.stringify(ROTO_LAST_MODEL)')).teams.find(t=>t.mine).players.find(p=>p.name==='Jayson Tatum');
assert.ok(Math.abs(tatumAfter.games-2*(11/4))<1e-9,'2 planned weeks at ~2.75 games/week');
w.document.querySelector('[data-roto-max="w.1"]').click();
assert.equal(ev('ROTO_FORECAST.weeks["weekly-mine|w.1"]'),4);

ev('applyLeagueProfile("yahoo-nhl-public-roto")');
assert.equal(ev('ROTO_FORECAST.source'),undefined,'league switches isolate scenarios');
assert.equal(w.document.querySelector('#rotoForecastCard').style.display,'');
assert.equal(w.document.querySelectorAll('#rotoStandingsTable [data-roto-team]').length,12);
// NHL Lineup Budget: the same schedule-driven games cap NBA already has, now
// that /api/nhl/team-schedule exists -- real players, real team codes, one
// with a stubbed schedule and one without, exercising both the resolved-cap
// and the unknown-schedule-fallback paths exactly like NBA's own test above.
const nhlSnapshot={source:'test',fetchedAt:'2026-12-15T00:00:00Z',teams:[
  {id:'nhl-mine',name:'My NHL team',mine:true,players:[{name:'Connor McDavid',player_key:'h.1'},{name:'Cale Makar',player_key:'h.2'}]},
  {id:'nhl-rival',name:'NHL rival',players:[{name:'Nathan MacKinnon',player_key:'h.3'}]}]};
ev(`ROTO_FORECAST.yahoo=${JSON.stringify(nhlSnapshot)};ROTO_FORECAST.source='yahoo';`);
nhlTeamSchedules={EDM:[1,3,5,7,9].map(futureDay)};
ev('NHL_TEAM_SCHEDULE={};renderRotoForecast()');
await new Promise(r=>setTimeout(r,50));
const nhlModel=JSON.parse(ev('JSON.stringify(ROTO_LAST_MODEL)'));
const mcdavid=nhlModel.teams.find(t=>t.mine).players.find(p=>p.name==='Connor McDavid');
assert.equal(mcdavid.scheduleCap,5,'EDM has 5 stubbed games remaining');
assert.equal(w.document.querySelector('[data-roto-gp="h.1"]').max,'5');
const makar=nhlModel.teams.find(t=>t.mine).players.find(p=>p.name==='Cale Makar');
assert.equal(makar.scheduleCap,null,'COL schedule was never stubbed -- falls back to the flat season horizon, not zero');
assert.equal(w.document.querySelector('[data-roto-gp="h.2"]').max,String(nhlModel.horizon),'falls back to the flat season horizon, same as NBA does');
assert.ok(w.document.querySelector('#rotoWeeklyNoteText').textContent.includes('My NHL team'),'weekly progression note renders for NHL roto');
assert.equal(w.document.querySelectorAll('#rotoNormalizedTable tbody tr').length,nhlModel.categories.length);
assert.equal(w.document.querySelectorAll('#rotoFillerTargetTable tbody tr').length,nhlModel.categories.length);
ev('applyLeagueProfile("yahoo-nba-public-cat")');
assert.equal(w.document.querySelector('#rotoForecastCard').style.display,'none','H2H is not mislabeled roto');
await new Promise(r=>setTimeout(r,800));
assert.deepEqual(errors,[]);
dom.window.close();
console.log('Roto forecast: legal allocation, replacement limits, pooled ratios, ties, full category scoring, scenarios, Yahoo isolation, persistence and NBA/NHL UI passed.');
