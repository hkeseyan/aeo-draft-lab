import assert from 'node:assert/strict';
import worker from '../worker.js';
import { normalizeFantraxDraft } from '../fantrax-draft.js';
await import('../public/live-draft-sync.js');
const L=globalThis.LiveDraftSync;

// ---- normalizer ----
const draftResults={
  draftState:'IN_PROGRESS',
  draftType:'SNAKE',
  draftOrder:['tA','tB','tC'],
  draftPicks:[
    {round:1,pick:2,pickInRound:2,teamId:'tB',playerId:'p2'},
    {round:1,pick:1,pickInRound:1,teamId:'tA',playerId:'p1'},
    {round:1,pick:3,pickInRound:3,teamId:'tA',playerId:'p3',isKeeper:true}, // traded pick + keeper
  ],
};
const leagueInfo={teamInfo:{tA:{name:'Alpha'},tB:{name:'Beta'},tC:{name:'Gamma'}}};
const playerIds={p1:{name:'Ace Center',position:'C'},p2:{name:'Bo Wing',position:'LW'},p3:{name:'Cy Goalie',position:'G'}};
const draftPicks=[
  {round:2,originalTeamId:'tC',ownerTeamId:'tA'},
  {round:2,originalTeamId:'tB',ownerTeamId:'tB'},                  // unchanged, ignored
  {round:1,originalTeamId:'tB',ownerTeamId:'tC',future:true},     // future year, ignored
];
const snap=normalizeFantraxDraft(draftResults,leagueInfo,playerIds,draftPicks);
assert.equal(snap.draftType,'snake');
assert.equal(snap.status,'in_progress');
assert.deepEqual(snap.teams.map(t=>[t.key,t.name,t.slot]),[['tA','Alpha',1],['tB','Beta',2],['tC','Gamma',3]]);
assert.deepEqual(snap.results.map(r=>[r.pick,r.name,r.pos,r.teamKey,r.keeper]),[[1,'Ace Center','C','tA',false],[2,'Bo Wing','LW','tB',false],[3,'Cy Goalie','G','tA',true]]);
assert.deepEqual(snap.tradedPicks,[{round:2,originalKey:'tC',originalSlot:3,ownerKey:'tA'}]);

// Array-shaped getPlayerIds also works.
const arrSnap=normalizeFantraxDraft(draftResults,leagueInfo,[{fantraxId:'p1',name:'Ace Center',position:'C'}],null);
assert.equal(arrSnap.results[0].name,'Ace Center');
assert.deepEqual(arrSnap.tradedPicks,[]);
assert.equal(normalizeFantraxDraft({draftType:'STRAIGHT',draftPicks:[]},leagueInfo,playerIds,null).draftType,'linear');

// Round-trips through shared snake reconciler.
const pool={'Ace Center':{id:1,name:'Ace Center'},'Bo Wing':{id:2,name:'Bo Wing'},'Cy Goalie':{id:3,name:'Cy Goalie'}};
const slotForOverall=ov=>{const N=3,r=Math.ceil(ov/N),i=ov-(r-1)*N;return {round:r,slot:r%2===1?i:N-i+1};};
const rec=L.reconcileSnake(snap,{current:[],findPlayer:n=>pool[n]||null,slotForOverall});
assert.deepEqual(rec.adds.map(a=>[a.overall,a.slot,a.orderSlot,a.keeper]),[[1,1,1,false],[2,2,2,false],[3,1,3,true]]);

