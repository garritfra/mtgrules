// Interface translations: every locale has the same keys and placeholders as en.json, every t('key') exists.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { LOCALES } from '../../app/src/config.js';

const dir = new URL('../../app/locales/', import.meta.url);
const load = f => JSON.parse(readFileSync(new URL(f, dir), 'utf8'));
const en = load('en.json');
const vars = s => (s.match(/\{\w+\}/g) || []).sort().join(',');
const src = new URL('../../app/src/', import.meta.url);
const code = readdirSync(src, { recursive: true }).filter(f => f.endsWith('.js')).map(f => readFileSync(new URL(f, src), 'utf8')).join('\n');

test('every key used in the code exists in en.json', () => {
  const used = new Set([...code.matchAll(/\bt\('([\w.]*\w)'\s*[,)]/g)].map(m => m[1]).filter(k => k !== 'key'));
  assert.deepEqual([...used].filter(k => !(k in en)), []);
});
for (const f of readdirSync(dir).filter(f => f.endsWith('.json') && f !== 'en.json')) {
  test(`${f}: complete, same placeholders, listed in LOCALES`, () => {
    const loc = load(f);
    assert.deepEqual(Object.keys(en).filter(k => !(k in loc)), [], 'missing keys (English is shown instead)');
    assert.deepEqual(Object.keys(en).filter(k => k in loc && vars(en[k]) !== vars(loc[k])), [], 'placeholder mismatch');
    assert.ok(LOCALES[f.replace('.json', '')], 'not in LOCALES (app/src/config.js)');
  });
}
