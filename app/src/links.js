/* URLs: /card/<slug>[/<lang>], /kw/<slug>, /gl/<slug>, /x/<thing>/<thing>, /topic/<id>.
   Names <-> slugs, built once the rulebook (keywords, glossary) and the card index have loaded. */
import { LINKS } from './config.js';
import { R, IDX, ABILITY_WORDS, cardIdx } from './data.js';
import { slug, ASCII } from './lib/search.js';
import { enc } from './util.js';

let SLUG2I = null, I2SLUG = null, KWSLUG = null, GLSLUG = null;
/** keywords + glossary: available as soon as the rulebook has loaded */
export function buildRuleSlugs() {
  KWSLUG = new Map(Object.keys(R.keywords).concat(ABILITY_WORDS).map(k => [slug(k), k]));
  GLSLUG = new Map(Object.keys(R.glossary).map(g => [slug(g), g]));
}
/** cards: base slugs come from the data worker (or are computed here); ambiguous names have a suffixed slug in IDX.slugs */
export function buildSlugs(base) {
  // plain-ASCII names: slug === normalised name with '-' for ' ' (checked in the unit tests), so no second pass over the text
  base = base || IDX.cards.map((c, i) => ASCII.test(c[0]) ? IDX.n[i].replace(/ /g, '-') : slug(c[0]));
  I2SLUG = base.map((b, i) => IDX.slugs[i] || b);
  SLUG2I = new Map();
  I2SLUG.forEach((x, i) => { if (!SLUG2I.has(x)) SLUG2I.set(x, i); });
  base.forEach((b, i) => { if (b && !SLUG2I.has(b)) SLUG2I.set(b, i); });   // plain slug of an all-joke group -> first
  buildRuleSlugs();
}
export const cardSlug = i => I2SLUG && I2SLUG[i];
export const slugIndex = s => SLUG2I && SLUG2I.has(s) ? SLUG2I.get(s) : null;
const slugMode = () => LINKS === 'slug' && I2SLUG;
const ruleSlugMode = () => LINKS === 'slug' && KWSLUG;
function cardParam(en) {        // EN name or index row
  if (typeof en === 'number') return slugMode() ? I2SLUG[en] : enc(IDX.cards[en][0]);
  const i = slugMode() ? cardIdx(en) : null; return i != null ? I2SLUG[i] : enc(en);
}
function kwParam(k) { return ruleSlugMode() && KWSLUG.get(slug(k)) === k ? slug(k) : enc(k); }
function glParam(g) { return ruleSlugMode() && GLSLUG.get(slug(g)) === g ? slug(g) : enc(g); }
/** /card/<slug>[/<lang>[/<set>-<number>]] – a print needs a language (en for English prints) */
export const cardHref = (en, lang, print) => '/card/' + cardParam(en) + (lang || print ? '/' + (lang || 'en') : '') + (print ? '/' + enc(print) : '');
export const kwHref = k => '/kw/' + kwParam(k);
export const glHref = g => '/gl/' + glParam(g);
export const topicHref = id => '/topic/' + id;
function idParam(id) {          // thing id ('card:Lava Axe') -> URL segment
  if (!slugMode() && !ruleSlugMode()) return enc(id);
  const [ty, ...r] = id.split(':'), v = r.join(':');
  return ty + ':' + (ty === 'card' ? cardParam(v) : ty === 'kw' ? kwParam(v) : enc(v));
}
export const xHref = (a, b) => '/x/' + [a, b].filter(Boolean).map(idParam).join('/');
export const scryfallSearch = q => 'https://scryfall.com/search?q=' + enc(q);

export function resolveCard(p) { if (SLUG2I && SLUG2I.has(p)) return IDX.cards[SLUG2I.get(p)][0]; return p; }
export function resolveKw(p) { return (KWSLUG && (KWSLUG.get(p) || KWSLUG.get(slug(p)))) || p; }
export function resolveGl(p) { return (GLSLUG && (GLSLUG.get(p) || GLSLUG.get(slug(p)))) || p; }
export function resolveId(id) {
  if (!id) return null;
  const [ty, ...r] = id.split(':'), v = r.join(':');
  return ty + ':' + (ty === 'card' ? resolveCard(v) : ty === 'kw' ? resolveKw(v) : v);
}
/** preferred path for a parsed route in the current scheme (old links get rewritten in place) */
export function canonical(r) {
  if (r.p === 'card' && r.name) return cardHref(r.ci != null ? r.ci : r.name, r.lang, r.print);
  if (r.p === 'kw' && r.k) return kwHref(r.k);
  if (r.p === 'gl' && r.g) return glHref(r.g);
  if (r.p === 'x' && (r.a || r.b)) return xHref(r.a, r.b);
  return null;
}
