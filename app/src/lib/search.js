/* Names: normalised search keys, URL slugs, and the card search over all card languages. */
/* ---------- search ---------- */
/* link slug, must match build_data.py slug(): 'Akroma's Memorial' -> akromas-memorial */
/* Both run over 35k names at start-up: plain-ASCII names (most English ones) skip Unicode normalisation and
   the \p{L} regex, which made start-up ~3x slower on phones. Same results – checked against all names in test.js. */
export const ASCII = /^[\x20-\x7e]*$/;
export function slug(s) {
  s = String(s || '');
  if (ASCII.test(s)) return s.toLowerCase().replace(/['`]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return s.toLowerCase().replace(/æ/g, 'ae').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/['’`´]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}
export function norm(s) {
  s = String(s || '');
  if (ASCII.test(s)) return s.toLowerCase().replace(/['`]/g, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/ +/g, ' ').trim();
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[’'`´]/g, '').replace(/[^\p{L}\p{N} ]+/gu, ' ').replace(/\s+/g, ' ').trim();
}
export function slugSlow(s) { return String(s || '').toLowerCase().replace(/æ/g, 'ae').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/['’`´]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, ''); }
export function normSlow(s) { return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[’'`´]/g, '').replace(/[^\p{L}\p{N} ]+/gu, ' ').replace(/\s+/g, ' ').trim(); }
function scoreName(nm, q) {   // 0 best; -1 no match
  if (!nm) return -1;
  if (nm === q) return 0;
  if ((' ' + nm + ' ').indexOf(' ' + q + ' ') >= 0) return 1;   // the whole word(s): "bolt" in "Lightning Bolt"
  if (nm.indexOf(q) === 0) return 2;                             // start of the name: "bolt" in "Boltfire"
  if (nm.indexOf(' ' + q) >= 0) return 3;                        // start of a word
  if (nm.indexOf(q) > 0) return 4;
  return -1;
}
/* cards: [[name,type,mana,kwIdx]]; loc: {lang: [names]} -> results [{i, lang, name, s}] */
/* Typing forward only narrows the result: every name that matches "sol ri" also matched "sol r".
   So the next keystroke scans only the previous hits instead of all 35k cards × 11 languages. */
export function searchCards(idx, q, limit) {
  const nq = norm(q); if (nq.length < 2) return [];
  const res = [], words = nq.split(' '), langs = Object.keys(idx.loc), sig = langs.join(',');
  const last = idx._last, scan = last && last.sig === sig && nq.indexOf(last.nq) === 0 ? last.hits : null;
  const hits = [], n = scan ? scan.length : idx.n.length;
  for (let k = 0; k < n; k++) {
    const i = scan ? scan[k] : k;
    let best = -1, lang = 'en', name = null;
    const s = scoreName(idx.n[i], nq); if (s >= 0) { best = s; name = idx.cards[i][0]; }
    for (let li = 0; li < langs.length; li++) { const L = langs[li];
      const ln = idx.loc[L][i]; if (!ln) continue;
      const s2 = scoreName(ln, nq);
      if (s2 >= 0 && (best < 0 || s2 < best)) { best = s2; lang = L; name = idx.raw[L][i]; }
    }
    if (best < 0 && words.length > 1) {   // all words somewhere in one name
      const all = [idx.n[i]].concat(Object.keys(idx.loc).map(function (L) { return idx.loc[L][i]; }));
      for (let j = 0; j < all.length; j++) if (all[j] && words.every(function (w) { return all[j].indexOf(w) >= 0; })) { best = 5; name = idx.cards[i][0]; break; }
    }
    if (best >= 0) { hits.push(i); res.push({ i: i, s: best + (idx.cards[i][5] ? 10 : 0), lang: lang, name: name }); }   // [5]: Un-/playtest card
  }
  idx._last = { nq: nq, sig: sig, hits: hits };
  // same kind of match: the cards people play first (idx.pop: one base-36 digit per card, '0' = most played)
  const pop = idx.pop ? function (i) { return parseInt(idx.pop[i], 36) || 0; } : function () { return 0; };
  res.sort(function (a, b) { return a.s - b.s || pop(a.i) - pop(b.i) || idx.n[a.i].length - idx.n[b.i].length; });
  return res.slice(0, limit || 30);
}
export function makeCardIndex(json) {
  return { cards: json.cards, kw: json.kw, slugs: json.slugs || {}, pop: json.pop || null, n: json.cards.map(function (c) { return norm(c[0]); }), loc: {}, raw: {} };
}
export function addLang(idx, lang, names) { idx.raw[lang] = names; idx.loc[lang] = names.map(function (x) { return x ? norm(x) : 0; }); }

/* "a + b" / "a vs b" -> [a, b]; "kw:ward" -> {f:'kw', q:'ward'} */
export function parseQuery(q) {
  let m = /^(.+?)\s+(?:\+|vs\.?|gegen|×)\s+(.+)$/i.exec(q.trim());
  if (m) return { pair: [m[1].trim(), m[2].trim()] };
  m = /^(kw|k|r|t|g):\s*(.*)$/i.exec(q.trim());
  if (m) return { f: m[1].toLowerCase() === 'k' ? 'kw' : m[1].toLowerCase(), q: m[2] };
  return { q: q.trim() };
}

