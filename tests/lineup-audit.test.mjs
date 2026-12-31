import assert from 'node:assert/strict';
import worker from '../worker.js';
import {
  auditMultiDayLineups,
  auditSingleDayLineup,
  expectedStarterCounts,
  lineupAuditContentHash,
  normalizeSlotKey,
  normalizeTeamCode,
  slotAcceptsPlayer,
  starterCountsFromSettings,
} from '../lineup-audit.js';
import { COVERAGE_STATUS } from '../coverage-ledger.js';
import { buildNbaSeasonSnapshot, currentNbaSeason, nbaSeasonKey } from '../waiver-schedules.js';

const NOW = Date.parse('2026-12-26T22:00:00Z');
const NBA_PROFILE = {
  id: 'yahoo-exhibit-10',
  name: 'Exhibit 10',
  sport: 'nba',
  platform: 'yahoo',
  scoringMode: 'categories',
  leagueType: 'redraft',
  irSlots: 2,
  starters: { PG: 1, SG: 1, G: 1, C: 1, UTIL: 1 },
};
const NHL_PROFILE = {
  id: 'yahoo-prize-cat-3175',
  name: 'Yahoo Prize H2H-Cat 3175',
  sport: 'nhl',
  platform: 'yahoo',
  scoringMode: 'categories',
  leagueType: 'redraft',
  irSlots: 2,
  starters: { C: 1, D: 1, G: 1 },
};
const NFL_PROFILE = {
  id: 'fantastic-auction',
  name: 'Fantastic Auction',
  sport: 'nfl',
  platform: 'yahoo',
  scoringMode: 'points',
  leagueType: 'keeper',
  irSlots: 2,
  starters: { QB: 1, RB: 1, WR: 1, FLEX: 1 },
};

// 1. Team-code normalization & composite slot eligibility across NBA, NHL, NFL.
assert.equal(normalizeTeamCode('GS', 'nba'), 'GSW');
assert.equal(normalizeTeamCode('NO', 'nba'), 'NOP');
assert.equal(normalizeTeamCode('PHO', 'nba'), 'PHX');
assert.equal(normalizeTeamCode('LA', 'nhl'), 'LAK');
assert.equal(normalizeTeamCode('TB', 'nhl'), 'TBL');
assert.equal(slotAcceptsPlayer('G', { pos: 'PG/SG' }, 'nba'), true);
assert.equal(slotAcceptsPlayer('UTIL', { pos: 'C' }, 'nba'), true);
assert.equal(slotAcceptsPlayer('F', { pos: 'LW' }, 'nhl'), true);
assert.equal(slotAcceptsPlayer('UTIL', { pos: 'G' }, 'nhl'), false, 'goalie cannot fill NHL skater UTIL');
assert.equal(slotAcceptsPlayer('FLEX', { pos: 'WR' }, 'nfl'), true);
assert.equal(slotAcceptsPlayer('FLEX', { pos: 'QB' }, 'nfl'), false);

// 2. Clean 3-day NBA lineup + deliberate healthy player in IL + Questionable starter -> zero false positives.
const cleanNbaRoster = [
  { player_key: 'p1', name: 'Guard One', pos: 'PG', team: 'GS', roster_slot: 'PG', injury_status: '' },
  { player_key: 'p2', name: 'Guard Two', pos: 'SG', team: 'BOS', roster_slot: 'SG', injury_status: 'Q' },
  { player_key: 'p3', name: 'Combo Guard', pos: 'PG/SG', team: 'DEN', roster_slot: 'G', injury_status: '' },
  { player_key: 'p4', name: 'Center One', pos: 'C', team: 'LAL', roster_slot: 'C', injury_status: '' },
  { player_key: 'p5', name: 'Flex Wing', pos: 'SF/PF', team: 'OKC', roster_slot: 'UTIL', injury_status: '' },
  { player_key: 'p6', name: 'Bench Injured', pos: 'PF', team: 'GSW', roster_slot: 'BN', injury_status: 'OUT' },
  { player_key: 'p7', name: 'Deliberate IL Stash', pos: 'C', team: 'BOS', roster_slot: 'IL', injury_status: '' },
];
const cleanAudit = auditMultiDayLineups({
  rostersByDate: { '2026-12-26': cleanNbaRoster, '2026-12-27': cleanNbaRoster, '2026-12-28': cleanNbaRoster },
  schedulesByDate: {
    '2026-12-26': ['GSW', 'BOS', 'DEN', 'LAL', 'OKC'],
    '2026-12-27': ['GSW', 'BOS', 'DEN', 'LAL', 'OKC'],
    '2026-12-28': ['GSW', 'BOS', 'DEN', 'LAL', 'OKC'],
  },
  profile: NBA_PROFILE,
  now: NOW,
});
assert.equal(cleanAudit.complete, true);
assert.equal(cleanAudit.days, 3);
assert.equal(cleanAudit.issues.length, 0, 'Q starter, already-benched OUT player, and deliberate IL stash emit zero false alerts');
assert.equal(cleanAudit.uncertainty.length, 0);

