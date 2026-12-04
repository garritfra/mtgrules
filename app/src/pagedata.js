/* What a page says, as plain data: the WebMCP tools return it as JSON (agent.js), the Copy menu turns it into
   Markdown (lib/markdown.js). English, official text only – the same lookups and ranking the pages show. */
import { R, REM, IDX, whenRules, ensureCards, loadLang, cardIdx, rowKws } from './data.js';
import { LANGS } from './config.js';
import { cache } from './store.js';
import { cardHref, kwHref, glHref, topicHref, xHref } from './links.js';
import { kwSearch, thing, cardConcepts, whyText } from './model.js';
import { getCard, getRulings, cardKey, cardPath } from './scryfall.js';
import * as C from './lib/concepts.js';
import { section, subtree, parentOf, interact } from './lib/rules.js';
import { searchCards, norm } from './lib/search.js';

export const url = path => location.origin + path;
const eff = () => R.effective || null;
export const rule = n => ({ number: n, text: R.rules[n], url: url('/rule/' + n) });
const topicName = id => { const c = C.get(id); return c ? c.name.en : id; };

/** a keyword (or ability word) by name in any card language -> its CR name */
export function findKeyword(q) {
  const k = kwSearch(q, 1)[0];
  if (k && k.s <= 1) return k.k;
  const nq = norm(q);                     // kwSearch only looks at the user's search languages
  return Object.keys(REM).find(x => Object.values(REM[x]).some(r => r.name && norm(r.name) === nq)) || null;
}
/** a card by name in any card language (loads the other languages' names on the first miss) -> index row */
export async function findCard(name) {
  await ensureCards();
  const q = String(name || ''), i = cardIdx(q); if (i != null) return i;
  const exact = () => { const h = searchCards(IDX, q, 1)[0]; return h && norm(h.name) === norm(q) ? h.i : null; };
  let j = exact();
  if (j == null) { for (const l of Object.keys(LANGS)) await loadLang(l); j = exact(); }
  if (j == null) { const h = searchCards(IDX, q, 1)[0]; if (h) j = h.i; }         // best partial match ("Questentier" -> "Das Questentier")
  return j;
}

export function keywordData(k) {
  const kw = R.keywords[k], rem = REM[k] || {};
  if (!kw) return { name: k, kind: 'ability word', rules: [rule('207.2c')], note: 'Ability words have no rules meaning of their own (rule 207.2c).', url: url(kwHref(k)), rules_effective: eff() };
  return {
    name: k, kind: kw.kind === 'action' ? 'keyword action' : 'keyword ability', section: kw.sec,
    reminder_text: rem.en ? rem.en.text : null,
    names: Object.fromEntries(Object.keys(rem).filter(l => rem[l].name).map(l => [l, rem[l].name])),
    rules: section(kw.sec).map(rule), url: url(kwHref(k)), rules_effective: eff(),
  };
}

export function ruleData(n) {
  if (!R.rules[n]) return null;
  const parent = /^\d{3}\.\d+[a-z]$/.test(n) ? parentOf(n) : null;
  return { ...rule(n), chapter: R.titles[n.slice(0, 3)] || null, parent: parent ? rule(parent) : null, subrules: subtree(n).filter(x => x !== n).slice(0, 80).map(rule), rules_effective: eff() };
}

export const glossaryData = g => R.glossary[g] ? { term: g, text: R.glossary[g], url: url(glHref(g)), rules_effective: eff() } : null;

export function topicData(id) {
  const c = C.get(id); if (!c) return null;
  return { id, name: c.name.en, rules: c.rules.map(rule), url: url(topicHref(id)), rules_effective: eff() };
}

