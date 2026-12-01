/* Interaction: two things (keywords, cards, rules, topics) and the rules that possibly connect them, ranked and
   grouped by section; filters by side and source; rulings of the cards that mention the other side. */
import { $, $$, esc } from '../util.js';
import { t } from '../i18n.js';
import { settings, cache, recent } from '../store.js';
import { R, IDX, locName, kwName, kwLabel } from '../data.js';
import { go, parse, route as current } from '../router.js';
import { ui } from '../state.js';
import { scheduleRender, renderKeep } from '../render.js';
import { xHref } from '../links.js';
import { thing, cName, topicSearch, kwSearch } from '../model.js';
import { pushRecent, recentLabel } from '../recent.js';
import { loadCard, needRulings, getRulings } from '../scryfall.js';
import { sym, ruleHTML, rulingHTML, rulingsFoot } from '../ui/html.js';
import * as C from '../lib/concepts.js';
import { interact, section, subtree, parentOf } from '../lib/rules.js';
import { searchCards } from '../lib/search.js';

/* ---------- the two sides ---------- */
function sideHTML(id, which) {
  const th = thing(id);
  if (!th) return `<button class="side empty" data-act="pick" data-side="${which}">${t('x.pick')}</button>`;
  const chips = th.own ? th.own.map(k => `<span class="chip sm">${esc(kwLabel(k))}</span>`).concat(th.ment.map(k => `<span class="chip sm m">${esc(kwLabel(k))}</span>`)).join('') : '';
  return `<button class="side" data-act="pick" data-side="${which}"><span class="k">${th.kind}</span><b>${esc(th.label)}</b>${th.sub ? `<span class="sub side-sub">${esc(th.sub)}</span>` : ''}${chips ? `<span class="chips">${chips}</span>` : ''}</button>`;
}

