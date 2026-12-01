/* Rulebook v2 – Regeldatenbank mit Karten. Statische PWA, keine Backend-Logik.
   Pages: /  /search/<q>  /card/<name>[/<lang>]  /kw/<name>  /rule/<n>  /gl/<term>
           /x/<a>/<b> (Interaktion)  /rules[/<chapter>[/<rule>]]  /topics  /topic/<id>  /keywords  /decks  /deck/<id>  /import  /settings
   Interface text lives in locales/<code>.json (see docs/I18N.md). Rules text is always English (CR). */
'use strict';
const $ = (s, el = document) => el.querySelector(s);
const API = 'https://api.scryfall.com';
const VERSION = '2.17.0-spike';
const REPO = 'https://github.com/garritfra/mtgrules';
const COFFEE = 'https://buymeacoffee.com/garrit';
const AUTHOR = '<a href="https://garrit.xyz" target="_blank" rel="noopener">Garrit Franke</a>';
const coffeeBtn = () => `<a class="coffee" href="${COFFEE}" target="_blank" rel="noopener"><span aria-hidden="true">☕</span> ${t('coffee.btn')}</a>`;
/* Link scheme for generated links. 'slug' = /card/lava-axe, 'name' = /card/Lava%20Axe (v0.3 and older).
   Both forms are always understood, so switching never breaks shared links. */
const LINKS = 'slug';
/* interface languages: add locales/<code>.json and one entry here */
const LOCALES = { en: 'English', de: 'Deutsch' };
/* card languages (Scryfall) */
const LANGS = { en: 'English', de: 'Deutsch', fr: 'Français', it: 'Italiano', es: 'Español', pt: 'Português', ja: '日本語', ko: '한국어', ru: 'Русский', zhs: '简体中文', zht: '繁體中文' };
const SHORT = { en: 'EN', de: 'DE', fr: 'FR', it: 'IT', es: 'ES', pt: 'PT', ja: 'JA', ko: 'KO', ru: 'RU', zhs: '简', zht: '繁' };