// ---- worker route ----
const store={
  'league:fx-test':{id:'fx-test',platform:'fantrax',sport:'nhl',draftType:'snake',fantraxLeagueId:'abc123'},
  'league:fx-nokey':{id:'fx-nokey',platform:'fantrax',sport:'nhl',draftType:'snake',fantraxLeagueId:'missing'},
  'league:fx-auc':{id:'fx-auc',platform:'fantrax',sport:'nhl',draftType:'auction',fantraxLeagueId:'auc1'},
  'league:fx-bad':{id:'fx-bad',platform:'fantrax',sport:'nhl',draftType:'snake',fantraxLeagueId:'bad1'},
};
const kv={
  get:async(k,opts)=>{const v=store[k];return v==null?null:(opts?.type==='json'?v:JSON.stringify(v));},
  put:async(k,v)=>{store[k]=typeof v==='string'?JSON.parse(v):v;},
  delete:async(k)=>{delete store[k];},
  list:async({prefix})=>({keys:Object.keys(store).filter(k=>k.startsWith(prefix)).map(name=>({name}))}),
};
let playerIdFetches=0;
globalThis.fetch=async(url)=>{
  const u=String(url);
  assert.match(u,/[?&]apiKey=fx-secret(&|$)/,'must attach apiKey: '+u);
  if(u.includes('getDraftResults')){
    if(u.includes('auc1'))return {ok:true,status:200,json:async()=>({draftType:'AUCTION',draftOrder:['tA'],draftPicks:[{round:1,pick:1,teamId:'tA',playerId:'p1',bid:37}]})};
    if(u.includes('bad1'))return {ok:true,status:200,json:async()=>({draftType:'UNKNOWN_MODE',draftPicks:[]})};
    return {ok:true,status:200,json:async()=>draftResults};
  }
  if(u.includes('getLeagueInfo'))return {ok:true,status:200,json:async()=>leagueInfo};
  if(u.includes('getDraftPicks'))return {ok:false,status:404,json:async()=>({})}; // optional fallback
  if(u.includes('getPlayerIds')){playerIdFetches++;return {ok:true,status:200,json:async()=>playerIds};}
  throw new Error('unexpected url: '+u);
};
const env={MOCKS:kv,FANTRAX_API_KEY:'fx-secret'};
let res=await worker.fetch(new Request('https://x.test/api/fantrax/live-draft?league=fx-test'),env,{});
assert.equal(res.status,200);
assert.equal(res.headers.get('cache-control'),'no-store');
const body=await res.json();
assert.equal(body.count,3);
assert.equal(body.results[0].name,'Ace Center');
assert.deepEqual(body.tradedPicks,[]); // getDraftPicks 404 did not fail the poll
// Second poll reuses cached getPlayerIds.
res=await worker.fetch(new Request('https://x.test/api/fantrax/live-draft?league=fx-test'),env,{});
assert.equal(res.status,200);
assert.equal(playerIdFetches,1);
// Auction draft now succeeds and exposes bid as cost.
res=await worker.fetch(new Request('https://x.test/api/fantrax/live-draft?league=fx-auc'),env,{});
assert.equal(res.status,200);
const aucBody=await res.json();
assert.equal(aucBody.draftType,'auction');
assert.equal(aucBody.results[0].cost,37);
// Unsupported draft type still fails cleanly.
res=await worker.fetch(new Request('https://x.test/api/fantrax/live-draft?league=fx-bad'),env,{});
assert.equal(res.status,400);
// thirdRoundReversal maps to reversalRound: 3.
assert.equal(normalizeFantraxDraft({draftType:'SNAKE',thirdRoundReversal:true,draftPicks:[]},leagueInfo,playerIds,null).reversalRound,3);
// Missing key fails locally before calling Fantrax.
res=await worker.fetch(new Request('https://x.test/api/fantrax/live-draft?league=fx-nokey'),{MOCKS:kv},{});
assert.equal(res.status,400);

// Real Fantrax getPlayerIds "Last, First" format (confirmed live on trax50-nba-classic-12).
{
  const lfIds = {
    j: { name: 'Jokic, Nikola', position: 'C' },
    s: { name: 'Gilgeous-Alexander, Shai', position: 'PG' },
    p1: { name: 'Porter Jr., Michael', position: 'SF' },
    p2: { name: 'Porter, Michael Jr.', position: 'SF' },
  };
  const lfRes = {
    draftType: 'SNAKE',
    draftOrder: ['tA'],
    draftPicks: [
      { round: 1, pick: 1, teamId: 'tA', playerId: 'j' },
      { round: 1, pick: 2, teamId: 'tA', playerId: 's' },
      { round: 1, pick: 3, teamId: 'tA', playerId: 'p1' },
      { round: 1, pick: 4, teamId: 'tA', playerId: 'p2' },
    ],
  };
  const lfSnap = normalizeFantraxDraft(lfRes, { teamInfo: { tA: { name: 'Alpha' } } }, lfIds, null);
  assert.deepEqual(lfSnap.results.map(r => r.name), [
    'Nikola Jokic',
    'Shai Gilgeous-Alexander',
    'Michael Porter Jr.',
    'Michael Porter Jr.',
  ]);
}
console.log('fantrax-draft ok');
