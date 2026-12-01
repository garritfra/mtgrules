// The build manifest (service-worker version, offline file list, module preloads) matches the files in app/.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';

const APP = new URL('../../app/', import.meta.url);
test('app/sw.js and app/index.html are up to date (node build/sw_version.js --write)', () => {
  execFileSync(process.execPath, [new URL('../../build/sw_version.js', import.meta.url).pathname], { stdio: 'pipe' });
});
test('every file the service worker caches exists', () => {
  const sw = readFileSync(new URL('sw.js', APP), 'utf8');
  const shell = JSON.parse(sw.match(/const SHELL = (\[[\s\S]*?\]);/)[1].replace(/'/g, '"').replace(/,\s*\]/, ']'));
  assert.deepEqual(shell.filter(f => f !== './' && !existsSync(new URL(f, APP))), []);
});
