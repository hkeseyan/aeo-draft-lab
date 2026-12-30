// Guillotine FAAB historical market & backwards-budget reconstruction (pure, zero I/O).
// Reconstructs surviving team counts, eliminated-team dead budget, per-team
// remaining FAAB before every bid, and total surviving market liquidity from
// archived Yahoo transactions (`transactionArchive:<id>` / `:<season>`).

function isoDateUtc(tsSec) {
  if (!tsSec) return '';
  return new Date(Number(tsSec) * 1000).toISOString().slice(0, 10);
}

function median(nums) {
  const arr = nums.filter((n) => Number.isFinite(n)).sort((a, b) => a - b);
  if (!arr.length) return 0;
  const mid = Math.floor(arr.length / 2);
  return arr.length % 2 ? arr[mid] : Number(((arr[mid - 1] + arr[mid]) / 2).toFixed(2));
}

function mean(nums) {
  const arr = nums.filter((n) => Number.isFinite(n));
  if (!arr.length) return 0;
  return Number((arr.reduce((s, n) => s + n, 0) / arr.length).toFixed(2));
}

function round2(n) {
  return Number((Number(n) || 0).toFixed(2));
}

// Detect guillotine elimination waves: when a team drops >= `minDropsPerElim`
// players on the same calendar date (Yahoo's weekly guillotine chop clears the
// eliminated team's entire roster onto waivers in a single wave).
export function detectEliminations(transactions = [], { minDropsPerElim = 5 } = {}) {
  const byDayTeam = new Map();
  for (const t of Array.isArray(transactions) ? transactions : []) {
    if (!t || (t.type !== 'drop' && t.type !== 'commish')) continue;
    const ts = Number(t.timestamp) || 0;
    const date = isoDateUtc(ts);
    if (!date) continue;
    for (const p of Array.isArray(t.players) ? t.players : []) {
      if (p?.type !== 'drop' || !p.source_team_key) continue;
      const key = `${date}|${p.source_team_key}`;
      const rec = byDayTeam.get(key) || { date, teamKey: String(p.source_team_key), droppedCount: 0, timestamp: ts };
      rec.droppedCount += 1;
      if (ts && (!rec.timestamp || ts < rec.timestamp)) rec.timestamp = ts;
      byDayTeam.set(key, rec);
    }
  }
  const seenTeams = new Set();
  const eliminations = [...byDayTeam.values()]
    .filter((r) => r.droppedCount >= minDropsPerElim)
    .sort((a, b) => a.timestamp - b.timestamp || a.date.localeCompare(b.date) || a.teamKey.localeCompare(b.teamKey))
    .filter((r) => {
      if (seenTeams.has(r.teamKey)) return false;
      seenTeams.add(r.teamKey);
      return true;
    })
    .map((r, idx) => ({
      eliminationNumber: idx + 1,
      date: r.date,
      timestamp: r.timestamp,
      teamKey: r.teamKey,
      droppedCount: r.droppedCount,
    }));
  return eliminations;
}

function classifyPhase(teamsAlive, initialTeams) {
  if (!initialTeams) return 'unknown';
  const ratio = teamsAlive / initialTeams;
  if (ratio >= 0.75) return 'early';
  if (ratio >= 0.45) return 'middle';
  return 'late';
}

