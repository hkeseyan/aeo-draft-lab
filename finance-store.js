import { applyFinanceChanges, emptyFinance } from './public/finance-ledger.js';

const LIMIT_BYTES = 600_000;
const response = (body, status = 200) => Response.json(body, {
  status, headers: { 'Cache-Control': 'no-store' },
});

export class FinanceLedger {
  constructor(context) {
    this.storage = context.storage;
    this.sql = this.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS ledger (revision INTEGER PRIMARY KEY, data TEXT NOT NULL)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS history (revision INTEGER PRIMARY KEY, request_id TEXT UNIQUE NOT NULL, submitted TEXT NOT NULL, event TEXT NOT NULL)');
  }

  snapshot() {
    const [row] = this.sql.exec('SELECT revision, data FROM ledger').toArray();
    return row ? { revision: row.revision, data: JSON.parse(row.data) } : { revision: 0, data: emptyFinance() };
  }

  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === '/api/finance/history' && request.method === 'GET') {
      const before = Number(url.searchParams.get('before')) || Number.MAX_SAFE_INTEGER;
      const rows = this.sql.exec('SELECT event FROM history WHERE revision < ? ORDER BY revision DESC LIMIT 25', before).toArray();
      return response({ events: rows.map(row => JSON.parse(row.event)) });
    }
    if (url.pathname !== '/api/finance') return response({ error: 'Method unavailable.' }, 405);
    if (request.method === 'GET') return response(this.snapshot());
    if (request.method !== 'POST') return response({ error: 'Method unavailable.' }, 405);
    if (Number(request.headers.get('content-length')) > LIMIT_BYTES) return response({ error: 'Import exceeds the size limit.' }, 413);
    const raw = await request.text();
    if (new TextEncoder().encode(raw).length > LIMIT_BYTES) return response({ error: 'Import exceeds the size limit.' }, 413);
    let body;
    try {
      body = JSON.parse(raw);
    } catch {
      return response({ error: 'Invalid JSON.' }, 400);
    }
    if (!body || !Number.isSafeInteger(body.revision) || typeof body.requestId !== 'string' ||
        !/^[A-Za-z0-9-]{16,100}$/.test(body.requestId) || !['edit', 'import'].includes(body.mode) ||
        (body.reason != null && (typeof body.reason !== 'string' || body.reason.length > 2000))) {
      return response({ error: 'Revision, request ID and mode are required.' }, 400);
    }
    const reason = body.reason?.trim() || '';
    return this.storage.transactionSync(() => {
      const previous = this.snapshot();
      const [receipt] = this.sql.exec('SELECT submitted FROM history WHERE request_id = ?', body.requestId).toArray();
      if (receipt) {
        if (receipt.submitted !== raw) return response({ error: 'Request ID already used.' }, 409);
        return response(previous);
      }
      if (body.revision !== previous.revision) {
        return response({ error: 'The ledger changed. Reload before saving.', revision: previous.revision }, 409);
      }
      let result;
      try {
        result = applyFinanceChanges(previous.data, body.changes, { insertOnly: body.mode === 'import', reason });
      } catch (error) {
        return response({ error: error.message }, 422);
      }
      const counts = Object.fromEntries(Object.entries(result.applied).map(([table, rows]) => [table, rows.length]));
      if (url.searchParams.get('preview') === '1') return response({ counts, revision: previous.revision });
      if (!Object.values(counts).some(Boolean)) return response(previous);
      const next = JSON.stringify(result.data);
      if (new TextEncoder().encode(next).length > LIMIT_BYTES) {
        return response({ error: 'Ledger exceeds the storage limit.' }, 413);
      }
      const revision = previous.revision + 1;
      const event = { revision, date: new Date().toISOString(), mode: body.mode, reason, counts, changes: result.applied };
      this.sql.exec('DELETE FROM ledger');
      this.sql.exec('INSERT INTO ledger (revision, data) VALUES (?, ?)', revision, next);
      this.sql.exec('INSERT INTO history (revision, request_id, submitted, event) VALUES (?, ?, ?, ?)',
        revision, body.requestId, raw, JSON.stringify(event));
      return response({ revision, data: result.data });
    });
  }
}
