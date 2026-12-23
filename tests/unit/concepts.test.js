import { test } from 'node:test';
import assert from 'node:assert/strict';
import { R, CARDS } from './helpers.js';
import * as C from '../../app/src/lib/concepts.js';
import { interact } from '../../app/src/lib/rules.js';

const idx = new Map(CARDS.cards.map((c, i) => [c[0], i]));
const cx = name => (CARDS.cx[idx.get(name)] || []).map(k => C.list()[k].id);

test('every concept points to existing rules', () => {
  const missing = C.list().flatMap(c => c.rules.filter(n => !R.rules[n]).map(n => `${c.id}: ${n}`));
  assert.deepEqual(missing, []);
});

const EXPECT = {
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
  'Merfolk Secretkeeper // Venture Deeper': [['creature', 'sorcery', 'adventure'], ['omen']],
  'Bonecrusher Giant // Stomp': [['adventure'], []],
  'Path of the Ghosthunter': [['planechase', 'token', 'x'], []],
  'TARDIS': [['planechase'], []],
  'Oath of Nissa': [[], ['planechase']],            // "planeswalker" is not "planeswalk"
};
for (const [name, [inc, exc]] of Object.entries(EXPECT)) {
  test(`concepts of ${name}`, () => {
    const got = cx(name);
    for (const id of inc) assert.ok(got.includes(id), `should have ${id} (got ${got})`);
    for (const id of exc) assert.ok(!got.includes(id), `should not have ${id}`);
  });
}

test('card × card: the deciding rules surface in the top 5', () => {
  const thing = name => ({ name, kws: [], cx: cx(name) });
  for (const [a, b, want] of [['Sol Ring', 'Arcane Signet', ['107.4b']], ['Sol Ring', 'Llanowar Elves', ['605.3a', '106.4']],
    ['Doubling Season', 'Sidisi, Brood Tyrant', ['614.1', '111.1']], ['Sakura-Tribe Elder', 'Doubling Season', ['111.1', '701.21a']]]) {
    const top = C.merge(interact(thing(a), thing(b)), C.rank(thing(a), thing(b), R.rules)).slice(0, 5).map(x => x.n);
    assert.ok(want.some(n => top.includes(n)), `${a} × ${b}: ${top.join(' ')}`);
  }
});

test('detect() for cards fetched from Scryfall matches the precomputed index', () => {
  const got = C.detect('{T}: Add {C}{C}.', 'Artifact', '{1}');
  for (const id of ['artifact', 'mana', 'colorless', 'tap', 'activated']) assert.ok(got.includes(id), id);
  // two-part frames are named in the type line: Adventure (716), Omen (721)
  assert.ok(C.detect('', 'Creature — Dragon // Sorcery — Omen', '{5}{R} // {1}{R}').includes('omen'));
  assert.ok(C.detect('', 'Creature — Human Knight // Instant — Adventure', '').includes('adventure'));
});
