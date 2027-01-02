// Tier-2 Waiver Opportunity Intelligence (pure, zero I/O).
// Combines newly dropped players + exact waiver clear dates (from league
// `waiver_time`), stuck-IR drop cost (Story 2/3 N+1 drop rule), REQ-30
// usable games after waiver clear (`claim-queue.js`), scale-normalized roto
// category gaps (`roto-server.js`), market roster%/trend signals, and
// reviewable player opinions (`player-opinions.js`). Strictly read-only.
import { effectiveUsableDates } from './claim-queue.js';
import { playerAvailability } from './player-status.js';
import { normPlayerKey } from './player-opinions.js';
import {
  CategoryGaps,
  PlayerPools,
  RotoForecast,
  SportConfig,
  loadSportPool,
} from './roto-server.js';

const RESERVE_SLOT_RE = /^(IR|IL|LTIR|NA|TAXI)\+?$/i;
const NBA_TEAM_ALIASES = { GS: 'GSW', NO: 'NOP', NOR: 'NOP', NY: 'NYK', PHO: 'PHX', SA: 'SAS', UTH: 'UTA', UTAH: 'UTA', WSH: 'WAS' };
const NHL_TEAM_ALIASES = { LA: 'LAK', NJ: 'NJD', SJ: 'SJS', TB: 'TBL', MON: 'MTL', CLB: 'CBJ', ANH: 'ANA', WAS: 'WSH' };

const round1 = (n) => (Number.isFinite(n) ? Math.round(n * 10) / 10 : 0);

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

function normalizeTeam(team, sport) {
  const code = String(team || '').trim().toUpperCase();
  if (!code) return '';
  if (sport === 'nba') return NBA_TEAM_ALIASES[code] || code;
  if (sport === 'nhl') return NHL_TEAM_ALIASES[code] || code;
  return code;
}

function teamScheduleDates(schedulesByTeam, team, sport) {
  if (!schedulesByTeam || typeof schedulesByTeam !== 'object') return null;
  const raw = String(team || '').trim().toUpperCase();
  const norm = normalizeTeam(raw, sport);
  if (norm && Array.isArray(schedulesByTeam[norm])) return schedulesByTeam[norm];
  if (raw && Array.isArray(schedulesByTeam[raw])) return schedulesByTeam[raw];
  return null;
}

// Compute exact waiver clear date in Pacific Time from a Yahoo/Sleeper drop
// timestamp and league `waiver_time` (days). Yahoo waivers hold a dropped
// player for N full calendar days after the drop date and clear overnight on
// `dropDatePt + (waiverDays + 1)`.
export function computeWaiverClearInfo(
  dropTimestamp,
  waiverDays = null,
  nowMs = Date.now(),
  destinationType = 'waivers'
) {
  const dest = String(destinationType || 'waivers').toLowerCase();
  const rawTs = Number(dropTimestamp);
  const tsMs = Number.isFinite(rawTs) && rawTs > 0 ? (rawTs < 1e12 ? rawTs * 1000 : rawTs) : null;
  const todayPt = localDatePt(nowMs);
  const days = waiverDays != null && String(waiverDays).trim() !== '' && Number.isFinite(Number(waiverDays))
    ? Math.max(0, Math.round(Number(waiverDays)))
    : null;

  if (dest === 'freeagents' || days === 0) {
    return {
      dropDate: tsMs ? localDatePt(tsMs) : null,
      clearDate: tsMs ? localDatePt(tsMs) : todayPt,
      waiverDays: days === 0 ? 0 : null,
      isLocked: false,
      label: 'Free agent (unlocked)',
    };
  }

  if (tsMs && days != null && days > 0) {
    const dropDate = localDatePt(tsMs);
    const clearDate = shiftIsoDate(dropDate, days + 1);
    const isLocked = clearDate > todayPt;
    return {
      dropDate,
      clearDate,
      waiverDays: days,
      isLocked,
      label: isLocked ? `clears ${clearDate} (${days}d waivers)` : `cleared ${clearDate}`,
    };
  }

  return {
    dropDate: tsMs ? localDatePt(tsMs) : null,
    clearDate: null,
    waiverDays: days,
    isLocked: dest === 'waivers',
    label: dest === 'waivers' ? 'on waivers (clear time unknown)' : 'free agent',
  };
}

