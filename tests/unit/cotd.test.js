import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CARDS } from './helpers.js';
import { cotdIndex, inCotdPool } from '../../app/src/lib/cotd.js';
import { json } from './helpers.js';
import { slug } from '../../app/src/lib/search.js';

test('card of the day: stable per day, spread over the pool', () => {
  assert.equal(cotdIndex('2026-12-01', 1000), cotdIndex('2026-12-01', 1000));
  const days = Array.from({ length: 60 }, (_, i) => new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10));
  assert.ok(new Set(days.map(d => cotdIndex(d, 1000))).size > 50);
});

test('the Worker picks from the same pool as the app', () => {
  const pool = CARDS.cards.map((c, i) => i).filter(i => inCotdPool(CARDS.cards[i], CARDS.cx[i]));
  const workerPool = json('data/seo/cotd.json');
  assert.equal(workerPool.length, pool.length);
  const day = '2026-12-01';
  assert.equal(workerPool[cotdIndex(day, workerPool.length)], CARDS.slugs[pool[cotdIndex(day, pool.length)]] || slug(CARDS.cards[pool[cotdIndex(day, pool.length)]][0]));
});
