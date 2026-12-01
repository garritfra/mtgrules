import { test } from 'node:test';
import assert from 'node:assert/strict';
import { R, REM, appLinker } from './helpers.js';
import { buildLinker, linkify, linkifyRx } from '../../app/src/lib/linker.js';

const ids = (text, opts = {}) => linkify(text, Object.assign({ once: false }, opts)).filter(x => typeof x !== 'string').map(x => x.id);

test('keywords and glossary terms become links', () => {
  appLinker();
  assert.ok(ids('Creatures you control have flying.').includes('kw:Flying'));
  assert.ok(ids('Fliegend', { lang: 'de' }).includes('kw:Flying'));
  assert.deepEqual(ids('飛行、先制攻撃', { lang: 'ja' }), ['kw:Flying', 'kw:First Strike']);
});

test('text in another language only links that language\'s keyword names (issue #8)', () => {
  appLinker();
  assert.deepEqual(ids('Falls du dies tust, kommt es ins Spiel.', { lang: 'de' }), [], 'German "dies" is not the glossary term');
  assert.deepEqual(ids('Fliegend, Wachsamkeit', { lang: 'de' }), ['kw:Flying', 'kw:Vigilance']);
  assert.deepEqual(ids('If you do, it dies.', { lang: 'en' }), ['gl:Dies']);
});

test('"counter": the verb links to the keyword action, the noun to rule 122.1', () => {
  buildLinker({});
  assert.ok(ids('Counter target spell.').includes('kw:Counter'));
  assert.ok(ids('put two charge counters on up to one other target artifact').includes('rule:122.1'));
  assert.deepEqual(ids('Put a +1/+1 counter on it. That spell is countered.'), ['rule:122.1', 'kw:Counter']);
});

test('a rule does not link to its own keyword', () => {
  appLinker();
  assert.ok(!ids(R.rules['702.12b'], { self: 'kw:Indestructible' }).includes('kw:Indestructible'));
});

test('the fast scanner finds exactly what the reference regex finds – whole rulebook, glossary, reminder texts', () => {
  const extra = {}; Object.keys(REM).forEach(k => Object.keys(REM[k]).forEach(l => { if (REM[k][l].name) extra[REM[k][l].name.toLowerCase()] = k; }));
  buildLinker(extra);
  const texts = Object.values(R.rules).concat(Object.values(R.glossary), ...Object.values(REM).map(x => Object.values(x).map(y => y.text || ''))).filter(Boolean);
  const differ = texts.filter(x => JSON.stringify(linkify(x, { once: false })) !== JSON.stringify(linkifyRx(x, { once: false })));
  assert.equal(differ.length, 0, `${differ.length} of ${texts.length} differ, e.g. ${(differ[0] || '').slice(0, 80)}`);
});
