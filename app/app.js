/* Regelbuch v2 – Regeldatenbank mit Karten. Statische PWA, keine Backend-Logik.
   Seiten: #/  #/suche/<q>  #/card/<name>[/<lang>]  #/kw/<name>  #/rule/<n>  #/gl/<term>
           #/x/<a>/<b> (Interaktion)  #/regeln[/<kap>[/<regel>]]  #/keywords  #/decks  #/deck/<id>  #/import  #/einstellungen */
'use strict';
const $ = (s, el = document) => el.querySelector(s);
const API = 'https://api.scryfall.com';
const VERSION = '2.0.0';
const LANGS = { en: 'English', de: 'Deutsch', fr: 'Français', it: 'Italiano', es: 'Español', pt: 'Português', ja: '日本語', ko: '한국어', ru: 'Русский', zhs: '简体中文', zht: '繁體中文' };
const SHORT = { en: 'EN', de: 'DE', fr: 'FR', it: 'IT', es: 'ES', pt: 'PT', ja: 'JA', ko: 'KO', ru: 'RU', zhs: '简', zht: '繁' };

/* ---------- storage ---------- */
const LS = {
  get(k, d) { try { const v = localStorage.getItem('rb2_' + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('rb2_' + k, JSON.stringify(v)); return true; } catch (e) { toast('Speicher voll – Karten-Cache in den Einstellungen leeren'); return false; } }
};
let settings = Object.assign({ lang: 'de', search: Object.keys(LANGS).filter(l => l !== 'en') }, LS.get('settings', {}));
let decks = LS.get('decks', []);
let cache = LS.get('cards', {});          // lower(EN name) -> card details
let recent = LS.get('recent', []);
const saveCache = () => {
  const keys = Object.keys(cache);
  if (keys.length > 600) {                // keep deck cards, drop oldest others
    const keep = new Set(decks.flatMap(d => d.entries.map(e => e.name.toLowerCase())));
    keys.filter(k => !keep.has(k)).sort((a, b) => (cache[a].t || 0) - (cache[b].t || 0)).slice(0, keys.length - 500).forEach(k => delete cache[k]);
  }
  LS.set('cards', cache);
};

/* ---------- data ---------- */
let R = null, REM = {}, IDX = null, KWN = {}, NAMEIDX = null;
const loadedLangs = new Set();
async function loadJSON(u) { const r = await fetch(u); if (!r.ok) throw new Error(u + ' ' + r.status); return r.json(); }
async function loadLang(l) {
  if (l === 'en' || loadedLangs.has(l) || !IDX) return;
  loadedLangs.add(l);
  try { RB.addLang(IDX, l, await loadJSON(`data/names-${l}.json`)); NAMEIDX = null; } catch (e) { loadedLangs.delete(l); }
}
function kwName(k, l) { return (l && l !== 'en' && REM[k] && REM[k][l] && REM[k][l].name) || null; }
function kwLabel(k) { const n = kwName(k, settings.lang); return n && n.toLowerCase() !== k.toLowerCase() ? n : k; }
function cardIdx(name) {       // EN name -> index row number
  if (!NAMEIDX) { NAMEIDX = new Map(); IDX.cards.forEach((c, i) => { NAMEIDX.set(RB.norm(c[0]), i); if (c[0].includes(' // ')) { const f = RB.norm(c[0].split(' // ')[0]); if (!NAMEIDX.has(f)) NAMEIDX.set(f, i); } }); }
  return NAMEIDX.get(RB.norm(name));
}
function locName(i, l) { return (l !== 'en' && IDX.raw[l] && IDX.raw[l][i]) || IDX.cards[i][0]; }
function rowKws(i) { const c = IDX.cards[i]; return { own: c[3].map(x => IDX.kw[x]), ment: (c[4] || []).map(x => IDX.kw[x]) }; }
let ABILITY_WORDS = [];

/* ---------- helpers ---------- */
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const enc = encodeURIComponent;
const sleep = ms => new Promise(r => setTimeout(r, ms));
let toastT;
function toast(m, ms = 2200) { const t = $('#toast'); t.textContent = m; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => t.hidden = true, ms); }
const sym = h => h.replace(/\{([^}]+)\}/g, (_, s) => `<span class="sym">${s.replace('/', '')}</span>`);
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
  return `<div class="rule${head ? ' h' : ''}${o.focus ? ' focus' : ''}" id="r-${n}"><a class="num" href="#/rule/${n}">${n}</a>${L(parts[0], { self: o.self, rules: true })}${parts.slice(1).map(p => `<span class="ex">${L(p, { self: o.self, rules: true })}</span>`).join('')}</div>`;
}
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
function pushRecent(id, label, sub) {
  recent = [{ id, label, sub }].concat(recent.filter(r => r.id !== id)).slice(0, 20); LS.set('recent', recent);
}

/* ---------- card details (Scryfall, cached) ---------- */
function makeCard(c) {
  const fs = faceList(c);
  return {
    name: c.name, oid: c.oracle_id || fs[0].oracle_id, id: c.id, set: c.set, cn: c.collector_number, t: Date.now(),
    faces: fs.map(f => ({ name: f.name, mana: f.mana_cost || '', type: f.type_line || c.type_line, oracle: f.oracle_text || '',
      pt: f.power != null ? f.power + '/' + f.toughness : (f.loyalty ? '[' + f.loyalty + ']' : (f.defense ? '<' + f.defense + '>' : '')),
      img: img(f, c, 'normal'), sm: img(f, c, 'small') })),
    kw: c.keywords || [], rulings: null, prints: {}
  };
}
function makePrint(p) {
  return { name: faceList(p).map(f => f.printed_name || f.name).join(' // '), set: p.set,
    faces: faceList(p).map(f => ({ name: f.printed_name || f.name, type: f.printed_type_line || f.type_line, text: f.printed_text || f.oracle_text || '', img: img(f, p, 'normal'), sm: img(f, p, 'small') })) };
}
async function getCard(name) {
  const k = name.toLowerCase();
  if (cache[k]) return cache[k];
  if (!navigator.onLine) return null;
  const r = await sf('/cards/named?exact=' + enc(name));
  if (!r.ok) return null;
  const c = makeCard(await r.json());
  cache[c.name.toLowerCase()] = c; if (c.name.toLowerCase() !== k) cache[k] = c;
  saveCache(); return c;
}
async function getPrint(c, l) {
  if (l === 'en') return null;
  if (c.prints[l] !== undefined) return c.prints[l];
  if (!navigator.onLine) return null;
  const r = await sf(`/cards/search?unique=prints&order=released&dir=desc&q=${enc('oracleid:' + c.oid + ' lang:' + l)}`);
  c.prints[l] = r.ok ? makePrint((await r.json()).data[0]) : 0;
  saveCache(); return c.prints[l];
}
async function getRulings(c) {
  if (c.rulings || !navigator.onLine) return c.rulings;
  try { const r = await sf(`/cards/${c.id}/rulings`); if (r.ok) { c.rulings = (await r.json()).data.map(x => ({ d: x.published_at, t: x.comment })); saveCache(); } } catch (e) { }
  return c.rulings;
}
function prefetchImages(urls) {
  if (!window.caches) return;
  (async () => { const ch = await caches.open('rb-img'); for (const u of [...new Set(urls.filter(Boolean))]) { try { if (!(await ch.match(u))) { const r = await fetch(u, { mode: 'cors' }); if (r.ok) await ch.put(u, r); } } catch (e) { } await sleep(30); } })();
}

