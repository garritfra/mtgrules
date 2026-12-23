/* HTML building blocks shared by the pages. Everything returns strings; all text goes through esc(). */
import { esc, online } from '../util.js';
import { t } from '../i18n.js';
import { settings, decks } from '../store.js';
import { SHORT, REPO, COFFEE, AUTHOR, VERSION } from '../config.js';
import { R, REM, IDX, SYM, locName, kwName, kwLabel } from '../data.js';
import { route } from '../router.js';
import { cardHref, kwHref, topicHref, xHref, scryfallSearch } from '../links.js';
import { thumbHTML } from '../thumbs.js';
import { cName, CG, kwSearch, fuzzyCards } from '../model.js';
import * as C from '../lib/concepts.js';
import { linkify } from '../lib/linker.js';
import { ruleGist } from '../lib/rules.js';
import { searchCards } from '../lib/search.js';
import { CRUMB } from '../pages/index.js';

/* ---------- official text ---------- */
/** mana symbols: the official Scryfall symbols (data/symbols.css), else a letter in a circle */
export const sym = h => h.replace(/\{([^}]+)\}/g, (m, s) => SYM[m] != null ? `<span class="ms ms${SYM[m]}" role="img" aria-label="${m}" title="${m}"></span>` : `<span class="sym">${s.replace('/', '')}</span>`);
export const mana = m => m ? `<span class="mana">${sym(esc(m))}</span>` : '';
/** "see rule 704.5g" -> link (input is escaped html) */
function refs(h) {
  return h.replace(/\b(rules?) ((?:\d{3}(?:\.\d+[a-z]?)?)(?:(?:,|–|-| and| or|, and) ?\d{3}(?:\.\d+[a-z]?)?)*)/g, (m, w, grp) =>
    w + ' ' + grp.replace(/\d{3}(?:\.\d+[a-z]?)?/g, n => R.rules[n] ? `<a class="ref" data-t="rule:${n}">${n}</a>` : n));
}
/** official text -> html with inline links (keywords, glossary terms, rule refs, mana symbols). opts: linkify options */
export function L(text, opts) {
  return linkify(text || '', opts).map(x => typeof x === 'string' ? sym(refs(esc(x)))
    : `<a class="lk" data-t="${esc(x.id)}">${esc(x.text)}</a>`).join('');
}
export function ruleHTML(n, o = {}) {
  const parts = R.rules[n].split('\n');
  const head = (/^\d{3}(\.\d+)?$/.test(n)) && parts[0].length < 60 && !/\.$/.test(parts[0]);
  return `<div class="rule${head ? ' h' : ''}${o.focus ? ' focus' : ''}" id="r-${n}" lang="en"><a class="num" href="/rule/${n}">${n}</a>${L(parts[0], { self: o.self, rules: true })}${parts.slice(1).map(p => `<span class="ex">${L(p, { self: o.self, rules: true })}</span>`).join('')}</div>`;
}
export const kindLabel = kw => kw ? t(kw.kind === 'action' ? 'kind.action' : 'kind.ability') : t('kind.aw');
export function rulingHTML(r, who) {
  const off = r.s !== 'scryfall';
  return `<div class="ruling"><small>${who ? esc(who) + ' · ' : ''}${esc(r.d)} · <span class="src${off ? '' : ' sf'}">${off ? t('rul.wotc') : t('rul.scryfall')}</span></small><span lang="en">${L(r.t)}</span></div>`;
}
/** source line under rulings; the "Scryfall note" explanation only when one is shown */
export const rulingsFoot = rs => `<p class="note">${t('rul.foot')}${(rs || []).some(r => r.s === 'scryfall') ? ' ' + t('rul.footSf') : ''}</p>`;
/** a keyword's reminder text in language l */
export function remHTML(x, l, self) {
  if (!x || !x.text) return '';
  return `<div class="rem" lang="${l}"><span class="lang">${SHORT[l]}</span>${L(x.text, { self, lang: l })}<small>${t('reminder')} · ${esc(x.card)} (${esc((x.set || '').toUpperCase())}, ${esc((x.date || '').slice(0, 4))})</small></div>`;
}

