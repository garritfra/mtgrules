// node build/test.js – v2 logic checks against the real data
const RB = require('../app/logic.js');
const R = require('../app/data/rules.json');
const REM = require('../app/data/reminders.json');
const fs = require('fs');
RB.init(R);
let fail = 0;
const ok = (c, msg) => { if (!c) { fail++; console.log('FAIL', msg); } };

// 1) interaction ranking: decisive rule in top 3 (PRD v1 validation cases)
const cases = [
  ['Deathtouch', 'Indestructible', ['704.5h', '702.12b']],
  ['Deathtouch', 'Trample', ['702.19b', '702.2c']],
  ['Double Strike', 'First Strike', ['702.4b', '702.7b', '510.4']],
  ['Flying', 'Reach', ['702.9b', '702.17b']],
  ['Menace', 'Flying', ['702.111b', '702.9b']],
  ['Lifelink', 'Infect', ['702.90b', '702.90c', '702.15b']],
  ['Lifelink', 'Double Strike', ['510.4', '702.15b']],
  ['Trample', 'Protection', ['702.19b', '702.16e']],
  ['Indestructible', 'Sacrifice', ['701.21a', '702.12b']],
  ['Shroud', 'Equip', ['702.18a', '702.6a']],
];
let top3 = 0;
for (const [a, b, dec] of cases) {
  const r = RB.interact({ kws: [a] }, { kws: [b] });
  const pos = dec.map(d => r.findIndex(x => x.n === d));
  const best = Math.min(...pos.filter(p => p >= 0));
  const hit = best >= 0 && best < 3; top3 += hit;
  console.log((hit ? 'top3 ' : 'MISS ') + `${a} × ${b}: best decisive at #${best + 1} | top: ` + r.slice(0, 4).map(x => `${x.n}(${x.s}:${x.why[0]})`).join('  '));
}
console.log(`decisive rule in top 3: ${top3}/10`);
ok(top3 >= 8, 'interaction benchmark');

// 2) inline linker
const extra = {};
for (const k in REM) for (const l in REM[k]) if (REM[k][l].name) extra[REM[k][l].name.toLowerCase()] = k;
RB.buildLinker(extra);
const show = t => RB.linkify(t).map(x => typeof x === 'string' ? x : `[${x.text}→${x.id}]`).join('');
console.log(show('Flying, first strike. Creatures you control have trample and lifelink as long as you are the monarch.'));
console.log(show('Fliegend, Erstschlag, Wachsamkeit'));
{ // issue #8: printed text in another language only links that language's keyword names (German "dies" ≠ English "die")
  const el = {}; for (const k in REM) for (const l in REM[k]) { const n = (REM[k][l].name || '').toLowerCase(); if (n) (el[n] = el[n] || {})[l] = 1; }
  RB.buildLinker(extra, el);
  const ids = (s, lang) => RB.linkify(s, { once: false, lang }).filter(x => typeof x !== 'string').map(x => x.id);
  ok(!ids('Falls du dies tust, kommt es ins Spiel.', 'de').length, 'German "dies" is not linked to the glossary');
  ok(ids('Fliegend, Wachsamkeit', 'de').join() === 'kw:Flying,kw:Vigilance', 'German keyword names still link');
  ok(ids('If you do, it dies.', 'en').join() === 'gl:Dies', 'English "dies" still links');
  RB.buildLinker(extra);
}
console.log(show('飛行、先制攻撃'));
console.log(show(R.rules['702.12b'], { self: 'kw:Indestructible' }));
ok(RB.linkify('Creatures have flying.').some(x => x.id === 'kw:Flying'), 'link flying');
ok(RB.linkify('Fliegend').some(x => x.id === 'kw:Flying'), 'link Fliegend');

// 3) search across languages
if (fs.existsSync(__dirname + '/../app/data/cards.json')) {
  const idx = RB.makeCardIndex(require('../app/data/cards.json'));
  for (const L of ['de', 'ja', 'fr']) RB.addLang(idx, L, require(`../app/data/names-${L}.json`));
  const t0 = Date.now();
  for (const q of ['sol ring', 'sonnenring', 'muldrotha', 'blitzschlag', '稲妻', 'eclair', 'atraxa stimme']) {
    const r = RB.searchCards(idx, q, 3);
    console.log(q.padEnd(14), '→', r.map(x => `${x.name} [${x.lang}] = ${idx.cards[x.i][0]}`).join(' | '));
  }
  console.log('7 searches in', Date.now() - t0, 'ms');
  ok(RB.searchCards(idx, 'sonnenring', 1)[0] && idx.cards[RB.searchCards(idx, 'sonnenring', 1)[0].i][0] === 'Sol Ring', 'DE search');
}

