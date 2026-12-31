// How a league really drafts, learned from its own past drafts, for the "Goes"
// round. Only the mix of positions is learned: players of one position keep the
// order they were given in (ADP).
(function (root) {
  const position = p => (p === 'DEF' ? 'DST' : p);
  // ADP places up to which a pick counts as early, then middle; in rounds.
  const BAND_ROUNDS = [4, 9];
  const bandOf = (place, teams) => (place <= BAND_ROUNDS[0] * teams ? 'early' : place <= BAND_ROUNDS[1] * teams ? 'mid' : 'late');
  const median = list => {
    const s = list.slice().sort((a, b) => a - b), m = s.length >> 1;
    return Math.round(100 * (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2)) / 100;
  };

  // How early or late the league takes each position against that season's ADP:
  // its place among the players drafted divided by his ADP place among them
  // (0.8 = a fifth earlier). Kept players are in neither list, so a season that
  // kept the best tight ends does not make the league look uninterested in them.
  function factorsFrom(open, teams) {
    const ratios = {};
    open.forEach(list => {
      const known = list.filter(p => p.adp > 0);
      const expected = new Map(known.slice().sort((a, b) => a.adp - b.adp).map((p, i) => [p, i + 1]));
      known.forEach((p, i) => {
        const pos = position(p.pos);
        if (!pos) return;
        const r = (ratios[pos] = ratios[pos] || { all: [], early: [], mid: [], late: [] });
        const ratio = (i + 1) / expected.get(p);
        r.all.push(ratio);
        r[bandOf(expected.get(p), teams)].push(ratio);
      });
    });
    const out = {};
    Object.keys(ratios).forEach(pos => {
      const r = ratios[pos], overall = median(r.all);
      // Too few picks in a band says little, so the position's overall figure stands.
      const of = band => (r[band].length >= 4 ? median(r[band]) : overall);
      out[pos] = { early: of('early'), mid: of('mid'), late: of('late') };
    });
    return out;
  }

  // seasons: [{season, teams, picks:[{pick, pos, keeper, adp?}]}], newest first.
  // Keeper picks are left out and the rest numbered 1, 2, 3…, because "Goes" also
  // fills only the picks keepers have not used. With ADP for those drafts the
  // league is measured against it (method 'adp'); without, by the pick at which
  // it took its 1st, 2nd, 3rd… of each position (curve).
  function build(seasons, teams) {
    const used = (seasons || []).filter(s => s.teams === teams && (s.picks || []).some(p => !p.keeper && p.pos));
    if (!used.length) return null;
    const open = used.map(s => s.picks.filter(p => !p.keeper).sort((a, b) => a.pick - b.pick));
    const taken = {};
    open.forEach(list => {
      const count = {};
      list.forEach((p, i) => {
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
    const counts = used.map((s, i) => ({ season: String(s.season), picks: s.picks.length, keepers: s.picks.filter(p => p.keeper).length, adp: open[i].filter(p => p.adp > 0).length }));
    const measured = counts.every((c, i) => c.adp >= 0.8 * open[i].length);
    return { teams, seasons: counts.map(c => c.season), counts, curve, ...(measured ? { method: 'adp', factors: factorsFrom(open, teams) } : {}) };
  }

  // players: sorted by ADP. Returns them in the order this league would take them.
  function order(players, lean) {
    const teams = lean.teams || 12, count = {}, last = {};
    return players.map((p, i) => {
      const pos = position(p.pos), place = i + 1;
      let key = place;
      if (lean.method === 'adp') {
        const f = lean.factors[pos];
        // Never ahead of a better player at his own position.
        if (f) key = last[pos] = Math.max(last[pos] || 0, place * f[bandOf(place, teams)]);
      } else {
        const k = count[pos] || 0, c = lean.curve[pos];
        count[pos] = k + 1;
        // Past the deepest the league has gone at a position, ADP decides. Without
        // ADP for those drafts we can't tell a habit from who happened to be kept,
        // so it moves a player at most two rounds early or one round late.
        if (c) key = Math.min(place + teams, Math.max(place - 2 * teams, k < c.length ? c[k] : Math.max(c[c.length - 1], place)));
      }
      return { p, key, i };
    }).sort((a, b) => a.key - b.key || a.i - b.i).map(x => x.p);
  }

  root.DraftLean = { build, order };
})(globalThis);