/* ---------- routing ---------- */
let route = { p: 'home' };
function parse(h) {
  const s = h.replace(/^#\/?/, '').split('/').map(x => { try { return decodeURIComponent(x); } catch (e) { return x; } });
  const p = s[0] || 'home';
  switch (p) {
    case 'suche': return { p: 'search', q: s.slice(1).join('/') };
    case 'card': return { p: 'card', name: s[1], lang: s[2] || null };
    case 'kw': return { p: 'kw', k: s.slice(1).join('/') };
    case 'rule': return { p: 'rule', n: s[1] };
    case 'gl': return { p: 'gl', g: s.slice(1).join('/') };
    case 'x': return { p: 'x', a: s[1] || null, b: s[2] || null };
    case 'regeln': return { p: 'book', ch: s[1] || null, focus: s[2] || null };
    case 'deck': return { p: 'deck', id: s[1], tab: s[2] || 'regeln' };
    case 'keywords': case 'decks': case 'import': case 'einstellungen': return { p };
    default: return { p: 'home' };
  }
}
function go(hash, replace) {
  if (!hash.startsWith('#')) hash = '#' + hash;
  if (location.hash === hash) return render();
  history[replace ? 'replaceState' : 'pushState'](null, '', hash);
  closePop(); render(); window.scrollTo(0, 0);
}
window.addEventListener('popstate', () => { closePop(); render(); });

/* ---------- popover (5etools-style quick look) ---------- */
function openPop(id) {
  const [t, ...rest] = id.split(':'), v = rest.join(':');
  let h = '', open = '';
  if (t === 'kw') {
    const kw = R.keywords[v], rem = REM[v] || {}, l = settings.lang;
    const local = kwName(v, l);
    h = `<div class="kicker">${kw ? (kw.kind === 'action' ? 'Keyword Action' : 'Keyword Ability') + ' · ' + kw.sec : RB.isAbilityWord(v) ? 'Ability Word' : 'Keyword'}</div><h3>${esc(v)}${local ? ` <span class="sub">· ${esc(local)}</span>` : ''}</h3>` +
      (rem[l] && l !== 'en' ? remHTML(rem[l], l, 'kw:' + v) : '') + (rem.en ? remHTML(rem.en, 'en', 'kw:' + v) : '') +
      (!(rem.en && rem.en.text) && kw ? ruleHTML(RB.section(kw.sec)[1] || kw.sec) : '') + (!kw && RB.isAbilityWord(v) ? '<p class="hint">Ability Words haben keine eigene Regel.</p>' : '');
    open = '#/kw/' + enc(v);
  } else if (t === 'gl') {
    h = `<div class="kicker">Glossar</div><h3>${esc(v)}</h3><div class="rule">${L(R.glossary[v] || '', { self: id }).replace(/\n/g, '<br>')}</div>`;
    open = '#/gl/' + enc(v);
  } else if (t === 'rule') {
    if (!R.rules[v]) return;
    h = `<div class="kicker">Regel</div>` + ruleHTML(v);
    open = '#/rule/' + v;
  } else if (t === 'card') { return go('#/card/' + enc(v)); }
  const pc = $('.pop-card');
  pc.innerHTML = h + `<div class="actions"><a class="btn primary" href="${open}">Öffnen</a><a class="btn" href="#/x/${enc(id)}">Interagiert mit …</a></div>`;
  $('#pop').hidden = false; pc.scrollTop = 0;
}
function closePop() { $('#pop').hidden = true; }
function remHTML(x, l, self) { if (!x || !x.text) return ''; return `<div class="rem"><span class="lang">${SHORT[l]}</span>${L(x.text, { self })}<small>Reminder Text · ${esc(x.card)} (${esc((x.set || '').toUpperCase())}, ${esc((x.date || '').slice(0, 4))})</small></div>`; }

/* ---------- pages ---------- */
function pHome() {
  const n = decks.length;
  return `<div class="tiles">
    <a class="tile" href="#/regeln"><b>Regelwerk</b><span>Comprehensive Rules · ${Object.keys(R.sections).length} Teile</span></a>
    <a class="tile" href="#/keywords"><b>Keywords</b><span>${Object.keys(R.keywords).length} + ${ABILITY_WORDS.length} Ability Words</span></a>
    <a class="tile" href="#/x"><b>Interaktion</b><span>Wie wirkt X mit Y?</span></a>
    <a class="tile" href="#/decks"><b>Decks</b><span>${n ? n + ' gespeichert' : 'Decklist importieren'}</span></a>
  </div>` +
    (recent.length ? `<h2>Zuletzt angesehen</h2><div class="list">${recent.slice(0, 10).map(r => `<a class="item" href="${r.id}"><span class="main"><span class="t">${esc(r.label)}</span>${r.sub ? `<span class="s">${esc(r.sub)}</span>` : ''}</span><span class="r">›</span></a>`).join('')}</div>` : '') +
    `<h2>Suchtipps</h2><div class="list" style="padding:10px 12px;font-size:14px;color:var(--mut)">
      <div><span class="kbd">sonnenring</span> Karten in jeder Sprache</div>
      <div style="margin-top:6px"><span class="kbd">deathtouch + indestructible</span> Interaktion</div>
      <div style="margin-top:6px"><span class="kbd">kw:</span> <span class="kbd">r:</span> <span class="kbd">t:equipment</span> <span class="kbd">g:</span> nur Keywords, Regeln, Kartentyp, Glossar</div>
      <div style="margin-top:6px"><span class="kbd">704.5g</span> Regelnummer</div></div>` +
    `<p class="foot">Regeln: Comprehensive Rules, Stand ${esc(R.effective)} (englisch, verbindlich). Karten, Übersetzungen, Rulings und Bilder: Scryfall. Reminder Text: gedruckte Karten. Inoffizielles Fan-Werkzeug, nicht von Wizards of the Coast. Version ${VERSION} · <a href="#/einstellungen">Einstellungen</a></p>`;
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
    const t = R.rules[n].toLowerCase(), phrase = t.includes(lc), all = words.length > 1 && words.every(w => t.includes(w));
    if (!phrase && !all) return;
    const head = (R.titles[n.slice(0, 3)] || '').toLowerCase();
    let s = (phrase ? 3 : 1) + (t.split(lc).length - 1);
    if (words.some(w => head.startsWith(w.slice(0, 5)))) s += 3;
    if (/^\d{3}\.\d+$/.test(n)) s += 1;
    if (n[0] === '8' || n[0] === '9') s -= 1;
    hits.push([s, n, i]);
  });
  hits.sort((a, b) => b[0] - a[0] || a[2] - b[2]);
  if (Object.keys(RS).length > 40) RS = {};
  return (RS[lc] = hits.map(h => h[1]));
}
function snippet(t, lc) { t = t.split('\n')[0]; const i = Math.max(0, t.toLowerCase().indexOf(lc)); const a = Math.max(0, i - 40); return (a ? '… ' : '') + t.slice(a, a + 140) + (t.length > a + 140 ? ' …' : ''); }
function cardRow(i, viaLang, viaName) {
  const c = IDX.cards[i], l = settings.lang, ln = locName(i, l);
  const title = viaLang && viaLang !== 'en' && viaLang !== l ? viaName : ln;
  const sub = (title !== c[0] ? c[0] + ' · ' : '') + c[1];
  return `<a class="item" href="#/card/${enc(c[0])}"><span class="main"><span class="t">${esc(title)}${viaLang && viaLang !== 'en' && viaLang !== l ? `<span class="badge">${SHORT[viaLang]}</span>` : ''}</span><span class="s">${esc(sub)}</span></span><span class="r">${mana(c[2])}</span></a>`;
}
function kwRow(k, via) {
  const kw = R.keywords[k], local = kwName(k, via && via !== 'en' ? via : settings.lang);
  return `<a class="item" href="#/kw/${enc(k)}"><span class="main"><span class="t">${esc(k)}${local && local.toLowerCase() !== k.toLowerCase() ? ` <span style="color:var(--mut);font-weight:400">· ${esc(local)}</span>` : ''}</span><span class="s">${kw ? kw.sec + ' · ' + (kw.kind === 'action' ? 'Keyword Action' : 'Keyword Ability') : 'Ability Word'}</span></span><span class="r">›</span></a>`;
}
function resolveThing(q) {     // free text -> thing id (kw:/card:/rule:)
  const t = q.trim(); if (!t) return null;
  if (/^\d{3}(\.\d+[a-z]?)?$/.test(t) && R.rules[t]) return 'rule:' + t;
  const k = kwSearch(t, 1)[0]; if (k && k.s <= 1) return 'kw:' + k.k;
  const c = RB.searchCards(IDX, t, 1)[0]; if (c) return 'card:' + IDX.cards[c.i][0];
  return k ? 'kw:' + k.k : null;
}
function thingLabel(id) {
  if (!id) return '';
  const [t, ...r] = id.split(':'), v = r.join(':');
  if (t === 'card') { const i = cardIdx(v); return i != null ? locName(i, settings.lang) : v; }
  if (t === 'rule') return 'Regel ' + v;
  return t === 'kw' ? kwLabel(v) : v;
}
function pSearch() {
  const raw = route.q || '', pq = RB.parseQuery(raw), q = pq.q || '';
  let h = '';
  if (pq.pair) {
    const a = resolveThing(pq.pair[0]), b = resolveThing(pq.pair[1]);
    if (a && b) h += `<a class="btn primary block" href="#/x/${enc(a)}/${enc(b)}">Interaktion: ${esc(thingLabel(a))} × ${esc(thingLabel(b))} ›</a>`;
    else h += `<p class="hint">Für eine Interaktion beide Seiten angeben, z. B. <span class="kbd">deathtouch + indestructible</span>.</p>`;
    return h;
  }
  if (q.length < 1) return '<p class="hint">Tippe einen Begriff.</p>';
  const lc = q.toLowerCase(), f = pq.f;
  if (!f && /^\d{3}(\.\d+[a-z]?)?$/.test(lc) && R.rules[lc]) h += `<h2>Regel</h2><div class="list"><a class="item" href="#/rule/${lc}"><span class="main"><span class="t">${lc} ${esc(heading(lc))}</span><span class="s">${esc(R.rules[lc].slice(0, 120))}</span></span></a></div>`;
  if (!f || f === 'kw') { const ks = kwSearch(q, f ? 40 : 6); if (ks.length) h += `<h2>Keywords</h2><div class="list">${ks.map(x => kwRow(x.k, x.via)).join('')}</div>`; }
  if (!f || f === 't') {
    let cs;
    if (f === 't') { const t = q.toLowerCase(); cs = []; for (let i = 0; i < IDX.cards.length && cs.length < 60; i++) if (IDX.cards[i][1].toLowerCase().includes(t)) cs.push({ i }); }
    else cs = RB.searchCards(IDX, q, 40);
    if (cs.length) h += `<h2>Karten <span class="n">${cs.length >= 40 ? '40+' : cs.length}</span></h2><div class="list">${cs.slice(0, route.more ? 40 : 10).map(x => cardRow(x.i, x.lang, x.name)).join('')}${cs.length > 10 && !route.more ? `<button class="more" data-act="more">Alle ${cs.length >= 40 ? '40+' : cs.length} anzeigen</button>` : ''}</div>`;
  }
  if ((!f || f === 'r') && q.length >= 3) {
    const rs = ruleSearch(lc);
    if (rs.length) h += `<h2>In den Regeln <span class="n">${rs.length}</span></h2><div class="list">${rs.slice(0, f ? 30 : 6).map(n => `<a class="item" href="#/rule/${n}"><span class="main"><span class="t">${n} ${esc(heading(n))}</span><span class="s">${esc(snippet(R.rules[n], lc))}</span></span></a>`).join('')}</div>`;
  }
  if ((!f || f === 'g') && q.length >= 3) {
    const gs = Object.keys(R.glossary).filter(g => g.toLowerCase().includes(lc) || lc.split(' ').includes(g.toLowerCase())).slice(0, f ? 40 : 5);
    if (gs.length) h += `<h2>Glossar</h2><div class="list">${gs.map(g => `<a class="item" href="#/gl/${enc(g)}"><span class="main"><span class="t">${esc(g)}</span><span class="s">${esc(R.glossary[g].split('\n')[0])}</span></span></a>`).join('')}</div>`;
  }
  return h || `<p class="empty">Nichts gefunden für „${esc(q)}“.</p>`;
}
function heading(n) {
  const top = n.slice(0, 3), mid = (n.match(/^\d{3}\.\d+/) || [])[0];
  const t = mid && R.rules[mid] && R.rules[mid].length < 45 && !/\.$/.test(R.rules[mid]) ? R.rules[mid] : '';
  return '· ' + (R.titles[top] || '') + (t && t !== R.titles[top] ? ' › ' + t : '');
}

