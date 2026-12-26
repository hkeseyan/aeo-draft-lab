// Live auction-draft sync: pure reconciliation of a Yahoo draft-results
// snapshot against the Draft Room's own auctionPicks. No DOM, no network --
// index.html owns polling and rendering; this decides what changed.
//
// Yahoo only publishes *completed* sales (player, team, price). It does not
// expose the current nomination or live bid, so those stay manual.
(function(root){
  'use strict';

  const norm=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[.'’`-]/g,'').replace(/\s+/g,' ').trim();

  // Map Yahoo team -> Draft Lab slot. Priority: your own team (is_owned_by_current_login),
  // then owner/team-name match, then the numeric suffix of the team key (…t.N).
  function buildTeamSlotMap(teams,{ownerSlot={},teamNames={},meSlot=null}={}){
    const byName=new Map();
    Object.entries(ownerSlot).forEach(([o,s])=>byName.set(norm(o),+s));
    Object.entries(teamNames).forEach(([s,n])=>{if(n)byName.set(norm(n),+s);});
    const slots=new Set(Object.values(ownerSlot).map(Number));
    Object.keys(teamNames).forEach(s=>slots.add(+s));
    const map={},unmapped=[];
    for(const t of teams||[]){
      let slot=null;
      if(t.mine&&meSlot)slot=+meSlot;
      else if(t.slot!=null)slot=+t.slot;          // platform told us the slot outright (Sleeper)
      else if(byName.has(norm(t.name)))slot=byName.get(norm(t.name));
      else{
        const m=String(t.key||'').match(/\.t\.(\d+)$/);
        if(m&&slots.has(+m[1]))slot=+m[1];
      }
      if(slot==null)unmapped.push(t.name||t.key);else map[t.key]=slot;
    }
    return {map,unmapped};
  }

  // snapshot: {teams,results} from /api/yahoo/live-draft
  // current:  existing auctionPicks [{playerId,owner,price,synced?}]
  // findPlayer(name) -> {id,drafted?} | null
  // isKeeper(player)  -> true when the player is already a declared keeper
  function reconcile(snapshot,{current=[],findPlayer,isKeeper=()=>false,ownerSlot,teamNames,meSlot}={}){
    const {map,unmapped}=buildTeamSlotMap(snapshot.teams,{ownerSlot,teamNames,meSlot});
    const have=new Map(current.map(a=>[a.playerId,a]));
    const adds=[],updates=[],unmatched=[],seen=new Set();
    for(const r of snapshot.results||[]){
      if(r.keeper)continue;                                  // keepers are loaded separately
      if(r.cost==null)continue;                              // nominated/in progress, no price yet
      const p=findPlayer(r.name);
      if(!p){unmatched.push(r.name);continue;}
      if(isKeeper(p))continue;
      const slot=map[r.teamKey];
      if(slot==null)continue;                                // reported via `unmapped`
      seen.add(p.id);
      const ex=have.get(p.id);
      if(!ex)adds.push({playerId:p.id,owner:slot,price:r.cost,synced:true});
      else if(ex.synced&&(ex.owner!==slot||ex.price!==r.cost))updates.push({playerId:p.id,owner:slot,price:r.cost});
    }
    // A pick we synced earlier that Yahoo no longer reports was undone by the commissioner.
    const removes=current.filter(a=>a.synced&&!seen.has(a.playerId)).map(a=>a.playerId);
    return {adds,updates,removes,unmapped,unmatched};
  }

  // Snake/linear drafts. Yahoo's `pick` is the overall pick number and its team
  // is authoritative (traded picks included), so the slot comes from the team map,
  // falling back to the slot the draft order assigns that overall.
  // current: existing picks [{overall,round,slot,playerId,keeper,synced?}]
  // slotForOverall(ov) -> {round,slot}
  function reconcileSnake(snapshot,{current=[],findPlayer,isKeeper=()=>false,slotForOverall,ownerSlot,teamNames,meSlot}={}){
    const {map,unmapped}=buildTeamSlotMap(snapshot.teams,{ownerSlot,teamNames,meSlot});
    const byOverall=new Map(current.map(p=>[p.overall,p]));
    const byPlayer=new Map(current.map(p=>[p.playerId,p]));
    const adds=[],updates=[],unmatched=[],conflicts=[],seen=new Set();
    for(const r of snapshot.results||[]){
      if(r.keeper||!r.pick||!r.playerKey)continue;
      const pl=findPlayer(r.name,r.pos);
      if(!pl){unmatched.push(r.name);continue;}
      if(isKeeper(pl))continue;
      const {round,slot:orderSlot}=slotForOverall(r.pick);
      const slot=map[r.teamKey]!=null?map[r.teamKey]:orderSlot;
      const atPick=byOverall.get(r.pick),prior=byPlayer.get(pl.id);
      // Never touch a pick the user entered by hand; surface a disagreement instead.
      if(prior&&!prior.synced&&prior.overall!==r.pick){conflicts.push(r.name);continue;}
      if(atPick&&!atPick.synced){if(atPick.playerId!==pl.id)conflicts.push(r.name);continue;}
      seen.add(r.pick);
      const row={overall:r.pick,round:r.round||round,slot,orderSlot,playerId:pl.id,keeper:false,synced:true};
      if(!atPick)adds.push(row);
      else if(atPick.playerId!==pl.id||atPick.slot!==slot)updates.push(row);
    }
    const removes=current.filter(p=>p.synced&&!seen.has(p.overall)).map(p=>p.overall);
    return {adds,updates,removes,unmapped,unmatched,conflicts};
  }

  // Who owns each pick *number*, including picks not made yet. Two source shapes:
  //   snapshot.tradedPicks [{round,originalSlot,ownerKey}]  (Sleeper: only the traded ones)
  //   snapshot.pickOwners  [{pick,teamKey}]                 (Yahoo: the whole order, if it lists unmade picks)
  // existing: pickOwnerOverride {overall:slot}; syncOwned: Set of overalls this sync created.
  // made: Set of overalls already drafted (their owner comes from the pick itself, see reconcileSnake).
  // Returns {set:[{overall,slot}], clear:[overall], conflicts:[overall], unmapped:[], suspicious:bool, known:bool}.
  function ownershipPlan(snapshot,{ownerSlot,teamNames,meSlot,overall,slotForOverall,existing={},syncOwned=new Set(),made=new Set()}={}){
    const {map,unmapped}=buildTeamSlotMap(snapshot.teams,{ownerSlot,teamNames,meSlot});
    const desired=new Map();   // overall -> slot the source says holds it
    let fullOrder=false;
    for(const t of snapshot.tradedPicks||[]){
      if(t.originalSlot==null||map[t.ownerKey]==null)continue;
      desired.set(overall(t.round,t.originalSlot),map[t.ownerKey]);
    }
    if(Array.isArray(snapshot.pickOwners)&&snapshot.pickOwners.length){
      fullOrder=true;
      for(const o of snapshot.pickOwners){if(map[o.teamKey]!=null)desired.set(o.pick,map[o.teamKey]);}
    }
    const known=desired.size>0||(snapshot.tradedPicks||[]).length>0;
    const differing=[...desired].filter(([ov,s])=>!made.has(ov)&&slotForOverall(ov).slot!==s);
    const open=[...desired].filter(([ov])=>!made.has(ov)).length;
    // A full order that disagrees with ours on many picks almost certainly means the two draft orders
    // differ (slots mis-mapped), not that a third of the picks were traded. Don't rewrite ownership on that.
    const suspicious=fullOrder&&open>=6&&differing.length/open>0.35;
    const set=[],clear=[],conflicts=[];
    if(!suspicious){
      for(const [ov,slot] of desired){
        if(made.has(ov))continue;
        const base=slotForOverall(ov).slot;
        if(slot===base){if(syncOwned.has(ov))clear.push(ov);continue;}
        const cur=existing[ov];
        if(cur!=null&&!syncOwned.has(ov)){if(cur!==slot)conflicts.push(ov);continue;}   // hand-entered trade wins, but say so
        if(cur!==slot)set.push({overall:ov,slot});
      }
      // A trade this sync recorded that the source no longer reports was undone.
      for(const ov of syncOwned){if(!made.has(ov)&&!desired.has(ov)&&!clear.includes(ov))clear.push(ov);}
    }
    return {set,clear,conflicts,unmapped,suspicious,known};
  }

  root.LiveDraftSync={buildTeamSlotMap,reconcile,reconcileSnake,ownershipPlan};
})(typeof globalThis==='object'?globalThis:this);
