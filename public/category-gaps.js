// Per-category gap-to-the-team-ahead and cushion-before-the-team-behind:
// pure arithmetic over an already-computed roto standings array (the exact
// shape RotoForecast.standings() returns). Does not compute standings
// itself -- that is public/roto-forecast.js's job. Matches "47 blocks from
// gaining a point" from the Game of Zones 2026 post-draft review
// (docs/GAME_OF_ZONES_2026.md, FEEDBACK.md 2026-11-01).
(function(root){
  'use strict';
  const EPS=1e-9;
  const round2=n=>n==null?null:Math.round(n*100)/100;

  // standings: RotoForecast.standings() output. categories: the same list
  // passed to it. teamId: whose gaps to compute (defaults to the team
  // flagged mine:true).
  function categoryGaps(standings,categories,teamId){
    const mine=standings.find(t=>teamId?t.id===teamId:t.mine);
    if(!mine)return null;
    const gaps=categories.map(c=>{
      const dir=c.lowerBetter?1:-1; // ascending (lowest first) when lower is better, so index 0 is always best
      const entries=standings.map(t=>({id:t.id,name:t.name,value:t.values[c.key]})).filter(e=>Number.isFinite(e.value));
      const myValue=mine.values[c.key];
      if(entries.length<2||!Number.isFinite(myValue))
        return {key:c.key,label:c.label,lowerBetter:!!c.lowerBetter,myValue:Number.isFinite(myValue)?myValue:null,myRank:null,myPoints:null,
          aheadTeam:null,gapToAhead:null,pointsIfPassAhead:null,behindTeam:null,cushionToBehind:null,pointsAtRiskFromBehind:null};
      const sorted=entries.slice().sort((a,b)=>dir*(a.value-b.value));
      const myIdx=sorted.findIndex(e=>e.id===mine.id);
      let ahead=null,behind=null;
      for(let i=myIdx-1;i>=0;i--){if(Math.abs(sorted[i].value-myValue)>EPS){ahead=sorted[i];break;}}
      for(let i=myIdx+1;i<sorted.length;i++){if(Math.abs(sorted[i].value-myValue)>EPS){behind=sorted[i];break;}}
      const aheadTeam=ahead&&standings.find(t=>t.id===ahead.id);
      const behindTeam=behind&&standings.find(t=>t.id===behind.id);
      return {
        key:c.key,label:c.label,lowerBetter:!!c.lowerBetter,
        myValue,myRank:mine.categoryRanks[c.key]??null,myPoints:mine.categoryPoints[c.key]??null,
        aheadTeam:ahead?{id:ahead.id,name:ahead.name,value:ahead.value}:null,
        gapToAhead:ahead?round2(Math.abs(ahead.value-myValue)):null,
        pointsIfPassAhead:ahead&&aheadTeam?round2(aheadTeam.categoryPoints[c.key]-mine.categoryPoints[c.key]):null,
        behindTeam:behind?{id:behind.id,name:behind.name,value:behind.value}:null,
        cushionToBehind:behind?round2(Math.abs(myValue-behind.value)):null,
        pointsAtRiskFromBehind:behind&&behindTeam?round2(mine.categoryPoints[c.key]-behindTeam.categoryPoints[c.key]):null,
      };
    });
    return {teamId:mine.id,teamName:mine.name,gaps};
  }

  // The n categories with the smallest real gap to the team ahead -- the
  // closest, most actionable opportunities to gain a standings point.
  function closestOpportunities(gapsResult,n=3){
    if(!gapsResult)return [];
    return gapsResult.gaps.filter(g=>g.gapToAhead!=null).sort((a,b)=>a.gapToAhead-b.gapToAhead).slice(0,n);
  }

  // The n categories with the smallest cushion before the team behind catches
  // up -- the most at-risk standings points.
  function mostAtRisk(gapsResult,n=3){
    if(!gapsResult)return [];
    return gapsResult.gaps.filter(g=>g.cushionToBehind!=null).sort((a,b)=>a.cushionToBehind-b.cushionToBehind).slice(0,n);
  }

  root.CategoryGaps={categoryGaps,closestOpportunities,mostAtRisk};
})(typeof globalThis==='object'?globalThis:this);