function lookupOpinion(opinionsDoc, name, preferredScope = 'redraft') {
  const records = Object.values(opinionsDoc?.records || {});
  if (!records.length) return null;
  const nk = normPlayerKey(name);
  if (!nk) return null;
  const matches = records.filter((r) => r && normPlayerKey(r.player) === nk);
  if (!matches.length) return null;
  matches.sort((a, b) => {
    const aScope = a.scope === preferredScope ? 1 : 0;
    const bScope = b.scope === preferredScope ? 1 : 0;
    if (aScope !== bScope) return bScope - aScope;
    return (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0);
  });
  return matches[0];
}

function rosterActiveCapacity(profile, settingsRecord) {
  const positions = settingsRecord?.summary?.rosterPositions;
  if (Array.isArray(positions) && positions.length) {
    let total = 0;
    for (const rp of positions) {
      const pos = String(rp?.position || '').trim().toUpperCase();
      const cnt = Number(rp?.count) || 0;
      if (!pos || cnt <= 0 || RESERVE_SLOT_RE.test(pos)) continue;
      total += cnt;
    }
    if (total > 0) return total;
  }
  const profSize = Number(profile?.rosterSize || profile?.rounds);
  return Number.isFinite(profSize) && profSize > 0 ? profSize : null;
}

export function buildContestedNeeds(rotoCurrent, sport, profile) {
  if (!rotoCurrent || !Array.isArray(rotoCurrent.teams) || rotoCurrent.teams.length < 2) return [];
  if (sport !== 'nba' && sport !== 'nhl') return [];
  const categories = SportConfig.rotoCategories(sport, profile);
  if (!categories.length) return [];
  const standings = RotoForecast.standings(rotoCurrent.teams, categories);
  const gaps = CategoryGaps.categoryGaps(standings, categories);
  if (!gaps) return [];
  const opp = CategoryGaps.closestOpportunities(gaps, 3);
  const risk = CategoryGaps.mostAtRisk(gaps, 3);
  const map = new Map();
  for (const g of opp) {
    map.set(g.key, { key: g.key, weight: 1, opportunity: true, atRisk: false });
  }
  for (const g of risk) {
    const prev = map.get(g.key);
    map.set(g.key, { key: g.key, weight: (prev?.weight || 0) + 1, opportunity: Boolean(prev?.opportunity), atRisk: true });
  }
  return [...map.values()];
}

function scorePoolCategoryFit(poolPlayer, sport, profile, contestedNeeds) {
  if (!poolPlayer || !contestedNeeds.length || (sport !== 'nba' && sport !== 'nhl')) {
    return { bonus: 0, helps: [], hurts: [] };
  }
  const categories = SportConfig.rotoCategories(sport, profile);
  const gp = SportConfig.statGames(poolPlayer);
  const pg = SportConfig.scaledStats(sport, poolPlayer, 1, gp) || {};
  const catMap = new Map(categories.map((c) => [c.key, c]));

  // Transparent per-game NBA/NHL benchmarks for quick free-agent fit screening.
  const nbaBench = { pts: 13.5, reb: 5.0, ast: 3.5, stl: 1.0, blk: 0.7, tpm: 1.7, to: 2.1, 'FG%': 0.465, 'FT%': 0.79 };
  const nhlBench = { g: 0.28, a: 0.42, ppp: 0.22, sog: 2.4, hit: 1.5, blk: 1.1, pm: 0.05 };
  const bench = sport === 'nba' ? nbaBench : nhlBench;

  let bonus = 0;
  const helps = [];
  const hurts = [];
  for (const need of contestedNeeds) {
    const cat = catMap.get(need.key);
    if (!cat) continue;
    if (cat.ratio) {
      const num = Number(pg[cat.ratio.numerator]) || 0;
      const den = Number(pg[cat.ratio.denominator]) || 0;
      if (den <= 0.5) continue;
      const rate = num / den;
      const target = bench[cat.key];
      if (target == null) continue;
      const diff = cat.lowerBetter ? target - rate : rate - target;
      if (diff >= 0.025) {
        bonus += 5 * need.weight;
        helps.push(cat.key);
      } else if (diff <= -0.03) {
        bonus -= 5 * need.weight;
        hurts.push(cat.key);
      }
    } else {
      const val = Number(pg[cat.stat]);
      const target = bench[cat.stat];
      if (!Number.isFinite(val) || target == null) continue;
      if (cat.lowerBetter) {
        if (val <= target * 0.75) {
          bonus += 4 * need.weight;
          helps.push(cat.key);
        } else if (val >= target * 1.25) {
          bonus -= 4 * need.weight;
          hurts.push(cat.key);
        }
      } else if (val >= target * 1.15) {
        bonus += 5 * need.weight;
        helps.push(cat.key);
      }
    }
  }
  return { bonus: Math.max(-15, Math.min(20, bonus)), helps, hurts };
}

