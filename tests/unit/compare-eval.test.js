// The compare page must stay at least as useful as measured when it shipped (tests/eval/compare.mjs, holdout half).
// If a change to the matching makes these numbers drop, this fails – run `npm run eval -- --verbose` to see what changed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evalRulings, evalRules } from '../eval/compare.mjs';

test('compare: rulings about A × B are found and put first (holdout)', () => {
  const r = evalRulings('holdout');
  assert.ok(r.new.top1 >= 0.24, `right ruling first: ${r.new.top1}`);
  assert.ok(r.new.precision >= 0.48, `precision of the first ruling shown: ${r.new.precision}`);
  assert.ok(r.new.falseAlarms <= 0.10, `unrelated pairs with a ruling marked relevant: ${r.new.falseAlarms}`);
  assert.ok(r.order.first3New >= r.order.first3Today + 0.12, `best match first must beat Scryfall order: ${r.order.first3New} vs ${r.order.first3Today}`);
  assert.ok(r.new.top3 > r.today.top3, 'new beats today');
});

test('compare: the deciding rule of classic interactions ranks high (all 28)', () => {
  const r = evalRules('all');
  assert.ok(r.new.top5 >= 0.40, `deciding rule in the top 5: ${r.new.top5}`);
  assert.ok(r.new.top10 >= 0.55, `deciding rule in the top 10: ${r.new.top10}`);
  assert.equal(r.new.empty, 0, 'every classic pair gets rules');
});
