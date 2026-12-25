// Pure, dependency-injected version of the roster -> RotoForecast-input
// assembly that public/roto-ui.js's rotoForecastInput() used to compute by
// reading browser globals directly (LEAGUE, PLAYERS, SPORT, ROTO_FORECAST,
// the NBA_SCHEDULE/NHL_TEAM_SCHEDULE caches...). Same math, zero ambient
// state: every piece of browser state the original read is now an explicit
// argument, so the identical assembly can run anywhere -- a worker route,
// an MCP tool, a test -- not just a browser with those globals defined.
// "One engine, three surfaces" (docs/ASSISTANT_ARCHITECTURE.md). This does
// not by itself make the roto forecast callable from worker.js: the
// injected callbacks below (player lookup, category definitions, schedule
// data) still have to come from *somewhere* real for a given caller, and
// today only the browser has all of them. It does mean nothing about *this*
// assembly step needs touching again to wire up whichever caller gets that
// data next.
(function(root){
  'use strict';

  // params:
  //  league: {starters, maxGamesPlayed, lineupPeriod, teams, rosterSize,
  //    rounds, seasonEndDate, seasonGames} -- the subset of LEAGUE (plus the
  //    two fields that live only on the raw league profile, seasonEndDate
  //    and seasonGames) that this assembly actually reads.
  //  sportId: 'nba'|'nhl' -- only used for the weekly-lineup-NBA-only rule.
  //  horizonDefault: the sport's flat season length (82/84) to fall back to
  //    when the league has no seasonGames override.
  //  rawTeams: [{id,name,mine,players:[{modelPlayer?,name,pos,player_key?,
  //    roster_slot?,status?,injury_status?}]}] -- already resolved by the
  //    caller, either a real roster snapshot's teams or draft/mock roster
  //    rows. This function doesn't know or care which.
  //  findPlayer(name,pos): pool lookup for a row with no modelPlayer.
  //  statGames(p): a player's own projected games (the "gp" denominator
  //    every per-game rate scales against).
  //  categories: the sport/league's already-computed category list.
  //  scaledStats(p,games,gp): per-game-scaled stat object (sport-specific,
  //    e.g. hockey goalie SV%/GAA handling) -- called once at the player's
  //    planned games, once at exactly 1 game for perGameStats.
  //  eligibleSlots(p,row,slots): -> array of slot keys this player can fill.
  //  group(p): the category engine's grouping key ('player'|'skater'|'goalie').
  //  priority(p): the market-priority number ties/allocation order uses.
  //  scheduleDates(team,throughDate): real remaining date array, or null if
  //    unresolved.
  //  weeksRemaining(team,throughDate): real remaining week count, or null --
  //    only called for a weekly-lineup league.
  //  overrides: {games:{}, weeks:{}} -- the saved per-player manual plans,
  //    keyed `${teamId}|${playerRowId}`.
  //  snapshot: the raw roster-snapshot object to pass through unchanged
  //    (or null for draft/mock mode).
  function buildInput(params){
    const {league,sportId,horizonDefault,rawTeams,findPlayer,statGames,categories,scaledStats,eligibleSlots,group,priority,scheduleDates,weeksRemaining,overrides={},snapshot=null}=params;
    const horizon=Number(league.seasonGames)||horizonDefault;
    const cap=Number(league.maxGamesPlayed)>0?Number(league.maxGamesPlayed):horizon;
    // Fantrax weekly leagues lock one lineup per Monday-Sunday period and have
    // no shared season-long games budget -- a correctly-rostered starter keeps
    // ALL his own games every week he's started, full stop; a benched player
    // keeps none, no partial/probabilistic backfill (lineups don't get fumbled
    // mid-week the way a daily league's can). So each slot's capacity here is
    // sized to never be the shared resource a daily league's is -- large enough
    // for every one of its `count` occupants to keep their own full total --
    // and it degenerates to pure position-legality matching: at most `count`
    // players of that type ever get any games, and whoever legally qualifies
    // keeps their own number uncut.
    const weekly=league.lineupPeriod==='weekly'&&sportId==='nba';
    const slots=Object.entries(league.starters||{}).filter(([key,n])=>n>0&&!/^(BN|IR|IL|NA)/.test(key)).map(([key,count])=>({key,count,capacity:count*(weekly?horizon:cap),gamesPerSlot:weekly?horizon:cap}));
    const unmatched=[];
    const teams=rawTeams.map(t=>{
      const players=t.players.flatMap(row=>{
        const p=row.modelPlayer||findPlayer(row.name,row.pos);if(!p){unmatched.push(row.name);return [];}
        const gp=statGames(p),id=String(row.player_key||p.id);
        // Lineup Budget: a player's real cap is his own team's remaining
        // schedule through the fantasy league's own end date -- not a flat
        // season-wide number every player shares regardless of what's
        // actually left on their team's calendar. Falls back to the flat
        // horizon until that team's schedule has loaded.
        const dates=scheduleDates(p.team,league.seasonEndDate);
        const scheduleCap=dates?dates.length:null;
        const playerCap=scheduleCap!=null?Math.min(horizon,scheduleCap):horizon;
        let games,manualPlan,weeksLeft=null,gamesPerWeek=null,plannedWeeks=null;
        if(weekly){
          weeksLeft=weeksRemaining(p.team,league.seasonEndDate);
          gamesPerWeek=(weeksLeft!=null&&weeksLeft>0&&scheduleCap!=null)?scheduleCap/weeksLeft:null;
          const weeksOverride=overrides.weeks?.[t.id+'|'+id];
          manualPlan=typeof weeksOverride==='number'&&Number.isFinite(weeksOverride);
          // Default (no manual plan) assumes every rostered player stays in
          // the starting lineup every remaining week -- the common case for
          // a stable roster -- rather than a market-priority-derived
          // fraction, since there's no games budget for priority to
          // arbitrate here.
          plannedWeeks=manualPlan?Math.max(0,Math.min(weeksLeft??0,weeksOverride)):(weeksLeft??0);
          games=gamesPerWeek!=null?Math.max(0,Math.min(playerCap,plannedWeeks*gamesPerWeek)):Math.max(0,Math.min(playerCap,gp));
        } else {
          const override=overrides.games?.[t.id+'|'+id];
          manualPlan=typeof override==='number'&&Number.isFinite(override);
          games=manualPlan?Math.max(0,Math.min(playerCap,override)):Math.max(0,Math.min(playerCap,gp));
        }
        const st=scaledStats(p,games,gp);
        // A true per-game rate, independent of how many games this player is
        // CURRENTLY planned for (a benched player planned at 0 games would
        // otherwise show all-zero stats here) -- category-fit color is meant
        // to help decide that plan, so it can't also be an input to it.
        const perGameStats=scaledStats(p,1,gp);
        // row.injury_status is the real Yahoo injury status (a Yahoo
        // snapshot's own row.status can be overwritten by the unrelated
        // is_keeper flag -- see flattenYahooMeta in worker.js); row.status
        // only still matters for older cached snapshots or mock/draft-board
        // rows that never had the split field.
        return [{id,name:p.name,team:p.team||'',games,forced:manualPlan,sourceGames:gp,cap:playerCap,scheduleCap,scheduleDates:dates,weeksRemaining:weeksLeft,gamesPerWeek,plannedWeeks,stats:st,perGameStats,eligibleSlots:eligibleSlots(p,row,slots),group:group(p),priority:priority(p),status:row.injury_status||row.status||p.review?.status||'',rosterSlot:row.roster_slot||''}];
      });
      return {...t,players,partial:t.players.length<(league.rosterSize||league.rounds),unmatched:t.players.length-players.length};
    });
    const nbaTeamsNeeded=[...new Set(teams.flatMap(t=>t.players.map(p=>p.team)).filter(Boolean))];
    // Which of nbaTeamsNeeded's schedules are still missing is relative to
    // whatever schedule cache the caller keeps (the browser's NBA_SCHEDULE/
    // NHL_TEAM_SCHEDULE, or none at all server-side yet) -- not this
    // function's concern, so it's left to the caller to compute.
    return {teams,slots,categories,unmatched,snapshot,horizon,cap,weekly,seasonEndDate:league.seasonEndDate||null,nbaTeamsNeeded};
  }

  root.RotoInput={buildInput};
})(typeof globalThis==='object'?globalThis:this);
