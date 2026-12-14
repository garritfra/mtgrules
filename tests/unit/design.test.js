// Design system: raw values belong in the token layers of app/style.css, nowhere else (see docs/DESIGN.md).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const css = readFileSync(new URL('../../app/style.css', import.meta.url), 'utf8');
const cut = css.indexOf('/* ---------- 3 · base');
const head = css.slice(0, cut), body = css.slice(cut);
const lineOf = i => css.slice(0, cut + i).split('\n').length;
const scan = (re, msg) => [...body.matchAll(re)].map(m => `style.css:${lineOf(m.index)} ${msg}: ${m[0].trim()}`);

test('style.css has its token layers', () => assert.ok(cut > 0, 'marker "3 · base" not found'));
test('no raw colours, px font sizes or px radii outside the token layers', () => {
  assert.deepEqual([
    ...scan(/#[0-9a-fA-F]{3,8}\b(?![^{]*\{)/g, 'raw colour'), ...scan(/rgba?\([^)]*\)/g, 'raw colour'),
    ...scan(/font-size:\s*[\d.]+px/g, 'px font size (use --fs-*)'), ...scan(/font:\s*(?:[a-z0-9]+\s+)*?[\d.]+px/g, 'px font size (use --fs-*)'),
    ...scan(/border-radius:\s*(?:[^;}]*\s)?(?:[3-9]|\d{2,})px/g, 'px radius (use --r-*)'),
    ...scan(/(?:margin|padding|gap|row-gap|column-gap)(?:-[a-z]+)*:[^;}]*?(?<![\w.-])(?:[2-9]|\d{2,})(?:\.\d+)?px/g, 'px spacing (use --s-*)'),
  ], []);
});
test('chips come in two heights: 36 px default, 32 px compact', () => {
  const bad = [...body.matchAll(/([^{}]*\.chip[^{}]*)\{[^}]*min-height:\s*(\d+)px/g)].filter(m => !['36', '32'].includes(m[2])).map(m => `${m[1].trim()}: ${m[2]}px`);
  assert.deepEqual(bad, []);
});
test('every var(--token) is defined', () => {
  const tokens = new Set([...head.matchAll(/(--[a-z0-9-]+)\s*:/g)].map(m => m[1]));
  assert.deepEqual([...body.matchAll(/var\((--[a-z0-9-]+)/g)].map(m => m[1]).filter(x => !tokens.has(x) && !['--art', '--bar-h'].includes(x)), []);
});
test('no inline styles in the app code (except the two data-driven ones)', () => {
  const src = new URL('../../app/src/', import.meta.url);
  const js = readdirSync(src, { recursive: true }).filter(f => f.endsWith('.js')).map(f => readFileSync(new URL(f, src), 'utf8')).join('\n');
  assert.deepEqual([...js.matchAll(/style="([^"]*)"/g)].map(m => m[1]).filter(s => !/^--art:|^width:\$\{/.test(s)), []);
});
