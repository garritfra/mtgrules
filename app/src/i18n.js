/* Interface text: locales/<code>.json (see docs/I18N.md). Rules text is always English (CR). */
import { loadJSON } from './util.js';
import { settings } from './store.js';

const STR = {};
export const localeLoaded = () => !!STR.en;
export async function loadLocale(l) {
  if (STR[l]) return;
  try { STR[l] = await loadJSON(`locales/${l}.json`); } catch (e) { STR[l] = {}; }
}
/** t('key', {var}) – falls back to English, then to the key itself. Vars are inserted as-is (escape before passing). */
export function t(k, v) {
  let s = (STR[settings.ui] && STR[settings.ui][k]) || (STR.en && STR.en[k]) || k;
  if (v) s = s.replace(/\{(\w+)\}/g, (m, x) => v[x] != null ? v[x] : m);
  return s;
}
/** t() in English, whatever the interface language (text for AI and copy-paste) */
export function tEn(k, v) { let s = (STR.en && STR.en[k]) || k; if (v) s = s.replace(/\{(\w+)\}/g, (m, x) => v[x] != null ? v[x] : m); return s; }
/* thousands separator by hand: the first Intl.NumberFormat costs ~50 ms on a phone (locale data), for 3 numbers on home */
export const num = n => String(Math.round(Number(n))).replace(/\B(?=(\d{3})+(?!\d))/g, settings.ui === 'de' ? '.' : ',');
