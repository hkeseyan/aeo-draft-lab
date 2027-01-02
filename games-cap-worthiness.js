// Automatic Games-Cap Start-Worthiness Engine for daily roto leagues.
// Pure module (zero I/O): combines games-cap tightness (RotoForecast),
// contested category gaps & fit (CategoryGaps + CategoryFit), recent-form
// slump/minutes ramp-up deltas, and roster-tier/opinion stash signals to
// decide automatically whether spending a scarce games-cap start on a bench
// player is worth it — fail-closed to UNCERTAIN whenever context is missing.
import {
  CategoryGaps,
  CategoryFit,
  RotoForecast,
  SportConfig,
  PlayerPools,
  buildServerRotoInput,
  loadSportPool,
} from './roto-server.js';
import { normPlayerKey } from './player-opinions.js';
import {
  blendLivePerGameStats,
  deriveRecentFormFromYahooStats,
  lookupYahooStatRow,
} from './yahoo-player-stats.js';

const EPS = 1e-9;
const RESERVE_SLOT_RE = /^(IR|IL|LTIR|NA|TAXI)\+?$/i;

const NBA_TEAM_ALIAS_GROUPS = [
  ['GSW', 'GS'],
  ['NOP', 'NOR', 'NO'],
  ['NYK', 'NY'],
  ['PHX', 'PHO'],
  ['SAS', 'SA'],
  ['UTA', 'UTH', 'UTAH'],
  ['WAS', 'WSH'],
];

const NHL_TEAM_ALIAS_GROUPS = [
  ['LAK', 'LA'],
  ['NJD', 'NJ'],
  ['SJS', 'SJ'],
  ['TBL', 'TB'],
  ['MTL', 'MON'],
  ['CBJ', 'CLB'],
  ['ANA', 'ANH'],
  ['WSH', 'WAS'],
];

const round2 = (n) => (Number.isFinite(n) ? Math.round(n * 100) / 100 : 0);
const round1 = (n) => (Number.isFinite(n) ? Math.round(n * 10) / 10 : 0);

function mean(arr) {
  return arr.length ? arr.reduce((s, v) => s + v, 0) / arr.length : 0;
}

