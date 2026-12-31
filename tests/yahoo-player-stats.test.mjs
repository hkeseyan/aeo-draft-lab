import assert from 'node:assert/strict';
import worker from '../worker.js';
import {
  blendLivePerGameStats,
  deriveRecentFormFromYahooStats,
  nbaNineCatPerGameIndex,
  parseMinutesValue,
  parseYahooPlayerStatsPayload,
  rosterStatsKey,
} from '../yahoo-player-stats.js';
import { evaluateRotoRosterWorthiness } from '../games-cap-worthiness.js';
import { loadSportPool } from '../roto-server.js';

// 1. Minutes parsing handles plain numbers, MM:SS, and empty/dash values.
assert.equal(parseMinutesValue('945'), 945);
assert.equal(parseMinutesValue('32:30'), 32.5);
assert.equal(parseMinutesValue('-'), null);
assert.equal(parseMinutesValue(null), null);

// 2. Yahoo batched NBA player_stats payload parsing (including FGM/A & FTM/A display strings).
const sampleSeasonPayload = {
  fantasy_content: {
    league: [
      { league_key: '478.l.98050' },
      {
        players: {
          '0': {
            player: [
              [{ player_key: '478.p.5660' }, { name: { full: 'Dejounte Murray' } }],
              {
                player_stats: {
                  stats: [
                    { stat: { stat_id: '0', value: '6' } },
                    { stat: { stat_id: '2', value: '126' } },
                    { stat: { stat_id: '9004003', value: '24/66' } },
                    { stat: { stat_id: '9007006', value: '10/14' } },
                    { stat: { stat_id: '10', value: '4' } },
                    { stat: { stat_id: '12', value: '62' } },
                    { stat: { stat_id: '15', value: '24' } },
                    { stat: { stat_id: '16', value: '21' } },
                    { stat: { stat_id: '17', value: '5' } },
                    { stat: { stat_id: '18', value: '1' } },
                    { stat: { stat_id: '19', value: '20' } },
                  ],
                },
              },
            ],
          },
          '1': {
            player: [
              [{ player_key: '478.p.5352' }, { name: { full: 'Nikola Jokić' } }],
              {
                player_stats: {
                  stats: [
                    { stat: { stat_id: '0', value: '30' } },
                    { stat: { stat_id: '2', value: '1080' } },
                    { stat: { stat_id: '9004003', value: '330/570' } },
                    { stat: { stat_id: '9007006', value: '180/216' } },
                    { stat: { stat_id: '10', value: '60' } },
                    { stat: { stat_id: '12', value: '900' } },
                    { stat: { stat_id: '15', value: '390' } },
                    { stat: { stat_id: '16', value: '300' } },
                    { stat: { stat_id: '17', value: '48' } },
                    { stat: { stat_id: '18', value: '24' } },
                    { stat: { stat_id: '19', value: '96' } },
                  ],
                },
              },
            ],
          },
        },
      },
    ],
  },
};

const parsedSeason = parseYahooPlayerStatsPayload(sampleSeasonPayload, { sport: 'nba' });
assert.equal(parsedSeason.count, 2);
const murraySeason = parsedSeason.byKey['478.p.5660'];
assert.equal(murraySeason.gp, 6);
assert.equal(murraySeason.mpg, 21);
assert.equal(murraySeason.perGameStats.fgm, 4);
assert.equal(murraySeason.perGameStats.fga, 11);
assert.equal(murraySeason.perGameStats.pts, 10.333);
assert.equal(murraySeason.perGameStats.to, 3.333);
assert.ok(parsedSeason.byName['nikola jokic'], 'diacritic normalization matches Nikola Jokic');
assert.equal(parsedSeason.byKey['478.p.5352'].perGameStats.pts, 30);

// 3. Empirical-Bayes live stat blending pulls stale preseason stats toward cold live production.
const baselineMurray = { fgm: 7.5, fga: 16.5, ftm: 3.2, fta: 3.9, tpm: 1.8, pts: 20.0, reb: 5.5, ast: 6.5, stl: 1.6, blk: 0.4, to: 2.6 };
const blendedMurray = blendLivePerGameStats(baselineMurray, murraySeason, murraySeason);
assert.ok(blendedMurray.perGameStats.pts < baselineMurray.pts - 3, 'cold live stats pull blended points down materially');
assert.ok(blendedMurray.perGameStats.fgm / blendedMurray.perGameStats.fga < 0.43, 'cold FG% pulls blended efficiency down');
assert.ok(blendedMurray.liveWeight > 0.45 && blendedMurray.liveWeight < 0.85);

