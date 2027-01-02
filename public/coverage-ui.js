// Readable admin panel for In-season -> Safety & Coverage.
// Displays the 5-state coverage summary across pilot leagues (and any other
// tracked leagues), grouped lineup swaps, advisories, uncertainty notes,
// commissioner settings changes with one-click Acknowledge, and inline manual
// IL-eligibility confirmation for leagues where Yahoo omits flexible-IL rules.
(function (root) {
  'use strict';

  const esc = (s) =>
    String(s ?? '').replace(/[&<>"']/g, (c) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])
    );

  const STATUS_META = {
    VERIFIED_SAFE: { label: 'Verified safe', bg: '#166534', fg: '#dcfce7' },
    ACTION_REQUIRED: { label: 'Action required', bg: '#9a3412', fg: '#ffedd5' },
    PARTIAL: { label: 'Partial', bg: '#854d0e', fg: '#fef9c3' },
    UNVERIFIED: { label: 'Unverified', bg: '#374151', fg: '#f3f4f6' },
    ERROR: { label: 'Error', bg: '#991b1b', fg: '#fee2e2' },
  };

  function localDatePt(now = new Date()) {
    try {
      const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: 'America/Los_Angeles',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).formatToParts(now);
      const get = (k) => parts.find((p) => p.type === k)?.value || '';
      return `${get('year')}-${get('month')}-${get('day')}`;
    } catch {
      return now.toISOString().slice(0, 10);
    }
  }

  function shiftDate(iso, days) {
    const d = new Date(`${iso}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
  }

  function issueUrgency(issue) {
    const today = localDatePt();
    const tomorrow = shiftDate(today, 1);
    const date = issue?.detail?.date || (/^(\d{4}-\d{2}-\d{2}):/.exec(String(issue?.message || ''))?.[1] || '');
    if (!date) return { tier: 0, label: 'NOW', bg: '#991b1b', fg: '#fee2e2', date: '' };
    if (date <= today) return { tier: 0, label: 'TODAY', bg: '#991b1b', fg: '#fee2e2', date };
    if (date === tomorrow) return { tier: 1, label: 'TOMORROW', bg: '#9a3412', fg: '#ffedd5', date };
    return { tier: 2, label: date, bg: '#374151', fg: '#f3f4f6', date };
  }

  function urgencyPill(u) {
    return `<span style="display:inline-block;padding:1px 6px;border-radius:4px;font-size:10px;font-weight:700;letter-spacing:.3px;background:${u.bg};color:${u.fg};margin-right:6px">${esc(u.label)}</span>`;
  }

  function statusBadge(status) {
    const m = STATUS_META[status] || { label: status || 'Unknown', bg: '#374151', fg: '#f3f4f6' };
    return `<span style="display:inline-block;padding:2px 8px;border-radius:999px;font-size:11px;font-weight:600;background:${m.bg};color:${m.fg}">${esc(m.label)}</span>`;
  }

  function fmtTime(ms) {
    if (!ms) return 'never';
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

  function hdrs(json = false) {
    const base = typeof tokenHdr === 'function' ? tokenHdr() : {};
    return json ? { ...base, 'Content-Type': 'application/json' } : base;
  }

  function renderLeagueCard(entry) {
    const horizon = entry.lineupHorizonChecked;
    const horizonText = horizon?.days
      ? `${horizon.days}d (${horizon.dates[0]}–${horizon.dates[horizon.dates.length - 1]})${horizon.complete ? '' : ' · incomplete'}`
      : 'not run';
    const tx = entry.transactions;
    const myWaiverNote = tx && tx.recentMyWaiverOutcomesCount > 0 ? ` (${tx.recentMyWaiverOutcomesCount} yours in 7d)` : '';
    const txText = tx
      ? `last key ${esc(tx.lastTransactionKey || '—')} · ${tx.recentMyMovesCount} new my move(s), ${tx.recentDropsCount} drop(s), ${tx.recentWaiverOutcomesCount} waiver(s)${myWaiverNote}`
      : 'not scanned';
    const irText = entry.irStatus
      ? `${entry.irStatus.result}${entry.irStatus.openCount ? ` (${entry.irStatus.openCount} open)` : ''}`
      : 'not checked';

    const ilSlots = (entry.settings?.ilSlots || []).map((s) => `${s.count}× ${s.position}`).join(', ') || 'none reported';
    const yahooIlKeys = Object.keys(entry.settings?.ilEligibility || {});
    const manualIl = entry.settings?.manualIlEligibleStatuses || '';
    const manualNote = entry.settings?.manualIlNote || '';
    const ilDisplay = yahooIlKeys.length
      ? yahooIlKeys.map((k) => `${k}: ${JSON.stringify(entry.settings.ilEligibility[k])}`).join('; ')
      : manualIl
        ? `${manualIl} (manual${manualNote ? ` — ${manualNote}` : ''})`
        : 'not exposed by Yahoo API';

    const sortedIssues = (entry.issues || [])
      .map((i) => ({ issue: i, urg: issueUrgency(i) }))
      .sort((a, b) => a.urg.tier - b.urg.tier || a.urg.date.localeCompare(b.urg.date));
    const issuesHtml = sortedIssues.length
      ? `<div style="margin-top:8px"><b class="small">Action items (${sortedIssues.length})</b><ul class="small" style="margin:4px 0 0 18px;padding:0">${sortedIssues
          .map(({ issue, urg }) => `<li style="margin-bottom:5px">${urgencyPill(urg)}${esc(issue.message)}</li>`)
          .join('')}</ul></div>`
      : '';

    const advHtml = (entry.advisories || []).length
      ? `<div style="margin-top:8px"><b class="small muted">Advisories</b><ul class="small muted" style="margin:4px 0 0 18px;padding:0">${entry.advisories
          .map((a) => `<li>${esc(a.message)}</li>`)
          .join('')}</ul></div>`
      : '';

    const uncHtml = (entry.uncertainty || []).length
      ? `<div style="margin-top:8px"><b class="small muted">Gaps / uncertainty</b><ul class="small muted" style="margin:4px 0 0 18px;padding:0">${entry.uncertainty
          .map((u) => `<li>${esc(u)}</li>`)
          .join('')}</ul></div>`
      : '';

    const weeklySched = entry.weeklySchedule;
    const weeklyPlayers = Array.isArray(weeklySched?.players) && weeklySched.players.length
      ? weeklySched.players
      : (Array.isArray(entry.weeklyGames) ? entry.weeklyGames.map((g) => ({ ...g, isStarter: true, posGroup: g.posGroup || g.slot })) : []);
    let weeklyGamesHtml = '';
    if (weeklyPlayers.length) {
      const starterCount = weeklyPlayers.filter((p) => p.isStarter).length;
      const benchCount = weeklyPlayers.length - starterCount;
      const posOrder = String(entry.sport || '').toLowerCase() === 'nhl'
        ? ['F', 'D', 'G']
        : ['G', 'F', 'C', 'UTIL'];
      const groups = new Map();
      for (const p of weeklyPlayers) {
        const key = p.posGroup || p.slot || 'OTHER';
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(p);
      }
      const orderedKeys = [...groups.keys()].sort((a, b) => {
        const ia = posOrder.indexOf(a);
        const ib = posOrder.indexOf(b);
        return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.localeCompare(b);
      });
      const groupHtml = orderedKeys.map((posKey) => {
        const rows = groups.get(posKey)
          .slice()
          .sort((a, b) => (b.gamesInWindow ?? -1) - (a.gamesInWindow ?? -1) || Number(b.isStarter) - Number(a.isStarter) || String(a.name).localeCompare(String(b.name)));
        return `<div style="margin-top:6px"><b class="small">${esc(posKey)}</b><ul class="small muted" style="margin:2px 0 0 18px;padding:0">${rows
          .map((g) => {
            const roleTag = g.isStarter
              ? '<span class="tag" style="margin-right:4px">Start</span>'
              : `<span class="tag" style="margin-right:4px;opacity:.75">${esc(g.slot || 'BN')}</span>`;
            return `<li>${roleTag}${esc(g.name)}${g.team ? ` (${esc(g.team)})` : ''}: <b>${g.gamesInWindow != null ? `${esc(g.gamesInWindow)}g` : '?'}</b>${g.status ? ` [${esc(g.status)}]` : ''}</li>`;
          })
          .join('')}</ul></div>`;
      }).join('');
      const weekTitle = weeklySched?.label || 'Weekly roster games';
      const countNote = benchCount > 0 ? `${starterCount} starters, ${benchCount} bench` : `${starterCount} starters`;
      weeklyGamesHtml = `<details class="small" style="margin-top:8px"><summary class="muted"><b>Weekly games — ${esc(weekTitle)}</b> (${esc(countNote)})</summary>${groupHtml}</details>`;
    }

    const taxiList = Array.isArray(entry.taxiSquad) ? entry.taxiSquad : [];
    const taxiSlots = Number(entry.taxiSlots || entry.settings?.taxiRules?.taxi_slots || entry.settings?.rules?.taxi_slots || 0) || 0;
    const taxiRulesObj = entry.settings?.taxiRules || {};
    const taxiRuleMeta = [
      taxiRulesObj.taxi_years ? `up to ${taxiRulesObj.taxi_years} yr${taxiRulesObj.taxi_years === '1' ? '' : 's'}` : '',
      taxiRulesObj.taxi_deadline ? `locks Wk ${taxiRulesObj.taxi_deadline}` : '',
      taxiRulesObj.taxi_allow_vets === '1' ? 'vets allowed' : '',
    ].filter(Boolean).join(' · ');
    const taxiHtml = taxiList.length || taxiSlots > 0
      ? `<details class="small" style="margin-top:8px"><summary class="muted"><b>Taxi Squad</b> (${taxiSlots > 0 ? `${taxiList.length}/${taxiSlots}` : taxiList.length}${taxiRuleMeta ? ` · ${esc(taxiRuleMeta)}` : ''})</summary>${
          taxiList.length
            ? `<ul class="small muted" style="margin:4px 0 0 18px;padding:0">${taxiList
                .map((t) => `<li><b>${esc(t.name)}</b> ${esc([t.pos, t.team].filter(Boolean).join(' · '))}${t.yearsExp != null ? ` · Yr ${esc(t.yearsExp)}` : ''}${t.status ? ` [${esc(t.status)}]` : ''}</li>`)
                .join('')}</ul>`
            : '<div class="small muted" style="margin-top:4px">No players currently on Taxi.</div>'
        }</details>`
      : '';

    const ackBtn =
      (entry.settings?.unacknowledgedChangeCount || 0) > 0
        ? `<button type="button" class="btn ghost small" data-cov-ack="${esc(entry.leagueId)}">Acknowledge setting change (${entry.settings.unacknowledgedChangeCount})</button>`
        : '';

    const rules = entry.settings?.rules || {};
    const ruleSummary = [
      rules.max_weekly_adds ? `Adds/wk: ${rules.max_weekly_adds}` : '',
      rules.waiver_type ? `Waivers: ${rules.waiver_type}${rules.waiver_time ? ` (${rules.waiver_time}d)` : ''}` : '',
      rules.uses_faab === '1' ? 'FAAB' : '',
      rules.trade_end_date ? `Trade deadline: ${rules.trade_end_date}` : '',
      rules.trade_ratify_type ? `Trade review: ${rules.trade_ratify_type}` : '',
    ].filter(Boolean).join(' · ');

    const lm = entry.lineupMode || {};
    const isArchiveOnly = Boolean(entry.archiveOnly || entry.monitoringMode === 'archive_only');
    const modeTags = [
      isArchiveOnly ? '<span class="tag" style="margin-left:6px">Archive-only</span>' : '',
      lm.efficiencyMode ? '<span class="tag" style="margin-left:6px">Efficiency mode</span>' : '',
      lm.ignoreIdleSwaps ? '<span class="tag" style="margin-left:6px">Games-cap guard</span>' : '',
    ].filter(Boolean).join('');
    const isGuillotine = /guillotine|off-with-their-heads/i.test(`${entry.leagueId || ''} ${entry.leagueName || ''} ${entry.format || ''}`);
    const isRoto = /roto/i.test(`${entry.format || ''} ${entry.leagueId || ''} ${entry.leagueName || ''}`) && ['nba', 'nhl'].includes(String(entry.sport || '').toLowerCase());

    return `<div class="card" style="margin:10px 0;padding:12px 14px" data-cov-card="${esc(entry.leagueId)}">
      <div class="row" style="justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
        <div>
          <b>${esc(entry.leagueName || entry.leagueId)}</b>
          ${entry.pilot ? '<span class="tag" style="margin-left:6px">Pilot</span>' : ''}
          ${modeTags}
          <span class="small muted" style="margin-left:6px">${esc(String(entry.sport || '').toUpperCase())} · ${esc(entry.format || '')} · ${esc(entry.platform || '')}</span>
        </div>
        <div class="row" style="gap:6px;align-items:center;flex-wrap:wrap">
          ${statusBadge(entry.status)}
          <button type="button" class="btn ghost small" data-cov-check="${esc(entry.leagueId)}">Run live check</button>
          ${entry.platform === 'yahoo' ? `<button type="button" class="btn ghost small" data-cov-archive="${esc(entry.leagueId)}">Archive waiver history</button>` : ''}
          ${entry.platform === 'yahoo' && isGuillotine ? `<button type="button" class="btn ghost small" data-cov-guillotine="${esc(entry.leagueId)}">FAAB market</button>` : ''}
          ${isRoto ? `<button type="button" class="btn ghost small" data-cov-worthiness="${esc(entry.leagueId)}">Start worthiness</button>` : ''}
          ${isRoto ? `<button type="button" class="btn ghost small" data-cov-progression="${esc(entry.leagueId)}">Roto progression</button>` : ''}
          <button type="button" class="btn ghost small" data-cov-waivers="${esc(entry.leagueId)}">Waiver targets</button>
          ${ackBtn}
        </div>
      </div>
      <div class="small muted" style="margin-top:6px;display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:4px 14px">
        <div><b>Roster sync:</b> ${esc(fmtTime(entry.lastSuccessfulReadAt))} (${esc(entry.evidence?.rosterSource || 'none')})</div>
        <div><b>Lineup horizon:</b> ${esc(horizonText)}</div>
        <div><b>Transactions:</b> ${txText}</div>
        <div><b>IR check:</b> ${esc(irText)}</div>
        ${entry.locks?.nextLockLabel ? `<div style="grid-column:1/-1"><b>Lock rule:</b> ${esc(entry.locks.nextLockLabel)}</div>` : ''}
      </div>
      ${issuesHtml}
      ${advHtml}
      ${uncHtml}
      ${weeklyGamesHtml}
      ${taxiHtml}
      <div data-cov-guillotine-panel="${esc(entry.leagueId)}" style="margin-top:8px"></div>
      <div data-cov-worthiness-panel="${esc(entry.leagueId)}" style="margin-top:8px"></div>
      <div data-cov-progression-panel="${esc(entry.leagueId)}" style="margin-top:8px"></div>
      <div data-cov-waivers-panel="${esc(entry.leagueId)}" style="margin-top:8px"></div>
      <details class="small" style="margin-top:8px">
        <summary class="muted">IL rules, lineup mode &amp; settings baseline${ruleSummary ? ` — ${esc(ruleSummary)}` : ''}</summary>
        <div style="margin-top:6px">
          <div><b>Yahoo IL/IR slots:</b> ${esc(ilSlots)}</div>
          <div><b>IL eligibility statuses:</b> ${esc(ilDisplay)}</div>
          <div class="row" style="margin-top:6px;gap:6px;flex-wrap:wrap;align-items:center">
            <input type="text" data-cov-il-statuses="${esc(entry.leagueId)}" value="${esc(manualIl)}" placeholder="e.g. INJ, OFS, O" style="width:160px">
            <input type="text" data-cov-il-note="${esc(entry.leagueId)}" value="${esc(manualNote)}" placeholder="Optional note (e.g. confirmed Dec 27)" style="min-width:200px;flex:1">
            <button type="button" class="btn ghost small" data-cov-il-save="${esc(entry.leagueId)}">Save IL rule</button>
          </div>
          <div style="margin-top:10px;padding-top:8px;border-top:1px solid var(--line,#263044)">
            <div><b>Lineup mode</b></div>
            <div class="row" style="margin-top:6px;gap:10px;flex-wrap:wrap;align-items:center">
              <label style="display:inline-flex;align-items:center;gap:4px"><input type="checkbox" data-cov-mode-eff="${esc(entry.leagueId)}"${lm.efficiencyMode ? ' checked' : ''}> Efficiency mode (suppress idle swaps)</label>
              <label style="display:inline-flex;align-items:center;gap:4px"><input type="checkbox" data-cov-mode-cap="${esc(entry.leagueId)}"${lm.ignoreIdleSwaps ? ' checked' : ''}> Games-cap / ignore idle swaps</label>
              <label style="display:inline-flex;align-items:center;gap:4px"><input type="checkbox" data-cov-mode-archive="${esc(entry.leagueId)}"${isArchiveOnly ? ' checked' : ''}> Archive-only (mute daily alerts)</label>
              <button type="button" class="btn ghost small" data-cov-mode-save="${esc(entry.leagueId)}">Save lineup mode</button>
            </div>
            <div class="small muted" style="margin-top:6px">Games-cap roto leagues automatically evaluate bench start-worthiness from cap pace, contested category gaps, and recent form.</div>
          </div>
          ${(entry.settings?.recentChanges || []).length
            ? `<div style="margin-top:8px"><b>Recent commissioner changes</b><ul style="margin:4px 0 0 18px">${entry.settings.recentChanges
                .slice(0, 5)
                .map((c) => `<li>${esc(fmtTime(c.detectedAt))}: <code>${esc(c.area)}.${esc(c.field)}</code> ${esc(JSON.stringify(c.before))} → ${esc(JSON.stringify(c.after))}</li>`)
                .join('')}</ul></div>`
            : ''}
        </div>
      </details>
    </div>`;
  }

  let lastCoverageData = null;

  function isArchivedEntry(entry) {
    return Boolean(entry && (entry.archiveOnly || entry.monitoringMode === 'archive_only'));
  }

  function applyFilters(leagues) {
    const sport = document.getElementById('coverageSportFilter')?.value || 'all';
    const status = document.getElementById('coverageStatusFilter')?.value || 'all';
    const hideArchived = Boolean(document.getElementById('coverageHideArchived')?.checked);
    return (Array.isArray(leagues) ? leagues : []).filter((entry) => {
      if (!entry) return false;
      if (hideArchived && isArchivedEntry(entry)) return false;
      if (sport !== 'all' && String(entry.sport || '').toLowerCase() !== sport) return false;
      if (status === 'flagged') {
        return ['ACTION_REQUIRED', 'ERROR', 'PARTIAL'].includes(entry.status);
      }
      if (status !== 'all' && entry.status !== status) return false;
      return true;
    });
  }

  function renderSummary(data) {
    lastCoverageData = data;
    const statusEl = document.getElementById('coverageStatus');
    const summaryEl = document.getElementById('coverageSummaryPills');
    const listEl = document.getElementById('coverageLeagueList');
    const recheckBtn = document.getElementById('coverageRecheckFlaggedBtn');
    if (!statusEl || !summaryEl || !listEl) return;

    const allLeagues = Array.isArray(data?.leagues) ? data.leagues : [];
    const flaggedLeagues = allLeagues.filter(
      (e) => !isArchivedEntry(e) && ['ACTION_REQUIRED', 'ERROR', 'PARTIAL'].includes(e.status)
    );
    if (recheckBtn) {
      if (flaggedLeagues.length > 0) {
        recheckBtn.style.display = '';
        recheckBtn.textContent = `Re-check flagged (${flaggedLeagues.length})`;
      } else {
        recheckBtn.style.display = 'none';
      }
    }

    const c = data?.counts || {};
    summaryEl.innerHTML = Object.keys(STATUS_META)
      .map((key) => `${statusBadge(key)} <span class="small" style="margin-right:10px"><b>${c[key] || 0}</b></span>`)
      .join('');
    const filtered = applyFilters(allLeagues);
    const filterNote = filtered.length !== allLeagues.length ? ` · showing ${filtered.length} of ${allLeagues.length}` : '';
    statusEl.textContent = `Updated ${fmtTime(data?.generatedAt)} · ${data?.pilotCount || 0} pilot league(s), ${data?.total || 0} total tracked${filterNote}.`;

    listEl.innerHTML = filtered.length
      ? filtered.map(renderLeagueCard).join('')
      : '<p class="small muted">No leagues match the current filters.</p>';

    listEl.querySelectorAll('[data-cov-check]').forEach((btn) => {
      btn.onclick = () => runLeagueCheck(btn.dataset.covCheck, btn);
    });
    listEl.querySelectorAll('[data-cov-archive]').forEach((btn) => {
      btn.onclick = () => archiveLeagueTransactions(btn.dataset.covArchive, btn);
    });
    listEl.querySelectorAll('[data-cov-ack]').forEach((btn) => {
      btn.onclick = () => acknowledgeSettings(btn.dataset.covAck, btn);
    });
    listEl.querySelectorAll('[data-cov-il-save]').forEach((btn) => {
      btn.onclick = () => saveManualIlRules(btn.dataset.covIlSave, btn);
    });
    listEl.querySelectorAll('[data-cov-mode-save]').forEach((btn) => {
      btn.onclick = () => saveLineupMode(btn.dataset.covModeSave, btn);
    });
    listEl.querySelectorAll('[data-cov-guillotine]').forEach((btn) => {
      btn.onclick = () => loadGuillotineMarket(btn.dataset.covGuillotine, '', btn);
    });
    listEl.querySelectorAll('[data-cov-worthiness]').forEach((btn) => {
      btn.onclick = () => loadRotoStartWorthiness(btn.dataset.covWorthiness, btn);
    });
    listEl.querySelectorAll('[data-cov-progression]').forEach((btn) => {
      btn.onclick = () => loadRotoProgression(btn.dataset.covProgression, btn);
    });
    listEl.querySelectorAll('[data-cov-waivers]').forEach((btn) => {
      btn.onclick = () => loadWaiverOpportunities(btn.dataset.covWaivers, btn);
    });
  }

  async function loadBriefingByDate(date) {
    const briefingEl = document.getElementById('coverageBriefingText');
    if (!briefingEl) return;
    try {
      const url = date && date !== 'live'
        ? `/api/inseason/briefings?date=${encodeURIComponent(date)}`
        : '/api/inseason/briefing';
      const r = await fetch(url, { headers: hdrs() });
      const data = await r.json();
      if (!r.ok) throw new Error(data?.error || `HTTP ${r.status}`);
      briefingEl.textContent = data?.textSummary || '';
    } catch (e) {
      briefingEl.textContent = `Could not load briefing: ${e.message}`;
    }
  }

  async function loadCoverage() {
    const statusEl = document.getElementById('coverageStatus');
    const briefingEl = document.getElementById('coverageBriefingText');
    const selectEl = document.getElementById('coverageBriefingSelect');
    if (statusEl) statusEl.textContent = 'Loading coverage ledger…';
    try {
      const [covRes, brRes, listRes, emailRes] = await Promise.all([
        fetch('/api/inseason/coverage', { headers: hdrs() }),
        fetch('/api/inseason/briefing', { headers: hdrs() }).catch(() => null),
        fetch('/api/inseason/briefings', { headers: hdrs() }).catch(() => null),
        fetch('/api/inseason/briefing/email-config', { headers: hdrs() }).catch(() => null),
      ]);
      const data = await covRes.json();
      if (!covRes.ok) throw new Error(data?.error || `HTTP ${covRes.status}`);
      renderSummary(data);
      if (briefingEl && brRes && brRes.ok) {
        const brief = await brRes.json();
        briefingEl.textContent = brief?.textSummary || '';
      }
      if (selectEl && listRes && listRes.ok) {
        const saved = await listRes.json();
        const opts = ['<option value="live">Live (current)</option>']
          .concat((saved?.entries || []).map((e) => `<option value="${esc(e.date)}">${esc(e.date)} (${e.actionCount || 0} action)</option>`));
        selectEl.innerHTML = opts.join('');
      }
      if (emailRes && emailRes.ok) {
        const cfg = await emailRes.json();
        const enEl = document.getElementById('coverageEmailEnabled');
        const cadEl = document.getElementById('coverageEmailCadence');
        const stEl = document.getElementById('coverageEmailStatus');
        if (enEl) enEl.checked = Boolean(cfg?.enabled);
        if (cadEl && cfg?.cadence) cadEl.value = cfg.cadence;
        if (stEl) stEl.textContent = cfg?.to ? `To ${cfg.to}` : (cfg?.emailConfigured ? 'No recipient set' : 'Email sender not configured');
      }
    } catch (e) {
      if (statusEl) statusEl.textContent = `Could not load coverage: ${e.message}`;
    }
  }

  async function recheckFlaggedLeagues(btn) {
    const statusEl = document.getElementById('coverageStatus');
    const flagged = (Array.isArray(lastCoverageData?.leagues) ? lastCoverageData.leagues : [])
      .filter((e) => !isArchivedEntry(e) && ['ACTION_REQUIRED', 'ERROR', 'PARTIAL'].includes(e.status));
    if (!flagged.length) return;
    if (btn) { btn.disabled = true; btn.textContent = `Checking 0/${flagged.length}…`; }
    try {
      for (let i = 0; i < flagged.length; i += 1) {
        const lg = flagged[i];
        if (btn) btn.textContent = `Checking ${i + 1}/${flagged.length}…`;
        if (statusEl) statusEl.textContent = `Re-checking flagged league ${i + 1}/${flagged.length}: ${lg.leagueName || lg.leagueId}…`;
        await fetch(`/api/inseason/coverage?league=${encodeURIComponent(lg.leagueId)}&runAudit=1`, { headers: hdrs() }).catch(() => null);
      }
      await loadCoverage();
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  async function saveEmailCadence(btn) {
    const enEl = document.getElementById('coverageEmailEnabled');
    const cadEl = document.getElementById('coverageEmailCadence');
    const stEl = document.getElementById('coverageEmailStatus');
    if (btn) { btn.disabled = true; btn.textContent = 'Saving…'; }
    try {
      const r = await fetch('/api/inseason/briefing/email-config', {
        method: 'POST',
        headers: hdrs(true),
        body: JSON.stringify({
          enabled: Boolean(enEl?.checked),
          cadence: cadEl?.value || 'morning',
        }),
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data?.error || `HTTP ${r.status}`);
      if (stEl) stEl.textContent = data?.config?.enabled ? `Saved (${data.config.cadence === 'morning_and_night' ? 'Morning + Nightly' : 'Morning only'})` : 'Saved (emails paused)';
    } catch (e) {
      if (stEl) stEl.textContent = `Save failed: ${e.message}`;
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = 'Save cadence'; }
    }
  }

  async function runLeagueCheck(leagueId, btn) {
    const statusEl = document.getElementById('coverageStatus');
    if (btn) { btn.disabled = true; btn.textContent = 'Checking…'; }
    if (statusEl) statusEl.textContent = `Running live check for ${leagueId}…`;
    try {
      const r = await fetch(
        `/api/inseason/coverage?league=${encodeURIComponent(leagueId)}&refreshSettings=1&runAudit=1`,
        { headers: hdrs() }
      );
      const data = await r.json();
      if (!r.ok) throw new Error(data?.error || `HTTP ${r.status}`);
      await loadCoverage();
    } catch (e) {
      if (statusEl) statusEl.textContent = `Live check failed for ${leagueId}: ${e.message}`;
      if (btn) { btn.disabled = false; btn.textContent = 'Run live check'; }
    }
  }

  async function archiveLeagueTransactions(leagueId, btn) {
    const statusEl = document.getElementById('coverageStatus');
    if (btn) { btn.disabled = true; btn.textContent = 'Archiving…'; }
    if (statusEl) statusEl.textContent = `Archiving Yahoo waiver/transaction history for ${leagueId}…`;
    try {
      const r = await fetch(
        `/api/inseason/archive-transactions?league=${encodeURIComponent(leagueId)}`,
        { method: 'POST', headers: hdrs(true) }
      );
      const data = await r.json();
      if (!r.ok) throw new Error(data?.error || `HTTP ${r.status}`);
      if (statusEl) {
        const priors = Array.isArray(data.previousSeasons) && data.previousSeasons.length
          ? ' · Prior seasons: ' + data.previousSeasons.map((p) => p.error ? `${p.leagueKey} (error: ${p.error})` : `${p.season || p.leagueKey}: ${p.count || 0} txns, ${p.faabBidsCount || 0} FAAB`).join('; ')
          : ' · No renewed prior season reported by Yahoo.';
        statusEl.textContent = `Archived ${data.leagueName || leagueId}: ${data.count || 0} transaction(s), ${data.faabBidsCount || 0} FAAB bid(s)${priors}`;
      }
      if (btn) { btn.disabled = false; btn.textContent = `Archived (${data.count || 0})`; }
    } catch (e) {
      if (statusEl) statusEl.textContent = `Archive failed for ${leagueId}: ${e.message}`;
      if (btn) { btn.disabled = false; btn.textContent = 'Archive waiver history'; }
    }
  }

  async function acknowledgeSettings(leagueId, btn) {
    const statusEl = document.getElementById('coverageStatus');
    if (btn) btn.disabled = true;
    try {
      const r = await fetch(
        `/api/inseason/coverage/ack-settings?league=${encodeURIComponent(leagueId)}`,
        { method: 'POST', headers: hdrs(true) }
      );
      const data = await r.json();
      if (!r.ok) throw new Error(data?.error || `HTTP ${r.status}`);
      await loadCoverage();
    } catch (e) {
      if (statusEl) statusEl.textContent = `Acknowledge failed: ${e.message}`;
      if (btn) btn.disabled = false;
    }
  }

  async function saveManualIlRules(leagueId, btn) {
    const statusEl = document.getElementById('coverageStatus');
    const stInput = document.querySelector(`[data-cov-il-statuses="${CSS.escape(leagueId)}"]`);
    const noteInput = document.querySelector(`[data-cov-il-note="${CSS.escape(leagueId)}"]`);
    if (btn) btn.disabled = true;
    try {
      const r = await fetch(
        `/api/inseason/coverage/il-rules?league=${encodeURIComponent(leagueId)}`,
        {
          method: 'POST',
          headers: hdrs(true),
          body: JSON.stringify({
            statuses: stInput ? stInput.value.trim() : '',
            note: noteInput ? noteInput.value.trim() : '',
          }),
        }
      );
      const data = await r.json();
      if (!r.ok) throw new Error(data?.error || `HTTP ${r.status}`);
      await loadCoverage();
    } catch (e) {
      if (statusEl) statusEl.textContent = `Save IL rule failed: ${e.message}`;
      if (btn) btn.disabled = false;
    }
  }

  async function saveLineupMode(leagueId, btn) {
    const statusEl = document.getElementById('coverageStatus');
    const effEl = document.querySelector(`[data-cov-mode-eff="${CSS.escape(leagueId)}"]`);
    const capEl = document.querySelector(`[data-cov-mode-cap="${CSS.escape(leagueId)}"]`);
    const archEl = document.querySelector(`[data-cov-mode-archive="${CSS.escape(leagueId)}"]`);
    if (btn) { btn.disabled = true; btn.textContent = 'Saving…'; }
    try {
      const r = await fetch(
        `/api/inseason/coverage/lineup-mode?league=${encodeURIComponent(leagueId)}`,
        {
          method: 'POST',
          headers: hdrs(true),
          body: JSON.stringify({
            efficiencyMode: Boolean(effEl?.checked),
            ignoreIdleSwaps: Boolean(capEl?.checked),
            archiveOnly: Boolean(archEl?.checked),
          }),
        }
      );
      const data = await r.json();
      if (!r.ok) throw new Error(data?.error || `HTTP ${r.status}`);
      if (statusEl) statusEl.textContent = `Saved lineup mode for ${leagueId}; re-auditing…`;
      await fetch(`/api/inseason/coverage?league=${encodeURIComponent(leagueId)}&runAudit=1`, { headers: hdrs() }).catch(() => null);
      await loadCoverage();
    } catch (e) {
      if (statusEl) statusEl.textContent = `Save lineup mode failed: ${e.message}`;
      if (btn) { btn.disabled = false; btn.textContent = 'Save lineup mode'; }
    }
  }

  function renderGuillotineMarket(leagueId, data, seasonLabel) {
    const startCash = Number(data?.startingMarketCash) || 0;
    const deadCash = Number(data?.cumulativeDeadBudget) || 0;
    const deadPct = startCash > 0 ? `${((deadCash / startCash) * 100).toFixed(1)}%` : '—';
    const phases = Object.entries(data?.byPhase || {}).map(([phase, stats]) => ({ phase, ...stats }));
    const topBids = (Array.isArray(data?.bids) ? data.bids : [])
      .slice()
      .sort((a, b) => (b.faabBid || 0) - (a.faabBid || 0))
      .slice(0, 8);
    const fmtPct = (v) => (v == null || Number.isNaN(Number(v)) ? '—' : `${Number(v).toFixed(1)}%`);
    const fmtUsd = (v) => (v == null ? '—' : `$${Math.round(Number(v)).toLocaleString('en-US')}`);
    const phaseRows = phases.map((p) =>
      `<tr><td>${esc(p.phase)}</td><td>${esc(p.count)}</td><td>${esc(fmtUsd(p.avgMarketCash))}</td><td>${esc(fmtUsd(p.medianBid))}</td><td>${esc(fmtPct(p.medianPctWinnerBudget))}</td><td>${esc(fmtPct(p.medianPctMarketCash))}</td></tr>`
    ).join('');
    const bidRows = topBids.map((b) =>
      `<tr><td>${esc(b.date || '')}</td><td>${esc(b.player || '')}${b.pos ? ` <span class="muted">(${esc(b.pos)})</span>` : ''}</td><td><b>${esc(fmtUsd(b.faabBid))}</b></td><td>${esc(b.teamsAlive)}t</td><td>${esc(fmtPct(b.pctOfWinnerBudget))}</td><td>${esc(fmtUsd(b.totalMarketCashBefore))}</td></tr>`
    ).join('');
    return `<div style="padding:10px 12px;border:1px solid var(--line,#263044);border-radius:8px;background:rgba(15,23,42,.45)">
      <div class="row" style="justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap">
        <b class="small">Guillotine FAAB market (${esc(seasonLabel || data?.season || 'current')} · ${esc(data?.initialTeams || '?')} teams · ${esc(fmtUsd(startCash))} start)</b>
        <div class="row" style="gap:6px">
          <button type="button" class="btn ghost small" data-cov-guil-season="${esc(leagueId)}" data-season="">Current</button>
          <button type="button" class="btn ghost small" data-cov-guil-season="${esc(leagueId)}" data-season="2025">2025</button>
        </div>
      </div>
      <div class="small muted" style="margin-top:6px">
        Chops detected: <b>${esc(data?.eliminationsDetected ?? 0)}</b> (${esc(data?.teamsRemaining ?? '?')} alive) ·
        Spent: <b>${esc(fmtUsd(data?.totalFaabSpent))}</b> ·
        Dead cash lost: <b>${esc(fmtUsd(deadCash))} (${esc(deadPct)})</b> ·
        Remaining: <b>${esc(fmtUsd(data?.survivingMarketCashFinal))}</b>
      </div>
      ${phaseRows ? `<table class="small" style="width:100%;margin-top:8px;border-collapse:collapse"><thead><tr><th align="left">Phase</th><th align="left">Bids</th><th align="left">Avg Market $</th><th align="left">Median Bid</th><th align="left">Med % Winner $</th><th align="left">Med % Market $</th></tr></thead><tbody>${phaseRows}</tbody></table>` : ''}
      ${bidRows ? `<details class="small" style="margin-top:6px"><summary class="muted">Top bids (${topBids.length} of ${esc(data?.totalFaabBids ?? topBids.length)})</summary><table class="small" style="width:100%;margin-top:4px;border-collapse:collapse"><thead><tr><th align="left">Date</th><th align="left">Player</th><th align="left">Bid</th><th align="left">Alive</th><th align="left">% Winner $</th><th align="left">Market $ Before</th></tr></thead><tbody>${bidRows}</tbody></table></details>` : ''}
    </div>`;
  }

  async function loadGuillotineMarket(leagueId, season = '', btn = null) {
    const panel = document.querySelector(`[data-cov-guillotine-panel="${CSS.escape(leagueId)}"]`);
    if (!panel) return;
    if (btn) { btn.disabled = true; btn.textContent = 'Loading…'; }
    panel.innerHTML = `<div class="small muted">Loading guillotine FAAB market (${esc(season || 'current')})…</div>`;
    try {
      const qs = new URLSearchParams({ league: leagueId });
      if (season) qs.set('season', season);
      const r = await fetch(`/api/inseason/guillotine-history?${qs}`, { headers: hdrs() });
      const data = await r.json();
      if (!r.ok) throw new Error(data?.error || `HTTP ${r.status}`);
      panel.innerHTML = renderGuillotineMarket(leagueId, data, season || 'current');
      panel.querySelectorAll('[data-cov-guil-season]').forEach((b) => {
        b.onclick = () => loadGuillotineMarket(b.dataset.covGuilSeason, b.dataset.season || '');
      });
    } catch (e) {
      panel.innerHTML = `<div class="small muted">FAAB market (${esc(season || 'current')}): ${esc(e.message)}</div>`;
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = 'FAAB market'; }
    }
  }

  function renderRotoStartWorthiness(data) {
    const cap = data?.capSummary || {};
    const pct = cap.capFillRatio != null ? `${Math.round(Number(cap.capFillRatio) * 100)}%` : '—';
    const pressure = String(cap.capPressure || 'unknown');
    const pressureColors = {
      tight: { bg: '#9a3412', fg: '#ffedd5' },
      balanced: { bg: '#854d0e', fg: '#fef9c3' },
      surplus: { bg: '#166534', fg: '#dcfce7' },
    }[pressure] || { bg: '#374151', fg: '#f3f4f6' };
    const contested = (Array.isArray(data?.contestedCategories) ? data.contestedCategories : [])
      .map((c) => `${c.key}${c.opportunity && c.atRisk ? ' (tight)' : c.opportunity ? ' (opp)' : ' (risk)'}`)
      .join(', ') || 'none computed';
    const verdictBadge = (v) => {
      const m = {
        START_WORTHY: { label: 'START', bg: '#166534', fg: '#dcfce7' },
        SKIP_CAP_PRESERVE: { label: 'SKIP CAP', bg: '#9a3412', fg: '#ffedd5' },
        UNCERTAIN: { label: 'UNCERTAIN', bg: '#374151', fg: '#f3f4f6' },
      }[v] || { label: v || '?', bg: '#374151', fg: '#f3f4f6' };
      return `<span style="display:inline-block;padding:1px 6px;border-radius:4px;font-size:10px;font-weight:700;background:${m.bg};color:${m.fg}">${esc(m.label)}</span>`;
    };
    const rows = (Array.isArray(data?.evaluations) ? data.evaluations : [])
      .slice()
      .sort((a, b) => (a.verdict === b.verdict ? (b.score ?? 0) - (a.score ?? 0) : a.verdict === 'SKIP_CAP_PRESERVE' ? -1 : 1))
      .map((ev) => `<tr>
        <td><b>${esc(ev.name)}</b></td>
        <td>${verdictBadge(ev.verdict)}</td>
        <td>${esc(ev.tier || '—')}</td>
        <td>${esc(ev.score ?? '—')} <span class="muted">/ ${esc(ev.threshold ?? '—')}</span></td>
        <td class="muted">${esc((ev.reasons || []).join('; '))}</td>
      </tr>`)
      .join('');
    return `<div style="padding:10px 12px;border:1px solid var(--line,#263044);border-radius:8px;background:rgba(15,23,42,.45)">
      <div class="row" style="justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap">
        <b class="small">Automatic games-cap start worthiness</b>
        <span style="display:inline-block;padding:2px 8px;border-radius:999px;font-size:11px;font-weight:600;background:${pressureColors.bg};color:${pressureColors.fg}">Cap: ${esc(pressure)} (${esc(pct)} covered)</span>
      </div>
      <div class="small muted" style="margin-top:4px"><b>Contested categories:</b> ${esc(contested)}</div>
      ${rows ? `<table class="small" style="width:100%;margin-top:8px;border-collapse:collapse"><thead><tr><th align="left">Player</th><th align="left">Verdict</th><th align="left">Fit</th><th align="left">Score</th><th align="left">Why</th></tr></thead><tbody>${rows}</tbody></table>` : '<div class="small muted" style="margin-top:6px">No roster evaluations available yet.</div>'}
    </div>`;
  }

  async function loadRotoStartWorthiness(leagueId, btn = null) {
    const panel = document.querySelector(`[data-cov-worthiness-panel="${CSS.escape(leagueId)}"]`);
    if (!panel) return;
    if (btn) { btn.disabled = true; btn.textContent = 'Analyzing…'; }
    panel.innerHTML = `<div class="small muted">Evaluating games-cap start worthiness…</div>`;
    try {
      const r = await fetch(`/api/inseason/roto-start-worthiness?league=${encodeURIComponent(leagueId)}`, { headers: hdrs() });
      const data = await r.json();
      if (!r.ok) throw new Error(data?.error || `HTTP ${r.status}`);
      panel.innerHTML = renderRotoStartWorthiness(data);
    } catch (e) {
      panel.innerHTML = `<div class="small muted">Start worthiness unavailable: ${esc(e.message)}</div>`;
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = 'Start worthiness'; }
    }
  }

  function renderRotoProgression(payload) {
    const note = payload?.data || payload || {};
    const team = note.team || {};
    const pacing = note.pacing || {};
    const phase = String(pacing.phase || 'balanced');
    const phaseColors = {
      'over-cap': { bg: '#991b1b', fg: '#fee2e2' },
      push: { bg: '#9a3412', fg: '#ffedd5' },
      ramp: { bg: '#854d0e', fg: '#fef9c3' },
      patient: { bg: '#1e3a8a', fg: '#dbeafe' },
      balanced: { bg: '#166534', fg: '#dcfce7' },
    }[phase] || { bg: '#374151', fg: '#f3f4f6' };
    const ptsDelta = team.pointsDeltaVsAvg != null
      ? ` (${team.pointsDeltaVsAvg >= 0 ? '+' : ''}${Number(team.pointsDeltaVsAvg).toFixed(1)} vs avg)`
      : '';
    const capLine = pacing.weekly
      ? `Weekly mode · ${Number(pacing.plannedTotal || 0).toFixed(1)} planned games`
      : `${Number(pacing.used || 0).toFixed(1)} / ${pacing.totalCapacity || 0} games used (${pacing.overUnder > 0.05 ? `${Number(pacing.overUnder).toFixed(1)} over cap` : `${Number(pacing.unfilled || 0).toFixed(1)} filler open`})`;
    const cats = Array.isArray(note.normalized?.categories) ? note.normalized.categories : [];
    const fmtVal = (v, isRatio) => (v == null ? '—' : isRatio && Math.abs(Number(v)) <= 1.5 ? Number(v).toFixed(4) : Number(v).toFixed(1));
    const catRows = cats.map((c) => `<tr>
      <td><b>${esc(c.key)}</b></td>
      <td>${esc(fmtVal(c.myValue, c.isRatio))}</td>
      <td class="muted">${esc(fmtVal(c.leagueAvg, c.isRatio))}</td>
      <td>${c.myRank != null ? `#${esc(c.myRank)}` : '—'}</td>
      <td class="muted">${c.gapToAhead != null ? `-${esc(fmtVal(c.gapToAhead, c.isRatio))} (${esc(c.aheadTeam?.name || 'ahead')})` : '—'}</td>
      <td class="muted">${c.cushionToBehind != null ? `+${esc(fmtVal(c.cushionToBehind, c.isRatio))} (${esc(c.behindTeam?.name || 'behind')})` : '—'}</td>
    </tr>`).join('');
    const contestedTargets = (Array.isArray(note.fillerTarget?.categories) ? note.fillerTarget.categories : [])
      .filter((c) => c.isContested && c.target != null)
      .map((c) => {
        const val = c.isRatio && c.target <= 1 && !c.lowerBetter ? `${(c.target * 100).toFixed(1)}%` : Number(c.target).toFixed(c.isRatio ? 2 : 1);
        return `${c.key} ${c.direction === 'at most' ? '≤' : '≥'}${val}`;
      })
      .join(' · ');
    const buckets = note.buckets || {};
    const bucketSummary = [
      buckets.sureStarts?.length ? `Sure starts (${buckets.sureStarts.length}): ${buckets.sureStarts.slice(0, 6).map((p) => p.name).join(', ')}` : '',
      buckets.selective?.length ? `Selective (${buckets.selective.length}): ${buckets.selective.slice(0, 6).map((p) => p.name).join(', ')}` : '',
      buckets.avoidOverstarting?.length ? `Avoid overstarting (${buckets.avoidOverstarting.length}): ${buckets.avoidOverstarting.slice(0, 6).map((p) => p.name).join(', ')}` : '',
    ].filter(Boolean);
    return `<div style="padding:10px 12px;border:1px solid var(--line,#263044);border-radius:8px;background:rgba(15,23,42,.45)">
      <div class="row" style="justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap">
        <b class="small">Roto progression — ${esc(team.name || 'My Team')} (Rank ${esc(team.rank ?? '—')}/${esc(team.totalTeams ?? '—')} · ${team.points != null ? Number(team.points).toFixed(1) : '—'} pts${esc(ptsDelta)})</b>
        <span style="display:inline-block;padding:2px 8px;border-radius:999px;font-size:11px;font-weight:600;background:${phaseColors.bg};color:${phaseColors.fg}">Phase: ${esc(phase)}</span>
      </div>
      <div class="small muted" style="margin-top:4px"><b>Games budget:</b> ${esc(capLine)}${pacing.phaseNote ? ` · ${esc(pacing.phaseNote)}` : ''}</div>
      ${contestedTargets ? `<div class="small muted" style="margin-top:4px"><b>Filler targets (contested):</b> ${esc(contestedTargets)}</div>` : ''}
      ${catRows ? `<table class="small" style="width:100%;margin-top:8px;border-collapse:collapse"><thead><tr><th align="left">Cat</th><th align="left">Mine</th><th align="left">Lg Avg</th><th align="left">Rank</th><th align="left">Gap Ahead</th><th align="left">Cushion</th></tr></thead><tbody>${catRows}</tbody></table>` : ''}
      ${bucketSummary.length ? `<div class="small muted" style="margin-top:6px">${bucketSummary.map((line) => `<div>${esc(line)}</div>`).join('')}</div>` : ''}
      ${note.text ? `<details class="small" style="margin-top:6px"><summary class="muted">Weekly note (copy/paste)</summary><pre style="white-space:pre-wrap;margin:6px 0 0;font-family:inherit">${esc(note.text)}</pre></details>` : ''}
    </div>`;
  }

  async function loadRotoProgression(leagueId, btn = null) {
    const panel = document.querySelector(`[data-cov-progression-panel="${CSS.escape(leagueId)}"]`);
    if (!panel) return;
    if (btn) { btn.disabled = true; btn.textContent = 'Loading…'; }
    panel.innerHTML = `<div class="small muted">Building roto progression &amp; pacing note…</div>`;
    try {
      const r = await fetch(`/api/tools/roto_progression?league=${encodeURIComponent(leagueId)}`, { headers: hdrs() });
      const data = await r.json();
      if (!r.ok) throw new Error(data?.error || `HTTP ${r.status}`);
      panel.innerHTML = renderRotoProgression(data);
    } catch (e) {
      panel.innerHTML = `<div class="small muted">Roto progression unavailable: ${esc(e.message)}</div>`;
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = 'Roto progression'; }
    }
  }

  function renderWaiverOpportunities(data) {
    const dc = data?.dropCost || {};
    const rec = data?.recommendation === 'NO_MOVE_RECOMMENDED';
    const recBadge = rec
      ? '<span style="display:inline-block;padding:2px 8px;border-radius:999px;font-size:11px;font-weight:600;background:#854d0e;color:#fef9c3">No move recommended</span>'
      : '<span style="display:inline-block;padding:2px 8px;border-radius:999px;font-size:11px;font-weight:600;background:#166534;color:#dcfce7">Targets ranked</span>';
    const warnHtml = dc.warning
      ? `<div class="small" style="margin-top:6px;padding:6px 8px;border-radius:6px;background:rgba(154,52,18,.28);color:#ffedd5"><b>Drop cost:</b> ${esc(dc.warning)}</div>`
      : `<div class="small muted" style="margin-top:4px"><b>Drop cost:</b> ${dc.openRosterSpots > 0 ? `${esc(dc.openRosterSpots)} open roster spot(s) (0 drops needed)` : `${esc(dc.requiredDropsForOneAdd ?? 1)} drop(s) per add`}</div>`;
    const cands = (Array.isArray(data?.candidates) ? data.candidates : []).slice(0, 10);
    const rows = cands.map((c) => `<tr>
      <td><b>${esc(c.name)}</b> <span class="muted">${esc(c.pos || '')}${c.team ? ` · ${esc(c.team)}` : ''}</span></td>
      <td>${esc(c.clearLabel || c.availabilityStatus || '')}</td>
      <td>${c.rosterPct != null ? `${Math.round(c.rosterPct)}%` : '—'}</td>
      <td>${c.usableGames7d != null ? esc(c.usableGames7d) : '—'}</td>
      <td class="muted">${esc((c.reasons || []).join('; '))}</td>
    </tr>`).join('');
    const drops = (Array.isArray(data?.newlyDroppedWatchlist) ? data.newlyDroppedWatchlist : []).filter((d) => !d.byMe).slice(0, 6);
    const dropsHtml = drops.length
      ? `<details class="small" style="margin-top:6px"><summary class="muted">Newly dropped watchlist (${drops.length})</summary><ul style="margin:4px 0 0 18px">${drops.map((d) => `<li><b>${esc(d.name)}</b>${d.pos ? ` (${esc(d.pos)})` : ''}${d.team ? ` ${esc(d.team)}` : ''} — ${esc(d.clearLabel || '')}${d.usableGames7d != null ? ` · ${esc(d.usableGames7d)}g in 7d` : ''}</li>`).join('')}</ul></details>`
      : '';
    const dropsOrder = (Array.isArray(data?.suggestedDrops) ? data.suggestedDrops : [])
      .slice(0, 4)
      .map((d) => {
        const mpgNote = d.liveStats?.recentMpg != null
          ? `, ${d.liveStats.recentMpg} mpg`
          : (d.liveStats?.mpg != null ? `, ${d.liveStats.mpg} mpg` : '');
        return `${d.name} [${d.tier}${d.stuckIr ? ', stuck IR' : ''}${mpgNote}]`;
      })
      .join(', ');
    const dropsOrderHtml = dropsOrder
      ? `<div class="small muted" style="margin-top:4px"><b>Suggested drop order:</b> ${esc(dropsOrder)}</div>`
      : '';
    const pairings = (Array.isArray(data?.pairings) ? data.pairings : []).slice(0, 3);
    const pairingsHtml = pairings.length
      ? `<div class="small muted" style="margin-top:4px"><b>Top add/drop pairings:</b> ${pairings
          .map((p) => `+${esc(p.addPlayer)} / ${p.suggestedDrops?.length ? `-${esc(p.suggestedDrops.join(' & '))}` : '0 drops'}`)
          .join(' · ')}</div>`
      : '';
    return `<div style="padding:10px 12px;border:1px solid var(--line,#263044);border-radius:8px;background:rgba(15,23,42,.45)">
      <div class="row" style="justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap">
        <b class="small">Waiver opportunity intelligence (read-only)</b>
        ${recBadge}
      </div>
      <div class="small muted" style="margin-top:4px">${esc(data?.recommendationReason || '')}</div>
      ${warnHtml}
      ${dropsOrderHtml}
      ${pairingsHtml}
      ${rows ? `<table class="small" style="width:100%;margin-top:8px;border-collapse:collapse"><thead><tr><th align="left">Player</th><th align="left">Unlock / Status</th><th align="left">Own%</th><th align="left">7d GP</th><th align="left">Signals</th></tr></thead><tbody>${rows}</tbody></table>` : ''}
      ${dropsHtml}
    </div>`;
  }

  async function loadWaiverOpportunities(leagueId, btn = null) {
    const panel = document.querySelector(`[data-cov-waivers-panel="${CSS.escape(leagueId)}"]`);
    if (!panel) return;
    if (btn) { btn.disabled = true; btn.textContent = 'Scanning…'; }
    panel.innerHTML = `<div class="small muted">Evaluating waiver targets &amp; clear dates…</div>`;
    try {
      const r = await fetch(`/api/inseason/waiver-opportunities?league=${encodeURIComponent(leagueId)}&limit=10`, { headers: hdrs() });
      const data = await r.json();
      if (!r.ok) throw new Error(data?.error || `HTTP ${r.status}`);
      panel.innerHTML = renderWaiverOpportunities(data);
    } catch (e) {
      panel.innerHTML = `<div class="small muted">Waiver targets unavailable: ${esc(e.message)}</div>`;
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = 'Waiver targets'; }
    }
  }

  function init() {
    const refreshBtn = document.getElementById('coverageRefreshBtn');
    if (refreshBtn) refreshBtn.onclick = loadCoverage;
    const copyBtn = document.getElementById('coverageCopyBriefingBtn');
    if (copyBtn) {
      copyBtn.onclick = async () => {
        const text = document.getElementById('coverageBriefingText')?.textContent || '';
        const st = document.getElementById('coverageCopyBriefingStatus');
        try {
          await navigator.clipboard.writeText(text);
          if (st) st.textContent = 'Copied.';
        } catch {
          if (st) st.textContent = 'Select and copy the text below.';
        }
      };
    }
    const selectEl = document.getElementById('coverageBriefingSelect');
    if (selectEl) {
      selectEl.onchange = () => loadBriefingByDate(selectEl.value);
    }
    const recheckBtn = document.getElementById('coverageRecheckFlaggedBtn');
    if (recheckBtn) recheckBtn.onclick = () => recheckFlaggedLeagues(recheckBtn);
    const emailSaveBtn = document.getElementById('coverageEmailSaveBtn');
    if (emailSaveBtn) emailSaveBtn.onclick = () => saveEmailCadence(emailSaveBtn);
    ['coverageSportFilter', 'coverageStatusFilter', 'coverageHideArchived'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.onchange = () => { if (lastCoverageData) renderSummary(lastCoverageData); };
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  root.loadCoveragePanel = loadCoverage;
  root.CoverageUI = { loadCoverage, renderSummary, renderLeagueCard };
})(typeof globalThis === 'object' ? globalThis : this);
