/* Recently opened pages (home "recent" chips, interaction picker suggestions). Labels are computed when shown,
   so they follow the current languages; card labels are remembered for the time before the card index has loaded. */
import { LS, recent, addRecent, settings } from './store.js';
import { t } from './i18n.js';
import { R, IDX, cardIdx, locName, kwLabel } from './data.js';
import { parse } from './router.js';
import { cName, thingLabel } from './model.js';

let labels = LS.get('rlabels', {});
export function pushRecent(id) {
  addRecent(id);
  if (IDX && /^\/(card|x)\//.test(id)) {
    try { labels[id] = recentLabel(id); const keep = {}; recent.forEach(r => { if (labels[r]) keep[r] = labels[r]; }); labels = keep; LS.set('rlabels', labels); } catch (e) { }
  }
}
/** path -> {label, sub} */
export function recentLabel(id) {
  if (!IDX && /^\/(card|x)\//.test(id)) {      // card names need the index; until it's there use the label stored at the visit
    if (labels[id]) return labels[id];
    const nice = seg => decodeURIComponent(seg).replace(/^[a-z]+:/, '').replace(/-/g, ' ').replace(/\b\p{L}/gu, c => c.toUpperCase());
    const segs = id.split('/').slice(2); return { label: id.startsWith('/x/') ? segs.map(nice).join(' × ') : nice(segs[0]), sub: '' };
  }
  const r = parse(id);
  if (r.p === 'card') { const i = cardIdx(r.name); return i != null ? { label: locName(i, settings.lang), sub: IDX.cards[i][1] } : { label: r.name, sub: t('card') }; }
  if (r.p === 'kw') return { label: kwLabel(r.k), sub: R.keywords[r.k] ? t('kind.kw') + ' · ' + R.keywords[r.k].sec : t('kind.aw') };
  if (r.p === 'rule') return { label: t('ruleN', { n: r.n }), sub: R.titles[(r.n || '').slice(0, 3)] || '' };
  if (r.p === 'gl') return { label: r.g, sub: t('glossary') };
  if (r.p === 'topic') return { label: cName(r.id), sub: t('kind.topic') };
  if (r.p === 'x') return { label: thingLabel(r.a) + ' × ' + thingLabel(r.b), sub: t('crumb.x') };
  return { label: id, sub: '' };
}
export { recent };