/* ---------- storage ---------- */
const LS = {
  get(k, d) { try { const v = localStorage.getItem('rb2_' + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('rb2_' + k, JSON.stringify(v)); return true; } catch (e) { toast(t('storageFull')); return false; } }
};
/* prefs only hold explicit choices; everything else is derived from the browser */
let prefs = LS.get('settings', {});
applyTheme();
const savePrefs = () => LS.set('settings', prefs);
const navLangs = () => (navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || 'en']).map(l => l.toLowerCase());
function detectUI() { for (const l of navLangs()) { const b = l.split('-')[0]; if (LOCALES[b]) return b; } return 'en'; }
function toCardLang(l) { const b = l.split('-')[0]; if (b === 'zh') return /tw|hk|mo|hant/.test(l) ? 'zht' : 'zhs'; return LANGS[b] ? b : null; }
function detectCard() { for (const l of navLangs()) { const c = toCardLang(l); if (c) return c; } return 'en'; }
const settings = {
  get ui() { return LOCALES[prefs.ui] ? prefs.ui : detectUI(); },
  get lang() { return LANGS[prefs.lang] ? prefs.lang : (prefs.ui && LANGS[prefs.ui] ? prefs.ui : detectCard()); },
  get search() { return prefs.search || Object.keys(LANGS).filter(l => l !== 'en'); }
};
let decks = LS.get('decks', []);
let cache = LS.get('cards', {});          // lower(EN name) -> card details
Object.values(cache).forEach(c => { if (c) delete c._rl; });   // in-flight marker persisted by v2.6 (caused a freeze)
let recent = LS.get('recent', []).filter(r => typeof r === 'string' || (r && r.id)).map(r => typeof r === 'string' ? r : r.id).map(r => r.replace(/^#\//, '/'));
const saveCache = () => {
  const keys = Object.keys(cache);
  if (keys.length > 600) {                // keep deck cards, drop oldest others
    const keep = new Set(decks.flatMap(d => d.entries.map(e => e.name.toLowerCase())));
    keys.filter(k => !keep.has(k)).sort((a, b) => (cache[a].t || 0) - (cache[b].t || 0)).slice(0, keys.length - 500).forEach(k => delete cache[k]);
  }
  LS.set('cards', cache);
};

/* ---------- i18n ---------- */
const STR = {};
async function loadLocale(l) {
  if (STR[l]) return;
  try { STR[l] = await loadJSON(`locales/${l}.json`); } catch (e) { STR[l] = {}; }
}
/* t('key', {var}) – falls back to English, then to the key itself. Vars are inserted as-is (escape before passing). */
function t(k, v) {
  let s = (STR[settings.ui] && STR[settings.ui][k]) || (STR.en && STR.en[k]) || k;
  if (v) s = s.replace(/\{(\w+)\}/g, (m, x) => v[x] != null ? v[x] : m);
  return s;
}
/* thousands separator by hand: the first Intl.NumberFormat costs ~50 ms on a phone (locale data), for 3 numbers on home */
const num = n => String(Math.round(Number(n))).replace(/\B(?=(\d{3})+(?!\d))/g, settings.ui === 'de' ? '.' : ',');

/* ---------- data ---------- */
let R = null, REM = {}, IDX = null, NAMEIDX = null;
const loadedLangs = new Set();
async function loadJSON(u) { const r = await fetch(u); if (!r.ok) throw new Error(u + ' ' + r.status); return r.json(); }
/* Card names in another language: fetched and normalised for search in the data worker (cards-worker.js). Only the card language loads at start; the other search
   languages load once the user starts searching, or when the browser is idle. */
const tick = () => new Promise(r => setTimeout(r, 0));
async function loadLang(l) {
  if (l === 'en' || loadedLangs.has(l) || !IDX) return;
  loadedLangs.add(l);
  try {
    const r = await dataWorker({ type: 'lang', l });
    let names, loc;
    if (r) ({ names, loc } = r);
    else {                                                  // no worker: same work in ~20 ms slices
      names = await loadJSON(`data/names-${l}.json`); loc = new Array(names.length);
      for (let i = 0; i < names.length; i += 500) { for (let j = i; j < Math.min(i + 500, names.length); j++) loc[j] = names[j] ? RB.norm(names[j]) : 0; await tick(); }
    }
    IDX.raw[l] = names; IDX.loc[l] = loc; NAMEIDX = null;
  } catch (e) { loadedLangs.delete(l); }
}
let searchLangsQueued = false;
function loadSearchLangs() {            // on first search input (and once the card index is there)
  if (searchLangsQueued || !R) return; searchLangsQueued = true;
  (async () => { await ensureCards(); for (const l of settings.search) await loadLang(l); if (route.p === 'search') scheduleRender(); })();
}
function kwName(k, l) { return (l && l !== 'en' && REM[k] && REM[k][l] && REM[k][l].name) || null; }
function kwLabel(k) { const n = kwName(k, settings.lang); return n && n.toLowerCase() !== k.toLowerCase() ? n : k; }
function cardIdx(name) {       // EN name -> index row number
  if (!NAMEIDX) {         // exact names first ('Lava Axe' vs 'Lava, Axe' normalise to the same key), then normalised
    NAMEIDX = new Map(); const loose = new Map();
    IDX.cards.forEach((c, i) => {
      if (!NAMEIDX.has(c[0])) NAMEIDX.set(c[0], i);
      if (!loose.has(IDX.n[i])) loose.set(IDX.n[i], i);         // IDX.n = RB.norm(name), computed once at start
      if (c[0].includes(' // ')) { const f = c[0].split(' // ')[0]; if (!NAMEIDX.has(f)) NAMEIDX.set(f, i); if (!loose.has(RB.norm(f))) loose.set(RB.norm(f), i); }
    });
    NAMEIDX.loose = loose;
  }
  const hit = NAMEIDX.get(name || '');
  return hit != null ? hit : NAMEIDX.loose.get(RB.norm(name || ''));
}
function locName(i, l) { return (l !== 'en' && IDX.raw[l] && IDX.raw[l][i]) || IDX.cards[i][0]; }
function rowKws(i) { const c = IDX.cards[i]; return { own: c[3].map(x => IDX.kw[x]), ment: (c[4] || []).map(x => IDX.kw[x]) }; }
let ABILITY_WORDS = [], POPULAR = [];
function awFromRules() {        // ability word names from rule 207.2c (lower case), before the card index is there
  const m = /The ability words are (.+?)\./.exec((R && R.rules['207.2c']) || '');
  return m ? m[1].replace(/, and |, | and /g, '|').split('|').map(w => w.trim().toLowerCase().replace(/’/g, "'")) : [];
}
/* rules concepts (concepts.js + data/concepts.json) */
const CG = ['type', 'mana', 'cost', 'ability', 'action', 'variant'];
const cName = id => { const c = RBC.get(id); return c ? (c.name[settings.ui] || c.name.en) : id; };
const topicHref = id => '/topic/' + id;
function cardConcepts(i, c) {
  if (i != null && IDX.cx && IDX.cx[i]) return IDX.cx[i].map(k => RBC.list[k] && RBC.list[k].id).filter(Boolean);
  if (c) return RBC.detect(c.faces.map(f => f.oracle).join('\n'), c.faces.map(f => f.type).join(' // '), c.faces.map(f => f.mana).join(' // '));
  return [];
}
function topicSearch(q, limit) {
  const nq = RB.norm(q); if (!nq || nq.length < 3) return [];
  return RBC.list.filter(c => Object.values(c.name).some(n => RB.norm(n).includes(nq)) || c.id === nq).slice(0, limit);
}

/* ---------- helpers ---------- */
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const enc = encodeURIComponent;
const sleep = ms => new Promise(r => setTimeout(r, ms));
let toastT;
function toast(m, ms = 2200) { const el = $('#toast'); el.textContent = m; el.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => el.hidden = true, ms); }
let SYM = {};   // '{W}' -> index of the official Scryfall symbol in data/symbols.css
const sym = h => h.replace(/\{([^}]+)\}/g, (m, s) => SYM[m] != null ? `<span class="ms ms${SYM[m]}" role="img" aria-label="${m}" title="${m}"></span>` : `<span class="sym">${s.replace('/', '')}</span>`);
function mana(m) { return m ? `<span class="mana">${sym(esc(m))}</span>` : ''; }
function refs(h) {      // "see rule 704.5g" -> link (input is escaped html)
  return h.replace(/\b(rules?) ((?:\d{3}(?:\.\d+[a-z]?)?)(?:(?:,|–|-| and| or|, and) ?\d{3}(?:\.\d+[a-z]?)?)*)/g, (m, w, grp) =>
    w + ' ' + grp.replace(/\d{3}(?:\.\d+[a-z]?)?/g, n => R.rules[n] ? `<a class="ref" data-t="rule:${n}">${n}</a>` : n));
}
/* official text -> html with inline links (keywords, glossary terms, rule refs, mana symbols) */
function L(text, opts) {
  return RB.linkify(text || '', opts).map(x => typeof x === 'string' ? sym(refs(esc(x)))
    : `<a class="lk" data-t="${esc(x.id)}">${esc(x.text)}</a>`).join('');
}
function ruleHTML(n, o = {}) {
  const parts = R.rules[n].split('\n');
  const head = (/^\d{3}(\.\d+)?$/.test(n)) && parts[0].length < 60 && !/\.$/.test(parts[0]);
  return `<div class="rule${head ? ' h' : ''}${o.focus ? ' focus' : ''}" id="r-${n}" lang="en"><a class="num" href="/rule/${n}">${n}</a>${L(parts[0], { self: o.self, rules: true })}${parts.slice(1).map(p => `<span class="ex">${L(p, { self: o.self, rules: true })}</span>`).join('')}</div>`;
}
const kindLabel = kw => kw ? t(kw.kind === 'action' ? 'kind.action' : 'kind.ability') : t('kind.aw');
let lastReq = 0;
async function sf(path, opts = {}) {
  const w = lastReq + 110 - Date.now(); if (w > 0) await sleep(w);
  lastReq = Date.now();
  const r = await fetch(path.startsWith('http') ? path : API + path, Object.assign({ headers: { Accept: 'application/json' } }, opts));
  if (r.status === 429) { await sleep(1000); return sf(path, opts); }
  return r;
}
const faceList = c => (c.card_faces && c.card_faces.length ? c.card_faces : [c]);
const img = (f, c, size) => (f.image_uris || c.image_uris || {})[size] || null;
function pushRecent(id) {
  recent = [id].concat(recent.filter(r => r !== id)).slice(0, 20); LS.set('recent', recent);
  if (IDX && /^\/(card|x)\//.test(id)) { try { RLABEL[id] = recentLabel(id); const keep = {}; recent.forEach(r => { if (RLABEL[r]) keep[r] = RLABEL[r]; }); RLABEL = keep; LS.set('rlabels', RLABEL); } catch (e) { } }
}
/* labels are computed at render time so they follow the current languages */
let RLABEL = LS.get('rlabels', {});
function recentLabel(id) {
  if (!IDX && /^\/(card|x)\//.test(id)) {      // card names need the index; until it's there use the label stored at the visit
    if (RLABEL[id]) return RLABEL[id];
    const nice = seg => decodeURIComponent(seg).replace(/^[a-z]+:/, '').replace(/-/g, ' ').replace(/\b\p{L}/gu, c => c.toUpperCase());
    const segs = id.split('/').slice(2); return { label: id.startsWith('/x/') ? segs.map(nice).join(' × ') : nice(segs[0]), sub: '' };
  }
  const r = parse(id);
  if (r.p === 'card') { const i = cardIdx(r.name); return i != null ? { label: locName(i, settings.lang), sub: IDX.cards[i][1] } : { label: r.name, sub: t('card') }; }
  if (r.p === 'kw') return { label: kwLabel(r.k), sub: R.keywords[r.k] ? t('kind.kw') + ' · ' + R.keywords[r.k].sec : t('kind.aw') };
  if (r.p === 'rule') return { label: t('ruleN', { n: r.n }), sub: R.titles[(r.n || '').slice(0, 3)] || '' };
  if (r.p === 'gl') return { label: r.g, sub: t('glossary') };
  if (r.p === 'topic') return { label: cName(r.id), sub: t('kind.topic') };
  if (r.p === 'x') return { label: thingLabel(r.a) + ' × ' + thingLabel(r.b), sub: t('crumb.x') };
  return { label: id, sub: '' };
}
const scryfallSearch = q => 'https://scryfall.com/search?q=' + enc(q);

/* ---------- card details (Scryfall, cached) ---------- */
function makeCard(c) {
  const fs = faceList(c);
  return {
    name: c.name, oid: c.oracle_id || fs[0].oracle_id, id: c.id, set: c.set, cn: c.collector_number, uri: (c.scryfall_uri || '').split('?')[0], t: Date.now(),
    faces: fs.map(f => ({ name: f.name, mana: f.mana_cost || '', type: f.type_line || c.type_line, oracle: f.oracle_text || '',
      pt: f.power != null ? f.power + '/' + f.toughness : (f.loyalty ? '[' + f.loyalty + ']' : (f.defense ? '<' + f.defense + '>' : '')),
      img: img(f, c, 'normal'), sm: img(f, c, 'small') })),
    kw: c.keywords || [], rulings: null, prints: {}
  };
}
function makePrint(p) {
  return { name: faceList(p).map(f => f.printed_name || f.name).join(' // '), set: p.set, uri: (p.scryfall_uri || '').split('?')[0],
    faces: faceList(p).map(f => ({ name: f.printed_name || f.name, type: f.printed_type_line || f.type_line, text: f.printed_text || f.oracle_text || '', img: img(f, p, 'normal'), sm: img(f, p, 'small') })) };
}
/* cards whose name is ambiguous (suffixed slug, mostly Un-cards) are cached and fetched by their first printing */
function cardKey(i) { return IDX.slugs[i] ? 'slug:' + IDX.slugs[i] : IDX.cards[i][0].toLowerCase(); }
function cardPath(i) {
  const x = IDX.slugs[i]; if (!x) return null;
  const base = RB.slug(IDX.cards[i][0]), rest = base ? x.slice(base.length + 1) : x, j = rest.indexOf('-');
  return '/cards/' + rest.slice(0, j) + '/' + rest.slice(j + 1);
}
async function getCard(name, key, path) {
  const k = key || name.toLowerCase();
  if (cache[k]) return cache[k];
  if (!navigator.onLine) return null;
  const r = await sf(path || '/cards/named?exact=' + enc(name));
  if (!r.ok) return null;
  const c = makeCard(await r.json());
  if (key) cache[k] = c; else { cache[c.name.toLowerCase()] = c; if (c.name.toLowerCase() !== k) cache[k] = c; }
  saveCache(); return c;
}
async function getPrint(c, l) {         // resolves true if a print was stored
  if (l === 'en' || c.prints[l] !== undefined || !navigator.onLine || !once('print:' + c.oid + ':' + l)) return false;
  try {
    const r = await sf(`/cards/search?unique=prints&order=released&dir=desc&q=${enc('oracleid:' + c.oid + ' lang:' + l)}`);
    if (r.ok || r.status === 404) { c.prints[l] = r.ok ? makePrint((await r.json()).data[0]) : 0; saveCache(); return true; }
  } catch (e) { }
  return false;
}
/* rulings: Scryfall's API, each with its source – 'wotc' (official, as on Gatherer) or 'scryfall' (Scryfall's own notes) */
/* Network state lives in memory only (never in the cached card objects): one attempt per card and session.
   A marker that got saved to localStorage mid-request once made getRulings resolve instantly forever ->
   endless render loop that froze the tab. */
const tried = new Set();
const once = key => { if (tried.has(key)) return false; tried.add(key); return true; };
const rulingsStale = c => !c.rulings || c.rulings.some(r => !r.s);     // cached before sources were kept
const needRulings = c => c && rulingsStale(c) && navigator.onLine && !tried.has('rul:' + c.id);
async function getRulings(c) {          // resolves true if the rulings changed
  if (!rulingsStale(c) || !navigator.onLine || !once('rul:' + c.id)) return false;
  try { const r = await sf(`/cards/${c.id}/rulings`); if (r.ok) { c.rulings = (await r.json()).data.map(x => ({ d: x.published_at, t: x.comment, s: x.source })); saveCache(); return true; } } catch (e) { }
  return false;
}
function rulingHTML(r, who) {
  const off = r.s !== 'scryfall';
  return `<div class="ruling"><small>${who ? esc(who) + ' · ' : ''}${esc(r.d)} · <span class="src${off ? '' : ' sf'}">${off ? t('rul.wotc') : t('rul.scryfall')}</span></small><span lang="en">${L(r.t)}</span></div>`;
}
const rulingsFoot = () => `<p class="note">${t('rul.foot')}</p>`;
function prefetchImages(urls) {
  if (!window.caches) return;
  (async () => { const ch = await caches.open('rb-img'); for (const u of [...new Set(urls.filter(Boolean))]) { try { if (!(await ch.match(u))) { const r = await fetch(u, { mode: 'cors' }); if (r.ok) await ch.put(u, r); } } catch (e) { } await sleep(30); } })();
}

/* ---------- links ---------- */
let SLUG2I = null, I2SLUG = null, KWSLUG = null, GLSLUG = null;
const ASCII = /^[\x20-\x7e]*$/;
function buildRuleSlugs() {     // keywords + glossary: available as soon as the rulebook has loaded
  KWSLUG = new Map(Object.keys(R.keywords).concat(ABILITY_WORDS).map(k => [RB.slug(k), k]));
  GLSLUG = new Map(Object.keys(R.glossary).map(g => [RB.slug(g), g]));
}
function buildSlugs(base) {
  // plain-ASCII names: slug === normalised name with '-' for ' ' (checked in test.js), so no second pass over the text
  base = base || IDX.cards.map((c, i) => ASCII.test(c[0]) ? IDX.n[i].replace(/ /g, '-') : RB.slug(c[0]));
  I2SLUG = base.map((b, i) => IDX.slugs[i] || b);
  SLUG2I = new Map();
  I2SLUG.forEach((x, i) => { if (!SLUG2I.has(x)) SLUG2I.set(x, i); });
  base.forEach((b, i) => { if (b && !SLUG2I.has(b)) SLUG2I.set(b, i); });   // plain slug of an all-joke group -> first
  buildRuleSlugs();
}
const slugMode = () => LINKS === 'slug' && I2SLUG;
const ruleSlugMode = () => LINKS === 'slug' && KWSLUG;
function cardParam(en) {        // EN name or index row
  if (typeof en === 'number') return slugMode() ? I2SLUG[en] : enc(IDX.cards[en][0]);
  const i = slugMode() ? cardIdx(en) : null; return i != null ? I2SLUG[i] : enc(en);
}
function kwParam(k) { return ruleSlugMode() && KWSLUG.get(RB.slug(k)) === k ? RB.slug(k) : enc(k); }
function glParam(g) { return ruleSlugMode() && GLSLUG.get(RB.slug(g)) === g ? RB.slug(g) : enc(g); }
const cardHref = (en, lang) => '/card/' + cardParam(en) + (lang ? '/' + lang : '');
const kwHref = k => '/kw/' + kwParam(k);
const glHref = g => '/gl/' + glParam(g);
function idParam(id) {          // thing id ('card:Lava Axe') -> URL segment
  if (!slugMode() && !ruleSlugMode()) return enc(id);
  const [ty, ...r] = id.split(':'), v = r.join(':');
  return ty + ':' + (ty === 'card' ? cardParam(v) : ty === 'kw' ? kwParam(v) : enc(v));
}
const xHref = (a, b) => '/x/' + [a, b].filter(Boolean).map(idParam).join('/');
function resolveCard(p) { if (SLUG2I && SLUG2I.has(p)) return IDX.cards[SLUG2I.get(p)][0]; return p; }
function resolveKw(p) { return (KWSLUG && (KWSLUG.get(p) || KWSLUG.get(RB.slug(p)))) || p; }
function resolveGl(p) { return (GLSLUG && (GLSLUG.get(p) || GLSLUG.get(RB.slug(p)))) || p; }
function resolveId(id) {
  if (!id) return null;
  const [ty, ...r] = id.split(':'), v = r.join(':');
  return ty + ':' + (ty === 'card' ? resolveCard(v) : ty === 'kw' ? resolveKw(v) : v);
}
function canonical(r) {         // preferred hash for the current scheme (old links get rewritten in place)
  if (r.p === 'card' && r.name) return cardHref(r.ci != null ? r.ci : r.name, r.lang);
  if (r.p === 'kw' && r.k) return kwHref(r.k);
  if (r.p === 'gl' && r.g) return glHref(r.g);
  if (r.p === 'x' && (r.a || r.b)) return xHref(r.a, r.b);
  return null;
}

/* ---------- routing ---------- */
let route = { p: 'home' };
/* route names are English; the German ones from v2.x still work and get rewritten */
const ALIAS = { suche: 'search', regeln: 'rules', themen: 'topics', einstellungen: 'settings' };
function aliasFix(h) {
  const m = /^#?\/([^/]+)(.*)$/.exec(h || ''); if (!m || !ALIAS[m[1]]) return null;
  return '/' + ALIAS[m[1]] + m[2].replace(/^\/glossar(?=$|\/)/, '/glossary').replace(/^(\/[^/]+)\/(regeln|karten)$/, (x, id, tb) => id + '/' + (tb === 'regeln' ? 'rules' : 'cards'));
}
function parse(h) {
  const s = h.replace(/^#?\/?/, '').split('/').map(x => { try { return decodeURIComponent(x); } catch (e) { return x; } });
  const p = ALIAS[s[0]] || s[0] || 'home';
  switch (p) {
    case 'search': return { p: 'search', q: s.slice(1).join('/') };
    case 'card': return { p: 'card', name: resolveCard(s[1]), ci: SLUG2I && SLUG2I.has(s[1]) ? SLUG2I.get(s[1]) : null, lang: s[2] || null };
    case 'kw': return { p: 'kw', k: resolveKw(s.slice(1).join('/')) };
    case 'rule': return { p: 'rule', n: s[1] };
    case 'gl': return { p: 'gl', g: resolveGl(s.slice(1).join('/')) };
    case 'x': return { p: 'x', a: resolveId(s[1]), b: resolveId(s[2]) };
    case 'rules': return { p: 'book', ch: s[1] === 'glossar' ? 'glossary' : s[1] || null, focus: s[2] || null };
    case 'topic': return { p: 'topic', id: s[1] };
    case 'topics': return { p: 'topics' };
    case 'deck': return { p: 'deck', id: s[1], tab: { regeln: 'rules', karten: 'cards' }[s[2]] || s[2] || 'rules' };
    case 'settings': return { p: 'settings' };
    case 'keywords': case 'decks': case 'import': return { p };
    default: return { p: 'home' };
  }
}
/* Real paths (/kw/ward), History API. The Cloudflare Worker answers every such path with the app shell
   (plus title/description for search engines); old #/ links are rewritten on load. */
const here = () => location.pathname;
function go(path, replace) {
  loopStopped = false; renderTimes = []; delete document.documentElement.dataset.ssr; searchTyped = false;
  if (path.startsWith('#')) path = path.slice(1);
  if (!path.startsWith('/')) path = '/' + path;
  if (here() === path) return render();
  history[replace ? 'replaceState' : 'pushState'](null, '', path);
  closePop(); render(); window.scrollTo(0, 0);
}
if (location.hash.startsWith('#/')) history.replaceState(null, '', location.hash.slice(1));
window.addEventListener('popstate', () => { delete document.documentElement.dataset.ssr; searchTyped = true; closePop(); render(); });   // back to a search never jumps forward again

/* ---------- popover (5etools-style quick look) ---------- */
function openPop(id) {
  const [ty, ...rest] = id.split(':'), v = rest.join(':');
  let h = '', open = '';
  if (ty === 'kw') {
    const kw = R.keywords[v], rem = REM[v] || {}, l = settings.lang;
    const local = kwName(v, l);
    h = `<div class="kicker">${kw ? kindLabel(kw) + ' · ' + kw.sec : RB.isAbilityWord(v) ? t('kind.aw') : t('kind.kw')}</div><h3>${esc(v)}${local ? ` <span class="sub">· ${esc(local)}</span>` : ''}</h3>` +
      (rem[l] && l !== 'en' ? remHTML(rem[l], l, 'kw:' + v) : '') + (rem.en ? remHTML(rem.en, 'en', 'kw:' + v) : '') +
      (!(rem.en && rem.en.text) && kw ? ruleHTML(RB.section(kw.sec)[1] || kw.sec) : '') + (!kw && RB.isAbilityWord(v) ? `<p class="hint">${t('aw.noRule')}</p>` : '');
    open = kwHref(v);
  } else if (ty === 'gl') {
    h = `<div class="kicker">${t('glossary')}</div><h3>${esc(v)}</h3><div class="rule" lang="en">${L(R.glossary[v] || '', { self: id }).replace(/\n/g, '<br>')}</div>`;
    open = glHref(v);
  } else if (ty === 'rule') {
    if (!R.rules[v]) return;
    h = `<div class="kicker">${t('rule')}</div>` + ruleHTML(v);
    open = '/rule/' + v;
  } else if (ty === 'card') { return go(cardHref(v)); }
  const pc = $('.pop-card');
  pc.innerHTML = h + `<div class="actions"><a class="btn primary" href="${open}">${t('open')}</a><a class="btn" href="${xHref(id)}">⇄ ${t('compare')}</a></div>`;
  $('#pop').hidden = false; pc.scrollTop = 0;
}
function closePop() { $('#pop').hidden = true; }
function remHTML(x, l, self) {
  if (!x || !x.text) return '';
  return `<div class="rem" lang="${l}"><span class="lang">${SHORT[l]}</span>${L(x.text, { self })}<small>${t('reminder')} · ${esc(x.card)} (${esc((x.set || '').toUpperCase())}, ${esc((x.date || '').slice(0, 4))})</small></div>`;
}

/* ---------- pages ---------- */
/* ---------- home: search-first hero over the card of the day, then everything to browse ---------- */
let COTD_POOL = null;
function cardOfDay() {
  const day = new Date().toISOString().slice(0, 10), st = LS.get('cotd', null);
  if (st && st.date === day) { if (navigator.onLine && (!st.art || (settings.lang !== 'en' && !(st.loc || {}).hasOwnProperty(settings.lang)))) fetchCotd(st); return cotdView(st); }
  if (!COTD_POOL) COTD_POOL = IDX.cards.map((c, i) => i).filter(i => { const c = IDX.cards[i]; return !c[5] && !/\bLand\b|Token|Basic/.test(c[1]) && c[3].length >= 1 && (IDX.cx[i] || []).length >= 4; });
  let h = 2166136261; for (const ch of day) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  const i = COTD_POOL[(h >>> 0) % COTD_POOL.length], o = { date: day, i, name: IDX.cards[i][0], slug: I2SLUG && I2SLUG[i], type: IDX.cards[i][1], mana: IDX.cards[i][2], kws: IDX.cards[i][3].map(x => IDX.kw[x]) };
  LS.set('cotd', o); if (navigator.onLine) fetchCotd(o);
  return cotdView(o);
}
/* Before the card index has loaded: today's card as the Worker put it into the page (<meta name="rb-cotd">), else
   from the last visit. Stored like cardOfDay() stores it, so the later full render shows the very same card. */
function earlyCotd() {
  const day = new Date().toISOString().slice(0, 10), st0 = LS.get('cotd', null), st = st0 && st0.date === day ? st0 : null;
  if (st && st.slug && st.art && st.type) return st;
  let meta = null;
  try { const m = document.querySelector('meta[name="rb-cotd"]'); meta = m && JSON.parse(m.content); } catch (e) { }
  if (meta && meta.date === day && (!st || st.name === meta.name)) {     // older entries lack slug/type: complete them
    const o = Object.assign({}, meta, st || {}, { slug: meta.slug, type: meta.type, mana: meta.mana, kws: meta.kws });
    if (!o.art) o.art = meta.art; if (!o.img) o.img = meta.img;
    LS.set('cotd', o); return o;
  }
  return st;
}
/* the card of the day in the card language: image, art and artist of the newest print in that language, if one exists */
function cotdView(o) { const x = settings.lang !== 'en' && o.loc && o.loc[settings.lang]; return x ? Object.assign({}, o, x) : o; }
async function fetchCotd(o) {
  const l = settings.lang;
  if (!once('cotd:' + o.date + ':' + l)) return;
  const pick = c => { const f = faceList(c)[0]; return { art: img(f, c, 'art_crop'), img: img(f, c, 'normal'), artist: c.artist || f.artist || '', pname: c.printed_name || f.printed_name || null }; };
  try {
    let oid = o.oid;
    if (!o.art) {
      const r = await sf('/cards/named?exact=' + enc(o.name)); if (!r.ok) return;
      const c = await r.json(); oid = c.oracle_id; Object.assign(o, pick(c), { oid });
    }
    if (l !== 'en' && oid && !(o.loc || {}).hasOwnProperty(l)) {
      const r = await sf(`/cards/search?unique=prints&order=released&dir=desc&q=${enc('oracleid:' + oid + ' lang:' + l)}`);
      if (r.ok || r.status === 404) { o.loc = o.loc || {}; o.loc[l] = r.ok ? pick((await r.json()).data[0]) : 0; }
    }
    const v = cotdView(o);
    LS.set('cotd', o); prefetchImages([v.art, v.img]);
    if (route.p === 'home') scheduleRender();
  } catch (e) { }
}
function pHome() {
  // Before the data has loaded, the hero (brand, search, examples) renders on its own – it is the largest element on
  // the page, so drawing it early is what makes the first visit feel fast (Lighthouse LCP). Card of the day: from cache.
  // Home never waits for the card index (35k cards): popular keywords come from data/popular.json, today's card
  // from the Worker. The index loads only when a page needs it (card, search, interaction …).
  const ready = !!R, st = IDX ? null : earlyCotd();
  if (st && navigator.onLine && settings.lang !== 'en' && !(st.loc || {}).hasOwnProperty(settings.lang)) fetchCotd(st);   // German etc. print
  const cd = IDX ? cardOfDay() : (st ? cotdView(st) : {});
  const ci = !IDX ? null : cd.i != null && IDX.cards[cd.i] && IDX.cards[cd.i][0] === cd.name ? cd.i : cardIdx(cd.name);
  const cardLink = ci != null ? cardHref(ci) : cd.slug ? '/card/' + cd.slug : null, cardName = ci != null ? locName(ci, settings.lang) : (cd.pname || cd.name);
  const ex = settings.ui === 'de' ? 'questentier' : 'questing beast';   // a card with unexplained keywords, rulings and many rules
  const tries = [[ex, '/search/' + enc(ex)],
    ['deathtouch + trample', xHref('kw:Deathtouch', 'kw:Trample')], ['702.19b', '/rule/702.19b'], ['kw:ward', '/search/' + enc('kw:ward')], ['command zone', '/search/' + enc('command zone')]];
  const hero = `<section class="hero theme-dark"${cd.art ? ` style="--art:url('${esc(cd.art)}')"` : ''}>
    <div class="hero-in${cd.img && cardLink ? ' withcard' : ''}"><div class="hero-main">
      <p class="game">Magic: The Gathering</p>
      <h1 class="brand"><span class="mark">§</span>${t('app')}</h1>
      <p class="tag">${t('home.tag')}</p>
      <div class="hsearch"><input id="hq" type="search" placeholder="${esc(t('searchPh'))}" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search" aria-label="${esc(t('searchPh'))}"><kbd class="qkey">/</kbd></div>
      <p class="tries">${t('home.try')} ${tries.map(([q, h]) => `<a href="${h}">${esc(q)}</a>`).join('')}</p>
      <p class="unoff">${t('home.unofficial')}</p>
      ${recent.length && R ? `<div class="hrecent"><span>${t('home.recent')}</span>${recent.slice(0, 5).map(id => { let lb; try { lb = recentLabel(id).label; } catch (e) { return ''; } return `<a class="chip sm" href="${esc(id)}">${esc(lb)}</a>`; }).join('')}</div>` : ''}
    </div>${cd.img && cardLink ? `<a class="hcard" href="${cardLink}" aria-label="${esc(t('home.cotd'))}: ${esc(cardName)}"><img src="${esc(cd.img)}" alt="" width="488" height="680" loading="eager"><span>${t('home.cotd')}</span></a>` : ''}</div>
    ${cd.art && cardLink ? `<a class="credit" href="${cardLink}">${t('home.art', { artist: esc(cd.artist), card: esc(cardName) })}</a>` : ''}
  </section>`;
  if (!ready) return hero;
  const chapters = Object.entries(R.sections);
  const groups = CG.filter(g => g !== 'type');
  const kws = POPULAR.slice(0, 14);
  const nRules = R.order.length;
  const cKw = ci != null ? rowKws(ci) : { own: [], ment: [] }, cCx = ci != null ? cardConcepts(ci).filter(id => RBC.get(id).g !== 'type') : [];
  return hero + `
  <section class="browse">
    <div class="bcol">
      <a class="bh" href="/rules"><b>${t('home.book')}</b><span>${t('home.rulesSub', { n: num(nRules), date: esc(R.effective) })}</span></a>
      <ol class="chap" lang="en">${chapters.map(([sn, name]) => `<li><a href="/rules/${sn}00"><span class="no">${sn}</span>${esc(name)}</a></li>`).join('')}
        <li><a href="/rules/glossary"><span class="no">A–Z</span>${t('glossary')} <span class="dim">${t('b.terms', { n: num(Object.keys(R.glossary).length) })}</span></a></li></ol>
    </div>
    <div class="bstack">
      <div class="bcol">
        <a class="bh" href="/keywords"><b>${t('home.kw')}</b><span>${t('home.kwSub', { n: Object.keys(R.keywords).length, aw: ABILITY_WORDS.length || awFromRules().length })}</span></a>
        <div class="bchips">${kws.map(k => `<a class="chip sm" href="${kwHref(k)}">${esc(kwLabel(k))}</a>`).join('')}<a class="chip sm more2" href="/keywords">${t('home.all')} →</a></div>
      </div>
      <div class="bcol">
        <a class="bh" href="/topics"><b>${t('home.topics')}</b><span>${t('home.topicsSub')}</span></a>
        <div class="bchips">${groups.map(g => RBC.list.filter(c => c.g === g).slice(0, 2).map(c => `<a class="chip sm" href="${topicHref(c.id)}">${esc(cName(c.id))}</a>`).join('')).join('')}<a class="chip sm more2" href="/topics">${t('home.all')} →</a></div>
      </div>
      <div class="bcol bduo">
        <a class="bh" href="/x"><b>${t('home.x')}</b><span>${t('home.xSub')}</span></a>
        <a class="bh" href="${decks.length ? '/decks' : '/import'}"><b>${t('home.decks')}</b><span>${decks.length ? t('home.decksSaved', { n: decks.length }) : t('home.decksNone')}</span></a>
      </div>
    </div>
  </section>` +
    (ci == null && cardLink ? `<section class="cotd"><h2>${t('home.cotd')}</h2><a class="cotd-card" href="${cardLink}">${cd.img ? `<img src="${esc(cd.img)}" alt="" width="488" height="680" loading="lazy">` : `<div class="cotd-ph">§</div>`}
      <div class="cotd-txt"><b>${esc(cardName)}</b> ${mana(cd.mana || '')}${cd.type ? `<span class="sub">${esc(cd.type)}</span>` : ''}
      ${(cd.kws || []).length ? `<span class="chips">${cd.kws.slice(0, 6).map(k => `<span class="chip sm">${esc(kwLabel(k))}</span>`).join('')}</span>` : ''}
      <span class="go">${t('home.cotdGo')} →</span></div></a></section>` : '') +
    (ci != null ? `<section class="cotd"><h2>${t('home.cotd')}</h2><a class="cotd-card" href="${cardHref(ci)}">${cd.img ? `<img src="${esc(cd.img)}" alt="" width="488" height="680" loading="lazy">` : `<div class="cotd-ph">§</div>`}
      <div class="cotd-txt"><b>${esc(locName(ci, settings.lang))}</b> ${mana(IDX.cards[ci][2])}<span class="sub">${esc(IDX.cards[ci][1])}</span>
      <span class="chips">${cKw.own.concat(cKw.ment).slice(0, 6).map(k => `<span class="chip sm">${esc(kwLabel(k))}</span>`).join('')}${cCx.slice(0, 5).map(id => `<span class="chip sm m">${esc(cName(id))}</span>`).join('')}</span>
      <span class="go">${t('home.cotdGo')} →</span></div></a></section>` : '') +
    `<div class="support"><p>${t('coffee.home')}</p>${coffeeBtn()}</div>` +
    `<p class="foot">${t('home.foot', { date: esc(R.effective) })} ${t('version', { v: VERSION })} · <a href="/settings">${t('settings')}</a> · <a href="${REPO}" target="_blank" rel="noopener">GitHub</a></p>`;
}

/* --- search --- */
function kwSearch(q, limit) {
  const nq = RB.norm(q); if (!nq) return [];
  const out = [];
  const all = Object.keys(R.keywords).concat(ABILITY_WORDS);
  all.forEach(k => {
    let best = -1, via = null;
    const s = (nm, lang) => { const x = RB.norm(nm); const sc = x === nq ? 0 : x.startsWith(nq) ? 1 : x.includes(nq) ? 2 : -1; if (sc >= 0 && (best < 0 || sc < best)) { best = sc; via = lang; } };
    s(k, 'en');
    Object.keys(REM[k] || {}).forEach(l => { if (REM[k][l].name && (settings.search.includes(l) || l === settings.lang)) s(REM[k][l].name, l); });
    if (best >= 0) out.push({ k, s: best, via });
  });
  return out.sort((a, b) => a.s - b.s || a.k.length - b.k.length).slice(0, limit);
}
let RS = {};
function ruleSearch(lc) {
  if (RS[lc]) return RS[lc];
  const words = lc.split(/\s+/).filter(w => w.length >= 3), hits = [];
  R.order.forEach((n, i) => {
    const tx = R.rules[n].toLowerCase(), phrase = tx.includes(lc), all = words.length > 1 && words.every(w => tx.includes(w));
    if (!phrase && !all) return;
    const head = (R.titles[n.slice(0, 3)] || '').toLowerCase();
    let s = (phrase ? 3 : 1) + (tx.split(lc).length - 1);
    if (words.some(w => head.startsWith(w.slice(0, 5)))) s += 3;
    if (/^\d{3}\.\d+$/.test(n)) s += 1;
    if (n[0] === '8' || n[0] === '9') s -= 1;
    hits.push([s, n, i]);
  });
  hits.sort((a, b) => b[0] - a[0] || a[2] - b[2]);
  if (Object.keys(RS).length > 40) RS = {};
  return (RS[lc] = hits.map(h => h[1]));
}
function snippet(tx, lc) { tx = tx.split('\n')[0]; const i = Math.max(0, tx.toLowerCase().indexOf(lc)); const a = Math.max(0, i - 40); return (a ? '… ' : '') + tx.slice(a, a + 140) + (tx.length > a + 140 ? ' …' : ''); }
function cardRow(i, viaLang, viaName) {
  const c = IDX.cards[i], l = settings.lang, ln = locName(i, l);
  const foreign = viaLang && viaLang !== 'en' && viaLang !== l;
  const title = foreign ? viaName : ln;
  const sub = (title !== c[0] ? c[0] + ' · ' : '') + c[1];
  return `<a class="item" href="${cardHref(i)}"><span class="main"><span class="t">${esc(title)}${foreign ? `<span class="badge">${SHORT[viaLang]}</span>` : ''}</span><span class="s">${esc(sub)}</span></span><span class="r">${mana(c[2])}</span></a>`;
}
function kwRow(k, via) {
  const kw = R.keywords[k], local = kwName(k, via && via !== 'en' ? via : settings.lang);
  return `<a class="item" href="${kwHref(k)}"><span class="main"><span class="t">${esc(k)}${local && local.toLowerCase() !== k.toLowerCase() ? ` <span class="alt">· ${esc(local)}</span>` : ''}</span><span class="s">${kw ? kw.sec + ' · ' + kindLabel(kw) : t('kind.aw')}</span></span><span class="r">›</span></a>`;
}
function resolveThing(q) {     // free text -> thing id (kw:/card:/rule:)
  const s = q.trim(); if (!s) return null;
  if (/^\d{3}(\.\d+[a-z]?)?$/.test(s) && R.rules[s]) return 'rule:' + s;
  const k = kwSearch(s, 1)[0]; if (k && k.s <= 1) return 'kw:' + k.k;
  const c = RB.searchCards(IDX, s, 1)[0]; if (c) return 'card:' + IDX.cards[c.i][0];
  return k ? 'kw:' + k.k : null;
}
function thingLabel(id) {
  if (!id) return '';
  const [ty, ...r] = id.split(':'), v = r.join(':');
  if (ty === 'card') { const i = cardIdx(v); return i != null ? locName(i, settings.lang) : v; }
  if (ty === 'rule') return t('ruleN', { n: v });
  return ty === 'kw' ? kwLabel(v) : v;
}
function pSearch() {
  const raw = route.q || '', pq = RB.parseQuery(raw), q = pq.q || '';
  let h = '';
  if (pq.pair) {
    const a = resolveThing(pq.pair[0]), b = resolveThing(pq.pair[1]);
    if (a && b) h += `<a class="btn primary block" href="${xHref(a, b)}">${t('s.pairBtn', { a: esc(thingLabel(a)), b: esc(thingLabel(b)) })} ›</a>`;
    else h += `<p class="hint">${t('s.pairHint', { ex: '<span class="kbd">deathtouch + indestructible</span>' })}</p>`;
    return h;
  }
  if (q.length < 1) return `<p class="hint">${t('s.type')}</p>`;
  const lc = q.toLowerCase(), f = pq.f;
  if (!f && /^\d{3}(\.\d+[a-z]?)?$/.test(lc) && R.rules[lc]) h += `<h2>${t('rule')}</h2><div class="list"><a class="item" href="/rule/${lc}"><span class="main"><span class="t">${lc} ${esc(heading(lc))}</span><span class="s">${esc(R.rules[lc].slice(0, 120))}</span></span></a></div>`;
  if (!f || f === 'kw') { const ks = kwSearch(q, f ? 40 : 6); if (ks.length) h += `<h2>${t('keywords')}</h2><div class="list">${ks.map(x => kwRow(x.k, x.via)).join('')}</div>`; }
  if (!f) { const ts = topicSearch(q, 5); if (ts.length) h += `<h2>${t('s.topics')}</h2><div class="list">${ts.map(c => topicRow(c.id)).join('')}</div>`; }
  if (!f || f === 't') {
    let cs;
    if (f === 't') { const ty = q.toLowerCase(); cs = []; for (let i = 0; i < IDX.cards.length && cs.length < 60; i++) if (IDX.cards[i][1].toLowerCase().includes(ty)) cs.push({ i }); }
    else cs = RB.searchCards(IDX, q, 40);
    const cnt = cs.length >= 40 ? '40+' : cs.length;
    if (cs.length) h += `<h2>${t('cards')} <span class="n">${cnt}</span></h2><div class="list">${cs.slice(0, route.more ? 40 : 10).map(x => cardRow(x.i, x.lang, x.name)).join('')}${cs.length > 10 && !route.more ? `<button class="more" data-act="more">${t('s.all', { n: cnt })}</button>` : ''}</div>`;
  }
  if ((!f || f === 'r') && q.length >= 3) {
    const rs = ruleSearch(lc);
    if (rs.length) h += `<h2>${t('s.inRules')} <span class="n">${rs.length}</span></h2><div class="list" lang="en">${rs.slice(0, f ? 30 : 6).map(n => `<a class="item" href="/rule/${n}"><span class="main"><span class="t">${n} ${esc(heading(n))}</span><span class="s">${esc(snippet(R.rules[n], lc))}</span></span></a>`).join('')}</div>`;
  }
  if ((!f || f === 'g') && q.length >= 3) {
    const gs = Object.keys(R.glossary).filter(g => g.toLowerCase().includes(lc) || lc.split(' ').includes(g.toLowerCase())).slice(0, f ? 40 : 5);
    if (gs.length) h += `<h2>${t('glossary')}</h2><div class="list" lang="en">${gs.map(g => `<a class="item" href="${glHref(g)}"><span class="main"><span class="t">${esc(g)}</span><span class="s">${esc(R.glossary[g].split('\n')[0])}</span></span></a>`).join('')}</div>`;
  }
  return h || notFoundHTML(q, 's.none');
}
function heading(n) {
  const top = n.slice(0, 3), mid = (n.match(/^\d{3}\.\d+/) || [])[0];
  const tt = mid && R.rules[mid] && R.rules[mid].length < 45 && !/\.$/.test(R.rules[mid]) ? R.rules[mid] : '';
  return '· ' + (R.titles[top] || '') + (tt && tt !== R.titles[top] ? ' › ' + tt : '');
}

/* --- card --- */
const TYPE_RULES = [['Equipment', '301.5'], ['Vehicle', '301.7'], ['Fortification', '301.6'], ['Aura', '303.4'], ['Saga', '715'], ['Class', '717'], ['Case', '720'], ['Room', '709.5'], ['Siege', '310.11'],
  ['Artifact', '301'], ['Creature', '302'], ['Enchantment', '303'], ['Instant', '304'], ['Land', '305'], ['Planeswalker', '306'], ['Sorcery', '307'], ['Kindred', '308'], ['Battle', '310'], ['Legendary', '205.4d']];
function typeRules(typeLine) { return TYPE_RULES.filter(([ty, n]) => new RegExp('\\b' + ty + '\\b').test(typeLine) && R.rules[n]); }
function pCard() {
  const name = route.name, i = route.ci != null ? route.ci : cardIdx(name);
  const ck = i != null ? cardKey(i) : (name || '').toLowerCase(), c = cache[ck];
  const l = route.lang || settings.lang;
  if (i == null && !c) { loadCardThenRender(name); return tried.has('card:' + name) && !loading.has(name) ? notFoundHTML(name, navigator.onLine ? 'c.notFound' : 'c.offline') : `<p class="empty"><span class="spin"></span>${t('c.loading')}</p>`; }
  const row = i != null ? IDX.cards[i] : null, en = row ? row[0] : c.name;
  const p = c && l !== 'en' ? c.prints[l] : null;
  if (!c) loadCardThenRender(en, i != null && IDX.slugs[i] ? ck : null, i != null ? cardPath(i) : null);
  else if (l !== 'en' && p === undefined) getPrint(c, l).then(ch => ch && isRoute('card', name) && scheduleRender());
  if (needRulings(c)) getRulings(c).then(ch => ch && isRoute('card', name) && scheduleRender());
  const locN = p ? p.name : (i != null ? locName(i, l) : en);
  pushRecent(cardHref(en));
  const kws = row ? rowKws(i) : { own: (c.kw || []).map(k => RB.crName(k) || k), ment: [] };
  const avail = ['en'].concat(row ? Object.keys(IDX.raw).filter(x => IDX.raw[x][i]) : []).concat(c ? Object.keys(c.prints).filter(x => c.prints[x]) : []);
  const langs = [...new Set(['en', l].concat(avail))];
  const showOracle = l === 'en' || route.oracle || (c && p === 0);
  const faces = c ? (showOracle || !p ? c.faces.map(f => ({ name: f.name, type: f.type, text: f.oracle, img: f.img })) : p.faces) : null;
  const image = c ? ((p && p.faces[0].img) || c.faces[0].img) : null;
  const scry = (p && p.uri) || (c && c.uri) || scryfallSearch('!"' + en + '"');
  const img2 = c && c.faces.length > 1 && c.faces[1].img && c.faces[1].img !== c.faces[0].img ? ((p && p.faces[1] && p.faces[1].img) || c.faces[1].img) : null;
  const tline = (p && !showOracle && p.faces.map(f => f.type).filter(Boolean).join(' // ')) || (row ? row[1] : c.faces.map(f => f.type).join(' // '));
  return `<div class="cardhead"><div class="cimgs">${image ? `<button class="cimgbtn" data-act="zoom" aria-label="${esc(t('c.zoom'))}"><img class="cardimg" src="${esc(image)}" alt="">${img2 ? `<img class="cardimg" src="${esc(img2)}" alt="">` : ''}</button>` : ''}</div><div class="chead">
    <div class="kicker">${t('card')}</div><h1>${esc(locN)} ${mana(row ? row[2] : c.faces[0].mana)}</h1>
    <p class="sub">${locN !== en ? esc(en) + ' · ' : ''}${esc(tline)}</p></div><div class="cbody">
    <div class="langs">${langs.map(x => `<a class="chip${x === l ? ' on' : ''}" href="${cardHref(en, x)}" data-replace="1">${SHORT[x]}</a>`).join('')}</div>
    ${c ? (l !== 'en' && p ? `<div class="seg"><button data-act="txt" data-v="0" class="${!showOracle ? 'on' : ''}">${t('c.printed', { lang: esc(LANGS[l]) })}</button><button data-act="txt" data-v="1" class="${showOracle ? 'on' : ''}">${t('c.oracle')}</button></div>` : (l !== 'en' && p === 0 ? `<p class="hint">${t('c.noPrint', { lang: esc(LANGS[l]) })}</p>` : ''))
      + faces.map((f, j) => `<div class="ctext" lang="${showOracle ? 'en' : l}"><span class="tl">${faces.length > 1 ? esc(f.name) + ' · ' : ''}${esc(f.type || '')}</span>${L(f.text, { once: false }) || `<i>${t('c.noText')}</i>`}${c.faces[j] && c.faces[j].pt ? `<span class="pt">${esc(c.faces[j].pt)}</span>` : ''}</div>`).join('')
      : `<p class="hint">${navigator.onLine ? `<span class="spin"></span>${t('c.textLoading')}` : t('c.textOffline')}</p>`}
  </div></div>` +
    (kws.own.length || kws.ment.length ? `<h2>${t('keywords')}</h2><div class="list">${kws.own.map(k => kwLine(k, false)).join('')}${kws.ment.map(k => kwLine(k, true)).join('')}</div>` : '') +
    conceptList(cardConcepts(i, c), t('c.rules')) +
    `<div class="actions"><a class="btn" href="${xHref('card:' + en)}">⇄ ${t('compare')}</a><button class="btn" data-act="addtomenu" data-en="${esc(en)}" data-label="${esc(locN)}">＋ ${t('d.addBtn')}</button><button class="btn" data-act="share">${t('share')}</button></div>
    <a class="item ext" href="${esc(scry)}" target="_blank" rel="noopener"><span class="main"><span class="t">${t('c.scryfall')} ↗</span><span class="s">${t('c.scryfallHint')}</span></span></a>` +
    `<h2>${t('rulings')}</h2>` + (c && c.rulings ? (c.rulings.length ? `<div class="list rulings">${c.rulings.map(r => rulingHTML(r)).join('')}</div>${rulingsFoot()}` : `<p class="hint">${t('c.noRulings')}</p>`) : `<p class="hint">${navigator.onLine ? `<span class="spin"></span>${t('loading')}` : t('offlineNA')}</p>`) +
    decksWith(en);
}
function lev(a, b, max) {             // edit distance, gives up above max
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]; let best = i;
    for (let j = 1; j <= b.length; j++) { cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); if (cur[j] < best) best = cur[j]; }
    if (best > max) return max + 1; prev = cur;
  }
  return prev[b.length];
}
function fuzzyCards(q, n) {           // typo tolerance for empty results: card names (EN + card language) within a few edits
  const nq = RB.norm(q), max = nq.length < 7 ? 1 : nq.length < 12 ? 2 : 3, hits = [];
  const ls = ['en'].concat(settings.lang !== 'en' && IDX.raw[settings.lang] ? [settings.lang] : []);
  IDX.cards.forEach((c, i) => ls.forEach(l => {
    const nm = l === 'en' ? c[0] : IDX.raw[l][i]; if (!nm) return;
    const x = RB.norm(nm), d = lev(nq, x.length > nq.length + max ? x.slice(0, nq.length) : x, max);
    if (d <= max) hits.push({ i, d: d + (x.length > nq.length + max ? 0.5 : 0), lang: l, name: nm });
  }));
  const seen = new Set();
  return hits.sort((a, b) => a.d - b.d).filter(h => !seen.has(h.i) && seen.add(h.i)).slice(0, n);
}
function notFoundHTML(q, key) {        // empty / error state with a way forward
  const qq = String(q || '').replace(/-/g, ' '), ks = qq ? kwSearch(qq, 3) : [];
  let cs = qq ? RB.searchCards(IDX, qq, 6) : [];
  if (!cs.length && qq.length >= 4) cs = fuzzyCards(qq, 6);
  return `<p class="empty">${t(key, { q: esc(qq) })}</p>` +
    (cs.length || ks.length ? `<h2>${t('s.didYouMean')}</h2><div class="list">${ks.map(x => kwRow(x.k, x.via)).join('')}${cs.map(x => cardRow(x.i, x.lang, x.name)).join('')}</div>` : '') +
    (qq ? `<a class="item ext" href="${esc(scryfallSearch(qq))}" target="_blank" rel="noopener"><span class="main"><span class="t">${t('s.onScryfall', { q: esc(qq) })} ↗</span></span></a>` : '');
}
function kwLine(k, m) {
  const rem = REM[k] || {}, l = settings.lang, x = (rem[l] && rem[l].text) ? rem[l] : rem.en, kw = R.keywords[k];
  return `<a class="item" href="${kwHref(k)}"><span class="main"><span class="t">${esc(kwLabel(k))}${kwLabel(k) !== k ? ` <span class="alt">· ${esc(k)}</span>` : ''}${m ? `<span class="badge">${t('c.mentioned')}</span>` : ''}</span><span class="s">${x && x.text ? esc(x.text.replace(/^[^(（]*[(（]/, '').replace(/[)）]\s*$/, '')) : kw ? t('ruleN', { n: kw.sec }) : t('kind.aw')}</span></span><span class="r">›</span></a>`;
}
function decksWith(en) {
  const ds = decks.filter(d => d.entries.some(e => e.name === en));
  return ds.length ? `<h2>${t('c.inDecks')}</h2><div class="chips">${ds.map(d => `<a class="chip" href="/deck/${d.id}">${esc(d.name)}</a>`).join('')}</div>` : '';
}
const loading = new Set();
async function loadCardThenRender(name, key, path) {
  const lk = key || name;
  if (!name || loading.has(lk) || !navigator.onLine || !once('card:' + lk)) return;
  loading.add(lk);
  let c = null;
  try { c = await getCard(name, key, path); if (c) prefetchImages([c.faces[0].img]); } catch (e) { } finally { loading.delete(lk); }
  if (route.p === 'card' || route.p === 'x') scheduleRender();
}
const isRoute = (p, v) => route.p === p && (route.name === v || route.k === v);

