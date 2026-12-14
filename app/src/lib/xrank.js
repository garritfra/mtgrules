/* Ranked Comprehensive Rules for card × card, from the card texts themselves – no list of interactions:
   1. glossary terms in each card's text ("prevent", "sacrifice", "copy" …) point to rule sections (the glossary's
      "See rule …"); together with the cards' keyword sections these are the candidate rules
   2. a candidate scores by how much of BOTH cards' distinctive wording it uses (rulematch weights)
   3. a keyword's own rules that mention what the other card does (ward / shroud / hexproof say "target",
      Swords to Plowshares targets) score extra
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
/** a keyword's own rules that mention what the other card does */
export function kwConcept(A, B) {
  const R = prep(), out = [];
  [[A, B], [B, A]].forEach(([X, Y]) => (X.kws || []).forEach(k => {
    const kw = R.keywords[k]; if (!kw) return;
    section(kw.sec).slice(1, 6).forEach(n => {
      const t = R.rules[n].toLowerCase();
      (Y.cx || []).forEach(c => {
        const cc = C.get(c); if (!cc || cc.g === 'type' || !cc.o) return;
        if (new RegExp(cc.o).test(t)) out.push({ n, s: 7, why: [why('ckw', k, c)] });
      });
    });
  }));
  return out;
}
/** everything together, best first */
export function rankCards(A, B, W, P) {
  const t = A.oracle != null && B.oracle != null ? textRank(A, B, W, P) : [], m = Math.max(1, ...t.map(x => x.s));
  return C.merge(C.merge(interact(A, B), kwConcept(A, B)), C.merge(C.rank(A, B, getRules().rules), t.map(x => ({ n: x.n, s: 12 * x.s / m, why: x.why }))));
}
