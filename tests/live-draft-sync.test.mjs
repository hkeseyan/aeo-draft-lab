import assert from 'node:assert/strict';
await import('../public/live-draft-sync.js');
const L=globalThis.LiveDraftSync;
const players={'Ace Back':{id:1,name:'Ace Back'},'Bo Wide':{id:2,name:'Bo Wide'},'Cy Tight':{id:3,name:'Cy Tight'},'Keeper Guy':{id:4,name:'Keeper Guy'},'Bench Keeper':{id:5,name:'Bench Keeper'}};
const findPlayer=n=>players[n]||null;
const teams=[{key:'1.l.9.t.1',name:'Pennybags',mine:true},{key:'1.l.9.t.2',name:'Red Rockets'},{key:'1.l.9.t.7',name:'Ghost'}];
const opts={ownerSlot:{Hovo:1,Dan:2},teamNames:{2:'Red Rockets'},meSlot:1,findPlayer,isKeeper:p=>p.id===4};
const snap={teams,results:[
  {name:'Ace Back',teamKey:'1.l.9.t.1',cost:40},
  {name:'Bo Wide',teamKey:'1.l.9.t.2',cost:12},
  {name:'Keeper Guy',teamKey:'1.l.9.t.2',cost:5,keeper:true},
  {name:'Bench Keeper',teamKey:'1.l.9.t.1',cost:null,keeper:true},
  {name:'Cy Tight',teamKey:'1.l.9.t.2',cost:null},
  {name:'Nobody',teamKey:'1.l.9.t.2',cost:3},
  {name:'Cy Tight',teamKey:'1.l.9.t.7',cost:9},
]};
let r=L.reconcile(snap,{...opts,current:[]});
assert.deepEqual(r.adds.map(a=>[a.playerId,a.owner,a.price]),[[1,1,40],[2,2,12]]);
// Bench Keeper is captured (even with no cost yet); manual Keeper Guy (id 4) is skipped.
assert.deepEqual(r.keepers,[{playerId:5,name:'Bench Keeper',team:1,round:null,synced:true}]);
assert.deepEqual(r.unmapped,['Ghost']);
assert.deepEqual(r.unmatched,['Nobody']);
// Auction unslotted keeper from snapshot.keepers with a cost is captured too.
r=L.reconcile({teams,results:[],keepers:[{name:'Bench Keeper',teamKey:'1.l.9.t.2',cost:14}]},{...opts,current:[]});
assert.deepEqual(r.keepers,[{playerId:5,name:'Bench Keeper',team:2,round:14,synced:true}]);
// Idempotent: re-polling the same snapshot changes nothing.
r=L.reconcile(snap,{...opts,current:[{playerId:1,owner:1,price:40,synced:true},{playerId:2,owner:2,price:12,synced:true}]});
assert.equal(r.adds.length+r.updates.length+r.removes.length,0);
// Commissioner corrects a price/owner -> update, only for synced rows.
r=L.reconcile(snap,{...opts,current:[{playerId:1,owner:1,price:35,synced:true},{playerId:2,owner:1,price:12}]});
assert.deepEqual(r.updates,[{playerId:1,owner:1,price:40}]);
// Manual entries are never overwritten or removed; undone synced picks are removed.
r=L.reconcile({teams,results:[]},{...opts,current:[{playerId:1,owner:1,price:40,synced:true},{playerId:3,owner:2,price:7}]});
assert.deepEqual(r.removes,[1]);
console.log('live-draft-sync ok');

