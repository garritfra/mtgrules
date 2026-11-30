// Design-system lint: raw values belong in the token layers of app/style.css, nowhere else.
// Fails on: hex / rgb() colours, px font sizes, px border radii above 2px outside layers 1–2,
// and on inline style="" attributes in app.js (except the two data-driven ones).
const fs = require('fs'), path = require('path');
const css = fs.readFileSync(path.join(__dirname, '..', 'app', 'style.css'), 'utf8');
const js = fs.readFileSync(path.join(__dirname, '..', 'app', 'app.js'), 'utf8');
const cut = css.indexOf('/* ---------- 3 · base');
if (cut < 0) { console.log('check_css: marker "3 · base" not found'); process.exit(1); }
const head = css.slice(0, cut), body = css.slice(cut), errs = [];
const lineOf = i => css.slice(0, cut + i).split('\n').length;
const scan = (re, msg) => { let m; while ((m = re.exec(body))) errs.push(`style.css:${lineOf(m.index)} ${msg}: ${m[0].trim()}`); };
scan(/#[0-9a-fA-F]{3,8}\b(?![^{]*\{)/g, 'raw colour');
scan(/rgba?\([^)]*\)/g, 'raw colour');
scan(/font-size:\s*[\d.]+px/g, 'px font size (use --fs-*)');
scan(/font:\s*(?:[a-z0-9]+\s+)*?[\d.]+px/g, 'px font size (use --fs-*)');
scan(/border-radius:\s*(?:[^;}]*\s)?(?:[3-9]|\d{2,})px/g, 'px radius (use --r-*)');
const tokens = new Set([...head.matchAll(/(--[a-z0-9-]+)\s*:/g)].map(m => m[1]));
for (const m of body.matchAll(/var\((--[a-z0-9-]+)/g)) if (!tokens.has(m[1]) && !['--art', '--bar-h'].includes(m[1])) errs.push(`style.css: unknown token ${m[1]}`);
const inline = [...js.matchAll(/style="([^"]*)"/g)].map(m => m[1]).filter(s => !/^--art:|^width:\$\{/.test(s));
inline.forEach(s => errs.push(`app.js: inline style="${s}" – use a class`));
if (errs.length) { console.log(errs.join('\n')); console.log(`\ncheck_css: ${errs.length} problem(s)`); process.exit(1); }
console.log(`check_css ok: ${tokens.size} tokens, no raw values outside the token layers`);
