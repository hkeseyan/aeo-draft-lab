// In-season → Dynasty values: Market (FantasyCalc) beside Mine (the market moved
// by our stats model and your adjustments) for every rostered player in a
// Sleeper-linked NFL league, plus a trade check.
(function (root) {
  'use strict';

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = (v) => (v == null ? '—' : Math.round(v).toLocaleString());
  const $ = (id) => document.getElementById(id);
  const DIRECTIONS = ['contending', 'neutral', 'rebuilding'];

  let board = null, leagueId = '', prefs = {}, trade = [], request = 0;

  // A side giving more pieces counts its extra, smallest ones only above the
  // worth of the roster spot each takes. 800 was fitted to 39 uneven trades.
  const SPOT_VALUE = 800;
  function packageValue(values, otherCount) {
    return [...values].sort((a, b) => b - a)
      .reduce((sum, v, i) => sum + (i < otherCount ? v : Math.max(0, v - SPOT_VALUE)), 0);
  }
  root.dynastyPackageValue = packageValue;

  const read = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } };
  const save = () => { try { localStorage.setItem('aeo-dynasty:' + leagueId, JSON.stringify(prefs)); localStorage.setItem('aeo-dynasty-league', JSON.stringify(leagueId)); } catch {} };
  const headers = () => (typeof root.tokenHdr === 'function' ? root.tokenHdr() : {});
  async function get(path) {
    const r = await fetch(path, { headers: headers(), cache: 'no-store' });
    const data = await r.json();
    if (!r.ok) throw new Error(data.error || 'HTTP ' + r.status);
    return data;
  }

  const direction = (rosterId) => prefs.directions?.[rosterId] || 'neutral';
  const factor = (id) => 1 + (board.adjust[id] || 0) / 100;
  // Mine under a team's outlook, with your own adjustment.
  const mine = (id, rosterId) => (board.players[id].mine ? Math.round(board.players[id].mine[direction(rosterId)] * factor(id)) : null);
  const team = (rosterId) => board.teams.find((t) => t.rosterId === Number(rosterId));
  const myTeam = () => team(prefs.team) || board.teams[0];

  // Gap is the value difference: positive means Mine is above the market.
  const gap = (id, rosterId) => (board.players[id].market == null ? null : mine(id, rosterId) - board.players[id].market);
  const signed = (n) => `${n > 0 ? '+' : ''}${num(n)}`;

  const ADJUSTMENTS = [-50, -40, -30, -20, -10, 0, 10, 20, 30, 40, 50];
  const adjuster = (id) => {
    const current = board.adjust[id] || 0;
    const values = ADJUSTMENTS.includes(current) ? ADJUSTMENTS : [...ADJUSTMENTS, current].sort((a, b) => a - b);
    return `<select data-adjust="${esc(id)}" style="width:58px;padding:2px;font-size:12px" aria-label="Your adjustment for ${esc(board.players[id].name)}">${values.map((v) => `<option value="${v}"${v === current ? ' selected' : ''}>${v > 0 ? '+' : ''}${v}%</option>`).join('')}</select>`;
  };

  async function adjust(id, pct) {
    try {
      const r = await fetch('/api/dynasty/adjust', { method: 'PUT', headers: { 'Content-Type': 'application/json', ...headers() }, body: JSON.stringify({ id, pct }) });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || 'HTTP ' + r.status);
      board.adjust = data.adjust;
    } catch (e) {
      $('dynastyStatus').textContent = 'Adjustment not saved: ' + e.message;
    }
    render();
  }

  const inTrade = (key) => trade.some((t) => t.key === key);
  const button = (key, rosterId) => `<button type="button" class="btn ghost" data-trade="${esc(key)}" data-owner="${rosterId}" style="padding:2px 8px">${inTrade(key) ? '✓' : '+'}</button>`;

  function toggle(key, owner) {
    if (inTrade(key)) trade = trade.filter((t) => t.key !== key);
    else {
      const me = myTeam().rosterId;
      // One partner at a time: adding from another team replaces theirs.
      if (owner !== me) trade = trade.filter((t) => t.owner === me || t.owner === owner);
      trade.push({ key, owner });
    }
    render();
  }

  function renderTrade() {
    const box = $('dynastyTrade');
    if (!trade.length) { box.innerHTML = '<p class="muted">Press + on players or picks from your team and one other team.</p>'; return; }
    const me = myTeam().rosterId;
    const partner = trade.find((t) => t.owner !== me)?.owner;
    const item = ({ key, owner }) => {
      if (board.players[key]) {
        const p = board.players[key];
        return { label: p.name, id: key, market: p.market };
      }
      const pick = team(owner).picks.find((x) => x.id === key);
      return { label: pick.name + (pick.from === owner ? '' : ` (from ${team(pick.from)?.name || 'team ' + pick.from})`), market: pick.market, pick };
    };
    const give = trade.filter((t) => t.owner === me).map(item);
    const receive = trade.filter((t) => t.owner !== me).map(item);
    // A pick has no stats: its Mine is the market moved by the viewer's outlook.
    const ours = (i, viewer) => (i.id ? mine(i.id, viewer) : i.pick.mine?.[direction(viewer)] ?? null);
    const list = (title, items, viewer) => `<div style="flex:1;min-width:220px"><b>${title}</b>${items.map((i) => `<div>${esc(i.label)} <span class="muted">· market ${num(i.market)} · Mine ${num(ours(i, viewer))}</span></div>`).join('') || '<div class="muted">nothing yet</div>'}</div>`;
    const net = (incoming, outgoing, value) => {
      const values = (items) => items.map((i) => value(i) || 0);
      const sum = (items) => values(items).reduce((a, b) => a + b, 0);
      const adjusted = packageValue(values(incoming), outgoing.length) - packageValue(values(outgoing), incoming.length);
      const plain = sum(incoming) - sum(outgoing);
      return `<b>${signed(adjusted)}</b>${Math.round(adjusted) === Math.round(plain) ? '' : ` <span class="muted">(plain ${signed(plain)})</span>`}`;
    };
    const verdict = (who, incoming, outgoing) => `Mine ${net(incoming, outgoing, (i) => ours(i, who))} (${direction(who)})`;
    const unvalued = [...give, ...receive].filter((i) => i.market == null).map((i) => i.label);
    box.innerHTML = `<div class="row" style="align-items:flex-start;gap:16px">${list('You give', give, me)}${list('You get', receive, me)}</div>
      ${partner ? `<p>Net for you: market ${net(receive, give, (i) => i.market)} · ${verdict(me, receive, give)}<br>Net for ${esc(team(partner).name)}: market ${net(give, receive, (i) => i.market)} · ${verdict(partner, give, receive)}</p>
      <p class="muted">When one side has more pieces, each extra one counts only above ${num(SPOT_VALUE)}, for the roster spot it takes.</p>` : ''}
      ${unvalued.length ? `<p class="muted">No value for: ${esc(unvalued.join(', '))}.</p>` : ''}
      <button type="button" class="btn ghost" id="dynastyClear">Clear trade</button>`;
    $('dynastyClear').onclick = () => { trade = []; render(); };
  }

  function renderPlayers() {
    const me = myTeam().rosterId;
    const scope = $('dynastyScope').value, pos = $('dynastyPos').value, sort = $('dynastySort').value;
    const teams = scope === 'all' ? board.teams : [scope === 'mine' ? myTeam() : team(scope) || myTeam()];
    const rows = teams.flatMap((t) => t.players.map((id) => ({ id, t, p: board.players[id] })))
      .filter((r) => pos === 'all' || r.p.pos === pos);
    const by = {
      market: (r) => r.p.market ?? -1,
      mine: (r) => mine(r.id, me) ?? -1,
      high: (r) => gap(r.id, me) ?? -1e9,
      low: (r) => -(gap(r.id, me) ?? 1e9),
    }[sort];
    rows.sort((a, b) => by(b) - by(a));
    const taxiSets = new Map(board.teams.map((t) => [t.rosterId, new Set(Array.isArray(t.taxi) ? t.taxi : [])]));
    const isTaxi = (t, id) => taxiSets.get(t.rosterId)?.has(id) || false;
    const renderTable = (list) => `<table><thead><tr><th>Player</th><th>Market</th><th>Mine</th><th title="Mine minus Market">Gap</th><th title="Your own adjustment to Mine">Adjust</th><th></th></tr></thead><tbody>${list.map(({ id, t, p }) => {
      const g = gap(id, me);
      const taxiTag = isTaxi(t, id) ? ' <span class="tag" style="font-size:10px;padding:1px 5px">TAXI</span>' : '';
      return `<tr><td style="white-space:normal;min-width:96px">${esc(p.name)}${taxiTag} <span class="muted">${esc(p.pos)}${p.age != null ? ' · ' + p.age : ''}${scope === 'all' ? ' · ' + esc(t.name) : ''}</span></td><td>${num(p.market)}</td><td>${num(mine(id, me))}</td><td>${g == null ? '—' : signed(g)}</td><td>${adjuster(id)}</td><td>${button(id, t.rosterId)}</td></tr>`;
    }).join('')}</tbody></table>`;

    $('dynastyPlayers').innerHTML = renderTable(rows);

    const taxiWrap = $('dynastyTaxiWrap');
    const taxiBox = $('dynastyTaxi');
    const taxiHeading = $('dynastyTaxiHeading');
    if (taxiWrap && taxiBox) {
      const taxiRows = rows.filter(({ id, t }) => isTaxi(t, id));
      const slots = Number(board.league.taxiSlots) || 0;
      const showTaxi = slots > 0 || taxiRows.length > 0;
      taxiWrap.style.display = showTaxi ? '' : 'none';
      if (showTaxi) {
        if (taxiHeading) {
          const capNote = scope !== 'all' && slots > 0 ? ` (${taxiRows.length}/${slots})` : ` (${taxiRows.length})`;
          const ruleParts = [
            board.league.taxiYears ? `up to ${board.league.taxiYears} yr${board.league.taxiYears === 1 ? '' : 's'}` : '',
            board.league.taxiDeadline ? `locks Wk ${board.league.taxiDeadline}` : '',
            board.league.taxiAllowVets ? 'vets allowed' : '',
          ].filter(Boolean).join(' · ');
          taxiHeading.innerHTML = `Taxi Squad${esc(capNote)}${ruleParts ? ` <span class="small muted" style="font-weight:400">· ${esc(ruleParts)}</span>` : ''}`;
        }
        taxiBox.innerHTML = taxiRows.length
          ? renderTable(taxiRows)
          : '<p class="muted">No players currently on Taxi for this selection.</p>';
      }
    }

    $('dynastyPicks').innerHTML = teams.map((t) => `<div style="margin-bottom:6px"><b>${esc(t.name)}</b> ${t.picks.map((k) => `<span style="display:inline-block;margin:2px 10px 2px 0">${esc(k.name)}${k.from === t.rosterId ? '' : ' <span class="muted">from ' + esc(team(k.from)?.name || k.from) + '</span>'} <span class="muted" title="market · Mine">${num(k.market)} · ${num(k.mine?.[direction(me)])}</span> ${button(k.id, t.rosterId)}</span>`).join('')}</div>`).join('');
  }

  function render() {
    if (!board) return;
    const me = myTeam().rosterId;
    const options = (selected) => DIRECTIONS.map((d) => `<option value="${d}"${d === selected ? ' selected' : ''}>${d}</option>`).join('');
    $('dynastyTeam').innerHTML = board.teams.map((t) => `<option value="${t.rosterId}"${t.rosterId === me ? ' selected' : ''}>${esc(t.name)}</option>`).join('');
    $('dynastyOutlook').innerHTML = options(direction(me));
    const scope = $('dynastyScope').value || 'mine';
    $('dynastyScope').innerHTML = '<option value="mine">My team</option><option value="all">All teams</option>' + board.teams.filter((t) => t.rosterId !== me).map((t) => `<option value="${t.rosterId}">${esc(t.name)}</option>`).join('');
    $('dynastyScope').value = scope;
    if (!$('dynastyScope').value) $('dynastyScope').value = 'mine';
    const partner = trade.find((t) => t.owner !== me)?.owner;
    $('dynastyPartnerWrap').style.display = partner ? '' : 'none';
    if (partner) $('dynastyPartnerOutlook').innerHTML = options(direction(partner));
    renderPlayers();
    renderTrade();
    const s = board.league.settings;
    const when = board.market.fetchedAt ? new Date(board.market.fetchedAt).toLocaleString() : 'not yet pulled';
    $('dynastyNotes').innerHTML = `Market: <a href="${board.market.url}" target="_blank" rel="noopener" style="color:inherit">${board.market.source}</a> ${s.qbs === 2 ? 'superflex' : '1 QB'}, ${s.teams} teams, ${s.ppr} PPR, ${s.tep === 'none' ? 'no TE premium' : s.tep.toUpperCase()}, pulled ${esc(when)}.${board.league.passTd !== 4 ? ` It does not adjust for ${board.league.passTd}-point passing TDs.` : ''}${board.market.error ? ' Last pull failed: ' + esc(board.market.error) + '.' : ''}<br>
      Mine: ${Math.round(board.shares.market * 100)}% market, ${Math.round(board.shares.stats * 100)}% our stats rank and ${Math.round(board.shares.expert * 100)}% <a href="${board.expert.url}" target="_blank" rel="noopener" style="color:inherit">${board.expert.source}</a>'s rank${board.expert.date ? ' (' + esc(board.expert.date) + ')' : ''}, both priced on the market's scale.${board.league.tePremium > 0 ? ' Its tight end ranks are left out, since it has no TE premium.' : ''} Outlook then moves it by up to 30%: rebuilding raises what is worth more later than now (by FantasyCalc's single-season value, or age where it has none), contending the reverse. Your adjustment comes last. Gap is Mine minus Market. Picks show market · Mine.<br>
      Our stats rank: points above replacement over the next seven seasons, later ones counting less, from ${board.production.season - 1}–${board.production.season} games under this league's scoring (from <a href="https://github.com/nflverse/nflverse-data" target="_blank" rel="noopener" style="color:inherit">nflverse</a>, through ${board.production.maxGames} games), adjusted for age and games missed.${board.uncounted.length ? ' Not counted: ' + esc(board.uncounted.join(', ')) + '.' : ''}${board.league.dynasty ? '' : ' Sleeper does not list this league as dynasty.'}`;
  }

  async function loadBoard(id) {
    const mineRequest = ++request;
    leagueId = id;
    prefs = read('aeo-dynasty:' + id, {});
    trade = []; board = null;
    $('dynastyBody').style.display = 'none';
    $('dynastyStatus').textContent = 'Loading rosters and values…';
    try {
      const data = await get('/api/dynasty/board?league=' + encodeURIComponent(id));
      if (mineRequest !== request) return;
      board = data;
      $('dynastyStatus').textContent = board.league.name + ' · ' + board.league.season;
      $('dynastyBody').style.display = '';
      save();
      render();
    } catch (e) {
      if (mineRequest === request) $('dynastyStatus').textContent = 'Could not load: ' + e.message;
    }
  }

  let wired = false;
  function wire() {
    if (wired) return;
    wired = true;
    $('dynastyLeague').onchange = (e) => loadBoard(e.target.value);
    $('dynastyTeam').onchange = (e) => { prefs.team = Number(e.target.value); trade = []; save(); render(); };
    $('dynastyOutlook').onchange = (e) => { (prefs.directions ||= {})[myTeam().rosterId] = e.target.value; save(); render(); };
    $('dynastyPartnerOutlook').onchange = (e) => {
      const partner = trade.find((t) => t.owner !== myTeam().rosterId)?.owner;
      (prefs.directions ||= {})[partner] = e.target.value; save(); render();
    };
    for (const id of ['dynastyScope', 'dynastyPos', 'dynastySort']) $(id).onchange = () => renderPlayers();
    $('view-dynasty').addEventListener('change', (e) => {
      const s = e.target.closest('[data-adjust]');
      if (s) adjust(s.dataset.adjust, Number(s.value));
    });
    $('view-dynasty').addEventListener('click', (e) => {
      const b = e.target.closest('[data-trade]');
      if (b) toggle(b.dataset.trade, Number(b.dataset.owner));
    });
  }

  root.loadDynasty = async function loadDynasty(currentLeague) {
    if (!$('view-dynasty')) return;
    wire();
    try {
      const { leagues } = await get('/api/dynasty/leagues');
      if (!leagues.length) { $('dynastyStatus').textContent = 'No Sleeper-linked NFL league yet. Import one on the Leagues tab.'; return; }
      const wanted = [currentLeague, read('aeo-dynasty-league', ''), leagues[0].id].find((id) => leagues.some((l) => l.id === id));
      $('dynastyLeague').innerHTML = leagues.map((l) => `<option value="${esc(l.id)}"${l.id === wanted ? ' selected' : ''}>${esc(l.name)}</option>`).join('');
      await loadBoard(wanted);
    } catch (e) {
      $('dynastyStatus').textContent = 'Could not load: ' + e.message;
    }
  };
})(window);
