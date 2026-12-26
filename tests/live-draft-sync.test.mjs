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
