/* Inline links in official text (5etools style): keyword and glossary names become links.
   A fast word-index scanner, checked against the reference regex (linkifyRx) in the unit tests. */
import { rules, escRx as esc } from './rules.js';

/* ---------- inline linking (5etools style) ---------- */
let LINK = null;
const NO_INLINE = { Activate: 1, Cast: 1, Play: 1, Counter: 1, Create: 1, Reveal: 1, Attach: 1, 'Tap and Untap': 1, Double: 1, Triple: 1,
  Exchange: 1, Search: 1, Shuffle: 1, Discard: 1, Destroy: 1, Exile: 1, Sacrifice: 1, Transform: 1, Vote: 1, Heal: 1, Support: 1, Learn: 1 };
/* extra: {lowercased localized keyword name: CR keyword}; extraLangs: {same name: {de: 1, fr: 1, …}} –
   printed text in another language only links the names of that language (German "dies" is not English "die") */
const COUNTER_VERB = /^\s+(target|that|it|them|up to|all|each|the next|this|another|any|a spell|an? activated|a triggered)\b/i;
export function buildLinker(extra, extraLangs) {
  const terms = {};   // lower -> id
  Object.keys(rules().keywords).forEach(function (k) { terms[k.toLowerCase()] = { id: 'kw:' + k, common: !!NO_INLINE[k] }; });
  (rules().linkterms || []).forEach(function (g) { if (!terms[g.toLowerCase()]) terms[g.toLowerCase()] = { id: 'gl:' + g }; });
  Object.keys(extra || {}).forEach(function (n) {
    if (n.length < 3 && !/[\u3040-\u9fff\uac00-\ud7af]/.test(n)) return;   // CJK keyword names are often two characters (飛行)
    if (!terms[n]) terms[n] = { id: 'kw:' + extra[n] };
    const t = terms[n]; t.langs = t.langs || {};
    Object.keys((extraLangs || {})[n] || {}).forEach(function (l) { t.langs[l] = 1; });
  });
  const keys = Object.keys(terms).sort(function (a, b) { return b.length - a.length; });
  const latin = keys.filter(function (k) { return !/[\u3040-\u9fff\uac00-\ud7af]/.test(k); });
  const cjk = keys.filter(function (k) { return /[\u3040-\u9fff\uac00-\ud7af]/.test(k); });
  LINKMEMO = new Map();
  // index for the fast scanner: first word of each (non-CJK) term -> its terms; terms not starting with a letter get a small regex
  const first = new Map(), odd = [];
  latin.forEach(function (k) {
    const m = /^[\p{L}\p{N}]+/u.exec(k);
    if (!m) { odd.push(k); return; }
    if (!first.has(m[0])) first.set(m[0], []);
    first.get(m[0]).push(k);
  });
  LINK = {
    first: first,
    odd: odd.length ? new RegExp('(^|[^\\p{L}\\p{N}])(' + odd.map(esc).join('|') + ')(?:s|es|ed|d)?(?![\\p{L}\\p{N}])', 'giu') : null,
    terms: terms,
    rx: new RegExp('(^|[^\\p{L}\\p{N}])(' + latin.map(esc).join('|') + ')(?:s|es|ed|d)?(?![\\p{L}\\p{N}])', 'giu'),
    cjk: cjk.length ? new RegExp('(' + cjk.map(esc).join('|') + ')', 'g') : null
  };
  return LINK;
}
/* -> array of strings and {id, text}. opts: {self: id, rules: bool (skip very common actions), once: bool} */
/* the big term regex costs ~1 ms per rule on a phone; pages re-render (data arriving, language switch), so cache */
let LINKMEMO = new Map();
export function linkifyRx(text, opts) { opts = opts || {}; return !LINK || !text ? [text || ''] : linkify0(text, opts, true); }
export function linkify(text, opts) {
  opts = opts || {};
  if (!LINK || !text) return [text || ''];
  const key = (opts.self || '') + '\u0001' + (opts.rules ? 1 : 0) + (opts.once === false ? 0 : 1) + (opts.lang || '') + '\u0001' + text, hit = LINKMEMO.get(key);
  if (hit) return hit;
  if (LINKMEMO.size > 4000) LINKMEMO.clear();
  const res = linkify0(text, opts); LINKMEMO.set(key, res); return res;
}
/* Finds the same matches as LINK.rx (one alternation of ~3,000 terms – slow to run on a phone) by looking up each
   word start in LINK.first: longest term first, optional plural/past suffix, no letter or digit right after.
   linkifyRx is the reference; test.js checks that both agree on the whole rulebook and all reminder texts. */
