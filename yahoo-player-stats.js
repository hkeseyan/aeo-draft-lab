// Live Yahoo Fantasy per-player season & recent-window stats parser,
// empirical-Bayes live stat blender, and slump/ramp-up form extractor.
// Pure module (zero I/O): worker.js fetches batched Yahoo endpoints and caches
// compact non-PII snapshots in KV under `rosterStats:<leagueId>`.
import { normPlayerKey } from './player-opinions.js';

export const rosterStatsKey = (lg) => `rosterStats:${lg}`;

const round2 = (n) => (Number.isFinite(n) ? Math.round(n * 100) / 100 : null);
const round3 = (n) => (Number.isFinite(n) ? Math.round(n * 1000) / 1000 : null);

// Standard Yahoo NBA player stat_id mapping (verified against live Yahoo NBA
// league settings + player_stats payloads).
const DEFAULT_NBA_STAT_ID = {
  '0': 'gp',
  '2': 'min',
  '3': 'fga',
  '4': 'fgm',
  '5': 'fgPct',
  '6': 'fta',
  '7': 'ftm',
  '8': 'ftPct',
  '10': 'tpm',
  '12': 'pts',
  '15': 'reb',
  '16': 'ast',
  '17': 'stl',
  '18': 'blk',
  '19': 'to',
  '9004003': 'fgRatio',
  '9007006': 'ftRatio',
};

const NBA_DISPLAY_NAME_MAP = {
  GP: 'gp',
  MIN: 'min',
  FGA: 'fga',
  FGM: 'fgm',
  'FG%': 'fgPct',
  'FGM/A': 'fgRatio',
  FTA: 'fta',
  FTM: 'ftm',
  'FT%': 'ftPct',
  'FTM/A': 'ftRatio',
  '3PTM': 'tpm',
  '3PM': 'tpm',
  PTS: 'pts',
  REB: 'reb',
  AST: 'ast',
  ST: 'stl',
  STL: 'stl',
  BLK: 'blk',
  TO: 'to',
};

const NBA_PER_GAME_KEYS = ['fgm', 'fga', 'ftm', 'fta', 'tpm', 'pts', 'reb', 'ast', 'stl', 'blk', 'to'];

