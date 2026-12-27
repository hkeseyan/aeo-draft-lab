import assert from 'node:assert/strict';
import worker from '../worker.js';

const kv = {
  async get(key, options) {
    if (key !== 'yahooAuth:default') return null;
    const value = { access_token: 'test-token', expires_at: Date.now() + 600000 };
    return options?.type === 'json' ? value : JSON.stringify(value);
  },
  async put() {},
  async delete() {}
};
const oldFetch = globalThis.fetch;
const player = (key, name, pos, team) => ({ player: [[{ player_key: key }, { name: { full: name } }, { display_position: pos }, { editorial_team_abbr: team }]] });
globalThis.fetch = async input => {
  const url = String(input);
  if (url.includes('/team/461.l.55.t.1/roster')) return new Response(JSON.stringify({ fantasy_content: { team: [{ team_key: '461.l.55.t.1' }, { roster: { 0: { players: { 0: player('461.p.1', 'Seattle', 'DEF', 'Sea'), count: 1 } } } }] } }));
  if (url.includes('/league/461.l.55/teams')) return new Response(JSON.stringify({ fantasy_content: { league: [{ league_key: '461.l.55' }, { teams: { 0: { team: [[{ team_key: '461.l.55.t.1' }, { name: 'First Team' }, { is_owned_by_current_login: 1 }]] }, count: 1 } }] } }));
  return new Response('unexpected ' + url, { status: 404 });
};
const env = { MOCKS: kv };
const get = path => worker.fetch(new Request('http://localhost' + path), env, { waitUntil() {} });

const res = await get('/api/yahoo/league-rosters?key=461.l.55');
assert.equal(res.status, 200);
const { teams } = await res.json();
assert.equal(teams.length, 1);
assert.deepEqual([teams[0].name, teams[0].mine, teams[0].players.map(p => [p.name, p.pos, p.team])], ['First Team', true, [['Seattle', 'DEF', 'Sea']]]);
assert.equal((await get('/api/yahoo/league-rosters?key=nope')).status, 400);
globalThis.fetch = oldFetch;
console.log('yahoo NFL roster route: ok');
