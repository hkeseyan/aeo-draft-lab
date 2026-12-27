import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { JSDOM } from 'jsdom';
import worker, { FinanceLedger } from '../worker.js';
import { applyFinanceChanges, emptyFinance, summarizeFinance } from '../public/finance-ledger.js';
import { centsFromDollars, financeCsv, readFinanceCsv } from '../public/finance-csv.js';
import { mountLeagueFinance } from '../public/league-finance-ui.js';

const fixture = {
  participants: [
    { id: 'alex-a', name: 'Alex', aliases: 'First Alex' },
    { id: 'alex-b', name: 'Alex', collectionContactId: 'helper' },
    { id: 'helper', name: 'Collection contact' },
    { id: 'winner', name: 'Season winner' },
    { id: 'covered-group', name: 'Covered by award' },
  ],
  leagues: [
    { id: 'league-a', name: 'League A', sport: 'nfl', season: '2026', role: 'commissioner', poolCents: 60000 },
    { id: 'league-b', name: 'League B', sport: 'nfl', season: '2026', role: 'commissioner', platform: 'yahoo', platformLeagueId: 'fake-b' },
    { id: 'league-c', name: 'League C', sport: 'nba', season: '2026', role: 'commissioner' },
    { id: 'league-d', name: 'League D', sport: 'nba', season: '2026', role: 'personal' },
  ],
  teams: [
    { id: 'team-a', participantId: 'alex-a', leagueId: 'league-a', platformTeamId: 'fake-team-a', teamName: 'Team name A' },
    { id: 'team-b', participantId: 'alex-a', leagueId: 'league-b', platformTeamId: 'fake-team-b', teamName: 'Team name B' },
  ],
  obligations: [
    ...['a', 'b', 'c'].map(key => ({ id: 'dues-' + key, participantId: 'alex-a', leagueId: 'league-' + key, kind: 'commissioner_dues', amountCents: 5000, status: 'confirmed' })),
    { id: 'other-dues-a', participantId: 'alex-b', leagueId: 'league-a', kind: 'commissioner_dues', amountCents: 5000, status: 'confirmed' },
    { id: 'other-dues-b', participantId: 'alex-b', leagueId: 'league-b', kind: 'commissioner_dues', amountCents: 10000, status: 'confirmed' },
    { id: 'dues-winner', participantId: 'covered-group', leagueId: 'league-a', kind: 'commissioner_dues', amountCents: 25000, status: 'confirmed' },
    { id: 'award', participantId: 'winner', leagueId: 'league-a', kind: 'commissioner_prize', amountCents: 60000, status: 'confirmed' },
    { id: 'fee', participantId: 'alex-a', leagueId: 'league-d', kind: 'personal_entry', amountCents: 10000, status: 'confirmed' },
    { id: 'winnings', participantId: 'alex-a', leagueId: 'league-d', kind: 'personal_winnings', amountCents: 25000, status: 'confirmed' },
    { id: 'unresolved', kind: 'commissioner_dues', status: 'review' },
  ],
  transactions: [
    { id: 'offset', date: '2026-01-20', kind: 'offset', participantId: 'alex-a', amountCents: 10000, status: 'proposed' },
    { id: 'award-cash', date: '2026-01-20', kind: 'cash_out', participantId: 'winner', amountCents: 35000, status: 'posted' },
    { id: 'award-deduction', date: '2026-01-20', kind: 'withholding', participantId: 'winner', amountCents: 25000, status: 'posted', notes: 'Payout reconciliation recorded.' },
  ],
  allocations: [
    ['offset-a', 'offset', 'dues-a', 5000], ['offset-b', 'offset', 'dues-b', 5000], ['offset-fee', 'offset', 'fee', 10000],
    ['cash-a', 'award-cash', 'award', 35000], ['deduct-a', 'award-deduction', 'award', 25000],
    ['deduct-b', 'award-deduction', 'dues-winner', 25000],
  ].map(([id, transactionId, obligationId, amountCents]) => ({ id, transactionId, obligationId, amountCents })),
};

let ledger = applyFinanceChanges(emptyFinance(), fixture).data;
let result = summarizeFinance(ledger);
const balance = id => result.balances.find(row => row.participantId === id);
assert.equal(result.balances.filter(row => row.name === 'Alex').length, 2);
assert.equal(balance('alex-a').duesCents, 15000);
assert.equal(balance('alex-a').duesCents - balance('alex-a').proposedDuesReductionCents, 5000);
assert.equal(balance('alex-a').payableCents, 10000);
assert.equal(balance('alex-b').duesCents, 15000);
assert.equal(result.payouts[0].duesOpenCents, 10000);
assert.deepEqual(result.payouts.map(row => [row.paidCents, row.withheldCents, row.prizeOpenCents]), [[35000, 25000, 0], [0, 0, 0], [0, 0, 0]]);
assert.deepEqual(result.portfolio.map(row => [row.entriesCents, row.winningsCents, row.netCents, row.roi]), [[10000, 25000, 15000, 1.5]]);
assert.equal(result.open.find(row => row.id === 'unresolved').outstandingCents, null);
assert.deepEqual(applyFinanceChanges(ledger, fixture, { insertOnly: true }).applied, emptyFinance());
assert.throws(() => applyFinanceChanges(ledger, { participants: [{ ...ledger.participants[0], name: 'Another name' }] }, { insertOnly: true }), /Conflicting import/);