// 3. Empty starter slot + idle starter + OUT starter with playing bench -> all caught cleanly.
const brokenDay = auditSingleDayLineup({
  date: '2026-12-27',
  roster: [
    // PG slot intentionally missing (open!)
    { player_key: 'p2', name: 'Out Guard', pos: 'SG', team: 'BOS', roster_slot: 'SG', injury_status: 'O' },
    { player_key: 'p3', name: 'Idle Guard', pos: 'PG', team: 'MIA', roster_slot: 'G', injury_status: '' },
    { player_key: 'p4', name: 'Center One', pos: 'C', team: 'LAL', roster_slot: 'C', injury_status: '' },
    { player_key: 'p5', name: 'Flex Wing', pos: 'SF', team: 'OKC', roster_slot: 'UTIL', injury_status: '' },
    { player_key: 'p8', name: 'Healthy Bench Guard', pos: 'PG/SG', team: 'DEN', roster_slot: 'BN', injury_status: '' },
  ],
  playingTeams: ['BOS', 'LAL', 'OKC', 'DEN'], // MIA is off
  profile: NBA_PROFILE,
});
assert.ok(brokenDay.issues.some((i) => i.code === 'empty_starter_slot' && i.slot === 'PG'));
const outIssue = brokenDay.issues.find((i) => i.code === 'injured_starter_with_replacement');
assert.ok(outIssue && outIssue.nuance === 'nba_out_check_return');
const idleIssues = brokenDay.issues.filter((i) => i.code === 'idle_starter_with_playing_bench');
assert.equal(idleIssues.length, 1, 'idle starters are grouped into one concise issue per date');
assert.equal(idleIssues[0].slot, 'G');
assert.equal(idleIssues[0].benchPlayers.length, 1);
assert.equal(idleIssues[0].idleStarters.length, 1);

// 3b. Multiple idle starters (Exhibit 10 Dec 28 shape: 2 playing BN vs 6 idle starters) emit ONE grouped issue.
const sixIdleDay = auditSingleDayLineup({
  date: '2026-12-28',
  roster: [
    { player_key: 's1', name: 'Jake LaRavia', pos: 'SF', team: 'LAL', roster_slot: 'SF', injury_status: '' },
    { player_key: 's2', name: 'Naz Reid', pos: 'PF', team: 'CHA', roster_slot: 'PF', injury_status: '' },
    { player_key: 's3', name: 'Donovan Clingan', pos: 'C', team: 'POR', roster_slot: 'C', injury_status: '' },
    { player_key: 's4', name: 'Nikola Vučević', pos: 'C', team: 'ORL', roster_slot: 'UTIL', injury_status: '' },
    { player_key: 'b1', name: 'Jayson Tatum', pos: 'SF/PF', team: 'BOS', roster_slot: 'BN', injury_status: '' },
    { player_key: 'b2', name: 'Derik Queen', pos: 'PF/C', team: 'NOP', roster_slot: 'BN', injury_status: '' },
  ],
  playingTeams: ['BOS', 'NOP'],
  profile: { ...NBA_PROFILE, starters: { SF: 1, PF: 1, C: 1, UTIL: 1 } },
});
const grouped = sixIdleDay.issues.filter((i) => i.code === 'idle_starter_with_playing_bench');
assert.equal(grouped.length, 1, '6 idle vs 2 playing bench collapses to ONE glanceable entry');
assert.equal(grouped[0].benchPlayers.length, 2);
assert.equal(grouped[0].idleStarters.length, 4);
assert.match(grouped[0].message, /2 playing bench player\(s\)/);
assert.match(grouped[0].message, /Nikola Vučević/);

// 4. OUT starter with NO healthy playing bench replacement -> stay quiet (no alert).
const noBenchOption = auditSingleDayLineup({
  date: '2026-12-27',
  roster: [
    { player_key: 'p1', name: 'Out Center', pos: 'C', team: 'LAL', roster_slot: 'C', injury_status: 'INJ' },
    { player_key: 'p2', name: 'Bench Guard Off', pos: 'PG', team: 'MIA', roster_slot: 'BN', injury_status: '' },
  ],
  playingTeams: ['LAL'],
  profile: { ...NBA_PROFILE, starters: { C: 1 } },
});
assert.equal(noBenchOption.issues.length, 0, 'no replacement fits or plays -> stay quiet');

// 5. Post-acquisition stranded on BN + post-transaction lineup reset + dropped player in lineup.
const postTxnDay = auditSingleDayLineup({
  date: '2026-12-28',
  roster: [
    // C slot open; previously started Center One was pushed to BN; newly acquired Bench Wing on BN; dropped player still listed at SG.
    { player_key: 'p1', name: 'Guard One', pos: 'PG', team: 'GSW', roster_slot: 'PG', injury_status: '' },
    { player_key: 'p_old', name: 'Dropped SG', pos: 'SG', team: 'BOS', roster_slot: 'SG', injury_status: '' },
    { player_key: 'p3', name: 'Combo Guard', pos: 'PG', team: 'DEN', roster_slot: 'G', injury_status: '' },
    { player_key: 'p5', name: 'Flex Wing', pos: 'SF', team: 'OKC', roster_slot: 'UTIL', injury_status: '' },
    { player_key: 'p4', name: 'Center One', pos: 'C', team: 'LAL', roster_slot: 'BN', injury_status: '' },
    { player_key: 'p_new', name: 'Fresh Pickup', pos: 'C', team: 'DEN', roster_slot: 'BN', injury_status: '' },
  ],
  playingTeams: ['GSW', 'BOS', 'DEN', 'OKC', 'LAL'],
  profile: NBA_PROFILE,
  previousDateRoster: cleanNbaRoster,
  recentMyMoves: [
    { direction: 'acquired', player_key: 'p_new', name: 'Fresh Pickup' },
    { direction: 'dropped_or_traded', player_key: 'p_old', name: 'Dropped SG' },
  ],
});
assert.ok(postTxnDay.issues.some((i) => i.code === 'post_acquisition_benched' && i.player.name === 'Fresh Pickup'));
assert.ok(postTxnDay.issues.some((i) => i.code === 'post_transaction_lineup_reset'));
assert.ok(postTxnDay.issues.some((i) => i.code === 'dropped_player_in_lineup' && i.player.name === 'Dropped SG'));

