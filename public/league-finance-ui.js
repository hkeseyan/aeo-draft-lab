import { FINANCE_OPTIONS, FINANCE_TABLES, FINANCE_TABS, summarizeFinance } from './finance-ledger.js';
import { centsFromDollars, financeCsv, readFinanceCsv } from './finance-csv.js';

const labels = {
  id: 'Record ID', name: 'Name', aliases: 'Aliases', contact: 'Direct contact',
  collectionContactId: 'Collection contact', notes: 'Notes', sport: 'Sport', season: 'Season',
  role: 'Role', platform: 'Platform', platformLeagueId: 'Platform league ID',
  draftLabLeagueId: 'Draft Lab league ID', poolCents: 'Prize pool', leagueId: 'League',
  participantId: 'Participant', platformTeamId: 'Platform team ID', teamName: 'Team name',
  kind: 'Type', amountCents: 'Amount', status: 'Status', date: 'Date', reference: 'Payment reference',
  outstandingCents: 'Outstanding', obligationId: 'Obligation',
};
const csvFormatNotes = {
  participants: 'Unique id, required name. Aliases/contact/notes optional; collectionContactId must match another participant id.',
  leagues: 'season = YYYY. role = commissioner | personal | both | unclassified. poolCents = whole cents (e.g. 60000 for $600.00).',
  teams: 'leagueId and participantId must exist. platformTeamId optional.',
  obligations: 'kind = commissioner_dues | commissioner_prize | personal_entry | personal_winnings. status = confirmed | review | void. amountCents = whole cents.',
  transactions: 'date = YYYY-MM-DD (or MM/DD/YYYY). kind = cash_in | cash_out | offset | withholding. status = posted | proposed | void. amountCents = whole cents.',
  allocations: 'Links transactionId and obligationId. amountCents = whole cents.',
};

function quickSlugId(value) {
  const base = String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 28) || 'p';
  const suffix = (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(16).slice(2)).replace(/-/g, '').slice(0, 8);
  return `${base}-${suffix}`;
}

function parseParticipantLines(text) {
  const lines = String(text || '').split(/\r?\n/);
  const rows = [];
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    const parts = (line.includes('\t') ? line.split('\t') : line.split(',')).map(part => part.trim());
    const name = parts[0] || '';
    if (!name) continue;
    if (rows.length === 0 && name.toLowerCase() === 'name' && (!parts[1] || parts[1].toLowerCase() === 'aliases')) continue;
    rows.push({ name, aliases: parts[1] || '', contact: parts[2] || '' });
  }
  return rows;
}
const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const percent = new Intl.NumberFormat('en-US', { style: 'percent', maximumFractionDigits: 1 });
const dollars = value => value == null ? '—' : money.format(value / 100);
const humanize = value => value ? value[0].toUpperCase() + value.slice(1).replaceAll('_', ' ') : '';
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

function element(tag, content, attributes = {}) {
  const node = document.createElement(tag);
  if (typeof content === 'string') node.textContent = content;
  else if (content) node.append(...content);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  return node;
}

function button(label, onClick) {
  const node = element('button', label, { type: 'button' });
  node.addEventListener('click', onClick);
  return node;
}

function table(headers, rows) {
  const head = element('thead', [element('tr', headers.map(title => element('th', title, { scope: 'col' })))]);
  const body = element('tbody', rows.map(row => element('tr', row.map(cell =>
    element('td', typeof cell === 'string' ? cell : [cell])))));
  return element('div', [element('table', [head, body], { style: 'width:100%' })], { class: 'scroll' });
}

function dropdown(values, selected, blank = 'Choose…') {
  const node = element('select', [element('option', blank, { value: '' }),
    ...values.map(([value, title]) => element('option', title, { value }))]);
  node.value = selected ?? '';
  return node;
}

function download(name, content, type) {
  const link = element('a', null, { download: name });
  link.href = URL.createObjectURL(new Blob([content], { type }));
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 0);
}

