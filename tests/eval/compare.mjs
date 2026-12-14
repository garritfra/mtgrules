// Evaluation of the compare page (card × card).  npm run eval  [-- --split tune|holdout|all] [--verbose] [--sweep]
//
// Three questions, each answered with numbers – today's page vs the new one:
//  1. Rulings: when Wizards wrote a ruling about A × B, does the page put it first?
//     Ground truth (tests/eval/compare-data.json.gz, built by build_compare_data.py from Scryfall bulk data, fixed seed):
//     rulings of card A that name another card B. Only "direct" mentions count (not "for example, …").
//     The page must find it WITHOUT B's name ("name-blind"): that's the normal case – you compare with any card that
//     does what B does, and the ruling won't name yours. Only cards with ≥ 5 rulings (with fewer, "show all" wins anyway).
//  2. Noise: for 300 random, unrelated pairs, how often does the page claim a ruling speaks to both?
//  4. Keywords: for 40 keyword pairs (18 where a rule connects them, 22 where none does – checked by hand), does the
//     page show the connecting pair of rules first, and claim nothing for the others?
//  3. Rules: for 28 classic interactions (judge-FAQ material, rule numbers checked by hand), is the deciding
//     Comprehensive Rule in the top 5 / top 10?
// Every set is split in half by index (even = tune, odd = holdout) BEFORE tuning. Parameters were chosen on "tune";
// "holdout" is the honest number. Run by hand when the matching changes – deliberately not a CI gate.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { R, CARDS } from '../unit/helpers.js';
import * as C from '../../app/src/lib/concepts.js';
import { interact } from '../../app/src/lib/rules.js';
import { matchRulings, weights } from '../../app/src/lib/rulematch.js';
import { rankCards, bridges } from '../../app/src/lib/xrank.js';

const args = process.argv.slice(2), arg = k => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
const SPLIT = arg('--split') || 'all', VERBOSE = args.includes('--verbose');
export const DATA = JSON.parse(gunzipSync(readFileSync(new URL('./compare-data.json.gz', import.meta.url))).toString());
const DATA_KW = JSON.parse(readFileSync(new URL('./keyword-pairs.json', import.meta.url), 'utf8'));
const CARD = DATA.cards, inSplit = (i, sp) => sp === 'all' || (sp === 'tune') === (i % 2 === 0);
const pct = x => (100 * x).toFixed(0) + '%';

const RULE_TEXTS = Object.values(R.rules).concat(Object.values(R.glossary));
const W = weights(RULE_TEXTS);
const PARAMS = JSON.parse(arg('--params') || '{}');
const usePair = (p, i, sp) => inSplit(i, sp) && CARD[p[0]].rulings.length >= 5 && p[3] === 'direct';

/* ---------- the two pages ---------- */
/** today: rulings of A that contain one of B's keywords */
const rulingsToday = (a, b) => a.rulings.map((r, i) => i).filter(i => b.kw.some(k => a.rulings[i].t.toLowerCase().includes(k.toLowerCase())));
const rulingsNew = (a, b) => matchRulings(a.rulings, { oracle: b.oracle, name: b.name }, { oracle: a.oracle, name: a.name }, W, PARAMS).map(x => x.i);
const idx = new Map(CARDS.cards.map((c, i) => [c[0], i]));
function thing(c) {
  const i = idx.get(c.name); if (i == null) throw new Error('not in the card index: ' + c.name);
  const row = CARDS.cards[i], own = row[3].map(k => CARDS.kw[k]), ment = (row[4] || []).map(k => CARDS.kw[k]);
  return { label: c.name, name: c.name, oracle: c.oracle, kws: own.concat(ment).filter(k => R.keywords[k]), cx: CARDS.cx[i].map(k => C.list()[k].id) };
}
const RANKERS = { today: (A, B) => C.merge(interact(A, B), C.rank(A, B, R.rules)), new: (A, B) => rankCards(A, B, W, PARAMS) };