/* ---------- list rows ---------- */
/** THE card row, used by every card list: thumbnail (thumbs.js), name in the card language, type, mana cost.
    o.count: "2× " prefix (decks); o.compare: English name of a card to offer ⇄ compare with (similar cards) */
export function cardRow(i, viaLang, viaName, o = {}) {
  const c = IDX.cards[i], l = settings.lang, ln = locName(i, l);
  const foreign = viaLang && viaLang !== 'en' && viaLang !== l;
  const title = foreign ? viaName : ln;
  const sub = (title !== c[0] ? c[0] + ' · ' : '') + c[1];
  const row = `<a class="item" href="${cardHref(i)}">${thumbHTML(i)}<span class="main"><span class="t">${o.count > 1 ? o.count + '× ' : ''}${esc(title)}${foreign ? `<span class="badge">${SHORT[viaLang]}</span>` : ''}</span><span class="s">${esc(sub)}</span></span><span class="r">${mana(c[2])}</span></a>`;
  if (!o.compare) return row;
  const lbl = esc(t('c.compareWith', { a: o.compare, b: c[0] }));
  return `<div class="simrow">${row}<a class="simx" href="${xHref('card:' + o.compare, 'card:' + c[0])}" aria-label="${lbl}" title="${lbl}">⇄</a></div>`;
}
export function kwRow(k, via) {
  const kw = R.keywords[k], local = kwName(k, via && via !== 'en' ? via : settings.lang);
  return `<a class="item" href="${kwHref(k)}"><span class="main"><span class="t">${esc(k)}${local && local.toLowerCase() !== k.toLowerCase() ? ` <span class="alt">· ${esc(local)}</span>` : ''}</span><span class="s">${kw ? kw.sec + ' · ' + kindLabel(kw) : t('kind.aw')}</span></span><span class="r">›</span></a>`;
}
/** keyword with its reminder text, else the start of its rule (card page); m = only mentioned in the text */
export function kwLine(k, m) {
  const rem = REM[k] || {}, l = settings.lang, x = (rem[l] && rem[l].text) ? rem[l] : rem.en, kw = R.keywords[k];
  return `<a class="item" href="${kwHref(k)}"><span class="main"><span class="t">${esc(kwLabel(k))}${kwLabel(k) !== k ? ` <span class="alt">· ${esc(k)}</span>` : ''}${m ? `<span class="badge">${t('c.mentioned')}</span>` : ''}</span><span class="s full">${x && x.text ? esc(x.text.replace(/^[^(（]*[(（]/, '').replace(/[)）]\s*$/, '')) : kw ? `<span lang="en">${esc(ruleGist(k))}</span>` : t('kind.aw')}</span></span><span class="r">›</span></a>`;
}
export function topicRow(id) {
  const c = C.get(id);
  return `<a class="item" href="${topicHref(id)}"><span class="main"><span class="t">${esc(cName(id))}</span><span class="s">${c.rules.slice(0, 5).join(' · ')}</span></span><span class="r">›</span></a>`;
}
/** rules topics grouped like on /topics */
export function conceptList(ids, title, flat) {
  if (!ids.length) return '';
  const groups = CG.map(g => ids.filter(id => C.get(id).g === g)).filter(xs => xs.length);
  if (flat) return `<h2>${title}</h2><div class="list">${groups.flat().map(topicRow).join('')}</div>`;   // one list, in topic-group order
  return `<h2>${title}</h2>` + groups.map(xs => `<div class="list stack">${xs.map(topicRow).join('')}</div>`).join('');
}
/** empty / error state with a way forward: keywords and cards with a similar name, typos included */
export function notFoundHTML(q, key) {
  const qq = String(q || '').replace(/-/g, ' '), ks = qq ? kwSearch(qq, 3) : [];
  let cs = qq ? searchCards(IDX, qq, 6) : [];
  if (!cs.length && qq.length >= 4) cs = fuzzyCards(qq, 6);
  return `<p class="empty">${t(key, { q: esc(qq) })}</p>` +
    (cs.length || ks.length ? `<h2>${t('s.didYouMean')}</h2><div class="list">${ks.map(x => kwRow(x.k, x.via)).join('')}${cs.map(x => cardRow(x.i, x.lang, x.name)).join('')}</div>` : '') +
    (qq ? `<a class="item ext" href="${esc(scryfallSearch(qq))}" target="_blank" rel="noopener"><span class="main"><span class="t">${t('s.onScryfall', { q: esc(qq) })} ↗</span></span></a>` : '');
}
export const spinner = text => `<p class="hint">${online() ? `<span class="spin"></span>${text}` : t('offlineNA')}</p>`;
export const extLink = (href, title, sub) => `<a class="item ext" href="${esc(href)}" target="_blank" rel="noopener"><span class="main"><span class="t">${title} ↗</span>${sub ? `<span class="s">${sub}</span>` : ''}</span></a>`;
export function decksWith(en) {
  const ds = decks.filter(d => d.entries.some(e => e.name === en));
  return ds.length ? `<h2>${t('c.inDecks')}</h2><div class="chips">${ds.map(d => `<a class="chip" href="/deck/${d.id}">${esc(d.name)}</a>`).join('')}</div>` : '';
}

