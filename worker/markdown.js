/* /<page>.md – a page as Markdown (the app's "View as Markdown", the "Open in ChatGPT/Claude" links, agents).
   Builds the same page data as the app (app/src/pagedata.js) from the static data and Scryfall, and renders it with
   the app's own app/src/lib/markdown.js, so the copied page and the .md URL say the same thing. */
import * as RB from '../app/src/lib/rules.js';
import * as C from '../app/src/lib/concepts.js';
import { slug } from '../app/src/lib/search.js';
import { pageMd, reason } from '../app/src/lib/markdown.js';
import { ORIGIN } from './seo.js';

let D = null;   // per isolate: rules, reminders, concepts, interface strings, slug maps
export async function load(env, origin) {
  if (D) return D;
  const get = p => env.ASSETS.fetch(new Request(origin + p)).then(r => { if (!r.ok) throw new Error(p + ' ' + r.status); return r.json(); });
  const [R, REM, CON, EN] = await Promise.all([get('/data/rules.json'), get('/data/reminders.json'), get('/data/concepts.json'), get('/locales/en.json')]);
  RB.init(R); C.init(CON);
  const kw = new Map(Object.keys(R.keywords).map(k => [slug(k), k])), gl = new Map(Object.keys(R.glossary).map(g => [slug(g), g]));
  D = { R, REM, EN, kw, gl };
  return D;
}
const dec = s => { try { return decodeURIComponent(s); } catch (e) { return s; } };
const shard = sl => { const c = sl[0] || '0'; return c >= 'a' && c <= 'z' ? c : '0'; };

/* Scryfall: card text and rulings, cached at the edge for a day */
async function scryfall(path, ctx) {
  const key = new Request('https://md-cache.invalid' + path), cache = caches.default;
  try { const hit = await cache.match(key); if (hit) return hit.json(); } catch (e) { }
  try {
    const r = await fetch('https://api.scryfall.com' + path, { headers: { 'User-Agent': 'Rulebook/1.0 (+https://mtg.slashdev.space)', Accept: 'application/json' }, signal: AbortSignal.timeout(6000) });
    if (!r.ok) return null;
    const j = await r.json();
    ctx.waitUntil(cache.put(key, new Response(JSON.stringify(j), { headers: { 'cache-control': 'public, max-age=86400' } })).catch(() => { }));
    return j;
  } catch (e) { return null; }
}

