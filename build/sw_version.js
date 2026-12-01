// The app's build manifest, kept in sync with the files in app/ (run before every commit; CI checks it):
//   app/sw.js       const V = 'rb-<hash of everything the app ships>'  -> phones pick up every change
//                   const SHELL = [...]                                 -> what works offline after the first visit
//   app/index.html  <link rel="modulepreload"> for every module          -> no import waterfall on the first visit
// Usage: node build/sw_version.js           check (exit 1 if anything is stale)
//        node build/sw_version.js --write   update the files
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = fileURLToPath(new URL('../app/', import.meta.url));
const SW = join(APP, 'sw.js'), INDEX = join(APP, 'index.html');
const rel = p => relative(APP, p).split(sep).join('/');
function walk(dir, out = []) {           // like Python's os.walk with sorted names (same hash as before)
  const ents = readdirSync(dir, { withFileTypes: true });
  ents.filter(e => e.isFile() && !e.name.startsWith('.')).map(e => e.name).sort().forEach(f => out.push(join(dir, f)));
  ents.filter(e => e.isDirectory() && !e.name.startsWith('.')).map(e => e.name).sort().forEach(d => walk(join(dir, d), out));
  return out;
}
const files = walk(APP);
const modules = files.filter(p => rel(p).startsWith('src/') && p.endsWith('.js'));
const preloadable = modules.filter(p => !rel(p).startsWith('src/workers/')).map(p => '/' + rel(p)).sort((a, b) => (a === '/src/main.js' ? -1 : b === '/src/main.js' ? 1 : a.localeCompare(b)));

// 1) index.html: modulepreload block
const index = readFileSync(INDEX, 'utf8');
const block = '<!-- modulepreload:start -->\n' + preloadable.map(m => `<link rel="modulepreload" href="${m}">`).join('\n') + '\n<!-- modulepreload:end -->';
const newIndex = index.replace(/<!-- modulepreload:start -->[\s\S]*?<!-- modulepreload:end -->/, block);

// 2) sw.js: shell list (core files + every module), 3) version hash over everything except sw.js
const CORE = ['./', 'index.html', 'plausible-init.js', 'style.css', 'manifest.json', 'icon.svg', 'icon-192.png', 'icon-512.png',
  'data/rules.json', 'data/reminders.json', 'data/cards.json', 'data/names-de.json', 'data/concepts.json', 'data/symbols.css', 'data/symbols.json', 'data/popular.json',
  'locales/en.json', 'locales/de.json', 'fonts/serif.woff2', 'fonts/serif-italic.woff2', 'fonts/sans.woff2'];
const shell = CORE.concat(modules.map(rel));
const h = createHash('sha256');
for (const p of files) { if (p === SW) continue; h.update(rel(p) + '\0'); h.update(p === INDEX ? newIndex : readFileSync(p)); }
const sw = readFileSync(SW, 'utf8');
const newSw = sw.replace(/^const V = '[^']*';/m, `const V = 'rb-${h.digest('hex').slice(0, 10)}';`)
  .replace(/^const SHELL = \[[\s\S]*?\];/m, 'const SHELL = [\n' + shell.map(f => `  '${f}',`).join('\n') + '\n];');

if (process.argv.includes('--write')) {
  writeFileSync(INDEX, newIndex); writeFileSync(SW, newSw);
  console.log(newSw.match(/^const V = '[^']*';/m)[0], `· ${modules.length} modules`);
} else if (newIndex !== index || newSw !== sw) {
  console.log('app/sw.js or app/index.html is stale – run: node build/sw_version.js --write'); process.exit(1);
} else console.log('build manifest ok:', sw.match(/^const V = '[^']*';/m)[0], `· ${modules.length} modules`);
