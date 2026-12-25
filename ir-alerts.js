// Stuck-IR check: a player who sits in an injury slot but no longer qualifies
// for it. Yahoo usually refuses adds until that is fixed. Everything here is
// pure - worker.js does the Yahoo reads, the saving and the sending.
import { yahooHockeySettings } from './yahoo-hockey-export.js';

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

// What the roster has room for. rawSettings is Yahoo's league settings response,
// or null when it could not be read; `known` is false then.
function rosterRoom(snapshot, rawSettings) {
  const capacity = new Map();
  if (rawSettings) for (const { position, count } of yahooHockeySettings(rawSettings).rosterPositions) capacity.set(position, count || 0);
  const used = (slot) => snapshot.roster.filter((p) => p.roster_slot === slot).length;
  const open = (slot) => Math.max(0, (capacity.get(slot) || 0) - used(slot));
  const lineup = [...capacity.keys()].filter((slot) => slot !== 'BN' && slot !== 'NA' && !isIrSlot(slot) && open(slot));
  return { known: capacity.size > 0, open, lineup };
}
const swapsFor = (player, snapshot) => snapshot.roster.filter((p) => p.roster_slot && !isIrSlot(p.roster_slot) && qualifiesFor(player.slot, p.ir_eligible_positions || []));
function otherIrSlots(player, snapshot, room) {
  const eligible = snapshot.roster.find((p) => (p.player_key || p.name) === player.playerKey)?.ir_eligible_positions || [];
  return IR_SLOTS.filter((slot) => slot !== player.slot && room.open(slot) && qualifiesFor(slot, eligible));
}

// What adding one player would cost now: every stuck player and the new one
// each need a spot, and open bench and lineup spots cover some of them.
export function pickupCost(player, snapshot, rawSettings, stuck) {
  const room = rosterRoom(snapshot, rawSettings);
  if (!room.known) return 'How many players you would have to drop to add one is unknown, because Yahoo\'s league settings could not be read.';
  const spots = room.open('BN') + room.lineup.reduce((sum, slot) => sum + room.open(slot), 0);
  const drops = Math.max(0, stuck.length + 1 - spots);
  const who = stuck.length === 1 ? '1 stuck player' : `${stuck.length} stuck players`;
  const counted = `This counts ${who} and ${spots === 1 ? '1 open spot' : `${spots || 'no'} open spots`}${room.lineup.length ? ', if the positions fit' : ''}.`;
  if (!drops) return `To add one player now, you would not have to drop anyone. ${counted}`;
  const cheaper = swapsFor(player, snapshot).length || otherIrSlots(player, snapshot, room).length;
  return `To add one player now, you would have to drop ${stuck.some((p) => p.uncertain) ? 'up to ' : ''}${drops} ${drops === 1 ? 'player' : 'players'}. ${counted}${cheaper ? ' Moving someone into an injury slot, as below, would lower it.' : ''}`;
}

// Moves that work for this roster.
export function suggestFixes(player, snapshot, rawSettings, stuckCount = 1) {
  const room = rosterRoom(snapshot, rawSettings), bench = room.open('BN');
  const fixes = otherIrSlots(player, snapshot, room).map((slot) => `Move ${player.name} to the open ${slot} slot, which still allows this player.`);
  if (!room.known) {
    fixes.push(`If you have an open bench spot, move ${player.name} there.`);
  } else if (bench) {
    fixes.push(`Move ${player.name} to the bench. ${bench === 1 ? '1 bench spot is' : `${bench} bench spots are`} open.`);
    if (stuckCount > bench) fixes.push(`${stuckCount} players are stuck in this league, so the open bench space does not cover them all.`);
  } else if (room.lineup.length) {
    fixes.push(`Your bench is full, but a lineup spot is open (${room.lineup.join(', ')}). Move ${player.name} there if the position fits, or move a bench player there and ${player.name} to the bench.`);
  }
  const swap = swapsFor(player, snapshot);
  if (swap.length) fixes.push(`Swap: ${swap.map((p) => p.name).join(' or ')} can go in ${player.slot}, which frees a spot for ${player.name}.`);
  fixes.push(`${room.known && !bench && !room.lineup.length ? 'Your roster is full. Drop' : 'Drop'} any one player on your roster to make room. That could be ${player.name} or anyone else. Being in an injury slot does not decide it.`);
  return fixes;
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
    open[p.playerKey] = { firstSeenAt: now, emailedAt: null, attempts: 0, ...was, ...p };
  }
  return { ...base, result: Object.keys(open).length ? 'stuck' : unverified.length ? 'unverified' : 'clear', reason: '', lastGoodReadAt: snapshot.sourceStatus.yahoo.syncedAt, open, unverified, resolved: [...resolved, ...base.resolved].slice(0, 20) };
}

export const pacificTime = (ms) => new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }).format(new Date(ms));

export function irAlertEmail(player, leagueName, readAt, fixes, cost) {
  const h = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const status = [player.status || 'no injury status', player.note].filter(Boolean).join(', ');
  return {
    subject: `${player.uncertain ? 'Possibly stuck' : 'Stuck'} in ${player.slot}: ${player.name} (${leagueName})`,
    html: `<h2>${h(player.name)} ${player.uncertain ? 'may be' : 'is'} stuck in your ${h(player.slot)} slot</h2>` +
      `<p><b>League:</b> ${h(leagueName)}<br><b>Slot:</b> ${h(player.slot)}<br><b>Yahoo status:</b> ${h(status)}</p>` +
      (player.uncertain ? `<p><b>Not certain:</b> ${h(player.uncertain)} Check Yahoo before you act.</p>` : `<p>Yahoo no longer lists this player as allowed in ${h(player.slot)}.</p>`) +
      `<p><b>No action is needed unless you want to add someone or start this player.</b> You can still change the rest of your lineup. Yahoo can block pickups while a player who no longer qualifies is in an injury slot.</p>` +
      `<p><b>Cost of a pickup:</b> ${h(cost)}</p>` +
      `<p><b>Ways to free the slot, if you want to:</b></p><ul>${fixes.map((f) => `<li>${h(f)}</li>`).join('')}</ul>` +
      `<p>Yahoo was read ${h(pacificTime(readAt))}. Draft Lab has not changed anything on your team.</p>`
  };
}
