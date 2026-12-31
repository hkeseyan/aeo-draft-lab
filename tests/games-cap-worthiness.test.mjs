import assert from 'node:assert/strict';
import worker from '../worker.js';
import {
  deriveRecentFormFromHashtag,
  evaluateRotoRosterWorthiness,
} from '../games-cap-worthiness.js';
import { auditMultiDayLineups, auditSingleDayLineup } from '../lineup-audit.js';
import { loadSportPool } from '../roto-server.js';
import { buildNbaSeasonSnapshot, currentNbaSeason, nbaSeasonKey } from '../waiver-schedules.js';

const NOW = Date.parse('2026-12-30T20:00:00Z');
const NBA_POOL = loadSportPool('nba');

const GOZ_PROFILE = {
  id: 'game-of-zones-dynasty',
  name: 'Game of Zones Dynasty',
  sport: 'nba',
  platform: 'yahoo',
  scoringMode: 'roto',
  leagueType: 'dynasty',
  gamesCap: 82,
  maxGamesPlayed: 82,
  starters: { PG: 1, SG: 1, G: 1, SF: 1, PF: 1, F: 1, C: 2, UTIL: 2 },
};

// Real Game of Zones Dynasty (478.l.98050) standings shape where FG%, FT%,
// REB, STL, BLK, and TO are tight/contested.
const GOZ_ROTO_CURRENT = {
  fetchedAt: NOW - 300_000,
  teams: [
    {
      id: '478.l.98050.t.1',
      name: 'Ball Dont Lie',
      mine: true,
      values: {
        'FG%': 2140 / 4491,
        'FT%': 1105 / 1297,
        '3PM': 650,
        PTS: 6035,
        REB: 1916,
        AST: 1473,
        STL: 353,
        BLK: 219,
        TO: 744,
      },
    },
    {
      id: '478.l.98050.t.3',
      name: 'It’s Always Sunny in Philly',
      values: {
        'FG%': 2564 / 5291,
        'FT%': 1527 / 1917,
        '3PM': 575,
        PTS: 7230,
        REB: 2317,
        AST: 1630,
        STL: 393,
        BLK: 282,
        TO: 795,
      },
    },
    {
      id: '478.l.98050.t.4',
      name: 'Aspire LLC',
      values: {
        'FG%': 2366 / 5081,
        'FT%': 1305 / 1603,
        '3PM': 615,
        PTS: 6652,
        REB: 2233,
        AST: 1591,
        STL: 371,
        BLK: 175,
        TO: 813,
      },
    },
    {
      id: '478.l.98050.t.5',
      name: 'Xcho’s Team',
      values: {
        'FG%': 2047 / 4605,
        'FT%': 1029 / 1301,
        '3PM': 722,
        PTS: 5845,
        REB: 1865,
        AST: 1315,
        STL: 341,
        BLK: 203,
        TO: 766,
      },
    },
    {
      id: '478.l.98050.t.6',
      name: 'Jenna Jameson',
      values: {
        'FG%': 2010 / 4153,
        'FT%': 1066 / 1408,
        '3PM': 503,
        PTS: 5589,
        REB: 1907,
        AST: 1337,
        STL: 299,
        BLK: 241,
        TO: 643,
      },
    },
    {
      id: '478.l.98050.t.8',
      name: 'MambaMentality',
      values: {
        'FG%': 2138 / 4597,
        'FT%': 1155 / 1414,
        '3PM': 595,
        PTS: 6026,
        REB: 1915,
        AST: 1555,
        STL: 315,
        BLK: 192,
        TO: 816,
      },
    },
  ],
};