/* --- card --- */
const TYPE_RULES = [['Equipment', '301.5'], ['Vehicle', '301.7'], ['Fortification', '301.6'], ['Aura', '303.4'], ['Saga', '714'], ['Class', '716'], ['Case', '719'], ['Room', '709.5'], ['Siege', '310.11'],
  ['Artifact', '301'], ['Creature', '302'], ['Enchantment', '303'], ['Instant', '304'], ['Land', '305'], ['Planeswalker', '306'], ['Sorcery', '307'], ['Kindred', '308'], ['Battle', '310'], ['Legendary', '205.4d']];
function typeRules(typeLine) { return TYPE_RULES.filter(([t, n]) => new RegExp('\\b' + t + '\\b').test(typeLine) && R.rules[n]).map(([t, n]) => [t, n]); }
function pCard() {
  const name = route.name, i = cardIdx(name), c = cache[(name || '').toLowerCase()];
  const l = route.lang || settings.lang;
  if (i == null && !c) { loadCardThenRender(name); return `<p class="empty"><span class="spin"></span>Karte laden …</p>`; }
  const row = i != null ? IDX.cards[i] : null, en = row ? row[0] : c.name;
  const p = c && l !== 'en' ? c.prints[l] : null;
  if (!c) loadCardThenRender(en);
  else if (l !== 'en' && p === undefined) getPrint(c, l).then(() => isRoute('card', name) && render());
  if (c && c.rulings == null) getRulings(c).then(() => isRoute('card', name) && render());
  const locN = p ? p.name : (i != null ? locName(i, l) : en);
  pushRecent('#/card/' + enc(en), locN, row ? row[1] : '');
  const kws = row ? rowKws(i) : { own: (c.kw || []).map(k => RB.crName(k) || k), ment: [] };
  const avail = ['en'].concat(row ? Object.keys(IDX.raw).filter(x => IDX.raw[x][i]) : []).concat(c ? Object.keys(c.prints).filter(x => c.prints[x]) : []);
  const langs = [...new Set(['en', l].concat(avail))];
  const showOracle = l === 'en' || route.oracle || (c && p === 0);
  const faces = c ? (showOracle || !p ? c.faces.map(f => ({ name: f.name, type: f.type, text: f.oracle, img: f.img })) : p.faces) : null;
  const image = c ? ((p && p.faces[0].img) || c.faces[0].img) : null;
  const extraKw = {};   // link printed keyword names of this language
  return `<div class="cardhead"><div>${image ? `<img class="cardimg" src="${esc(image)}" alt="">${c.faces.length > 1 && c.faces[1].img ? `<img class="cardimg" style="margin-top:8px" src="${esc((p && p.faces[1] && p.faces[1].img) || c.faces[1].img)}" alt="">` : ''}` : ''}</div><div>
    <div class="kicker">Karte</div><h1>${esc(locN)} ${mana(row ? row[2] : c.faces[0].mana)}</h1>
    <p class="sub">${locN !== en ? esc(en) + ' · ' : ''}${esc(row ? row[1] : c.faces.map(f => f.type).join(' // '))}</p>
    <div class="langs">${langs.map(x => `<a class="chip${x === l ? ' on' : ''}" href="#/card/${enc(en)}/${x}" data-replace="1">${SHORT[x]}</a>`).join('')}</div>
    ${c ? (l !== 'en' && p ? `<div class="seg"><button data-act="txt" data-v="0" class="${!showOracle ? 'on' : ''}">${esc(LANGS[l])} (gedruckt)</button><button data-act="txt" data-v="1" class="${showOracle ? 'on' : ''}">Oracle (verbindlich)</button></div>` : (l !== 'en' && p === 0 ? `<p class="hint">Keine Ausgabe auf ${esc(LANGS[l])} – Oracle-Text.</p>` : ''))
      + faces.map((f, j) => `<div class="ctext"><span class="tl">${faces.length > 1 ? esc(f.name) + ' · ' : ''}${esc(f.type || '')}</span>${L(f.text, { once: false }) || '<i>kein Text</i>'}${c.faces[j] && c.faces[j].pt ? `<span class="pt">${esc(c.faces[j].pt)}</span>` : ''}</div>`).join('')
      : `<p class="hint">${navigator.onLine ? '<span class="spin"></span>Kartentext laden …' : 'Kartentext offline nicht gespeichert.'}</p>`}
    <div class="actions"><a class="btn primary" href="#/x/${enc('card:' + en)}">Interagiert mit …</a><button class="btn" data-act="share">Teilen</button></div>
  </div></div>` +
    (kws.own.length || kws.ment.length ? `<h2>Keywords</h2><div class="list">${kws.own.map(k => kwLine(k, false)).join('')}${kws.ment.map(k => kwLine(k, true)).join('')}</div>` : '') +
    (row || c ? (() => { const tr = typeRules(row ? row[1] : c.faces[0].type); return tr.length ? `<h2>Regeln zum Kartentyp</h2><div class="chips">${tr.map(([t, n]) => `<a class="chip" href="#/rule/${n}">${esc(t)} <b>${n}</b></a>`).join('')}</div>` : ''; })() : '') +
    `<h2>Rulings</h2>` + (c && c.rulings ? (c.rulings.length ? `<div class="list" style="padding:0 12px">${c.rulings.map(r => `<div class="ruling"><small>${esc(r.d)}</small>${L(r.t)}</div>`).join('')}</div>` : '<p class="hint">Keine Rulings.</p>') : `<p class="hint">${navigator.onLine ? '<span class="spin"></span>laden …' : 'Offline nicht verfügbar.'}</p>`) +
    decksWith(en);
}
function kwLine(k, m) {
  const rem = REM[k] || {}, l = settings.lang, x = (rem[l] && rem[l].text) ? rem[l] : rem.en, kw = R.keywords[k];
  return `<a class="item" href="#/kw/${enc(k)}"><span class="main"><span class="t">${esc(kwLabel(k))}${kwLabel(k) !== k ? ` <span style="color:var(--mut);font-weight:400">· ${esc(k)}</span>` : ''}${m ? '<span class="badge">erwähnt</span>' : ''}</span><span class="s">${x && x.text ? esc(x.text.replace(/^[^(（]*[(（]/, '').replace(/[)）]\s*$/, '')) : kw ? 'Regel ' + kw.sec : 'Ability Word'}</span></span><span class="r">›</span></a>`;
}
function decksWith(en) {
  const ds = decks.filter(d => d.entries.some(e => e.name === en));
  return ds.length ? `<h2>In deinen Decks</h2><div class="chips">${ds.map(d => `<a class="chip" href="#/deck/${d.id}">${esc(d.name)}</a>`).join('')}</div>` : '';
}
const loading = new Set();
async function loadCardThenRender(name) {
  if (!name || loading.has(name)) return; loading.add(name);
  try { const c = await getCard(name); if (c) { prefetchImages([c.faces[0].img]); } } finally { loading.delete(name); }
  if (route.p === 'card' || route.p === 'x') render();
}
const isRoute = (p, v) => route.p === p && (route.name === v || route.k === v);

