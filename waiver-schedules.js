import {
  dateOf,
  excludedStates,
  fetchBallDontLieSeason,
  gameKeys,
  nbaTeamCode,
  normalizeBallDontLie,
  uniqueGames,
} from './nba-schedule-source.js';

export const NBA_SEASON_KEY_PREFIX = 'nba:schedule:v2:season:';
export const NBA_REFRESH_KEY_PREFIX = 'nba:schedule:v2:refresh:';
export const NBA_SCHEDULE_TTL_MS = 24 * 60 * 60 * 1000;
export const WAIVER_SCHEDULE_TTL_MS = 6 * 60 * 60 * 1000;
export const NBA_TIME_ZONE = 'America/New_York';

// Yahoo / official NBA CDN tricodes used by waiver-planner.js and lineup-audit.js.
const WAIVER_NBA_CODE = { NOR: 'NOP', PHO: 'PHX', UTH: 'UTA' };
const toWaiverNbaCode = (code) => WAIVER_NBA_CODE[code] || code;

export function currentNbaSeason(date = new Date()) {
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth(); // 0-indexed; Aug (7) onwards is the new season
  return month >= 7 ? year : year - 1;
}

export const nbaSeasonKey = (season) => `${NBA_SEASON_KEY_PREFIX}${season}`;
export const nbaRefreshKey = (season) => `${NBA_REFRESH_KEY_PREFIX}${season}`;

function normalizeWindowDates(games, { timeZone = NBA_TIME_ZONE, mapTeam = (c) => c } = {}) {
  const unique = uniqueGames(games);
  // Throws on duplicate countable matchup (same date, away, home).
  gameKeys(unique, { timeZone });
  const byTeam = {};
  const seenDayGame = new Set();
  const byDay = {};
  const countableDates = [];
  for (const g of unique) {
    if (excludedStates.has(g.status)) continue;
    const d = dateOf(g, timeZone);
    if (!d) continue;
    const key = `${d} ${g.away}@${g.home}`;
    if (seenDayGame.has(key)) continue;
    seenDayGame.add(key);
    countableDates.push(d);
    byDay[d] = (byDay[d] || 0) + 1;
    for (const rawTeam of [g.away, g.home]) {
      const code = mapTeam(rawTeam);
      (byTeam[code] = byTeam[code] || []).push(d);
    }
  }
  for (const dates of Object.values(byTeam)) dates.sort();
  countableDates.sort();
  return { unique, byTeam, byDay, countableDates };
}

export function buildNbaSeasonSnapshot(games, { season, fetchedAt = Date.now(), timeZone = NBA_TIME_ZONE } = {}) {
  const { unique, byTeam, countableDates } = normalizeWindowDates(games, { timeZone });
  if (!countableDates.length) {
    throw new Error('BALLDONTLIE returned no countable NBA games; refusing to publish an empty snapshot.');
  }
  return {
    provider: 'balldontlie',
    source: 'BALLDONTLIE regular season',
    season,
    timeZone,
    fetchedAt,
    seasonStart: countableDates[0],
    seasonEnd: countableDates.at(-1),
    gameCount: countableDates.length,
    games: unique,
    teams: byTeam,
  };
}

export function windowScheduleFromGames(
  games,
  window,
  {
    fetchedAt = Date.now(),
    source = 'BALLDONTLIE regular season',
    seasonStart = null,
    stale = false,
    warning = null,
    timeZone = NBA_TIME_ZONE,
  } = {}
) {
  const { byTeam, byDay, countableDates } = normalizeWindowDates(games, {
    timeZone,
    mapTeam: toWaiverNbaCode,
  });
  const daySet = new Set(window.days);
  const dayCounts = Object.fromEntries(window.days.map((d) => [d, byDay[d] || 0]));
  const teams = {};
  for (const [team, dates] of Object.entries(byTeam)) {
    const inWindow = dates.filter((d) => daySet.has(d));
    if (inWindow.length) teams[team] = inWindow;
  }
  const resolvedSeasonStart = seasonStart || countableDates[0] || null;
  const out = {
    start: window.start,
    days: window.days,
    dayCounts,
    teams,
    ...(resolvedSeasonStart ? { seasonStart: resolvedSeasonStart } : {}),
    source,
    provider: 'balldontlie',
    fetchedAt,
    stale: Boolean(stale),
  };
  if (warning) out.warning = warning;
  return out;
}

