/* Interaction: two things (keywords, cards, rules, topics) and the rules that possibly connect them, ranked and
   grouped by section; filters by side and source. Two cards also get: both texts, the official rulings that speak to
   both (matched by wording, lib/rulematch.js) and what only one of them has. Quality is measured in tests/eval/compare.mjs. */
import { $, $$, esc } from '../util.js';
import { t } from '../i18n.js';
import { settings, cache, recent } from '../store.js';
import { R, IDX, locName, kwName, kwLabel } from '../data.js';
import { go, parse, route as current } from '../router.js';
import { ui } from '../state.js';
import { scheduleRender, renderKeep } from '../render.js';
import { xHref, kwHref, cardHref } from '../links.js';
import { thing, cName, topicSearch, kwSearch, whyText } from '../model.js';
import { pushRecent, recentLabel } from '../recent.js';
import { loadCard, needRulings, getRulings } from '../scryfall.js';
import { sym, L, ruleHTML, rulingHTML, rulingsFoot } from '../ui/html.js';
import { matchRulings, weights, spans } from '../lib/rulematch.js';
import { rankCards, bridges } from '../lib/xrank.js';
import * as C from '../lib/concepts.js';
import { interact, section, subtree, parentOf } from '../lib/rules.js';
import { searchCards } from '../lib/search.js';
import { copyMenu } from '../ui/copymenu.js';

/* ---------- card × card: phrase weights from the Comprehensive Rules (computed once, ~0.3 s – after the first paint) ---------- */
let W = null, WR = null, wPending = false;
function weightsReady() {
  if (W && WR === R) return true;
  if (!wPending) {
    wPending = true;
    setTimeout(() => { WR = R; W = weights(Object.values(R.rules).concat(Object.values(R.glossary))); wPending = false; if (current.p === 'x') scheduleRender(); }, 30);
  }
  return false;
}
const oracleOf = c => c.faces.map(f => f.oracle).join('\n');
const shortName = n => n.split(' // ')[0].split(',')[0];
/** a ruling with the matched wording marked */
function markedRuling(r, who, hits, names) {
  const sp = spans(r.t, hits);
  names.forEach(n => { let i = r.t.indexOf(n); while (i >= 0) { sp.push([i, i + n.length]); i = r.t.indexOf(n, i + n.length); } });
  sp.sort((a, b) => a[0] - b[0]);
  let h = '', at = 0;
  sp.forEach(([a, b]) => { if (a < at) return; h += L(r.t.slice(at, a)) + `<mark>${esc(r.t.slice(a, b))}</mark>`; at = b; });
  h += L(r.t.slice(at));
  const off = r.s !== 'scryfall';
  return `<div class="ruling"><small>${esc(who)} · ${esc(r.d)} · <span class="src${off ? '' : ' sf'}">${off ? t('rul.wotc') : t('rul.scryfall')}</span></small><span lang="en">${h}</span></div>`;
}
/** both cards' rulings: the ones that use the other card's wording (or name it) first, then the rest */
function cardRulings(A, B, ca, cb) {
  if (!ca.rulings || !cb.rulings) return `<h2>${t('x.rulings')}</h2><p class="hint"><span class="spin"></span>${t('loading')}</p>`;
  const rows = [];
  [[A, ca, B, cb], [B, cb, A, ca]].forEach(([X, cx, Y, cy]) => {
    const sc = matchRulings(cx.rulings, { oracle: oracleOf(cy), name: Y.name }, { oracle: oracleOf(cx), name: X.name }, W, { all: true });
    const by = new Map(sc.map(m => [m.i, m]));
    cx.rulings.forEach((r, i) => {
      const m = by.get(i) || { s: 0, hits: [], match: false }, named = r.t.includes(shortName(Y.name));
      rows.push({ r, who: X.label, s: m.s + (named ? 100 : 0), match: m.match || named, hits: m.hits, names: named ? [shortName(Y.name)] : [] });
    });
  });
  rows.sort((x, y) => y.s - x.s);
  const seen = new Map();                 // the same ruling on both cards (Humility / Opalescence): once, with both names
  const uniq = rows.filter(x => { const o = seen.get(x.r.t); if (o) { if (!o.who.includes(x.who)) o.who += ', ' + x.who; return false; } seen.set(x.r.t, x); return true; });
  const hit = uniq.filter(x => x.match), rest = uniq.filter(x => !x.match);
  let h = `<h2>${t('x.rulings')}</h2>`;
  h += hit.length ? `<div class="list rulings">${hit.map(x => markedRuling(x.r, x.who, x.hits, x.names)).join('')}</div><p class="note">${t('x.rulingsWhy')}</p>`
    : `<p class="hint">${t('x.rulingsNone')}</p>`;
  if (rest.length) h += `<details class="box"><summary>${t('x.rulingsAll', { n: rest.length })}</summary><div class="list rulings in">${rest.map(x => rulingHTML(x.r, x.who)).join('')}</div></details>`;
  return h + rulingsFoot();
}
/** two keywords: the rules that connect them (lib/xrank.js bridges), shared wording marked – or a plain "no rule
    connects these two" with both definitions */