/* --- keyword --- */
function pKw() {
  const k = route.k, kw = R.keywords[k], rem = REM[k] || {}, l = settings.lang;
  const isAW = !kw && (RB.isAbilityWord(k) || ABILITY_WORDS.includes(k));
  pushRecent('#/kw/' + enc(k), kwLabel(k), kw ? 'Keyword · ' + kw.sec : 'Ability Word');
  const kwi = IDX.kw.indexOf(k);
  const withIt = [], grants = [];
  if (kwi >= 0) IDX.cards.forEach((c, i) => { if (c[3].includes(kwi)) withIt.push(i); else if ((c[4] || []).includes(kwi)) grants.push(i); });
  const names = Object.keys(LANGS).filter(x => x !== 'en' && kwName(k, x)).map(x => `<span class="chip sm${x === l ? ' on' : ''}">${SHORT[x]} · ${esc(kwName(k, x))}</span>`).join('');
  const lim = route.more ? 200 : 12;
  return `<div class="kicker">${kw ? (kw.kind === 'action' ? 'Keyword Action' : 'Keyword Ability') + ' · Regel ' + kw.sec : isAW ? 'Ability Word' : 'Keyword'}</div><h1>${esc(k)}</h1>` +
    (names ? `<div class="chips" style="margin:6px 0 10px">${names}</div>` : '') +
    (rem[l] && l !== 'en' ? remHTML(rem[l], l, 'kw:' + k) : '') + (rem.en ? remHTML(rem.en, 'en', 'kw:' + k) : '') +
    `<div class="actions"><a class="btn primary" href="#/x/${enc('kw:' + k)}">Interagiert mit …</a><button class="btn" data-act="share">Teilen</button></div>` +
    (kw ? `<h2>Comprehensive Rules <span class="binding">· verbindlich</span></h2>${RB.section(kw.sec).map(n => ruleHTML(n, { self: 'kw:' + k })).join('')}`
      : isAW ? `<h2>Regel</h2><p class="hint">Ability Words haben keine eigene Regel – es gilt der Kartentext.</p>${ruleHTML('207.2c')}`
        : `<p class="hint">Noch kein Abschnitt in den Comprehensive Rules (Stand ${esc(R.effective)}) – vermutlich eine neue Mechanik.</p>`) +
    (withIt.length ? `<h2>Karten mit ${esc(k)} <span class="n">${withIt.length}</span></h2><div class="list">${withIt.slice(0, lim).map(i => cardRow(i)).join('')}${withIt.length > lim ? `<button class="more" data-act="more">Mehr anzeigen</button>` : ''}</div>` : '') +
    (grants.length ? `<h2>Karten, die ${esc(k)} nennen oder verleihen <span class="n">${grants.length}</span></h2><div class="list">${grants.slice(0, route.more ? 200 : 6).map(i => cardRow(i)).join('')}</div>` : '');
}

/* --- rule / glossary --- */
function pRule() {
  const n = route.n;
  if (!R.rules[n]) return '<p class="empty">Regel nicht gefunden.</p>';
  const par = /^\d{3}\.\d+[a-z]$/.test(n) ? RB.parentOf(n) : n, nums = RB.subtree(par);
  pushRecent('#/rule/' + n, 'Regel ' + n, (R.titles[n.slice(0, 3)] || ''));
  const big = /^\d{3}$/.test(par) && nums.length > 40;
  const kws = Object.keys(R.keywords).filter(k => !R.keywords[k].sec.startsWith(n.slice(0, 3) + '.') && new RegExp('\\b' + k.toLowerCase() + '\\b').test(nums.map(x => R.rules[x]).join(' ').toLowerCase())).slice(0, 16);
  return `<div class="kicker">Regel · ${esc(R.titles[n.slice(0, 3)] || '')}</div><h1>${n}</h1>
    <div class="actions"><a class="btn primary" href="#/x/${enc('rule:' + n)}">Interagiert mit …</a><a class="btn" href="#/regeln/${n.slice(0, 3)}/${n}">Im Regelwerk</a><button class="btn" data-act="share">Teilen</button></div>` +
    (big ? `<div class="list">${nums.filter(x => /^\d{3}(\.\d+)?$/.test(x)).map(x => `<a class="item" href="#/rule/${x}"><span class="main"><span class="t">${x} ${esc(R.rules[x].split('\n')[0].slice(0, 80))}</span></span></a>`).join('')}</div>`
      : nums.map(x => ruleHTML(x, { focus: x === n && n !== par })).join('')) +
    (kws.length ? `<h2>Erwähnte Keywords</h2><div class="chips">${kws.map(k => `<a class="chip" href="#/kw/${enc(k)}">${esc(kwLabel(k))}</a>`).join('')}</div>` : '');
}
function pGl() {
  const g = route.g; if (!R.glossary[g]) return '<p class="empty">Begriff nicht gefunden.</p>';
  pushRecent('#/gl/' + enc(g), g, 'Glossar');
  return `<div class="kicker">Glossar</div><h1>${esc(g)}</h1><div class="rule">${L(R.glossary[g], { self: 'gl:' + g }).replace(/\n/g, '<br>')}</div>
    <div class="actions"><a class="btn" href="#/regeln/glossar">Ganzes Glossar</a><button class="btn" data-act="share">Teilen</button></div>`;
}

