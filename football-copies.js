// Dated copies of football league data. Each refresh overwrites the league
// snapshot, so these keep what it looked like for work after the season.

// metadata_updated_at is just the read time, so it would make every copy differ.
const stable = (rows) => rows.map(({ metadata_updated_at, ...row }) => row);

async function digest(value) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(value)));
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

// Returns the copy to save, or null when nothing Yahoo returned is new. A part
// that was not read live is null and never counts as a change.
export async function buildFootballCopy(profile, snapshot, transactions, lastHashes = {}, now = Date.now()) {
  const live = (part) => snapshot.freshness?.[part]?.current && snapshot.coverage?.[part] === 'yahoo';
  const parts = {
    roster: live('roster') ? stable(snapshot.roster) : null,
    available: live('available') ? stable(snapshot.available) : null,
    transactions: transactions || null
  };
  const hashes = { ...lastHashes };
  let changed = false;
  for (const [name, rows] of Object.entries(parts)) {
    if (!rows) continue;
    const hash = await digest(rows);
    if (hash !== lastHashes[name]) changed = true;
    hashes[name] = hash;
  }
  if (!changed) return null;
  return { hashes, copy: { leagueId: profile.id, leagueName: profile.name || 'League', savedAt: new Date(now).toISOString(), yahooReadAt: new Date(snapshot.sourceStatus.yahoo.syncedAt).toISOString(), myTeam: snapshot.myTeam, budgets: snapshot.budgets, ...parts } };
}
