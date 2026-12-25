// Drives the real scheduled refresh against a made-up Yahoo and Resend.
import worker from '../../worker.js';

export class MemoryKv {
  constructor(entries = {}) { this.data = new Map(Object.entries(entries).map(([k, v]) => [k, JSON.stringify(v)])); this.writes = []; }
  async get(key, options) { const v = this.data.get(key); return v == null ? null : options?.type === 'json' ? JSON.parse(v) : v; }
  async put(key, value) { this.writes.push(key); this.data.set(key, String(value)); }
  async delete(key) { this.data.delete(key); }
  async list({ prefix = '' } = {}) { return { keys: [...this.data.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })) }; }
  json(key) { return JSON.parse(this.data.get(key) ?? 'null'); }
}

const GAME = { nfl: '900', nhl: '901', nba: '902' };
// Same shape as Yahoo's JSON, including the is_keeper object whose own `status`
// overwrites the injury status in the flattened row.
export function player(id, name, { slot, status, note, eligible = ['WR'], display = 'WR', keeper = null } = {}) {
  return { player: [[
    { player_key: `p.${id}` }, { name: { full: name } }, ...(status ? [{ status, status_full: status }] : []), ...(note ? [{ injury_note: note }] : []),
    { editorial_team_abbr: 'TST' }, { is_keeper: { status: keeper, cost: null, kept: keeper } }, { display_position: display },
    ...(eligible ? [{ eligible_positions: eligible.map((position) => ({ position })) }] : [])
  ], ...(slot ? [{ selected_position: [{ coverage_type: 'week', week: '1' }, { position: slot }, { is_flex: 0 }] }] : [])] };
}
const list = (rows) => ({ ...Object.fromEntries(rows.map((r, i) => [i, r])), count: rows.length });

// `world` is mutable: change it between runs to move the league along.
export function setup({ sport = 'nfl', env = {}, users = [{ id: 'u1', admin: true, email: 'admin-recipient' }] } = {}) {
  const leagueKey = `${GAME[sport]}.l.1`;
  const kv = new MemoryKv({
    'yahooAuth:default': { access_token: 'test-token', refresh_token: 'test-refresh', expires_at: Date.now() + 864e5 },
    'league:test-league': { id: 'test-league', name: 'Test League', platform: 'yahoo', leagueType: 'redraft', teams: 10, sport, yahooLeagueKey: leagueKey, meOwner: 'Test Team' },
    'users:index': users
  });
  const world = { roster: [], available: [], transactions: [], slots: { WR: 3, BN: 2, IR: 1 }, yahooFails: false, settingsFail: false, transactionsFail: false, mailStatus: 200, emails: [], mailTries: [], calls: [] };
  globalThis.fetch = async (url, options = {}) => {
    url = String(url);
    if (url === 'https://api.resend.com/emails') {
      world.mailTries.push(options);
      if (world.mailStatus !== 200) return new Response(`only to (\`${['someone', 'example.invalid'].join('@')}\`)`, { status: world.mailStatus });
      world.emails.push(JSON.parse(options.body));
      return Response.json({ id: 'sent' });
    }
    if (!url.startsWith('https://fantasysports.yahooapis.com/')) throw new Error('unexpected request: ' + url);
    if (options.method && options.method !== 'GET') throw new Error('Yahoo must stay read-only');
    world.calls.push(url);
    if (world.yahooFails) return new Response('unavailable', { status: 503 });
    if (url.includes('/roster')) return Response.json({ fantasy_content: { team: [[{ team_key: `${leagueKey}.t.1` }], { roster: { 0: { players: list(world.roster) } } }] } });
    if (url.includes('/players;status=W')) return Response.json({ fantasy_content: { league: [{ league_key: leagueKey }, { players: list(world.available) }] } });
    if (url.includes('/players;status=FA')) return Response.json({ fantasy_content: { league: [{ league_key: leagueKey }, { players: [] }] } });
    if (url.includes('/settings')) {
      if (world.settingsFail) return new Response('unavailable', { status: 503 });
      return Response.json({ fantasy_content: { league: [{ league_key: leagueKey }, { settings: [{ roster_positions: Object.entries(world.slots).map(([position, count]) => ({ roster_position: { position, count } })) }] }] } });
    }
    if (url.includes('/transactions')) {
      if (world.transactionsFail) return new Response('unavailable', { status: 503 });
      return Response.json({ fantasy_content: { league: [{ league_key: leagueKey }, { transactions: list(world.transactions) }] } });
    }
    if (url.includes('/teams')) return Response.json({ fantasy_content: { league: [{ league_key: leagueKey }, { teams: list([{ team: [[{ team_key: `${leagueKey}.t.1` }, { name: 'Test Team' }, { is_owned_by_current_login: 1 }]] }]) }] } });
    throw new Error('unexpected Yahoo request: ' + url);
  };
  const fullEnv = { MOCKS: kv, RESEND_API_KEY: 'test-key', FAAB_REPORT_FROM: 'test-sender', ...env };
  const run = async () => {
    const waits = [];
    // A Wednesday, so only the four-hour refresh runs.
    await worker.scheduled({ scheduledTime: Date.UTC(2030, 0, 2, 12, 17) }, fullEnv, { waitUntil: (p) => waits.push(p) });
    await Promise.all(waits);
    return kv.json('irCheck:test-league');
  };
  return { kv, world, run, env: fullEnv };
}