const WORD = /[\p{L}\p{N}]+/gu, LETTER = /[\p{L}\p{N}]/u, SUFFIX = ['s', 'es', 'ed', 'd', ''];
function scanRx(rx, text, hits) {
  let m; rx.lastIndex = 0;
  while ((m = rx.exec(text))) {
    hits.push([m.index + m[1].length, m[0].slice(m[1].length), LINK.terms[m[2].toLowerCase()]]);
    if (rx.lastIndex === m.index) rx.lastIndex++;
  }
}
function scan(text, hits) {
  const lower = text.toLowerCase(); let m, end = 0;
  WORD.lastIndex = 0;
  while ((m = WORD.exec(text))) {
    const pos = m.index; if (pos < end) continue;
    const w = m[0].toLowerCase(); let cands = [];
    [w, /(s|d)$/.test(w) ? w.slice(0, -1) : null, /(es|ed)$/.test(w) ? w.slice(0, -2) : null].forEach(function (key) {
      const c = key && LINK.first.get(key); if (c) cands = cands.concat(c);
    });
    if (!cands.length) continue;
    cands.sort(function (a, b) { return b.length - a.length; });
    for (let i = 0; i < cands.length; i++) {
      const k = cands[i]; if (lower.substr(pos, k.length) !== k) continue;
      let hit = null;
      for (let j = 0; j < SUFFIX.length && !hit; j++) {
        const sfx = SUFFIX[j], e = pos + k.length + sfx.length;
        if (sfx && lower.substr(pos + k.length, sfx.length) !== sfx) continue;
        if (e < text.length && LETTER.test(text[e])) continue;
        hit = [pos, text.slice(pos, e), LINK.terms[k]];
      }
      if (hit) { hits.push(hit); end = pos + hit[1].length; break; }
    }
  }
  if (LINK.odd) scanRx(LINK.odd, text, hits);
}
function linkify0(text, opts, useRx) {
  const out = [], seen = {}, hits = []; let last = 0, m;
  if (useRx) scanRx(LINK.rx, text, hits); else scan(text, hits);
  if (LINK.cjk) { LINK.cjk.lastIndex = 0; while ((m = LINK.cjk.exec(text))) hits.push([m.index, m[0], LINK.terms[m[0].toLowerCase()]]); }
  hits.sort(function (a, b) { return a[0] - b[0]; });
  hits.forEach(function (h) {
    let t = h[2]; if (!t || h[0] < last) return;
    if (opts.lang && opts.lang !== 'en' && !(t.langs && t.langs[opts.lang])) return;   // non-English text: only that language's keyword names
    // "counter" is a verb (701.6, counter a spell) or a noun (122, +1/+1 counters): only the verb links to the keyword
    if (t.id === 'kw:Counter' && !/^counter(ed|ing)$/i.test(h[1]) && !COUNTER_VERB.test(text.slice(h[0] + h[1].length, h[0] + h[1].length + 24))) t = { id: 'rule:122.1' };
    if (t.id === opts.self || (opts.rules && t.common) || (opts.once !== false && seen[t.id])) return;
    seen[t.id] = 1;
    if (h[0] > last) out.push(text.slice(last, h[0]));
    out.push({ id: t.id, text: h[1] }); last = h[0] + h[1].length;
  });
  if (last < text.length) out.push(text.slice(last));
  return out;
}

