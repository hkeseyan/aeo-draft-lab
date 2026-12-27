// Read-only Fantrax draft normalization (built against Fantrax's documented
// fxea/general API — see go-fantrax and existing /api/import/fantrax route).
// Output matches the snapshot shape shared with Yahoo and Sleeper live sync:
//   { teams:[{key,name,slot,mine:false}], results:[{pick,round,name,pos,teamKey,playerKey,keeper,cost}],
//     tradedPicks:[{round,originalKey,originalSlot,ownerKey}], keepers:[], count }
// Single-league keys are live in KV (PR #134), but live draft-endpoint response shapes are not verified yet.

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

function normalizePos(raw) {
  if (!raw) return '';
  const vals = Array.isArray(raw) ? raw : String(raw).split(/[,/|+]/);
  return [...new Set(vals.map((x) => String((x && (x.position || x)) || '').trim().toUpperCase()).filter(Boolean))][0] || '';
}

export function normalizeFantraxDraft(draftResults = {}, leagueInfo = {}, playerIdsRaw = {}, draftPicksRaw = null) {
  const teamInfo = (leagueInfo && leagueInfo.teamInfo) || {};
  const playerInfo = (leagueInfo && leagueInfo.playerInfo) || {};
  const idMeta = indexPlayerIds(playerIdsRaw);
  const draftOrder = Array.isArray(draftResults && draftResults.draftOrder) ? draftResults.draftOrder.map(String) : [];
  const slotByTeam = new Map(draftOrder.map((tid, idx) => [tid, idx + 1]));

  const teamIds = [...new Set([...draftOrder, ...Object.keys(teamInfo)])];
  const teams = teamIds.map((tid) => {
    const info = teamInfo[tid] || {};
    return {
      key: tid,
      name: info.name || info.teamName || tid,
      slot: slotByTeam.has(tid) ? slotByTeam.get(tid) : null,
      mine: false,
    };
  });

  // Fantrax's getPlayerIds returns "Last, First" (e.g. "Jokic, Nikola", "Porter Jr., Michael").
  // Draft Lab expects "First Last" to match player pools.
  const flipLastFirst = (raw) => {
    const s = String(raw || '').trim();
    const i = s.indexOf(',');
    if (i < 0) return s;
    const last = s.slice(0, i).trim();
    const rest = s.slice(i + 1).trim();
    if (!rest) return last;
    const suf = rest.match(/^(.*?)\s+(Jr\.?|Sr\.?|II|III|IV|V)$/i);
    if (suf) return `${suf[1].trim()} ${last} ${suf[2].trim()}`.replace(/\s+/g, ' ').trim();
    return `${rest} ${last}`.replace(/\s+/g, ' ').trim();
  };
  const nameOf = (pid) => {
    const m = idMeta[String(pid)] || {};
    const legacy = playerInfo[pid] || playerInfo[String(pid)] || {};
    const direct =
      m.name || m.playerName || m.fullName ||
      legacy.name || legacy.playerName || legacy.fullName;
    if (direct) return flipLastFirst(direct);
    return (
      [m.firstName, m.lastName].filter(Boolean).join(' ').trim() ||
      [legacy.firstName, legacy.lastName].filter(Boolean).join(' ').trim() ||
      ''
    );
  };
  const posOf = (pid, item) => {
    const m = idMeta[String(pid)] || {};
    const legacy = playerInfo[pid] || playerInfo[String(pid)] || {};
    return normalizePos(
      (item && (item.position || item.pos)) ||
      legacy.eligiblePos || legacy.eligiblePositions || legacy.position ||
      m.position || m.positions || ''
    );
  };

  const results = (Array.isArray(draftResults && draftResults.draftPicks) ? draftResults.draftPicks : [])
    .filter((p) => p && p.pick && p.playerId && p.teamId)
    .map((p) => {
      const pid = String(p.playerId);
      const rawCost = p.bid ?? p.cost ?? p.salary ?? null;
      const cost = rawCost != null && rawCost !== '' && Number.isFinite(Number(rawCost)) ? Number(rawCost) : null;
      return {
        pick: Number(p.pick),
        round: Number(p.round) || null,
        name: nameOf(pid),
        pos: posOf(pid, p),
        teamKey: String(p.teamId),
        playerKey: pid,
        keeper: !!(p.isKeeper || p.keeper),
        cost,
      };
    })
    .sort((a, b) => a.pick - b.pick);

  // Opportunistic traded-pick extraction: getDraftPicks shape is not yet live-verified.
  // Only emit rows that explicitly name a round, original owner, and different current owner.
  const tradedPicks = [];
  const rawList = Array.isArray(draftPicksRaw)
    ? draftPicksRaw
    : (draftPicksRaw && (Array.isArray(draftPicksRaw.draftPicks) ? draftPicksRaw.draftPicks : (Array.isArray(draftPicksRaw.picks) ? draftPicksRaw.picks : [])));
  for (const t of rawList || []) {
    if (!t || typeof t !== 'object') continue;
    const round = Number(t.round);
    const originalKey = t.originalTeamId ?? t.origTeamId ?? t.originalOwnerId ?? null;
    const ownerKey = t.ownerTeamId ?? t.currentTeamId ?? t.teamId ?? t.ownerId ?? null;
    if (!round || originalKey == null || ownerKey == null) continue;
    if (String(originalKey) === String(ownerKey)) continue;
    if (t.currentYear === false || t.future === true) continue;
    tradedPicks.push({
      round,
      originalKey: String(originalKey),
      originalSlot: slotByTeam.has(String(originalKey)) ? slotByTeam.get(String(originalKey)) : null,
      ownerKey: String(ownerKey),
    });
  }

  return {
    source: 'Fantrax live draft',
    fetchedAt: new Date().toISOString(),
    draftType: (() => {
      const raw = draftResults && draftResults.draftType ? String(draftResults.draftType).toLowerCase() : null;
      return raw === 'straight' ? 'linear' : raw;
    })(),
    reversalRound: (() => {
      const r = draftResults && draftResults.reversalRound != null ? Number(draftResults.reversalRound) : (draftResults && draftResults.thirdRoundReversal ? 3 : 0);
      return Number.isInteger(r) && r >= 2 ? r : 0;
    })(),
    status: draftResults && draftResults.draftState ? String(draftResults.draftState).toLowerCase() : null,
    teams,
    results,
    tradedPicks,
    keepers: [],
    count: results.length,
  };
}
