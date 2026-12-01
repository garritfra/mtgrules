/* Everything kept in localStorage (prefix rb2_): preferences, decks, the card cache, recently opened pages.
   Modules read the live bindings (decks, recent …) and change them only through the functions here. */
import { LOCALES, LANGS } from './config.js';
import { toast } from './util.js';
import { t } from './i18n.js';

export const LS = {
  get(k, d) { try { const v = localStorage.getItem('rb2_' + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('rb2_' + k, JSON.stringify(v)); return true; } catch (e) { toast(t('storageFull')); return false; } }
};

/* ---------- preferences: only explicit choices are stored, everything else follows the browser ---------- */
export const prefs = LS.get('settings', {});
export const savePrefs = () => LS.set('settings', prefs);
export function setPref(k, v) { if (v) prefs[k] = v; else delete prefs[k]; savePrefs(); }
const navLangs = () => (navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || 'en']).map(l => l.toLowerCase());
export function detectUI() { for (const l of navLangs()) { const b = l.split('-')[0]; if (LOCALES[b]) return b; } return 'en'; }
function toCardLang(l) { const b = l.split('-')[0]; if (b === 'zh') return /tw|hk|mo|hant/.test(l) ? 'zht' : 'zhs'; return LANGS[b] ? b : null; }
export function detectCard() { for (const l of navLangs()) { const c = toCardLang(l); if (c) return c; } return 'en'; }
export const settings = {
  get ui() { return LOCALES[prefs.ui] ? prefs.ui : detectUI(); },
  get lang() { return LANGS[prefs.lang] ? prefs.lang : (prefs.ui && LANGS[prefs.ui] ? prefs.ui : detectCard()); },
  get search() { return prefs.search || Object.keys(LANGS).filter(l => l !== 'en'); }
};

/* ---------- decks ---------- */
export let decks = LS.get('decks', []);
export const saveDecks = () => LS.set('decks', decks);
export const findDeck = id => decks.find(d => d.id === id);
export function addDeck(d) { decks.push(d); saveDecks(); }
export function removeDeck(id) { decks = decks.filter(d => d.id !== id); saveDecks(); }
export function renameDeck(id, name) { const d = findDeck(id); if (d && name.trim()) { d.name = name.trim(); saveDecks(); } }

/* ---------- card details from Scryfall: lower(EN name) -> card ---------- */
export const cache = LS.get('cards', {});
Object.values(cache).forEach(c => { if (c) delete c._rl; });   // in-flight marker persisted by v2.6 (caused a freeze)
export function saveCache() {
  const keys = Object.keys(cache);
  if (keys.length > 600) {                // keep deck cards, drop oldest others
    const keep = deckCardKeys();
    keys.filter(k => !keep.has(k)).sort((a, b) => (cache[a].t || 0) - (cache[b].t || 0)).slice(0, keys.length - 500).forEach(k => delete cache[k]);
  }
  LS.set('cards', cache);
}
const deckCardKeys = () => new Set(decks.flatMap(d => d.entries.map(e => e.name.toLowerCase())));
export function clearCache() { const keep = deckCardKeys(); Object.keys(cache).forEach(k => { if (!keep.has(k)) delete cache[k]; }); saveCache(); }

/* ---------- recently opened pages (paths) ---------- */
export let recent = LS.get('recent', []).filter(r => typeof r === 'string' || (r && r.id)).map(r => typeof r === 'string' ? r : r.id).map(r => r.replace(/^#\//, '/'));
export function addRecent(id) { recent = [id].concat(recent.filter(r => r !== id)).slice(0, 20); LS.set('recent', recent); }

/* ---------- statistics opt-out (read by the Plausible script itself) ---------- */
export const statsOn = () => localStorage.getItem('plausible_ignore') !== 'true';
export function setStats(on) { if (on) localStorage.removeItem('plausible_ignore'); else localStorage.setItem('plausible_ignore', 'true'); }

/* ---------- old storage formats ---------- */
export function migrate() {
  try {
    // v2.0 stored every setting (incl. defaults); keep only real choices
    if (prefs.lang && !prefs.v) { if (prefs.lang === 'de' && detectCard() === 'de') delete prefs.lang; prefs.v = 2; savePrefs(); }
    const old = JSON.parse(localStorage.getItem('rb_decks') || 'null'), oc = JSON.parse(localStorage.getItem('rb_cards') || '{}');
    if (!old || !old.length || LS.get('migrated')) return;
    old.forEach(d => decks.push({ id: d.id, name: d.name, created: d.created, entries: d.entries.filter(e => oc[e.oid]).map(e => ({ name: oc[e.oid].name, count: e.count, section: e.section })) }));
    decks.forEach(d => d.cmd = (d.entries.find(e => e.section === 'Commander') || {}).name || '');
    saveDecks(); LS.set('migrated', 1);
  } catch (e) { }
}