// 4. Live Yahoo form derivation flags Dejounte Murray's low-minutes slump/ramp-up automatically.
const formMap = deriveRecentFormFromYahooStats(
  { season: parsedSeason, recent: parsedSeason },
  { baselinePerGameByKey: { '478.p.5660': baselineMurray } }
);
const murrayForm = formMap['478.p.5660'];
assert.ok(murrayForm, 'derived live form entry for Murray');
assert.equal(murrayForm.lowSampleReturn, true, '6 GP flagged as low-sample injury return');
assert.equal(murrayForm.recentMinutes, 21);
assert.equal(murrayForm.baselineMinutes, 28);
assert.ok(murrayForm.recentValue < murrayForm.baselineValue - 1.5, 'composite 9-cat index dropped sharply vs preseason');
assert.ok(nbaNineCatPerGameIndex(parsedSeason.byKey['478.p.5352'].perGameStats) > nbaNineCatPerGameIndex(murraySeason.perGameStats) + 5);

// 5. End-to-end on real Game of Zones roster shape:
//    - Jokic no longer compresses Anthony Davis / Trey Murphy III into negative valZ
//    - Live cold Yahoo stats flip Dejounte Murray to SKIP_CAP_PRESERVE with concrete slump/ramp-up reasons!
//    - <= 0.65 SD contested threshold retains FG% and TO even when STL/REB/PTS are tighter!
const pool = loadSportPool('nba');
const gozProfile = {
  id: 'game-of-zones-dynasty',
  sport: 'nba',
  scoringMode: 'roto',
  maxGamesPlayed: 82,
  starters: { G: 3, F: 3, C: 1, UTIL: 3 },
};
const gozRoto = {
  fetchedAt: new Date().toISOString(),
  teams: [
    { id: 't1', name: 'Me', mine: true, values: { 'FG%': 0.4745, 'FT%': 0.8522, '3PM': 703, PTS: 6583, REB: 2113, AST: 1631, STL: 391, BLK: 241, TO: 820 } },
    { id: 't2', name: 'T2', values: { 'FG%': 0.4846, 'FT%': 0.8179, '3PM': 794, PTS: 7257, REB: 2153, AST: 1664, STL: 398, BLK: 257, TO: 715 } },
    { id: 't3', name: 'T3', values: { 'FG%': 0.4654, 'FT%': 0.8050, '3PM': 671, PTS: 6521, REB: 2095, AST: 1491, STL: 383, BLK: 226, TO: 852 } },
    { id: 't4', name: 'T4', values: { 'FG%': 0.4550, 'FT%': 0.7850, '3PM': 610, PTS: 6100, REB: 1920, AST: 1410, STL: 340, BLK: 190, TO: 890 } },
    { id: 't5', name: 'T5', values: { 'FG%': 0.4910, 'FT%': 0.8100, '3PM': 640, PTS: 6900, REB: 2310, AST: 1580, STL: 410, BLK: 290, TO: 870 } },
    { id: 't6', name: 'T6', values: { 'FG%': 0.4610, 'FT%': 0.7900, '3PM': 590, PTS: 5900, REB: 1850, AST: 1350, STL: 320, BLK: 175, TO: 910 } },
  ],
};
const gozRoster = [
  { player_key: '478.p.4612', name: 'Stephen Curry', pos: 'PG', team: 'GSW', roster_slot: 'G', injury_status: 'O' },
  { player_key: '478.p.6399', name: 'LaMelo Ball', pos: 'PG', team: 'CHA', roster_slot: 'G', injury_status: '' },
  { player_key: '478.p.6100', name: 'Trey Murphy III', pos: 'SF/PF', team: 'NOP', roster_slot: 'F', injury_status: '' },
  { player_key: '478.p.4244', name: 'Kevin Durant', pos: 'SF/PF', team: 'PHX', roster_slot: 'F', injury_status: '' },
  { player_key: '478.p.4725', name: 'Paul George', pos: 'SF/PF', team: 'PHI', roster_slot: 'F', injury_status: '' },
  { player_key: '478.p.5352', name: 'Nikola Jokić', pos: 'C', team: 'DEN', roster_slot: 'C', injury_status: '' },
  { player_key: '478.p.5007', name: 'Anthony Davis', pos: 'PF/C', team: 'LAL', roster_slot: 'Util', injury_status: '' },
  { player_key: '478.p.6422', name: 'Immanuel Quickley', pos: 'PG/SG', team: 'TOR', roster_slot: 'Util', injury_status: '' },
  { player_key: '478.p.6175', name: 'Tyler Herro', pos: 'PG/SG', team: 'MIA', roster_slot: 'Util', injury_status: '' },
  { player_key: '478.p.6020', name: 'Jaden McDaniels', pos: 'SF/PF', team: 'MIN', roster_slot: 'Util', injury_status: '' },
  { player_key: '478.p.5660', name: 'Dejounte Murray', pos: 'PG/SG', team: 'PHX', roster_slot: 'BN', injury_status: '' },
  { player_key: '478.p.6200', name: 'Davion Mitchell', pos: 'PG', team: 'MIA', roster_slot: 'BN', injury_status: '' },
];

