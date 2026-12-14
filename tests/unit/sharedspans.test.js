import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sharedSpans } from '../../app/src/lib/rulematch.js';

const marked = (t, sp) => sp.map(([a, b]) => t.slice(a, b));

test('sharedSpans: the common part of two mana rocks, symbols included', () => {
  const a = '{T}: Add {C}{C}.', b = '{T}: Add one mana of any color.';
  const [sa, sb] = sharedSpans(a, b);
  assert.deepEqual(marked(a, sa), ['{T}: Add']);
  assert.deepEqual(marked(b, sb), ['{T}: Add']);
});
test('sharedSpans: filler-only runs and reminder text are not marked; own names ignored', () => {
  const a = 'Prevent all combat damage that would be dealt this turn.', b = 'Combat damage that would be dealt by creatures you control can\'t be prevented. (Reminder: of the)';
  const [sa] = sharedSpans(a, b);
  assert.deepEqual(marked(a, sa), ['combat damage that would be dealt']);
  const [x] = sharedSpans('When Shriekmaw enters, destroy target creature.', 'When Ravenous Chupacabra enters, destroy target creature an opponent controls.', ['Shriekmaw'], ['Ravenous Chupacabra']);
  assert.deepEqual(marked('When Shriekmaw enters, destroy target creature.', x), ['When', 'enters, destroy target creature']);
});
test('sharedSpans: nothing in common -> nothing marked', () => {
  assert.deepEqual(sharedSpans('Flying', 'Haste'), [[], []]);
});
