// Trade partner finder: pure arithmetic over an already-computed roto
// standings array (the exact shape RotoForecast.standings() returns),
// surfacing which other teams have complementary category needs -- "Sunny
// is loaded with bigs but last in threes" from the Game of Zones 2026
// post-draft review (docs/GAME_OF_ZONES_2026.md, FEEDBACK.md 2026-11-01).
// Does not evaluate a specific proposed trade (a separate, later tool) --
// only which teams are worth approaching and why.
(function(root){
  'use strict';
  const round2=n=>n==null?null:Math.round(n*100)/100;

  // How far above (positive) or below (negative) average a team's category
  // rank is, for an n-team league. categoryPoints runs 1 (worst) to n
  // (best), so the average is (n+1)/2 -- the same reference point the Roto
  // standings table already uses to color-scale its category cells.
  function edge(team,key,n){
    const pts=team.categoryPoints[key];
    if(!Number.isFinite(pts)||n<=1)return null;
    return pts-(n+1)/2;
  }

  // standings/categories: RotoForecast.standings() output and the same
  // category list passed to it. teamId: whose partners to find (defaults to
  // mine:true). topN: how many candidate partners to return.
  function tradePartners(standings,categories,teamId,opts={}){
    const topN=opts.topN||5;
    const mine=standings.find(t=>teamId?t.id===teamId:t.mine);
    if(!mine)return null;
    const n=standings.length;
    const candidates=standings.filter(t=>t.id!==mine.id).map(t=>{
      const iGive=[],iNeed=[];
      for(const c of categories){
        const myEdge=edge(mine,c.key,n),theirEdge=edge(t,c.key,n);
        if(myEdge==null||theirEdge==null)continue;
        // They're weak where I'm strong -- I have surplus they'd want.
        const giveMag=Math.max(0,myEdge)*Math.max(0,-theirEdge);
        if(giveMag>0)iGive.push({key:c.key,label:c.label,myEdge:round2(myEdge),theirEdge:round2(theirEdge),magnitude:round2(giveMag)});
        // They're strong where I'm weak -- they have what I need.
        const needMag=Math.max(0,-myEdge)*Math.max(0,theirEdge);
        if(needMag>0)iNeed.push({key:c.key,label:c.label,myEdge:round2(myEdge),theirEdge:round2(theirEdge),magnitude:round2(needMag)});
      }
      iGive.sort((a,b)=>b.magnitude-a.magnitude);
      iNeed.sort((a,b)=>b.magnitude-a.magnitude);
      const score=round2(iGive.reduce((s,g)=>s+g.magnitude,0)+iNeed.reduce((s,g)=>s+g.magnitude,0));
      return {teamId:t.id,teamName:t.name,score,iGive,iNeed};
    });
    candidates.sort((a,b)=>b.score-a.score||a.teamName.localeCompare(b.teamName));
    return {teamId:mine.id,teamName:mine.name,partners:candidates.slice(0,topN)};
  }

  root.TradePartners={tradePartners};
})(typeof globalThis==='object'?globalThis:this);