/* ---------- footer: report an issue, feedback, support ---------- */
export const authorLink = () => `<a href="${AUTHOR.url}" target="_blank" rel="noopener">${AUTHOR.name}</a>`;
export const coffeeBtn = () => `<a class="coffee" href="${COFFEE}" target="_blank" rel="noopener">${t('coffee.btn')}</a>`;
/** prefilled GitHub issue with everything needed to reproduce */
export function issueURL() {
  const r = route, what = { card: () => 'Card: ' + r.name, kw: () => 'Keyword: ' + r.k, rule: () => 'Rule ' + r.n, gl: () => 'Glossary: ' + r.g,
    x: () => 'Interaction: ' + [r.a, r.b].filter(Boolean).join(' × '), topic: () => 'Topic: ' + r.id, search: () => 'Search: ' + r.q, book: () => 'Rulebook ' + (r.ch || ''), deck: () => 'Deck' }[r.p];
  const subject = what ? what() : (CRUMB[r.p] ? t(CRUMB[r.p]) : 'Start');
  const body = [
    '**What is wrong?**', '', '<!-- What did you expect, and what does the page show instead? German or English is fine. -->', '', '',
    '**Page**', '- Link: ' + location.href, '- ' + subject,
    r.p === 'card' && r.lang ? '- Card language of the page: ' + r.lang : null,
    '', '**Environment**',
    '- App: ' + VERSION + (navigator.serviceWorker && navigator.serviceWorker.controller ? ' (offline cache active)' : ''),
    R ? '- Comprehensive Rules: ' + R.effective : null,
    IDX ? '- Card index: ' + IDX.cards.length + ' cards' : null,
    '- Interface: ' + settings.ui + ' · cards: ' + settings.lang,
    '- Online: ' + (online() ? 'yes' : 'no') + ' · Viewport: ' + innerWidth + '×' + innerHeight,
    '- Browser: ' + navigator.userAgent,
    localStorage.getItem('rb2_loop') ? '- Render loop detected: ' + localStorage.getItem('rb2_loop') : null
  ].filter(x => x != null).join('\n');
  return REPO + '/issues/new?' + new URLSearchParams({ title: '[' + subject.slice(0, 80) + '] ', body }).toString();
}
/** general feedback (ideas, wishes, praise): GitHub issue form .github/ISSUE_TEMPLATE/feedback.yml, labelled "feedback" */
export function feedbackURL() { return REPO + '/issues/new?' + new URLSearchParams({ template: 'feedback.yml', title: '[Feedback] ', page: location.href, version: VERSION }).toString(); }
export function pageFoot() {
  const out = 'target="_blank" rel="noopener"';      // one quiet line; the support box with the button lives on home and settings
  return `<div class="pagefoot"><p class="pflinks"><a href="${esc(issueURL())}" ${out} id="report">${t('report')}</a><a href="${esc(feedbackURL())}" ${out} id="feedback">${t('feedback')}</a><a href="${COFFEE}" ${out} id="support">${t('coffee.btn')}</a><a href="${REPO}" ${out}>GitHub</a></p>
    <p class="foot">${t('foot.by', { author: authorLink() })} · ${t('foot.short')}</p></div>`;
}