/* --- interaction --- */
function thing(id) {      // -> {kws, rule, card(index row), label, kind}
  if (!id) return null;
  const [t, ...r] = id.split(':'), v = r.join(':');
  if (t === 'kw') return { kind: 'Keyword', label: kwLabel(v), sub: v !== kwLabel(v) ? v : (R.keywords[v] ? R.keywords[v].sec : ''), kws: R.keywords[v] ? [v] : [], aw: !R.keywords[v] ? v : null };
  if (t === 'rule') return { kind: 'Regel', label: v, sub: (R.titles[v.slice(0, 3)] || ''), kws: [], rule: v };
  if (t === 'card') {
    const i = cardIdx(v); if (i == null) return { kind: 'Karte', label: v, kws: [], name: v };
    const k = rowKws(i);
    return { kind: 'Karte', label: locName(i, settings.lang), sub: IDX.cards[i][1], name: IDX.cards[i][0], own: k.own, ment: k.ment, kws: k.own.concat(k.ment).filter(x => R.keywords[x]) };
  }
  return null;
}
function sideHTML(id, which) {
  const t = thing(id);
  if (!t) return `<button class="side empty" data-act="pick" data-side="${which}">+ wählen</button>`;
  const chips = t.own ? t.own.map(k => `<span class="chip sm">${esc(kwLabel(k))}</span>`).concat(t.ment.map(k => `<span class="chip sm m">${esc(kwLabel(k))}</span>`)).join('') : '';
  return `<button class="side" data-act="pick" data-side="${which}"><span class="k">${t.kind}</span><b>${esc(t.label)}</b>${t.sub ? `<span class="sub" style="display:block;margin:2px 0 0;font-size:12.5px">${esc(t.sub)}</span>` : ''}${chips ? `<span class="chips">${chips}</span>` : ''}</button>`;
}
function pX() {
  const a = route.a, b = route.b, picking = route.pick || (!a ? 'a' : !b ? 'b' : null);
  let h = `<div class="kicker">Interaktion</div><div class="pair">${sideHTML(a, 'a')}<span class="times">×</span>${sideHTML(b, 'b')}</div>`;
  if (picking) {
    const pq = route.pq || '';
    h += `<input id="pickq" class="field" placeholder="${picking === 'a' ? 'Erste' : 'Zweite'} Seite: Karte, Keyword oder Regelnummer" value="${esc(pq)}" autocomplete="off">`;
    h += `<div id="pickres">${pickResults(pq)}</div>`;
    return h;
  }
  const A = thing(a), B = thing(b);
  pushRecent(`#/x/${enc(a)}/${enc(b)}`, `${A.label} × ${B.label}`, 'Interaktion');
  [A, B].forEach(t => { if (t.name && !cache[t.name.toLowerCase()]) loadCardThenRender(t.name); });
  const ranked = RB.interact(A, B);
  const lim = route.more ? 30 : 8;
  if (!ranked.length) {
    h += `<p class="hint">Keine Regeln gefunden. ${[A, B].filter(t => t.kind === 'Karte' && !t.kws.length).map(t => `„${esc(t.label)}“ hat keine Keywords mit eigener Regel – die Wechselwirkung ergibt sich aus dem Kartentext.`).join(' ')}</p>`;
  } else {
    h += `<h2>Möglicherweise relevante Regeln</h2><div class="ranked">${ranked.slice(0, lim).map(r => `<div class="rr"><div class="why">${r.why.slice(0, 2).map(w => `<span>${esc(w)}</span>`).join('')}</div>${ruleHTML(r.n)}</div>`).join('')}</div>` +
      (ranked.length > lim ? `<button class="btn block ghost" data-act="more">Weitere ${ranked.length - lim} Regeln</button>` : '') +
      `<p class="note">Rangfolge nach Querverweisen und gemeinsamen Begriffen – ein Hinweis, keine Entscheidung. Verbindlich sind die vollständigen Regeln.</p>`;
  }
  // rulings that mention the other side
  const rul = [];
  [[A, B], [B, A]].forEach(([x, y]) => {
    const c = x.name && cache[x.name.toLowerCase()]; if (!c) return;
    if (c.rulings == null) { getRulings(c).then(() => route.p === 'x' && render()); return; }
    const terms = (y.kws || []).concat(y.aw ? [y.aw] : []).map(k => k.toLowerCase()).concat(y.name ? [y.name.toLowerCase()] : []).concat(y.rule ? [y.rule] : []);
    c.rulings.filter(r => terms.some(t => r.t.toLowerCase().includes(t))).forEach(r => rul.push([x.label, r]));
  });
  if (rul.length) h += `<h2>Rulings</h2><div class="list" style="padding:0 12px">${rul.map(([who, r]) => `<div class="ruling"><small>${esc(who)} · ${esc(r.d)}</small>${L(r.t)}</div>`).join('')}</div>`;
  const secs = [...new Set(A.kws.concat(B.kws))];
  if (secs.length || A.rule || B.rule) h += `<h2>Vollständige Abschnitte</h2>` + secs.map(k => `<details class="box"><summary>${esc(k)} · ${R.keywords[k].sec}</summary><div class="in">${RB.section(R.keywords[k].sec).map(n => ruleHTML(n, { self: 'kw:' + k })).join('')}</div></details>`).join('') +
    [A.rule, B.rule].filter(Boolean).map(n => `<details class="box"><summary>Regel ${n}</summary><div class="in">${RB.subtree(/^\d{3}\.\d+[a-z]$/.test(n) ? RB.parentOf(n) : n).slice(0, 60).map(x => ruleHTML(x, { focus: x === n })).join('')}</div></details>`).join('');
  h += `<div class="actions"><button class="btn" data-act="swap">Seiten tauschen</button><button class="btn" data-act="share">Teilen</button></div>`;
  return h;
}
function pickResults(q) {
  if (!q || q.trim().length < 1) {
    const sug = recent.filter(r => /^#\/(card|kw|rule)\//.test(r.id)).slice(0, 8);
    return sug.length ? `<h2>Zuletzt angesehen</h2><div class="list">${sug.map(r => { const id = r.id.replace(/^#\/(card|kw|rule)\//, (m, t) => t + ':'); return `<button class="item" data-pickid="${esc(decodeURIComponent(id))}"><span class="main"><span class="t">${esc(r.label)}</span><span class="s">${esc(r.sub || '')}</span></span></button>`; }).join('')}</div>` : '<p class="hint">Suche eine Karte, ein Keyword (auch deutsch) oder eine Regelnummer.</p>';
  }
  let h = '';
  if (/^\d{3}(\.\d+[a-z]?)?$/.test(q.trim()) && R.rules[q.trim()]) h += `<div class="list"><button class="item" data-pickid="rule:${q.trim()}"><span class="main"><span class="t">Regel ${q.trim()}</span><span class="s">${esc(R.rules[q.trim()].slice(0, 90))}</span></span></button></div>`;
  const ks = kwSearch(q, 6);
  if (ks.length) h += `<h2>Keywords</h2><div class="list">${ks.map(x => `<button class="item" data-pickid="kw:${esc(x.k)}"><span class="main"><span class="t">${esc(x.k)}</span><span class="s">${esc(kwName(x.k, x.via !== 'en' ? x.via : settings.lang) || '')}</span></span></button>`).join('')}</div>`;
  const cs = RB.searchCards(IDX, q, 10);
  if (cs.length) h += `<h2>Karten</h2><div class="list">${cs.map(x => `<button class="item" data-pickid="card:${esc(IDX.cards[x.i][0])}"><span class="main"><span class="t">${esc(x.lang !== 'en' ? x.name : locName(x.i, settings.lang))}</span><span class="s">${esc(IDX.cards[x.i][0] + ' · ' + IDX.cards[x.i][1])}</span></span></button>`).join('')}</div>`;
  return h || '<p class="hint">Nichts gefunden.</p>';
}

/* --- rulebook --- */
function pBook() {
  if (!route.ch) {
    const chapters = R.order.filter(n => /^\d{3}$/.test(n));
    return `<div class="kicker">Comprehensive Rules · ${esc(R.effective)}</div><h1>Regelwerk</h1><p class="sub">Englisch, verbindlich.</p>` +
      Object.entries(R.sections).map(([s, name]) => `<details class="box"><summary>${s}. ${esc(name)}</summary><div class="list">${chapters.filter(c => c[0] === s).map(c => `<a class="item" href="#/regeln/${c}"><span class="main"><span class="t">${c}. ${esc(R.rules[c])}</span></span><span class="r">›</span></a>`).join('')}</div></details>`).join('') +
      `<div class="list" style="margin-top:8px"><a class="item" href="#/regeln/glossar"><span class="main"><span class="t">Glossar</span><span class="s">${Object.keys(R.glossary).length} Begriffe</span></span><span class="r">›</span></a></div>`;
  }
  if (route.ch === 'glossar') {
    const terms = Object.keys(R.glossary), letters = [...new Set(terms.map(t => t[0].toUpperCase()))];
    return `<h1>Glossar</h1><div class="toc">${letters.map(l => `<a class="chip sm" data-jump="g-${l}">${l}</a>`).join('')}</div>` +
      terms.map((t, i) => `${i === 0 || t[0].toUpperCase() !== terms[i - 1][0].toUpperCase() ? `<h2 id="g-${t[0].toUpperCase()}">${t[0].toUpperCase()}</h2>` : ''}<div class="rule"><a class="num" href="#/gl/${enc(t)}">${esc(t)}</a><br>${L(R.glossary[t], { self: 'gl:' + t }).replace(/\n/g, '<br>')}</div>`).join('');
  }
  const ch = route.ch; if (!R.rules[ch]) return '<p class="empty">Kapitel nicht gefunden.</p>';
  const nums = RB.subtree(ch), subs = nums.filter(n => /^\d{3}\.\d+$/.test(n)), all = R.order.filter(n => /^\d{3}$/.test(n)), i = all.indexOf(ch);
  return `<div class="kicker">${ch[0]}. ${esc(R.sections[ch[0]] || '')}</div><h1>${ch}. ${esc(R.rules[ch])}</h1>` +
    (subs.length > 12 ? `<details class="box"><summary>Inhalt (${subs.length})</summary><div class="list">${subs.map(n => { const t = R.rules[n].split('\n')[0]; return `<button class="item" data-jump="r-${n}"><span class="main"><span class="t">${n} ${esc(t.length < 64 ? t : t.slice(0, 64) + '…')}</span></span></button>`; }).join('')}</div></details>` : '') +
    nums.filter(n => n !== ch).map(n => ruleHTML(n, { focus: n === route.focus })).join('') +
    `<div class="pager">${i > 0 ? `<a class="chip" href="#/regeln/${all[i - 1]}">‹ ${all[i - 1]}</a>` : '<span></span>'}${i < all.length - 1 ? `<a class="chip" href="#/regeln/${all[i + 1]}">${all[i + 1]} ›</a>` : ''}</div>`;
}
function jumpTo(id) { const el = document.getElementById(id); if (el) window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - $('#bar').offsetHeight - 8); }

