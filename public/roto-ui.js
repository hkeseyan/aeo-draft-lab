// Saved with the active league's setup, never with the public player dataset.
let ROTO_YAHOO_LOADING=false;
let ROTO_LAST_MODEL=null;
// Lineup Budget: each team's remaining game dates, fetched once per team and
// shared across every roster -- never cleared on league switch (team
// schedules are not league-specific). Loads in the background; the model
// below falls back to the flat season horizon until a team's dates arrive.
// NBA and NHL get separate stores (never one shared by team code) because
// the codes themselves collide across sports -- BOS is both the Celtics and
// the Bruins -- so a league switch must never let one sport's cached dates
// answer for the other's team of the same code.
let NBA_SCHEDULE={};
let NBA_SCHEDULE_LOADING=false;
let NHL_TEAM_SCHEDULE={};
let NHL_TEAM_SCHEDULE_LOADING=false;
function teamScheduleStore(){return SPORT.id==='nba'?NBA_SCHEDULE:NHL_TEAM_SCHEDULE;}
function teamScheduleLoading(){return SPORT.id==='nba'?NBA_SCHEDULE_LOADING:NHL_TEAM_SCHEDULE_LOADING;}
// The real remaining date list, not just a count -- what the day-by-day
// calendar simulation needs per player. null means not yet loaded, or a
// fetch that never resolved real games; either way, unknown, not zero.
function teamScheduleDates(team,throughDate){
  const games=teamScheduleStore()[team];
  if(!Array.isArray(games))return null;
  const today=new Date().toISOString().slice(0,10);
  return games.filter(d=>d>=today&&(!throughDate||d<=throughDate));
}
function teamGamesRemaining(team,throughDate){
  const dates=teamScheduleDates(team,throughDate);
  return dates?dates.length:null;
}
// For a weekly-lineup league (Fantrax: one lineup locked per Monday-Sunday
// period, no shared season-long games budget -- see nbaWeeklyInputs below),
// the unit that matters is weeks, not games. Counts only weeks that actually
// contain a scheduled game, so an all-teams-idle week (All-Star break) never
// inflates the count.
function teamWeeksRemaining(team,throughDate){
  const games=teamScheduleStore()[team];
  if(!Array.isArray(games))return null;
  const today=new Date().toISOString().slice(0,10);
  const remaining=games.filter(d=>d>=today&&(!throughDate||d<=throughDate));
  const weeks=new Set(remaining.map(d=>{
    const dt=new Date(d+'T00:00:00Z'),day=(dt.getUTCDay()+6)%7; // Mon=0..Sun=6
    const monday=new Date(dt); monday.setUTCDate(dt.getUTCDate()-day);
    return monday.toISOString().slice(0,10);
  }));
  return weeks.size;
}
async function loadTeamSchedules(teams){
  const nba=SPORT.id==='nba';
  if(teamScheduleLoading()||!teams.length)return;
  if(nba)NBA_SCHEDULE_LOADING=true;else NHL_TEAM_SCHEDULE_LOADING=true;
  const store=teamScheduleStore();
  try{
    const r=await fetch((nba?'/api/nba/schedule':'/api/nhl/team-schedule')+'?teams='+encodeURIComponent(teams.join(',')));
    const data=await r.json();
    if(data&&data.teams)Object.assign(store,data.teams);
  }catch{}
  // Every requested team is marked attempted after one try, success or not
  // -- a non-array sentinel for a team the API never resolved (or a test/mock
  // that returns no schedule data), which teamGamesRemaining treats as
  // "unknown" (falls back to the flat horizon) rather than "zero games left".
  // Without this, a team that never resolves stays "missing" forever, and
  // renderRotoForecast -> loadTeamSchedules -> renderRotoForecast retries it
  // on every single render, forever.
  teams.forEach(t=>{if(!store[t])store[t]='failed';});
  if(nba)NBA_SCHEDULE_LOADING=false;else NHL_TEAM_SCHEDULE_LOADING=false;
  if(typeof renderRotoForecast==='function')renderRotoForecast();
}
// ESPN's public injuries feed, one call per sport (not per team like the
// schedules above) -- keyed by normName() so matching survives the usual
// spelling drift (accents, Jr./III, punctuation) between our pool and
// ESPN's own player names. 'failed' is a real sentinel, same convention as
// teamScheduleStore: distinct from "not yet attempted" so a load that
// genuinely came back empty or errored is never retried on every render.
let ESPN_INJURIES={};
let ESPN_INJURIES_LOADING=false;
async function loadInjuries(){
  if(ESPN_INJURIES_LOADING||!['nba','nhl'].includes(SPORT.id)||ESPN_INJURIES[SPORT.id])return;
  ESPN_INJURIES_LOADING=true;
  try{
    const r=await fetch('/api/injuries?sport='+SPORT.id);
    const data=await r.json();
    if(data&&Array.isArray(data.players))ESPN_INJURIES[SPORT.id]=new Map(data.players.map(p=>[normName(p.name),p]));
  }catch{}
  if(!ESPN_INJURIES[SPORT.id])ESPN_INJURIES[SPORT.id]='failed';
  ESPN_INJURIES_LOADING=false;
  if(typeof renderRotoForecast==='function')renderRotoForecast();
}
// How many of this player's own remaining real scheduled dates fall before
// ESPN's estimated return date -- a rough planning number, not a medical
// prediction: ESPN's own returnDate is an editorial estimate (a season-
// ending injury gets a far placeholder, a day-to-day case a near-term one),
// so this is "if that date holds," never a guarantee. null (not 0) when
// there is nothing to compute from -- no injury entry, or this team's real
// schedule hasn't resolved yet -- so a genuine zero is never confused with
// "unknown."
function injuryGamesLikelyMissed(p){
  const store=ESPN_INJURIES[SPORT.id];
  if(!(store instanceof Map)||!Array.isArray(p.scheduleDates))return null;
  const entry=store.get(normName(p.name));
  if(!entry)return null;
  return {...entry,gamesLikelyMissed:p.scheduleDates.filter(d=>d<entry.returnDate).length};
}
function rotoForecastEnabled(){return isCategoryLeague()&&LEAGUE.scoringMode==='roto';}
function rotoForecastCategories(){
  const cfg=nhlCategoryConfig();
  return cfg.skater.concat(cfg.goalie).map(key=>{
    const d=catDef(key),c={key,label:d.label,stat:d.key,lowerBetter:!!d.lowerBetter,group:SPORT.id==='nba'?'player':cfg.goalie.includes(key)?'goalie':'skater'};
    if(d.makes)c.ratio={numerator:d.makes,denominator:d.attempts};
    if(key==='SV%')c.ratio={numerator:'sv',denominator:'_shotsAgainst'};
    if(key==='GAA')c.ratio={numerator:'_gaaNumerator',denominator:'_gaaExposure'};
    return c;
  });
}
// Shared by the Lineup Budget player-row builder above and the waiver test
// below: a player's raw per-game stats scaled to a requested number of
// games, with the hockey goalie-specific derived fields the ratio categories
// (SV%, GAA) need. gp is passed in rather than recomputed so both callers
// scale against the same denominator they already have on hand.
function rotoScaledStats(p,games,gp){
  const st={...(p.st||{})};
  if(SPORT.id==='nhl'&&nhlCatGroup(p)==='goalie'){
    st._shotsAgainst=(+st.sv||0)+(+st.ga||0);
    // The embedded goalie prior lacks minutes; retain its games-weighted
    // GAA rather than averaging individual rates or using shooting volume.
    st._gaaExposure=gp;st._gaaNumerator=nhlGoalieGaa(p)*gp;
  }
  Object.keys(st).forEach(k=>{st[k]=gp>0?Number(st[k])*games/gp:0;});
  return st;
}
// Waiver testing: which pool players are actually available to add, given
// the roster source currently in play. A Yahoo-synced snapshot's real
// ownership (every name across every team's actual roster) always wins when
// one is loaded; draft/mock mode falls back to the existing local draft
// board's drafted flag, same as the rest of the app already uses for it.
function rotoOwnedPlayerIds(model){
  if(!model.snapshot)return new Set(PLAYERS.filter(p=>p.drafted).map(p=>p.id));
  const ids=new Set();
  model.snapshot.teams.forEach(t=>(t.players||[]).forEach(row=>{
    const p=row.modelPlayer||findPlayer(row.name,row.pos);
    if(p)ids.add(p.id);
  }));
  return ids;
}
function rotoAvailablePlayers(model){
  const owned=rotoOwnedPlayerIds(model);
  return PLAYERS.filter(p=>!owned.has(p.id)).sort((a,b)=>marketAdp(a)-marketAdp(b));
}
function rotoForecastInput(){
  const profile=LEAGUES[CURRENT_LEAGUE_ID]||{},horizon=Number(profile.seasonGames)||(SPORT.id==='nhl'?84:82);
  const cap=Number(LEAGUE.maxGamesPlayed)>0?Number(LEAGUE.maxGamesPlayed):horizon;
  // Fantrax weekly leagues lock one lineup per Monday-Sunday period and have
  // no shared season-long games budget -- a correctly-rostered starter keeps
  // ALL his own games every week he's started, full stop; a benched player
  // keeps none, no partial/probabilistic backfill (lineups don't get fumbled
  // mid-week the way a daily league's can). So each slot's capacity here is
  // sized to never be the shared resource a daily league's is -- large enough
  // for every one of its `count` occupants to keep their own full total --
  // and it degenerates to pure position-legality matching: at most `count`
  // players of that type ever get any games, and whoever legally qualifies
  // keeps their own number uncut. See teamWeeksRemaining/the `weekly` player
  // fields below for the weeks-based planning control this backs.
  const weekly=LEAGUE.lineupPeriod==='weekly'&&SPORT.id==='nba';
  const slots=Object.entries(LEAGUE.starters||{}).filter(([key,n])=>n>0&&!/^(BN|IR|IL|NA)/.test(key)).map(([key,count])=>({key,count,capacity:count*(weekly?horizon:cap),gamesPerSlot:weekly?horizon:cap}));
  const snapshot=ROTO_FORECAST.source==='yahoo'?ROTO_FORECAST.yahoo:null;
  const rawTeams=snapshot?.teams||Array.from({length:LEAGUE.teams},(_,i)=>({id:'draft-'+(i+1),name:teamLabel(SLOT_OWNER[i+1])||'Team '+(i+1),mine:i+1===mySlot,players:rosterOf(i+1).map(p=>({modelPlayer:p}))}));
  const unmatched=[];
  const teams=rawTeams.map(t=>{
    const players=t.players.flatMap(row=>{
      const p=row.modelPlayer||findPlayer(row.name,row.pos);if(!p){unmatched.push(row.name);return [];}
      const gp=statGames(p),id=String(row.player_key||p.id);
      // Lineup Budget: a player's real cap is his own team's remaining
      // schedule through the fantasy league's own end date -- not a flat
      // season-wide number every player shares regardless of what's actually
      // left on their team's calendar. Falls back to the flat horizon until
      // that team's schedule has loaded.
      const scheduleDates=teamScheduleDates(p.team,profile.seasonEndDate);
      const scheduleCap=scheduleDates?scheduleDates.length:null;
      const playerCap=scheduleCap!=null?Math.min(horizon,scheduleCap):horizon;
      let games,manualPlan,weeksRemaining=null,gamesPerWeek=null,plannedWeeks=null;
      if(weekly){
        weeksRemaining=teamWeeksRemaining(p.team,profile.seasonEndDate);
        gamesPerWeek=(weeksRemaining!=null&&weeksRemaining>0&&scheduleCap!=null)?scheduleCap/weeksRemaining:null;
        const weeksOverride=ROTO_FORECAST.weeks?.[t.id+'|'+id];
        manualPlan=typeof weeksOverride==='number'&&Number.isFinite(weeksOverride);
        // Default (no manual plan) assumes every rostered player stays in the
        // starting lineup every remaining week -- the common case for a
        // stable roster -- rather than a market-priority-derived fraction,
        // since there's no games budget for priority to arbitrate here.
        plannedWeeks=manualPlan?Math.max(0,Math.min(weeksRemaining??0,weeksOverride)):(weeksRemaining??0);
        games=gamesPerWeek!=null?Math.max(0,Math.min(playerCap,plannedWeeks*gamesPerWeek)):Math.max(0,Math.min(playerCap,gp));
      } else {
        const override=ROTO_FORECAST.games?.[t.id+'|'+id];
        manualPlan=typeof override==='number'&&Number.isFinite(override);
        games=manualPlan?Math.max(0,Math.min(playerCap,override)):Math.max(0,Math.min(playerCap,gp));
      }
      const st=rotoScaledStats(p,games,gp);
      // A true per-game rate, independent of how many games this player is
      // CURRENTLY planned for (a benched player planned at 0 games would
      // otherwise show all-zero stats here) -- category-fit color is meant
      // to help decide that plan, so it can't also be an input to it.
      const perGameStats=rotoScaledStats(p,1,gp);
      const positions=row.pos?row.pos.split(/[\/,]/).map(x=>x.trim().toUpperCase()):null;
      const eligibleSlots=slots.filter(s=>positions?(positions.includes(s.key)||(slotGroup(s.key)||[]).some(pos=>positions.includes(pos))):playerFillsPos(p,s.key)).map(s=>s.key);
      // row.injury_status is the real Yahoo injury status (a Yahoo snapshot's
      // own row.status can be overwritten by the unrelated is_keeper flag --
      // see flattenYahooMeta in worker.js); row.status only still matters for
      // older cached snapshots or mock/draft-board rows that never had the
      // split field.
      return [{id,name:p.name,team:p.team||'',games,forced:manualPlan,sourceGames:gp,cap:playerCap,scheduleCap,scheduleDates,weeksRemaining,gamesPerWeek,plannedWeeks,stats:st,perGameStats,eligibleSlots,group:SPORT.id==='nba'?'player':nhlCatGroup(p),priority:100/Math.sqrt(p.myRank||p.ecr||p.adp||999),status:row.injury_status||row.status||p.review?.status||'',rosterSlot:row.roster_slot||''}];
    });
    return {...t,players,partial:t.players.length<(LEAGUE.rosterSize||LEAGUE.rounds),unmatched:t.players.length-players.length};
  });
  const nbaTeamsNeeded=[...new Set(teams.flatMap(t=>t.players.map(p=>p.team)).filter(Boolean))];
  return {teams,slots,categories:rotoForecastCategories(),unmatched,snapshot,horizon,cap,weekly,seasonEndDate:profile.seasonEndDate||null,nbaTeamsNeeded,nbaTeamsMissing:nbaTeamsNeeded.filter(t=>!teamScheduleStore()[t])};
}
function rotoForecastModel(){
  const input=rotoForecastInput();
  // A weekly league has no shared, probabilistic backfill to tune -- a legally
  // open slot always gets used (lineups are set for the whole week, not
  // fumbled day to day), so coverage is always certain, never a user setting.
  const coverage=input.weekly?1:(ROTO_FORECAST.coverage??(LEAGUE.lineupPeriod==='weekly'?.5:.75));
  // The exact day-by-day calendar simulation replaces the season-aggregate
  // estimate (and its Bench Coverage % guess) once every rostered player's
  // real remaining schedule has actually resolved -- weekly leagues keep
  // their own correct model regardless, since there's no daily slot
  // contention for a calendar sim to resolve there.
  const calendarReady=!input.weekly&&input.teams.every(t=>t.players.every(p=>Array.isArray(p.scheduleDates)));
  const teams=input.teams.map(t=>calendarReady?RotoForecast.projectTeamByCalendar(t,input.slots,input.categories):RotoForecast.projectTeam(t,input.slots,input.categories,coverage));
  return {...input,coverage,calendarMode:calendarReady,teams,standings:RotoForecast.standings(teams,input.categories)};
}
// Click a category header (or "Roto points") to re-sort rows by it, so "where
// do I rank in this category" is just scanning down to your own row -- shared
// state since the full Roto standings page and the minimal League report page
// both render this same table and should agree on how it's currently sorted.
let ROTO_STANDINGS_SORT='points';
function rotoStandingsSortedTeams(model,sortKey){
  if(sortKey==='points')return model.standings;
  const key=sortKey.slice(4),cat=model.categories.find(c=>c.key===key);
  return model.standings.slice().sort((a,b)=>{
    const av=a.values[key],bv=b.values[key];
    if(av==null&&bv==null)return 0;if(av==null)return 1;if(bv==null)return -1;
    return cat&&cat.lowerBetter?av-bv:bv-av;
  });
}
// Shared by the full Roto standings page and the minimal League report page
// so both show the same per-category breakdown from one render path.
function rotoStandingsTableHtml(model,sortKey=ROTO_STANDINGS_SORT){
  const esc=faabEsc,fmt=v=>Number.isFinite(v)?v.toFixed(1):'—',n=model.teams.length;
  const header='<tr><th>Rank</th><th>Team</th>'+
    `<th class="sortcol${sortKey==='points'?' active':''}" data-sort="points" title="Click to sort by total roto points">Roto points</th>`+
    '<th title="Total games this team\'s projection actually counts toward the standings -- for every team here, mine or a rival\'s, this can never exceed that team\'s own season-long slot capacity (see Unfilled).">Counted GP</th>'+
    '<th title="The portion of Counted GP that came from bench backfill rather than a primary starting spot -- still fully counted, not games lost.">Bench GP</th>'+
    '<th title="Season-long roster-slot capacity this team\'s projection is NOT using (shown with each team\'s own total capacity below it). Can never go negative for any team -- no team is ever credited with more games than its own roster slots can hold.">Unfilled</th>'+
    model.categories.map(c=>`<th class="sortcol${sortKey==='cat:'+c.key?' active':''}" data-sort="cat:${esc(c.key)}" title="Click to sort by ${esc(c.label)}, best first">${esc(c.key)}</th>`).join('')+'</tr>';
  const sorted=rotoStandingsSortedTeams(model,sortKey);
  return '<thead>'+header+'</thead><tbody>'+sorted.map(t=>{
    const capacity=model.teams.find(x=>x.id===t.id)?.usage?.reduce((s,u)=>s+u.capacity,0);
    return `<tr data-roto-team="${esc(t.id)}"><td>${t.rank??'—'}</td><td>${t.mine?'★ ':''}${esc(t.name)}${t.partial?' <span class="muted small">partial</span>':''}</td><td><b>${fmt(t.points)}</b></td><td>${fmt(t.games)}</td><td>${fmt(t.replacementGames)}</td><td>${fmt(t.unfilled)}${Number.isFinite(capacity)?`<div class="small muted">of ${fmt(capacity)} GP cap</div>`:''}</td>`+model.categories.map(c=>{
    const pts=t.categoryPoints[c.key],style=Number.isFinite(pts)?nhlCatColor(n>1?(pts-(n+1)/2)/((n-1)/2):0):'';
    return `<td style="${style}" title="${esc(c.label)}: rank ${t.categoryRanks[c.key]??'—'}; ${fmt(pts)} standings points"><b>${Number.isFinite(t.values[c.key])?nhlCatFormat(c.key,t.values[c.key]):'—'}</b><div class="small">${fmt(pts)} pts</div></td>`;
    }).join('')+'</tr>';
  }).join('')+'</tbody>';
}
function wireRotoStandingsSort(tableEl,rerender){
  tableEl.querySelectorAll('th.sortcol').forEach(th=>th.onclick=()=>{ROTO_STANDINGS_SORT=th.dataset.sort;rerender();});
}