// Realistic 13-man Game of Zones roster: Curry is OUT at PG, Dejounte Murray on BN,
// plus Jarrett Allen (green contested-category fit) on BN for comparison.
const GOZ_ROSTER = [
  { player_key: '478.p.1', name: 'Stephen Curry', pos: 'PG', team: 'GSW', roster_slot: 'PG', injury_status: 'O' },
  { player_key: '478.p.2', name: 'Anthony Edwards', pos: 'SG', team: 'MIN', roster_slot: 'SG', injury_status: '' },
  { player_key: '478.p.3', name: 'Shai Gilgeous-Alexander', pos: 'PG', team: 'OKC', roster_slot: 'G', injury_status: '' },
  { player_key: '478.p.4', name: 'Jayson Tatum', pos: 'SF/PF', team: 'BOS', roster_slot: 'SF', injury_status: '' },
  { player_key: '478.p.5', name: 'Evan Mobley', pos: 'PF/C', team: 'CLE', roster_slot: 'PF', injury_status: '' },
  { player_key: '478.p.6', name: 'Scottie Barnes', pos: 'SF/PF', team: 'TOR', roster_slot: 'F', injury_status: '' },
  { player_key: '478.p.7', name: 'Nikola Jokic', pos: 'C', team: 'DEN', roster_slot: 'C', injury_status: '' },
  { player_key: '478.p.8', name: 'Chet Holmgren', pos: 'PF/C', team: 'OKC', roster_slot: 'C', injury_status: '' },
  { player_key: '478.p.9', name: 'Jalen Williams', pos: 'SG/SF', team: 'OKC', roster_slot: 'UTIL', injury_status: '' },
  { player_key: '478.p.10', name: 'Derrick White', pos: 'PG/SG', team: 'BOS', roster_slot: 'UTIL', injury_status: '' },
  { player_key: '478.p.11', name: 'Dejounte Murray', pos: 'PG/SG', team: 'NOP', roster_slot: 'BN', injury_status: '' },
  { player_key: '478.p.12', name: 'Jarrett Allen', pos: 'C', team: 'CLE', roster_slot: 'BN', injury_status: '' },
  { player_key: '478.p.13', name: 'Franz Wagner', pos: 'SF/PF', team: 'ORL', roster_slot: 'BN', injury_status: '' },
];

function makeDateList(startIso, count, stepDays = 2) {
  const out = [];
  const base = new Date(`${startIso}T12:00:00Z`);
  for (let i = 0; i < count; i++) {
    const d = new Date(base);
    d.setUTCDate(base.getUTCDate() + i * stepDays);
    out.push(d.toISOString().slice(0, 10));
  }
  return out;
}

