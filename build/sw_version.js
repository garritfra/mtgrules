// Same as build/sw_version.py --check, in Node (Cloudflare's build image only guarantees Node).
// Hash of every file in app/ except sw.js and dotfiles, walked like Python's os.walk with sorted names.
// Usage: node build/sw_version.js [--write]
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const APP = path.join(__dirname, '..', 'app'), SW = path.join(APP, 'sw.js');
const h = crypto.createHash('sha256');
(function walk(dir) {
  const ents = fs.readdirSync(dir, { withFileTypes: true });
  const files = ents.filter(e => e.isFile() && !e.name.startsWith('.')).map(e => e.name).sort();
  const dirs = ents.filter(e => e.isDirectory() && !e.name.startsWith('.')).map(e => e.name).sort();
  for (const f of files) {
    const p = path.join(dir, f); if (p === SW) continue;
    h.update(path.relative(APP, p).split(path.sep).join('/') + '\0'); h.update(fs.readFileSync(p));
  }
  dirs.forEach(d => walk(path.join(dir, d)));
})(APP);
const want = `const V = 'rb-${h.digest('hex').slice(0, 10)}';`;
const sw = fs.readFileSync(SW, 'utf8'), cur = (sw.match(/^const V = '[^']*';/m) || [''])[0];
if (process.argv.includes('--write')) { fs.writeFileSync(SW, sw.replace(cur, want)); console.log(want); }
else if (cur !== want) { console.log(`app/sw.js is stale: ${cur} – run python3 build/sw_version.py`); process.exit(1); }
else console.log('sw version ok:', cur);