/* ---------- 1 + 2 ---------- */
export function evalRulings(sp) {
  const res = {};
  for (const [m, fn] of [['today', rulingsToday], ['new', rulingsNew]]) {
    let n = 0, h1 = 0, h3 = 0, any = 0, neg = 0, nNeg = 0;
    DATA.pairs.forEach((p, i) => {
      if (!usePair(p, i, sp)) return;
      const [ai, bi, want] = p, got = fn(CARD[ai], CARD[bi]).slice(0, 3);
      n++; if (got.length) any++; if (want.includes(got[0])) h1++; if (got.some(x => want.includes(x))) h3++;
      if (VERBOSE && m === 'new' && !got.some(x => want.includes(x))) console.log(`   miss  ${CARD[ai].name} × ${CARD[bi].name}: ${CARD[ai].rulings[want[0]].t.slice(0, 100)}`);
    });
    DATA.neg.forEach(([ai, bi], i) => { if (!inSplit(i, sp)) return; nNeg++; if (fn(CARD[ai], CARD[bi]).length + fn(CARD[bi], CARD[ai]).length) neg++; });
    res[m] = { n, top1: h1 / n, top3: h3 / n, precision: any ? h1 / any : 0, falseAlarms: neg / nNeg };
  }
  // ordering: every ruling of A is listed; best match first vs Scryfall's order
  let n = 0, f3o = 0, f3n = 0, rro = 0, rrn = 0, tot = 0;
  DATA.pairs.forEach((p, i) => {
    if (!usePair(p, i, sp)) return;
    const [ai, bi, want] = p, a = CARD[ai], b = CARD[bi];
    const s = new Map(matchRulings(a.rulings, { oracle: b.oracle, name: b.name }, { oracle: a.oracle, name: a.name }, W, Object.assign({}, PARAMS, { all: true })).map(x => [x.i, x.s]));
    const order = a.rulings.map((r, k) => k).sort((x, y) => (s.get(y) || 0) - (s.get(x) || 0) || x - y);
    const rn = Math.min(...want.map(w => order.indexOf(w))) + 1, ro = Math.min(...want) + 1;
    n++; tot += a.rulings.length; if (rn <= 3) f3n++; if (ro <= 3) f3o++; rrn += 1 / rn; rro += 1 / ro;
  });
  res.order = { n, perCard: tot / n, first3Today: f3o / n, first3New: f3n / n, mrrToday: rro / n, mrrNew: rrn / n };
  return res;
}
/* ---------- 3 ---------- */
export function evalRules(sp) {
  const res = {};
  for (const [m, fn] of Object.entries(RANKERS)) {
    let n = 0, t5 = 0, t10 = 0, none = 0;
    DATA.gold.forEach(([a, b, want], i) => {
      if (!inSplit(i, sp)) return;
      const A = thing(CARD[a]), B = thing(CARD[b]), r = fn(A, B), pos = r.findIndex(x => want.includes(x.n));
      n++; if (pos >= 0 && pos < 5) t5++; if (pos >= 0 && pos < 10) t10++; if (!r.length) none++;
      if (VERBOSE) console.log(`   ${m.padEnd(5)} ${pos < 0 ? ' —' : String(pos + 1).padStart(2)}  ${A.label} × ${B.label}  (want ${want.join('/')})  top: ${r.slice(0, 5).map(x => x.n).join(' ')}`);
    });
    res[m] = { n, top5: t5 / n, top10: t10 / n, empty: none / n };
  }
  return res;
}