function kwView(A, B, br) {
  const kA = A.kws[0], kB = B.kws[0];
  const mark = (n, hits) => { let h = '', at = 0; const tx = R.rules[n]; spans(tx, hits).forEach(([a, b]) => { h += esc(tx.slice(at, a)) + `<mark>${esc(tx.slice(a, b))}</mark>`; at = b; }); return h + esc(tx.slice(at)); };
  const col = (x, k, ns, hits) => `<div class="xcard"><a class="xn" href="${kwHref(k)}">${esc(x.label)}</a><div class="ctext defs" lang="en">${ns.map(n => `<span class="tl">${n}</span>${mark(n, hits)}`).join('<br>')}</div></div>`;
  if (!br.length) {
    const def = k => section(R.keywords[k].sec).slice(1, 3).filter(n => R.rules[n]);
    return `<h2>${t('x.connect')}</h2><p class="hint">${t('x.noConnect')}</p><div class="xcards">${col(A, kA, def(kA), [])}${col(B, kB, def(kB), [])}</div>`;
  }
  const top = br.filter((x, i) => i === 0 || (x.s >= br[0].s * 0.8 && x.a !== br[0].a && x.b !== br[0].b)).slice(0, 2);
  return `<h2>${t('x.connect')}</h2>` + top.map(x => `<div class="xcards">${col(A, kA, [x.a], x.hits)}${col(B, kB, [x.b], x.hits)}</div>`).join('') +
    `<p class="note">${t('x.connectWhy')}</p>`;
}
const cardTexts = (A, B, ca, cb) => `<div class="xcards">${[[A, ca], [B, cb]].map(([X, c]) => `<div class="xcard"><a class="xn" href="${cardHref(X.name)}">${esc(X.label)}</a><div class="ctext" lang="en">${c.faces.map(f => `<span class="tl">${esc(f.type || '')}</span>${L(f.oracle, { once: false })}`).join('<hr>')}</div></div>`).join('')}</div>`;

/* ---------- the two sides ---------- */
function sideHTML(id, which) {
  const th = thing(id);
  if (!th) return `<button class="side empty" data-act="pick" data-side="${which}">${t('x.pick')}</button>`;
  const chips = th.own ? th.own.map(k => `<span class="chip sm">${esc(kwLabel(k))}</span>`).concat(th.ment.map(k => `<span class="chip sm m">${esc(kwLabel(k))}</span>`)).join('') : '';
  return `<button class="side" data-act="pick" data-side="${which}"><span class="k">${th.kind}</span><b>${esc(th.label)}</b>${th.sub ? `<span class="sub side-sub">${esc(th.sub)}</span>` : ''}${chips ? `<span class="chips">${chips}</span>` : ''}</button>`;
}

