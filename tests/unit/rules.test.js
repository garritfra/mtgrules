import { test } from 'node:test';
import assert from 'node:assert/strict';
import { R } from './helpers.js';
import { section, subtree, parentOf, crName, isAbilityWord, mentions, ruleGist, interact } from '../../app/src/lib/rules.js';

test('sections and sub-rules', () => {
  assert.deepEqual(section('702.19').slice(0, 3), ['702.19', '702.19a', '702.19b']);
  assert.ok(subtree('704').includes('704.5h'));
  assert.equal(parentOf('702.19b'), '702.19');
  assert.equal(parentOf('702.19'), '702');
});

test('Scryfall keyword names map to CR keywords', () => {
  assert.equal(crName('Flying'), 'Flying');
  assert.equal(crName('Swampwalk'), 'Landwalk');
  assert.equal(crName('Typecycling'), 'Cycling');
  assert.equal(isAbilityWord('Landfall'), true);
  assert.equal(isAbilityWord('Flying'), false);
});

test('keywords mentioned in text, but not the ones the card has', () => {
  assert.deepEqual(mentions('Creatures you control have flying and first strike.', []).sort(), ['First Strike', 'Flying']);
  assert.deepEqual(mentions('Flying', ['Flying']), []);
  assert.deepEqual(mentions('Starting with you, each player votes for time or knowledge.', ['Will of the council']), ['Vote']);
});

test('keywords without reminder text are explained by the start of their rule', () => {
  assert.match(ruleGist('Planeswalk'), /^A player may planeswalk only during a Planechase game\./);
  assert.match(ruleGist('Vote'), /^Some spells and abilities instruct players to vote/);
  for (const k of Object.keys(R.keywords)) { const g = ruleGist(k); assert.ok(g.length > 20 && g.length <= 302, `${k}: ${g}`); }
});

// the decisive rule for classic keyword pairs must be among the first three (PRD v1 validation cases)
const CASES = [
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
test('interaction ranking: decisive rule in the top 3 for at least 8 of 10 classic pairs', () => {
  const misses = CASES.filter(([a, b, decisive]) => {
    const top3 = interact({ kws: [a] }, { kws: [b] }).slice(0, 3).map(x => x.n);
    return !decisive.some(n => top3.includes(n));
  }).map(([a, b]) => `${a} × ${b}`);
  assert.ok(misses.length <= 2, 'misses: ' + misses.join(', '));
});

test('rule × keyword ranks the chosen rule', () => {
  const r = interact({ rule: '704.5h', kws: [] }, { kws: ['Deathtouch'] });
  assert.ok(r.slice(0, 5).some(x => x.n === '704.5h'));
  assert.ok(Object.keys(R.rules).length > 3000);
});