/* --- topics (rules concepts) --- */
function topicRow(id) {
  const c = RBC.get(id);
  return `<a class="item" href="${topicHref(id)}"><span class="main"><span class="t">${esc(cName(id))}</span><span class="s">${c.rules.slice(0, 5).join(' · ')}</span></span><span class="r">›</span></a>`;
}
function conceptList(ids, title) {
  if (!ids.length) return '';
  return `<h2>${title}</h2>` + CG.map(g => { const xs = ids.filter(id => RBC.get(id).g === g); return xs.length ? `<div class="list stack">${xs.map(topicRow).join('')}</div>` : ''; }).join('');
}
function pTopic() {
  const c = RBC.get(route.id); if (!c) return `<p class="empty">${t('s.noneShort')}</p>`;
  pushRecent(topicHref(c.id));
  const body = c.rules.map(n => /^\d{3}$/.test(n)
    ? `<details class="box"><summary>${n}. ${esc(R.rules[n])}</summary><div class="in">${RB.subtree(n).filter(x => x !== n).slice(0, 80).map(x => ruleHTML(x)).join('')}</div></details>`
    : ruleHTML(n)).join('');
  const rel = [...new Set(RBC.list.filter(o => o.id !== c.id && o.rules.some(n => c.rules.includes(n))).map(o => o.id))];
  return `<div class="kicker">${t('kind.topic')} · ${t('cg.' + c.g)}</div><h1>${esc(cName(c.id))}</h1>
    <div class="actions"><button class="btn" data-act="share">${t('share')}</button></div>
    <h2>${t('crTitle')} <span class="binding">· ${t('binding')}</span></h2>${body}` +
    (rel.length ? `<h2>${t('topic.related')}</h2><div class="chips">${rel.map(id => `<a class="chip" href="${topicHref(id)}">${esc(cName(id))}</a>`).join('')}</div>` : '') +
    `<p class="note">${t('topic.note')}</p>`;
}
function pTopics() {
  return `<h1>${t('topics.title')}</h1><p class="sub">${t('topics.sub')}</p>` +
    CG.map(g => `<h2>${t('cg.' + g)}</h2><div class="list">${RBC.list.filter(c => c.g === g).map(c => topicRow(c.id)).join('')}</div>`).join('');
}

