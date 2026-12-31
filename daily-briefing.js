// Five-minute consolidated in-season briefing (P2 foundation).
// Pure module (zero I/O): turns coverage ledger entries and transaction scans
// into the structured 5-minute briefing defined in
// docs/IN_SEASON_OPERATIONS_ROADMAP.md, plus a short voice-ready text summary.
// Never sends notifications by itself and never hides stale/unknown reads.

import { sha256Hex } from './coverage-ledger.js';
import { detectOpinionTriggers, normPlayerKey } from './player-opinions.js';
import { computeWaiverClearInfo } from './waiver-opportunities.js';

export const BRIEF_INDEX_KEY = 'briefIndex';
export const BRIEF_EMAIL_CONFIG_KEY = 'briefingEmailConfig';
export const briefKey = (date) => `brief:${date}`;
export const briefSlotKey = (date, slot = 'morning') => (slot === 'night' ? `brief:${date}:night` : `brief:${date}`);
export const MAX_SAVED_BRIEFINGS = 30;

function localHourPt(ms) {
  return Number(new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Los_Angeles',
    hour: 'numeric',
    hourCycle: 'h23',
  }).format(new Date(ms)));
}

// Pure scheduler decision for Story 5 morning + optional nightly consolidated
// email reports. Deduplicates per (Pacific date, slot) and remains backward-
// compatible with legacy `lastSentDate` configs.
export function shouldSendBriefingEmail(emailCfg, now = Date.now()) {
  if (!emailCfg || !emailCfg.enabled || !String(emailCfg.to || '').trim()) {
    return { send: false, slot: null, date: localDatePt(now), reason: 'disabled' };
  }
  const todayPt = localDatePt(now);
  const hourPt = localHourPt(now);
  const morningHour = Number.isFinite(Number(emailCfg.hourPt)) ? Math.max(0, Math.min(23, Math.floor(Number(emailCfg.hourPt)))) : 8;
  const nightHour = Number.isFinite(Number(emailCfg.nightHourPt)) ? Math.max(0, Math.min(23, Math.floor(Number(emailCfg.nightHourPt)))) : 19;
  const cadence = emailCfg.cadence === 'morning_and_night' ? 'morning_and_night' : 'morning';
  const lastMorning = emailCfg.lastSentMorningDate || emailCfg.lastSentDate || null;
  const lastNight = emailCfg.lastSentNightDate || null;

  if (cadence === 'morning_and_night' && hourPt >= nightHour) {
    if (lastNight !== todayPt) {
      return { send: true, slot: 'night', date: todayPt, reason: 'night_window_due' };
    }
    return { send: false, slot: null, date: todayPt, reason: 'night_already_sent' };
  }
  if (hourPt >= morningHour && lastMorning !== todayPt) {
    return { send: true, slot: 'morning', date: todayPt, reason: 'morning_window_due' };
  }
  return { send: false, slot: null, date: todayPt, reason: hourPt < morningHour ? 'before_morning_hour' : 'morning_already_sent' };
}

function localDatePt(ms) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Los_Angeles',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(ms));
  const get = (k) => parts.find((p) => p.type === k)?.value || '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

