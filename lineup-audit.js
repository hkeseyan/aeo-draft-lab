// Multi-day & post-acquisition lineup audit (P1 Step 3).
// Pure module (zero I/O): checks today + next 2 days (daily NBA/NHL) or
// current week (weekly NFL) for empty starter slots, OUT/INJ starters with
// healthy playing bench replacements, idle starters with playing bench options,
// newly acquired players stranded on bench, and post-transaction lineup resets.
// Respects deliberate IL rotation (never flags healthy IL players as lineup
// errors) and never alerts on Questionable/GTD alone.
import { playerAvailability } from './player-status.js';
import { sha256Hex } from './coverage-ledger.js';
import { normPlayerKey } from './player-opinions.js';

export const lineupAuditKey = (lg) => `lineupAudit:${lg}`;
export const falseNegativesKey = (lg) => `falseNegatives:${lg}`;

const BENCH_SLOT = 'BN';
const RESERVE_SLOT_RE = /^(IR|IL|LTIR|NA|TAXI)\+?$/i;

const NBA_TEAM_ALIASES = {
  GS: 'GSW',
  NO: 'NOP',
  NOR: 'NOP',
  NY: 'NYK',
  PHO: 'PHX',
  SA: 'SAS',
  UTH: 'UTA',
  UTAH: 'UTA',
  WSH: 'WAS',
};

const NHL_TEAM_ALIASES = {
  LA: 'LAK',
  NJ: 'NJD',
  SJ: 'SJS',
  TB: 'TBL',
  MON: 'MTL',
  CLB: 'CBJ',
  ANH: 'ANA',
  WAS: 'WSH',
};

export function normalizeTeamCode(team, sport = 'nba') {
  const code = String(team || '').trim().toUpperCase();
  if (!code) return '';
  if (sport === 'nhl') return NHL_TEAM_ALIASES[code] || code;
  if (sport === 'nba') return NBA_TEAM_ALIASES[code] || code;
  return code;
}

function parsePositions(pos) {
  if (Array.isArray(pos)) return pos.map((x) => String(x || '').trim().toUpperCase()).filter(Boolean);
  return String(pos || '')
    .toUpperCase()
    .split(/[\s/|,]+/)
    .map((x) => x.trim())
    .filter(Boolean);
}

export function slotAcceptsPlayer(slotKey, player, sport = 'nba') {
  const slot = String(slotKey || '').trim().toUpperCase();
  if (!slot || slot === BENCH_SLOT || RESERVE_SLOT_RE.test(slot)) return false;
  const positions = parsePositions(player?.pos);
  if (!positions.length) return false;
  if (positions.includes(slot)) return true;

  if (sport === 'nba') {
    if (slot === 'G') return positions.some((p) => ['PG', 'SG', 'G'].includes(p));
    if (slot === 'F') return positions.some((p) => ['SF', 'PF', 'F'].includes(p));
    if (slot === 'UTIL' || slot === 'UT') return true;
  }
  if (sport === 'nhl') {
    if (slot === 'F') return positions.some((p) => ['C', 'LW', 'RW', 'F'].includes(p));
    if (slot === 'UTIL' || slot === 'UT') return positions.some((p) => p !== 'G');
  }
  if (sport === 'nfl') {
    if (slot === 'DEF' || slot === 'DST') return positions.some((p) => p === 'DEF' || p === 'DST');
    if (slot === 'FLEX' || slot === 'W/R/T') return positions.some((p) => ['RB', 'WR', 'TE'].includes(p));
    if (slot === 'REC_FLEX') return positions.some((p) => ['WR', 'TE'].includes(p));
    if (slot === 'W/R') return positions.some((p) => ['RB', 'WR'].includes(p));
    if (slot === 'W/T') return positions.some((p) => ['WR', 'TE'].includes(p));
    if (slot === 'SUPERFLEX' || slot === 'SUPER_FLEX' || slot === 'Q/W/R/T' || slot === 'OP') {
      return positions.some((p) => ['QB', 'RB', 'WR', 'TE'].includes(p));
    }
  }
  return false;
}

