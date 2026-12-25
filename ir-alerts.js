// Stuck-IR check: a player who sits in an injury slot but no longer qualifies
// for it. Yahoo usually refuses adds until that is fixed, but leaving a player
// there is often the manager's plan, so this is recorded and never sent out.
// Everything here is pure - worker.js does the Yahoo reads and the saving.

export const IR_SLOTS = ['IR', 'IR+', 'IL', 'IL+'];
const isIrSlot = (slot) => IR_SLOTS.includes(slot);
// Only a cross-check on Yahoo's own eligibility, never the deciding rule:
// statuses that name an injury list outright. "O" is left out on purpose, since
// whether it qualifies differs by league and sport.
const INJURY_LIST_STATUS = /^(IR|IL|LTIR|INJ|PUP|NFI)/i;
const MAX_READ_AGE_MS = 60 * 60 * 1000;

const qualifiesFor = (slot, eligible) =>
  eligible.includes(slot) || (slot.endsWith('+') && eligible.includes(slot.slice(0, -1)));

// Why this refresh cannot be used, or '' when Yahoo's roster is live.
// syncLeagueSnapshot falls back to saved or FantasyPros rosters, so a snapshot
// existing says nothing about whether Yahoo was read.
export function notCheckedReason(snapshot, now = Date.now(), failure = '') {
  if (!snapshot) return failure || 'The league refresh failed.';
  const yahoo = snapshot.sourceStatus?.yahoo;
  if (!yahoo) return 'Yahoo reading is turned off for this league.';
  if (!yahoo.ok) return yahoo.error || 'The Yahoo read failed.';
  const roster = snapshot.freshness?.roster;
  if (!roster?.current || roster.source !== 'yahoo' || snapshot.coverage?.roster !== 'yahoo') return 'Yahoo did not return a current roster.';
  if (!yahoo.syncedAt || now - yahoo.syncedAt > MAX_READ_AGE_MS) return 'The Yahoo roster is out of date.';
  if (!snapshot.roster.some((p) => p.roster_slot)) return 'Yahoo did not return lineup slots.';
  return '';
}

// Splits the players in IR-type slots into stuck ones and ones the data cannot
// settle. `uncertain` is '' only when Yahoo's eligibility decides it alone.
export function findStuckPlayers(snapshot) {
  const listsIr = (p) => (p.ir_eligible_positions || []).length > 0;
  // Yahoo lists an IR-type position only while a player qualifies. If nobody on
  // the roster or in the player pool has one, treat that as Yahoo not sending
  // it, not as proof that a player stopped qualifying.
  const yahooSendsIr = [...snapshot.roster, ...(snapshot.freshness?.available?.current ? snapshot.available : [])].some(listsIr);
  const stuck = [], unverified = [];
  for (const p of snapshot.roster) {
    if (!isIrSlot(p.roster_slot)) continue;
    const status = p.injury_status || '';
    const row = { playerKey: p.player_key || p.name, name: p.name, slot: p.roster_slot, status, note: p.notes || '' };
    const known = Array.isArray(p.ir_eligible_positions) && yahooSendsIr;
    if (known && qualifiesFor(p.roster_slot, p.ir_eligible_positions)) {
      if (!status) stuck.push({ ...row, uncertain: `Yahoo shows no injury status, but still lists this player as allowed in ${p.roster_slot}.` });
    } else if (known) {
      stuck.push({ ...row, uncertain: INJURY_LIST_STATUS.test(status) ? `Yahoo shows the status ${status}, but does not list this player as allowed in ${p.roster_slot}.` : '' });
    } else if (INJURY_LIST_STATUS.test(status)) {
      unverified.push({ ...row, reason: `Yahoo did not say who is allowed in ${p.roster_slot}. The status ${status} suggests this player still is.` });
    } else {
      stuck.push({ ...row, uncertain: `Yahoo did not say who is allowed in ${p.roster_slot}, so this is based on the injury status alone.` });
    }
  }
  return { stuck, unverified };
}

// Next saved state from the previous one. A failed read changes no problem: it
// neither clears nor confirms anything.
export function nextIrState(previous, profile, snapshot, now = Date.now(), failure = '') {
  const prev = previous || {};
  const base = { leagueId: profile.id, leagueName: profile.name || 'League', checkedAt: now, lastGoodReadAt: prev.lastGoodReadAt || null, open: prev.open || {}, unverified: prev.unverified || [], resolved: prev.resolved || [] };
  const reason = notCheckedReason(snapshot, now, failure);
  if (reason) return { ...base, result: 'not_checked', reason };
  const { stuck, unverified } = findStuckPlayers(snapshot);
  const unsettled = new Set(unverified.map((p) => p.playerKey));
  const open = {}, resolved = [];
  for (const [key, was] of Object.entries(base.open)) {
    if (unsettled.has(key)) open[key] = was;
    else if (!stuck.some((p) => p.playerKey === key)) resolved.push({ playerKey: key, name: was.name, slot: was.slot, firstSeenAt: was.firstSeenAt, resolvedAt: now });
  }
  for (const p of stuck) {
    const was = base.open[p.playerKey];
    open[p.playerKey] = { firstSeenAt: was?.firstSeenAt || now, ...p };
  }
  return { ...base, result: Object.keys(open).length ? 'stuck' : unverified.length ? 'unverified' : 'clear', reason: '', lastGoodReadAt: snapshot.sourceStatus.yahoo.syncedAt, open, unverified, resolved: [...resolved, ...base.resolved].slice(0, 20) };
}
