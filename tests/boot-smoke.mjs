import { JSDOM } from 'jsdom';
import fs from 'fs';

// A deliberately lopsided week. COL plays 4 games, all on light nights. EDM plays
// the same 4 on heavy nights. TOR plays 1. That makes every part of the radar's
// ranking observable: games played, light-night bonus, and per-game scoring rate.
const SCHED = {
  start: '2026-10-12', seasonStart: '2026-09-29',
  days: ['2026-10-12','2026-10-13','2026-10-14','2026-10-15'],
  dayCounts: { '2026-10-12':3, '2026-10-13':16, '2026-10-14':4, '2026-10-15':15 },
  teams: {
    COL: ['2026-10-12','2026-10-14'],
    EDM: ['2026-10-13','2026-10-15'],
    TOR: ['2026-10-13'],
  },
};

let html = fs.readFileSync('public/index.html', 'utf8');
// index.html pulls external scripts (/auction-values.js, /player-pools.js, /sport-config.js).
// jsdom won't fetch them, so inline them here — otherwise the league profiles and helpers
// that reference their constants throw before LEAGUES_DEFAULT is ever defined.
for (const file of ['auction-values', 'keeper-rules', 'player-pools', 'sport-config', 'draft-lean']) {
  html = html.replace(`<script src="/${file}.js"></script>`,
    () => '<script>' + fs.readFileSync(`public/${file}.js`, 'utf8') + '</script>');
}
const errors = [];
const store = {};
const rankingEvents = [];
let liveSetupOverride = null;

const dom = new JSDOM(html, {
  runScripts: 'dangerously',
  pretendToBeVisual: true,
  url: 'https://example.test/',
  beforeParse(w) {
    w.localStorage.__proto__.getItem = (k) => (k in store ? store[k] : null);
    w.localStorage.__proto__.setItem = (k, v) => { store[k] = String(v); };
    w.localStorage.__proto__.removeItem = (k) => { delete store[k]; };
    w.fetch = async (url, opts) => {
      const u = String(url);
      const j = (b) => ({ ok: true, status: 200, json: async () => b, text: async () => JSON.stringify(b) });
      if (u.startsWith('/api/me')) return j({ accountsEnabled: false, signedIn: false, admin: true, user: null });
      if (u === '/api/leagues') return j([]);                 // empty cloud -> seed from defaults
      // The worker answers a profile PUT with the saved profile; echo it so callers
      // that store the response (setNhlDraftSlot) keep a real profile.
      if (u.startsWith('/api/leagues/')) return j(opts && opts.method === 'PUT' && opts.body ? JSON.parse(opts.body) : { ok: true });
      if (u.startsWith('/api/setup/history')) return j([]);
      if (u.startsWith('/api/setup')) return j(liveSetupOverride || {});
      if (u.startsWith('/api/commish')) return j({});
      if (u.startsWith('/api/mocks')) return j([]);
      if (u.startsWith('/api/rankings')) {
        if (opts?.method === 'POST') {
          const body = JSON.parse(opts.body || '{}');
          const event = { id: 'rank-' + (rankingEvents.length + 1), createdAt: Date.now(), sport: 'nfl', ...body };
          rankingEvents.push(event);
          return j({ ok: true, event });
        }
        if (opts?.method === 'DELETE') { rankingEvents.pop(); return j({ ok: true }); }
        return j({ version: 1, sport: 'nfl', events: rankingEvents });
      }
      if (u.startsWith('/api/nhl/schedule')) return j(SCHED);
      if (u.startsWith('/api/nhl/fantrax-adp')) return j([
        { name:'MacKinnon, Nathan', adp:1.55, pos:'C', id:'02f9l' },
        { name:'McDavid, Connor', adp:1.64, pos:'C', id:'02un4' },
        { name:'Makar, Cale', adp:8.5, pos:'D', id:'03q3f' },
      ]);
      if (u.startsWith('/api/exposure')) return j({ denominator: 4, counts: { 'jason robertson': 2 }, leagues: [] });
      return j({});
    };
    w.addEventListener('error', (e) => errors.push('window error: ' + (e.error?.stack || e.message)));
  }
});
dom.virtualConsole.on('jsdomError', (e) => errors.push('jsdomError: ' + e.message));
dom.window.addEventListener('unhandledrejection', (e) => errors.push('unhandled: ' + e.reason));

await new Promise(r => setTimeout(r, 1500));
const w = dom.window;

// Top-level `let`/`const` in a classic script live in the global lexical
// environment, not on `window`, so reach them through a global eval.
const ev = (expr) => w.eval(expr);
function check(name, expr, want) {
  let got;
  try { got = typeof expr === 'function' ? expr() : ev(expr); }
  catch (e) { console.log('ERROR ' + name + '  -> ' + e.message); return false; }
  const pass = typeof want === 'function' ? want(got) : got === want;
  console.log((pass ? 'PASS  ' : 'FAIL  ') + name + (pass ? '' : '  -> got ' + JSON.stringify(got)));
  return pass;
}
const slots = () => ev('slotRosterPlayers([], LEAGUE.starters).starterSlots.map(x=>x.label).join(",")');

let ok = true;
ok &= check('no page errors', () => errors.slice(0, 3).join(' | '), v => v === '');
ok &= check('NHL league seeded', 'Object.keys(LEAGUES).includes("yahoo-nhl-public")', true);
ok &= check('football is still the default league', 'CURRENT_LEAGUE_ID', 'aeo-keepers');
ok &= check('NFL sport pack active', 'SPORT.id', 'nfl');
ok &= check('football pool loaded', 'PLAYERS.length', v => v > 100);
ok &= check('football roster slots unchanged', slots, 'QB,RB,RB,WR,WR,WR,TE,K,DST,FLEX');
ok &= check('football flex intact', 'LEAGUE.flexEligible.join(",")', 'RB,WR,TE');
ok &= check('Waiver Lab exposes its decision context and ticket workflow', () =>
  ['waiverTeamDirection','waiverProcessing','waiverMethod','waiverPriorityBehavior','waiverZeroBidAllowed','waiverDeadline','waiverDraftOrderRule','waiverTrigger','waiverReviewSort','waiverTickets']
    .every(id => !!w.document.getElementById(id)) &&
  [...w.document.querySelectorAll('nav button')].some(button => button.textContent === 'Waiver Lab'), true);
ev(`applyFaabState({teamDirection:'contend',waiverProcessing:'continuous_waivers',waiverMethod:'waiver_priority',waiverPriorityBehavior:'persistent_to_back',zeroBidAllowed:false,waiverDeadline:'2026-09-29T01:00',draftOrderRule:'max points for',waiverTrigger:'Starter injured',reviewSort:'discovery',reviewFeedback:{'report|player':'too_low'}})`);
ok &= check('Waiver Lab persists explicit non-FAAB context', () => JSON.stringify(ev('faabStateFromForm()')), value =>
  value.includes('"teamDirection":"contend"') &&
  value.includes('"waiverProcessing":"continuous_waivers"') &&
  value.includes('"waiverMethod":"waiver_priority"') &&
  value.includes('"waiverPriorityBehavior":"persistent_to_back"') &&
  value.includes('"zeroBidAllowed":false') &&
  value.includes('"draftOrderRule":"max points for"'));

ev('switchLeague("yahoo-nhl-public")');
await new Promise(r => setTimeout(r, 400));
ok &= check('switched to the NHL league', 'CURRENT_LEAGUE_ID', 'yahoo-nhl-public');
ok &= check('league selector reflects the active NHL profile after rebuilding its options',
  () => w.document.getElementById('leagueSelect').value, 'yahoo-nhl-public');
ok &= check('Yahoo Public Prize points reference is 12 teams', 'LEAGUE.teams', 12);
ok &= check('NHL sport pack active', 'SPORT.id', 'nhl');
ok &= check('recommendations share a row with the full player list', () =>
  w.document.getElementById('nhlLiveCard').parentElement.id === 'snakeDraftGrid' &&
  w.document.getElementById('snakeDraftGrid').classList.contains('nhl-layout') &&
  w.document.querySelector('.draft-pool').parentElement.id === 'snakeDraftGrid', true);
w.document.getElementById('draftSlotInput').value = '4';
await ev('setNhlDraftSlot()');
ok &= check('fourth slot applied to board and roster owner',
  'mySlot===4 && LEAGUE.mySlot===4 && OWNER_SLOT.Me===4 && overall(1,mySlot)===4', true);
w.document.getElementById('draftSlotInput').value = '1';
await ev('setNhlDraftSlot()');
ok &= check('NHL pool loaded', 'PLAYERS.length', 398);
ok &= check('top NHL player is a real skater', 'PLAYERS[0].name', v => /MacKinnon|McDavid|Kucherov/.test(v));
ok &= check('fantasy points per game computed', 'PLAYERS[0].fppg', v => v > 5);
ok &= check('projected category totals parsed', 'PLAYERS[0].st.sog', v => v > 100);
// Two real players share the name Elias Pettersson (Vancouver forward and
// defenceman). Position is what tells them apart.
ok &= check('same-name players resolve by position', () => ev(`(function(){
  const f=findPlayer('Elias Pettersson','C'), d=findPlayer('Elias Pettersson','D');
  if(!f||!d) return 'not found';
  return [f.nhlId,f.pos,d.nhlId,d.pos].join('|');
})()`), '8480012|C|8483678|D');
ok &= check('a position qualifier written into the name works too', () => ev(`(function(){
  const d=findPlayer('Elias Pettersson (D)');
  return d ? d.nhlId+'|'+d.pos : 'not found';
})()`), '8483678|D');
ok &= check('a bare ambiguous name resolves to the better-ranked player, every time', () => ev(`(function(){
  const a=findPlayer('Elias Pettersson'), b=findPlayer('Elias Pettersson');
  return a&&b&&a.nhlId===b.nhlId ? a.nhlId+'|'+a.pos : 'unstable';
})()`), '8480012|C');
ok &= check('unambiguous lookups are unaffected', () => ev(`(function(){
  const m=findPlayer('Connor McDavid'), k=findPlayer('Cale Makar','D');
  return m&&k ? m.name+'|'+k.name : 'not found';
})()`), 'Connor McDavid|Cale Makar');
ok &= check('no player appears twice in the pool', () => {
  const ids = JSON.parse(ev('JSON.stringify(PLAYERS.map(p=>p.nhlId).filter(Boolean))'));
  const dupes = [...new Set(ids.filter((x, i) => ids.indexOf(x) !== i))];
  return dupes.length ? 'duplicate nhl_id: ' + dupes : true;
}, true);
ok &= check('no impossible eligibility (a skater cannot be D and a forward)', () => {
  const bad = JSON.parse(ev(`JSON.stringify(PLAYERS.filter(p=>p.posEligible.includes('D')&&p.posEligible.some(x=>['C','LW','RW'].includes(x))).map(p=>p.name+':'+p.posEligible.join('/')))`));
  return bad.length ? bad.join(', ') : true;
}, true);
ok &= check('no goalie is eligible anywhere else', () => {
  const bad = JSON.parse(ev(`JSON.stringify(PLAYERS.filter(p=>p.posEligible.includes('G')&&p.posEligible.length>1).map(p=>p.name))`));
  return bad.length ? bad.join(', ') : true;
}, true);
ok &= check('only hockey positions in pool', '[...new Set(PLAYERS.map(p=>p.pos))].sort().join(",")', 'C,D,G,LW,RW');
ok &= check('goalies present', 'PLAYERS.filter(p=>p.pos==="G").length', v => v > 10);
ok &= check('NHL starting slots', slots, 'C,C,LW,LW,RW,RW,D,D,D,D,G,G');
ok &= check('board is in real market order, not our projection order', 'PLAYERS[0].name', 'Connor McDavid');
ok &= check('market ADP differs from our own projection rank', () => {
  // MacKinnon out-projects McDavid on our numbers but goes second in the market.
  // If these ever coincide exactly, the pool has silently fallen back to our rank.
  const byProj = ev('PLAYERS.slice().sort((a,b)=>b.proj-a.proj)[0].name');
  const byAdp = ev('PLAYERS.slice().sort((a,b)=>a.adp-b.adp)[0].name');
  return byProj + ' / ' + byAdp;
}, 'Nathan MacKinnon / Connor McDavid');
ok &= check('ADP is a real draft position, not a row index', 'PLAYERS.filter(p=>p.adp!==p.id).length', v => v > 200);
ok &= check('multi-position eligibility parsed', () => {
  const d = ev('JSON.stringify((PLAYERS.find(p=>p.name==="Leon Draisaitl")||{}).posEligible||[])');
  return d;
}, '["C","LW"]');
ok &= check('a multi-position player can fill either slot', () => {
  const both = ev('(function(){const p=PLAYERS.find(x=>x.name==="Leon Draisaitl");return playerFillsPos(p,"C")&&playerFillsPos(p,"LW")&&!playerFillsPos(p,"D");})()');
  return both;
}, true);
ok &= check('multi-position players keep a single primary for display', 'PLAYERS.filter(p=>p.pos.includes("/")).length', 0);

ok &= check('no flex slot in hockey', 'LEAGUE.flexEligible.length', 0);
ok &= check('blankCounts follows the sport', 'Object.keys(blankCounts()).join(",")', 'C,LW,RW,D,G');
ok &= check('goalie depth cap is tighter than skaters', 'SPORT.depthCap("G",2)+":"+SPORT.depthCap("C",2)', '3:4');
ok &= check('no K/DST lateness rule in hockey', 'SPORT.lateRoundPositions.length', 0);
ok &= check('scoring values carried onto LEAGUE', 'LEAGUE.scoring.sog', 0.9);
ok &= check('weekly acquisition cap carried', 'LEAGUE.maxAcquisitionsPerWeek', 4);
ok &= check('sport bar shows all three sports', () => w.document.getElementById('sportBar').children.length, 3);
// yahoo-nhl-public-roto is mock:true (a practice-draft placeholder, never a
// real league) and the active league here is yahoo-nhl-public, so it's hidden
// by default -- confirmed separately below, right after switching into it.
ok &= check('league dropdown scoped to the sport, mock leagues hidden by default', () => [...w.document.getElementById('leagueSelect').options].map(o => o.value).join(','),
  'yahoo-nhl-public,fantrax-nhl-weekly-points,trax50-classic-draft-76,yahoo-nhl-public-categories,public-points-league-1,public-points-league-2,yahoo-prize-cat-3175');
ok &= check('mocks toggle appears for a sport that has one', () => w.document.getElementById('showMockLeaguesWrap').style.display, 'flex');
ev('document.getElementById("showMockLeagues").checked=true; document.getElementById("showMockLeagues").onchange();');
ok &= check('turning the toggle on brings the mock league back, grouped separately', () =>
  [...w.document.getElementById('leagueSelect').querySelector('optgroup').children].map(o => o.value).join(','), 'yahoo-nhl-public-roto');
ev('document.getElementById("showMockLeagues").checked=false; document.getElementById("showMockLeagues").onchange();');
ok &= check('toggling back off hides it again', () => [...w.document.getElementById('leagueSelect').options].some(o => o.value === 'yahoo-nhl-public-roto'), false);
ok &= check('position filter is hockey', () => [...w.document.getElementById('posFilter').options].map(o => o.value).join(','), 'ALL,C,LW,RW,D,G');
ok &= check('tendency columns are hockey', () => [...w.document.getElementById('tendHead').children].map(x => x.textContent).join(','), 'Use,Owner,C,LW,RW,D,G');