export function normalizeSlotKey(slotKey, sport = 'nfl') {
  const slot = String(slotKey || '').trim().toUpperCase();
  if (!slot) return '';
  // Football-only Yahoo/Sleeper slot tokens never collide with NBA/NHL slots,
  // so normalize them unconditionally even when legacy NFL profiles omit `sport`.
  if (slot === 'W/R/T' || slot === 'REC_FLEX') return 'FLEX';
  if (slot === 'Q/W/R/T' || slot === 'OP' || slot === 'SUPER_FLEX') return 'SUPERFLEX';
  if (slot === 'DEF') return 'DST';
  if (sport === 'nba' || sport === 'nhl') {
    if (slot === 'UT') return 'UTIL';
  }
  return slot;
}

// Extract live starting slot counts from a platform settings snapshot (Yahoo
// rosterPositions array or Sleeper map). Preferring live settings prevents
// stale imported profile.starters (e.g. FLEX:2 when Yahoo has W/R/T:1) from
// generating false empty-slot alerts.
export function starterCountsFromSettings(rosterPositions, sport = 'nfl') {
  if (!rosterPositions) return null;
  const counts = {};
  if (Array.isArray(rosterPositions)) {
    for (const rp of rosterPositions) {
      if (!rp || rp.isStarting === false) continue;
      const key = normalizeSlotKey(rp.position, sport);
      const n = Number(rp.count);
      if (!key || key === BENCH_SLOT || RESERVE_SLOT_RE.test(key) || !(n > 0)) continue;
      counts[key] = (counts[key] || 0) + n;
    }
  } else if (typeof rosterPositions === 'object') {
    for (const [k, v] of Object.entries(rosterPositions)) {
      const key = normalizeSlotKey(k, sport);
      const n = Number(v);
      if (!key || key === BENCH_SLOT || RESERVE_SLOT_RE.test(key) || !(n > 0)) continue;
      counts[key] = (counts[key] || 0) + n;
    }
  }
  return Object.keys(counts).length ? counts : null;
}

export function expectedStarterCounts(profile, settingsRosterPositions = null) {
  const sport = profile?.sport || 'nfl';
  const fromSettings = starterCountsFromSettings(settingsRosterPositions, sport);
  if (fromSettings) return fromSettings;
  const starters = profile?.starters || {};
  const counts = {};
  for (const [k, v] of Object.entries(starters)) {
    const key = normalizeSlotKey(k, sport);
    const n = Number(v);
    if (!key || key === BENCH_SLOT || RESERVE_SLOT_RE.test(key) || !(n > 0)) continue;
    counts[key] = (counts[key] || 0) + n;
  }
  return counts;
}

export function normalizeIntentionalBench(raw) {
  const list = Array.isArray(raw)
    ? raw
    : typeof raw === 'string'
      ? raw.split(/[\n,;]+/)
      : [];
  const seen = new Set();
  const out = [];
  for (const item of list) {
    const clean = String(item || '').trim().slice(0, 80);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= 25) break;
  }
  return out;
}

function playerKeyOf(p) {
  return String(p?.player_key || p?.provider_player_id || p?.name || '').trim();
}

function playerStatusCode(p) {
  return String(p?.injury_status || p?.status || '').trim().toUpperCase();
}

function compactRosterRows(roster = []) {
  return roster.map((p) => ({
    player_key: playerKeyOf(p),
    name: String(p.name || ''),
    pos: String(p.pos || ''),
    team: String(p.team || ''),
    roster_slot: String(p.roster_slot || '').toUpperCase(),
    injury_status: String(p.injury_status || ''),
  }));
}

