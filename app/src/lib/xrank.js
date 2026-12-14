/* Ranked Comprehensive Rules for card × card, from the card texts themselves – no list of interactions:
   1. glossary terms in each card's text ("prevent", "sacrifice", "copy" …) point to rule sections (the glossary's
      "See rule …"); together with the cards' keyword sections these are the candidate rules
   2. a candidate scores by how much of BOTH cards' distinctive wording it uses (rulematch weights)
   Merged with the keyword/concept ranking (rules.js interact, concepts.js rank). Evaluated in tests/eval/compare.mjs. */
import { rules as getRules, interact, subtree, section } from './rules.js';
import * as C from './concepts.js';
import { words, grams } from './rulematch.js';

let TERMS = null, RG = null, RULES = null;
function prep() {
  const R = getRules();
  if (RULES === R) return R;
  RULES = R; RG = {};
  TERMS = Object.keys(R.glossary).map(t => {
    const ptr = [...R.glossary[t].matchAll(/rules? (\d{3}(?:\.\d+[a-z]?)?)/g)].map(m => m[1]).filter(n => R.rules[n]);
    return { t, w: words(t.replace(/\s*\(.*\)$/, '')), ptr };
  }).filter(x => x.ptr.length && x.w.length);
  return R;
}
const rg = n => RG[n] || (RG[n] = grams(words(RULES.rules[n])));
/** glossary terms used in a text -> [{t, ptr}] */
export function termsIn(text) {
  prep();
  const ws = words(text), out = [];
  TERMS.forEach(x => { for (let i = 0; i + x.w.length <= ws.length; i++) if (x.w.every((w, j) => ws[i + j] === w)) { out.push(x); break; } });
  return out;
}
function why() { return Array.prototype.slice.call(arguments).join('\u0001'); }

/** rules that use the wording of both cards. A, B: {oracle, name, kws}; W: weight(phrase) */
export function textRank(A, B, W, P = {}) {
  const R = prep(), mw = P.mw || 2.5, bonus = P.secBonus || 3, cap = P.cap || 80;
  const ga = grams(words(A.oracle, [A.name])), gb = grams(words(B.oracle, [B.name])), cand = new Map();
  const add = (top, side, label) => subtree(top).slice(0, cap).forEach(n => { const e = cand.get(n) || { a: null, b: null }; if (!e[side]) e[side] = label; cand.set(n, e); });
  termsIn(A.oracle).forEach(x => x.ptr.forEach(p => add(p, 'a', x.t))); termsIn(B.oracle).forEach(x => x.ptr.forEach(p => add(p, 'b', x.t)));
  (A.kws || []).forEach(k => R.keywords[k] && add(R.keywords[k].sec, 'a', k)); (B.kws || []).forEach(k => R.keywords[k] && add(R.keywords[k].sec, 'b', k));
  const out = [];
  cand.forEach((e, n) => {
    const g = rg(n); let sa = 0, sb = 0;
    g.forEach(x => { const wt = W(x); if (wt < mw) return; const l = 1 + 0.5 * (x.split(' ').length - 1); if (ga.has(x)) sa += wt * l; if (gb.has(x)) sb += wt * l; });
    if (!sa && !sb) return;
    const s = (sa + (e.a ? bonus : 0)) * (sb + (e.b ? bonus : 0)) / Math.log(3 + g.size);
    if (s > 0) out.push({ n, s, why: [why('text', e.a || A.label, e.b || B.label)] });
  });
  return out.sort((x, y) => y.s - x.s);
}
/** everything together, best first */
export function rankCards(A, B, W, P) {
  const t = A.oracle != null && B.oracle != null ? textRank(A, B, W, P) : [], m = Math.max(1, ...t.map(x => x.s));
  return C.merge(interact(A, B), C.merge(C.rank(A, B, getRules().rules), t.map(x => ({ n: x.n, s: 12 * x.s / m, why: x.why }))));
}

/* ---------- two keywords: "bridges" ----------
   A rule of A's section and a rule of B's section that use the same distinctive phrase (deathtouch 702.2c and
   trample 702.19b: "lethal damage", "excess damage"). Phrases of two or more words only; phrases that most keyword
   sections share ("multiple instances … are redundant", "functions no matter what zone") are boilerplate – measured
   on the rulebook itself: a phrase in more than `maxShare` of all keyword sections doesn't count. Evaluated in
   tests/eval/compare.mjs (keyword pairs). */
export const BRIDGE = { maxShare: 0.012, minWeight: 3.5 };
let SDF = null, SDFR = null, NSEC = 0;
function sectionDF() {
  const R = prep();
  if (SDFR === R) return SDF;
  SDFR = R; SDF = new Map();
  const secs = [...new Set(Object.values(R.keywords).map(k => k.sec))]; NSEC = secs.length;
  secs.forEach(sec => { const all = new Set(); section(sec).forEach(n => R.rules[n] && rg(n).forEach(g => all.add(g))); all.forEach(g => SDF.set(g, (SDF.get(g) || 0) + 1)); });
  return SDF;
}
/** [{a, b, s, hits}] best first; a, b = rule numbers in A's / B's section; empty = no rule connects them */
export function bridges(kA, kB, W, P = {}) {
  const R = prep(), df = sectionDF(), maxShare = P.maxShare != null ? P.maxShare : BRIDGE.maxShare, mw = P.minWeight || BRIDGE.minWeight;
  if (!R.keywords[kA] || !R.keywords[kB]) return [];
  const own = new Set([...grams(words(kA)), ...grams(words(kB))]);
  const ok = g => g.includes(' ') && !own.has(g) && ![...own].some(o => g.includes(o)) && (df.get(g) || 0) <= maxShare * NSEC && W(g) >= mw;
  const sa = section(R.keywords[kA].sec).slice(1).filter(n => R.rules[n]), sb = section(R.keywords[kB].sec).slice(1).filter(n => R.rules[n]), out = [];
  // a rule that names the other keyword ("…first strike or double strike (see rule 702.4)") is a bridge by itself
  const wa = words(kA), wb = words(kB), names = (n, w) => { const t = words(R.rules[n]); return t.some((x, i) => w.every((y, j) => t[i + j] === y)); };
  const best = (n, others) => others.map(o => ({ o, k: [...rg(o)].filter(g => rg(n).has(g) && W(g) >= mw).length })).sort((x, y) => y.k - x.k)[0];
  sa.filter(n => names(n, wb)).forEach(a => { const b = best(a, sb); if (b) out.push({ a, b: b.o, s: 100 + b.k, hits: [wb.join(' ')] }); });
  sb.filter(n => names(n, wa)).forEach(b => { const a = best(b, sa); if (a) out.push({ a: a.o, b, s: 100 + a.k, hits: [wa.join(' ')] }); });
  sa.forEach(a => {
    const ga = rg(a);
    sb.forEach(b => {
      const hits = [...rg(b)].filter(g => ga.has(g) && ok(g));
      if (!hits.length) return;
      const s = hits.reduce((t, g) => t + W(g) * (1 + 0.5 * (g.split(' ').length - 1)), 0);
      out.push({ a, b, s, hits: hits.filter(h => !hits.some(o => o !== h && o.includes(h))) });
    });
  });
  return out.sort((x, y) => y.s - x.s);
}
