// Read-only Fantrax in-season normalization and weekly-lock audit (Story 7).
// Pure module (zero I/O): worker.js calls Fantrax's documented fxea/general
// endpoints (`getLeagueInfo`, `getTeamRosters`, cached `getPlayerIds`) using
// per-league or multi-league API keys resolved via `fantraxApiKeyFor`.
// Never writes to Fantrax and never equates a missing key or failed read with safe.

import { playerAvailability } from './player-status.js';
import { normPlayerKey } from './player-opinions.js';

const NON_STARTER_SLOTS = new Set(['BN', 'RES', 'RESERVE', 'IR', 'IR+', 'IL', 'IL+', 'INJ', 'MIN', 'MINORS', 'TAXI']);
const IR_SLOT_RE = /^(IR|IR\+|IL|IL\+|INJ|INJURED_RESERVE)$/i;
const NBA_TEAM_ALIASES = { GS: 'GSW', NO: 'NOP', NOR: 'NOP', NY: 'NYK', PHO: 'PHX', SA: 'SAS', UTH: 'UTA', UTAH: 'UTA', WSH: 'WAS' };
const NHL_TEAM_ALIASES = { LA: 'LAK', NJ: 'NJD', SJ: 'SJS', TB: 'TBL', MON: 'MTL', CLB: 'CBJ', ANH: 'ANA', WAS: 'WSH', UTAH: 'UTA' };

function localDatePt(ms) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Los_Angeles',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(ms));
  const get = (k) => parts.find((p) => p.type === k)?.value || '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

