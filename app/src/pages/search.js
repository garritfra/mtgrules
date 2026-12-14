/* Search results: rule number, keywords, topics, cards (any language), rules text, glossary.
   Filters: kw: (keywords), t: (card type), r: (rules text), g: (glossary); "a + b" offers the interaction. */
import { $, esc } from '../util.js';
import { t } from '../i18n.js';
import { R, IDX, loadSearchLangs } from '../data.js';
import { go } from '../router.js';
import { ui } from '../state.js';
import { renderKeep } from '../render.js';
import { cardHref, kwHref, glHref, xHref } from '../links.js';
import { kwSearch, ruleSearch, topicSearch, heading, resolveThing, thingLabel } from '../model.js';
import { cardRow, kwRow, topicRow, notFoundHTML } from '../ui/html.js';
import { parseQuery, searchCards, norm } from '../lib/search.js';

const snippet = (tx, lc) => { tx = tx.split('\n')[0]; const i = Math.max(0, tx.toLowerCase().indexOf(lc)); const a = Math.max(0, i - 40); return (a ? '… ' : '') + tx.slice(a, a + 140) + (tx.length > a + 140 ? ' …' : ''); };
/** "deathtouch trample" -> ['kw:Deathtouch', 'kw:Trample']: a split of the words into two exact keyword or card names */
function twoThings(q) {
  const ws = q.trim().split(/\s+/); if (ws.length < 2 || ws.length > 8) return null;
  const exact = s => { const k = kwSearch(s, 1)[0]; if (k && k.s === 0) return 'kw:' + k.k; const c = IDX && searchCards(IDX, s, 1)[0]; return c && c.s === 0 ? 'card:' + IDX.cards[c.i][0] : null; };
  for (let i = 1; i < ws.length; i++) { const a = exact(ws.slice(0, i).join(' ')), b = a && exact(ws.slice(i).join(' ')); if (a && b && a !== b) return [a, b]; }
  return null;
}
const ruleItem = (n, sub) => `<a class="item" href="/rule/${n}"><span class="main"><span class="t">${n} ${esc(heading(n))}</span><span class="s">${esc(sub)}</span></span></a>`;

