/* Decks: import a pasted list (names in any language, Moxfield/Archidekt/Arena formats), and keep its cards
   available offline (text, prints in the card language, rulings, images) – in the background. */
import { addDeck, saveDecks, cache, saveCache, settings, decks } from '../store.js';
import { t } from '../i18n.js';
import { LANGS } from '../config.js';
import { enc, online } from '../util.js';
import { IDX, cardIdx } from '../data.js';
import { sf, collection, makeCard, makePrint, faceList, prefetchImages, rulingsStale, getRulings } from '../scryfall.js';
import { parseDeck } from '../lib/deck.js';
import { searchCards, norm } from '../lib/search.js';

let onProgress = () => { };
/** main.js: called whenever a deck's sync state changes (to re-render the deck page) */
export const onDeckProgress = f => { onProgress = f; };

/** -> {deck, lost: [names not found]} */
export async function importDeck(name, text, status) {
  const { entries, bad } = parseDeck(text);
  if (!entries.length) throw new Error(t('i.noCards'));
  const missing = [];
  // 1) offline: match names against the card index (any language)
  entries.forEach(e => {
    let i = cardIdx(e.name);
    if (i == null) { const r = searchCards(IDX, e.name, 1)[0]; if (r && norm(r.name) === norm(e.name)) i = r.i; }
    if (i != null) e.en = IDX.cards[i][0]; else missing.push(e);
  });
  // 2) online fallback for unknown names (set + number)
  if (missing.length && online()) {
    status(t('i.lookup'));
    for (let i = 0; i < missing.length; i += 75) {
      const r = await collection(missing.slice(i, i + 75).map(e => e.set && e.cn ? { set: e.set, collector_number: e.cn } : { name: e.name.split(' // ')[0] }));
      if (r.ok) (await r.json()).data.forEach(c => { const e = missing.find(m => (m.set === c.set && m.cn === c.collector_number) || norm(m.name.split(' // ')[0]) === norm(c.name.split(' // ')[0])); if (e) e.en = c.name; });
    }
  }
  const ok = entries.filter(e => e.en), lost = entries.filter(e => !e.en).map(e => e.name).concat(bad);
  const deck = { id: Date.now().toString(36), name: name || t('d.default'), created: Date.now(), entries: [] };
  ok.forEach(e => { const x = deck.entries.find(y => y.name === e.en && y.section === e.section); if (x) x.count += e.count; else deck.entries.push({ name: e.en, count: e.count, section: e.section, set: e.set, cn: e.cn }); });
  deck.cmd = (deck.entries.find(e => e.section === 'Commander') || {}).name || '';
  if (!name && deck.cmd) deck.name = deck.cmd.split(' // ')[0];      // unnamed: call it after its commander, not "Deck"
  addDeck(deck);
  syncDeck(deck);
  return { deck, lost };
}
export const syncText = s => Array.isArray(s) ? t(s[0], s[1]) : '';
/** decks with cards that aren't cached yet */
export function syncAll() { decks.filter(d => d.entries.some(e => !cache[e.name.toLowerCase()])).forEach(syncDeck); }

/** background: card texts, prints in the card language, rulings, images -> offline */
export async function syncDeck(deck) {
  if (!online()) return;
  const set = (k, v) => { deck.sync = [k, v]; onProgress(deck); };
  const todo = deck.entries.filter(e => !cache[e.name.toLowerCase()]);
  for (let i = 0; i < todo.length; i += 75) {
    set('sync.texts', { a: Math.min(i + 75, todo.length), b: todo.length });
    const r = await collection(todo.slice(i, i + 75).map(e => ({ name: e.name.split(' // ')[0] })));
    if (r.ok) (await r.json()).data.forEach(c => { const x = makeCard(c); cache[x.name.toLowerCase()] = x; });
    saveCache();
  }
  const l = settings.lang, cs = deck.entries.map(e => cache[e.name.toLowerCase()]).filter(Boolean);
  if (l !== 'en') {
    const need = cs.filter(c => c.prints[l] === undefined);
    for (let i = 0; i < need.length; i += 15) {
      set('sync.prints', { lang: LANGS[l], a: Math.min(i + 15, need.length), b: need.length });
      const part = need.slice(i, i + 15), byOid = {}; part.forEach(c => byOid[c.oid] = c);
      let url = `/cards/search?unique=prints&order=released&dir=desc&q=${enc('lang:' + l + ' (' + part.map(c => 'oracleid:' + c.oid).join(' or ') + ')')}`;
      while (url) {
        const r = await sf(url); if (!r.ok) break;
        const d = await r.json();
        d.data.forEach(p => { const c = byOid[p.oracle_id || faceList(p)[0].oracle_id]; if (c && !c.prints[l]) c.prints[l] = makePrint(p); });
        url = d.has_more ? d.next_page : null;
      }
      part.forEach(c => { if (!c.prints[l]) c.prints[l] = 0; });
      saveCache();
    }
  }
  prefetchImages(cs.flatMap(c => [c.faces[0].img, c.prints[l] && c.prints[l].faces[0].img]));
  const nr = cs.filter(rulingsStale);
  for (let i = 0; i < nr.length; i++) { if (i % 10 === 0) set('sync.rulings', { a: i, b: nr.length }); await getRulings(nr[i]); }
  delete deck.sync; saveDecks(); onProgress(deck);
}
