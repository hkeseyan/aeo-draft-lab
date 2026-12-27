import assert from 'node:assert/strict';
await import('../public/category-gaps.js');
await import('../public/category-fit.js');
await import('../public/roto-progression.js');

const {normalizeToTeam,pacingSummary,playerBuckets,fillerTargetLine,buildWeeklyNote}=globalThis.RotoProgression;
const {categoryGaps}=globalThis.CategoryGaps;
const {fitScores}=globalThis.CategoryFit;

const categories=[
  {key:'PTS',label:'Points',stat:'pts',lowerBetter:false,group:'player'},
  {key:'3PM',label:'3-Pointers',stat:'tpm',lowerBetter:false,group:'player'},
  {key:'FG%',label:'Field Goal %',stat:'fgp',lowerBetter:false,group:'player',ratio:{numerator:'fgm',denominator:'fga'}},
  {key:'TO',label:'Turnovers',stat:'to',lowerBetter:true,group:'player'},
];

const standings=[
  {
    id:'t1',name:'My Team',mine:true,rank:2,points:11,
    values:{PTS:1200,'3PM':140,'FG%':0.48,TO:150},
    categoryRanks:{PTS:2,'3PM':2,'FG%':2,TO:3},
    categoryPoints:{PTS:2,'3PM':2,'FG%':2,TO:1},
    usage:[{key:'G',count:3,capacity:246,used:230},{key:'F',count:3,capacity:246,used:246},{key:'C',count:1,capacity:82,used:70}],
    players:[
      {id:'p1',name:'Star Guard',team:'BOS',status:'',eligibleSlots:['G'],scheduleCap:40,cap:40,games:40,countedGames:40,replacementGames:0,group:'player',priority:90,
        perGameStats:{pts:24,tpm:3.2,fgm:8.5,fga:17.5,to:2.8}},
      {id:'p2',name:'3&D Wing',team:'DEN',status:'',eligibleSlots:['F'],scheduleCap:35,cap:35,games:35,countedGames:35,replacementGames:0,group:'player',priority:70,
        perGameStats:{pts:14,tpm:2.4,fgm:5.0,fga:10.5,to:1.2}},
      {id:'p3',name:'Big Man',team:'CLE',status:'O',eligibleSlots:['C'],scheduleCap:38,cap:38,games:20,countedGames:20,replacementGames:5,group:'player',priority:50,
        perGameStats:{pts:11,tpm:0.2,fgm:4.8,fga:8.0,to:1.6}},
      {id:'p4',name:'High-TO Guard',team:'LAL',status:'',eligibleSlots:['G'],scheduleCap:30,cap:30,games:15,countedGames:10,replacementGames:2,group:'player',priority:20,
        perGameStats:{pts:8,tpm:0.8,fgm:3.0,fga:7.5,to:3.6}},
    ],
  },
  {
    id:'t2',name:'Leader',mine:false,rank:1,points:12,
    values:{PTS:1250,'3PM':145,'FG%':0.49,TO:120},
    categoryRanks:{PTS:1,'3PM':1,'FG%':1,TO:1},
    categoryPoints:{PTS:3,'3PM':3,'FG%':3,TO:3},
    usage:[],players:[],
  },
  {
    id:'t3',name:'Trailing',mine:false,rank:3,points:7,
    values:{PTS:1000,'3PM':100,'FG%':0.45,TO:135},
    categoryRanks:{PTS:3,'3PM':3,'FG%':3,TO:2},
    categoryPoints:{PTS:1,'3PM':1,'FG%':1,TO:2},
    usage:[],players:[],
  },
];

// 1. Normalization on Me (including lower-is-better sign flip for TO).
const gaps=categoryGaps(standings,categories,'t1');
const norm=normalizeToTeam(standings,categories,'t1',gaps);
assert.equal(norm.teamId,'t1');
assert.equal(norm.rank,2);
assert.equal(norm.pointsDeltaVsAvg,1);
const ptsRow=norm.categories.find(c=>c.key==='PTS');
assert.ok(ptsRow.deltaVsAvg>0,'PTS above league average should be positive');
assert.equal(ptsRow.gapToAhead,50);
const toRow=norm.categories.find(c=>c.key==='TO');
assert.ok(toRow.rawDeltaVsAvg>0,'TO raw total is higher than avg');
assert.ok(toRow.deltaVsAvg<0,'TO deltaVsAvg flips sign because lower is better');
assert.equal(toRow.gapToAhead,15);