/* ---------- 4 ---------- */
// positives and negatives are split separately (alternating), so both halves get both kinds
const KW_SPLIT = (() => { let p = 0, q = 0; return DATA_KW.map(([, , w]) => (w.length ? p++ : q++) % 2 === 0 ? 'tune' : 'holdout'); })();
export function evalKeywords(sp, P = {}) {
  let np = 0, hit = 0, nn = 0, quiet = 0; const miss = [];
  DATA_KW.forEach(([a, b, want], i) => {
    if (sp !== 'all' && KW_SPLIT[i] !== sp) return;
    const br = bridges(a, b, W, P), top = br[0];
    if (want.length) { np++; if (top && (want.includes(top.a) || want.includes(top.b))) hit++; else miss.push(`${a} × ${b}: ${top ? top.a + '⇄' + top.b + ' [' + top.hits.join(' | ') + ']' : 'none'}`); }
    else { nn++; if (!br.length) quiet++; else miss.push(`${a} × ${b} (should be none): ${top.a}⇄${top.b} [${top.hits.join(' | ')}]`); }
  });
  return { np, nn, found: hit / np, quiet: quiet / nn, miss };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  if (args.includes('--sweep-kw')) {   // how the boilerplate cutoff was chosen (tune half only)
    for (const maxShare of [0.004, 0.008, 0.012, 0.016, 0.02, 0.03]) {
      const t = evalKeywords('tune', { maxShare }), h = evalKeywords('holdout', { maxShare });
      console.log(`maxShare=${maxShare} (≤ ${Math.floor(maxShare * 266)} sections): tune connected ${pct(t.found)} / quiet ${pct(t.quiet)}    holdout connected ${pct(h.found)} / quiet ${pct(h.quiet)}`);
    }
    process.exit(0);
  }
  if (args.includes('--sweep')) {      // how the ruling parameters were chosen (tune half only)
    for (const shared of [1, 1.5]) for (const min of [8, 10, 12, 15, 18]) for (const minWeight of [2.5, 3, 3.5]) {
      Object.assign(PARAMS, { shared, min, minWeight });
      const r = evalRulings('tune').new;
      console.log(`shared=${shared} min=${min} minWeight=${minWeight}: top 3 ${pct(r.top3)}  false alarms ${pct(r.falseAlarms)}`);
    }
    process.exit(0);
  }
  for (const sp of SPLIT === 'all' ? ['tune', 'holdout'] : [SPLIT]) {
    const ru = evalRulings(sp), rl = evalRules(sp);
    console.log(`\n=== ${sp} ===`);
    console.log(`1. Official ruling about A × B (n=${ru.new.n}, name-blind)`);
    for (const m of ['today', 'new']) console.log(`   ${m.padEnd(6)} first ruling shown is the right one: ${pct(ru[m].top1).padStart(4)}   right one among the first 3 shown: ${pct(ru[m].top3).padStart(4)}   precision of the first: ${pct(ru[m].precision).padStart(4)}`);
    console.log(`   all ${ru.order.perCard.toFixed(1)} rulings listed, right one among the first 3: Scryfall order ${pct(ru.order.first3Today)} -> best match first ${pct(ru.order.first3New)}  (mean reciprocal rank ${ru.order.mrrToday.toFixed(2)} -> ${ru.order.mrrNew.toFixed(2)})`);
    console.log(`2. Unrelated pairs with a ruling marked relevant: today ${pct(ru.today.falseAlarms)}, new ${pct(ru.new.falseAlarms)}`);
    const kw = evalKeywords(sp);
    console.log(`4. Keyword pairs: connected by the right rules ${pct(kw.found)} (n=${kw.np}), correctly "no rule connects them" ${pct(kw.quiet)} (n=${kw.nn})`);
    if (VERBOSE) kw.miss.forEach(m => console.log('   miss  ' + m));
    console.log(`3. Deciding rule (n=${rl.new.n} classic interactions): today top 5 ${pct(rl.today.top5)}, top 10 ${pct(rl.today.top10)}, no rules at all ${pct(rl.today.empty)}  ->  new top 5 ${pct(rl.new.top5)}, top 10 ${pct(rl.new.top10)}, no rules at all ${pct(rl.new.empty)}`);
  }
}
