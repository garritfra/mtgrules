/* The app's data, loaded once: the rulebook (rules, reminder texts, symbols, concepts) at start, the card index
   (35k cards) on first need, card names in other languages when the user searches. Exported as live bindings:
   read them anywhere, they're only assigned here. */
import { loadJSON, tick } from './util.js';
import { settings } from './store.js';
import * as RB from './lib/rules.js';
import * as C from './lib/concepts.js';
import { buildLinker } from './lib/linker.js';
import { norm, makeCardIndex } from './lib/search.js';

export let R = null;            // data/rules.json: rules, order, titles, sections, glossary, keywords, refs …
export let REM = {};            // keyword -> lang -> {name, text, card, set, date}
export let SYM = {};            // '{W}' -> index of the official Scryfall symbol in data/symbols.css
export let POPULAR = [];        // keywords for the home page
export let IDX = null;          // card index: cards [[name, type, mana, kwIdx, mentionIdx, joke]], kw, slugs, n, loc, raw, cx
export let ABILITY_WORDS = [];

let rulesLoaded; const rulesP = new Promise(ok => { rulesLoaded = ok; });
/** resolves once loadRules() is done (for code that may run before start-up finished, e.g. agent tools) */
export const whenRules = () => rulesP;
/** rules, reminder texts, symbols, concepts, popular keywords – everything that doesn't list cards */
export async function loadRules() {
  const [rules, rem, syms, conc, pop] = await Promise.all([loadJSON('data/rules.json'), loadJSON('data/reminders.json').catch(() => ({})),
    loadJSON('data/symbols.json').catch(() => ({})), loadJSON('data/concepts.json'), loadJSON('data/popular.json').catch(() => [])]);
  SYM = syms; POPULAR = pop; R = rules; REM = rem;
  RB.init(R); C.init(conc);
  const extra = {}, extraLangs = {};      // localized keyword names link too, but only in text of their language
  Object.keys(REM).forEach(k => Object.keys(REM[k]).forEach(l => { const n = (REM[k][l].name || '').toLowerCase(); if (n) { extra[n] = k; (extraLangs[n] = extraLangs[n] || {})[l] = 1; } }));
  buildLinker(extra, extraLangs);
  rulesLoaded();
}

/** ability word names from rule 207.2c (lower case) – known before the card index is there */
export function awFromRules() {
  const m = /The ability words are (.+?)\./.exec((R && R.rules['207.2c']) || '');
  return m ? m[1].replace(/, and |, | and /g, '|').split('|').map(w => w.trim().toLowerCase().replace(/’/g, "'")) : [];
}

/* ---------- card index ---------- */
let cardsP = null;
const cardsListeners = [];
export const onCards = f => cardsListeners.push(f);
/** Load the card index once (data/cards.json via the data worker). Resolves when it's ready. */
export function ensureCards() {
  if (!cardsP) cardsP = (async () => {
    const cards = await loadCards();
    IDX = { cards: cards.json.cards, kw: cards.json.kw, slugs: cards.json.slugs || {}, pop: cards.json.pop || null, n: cards.n, loc: {}, raw: {}, cx: cards.json.cx, base: cards.base,
      digital: new Set(cards.json.digital || []) };      // digital-only cards (Alchemy …), no paper printing
    const aw = new Set(awFromRules());
    ABILITY_WORDS = IDX.kw.filter(k => !R.keywords[k] && aw.has(k.toLowerCase().replace(/’/g, "'")));
    await tick();
    cardsListeners.forEach(f => f('cards'));
    await loadLang(settings.lang);
  })();
  return cardsP;
}

/* Card names in another language: fetched and normalised for search in the data worker. Only the card language
   loads at start; the other search languages once the user starts searching. */
