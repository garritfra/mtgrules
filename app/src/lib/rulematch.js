/* Which official rulings of one card speak to another card? No list of interactions: a ruling of card A counts when it
   uses distinctive wording of card B's Oracle text. "Distinctive" is measured against the Comprehensive Rules
   (words every rule uses, like "creature" or "player", say little). Pure functions – shared by the app and the tests. */

const STOP = new Set(('a an the of to and or in on is it its this that be as for with by from at are any each if your you their they them ' +
  'was were has have had not no one two three than then there these those which who whose while when whenever where until can may ' +
  'only also other another all more most such so do does would will its into onto up down out over under own player players card cards').split(' '));

/** lowercased words, light stemming; reminder text dropped, the card's own name -> "~" */
export function words(text, selfNames) {
  let s = String(text || '').replace(/\([^)]*\)/g, ' ');
  (selfNames || []).forEach(n => { if (n && n.length > 2) s = s.split(n).join(' ~ '); });
  s = s.toLowerCase().replace(/[’`]/g, "'").replace(/\bcan't\b/g, 'cannot').replace(/\b(don't|doesn't)\b/g, 'do_not').replace(/\bisn't\b/g, 'is_not');
  return (s.match(/[a-z~_][a-z~_'-]*/g) || []).map(stem);
}
function stem(w) {
  if (w.length <= 4) return w;
  return w.replace(/'s$/, '').replace(/(ies)$/, 'y').replace(/(ing|ed|es|s)$/, '');
}
/** 1-, 2- and 3-word phrases that don't start or end with a filler word */
export function grams(ws) {
  const out = new Set();
  for (let n = 1; n <= 3; n++) {
    for (let i = 0; i + n <= ws.length; i++) {
      const g = ws.slice(i, i + n);
      if (STOP.has(g[0]) || STOP.has(g[n - 1]) || g.includes('~')) continue;
      out.add(g.join(' '));
    }
  }
  return out;
}
/* parameters chosen on the tuning half of tests/eval/compare.mjs (best "relevant ruling in the top 3" with ≤ 5 % false
   alarms on unrelated pairs); see docs/spikes/compare.md */
export const PARAMS = { min: 15, minWeight: 3.5, shared: 1.5 };
/** document frequencies over a list of texts (the Comprehensive Rules) -> weight(phrase) */
export function weights(texts) {
  const df = new Map();
  texts.forEach(t => grams(words(t)).forEach(g => df.set(g, (df.get(g) || 0) + 1)));
  const N = texts.length;
  return g => Math.log((N + 1) / (1 + (df.get(g) || 0)));
}

/**
 * rulings: [{t}] of card A; other: {oracle, name} of card B; self: {oracle, name} of card A; w: weights()
 * -> [{i, s, hits}] best first, only rulings that pass the bar. hits: B's phrases the ruling uses (for highlighting)
 */
export function matchRulings(rulings, other, self, w, opt = {}) {
  const minScore = opt.min != null ? opt.min : PARAMS.min, minWeight = opt.minWeight != null ? opt.minWeight : PARAMS.minWeight;
  const shared = opt.shared != null ? opt.shared : PARAMS.shared;
  const names = n => (n ? [n].concat(n.split(' // '), [n.split(',')[0]]) : []);
  const gb = grams(words(other.oracle, names(other.name)));
  const ga = grams(words(self.oracle, names(self.name)));
  const out = [];
  (rulings || []).forEach((r, i) => {
    const gr = grams(words(r.t, names(self.name)));
    const hits = [];
    let s = 0;
    gr.forEach(g => {
      if (!gb.has(g)) return;
      const x = w(g); if (x < minWeight) return;
      const len = g.split(' ').length;
      s += x * (1 + 0.5 * (len - 1)) * (ga.has(g) ? shared : 1);   // wording both cards use: what they have in common
      hits.push(g);
    });
    // a phrase inside a longer matched phrase adds nothing new for highlighting
    const keep = hits.filter(h => !hits.some(o => o !== h && o.includes(h)));
    if (s >= minScore || opt.all) out.push({ i, s, hits: keep, match: s >= minScore });
  });
  return out.sort((x, y) => y.s - x.s);
}

/** where the phrases occur in a text: [[start, end]] (for highlighting; same normalisation as words()) */
export function spans(text, phrases) {
  const toks = [], re = /[A-Za-z][A-Za-z'’-]*/g; let m;
  while ((m = re.exec(text))) {
    let w = m[0].toLowerCase().replace(/’/g, "'");
    w = w === "can't" ? 'cannot' : (w === "don't" || w === "doesn't") ? 'do_not' : w === "isn't" ? 'is_not' : w;
    toks.push([stem(w), m.index, m.index + m[0].length]);
  }
  const out = [];
  (phrases || []).forEach(p => {
    const ws = p.split(' ');
    for (let i = 0; i + ws.length <= toks.length; i++) {
      if (ws.every((w, j) => toks[i + j][0] === w)) out.push([toks[i][1], toks[i + ws.length - 1][2]]);
    }
  });
  out.sort((a, b) => a[0] - b[0]);
  const merged = [];                                              // overlapping or touching phrases -> one mark
  out.forEach(x => { const l = merged[merged.length - 1]; if (l && x[0] <= l[1] + 1 && /^\s?$/.test(text.slice(l[1], x[0]))) l[1] = Math.max(l[1], x[1]); else if (!l || x[0] >= l[1]) merged.push(x.slice()); });
  return merged;
}

/** Wording two texts share, for marking: runs of two or more tokens (words and mana symbols) that also occur in the other
    text and aren't only filler words ("{T}: Add" in Sol Ring and Manalith – the unmarked rest is the difference).
    Reminder text and the cards' own names are ignored. -> [spansA, spansB], each [[start, end]] */
export function sharedSpans(ta, tb, selfA, selfB) {
  const toks = (text, self) => {
    let s = String(text || '').replace(/\([^)]*\)/g, m => ' '.repeat(m.length));
    (self || []).forEach(n => { if (n && n.length > 2) s = s.split(n).join(' '.repeat(n.length)); });
    const out = [], re = /\{[^}]+\}|[A-Za-z][A-Za-z'’-]*/g; let m;
    while ((m = re.exec(s))) {
      let w = m[0].toLowerCase().replace(/’/g, "'");
      if (w[0] !== '{') w = stem(w === "can't" ? 'cannot' : w);
      out.push({ w, a: m.index, b: m.index + m[0].length });
    }
    return out;
  };
  const A = toks(ta, selfA), B = toks(tb, selfB), MAX = 8;
  const set = T => { const g = new Set(); for (let i = 0; i < T.length; i++) for (let n = 2; n <= MAX && i + n <= T.length; n++) g.add(T.slice(i, i + n).map(x => x.w).join(' ')); return g; };
  const mark = (T, other, text) => {
    const on = new Array(T.length).fill(false);
    for (let i = 0; i < T.length; i++) for (let n = 2; n <= MAX && i + n <= T.length; n++) {
      const g = T.slice(i, i + n);
      if (!other.has(g.map(x => x.w).join(' '))) break;
      if (g.some(x => !STOP.has(x.w))) for (let k = i; k < i + n; k++) on[k] = true;
    }
    const out = [];
    T.forEach((x, i) => {
      if (!on[i]) return;
      const l = out[out.length - 1];
      if (l && on[i - 1] && /^[\s:,]*$/.test(text.slice(l[1], x.a))) l[1] = x.b; else out.push([x.a, x.b]);
    });
    return out;
  };
  return [mark(A, set(B), String(ta || '')), mark(B, set(A), String(tb || ''))];
}
