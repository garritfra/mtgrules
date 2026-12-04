/* Questions the pages ask about the data: searching keywords, rules, topics and cards; naming things;
   which rules concepts a card touches. No HTML here. */
import { R, REM, IDX, ABILITY_WORDS, cardIdx, locName, rowKws, kwLabel } from './data.js';
import { settings, cache } from './store.js';
import { t } from './i18n.js';
import { esc } from './util.js';
import * as C from './lib/concepts.js';
import { norm, searchCards } from './lib/search.js';

/* rules concepts ("topics"), groups in display order */
export const CG = ['type', 'mana', 'cost', 'ability', 'action', 'variant'];
export const cName = id => { const c = C.get(id); return c ? (c.name[settings.ui] || c.name.en) : id; };
export function cardConcepts(i, c) {
  if (i != null && IDX && IDX.cx && IDX.cx[i]) return IDX.cx[i].map(k => C.list()[k] && C.list()[k].id).filter(Boolean);
  if (c) return C.detect(c.faces.map(f => f.oracle).join('\n'), c.faces.map(f => f.type).join(' // '), c.faces.map(f => f.mana).join(' // '));
  return [];
}
export function topicSearch(q, limit) {
  const nq = norm(q); if (!nq || nq.length < 3) return [];
  return C.list().filter(c => Object.values(c.name).some(n => norm(n).includes(nq)) || c.id === nq).slice(0, limit);
}

/** keywords and ability words by name in any search language: [{k, s: 0 exact | 1 prefix | 2 contains, via: lang}] */
export function kwSearch(q, limit) {
  const nq = norm(q); if (!nq) return [];
  const out = [];
  Object.keys(R.keywords).concat(ABILITY_WORDS).forEach(k => {
    let best = -1, via = null;
    const s = (nm, lang) => { const x = norm(nm); const sc = x === nq ? 0 : x.startsWith(nq) ? 1 : x.includes(nq) ? 2 : -1; if (sc >= 0 && (best < 0 || sc < best)) { best = sc; via = lang; } };
    s(k, 'en');
    Object.keys(REM[k] || {}).forEach(l => { if (REM[k][l].name && (settings.search.includes(l) || l === settings.lang)) s(REM[k][l].name, l); });
    if (best >= 0) out.push({ k, s: best, via });
  });
  return out.sort((a, b) => a.s - b.s || a.k.length - b.k.length).slice(0, limit);
}

/** full-text search in the rules: rule numbers, best first */
let ruleCache = {};
export function ruleSearch(lc) {
  if (ruleCache[lc]) return ruleCache[lc];
  const words = lc.split(/\s+/).filter(w => w.length >= 3), hits = [];
  R.order.forEach((n, i) => {
    const tx = R.rules[n].toLowerCase(), phrase = tx.includes(lc), all = words.length > 1 && words.every(w => tx.includes(w));
    if (!phrase && !all) return;
    const head = (R.titles[n.slice(0, 3)] || '').toLowerCase();
    let s = (phrase ? 3 : 1) + (tx.split(lc).length - 1);
    if (words.some(w => head.startsWith(w.slice(0, 5)))) s += 3;
    if (/^\d{3}\.\d+$/.test(n)) s += 1;
    if (n[0] === '8' || n[0] === '9') s -= 1;
    hits.push([s, n, i]);
  });
  hits.sort((a, b) => b[0] - a[0] || a[2] - b[2]);
  if (Object.keys(ruleCache).length > 40) ruleCache = {};
  return (ruleCache[lc] = hits.map(h => h[1]));
}

/** "· Chapter › Section" for a rule number */
export function heading(n) {
  const top = n.slice(0, 3), mid = (n.match(/^\d{3}\.\d+/) || [])[0];
  const tt = mid && R.rules[mid] && R.rules[mid].length < 45 && !/\.$/.test(R.rules[mid]) ? R.rules[mid] : '';
  return '· ' + (R.titles[top] || '') + (tt && tt !== R.titles[top] ? ' › ' + tt : '');
}