// ---- snake ----
{
  const N=4, slotForOverall=ov=>{const r=Math.ceil(ov/N),i=ov-(r-1)*N;return {round:r,slot:r%2===1?i:N-i+1};};
  const teams=[{key:'9.t.1',name:'Pennybags',mine:true},{key:'9.t.2',name:'Red Rockets'},{key:'9.t.3',name:'Blue'}];
  const o={ownerSlot:{Hovo:1,Dan:2},teamNames:{3:'Blue'},meSlot:1,findPlayer,isKeeper:()=>false,slotForOverall};
  const snap={teams,results:[
    {pick:1,round:1,name:'Ace Back',teamKey:'9.t.1',playerKey:'a'},
    {pick:2,round:1,name:'Bo Wide',teamKey:'9.t.2',playerKey:'b'},
    {pick:3,round:1,name:'Keeper Guy',teamKey:'9.t.3',playerKey:'k',keeper:true},
    {pick:4,round:1,name:'Cy Tight',teamKey:'9.t.3',playerKey:'c'},   // traded pick: Yahoo team wins over draft order (slot 4)
  ],keepers:[
    {playerKey:'k',name:'Keeper Guy',teamKey:'9.t.3',round:null},    // already slotted at pick 3 -> not duplicated
    {playerKey:'bk',name:'Bench Keeper',teamKey:'9.t.1',round:null}, // no pick slot yet -> unslottedKeepers
  ]};
  let r=L.reconcileSnake(snap,{...o,current:[]});
  // Slotted keeper reserves pick 3 with keeper:true & costRound!
  assert.deepEqual(r.adds.map(a=>[a.overall,a.slot,a.playerId,a.keeper]),[[1,1,1,false],[2,2,2,false],[3,3,4,true],[4,3,3,false]]);
  assert.equal(r.adds[2].costRound,1);
  assert.deepEqual(r.unslottedKeepers,[{playerId:5,name:'Bench Keeper',team:1,round:null,synced:true}]);
  const have=r.adds;
  r=L.reconcileSnake(snap,{...o,current:have});
  assert.equal(r.adds.length+r.updates.length+r.removes.length,0);
  // Commissioner toggles keeper flag or swaps the player -> update; undone pick 4 -> remove.
  const snap2={teams,results:[snap.results[0],{pick:2,round:1,name:'Cy Tight',teamKey:'9.t.2',playerKey:'c'},{pick:3,round:1,name:'Keeper Guy',teamKey:'9.t.3',playerKey:'k',keeper:false}]};
  r=L.reconcileSnake(snap2,{...o,current:have});
  assert.deepEqual(r.updates.map(u=>[u.overall,u.playerId,u.keeper]),[[2,3,false],[3,4,false]]);
  assert.deepEqual(r.removes,[4]);
  // Manual picks are preserved and conflicts reported; agreeing manual pick does NOT conflict.
  r=L.reconcileSnake(snap,{...o,current:[{overall:1,round:1,slot:1,playerId:1,keeper:false},{overall:2,round:1,slot:2,playerId:5,keeper:false}]});
  assert.deepEqual(r.conflicts,['Bo Wide']);
  // Manual player already at pick 1 does not show up in unslottedKeepers.
  assert.deepEqual(r.adds.map(a=>a.overall),[3,4]);
  console.log('live-draft-sync snake ok');
}