export function evaluateWaiverOpportunities({
  leagueId = 'unknown',
  profile = {},
  snapshot = null,
  settingsRecord = null,
  txnScan = null,
  irState = null,
  rotoCurrent = null,
  schedulesByTeam = null,
  playerPool = null,
  opinionsDoc = null,
  yahooRosterStats = null,
  keeperHolds = [], // names not offered as a drop
  holdReleases = {}, // pickup name -> held names it may replace
  now = Date.now(),
  limit = 15,
} = {}) {
  const held = new Set(keeperHolds);
  const sport = String(profile?.sport || 'nfl').toLowerCase();
  const leagueName = profile?.name || leagueId;
  const format = [profile?.scoringMode || profile?.scoringLabel || '', profile?.leagueType || ''].filter(Boolean).join(' / ') || 'standard';
  const todayPt = localDatePt(now);
  const windowEnd = shiftIsoDate(todayPt, 6);
  const rules = settingsRecord?.summary?.rules || {};
  const waiverDays = rules.waiver_time != null && String(rules.waiver_time).trim() !== ''
    ? Number(rules.waiver_time)
    : null;
  const maxWeeklyAdds = rules.max_weekly_adds != null && String(rules.max_weekly_adds).trim() !== ''
    ? Number(rules.max_weekly_adds)
    : null;
  const usesFaab = rules.uses_faab === '1' || profile?.usesFaab === true;

  // 1. Drop-cost & stuck-IR calculation (Story 2 & Story 3 rules).
  const roster = Array.isArray(snapshot?.roster) ? snapshot.roster : [];
  const activeRosterCount = roster.filter((p) => !RESERVE_SLOT_RE.test(String(p?.roster_slot || '').trim())).length;
  const activeCapacity = rosterActiveCapacity(profile, settingsRecord);
  const openRosterSpots = activeCapacity != null && activeRosterCount > 0
    ? Math.max(0, activeCapacity - activeRosterCount)
    : 0;
  const stuckIrPlayers = Object.values(irState?.open || {}).map((p) => ({
    name: p.name,
    slot: p.slot || 'IR',
    status: p.status || 'healthy',
  }));
  const stuckIrCount = stuckIrPlayers.length;
  const requiredDropsForOneAdd = (openRosterSpots > 0 ? 0 : 1) + stuckIrCount;
  const dropCostWarning = stuckIrCount > 0
    ? `${stuckIrCount} player(s) in IR/IL may no longer qualify (${stuckIrPlayers.map((p) => p.name).join(', ')}): adding 1 player requires ${requiredDropsForOneAdd} drop(s) unless IR eligibility changes.`
    : null;

  const dropCost = {
    activeRosterCount,
    activeCapacity,
    openRosterSpots,
    stuckIrCount,
    stuckIrPlayers,
    requiredDropsForOneAdd,
    warning: dropCostWarning,
  };

  // 2. Contested roto category needs & sport player pool (when NBA/NHL).
  const contestedCategories = buildContestedNeeds(rotoCurrent, sport, profile);
  const pool =
    Array.isArray(playerPool) && playerPool.length
      ? playerPool
      : (sport === 'nba' || sport === 'nhl'
          ? loadSportPool(sport, {
              playersCsv: profile?.playersCsv,
              platformEligibility: profile?.platformEligibility,
            })
          : []);
  const platform = profile?.platform || 'yahoo';
  const preferredScope =
    profile?.leagueType === 'dynasty' || profile?.leagueType === 'keeper' ? profile.leagueType : 'redraft';

  // 3. Build newly dropped watchlist with exact waiver clear dates.
  const recentDrops = Array.isArray(txnScan?.recentDrops) ? txnScan.recentDrops : [];
  const dropByKey = new Map();
  const newlyDroppedWatchlist = [];
  for (const d of recentDrops) {
    if (!d || !d.name) continue;
    const clearInfo = computeWaiverClearInfo(d.timestamp, waiverDays, now, d.destination_type);
    const sched = teamScheduleDates(schedulesByTeam, d.team, sport);
    const effectiveClear = clearInfo.clearDate || todayPt;
    const usableDates = sched ? effectiveUsableDates(sched, effectiveClear, windowEnd) : null;
    const opinion = lookupOpinion(opinionsDoc, d.name, preferredScope);
    const item = {
      player_key: d.player_key || '',
      name: d.name,
      pos: d.pos || '',
      team: d.team || '',
      droppedAt: d.timestamp || null,
      byMe: Boolean(d.byMe),
      clearDate: clearInfo.clearDate,
      waiverLocked: clearInfo.isLocked,
      clearLabel: clearInfo.label,
      usableGames7d: usableDates ? usableDates.length : null,
      opinion: opinion ? { stance: opinion.stance, confidence: opinion.confidence, reasoning: opinion.reasoning } : null,
    };
    newlyDroppedWatchlist.push(item);
    const pk = String(d.player_key || '').trim();
    const nk = normPlayerKey(d.name);
    if (pk && !dropByKey.has(pk)) dropByKey.set(pk, item);
    if (nk && !dropByKey.has(nk)) dropByKey.set(nk, item);
  }
  newlyDroppedWatchlist.sort((a, b) => (b.droppedAt || 0) - (a.droppedAt || 0));

  // 4. Merge available pool + newly dropped players (excluding already rostered).
  const myRosterKeys = new Set(roster.map((p) => String(p?.player_key || '').trim()).filter(Boolean));
  const myRosterNames = new Set(roster.map((p) => normPlayerKey(p?.name)).filter(Boolean));

  const mergedMap = new Map();
  const addRawCandidate = (c) => {
    const name = String(c?.name || '').trim();
    if (!name) return;
    const pk = String(c?.player_key || c?.provider_player_id || '').trim();
    const nk = normPlayerKey(name);
    if ((pk && myRosterKeys.has(pk)) || (nk && myRosterNames.has(nk))) return;
    const id = pk || nk;
    const prev = mergedMap.get(id);
    if (!prev) {
      mergedMap.set(id, { ...c, player_key: pk, name });
    } else {
      mergedMap.set(id, {
        ...prev,
        ...c,
        player_key: prev.player_key || pk,
        roster_pct: c.roster_pct !== '' && c.roster_pct != null ? c.roster_pct : prev.roster_pct,
        roster_trend: c.roster_trend !== '' && c.roster_trend != null ? c.roster_trend : prev.roster_trend,
        injury_status: c.injury_status || prev.injury_status || '',
        availability_status: prev.availability_status || c.availability_status || '',
      });
    }
  };

  for (const a of Array.isArray(snapshot?.available) ? snapshot.available : []) addRawCandidate(a);
  for (const d of newlyDroppedWatchlist) {
    if (d.byMe) continue;
    addRawCandidate({
      player_key: d.player_key,
      name: d.name,
      pos: d.pos,
      team: d.team,
      availability_status: d.waiverLocked ? 'W' : 'FA',
    });
  }

  // 5. Score & explain every candidate.
  const scored = [];
  for (const raw of mergedMap.values()) {
    const pk = String(raw.player_key || '').trim();
    const nk = normPlayerKey(raw.name);
    const dropRec = (pk && dropByKey.get(pk)) || dropByKey.get(nk) || null;
    const injuryStatus = String(raw.injury_status || raw.status || '').trim().toUpperCase();
    const availFlag = playerAvailability(injuryStatus);
    const injuredLongTerm = availFlag === 'out';

    const rosterPct = Number.isFinite(Number(raw.roster_pct)) && String(raw.roster_pct).trim() !== ''
      ? Number(raw.roster_pct)
      : null;
    const rosterTrend = Number.isFinite(Number(raw.roster_trend)) && String(raw.roster_trend).trim() !== ''
      ? Number(raw.roster_trend)
      : null;

    const poolPlayer = pool.length ? SportConfig.findPlayer(pool, raw.name, raw.pos, platform, PlayerPools) : null;
    const poolRank = poolPlayer ? Number(poolPlayer.myRank || poolPlayer.ecr || poolPlayer.adp) || null : null;
    const catFit = scorePoolCategoryFit(poolPlayer, sport, profile, contestedCategories);

    const clearDate = dropRec?.clearDate || (raw.availability_status === 'W' ? null : todayPt);
    const sched = teamScheduleDates(schedulesByTeam, raw.team || poolPlayer?.team, sport);
    const usableDates = sched ? effectiveUsableDates(sched, clearDate || todayPt, windowEnd) : null;
    const usableGames7d = usableDates ? usableDates.length : null;

    const opinion = lookupOpinion(opinionsDoc, raw.name, preferredScope);

    let score = 0;
    const reasons = [];

    if (poolRank != null && poolRank > 0) {
      const rankScore = Math.max(0, 55 - Math.log2(poolRank) * 6.5);
      score += rankScore;
      if (poolRank <= 120) reasons.push(`top-${Math.ceil(poolRank / 10) * 10} pool rank (#${Math.round(poolRank)})`);
    }
    if (rosterPct != null && rosterPct > 0) {
      score += Math.min(28, rosterPct * 0.4);
      if (rosterPct >= 25) reasons.push(`${Math.round(rosterPct)}% rostered`);
    }
    if (rosterTrend != null && rosterTrend > 0) {
      score += Math.min(18, rosterTrend > 100 ? Math.log10(rosterTrend) * 6 : rosterTrend * 1.2);
      reasons.push(`trending (+${rosterTrend})`);
    }
    if (dropRec && !dropRec.byMe) {
      score += 12;
      reasons.push(`newly dropped (${dropRec.clearLabel})`);
    }
    if (catFit.bonus !== 0) {
      score += catFit.bonus;
      if (catFit.helps.length) reasons.push(`helps contested ${catFit.helps.join('/')}`);
      if (catFit.hurts.length) reasons.push(`hurts ${catFit.hurts.join('/')}`);
    }
    if (usableGames7d != null) {
      score += Math.min(12, usableGames7d * 3);
      if (usableGames7d >= 3) reasons.push(`${usableGames7d} usable games in 7d after unlock`);
      else if (usableGames7d === 0) reasons.push('0 usable games in 7d after unlock');
    }
    if (opinion) {
      if (['target', 'like'].includes(opinion.stance)) {
        score += 10;
        reasons.push(`saved opinion: ${opinion.stance}`);
      } else if (opinion.excluded || ['avoid', 'dislike', 'exclude'].includes(opinion.stance)) {
        score -= 8;
        reasons.push(`reviewable opinion: ${opinion.stance}`);
      }
    }
    if (injuredLongTerm) {
      score -= 35;
      reasons.push(`currently ${injuryStatus} (not immediate help)`);
    }

    scored.push({
      player_key: pk,
      name: raw.name,
      pos: raw.pos || '',
      team: raw.team || poolPlayer?.team || '',
      availabilityStatus: raw.availability_status || (dropRec?.waiverLocked ? 'W' : 'FA'),
      newlyDropped: Boolean(dropRec && !dropRec.byMe),
      clearDate,
      clearLabel: dropRec?.clearLabel || (raw.availability_status === 'W' ? 'on waivers' : 'free agent'),
      rosterPct,
      rosterTrend,
      poolRank,
      injuryStatus: injuryStatus || null,
      injuredLongTerm,
      usableGames7d,
      helpsCategories: catFit.helps,
      hurtsCategories: catFit.hurts,
      opinion: opinion ? { stance: opinion.stance, confidence: opinion.confidence, reasoning: opinion.reasoning } : null,
      score: round1(score),
      reasons,
    });
  }

  scored.sort((a, b) => b.score - a.score || (b.rosterPct ?? -1) - (a.rosterPct ?? -1) || a.name.localeCompare(b.name));
  const topCandidates = scored.slice(0, Math.max(1, Math.min(50, Number(limit) || 15)));
  const bestHealthy = topCandidates.find((c) => !c.injuredLongTerm) || null;

  // 5b. Rank own-roster drop candidates (Story 2/3 rules: K/DST replaceable by
  //     default; stuck IR players evaluated on equal footing with active roster;
  //     saved like/target opinions & top-75 core starters marked protected;
  //     optional live Yahoo season & last-month stats sharpen NBA/NHL drop order).
  const liveSeasonByKey = new Map();
  const liveSeasonByName = new Map();
  const liveRecentByKey = new Map();
  const liveRecentByName = new Map();
  for (const [k, row] of Object.entries(yahooRosterStats?.season?.byKey || yahooRosterStats?.season?.byPlayerKey || {})) {
    if (!row) continue;
    const pkKey = String(row.player_key || row.playerKey || k || '').trim();
    if (pkKey) liveSeasonByKey.set(pkKey, row);
    const rnk = normPlayerKey(row.name);
    if (rnk) liveSeasonByName.set(rnk, row);
  }
  for (const [k, row] of Object.entries(yahooRosterStats?.season?.byName || {})) {
    if (row && k && !liveSeasonByName.has(k)) liveSeasonByName.set(k, row);
  }
  for (const [k, row] of Object.entries(yahooRosterStats?.recent?.byKey || yahooRosterStats?.recent?.byPlayerKey || {})) {
    if (!row) continue;
    const pkKey = String(row.player_key || row.playerKey || k || '').trim();
    if (pkKey) liveRecentByKey.set(pkKey, row);
    const rnk = normPlayerKey(row.name);
    if (rnk) liveRecentByName.set(rnk, row);
  }
  for (const [k, row] of Object.entries(yahooRosterStats?.recent?.byName || {})) {
    if (row && k && !liveRecentByName.has(k)) liveRecentByName.set(k, row);
  }

  const stuckIrKeys = new Set(Object.keys(irState?.open || {}).map((k) => String(k).trim()));
  const stuckIrNames = new Set(stuckIrPlayers.map((p) => normPlayerKey(p.name)).filter(Boolean));
  const dropRanked = [];
  for (const r of roster) {
    const name = String(r?.name || '').trim();
    if (!name || held.has(name)) continue;
    const pk = String(r?.player_key || r?.provider_player_id || '').trim();
    const nk = normPlayerKey(name);
    const slot = String(r?.roster_slot || '').trim().toUpperCase();
    const isStuckIr = (pk && stuckIrKeys.has(pk)) || (nk && stuckIrNames.has(nk));
    // Validly injured IR players stay in IR — never suggest dropping them unless stuck.
    if (RESERVE_SLOT_RE.test(slot) && !isStuckIr) continue;

    const posTokens = String(r?.pos || '').toUpperCase().split(/[\s/|,]+/).filter(Boolean);
    const isKickerOrDst = sport === 'nfl' && posTokens.length > 0 && posTokens.every((t) => ['K', 'DEF', 'DST'].includes(t));
    const poolPlayer = pool.length ? SportConfig.findPlayer(pool, name, r.pos, platform, PlayerPools) : null;
    const poolRank = poolPlayer ? Number(poolPlayer.myRank || poolPlayer.ecr || poolPlayer.adp) || null : null;
    const opinion = lookupOpinion(opinionsDoc, name, preferredScope);
    const sched = teamScheduleDates(schedulesByTeam, r.team || poolPlayer?.team, sport);
    const usableGames7d = sched ? effectiveUsableDates(sched, todayPt, windowEnd).length : null;
    const isBench = slot === 'BN';
    const seasonRow = (pk && liveSeasonByKey.get(pk)) || liveSeasonByName.get(nk) || null;
    const recentRow = (pk && liveRecentByKey.get(pk)) || liveRecentByName.get(nk) || null;

    let dropScore = 0;
    const reasons = [];
    let tier = 'conditional';

    if (isKickerOrDst) {
      dropScore += 45;
      tier = 'replaceable';
      reasons.push('K/DST replaceable by default');
    } else if (poolRank != null && poolRank <= 75) {
      dropScore -= 45;
      tier = 'protected';
      reasons.push(`core starter rank (#${Math.round(poolRank)})`);
    } else if (poolRank != null && poolRank <= 140) {
      dropScore -= 10;
      reasons.push(`mid-tier rank (#${Math.round(poolRank)})`);
    } else if (poolRank != null) {
      dropScore += 22;
      tier = 'replaceable';
      reasons.push(`deep roster rank (#${Math.round(poolRank)})`);
    } else if (isBench || isStuckIr) {
      dropScore += 18;
      tier = 'replaceable';
      reasons.push(isStuckIr ? 'unranked stuck-IR depth' : 'bench depth');
    }

    if (isBench) {
      dropScore += 12;
      if (!reasons.includes('bench depth')) reasons.push('currently on BN');
    }
    if (isStuckIr) {
      dropScore += 10;
      reasons.push('stuck in IR/IL (blocks adds until resolved)');
    }
    if (usableGames7d != null && usableGames7d <= 2) {
      dropScore += 5;
      reasons.push(`light 7d schedule (${usableGames7d}g)`);
    }
    if (opinion) {
      if (['target', 'like'].includes(opinion.stance)) {
        dropScore -= 35;
        tier = 'protected';
        reasons.push(`saved opinion: ${opinion.stance}`);
      } else if (opinion.excluded || ['avoid', 'dislike', 'exclude'].includes(opinion.stance)) {
        dropScore += 20;
        if (tier !== 'protected') tier = 'replaceable';
        reasons.push(`reviewable opinion: ${opinion.stance}`);
      }
    }

    // Live Yahoo season & last-month form signals (NBA/NHL): promote cold/low-usage
    // depth in drop order and protect unranked breakout performers.
    let liveStats = null;
    if ((sport === 'nba' || sport === 'nhl') && (seasonRow || recentRow)) {
      const sGp = Number(seasonRow?.gp) || 0;
      const rGp = Number(recentRow?.gp) || 0;
      const sMpg = Number.isFinite(Number(seasonRow?.mpg)) ? Number(seasonRow.mpg) : null;
      const rMpg = Number.isFinite(Number(recentRow?.mpg)) ? Number(recentRow.mpg) : null;
      if (sGp > 0 || rGp > 0) {
        liveStats = {
          gp: sGp || null,
          mpg: sMpg != null ? round1(sMpg) : null,
          recentGp: rGp || null,
          recentMpg: rMpg != null ? round1(rMpg) : null,
        };
      }
      if (sport === 'nba') {
        const effMpg = rGp >= 3 && rMpg != null ? rMpg : (sGp >= 5 && sMpg != null ? sMpg : null);
        const sPts = Number(seasonRow?.perGameStats?.pts);
        const rPts = Number(recentRow?.perGameStats?.pts);
        if (effMpg != null && effMpg < 18 && tier !== 'protected') {
          dropScore += 10;
          if (tier === 'conditional') tier = 'replaceable';
          reasons.push(`low minutes (${effMpg.toFixed(1)} mpg)`);
        } else if (sGp >= 5 && rGp >= 3 && sMpg != null && sMpg >= 18 && rMpg != null && rMpg <= sMpg * 0.78) {
          dropScore += 8;
          reasons.push(`minutes down (${rMpg.toFixed(1)} vs ${sMpg.toFixed(1)} mpg)`);
        }
        if (sGp >= 5 && rGp >= 3 && Number.isFinite(sPts) && sPts >= 10 && Number.isFinite(rPts) && rPts <= sPts * 0.72) {
          dropScore += 6;
          reasons.push(`scoring slump (${rPts.toFixed(1)} vs ${sPts.toFixed(1)} pts/g)`);
        }
        if ((rGp >= 3 && ((rMpg != null && rMpg >= 32) || (Number.isFinite(rPts) && rPts >= 18))) ||
            (rGp < 3 && sGp >= 8 && ((sMpg != null && sMpg >= 32) || (Number.isFinite(sPts) && sPts >= 18)))) {
          dropScore -= 12;
          if (tier === 'replaceable' && !isStuckIr) tier = 'conditional';
          reasons.push('strong live NBA role');
        }
      } else if (sport === 'nhl') {
        const isGoalie = posTokens.includes('G') && !posTokens.some((t) => ['C', 'LW', 'RW', 'D'].includes(t));
        if (isGoalie && rGp >= 3) {
          const sa = Number(recentRow?.perGameStats?._shotsAgainst ?? recentRow?.perGameStats?.sa);
          const sv = Number(recentRow?.perGameStats?.sv);
          const rSv = Number.isFinite(Number(recentRow?.totals?.svPct))
            ? Number(recentRow.totals.svPct)
            : (Number.isFinite(sv) && Number.isFinite(sa) && sa > 0 ? sv / sa : NaN);
          const rGaa = Number.isFinite(Number(recentRow?.totals?.gaa))
            ? Number(recentRow.totals.gaa)
            : Number(recentRow?.perGameStats?._gaaNumerator);
          if ((Number.isFinite(rSv) && rSv < 0.885) || (Number.isFinite(rGaa) && rGaa > 3.5)) {
            dropScore += 8;
            reasons.push(`cold goalie form (${Number.isFinite(rSv) ? rSv.toFixed(3) + ' SV%' : rGaa.toFixed(2) + ' GAA'})`);
          } else if (Number.isFinite(rSv) && rSv >= 0.915 && (!Number.isFinite(rGaa) || rGaa <= 2.6)) {
            dropScore -= 12;
            if (tier === 'replaceable' && !isStuckIr) tier = 'conditional';
            reasons.push(`strong goalie form (${rSv.toFixed(3)} SV%)`);
          }
        } else if (!isGoalie && rGp >= 4) {
          const rPpg = (Number(recentRow?.perGameStats?.g) || 0) + (Number(recentRow?.perGameStats?.a) || 0);
          const rSog = Number(recentRow?.perGameStats?.sog) || 0;
          if (rPpg <= 0.3 && rSog < 1.8 && tier !== 'protected') {
            dropScore += 8;
            if (tier === 'conditional') tier = 'replaceable';
            reasons.push(`cold NHL output (${rPpg.toFixed(2)} pts/g, ${rSog.toFixed(1)} SOG)`);
          } else if (rPpg >= 0.85 || rSog >= 3.2) {
            dropScore -= 12;
            if (tier === 'replaceable' && !isStuckIr) tier = 'conditional';
            reasons.push(`strong NHL form (${rPpg.toFixed(2)} pts/g, ${rSog.toFixed(1)} SOG)`);
          }
        }
      }
    }

    dropRanked.push({
      player_key: pk,
      name,
      pos: r.pos || '',
      team: r.team || poolPlayer?.team || '',
      rosterSlot: slot || 'BN',
      tier,
      stuckIr: isStuckIr,
      poolRank,
      usableGames7d,
      ...(liveStats ? { liveStats } : {}),
      opinion: opinion ? { stance: opinion.stance, confidence: opinion.confidence, reasoning: opinion.reasoning } : null,
      dropScore: round1(dropScore),
      reasons,
    });
  }
  dropRanked.sort((a, b) => b.dropScore - a.dropScore || a.name.localeCompare(b.name));
  const suggestedDrops = dropRanked.slice(0, 6);

  const nonProtectedDrops = suggestedDrops.filter((d) => d.tier !== 'protected');
  const pairingDropNames = (requiredDropsForOneAdd > 0
    ? (nonProtectedDrops.length >= requiredDropsForOneAdd ? nonProtectedDrops : suggestedDrops).slice(0, requiredDropsForOneAdd)
    : []
  ).map((d) => d.name);

  const pairings = topCandidates
    .filter((c) => !c.injuredLongTerm)
    .slice(0, 5)
    .map((c) => ({
      addPlayer: c.name,
      clearDate: c.clearDate,
      clearLabel: c.clearLabel,
      requiredDrops: requiredDropsForOneAdd,
      suggestedDrops: pairingDropNames,
      ...(holdReleases[c.name] && { couldAlsoDrop: holdReleases[c.name] }),
      usableGames7d: c.usableGames7d,
      helpsCategories: c.helpsCategories,
    }));

  // 6. Honest "No move" determination.
  let recommendation = 'CANDIDATES_FOUND';
  let recommendationReason = '';
  if (!topCandidates.length || !bestHealthy) {
    recommendation = 'NO_MOVE_RECOMMENDED';
    recommendationReason = !topCandidates.length
      ? 'No available free agents or waiver targets cached for this league.'
      : 'No healthy immediate-help waiver candidates cleared screening.';
  } else if (requiredDropsForOneAdd >= 3 && bestHealthy.score < 65) {
    recommendation = 'NO_MOVE_RECOMMENDED';
    recommendationReason = `Adding 1 player requires ${requiredDropsForOneAdd} drops (${stuckIrCount} stuck IR player(s)), and top candidate ${bestHealthy.name} (score ${bestHealthy.score}) does not clear the multi-drop hurdle.`;
  } else if (requiredDropsForOneAdd >= 2 && bestHealthy.score < 45) {
    recommendation = 'NO_MOVE_RECOMMENDED';
    recommendationReason = `Adding 1 player requires ${requiredDropsForOneAdd} drops due to stuck IR, and no available target clears the 2-drop bar.`;
  } else {
    recommendationReason = `${topCandidates.length} candidate(s) ranked; top healthy target is ${bestHealthy.name} (${bestHealthy.clearLabel}).`;
  }

  const voiceParts = [
    `${leagueName} (${sport.toUpperCase()}): ${recommendation === 'NO_MOVE_RECOMMENDED' ? 'No move recommended.' : `Top target ${bestHealthy.name} (${bestHealthy.clearLabel}).`}`,
    dropCostWarning || (openRosterSpots > 0 ? `${openRosterSpots} open roster spot(s) available (0 drops needed).` : 'Full roster (1 drop needed per add).'),
  ];
  const lockedDrops = newlyDroppedWatchlist.filter((d) => !d.byMe && d.waiverLocked).slice(0, 3);
  if (lockedDrops.length) {
    voiceParts.push(`Upcoming unlocks: ${lockedDrops.map((d) => `${d.name} (${d.clearLabel})`).join(', ')}.`);
  }

  return {
    leagueId,
    leagueName,
    sport,
    format,
    waiverRule: {
      waiverDays,
      maxWeeklyAdds,
      usesFaab,
      waiverType: rules.waiver_type || null,
    },
    dropCost,
    suggestedDrops,
    keeperHolds: [...held],
    pairings,
    contestedCategories,
    newlyDroppedWatchlist: newlyDroppedWatchlist.slice(0, 20),
    candidates: topCandidates,
    recommendation,
    recommendationReason,
    voiceSummary: voiceParts.join(' '),
    evaluatedAt: now,
  };
}
