import assert from 'node:assert/strict';
import worker from '../worker.js';
import {
  auditFantraxWeeklyLineup,
  extractFantraxSettingsSummary,
  fantraxScoringWeekDates,
  normalizeFantraxRosterSnapshot,
} from '../fantrax-inseason.js';
import { COVERAGE_STATUS } from '../coverage-ledger.js';

const NOW = Date.parse('2027-01-01T18:00:00Z'); // Fri 2027-01-01 10:00 AM PT -> Next week Mon 2027-01-04..Sun 2027-01-10

// 0. Fantrax scoring-week calculation: Fri Jan 1 -> Next week (Mon Jan 4 – Sun Jan 10); Mon Jan 4 -> This week.
{
  const friWeek = fantraxScoringWeekDates(NOW);
  assert.equal(friWeek.start, '2027-01-04');
  assert.equal(friWeek.end, '2027-01-10');
  assert.equal(friWeek.isNextWeek, true);
  assert.match(friWeek.label, /Next week \(Mon 2027-01-04 – Sun 2027-01-10\)/);

  const monWeek = fantraxScoringWeekDates(Date.parse('2027-01-04T18:00:00Z'));
  assert.equal(monWeek.start, '2027-01-04');
  assert.equal(monWeek.end, '2027-01-10');
  assert.equal(monWeek.isNextWeek, false);
  assert.match(monWeek.label, /This week \(Mon 2027-01-04 – Sun 2027-01-10\)/);
}

const leagueInfo = {
  leagueName: 'TRAX50 Classic Draft (76)',
  draftType: 'SNAKE_DRAFT',
  rosterInfo: {
    maxTotalPlayers: 16,
    positionConstraints: {
      F: { maxActive: 2 },
      D: { maxActive: 1 },
      G: { maxActive: 1 },
      Res: { maxActive: 4 },
    },
  },
  teamInfo: {
    t8: { name: 'Tkachuk Norris', shortName: 'TN' },
    t2: { name: 'Other Squad', shortName: 'OS' },
  },
  playerInfo: {
    p1: { eligiblePos: 'C,F' },
    p2: { eligiblePos: 'LW,F' },
    p3: { eligiblePos: 'D' },
    p4: { eligiblePos: 'G' },
    p5: { eligiblePos: 'RW,F' },
    p6: { eligiblePos: 'D' },
  },
};

const playerIdsRaw = {
  p1: { fantraxId: 'p1', name: 'McDavid, Connor', position: 'C', team: 'EDM' },
  p2: { fantraxId: 'p2', name: 'Tkachuk, Matthew', position: 'LW', team: 'FLA' },
  p3: { fantraxId: 'p3', name: 'Makar, Cale', position: 'D', team: 'COL' },
  p4: { fantraxId: 'p4', name: 'Shesterkin, Igor', position: 'G', team: 'NYR' },
  p5: { fantraxId: 'p5', name: 'Pastrnak, David', position: 'RW', team: 'BOS' },
  p6: { fantraxId: 'p6', name: 'Fox, Adam', position: 'D', team: 'NYR' },
};

const teamRosters = {
  period: 12,
  rosters: {
    t8: {
      teamName: 'Tkachuk Norris',
      rosterItems: [
        { id: 'p1', position: 'F', status: 'ACTIVE' },
        { id: 'p2', position: 'F', status: 'ACTIVE', injuryStatus: 'OUT' },
        { id: 'p3', position: 'D', status: 'ACTIVE' },
        { id: 'p4', position: 'G', status: 'ACTIVE', injuryStatus: 'DTD' },
        { id: 'p5', position: 'F', status: 'RESERVE' },
        { id: 'p6', position: 'D', status: 'RESERVE' },
      ],
    },
  },
};

const nhlSchedules = {
  EDM: ['2027-01-04', '2027-01-06', '2027-01-08'],
  FLA: ['2027-01-05', '2027-01-07'],
  COL: [], // 0 games next week!
  NYR: ['2027-01-04', '2027-01-06', '2027-01-09'],
  BOS: ['2027-01-05', '2027-01-07', '2027-01-10'],
};