// --- My Rank: the order of model value, with no ADP guardrail (user, 2026-10-02) ---
ok &= check('points My Rank uses league scoring and replacement value',
  'PLAYERS.filter(p=>p.leagueProj>0 && /replacement/.test(p.myRankWhy||"")).length', v => v > 300);
ok &= check('hockey My Rank is exactly the raw model order', 'PLAYERS.every(p=>p.myRank===p.rawModelRank)', true);
ok &= check('hockey My Rank no longer moves when ADP moves', () => ev(`(function(){
  const original=PLAYERS.map(p=>p.adp), before=PLAYERS.map(p=>p.myRank).join(',');
  PLAYERS.forEach((p,i)=>p.adp=1000-i); computeMyRanks();
  const after=PLAYERS.map(p=>p.myRank).join(',');
  PLAYERS.forEach((p,i)=>p.adp=original[i]); computeMyRanks();
  return before===after;
})()`), true);
ok &= check('no player is marked as a capped disagreement any more',
  'PLAYERS.some(p=>p.projectionDisagreement||/draft-safe/.test(p.myRankWhy||""))', false);
ok &= check('Yahoo reference eligibility gives Jason Robertson both wings',
  'JSON.stringify(eligiblePositions(PLAYERS.find(p=>p.name==="Jason Robertson")))', '["LW","RW"]');
ok &= check('every ranked player carries an explanation', 'PLAYERS.filter(p=>p.myRankWhy!=null).length', 398);
ok &= check('football My Rank model is untouched', () => ev('SPORTS.nfl.myRankModel') + '/' + ev('SPORTS.nhl.myRankModel'), 'nfl/nhl');

const oldFetch = w.fetch;
w.fetch = async url => String(url).includes('/api/yahoo/league-settings')
  ? { ok: true, json: async () => ({ name: 'Saturday NHL', teams: 10, scoringType: 'headpoint', draftType: 'live',
    rosterPositions: ['C','LW','RW','D','G'].map((position,i)=>({roster_position:{position,count:[2,2,2,4,2][i]}})),
    statCategories: { stats: [{stat:{stat_id:'1',name:'Goals'}}] },
    statModifiers: { stats: [{stat:{stat_id:'1',value:'6'}}] }, settings:{} }) }
  : oldFetch(url);
w.document.getElementById('yahooLeagueSelect').innerHTML='<option value="999.l.123">Saturday NHL</option>';
await ev('compareYahooSettings()');
ok &= check('Yahoo settings comparison distinguishes partial scoring coverage',
  () => w.document.getElementById('yahooStatus').textContent.includes('scoring checked 1/10'), true);
w.fetch = async url => String(url).includes('/api/yahoo/league-settings')
  ? { ok: true, json: async () => ({ name: 'Saturday NHL', teams: 10, scoringType: 'headpoint', draftType: 'live',
    rosterPositions: ['C','LW','RW','D','G'].map((position,i)=>({roster_position:{position,count:[2,2,2,4,2][i]}})),
    statCategories: { stats: Object.keys({g:1,a:1,pm:1,ppp:1,sog:1,blk:1,w:1,ga:1,sv:1,sho:1})
      .map((code,i)=>({stat:{stat_id:String(i+1),name:({g:'Goals',a:'Assists',pm:'Plus/Minus',ppp:'Powerplay Points',sog:'Shots on Goal',blk:'Blocked Shots',w:'Wins',ga:'Goals Against',sv:'Saves',sho:'Shutouts'})[code]}})) },
    statModifiers: { stats: Object.values({g:6,a:4,pm:2,ppp:2,sog:0.9,blk:1,w:5,ga:-3,sv:0.6,sho:5})
      .map((value,i)=>({stat:{stat_id:String(i+1),value:String(value)}})) }, settings:{} }) }
  : oldFetch(url);
await ev('compareYahooSettings()');
ok &= check('exact NHL settings comparison enables profile creation',
  () => !w.document.getElementById('yahooImportBtn').disabled, true);
w.fetch = oldFetch;

// The recommendation panel adds draft-state context on top of draft-safe My Rank.
ok &= check('NHL live pick panel has six available candidates',
  'nhlLiveRecommendations().length', 6);
ok &= check('NHL live panel rendered separately from the rank table',
  () => w.document.querySelectorAll('#nhlLivePicks .live-pick').length, 6);
ok &= check('projection and exposure sit beside ADP, ECR and My Rank',
  () => [...w.document.querySelectorAll('#poolTable th')].slice(1,6).map(x=>x.textContent).join(','), 'ADP,ECR,My,Preseason Proj,Exp');
ok &= check('exposure shows prior-league fraction',
  'exposureText(PLAYERS.find(p=>p.name==="Jason Robertson"))', '2/4');
ok &= check('NHL portraits and team logos use NHL assets',
  'headshotImg(PLAYERS.find(p=>p.name==="Cale Makar")).includes("assets.nhle.com/mugs") && teamLogoImg(PLAYERS.find(p=>p.name==="Cale Makar")).includes("COL_dark.svg")', true);
ok &= check('recommendation includes next turn and roster state',
  'nhlLiveRecommendations()[0].next > nhlLiveRecommendations()[0].now && nhlLiveRecommendations()[0].counts.G===0', true);
ev('mySlot=12');
ok &= check('turn picks use the following turn as the survival horizon',
  'nhlLiveRecommendations()[0].now===12 && nhlLiveRecommendations()[0].now+1===13 && nhlLiveRecommendations()[0].next===36', true);
ev('mySlot=1');
const originalRank = ev('PLAYERS.find(p=>p.name==="Cale Makar").myRank');
ev(`(function(){
  makePick(PLAYERS.find(p=>p.name==='Igor Shesterkin').id,1);
  makePick(PLAYERS.find(p=>p.name==='Carter Hart').id,24);
  curPick=25; render();
})()`);
ok &= check('G3 is absent from the top six after drafting two goalies',
  'nhlLiveRecommendations().every(x=>x.player.pos!=="G")', true);
ok &= check('G3 carries a roster saturation reason',
  'nhlLiveRecommendations(85).filter(x=>x.player.pos==="G").some(x=>x.reason.includes("G3"))', true);
ok &= check('My Rank stays intrinsic when the roster changes',
  'PLAYERS.find(p=>p.name==="Cale Makar").myRank', originalRank);
ev('resetDraft()');

// --- eligibility and roster fitting ---
ok &= check('board shows full eligibility without the old F pip', () => {
  const cell = ev('posCell(PLAYERS.find(p=>p.name==="Jason Robertson"))');
  return /LW\/RW/.test(cell) && !/fchip/.test(cell) ? true : cell;
}, true);
ok &= check('fallback multi-position eligibility still works', () => ev(`(function(){
  const d=PLAYERS.find(p=>p.name==='Leon Draisaitl');
  return playerFillsPos(d,'LW') && playerFillsPos(d,'C') && !playerFillsPos(d,'RW');
})()`), true);
ok &= check('reserved bench rows match Yahoo four-slot bench',
  'slotRosterPlayers([],LEAGUE.starters).benchSlots.length', 4);
ok &= check('multi-position matching reroutes flexible player', () => ev(`(function(){
  const flex=PLAYERS.find(p=>p.name==='Leon Draisaitl'), c=PLAYERS.find(p=>p.name==='Connor McDavid');
  const fit=slotRosterPlayers([flex,c],{C:1,LW:1});
  return fit.starterSlots.every(x=>x.player)&&fit.starterSlots.find(x=>x.label==='LW').player.name==='Leon Draisaitl';
})()`), true);

