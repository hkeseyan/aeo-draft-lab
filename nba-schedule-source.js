// Read-only provider adapters. No provider credential is sent to a browser.
// Dates are derived from each game's ISO timestamp in the scoring timezone.
export const NBA_TEAMS = Object.freeze('ATL BOS BKN CHA CHI CLE DAL DEN DET GSW HOU IND LAC LAL MEM MIA MIL MIN NOR NYK OKC ORL PHI PHO POR SAC SAS TOR UTH WAS'.split(' '));
const aliases = { GS:'GSW', NO:'NOR', NOP:'NOR', NY:'NYK', PHX:'PHO', SA:'SAS', UTA:'UTH', UTAH:'UTH', WSH:'WAS', BK:'BKN', BRK:'BKN' };
const names = ['Atlanta Hawks','Boston Celtics','Brooklyn Nets','Charlotte Hornets','Chicago Bulls','Cleveland Cavaliers','Dallas Mavericks','Denver Nuggets','Detroit Pistons','Golden State Warriors','Houston Rockets','Indiana Pacers','LA Clippers','Los Angeles Lakers','Memphis Grizzlies','Miami Heat','Milwaukee Bucks','Minnesota Timberwolves','New Orleans Pelicans','New York Knicks','Oklahoma City Thunder','Orlando Magic','Philadelphia 76ers','Phoenix Suns','Portland Trail Blazers','Sacramento Kings','San Antonio Spurs','Toronto Raptors','Utah Jazz','Washington Wizards'];
const byName = Object.fromEntries(names.map((n,i)=>[n.toLowerCase(),NBA_TEAMS[i]]));
byName['los angeles clippers']='LAC';