function render(route) {
  const pq = parseQuery(route.q || ''), q = pq.q || '';
  if (pq.pair) {
    const a = resolveThing(pq.pair[0]), b = resolveThing(pq.pair[1]);
    return a && b ? `<a class="btn primary block" href="${xHref(a, b)}">${t('s.pairBtn', { a: esc(thingLabel(a)), b: esc(thingLabel(b)) })} ›</a>`
      : `<p class="hint">${t('s.pairHint', { ex: '<span class="kbd">deathtouch + indestructible</span>' })}</p>`;
  }
  if (q.length < 1) return `<p class="hint">${t('s.type')}</p>`;
  loadSearchLangs();          // card names in every search language – also when the search came from a link or the home page
  const lc = q.toLowerCase(), f = pq.f;
  let h = '';
  // two things typed without "+" ("deathtouch trample", "questing beast fog"): offer the interaction first
  const two = !f && twoThings(q);
  if (two) h += `<a class="btn primary block" href="${xHref(two[0], two[1])}">${t('s.pairBtn', { a: esc(thingLabel(two[0])), b: esc(thingLabel(two[1])) })} ›</a>`;
  if (!f && /^\d{3}(\.\d+[a-z]?)?$/.test(lc) && R.rules[lc]) h += `<h2>${t('rule')}</h2><div class="list">${ruleItem(lc, R.rules[lc].slice(0, 120))}</div>`;
  if (!f || f === 'kw') {
    let ks = kwSearch(q, f ? 40 : 6);
    // a question that names a keyword ("how does phasing work"): that keyword
    if (!ks.length && !f) ks = [...new Set(q.split(/\s+/).filter(w => w.length >= 4).map(w => kwSearch(w, 1)[0]).filter(x => x && x.s === 0).map(x => x.k))].map(k => ({ k }));
    if (ks.length) h += `<h2>${t('keywords')}</h2><div class="list">${ks.map(x => kwRow(x.k, x.via)).join('')}</div>`;
  }
  if (!f) { const ts = topicSearch(q, 5); if (ts.length) h += `<h2>${t('s.topics')}</h2><div class="list">${ts.map(c => topicRow(c.id)).join('')}</div>`; }
  if (!f || f === 't') {
    let cs;
    if (f === 't') { cs = []; for (let i = 0; i < IDX.cards.length && cs.length < 60; i++) if (IDX.cards[i][1].toLowerCase().includes(lc)) cs.push({ i }); }
    else cs = searchCards(IDX, q, 40);
    const cnt = cs.length >= 40 ? '40+' : cs.length;
    if (cs.length) h += `<h2>${t('cards')} <span class="n">${cnt}</span></h2><div class="list">${cs.slice(0, route.more ? 40 : 10).map(x => cardRow(x.i, x.lang, x.name)).join('')}${cs.length > 10 && !route.more ? `<button class="more" data-act="more">${t('s.all', { n: cnt })}</button>` : ''}</div>`;
  }
  if ((!f || f === 'r') && q.length >= 3) {
    const rs = ruleSearch(lc);
    if (rs.length) h += `<h2>${t('s.inRules')} <span class="n">${rs.length}</span></h2><div class="list" lang="en">${rs.slice(0, f ? 30 : 6).map(n => ruleItem(n, snippet(R.rules[n], lc))).join('')}</div>`;
  }
  if ((!f || f === 'g') && q.length >= 3) {
    const gs = Object.keys(R.glossary).filter(g => g.toLowerCase().includes(lc) || (lc.split(' ').length <= 4 && lc.split(' ').includes(g.toLowerCase()) && g.length >= 4)).slice(0, f ? 40 : 5);
    if (gs.length) h += `<h2>${t('glossary')}</h2><div class="list" lang="en">${gs.map(g => `<a class="item" href="${glHref(g)}"><span class="main"><span class="t">${esc(g)}</span><span class="s">${esc(R.glossary[g].split('\n')[0])}</span></span></a>`).join('')}</div>`;
  }
  return h || notFoundHTML(q, 's.none');
}

/** A search opened from a link (not typed, not reached with Back) that has one clear answer opens it:
    a single result, kw:<exact keyword name>, or an exact card name in any language that isn't also a keyword. */
export function singleAnswer(route) {
  const hits = [...$('#view').querySelectorAll('a.item, a.btn.primary.block')].filter(a => !a.closest('.pagefoot') && /^\/[^/]/.test(a.getAttribute('href')));
  if (hits.length === 1 && !$('#view').querySelector('button.more, .empty')) return hits[0].getAttribute('href');
  const pq = parseQuery(route.q || '');
  if (pq.f === 'kw') { const k = kwSearch(pq.q, 1)[0]; if (k && k.s === 0) return kwHref(k.k); }
  if (!pq.f && !pq.pair && IDX) {
    const nq = norm(pq.q), c = searchCards(IDX, pq.q, 2)[0], k = kwSearch(pq.q, 1)[0];
    // the exact name as written ("_____ Goblin" normalises to "goblin" – not an answer to "goblin"), never an Un-card
    const said = pq.q.trim().toLowerCase(), named = c && [IDX.cards[c.i][0], c.name || ''].some(x => x.toLowerCase() === said);
    if (c && named && !IDX.cards[c.i][5] && !(k && k.s <= 1) && (IDX.n[c.i] === nq || norm(c.name || '') === nq)) return cardHref(c.i);
  }
  return null;
}
function after(route) {
  if (ui.typing || ui.searchTyped) return;
  const to = singleAnswer(route);
  if (to) go(to, true);
}

export default {
  render, after, needsCards: true, keep: ['more'],
  actions: { more: (el, e, route) => { route.more = 1; renderKeep(); } },
};
