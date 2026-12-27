// Local Mac mini helper: parses a signed-in Hashtag+ projections HTML page
// (never runs on Cloudflare Workers; never handles or stores login cookies)
// and uploads a strictly sanitized, private personal-only snapshot to Draft Lab.
//
// Usage:
//   node scripts/sync-hashtag-plus.mjs --html page.html --mode ros --dry-run
//   HASHTAG_SYNC_TOKEN=... node scripts/sync-hashtag-plus.mjs --html page.html --mode blend14
//   cat page.html | HASHTAG_SYNC_TOKEN=... node scripts/sync-hashtag-plus.mjs --stdin --mode stream7
import fs from 'node:fs';
import { HASHTAG_MODES, extractHashtagUpdatedAt, parseNbaHashtag } from '../hashtag-parser.js';

function parseArgs(argv) {
  const out = { mode: 'ros', url: 'https://aeo-draft-lab.hkeseyan.workers.dev', dryRun: false, stdin: false, html: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--dry-run') out.dryRun = true;
    else if (a === '--stdin') out.stdin = true;
    else if (a === '--mode' && argv[i + 1]) out.mode = argv[++i].toLowerCase();
    else if (a === '--html' && argv[i + 1]) out.html = argv[++i];
    else if (a === '--url' && argv[i + 1]) out.url = argv[++i].replace(/\/+$/, '');
    else throw new Error(`Unknown or incomplete argument: ${a}`);
  }
  return out;
}

async function readStdin() {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  return Buffer.concat(chunks).toString('utf8');
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!HASHTAG_MODES.includes(args.mode)) {
    throw new Error(`Invalid --mode "${args.mode}". Use one of: ${HASHTAG_MODES.join(', ')}.`);
  }
  if (!args.html && !args.stdin) {
    throw new Error('Pass --html <file> or --stdin.');
  }
  const html = args.stdin ? await readStdin() : fs.readFileSync(args.html, 'utf8');
  const rows = parseNbaHashtag(html);
  if (!rows.length) {
    throw new Error('Parsed 0 rows. Confirm the HTML is from a signed-in Hashtag+ projections table.');
  }
  const sourceUpdatedAt = extractHashtagUpdatedAt(html);
  if (args.dryRun) {
    console.log(JSON.stringify({
      dryRun: true,
      mode: args.mode,
      count: rows.length,
      sourceUpdatedAt,
      sampleNames: rows.slice(0, 3).map((r) => r.name),
    }));
    return;
  }
  const token = process.env.HASHTAG_SYNC_TOKEN;
  if (!token) {
    throw new Error('Set HASHTAG_SYNC_TOKEN in the environment (never pass secrets on the command line).');
  }
  const target = `${args.url}/api/nba/ros-projections`;
  const resp = await fetch(target, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      'x-sync-token': token,
    },
    body: JSON.stringify({ mode: args.mode, sourceUpdatedAt, rows }),
  });
  const body = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(`Upload failed (${resp.status}): ${body.error || 'unknown error'}`);
  }
  console.log(JSON.stringify(body));
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