/* --- keyword --- */
function pKw() {
  const k = route.k, kw = R.keywords[k], rem = REM[k] || {}, l = settings.lang;
  const isAW = !kw && (RB.isAbilityWord(k) || ABILITY_WORDS.includes(k));
  pushRecent(kwHref(k));
  const kwi = IDX ? IDX.kw.indexOf(k) : -1;
  const withIt = [], grants = [];
  if (kwi >= 0) IDX.cards.forEach((c, i) => { if (c[3].includes(kwi)) withIt.push(i); else if ((c[4] || []).includes(kwi)) grants.push(i); });
  const names = Object.keys(LANGS).filter(x => x !== 'en' && kwName(k, x)).map(x => `<span class="chip sm${x === l ? ' on' : ''}">${SHORT[x]} · ${esc(kwName(k, x))}</span>`).join('');
  const lim = route.more ? 200 : 12;
  return `<div class="kicker">${kw ? kindLabel(kw) + ' · ' + t('ruleN', { n: kw.sec }) : isAW ? t('kind.aw') : t('kind.kw')}</div><h1>${esc(kwLabel(k))}</h1>${kwLabel(k) !== k ? `<p class="sub">${esc(k)}</p>` : ''}` +
    (names ? `<div class="chips kw-names">${names}</div>` : '') +
    (rem[l] && l !== 'en' ? remHTML(rem[l], l, 'kw:' + k) : '') + (rem.en ? remHTML(rem.en, 'en', 'kw:' + k) : '') +
    `<div class="actions"><a class="btn" href="${xHref('kw:' + k)}">⇄ ${t('compare')}</a><button class="btn" data-act="share">${t('share')}</button></div>` +
    (kw ? `<h2>${t('crTitle')} <span class="binding">· ${t('binding')}</span></h2>${RB.section(kw.sec).map(n => ruleHTML(n, { self: 'kw:' + k })).join('')}`
      : isAW ? `<h2>${t('rule')}</h2><p class="hint">${t('aw.noRuleCard')}</p>${ruleHTML('207.2c')}`
        : `<p class="hint">${t('k.noSection', { date: esc(R.effective) })}</p>`) +
    (!IDX ? `<h2>${t('k.withIt', { k: esc(kwLabel(k)) })}</h2><p class="hint" data-need-cards><span class="spin"></span>${t('loading')}</p>` : '') +
    (withIt.length ? `<h2>${t('k.withIt', { k: esc(kwLabel(k)) })} <span class="n">${num(withIt.length)}</span></h2><div class="list">${withIt.slice(0, lim).map(i => cardRow(i)).join('')}${withIt.length > lim ? `<button class="more" data-act="more">${t('showMore')}</button>` : ''}</div>` : '') +
    (grants.length ? `<h2>${t('k.grants', { k: esc(kwLabel(k)) })} <span class="n">${num(grants.length)}</span></h2><div class="list">${grants.slice(0, route.more ? 200 : 6).map(i => cardRow(i)).join('')}</div>` : '') +
    `<div class="list gap-top"><a class="item ext" href="${esc(scryfallSearch((kw ? 'keyword:"' : 'o:"') + k.toLowerCase() + '"'))}" target="_blank" rel="noopener"><span class="main"><span class="t">${t('k.scryfall')} ↗</span><span class="s">${t('c.scryfallHint')}</span></span></a></div>`;
}

/* --- rule / glossary --- */
function pRule() {
  const n = route.n;
  if (!R.rules[n]) return `<p class="empty">${t('r.notFound')}</p>`;
  const par = /^\d{3}\.\d+[a-z]$/.test(n) ? RB.parentOf(n) : n, nums = RB.subtree(par);
  pushRecent('/rule/' + n);
  const big = /^\d{3}$/.test(par) && nums.length > 40;
  const kws = Object.keys(R.keywords).filter(k => !R.keywords[k].sec.startsWith(n.slice(0, 3) + '.') && new RegExp('\\b' + k.toLowerCase() + '\\b').test(nums.map(x => R.rules[x]).join(' ').toLowerCase())).slice(0, 16);
  return `<div class="kicker">${t('rule')} · ${esc(R.titles[n.slice(0, 3)] || '')}</div><h1>${n}</h1>
    <div class="actions"><a class="btn" href="/rules/${n.slice(0, 3)}/${n}">${t('r.inBook')}</a><button class="btn" data-act="share">${t('share')}</button></div>` +
    (big ? `<div class="list" lang="en">${nums.filter(x => /^\d{3}(\.\d+)?$/.test(x)).map(x => `<a class="item" href="/rule/${x}"><span class="main"><span class="t">${x} ${esc(R.rules[x].split('\n')[0].slice(0, 80))}</span></span></a>`).join('')}</div>`
      : nums.map(x => ruleHTML(x, { focus: x === n && n !== par })).join('')) +
    (kws.length ? `<h2>${t('r.mentionedKw')}</h2><div class="chips">${kws.map(k => `<a class="chip" href="${kwHref(k)}">${esc(kwLabel(k))}</a>`).join('')}</div>` : '');
}
function pGl() {
  const g = route.g; if (!R.glossary[g]) return `<p class="empty">${t('g.notFound')}</p>`;
  pushRecent(glHref(g));
  return `<div class="kicker">${t('glossary')}</div><h1>${esc(g)}</h1><div class="rule" lang="en">${L(R.glossary[g], { self: 'gl:' + g }).replace(/\n/g, '<br>')}</div>
    <div class="actions"><a class="btn" href="/rules/glossary">${t('g.all')}</a><button class="btn" data-act="share">${t('share')}</button></div>`;
}