/** edit distance, gives up above max */
export function lev(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]; let best = i;
    for (let j = 1; j <= b.length; j++) { cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); if (cur[j] < best) best = cur[j]; }
    if (best > max) return max + 1; prev = cur;
  }
  return prev[b.length];
}
/** typo tolerance for empty results: card names (EN + card language) within a few edits */
export function fuzzyCards(q, n) {
  const nq = norm(q), max = nq.length < 7 ? 1 : nq.length < 12 ? 2 : 3, hits = [];
  const ls = ['en'].concat(settings.lang !== 'en' && IDX.raw[settings.lang] ? [settings.lang] : []);
  IDX.cards.forEach((c, i) => ls.forEach(l => {
    const nm = l === 'en' ? c[0] : IDX.raw[l][i]; if (!nm) return;
    const x = norm(nm), d = lev(nq, x.length > nq.length + max ? x.slice(0, nq.length) : x, max);
    if (d <= max) hits.push({ i, d: d + (x.length > nq.length + max ? 0.5 : 0), lang: l, name: nm });
  }));
  const seen = new Set();
  return hits.sort((a, b) => a.d - b.d).filter(h => !seen.has(h.i) && seen.add(h.i)).slice(0, n);
}

/* ---------- "things": what the interaction page compares (kw:Ward, card:Sol Ring, rule:702.19b, topic:mana) ---------- */
/** free text -> thing id */
export function resolveThing(q) {
  const s = q.trim(); if (!s) return null;
  if (/^\d{3}(\.\d+[a-z]?)?$/.test(s) && R.rules[s]) return 'rule:' + s;
  const k = kwSearch(s, 1)[0]; if (k && k.s <= 1) return 'kw:' + k.k;
  const c = searchCards(IDX, s, 1)[0]; if (c) return 'card:' + IDX.cards[c.i][0];
  return k ? 'kw:' + k.k : null;
}
export function thingLabel(id) {
  if (!id) return '';
  const [ty, ...r] = id.split(':'), v = r.join(':');
  if (ty === 'card') { const i = cardIdx(v); return i != null ? locName(i, settings.lang) : v; }
  if (ty === 'rule') return t('ruleN', { n: v });
  if (ty === 'topic') return cName(v);
  return ty === 'kw' ? kwLabel(v) : v;
}
/** -> {kind, label, sub, kws, own, ment, rule, topic, aw, name, cx} */
export function thing(id) {
  if (!id) return null;
  const [ty, ...r] = id.split(':'), v = r.join(':');
  if (ty === 'kw') return { kind: t('kind.kw'), label: kwLabel(v), sub: v !== kwLabel(v) ? v : (R.keywords[v] ? R.keywords[v].sec : ''), kws: R.keywords[v] ? [v] : [], aw: !R.keywords[v] ? v : null };
  if (ty === 'rule') return { kind: t('kind.rule'), label: v, sub: (R.titles[v.slice(0, 3)] || ''), kws: [], rule: v };
  if (ty === 'topic') { const c = C.get(v); return c ? { kind: t('kind.topic'), label: cName(v), sub: c.rules.slice(0, 3).join(' · '), kws: [], rule: c.rules[0], topic: v, cx: [v] } : null; }
  if (ty === 'card') {
    const i = cardIdx(v); if (i == null) { const c = cache[v.toLowerCase()]; return { kind: t('kind.card'), label: v, kws: [], name: v, cx: cardConcepts(null, c) }; }
    const k = rowKws(i);
    return { kind: t('kind.card'), label: locName(i, settings.lang), sub: IDX.cards[i][1], name: IDX.cards[i][0], own: k.own, ment: k.ment, kws: k.own.concat(k.ment).filter(x => R.keywords[x]), cx: cardConcepts(i) };
  }
  return null;
}

/** a ranked rule's reason token from lib/rules.js / lib/concepts.js (key \u0001 arg \u0001 arg) as text; HTML-escaped unless plain */
export function whyText(w, plain) {
  const [k, a, b] = w.split('\u0001'), e = plain ? x => x : esc;
  const lab = x => x == null ? '' : e(k[0] === 'c' && C.get(x) ? cName(x) : R.keywords[x] ? kwLabel(x) : x);
  return t('why.' + k, { a: lab(a), b: lab(b) });
}
