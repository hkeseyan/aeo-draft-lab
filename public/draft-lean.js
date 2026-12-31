// How a league really drafts, learned from its own past drafts, for the "Goes"
// round. Only the mix of positions is learned: players of one position keep the
// order they were given in (ADP).
(function (root) {
  const position = p => (p === 'DEF' ? 'DST' : p);
  // seasons: [{season, teams, picks:[{pick, pos, keeper}]}], newest first.
  // Keeper picks are left out and the rest numbered 1, 2, 3…, because "Goes" also
  // fills only the picks keepers have not used. curve.QB[2] is the average of
  // those numbers at which the third quarterback was taken.
  function build(seasons, teams) {
    const used = (seasons || []).filter(s => s.teams === teams && (s.picks || []).some(p => !p.keeper && p.pos));
    if (!used.length) return null;
    const taken = {};
    used.forEach(s => {
      const count = {};
      s.picks.filter(p => !p.keeper).sort((a, b) => a.pick - b.pick).forEach((p, i) => {
        const pos = position(p.pos);
        if (!pos) return;
        const k = count[pos] || 0;
        count[pos] = k + 1;
        ((taken[pos] = taken[pos] || [])[k] = taken[pos][k] || []).push(i + 1);
      });
    });
    const curve = {};
    Object.keys(taken).forEach(pos => {
      let last = 0;
      curve[pos] = taken[pos].map(list => (last = Math.max(last, Math.round(10 * list.reduce((a, b) => a + b, 0) / list.length) / 10)));
    });
    const counts = used.map(s => ({ season: String(s.season), picks: s.picks.length, keepers: s.picks.filter(p => p.keeper).length }));
    return { teams, seasons: counts.map(c => c.season), counts, curve };
  }

  // players: sorted by ADP. Returns them in the order this league would take them.
  // Past the deepest the league has ever gone at a position, ADP decides, but
  // never ahead of the last one the history covers. A late first tight end can
  // just mean the best ones were kept, so no player goes more than a round later
  // than ADP has him.
  function order(players, lean) {
    const teams = lean.teams || 12, count = {};
    return players.map((p, i) => {
      const pos = position(p.pos), k = count[pos] || 0, c = lean.curve[pos];
      count[pos] = k + 1;
      const key = !c ? i + 1 : Math.min(i + 1 + teams, k < c.length ? c[k] : Math.max(c[c.length - 1], i + 1));
      return { p, key, i };
    }).sort((a, b) => a.key - b.key || a.i - b.i).map(x => x.p);
  }

  // How many of a position the past drafts had taken within their first n picks.
  const goneBy = (lean, pos, n) => (lean.curve[pos] || []).filter(x => x <= n).length;

  root.DraftLean = { build, order, goneBy };
})(globalThis);