/* --- interaction --- */
function thing(id) {      // -> {kws, rule, name, label, kind}
  if (!id) return null;
  const [ty, ...r] = id.split(':'), v = r.join(':');
  if (ty === 'kw') return { kind: t('kind.kw'), label: kwLabel(v), sub: v !== kwLabel(v) ? v : (R.keywords[v] ? R.keywords[v].sec : ''), kws: R.keywords[v] ? [v] : [], aw: !R.keywords[v] ? v : null };
  if (ty === 'rule') return { kind: t('kind.rule'), label: v, sub: (R.titles[v.slice(0, 3)] || ''), kws: [], rule: v };
  if (ty === 'topic') { const c = RBC.get(v); return c ? { kind: t('kind.topic'), label: cName(v), sub: c.rules.slice(0, 3).join(' · '), kws: [], rule: c.rules[0], topic: v, cx: [v] } : null; }
  if (ty === 'card') {
    const i = cardIdx(v); if (i == null) { const c = cache[v.toLowerCase()]; return { kind: t('kind.card'), label: v, kws: [], name: v, cx: cardConcepts(null, c) }; }
    const k = rowKws(i);
    return { kind: t('kind.card'), label: locName(i, settings.lang), sub: IDX.cards[i][1], name: IDX.cards[i][0], own: k.own, ment: k.ment, kws: k.own.concat(k.ment).filter(x => R.keywords[x]), cx: cardConcepts(i) };
  }
  return null;
}
function sideHTML(id, which) {
  const th = thing(id);
  if (!th) return `<button class="side empty" data-act="pick" data-side="${which}">${t('x.pick')}</button>`;
  const chips = th.own ? th.own.map(k => `<span class="chip sm">${esc(kwLabel(k))}</span>`).concat(th.ment.map(k => `<span class="chip sm m">${esc(kwLabel(k))}</span>`)).join('') : '';
  return `<button class="side" data-act="pick" data-side="${which}"><span class="k">${th.kind}</span><b>${esc(th.label)}</b>${th.sub ? `<span class="sub side-sub">${esc(th.sub)}</span>` : ''}${chips ? `<span class="chips">${chips}</span>` : ''}</button>`;
}
/* reason tokens from logic.js: key \u0001 arg \u0001 arg */
function whyText(w) {
  const [k, a, b] = w.split('\u0001'), lab = x => x == null ? '' : esc(k[0] === 'c' && RBC.get(x) ? cName(x) : R.keywords[x] ? kwLabel(x) : x);
  return t('why.' + k, { a: lab(a), b: lab(b) });
}
function pX() {
  const a = route.a, b = route.b, picking = route.pick || (!a ? 'a' : !b ? 'b' : null);
  let h = `<div class="kicker">${t('crumb.x')}</div><div class="pair">${sideHTML(a, 'a')}<span class="times">×</span>${sideHTML(b, 'b')}</div>`;
  if (picking) {
    const pq = route.pq || '';
    h += `<input id="pickq" class="field" placeholder="${esc(t(picking === 'a' ? 'x.phA' : 'x.phB'))}" value="${esc(pq)}" autocomplete="off">`;
    h += `<div id="pickres">${pickResults(pq)}</div>`;
    return h;
  }
  const A = thing(a), B = thing(b);
  pushRecent(xHref(a, b));
  [A, B].forEach(th => { if (th.name && !cache[th.name.toLowerCase()]) loadCardThenRender(th.name); });
  const ranked = RBC.merge(RB.interact(A, B), RBC.rank(A, B, R.rules)).slice(0, 30);
  if (!ranked.length) h += `<p class="hint">${t('x.none')}</p>`;
  else h += rankedHTML(ranked, A, B);
  // rulings that mention the other side
  const rul = [];
  [[A, B], [B, A]].forEach(([x, y]) => {
    const c = x.name && cache[x.name.toLowerCase()]; if (!c) return;
    if (needRulings(c)) getRulings(c).then(ch => ch && route.p === 'x' && scheduleRender());
    if (!c.rulings) return;
    const terms = (y.kws || []).concat(y.aw ? [y.aw] : []).map(k => k.toLowerCase()).concat(y.name ? [y.name.toLowerCase()] : []).concat(y.rule ? [y.rule] : []);
    c.rulings.filter(r => terms.some(tt => r.t.toLowerCase().includes(tt))).forEach(r => rul.push([x.label, r]));
  });
  if (rul.length) h += `<h2>${t('rulings')}</h2><div class="list rulings">${rul.map(([who, r]) => rulingHTML(r, who)).join('')}</div>${rulingsFoot()}`;
  const secs = [...new Set(A.kws.concat(B.kws))];
  if (secs.length || A.rule || B.rule) h += `<h2>${t('x.sections')}</h2>` + secs.map(k => `<details class="box"><summary>${esc(kwLabel(k))} · ${R.keywords[k].sec}</summary><div class="in">${RB.section(R.keywords[k].sec).map(n => ruleHTML(n, { self: 'kw:' + k })).join('')}</div></details>`).join('') +
    [A.rule, B.rule].filter(Boolean).map(n => `<details class="box"><summary>${t('ruleN', { n })}</summary><div class="in">${RB.subtree(/^\d{3}\.\d+[a-z]$/.test(n) ? RB.parentOf(n) : n).slice(0, 60).map(x => ruleHTML(x, { focus: x === n })).join('')}</div></details>`).join('');
  h += `<div class="actions"><button class="btn" data-act="swap">${t('x.swap')}</button><button class="btn" data-act="share">${t('share')}</button></div>`;
  return h;
}
/* --- ranked rules: grouped by section, filterable by side (A/B) and source, searchable --- */
function reasonSide(w, A, B) {
  const [k, a] = w.split('\u0001');
  if (k === 'cpair' || k === 'bothRef' || k === 'namesBoth' || k === 'cboth' || k === 'names' || k === 'term' || a == null) return 'AB';
  const has = (T, x) => (T.kws || []).includes(x) || (T.cx || []).includes(x) || T.rule === x || T.aw === x;
  const inA = has(A, a), inB = has(B, a);
  return inA && !inB ? 'A' : inB && !inA ? 'B' : 'AB';
}
function reasonSources(w) {    // keyword / concept keys a reason is about (for the filter chips)
  const [k, a, b] = w.split('\u0001'), out = [];
  [a, b].forEach(x => { if (x && !/^\d/.test(x)) out.push(k[0] === 'c' ? 'c:' + x : 'k:' + x); });
  return out;
}
const srcLabel = key => key.startsWith('c:') ? cName(key.slice(2)) : kwLabel(key.slice(2));
function ruleGroup(n) {
  const sec = (n.match(/^\d{3}\.\d+/) || [])[0];
  return sec && R.rules[sec] && R.rules[sec].length < 45 && !/\.$/.test(R.rules[sec]) ? sec : n.slice(0, 3);
}
const groupTitle = g => (g.length > 3 ? R.rules[g] : R.titles[g]) || g;
const firstSentence = tx => { const s = tx.split('\n')[0]; const m = s.match(/^.{20,}?[.:](\s|$)/); return m ? m[0].trim() : s; };
function sideBadge(side, A, B) { return `<span class="who ${side}" title="${esc(side === 'A' ? A.label : side === 'B' ? B.label : A.label + ' + ' + B.label)}">${side === 'AB' ? 'A+B' : side}</span>`; }
function rankedHTML(ranked, A, B) {
  const max = Math.max(...ranked.map(r => r.s)), weak = max < 6;
  const rows = ranked.map(r => {
    const sides = [...new Set(r.why.map(w => reasonSide(w, A, B)))], side = sides.length === 1 ? sides[0] : 'AB';
    return Object.assign({ side, src: [...new Set(r.why.flatMap(reasonSources))] }, r);
  });
  const groups = new Map();
  rows.forEach(r => { const g = ruleGroup(r.n); if (!groups.has(g)) groups.set(g, []); groups.get(g).push(r); });
  const gs = [...groups.entries()].map(([g, rs]) => ({ g, rs, s: Math.max(...rs.map(r => r.s)) })).sort((x, y) => y.s - x.s);
  const srcCount = new Map(); rows.forEach(r => r.src.forEach(k => srcCount.set(k, (srcCount.get(k) || 0) + 1)));
  const row = r => `<details class="crow" data-side="${r.side}" data-src="${esc(r.src.join(' '))}" data-n="${r.n}"><summary><span class="n">${r.n}</span><span class="h"><b>${sideBadge(r.side, A, B)}${esc(r.why.slice(0, 1).map(whyText).join(''))}</b><span class="fs" lang="en">${sym(esc(firstSentence(R.rules[r.n])))}</span></span><span class="bar"><i style="width:${Math.round(100 * r.s / max)}%"></i></span></summary><div class="full">${ruleHTML(r.n)}${r.why.length > 1 ? `<div class="whyl">${r.why.slice(1, 4).map(whyText).join(' · ')}</div>` : ''}</div></details>`;
  return `<h2>${t('x.ranked')}</h2>` + (weak ? `<p class="hint">${t('x.weak')}</p>` : '') +
    `<p class="legend">${t('x.legend', { a: sideBadge('A', A, B) + esc(A.label), b: sideBadge('B', A, B) + esc(B.label), ab: sideBadge('AB', A, B) })}</p>` +
    `<div class="fchips" id="xf"><button class="chip on" data-xf="">${t('x.all')} <b>${rows.length}</b></button><button class="chip" data-xf="A">${sideBadge('A', A, B)}${t('x.only', { x: esc(A.label) })}</button><button class="chip" data-xf="B">${sideBadge('B', A, B)}${t('x.only', { x: esc(B.label) })}</button></div>` +
    `<input id="xq" class="field" placeholder="${esc(t('x.searchIn'))}" autocomplete="off">` +
    `<div id="xgroups">` + gs.map((x, i) => {
      const sides = [...new Set(x.rs.map(r => r.side))], side = sides.length === 1 ? sides[0] : 'AB';
      return `<details class="box grp"${i < 2 && !weak ? ' open' : ''} data-open="${i < 2 && !weak ? 1 : 0}"><summary>${sideBadge(side, A, B)}<span class="gn" lang="en">${esc(groupTitle(x.g))} <span class="gc">${x.g}</span></span><span class="gc gcount">${x.rs.length}</span></summary><div class="list">${x.rs.map(row).join('')}</div></details>`;
    }).join('') + `</div><p class="note">${t('x.note')}</p>`;
}
function applyXFilter() {
  const chip = document.querySelector('#xf .chip.on'), f = chip ? chip.dataset.xf : '', q = ($('#xq') || {}).value || '';
  const lq = q.trim().toLowerCase(), active = !!(f || lq);
  document.querySelectorAll('#xgroups .grp').forEach(g => {
    let vis = 0;
    g.querySelectorAll('.crow').forEach(r => {
      const okSide = !f || (f === 'A' || f === 'B' ? r.dataset.side.includes(f) : r.dataset.src.split(' ').includes(f));
      const okQ = !lq || R.rules[r.dataset.n].toLowerCase().includes(lq) || r.dataset.n.startsWith(lq);
      r.hidden = !(okSide && okQ); if (!r.hidden) vis++;
    });
    g.hidden = !vis; g.querySelector('.gcount').textContent = vis;
    g.open = active ? vis > 0 : g.dataset.open === '1';
  });
}
function pickResults(q) {
  const other = (route.pick || (!route.a ? 'a' : 'b')) === 'a' ? route.b : route.a;
  return pickResults0(q).replace(/<button class="item" data-pickid="([^"]*)">[\s\S]*?<\/button>/g, (m, id) => other && id === esc(other) ? '' : m);
}
function pickResults0(q) {
  if (!q || q.trim().length < 1) {
    const sug = recent.filter(r => /^\/(card|kw|rule|topic)\//.test(r)).slice(0, 8);
    return sug.length ? `<h2>${t('home.recent')}</h2><div class="list">${sug.map(r => { const pr = parse(r), id = pr.p === 'card' ? 'card:' + pr.name : pr.p === 'kw' ? 'kw:' + pr.k : pr.p === 'topic' ? 'topic:' + pr.id : 'rule:' + pr.n, lb = recentLabel(r); return `<button class="item" data-pickid="${esc(id)}"><span class="main"><span class="t">${esc(lb.label)}</span><span class="s">${esc(lb.sub || '')}</span></span></button>`; }).join('')}</div>` : `<p class="hint">${t('x.pickHint')}</p>`;
  }
  let h = '';
  const s = q.trim();
  if (/^\d{3}(\.\d+[a-z]?)?$/.test(s) && R.rules[s]) h += `<div class="list"><button class="item" data-pickid="rule:${s}"><span class="main"><span class="t">${t('ruleN', { n: s })}</span><span class="s">${esc(R.rules[s].slice(0, 90))}</span></span></button></div>`;
  const tps = topicSearch(q, 4);
  if (tps.length) h += `<h2>${t('s.topics')}</h2><div class="list">${tps.map(c => `<button class="item" data-pickid="topic:${c.id}"><span class="main"><span class="t">${esc(cName(c.id))}</span><span class="s">${c.rules.slice(0, 3).join(' · ')}</span></span></button>`).join('')}</div>`;
  const ks = kwSearch(q, 6);
  if (ks.length) h += `<h2>${t('keywords')}</h2><div class="list">${ks.map(x => `<button class="item" data-pickid="kw:${esc(x.k)}"><span class="main"><span class="t">${esc(x.k)}</span><span class="s">${esc(kwName(x.k, x.via !== 'en' ? x.via : settings.lang) || '')}</span></span></button>`).join('')}</div>`;
  const cs = RB.searchCards(IDX, q, 10);
  if (cs.length) h += `<h2>${t('cards')}</h2><div class="list">${cs.map(x => `<button class="item" data-pickid="card:${esc(IDX.cards[x.i][0])}"><span class="main"><span class="t">${esc(x.lang !== 'en' ? x.name : locName(x.i, settings.lang))}</span><span class="s">${esc(IDX.cards[x.i][0] + ' · ' + IDX.cards[x.i][1])}</span></span></button>`).join('')}</div>`;
  return h || `<p class="hint">${t('s.noneShort')}</p>`;
}

/* --- rulebook --- */
function pBook() {
  if (!route.ch) {
    const chapters = R.order.filter(n => /^\d{3}$/.test(n));
    return `<div class="kicker">Comprehensive Rules · ${esc(R.effective)}</div><h1>${t('b.title')}</h1><p class="sub">${t('b.sub')}</p>` +
      Object.entries(R.sections).map(([s, name]) => `<details class="box" lang="en"><summary>${s}. ${esc(name)}</summary><div class="list">${chapters.filter(c => c[0] === s).map(c => `<a class="item" href="/rules/${c}"><span class="main"><span class="t">${c}. ${esc(R.rules[c])}</span></span><span class="r">›</span></a>`).join('')}</div></details>`).join('') +
      `<div class="list gap-top"><a class="item" href="/rules/glossary"><span class="main"><span class="t">${t('glossary')}</span><span class="s">${t('b.terms', { n: num(Object.keys(R.glossary).length) })}</span></span><span class="r">›</span></a></div>`;
  }
  if (route.ch === 'glossary') {
    const terms = Object.keys(R.glossary), letters = [...new Set(terms.map(x => x[0].toUpperCase()))].sort();
    return `<h1>${t('glossary')}</h1><div class="toc sticky">${letters.map(l => `<a class="chip sm" data-jump="g-${l}">${l}</a>`).join('')}</div>` +
      terms.map((x, i) => `${i === 0 || x[0].toUpperCase() !== terms[i - 1][0].toUpperCase() ? `<h2 id="g-${x[0].toUpperCase()}">${x[0].toUpperCase()}</h2>` : ''}<div class="rule" lang="en"><a class="num" href="${glHref(x)}">${esc(x)}</a><br>${L(R.glossary[x], { self: 'gl:' + x }).replace(/\n/g, '<br>')}</div>`).join('');
  }
  const ch = route.ch; if (!R.rules[ch]) return `<p class="empty">${t('b.notFound')}</p>`;
  const nums = RB.subtree(ch), subs = nums.filter(n => /^\d{3}\.\d+$/.test(n)), all = R.order.filter(n => /^\d{3}$/.test(n)), i = all.indexOf(ch);
  return `<div class="kicker">${ch[0]}. ${esc(R.sections[ch[0]] || '')}</div><h1 lang="en">${ch}. ${esc(R.rules[ch])}</h1>` +
    (subs.length > 12 ? `<details class="box toc-box" id="toc"><summary>${t('b.toc', { n: subs.length })}</summary><div class="list" lang="en">${subs.map(n => { const tx = R.rules[n].split('\n')[0]; return `<button class="item" data-jump="r-${n}"><span class="main"><span class="t">${n} ${esc(tx.length < 64 ? tx : tx.slice(0, 64) + '…')}</span></span></button>`; }).join('')}</div></details>` : '') +
    nums.filter(n => n !== ch).map(n => ruleHTML(n, { focus: n === route.focus })).join('') +
    (subs.length > 12 ? `<button class="fab" data-act="toc" aria-label="${esc(t('b.tocBtn'))}">☰ ${t('b.tocBtn')}</button>` : '') +
    `<div class="pager">${i > 0 ? `<a class="chip" href="/rules/${all[i - 1]}">‹ ${all[i - 1]}</a>` : '<span></span>'}${i < all.length - 1 ? `<a class="chip" href="/rules/${all[i + 1]}">${all[i + 1]} ›</a>` : ''}</div>`;
}
function jumpTo(id) { const el = document.getElementById(id); if (el) window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - $('#bar').offsetHeight - 8); }