// Reconstruct team-by-team FAAB budgets, surviving market cash, dead budget
// lost to eliminations, and contextualized bids across a guillotine archive.
export function reconstructGuillotineMarket(
  archive = {},
  { startingBudget = 1000, initialTeams = null, minDropsPerElim = 5 } = {}
) {
  const transactions = Array.isArray(archive?.transactions) ? archive.transactions : [];
  const eliminations = detectEliminations(transactions, { minDropsPerElim });

  // Collect every team key seen in any transaction.
  const discoveredTeams = new Set();
  for (const t of transactions) {
    for (const p of Array.isArray(t?.players) ? t.players : []) {
      if (p?.destination_team_key) discoveredTeams.add(String(p.destination_team_key));
      if (p?.source_team_key) discoveredTeams.add(String(p.source_team_key));
    }
  }
  const teamKeys = [...discoveredTeams].sort();
  const totalTeams = Math.max(Number(initialTeams) || 0, teamKeys.length, eliminations.length + 1);
  // Pad synthetic team keys if a league had teams that never made a transaction before/after.
  while (teamKeys.length < totalTeams) {
    teamKeys.push(`synthetic.t.${teamKeys.length + 1}`);
  }

  // Build chronological timeline of elimination events and winning FAAB bids.
  const bidEvents = [];
  for (const t of transactions) {
    if (t?.faab_bid == null || t.faab_bid === '') continue;
    const bid = Number(t.faab_bid);
    if (!Number.isFinite(bid) || bid < 0) continue;
    const added = (Array.isArray(t.players) ? t.players : []).filter(
      (p) => p?.type === 'add' || p?.destination_type === 'team'
    );
    const dropped = (Array.isArray(t.players) ? t.players : []).filter((p) => p?.type === 'drop');
    const primaryAdd = added[0] || {};
    const winnerTeamKey = String(primaryAdd.destination_team_key || '');
    bidEvents.push({
      kind: 'bid',
      transaction_key: String(t.transaction_key || ''),
      timestamp: Number(t.timestamp) || 0,
      date: isoDateUtc(Number(t.timestamp) || 0),
      faabBid: bid,
      winnerTeamKey,
      player: String(primaryAdd.name || ''),
      pos: String(primaryAdd.pos || '').toUpperCase(),
      nflTeam: String(primaryAdd.team || '').toUpperCase(),
      dropped: dropped.map((d) => ({ name: d.name || '', pos: d.pos || '' })),
    });
  }

  const timeline = [
    ...eliminations.map((e) => ({ kind: 'elim', ...e })),
    ...bidEvents,
  ].sort((a, b) => {
    if (a.timestamp !== b.timestamp) return a.timestamp - b.timestamp;
    // Eliminations happen before the waiver run they feed.
    if (a.kind !== b.kind) return a.kind === 'elim' ? -1 : 1;
    return String(a.transaction_key || a.teamKey || '').localeCompare(String(b.transaction_key || b.teamKey || ''));
  });

  const remaining = new Map(teamKeys.map((k) => [k, startingBudget]));
  const spent = new Map(teamKeys.map((k) => [k, 0]));
  const alive = new Set(teamKeys);
  const elimMetaByTeam = new Map();

  let cumulativeDeadBudget = 0;
  let eliminationsSoFar = 0;
  const contextualBids = [];
  const waveLog = [];

  for (const ev of timeline) {
    if (ev.kind === 'elim') {
      eliminationsSoFar += 1;
      const deadCash = alive.has(ev.teamKey) ? (remaining.get(ev.teamKey) ?? 0) : 0;
      alive.delete(ev.teamKey);
      cumulativeDeadBudget += deadCash;
      elimMetaByTeam.set(ev.teamKey, { date: ev.date, deadBudget: deadCash, eliminationNumber: eliminationsSoFar });
      const survivingCash = [...alive].reduce((s, k) => s + (remaining.get(k) ?? 0), 0);
      waveLog.push({
        wave: eliminationsSoFar,
        date: ev.date,
        eliminatedTeam: ev.teamKey,
        droppedCount: ev.droppedCount,
        deadBudgetRemoved: deadCash,
        teamsAliveAfter: alive.size,
        survivingMarketCashAfter: survivingCash,
      });
      continue;
    }

    const survivingBudgets = [...alive].map((k) => remaining.get(k) ?? 0);
    const totalMarketCashBefore = survivingBudgets.reduce((s, n) => s + n, 0);
    const winnerBudgetBefore = ev.winnerTeamKey && remaining.has(ev.winnerTeamKey)
      ? remaining.get(ev.winnerTeamKey)
      : null;
    const teamsAlive = alive.size;
    const seasonPhase = classifyPhase(teamsAlive, totalTeams);

    const pctOfWinnerBudget = winnerBudgetBefore && winnerBudgetBefore > 0
      ? round2((ev.faabBid / winnerBudgetBefore) * 100)
      : null;
    const pctOfMarketCash = totalMarketCashBefore > 0
      ? round2((ev.faabBid / totalMarketCashBefore) * 100)
      : null;

    if (ev.winnerTeamKey && remaining.has(ev.winnerTeamKey)) {
      remaining.set(ev.winnerTeamKey, Math.max(0, (remaining.get(ev.winnerTeamKey) ?? 0) - ev.faabBid));
      spent.set(ev.winnerTeamKey, (spent.get(ev.winnerTeamKey) ?? 0) + ev.faabBid);
    }
    const winnerBudgetAfter = ev.winnerTeamKey && remaining.has(ev.winnerTeamKey)
      ? remaining.get(ev.winnerTeamKey)
      : null;

    contextualBids.push({
      transaction_key: ev.transaction_key,
      date: ev.date,
      timestamp: ev.timestamp,
      waveIndex: eliminationsSoFar,
      seasonPhase,
      teamsAlive,
      player: ev.player,
      pos: ev.pos,
      nflTeam: ev.nflTeam,
      winnerTeamKey: ev.winnerTeamKey,
      faabBid: ev.faabBid,
      winnerBudgetBefore,
      winnerBudgetAfter,
      pctOfWinnerBudget,
      totalMarketCashBefore,
      avgSurvivingBudget: mean(survivingBudgets),
      medianSurvivingBudget: median(survivingBudgets),
      maxSurvivingBudget: survivingBudgets.length ? Math.max(...survivingBudgets) : 0,
      pctOfMarketCash,
      cumulativeDeadBudget,
      dropped: ev.dropped,
    });
  }

  const summarizeGroup = (rows) => ({
    count: rows.length,
    medianBid: median(rows.map((r) => r.faabBid)),
    meanBid: mean(rows.map((r) => r.faabBid)),
    maxBid: rows.length ? Math.max(...rows.map((r) => r.faabBid)) : 0,
    medianPctWinnerBudget: median(rows.map((r) => r.pctOfWinnerBudget).filter((n) => n != null)),
    medianPctMarketCash: median(rows.map((r) => r.pctOfMarketCash).filter((n) => n != null)),
    avgTeamsAlive: mean(rows.map((r) => r.teamsAlive)),
    avgMarketCash: mean(rows.map((r) => r.totalMarketCashBefore)),
  });

  const byPhase = {};
  for (const ph of ['early', 'middle', 'late']) {
    const rows = contextualBids.filter((b) => b.seasonPhase === ph);
    if (rows.length) byPhase[ph] = summarizeGroup(rows);
  }

  const byPosition = {};
  const posGroups = new Map();
  for (const b of contextualBids) {
    const p = b.pos || 'UNKNOWN';
    const list = posGroups.get(p) || [];
    list.push(b);
    posGroups.set(p, list);
  }
  for (const [pos, rows] of [...posGroups.entries()].sort((a, b) => b[1].length - a[1].length)) {
    byPosition[pos] = summarizeGroup(rows);
  }

  const teamBudgets = teamKeys.map((k) => {
    const elim = elimMetaByTeam.get(k) || null;
    return {
      teamKey: k,
      startingBudget,
      totalSpent: spent.get(k) ?? 0,
      remainingBudget: remaining.get(k) ?? 0,
      status: elim ? 'eliminated' : 'alive',
      eliminatedDate: elim ? elim.date : null,
      deadBudgetLost: elim ? elim.deadBudget : 0,
    };
  });

  return {
    leagueId: archive?.leagueId || '',
    leagueName: archive?.leagueName || '',
    leagueKey: archive?.leagueKey || '',
    season: archive?.season || '',
    startingBudget,
    initialTeams: totalTeams,
    startingMarketCash: totalTeams * startingBudget,
    eliminationsDetected: eliminations.length,
    teamsRemaining: alive.size,
    totalFaabBids: contextualBids.length,
    totalFaabSpent: contextualBids.reduce((s, b) => s + b.faabBid, 0),
    cumulativeDeadBudget,
    survivingMarketCashFinal: [...alive].reduce((s, k) => s + (remaining.get(k) ?? 0), 0),
    byPhase,
    byPosition,
    waves: waveLog,
    teamBudgets,
    bids: contextualBids,
  };
}
