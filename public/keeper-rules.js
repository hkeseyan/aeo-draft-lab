// The keeper rules, in one place for the browser and the Worker: what keeping a
// player costs next season and whether he can still be kept. Pure functions,
// no I/O. The rules per league are tabled in docs/KEEPERS.md.
(function(root){
  'use strict';
  // Filled in under whatever the saved profile says, so a copy saved before a
  // limit was added still gets it.
  const LEAGUE_DEFAULTS={
    'aeo-keepers':{undraftedKeeperRound:10,maxKeeperSeasons:3},
    'aeok-auction':{annualIncrease:1,undraftedFirstKeeperCost:2,undraftedQbFirstKeeperCost:6},
    'fantastic-auction':{annualIncrease:1,undraftedFirstKeeperCost:2}
  };
  function rulesFor(id,saved,auction){
    const base=auction?{annualIncrease:1,undraftedFirstKeeperCost:2}:{undraftedKeeperRound:10};
    return {...base,...(LEAGUE_DEFAULTS[id]||{}),...(saved||{})};
  }
  // From how the player was drafted this season (pick: {round, cost}, or null).
  // Auction: that price plus the increase. Snake: one round earlier, so a
  // first-rounder can't be kept. 'NONE' = can't be kept.
  function cost(pick,pos,auction,rules){
    if(auction){
      if(pick)return pick.cost!=null?pick.cost+(rules.annualIncrease!=null?rules.annualIncrease:1):'NONE';
      const undrafted=rules.undraftedFirstKeeperCost!=null?rules.undraftedFirstKeeperCost:2;
      return pos==='QB'&&rules.undraftedQbFirstKeeperCost!=null?rules.undraftedQbFirstKeeperCost:undrafted;
    }
    if(!pick)return rules.undraftedKeeperRound!=null?rules.undraftedKeeperRound:10;
    return pick.round>1?pick.round-1:'NONE';
  }
  // seasons: [{keepers:[id]}], newest first. Id -> seasons running he was kept,
  // counted no higher than max.
  function yearsKept(seasons,max){
    const years=new Map();
    ((seasons[0]||{}).keepers||[]).forEach(id=>{
      let n=1;while(n<max&&n<seasons.length&&seasons[n].keepers.includes(id))n++;
      years.set(id,n);
    });
    return years;
  }
  // kept: seasons running so far, or null when the history is unknown.
  function outcome(pick,pos,auction,rules,kept){
    const max=rules.maxKeeperSeasons;
    if(max&&kept!=null&&kept>=max)return {cost:'NONE',why:max+' keeper seasons used'};
    const price=cost(pick,pos,auction,rules);
    return {cost:price,why:price!=='NONE'?'':pick&&pick.round===1&&!auction?'1st-round pick':'no price in the draft results'};
  }
  root.KeeperRules={LEAGUE_DEFAULTS,rulesFor,cost,yearsKept,outcome};
})(typeof globalThis==='object'?globalThis:this);
