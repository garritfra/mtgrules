/* WebMCP: the app's lookups as tools for AI agents in the browser (https://developer.chrome.com/docs/ai/webmcp).
   Read-only, official text only (Comprehensive Rules, Scryfall Oracle text and rulings, reminder text) – the same
   data and ranking the pages show, as JSON. Registered right at start-up (tools wait for the data themselves),
   so agents and Lighthouse see them immediately. Without WebMCP support in the browser this does nothing. */
import { R, REM, IDX, whenRules, ensureCards, loadLang, cardIdx, rowKws } from './data.js';
import { LANGS } from './config.js';
import { go } from './router.js';
import { cardHref, kwHref, xHref } from './links.js';
import { kwSearch, ruleSearch, topicSearch, cName, resolveThing, thing, cardConcepts, whyText } from './model.js';
import { getCard, getRulings, cardKey, cardPath } from './scryfall.js';
import * as C from './lib/concepts.js';
import { section, subtree, parentOf, interact } from './lib/rules.js';
import { searchCards, norm } from './lib/search.js';

const url = path => location.origin + path;
const ruleUrl = n => url('/rule/' + n);
const rule = n => ({ number: n, text: R.rules[n], url: ruleUrl(n) });
const READ = { readOnlyHint: true, untrustedContentHint: false, consequentialHint: false };
const str = (description, extra) => Object.assign({ type: 'string', description }, extra);
const fail = message => ({ error: message });

/** a keyword (or ability word) by name in any card language -> its CR name */
function findKeyword(q) {
  const k = kwSearch(q, 1)[0];
  if (k && k.s <= 1) return k.k;
  const nq = norm(q);                     // kwSearch only looks at the user's search languages
  return Object.keys(REM).find(x => Object.values(REM[x]).some(r => r.name && norm(r.name) === nq)) || null;
}
/** a card by name in any card language (loads the other languages' names on the first miss) -> index row */
async function findCard(name) {
  await ensureCards();
  const q = String(name || ''), i = cardIdx(q); if (i != null) return i;
  const exact = () => { const h = searchCards(IDX, q, 1)[0]; return h && norm(h.name) === norm(q) ? h.i : null; };
  let j = exact();
  if (j == null) { for (const l of Object.keys(LANGS)) await loadLang(l); j = exact(); }
  if (j == null) { const h = searchCards(IDX, q, 1)[0]; if (h) j = h.i; }         // best partial match ("Questentier" -> "Das Questentier")
  return j;
}
function keywordInfo(k) {
  const kw = R.keywords[k], rem = REM[k] || {};
  return {
    name: k, kind: kw ? kw.kind || 'ability' : 'ability word', section: kw ? kw.sec : null,
    reminder_text: rem.en ? rem.en.text : null,
    names: Object.fromEntries(Object.keys(rem).filter(l => rem[l].name).map(l => [l, rem[l].name])),
    rules: kw ? section(kw.sec).map(rule) : [], url: url(kwHref(k)),
  };
}

