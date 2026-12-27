import assert from 'node:assert/strict';
import {
  PlayerPools,
  SportConfig,
  loadSportPool,
  buildServerRotoInput,
  projectServerRoto,
} from '../worker.js';
import { CategoryGaps, TradePartners } from '../roto-server.js';

// 1. Embedded NBA and NHL player pools are accessible directly from worker.js
// with zero browser or jsdom dependency.
assert.ok(PlayerPools.PLAYERS_CSV_NBA.includes('Nikola Jokic'), 'NBA pool CSV loaded server-side');
assert.ok(PlayerPools.PLAYERS_CSV_NHL.includes('Connor McDavid'), 'NHL pool CSV loaded server-side');
assert.equal(PlayerPools.NBA_POOL_REVISION, 'nba-2026-10-24-injury-minutes');

const nbaPool = loadSportPool('nba');
const nhlPool = loadSportPool('nhl');
assert.ok(nbaPool.length >= 500, `expected >= 500 NBA players, got ${nbaPool.length}`);
assert.ok(nhlPool.length >= 350, `expected >= 350 NHL players, got ${nhlPool.length}`);

// Verify player lookup, stats, and NHL patches match browser behavior.
const jokic = SportConfig.findPlayer(nbaPool, 'Nikola Jokic', null, 'yahoo', PlayerPools);
assert.ok(jokic && jokic.team === 'DEN' && jokic.st.pts > 1500 && jokic.st.fgm > 0);
assert.deepEqual(SportConfig.eligiblePositions(jokic, 'yahoo'), ['C']);

const doncic = SportConfig.findPlayer(nbaPool, 'Luka Doncic', null, 'yahoo', PlayerPools);
assert.deepEqual(SportConfig.eligiblePositions(doncic, 'yahoo'), ['PG', 'SG']);
assert.deepEqual(SportConfig.eligiblePositions(doncic, 'sleeper'), ['PG']);

// NHL team/position patches and same-name Elias Pettersson disambiguation.
const robertson = SportConfig.findPlayer(nhlPool, 'Jason Robertson', null, 'yahoo', PlayerPools);
assert.ok(robertson && robertson.posEligible.includes('LW') && robertson.posEligible.includes('RW'), 'NHL_POSITION_UPDATES applied');
const bradTkachuk = SportConfig.findPlayer(nhlPool, 'Brady Tkachuk', null, 'yahoo', PlayerPools);
assert.equal(bradTkachuk.team, 'FLA', 'NHL_TEAM_UPDATES applied');
const petterssonF = SportConfig.findPlayer(nhlPool, 'Elias Pettersson', 'C', 'yahoo', PlayerPools);
const petterssonD = SportConfig.findPlayer(nhlPool, 'Elias Pettersson (D)', null, 'yahoo', PlayerPools);
assert.ok(petterssonF && petterssonD && petterssonF.id !== petterssonD.id, 'same-name NHL players disambiguated by position');
assert.equal(petterssonD.pos, 'D');

// Per-league platformEligibility overrides do not mutate the cached default pool.
const customNba = loadSportPool('nba', {
  platformEligibility: { yahoo: { 'Nikola Jokic': 'PF/C' } },
});
assert.deepEqual(
  SportConfig.eligiblePositions(SportConfig.findPlayer(customNba, 'Nikola Jokic', null, 'yahoo', PlayerPools), 'yahoo'),
  ['PF', 'C']
);
assert.deepEqual(
  SportConfig.eligiblePositions(SportConfig.findPlayer(loadSportPool('nba'), 'Nikola Jokic', null, 'yahoo', PlayerPools), 'yahoo'),
  ['C'],
  'cached default pool stays unmutated'
);

// 2. Category configs and roto category definitions (NBA 9-cat, NHL roto vs H2H, Yahoo aliases).
const nbaCats = SportConfig.rotoCategories('nba', {
  scoringMode: 'roto',
  categoryStats: { player: ['FG%', 'FT%', '3PTM', 'PTS', 'REB', 'AST', 'ST', 'BLK', 'TOV'] },
});
assert.deepEqual(nbaCats.map((c) => c.key), ['FG%', 'FT%', '3PM', 'PTS', 'REB', 'AST', 'STL', 'BLK', 'TO']);
assert.deepEqual(nbaCats.find((c) => c.key === 'FG%').ratio, { numerator: 'fgm', denominator: 'fga' });
assert.equal(nbaCats.find((c) => c.key === 'TO').lowerBetter, true);

const nhlRotoCats = SportConfig.rotoCategories('nhl', { scoringMode: 'roto' });
assert.deepEqual(nhlRotoCats.map((c) => c.key), ['G', 'A', '+/-', 'PPP', 'SOG', 'BLK', 'W', 'GAA', 'SV%', 'SHO']);
assert.equal(nhlRotoCats.find((c) => c.key === 'GAA').lowerBetter, true);
assert.deepEqual(nhlRotoCats.find((c) => c.key === 'SV%').ratio, { numerator: 'sv', denominator: '_shotsAgainst' });

const nhlH2hCfg = SportConfig.categoryConfig('nhl', { scoringMode: 'categories' });
assert.ok(nhlH2hCfg.skater.includes('HIT') && !nhlH2hCfg.skater.includes('BLK'));

