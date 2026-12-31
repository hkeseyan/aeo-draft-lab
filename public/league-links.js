// Commissioner → Leagues: which profiles are linked to a live source, and
// removing hand-made copies of leagues that were later imported.
(function (root) {
  'use strict';

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function source(p) {
    if (p?.sleeperLeagueId) return 'Sleeper';
    if (p?.yahooLeagueId || p?.yahooLeagueKey) return 'Yahoo';
    if (p?.fantraxLeagueId) return 'Fantrax';
    return '';
  }
  const label = (p) => `${p.name}${p.mock ? ' (mock)' : ''} — ${source(p) ? source(p) + ' ✓' : 'not linked'}`;

  // "Peak D23 [Dynasty] $25" and "Peak D23" are the same league.
  const nameKey = (p) => (p.sport || 'nfl') + '|' + String(p.name || '').replace(/\[[^\]]*\]|\$\d+/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();

  // Groups with exactly one linked profile and at least one unlinked copy.
  function duplicates(leagues) {
    const groups = new Map();
    for (const p of Object.values(leagues)) {
      if (p.mock) continue;
      const key = nameKey(p);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(p);
    }
    return [...groups.values()].map((list) => ({
      linked: list.filter(source),
      unlinked: list.filter((p) => !source(p) && p.id !== 'aeo-keepers'),
    })).filter((g) => g.linked.length === 1 && g.unlinked.length).map((g) => ({ keep: g.linked[0], remove: g.unlinked }));
  }

  // Settings typed into the hand-made copy that an import does not bring over.
  const CARRIED = ['leagueType', 'draftType', 'rounds', 'rosterSize', 'irSlots', 'superflex', 'starters', 'flexEligible', 'scoringLabel', 'draftDateLabel'];
  const set = (v) => v != null && v !== '' && v !== 'TBD' && v !== 0 && !(typeof v === 'object' && !Object.keys(v).length);
  function merged(keep, old) {
    const out = { ...keep };
    for (const field of CARRIED) if (set(old[field])) out[field] = old[field];
    return out;
  }

  async function call(path, options, headers) {
    const r = await fetch(path, { ...options, headers: { 'Content-Type': 'application/json', ...headers } });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  }

  // Keeps the linked profile, gives it the copy's settings, deletes the copy.
  // A copy holding members or dues is left alone, since deleting would strand them.
  async function removeCopies(groups, leagues, headers) {
    const removed = [], skipped = [];
    for (const { keep, remove } of groups) {
      let current = leagues[keep.id];
      for (const old of remove) {
        const commish = await call('/api/commish?league=' + encodeURIComponent(old.id), {}, headers);
        if (Object.keys(commish || {}).length) { skipped.push(old.name + ' (has members or dues)'); continue; }
        current = await call('/api/leagues/' + encodeURIComponent(keep.id), { method: 'PUT', body: JSON.stringify(merged(current, old)) }, headers);
        leagues[keep.id] = current;
        await call('/api/leagues/' + encodeURIComponent(old.id), { method: 'DELETE' }, headers);
        delete leagues[old.id];
        removed.push(old.name);
      }
    }
    return { removed, skipped };
  }

  function render(box, leagues, { headers = () => ({}), done = () => {} } = {}) {
    const groups = duplicates(leagues);
    if (!groups.length) { box.innerHTML = ''; return; }
    box.innerHTML = `<p><b>Duplicates</b>: each has a linked copy to keep and an unlinked one to remove.</p>${groups.map((g) => `<div>${esc(label(g.keep))}${g.keep.meOwner ? ` · your team: ${esc(g.keep.meOwner)}` : ''} <span class="muted">· removes ${g.remove.map((p) => esc(p.name)).join(', ')}</span></div>`).join('')}
      <button type="button" class="btn bad" style="margin-top:6px">Remove ${groups.reduce((n, g) => n + g.remove.length, 0)} unlinked copies</button> <span class="muted"></span>`;
    const button = box.querySelector('button'), status = box.querySelector('button + span');
    button.onclick = async () => {
      const names = groups.flatMap((g) => g.remove.map((p) => p.name)).join(', ');
      if (!confirm(`Delete the unlinked copies: ${names}?\n\nTheir league settings move to the linked copy. Their saved draft setup and mocks are deleted.`)) return;
      button.disabled = true;
      status.textContent = 'Removing…';
      try {
        const { removed, skipped } = await removeCopies(groups, leagues, headers());
        done(`Removed ${removed.length}.${skipped.length ? ' Kept: ' + skipped.join(', ') + '.' : ''}`);
      } catch (e) {
        done('⚠ Stopped part way: ' + e.message + '. Run it again to finish.');
      }
    };
  }

  root.LeagueLinks = { source, label, duplicates, merged, removeCopies, render };
})(window);