ledger = applyFinanceChanges(ledger, { transactions: [{ ...ledger.transactions[0], status: 'posted' }] }).data;
result = summarizeFinance(ledger);
assert.equal(balance('alex-a').duesCents, 5000);
assert.equal(balance('alex-a').payableCents, 0);
assert.equal(result.payouts[0].duesOpenCents, 5000);
assert.equal(result.portfolio[0].entryCashCents, 0);

ledger = applyFinanceChanges(ledger, {
  transactions: [{ id: 'collection', date: '2026-01-21', participantId: 'helper', kind: 'cash_in', amountCents: 8000, status: 'posted', notes: 'Collected on behalf of Alex.' }],
  allocations: [
    { id: 'collected-a', transactionId: 'collection', obligationId: 'other-dues-a', amountCents: 3000 },
    { id: 'collected-b', transactionId: 'collection', obligationId: 'other-dues-b', amountCents: 2000 },
  ],
}).data;
result = summarizeFinance(ledger);
assert.equal(result.payouts[0].duesOpenCents, 2000);
assert.equal(balance('alex-b').duesCents, 10000);
assert.equal(result.unallocated[0].remainingCents, 3000);
assert.throws(() => applyFinanceChanges(ledger, { allocations: [{ ...ledger.allocations.at(-1), amountCents: 8000 }] }), /Posted allocations/);
assert.throws(() => applyFinanceChanges(ledger, {
  allocations: [{ id: 'over', transactionId: 'collection', obligationId: 'dues-c', amountCents: 4000 }],
}), /Cash allocation exceeds/);
assert.throws(() => applyFinanceChanges(ledger, {
  transactions: [{ ...ledger.transactions.at(-1), status: 'void' }],
}), /with a reason/);
ledger = applyFinanceChanges(ledger, { transactions: [{ ...ledger.transactions.at(-1), status: 'void' }] }, { reason: 'Reversed by bank.' }).data;
assert.equal(summarizeFinance(ledger).payouts[0].duesOpenCents, 5000);

const contact = { ...ledger.participants[0], aliases: '=CONCAT("test","name")', notes: 'Line one,\nline two' };
assert.deepEqual(readFinanceCsv('A title,\r\n,' + financeCsv('participants', [contact]).replaceAll('\r\n', '\r\n,')), ['participants', [contact]]);
const txCsv = financeCsv('transactions', [ledger.transactions[0]]);
assert.equal(readFinanceCsv(txCsv.replace('2026-01-20', '1/20/2026'))[1][0].date, '2026-01-20');
assert.equal(centsFromDollars('15.01'), 1501);
assert.throws(() => centsFromDollars('0.005'), /decimal places/);

const db = new DatabaseSync(':memory:');
const storage = {
  sql: { exec(sql, ...args) {
    if (sql.startsWith('SELECT')) return { toArray: () => db.prepare(sql).all(...args) };
    db.prepare(sql).run(...args);
  } },
  transactionSync(fn) {
    db.exec('BEGIN');
    try { const value = fn(); db.exec('COMMIT'); return value; }
    catch (error) { db.exec('ROLLBACK'); throw error; }
  },
};
const store = new FinanceLedger({ storage });
const base = 'https://draft.test';
const endpoint = base + '/api/finance';
const objects = [];
const environment = {
  GOOGLE_CLIENT_ID: 'test-client', GOOGLE_CLIENT_SECRET: 'test-secret',
  MOCKS: { async get(key) { return { 'user:admin': { id: 'admin', admin: true }, 'user:viewer': { id: 'viewer', admin: false } }[key]; } },
  FINANCE_LEDGER: { idFromName(id) { objects.push(id); return id; }, get() { return store; } },
};
function cookie(id) {
  const value = Buffer.from(id).toString('base64url') + '.' + (Date.now() + 10000);
  return 'aeo_session=' + value + '.' + createHmac('sha256', environment.GOOGLE_CLIENT_SECRET).update(value).digest('hex');
}
const call = (path, options = {}) => worker.fetch(new Request(endpoint + path, options), environment, {});
assert.equal((await call('')).status, 401);
assert.equal((await worker.fetch(new Request(endpoint), { ...environment, GOOGLE_CLIENT_ID: '' }, {})).status, 403);
assert.equal((await call('', { headers: { cookie: cookie('viewer') } })).status, 403);
const headers = { cookie: cookie('admin'), 'content-type': 'application/json', origin: base };
assert.equal((await call('', { headers })).headers.get('cache-control'), 'no-store');
assert.deepEqual(objects, ['admin']);
const body = JSON.stringify({ revision: 0, requestId: 'test-request-preview-1', mode: 'import', changes: fixture });
const post = (path, raw=body, requestHeaders=headers) => call(path, { method: 'POST', body: raw, headers:requestHeaders });
assert.equal((await post('', body, { ...headers, origin: 'https://other.test' })).status, 403);
let response = await post('?preview=1');
assert.equal(response.status, 200);
assert.equal((await response.json()).counts.obligations, fixture.obligations.length);
assert.equal((await (await call('', { headers })).json()).revision, 0);
response = await post('');
assert.equal(response.status, 200);
assert.equal((await response.json()).revision, 1);
assert.equal((await (await post('')).json()).revision, 1);
assert.equal((await post('', body.replace('preview-1', 'preview-2'))).status, 409);
const history = await (await call('/history', { headers })).json();
assert.equal(history.events.length, 1);
assert.equal(history.events[0].mode, 'import');