export async function advanceNbaSeasonRefresh(
  kv,
  {
    key,
    season = currentNbaSeason(),
    fetchImpl = fetch,
    wait = (ms) => new Promise((r) => setTimeout(r, ms)),
    intervalMs = 13000,
    maxPages = 4,
    force = false,
    now = Date.now(),
  } = {}
) {
  const activeKey = nbaSeasonKey(season);
  const refreshKey = nbaRefreshKey(season);
  const active = await kv.get(activeKey, { type: 'json' });
  if (!force && active && Number.isFinite(active.fetchedAt) && now - active.fetchedAt < NBA_SCHEDULE_TTL_MS) {
    return { status: 'fresh', season, fetchedAt: active.fetchedAt, gameCount: active.gameCount };
  }
  if (!key || typeof key !== 'string' || !key.trim()) {
    return { status: 'skipped', reason: 'BALLDONTLIE_API_KEY missing', season };
  }
  let state = force ? null : await kv.get(refreshKey, { type: 'json' });
  if (!state || typeof state !== 'object' || state.season !== season || !Array.isArray(state.games)) {
    state = {
      season,
      kind: 'regular',
      cursor: null,
      seen: [],
      games: [],
      startedAt: now,
      updatedAt: now,
      lastError: null,
    };
  }
  const seen = new Set(Array.isArray(state.seen) ? state.seen.map(String) : []);
  const limit = Math.max(1, Math.min(20, Number(maxPages) || 4));
  let pagesFetched = 0;
  try {
    while (pagesFetched < limit) {
      if (pagesFetched > 0 && intervalMs > 0) await wait(intervalMs);
      const url = new URL('https://api.balldontlie.io/v1/games');
      url.searchParams.set('seasons[]', String(season));
      url.searchParams.set('season_type', state.kind);
      url.searchParams.set('per_page', '100');
      if (state.cursor != null) url.searchParams.set('cursor', String(state.cursor));
      const resp = await fetchImpl(url, {
        headers: { Authorization: key },
        signal: AbortSignal.timeout(30000),
      });
      if (!resp.ok) throw new Error(`BALLDONTLIE HTTP ${resp.status}`);
      let payload;
      try { payload = await resp.json(); } catch { throw new Error('BALLDONTLIE returned invalid JSON'); }
      if (!Array.isArray(payload?.data) || !payload?.meta || typeof payload.meta !== 'object') {
        throw new Error('BALLDONTLIE malformed pagination payload');
      }
      const normalized = normalizeBallDontLie(payload.data, { season, kind: state.kind });
      state.games = uniqueGames([...state.games, ...normalized]);
      pagesFetched++;
      const nextCursor = payload.meta.next_cursor ?? null;
      if (nextCursor != null) {
        const keyStr = String(nextCursor);
        if (seen.has(keyStr) || seen.size >= 50) {
          throw new Error('BALLDONTLIE cursor loop or excessive pagination');
        }
        seen.add(keyStr);
        state.cursor = nextCursor;
      } else if (state.kind === 'regular') {
        state.kind = 'ist';
        state.cursor = null;
        seen.clear();
      } else {
        const snapshot = buildNbaSeasonSnapshot(state.games, { season, fetchedAt: now });
        // Store without a short expirationTtl so last-known-good remains available
        // during provider outages or rate limits.
        await kv.put(activeKey, JSON.stringify(snapshot));
        if (typeof kv.delete === 'function') await kv.delete(refreshKey);
        else await kv.put(refreshKey, 'null');
        return {
          status: 'published',
          season,
          fetchedAt: snapshot.fetchedAt,
          gameCount: snapshot.gameCount,
          seasonStart: snapshot.seasonStart,
          seasonEnd: snapshot.seasonEnd,
          pagesFetched,
        };
      }
    }
    state.seen = [...seen];
    state.updatedAt = now;
    state.lastError = null;
    await kv.put(refreshKey, JSON.stringify(state));
    return {
      status: 'in_progress',
      season,
      kind: state.kind,
      cursor: state.cursor,
      pagesFetched,
      gamesCollected: state.games.length,
    };
  } catch (e) {
    state.seen = [...seen];
    state.updatedAt = now;
    state.lastError = e.message;
    await kv.put(refreshKey, JSON.stringify(state));
    return {
      status: 'error',
      season,
      kind: state.kind,
      pagesFetched,
      error: e.message,
    };
  }
}

