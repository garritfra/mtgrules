// Shared setup for the unit tests: the real data from app/data, loaded once.
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import * as RB from '../../app/src/lib/rules.js';
import * as C from '../../app/src/lib/concepts.js';
import { buildLinker } from '../../app/src/lib/linker.js';

export const APP = new URL('../../app/', import.meta.url);
export const json = p => JSON.parse(readFileSync(new URL(p, APP), 'utf8'));
export const exists = p => existsSync(new URL(p, APP));
export const R = json('data/rules.json');
export const REM = json('data/reminders.json');
export const CARDS = json('data/cards.json');
export const nameFiles = () => readdirSync(new URL('data/', APP)).filter(f => /^names-/.test(f));
RB.init(R);
C.init(json('data/concepts.json'));

/** the linker as the app builds it: localized keyword names link only in text of their language */
export function appLinker() {
  const extra = {}, langs = {};
  for (const k in REM) for (const l in REM[k]) { const n = (REM[k][l].name || '').toLowerCase(); if (n) { extra[n] = k; (langs[n] = langs[n] || {})[l] = 1; } }
  buildLinker(extra, langs);
  return { extra, langs };
}
