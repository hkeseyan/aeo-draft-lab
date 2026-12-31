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
  // ---------- WHAT KEEPING HIM IS WORTH NEXT SEASON ----------
  // Judged from rest-of-season (ROS) ranks: preseason ADP is stale by now.
  const nameKey=name=>String(name||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
    .replace(/[.'’]/g,'').replace(/[^a-z0-9]+/g,' ').replace(/\b(jr|sr|ii|iii|iv)\b/g,'').replace(/ +/g,' ').trim();
  function csvCells(line){
    const cells=[];let cell='',quoted=false;
    for(let i=0;i<line.length;i++){
      const c=line[i];
      if(c==='"'){if(quoted&&line[i+1]==='"'){cell+='"';i++;}else quoted=!quoted;}
      else if((c===','||c==='\t')&&!quoted){cells.push(cell.trim());cell='';}
      else cell+=c;
    }
    cells.push(cell.trim());return cells;
  }
  // A pasted ranking: a CSV with a player column (and maybe a rank column), or
  // one name per line. Returns names, best first, each once.
  function parseRanks(text){
    const lines=String(text||'').split(/\r?\n/).filter(l=>l.trim());
    if(!lines.length)return [];
    const head=csvCells(lines[0]).map(c=>c.toLowerCase().replace(/[^a-z0-9]+/g,' ').trim());
    const nameCol=head.findIndex(c=>c==='player'||c==='player name'||c==='name');
    const rankCol=head.findIndex(c=>c==='rk'||c==='rank'||c==='ros rank'||c==='overall');
    const rows=(nameCol<0?lines:lines.slice(1)).map((line,i)=>{
      let name,rank=i+1;
      if(nameCol>=0){const cells=csvCells(line);name=cells[nameCol];if(rankCol>=0&&Number(cells[rankCol])>0)rank=Number(cells[rankCol]);}
      else{const m=/^\s*(\d+)\s*[.,)\t]\s*(.*)$/.exec(line);if(m){rank=Number(m[1]);name=csvCells(m[2])[0];}else name=csvCells(line)[0];}
      return {name:String(name||'').replace(/\s*\(.*$/,'').trim(),rank};
    }).filter(r=>nameKey(r.name)&&!/^\d+$/.test(r.name));
    const seen=new Set();
    return rows.sort((a,b)=>a.rank-b.rank).filter(r=>{const k=nameKey(r.name);if(seen.has(k))return false;seen.add(k);return true;}).map(r=>r.name);
  }
  // Returns player({name,cost}) -> value of keeping him, or null if unranked.
  // Snake: rounds saved (cost round minus the round he'd go). Auction: dollars
  // saved (curve[n] = price of the n-th ranked player). `kept` are the players
  // off the board. Draft slots aren't known yet, so a keeper is taken to use up
  // the middle of his round.
  function nextSeasonValue({names,kept=[],teams,rounds,auction,curve=[],minBid=1,calls}){
    const order=names.map(nameKey), place=new Map(order.map((k,i)=>[k,i]));
    return player=>{
      // In a snake league, my own call of the round he goes in beats the board.
      const call=!auction&&calls&&calls[priceName(player.name)];
      if(call)return player.cost-Math.round((call[0]+call[1])/2);
      const key=nameKey(player.name), at=place.get(key);
      if(at==null)return null;
      if(auction)return (curve[at]!=null?curve[at]:minBid)-player.cost;
      const others=kept.filter(k=>nameKey(k.name)!==key), used=new Set();
      others.forEach(k=>{let pick=(k.cost-1)*teams+Math.ceil(teams/2);while(used.has(pick))pick++;used.add(pick);});
      const gone=new Set(others.map(k=>nameKey(k.name)));
      let ahead=0;for(let i=0;i<at;i++)if(!gone.has(order[i]))ahead++;
      let pick=0,open=-1;while(open<ahead){pick++;if(!used.has(pick))open++;}
      return player.cost-Math.min(rounds+1,Math.ceil(pick/teams));
    };
  }
  // Keeper value of the best players a team could keep, up to the limit.
  function best(values,max){
    return values.filter(v=>v>0).sort((a,b)=>b-a).slice(0,max||values.length).reduce((a,b)=>a+b,0);
  }
  // Who each team would likely keep, so they're off the board. Two passes: the
  // second values players against the first's board.
  function projectKept(teamLists,max,options){
    let kept=[];
    for(let pass=0;pass<2;pass++){
      const value=nextSeasonValue({...options,kept});
      kept=teamLists.flatMap(list=>list.map(p=>({...p,value:value(p)})).filter(p=>p.value>0)
        .sort((a,b)=>b.value-a.value).slice(0,max||list.length).map(p=>({name:p.name,cost:p.cost})));
    }
    return kept;
  }
  // First-pass FAAB rule, not yet fitted to any data: 1% of the season budget
  // per round of keeper value gained (auction: per $2), capped at 10%.
  const BID_RULE={perPoint:0.01,dollarsPerPoint:2,cap:0.10};
  function bidChange(gain,auction,budget){
    const cap=Math.round(budget*BID_RULE.cap);
    const change=Math.round(budget*BID_RULE.perPoint*(auction?gain/BID_RULE.dollarsPerPoint:gain));
    return Math.max(-cap,Math.min(cap,change));
  }
  // ---------- EARLY NEXT-SEASON PRICES ----------
  // The price ranges built for some auction leagues
  // (public/next-season-prices.js): that league's table, or null once expired.
  const priceTable=(data,leagueId,today)=>data&&today<=data.expires?data.leagues[leagueId]||null:null;
  const priceName=name=>String(name||'').toLowerCase().replace(/\b(jr|sr|ii|iii|iv|v)\b\.?/g,'').replace(/[^a-z]/g,'');
  // `mine` (my own price calls, by priceName) replaces the estimate.
  const priceRange=(table,name,pos,mine)=>mine&&mine[priceName(name)]||table&&table[priceName(name)+'|'+pos]||null;
  // "Jane Doe 12-20" or "Jane Doe $35", one per line.
  function parsePrices(text){
    const prices={},bad=[];
    String(text||'').split(/\r?\n/).map(l=>l.trim()).filter(Boolean).forEach(line=>{
      const m=/^(.+?)[\s:,]+\$?(\d+)(?:\s*(?:-|–|to)\s*\$?(\d+))?$/i.exec(line);
      if(!m||!priceName(m[1])){bad.push(line);return;}
      const ends=[Number(m[2]),Number(m[3]!=null?m[3]:m[2])].sort((a,b)=>a-b);
      prices[priceName(m[1])]=ends;
    });
    return {prices,bad};
  }
  // ---------- MORE THAN NEXT SEASON ----------
  // Starting weights (the user's direction, not fitted): this season matters
  // most, then next season; the season after matters little, and only if he
  // would be kept for the next one.
  const LATER_WEIGHT=0.3;
  const keeperTotal=(next,later)=>next>0?next+Math.round(LATER_WEIGHT*Math.max(0,later||0)):next;
  const TRADE_WEIGHTS={contending:{now:1,keep:0.5},out:{now:0.25,keep:0.5}};
  // How much of the season that started in `year` is still to play. NFL: 17
  // weeks from the Thursday after Labor Day. NBA: about Oct 20 to April 12.
  function seasonLeft(year,now,sport){
    const first=new Date(Date.UTC(year,8,1)).getUTCDay();
    const nba=sport==='nba';
    const opener=nba?Date.UTC(year,9,20):Date.UTC(year,8,1+(8-first)%7+3);
    const length=nba?Date.UTC(year+1,3,12)-opener:17*7*864e5;
    return Math.max(0,Math.min(1,(opener+length-now)/length));
  }
  // Next season's order for a football snake league (the user, 2026-12-31): each
  // position keeps its places on the ADP board, and its players fill them in the
  // order of the early next-season estimate. Those it doesn't cover follow, in
  // ADP order. players: [{name,pos,adp}]; returns the adp to order each by.
  function nextSeasonAdp(players,table){
    const out=players.map(p=>p.adp);
    const worth=p=>{const r=priceRange(table,p.name,p.pos);return r?(r[0]+r[1])/2:-1;};
    ['QB','RB','WR','TE'].forEach(pos=>{
      const byAdp=players.map((p,i)=>({name:p.name,pos:p.pos,adp:p.adp,i})).filter(p=>p.pos===pos).sort((a,b)=>a.adp-b.adp);
      const places=byAdp.map(p=>p.adp);
      byAdp.slice().sort((a,b)=>worth(b)-worth(a)).forEach((p,k)=>{out[p.i]=places[k];});   // ties keep ADP order
    });
    return out;
  }
  // Which auction league's estimate orders a snake league.
  const estimateLeague=superflex=>superflex?'aeok-auction':'fantastic-auction';
  // No one ever keeps a kicker or a defence in AEO (the user, 2026-12-31), the
  // one league with a limit on keeper seasons.
  const neverKept=(rules,pos)=>!!(rules&&rules.maxKeeperSeasons)&&['K','DEF','DST'].includes(String(pos||'').split(/[ ,/]+/)[0].toUpperCase());
  root.KeeperRules={neverKept,estimateLeague,nextSeasonAdp,LATER_WEIGHT,keeperTotal,TRADE_WEIGHTS,seasonLeft,priceTable,priceName,priceRange,parsePrices,LEAGUE_DEFAULTS,rulesFor,cost,yearsKept,outcome,nameKey,parseRanks,nextSeasonValue,best,projectKept,BID_RULE,bidChange};
})(typeof globalThis==='object'?globalThis:this);
