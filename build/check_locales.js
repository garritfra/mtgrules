// Checks interface translations: every locale must have the same keys as en.json and keep its {placeholders}.
// Usage: node build/check_locales.js   (exit code 1 on missing keys)
const fs = require('fs'), path = require('path');
const dir = path.join(__dirname, '../app/locales');
const en = JSON.parse(fs.readFileSync(path.join(dir, 'en.json'), 'utf8'));
const vars = s => (s.match(/\{\w+\}/g) || []).sort().join(',');
let bad = 0;
const app = fs.readFileSync(path.join(__dirname, '../app/app.js'), 'utf8');
const used = new Set([...app.matchAll(/\bt\('([\w.]*\w)'\s*[,)]/g)].map(m => m[1]).filter(k => k !== 'key'));
used.forEach(k => { if (!(k in en)) { console.log('en.json: missing key used in app.js:', k); bad++; } });
for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.json') && f !== 'en.json')) {
  const loc = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
  const miss = Object.keys(en).filter(k => !(k in loc)), extra = Object.keys(loc).filter(k => !(k in en));
  const pv = Object.keys(en).filter(k => k in loc && vars(en[k]) !== vars(loc[k]));
  if (miss.length) { console.log(f + ': missing (English is shown instead):', miss.join(', ')); bad++; }
  if (extra.length) console.log(f + ': unused keys:', extra.join(', '));
  if (pv.length) { console.log(f + ': placeholder mismatch:', pv.join(', ')); bad++; }
  if (!app.includes("'" + f.replace('.json', '') + "':") && !new RegExp('\\b' + f.replace('.json', '') + ": '").test(app)) console.log(f + ': not listed in LOCALES in app.js');
  console.log(f + ':', Object.keys(en).length - miss.length + '/' + Object.keys(en).length, 'keys');
}
if (!app.includes('locales/') ) bad++;
process.exit(bad ? 1 : 0);