// ---- traded picks (ownership of picks not made yet) ----
{
  const N=4, slotForOverall=ov=>{const r=Math.ceil(ov/N),i=ov-(r-1)*N;return {round:r,slot:r%2===1?i:N-i+1};};
  const overall=(r,s)=>(r-1)*N+(r%2===1?s:N-s+1);
  const teams=[{key:'t1',name:'A',slot:1},{key:'t2',name:'B',slot:2},{key:'t3',name:'C',slot:3},{key:'t4',name:'D',slot:4}];
  const base={ownerSlot:{},teamNames:{},overall,slotForOverall};

  // Sleeper shape: round 2, original column 4 (overall 5) now belongs to team 1.
  let snap={teams,tradedPicks:[{round:2,originalSlot:4,ownerKey:'t1'}]};
  let p=L.ownershipPlan(snap,{...base});
  assert.deepEqual(p.set,[{overall:5,slot:1}]);
  assert.equal(p.suspicious,false);
  assert.deepEqual(p.pendingManual,[]);
  // Already applied -> idempotent; picks already made are left to the pick itself.
  assert.equal(L.ownershipPlan(snap,{...base,existing:{5:1},syncOwned:new Set([5])}).set.length,0);
  assert.equal(L.ownershipPlan(snap,{...base,made:new Set([5])}).set.length,0);
  // Trade reversed on the platform -> the override this sync made is cleared.
  p=L.ownershipPlan({teams,tradedPicks:[]},{...base,existing:{5:1},syncOwned:new Set([5])});
  assert.deepEqual(p.clear,[5]);
  // A hand-entered override is never replaced or cleared, and a disagreement is reported.
  p=L.ownershipPlan(snap,{...base,existing:{5:3}});
  assert.deepEqual(p.set,[]);assert.deepEqual(p.conflicts,[5]);
  // A commissioner-announced manual trade not yet on Sleeper is kept and surfaced as pendingManual.
  p=L.ownershipPlan({teams,tradedPicks:[]},{...base,existing:{5:3}});
  assert.deepEqual(p.clear,[]);
  assert.deepEqual(p.pendingManual,[5]);
  // A second trade arriving mid-draft is picked up on the next poll.
  p=L.ownershipPlan({teams,tradedPicks:[{round:2,originalSlot:4,ownerKey:'t1'},{round:3,originalSlot:2,ownerKey:'t4'}]},{...base,existing:{5:1},syncOwned:new Set([5])});
  assert.deepEqual(p.set,[{overall:overall(3,2),slot:4}]);

  // Yahoo shape: full order. Only differences become overrides; manual override on a base pick -> pendingManual.
  const order=[];for(let ov=1;ov<=12;ov++)order.push({pick:ov,teamKey:'t'+slotForOverall(ov).slot});
  order[6].teamKey='t1';   // overall 7 traded to team 1
  p=L.ownershipPlan({teams,pickOwners:order},{...base,existing:{2:4}});
  assert.deepEqual(p.set,[{overall:7,slot:1}]);
  assert.deepEqual(p.pendingManual,[2]);
  // ...but if the orders simply disagree (mis-mapped slots), refuse to rewrite ownership.
  const flipped=order.map(o=>({pick:o.pick,teamKey:'t'+(5-Number(o.teamKey.slice(1)))}));
  p=L.ownershipPlan({teams,pickOwners:flipped},{...base});
  assert.equal(p.suspicious,true);assert.equal(p.set.length,0);
  // Yahoo not listing unmade picks at all -> nothing known, nothing changed, no false pendingManual warning.
  p=L.ownershipPlan({teams,pickOwners:[]},{...base,existing:{2:4}});
  assert.equal(p.known,false);assert.equal(p.set.length+p.clear.length,0);assert.deepEqual(p.pendingManual,[]);
  console.log('live-draft-sync traded picks ok');
}

// ---- 3rd-round reversal (3RR) ----
{
  const N=4;
  // r1: 1,2,3,4 | r2: 4,3,2,1 | r3: 4,3,2,1 | r4: 1,2,3,4
  assert.equal(L.overallFor(1,1,N,'snake',3),1);
  assert.equal(L.overallFor(2,4,N,'snake',3),5);
  assert.equal(L.overallFor(3,4,N,'snake',3),9);
  assert.equal(L.overallFor(3,1,N,'snake',3),12);
  assert.equal(L.overallFor(4,1,N,'snake',3),13);
  assert.deepEqual(L.slotForOverallFor(9,N,'snake',3),{round:3,slot:4});
  assert.deepEqual(L.slotForOverallFor(13,N,'snake',3),{round:4,slot:1});
  const teams=[{key:'t1',name:'A',slot:1},{key:'t2',name:'B',slot:2},{key:'t3',name:'C',slot:3},{key:'t4',name:'D',slot:4}];
  const overall=(r,s)=>L.overallFor(r,s,N,'snake',0);
  const slotForOverall=ov=>L.slotForOverallFor(ov,N,'snake',0);
  // Yahoo-style full 3RR order across 4 rounds with 1 trade (overall 10: slot 3 -> slot 1).
  const order=[];
  for(let ov=1;ov<=16;ov++)order.push({pick:ov,teamKey:'t'+L.slotForOverallFor(ov,N,'snake',3).slot});
  order[9].teamKey='t1';
  const p=L.ownershipPlan({teams,pickOwners:order},{ownerSlot:{},teamNames:{},overall,slotForOverall,teams:N,draftType:'snake'});
  assert.equal(p.detectedReversalRound,3);
  assert.equal(p.suspicious,false);
  assert.deepEqual(p.set,[{overall:10,slot:1}]);
  // Sleeper-style round-level traded pick with explicit reversalRound=3 places round 3 slot 4 at overall 9 (not 12).
  const sp=L.ownershipPlan({teams,reversalRound:3,tradedPicks:[{round:3,originalSlot:4,ownerKey:'t1'}]},{ownerSlot:{},teamNames:{},overall,slotForOverall,teams:N,draftType:'snake'});
  assert.deepEqual(sp.set,[{overall:9,slot:1}]);
  console.log('live-draft-sync 3rr ok');
}