/* ---------- ranked rules: reason tokens from lib/rules.js + lib/concepts.js: key \u0001 arg \u0001 arg ---------- */
function whyText(w) {
  const [k, a, b] = w.split('\u0001'), lab = x => x == null ? '' : esc(k[0] === 'c' && C.get(x) ? cName(x) : R.keywords[x] ? kwLabel(x) : x);
  return t('why.' + k, { a: lab(a), b: lab(b) });
}
/** which side a reason belongs to: 'A', 'B' or 'AB' */
function reasonSide(w, A, B) {
  const [k, a] = w.split('\u0001');
  if (k === 'cpair' || k === 'bothRef' || k === 'namesBoth' || k === 'cboth' || k === 'names' || k === 'term' || a == null) return 'AB';
  const has = (T, x) => (T.kws || []).includes(x) || (T.cx || []).includes(x) || T.rule === x || T.aw === x;
  const inA = has(A, a), inB = has(B, a);
  return inA && !inB ? 'A' : inB && !inA ? 'B' : 'AB';
}
/** keyword / concept keys a reason is about (for filtering) */
function reasonSources(w) {
  const [k, a, b] = w.split('\u0001'), out = [];
  [a, b].forEach(x => { if (x && !/^\d/.test(x)) out.push(k[0] === 'c' ? 'c:' + x : 'k:' + x); });
  return out;
}
function ruleGroup(n) {
  const sec = (n.match(/^\d{3}\.\d+/) || [])[0];
  return sec && R.rules[sec] && R.rules[sec].length < 45 && !/\.$/.test(R.rules[sec]) ? sec : n.slice(0, 3);
}
const groupTitle = g => (g.length > 3 ? R.rules[g] : R.titles[g]) || g;
const firstSentence = tx => { const s = tx.split('\n')[0]; const m = s.match(/^.{20,}?[.:](\s|$)/); return m ? m[0].trim() : s; };
const sideBadge = (side, A, B) => `<span class="who ${side}" title="${esc(side === 'A' ? A.label : side === 'B' ? B.label : A.label + ' + ' + B.label)}">${side === 'AB' ? 'A+B' : side}</span>`;
function rankedHTML(ranked, A, B) {
  const max = Math.max(...ranked.map(r => r.s)), weak = max < 6;
  const rows = ranked.map(r => {
    const sides = [...new Set(r.why.map(w => reasonSide(w, A, B)))], side = sides.length === 1 ? sides[0] : 'AB';
    return Object.assign({ side, src: [...new Set(r.why.flatMap(reasonSources))] }, r);
  });
  const groups = new Map();
  rows.forEach(r => { const g = ruleGroup(r.n); if (!groups.has(g)) groups.set(g, []); groups.get(g).push(r); });
  const gs = [...groups.entries()].map(([g, rs]) => ({ g, rs, s: Math.max(...rs.map(r => r.s)) })).sort((x, y) => y.s - x.s);
  const row = r => `<details class="crow" data-side="${r.side}" data-src="${esc(r.src.join(' '))}" data-n="${r.n}"><summary><span class="n">${r.n}</span><span class="h"><b>${sideBadge(r.side, A, B)}${esc(r.why.slice(0, 1).map(whyText).join(''))}</b><span class="fs" lang="en">${sym(esc(firstSentence(R.rules[r.n])))}</span></span><span class="bar"><i style="width:${Math.round(100 * r.s / max)}%"></i></span></summary><div class="full">${ruleHTML(r.n)}${r.why.length > 1 ? `<div class="whyl">${r.why.slice(1, 4).map(whyText).join(' · ')}</div>` : ''}</div></details>`;
  return `<h2>${t('x.ranked')}</h2>` + (weak ? `<p class="hint">${t('x.weak')}</p>` : '') +
    `<p class="legend">${t('x.legend', { a: sideBadge('A', A, B) + esc(A.label), b: sideBadge('B', A, B) + esc(B.label), ab: sideBadge('AB', A, B) })}</p>` +
    `<div class="fchips" id="xf"><button class="chip on" data-xf="">${t('x.all')} <b>${rows.length}</b></button><button class="chip" data-xf="A">${sideBadge('A', A, B)}${t('x.only', { x: esc(A.label) })}</button><button class="chip" data-xf="B">${sideBadge('B', A, B)}${t('x.only', { x: esc(B.label) })}</button></div>` +
    `<input id="xq" class="field" placeholder="${esc(t('x.searchIn'))}" autocomplete="off">` +
    `<div id="xgroups">` + gs.map((x, i) => {
      const sides = [...new Set(x.rs.map(r => r.side))], side = sides.length === 1 ? sides[0] : 'AB', open = i < 2 && !weak;
      return `<details class="box grp"${open ? ' open' : ''} data-open="${open ? 1 : 0}"><summary>${sideBadge(side, A, B)}<span class="gn" lang="en">${esc(groupTitle(x.g))} <span class="gc">${x.g}</span></span><span class="gc gcount">${x.rs.length}</span></summary><div class="list">${x.rs.map(row).join('')}</div></details>`;
    }).join('') + `</div><p class="note">${t('x.note')}</p>`;
}
/** side chips and the search field filter the ranked rules in place (no re-render) */
function applyFilter() {
  const chip = $('#xf .chip.on'), f = chip ? chip.dataset.xf : '', lq = (($('#xq') || {}).value || '').trim().toLowerCase(), active = !!(f || lq);
  $$('#xgroups .grp').forEach(g => {
    let vis = 0;
    g.querySelectorAll('.crow').forEach(r => {
      const okSide = !f || (f === 'A' || f === 'B' ? r.dataset.side.includes(f) : r.dataset.src.split(' ').includes(f));
      const okQ = !lq || R.rules[r.dataset.n].toLowerCase().includes(lq) || r.dataset.n.startsWith(lq);
      r.hidden = !(okSide && okQ); if (!r.hidden) vis++;
    });
    g.hidden = !vis; g.querySelector('.gcount').textContent = vis;
    g.open = active ? vis > 0 : g.dataset.open === '1';
  });
}

/* ---------- picking a side ---------- */
const pickingSide = route => route.pick || (!route.a ? 'a' : 'b');
const pickItem = (id, title, sub) => `<button class="item" data-pickid="${esc(id)}"><span class="main"><span class="t">${esc(title)}</span><span class="s">${esc(sub || '')}</span></span></button>`;
function pickResults(route, q) {
  const other = pickingSide(route) === 'a' ? route.b : route.a, skip = id => other && id === other;
  if (!q || !q.trim()) {
    const sug = recent.filter(r => /^\/(card|kw|rule|topic)\//.test(r)).slice(0, 8).map(r => {
      const pr = parse(r), id = pr.p === 'card' ? 'card:' + pr.name : pr.p === 'kw' ? 'kw:' + pr.k : pr.p === 'topic' ? 'topic:' + pr.id : 'rule:' + pr.n;
      return [id, recentLabel(r)];
    }).filter(([id]) => !skip(id));
    return sug.length ? `<h2>${t('home.recent')}</h2><div class="list">${sug.map(([id, lb]) => pickItem(id, lb.label, lb.sub)).join('')}</div>` : `<p class="hint">${t('x.pickHint')}</p>`;
  }
  let h = '';
  const s = q.trim(), list = (title, items) => { items = items.filter(x => !skip(x[0])); if (items.length) h += (title ? `<h2>${title}</h2>` : '') + `<div class="list">${items.map(x => pickItem(...x)).join('')}</div>`; };
  if (/^\d{3}(\.\d+[a-z]?)?$/.test(s) && R.rules[s]) list('', [['rule:' + s, t('ruleN', { n: s }), R.rules[s].slice(0, 90)]]);
  list(t('s.topics'), topicSearch(q, 4).map(c => ['topic:' + c.id, cName(c.id), c.rules.slice(0, 3).join(' · ')]));
  list(t('keywords'), kwSearch(q, 6).map(x => ['kw:' + x.k, x.k, kwName(x.k, x.via !== 'en' ? x.via : settings.lang) || '']));
  list(t('cards'), searchCards(IDX, q, 10).map(x => ['card:' + IDX.cards[x.i][0], x.lang !== 'en' ? x.name : locName(x.i, settings.lang), IDX.cards[x.i][0] + ' · ' + IDX.cards[x.i][1]]));
  return h || `<p class="hint">${t('s.noneShort')}</p>`;
}

