/* Interaction: two things (keywords, cards, rules, topics) and the rules that possibly connect them, ranked and
   grouped by section; filters by side and source. Cards are shown side by side (image, then text with the wording both
   sides share marked); the official rulings that speak to the other side come first (matched by wording,
   lib/rulematch.js); two keywords show the rules that connect them (lib/xrank.js). Measured in tests/eval/compare.mjs. */
import { $, $$, esc } from '../util.js';
import { t } from '../i18n.js';
import { settings, cache, recent } from '../store.js';
import { R, IDX, locName, kwName, kwLabel, cardIdx } from '../data.js';
import { thumbHTML, watchThumbs } from '../thumbs.js';
import { go, parse, route as current } from '../router.js';
import { ui } from '../state.js';
import { scheduleRender, renderKeep } from '../render.js';
import { xHref, kwHref, cardHref } from '../links.js';
import { thing, cName, topicSearch, kwSearch, whyText } from '../model.js';
import { pushRecent, recentLabel } from '../recent.js';
import { loadCard, needRulings, getRulings } from '../scryfall.js';
import { sym, L, ruleHTML, rulingHTML, rulingsFoot } from '../ui/html.js';
import { matchRulings, weights, spans, sharedSpans } from '../lib/rulematch.js';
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
/** the rulings of the card side(s): the ones that use the other side's wording (or name it) first, then the rest.
    sides: [{X, c, other: {text, name}}] – c = the card (cache entry) whose rulings are listed */
function rulingsHTML(sides) {
  if (sides.some(x => !x.c.rulings)) return `<h2>${t('x.rulings')}</h2><p class="hint"><span class="spin"></span>${t('loading')}</p>`;
  const rows = [];
  sides.forEach(({ X, c, other }) => {
    const sc = matchRulings(c.rulings, { oracle: other.text, name: other.name }, { oracle: oracleOf(c), name: X.name }, W, { all: true });
    const by = new Map(sc.map(m => [m.i, m])), nm = shortName(other.name), re = new RegExp('\\b' + nm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', other.kw ? 'i' : '');
    c.rulings.forEach((r, i) => {
      const m = by.get(i) || { s: 0, hits: [], match: false }, hit = r.t.match(re);
      rows.push({ r, who: X.label, s: m.s + (hit ? 100 : 0), match: m.match || !!hit, hits: m.hits, names: hit ? [hit[0]] : [] });
    });
  });
  rows.sort((x, y) => y.s - x.s);
  const seen = new Map();                 // the same ruling on both cards (Humility / Opalescence): once, with both names
  const uniq = rows.filter(x => { const o = seen.get(x.r.t); if (o) { if (!o.who.includes(x.who)) o.who += ', ' + x.who; return false; } seen.set(x.r.t, x); return true; });
  const hit = uniq.filter(x => x.match), rest = uniq.filter(x => !x.match);
  let h = `<h2>${t('x.rulings')}</h2>`;
  h += hit.length ? `<div class="list rulings">${hit.map(x => markedRuling(x.r, x.who, x.hits, x.names)).join('')}</div><p class="note">${t('x.rulingsWhy')}</p>`
    : `<p class="hint">${t(sides.length > 1 ? 'x.rulingsNone' : 'x.rulingsNoneKw')}</p>`;
  if (rest.length) h += `<details class="box"><summary>${t('x.rulingsAll', { n: rest.length })}</summary><div class="list rulings in">${rest.map(x => rulingHTML(x.r, x.who)).join('')}</div></details>`;
  return h + rulingsFoot(uniq.map(x => x.r));
}
/** two keywords: the rules that connect them (lib/xrank.js bridges), shared wording marked – or a plain "no rule
    connects these two" with both definitions */
function kwView(A, B, br) {
  const kA = A.kws[0], kB = B.kws[0];
  const mark = (n, hits) => { let h = '', at = 0; const tx = R.rules[n]; spans(tx, hits).forEach(([a, b]) => { h += sym(esc(tx.slice(at, a))) + `<mark>${sym(esc(tx.slice(a, b)))}</mark>`; at = b; }); return h + sym(esc(tx.slice(at))); };
  const block = (X, k, ns, hits, side) => `<div class="xtext"><div class="xh">${sideBadge(side, A, B)}<a href="${kwHref(k)}">${esc(X.label)}</a><span class="sub">${R.keywords[k].sec}</span></div><div class="ctext" lang="en">${ns.map(n => `<span class="rn">${n}</span> ${mark(n, hits)}`).join('\n')}</div></div>`;
  if (!br.length) return `<h2>${t('x.connect')}</h2><p class="hint">${t('x.noConnect')}</p><div class="xtexts">${block(A, kA, kwDef(kA), [], 'A')}${block(B, kB, kwDef(kB), [], 'B')}</div>`;
  const top = br.filter((x, i) => i === 0 || (x.s >= br[0].s * 0.8 && x.a !== br[0].a && x.b !== br[0].b)).slice(0, 2);
  return `<h2>${t('x.connect')}</h2>` + top.map(x => `<div class="xtexts">${block(A, kA, [x.a], x.hits, 'A')}${block(B, kB, [x.b], x.hits, 'B')}</div>`).join('') +
    `<p class="note">${t('x.connectWhy')}</p>`;
}
/** plain text of a side for comparing: a card's Oracle text, a keyword's definition (its first rules) */
const kwDef = k => section(R.keywords[k].sec).slice(1, 3).filter(n => R.rules[n]);
const sideText = (X, c) => c ? oracleOf(c) : kwDef(X.kws[0]).map(n => R.rules[n]).join('\n');
const merge = sp => { sp.sort((a, b) => a[0] - b[0]); const out = []; sp.forEach(x => { const l = out[out.length - 1]; if (l && x[0] <= l[1]) l[1] = Math.max(l[1], x[1]); else out.push(x.slice()); }); return out; };
/** text with spans marked; mana symbols as usual, reminder text dimmed, no inline links (they'd compete with the marks) */
function markText(text, sp) {
  const plain = x => sym(esc(x)).replace(/\(([^)]*)\)/g, '<span class="xrem">($1)</span>');
  let h = '', at = 0;
  sp.forEach(([a, b]) => { h += plain(text.slice(at, a)) + `<mark>${sym(esc(text.slice(a, b)))}</mark>`; at = b; });
  return h + plain(text.slice(at));
}
/** the comparison itself: card images side by side, then both texts with the wording they share marked –
    what's left unmarked is the difference. Texts stack on phones, two columns on wide screens. */
