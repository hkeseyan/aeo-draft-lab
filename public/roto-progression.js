// Pure, deterministic roto progression & weekly-note module (Story 6).
// Runs entirely on plain code with no AI model and no ambient browser state:
// consumes the exact outputs already produced by RotoForecast, CategoryGaps,
// and CategoryFit. Sport-agnostic (works for NBA and NHL roto leagues).
(function(root){
  'use strict';
  const EPS=1e-9;
  const num=v=>typeof v==='number'&&Number.isFinite(v)?v:null;
  const round=(v,d=2)=>v==null?null:Math.round(v*Math.pow(10,d))/Math.pow(10,d);
  const mean=a=>a.length?a.reduce((s,v)=>s+v,0)/a.length:null;
  function percentile(sorted,q){
    if(!sorted.length)return null;
    if(sorted.length===1)return sorted[0];
    const pos=(sorted.length-1)*q,lo=Math.floor(pos),hi=Math.ceil(pos);
    return sorted[lo]+(sorted[hi]-sorted[lo])*(pos-lo);
  }
  function daysBetween(fromDate,toDate){
    if(!/^\d{4}-\d{2}-\d{2}$/.test(String(fromDate||''))||!/^\d{4}-\d{2}-\d{2}$/.test(String(toDate||'')))return null;
    const ms=Date.parse(toDate+'T00:00:00Z')-Date.parse(fromDate+'T00:00:00Z');
    return Math.max(0,Math.round(ms/86400000));
  }

  // Normalize standings rows on the selected team ("Normalized on Me"):
  // returns league average, best/worst, signed delta vs average (positive is
  // always better regardless of lowerBetter), and gap/cushion metadata.
  function normalizeToTeam(standings,categories,teamId,gapsResult){
    const list=Array.isArray(standings)?standings:[];
    const mine=list.find(t=>teamId?t.id===teamId:t.mine);
    if(!mine)return null;
    const gapByKey=new Map((gapsResult?.gaps||[]).map(g=>[g.key,g]));
    const totalPtsList=list.map(t=>num(t.points)).filter(v=>v!=null);
    const leagueAvgPoints=mean(totalPtsList);
    const myPoints=num(mine.points);
    const rows=(categories||[]).map(c=>{
      const vals=list.map(t=>num(t.values?.[c.key])).filter(v=>v!=null);
      const avg=mean(vals);
      const myValue=num(mine.values?.[c.key]);
      const dir=c.lowerBetter?-1:1;
      const bestValue=vals.length?(c.lowerBetter?Math.min(...vals):Math.max(...vals)):null;
      const worstValue=vals.length?(c.lowerBetter?Math.max(...vals):Math.min(...vals)):null;
      const rawDeltaVsAvg=myValue!=null&&avg!=null?round(myValue-avg,4):null;
      const deltaVsAvg=rawDeltaVsAvg!=null?round(dir*rawDeltaVsAvg,4):null;
      const gap=gapByKey.get(c.key)||null;
      return {
        key:c.key,
        label:c.label||c.key,
        lowerBetter:!!c.lowerBetter,
        isRatio:!!c.ratio,
        myValue,
        myRank:mine.categoryRanks?.[c.key]??null,
        myPoints:mine.categoryPoints?.[c.key]??null,
        leagueAvg:avg!=null?round(avg,4):null,
        bestValue,
        worstValue,
        rawDeltaVsAvg,
        deltaVsAvg,
        aheadTeam:gap?.aheadTeam||null,
        gapToAhead:gap?.gapToAhead??null,
        pointsIfPassAhead:gap?.pointsIfPassAhead??null,
        behindTeam:gap?.behindTeam||null,
        cushionToBehind:gap?.cushionToBehind??null,
        pointsAtRiskFromBehind:gap?.pointsAtRiskFromBehind??null,
      };
    });
    return {
      teamId:mine.id,
      teamName:mine.name,
      rank:mine.rank??null,
      totalTeams:list.length,
      points:myPoints,
      leagueAvgPoints:leagueAvgPoints!=null?round(leagueAvgPoints,2):null,
      pointsDeltaVsAvg:myPoints!=null&&leagueAvgPoints!=null?round(myPoints-leagueAvgPoints,2):null,
      categories:rows,
    };
  }

  // Slot-level and roster-level cap pacing, filler games left, and a
  // deterministic streaming-intensity phase (patient -> ramp -> push).
  function pacingSummary(team,opts={}){
    const usage=Array.isArray(team?.usage)?team.usage:[];
    const players=Array.isArray(team?.players)?team.players:[];
    const slots=usage.map(s=>{
      const cap=Math.max(0,num(s.capacity)||0);
      const used=Math.max(0,num(s.used)||0);
      const unfilled=Math.max(0,cap-used);
      return {
        key:s.key,
        count:num(s.count)||0,
        capacity:cap,
        used:round(used,1),
        unfilled:round(unfilled,1),
        pctUsed:cap>EPS?round(Math.min(1,used/cap),3):0,
      };
    });
    const totalCapacity=slots.reduce((s,x)=>s+x.capacity,0);
    const used=round(slots.reduce((s,x)=>s+x.used,0),1);
    const unfilled=round(slots.reduce((s,x)=>s+x.unfilled,0),1);
    const plannedTotal=round(players.reduce((s,p)=>s+Math.max(0,num(p.games)||0),0),1);
    const overUnder=round(plannedTotal-totalCapacity,1);
    const weekly=!!opts.weekly;
    const asOfDate=opts.asOfDate||null;
    const seasonEndDate=opts.seasonEndDate||null;
    const daysRemaining=daysBetween(asOfDate,seasonEndDate);
    const month=asOfDate&&/^\d{4}-(\d{2})-\d{2}$/.test(asOfDate)?Number(asOfDate.slice(5,7)):null;
    let phase='balanced',phaseNote='Near cap — hold steady and swap only for clear category-fit upgrades.';
    if(weekly){
      phase='weekly';
      phaseNote='Weekly lineup mode — maximize healthy multi-game weeks within each locked slot.';
    } else if(unfilled<=0.5&&overUnder>0.05){
      phase='over-cap';
      phaseNote='Over cap — trim lower-fit planned starts before adding filler games.';
    } else if(daysRemaining!=null&&daysRemaining<=35&&unfilled>5){
      phase='push';
      phaseNote='Final stretch — stream actively to convert open slot cap into category points.';
    } else if(month!=null&&month>=1&&month<=3&&unfilled>5){
      phase='ramp';
      phaseNote='Mid-season ramp — selectively fill open slot cap targeting contested categories.';
    } else if(unfilled>5){
      phase='patient';
      phaseNote='Early/patient — lock in sure starts and keep filler flexibility for contested categories.';
    }
    const tightSlots=slots.filter(s=>s.pctUsed>=0.95).map(s=>s.key);
    const openSlots=slots.filter(s=>s.unfilled>2).map(s=>({key:s.key,unfilled:s.unfilled}));
    return {
      weekly,
      totalCapacity,
      used,
      unfilled,
      plannedTotal,
      overUnder,
      daysRemaining,
      phase,
      phaseNote,
      slots,
      tightSlots,
      openSlots,
    };
  }

  // Group rostered players into sure starts (green), selective (amber),
  // avoid overstarting (red), and injured players (preserving optional
  // return-date/missed-game estimates without inventing them).
  function playerBuckets(team,fitScores,injuriesById){
    const fitById=new Map((Array.isArray(fitScores)?fitScores:[]).map(f=>[f.playerId,f]));
    const rows=(team?.players||[]).map(p=>{
      const fit=fitById.get(p.id)||null;
      const inj=injuriesById&&(injuriesById instanceof Map?injuriesById.get(p.id):injuriesById[p.id])||null;
      return {
        id:p.id,
        name:p.name,
        team:p.team||'',
        status:p.status||'',
        eligibleSlots:Array.isArray(p.eligibleSlots)?p.eligibleSlots:[],
        gamesRemaining:p.scheduleCap!=null?p.scheduleCap:(p.cap??null),
        plannedGames:round(num(p.games)||0,1),
        countedGames:round(num(p.countedGames)||0,1),
        replacementGames:round(num(p.replacementGames)||0,1),
        tier:fit?.tier||'amber',
        compositeZ:fit?.compositeZ??null,
        categoryFitZ:fit?.categoryFitZ??null,
        priority:num(p.priority)||0,
        returnDate:inj?.returnDate||null,
        gamesLikelyMissed:inj?.gamesLikelyMissed??null,
      };
    });
    const byUse=(a,b)=>(b.countedGames-a.countedGames)||(b.priority-a.priority)||String(a.name).localeCompare(String(b.name));
    return {
      sureStarts:rows.filter(r=>r.tier==='green').sort(byUse),
      selective:rows.filter(r=>r.tier==='amber').sort(byUse),
      avoidOverstarting:rows.filter(r=>r.tier==='red').sort(byUse),
      injured:rows.filter(r=>!!r.status).sort((a,b)=>(b.gamesLikelyMissed??-1)-(a.gamesLikelyMissed??-1)||String(a.name).localeCompare(String(b.name))),
    };
  }

  // Compute a deterministic per-game target stat profile for filler/streaming
  // starts from the team's own roster baselines and contested categories.
  // No hardcoded constants: contested counting stats target the roster's 75th
  // percentile (25th for lowerBetter); ratios target meeting/beating the
  // roster's pooled rate so filler starts do not dilute percentages.
  function fillerTargetLine(team,categories,contested,fillerGames=0){
    const players=(team?.players||[]).filter(p=>p&&p.perGameStats);
    const weightMap=new Map((contested||[]).map(c=>[c.key,c.weight??1]));
    const rows=(categories||[]).map(c=>{
      const groupKey=c.group||'player';
      const groupPlayers=players.filter(p=>(p.group||'player')===groupKey);
      const isContested=weightMap.has(c.key);
      const contestedWeight=weightMap.get(c.key)||0;
      if(c.ratio){
        const mult=c.ratio.multiplier||1;
        const totNum=groupPlayers.reduce((s,p)=>s+(num(p.perGameStats[c.ratio.numerator])||0),0);
        const totDen=groupPlayers.reduce((s,p)=>s+(num(p.perGameStats[c.ratio.denominator])||0),0);
        const rosterRate=totDen>EPS?round((totNum/totDen)*mult,4):null;
        return {
          key:c.key,
          label:c.label||c.key,
          isContested,
          contestedWeight,
          isRatio:true,
          lowerBetter:!!c.lowerBetter,
          rosterAvg:rosterRate,
          target:rosterRate,
          direction:c.lowerBetter?'at most':'at least',
          note:isContested?'Contested ratio — avoid diluting team rate':'Hold team rate',
        };
      }
      const vals=groupPlayers.map(p=>num(p.perGameStats[c.stat])).filter(v=>v!=null).sort((a,b)=>a-b);
      const rosterAvg=mean(vals);
      const target=isContested?percentile(vals,c.lowerBetter?0.25:0.75):rosterAvg;
      return {
        key:c.key,
        label:c.label||c.key,
        isContested,
        contestedWeight,
        isRatio:false,
        lowerBetter:!!c.lowerBetter,
        rosterAvg:rosterAvg!=null?round(rosterAvg,2):null,
        target:target!=null?round(target,2):null,
        direction:c.lowerBetter?'at most':'at least',
        note:isContested?'Contested — target upper-quartile roster rate':'Hold roster average',
      };
    });
    return {
      fillerGames:round(Math.max(0,num(fillerGames)||0),1),
      categories:rows,
    };
  }

  function formatCatTarget(row){
    if(row.target==null)return null;
    if(row.isRatio){
      const pct=(row.target<=1&&!row.lowerBetter)?(row.target*100).toFixed(1)+'%':row.target.toFixed(2);
      return `${row.key} ${row.direction==='at most'?'≤':'≥'}${pct}`;
    }
    return `${row.target.toFixed(1)} ${row.key}`;
  }

  // Plain-text weekly note suitable for copy/paste or Story 5's scheduled report.
  function formatWeeklyNote(note){
    if(!note||!note.team)return '';
    const lines=[];
    const t=note.team,p=note.pacing;
    const ptsStr=t.points!=null?t.points.toFixed(1):'—';
    const avgStr=t.pointsDeltaVsAvg!=null?` (${t.pointsDeltaVsAvg>=0?'+':''}${t.pointsDeltaVsAvg.toFixed(1)} vs avg)`:'';
    lines.push(`${t.name} — Rank ${t.rank??'—'}/${t.totalTeams}, ${ptsStr} pts${avgStr}`);
    if(p.weekly){
      lines.push(`Lineup mode: weekly · Planned ${p.plannedTotal.toFixed(1)} games.`);
    } else {
      const capDelta=p.overUnder>0.05?`${p.overUnder.toFixed(1)} over cap`:`${p.unfilled.toFixed(1)} filler games open`;
      lines.push(`Games budget: ${p.used.toFixed(1)} / ${p.totalCapacity} used (${capDelta})${p.daysRemaining!=null?` · ${p.daysRemaining}d left`:''}.`);
    }
    lines.push(`Pace: ${p.phaseNote}`);
    if(note.opportunities.length){
      const g=note.opportunities[0];
      lines.push(`Closest gain: ${g.key} (+${g.pointsIfPassAhead??'—'} pts if you close ${g.gapToAhead} to ${g.aheadTeam?.name||'ahead'}).`);
    }
    if(note.risks.length){
      const r=note.risks[0];
      lines.push(`Closest risk: ${r.key} (-${r.pointsAtRiskFromBehind??'—'} pts; cushion ${r.cushionToBehind} over ${r.behindTeam?.name||'behind'}).`);
    }
    const targetParts=note.fillerTarget.categories.filter(c=>c.isContested).map(formatCatTarget).filter(Boolean);
    if(targetParts.length)lines.push(`Filler target profile: ${targetParts.join(', ')}.`);
    if(note.buckets.sureStarts.length){
      const sample=note.buckets.sureStarts.slice(0,5).map(x=>`${x.name} (${x.gamesRemaining??'—'} left)`).join(', ');
      lines.push(`Sure starts (${note.buckets.sureStarts.length}): ${sample}${note.buckets.sureStarts.length>5?', …':''}.`);
    }
    if(note.buckets.injured.length){
      const inj=note.buckets.injured.map(x=>`${x.name} [${x.status}${x.gamesLikelyMissed!=null?`, ≈${x.gamesLikelyMissed} missed`:''}]`).join(', ');
      lines.push(`Injuries on roster: ${inj}.`);
    }
    return lines.join('\n');
  }

  function buildWeeklyNote(params){
    const {model,teamId,fitScores=[],gapsResult=null,contested=[],injuriesById=null,asOfDate=null,seasonEndDate=null}=params||{};
    if(!model||!Array.isArray(model.teams))return null;
    const standings=Array.isArray(model.standings)?model.standings:model.teams;
    const team=standings.find(t=>teamId?t.id===teamId:t.mine)||standings[0];
    if(!team)return null;
    const categories=Array.isArray(model.categories)?model.categories:[];
    const resolvedGaps=gapsResult||(typeof root.CategoryGaps!=='undefined'?root.CategoryGaps.categoryGaps(standings,categories,team.id):null);
    const opportunities=resolvedGaps&&typeof root.CategoryGaps!=='undefined'
      ?root.CategoryGaps.closestOpportunities(resolvedGaps,3)
      :(resolvedGaps?.gaps||[]).filter(g=>g.gapToAhead!=null).sort((a,b)=>a.gapToAhead-b.gapToAhead).slice(0,3);
    const risks=resolvedGaps&&typeof root.CategoryGaps!=='undefined'
      ?root.CategoryGaps.mostAtRisk(resolvedGaps,3)
      :(resolvedGaps?.gaps||[]).filter(g=>g.cushionToBehind!=null).sort((a,b)=>a.cushionToBehind-b.cushionToBehind).slice(0,3);
    const resolvedContested=Array.isArray(contested)&&contested.length
      ?contested
      :(()=>{
        const w=new Map();
        opportunities.concat(risks).forEach(g=>w.set(g.key,(w.get(g.key)||0)+1));
        return [...w.entries()].map(([key,weight])=>({key,weight}));
      })();
    const normalized=normalizeToTeam(standings,categories,team.id,resolvedGaps);
    const pacing=pacingSummary(team,{weekly:model.weekly,asOfDate,seasonEndDate:seasonEndDate||model.seasonEndDate});
    const buckets=playerBuckets(team,fitScores,injuriesById);
    const fillerTarget=fillerTargetLine(team,categories,resolvedContested,pacing.unfilled);
    const note={
      asOfDate:asOfDate||null,
      seasonEndDate:seasonEndDate||model.seasonEndDate||null,
      team:{
        id:team.id,
        name:team.name,
        rank:normalized?.rank??null,
        points:normalized?.points??null,
        totalTeams:standings.length,
        leagueAvgPoints:normalized?.leagueAvgPoints??null,
        pointsDeltaVsAvg:normalized?.pointsDeltaVsAvg??null,
      },
      normalized,
      pacing,
      opportunities,
      risks,
      contested:resolvedContested,
      buckets,
      fillerTarget,
    };
    note.summaryText=formatWeeklyNote(note);
    return note;
  }

  root.RotoProgression={normalizeToTeam,pacingSummary,playerBuckets,fillerTargetLine,formatWeeklyNote,buildWeeklyNote};
})(typeof globalThis==='object'?globalThis:this);
