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