// 6. Unresolved schedule on a future date -> complete=false + explicit uncertainty (never VERIFIED_SAFE).
const missingSched = auditMultiDayLineups({
  rostersByDate: { '2026-12-26': cleanNbaRoster, '2026-12-27': cleanNbaRoster },
  schedulesByDate: { '2026-12-26': ['GSW', 'BOS', 'DEN', 'LAL', 'OKC'] }, // 12-27 missing!
  profile: NBA_PROFILE,
  now: NOW,
});
assert.equal(missingSched.complete, false);
assert.ok(missingSched.uncertainty.some((u) => u.includes('2026-12-27')));

// 7. NFL weekly audit catches OUT starter & bye starter cleanly.
const nflDay = auditSingleDayLineup({
  date: '2026-12-27',
  roster: [
    { player_key: 'n1', name: 'Healthy QB', pos: 'QB', team: 'BUF', roster_slot: 'QB', injury_status: '' },
    { player_key: 'n2', name: 'Out RB', pos: 'RB', team: 'IND', roster_slot: 'RB', injury_status: 'OUT' },
    { player_key: 'n3', name: 'Bye WR', pos: 'WR', team: 'ATL', roster_slot: 'WR', injury_status: '', bye_week: '17' },
    { player_key: 'n4', name: 'Flex TE', pos: 'TE', team: 'KC', roster_slot: 'FLEX', injury_status: '' },
    { player_key: 'n5', name: 'Bench RB', pos: 'RB', team: 'LAR', roster_slot: 'BN', injury_status: '' },
    { player_key: 'n6', name: 'Bench WR', pos: 'WR', team: 'GB', roster_slot: 'BN', injury_status: '' },
  ],
  profile: NFL_PROFILE,
  currentWeek: 17,
});
assert.equal(nflDay.complete, true);
assert.ok(nflDay.issues.some((i) => i.code === 'injured_starter_with_replacement' && i.starter.name === 'Out RB'));
assert.ok(nflDay.issues.some((i) => i.code === 'bye_starter_with_replacement' && i.starter.name === 'Bye WR'));

// 7b. Yahoo NFL slot aliases (W/R/T -> FLEX, DEF -> DST, Q/W/R/T -> SUPERFLEX) do NOT emit false empty-slot alerts.
assert.equal(normalizeSlotKey('W/R/T', 'nfl'), 'FLEX');
assert.equal(normalizeSlotKey('Q/W/R/T', 'nfl'), 'SUPERFLEX');
assert.equal(normalizeSlotKey('OP', 'nfl'), 'SUPERFLEX');
assert.equal(normalizeSlotKey('DEF', 'nfl'), 'DST');
assert.equal(normalizeSlotKey('UT', 'nba'), 'UTIL');
assert.equal(normalizeSlotKey('UT', 'nhl'), 'UTIL');
const fantasticAuctionDay = auditSingleDayLineup({
  date: '2026-12-27',
  roster: [
    { player_key: 'q1', name: 'QB One', pos: 'QB', team: 'BUF', roster_slot: 'QB', injury_status: '' },
    { player_key: 'r1', name: 'RB One', pos: 'RB', team: 'DET', roster_slot: 'RB', injury_status: '' },
    { player_key: 'r2', name: 'RB Two', pos: 'RB', team: 'PHI', roster_slot: 'RB', injury_status: '' },
    { player_key: 'w1', name: 'WR One', pos: 'WR', team: 'MIN', roster_slot: 'WR', injury_status: '' },
    { player_key: 'w2', name: 'WR Two', pos: 'WR', team: 'CIN', roster_slot: 'WR', injury_status: '' },
    { player_key: 't1', name: 'TE One', pos: 'TE', team: 'KC', roster_slot: 'TE', injury_status: '' },
    { player_key: 'f1', name: 'Flex One', pos: 'WR', team: 'GB', roster_slot: 'W/R/T', injury_status: '' },
    { player_key: 'f2', name: 'Flex Two', pos: 'RB', team: 'LAR', roster_slot: 'W/R/T', injury_status: '' },
    { player_key: 'd1', name: 'Def One', pos: 'DEF', team: 'SF', roster_slot: 'DEF', injury_status: '' },
    { player_key: 'b1', name: 'Bench TE', pos: 'TE', team: 'IND', roster_slot: 'BN', injury_status: '' },
  ],
  profile: { ...NFL_PROFILE, starters: { QB: 1, RB: 2, WR: 2, TE: 1, FLEX: 2, DST: 1 } },
  currentWeek: 17,
});
assert.equal(fantasticAuctionDay.issues.length, 0, 'Yahoo W/R/T and DEF must satisfy profile FLEX and DST slots with zero false positives');

