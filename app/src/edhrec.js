/* Similar cards from EDHREC: its card pages carry a hand-picked list of six cards Commander players see as
   alternatives. Loaded when the section scrolls into view, kept with the card in the card cache (works offline later).
   The six cards themselves are fetched from Scryfall in one request, so they show thumbnails and open instantly.
   EDHREC's JSON is not a documented API – anything unexpected just means "no list". */
import { online, enc } from './util.js';
import { IDX, cardIdx } from './data.js';
import { slug } from './lib/search.js';
import { cache, saveCache } from './store.js';
import { once, wasTried, collection, makeCard, makePrint, cardKey, prefetchImages, sf } from './scryfall.js';

const BASE = 'https://json.edhrec.com/pages';

/** EDHREC's slug for card i: ours, of the front face (Delver of Secrets, Fire // Ice -> fire). null for digital-only
    cards (not on EDHREC), joke cards and names that need a set suffix (not there under a plain name). */
export const edhrecSlug = (i, en) => (i == null || (!IDX.cards[i][5] && !IDX.slugs[i] && !IDX.digital.has(i))) ? slug(en.split(' // ')[0]) : null;
export const edhrecPage = s => 'https://edhrec.com/cards/' + s;

const loading = new Set();
export const similarLoading = s => loading.has(s);
export const similarFailed = s => wasTried('sim:' + s) && !loading.has(s);

async function page(path, hops = 0) {
  const r = await fetch(BASE + path + '.json', { headers: { Accept: 'application/json' } });
  if (!r.ok) return null;
  const j = await r.json();
  if (j && typeof j.redirect === 'string' && hops < 2) return page(j.redirect, hops + 1);   // {redirect: '/cards/…'}
  return j;
}

/** the similar cards as indexes into the card index (names we don't know are left out) */
export const similarCards = c => (c && c.similar ? c.similar.map(n => cardIdx(n)).filter(j => j != null && !IDX.slugs[j]) : []);

/** text + images of the similar cards in one Scryfall request, into the card cache (best effort) */
async function fetchCards(js) {
  const missing = js.filter(j => !cache[cardKey(j)]);
  if (missing.length) {
    try {
      const r = await collection(missing.map(j => ({ name: IDX.cards[j][0] })));
      if (r.ok) (await r.json()).data.forEach(x => { const c = makeCard(x); cache[c.name.toLowerCase()] = c; });
    } catch (e) { }
  }
  prefetchImages(js.map(j => cache[cardKey(j)] && cache[cardKey(j)].faces[0].sm));
}

/** the similar cards' newest prints in language l, all in one search (the same print their card page shows, so the
    thumbnail matches). Resolves true if any print was stored. */
export async function localizeSimilar(c, l) {
  const cs = similarCards(c).map(j => cache[cardKey(j)]).filter(x => x && x.oid && x.prints[l] === undefined);
  if (l === 'en' || !cs.length || !online() || !once('simprints:' + c.oid + ':' + l)) return false;
  const k = c.oid + ':' + l; localizing.add(k);
  try {
    const q = '(' + cs.map(x => 'oracleid:' + x.oid).join(' or ') + ') lang:' + l;
    const r = await sf(`/cards/search?unique=prints&order=released&dir=desc&q=${enc(q)}`);
    if (!r.ok && r.status !== 404) return true;           // settled without prints: thumbnails fall back to English
    const j = r.ok ? await r.json() : { data: [], has_more: false };
    for (const x of cs) {
      const hit = j.data.find(p => (p.oracle_id || ((p.card_faces || [])[0] || {}).oracle_id) === x.oid);
      if (hit) x.prints[l] = makePrint(hit); else if (!j.has_more) x.prints[l] = 0;   // 0: no print in this language
    }
    prefetchImages(cs.map(x => x.prints[l] && x.prints[l].faces[0].sm));
    saveCache(); return true;
  } catch (e) { return true; } finally { localizing.delete(k); }
}
const localizing = new Set();
/** false while the localized thumbnails may still come (then show an empty thumbnail, not the English one) */
export const similarPrintsSettled = (c, l) => l === 'en' || !online() || (wasTried('simprints:' + c.oid + ':' + l) && !localizing.has(c.oid + ':' + l));

/** c.similar = EDHREC's names (English); resolves true when something changed */
export async function getSimilar(c, s) {
  if (!c || !s || c.similar || !online() || !once('sim:' + s)) return false;
  loading.add(s);
  try {
    const j = await page('/cards/' + s);
    const names = j && Array.isArray(j.similar) ? j.similar.filter(n => typeof n === 'string') : null;
    if (!names) return true;                       // nothing usable: show "none", try again next session
    c.similar = names;
    await fetchCards(similarCards(c));
    saveCache(); return true;
  } catch (e) { return true; } finally { loading.delete(s); }
}
