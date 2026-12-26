// Browser UI controller for Tools -> Player lookup (all sports: NFL, NBA, NHL).
// Thin wrapper over the pure PlayerLookup module (public/player-lookup.js).
let LOOKUP_STATE={query:'',pos:'ALL',availability:'all',viewMode:'avg',sortBy:'rank',sortDir:'asc',compareIds:[]};

function lookupOwnedMap(){
  const owned=new Map();
  if(typeof ROTO_FORECAST!=='undefined'&&ROTO_FORECAST.source==='yahoo'&&ROTO_FORECAST.yahoo?.teams){
    ROTO_FORECAST.yahoo.teams.forEach(t=>(t.players||[]).forEach(row=>{
      const p=typeof findPlayer==='function'?findPlayer(row.name,row.pos):null;
      if(p)owned.set(p.id,{ownerName:t.name||'',status:row.injury_status||''});
    }));
    return owned;
  }
  return null;
}

function lookupInjuriesMap(){
  if(typeof ESPN_INJURIES!=='undefined'&&typeof SPORT!=='undefined'){
    const s=ESPN_INJURIES[SPORT.id];
    if(s instanceof Map)return s;
  }
  return null;
}

function lookupFmtStat(val,isRatio,lowerBetter){
  if(val==null||!Number.isFinite(val))return '—';
  if(isRatio)return (!lowerBetter&&val<=1)?(val*100).toFixed(1)+'%':val.toFixed(2);
  return val.toFixed(1);
}

function lookupPositionOptions(){
  if(typeof SPORT==='undefined')return [];
  if(SPORT.id==='nba')return ['PG','SG','SF','PF','C'];
  if(SPORT.id==='nhl')return ['C','LW','RW','D','G'];
  return ['QB','RB','WR','TE','K','DST'];
}

function lookupBuildRecords(){
  if(typeof PlayerLookup==='undefined'||typeof PLAYERS==='undefined')return [];
  const ctx={ownedByPlayerId:lookupOwnedMap(),injuriesByNormName:lookupInjuriesMap()};
  return PLAYERS.map(p=>PlayerLookup.normalizePlayer(p,SPORT.id,ctx)).filter(Boolean);
}

function lookupEligTitle(r){
  const parts=[];
  if(r.eligibility.yahoo.length)parts.push('Yahoo: '+r.eligibility.yahoo.join('/'));
  if(r.eligibility.fantrax.length)parts.push('Fantrax: '+r.eligibility.fantrax.join('/'));
  if(r.eligibility.sleeper.length)parts.push('Sleeper: '+r.eligibility.sleeper.join('/'));
  return parts.join(' · ')||r.posEligible.join('/');
}

