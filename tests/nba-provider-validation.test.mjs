import assert from 'node:assert/strict';
import { NBA_TEAMS,nbaTeamCode,scoringDate,normalizeBallDontLie,normalizeApiSports,uniqueGames,gameKeys,teamCounts,remainingTeamGames,fetchBallDontLieSeason,fetchApiSportsSeason } from '../nba-schedule-source.js';
const season=2026;
const b=(id,date,away,home,over={})=>({id,season,datetime:date,visitor_team:{abbreviation:away},home_team:{abbreviation:home},status_state:'scheduled',postponed:false,ist_stage:null,...over});
const a=(id,date,away,home,over={})=>({id,season,league:'standard',stage:2,date:{start:date},teams:{visitors:{code:away},home:{code:home}},status:{short:1},...over});
assert.equal(NBA_TEAMS.length,30);
assert.equal(nbaTeamCode('NOP'),'NOR');assert.equal(nbaTeamCode('Utah Jazz'),'UTH');assert.equal(nbaTeamCode('PHX'),'PHO');
assert.equal(scoringDate('2026-12-24T00:30:00Z'),'2026-12-23');
assert.equal(scoringDate('2027-01-04T02:00:00Z','America/Los_Angeles'),'2027-01-03');
assert.throws(()=>scoringDate('2026-12-23T19:00:00'),/absolute/);
const bdl=normalizeBallDontLie([
 b(1,'2026-12-24T03:00:00Z','DEN','LAL'),
 b(2,'2026-12-24T00:30:00Z','POR','BOS'),
 b(3,'2026-12-26T22:00:00Z','PHI','LAL',{postponed:true}),
 b(4,'2026-12-28T02:00:00Z','MEM','LAL'),
 b(5,'2026-12-25T19:30:00Z','MIA','BOS',{status_state:'final'}),
 b(6,'2026-12-31T22:00:00Z','PHI','LAL')
],{season,kind:'regular'});
const cup=normalizeBallDontLie([b(7,'2026-12-08T23:00:00Z','ATL','BOS',{ist_stage:'East Semifinal'}),b(8,'2026-12-12T01:00:00Z','SAS','BOS',{ist_stage:'Championship'})],{season,kind:'ist'});
assert.equal(cup.length,1);
assert.throws(()=>normalizeBallDontLie([b(1,'2026-12-24T03:00:00Z','DEN','LAL')],{season,kind:'ist'}),/classification/);
assert.throws(()=>normalizeBallDontLie([b(1,'2026-12-24T03:00:00Z','DEN','LAL',{status_state:'unknown'})],{season,kind:'regular'}),/lifecycle/);
const sports=normalizeApiSports([
 a(10,'2026-12-24T03:00:00Z','DEN','LAL'),
 a(11,'2026-12-24T00:30:00Z','POR','BOS'),
 a(12,'2026-12-26T22:00:00Z','PHI','LAL',{status:{short:4}}),
 a(13,'2026-12-28T02:00:00Z','MEM','LAL'),
 a(14,'2026-12-25T19:30:00Z','MIA','BOS',{status:{short:3}}),
 a(15,'2026-12-31T22:00:00Z','PHI','LAL'),
 a(16,'2026-10-07T23:00:00Z','PHI','LAL',{stage:1})
],{season});
const options={start:'2026-12-23',end:'2027-01-03'};
assert.deepEqual(gameKeys(bdl,options),gameKeys(sports,options));
assert.deepEqual(gameKeys(bdl,options),['2026-12-23 DEN@LAL','2026-12-23 POR@BOS','2026-12-25 MIA@BOS','2026-12-27 MEM@LAL','2026-12-31 PHI@LAL']);
assert.equal(teamCounts(bdl,options).LAL,3);
assert.equal(teamCounts(bdl,options).BOS,2);
assert.equal(teamCounts(bdl,options).NOR,0);
assert.equal(remainingTeamGames(bdl,{...options,asOf:new Date('2026-12-23T22:00:00Z')}).counts.BOS,1);
const later=remainingTeamGames(bdl,{...options,asOf:new Date('2026-12-24T01:00:00Z')});
assert.equal(later.counts.BOS,0);assert.equal(later.uncertain[0].status,'scheduled');
assert.equal(uniqueGames([bdl[0],bdl[0]]).length,1);
assert.throws(()=>uniqueGames([bdl[0],{...bdl[0],status:'final'}]),/Conflicting/);
assert.throws(()=>gameKeys([bdl[0],{...bdl[0],id:'other'}]),/Duplicate/);
assert.throws(()=>gameKeys(bdl,{start:'2026-02-30'}),/Invalid schedule/);

const requests=[],waits=[];
const fetched=await fetchBallDontLieSeason({key:'fixture',season,wait:async ms=>waits.push(ms),fetchImpl:async(url,{headers})=>{
  requests.push(url);assert.equal(headers.Authorization,'fixture');
  const kind=url.searchParams.get('season_type');
  if(kind==='regular'&&!url.searchParams.has('cursor'))return Response.json({data:[b(1,'2026-12-24T03:00:00Z','DEN','LAL')],meta:{next_cursor:100}});
  if(kind==='regular')return Response.json({data:[b(2,'2026-12-24T00:30:00Z','POR','BOS')],meta:{}});
  return Response.json({data:[b(7,'2026-12-08T23:00:00Z','ATL','BOS',{ist_stage:'East Semifinal'})],meta:{}});
}});
assert.equal(fetched.length,3);assert.equal(requests.length,3);assert.deepEqual(waits,[13000,13000]);
const fetchedBackup=await fetchApiSportsSeason({season,key:'fixture',fetchImpl:async(url,{headers})=>{
  assert.equal(headers['x-apisports-key'],'fixture');assert.equal(url.searchParams.get('season'),'2026');
  return Response.json({response:[a(2,'2026-12-24T03:00:00Z','DEN','LAL')],results:1,errors:[]});
}});
assert.equal(fetchedBackup.length,1);
await assert.rejects(()=>fetchApiSportsSeason({season,key:'fixture',fetchImpl:async()=>Response.json({response:[],errors:{token:'bad'}})}),/errors.*bad/);
await assert.rejects(()=>fetchBallDontLieSeason({season,key:'fixture',fetchImpl:async()=>new Response('',{status:429})}),/429/);
await assert.rejects(()=>fetchBallDontLieSeason({season,key:''}),/key missing/);
console.log('NBA provider adapters: dates, IDs, Cup, status, pagination, rate-limit spacing and validation fixtures passed.');
