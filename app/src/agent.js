/* WebMCP: the app's lookups as tools for AI agents in the browser (https://developer.chrome.com/docs/ai/webmcp).
   Read-only, official text only – the same data and ranking the pages show (pagedata.js), as JSON. Registered right
   at start-up (tools wait for the data themselves), so agents and Lighthouse see them immediately. Without WebMCP
   support in the browser this does nothing. */
import { R, IDX, whenRules, ensureCards } from './data.js';
import { go } from './router.js';
import { cardHref, kwHref, xHref } from './links.js';
import { kwSearch, ruleSearch, topicSearch, cName, resolveThing } from './model.js';
import { url, rule, findKeyword, findCard, keywordData, ruleData, cardData, interactionData } from './pagedata.js';
import { searchCards, norm } from './lib/search.js';

const READ = { readOnlyHint: true, untrustedContentHint: false, consequentialHint: false };
const str = (description, extra) => Object.assign({ type: 'string', description }, extra);
const fail = message => ({ error: message });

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
    description: 'Oracle text, keywords (with reminder text and their rules), the rules topics it touches and the official rulings of one Magic card. Accepts the card name in any supported language.',
    inputSchema: { type: 'object', properties: { name: str('Card name, e.g. "Atraxa, Praetors\' Voice" or "Questentier"') }, required: ['name'] },
    async execute({ name }) {
      await whenRules();
      const i = await findCard(name);
      if (i == null) return fail(`No card named "${name}". Try search_rulebook.`);
      const d = await cardData(i);
      return norm(d.name) !== norm(name) ? { matched: `"${name}" matched ${d.name}`, ...d } : d;
    },
  },
  {
    name: 'get_rule',
    description: 'A rule of the Magic: The Gathering Comprehensive Rules by number (e.g. 702.19b, 704.5, 509) with its sub-rules.',
    inputSchema: { type: 'object', properties: { number: str('Rule number: "509", "704.5" or "702.19b"', { pattern: '^\\d{3}(\\.\\d+[a-z]?)?$' }) }, required: ['number'] },
    async execute({ number }) {
      await whenRules();
      const n = String(number || '').trim();
      return ruleData(n) || fail(`There is no rule ${n}.`);
    },
  },
  {
    name: 'get_keyword',
    description: 'A Magic keyword ability, keyword action or ability word (name in any supported language): its rules section, all its rules and the official reminder text.',
    inputSchema: { type: 'object', properties: { name: str('Keyword, e.g. "Ward", "Flying", "Fliegend", "Landfall"') }, required: ['name'] },
    async execute({ name }) {
      await whenRules();
      const k = findKeyword(String(name || ''));
      return k ? keywordData(k) : fail(`No keyword "${name}". Try search_rulebook.`);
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
      return interactionData(ia, ib);
    },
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