// Scenario (a): Tight games cap + Curry O + Dejounte Murray on bench -> SKIP_CAP_PRESERVE,
// 0 ACTION_REQUIRED issues, transparent roto_cap_skip_recommended advisory with concrete reasons.
{
  // Full-season schedule (33 past dates + 49 remaining dates = 82 games per team).
  const fullSeasonDates = [...makeDateList('2026-10-22', 33, 2), ...makeDateList('2026-12-30', 49, 2)];
  const schedulesByTeam = Object.fromEntries(
    ['GSW', 'MIN', 'OKC', 'BOS', 'CLE', 'TOR', 'DEN', 'NOP', 'ORL'].map((t) => [t, fullSeasonDates])
  );

  // Also test with TO tightly contested so Dejounte hurts both FG% and TO!
  const rotoTightFgTo = {
    ...GOZ_ROTO_CURRENT,
    teams: GOZ_ROTO_CURRENT.teams.map((t) =>
      t.id === '478.l.98050.t.5' ? { ...t, values: { ...t.values, TO: 745 } } : t
    ),
  };

  const worthiness = evaluateRotoRosterWorthiness({
    roster: GOZ_ROSTER,
    profile: GOZ_PROFILE,
    rotoCurrent: rotoTightFgTo,
    schedulesByTeam,
    playerPool: NBA_POOL,
    now: NOW,
  });

  assert.equal(worthiness.leagueId, 'game-of-zones-dynasty');
  assert.equal(worthiness.sport, 'nba');
  assert.equal(worthiness.capSummary.capPressure, 'tight', `expected tight cap, got ${JSON.stringify(worthiness.capSummary)}`);
  assert.ok(worthiness.capSummary.capFillRatio >= 0.95);
  assert.ok(worthiness.contestedCategories.some((c) => c.key === 'FG%' && c.opportunity), 'FG% should be a top closest opportunity');
  assert.ok(worthiness.contestedCategories.some((c) => c.key === 'TO' && c.atRisk), '1-turnover cushion should be in mostAtRisk');
  assert.ok(worthiness.contestedCategories.some((c) => c.key === 'REB' && c.atRisk), '1-rebound cushion should be in mostAtRisk');

  const murray = worthiness.evaluationsByKey['478.p.11'];
  assert.ok(murray, 'Dejounte Murray evaluation present');
  assert.equal(murray.verdict, 'SKIP_CAP_PRESERVE');
  assert.equal(murray.capPressure, 'tight');
  assert.ok(murray.hurtsCategories.includes('FG%'), `expected FG% in hurtsCategories, got ${JSON.stringify(murray.hurtsCategories)}`);
  assert.ok(murray.score < murray.threshold);
  assert.ok(murray.reasons.some((r) => /tight cap/i.test(r)));
  assert.ok(murray.reasons.some((r) => /hurts contested/i.test(r)));

  // Wire into auditSingleDayLineup (NO manual intentionalBench needed!).
  // Only Curry is OUT at PG; only Dejounte Murray is a PG-eligible playing bench player.
  const single = auditSingleDayLineup({
    date: '2026-12-30',
    roster: GOZ_ROSTER,
    playingTeams: ['GSW', 'MIN', 'OKC', 'BOS', 'CLE', 'TOR', 'DEN', 'NOP', 'ORL'],
    profile: GOZ_PROFILE,
    startWorthiness: worthiness,
  });
  assert.equal(single.issues.length, 0, `expected 0 ACTION_REQUIRED issues, got ${JSON.stringify(single.issues)}`);
  const skipAdv = single.advisories.find((a) => a.code === 'roto_cap_skip_recommended');
  assert.ok(skipAdv, 'must emit transparent roto_cap_skip_recommended advisory');
  assert.equal(skipAdv.slot, 'PG');
  assert.equal(skipAdv.starter.name, 'Stephen Curry');
  assert.equal(skipAdv.skippedPlayer.name, 'Dejounte Murray');
  assert.match(skipAdv.message, /Skipping Dejounte Murray for PG Stephen Curry \(O\) to preserve games cap/);
  assert.match(skipAdv.message, /tight cap \(\d+% covered\)/);

  // Also works through auditMultiDayLineups!
  const multi = auditMultiDayLineups({
    rostersByDate: { '2026-12-30': GOZ_ROSTER },
    schedulesByDate: { '2026-12-30': ['GSW', 'MIN', 'OKC', 'BOS', 'CLE', 'TOR', 'DEN', 'NOP', 'ORL'] },
    profile: GOZ_PROFILE,
    startWorthiness: worthiness,
    now: NOW,
  });
  assert.equal(multi.issues.length, 0);
  assert.ok(multi.advisories.some((a) => a.code === 'roto_cap_skip_recommended'));

  // Multiple skipped bench options on the same date collapse into ONE grouped advisory.
  const multiBenchSkip = auditSingleDayLineup({
    date: '2026-12-31',
    roster: [
      { player_key: '478.p.1', name: 'Stephen Curry', pos: 'PG', team: 'GSW', roster_slot: 'G', injury_status: 'O' },
      { player_key: '478.p.4', name: 'Jayson Tatum', pos: 'SF/PF', team: 'BOS', roster_slot: 'F', injury_status: 'O' },
      { player_key: '478.p.11', name: 'Dejounte Murray', pos: 'PG/SG', team: 'NOP', roster_slot: 'BN', injury_status: '' },
      { player_key: '478.p.13', name: 'Franz Wagner', pos: 'SF/PF', team: 'ORL', roster_slot: 'BN', injury_status: '' },
    ],
    playingTeams: ['GSW', 'BOS', 'NOP', 'ORL'],
    profile: GOZ_PROFILE,
    startWorthiness: {
      evaluationsByKey: {
        '478.p.11': { verdict: 'SKIP_CAP_PRESERVE', reasons: ['tight cap (120% covered)', 'hurts contested FG%'] },
        '478.p.13': { verdict: 'SKIP_CAP_PRESERVE', reasons: ['tight cap (120% covered)', 'wait-and-see tier'] },
      },
      evaluationsByName: {},
    },
  });
  const groupedSkips = multiBenchSkip.advisories.filter((a) => a.code === 'roto_cap_skip_recommended');
  assert.equal(groupedSkips.length, 1, 'multiple skipped bench players on one date collapse into 1 grouped advisory');
  assert.equal(groupedSkips[0].skippedPlayers.length, 2);
  assert.match(groupedSkips[0].message, /Skipping 2 bench option\(s\).*Dejounte Murray.*Franz Wagner/);
}

// Scenario (b): Same tight cap + strong contested-category starter on bench
// (Jarrett Allen, green CategoryFit) when C starter is OUT -> START_WORTHY, fires ACTION_REQUIRED!
{
  const fullSeasonDates = [...makeDateList('2026-10-22', 33, 2), ...makeDateList('2026-12-30', 49, 2)];
  const schedulesByTeam = Object.fromEntries(
    ['GSW', 'MIN', 'OKC', 'BOS', 'CLE', 'TOR', 'DEN', 'NOP', 'ORL'].map((t) => [t, fullSeasonDates])
  );
  // Chet Holmgren is OUT at C; Jarrett Allen (green FG%/REB/BLK fit) is on BN!
  const rosterWithCenterOut = GOZ_ROSTER.map((p) => {
    if (p.player_key === '478.p.1') return { ...p, injury_status: '' };
    if (p.player_key === '478.p.8') return { ...p, injury_status: 'O' };
    return p;
  });

  const worthiness = evaluateRotoRosterWorthiness({
    roster: rosterWithCenterOut,
    profile: GOZ_PROFILE,
    rotoCurrent: GOZ_ROTO_CURRENT,
    schedulesByTeam,
    playerPool: NBA_POOL,
    now: NOW,
  });

  const allen = worthiness.evaluationsByKey['478.p.12'];
  assert.equal(allen.tier, 'green');
  assert.equal(allen.verdict, 'START_WORTHY');
  assert.ok(allen.helpsCategories.includes('FG%') || allen.helpsCategories.includes('REB'));

  const audit = auditSingleDayLineup({
    date: '2026-12-30',
    roster: rosterWithCenterOut,
    playingTeams: ['GSW', 'MIN', 'OKC', 'BOS', 'CLE', 'TOR', 'DEN', 'NOP', 'ORL'],
    profile: GOZ_PROFILE,
    startWorthiness: worthiness,
  });
  const inj = audit.issues.find((i) => i.code === 'injured_starter_with_replacement');
  assert.ok(inj, 'strong contested-category bench starter must still trigger ACTION_REQUIRED');
  assert.equal(inj.starter.name, 'Chet Holmgren');
  assert.equal(inj.replacements[0].name, 'Jarrett Allen');
  assert.equal(inj.replacements[0].worthiness.verdict, 'START_WORTHY');
  assert.equal(inj.replacements[0].worthiness.tier, 'green');
}