export function mountLeagueFinance(root, context) {
  let state, page = 'balances', season = '', sport = '', filter = '', pendingImport, saving = false, loading;
  const tabs = { balances: 'Balances', ...FINANCE_TABS, payouts: 'Commissioner payouts', portfolio: 'Personal portfolio', history: 'History', transfer: 'Import and export' };
  delete tabs.allocations;
  const status = element('p', '', { class: 'small muted', role: 'status' });
  const toolbar = element('div', null, { class: 'row', style: 'gap:12px;flex-wrap:wrap' });
  const surface = element('div');
  const editor = element('div', null, { style: 'margin:12px 0' });
  root.replaceChildren(toolbar, status, surface, editor);

  async function api(path = '', body) {
    const r = await fetch('/api/finance' + path, {
      method: body ? 'POST' : 'GET',
      headers: { ...context.headers(), ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body && JSON.stringify(body), cache: 'no-store',
    });
    const data = await r.json();
    if (!r.ok) throw new Error(data.error || 'Unable to open league accounting.');
    return data;
  }

  function load(force = false) {
    if (loading || (!force && state)) return loading;
    status.textContent = 'Loading league accounting…';
    loading = api().then(data => {
      state = data;
      status.textContent = '';
      render();
    }).catch(error => {
      status.textContent = error.message;
      toolbar.replaceChildren(button('Retry', () => load(true)));
    }).finally(() => { loading = null; });
    return loading;
  }

  const choices = type => state.data[type].map(row => [row.id, type === 'leagues' ? row.name + ' (' + row.season + ')' : row.name]);
  const name = (type, id) => choices(type).find(([key]) => key === id)?.[1] || id;
  const matches = row => row.some(value => String(value ?? '').toLowerCase().includes(filter.toLowerCase()));

  function render() {
    const view = dropdown(Object.entries(tabs), page, 'Select a view');
    view.setAttribute('aria-label', 'Accounting view');
    view.addEventListener('change', () => {
      if (!view.value) { view.value = page; return; }
      page = view.value; filter = ''; status.textContent = ''; render();
    });
    toolbar.replaceChildren(view, button('Reload ledger', () => load(true)));
    editor.replaceChildren();
    surface.replaceChildren();
    const summary = summarizeFinance(state.data);
    if (page === 'transfer') return renderTransfer();
    if (page === 'history') return renderHistory();
    if (page === 'balances') return renderBalances(summary);
    if (page === 'payouts') return renderPayouts(summary.payouts);
    if (page === 'portfolio') return renderPortfolio(summary.portfolio);
    renderRecords(summary);
  }

  function renderBalances(summary) {
    const rows = [...summary.balances].sort((a, b) => b.duesCents - a.duesCents || a.name.localeCompare(b.name));
    const reviewCount = summary.open.filter(row => row.status === 'review').length;
    surface.append(element('p', 'Known amounts include entries marked for review. Proposed reductions require confirmation before they settle a balance.', { class: 'small muted' }));
    if (reviewCount) surface.append(element('p', reviewCount + ' obligations need review in Dues and obligations.', { class: 'small' }));
    if (!rows.length) surface.append(element('p', 'Add participants, leagues and obligations, or import your ledger.'));
    else surface.append(table(['Person', 'Collection contact', 'Receivable', 'Payable', 'Commissioner dues', 'Dues after proposed settlements', 'Needs review'], rows.map(row => [
      row.name, row.contact, dollars(row.receivableCents), dollars(row.payableCents), dollars(row.duesCents),
      dollars(row.duesCents - row.proposedDuesReductionCents), String(row.reviewCount),
    ])));
    if (summary.unallocated.length) {
      surface.append(element('h3', 'Cash awaiting allocation'), table(['Date', 'Counterparty', 'Type', 'Unallocated'], summary.unallocated.map(row => [
        row.date, name('participants', row.participantId), humanize(row.kind), dollars(row.remainingCents),
      ])));
    }
  }

  function renderPayouts(rows) {
    surface.append(element('p', 'Enter the target pool on the league and the award for each winner under Dues and obligations.', { class: 'small muted' }));
    surface.append(table(['League', 'Season', 'Pool', 'Awards', 'Pool less awards', 'Cash paid', 'Withheld', 'Other offsets', 'Awards open', 'Dues open', 'Needs review'], rows.map(row => [
      row.league, row.season, dollars(row.poolCents), dollars(row.prizesCents), dollars(row.poolDifferenceCents),
      dollars(row.paidCents), dollars(row.withheldCents), dollars(row.offsetCents), dollars(row.prizeOpenCents), dollars(row.duesOpenCents), String(row.reviewCount),
    ])));
  }

  function renderPortfolio(rows) {
    const seasonPicker = dropdown([...new Set(rows.map(row => row.season))].sort().reverse().map(value => [value, value]), season, 'All seasons');
    const sportPicker = dropdown([...new Set(rows.map(row => row.sport))].sort().map(value => [value, value.toUpperCase()]), sport, 'All sports');
    seasonPicker.setAttribute('aria-label', 'Portfolio season');
    sportPicker.setAttribute('aria-label', 'Portfolio sport');
    seasonPicker.onchange = () => { season = seasonPicker.value; render(); };
    sportPicker.onchange = () => { sport = sportPicker.value; render(); };
    const shown = rows.filter(row => (!season || row.season === season) && (!sport || row.sport === sport));
    const sum = key => shown.reduce((total, row) => total + row[key], 0);
    const fees = sum('entriesCents'), net = sum('netCents');
    surface.append(element('p', 'Profit and ROI use confirmed entry fees and winnings, including amounts still outstanding.', { class: 'small muted' }),
      element('div', [seasonPicker, sportPicker], { class: 'row', style: 'gap:8px' }),
      table(['League', 'Sport', 'Season', 'Entry fees', 'Winnings', 'Net profit', 'ROI', 'Fees open', 'Winnings open', 'Cash paid', 'Cash received', 'Needs review'],
        [...shown, { league: 'Total', sport: '', season: '', entriesCents: fees, winningsCents: sum('winningsCents'), netCents: net,
          roi: fees ? net / fees : null, entryOpenCents: sum('entryOpenCents'), winningsOpenCents: sum('winningsOpenCents'),
          entryCashCents: sum('entryCashCents'), winningsCashCents: sum('winningsCashCents'), reviewCount: sum('reviewCount') }]
          .map(row => [
            row.league, row.sport.toUpperCase(), row.season, dollars(row.entriesCents), dollars(row.winningsCents),
            dollars(row.netCents), row.roi === null ? '—' : percent.format(row.roi), dollars(row.entryOpenCents),
            dollars(row.winningsOpenCents), dollars(row.entryCashCents), dollars(row.winningsCashCents), String(row.reviewCount),
          ])));
  }

  function renderRecords(summary) {
    const rows = page === 'obligations' ? summary.open : state.data[page];
    const fields = {
      participants: ['name', 'aliases', 'contact', 'collectionContactId', 'notes'],
      leagues: ['name', 'sport', 'season', 'role', 'platform', 'poolCents', 'notes'],
      teams: ['teamName', 'leagueId', 'participantId', 'platformTeamId'],
      obligations: ['leagueId', 'participantId', 'kind', 'amountCents', 'status', 'outstandingCents', 'notes'],
      transactions: ['date', 'participantId', 'kind', 'amountCents', 'status', 'reference', 'notes'],
    }[page];
    const results = element('div');
    const search = element('input', null, { type: 'search', placeholder: 'Search records', 'aria-label': 'Search records' });
    search.value = filter;
    const display = (row, key) => {
      if (key.endsWith('Cents')) return dollars(row[key]);
      if (key === 'leagueId') return name('leagues', row[key]);
      if (key === 'participantId' || key === 'collectionContactId') return name('participants', row[key]);
      return FINANCE_OPTIONS[page]?.[key] ? humanize(row[key]) : String(row[key] ?? '');
    };
    function resultsTable() {
      const shown = rows.filter(row => matches(fields.map(key => display(row, key))));
      results.replaceChildren(shown.length
        ? table([...fields.map(key => labels[key]), ''], shown.map(row => [
          ...fields.map(key => display(row, key)), button('Open', () => edit(page, state.data[page].find(record => record.id === row.id))),
        ]))
        : element('p', rows.length ? 'No matching records.' : 'No records yet.', { class: 'small muted' }));
    }
    search.oninput = () => { filter = search.value; resultsTable(); };
    const toolbarButtons = [button({
      participants: 'Add participant', leagues: 'Add league', teams: 'Map team', obligations: 'Add obligation', transactions: 'Record transaction',
    }[page], () => edit(page))];
    if (page === 'participants') toolbarButtons.push(button('Quick-add people', () => quickAddParticipants()));
    if (page === 'obligations') toolbarButtons.push(button('Quick-add league dues', () => quickAddObligations()));
    toolbarButtons.push(search);
    surface.append(element('div', toolbarButtons, { class: 'row', style: 'gap:8px;flex-wrap:wrap;margin:10px 0' }));
    resultsTable();
    surface.append(results);
  }

  function quickAddParticipants() {
    const form = element('form', null, { class: 'card' });
    const textarea = element('textarea', null, {
      rows: '6',
      style: 'width:100%',
      placeholder: 'One person per line: Name  (or Name, aliases, contact — tab-separated paste from Google Sheets works too)',
      'aria-label': 'People to add',
    });
    const previewArea = element('div');
    const error = element('p', '', { class: 'small', role: 'alert' });
    const saveButton = element('button', 'Add selected people', { type: 'submit' });
    saveButton.disabled = true;
    let draftRows = [];
    const existingNames = new Set(state.data.participants.map(p => p.name.trim().toLowerCase()));

    function updateSubmitLabel() {
      const count = draftRows.filter(item => item.include.checked).length;
      saveButton.disabled = count === 0;
      saveButton.textContent = count ? `Add ${count} ${count === 1 ? 'person' : 'people'}` : 'Add selected people';
    }

    function buildPreview() {
      error.textContent = '';
      const parsed = parseParticipantLines(textarea.value);
      if (!parsed.length) {
        draftRows = [];
        previewArea.replaceChildren(element('p', 'Paste at least one name to preview.', { class: 'small muted' }));
        updateSubmitLabel();
        return;
      }
      draftRows = parsed.map(item => {
        const include = element('input', null, { type: 'checkbox', 'aria-label': `Include ${item.name}` });
        include.checked = true;
        include.onchange = updateSubmitLabel;
        const nameInput = element('input', null, { type: 'text', 'aria-label': 'Participant name' });
        nameInput.value = item.name;
        const aliasInput = element('input', null, { type: 'text', 'aria-label': 'Participant aliases' });
        aliasInput.value = item.aliases;
        const contactInput = element('input', null, { type: 'text', 'aria-label': 'Participant contact' });
        contactInput.value = item.contact;
        const note = existingNames.has(item.name.trim().toLowerCase())
          ? element('span', 'Matches existing name', { class: 'small muted' })
          : element('span', 'New', { class: 'small muted' });
        return { include, nameInput, aliasInput, contactInput, note };
      });
      previewArea.replaceChildren(
        element('p', 'Review before saving. Matching names are flagged, never merged automatically — uncheck duplicates or keep them as separate people.', { class: 'small muted' }),
        table(['Add', 'Name', 'Aliases', 'Direct contact', 'Check'], draftRows.map(r => [r.include, r.nameInput, r.aliasInput, r.contactInput, r.note]))
      );
      updateSubmitLabel();
    }

    form.append(
      element('h3', 'Quick-add people'),
      element('p', 'Paste names one per line (or Name, aliases, contact — comma or tab separated from Google Sheets).', { class: 'small muted' }),
      textarea,
      element('div', [button('Preview rows', buildPreview)], { class: 'row', style: 'gap:8px;margin:8px 0' }),
      previewArea,
      element('div', [saveButton, button('Close', () => editor.replaceChildren())], { class: 'row', style: 'gap:8px;margin-top:12px' }),
      error
    );
    form.onsubmit = event => {
      event.preventDefault();
      error.textContent = '';
      try {
        const selected = draftRows.filter(r => r.include.checked);
        if (!selected.length) throw new Error('Select at least one person to add.');
        const usedIds = new Set(state.data.participants.map(p => p.id));
        const rows = selected.map(r => {
          const personName = r.nameInput.value.trim();
          if (!personName) throw new Error('Every selected person needs a name.');
          let id = quickSlugId(personName);
          while (usedIds.has(id)) id = quickSlugId(personName);
          usedIds.add(id);
          return {
            id,
            name: personName,
            aliases: r.aliasInput.value.trim(),
            contact: r.contactInput.value.trim(),
            collectionContactId: '',
            notes: '',
          };
        });
        submit({ participants: rows }, '', error);
      } catch (exception) { error.textContent = exception.message; }
    };
    editor.replaceChildren(form);
    form.scrollIntoView({ block: 'nearest' });
  }

  function quickAddObligations() {
    const profile = context.currentLeague();
    const defaultLeague = state.data.leagues.find(row => profile?.id && row.draftLabLeagueId === profile.id)?.id || '';
    const form = element('form', null, { class: 'card' });
    const leagueSelect = dropdown(choices('leagues'), defaultLeague, 'Choose a league');
    leagueSelect.setAttribute('aria-label', 'Target league');
    const kindSelect = dropdown(FINANCE_OPTIONS.obligations.kind.map(opt => [opt, humanize(opt)]), 'commissioner_dues', 'Choose type');
    kindSelect.setAttribute('aria-label', 'Obligation type');
    const statusSelect = dropdown(['confirmed', 'review'].map(opt => [opt, humanize(opt)]), 'confirmed', 'Choose status');
    statusSelect.setAttribute('aria-label', 'Obligation status');
    const defaultAmount = element('input', null, { type: 'text', inputmode: 'decimal', placeholder: '50.00', 'aria-label': 'Default amount' });
    const notesInput = element('input', null, { type: 'text', placeholder: 'Optional note for all added rows', 'aria-label': 'Batch notes' });
    const searchInput = element('input', null, { type: 'search', placeholder: 'Filter people', 'aria-label': 'Filter people' });
    const listArea = element('div');
    const error = element('p', '', { class: 'small', role: 'alert' });
    const saveButton = element('button', 'Add selected obligations', { type: 'submit' });

    const controls = element('div', [
      label('League', leagueSelect),
      label('Type', kindSelect),
      label('Default amount ($)', defaultAmount),
      label('Status', statusSelect),
      label('Notes', notesInput),
    ], { style: 'display:grid;gap:10px;grid-template-columns:repeat(auto-fit,minmax(160px,1fr))' });

    const entryRows = state.data.participants
      .slice()
      .sort((a, b) => a.name.localeCompare(b.name))
      .map(person => {
        const check = element('input', null, { type: 'checkbox', 'aria-label': `Select ${person.name}` });
        const amount = element('input', null, { type: 'text', inputmode: 'decimal', placeholder: '0.00', 'aria-label': `Amount for ${person.name}` });
        const statusSpan = element('span', '', { class: 'small muted' });
        return { person, check, amount, statusSpan };
      });

    const hasExisting = personId => state.data.obligations.some(ob =>
      ob.status !== 'void' &&
      ob.leagueId === leagueSelect.value &&
      ob.participantId === personId &&
      ob.kind === kindSelect.value
    );

    function updateLabels() {
      const count = entryRows.filter(item => item.check.checked).length;
      saveButton.disabled = count === 0;
      saveButton.textContent = count ? `Add ${count} ${count === 1 ? 'obligation' : 'obligations'}` : 'Add selected obligations';
      for (const item of entryRows) {
        item.statusSpan.textContent = leagueSelect.value && hasExisting(item.person.id) ? 'Already recorded' : '';
      }
    }

    function applyDefaultToChecked() {
      const val = defaultAmount.value.trim();
      for (const item of entryRows) {
        if (item.check.checked || !item.amount.value.trim()) item.amount.value = val;
      }
    }

    function renderChecklist() {
      const term = searchInput.value.trim().toLowerCase();
      const shown = entryRows.filter(item =>
        !term ||
        item.person.name.toLowerCase().includes(term) ||
        String(item.person.aliases || '').toLowerCase().includes(term)
      );
      if (!entryRows.length) {
        listArea.replaceChildren(element('p', 'Add participants first before creating league dues.', { class: 'small muted' }));
        return;
      }
      listArea.replaceChildren(table(
        ['Add', 'Person', 'Amount ($)', 'Existing'],
        shown.map(item => [
          item.check,
          item.person.aliases ? `${item.person.name} (${item.person.aliases})` : item.person.name,
          item.amount,
          item.statusSpan,
        ])
      ));
      updateLabels();
    }

    for (const item of entryRows) item.check.onchange = updateLabels;
    leagueSelect.onchange = updateLabels;
    kindSelect.onchange = updateLabels;
    searchInput.oninput = renderChecklist;
    defaultAmount.onblur = () => {
      const val = defaultAmount.value.trim();
      if (!val) return;
      for (const item of entryRows) {
        if (!item.amount.value.trim()) item.amount.value = val;
      }
    };

    const batchActions = element('div', [
      searchInput,
      button('Select missing', () => {
        for (const item of entryRows) {
          item.check.checked = !leagueSelect.value || !hasExisting(item.person.id);
          if (item.check.checked && !item.amount.value.trim()) item.amount.value = defaultAmount.value.trim();
        }
        updateLabels();
      }),
      button('Select all', () => {
        for (const item of entryRows) {
          item.check.checked = true;
          if (!item.amount.value.trim()) item.amount.value = defaultAmount.value.trim();
        }
        updateLabels();
      }),
      button('Clear all', () => {
        for (const item of entryRows) item.check.checked = false;
        updateLabels();
      }),
      button('Apply default to checked', applyDefaultToChecked),
    ], { class: 'row', style: 'gap:8px;flex-wrap:wrap;margin:10px 0' });

    form.append(
      element('h3', 'Quick-add league dues'),
      element('p', 'Pick a league, set the default amount, check participants, tweak any exceptions, and save once.', { class: 'small muted' }),
      controls,
      batchActions,
      listArea,
      element('div', [saveButton, button('Close', () => editor.replaceChildren())], { class: 'row', style: 'gap:8px;margin-top:12px' }),
      error
    );
    renderChecklist();

    form.onsubmit = event => {
      event.preventDefault();
      error.textContent = '';
      try {
        if (!leagueSelect.value) throw new Error('Choose a league first.');
        const selected = entryRows.filter(item => item.check.checked);
        if (!selected.length) throw new Error('Select at least one person.');
        const usedIds = new Set(state.data.obligations.map(ob => ob.id));
        const rows = selected.map(item => {
          const amountText = item.amount.value.trim() || defaultAmount.value.trim();
          const cents = centsFromDollars(amountText);
          if (statusSelect.value === 'confirmed' && cents == null) {
            throw new Error(`Enter an amount for ${item.person.name}.`);
          }
          let id = quickSlugId(`ob-${item.person.name}`);
          while (usedIds.has(id)) id = quickSlugId(`ob-${item.person.name}`);
          usedIds.add(id);
          return {
            id,
            leagueId: leagueSelect.value,
            participantId: item.person.id,
            kind: kindSelect.value,
            amountCents: cents,
            status: statusSelect.value,
            notes: notesInput.value.trim(),
          };
        });
        submit({ obligations: rows }, '', error);
      } catch (exception) { error.textContent = exception.message; }
    };
    editor.replaceChildren(form);
    form.scrollIntoView({ block: 'nearest' });
  }

  function control(type, key, value) {
    const options = FINANCE_OPTIONS[type]?.[key];
    if (options) return dropdown(options.map(option => [option, humanize(option)]), value);
    if (key === 'leagueId') return dropdown(choices('leagues'), value, 'Unassigned');
    if (key === 'participantId' || key === 'collectionContactId') return dropdown(choices('participants'), value, 'Unassigned');
    const node = key === 'notes' ? element('textarea') : element('input', null, {
      type: key === 'date' ? 'date' : 'text', ...(key.endsWith('Cents') ? { inputmode: 'decimal' } : {}),
    });
    node.value = key.endsWith('Cents') && value != null ? (value / 100).toFixed(2) : value ?? '';
    return node;
  }

  function label(title, field) {
    return element('label', [element('span', title), field], { style: 'display:grid;gap:4px;min-width:155px' });
  }

  function edit(type, current) {
    const profile = context.currentLeague();
    const form = element('form', null, { class: 'card' });
    const grid = element('div', null, { style: 'display:grid;gap:10px;grid-template-columns:repeat(auto-fit,minmax(180px,1fr))' });
    const defaults = type === 'transactions' ? { date: today(), kind: 'cash_in', status: 'posted' } :
      type === 'obligations' ? { kind: 'commissioner_dues', status: 'review' } : {};
    const closed = type === 'transactions' && current && current.status !== 'proposed';
    const fields = new Map(FINANCE_TABLES[type].filter(key => key !== 'id').map(key => [
      key, control(type, key, current?.[key] ?? defaults[key]),
    ]));
    for (const [key, input] of fields) {
      input.disabled = !!closed;
      grid.append(label(labels[key], input));
    }
    form.append(element('h3', current ? 'Record details' : 'New record'), grid);
    if (current) form.append(element('p', current.id, { class: 'small muted' }));
    if (type === 'leagues' && !current && profile?.id) {
      form.append(button('Use selected Draft Lab league', () => {
        const defaultsFromProfile = {
          name: profile.name, sport: profile.sport || 'nfl', season: /^\d{4}$/.test(String(profile.season)) ? String(profile.season) : '',
          platform: profile.platform || profile._source || '',
          platformLeagueId: profile.yahooLeagueKey || profile.yahooLeagueId || profile._sleeperLeagueId || profile.fantraxLeagueId || '',
          draftLabLeagueId: profile.id,
        };
        for (const [key, value] of Object.entries(defaultsFromProfile)) fields.get(key).value = value;
      }));
    }
    if (type === 'teams') form.append(teamPicker(fields));
    const allocationRows = type === 'transactions' ? transactionAllocations(form, current) : null;
    const error = element('p', '', { class: 'small', role: 'alert' });
    const saveButton = element('button', closed ? 'Save new allocations' : 'Save record', { type: 'submit' });
    const actions = element('div', [saveButton, button('Close', () => editor.replaceChildren())], { class: 'row', style: 'gap:8px;margin-top:12px' });
    if (type === 'transactions' && current && current.status !== 'void') {
      actions.append(button('Void transaction', () => {
        const reason = window.prompt('Why are you voiding this transaction?');
        if (reason?.trim()) submit({ transactions: [{ ...current, status: 'void' }] }, reason, error);
      }));
    }
    if (current?.status === 'void' && type === 'transactions') saveButton.disabled = true;
    form.append(actions, error);
    form.onsubmit = event => {
      event.preventDefault();
      try {
        const id = current?.id || crypto.randomUUID();
        const row = Object.fromEntries([...fields].map(([key, input]) => [
          key, key.endsWith('Cents') ? centsFromDollars(input.value) : input.value,
        ]));
        const changes = { [type]: [{ id, ...row }] };
        if (allocationRows) changes.allocations = allocationRows(id);
        submit(changes, '', error);
      } catch (exception) { error.textContent = exception.message; }
    };
    editor.replaceChildren(form);
    form.scrollIntoView({ block: 'nearest' });
  }

  function teamPicker(fields) {
    const area = element('div', null, { class: 'row', style: 'gap:8px;margin:10px 0;flex-wrap:wrap' });
    const feedback = element('span', '', { class: 'small muted' });
    area.append(button('Load team names from selected league', async () => {
      const profile = context.currentLeague();
      if (!profile?.id) return;
      try {
        const league = state.data.leagues.find(row => row.id === fields.get('leagueId').value);
        if (league?.draftLabLeagueId !== profile.id) throw new Error('Choose a finance league linked to the selected Draft Lab league.');
        const snapshot = await context.snapshot(profile.id);
        const teams = new Map((snapshot?.sourceStatus?.yahoo?.ok ? snapshot.budgets?.teams || [] : []).map(team => [team.teamKey, team.name]));
        const options = [...teams].map(([key, title]) => [key, title || key]);
        for (const owner of profile.owners || []) {
          if (![...teams.values()].includes(owner)) {
            options.push([profile._sleeperLeagueId && profile.ownerSlot?.[owner] ? String(profile.ownerSlot[owner]) : 'name:' + owner, owner]);
          }
        }
        if (!options.length) throw new Error('No saved team names found for this league.');
        const pick = dropdown(options, '', 'Choose a team');
        pick.setAttribute('aria-label', 'Draft Lab team');
        pick.onchange = () => {
          fields.get('teamName').value = options.find(([key]) => key === pick.value)?.[1] || '';
          fields.get('platformTeamId').value = pick.value.startsWith('name:') ? '' : pick.value;
        };
        area.querySelector('select')?.remove();
        area.append(pick);
        feedback.textContent = 'Choose a team, then select its participant.';
      } catch (error) { feedback.textContent = error.message; }
    }), feedback);
    return area;
  }

  function transactionAllocations(form, current) {
    const group = element('div');
    const inputs = [];
    function add(row) {
      const options = state.data.obligations.map(ob => [ob.id, [
        name('participants', ob.participantId), name('leagues', ob.leagueId), humanize(ob.kind), dollars(ob.amountCents), ob.id,
      ].filter(Boolean).join(' / ')]);
      const obligation = dropdown(options, row?.obligationId, 'Choose an obligation');
      const amount = control('allocations', 'amountCents', row?.amountCents);
      obligation.disabled = amount.disabled = !!row && current.status !== 'proposed';
      const entry = { row, obligation, amount };
      inputs.push(entry);
      const line = element('div', [label('Obligation', obligation), label('Allocated amount', amount)], {
        class: 'row', style: 'gap:8px;align-items:end;margin:7px 0;flex-wrap:wrap',
      });
      if (!row) line.append(button('Remove', () => { inputs.splice(inputs.indexOf(entry), 1); line.remove(); }));
      group.append(line);
    }
    for (const row of state.data.allocations.filter(row => row.transactionId === current?.id)) add(row);
    form.append(element('h4', 'Allocations'),
      element('p', 'Cash can remain unallocated. Record who the cash covered in Notes if someone else sent or received it. Offsets and withholding require matching amounts on both sides.', { class: 'small muted' }), group);
    if (!current || (current.status !== 'void' && (current.status === 'proposed' || current.kind.startsWith('cash_')))) {
      form.append(button('Add allocation', () => add()));
    }
    return transactionId => inputs.map(({ row, obligation, amount }) => ({
      id: row?.id || crypto.randomUUID(), transactionId, obligationId: obligation.value, amountCents: centsFromDollars(amount.value),
    }));
  }

  async function submit(changes, reason, output) {
    if (saving) return;
    saving = true;
    output.textContent = 'Saving…';
    try {
      state = await api('', { mode: 'edit', revision: state.revision, requestId: crypto.randomUUID(), changes, reason });
      status.textContent = 'Ledger saved.';
      render();
    } catch (error) { output.textContent = error.message; }
    finally { saving = false; }
  }

  async function renderHistory() {
    const target = element('div', [element('p', 'Loading history…')]);
    surface.append(target);
    const appendEvents = async before => {
      try {
        const { events } = await api('/history' + (before ? '?before=' + before : ''));
        if (!before) target.replaceChildren();
        if (!events.length) target.append(element('p', before ? 'No earlier changes.' : 'No changes yet.'));
        for (const event of events) {
          const counts = Object.entries(event.counts).filter(([, count]) => count).map(([type, count]) => FINANCE_TABS[type] + ' ' + count).join(', ');
          const details = element('details', [
            element('summary', new Date(event.date).toLocaleString() + ' · ' + humanize(event.mode) + ' · ' + counts),
            element('p', event.reason || ''), element('pre', JSON.stringify(event.changes, null, 2), { class: 'scroll' }),
          ]);
          target.append(details);
        }
        if (events.length === 25) target.append(button('Load earlier changes', event => {
          event.currentTarget.remove();
          appendEvents(events.at(-1).revision);
        }));
      } catch (error) { target.append(element('p', error.message)); }
    };
    await appendEvents();
  }

  function renderTransfer() {
    const file = element('input', null, { type: 'file', accept: '.csv,.json', multiple: '', 'aria-label': 'Finance import files' });
    const info = element('p', '', { role: 'status' });
    const commit = button('Import reviewed rows', async () => {
      if (!pendingImport || saving) return;
      saving = true;
      commit.disabled = true;
      try {
        state = await api('', pendingImport);
        pendingImport = null;
        status.textContent = 'Import complete.';
        render();
      } catch (error) { info.textContent = error.message; commit.disabled = false; }
      finally { saving = false; }
    });
    commit.disabled = true;
    const preview = button('Preview import', async () => {
      pendingImport = null;
      commit.disabled = true;
      preview.disabled = true;
      file.disabled = true;
      try {
        if (!file.files.length) throw new Error('Choose the ledger JSON or CSV files first.');
        if ([...file.files].reduce((sum, item) => sum + item.size, 0) > 600000) throw new Error('Import exceeds the size limit.');
        let changes = {};
        for (const item of file.files) {
          const text = await item.text();
          if (item.name.toLowerCase().endsWith('.json')) {
            if (file.files.length !== 1) throw new Error('Import a JSON backup on its own.');
            const backup = JSON.parse(text);
            if (backup.version !== 1 || !backup.records) throw new Error('Unsupported finance backup.');
            changes = backup.records;
          } else {
            const [type, rows] = readFinanceCsv(text);
            if (changes[type]) throw new Error('Choose one CSV per source tab.');
            changes[type] = rows;
          }
        }
        const body = { mode: 'import', revision: state.revision, requestId: crypto.randomUUID(), changes };
        const { counts } = await api('?preview=1', body);
        const entries = Object.entries(counts).filter(([, count]) => count);
        info.textContent = entries.length ? entries.map(([key, count]) => FINANCE_TABS[key] + ' ' + count).join(', ') : 'All records already exist.';
        if (entries.length) { pendingImport = body; commit.disabled = false; }
      } catch (error) { info.textContent = error.message; }
      finally { preview.disabled = file.disabled = false; }
    });
    file.onchange = () => { pendingImport = null; commit.disabled = true; info.textContent = ''; };
    const exportType = dropdown(Object.entries(FINANCE_TABS), 'participants', 'Choose a source tab');
    exportType.setAttribute('aria-label', 'CSV export tab');
    surface.append(element('p', 'In Google Sheets, download each source tab as CSV. Select the CSV files together and preview the import. Stable record IDs identify each row.', { class: 'small muted' }),
      element('div', [file, preview, commit], { class: 'row', style: 'gap:8px;flex-wrap:wrap' }), info,
      element('div', [exportType, button('Download tab CSV', () => {
        if (exportType.value) download(FINANCE_TABS[exportType.value] + '.csv', financeCsv(exportType.value, state.data[exportType.value]), 'text/csv');
      }), button('Download blank CSV template', () => {
        if (exportType.value) download(FINANCE_TABS[exportType.value] + '-template.csv', financeCsv(exportType.value, []), 'text/csv');
      }), button('Download ledger JSON', () => download('Draft-Lab-finance.json', JSON.stringify({ version: 1, records: state.data }, null, 2), 'application/json'))],
      { class: 'row', style: 'gap:8px;flex-wrap:wrap' }),
      element('h3', 'CSV format reference'),
      table(['Tab', 'Columns', 'Notes'], Object.entries(FINANCE_TABLES).map(([key, cols]) => [
        FINANCE_TABS[key],
        cols.join(', '),
        csvFormatNotes[key] || '',
      ])));
  }

  return { load };
}
