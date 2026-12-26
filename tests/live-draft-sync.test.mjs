import assert from 'node:assert/strict';
await import('../public/live-draft-sync.js');
const L=globalThis.LiveDraftSync;
const players={'Ace Back':{id:1},'Bo Wide':{id:2},'Cy Tight':{id:3},'Keeper Guy':{id:4}};
const findPlayer=n=>players[n]||null;
const teams=[{key:'1.l.9.t.1',name:'Pennybags',mine:true},{key:'1.l.9.t.2',name:'Red Rockets'},{key:'1.l.9.t.7',name:'Ghost'}];
const opts={ownerSlot:{Hovo:1,Dan:2},teamNames:{2:'Red Rockets'},meSlot:1,findPlayer,isKeeper:p=>p.id===4};
const snap={teams,results:[
  {name:'Ace Back',teamKey:'1.l.9.t.1',cost:40},
  {name:'Bo Wide',teamKey:'1.l.9.t.2',cost:12},
  {name:'Keeper Guy',teamKey:'1.l.9.t.2',cost:5,keeper:true},
  {name:'Cy Tight',teamKey:'1.l.9.t.2',cost:null},
  {name:'Nobody',teamKey:'1.l.9.t.2',cost:3},
  {name:'Cy Tight',teamKey:'1.l.9.t.7',cost:9},
]};
let r=L.reconcile(snap,{...opts,current:[]});
assert.deepEqual(r.adds.map(a=>[a.playerId,a.owner,a.price]),[[1,1,40],[2,2,12]]);
assert.deepEqual(r.unmapped,['Ghost']);
assert.deepEqual(r.unmatched,['Nobody']);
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
  const o={ownerSlot:{Hovo:1,Dan:2},teamNames:{3:'Blue'},meSlot:1,findPlayer,isKeeper:p=>p.id===4,slotForOverall};
  const snap={teams,results:[
    {pick:1,round:1,name:'Ace Back',teamKey:'9.t.1',playerKey:'a'},
    {pick:2,round:1,name:'Bo Wide',teamKey:'9.t.2',playerKey:'b'},
    {pick:3,round:1,name:'Keeper Guy',teamKey:'9.t.3',playerKey:'k',keeper:true},
    {pick:4,round:1,name:'Cy Tight',teamKey:'9.t.3',playerKey:'c'},   // traded pick: Yahoo team wins over draft order (slot 4)
  ]};
  let r=L.reconcileSnake(snap,{...o,current:[]});
  assert.deepEqual(r.adds.map(a=>[a.overall,a.slot,a.playerId]),[[1,1,1],[2,2,2],[4,3,3]]);
  const have=r.adds;
  r=L.reconcileSnake(snap,{...o,current:have});
  assert.equal(r.adds.length+r.updates.length+r.removes.length,0);
  // Commissioner swaps the player at pick 2 -> update; undone pick 4 -> remove.
  const snap2={teams,results:[snap.results[0],{pick:2,round:1,name:'Cy Tight',teamKey:'9.t.2',playerKey:'c'}]};
  r=L.reconcileSnake(snap2,{...o,current:have});
  assert.deepEqual(r.updates.map(u=>[u.overall,u.playerId]),[[2,3]]);
  assert.deepEqual(r.removes,[4]);
  // Manual picks are preserved and conflicts reported.
  r=L.reconcileSnake(snap,{...o,current:[{overall:1,round:1,slot:1,playerId:2,keeper:false}]});
  assert.deepEqual(r.conflicts,['Ace Back','Bo Wide']);
  assert.equal(r.adds.length,1);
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
  // Already applied -> idempotent; picks already made are left to the pick itself.
  assert.equal(L.ownershipPlan(snap,{...base,existing:{5:1},syncOwned:new Set([5])}).set.length,0);
  assert.equal(L.ownershipPlan(snap,{...base,made:new Set([5])}).set.length,0);
  // Trade reversed on the platform -> the override this sync made is cleared.
  p=L.ownershipPlan({teams,tradedPicks:[]},{...base,existing:{5:1},syncOwned:new Set([5])});
  assert.deepEqual(p.clear,[5]);
  // A hand-entered override is never replaced or cleared, but a disagreement is reported.
  p=L.ownershipPlan(snap,{...base,existing:{5:3}});
  assert.deepEqual(p.set,[]);assert.deepEqual(p.conflicts,[5]);
  p=L.ownershipPlan({teams,tradedPicks:[]},{...base,existing:{5:3}});
  assert.deepEqual(p.clear,[]);
  // A second trade arriving mid-draft is picked up on the next poll.
  p=L.ownershipPlan({teams,tradedPicks:[{round:2,originalSlot:4,ownerKey:'t1'},{round:3,originalSlot:2,ownerKey:'t4'}]},{...base,existing:{5:1},syncOwned:new Set([5])});
  assert.deepEqual(p.set,[{overall:overall(3,2),slot:4}]);

  // Yahoo shape: full order. Only differences become overrides.
  const order=[];for(let ov=1;ov<=12;ov++)order.push({pick:ov,teamKey:'t'+slotForOverall(ov).slot});
  order[6].teamKey='t1';   // overall 7 traded to team 1
  p=L.ownershipPlan({teams,pickOwners:order},{...base});
  assert.deepEqual(p.set,[{overall:7,slot:1}]);
  // ...but if the orders simply disagree (mis-mapped slots), refuse to rewrite ownership.
  const flipped=order.map(o=>({pick:o.pick,teamKey:'t'+(5-Number(o.teamKey.slice(1)))}));
  p=L.ownershipPlan({teams,pickOwners:flipped},{...base});
  assert.equal(p.suspicious,true);assert.equal(p.set.length,0);
  // Yahoo not listing unmade picks at all -> nothing known, nothing changed.
  p=L.ownershipPlan({teams,pickOwners:[]},{...base});
  assert.equal(p.known,false);assert.equal(p.set.length+p.clear.length,0);
  console.log('live-draft-sync traded picks ok');
}