function median(arr) {
  if (!arr.length) return 0;
  const sorted = arr.slice().sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function std(arr, m) {
  if (arr.length < 2) return 0;
  const v = arr.reduce((s, x) => s + (x - m) * (x - m), 0) / (arr.length - 1);
  return Math.sqrt(v);
}

function zScores(values) {
  const finite = values.filter(Number.isFinite);
  const m = mean(finite);
  const sd = std(finite, m);
  return values.map((v) => (Number.isFinite(v) && sd > EPS ? (v - m) / sd : 0));
}

function expandScheduleAliases(schedulesByTeam, sport) {
  if (!schedulesByTeam || typeof schedulesByTeam !== 'object') return null;
  const expanded = {};
  const groups = sport === 'nhl' ? NHL_TEAM_ALIAS_GROUPS : NBA_TEAM_ALIAS_GROUPS;
  const aliasMap = new Map();
  for (const grp of groups) {
    for (const code of grp) aliasMap.set(code, grp);
  }
  for (const [rawCode, dates] of Object.entries(schedulesByTeam)) {
    if (!Array.isArray(dates)) continue;
    const code = String(rawCode || '').trim().toUpperCase();
    if (!code) continue;
    expanded[code] = dates;
    const grp = aliasMap.get(code);
    if (grp) {
      for (const alt of grp) {
        if (!expanded[alt]) expanded[alt] = dates;
      }
    }
  }
  return Object.keys(expanded).length ? expanded : null;
}

// Mirrors CategoryFit's per-category signed rate so per-category helps/hurts
// attributions stay 100% consistent with CategoryFit.fitScores().
function categoryRate(players, c) {
  const dir = c.lowerBetter ? -1 : 1;
  if (c.ratio) {
    const totalNum = players.reduce((s, p) => s + (Number(p.perGameStats?.[c.ratio.numerator]) || 0), 0);
    const totalDen = players.reduce((s, p) => s + (Number(p.perGameStats?.[c.ratio.denominator]) || 0), 0);
    const teamRate = totalDen > EPS ? totalNum / totalDen : 0;
    return players.map((p) => {
      const den = Number(p.perGameStats?.[c.ratio.denominator]) || 0;
      if (den <= EPS) return 0;
      const num = Number(p.perGameStats?.[c.ratio.numerator]) || 0;
      return dir * (num / den - teamRate) * den;
    });
  }
  return players.map((p) => dir * (Number(p.perGameStats?.[c.stat]) || 0));
}

function buildContestedCategories(rotoCurrent, categories, teamId = null) {
  if (!rotoCurrent || !Array.isArray(rotoCurrent.teams) || rotoCurrent.teams.length < 2) {
    return { standings: null, gapsResult: null, contested: [] };
  }
  const standings = RotoForecast.standings(rotoCurrent.teams, categories);
  const gapsResult = CategoryGaps.categoryGaps(standings, categories, teamId);
  if (!gapsResult) return { standings, gapsResult: null, contested: [] };

  const opp = CategoryGaps.closestOpportunities(gapsResult, 3);
  const risk = CategoryGaps.mostAtRisk(gapsResult, 3);
  const map = new Map();
  for (const g of opp) {
    map.set(g.key, {
      key: g.key,
      label: g.label,
      weight: (map.get(g.key)?.weight || 0) + 1,
      opportunity: true,
      atRisk: false,
      gapToAhead: g.gapToAhead,
      cushionToBehind: g.cushionToBehind,
    });
  }
  for (const g of risk) {
    const prev = map.get(g.key);
    map.set(g.key, {
      key: g.key,
      label: g.label,
      weight: (prev?.weight || 0) + 1,
      opportunity: Boolean(prev?.opportunity),
      atRisk: true,
      gapToAhead: g.gapToAhead,
      cushionToBehind: g.cushionToBehind,
    });
  }
  // Include any remaining ratio/negative category (FG%, FT%, TO, SV%, GAA) within
  // <= 0.70 league SD of gaining or losing a standings point with partial weight
  // (0.5): unlike counting stats, a bad-efficiency or high-turnover bench start
  // actively hurts those categories even when 3+ counting races are tighter.
  const catByKey = new Map(categories.map((c) => [c.key, c]));
  for (const g of gapsResult.gaps || []) {
    if (map.has(g.key)) continue;
    const catDef = catByKey.get(g.key);
    if (!catDef || (!catDef.ratio && !catDef.lowerBetter)) continue;
    const nearOpp = g.normalizedGapToAhead != null && g.normalizedGapToAhead <= 0.7;
    const nearRisk = g.normalizedCushionToBehind != null && g.normalizedCushionToBehind <= 0.7;
    if (!nearOpp && !nearRisk) continue;
    map.set(g.key, {
      key: g.key,
      label: g.label,
      weight: nearOpp && nearRisk ? 0.75 : 0.5,
      opportunity: nearOpp,
      atRisk: nearRisk,
      gapToAhead: g.gapToAhead,
      cushionToBehind: g.cushionToBehind,
    });
  }
  return { standings, gapsResult, contested: [...map.values()] };
}

function lookupRecentForm(recentFormByPlayer, playerKey, name) {
  if (!recentFormByPlayer) return null;
  const nk = normPlayerKey(name);
  const lower = String(name || '').trim().toLowerCase();
  const pk = String(playerKey || '').trim();
  if (recentFormByPlayer instanceof Map) {
    return (
      (pk && (recentFormByPlayer.get(pk) || recentFormByPlayer.get(pk.toLowerCase()))) ||
      (name && recentFormByPlayer.get(name)) ||
      (lower && recentFormByPlayer.get(lower)) ||
      (nk && recentFormByPlayer.get(nk)) ||
      null
    );
  }
  if (typeof recentFormByPlayer === 'object') {
    if (pk && recentFormByPlayer[pk]) return recentFormByPlayer[pk];
    if (pk && recentFormByPlayer[pk.toLowerCase()]) return recentFormByPlayer[pk.toLowerCase()];
    if (name && recentFormByPlayer[name]) return recentFormByPlayer[name];
    if (lower && recentFormByPlayer[lower]) return recentFormByPlayer[lower];
    if (nk && recentFormByPlayer[nk]) return recentFormByPlayer[nk];
    for (const [k, v] of Object.entries(recentFormByPlayer)) {
      if (normPlayerKey(k) === nk) return v;
    }
  }
  return null;
}

function computeSlumpSignal(form) {
  if (!form || typeof form !== 'object') {
    return { score: 0, isSlumping: false, isRampUp: false, label: null, detail: null };
  }
  const recentRank = Number.isFinite(Number(form.recentRank)) ? Number(form.recentRank) : null;
  const baselineRank = Number.isFinite(Number(form.baselineRank)) ? Number(form.baselineRank) : null;
  const recentValue = Number.isFinite(Number(form.recentValue)) ? Number(form.recentValue) : null;
  const baselineValue = Number.isFinite(Number(form.baselineValue)) ? Number(form.baselineValue) : null;
  const recentMinutes = Number.isFinite(Number(form.recentMinutes)) ? Number(form.recentMinutes) : null;
  const baselineMinutes = Number.isFinite(Number(form.baselineMinutes)) ? Number(form.baselineMinutes) : null;

  let rankScore = 0;
  let valueScore = 0;
  let minScore = 0;
  let isRampUp = false;

  if (recentRank != null && baselineRank != null) {
    const delta = recentRank - baselineRank; // positive = worse recent rank
    if (delta >= 20) rankScore = -Math.min(1.0, (delta - 10) / 80);
    else if (delta <= -20) rankScore = Math.min(0.45, (Math.abs(delta) - 10) / 100);
  }

  if (recentValue != null && baselineValue != null) {
    const delta = recentValue - baselineValue;
    if (Math.abs(baselineValue) <= 10 && Math.abs(recentValue) <= 10) {
      if (delta <= -0.35) valueScore = -Math.min(1.0, Math.abs(delta) / 1.5);
      else if (delta >= 0.35) valueScore = Math.min(0.45, delta / 2.0);
    } else if (baselineValue > 0) {
      const rel = delta / baselineValue;
      if (rel <= -0.12) valueScore = -Math.min(1.0, Math.abs(rel) / 0.35);
      else if (rel >= 0.12) valueScore = Math.min(0.45, rel / 0.5);
    }
  }

  if (recentMinutes != null && baselineMinutes != null && baselineMinutes > 0 && recentMinutes >= 0) {
    const ratio = recentMinutes / baselineMinutes;
    if (ratio < 0.85) {
      minScore = -Math.min(0.9, (0.88 - ratio) / 0.35);
      if (ratio < 0.82) isRampUp = true;
    }
  }

  // Avoid double-counting identical rank + value slumps: take the dominant form
  // signal and blend any minutes ramp-up penalty on top.
  const formCore =
    rankScore < 0 || valueScore < 0
      ? Math.min(rankScore, valueScore) + 0.25 * Math.max(rankScore, valueScore)
      : Math.max(rankScore, valueScore);
  const combined = Math.max(-1.25, Math.min(0.5, formCore + minScore));
  const rounded = round2(combined);
  const isSlumping = rounded <= -0.25;

  let label = null;
  if (isRampUp && minScore <= -0.25) {
    label = `minutes ramp-up (${round1(recentMinutes)} vs ${round1(baselineMinutes)} mpg)`;
  } else if (isSlumping) {
    if (recentRank != null && baselineRank != null && recentRank - baselineRank >= 20) {
      label = `cold slump (recent #${Math.round(recentRank)} vs #${Math.round(baselineRank)} baseline)`;
    } else {
      label = 'cold slump';
    }
  } else if (rounded >= 0.25) {
    label = 'strong recent form';
  }

  return {
    score: rounded,
    isSlumping,
    isRampUp,
    label,
    detail: { recentRank, baselineRank, recentValue, baselineValue, recentMinutes, baselineMinutes },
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

function computeStashSignal({ player, rosterRank, totalSlots, coreMedianPriority, normFit, opinion }) {
  const priorityRatio = coreMedianPriority > EPS ? (Number(player.priority) || 0) / coreMedianPriority : 1;
  const isOutsideCore = totalSlots > 0 && rosterRank > totalSlots;
  const isLowTier = isOutsideCore && priorityRatio < 0.85;
  const isCoreLeader = totalSlots > 0 && rosterRank <= Math.ceil(totalSlots * 0.7) && priorityRatio >= 1.0;

  let tierScore = 0;
  let label = null;
  if (isLowTier) {
    const basePenalty = priorityRatio < 0.65 ? -0.45 : -0.3;
    // If a player strongly helps contested categories, don't penalize their bench ADP.
    const fitDampener = normFit > 0.35 ? 0 : normFit > 0 ? 0.5 : 1;
    tierScore = basePenalty * fitDampener;
    if (tierScore < -0.1) label = 'wait-and-see tier';
  } else if (isCoreLeader) {
    tierScore = 0.25;
    label = 'core starter tier';
  }

  let opinionScore = 0;
  let opinionStance = null;
  let opinionReasoning = null;
  if (opinion) {
    opinionStance = String(opinion.stance || '').toLowerCase() || null;
    opinionReasoning = String(opinion.reasoning || '').trim() || null;
    const conf = String(opinion.confidence || 'medium').toLowerCase();
    const negWeight = conf === 'high' ? -0.45 : conf === 'low' ? -0.15 : -0.3;
    const posWeight = conf === 'high' ? 0.25 : conf === 'low' ? 0.08 : 0.15;
    if (opinion.excluded || ['avoid', 'dislike', 'exclude'].includes(opinionStance)) {
      opinionScore = negWeight;
      if (!label) label = `${opinionStance || 'avoid'} opinion`;
    } else if (['like', 'target'].includes(opinionStance)) {
      opinionScore = posWeight;
    } else if (opinionReasoning && /\b(stash|wait[\s-]and[\s-]see|ramp[\s-]up|rust|patience)\b/i.test(opinionReasoning)) {
      opinionScore = -0.2;
      if (!label) label = 'wait-and-see stash';
    }
  }

  const combined = round2(Math.max(-0.8, Math.min(0.45, tierScore + opinionScore)));
  return {
    score: combined,
    rosterRank,
    totalStarterSlots: totalSlots,
    priorityRatio: round2(priorityRatio),
    isLowTier,
    opinionStance,
    opinionReasoning,
    label,
  };
}

function capThresholdFor(capPressure, capFillRatio) {
  if (capPressure === 'tight') {
    return round2(-0.05 + Math.min(0.25, Math.max(0, capFillRatio - 0.95) * 1.2));
  }
  if (capPressure === 'balanced') return -0.55;
  return round2(-1.15 - Math.min(1.0, Math.max(0, 0.85 - capFillRatio) * 3.0));
}

function buildUncertainResult({ leagueId, sport, roster, reason, capSummary, contestedCategories, evaluatedAt }) {
  const evaluations = [];
  const evaluationsByKey = {};
  const evaluationsByName = {};
  for (const row of roster || []) {
    const name = String(row?.name || '').trim();
    const playerKey = String(row?.player_key || row?.provider_player_id || normPlayerKey(name) || '').trim();
    const nk = normPlayerKey(name);
    const ev = {
      playerKey,
      name,
      verdict: 'UNCERTAIN',
      score: null,
      threshold: null,
      tier: null,
      capPressure: capSummary?.capPressure || null,
      categoryFitZ: null,
      overallValueZ: null,
      hurtsCategories: [],
      helpsCategories: [],
      slumpSignal: { score: 0, isSlumping: false, isRampUp: false, label: null, detail: null },
      stashSignal: { score: 0, rosterRank: null, totalStarterSlots: capSummary?.totalSlots || 0, priorityRatio: null, isLowTier: false, opinionStance: null, opinionReasoning: null, label: null },
      reasons: [reason],
    };
    evaluations.push(ev);
    if (playerKey) evaluationsByKey[playerKey] = ev;
    if (nk) evaluationsByName[nk] = ev;
  }
  return {
    leagueId,
    sport,
    capSummary,
    contestedCategories,
    evaluationsByKey,
    evaluationsByName,
    evaluations,
    evaluatedAt,
  };
}

// Derive recentFormByPlayer from two Hashtag Basketball KV snapshots (e.g.
// baseline `ros` vs recent `stream14` or `blend14`). Pure, zero-I/O helper.
export function deriveRecentFormFromHashtag(rosSnapshot, recentSnapshot) {
  const rosRows = Array.isArray(rosSnapshot?.rows) ? rosSnapshot.rows : [];
  const recRows = Array.isArray(recentSnapshot?.rows) ? recentSnapshot.rows : [];
  if (rosRows.length < 10 || recRows.length < 10) return null;

  const scoreSnapshot = (rows) => {
    const perGame = rows
      .filter((r) => r && r.name && Number(r.gp) > 0)
      .map((r) => {
        const gp = Number(r.gp);
        return {
          key: normPlayerKey(r.name),
          min: (Number(r.min) || 0) / gp,
          pts: (Number(r.pts) || 0) / gp,
          reb: (Number(r.reb) || 0) / gp,
          ast: (Number(r.ast) || 0) / gp,
          stl: (Number(r.stl) || 0) / gp,
          blk: (Number(r.blk) || 0) / gp,
          tpm: (Number(r.tpm) || 0) / gp,
          to: -(Number(r.to) || 0) / gp,
          fgm: (Number(r.fgm) || 0) / gp,
          fga: (Number(r.fga) || 0) / gp,
          ftm: (Number(r.ftm) || 0) / gp,
          fta: (Number(r.fta) || 0) / gp,
        };
      });
    const totFgm = perGame.reduce((s, p) => s + p.fgm, 0);
    const totFga = perGame.reduce((s, p) => s + p.fga, 0);
    const totFtm = perGame.reduce((s, p) => s + p.ftm, 0);
    const totFta = perGame.reduce((s, p) => s + p.fta, 0);
    const fgAvg = totFga > EPS ? totFgm / totFga : 0.46;
    const ftAvg = totFta > EPS ? totFtm / totFta : 0.78;
    const fgImpact = perGame.map((p) => (p.fga > EPS ? (p.fgm / p.fga - fgAvg) * p.fga : 0));
    const ftImpact = perGame.map((p) => (p.fta > EPS ? (p.ftm / p.fta - ftAvg) * p.fta : 0));
    const cols = [
      zScores(perGame.map((p) => p.pts)),
      zScores(perGame.map((p) => p.reb)),
      zScores(perGame.map((p) => p.ast)),
      zScores(perGame.map((p) => p.stl)),
      zScores(perGame.map((p) => p.blk)),
      zScores(perGame.map((p) => p.tpm)),
      zScores(perGame.map((p) => p.to)),
      zScores(fgImpact),
      zScores(ftImpact),
    ];
    const scored = perGame.map((p, i) => ({
      key: p.key,
      min: p.min,
      value: cols.reduce((s, z) => s + z[i], 0) / cols.length,
    }));
    scored.sort((a, b) => b.value - a.value);
    const byKey = new Map();
    scored.forEach((entry, idx) => {
      byKey.set(entry.key, { rank: idx + 1, value: round2(entry.value), min: round1(entry.min) });
    });
    return byKey;
  };

  const baseMap = scoreSnapshot(rosRows);
  const recMap = scoreSnapshot(recRows);
  const out = {};
  for (const [key, rec] of recMap.entries()) {
    const base = baseMap.get(key);
    if (!base) continue;
    out[key] = {
      recentRank: rec.rank,
      baselineRank: base.rank,
      recentValue: rec.value,
      baselineValue: base.value,
      recentMinutes: rec.min,
      baselineMinutes: base.min,
    };
  }
  return Object.keys(out).length ? out : null;
}

// Evaluate every player on a games-cap roto roster for start-worthiness.
export function evaluateRotoRosterWorthiness({
  roster = [],
  profile = {},
  rotoCurrent = null,
  schedulesByTeam = null,
  playerPool = null,
  recentFormByPlayer = null,
  yahooRosterStats = null,
  opinionsDoc = null,
  now = Date.now(),
} = {}) {
  const sport = profile?.sport || 'nba';
  const leagueId = profile?.id || null;
  const evaluatedAt = now;
  const today = new Date(now).toISOString().slice(0, 10);

  if (!Array.isArray(roster) || !roster.length) {
    return {
      leagueId,
      sport,
      capSummary: null,
      contestedCategories: [],
      evaluationsByKey: {},
      evaluationsByName: {},
      evaluations: [],
      evaluatedAt,
    };
  }

  const normalizedProfile = {
    ...profile,
    sport,
    maxGamesPlayed: profile?.maxGamesPlayed ?? profile?.gamesCap ?? null,
  };
  const categories = SportConfig.rotoCategories(sport, normalizedProfile);
  const myRotoTeam = Array.isArray(rotoCurrent?.teams)
    ? rotoCurrent.teams.find((t) => t && t.mine) || null
    : null;

  const { gapsResult, contested } = buildContestedCategories(rotoCurrent, categories, myRotoTeam?.id || null);

  if (!gapsResult || !contested.length) {
    return buildUncertainResult({
      leagueId,
      sport,
      roster,
      reason: 'Missing live roto standings context (fail-closed)',
      capSummary: null,
      contestedCategories: [],
      evaluatedAt,
    });
  }

  const pool =
    Array.isArray(playerPool) && playerPool.length
      ? playerPool
      : loadSportPool(sport, {
          playersCsv: profile?.playersCsv,
          platformEligibility: profile?.platformEligibility,
        });

  const expandedSchedules = expandScheduleAliases(schedulesByTeam, sport);
  const rotoInput = buildServerRotoInput({
    league: normalizedProfile,
    sportId: sport,
    rawTeams: [
      {
        id: myRotoTeam?.id || 'my-team',
        name: myRotoTeam?.name || 'My Team',
        mine: true,
        players: roster,
      },
    ],
    players: pool,
    schedulesByTeam: expandedSchedules,
    today,
  });

  const slots = rotoInput.slots || [];
  const totalSlots = slots.reduce((s, sl) => s + (Number(sl.count) || 0), 0);
  if (!totalSlots) {
    return buildUncertainResult({
      leagueId,
      sport,
      roster,
      reason: 'Missing starting slot cap configuration (fail-closed)',
      capSummary: null,
      contestedCategories: contested,
      evaluatedAt,
    });
  }

  const team = rotoInput.teams[0];
  const matchedPlayers = team?.players || [];
  if (matchedPlayers.length < 2) {
    return buildUncertainResult({
      leagueId,
      sport,
      roster,
      reason: 'Insufficient matched roster players for start-worthiness comparison (fail-closed)',
      capSummary: null,
      contestedCategories: contested,
      evaluatedAt,
    });
  }

  // 0. If live Yahoo season/recent per-player stats are supplied, blend them via
  // empirical-Bayes shrinkage into each matched player's perGameStats BEFORE
  // CategoryFit runs, and derive live slump/ramp-up form signals automatically.
  const baselinePerGameByKey = {};
  const baselinePerGameByName = {};
  if (yahooRosterStats && (yahooRosterStats.season || yahooRosterStats.recent)) {
    for (const p of matchedPlayers) {
      const pk = String(p.id || '').trim();
      const nk = normPlayerKey(p.name);
      if (pk) baselinePerGameByKey[pk] = p.perGameStats;
      if (nk) baselinePerGameByName[nk] = p.perGameStats;
      const sRow = lookupYahooStatRow(yahooRosterStats.season, pk, p.name);
      const rRow = lookupYahooStatRow(yahooRosterStats.recent, pk, p.name);
      if (sRow || rRow) {
        const blended = blendLivePerGameStats(p.perGameStats, sRow, rRow);
        p.perGameStats = blended.perGameStats;
        p._liveStatsMeta = { liveWeight: blended.liveWeight, seasonGp: blended.seasonGp, recentGp: blended.recentGp };
      }
    }
  }
  const yahooFormMap = yahooRosterStats
    ? deriveRecentFormFromYahooStats(yahooRosterStats, { baselinePerGameByKey, baselinePerGameByName })
    : {};

  // 1. CategoryFit scores + per-category signed z-scores across contested categories.
  const fitList = CategoryFit.fitScores(team, categories, contested);
  const fitById = new Map(fitList.map((f) => [f.playerId, f]));

  // Log-priority z-score avoids superstar outlier compression (e.g. Jokic/SGA at
  // priority 100 pushing #2-#10 core starters negative under linear priority).
  const robustValueZById = new Map();
  const perPlayerCatZ = new Map(matchedPlayers.map((p) => [p.id, {}]));
  const byGroup = new Map();
  for (const p of matchedPlayers) {
    const g = p.group || 'player';
    if (!byGroup.has(g)) byGroup.set(g, []);
    byGroup.get(g).push(p);
  }
  for (const grp of byGroup.values()) {
    const logVals = grp.map((p) => Math.log(Math.max(1, Number(p.priority) || 1)));
    const zs = zScores(logVals);
    grp.forEach((p, idx) => robustValueZById.set(p.id, round2(zs[idx])));
  }
  const contestedByKey = new Map(contested.map((c) => [c.key, c]));
  for (const c of categories) {
    const cMeta = contestedByKey.get(c.key);
    if (!cMeta) continue;
    const grp = byGroup.get(c.group || 'player');
    if (!grp || grp.length < 2) continue;
    const zs = zScores(categoryRate(grp, c));
    grp.forEach((p, idx) => {
      perPlayerCatZ.get(p.id)[c.key] = {
        z: round2(zs[idx]),
        weight: cMeta.weight,
        ratioOrNegative: Boolean(c.ratio || c.lowerBetter),
      };
    });
  }

  // 2. Games-cap tightness using RotoForecast (calendar when complete, aggregate otherwise).
  const fullSeasonCap = slots.reduce((s, sl) => s + (Number(sl.capacity) || 0), 0);
  const activeMatched = matchedPlayers.filter((p) => !RESERVE_SLOT_RE.test(String(p.rosterSlot || '').trim()));
  const activeTeam = { ...team, players: activeMatched };

  // Compute remaining cap capacity:
  // - If explicit season-to-date gamesPlayed is supplied, use exact remaining cap.
  // - Else if full-season team schedules (containing past dates < today as well
  //   as remaining dates >= today) are available, scale cap by remaining fraction.
  // - Else compare directly against fullSeasonCap.
  const explicitGamesPlayed = [
    rotoCurrent?.gamesPlayed,
    myRotoTeam?.gamesPlayed,
    profile?.gamesPlayed,
  ].find((v) => v != null && Number.isFinite(Number(v)) && Number(v) >= 0);

  let capCapacity = fullSeasonCap;
  let scheduleSeasonProgress = null;
  if (explicitGamesPlayed != null) {
    capCapacity = Math.max(1, round1(fullSeasonCap - Number(explicitGamesPlayed)));
  } else if (expandedSchedules && activeMatched.length) {
    const pastCounts = [];
    const remCounts = [];
    const totalCounts = [];
    const endDate = normalizedProfile.seasonEndDate || null;
    for (const p of activeMatched) {
      const dates = expandedSchedules[p.team];
      if (!Array.isArray(dates) || !dates.length) continue;
      const inSeason = endDate ? dates.filter((d) => d <= endDate) : dates;
      const past = inSeason.filter((d) => d < today).length;
      const rem = inSeason.filter((d) => d >= today).length;
      pastCounts.push(past);
      remCounts.push(rem);
      totalCounts.push(inSeason.length);
    }
    if (pastCounts.length && mean(pastCounts) >= 1 && mean(totalCounts) > EPS) {
      const remainingFraction = mean(remCounts) / mean(totalCounts);
      capCapacity = Math.max(1, round1(fullSeasonCap * remainingFraction));
      scheduleSeasonProgress = round2(1 - remainingFraction);
    }
  }

  const effectiveSlots = slots.map((s) => ({
    ...s,
    capacity: fullSeasonCap > EPS ? round1((s.capacity / fullSeasonCap) * capCapacity) : s.capacity,
  }));

  const calendarReady =
    !rotoInput.weekly &&
    activeMatched.length > 0 &&
    activeMatched.every((p) => Array.isArray(p.scheduleDates));

  const projected = calendarReady
    ? RotoForecast.projectTeamByCalendar(activeTeam, effectiveSlots, categories)
    : RotoForecast.projectTeam(activeTeam, effectiveSlots, categories, 0.75);

  // Core starter ordering by market priority among active non-reserve players.
  const rankedActive = activeMatched.slice().sort((a, b) => (b.priority || 0) - (a.priority || 0));
  const coreStarters = rankedActive.slice(0, totalSlots);
  const coreIdSet = new Set(coreStarters.map((p) => p.id));
  const coreMedianPriority = median(coreStarters.map((p) => Number(p.priority) || 0));

  const legalFillRatio = capCapacity > EPS ? projected.games / capCapacity : 0;
  const coreAndWorthyGames = activeMatched
    .filter((p) => coreIdSet.has(p.id) || fitById.get(p.id)?.tier !== 'red')
    .reduce((s, p) => s + (Number(p.games) || 0), 0);
  const supplyRatio = capCapacity > EPS ? coreAndWorthyGames / capCapacity : 0;

  // Guard against positional shortages: only let raw supply exceed 100% when
  // RotoForecast's slot-legal allocation already fills >= 92% of cap capacity.
  const rawFillRatio =
    legalFillRatio >= 0.92 ? Math.max(legalFillRatio, Math.min(supplyRatio, 1.35)) : legalFillRatio;
  const capFillRatio = round2(rawFillRatio);
  const projectedCoreGames = round1(capFillRatio * capCapacity);
  const capPressure = capFillRatio >= 0.95 ? 'tight' : capFillRatio >= 0.85 ? 'balanced' : 'surplus';
  const threshold = capThresholdFor(capPressure, capFillRatio);

  const capSummary = {
    capFillRatio,
    projectedCoreGames,
    projectedLegalGames: round1(projected.games),
    capCapacity: round1(capCapacity),
    fullSeasonCap: round1(fullSeasonCap),
    totalSlots,
    capPressure,
    calendarMode: calendarReady,
    seasonProgress: scheduleSeasonProgress,
    unfilledGames: round1(projected.unfilled),
  };

  // Map original roster rows to matched team players (preserving unmatched rows as UNCERTAIN).
  const matchedById = new Map(matchedPlayers.map((p) => [p.id, p]));
  const matchedByNormName = new Map(matchedPlayers.map((p) => [normPlayerKey(p.name), p]));
  const rankById = new Map();
  const fullRanked = matchedPlayers.slice().sort((a, b) => (b.priority || 0) - (a.priority || 0));
  fullRanked.forEach((p, idx) => rankById.set(p.id, idx + 1));

  const totalContestedWeight = contested.reduce((s, c) => s + (Number(c.weight) || 1), 0);
  const preferredScope =
    profile?.leagueType === 'dynasty' || profile?.leagueType === 'keeper' ? profile.leagueType : 'redraft';

  const evaluations = [];
  const evaluationsByKey = {};
  const evaluationsByName = {};

  for (const row of roster) {
    const rowName = String(row?.name || '').trim();
    const rowKey = String(row?.player_key || row?.provider_player_id || '').trim();
    const nk = normPlayerKey(rowName);
    const matched = (rowKey && matchedById.get(rowKey)) || matchedByNormName.get(nk) || null;
    const playerKey = rowKey || (matched ? String(matched.id) : nk);

    if (!matched) {
      const ev = {
        playerKey,
        name: rowName,
        verdict: 'UNCERTAIN',
        score: null,
        threshold,
        tier: null,
        capPressure,
        categoryFitZ: null,
        overallValueZ: null,
        hurtsCategories: [],
        helpsCategories: [],
        slumpSignal: { score: 0, isSlumping: false, isRampUp: false, label: null, detail: null },
        stashSignal: { score: 0, rosterRank: null, totalStarterSlots: totalSlots, priorityRatio: null, isLowTier: false, opinionStance: null, opinionReasoning: null, label: null },
        reasons: ['Player not matched in projection pool (fail-closed)'],
      };
      evaluations.push(ev);
      if (playerKey) evaluationsByKey[playerKey] = ev;
      if (nk) evaluationsByName[nk] = ev;
      continue;
    }

    const fit = fitById.get(matched.id) || { categoryFitZ: 0, overallValueZ: 0, compositeZ: 0, tier: 'amber' };
    const normFit = totalContestedWeight > 0 ? fit.categoryFitZ / Math.sqrt(totalContestedWeight) : 0;

    const catMap = perPlayerCatZ.get(matched.id) || {};
    const catEntries = Object.entries(catMap).map(([key, info]) => ({ key, ...info }));
    const hurtsEntries = catEntries
      .filter((e) => e.z <= -0.35)
      .sort((a, b) => a.z * a.weight - b.z * b.weight);
    const helpsEntries = catEntries
      .filter((e) => e.z >= 0.35)
      .sort((a, b) => b.z * b.weight - a.z * a.weight);

    const hurtsCategories = hurtsEntries.map((e) => e.key);
    const helpsCategories = helpsEntries.map((e) => e.key);
    const ratioHurtCount = hurtsEntries.filter((e) => e.ratioOrNegative).length;
    const ratioHurtPenalty = ratioHurtCount > 0 ? -Math.min(0.45, 0.18 * ratioHurtCount) : 0;

    const explicitForm = lookupRecentForm(recentFormByPlayer, playerKey, rowName || matched.name);
    const liveForm = lookupRecentForm(yahooFormMap, playerKey, rowName || matched.name);
    const form = explicitForm || liveForm;
    const slumpSignal = computeSlumpSignal(form);
    const robustValZ = robustValueZById.has(matched.id)
      ? robustValueZById.get(matched.id)
      : (Number(fit.overallValueZ) || 0);

    const opinion = lookupOpinion(opinionsDoc, rowName || matched.name, preferredScope);
    const stashSignal = computeStashSignal({
      player: matched,
      rosterRank: rankById.get(matched.id) || matchedPlayers.length,
      totalSlots,
      coreMedianPriority,
      normFit,
      opinion,
    });

    const score = round2(
      normFit +
        0.45 * robustValZ +
        ratioHurtPenalty +
        slumpSignal.score +
        stashSignal.score
    );

    let verdict = score < threshold ? 'SKIP_CAP_PRESERVE' : 'START_WORTHY';
    // Under cap surplus, never skip a non-slumping player with non-negative category fit.
    if (capPressure === 'surplus' && normFit >= 0 && !slumpSignal.isSlumping) {
      verdict = 'START_WORTHY';
    }

    const pctCovered = Math.round(capFillRatio * 100);
    const reasons = [];
    if (verdict === 'SKIP_CAP_PRESERVE') {
      reasons.push(`${capPressure} cap (${pctCovered}% covered)`);
      if (hurtsCategories.length) {
        reasons.push(`hurts contested ${hurtsCategories.slice(0, 3).join('/')}`);
      } else if (fit.categoryFitZ < 0) {
        reasons.push(`negative contested category fit (${fit.categoryFitZ})`);
      }
      if (slumpSignal.label) reasons.push(slumpSignal.label);
      if (stashSignal.label && stashSignal.score < 0) reasons.push(stashSignal.label);
    } else {
      if (capPressure === 'surplus') reasons.push(`cap surplus (${pctCovered}% covered)`);
      if (helpsCategories.length) {
        reasons.push(`helps contested ${helpsCategories.slice(0, 3).join('/')}`);
      }
      if (fit.tier === 'green') reasons.push('green category fit');
      if (stashSignal.label && stashSignal.score > 0) reasons.push(stashSignal.label);
      if (slumpSignal.label && slumpSignal.score > 0) reasons.push(slumpSignal.label);
      if (!reasons.length) reasons.push(`clears ${capPressure} cap threshold (${pctCovered}% covered)`);
    }

    const ev = {
      playerKey,
      name: rowName || matched.name,
      verdict,
      score,
      threshold,
      tier: fit.tier,
      capPressure,
      categoryFitZ: fit.categoryFitZ,
      overallValueZ: robustValZ,
      liveStats: matched._liveStatsMeta || null,
      hurtsCategories,
      helpsCategories,
      slumpSignal,
      stashSignal,
      reasons,
    };

    evaluations.push(ev);
    if (playerKey) evaluationsByKey[playerKey] = ev;
    if (nk) evaluationsByName[nk] = ev;
    const matchedNk = normPlayerKey(matched.name);
    if (matchedNk && !evaluationsByName[matchedNk]) evaluationsByName[matchedNk] = ev;
  }

  // A score line alone can bench so many that the cap goes unused. The remaining
  // games are a budget: the best players, in order, start until it is spent.
  if (capPressure === 'tight') {
    const playable = new Map(activeMatched.map((p) => [normPlayerKey(p.name), Number(p.games) || 0]));
    let used = 0;
    for (const ev of evaluations.filter((e) => e.score != null).sort((a, b) => b.score - a.score)) {
      const games = playable.get(normPlayerKey(ev.name));
      if (!games) continue;
      if (used >= capCapacity) break;
      // A player who clearly hurts the contested categories isn't worth a start
      // just to use one up.
      const hurts = (Number(ev.categoryFitZ) || 0) / Math.sqrt(totalContestedWeight || 1) <= -0.5;
      // Nor is a slumping player who isn't one of the core starters.
      if (hurts || (ev.slumpSignal.isSlumping && !(ev.stashSignal.score > 0))) continue;
      used += games;
      if (ev.verdict === 'SKIP_CAP_PRESERVE') {
        ev.verdict = 'START_WORTHY';
        ev.reasons = ['needed to use the games left under the cap', ...ev.reasons.slice(1)];
      }
    }
  }

  return {
    leagueId,
    sport,
    capSummary,
    contestedCategories: contested,
    evaluationsByKey,
    evaluationsByName,
    evaluations,
    evaluatedAt,
  };
}
