/* The Comprehensive Rules as data: sections, sub-rules, keyword names, and the ranked
   "which rules connect A and B" used by the interaction page. Pure functions, no DOM (shared with the tests). */
let R = null, KW_LC = {}, SEC_CACHE = {};

/** Load the rulebook (data/rules.json). Everything else in this module reads from it. */
export function init(rules) {
  R = rules; KW_LC = {}; SEC_CACHE = {}; MENTION_RE = null;
  Object.keys(R.keywords).forEach(k => { KW_LC[k.toLowerCase()] = k; });
}
export const rules = () => R;

export function escRx(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

/* rules of a keyword section: 702.12, 702.12a, 702.12b … */
export function section(sec) {
  if (SEC_CACHE[sec]) return SEC_CACHE[sec];
  const re = new RegExp('^' + escRx(sec) + '[a-z]?$');
  return (SEC_CACHE[sec] = R.order.filter(function (n) { return re.test(n); }));
}

/** the start of a keyword's own rule (701.38a for Vote), for keywords that never got reminder text on a card */
export function ruleGist(k, max = 300) {
  const kw = R.keywords[k]; if (!kw) return '';
  const n = section(kw.sec)[1] || kw.sec, s = R.rules[n].split('\n')[0];
  return s.length <= max ? s : s.slice(0, max).replace(/\s+\S*$/, '').replace(/[,;:]$/, '') + ' …';
}

/* the rule plus its sub-rules: 704 -> 704, 704.1 …; 704.5 -> 704.5, 704.5a … */
export function subtree(num) {
  if (/^\d{3}$/.test(num)) return R.order.filter(function (n) { return n === num || n.indexOf(num + '.') === 0; });
  if (/^\d{3}\.\d+$/.test(num)) return section(num);
  return [num];
}

export function parentOf(num) {
  let m = /^(\d{3}\.\d+)[a-z]$/.exec(num); if (m) return m[1];
  m = /^(\d{3})\.\d+$/.exec(num); if (m) return m[1];
  return null;
}

/* Scryfall keyword -> CR keyword name (or null) */
export function crName(kw) {
  const lc = kw.toLowerCase();
  if (KW_LC[lc]) return KW_LC[lc];
  if (/walk$/.test(lc) && KW_LC['landwalk']) return 'Landwalk';
  if (/cycling$/.test(lc) && KW_LC['cycling']) return 'Cycling';
  const first = lc.split(' ')[0];
  if (KW_LC[first]) return KW_LC[first];
  let best = null;
  Object.keys(KW_LC).forEach(function (k) { if (lc.length > k.length && lc.slice(-k.length) === k && (!best || k.length > best.length)) best = k; });
  return best ? KW_LC[best] : null;
}

export function isAbilityWord(kw) {
  const t = (R.rules['207.2c'] || '').toLowerCase();
  return new RegExp('(^|[ ,])' + escRx(kw.toLowerCase()) + '(,| and|\\.|$)').test(t);
}

/* keywords named in oracle text but not in Scryfall's keyword list ("Creatures you control have flying") */
const NO_MENTION = { Activate: 1, Cast: 1, Play: 1, Counter: 1, Create: 1, Reveal: 1, Attach: 1, 'Tap and Untap': 1, Double: 1, Triple: 1,
  Exchange: 1, Search: 1, Shuffle: 1, Discard: 1, Transform: 1, Convert: 1, Heal: 1, Recruit: 1, Support: 1, Learn: 1,
  Abandon: 1, Clash: 1, Harness: 1, Forage: 1, Blight: 1, Endure: 1, Assemble: 1, Behold: 1 };
let MENTION_RE = null;
export function mentions(oracle, have) {
  if (!oracle) return [];
  if (!MENTION_RE) {
    MENTION_RE = Object.keys(R.keywords).filter(function (k) { return !NO_MENTION[k]; }).map(function (k) {
      return [k, new RegExp('\\b' + escRx(k.toLowerCase()) + (R.keywords[k].kind === 'action' ? '(s|d|ed|es)?' : '') + '\\b')];
    });
  }
  const lc = oracle.replace(/\([^)]*\)/g, ' ').toLowerCase(), haveLc = {}, out = [];
  (have || []).forEach(function (h) { const c = crName(h); if (c) haveLc[c] = 1; haveLc[h.toLowerCase()] = 1; });
  MENTION_RE.forEach(function (p) {
    if (!haveLc[p[0]] && !haveLc[p[0].toLowerCase()] && p[1].test(lc)) out.push(p[0]);
  });
  // drop keywords contained in a longer found one (Strike in First Strike etc.)
  return out.filter(function (k) { return !out.some(function (o) { return o !== k && o.toLowerCase().indexOf(k.toLowerCase()) >= 0; }); });
}

