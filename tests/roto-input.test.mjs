import assert from 'node:assert/strict';
await import('../public/roto-input.js');
const R=globalThis.RotoInput;

// A tiny fake pool and the same shape of callbacks the real browser wrapper
// injects -- proving the assembly itself needs nothing from a browser, only
// these explicit arguments, so it can run in a worker/tool/test context.
const pool={
  star:{id:'star',name:'Star',team:'BOS',pos:'PG',gp:70,st:{pts:2000,reb:300},rank:5},
  bench:{id:'bench',name:'Bench Guy',team:'LAL',pos:'SG',gp:60,st:{pts:600,reb:120},rank:200},
};
const findPlayer=(name)=>Object.values(pool).find(p=>p.name===name);
const statGames=p=>p.gp;
const scaledStats=(p,games,gp)=>({pts:gp>0?p.st.pts*games/gp:0,reb:gp>0?p.st.reb*games/gp:0});
const eligibleSlots=(p,row,slots)=>slots.filter(s=>s.key===(row.pos||p.pos)).map(s=>s.key);
const group=()=>'player';
const priority=p=>100/Math.sqrt(p.rank);
const categories=[{key:'PTS',stat:'pts'},{key:'REB',stat:'reb'}];

// Daily (non-weekly) league: a manually-planned player's real schedule caps
// his games below the flat season horizon, and his plan is honored even
// though it's below what he could otherwise play (gp).
const scheduleDates=(team)=>team==='BOS'?['2027-01-01','2027-01-03']:null; // BOS: 2 real dates left; LAL: unresolved
const weeksRemaining=()=>null; // not a weekly league in this first case
const dailyLeague={starters:{PG:1,SG:1},maxGamesPlayed:null,lineupPeriod:'daily',teams:2,rosterSize:2,rounds:2,seasonEndDate:'2027-04-01',seasonGames:null};
const rawTeams=[
  {id:'t1',name:'Team One',mine:true,players:[{name:'Star',pos:'PG',player_key:'p.star'},{name:'Bench Guy',pos:'SG',player_key:'p.bench'}]},
];
const input=R.buildInput({league:dailyLeague,sportId:'nba',horizonDefault:82,rawTeams,findPlayer,statGames,categories,scaledStats,eligibleSlots,group,priority,scheduleDates,weeksRemaining,overrides:{},snapshot:null});
const byId=Object.fromEntries(input.teams[0].players.map(p=>[p.id,p]));

assert.equal(input.horizon,82,'no seasonGames override -- falls back to the injected horizonDefault');
assert.equal(input.cap,82,'no maxGamesPlayed override -- cap equals horizon');
assert.equal(input.weekly,false);
assert.equal(input.seasonEndDate,'2027-04-01');
assert.deepEqual(input.categories,categories,'categories pass through exactly as given');
assert.equal(input.snapshot,null);

// Star's real BOS schedule caps him at 2 games (below his own gp of 70) --
// with no manual override, games defaults to min(playerCap, gp) = 2.
assert.equal(byId['p.star'].scheduleCap,2);
assert.equal(byId['p.star'].cap,2,'playerCap is min(horizon, real schedule cap)');
assert.equal(byId['p.star'].games,2);
assert.equal(byId['p.star'].forced,false);
assert.deepEqual(byId['p.star'].scheduleDates,['2027-01-01','2027-01-03']);
// perGameStats scales to exactly 1 game regardless of the plan; stats scales
// to the actual planned games (2) -- both via the injected scaledStats.
assert.equal(byId['p.star'].perGameStats.pts,2000/70);
assert.equal(byId['p.star'].stats.pts,2000/70*2);

// Bench Guy's team schedule is unresolved (null) -- falls back to the flat
// horizon, not a fabricated zero, and his own gp (60) is used since no
// override is set and it's under that horizon.
assert.equal(byId['p.bench'].scheduleCap,null);
assert.equal(byId['p.bench'].cap,82);
assert.equal(byId['p.bench'].games,60);

// A manual games override is honored (clamped to the player's own real
// cap) and marks the player forced -- the same `forced` flag the allocator
// uses to outrank market priority.
const overridden=R.buildInput({league:dailyLeague,sportId:'nba',horizonDefault:82,rawTeams,findPlayer,statGames,categories,scaledStats,eligibleSlots,group,priority,scheduleDates,weeksRemaining,overrides:{games:{'t1|p.star':1,'t1|p.bench':9999}},snapshot:null});
const overriddenById=Object.fromEntries(overridden.teams[0].players.map(p=>[p.id,p]));
assert.equal(overriddenById['p.star'].games,1,'override within the real schedule cap is honored exactly');
assert.equal(overriddenById['p.star'].forced,true);
assert.equal(overriddenById['p.bench'].games,82,'an override above the player\'s own cap is clamped down, not honored as-is');

