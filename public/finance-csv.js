import { FINANCE_TABLES } from './finance-ledger.js';

export function centsFromDollars(value) {
  const text = String(value ?? '').trim();
  if (!text) return null;
  if (!/^\d+(?:\.\d{1,2})?$/.test(text)) throw new Error('Enter a dollar amount with at most two decimal places.');
  const [whole, decimal = ''] = text.split('.');
  return Number(whole) * 100 + Number(decimal.padEnd(2, '0'));
}

function parseCsv(text) {
  const rows = [];
  let row = [], cell = '', quoted = false, closed = false;
  text = text.replace(/^\uFEFF/, '');
  for (let index = 0; index < text.length; index++) {
    const ch = text[index];
    if (quoted) {
      if (ch === '"' && text[index + 1] === '"') { cell += '"'; index++; }
      else if (ch === '"') { quoted = false; closed = true; }
      else cell += ch;
    } else if (ch === ',' || ch === '\n' || ch === '\r') {
      row.push(cell);
      cell = '';
      closed = false;
      if (ch !== ',') { rows.push(row); row = []; }
      if (ch === '\r' && text[index + 1] === '\n') index++;
    } else if (ch === '"' && !cell && !closed) {
      quoted = true;
    } else if (closed || ch === '"') {
      throw new Error('Invalid CSV quoting.');
    } else {
      cell += ch;
    }
  }
  if (quoted) throw new Error('Unclosed CSV field.');
  if (row.length || cell || closed) rows.push([...row, cell]);
  return rows;
}

const escapedFormula = /^'+[\s]*[=+@-]/;
const formulaText = /^'*[\s]*[=+@-]/;

export function financeCsv(table, rows) {
  return [FINANCE_TABLES[table], ...rows.map(row => FINANCE_TABLES[table].map(key => {
    const value = row[key];
    return typeof value === 'string' && formulaText.test(value) ? "'" + value : value;
  }))].map(row => row.map(value => '"' + String(value ?? '').replaceAll('"', '""') + '"').join(',')).join('\r\n') + '\r\n';
}

export function readFinanceCsv(text) {
  const matrix = parseCsv(text);
  const headerIndex = matrix.findIndex(row => row.includes('id'));
  if (headerIndex < 0) throw new Error('No finance table header found.');
  const header = matrix[headerIndex];
  const [table, fields] = Object.entries(FINANCE_TABLES).find(([, keys]) => keys.every(key => header.includes(key))) ?? [];
  if (!table) throw new Error('This CSV is missing finance import columns.');
  if (fields.some(key => header.indexOf(key) !== header.lastIndexOf(key))) throw new Error('Duplicate CSV columns.');
  const result = [];
  for (let index = headerIndex + 1; index < matrix.length; index++) {
    const row = matrix[index];
    const id = row[header.indexOf('id')];
    const input = fields.map(key => row[header.indexOf(key)] ?? '');
    if (!input.some(value => value.trim())) continue;
    if (!id?.trim()) throw new Error('Missing record ID in CSV row ' + (index + 1));
    const entries = fields.map((key, i) => {
      const value = input[i];
      if (key === 'date') {
        const usDate = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value.trim());
        if (usDate) {
          const [, month, day, year] = usDate;
          return [key, [year, month.padStart(2, '0'), day.padStart(2, '0')].join('-')];
        }
      }
      if (!key.endsWith('Cents')) return [key, escapedFormula.test(value) ? value.slice(1) : value];
      if (!value) return [key, null];
      if (!/^\d+$/.test(value)) throw new Error('Use integer cents in CSV row ' + (index + 1));
      return [key, Number(value)];
    });
    result.push(Object.fromEntries(entries));
  }
  return [table, result];
}