function lookupStartWorthiness(startWorthiness, player) {
  if (!startWorthiness || !player) return null;
  const pk = playerKeyOf(player);
  const pkLower = pk.toLowerCase();
  const rawName = String(player.name || '').trim();
  const lowerName = rawName.toLowerCase();
  const nk = normPlayerKey(rawName);

  if (startWorthiness.evaluationsByKey || startWorthiness.evaluationsByName) {
    const byKey = startWorthiness.evaluationsByKey || {};
    const byName = startWorthiness.evaluationsByName || {};
    if (pk && byKey[pk]) return byKey[pk];
    if (pkLower && byKey[pkLower]) return byKey[pkLower];
    if (nk && byName[nk]) return byName[nk];
    if (lowerName && byName[lowerName]) return byName[lowerName];
    if (rawName && byName[rawName]) return byName[rawName];
    return null;
  }

  if (startWorthiness instanceof Map) {
    return (
      (pk && (startWorthiness.get(pk) || startWorthiness.get(pkLower))) ||
      (nk && startWorthiness.get(nk)) ||
      (lowerName && startWorthiness.get(lowerName)) ||
      (rawName && startWorthiness.get(rawName)) ||
      null
    );
  }

  if (typeof startWorthiness === 'object') {
    return (
      (pk && (startWorthiness[pk] || startWorthiness[pkLower])) ||
      (nk && startWorthiness[nk]) ||
      (lowerName && startWorthiness[lowerName]) ||
      (rawName && startWorthiness[rawName]) ||
      null
    );
  }
  return null;
}

function summarizeWorthiness(ev) {
  if (!ev || typeof ev !== 'object') return null;
  return {
    verdict: ev.verdict || 'UNCERTAIN',
    score: ev.score ?? null,
    threshold: ev.threshold ?? null,
    tier: ev.tier ?? null,
    capPressure: ev.capPressure ?? null,
    hurtsCategories: Array.isArray(ev.hurtsCategories) ? ev.hurtsCategories : [],
    helpsCategories: Array.isArray(ev.helpsCategories) ? ev.helpsCategories : [],
    reasons: Array.isArray(ev.reasons) ? ev.reasons : [],
  };
}

