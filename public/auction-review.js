// Auction price-vs-value review: pure, sport-agnostic arithmetic over a list
// of auction purchases and a caller-supplied personal-value map. Does not
// compute player values itself -- that is the category/roto valuation
// engine's job (see public/roto-forecast.js for the standings half of this).
// Matches the by-team surplus, bargains and overpays shape from the Game of
// Zones 2026 auction review (docs/GAME_OF_ZONES_2026.md, FEEDBACK.md 2026-11-01).
(function(root){
  'use strict';
  const round2=n=>Math.round(n*100)/100;

  function valueOf(valuesByPlayer,name){
    const v=valuesByPlayer instanceof Map?valuesByPlayer.get(name):valuesByPlayer[name];
    return typeof v==='number'&&Number.isFinite(v)?v:null;
  }

  // purchases: [{team, player, cost}]. Keepers are a caller choice -- pass
  // only new-money purchases to match "price vs value, by team" as reviewed,
  // or include keepers too to review the whole roster's spend.
  function reviewAuction(purchases,valuesByPlayer,opts={}){
    const topN=opts.topN||5;
    const rows=purchases.map(p=>{
      const value=valueOf(valuesByPlayer,p.player);
      return {team:p.team,player:p.player,cost:p.cost,value,surplus:value==null?null:round2(value-p.cost)};
    });
    const byTeam=new Map();
    for(const r of rows){
      if(!byTeam.has(r.team))byTeam.set(r.team,{team:r.team,players:0,spent:0,value:0,surplus:0,unvalued:0});
      const t=byTeam.get(r.team);
      t.players+=1;t.spent+=r.cost;
      if(r.value==null)t.unvalued+=1;else{t.value+=r.value;t.surplus+=r.surplus;}
    }
    const teams=[...byTeam.values()]
      .map(t=>({...t,spent:round2(t.spent),value:round2(t.value),surplus:round2(t.surplus)}))
      .sort((a,b)=>b.surplus-a.surplus||b.spent-a.spent);
    const valued=rows.filter(r=>r.value!=null);
    const bySurplusDesc=valued.slice().sort((a,b)=>b.surplus-a.surplus||a.player.localeCompare(b.player));
    const bySurplusAsc=valued.slice().sort((a,b)=>a.surplus-b.surplus||a.player.localeCompare(b.player));
    return {
      teams,
      bargains:bySurplusDesc.slice(0,topN),
      overpays:bySurplusAsc.slice(0,topN),
      rows,
      totals:{
        players:rows.length,
        spent:round2(rows.reduce((s,r)=>s+r.cost,0)),
        value:round2(valued.reduce((s,r)=>s+r.value,0)),
        unvalued:rows.length-valued.length
      }
    };
  }

  root.AuctionReview={reviewAuction};
})(typeof globalThis==='object'?globalThis:this);