/* --- keywords A–Z --- */
function pKeywords() {
  const f = route.kf || 'ability';
  const list = f === 'aw' ? ABILITY_WORDS.slice().sort() : Object.keys(R.keywords).filter(k => R.keywords[k].kind === f).sort();
  return `<h1>${t('keywords')}</h1><div class="seg"><button data-act="kf" data-v="ability" class="${f === 'ability' ? 'on' : ''}">${t('kw.abilities')}</button><button data-act="kf" data-v="action" class="${f === 'action' ? 'on' : ''}">${t('kw.actions')}</button><button data-act="kf" data-v="aw" class="${f === 'aw' ? 'on' : ''}">${t('kw.aw')}</button></div>
    <div class="list">${list.map(k => kwRow(k)).join('')}</div>`;
}

/* --- decks --- */
const deckCount = d => d.entries.reduce((a, e) => a + e.count, 0);
/* deck editing: every change goes through here, so the list, the commander and the offline copy stay in sync */
const SECTIONS = ['Commander', 'Deck', 'Sideboard'];
function saveDeck(d, sync) {
  d.entries = d.entries.filter(e => e.count > 0);
  d.cmd = (d.entries.find(e => e.section === 'Commander') || {}).name || '';
  d.updated = Date.now(); LS.set('decks', decks);
  if (sync) syncDeck(d);
}
function addToDeck(d, en, n = 1, section) {
  const e = d.entries.find(x => x.name === en && (!section || x.section === section));
  if (e) e.count += n; else d.entries.push({ name: en, count: n, section: section || 'Deck' });
  saveDeck(d, !cache[en.toLowerCase()]);
}
function deckText(d) {          // plain decklist (Moxfield/Archidekt/Arena-style), sections as [tags]
  return SECTIONS.flatMap(sec => d.entries.filter(e => e.section === sec).map(e => `${e.count} ${e.name}${sec !== 'Deck' ? ` [${sec}]` : ''}`)).join('\n');
}
function pDecks() {
  return `<h1>${t('d.title')}</h1>` + (decks.length ? `<div class="list">${decks.map(d => `<a class="item" href="/deck/${d.id}"><span class="main"><span class="t">${esc(d.name)}</span><span class="s">${t('d.cards', { n: deckCount(d) })}${d.cmd ? ' · ' + esc(d.cmd) : ''}</span></span><span class="r">›</span></a>`).join('')}</div>` : `<p class="hint">${t('d.none')}</p><p class="sub">${t('d.why')}</p>`) +
    `<a class="btn primary block" href="/import">${t('d.import')}</a><button class="btn block" data-act="newdeck">${t('d.new')}</button>`;
}
/* Import: a deck link (Archidekt, EDHREC average decks – fetched by the Worker, see worker/decks.js) or a pasted list */
const DECK_SITES = ['Moxfield', 'Archidekt', 'EDHREC'];
function pImport() {
  return `<h1>${t('i.title')}</h1><p class="hint">${t('i.hint2', { sites: DECK_SITES.join(', '), ex: '<span class="kbd">[Commander]</span>' })}</p>
    <input id="dname" class="field" placeholder="${esc(t('i.name'))}"><textarea id="dtext" placeholder="https://archidekt.com/decks/…&#10;&#10;${esc(t('i.or'))}&#10;&#10;1x Muldrotha, the Gravetide (ecc) 128 [Commander]&#10;1x Sol Ring (c19) 221 [Ramp]&#10;…"></textarea>
    <button class="btn primary block" data-act="doimport">${t('i.btn')}</button><p id="istat" class="hint"></p>
    <details class="box"><summary>${t('i.otherSites')}</summary><div class="in"><p class="hint">${t('i.otherHow')}</p></div></details>`;
}
async function fetchDeckURL(u) {      // -> { name, text, url } or throws with a readable message
  let r; try { r = await fetch('/api/deck?url=' + encodeURIComponent(u)); } catch (e) { throw new Error(t('i.offline')); }
  const j = await r.json().catch(() => ({}));
  if (j.text) return j;
  throw new Error(t('i.urlErr.' + (['unsupported', 'blocked', 'not-found'].includes(j.error) ? j.error : 'other'), { site: j.site || '' }));
}
const TYPES = ['Creature', 'Planeswalker', 'Battle', 'Instant', 'Sorcery', 'Artifact', 'Enchantment', 'Land'];
function syncText(s) { return Array.isArray(s) ? t(s[0], s[1]) : ''; }
function pDeck() {
  const d = decks.find(x => x.id === route.id); if (!d) return `<p class="empty">${t('d.notFound')}</p>`;
  const tab = route.tab;
  const ents = d.entries.map(e => Object.assign({ i: cardIdx(e.name) }, e)).filter(e => e.i != null);
  const cmd = d.cmd && cardIdx(d.cmd) != null ? locName(cardIdx(d.cmd), settings.lang) : d.cmd;
  let h = `<div class="kicker">${t('d.kicker')}</div><h1>${esc(d.name)}</h1><p class="sub">${t('d.cards', { n: ents.reduce((a, e) => a + e.count, 0) })}${cmd ? ' · ' + t('d.commander', { name: esc(cmd) }) : ''}${d.sync ? ' · <span class="spin"></span>' + esc(syncText(d.sync)) : ''}</p>
    <div class="seg"><a href="/deck/${d.id}/rules" data-replace="1" class="${tab === 'rules' ? 'on' : ''}">${t('d.tabRules')}</a><a href="/deck/${d.id}/cards" data-replace="1" class="${tab === 'cards' ? 'on' : ''}">${t('d.tabCards')}</a></div>
    <div class="actions"><button class="btn${route.edit ? ' primary' : ''}" data-act="editdeck">${route.edit ? '✓ ' + t('d.done') : '✎ ' + t('d.edit')}</button><button class="btn" data-act="exportdeck">⧉ ${t('d.export')}</button>${d.src ? `<button class="btn" data-act="refreshdeck" title="${esc(d.src)}">↻ ${t('d.refresh')}</button>` : ''}</div>`;
  if (tab === 'rules') {
    const own = {}, ment = {};
    ents.filter(e => e.section !== 'Sideboard').forEach(e => { const k = rowKws(e.i); k.own.forEach(x => own[x] = (own[x] || 0) + e.count); k.ment.forEach(x => ment[x] = (ment[x] || 0) + e.count); });
    Object.keys(own).forEach(k => delete ment[k]);
    const chips = (o, m) => Object.entries(o).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([k, n]) => `<a class="chip${m ? ' m' : ''}" href="${kwHref(k)}">${esc(kwLabel(k))} <b>${n}</b></a>`).join('');
    const tc = {};
    ents.filter(e => e.section !== 'Sideboard').forEach(e => cardConcepts(e.i).forEach(id => { if (RBC.get(id).g !== 'type') tc[id] = (tc[id] || 0) + e.count; }));
    const topicChips = CG.filter(g => g !== 'type').map(g => Object.entries(tc).filter(([id]) => RBC.get(id).g === g).sort((a, b) => b[1] - a[1]).map(([id, n]) => `<a class="chip" href="${topicHref(id)}">${esc(cName(id))} <b>${n}</b></a>`).join('')).join('');
    h += (Object.keys(own).length ? `<h2>${t('d.kwOwn')}</h2><div class="chips">${chips(own)}</div>` : '') +
      (topicChips ? `<h2>${t('d.topics')}</h2><div class="chips">${topicChips}</div>` : '') +
      (Object.keys(ment).length ? `<h2>${t('d.kwMent')}</h2><div class="chips">${chips(ment, 1)}</div>` : '');
  } else {
    if (route.edit) h += `<label class="dlabel" for="dren">${t('i.name')}</label><input class="field" id="dren" value="${esc(d.name)}">
      <label class="dlabel" for="dadd">${t('d.addLabel')}</label><input class="field" id="dadd" placeholder="${esc(t('d.addPh'))}" autocomplete="off" value="${esc(route.dq || '')}"><div id="daddres">${deckAddResults(route.dq || '')}</div>`;
    const g = {};
    ents.forEach(e => { const ty = IDX.cards[e.i][1]; const grp = e.section === 'Commander' ? 'Commander' : e.section === 'Sideboard' ? 'Sideboard' : (TYPES.find(x => ty.includes(x)) || 'Other'); (g[grp] = g[grp] || []).push(e); });
    const coll = new Intl.Collator(settings.ui);
    ['Commander'].concat(TYPES, ['Other', 'Sideboard']).filter(x => g[x]).forEach(x => {
      h += `<h2>${t('grp.' + x)} <span class="n">${g[x].reduce((a, e) => a + e.count, 0)}</span></h2><div class="list">${g[x].sort((a, b) => coll.compare(locName(a.i, settings.lang), locName(b.i, settings.lang))).map(e => { const c = IDX.cards[e.i], ln = locName(e.i, settings.lang); if (route.edit) return deckEditRow(e, c, ln); return `<a class="item" href="${cardHref(e.i)}"><span class="main"><span class="t">${e.count > 1 ? e.count + '× ' : ''}${esc(ln)}</span>${ln !== c[0] ? `<span class="s">${esc(c[0])}</span>` : ''}</span><span class="r">${mana(c[2])}</span></a>`; }).join('')}</div>`;
    });
  }
  return h + `<button class="btn danger block" data-act="deldeck">${t('d.delete')}</button>`;
}
function deckEditRow(e, c, ln) {
  const key = esc(e.name) + '\u0001' + esc(e.section);
  return `<div class="item drow" data-key="${key}"><span class="main"><span class="t">${esc(ln)}</span><span class="s">${esc(c[1])}</span></span>
    <span class="dctl"><button class="btn sm" data-act="dcount" data-d="-1" aria-label="−1">−</button><b class="dn">${e.count}</b><button class="btn sm" data-act="dcount" data-d="1" aria-label="+1">+</button>
    <select class="dsec" aria-label="${esc(t('d.section'))}">${SECTIONS.map(x => `<option value="${x}"${x === e.section ? ' selected' : ''}>${t('d.sec.' + x)}</option>`).join('')}</select></span></div>`;
}
function deckAddResults(q) {
  if (!q || q.trim().length < 2) return '';
  const cs = RB.searchCards(IDX, q, 8);
  return cs.length ? `<div class="list">${cs.map(x => `<button class="item" data-act="dadd" data-en="${esc(IDX.cards[x.i][0])}"><span class="main"><span class="t">${esc(x.lang !== 'en' ? x.name : locName(x.i, settings.lang))}</span><span class="s">${esc(IDX.cards[x.i][1])}</span></span><span class="r">＋</span></button>`).join('')}</div>` : `<p class="hint">${t('s.noneShort')}</p>`;
}
async function importDeck(name, text, status, src) {
  const { entries, bad } = RB.parseDeck(text);
  if (!entries.length) throw new Error(t('i.noCards'));
  const missing = [];
  // 1) offline: match names against the card index (any language)
  entries.forEach(e => {
    let i = cardIdx(e.name);
    if (i == null) { const r = RB.searchCards(IDX, e.name, 1)[0]; if (r && RB.norm(r.name) === RB.norm(e.name)) i = r.i; }
    if (i != null) e.en = IDX.cards[i][0]; else missing.push(e);
  });
  // 2) online fallback for unknown names (set + number)
  if (missing.length && navigator.onLine) {
    status(t('i.lookup'));
    for (let i = 0; i < missing.length; i += 75) {
      const ids = missing.slice(i, i + 75).map(e => e.set && e.cn ? { set: e.set, collector_number: e.cn } : { name: e.name.split(' // ')[0] });
      const r = await sf('/cards/collection', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ identifiers: ids }) });
      if (r.ok) (await r.json()).data.forEach(c => { const e = missing.find(m => (m.set === c.set && m.cn === c.collector_number) || RB.norm(m.name.split(' // ')[0]) === RB.norm(c.name.split(' // ')[0])); if (e) e.en = c.name; });
    }
  }
  const ok = entries.filter(e => e.en), lost = entries.filter(e => !e.en).map(e => e.name).concat(bad);
  const deck = { id: Date.now().toString(36), name: name || t('d.default'), created: Date.now(), entries: [], src: src || null };
  ok.forEach(e => { const x = deck.entries.find(y => y.name === e.en && y.section === e.section); if (x) x.count += e.count; else deck.entries.push({ name: e.en, count: e.count, section: e.section, set: e.set, cn: e.cn }); });
  deck.cmd = (deck.entries.find(e => e.section === 'Commander') || {}).name || '';
  decks.push(deck); LS.set('decks', decks);
  syncDeck(deck);
  return { deck, lost };
}
async function syncDeck(deck) {   // background: card texts, prints in the card language, rulings, images -> offline
  if (!navigator.onLine) return;
  const set = (k, v) => { deck.sync = [k, v]; if (route.p === 'deck' && route.id === deck.id) scheduleRender(); };
  const todo = deck.entries.filter(e => !cache[e.name.toLowerCase()]);
  for (let i = 0; i < todo.length; i += 75) {
    set('sync.texts', { a: Math.min(i + 75, todo.length), b: todo.length });
    const r = await sf('/cards/collection', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ identifiers: todo.slice(i, i + 75).map(e => ({ name: e.name.split(' // ')[0] })) }) });
    if (r.ok) (await r.json()).data.forEach(c => { const x = makeCard(c); cache[x.name.toLowerCase()] = x; });
    saveCache();
  }
  const l = settings.lang, cs = deck.entries.map(e => cache[e.name.toLowerCase()]).filter(Boolean);
  if (l !== 'en') {
    const need = cs.filter(c => c.prints[l] === undefined);
    for (let i = 0; i < need.length; i += 15) {
      set('sync.prints', { lang: LANGS[l], a: Math.min(i + 15, need.length), b: need.length });
      const part = need.slice(i, i + 15), byOid = {}; part.forEach(c => byOid[c.oid] = c);
      let url = `/cards/search?unique=prints&order=released&dir=desc&q=${enc('lang:' + l + ' (' + part.map(c => 'oracleid:' + c.oid).join(' or ') + ')')}`;
      while (url) {
        const r = await sf(url); if (!r.ok) break;
        const d = await r.json();
        d.data.forEach(p => { const c = byOid[p.oracle_id || faceList(p)[0].oracle_id]; if (c && !c.prints[l]) c.prints[l] = makePrint(p); });
        url = d.has_more ? d.next_page : null;
      }
      part.forEach(c => { if (!c.prints[l]) c.prints[l] = 0; });
      saveCache();
    }
  }
  prefetchImages(cs.flatMap(c => [c.faces[0].img, c.prints[l] && c.prints[l].faces[0].img]));
  const nr = cs.filter(rulingsStale);
  for (let i = 0; i < nr.length; i++) { if (i % 10 === 0) set('sync.rulings', { a: i, b: nr.length }); await getRulings(nr[i]); }
  delete deck.sync; LS.set('decks', decks); if (route.p === 'deck') scheduleRender();
}

