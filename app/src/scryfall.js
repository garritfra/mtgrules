/* Card details from the Scryfall API (text, prints in other languages, rulings), cached in localStorage. */
import { API } from './config.js';
import { sleep, enc, online } from './util.js';
import { cache, saveCache } from './store.js';
import { IDX } from './data.js';
import { slug } from './lib/search.js';

let lastReq = 0;
/** Scryfall asks for ≤10 requests per second; 429 -> wait and retry */
export async function sf(path, opts = {}) {
  const w = lastReq + 110 - Date.now(); if (w > 0) await sleep(w);
  lastReq = Date.now();
  const r = await fetch(path.startsWith('http') ? path : API + path, Object.assign({ headers: { Accept: 'application/json' } }, opts));
  if (r.status === 429) { await sleep(1000); return sf(path, opts); }
  return r;
}
export const collection = identifiers => sf('/cards/collection', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ identifiers }) });
export const faceList = c => (c.card_faces && c.card_faces.length ? c.card_faces : [c]);
export const img = (f, c, size) => (f.image_uris || c.image_uris || {})[size] || null;

export function makeCard(c) {
  const fs = faceList(c);
  return {
    name: c.name, oid: c.oracle_id || fs[0].oracle_id, id: c.id, set: c.set, setName: c.set_name, cn: c.collector_number, date: c.released_at, uri: (c.scryfall_uri || '').split('?')[0], t: Date.now(),
    faces: fs.map(f => ({ name: f.name, mana: f.mana_cost || '', type: f.type_line || c.type_line, oracle: f.oracle_text || '',
      pt: f.power != null ? f.power + '/' + f.toughness : (f.loyalty ? '[' + f.loyalty + ']' : (f.defense ? '<' + f.defense + '>' : '')),
      img: img(f, c, 'normal'), sm: img(f, c, 'small') })),
    kw: c.keywords || [], rulings: null, prints: {}
  };
}
export function makePrint(p) {
  return { name: faceList(p).map(f => f.printed_name || f.name).join(' // '), set: p.set, setName: p.set_name, cn: p.collector_number, date: p.released_at, artist: p.artist || null, uri: (p.scryfall_uri || '').split('?')[0],
    faces: faceList(p).map(f => ({ name: f.printed_name || f.name, type: f.printed_type_line || f.type_line, text: f.printed_text || f.oracle_text || '', img: img(f, p, 'normal'), sm: img(f, p, 'small') })) };
}
/* cards whose name is ambiguous (suffixed slug, mostly Un-cards) are cached and fetched by their first printing */
export function cardKey(i) { return IDX.slugs[i] ? 'slug:' + IDX.slugs[i] : IDX.cards[i][0].toLowerCase(); }
export function cardPath(i) {
  const x = IDX.slugs[i]; if (!x) return null;
  const base = slug(IDX.cards[i][0]), rest = base ? x.slice(base.length + 1) : x, j = rest.indexOf('-');
  return '/cards/' + rest.slice(0, j) + '/' + rest.slice(j + 1);
}

/* Network state lives in memory only (never in the cached card objects): one attempt per thing and session.
   A marker that got saved to localStorage mid-request once made getRulings resolve instantly forever ->
   endless render loop that froze the tab. */
const tried = new Set();
export const once = key => { if (tried.has(key)) return false; tried.add(key); return true; };
export const wasTried = key => tried.has(key);

export async function getCard(name, key, path) {
  const k = key || name.toLowerCase();
  if (cache[k]) return cache[k];
  if (!online()) return null;
  const r = await sf(path || '/cards/named?exact=' + enc(name));
  if (!r.ok) return null;
  const c = makeCard(await r.json());
  if (key) cache[k] = c; else { cache[c.name.toLowerCase()] = c; if (c.name.toLowerCase() !== k) cache[k] = c; }
  saveCache(); return c;
}
/** the newest print in language l; resolves true if a print was stored */
export async function getPrint(c, l) {
  if (l === 'en' || c.prints[l] !== undefined || !online() || !once('print:' + c.oid + ':' + l)) return false;
  try {
    const r = await sf(`/cards/search?unique=prints&order=released&dir=desc&q=${enc('oracleid:' + c.oid + ' lang:' + l)}`);
    if (r.ok || r.status === 404) { c.prints[l] = r.ok ? makePrint((await r.json()).data[0]) : 0; saveCache(); return true; }
  } catch (e) { }
  return false;
}
/* Editions: every print of a card in one language (newest first, as on Scryfall), and one print by set + number.
   A print is addressed as '<set>-<collector number>' (eld-155) – in the card URL: /card/<slug>/<lang>/<set>-<number>. */