export function nbaTeamCode(value) {
  const s=String(value??'').trim();
  const code=aliases[s.toUpperCase()]||s.toUpperCase();
  if(NBA_TEAMS.includes(code))return code;
  const name=byName[s.toLowerCase()];
  if(name)return name;
  throw new Error('Unsupported NBA team code/name: '+s);
}
const teamOf=t=>nbaTeamCode(t?.abbreviation||t?.code||t?.full_name||t?.name);
const states=new Set(['scheduled','in_progress','final','postponed','canceled','delayed','suspended','abandoned']);
export const excludedStates = new Set(['postponed','canceled','abandoned']);
const dateRE=/^\d{4}-\d{2}-\d{2}$/;
function validDate(date) {
  return typeof date==='string'&&dateRE.test(date)&&Number.isFinite(Date.parse(date+'T00:00:00Z'))&&new Date(date+'T00:00:00Z').toISOString().slice(0,10)===date;
}
export function scoringDate(timestamp,timeZone='America/New_York') {
  if(typeof timestamp!=='string'||!/(?:Z|[+-]\d\d:\d\d)$/i.test(timestamp)||!Number.isFinite(Date.parse(timestamp)))throw new Error('NBA game needs an absolute tipoff timestamp');
  const parts=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(timestamp)).map(p=>[p.type,p.value]));
  return parts.year+'-'+parts.month+'-'+parts.day;
}
function game({provider,id,season,away,home,tipoff,status,dateHint}) {
  if(id==null||id===''||!Number.isInteger(Number(season))||!states.has(status))throw new Error('Invalid '+provider+' game identity, season or lifecycle status');
  const a=teamOf(away),h=teamOf(home);
  if(a===h)throw new Error('NBA game has identical teams');
  // A postponed/canceled placeholder may lack a usable tipoff entirely.
  if(!tipoff&&!excludedStates.has(status))throw new Error('Missing tipoff for countable '+provider+' game '+id);
  if(tipoff)scoringDate(tipoff); // validate absolute UTC/offset, not local text
  if(!tipoff&&dateHint&&!validDate(dateHint))throw new Error('Invalid placeholder date');
  return {provider,id:String(id),season:Number(season),away:a,home:h,tipoff:tipoff?new Date(tipoff).toISOString():null,dateHint:dateHint||null,status};
}
export function normalizeBallDontLie(rows,{season,kind}) {
  if(!Array.isArray(rows)||!['regular','ist'].includes(kind))throw new Error('Invalid BALLDONTLIE games payload/query kind');
  return rows.flatMap(r=>{
    if(Number(r.season)!==season)throw new Error('Unexpected BALLDONTLIE season');
    // Fetch both regular and IST; championship is not a regular-season game.
    if(r.postseason===true||String(r.ist_stage||'').toLowerCase()==='championship')return [];
    // IST records lacking classification cannot safely distinguish the final.
    if(kind==='ist'&&!r.ist_stage)throw new Error('BALLDONTLIE IST classification missing; verify Cup handling');
    const status=r.postponed===true?'postponed':r.status_state;
    return [game({provider:'balldontlie',id:r.id,season:r.season,away:r.visitor_team,home:r.home_team,tipoff:r.datetime,status,dateHint:r.date})];
  });
}
const sportsStates={1:'scheduled',2:'in_progress',3:'final',4:'postponed',5:'delayed',6:'canceled'};
export function normalizeApiSports(rows,{season}) {
  if(!Array.isArray(rows))throw new Error('Invalid API-SPORTS games payload');
  return rows.flatMap(r=>{
    if(Number(r.season)!==season||String(r.league).toLowerCase()!=='standard')throw new Error('Unexpected API-SPORTS season/league');
    if(r.stage==null||!Number.isInteger(Number(r.stage)))throw new Error('Missing API-SPORTS season stage');
    // Stage 2 is a candidate mapping, not an assumed production guarantee.
    // The acceptance gate below must verify 82 games/team after Cup assignment.
    if(Number(r.stage)!==2)return [];
    return [game({provider:'api-sports',id:r.id,season:r.season,away:r.teams?.visitors,home:r.teams?.home,tipoff:r.date?.start,status:sportsStates[r.status?.short]})];
  });
}
export function uniqueGames(rows) {
  const out=new Map();
  for(const g of rows){
    const key=g.provider+':'+g.id,prior=out.get(key);
    if(prior&&JSON.stringify(prior)!==JSON.stringify(g))throw new Error('Conflicting game ID '+key);
    out.set(key,g);
  }
  return [...out.values()];
}
export function dateOf(g,timeZone='America/New_York') {
  return g.tipoff?scoringDate(g.tipoff,timeZone):null;
}
export function gameKeys(rows,{start,end,timeZone='America/New_York',teams}={}) {
  if(start&&!validDate(start)||end&&!validDate(end)||start&&end&&start>end)throw new Error('Invalid schedule range');
  const keys=new Set(),filter=teams?new Set(teams.map(nbaTeamCode)):null;
  for(const g of uniqueGames(rows)){
    if(excludedStates.has(g.status))continue;
    const d=dateOf(g,timeZone);
    if(start&&d<start||end&&d>end||filter&&!filter.has(g.away)&&!filter.has(g.home))continue;
    const key=d+' '+g.away+'@'+g.home;
    if(keys.has(key))throw new Error('Duplicate countable matchup '+key);
    keys.add(key);
  }
  return [...keys].sort();
}
export function teamCounts(rows,options={}) {
  const counts=Object.fromEntries(NBA_TEAMS.map(t=>[t,0]));
  for(const key of gameKeys(rows,options)){
    const [a,h]=key.split(' ')[1].split('@');
    counts[a]++; counts[h]++;
  }
  return counts;
}
export function remainingTeamGames(rows,{start,end,timeZone='America/New_York',asOf=new Date()}={}) {
  if(!validDate(start)||!validDate(end)||start>end||!(asOf instanceof Date)||!Number.isFinite(+asOf))throw new Error('Invalid remaining-games range or cutoff');
  // A start time already passed with status "scheduled" is ambiguous/stale.
  // Report it separately rather than silently overcounting or claiming it started.
  const counts=Object.fromEntries(NBA_TEAMS.map(t=>[t,0])),uncertain=[];
  const keys=new Set();
  for(const g of uniqueGames(rows)){
    if(excludedStates.has(g.status)||g.status==='final'||g.status==='in_progress')continue;
    const d=dateOf(g,timeZone);
    if(d<start||d>end)continue;
    const key=d+' '+g.away+'@'+g.home;
    if(keys.has(key))throw new Error('Duplicate remaining matchup '+key);
    keys.add(key);
    if(g.status!=='scheduled'||Date.parse(g.tipoff)<=+asOf){uncertain.push({date:d,away:g.away,home:g.home,status:g.status});continue;}
    counts[g.away]++;counts[g.home]++;
  }
  return {counts,uncertain};
}
async function jsonGet(fetchImpl,url,headers,label) {
  const response=await fetchImpl(url,{headers,signal:AbortSignal.timeout(30000)});
  if(!response.ok)throw new Error(label+' HTTP '+response.status);
  try{return await response.json();}catch{throw new Error(label+' returned invalid JSON');}
}
function requireKey(key,label){if(typeof key!=='string'||!key.trim())throw new Error(label+' API key missing');}
function requireSeason(season){if(!Number.isInteger(season)||season<1946||season>2100)throw new Error('Season must be its four-digit starting year');}
export async function fetchBallDontLieSeason({key,season,start,end,fetchImpl=fetch,wait=ms=>new Promise(r=>setTimeout(r,ms)),intervalMs=13000}={}) {
  requireKey(key,'BALLDONTLIE');requireSeason(season);
  if(start&&!validDate(start)||end&&!validDate(end)||start&&end&&start>end)throw new Error('Invalid query range');
  const games=[];let requests=0;
  for(const kind of ['regular','ist']){
    let cursor=null;
    const seen=new Set();
    do{
      if(requests++)await wait(intervalMs);
      const url=new URL('https://api.balldontlie.io/v1/games');
      url.searchParams.set('seasons[]',String(season));
      url.searchParams.set('season_type',kind);url.searchParams.set('per_page','100');
      if(start)url.searchParams.set('start_date',start);
      if(end)url.searchParams.set('end_date',end);
      if(cursor!=null)url.searchParams.set('cursor',String(cursor));
      const payload=await jsonGet(fetchImpl,url,{Authorization:key},'BALLDONTLIE');
      if(!Array.isArray(payload?.data)||!payload?.meta||typeof payload.meta!=='object')throw new Error('BALLDONTLIE malformed pagination payload');
      games.push(...normalizeBallDontLie(payload.data,{season,kind}));
      cursor=payload.meta.next_cursor??null;
      if(cursor!=null){if(seen.has(String(cursor))||seen.size>=50)throw new Error('BALLDONTLIE cursor loop or excessive pagination');seen.add(String(cursor));}
    }while(cursor!=null);
  }
  return uniqueGames(games);
}
export async function fetchApiSportsSeason({key,season,fetchImpl=fetch}={}) {
  requireKey(key,'API-SPORTS');requireSeason(season);
  const url=new URL('https://v2.nba.api-sports.io/games');
  url.searchParams.set('league','standard');url.searchParams.set('season',String(season));
  const payload=await jsonGet(fetchImpl,url,{'x-apisports-key':key},'API-SPORTS');
  if(payload.errors&&typeof payload.errors==='object'&&Object.keys(payload.errors).length)throw new Error('API-SPORTS returned errors: '+JSON.stringify(payload.errors).slice(0,240));
  if(!Array.isArray(payload?.response))throw new Error('API-SPORTS malformed games payload');
  if(payload.results!=null&&Number(payload.results)!==payload.response.length)throw new Error('API-SPORTS incomplete games response');
  return uniqueGames(normalizeApiSports(payload.response,{season}));
}
