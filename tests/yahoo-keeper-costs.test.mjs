// Server-side keeper costs, with made-up Yahoo responses.
import assert from 'node:assert/strict';
import worker from '../worker.js';
import { auctionCurve, isKeeperLeague, keeperAdvice, keeperHolds, keeperValuer, labelWaiverReport, playerKeeper, thisSeason, weighKeepers } from '../yahoo-keeper-costs.js';

class MemoryKv {
  constructor(entries = {}) { this.data = new Map(Object.entries(entries).map(([k, v]) => [k, JSON.stringify(v)])); }
  async get(key, opts) { const v = this.data.get(key); return v == null ? null : opts?.type === 'json' ? JSON.parse(v) : v; }
  async put(key, v) { this.data.set(key, String(v)); }
  async delete(key) { this.data.delete(key); }
}

assert.equal(isKeeperLeague({ id: 'aeo-keepers', sport: 'nfl', leagueType: 'keeper' }), true);
assert.equal(isKeeperLeague({ id: 'x', sport: 'nba', leagueType: 'dynasty', maxKeepers: 3 }), false);
assert.equal(isKeeperLeague({ id: 'x', sport: 'nfl' }), false, 'no keeper signal at all');
assert.equal(isKeeperLeague({ id: 'x', sport: 'nhl', leagueType: 'keeper' }), false);