export function overlap(a, b) {
  if (a === b) return true;
  function under(x, y) { return y.indexOf(x) === 0 && /[.a-z]/.test(y.charAt(x.length)); }
  return under(a, b) || under(b, a);
}

/* Possible connections between two CR keywords. Returns {hl:{num:1}, items:[{kind,text,rules:[…]}]} */
export function connect(A, B) {
  const res = { a: A, b: B, hl: {}, items: [] };
  const ka = R.keywords[A], kb = R.keywords[B];
  if (!ka || !kb || A === B) return res;
  const sa = section(ka.sec), sb = section(kb.sec);
  function nameRe(k) { return new RegExp('\\b' + escRx(k.toLowerCase()) + '\\b'); }
  // 1) one section names the other keyword
  [[sa, B], [sb, A]].forEach(function (p) {
    const re = nameRe(p[1]), hits = p[0].filter(function (n) { return n !== p[0][0] && re.test(R.rules[n].toLowerCase()); });
    if (hits.length) { hits.forEach(function (n) { res.hl[n] = 1; }); res.items.push({ kind: 'nennt', text: p[1], rules: hits }); }
  });
  // 2) shared "see rule" targets (hierarchy-aware) + sub-rules of the shared target that name either keyword
  const ra = {}, rb = {};
  sa.forEach(function (n) { (R.refs[n] || []).forEach(function (t) { (ra[t] = ra[t] || []).push(n); }); });
  sb.forEach(function (n) { (R.refs[n] || []).forEach(function (t) { (rb[t] = rb[t] || []).push(n); }); });
  Object.keys(ra).forEach(function (ta) {
    Object.keys(rb).forEach(function (tb) {
      if (!overlap(ta, tb)) return;
      const target = ta.length <= tb.length ? ta : tb;
      const inside = subtree(target).filter(function (n) {
        const t = R.rules[n].toLowerCase(); return nameRe(A).test(t) || nameRe(B).test(t) || n === ta || n === tb;
      });
      ra[ta].concat(rb[tb]).forEach(function (n) { res.hl[n] = 1; });
      res.items.push({ kind: 'verweis', text: target, rules: inside.length ? inside : [target] });
    });
  });
  // 3) shared specific glossary terms
  const tb_ = R.terms[B] || [];
  (R.terms[A] || []).filter(function (t) { return tb_.indexOf(t) >= 0; }).forEach(function (t) {
    const re = nameRe(t), hits = sa.concat(sb).filter(function (n) { return re.test(R.rules[n].toLowerCase()); });
    hits.forEach(function (n) { res.hl[n] = 1; });
    res.items.push({ kind: 'begriff', text: t, rules: hits });
  });
  return res;
}


/* ===================== v2 ===================== */

function nameRx(k) { return new RegExp('\\b' + escRx(k.toLowerCase()) + '\\b'); }
function namesKw(n, k) { return nameRx(k).test(R.rules[n].toLowerCase()); }

/* Ranked "how does A interact with B" for two CR keywords.
   Returns Map-like object {num: {s: score, why: [reasons]}} merged into acc. */