export const printKey = p => p.set + '-' + p.cn;
export function parsePrintKey(k) { const i = (k || '').indexOf('-'); return i > 0 ? { set: k.slice(0, i).toLowerCase(), cn: k.slice(i + 1) } : null; }
const listItem = p => ({ set: p.set, setName: p.set_name, cn: p.collector_number, date: p.released_at, digital: !!p.digital, lang: p.lang });
/** the list of prints of card c in language l: {items, next}; more = load the next page. Resolves true if it changed */
export async function getPrints(c, l, more) {
  c.printList = c.printList || {};
  const cur = c.printList[l];
  if ((cur && !more) || (more && (!cur || !cur.next)) || !online() || !once('prints:' + c.oid + ':' + l + ':' + (more ? cur.items.length : 0))) return false;
  try {
    const r = await sf(more ? cur.next : `/cards/search?unique=prints&order=released&dir=desc&include_extras=true&q=${enc('oracleid:' + c.oid + ' lang:' + l)}`);
    if (!r.ok && r.status !== 404) return false;
    const j = r.ok ? await r.json() : { data: [] };
    c.printList[l] = { items: (more ? cur.items : []).concat(j.data.map(listItem)), next: j.has_more ? j.next_page : null };
    saveCache(); return true;
  } catch (e) { return false; }
}
/** one print (set + collector number) in language l -> stored in c.byPrint; resolves true if it was fetched */
export async function getPrintByKey(c, key, l) {
  c.byPrint = c.byPrint || {};
  const id = key + '/' + l, pk = parsePrintKey(key);
  if (c.byPrint[id] !== undefined || !pk || !online() || !once('print:' + c.oid + ':' + id)) return false;
  try {
    const r = await sf(`/cards/${enc(pk.set)}/${enc(pk.cn)}${l !== 'en' ? '/' + l : ''}`);
    if (!r.ok && r.status !== 404) return false;
    const j = r.ok ? await r.json() : null;
    c.byPrint[id] = j && (j.oracle_id || faceList(j)[0].oracle_id) === c.oid ? makePrint(j) : 0;   // 0: no such print of this card
    saveCache(); return true;
  } catch (e) { return false; }
}

/* rulings, each with its source – 'wotc' (official, as on Gatherer) or 'scryfall' (Scryfall's own notes) */
export const rulingsStale = c => !c.rulings || c.rulings.some(r => !r.s);     // cached before sources were kept
export const needRulings = c => c && rulingsStale(c) && online() && !tried.has('rul:' + c.id);
/** resolves true if the rulings changed */
export async function getRulings(c) {
  if (!rulingsStale(c) || !online() || !once('rul:' + c.id)) return false;
  try { const r = await sf(`/cards/${c.id}/rulings`); if (r.ok) { c.rulings = (await r.json()).data.map(x => ({ d: x.published_at, t: x.comment, s: x.source })); saveCache(); return true; } } catch (e) { }
  return false;
}
/** card images into the cache, so decks and visited cards show them offline */
export function prefetchImages(urls) {
  if (!window.caches) return;
  (async () => { const ch = await caches.open('rb-img'); for (const u of [...new Set(urls.filter(Boolean))]) { try { if (!(await ch.match(u))) { const r = await fetch(u, { mode: 'cors' }); if (r.ok) await ch.put(u, r); } } catch (e) { } await sleep(30); } })();
}

const loading = new Set();
export const isLoading = name => loading.has(name);
/** fetch a card's details once; resolves true when they arrived */
export async function loadCard(name, key, path) {
  const lk = key || name;
  if (!name || loading.has(lk) || !online() || !once('card:' + lk)) return false;
  loading.add(lk);
  let c = null;
  try { c = await getCard(name, key, path); if (c) prefetchImages([c.faces[0].img]); } catch (e) { } finally { loading.delete(lk); }
  return !!c;
}
