export const FINANCE_TABLES = {
  participants: ['id', 'name', 'aliases', 'contact', 'collectionContactId', 'notes'],
  leagues: ['id', 'name', 'sport', 'season', 'role', 'platform', 'platformLeagueId', 'draftLabLeagueId', 'poolCents', 'notes'],
  teams: ['id', 'leagueId', 'participantId', 'platformTeamId', 'teamName', 'notes'],
  obligations: ['id', 'leagueId', 'participantId', 'kind', 'amountCents', 'status', 'notes'],
  transactions: ['id', 'date', 'kind', 'participantId', 'amountCents', 'status', 'reference', 'notes'],
  allocations: ['id', 'transactionId', 'obligationId', 'amountCents'],
};

export const FINANCE_TABS = {
  participants: 'Participants', leagues: 'Leagues', teams: 'Team mappings',
  obligations: 'Dues and obligations', transactions: 'Transactions', allocations: 'Allocations',
};

export const FINANCE_OPTIONS = {
  leagues: { role: ['commissioner', 'personal', 'both', 'unclassified'] },
  obligations: {
    kind: ['commissioner_dues', 'commissioner_prize', 'personal_entry', 'personal_winnings'],
    status: ['confirmed', 'review', 'void'],
  },
  transactions: {
    kind: ['cash_in', 'cash_out', 'offset', 'withholding'],
    status: ['posted', 'proposed', 'void'],
  },
};

const incoming = new Set(['commissioner_dues', 'personal_winnings']);
const isCommissioner = kind => kind.startsWith('commissioner_');
const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const idPattern = /^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,99}$/;
const maxAmount = 100000000;
const fail = message => { throw new Error(message); };
const indexRows = rows => new Map(rows.map(row => [row.id, row]));
export const emptyFinance = () => Object.fromEntries(Object.keys(FINANCE_TABLES).map(key => [key, []]));

function normalizeRow(table, input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) fail('Expected a record in ' + table);
  if (Object.keys(input).some(field => !FINANCE_TABLES[table].includes(field))) fail('Unknown field in ' + table);
  const row = {};
  for (const key of FINANCE_TABLES[table]) {
    const value = input[key];
    if (key.endsWith('Cents')) {
      if ((value === undefined || value === null || value === '') &&
          (key === 'poolCents' || (table === 'obligations' && input.status === 'review'))) {
        row[key] = null;
      } else {
        if (!Number.isSafeInteger(value) || value < (key === 'poolCents' ? 0 : 1) || value > maxAmount) {
          fail('Use whole positive cents for ' + key + ' in ' + (input.id || table));
        }
        row[key] = value;
      }
    } else {
      if (value != null && typeof value !== 'string') fail('Expected text for ' + key);
      row[key] = (value ?? '').trim();
      if (row[key].length > 2000) fail('Text is too long for ' + key);
    }
    const options = FINANCE_OPTIONS[table]?.[key];
    if (options && !options.includes(row[key])) fail('Invalid ' + key + ' in ' + (input.id || table));
  }
  if (!idPattern.test(row.id)) fail('Invalid record ID in ' + table);
  return row;
}

function requireLink(index, key, owner) {
  const row = index.get(key);
  if (!row) fail(owner + ' references a missing record: ' + (key || '(blank)'));
  return row;
}

function uniqueKeys(rows, keyOf, message) {
  const seen = new Set();
  for (const row of rows) {
    const key = keyOf(row);
    if (!key) continue;
    if (seen.has(key)) fail(message + ': ' + row.id);
    seen.add(key);
  }
}

