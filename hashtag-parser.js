// Shared Hashtag Basketball HTML parser and strict sanitizer for private,
// personal-only ROS/BLEND/STREAM projection snapshots.
// Reused by worker.js and scripts/sync-hashtag-plus.mjs (local Mac mini sync)
// so both parse the exact same ASP.NET GridView table format with zero drift.

export const HASHTAG_MODES = [
  'ros',
  'blend7',
  'blend14',
  'blend30',
  'stream7',
  'stream14',
  'stream30',
];

export const HASHTAG_ROS_PREFIX = 'nba:ros:hashtag-plus:';

export function hashtagRosKey(mode) {
  return HASHTAG_ROS_PREFIX + mode;
}

function nbaText(html) {
  return String(html || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&#39;|&#039;/g, "'")
    .replace(/&[a-z#0-9]+;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function nbaNum(v) {
  const x = Number(String(v || '').replace(/,/g, ''));
  return Number.isFinite(x) ? x : NaN;
}

export function extractHashtagUpdatedAt(html) {
  const m = String(html || '').match(/Updated:\s*([^<\n]{4,60}?)(?:\s+by\b|<)/i);
  return m ? nbaText(m[1]) : null;
}

// Parses Hashtag Basketball's ASP.NET GridView (`ContentPlaceHolder1_GridView1`).
// Per-game rates are multiplied by projected GP to match the rest of Draft Lab's
// season-total projection format.
export function parseNbaHashtag(html) {
  const parts = String(html).split(/ContentPlaceHolder1_GridView1_HyperLink1_\d+"/).slice(1);
  const pct = (cell) => {
    const m = nbaText(cell).match(/([\d.]+)\s*\(([\d.]+)\/([\d.]+)\)/);
    return m ? [Number(m[2]), Number(m[3])] : [NaN, NaN];
  };
  return parts.map((chunk) => {
    const nameMatch = chunk.match(/>([^<]+)<\/a>/);
    const rest = chunk.split('</td>').slice(1).join('</td>');
    const cells = (rest.match(/<td[^>]*>[\s\S]*?<\/td>/g) || []).map((c) => c.replace(/^<td[^>]*>|<\/td>$/g, ''));
    if (!nameMatch || cells.length < 15) return null;
    const gp = nbaNum(nbaText(cells[3]));
    if (!Number.isFinite(gp) || gp <= 0) return null;
    const [fgm, fga] = pct(cells[5]), [ftm, fta] = pct(cells[6]);
    const per = (i) => nbaNum(nbaText(cells[i])) * gp;
    return {
      name: nbaText(nameMatch[1]),
      team: nbaText(cells[2]),
      pos: nbaText(cells[1]).replace(/,/g, '/'),
      gp,
      min: nbaNum(nbaText(cells[4])) * gp,
      tpm: per(7),
      pts: per(8),
      reb: per(9),
      ast: per(10),
      stl: per(11),
      blk: per(12),
      to: per(13),
      fgm: fgm * gp,
      fga: fga * gp,
      ftm: ftm * gp,
      fta: fta * gp,
    };
  }).filter((row) => row && row.name && Number.isFinite(row.pts));
}

const STAT_KEYS = ['gp', 'min', 'tpm', 'pts', 'reb', 'ast', 'stl', 'blk', 'to', 'fgm', 'fga', 'ftm', 'fta'];

// Strict field allowlist: drops any unexpected properties so stray metadata,
// cookies, or personal details can never be persisted in KV.
export function sanitizeHashtagRow(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const name = String(raw.name || '').trim().slice(0, 80);
  const gp = Number(raw.gp);
  const pts = Number(raw.pts);
  if (!name || !Number.isFinite(gp) || gp <= 0 || !Number.isFinite(pts)) return null;
  const out = {
    name,
    team: String(raw.team || '').trim().toUpperCase().slice(0, 8),
    pos: String(raw.pos || '').trim().toUpperCase().slice(0, 24),
  };
  for (const k of STAT_KEYS) {
    const v = Number(raw[k]);
    out[k] = Number.isFinite(v) ? Math.round(v * 1000) / 1000 : 0;
  }
  return out;
}

export function validateHashtagSnapshot(body, nowIso = new Date().toISOString()) {
  if (!body || typeof body !== 'object') return { error: 'Expected JSON object body.' };
  const mode = String(body.mode || '').toLowerCase().trim();
  if (!HASHTAG_MODES.includes(mode)) {
    return { error: `Invalid mode. Use one of: ${HASHTAG_MODES.join(', ')}.` };
  }
  if (!Array.isArray(body.rows) || !body.rows.length) {
    return { error: 'Expected non-empty rows array.' };
  }
  if (body.rows.length > 1200) {
    return { error: 'Too many rows (max 1200).' };
  }
  const rows = body.rows.map(sanitizeHashtagRow).filter(Boolean);
  if (!rows.length) return { error: 'No valid player rows after sanitization.' };
  const sourceUpdatedAt = typeof body.sourceUpdatedAt === 'string'
    ? body.sourceUpdatedAt.trim().slice(0, 60) || null
    : null;
  return {
    snapshot: {
      mode,
      source: 'hashtag-plus-personal',
      sourceUpdatedAt,
      updatedAt: nowIso,
      count: rows.length,
      rows,
    },
  };
}