function shiftIsoDate(iso, days) {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function actionUrgency(item, now = Date.now()) {
  const today = localDatePt(now);
  const tomorrow = shiftIsoDate(today, 1);
  const dateMatch = item?.detail?.date || (/^(\d{4}-\d{2}-\d{2}):/.exec(String(item?.message || ''))?.[1] || '');
  if (!dateMatch) return { tier: 0, label: 'NOW', date: null };
  if (dateMatch <= today) return { tier: 0, label: 'TODAY', date: dateMatch };
  if (dateMatch === tomorrow) return { tier: 1, label: 'TOMORROW', date: dateMatch };
  return { tier: 2, label: dateMatch, date: dateMatch };
}

export function briefingEmailHtml(briefing, dashboardUrl = 'https://aeo-draft-lab.hkeseyan.workers.dev/?league=yahoo-exhibit-10#inseason/coverage') {
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const c = briefing?.coverage?.counts || {};
  const listSection = (title, items) => {
    if (!items.length) return '';
    return `<h3 style="margin:14px 0 6px;font-size:14px">${esc(title)} (${items.length})</h3><ul style="margin:0;padding-left:18px;font-size:13px">${items.map((x) => `<li style="margin-bottom:4px">${esc(x)}</li>`).join('')}</ul>`;
  };
  const badgeFor = (tier, label) => {
    const bg = tier === 0 ? '#991b1b' : (tier === 1 ? '#9a3412' : '#374151');
    const fg = tier === 0 ? '#fee2e2' : (tier === 1 ? '#ffedd5' : '#f3f4f6');
    return `<span style="display:inline-block;padding:1px 6px;border-radius:4px;font-size:11px;font-weight:700;background:${bg};color:${fg};margin-right:6px">${esc(label)}</span>`;
  };
  const actionItems = Array.isArray(briefing?.actionItems) ? briefing.actionItems : [];
  const actionsHtml = actionItems.length
    ? `<h3 style="margin:14px 0 6px;font-size:14px">Action required (${actionItems.length})</h3><ul style="margin:0;padding-left:18px;font-size:13px">${actionItems.map((a) => {
        const u = a.urgency?.label
          ? a.urgency
          : (a.urgencyLabel ? { tier: a.urgencyTier ?? 2, label: a.urgencyLabel } : actionUrgency(a, briefing?.generatedAt || Date.now()));
        return `<li style="margin-bottom:6px">${badgeFor(u.tier, u.label)}<b>${esc(a.leagueName)}:</b> ${esc(a.message)}</li>`;
      }).join('')}</ul>`
    : '<p style="font-size:13px;color:#166534"><b>Action required:</b> none flagged across verified leagues.</p>';
  const waivers = (briefing?.waiverOutcomes || []).slice(0, 12).map((w) => {
    const adds = (w.added || []).map((p) => p.name).join(', ') || 'none';
    const drops = (w.dropped || []).map((p) => p.name).join(', ');
    const bid = w.faab_bid != null ? ` ($${w.faab_bid})` : '';
    return `${w.leagueName}${w.mine ? ' [YOU]' : ''}: +${adds}${bid}${drops ? ` / -${drops}` : ''}`;
  });
  const drops = (briefing?.newlyDropped || []).slice(0, 12).map((d) => `${d.leagueName}: ${d.name}${d.pos ? ` (${d.pos})` : ''}${d.team ? ` ${d.team}` : ''}${d.clearLabel ? ` — ${d.clearLabel}` : ''}`);
  const catalysts = (briefing?.opinionCatalysts || []).slice(0, 15).map((item) => {
    const tag = item.excluded ? ' [EXCLUDED — review]' : (item.stance ? ` [${item.stance}]` : '');
    return `${item.player}${tag}: ${item.summary}`;
  });
  const advs = (briefing?.advisories || []).slice(0, 10).map((a) => `${a.leagueName}: ${a.message}`);
  const gaps = (briefing?.uncertainty || []).slice(0, 8).map((u) => `${u.leagueName} [${u.status}]: ${(u.reasons || [])[0] || 'Check coverage details.'}`);
  return `<div style="font-family:-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif;max-width:680px;color:#111;line-height:1.45">
    <h2 style="margin:0 0 8px">AEO Draft Lab — Daily Fantasy Briefing</h2>
    <p style="margin:0 0 10px;font-size:13px;color:#444">Coverage (${briefing?.coverage?.total || 0} leagues): <b>${c.VERIFIED_SAFE || 0}</b> verified safe · <b>${c.ACTION_REQUIRED || 0}</b> action required · <b>${c.PARTIAL || 0}</b> partial · <b>${c.UNVERIFIED || 0}</b> unverified · <b>${c.ERROR || 0}</b> error.</p>
    ${actionsHtml}
    ${listSection('Recent waiver outcomes', waivers)}
    ${listSection('Newly dropped watchlist', drops)}
    ${listSection('Opinion catalysts / review queue', catalysts)}
    ${listSection('Advisories', advs)}
    ${listSection('Coverage gaps / uncertainty', gaps)}
    <p style="margin-top:16px;font-size:12px"><a href="${esc(dashboardUrl)}">Open Safety &amp; Coverage in AEO Draft Lab</a></p>
  </div>`;
}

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

function isArchiveOnlyEntry(entry) {
  return Boolean(entry && (entry.archiveOnly === true || entry.monitoringMode === 'archive_only'));
}

const INJURY_STATUS_CODE_RE = /^(O|OUT|INJ|IR|IL|IL\+|IR\+|IR-LT|LTIR|OFS|NA)$/;
const INJURY_ISSUE_TEXT_RE = /\((?:O|OUT|INJ|IR|IR\+|IL|IL\+|IR-LT|LTIR|OFS)\)|\b(?:INJ|IR|IR\+|IL\+|IR-LT|LTIR|OFS|injured)\b/i;

function detectRosterStatCatalyst(seasonRow, recentRow, leagueName) {
  if (!seasonRow || !recentRow) return null;
  const sGp = Number(seasonRow.gp) || 0;
  const rGp = Number(recentRow.gp) || 0;
  if (sGp < 5 || rGp < 3) return null;

  const sMpg = Number(seasonRow.mpg);
  const rMpg = Number(recentRow.mpg);
  if (Number.isFinite(sMpg) && sMpg >= 10 && Number.isFinite(rMpg) && rMpg > 0) {
    const ratio = rMpg / sMpg;
    if (ratio >= 1.25) {
      return {
        type: 'usage_trend',
        summary: `Usage/minutes breakout in ${leagueName} (${rMpg.toFixed(1)} vs ${sMpg.toFixed(1)} mpg)`,
      };
    }
    if (ratio <= 0.75) {
      return {
        type: 'usage_trend',
        summary: `Usage/minutes slump in ${leagueName} (${rMpg.toFixed(1)} vs ${sMpg.toFixed(1)} mpg)`,
      };
    }
  }

  const sPts = Number(seasonRow.perGameStats?.pts);
  const rPts = Number(recentRow.perGameStats?.pts);
  if (Number.isFinite(sPts) && sPts >= 8 && Number.isFinite(rPts)) {
    const ratio = rPts / sPts;
    if (ratio >= 1.3) {
      return {
        type: 'usage_trend',
        summary: `Scoring breakout in ${leagueName} (${rPts.toFixed(1)} vs ${sPts.toFixed(1)} pts/g)`,
      };
    }
    if (ratio <= 0.7) {
      return {
        type: 'usage_trend',
        summary: `Scoring slump in ${leagueName} (${rPts.toFixed(1)} vs ${sPts.toFixed(1)} pts/g)`,
      };
    }
  }

  // NHL skater output (G + A per game) & SOG swings.
  const hasNhlSkater =
    Number.isFinite(Number(seasonRow.perGameStats?.g)) ||
    Number.isFinite(Number(seasonRow.perGameStats?.a)) ||
    Number.isFinite(Number(seasonRow.perGameStats?.sog));
  if (hasNhlSkater) {
    const sNhlPts = (Number(seasonRow.perGameStats?.g) || 0) + (Number(seasonRow.perGameStats?.a) || 0);
    const rNhlPts = (Number(recentRow.perGameStats?.g) || 0) + (Number(recentRow.perGameStats?.a) || 0);
    if (sNhlPts >= 0.45 && rNhlPts / sNhlPts >= 1.4) {
      return {
        type: 'usage_trend',
        summary: `NHL scoring surge in ${leagueName} (${rNhlPts.toFixed(2)} vs ${sNhlPts.toFixed(2)} pts/g)`,
      };
    }
    if (sNhlPts >= 0.5 && rNhlPts / sNhlPts <= 0.55) {
      return {
        type: 'usage_trend',
        summary: `NHL scoring slump in ${leagueName} (${rNhlPts.toFixed(2)} vs ${sNhlPts.toFixed(2)} pts/g)`,
      };
    }
  }

  // NHL goalie SV% swings (reads Yahoo totals.svPct or derived sv / _shotsAgainst).
  const readSvPct = (row) => {
    if (Number.isFinite(Number(row?.totals?.svPct))) return Number(row.totals.svPct);
    const sv = Number(row?.perGameStats?.sv);
    const sa = Number(row?.perGameStats?._shotsAgainst ?? row?.perGameStats?.sa);
    return Number.isFinite(sv) && Number.isFinite(sa) && sa > 0 ? sv / sa : NaN;
  };
  const sSv = readSvPct(seasonRow);
  const rSv = readSvPct(recentRow);
  if (Number.isFinite(sSv) && Number.isFinite(rSv) && sSv > 0.7 && rSv > 0.7) {
    if (rSv - sSv >= 0.025) {
      return {
        type: 'usage_trend',
        summary: `NHL goalie surge in ${leagueName} (${rSv.toFixed(3)} vs ${sSv.toFixed(3)} SV%)`,
      };
    }
    if (sSv - rSv >= 0.03) {
      return {
        type: 'usage_trend',
        summary: `NHL goalie slump in ${leagueName} (${rSv.toFixed(3)} vs ${sSv.toFixed(3)} SV%)`,
      };
    }
  }

  return null;
}

// Scan saved playerOpinions:<sport> against live transaction scans (drops,
// waiver/FAAB claims), active coverage injury flags, and optional live Yahoo
// roster stats (slumps/breakouts) so material catalysts surface automatically
// in the 5-minute daily briefing — even for excluded players, as reviewable
// hypotheses. Never mutates stored opinions.
export function collectOpinionCatalysts({
  opinionsBySport = {},
  activeLeagues = [],
  txnScansByLeague = {},
  rosterStatsByLeague = {},
  now = Date.now(),
} = {}) {
  const sportIndex = new Map();
  for (const [sportKey, doc] of Object.entries(opinionsBySport || {})) {
    if (!doc || !doc.records) continue;
    const records = Object.values(doc.records).filter((r) => r && r.player);
    if (!records.length) continue;
    const sport = String(sportKey || doc.sport || '').trim().toLowerCase();
    if (!sport) continue;
    const playerNamesByKey = new Map();
    for (const r of records) {
      const pk = normPlayerKey(r.player);
      if (pk && !playerNamesByKey.has(pk)) playerNamesByKey.set(pk, r.player);
    }
    sportIndex.set(sport, { doc, playerNamesByKey, catalysts: [] });
  }
  if (!sportIndex.size) return [];

  for (const entry of activeLeagues || []) {
    if (!entry || isArchiveOnlyEntry(entry)) continue;
    const sport = String(entry.sport || 'nfl').trim().toLowerCase();
    const bucket = sportIndex.get(sport);
    if (!bucket) continue;

    const leagueId = entry.leagueId;
    const leagueName = entry.leagueName || leagueId || 'Unknown league';
    const { playerNamesByKey, catalysts } = bucket;

    const scan = leagueId ? txnScansByLeague?.[leagueId] : null;
    if (scan) {
      for (const d of scan.recentDrops || []) {
        const name = String(d?.name || '').trim();
        const pk = normPlayerKey(name);
        if (!pk || !playerNamesByKey.has(pk)) continue;
        catalysts.push({
          player: name,
          type: 'market_move',
          summary: `Dropped in ${leagueName}`,
          source: leagueName,
          observedAt: d?.timestamp ? Number(d.timestamp) * 1000 : (scan.scannedAt || now),
        });
      }

      for (const w of scan.recentWaiverOutcomes || []) {
        const hasBid = w?.faab_bid != null && w.faab_bid !== '' && Number.isFinite(Number(w.faab_bid));
        const bidNum = hasBid ? Number(w.faab_bid) : null;
        const addedList = Array.isArray(w?.added) ? w.added : [];
        if (!addedList.length) continue;
        if (bidNum != null && bidNum < 5) continue;
        const summary = bidNum != null
          ? `Claimed on waivers in ${leagueName} ($${bidNum})`
          : `Claimed on waivers in ${leagueName}`;
        for (const p of addedList) {
          const name = String(p?.name || '').trim();
          const pk = normPlayerKey(name);
          if (!pk || !playerNamesByKey.has(pk)) continue;
          catalysts.push({
            player: name,
            type: 'market_move',
            summary,
            source: leagueName,
            observedAt: w?.timestamp ? Number(w.timestamp) * 1000 : (scan.scannedAt || now),
          });
        }
      }
    }

    for (const issue of entry.issues || []) {
      if (!issue) continue;
      const matchedInIssue = new Set();
      const starter = issue?.detail?.starter || issue?.starter || null;
      if (starter?.name) {
        const status = String(starter.status || '').trim().toUpperCase();
        const isInj = INJURY_STATUS_CODE_RE.test(status) || /injur/i.test(String(issue.code || ''));
        const pk = normPlayerKey(starter.name);
        if (isInj && pk && playerNamesByKey.has(pk)) {
          matchedInIssue.add(pk);
          catalysts.push({
            player: starter.name,
            type: 'injury',
            summary: `Flagged injured in ${leagueName}`,
            source: leagueName,
            observedAt: entry.checkedAt || now,
          });
        }
      }

      const msg = String(issue.message || '');
      const isInjuryIssue = /injur/i.test(String(issue.code || '')) || INJURY_ISSUE_TEXT_RE.test(msg);
      if (isInjuryIssue && msg) {
        const paddedMsg = ` ${normPlayerKey(msg)} `;
        for (const [pk, opPlayerName] of playerNamesByKey.entries()) {
          if (matchedInIssue.has(pk)) continue;
          if (paddedMsg.includes(` ${pk} `)) {
            matchedInIssue.add(pk);
            catalysts.push({
              player: opPlayerName,
              type: 'injury',
              summary: `Flagged injured in ${leagueName}`,
              source: leagueName,
              observedAt: entry.checkedAt || now,
            });
          }
        }
      }
    }

    const rosterStats = leagueId ? rosterStatsByLeague?.[leagueId] : null;
    if (rosterStats?.season?.byKey && rosterStats?.recent?.byKey) {
      const seasonByKey = rosterStats.season.byKey;
      const recentByKey = rosterStats.recent.byKey;
      for (const [playerKey, recentRow] of Object.entries(recentByKey)) {
        const seasonRow = seasonByKey[playerKey];
        const name = String(recentRow?.name || seasonRow?.name || '').trim();
        const pk = normPlayerKey(name);
        if (!pk || !playerNamesByKey.has(pk)) continue;
        const shift = detectRosterStatCatalyst(seasonRow, recentRow, leagueName);
        if (!shift) continue;
        catalysts.push({
          player: name,
          type: shift.type,
          summary: shift.summary,
          source: leagueName,
          observedAt: rosterStats.fetchedAt || now,
        });
      }
    }
  }

  const deduped = new Map();
  for (const [sport, { doc, catalysts }] of sportIndex.entries()) {
    if (!catalysts.length) continue;
    const detected = detectOpinionTriggers(doc, catalysts, { now });
    for (const t of detected.triggers || []) {
      const leagueName = t.source || '';
      const dedupeKey = `${sport}::${normPlayerKey(t.player)}::${t.catalystType}::${t.whatChanged}::${leagueName}`;
      const existing = deduped.get(dedupeKey);
      const item = {
        sport,
        player: t.player,
        stance: t.currentStance,
        excluded: Boolean(t.wasExcluded),
        catalystType: t.catalystType,
        summary: t.whatChanged,
        proposedAction: t.proposedAction,
        leagueName,
      };
      if (!existing || (item.excluded && !existing.excluded)) {
        deduped.set(dedupeKey, item);
      }
    }
  }

  const typeOrder = { injury: 0, market_move: 1, usage_trend: 2 };
  return [...deduped.values()].sort(
    (a, b) =>
      Number(b.excluded) - Number(a.excluded) ||
      (typeOrder[a.catalystType] ?? 9) - (typeOrder[b.catalystType] ?? 9) ||
      String(a.player).localeCompare(String(b.player)) ||
      String(a.leagueName).localeCompare(String(b.leagueName))
  );
}

export function buildDailyBriefing({
  coverageSummary,
  coverageEntries,
  txnScansByLeague = {},
  opinionsBySport = {},
  rosterStatsByLeague = {},
  now = Date.now(),
}) {
  const rawLeagues = Array.isArray(coverageEntries)
    ? coverageEntries
    : (Array.isArray(coverageSummary?.leagues) ? coverageSummary.leagues : []);
  const activeLeagues = [];
  const archivedLeagues = [];
  for (const entry of rawLeagues) {
    if (!entry) continue;
    if (isArchiveOnlyEntry(entry)) {
      archivedLeagues.push({
        leagueId: entry.leagueId,
        leagueName: entry.leagueName || entry.leagueId,
      });
    } else {
      activeLeagues.push(entry);
    }
  }

  const counts = {
    VERIFIED_SAFE: 0,
    ACTION_REQUIRED: 0,
    PARTIAL: 0,
    UNVERIFIED: 0,
    ERROR: 0,
  };
  if (rawLeagues.length > 0) {
    for (const entry of activeLeagues) {
      if (Object.hasOwn(counts, entry.status)) counts[entry.status] += 1;
    }
  } else if (coverageSummary?.counts) {
    for (const k of Object.keys(counts)) {
      counts[k] = Number(coverageSummary.counts[k]) || 0;
    }
  }

  const actionItems = [];
  const advisories = [];
  const uncertainty = [];
  const waiverOutcomes = [];
  const newlyDropped = [];

  for (const entry of activeLeagues) {
    const label = entry.leagueName || entry.leagueId;
    for (const issue of entry.issues || []) {
      const urg = actionUrgency(issue, now);
      actionItems.push({
        leagueId: entry.leagueId,
        leagueName: label,
        sport: entry.sport,
        status: entry.status,
        code: issue.code || 'issue',
        date: urg.date,
        urgencyTier: urg.tier,
        urgencyLabel: urg.label,
        urgency: { tier: urg.tier, label: urg.label, date: urg.date },
        lockLabel: entry.locks?.nextLockLabel || null,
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
      const waiverDays = entry.settings?.rules?.waiver_time;
      for (const d of scan.recentDrops || []) {
        const clearInfo = computeWaiverClearInfo(d.timestamp, waiverDays, now, d.destination_type);
        newlyDropped.push({
          leagueId: entry.leagueId,
          leagueName: label,
          sport: entry.sport,
          scannedAt: scan.scannedAt || null,
          clearDate: clearInfo.clearDate,
          waiverLocked: clearInfo.isLocked,
          clearLabel: clearInfo.label,
          ...d,
        });
      }
    }
  }

  actionItems.sort((a, b) =>
    (a.urgency?.tier ?? a.urgencyTier ?? 2) - (b.urgency?.tier ?? b.urgencyTier ?? 2) ||
    String(a.urgency?.date || a.date || '').localeCompare(String(b.urgency?.date || b.date || '')) ||
    String(a.leagueName || '').localeCompare(String(b.leagueName || ''))
  );
  waiverOutcomes.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
  newlyDropped.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));

  const opinionCatalysts = collectOpinionCatalysts({
    opinionsBySport,
    activeLeagues,
    txnScansByLeague,
    rosterStatsByLeague,
    now,
  }).slice(0, 15);

  const lines = [];
  lines.push(`Fantasy briefing — ${fmtPt(now)}`);
  const archivedNote = archivedLeagues.length ? `, ${archivedLeagues.length} archive-only` : '';
  lines.push(
    `Coverage (${activeLeagues.length} leagues${archivedNote}): ${counts.VERIFIED_SAFE || 0} verified safe, ${counts.ACTION_REQUIRED || 0} action required, ${counts.PARTIAL || 0} partial, ${counts.UNVERIFIED || 0} unverified, ${counts.ERROR || 0} error.`
  );

  if (actionItems.length) {
    lines.push('');
    lines.push(`Action required (${actionItems.length}):`);
    for (const item of actionItems.slice(0, 12)) {
      lines.push(`- [${item.urgencyLabel}] ${item.leagueName}: ${item.message}`);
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
      lines.push(`- ${d.leagueName}: ${d.name}${d.pos ? ` (${d.pos})` : ''}${d.team ? ` ${d.team}` : ''}${d.clearLabel ? ` — ${d.clearLabel}` : ''}`);
    }
  }

  if (opinionCatalysts.length) {
    lines.push('');
    lines.push(`Opinion catalysts / review queue (${opinionCatalysts.length}):`);
    for (const c of opinionCatalysts) {
      const tag = c.excluded ? ' [EXCLUDED — review]' : (c.stance ? ` [${c.stance}]` : '');
      lines.push(`- ${c.player}${tag}: ${c.summary}`);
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
      total: activeLeagues.length,
      counts,
      archivedCount: archivedLeagues.length,
      archivedLeagues,
    },
    waiverOutcomes: waiverOutcomes.slice(0, 30),
    newlyDropped: newlyDropped.slice(0, 30),
    actionItems,
    advisories,
    opinionCatalysts,
    uncertainty,
    textSummary: lines.join('\n'),
  };
}