// 2. Pacing summary & streaming phase rules.
const pRamp=pacingSummary(standings[0],{asOfDate:'2027-01-10',seasonEndDate:'2027-04-11'});
assert.equal(pRamp.totalCapacity,574);
assert.equal(pRamp.used,546);
assert.equal(pRamp.unfilled,28);
assert.equal(pRamp.phase,'ramp','Jan with open filler games should be ramp');
assert.deepEqual(pRamp.tightSlots,['F']);
assert.equal(pRamp.openSlots.length,2);

const pPatient=pacingSummary(standings[0],{asOfDate:'2026-12-26',seasonEndDate:'2027-04-11'});
assert.equal(pPatient.phase,'patient','Dec with >35d left and open cap should be patient');

const pPush=pacingSummary(standings[0],{asOfDate:'2027-03-20',seasonEndDate:'2027-04-11'});
assert.equal(pPush.phase,'push','<=35d left with open cap should push streaming');
assert.equal(pPush.daysRemaining,22);

const pOver=pacingSummary({usage:[{key:'G',count:1,capacity:82,used:82}],players:[{games:90}]},{asOfDate:'2027-01-10',seasonEndDate:'2027-04-11'});
assert.equal(pOver.phase,'over-cap');

// 3. Player buckets + optional injury estimates.
const contested=[{key:'FG%',weight:1},{key:'3PM',weight:2},{key:'TO',weight:1}];
const fits=fitScores(standings[0],categories,contested);
const injMap=new Map([['p3',{returnDate:'2027-01-15',gamesLikelyMissed:4}]]);
const buckets=playerBuckets(standings[0],fits,injMap);
assert.equal(buckets.sureStarts[0].name,'Star Guard');
assert.equal(buckets.injured.length,1);
assert.equal(buckets.injured[0].name,'Big Man');
assert.equal(buckets.injured[0].gamesLikelyMissed,4);
assert.equal(buckets.injured[0].returnDate,'2027-01-15');

// 4. Filler target profile derived strictly from roster distributions.
const ft=fillerTargetLine(standings[0],categories,contested,28);
assert.equal(ft.fillerGames,28);
const t3=ft.categories.find(c=>c.key==='3PM');
const tFg=ft.categories.find(c=>c.key==='FG%');
const tTo=ft.categories.find(c=>c.key==='TO');
const tPts=ft.categories.find(c=>c.key==='PTS');
assert.equal(t3.isContested,true);
assert.ok(t3.target>t3.rosterAvg,'contested higher-better targets upper quartile');
assert.equal(tTo.isContested,true);
assert.ok(tTo.target<tTo.rosterAvg,'contested lower-better targets lower quartile');
assert.equal(tPts.isContested,false);
assert.equal(tPts.target,tPts.rosterAvg,'uncontested holds roster average');
assert.equal(tFg.isRatio,true);
assert.ok(Math.abs(tFg.target-(21.3/43.5))<0.001,'ratio target pools roster makes/attempts');

// 5. End-to-end weekly note generation.
const note=buildWeeklyNote({
  model:{teams:standings,standings,categories,weekly:false,seasonEndDate:'2027-04-11'},
  teamId:'t1',
  fitScores:fits,
  gapsResult:gaps,
  contested,
  injuriesById:injMap,
  asOfDate:'2027-01-10',
});
assert.ok(note.summaryText.includes('My Team — Rank 2/3, 11.0 pts (+1.0 vs avg)'));
assert.ok(note.summaryText.includes('28.0 filler games open'));
assert.ok(note.summaryText.includes('Mid-season ramp'));
assert.ok(note.summaryText.includes('Closest gain:'));
assert.ok(note.summaryText.includes('Closest risk:'));
assert.ok(note.summaryText.includes('Filler target profile:'));
assert.ok(note.summaryText.includes('Big Man [O, ≈4 missed]'));

// 6. Weekly-mode league never emits an over-cap message.
const weeklyNote=buildWeeklyNote({
  model:{teams:standings,standings,categories,weekly:true,seasonEndDate:'2027-04-11'},
  teamId:'t1',
  asOfDate:'2027-01-10',
});
assert.equal(weeklyNote.pacing.phase,'weekly');
assert.ok(weeklyNote.summaryText.includes('Lineup mode: weekly'));

console.log('Roto progression: normalization, cap pacing, streaming phase, player buckets, filler targets, weekly note and weekly-mode safety passed.');
