// Validates rules concepts against real cards: node build/test_concepts.js [--deck]
const fs = require('fs');
const RB = require('../app/logic.js'), RBC = require('../app/concepts.js');
const R = require('../app/data/rules.json'), cj = require('../app/data/cards.json');
RB.init(R); RBC.init(require('../app/data/concepts.json'));
const idx = new Map(cj.cards.map((c, i) => [c[0], i]));
const cx = name => (cj.cx[idx.get(name)] || []).map(k => RBC.list[k].id);
let fail = 0; const ok = (c, m) => { if (!c) { fail++; console.log('FAIL', m); } };

// 1) every concept rule exists, every pair refers to known concepts
RBC.list.forEach(c => c.rules.forEach(n => ok(R.rules[n], `${c.id}: rule ${n} missing`)));
// 2) expected concepts on known cards (must include / must not include)
const EXP = {
  'Sol Ring': [['artifact', 'mana', 'colorless', 'tap', 'activated', 'generic'], ['creature', 'triggered', 'target']],
  'Arcane Signet': [['artifact', 'mana', 'anycolor', 'tap', 'commander', 'generic'], ['colorless']],
  'Cultivate': [['sorcery', 'search', 'land', 'basic', 'generic'], ['mana']],
  'Muldrotha, the Gravetide': [['creature', 'legendary', 'graveyard'], ['mana', 'tap']],
  'Lightning Greaves': [['equipment', 'artifact'], []],
  'Counterspell': [['instant', 'counterspell', 'target'], ['generic']],
  'Sakura-Tribe Elder': [['creature', 'sacrifice', 'search', 'basic'], ['tap']],
  'Llanowar Elves': [['creature', 'mana', 'tap', 'activated'], ['generic']],
  'Doubling Season': [['enchantment', 'replacement', 'token', 'counters'], []],
  'Thassa, Deep-Dwelling': [['creature', 'legendary', 'triggered', 'exile'], []],
};
for (const [name, [inc, exc]] of Object.entries(EXP)) {
  const got = cx(name);
  ok(idx.has(name), `card ${name} not in index`);
  inc.forEach(id => ok(got.includes(id), `${name} should have ${id} (got ${got.join(',')})`));
  exc.forEach(id => ok(!got.includes(id), `${name} should NOT have ${id}`));
}
// 3) card × card: the deciding rules surface in the top 5
const thing = name => ({ name, kws: [], cx: cx(name) });
const PAIRS = [
  ['Sol Ring', 'Arcane Signet', ['107.4b']],
  ['Sol Ring', 'Llanowar Elves', ['605.3a', '106.4']],
  ['Doubling Season', 'Sidisi, Brood Tyrant', ['614.1', '111.1']],
  ['Sakura-Tribe Elder', 'Doubling Season', ['111.1', '701.21a']],
];
for (const [a, b, want] of PAIRS) {
  const r = RBC.merge(RB.interact(thing(a), thing(b)), RBC.rank(thing(a), thing(b), R.rules)).slice(0, 5).map(x => x.n);
  ok(want.some(n => r.includes(n)), `${a} × ${b}: top5 ${r.join(' ')} lacks ${want.join('/')}`);
  console.log(`${a} × ${b}:`, r.join(' '));
}
// 4) coverage on the whole index
const n = cj.cx.length, none = cj.cx.filter((x, i) => !x.filter(k => RBC.list[k].g !== 'type').length && !/^(Basic )?Land/.test(cj.cards[i][1])).length;
console.log(`cards without any non-type concept: ${none}/${n} (${(100 * none / n).toFixed(1)}%)`);
const freq = {}; cj.cx.forEach(x => x.forEach(k => freq[k] = (freq[k] || 0) + 1));
console.log('most frequent:', Object.entries(freq).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => `${RBC.list[k].id} ${(100 * v / n).toFixed(0)}%`).join(', '));
// 5) optional: print concepts for every card of the test deck
if (process.argv.includes('--deck')) {
  const d = RB.parseDeck(fs.readFileSync(__dirname + '/garrit_muldrotha.txt', 'utf8'));
  d.entries.forEach(e => { const nm = [...idx.keys()].find(k => k === e.name || k.startsWith(e.name + ' //')); console.log(e.name.padEnd(36), nm ? cx(nm).join(' ') : '(not found)'); });
}
console.log(fail ? `${fail} FAILED` : 'all concept checks passed');
process.exit(fail ? 1 : 0);