/* ---------- page ---------- */
function render(route) {
  const a = route.a, b = route.b, picking = route.pick || (!a ? 'a' : !b ? 'b' : null);
  let h = `<div class="kicker">${t('crumb.x')}</div><div class="pair">${sideHTML(a, 'a')}<span class="times">×</span>${sideHTML(b, 'b')}</div>`;
  if (picking) {
    const pq = route.pq || '';
    return h + `<input id="pickq" class="field" placeholder="${esc(t(picking === 'a' ? 'x.phA' : 'x.phB'))}" value="${esc(pq)}" autocomplete="off"><div id="pickres">${pickResults(route, pq)}</div>`;
  }
  const A = thing(a), B = thing(b);
  pushRecent(xHref(a, b));
  [A, B].forEach(th => { if (th.name && !cache[th.name.toLowerCase()]) loadCard(th.name).then(ok => ok && current.p === 'x' && scheduleRender()); });
  const ranked = C.merge(interact(A, B), C.rank(A, B, R.rules)).slice(0, 30);
  h += ranked.length ? rankedHTML(ranked, A, B) : `<p class="hint">${t('x.none')}</p>`;
  // rulings that mention the other side
  const rul = [];
  [[A, B], [B, A]].forEach(([x, y]) => {
    const c = x.name && cache[x.name.toLowerCase()]; if (!c) return;
    if (needRulings(c)) getRulings(c).then(ch => ch && current.p === 'x' && scheduleRender());
    if (!c.rulings) return;
    const terms = (y.kws || []).concat(y.aw ? [y.aw] : []).map(k => k.toLowerCase()).concat(y.name ? [y.name.toLowerCase()] : []).concat(y.rule ? [y.rule] : []);
    c.rulings.filter(r => terms.some(tt => r.t.toLowerCase().includes(tt))).forEach(r => rul.push([x.label, r]));
  });
  if (rul.length) h += `<h2>${t('rulings')}</h2><div class="list rulings">${rul.map(([who, r]) => rulingHTML(r, who)).join('')}</div>${rulingsFoot()}`;
  const secs = [...new Set(A.kws.concat(B.kws))];
  if (secs.length || A.rule || B.rule) h += `<h2>${t('x.sections')}</h2>` + secs.map(k => `<details class="box"><summary>${esc(kwLabel(k))} · ${R.keywords[k].sec}</summary><div class="in">${section(R.keywords[k].sec).map(n => ruleHTML(n, { self: 'kw:' + k })).join('')}</div></details>`).join('') +
    [A.rule, B.rule].filter(Boolean).map(n => `<details class="box"><summary>${t('ruleN', { n })}</summary><div class="in">${subtree(/^\d{3}\.\d+[a-z]$/.test(n) ? parentOf(n) : n).slice(0, 60).map(x => ruleHTML(x, { focus: x === n })).join('')}</div></details>`).join('');
  return h + `<div class="actions"><button class="btn" data-act="swap">${t('x.swap')}</button><button class="btn" data-act="share">${t('share')}</button></div>`;
}

export default {
  render, needsCards: true, keep: ['pick', 'pq'],
  after(route) { if ((route.pick || !route.a || !route.b) && !ui.typing) { const pi = $('#pickq'); if (pi && !('ontouchstart' in window)) pi.focus(); } },
  actions: {
    pick: (el, e, route) => { route.pick = el.dataset.side; route.pq = ''; renderKeep(); },
    swap: (el, e, route) => go(xHref(route.b, route.a), true),
  },
  /* clicks on things without data-act: a picked result, a filter chip */
  onClick(el, e, route) {
    if (el.dataset.pickid != null) { const side = pickingSide(route); go(xHref(side === 'a' ? el.dataset.pickid : route.a, side === 'b' ? el.dataset.pickid : route.b), true); return true; }
    if (el.dataset.xf != null) { $$('#xf .chip').forEach(c => c.classList.toggle('on', c === el)); applyFilter(); return true; }
  },
  onInput(e, route) {
    if (e.target.id === 'xq') applyFilter();
    if (e.target.id === 'pickq') { ui.sel = -1; route.pq = e.target.value; $('#pickres').innerHTML = pickResults(route, e.target.value); }
  },
};