// 7c. Live platform settingsRosterPositions overrides stale profile.starters (yahoo-prize-h2h-1661894 real bug: profile FLEX:2 vs Yahoo W/R/T:1).
const yahoo1661894Day = auditSingleDayLineup({
  date: '2026-12-28',
  roster: [
    { player_key: 'q1', name: 'QB', pos: 'QB', team: 'BUF', roster_slot: 'QB', injury_status: '' },
    { player_key: 'r1', name: 'RB1', pos: 'RB', team: 'DET', roster_slot: 'RB', injury_status: '' },
    { player_key: 'r2', name: 'RB2', pos: 'RB', team: 'PHI', roster_slot: 'RB', injury_status: '' },
    { player_key: 'w1', name: 'WR1', pos: 'WR', team: 'MIN', roster_slot: 'WR', injury_status: '' },
    { player_key: 'w2', name: 'WR2', pos: 'WR', team: 'CIN', roster_slot: 'WR', injury_status: '' },
    { player_key: 't1', name: 'TE', pos: 'TE', team: 'KC', roster_slot: 'TE', injury_status: '' },
    { player_key: 'f1', name: 'Ashton Jeanty', pos: 'RB', team: 'LV', roster_slot: 'W/R/T', injury_status: '' },
    { player_key: 'k1', name: 'K', pos: 'K', team: 'BAL', roster_slot: 'K', injury_status: '' },
    { player_key: 'd1', name: 'DEF', pos: 'DEF', team: 'SF', roster_slot: 'DEF', injury_status: '' },
    { player_key: 'b1', name: 'Kyren Williams', pos: 'RB', team: 'LAR', roster_slot: 'BN', injury_status: '' },
  ],
  profile: { ...NFL_PROFILE, starters: { QB: 1, RB: 2, WR: 2, TE: 1, FLEX: 2, K: 1, DST: 1 } },
  settingsRosterPositions: [
    { position: 'QB', count: 1, isStarting: true },
    { position: 'RB', count: 2, isStarting: true },
    { position: 'WR', count: 2, isStarting: true },
    { position: 'TE', count: 1, isStarting: true },
    { position: 'W/R/T', count: 1, isStarting: true },
    { position: 'K', count: 1, isStarting: true },
    { position: 'DEF', count: 1, isStarting: true },
    { position: 'BN', count: 6, isStarting: false },
  ],
  currentWeek: 17,
});
assert.equal(yahoo1661894Day.issues.length, 0, 'live Yahoo settings W/R/T:1 must override stale profile FLEX:2');

// 7d. Games-cap roto and H2H efficiencyMode downgrade idle-starter swaps to quiet advisories (still flagging injured starters).
const rotoIdleDay = auditSingleDayLineup({
  date: '2026-12-28',
  roster: [
    { player_key: 's1', name: 'Idle Guard', pos: 'PG', team: 'MIA', roster_slot: 'PG', injury_status: '' },
    { player_key: 'b1', name: 'Playing Bench Guard', pos: 'PG', team: 'BOS', roster_slot: 'BN', injury_status: '' },
  ],
  playingTeams: ['BOS'],
  profile: { ...NBA_PROFILE, scoringMode: 'roto', starters: { PG: 1 } },
});
assert.equal(rotoIdleDay.issues.length, 0, 'games-cap roto must not treat idle bench swaps as ACTION_REQUIRED');
assert.equal(rotoIdleDay.advisories.length, 1);
assert.match(rotoIdleDay.advisories[0].message, /\[games-cap roto\]/);

const effModeDay = auditSingleDayLineup({
  date: '2026-12-28',
  roster: [
    { player_key: 's1', name: 'Idle Guard', pos: 'PG', team: 'MIA', roster_slot: 'PG', injury_status: '' },
    { player_key: 'b1', name: 'Playing Bench Guard', pos: 'PG', team: 'BOS', roster_slot: 'BN', injury_status: '' },
  ],
  playingTeams: ['BOS'],
  profile: { ...NBA_PROFILE, starters: { PG: 1 } },
  lineupMode: { efficiencyMode: true },
});
assert.equal(effModeDay.issues.length, 0);
assert.match(effModeDay.advisories[0].message, /\[efficiency mode\]/);