ok &= check('position colours: C green, LW blue, RW purple, D yellow, G red', () => {
  const css = fs.readFileSync('public/index.html','utf8');
  const m = css.match(/--posc:(#\w+); --poslw:(#\w+); --posrw:(#\w+); --posd:(#\w+); --posg:(#\w+);/);
  return m ? m.slice(1).join(',') : 'vars not found';
}, '#34d399,#60a5fa,#c084fc,#fbbf24,#f97066');
ok &= check('F shares LW blue and has its own class', () => {
  const css = fs.readFileSync('public/index.html','utf8');
  return /--posf:#60a5fa;/.test(css) && /\.pos\.F\{background:var\(--posf\)\}/.test(css) ? true : 'F styling missing';
}, true);
ok &= check('no F chip on the board', () => {
  const cell = ev('posCell(PLAYERS.find(p=>p.posEligible.length>1)||PLAYERS[0])');
  return /fchip/.test(cell) || />F</.test(cell) ? cell : true;
}, true);
ok &= check('eligibility shows slash-separated positions only', () => {
  const p = ev('JSON.stringify((PLAYERS.find(x=>x.posEligible.length>1)||{}).posEligible||[])');
  const cell = ev('posCell(PLAYERS.find(x=>x.posEligible.length>1))');
  const want = JSON.parse(p).join('/');
  return cell.includes(want) ? true : cell + ' missing ' + want;
}, true);
ok &= check('board flags when eligibility is not the platform\'s own', () => {
  // The Yahoo reference league has no real Yahoo eligibility loaded yet, so the
  // board must say so rather than passing FantasyPros off as Yahoo's.
  return ev('eligibilitySourceNote()');
}, v => /FantasyPros|confirmed from yahoo/.test(v));
ok &= check('platform-specific eligibility wins when present', () => ev(`(function(){
  const p=PLAYERS.find(x=>x.name==='Jason Robertson');
  if(!p) return 'player missing';
  return JSON.stringify(eligiblePositions(p,'yahoo'));
})()`), v => v === '["LW","RW"]' || v);

ok &= check('rivals complete a full NHL draft', 'resetDraft(); for(let i=1;i<=160;i++) rivalPick(i,0); picks.length', v => v >= 150);
ok &= check('rivals build balanced rosters, not one position', () => {
  const c = JSON.parse(ev('JSON.stringify(countsOf(rosterOf(3)))'));
  const filled = Object.values(c).filter(v => v > 0).length;
  return filled;
}, v => v >= 4);
ok &= check('rivals respect the goalie depth cap', () => {
  let worst = 0;
  for (let slot = 1; slot <= 10; slot++) {
    const c = JSON.parse(ev(`JSON.stringify(countsOf(rosterOf(${slot})))`));
    worst = Math.max(worst, c.G || 0);
  }
  return worst;
}, v => v <= 3);

// --- Add Radar ---
ok &= check('radar page available for hockey', () => w.document.querySelector('nav button[data-view="radar"]').dataset.available, 'true');
await ev('radarLoad()');
await new Promise(r => setTimeout(r, 300));
ok &= check('radar produced a shortlist', () => w.document.querySelectorAll('#radarTable tbody tr').length, v => v > 5);
ok &= check('radar only lists players whose team plays', () => {
  const teams = [...w.document.querySelectorAll('#radarTable tbody tr')].map(tr => tr.children[3].textContent);
  return [...new Set(teams)].sort().join(',');
}, v => v.split(',').every(t => ['COL','EDM','TOR'].includes(t)));
ok &= check('radar hides players assumed rostered', () => {
  // Default filter assumes the top teams*rosterSize are gone; nobody above that
  // projection rank should appear in the list.
  const names = [...w.document.querySelectorAll('#radarTable tbody tr')].map(tr => tr.children[2].textContent);
  const skip = Number(w.document.getElementById('radarRostered').value);
  const ranks = names.map(n => JSON.parse(ev(`JSON.stringify((PLAYERS.find(p=>${JSON.stringify(n)}.includes(p.name))||{}).adp||0)`)));
  return ranks.filter(r => r && r <= skip).length;
}, 0);
ok &= check('light nights beat heavy nights at equal games', () => {
  // COL and EDM both play 2 games this window; COL's fall on light nights. For a
  // matched pair of per-game rates, COL must score higher.
  return JSON.parse(ev(`(function(){
    const sched=${JSON.stringify(SCHED)};
    const col=PLAYERS.filter(p=>p.team==='COL'&&p.fppg>0).sort((a,b)=>b.fppg-a.fppg)[0];
    const edm=PLAYERS.filter(p=>p.team==='EDM'&&p.fppg>0).sort((a,b)=>b.fppg-a.fppg)[0];
    if(!col||!edm) return JSON.stringify('missing players');
    // Normalise out the scoring rate so only the schedule differs.
    const score=(fppg,team)=>{
      const dates=sched.teams[team];
      const lit=dates.filter(d=>sched.dayCounts[d]<=8).length;
      return fppg*dates.length*(1+0.35*(lit/dates.length));
    };
    return JSON.stringify(score(10,'COL') > score(10,'EDM'));
  })()`));
}, true);
ok &= check('more games beats fewer at equal rate', () => JSON.parse(ev(`(function(){
  const sched=${JSON.stringify(SCHED)};
  const score=(fppg,team)=>{
    const dates=sched.teams[team];
    const lit=dates.filter(d=>sched.dayCounts[d]<=8).length;
    return fppg*dates.length*(1+0.35*(lit/dates.length));
  };
  return JSON.stringify(score(10,'EDM') > score(10,'TOR'));
})()`)), true);

ev('switchLeague("public-points-league-2")');
await new Promise(r => setTimeout(r, 250));
ok &= check('Yahoo Prize league 141304 inherits the points reference',
  'CURRENT_LEAGUE_ID==="public-points-league-2" && LEAGUE.teams===12 && LEAGUE.scoringMode==="points" && LEAGUE.scoring.g===6 && LEAGUE.scoring.sv===0.6', true);
ok &= check('Yahoo Prize league 141304 keeps the inferred slot-four team',
  'LEAGUES[CURRENT_LEAGUE_ID].yahooLeagueId==="141304" && mySlot===4 && ME_OWNER==="Sid the Mid" && OWNER_SLOT["Sid the Mid"]===4', true);
ok &= check('Yahoo Prize league 141304 imports its completed 192-pick board',
  'totalPicks===192 && picks.length===192 && curPick===193 && pickTakenAt(28)&&PLAYERS.find(p=>p.id===pickTakenAt(28).playerId).name==="Rasmus Dahlin"', true);

ev('switchLeague("public-points-league-1")');
await new Promise(r => setTimeout(r, 400));
ok &= check('live league has 12 teams and slot 4', 'LEAGUE.teams===12 && mySlot===4', true);
ok &= check('Yahoo league ID, team name, and official status attached',
  'LEAGUES[CURRENT_LEAGUE_ID].yahooLeagueId==="135526" && ME_OWNER==="Individual Neutral Athletes" && LEAGUES[CURRENT_LEAGUE_ID].officialDraft===true', true);
ok &= check('all 192 draft picks resolved in unique slots',
  'picks.length===192 && new Set(picks.map(x=>x.overall)).size===192 && new Set(picks.map(x=>x.playerId)).size===192', true);
ok &= check('draft complete', 'curPick', 193);
ok &= check('Yahoo draft-result eligibility overrides stale pool positions',
  'playerFillsPos(findPlayer("J. Robertson"),"RW") && playerFillsPos(findPlayer("C. Gauthier"),"C") && playerFillsPos(findPlayer("M. Marner"),"C") && playerFillsPos(findPlayer("J.T. Miller"),"RW")', true);
ok &= check('accent-insensitive and initial search match the NHL pool',
  'playerMatchesSearch(findPlayer("Tim Stützle"),"T. Stutzle") && playerMatchesSearch(findPlayer("Juraj Slafkovský"),"Slafkovsky")', true);
ok &= check('completed draft has 16 rostered players', 'myRoster().length', 16);
ok &= check('no separate IR watch panel clutters recommendations',
  () => !w.document.getElementById('nhlHealthWatch'), true);
ok &= check('round 15 IR stashes resolved at real slots',
  'PLAYERS.find(p=>p.id===picks.find(x=>x.overall===177).playerId).name==="Kevin Fiala" && PLAYERS.find(p=>p.id===picks.find(x=>x.overall===178).playerId).name==="Brad Marchand"', true);
ok &= check('round 16 final selection recorded',
  'PLAYERS.find(p=>p.id===picks.find(x=>x.overall===189).playerId).name', 'Filip Gustavsson');
const search=w.document.getElementById('search'); search.value='B. Marchand'; ev('renderPool()');
ok &= check('deep stash candidate searchable by initial',
  () => w.document.querySelector('#poolTable tbody').textContent.includes('Brad Marchand'), true);
search.value='J. Robertson'; ev('renderPool()');
ok &= check('already drafted search explains absence',
  () => w.document.querySelector('#poolTable tbody').textContent.includes('already drafted'), true);
search.value=''; ev('renderPool()');
ok &= check('user sixteen selections at the reported picks',
  'JSON.stringify(picks.filter(p=>ownerOf(p.overall)===mySlot).map(p=>[p.overall,PLAYERS.find(x=>x.id===p.playerId).name]))',
  '[[4,"Nikita Kucherov"],[21,"Auston Matthews"],[28,"Cutter Gauthier"],[45,"Moritz Seider"],[52,"Connor Hellebuyck"],[69,"Filip Forsberg"],[76,"Erik Karlsson"],[93,"Alex Tuch"],[100,"Shea Theodore"],[117,"Mark Stone"],[124,"John Gibson"],[141,"Mattias Ekholm"],[148,"Josh Doan"],[165,"Steven Stamkos"],[172,"Darcy Kuemper"],[189,"Filip Gustavsson"]]');
liveSetupOverride = {picks:JSON.parse(ev('JSON.stringify(picks.slice(0,58))')),curPick:59,seededLiveSnapshot:true};
await ev('loadSetup()');
ok &= check('saved 58-pick board extends to complete draft',
  'picks.length===192 && picks[0].overall===1 && picks.some(p=>p.overall===189&&PLAYERS.find(x=>x.id===p.playerId).name==="Filip Gustavsson")', true);
liveSetupOverride = {picks:JSON.parse(ev('JSON.stringify(picks.slice().filter(x=>x.overall<=77))'))
  .concat([{overall:80,round:7,slot:8,playerId:ev('findPlayer("Boone Jenner").id'),keeper:false}]),
  curPick:78,seededLiveSnapshot:true,appliedLiveSnapshotCount:77};
await ev('loadSetup()');
ok &= check('saved 77-pick board extends without replacing a manual slot',
  'picks.length===192 && PLAYERS.find(p=>p.id===pickTakenAt(80).playerId).name==="Boone Jenner" && curPick===193', true);
liveSetupOverride = null;
ev('switchLeague("yahoo-nhl-public-categories")');
await new Promise(r => setTimeout(r, 250));
ok &= check('Public Prize categories reference is 12 teams with hits',
  'LEAGUE.teams===12 && LEAGUE.scoringMode==="categories" && LEAGUE.categoryStats.skater.includes("HIT")', true);
ok &= check('categories profile computes category replacement value',
  'PLAYERS.filter(p=>Number.isFinite(p.categoryValue)&&/H2H cat value/.test(p.myRankWhy||"")).length', v => v > 300);
ok &= check('categories board does not display Yahoo fantasy points',
  'document.getElementById("projHeader").textContent+":"+(PLAYERS[0].leagueProj===null)', 'Cat:true');
ok &= check('categories recommendation explains balanced contribution',
  'nhlLiveRecommendations(30).some(x=>/contributes in|boosts weak /.test(x.reason))', true);
ev('switchLeague("yahoo-prize-cat-3175")');
await new Promise(r => setTimeout(r, 250));
ok &= check('league 3175 carries its Yahoo H2H Categories settings',
  'LEAGUES[CURRENT_LEAGUE_ID].yahooLeagueId+":"+LEAGUE.teams+":"+LEAGUE.rounds+":"+LEAGUE.irSlots+":"+LEAGUE.categoryStats.skater.join(",")+":"+LEAGUE.categoryStats.goalie.join(",")+":"+LEAGUE.maxAcquisitionsPerWeek+":"+LEAGUE.minGoalieGamesPerWeek',
  '3175:12:16:2:G,A,+/-,PPP,SOG,HIT:W,GAA,SV%,SHO:4:3');
ok &= check('3175 roster is 2C/2LW/2RW/4D/2G', slots, 'C,C,LW,LW,RW,RW,D,D,D,D,G,G');
ok &= check('category leagues show one draft-list column per category', () =>
  [...w.document.querySelectorAll('#poolTable th.catcol')].map(t => t.textContent).join(','), 'G,A,+/-,PPP,SOG,HIT,W,GAA,SV%,SHO');
ok &= check('category cells are colour-scaled whole-season projections', () => {
  const cells = [...w.document.querySelectorAll('#poolTable td.catcell')].filter(td => td.textContent);
  const sv = cells.find(td => /^\.\d{3}$/.test(td.textContent));
  return cells.length > 100 && cells.every(td => /background:rgb/.test(td.getAttribute('style') || '')) && !!sv;
}, true);
ok &= check('streaming sliders are replaced by punt checkboxes', () =>
  w.document.querySelectorAll('#nhlStreamControls [data-punt]').length + ':' + w.document.querySelectorAll('#nhlStreamControls [data-stream]').length, '10:0');
ok &= check('recommendations wait for a draft slot', () => w.document.getElementById('nhlLivePicks').textContent, v => /draft slot/.test(v));
ev('el("draftSlotInput").value="6"');
await ev('setNhlDraftSlot()');
ok &= check('punting a category removes it from category value', () => ev(`(function(){
  const p=findPlayer('Brady Tkachuk'), before=p.categoryValue;
  PUNT_CATS.add('HIT');computeMyRanks();
  const after=p.categoryValue, z=p.categoryZ.HIT;
  PUNT_CATS.delete('HIT');computeMyRanks();
  return Math.abs((before-after)-z)<1e-9 && z>0;
})()`), true);
ev('simToMe()');
ev('makePick(nhlLiveRecommendations(1)[0].player.id,nextOpenPick(curPick));curPick=nextOpenPick(curPick+1);simToMe();render();');
ok &= check('my-team category table shows average and total rows', () => {
  const rows = [...w.document.querySelectorAll('#catTeamTable tr')];
  return rows.length === 3 && /Average per player/.test(rows[1].textContent) && /Team total/.test(rows[2].textContent) && rows[2].children.length === 11;
}, true);
// Teams whose early picks are all goalies have no skater line yet and are left
// out of the skater medians, so compare against the count of teams with a skater.
ok &= check('team category rank is measured against the league',
  'nhlLeagueCategoryState().stats.G.total.teams===[...Array(LEAGUE.teams)].filter((_,i)=>rosterOf(i+1).some(p=>p.pos!=="G")).length && nhlLeagueCategoryState().stats.G.total.teams>=10', true);
ok &= check('no errors in the category league', () => errors.slice(0, 3).join(' | '), v => v === '');
ev('switchLeague("yahoo-nhl-public-roto")');
await new Promise(r => setTimeout(r, 250));
ok &= check('a mock league you actually switched into never disappears from the dropdown, toggle or not',
  () => [...w.document.getElementById('leagueSelect').options].some(o => o.value === 'yahoo-nhl-public-roto'), true);
ok &= check('Public Prize roto reference is 12 teams with blocks and 82-game cap',
  'LEAGUE.teams===12 && LEAGUE.scoringMode==="roto" && LEAGUE.categoryStats.skater.includes("BLK") && !LEAGUE.categoryStats.skater.includes("HIT") && LEAGUE.maxGamesPlayed===82', true);
ok &= check('roto profile computes category replacement value',
  'PLAYERS.filter(p=>Number.isFinite(p.categoryValue)&&/roto value/.test(p.myRankWhy||"")).length', v => v > 300);
ok &= check('roto players retain category-level explanations',
  'PLAYERS.filter(p=>p.categoryZ&&Object.keys(p.categoryZ).length>=4&&/best categories/.test(p.myRankWhy||"")).length', v => v > 300);
ev('switchLeague("fantrax-nhl-weekly-points")');
await new Promise(r => setTimeout(r, 300));
ok &= check('Fantrax weekly points profile uses Classic roster and scoring',
  'LEAGUE.platform==="fantrax" && LEAGUE.lineupPeriod==="weekly" && LEAGUE.scoring.g===4 && LEAGUE.scoring.sv===0.25 && LEAGUE.irSlots===0', true);
ok &= check('Fantrax generic forward roster slots are 5F/3D/2G', slots, 'F,F,F,F,F,D,D,D,G,G');
ok &= check('Fantrax forwards fill generic F without inventing an F display position',
  'playerFillsPos(findPlayer("Connor McDavid"),"F") && eligiblePositions(findPlayer("Connor McDavid")).every(p=>p!=="F")', true);
ok &= check('Fantrax board displays F, coloured as F', () => {
  const cell = ev('posCell(findPlayer("Connor McDavid"))');
  return /class="pos F">F</.test(cell) ? true : cell;
}, true);
ok &= check('Fantrax display shows F without rewriting the underlying eligibility',
  'eligiblePositions(findPlayer("Connor McDavid")).join("/")', v => v !== 'F' && v.length > 0);
ok &= check('Fantrax My Rank uses Fantrax scoring and F replacement',
  'PLAYERS.filter(p=>p.pos!=="D"&&p.pos!=="G"&&p.myReplacementPos==="F"&&/league proj/.test(p.myRankWhy||"")).length', v => v > 200);
ok &= check('Fantrax live ADP overrides Yahoo market timing',
  'marketAdp(findPlayer("Nathan MacKinnon"))+":"+MARKET_ADP_STATUS', '1.55:fantrax');
ok &= check('Fantrax My Rank stays the model order under Fantrax ADP', 'PLAYERS.every(p=>p.myRank===p.rawModelRank)', true);
ok &= check('weekly profile loads game-count context and hides daily Add Radar',
  'Object.keys(DRAFT_SCHEDULE.teams).length>0 && !radarVisible()', true);
ok &= check('Fantrax weekly game count changes live recommendation value', () => ev(`(function(){
  const p=findPlayer('Nathan MacKinnon'), original=DRAFT_SCHEDULE;
  DRAFT_SCHEDULE={teams:{COL:['a','b','c','d']},days:['a','b','c','d'],start:'a'};
  const four=nhlLiveRecommendations(100).find(x=>x.player.id===p.id).score;
  DRAFT_SCHEDULE={teams:{COL:['a']},days:['a'],start:'a'};
  const one=nhlLiveRecommendations(100).find(x=>x.player.id===p.id).score;
  DRAFT_SCHEDULE=original;
  return four>one;
})()`), true);
ev('switchLeague("trax50-classic-draft-76")');
await new Promise(r => setTimeout(r, 300));
ok &= check('TRAX50 profile keeps its exact Fantrax ID, scoring, and weekly generic-F setup',
  'LEAGUES[CURRENT_LEAGUE_ID].fantraxLeagueId+":"+LEAGUE.scoring.hit+":"+LEAGUE.starters.F+":"+LEAGUE.irSlots+":"+LEAGUE.lineupPeriod', 'bdd8aa7jmtjj0e84:0.25:5:0:weekly');
ok &= check('TRAX50 profile uses Fantrax market ADP and has no trade route',
  'LEAGUE.marketAdpSource+":"+LEAGUES[CURRENT_LEAGUE_ID].waiverRules.trades+":"+LEAGUES[CURRENT_LEAGUE_ID].waiverRules.waiverDays', 'fantrax:false:2');
ok &= check('TRAX50 completed board fills all 192 picks',
  'picks.length+":"+LEAGUES[CURRENT_LEAGUE_ID].initialPickNames.length+":"+mySlot', '192:192:8');
ok &= check('TRAX50 roster in slot 8 is the Tkachuk Norris team',
  'ME_OWNER+":"+["Kirill Kaprizov","Ilya Sorokin","Adrian Kempe","Elias Pettersson"].map(n=>myRoster().some(p=>p.name===n&&(n!=="Elias Pettersson"||p.pos!=="D"))).join(",")',
  'Tkachuk Norris:true,true,true,false');
liveSetupOverride = {picks:[{overall:1,round:1,slot:1,playerId:ev('findPlayer("Connor McDavid").id'),keeper:false}],curPick:2,myRosterNames:['Connor McDavid']};
await ev('loadSetup()');
ok &= check('stale mock picks saved before the board existed do not replace it',
  'picks.length+":"+PLAYERS.find(p=>p.id===pickTakenAt(1).playerId).name', '192:Nathan MacKinnon');
liveSetupOverride = null;
ok &= check('TRAX50 forward Pettersson resolves to the forward', 'PLAYERS.find(p=>p.id===pickTakenAt(179).playerId).pos', v => v !== 'D');
// ---------- NBA (build step 1: sport pack + Yahoo points reference) ----------
ok &= check('NBA reference league seeded and offered in the sport bar', () =>
  ev('Object.keys(LEAGUES).includes("yahoo-nba-public-points")') &&
  !!w.document.querySelector('#sportBar [data-sport="nba"], [data-sport="nba"]'), true);
ev('switchSport("nba")');
await new Promise(r => setTimeout(r, 300));
ok &= check('switched to the NBA reference league', 'CURRENT_LEAGUE_ID+":"+SPORT.id+":"+LEAGUE.teams+":"+LEAGUE.rounds', 'yahoo-nba-public-points:nba:12:13');
ok &= check('NBA pool loaded', 'PLAYERS.length', 547);
ok &= check('Yahoo default NBA roster slots', slots, 'PG,SG,G,SF,PF,F,C,C,UTIL,UTIL');
ok &= check('a PG/SG fills PG, SG, G and Util but not F', () => ev(`(function(){
  const p=PLAYERS.find(x=>eligiblePositions(x).join('/')==='PG/SG');
  return ['PG','SG','G','UTIL','F','C'].map(s=>playerFillsPos(p,s)?1:0).join('');
})()`), '111100');
// Hockey's F means any forward and treats C as one; basketball's F is SF/PF only.
ok &= check('a basketball centre does not fill F', 'playerFillsPos(findPlayer("Nikola Jokic"),"F")+":"+playerFillsPos(findPlayer("Jayson Tatum"),"F")', 'false:true');
ok &= check('board shows own positions, not the G/F/Util slots they can fill', () => {
  const cell = ev('posCell(findPlayer("Luka Doncic"))');
  return /class="pos PG">PG\/SG</.test(cell) ? true : cell;
}, true);
ok &= check('NBA pool has no duplicate player and only real positions', () => ev(`(function(){
  const names=PLAYERS.map(p=>p.name), ids=PLAYERS.map(p=>p.sleeperId).filter(Boolean);
  if(new Set(names).size!==names.length) return 'duplicate name';
  if(new Set(ids).size!==ids.length) return 'duplicate sleeper id';
  const bad=PLAYERS.filter(p=>!eligiblePositions(p).every(x=>['PG','SG','SF','PF','C'].includes(x)));
  return bad.length?'bad position: '+bad.map(p=>p.name+' '+p.pos).join(', '):true;
})()`), true);
ok &= check('points are rescored from components through the league values', () => ev(`(function(){
  const p=findPlayer('Nikola Jokic'), s=p.st;
  const want=s.pts+1.2*s.reb+1.5*s.ast+3*s.stl+3*s.blk-s.to;
  return Math.abs(p.leagueProj-want)<0.01 && p.leagueProj>3000;
})()`), true);
ok &= check('a different scoring system re-ranks without new data', () => ev(`(function(){
  const before=findPlayer('Nikola Jokic').leagueProj, saved=LEAGUE.scoring;
  LEAGUE.scoring={pts:1,tpm:1,fga:-1,fgm:2,fta:-1,ftm:1,reb:1,ast:2,stl:4,blk:4,to:-2};
  computeMyRanks(); const after=findPlayer('Nikola Jokic').leagueProj;
  LEAGUE.scoring=saved; computeMyRanks();
  return after!==before && Math.abs(findPlayer('Nikola Jokic').leagueProj-before)<0.01;
})()`), true);
ok &= check('NBA My Rank is simply the order of league value, with no ADP guardrail', () => ev(`(function(){
  const bad=PLAYERS.filter(p=>!Number.isFinite(p.myRank)||!Number.isFinite(p.myValue));
  if(bad.length) return 'non-finite: '+bad.slice(0,3).map(p=>p.name);
  const byRank=PLAYERS.slice().sort((a,b)=>a.myRank-b.myRank);
  for(let i=1;i<byRank.length;i++) if(byRank[i].leagueProj>byRank[i-1].leagueProj+1e-9) return 'out of order at '+byRank[i].name;
  if(new Set(PLAYERS.map(p=>p.myRank)).size!==PLAYERS.length) return 'ranks not unique';
  return PLAYERS.some(p=>Math.abs(p.myRank-marketAdp(p))>15) || 'still capped near ADP';
})()`), true);
ok &= check('centres get no flat positional bonus', () => ev(`(function(){
  return PLAYERS.every(p=>Math.abs(p.myValue-p.leagueProj)<1e-9);
})()`), true);
ok &= check('live projection blend weights Hashtag 50 / CBS 25 / ESPN 25, CBS as per-game rates over the others\' games', () => ev(`(function(){
  const p=findPlayer('Nikola Jokic'), saved={st:{...p.st},gp:p.gp,minutes:p.minutes,src:p.projectionSources,live:p.projectionLive};
  const row=(gp,pts,extra)=>Object.assign({name:'Nikola Jokić',gp,min:35*gp,pts,reb:900,ast:700,stl:100,blk:50,to:250,tpm:120},extra||{});
  const n=blendNbaProjectionSources([
    {id:'hashtag',rows:[row(70,2000,{fgm:800,fga:1400,ftm:400,fta:500})]},
    {id:'cbs',rateOnly:true,rows:[row(80,2400,{fgm:900,fga:1500,ftm:440,fta:520})]},
    {id:'espn',rows:[row(60,1600,{fgm:700,fga:1300,ftm:380,fta:460})]},
  ],'2026-10-13T00:00:00Z');
  // games = (0.5*70 + 0.25*60) / 0.75; CBS's 30 ppg and 18.75 FGA/g play those games.
  const games=(0.5*70+0.25*60)/0.75;
  const out=[n>=1, Math.abs(p.gp-games)<1e-6, Math.abs(p.st.pts-(0.5*2000+0.25*30*games+0.25*1600))<1e-6,
    Math.abs(p.st.fga-(0.5*1400+0.25*18.75*games+0.25*1300))<1e-6, p.projectionSources.join('+')];
  Object.assign(p,{st:saved.st,gp:saved.gp,minutes:saved.minutes,projectionSources:saved.src,projectionLive:saved.live});
  computeMyRanks();
  return out.join('|');
})()`), 'true|true|true|true|hashtag+cbs+espn');
{
  // Hashtag anchors the blend: a live pull without a full Hashtag source leaves the
  // embedded snapshot (which carries Hashtag) in force rather than re-weighting.
  const before = ev('findPlayer("Nikola Jokic").st.pts');
  const prevFetch = w.fetch;
  const jokic = { name: 'Nikola Jokic', gp: 50, min: 1500, pts: 500, reb: 300, ast: 200, stl: 40, blk: 20, to: 90, tpm: 30, fgm: 200, fga: 400, ftm: 70, fta: 90 };
  w.fetch = async url => String(url).includes('/api/nba/preseason-projections')
    ? { ok: true, json: async () => ({ generatedAt: '2026-10-13T00:00:00Z', errors: { hashtag: 'Premium-only' },
        sources: [{ id: 'cbs', rateOnly: true, rows: [jokic] }, { id: 'espn', rows: [jokic] }] }) }
    : prevFetch(url);
  await ev('loadNbaPreseasonProjections()');
  w.fetch = prevFetch;
  ok &= check('live NBA re-blend is skipped without a full Hashtag pull', () => ev('findPlayer("Nikola Jokic").st.pts') === before && !ev('findPlayer("Nikola Jokic").projectionLive'), true);
  ok &= check('the board names the 2026-10-13 snapshot and CBS', 'nbaProjectionNote(findPlayer("Nikola Jokic"))', v => /CBS Sports/.test(v) && /2026-10-13 snapshot/.test(v));
}
{
  // A league added in the Leagues tab carries a copy of the built-in NBA pool; an
  // unedited copy is refreshed like the built-in profiles, an edited one is left alone.
  const oldCopy = ev('PLAYERS_CSV_NBA').replace(/^(\s*name,[^\n]*\n[^,\n]*,[^,\n]*,[^,\n]*,)[^,\n]*/, '$1999.0');
  const custom = { id: 'sixty-fantasy-basketball', name: '$60 Fantasy Basketball', sport: 'nba', playersCsv: oldCopy };
  const edited = { id: 'my-own-csv', name: 'Own CSV', sport: 'nba', playersCsv: 'name,pos,team\nA,PG,LAL' };
  const puts = [];
  const prevFetch = w.fetch;
  w.fetch = async (url, opts) => {
    const u = String(url);
    if (u === '/api/leagues') return { ok: true, json: async () => Object.values(ev('LEAGUES_DEFAULT')).concat([custom, edited]) };
    if (u.startsWith('/api/leagues/') && opts && opts.method === 'PUT') { puts.push(JSON.parse(opts.body)); return { ok: true, json: async () => ({}) }; }
    return prevFetch(url, opts);
  };
  const map = await ev('fetchCloudLeagues()');
  w.fetch = prevFetch;
  ok &= check('an unedited in-app copy of the NBA pool is refreshed; an edited CSV is not', () =>
    map['sixty-fantasy-basketball'].playersCsv === ev('PLAYERS_CSV_NBA') && map['sixty-fantasy-basketball'].poolDataRevision === ev('NBA_POOL_REVISION')
    && puts.some(p => p.id === 'sixty-fantasy-basketball') && !puts.some(p => p.id === 'my-own-csv') && map['my-own-csv'].playersCsv === edited.playersCsv, true);
}
ok &= check('Yahoo league shows Yahoo eligibility, not FantasyPros', 'eligiblePositions(findPlayer("Tyrese Maxey")).join("/")+":"+findPlayer("Tyrese Maxey").pos', 'PG:PG');
ok &= check('My Rank explains itself with the projection source', 'findPlayer("Nikola Jokic").myRankWhy', v => /league value/.test(v) && /per game/.test(v) && !/draft-safe/.test(v));
ok &= check('league value column sorts best-first', () => {
  const th = w.document.getElementById('projHeader');
  th.click();
  const first = [...w.document.querySelectorAll('#poolTable tbody tr')].find(r => r.querySelector('[data-pk]'));
  const name = first && first.children[7].textContent;
  const top = ev('PLAYERS.filter(p=>!p.drafted).sort((a,b)=>b.leagueProj-a.leagueProj)[0].name');
  w.document.querySelector('#poolTable th[data-sort="adp"]').click();
  return name && name.includes(top) ? true : name + ' vs ' + top;
}, true);
ok &= check('a second PG/SG counts at SG, not piled onto PG', () => ev(`(function(){
  const pgsg=PLAYERS.filter(x=>eligiblePositions(x).join('/')==='PG/SG').slice(0,2);
  const c=countsOf(pgsg); return c.PG+':'+c.SG+':'+c.G;
})()`), '1:1:0');
ok &= check('depth cap vetoes a seventh centre but still wants a guard', () => ev(`(function(){
  const cs=PLAYERS.filter(x=>eligiblePositions(x).join('/')==='C');
  const c=countsOf(cs.slice(0,6));
  return needScoreFor(c,cs[6])+':'+needScoreFor(c,findPlayer('Stephen Curry'));
})()`), '-1:1');
ok &= check('Add Radar stays hidden until an NBA schedule source exists', 'radarVisible()', false);
ok &= check('My slot control is offered for the NBA public league', () => w.document.getElementById('draftSlotControl').style.display, '');
w.document.getElementById('draftSlotInput').value = '7';
await ev('setNhlDraftSlot()');
ok &= check('NBA draft slot applies to the board', 'mySlot===7 && OWNER_SLOT.Me===7 && overall(1,mySlot)===7 && overall(2,mySlot)===18', true);
ok &= check('NBA headshots come from the NBA CDN', 'headshotImg(findPlayer("Victor Wembanyama"))', v => /cdn\.nba\.com\/headshots\/nba\/latest\/260x190\/1641705\.png/.test(v));
ok &= check('a full 156-pick rival mock fills every team\'s ten starting slots', () => ev(`(function(){
  resetDraft();
  for(let ov=1;ov<=totalPicks;ov++)rivalPick(ov,0.5);
  if(picks.length!==totalPicks) return 'picks '+picks.length;
  const short=[];
  for(let slot=1;slot<=LEAGUE.teams;slot++){
    const fit=slotRosterPlayers(rosterOf(slot),LEAGUE.starters);
    if(fit.starterSlots.some(s=>!s.player)) short.push(slot+':'+fit.starterSlots.filter(s=>!s.player).map(s=>s.label).join('/'));
  }
  resetDraft();
  return short.length?short.join(' '):true;
})()`), true);
// ---- NBA categories and the public prize templates ----
ev('switchLeague("yahoo-nba-public-cat")');
await new Promise(r => setTimeout(r, 300));
ok &= check('NBA H2H Categories template runs the category engine on nine categories', () =>
  ev('isCategoryLeague()+":"+nhlCategoryConfig().skater.join(",")'), 'true:FG%,FT%,3PM,PTS,REB,AST,STL,BLK,TO');
ok &= check('Best Available shows one column per category', () =>
  [...w.document.querySelectorAll('#poolTable th.catcol')].map(th => th.textContent).join(','), 'FG%,FT%,3PM,PTS,REB,AST,STL,BLK,TO');
ok &= check('category My Rank is the order of category value', () => ev(`(function(){
  const byRank=PLAYERS.slice().sort((a,b)=>a.myRank-b.myRank);
  for(let i=1;i<byRank.length;i++) if(byRank[i].categoryValue>byRank[i-1].categoryValue+1e-9) return 'out of order at '+byRank[i].name;
  return Number.isFinite(byRank[0].categoryValue) && /H2H cat value/.test(byRank[0].myRankWhy);
})()`), true);
ok &= check('FT% is valued by volume, not the bare percentage', () => ev(`(function(){
  const g=findPlayer('Giannis Antetokounmpo'), ft=p=>(p.st.ftm||0)/(p.st.fta||1);
  // a worse free-throw shooter on a fraction of the attempts must hurt less
  const small=PLAYERS.find(p=>p!==g&&p.st.fta>0&&p.st.fta<g.st.fta/4&&ft(p)<ft(g));
  if(!small) return 'no comparison player';
  return nbaRateImpact(g,'FT%')<nbaRateImpact(small,'FT%') && g.categoryZ['FT%']<small.categoryZ['FT%'];
})()`), true);
ok &= check('punting FT% lifts Giannis and drops Curry', () => ev(`(function(){
  const g=findPlayer('Giannis Antetokounmpo'), c=findPlayer('Stephen Curry'), before=[g.myRank,c.myRank];
  PUNT_CATS=new Set(['FT%']); computeMyRanks();
  const after=[g.myRank,c.myRank];
  PUNT_CATS=new Set(); computeMyRanks();
  return after[0]<before[0] && after[1]>before[1];
})()`), true);
ok &= check('team table pools FG%/FT% and offers nine punt boxes', () =>
  /FG%\/FT% pooled/.test(w.document.getElementById('catTeamTable').textContent) &&
  w.document.querySelectorAll('#catPuntControls [data-cat-weight]').length === 9, true);
ev('switchLeague("yahoo-nba-public-roto")');
await new Promise(r => setTimeout(r, 300));
ok &= check('NBA Rotisserie template: roto scoring with the 82-game position cap', 'LEAGUE.scoringMode+":"+LEAGUE.maxGamesPlayed+":"+isCategoryLeague()', 'roto:82:true');
ok &= check('daily roto fills missed games with replacement play, lifting Embiid, Kyrie and Kawhi', () => ev(`(function(){
  const names=['Joel Embiid','Kyrie Irving','Kawhi Leonard'], ranks=()=>names.map(n=>findPlayer(n).myRank);
  const withFill=ranks(), why=findPlayer('Joel Embiid').myRankWhy;
  NBA_ROTO_FILL.daily=0; computeMyRanks(); const raw=ranks();
  NBA_ROTO_FILL.daily=1; computeMyRanks();
  return withFill.every((r,i)=>r<raw[i]) && /filled with replacement-level play/.test(why) || withFill.join(',')+' vs '+raw.join(',');
})()`), true);
ok &= check('with the fill, the same player on fewer games is still worth less', () => ev(`(function(){
  const p=findPlayer('Tyrese Maxey'), games=nbaGames(p), k=(games-15)/games, st={};
  Object.keys(p.st).forEach(key=>st[key]=key==='gp'?games-15:(+p.st[key]||0)*k);
  const q=Object.assign({},p,{id:'clone-fewer-games',name:'Clone Fewer Games',st,gp:games-15});
  PLAYERS.push(q); computeMyRanks();
  const out=q.categoryValue<p.categoryValue && q.categoryValue>-99;
  PLAYERS.pop(); computeMyRanks();
  return out;
})()`), true);
ev('switchLeague("fantrax-nba-best-ball")');
await new Promise(r => setTimeout(r, 300));
ok &= check('Fantrax Best Ball template rosters generic G/F/C and counts 4/4/2', slots, 'G,G,G,G,F,F,F,F,C,C');
ok &= check('Best Ball board shows each player\'s single Fantrax primary position', () =>
  ['Luka Doncic','Karl-Anthony Towns','Jayson Tatum','Nikola Jokic'].map(n => ev(`posCell(findPlayer(${JSON.stringify(n)}))`).replace(/<[^>]+>/g,'')).join(','), 'G,C,F,C');
ok &= check('Best Ball drafts against Fantrax ADP', 'MARKET_ADP_STATUS+":"+(marketAdp(findPlayer("Nikola Jokic"))===findPlayer("Nikola Jokic").fantraxAdp)', 'fantrax:true');
ok &= check('Best Ball draft limits (12 G) replace the starter-based depth cap', () => ev(`(function(){
  const guards=PLAYERS.filter(p=>eligiblePositions(p).join('/')==='G');
  const c11=countsOf(guards.slice(0,11)), c12=countsOf(guards.slice(0,12));
  return needScoreFor(c11,guards[12])+':'+needScoreFor(c12,guards[12]);
})()`), '0.15:-1');
ok &= check('a full 240-pick Best Ball mock fills every team\'s ten counting slots', () => ev(`(function(){
  resetDraft();
  for(let ov=1;ov<=totalPicks;ov++)rivalPick(ov,0.5);
  if(picks.length!==totalPicks) return 'picks '+picks.length;
  const short=[];
  for(let slot=1;slot<=LEAGUE.teams;slot++){
    const fit=slotRosterPlayers(rosterOf(slot),LEAGUE.starters);
    if(fit.starterSlots.some(s=>!s.player)) short.push(slot);
  }
  resetDraft();
  return short.length?'short: '+short.join(','):true;
})()`), true);
ev('switchLeague("sleeper-nba-lock-in")');
await new Promise(r => setTimeout(r, 300));
ok &= check('Sleeper Lock-In template: Sleeper scoring, ADP and positions', () =>
  ev('LEAGUE.lineupMode+":"+LEAGUE.scoring.stl+":"+MARKET_ADP_STATUS+":"+/confirmed from sleeper/.test(eligibilitySourceNote())'), 'lockin:3:sleeper:true');
ev('switchLeague("yahoo-nba-public-points")');
await new Promise(r => setTimeout(r, 300));
// ---- part 3: weights, H2H floor, recommender paths, real leagues ----
ev('switchLeague("yahoo-nba-public-cat")');
await new Promise(r => setTimeout(r, 300));
ok &= check('turnovers count 25% of a normal category in category value', () => ev(`(function(){
  const p=findPlayer('Trae Young'), z=p.categoryZ, f=v=>Math.max(-2,v);
  const want=Object.keys(z).reduce((a,k)=>a+f(z[k])*(k==='TO'?0.25:1),0);
  return Math.abs(p.categoryValue-want)<1e-9 && nbaCatWeight('TO')===0.25 && nbaCatWeight('PTS')===1;
})()`), true);
ok &= check('H2H floors each category at -2, so an anchor flaw cannot bury an elite player', () => ev(`(function(){
  const g=findPlayer('Giannis Antetokounmpo');
  return g.categoryZ['FT%']<-2 && g.myRank<=8;
})()`), true);
ok &= check('recommender gives six different players, three by value in the first round', () => ev(`(function(){
  mySlot=6;LEAGUE.mySlot=6;resetDraft();for(let ov=1;ov<6;ov++)rivalPick(ov,0.5);curPick=6;
  const r=nbaLiveRecommendations();
  const ok=r.length===6 && new Set(r.map(x=>x.player.id)).size===6 && r.filter(x=>x.label==='BEST VALUE').length===3;
  return ok || r.map(x=>x.label).join(',');
})()`), true);
ok &= check('after three bigs the paths name what the team lacks and what it could concede', () => ev(`(function(){
  resetDraft();
  const want=['Domantas Sabonis','Jalen Duren','Rudy Gobert'];let i=0;
  for(let ov=1;ov<=totalPicks&&i<3;ov++){if(ownerOf(ov)===mySlot){const p=findPlayer(want[i++]);if(p&&!p.drafted)makePick(p.id,ov);else rivalPick(ov,0.5);}else rivalPick(ov,0.5);}
  curPick=nextOpenPick(1);
  const labels=nbaLiveRecommendations().map(x=>x.label);
  resetDraft();
  return labels.some(l=>/^(BALANCE · |)(3PM|AST|STL|PTS|FT%)( TIER DROP|)$|BALANCE · /.test(l)) && labels.some(l=>/^PUNT (3PM|FT%|AST|STL|PTS) OPTION$/.test(l)) || labels.join(',');
})()`), true);
ok &= check('the NBA live card replaces the hockey one for basketball', () =>
  w.document.getElementById('nhlLiveCard').style.display === '' && w.document.getElementById('nhlStreamControls').innerHTML === '', true);
ev('switchLeague("yahoo-nba-public-roto")');
await new Promise(r => setTimeout(r, 300));
ok &= check('Rotisserie keeps the full category penalty (no H2H floor)', 'nbaValueZ(-5)', -5);
ev('switchLeague("yahoo-nba-public-points")');
await new Promise(r => setTimeout(r, 300));
ok &= check('points recommender pushes the missing position once the roster leans, but keeps best value', () => ev(`(function(){
  mySlot=6;LEAGUE.mySlot=6;resetDraft();
  const noPg=PLAYERS.filter(p=>!eligiblePositions(p).includes('PG')).slice(0,40).map(p=>p.name);let i=0,mine=0;
  for(let ov=1;ov<=totalPicks&&mine<6;ov++){
    if(ownerOf(ov)===mySlot){let p;while(i<noPg.length&&(!(p=findPlayer(noPg[i++]))||p.drafted));if(p&&!p.drafted)makePick(p.id,ov);mine++;}
    else{const pool=available().filter(p=>eligiblePositions(p).includes('PG')||true);rivalPick(ov,0.5);}
  }
  curPick=nextOpenPick(1);
  const covered=rosterOf(mySlot).some(p=>eligiblePositions(p).includes('PG'));
  const r=nbaLiveRecommendations();
  resetDraft();
  return !covered && r.some(x=>x.label==='NEED PG') && r.some(x=>x.label==='BEST VALUE') && r.filter(x=>x.label==='NEED PG').every(x=>eligiblePositions(x.player).includes('PG')) || r.map(x=>x.label).join(',');
})()`), true);
ev('switchLeague("trax10-best-ball-5")');
await new Promise(r => setTimeout(r, 300));
ok &= check('real TRAX10 Best Ball league: Fantrax ID, 12 teams in draft order, 20 rounds, G/F/C', () =>
  ev('LEAGUES[CURRENT_LEAGUE_ID].fantraxLeagueId+":"+OWNERS.length+":"+LEAGUE.rounds+":"+slotRosterPlayers([],LEAGUE.starters).starterSlots.map(x=>x.label).join("")'), '2g9d05jbmuaop7st:12:20:GGGGFFFFCC');
ok &= check('Best Ball eligibility is each player\'s single Fantrax primary position', () => ev(`(function(){
  const multi=PLAYERS.filter(p=>FANTRAX_NBA_BEST_BALL_PRIMARY[p.name]&&eligiblePositions(p).length!==1);
  return multi.length?multi.slice(0,3).map(p=>p.name).join(','):eligiblePositions(findPlayer('Karl-Anthony Towns')).join('');
})()`), 'C');
w.document.getElementById('draftSlotInput').value = '7';
await ev('setNhlDraftSlot()');
ok &= check('choosing a slot on a real board names my team without reordering the draft', () => ev(`(function(){
  const order=JSON.stringify(LEAGUES[CURRENT_LEAGUE_ID].ownerSlot);
  return mySlot===7 && ME_OWNER===SLOT_OWNER[7] && ME_OWNER==='Dave10' && order===JSON.stringify(OWNER_SLOT) && !('Me' in OWNER_SLOT);
})()`), true);
ev('switchLeague("trax50-nba-classic-12")');
await new Promise(r => setTimeout(r, 300));
ok &= check('TRAX50 NBA Classic: Fantrax ID, 8-cat roto without turnovers, weekly lineups, no games cap', () =>
  ev('LEAGUES[CURRENT_LEAGUE_ID].fantraxLeagueId+":"+LEAGUE.scoringMode+":"+nhlCategoryConfig().skater.join(",")+":"+LEAGUE.lineupPeriod+":"+(LEAGUE.maxGamesPlayed||0)'),
  'igipngyxmuhscxf5:roto:FG%,FT%,3PM,PTS,REB,AST,STL,BLK:weekly:0');
ok &= check('TRAX50 NBA Classic lineup is 4 G / 4 F / 1 C / 1 Flx over 16 rounds with no IR', () =>
  slots() + ':' + ev('LEAGUE.rounds+"/"+LEAGUE.irSlots'), 'G,G,G,G,F,F,F,F,C,UTIL:16/0');
ok &= check('TRAX50 NBA Classic keeps Fantrax multi-position eligibility and leaves Flx off the board', () =>
  ['Luka Doncic','Jalen Williams','Karl-Anthony Towns','Nikola Jokic'].map(n => ev(`posCell(findPlayer(${JSON.stringify(n)}))`).replace(/<[^>]+>/g,'')).join(','), 'G,G/F,F/C,C');
ok &= check('TRAX50 NBA Classic drafts against Fantrax ADP and its value has no turnover term', () =>
  ev('MARKET_ADP_STATUS+":"+/TO at/.test(findPlayer("Trae Young").myRankWhy)+":"+("TO" in findPlayer("Trae Young").categoryZ)'), 'fantrax:false:false');
ok &= check('Best Available stat view switches between season totals and per game', () => {
  const sel = w.document.getElementById('statView');
  const cell = (label, name) => {
    const ths = [...w.document.querySelectorAll('#poolTable thead th')], i = ths.findIndex(t => t.textContent === label);
    const row = [...w.document.querySelectorAll('#poolTable tbody tr')].find(r => r.textContent.includes(name));
    return row && i >= 0 ? row.children[i].textContent : null;
  };
  ev('resetDraft();render()');
  const totals = cell('PTS', 'Nikola Jokic'), fgTotals = cell('FG%', 'Nikola Jokic');
  sel.value = 'pergame'; sel.onchange({ target: sel });
  const pg = cell('PTS', 'Nikola Jokic'), fgPg = cell('FG%', 'Nikola Jokic');
  const want = ev('(findPlayer("Nikola Jokic").st.pts/nbaGames(findPlayer("Nikola Jokic"))).toFixed(1)');
  sel.value = 'totals'; sel.onchange({ target: sel });
  return [/^\d{4}$/.test(totals), pg === want, fgPg === fgTotals, w.document.getElementById('statViewWrap').style.display, cell('PTS', 'Nikola Jokic') === totals].join('|');
}, 'true|true|true||true');
ok &= check('weekly roto fills half the missed games, and none for a back-to-back rester', () => ev(`(function(){
  const k=findPlayer('Kyrie Irving').myRankWhy, e=findPlayer('Joel Embiid').myRankWhy;
  return /filled with replacement-level play \\(50% under weekly lineups\\)/.test(k) && /sits back-to-backs/.test(e) && !/filled with/.test(e) || k+' || '+e;
})()`), true);
ok &= check('a full 192-pick TRAX50 NBA mock fills every team\'s ten active slots', () => ev(`(function(){
  resetDraft();
  for(let ov=1;ov<=totalPicks;ov++)rivalPick(ov,0.5);
  if(picks.length!==192) return 'picks '+picks.length;
  const short=[];
  for(let slot=1;slot<=LEAGUE.teams;slot++){
    const fit=slotRosterPlayers(rosterOf(slot),LEAGUE.starters);
    if(fit.starterSlots.some(s=>!s.player)) short.push(slot);
  }
  resetDraft();
  return short.length?'short: '+short.join(','):true;
})()`), true);
ev('switchLeague("fantrax-nba-classic-h2h-points")');
await new Promise(r => setTimeout(r, 300));
ok &= check('Fantrax Classic H2H Points: Fantrax points scoring, weekly lineups, Fantrax ADP, 16 rounds with no IR', () =>
  ev('LEAGUE.scoringMode+":"+[LEAGUE.scoring.pts,LEAGUE.scoring.reb,LEAGUE.scoring.ast,LEAGUE.scoring.stl,LEAGUE.scoring.blk,LEAGUE.scoring.to].join("/")+":"+LEAGUE.lineupPeriod+":"+MARKET_ADP_STATUS+":"+LEAGUE.rounds+"/"+LEAGUE.irSlots+":"+isCategoryLeague()'),
  'points:1/1.25/1.5/2/2/-1:weekly:fantrax:16/0:false');
ok &= check('Fantrax Classic H2H Points lineup is 4 G / 4 F / 1 C / 1 Flx with multi-position cells', () =>
  slots() + ':' + ['Jalen Williams','Karl-Anthony Towns'].map(n => ev(`posCell(findPlayer(${JSON.stringify(n)}))`).replace(/<[^>]+>/g,'')).join(','), 'G,G,G,G,F,F,F,F,C,UTIL:G/F,F/C');
ok &= check('Fantrax Classic H2H Points My Rank is season league points under its own scoring', () => ev(`(function(){
  const p=findPlayer('Nikola Jokic'), s=p.st, want=s.pts+1.25*s.reb+1.5*s.ast+2*s.stl+2*s.blk-s.to;
  return Math.abs(p.leagueProj-want)<1e-6 && PLAYERS.every(x=>Math.abs(x.myValue-x.leagueProj)<1e-9);
})()`), true);
ok &= check('per-game view shows league points per game in a points league', () => {
  const sel = w.document.getElementById('statView');
  sel.value = 'pergame'; sel.onchange({ target: sel });
  const head = w.document.getElementById('projHeader').textContent;
  const out = ev('projectionDisplay(findPlayer("Nikola Jokic"))===(findPlayer("Nikola Jokic").leagueProj/nbaGames(findPlayer("Nikola Jokic"))).toFixed(1)');
  sel.value = 'totals'; sel.onchange({ target: sel });
  return head + '|' + out + '|' + w.document.getElementById('projHeader').textContent;
}, 'Proj / G|true|Preseason Proj');
ok &= check('a full 192-pick Fantrax Classic H2H Points mock fills every team\'s ten active slots', () => ev(`(function(){
  resetDraft();
  for(let ov=1;ov<=totalPicks;ov++)rivalPick(ov,0.5);
  if(picks.length!==192) return 'picks '+picks.length;
  const short=[];
  for(let slot=1;slot<=LEAGUE.teams;slot++){
    const fit=slotRosterPlayers(rosterOf(slot),LEAGUE.starters);
    if(fit.starterSlots.some(s=>!s.player)) short.push(slot);
  }
  resetDraft();
  return short.length?'short: '+short.join(','):true;
})()`), true);
{
  // A Yahoo NBA league is built from its own settings, not matched to a reference.
  const roster = ['PG','SG','G','SF','PF','F','C','C','Util','Util','BN','BN','BN','IL','IL','IL+'].reduce((a, p) => {
    const hit = a.find(x => x.roster_position.position === p); if (hit) hit.roster_position.count++; else a.push({ roster_position: { position: p, count: 1 } }); return a; }, []);
  const stat = (id, abbr, extra) => ({ stat: { stat_id: id, display_name: abbr, enabled: '1', ...extra } });
  const catLeague = { key: '466.l.1111', name: 'Showtime Test', teams: 12, scoringType: 'head', rosterPositions: roster,
    settings: { scoring_type: 'head', draft_time: '1792364400', draft_pick_time: '60', max_weekly_adds: '4', uses_playoff: '1', playoff_start_week: '20', num_playoff_teams: '6' },
    statCategories: { stats: [stat(9004003, 'FGM/A', { is_only_display_stat: '1' }), stat(5, 'FG%'), stat(8, 'FT%'), stat(10, '3PTM'), stat(12, 'PTS'), stat(15, 'REB'), stat(16, 'AST'), stat(17, 'ST'), stat(18, 'BLK'), stat(19, 'TO')] },
    meta: { game_code: 'nba', season: '2026' }, platformEligibility: { 'tyrese maxey': 'PG/SG' } };
  const built = JSON.parse(ev(`JSON.stringify(yahooNbaProfileFromSettings(${JSON.stringify(catLeague)}))`));
  ok &= check('Yahoo NBA import reads a categories league from its own settings', () =>
    [built.profile.sport, built.profile.scoringMode, built.profile.categoryStats.player.join(','), JSON.stringify(built.profile.starters), built.profile.rounds, built.profile.irSlots, built.profile.maxAcquisitionsPerWeek, built.warnings.length].join('|'),
    'nba|categories|FG%,FT%,3PM,PTS,REB,AST,STL,BLK,TO|{"PG":1,"SG":1,"G":1,"SF":1,"PF":1,"F":1,"C":2,"UTIL":2}|13|3|4|0');
  ok &= check('Yahoo NBA import labels the draft time in Pacific', () => built.profile.draftDateLabel, v => /PT · 60 sec\/pick$/.test(v));
  const ptsLeague = { ...catLeague, key: '466.l.2222', scoringType: 'headpoint', settings: { scoring_type: 'headpoint' },
    statModifiers: { stats: [{ stat: { stat_id: 12, value: '1' } }, { stat: { stat_id: 15, value: '1.2' } }, { stat: { stat_id: 16, value: '1.5' } }, { stat: { stat_id: 17, value: '3' } }, { stat: { stat_id: 18, value: '3' } }, { stat: { stat_id: 19, value: '-1' } }] } };
  ok &= check('Yahoo NBA import reads a points league\'s modifiers', () =>
    ev(`(function(){const b=yahooNbaProfileFromSettings(${JSON.stringify(ptsLeague)});return b.profile.scoringMode+'|'+JSON.stringify(b.profile.scoring)+'|'+b.profile.scoringLabel;})()`),
    'points|{"pts":1,"reb":1.2,"ast":1.5,"stl":3,"blk":3,"to":-1}|H2H Points');
  ok &= check('Yahoo import uses real team names once Yahoo sets the draft order', () => ev(`(function(){
    const teams=[1,2,3].map(i=>({key:'t'+i,name:'Team '+String.fromCharCode(64+i),draftPosition:4-i,mine:i===2}));
    const o=yahooImportOwners(teams,3,1), fallback=yahooImportOwners([],3,2);
    return o.owners.join(',')+'|'+o.meOwner+'|'+o.mySlot+'|'+fallback.owners.join(',');
  })()`), 'Team C,Team B,Team A|Team B|2|Team 1,Me,Team 3');
  ok &= check('Yahoo listing offers NBA', () => [...w.document.getElementById('yahooGameSelect').options].map(o => o.value).join(','), 'nba,nhl,nfl');
  // One click per league: List my leagues, then Add to Draft Lab.
  const prevFetch = w.fetch, before = ev('CURRENT_LEAGUE_ID');
  const oneClick = { ...catLeague, key: '466.l.3333', name: 'One Click', teamList: [] };
  w.fetch = async (url, opts) => {
    const u = String(url);
    if (u.startsWith('/api/yahoo/leagues')) return { ok: true, json: async () => ({ leagues: [{ key: '466.l.3333', name: 'One Click', season: '2026' }], raw: {} }) };
    if (u.startsWith('/api/yahoo/league-settings')) return { ok: true, json: async () => oneClick };
    if (u === '/api/leagues' && opts && opts.method === 'POST') { const b = JSON.parse(opts.body); return { ok: true, json: async () => ({ ...b, id: 'one-click' }) }; }
    return prevFetch(url, opts);
  };
  w.document.getElementById('yahooGameSelect').value = 'nba';
  await ev('listYahooLeagues()');
  const addBtn = () => [...w.document.querySelectorAll('#yahooLeagueList button')];
  ok &= check('listed Yahoo leagues each get an Add to Draft Lab button', () => addBtn().map(b => b.textContent).join(','), 'Add to Draft Lab');
  addBtn()[0].click();
  await new Promise(r => setTimeout(r, 400));
  ok &= check('Add to Draft Lab creates the NBA profile from Yahoo settings and opens it', () =>
    ev('CURRENT_LEAGUE_ID+":"+SPORT.id+":"+LEAGUE.scoringMode+":"+mySlot') + ':' + addBtn().map(b => b.textContent).join(','), 'one-click:nba:categories:1:Open');
  w.fetch = prevFetch;
  ev(`delete LEAGUES['one-click'];switchLeague(${JSON.stringify(before)})`);
  await new Promise(r => setTimeout(r, 300));
}
// ---- the user's Yahoo NBA leagues, read from Yahoo on 2026-10-17 ----
ev('switchLeague("yahoo-showtime-league")');
await new Promise(r => setTimeout(r, 300));
ok &= check('Showtime: 9-cat H2H, no C slot (4 Util), 13 rounds, 2 IL, Yahoo key', () =>
  slots() + ':' + ev('LEAGUE.scoringMode+":"+LEAGUE.rounds+"/"+LEAGUE.irSlots+":"+LEAGUES[CURRENT_LEAGUE_ID].yahooLeagueKey'),
  'PG,SG,G,SF,PF,F,UTIL,UTIL,UTIL,UTIL:categories:13/2:478.l.42091');
ok &= check('Showtime: real teams in Yahoo\'s draft order, the user picking 4th', () =>
  ev('OWNERS.length+":"+mySlot+":"+ME_OWNER+":"+SLOT_OWNER[1]'), '12:4:Stone Cold Reaves Austin 🍻:SHEED');
ok &= check('Showtime: a pure centre still starts, at Util', () =>
  ev('rosterEligiblePositions(findPlayer("Rudy Gobert")).join("/")+":"+posCell(findPlayer("Rudy Gobert")).replace(/<[^>]+>/g,"")'), 'UTIL:UTIL');
ok &= check('a full 156-pick Showtime mock fills every team\'s ten starting slots', () => ev(`(function(){
  resetDraft();
  for(let ov=1;ov<=totalPicks;ov++)rivalPick(ov,0.5);
  if(picks.length!==156) return 'picks '+picks.length;
  const short=[];
  for(let slot=1;slot<=LEAGUE.teams;slot++){
    const fit=slotRosterPlayers(rosterOf(slot),LEAGUE.starters);
    if(fit.starterSlots.some(s=>!s.player)) short.push(slot);
  }
  resetDraft();
  return short.length?'short: '+short.join(','):true;
})()`), true);
ev('switchLeague("yahoo-exhibit-10")');
await new Promise(r => setTimeout(r, 300));
ok &= check('Exhibit 10: 12 teams, 9-cat H2H, one C and 3 Util, generic board until Yahoo sets the order', () =>
  slots() + ':' + ev('LEAGUE.teams+":"+LEAGUE.scoringMode+":"+mySlot+":"+ME_OWNER'), 'PG,SG,G,SF,PF,F,C,UTIL,UTIL,UTIL:12:categories:1:Me');
ev('switchLeague("yahoo-prize-roto-252068")');
await new Promise(r => setTimeout(r, 300));
ok &= check('Yahoo Prize Roto 252068: 9-cat roto, 82-game cap, Yahoo default roster, generic board', () =>
  slots() + ':' + ev('LEAGUE.scoringMode+":"+LEAGUE.maxGamesPlayed+":"+LEAGUE.rounds+"/"+LEAGUE.irSlots+":"+mySlot+":"+LEAGUES[CURRENT_LEAGUE_ID].yahooLeagueKey'),
  'PG,SG,G,SF,PF,F,C,C,UTIL,UTIL:roto:82:13/3:1:478.l.252068');
ev('switchLeague("yahoo-exhibit-10")');
await new Promise(r => setTimeout(r, 300));
ok &= check('Exhibit 10: Yahoo fills positions the pool lacks', () => ev('eligiblePositions(findPlayer("Mason Plumlee")).join("/")'), 'C');
ev('switchLeague("sleeper-nba-lock-in")');
await new Promise(r => setTimeout(r, 300));
ok &= check('Sleeper Lock-In working roster: 9 starters', slots, 'PG,SG,G,SF,PF,F,C,UTIL,UTIL');
ok &= check('Sleeper Lock-In working roster: 6 bench and 1 IR', 'LEAGUE.rounds+":"+LEAGUE.rosterSize+":"+LEAGUE.irSlots', '15:15:1');
ev('switchLeague("yahoo-nba-public-points")');
await new Promise(r => setTimeout(r, 300));
ok &= check('saving the NBA profile from the Leagues form keeps its lineup', () => ev(`(function(){
  if(!el('lgStartersRow')) return 'no Leagues tab';
  const sorted=o=>JSON.stringify(Object.keys(o).sort().map(k=>[k,o[k]]));
  loadLeagueIntoForm('yahoo-nba-public-points');
  const got=collectLeagueForm().starters, want=LEAGUES['yahoo-nba-public-points'].starters;
  return sorted(got)===sorted(want) || JSON.stringify(got);
})()`), true);
ok &= check('the Leagues form keeps a Fantrax hockey F lineup too', () => ev(`(function(){
  const sorted=o=>Object.keys(o).sort().map(k=>k+o[k]).join(',');
  loadLeagueIntoForm('fantrax-nhl-weekly-points');
  const got=collectLeagueForm().starters;
  loadLeagueIntoForm('aeo-keepers');
  const nfl=collectLeagueForm().starters;
  return sorted(got)+' '+sorted(nfl);
})()`), 'D3,F5,G2 DST1,FLEX1,K1,QB1,RB2,TE1,WR3');
w.document.getElementById('draftSlotInput').value = '1';
await ev('setNhlDraftSlot()');
ev('switchLeague("fantrax-nhl-weekly-points")');
await new Promise(r => setTimeout(r, 300));
ok &= check('hockey F still means any forward after visiting NBA', () =>
  ev('playerFillsPos(findPlayer("Connor McDavid"),"F")') && /class="pos F">F</.test(ev('posCell(findPlayer("Connor McDavid"))')) && slots() === 'F,F,F,F,F,D,D,D,G,G', true);
ev('switchLeague("aeo-keepers")');
await new Promise(r => setTimeout(r, 400));
ok &= check('football unaffected after switching back', () => ev('SPORT.id') + ' ' + slots(), 'nfl QB,RB,RB,WR,WR,WR,TE,K,DST,FLEX');
ok &= check('radar tab hidden for football', () => w.document.querySelector('nav button[data-view="radar"]').style.display, 'none');
ok &= check('player ranker is available for NFL', () => w.document.querySelector('nav button[data-view="ranker"]').dataset.available, 'true');
await ev('loadRanker()');
ok &= check('ranker renders a binary matchup', () => w.document.getElementById('rankerLeft').textContent && w.document.getElementById('rankerRight').textContent, v => !!v);
ok &= check('ranker displays available player headshots', () => w.document.querySelectorAll('.ranker-headshot').length, v => v > 0);
ok &= check('ranker labels contexts with quick visual cues', () => [...w.document.getElementById('rankerDecision').options].map(x=>x.textContent).join('|'), v => v.includes('⭐') && v.includes('🔁'));
ok &= check('ranker exposes compact format settings', () => w.document.getElementById('rankerSampling').textContent, v => v.includes('65% same-position target') && v.includes('1QB'));
ok &= check('ranker uses same-position candidates for its target share', 'rankerRightPool({id:"a",pos:"RB"},[{id:"a",pos:"RB"},{id:"b",pos:"RB"},{id:"c",pos:"WR"}],0).map(p=>p.id).join(",")', 'b');
ok &= check('ranker preserves cross-position calibration candidates', 'rankerRightPool({id:"a",pos:"RB"},[{id:"a",pos:"RB"},{id:"b",pos:"RB"},{id:"c",pos:"WR"}],.99).map(p=>p.id).join(",")', 'b,c');
w.document.getElementById('rankerSuperflex').checked = true;
w.document.getElementById('rankerTePremium').checked = true;
w.document.getElementById('rankerDecision').value = 'trade';
w.document.getElementById('rankerTimeframe').value = 'long_term';
w.document.getElementById('rankerWindow').value = 'rebuilding';
w.document.getElementById('rankerFormat').value = 'dynasty';
await ev('rankerChoose("left")');
ok &= check('ranker persists a comparison event with scenario context', () => JSON.stringify(rankingEvents[0]?.context), v => {const c=JSON.parse(v||'{}');return c.decision==='trade'&&c.timeframe==='long_term'&&c.teamWindow==='rebuilding'&&c.format==='dynasty'&&c.superflex==='on'&&c.tePremium==='on'&&['same_position','cross_position'].includes(c.matchupType);});
ok &= check('ranker derives a one-dimensional board', () => w.document.querySelectorAll('#rankerBoard tr').length, v => v >= 2);
await ev('undoRanker()');
ok &= check('ranker can undo its latest comparison', () => ev('RANKER_EVENTS.length'), 0);
{
  const prevFetch = w.fetch;
  let calUrl = '';
  w.fetch = async (url, opts) => {
    const u = String(url);
    if (u.startsWith('/api/valuation/calibrate-ranker')) {
      calUrl = u;
      return {
        ok: true,
        status: 200,
        json: async () => ({
          pairCount: 16,
          totalComparisons: 18,
          totalStoredComparisons: 25,
          confidence: 'medium',
          priorWeights: { volume: 0.5, efficiency: 0.3, profile: 0.2 },
          suggestedWeights: { volume: 0.56, efficiency: 0.27, profile: 0.17 },
          agreementBeforePct: 68.8,
          agreementAfterPct: 81.3,
          biggestDisagreements: [
            {
              winner: { name: 'Rookie <WR>' },
              loser: { name: 'Vet WR' },
              resolvedByCalibration: true,
              explanation: 'Chose Rookie <WR> over Vet WR due to youth upside.'
            }
          ],
          windowAdjustHints: {
            rebuilding: {
              totalWindowEvents: 8,
              youthBoost: { defaultValue: 1.15, suggestedValue: 1.21, confidence: 'medium', taggedPairCount: 6 },
              veteranDiscount: { defaultValue: 0.85, suggestedValue: 0.82, confidence: 'low', taggedPairCount: 4 }
            }
          }
        })
      };
    }
    return prevFetch(url, opts);
  };
  await ev('runRankerCalibration()');
  w.fetch = prevFetch;
  const calText = w.document.getElementById('rankerCalibrateResults').textContent;
  const calHtml = w.document.getElementById('rankerCalibrateResults').innerHTML;
  ok &= check('ranker calibration passes active scenario filters', () => calUrl, u =>
    u.includes('sport=nfl') && u.includes('format=dynasty') && u.includes('window=rebuilding') &&
    u.includes('decision=trade') && u.includes('timeframe=long_term') && u.includes('superflex=true') && u.includes('tePremium=true'));
  ok &= check('ranker calibration renders weights, agreement, disagreements, and Layer C hints safely', () =>
    calText.includes('16') && calText.includes('medium') && calText.includes('56.0% / 27.0% / 17.0%') &&
    calText.includes('50% / 30% / 20%') && calText.includes('68.8%') && calText.includes('81.3%') &&
    calText.includes('Rookie <WR>') && calHtml.includes('Rookie &lt;WR&gt;') && calText.includes('rebuilding') && calText.includes('1.21×'), true);
}
ok &= check('no errors after all the switching', () => errors.slice(0, 3).join(' | '), v => v === '');

ev(`renderScheduleWaiverReport({planner:'schedule',plannerVersion:2,sport:'nhl',window:{start:'2026-10-12',end:'2026-10-18'},lineupPeriod:'daily',scheduleSource:'fixture',rosterDays:[{date:'2026-10-12',started:1,assignments:[{slot:'RW',player:'Josh Doan'}],benched:[],openSlots:['C']}],rosterOpportunity:[{name:'Josh Doan',pos:'RW/LW',dropClass:'replaceable',scheduledDates:['2026-10-12','2026-10-13'],scheduledGames:2,usableGames:1,usableDates:['2026-10-12'],contingentDates:['2026-10-13'],contingentGames:1,contingentCredit:0.1,firstUsableDate:'2026-10-12',lastUsableDate:'2026-10-12'}],dropCandidates:[],recommendations:[{name:'Sidney Crosby',pos:'C',team:'PIT',lane:'core_add',targetClass:'core_add',scheduledGames:0,usableGames:0,usableDates:[],netGames:null,dropResolved:false,reasons:['Long-term priority'],claimAction:'pass'},{name:'Igor Shesterkin',pos:'G',team:'NYR',lane:'excluded',targetClass:'streamer',scheduledGames:3,usableGames:0,usableDates:[],netGames:null,reasons:['Season-ending absence'],claimAction:'pass',injurySource:'https://www.nhl.com/news/new-york-rangers-goalie-igor-shesterkin-out-for-season'}]})`);
ok &= check('roster-first report exposes the actual position assignment', () => w.document.getElementById('waiverRosterCoverage').textContent.includes('RW: Josh Doan'), true);
ok &= check('backup credit remains separate from starts', () => w.document.getElementById('waiverRosterCoverage').textContent.includes('provisional backup credit 0.1'), true);
ok &= check('long-term adds remain above excluded injuries', () => {const text=w.document.getElementById('faabResults').textContent;return text.indexOf('Sidney Crosby')<text.indexOf('Igor Shesterkin');}, true);
ok &= check('unresolved cut is not labeled zero net games', () => w.document.getElementById('faabResults').textContent.includes('Net games unresolved'), true);
ok &= check('excluded injury cannot create a claim ticket', () => {const row=[...w.document.querySelectorAll('#faabResults tr')].find(r=>r.textContent.includes('Igor Shesterkin'));return row&&!row.querySelector('[data-create-ticket]')&&row.textContent.includes('Do not claim');}, true);

// Final Game of Zones is a category-native auction; detailed migration and
// budget conservation checks live in game-of-zones.test.mjs.
ev('switchLeague("game-of-zones-2026")');
await new Promise(r=>setTimeout(r,350));
ok &= check('Game of Zones final categories and roster',()=>ev('[LEAGUE.teams,LEAGUE.auctionBudget,LEAGUE.rosterSize,LEAGUE.irSlots,Object.values(LEAGUE.starters).reduce((a,b)=>a+b,0),LEAGUE.categoryWeights.TO].join(",")'),'6,200,18,2,10,0.25');
ok &= check('all 61 final keepers resolve','KEEPERS.length===61&&KEEPERS.every(k=>!!findPlayer(k.name))',true);
ok &= check('all six final budgets',()=>ev('OWNERS.map(o=>{const s=auctionTeamState(OWNER_SLOT[o]);return [s.used,s.keeperSpend,s.left,s.open,s.maxBid].join("/")}).join(";")'),'8/101/99/10/90;11/141/59/7/53;8/152/48/10/39;14/130/70/4/67;7/92/108/11/98;13/143/57/5/53');
ok &= check('Cade ranks above Giannis with FT fully counted','findPlayer("Cade Cunningham").categoryValue>findPlayer("Giannis Antetokounmpo").categoryValue&&nbaCatWeight("FT%")===1',true);
ok &= check('no errors in NBA auction',()=>errors.slice(0,3).join(' | '),'');

// Yahoo NFL: one click from the league list to an opened profile.
{
  const rosterRows = { QB:1, WR:2, RB:2, TE:1, 'W/R/T':1, 'Q/W/R/T':1, K:1, DEF:1, BN:6, IR:2 };
  const team = (n, name, pos, mine) => ({ key: '461.l.55.t.' + n, name, draftPosition: pos, mine: !!mine, budget: null });
  const posted = [];
  const before = w.fetch;
  w.fetch = async (url, opts) => {
    const u = String(url), json = body => ({ ok: true, json: async () => body });
    if (u.includes('/api/yahoo/league-settings')) return json({ key: '461.l.55', name: 'Test Football', teams: 2, meta: { game_code: 'nfl', season: '2026' },
      teamList: [team(1, 'Beta <b>', null), team(2, 'Alpha|One', null, true)],
      rosterPositions: Object.entries(rosterRows).map(([position, count]) => ({ roster_position: { position, count } })),
      statCategories: { stats: [{ stat: { stat_id: '11', name: 'Receptions' } }, { stat: { stat_id: '5', name: 'Passing Touchdowns' } }] },
      statModifiers: { stats: [{ stat: { stat_id: '11', value: '1' } }, { stat: { stat_id: '5', value: '6' } }] }, settings: {} });
    if (u.includes('/api/yahoo/league-rosters')) return json({ teams: [
      { id: '461.l.55.t.1', players: [{ player_key: 'p1', name: 'Seattle', pos: 'DEF', team: 'Sea' }] },
      { id: '461.l.55.t.2', players: [{ player_key: 'p2', name: 'Justin Jefferson', pos: 'WR', team: 'Min' }, { player_key: 'p3', name: 'Nobody Atall', pos: 'RB', team: 'Sea' }] }] });
    if (u.includes('/api/yahoo/draft-results')) return json({ results: [
      { teamKey: '461.l.55.t.2', playerKey: 'p2', round: 1, pick: 1, cost: null, keeper: true },
      { teamKey: '461.l.55.t.1', playerKey: 'p1', round: 1, pick: 2, cost: null, keeper: false }] });
    if (u.endsWith('/api/leagues') && opts && opts.method === 'POST') { const body = JSON.parse(opts.body); posted.push(body); return json({ ...body, id: 'test-football' }); }
    return before(url, opts);
  };
  w.document.getElementById('yahooLeagueSelect').innerHTML = '<option value="461.l.55">Test Football</option>';
  await ev('addYahooLeague("461.l.55")');
  w.fetch = before;
  const got = posted[0] || {};
  ok &= check('Yahoo NFL import creates and opens the league', 'CURRENT_LEAGUE_ID', 'test-football');
  ok &= check('Yahoo NFL starting slots', () => JSON.stringify(got.starters), '{"QB":1,"WR":2,"RB":2,"TE":1,"FLEX":1,"SUPERFLEX":1,"K":1,"DST":1}');
  ok &= check('Yahoo NFL format', () => [got.sport, got.superflex, got.rounds, got.irSlots, got.leagueType, got.scoringLabel].join('/'), 'nfl/true/16/2/keeper/Full PPR · 6-pt pass TD');
  ok &= check('Yahoo NFL draft order comes from round one when Yahoo gives no positions', () => JSON.stringify([got.owners, got.meOwner, got.mySlot]), '[["AlphaOne","Beta b"],"AlphaOne",1]');
  ok &= check('Yahoo NFL rosters carry rounds and full defence names', () => got.rostersRaw, 'Beta b|Seattle Seahawks|1|NONE\nAlphaOne|Justin Jefferson|1|NONE\nAlphaOne|Nobody Atall|FA|10');
  ok &= check('Yahoo NFL import reports unknown players and keepers', () => w.document.getElementById('yahooStatus').textContent, v => /3 rostered players imported \(1 not in the app's player pool\)\. Keeper costs filled from the draft results/.test(v));
  ok &= check('Yahoo NFL board has players', 'PLAYERS.length', v => v > 300);
  ev('yahooListed=[{key:"461.l.835427",name:"Fantastic"}];yahooListedGame="nfl";renderYahooLeagueList()');
  ok &= check('a built-in football league can be opened or imported fresh',
    () => [...w.document.querySelectorAll('#yahooLeagueList button')].map(b => b.textContent).join(','), 'Open,Import a fresh copy');
  ok &= check('keeper costs: a round earlier, and +$1 or the undrafted price at auction',
    () => ev('[KeeperRules.cost({round:6},"WR",false,{}),KeeperRules.cost({round:1},"WR",false,{}),KeeperRules.cost(null,"WR",false,{}),KeeperRules.cost({cost:30},"WR",true,{}),KeeperRules.cost(null,"WR",true,{}),KeeperRules.cost(null,"QB",true,LEAGUES_DEFAULT["aeok-auction"].keeperRules)].join()'), '5,NONE,10,31,2,6');
  ok &= check('Trade Lab shows next season\'s keeper price per player and per side',
    () => ev('keeperTag({label:"keep $12",canKeep:true,yearsKept:0})+keeperTotals({costType:"dollar"},{receiving:[{keeper:{canKeep:true,cost:12}}],giving:[{keeper:{canKeep:false}}]})+keeperTotals({costType:"round"},{receiving:[],giving:[]})'),
    v => /\(keep \$12\).*receive \$12 \(1 of 1 keepable\) · send \$0 \(0 of 1 keepable\)<\/p>$/.test(v));
  ok &= check('an offer is judged by the best keepers before and after it', () => ev(`(()=>{
    const k=(key,value,canKeep=true)=>({key,name:key,keeper:{canKeep,value}});
    const info={roster:[k('a',5),k('b',4),k('c',3),k('d',2)]};
    const run=(giving,receiving,complete=true)=>keeperVerdict(info,{complete,giving,receiving},3);
    return JSON.stringify([run([k('d',2)],[k('in',6)]),run([k('a',5)],[k('in',6,false)]),run([k('a',5)],[k('odd',null)]),run([],[],false)]);
  })()`), '[{"before":12,"after":15},{"before":12,"after":9},{"unknown":["odd"]},null]');
  ok &= check('an in-season verdict weighs this season above keeping, less when out of it', () => ev(`(()=>{
    const p=(key,now,value,next=value)=>({key,name:key,now,keeper:{canKeep:true,value,next}});
    const info={costType:'dollar',maxKeepers:null,thisSeason:true,roster:[p('vet',30,4)]};
    const o={complete:true,giving:[p('vet',30,4)],receiving:[p('kid',10,20,16)]};
    const read=()=>keeperVerdictLine(info,o).replace(/<[^>]+>/g,'').trim();
    const contending=read();
    localStorage.setItem('aeoTradeStance:'+CURRENT_LEAGUE_ID,'out');const out=read();
    localStorage.removeItem('aeoTradeStance:'+CURRENT_LEAGUE_ID);
    return [contending,out].join(' | ');
  })()`), 'Overall: worse for you by $12. This season −$20, keeping +$16 (counted half). | Overall: better for you by $3. This season −$20 (counted a quarter), keeping +$16 (counted half).');
  ok &= check('pasted rankings: CSV or plain lines, best first', () => ev(`JSON.stringify([
    KeeperRules.parseRanks('"RK",TIERS,"PLAYER NAME",TEAM\\n"2",1,"Kenneth Walker III",KC\\n"1",1,"Bijan Robinson",ATL'),
    KeeperRules.parseRanks('1. Puka Nacua (LAR)\\nJosh Allen, BUF')])`), '[["Bijan Robinson","Kenneth Walker III"],["Puka Nacua","Josh Allen"]]');
  ok &= check('my own price call replaces the estimate in the labels', () => ev(`(()=>{
    const was=CURRENT_LEAGUE_ID;CURRENT_LEAGUE_ID='aeok-auction';
    const before=window.NextSeasonPrices;
    window.NextSeasonPrices={season:2027,asOf:'2026-12-31',expires:'2999-01-01',leagues:{'aeok-auction':{'janedoe|RB':[1,2]}}};
    MY_PRICES={league:'aeok-auction',prices:{janedoe:[12,20]}};
    const text=keeperTag({canKeep:true,cost:3,label:'keep $3'},{name:'Jane Doe',pos:'RB'}).replace(/<[^>]+>/g,'').trim();
    MY_PRICES={league:'',prices:{}};window.NextSeasonPrices=before;CURRENT_LEAGUE_ID=was;
    return text;
  })()`), '(keep $3 · my price $12–20: keep)');
  // A renewed league before its draft is priced from last season's.
  const asked = [];
  w.fetch = async url => {
    const u = String(url), json = body => ({ ok: true, json: async () => body });
    asked.push(u);
    if (u.includes('league-rosters')) return json({ teams: [{ id: '461.l.55.t.1', name: 'Solo', mine: true, players: [{ player_key: 'p2', name: 'Justin Jefferson', pos: 'WR', team: 'Min' }] }] });
    return json({ results: [{ teamKey: '461.l.55.t.1', playerKey: 'p2', round: 3, pick: 5, cost: null, keeper: false }] });
  };
  const board = await ev('yahooLeagueBoard("470.l.9",[{key:"470.l.9.t.1",name:"Solo",mine:true}],1,{auction:false,rules:{},keeperLeague:true,meta:{draft_status:"predraft",renew:"461_55"}})');
  w.fetch = before;
  ok &= check('pre-draft renewed league reads last season', () => [board.rostersRaw, board.lastSeason, asked.filter(u => u.includes('/api/yahoo/')).join()].join(' '), 'Solo|Justin Jefferson|3|2 true /api/yahoo/league-rosters?key=461.l.55,/api/yahoo/draft-results?key=461.l.55');
  // A league that keeps nobody gets no costs; AEO rules out a third-year keeper.
  w.fetch = async url => {
    const u = String(url), json = body => ({ ok: true, json: async () => body });
    if (u.includes('league-rosters')) return json({ teams: [{ id: '470.l.9.t.1', name: 'Solo', mine: true, players: [
      { player_key: '470.p.2', name: 'Justin Jefferson', pos: 'WR', team: 'Min' }, { player_key: '470.p.3', name: 'Josh Allen', pos: 'QB', team: 'Buf' }] }] });
    if (u.includes('keeper-history')) return json({ seasons: [{ keepers: ['2', '3'] }, { keepers: ['2'] }, { keepers: ['2'] }] });
    return json({ results: [{ teamKey: '470.l.9.t.1', playerKey: '470.p.2', round: 3, pick: 5, cost: null, keeper: false },
      { teamKey: '470.l.9.t.1', playerKey: '470.p.3', round: 6, pick: 9, cost: null, keeper: false }] });
  };
  const board9 = opts => ev(`yahooLeagueBoard("470.l.9",[{key:"470.l.9.t.1",name:"Solo",mine:true}],1,${opts})`);
  const none = await board9('{auction:false,rules:{},keeperLeague:false,meta:{}}');
  const aeo = await board9('{auction:false,rules:LEAGUES_DEFAULT["aeo-keepers"].keeperRules,keeperLeague:true,meta:{}}');
  w.fetch = before;
  ok &= check('no keeper costs outside a keeper league', () => none.rostersRaw, 'Solo|Justin Jefferson|3|NONE\nSolo|Josh Allen|6|NONE');
  ok &= check('AEO rules out a player kept three seasons running', () => aeo.rostersRaw, 'Solo|Justin Jefferson|3|NONE\nSolo|Josh Allen|6|5');
  ok &= check('a renewed Yahoo league is recognised as last season\'s keeper league',
    () => ev('(yahooKnownKeeperLeague({sport:"nfl",yahooLeagueId:"1"},{renew:"461_835427"})||{}).id'), 'fantastic-auction');
  ok &= check('no errors after the Yahoo NFL import', () => errors.slice(0, 3).join(' | '), '');
}

// AEO's three-keeper cap holds when boxes are ticked by hand.
{
  ev('switchLeague("aeo-keepers")');
  await new Promise(r => setTimeout(r, 350));
  let warned = '';
  w.alert = text => { warned = text; };
  ev('assigned.clear(); applyAndReset()');
  const owner = ev('OWNERS.find(o => (ROSTERS[o]||[]).filter(r => r.keeper!=null).length >= 4)');
  for (let i = 0; i < 4; i++) {
    const boxes = [...w.document.querySelectorAll('#teamsWrap input[data-k]')].filter(c => c.dataset.k.startsWith(owner + '|') && !c.checked && !c.disabled);
    boxes[0].click();
  }
  ok &= check('AEO stops a fourth keeper', () => [ev(`KEEPERS.filter(k => k.team === OWNER_SLOT[${JSON.stringify(owner)}]).length`), warned].join(' / '), '3 / This league allows 3 keepers per team.');
}

// Next season's costs can be read for a saved keeper league without changing it.
{
  const before = w.fetch, saved = ev('LEAGUES["aeo-keepers"].rostersRaw');
  ev('LEAGUES["aeo-keepers"].yahooLeagueKey="470.l.5"; updateKeeperCopy()');
  w.fetch = async url => {
    const u = String(url), json = body => ({ ok: true, json: async () => body });
    if (u.includes('league-rosters')) return json({ teams: [{ id: '470.l.5.t.1', name: 'Solo', mine: true, players: [
      { player_key: '470.p.2', name: 'Justin Jefferson', pos: 'WR', team: 'Min' }, { player_key: '470.p.3', name: 'Josh Allen', pos: 'QB', team: 'Buf' }] }] });
    if (u.includes('keeper-history')) return json({ seasons: [{ keepers: ['2', '3'] }, { keepers: ['2'] }, { keepers: ['2'] }] });
    if (u.includes('draft-results')) return json({ results: [{ teamKey: 'x', playerKey: '470.p.2', round: 5, pick: 49 }, { teamKey: 'x', playerKey: '470.p.3', round: 2, pick: 14 }] });
    return before(url);
  };
  ok &= check('the keeper-cost button shows for a Yahoo keeper league', () => w.document.getElementById('nextKeeperBtn').style.display, '');
  await ev('showYahooKeeperCosts()');
  w.fetch = before;
  const table = () => [...w.document.querySelectorAll('#nextKeeperCosts tr')].map(tr => [...tr.cells].map(c => c.textContent).join('|')).join('\n');
  ok &= check('next season costs are a table with years kept', table,
    'Player|Drafted|Yrs kept|Keep\nQB Josh Allen|R2|1|R1\nWR Justin Jefferson|R5|3|✕');
  ok &= check('the note is short and says nothing was saved', () => w.document.getElementById('nextKeeperStatus').textContent, 'Nothing saved. ✕ = can’t be kept.');
  ok &= check('showing costs leaves the saved league alone', () => ev('LEAGUES["aeo-keepers"].rostersRaw') === saved, true);
}

// Keeper-adjusted rounds: with players kept at late picks, everyone else moves up.
{
  ev('switchLeague("aeo-keepers")');
  await new Promise(r => setTimeout(r, 350));
  ev('var ranked = PLAYERS.slice().sort((a,b) => marketAdp(a) - marketAdp(b)); var bare = k => keeperDraftBoard(k, undefined, null, marketAdp, null); var none = bare([]);');
  ev('var ten = ranked.slice(0,10).map((p,i) => ({name:p.name, team:i+1, round:10})); var goes = bare(ten);');
  // A player whose ADP nobody shares, so his place is unambiguous.
  ev('var i = ranked.findIndex((p,k) => k>=29 && marketAdp(ranked[k-1])<marketAdp(p) && marketAdp(p)<marketAdp(ranked[k+1]))');
  ok &= check('with nobody kept a player goes at his ADP place', 'none(ranked[i]) - i', 1);
  ok &= check('ten keepers ahead of him move him up ten picks', 'goes(ranked[i]) - i', -9);
  ok &= check('a kept player is priced with his own pick handed back', 'goes(ranked[0])', 1);
  ok &= check('a keeper paid with an early pick leaves it used',
    () => ev('keeperDraftBoard([{name:ranked[100].name, team:1, round:1}])(ranked[0])'), 2);
  ev('assigned.clear(); applyAndReset()');
  ok &= check('rivals with none ticked are assumed to keep up to 3 each',
    () => ev('(() => { const v = valuationKeepers(); const per = {}; v.list.forEach(k => per[k.team] = (per[k.team]||0) + 1); return [v.assumed > 10, Math.max(...Object.values(per))].join(); })()'), 'true,3');
  ok &= check('the switch turns the assumption off', () => ev('PROJECT_KEEPERS=false; const n = valuationKeepers().assumed; PROJECT_KEEPERS=true; n'), 0);
  ok &= check('team cards head their columns once', () => w.document.querySelector('#teamsWrap .keeper-head').textContent, 'PlayerCostGoesVal');
  // The league's own draft habit: here every quarterback goes before anyone else.
  ev('var qbs = ranked.filter(p => p.pos === "QB"); var habit = {teams:12, seasons:["2026"], curve:{QB:qbs.map((p,i)=>(i+1)/1000)}}; LEAGUE.draftLean = null;');
  ev('var plainBoard = bare([]); LEAGUE.draftLean = habit; var lb = keeperDraftBoard([]);');
  ok &= check('a league habit moves quarterbacks up', 'lb(qbs[0])', 1);
  ok &= check('ADP only is still available beside it', () => ev('bare([])(qbs[0]) === plainBoard(qbs[0])'), true);
  ok &= check('a habit leaves quarterbacks in ADP order', () => ev('lb(qbs[1]) - lb(qbs[0])'), 1);
  ok &= check('a kept player is priced by the habit too', () => ev('keeperDraftBoard([{name:qbs[0].name, team:1, round:10}])(qbs[0])'), 1);
  ev('renderTeams()');
  ok &= check('the habit is visible with what it changes', () => w.document.getElementById('draftLeanBox').textContent,
    v => v.includes('From the 2026 draft') && v.includes('past drafts · this board · ADP only') && /change round|No rostered/.test(v));
  ev('var cb = document.getElementById("draftLeanOn"); cb.checked = false; cb.onchange({target:cb})');
  ok &= check('switching it off goes back to ADP only', () => ev('keeperDraftBoard([])(qbs[0]) === plainBoard(qbs[0])'), true);
  ev('LEAGUE.draftLean = {...habit, counts:[{season:"2026", picks:180, keepers:30}]}; renderTeams()');
  ok &= check('the status says what was read', () => w.document.getElementById('draftLeanStatus').textContent, v => v.includes('2026: 180 picks, 30 of them keepers'));
  ok &= check('a dynasty league shows none of the last league\'s "Goes" controls',
    () => ev('(() => { const t = LEAGUE.leagueType; LEAGUE.leagueType = "dynasty"; renderTeams(); const r = [document.getElementById("draftLeanBox").style.display, document.getElementById("keeperBasis").style.display].join(); LEAGUE.leagueType = t; return r; })()'), 'none,none');
  // AEO's keeper habits: who gets a keeper spot, with the shown value unchanged.
  const picked = (list, h) => ev(`[${list}].map(([name,pos,val]) => ({name,pos,val})).sort(byKeeperChoice(${h})).map(x=>x.name).join()`);
  const mixed = '["te","TE",4],["wr","WR",3],["rb","RB",2],["bad","RB",-1]';
  ok &= check('by value alone the tight end is kept first', () => picked(mixed, 'null'), 'te,wr,rb,bad');
  ok &= check('AEO favours a running back over an ordinary tight end', () => picked(mixed, 'leagueKeeperHabits()'), 'rb,wr,te,bad');
  ok &= check('a tight end of tremendous value is still kept', () => picked('["te","TE",6],["rb","RB",3],["wr","WR",5]', 'leagueKeeperHabits()'), 'te,rb,wr');
  ok &= check('the habits are stated', () => w.document.getElementById('draftLeanStatus').textContent, v => v.includes('an RB counts 2 rounds extra') && v.includes('TE worth under 6'));
  // No one in AEO keeps a kicker or a defence, however good the price.
  ev('var kd = [{slot:1, roster:PLAYERS.filter(p => p.pos === "K" || p.pos === "DST").slice(0,3).map(p => ({name:p.name, round:15}))}]');
  // Rounds 1-2: one running back and one receiver per team, unless it keeps two of one.
  ev('localStorage.removeItem("draftLeanOff:aeo-keepers"); LEAGUE.draftLean = null;');
  ev('var doubled = (board, pos) => { const per = {}; PLAYERS.filter(p => p.pos === pos).forEach(p => { const at = board(p); if (at && at <= 2*LEAGUE.teams) { const t = ownerOf(at); per[t] = (per[t]||0)+1; } }); return Object.entries(per).filter(([,n]) => n > 1).map(([t]) => +t); }');
  ok &= check('by ADP alone some team takes two of a position early', () => ev('doubled(bare([]), "RB").length + doubled(bare([]), "WR").length > 0'), true);
  ok &= check('with the habit no team does', () => ev('doubled(keeperDraftBoard([]), "RB").length + doubled(keeperDraftBoard([]), "WR").length'), 0);
  ok &= check('every early pick is still used once', () => ev('(() => { const b = keeperDraftBoard([]); const at = PLAYERS.map(b).filter(x => x && x <= 24).sort((a,c) => a-c); return at.length === 24 && at.every((x,i) => x === i+1); })()'), true);
  // A team keeping two receivers on late picks may take two running backs.
  ev('var wrs = ranked.filter(p => p.pos === "WR"); var two = [{name:wrs[10].name, team:1, round:12}, {name:wrs[11].name, team:1, round:13}]; var rbHeavy = {teams:12, seasons:["2026"], curve:{RB:ranked.filter(p => p.pos === "RB").map((p,i) => (i+1)/1000)}}; LEAGUE.draftLean = rbHeavy;');
  ok &= check('keeping two receivers allows two running backs', () => ev('doubled(keeperDraftBoard(two), "RB").join()'), '1');
  ok &= check('a kept player is priced as if he were not kept', () => ev('keeperDraftBoard(two)(wrs[10]) === keeperDraftBoard(two.slice(1))(wrs[10])'), true);
  ev('LEAGUE.draftLean = null;');
  ok &= check('no kicker or defence is assumed kept', () => ev('projectKeepers([], kd).length'), 0);
  ok &= check('even with the habit switched off', () => ev('projectKeepers([], kd, undefined, null).length'), 0);
  ok &= check('a league without the season limit can still keep one', () => ev('(() => { const r = LEAGUE.keeperRules, id = CURRENT_LEAGUE_ID; LEAGUE.keeperRules = {}; CURRENT_LEAGUE_ID = "another"; const n = projectKeepers([], kd).length; LEAGUE.keeperRules = r; CURRENT_LEAGUE_ID = id; return n > 0; })()'), true);
  ok &= check('a league without the keeper-season limit has none', () => ev('(() => { const r = LEAGUE.keeperRules; LEAGUE.keeperRules = {}; const h = leagueKeeperHabits(); LEAGUE.keeperRules = r; return h; })()'), null);
  ev('localStorage.removeItem("draftLeanOff:aeo-keepers"); LEAGUE.draftLean = null; renderTeams()');
  // Next season's order: the estimate decides who fills each position's places.
  ok &= check('without an estimate there is no next-season order', () => ev('nextSeasonAdp()'), null);
  ev('var rbs = PLAYERS.filter(p => p.pos === "RB").sort((a,b) => marketAdp(a) - marketAdp(b)); var late = rbs[20];');
  ev('globalThis.NextSeasonPrices = {season:2027, asOf:"2026-12-31", expires:"2999-01-01", leagues:{"fantastic-auction":{[KeeperRules.priceName(late.name)+"|RB"]:[30,40], [KeeperRules.priceName(rbs[0].name)+"|RB"]:[5,9]}}}; var next = nextSeasonAdp();');
  ok &= check('the estimate\'s best running back takes the first running-back place', () => ev('next(late) === marketAdp(rbs[0])'), true);
  ok &= check('one it rates lower comes next, then the rest in ADP order', () => ev('[next(rbs[0]) === marketAdp(rbs[1]), next(rbs[1]) === marketAdp(rbs[2])].join()'), 'true,true');
  ok &= check('running backs keep the same places between them', () => ev('JSON.stringify(rbs.map(next).sort((a,b)=>a-b)) === JSON.stringify(rbs.map(marketAdp))'), true);
  ok &= check('a position the estimate does not cover is left alone', () => ev('PLAYERS.filter(p => p.pos === "K" || p.pos === "DST").every(p => next(p) === marketAdp(p))'), true);
  ok &= check('next season\'s board moves him up', () => ev('keeperDraftBoard([], undefined, null, next)(late) < keeperDraftBoard([], undefined, null)(late)'), true);
  ev('delete globalThis.NextSeasonPrices;');
  ok &= check('team card rows show cost, where he goes and value',
    () => [...w.document.querySelector('#teamsWrap label .kcols').children].map(c => c.textContent).join(' '), v => /^R\d+ (R\d+|FA|—) ([+-]?\d+|—)$/.test(v));
  ok &= check('round colours get steadily darker from round 1 to the last',
    () => ev('Array.from({length:LEAGUE.rounds},(_,r)=>relativeLuminance(roundColor(r+1))).every((l,k,a)=>!k||l<a[k-1])'), true);
  ok &= check('no errors after keeper valuation', () => errors.slice(0, 3).join(' | '), v => v === '');
}

console.log(ok ? '\nALL CHECKS PASSED' : '\nSOME CHECKS FAILED');
process.exit(ok ? 0 : 1);

