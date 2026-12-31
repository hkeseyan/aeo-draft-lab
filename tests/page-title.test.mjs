import assert from 'node:assert';
import fs from 'node:fs';

const html = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const match = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
assert.ok(match, 'public/index.html should have a <title> element');
assert.ok(match[1].trim().length > 0, 'title should not be empty');