/* --- settings --- */
function pSettings() {
  const kb = Math.round(JSON.stringify(localStorage).length / 1024);
  const autoUI = LOCALES[detectUI()], autoCard = LANGS[prefs.ui && LANGS[prefs.ui] ? prefs.ui : detectCard()];
  const radio = (name, val, label, on) => `<label class="opt"><input type="radio" name="${name}" value="${val}" ${on ? 'checked' : ''}> ${label}</label>`;
  return `<h1>${t('settings')}</h1>
    <h2>${t('set.ui')}</h2><div class="list">${radio('ui', '', esc(t('set.uiAuto', { lang: autoUI })), !prefs.ui)}${Object.keys(LOCALES).map(l => radio('ui', l, esc(LOCALES[l]), prefs.ui === l)).join('')}</div>
    <h2>${t('set.theme')}</h2><div class="seg">${['', 'dark', 'light'].map(v => `<button data-act="theme" data-v="${v}" class="${(prefs.theme || '') === v ? 'on' : ''}">${t('set.theme.' + (v || 'auto'))}</button>`).join('')}</div>
    <h2>${t('set.cardLang')}</h2><select class="field" name="lang"><option value="">${esc(t('set.cardAuto', { lang: autoCard }))}</option>${Object.keys(LANGS).map(l => `<option value="${l}"${prefs.lang === l ? ' selected' : ''}>${esc(LANGS[l])}</option>`).join('')}</select>
    <h2>${t('set.search')}</h2><div class="list">${Object.keys(LANGS).filter(l => l !== 'en').map(l => `<label class="opt"><input type="checkbox" name="sl" value="${l}" ${settings.search.includes(l) ? 'checked' : ''}> ${LANGS[l]}</label>`).join('')}</div>
    <p class="hint">${t('set.searchHint')}</p>
    <h2>${t('set.stats')}</h2><div class="list"><label class="opt"><input type="checkbox" name="stats" ${localStorage.getItem('plausible_ignore') === 'true' ? '' : 'checked'}> ${t('set.statsOn')}</label></div>
    <p class="hint">${t('set.statsHint')}</p>
    <h2>${t('set.storage')}</h2><p class="hint">${t('set.stored', { n: num(Object.keys(cache).length), kb: num(kb) })}</p><button class="btn block" data-act="clearcache">${t('set.clear')}</button>
    <h2>${t('feedback.title')}</h2><div class="support"><p>${t('feedback.text')}</p><a class="btn" href="${esc(feedbackURL())}" target="_blank" rel="noopener">✎ ${t('feedback')}</a></div>
    <h2>${t('coffee.title')}</h2><div class="support"><p>${t('coffee.home')}</p>${coffeeBtn()}</div>
    <p class="foot">${t('foot.by', { author: AUTHOR })}.<br>${t('set.foot', { v: VERSION, date: esc(R.effective), n: num(IDX.cards.length) })}</p>`;
}

/* ---------- report an issue: prefilled GitHub issue with everything needed to reproduce ---------- */
function issueURL() {
  const r = route, what = { card: () => 'Card: ' + r.name, kw: () => 'Keyword: ' + r.k, rule: () => 'Rule ' + r.n, gl: () => 'Glossary: ' + r.g,
    x: () => 'Interaction: ' + [r.a, r.b].filter(Boolean).join(' × '), topic: () => 'Topic: ' + r.id, search: () => 'Search: ' + r.q, book: () => 'Rulebook ' + (r.ch || ''), deck: () => 'Deck' }[r.p];
  const subject = what ? what() : (CRUMB[r.p] ? t(CRUMB[r.p]) : 'Start');
  const body = [
    '**What is wrong?**', '', '<!-- What did you expect, and what does the page show instead? German or English is fine. -->', '', '',
    '**Page**', '- Link: ' + location.href, '- ' + subject,
    r.p === 'card' && r.lang ? '- Card language of the page: ' + r.lang : null,
    '', '**Environment**',
    '- App: ' + VERSION + (navigator.serviceWorker && navigator.serviceWorker.controller ? ' (offline cache active)' : ''),
    R ? '- Comprehensive Rules: ' + R.effective : null,
    IDX ? '- Card index: ' + IDX.cards.length + ' cards' : null,
    '- Interface: ' + settings.ui + ' · cards: ' + settings.lang,
    '- Online: ' + (navigator.onLine ? 'yes' : 'no') + ' · Viewport: ' + innerWidth + '×' + innerHeight,
    '- Browser: ' + navigator.userAgent,
    localStorage.getItem('rb2_loop') ? '- Render loop detected: ' + localStorage.getItem('rb2_loop') : null
  ].filter(x => x != null).join('\n');
  return REPO + '/issues/new?' + new URLSearchParams({ title: '[' + subject.slice(0, 80) + '] ', body }).toString();
}
/* general feedback (ideas, wishes, praise): GitHub issue form .github/ISSUE_TEMPLATE/feedback.yml, labelled "feedback" */
function feedbackURL() { return REPO + '/issues/new?' + new URLSearchParams({ template: 'feedback.yml', title: '[Feedback] ', page: location.href, version: VERSION }).toString(); }
function pageFoot() {
  const withBox = route.p === 'home' || route.p === 'settings';   // those pages already show the support box
  return `<div class="pagefoot"><div class="pfbtns"><a class="btn ghost" href="${esc(issueURL())}" target="_blank" rel="noopener" id="report">⚑ ${t('report')}</a><a class="btn ghost" href="${esc(feedbackURL())}" target="_blank" rel="noopener" id="feedback">✎ ${t('feedback')}</a>${withBox ? '' : coffeeBtn()}</div>
    <p class="foot">${t('foot.by', { author: AUTHOR })} · ${t('foot.short')} · <a href="${REPO}" target="_blank" rel="noopener">GitHub</a></p></div>`;
}

/* ---------- render ---------- */
/* Async updates go through scheduleRender: coalesced and always on a new task, so a bug can never
   chain renders in microtasks and freeze the tab. More than 30 renders in 2 s = a loop: stop and log it. */
let renderTimer = 0, renderTimes = [], loopStopped = false;
function scheduleRender() {
  if (renderTimer || loopStopped) return;
  renderTimer = setTimeout(() => {
    renderTimer = 0;
    const now = Date.now(); renderTimes = renderTimes.filter(x => now - x < 2000); renderTimes.push(now);
    if (renderTimes.length > 30) {
      loopStopped = true;
      try { localStorage.setItem('rb2_loop', JSON.stringify({ at: new Date().toISOString(), hash: here(), v: VERSION })); } catch (e) { }
      console.error('Rulebook: render loop stopped on', here());
      return;
    }
    render();
  }, 0);
}
const CRUMB = { topic: 'crumb.topic', topics: 'crumb.topics', search: 'crumb.search', card: 'crumb.card', kw: 'crumb.kw', rule: 'crumb.rule', gl: 'crumb.gl', x: 'crumb.x', book: 'crumb.book', keywords: 'crumb.keywords', decks: 'crumb.decks', deck: 'crumb.deck', import: 'crumb.import', settings: 'crumb.settings' };
let typing = false, searchTyped = false;   // searchTyped: the current search came from the search field, never auto-jump
/* Pages that need the card index (35k cards). Rule, keyword, glossary and topic pages render as soon as the
   rulebook has loaded; card lists on them fill in when the index arrives. */
const NEEDS_CARDS = r => ['card', 'x', 'search', 'deck', 'decks', 'import', 'keywords', 'settings'].includes(r.p) || (r.p === 'kw' && !R.keywords[r.k]);
/* The card index (data/cards.json, 35k cards) is loaded on first need: a page that shows cards, the first search,
   or the "cards with this keyword" list scrolling into view. Rule, keyword, glossary, topic pages and home don't wait. */
let CARDSP = null;
function ensureCards() {
  if (!CARDSP) CARDSP = (async () => {
    const cards = await loadCards();
    IDX = { cards: cards.json.cards, kw: cards.json.kw, slugs: cards.json.slugs || {}, n: cards.n, loc: {}, raw: {}, cx: cards.json.cx };
    const aw = new Set(awFromRules());
    ABILITY_WORDS = IDX.kw.filter(k => !R.keywords[k] && aw.has(k.toLowerCase().replace(/’/g, "'")));
    await tick();
    buildSlugs(cards.base);
    await tick();
    scheduleRender();
    await loadLang(settings.lang);
    if (settings.lang !== 'en') scheduleRender();
    decks.filter(d => d.entries.some(e => !cache[e.name.toLowerCase()])).forEach(syncDeck);
  })();
  return CARDSP;
}
function pageTitle() {        // tab / bookmark / search-result title for the current page
  const r = route, app = t('app');
  if (!R || r.p === 'home' || (!IDX && NEEDS_CARDS(r))) return t('title.home');
  const name = r.p === 'card' ? (r.ci != null ? locName(r.ci, settings.lang) : r.name) : r.p === 'kw' ? kwLabel(r.k) : r.p === 'rule' ? t('ruleN', { n: r.n })
    : r.p === 'gl' ? r.g : r.p === 'topic' ? cName(r.id) : r.p === 'x' ? [r.a, r.b].filter(Boolean).map(thingLabel).join(' × ') : CRUMB[r.p] ? t(CRUMB[r.p]) : '';
  return name ? name + ' – ' + app : app;
}
/* theme: '' follows the OS (CSS media query), 'dark' / 'light' force it. Tokens live in style.css. */
function applyTheme() {
  const th = prefs.theme || '', html = document.documentElement;
  if (th) html.dataset.theme = th; else delete html.dataset.theme;
  const dark = th ? th === 'dark' : !matchMedia('(prefers-color-scheme: light)').matches;
  document.querySelectorAll('meta[name=theme-color]').forEach(m => { m.content = dark ? '#12100e' : '#f8f5ef'; if (th) m.removeAttribute('media'); });
}
const DESK = matchMedia('(min-width:900px)');
function placeNav() {         // phone: fixed bottom bar; desktop: inside the header row, before the card-language button
  const nav = $('#nav'); if (!nav) return;
  if (DESK.matches) { if (nav.parentNode !== $('#bar .row1')) $('#bar .row1').insertBefore(nav, $('#langBtn')); }
  else if (nav.parentNode !== document.body) document.body.insertBefore(nav, $('#pop'));
}
DESK.addEventListener('change', placeNav);
function chrome() {           // static shell strings
  document.documentElement.lang = settings.ui;
  if (document.documentElement.dataset.ssr !== here()) document.title = pageTitle();   // the first page keeps the Worker's SEO title
  $('#logo').textContent = t('app');
  $('#q').placeholder = t('searchPh');
  $('#qkey').title = t('kbd.focus');
  $('#qhint').innerHTML = t('kbd.hint', { up: '<kbd>↑</kbd><kbd>↓</kbd>', enter: '<kbd>Enter</kbd>', esc: '<kbd>Esc</kbd>' });
  $('#qhint').classList.toggle('on', route.p === 'search');
  $('#back').setAttribute('aria-label', t('back'));
  $('#langBtn').textContent = t('cardsShort') + ' ' + SHORT[settings.lang];
  $('#langBtn').setAttribute('aria-label', $('#langBtn').textContent + ' – ' + t('cardLangBtn'));   // accessible name contains the visible text
  const nav = { search: ['/', 'nav.search', 'home|search'], rules: ['/rules', 'nav.rules', 'book|rule|gl'], kws: ['/keywords', 'nav.kws', 'keywords|kw'], topics: ['/topics', 'nav.topics', 'topics|topic'], decks: ['/decks', 'nav.decks', 'decks|deck|import'] };
  placeNav();
  $('#nav').innerHTML = Object.values(nav).map(([h, k, ps]) => `<a href="${h}"${ps.split('|').includes(route.p) ? ' class="on" aria-current="page"' : ''}>${t(k)}</a>`).join('');
}
function render() {
  const prev = route; route = parse(here());
  const KEEP = ['more', 'oracle', 'pick', 'pq', 'kf', 'edit', 'dq'];
  const strip = r => { const o = Object.assign({}, r); KEEP.forEach(k => delete o[k]); return JSON.stringify(o); };
  if (prev && strip(prev) === strip(route)) KEEP.forEach(k => { if (prev[k]) route[k] = prev[k]; });
  $('#back').hidden = route.p === 'home';
  document.body.classList.toggle('home', route.p === 'home');
  $('#bar').classList.toggle('theme-dark', route.p === 'home');      // the header floats over the (always dark) hero
  if (!STR.en) { if (!$('#view .ssr')) $('#view').innerHTML = '<p class="empty"><span class="spin"></span></p>'; return; }
  chrome();
  $('#crumb').textContent = CRUMB[route.p] ? t(CRUMB[route.p]) : '';
  if (!typing) $('#q').value = route.p === 'search' ? route.q : '';
  if (R && !IDX && NEEDS_CARDS(route)) ensureCards();
  if (!R || (!IDX && NEEDS_CARDS(route))) {
    if (route.p === 'home') { if (!$('#view .hero')) $('#view').innerHTML = pHome(); }
    else if (!$('#view .ssr')) $('#view').innerHTML = `<p class="empty"><span class="spin"></span>${t('loadingData')}</p>`;
    return;
  }
  const fixed = aliasFix(here()) || (/^\/deck\/[^/]+\/(regeln|karten)$/.test(here()) ? here().replace(/regeln$/, 'rules').replace(/karten$/, 'cards') : null);
  if (fixed) history.replaceState(null, '', fixed);
  const can = canonical(route);
  if (can && can !== here()) history.replaceState(null, '', can);
  const fn = { home: pHome, search: pSearch, card: pCard, kw: pKw, rule: pRule, gl: pGl, x: pX, book: pBook, keywords: pKeywords, decks: pDecks, deck: pDeck, import: pImport, settings: pSettings, topic: pTopic, topics: pTopics }[route.p] || pHome;
  $('#view').innerHTML = fn() + pageFoot();
  document.documentElement.style.setProperty('--bar-h', $('#bar').offsetHeight + 'px');
  // a search opened from a link (not while typing) with exactly one result jumps straight to it
  if (route.p === 'search' && !typing && !searchTyped) {
    const hits = [...$('#view').querySelectorAll('a.item, a.btn.primary.block')].filter(a => !a.closest('.pagefoot') && /^\/[^/]/.test(a.getAttribute('href')));   // internal links (paths since v2.14)
    if (hits.length === 1 && !$('#view').querySelector('button.more, .empty')) return go(hits[0].getAttribute('href'), true);
    const pq = RB.parseQuery(route.q || '');      // kw:<exact keyword name, any language> -> keyword page
    if (pq.f === 'kw') { const k = kwSearch(pq.q, 1)[0]; if (k && k.s === 0) return go(kwHref(k.k), true); }
    if (!pq.f && !pq.pair && IDX) {   // exact card name (any language) -> that card
      const nq = RB.norm(pq.q), c = RB.searchCards(IDX, pq.q, 2)[0], k = kwSearch(pq.q, 1)[0];
      if (c && !(k && k.s <= 1) && (IDX.n[c.i] === nq || RB.norm(c.name || '') === nq)) return go(cardHref(c.i), true);
    }
  }
  if (route.p === 'book' && route.focus) requestAnimationFrame(() => jumpTo('r-' + route.focus));
  const need = !IDX && $('#view [data-need-cards]');      // card list further down: load the index when it comes into view
  if (need) { if (window.IntersectionObserver) new IntersectionObserver((es, o) => { if (es.some(x => x.isIntersecting)) { o.disconnect(); ensureCards(); } }, { rootMargin: '0px' }).observe(need); else ensureCards(); }
  if (route.p === 'x' && (route.pick || !route.a || !route.b) && !typing) { const pi = $('#pickq'); if (pi && !('ontouchstart' in window)) pi.focus(); }
}
async function setUI(l) { if (l) prefs.ui = l; else delete prefs.ui; savePrefs(); await loadLocale(settings.ui); await loadLang(settings.lang); render(); }
async function setCardLang(l) { if (l) prefs.lang = l; else delete prefs.lang; savePrefs(); await loadLang(settings.lang); if (route.p === 'card') route.lang = null; render(); }