// 3b) link slugs: unique, and the JS slug() agrees with build_data.py
if (fs.existsSync(__dirname + '/../app/data/cards.json')) {
  const cj = require('../app/data/cards.json');
  const all = cj.cards.map((c, i) => cj.slugs[i] || RB.slug(c[0]));
  const dup = all.filter((x, i) => all.indexOf(x) !== i);
  ok(!dup.length, 'card slugs unique' + (dup.length ? ': ' + dup.slice(0, 5).join(', ') : ''));
  ok(all.every(x => /^[a-z0-9]+(-[a-z0-9]+)*$/.test(x)), 'card slugs url-safe');
  const ex = { "Akroma's Memorial": 'akromas-memorial', 'The Arkenstone // Seek the Heart': 'the-arkenstone-seek-the-heart', 'Jötun Grunt': 'jotun-grunt', 'Lim-Dûl the Necromancer': 'lim-dul-the-necromancer', 'Lava Axe': 'lava-axe' };
  for (const [n, sl] of Object.entries(ex)) { const i = cj.cards.findIndex(c => c[0] === n); ok(i >= 0 && all[i] === sl, `slug ${n} -> ${all[i]}`); }
  const kws = Object.keys(R.keywords).map(RB.slug), g = Object.keys(R.glossary).map(RB.slug);
  ok(new Set(kws).size === kws.length && new Set(g).size === g.length, 'keyword/glossary slugs unique');
  console.log('slugs:', all.length, 'cards,', Object.keys(cj.slugs).length, 'with suffix');
}

// 3c) "counter": verb links to 701.6, noun to 122.1
RB.buildLinker({});
const ids = txt => RB.linkify(txt, { once: false }).filter(x => typeof x !== 'string').map(x => x.id);
ok(ids('Counter target spell.').includes('kw:Counter'), 'counter verb -> kw:Counter');
ok(ids('put two charge counters on up to one other target artifact').includes('rule:122.1') && !ids('put two charge counters on target artifact').includes('kw:Counter'), 'counter noun -> 122.1');
ok(ids('Put a +1/+1 counter on it. That spell is countered.').join() === 'rule:122.1,kw:Counter', 'mixed counter: ' + ids('Put a +1/+1 counter on it. That spell is countered.').join());

// 4) query parser + deck parser
console.log(JSON.stringify(RB.parseQuery('deathtouch + indestructible')), JSON.stringify(RB.parseQuery('kw:ward')));
const p = RB.parseDeck(fs.readFileSync(__dirname + '/garrit_muldrotha.txt', 'utf8'));
ok(p.entries.length === 82 && p.entries.find(e => e.section === 'Commander').name.startsWith('Muldrotha'), 'archidekt import');
// fast ASCII paths of norm()/slug() must give exactly the same result as the full Unicode versions, for every name
{
  const CJ = require('../app/data/cards.json'); let bad = 0, n = 0;
  const names = CJ.cards.map(c => c[0]).concat(...fs.readdirSync(__dirname + '/../app/data').filter(f => /^names-/.test(f)).map(f => { const j = require('../app/data/' + f); return (j.names || j).filter(Boolean); }));
  names.push("Lim-Dûl's Vault", 'Æther Vial', "Akroma's Memorial", 'Who // What // When // Where // Why', '"Ach! Hans, Run!"', 'B.F.M. (Big Furry Monster)', 'Kongming, "Sleeping Dragon"', 'Sol`Ring', ' a  b ');
  for (const x of names) { n++; if (RB.norm(x) !== RB.normSlow(x) || RB.slug(x) !== RB.slugSlow(x)) { if (bad++ < 5) console.log('norm/slug mismatch:', x); } }
  ok(!bad, `fast norm/slug equal to the full versions (${n} names)`);
  let bad2 = 0; for (const x of CJ.cards.map(c => c[0])) if (/^[\x20-\x7e]*$/.test(x) && RB.norm(x).replace(/ /g, '-') !== RB.slug(x)) { if (bad2++ < 5) console.log('ascii slug shortcut mismatch:', x); }
  ok(!bad2, 'app.js buildSlugs shortcut: ASCII slug == norm with dashes');
}
// fast linker (word index) must find exactly what the reference regex finds – whole rulebook, glossary, reminder texts
{
  const extra = {}; Object.keys(REM).forEach(k => Object.keys(REM[k]).forEach(l => { if (REM[k][l].name) extra[REM[k][l].name.toLowerCase()] = k; }));
  RB.buildLinker(extra);
  const texts = Object.values(R.rules).concat(Object.values(R.glossary)).concat(...Object.values(REM).map(x => Object.values(x).map(y => y.text || '')));
  let bad = 0, n = 0; const t0 = Date.now(); texts.forEach(x => { if (!x) return; n++; if (JSON.stringify(RB.linkify(x, { once: false })) !== JSON.stringify(RB.linkifyRx(x, { once: false }))) { if (bad++ < 3) console.log('linker mismatch:', x.slice(0, 100), JSON.stringify(RB.linkify(x, { once: false }).filter(y => typeof y !== 'string')), JSON.stringify(RB.linkifyRx(x, { once: false }).filter(y => typeof y !== 'string'))); } });
  ok(!bad, `fast linker == reference regex on ${n} texts (${bad} differ)`);
}
console.log(fail ? `${fail} FAILED` : 'all checks passed');
process.exit(fail ? 1 : 0);
