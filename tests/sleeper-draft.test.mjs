import assert from 'node:assert/strict';
import { chooseSleeperDraft, normalizeSleeperDraft } from '../sleeper-draft.js';
await import('../public/live-draft-sync.js');
const L=globalThis.LiveDraftSync;

assert.equal(chooseSleeperDraft([],null),null);
assert.equal(chooseSleeperDraft([{draft_id:'2',status:'complete'},{draft_id:'1',status:'drafting'}]).draft_id,'1');
assert.equal(chooseSleeperDraft([{draft_id:'2',status:'complete'},{draft_id:'1',status:'complete'}]).draft_id,'2');
assert.equal(chooseSleeperDraft([{draft_id:'2'},{draft_id:'1'}],'1').draft_id,'1');
assert.equal(chooseSleeperDraft([{draft_id:'2'}],'9'),null);

const draft={draft_id:'d1',type:'snake',status:'drafting',slot_to_roster_id:{1:10,2:3,3:5}};
const rosters=[{roster_id:10,owner_id:'u1'},{roster_id:3,owner_id:'u2'},{roster_id:5,owner_id:'u3'}];
const users=[{user_id:'u1',display_name:'Hovo',metadata:{team_name:'Pennybags'}},{user_id:'u2',display_name:'Dan'},{user_id:'u3',display_name:'Eve'}];
const pk=(n,rid,first,last,pos,extra={})=>({pick_no:n,round:Math.ceil(n/3),roster_id:rid,player_id:'p'+n,is_keeper:null,metadata:{first_name:first,last_name:last,position:pos,team:'XXX'},...extra});
// pick 3 (slot 3 / roster 5) was traded to roster 10; pick 5 is a keeper; a not-yet-made pick has no player.
const picks=[pk(2,3,'Bo','Wide','WR'),pk(1,10,'Ace','Back','RB'),pk(3,10,'Cy','Tight','TE'),pk(5,3,'Keeper','Guy','QB',{is_keeper:true}),{pick_no:4,round:2,roster_id:5,player_id:null,metadata:{}}];
const traded=[
  {season:'2026',round:2,roster_id:5,previous_owner_id:5,owner_id:10},   // roster 5 (slot 3) -> roster 10
  {season:'2027',round:1,roster_id:3,previous_owner_id:3,owner_id:5},    // next year's pick: ignored
];
draft.season='2026';
const snap=normalizeSleeperDraft(draft,picks,rosters,users,traded);
assert.deepEqual(snap.tradedPicks,[{round:2,originalKey:'5',originalSlot:3,ownerKey:'10'}]);
assert.deepEqual(snap.results.map(r=>[r.pick,r.name,r.teamKey,r.keeper]),[[1,'Ace Back','10',false],[2,'Bo Wide','3',false],[3,'Cy Tight','10',false],[5,'Keeper Guy','3',true]]);
assert.deepEqual(snap.teams.map(t=>[t.key,t.name,t.slot]),[['10','Pennybags',1],['3','Dan',2],['5','Eve',3]]);

// Round-trips through the shared snake reconciler; roster->slot comes from slot_to_roster_id, no name matching needed.
const players={'Ace Back':{id:1},'Bo Wide':{id:2},'Cy Tight':{id:3},'Keeper Guy':{id:4}};
const slotForOverall=ov=>{const N=3,r=Math.ceil(ov/N),i=ov-(r-1)*N;return {round:r,slot:r%2===1?i:N-i+1};};
const r=L.reconcileSnake(snap,{current:[],findPlayer:n=>players[n]||null,isKeeper:p=>p.id===4,slotForOverall});
assert.deepEqual(r.adds.map(a=>[a.overall,a.slot,a.orderSlot]),[[1,1,1],[2,2,2],[3,1,3]]); // pick 3: owned by slot 1, board column 3
assert.equal(r.unmapped.length,0);
console.log('sleeper-draft ok');