/* ---------- events ---------- */
document.addEventListener('click', async e => {
  const a = e.target.closest('a,button,.pop-scrim'); if (!a) return;
  if (a.classList.contains('pop-scrim')) return closePop();
  const d = a.dataset;
  if (d.t) { e.preventDefault(); return openPop(d.t); }
  if (d.act === 'theme') { if (d.v) prefs.theme = d.v; else delete prefs.theme; savePrefs(); applyTheme(); return render(); }
  if (d.act === 'zoom') { e.preventDefault(); return a.classList.toggle('big'); }
  if (d.act === 'toc') { const tb = $('#toc'); if (tb) { tb.open = true; jumpTo('toc'); } return; }
  const href = a.tagName === 'A' ? a.getAttribute('href') : null;
  if (href && href.startsWith('/') && !href.startsWith('//') && !a.target && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && !/\.[a-z0-9]+$/i.test(href)) {
    e.preventDefault(); return go(href, !!d.replace);
  }
  if (a.id === 'back') return history.length > 1 ? history.back() : go('/');
  if (a.id === 'langBtn') {
    const pc = $('.pop-card');
    pc.innerHTML = `<h3>${t('set.cardLang')}</h3><div class="chips gap-top">${Object.keys(LANGS).map(l => `<button class="chip${l === settings.lang ? ' on' : ''}" data-setlang="${l}">${LANGS[l]}</button>`).join('')}</div>
      <h3 class="gap-top">${t('set.ui')}</h3><div class="chips gap-top">${Object.keys(LOCALES).map(l => `<button class="chip${l === settings.ui ? ' on' : ''}" data-setui="${l}">${LOCALES[l]}</button>`).join('')}</div>
      <p class="hint">${t('pop.langHint')} <a href="/settings">${t('pop.more')}</a></p>`;
    $('#pop').hidden = false; return;
  }
  if (d.setlang) { closePop(); return setCardLang(d.setlang); }
  if (d.setui) { closePop(); return setUI(d.setui); }
  if (d.xf != null) { document.querySelectorAll('#xf .chip').forEach(c => c.classList.toggle('on', c === a)); return applyXFilter(); }
  if (d.jump) { const det = a.closest('details'); if (det) det.open = false; return jumpTo(d.jump); }
  if (d.pickid != null) {
    const side = route.pick || (!route.a ? 'a' : 'b');
    const na = side === 'a' ? d.pickid : route.a, nb = side === 'b' ? d.pickid : route.b;
    return go(xHref(na, nb), true);
  }
  switch (d.act) {
    case 'more': route.more = 1; return renderKeep();
    case 'txt': route.oracle = d.v === '1' ? 1 : 0; return renderKeep();
    case 'kf': route.kf = d.v; return renderKeep();
    case 'pick': route.pick = d.side; route.pq = ''; return renderKeep();
    case 'swap': return go(xHref(route.b, route.a), true);
    case 'share': return share();
    case 'clearcache': { const keep = new Set(decks.flatMap(x => x.entries.map(en => en.name.toLowerCase()))); Object.keys(cache).forEach(k => { if (!keep.has(k)) delete cache[k]; }); saveCache(); toast(t('set.cleared')); return render(); }
    case 'editdeck': { const on = !route.edit; if (route.tab !== 'cards') go('/deck/' + route.id + '/cards', true); route.edit = on ? 1 : 0; route.dq = ''; return render(); }
    case 'newdeck': { const d = { id: Date.now().toString(36), name: t('d.newName'), created: Date.now(), entries: [] }; decks.push(d); saveDeck(d); go('/deck/' + d.id + '/cards'); route.edit = 1; return render(); }
    case 'dcount': case 'dsec': {
      const d = decks.find(x => x.id === route.id), [n, sec] = a.closest('.drow').dataset.key.split('\u0001');
      const en = d && d.entries.find(x => x.name === n && x.section === sec); if (!en) return;
      en.count += parseInt(a.dataset.d, 10); saveDeck(d); return renderKeep();
    }
    case 'dadd': { const d = decks.find(x => x.id === route.id); if (!d) return; addToDeck(d, a.dataset.en); toast(t('d.added', { card: a.querySelector('.t').textContent, deck: d.name })); return renderKeep(); }
    case 'exportdeck': { const d = decks.find(x => x.id === route.id); try { await navigator.clipboard.writeText(deckText(d)); toast(t('d.copied')); } catch (err) { toast(t('d.copyFail')); } return; }
    case 'refreshdeck': {
      const d = decks.find(x => x.id === route.id); if (!d || !d.src) return; a.disabled = true;
      try { const j = await fetchDeckURL(d.src), r = await importDeck(d.name, j.text, () => { }, d.src); decks = decks.filter(x => x !== r.deck); d.entries = r.deck.entries; saveDeck(d, true); toast(t('d.refreshed')); }
      catch (err) { toast(err.message, 5000); }
      a.disabled = false; return render();
    }
    case 'addto': {        // card page: add this card to a deck (or a new one)
      const en = a.dataset.en; let d = decks.find(x => x.id === a.dataset.deck);
      if (!d) { d = { id: Date.now().toString(36), name: t('d.newName'), created: Date.now(), entries: [] }; decks.push(d); }
      addToDeck(d, en); closePop(); toast(t('d.added', { card: a.dataset.label || en, deck: d.name })); return;
    }
    case 'addtomenu': {
      const en = a.dataset.en, label = a.dataset.label;
      $('.pop-card').innerHTML = `<h3>${t('d.addTo')}</h3><div class="list">${decks.slice().sort((x, y) => (y.updated || y.created) - (x.updated || x.created)).map(d => { const has = d.entries.filter(x => x.name === en).reduce((s2, x) => s2 + x.count, 0);
        return `<button class="item" data-act="addto" data-deck="${d.id}" data-en="${esc(en)}" data-label="${esc(label)}"><span class="main"><span class="t">${esc(d.name)}</span><span class="s">${t('d.cards', { n: deckCount(d) })}${has ? ' · ' + t('d.has', { n: has }) : ''}</span></span><span class="r">＋</span></button>`; }).join('')}
        <button class="item" data-act="addto" data-deck="" data-en="${esc(en)}" data-label="${esc(label)}"><span class="main"><span class="t">${t('d.newWith')}</span></span><span class="r">＋</span></button></div>`;
      $('#pop').hidden = false; return;
    }
    case 'deldeck': {
      if (a.dataset.sure !== '1') { a.dataset.sure = '1'; a.textContent = t('d.deleteSure'); return; }
      decks = decks.filter(x => x.id !== route.id); LS.set('decks', decks); return go('/decks', true);
    }
    case 'doimport': {
      const st = $('#istat'); a.disabled = true;
      try {
        const raw = $('#dtext').value.trim(), stat = m => st.innerHTML = '<span class="spin"></span>' + esc(m);
        let name = $('#dname').value.trim(), text = raw, src = null;
        if (/^https?:\/\/\S+$/.test(raw)) { stat(t('i.fetching')); const j = await fetchDeckURL(raw); text = j.text; name = name || j.name; src = j.url; }
        const r = await importDeck(name, text, stat, src);
        if (r.lost.length) toast(t('i.notFound', { list: r.lost.slice(0, 3).join(', ') + (r.lost.length > 3 ? ' …' : '') }), 5000);
        go('/deck/' + r.deck.id, true);
      } catch (err) { st.textContent = t('i.error', { msg: err.message }); a.disabled = false; }
      return;
    }
  }
});
function renderKeep() { const y = window.scrollY; $('#view').innerHTML = ({ search: pSearch, card: pCard, kw: pKw, x: pX, keywords: pKeywords, deck: pDeck })[route.p]() + pageFoot(); window.scrollTo(0, y); }
document.addEventListener('change', e => {
  if (e.target.name === 'ui') setUI(e.target.value);
  if (e.target.name === 'stats') { if (e.target.checked) localStorage.removeItem('plausible_ignore'); else localStorage.setItem('plausible_ignore', 'true'); }
  if (e.target.name === 'lang') setCardLang(e.target.value);
  if (e.target.classList.contains('dsec')) {          // move a card between commander / deck / sideboard
    const d = decks.find(x => x.id === route.id), [n, sec] = e.target.closest('.drow').dataset.key.split('\u0001');
    const en = d && d.entries.find(x => x.name === n && x.section === sec); if (!en) return;
    const to = e.target.value, other = d.entries.find(x => x !== en && x.name === n && x.section === to);
    if (other) { other.count += en.count; en.count = 0; } else en.section = to;
    saveDeck(d); return renderKeep();
  }
  if (e.target.id === 'dren') { const d = decks.find(x => x.id === route.id); if (d && e.target.value.trim()) { d.name = e.target.value.trim(); saveDeck(d); render(); } }
  if (e.target.name === 'sl') { prefs.search = [...document.querySelectorAll('input[name=sl]:checked')].map(x => x.value); savePrefs(); settings.search.forEach(loadLang); }
});
/* Search while typing: the field itself is never touched by a render (typing = true), and results are
   rendered at most once per animation frame, after the browser has drawn the typed character. */
let qTimer = 0;
$('#q').addEventListener('focus', loadSearchLangs);
$('#q').addEventListener('input', () => {
  loadSearchLangs(); searchTyped = true;
  sel = -1;
  if (qTimer) return;
  qTimer = setTimeout(() => requestAnimationFrame(() => {
    qTimer = 0;
    const q = $('#q').value;
    typing = true;
    if (!q.trim()) { if (route.p === 'search') history.back(); typing = false; return; }
    const h = '/search/' + enc(q);
    if (route.p !== 'search') history.pushState(null, '', h); else history.replaceState(null, '', h);
    render(); typing = false;
  }), 60);
});
/* keyboard: ↑/↓ moves through the results while the cursor stays in the field, Enter opens, Esc leaves */
let sel = -1;
function resultItems() {
  const root = route.p === 'x' && $('#pickres') ? $('#pickres') : $('#view');
  return [...root.querySelectorAll('a.btn.primary.block, a.item, button.item, button.more')].filter(el => el.offsetParent !== null && !el.classList.contains('ext'));
}
function markSel(list) {
  list.forEach((el, i) => el.classList.toggle('ksel', i === sel));
  const el = list[sel]; if (!el) return;          // keep it visible below the sticky header
  const r = el.getBoundingClientRect(), top = $('#bar').offsetHeight + 8;
  if (r.top < top) window.scrollBy(0, r.top - top);
  else if (r.bottom > innerHeight - 8) window.scrollBy(0, r.bottom - innerHeight + 8);
}
function resultKeys(e) {
  const list = resultItems();
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    if (!list.length) return;
    e.preventDefault();
    sel = e.key === 'ArrowDown' ? Math.min(sel + 1, list.length - 1) : Math.max(sel - 1, -1);
    if (sel === -1) window.scrollTo(0, 0);
    markSel(list);
  } else if (e.key === 'Enter') {
    e.preventDefault();
    const el = list[sel >= 0 ? sel : 0];
    sel = -1;
    if (el) { e.target.blur(); el.click(); }
  } else if (e.key === 'Escape') {
    if (sel >= 0) { sel = -1; markSel(list); } else e.target.blur();
  }
}
$('#q').addEventListener('keydown', resultKeys);
document.addEventListener('keydown', e => { if (e.target.id === 'pickq') resultKeys(e); });
document.addEventListener('keydown', e => {      // '/' focuses the search from anywhere (like Scryfall/GitHub)
  if (e.key === '/' && !/INPUT|TEXTAREA/.test(document.activeElement.tagName)) { e.preventDefault(); const f = $('#hq') || $('#q'); f.focus(); f.select(); }
});
document.addEventListener('input', e => {
  if (e.target.id === 'hq') {      // hand over to the header search (hidden on home) and keep typing there
    const q = $('#q'), v = e.target.value; document.body.classList.remove('home');
    q.value = v; q.focus(); q.setSelectionRange(v.length, v.length); q.dispatchEvent(new Event('input')); return;
  }
  if (e.target.id === 'xq') return applyXFilter();
  if (e.target.id === 'dadd') { route.dq = e.target.value; $('#daddres').innerHTML = deckAddResults(e.target.value); return; }
  if (e.target.id === 'pickq') { sel = -1; route.pq = e.target.value; $('#pickres').innerHTML = pickResults(e.target.value); }
});
async function share() {
  const link = location.href, title = document.querySelector('h1') ? document.querySelector('h1').textContent.trim() : t('app');
  try { if (navigator.share) { await navigator.share({ title, url: link }); return; } } catch (e) { if (e.name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(link); toast(t('linkCopied')); } catch (e) { toast(link, 6000); }
}

/* ---------- migration ---------- */
function migrate() {
  try {
    // v2.0 stored every setting (incl. defaults); keep only real choices
    if (prefs.lang && !prefs.v) { if (prefs.lang === 'de' && detectCard() === 'de') delete prefs.lang; prefs.v = 2; savePrefs(); }
    const old = JSON.parse(localStorage.getItem('rb_decks') || 'null'), oc = JSON.parse(localStorage.getItem('rb_cards') || '{}');
    if (!old || !old.length || LS.get('migrated')) return;
    old.forEach(d => decks.push({ id: d.id, name: d.name, created: d.created, entries: d.entries.filter(e => oc[e.oid]).map(e => ({ name: oc[e.oid].name, count: e.count, section: e.section })) }));
    decks.forEach(d => d.cmd = (d.entries.find(e => e.section === 'Commander') || {}).name || '');
    LS.set('decks', decks); LS.set('migrated', 1);
  } catch (e) { }
}

/* ---------- start ---------- */
/* data/cards.json via cards-worker.js (parse + normalise off the main thread); same work inline as a fallback */
let DATAW = null, DATAW_ID = 0;
const DATAW_WAIT = new Map();
function dataWorker(msg) {      // -> Promise of the worker's answer, or null if there is no (working) worker
  if (DATAW === false || !window.Worker) return Promise.resolve(null);
  if (!DATAW) {
    try { DATAW = new Worker('cards-worker.js'); } catch (e) { DATAW = false; return Promise.resolve(null); }
    DATAW.onmessage = e => { const f = DATAW_WAIT.get(e.data.id); DATAW_WAIT.delete(e.data.id); if (f) f(e.data.error ? null : e.data); };
    DATAW.onerror = () => { DATAW = false; DATAW_WAIT.forEach(f => f(null)); DATAW_WAIT.clear(); };
  }
  const id = ++DATAW_ID; return new Promise(res => { DATAW_WAIT.set(id, res); DATAW.postMessage(Object.assign({ id }, msg)); });
}
async function loadCards() {
  const r = await dataWorker({ type: 'cards' });
  if (r && r.json) return r;
  const json = await loadJSON('data/cards.json'); await tick(); const idx = RB.makeCardIndex(json); return { json, n: idx.n, base: null };
}
const safeRender = () => { try { render(); } catch (e) { console.error('Rulebook: render failed', e); } };   // start-up must go on loading data even if one render throws
(async function start() {
  { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'data/symbols.css'; document.head.appendChild(l); }   // mana symbols: not render-blocking
  safeRender();
  if ('serviceWorker' in navigator) {
    // a new version takes over -> reload once, so nobody keeps running a stale build
    if (navigator.serviceWorker.controller) navigator.serviceWorker.addEventListener('controllerchange', () => { if (!window.__reloading) { window.__reloading = true; location.reload(); } });
    navigator.serviceWorker.register('sw.js').then(reg => {
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => { }); });
    }).catch(() => { });
  }
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
  migrate();
  await Promise.all([loadLocale('en'), loadLocale(settings.ui)]);
  safeRender();
  const [rules, rem, syms, conc, pop] = await Promise.all([loadJSON('data/rules.json'), loadJSON('data/reminders.json').catch(() => ({})), loadJSON('data/symbols.json').catch(() => ({})), loadJSON('data/concepts.json'), loadJSON('data/popular.json').catch(() => [])]);
  SYM = syms; POPULAR = pop;
  R = rules; REM = rem; RB.init(R); RBC.init(conc);
  const extra = {}; Object.keys(REM).forEach(k => Object.keys(REM[k]).forEach(l => { if (REM[k][l].name) extra[REM[k][l].name.toLowerCase()] = k; }));
  RB.buildLinker(extra);
  buildRuleSlugs();
  safeRender();                                          // everything that doesn't list cards is usable from here
  if (decks.length) (window.requestIdleCallback || setTimeout)(() => ensureCards(), { timeout: 10000 });   // keep saved decks in sync
})();
