import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import worker from '../worker.js';
import {
  HASHTAG_MODES,
  extractHashtagUpdatedAt,
  hashtagRosKey,
  parseNbaHashtag,
  sanitizeHashtagRow,
  validateHashtagSnapshot,
} from '../hashtag-parser.js';

function makeKv() {
  const store = new Map();
  return {
    store,
    async get(key, opts) {
      if (!store.has(key)) return null;
      const val = store.get(key);
      return opts && opts.type === 'json' ? JSON.parse(val) : val;
    },
    async put(key, val) { store.set(key, String(val)); },
    async delete(key) { store.delete(key); },
  };
}

const sampleHtml = `
<div>Updated: 27 December 2026 by <a href="https://twitter.com/josephmamone">Joseph Mamone</a></div>
<table>
<tr>
  <td>1</td>
  <td><a id="ctl00_ContentPlaceHolder1_GridView1_HyperLink1_0" href="/p/1">Nikola Jokic</a></td>
  <td>1.0</td><td>C</td><td>DEN</td><td>70</td><td>35.0</td>
  <td>0.571 (10.0/17.5)</td><td>0.820 (5.0/6.1)</td>
  <td>2.0</td><td>28.0</td><td>12.0</td><td>10.0</td><td>1.5</td><td>0.8</td><td>3.2</td><td>9.5</td>
</tr>
<tr>
  <td>2</td>
  <td><a id="ctl00_ContentPlaceHolder1_GridView1_HyperLink1_1" href="/p/2">Shai Gilgeous-Alexander</a></td>
  <td>4.0</td><td>PG,SG</td><td>OKC</td><td>74</td><td>34.0</td>
  <td>0.530 (10.6/20.0)</td><td>0.880 (8.8/10.0)</td>
  <td>1.8</td><td>31.0</td><td>5.0</td><td>6.0</td><td>1.8</td><td>0.9</td><td>2.2</td><td>8.8</td>
</tr>
</table>`;

// 1. Shared HTML parser & update-date extraction.
assert.equal(extractHashtagUpdatedAt(sampleHtml), '27 December 2026');
const parsed = parseNbaHashtag(sampleHtml);
assert.equal(parsed.length, 2);
assert.equal(parsed[0].name, 'Nikola Jokic');
assert.equal(parsed[0].pos, 'C');
assert.equal(parsed[0].pts, 1960);
assert.equal(parsed[0].fgm, 700);
assert.equal(parsed[1].pos, 'PG/SG');
assert.equal(parsed[1].gp, 74);

// 2. Strict sanitizer drops unknown/credential-like fields.
const clean = sanitizeHashtagRow({ ...parsed[0], cookie: 'secret', email: 'x@y.com' });
assert.equal('cookie' in clean, false);
assert.equal('email' in clean, false);
assert.equal(clean.name, 'Nikola Jokic');

// 3. Validation checks.
assert.ok(validateHashtagSnapshot({ mode: 'invalid', rows: parsed }).error);
assert.ok(validateHashtagSnapshot({ mode: 'ros', rows: [] }).error);
const valid = validateHashtagSnapshot({ mode: 'blend14', sourceUpdatedAt: '27 December 2026', rows: parsed }, '2026-12-27T06:00:00Z');
assert.equal(valid.snapshot.mode, 'blend14');
assert.equal(valid.snapshot.source, 'hashtag-plus-personal');
assert.equal(valid.snapshot.count, 2);

// 4. Worker routes enforce admin-only access, no-store, no wildcard CORS.
const kv = makeKv();
const env = { MOCKS: kv, HASHTAG_SYNC_TOKEN: 'sync-secret', ACCOUNTS_ENABLED: 'true', GOOGLE_CLIENT_ID: 'x', GOOGLE_CLIENT_SECRET: 'y', SESSION_SECRET: 's', ADMIN_EMAILS: 'admin@example.com' };
const call = (method, pathAndQuery, { token, body } = {}) => worker.fetch(
  new Request(`https://example.test${pathAndQuery}`, {
    method,
    headers: {
      ...(token ? { 'x-sync-token': token } : {}),
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  }),
  env,
);

// Unauthenticated / non-admin must be rejected on PUT, GET, and DELETE.
assert.equal((await call('PUT', '/api/nba/ros-projections', { body: { mode: 'ros', rows: parsed } })).status, 403);
assert.equal((await call('GET', '/api/nba/ros-projections')).status, 403);
assert.equal((await call('GET', '/api/nba/ros-projections?mode=ros')).status, 403);
assert.equal((await call('DELETE', '/api/nba/ros-projections?mode=ros')).status, 403);

// Admin PUT validates mode and stores sanitized rows privately.
const badMode = await call('PUT', '/api/nba/ros-projections', { token: 'sync-secret', body: { mode: 'bad', rows: parsed } });
assert.equal(badMode.status, 400);

const putRes = await call('PUT', '/api/nba/ros-projections', {
  token: 'sync-secret',
  body: { mode: 'blend14', sourceUpdatedAt: '27 December 2026', rows: [{ ...parsed[0], sessionCookie: 'leaked' }, parsed[1]] },
});
assert.equal(putRes.status, 200);
assert.equal(putRes.headers.get('Cache-Control'), 'no-store');
assert.equal(putRes.headers.get('Access-Control-Allow-Origin'), null, 'private endpoint must not emit wildcard CORS');
const stored = await kv.get(hashtagRosKey('blend14'), { type: 'json' });
assert.equal('sessionCookie' in stored.rows[0], false);
assert.equal(stored.source, 'hashtag-plus-personal');

// Admin GET summary & mode fetch.
const summaryRes = await call('GET', '/api/nba/ros-projections', { token: 'sync-secret' });
assert.equal(summaryRes.status, 200);
const summary = await summaryRes.json();
assert.equal(summary.modes.length, HASHTAG_MODES.length);
assert.equal(summary.modes.find((m) => m.mode === 'blend14').count, 2);

const modeRes = await call('GET', '/api/nba/ros-projections?mode=blend14', { token: 'sync-secret' });
assert.equal(modeRes.status, 200);
assert.equal((await modeRes.json()).rows.length, 2);
assert.equal((await call('GET', '/api/nba/ros-projections?mode=stream7', { token: 'sync-secret' })).status, 404);

// Admin DELETE clears cleanly.
assert.equal((await call('DELETE', '/api/nba/ros-projections?mode=all', { token: 'sync-secret' })).status, 200);
assert.equal(await kv.get(hashtagRosKey('blend14')), null);

// 5. Local Mac mini CLI --dry-run works offline.
const tmp = path.join(os.tmpdir(), `hashtag-fixture-${Date.now()}.html`);
fs.writeFileSync(tmp, sampleHtml);
try {
  const out = execFileSync(process.execPath, ['scripts/sync-hashtag-plus.mjs', '--html', tmp, '--mode', 'blend14', '--dry-run'], {
    cwd: path.resolve(path.dirname(new URL(import.meta.url).pathname), '..'),
    encoding: 'utf8',
  });
  const parsedOut = JSON.parse(out);
  assert.equal(parsedOut.dryRun, true);
  assert.equal(parsedOut.count, 2);
  assert.equal(parsedOut.mode, 'blend14');
  assert.equal(parsedOut.sourceUpdatedAt, '27 December 2026');
} finally {
  fs.unlinkSync(tmp);
}

console.log('Hashtag+ private sync: shared parser, strict sanitization, admin-only routes, no-store/no-CORS, KV lifecycle and CLI dry-run passed.');