// Audit a single day's (or NFL week's) Yahoo roster against schedule, injuries,
// recent acquisitions, and prior saved lineup for that same date.
export function auditSingleDayLineup({
  date,
  roster = [],
  playingTeams = null,
  profile = {},
  previousDateRoster = null,
  recentMyMoves = [],
  currentWeek = null,
  settingsRosterPositions = null,
  lineupMode = null,
  startWorthiness = null,
}) {
  const sport = profile?.sport || 'nfl';
  const isDaily = sport === 'nba' || sport === 'nhl';
  const isRotoGamesCap =
    profile?.scoringMode === 'roto' ||
    profile?.gamesCap != null ||
    profile?.maxGamesPlayed != null ||
    profile?.ignoreIdleSwaps === true ||
    lineupMode?.ignoreIdleSwaps === true;
  const efficiencyMode = lineupMode?.efficiencyMode === true || profile?.efficiencyMode === true;
  const suppressIdleAction = isRotoGamesCap || efficiencyMode;
  const issues = [];
  const advisories = [];
  const uncertainty = [];

  if (!Array.isArray(roster) || !roster.length) {
    return {
      date,
      complete: false,
      issues: [],
      advisories: [],
      uncertainty: [`No roster rows returned for ${date}.`],
      compactRoster: [],
    };
  }

  const hasSlots = roster.some((p) => p.roster_slot);
  if (!hasSlots) {
    return {
      date,
      complete: false,
      issues: [],
      advisories: [],
      uncertainty: [`Roster for ${date} is missing lineup slots (roster_slot).`],
      compactRoster: compactRosterRows(roster),
    };
  }

  let scheduleResolved = true;
  let playingSet = null;
  if (isDaily) {
    if (Array.isArray(playingTeams)) {
      playingSet = new Set(playingTeams.map((t) => normalizeTeamCode(t, sport)).filter(Boolean));
    } else {
      scheduleResolved = false;
      uncertainty.push(`Schedule unresolved for ${date}; cannot verify playing vs. idle starters.`);
    }
  }

  const hasGame = (p) => {
    if (isDaily) {
      if (!playingSet) return null;
      const code = normalizeTeamCode(p.team, sport);
      if (!code) return null;
      return playingSet.has(code);
    }
    if (currentWeek != null && p.bye_week != null && String(p.bye_week) !== '' && Number(p.bye_week) === Number(currentWeek)) {
      return false;
    }
    return true;
  };

  const activeStarters = [];
  const bench = [];
  for (const p of roster) {
    const slot = String(p.roster_slot || '').trim().toUpperCase();
    if (!slot || RESERVE_SLOT_RE.test(slot)) continue;
    if (slot === BENCH_SLOT) bench.push(p);
    else activeStarters.push({ ...p, _slot: slot });
  }

  // Healthy bench players who actually have a game on `date` (for daily leagues,
  // requires resolved schedule so we never fabricate games). Players listed in
  // `lineupMode.intentionalBench` (e.g. deliberate games-cap roto holds) are kept
  // out of ACTION_REQUIRED alerts and logged transparently as a quiet advisory.
  const intentionalBenchList = normalizeIntentionalBench(
    lineupMode?.intentionalBench ?? profile?.intentionalBench
  );
  const intentionalBenchSet = new Set(intentionalBenchList.map((n) => n.toLowerCase()));
  const isIntentionallyBenched = (p) => {
    if (!intentionalBenchSet.size) return false;
    const nm = String(p?.name || '').trim().toLowerCase();
    const pk = playerKeyOf(p).toLowerCase();
    return (nm && intentionalBenchSet.has(nm)) || (pk && intentionalBenchSet.has(pk));
  };
  const allHealthyPlayingBench = bench.filter((p) => {
    if (playerAvailability(playerStatusCode(p)) !== '') return false;
    const plays = hasGame(p);
    return plays === true;
  });
  const heldPlayingBench = allHealthyPlayingBench.filter((p) => isIntentionallyBenched(p));
  const nonHeldPlayingBench = allHealthyPlayingBench.filter((p) => !isIntentionallyBenched(p));

  const autoSkippedBench = [];
  const healthyPlayingBench = [];
  for (const p of nonHeldPlayingBench) {
    const ev = isRotoGamesCap && startWorthiness ? lookupStartWorthiness(startWorthiness, p) : null;
    if (ev && ev.verdict === 'SKIP_CAP_PRESERVE') {
      autoSkippedBench.push({ player: p, worthiness: summarizeWorthiness(ev) });
    } else {
      healthyPlayingBench.push(p);
    }
  }
  const formatReplacement = (c) => {
    const ev = isRotoGamesCap && startWorthiness ? lookupStartWorthiness(startWorthiness, c) : null;
    const w = summarizeWorthiness(ev);
    return {
      player_key: playerKeyOf(c),
      name: c.name,
      pos: c.pos,
      team: c.team,
      ...(w ? { worthiness: w } : {}),
    };
  };
  const excludedHoldMatches = [];

  // Track recent acquisitions/drops on my team.
  const recentAcquiredKeys = new Set(
    (recentMyMoves || [])
      .filter((m) => m.direction === 'acquired')
      .map((m) => String(m.player_key || m.name || '').toLowerCase())
  );
  const recentDroppedKeys = new Set(
    (recentMyMoves || [])
      .filter((m) => m.direction === 'dropped_or_traded')
      .map((m) => String(m.player_key || m.name || '').toLowerCase())
  );
  const hasRecentMyMove = recentAcquiredKeys.size > 0 || recentDroppedKeys.size > 0;

  // 1. Open legal starter slots (fewer active starters in a slot than league allows).
  // Normalize platform aliases (e.g. Yahoo NFL `W/R/T` <-> profile `FLEX`, `DEF` <-> `DST`,
  // `Q/W/R/T` <-> `SUPERFLEX`, NBA/NHL `UT` <-> `UTIL`) before comparing counts.
  const expected = expectedStarterCounts(profile, settingsRosterPositions);
  const actualCounts = {};
  for (const s of activeStarters) {
    const key = normalizeSlotKey(s._slot, sport);
    actualCounts[key] = (actualCounts[key] || 0) + 1;
  }

  const openSlots = [];
  const rotoCapSkipMatches = [];
  for (const [slotKey, want] of Object.entries(expected)) {
    const have = actualCounts[slotKey] || 0;
    if (have < want) {
      openSlots.push({ slot: slotKey, missing: want - have });
      const candidates = healthyPlayingBench.filter((b) => slotAcceptsPlayer(slotKey, b, sport));
      if (candidates.length) {
        issues.push({
          code: 'empty_starter_slot',
          date,
          slot: slotKey,
          missingCount: want - have,
          replacements: candidates.map(formatReplacement),
          message: `${date}: ${want - have} empty ${slotKey} slot(s) while eligible bench player(s) play (${candidates.map((c) => c.name).join(', ')}).`,
        });
      }
      const autoSkippedFits = autoSkippedBench.filter((entry) => slotAcceptsPlayer(slotKey, entry.player, sport));
      for (const skipped of autoSkippedFits) {
        rotoCapSkipMatches.push({
          slot: slotKey,
          starter: null,
          targetLabel: `empty ${slotKey} slot`,
          skippedPlayer: {
            player_key: playerKeyOf(skipped.player),
            name: skipped.player.name,
            pos: skipped.player.pos,
            team: skipped.player.team,
          },
          worthiness: skipped.worthiness,
        });
      }
      if (!candidates.length && heldPlayingBench.length) {
        const heldFits = heldPlayingBench.filter((b) => slotAcceptsPlayer(slotKey, b, sport));
        if (heldFits.length) {
          excludedHoldMatches.push({
            kind: 'empty_slot',
            slot: slotKey,
            target: `empty ${slotKey} slot`,
            heldPlayers: heldFits.map((c) => c.name),
          });
        }
      }
    }
  }

  // 2. Confirmed OUT / INJ starters (never Q / GTD alone) when an eligible healthy
  // bench player has a game; and idle starters on daily leagues when a bench player plays.
  // Idle starters are grouped into ONE concise issue per date so a bench of 2 playing
  // players against 6 off starters stays glanceable instead of 6 duplicate alerts.
  const idleOrOutSlots = [];
  const idleStarterMatches = [];
  const idleBenchMap = new Map();
  for (const starter of activeStarters) {
    const status = playerStatusCode(starter);
    const avail = playerAvailability(status);
    const plays = hasGame(starter);
    const candidates = healthyPlayingBench.filter((b) => slotAcceptsPlayer(starter._slot, b, sport));

    if (avail === 'out') {
      idleOrOutSlots.push({ slot: starter._slot, starter });
      if (candidates.length) {
        const nbaOutSingleGame = sport === 'nba' && status === 'O';
        issues.push({
          code: 'injured_starter_with_replacement',
          date,
          slot: starter._slot,
          starter: { player_key: playerKeyOf(starter), name: starter.name, status, team: starter.team },
          replacements: candidates.map(formatReplacement),
          nuance: nbaOutSingleGame ? 'nba_out_check_return' : null,
          message: `${date}: ${starter.name} (${status}) is starting at ${starter._slot} while healthy bench option(s) play (${candidates.map((c) => c.name).join(', ')}).`,
        });
      }
      const autoSkippedFits = autoSkippedBench.filter((entry) => slotAcceptsPlayer(starter._slot, entry.player, sport));
      for (const skipped of autoSkippedFits) {
        rotoCapSkipMatches.push({
          slot: starter._slot,
          starter: { player_key: playerKeyOf(starter), name: starter.name, status, team: starter.team },
          targetLabel: `${starter._slot} ${starter.name} (${status})`,
          skippedPlayer: {
            player_key: playerKeyOf(skipped.player),
            name: skipped.player.name,
            pos: skipped.player.pos,
            team: skipped.player.team,
          },
          worthiness: skipped.worthiness,
        });
      }
      if (!candidates.length && heldPlayingBench.length) {
        const heldFits = heldPlayingBench.filter((b) => slotAcceptsPlayer(starter._slot, b, sport));
        if (heldFits.length) {
          excludedHoldMatches.push({
            kind: 'injured_starter',
            slot: starter._slot,
            target: `${starter._slot} ${starter.name} (${status})`,
            heldPlayers: heldFits.map((c) => c.name),
          });
        }
      }
    } else if (isDaily && plays === false) {
      idleOrOutSlots.push({ slot: starter._slot, starter });
      if (candidates.length) {
        idleStarterMatches.push({
          slot: starter._slot,
          player_key: playerKeyOf(starter),
          name: starter.name,
          team: starter.team,
        });
        for (const c of candidates) {
          const ck = playerKeyOf(c);
          if (!idleBenchMap.has(ck)) {
            idleBenchMap.set(ck, { player_key: ck, name: c.name, pos: c.pos, team: c.team });
          }
        }
      }
    } else if (!isDaily && plays === false) {
      if (candidates.length) {
        issues.push({
          code: 'bye_starter_with_replacement',
          date,
          slot: starter._slot,
          starter: { player_key: playerKeyOf(starter), name: starter.name, bye_week: starter.bye_week },
          replacements: candidates.map((c) => ({ player_key: playerKeyOf(c), name: c.name, pos: c.pos, team: c.team })),
          message: `${date}: ${starter.name} is on bye at ${starter._slot} while eligible bench player(s) are active (${candidates.map((c) => c.name).join(', ')}).`,
        });
      } else if (heldPlayingBench.length) {
        const heldFits = heldPlayingBench.filter((b) => slotAcceptsPlayer(starter._slot, b, sport));
        if (heldFits.length) {
          excludedHoldMatches.push({
            kind: 'bye_starter',
            slot: starter._slot,
            target: `${starter._slot} ${starter.name} (bye)`,
            heldPlayers: heldFits.map((c) => c.name),
          });
        }
      }
    }
  }
  // Group automatic games-cap skip recommendations into ONE concise advisory per
  // date so multiple skipped bench options across injured starters stay glanceable.
  if (rotoCapSkipMatches.length === 1) {
    const m = rotoCapSkipMatches[0];
    const reasonStr = (m.worthiness?.reasons || []).join(', ');
    advisories.push({
      code: 'roto_cap_skip_recommended',
      date,
      slot: m.slot,
      starter: m.starter,
      skippedPlayer: m.skippedPlayer,
      skippedPlayers: [{ ...m.skippedPlayer, reasons: m.worthiness?.reasons || [] }],
      worthiness: m.worthiness,
      message: `${date}: Skipping ${m.skippedPlayer.name} for ${m.targetLabel} to preserve games cap${reasonStr ? ` — ${reasonStr}.` : '.'}`,
    });
  } else if (rotoCapSkipMatches.length > 1) {
    const uniquePlayers = new Map();
    const uniqueTargets = [];
    for (const m of rotoCapSkipMatches) {
      const pk = m.skippedPlayer.player_key || m.skippedPlayer.name;
      if (!uniquePlayers.has(pk)) {
        uniquePlayers.set(pk, { ...m.skippedPlayer, reasons: m.worthiness?.reasons || [], worthiness: m.worthiness });
      }
      if (!uniqueTargets.includes(m.targetLabel)) uniqueTargets.push(m.targetLabel);
    }
    const playersList = [...uniquePlayers.values()].sort((a, b) => a.name.localeCompare(b.name));
    const capHeadline = playersList[0]?.reasons?.[0] || 'tight games cap';
    advisories.push({
      code: 'roto_cap_skip_recommended',
      date,
      slot: uniqueTargets.length === 1 ? rotoCapSkipMatches[0].slot : null,
      targets: uniqueTargets,
      skippedPlayers: playersList,
      message: `${date}: Skipping ${playersList.length} bench option(s) for ${uniqueTargets.join(', ')} to preserve games cap (${capHeadline}): ${playersList.map((p) => p.name).join(', ')}.`,
    });
  }
  if (excludedHoldMatches.length) {
    const heldNames = [...new Set(excludedHoldMatches.flatMap((m) => m.heldPlayers))].sort();
    const targets = excludedHoldMatches.map((m) => m.target).join(', ');
    advisories.push({
      code: 'intentional_bench_excluded',
      date,
      heldPlayers: heldNames,
      matches: excludedHoldMatches,
      message: `${date}: Deliberately benched player(s) (${heldNames.join(', ')}) skipped for ${targets} [intentional bench hold].`,
    });
  }
  // Games-cap roto leagues (e.g. Game of Zones, Yahoo Public Prize Roto) and
  // H2H efficiency/negative-category weeks (protecting FG%, FT%, TO) downgrade
  // idle-starter bench swaps from ACTION_REQUIRED to a quiet advisory.
  if (idleStarterMatches.length && idleBenchMap.size) {
    const benchPlayers = [...idleBenchMap.values()].sort((a, b) => a.name.localeCompare(b.name));
    const benchNames = benchPlayers.map((b) => `${b.name}${b.team ? ` (${b.team})` : ''}`).join(', ');
    const starterList = idleStarterMatches.map((s) => `${s.slot} ${s.name}${s.team ? ` (${s.team})` : ''}`).join(', ');
    const reasonTag = efficiencyMode ? ' [efficiency mode]' : (isRotoGamesCap ? ' [games-cap roto]' : '');
    const entry = {
      code: 'idle_starter_with_playing_bench',
      date,
      slot: idleStarterMatches.length === 1 ? idleStarterMatches[0].slot : null,
      benchPlayers,
      idleStarters: idleStarterMatches,
      message: `${date}: ${benchPlayers.length} playing bench player(s) (${benchNames}) can replace idle starter(s): ${starterList}.${reasonTag}`,
    };
    if (suppressIdleAction) advisories.push(entry);
    else issues.push(entry);
  }

  // 3. Post-acquisition check: newly acquired player landed on bench while an open,
  // idle, or OUT starter slot can legally start them.
  if (recentAcquiredKeys.size > 0) {
    for (const b of healthyPlayingBench) {
      const id = playerKeyOf(b).toLowerCase();
      const nm = String(b.name || '').toLowerCase();
      if (!recentAcquiredKeys.has(id) && !recentAcquiredKeys.has(nm)) continue;
      const openFit = openSlots.find((o) => slotAcceptsPlayer(o.slot, b, sport));
      const idleFit = idleOrOutSlots.find((o) => slotAcceptsPlayer(o.slot, b, sport));
      if (openFit || idleFit) {
        const slot = openFit ? openFit.slot : idleFit.slot;
        issues.push({
          code: 'post_acquisition_benched',
          date,
          slot,
          player: { player_key: playerKeyOf(b), name: b.name, pos: b.pos, team: b.team },
          message: `${date}: newly acquired ${b.name} is on BN while ${slot} is open or inactive.`,
        });
      }
    }
  }

  // 4. Post-transaction lineup reset check: compare against previously saved
  // lineup for this exact date when a recent transaction happened.
  if (hasRecentMyMove && Array.isArray(previousDateRoster) && previousDateRoster.length) {
    const prevStarterMap = new Map();
    for (const row of previousDateRoster) {
      const slot = String(row.roster_slot || '').toUpperCase();
      if (!slot || slot === BENCH_SLOT || RESERVE_SLOT_RE.test(slot)) continue;
      prevStarterMap.set(playerKeyOf(row), { ...row, _slot: slot });
    }
    const demoted = [];
    for (const b of healthyPlayingBench) {
      const prevRow = prevStarterMap.get(playerKeyOf(b));
      if (!prevRow) continue;
      const openFit = openSlots.some((o) => slotAcceptsPlayer(o.slot, b, sport));
      const idleFit = idleOrOutSlots.some((o) => slotAcceptsPlayer(o.slot, b, sport));
      if (openFit || idleFit) {
        demoted.push({ player_key: playerKeyOf(b), name: b.name, previousSlot: prevRow._slot });
      }
    }
    if (demoted.length) {
      issues.push({
        code: 'post_transaction_lineup_reset',
        date,
        demoted,
        message: `${date}: lineup may have reset after a transaction (${demoted.map((d) => `${d.name} moved off ${d.previousSlot}`).join(', ')}).`,
      });
    }
  }

  // Flag if a recently dropped player is somehow still listed in an active slot (stale/mismatch).
  if (recentDroppedKeys.size > 0) {
    for (const s of activeStarters) {
      const id = playerKeyOf(s).toLowerCase();
      const nm = String(s.name || '').toLowerCase();
      if (recentDroppedKeys.has(id) || recentDroppedKeys.has(nm)) {
        issues.push({
          code: 'dropped_player_in_lineup',
          date,
          slot: s._slot,
          player: { player_key: playerKeyOf(s), name: s.name },
          message: `${date}: recently dropped player ${s.name} still appears in ${s._slot} (roster/transaction mismatch).`,
        });
      }
    }
  }

  return {
    date,
    complete: scheduleResolved,
    issues,
    advisories,
    uncertainty,
    compactRoster: compactRosterRows(roster),
  };
}

