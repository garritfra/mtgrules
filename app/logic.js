/* Regelbuch – pure logic shared by the app and the node tests (ES2017, no DOM). */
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

  var api = { init: init, section: section, subtree: subtree, parentOf: parentOf, crName: crName, isAbilityWord: isAbilityWord,
    mentions: mentions, connect: connect, overlap: overlap, parseDeck: parseDeck };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.RB = api;
})(this);