const resWithLive = evaluateRotoRosterWorthiness({
  roster: gozRoster,
  profile: gozProfile,
  rotoCurrent: gozRoto,
  playerPool: pool,
  yahooRosterStats: { season: parsedSeason, recent: parsedSeason },
});

assert.ok(resWithLive.contestedCategories.some((c) => c.key === 'FG%'), '0.60 SD FG% retained as partial contested category');
assert.ok(resWithLive.contestedCategories.some((c) => c.key === 'TO'), '0.50 SD TO retained as partial contested category');
const jokicEval = resWithLive.evaluationsByKey['478.p.5352'];
assert.ok(jokicEval && jokicEval.overallValueZ < 3.0, `Jokic log-priority z-score avoids extreme +4.0 outlier skew (got ${jokicEval?.overallValueZ})`);
const adEval = resWithLive.evaluationsByKey['478.p.5007'];
assert.ok(adEval && adEval.overallValueZ >= 0, `Anthony Davis should not be compressed negative by Jokic (got ${adEval?.overallValueZ})`);
assert.ok(resWithLive.evaluationsByKey['478.p.4612'].overallValueZ > 0, 'Curry stays positive');
assert.ok(resWithLive.evaluationsByKey['478.p.6399'].overallValueZ > 0, 'LaMelo stays positive');
const murrayEval = resWithLive.evaluationsByKey['478.p.5660'];
assert.equal(murrayEval.verdict, 'SKIP_CAP_PRESERVE', `Slumping Dejounte Murray must evaluate to SKIP_CAP_PRESERVE (got ${murrayEval.verdict}, score=${murrayEval.score}/${murrayEval.threshold}, reasons=${JSON.stringify(murrayEval.reasons)})`);
assert.equal(murrayEval.slumpSignal.isSlumping, true);
assert.equal(murrayEval.slumpSignal.isRampUp, true);

// 6. Worker GET /api/inseason/roto-start-worthiness uses cached rosterStats:<lg> with 0 KV writes.
{
  const store = new Map([
    ['league:game-of-zones-dynasty', gozProfile],
    ['leagueSnapshot:game-of-zones-dynasty', { leagueId: 'game-of-zones-dynasty', roster: gozRoster, syncedAt: Date.now() }],
    ['rotoCurrent:game-of-zones-dynasty', gozRoto],
    [rosterStatsKey('game-of-zones-dynasty'), { leagueId: 'game-of-zones-dynasty', sport: 'nba', season: parsedSeason, recent: parsedSeason, fetchedAt: Date.now() }],
  ]);
  let puts = 0;
  const kv = {
    async get(k, opts) {
      const v = store.get(k);
      if (v === undefined) return null;
      return opts?.type === 'json' ? structuredClone(v) : JSON.stringify(v);
    },
    async put() { puts += 1; },
  };
  const r = await worker.fetch(
    new Request('https://example.test/api/inseason/roto-start-worthiness?league=game-of-zones-dynasty', {
      headers: { 'x-auth-token': 'secret' },
    }),
    { MOCKS: kv, AUTH_TOKEN: 'secret' }
  );
  assert.equal(r.status, 200);
  assert.equal(puts, 0, 'GET /api/inseason/roto-start-worthiness performs zero KV writes');
  const body = await r.json();
  assert.equal(body.provenance.hasLiveYahooStats, true);
  assert.equal(body.evaluationsByKey['478.p.5660'].verdict, 'SKIP_CAP_PRESERVE');
}

console.log('Yahoo live player stats parser, empirical-Bayes live blend, slump/ramp-up detection, log-priority z-score, and worker integration passed.');
