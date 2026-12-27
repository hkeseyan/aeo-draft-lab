// Generalized cross-sport Yahoo transaction diff (P1 Step 2).
// Pure module (zero I/O): worker.js fetches Yahoo transactions and stores state
// in KV only when the content hash changes.
import { sha256Hex } from './coverage-ledger.js';

export const txnScanKey = (lg) => `txnScan:${lg}`;

const MAX_SEEN_KEYS = 200;
const MAX_HISTORY = 50;
const RECENT_DROP_WINDOW_MS = 48 * 60 * 60 * 1000;
const RECENT_WAIVER_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

function normalizeTxn(t) {
  const players = Array.isArray(t?.players)
    ? t.players.map((p) => ({
        player_key: String(p.player_key || ''),
        name: String(p.name || ''),
        pos: String(p.pos || ''),
        team: String(p.team || ''),
        type: String(p.type || '').toLowerCase(),
        source_type: String(p.source_type || '').toLowerCase(),
        source_team_key: String(p.source_team_key || ''),
        destination_type: String(p.destination_type || '').toLowerCase(),
        destination_team_key: String(p.destination_team_key || ''),
      }))
    : [];
  const faab = t?.faab_bid == null || t?.faab_bid === '' ? null : Number(t.faab_bid);
  return {
    transaction_key: String(t?.transaction_key || ''),
    type: String(t?.type || '').toLowerCase(),
    status: String(t?.status || '').toLowerCase(),
    timestamp: Number(t?.timestamp) || 0,
    faab_bid: Number.isFinite(faab) ? faab : null,
    players,
  };
}

function classifyTransaction(txn, myTeamKey) {
  const myMoves = [];
  const drops = [];
  let isWaiverOutcome = txn.faab_bid != null;
  let involvesMyTeam = false;

  for (const p of txn.players) {
    const acquiredByMe = !!(myTeamKey && p.destination_team_key === myTeamKey);
    const lostByMe = !!(myTeamKey && p.source_team_key === myTeamKey);
    if (acquiredByMe || lostByMe) involvesMyTeam = true;

    if (acquiredByMe) {
      myMoves.push({
        transaction_key: txn.transaction_key,
        timestamp: txn.timestamp,
        direction: 'acquired',
        action: p.type || txn.type,
        player_key: p.player_key,
        name: p.name,
        pos: p.pos,
        team: p.team,
        source_type: p.source_type,
        faab_bid: txn.faab_bid,
      });
    }
    if (lostByMe) {
      myMoves.push({
        transaction_key: txn.transaction_key,
        timestamp: txn.timestamp,
        direction: 'dropped_or_traded',
        action: p.type || txn.type,
        player_key: p.player_key,
        name: p.name,
        pos: p.pos,
        team: p.team,
        destination_type: p.destination_type,
      });
    }
    if (
      p.type === 'drop' ||
      p.destination_type === 'waivers' ||
      p.destination_type === 'freeagents'
    ) {
      drops.push({
        transaction_key: txn.transaction_key,
        timestamp: txn.timestamp,
        player_key: p.player_key,
        name: p.name,
        pos: p.pos,
        team: p.team,
        source_team_key: p.source_team_key,
        destination_type: p.destination_type,
        byMe: lostByMe,
      });
    }
    if (p.source_type === 'waivers') isWaiverOutcome = true;
  }

  const waiverOutcome = isWaiverOutcome
    ? {
        transaction_key: txn.transaction_key,
        timestamp: txn.timestamp,
        type: txn.type,
        faab_bid: txn.faab_bid,
        added: txn.players
          .filter((p) => p.type === 'add' || p.destination_type === 'team')
          .map((p) => ({
            player_key: p.player_key,
            name: p.name,
            pos: p.pos,
            team: p.team,
            team_key: p.destination_team_key,
          })),
        dropped: txn.players
          .filter((p) => p.type === 'drop')
          .map((p) => ({
            player_key: p.player_key,
            name: p.name,
            pos: p.pos,
            team: p.team,
            team_key: p.source_team_key,
          })),
        mine: involvesMyTeam,
      }
    : null;

  const commishAction =
    txn.type === 'commish'
      ? {
          transaction_key: txn.transaction_key,
          timestamp: txn.timestamp,
          involvesMyTeam,
          players: txn.players.map((p) => ({
            player_key: p.player_key,
            name: p.name,
            type: p.type,
            source_team_key: p.source_team_key,
            destination_team_key: p.destination_team_key,
          })),
        }
      : null;

  return { myMoves, drops, waiverOutcome, commishAction, involvesMyTeam };
}