// 3. End-to-end server-side NBA roto forecast (both calendar mode and aggregate fallback),
// plus CategoryGaps & TradePartners consumption directly off the server output.
const nbaLeague = {
  sport: 'nba',
  platform: 'yahoo',
  scoringMode: 'roto',
  lineupPeriod: 'daily',
  teams: 2,
  rosterSize: 3,
  rounds: 3,
  maxGamesPlayed: 82,
  seasonEndDate: '2027-04-11',
  starters: { G: 1, F: 1, C: 1 },
};
const nbaTeams = [
  {
    id: 't1',
    name: 'Team One',
    mine: true,
    players: [
      { name: 'Nikola Jokic', pos: 'C', player_key: 'nba.jokic' },
      { name: 'Luka Doncic', pos: 'PG/SG', player_key: 'nba.luka' },
      { name: 'Jayson Tatum', pos: 'SF/PF', player_key: 'nba.tatum' },
    ],
  },
  {
    id: 't2',
    name: 'Team Two',
    mine: false,
    players: [
      { name: 'Victor Wembanyama', pos: 'C', player_key: 'nba.wemby' },
      { name: 'Shai Gilgeous-Alexander', pos: 'PG', player_key: 'nba.sga' },
      { name: 'Giannis Antetokounmpo', pos: 'PF/C', player_key: 'nba.giannis' },
    ],
  },
];

// Aggregate fallback when schedules are not supplied.
const nbaAgg = projectServerRoto({ league: nbaLeague, sportId: 'nba', rawTeams: nbaTeams });
assert.equal(nbaAgg.calendarMode, false);
assert.equal(nbaAgg.unmatched.length, 0);
assert.equal(nbaAgg.standings.length, 2);
assert.ok(nbaAgg.standings[0].points > 0 && nbaAgg.standings[1].points > 0);

// Exact day-by-day calendar mode when every rostered team's schedule is supplied.
const schedulesByTeam = {
  DEN: ['2027-01-01', '2027-01-03', '2027-01-05'],
  LAL: ['2027-01-01', '2027-01-02', '2027-01-04'],
  BOS: ['2027-01-01', '2027-01-03'],
  SAS: ['2027-01-01', '2027-01-04'],
  OKC: ['2027-01-02', '2027-01-03'],
  MIA: ['2027-01-01', '2027-01-05'],
};
const nbaCal = projectServerRoto({
  league: nbaLeague,
  sportId: 'nba',
  rawTeams: nbaTeams,
  schedulesByTeam,
  today: '2027-01-01',
});
assert.equal(nbaCal.calendarMode, true, 'all rostered NBA teams resolved -> calendar mode active');
const jokicProj = nbaCal.teams[0].players.find((p) => p.id === 'nba.jokic');
assert.equal(jokicProj.countedGames, 3);
assert.ok(nbaCal.teams[0].values.PTS > 0);
assert.ok(nbaCal.teams[0].values['FG%'] > 0.3 && nbaCal.teams[0].values['FG%'] < 0.7);

// CategoryGaps and TradePartners run directly on server-produced standings.
const gaps = CategoryGaps.categoryGaps(nbaCal.standings, nbaCal.categories, 't1');
assert.equal(gaps.gaps.length, 9);
const partners = TradePartners.tradePartners(nbaCal.standings, nbaCal.categories, 't1');
assert.equal(partners.partners.length, 1);

// 4. End-to-end server-side NHL roto forecast with skater + goalie ratio scaling (GAA & SV%).
const nhlLeague = {
  sport: 'nhl',
  platform: 'yahoo',
  scoringMode: 'roto',
  lineupPeriod: 'daily',
  teams: 2,
  rosterSize: 3,
  rounds: 3,
  maxGamesPlayed: 82,
  starters: { C: 1, D: 1, G: 1 },
};
const nhlGoalie = nhlPool.find((p) => p.pos === 'G' && p.st.sv > 0 && p.st.ga > 0 && p.gp > 0);
const nhlGoalie2 = nhlPool.find((p) => p.pos === 'G' && p.id !== nhlGoalie.id && p.st.sv > 0 && p.st.ga > 0 && p.gp > 0);
assert.ok(nhlGoalie && nhlGoalie2, 'NHL pool has at least two goalies with projected saves and GA');
const nhlTeams = [
  {
    id: 'h1',
    name: 'Ice One',
    mine: true,
    players: [
      { name: 'Connor McDavid', pos: 'C', player_key: 'nhl.mcdavid' },
      { name: 'Cale Makar', pos: 'D', player_key: 'nhl.makar' },
      { name: nhlGoalie.name, pos: 'G', player_key: 'nhl.g1' },
    ],
  },
  {
    id: 'h2',
    name: 'Ice Two',
    mine: false,
    players: [
      { name: 'Nathan MacKinnon', pos: 'C', player_key: 'nhl.mack' },
      { name: 'Quinn Hughes', pos: 'D', player_key: 'nhl.qhughes' },
      { name: nhlGoalie2.name, pos: 'G', player_key: 'nhl.g2' },
    ],
  },
];
const nhlInput = buildServerRotoInput({ league: nhlLeague, sportId: 'nhl', rawTeams: nhlTeams });
assert.equal(nhlInput.horizon, 84, 'NHL default horizon is 84');
assert.equal(nhlInput.unmatched.length, 0);
const nhlModel = projectServerRoto({ league: nhlLeague, sportId: 'nhl', rawTeams: nhlTeams });
assert.equal(nhlModel.standings.length, 2);
const gTeam = nhlModel.teams[0];
assert.ok(gTeam.values.G > 0 && gTeam.values.BLK > 0, 'skater stats projected');
assert.ok(gTeam.values['SV%'] > 0.8 && gTeam.values['SV%'] < 1.0, `goalie SV% scaled cleanly: ${gTeam.values['SV%']}`);
assert.ok(gTeam.values.GAA > 0 && gTeam.values.GAA < 10, `goalie GAA scaled cleanly: ${gTeam.values.GAA}`);

console.log(
  `Server-side NBA/NHL pools & categories passed: ${nbaPool.length} NBA players, ${nhlPool.length} NHL players, NBA calendar & aggregate roto + NHL skater/goalie roto verified.`
);
