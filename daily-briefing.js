// Five-minute consolidated in-season briefing (P2 foundation).
// Pure module (zero I/O): turns coverage ledger entries and transaction scans
// into the structured 5-minute briefing defined in
// docs/IN_SEASON_OPERATIONS_ROADMAP.md, plus a short voice-ready text summary.
// Never sends notifications by itself and never hides stale/unknown reads.

import { sha256Hex } from './coverage-ledger.js';

export const BRIEF_INDEX_KEY = 'briefIndex';
export const briefKey = (date) => `brief:${date}`;
export const MAX_SAVED_BRIEFINGS = 30;

export async function briefContentHash(brief) {
  const { generatedAt, contentHash, textSummary, ...rest } = brief || {};
  return sha256Hex(rest);
}

function fmtPt(ms) {
  if (!ms) return 'unknown time';
  try {
    return new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/Los_Angeles',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      timeZoneName: 'short',
    }).format(new Date(ms));
  } catch {
    return new Date(ms).toISOString();
  }
}

export function buildDailyBriefing({
  coverageSummary,
  txnScansByLeague = {},
  now = Date.now(),
}) {
  const leagues = Array.isArray(coverageSummary?.leagues) ? coverageSummary.leagues : [];
  const counts = coverageSummary?.counts || {
    VERIFIED_SAFE: 0,
    ACTION_REQUIRED: 0,
    PARTIAL: 0,
    UNVERIFIED: 0,
    ERROR: 0,
  };

  const actionItems = [];
  const advisories = [];
  const uncertainty = [];
  const waiverOutcomes = [];
  const newlyDropped = [];

  for (const entry of leagues) {
    const label = entry.leagueName || entry.leagueId;
    for (const issue of entry.issues || []) {
      actionItems.push({
        leagueId: entry.leagueId,
        leagueName: label,
        sport: entry.sport,
        status: entry.status,
        code: issue.code || 'issue',
        message: issue.message,
        sourceSyncedAt: entry.lastSuccessfulReadAt || null,
      });
    }
    for (const adv of entry.advisories || []) {
      advisories.push({
        leagueId: entry.leagueId,
        leagueName: label,
        sport: entry.sport,
        code: adv.code || 'advisory',
        message: adv.message,
      });
    }
    if (entry.status === 'UNVERIFIED' || entry.status === 'ERROR' || (entry.uncertainty || []).length) {
      uncertainty.push({
        leagueId: entry.leagueId,
        leagueName: label,
        status: entry.status,
        reasons: entry.uncertainty || [],
      });
    }

    const scan = txnScansByLeague[entry.leagueId];
    if (scan) {
      for (const w of scan.recentWaiverOutcomes || []) {
        waiverOutcomes.push({
          leagueId: entry.leagueId,
          leagueName: label,
          sport: entry.sport,
          scannedAt: scan.scannedAt || null,
          ...w,
        });
      }
      for (const d of scan.recentDrops || []) {
        newlyDropped.push({
          leagueId: entry.leagueId,
          leagueName: label,
          sport: entry.sport,
          scannedAt: scan.scannedAt || null,
          ...d,
        });
      }
    }
  }

  waiverOutcomes.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
  newlyDropped.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));

  const lines = [];
  lines.push(`Fantasy briefing — ${fmtPt(now)}`);
  lines.push(
    `Coverage (${leagues.length} leagues): ${counts.VERIFIED_SAFE || 0} verified safe, ${counts.ACTION_REQUIRED || 0} action required, ${counts.PARTIAL || 0} partial, ${counts.UNVERIFIED || 0} unverified, ${counts.ERROR || 0} error.`
  );

  if (actionItems.length) {
    lines.push('');
    lines.push(`Action required (${actionItems.length}):`);
    for (const item of actionItems.slice(0, 12)) {
      lines.push(`- ${item.leagueName}: ${item.message}`);
    }
    if (actionItems.length > 12) lines.push(`- ...and ${actionItems.length - 12} more.`);
  } else {
    lines.push('');
    lines.push('Action required: none flagged across verified leagues.');
  }

  if (waiverOutcomes.length) {
    lines.push('');
    lines.push(`Recent waiver outcomes (${waiverOutcomes.length}):`);
    for (const w of waiverOutcomes.slice(0, 8)) {
      const adds = (w.added || []).map((p) => p.name).join(', ') || 'none';
      const drops = (w.dropped || []).map((p) => p.name).join(', ');
      const bid = w.faab_bid != null ? ` ($${w.faab_bid})` : '';
      lines.push(`- ${w.leagueName}${w.mine ? ' [YOU]' : ''}: +${adds}${bid}${drops ? ` / -${drops}` : ''}`);
    }
  }

  if (newlyDropped.length) {
    lines.push('');
    lines.push(`Newly dropped watchlist (${newlyDropped.length}):`);
    for (const d of newlyDropped.slice(0, 10)) {
      lines.push(`- ${d.leagueName}: ${d.name}${d.pos ? ` (${d.pos})` : ''}${d.team ? ` ${d.team}` : ''}`);
    }
  }

  if (advisories.length) {
    lines.push('');
    lines.push(`Advisories (${advisories.length}):`);
    for (const a of advisories.slice(0, 8)) {
      lines.push(`- ${a.leagueName}: ${a.message}`);
    }
  }

  if (uncertainty.length) {
    lines.push('');
    lines.push(`Coverage gaps / uncertainty (${uncertainty.length} league(s)):`);
    for (const u of uncertainty.slice(0, 6)) {
      lines.push(`- ${u.leagueName} [${u.status}]: ${u.reasons[0] || 'Check coverage details.'}`);
    }
  }

  return {
    generatedAt: now,
    coverage: {
      total: leagues.length,
      counts,
    },
    waiverOutcomes: waiverOutcomes.slice(0, 30),
    newlyDropped: newlyDropped.slice(0, 30),
    actionItems,
    advisories,
    uncertainty,
    textSummary: lines.join('\n'),
  };
}
