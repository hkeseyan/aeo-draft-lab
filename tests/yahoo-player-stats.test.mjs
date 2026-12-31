import assert from 'node:assert/strict';
import worker from '../worker.js';
import {
  blendLivePerGameStats,
  deriveRecentFormFromYahooStats,
  mergeYahooStatBuckets,
  nbaNineCatPerGameIndex,
  nhlPerGameIndex,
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

// 7. NHL skater & goalie Yahoo batched player_stats payload parsing (stat_ids + statCategories display names).
const sampleNhlSeasonPayload = {
  fantasy_content: {
    league: [
      { league_key: '476.l.141304' },
      {
        players: {
          '0': {
            player: [
              [{ player_key: '476.p.6743' }, { name: { full: 'Connor McDavid' } }, { display_position: 'C' }],
              {
                player_stats: {
                  stats: [
                    { stat: { stat_id: '0', value: '30' } },
                    { stat: { stat_id: '1', value: '18' } },
                    { stat: { stat_id: '2', value: '30' } },
                    { stat: { stat_id: '4', value: '12' } },
                    { stat: { stat_id: '5', value: '10' } },
                    { stat: { stat_id: '8', value: '18' } },
                    { stat: { stat_id: '14', value: '120' } },
                    { stat: { stat_id: '31', value: '24' } },
                    { stat: { stat_id: '32', value: '15' } },
                    { stat: { stat_id: '19', value: '-' } },
                    { stat: { stat_id: '25', value: '-' } },
                    { stat: { stat_id: '99', value: '660' } }, // custom TOI mapped via statCategories
                  ],
                },
              },
            ],
          },
          '1': {
            player: [
              [{ player_key: '476.p.7521' }, { name: { full: 'Cold Skater' } }, { display_position: 'LW/RW' }],
              {
                player_stats: {
                  stats: [
                    { stat: { stat_id: '0', value: '6' } },
                    { stat: { stat_id: '1', value: '0' } },
                    { stat: { stat_id: '2', value: '1' } },
                    { stat: { stat_id: '4', value: '-5' } },
                    { stat: { stat_id: '5', value: '2' } },
                    { stat: { stat_id: '8', value: '0' } },
                    { stat: { stat_id: '14', value: '8' } },
                    { stat: { stat_id: '31', value: '4' } },
                    { stat: { stat_id: '32', value: '2' } },
                    { stat: { stat_id: '99', value: '72:00' } }, // 12 min/game ramp-up TOI
                  ],
                },
              },
            ],
          },
          '2': {
            player: [
              [{ player_key: '476.p.5999' }, { name: { full: 'Igor Shesterkin' } }, { display_position: 'G' }],
              {
                player_stats: {
                  stats: [
                    { stat: { stat_id: '0', value: '25' } },
                    { stat: { stat_id: '19', value: '16' } },
                    { stat: { stat_id: '22', value: '55' } },
                    { stat: { stat_id: '23', value: '2.20' } },
                    { stat: { stat_id: '24', value: '725' } },
                    { stat: { stat_id: '25', value: '670' } },
                    { stat: { stat_id: '26', value: '.924' } },
                    { stat: { stat_id: '27', value: '3' } },
                  ],
                },
              },
            ],
          },
          '3': {
            player: [
              [{ player_key: '476.p.6888' }, { name: { full: 'Slumping Goalie' } }, { display_position: 'G' }],
              {
                player_stats: {
                  stats: [
                    { stat: { stat_id: '0', value: '8' } },
                    { stat: { stat_id: '19', value: '2' } },
                    { stat: { stat_id: '22', value: '32' } },
                    { stat: { stat_id: '23', value: '4.00' } },
                    { stat: { stat_id: '24', value: '216' } },
                    { stat: { stat_id: '25', value: '184' } },
                    { stat: { stat_id: '26', value: '.852' } },
                    { stat: { stat_id: '27', value: '0' } },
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

const nhlStatCategories = [{ statId: '99', displayName: 'TOI' }];
const parsedNhl = parseYahooPlayerStatsPayload(sampleNhlSeasonPayload, {
  sport: 'nhl',
  statCategories: nhlStatCategories,
});
assert.equal(parsedNhl.count, 4);

const mcdavid = parsedNhl.byKey['476.p.6743'];
assert.equal(mcdavid.gp, 30);
assert.equal(mcdavid.mpg, 22);
assert.equal(mcdavid.perGameStats.g, 0.6);
assert.equal(mcdavid.perGameStats.a, 1);
assert.equal(mcdavid.perGameStats.pm, 0.4);
assert.equal(mcdavid.perGameStats.pim, 0.333);
assert.equal(mcdavid.perGameStats.ppp, 0.6);
assert.equal(mcdavid.perGameStats.sog, 4);
assert.equal(mcdavid.perGameStats.hit, 0.8);
assert.equal(mcdavid.perGameStats.blk, 0.5);
assert.equal(mcdavid.perGameStats._shotsAgainst, undefined, 'skater must not emit goalie ratio fields');
assert.equal(mcdavid.perGameStats._gaaNumerator, undefined, 'skater must not emit goalie GAA fields');

const shesterkin = parsedNhl.byKey['476.p.5999'];
assert.equal(shesterkin.gp, 25);
assert.equal(shesterkin.totals.gaa, 2.2);
assert.equal(shesterkin.totals.svPct, 0.924);
assert.equal(shesterkin.perGameStats.w, 0.64);
assert.equal(shesterkin.perGameStats.ga, 2.2);
assert.equal(shesterkin.perGameStats.sa, 29);
assert.equal(shesterkin.perGameStats.sv, 26.8);
assert.equal(shesterkin.perGameStats.sho, 0.12);
assert.equal(shesterkin.perGameStats._shotsAgainst, 29, 'goalie emits SportConfig/CategoryFit _shotsAgainst');
assert.equal(shesterkin.perGameStats._gaaNumerator, 2.2, 'goalie emits SportConfig/CategoryFit _gaaNumerator');
assert.equal(shesterkin.perGameStats._gaaExposure, 1, 'goalie emits SportConfig/CategoryFit _gaaExposure');

// 8. NHL empirical-Bayes live stat blending for skaters & goalies.
const baselineColdSkater = { g: 0.38, a: 0.52, pm: 0.15, ppp: 0.30, sog: 2.9, hit: 1.0, blk: 0.6 };
const coldSkaterRow = parsedNhl.byKey['476.p.7521'];
const blendedSkater = blendLivePerGameStats(baselineColdSkater, coldSkaterRow, coldSkaterRow);
assert.ok(blendedSkater.perGameStats.g < baselineColdSkater.g - 0.15, 'cold NHL skater live stats pull goals/game down');
assert.ok(blendedSkater.perGameStats.sog < baselineColdSkater.sog - 0.6, 'cold NHL skater live stats pull SOG/game down');

const baselineGoalie = { w: 0.58, ga: 2.4, sa: 28.5, sv: 26.1, sho: 0.08, _shotsAgainst: 28.5, _gaaNumerator: 2.4, _gaaExposure: 1 };
const slumpingGoalieRow = parsedNhl.byKey['476.p.6888'];
const blendedGoalie = blendLivePerGameStats(baselineGoalie, slumpingGoalieRow, slumpingGoalieRow);
assert.ok(blendedGoalie.perGameStats._gaaNumerator > 3.1, 'slumping NHL goalie pulls blended GAA up');
assert.ok(
  blendedGoalie.perGameStats.sv / blendedGoalie.perGameStats._shotsAgainst < 0.89,
  'slumping NHL goalie pulls blended SV% down'
);
assert.equal(blendedGoalie.perGameStats._gaaExposure, 1);

// 9. NHL composite index & auto-detected NHL recent-vs-baseline slump detection.
assert.ok(
  nhlPerGameIndex(mcdavid.perGameStats) > nhlPerGameIndex(coldSkaterRow.perGameStats) + 5,
  'McDavid skater index far exceeds cold skater index'
);
assert.ok(
  nhlPerGameIndex(shesterkin.perGameStats) > nhlPerGameIndex(slumpingGoalieRow.perGameStats) + 4,
  'Shesterkin goalie index far exceeds slumping goalie index'
);

// Auto-detects `sport: 'nhl'` from yahooRosterStats.sport without passing explicit option.
const nhlFormAuto = deriveRecentFormFromYahooStats(
  { sport: 'nhl', season: parsedNhl, recent: parsedNhl },
  {
    baselinePerGameByKey: {
      '476.p.7521': baselineColdSkater,
      '476.p.6888': baselineGoalie,
    },
  }
);
const coldSkaterForm = nhlFormAuto['476.p.7521'];
assert.ok(coldSkaterForm, 'derived NHL skater form entry');
assert.equal(coldSkaterForm.lowSampleReturn, true, '6 GP skater flagged as low-sample return');
assert.equal(coldSkaterForm.recentMinutes, 12);
assert.equal(coldSkaterForm.baselineMinutes, 18, 'NHL low-sample TOI compares against 18-min starter baseline');
assert.ok(coldSkaterForm.recentValue < coldSkaterForm.baselineValue - 1.5, 'cold NHL skater composite index dropped sharply');

const slumpingGoalieForm = nhlFormAuto['476.p.6888'];
assert.ok(slumpingGoalieForm, 'derived NHL goalie form entry');
assert.ok(slumpingGoalieForm.recentValue < slumpingGoalieForm.baselineValue - 1.5, 'slumping NHL goalie composite index dropped sharply');

// Explicit sport: 'nhl' works even when yahooRosterStats omits `sport`.
const nhlFormExplicit = deriveRecentFormFromYahooStats(
  { season: parsedNhl, recent: parsedNhl },
  { sport: 'nhl', baselinePerGameByKey: { '476.p.6888': baselineGoalie } }
);
assert.equal(nhlFormExplicit['476.p.6888'].recentValue, slumpingGoalieForm.recentValue);

// 10. End-to-end NHL roto start-worthiness with live Yahoo NHL stats (skaters + goalies).
{
  const nhlPool = loadSportPool('nhl');
  const nhlProfile = {
    id: 'nhl-roto-test',
    sport: 'nhl',
    scoringMode: 'roto',
    maxGamesPlayed: 82,
    starters: { C: 2, LW: 2, RW: 2, D: 2, G: 2 },
  };
  const nhlRoto = {
    fetchedAt: new Date().toISOString(),
    teams: [
      { id: 't1', name: 'Me', mine: true, values: { G: 110, A: 185, '+/-': 12, PPP: 95, SOG: 980, BLK: 420, W: 28, GAA: 2.65, 'SV%': 0.908, SHO: 3 } },
      { id: 't2', name: 'T2', values: { G: 115, A: 192, '+/-': 18, PPP: 100, SOG: 1020, BLK: 430, W: 30, GAA: 2.55, 'SV%': 0.912, SHO: 4 } },
      { id: 't3', name: 'T3', values: { G: 106, A: 179, '+/-': 6, PPP: 90, SOG: 950, BLK: 410, W: 26, GAA: 2.75, 'SV%': 0.904, SHO: 2 } },
      { id: 't4', name: 'T4', values: { G: 95, A: 160, '+/-': -5, PPP: 78, SOG: 880, BLK: 380, W: 22, GAA: 2.95, 'SV%': 0.896, SHO: 1 } },
    ],
  };
  const topSkaters = nhlPool.filter((p) => p.pos !== 'G').slice(0, 9);
  const topGoalies = nhlPool.filter((p) => p.pos === 'G').slice(0, 3);
  const nhlRoster = [
    ...topSkaters.map((p, i) => ({
      player_key: `476.p.${100 + i}`,
      name: p.name,
      pos: p.pos,
      team: p.team,
      roster_slot: i < 8 ? p.pos : 'BN',
    })),
    ...topGoalies.map((p, i) => ({
      player_key: `476.p.${200 + i}`,
      name: p.name,
      pos: 'G',
      team: p.team,
      roster_slot: i < 2 ? 'G' : 'BN',
    })),
  ];
  // Put the 3rd bench goalie (476.p.202) into a live Yahoo NHL slump.
  const benchGoalieName = topGoalies[2].name;
  const benchGoaliePayload = {
    fantasy_content: {
      league: [
        { league_key: '476.l.141304' },
        {
          players: {
            '0': {
              player: [
                [{ player_key: '476.p.202' }, { name: { full: benchGoalieName } }, { display_position: 'G' }],
                {
                  player_stats: {
                    stats: [
                      { stat: { stat_id: '0', value: '8' } },
                      { stat: { stat_id: '19', value: '1' } },
                      { stat: { stat_id: '22', value: '34' } },
                      { stat: { stat_id: '23', value: '4.25' } },
                      { stat: { stat_id: '24', value: '210' } },
                      { stat: { stat_id: '25', value: '176' } },
                      { stat: { stat_id: '26', value: '.838' } },
                      { stat: { stat_id: '27', value: '0' } },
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
  const benchGoalieParsed = parseYahooPlayerStatsPayload(benchGoaliePayload, { sport: 'nhl' });
  const nhlWorth = evaluateRotoRosterWorthiness({
    roster: nhlRoster,
    profile: nhlProfile,
    rotoCurrent: nhlRoto,
    playerPool: nhlPool,
    yahooRosterStats: { sport: 'nhl', season: benchGoalieParsed, recent: benchGoalieParsed },
  });
  const bgEval = nhlWorth.evaluationsByKey['476.p.202'];
  assert.ok(bgEval, 'NHL bench goalie evaluated');
  assert.equal(bgEval.slumpSignal.isSlumping, true, 'live NHL goalie slump detected end-to-end');
  assert.equal(bgEval.verdict, 'SKIP_CAP_PRESERVE', `slumping NHL bench goalie should skip cap (got ${bgEval.verdict}, score=${bgEval.score}/${bgEval.threshold})`);
}

// 11. Yahoo average_season fallback & mergeYahooStatBuckets derive exact GP when league-scoped totals omit stat_id "0".
{
  const totalsNoGp = parseYahooPlayerStatsPayload({
    fantasy_content: {
      players: {
        '0': {
          player: [
            [{ player_key: '478.p.5660' }, { name: { full: 'Dejounte Murray' } }],
            {
              player_stats: {
                stats: [
                  { stat: { stat_id: '9004003', value: '48/118' } },
                  { stat: { stat_id: '9007006', value: '17/20' } },
                  { stat: { stat_id: '10', value: '11' } },
                  { stat: { stat_id: '12', value: '124' } },
                  { stat: { stat_id: '15', value: '31' } },
                  { stat: { stat_id: '16', value: '34' } },
                  { stat: { stat_id: '17', value: '11' } },
                  { stat: { stat_id: '18', value: '0' } },
                  { stat: { stat_id: '19', value: '26' } },
                ],
              },
            },
          ],
        },
      },
    },
  }, { sport: 'nba' });
  assert.equal(totalsNoGp.byKey['478.p.5660'].gp, 0);

  const avgPayload = parseYahooPlayerStatsPayload({
    fantasy_content: {
      players: {
        '0': {
          player: [
            [{ player_key: '478.p.5660' }, { name: { full: 'Dejounte Murray' } }],
            {
              player_stats: {
                stats: [
                  { stat: { stat_id: '9004003', value: '4.8/11.8' } },
                  { stat: { stat_id: '9007006', value: '1.7/2.0' } },
                  { stat: { stat_id: '10', value: '1.1' } },
                  { stat: { stat_id: '12', value: '12.4' } },
                  { stat: { stat_id: '15', value: '3.1' } },
                  { stat: { stat_id: '16', value: '3.4' } },
                  { stat: { stat_id: '17', value: '1.1' } },
                  { stat: { stat_id: '18', value: '0' } },
                  { stat: { stat_id: '19', value: '2.6' } },
                ],
              },
            },
          ],
        },
      },
    },
  }, { sport: 'nba', isAverage: true });
  assert.equal(avgPayload.byKey['478.p.5660'].perGameStats.pts, 12.4);

  const merged = mergeYahooStatBuckets(totalsNoGp, avgPayload);
  assert.equal(merged.byKey['478.p.5660'].gp, 10, 'exact GP derived from totals/avg (124 / 12.4 = 10)');
  assert.equal(merged.byKey['478.p.5660'].perGameStats.pts, 12.4);
  assert.equal(merged.byKey['478.p.5660'].perGameStats.to, 2.6);
}

console.log('Yahoo live player stats parser (NBA & NHL), empirical-Bayes live blend, slump/ramp-up detection, log-priority z-score, and worker integration passed.');
