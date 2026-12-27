import assert from 'node:assert/strict';
import worker from '../worker.js';
import {
  detectOpinionTriggers,
  opinionsKey,
  upsertOpinion,
} from '../player-opinions.js';
import { BRIEF_INDEX_KEY, briefKey } from '../daily-briefing.js';

const NOW = Date.parse('2026-12-27T10:00:00Z');

// 1. Versioned player opinions preserve history and separate scope/teamContext.
const v1 = upsertOpinion(
  null,
  {
    sport: 'nfl',
    player: 'Malik Willis',
    scope: 'dynasty',
    teamContext: 'rebuilding',
    stance: 'target',
    confidence: 'medium',
    reasoning: 'Rushing upside and youth over steady veterans.',
  },
  NOW
);
assert.equal(v1.entry.version, 1);
assert.equal(v1.entry.excluded, false);
assert.equal(v1.entry.history.length, 0);

const v2 = upsertOpinion(
  v1.doc,
  {
    player: 'Malik Willis',
    scope: 'dynasty',
    teamContext: 'rebuilding',
    stance: 'like',
    confidence: 'high',
    reasoning: 'Confirmed starting opportunity and strong rushing floor.',
  },
  NOW + 60_000
);
assert.equal(v2.entry.version, 2);
assert.equal(v2.entry.history.length, 1);
assert.equal(v2.entry.history[0].stance, 'target');
assert.equal(v2.entry.history[0].confidence, 'medium');

// Excluded player stays a reviewable hypothesis (not immutable!).
const excluded = upsertOpinion(
  v2.doc,
  {
    player: 'Backup TE',
    scope: 'dynasty',
    teamContext: 'rebuilding',
    stance: 'exclude',
    confidence: 'low',
    reasoning: 'Stuck behind clear starter.',
  },
  NOW + 120_000
);
assert.equal(excluded.entry.excluded, true);

// Reject invalid stance cleanly.
assert.throws(
  () => upsertOpinion(excluded.doc, { player: 'X', stance: 'bogus', reasoning: 'test' }),
  /Invalid stance/
);

// 2. Catalyst reassessment triggers surface even for excluded players and filter tiny rank noise.
const trig = detectOpinionTriggers(
  excluded.doc,
  [
    { player: 'Backup TE', type: 'injury', summary: 'Starter suffered multi-week injury; Backup TE promoted to TE1.', source: 'team report' },
    { player: 'Malik Willis', type: 'rank_divergence', rankDelta: 3, summary: 'Tiny 3-spot wiggle.' },
    { player: 'Malik Willis', type: 'rank_divergence', internalVsConsensusDelta: 22, summary: 'Large divergence vs. consensus.' },
  ],
  { rankDeltaThreshold: 15, now: NOW + 180_000 }
);
assert.equal(trig.count, 2, 'tiny 3-spot noise skipped; excluded player injury and 22-spot divergence both surfaced');
const exclTrig = trig.triggers.find((t) => t.player === 'Backup TE');
assert.equal(exclTrig.wasExcluded, true);
assert.equal(exclTrig.proposedAction, 'review_opinion');
assert.match(exclTrig.note, /excluded/i);

// Original opinion doc is never auto-mutated by trigger detection.
assert.equal(excluded.doc.records[exclTrig.opinionKey].excluded, true);

// 3. Worker route integration: /api/opinions, /api/opinions/review-triggers, and /api/inseason/briefings*.
function makeKv(initial = {}) {
  const store = new Map(Object.entries(initial).map(([k, v]) => [k, JSON.stringify(v)]));
  let puts = 0;
  return {
    get puts() { return puts; },
    async get(k, opts) {
      if (!store.has(k)) return null;
      const raw = store.get(k);
      return opts?.type === 'json' ? JSON.parse(raw) : raw;
    },
    async put(k, v) { puts += 1; store.set(k, v); },
    async delete(k) { store.delete(k); },
    async list({ prefix = '' } = {}) {
      return { keys: [...store.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })) };
    },
  };
}

const kv = makeKv();
const env = { MOCKS: kv, AUTH_TOKEN: 'secret' };
const auth = { 'x-auth-token': 'secret' };

// Auth gates enforced.
assert.equal((await worker.fetch(new Request('https://example.test/api/opinions?sport=nba'), env)).status, 401);
assert.equal((await worker.fetch(new Request('https://example.test/api/inseason/briefings'), env)).status, 401);

// Save and retrieve a versioned opinion.
const postOp = await worker.fetch(
  new Request('https://example.test/api/opinions?sport=nba', {
    method: 'POST',
    headers: { ...auth, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      player: 'Derik Queen',
      scope: 'redraft',
      teamContext: 'contender',
      stance: 'like',
      confidence: 'medium',
      reasoning: 'High per-minute rebounding and assist upside.',
    }),
  }),
  env
);
assert.equal(postOp.status, 201);
const listOp = await worker.fetch(
  new Request('https://example.test/api/opinions?sport=nba', { headers: auth }),
  env
);
const opData = await listOp.json();
assert.equal(opData.count, 1);
assert.equal(opData.opinions[0].player, 'Derik Queen');
assert.ok(await kv.get(opinionsKey('nba'), { type: 'json' }));

// Trigger endpoint surfaces reviewable exception.
const trigRes = await worker.fetch(
  new Request('https://example.test/api/opinions/review-triggers?sport=nba', {
    method: 'POST',
    headers: { ...auth, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      catalysts: [{ player: 'Derik Queen', type: 'role_change', summary: 'Moved into starting lineup.' }],
    }),
  }),
  env
);
assert.equal(trigRes.status, 200);
const trigBody = await trigRes.json();
assert.equal(trigBody.count, 1);

// Daily briefing persistence: save once, skip unchanged write on repeat save.
const save1Res = await worker.fetch(
  new Request('https://example.test/api/inseason/briefings/save', { method: 'POST', headers: auth }),
  env
);
assert.equal(save1Res.status, 200);
const save1 = await save1Res.json();
assert.equal(save1.written, true);
assert.match(save1.date, /^\d{4}-\d{2}-\d{2}$/);
const putsAfterSave1 = kv.puts;

const save2Res = await worker.fetch(
  new Request('https://example.test/api/inseason/briefings/save', { method: 'POST', headers: auth }),
  env
);
const save2 = await save2Res.json();
assert.equal(save2.written, false, 'unchanged daily briefing skips KV put');
assert.equal(kv.puts, putsAfterSave1);

// List & fetch saved briefing by date + validation errors.
const listBr = await (await worker.fetch(new Request('https://example.test/api/inseason/briefings', { headers: auth }), env)).json();
assert.equal(listBr.count, 1);
assert.equal(listBr.entries[0].date, save1.date);
assert.ok(await kv.get(briefKey(save1.date), { type: 'json' }));
assert.ok(await kv.get(BRIEF_INDEX_KEY, { type: 'json' }));

const byDate = await worker.fetch(new Request(`https://example.test/api/inseason/briefings?date=${save1.date}`, { headers: auth }), env);
assert.equal(byDate.status, 200);
assert.equal((await byDate.json()).date, save1.date);

assert.equal((await worker.fetch(new Request('https://example.test/api/inseason/briefings?date=not-a-date', { headers: auth }), env)).status, 400);
assert.equal((await worker.fetch(new Request('https://example.test/api/inseason/briefings?date=2025-01-01', { headers: auth }), env)).status, 404);

console.log('Versioned player opinions, catalyst reassessment triggers, and scheduled brief:<date> persistence passed.');