function shiftIsoDate(iso, days) {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

// Compute the exact Fantrax Monday–Sunday scoring week for pre-lock planning.
// On Monday (PT), returns THIS Mon–Sun scoring week; on Tuesday–Sunday (after
// this week's Monday lock has already passed), returns NEXT Mon–Sun scoring week.
export function fantraxScoringWeekDates(now = Date.now()) {
  const todayPt = localDatePt(now);
  const dt = new Date(`${todayPt}T12:00:00Z`);
  const dow = dt.getUTCDay(); // 0=Sun, 1=Mon, ..., 6=Sat
  const isMonday = dow === 1;
  const daysUntilMonday = isMonday ? 0 : (dow === 0 ? 1 : 8 - dow);
  const start = shiftIsoDate(todayPt, daysUntilMonday);
  const dates = Array.from({ length: 7 }, (_, idx) => shiftIsoDate(start, idx));
  const end = dates[dates.length - 1];
  const label = `${isMonday ? 'This week' : 'Next week'} (Mon ${start} – Sun ${end})`;
  return { start, end, dates, label, isNextWeek: !isMonday };
}

function primaryPositionGroup(player, sport) {
  const slot = String(player?.roster_slot || '').trim().toUpperCase();
  const tokens = Array.isArray(player?.eligible_positions) && player.eligible_positions.length
    ? player.eligible_positions.map((t) => String(t).trim().toUpperCase())
    : parsePosTokens(player?.pos);
  if (sport === 'nhl') {
    if (slot === 'G' || tokens.includes('G')) return 'G';
    if (slot === 'D' || tokens.includes('D')) return 'D';
    return 'F';
  }
  if (sport === 'nba') {
    if (slot === 'G' || tokens.some((t) => ['PG', 'SG', 'G'].includes(t))) return 'G';
    if (slot === 'F' || tokens.some((t) => ['SF', 'PF', 'F'].includes(t))) return 'F';
    if (slot === 'C' || tokens.includes('C')) return 'C';
    return 'UTIL';
  }
  return tokens[0] || slot || 'OTHER';
}

function normalizeTeamCode(team, sport) {
  const raw = String(team || '').trim().toUpperCase();
  if (!raw) return '';
  if (sport === 'nba') return NBA_TEAM_ALIASES[raw] || raw;
  if (sport === 'nhl') return NHL_TEAM_ALIASES[raw] || raw;
  return raw;
}

function flipLastFirst(raw) {
  const s = String(raw || '').trim();
  const i = s.indexOf(',');
  if (i < 0) return s;
  const last = s.slice(0, i).trim();
  const rest = s.slice(i + 1).trim();
  if (!rest) return last;
  const suf = rest.match(/^(.*?)\s+(Jr\.?|Sr\.?|II|III|IV|V)$/i);
  if (suf) return `${suf[1].trim()} ${last} ${suf[2].trim()}`.replace(/\s+/g, ' ').trim();
  return `${rest} ${last}`.replace(/\s+/g, ' ').trim();
}

function indexPlayerIds(raw) {
  const out = {};
  const src = raw && (raw.players || raw.playerInfo || raw);
  if (Array.isArray(src)) {
    for (const m of src) {
      const id = m && (m.fantraxId || m.id || m.playerId);
      if (id) out[String(id)] = m;
    }
  } else if (src && typeof src === 'object') {
    for (const [k, m] of Object.entries(src)) {
      if (!m || typeof m !== 'object') continue;
      const id = m.fantraxId || m.id || m.playerId || k;
      out[String(id)] = m;
    }
  }
  return out;
}

function parsePosTokens(raw) {
  if (!raw) return [];
  const arr = Array.isArray(raw) ? raw : String(raw).split(/[,/|+ ]+/);
  return [...new Set(arr.map((x) => String((x && (x.position || x)) || '').trim().toUpperCase()).filter(Boolean))];
}

function normalizeFantraxSlot(rawPos, statusRaw = '') {
  const st = String(statusRaw || '').trim().toUpperCase();
  const pos = String(rawPos || '').trim().toUpperCase();
  if (IR_SLOT_RE.test(st) || IR_SLOT_RE.test(pos)) return 'IR';
  if (st === 'MINORS' || st === 'MINOR' || pos === 'MIN' || pos === 'MINORS') return 'MINORS';
  if (st === 'RESERVE' || st === 'BENCH' || st === 'BN' || pos === 'RES' || pos === 'RESERVE' || pos === 'BN') return 'BN';
  if (pos === 'UT' || pos === 'UTILITY' || pos === 'FLX') return 'UTIL';
  return pos || 'BN';
}

function extractFantraxError(payload) {
  if (!payload || typeof payload !== 'object') return '';
  if (typeof payload.error === 'string' && payload.error.trim()) return payload.error.trim();
  if (payload.error && typeof payload.error === 'object') {
    return String(payload.error.message || payload.error.code || 'Fantrax API error').trim();
  }
  return '';
}

function normalizeInjuryStatus(item, meta, legacy) {
  const raw =
    item?.injuryStatus ??
    item?.injury_status ??
    meta?.injuryStatus ??
    legacy?.injuryStatus ??
    (item?.injured || meta?.injured || legacy?.injured ? 'INJ' : '');
  const s = String(raw || '').trim().toUpperCase();
  if (!s || s === 'HEALTHY' || s === 'ACTIVE' || s === 'OK' || s === 'NONE') return '';
  if (s === 'OUT_FOR_SEASON' || s === 'SEASON_ENDING') return 'OFS';
  if (s === 'SUSPENDED') return 'SUSP';
  if (s === 'INJURED_RESERVE') return 'IR';
  if (s === 'DAY_TO_DAY' || s === 'DAY-TO-DAY') return 'DTD';
  return s;
}

function slotAcceptsPlayer(slot, posTokens, sport) {
  const target = String(slot || '').trim().toUpperCase();
  if (!target || NON_STARTER_SLOTS.has(target)) return false;
  const tokens = new Set((posTokens || []).map((t) => String(t || '').trim().toUpperCase()));
  if (!tokens.size) return false;
  if (tokens.has(target)) return true;
  if (target === 'UTIL' || target === 'UT') {
    if (sport === 'nhl') return !tokens.has('G') || tokens.size > 1;
    return true;
  }
  if (sport === 'nba') {
    if (target === 'G') return tokens.has('PG') || tokens.has('SG') || tokens.has('G');
    if (target === 'F') return tokens.has('SF') || tokens.has('PF') || tokens.has('F');
    if (target === 'F/C' || target === 'FC') return tokens.has('PF') || tokens.has('C') || tokens.has('F');
    if (target === 'G/F' || target === 'GF') return tokens.has('SG') || tokens.has('SF') || tokens.has('G') || tokens.has('F');
  }
  if (sport === 'nhl') {
    if (target === 'F') return tokens.has('C') || tokens.has('LW') || tokens.has('RW') || tokens.has('W') || tokens.has('F');
    if (target === 'W') return tokens.has('LW') || tokens.has('RW') || tokens.has('W');
    if (target === 'SKATER' || target === 'S') return [...tokens].some((t) => ['C', 'LW', 'RW', 'W', 'F', 'D'].includes(t));
  }
  return false;
}

// Extract a deterministic, diffable summary of Fantrax `getLeagueInfo` settings.
export function extractFantraxSettingsSummary(leagueInfo = {}, sport = 'nhl') {
  const constraints = leagueInfo?.rosterInfo?.positionConstraints || {};
  const rosterPositions = {};
  const ilSlots = [];

  for (const [rawPos, info] of Object.entries(constraints)) {
    const pos = normalizeFantraxSlot(rawPos, '');
    const maxActive = Number(info?.maxActive ?? info?.active ?? info?.minActive ?? 0);
    if (IR_SLOT_RE.test(rawPos)) {
      const cnt = Number(info?.maxActive ?? info?.maxTotal ?? info?.max ?? 0);
      if (cnt > 0) ilSlots.push({ position: pos, positionType: '', count: cnt, isStarting: false });
      continue;
    }
    if (NON_STARTER_SLOTS.has(pos)) continue;
    if (Number.isFinite(maxActive) && maxActive > 0) {
      rosterPositions[pos] = String(maxActive);
    }
  }

  const draftTypeRaw = String(leagueInfo?.draftType || leagueInfo?.draftSettings?.draftType || '').toLowerCase();
  const isBestBall = Boolean(
    leagueInfo?.bestBall ||
    leagueInfo?.rosterInfo?.bestBall ||
    /best\s*ball/i.test(String(leagueInfo?.leagueName || ''))
  );

  const rules = {
    sport: String(sport || '').toLowerCase(),
    draft_type: draftTypeRaw || '',
    max_total_players: leagueInfo?.rosterInfo?.maxTotalPlayers != null ? String(leagueInfo.rosterInfo.maxTotalPlayers) : '',
    max_active_players: leagueInfo?.rosterInfo?.maxActivePlayers != null ? String(leagueInfo.rosterInfo.maxActivePlayers) : '',
    best_ball: isBestBall ? 'true' : 'false',
    scoring_type: String(leagueInfo?.scoringSystem?.type || leagueInfo?.scoringType || ''),
  };

  return {
    ilSlots,
    ilEligibility: {},
    rosterPositions,
    rules,
  };
}

function matchFantraxTeam(rostersMap = {}, teamInfo = {}, meOwner = '', explicitTeamId = '') {
  const entries = Object.entries(rostersMap || {});
  if (!entries.length) return null;

  const explicit = String(explicitTeamId || '').trim();
  if (explicit && rostersMap[explicit]) {
    return { teamId: explicit, roster: rostersMap[explicit], info: teamInfo[explicit] || {} };
  }

  const needle = String(meOwner || '').trim().toLowerCase();
  if (!needle || needle === 'me') return null;

  for (const [tid, roster] of entries) {
    const info = teamInfo[tid] || {};
    const names = [roster?.teamName, info?.name, info?.teamName, info?.shortName, info?.ownerName]
      .filter(Boolean)
      .map((x) => String(x).trim().toLowerCase());
    if (names.includes(needle)) {
      return { teamId: tid, roster, info };
    }
  }
  return null;
}

// Convert Fantrax `getLeagueInfo` + `getTeamRosters` + cached `getPlayerIds`
// into the canonical in-season snapshot consumed by coverage-ledger.js.
export function normalizeFantraxRosterSnapshot({
  leagueId,
  fantraxLeagueId = '',
  leagueInfo = {},
  teamRosters = {},
  playerIdsRaw = {},
  knownInjuryStatusByName = null,
  meOwner = '',
  fantraxTeamId = '',
  sport = 'nhl',
  profileStarters = null,
  now = Date.now(),
}) {
  const normalizedSport = String(sport || 'nhl').toLowerCase();
  const leagueErr = extractFantraxError(leagueInfo) || extractFantraxError(teamRosters);
  const settingsSummary = extractFantraxSettingsSummary(leagueInfo, normalizedSport);
  const starterCounts = Object.keys(settingsSummary.rosterPositions).length
    ? Object.fromEntries(Object.entries(settingsSummary.rosterPositions).map(([k, v]) => [k, Number(v)]))
    : (profileStarters && typeof profileStarters === 'object' ? { ...profileStarters } : {});

  if (leagueErr) {
    return {
      leagueId,
      leagueName: leagueInfo?.leagueName || leagueId,
      syncedAt: now,
      myTeam: null,
      roster: [],
      available: [],
      starterCounts,
      coverage: { roster: 'none', available: 'none' },
      freshness: {
        roster: { current: false, source: 'fantrax', syncedAt: now },
        available: { current: false, source: 'none', syncedAt: null },
      },
      sourceStatus: {
        fantrax: {
          ok: false,
          syncedAt: now,
          fantraxLeagueId: String(fantraxLeagueId || ''),
          error: leagueErr,
        },
      },
    };
  }

  const rostersMap = teamRosters?.rosters || {};
  const teamInfo = leagueInfo?.teamInfo || {};
  const matched = matchFantraxTeam(rostersMap, teamInfo, meOwner, fantraxTeamId);

  if (!matched) {
    return {
      leagueId,
      leagueName: leagueInfo?.leagueName || leagueId,
      syncedAt: now,
      myTeam: null,
      roster: [],
      available: [],
      starterCounts,
      coverage: { roster: 'none', available: 'none' },
      freshness: {
        roster: { current: false, source: 'fantrax', syncedAt: now },
        available: { current: false, source: 'none', syncedAt: null },
      },
      sourceStatus: {
        fantrax: {
          ok: false,
          syncedAt: now,
          fantraxLeagueId: String(fantraxLeagueId || ''),
          error: meOwner && meOwner.toLowerCase() !== 'me'
            ? `Fantrax team "${meOwner}" did not match any roster in this league.`
            : 'Configure exact Fantrax team name in meOwner (or fantraxTeamId) on the league profile to identify your roster.',
        },
      },
    };
  }

  const idMeta = indexPlayerIds(playerIdsRaw);
  const legacyInfo = leagueInfo?.playerInfo || {};
  const items = Array.isArray(matched.roster?.rosterItems) ? matched.roster.rosterItems : [];
  const rows = [];

  for (const item of items) {
    const pid = String(item?.id || item?.playerId || '').trim();
    if (!pid) continue;
    const meta = idMeta[pid] || {};
    const legacy = legacyInfo[pid] || {};
    const rawName =
      item?.name ||
      meta?.name ||
      meta?.playerName ||
      meta?.fullName ||
      legacy?.name ||
      legacy?.playerName ||
      legacy?.fullName ||
      [meta?.firstName || legacy?.firstName, meta?.lastName || legacy?.lastName].filter(Boolean).join(' ').trim() ||
      `Fantrax Player ${pid}`;
    const name = flipLastFirst(rawName);
    const eligibleTokens = parsePosTokens(
      item?.eligiblePos ||
      item?.eligiblePositions ||
      legacy?.eligiblePos ||
      legacy?.eligiblePositions ||
      meta?.position ||
      meta?.positions ||
      item?.position ||
      ''
    );
    const primaryPos = eligibleTokens[0] || parsePosTokens(item?.position)[0] || '';
    const rosterSlot = normalizeFantraxSlot(item?.position || primaryPos, item?.status || '');
    const team = normalizeTeamCode(
      item?.team || item?.proTeam || meta?.team || meta?.teamAbbr || meta?.proTeam || legacy?.team || '',
      normalizedSport
    );
    const directInjury = normalizeInjuryStatus(item, meta, legacy);
    const fallbackInjury = !directInjury && knownInjuryStatusByName
      ? normalizeInjuryStatus({ injuryStatus: knownInjuryStatusByName[normPlayerKey(name)] || '' }, null, null)
      : '';
    const injuryStatus = directInjury || fallbackInjury;

    rows.push({
      player_key: pid,
      name,
      pos: eligibleTokens.join('/') || primaryPos,
      eligible_positions: eligibleTokens.length ? eligibleTokens : (primaryPos ? [primaryPos] : []),
      team,
      roster_slot: rosterSlot,
      injury_status: injuryStatus,
      status: injuryStatus,
      ...(fallbackInjury ? { injury_source: 'yahoo_injury_log' } : {}),
    });
  }

  const teamName = matched.roster?.teamName || matched.info?.name || matched.teamId;

  return {
    leagueId,
    leagueName: String(leagueInfo?.leagueName || leagueId).trim(),
    syncedAt: now,
    myTeam: {
      key: matched.teamId,
      name: teamName,
      owner: matched.info?.ownerName || teamName,
    },
    roster: rows,
    available: [],
    starterCounts,
    coverage: { roster: 'fantrax', available: 'none' },
    freshness: {
      roster: { current: true, source: 'fantrax', syncedAt: now },
      available: { current: false, source: 'none', syncedAt: null },
    },
    sourceStatus: {
      fantrax: {
        ok: true,
        syncedAt: now,
        fantraxLeagueId: String(fantraxLeagueId || ''),
        period: teamRosters?.period ?? null,
      },
    },
  };
}

// Story 7 weekly pre-lock audit for Fantrax hockey & basketball leagues:
// checks OUT/INJ starters, empty starter slots, and 0-game weekly starters
// against the upcoming 7-day schedule window. Never fires on Q/DTD/GTD alone.
export function auditFantraxWeeklyLineup({
  snapshot,
  schedulesByTeam = null,
  profile = {},
  settingsRecord = null,
  now = Date.now(),
} = {}) {
  const sport = String(profile?.sport || 'nhl').toLowerCase();
  const week = fantraxScoringWeekDates(now);
  const dates = week.dates;
  const periodDate = week.start;
  const dateSet = new Set(dates);
  const nextLockLabel =
    String(profile?.lineupLock || '').trim() ||
    'Weekly — locks five minutes before the first game of the Monday scoring period (PT)';

  const isBestBall =
    String(profile?.leagueType || '').toLowerCase() === 'bestball' ||
    settingsRecord?.summary?.rules?.best_ball === 'true';

  if (isBestBall) {
    return {
      days: dates.length,
      dates,
      complete: true,
      issues: [],
      advisories: [{ code: 'fantrax_best_ball', message: 'Best Ball league — Fantrax optimizes weekly lineups automatically.' }],
      uncertainty: [],
      gamesByStarter: [],
      weeklySchedule: { label: week.label, start: week.start, end: week.end, players: [] },
      nextLockAt: null,
      nextLockLabel,
      auditedAt: now,
    };
  }

  const roster = Array.isArray(snapshot?.roster) ? snapshot.roster : [];
  const starters = roster.filter((p) => p?.roster_slot && !NON_STARTER_SLOTS.has(String(p.roster_slot).toUpperCase()));
  const bench = roster.filter((p) => String(p?.roster_slot || '').toUpperCase() === 'BN');

  const scheduleKeys = schedulesByTeam && typeof schedulesByTeam === 'object' ? Object.keys(schedulesByTeam) : [];
  const hasSchedules = scheduleKeys.length > 0;
  const isFullLeagueSchedule = scheduleKeys.length >= 10;
  const unresolvedTeams = new Set();
  const gamesForPlayer = (p) => {
    if (!hasSchedules) return null;
    const team = normalizeTeamCode(p?.team, sport);
    if (!team) return null;
    const list = schedulesByTeam[team];
    if (!Array.isArray(list)) {
      if (isFullLeagueSchedule) return 0;
      unresolvedTeams.add(team);
      return null;
    }
    return list.filter((d) => dateSet.has(d)).length;
  };

  const healthyBench = bench
    .filter((p) => playerAvailability(p?.injury_status || p?.status || '') !== 'out')
    .map((p) => ({
      ...p,
      posTokens: Array.isArray(p.eligible_positions) && p.eligible_positions.length ? p.eligible_positions : parsePosTokens(p.pos),
      gamesInWindow: gamesForPlayer(p),
    }));

  const issues = [];
  const advisories = [];
  const uncertainty = [];

  // 1. Expected starter slots vs filled active slots (empty starter slot check).
  const expectedCounts =
    profile?.starters && Object.keys(profile.starters).length
      ? profile.starters
      : (snapshot?.starterCounts && Object.keys(snapshot.starterCounts).length ? snapshot.starterCounts : {});
  const actualBySlot = {};
  for (const s of starters) {
    const k = String(s.roster_slot || '').toUpperCase();
    actualBySlot[k] = (actualBySlot[k] || 0) + 1;
  }
  for (const [rawSlot, rawExpected] of Object.entries(expectedCounts)) {
    const slot = String(rawSlot || '').toUpperCase();
    const expected = Number(rawExpected) || 0;
    const filled = actualBySlot[slot] || 0;
    if (expected <= filled) continue;
    const missing = expected - filled;
    const replacements = healthyBench
      .filter((b) => slotAcceptsPlayer(slot, b.posTokens, sport))
      .filter((b) => b.gamesInWindow == null || b.gamesInWindow > 0)
      .sort((a, b) => (b.gamesInWindow ?? 0) - (a.gamesInWindow ?? 0));
    if (replacements.length) {
      const repStr = replacements
        .slice(0, 3)
        .map((r) => `${r.name}${r.gamesInWindow != null ? ` (${r.gamesInWindow}g)` : ''}`)
        .join(', ');
      issues.push({
        code: 'empty_starter_slot',
        severity: 'action',
        date: periodDate,
        slot,
        message: `${periodDate} (${week.label}): ${missing} empty ${slot} slot(s) while healthy bench player(s) fit (${repStr}).`,
        replacements: replacements.slice(0, 3).map((r) => ({ name: r.name, team: r.team, gamesInWindow: r.gamesInWindow })),
      });
    } else {
      advisories.push({
        code: 'empty_starter_slot_no_bench_fit',
        message: `${periodDate} (${week.label}): ${missing} empty ${slot} slot(s) with no healthy eligible bench replacement.`,
      });
    }
  }

  // 2. OUT/INJ starters & 0-game weekly starters + full-roster weekly games schedule (starters + bench/IR).
  const gamesByStarter = [];
  for (const st of starters) {
    const slot = String(st.roster_slot || '').toUpperCase();
    const injStatus = String(st.injury_status || st.status || '').trim().toUpperCase();
    const avail = playerAvailability(injStatus);
    const gamesInWindow = gamesForPlayer(st);

    gamesByStarter.push({
      name: st.name,
      slot,
      posGroup: primaryPositionGroup(st, sport),
      isStarter: true,
      team: st.team || '',
      status: injStatus || null,
      gamesInWindow,
    });

    const eligibleBench = healthyBench
      .filter((b) => slotAcceptsPlayer(slot, b.posTokens, sport))
      .filter((b) => b.gamesInWindow == null || b.gamesInWindow > 0)
      .sort((a, b) => (b.gamesInWindow ?? 0) - (a.gamesInWindow ?? 0));

    if (avail === 'out') {
      const repStr = eligibleBench.length
        ? ` — bench options: ${eligibleBench.slice(0, 3).map((r) => `${r.name}${r.gamesInWindow != null ? ` (${r.gamesInWindow}g)` : ''}`).join(', ')}`
        : ' — no healthy eligible bench replacement found';
      issues.push({
        code: 'injured_starter_weekly',
        severity: 'action',
        date: periodDate,
        slot,
        starter: { name: st.name, team: st.team || '', status: injStatus },
        replacements: eligibleBench.slice(0, 3).map((r) => ({ name: r.name, team: r.team, gamesInWindow: r.gamesInWindow })),
        message: `${periodDate} (${week.label}): ${st.name} (${injStatus}) is in active ${slot}${repStr}.`,
      });
    } else if (gamesInWindow === 0 && eligibleBench.length) {
      const repStr = eligibleBench
        .slice(0, 3)
        .map((r) => `${r.name}${r.gamesInWindow != null ? ` (${r.gamesInWindow}g)` : ''}`)
        .join(', ');
      issues.push({
        code: 'zero_game_starter_weekly',
        severity: 'action',
        date: periodDate,
        slot,
        starter: { name: st.name, team: st.team || '', gamesInWindow: 0 },
        replacements: eligibleBench.slice(0, 3).map((r) => ({ name: r.name, team: r.team, gamesInWindow: r.gamesInWindow })),
        message: `${periodDate} (${week.label}): ${st.name} (${st.team || 'team'}) has 0 scheduled games at ${slot} while bench player(s) play (${repStr}).`,
      });
    }
  }

  const gamesByPlayer = roster.map((p) => {
    const slot = String(p?.roster_slot || 'BN').toUpperCase();
    const isStarter = !NON_STARTER_SLOTS.has(slot);
    const injStatus = String(p?.injury_status || p?.status || '').trim().toUpperCase();
    return {
      name: p.name,
      slot,
      posGroup: primaryPositionGroup(p, sport),
      isStarter,
      team: p.team || '',
      status: injStatus || null,
      gamesInWindow: gamesForPlayer(p),
    };
  });

  if (!hasSchedules) {
    uncertainty.push(`7-day ${sport.toUpperCase()} schedule unresolved; weekly game counts and 0-game starters could not be verified.`);
  } else if (unresolvedTeams.size) {
    uncertainty.push(`Weekly schedule missing team(s): ${[...unresolvedTeams].sort().join(', ')}.`);
  }

  return {
    days: dates.length,
    dates,
    complete: hasSchedules && unresolvedTeams.size === 0 && roster.length > 0,
    issues,
    advisories,
    uncertainty,
    gamesByStarter,
    weeklySchedule: {
      label: week.label,
      start: week.start,
      end: week.end,
      players: gamesByPlayer,
    },
    nextLockAt: null,
    nextLockLabel,
    auditedAt: now,
  };
}