export const TOOLS = [
  {
    name: 'search_rulebook',
    description: 'Search Magic: The Gathering cards (names in 10 languages), keywords, rules topics and the Comprehensive Rules text. Returns matches with their pages on Rulebook.',
    inputSchema: { type: 'object', properties: { query: str('Card name, keyword, rule number or words from the rules, e.g. "ward", "Questing Beast", "702.19b", "damage prevention"') }, required: ['query'] },
    async execute({ query }) {
      await whenRules(); await ensureCards();
      const q = String(query || '').trim(); if (!q) return fail('query is empty');
      const rules = (/^\d{3}(\.\d+[a-z]?)?$/.test(q) && R.rules[q] ? [q] : []).concat(q.length >= 3 ? ruleSearch(q.toLowerCase()).slice(0, 8) : []);
      return {
        keywords: kwSearch(q, 5).map(x => ({ name: x.k, section: R.keywords[x.k] ? R.keywords[x.k].sec : null, url: url(kwHref(x.k)) })),
        cards: searchCards(IDX, q, 8).map(x => ({ name: IDX.cards[x.i][0], ...(x.lang !== 'en' ? { matched_name: x.name, language: x.lang } : {}), type: IDX.cards[x.i][1], url: url(cardHref(x.i)) })),
        topics: topicSearch(q, 3).map(c => ({ id: c.id, name: cName(c.id), rules: c.rules, url: url('/topic/' + c.id) })),
        rules: [...new Set(rules)].slice(0, 8).map(rule),
      };
    },
  },
  {
    name: 'get_card',
    description: 'Oracle text, keywords (with reminder text and rule sections), the rules topics it touches and the official rulings of one Magic card. Accepts the card name in any supported language.',
    inputSchema: { type: 'object', properties: { name: str('Card name, e.g. "Atraxa, Praetors\' Voice" or "Questentier"') }, required: ['name'] },
    async execute({ name }) {
      await whenRules();
      const i = await findCard(name);
      if (i == null) return fail(`No card named "${name}". Try search_rulebook.`);
      const [en, type, mana] = IDX.cards[i], kws = rowKws(i);
      let c = null; try { c = await getCard(en, IDX.slugs[i] ? cardKey(i) : null, cardPath(i)); if (c) await getRulings(c); } catch (e) { /* offline: index data only */ }
      return {
        name: en, ...(norm(en) !== norm(name) ? { matched: `"${name}" matched ${en}` } : {}), type, mana_cost: mana,
        faces: c ? c.faces.map(f => ({ name: f.name, mana_cost: f.mana, type: f.type, oracle_text: f.oracle, ...(f.pt ? { stats: f.pt } : {}) })) : null,
        keywords: kws.own.map(k => (R.keywords[k] ? keywordInfo(k) : { name: k, kind: 'ability word' })).map(({ rules, ...k }) => k),
        mentioned_keywords: kws.ment,
        topics: cardConcepts(i, c).map(id => ({ id, name: cName(id), rules: C.get(id).rules })),
        rulings: c && c.rulings ? c.rulings.map(r => ({ date: r.d, text: r.t, source: r.s })) : null,
        url: url(cardHref(i)), scryfall: c ? c.uri : null,
        ...(c ? {} : { note: 'Card text and rulings come from Scryfall and could not be loaded (offline?).' }),
      };
    },
  },
  {
    name: 'get_rule',
    description: 'A rule of the Magic: The Gathering Comprehensive Rules by number (e.g. 702.19b, 704.5, 509) with its sub-rules.',
    inputSchema: { type: 'object', properties: { number: str('Rule number: "509", "704.5" or "702.19b"', { pattern: '^\\d{3}(\\.\\d+[a-z]?)?$' }) }, required: ['number'] },
    async execute({ number }) {
      await whenRules();
      const n = String(number || '').trim(); if (!R.rules[n]) return fail(`There is no rule ${n}.`);
      const parent = parentOf(n);
      return { ...rule(n), rules_effective: R.effective || null, chapter: R.titles[n.slice(0, 3)] || null, parent: parent ? rule(parent) : null, subrules: subtree(n).filter(x => x !== n).slice(0, 80).map(rule) };
    },
  },
  {
    name: 'get_keyword',
    description: 'A Magic keyword ability, keyword action or ability word (name in any supported language): its rules section, all its rules and the official reminder text.',
    inputSchema: { type: 'object', properties: { name: str('Keyword, e.g. "Ward", "Flying", "Fliegend", "Landfall"') }, required: ['name'] },
    async execute({ name }) {
      await whenRules();
      const k = findKeyword(String(name || ''));
      if (!k) return fail(`No keyword "${name}". Try search_rulebook.`);
      return R.keywords[k] ? keywordInfo(k) : { name: k, kind: 'ability word', rules: [rule('207.2c')], note: 'Ability words have no rules meaning of their own (rule 207.2c).', url: url(kwHref(k)) };
    },
  },
  {
    name: 'find_interaction',
    description: 'Comprehensive Rules that possibly matter when two things meet: cards, keywords, rule numbers or rules topics. Ranked by how directly each rule connects them. This is a lookup, not a ruling: read the rules returned.',
    inputSchema: { type: 'object', properties: { a: str('First card, keyword or rule number, e.g. "Deathtouch"'), b: str('Second card, keyword or rule number, e.g. "Trample"') }, required: ['a', 'b'] },
    async execute({ a, b }) {
      await whenRules(); await ensureCards();
      const ia = resolveThing(String(a || '')), ib = resolveThing(String(b || ''));
      if (!ia || !ib) return fail(`Could not find ${!ia ? `"${a}"` : `"${b}"`}. Try search_rulebook.`);
      const A = thing(ia), B = thing(ib);
      const ranked = C.merge(interact(A, B), C.rank(A, B, R.rules)).slice(0, 15);
      return {
        a: ia, b: ib,
        rules: ranked.map(r => ({ ...rule(r.n), score: r.s, why: r.why.slice(0, 3).map(w => whyText(w, true)) })),
        url: url(xHref(ia, ib)),
      };
    },
    outputSchema: { type: 'object', properties: { a: { type: 'string' }, b: { type: 'string' }, rules: { type: 'array', items: { type: 'object', properties: { number: { type: 'string' }, text: { type: 'string' }, url: { type: 'string' }, score: { type: 'number' }, why: { type: 'array', items: { type: 'string' } } } } }, url: { type: 'string' } } },
  },
  {
    name: 'open_page',
    description: 'Show a page of Rulebook to the user: a card, keyword, rule, or the interaction of two things.',
    inputSchema: { type: 'object', properties: { card: str('Card name'), keyword: str('Keyword name'), rule: str('Rule number'), with: str('With card or keyword: open the interaction page of the two instead') } },
    annotations: { readOnlyHint: false, untrustedContentHint: false, consequentialHint: false },
    async execute(p) {
      await whenRules();
      const target = p.rule ? 'rule:' + p.rule : p.keyword ? 'kw:' + (findKeyword(p.keyword) || p.keyword) : p.card ? await findCard(p.card).then(i => 'card:' + (i != null ? IDX.cards[i][0] : p.card)) : null;
      if (!target) return fail('Give a card, keyword or rule.');
      let path;
      if (p.with) { await ensureCards(); const other = resolveThing(p.with); if (!other) return fail(`Could not find "${p.with}".`); path = xHref(target, other); }
      else path = target.startsWith('rule:') ? '/rule/' + p.rule : target.startsWith('kw:') ? kwHref(target.slice(3)) : cardHref(target.slice(5));
      go(path);
      return `Opened ${url(path)}`;
    },
  },
];

/** register the tools with the browser, if it supports WebMCP */
export function registerAgentTools() {
  const mc = document.modelContext;
  if (!mc || typeof mc.registerTool !== 'function') return;
  for (const { annotations, ...tool } of TOOLS) {
    try {
      const r = mc.registerTool({ ...tool, annotations: annotations || READ });
      if (r && r.catch) r.catch(e => console.warn('Rulebook: WebMCP tool', tool.name, e));
    } catch (e) { console.warn('Rulebook: WebMCP tool', tool.name, e); }
  }
}
