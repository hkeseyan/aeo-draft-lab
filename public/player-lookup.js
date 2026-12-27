// Pure, sport-agnostic player-stat lookup & comparison engine.
// Designed to surface Season Average (per-game) alongside Season Total across
// NFL, NBA and NHL -- addressing gaps like Yahoo Football mobile hiding Season
// (average) -- with zero ambient browser state and honest denominators.
(function(root){
  'use strict';
  const num=v=>typeof v==='number'&&Number.isFinite(v)?v:null;
  const round=(v,d=2)=>v==null?null:Math.round(v*Math.pow(10,d))/Math.pow(10,d);
  const norm=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();

  const SPORT_STATS={
    nba:[
      {key:'MIN',stat:'min',label:'Minutes'},
      {key:'PTS',stat:'pts',label:'Points'},
      {key:'REB',stat:'reb',label:'Rebounds'},
      {key:'AST',stat:'ast',label:'Assists'},
      {key:'STL',stat:'stl',label:'Steals'},
      {key:'BLK',stat:'blk',label:'Blocks'},
      {key:'TO',stat:'to',label:'Turnovers',lowerBetter:true},
      {key:'3PM',stat:'tpm',label:'3-Pointers Made'},
      {key:'FG%',ratio:['fgm','fga'],label:'Field Goal %'},
      {key:'FT%',ratio:['ftm','fta'],label:'Free Throw %'},
    ],
    nhl:[
      {key:'G',stat:'g',label:'Goals',group:'skater'},
      {key:'A',stat:'a',label:'Assists',group:'skater'},
      {key:'+/-',stat:'pm',label:'Plus/Minus',group:'skater'},
      {key:'PPP',stat:'ppp',label:'Power-Play Points',group:'skater'},
      {key:'SOG',stat:'sog',label:'Shots on Goal',group:'skater'},
      {key:'BLK',stat:'blk',label:'Blocks',group:'skater'},
      {key:'HIT',stat:'hit',label:'Hits',group:'skater'},
      {key:'W',stat:'w',label:'Wins',group:'goalie'},
      {key:'SV',stat:'sv',label:'Saves',group:'goalie'},
      {key:'GA',stat:'ga',label:'Goals Against',group:'goalie',lowerBetter:true},
      {key:'SHO',stat:'sho',label:'Shutouts',group:'goalie'},
      {key:'SV%',ratio:['sv','_shotsAgainst'],label:'Save %',group:'goalie'},
    ],
    nfl:[],
  };

  function isGoalie(p){
    return String(p?.pos||'').toUpperCase()==='G'||(Array.isArray(p?.posEligible)&&p.posEligible.every(x=>String(x).toUpperCase()==='G'));
  }

  function normalizePlayer(p,sportId,ctx={}){
    if(!p)return null;
    const sp=String(sportId||'nfl').toLowerCase();
    const gp=num(p.gp)!=null&&num(p.gp)>0?num(p.gp):null;
    // Never silently invent a GP projection: NBA/NHL pools carry real projected GP.
    // NFL's embedded pool carries 17-game season totals with no gp column, so label
    // its per-game pace explicitly as an approximate 17-game pace.
    const denom=gp||(sp==='nfl'?17:null);
    const avgBasis=gp?'projected_gp':(sp==='nfl'?'pace_17':null);
    const avgBasisLabel=gp?'per projected GP':(sp==='nfl'?'≈ /17g pace':'—');
    const projTotal=num(p.proj);
    const projAvg=projTotal!=null&&denom?round(projTotal/denom,2):null;
    const rawSt={...(p.st||{})};
    if(sp==='nba'&&num(p.minutes)!=null&&rawSt.min==null)rawSt.min=num(p.minutes);
    if(sp==='nhl'&&isGoalie(p)){
      const sv=num(rawSt.sv)||0,ga=num(rawSt.ga)||0;
      rawSt._shotsAgainst=sv+ga;
    }
    const defs=SPORT_STATS[sp]||[];
    const goalie=sp==='nhl'&&isGoalie(p);
    const stats={};
    defs.forEach(d=>{
      if(d.group==='goalie'&&!goalie)return;
      if(d.group==='skater'&&goalie)return;
      if(d.ratio){
        const nVal=num(rawSt[d.ratio[0]]),dVal=num(rawSt[d.ratio[1]]);
        const ratioVal=nVal!=null&&dVal!=null&&dVal>0?round(nVal/dVal,4):null;
        stats[d.key]={key:d.key,label:d.label,isRatio:true,lowerBetter:!!d.lowerBetter,total:ratioVal,perGame:ratioVal};
      } else {
        const tot=num(rawSt[d.stat]);
        stats[d.key]={key:d.key,label:d.label,isRatio:false,lowerBetter:!!d.lowerBetter,total:tot!=null?round(tot,2):null,perGame:tot!=null&&denom?round(tot/denom,2):null};
      }
    });
    const ownedMap=ctx.ownedByPlayerId||null;
    const injuryMap=ctx.injuriesByNormName||null;
    const ownerInfo=ownedMap?(ownedMap instanceof Map?ownedMap.get(p.id):ownedMap[p.id]):null;
    const injInfo=injuryMap?(injuryMap instanceof Map?injuryMap.get(norm(p.name)):injuryMap[norm(p.name)]):null;
    let availability='available',ownerName='';
    if(ownerInfo){availability='rostered';ownerName=ownerInfo.ownerName||ownerInfo.teamName||'';}
    else if(p.drafted){availability='drafted';}
    const status=injInfo?.status||p.review?.status||p.status||'';
    const elig={
      yahoo:p.eligibility?.yahoo||[],
      fantrax:p.eligibility?.fantrax||[],
      sleeper:p.eligibility?.sleeper||[],
      fallback:p.eligibility?.fallback||p.posEligible||(p.pos?[p.pos]:[]),
    };
    return {
      id:p.id,
      name:p.name,
      normName:norm(p.name),
      sport:sp,
      team:p.team||'',
      pos:p.pos||'',
      posEligible:Array.isArray(p.posEligible)&&p.posEligible.length?p.posEligible:(p.pos?[p.pos]:[]),
      eligibility:elig,
      age:num(p.age),
      rookie:!!p.rookie,
      tier:num(p.tier),
      adp:num(p.adp),
      ecr:num(p.ecr),
      myRank:num(p.myRank),
      fantraxAdp:num(p.fantraxAdp),
      sleeperAdp:num(p.sleeperAdp),
      gp,
      avgBasis,
      avgBasisLabel,
      projTotal:projTotal!=null?round(projTotal,1):null,
      projAvg,
      stats,
      statDefs:defs.filter(d=>!d.group||(goalie?d.group==='goalie':d.group==='skater')),
      availability,
      ownerName,
      status,
      returnDate:injInfo?.returnDate||null,
      injuryComment:injInfo?.comment||'',
      projSource:p.projSource||'',
    };
  }

  function statColumnsFor(sportId,posFilter='ALL'){
    const sp=String(sportId||'nfl').toLowerCase();
    const defs=SPORT_STATS[sp]||[];
    if(sp==='nhl'){
      if(String(posFilter).toUpperCase()==='G')return defs.filter(d=>d.group==='goalie');
      if(posFilter&&String(posFilter).toUpperCase()!=='ALL')return defs.filter(d=>d.group==='skater');
      return defs.filter(d=>d.group==='skater');
    }
    return defs;
  }

  function sortValue(rec,sortBy,viewMode){
    if(sortBy==='name')return rec.normName;
    if(sortBy==='adp')return rec.adp??Infinity;
    if(sortBy==='ecr')return rec.ecr??Infinity;
    if(sortBy==='rank')return rec.myRank??rec.ecr??rec.adp??Infinity;
    if(sortBy==='projAvg')return rec.projAvg??-Infinity;
    if(sortBy==='projTotal')return rec.projTotal??-Infinity;
    if(sortBy==='gp')return rec.gp??-Infinity;
    if(String(sortBy||'').startsWith('stat:')){
      const key=sortBy.slice(5);
      const cell=rec.stats[key];
      if(!cell)return null;
      return viewMode==='total'?cell.total:cell.perGame;
    }
    return rec.myRank??rec.ecr??rec.adp??Infinity;
  }

  function filterAndSort(records,opts={}){
    const query=norm(opts.query);
    const pos=String(opts.pos||'ALL').toUpperCase();
    const availability=String(opts.availability||'all').toLowerCase();
    const viewMode=opts.viewMode==='total'?'total':'avg';
    const sortBy=opts.sortBy||'rank';
    const defaultAsc=sortBy==='name'||sortBy==='adp'||sortBy==='ecr'||sortBy==='rank'||
      (sortBy.startsWith('stat:')&&records.some(r=>r.stats[sortBy.slice(5)]?.lowerBetter));
    const sortDir=opts.sortDir==='asc'||opts.sortDir==='desc'?opts.sortDir:(defaultAsc?'asc':'desc');
    const limit=Math.max(1,Number(opts.limit)||100);
    const filtered=(Array.isArray(records)?records:[]).filter(r=>{
      if(pos!=='ALL'){
        const allPos=new Set([r.pos,...r.posEligible,...r.eligibility.yahoo,...r.eligibility.fantrax,...r.eligibility.sleeper].map(x=>String(x).toUpperCase()));
        if(!allPos.has(pos))return false;
      }
      if(availability==='available'&&r.availability!=='available')return false;
      if(availability==='rostered'&&r.availability==='available')return false;
      if(query){
        const hay=[r.normName,norm(r.team),norm(r.pos),...r.posEligible.map(norm)].join(' ');
        if(!hay.includes(query))return false;
      }
      return true;
    });
    const dir=sortDir==='asc'?1:-1;
    filtered.sort((a,b)=>{
      const av=sortValue(a,sortBy,viewMode),bv=sortValue(b,sortBy,viewMode);
      if(sortBy==='name')return dir*String(av).localeCompare(String(bv));
      if(av==null&&bv==null)return a.normName.localeCompare(b.normName);
      if(av==null)return 1;
      if(bv==null)return -1;
      if(av===bv)return a.normName.localeCompare(b.normName);
      return dir*(av-bv);
    });
    return {totalMatched:filtered.length,rows:filtered.slice(0,limit)};
  }

  function comparePlayers(records,ids,viewMode='avg'){
    const wanted=[...new Set((ids||[]).map(x=>String(x)))].slice(0,4);
    const byId=new Map((records||[]).map(r=>[String(r.id),r]));
    const selected=wanted.map(id=>byId.get(id)).filter(Boolean);
    if(!selected.length)return {players:[],rows:[]};
    const metricRows=[
      {key:'PROJ_AVG',label:'Proj / game',lowerBetter:false,isRatio:false,values:selected.map(p=>p.projAvg)},
      {key:'PROJ_TOT',label:'Proj total',lowerBetter:false,isRatio:false,values:selected.map(p=>p.projTotal)},
      {key:'GP',label:'Projected GP',lowerBetter:false,isRatio:false,values:selected.map(p=>p.gp)},
      {key:'ADP',label:'ADP',lowerBetter:true,isRatio:false,values:selected.map(p=>p.adp)},
      {key:'ECR',label:'ECR',lowerBetter:true,isRatio:false,values:selected.map(p=>p.ecr)},
    ];
    const statKeys=[];
    selected.forEach(p=>p.statDefs.forEach(d=>{if(!statKeys.some(x=>x.key===d.key))statKeys.push(d);}));
    statKeys.forEach(d=>{
      metricRows.push({
        key:d.key,
        label:d.label||d.key,
        lowerBetter:!!d.lowerBetter,
        isRatio:!!d.ratio,
        values:selected.map(p=>{
          const cell=p.stats[d.key];
          if(!cell)return null;
          return viewMode==='total'?cell.total:cell.perGame;
        }),
      });
    });
    metricRows.forEach(row=>{
      const valid=row.values.filter(v=>typeof v==='number'&&Number.isFinite(v));
      if(valid.length<2){row.bestIndices=[];return;}
      const target=row.lowerBetter?Math.min(...valid):Math.max(...valid);
      row.bestIndices=row.values.map((v,i)=>v===target?i:-1).filter(i=>i>=0);
      // Do not highlight everyone when tied.
      if(row.bestIndices.length===valid.length)row.bestIndices=[];
    });
    return {players:selected,rows:metricRows};
  }

  root.PlayerLookup={SPORT_STATS,normalizePlayer,statColumnsFor,filterAndSort,comparePlayers};
})(typeof globalThis==='object'?globalThis:this);