// A roster row with no matching player (no modelPlayer, and findPlayer
// returns nothing) is excluded from players and reported in unmatched --
// never silently dropped or given invented stats.
const withGhost=R.buildInput({league:dailyLeague,sportId:'nba',horizonDefault:82,rawTeams:[{id:'t1',name:'Team One',mine:true,players:[{name:'Star',pos:'PG',player_key:'p.star'},{name:'Nobody',pos:'C',player_key:'p.ghost'}]}],findPlayer,statGames,categories,scaledStats,eligibleSlots,group,priority,scheduleDates,weeksRemaining,overrides:{},snapshot:null});
assert.deepEqual(withGhost.unmatched,['Nobody']);
assert.equal(withGhost.teams[0].players.length,1);
assert.equal(withGhost.teams[0].unmatched,1);
// partial is about an incomplete ROSTER (fewer rows than rosterSize), a
// different question than whether every row resolved -- this team has its
// full 2 rows, one of which just happened not to match a player.
assert.equal(withGhost.teams[0].partial,false);
const incompleteRoster=R.buildInput({league:dailyLeague,sportId:'nba',horizonDefault:82,rawTeams:[{id:'t1',name:'Team One',mine:true,players:[{name:'Star',pos:'PG',player_key:'p.star'}]}],findPlayer,statGames,categories,scaledStats,eligibleSlots,group,priority,scheduleDates,weeksRemaining,overrides:{},snapshot:null});
assert.equal(incompleteRoster.teams[0].partial,true,'fewer roster rows than rosterSize (2) marks the team partial');

// nbaTeamsNeeded is the deduplicated set of every rostered player's team --
// what a caller's own schedule cache would need to fetch for, left entirely
// to the caller to resolve (this function has no cache of its own).
assert.deepEqual(new Set(input.nbaTeamsNeeded),new Set(['BOS','LAL']));

// A row's modelPlayer bypasses findPlayer entirely -- the real-snapshot
// path (a Yahoo roster row already carries its own resolved player).
const viaModelPlayer=R.buildInput({league:dailyLeague,sportId:'nba',horizonDefault:82,rawTeams:[{id:'t1',name:'Team One',mine:true,players:[{modelPlayer:pool.star,pos:'PG'}]}],findPlayer:()=>undefined,statGames,categories,scaledStats,eligibleSlots,group,priority,scheduleDates,weeksRemaining,overrides:{},snapshot:null});
assert.equal(viaModelPlayer.teams[0].players.length,1,'modelPlayer is used directly -- findPlayer is never even called');

// A Yahoo snapshot's corrupted status field is never shown over the real
// injury_status split field; row.status alone (mock/draft-board rows,
// older snapshots) is the honest fallback.
const statusTeam=[{id:'t1',name:'Team One',mine:true,players:[
  {name:'Star',pos:'PG',player_key:'p.star',status:'true',injury_status:'Out'},
  {name:'Bench Guy',pos:'SG',player_key:'p.bench',status:'Questionable'},
]}];
const statusInput=R.buildInput({league:dailyLeague,sportId:'nba',horizonDefault:82,rawTeams:statusTeam,findPlayer,statGames,categories,scaledStats,eligibleSlots,group,priority,scheduleDates,weeksRemaining,overrides:{},snapshot:null});
const statusById=Object.fromEntries(statusInput.teams[0].players.map(p=>[p.id,p]));
assert.equal(statusById['p.star'].status,'Out','injury_status wins over a corrupted status field');
assert.equal(statusById['p.bench'].status,'Questionable','status alone is used when there is no injury_status to prefer');

// Weekly league (Fantrax: one lineup locked per Monday-Sunday period): slot
// capacity is sized off the horizon, not a league-wide games cap, and the
// per-player unit is weeks, not games.
const weeklyLeague={...dailyLeague,lineupPeriod:'weekly',maxGamesPlayed:10};
const weeklyScheduleDates=(team)=>team==='BOS'?['2027-01-01','2027-01-03','2027-01-08']:null; // 2 in week 1, 1 in week 2
const weeklyWeeksRemaining=(team)=>team==='BOS'?2:null;
const weeklyInput=R.buildInput({league:weeklyLeague,sportId:'nba',horizonDefault:82,rawTeams,findPlayer,statGames,categories,scaledStats,eligibleSlots,group,priority,scheduleDates:weeklyScheduleDates,weeksRemaining:weeklyWeeksRemaining,overrides:{},snapshot:null});
assert.equal(weeklyInput.weekly,true);
assert.equal(weeklyInput.slots.find(s=>s.key==='PG').capacity,82,'weekly slot capacity uses the horizon, not the league cap, so it is never a shared season-long budget');
const weeklyStar=weeklyInput.teams[0].players.find(p=>p.id==='p.star');
assert.equal(weeklyStar.weeksRemaining,2);
assert.equal(weeklyStar.plannedWeeks,2,'no manual plan defaults to every remaining week, not a priority-derived fraction');
assert.equal(weeklyStar.gamesPerWeek,3/2);
assert.equal(weeklyStar.games,3,'games = plannedWeeks * gamesPerWeek, clamped to the real schedule cap');
// A weekly manual override is in weeks, a separate namespace from the daily
// model's games overrides, and is clamped to the real weeks remaining.
const weeklyOverridden=R.buildInput({league:weeklyLeague,sportId:'nba',horizonDefault:82,rawTeams,findPlayer,statGames,categories,scaledStats,eligibleSlots,group,priority,scheduleDates:weeklyScheduleDates,weeksRemaining:weeklyWeeksRemaining,overrides:{weeks:{'t1|p.star':99}},snapshot:null});
const weeklyOverriddenStar=weeklyOverridden.teams[0].players.find(p=>p.id==='p.star');
assert.equal(weeklyOverriddenStar.plannedWeeks,2,'a weeks override above what is really left is clamped down, not honored as-is');
assert.equal(weeklyOverriddenStar.forced,true);

console.log('Roto input assembly: pure dependency-injected build, schedule-cap fallback, manual overrides (daily and weekly), unmatched rows, modelPlayer bypass, and injury_status precedence passed.');