// 7e. Legacy NFL profiles omitting `sport` (fantastic-auction, aeok-auction, corrupt-commish)
// must still normalize W/R/T -> FLEX and Q/W/R/T -> SUPERFLEX on BOTH expected and actual sides.
const legacyAeokNoSport = auditSingleDayLineup({
  date: '2026-12-28',
  roster: [
    { player_key: 'q1', name: 'QB1', pos: 'QB', team: 'BUF', roster_slot: 'QB', injury_status: '' },
    { player_key: 'r1', name: 'RB1', pos: 'RB', team: 'DET', roster_slot: 'RB', injury_status: '' },
    { player_key: 'r2', name: 'RB2', pos: 'RB', team: 'PHI', roster_slot: 'RB', injury_status: '' },
    { player_key: 'w1', name: 'WR1', pos: 'WR', team: 'MIN', roster_slot: 'WR', injury_status: '' },
    { player_key: 'w2', name: 'WR2', pos: 'WR', team: 'CIN', roster_slot: 'WR', injury_status: '' },
    { player_key: 't1', name: 'TE1', pos: 'TE', team: 'KC', roster_slot: 'TE', injury_status: '' },
    { player_key: 'f1', name: 'Flex1', pos: 'WR', team: 'GB', roster_slot: 'W/R/T', injury_status: '' },
    { player_key: 'f2', name: 'Flex2', pos: 'RB', team: 'LAR', roster_slot: 'W/R/T', injury_status: '' },
    { player_key: 'sf', name: 'SuperflexQB', pos: 'QB', team: 'BAL', roster_slot: 'Q/W/R/T', injury_status: '' },
    { player_key: 'b1', name: 'BenchWR', pos: 'WR', team: 'TB', roster_slot: 'BN', injury_status: '' },
  ],
  profile: { id: 'aeok-auction', name: 'AEOK Auction League', starters: { QB: 1, RB: 2, WR: 2, TE: 1, FLEX: 2, SUPERFLEX: 1 } }, // intentionally no `sport` field!
  settingsRosterPositions: [
    { position: 'QB', count: 1, isStarting: true },
    { position: 'RB', count: 2, isStarting: true },
    { position: 'WR', count: 2, isStarting: true },
    { position: 'TE', count: 1, isStarting: true },
    { position: 'W/R/T', count: 2, isStarting: true },
    { position: 'Q/W/R/T', count: 1, isStarting: true },
    { position: 'BN', count: 9, isStarting: false },
  ],
  currentWeek: 17,
});
assert.equal(legacyAeokNoSport.issues.length, 0, 'legacy NFL profiles without explicit sport must match W/R/T and Q/W/R/T with zero false positives');

// 8. NHL daily audit with team aliases (LA -> LAK, TB -> TBL).
const nhlAudit = auditSingleDayLineup({
  date: '2026-12-27',
  roster: [
    { player_key: 'h1', name: 'Center', pos: 'C', team: 'LA', roster_slot: 'C', injury_status: '' },
    { player_key: 'h2', name: 'Defender', pos: 'D', team: 'TB', roster_slot: 'D', injury_status: '' },
    { player_key: 'h3', name: 'Goalie', pos: 'G', team: 'COL', roster_slot: 'G', injury_status: '' },
  ],
  playingTeams: ['LAK', 'TBL', 'COL'],
  profile: NHL_PROFILE,
});
assert.equal(nhlAudit.complete, true);
assert.equal(nhlAudit.issues.length, 0);

// Content hash excludes volatile auditedAt.
const ah1 = await lineupAuditContentHash(cleanAudit);
const ah2 = await lineupAuditContentHash({ ...cleanAudit, auditedAt: NOW + 999999 });
assert.equal(ah1, ah2);

// 9. End-to-end Worker integration: full VERIFIED_SAFE path + schedule-failure PARTIAL + false-negative log.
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