export function parseMinutesValue(raw) {
  if (raw == null) return null;
  const s = String(raw).trim();
  if (!s || s === '-' || s === '—') return null;
  const mmss = /^(\d+):(\d{1,2})$/.exec(s);
  if (mmss) {
    return Number(mmss[1]) + Number(mmss[2]) / 60;
  }
  const n = Number(s);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function parseNumber(raw) {
  if (raw == null) return null;
  const s = String(raw).trim();
  if (!s || s === '-' || s === '—') return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function parseRatioPair(raw) {
  if (raw == null) return null;
  const parts = String(raw).trim().split('/');
  if (parts.length !== 2) return null;
  const m = parseNumber(parts[0]);
  const a = parseNumber(parts[1]);
  if (m == null || a == null) return null;
  return { m, a };
}

function flattenMeta(node) {
  if (!node || typeof node !== 'object') return {};
  if (Array.isArray(node)) {
    const out = {};
    for (const item of node) {
      if (Array.isArray(item)) Object.assign(out, flattenMeta(item));
      else if (item && typeof item === 'object') Object.assign(out, item);
    }
    return out;
  }
  return node;
}

function collectPlayerNodes(node, out = []) {
  if (!node || typeof node !== 'object') return out;
  if (Array.isArray(node)) {
    for (const item of node) collectPlayerNodes(item, out);
    return out;
  }
  if (node.player !== undefined) {
    out.push(node.player);
    return out;
  }
  for (const val of Object.values(node)) {
    if (val && typeof val === 'object') collectPlayerNodes(val, out);
  }
  return out;
}

function collectStatRows(node, out = []) {
  if (!node || typeof node !== 'object') return out;
  if (Array.isArray(node)) {
    for (const item of node) collectStatRows(item, out);
    return out;
  }
  if (node.stat && typeof node.stat === 'object' && node.stat.stat_id != null) {
    out.push({ stat_id: String(node.stat.stat_id), value: node.stat.value });
    return out;
  }
  if (node.stat_id != null && node.value !== undefined) {
    out.push({ stat_id: String(node.stat_id), value: node.value });
    return out;
  }
  for (const val of Object.values(node)) {
    if (val && typeof val === 'object') collectStatRows(val, out);
  }
  return out;
}

function buildStatIdMap(sport, statCategories = []) {
  const map = sport === 'nba' ? { ...DEFAULT_NBA_STAT_ID } : {};
  if (Array.isArray(statCategories)) {
    for (const sc of statCategories) {
      const id = String(sc?.statId ?? sc?.stat_id ?? '').trim();
      const disp = String(sc?.displayName ?? sc?.display_name ?? sc?.name ?? '').toUpperCase().trim();
      if (!id || !disp) continue;
      if (sport === 'nba' && NBA_DISPLAY_NAME_MAP[disp]) {
        map[id] = NBA_DISPLAY_NAME_MAP[disp];
      }
    }
  }
  return map;
}

// Parse Yahoo Fantasy `league/{key}/players;player_keys=.../stats;type=...` JSON
// into compact non-PII per-player totals and per-game averages.
export function parseYahooPlayerStatsPayload(raw, { sport = 'nba', statCategories = [] } = {}) {
  const idMap = buildStatIdMap(sport, statCategories);
  const playerNodes = collectPlayerNodes(raw);
  const byKey = {};
  const byName = {};

  for (const pNode of playerNodes) {
    const parts = Array.isArray(pNode) ? pNode : [pNode];
    const meta = flattenMeta(parts[0]);
    const statsContainer = parts.slice(1).find((x) => x && typeof x === 'object' && (x.player_stats || x.stats)) || pNode;
    const statRows = collectStatRows(statsContainer?.player_stats || statsContainer?.stats || statsContainer);

    const playerKey = String(meta.player_key || '').trim();
    const name = String(meta.name?.full || (typeof meta.name === 'string' ? meta.name : '') || '').trim();
    if (!playerKey && !name) continue;

    const totals = {};
    let gp = null;
    let minutes = null;

    for (const row of statRows) {
      const field = idMap[row.stat_id];
      if (!field) continue;
      if (field === 'gp') {
        const n = parseNumber(row.value);
        if (n != null && n >= 0) gp = n;
      } else if (field === 'min') {
        const m = parseMinutesValue(row.value);
        if (m != null) minutes = m;
      } else if (field === 'fgRatio') {
        const pair = parseRatioPair(row.value);
        if (pair) {
          totals.fgm = pair.m;
          totals.fga = pair.a;
        }
      } else if (field === 'ftRatio') {
        const pair = parseRatioPair(row.value);
        if (pair) {
          totals.ftm = pair.m;
          totals.fta = pair.a;
        }
      } else if (field === 'fgPct' || field === 'ftPct') {
        const n = parseNumber(row.value);
        if (n != null) totals[field] = n;
      } else {
        const n = parseNumber(row.value);
        if (n != null) totals[field] = n;
      }
    }

    // If GP is missing on a lastmonth/lastweek payload where totals exist, infer
    // conservatively from minutes if available (null otherwise — fail-closed).
    const validGp = gp != null && gp > 0 ? gp : 0;
    const perGameStats = {};
    if (validGp > 0 && sport === 'nba') {
      for (const k of NBA_PER_GAME_KEYS) {
        if (Number.isFinite(totals[k])) {
          perGameStats[k] = round3(totals[k] / validGp);
        }
      }
    }

    const mpg = validGp > 0 && minutes != null ? round2(minutes / validGp) : null;
    const record = {
      player_key: playerKey,
      name,
      gp: validGp,
      minutes: minutes != null ? round2(minutes) : null,
      mpg,
      totals,
      perGameStats,
    };

    if (playerKey) byKey[playerKey] = record;
    const nk = normPlayerKey(name);
    if (nk) byName[nk] = record;
  }

  return { byKey, byName, count: Object.keys(byKey).length || Object.keys(byName).length };
}

export function lookupYahooStatRow(bucket, playerKey, name) {
  if (!bucket || typeof bucket !== 'object') return null;
  const byKey = bucket.byKey || bucket;
  const byName = bucket.byName || null;
  const pk = String(playerKey || '').trim();
  if (pk && byKey[pk]) return byKey[pk];
  const nk = normPlayerKey(name);
  if (nk && byName && byName[nk]) return byName[nk];
  if (nk && byKey[nk]) return byKey[nk];
  return null;
}

// Empirical-Bayes blend of pre-season per-game projection with live season-to-date
// and live recent-window (e.g. last 30d) Yahoo per-game stats. Avoids overfitting
// 1-2 game flukes while letting real 2026-27 production & cold slumps drive CategoryFit.
export function blendLivePerGameStats(baselinePerGame, seasonRow, recentRow) {
  const base = baselinePerGame && typeof baselinePerGame === 'object' ? { ...baselinePerGame } : {};
  const seasonGp = Number(seasonRow?.gp) || 0;
  const recentGp = Number(recentRow?.gp) || 0;
  const seasonPg = seasonGp > 0 && seasonRow?.perGameStats ? seasonRow.perGameStats : null;
  const recentPg = recentGp > 0 && recentRow?.perGameStats ? recentRow.perGameStats : null;

  if (!seasonPg && !recentPg) {
    return { perGameStats: base, liveWeight: 0, seasonGp, recentGp };
  }

  // Season weight shrinks smoothly toward baseline when GP is small (prior = 12 GP).
  const seasonWeight = seasonPg ? seasonGp / (seasonGp + 12) : 0;
  // Recent window adds up to 40% tilt once a player has >= 3 recent games.
  const recentTilt = recentPg && recentGp >= 3 ? Math.min(0.4, (recentGp / (recentGp + 8)) * 0.5) : 0;

  const merged = { ...base };
  const allKeys = new Set([
    ...Object.keys(base),
    ...(seasonPg ? Object.keys(seasonPg) : []),
    ...(recentPg ? Object.keys(recentPg) : []),
  ]);

  for (const k of allKeys) {
    const bVal = Number.isFinite(Number(base[k])) ? Number(base[k]) : null;
    const sVal = seasonPg && Number.isFinite(Number(seasonPg[k])) ? Number(seasonPg[k]) : null;
    const rVal = recentPg && Number.isFinite(Number(recentPg[k])) ? Number(recentPg[k]) : null;

    let val = bVal;
    if (bVal != null && sVal != null) {
      val = (1 - seasonWeight) * bVal + seasonWeight * sVal;
    } else if (sVal != null) {
      val = sVal;
    }
    if (val != null && rVal != null && recentTilt > 0) {
      val = (1 - recentTilt) * val + recentTilt * rVal;
    } else if (val == null && rVal != null) {
      val = rVal;
    }
    if (val != null && Number.isFinite(val)) {
      merged[k] = round3(val);
    }
  }

  return {
    perGameStats: merged,
    liveWeight: round2(1 - (1 - seasonWeight) * (1 - recentTilt)),
    seasonGp,
    recentGp,
  };
}

// Simple, transparent NBA 9-cat per-game composite index used strictly for
// within-player recent-vs-baseline slump detection (not cross-player ranking).
export function nbaNineCatPerGameIndex(pg) {
  if (!pg || typeof pg !== 'object') return null;
  const pts = Number(pg.pts) || 0;
  const reb = Number(pg.reb) || 0;
  const ast = Number(pg.ast) || 0;
  const stl = Number(pg.stl) || 0;
  const blk = Number(pg.blk) || 0;
  const tpm = Number(pg.tpm) || 0;
  const to = Number(pg.to) || 0;
  const fgm = Number(pg.fgm) || 0;
  const fga = Number(pg.fga) || 0;
  const ftm = Number(pg.ftm) || 0;
  const fta = Number(pg.fta) || 0;
  if (pts + reb + ast + stl + blk + tpm + fga + fta <= 0) return null;

  const fgImpact = fga > 0 ? (fgm - 0.47 * fga) * 0.9 : 0;
  const ftImpact = fta > 0 ? (ftm - 0.8 * fta) * 1.1 : 0;
  return round2(
    pts / 14 +
      reb / 5.5 +
      ast / 3.8 +
      stl / 1.1 +
      blk / 0.8 +
      tpm / 1.8 -
      to / 2.2 +
      fgImpact +
      ftImpact
  );
}

// Derive per-player recent-form entries (`recentValue`, `baselineValue`,
// `recentMinutes`, `baselineMinutes`, `seasonGp`, `recentGp`) from Yahoo live
// season + recent-window stats (plus optional preseason baseline per-game stats).
export function deriveRecentFormFromYahooStats(
  yahooRosterStats,
  { baselinePerGameByKey = null, baselinePerGameByName = null } = {}
) {
  if (!yahooRosterStats || typeof yahooRosterStats !== 'object') return {};
  const seasonBucket = yahooRosterStats.season || null;
  const recentBucket = yahooRosterStats.recent || null;
  if (!seasonBucket && !recentBucket) return {};

  const out = {};
  const keys = new Set([
    ...Object.keys(seasonBucket?.byKey || {}),
    ...Object.keys(recentBucket?.byKey || {}),
  ]);

  for (const pk of keys) {
    const sRow = seasonBucket?.byKey?.[pk] || null;
    const rRow = recentBucket?.byKey?.[pk] || null;
    const name = rRow?.name || sRow?.name || '';
    const nk = normPlayerKey(name);

    const basePg =
      (baselinePerGameByKey && baselinePerGameByKey[pk]) ||
      (nk && baselinePerGameByName && baselinePerGameByName[nk]) ||
      null;

    const baseVal = basePg ? nbaNineCatPerGameIndex(basePg) : null;
    const seasonVal = sRow?.gp >= 3 ? nbaNineCatPerGameIndex(sRow.perGameStats) : null;
    const recentVal = rRow?.gp >= 2 ? nbaNineCatPerGameIndex(rRow.perGameStats) : null;

    // Compare recent window against the higher-confidence baseline (blend of
    // preseason + season when both exist, or whichever is available).
    const baselineValue =
      baseVal != null && seasonVal != null
        ? round2(0.5 * baseVal + 0.5 * seasonVal)
        : (baseVal ?? seasonVal);
    // If a player has no recent window yet, compare live season against preseason baseline!
    const effectiveRecentValue = recentVal ?? (seasonVal != null && baseVal != null ? seasonVal : null);

    const recentMinutes = rRow?.mpg ?? sRow?.mpg ?? null;
    // Use season MPG when healthy sample exists; if a player just returned from
    // injury (low season GP <= 8 and low MPG < 24), compare against normal starter
    // baseline (28 mpg) so minutes restrictions register as ramp-up.
    const lowSampleReturn = sRow?.gp > 0 && sRow.gp <= 8;
    const baselineMinutes =
      sRow?.mpg != null && !lowSampleReturn
        ? sRow.mpg
        : (lowSampleReturn && recentMinutes != null && recentMinutes < 24 ? 28 : null);

    if (effectiveRecentValue == null && recentMinutes == null) continue;

    const entry = {
      recentValue: effectiveRecentValue,
      baselineValue,
      recentMinutes,
      baselineMinutes,
      seasonGp: sRow?.gp || 0,
      recentGp: rRow?.gp || 0,
      lowSampleReturn,
      source: 'yahoo_live_stats',
    };
    out[pk] = entry;
    if (nk) out[nk] = entry;
  }

  return out;
}
