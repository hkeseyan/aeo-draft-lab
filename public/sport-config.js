// Pure sport definitions, NBA/NHL category definitions, player-pool parsing,
// name resolution, slot eligibility, and per-game stat scaling.
// Zero ambient browser globals: works identically via <script src="/sport-config.js">
// in the browser and ES module import in worker.js / Node tests.
(function(root){
  'use strict';

  const SPORT_SPECS = {
    nfl: {
      id:'nfl', label:'NFL', icon:'\u{1F3C8}',
      positions:['QB','RB','WR','TE','K','DST'],
      tendencyPositions:['QB','RB','WR','TE'],
      flexDefault:['RB','WR','TE'],
      posAlias:{DEF:'DST'},
      lateRoundPositions:['K','DST'],
      dailyLineups:false,
      myRankModel:'nfl',
      horizonDefault:17,
      auctionPosMult:{QB:0.72,RB:1.08,WR:1.0,TE:0.88,K:0.12,DST:0.16},
      auctionPosMultSuperflex:{QB:1.0},
    },
    nhl: {
      id:'nhl', label:'NHL', icon:'\u{1F3D2}',
      positions:['C','LW','RW','D','G'],
      tendencyPositions:['C','LW','RW','D','G'],
      flexDefault:[],
      posAlias:{L:'LW',R:'RW',LEFTWING:'LW',RIGHTWING:'RW',CENTER:'C',GOALIE:'G'},
      lateRoundPositions:[],
      dailyLineups:true,
      addRadar:true,
      myRankModel:'nhl',
      horizonDefault:84,
      auctionPosMult:{C:1.0,LW:0.95,RW:0.95,D:0.9,G:1.05},
      // Fantrax Classic rosters one combined F slot instead of C/LW/RW.
      slotGroups:{F:['C','LW','RW','F']},
      // Projected season totals a league's point values can be applied to.
      statKeys:['g','a','pm','ppp','sog','blk','hit','w','sv','ga','sho'],
    },
    nba: {
      id:'nba', label:'NBA', icon:'\u{1F3C0}',
      positions:['PG','SG','SF','PF','C'],
      slotOrder:['PG','SG','G','SF','PF','F','C','UTIL'],
      slotGroups:{G:['PG','SG','G'],F:['SF','PF','F'],UTIL:['PG','SG','SF','PF','C','G','F']},
      slotCounting:'capacity',
      tendencyPositions:['PG','SG','SF','PF','C'],
      flexDefault:[],
      posAlias:{UTIL:'UTIL',UT:'UTIL',GUARD:'G',FORWARD:'F',CENTER:'C'},
      lateRoundPositions:[],
      dailyLineups:true,
      addRadar:false,
      myRankModel:'nba',
      horizonDefault:82,
      auctionPosMult:{PG:1.0,SG:0.97,SF:0.97,PF:0.98,C:1.03},
      statKeys:['pts','reb','ast','stl','blk','to','tpm','fgm','fga','ftm','fta','dd','td'],
    },
  };
  const SPORT_ORDER = ['nfl','nhl','nba'];

  // One definition per Yahoo hockey category. `key` reads the projected season
  // total from p.st; the two goalie rate stats are derived.
  const NHL_CAT_DEFS = {
    'G':{key:'g',dec:1,label:'Goals'}, 'A':{key:'a',dec:1,label:'Assists'}, '+/-':{key:'pm',dec:1,signed:true,label:'Plus/minus'},
    'PPP':{key:'ppp',dec:1,label:'Power-play points'}, 'SOG':{key:'sog',dec:1,label:'Shots on goal'},
    'HIT':{key:'hit',dec:1,label:'Hits'}, 'BLK':{key:'blk',dec:1,label:'Blocked shots'},
    'W':{key:'w',dec:1,label:'Wins'}, 'GAA':{rate:true,lowerBetter:true,dec:2,label:'Goals-against average'},
    'SV%':{rate:true,dec:3,label:'Save percentage'}, 'SHO':{key:'sho',dec:1,label:'Shutouts'},
  };

  // Basketball's nine Yahoo categories. FG% and FT% are rates valued by volume
  // (makes above the league rate on the player's attempts), never by the bare %.
  const NBA_CAT_DEFS = {
    'FG%':{rate:true,pct:true,makes:'fgm',attempts:'fga',dec:3,label:'Field-goal percentage'},
    'FT%':{rate:true,pct:true,makes:'ftm',attempts:'fta',dec:3,label:'Free-throw percentage'},
    '3PM':{key:'tpm',dec:0,label:'3-pointers made'}, 'PTS':{key:'pts',dec:0,label:'Points'},
    'REB':{key:'reb',dec:0,label:'Rebounds'}, 'AST':{key:'ast',dec:0,label:'Assists'},
    'STL':{key:'stl',dec:0,label:'Steals'}, 'BLK':{key:'blk',dec:0,label:'Blocks'},
    'TO':{key:'to',dec:0,lowerBetter:true,label:'Turnovers'},
  };

  const NBA_CAT_DEFAULT = ['FG%','FT%','3PM','PTS','REB','AST','STL','BLK','TO'];
  const NBA_CAT_WEIGHTS = {TO:0.25};

  const NHL_CAT_MODEL = {
    goalieScale:1.15,
    goaliesPerTeam:2.75,
    flexBonusPerExtra:0.04,
  };

  function sportSpec(sportId){
    return SPORT_SPECS[sportId] || SPORT_SPECS.nfl;
  }

  function catDef(sportId, cat){
    return (sportId==='nba'?NBA_CAT_DEFS:NHL_CAT_DEFS)[cat];
  }

  function categoryConfig(sportId, league={}){
    if(sportId==='nba'){
      const alias={ST:'STL','3PTM':'3PM',TOV:'TO'}, cfg=league.categoryStats||{};
      const list=cfg.player||cfg.skater||NBA_CAT_DEFAULT;
      return {skater:list.map(x=>{const k=String(x||'').toUpperCase();return alias[k]||k;}).filter(k=>NBA_CAT_DEFS[k]),goalie:[]};
    }
    const defaults=league.scoringMode==='roto'
      ? {skater:['G','A','+/-','PPP','SOG','BLK'],goalie:['W','GAA','SV%','SHO']}
      : {skater:['G','A','+/-','PPP','SOG','HIT'],goalie:['W','GAA','SV%','SHO']};
    const cfg=league.categoryStats||defaults;
    const norm=list=>(list||[]).map(x=>{const k=String(x||'').toUpperCase();return k==='PM'?'+/-':k==='SV'?'SV%':k;}).filter(k=>catDef(sportId,k));
    return {skater:norm(cfg.skater||defaults.skater),goalie:norm(cfg.goalie||defaults.goalie)};
  }

  function catGroup(sportId, p){
    return p&&sportId==='nhl'&&p.pos==='G'?'goalie':'skater';
  }

  function goalieGaa(p){
    const st=(p&&p.st)||{};
    if(Number.isFinite(+st.gaa)&&+st.gaa>0)return +st.gaa;
    const gp=+(p&&p.gp)||0;
    return gp>0?(+st.ga||0)/gp:NaN;
  }

  function statGames(p){
    return +(p&&p.st&&p.st.gp)||+(p&&p.gp)||0;
  }

  function rotoCategories(sportId, league={}){
    const cfg=categoryConfig(sportId, league);
    return cfg.skater.concat(cfg.goalie).map(key=>{
      const d=catDef(sportId, key);
      const c={key,label:d.label,stat:d.key,lowerBetter:!!d.lowerBetter,group:sportId==='nba'?'player':cfg.goalie.includes(key)?'goalie':'skater'};
      if(d.makes)c.ratio={numerator:d.makes,denominator:d.attempts};
      if(key==='SV%')c.ratio={numerator:'sv',denominator:'_shotsAgainst'};
      if(key==='GAA')c.ratio={numerator:'_gaaNumerator',denominator:'_gaaExposure'};
      return c;
    });
  }

  function scaledStats(sportId, p, games, gp){
    const st={...((p&&p.st)||{})};
    if(sportId==='nhl'&&catGroup(sportId, p)==='goalie'){
      st._shotsAgainst=(+st.sv||0)+(+st.ga||0);
      st._gaaExposure=gp;
      st._gaaNumerator=goalieGaa(p)*gp;
    }
    Object.keys(st).forEach(k=>{st[k]=gp>0?Number(st[k])*games/gp:0;});
    return st;
  }

  function slotGroup(sportId, pos){
    const sp=sportSpec(sportId);
    return (sp.slotGroups&&sp.slotGroups[pos])||null;
  }

  function normName(s){
    return String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\s+(jr|sr|ii|iii|iv)\.?$/,'').replace(/[.'’`-]/g,'').replace(/\s+/g,' ').trim();
  }

  function playerMatchesSearch(p, query){
    const n=normName(p.name), q=normName(query);
    if(n.includes(q))return true;
    const words=n.split(' '), initials=words.slice(0,-1).map(x=>x[0]).join('');
    return q===`${initials} ${words.at(-1)}` || q===`${initials}${words.at(-1)}`;
  }

  function eligiblePositions(p, platform){
    if(!p)return [];
    const key=platform||'fallback';
    const specific=p.eligibility&&p.eligibility[key];
    if(specific&&specific.length)return specific;
    const fallback=p.eligibility&&p.eligibility.fallback;
    return (fallback&&fallback.length)?fallback:((p.posEligible&&p.posEligible.length)?p.posEligible:[p.pos].filter(Boolean));
  }

  function playerFillsSlot(sportId, p, pos, platform){
    const group=slotGroup(sportId, pos);
    const elig=eligiblePositions(p, platform);
    return group?elig.some(x=>group.includes(x)):elig.includes(pos);
  }

  function eligibleSlotsFor(sportId, p, row, slots, platform){
    const positions=row&&row.pos?String(row.pos).split(/[\/,]/).map(x=>x.trim().toUpperCase()).filter(Boolean):null;
    return slots.filter(s=>positions?(positions.includes(s.key)||(slotGroup(sportId,s.key)||[]).some(pos=>positions.includes(pos))):playerFillsSlot(sportId,p,s.key,platform)).map(s=>s.key);
  }

  function parsePlayers(txt, sportId='nfl', pools=root.PlayerPools){
    const lines=String(txt||'').trim().split(/\r?\n/).filter(l=>l.trim());
    if(!lines.length)return [];
    const sp=sportSpec(sportId);
    const nhlPosUpdates=(pools&&pools.NHL_POSITION_UPDATES)||{};
    const nhlTeamUpdates=(pools&&pools.NHL_TEAM_UPDATES)||{};
    const first=lines[0].split(',').map(x=>x.trim().toLowerCase());
    const hasHeader=first.includes('name');
    const start=hasHeader?1:0, idx={};
    if(hasHeader)first.forEach((h,i)=>idx[h]=i);
    const at=(c,n,fallbackIndex)=>{const j=hasHeader&&idx[n]!=null?idx[n]:fallbackIndex;return j!=null?c[j]:'';};
    const num=(v)=>{const n=+String(v||'').replace(/^\$/,'');return Number.isFinite(n)&&n!==0?n:null;};
    const alias=sp.posAlias||{};
    const statKeys=sp.statKeys||SPORT_SPECS.nhl.statKeys;
    const splitPos=(raw)=>String(raw||'').toUpperCase().split(/[\/|+]/).map(x=>x.trim()).filter(Boolean).map(x=>alias[x]||x);
    const arr=[];
    for(let i=start;i<lines.length;i++){
      const c=lines[i].split(',').map(x=>x.trim()); if(c.length<2)continue;
      const playerName=at(c,'name',0);
      const rawPos=((sportId==='nhl'&&nhlPosUpdates[playerName])||at(c,'pos',1)||'').toUpperCase();
      const adp=num(at(c,'adp',3))||i;
      const elig=rawPos.split(/[\/|+]/).map(x=>x.trim()).filter(Boolean).map(x=>alias[x]||x);
      const pos=elig[0]||'';
      const gp=num(at(c,'gp'));
      const projNum=num(at(c,'proj',5))||0;
      const yahooElig=splitPos(at(c,'yahoo_pos'));
      const fantraxElig=splitPos(at(c,'fantrax_pos'));
      const sleeperElig=splitPos(at(c,'sleeper_pos'));
      arr.push({
        id:i, name:playerName, pos, posEligible:elig.length?elig:[pos],
        eligibility:{fallback:elig.length?elig:[pos],yahoo:yahooElig,fantrax:fantraxElig,sleeper:sleeperElig},
        team:sportId==='nhl'?(nhlTeamUpdates[playerName]||at(c,'team',2)||''):(at(c,'team',2)||''),
        adp, ecr:num(at(c,'ecr',4))||adp, proj:projNum, tier:num(at(c,'tier',6))||0,
        yahooDefault:num(at(c,'yahoo_default')), yahooAvgSalary:num(at(c,'yahoo_avg_salary')),
        fpValue:num(at(c,'fp_value')), dsMarket:num(at(c,'ds_market')), dsValue:num(at(c,'ds_value')),
        rotowireValue:num(at(c,'rotowire_value')), customValue:num(at(c,'custom_value')),
        age:num(at(c,'age')),
        trajectory:num(at(c,'trajectory')),
        sleeperId:at(c,'sleeper_id')||'', rookie:!!at(c,'rookie'),
        upsideTags:(at(c,'upside_tags')||'').split('|').filter(Boolean),
        upsideConfidence:num(at(c,'upside_confidence')),
        gp, toi:num(at(c,'toi')),
        st:Object.fromEntries(statKeys.map(k=>[k,num(at(c,k))])),
        fppg:(gp&&projNum)?projNum/gp:0,
        nhlId:at(c,'nhl_id')||'',
        nbaId:at(c,'nba_id')||'',
        minutes:num(at(c,'min')),
        projSource:at(c,'proj_src')||'',
        fantraxAdp:num(at(c,'fantrax_adp')),
        sleeperAdp:num(at(c,'sleeper_adp')),
        drafted:false, keeper:null,
      });
    }
    return arr;
  }

  function applyPlatformEligibility(players, sportId, platformEligibility){
    const maps=platformEligibility||{};
    const alias=sportSpec(sportId).posAlias||{};
    Object.entries(maps).forEach(([platform,byName])=>{
      Object.entries(byName||{}).forEach(([name,raw])=>{
        const p=players.find(x=>String(x.name).toLowerCase()===String(name).toLowerCase());
        if(!p)return;
        const vals=(Array.isArray(raw)?raw:String(raw||'').split(/[\/|+,]/))
          .map(x=>String(x).trim().toUpperCase()).filter(Boolean).map(x=>alias[x]||x);
        if(vals.length){p.eligibility=p.eligibility||{};p.eligibility[platform]=[...new Set(vals)];}
      });
    });
    return players;
  }

  function findPlayer(players, name, pos, platform, pools=root.PlayerPools){
    let raw=(name||'').trim();
    let want=String(pos||'').toUpperCase().trim();
    const qualified=raw.match(/^(.*?)\s*\(([A-Za-z]{1,4}(?:\s*\/\s*[A-Za-z]{1,4})*)\)\s*$/);
    if(qualified){ raw=qualified[1].trim(); if(!want)want=qualified[2].toUpperCase().replace(/\s+/g,''); }
    const wanted=want?want.split('/').filter(Boolean):[];
    const nameAliases=(pools&&pools.NAME_ALIASES)||{};
    const playerNameAliases=(pools&&pools.PLAYER_NAME_ALIASES)||{};
    const aliased=nameAliases[normName(raw)] || playerNameAliases[raw] || raw;
    const n=aliased.toLowerCase(), nn=normName(aliased);
    const pick=(list)=>{
      if(list.length<2)return list[0];
      if(wanted.length){
        const hit=list.find(p=>{
          const elig=eligiblePositions(p, platform);
          return wanted.some(w=>elig.includes(w)||p.pos===w);
        });
        if(hit)return hit;
      }
      return list.slice().sort((a,b)=>(+a.adp||9999)-(+b.adp||9999))[0];
    };
    return pick(players.filter(p=>p.name.toLowerCase()===n)) ||
           pick(players.filter(p=>normName(p.name)===nn)) ||
           pick(players.filter(p=>playerMatchesSearch(p,nn))) ||
           pick(players.filter(p=>(p.pos==='DEF'||p.pos==='DST') && normName(p.name).endsWith(' '+nn)));
  }

  root.SportConfig = {
    SPORT_SPECS,
    SPORT_ORDER,
    NHL_CAT_DEFS,
    NBA_CAT_DEFS,
    NBA_CAT_DEFAULT,
    NBA_CAT_WEIGHTS,
    NHL_CAT_MODEL,
    sportSpec,
    catDef,
    categoryConfig,
    catGroup,
    goalieGaa,
    statGames,
    rotoCategories,
    scaledStats,
    slotGroup,
    normName,
    playerMatchesSearch,
    eligiblePositions,
    playerFillsSlot,
    eligibleSlotsFor,
    parsePlayers,
    applyPlatformEligibility,
    findPlayer,
  };
})(typeof globalThis==='object'?globalThis:this);
