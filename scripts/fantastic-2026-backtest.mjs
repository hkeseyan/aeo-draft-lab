// How the app's pre-draft Fantastic prices compare with the 118 players actually
// bought on 2026-09-07. Read only: boots the page offline and prints tables.
//   node scripts/fantastic-2026-backtest.mjs
import fs from 'node:fs';
import {JSDOM} from 'jsdom';

let source=fs.readFileSync('public/index.html','utf8');
source=source.replace(/<script src="\/([\w-]+\.js)"><\/script>/g,(tag,file)=>`<script>${fs.readFileSync('public/'+file,'utf8')}</script>`);
const dom=new JSDOM(source,{url:'https://example.test/',runScripts:'dangerously',pretendToBeVisual:true,beforeParse(w){
  w.fetch=async()=>({ok:false,status:503,json:async()=>({}),text:async()=>''});
}});
await new Promise(r=>setTimeout(r,600));
const ev=s=>dom.window.eval(s);
ev('applyLeagueProfile("fantastic-auction")');
await new Promise(r=>setTimeout(r,100));

const rows=fs.readFileSync('docs/fantastic-2026-auction-results.tsv','utf8').trim().split('\n').slice(1).map(l=>{
  const [pick,label,salary]=l.split('\t'),m=/^(.*?) \((\w+) - ([\w/]+)\)/.exec(label)||[null,label,'',''];
  return {pick:+pick,name:m[1],pos:m[3]==='DEF'?'DST':m[3].split(',')[0],salary:+salary};
});
// Name, ignoring punctuation and suffixes. A defence is matched by its team.
dom.window.__rows=rows;
const joined=ev(`(()=>{
  const key=n=>String(n).toLowerCase().replace(/\\b(jr|sr|ii|iii|iv|v)\\b\\.?/g,'').replace(/[^a-z]/g,'');
  const blend=auctionMarketValues(),target=auctionTargetValues(),curve=auctionFallbackValues();
  const share=LEAGUE.marketTargetBlend;LEAGUE.marketTargetBlend=0;
  const market=auctionMarketValues();LEAGUE.marketTargetBlend=share;
  return window.__rows.map(r=>{
    const p=PLAYERS.find(x=>x.pos===r.pos&&key(x.name)===key(r.name))||findPlayer(r.name,r.pos);
    if(!p)return {...r,why:'not in pool'};
    if(!market.has(p.id))return {...r,why:p.drafted?'listed as a keeper':'outside the priced pool'};
    return {...r,market:market.get(p.id),blend:blend.get(p.id),target:target.get(p.id)||1,curve:curve.get(p.id)||1,sourced:!!(p.yahooDefault||p.yahooAvgSalary)};
  });
})()`);
const open=ev('OWNERS.reduce((n,o)=>n+auctionTeamState(OWNER_SLOT[o]).open,0)');
const cash=ev('OWNERS.reduce((n,o)=>n+auctionTeamState(OWNER_SLOT[o]).left,0)');
dom.window.close();

const hit=joined.filter(r=>r.market!=null),miss=joined.filter(r=>r.market==null);
const sum=(a,f)=>a.reduce((n,r)=>n+f(r),0);
const line=(label,a)=>{
  if(!a.length)return;
  const paid=sum(a,r=>r.salary);
  const col=k=>`$${String(sum(a,r=>r[k])).padStart(4)} ×${(paid/sum(a,r=>r[k])).toFixed(2)} miss $${(sum(a,r=>Math.abs(r.salary-r[k]))/a.length).toFixed(1)}`;
  console.log(`${label.padEnd(14)} n=${String(a.length).padStart(3)} paid $${String(paid).padStart(4)} | Market ${col('market')} | Target ${col('target')} | Blend ${col('blend')}`);
};
console.log(`Before the draft: ${open} spots, $${cash}. Purchases: ${rows.length}, priced: ${hit.length}, not priced: ${miss.length}.`);
console.log('Market = before the Target blend; Blend = what the app shows now.');
console.log('× = paid ÷ model. miss = average dollars off per player.\n');
line('All',hit);
for(const pos of ['QB','RB','WR','TE','DST'])line(pos,hit.filter(r=>r.pos===pos));
console.log('');
for(const [label,lo,hi] of [['Market $40+',40,999],['Market $20-39',20,39],['Market $10-19',10,19],['Market $3-9',3,9],['Market $1-2',0,2]])line(label,hit.filter(r=>r.market>=lo&&r.market<=hi));
console.log('');
for(const [label,lo,hi] of [['Picks 1-20',1,20],['Picks 21-40',21,40],['Picks 41-60',41,60],['Picks 61-118',61,118]])line(label,hit.filter(r=>r.pick>=lo&&r.pick<=hi));
console.log('\nNot priced: '+miss.map(r=>`${r.name} $${r.salary} (${r.why})`).join(', '));