export async function nbaTeamsScheduleResponse(
  kv,
  requestedTeams,
  { season = currentNbaSeason(), now = Date.now() } = {}
) {
  const snap = await kv.get(nbaSeasonKey(season), { type: 'json' });
  if (!snap || !snap.teams || typeof snap.teams !== 'object') {
    return {
      status: 503,
      body: {
        error: 'NBA schedule cache is not yet populated. Wait for scheduled refresh or trigger POST /api/nba/schedule/refresh.',
      },
    };
  }
  const stale = !Number.isFinite(snap.fetchedAt) || now - snap.fetchedAt >= NBA_SCHEDULE_TTL_MS;
  const teams = {};
  const errors = {};
  for (const raw of requestedTeams) {
    let canonical;
    try {
      canonical = nbaTeamCode(raw);
    } catch (e) {
      errors[raw] = e.message;
      continue;
    }
    const dates = snap.teams[canonical];
    if (Array.isArray(dates) && dates.length) teams[raw] = dates;
    else errors[raw] = `No scheduled games found for ${raw}`;
  }
  const body = {
    fetchedAt: Number.isFinite(snap.fetchedAt) ? new Date(snap.fetchedAt).toISOString() : null,
    provider: snap.provider || 'balldontlie',
    source: snap.source || 'BALLDONTLIE regular season',
    season: snap.season ?? season,
    timeZone: snap.timeZone || NBA_TIME_ZONE,
    stale,
    teams,
  };
  if (stale) {
    body.warning = 'Serving last-known-good NBA schedule (older than 24h).';
  }
  if (Object.keys(errors).length) body.errors = errors;
  return { status: Object.keys(teams).length ? 200 : 502, body };
}

// Legacy NBA CDN normalizer retained for existing fixture test compatibility.
export function normalizeNbaSchedule(data, window) {
  const blocks=data?.leagueSchedule?.gameDates;
  if(!Array.isArray(blocks)||!blocks.length)throw new Error('NBA schedule feed shape is unavailable. Paste the schedule CSV instead.');
  const teams={},dayCounts=Object.fromEntries(window.days.map(d=>[d,0]));
  let regularDates=[];
  for(const block of blocks)for(const game of block.games||[]){
    // NBA regular-season IDs begin 002; excludes preseason, playoffs and
    // the Cup final, which does not count as a regular-season fantasy game.
    if(!String(game.gameId||'').startsWith('002'))continue;
    const date=String(game.gameCode||'').slice(0,8);
    const iso=/^\d{8}$/.test(date)?`${date.slice(0,4)}-${date.slice(4,6)}-${date.slice(6,8)}`:String(game.gameDateEst||'').slice(0,10);
    if(!/^\d{4}-\d{2}-\d{2}$/.test(iso))throw new Error('NBA game date is missing.');
    regularDates.push(iso);
    if(!window.days.includes(iso))continue;
    const pair=[game.awayTeam?.teamTricode,game.homeTeam?.teamTricode];
    if(pair.some(t=>!t))throw new Error('NBA team abbreviations are missing.');
    dayCounts[iso]++;
    pair.forEach(t=>(teams[t]=teams[t]||[]).push(iso));
  }
  regularDates.sort();
  if(!regularDates.length||window.start>regularDates.at(-1))throw new Error('NBA feed does not cover this season/window; paste a current schedule.');
  return {start:window.start,days:window.days,dayCounts,teams,seasonStart:regularDates[0],source:'NBA CDN regular-season schedule',fetchedAt:Date.now()};
}

