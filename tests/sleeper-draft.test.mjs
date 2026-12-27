import assert from 'node:assert/strict';
import { chooseSleeperDraft, needsSleeperPlayerLookup, normalizeSleeperDraft } from '../sleeper-draft.js';
await import('../public/live-draft-sync.js');
const L=globalThis.LiveDraftSync;

assert.equal(chooseSleeperDraft([],null),null);
assert.equal(chooseSleeperDraft([{draft_id:'2',status:'complete'},{draft_id:'1',status:'drafting'}]).draft_id,'1');
assert.equal(chooseSleeperDraft([{draft_id:'2',status:'complete'},{draft_id:'1',status:'complete'}]).draft_id,'2');
assert.equal(chooseSleeperDraft([{draft_id:'2'},{draft_id:'1'}],'1').draft_id,'1');
assert.equal(chooseSleeperDraft([{draft_id:'2'}],'9'),null);

const draft={draft_id:'d1',type:'snake',status:'drafting',season:'2026',slot_to_roster_id:{1:10,2:3,3:5}};
// Roster 10 has keeper 'p5' already slotted on the board; roster 3 has unslotted keeper 'p99'.
const rosters=[{roster_id:10,owner_id:'u1',keepers:['p5']},{roster_id:3,owner_id:'u2',keepers:['p99']},{roster_id:5,owner_id:'u3'}];
const users=[{user_id:'u1',display_name:'Hovo',metadata:{team_name:'Pennybags'}},{user_id:'u2',display_name:'Dan'},{user_id:'u3',display_name:'Eve'}];
const pk=(n,rid,first,last,pos,extra={})=>({pick_no:n,round:Math.ceil(n/3),roster_id:rid,player_id:'p'+n,is_keeper:null,metadata:{first_name:first,last_name:last,position:pos,team:'XXX'},...extra});
const picks=[pk(2,3,'Bo','Wide','WR'),pk(1,10,'Ace','Back','RB'),pk(3,10,'Cy','Tight','TE'),pk(5,3,'Keeper','Guy','QB',{is_keeper:true}),{pick_no:4,round:2,roster_id:5,player_id:null,metadata:{}}];
const traded=[
  {season:'2026',round:2,roster_id:5,previous_owner_id:5,owner_id:10},
  {season:'2027',round:1,roster_id:3,previous_owner_id:3,owner_id:5},
];
assert.equal(needsSleeperPlayerLookup([{roster_id:10,keepers:['p5']}],picks),false); // already slotted
assert.equal(needsSleeperPlayerLookup(rosters,picks),true);                        // p99 needs lookup
const playersById={p99:{first_name:'Pre',last_name:'Kept',position:'WR'}};
const snap=normalizeSleeperDraft(draft,picks,rosters,users,traded,playersById);
assert.deepEqual(snap.tradedPicks,[{round:2,originalKey:'5',originalSlot:3,ownerKey:'10'}]);
assert.deepEqual(snap.results.map(r=>[r.pick,r.name,r.teamKey,r.keeper]),[[1,'Ace Back','10',false],[2,'Bo Wide','3',false],[3,'Cy Tight','10',false],[5,'Keeper Guy','3',true]]);
assert.deepEqual(snap.teams.map(t=>[t.key,t.name,t.slot]),[['10','Pennybags',1],['3','Dan',2],['5','Eve',3]]);
assert.deepEqual(snap.keepers,[{playerKey:'p99',name:'Pre Kept',pos:'WR',teamKey:'3',round:null,cost:null,unresolved:false}]);

// Round-trips through the shared snake reconciler: slotted keeper reserves pick 5; unslotted keeper shows on slot 2 roster.
const players={'Ace Back':{id:1,name:'Ace Back'},'Bo Wide':{id:2,name:'Bo Wide'},'Cy Tight':{id:3,name:'Cy Tight'},'Keeper Guy':{id:4,name:'Keeper Guy'},'Pre Kept':{id:5,name:'Pre Kept'}};
const slotForOverall=ov=>{const N=3,r=Math.ceil(ov/N),i=ov-(r-1)*N;return {round:r,slot:r%2===1?i:N-i+1};};
const r=L.reconcileSnake(snap,{current:[],findPlayer:n=>players[n]||null,isKeeper:()=>false,slotForOverall});
assert.deepEqual(r.adds.map(a=>[a.overall,a.slot,a.orderSlot,a.keeper]),[[1,1,1,false],[2,2,2,false],[3,1,3,false],[5,2,2,true]]);
assert.deepEqual(r.unslottedKeepers,[{playerId:5,name:'Pre Kept',team:2,round:null,synced:true}]);
assert.equal(r.unmapped.length,0);
console.log('sleeper-draft ok');

// ---- Sleeper auction + reversal_round ----
{
  const aucDraft={draft_id:'da',type:'auction',status:'drafting',season:'2026',slot_to_roster_id:{1:10,2:3}};
  const aucPicks=[
    {pick_no:1,round:1,roster_id:10,player_id:'p1',is_keeper:false,metadata:{first_name:'Ace',last_name:'Back',position:'RB',amount:'42'}},
    {pick_no:2,round:1,roster_id:3,player_id:'p2',is_keeper:true,metadata:{first_name:'Bo',last_name:'Wide',position:'WR',amount:'15'}},
  ];
  const aSnap=normalizeSleeperDraft(aucDraft,aucPicks,rosters,users,[]);
  assert.equal(aSnap.draftType,'auction');
  assert.deepEqual(aSnap.results.map(x=>[x.name,x.cost,x.keeper]),[['Ace Back',42,false],['Bo Wide',15,true]]);
  const ar=L.reconcile(aSnap,{current:[],findPlayer:n=>players[n]||null,isKeeper:()=>false});
  assert.deepEqual(ar.adds.map(x=>[x.playerId,x.owner,x.price]),[[1,1,42]]);
  assert.deepEqual(ar.keepers,[{playerId:2,name:'Bo Wide',team:2,round:15,synced:true}]);
  const revDraft={...draft,settings:{reversal_round:3}};
  assert.equal(normalizeSleeperDraft(revDraft,picks,rosters,users,traded).reversalRound,3);
  console.log('sleeper-draft auction/3rr ok');
}