// Scenario (c): Trailing games-cap pace (surplus games left) -> relaxes threshold
// so a moderate bench player flips from SKIP_CAP_PRESERVE (tight) to START_WORTHY (surplus).
{
  // Build a custom pool with a moderate bench guard who is mildly negative under tight cap
  // but well worth starting when the team is trailing pace with surplus games remaining.
  const tightDates = [...makeDateList('2026-10-22', 33, 2), ...makeDateList('2026-12-30', 49, 2)];
  const surplusDates = makeDateList('2026-12-30', 45, 2); // 0 past dates vs 82-game cap => ~55% fill (surplus!)
  const teams = ['GSW', 'MIN', 'OKC', 'BOS', 'CLE', 'TOR', 'DEN', 'NOP', 'ORL', 'SAC'];
  const tightSched = Object.fromEntries(teams.map((t) => [t, tightDates]));
  const surplusSched = Object.fromEntries(teams.map((t) => [t, surplusDates]));

  // Franz Wagner (SF/PF, moderate fit/value on this stacked roster) on BN.
  const wTight = evaluateRotoRosterWorthiness({
    roster: GOZ_ROSTER,
    profile: GOZ_PROFILE,
    rotoCurrent: GOZ_ROTO_CURRENT,
    schedulesByTeam: tightSched,
    playerPool: NBA_POOL,
    now: NOW,
  });
  const wSurplus = evaluateRotoRosterWorthiness({
    roster: GOZ_ROSTER,
    profile: GOZ_PROFILE,
    rotoCurrent: GOZ_ROTO_CURRENT,
    schedulesByTeam: surplusSched,
    playerPool: NBA_POOL,
    now: NOW,
  });

  assert.equal(wTight.capSummary.capPressure, 'tight');
  assert.equal(wSurplus.capSummary.capPressure, 'surplus');
  assert.ok(wSurplus.capSummary.capFillRatio < 0.85);

  const franzTight = wTight.evaluationsByKey['478.p.13'];
  const franzSurplus = wSurplus.evaluationsByKey['478.p.13'];
  assert.ok(franzSurplus.threshold < franzTight.threshold, 'surplus cap must relax threshold');
  assert.equal(franzTight.verdict, 'SKIP_CAP_PRESERVE');
  assert.equal(franzSurplus.verdict, 'START_WORTHY');
}