/** a card's page (index row i); loads Oracle text and rulings from Scryfall when online. lang: the page's card language */
export async function cardData(i, lang) {
  const [en, type, mana] = IDX.cards[i], kws = rowKws(i);
  let c = null; try { c = await getCard(en, IDX.slugs[i] ? cardKey(i) : null, cardPath(i)); if (c) await getRulings(c); } catch (e) { /* offline: index data only */ }
  const p = c && lang && lang !== 'en' && c.prints[lang];
  return {
    name: en, ...(p ? { localized: { lang, name: p.name } } : {}), type, mana_cost: mana,
    faces: c ? c.faces.map(f => ({ name: f.name, mana_cost: f.mana, type: f.type, oracle_text: f.oracle, ...(f.pt ? { stats: f.pt } : {}) })) : null,
    keywords: kws.own.map(k => (R.keywords[k] ? keywordData(k) : { name: k, kind: 'ability word', url: url(kwHref(k)) })).map(({ names, rules_effective, ...k }) => k),
    mentioned_keywords: kws.ment,
    topics: cardConcepts(i, c).map(id => ({ id, name: topicName(id), rules: C.get(id).rules, url: url(topicHref(id)) })),
    rulings: c && c.rulings ? c.rulings.map(r => ({ date: r.d, text: r.t, source: r.s })) : null,
    url: url(cardHref(i)), scryfall: c ? c.uri : null, rules_effective: eff(),
    ...(c ? {} : { note: 'Card text and rulings come from Scryfall and could not be loaded (offline?).' }),
  };
}

/** two things (ids like 'kw:Ward', 'card:Sol Ring', 'rule:702.19b', 'topic:mana') -> the ranked rules between them */
export async function interactionData(ia, ib) {
  const A = thing(ia), B = thing(ib);
  const ranked = C.merge(interact(A, B), C.rank(A, B, R.rules)).slice(0, 15);
  const label = id => { const [ty, ...r] = id.split(':'), v = r.join(':'); return ty === 'rule' ? 'Rule ' + v : ty === 'topic' ? topicName(v) : v; };
  const rulings = [];
  for (const [x, y] of [[A, B], [B, A]]) {           // rulings of one side that mention the other (as on the page)
    if (!x.name) continue;
    const c = cache[x.name.toLowerCase()] || await getCard(x.name).catch(() => null); if (!c) continue;
    if (!c.rulings) await getRulings(c).catch(() => false);
    const terms = (y.kws || []).concat(y.aw ? [y.aw] : []).map(k => k.toLowerCase()).concat(y.name ? [y.name.toLowerCase()] : []).concat(y.rule ? [y.rule] : []);
    (c.rulings || []).filter(r => terms.some(tt => r.t.toLowerCase().includes(tt))).forEach(r => rulings.push({ card: x.name, date: r.d, text: r.t }));
  }
  return {
    a: { id: ia, label: label(ia) }, b: { id: ib, label: label(ib) },
    rules: ranked.map(r => ({ ...rule(r.n), score: r.s, why: r.why.slice(0, 3).map(w => whyText(w, true)) })),
    rulings, url: url(xHref(ia, ib)), rules_effective: eff(),
  };
}

/** the current page as {kind, data}, or null for pages without one (home, search, decks …) */
export async function routeData(route) {
  await whenRules();
  switch (route.p) {
    case 'card': { await ensureCards(); const i = route.ci != null ? route.ci : cardIdx(route.name); return i != null ? { kind: 'card', data: await cardData(i, route.lang) } : null; }
    case 'kw': return R.keywords[route.k] || route.k ? { kind: 'kw', data: keywordData(route.k) } : null;
    case 'rule': { const d = ruleData(route.n); return d && { kind: 'rule', data: d }; }
    case 'gl': { const d = glossaryData(route.g); return d && { kind: 'gl', data: d }; }
    case 'topic': { const d = topicData(route.id); return d && { kind: 'topic', data: d }; }
    case 'x': if (route.a && route.b) { await ensureCards(); return { kind: 'x', data: await interactionData(route.a, route.b) }; } return null;
  }
  return null;
}