// 1. Settings extraction & roster normalization ("Last, First" flipping + slot mapping).
{
  const summary = extractFantraxSettingsSummary(leagueInfo, 'nhl');
  assert.deepEqual(summary.rosterPositions, { F: '2', D: '1', G: '1' });
  assert.equal(summary.rules.best_ball, 'false');

  const snap = normalizeFantraxRosterSnapshot({
    leagueId: 'trax50-classic-draft-76',
    fantraxLeagueId: 'bdd8aa7jmtjj0e84',
    leagueInfo,
    teamRosters,
    playerIdsRaw,
    meOwner: 'Tkachuk Norris',
    sport: 'nhl',
    now: NOW,
  });
  assert.equal(snap.sourceStatus.fantrax.ok, true);
  assert.equal(snap.myTeam.name, 'Tkachuk Norris');
  assert.equal(snap.roster.find((p) => p.player_key === 'p1').name, 'Connor McDavid');
  assert.equal(snap.roster.find((p) => p.player_key === 'p5').roster_slot, 'BN');

  // 2. Weekly pre-lock audit catches OUT starter AND 0-game weekly starter, while staying quiet on DTD alone.
  const audit = auditFantraxWeeklyLineup({
    snapshot: snap,
    schedulesByTeam: nhlSchedules,
    profile: {
      sport: 'nhl',
      starters: { F: 2, D: 1, G: 1 },
      lineupLock: 'Player-specific; 5 minutes before each team first game of the Monday period.',
    },
    now: NOW,
  });
  assert.equal(audit.complete, true);
  assert.equal(audit.days, 7);
  assert.ok(audit.issues.some((i) => i.code === 'injured_starter_weekly' && i.starter.name === 'Matthew Tkachuk'), 'OUT starter flagged with bench option');
  assert.ok(audit.issues.some((i) => i.code === 'zero_game_starter_weekly' && i.starter.name === 'Cale Makar'), '0-game weekly starter flagged when bench D plays');
  assert.ok(!audit.issues.some((i) => i.starter?.name === 'Igor Shesterkin'), 'DTD alone never triggers alert');
  assert.match(audit.nextLockLabel, /Monday period/);
  assert.equal(audit.weeklySchedule.start, '2027-01-04');
  assert.equal(audit.weeklySchedule.players.length, 6, 'weeklySchedule includes both starters and bench players');
  const benchPastrnak = audit.weeklySchedule.players.find((p) => p.name === 'David Pastrnak');
  assert.equal(benchPastrnak.isStarter, false);
  assert.equal(benchPastrnak.posGroup, 'F');
  assert.equal(benchPastrnak.gamesInWindow, 3);
}

// 3. Empty starter slot detection + Best Ball quiet pass + fail-closed owner / error handling.
{
  const missingStarterRosters = {
    period: 12,
    rosters: {
      t8: {
        teamName: 'Tkachuk Norris',
        rosterItems: [
          { id: 'p1', position: 'F', status: 'ACTIVE' }, // only 1 of 2 F filled
          { id: 'p3', position: 'D', status: 'ACTIVE' },
          { id: 'p4', position: 'G', status: 'ACTIVE' },
          { id: 'p5', position: 'F', status: 'RESERVE' },
        ],
      },
    },
  };
  const snapEmpty = normalizeFantraxRosterSnapshot({
    leagueId: 'trax50-classic-draft-76',
    fantraxLeagueId: 'bdd8aa7jmtjj0e84',
    leagueInfo,
    teamRosters: missingStarterRosters,
    playerIdsRaw,
    meOwner: 'Tkachuk Norris',
    sport: 'nhl',
    now: NOW,
  });
  const auditEmpty = auditFantraxWeeklyLineup({
    snapshot: snapEmpty,
    schedulesByTeam: { ...nhlSchedules, COL: ['2027-01-06'] },
    profile: { sport: 'nhl', starters: { F: 2, D: 1, G: 1 } },
    now: NOW,
  });
  assert.ok(auditEmpty.issues.some((i) => i.code === 'empty_starter_slot' && i.slot === 'F'));

  const auditBb = auditFantraxWeeklyLineup({
    snapshot: snapEmpty,
    schedulesByTeam: nhlSchedules,
    profile: { sport: 'nba', leagueType: 'bestball' },
    now: NOW,
  });
  assert.equal(auditBb.issues.length, 0, 'Best Ball league never emits swap alerts');
  assert.equal(auditBb.advisories[0].code, 'fantrax_best_ball');

  const badOwner = normalizeFantraxRosterSnapshot({
    leagueId: 'trax50-nba-classic-12',
    fantraxLeagueId: 'igipngyxmuhscxf5',
    leagueInfo,
    teamRosters,
    playerIdsRaw,
    meOwner: 'Me',
    sport: 'nba',
    now: NOW,
  });
  assert.equal(badOwner.sourceStatus.fantrax.ok, false);
  assert.match(badOwner.sourceStatus.fantrax.error, /Configure exact Fantrax team name/);

  const fxErr = normalizeFantraxRosterSnapshot({
    leagueId: 'trax50-classic-draft-76',
    fantraxLeagueId: 'bad',
    leagueInfo: { error: { code: 'INVALID_LEAGUE_ID', message: 'League not found' } },
    teamRosters: {},
    meOwner: 'Tkachuk Norris',
    sport: 'nhl',
    now: NOW,
  });
  assert.equal(fxErr.sourceStatus.fantrax.ok, false);
  assert.match(fxErr.sourceStatus.fantrax.error, /League not found/);
}