// Scenario (d): Slump penalty (recentFormByPlayer cold slump & minutes ramp-up)
// tips a borderline bench player from START_WORTHY to SKIP_CAP_PRESERVE.
// Also verifies optional opinionsDoc + deriveRecentFormFromHashtag.
{
  const fullSeasonDates = [...makeDateList('2026-10-22', 33, 2), ...makeDateList('2026-12-30', 49, 2)];
  const schedulesByTeam = Object.fromEntries(
    ['GSW', 'MIN', 'OKC', 'BOS', 'CLE', 'TOR', 'DEN', 'NOP', 'ORL'].map((t) => [t, fullSeasonDates])
  );

  // Jarrett Allen is START_WORTHY at baseline under tight cap.
  const baseline = evaluateRotoRosterWorthiness({
    roster: GOZ_ROSTER,
    profile: GOZ_PROFILE,
    rotoCurrent: GOZ_ROTO_CURRENT,
    schedulesByTeam,
    playerPool: NBA_POOL,
    now: NOW,
  });
  assert.equal(baseline.evaluationsByKey['478.p.12'].verdict, 'START_WORTHY');

  // Now put Jarrett Allen in a severe cold slump + post-injury minutes ramp-up!
  const withSlump = evaluateRotoRosterWorthiness({
    roster: GOZ_ROSTER,
    profile: GOZ_PROFILE,
    rotoCurrent: GOZ_ROTO_CURRENT,
    schedulesByTeam,
    playerPool: NBA_POOL,
    recentFormByPlayer: {
      'Jarrett Allen': {
        recentRank: 185,
        baselineRank: 55,
        recentMinutes: 17,
        baselineMinutes: 31,
      },
    },
    now: NOW,
  });
  const allenSlump = withSlump.evaluationsByKey['478.p.12'];
  assert.equal(allenSlump.slumpSignal.isSlumping, true);
  assert.equal(allenSlump.slumpSignal.isRampUp, true);
  assert.ok(allenSlump.score < baseline.evaluationsByKey['478.p.12'].score);
  assert.equal(allenSlump.verdict, 'SKIP_CAP_PRESERVE');
  assert.ok(allenSlump.reasons.some((r) => /minutes ramp-up/i.test(r)));

  // Opinions check: avoid opinion lowers score even without manual intentionalBench.
  const withAvoidOpinion = evaluateRotoRosterWorthiness({
    roster: GOZ_ROSTER,
    profile: GOZ_PROFILE,
    rotoCurrent: GOZ_ROTO_CURRENT,
    schedulesByTeam,
    playerPool: NBA_POOL,
    opinionsDoc: {
      sport: 'nba',
      records: {
        'jarrett allen::dynasty::general': {
          player: 'Jarrett Allen',
          scope: 'dynasty',
          teamContext: 'general',
          stance: 'avoid',
          confidence: 'high',
          reasoning: 'Wait-and-see post-injury ramp-up.',
          updatedAt: NOW,
        },
      },
    },
    now: NOW,
  });
  assert.ok(
    withAvoidOpinion.evaluationsByKey['478.p.12'].score < baseline.evaluationsByKey['478.p.12'].score,
    'avoid opinion should lower start-worthiness score'
  );
  assert.equal(withAvoidOpinion.evaluationsByKey['478.p.12'].stashSignal.opinionStance, 'avoid');

  // Hashtag snapshot form derivation helper.
  const mkRows = (modifier = 1) =>
    Array.from({ length: 12 }, (_, i) => ({
      name: i === 0 ? 'Dejounte Murray' : `Player ${i}`,
      gp: 20,
      min: (i === 0 ? 32 * modifier : 30) * 20,
      pts: (i === 0 ? 22 * modifier : 12 + i) * 20,
      reb: (i === 0 ? 6.5 * modifier : 5 + (i % 4)) * 20,
      ast: (i === 0 ? 7.5 * modifier : 4 + (i % 3)) * 20,
      stl: (i === 0 ? 1.8 * modifier : 1.2) * 20,
      blk: 0.6 * 20,
      tpm: (i === 0 ? 2.2 * modifier : 1.8) * 20,
      to: (i === 0 ? 2.0 / modifier : 2.2) * 20,
      fgm: (i === 0 ? 7.8 * modifier : 6.2) * 20,
      fga: 14 * 20,
      ftm: 3.5 * 20,
      fta: 4.2 * 20,
    }));
  const derived = deriveRecentFormFromHashtag({ rows: mkRows(1) }, { rows: mkRows(0.65) });
  assert.ok(derived && derived['dejounte murray']);
  assert.ok(derived['dejounte murray'].recentRank > derived['dejounte murray'].baselineRank);
  assert.ok(derived['dejounte murray'].recentMinutes < derived['dejounte murray'].baselineMinutes);
}

