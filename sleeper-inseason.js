// Read-only Sleeper in-season normalization (zero I/O).
// Converts public Sleeper REST payloads (/league, /users, /rosters, /transactions)
// into the exact snapshot, settings, and transaction shapes already consumed by
// coverage-ledger.js, transaction-diff.js, and lineup-audit.js.
// Sleeper's public API is free for non-commercial use only per docs.sleeper.com.

import { normalizeSlotKey } from './lineup-audit.js';

const NON_STARTER_SLOTS = new Set(['BN', 'IR', 'TAXI']);

export function activeSlotsFromSleeper(rosterPositions = []) {
  return (Array.isArray(rosterPositions) ? rosterPositions : [])
    .map((p) => String(p || '').trim().toUpperCase())
    .filter((p) => p && !NON_STARTER_SLOTS.has(p));
}

export function starterCountsFromSleeper(rosterPositions = [], sport = 'nfl') {
  const counts = {};
  for (const raw of activeSlotsFromSleeper(rosterPositions)) {
    const key = normalizeSlotKey(raw, sport);
    if (!key) continue;
    counts[key] = (counts[key] || 0) + 1;
  }
  return counts;
}

export function extractSleeperSettingsSummary(league = {}) {
  const positions = Array.isArray(league?.roster_positions) ? league.roster_positions : [];
  const irCount = positions.filter((p) => String(p || '').toUpperCase() === 'IR').length;
  const starterCounts = starterCountsFromSleeper(positions, league?.sport || 'nfl');
  const s = league?.settings || {};
  const rules = {
    season: league?.season != null ? String(league.season) : '',
    status: String(league?.status || ''),
    total_rosters: league?.total_rosters != null ? String(league.total_rosters) : '',
    league_type: s.type != null ? String(s.type) : '',
    waiver_type: s.waiver_type != null ? String(s.waiver_type) : '',
    waiver_budget: s.waiver_budget != null ? String(s.waiver_budget) : '',
    waiver_clear_days: s.waiver_clear_days != null ? String(s.waiver_clear_days) : '',
    trade_deadline: s.trade_deadline != null ? String(s.trade_deadline) : '',
    playoff_week_start: s.playoff_week_start != null ? String(s.playoff_week_start) : '',
    playoff_teams: s.playoff_teams != null ? String(s.playoff_teams) : '',
    reserve_slots: s.reserve_slots != null ? String(s.reserve_slots) : String(irCount),
    taxi_slots: s.taxi_slots != null ? String(s.taxi_slots) : '',
    best_ball: s.best_ball != null ? String(s.best_ball) : '',
  };
  return {
    ilSlots: irCount > 0 ? [{ position: 'IR', positionType: '', count: irCount, isStarting: false }] : [],
    ilEligibility: {},
    rosterPositions: Object.fromEntries(Object.entries(starterCounts).map(([k, v]) => [k, String(v)])),
    rules,
    scoring: league?.scoring_settings || {},
  };
}

function playerMeta(playersById, pid) {
  const m = playersById && pid != null ? playersById[String(pid)] : null;
  if (!m) {
    return {
      player_key: String(pid),
      name: `Sleeper Player ${pid}`,
      pos: '',
      team: '',
      injury_status: '',
      status: '',
    };
  }
  const full = m.full_name || [m.first_name, m.last_name].filter(Boolean).join(' ').trim() || `Sleeper Player ${pid}`;
  const pos = String(m.position || (Array.isArray(m.fantasy_positions) ? m.fantasy_positions[0] : '') || '').toUpperCase();
  const team = String(m.team || '').toUpperCase();
  const inj = String(m.injury_status || '').trim();
  return {
    player_key: String(pid),
    name: full,
    pos,
    team,
    injury_status: inj,
    status: inj,
  };
}

function matchUser(users = [], meOwner = '') {
  const needle = String(meOwner || '').trim().toLowerCase();
  if (!needle) return null;
  return (users || []).find((u) => {
    const names = [u?.display_name, u?.username, u?.metadata?.team_name]
      .filter(Boolean)
      .map((x) => String(x).trim().toLowerCase());
    return names.includes(needle);
  }) || null;
}