export async function fetchGameSchedule(kv, sport, window, options = {}) {
  if (!['nhl', 'nba'].includes(sport)) throw new Error('Schedule planner supports NHL and NBA.');
  const key = `waiver:schedule:${sport}:${window.start}:${window.end}`;
  const now = options.now ?? Date.now();
  if (sport === 'nba') {
    const season = options.season ?? currentNbaSeason(new Date(now));
    const seasonSnap = await kv.get(nbaSeasonKey(season), { type: 'json' });
    const coversSeason = (snap) =>
      snap && Array.isArray(snap.games) && snap.seasonEnd && window.start <= snap.seasonEnd;
    if (coversSeason(seasonSnap) && Number.isFinite(seasonSnap.fetchedAt) && now - seasonSnap.fetchedAt < NBA_SCHEDULE_TTL_MS) {
      return windowScheduleFromGames(seasonSnap.games, window, {
        fetchedAt: seasonSnap.fetchedAt,
        source: seasonSnap.source || 'BALLDONTLIE regular season',
        seasonStart: seasonSnap.seasonStart || null,
        stale: false,
      });
    }
    const cached = await kv.get(key, { type: 'json' });
    if (cached && cached.provider === 'balldontlie' && Number.isFinite(cached.fetchedAt) && now - cached.fetchedAt < WAIVER_SCHEDULE_TTL_MS) {
      return cached;
    }
    let fetchError = null;
    const apiKey = options.env?.BALLDONTLIE_API_KEY;
    if (apiKey) {
      try {
        const rows = await fetchBallDontLieSeason({
          key: apiKey,
          season,
          start: window.start,
          end: window.end,
          fetchImpl: options.fetchImpl,
          wait: options.wait,
          intervalMs: options.intervalMs,
        });
        const out = windowScheduleFromGames(rows, window, {
          fetchedAt: now,
          source: 'BALLDONTLIE regular season',
          seasonStart: seasonSnap?.seasonStart || null,
          stale: false,
        });
        // Persist without short TTL so last-known-good remains available on errors.
        await kv.put(key, JSON.stringify(out));
        return out;
      } catch (e) {
        fetchError = e.message;
      }
    }
    const warning = fetchError
      ? `BALLDONTLIE refresh failed; serving last-known-good schedule (${fetchError}).`
      : 'Serving last-known-good NBA schedule (refresh unavailable).';
    if (cached && cached.provider === 'balldontlie') {
      return { ...cached, stale: true, warning };
    }
    if (coversSeason(seasonSnap)) {
      return windowScheduleFromGames(seasonSnap.games, window, {
        fetchedAt: seasonSnap.fetchedAt,
        source: seasonSnap.source || 'BALLDONTLIE regular season',
        seasonStart: seasonSnap.seasonStart || null,
        stale: true,
        warning,
      });
    }
    if (cached) return { ...cached, stale: true, warning };
    throw new Error(
      `NBA schedule unavailable (${fetchError || 'BALLDONTLIE_API_KEY not configured and no cached schedule'}); paste schedule CSV as a fallback.`
    );
  }
  const cached = await kv.get(key, { type: 'json' });
  if (cached) return cached;
  const byDate = {}, teams = {}, dayCounts = {};
  let cursor = window.start;
  for (let i = 0; i < 4; i++) {
    const r = await fetch(`https://api-web.nhle.com/v1/schedule/${cursor}`);
    if (!r.ok) throw new Error(`NHL schedule returned ${r.status}`);
    const data = await r.json();
    for (const day of data.gameWeek || []) byDate[day.date] = (day.games || []).filter((g) => g.gameType === 2);
    if (window.days.every((d) => Object.hasOwn(byDate, d))) break;
    if (!data.nextStartDate || data.nextStartDate === cursor) break;
    cursor = data.nextStartDate;
  }
  if (window.days.some((d) => !Object.hasOwn(byDate, d))) throw new Error('NHL schedule did not cover every requested date; paste a complete schedule.');
  for (const date of window.days) {
    dayCounts[date] = byDate[date].length;
    for (const game of byDate[date]) for (const team of [game.awayTeam?.abbrev, game.homeTeam?.abbrev]) {
      if (!team) throw new Error('NHL schedule team abbreviation is missing.');
      (teams[team] = teams[team] || []).push(date);
    }
  }
  const out = { start: window.start, days: window.days, dayCounts, teams, source: 'NHL schedule API (regular season)', fetchedAt: now };
  await kv.put(key, JSON.stringify(out), { expirationTtl: 21600 });
  return out;
}

export function manualGameSchedule(matrix,window) {
  // CSV lists one team per row/date, including name-less schedule rows.
  // Explicit date rows with blank team mark off days. Every date is required.
  const header=matrix[0]||[],di=header.indexOf('date'),ti=header.indexOf('team');
  if(di<0||ti<0)throw new Error('Schedule CSV needs date,team headers. Include every date; leave team blank on off days.');
  const covered=new Set(),teams={},dayCounts={};
  for(const row of matrix.slice(1)){
    const date=row[di],team=String(row[ti]||'').toUpperCase();
    if(!window.days.includes(date))continue;
    covered.add(date);
    if(team){const dates=teams[team]=teams[team]||[];if(!dates.includes(date))dates.push(date);}
  }
  if(window.days.some(d=>!covered.has(d)))throw new Error('Schedule CSV must cover every date, including off days.');
  for(const d of window.days)dayCounts[d]=Object.values(teams).filter(dates=>dates.includes(d)).length/2;
  return {start:window.start,days:window.days,dayCounts,teams,source:'manual CSV',fetchedAt:Date.now()};
}
