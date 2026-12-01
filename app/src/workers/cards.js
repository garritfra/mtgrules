/* Off-main-thread data loading (see data.js):
   'cards'   data/cards.json (2.9 MB, 35k cards) + normalised search names (n) + base link slugs (base)
   'lang'    data/names-<l>.json + its normalised search names
   Parsing these and normalising every name used to freeze a phone for seconds on the first visit. */
import { norm, slug, ASCII } from '../lib/search.js';

self.onmessage = async e => {
  const q = e.data || {};
  try {
    if (q.type === 'lang') {
      const names = await (await fetch(`/data/names-${q.l}.json`)).json();
      self.postMessage({ id: q.id, names, loc: names.map(x => x ? norm(x) : 0) });
      return;
    }
    const json = await (await fetch('/data/cards.json')).json();
    const n = json.cards.map(c => norm(c[0]));
    const base = json.cards.map((c, i) => ASCII.test(c[0]) ? n[i].replace(/ /g, '-') : slug(c[0]));
    self.postMessage({ id: q.id, json, n, base });
  } catch (err) { self.postMessage({ id: q.id, error: String(err) }); }
};
