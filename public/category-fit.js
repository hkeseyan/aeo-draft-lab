// Per-player start-priority tier (green/amber/red): which rostered players
// are worth maxing out, which to start carefully, and which to avoid --
// weighted toward whichever categories the team's own standings race can
// still move (CategoryGaps' closest-opportunity and most-at-risk
// categories), not a single fixed overall-value ranking. A category outside
// that contested set contributes nothing on purpose: gaining or losing it
// further can't move a standings point either way, so a player's edge there
// shouldn't move his color (e.g. a better all-around player who's strong
// only in locked categories should rank behind a weaker one who's strong in
// the categories actually still in play). This deliberately replaces the
// season-aggregate honored-games row color Lineup Budget used before
// (FEEDBACK.md 2026-12-25): this answers "is this player worth starting,"
// not "did roster crowding actually let his plan happen" -- that signal
// still lives in the Remaining/Planned starts/Counted GP columns themselves.
(function(root){
  'use strict';
  const EPS=1e-9;
  const round2=n=>Math.round(n*100)/100;
  function mean(a){return a.length?a.reduce((s,v)=>s+v,0)/a.length:0;}
  function std(a,m){if(a.length<2)return 0;const v=a.reduce((s,x)=>s+(x-m)*(x-m),0)/(a.length-1);return Math.sqrt(v);}
  // Standardized within whatever population is passed in (a team's own
  // roster, scoped to one position group) -- this is a relative "who on
  // THIS roster is strong here," never an absolute league-wide scale.
  function zScores(values){
    const finite=values.filter(Number.isFinite);
    const m=mean(finite),sd=std(finite,m);
    return values.map(v=>Number.isFinite(v)&&sd>EPS?(v-m)/sd:0);
  }

  // One category's per-player signed rate: positive always means "helps
  // this team's own standing in this category," regardless of lowerBetter.
  // A ratio category (FG%, FT%, SV%) uses volume-weighted deviation from
  // the roster's own current rate, not the raw percentage alone -- a
  // bench player who goes 1-for-1 shouldn't outscore a .500 shooter
  // carrying real volume, and a high-volume player below the team's own
  // rate actively hurts it, not just "contributes less."
  function categoryRate(players,c){
    const dir=c.lowerBetter?-1:1;
    if(c.ratio){
      const totalNum=players.reduce((s,p)=>s+(Number(p.perGameStats?.[c.ratio.numerator])||0),0);
      const totalDen=players.reduce((s,p)=>s+(Number(p.perGameStats?.[c.ratio.denominator])||0),0);
      const teamRate=totalDen>EPS?totalNum/totalDen:0;
      return players.map(p=>{
        const den=Number(p.perGameStats?.[c.ratio.denominator])||0;
        if(den<=EPS)return 0; // no volume in this category -- neither helps nor hurts it
        const num=Number(p.perGameStats?.[c.ratio.numerator])||0;
        return dir*(num/den-teamRate)*den;
      });
    }
    return players.map(p=>dir*(Number(p.perGameStats?.[c.stat])||0));
  }

  // team: {players:[{id,group,priority,perGameStats:{...}}]} -- perGameStats
  // must be a true per-game rate, independent of how many games a player is
  // currently planned for (Lineup Budget's planned-starts count is exactly
  // the decision this is meant to inform, so it can't also be an input).
  // categories: the same list RotoForecast.categoryLine() uses. contested:
  // [{key,weight}] -- normally CategoryGaps.closestOpportunities() concat
  // mostAtRisk() for whichever team is being viewed, pre-summed by the
  // caller so a category appearing in both lists (a tight sandwich, not
  // just an opportunity or just a risk) carries proportionally more weight.
  function fitScores(team,categories,contested){
    const players=(team.players||[]).filter(p=>p&&p.id!=null);
    const weight=new Map((contested||[]).map(c=>[c.key,c.weight??1]));
    const byGroup=new Map();
    players.forEach(p=>{const g=p.group||'player';if(!byGroup.has(g))byGroup.set(g,[]);byGroup.get(g).push(p);});
    const catZ=new Map(players.map(p=>[p.id,0]));
    categories.forEach(c=>{
      const w=weight.get(c.key);if(!w)return; // not contested -- can't move a standings point either way
      const group=byGroup.get(c.group||'player');
      if(!group||group.length<2)return; // no meaningful "relative to teammates" comparison with 0-1 players
      const z=zScores(categoryRate(group,c));
      group.forEach((p,i)=>catZ.set(p.id,catZ.get(p.id)+w*z[i]));
    });
    const overallZ=new Map();
    byGroup.forEach(group=>{
      const z=zScores(group.map(p=>Number(p.priority)||0));
      group.forEach((p,i)=>overallZ.set(p.id,z[i]));
    });
    return players.map(p=>{
      const categoryFitZ=round2(catZ.get(p.id)||0),overallValueZ=round2(overallZ.get(p.id)||0);
      const compositeZ=round2(categoryFitZ+overallValueZ);
      const tier=compositeZ>=0.4?'green':compositeZ<=-0.4?'red':'amber';
      return {playerId:p.id,categoryFitZ,overallValueZ,compositeZ,tier};
    });
  }

  root.CategoryFit={fitScores};
})(typeof globalThis==='object'?globalThis:this);
