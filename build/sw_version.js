// Service-worker cache version and offline file list, kept in sync with app/ (CI and Cloudflare's build check it):
//   const V = 'rb-<hash of the app's sources and data>'  -> phones pick up every change
//   const SHELL = [...]                                     -> what works offline after the first visit
// The bundles (app.js, cards-worker.js) are build output from app/src, so the hash covers app/src instead.
// Usage: node build/sw_version.js           check (exit 1 if app/sw.js is stale)
//        node build/sw_version.js --write   update app/sw.js
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = fileURLToPath(new URL('../app/', import.meta.url));
const SW = join(APP, 'sw.js');
const BUILT = new Set(['app.js', 'app.js.map', 'cards-worker.js', 'cards-worker.js.map']);
const rel = p => relative(APP, p).split(sep).join('/');
function walk(dir, out = []) {
  const ents = readdirSync(dir, { withFileTypes: true });
  ents.filter(e => e.isFile() && !e.name.startsWith('.')).map(e => e.name).sort().forEach(f => out.push(join(dir, f)));
  ents.filter(e => e.isDirectory() && !e.name.startsWith('.')).map(e => e.name).sort().forEach(d => walk(join(dir, d), out));
  return out;
}
const files = walk(APP).filter(p => p !== SW && !BUILT.has(rel(p)));
const SHELL = ['./', 'index.html', 'app.js', 'cards-worker.js', 'plausible-init.js', 'style.css', 'manifest.json', 'icon.svg', 'icon-192.png', 'icon-512.png',
  'data/rules.json', 'data/reminders.json', 'data/cards.json', 'data/names-de.json', 'data/concepts.json', 'data/symbols.css', 'data/symbols.json', 'data/popular.json',
  'locales/en.json', 'locales/de.json', 'fonts/serif.woff2', 'fonts/serif-italic.woff2', 'fonts/sans.woff2'];
const h = createHash('sha256');
for (const p of files) { h.update(rel(p) + '\0'); h.update(readFileSync(p)); }
const sw = readFileSync(SW, 'utf8');
const next = sw.replace(/^const V = '[^']*';/m, `const V = 'rb-${h.digest('hex').slice(0, 10)}';`)
  .replace(/^const SHELL = \[[\s\S]*?\];/m, 'const SHELL = [\n' + SHELL.map(f => `  '${f}',`).join('\n') + '\n];');
const v = next.match(/^const V = '[^']*';/m)[0];
if (process.argv.includes('--write')) { writeFileSync(SW, next); console.log(v); }
else if (next !== sw) { console.log('app/sw.js is stale – run: node build/sw_version.js --write'); process.exit(1); }
else console.log('sw version ok:', v);
