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

  root.LiveDraftSync={buildTeamSlotMap,reconcile};
})(typeof globalThis==='object'?globalThis:this);
