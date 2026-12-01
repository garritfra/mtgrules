/* Card of the day on the home page: picked from the card index (or, before it has loaded, taken from the
   <meta name="rb-cotd"> the Worker puts into the page), then completed with art and image from Scryfall –
   the newest print in the card language, if there is one. Stored for the day in localStorage. */
import { LS, settings } from './store.js';
import { enc, today, online } from './util.js';
import { IDX } from './data.js';
import { cardSlug } from './links.js';
import { sf, faceList, img, once, prefetchImages } from './scryfall.js';
import { cotdIndex, inCotdPool } from './lib/cotd.js';

let pool = null;
let onUpdate = () => { };
export const onCotdUpdate = f => { onUpdate = f; };

/** with the card index: today's card */
export function cardOfDay() {
  const day = today(), st = LS.get('cotd', null);
  if (st && st.date === day) { if (online() && (!st.art || (settings.lang !== 'en' && !(st.loc || {}).hasOwnProperty(settings.lang)))) fetchCotd(st); return view(st); }
  if (!pool) pool = IDX.cards.map((c, i) => i).filter(i => inCotdPool(IDX.cards[i], IDX.cx[i]));
  const i = pool[cotdIndex(day, pool.length)], c = IDX.cards[i];
  const o = { date: day, i, name: c[0], slug: cardSlug(i), type: c[1], mana: c[2], kws: c[3].map(x => IDX.kw[x]) };
  LS.set('cotd', o); if (online()) fetchCotd(o);
  return view(o);
}
/** before the card index: from the Worker's meta tag or from the last visit (or null) */
export function earlyCotd() {
  const day = today(), st0 = LS.get('cotd', null), st = st0 && st0.date === day ? st0 : null;
  let o = st;
  if (!(st && st.slug && st.art && st.type)) {
    let meta = null;
    try { const m = document.querySelector('meta[name="rb-cotd"]'); meta = m && JSON.parse(m.content); } catch (e) { }
    if (meta && meta.date === day && (!st || st.name === meta.name)) {     // older entries lack slug/type: complete them
      o = Object.assign({}, meta, st || {}, { slug: meta.slug, type: meta.type, mana: meta.mana, kws: meta.kws });
      if (!o.art) o.art = meta.art; if (!o.img) o.img = meta.img;
      LS.set('cotd', o);
    }
  }
  if (o && online() && settings.lang !== 'en' && !(o.loc || {}).hasOwnProperty(settings.lang)) fetchCotd(o);   // German etc. print
  return o ? view(o) : null;
}
/** the card in the card language: image, art and artist of the newest print in that language, if one exists */
function view(o) { const x = settings.lang !== 'en' && o.loc && o.loc[settings.lang]; return x ? Object.assign({}, o, x) : o; }
async function fetchCotd(o) {
  const l = settings.lang;
  if (!once('cotd:' + o.date + ':' + l)) return;
  const pick = c => { const f = faceList(c)[0]; return { art: img(f, c, 'art_crop'), img: img(f, c, 'normal'), artist: c.artist || f.artist || '', pname: c.printed_name || f.printed_name || null }; };
  try {
    let oid = o.oid;
    if (!o.art) {
      const r = await sf('/cards/named?exact=' + enc(o.name)); if (!r.ok) return;
      const c = await r.json(); oid = c.oracle_id; Object.assign(o, pick(c), { oid });
    }
    if (l !== 'en' && oid && !(o.loc || {}).hasOwnProperty(l)) {
      const r = await sf(`/cards/search?unique=prints&order=released&dir=desc&q=${enc('oracleid:' + oid + ' lang:' + l)}`);
      if (r.ok || r.status === 404) { o.loc = o.loc || {}; o.loc[l] = r.ok ? pick((await r.json()).data[0]) : 0; }
    }
    const v = view(o);
    LS.set('cotd', o); prefetchImages([v.art, v.img]);
    onUpdate();
  } catch (e) { }
}