const dom = new JSDOM('<div id="finance"></div>');
dom.window.Element.prototype.scrollIntoView = () => {};
const previousFetch = globalThis.fetch;
globalThis.document = dom.window.document;
globalThis.fetch = (path, init = {}) => {
  const merged = new Headers(headers);
  for (const [k, v] of Object.entries(init.headers || {})) merged.set(k, v);
  return call(path.slice('/api/finance'.length), {
    method: init.method || 'GET',
    body: init.body,
    headers: merged,
  });
};
try {
  const root = document.getElementById('finance');
  await mountLeagueFinance(root, { headers: () => ({}), currentLeague: () => null }).load();
  assert.match(root.textContent, /Dues after proposed settlements/);
  const view = root.querySelector('select');
  view.value = 'portfolio';
  view.dispatchEvent(new dom.window.Event('change'));
  assert.match(root.textContent, /Net profit/);
  assert.match(root.textContent, /150%/);

  // Quick-add people: flags existing name without auto-merging, saves batch in one request.
  view.value = 'participants';
  view.dispatchEvent(new dom.window.Event('change'));
  const quickPeopleBtn = [...root.querySelectorAll('button')].find(b => b.textContent === 'Quick-add people');
  quickPeopleBtn.click();
  root.querySelector('textarea').value = 'name\taliases\tcontact\nAlex\tThird Alex\t\nSam Smith, Sammy, sam@example.test';
  [...root.querySelectorAll('button')].find(b => b.textContent === 'Preview rows').click();
  assert.match(root.textContent, /Matches existing name/);
  assert.match(root.textContent, /Add 2 people/);
  root.querySelector('form').dispatchEvent(new dom.window.Event('submit', { cancelable: true }));
  await new Promise(r => setTimeout(r, 30));
  assert.match(root.textContent, /Sam Smith/);
  assert.equal((await (await call('', { headers })).json()).data.participants.length, fixture.participants.length + 2);

  // Quick-add league dues: detects already-recorded obligations and saves missing rows in one batch.
  view.value = 'obligations';
  view.dispatchEvent(new dom.window.Event('change'));
  const quickDuesBtn = [...root.querySelectorAll('button')].find(b => b.textContent === 'Quick-add league dues');
  quickDuesBtn.click();
  const targetLeague = root.querySelector('select[aria-label="Target league"]');
  targetLeague.value = 'league-c';
  targetLeague.dispatchEvent(new dom.window.Event('change'));
  const defaultAmt = root.querySelector('input[aria-label="Default amount"]');
  defaultAmt.value = '75.00';
  [...root.querySelectorAll('button')].find(b => b.textContent === 'Select missing').click();
  assert.match(root.textContent, /Already recorded/);
  assert.match(root.textContent, /Add 6 obligations/);
  root.querySelector('form').dispatchEvent(new dom.window.Event('submit', { cancelable: true }));
  await new Promise(r => setTimeout(r, 30));
  assert.equal((await (await call('', { headers })).json()).data.obligations.length, fixture.obligations.length + 6);

  // Import/export view exposes blank CSV template button and format reference.
  view.value = 'transfer';
  view.dispatchEvent(new dom.window.Event('change'));
  assert.match(root.textContent, /Download blank CSV template/);
  assert.match(root.textContent, /CSV format reference/);
  assert.match(root.textContent, /commissioner_dues/);
} finally {
  delete globalThis.document;
  globalThis.fetch = previousFetch;
  dom.window.close();
}
console.log('Finance ledger, CSV, storage, authorization and UI tests passed.');