function yahooRosterJson(rows) {
  return {
    fantasy_content: {
      team: [
        [{ team_key: '478.l.69840.t.1' }],
        {
          roster: {
            0: {
              players: Object.fromEntries(
                rows.map((r, idx) => [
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
}

const todayPt = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const shiftIso = (iso, d) => {
  const dt = new Date(iso + 'T12:00:00Z');
  dt.setUTCDate(dt.getUTCDate() + d);
  return dt.toISOString().slice(0, 10);
};
const d0 = todayPt, d1 = shiftIso(todayPt, 1), d2 = shiftIso(todayPt, 2);

const nbaSeason = currentNbaSeason();
const nbaSeasonSnap = buildNbaSeasonSnapshot(
  [d0, d1, d2].flatMap((d, i) => [
    { provider: 'balldontlie', id: `${i}-1`, season: nbaSeason, away: 'GSW', home: 'BOS', tipoff: `${d}T23:00:00Z`, dateHint: d, status: 'scheduled' },
    { provider: 'balldontlie', id: `${i}-2`, season: nbaSeason, away: 'DEN', home: 'LAL', tipoff: `${d}T23:30:00Z`, dateHint: d, status: 'scheduled' },
    { provider: 'balldontlie', id: `${i}-3`, season: nbaSeason, away: 'OKC', home: 'MIA', tipoff: `${d}T23:45:00Z`, dateHint: d, status: 'scheduled' },
  ]),
  { season: nbaSeason, fetchedAt: Date.now() }
);

const yahooSettingsJson = {
  fantasy_content: {
    league: [
      { league_key: '478.l.69840', name: 'Exhibit 10', scoring_type: 'head' },
      {
        settings: [
          {
            scoring_type: 'head',
            il_eligible_statuses: 'INJ,OFS',
            roster_positions: [
              { roster_position: { position: 'IL', position_type: 'P', count: '2', is_starting_position: '0' } },
            ],
          },
        ],
      },
    ],
  },
};

const origFetch = globalThis.fetch;
globalThis.fetch = async (url) => {
  const u = String(url);
  if (u.includes('/league/478.l.69840/settings')) {
    return new Response(JSON.stringify(yahooSettingsJson), { status: 200 });
  }
  if (u.includes('/league/478.l.69840/transactions')) {
    return new Response(JSON.stringify({ fantasy_content: { league: [{}, { transactions: {} }] } }), { status: 200 });
  }
  if (u.includes('/team/478.l.69840.t.1/roster;date=')) {
    return new Response(JSON.stringify(yahooRosterJson(cleanNbaRoster)), { status: 200 });
  }
  throw new Error('Unexpected fetch: ' + u);
};

try {
  const nowLive = Date.now();
  const kv = makeKv({
    'yahooAuth:default': { access_token: 'tok', expires_at: nowLive + 3600_000 },
    'league:yahoo-exhibit-10': { ...NBA_PROFILE, yahooLeagueKey: '478.l.69840', yahooLeagueId: '69840' },
    'leagueSnapshot:yahoo-exhibit-10': {
      leagueId: 'yahoo-exhibit-10',
      leagueName: 'Exhibit 10',
      syncedAt: nowLive - 60_000,
      myTeam: { key: '478.l.69840.t.1', name: 'My Team' },
      roster: cleanNbaRoster,
      available: [{ player_key: '478.p.99', name: 'FA Guy', pos: 'PG' }],
      coverage: { roster: 'yahoo', available: 'yahoo' },
      freshness: {
        roster: { current: true, source: 'yahoo', syncedAt: nowLive - 60_000 },
        available: { current: true, source: 'yahoo', syncedAt: nowLive - 60_000 },
      },
      sourceStatus: { yahoo: { ok: true, syncedAt: nowLive - 60_000, yahooLeagueKey: '478.l.69840' } },
    },
    'irCheck:yahoo-exhibit-10': { result: 'clear', open: {}, unverified: [], checkedAt: nowLive - 60_000 },
    [nbaSeasonKey(nbaSeason)]: nbaSeasonSnap,
  });
  const env = { MOCKS: kv, AUTH_TOKEN: 'secret' };

  // Full audit + settings refresh -> genuine VERIFIED_SAFE across 3 days!
  const res = await worker.fetch(
    new Request('https://example.test/api/inseason/coverage?league=yahoo-exhibit-10&refreshSettings=1&runAudit=1', {
      headers: { 'x-auth-token': 'secret' },
    }),
    env
  );
  assert.equal(res.status, 200);
  const entry = await res.json();
  assert.equal(entry.status, COVERAGE_STATUS.VERIFIED_SAFE, `expected VERIFIED_SAFE, got ${entry.status}: ${JSON.stringify(entry.uncertainty)}`);
  assert.equal(entry.lineupHorizonChecked.days, 3);
  assert.equal(entry.lineupHorizonChecked.complete, true);
  assert.ok(entry.lastTransactionScanAt > 0);

  // Repeat ?runAudit=1 with identical data -> 0 extra KV writes across txnScan, lineupAudit, coverage!
  const putsAfterFirst = kv.puts;
  const res2 = await worker.fetch(
    new Request('https://example.test/api/inseason/coverage?league=yahoo-exhibit-10&runAudit=1', {
      headers: { 'x-auth-token': 'secret' },
    }),
    env
  );
  assert.equal(res2.status, 200);
  assert.equal(kv.puts, putsAfterFirst, 'unchanged audit + txnScan + coverage skips all KV puts');

  // False-negative logging endpoint works cleanly and requires admin auth.
  const fnUnauth = await worker.fetch(
    new Request('https://example.test/api/inseason/coverage/false-negatives?league=yahoo-exhibit-10'),
    env
  );
  assert.equal(fnUnauth.status, 401);

  const fnPost = await worker.fetch(
    new Request('https://example.test/api/inseason/coverage/false-negatives?league=yahoo-exhibit-10', {
      method: 'POST',
      headers: { 'x-auth-token': 'secret', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        date: d0,
        category: 'lineup',
        player: 'Guard One',
        expectedStatus: 'ACTION_REQUIRED',
        actualStatus: 'VERIFIED_SAFE',
        description: 'Late scratch 15m before tip-off was missed by 4-hour poll.',
      }),
    }),
    env
  );
  assert.equal(fnPost.status, 201);
  const fnGet = await worker.fetch(
    new Request('https://example.test/api/inseason/coverage/false-negatives?league=yahoo-exhibit-10', {
      headers: { 'x-auth-token': 'secret' },
    }),
    env
  );
  const fnData = await fnGet.json();
  assert.equal(fnData.count, 1);
  assert.equal(fnData.entries[0].player, 'Guard One');

  // 10. When cdn.nba.com returns 403 (Akamai block from Workers edge),
  // runLineupAudit falls back to date-exact scoreboard and still reaches VERIFIED_SAFE.
  const kvFallback = makeKv({
    'yahooAuth:default': { access_token: 'tok', expires_at: nowLive + 3600_000 },
    'league:yahoo-exhibit-10': { ...NBA_PROFILE, yahooLeagueKey: '478.l.69840', yahooLeagueId: '69840' },
    'leagueSnapshot:yahoo-exhibit-10': {
      leagueId: 'yahoo-exhibit-10',
      leagueName: 'Exhibit 10',
      syncedAt: nowLive - 60_000,
      myTeam: { key: '478.l.69840.t.1', name: 'My Team' },
      roster: cleanNbaRoster,
      available: [{ player_key: '478.p.99', name: 'FA Guy', pos: 'PG' }],
      coverage: { roster: 'yahoo', available: 'yahoo' },
      freshness: {
        roster: { current: true, source: 'yahoo', syncedAt: nowLive - 60_000 },
        available: { current: true, source: 'yahoo', syncedAt: nowLive - 60_000 },
      },
      sourceStatus: { yahoo: { ok: true, syncedAt: nowLive - 60_000, yahooLeagueKey: '478.l.69840' } },
    },
    'irCheck:yahoo-exhibit-10': { result: 'clear', open: {}, unverified: [], checkedAt: nowLive - 60_000 },
  });
  const envFallback = { MOCKS: kvFallback, AUTH_TOKEN: 'secret' };
  const prevFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.includes('cdn.nba.com')) return new Response('Forbidden', { status: 403 });
    if (u.includes('/basketball/nba/scoreboard?dates=')) {
      return new Response(JSON.stringify({
        events: [
          { competitions: [{ competitors: [{ team: { abbreviation: 'GS' } }, { team: { abbreviation: 'BOS' } }] }] },
          { competitions: [{ competitors: [{ team: { abbreviation: 'DEN' } }, { team: { abbreviation: 'LAL' } }] }] },
          { competitions: [{ competitors: [{ team: { abbreviation: 'OKC' } }, { team: { abbreviation: 'MIA' } }] }] },
        ],
      }), { status: 200 });
    }
    return prevFetch(url);
  };
  const fbRes = await worker.fetch(
    new Request('https://example.test/api/inseason/coverage?league=yahoo-exhibit-10&refreshSettings=1&runAudit=1', {
      headers: { 'x-auth-token': 'secret' },
    }),
    envFallback
  );
  assert.equal(fbRes.status, 200);
  const fbEntry = await fbRes.json();
  assert.equal(fbEntry.status, COVERAGE_STATUS.VERIFIED_SAFE, `expected VERIFIED_SAFE via fallback, got ${fbEntry.status}: ${JSON.stringify(fbEntry.uncertainty)}`);
  assert.equal(fbEntry.lineupHorizonChecked.complete, true);
  assert.equal(fbEntry.settings.rules.scoring_type, 'head', 'non-PII settings.rules exposed for inspection');
} finally {
  globalThis.fetch = origFetch;
}

// 8. Intentional / deliberate bench holds (e.g. Game of Zones games-cap roto:
//    Curry is OUT, Dejounte Murray is healthy & playing, but deliberately held on
//    bench -> zero ACTION_REQUIRED issues + transparent intentional_bench_excluded advisory).
{
  const gozProfile = {
    id: 'game-of-zones-dynasty',
    sport: 'nba',
    scoringMode: 'roto',
    gamesCap: 82,
    starters: { PG: 1, SG: 1 },
  };
  const gozRoster = [
    { player_key: '478.p.1', name: 'Stephen Curry', pos: 'PG', team: 'GSW', roster_slot: 'PG', injury_status: 'O' },
    { player_key: '478.p.2', name: 'Anthony Edwards', pos: 'SG', team: 'MIN', roster_slot: 'SG', injury_status: '' },
    { player_key: '478.p.3', name: 'Dejounte Murray', pos: 'PG/SG', team: 'NOP', roster_slot: 'BN', injury_status: '' },
  ];
  const withoutHold = auditSingleDayLineup({
    date: '2026-12-30',
    roster: gozRoster,
    playingTeams: ['GSW', 'MIN', 'NOP'],
    profile: gozProfile,
  });
  assert.equal(withoutHold.issues.filter((i) => i.code === 'injured_starter_with_replacement').length, 1);

  const withHold = auditSingleDayLineup({
    date: '2026-12-30',
    roster: gozRoster,
    playingTeams: ['GSW', 'MIN', 'NOP'],
    profile: gozProfile,
    lineupMode: { intentionalBench: ['dejounte murray'] },
  });
  assert.equal(withHold.issues.length, 0, 'deliberately benched player must not trigger ACTION_REQUIRED');
  assert.ok(
    withHold.advisories.some((a) => a.code === 'intentional_bench_excluded' && a.message.includes('Dejounte Murray') && a.message.includes('Stephen Curry')),
    'deliberate bench exclusion must be logged transparently as a quiet advisory'
  );

  // If a second NON-held healthy bench guard also plays, ACTION_REQUIRED still fires for that player only.
  const withSecondGuard = auditSingleDayLineup({
    date: '2026-12-30',
    roster: [
      ...gozRoster,
      { player_key: '478.p.4', name: 'Coby White', pos: 'PG/SG', team: 'CHI', roster_slot: 'BN', injury_status: '' },
    ],
    playingTeams: ['GSW', 'MIN', 'NOP', 'CHI'],
    profile: gozProfile,
    lineupMode: { intentionalBench: ['Dejounte Murray'] },
  });
  const injIssues = withSecondGuard.issues.filter((i) => i.code === 'injured_starter_with_replacement');
  assert.equal(injIssues.length, 1);
  assert.deepEqual(injIssues[0].replacements.map((r) => r.name), ['Coby White']);
}

// 11. Extra edge cases.
{
  const cProfile = { ...NBA_PROFILE, starters: { C: 1 } };
  const starterC = (status) => ({ player_key: 's', name: 'Starter C', pos: 'C', team: 'LAL', roster_slot: 'C', injury_status: status });
  const benchC = (status, team = 'DEN') => ({ player_key: 'b', name: 'Bench C', pos: 'C', team, roster_slot: 'BN', injury_status: status });

  // Q / GTD starter with a healthy playing bench player -> zero issues.
  for (const status of ['Q', 'GTD']) {
    const r = auditSingleDayLineup({
      date: '2026-12-30',
      roster: [starterC(status), benchC('')],
      playingTeams: ['LAL', 'DEN'],
      profile: cProfile,
    });
    assert.equal(r.issues.length, 0, `${status} starter alone is not an alert`);
  }

  // Only bench option is Q / OUT / O -> no replacement offered for OUT starter.
  for (const status of ['Q', 'OUT', 'O']) {
    const r = auditSingleDayLineup({
      date: '2026-12-30',
      roster: [starterC('OUT'), benchC(status)],
      playingTeams: ['LAL', 'DEN'],
      profile: cProfile,
    });
    assert.equal(r.issues.length, 0, `bench ${status} is not a valid replacement`);
  }

  // NFL: bye bench player is not offered for OUT starter; null currentWeek never alerts on bye.
  const nflProfile = { ...NFL_PROFILE, starters: { RB: 1 } };
  const byeBench = auditSingleDayLineup({
    date: '2026-12-27',
    roster: [
      { player_key: 'r1', name: 'Out RB', pos: 'RB', team: 'IND', roster_slot: 'RB', injury_status: 'OUT' },
      { player_key: 'r2', name: 'Bye RB', pos: 'RB', team: 'LAR', roster_slot: 'BN', injury_status: '', bye_week: 17 },
    ],
    profile: nflProfile,
    currentWeek: 17,
  });
  assert.equal(byeBench.issues.length, 0, 'bye bench player must not be offered');
  const nullWeek = auditSingleDayLineup({
    date: '2026-12-27',
    roster: [
      { player_key: 'r1', name: 'Bye RB', pos: 'RB', team: 'IND', roster_slot: 'RB', injury_status: '', bye_week: 17 },
      { player_key: 'r2', name: 'Bench RB', pos: 'RB', team: 'LAR', roster_slot: 'BN', injury_status: '' },
    ],
    profile: nflProfile,
    currentWeek: null,
  });
  assert.equal(nullWeek.issues.some((i) => i.code === 'bye_starter_with_replacement'), false);
  assert.equal(nullWeek.issues.length, 0);

  // Daily: [] means no games (resolved); blank team is unknown (no idle alert, no suggestion).
  const noGames = auditSingleDayLineup({
    date: '2026-12-30',
    roster: [starterC(''), benchC('')],
    playingTeams: [],
    profile: cProfile,
  });
  assert.equal(noGames.complete, true);
  assert.equal(noGames.uncertainty.length, 0);
  assert.equal(noGames.issues.length, 0, 'nobody plays, so no bench swap exists');
  const blankStarter = auditSingleDayLineup({
    date: '2026-12-30',
    roster: [{ ...starterC(''), team: '' }, benchC('')],
    playingTeams: ['DEN'],
    profile: cProfile,
  });
  assert.equal(blankStarter.issues.length, 0, 'blank starter team is unknown, not idle');
  const blankBench = auditSingleDayLineup({
    date: '2026-12-30',
    roster: [starterC(''), benchC('', '')],
    playingTeams: ['DEN'],
    profile: cProfile,
  });
  assert.equal(blankBench.issues.length, 0, 'blank bench team is never suggested');

  // Starter-count helpers.
  assert.deepEqual(starterCountsFromSettings({ PG: 1, C: 2 }, 'nba'), { PG: 1, C: 2 });
  assert.deepEqual(
    starterCountsFromSettings([
      { position: 'C', count: 1, isStarting: true },
      { position: 'SG', count: 1, isStarting: false },
      { position: 'BN', count: 3 },
      { position: 'IR', count: 1 },
      { position: 'IL+', count: 1 },
      { position: 'TAXI', count: 1 },
    ], 'nba'),
    { C: 1 }
  );
  assert.deepEqual(starterCountsFromSettings({ UT: 1, UTIL: 2, BN: 4 }, 'nba'), { UTIL: 3 });
  assert.equal(starterCountsFromSettings(null, 'nba'), null);
  assert.equal(starterCountsFromSettings([{ position: 'BN', count: 3 }], 'nba'), null);
  assert.equal(starterCountsFromSettings({}, 'nba'), null);
  assert.deepEqual(expectedStarterCounts(NBA_PROFILE, { C: 2 }), { C: 2 });
  assert.deepEqual(expectedStarterCounts(NBA_PROFILE, [{ position: 'BN', count: 3 }]), NBA_PROFILE.starters);
  assert.deepEqual(expectedStarterCounts({ sport: 'nba', starters: { PG: 1, UT: 1, UTIL: 1, BN: 2 } }, 'junk'), { PG: 1, UTIL: 2 });
}

console.log('Lineup audit & P1 pilot end-to-end: NBA/NHL/NFL slots, post-txn resets, schedule fail-closed, VERIFIED_SAFE, KV hash-skipping, intentional bench holds, and false-negative log passed.');