function renderPlayerLookup(){
  const card=el('playerLookupCard');if(!card||typeof PlayerLookup==='undefined')return;
  const esc=typeof faabEsc==='function'?faabEsc:s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  const records=lookupBuildRecords();
  // Prune compare selections that do not belong to the active sport pool.
  const validIds=new Set(records.map(r=>String(r.id)));
  LOOKUP_STATE.compareIds=LOOKUP_STATE.compareIds.filter(id=>validIds.has(String(id)));
  const posSel=el('lookupPos');
  const posList=lookupPositionOptions();
  if(posSel){
    const cur=posList.includes(LOOKUP_STATE.pos)?LOOKUP_STATE.pos:'ALL';
    LOOKUP_STATE.pos=cur;
    posSel.innerHTML='<option value="ALL">All positions</option>'+posList.map(p=>`<option value="${p}">${p}</option>`).join('');
    posSel.value=cur;
  }
  const sortSel=el('lookupSort');
  const statCols=PlayerLookup.statColumnsFor(SPORT.id,LOOKUP_STATE.pos);
  if(sortSel){
    const baseOpts=[
      ['rank','Rank (My / ECR / ADP)'],
      ['projAvg','Proj / game'],
      ['projTotal','Proj total'],
      ['adp','ADP'],
      ['ecr','ECR'],
      ['gp','Projected GP'],
      ['name','Name'],
    ];
    const statOpts=statCols.map(c=>['stat:'+c.key,c.key+(c.ratio?'':' ('+(LOOKUP_STATE.viewMode==='total'?'total':'avg')+')')]);
    const allOpts=baseOpts.concat(statOpts);
    if(!allOpts.some(([v])=>v===LOOKUP_STATE.sortBy))LOOKUP_STATE.sortBy='rank';
    sortSel.innerHTML=allOpts.map(([v,lbl])=>`<option value="${esc(v)}">${esc(lbl)}</option>`).join('');
    sortSel.value=LOOKUP_STATE.sortBy;
  }
  const modeSel=el('lookupMode');if(modeSel)modeSel.value=LOOKUP_STATE.viewMode;
  const availSel=el('lookupAvail');if(availSel)availSel.value=LOOKUP_STATE.availability;
  const {totalMatched,rows}=PlayerLookup.filterAndSort(records,{...LOOKUP_STATE,limit:100});
  const statusEl=el('lookupStatus');
  if(statusEl){
    const sportLabel=SPORT.label||SPORT.id.toUpperCase();
    const note=SPORT.id==='nfl'?' NFL season-average column shows ≈ /17g pace where no projected GP is stored.':'';
    statusEl.textContent=`${sportLabel} · showing ${rows.length} of ${totalMatched} matching players (${LOOKUP_STATE.viewMode==='avg'?'Season avg / game':'Season total'}).${note}`;
  }
  const cmpWrap=el('lookupCompareWrap');
  if(cmpWrap){
    const cmp=PlayerLookup.comparePlayers(records,LOOKUP_STATE.compareIds,LOOKUP_STATE.viewMode);
    if(!cmp.players.length){
      cmpWrap.innerHTML='';
    } else {
      cmpWrap.innerHTML='<div class="card" style="margin:0 0 12px;padding:12px"><div class="row small" style="justify-content:space-between;margin-bottom:8px"><b>Side-by-side comparison ('+cmp.players.length+'/4)</b><button type="button" class="btn ghost small" id="lookupClearCompare">Clear</button></div><div class="scroll"><table class="cat-team-table"><thead><tr><th>Metric</th>'+
        cmp.players.map(p=>`<th>${esc(p.name)}<div class="small muted">${esc(p.pos)}${p.team?' · '+esc(p.team):''}</div></th>`).join('')+'</tr></thead><tbody>'+
        cmp.rows.map(row=>`<tr><td><b>${esc(row.label)}</b></td>`+row.values.map((v,i)=>{
          const win=row.bestIndices.includes(i);
          return `<td${win?' style="background:rgba(34,197,94,.16);font-weight:700"':''}>${lookupFmtStat(v,row.isRatio,row.lowerBetter)}</td>`;
        }).join('')+'</tr>').join('')+'</tbody></table></div></div>';
      const clr=el('lookupClearCompare');if(clr)clr.onclick=()=>{LOOKUP_STATE.compareIds=[];renderPlayerLookup();};
    }
  }
  const table=el('lookupTable');
  if(!table)return;
  const sortArrow=k=>LOOKUP_STATE.sortBy===k?(LOOKUP_STATE.sortDir==='asc'?' ▲':' ▼'):'';
  const hdrs=[
    `<th title="Select up to 4 players to compare">Cmp</th>`,
    `<th class="sortcol" data-lookup-sort="name">Player${sortArrow('name')}</th>`,
    `<th>Pos / Team</th>`,
    `<th class="sortcol" data-lookup-sort="adp" title="Market ADP (hover cells for Fantrax / Sleeper)">ADP${sortArrow('adp')}</th>`,
    `<th class="sortcol" data-lookup-sort="projAvg" title="Projected fantasy points per game (labeled ≈ /17g pace for NFL when GP is absent)">Proj/g${sortArrow('projAvg')}</th>`,
    `<th class="sortcol" data-lookup-sort="projTotal" title="Projected season total">Total${sortArrow('projTotal')}</th>`,
    `<th class="sortcol" data-lookup-sort="gp">GP${sortArrow('gp')}</th>`,
    ...statCols.map(c=>`<th class="sortcol" data-lookup-sort="stat:${esc(c.key)}" title="${esc(c.label)}">${esc(c.key)}${sortArrow('stat:'+c.key)}</th>`),
    `<th>Avail</th>`,
  ];
  table.innerHTML='<thead><tr>'+hdrs.join('')+'</tr></thead><tbody>'+rows.map(r=>{
    const checked=LOOKUP_STATE.compareIds.includes(String(r.id))?' checked':'';
    const adpTip=[r.ecr!=null?'ECR '+r.ecr.toFixed(1):'',r.fantraxAdp!=null?'Fantrax '+r.fantraxAdp.toFixed(1):'',r.sleeperAdp!=null?'Sleeper '+r.sleeperAdp.toFixed(1):''].filter(Boolean).join(' · ');
    const availBadge=r.availability==='available'?'<span class="small" style="color:#16a34a">FA</span>':`<span class="small muted">${esc(r.ownerName||r.availability)}</span>`;
    const statusBadge=r.status?` <span class="small val-bad" title="${esc(r.returnDate?'Est. return '+r.returnDate+(r.injuryComment?' — '+r.injuryComment:''):'Current status')}">${esc(r.status)}</span>`:'';
    const projAvgCell=r.projAvg!=null?`<b>${r.projAvg.toFixed(1)}</b>${r.avgBasis==='pace_17'?' <span class="small muted" title="Approximated as season total / 17 games">/17</span>':''}`:'—';
    return `<tr>`+
      `<td><input type="checkbox" data-lookup-cmp="${esc(r.id)}" aria-label="Compare ${esc(r.name)}"${checked}></td>`+
      `<td><b>${esc(r.name)}</b>${r.rookie?' <span class="small muted">R</span>':''}${statusBadge}</td>`+
      `<td title="${esc(lookupEligTitle(r))}">${esc(r.posEligible.join('/'))}${r.team?' · '+esc(r.team):''}</td>`+
      `<td title="${esc(adpTip)}">${r.adp!=null?r.adp.toFixed(1):'—'}</td>`+
      `<td>${projAvgCell}</td>`+
      `<td>${r.projTotal!=null?r.projTotal.toFixed(1):'—'}</td>`+
      `<td>${r.gp!=null?r.gp.toFixed(0):'—'}</td>`+
      statCols.map(c=>{
        const cell=r.stats[c.key];
        const v=cell?(LOOKUP_STATE.viewMode==='total'?cell.total:cell.perGame):null;
        return `<td>${lookupFmtStat(v,!!c.ratio,!!c.lowerBetter)}</td>`;
      }).join('')+
      `<td>${availBadge}</td>`+
    `</tr>`;
  }).join('')+'</tbody>';
  table.querySelectorAll('[data-lookup-sort]').forEach(th=>th.onclick=()=>{
    const k=th.dataset.lookupSort;
    if(LOOKUP_STATE.sortBy===k)LOOKUP_STATE.sortDir=LOOKUP_STATE.sortDir==='asc'?'desc':'asc';
    else{
      LOOKUP_STATE.sortBy=k;
      const ascDefault=k==='name'||k==='adp'||k==='ecr'||k==='rank'||(k.startsWith('stat:')&&records.some(r=>r.stats[k.slice(5)]?.lowerBetter));
      LOOKUP_STATE.sortDir=ascDefault?'asc':'desc';
    }
    renderPlayerLookup();
  });
  table.querySelectorAll('[data-lookup-cmp]').forEach(cb=>cb.onchange=()=>{
    const id=cb.dataset.lookupCmp;
    if(cb.checked){
      if(!LOOKUP_STATE.compareIds.includes(id)){
        if(LOOKUP_STATE.compareIds.length>=4)LOOKUP_STATE.compareIds.shift();
        LOOKUP_STATE.compareIds.push(id);
      }
    } else {
      LOOKUP_STATE.compareIds=LOOKUP_STATE.compareIds.filter(x=>x!==id);
    }
    renderPlayerLookup();
  });
}

function wirePlayerLookup(){
  const q=el('lookupQuery');if(q)q.oninput=()=>{LOOKUP_STATE.query=q.value;renderPlayerLookup();};
  const pos=el('lookupPos');if(pos)pos.onchange=()=>{LOOKUP_STATE.pos=pos.value;renderPlayerLookup();};
  const avail=el('lookupAvail');if(avail)avail.onchange=()=>{LOOKUP_STATE.availability=avail.value;renderPlayerLookup();};
  const mode=el('lookupMode');if(mode)mode.onchange=()=>{LOOKUP_STATE.viewMode=mode.value;renderPlayerLookup();};
  const sort=el('lookupSort');if(sort)sort.onchange=()=>{
    LOOKUP_STATE.sortBy=sort.value;
    LOOKUP_STATE.sortDir=(sort.value==='name'||sort.value==='adp'||sort.value==='ecr'||sort.value==='rank')?'asc':'desc';
    renderPlayerLookup();
  };
  const openBtn=el('openPlayerLookup');if(openBtn)openBtn.onclick=()=>showAppPage('lookup');
}
