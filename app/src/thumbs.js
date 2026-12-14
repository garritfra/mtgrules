/* Card thumbnails for every card list (search, keyword pages, similar cards, decks – all rows come from cardRow in
   ui/html.js). A row whose image isn't known yet renders a placeholder; when it scrolls near the viewport, the visible
   cards' images arrive from Scryfall in one request per batch – plus one search for the prints in the card language,
   so the thumbnail is the print the card page shows. The placeholder is then swapped in place (no re-render).
   Kept apart from the card cache (small, capped), so long lists don't push out the cards you visited. */
import { esc, enc, online } from './util.js';
import { settings, cache, LS } from './store.js';
import { IDX } from './data.js';
import { sf, collection, cardKey, faceList, img } from './scryfall.js';

const MAX = 3000, BATCH = 24;
const TH = LS.get('thumbs', {});                          // key -> {en, oid, <lang>: url | 0 (no print in that language)}
const save = () => { const ks = Object.keys(TH); if (ks.length > MAX) ks.slice(0, ks.length - MAX + 200).forEach(k => delete TH[k]); LS.set('thumbs', TH); };
const tried = new Set();

/** the thumbnail URL for card i in language l; null = not known yet (placeholder) */
export function thumbSrc(i, l = settings.lang) {
  const k = cardKey(i), c = cache[k], x = TH[k] || {};
  const en = (c && c.faces[0].sm) || x.en || null;
  if (l === 'en' || !en) return l === 'en' ? en : null;
  const pr = c && c.prints[l];
  if (pr) return pr.faces[0].sm || en;
  if (pr === 0 || x[l] === 0) return en;
  return x[l] || (online() ? null : en);
}
/** the thumbnail element of a row */
export const thumbHTML = i => { if (IDX.slugs[i]) return '<span class="thumb" aria-hidden="true"></span>'; const s = thumbSrc(i);   // ambiguous names: no lookup by name
  return s ? `<img class="thumb" src="${esc(s)}" alt="" loading="lazy">` : `<span class="thumb" data-thumb="${i}" aria-hidden="true"></span>`; };

async function fetchBatch(is, l) {
  const fresh = is.filter(i => !tried.has(i + ':' + l)).sort((a, b) => a - b); fresh.forEach(i => tried.add(i + ':' + l));
  if (!fresh.length || !online()) return;
  const needEn = fresh.filter(i => !thumbSrc(i, 'en'));
  if (needEn.length) {
    try {
      const r = await collection(needEn.map(i => ({ name: IDX.cards[i][0] })));
      if (r.ok) {
        const byName = new Map(needEn.map(i => [IDX.cards[i][0].toLowerCase(), i]));
        (await r.json()).data.forEach(c => {
          const i = byName.get(c.name.toLowerCase()); if (i == null) return;
          const f = faceList(c)[0]; TH[cardKey(i)] = Object.assign(TH[cardKey(i)] || {}, { en: img(f, c, 'small'), oid: c.oracle_id || f.oracle_id });
        });
      }
    } catch (e) { }
  }
  if (l !== 'en') {
    const oid = i => (cache[cardKey(i)] || {}).oid || (TH[cardKey(i)] || {}).oid;
    const need = fresh.filter(i => oid(i) && thumbSrc(i, l) == null);
    if (need.length) {
      try {
        const q = '(' + need.map(i => 'oracleid:' + oid(i)).join(' or ') + ') lang:' + l;
        const r = await sf(`/cards/search?unique=prints&order=released&dir=desc&q=${enc(q)}`);
        if (r.ok || r.status === 404) {
          const j = r.ok ? await r.json() : { data: [], has_more: false };
          need.forEach(i => {
            const hit = j.data.find(p => (p.oracle_id || faceList(p)[0].oracle_id) === oid(i)), k = cardKey(i);
            if (hit) TH[k][l] = img(faceList(hit)[0], hit, 'small'); else if (!j.has_more) TH[k][l] = 0;   // newest first: the card page's print
          });
        }
      } catch (e) { }
    }
  }
  save();
  fresh.forEach(i => document.querySelectorAll(`#view .thumb[data-thumb="${i}"]`).forEach(el => {
    const s = thumbSrc(i, l); if (!s) return;
    const im = document.createElement('img'); im.className = 'thumb'; im.alt = ''; im.src = s; el.replaceWith(im);
  }));
}

let obs = null, queue = new Set(), timer = 0;
function flush() {
  timer = 0;
  const l = settings.lang, is = [...queue].sort((a, b) => a - b); queue = new Set();
  for (let n = 0; n < is.length; n += BATCH) fetchBatch(is.slice(n, n + BATCH), l);
}
/** after each render: load the thumbnails of rows that come into view */
export function watchThumbs() {
  const els = document.querySelectorAll('#view .thumb[data-thumb]');
  if (obs) obs.disconnect();
  if (!els.length || !online()) return;
  if (!('IntersectionObserver' in window)) { els.forEach(el => queue.add(+el.dataset.thumb)); return flush(); }
  obs = new IntersectionObserver(es => es.forEach(e => {
    if (!e.isIntersecting) return;
    obs.unobserve(e.target); queue.add(+e.target.dataset.thumb);
    if (!timer) timer = setTimeout(flush, 60);
  }), { rootMargin: '400px 0px' });
  els.forEach(el => obs.observe(el));
}