// Compute available trending free agents by subtracting every player rostered
// on any team in the league from Sleeper's public trending add/drop feeds.
export function buildSleeperAvailablePool({
  trendingAdds = [],
  trendingDrops = [],
  rosters = [],
  playersById = null,
} = {}) {
  const rostered = new Set();
  for (const r of Array.isArray(rosters) ? rosters : []) {
    for (const pid of Array.isArray(r?.players) ? r.players : []) {
      if (pid != null && String(pid) !== '0') rostered.add(String(pid));
    }
    for (const pid of Array.isArray(r?.reserve) ? r.reserve : []) {
      if (pid != null && String(pid) !== '0') rostered.add(String(pid));
    }
    for (const pid of Array.isArray(r?.taxi) ? r.taxi : []) {
      if (pid != null && String(pid) !== '0') rostered.add(String(pid));
    }
  }
  const seen = new Set();
  const available = [];
  const addItems = (items, trend) => {
    for (const item of Array.isArray(items) ? items : []) {
      const pid = String(item?.player_id || '');
      if (!pid || rostered.has(pid) || seen.has(pid)) continue;
      seen.add(pid);
      const meta = playerMeta(playersById, pid);
      available.push({
        ...meta,
        trend,
        trend_count: Number(item?.count) || 0,
      });
    }
  };
  addItems(trendingAdds, 'add');
  addItems(trendingDrops, 'drop');
  return { available, rosteredCount: rostered.size };
}

export function normalizeSleeperRosterSnapshot({
  leagueId,
  league = {},
  users = [],
  rosters = [],
  playersById = null,
  meOwner = '',
  trendingAdds = null,
  trendingDrops = null,
  now = Date.now(),
}) {
  const userById = new Map((users || []).map((u) => [String(u.user_id), u]));
  const matchedUser = matchUser(users, meOwner);
  const myRoster = matchedUser
    ? (rosters || []).find((r) => String(r.owner_id) === String(matchedUser.user_id))
    : null;
  const starterCounts = starterCountsFromSleeper(league?.roster_positions || [], league?.sport || 'nfl');

  if (!myRoster) {
    return {
      leagueId,
      leagueName: league?.name || leagueId,
      syncedAt: now,
      myTeam: null,
      roster: [],
      available: [],
      starterCounts,
      coverage: { roster: 'none', available: 'none' },
      freshness: {
        roster: { current: false, source: 'sleeper', syncedAt: now },
        available: { current: false, source: 'none', syncedAt: null },
      },
      sourceStatus: {
        sleeper: {
          ok: false,
          syncedAt: now,
          sleeperLeagueId: String(league?.league_id || ''),
          error: meOwner
            ? `Sleeper owner "${meOwner}" did not match any roster in this league.`
            : 'No meOwner configured on Sleeper league profile.',
        },
      },
    };
  }

  const activeSlots = activeSlotsFromSleeper(league?.roster_positions || []);
  const starters = Array.isArray(myRoster.starters) ? myRoster.starters : [];
  const reserveSet = new Set((Array.isArray(myRoster.reserve) ? myRoster.reserve : []).map(String));
  const taxiSet = new Set((Array.isArray(myRoster.taxi) ? myRoster.taxi : []).map(String));
  const placed = new Set();
  const rows = [];

  for (let i = 0; i < activeSlots.length; i += 1) {
    const pid = starters[i];
    if (!pid || String(pid) === '0') continue;
    const key = String(pid);
    placed.add(key);
    rows.push({ ...playerMeta(playersById, key), roster_slot: activeSlots[i] });
  }
  for (const pid of reserveSet) {
    if (!pid || pid === '0' || placed.has(pid)) continue;
    placed.add(pid);
    rows.push({ ...playerMeta(playersById, pid), roster_slot: 'IR' });
  }
  for (const pid of taxiSet) {
    if (!pid || pid === '0' || placed.has(pid)) continue;
    placed.add(pid);
    rows.push({ ...playerMeta(playersById, pid), roster_slot: 'TAXI' });
  }
  for (const pid of Array.isArray(myRoster.players) ? myRoster.players : []) {
    const key = String(pid);
    if (!key || key === '0' || placed.has(key)) continue;
    placed.add(key);
    rows.push({ ...playerMeta(playersById, key), roster_slot: 'BN' });
  }

  const u = userById.get(String(myRoster.owner_id)) || matchedUser || {};
  const teamName = u?.metadata?.team_name || u?.display_name || u?.username || `Roster ${myRoster.roster_id}`;

  const hasTrending = Array.isArray(trendingAdds) || Array.isArray(trendingDrops);
  const available = hasTrending
    ? buildSleeperAvailablePool({ trendingAdds, trendingDrops, rosters, playersById }).available
    : [];

  return {
    leagueId,
    leagueName: String(league?.name || leagueId).trim(),
    syncedAt: now,
    myTeam: {
      key: String(myRoster.roster_id),
      name: teamName,
      owner: u?.display_name || u?.username || '',
    },
    roster: rows,
    available,
    starterCounts,
    coverage: { roster: 'sleeper', available: hasTrending ? 'sleeper_trending' : 'none' },
    freshness: {
      roster: { current: true, source: 'sleeper', syncedAt: now },
      available: { current: hasTrending, source: hasTrending ? 'sleeper_trending' : 'none', syncedAt: hasTrending ? now : null },
    },
    sourceStatus: {
      sleeper: {
        ok: true,
        syncedAt: now,
        sleeperLeagueId: String(league?.league_id || ''),
        status: String(league?.status || ''),
        season: String(league?.season || ''),
        week: league?.settings?.leg ?? null,
      },
    },
  };
}

