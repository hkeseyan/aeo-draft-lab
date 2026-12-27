import assert from 'node:assert/strict';
import worker from '../worker.js';

const kv = {
  async get(key, options) {
    if (key !== 'yahooAuth:default') return null;
    const value = { access_token: 'test-token', expires_at: Date.now() + 600000 };
    return options?.type === 'json' ? value : JSON.stringify(value);
  },
  async put() {}
};
const oldFetch = globalThis.fetch;

// Batch call succeeds with full per-category stats for every team.
globalThis.fetch = async (input) => {
  const url = String(input);
  if (url.includes('/league/466.l.777/teams/stats')) return new Response(JSON.stringify({
    fantasy_content: { league: [{ league_key: '466.l.777' }, { teams: { count: 2,
      0: { team: [[{ team_key: '466.l.777.t.1' }, { name: 'Ball Don\u2019t Lie' }, { is_owned_by_current_login: 1 }],
        { team_stats: { coverage_type: 'season', season: '2026', stats: { stat: [{ stat_id: '5', value: '46.8' }, { stat_id: '12', value: '1180' }] } } }] },
      1: { team: [[{ team_key: '466.l.777.t.2' }, { name: 'It\u2019s Always Sunny' }],
        { team_stats: { stats: { stat: [{ stat_id: '5', value: '44.1' }, { stat_id: '12', value: '1050' }] } } }] }
    } }] }
  }));
  throw new Error(`Unexpected Yahoo request: ${url}`);
};
try {
  const res = await worker.fetch(new Request('https://draft.test/api/yahoo/roto-team-stats?key=466.l.777'), { MOCKS: kv }, {});
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.mode, 'batch');
  assert.equal(data.teams.length, 2);
  const mine = data.teams.find((t) => t.mine);
  assert.equal(mine.team_key, '466.l.777.t.1');
  assert.equal(mine.name, 'Ball Don\u2019t Lie');
  // Every stat_id/value pair survives distinctly - no overwrite across the stat array.
  assert.deepEqual(mine.stats, [{ stat_id: '5', value: '46.8' }, { stat_id: '12', value: '1180' }]);
  assert.deepEqual(data.teams[1].stats, [{ stat_id: '5', value: '44.1' }, { stat_id: '12', value: '1050' }]);
  assert.ok(data.raw, 'raw batch response is returned verbatim for inspection');
} finally {
  globalThis.fetch = oldFetch;
}

// Batch call 404s (undocumented endpoint not available for this league) - falls back
// to one call per team using the team list, matching the existing settings-route pattern.
globalThis.fetch = async (input) => {
  const url = String(input);
  if (url.includes('/league/999.l.5/teams/stats')) return new Response('Not Found', { status: 404 });
  if (url.includes('/league/999.l.5/teams')) return new Response(JSON.stringify({
    fantasy_content: { league: [{ league_key: '999.l.5' }, { teams: { count: 2,
      0: { team: [[{ team_key: '999.l.5.t.1' }, { name: 'Hovo' }, { is_owned_by_current_login: 1 }]] },
      1: { team: [[{ team_key: '999.l.5.t.2' }, { name: 'Rival' }]] }
    } }] }
  }));
  if (url.includes('/team/999.l.5.t.1/stats')) return new Response(JSON.stringify({
    fantasy_content: { team: [[{ team_key: '999.l.5.t.1' }, { name: 'Hovo' }, { is_owned_by_current_login: 1 }],
      { team_stats: { stats: { stat: [{ stat_id: '9004003', value: '0.512' }] } } }] }
  }));
  if (url.includes('/team/999.l.5.t.2/stats')) return new Response(JSON.stringify({
    fantasy_content: { team: [[{ team_key: '999.l.5.t.2' }, { name: 'Rival' }],
      { team_stats: { stats: { stat: [{ stat_id: '9004003', value: '0.480' }] } } }] }
  }));
  throw new Error(`Unexpected Yahoo request: ${url}`);
};
try {
  const res = await worker.fetch(new Request('https://draft.test/api/yahoo/roto-team-stats?key=999.l.5'), { MOCKS: kv }, {});
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.mode, 'per-team');
  assert.equal(data.teams.length, 2);
  assert.deepEqual(data.teams[0].stats, [{ stat_id: '9004003', value: '0.512' }]);
  assert.equal(data.teams[0].mine, true);
  assert.deepEqual(data.teams[1].stats, [{ stat_id: '9004003', value: '0.480' }]);
  assert.ok(data.rawByTeam['999.l.5.t.1'], 'per-team raw responses are returned for inspection');
} finally {
  globalThis.fetch = oldFetch;
}

// Invalid league key and missing Yahoo connection are both rejected cleanly.
globalThis.fetch = async () => { throw new Error('should not be called'); };
try {
  let res = await worker.fetch(new Request('https://draft.test/api/yahoo/roto-team-stats?key=not-a-key'), { MOCKS: kv }, {});
  assert.equal(res.status, 400);
  res = await worker.fetch(new Request('https://draft.test/api/yahoo/roto-team-stats?key=466.l.777'), { MOCKS: { async get() { return null; }, async put() {} } }, {});
  assert.equal(res.status, 401);
} finally {
  globalThis.fetch = oldFetch;
}

console.log('Yahoo live team-stats diagnostic route: batch success, per-team fallback, and error-path tests passed.');
