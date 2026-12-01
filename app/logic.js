/* Rulebook – pure logic shared by the app and the node tests (ES2017, no DOM). */
(function (root) {
  'use strict';
  var R = null, KW_LC = {}, SEC_CACHE = {};

  function init(rules) {
    R = rules; KW_LC = {}; SEC_CACHE = {};
    Object.keys(R.keywords).forEach(function (k) { KW_LC[k.toLowerCase()] = k; });
  }

  function esc(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

  /* rules of a keyword section: 702.12, 702.12a, 702.12b … */
  function section(sec) {
    if (SEC_CACHE[sec]) return SEC_CACHE[sec];
    var re = new RegExp('^' + esc(sec) + '[a-z]?$');
    return (SEC_CACHE[sec] = R.order.filter(function (n) { return re.test(n); }));
  }

  /* the rule plus its sub-rules: 704 -> 704, 704.1 …; 704.5 -> 704.5, 704.5a … */
  function subtree(num) {
    if (/^\d{3}$/.test(num)) return R.order.filter(function (n) { return n === num || n.indexOf(num + '.') === 0; });
    if (/^\d{3}\.\d+$/.test(num)) return section(num);
    return [num];
  }

  function parentOf(num) {
    var m = /^(\d{3}\.\d+)[a-z]$/.exec(num); if (m) return m[1];
    m = /^(\d{3})\.\d+$/.exec(num); if (m) return m[1];
    return null;
  }

  /* Scryfall keyword -> CR keyword name (or null) */
  function crName(kw) {
    var lc = kw.toLowerCase();
    if (KW_LC[lc]) return KW_LC[lc];
    if (/walk$/.test(lc) && KW_LC['landwalk']) return 'Landwalk';
    if (/cycling$/.test(lc) && KW_LC['cycling']) return 'Cycling';
    var first = lc.split(' ')[0];
    if (KW_LC[first]) return KW_LC[first];
    var best = null;
    Object.keys(KW_LC).forEach(function (k) { if (lc.length > k.length && lc.slice(-k.length) === k && (!best || k.length > best.length)) best = k; });
    return best ? KW_LC[best] : null;
  }

  function isAbilityWord(kw) {
    var t = (R.rules['207.2c'] || '').toLowerCase();
    return new RegExp('(^|[ ,])' + esc(kw.toLowerCase()) + '(,| and|\\.|$)').test(t);
  }

  /* keywords named in oracle text but not in Scryfall's keyword list ("Creatures you control have flying") */
  var NO_MENTION = { Activate: 1, Cast: 1, Play: 1, Counter: 1, Create: 1, Reveal: 1, Attach: 1, 'Tap and Untap': 1, Double: 1, Triple: 1,
    Exchange: 1, Vote: 1, Search: 1, Shuffle: 1, Discard: 1, Transform: 1, Convert: 1, Heal: 1, Recruit: 1, Support: 1, Learn: 1,
    Abandon: 1, Clash: 1, Harness: 1, Forage: 1, Blight: 1, Endure: 1, Assemble: 1, Behold: 1 };
  var MENTION_RE = null;
  function mentions(oracle, have) {
    if (!oracle) return [];
    if (!MENTION_RE) {
      MENTION_RE = Object.keys(R.keywords).filter(function (k) { return !NO_MENTION[k]; }).map(function (k) {
        return [k, new RegExp('\\b' + esc(k.toLowerCase()) + (R.keywords[k].kind === 'action' ? '(s|d|ed|es)?' : '') + '\\b')];
      });
    }
    var lc = oracle.replace(/\([^)]*\)/g, ' ').toLowerCase(), haveLc = {}, out = [];
    (have || []).forEach(function (h) { var c = crName(h); if (c) haveLc[c] = 1; haveLc[h.toLowerCase()] = 1; });
    MENTION_RE.forEach(function (p) {
      if (!haveLc[p[0]] && !haveLc[p[0].toLowerCase()] && p[1].test(lc)) out.push(p[0]);
    });
    // drop keywords contained in a longer found one (Strike in First Strike etc.)
    return out.filter(function (k) { return !out.some(function (o) { return o !== k && o.toLowerCase().indexOf(k.toLowerCase()) >= 0; }); });
  }

  function overlap(a, b) {
    if (a === b) return true;
    function under(x, y) { return y.indexOf(x) === 0 && /[.a-z]/.test(y.charAt(x.length)); }
    return under(a, b) || under(b, a);
  }

  /* Possible connections between two CR keywords. Returns {hl:{num:1}, items:[{kind,text,rules:[…]}]} */
  function connect(A, B) {
    var res = { a: A, b: B, hl: {}, items: [] };
    var ka = R.keywords[A], kb = R.keywords[B];
    if (!ka || !kb || A === B) return res;
    var sa = section(ka.sec), sb = section(kb.sec);
    function nameRe(k) { return new RegExp('\\b' + esc(k.toLowerCase()) + '\\b'); }
    // 1) one section names the other keyword
    [[sa, B], [sb, A]].forEach(function (p) {
      var re = nameRe(p[1]), hits = p[0].filter(function (n) { return n !== p[0][0] && re.test(R.rules[n].toLowerCase()); });
      if (hits.length) { hits.forEach(function (n) { res.hl[n] = 1; }); res.items.push({ kind: 'nennt', text: p[1], rules: hits }); }
    });
    // 2) shared "see rule" targets (hierarchy-aware) + sub-rules of the shared target that name either keyword
    var ra = {}, rb = {};
    sa.forEach(function (n) { (R.refs[n] || []).forEach(function (t) { (ra[t] = ra[t] || []).push(n); }); });
    sb.forEach(function (n) { (R.refs[n] || []).forEach(function (t) { (rb[t] = rb[t] || []).push(n); }); });
    Object.keys(ra).forEach(function (ta) {
      Object.keys(rb).forEach(function (tb) {
        if (!overlap(ta, tb)) return;
        var target = ta.length <= tb.length ? ta : tb;
        var inside = subtree(target).filter(function (n) {
          var t = R.rules[n].toLowerCase(); return nameRe(A).test(t) || nameRe(B).test(t) || n === ta || n === tb;
        });
        ra[ta].concat(rb[tb]).forEach(function (n) { res.hl[n] = 1; });
        res.items.push({ kind: 'verweis', text: target, rules: inside.length ? inside : [target] });
      });
    });
    // 3) shared specific glossary terms
    var tb_ = R.terms[B] || [];
    (R.terms[A] || []).filter(function (t) { return tb_.indexOf(t) >= 0; }).forEach(function (t) {
      var re = nameRe(t), hits = sa.concat(sb).filter(function (n) { return re.test(R.rules[n].toLowerCase()); });
      hits.forEach(function (n) { res.hl[n] = 1; });
      res.items.push({ kind: 'begriff', text: t, rules: hits });
    });
    return res;
  }

  /* Decklist parser: "1 Sol Ring (C21) 263", "1x Sol Ring", "Sol Ring", section headers */
  function parseDeck(text) {
    var out = [], section = 'Deck', bad = [];
    text.split(/\r?\n/).forEach(function (raw) {
      // Archidekt: "1x Name (set) 123 *F* [Removal,Commander{top}]"; Moxfield: "*F*" foil markers
      var cat = /\s\[([^\]]*)\]\s*$/.exec(raw), cats = cat ? cat[1] : '';
      var line = raw.replace(/\s\[[^\]]*\]\s*$/, '').replace(/\s+\*[A-Z]+\*/g, '').replace(/\s+#.*$/, '').trim();
      var catSection = /(^|,)\s*commander/i.test(cats) ? 'Commander' : /maybeboard|sideboard|\{nodeck\}/i.test(cats) ? 'Sideboard' : null;
      if (!line || /^\/\//.test(line) && !/^\/\/\s*(commander|companion|sideboard)/i.test(line)) return;
      var h = /^(?:\/\/\s*)?(commander|companion|deck|main(?:board)?|sideboard|maybeboard|tokens?)\s*:?\s*(\(\d+\))?$/i.exec(line);
      if (h) { section = /commander/i.test(h[1]) ? 'Commander' : /side|maybe|token/i.test(h[1]) ? 'Sideboard' : 'Deck'; return; }
      var m = /^(\d+)\s*x?\s+(.+?)(?:\s+\(([A-Za-z0-9]{2,6})\)(?:\s+([^\s]+))?)?$/.exec(line) ||
              /^()(.+?)(?:\s+\(([A-Za-z0-9]{2,6})\)(?:\s+([^\s]+))?)?$/.exec(line);
      if (!m) { bad.push(raw); return; }
      out.push({ count: parseInt(m[1] || '1', 10), name: m[2].trim(), set: m[3] ? m[3].toLowerCase() : null, cn: m[4] || null, section: catSection || section });
    });
    return { entries: out, bad: bad };
  }

  /* ===================== v2 ===================== */

  function nameRx(k) { return new RegExp('\\b' + esc(k.toLowerCase()) + '\\b'); }
  function namesKw(n, k) { return nameRx(k).test(R.rules[n].toLowerCase()); }

  /* Ranked "how does A interact with B" for two CR keywords.
     Returns Map-like object {num: {s: score, why: [reasons]}} merged into acc. */
  function rankPair(A, B, acc) {
    var ka = R.keywords[A], kb = R.keywords[B];
    if (!ka || !kb || A === B) return acc;
    var sa = section(ka.sec), sb = section(kb.sec), inA = {}, inB = {};
    sa.forEach(function (n) { inA[n] = 1; }); sb.forEach(function (n) { inB[n] = 1; });
    function add(n, pts, why) { addScore(acc, n, pts, why); }
    // base: the defining sub-rules of each keyword
    [[sa, A], [sb, B]].forEach(function (p) { p[0].slice(1, 3).forEach(function (n) { add(n, 2, why('base', p[1])); }); });
    // 1) one section names the other keyword
    sa.forEach(function (n) { if (n !== sa[0] && namesKw(n, B)) add(n, 6, why('names', B)); });
    sb.forEach(function (n) { if (n !== sb[0] && namesKw(n, A)) add(n, 6, why('names', A)); });
    // 2) shared reference targets (hierarchy aware) + sub-rules of the target naming either keyword
    var ra = refsOf(sa), rb = refsOf(sb);
    Object.keys(ra).forEach(function (ta) {
      Object.keys(rb).forEach(function (tb) {
        if (!overlap(ta, tb)) return;
        var target = ta.length <= tb.length ? ta : tb, hit = false;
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
          var small = subtree(t).length <= 15;
          if (namesKw(n, A) && namesKw(n, B)) add(n, 6, why('namesBoth', A, B));
          else if (namesKw(n, A === p[1] ? B : A)) add(n, 4, why('xRef', p[1], t));
          else if (namesKw(n, p[1])) add(n, small ? 2 : 1, why('xRef', p[1], t));
        });
      });
    });
    // 4) shared specific glossary terms
    var tb_ = R.terms[B] || [];
    (R.terms[A] || []).filter(function (t) { return tb_.indexOf(t) >= 0; }).forEach(function (t) {
      var re = nameRx(t);
      sa.concat(sb).forEach(function (n) { if (re.test(R.rules[n].toLowerCase())) add(n, 2, why('term', t)); });
    });
    return acc;
  }
  /* reasons are language-neutral tokens: key + args joined by \u0001; the UI translates them */
  function why() { return Array.prototype.slice.call(arguments).join('\u0001'); }
  /* each (rule, reason) counts once; reasons keep their weight for display */
  function addScore(acc, n, pts, why) {
    if (!R.rules[n]) return;
    var e = acc[n] || (acc[n] = { s: 0, w: {} });
    if (e.w[why] != null) return;
    e.w[why] = pts; e.s += pts;
  }
  function refsOf(nums) {
    var out = {};
    nums.forEach(function (n) { (R.refs[n] || []).forEach(function (t) { (out[t] = out[t] || []).push(n); }); });
    return out;
  }

  /* A rule (number) against a keyword */
  function rankRuleKw(num, K, acc) {
    var kk = R.keywords[K]; if (!kk || !R.rules[num]) return acc;
    function add(n, pts, why) { addScore(acc, n, pts, why); }
    var top = /^\d{3}\.\d+[a-z]$/.test(num) ? parentOf(num) : num;
    add(num, 3, why('chosen'));
    subtree(top).forEach(function (n) { if (namesKw(n, K)) add(n, 6, why('names', K)); });
    section(kk.sec).forEach(function (n) { (R.refs[n] || []).forEach(function (t) { if (overlap(t, num) || overlap(t, top)) add(n, 6, why('xRef', K, t)); }); });
    section(kk.sec).slice(1, 3).forEach(function (n) { add(n, 1, why('base', K)); });
    return acc;
  }

  /* Interaction between two "things": {kws:[CR names], rule:num|null} */
  function interact(a, b) {
    var acc = {};
    if (a.rule && b.rule) { addScore(acc, a.rule, 5, why('chosen')); addScore(acc, b.rule, 5, why('chosen')); }
    if (a.rule) (b.kws || []).forEach(function (k) { rankRuleKw(a.rule, k, acc); });
    if (b.rule) (a.kws || []).forEach(function (k) { rankRuleKw(b.rule, k, acc); });
    (a.kws || []).forEach(function (x) { (b.kws || []).forEach(function (y) { rankPair(x, y, acc); }); });
    var idx = {}; R.order.forEach(function (n, i) { idx[n] = i; });
    return Object.keys(acc).map(function (n) {
      var w = acc[n].w; return { n: n, s: acc[n].s, why: Object.keys(w).sort(function (x, y) { return w[y] - w[x]; }) };
    })
      .sort(function (x, y) { return y.s - x.s || idx[x.n] - idx[y.n]; });
  }

  /* ---------- inline linking (5etools style) ---------- */
  var LINK = null;
  var NO_INLINE = { Activate: 1, Cast: 1, Play: 1, Counter: 1, Create: 1, Reveal: 1, Attach: 1, 'Tap and Untap': 1, Double: 1, Triple: 1,
    Exchange: 1, Search: 1, Shuffle: 1, Discard: 1, Destroy: 1, Exile: 1, Sacrifice: 1, Transform: 1, Vote: 1, Heal: 1, Support: 1, Learn: 1 };
  /* extra: {lowercased localized keyword name: CR keyword}; extraLangs: {same name: {de: 1, fr: 1, …}} –
     printed text in another language only links the names of that language (German "dies" is not English "die") */
  var COUNTER_VERB = /^\s+(target|that|it|them|up to|all|each|the next|this|another|any|a spell|an? activated|a triggered)\b/i;
  function buildLinker(extra, extraLangs) {
    var terms = {};   // lower -> id
    Object.keys(R.keywords).forEach(function (k) { terms[k.toLowerCase()] = { id: 'kw:' + k, common: !!NO_INLINE[k] }; });
    (R.linkterms || []).forEach(function (g) { if (!terms[g.toLowerCase()]) terms[g.toLowerCase()] = { id: 'gl:' + g }; });
    Object.keys(extra || {}).forEach(function (n) {
      if (n.length < 3) return;
      if (!terms[n]) terms[n] = { id: 'kw:' + extra[n] };
      var t = terms[n]; t.langs = t.langs || {};
      Object.keys((extraLangs || {})[n] || {}).forEach(function (l) { t.langs[l] = 1; });
    });
    var keys = Object.keys(terms).sort(function (a, b) { return b.length - a.length; });
    var latin = keys.filter(function (k) { return !/[\u3040-\u9fff\uac00-\ud7af]/.test(k); });
    var cjk = keys.filter(function (k) { return /[\u3040-\u9fff\uac00-\ud7af]/.test(k); });
    LINKMEMO = new Map();
    // index for the fast scanner: first word of each (non-CJK) term -> its terms; terms not starting with a letter get a small regex
    var first = new Map(), odd = [];
    latin.forEach(function (k) {
      var m = /^[\p{L}\p{N}]+/u.exec(k);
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
  var LINKMEMO = new Map();
  function linkifyRx(text, opts) { opts = opts || {}; return !LINK || !text ? [text || ''] : linkify0(text, opts, true); }
  function linkify(text, opts) {
    opts = opts || {};
    if (!LINK || !text) return [text || ''];
    var key = (opts.self || '') + '\u0001' + (opts.rules ? 1 : 0) + (opts.once === false ? 0 : 1) + (opts.lang || '') + '\u0001' + text, hit = LINKMEMO.get(key);
    if (hit) return hit;
    if (LINKMEMO.size > 4000) LINKMEMO.clear();
    var res = linkify0(text, opts); LINKMEMO.set(key, res); return res;
  }
  /* Finds the same matches as LINK.rx (one alternation of ~3,000 terms – slow to run on a phone) by looking up each
     word start in LINK.first: longest term first, optional plural/past suffix, no letter or digit right after.
     linkifyRx is the reference; test.js checks that both agree on the whole rulebook and all reminder texts. */
  var WORD = /[\p{L}\p{N}]+/gu, LETTER = /[\p{L}\p{N}]/u, SUFFIX = ['s', 'es', 'ed', 'd', ''];
  function scanRx(rx, text, hits) {
    var m; rx.lastIndex = 0;
    while ((m = rx.exec(text))) {
      hits.push([m.index + m[1].length, m[0].slice(m[1].length), LINK.terms[m[2].toLowerCase()]]);
      if (rx.lastIndex === m.index) rx.lastIndex++;
    }
  }
  function scan(text, hits) {
    var lower = text.toLowerCase(), m, end = 0;
    WORD.lastIndex = 0;
    while ((m = WORD.exec(text))) {
      var pos = m.index; if (pos < end) continue;
      var w = m[0].toLowerCase(), cands = [];
      [w, /(s|d)$/.test(w) ? w.slice(0, -1) : null, /(es|ed)$/.test(w) ? w.slice(0, -2) : null].forEach(function (key) {
        var c = key && LINK.first.get(key); if (c) cands = cands.concat(c);
      });
      if (!cands.length) continue;
      cands.sort(function (a, b) { return b.length - a.length; });
      for (var i = 0; i < cands.length; i++) {
        var k = cands[i]; if (lower.substr(pos, k.length) !== k) continue;
        var hit = null;
        for (var j = 0; j < SUFFIX.length && !hit; j++) {
          var sfx = SUFFIX[j], e = pos + k.length + sfx.length;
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
    var out = [], seen = {}, last = 0, m, hits = [];
    if (useRx) scanRx(LINK.rx, text, hits); else scan(text, hits);
    if (LINK.cjk) { LINK.cjk.lastIndex = 0; while ((m = LINK.cjk.exec(text))) hits.push([m.index, m[0], LINK.terms[m[0].toLowerCase()]]); }
    hits.sort(function (a, b) { return a[0] - b[0]; });
    hits.forEach(function (h) {
      var t = h[2]; if (!t || h[0] < last) return;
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

  /* ---------- search ---------- */
  /* link slug, must match build_data.py slug(): 'Akroma's Memorial' -> akromas-memorial */
  /* Both run over 35k names at start-up: plain-ASCII names (most English ones) skip Unicode normalisation and
     the \p{L} regex, which made start-up ~3x slower on phones. Same results – checked against all names in test.js. */
  var ASCII = /^[\x20-\x7e]*$/;
  function slug(s) {
    s = String(s || '');
    if (ASCII.test(s)) return s.toLowerCase().replace(/['`]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    return s.toLowerCase().replace(/æ/g, 'ae').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/['’`´]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  }
  function norm(s) {
    s = String(s || '');
    if (ASCII.test(s)) return s.toLowerCase().replace(/['`]/g, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/ +/g, ' ').trim();
    return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[’'`´]/g, '').replace(/[^\p{L}\p{N} ]+/gu, ' ').replace(/\s+/g, ' ').trim();
  }
  function slugSlow(s) { return String(s || '').toLowerCase().replace(/æ/g, 'ae').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/['’`´]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, ''); }
  function normSlow(s) { return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[’'`´]/g, '').replace(/[^\p{L}\p{N} ]+/gu, ' ').replace(/\s+/g, ' ').trim(); }
  function scoreName(nm, q) {   // 0 best; -1 no match
    if (!nm) return -1;
    if (nm === q) return 0;
    if (nm.indexOf(q) === 0) return 1;
    var i = nm.indexOf(' ' + q); if (i >= 0) return 2;
    if (nm.indexOf(q) > 0) return 3;
    return -1;
  }
  /* cards: [[name,type,mana,kwIdx]]; loc: {lang: [names]} -> results [{i, lang, name, s}] */
  /* Typing forward only narrows the result: every name that matches "sol ri" also matched "sol r".
     So the next keystroke scans only the previous hits instead of all 35k cards × 11 languages. */
  function searchCards(idx, q, limit) {
    var nq = norm(q); if (nq.length < 2) return [];
    var res = [], words = nq.split(' '), langs = Object.keys(idx.loc), sig = langs.join(',');
    var last = idx._last, scan = last && last.sig === sig && nq.indexOf(last.nq) === 0 ? last.hits : null;
    var hits = [], n = scan ? scan.length : idx.n.length;
    for (var k = 0; k < n; k++) {
      var i = scan ? scan[k] : k;
      var best = -1, lang = 'en', name = null;
      var s = scoreName(idx.n[i], nq); if (s >= 0) { best = s; name = idx.cards[i][0]; }
      for (var li = 0; li < langs.length; li++) { var L = langs[li];
        var ln = idx.loc[L][i]; if (!ln) continue;
        var s2 = scoreName(ln, nq);
        if (s2 >= 0 && (best < 0 || s2 < best)) { best = s2; lang = L; name = idx.raw[L][i]; }
      }
      if (best < 0 && words.length > 1) {   // all words somewhere in one name
        var all = [idx.n[i]].concat(Object.keys(idx.loc).map(function (L) { return idx.loc[L][i]; }));
        for (var j = 0; j < all.length; j++) if (all[j] && words.every(function (w) { return all[j].indexOf(w) >= 0; })) { best = 4; name = idx.cards[i][0]; break; }
      }
      if (best >= 0) { hits.push(i); res.push({ i: i, s: best + (idx.cards[i][4] ? 5 : 0), lang: lang, name: name }); }
    }
    idx._last = { nq: nq, sig: sig, hits: hits };
    res.sort(function (a, b) { return a.s - b.s || idx.n[a.i].length - idx.n[b.i].length; });
    return res.slice(0, limit || 30);
  }
  function makeCardIndex(json) {
    return { cards: json.cards, kw: json.kw, slugs: json.slugs || {}, n: json.cards.map(function (c) { return norm(c[0]); }), loc: {}, raw: {} };
  }
  function addLang(idx, lang, names) { idx.raw[lang] = names; idx.loc[lang] = names.map(function (x) { return x ? norm(x) : 0; }); }

  /* "a + b" / "a vs b" -> [a, b]; "kw:ward" -> {f:'kw', q:'ward'} */
  function parseQuery(q) {
    var m = /^(.+?)\s+(?:\+|vs\.?|gegen|×)\s+(.+)$/i.exec(q.trim());
    if (m) return { pair: [m[1].trim(), m[2].trim()] };
    m = /^(kw|k|r|t|g):\s*(.*)$/i.exec(q.trim());
    if (m) return { f: m[1].toLowerCase() === 'k' ? 'kw' : m[1].toLowerCase(), q: m[2] };
    return { q: q.trim() };
  }

  var api = { init: init, section: section, subtree: subtree, parentOf: parentOf, crName: crName, isAbilityWord: isAbilityWord,
    mentions: mentions, connect: connect, overlap: overlap, parseDeck: parseDeck,
    interact: interact, buildLinker: buildLinker, linkify: linkify, linkifyRx: linkifyRx, norm: norm, normSlow: normSlow, slugSlow: slugSlow, searchCards: searchCards,
    makeCardIndex: makeCardIndex, slug: slug, addLang: addLang, parseQuery: parseQuery };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.RB = api;
})(this);
