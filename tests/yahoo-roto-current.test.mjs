import assert from 'node:assert/strict';
import worker from '../worker.js';
await import('../public/roto-forecast.js');
const RotoForecast = globalThis.RotoForecast;

// Real Game of Zones Dynasty (Yahoo league 478.l.98050) league/{key}/teams/stats
// and league/{key}/settings responses, captured 2026-12-24 via the admin
// diagnostic route and the existing "Compare settings" button. Used to verify
// the stat_id mapping and FG%/FT% ratio math reproduce Yahoo's own official
// roto points exactly - not just a plausible-looking synthetic fixture.
const teamsStatsRaw = {
  fantasy_content: { league: [{ league_key: '478.l.98050' }, { teams: {
    0: { team: [[{ team_key: '478.l.98050.t.1' }, { name: 'Ball Don\u2019t Lie' }, { is_owned_by_current_login: 1 }],
      { team_stats: { stats: [
        { stat: { stat_id: '9004003', value: '2140/4491' } }, { stat: { stat_id: '5', value: '.477' } },
        { stat: { stat_id: '9007006', value: '1105/1297' } }, { stat: { stat_id: '8', value: '.852' } },
        { stat: { stat_id: '10', value: '650' } }, { stat: { stat_id: '12', value: '6035' } },
        { stat: { stat_id: '15', value: '1916' } }, { stat: { stat_id: '16', value: '1473' } },
        { stat: { stat_id: '17', value: '353' } }, { stat: { stat_id: '18', value: '219' } }, { stat: { stat_id: '19', value: '744' } }
      ] }, team_points: { total: '39', stats: [
        { stat: { stat_id: '5', value: '4' } }, { stat: { stat_id: '8', value: '6' } }, { stat: { stat_id: '19', value: '5' } }
      ] } }] },
    1: { team: [[{ team_key: '478.l.98050.t.3' }, { name: 'It\u2019s Always Sunny in Philly' }],
      { team_stats: { stats: [
        { stat: { stat_id: '9004003', value: '2564/5291' } }, { stat: { stat_id: '5', value: '.485' } },
        { stat: { stat_id: '9007006', value: '1527/1917' } }, { stat: { stat_id: '8', value: '.797' } },
        { stat: { stat_id: '10', value: '575' } }, { stat: { stat_id: '12', value: '7230' } },
        { stat: { stat_id: '15', value: '2317' } }, { stat: { stat_id: '16', value: '1630' } },
        { stat: { stat_id: '17', value: '393' } }, { stat: { stat_id: '18', value: '282' } }, { stat: { stat_id: '19', value: '795' } }
      ] }, team_points: { total: '44' } }] },
    2: { team: [[{ team_key: '478.l.98050.t.4' }, { name: 'Aspire LLC' }],
      { team_stats: { stats: [
        { stat: { stat_id: '9004003', value: '2366/5081' } }, { stat: { stat_id: '5', value: '.466' } },
        { stat: { stat_id: '9007006', value: '1305/1603' } }, { stat: { stat_id: '8', value: '.814' } },
        { stat: { stat_id: '10', value: '615' } }, { stat: { stat_id: '12', value: '6652' } },
        { stat: { stat_id: '15', value: '2233' } }, { stat: { stat_id: '16', value: '1591' } },
        { stat: { stat_id: '17', value: '371' } }, { stat: { stat_id: '18', value: '175' } }, { stat: { stat_id: '19', value: '813' } }
      ] }, team_points: { total: '34' } }] },
    3: { team: [[{ team_key: '478.l.98050.t.5' }, { name: 'Xcho\u2019s Team' }],
      { team_stats: { stats: [
        { stat: { stat_id: '9004003', value: '2047/4605' } }, { stat: { stat_id: '5', value: '.445' } },
        { stat: { stat_id: '9007006', value: '1029/1301' } }, { stat: { stat_id: '8', value: '.791' } },
        { stat: { stat_id: '10', value: '722' } }, { stat: { stat_id: '12', value: '5845' } },
        { stat: { stat_id: '15', value: '1865' } }, { stat: { stat_id: '16', value: '1315' } },
        { stat: { stat_id: '17', value: '341' } }, { stat: { stat_id: '18', value: '203' } }, { stat: { stat_id: '19', value: '766' } }
      ] }, team_points: { total: '23' } }] },
    4: { team: [[{ team_key: '478.l.98050.t.6' }, { name: 'Jenna Jameson' }],
      { team_stats: { stats: [
        { stat: { stat_id: '9004003', value: '2010/4153' } }, { stat: { stat_id: '5', value: '.484' } },
        { stat: { stat_id: '9007006', value: '1066/1408' } }, { stat: { stat_id: '8', value: '.757' } },
        { stat: { stat_id: '10', value: '503' } }, { stat: { stat_id: '12', value: '5589' } },
        { stat: { stat_id: '15', value: '1907' } }, { stat: { stat_id: '16', value: '1337' } },
        { stat: { stat_id: '17', value: '299' } }, { stat: { stat_id: '18', value: '241' } }, { stat: { stat_id: '19', value: '643' } }
      ] }, team_points: { total: '24' } }] },
    5: { team: [[{ team_key: '478.l.98050.t.8' }, { name: 'MambaMentality' }],
      { team_stats: { stats: [
        { stat: { stat_id: '9004003', value: '2138/4597' } }, { stat: { stat_id: '5', value: '.465' } },
        { stat: { stat_id: '9007006', value: '1155/1414' } }, { stat: { stat_id: '8', value: '.817' } },
        { stat: { stat_id: '10', value: '595' } }, { stat: { stat_id: '12', value: '6026' } },
        { stat: { stat_id: '15', value: '1915' } }, { stat: { stat_id: '16', value: '1555' } },
        { stat: { stat_id: '17', value: '315' } }, { stat: { stat_id: '18', value: '192' } }, { stat: { stat_id: '19', value: '816' } }
      ] }, team_points: { total: '25' } }] },
    count: 6
  } }] }
};
const settingsRaw = {
  fantasy_content: { league: [{ league_key: '478.l.98050', name: 'Game of Zones Dynasty', num_teams: 6 }, { settings: [{
    draft_type: 'live', is_auction_draft: '1', scoring_type: 'roto', max_games_played: '82',
    stat_categories: { stats: [
      { stat: { stat_id: 9004003, display_name: 'FGM/A', is_only_display_stat: '1' } },
      { stat: { stat_id: 5, display_name: 'FG%' } },
      { stat: { stat_id: 9007006, display_name: 'FTM/A', is_only_display_stat: '1' } },
      { stat: { stat_id: 8, display_name: 'FT%' } },
      { stat: { stat_id: 10, display_name: '3PTM' } }, { stat: { stat_id: 12, display_name: 'PTS' } },
      { stat: { stat_id: 15, display_name: 'REB' } }, { stat: { stat_id: 16, display_name: 'AST' } },
      { stat: { stat_id: 17, display_name: 'ST' } }, { stat: { stat_id: 18, display_name: 'BLK' } },
      { stat: { stat_id: 19, display_name: 'TO' } }
    ] }
  }] }] }
};

