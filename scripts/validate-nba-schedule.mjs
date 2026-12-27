// Run only after configuring separate provider keys in the local environment.
// Nothing is written to production KV. No response bodies or secrets are logged.
import {fetchBallDontLieSeason,fetchApiSportsSeason,gameKeys,teamCounts,NBA_TEAMS} from '../nba-schedule-source.js';

const season=2026; // This is the explicitly dated official acceptance fixture.
const sample={
  start:'2026-12-23',end:'2027-01-03',teams:['LAL','BOS'],
  timeZone:'America/New_York'
};
const official=[
  '2026-12-23 DEN@LAL','2026-12-23 POR@BOS',
  '2026-12-25 MIA@BOS','2026-12-25 PHI@LAL',
  '2026-12-27 MEM@LAL','2026-12-28 CLE@BOS',
  '2026-12-29 HOU@LAL','2026-12-30 BOS@CHI',
  '2026-12-31 LAL@NOR','2027-01-01 BOS@UTH',
  '2027-01-02 BOS@POR','2027-01-02 LAL@CHI','2027-01-03 LAL@TOR'
].sort();
const keys={bdl:process.env.BALLDONTLIE_API_KEY,backup:process.env.API_SPORTS_KEY};
if(!keys.bdl){
  console.error('Set BALLDONTLIE_API_KEY in the environment (API_SPORTS_KEY is optional; never commit credentials).');
  process.exit(2);
}
function delta(expected,actual){
  const e=new Set(expected),a=new Set(actual);
  return {missing:expected.filter(x=>!a.has(x)),unexpected:actual.filter(x=>!e.has(x))};
}
const failures=[];
function checkDelta(label,expected,actual){
  const d=delta(expected,actual);
  console.log(label,JSON.stringify({...d,expected:expected.length,actual:actual.length}));
  if(d.missing.length||d.unexpected.length)failures.push(label);
}
function check82(label,rows){
  const counts=teamCounts(rows);
  const invalid=NBA_TEAMS.filter(t=>counts[t]!==82).map(t=>[t,counts[t]]);
  console.log(label+' season counts',JSON.stringify(counts));
  if(invalid.length){failures.push(label+' season count');console.log('Non-82 teams:',JSON.stringify(invalid));}
}
async function main(){
  // Full-season BDL fetch takes several minutes at 5 req/min. Requests are
  // spaced 13 seconds apart across both regular and Cup queries.
  console.log('Fetching season 2026-27; BALLDONTLIE is deliberately rate-limited.');
  const primary=await fetchBallDontLieSeason({key:keys.bdl,season});
  checkDelta('BALLDONTLIE vs official two-team benchmark',official,gameKeys(primary,sample));
  check82('BALLDONTLIE',primary);
  let backup=null;
  if(keys.backup){
    try{
      backup=await fetchApiSportsSeason({key:keys.backup,season});
      checkDelta('API-SPORTS vs official two-team benchmark',official,gameKeys(backup,sample));
      check82('API-SPORTS',backup);
      checkDelta('Full-season provider reconciliation',gameKeys(primary),gameKeys(backup));
    }catch(e){
      console.log('Skipping API-SPORTS 2026-27 checks:',e.message);
    }
  } else {
    console.log('API_SPORTS_KEY not set — validating BALLDONTLIE only.');
  }
  // Avoid exceeding free quota between separate BDL fetch calls.
  await new Promise(r=>setTimeout(r,13000));
  console.log('Checking the January 9, 2025 postponement and February 19 makeup.');
  const histPrimary=await fetchBallDontLieSeason({key:keys.bdl,season:2024,start:'2025-01-08',end:'2025-02-20'});
  const histRows=[['BALLDONTLIE',histPrimary]];
  if(keys.backup){
    try{
      const histBackup=await fetchApiSportsSeason({key:keys.backup,season:2024});
      histRows.push(['API-SPORTS',histBackup]);
    }catch(e){
      console.log('Skipping API-SPORTS 2024 postponement check:',e.message);
    }
  }
  for(const [name,rows] of histRows){
    const games=gameKeys(rows,{start:'2025-01-09',end:'2025-02-19',teams:['LAL']}).filter(x=>x.endsWith(' CHA@LAL'));
    checkDelta(name+' postponement', ['2025-02-19 CHA@LAL'], games);
  }
  if(failures.length){console.error('FAILED acceptance gates:',failures.join('; '));process.exitCode=1;}
  else console.log(backup?'PASS: both providers matched the official sample, 82-game totals, each other, and the historical postponement.':'PASS: BALLDONTLIE matched the official sample, 82-game totals, and the historical postponement.');
}
main().catch(e=>{console.error('Validation failed:',e.message);process.exitCode=1;});