// Scenario (e): Missing rotoCurrent AND unmatched player -> UNCERTAIN (fail-closed:
// STILL fires ACTION_REQUIRED, never silently hides a start!).
{
  const missingRoto = evaluateRotoRosterWorthiness({
    roster: GOZ_ROSTER,
    profile: GOZ_PROFILE,
    rotoCurrent: null,
    playerPool: NBA_POOL,
    now: NOW,
  });
  assert.equal(missingRoto.evaluationsByKey['478.p.11'].verdict, 'UNCERTAIN');
  const auditMissingRoto = auditSingleDayLineup({
    date: '2026-12-30',
    roster: GOZ_ROSTER,
    playingTeams: ['GSW', 'MIN', 'OKC', 'BOS', 'CLE', 'TOR', 'DEN', 'NOP', 'ORL'],
    profile: GOZ_PROFILE,
    startWorthiness: missingRoto,
  });
  assert.ok(
    auditMissingRoto.issues.some((i) => i.code === 'injured_starter_with_replacement' && i.replacements.some((r) => r.name === 'Dejounte Murray')),
    'missing rotoCurrent must fail closed and still fire ACTION_REQUIRED'
  );

  // Unmatched rookie/unknown bench guard with valid rotoCurrent -> UNCERTAIN (still fires ACTION_REQUIRED!).
  const rosterWithUnknown = [
    ...GOZ_ROSTER.filter((p) => p.player_key !== '478.p.11'),
    { player_key: '478.p.999', name: 'Mystery Rookie Guard', pos: 'PG', team: 'NOP', roster_slot: 'BN', injury_status: '' },
  ];
  const withUnknown = evaluateRotoRosterWorthiness({
    roster: rosterWithUnknown,
    profile: GOZ_PROFILE,
    rotoCurrent: GOZ_ROTO_CURRENT,
    playerPool: NBA_POOL,
    now: NOW,
  });
  assert.equal(withUnknown.evaluationsByKey['478.p.999'].verdict, 'UNCERTAIN');
  assert.match(withUnknown.evaluationsByKey['478.p.999'].reasons[0], /not matched/i);
  const auditUnknown = auditSingleDayLineup({
    date: '2026-12-30',
    roster: rosterWithUnknown,
    playingTeams: ['GSW', 'MIN', 'OKC', 'BOS', 'CLE', 'TOR', 'DEN', 'NOP', 'ORL'],
    profile: GOZ_PROFILE,
    startWorthiness: withUnknown,
  });
  const injUnknown = auditUnknown.issues.find((i) => i.code === 'injured_starter_with_replacement');
  assert.ok(injUnknown && injUnknown.replacements.some((r) => r.name === 'Mystery Rookie Guard'));
  assert.equal(injUnknown.replacements.find((r) => r.name === 'Mystery Rookie Guard').worthiness.verdict, 'UNCERTAIN');
}