// The pending-trades route attaches costs: AEO snake, 3-season limit.
const league = '461.l.55', mine = league + '.t.1', other = league + '.t.2';
const movement = (from, to) => ({ transaction_data: { type: 'pending_trade', source_team_key: from, destination_team_key: to } });
const traded = (id, pos, from, to) => ({ player: [[{ player_key: '461.p.' + id }, { name: { full: 'Player ' + id } }, { display_position: pos }], movement(from, to)] });
const transactions = { fantasy_content: { league: [{}, { transactions: { 0: { transaction: [
  { transaction_key: league + '.pt.1', type: 'pending_trade', status: 'proposed', trader_team_key: other, tradee_team_key: mine },
  { players: { 0: traded(1, 'WR', other, mine), 1: traded(2, 'RB', other, mine), 2: traded(3, 'WR', mine, other), 3: traded(4, 'TE', mine, other), count: 4 } }
] }, count: 1 } }] } };
const result = (id, round, keeper = '0', extra = {}) => ({ draft_result: { pick: round * 2, round, team_key: mine, player_key: '461.p.' + id, is_keeper: keeper, ...extra } });
const collection = (rows) => ({ ...Object.fromEntries(rows.map((r, i) => [i, r])), count: rows.length });
const kept = { 461: [2], 449: [2], 423: [2] };
const calls = [];
const oldFetch = globalThis.fetch;
globalThis.fetch = async (input) => {
  const url = String(input);
  calls.push(url);
  const json = (body) => new Response(JSON.stringify(body));
  const game = (/\/league\/(\d+)\.l\./.exec(url) || [])[1];
  if (url.includes('/teams')) return json({ fantasy_content: { league: [{}, { teams: { count: 2,
    0: { team: [{ team_key: mine }, { name: 'Mine' }, { is_owned_by_current_login: 1 }] },
    1: { team: [{ team_key: other }, { name: 'Rival' }] } } }] } });
  if (url.includes('types=pending_trade')) return json(transactions);
  if (url.includes('/team/' + mine + '/roster')) return json({ fantasy_content: { team: [{ team_key: mine }, { roster: { 0: { players: collection([{ player: [[{ player_key: '461.p.3' }, { name: { full: 'Player 3' } }, { display_position: 'WR' }]] }]) } } }] } });
  if (url.includes('/team/' + other + '/roster')) return json({ fantasy_content: { team: [{ team_key: other }, { roster: { 0: { players: collection([]) } } }] } });
  if (url.includes('/metadata')) return json({ fantasy_content: { league: [{ league_key: game + '.l.55', season: '2026', draft_status: 'postdraft',
    renew: game === '461' ? '449_55' : game === '449' ? '423_55' : '' }] } });
  if (url.includes('/players;status=K')) return json({ fantasy_content: { league: [{}, { players: collection(kept[game].map((id) => ({ player: [[{ player_key: game + '.p.' + id }]] }))) }] } });
  if (url.includes('/draftresults')) return json({ fantasy_content: { league: [{}, { draft_results: collection(
    game === '461' ? [result(1, 6), result(2, 8, '1'), result(3, 1)] : [result(2, 9)]) }] } });
  return new Response('unexpected ' + url, { status: 404 });
};
const kv = new MemoryKv({
  'league:aeo-keepers': { id: 'aeo-keepers', name: 'AEO', sport: 'nfl', leagueType: 'keeper', keeperCostType: 'round', maxKeepers: 3, yahooLeagueKey: league },
  'yahooAuth:default': { access_token: 't', expires_at: Date.now() + 600000 }
});
const env = { AUTH_TOKEN: 'secret', MOCKS: kv };
const read = async () => (await worker.fetch(new Request('https://draft.test/api/yahoo/pending-trades?league=aeo-keepers', { headers: { 'x-auth-token': 'secret' } }), env, {})).json();
try {
  const data = await read();
  assert.equal(data.keeper.maxKeepers, 3);
  assert.deepEqual(data.keeper.notes, []);
  const [offer] = data.offers;
  assert.deepEqual(offer.receiving.map((p) => [p.keeper.label, p.keeper.yearsKept]), [['keep R5', 0], ["can't keep: 3 keeper seasons used", 3]]);
  assert.deepEqual(offer.giving.map((p) => p.keeper.label), ["can't keep: 1st-round pick", 'keep R10']);
  assert.deepEqual(data.keeper.roster.map((p) => [p.name, p.keeper.label]), [['Player 3', "can't keep: 1st-round pick"]]);
  // The draft doesn't change during the season, so it is read once a day.
  const drafts = () => calls.filter((u) => u.includes('/draftresults')).length;
  const before = drafts();
  assert.equal((await read()).offers[0].receiving[0].keeper.cost, 5);
  assert.equal(drafts(), before);

  // An auction league that renewed but hasn't drafted is priced from last season.
  const rows = { fantasy_content: { league: [{}, { draft_results: collection([result(1, 1, '0', { cost: '30' })]) }] } };
  const paths = [];
  const advice = await keeperAdvice({
    kv: new MemoryKv(), key: '470.l.9',
    profile: { id: 'aeok-auction', sport: 'nfl', keeperCostType: 'dollar' },
    read: async (path) => { paths.push(path); return path.includes('metadata') ? { meta: { draft_status: 'predraft', renew: '461_8' } } : rows; },
    collect: (raw, type) => type === 'league' ? [raw.meta] : raw.fantasy_content.league[1].draft_results[0] ? [raw.fantasy_content.league[1].draft_results[0].draft_result] : [],
    playerRows: () => []
  });
  assert.ok(paths.includes('league/461.l.8/draftresults'));
  assert.deepEqual([{ key: '470.p.1', pos: 'RB' }, { key: '470.p.2', pos: 'QB' }, { key: '470.p.3', pos: 'WR' }].map((p) => advice.player(p).cost), [31, 6, 2]);
  assert.equal(advice.player({ key: '470.p.2', pos: '' }), null, 'unknown position could be a QB');
  assert.equal(playerKeeper({ picks: {} }, { id: 'aeok-auction' }, { key: '470.p.1' }), null);

  // Waiver reports match players back to their Yahoo keys by name.
  const report = labelWaiverReport(
    { recommendations: [{ name: 'Add', pos: 'RB', suggestedDrop: 'Cut' }, { name: 'Twin', pos: 'WR' }, { name: 'Pasted', pos: 'TE' }] },
    { available: [{ name: 'Add', pos: 'RB', provider_player_id: '470.p.1' }, { name: 'Twin', pos: 'WR', player_key: '470.p.2' }, { name: 'Twin', pos: 'WR', player_key: '470.p.3' }, { name: 'Pasted', pos: 'TE' }],
      roster: [{ name: 'Cut', pos: 'WR', provider_player_id: '470.p.9' }] }, advice);
  assert.deepEqual(report.recommendations.map((p) => p.keeper?.cost ?? null), [31, null, null]);
  assert.equal(report.recommendations[0].dropKeeper.cost, 2);
  assert.equal(report.keeper.costType, 'dollar');

  // The route: a signed-in admin's report carries the costs.
  const reportKv = new MemoryKv({
    'league:aeo-keepers': { id: 'aeo-keepers', name: 'AEO', sport: 'nfl', leagueType: 'keeper', keeperCostType: 'round', maxKeepers: 3, yahooLeagueKey: league, teams: 12 },
    'yahooAuth:default': { access_token: 't', expires_at: Date.now() + 600000 }
  });
  const posted = await worker.fetch(new Request('https://draft.test/api/inseason/reports?league=aeo-keepers', { method: 'POST', headers: { 'x-auth-token': 'secret', 'content-type': 'application/json' },
    body: JSON.stringify({ week: 5, available: [{ name: 'Player 1', pos: 'WR', provider_player_id: '461.p.1' }], roster: [{ name: 'Player 4', pos: 'TE', provider_player_id: '461.p.4' }] }) }), { AUTH_TOKEN: 'secret', MOCKS: reportKv }, {});
  const saved = await posted.json();
  assert.ok(posted.ok, JSON.stringify(saved));
  assert.equal(saved.recommendations[0].keeper.label, 'keep R5');
  assert.match(saved.keeper.notes.join(' '), /rest-of-season/);

  // With ranks pasted, values and the bid rule apply.
  const api = (method, body) => worker.fetch(new Request('https://draft.test/api/ros-ranks?league=aeo-keepers', { method, headers: { 'x-auth-token': 'secret', 'content-type': 'application/json' }, body }), { AUTH_TOKEN: 'secret', MOCKS: reportKv }, {});
  assert.equal((await api('PUT', JSON.stringify({ text: 'too\nshort' }))).status, 400);
  const list = ['Player 1', ...Array.from({ length: 30 }, (_, i) => 'Other ' + i)].join('\n');
  const stored = await (await api('PUT', JSON.stringify({ text: list }))).json();
  assert.deepEqual([stored.count, stored.scope, stored.top[0]], [31, 'all NFL leagues', 'Player 1']);
  assert.equal((await (await api('GET')).json()).count, 31);
  // Price calls are saved privately per league.
  const mine = (method, body, headers = { 'x-auth-token': 'secret' }) => worker.fetch(new Request('https://draft.test/api/my-prices?league=aeo-keepers', { method, headers: { ...headers, 'content-type': 'application/json' }, body }), { AUTH_TOKEN: 'secret', MOCKS: reportKv }, {});
  assert.equal((await mine('GET', undefined, {})).status, 401, 'not without sign-in');
  assert.equal((await mine('PUT', JSON.stringify({ text: 'nonsense' }))).status, 400);
  assert.deepEqual((await (await mine('PUT', JSON.stringify({ text: 'Jane Doe 12-20' }))).json()).prices, { janedoe: [12, 20] });
  assert.equal((await (await mine('GET')).json()).text, 'Jane Doe 12-20');
  assert.deepEqual((await (await mine('PUT', JSON.stringify({ text: ' ' }))).json()).prices, {});

  // A player worth keeping is never offered as the drop.
  const claim = async (roster) => (await worker.fetch(new Request('https://draft.test/api/inseason/reports?league=aeo-keepers', { method: 'POST', headers: { 'x-auth-token': 'secret', 'content-type': 'application/json' },
    body: JSON.stringify({ week: 5, available: [{ name: 'Player 1', pos: 'WR', provider_player_id: '461.p.1' }], roster }) }), { AUTH_TOKEN: 'secret', MOCKS: reportKv }, {})).json();
  assert.equal((await api('PUT', JSON.stringify({ text: ['Player 4', ...list.split('\n')].join('\n') }))).status, 200);
  const spare = (id, name) => ({ name, pos: 'TE', provider_player_id: '461.p.' + id, drop_class: 'replaceable' });
  const protectedOne = await claim([spare(4, 'Player 4'), spare(9, 'Player 9')]);
  assert.equal(protectedOne.recommendations[0].suggestedDrop, 'Player 9');
  assert.match(protectedOne.keeper.notes.join(' '), /release some\): Player 4\./);
  const onlyKeeper = await claim([spare(4, 'Player 4')]);
  assert.deepEqual([onlyKeeper.recommendations[0].suggestedDrop, onlyKeeper.recommendations[0].heldDrop], [null, 'Player 4']);
  assert.match(onlyKeeper.recommendations[0].reasons.join(' '), /worth holding/);
  // Drop holds rank my own players against each other; only the weakest quarter
  // (at least three of these eight) can be offered.
  const holdRanks = { names: ['Star', 'Good', 'Big', 'Mid', 'x', 'y', 'Better', 'Low', 'Lower', 'Gem', 'Worse'] };
  const keep = { Star: -20, Good: 0, Big: -4, Mid: 0, Low: -1, Lower: -1, Gem: 12, Poor: -3, Better: 20, Worse: -5 };
  const squad = ['Star', 'Good', 'Big', 'Mid', 'Low', 'Lower', 'Gem', 'Poor'].map((name, i) => ({ name, player_key: '1.p.' + (i + 1) }));
  const holdsFor = (stance, fit) => keeperHolds(squad,
    { profile: { keeperCostType: 'round', teams: 2, rounds: 8 }, player: () => ({ canKeep: true }) }, { value: (name) => keep[name] },
    { ranks: holdRanks, stance, fit, available: [{ name: 'Better', player_key: '1.p.20' }, { name: 'Worse', player_key: '1.p.21' }] });
  const plain = holdsFor('contending');
  assert.ok(['Star', 'Good', 'Big', 'Mid'].every((name) => plain.holds.includes(name)), plain.holds.join());
  assert.ok(!plain.holds.includes('Poor') && !plain.holds.includes('Lower'));
  assert.deepEqual(plain.releases, { Better: ['Gem'] }, 'a top keeper is released only by a pickup better to keep and now');
  // A player who matters in the contested categories outlasts a higher-ranked one.
  const needed = holdsFor('contending', new Map([['Low', 6], ['Mid', -6]]));
  assert.ok(needed.holds.includes('Low') && !needed.holds.includes('Mid'), needed.holds.join());
  assert.ok(holdsFor('out').holds.includes('Gem'));

  // Next season's value from rest-of-season ranks: rounds saved in a snake
  // league, with other teams' likely keepers off the board.
  const Rules = globalThis.KeeperRules;
  const names = Array.from({ length: 60 }, (_, i) => 'Ranked ' + (i + 1));
  const open = Rules.nextSeasonValue({ names, teams: 12, rounds: 16 });
  assert.equal(open({ name: 'Ranked 30', cost: 10 }), 7, 'goes in round 3, kept in round 10');
  const keptAhead = names.slice(0, 12).map((name) => ({ name, cost: 9 }));
  assert.equal(Rules.nextSeasonValue({ names, kept: keptAhead, teams: 12, rounds: 16 })({ name: 'Ranked 30', cost: 10 }), 8, 'twelve keepers ahead move him up a round');
  assert.equal(open({ name: 'Unranked', cost: 10 }), null);
  assert.deepEqual([Rules.bidChange(3, false, 100), Rules.bidChange(8, true, 100), Rules.bidChange(-30, false, 100)], [3, 4, -10]);
  assert.deepEqual(auctionCurve({ playersCsv: 'name,custom_value,fp_value\nA,10,20\nB,40,\nC,,' }, null, 4), [40, 15]);

  const ranks = { names, updatedAt: '2026-12-01T00:00:00Z' };
  const valuer = await keeperValuer({ kv: new MemoryKv(), ranks, profile: { id: 'x', keeperCostType: 'dollar', teams: 1, rounds: 2, playersCsv: 'name,custom_value\nA,50\nB,30' },
    advice: { basis: { picks: { 1: {} }, leagueKey: 'k' }, player: () => null }, teamRosters: async () => [] });
  assert.equal(valuer.value('Ranked 2', { canKeep: true, cost: 12 }), 18);
  assert.equal(valuer.value('Ranked 2', { canKeep: false }), 0);
  assert.match((await keeperValuer({ ranks: null, profile: {}, advice: {} })).why, /rest-of-season/);

  // Fantastic and AEOK are judged on the early price estimate, without ranks.
  const prices = globalThis.NextSeasonPrices;
  globalThis.NextSeasonPrices = { season: 2027, asOf: '2026-12-31', expires: '2027-08-01', leagues: { 'aeok-auction': { 'gem|RB': [20, 31] } } };
  try {
    const at = Date.parse('2026-12-31'), priced = await keeperValuer({ ranks: null, profile: { id: 'aeok-auction' }, now: at });
    assert.deepEqual(priced.from, { source: 'the 2027 price estimate, middle of each range', date: '2026-12-31' });
    assert.deepEqual([['Gem', { canKeep: true, cost: 6 }, 'RB'], ['Gem', { canKeep: false }, 'RB'], ['Nobody', { canKeep: true, cost: 2 }, 'WR'], ['Seattle', { canKeep: true, cost: 2 }, 'DEF']]
      .map(([name, keeper, pos]) => priced.value(name, keeper, pos)), [20, 0, null, -1]);
    // My own price calls replace the estimate, including for players it lacks.
    const callsKv = new MemoryKv({ 'myPrices:aeok-auction': { prices: { gem: [10, 12], nobody: [9, 9] } } });
    const called = await keeperValuer({ kv: callsKv, ranks: null, profile: { id: 'aeok-auction' }, now: at });
    assert.deepEqual(['Gem', 'Nobody'].map((name) => called.value(name, { canKeep: true, cost: 6 }, 'RB')), [5, 3]);
    assert.match(called.from.source, /with your price calls$/);
    // A young player also gets credit for the season after; an old one less.
    const { NFL_PRODUCTION } = await import('../nfl-production.js');
    const aged = (born, pos) => Object.values(NFL_PRODUCTION.players).find((p) => p.pos === pos && born(p.born));
    const young = aged((b) => b > '2004-01-01', 'WR'), old = aged((b) => b && b < '1995-01-01', 'WR');
    for (const p of [young, old]) globalThis.NextSeasonPrices.leagues['aeok-auction'][p.name.toLowerCase().replace(/\b(jr|sr|ii|iii|iv|v)\b\.?/g, '').replace(/[^a-z]/g, '') + '|WR'] = [30, 30];
    const [rising, falling] = [young, old].map((p) => priced.parts(p.name, { canKeep: true, cost: 10 }, 'WR'));
    assert.deepEqual([rising.next, rising.later, rising.value], [20, 21, 26]);
    assert.deepEqual([falling.next, falling.later, falling.value], [20, 16, 25]);
    const lapsed = await keeperValuer({ ranks: null, profile: { id: 'aeok-auction' }, advice: {}, now: Date.parse('2027-08-02') });
    assert.match(lapsed.why, /rest-of-season/);
  } finally { globalThis.NextSeasonPrices = prices; }

  // The season after counts a little, and only if he'd be kept next season.
  assert.deepEqual([Rules.keeperTotal(10, 20), Rules.keeperTotal(10, -5), Rules.keeperTotal(-2, 20), Rules.keeperTotal(10, null)], [16, 10, -2, 10]);
  // Season left: 17 weeks from the Thursday after Labor Day.
  assert.equal(Rules.seasonLeft(2026, Date.parse('2026-09-01')), 1);
  assert.equal(Rules.seasonLeft(2026, Date.parse('2027-03-01')), 0);
  assert.ok(Math.abs(Rules.seasonLeft(2026, Date.UTC(2026, 8, 10) + 59.5 * 864e5) - 0.5) < 0.001);

  // This season in auction dollars above the minimum, scaled by what's left.
  const live = { profile: { id: 'x', keeperCostType: 'dollar', teams: 1, rounds: 2, playersCsv: 'name,custom_value\nA,51\nB,31' },
    advice: { basis: { season: '2026', picks: { 1: {} } } }, ranks: { names: ['Ranked 1', 'Ranked 2'] } };
  const inWeekOne = thisSeason({ ...live, now: Date.parse('2026-09-10') });
  assert.deepEqual([['Ranked 1', 'RB'], ['Ranked 2', 'WR'], ['Unranked', 'TE'], ['Seattle', 'DEF']].map(([name, pos]) => inWeekOne(name, pos)), [50, 30, null, 0]);
  assert.equal(thisSeason({ ...live, now: Date.parse('2027-03-01') }), null, 'season over');
  assert.equal(thisSeason({ ...live, ranks: null }), null);
  assert.equal(thisSeason({ ...live, profile: { ...live.profile, keeperCostType: 'round' } }), null, 'auction only for now');

  // Basketball: this season is scaled over the NBA calendar, and the season
  // after uses the ages in the league's player list.
  const hoops = { id: 'goz', sport: 'nba', keeperCostType: 'dollar', teams: 1, rounds: 2, playersCsv: 'name,age,custom_value\nYoung,21,51\nOld,34,31' };
  const picks = { basis: { season: '2026', picks: { 1: {} }, leagueKey: 'k' }, player: () => null };
  assert.equal(thisSeason({ profile: hoops, advice: picks, ranks: { names: ['Young'] }, now: Date.parse('2026-10-01') })('Young', 'PG'), 50);
  assert.equal(thisSeason({ profile: hoops, advice: picks, ranks: { names: ['Young'] }, now: Date.parse('2027-05-01') }), null);
  const court = await keeperValuer({ kv: new MemoryKv(), ranks: { names: ['Young', 'Old'], updatedAt: 'x' }, profile: hoops, advice: picks, teamRosters: async () => [] });
  assert.deepEqual(['Young', 'Old'].map((name) => court.parts(name, { canKeep: true, cost: 10 }, 'PG').later), [44, 17]);

  // A pickup that betters my kept three raises the bid; dropping a keeper lowers it.
  const bids = weighKeepers({ startingBudget: 100, remainingBudget: 80, claimOrderRule: 'bid_descending', recommendations: [
    { name: 'Depth', recommendedBid: 9, keeper: { value: 0, canKeep: true }, suggestedDrop: 'Third', claimAction: 'bid' },
    { name: 'Gem', recommendedBid: 0, keeper: { value: 7, canKeep: true }, suggestedDrop: 'Bench', claimAction: 'pass' },
    { name: 'Set by hand', recommendedBid: 4, bidFixed: true, keeper: { value: 7, canKeep: true } },
    { name: 'Unknown', recommendedBid: 2, keeper: { value: null, canKeep: true } }
  ] }, { maxKeepers: 3 }, [{ name: 'First', value: 6 }, { name: 'Second', value: 5 }, { name: 'Third', value: 4 }, { name: 'Bench', value: null }]);
  assert.deepEqual(bids.recommendations.map((p) => [p.name, p.recommendedBid, p.keeperGain ?? null, p.claimOrder]),
    [['Depth', 5, -4, 1], ['Set by hand', 4, 3, 2], ['Gem', 3, 3, 3], ['Unknown', 2, null, 4]]);

  const Parse = globalThis.KeeperRules.parsePrices;
  assert.deepEqual(Parse('Jane Doe 12-20\n John Roe Jr. $35 \nA.J. Poe: $8 to $5\n\nno price here'),
    { prices: { janedoe: [12, 20], johnroe: [35, 35], ajpoe: [5, 8] }, bad: ['no price here'] });

  // A snake league: the early estimate reorders each position within the draft
  // slots it holds; players it doesn't cover follow in ADP order.
  const slots = Rules.nextSeasonAdp([{ name: 'Old Back', pos: 'RB', adp: 3 }, { name: 'Some Wideout', pos: 'WR', adp: 5 },
    { name: 'New Back', pos: 'RB', adp: 40 }, { name: 'Unlisted', pos: 'RB', adp: 20 }], { 'oldback|RB': [1, 3], 'newback|RB': [30, 40] });
  assert.deepEqual(slots, [20, 5, 3, 40]);

  const real = globalThis.NextSeasonPrices;
  globalThis.NextSeasonPrices = { season: 2027, asOf: '2026-12-31', expires: '2027-08-01', leagues: { 'fantastic-auction': { 'backbn|RB': [50, 60], 'backaa|RB': [1, 1] } } };
  try {
    // Letter names: price matching ignores digits.
    const named = (i) => 'Back ' + String.fromCharCode(65 + Math.floor(i / 26), 65 + (i % 26));
    const [first, fortieth] = [named(0), named(39)];
    const profile = { id: 'snake', sport: 'nfl', keeperCostType: 'round', teams: 12, rounds: 16, maxKeepers: 3,
      playersCsv: 'name,pos,team,adp\n' + Array.from({ length: 120 }, (_, i) => `${named(i)},RB,AAA,${i + 1}`).join('\n') };
    const options = { profile, advice: { basis: { picks: { 1: {} }, leagueKey: 'k', season: '2026' }, player: () => null }, teamRosters: async () => [], now: Date.parse('2026-12-31') };
    const estimated = await keeperValuer({ ...options, kv: new MemoryKv(), ranks: null });
    assert.deepEqual(estimated.from, { source: 'the early 2027 draft estimate', date: '2026-12-31' });
    // The 40th back, rated higher, takes the first place. Both rated backs go
    // ahead of the unrated ones, so the 12th by ADP slips into round 2.
    assert.deepEqual([fortieth, first, named(11)].map((name) => estimated.value(name, { canKeep: true, cost: 10 }, 'RB')), [9, 9, 8]);
    const calledRound = await keeperValuer({ ...options, ranks: null, kv: new MemoryKv({ 'myPrices:snake': { prices: { backbn: [6, 7] } } }) });
    assert.equal(calledRound.value(fortieth, { canKeep: true, cost: 10 }, 'RB'), 3);
    assert.match(calledRound.from.source, /with your round calls$/);
    // With a limit on keeper seasons (AEO), no one is taken to keep a K or DEF.
    const aeo = { ...options, ranks: null, kv: new MemoryKv(), profile: { ...profile, keeperRules: { maxKeeperSeasons: 3 } } };
    const limited = await keeperValuer(aeo);
    assert.deepEqual(['K', 'DEF', 'RB'].map((pos) => limited.value(fortieth, { canKeep: true, cost: 10 }, pos)), [0, 0, 9]);
    // A snake league counts the season after too: more for a young player, and
    // nothing when this would be his last keeper season.
    const { NFL_PRODUCTION } = await import('../nfl-production.js');
    const wr = (born) => Object.values(NFL_PRODUCTION.players).find((p) => p.pos === 'WR' && born(p.born)).name;
    const young = wr((b) => b > '2004-01-01'), old = wr((b) => b && b < '1995-01-01');
    const table = globalThis.NextSeasonPrices.leagues['fantastic-auction'];
    for (let i = 0; i < 100; i++) table['filler' + i + '|WR'] = [100 - i, 100 - i];
    for (const name of [young, old]) table[name.toLowerCase().replace(/\b(jr|sr|ii|iii|iv|v)\b\.?/g, '').replace(/[^a-z]/g, '') + '|WR'] = [30, 30];
    const csv = `name,pos,team,adp\n${young},WR,AAA,30\n${old},WR,AAA,31\n` + Array.from({ length: 120 }, (_, i) => `${named(i)},RB,AAA,${i + 1}`).join('\n');
    const aging = await keeperValuer({ ...options, kv: new MemoryKv(), ranks: null, profile: { ...profile, playersCsv: csv, keeperRules: { maxKeeperSeasons: 3 } } });
    const two = (yearsKept) => [young, old].map((name) => aging.parts(name, { canKeep: true, cost: 10, yearsKept }, 'WR'));
    const [rising, falling] = two(0);
    assert.ok(rising.later > falling.later && rising.value > rising.next, JSON.stringify([rising, falling]));
    assert.deepEqual(two(2).map((p) => p.later), [null, null]);
    // With too small a player list, pasted ranks are used as before.
    const short = await keeperValuer({ ...options, kv: new MemoryKv(), ranks: null, profile: { ...profile, playersCsv: 'name,pos,adp\nA,RB,1' } });
    assert.match(short.why, /rest-of-season/);
  } finally { globalThis.NextSeasonPrices = real; }

  // A round call decides who is likely kept, so the others' rounds follow it.
  const board = { names: ['Alpha', 'Bravo', 'Charlie'], teams: 1, rounds: 16 };
  const rosters = [[{ name: 'Alpha', cost: 2 }, { name: 'Charlie', cost: 3 }]];
  assert.deepEqual(Rules.projectKept(rosters, 1, board).map((k) => k.name), ['Alpha']);
  assert.deepEqual(Rules.projectKept(rosters, 1, { ...board, calls: { charlie: [1, 1] } }).map((k) => k.name), ['Charlie']);

  assert.deepEqual(['K', 'DEF', 'DST', 'WR'].map((pos) => Rules.neverKept({ maxKeeperSeasons: 3 }, pos)), [true, true, true, false]);
  assert.equal(Rules.neverKept({ annualIncrease: 1 }, 'K'), false);

  // A failed Yahoo read leaves a note and no costs.
  const failed = await keeperAdvice({ kv: new MemoryKv(), key: league, profile: { id: 'fantastic-auction', keeperCostType: 'dollar' },
    read: async () => { throw new Error('Yahoo API 500'); }, collect: () => [], playerRows: () => [] });
  assert.match(failed.summary.notes[0], /could not be read/);
  assert.equal(failed.player({ key: '461.p.1' }), null);
} finally { globalThis.fetch = oldFetch; }
console.log('yahoo keeper costs: ok');
