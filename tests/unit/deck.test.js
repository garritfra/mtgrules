import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseDeck, deckText, deckCount } from '../../app/src/lib/deck.js';

test('Archidekt export: 82 lines, commander from the category', () => {
  const { entries, bad } = parseDeck(readFileSync(new URL('../fixtures/muldrotha.txt', import.meta.url), 'utf8'));
  assert.equal(entries.length, 82);
  assert.ok(entries.find(e => e.section === 'Commander').name.startsWith('Muldrotha'));
  assert.deepEqual(bad, []);
});

test('formats: counts, set codes, section headers, comments', () => {
  const { entries } = parseDeck(`Commander
1 Atraxa, Praetors' Voice (C16) 28
Deck
// ramp
2x Sol Ring
Arcane Signet *F*
Sideboard:
1 Swords to Plowshares`);
  assert.deepEqual(entries.map(e => [e.count, e.name, e.section]), [[1, "Atraxa, Praetors' Voice", 'Commander'], [2, 'Sol Ring', 'Deck'], [1, 'Arcane Signet', 'Deck'], [1, 'Swords to Plowshares', 'Sideboard']]);
  assert.equal(entries[0].set, 'c16'); assert.equal(entries[0].cn, '28');
});

test('copy list: commander first, sections as tags, reads back the same', () => {
  const d = { entries: [{ name: 'Sol Ring', count: 1, section: 'Deck' }, { name: 'Swords to Plowshares', count: 1, section: 'Sideboard' }, { name: 'Muldrotha, the Gravetide', count: 1, section: 'Commander' }, { name: 'Llanowar Elves', count: 2 }] };
  const text = deckText(d);
  assert.equal(text, '1 Muldrotha, the Gravetide [Commander]\n1 Sol Ring\n2 Llanowar Elves\n1 Swords to Plowshares [Sideboard]');
  const back = parseDeck(text).entries;
  assert.deepEqual(back.map(e => [e.count, e.name, e.section]), [[1, 'Muldrotha, the Gravetide', 'Commander'], [1, 'Sol Ring', 'Deck'], [2, 'Llanowar Elves', 'Deck'], [1, 'Swords to Plowshares', 'Sideboard']]);
  assert.equal(deckCount(d), 5);
});
