// In-season → Dynasty values: Market (FantasyCalc) beside Mine (our own) for
// every rostered player in a Sleeper-linked NFL league, plus a trade check.
// Market values are never added up here: FantasyCalc's terms bar a substitute
// for its trade calculator.
(function (root) {
  'use strict';

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = (v) => (v == null ? '—' : Math.round(v).toLocaleString());
  const $ = (id) => document.getElementById(id);
  const DIRECTIONS = ['contending', 'neutral', 'rebuilding'];

  let board = null, leagueId = '', prefs = {}, trade = [], request = 0;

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
  const mine = (p, rosterId) => (p.years ? Math.round(p.years.reduce((sum, v, i) => sum + v * board.weights[direction(rosterId)][i], 0)) : null);
  const team = (rosterId) => board.teams.find((t) => t.rosterId === Number(rosterId));
  const myTeam = () => team(prefs.team) || board.teams[0];

  // Positive gap: we rank the player higher than the market does. Players at 0
  // all tie below everyone else, so only "market likes more" means anything there.
  function gaps() {
    const me = myTeam().rosterId;
    const rated = Object.entries(board.players).filter(([, p]) => p.market != null && p.years);
    const rank = (value) => {
      const sorted = rated.map(([, p]) => value(p)).sort((a, b) => b - a);
      return (p) => sorted.indexOf(value(p)) + 1;
    };
    const market = rank((p) => p.market), ours = rank((p) => mine(p, me));
    return new Map(rated.map(([id, p]) => [id, market(p) - ours(p)])
      .filter(([id, g]) => g < 0 || mine(board.players[id], me) > 0));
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
        return { label: p.name, player: p, market: p.market };
      }
      const pick = team(owner).picks.find((x) => x.id === key);
      return { label: pick.name + (pick.from === owner ? '' : ` (from ${team(pick.from)?.name || 'team ' + pick.from})`), market: pick.market };
    };
    const give = trade.filter((t) => t.owner === me).map(item);
    const receive = trade.filter((t) => t.owner !== me).map(item);
    const list = (title, items, viewer) => `<div style="flex:1;min-width:220px"><b>${title}</b>${items.map((i) => `<div>${esc(i.label)} <span class="muted">· market ${num(i.market)}${i.player ? ' · Mine ' + num(mine(i.player, viewer)) : ''}</span></div>`).join('') || '<div class="muted">nothing yet</div>'}</div>`;
    const total = (items, viewer) => items.reduce((sum, i) => sum + (i.player ? mine(i.player, viewer) || 0 : 0), 0);
    const skipped = [...give, ...receive].filter((i) => !i.player || !i.player.years).map((i) => i.label);
    const verdict = (who, incoming, outgoing) => {
      const net = total(incoming, who) - total(outgoing, who);
      return `<b>${net > 0 ? '+' : ''}${num(net)}</b> (${direction(who)})`;
    };
    box.innerHTML = `<div class="row" style="align-items:flex-start;gap:16px">${list('You give', give, me)}${list('You get', receive, me)}</div>
      ${partner ? `<p>Mine, net for you: ${verdict(me, receive, give)} · for ${esc(team(partner).name)}: ${verdict(partner, give, receive)}</p>` : ''}
      ${skipped.length ? `<p class="muted">Not in the Mine totals: ${esc(skipped.join(', '))}.</p>` : ''}
      <button type="button" class="btn ghost" id="dynastyClear">Clear trade</button>`;
    $('dynastyClear').onclick = () => { trade = []; render(); };
  }

  function renderPlayers() {
    const me = myTeam().rosterId;
    const scope = $('dynastyScope').value, pos = $('dynastyPos').value, sort = $('dynastySort').value;
    const gap = gaps();
    const teams = scope === 'all' ? board.teams : [scope === 'mine' ? myTeam() : team(scope) || myTeam()];
    const rows = teams.flatMap((t) => t.players.map((id) => ({ id, t, p: board.players[id] })))
      .filter((r) => pos === 'all' || r.p.pos === pos);
    const by = {
      market: (r) => r.p.market ?? -1,
      mine: (r) => mine(r.p, me) ?? -1,
      high: (r) => gap.get(r.id) ?? -1e9,
      low: (r) => -(gap.get(r.id) ?? 1e9),
    }[sort];
    rows.sort((a, b) => by(b) - by(a));
    $('dynastyPlayers').innerHTML = `<table><thead><tr><th>Player</th><th>Market</th><th>Mine</th><th title="Market rank minus our rank among rostered players. Positive: we rate the player higher.">Gap</th><th></th></tr></thead><tbody>${rows.map(({ id, t, p }) => {
      const g = gap.get(id);
      return `<tr><td style="white-space:normal">${esc(p.name)} <span class="muted">${esc(p.pos)}${p.age != null ? ' · ' + p.age : ''}${scope === 'all' ? ' · ' + esc(t.name) : ''}</span></td><td>${num(p.market)}</td><td>${num(mine(p, me))}</td><td>${g == null ? '—' : (g > 0 ? '+' : '') + g}</td><td>${button(id, t.rosterId)}</td></tr>`;
    }).join('')}</tbody></table>`;
    $('dynastyPicks').innerHTML = teams.map((t) => `<div style="margin-bottom:6px"><b>${esc(t.name)}</b> ${t.picks.map((k) => `<span style="display:inline-block;margin:2px 10px 2px 0">${esc(k.name)}${k.from === t.rosterId ? '' : ' <span class="muted">from ' + esc(team(k.from)?.name || k.from) + '</span>'} <span class="muted">${num(k.market)}</span> ${button(k.id, t.rosterId)}</span>`).join('')}</div>`).join('');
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
      Mine: points above a replacement starter over the next three seasons, from ${board.production.season - 1}–${board.production.season} games under this league's scoring (stats from <a href="https://github.com/nflverse/nflverse-data" target="_blank" rel="noopener" style="color:inherit">nflverse</a>, through ${board.production.maxGames} games), adjusted for age. "—" means under 6 games; picks are market only.${board.uncounted.length ? ' Not counted: ' + esc(board.uncounted.join(', ')) + '.' : ''}${board.league.dynasty ? '' : ' Sleeper does not list this league as dynasty.'}`;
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