export function reconcileFinance(data) {
  const people = indexRows(data.participants);
  const leagues = indexRows(data.leagues);
  const obligations = indexRows(data.obligations);
  const transactions = indexRows(data.transactions);
  for (const row of people.values()) {
    if (!row.name) fail('Participant name is required: ' + row.id);
    if (row.collectionContactId) {
      requireLink(people, row.collectionContactId, row.id);
      if (row.collectionContactId === row.id) fail('Choose a different collection contact for ' + row.id);
    }
  }
  for (const row of leagues.values()) {
    if (!row.name || !row.sport || !/^\d{4}$/.test(row.season)) fail('League name, sport and season are required: ' + row.id);
    if (row.platformLeagueId && !row.platform) fail('Platform is required for ' + row.id);
  }
  uniqueKeys(data.leagues, row => row.platformLeagueId && JSON.stringify([row.platform.toLowerCase(), row.season, row.platformLeagueId]), 'Platform league and season already mapped');
  uniqueKeys(data.leagues, row => row.draftLabLeagueId && JSON.stringify([row.draftLabLeagueId, row.season]), 'Draft Lab league and season already mapped');
  uniqueKeys(data.teams, row => row.platformTeamId && JSON.stringify([row.leagueId, row.platformTeamId]), 'Platform team already mapped');
  for (const row of data.teams) {
    requireLink(people, row.participantId, row.id);
    requireLink(leagues, row.leagueId, row.id);
    if (!row.teamName) fail('Team name is required: ' + row.id);
  }
  for (const row of obligations.values()) {
    const league = row.leagueId ? requireLink(leagues, row.leagueId, row.id) : null;
    if (row.participantId) requireLink(people, row.participantId, row.id);
    if (row.status === 'confirmed' && (!league || !row.participantId)) fail('Confirm the league and participant for ' + row.id);
    if (league && row.status === 'confirmed') {
      const role = isCommissioner(row.kind) ? 'commissioner' : 'personal';
      if (![role, 'both'].includes(league.role)) fail('League role does not support ' + row.kind + ': ' + row.id);
    }
  }
  const allocationsByTransaction = new Map(data.transactions.map(row => [row.id, []]));
  uniqueKeys(data.allocations, row => JSON.stringify([row.transactionId, row.obligationId]), 'Duplicate transaction allocation');
  for (const row of data.allocations) {
    requireLink(obligations, row.obligationId, row.id);
    requireLink(transactions, row.transactionId, row.id);
    allocationsByTransaction.get(row.transactionId).push(row);
  }
  const settled = new Map();
  const pending = new Map();
  const cash = new Map();
  const withheld = new Map();
  const unallocated = [];
  for (const tx of transactions.values()) {
    if (!datePattern.test(tx.date) || new Date(tx.date).toJSON()?.slice(0, 10) !== tx.date) fail('Use a real date in YYYY-MM-DD form: ' + tx.id);
    requireLink(people, tx.participantId, tx.id);
    if (tx.status === 'void') continue;
    const amounts = { in: 0, out: 0 };
    const cashFlow = tx.kind === 'cash_in' || tx.kind === 'cash_out';
    const rows = allocationsByTransaction.get(tx.id);
    const withholdingLeagues = new Set();
    for (const allocation of rows) {
      const ob = obligations.get(allocation.obligationId);
      if (ob.status === 'void' || (tx.status === 'posted' && ob.status !== 'confirmed')) fail('Confirm the obligation before posting ' + tx.id);
      const side = incoming.has(ob.kind) ? 'in' : 'out';
      amounts[side] += allocation.amountCents;
      if (tx.kind === 'withholding') {
        if (ob.kind !== (side === 'in' ? 'commissioner_dues' : 'commissioner_prize') ||
            (side === 'out' && ob.participantId !== tx.participantId) || !ob.leagueId) {
          fail('Withholding must connect league dues to the winner’s prize: ' + tx.id);
        }
        withholdingLeagues.add(ob.leagueId);
      } else if (ob.participantId !== tx.participantId && (!cashFlow || !tx.notes)) {
        fail('Allocation counterparty does not match ' + tx.id);
      }
      const target = tx.status === 'posted' ? settled : pending;
      target.set(ob.id, (target.get(ob.id) || 0) + allocation.amountCents);
      if (tx.status === 'posted' && cashFlow) cash.set(ob.id, (cash.get(ob.id) || 0) + allocation.amountCents);
      if (tx.status === 'posted' && tx.kind === 'withholding') withheld.set(ob.id, (withheld.get(ob.id) || 0) + allocation.amountCents);
    }
    if (cashFlow) {
      const direction = tx.kind === 'cash_in' ? 'in' : 'out';
      if (amounts[direction] > tx.amountCents || amounts[direction === 'in' ? 'out' : 'in']) fail('Cash allocation exceeds the amount or uses the wrong direction: ' + tx.id);
      if (tx.status === 'posted' && amounts[direction] < tx.amountCents) unallocated.push({ ...tx, remainingCents: tx.amountCents - amounts[direction] });
    } else {
      if (amounts.in !== tx.amountCents || amounts.out !== tx.amountCents) fail('Allocate the full amount to both sides of ' + tx.id);
      if (tx.kind === 'withholding' && (withholdingLeagues.size !== 1 || !tx.notes)) fail('Record one league and the reason for withholding: ' + tx.id);
    }
  }
  const open = data.obligations.map(row => {
    const postedCents = settled.get(row.id) || 0;
    const pendingCents = pending.get(row.id) || 0;
    const outstandingCents = row.status === 'void' || row.amountCents === null ? null : row.amountCents - postedCents;
    if ((postedCents || pendingCents) && (outstandingCents === null || outstandingCents < pendingCents)) fail('Allocations exceed the obligation: ' + row.id);
    const cashCents = cash.get(row.id) || 0;
    const withheldCents = withheld.get(row.id) || 0;
    return { ...row, postedCents, pendingCents, outstandingCents, cashCents, withheldCents, offsetCents: postedCents - cashCents - withheldCents };
  });
  return { open, unallocated };
}