const kv = {
  async get(key, options) {
    if (key === 'league:fixture-goz') return { id: 'fixture-goz', sport: 'nba', platform: 'yahoo', scoringMode: 'roto', name: 'Game of Zones', yahooLeagueKey: '478.l.98050' };
    if (key !== 'yahooAuth:default') return null;
    const value = { access_token: 'test-token', expires_at: Date.now() + 600000 };
    return options?.type === 'json' ? value : JSON.stringify(value);
  },
  puts: {},
  async put(key, value) { this.puts[key] = value; }
};
const oldFetch = globalThis.fetch;

// The real, confirmed-working batch call: settings (for the stat_id map) + one
// combined teams/stats call. Verifies FG%/FT% are computed as the team's season
// aggregate ratio (never the bare Yahoo percentage), team_points is never mixed
// into the extracted values, and the result is cached under this league's key.
globalThis.fetch = async (input) => {
  const url = String(input);
  if (url.includes('/league/478.l.98050/settings')) return new Response(JSON.stringify(settingsRaw));
  if (url.includes('/league/478.l.98050/teams/stats')) return new Response(JSON.stringify(teamsStatsRaw));
  throw new Error(`Unexpected Yahoo request: ${url}`);
};
try {
  const res = await worker.fetch(new Request('https://draft.test/api/yahoo/roto-current?league=fixture-goz'), { MOCKS: kv }, {});
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.teams.length, 6);
  const mine = data.teams.find((t) => t.mine);
  assert.equal(mine.id, '478.l.98050.t.1');
  assert.ok(Math.abs(mine.values['FG%'] - 2140 / 4491) < 1e-9, 'FG% is the season aggregate ratio, not the bare .477');
  assert.ok(Math.abs(mine.values['FT%'] - 1105 / 1297) < 1e-9);
  assert.equal(mine.values['3PM'], 650);
  assert.equal(mine.values.PTS, 6035);
  assert.equal(mine.values.TO, 744);
  assert.equal(Object.keys(mine.values).length, 9, 'exactly the 9 scored categories - no leaked GP/FGM-FGA/team_points fields');
  assert.ok(kv.puts['rotoCurrent:fixture-goz'], 'result is cached under the league id');

  // The whole point of this feature: feeding these raw totals through the
  // existing, already-tested RotoForecast.standings() reproduces Yahoo's own
  // official roto points (team_points.total) for every team, exactly.
  const categories = [
    { key: 'FG%', lowerBetter: false }, { key: 'FT%', lowerBetter: false }, { key: '3PM', lowerBetter: false },
    { key: 'PTS', lowerBetter: false }, { key: 'REB', lowerBetter: false }, { key: 'AST', lowerBetter: false },
    { key: 'STL', lowerBetter: false }, { key: 'BLK', lowerBetter: false }, { key: 'TO', lowerBetter: true }
  ];
  const standings = RotoForecast.standings(data.teams, categories);
  const expected = { '478.l.98050.t.1': 39, '478.l.98050.t.3': 44, '478.l.98050.t.4': 34, '478.l.98050.t.5': 23, '478.l.98050.t.6': 24, '478.l.98050.t.8': 25 };
  standings.forEach((t) => assert.ok(Math.abs(t.points - expected[t.id]) < 1e-9, `${t.name}: got ${t.points}, Yahoo says ${expected[t.id]}`));
} finally {
  globalThis.fetch = oldFetch;
}

