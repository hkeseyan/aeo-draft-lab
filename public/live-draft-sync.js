// Live draft sync: pure reconciliation of a Yahoo, Sleeper, or Fantrax draft
// snapshot against the Draft Room's own auctionPicks, picks, KEEPERS, and
// pickOwnerOverride. No DOM, no network -- index.html owns polling and rendering.
//
// Yahoo only publishes *completed* sales (player, team, price) and does not
// expose the current nomination or live bid, so those stay manual.
(function(root){
  'use strict';

  const norm=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[.'’`-]/g,'').replace(/\s+/g,' ').trim();

  // Map platform team -> Draft Lab slot. Priority: your own team (Yahoo),
  // explicit slot from the platform (Sleeper/Fantrax), owner/team-name match,
  // then numeric suffix of Yahoo team key (…t.N).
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
      else if(t.slot!=null)slot=+t.slot;
      else if(byName.has(norm(t.name)))slot=byName.get(norm(t.name));
      else{
        const m=String(t.key||'').match(/\.t\.(\d+)$/);
        if(m&&slots.has(+m[1]))slot=+m[1];
      }
      if(slot==null)unmapped.push(t.name||t.key);else map[t.key]=slot;
    }
    return {map,unmapped};
  }

  // Auction reconciliation.
  // snapshot: {teams,results,keepers?}
  // current:  existing auctionPicks [{playerId,owner,price,synced?}]
  // findPlayer(name, pos?) -> {id,name,drafted?} | null
  // isKeeper(player)       -> true when player is already a *manual* keeper
  // Returns {adds,updates,removes,keepers,unmapped,unmatched}.
  function reconcile(snapshot,{current=[],findPlayer,isKeeper=()=>false,ownerSlot,teamNames,meSlot}={}){
    const {map,unmapped}=buildTeamSlotMap(snapshot.teams,{ownerSlot,teamNames,meSlot});
    const have=new Map(current.map(a=>[a.playerId,a]));
    const adds=[],updates=[],unmatched=[],seen=new Set();
    const keepers=[],keeperSeen=new Set();
    const addKeeper=(raw,cost)=>{
      if(!raw||!raw.name){if(raw&&raw.unresolved)unmatched.push('player '+raw.playerKey);return;}
      const p=findPlayer(raw.name,raw.pos);
      if(!p){unmatched.push(raw.name);return;}
      if(isKeeper(p)||keeperSeen.has(p.id))return;
      const slot=map[raw.teamKey];
      if(slot==null)return;
      keeperSeen.add(p.id);
      keepers.push({playerId:p.id,name:p.name||raw.name,team:slot,round:cost!=null?cost:null,synced:true});
    };
    for(const r of snapshot.results||[]){
      if(r.keeper){addKeeper(r,r.cost);continue;}             // keep separately from live sales log
      if(r.cost==null)continue;                              // nominated/in progress, no price yet
      const p=findPlayer(r.name,r.pos);
      if(!p){unmatched.push(r.name);continue;}
      if(isKeeper(p))continue;
      const slot=map[r.teamKey];
      if(slot==null)continue;                                // reported via `unmapped`
      seen.add(p.id);
      const ex=have.get(p.id);
      if(!ex)adds.push({playerId:p.id,owner:slot,price:r.cost,synced:true});
      else if(ex.synced&&(ex.owner!==slot||ex.price!==r.cost))updates.push({playerId:p.id,owner:slot,price:r.cost});
    }
    for(const k of snapshot.keepers||[])addKeeper(k,k.cost!=null?k.cost:k.round);
    // A pick we synced earlier that the platform no longer reports was undone by the commissioner.
    const removes=current.filter(a=>a.synced&&!seen.has(a.playerId)).map(a=>a.playerId);
    return {adds,updates,removes,keepers,unmapped,unmatched};
  }

  // Snake/linear drafts. The platform's `pick` is the overall pick number and its
  // team is authoritative (traded picks included), so the slot comes from the team map,
  // falling back to the slot the draft order assigns that overall.
  // Keepers WITH a pick number reserve that pick slot in `picks` (keeper:true, synced:true).
  // Keepers WITHOUT a pick number (e.g. Sleeper rosters.keepers before round cost is set)
  // are returned in `unslottedKeepers` so rosters show them and the pool hides them.
  // current: existing picks [{overall,round,slot,playerId,keeper,synced?}]
  // slotForOverall(ov) -> {round,slot}
  function reconcileSnake(snapshot,{current=[],findPlayer,isKeeper=()=>false,slotForOverall,ownerSlot,teamNames,meSlot}={}){
    const {map,unmapped}=buildTeamSlotMap(snapshot.teams,{ownerSlot,teamNames,meSlot});
    const byOverall=new Map(current.map(p=>[p.overall,p]));
    const byPlayer=new Map(current.map(p=>[p.playerId,p]));
    const adds=[],updates=[],unmatched=[],conflicts=[],seen=new Set(),placedPlayers=new Set();
    const unslottedKeepers=[],unslottedSeen=new Set();
    for(const r of snapshot.results||[]){
      if(!r.pick||!r.playerKey){
        if(r.keeper)unslottedKeepers.push(r);                // handled in pass below
        continue;
      }
      const pl=findPlayer(r.name,r.pos);
      if(!pl){unmatched.push(r.name||('player '+r.playerKey));continue;}
      const {round,slot:orderSlot}=slotForOverall(r.pick);
      const slot=map[r.teamKey]!=null?map[r.teamKey]:orderSlot;
      const atPick=byOverall.get(r.pick),prior=byPlayer.get(pl.id);
      const isK=!!r.keeper;
      // Never touch a pick the user entered by hand; if it agrees, accept silently, else flag conflict.
      if(prior&&!prior.synced&&prior.overall!==r.pick){conflicts.push(r.name);continue;}
      if(atPick&&!atPick.synced){
        if(atPick.playerId!==pl.id)conflicts.push(r.name);
        else placedPlayers.add(pl.id);
        continue;
      }
      seen.add(r.pick);
      placedPlayers.add(pl.id);
      const row={overall:r.pick,round:r.round||round,slot,orderSlot,playerId:pl.id,keeper:isK,synced:true};
      if(isK)row.costRound=r.round||round;
      if(!atPick)adds.push(row);
      else if(atPick.playerId!==pl.id||atPick.slot!==slot||!!atPick.keeper!==isK)updates.push(row);
    }
    // Unslotted keepers: from snapshot.keepers plus any keeper result lacking a pick number.
    const extraKeepers=[...(snapshot.keepers||[]),...unslottedKeepers.splice(0)];
    for(const k of extraKeepers){
      if(!k||!k.name){if(k&&k.unresolved)unmatched.push('player '+k.playerKey);continue;}
      const pl=findPlayer(k.name,k.pos);
      if(!pl){unmatched.push(k.name);continue;}
      if(placedPlayers.has(pl.id)||unslottedSeen.has(pl.id)||isKeeper(pl))continue;
      const prior=byPlayer.get(pl.id);
      if(prior&&!prior.synced)continue;                      // manual board already placed this player
      const slot=map[k.teamKey];
      if(slot==null)continue;
      unslottedSeen.add(pl.id);
      unslottedKeepers.push({playerId:pl.id,name:pl.name||k.name,team:slot,round:k.round!=null?k.round:null,synced:true});
    }
    const removes=current.filter(p=>p.synced&&!seen.has(p.overall)).map(p=>p.overall);
    return {adds,updates,removes,unslottedKeepers,unmapped,unmatched,conflicts};
  }

  // Who owns each pick *number*, including picks not made yet. Two source shapes:
  //   snapshot.tradedPicks [{round,originalSlot,ownerKey}]  (Sleeper/Fantrax: only the traded ones)
  //   snapshot.pickOwners  [{pick,teamKey}]                 (Yahoo: the whole order, if it lists unmade picks)
  // existing: pickOwnerOverride {overall:slot}; syncOwned: Set of overalls this sync created.
  // made: Set of overalls already drafted (their owner comes from the pick itself, see reconcileSnake).
  // Round direction with optional reversal (e.g. reversalRound=3 for 3RR:
  // r1 forward, r2 reverse, r3 reverse, r4 forward, ...).
  function isForwardRound(r,reversalRound){
    const odd=r%2===1;
    return (reversalRound>=2&&r>=reversalRound)?!odd:odd;
  }
  function overallFor(r,s,teams,draftType,reversalRound){
    if(draftType==='linear')return (r-1)*teams+s;
    return (r-1)*teams+(isForwardRound(r,reversalRound)?s:(teams-s+1));
  }
  function slotForOverallFor(ov,teams,draftType,reversalRound){
    const r=Math.ceil(ov/teams),idx=ov-(r-1)*teams;
    if(draftType==='linear')return {round:r,slot:idx};
    return {round:r,slot:isForwardRound(r,reversalRound)?idx:(teams-idx+1)};
  }

  // Returns {set:[{overall,slot}], clear:[overall], conflicts:[overall], pendingManual:[overall], unmapped:[], suspicious:bool, known:bool, detectedReversalRound:number|null}.
  function ownershipPlan(snapshot,{ownerSlot,teamNames,meSlot,overall,slotForOverall,teams:teamCount,draftType,reversalRound=0,existing={},syncOwned=new Set(),made=new Set()}={}){
    const {map,unmapped}=buildTeamSlotMap(snapshot.teams,{ownerSlot,teamNames,meSlot});
    const desired=new Map();   // overall -> slot the source says holds it
    let fullOrder=false;
    const explicitRev=(snapshot.reversalRound>=2)?snapshot.reversalRound:(reversalRound>=2?reversalRound:0);
    const canModelRev=teamCount>0&&draftType!=='linear';
    const ovWith=rev=>(r,s)=>canModelRev?overallFor(r,s,teamCount,draftType||'snake',rev):overall(r,s);
    const slotWith=rev=>ov=>canModelRev?slotForOverallFor(ov,teamCount,draftType||'snake',rev):slotForOverall(ov);
    if(Array.isArray(snapshot.pickOwners)&&snapshot.pickOwners.length){
      fullOrder=true;
      for(const o of snapshot.pickOwners){if(map[o.teamKey]!=null)desired.set(o.pick,map[o.teamKey]);}
    }
    // For full orders (e.g. Yahoo) with no explicit reversalRound, compare standard snake vs 3RR
    // across open picks (rounds 3+ dominate, so 3RR won't trip the mismatch guard).
    let chosenRev=explicitRev,detectedReversalRound=null;
    const openEntries=[...desired].filter(([ov])=>!made.has(ov));
    if(fullOrder&&canModelRev&&!explicitRev&&openEntries.length){
      const diffCount=rev=>openEntries.filter(([ov,s])=>slotWith(rev)(ov).slot!==s).length;
      const hasR3=openEntries.some(([ov])=>Math.ceil(ov/teamCount)>=3);
      if(hasR3&&diffCount(3)<diffCount(0)){chosenRev=3;detectedReversalRound=3;}
      else detectedReversalRound=0;
    }
    const ovFn=ovWith(chosenRev), slotFn=slotWith(chosenRev);
    for(const t of snapshot.tradedPicks||[]){
      if(t.originalSlot==null||map[t.ownerKey]==null)continue;
      desired.set(ovFn(t.round,t.originalSlot),map[t.ownerKey]);
    }
    const known=desired.size>0||(snapshot.tradedPicks||[]).length>0;
    const openAll=[...desired].filter(([ov])=>!made.has(ov));
    const differing=openAll.filter(([ov,s])=>slotFn(ov).slot!==s);
    const open=openAll.length;
    // A full order that disagrees with ours on many picks almost certainly means the two draft orders
    // differ (slots mis-mapped), not that a third of the picks were traded. Don't rewrite ownership on that.
    const suspicious=fullOrder&&open>=6&&differing.length/open>0.35;
    const set=[],clear=[],conflicts=[],pendingManual=[];
    if(!suspicious){
      for(const [ov,slot] of desired){
        if(made.has(ov))continue;
        const base=slotFn(ov).slot;
        const cur=existing[ov];
        if(slot===base){
          if(syncOwned.has(ov))clear.push(ov);
          // Hand-entered trade waiting for the commissioner to apply it on the platform.
          else if(cur!=null&&cur!==base)pendingManual.push(ov);
          continue;
        }
        if(cur!=null&&!syncOwned.has(ov)){if(cur!==slot)conflicts.push(ov);continue;}   // hand-entered trade wins, but say so
        if(cur!==slot)set.push({overall:ov,slot});
      }
      // A trade this sync recorded that the source no longer reports was undone.
      for(const ov of syncOwned){if(!made.has(ov)&&!desired.has(ov)&&!clear.includes(ov))clear.push(ov);}
      // Manual trade overrides not reported at all on a platform that publishes trades are still pending.
      if(!fullOrder&&Array.isArray(snapshot.tradedPicks)){
        for(const ovStr of Object.keys(existing)){
          const ov=+ovStr;
          if(made.has(ov)||syncOwned.has(ov)||desired.has(ov))continue;
          if(existing[ov]!=null&&existing[ov]!==slotFn(ov).slot)pendingManual.push(ov);
        }
      }
    }
    return {set,clear,conflicts,pendingManual,unmapped,suspicious,known,detectedReversalRound};
  }

  root.LiveDraftSync={buildTeamSlotMap,reconcile,reconcileSnake,ownershipPlan,isForwardRound,overallFor,slotForOverallFor};
})(typeof globalThis==='object'?globalThis:this);