/* --- keywords A–Z --- */
function pKeywords() {
  const f = route.kf || 'ability';
  const list = f === 'aw' ? ABILITY_WORDS.slice().sort() : Object.keys(R.keywords).filter(k => R.keywords[k].kind === f).sort();
  return `<h1>Keywords</h1><div class="seg"><button data-act="kf" data-v="ability" class="${f === 'ability' ? 'on' : ''}">Abilities</button><button data-act="kf" data-v="action" class="${f === 'action' ? 'on' : ''}">Actions</button><button data-act="kf" data-v="aw" class="${f === 'aw' ? 'on' : ''}">Ability Words</button></div>
    <div class="list">${list.map(k => kwRow(k)).join('')}</div>`;
}

/* --- decks --- */
function pDecks() {
  return `<h1>Decks</h1>` + (decks.length ? `<div class="list">${decks.map(d => `<a class="item" href="#/deck/${d.id}"><span class="main"><span class="t">${esc(d.name)}</span><span class="s">${d.entries.reduce((a, e) => a + e.count, 0)} Karten${d.cmd ? ' · ' + esc(d.cmd) : ''}</span></span><span class="r">›</span></a>`).join('')}</div>` : '<p class="hint">Noch keine Decks.</p>') +
    `<a class="btn primary block" href="#/import">Decklist importieren</a>`;
}
function pImport() {
  return `<h1>Deck importieren</h1><p class="hint">Eine Karte pro Zeile – Archidekt, Moxfield, Arena oder einfach Namen. Kategorien wie <span class="kbd">[Commander]</span> werden erkannt.</p>
    <input id="dname" class="field" placeholder="Name des Decks"><textarea id="dtext" placeholder="1x Muldrotha, the Gravetide (ecc) 128 [Commander]&#10;1x Sol Ring (c19) 221 [Ramp]&#10;…"></textarea>
    <button class="btn primary block" data-act="doimport">Importieren</button><p id="istat" class="hint"></p>`;
}
const TYPES = [['Creature', 'Kreaturen'], ['Planeswalker', 'Planeswalker'], ['Battle', 'Kämpfe'], ['Instant', 'Spontanzauber'], ['Sorcery', 'Hexereien'], ['Artifact', 'Artefakte'], ['Enchantment', 'Verzauberungen'], ['Land', 'Länder']];
function pDeck() {
  const d = decks.find(x => x.id === route.id); if (!d) return '<p class="empty">Deck nicht gefunden.</p>';
  const tab = route.tab;
  const ents = d.entries.map(e => Object.assign({ i: cardIdx(e.name) }, e)).filter(e => e.i != null);
  let h = `<div class="kicker">Deck</div><h1>${esc(d.name)}</h1><p class="sub">${ents.reduce((a, e) => a + e.count, 0)} Karten${d.cmd ? ' · Commander: ' + esc(d.cmd) : ''}${d.sync ? ' · <span class="spin"></span>' + esc(d.sync) : ''}</p>
    <div class="seg"><a class="${tab === 'regeln' ? 'on' : ''}" href="#/deck/${d.id}/regeln" data-replace="1" style="flex:1;text-align:center;padding:8px;border-radius:8px;font-weight:600;color:${tab === 'regeln' ? 'var(--ink);background:var(--bg3)' : 'var(--mut)'}">Regeln im Deck</a><a href="#/deck/${d.id}/karten" data-replace="1" style="flex:1;text-align:center;padding:8px;border-radius:8px;font-weight:600;color:${tab === 'karten' ? 'var(--ink);background:var(--bg3)' : 'var(--mut)'}">Karten</a></div>`;
  if (tab === 'regeln') {
    const own = {}, ment = {};
    ents.filter(e => e.section !== 'Sideboard').forEach(e => { const k = rowKws(e.i); k.own.forEach(x => own[x] = (own[x] || 0) + e.count); k.ment.forEach(x => ment[x] = (ment[x] || 0) + e.count); });
    Object.keys(own).forEach(k => delete ment[k]);
    const chips = (o, m) => Object.entries(o).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([k, n]) => `<a class="chip${m ? ' m' : ''}" href="#/kw/${enc(k)}">${esc(kwLabel(k))} <b>${n}</b></a>`).join('');
    h += (Object.keys(own).length ? `<h2>Keywords der Karten</h2><div class="chips">${chips(own)}</div>` : '') +
      (Object.keys(ment).length ? `<h2>Im Text erwähnt oder verliehen</h2><div class="chips">${chips(ment, 1)}</div>` : '');
  } else {
    const g = {};
    ents.forEach(e => { const t = IDX.cards[e.i][1]; const grp = e.section === 'Commander' ? 'Commander' : e.section === 'Sideboard' ? 'Sideboard' : (TYPES.find(x => t.includes(x[0])) || [0, 'Sonstige'])[1]; (g[grp] = g[grp] || []).push(e); });
    ['Commander'].concat(TYPES.map(t => t[1]), ['Sonstige', 'Sideboard']).filter(x => g[x]).forEach(x => {
      h += `<h2>${x} <span class="n">${g[x].reduce((a, e) => a + e.count, 0)}</span></h2><div class="list">${g[x].sort((a, b) => locName(a.i, settings.lang).localeCompare(locName(b.i, settings.lang))).map(e => { const c = IDX.cards[e.i], ln = locName(e.i, settings.lang); return `<a class="item" href="#/card/${enc(c[0])}"><span class="main"><span class="t">${e.count > 1 ? e.count + '× ' : ''}${esc(ln)}</span>${ln !== c[0] ? `<span class="s">${esc(c[0])}</span>` : ''}</span><span class="r">${mana(c[2])}</span></a>`; }).join('')}</div>`;
    });
  }
  return h + `<button class="btn danger block" data-act="deldeck">Deck löschen</button>`;
}
async function importDeck(name, text, status) {
  const { entries, bad } = RB.parseDeck(text);
  if (!entries.length) throw new Error('Keine Karten erkannt.');
  const missing = [];
  // 1) offline: match names against the card index (any language)
  entries.forEach(e => {
    let i = cardIdx(e.name);
    if (i == null) { const r = RB.searchCards(IDX, e.name, 1)[0]; if (r && RB.norm(r.name) === RB.norm(e.name)) i = r.i; }
    if (i != null) e.en = IDX.cards[i][0]; else missing.push(e);
  });
  // 2) online fallback for unknown names (set + number)
  if (missing.length && navigator.onLine) {
    status('Unbekannte Karten bei Scryfall suchen …');
    for (let i = 0; i < missing.length; i += 75) {
      const ids = missing.slice(i, i + 75).map(e => e.set && e.cn ? { set: e.set, collector_number: e.cn } : { name: e.name.split(' // ')[0] });
      const r = await sf('/cards/collection', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ identifiers: ids }) });
      if (r.ok) (await r.json()).data.forEach(c => { const e = missing.find(m => (m.set === c.set && m.cn === c.collector_number) || RB.norm(m.name.split(' // ')[0]) === RB.norm(c.name.split(' // ')[0])); if (e) e.en = c.name; });
    }
  }
  const ok = entries.filter(e => e.en), lost = entries.filter(e => !e.en).map(e => e.name).concat(bad);
  const deck = { id: Date.now().toString(36), name: name || 'Deck', created: Date.now(), entries: [] };
  ok.forEach(e => { const x = deck.entries.find(y => y.name === e.en && y.section === e.section); if (x) x.count += e.count; else deck.entries.push({ name: e.en, count: e.count, section: e.section, set: e.set, cn: e.cn }); });
  deck.cmd = (deck.entries.find(e => e.section === 'Commander') || {}).name || '';
  decks.push(deck); LS.set('decks', decks);
  syncDeck(deck);
  return { deck, lost };
}
async function syncDeck(deck) {   // background: card texts, prints in the card language, rulings, images -> offline
  if (!navigator.onLine) return;
  const set = (m) => { deck.sync = m; if (route.p === 'deck' && route.id === deck.id) render(); };
  const todo = deck.entries.filter(e => !cache[e.name.toLowerCase()]);
  for (let i = 0; i < todo.length; i += 75) {
    set(`Kartentexte ${Math.min(i + 75, todo.length)}/${todo.length}`);
    const r = await sf('/cards/collection', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ identifiers: todo.slice(i, i + 75).map(e => ({ name: e.name.split(' // ')[0] })) }) });
    if (r.ok) (await r.json()).data.forEach(c => { const x = makeCard(c); cache[x.name.toLowerCase()] = x; });
    saveCache();
  }
  const l = settings.lang, cs = deck.entries.map(e => cache[e.name.toLowerCase()]).filter(Boolean);
  if (l !== 'en') {
    const need = cs.filter(c => c.prints[l] === undefined);
    for (let i = 0; i < need.length; i += 15) {
      set(`${LANGS[l]}e Ausgaben ${Math.min(i + 15, need.length)}/${need.length}`);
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
  const nr = cs.filter(c => c.rulings == null);
  for (let i = 0; i < nr.length; i++) { if (i % 10 === 0) set(`Rulings ${i}/${nr.length}`); await getRulings(nr[i]); }
  delete deck.sync; LS.set('decks', decks); if (route.p === 'deck') render();
}

/* --- settings --- */
function pSettings() {
  const kb = Math.round(JSON.stringify(localStorage).length / 1024);
  return `<h1>Einstellungen</h1><h2>Kartensprache</h2><div class="list">${Object.keys(LANGS).map(l => `<label class="opt"><input type="radio" name="lang" value="${l}" ${settings.lang === l ? 'checked' : ''}> ${LANGS[l]}</label>`).join('')}</div>
    <h2>Suche in diesen Sprachen</h2><div class="list">${Object.keys(LANGS).filter(l => l !== 'en').map(l => `<label class="opt"><input type="checkbox" name="sl" value="${l}" ${settings.search.includes(l) ? 'checked' : ''}> ${LANGS[l]}</label>`).join('')}</div>
    <p class="hint">Englisch wird immer durchsucht. Jede Sprache lädt einmalig ca. 0,1–0,3 MB.</p>
    <h2>Speicher</h2><p class="hint">${Object.keys(cache).length} Karten gespeichert · ${kb} KB</p><button class="btn block" data-act="clearcache">Karten-Cache leeren</button>
    <p class="foot">Regelbuch ${VERSION} · Regeln ${esc(R.effective)} · ${IDX.cards.length.toLocaleString('de-DE')} Karten im Index.<br>Inoffizielles Fan-Werkzeug. Magic: The Gathering ist eine Marke von Wizards of the Coast. Kartendaten und Bilder: Scryfall.</p>`;
}

/* ---------- render ---------- */
const CRUMB = { home: '', search: 'Suche', card: 'Karte', kw: 'Keyword', rule: 'Regel', gl: 'Glossar', x: 'Interaktion', book: 'Regelwerk', keywords: 'Keywords', decks: 'Decks', deck: 'Deck', import: 'Import', einstellungen: 'Einstellungen' };
let typing = false;
function render() {
  const prev = route; route = parse(location.hash);
  if (prev && prev.p === route.p && JSON.stringify(Object.assign({}, prev, { more: 0, oracle: 0, pick: 0, pq: 0, kf: 0 })) === JSON.stringify(Object.assign({}, route, { more: 0, oracle: 0, pick: 0, pq: 0, kf: 0 }))) {
    ['more', 'oracle', 'pick', 'pq', 'kf'].forEach(k => { if (prev[k]) route[k] = prev[k]; });
  }
  $('#back').hidden = route.p === 'home';
  $('#crumb').textContent = CRUMB[route.p] || '';
  $('#langBtn').textContent = SHORT[settings.lang];
  if (!typing) $('#q').value = route.p === 'search' ? route.q : '';
  if (!R || !IDX) { $('#view').innerHTML = '<p class="empty"><span class="spin"></span>Daten laden …</p>'; return; }
  const fn = { home: pHome, search: pSearch, card: pCard, kw: pKw, rule: pRule, gl: pGl, x: pX, book: pBook, keywords: pKeywords, decks: pDecks, deck: pDeck, import: pImport, einstellungen: pSettings }[route.p] || pHome;
  $('#view').innerHTML = fn();
  if (route.p === 'book' && route.focus) requestAnimationFrame(() => jumpTo('r-' + route.focus));
  if (route.p === 'x' && (route.pick || !route.a || !route.b) && !typing) { const pi = $('#pickq'); if (pi && !('ontouchstart' in window)) pi.focus(); }
}

/* ---------- events ---------- */
document.addEventListener('click', async e => {
  const a = e.target.closest('a,button,.pop-scrim'); if (!a) return;
  if (a.classList.contains('pop-scrim')) return closePop();
  const d = a.dataset;
  if (d.t) { e.preventDefault(); return openPop(d.t); }
  if (a.tagName === 'A' && a.getAttribute('href') && a.getAttribute('href').startsWith('#')) {
    e.preventDefault(); return go(a.getAttribute('href'), !!d.replace);
  }
  if (a.id === 'back') return history.length > 1 ? history.back() : go('#/');
  if (a.id === 'langBtn') {
    const pc = $('.pop-card');
    pc.innerHTML = `<h3>Kartensprache</h3><div class="chips" style="margin-top:8px">${Object.keys(LANGS).map(l => `<button class="chip${l === settings.lang ? ' on' : ''}" data-setlang="${l}">${LANGS[l]}</button>`).join('')}</div><p class="hint">Regeln bleiben englisch (verbindlich). <a href="#/einstellungen">Mehr Einstellungen</a></p>`;
    $('#pop').hidden = false; return;
  }
  if (d.setlang) { settings.lang = d.setlang; LS.set('settings', settings); await loadLang(d.setlang); closePop(); if (route.p === 'card') route.lang = null; return render(); }
  if (d.jump) { const det = a.closest('details'); if (det) det.open = false; return jumpTo(d.jump); }
  if (d.pickid != null) {
    const side = route.pick || (!route.a ? 'a' : 'b');
    const na = side === 'a' ? d.pickid : route.a, nb = side === 'b' ? d.pickid : route.b;
    return go('#/x/' + [na, nb].filter(Boolean).map(enc).join('/'), true);
  }
  switch (d.act) {
    case 'more': route.more = 1; return renderKeep();
    case 'txt': route.oracle = d.v === '1' ? 1 : 0; return renderKeep();
    case 'kf': route.kf = d.v; return renderKeep();
    case 'pick': route.pick = d.side; route.pq = ''; return renderKeep();
    case 'swap': return go(`#/x/${enc(route.b)}/${enc(route.a)}`, true);
    case 'share': return share();
    case 'clearcache': { const keep = new Set(decks.flatMap(x => x.entries.map(e => e.name.toLowerCase()))); Object.keys(cache).forEach(k => { if (!keep.has(k)) delete cache[k]; }); saveCache(); toast('Cache geleert (Deckkarten behalten)'); return render(); }
    case 'deldeck': {
      if (a.dataset.sure !== '1') { a.dataset.sure = '1'; a.textContent = 'Wirklich löschen? Nochmal tippen'; return; }
      decks = decks.filter(x => x.id !== route.id); LS.set('decks', decks); return go('#/decks', true);
    }
    case 'doimport': {
      const st = $('#istat'); a.disabled = true;
      try {
        const r = await importDeck($('#dname').value.trim(), $('#dtext').value, m => st.innerHTML = '<span class="spin"></span>' + esc(m));
        if (r.lost.length) toast('Nicht gefunden: ' + r.lost.slice(0, 3).join(', ') + (r.lost.length > 3 ? ' …' : ''), 5000);
        go('#/deck/' + r.deck.id, true);
      } catch (err) { st.textContent = 'Fehler: ' + err.message; a.disabled = false; }
      return;
    }
  }
});
function renderKeep() { const y = window.scrollY; $('#view').innerHTML = ({ search: pSearch, card: pCard, kw: pKw, x: pX, keywords: pKeywords })[route.p](); window.scrollTo(0, y); }
document.addEventListener('change', e => {
  if (e.target.name === 'lang') { settings.lang = e.target.value; LS.set('settings', settings); loadLang(settings.lang).then(render); }
  if (e.target.name === 'sl') { settings.search = [...document.querySelectorAll('input[name=sl]:checked')].map(x => x.value); LS.set('settings', settings); settings.search.forEach(loadLang); }
});
$('#q').addEventListener('input', () => {
  const q = $('#q').value;
  typing = true;
  if (!q.trim()) { if (route.p === 'search') history.back(); typing = false; return; }
  const h = '#/suche/' + enc(q);
  if (route.p !== 'search') history.pushState(null, '', h); else history.replaceState(null, '', h);
  render(); typing = false;
});
$('#q').addEventListener('keydown', e => { if (e.key === 'Enter') e.target.blur(); });
document.addEventListener('input', e => {
  if (e.target.id === 'pickq') { route.pq = e.target.value; $('#pickres').innerHTML = pickResults(e.target.value); }
});
async function share() {
  const link = location.href, title = document.querySelector('h1') ? document.querySelector('h1').textContent.trim() : 'Regelbuch';
  try { if (navigator.share) { await navigator.share({ title, url: link }); return; } } catch (e) { if (e.name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(link); toast('Link kopiert'); } catch (e) { toast(link, 6000); }
}

/* ---------- migration from v1 ---------- */
function migrate() {
  try {
    const old = JSON.parse(localStorage.getItem('rb_decks') || 'null'), oc = JSON.parse(localStorage.getItem('rb_cards') || '{}');
    if (!old || !old.length || LS.get('migrated')) return;
    old.forEach(d => decks.push({ id: d.id, name: d.name, created: d.created, entries: d.entries.filter(e => oc[e.oid]).map(e => ({ name: oc[e.oid].name, count: e.count, section: e.section })) }));
    decks.forEach(d => d.cmd = (d.entries.find(e => e.section === 'Commander') || {}).name || '');
    LS.set('decks', decks); LS.set('migrated', 1);
  } catch (e) { }
}

/* ---------- start ---------- */
(async function start() {
  render();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => { });
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
  const [rules, rem, cards] = await Promise.all([loadJSON('data/rules.json'), loadJSON('data/reminders.json').catch(() => ({})), loadJSON('data/cards.json')]);
  R = rules; REM = rem; RB.init(R); IDX = RB.makeCardIndex(cards);
  const m = /The ability words are (.+?)\./.exec(R.rules['207.2c'] || '');
  const aw = new Set(m ? m[1].replace(/, and |, | and /g, '|').split('|').map(w => w.trim().toLowerCase().replace(/’/g, "'")) : []);
  ABILITY_WORDS = IDX.kw.filter(k => !R.keywords[k] && aw.has(k.toLowerCase().replace(/’/g, "'")));
  const extra = {}; Object.keys(REM).forEach(k => Object.keys(REM[k]).forEach(l => { if (REM[k][l].name) extra[REM[k][l].name.toLowerCase()] = k; }));
  RB.buildLinker(extra);
  migrate();
  await loadLang(settings.lang);
  render();
  for (const l of settings.search) await loadLang(l);   // other search languages in the background
  decks.filter(d => d.entries.some(e => !cache[e.name.toLowerCase()])).forEach(syncDeck);
})();