function textsHTML(A, B, ca, cb) {
  const ta = sideText(A, ca), tb = sideText(B, cb), self = (X, c) => X.name ? [X.name, ...(c ? c.faces.map(f => f.name) : [])] : [];
  const imgs = [[A, ca], [B, cb]].filter(([, c]) => c).map(([X, c]) => `<a class="ximg" href="${cardHref(X.name)}">${c.faces.filter(f => f.img).slice(0, 1).map(f => `<img class="cardimg" src="${esc(f.img)}" alt="${esc(X.label)}">`).join('')}</a>`);
  const block = (X, c, other, otherSelf, side) => {
    const kwName = !c || (X === A ? B : A).name ? null : (X === A ? B : A).kws[0];   // card × keyword: the keyword itself, where the card says it
    const sp = text => { const x = sharedSpans(text, other, self(X, c), otherSelf)[0]; if (kwName) { const re = new RegExp('\\b' + kwName + '\\b', 'gi'); let m; while ((m = re.exec(text))) x.push([m.index, m.index + m[0].length]); } return merge(x); };
    const body = c ? c.faces.map(f => `${c.faces.length > 1 ? `<span class="fn">${esc(f.name)}</span>` : ''}${markText(f.oracle, sp(f.oracle))}`).join('<hr>')
      : kwDef(X.kws[0]).map(n => `<span class="rn">${n}</span> ${markText(R.rules[n], sp(R.rules[n]))}`).join('\n');
    const href = c ? cardHref(X.name) : kwHref(X.kws[0]), sub = c ? c.faces.map(f => f.type).filter(Boolean).join(' // ') : R.keywords[X.kws[0]].sec;
    return `<div class="xtext"><div class="xh">${sideBadge(side, A, B)}<a href="${href}">${esc(X.label)}</a><span class="sub">${esc(sub)}</span></div><div class="ctext" lang="en">${body}</div></div>`;
  };
  return (imgs.length ? `<div class="ximgs n${imgs.length}">${imgs.join('')}</div>` : '') +
    `<div class="xtexts">${block(A, ca, tb, self(B, cb), 'A')}${block(B, cb, ta, self(A, ca), 'B')}</div>` +
    `<p class="note">${t('x.textsWhy')}</p>`;
}