// Compare current Yahoo transactions against the previous scan watermark.
// On the initial baseline scan, records seen keys and recent context without
// firing false alerts for old historical moves.
export function diffTransactions(previousState, rawTransactions = [], myTeamKey = '', now = Date.now()) {
  const prev = previousState || null;
  const txns = (Array.isArray(rawTransactions) ? rawTransactions : [])
    .map(normalizeTxn)
    .filter((t) => t.transaction_key && (!t.status || t.status === 'successful'))
    .sort((a, b) => b.timestamp - a.timestamp || b.transaction_key.localeCompare(a.transaction_key));

  const seenKeys = [...new Set([...txns.map((t) => t.transaction_key), ...(prev?.seenKeys || [])])].slice(0, MAX_SEEN_KEYS);
  const latest = txns[0] || null;
  const lastTransactionKey = latest?.transaction_key || prev?.lastTransactionKey || null;
  const lastTransactionTimestamp = latest?.timestamp || prev?.lastTransactionTimestamp || 0;

  // Baseline capture: record watermark + recent drops/waivers without flagging old moves as new.
  if (!prev || !prev.initialized) {
    const recentDrops = [];
    const recentWaiverOutcomes = [];
    for (const txn of txns) {
      const ageMs = txn.timestamp ? Math.max(0, now - txn.timestamp * 1000) : Infinity;
      const c = classifyTransaction(txn, myTeamKey);
      if (ageMs <= RECENT_DROP_WINDOW_MS) recentDrops.push(...c.drops);
      if (c.waiverOutcome && ageMs <= RECENT_WAIVER_WINDOW_MS) recentWaiverOutcomes.push(c.waiverOutcome);
    }
    const nextState = {
      initialized: true,
      scannedAt: now,
      seenKeys,
      lastTransactionKey,
      lastTransactionTimestamp,
      lastMyRosterChangeAt: null,
      recentMyMoves: [],
      recentDrops: recentDrops.slice(0, 30),
      recentWaiverOutcomes: recentWaiverOutcomes.slice(0, 30),
      recentCommishActions: [],
      history: [],
    };
    return {
      nextState,
      diff: {
        isBaseline: true,
        newCount: 0,
        myMoves: [],
        newlyDropped: [],
        waiverOutcomes: [],
        commishActions: [],
        requiresLineupReaudit: false,
        scannedAt: now,
      },
    };
  }

  const prevSeen = new Set(prev.seenKeys || []);
  const floorTs = prev.lastTransactionTimestamp ? prev.lastTransactionTimestamp - 3600 : 0;
  const newTxns = txns.filter((t) => !prevSeen.has(t.transaction_key) && (!floorTs || !t.timestamp || t.timestamp >= floorTs));

  const myMoves = [];
  const newlyDropped = [];
  const waiverOutcomes = [];
  const commishActions = [];

  for (const txn of newTxns) {
    const c = classifyTransaction(txn, myTeamKey);
    myMoves.push(...c.myMoves);
    newlyDropped.push(...c.drops);
    if (c.waiverOutcome) waiverOutcomes.push(c.waiverOutcome);
    if (c.commishAction) commishActions.push(c.commishAction);
  }

  const requiresLineupReaudit =
    myMoves.length > 0 || commishActions.some((a) => a.involvesMyTeam);

  const lastMyRosterChangeAt = requiresLineupReaudit
    ? now
    : prev.lastMyRosterChangeAt || null;

  const historyEntry = newTxns.length
    ? {
        detectedAt: now,
        newCount: newTxns.length,
        myMovesCount: myMoves.length,
        newlyDroppedCount: newlyDropped.length,
        waiverOutcomesCount: waiverOutcomes.length,
        commishActionsCount: commishActions.length,
        requiresLineupReaudit,
      }
    : null;

  const recentMyMoves = myMoves.length
    ? [...myMoves, ...(prev.recentMyMoves || [])].slice(0, 25)
    : (prev.recentMyMoves || []).slice(0, 25);

  const recentDrops = newlyDropped.length
    ? [...newlyDropped, ...(prev.recentDrops || [])].slice(0, 30)
    : (prev.recentDrops || []).slice(0, 30);

  const recentWaiverOutcomes = waiverOutcomes.length
    ? [...waiverOutcomes, ...(prev.recentWaiverOutcomes || [])].slice(0, 30)
    : (prev.recentWaiverOutcomes || []).slice(0, 30);

  const recentCommishActions = commishActions.length
    ? [...commishActions, ...(prev.recentCommishActions || [])].slice(0, 20)
    : (prev.recentCommishActions || []).slice(0, 20);

  const history = historyEntry
    ? [historyEntry, ...(prev.history || [])].slice(0, MAX_HISTORY)
    : (prev.history || []).slice(0, MAX_HISTORY);

  const nextState = {
    initialized: true,
    scannedAt: now,
    seenKeys,
    lastTransactionKey,
    lastTransactionTimestamp,
    lastMyRosterChangeAt,
    recentMyMoves,
    recentDrops,
    recentWaiverOutcomes,
    recentCommishActions,
    history,
  };

  return {
    nextState,
    diff: {
      isBaseline: false,
      newCount: newTxns.length,
      myMoves,
      newlyDropped,
      waiverOutcomes,
      commishActions,
      requiresLineupReaudit,
      scannedAt: now,
    },
  };
}

// Hash transaction scan state excluding volatile scannedAt so unchanged polls
// skip KV writes.
export async function txnScanContentHash(state) {
  const { scannedAt, contentHash, ...rest } = state || {};
  return sha256Hex(rest);
}