// ---------- DISTANCE FROM COMPETITION ----------
// Yahoo's own "Distance from Competition" widget: one vertical track per
// category (plus a TOTAL track for roto points), showing your team's value,
// the nearest team ahead/behind, everyone else as unlabeled ticks, and the
// league's best/worst at the ends. "Projection" reuses the existing roto
// model -- no new data needed. "Current" (actual season-to-date stats) needs
// a live Yahoo standings pull that doesn't exist yet; see rotoDistCurrentData.
let ROTO_DIST_MODE='projection';
function fmtCatValue(key,v){
  if(!Number.isFinite(v))return '—';
  return key==='TOTAL'?v.toFixed(1):(nhlCatFormat(key,v)||v.toFixed(1));
}
function rotoDistanceSeries(standings,categories,teamId){
  const series=categories.map(c=>({key:c.key,label:c.label,lowerBetter:!!c.lowerBetter,
    entries:standings.map(t=>({id:t.id,name:t.name,mine:t.id===teamId,value:t.values[c.key]})).filter(e=>Number.isFinite(e.value))}));
  series.push({key:'TOTAL',label:'Total',lowerBetter:false,
    entries:standings.map(t=>({id:t.id,name:t.name,mine:t.id===teamId,value:t.points})).filter(e=>Number.isFinite(e.value))});
  return series.map(s=>{
    if(s.entries.length<2)return {key:s.key,label:s.label,empty:true};
    const dir=s.lowerBetter?1:-1; // ascending (lowest first) when lower is better, so index 0 is always "best"
    const sorted=s.entries.slice().sort((a,b)=>dir*(a.value-b.value));
    const mineIdx=sorted.findIndex(e=>e.mine),mine=mineIdx<0?null:sorted[mineIdx];
    const bestRaw=sorted[0].value,worstRaw=sorted[sorted.length-1].value;
    const norm=v=>bestRaw===worstRaw?.5:(s.lowerBetter?(worstRaw-v)/(worstRaw-bestRaw):(v-worstRaw)/(bestRaw-worstRaw));
    let ahead=null,behind=null,tiedWith=[];
    if(mine){
      tiedWith=sorted.filter(e=>!e.mine&&Math.abs(e.value-mine.value)<1e-9);
      for(let i=mineIdx-1;i>=0;i--){if(Math.abs(sorted[i].value-mine.value)>1e-9){ahead=sorted[i];break;}}
      for(let i=mineIdx+1;i<sorted.length;i++){if(Math.abs(sorted[i].value-mine.value)>1e-9){behind=sorted[i];break;}}
    }
    return {key:s.key,label:s.label,lowerBetter:s.lowerBetter,best:sorted[0],worst:sorted[sorted.length-1],mine,ahead,behind,tiedWith,
      others:sorted.filter(e=>e!==mine&&e!==ahead&&e!==behind),norm};
  });
}
function rotoDistanceChartHtml(standings,categories,teamId){
  const esc=faabEsc;
  return '<div class="roto-dist-row">'+rotoDistanceSeries(standings,categories,teamId).map(s=>{
    if(s.empty)return `<div class="roto-dist-track"><div class="roto-dist-bar" style="display:flex;align-items:center;justify-content:center" title="Not enough teams have a value for this category yet">—</div><div class="roto-dist-label">${esc(s.key)}</div></div>`;
    const pct=v=>(Math.max(0,Math.min(1,v))*100).toFixed(1)+'%';
    const marks=[];
    if(s.mine){
      const minePos=s.norm(s.mine.value);
      if(s.ahead){
        const p=s.norm(s.ahead.value);
        marks.push(`<div class="roto-dist-ribbon ahead" style="bottom:${pct(minePos)};height:calc(${pct(p)} - ${pct(minePos)})"></div>`);
        marks.push(`<div class="roto-dist-mark ahead" style="bottom:${pct(p)}" title="${esc(s.ahead.name)}">${esc(fmtCatValue(s.key,s.ahead.value))}</div>`);
      }
      if(s.behind){
        const p=s.norm(s.behind.value);
        marks.push(`<div class="roto-dist-ribbon behind" style="bottom:${pct(p)};height:calc(${pct(minePos)} - ${pct(p)})"></div>`);
        marks.push(`<div class="roto-dist-mark behind" style="bottom:${pct(p)}" title="${esc(s.behind.name)}">${esc(fmtCatValue(s.key,s.behind.value))}</div>`);
      }
    }
    s.others.forEach(e=>marks.push(`<div class="roto-dist-tick" style="bottom:${pct(s.norm(e.value))}" title="${esc(e.name)}: ${esc(fmtCatValue(s.key,e.value))}"></div>`));
    if(s.mine)marks.push(`<div class="roto-dist-mine${s.tiedWith.length?' tied':''}" style="bottom:${pct(s.norm(s.mine.value))}" title="${s.tiedWith.length?'Tied with '+s.tiedWith.map(e=>e.name).join(', '):'Your team'}">${esc(fmtCatValue(s.key,s.mine.value))}</div>`);
    return `<div class="roto-dist-track"><div class="roto-dist-endlabel">${esc(fmtCatValue(s.key,s.best.value))}</div><div class="roto-dist-bar">${marks.join('')}</div><div class="roto-dist-endlabel">${esc(fmtCatValue(s.key,s.worst.value))}</div><div class="roto-dist-label" title="${esc(s.label)}">${esc(s.key)}</div></div>`;
  }).join('')+'</div>';
}
// Real season-to-date stats per team per category, synced from Yahoo (NBA roto
// leagues only so far) and cached per league -- see loadRotoCurrentData below.
// {teams,fetchedAt} once loaded, {error} if unavailable, undefined/'loading'
// while a fetch is in flight.
let ROTO_CURRENT={};
async function loadRotoCurrentData(leagueId){
  if(ROTO_CURRENT[leagueId]==='loading')return;
  ROTO_CURRENT[leagueId]='loading';
  try{
    const r=await fetch('/api/roto-current?league='+encodeURIComponent(leagueId));
    const data=await r.json();
    ROTO_CURRENT[leagueId]=r.ok&&Array.isArray(data.teams)?{teams:data.teams,fetchedAt:data.fetchedAt}:{error:data.error||'Not available.'};
  }catch(e){ROTO_CURRENT[leagueId]={error:e.message};}
  if(leagueId===CURRENT_LEAGUE_ID&&typeof renderRotoForecast==='function')renderRotoForecast();
}
function rotoDistCurrentData(){
  const profile=LEAGUES[CURRENT_LEAGUE_ID]||{};
  if(SPORT.id!=='nba'||profile.platform!=='yahoo')return {error:'Only built for Yahoo NBA roto leagues so far.'};
  const leagueId=CURRENT_LEAGUE_ID,cached=ROTO_CURRENT[leagueId];
  if(cached===undefined){loadRotoCurrentData(leagueId);return null;}
  if(cached==='loading')return null;
  if(cached.error)return cached;
  const categories=rotoForecastCategories();
  const standings=RotoForecast.standings(cached.teams,categories);
  return {standings,categories,fetchedAt:cached.fetchedAt};
}
async function syncRotoCurrentData(){
  const leagueId=CURRENT_LEAGUE_ID,btn=el('rotoDistSyncBtn');
  btn.disabled=true;el('rotoDistStatus').textContent='Syncing live standings from Yahoo…';
  try{
    const r=await fetch('/api/yahoo/roto-current?league='+encodeURIComponent(leagueId),{headers:tokenHdr()});
    const data=await r.json();
    if(leagueId!==CURRENT_LEAGUE_ID)return;
    ROTO_CURRENT[leagueId]=r.ok&&Array.isArray(data.teams)?{teams:data.teams,fetchedAt:data.fetchedAt}:{error:data.error||'Sync failed.'};
  }catch(e){if(leagueId===CURRENT_LEAGUE_ID)ROTO_CURRENT[leagueId]={error:e.message};}
  finally{btn.disabled=false;if(leagueId===CURRENT_LEAGUE_ID&&typeof renderRotoForecast==='function')renderRotoForecast();}
}
function renderRotoDistanceChart(model,team){
  const mode=el('rotoDistMode');mode.value=ROTO_DIST_MODE;
  mode.onchange=()=>{ROTO_DIST_MODE=mode.value;renderRotoDistanceChart(ROTO_LAST_MODEL,model.teams.find(t=>t.id===el('rotoPlanTeam').value));};
  const status=el('rotoDistStatus'),chart=el('rotoDistChart'),profile=LEAGUES[CURRENT_LEAGUE_ID]||{};
  const syncBtn=el('rotoDistSyncBtn');
  syncBtn.style.display=ME.admin&&!GUEST_MODE&&SPORT.id==='nba'&&profile.platform==='yahoo'?'':'none';
  syncBtn.onclick=syncRotoCurrentData;
  if(ROTO_DIST_MODE==='current'){
    const current=rotoDistCurrentData();
    if(!current){
      status.textContent='Loading live standings from Yahoo…';
      chart.innerHTML=rotoDistanceChartHtml(model.standings,model.categories,team.id);
      return;
    }
    if(current.error){
      status.textContent='Live standings aren’t available: '+current.error+' Showing Projection instead.';
      chart.innerHTML=rotoDistanceChartHtml(model.standings,model.categories,team.id);
      return;
    }
    status.textContent='Actual season-to-date standings'+(current.fetchedAt?' · synced '+new Date(current.fetchedAt).toLocaleString():'')+'.';
    chart.innerHTML=rotoDistanceChartHtml(current.standings,current.categories,team.id);
    return;
  }
  status.textContent='Projected full-season standings (same model as the table above).';
  chart.innerHTML=rotoDistanceChartHtml(model.standings,model.categories,team.id);
}
// Which categories a given team's own standings race can still actually
// move -- CategoryGaps' closest-real-gap-to-pass and smallest-cushion-
// before-losing-a-point, merged (a category appearing in both, a tight
// sandwich, gets summed weight rather than just appearing once). A
// category outside this set is "decided" either way (already led or
// already out of reach) and is excluded from category-fit scoring on
// purpose, not just deprioritized.
function rotoContestedCategories(model,teamId){
  if(typeof CategoryGaps==='undefined')return [];
  const gapsResult=CategoryGaps.categoryGaps(model.standings,model.categories,teamId);
  if(!gapsResult)return [];
  const n=3;
  const picks=CategoryGaps.closestOpportunities(gapsResult,n).concat(CategoryGaps.mostAtRisk(gapsResult,n));
  const weight=new Map();
  picks.forEach(g=>weight.set(g.key,(weight.get(g.key)||0)+1));
  return [...weight.entries()].map(([key,weight])=>({key,weight}));
}
function renderRotoForecast(){
  const card=el('rotoForecastCard');if(!card)return;
  card.style.display=rotoForecastEnabled()?'':'none';if(!rotoForecastEnabled()||typeof RotoForecast==='undefined')return;
  const priorities=el('rotoPuntControls');if(priorities)renderPuntControls(priorities);
  const model=rotoForecastModel();ROTO_LAST_MODEL=model;
  const esc=faabEsc,fmt=v=>Number.isFinite(v)?v.toFixed(1):'—';
  const source=el('rotoRosterSource');source.value=model.snapshot?'yahoo':'draft';
  source.querySelector('option[value="yahoo"]').disabled=!ROTO_FORECAST.yahoo;
  source.onchange=()=>{ROTO_FORECAST.source=source.value;renderRotoForecast();saveSetup();};
  const sync=el('rotoYahooSync'),profile=LEAGUES[CURRENT_LEAGUE_ID]||{};
  sync.style.display=ME.admin&&!GUEST_MODE&&profile.platform==='yahoo'?'':'none';sync.disabled=ROTO_YAHOO_LOADING;sync.onclick=loadRotoYahooRosters;
  const coverage=el('rotoBenchCoverage');coverage.value=String(model.coverage);coverage.onchange=()=>{ROTO_FORECAST.coverage=Number(coverage.value);renderRotoForecast();saveSetup();};
  const coverageRow=el('rotoBenchCoverageRow');if(coverageRow)coverageRow.style.display=(model.weekly||model.calendarMode)?'none':'';
  if(model.nbaTeamsMissing.length)loadTeamSchedules(model.nbaTeamsMissing);
  if(!ESPN_INJURIES[SPORT.id])loadInjuries();
  const warnings=[];
  if(model.teams.some(t=>t.partial))warnings.push('Incomplete rosters: standings are provisional.');
  if(model.unmatched.length)warnings.push(model.unmatched.length+' player(s) have no matching projection: '+model.unmatched.join(', ')+'.');
  if(!model.teams.some(t=>t.players.length))warnings.push('Load connected rosters or draft players to populate the forecast.');
  if(model.nbaTeamsMissing.length)warnings.push('Loading '+SPORT.label+' schedules for Lineup Budget…');
  if(!model.seasonEndDate)warnings.push('No season end date set for this league (Leagues tab) -- Lineup Budget is showing games remaining in the full '+SPORT.label+' season, not this fantasy league’s.');
  const projection=SPORT.id==='nba'?('NBA pool '+(profile.poolDataRevision||'embedded prior')+(isNbaRotoAuction()?' · injury/role review '+NBA_ROTO_REVIEW.asOf:'')):'NHL embedded projection prior';
  el('rotoForecastStatus').textContent=(model.snapshot?'Yahoo roster snapshot · '+new Date(model.snapshot.fetchedAt).toLocaleString():'Current draft / mock rosters')+' · '+projection+'. '+warnings.join(' ');
  el('rotoForecastMethod').textContent=model.weekly
    ?`Weekly-lineup estimate: this league locks one lineup per Monday-Sunday period with no shared season-long games budget. A legally-rostered starter keeps all of his own games for every week he's planned to start, full stop -- no partial credit, no probabilistic backfill (a weekly lineup isn't fumbled day to day the way a daily one can be). If your roster can't legally fit everyone you've planned at full weeks (too many players at one position for the slots available), the lower-priority one is cut toward 0, shown by row color below -- that is the one real constraint here, not a budget. Shooting percentages pool attempts. All actual scoring categories count equally, including punted categories.`
    :model.calendarMode
    ?`Day-by-day calendar simulation: every remaining real game date for every rostered player's team is known, so this runs the actual slot contention one real day at a time rather than guessing at a season-long average. On each day, the highest-priority scheduled, eligible player with games still left in his plan wins each open slot -- a bench player only ever counts on a day his higher-priority teammate doesn't play (or has already used up his plan), never a probabilistic backfill rate. A crowded day (more of your players scheduled than you have slots at that position) simply goes unused past your slot count, exactly like it would for real -- nothing to tune for that case. Each player has one games-planned budget across all eligible positions, spent on his earliest eligible days first. Shooting percentages pool attempts; hockey GAA is games-weighted and SV% pools shots. All actual scoring categories count equally, including punted categories and TO. No unrostered replacements are assumed.`
    :`Full-season capacity estimate (showing until every rostered player's team schedule resolves -- then this becomes the exact day-by-day calendar simulation above); ${LEAGUE.lineupPeriod==='weekly'?'weekly':'daily'} lineup assumption. ${model.cap} games per starting spot${LEAGUE.maxGamesPlayed?' (league cap)':' (season opportunity, not a league cap)'}. A legal primary lineup contributes its planned starts; rostered bench players can additionally fill ${Math.round(model.coverage*100)}% of whatever capacity the primary lineup leaves open ("Bench fill GP" below) -- bench-fill games count exactly the same toward standings as primary ones; it is a breakdown of how a game got counted, never a discount on it. The ${Math.round(model.coverage*100)}% is this model's single assumption for how often a correctly-positioned bench player is actually available to backfill an opening in practice, not a per-player guarantee -- raise it to 100% to assume perfect backfill instead. Each player has one GP budget across all eligible positions. Shooting percentages pool attempts; hockey GAA is games-weighted and SV% pools shots. All actual scoring categories count equally, including punted categories and TO. This is not a calendar forecast or banked-actuals-plus-remaining-season forecast; no unrostered replacements are assumed.`;
  el('rotoStandingsTable').innerHTML=rotoStandingsTableHtml(model);
  wireRotoStandingsSort(el('rotoStandingsTable'),renderRotoForecast);
  const select=el('rotoPlanTeam'),wanted=model.teams.some(t=>t.id===ROTO_FORECAST.team)?ROTO_FORECAST.team:model.teams.find(t=>t.mine)?.id;
  select.innerHTML=model.teams.map(t=>`<option value="${esc(t.id)}">${esc(t.name)}</option>`).join('');
  if(model.teams.some(t=>t.id===wanted))select.value=wanted;
  select.onchange=()=>{ROTO_FORECAST.team=select.value;renderRotoForecast();saveSetup();};
  const team=model.teams.find(t=>t.id===select.value);if(!team)return;
  renderRotoDistanceChart(model,team);
  el('rotoPositionUsage').textContent=team.usage.map(s=>`${s.key}: ${fmt(s.used)} / ${s.capacity} projected games`).join(' · ');
  // Row color answers "is this player worth starting," scored against
  // whichever categories this team's own standings race can still actually
  // move (CategoryGaps' closest-opportunity and most-at-risk categories) --
  // not the season-aggregate honored-games ratio this used to be (that
  // signal still shows as a flag on Counted GP below, just not as the
  // dominant row color anymore).
  const contested=rotoContestedCategories(model,team.id);
  const fitById=new Map((typeof CategoryFit!=='undefined'?CategoryFit.fitScores(team,model.categories,contested):[]).map(f=>[f.playerId,f]));
  const fitLabel=g=>model.categories.find(c=>c.key===g.key)?.label||g.key;
  el('rotoCategoryFit').innerHTML=contested.length
    ?`Row color reflects fit to this team's currently contested categories: <b>${contested.map(g=>esc(fitLabel(g))).join(', ')}</b> -- the categories close enough to gain or at risk of losing a standings point. A category not listed here is already decided (safely ahead or out of reach) and plays no part in the color, however good or bad this player is in it.`
    :`Row color reflects overall value only -- no category here is both valid for comparison and close enough to realistically gain or lose a standings point for this team right now.`;
  // Lineup Budget: this is the one number that's always exact and never
  // depends on how the allocator split anything across slots or bench fill
  // -- the roster's total planned player-games vs. the roster's total
  // season-long slot capacity. Once the total is over capacity, Unfilled is
  // already pinned at (or near) 0 and changing any single player won't move
  // it -- that's a roster-wide fact, not something to chase player by player.
  if(model.weekly){
    // There's no shared season-long budget to be "over" here -- capacity is
    // sized per position so it never binds across players at the same slot
    // type. The real constraint is position crowding, flagged on Counted GP
    // below (row color means something else now -- category fit, not this).
    const cut=team.players.filter(p=>p.games>0.05&&p.countedGames/p.games<0.95).length;
    el('rotoGamesBudget').innerHTML=cut
      ?`<b class="val-bad">${cut} player${cut>1?'s':''} not fully honored.</b> This roster has more players planned at full weeks than its slots can legally start at once for at least one position -- see the ⚠ flags on Counted GP below for which ones are being cut.`
      :`Every planned week is legally honored -- no position on this roster has more full-week starters planned than it has slots for.`;
  } else {
    const plannedTotal=team.players.reduce((s,p)=>s+p.games,0),slotCapacity=team.usage.reduce((s,u)=>s+u.capacity,0),over=plannedTotal-slotCapacity;
    el('rotoGamesBudget').innerHTML=over>0.05
      ?`<b class="val-bad">${fmt(over)} games over budget.</b> This roster's players are planned for ${fmt(plannedTotal)} total games, but these lineup slots can only use ${fmt(slotCapacity)} all season. Past that point, cutting any one player's plan won't move Unfilled -- someone else with spare capacity backfills it. Cut the roster-wide total, not one player, if you want Unfilled to move.`
      :`${fmt(slotCapacity-plannedTotal)} games of season-long slot capacity still open (planned ${fmt(plannedTotal)} of ${fmt(slotCapacity)}).`;
  }
  // Lineup Budget: "Remaining" is the hard, schedule-derived cap (read-only,
  // shrinks on its own as games get played -- nothing to persist for that
  // part). "Planned starts" is the editable, separate number of those games
  // the user actually intends to start him for; it is clamped to Remaining
  // automatically, so a stale plan typed before games were played just gets
  // capped down rather than silently claiming games that no longer exist.
  // A weekly league plans in weeks instead (ROTO_FORECAST.weeks, a separate
  // namespace from the daily ROTO_FORECAST.games -- the units don't mix).
  // Row color is category-fit (see rotoCategoryFit above), not the honored-
  // games ratio this used to be -- that signal is now a ⚠ flag on Counted
  // GP instead, so roster crowding cutting a plan short is still visible,
  // just not the thing the color itself means.
  const planLabel=model.weekly?'Planned weeks':'Planned starts';
  const tierColor={green:'rgba(34,197,94,.12)',amber:'rgba(245,158,11,.14)',red:'rgba(239,68,68,.14)'};
  el('rotoPlayerGames').innerHTML=`<thead><tr><th>Player</th><th>${model.weekly?'Weeks remaining':'Remaining'}</th><th>${planLabel}</th><th title="Total games this player actually contributes to the standings -- already includes Bench fill GP, not separate from it. ⚠ means roster crowding is cutting this below the plan at left.">Counted GP</th><th title="The portion of Counted GP (at left) that came from bench backfill rather than a primary starting spot. Still fully counted -- not games lost or sitting idle.">Bench fill GP</th><th>Position allocation</th></tr></thead><tbody>`+team.players.map(p=>{
    const fit=fitById.get(p.id);
    const rowColor=fit?`background:${tierColor[fit.tier]}`:'';
    const honored=p.games>0.05?p.countedGames/p.games:1;
    const cutFlag=honored<0.95?` <span class="small" title="Roster crowding is cutting this plan short: planned ${fmt(p.games)}, counted ${fmt(p.countedGames)}">⚠</span>`:'';
    let remainingCell,planCell;
    // A player plans in weeks only once his team's schedule has actually
    // resolved -- there's no sensible weeks number without it. Until then
    // (or for a team ESPN never resolves) he falls back to the exact same
    // games-based cell the daily model uses, writing ROTO_FORECAST.games
    // for just that one player rather than a meaningless "0 weeks".
    if(model.weekly&&p.weeksRemaining!=null){
      const wr=p.weeksRemaining;
      remainingCell=`${wr}${wr>0?` <button type="button" class="btn ghost small" data-roto-max="${esc(p.id)}" title="Plan the full ${wr} weeks remaining">Max</button>`:''}`;
      planCell=`<input type="number" min="0" max="${wr}" step="1" data-roto-gp="${esc(p.id)}" aria-label="${esc(p.name)} planned weeks" value="${(p.plannedWeeks??0).toFixed(1)}" style="width:70px" title="${p.gamesPerWeek!=null?fmt(p.gamesPerWeek)+' games/week for this team -- ':''}${fmt(p.games)} total games at this plan">`;
    } else {
      const remaining=p.scheduleCap!=null?p.scheduleCap:null;
      remainingCell=remaining==null?(teamScheduleLoading()?'<span class="small muted">loading…</span>':'<span class="small muted" title="Schedule unknown for this team; using the full season as the cap">—</span>'):
        `${remaining}${remaining>0?` <button type="button" class="btn ghost small" data-roto-max="${esc(p.id)}" title="Set planned starts to the full ${remaining} games remaining">Max</button>`:''}`;
      planCell=`<input type="number" min="0" max="${p.cap}" step="1" data-roto-gp="${esc(p.id)}" aria-label="${esc(p.name)} planned starts" value="${p.games.toFixed(1)}" style="width:70px" title="Source projection ${p.sourceGames.toFixed(1)} GP; capped to games remaining">`;
    }
    const fitTitle=fit?`${fit.tier==='green'?'Sure start':fit.tier==='red'?'Avoid overstarting':'Start carefully'} -- category fit ${fit.categoryFitZ>=0?'+':''}${fit.categoryFitZ}, overall value ${fit.overallValueZ>=0?'+':''}${fit.overallValueZ} (both relative to this roster)`:'';
    const injury=p.status?injuryGamesLikelyMissed(p):null;
    const injuryBadge=injury?` <span class="small val-bad" title="ESPN's own editorial estimate (not a medical one) of ${esc(p.name)}'s return date: ${esc(injury.returnDate)}. ${injury.gamesLikelyMissed} of his next ${p.scheduleDates.length} scheduled games fall before then. &quot;${esc(injury.comment)}&quot;">(≈${injury.gamesLikelyMissed} missed by ${esc(injury.returnDate)})</span>`:'';
    return `<tr style="${rowColor}"><td title="${esc(fitTitle)}">${esc(p.name)}${p.status?' <span class="small muted" title="Current status -- the schedule cap assumes healthy availability">'+esc(p.status)+'</span>':''}${injuryBadge}${esc(p.team?' ('+p.team+')':'')}</td>`+
      `<td>${remainingCell}</td>`+
      `<td>${planCell}</td>`+
      `<td>${fmt(p.countedGames)}${cutFlag}</td><td>${fmt(p.replacementGames)}</td><td class="small">${team.allocations.filter(a=>a.playerId===p.id).map(a=>esc(a.slot)+' '+fmt(a.games)).join(' · ')||'No counted starts'}</td></tr>`;
  }).join('')+'</tbody>';
  el('rotoPlayerGames').querySelectorAll('[data-roto-gp]').forEach(input=>input.onchange=()=>{
    if(input.value===''||!Number.isFinite(Number(input.value)))return;
    const p=team.players.find(x=>x.id===input.dataset.rotoGp);
    if(model.weekly&&p?.weeksRemaining!=null){
      ROTO_FORECAST.weeks=ROTO_FORECAST.weeks||{};ROTO_FORECAST.weeks[team.id+'|'+input.dataset.rotoGp]=Math.max(0,Math.min(p.weeksRemaining,Number(input.value)));
    } else {
      ROTO_FORECAST.games=ROTO_FORECAST.games||{};ROTO_FORECAST.games[team.id+'|'+input.dataset.rotoGp]=Math.max(0,Math.min(p?p.cap:model.horizon,Number(input.value)));
    }
    renderRotoForecast();saveSetup();
  });
  el('rotoPlayerGames').querySelectorAll('[data-roto-max]').forEach(btn=>btn.onclick=()=>{
    const p=team.players.find(x=>x.id===btn.dataset.rotoMax);if(!p)return;
    if(model.weekly&&p.weeksRemaining!=null){ROTO_FORECAST.weeks=ROTO_FORECAST.weeks||{};ROTO_FORECAST.weeks[team.id+'|'+btn.dataset.rotoMax]=p.weeksRemaining;}
    else{ROTO_FORECAST.games=ROTO_FORECAST.games||{};ROTO_FORECAST.games[team.id+'|'+btn.dataset.rotoMax]=p.cap;}
    renderRotoForecast();saveSetup();
  });
  el('rotoResetGames').onclick=()=>{ROTO_FORECAST.games={};ROTO_FORECAST.weeks={};renderRotoForecast();saveSetup();};
  const from=el('rotoSwapFrom'),to=el('rotoSwapTo'),previous=[from.value,to.value];
  const opts=team.players.map(p=>`<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('');
  from.innerHTML=opts;
  // "Favor" can also target a real available (waiver) player, not just
  // someone already on the roster -- the top names by market value, same
  // ranking the draft board itself uses, scoped to who's actually unowned
  // right now (a real Yahoo snapshot's own rosters when one is loaded).
  const wireOptions=rotoAvailablePlayers(model).slice(0,25).map(p=>`<option value="wire:${esc(p.id)}">${esc(p.name)} (${esc(p.pos)}${p.team?', '+esc(p.team):''})</option>`).join('');
  to.innerHTML=opts+(wireOptions?`<optgroup label="Available (waiver)">${wireOptions}</optgroup>`:'');
  [from,to].forEach((s,i)=>{if([...s.options].some(o=>o.value===previous[i]))s.value=previous[i];else if(i&&s.options.length>1)s.selectedIndex=1;});
  [from,to,el('rotoSwapGames')].forEach(control=>control.onchange=renderRotoSwap);
  renderRotoSwap();
}
function renderRotoSwap(){
  const model=ROTO_LAST_MODEL;if(!model)return;
  const team=model.teams.find(t=>t.id===el('rotoPlanTeam').value);if(!team)return;
  const toVal=el('rotoSwapTo').value,fromId=el('rotoSwapFrom').value,requested=Number(el('rotoSwapGames').value);
  let result,afterTeam;
  if(toVal.startsWith('wire:')){
    // A wire player isn't on the roster to move games FROM/TO -- this
    // simulates the real decision instead: drop the benched player, add the
    // available one for the requested games, and re-run the same allocator
    // every other scenario here already uses, rather than inventing new math.
    const p=PLAYERS.find(x=>String(x.id)===toVal.slice(5));
    const dropped=team.players.find(x=>x.id===fromId);
    if(!p||!dropped){el('rotoSwapSummary').textContent='Choose a player to bench and an available player to test.';el('rotoSwapTable').innerHTML='';return;}
    const games=Math.max(0,requested),gp=statGames(p);
    const positions=p.pos?String(p.pos).split(/[\/,]/).map(x=>x.trim().toUpperCase()):null;
    const eligibleSlots=model.slots.filter(s=>positions?(positions.includes(s.key)||(slotGroup(s.key)||[]).some(pos=>positions.includes(pos))):playerFillsPos(p,s.key)).map(s=>s.key);
    const waiverScheduleDates=teamScheduleDates(p.team,model.seasonEndDate);
    if(model.calendarMode&&!waiverScheduleDates){
      // The wire player's team may not be one already on this roster, so his
      // schedule might not have been fetched yet -- trigger it the same way
      // a rostered team's would be, rather than silently running the
      // simulation as if he had zero games. Only ever attempted once: a team
      // already marked 'failed' must never be retried on every render, or
      // this becomes the exact infinite loadTeamSchedules->render->
      // loadTeamSchedules loop the sentinel elsewhere already guards against.
      if(teamScheduleStore()[p.team]===undefined)loadTeamSchedules([p.team]);
      el('rotoSwapSummary').textContent=teamScheduleStore()[p.team]==='failed'?`${p.team}'s schedule could not be loaded; try again later.`:`Loading ${p.team}'s schedule…`;
      el('rotoSwapTable').innerHTML='';return;
    }
    const waiverEntry={id:toVal,name:p.name,team:p.team||'',games,forced:true,sourceGames:gp,cap:games,scheduleDates:waiverScheduleDates,stats:rotoScaledStats(p,games,gp),eligibleSlots,group:SPORT.id==='nba'?'player':nhlCatGroup(p),priority:100/Math.sqrt(p.myRank||p.ecr||p.adp||999),status:p.review?.status||'',rosterSlot:''};
    const augmented={...team,players:team.players.filter(x=>x.id!==fromId).concat([waiverEntry])};
    afterTeam=model.calendarMode?RotoForecast.projectTeamByCalendar(augmented,model.slots,model.categories):RotoForecast.projectTeam(augmented,model.slots,model.categories,model.coverage);
    result={moved:games>0?games:0,reason:games>0?'':'Set Counted games above 0 to test an addition.'};
  } else {
    result=RotoForecast.transfer(team,model.slots,model.categories,fromId,toVal,requested);
    afterTeam=result.team;
  }
  const before=model.standings.find(t=>t.id===team.id),after=RotoForecast.standings(model.teams.map(t=>t.id===team.id?afterTeam:t),model.categories).find(t=>t.id===team.id);
  const fmt=v=>Number.isFinite(v)?v.toFixed(1):'—',delta=v=>Number.isFinite(v)?(v>0?'+':'')+v.toFixed(1):'—';
  const pointDelta=Number.isFinite(before.points)&&Number.isFinite(after.points)?after.points-before.points:null;
  el('rotoSwapSummary').textContent=result.moved?(toVal.startsWith('wire:')?`Testing: drop ${faabEsc(team.players.find(x=>x.id===fromId)?.name||'')}, add ${faabEsc(PLAYERS.find(x=>String(x.id)===toVal.slice(5))?.name||'')} for ${fmt(result.moved)} games. Team roto points: ${fmt(before.points)} → ${fmt(after.points)} (${delta(pointDelta)}). This tests a hypothetical add/drop, not a real roster move.`:`${fmt(result.moved)} counted games shifted within projected availability. Team roto points: ${fmt(before.points)} → ${fmt(after.points)} (${delta(pointDelta)}). This tests a game allocation, not a dated lineup instruction.`):result.reason;
  el('rotoSwapTable').innerHTML=result.moved?'<thead><tr><th>Category</th><th>Before</th><th>After</th><th>Change</th><th>Roto points change</th></tr></thead><tbody>'+model.categories.map(c=>{
    const a=before.values[c.key],b=after.values[c.key],d=Number.isFinite(a)&&Number.isFinite(b)?b-a:null,dp=Number.isFinite(after.categoryPoints[c.key])&&Number.isFinite(before.categoryPoints[c.key])?after.categoryPoints[c.key]-before.categoryPoints[c.key]:null;
    return `<tr><td>${faabEsc(c.key)}</td><td>${nhlCatFormat(c.key,a)}</td><td>${nhlCatFormat(c.key,b)}</td><td style="${Number.isFinite(d)&&d?nhlCatColor((c.lowerBetter?-1:1)*Math.sign(d)) :''}">${d==null?'—':(d>0?'+':'')+(catDef(c.key).rate?d.toFixed(4):d.toFixed(1))}</td><td>${delta(dp)}</td></tr>`;
  }).join('')+'</tbody>':'';
}
async function loadRotoYahooRosters(){
  if(ROTO_YAHOO_LOADING)return;
  const leagueId=CURRENT_LEAGUE_ID;ROTO_YAHOO_LOADING=true;renderRotoForecast();
  el('rotoForecastStatus').textContent='Loading current Yahoo rosters…';
  try{
    const r=await fetch('/api/yahoo/roto-rosters?league='+encodeURIComponent(leagueId),{headers:tokenHdr()}),data=await r.json();
    if(leagueId!==CURRENT_LEAGUE_ID)return;
    if(!r.ok)throw Error(data.error||'Roster sync failed.');
    ROTO_FORECAST.yahoo=data;ROTO_FORECAST.source='yahoo';renderRotoForecast();saveSetup();
  }catch(e){if(leagueId===CURRENT_LEAGUE_ID)el('rotoForecastStatus').textContent=e.message+' The previous forecast is retained.';}
  finally{ROTO_YAHOO_LOADING=false;el('rotoYahooSync').disabled=false;}
}
