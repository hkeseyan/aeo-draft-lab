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
// Keeper history walks back through renewed seasons, matching players by id.
const kept = (key) => new Response(JSON.stringify({ fantasy_content: { league: [{ league_key: 'x' }, { players: { 0: player(key, 'Kept Player', 'WR', 'Min'), count: 1 } }] } }));
globalThis.fetch = async input => {
  const url = String(input);
  const json = body => new Response(JSON.stringify(body));
  if (url.includes('/metadata')) return json({ fantasy_content: { league: [{ league_key: 'x', season: url.includes('470.l.9') ? '2026' : '2025', renew: url.includes('470.l.9') ? '461_8' : '' }] } });
  if (url.includes('/league/470.l.9/players;status=K')) return kept('470.p.2');
  if (url.includes('/league/461.l.8/players;status=K')) return kept('461.p.2');
  if (url.includes('/draftresults')) return json({ fantasy_content: { league: [{}, { draft_results: { 0: { draft_result: { pick: 1, round: 1, player_key: url.includes('461.l.8') ? '461.p.7' : '470.p.8', is_keeper: url.includes('461.l.8') ? '1' : '0' } }, count: 1 } }] } });
  return new Response('unexpected ' + url, { status: 404 });
};
const history = await (await get('/api/yahoo/keeper-history?key=470.l.9&seasons=3')).json();
assert.deepEqual(history.seasons.map(s => [s.key, s.season, s.keepers.sort()]), [['470.l.9', '2026', ['2']], ['461.l.8', '2025', ['2', '7']]]);
// Draft history is one season per call: position, ADP and keeper mark, no names.
let noAdp = false;
globalThis.fetch = async input => {
  const url = String(input);
  const json = body => new Response(JSON.stringify(body));
  if (url.includes('/metadata')) return json({ fantasy_content: { league: [{ league_key: '470.l.9', season: '2026', num_teams: 12, renew: '461_8' }] } });
  if (url.includes('/players;status=K')) return kept('470.p.2');
  if (url.includes('/draftresults')) return json({ fantasy_content: { league: [{}, { draft_results: { 0: { draft_result: { pick: 1, round: 1, player_key: '470.p.1' } }, 1: { draft_result: { pick: 2, round: 1, player_key: '470.p.2' } }, count: 2 } }] } });
  if (url.includes('/players;player_keys=470.p.1,470.p.2')) {
    if (url.includes('/draft_analysis') && noAdp) return new Response('no', { status: 400 });
    const one = player('470.p.1', 'One', 'QB', 'Buf'), two = player('470.p.2', 'Two', 'WR', 'Min');
    if (url.includes('/draft_analysis')) {
      one.player.push({ draft_analysis: [{ average_pick: '12.4' }, { preseason_average_pick: '10.5' }] });
      two.player.push({ draft_analysis: { average_pick: '-' } });
    }
    return json({ fantasy_content: { players: { 0: one, 1: two, count: 2 } } });
  }
  return new Response('unexpected ' + url, { status: 404 });
};
const drafted = await (await get('/api/yahoo/draft-history?key=470.l.9')).json();
assert.deepEqual(drafted, { key: '470.l.9', season: '2026', teams: 12, previous: '461.l.8', picks: [{ pick: 1, pos: 'QB', keeper: false, adp: 10.5 }, { pick: 2, pos: 'WR', keeper: true, adp: null }] });
// Yahoo refusing ADP still gives the positions.
noAdp = true;
const bare = await (await get('/api/yahoo/draft-history?key=470.l.9')).json();
assert.deepEqual(bare.picks.map(x => [x.pos, x.adp]), [['QB', null], ['WR', null]]);
assert.equal((await get('/api/yahoo/draft-history?key=nope')).status, 400);
globalThis.fetch = oldFetch;
console.log('yahoo NFL roster, keeper-history and draft-history routes: ok');
