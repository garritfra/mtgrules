/* Rules concepts – which Comprehensive Rules a card touches beyond its keywords (mana, costs, ability types, card types …).
   Definitions live in data/concepts.json (regexes shared with build/build_data.py). No rule text is written here:
   a concept only points to rule numbers. Works in the browser (window.RBC) and in Node (require). */
(function (root) {
  'use strict';
  var C = [], BY = {}, RX = [], PAIRS = [];
  function init(json) {
    C = json.concepts; PAIRS = json.pairs || []; BY = {};
    C.forEach(function (c, i) { BY[c.id] = i; });
    RX = C.map(function (c) { var o = {}; ['o', 't', 'c'].forEach(function (k) { if (c[k]) o[k] = new RegExp(c[k]); }); return o; });
  }
  /* -> [concept ids] for cards that aren't in the offline index (fetched from Scryfall) */
  function detect(oracle, typeLine, mana) {
    var f = { o: String(oracle || '').replace(/\([^)]*\)/g, ' ').toLowerCase(), t: String(typeLine || '').toLowerCase(), c: String(mana || '').toLowerCase() };
    return C.filter(function (c, i) { return Object.keys(RX[i]).some(function (k) { return RX[i][k].test(f[k]); }); }).map(function (c) { return c.id; });
  }
  function why() { return Array.prototype.slice.call(arguments).join('\u0001'); }
  /* A, B: {cx: [concept ids], topic: id?} -> [{n, s, why: [token]}] (same shape as RB.interact)
     scores: concept pair across the two sides > concept both share > a chosen topic's own rules */
  function rank(A, B, rules) {
    var acc = {};
    function add(n, pts, w) {
      if (rules && !rules[n]) return;
      var e = acc[n] || (acc[n] = { s: 0, w: {} });
      if (e.w[w] != null) return; e.w[w] = pts; e.s += pts;
    }
    var a = A.cx || [], b = B.cx || [];
    PAIRS.forEach(function (p) {
      [[a, b], [b, a]].forEach(function (x) {
        if (x[0].indexOf(p.a) >= 0 && x[1].indexOf(p.b) >= 0) p.rules.forEach(function (n, j) { add(n, j === 0 ? 8 : 6, why('cpair', p.a, p.b)); });
      });
    });
    a.forEach(function (id) {
      if (b.indexOf(id) < 0) return;
      var c = C[BY[id]]; if (!c || c.g === 'type') return;     // two creatures sharing "creature" says nothing
      if (c.common) return;                                       // 86% of cards have generic costs – says nothing
      c.rules.slice(0, 2).forEach(function (n) { add(n, 2, why('cboth', id)); });
    });
    [A, B].forEach(function (t) {
      if (!t.topic) return; var c = C[BY[t.topic]]; if (!c) return;
      c.rules.forEach(function (n, j) { add(n, j < 2 ? 3 : 1, why('ctopic', t.topic)); });
    });
    return Object.keys(acc).map(function (n) {
      var w = acc[n].w; return { n: n, s: acc[n].s, why: Object.keys(w).sort(function (x, y) { return w[y] - w[x]; }) };
    });
  }
  /* merge two ranked lists (sum scores, keep strongest reasons first) */
  function merge(x, y) {
    var m = {};
    x.concat(y).forEach(function (r) {
      var e = m[r.n] || (m[r.n] = { n: r.n, s: 0, why: [] });
      e.s += r.s; r.why.forEach(function (w) { if (e.why.indexOf(w) < 0) e.why.push(w); });
    });
    return Object.keys(m).map(function (k) { return m[k]; }).sort(function (p, q) { return q.s - p.s || cmpRule(p.n, q.n); });
  }
  function cmpRule(a, b) { return a.localeCompare(b, 'en', { numeric: true }); }
  var api = {
    init: init, detect: detect, rank: rank, merge: merge,
    get list() { return C; }, get: function (id) { return C[BY[id]]; }, index: function (id) { return BY[id]; }
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.RBC = api;
})(this);
