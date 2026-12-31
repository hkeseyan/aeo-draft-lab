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
  const round4=n=>n==null?null:Math.round(n*10000)/10000;
  const isRatioCat=c=>Boolean(c?.ratio)||/%|GAA|WHIP|ERA|AVG|OBP|SLG/i.test(String(c?.key||''));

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
          aheadTeam:null,gapToAhead:null,normalizedGapToAhead:null,pointsIfPassAhead:null,behindTeam:null,cushionToBehind:null,normalizedCushionToBehind:null,pointsAtRiskFromBehind:null};
      const sorted=entries.slice().sort((a,b)=>dir*(a.value-b.value));
      const myIdx=sorted.findIndex(e=>e.id===mine.id);
      let ahead=null,behind=null;
      for(let i=myIdx-1;i>=0;i--){if(Math.abs(sorted[i].value-myValue)>EPS){ahead=sorted[i];break;}}
      for(let i=myIdx+1;i<sorted.length;i++){if(Math.abs(sorted[i].value-myValue)>EPS){behind=sorted[i];break;}}
      const aheadTeam=ahead&&standings.find(t=>t.id===ahead.id);
      const behindTeam=behind&&standings.find(t=>t.id===behind.id);
      const vals=entries.map(e=>e.value);
      const m=vals.reduce((s,v)=>s+v,0)/vals.length;
      const sd=vals.length>1?Math.sqrt(vals.reduce((s,x)=>s+(x-m)*(x-m),0)/(vals.length-1)):0;
      const fmt=isRatioCat(c)?round4:round2;
      const rawGap=ahead?Math.abs(ahead.value-myValue):null;
      const rawCushion=behind?Math.abs(myValue-behind.value):null;
      return {
        key:c.key,label:c.label,lowerBetter:!!c.lowerBetter,
        myValue,myRank:mine.categoryRanks[c.key]??null,myPoints:mine.categoryPoints[c.key]??null,
        aheadTeam:ahead?{id:ahead.id,name:ahead.name,value:ahead.value}:null,
        gapToAhead:rawGap!=null?fmt(rawGap):null,
        normalizedGapToAhead:rawGap!=null&&sd>EPS?round4(rawGap/sd):null,
        pointsIfPassAhead:ahead&&aheadTeam?round2(aheadTeam.categoryPoints[c.key]-mine.categoryPoints[c.key]):null,
        behindTeam:behind?{id:behind.id,name:behind.name,value:behind.value}:null,
        cushionToBehind:rawCushion!=null?fmt(rawCushion):null,
        normalizedCushionToBehind:rawCushion!=null&&sd>EPS?round4(rawCushion/sd):null,
        pointsAtRiskFromBehind:behind&&behindTeam?round2(mine.categoryPoints[c.key]-behindTeam.categoryPoints[c.key]):null,
      };
    });
    return {teamId:mine.id,teamName:mine.name,gaps};
  }

  // The n categories with the smallest scale-normalized gap to the team ahead
  // (in league standard deviations) so ratio stats like FG%/FT% (0.01) do not
  // artificially drown out razor-thin counting races like 7 steals or 18 boards.
  function closestOpportunities(gapsResult,n=3){
    if(!gapsResult)return [];
    return gapsResult.gaps
      .filter(g=>g.gapToAhead!=null)
      .sort((a,b)=>(a.normalizedGapToAhead??a.gapToAhead)-(b.normalizedGapToAhead??b.gapToAhead)||a.gapToAhead-b.gapToAhead)
      .slice(0,n);
  }

  // The n categories with the smallest scale-normalized cushion before the team
  // behind catches up -- the most at-risk standings points across units.
  function mostAtRisk(gapsResult,n=3){
    if(!gapsResult)return [];
    return gapsResult.gaps
      .filter(g=>g.cushionToBehind!=null)
      .sort((a,b)=>(a.normalizedCushionToBehind??a.cushionToBehind)-(b.normalizedCushionToBehind??b.cushionToBehind)||a.cushionToBehind-b.cushionToBehind)
      .slice(0,n);
  }

  root.CategoryGaps={categoryGaps,closestOpportunities,mostAtRisk};
})(typeof globalThis==='object'?globalThis:this);
