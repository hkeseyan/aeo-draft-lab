// Read-only Sleeper draft normalization. Output matches the snapshot shape the
// Draft Room's live sync already consumes from Yahoo (see public/live-draft-sync.js):
//   { teams:[{key,name,slot,mine:false}], results:[{pick,round,name,pos,teamKey,playerKey,keeper,cost:null}] }
// Sleeper has no login, so `mine` is always false; the client maps "me" by owner name.

// Pick the draft to follow: an explicit id, else one that is in progress, else the newest.
export function chooseSleeperDraft(drafts, wantedId) {
  if (!Array.isArray(drafts) || !drafts.length) return null;
  if (wantedId) return drafts.find((d) => String(d.draft_id) === String(wantedId)) || null;
  return drafts.find((d) => d.status === 'drafting') || drafts[0];
}

export function normalizeSleeperDraft(draft, picks, rosters = [], users = [], tradedPicks = []) {
  const userById = new Map((users || []).map((u) => [String(u.user_id), u]));
  const slotByRoster = new Map(Object.entries((draft && draft.slot_to_roster_id) || {}).map(([slot, r]) => [String(r), Number(slot)]));
  const teams = (rosters || []).map((r) => {
    const u = userById.get(String(r.owner_id)) || {};
    const name = (u.metadata && u.metadata.team_name) || u.display_name || u.username || `Roster ${r.roster_id}`;
    return { key: String(r.roster_id), name, owner: u.display_name || u.username || '', slot: slotByRoster.get(String(r.roster_id)) ?? null, mine: false };
  });
  const results = (picks || [])
    .filter((p) => p && p.pick_no && p.player_id)
    .map((p) => {
      const m = p.metadata || {};
      const name = [m.first_name, m.last_name].filter(Boolean).join(' ').trim();
      return {
        pick: Number(p.pick_no),
        round: Number(p.round) || null,
        name,
        pos: m.position || '',
        team: m.team || '',
        // roster_id is the pick's *current* owner (so traded picks are right); draft_slot is only the board column.
        teamKey: p.roster_id != null && p.roster_id !== '' ? String(p.roster_id) : '',
        playerKey: String(p.player_id),
        keeper: !!p.is_keeper,
        cost: null,
      };
    })
    .sort((a, b) => a.pick - b.pick);
  // Picks traded before/during the draft. `roster_id` is the ORIGINAL owner (which board column the pick
  // sits in), `owner_id` the current holder; both are roster ids. The client turns (round, originalSlot) into
  // an overall pick number with its own board maths, so reversal rounds etc. stay in one place.
  const season = draft && draft.season != null ? String(draft.season) : null;
  const traded = (Array.isArray(tradedPicks) ? tradedPicks : [])
    .filter((t) => t && t.round && t.owner_id != null && (season == null || t.season == null || String(t.season) === season))
    .map((t) => ({
      round: Number(t.round),
      originalKey: String(t.roster_id),
      originalSlot: slotByRoster.get(String(t.roster_id)) ?? null,
      ownerKey: String(t.owner_id),
    }));
  return {
    source: 'Sleeper live draft',
    fetchedAt: new Date().toISOString(),
    draftId: draft ? String(draft.draft_id) : null,
    draftType: draft ? draft.type : null,
    status: draft ? draft.status : null,
    teams,
    results,
    tradedPicks: traded,
    count: results.length,
  };
}