// 4. Worker route integration: /api/inseason/coverage?league=...&runAudit=1
//    - Missing API key fails closed with ERROR and 0 outbound network calls.
//    - Valid API key syncs Fantrax roster + cached NBA schedule -> ACTION_REQUIRED on OUT starter, honest PARTIAL when clean.
function makeKv(initial = {}) {
  const store = new Map(Object.entries(initial).map(([k, v]) => [k, JSON.stringify(v)]));
  return {
    async get(k, opts) {
      if (!store.has(k)) return null;
      const raw = store.get(k);
      return opts?.type === 'json' ? JSON.parse(raw) : raw;
    },
    async put(k, v) { store.set(k, v); },
    async delete(k) { store.delete(k); },
    async list({ prefix = '' } = {}) {
      return { keys: [...store.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })) };
    },
  };
}

const origFetch = globalThis.fetch;
try {
  // 4a. Missing API key -> fail-closed ERROR with zero fetch calls.
  globalThis.fetch = async (url) => { throw new Error('Should not fetch without Fantrax key: ' + url); };
  const kvNoKey = makeKv({
    'league:trax50-classic-draft-76': {
      id: 'trax50-classic-draft-76',
      name: 'TRAX50 Classic Draft (76)',
      sport: 'nhl',
      platform: 'fantrax',
      fantraxLeagueId: 'bdd8aa7jmtjj0e84',
      meOwner: 'Tkachuk Norris',
      starters: { F: 2, D: 1, G: 1 },
    },
  });
  const noKeyRes = await worker.fetch(
    new Request('https://example.test/api/inseason/coverage?league=trax50-classic-draft-76&runAudit=1', {
      headers: { 'x-auth-token': 'secret' },
    }),
    { MOCKS: kvNoKey, AUTH_TOKEN: 'secret' }
  );
  assert.equal(noKeyRes.status, 200);
  const noKeyEntry = await noKeyRes.json();
  assert.equal(noKeyEntry.platform, 'fantrax');
  assert.equal(noKeyEntry.status, COVERAGE_STATUS.ERROR);
  assert.ok(noKeyEntry.issues.some((i) => /No Fantrax API key/i.test(i.message)));

  // 4b. Live NBA Fantrax sync with cached NBA season schedule + approved per-league KV key.
  let cleanRoster = false;
  globalThis.fetch = async (url) => {
    const u = String(url);
    assert.match(u, /apiKey=fx-secret-key/);
    if (u.includes('getLeagueInfo')) {
      return new Response(JSON.stringify({
        leagueName: 'TRAX50 NBA Roto',
        rosterInfo: { maxTotalPlayers: 16, positionConstraints: { G: { maxActive: 1 }, F: { maxActive: 1 }, Res: { maxActive: 2 } } },
        teamInfo: { t6: { name: 'Hov Hoops' } },
        playerInfo: { b1: { eligiblePos: 'PG,G' }, b2: { eligiblePos: 'SF,F' }, b3: { eligiblePos: 'SG,G' } },
      }), { status: 200 });
    }
    if (u.includes('getTeamRosters')) {
      return new Response(JSON.stringify({
        period: 11,
        rosters: {
          t6: {
            teamName: 'Hov Hoops',
            rosterItems: [
              { id: 'b1', position: 'G', status: 'ACTIVE', injuryStatus: cleanRoster ? '' : 'OUT' },
              { id: 'b2', position: 'F', status: 'ACTIVE' },
              { id: 'b3', position: 'G', status: 'RESERVE' },
            ],
          },
        },
      }), { status: 200 });
    }
    if (u.includes('getPlayerIds')) {
      return new Response(JSON.stringify({
        b1: { fantraxId: 'b1', name: 'Curry, Stephen', position: 'PG', team: 'GS' },
        b2: { fantraxId: 'b2', name: 'Tatum, Jayson', position: 'SF', team: 'BOS' },
        b3: { fantraxId: 'b3', name: 'White, Derrick', position: 'SG', team: 'BOS' },
      }), { status: 200 });
    }
    throw new Error('Unexpected fetch: ' + u);
  };

  const activeWeek = fantraxScoringWeekDates(Date.now());
  const kvLive = makeKv({
    'fantraxAuth:igipngyxmuhscxf5': { apiKey: 'fx-secret-key' },
    'nba:schedule:v2:season:2026': {
      teams: {
        GSW: [activeWeek.start, activeWeek.end],
        BOS: [activeWeek.start, activeWeek.end],
      },
    },
    'league:trax50-nba-classic-12': {
      id: 'trax50-nba-classic-12',
      name: 'TRAX50 Classic Draft (12) — NBA Roto',
      sport: 'nba',
      platform: 'fantrax',
      fantraxLeagueId: 'igipngyxmuhscxf5',
      meOwner: 'Hov Hoops',
      lineupPeriod: 'weekly',
      lineupLock: 'Weekly Monday periods; whole lineup locks 5 min before first NBA game.',
      starters: { G: 1, F: 1 },
    },
  });

  const resOut = await worker.fetch(
    new Request('https://example.test/api/inseason/coverage?league=trax50-nba-classic-12&runAudit=1', {
      headers: { 'x-auth-token': 'secret' },
    }),
    { MOCKS: kvLive, AUTH_TOKEN: 'secret' }
  );
  assert.equal(resOut.status, 200);
  const entryOut = await resOut.json();
  assert.equal(entryOut.platform, 'fantrax');
  assert.equal(entryOut.status, COVERAGE_STATUS.ACTION_REQUIRED);
  assert.ok(entryOut.issues.some((i) => i.code === 'injured_starter_weekly' && /Stephen Curry/i.test(i.message)));
  assert.match(entryOut.locks.nextLockLabel, /Monday periods/);

  cleanRoster = true;
  const resClean = await worker.fetch(
    new Request('https://example.test/api/inseason/coverage?league=trax50-nba-classic-12&runAudit=1', {
      headers: { 'x-auth-token': 'secret' },
    }),
    { MOCKS: kvLive, AUTH_TOKEN: 'secret' }
  );
  assert.equal(resClean.status, 200);
  const entryClean = await resClean.json();
  assert.equal(entryClean.issues.length, 0);
  assert.equal(entryClean.status, COVERAGE_STATUS.PARTIAL, 'stays honestly PARTIAL while Fantrax transactions/pool remain unscanned');
  assert.ok(entryClean.uncertainty.some((u) => /Fantrax free-agent pool and transaction diff/i.test(u)));
  assert.equal(entryClean.weeklyGames.length, 2, 'weekly starter games summary exposed on coverage entry');

  // 4c. Live NHL Fantrax sync passes Mon–Sun scoring week `days` array to NHL schedule API AND cross-references
  //     live Yahoo injuryLog statuses when Fantrax getTeamRosters omits injuryStatus.
  const nhlDays = fantraxScoringWeekDates(Date.now()).dates;
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.includes('api-web.nhle.com/v1/schedule/')) {
      return new Response(JSON.stringify({
        gameWeek: nhlDays.map((date) => ({
          date,
          games: [
            { gameType: 2, awayTeam: { abbrev: 'EDM' }, homeTeam: { abbrev: 'BOS' } },
            { gameType: 2, awayTeam: { abbrev: 'NYR' }, homeTeam: { abbrev: 'MTL' } },
            { gameType: 2, awayTeam: { abbrev: 'DET' }, homeTeam: { abbrev: 'TBL' } },
            { gameType: 2, awayTeam: { abbrev: 'MIN' }, homeTeam: { abbrev: 'LAK' } },
            { gameType: 2, awayTeam: { abbrev: 'VGK' }, homeTeam: { abbrev: 'NYI' } },
          ],
        })),
      }), { status: 200 });
    }
    if (u.includes('getLeagueInfo')) return new Response(JSON.stringify(leagueInfo), { status: 200 });
    if (u.includes('getTeamRosters')) {
      return new Response(JSON.stringify({
        period: 14,
        rosters: {
          t8: {
            teamName: 'Tkachuk Norris',
            rosterItems: [
              { id: 'p1', position: 'F', status: 'ACTIVE' },
              { id: 'p2', position: 'F', status: 'ACTIVE' }, // Fantrax omits injuryStatus; injuryLog supplies OUT!
              { id: 'p3', position: 'D', status: 'ACTIVE' }, // COL absent from 10-team full NHL slate -> 0 games!
              { id: 'p4', position: 'G', status: 'ACTIVE' },
              { id: 'p5', position: 'F', status: 'RESERVE' },
              { id: 'p6', position: 'D', status: 'RESERVE' },
            ],
          },
        },
      }), { status: 200 });
    }
    if (u.includes('getPlayerIds')) return new Response(JSON.stringify(playerIdsRaw), { status: 200 });
    throw new Error('Unexpected fetch: ' + u);
  };

  const kvNhl = makeKv({
    'fantraxAuth:bdd8aa7jmtjj0e84': { apiKey: 'fx-nhl-key' },
    'injuryLog': {
      sports: {
        nhl: {
          readAt: NOW,
          players: {
            '465.p.2': { name: 'Matthew Tkachuk', team: 'FLA', status: 'OUT' },
          },
        },
      },
    },
    'league:trax50-classic-draft-76': {
      id: 'trax50-classic-draft-76',
      name: 'TRAX50 Classic Draft (76)',
      sport: 'nhl',
      platform: 'fantrax',
      fantraxLeagueId: 'bdd8aa7jmtjj0e84',
      meOwner: 'Tkachuk Norris',
      lineupPeriod: 'weekly',
      starters: { F: 2, D: 1, G: 1 },
    },
  });

  const resNhl = await worker.fetch(
    new Request('https://example.test/api/inseason/coverage?league=trax50-classic-draft-76&runAudit=1', {
      headers: { 'x-auth-token': 'secret' },
    }),
    { MOCKS: kvNhl, AUTH_TOKEN: 'secret' }
  );
  assert.equal(resNhl.status, 200);
  const entryNhl = await resNhl.json();
  assert.equal(entryNhl.lineupHorizonChecked.complete, true, 'NHL 7-day schedule resolved completely');
  assert.equal(entryNhl.status, COVERAGE_STATUS.ACTION_REQUIRED);
  assert.ok(entryNhl.issues.some((i) => i.code === 'injured_starter_weekly' && /Matthew Tkachuk/i.test(i.message)), 'Yahoo injuryLog cross-ref catches OUT Fantrax starter');
  assert.ok(entryNhl.issues.some((i) => i.code === 'zero_game_starter_weekly' && /Cale Makar/i.test(i.message)), '0-game NHL bye-week starter caught on full slate');
} finally {
  globalThis.fetch = origFetch;
}

console.log('Fantrax in-season weekly-lock coverage: normalization, OUT/empty/0-game checks, Best Ball quiet pass, fail-closed missing key, and worker route passed.');