/* ---------- ranked rules (reasons: whyText in model.js) ---------- */
/** which side a reason belongs to: 'A', 'B' or 'AB' */
function reasonSide(w, A, B) {
  const [k, a] = w.split('\u0001');
  if (k === 'cpair' || k === 'bothRef' || k === 'namesBoth' || k === 'cboth' || k === 'names' || k === 'term' || k === 'bridge' || k === 'text' || a == null) return 'AB';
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
function rankedHTML(ranked, A, B, kwPair) {
  const max = Math.max(...ranked.map(r => r.s)), weak = max < 6 && !kwPair;   // keyword pairs say it above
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
  const ca = A.name && cache[A.name.toLowerCase()], cb = B.name && cache[B.name.toLowerCase()], cards = !!(ca && cb && A.name && B.name);
  const ready = cards && weightsReady();
  if (cards) h += cardTexts(A, B, ca, cb) + (ready ? cardRulings(A, B, ca, cb) : `<h2>${t('x.rulings')}</h2><p class="hint"><span class="spin"></span>${t('loading')}</p>`);
  else if (A.name && B.name) h += `<p class="hint"><span class="spin"></span>${t('loading')}</p>`;   // the cards themselves
  const kwPair = !A.name && !B.name && A.kws.length === 1 && B.kws.length === 1 && !A.rule && !B.rule && !A.topic && !B.topic;
  const br = kwPair && weightsReady() ? bridges(A.kws[0], B.kws[0], W) : null;
  if (br) h += kwView(A, B, br);
  const ranked = (ready ? rankCards(Object.assign({}, A, { oracle: oracleOf(ca) }), Object.assign({}, B, { oracle: oracleOf(cb) }), W) : C.merge(interact(A, B), C.rank(A, B, R.rules))).slice(0, 30);
  const bridged = br && br.length ? C.merge(br.slice(0, 2).flatMap(x => [{ n: x.a, s: 40, why: ['bridge\u0001' + A.label + '\u0001' + B.label] }, { n: x.b, s: 40, why: ['bridge\u0001' + A.label + '\u0001' + B.label] }]), ranked) : ranked;
  h += bridged.length ? rankedHTML(bridged.slice(0, 30), A, B, !!br) : `<p class="hint">${t('x.none')}</p>`;
  // rulings that mention the other side
  const rul = [];
  [[A, B], [B, A]].forEach(([x, y]) => {
    const c = x.name && cache[x.name.toLowerCase()]; if (!c) return;
    if (needRulings(c)) getRulings(c).then(ch => ch && current.p === 'x' && scheduleRender());
    if (!c.rulings) return;
    const terms = (y.kws || []).concat(y.aw ? [y.aw] : []).map(k => k.toLowerCase()).concat(y.name ? [y.name.toLowerCase()] : []).concat(y.rule ? [y.rule] : []);
    if (!cards) c.rulings.filter(r => terms.some(tt => r.t.toLowerCase().includes(tt))).forEach(r => rul.push([x.label, r]));
  });
  if (rul.length) h += `<h2>${t('rulings')}</h2><div class="list rulings">${rul.map(([who, r]) => rulingHTML(r, who)).join('')}</div>${rulingsFoot()}`;
  const secs = [...new Set(A.kws.concat(B.kws))];
  if (secs.length || A.rule || B.rule) h += `<h2>${t('x.sections')}</h2>` + secs.map(k => `<details class="box"><summary>${esc(kwLabel(k))} · ${R.keywords[k].sec}</summary><div class="in">${section(R.keywords[k].sec).map(n => ruleHTML(n, { self: 'kw:' + k })).join('')}</div></details>`).join('') +
    [A.rule, B.rule].filter(Boolean).map(n => `<details class="box"><summary>${t('ruleN', { n })}</summary><div class="in">${subtree(/^\d{3}\.\d+[a-z]$/.test(n) ? parentOf(n) : n).slice(0, 60).map(x => ruleHTML(x, { focus: x === n })).join('')}</div></details>`).join('');
  return h + `<div class="actions"><button class="btn" data-act="swap">${t('x.swap')}</button><button class="btn" data-act="share">${t('share')}</button>${copyMenu()}</div>`;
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