// Convert Sleeper /transactions/<week> entries into the normalized shape
// consumed by diffTransactions() in transaction-diff.js.
export function normalizeSleeperTransactions(rawTransactions = [], playersById = null) {
  const out = [];
  for (const t of Array.isArray(rawTransactions) ? rawTransactions : []) {
    if (!t || !t.transaction_id) continue;
    if (String(t.status || '').toLowerCase() !== 'complete') continue;
    const txType = String(t.type || '').toLowerCase();
    const mappedType = txType === 'commissioner' ? 'commish' : txType;
    const tsMs = Number(t.status_updated || t.created || 0);
    const timestamp = tsMs > 1e12 ? Math.floor(tsMs / 1000) : Math.floor(tsMs || 0);
    const bidRaw = t.settings?.waiver_bid;
    const faab_bid = bidRaw != null && bidRaw !== '' && Number.isFinite(Number(bidRaw)) ? Number(bidRaw) : null;
    const players = [];
    const adds = t.adds && typeof t.adds === 'object' ? t.adds : {};
    const drops = t.drops && typeof t.drops === 'object' ? t.drops : {};
    const addIds = new Set(Object.keys(adds));

    for (const [pid, rosterId] of Object.entries(adds)) {
      const meta = playerMeta(playersById, pid);
      const fromRoster = drops[pid] != null ? String(drops[pid]) : '';
      players.push({
        player_key: String(pid),
        name: meta.name,
        pos: meta.pos,
        team: meta.team,
        type: txType === 'trade' ? 'trade' : 'add',
        source_type: fromRoster ? 'team' : (txType === 'waiver' ? 'waivers' : 'freeagents'),
        source_team_key: fromRoster,
        destination_type: 'team',
        destination_team_key: String(rosterId),
      });
    }
    for (const [pid, rosterId] of Object.entries(drops)) {
      if (addIds.has(pid)) continue;
      const meta = playerMeta(playersById, pid);
      players.push({
        player_key: String(pid),
        name: meta.name,
        pos: meta.pos,
        team: meta.team,
        type: 'drop',
        source_type: 'team',
        source_team_key: String(rosterId),
        destination_type: 'waivers',
        destination_team_key: '',
      });
    }
    out.push({
      transaction_key: `sleeper.tr.${t.transaction_id}`,
      type: mappedType,
      status: 'successful',
      timestamp,
      faab_bid,
      players,
    });
  }
  return out;
}