export function makeBuilders(env, origin, ctx) {
  const url = p => ORIGIN + p;
  const rule = n => ({ number: n, text: D.R.rules[n], url: url('/rule/' + n) });
  const eff = () => D.R.effective || null;
  const topicName = id => { const c = C.get(id); return c ? c.name.en : id; };

  function keywordData(k) {
    const kw = D.R.keywords[k], rem = D.REM[k] || {};
    if (!kw) return { name: k, kind: 'ability word', rules: [rule('207.2c')], note: 'Ability words have no rules meaning of their own (rule 207.2c).', url: url('/kw/' + slug(k)), rules_effective: eff() };
    return { name: k, kind: kw.kind === 'action' ? 'keyword action' : 'keyword ability', section: kw.sec, reminder_text: rem.en ? rem.en.text : null,
      names: Object.fromEntries(Object.keys(rem).filter(l => rem[l].name).map(l => [l, rem[l].name])), rules: RB.section(kw.sec).map(rule), url: url('/kw/' + slug(k)), rules_effective: eff() };
  }
  async function cardRow(sl) {
    const r = await env.ASSETS.fetch(new Request(`${origin}/data/seo/cards-${shard(sl)}.json`)); if (!r.ok) return null;
    const c = (await r.json())[sl]; return c ? { slug: sl, name: c[0], type: c[1], mana: c[2], kws: c[3] || [] } : null;
  }
  async function scryCard(row) {
    const c = await scryfall('/cards/named?exact=' + encodeURIComponent(row.name), ctx); if (!c) return null;
    const faces = (c.card_faces && c.card_faces.length ? c.card_faces : [c]).map(f => ({ name: f.name, mana: f.mana_cost || '', type: f.type_line || c.type_line, oracle: f.oracle_text || '',
      pt: f.power != null ? f.power + '/' + f.toughness : (f.loyalty ? '[' + f.loyalty + ']' : (f.defense ? '<' + f.defense + '>' : '')) }));
    const rul = await scryfall(`/cards/${c.id}/rulings`, ctx);
    return { faces, uri: (c.scryfall_uri || '').split('?')[0], rulings: rul ? rul.data.map(x => ({ d: x.published_at, t: x.comment, s: x.source })) : null };
  }
  const own = row => row.kws.map(k => RB.crName(k) || k);
  const ment = (row, sc) => sc ? RB.mentions(sc.faces.map(f => f.oracle).join('\n'), row.kws) : [];
  const concepts = (row, sc) => C.detect(sc ? sc.faces.map(f => f.oracle).join('\n') : '', row.type, row.mana);

  async function cardData(row) {
    const sc = await scryCard(row), o = own(row);
    return {
      name: row.name, type: row.type, mana_cost: row.mana,
      faces: sc ? sc.faces.map(f => ({ name: f.name, mana_cost: f.mana, type: f.type, oracle_text: f.oracle, ...(f.pt ? { stats: f.pt } : {}) })) : null,
      keywords: o.map(k => (D.R.keywords[k] ? keywordData(k) : { name: k, kind: 'ability word', url: url('/kw/' + slug(k)) })).map(({ names, rules_effective, ...k }) => k),
      mentioned_keywords: ment(row, sc),
      topics: concepts(row, sc).map(id => ({ id, name: topicName(id), rules: C.get(id).rules, url: url('/topic/' + id) })),
      rulings: sc && sc.rulings ? sc.rulings.map(r => ({ date: r.d, text: r.t, source: r.s })) : null,
      url: url('/card/' + row.slug), scryfall: sc ? sc.uri : null, rules_effective: eff(),
      ...(sc ? {} : { note: 'Card text and rulings could not be loaded from Scryfall.' }),
    };
  }

  /* one side of an interaction, like the app's model.thing(): kw:ward, card:sol-ring, rule:702.19b, topic:mana */
  async function thing(seg) {
    const i = seg.indexOf(':'); if (i < 0) return null;
    const ty = seg.slice(0, i), v = dec(seg.slice(i + 1));
    if (ty === 'kw') { const k = D.kw.get(slug(v)); return k ? { id: 'kw:' + k, label: k, path: 'kw:' + slug(k), kws: [k] } : null; }
    if (ty === 'rule') return D.R.rules[v] ? { id: 'rule:' + v, label: 'Rule ' + v, path: 'rule:' + v, kws: [], rule: v } : null;
    if (ty === 'topic') { const c = C.get(v); return c ? { id: 'topic:' + v, label: c.name.en, path: 'topic:' + v, kws: [], rule: c.rules[0], topic: v, cx: [v] } : null; }
    if (ty === 'card') {
      const row = await cardRow(slug(v)); if (!row) return null;
      const sc = await scryCard(row);
      return { id: 'card:' + row.name, label: row.name, path: 'card:' + row.slug, name: row.name, sc, kws: own(row).concat(ment(row, sc)).filter(k => D.R.keywords[k]), cx: concepts(row, sc) };
    }
    return null;
  }
  async function interactionData(A, B) {
    const ranked = C.merge(RB.interact(A, B), C.rank(A, B, D.R.rules)).slice(0, 15);
    const tr = (k, v) => (D.EN[k] || k).replace(/\{(\w+)\}/g, (m, x) => v[x] != null ? v[x] : m);
    const why = w => reason(w, tr, (x, isC) => (isC && C.get(x) ? C.get(x).name.en : x));
    const rulings = [];
    [[A, B], [B, A]].forEach(([x, y]) => {
      if (!x.sc || !x.sc.rulings) return;
      const terms = (y.kws || []).map(k => k.toLowerCase()).concat(y.name ? [y.name.toLowerCase()] : []).concat(y.rule ? [y.rule] : []);
      x.sc.rulings.filter(r => terms.some(tt => r.t.toLowerCase().includes(tt))).forEach(r => rulings.push({ card: x.name, date: r.d, text: r.t }));
    });
    return { a: { id: A.id, label: A.label }, b: { id: B.id, label: B.label }, rules: ranked.map(r => ({ ...rule(r.n), score: r.s, why: r.why.slice(0, 3).map(why) })),
      rulings, url: url('/x/' + A.path + '/' + B.path), rules_effective: eff() };
  }

  return { rule, keywordData, cardRow, cardData, thing, interactionData, eff, url };
}

/** /<page>.md -> Response, or null when the path isn't a page with a Markdown version */
export async function pageMarkdown(env, url, ctx) {
  const parts = url.pathname.replace(/\.md$/, '').split('/').slice(1).filter(Boolean), [p, a, b] = parts;
  await load(env, url.origin);
  const B = makeBuilders(env, url.origin, ctx);
  let page = null;
  if (p === 'kw') { const k = D.kw.get(slug(dec(parts.slice(1).join('/')))); if (k) page = { kind: 'kw', data: B.keywordData(k) }; }
  else if (p === 'rule' && a && D.R.rules[a]) {
    const par = /^\d{3}\.\d+[a-z]$/.test(a) ? RB.parentOf(a) : null;
    page = { kind: 'rule', data: { ...B.rule(a), chapter: D.R.titles[a.slice(0, 3)] || null, parent: par ? B.rule(par) : null, subrules: RB.subtree(a).filter(x => x !== a).slice(0, 80).map(B.rule), rules_effective: B.eff() } };
  } else if (p === 'gl') { const g = D.gl.get(slug(dec(parts.slice(1).join('/')))); if (g) page = { kind: 'gl', data: { term: g, text: D.R.glossary[g], url: B.url('/gl/' + slug(g)), rules_effective: B.eff() } }; }
  else if (p === 'topic') { const c = C.get(a); if (c) page = { kind: 'topic', data: { id: a, name: c.name.en, rules: c.rules.map(B.rule), url: B.url('/topic/' + a), rules_effective: B.eff() } }; }
  else if (p === 'card' && a) { const row = await B.cardRow(slug(dec(a))); if (row) page = { kind: 'card', data: await B.cardData(row) }; }
  else if (p === 'x' && a && b) { const [A, Bt] = await Promise.all([B.thing(dec(a)), B.thing(dec(b))]); if (A && Bt) page = { kind: 'x', data: await B.interactionData(A, Bt) }; }
  if (!page) return new Response('# Not found\n\nNo Rulebook page here. See https://mtg.slashdev.space/llms.txt\n', { status: 404, headers: { 'content-type': 'text/markdown; charset=utf-8' } });
  return new Response(pageMd(page), { headers: { 'content-type': 'text/markdown; charset=utf-8', 'cache-control': 'public, max-age=3600', 'access-control-allow-origin': '*' } });
}
