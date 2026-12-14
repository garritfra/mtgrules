import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { R, CARDS, APP, json, nameFiles } from './helpers.js';
import { norm, normSlow, slug, slugSlow, searchCards, makeCardIndex, addLang, parseQuery } from '../../app/src/lib/search.js';

const idx = makeCardIndex(CARDS);
for (const l of ['de', 'ja', 'fr']) addLang(idx, l, json(`data/names-${l}.json`));
const first = q => { const r = searchCards(idx, q, 1)[0]; return r && idx.cards[r.i][0]; };

test('card search across languages', () => {
  assert.equal(first('sol ring'), 'Sol Ring');
  assert.equal(first('sonnenring'), 'Sol Ring');
  assert.equal(first('muldrotha'), 'Muldrotha, the Gravetide');
  assert.equal(first('稲妻'), 'Lightning Bolt');
  assert.equal(first('atraxa stimme'), "Atraxa, Praetors' Voice");
  assert.deepEqual(searchCards(idx, 'x', 5), [], 'one letter is not a search');
});

test('typing forward narrows the previous hits and gives the same result as a fresh search', () => {
  const other = makeCardIndex(CARDS);
  for (const l of ['de', 'ja', 'fr']) addLang(other, l, json(`data/names-${l}.json`));
  for (const [a, b] of [['sol', 'sol ri'], ['li', 'lightning b'], ['s', 'sonnen']]) {
    searchCards(idx, a, 30);
    assert.deepEqual(searchCards(idx, b, 30), searchCards(other, b, 30), `${a} -> ${b}`);
    other._last = null;
  }
});

test('queries: pairs and filters', () => {
  assert.deepEqual(parseQuery('deathtouch + indestructible'), { pair: ['deathtouch', 'indestructible'] });
  assert.deepEqual(parseQuery('flying vs reach'), { pair: ['flying', 'reach'] });
  assert.deepEqual(parseQuery('kw:ward'), { f: 'kw', q: 'ward' });
  assert.deepEqual(parseQuery('k: ward'), { f: 'kw', q: 'ward' });
  assert.deepEqual(parseQuery('  sol ring '), { q: 'sol ring' });
});

test('link slugs: unique, URL-safe, the same as build_data.py', () => {
  const all = CARDS.cards.map((c, i) => CARDS.slugs[i] || slug(c[0]));
  const dup = all.filter((x, i) => all.indexOf(x) !== i);
  assert.deepEqual(dup, []);
  assert.ok(all.every(x => /^[a-z0-9]+(-[a-z0-9]+)*$/.test(x)));
  const ex = { "Akroma's Memorial": 'akromas-memorial', 'The Arkenstone // Seek the Heart': 'the-arkenstone-seek-the-heart', 'Jötun Grunt': 'jotun-grunt', 'Lim-Dûl the Necromancer': 'lim-dul-the-necromancer', 'Lava Axe': 'lava-axe' };
  for (const [n, sl] of Object.entries(ex)) assert.equal(all[CARDS.cards.findIndex(c => c[0] === n)], sl, n);
  const kws = Object.keys(R.keywords).map(slug), gl = Object.keys(R.glossary).map(slug);
  assert.equal(new Set(kws).size, kws.length); assert.equal(new Set(gl).size, gl.length);
});

test('fast ASCII paths of norm()/slug() equal the full Unicode versions for every name', () => {
  const names = CARDS.cards.map(c => c[0]).concat(...nameFiles().map(f => { const j = json('data/' + f); return (j.names || j).filter(Boolean); }));
  names.push("Lim-Dûl's Vault", 'Æther Vial', "Akroma's Memorial", 'Who // What // When // Where // Why', '"Ach! Hans, Run!"', 'B.F.M. (Big Furry Monster)', 'Kongming, "Sleeping Dragon"', 'Sol`Ring', ' a  b ');
  const bad = names.filter(x => norm(x) !== normSlow(x) || slug(x) !== slugSlow(x));
  assert.deepEqual(bad.slice(0, 5), []);
  // links.js builds ASCII slugs from the normalised name: they must be the same
  const bad2 = CARDS.cards.map(c => c[0]).filter(x => /^[\x20-\x7e]*$/.test(x) && norm(x).replace(/ /g, '-') !== slug(x));
  assert.deepEqual(bad2.slice(0, 5), []);
  assert.ok(readFileSync(new URL('src/links.js', APP), 'utf8').includes("IDX.n[i].replace(/ /g, '-')"));
});

test('digital-only cards are marked (no EDHREC link for them)', () => {
  const dig = new Set(CARDS.digital), at = n => CARDS.cards.findIndex(c => c[0] === n);
  assert.ok(dig.has(at('Indris, the Hydrostatic Surge')));
  assert.ok(!dig.has(at('Sol Ring')) && !dig.has(at('Questing Beast')));
  assert.ok(dig.size > 300 && dig.size < 3000, String(dig.size));
});

test('ranking: whole-word matches before prefixes, popular before obscure, Un-cards last', () => {
  const j = JSON.parse(readFileSync(new URL('../../app/data/cards.json', import.meta.url), 'utf8')), ix = makeCardIndex(j);
  const top = (q, n = 1) => searchCards(ix, q, n).map(r => j.cards[r.i][0]);
  assert.equal(top('bolt')[0], 'Lightning Bolt');
  assert.equal(top('sol')[0], 'Sol Ring');
  assert.ok(!top('goblin', 10).includes('_____ Goblin'), 'joke card not in the top 10');
  assert.equal(j.pop.length, j.cards.length, 'one popularity digit per card');
});
