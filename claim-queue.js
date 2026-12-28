// Shared-drop fallback claim validator & waiver-lockout date filter (pure, zero I/O).
// Covers REQ-18 (ranked alternative claims sharing one drop represent ONE
// intended replacement) and REQ-30 (games before waiver-clear/effective date
// cannot count toward a candidate's immediate usable starts).

export function effectiveUsableDates(scheduledDates = [], clearDate = null, windowEnd = null) {
  const dates = Array.isArray(scheduledDates) ? scheduledDates.slice().sort() : [];
  return dates.filter((d) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(d || ''))) return false;
    if (clearDate && d < clearDate) return false;
    if (windowEnd && d > windowEnd) return false;
    return true;
  });
}

// Validate an ordered waiver claim queue:
// - Claims sharing the same `dropPlayer` count as ONE intended pickup group.
// - Claims with no `dropPlayer` (empty roster slot) each count as 1 pickup.
// - Flags duplicate adds, exceeding `remainingPickups`, and protected drops.
export function validateClaimQueue(
  claims = [],
  { remainingPickups = Infinity, protectedPlayers = [], hasEmptySlot = false } = {}
) {
  const list = Array.isArray(claims) ? claims : [];
  const protectedSet = new Set(protectedPlayers.map((n) => String(n || '').trim().toLowerCase()).filter(Boolean));
  const seenAdds = new Set();
  const dropGroups = new Map();
  let emptySlotClaims = 0;
  const errors = [];
  const warnings = [];

  for (let i = 0; i < list.length; i += 1) {
    const c = list[i] || {};
    const priority = c.priority ?? i + 1;
    const addName = String(c.addPlayer || '').trim();
    const dropName = String(c.dropPlayer || '').trim();
    if (!addName) {
      errors.push({ code: 'missing_add', priority, message: `Claim #${priority} is missing addPlayer.` });
      continue;
    }
    const addKey = addName.toLowerCase();
    if (seenAdds.has(addKey)) {
      warnings.push({ code: 'duplicate_add', priority, addPlayer: addName, message: `${addName} appears more than once in the queue.` });
    }
    seenAdds.add(addKey);

    if (dropName) {
      const dropKey = dropName.toLowerCase();
      if (protectedSet.has(dropKey)) {
        warnings.push({ code: 'protected_drop', priority, dropPlayer: dropName, message: `Claim #${priority} drops protected player ${dropName}.` });
      }
      const group = dropGroups.get(dropKey) || { dropPlayer: dropName, alternatives: [] };
      group.alternatives.push({ priority, addPlayer: addName, bid: c.bid ?? null });
      dropGroups.set(dropKey, group);
    } else {
      emptySlotClaims += 1;
      if (!hasEmptySlot) {
        errors.push({ code: 'missing_drop', priority, addPlayer: addName, message: `Claim #${priority} (${addName}) has no dropPlayer and no empty roster slot is flagged.` });
      }
    }
  }

  const maxAcquisitions = dropGroups.size + emptySlotClaims;
  if (Number.isFinite(remainingPickups) && maxAcquisitions > remainingPickups) {
    errors.push({
      code: 'exceeds_pickup_cap',
      maxAcquisitions,
      remainingPickups,
      message: `Queue could consume ${maxAcquisitions} pickup(s), exceeding remaining weekly limit (${remainingPickups}).`,
    });
  }

  return {
    ok: errors.length === 0,
    totalClaims: list.length,
    uniqueReplacements: dropGroups.size,
    emptySlotClaims,
    maxAcquisitions,
    remainingPickups: Number.isFinite(remainingPickups) ? remainingPickups : null,
    sharedDropGroups: [...dropGroups.values()],
    errors,
    warnings,
  };
}