// Audit multiple dates (e.g., today + next 2 days for NBA/NHL, or current week
// for NFL) and produce the `lineupAudit` object consumed by coverage-ledger.js.
export function auditMultiDayLineups({
  rostersByDate = {},
  schedulesByDate = {},
  profile = {},
  previousLineupsByDate = {},
  recentMyMoves = [],
  currentWeek = null,
  settingsRosterPositions = null,
  lineupMode = null,
  startWorthiness = null,
  now = Date.now(),
}) {
  const dates = Object.keys(rostersByDate || {}).sort();
  if (!dates.length) {
    return {
      days: 0,
      dates: [],
      complete: false,
      issues: [],
      advisories: [],
      uncertainty: ['No dated rosters were fetched for lineup audit.'],
      byDate: {},
      lineupsByDate: {},
      auditedAt: now,
    };
  }

  const issues = [];
  const advisories = [];
  const uncertainty = [];
  const byDate = {};
  const lineupsByDate = {};
  let complete = true;

  for (const date of dates) {
    const res = auditSingleDayLineup({
      date,
      roster: rostersByDate[date],
      playingTeams: Object.prototype.hasOwnProperty.call(schedulesByDate || {}, date)
        ? schedulesByDate[date]
        : null,
      profile,
      previousDateRoster: previousLineupsByDate?.[date] || null,
      recentMyMoves,
      currentWeek,
      settingsRosterPositions,
      lineupMode,
      startWorthiness,
    });
    byDate[date] = {
      complete: res.complete,
      issueCount: res.issues.length,
      advisoryCount: res.advisories.length,
      uncertainty: res.uncertainty,
    };
    lineupsByDate[date] = res.compactRoster;
    if (!res.complete) complete = false;
    issues.push(...res.issues);
    advisories.push(...res.advisories);
    uncertainty.push(...res.uncertainty);
  }

  return {
    days: dates.length,
    dates,
    complete,
    issues,
    advisories,
    uncertainty,
    byDate,
    lineupsByDate,
    auditedAt: now,
  };
}

export async function lineupAuditContentHash(audit) {
  const { auditedAt, contentHash, ...rest } = audit || {};
  return sha256Hex(rest);
}