// Batch call fails - falls back to settings + per-team calls, same as the
// diagnostic route's fallback, reusing the same team list + per-team pattern.
globalThis.fetch = async (input) => {
  const url = String(input);
  if (url.includes('/league/999.l.5/settings')) return new Response(JSON.stringify({
    fantasy_content: { league: [{ league_key: '999.l.5' }, { settings: [{ scoring_type: 'roto', stat_categories: { stats: [
      { stat: { stat_id: 12, display_name: 'PTS' } }
    ] } }] }] }
  }));
  if (url.includes('/league/999.l.5/teams/stats')) return new Response('Not Found', { status: 404 });
  if (url.includes('/league/999.l.5/teams')) return new Response(JSON.stringify({
    fantasy_content: { league: [{ league_key: '999.l.5' }, { teams: { count: 1,
      0: { team: [[{ team_key: '999.l.5.t.1' }, { name: 'Solo' }, { is_owned_by_current_login: 1 }]] }
    } }] }
  }));
  if (url.includes('/team/999.l.5.t.1/stats')) return new Response(JSON.stringify({
    fantasy_content: { team: [[{ team_key: '999.l.5.t.1' }], { team_stats: { stats: [{ stat: { stat_id: '12', value: '1000' } }] } }] }
  }));
  throw new Error(`Unexpected Yahoo request: ${url}`);
};
try {
  const res = await worker.fetch(new Request('https://draft.test/api/yahoo/roto-current?league=999.l.5&key=999.l.5'), { MOCKS: kv }, {});
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.teams.length, 1);
  assert.equal(data.teams[0].values.PTS, 1000);
} finally {
  globalThis.fetch = oldFetch;
}

// Public cached read: 404 until a sync has run, 200 with the cached payload after.
const emptyKv = { async get() { return null; }, async put() {} };
let res = await worker.fetch(new Request('https://draft.test/api/roto-current?league=fixture-goz'), { MOCKS: emptyKv }, {});
assert.equal(res.status, 404);
const cachedKv = { async get(key) { return key === 'rotoCurrent:fixture-goz' ? { teams: [{ id: 'x', values: { PTS: 1 } }] } : null; }, async put() {} };
res = await worker.fetch(new Request('https://draft.test/api/roto-current?league=fixture-goz'), { MOCKS: cachedKv }, {});
assert.equal(res.status, 200);
assert.equal((await res.json()).teams.length, 1);

console.log('Yahoo live roto-current standings: real Game of Zones data, stat_id mapping, FG%/FT% ratio math, fallback and public cache tests passed.');