const loadedLangs = new Set();
export async function loadLang(l) {
  if (l === 'en' || loadedLangs.has(l) || !IDX) return;
  loadedLangs.add(l);
  try {
    const r = await dataWorker({ type: 'lang', l });
    let names, loc;
    if (r) ({ names, loc } = r);
    else {                                                  // no worker: same work in small slices
      names = await loadJSON(`data/names-${l}.json`); loc = new Array(names.length);
      for (let i = 0; i < names.length; i += 500) { for (let j = i; j < Math.min(i + 500, names.length); j++) loc[j] = names[j] ? norm(names[j]) : 0; await tick(); }
    }
    IDX.raw[l] = names; IDX.loc[l] = loc; nameIdx = null;
    cardsListeners.forEach(f => f('lang', l));
  } catch (e) { loadedLangs.delete(l); }
}
let searchLangsQueued = false;
/** on first search input: the card index plus every search language */
export function loadSearchLangs() {
  if (searchLangsQueued || !R) return; searchLangsQueued = true;
  (async () => { await ensureCards(); for (const l of settings.search) await loadLang(l); })();
}

/* data/cards.json via the data worker (src/workers/cards.js) (parse + normalise off the main thread); the same work inline as a fallback */
let worker = null, workerId = 0;
const waiting = new Map();
function dataWorker(msg) {      // -> Promise of the worker's answer, or null if there is no (working) worker
  if (worker === false || !window.Worker) return Promise.resolve(null);
  if (!worker) {             // /cards-worker.js is bundled from src/workers/cards.js
    try { worker = new Worker('/cards-worker.js', { type: 'module' }); } catch (e) { worker = false; return Promise.resolve(null); }
    worker.onmessage = e => { const f = waiting.get(e.data.id); waiting.delete(e.data.id); if (f) f(e.data.error ? null : e.data); };
    worker.onerror = () => { worker = false; waiting.forEach(f => f(null)); waiting.clear(); };
  }
  const id = ++workerId; return new Promise(res => { waiting.set(id, res); worker.postMessage(Object.assign({ id }, msg)); });
}
async function loadCards() {
  const r = await dataWorker({ type: 'cards' });
  if (r && r.json) return r;
  const json = await loadJSON('data/cards.json'); await tick(); const idx = makeCardIndex(json); return { json, n: idx.n, base: null };
}

/* ---------- card lookups ---------- */
let nameIdx = null;
/** EN name (or a normalised form of it) -> index row */
export function cardIdx(name) {
  if (!nameIdx) {         // exact names first ('Lava Axe' vs 'Lava, Axe' normalise to the same key), then normalised
    nameIdx = new Map(); const loose = new Map();
    IDX.cards.forEach((c, i) => {
      if (!nameIdx.has(c[0])) nameIdx.set(c[0], i);
      if (!loose.has(IDX.n[i])) loose.set(IDX.n[i], i);
      if (c[0].includes(' // ')) { const f = c[0].split(' // ')[0]; if (!nameIdx.has(f)) nameIdx.set(f, i); if (!loose.has(norm(f))) loose.set(norm(f), i); }
    });
    nameIdx.loose = loose;
  }
  const hit = nameIdx.get(name || '');
  return hit != null ? hit : nameIdx.loose.get(norm(name || ''));
}
/** the card's name in language l (EN if there's no print in l) */
export function locName(i, l) { return (l !== 'en' && IDX.raw[l] && IDX.raw[l][i]) || IDX.cards[i][0]; }
/** keywords a card has (own) and keywords its text mentions (ment) */
export function rowKws(i) { const c = IDX.cards[i]; return { own: c[3].map(x => IDX.kw[x]), ment: (c[4] || []).map(x => IDX.kw[x]) }; }
export function kwName(k, l) { return (l && l !== 'en' && REM[k] && REM[k][l] && REM[k][l].name) || null; }
/** keyword label in the card language (Fliegend), else the CR name */
export function kwLabel(k) { const n = kwName(k, settings.lang); return n && n.toLowerCase() !== k.toLowerCase() ? n : k; }