export function applyFinanceChanges(data, changes, options = {}) {
  if (!changes || typeof changes !== 'object' || Array.isArray(changes) ||
      Object.keys(changes).some(key => !Object.hasOwn(FINANCE_TABLES, key))) fail('Invalid finance records');
  const next = {};
  const applied = {};
  const locked = new Set(data.transactions.filter(row => row.status !== 'proposed').map(row => row.id));
  for (const table of Object.keys(FINANCE_TABLES)) {
    const existing = indexRows(data[table]);
    const rows = changes[table] ?? [];
    if (!Array.isArray(rows) || rows.length > 5000) fail('Too many rows in ' + table);
    const updates = rows.map(row => normalizeRow(table, row));
    uniqueKeys(updates, row => row.id, 'Duplicate record ID in ' + table);
    applied[table] = [];
    for (const row of updates) {
      const old = existing.get(row.id);
      if (old && JSON.stringify(old) === JSON.stringify(row)) continue;
      if (options.insertOnly && old) fail('Conflicting import record: ' + row.id);
      if (table === 'transactions' && old && locked.has(row.id)) {
        const voided = { ...old, status: 'void' };
        if (old.status === 'void' || !options.reason || JSON.stringify(voided) !== JSON.stringify(row)) fail('Void the original transaction with a reason before recording a correction: ' + row.id);
      }
      if (table === 'allocations' && old && (locked.has(old.transactionId) || locked.has(row.transactionId))) fail('Posted allocations cannot be changed: ' + row.id);
      if (table === 'obligations' && old && data.allocations.some(allocation => allocation.obligationId === row.id && locked.has(allocation.transactionId))) {
        if (['leagueId', 'participantId', 'kind'].some(field => old[field] !== row[field])) fail('The settled obligation identity cannot be changed: ' + row.id);
      }
      existing.set(row.id, row);
      applied[table].push(row);
    }
    next[table] = [...existing.values()];
  }
  reconcileFinance(next);
  return { data: next, applied };
}

export function summarizeFinance(data) {
  const { open, unallocated } = reconcileFinance(data);
  const balances = new Map();
  const payouts = [];
  const portfolio = [];
  const participants = indexRows(data.participants);
  const amount = (rows, type, column) => rows.filter(row => row.kind === type).reduce((sum, row) => sum + (row[column] ?? 0), 0);
  for (const row of open) {
    if (row.status === 'void' || !row.participantId) continue;
    const person = participants.get(row.participantId);
    const balance = balances.get(person.id) ?? {
      participantId: person.id, name: person.name, contact: participants.get(person.collectionContactId)?.name || person.contact,
      receivableCents: 0, payableCents: 0, duesCents: 0, proposedDuesReductionCents: 0, reviewCount: 0,
    };
    if (incoming.has(row.kind)) balance.receivableCents += row.outstandingCents ?? 0;
    else balance.payableCents += row.outstandingCents ?? 0;
    if (row.kind === 'commissioner_dues') {
      balance.duesCents += row.outstandingCents ?? 0;
      balance.proposedDuesReductionCents += row.pendingCents;
    }
    if (row.status === 'review') balance.reviewCount += 1;
    balances.set(person.id, balance);
  }
  for (const league of data.leagues) {
    const rows = open.filter(row => row.leagueId === league.id && row.status !== 'void');
    const confirmed = rows.filter(row => row.status === 'confirmed');
    if (['commissioner', 'both'].includes(league.role)) {
      const prizesCents = amount(confirmed, 'commissioner_prize', 'amountCents');
      payouts.push({
        leagueId: league.id, league: league.name, season: league.season, poolCents: league.poolCents,
        prizesCents, poolDifferenceCents: league.poolCents === null ? null : league.poolCents - prizesCents,
        paidCents: amount(confirmed, 'commissioner_prize', 'cashCents'),
        withheldCents: amount(confirmed, 'commissioner_prize', 'withheldCents'),
        offsetCents: amount(confirmed, 'commissioner_prize', 'offsetCents'),
        prizeOpenCents: amount(confirmed, 'commissioner_prize', 'outstandingCents'),
        duesOpenCents: amount(rows, 'commissioner_dues', 'outstandingCents'),
        reviewCount: rows.length - confirmed.length,
      });
    }
    if (['personal', 'both'].includes(league.role)) {
      const entriesCents = amount(confirmed, 'personal_entry', 'amountCents');
      const winningsCents = amount(confirmed, 'personal_winnings', 'amountCents');
      if (!rows.some(row => !isCommissioner(row.kind))) continue;
      portfolio.push({
        leagueId: league.id, league: league.name, sport: league.sport, season: league.season, entriesCents, winningsCents,
        netCents: winningsCents - entriesCents, roi: entriesCents ? (winningsCents - entriesCents) / entriesCents : null,
        entryOpenCents: amount(confirmed, 'personal_entry', 'outstandingCents'),
        winningsOpenCents: amount(confirmed, 'personal_winnings', 'outstandingCents'),
        entryCashCents: amount(confirmed, 'personal_entry', 'cashCents'),
        winningsCashCents: amount(confirmed, 'personal_winnings', 'cashCents'),
        reviewCount: rows.filter(row => !isCommissioner(row.kind) && row.status === 'review').length,
      });
    }
  }
  return { balances: [...balances.values()], payouts, portfolio, open, unallocated };
}