// Scenario (f): Worker GET /api/inseason/roto-start-worthiness auth (401/403/200)
// + ZERO KV writes + end-to-end runLineupAudit auto-skipping Dejounte Murray.
{
  function makeKv(initial = {}) {
    const store = new Map(Object.entries(initial).map(([k, v]) => [k, JSON.stringify(v)]));
    let puts = 0;
    return {
      get puts() { return puts; },
      async get(k, opts) {
        if (!store.has(k)) return null;
        const raw = store.get(k);
        return opts?.type === 'json' ? JSON.parse(raw) : raw;
      },
      async put(k, v) { puts += 1; store.set(k, v); },
      async delete(k) { store.delete(k); },
      async list({ prefix = '' } = {}) {
        return { keys: [...store.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })) };
      },
    };
  }

  async function signTestSession(secret, uid) {
    const b64url = (str) => btoa(str).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const exp = Date.now() + 86400 * 1000;
    const body = `${b64url(uid)}.${exp}`;
    const key = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(secret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign']
    );
    const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body));
    const hex = [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
    return `${body}.${hex}`;
  }

  const SECRET = 'worthiness-test-secret';
  const nbaSeason = currentNbaSeason(new Date());
  const todayPt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Los_Angeles',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
  const shiftIso = (iso, d) => {
    const dt = new Date(`${iso}T12:00:00Z`);
    dt.setUTCDate(dt.getUTCDate() + d);
    return dt.toISOString().slice(0, 10);
  };
  const pastStart = shiftIso(todayPt, -66);
  const fullDates = [...makeDateList(pastStart, 33, 2), ...makeDateList(todayPt, 49, 2)];
  const nbaSeasonSnap = buildNbaSeasonSnapshot(
    fullDates.flatMap((d, i) => [
      { provider: 'balldontlie', id: `g-${i}-1`, season: nbaSeason, away: 'GSW', home: 'MIN', tipoff: `${d}T23:00:00Z`, dateHint: d, status: 'scheduled' },
      { provider: 'balldontlie', id: `g-${i}-2`, season: nbaSeason, away: 'OKC', home: 'BOS', tipoff: `${d}T23:15:00Z`, dateHint: d, status: 'scheduled' },
      { provider: 'balldontlie', id: `g-${i}-3`, season: nbaSeason, away: 'CLE', home: 'TOR', tipoff: `${d}T23:30:00Z`, dateHint: d, status: 'scheduled' },
      { provider: 'balldontlie', id: `g-${i}-4`, season: nbaSeason, away: 'DEN', home: 'NOP', tipoff: `${d}T23:45:00Z`, dateHint: d, status: 'scheduled' },
      { provider: 'balldontlie', id: `g-${i}-5`, season: nbaSeason, away: 'ORL', home: 'LAL', tipoff: `${d}T23:50:00Z`, dateHint: d, status: 'scheduled' },
    ]),
    { season: nbaSeason, fetchedAt: Date.now() }
  );

  const kv = makeKv({
    'user:admin-1': { id: 'admin-1', email: 'admin@example.test', name: 'Admin', admin: true },
    'user:viewer-2': { id: 'viewer-2', email: 'viewer@example.test', name: 'Viewer', admin: false },
    'league:game-of-zones-dynasty': GOZ_PROFILE,
    'leagueSnapshot:game-of-zones-dynasty': {
      leagueId: 'game-of-zones-dynasty',
      leagueName: 'Game of Zones Dynasty',
      syncedAt: Date.now() - 60_000,
      myTeam: { key: '478.l.98050.t.1', name: 'Ball Dont Lie' },
      roster: GOZ_ROSTER,
      sourceStatus: { yahoo: { ok: true, syncedAt: Date.now() - 60_000, yahooLeagueKey: '478.l.98050' } },
    },
    'rotoCurrent:game-of-zones-dynasty': GOZ_ROTO_CURRENT,
    [nbaSeasonKey(nbaSeason)]: nbaSeasonSnap,
  });
  const env = {
    MOCKS: kv,
    GOOGLE_CLIENT_ID: 'gid',
    GOOGLE_CLIENT_SECRET: 'gsec',
    SESSION_SECRET: SECRET,
  };

  // 401 unauthenticated
  const unauthRes = await worker.fetch(
    new Request('https://example.test/api/inseason/roto-start-worthiness?league=game-of-zones-dynasty'),
    env
  );
  assert.equal(unauthRes.status, 401);

  // 403 non-admin
  const viewerCookie = `aeo_session=${encodeURIComponent(await signTestSession(SECRET, 'viewer-2'))}`;
  const nonAdminRes = await worker.fetch(
    new Request('https://example.test/api/inseason/roto-start-worthiness?league=game-of-zones-dynasty', {
      headers: { Cookie: viewerCookie },
    }),
    env
  );
  assert.equal(nonAdminRes.status, 403);

  // 405 POST rejected
  const adminCookie = `aeo_session=${encodeURIComponent(await signTestSession(SECRET, 'admin-1'))}`;
  const postRes = await worker.fetch(
    new Request('https://example.test/api/inseason/roto-start-worthiness?league=game-of-zones-dynasty', {
      method: 'POST',
      headers: { Cookie: adminCookie },
    }),
    env
  );
  assert.equal(postRes.status, 405);

  // 200 admin read-only + ZERO KV writes!
  const okRes = await worker.fetch(
    new Request('https://example.test/api/inseason/roto-start-worthiness?league=game-of-zones-dynasty', {
      headers: { Cookie: adminCookie },
    }),
    env
  );
  assert.equal(okRes.status, 200);
  const body = await okRes.json();
  assert.equal(body.provenance.readOnly, true);
  assert.equal(body.provenance.hasRotoCurrent, true);
  assert.equal(body.provenance.hasSchedule, true);
  assert.equal(body.capSummary.capPressure, 'tight');
  assert.equal(body.evaluationsByKey['478.p.11'].verdict, 'SKIP_CAP_PRESERVE');
  assert.equal(body.evaluationsByKey['478.p.12'].verdict, 'START_WORTHY');
  assert.equal(kv.puts, 0, 'read-only roto-start-worthiness endpoint must perform zero KV writes');

  // End-to-end runLineupAudit via GET /api/inseason/coverage?league=game-of-zones-dynasty&runAudit=1:
  // Curry is O at PG, Dejounte Murray plays on BN -> automatic engine skips Murray with 0 ACTION_REQUIRED issues!
  const yahooRosterPayload = {
    fantasy_content: {
      team: [
        [{ team_key: '478.l.98050.t.1' }],
        {
          roster: {
            0: {
              players: Object.fromEntries(
                GOZ_ROSTER.map((r, idx) => [
                  String(idx),
                  {
                    player: [
                      [
                        { player_key: r.player_key },
                        { name: { full: r.name } },
                        { display_position: r.pos },
                        { editorial_team_abbr: r.team },
                        { status: r.injury_status || '' },
                      ],
                      { selected_position: [{ position: r.roster_slot }] },
                    ],
                  },
                ])
              ),
            },
          },
        },
      ],
    },
  };
  const d0 = todayPt;
  const d1 = shiftIso(todayPt, 1);
  const d2 = shiftIso(todayPt, 2);
  const auditDates = [...new Set([...fullDates, d0, d1, d2])].sort();
  const auditSeasonSnap = buildNbaSeasonSnapshot(
    auditDates.flatMap((d, i) => [
      { provider: 'balldontlie', id: `a-${i}-1`, season: nbaSeason, away: 'GSW', home: 'MIN', tipoff: `${d}T23:00:00Z`, dateHint: d, status: 'scheduled' },
      { provider: 'balldontlie', id: `a-${i}-2`, season: nbaSeason, away: 'OKC', home: 'BOS', tipoff: `${d}T23:15:00Z`, dateHint: d, status: 'scheduled' },
      { provider: 'balldontlie', id: `a-${i}-3`, season: nbaSeason, away: 'CLE', home: 'TOR', tipoff: `${d}T23:30:00Z`, dateHint: d, status: 'scheduled' },
      { provider: 'balldontlie', id: `a-${i}-4`, season: nbaSeason, away: 'DEN', home: 'NOP', tipoff: `${d}T23:45:00Z`, dateHint: d, status: 'scheduled' },
      { provider: 'balldontlie', id: `a-${i}-5`, season: nbaSeason, away: 'ORL', home: 'LAL', tipoff: `${d}T23:50:00Z`, dateHint: d, status: 'scheduled' },
    ]),
    { season: nbaSeason, fetchedAt: Date.now() }
  );
  const kvAudit = makeKv({
    'yahooAuth:default': { access_token: 'tok', expires_at: Date.now() + 3600_000 },
    'league:game-of-zones-dynasty': { ...GOZ_PROFILE, yahooLeagueKey: '478.l.98050', yahooLeagueId: '98050', irSlots: 0 },
    'leagueSnapshot:game-of-zones-dynasty': {
      leagueId: 'game-of-zones-dynasty',
      leagueName: 'Game of Zones Dynasty',
      syncedAt: Date.now() - 60_000,
      myTeam: { key: '478.l.98050.t.1', name: 'Ball Dont Lie' },
      roster: GOZ_ROSTER,
      available: [{ player_key: '478.p.99', name: 'FA Guy', pos: 'PG' }],
      coverage: { roster: 'yahoo', available: 'yahoo' },
      freshness: {
        roster: { current: true, source: 'yahoo', syncedAt: Date.now() - 60_000 },
        available: { current: true, source: 'yahoo', syncedAt: Date.now() - 60_000 },
      },
      sourceStatus: { yahoo: { ok: true, syncedAt: Date.now() - 60_000, yahooLeagueKey: '478.l.98050' } },
    },
    'leagueSettingsSnapshot:game-of-zones-dynasty': {
      leagueId: 'game-of-zones-dynasty',
      checkedAt: Date.now() - 60_000,
      hash: 'h1',
      summary: { rules: { scoring_type: 'roto', max_games_played: '82' }, rosterPositions: [], ilSlots: [], ilEligibility: {} },
      unacknowledgedChanges: [],
      changeHistory: [],
    },
    'irCheck:game-of-zones-dynasty': { result: 'clear', open: {}, unverified: [], checkedAt: Date.now() - 60_000 },
    'rotoCurrent:game-of-zones-dynasty': GOZ_ROTO_CURRENT,
    [nbaSeasonKey(nbaSeason)]: auditSeasonSnap,
  });
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.includes('/league/478.l.98050/transactions')) {
      return new Response(JSON.stringify({ fantasy_content: { league: [{}, { transactions: {} }] } }), { status: 200 });
    }
    if (u.includes('/team/478.l.98050.t.1/roster;date=')) {
      return new Response(JSON.stringify(yahooRosterPayload), { status: 200 });
    }
    throw new Error('Unexpected fetch in games-cap-worthiness test: ' + u);
  };
  try {
    const covRes = await worker.fetch(
      new Request('https://example.test/api/inseason/coverage?league=game-of-zones-dynasty&runAudit=1', {
        headers: { 'x-auth-token': 'secret' },
      }),
      { MOCKS: kvAudit, AUTH_TOKEN: 'secret' }
    );
    assert.equal(covRes.status, 200);
    const covEntry = await covRes.json();
    assert.equal(covEntry.issues.length, 0, `expected 0 ACTION_REQUIRED issues via auto-skip, got ${JSON.stringify(covEntry.issues)}`);
    assert.equal(covEntry.status, 'VERIFIED_SAFE', `expected VERIFIED_SAFE, got ${covEntry.status}: ${JSON.stringify(covEntry.uncertainty)}`);
    assert.ok(
      covEntry.advisories.some((a) => a.code === 'roto_cap_skip_recommended' && a.message.includes('Dejounte Murray') && a.message.includes('Stephen Curry')),
      'coverage entry must surface transparent roto_cap_skip_recommended advisory'
    );
  } finally {
    globalThis.fetch = origFetch;
  }
}

console.log('Games-Cap Start-Worthiness Engine: tight cap auto-skip, green starter alert, cap surplus relaxation, slump/ramp-up penalty, fail-closed UNCERTAIN, and read-only worker API passed.');