function rankPair(A, B, acc) {
  const ka = R.keywords[A], kb = R.keywords[B];
  if (!ka || !kb || A === B) return acc;
  const sa = section(ka.sec), sb = section(kb.sec), inA = {}, inB = {};
  sa.forEach(function (n) { inA[n] = 1; }); sb.forEach(function (n) { inB[n] = 1; });
  function add(n, pts, why) { addScore(acc, n, pts, why); }
  // base: the defining sub-rules of each keyword
  [[sa, A], [sb, B]].forEach(function (p) { p[0].slice(1, 3).forEach(function (n) { add(n, 2, why('base', p[1])); }); });
  // 1) one section names the other keyword
  sa.forEach(function (n) { if (n !== sa[0] && namesKw(n, B)) add(n, 6, why('names', B)); });
  sb.forEach(function (n) { if (n !== sb[0] && namesKw(n, A)) add(n, 6, why('names', A)); });
  // 2) shared reference targets (hierarchy aware) + sub-rules of the target naming either keyword
  const ra = refsOf(sa), rb = refsOf(sb);
  Object.keys(ra).forEach(function (ta) {
    Object.keys(rb).forEach(function (tb) {
      if (!overlap(ta, tb)) return;
      const target = ta.length <= tb.length ? ta : tb; let hit = false;
      subtree(target).forEach(function (n) {
        if (namesKw(n, A) || namesKw(n, B)) { add(n, 7, why('bothRef', target)); hit = true; }
      });
      if (!hit) add(target, 3, why('bothRef', target));
      ra[ta].concat(rb[tb]).forEach(function (n) { add(n, 2, why('ref', target)); });
    });
  });
  // 3) one-sided references: target sub-rules that name either keyword
  [[ra, A, inA], [rb, B, inB]].forEach(function (p) {
    Object.keys(p[0]).forEach(function (t) {
      if (inA[t] || inB[t]) return;
      subtree(t).forEach(function (n) {
        if (inA[n] || inB[n]) return;
        const small = subtree(t).length <= 15;
        if (namesKw(n, A) && namesKw(n, B)) add(n, 6, why('namesBoth', A, B));
        else if (namesKw(n, A === p[1] ? B : A)) add(n, 4, why('xRef', p[1], t));
        else if (namesKw(n, p[1])) add(n, small ? 2 : 1, why('xRef', p[1], t));
      });
    });
  });
  // 4) shared specific glossary terms
  const tb_ = R.terms[B] || [];
  (R.terms[A] || []).filter(function (t) { return tb_.indexOf(t) >= 0; }).forEach(function (t) {
    const re = nameRx(t);
    sa.concat(sb).forEach(function (n) { if (re.test(R.rules[n].toLowerCase())) add(n, 2, why('term', t)); });
  });
  return acc;
}
/* reasons are language-neutral tokens: key + args joined by \u0001; the UI translates them */
function why() { return Array.prototype.slice.call(arguments).join('\u0001'); }
/* each (rule, reason) counts once; reasons keep their weight for display */
function addScore(acc, n, pts, why) {
  if (!R.rules[n]) return;
  const e = acc[n] || (acc[n] = { s: 0, w: {} });
  if (e.w[why] != null) return;
  e.w[why] = pts; e.s += pts;
}
function refsOf(nums) {
  const out = {};
  nums.forEach(function (n) { (R.refs[n] || []).forEach(function (t) { (out[t] = out[t] || []).push(n); }); });
  return out;
}

/* A rule (number) against a keyword */
function rankRuleKw(num, K, acc) {
  const kk = R.keywords[K]; if (!kk || !R.rules[num]) return acc;
  function add(n, pts, why) { addScore(acc, n, pts, why); }
  const top = /^\d{3}\.\d+[a-z]$/.test(num) ? parentOf(num) : num;
  add(num, 3, why('chosen'));
  subtree(top).forEach(function (n) { if (namesKw(n, K)) add(n, 6, why('names', K)); });
  section(kk.sec).forEach(function (n) { (R.refs[n] || []).forEach(function (t) { if (overlap(t, num) || overlap(t, top)) add(n, 6, why('xRef', K, t)); }); });
  section(kk.sec).slice(1, 3).forEach(function (n) { add(n, 1, why('base', K)); });
  return acc;
}

/* Interaction between two "things": {kws:[CR names], rule:num|null} */
export function interact(a, b) {
  const acc = {};
  if (a.rule && b.rule) { addScore(acc, a.rule, 5, why('chosen')); addScore(acc, b.rule, 5, why('chosen')); }
  if (a.rule) (b.kws || []).forEach(function (k) { rankRuleKw(a.rule, k, acc); });
  if (b.rule) (a.kws || []).forEach(function (k) { rankRuleKw(b.rule, k, acc); });
  (a.kws || []).forEach(function (x) { (b.kws || []).forEach(function (y) { rankPair(x, y, acc); }); });
  const idx = {}; R.order.forEach(function (n, i) { idx[n] = i; });
  return Object.keys(acc).map(function (n) {
    const w = acc[n].w; return { n: n, s: acc[n].s, why: Object.keys(w).sort(function (x, y) { return w[y] - w[x]; }) };
  })
    .sort(function (x, y) { return y.s - x.s || idx[x.n] - idx[y.n]; });
}

