// Quiet log of Yahoo injury-status changes for players on the connected
// account's NBA and NHL teams. It exists to measure how quickly Yahoo updates,
// so it never alerts anyone. Everything here is pure - worker.js does the Yahoo
// read and the saving.

export const INJURY_LOG_CRON = '5,20,35,50 * * * *';
export const INJURY_LOG_KEY = 'injuryLog';
export const INJURY_LOG_SPORTS = ['nba', 'nhl'];
const KEEP_MS = 21 * 24 * 60 * 60 * 1000;
const MAX_CHANGES = 2000;

// 5:05am to 11:50pm Pacific: from the earliest game-day reports for early
// tip-offs until after waivers are set. Nothing overnight.
export function isInjuryLogTime(date) {
  const hour = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', hour: 'numeric', hourCycle: 'h23' }).format(date));
  return hour >= 5;
}

// The same player on several teams is one entry.
export function currentStatuses(players) {
  const out = {};
  for (const p of players) out[p.player_key] = { name: p.name, team: p.team || '', status: p.injury_status || '', note: p.notes || '' };
  return out;
}

// `reads` is { nba: players[], nhl: players[] }. A sport that comes back empty
// after having players is treated as a bad read, so its last statuses stay.
export function nextInjuryLog(previous, reads, now, failure = '') {
  const prev = previous || {};
  const log = {
    startedAt: prev.startedAt || now,
    lastCheckAt: now,
    checks: (prev.checks || 0) + 1,
    failedChecks: prev.failedChecks || 0,
    lastFailure: prev.lastFailure || null,
    sports: { ...(prev.sports || {}) },
    changes: (prev.changes || []).filter((c) => now - c.seenAt < KEEP_MS)
  };
  const problems = failure ? [failure] : [];
  if (!failure) for (const sport of INJURY_LOG_SPORTS) {
    const before = log.sports[sport];
    const players = currentStatuses(reads[sport] || []);
    if (!Object.keys(players).length) {
      if (before && Object.keys(before.players).length) problems.push(`Yahoo returned no ${sport.toUpperCase()} players.`);
      continue;
    }
    for (const [key, p] of Object.entries(players)) {
      const was = before?.players[key];
      // First seen, or newly added to a team: a starting point, not a change.
      if (!was || (was.status === p.status && was.note === p.note)) continue;
      // The change happened between these two checks.
      log.changes.push({ sport, player: p.name, team: p.team, from: was.status, to: p.status, fromNote: was.note, toNote: p.note, lastSeenBeforeAt: before.readAt, seenAt: now });
    }
    log.sports[sport] = { readAt: now, players };
  }
  if (problems.length) {
    log.failedChecks += 1;
    log.lastFailure = { at: now, reason: problems.join(' ') };
  }
  log.changes = log.changes.slice(-MAX_CHANGES);
  return log;
}