/* ---------- the two sides ---------- */
function sideHTML(id, which) {
  const th = thing(id);
  if (!th) return `<button class="side empty" data-act="pick" data-side="${which}">${t('x.pick')}</button>`;
  if (th.name) {                          // a card: thumbnail + name; the big images follow below
    const i = cardIdx(th.name), c = cache[th.name.toLowerCase()], sm = c && c.faces[0].sm;
    return `<button class="side cside" data-act="pick" data-side="${which}">${sm ? `<img class="thumb" src="${esc(sm)}" alt="">` : i != null ? thumbHTML(i) : '<span class="thumb" aria-hidden="true"></span>'}<span class="st"><span class="k">${th.kind}</span><b>${esc(th.label)}</b></span></button>`;
  }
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
const pickItem = (id, title, sub) => { const i = /^card:/.test(id) ? cardIdx(id.slice(5)) : null;
  return `<button class="item" data-pickid="${esc(id)}">${i != null ? thumbHTML(i) : ''}<span class="main"><span class="t">${esc(title)}</span><span class="s">${esc(sub || '')}</span></span></button>`; };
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
  list(t('cards'), searchCards(IDX, q, 10).map(x => { const ttl = x.lang !== 'en' ? x.name : locName(x.i, settings.lang); return ['card:' + IDX.cards[x.i][0], ttl, (ttl !== IDX.cards[x.i][0] ? IDX.cards[x.i][0] + ' · ' : '') + IDX.cards[x.i][1]]; }));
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
  const onlyKw = X => !X.name && X.kws.length === 1 && !X.rule && !X.topic && !X.aw;
  const cardKw = !cards && ((A.name && ca && onlyKw(B)) || (B.name && cb && onlyKw(A)));
  const waiting = `<h2>${t('x.rulings')}</h2><p class="hint"><span class="spin"></span>${t('loading')}</p>`;
  if (cards) h += textsHTML(A, B, ca, cb) + (ready ? rulingsHTML([{ X: A, c: ca, other: { text: oracleOf(cb), name: B.name } }, { X: B, c: cb, other: { text: oracleOf(ca), name: A.name } }]) : waiting);
  else if (cardKw) {
    const [Cd, cc, K] = A.name ? [A, ca, B] : [B, cb, A], secText = sideText(K, null);   // the definition: the whole section says "damage" a lot
    h += textsHTML(A, B, A.name ? ca : null, B.name ? cb : null) + (weightsReady() ? rulingsHTML([{ X: Cd, c: cc, other: { text: secText, name: K.kws[0], kw: true } }]) : waiting);
  } else if ((A.name && !ca) || (B.name && !cb)) h += `<p class="hint"><span class="spin"></span>${t('loading')}</p>`;   // the cards themselves
  const kwPair = !A.name && !B.name && A.kws.length === 1 && B.kws.length === 1 && !A.rule && !B.rule && !A.topic && !B.topic;
  const br = kwPair && weightsReady() ? bridges(A.kws[0], B.kws[0], W) : null;
  if (br) h += kwView(A, B, br);
  const ranked = (ready ? rankCards(Object.assign({}, A, { oracle: oracleOf(ca) }), Object.assign({}, B, { oracle: oracleOf(cb) }), W) : C.merge(interact(A, B), C.rank(A, B, R.rules))).slice(0, 30);
  const bridged = br && br.length ? C.merge(br.slice(0, 2).flatMap(x => [{ n: x.a, s: 40, why: ['bridge\u0001' + A.label + '\u0001' + B.label] }, { n: x.b, s: 40, why: ['bridge\u0001' + A.label + '\u0001' + B.label] }]), ranked) : ranked;
  const hasKw = cardKw && (A.name ? A : B).kws.includes((A.name ? B : A).kws[0]);   // the card has the keyword: not "nothing connects them"
  h += bridged.length ? rankedHTML(bridged.slice(0, 30), A, B, !!br || hasKw) : `<p class="hint">${t('x.none')}</p>`;
  // rulings that mention the other side
  const rul = [];
  [[A, B], [B, A]].forEach(([x, y]) => {
    const c = x.name && cache[x.name.toLowerCase()]; if (!c) return;
    if (needRulings(c)) getRulings(c).then(ch => ch && current.p === 'x' && scheduleRender());
    if (!c.rulings) return;
    const terms = (y.kws || []).concat(y.aw ? [y.aw] : []).map(k => k.toLowerCase()).concat(y.name ? [y.name.toLowerCase()] : []).concat(y.rule ? [y.rule] : []);
    if (!cards && !cardKw) c.rulings.filter(r => terms.some(tt => r.t.toLowerCase().includes(tt))).forEach(r => rul.push([x.label, r]));
  });
  if (rul.length) h += `<h2>${t('rulings')}</h2><div class="list rulings">${rul.map(([who, r]) => rulingHTML(r, who)).join('')}</div>${rulingsFoot(rul.map(x => x[1]))}`;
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
    if (e.target.id === 'pickq') { ui.sel = -1; route.pq = e.target.value; $('#pickres').innerHTML = pickResults(route, e.target.value); watchThumbs(); }
  },
};
