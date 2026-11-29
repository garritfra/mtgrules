/* Regelbuch – MTG-Regel-Nachschlagetool (PWA, kein Backend) */
'use strict';
const $ = (s, el = document) => el.querySelector(s);
const API = 'https://api.scryfall.com';
let R = null, REM = {};
const LS = {
  get(k, d) { try { const v = localStorage.getItem('rb_' + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set(k, v) {
    try { localStorage.setItem('rb_' + k, JSON.stringify(v)); }
    catch (e) { toast('Speicher voll – Deck oder Gegnerkarten löschen'); throw e; }
  }
};
let decks = LS.get('decks', []);          // [{id,name,entries:[{oid,count,section}],created}]
let cards = LS.get('cards', {});          // oid -> card
let opp = LS.get('opp', []);              // oids of looked-up opponent cards (newest first)
let cmp = LS.get('cmp', []);              // [{t:'card',oid,extra:[]}|{t:'kw',k}]
const saveCards = () => LS.set('cards', cards), saveDecks = () => LS.set('decks', decks), saveOpp = () => LS.set('opp', opp), saveCmp = () => { LS.set('cmp', cmp); updCmpBtn(); };

/* ---------- helpers ---------- */
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sleep = ms => new Promise(r => setTimeout(r, ms));
let toastT;
function toast(msg, ms = 2200) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => t.hidden = true, ms); }
function sym(text) { return esc(text).replace(/\{([^}]+)\}/g, (_, s) => `<span class="sym">${s.replace('/', '')}</span>`); }
let lastReq = 0;
async function sf(path, opts = {}) {            // Scryfall request with ≥100 ms spacing
  const wait = lastReq + 110 - Date.now(); if (wait > 0) await sleep(wait);
  lastReq = Date.now();
  const r = await fetch(path.startsWith('http') ? path : API + path, Object.assign({ headers: { Accept: 'application/json' } }, opts));
  if (r.status === 429) { await sleep(1000); return sf(path, opts); }
  return r;
}
function linkRules(text) {   // "see rule 704.5g" -> tappable
  return esc(text).replace(/\b(rules?) ((?:\d{3}(?:\.\d+[a-z]?)?)(?:(?:,|–|-| and| or|, and) ?\d{3}(?:\.\d+[a-z]?)?)*)/g, (m, w, grp) =>
    w + ' ' + grp.replace(/\d{3}(?:\.\d+[a-z]?)?/g, n => R.rules[n] || R.rules[n.replace(/[a-z]$/, '')] ? `<a class="ref" data-rule="${n}">${n}</a>` : n));
}
function ruleHTML(n, hl, mark) {
  const parts = R.rules[n].split('\n');
  const lvl = (/^\d{3}\.\d+$/.test(n) || /^\d{3}$/.test(n)) && parts[0].length < 60 && !/\.$/.test(parts[0]) ? ' lvl1' : '';
  let body = linkRules(parts[0]);
  if (mark) body = body.replace(new RegExp('\\b(' + mark.map(m => m.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')\\b', 'gi'), '<mark>$1</mark>');
  return `<div class="rule${lvl}${hl ? ' hl' : ''}" data-n="${n}"><span class="num">${n}</span>${body}${parts.slice(1).map(p => `<span class="ex">${linkRules(p)}</span>`).join('')}</div>`;
}
function cardName(c) { return c.de ? c.de.name : c.name; }
function cardKws(c, extra) {   // [{k, m:bool}] Scryfall keywords + mentioned + manually added
  const out = [], seen = {};
  (c.kw || []).forEach(k => { const n = RB.crName(k) || k; if (!seen[n]) { seen[n] = 1; out.push({ k: n, m: false }); } });
  (c.ment || []).forEach(k => { if (!seen[k]) { seen[k] = 1; out.push({ k, m: true }); } });
  (extra || []).forEach(k => { if (!seen[k]) { seen[k] = 1; out.push({ k, m: false, x: true }); } });
  return out;
}
const DE_KW = {};   // German keyword name -> CR keyword
function remHTML(k) {
  const m = REM[k]; if (!m) return '';
  const one = (x, lang) => x ? `<div class="rem"><span class="lang">${lang}</span>${sym(x.text)}<small>Reminder Text von ${esc(x.card)} (${esc((x.set || '').toUpperCase())}, ${esc((x.date || '').slice(0, 4))})</small></div>` : '';
  return `<div class="rems">${one(m.de, 'DE')}${one(m.en, 'EN')}</div>`;
}
const TYPES = [['Creature', 'Kreaturen'], ['Planeswalker', 'Planeswalker'], ['Battle', 'Kämpfe'], ['Instant', 'Spontanzauber'], ['Sorcery', 'Hexereien'],
  ['Artifact', 'Artefakte'], ['Enchantment', 'Verzauberungen'], ['Land', 'Länder']];
function typeGroup(c) { const t = (c.faces[0].type || ''); for (const [en, de] of TYPES) if (t.includes(en)) return de; return 'Sonstige'; }

/* ---------- card data from Scryfall ---------- */
function faceList(sc) { return sc.card_faces && sc.card_faces.length ? sc.card_faces : [sc]; }
function img(face, sc, size) { return (face.image_uris || sc.image_uris || {})[size] || null; }
function makeCard(en, de) {
  const fe = faceList(en);
  const c = {
    oid: en.oracle_id || fe[0].oracle_id, id: en.id, name: en.name, set: en.set, cn: en.collector_number,
    faces: fe.map(f => ({ name: f.name, mana: f.mana_cost || '', type: f.type_line || en.type_line, oracle: f.oracle_text || '', pt: f.power != null ? f.power + '/' + f.toughness : (f.loyalty ? 'Loyalität ' + f.loyalty : ''), img: img(f, en, 'normal'), sm: img(f, en, 'small') })),
    kw: en.keywords || [], rulings: null
  };
  c.ment = RB.mentions(c.faces.map(f => f.oracle).join('\n'), c.kw);
  if (de) {
    const fd = faceList(de);
    c.de = { name: fd.map(f => f.printed_name || f.name).join(' // '), set: de.set, cn: de.collector_number,
      faces: fd.map(f => ({ name: f.printed_name || f.name, type: f.printed_type_line || f.type_line, text: f.printed_text || '', img: img(f, de, 'normal'), sm: img(f, de, 'small') })) };
  }
  return c;
}
async function fetchGerman(list, onProgress) {   // list of [enCard, wantedSet, wantedCn] -> {oid: deCard}
  const byOid = {}, out = {};
  list.forEach(([c, s, n]) => byOid[c.oracle_id || faceList(c)[0].oracle_id] = [s || c.set, n || c.collector_number]);
  const oids = Object.keys(byOid);
  for (let i = 0; i < oids.length; i += 15) {
    const q = 'lang:de (' + oids.slice(i, i + 15).map(o => 'oracleid:' + o).join(' or ') + ')';
    let url = `/cards/search?unique=prints&order=released&dir=desc&q=${encodeURIComponent(q)}`;
    while (url) {
      const r = await sf(url); if (!r.ok) break;
      const d = await r.json();
      d.data.forEach(p => {
        const o = p.oracle_id || faceList(p)[0].oracle_id, want = byOid[o];
        if (!want) return;
        if (!out[o] || (p.set === want[0] && p.collector_number === want[1])) out[o] = p;
      });
      url = d.has_more ? d.next_page : null;
    }
    onProgress && onProgress(Math.min(i + 15, oids.length), oids.length);
  }
  return out;
}
async function fetchRulings(c) {
  try { const r = await sf(`/cards/${c.id}/rulings`); if (r.ok) c.rulings = (await r.json()).data.map(x => ({ d: x.published_at, t: x.comment })); }
  catch (e) { /* stays null -> retried later */ }
}
function prefetchImages(cs) {   // warm the service-worker cache so pictures work offline
  const urls = [];
  cs.forEach(c => (c.de ? c.de.faces : c.faces).concat(c.faces).forEach(f => { if (f.img) urls.push(f.img); if (f.sm) urls.push(f.sm); }));
  if (!window.caches) return;
  (async () => {   // write straight into the image cache (the service worker may not control the page yet on first visit)
    const c = await caches.open('rb-img');
    for (const u of [...new Set(urls)]) {
      try { if (!(await c.match(u))) { const r = await fetch(u, { mode: 'cors' }); if (r.ok) await c.put(u, r); } } catch (e) { }
      await sleep(30);
    }
  })();
}

/* ---------- import ---------- */
async function importDeck(name, text, status) {
  const { entries, bad } = RB.parseDeck(text);
  if (!entries.length) throw new Error('Keine Karten erkannt.');
  const ids = entries.map(e => e.set && e.cn ? { set: e.set, collector_number: e.cn } : { name: e.name.split(' // ')[0] });
  const found = [], missing = [];
  for (let i = 0; i < ids.length; i += 75) {
    status(`Karten laden … ${Math.min(i + 75, ids.length)}/${ids.length}`);
    const r = await sf('/cards/collection', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ identifiers: ids.slice(i, i + 75) }) });
    if (!r.ok) throw new Error('Scryfall antwortet nicht (' + r.status + ').');
    const d = await r.json();
    d.data.forEach(c => found.push(c));
    (d.not_found || []).forEach(nf => missing.push(nf));
  }
  // a set/number that points to a different card than the name (typo in the list) -> look up by name
  const nameKey = s => s.toLowerCase().split(' // ')[0].trim();
  const wrong = entries.filter(e => e.set && e.cn && found.some(c => c.set === e.set && c.collector_number === e.cn && nameKey(c.name) !== nameKey(e.name) && !faceList(c).some(f => nameKey(f.name) === nameKey(e.name))));
  wrong.forEach(e => missing.push({ name: e.name.split(' // ')[0] }));
  // retry missing set/number entries by name
  const retry = missing.map(nf => entries.find(e => (nf.set && e.set === nf.set && e.cn === nf.collector_number) || (nf.name && e.name.split(' // ')[0] === nf.name))).filter(Boolean);
  const stillMissing = [];
  if (retry.length) {
    const r = await sf('/cards/collection', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ identifiers: retry.slice(0, 75).map(e => ({ name: e.name.split(' // ')[0] })) }) });
    const d = r.ok ? await r.json() : { data: [], not_found: retry };
    d.data.forEach(c => found.push(c));
    (d.not_found || []).forEach(nf => stillMissing.push(nf.name || nf.set + ' ' + nf.collector_number));
  }
  const enFor = e => found.find(c => e.set && c.set === e.set && c.collector_number === e.cn && nameKey(c.name) === nameKey(e.name)) || found.find(c => nameKey(c.name) === nameKey(e.name));
  status('Deutsche Ausgaben suchen …');
  const de = await fetchGerman(entries.map(e => { const c = enFor(e); return c ? [c, e.set, e.cn] : null; }).filter(Boolean), (a, b) => status(`Deutsche Ausgaben … ${a}/${b}`));
  const deck = { id: Date.now().toString(36), name: name || 'Deck', entries: [], created: Date.now() };
  const newCards = [];
  entries.forEach(e => {
    const en = enFor(e); if (!en) return;
    const c = makeCard(en, de[en.oracle_id || faceList(en)[0].oracle_id]);
    if (cards[c.oid] && cards[c.oid].rulings) c.rulings = cards[c.oid].rulings;
    cards[c.oid] = c; newCards.push(c);
    const ex = deck.entries.find(x => x.oid === c.oid && x.section === e.section);
    if (ex) ex.count += e.count; else deck.entries.push({ oid: c.oid, count: e.count, section: e.section });
  });
  saveCards(); decks.push(deck); saveDecks();
  rulingsInBackground(newCards.filter(c => !c.rulings));
  prefetchImages(newCards);
  return { deck, missing: stillMissing, bad };
}

async function rulingsInBackground(todo) {   // deck is usable right away; rulings follow (~0.1 s per card)
  for (let i = 0; i < todo.length; i++) { await fetchRulings(todo[i]); if (i % 10 === 9 || i === todo.length - 1) saveCards(); }
}

/* ---------- opponent card lookup ---------- */
async function onlineSearch(q) {
  const r = await sf(`/cards/search?include_multilingual=true&unique=cards&order=name&q=${encodeURIComponent(q + ' lang:any')}`);
  if (r.status === 404) return [];
  if (!r.ok) throw new Error('Scryfall ' + r.status);
  const d = await r.json(), seen = {};
  return d.data.filter(c => { const o = c.oracle_id || faceList(c)[0].oracle_id; if (seen[o]) return false; return seen[o] = true; }).slice(0, 12);
}
async function loadOpponent(sc) {
  const oid = sc.oracle_id || faceList(sc)[0].oracle_id;
  if (cards[oid]) return cards[oid];
  let en = sc, de = null;
  if (sc.lang !== 'en') { const r = await sf(`/cards/search?q=${encodeURIComponent('oracleid:' + oid + ' lang:en')}&unique=prints`); if (r.ok) en = (await r.json()).data[0]; de = sc.lang === 'de' ? sc : null; }
  if (!de) de = (await fetchGerman([[en]]))[oid] || null;
  const c = makeCard(en, de);
  await fetchRulings(c);
  cards[oid] = c; opp = [oid].concat(opp.filter(o => o !== oid)).slice(0, 200);
  saveCards(); saveOpp(); prefetchImages([c]);
  return c;
}

/* ---------- navigation (URLs: #/deck/<id>/karten/kw/Flying, #/rule/704.5g, #/card/<oracle-id> …) ---------- */
let route = { v: 'home' }, stack = [];   // stack: open sheets
const enc = encodeURIComponent;
function viewHash(r) { if (r.v === 'search') return '/suche/' + enc(r.q || '');
  if (r.v === 'rules') return '/regeln' + (r.ch ? '/' + r.ch + (r.focus ? '/' + r.focus : '') : '');
  return r.v === 'deck' ? '/deck/' + r.id + (r.tab === 'cards' ? '/karten' : '') : r.v === 'compare' ? '/vergleich' : r.v === 'import' ? '/import' : ''; }
function sheetHash(s) { return !s ? '' : s.t === 'card' ? '/card/' + s.oid : s.t === 'kw' ? '/kw/' + enc(s.k) : s.t === 'rule' ? '/rule/' + s.n : s.t === 'gl' ? '/gl/' + enc(s.g) : null; }
function url(r, s) { const sh = sheetHash(s); return '#' + (viewHash(r) + (sh || '') || '/'); }
function parseHash(h) {
  const seg = h.replace(/^#\/?/, '').split('/').filter(Boolean).map(x => { try { return decodeURIComponent(x); } catch (e) { return x; } });
  let r = { v: 'home' }, i = 0;
  if (seg[0] === 'deck' && seg[1]) { r = { v: 'deck', id: seg[1], tab: seg[2] === 'karten' ? 'cards' : 'rules' }; i = seg[2] === 'karten' ? 3 : 2; }
  else if (seg[0] === 'vergleich') { r = { v: 'compare' }; i = 1; }
  else if (seg[0] === 'import') { r = { v: 'import' }; i = 1; }
  else if (seg[0] === 'suche' && seg[1]) { r = { v: 'search', q: seg[1] }; i = 2; }
  else if (seg[0] === 'regeln') { r = { v: 'rules', ch: seg[1] || null, focus: seg[1] && /^\d/.test(seg[2] || '') ? seg[2] : null }; i = 1 + (seg[1] ? 1 : 0) + (r.focus ? 1 : 0); }
  let s = null; const t = seg[i], val = seg.slice(i + 1).join('/');
  if (val && t === 'card') s = { t: 'card', oid: val };
  else if (val && t === 'kw') s = { t: 'kw', k: val, deck: r.v === 'deck' ? r.id : null };
  else if (val && t === 'rule') s = { t: 'rule', n: val };
  else if (val && t === 'gl') s = { t: 'gl', g: val };
  return { r, s };
}
function go(r, replace) { route = r; history[replace ? 'replaceState' : 'pushState']({ r, s: 0 }, '', url(r)); stack = []; closeSheetUI(); render(); window.scrollTo(0, 0); }
window.addEventListener('popstate', e => {
  if (!e.state) { const p = parseHash(location.hash); route = p.r; stack = []; history.replaceState({ r: route, s: 0 }, '', url(route)); closeSheetUI(); render(); if (p.s) openSheet(p.s); return; }
  const st = e.state;
  if (stack.length > st.s) { stack.length = st.s; stack.length ? showSheet(stack[stack.length - 1]) : closeSheetUI(); return; }
  route = st.r; stack = []; closeSheetUI(); render();
});
function openSheet(s) { stack.push(s); const sh = sheetHash(s); history.pushState({ r: route, s: stack.length }, '', sh === null ? location.hash : url(route, s)); showSheet(s); }
async function share() {
  const s = stack[stack.length - 1], link = location.origin + location.pathname + '#' + (sheetHash(s) || '/');
  const title = s.t === 'card' && cards[s.oid] ? cardName(cards[s.oid]) : s.t === 'kw' ? s.k : s.t === 'rule' ? 'Regel ' + s.n : s.g;
  try { if (navigator.share) { await navigator.share({ title, url: link }); return; } } catch (e) { if (e.name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(link); toast('Link kopiert'); } catch (e) { prompt('Link kopieren:', link); }
}
async function ensureCard(oid) {   // shared card link: card is not stored locally yet
  if (cards[oid]) return true;
  if (!navigator.onLine) return false;
  try {
    const r = await sf(`/cards/search?unique=cards&q=${encodeURIComponent('oracleid:' + oid)}`);
    if (!r.ok) return false;
    await loadOpponent((await r.json()).data[0]); return true;
  } catch (e) { return false; }
}
function closeSheet() { if (stack.length) history.back(); }
function closeSheetUI() { $('#sheet').hidden = true; document.body.style.overflow = ''; }
function showSheet(s) {
  const body = $('#sheetBody');
  body.innerHTML = s.t === 'card' ? cardSheet(s) : s.t === 'kw' ? kwSheet(s) : s.t === 'rule' ? ruleSheet(s) : s.t === 'pick' ? pickSheet(s) :
    s.t === 'gl' ? (R.glossary[s.g] ? head(esc(s.g), 'Glossar') + `<div class="rule">${linkRules(R.glossary[s.g]).replace(/\n/g, '<br>')}</div>` + shareBtn() : head('Nicht gefunden')) : '';
  $('#sheet').hidden = false; document.body.style.overflow = 'hidden'; $('.panel').scrollTop = 0;
  if (s.t === 'pick') setTimeout(() => $('#pickQ') && $('#pickQ').focus(), 50);
}

/* ---------- sheets ---------- */
function head(title, sub) { return `<div class="sh-h"><h3>${title}</h3><button class="close" data-act="close" aria-label="Schließen">✕</button></div>${sub ? `<p class="sub">${sub}</p>` : ''}`; }
const shareBtn = () => `<button class="btn ghost" data-act="share">Link teilen</button>`;
function inCmp(item) { return cmp.some(x => x.t === item.t && (x.oid ? x.oid === item.oid : x.k === item.k)); }
function cmpButton(item) {
  return inCmp(item) ? `<button class="btn ghost" data-act="cmpdel" data-item='${esc(JSON.stringify(item))}'>Aus dem Vergleich entfernen</button>`
    : `<button class="btn primary" data-act="cmpadd" data-item='${esc(JSON.stringify(item))}'>Zum Vergleich hinzufügen</button>`;
}
function cardSheet(s) {
  const c = cards[s.oid];
  if (!c) {
    ensureCard(s.oid).then(ok => { if (stack[stack.length - 1] === s) ok ? showSheet(s) : ($('#sheetBody').innerHTML = head('Karte nicht verfügbar', 'Zum Laden wird Internet gebraucht.')); });
    return head('<span class="spin"></span>Karte laden …');
  }
  const lang = s.lang || (c.de ? 'de' : 'en');
  const faces = lang === 'de' && c.de ? c.de.faces : c.faces;
  const imgs = faces.map(f => f.img).filter(Boolean);
  const texts = faces.map((f, i) => `<div class="ctext face"><span class="tl">${esc(f.name)} ${c.faces[i] ? sym(c.faces[i].mana) : ''}<br>${esc(f.type || '')}${c.faces[i] && c.faces[i].pt ? ' · ' + esc(c.faces[i].pt) : ''}</span>${sym(lang === 'de' && c.de ? f.text : f.oracle) || '<i>kein Text</i>'}</div>`).join('');
  const kws = cardKws(c);
  const rul = c.rulings == null ? '<p class="hint">Rulings noch nicht geladen (offline).</p>' : c.rulings.length ? c.rulings.map(r => `<div class="ruling"><small>${esc(r.d)}</small>${sym(r.t)}</div>`).join('') : '<p class="hint">Keine Rulings.</p>';
  const inDecks = decks.filter(d => d.entries.some(e => e.oid === c.oid)).map(d => esc(d.name)).join(', ');
  return head(esc(cardName(c)), (c.de ? esc(c.name) + ' · ' : '') + (inDecks ? 'in ' + inDecks : 'Gegnerkarte')) +
    imgs.map(u => `<img class="cardimg" src="${esc(u)}" alt="" loading="lazy">`).join('') +
    (kws.length ? `<div class="chips">${kws.map(k => `<button class="chip big${k.m ? ' m' : ''}" data-kw="${esc(k.k)}">${esc(k.k)}</button>`).join('')}</div>` +
      (kws.some(k => k.m) ? '<p class="hint">Gestrichelt: im Kartentext erwähnt (z. B. verliehen), nicht als Keyword der Karte selbst.</p>' : '') : '') +
    (c.de ? `<div class="toggle"><button data-act="lang" data-lang="de" class="${lang === 'de' ? 'on' : ''}">Deutsch (gedruckt)</button><button data-act="lang" data-lang="en" class="${lang === 'en' ? 'on' : ''}">Oracle (verbindlich)</button></div>` : '<p class="hint">Keine deutsche Ausgabe – Oracle-Text.</p>') +
    texts + cmpButton({ t: 'card', oid: c.oid }) + shareBtn() + `<h2>Rulings</h2>${rul}`;
}
function kwSheet(s) {
  const k = s.k, kw = R.keywords[k], deckCards = s.deck ? deckCardsWith(s.deck, k) : [];
  let body;
  if (kw) body = RB.section(kw.sec).map(n => ruleHTML(n)).join('');
  else if (RB.isAbilityWord(k)) body = `<p class="hint"><b>${esc(k)}</b> ist ein Ability Word: Es hat keine eigene Regel. Es gilt nur der Text der Karte.</p>` + ruleHTML('207.2c');
  else body = `<p class="hint">Für „${esc(k)}“ gibt es in den Comprehensive Rules (Stand ${esc(R.effective)}) noch keinen Abschnitt – vermutlich eine neue Mechanik. Schau in die Rulings der Karte.</p>`;
  const deName = REM[k] && REM[k].de && REM[k].de.name;
  return head(esc(k), (deName ? `Deutsch: ${esc(deName)} · ` : '') + (kw ? `Regel ${kw.sec} · ${kw.kind === 'action' ? 'Keyword Action' : 'Keyword Ability'}` : '')) +
    (REM[k] ? remHTML(k) + '<h2>Comprehensive Rules (verbindlich)</h2>' : '') + body +
    cmpButton({ t: 'kw', k }) + shareBtn() +
    (deckCards.length ? `<h2>Im Deck (${deckCards.length})</h2><div class="list">${deckCards.map(cardRow).join('')}</div>` : '');
}
function ruleSheet(s) {
  const n = s.n, par = /^\d{3}\.\d+[a-z]$/.test(n) ? RB.parentOf(n) : n;
  const nums = RB.subtree(par);
  const big = nums.length > 40 && /^\d{3}$/.test(par);
  const title = R.titles[par] || R.titles[RB.parentOf(par) || ''] || '';
  const list = big ? nums.filter(x => /^\d{3}(\.\d+)?$/.test(x)).map(x => `<button class="row" data-rule="${x}"><span class="main"><span class="t">${x} ${esc((R.rules[x] || '').split('\n')[0].slice(0, 90))}</span></span></button>`).join('')
    : nums.map(x => ruleHTML(x, x === n && n !== par)).join('');
  return head('Regel ' + esc(par), esc(title)) + (big ? `<div class="list">${list}</div>` : list) +
    `<button class="btn" data-act="inbook">Im Regelwerk öffnen</button>` + shareBtn();
}
function pickSheet(s) {   // add a keyword to a card in the comparison (granted effect)
  return head('Keyword hinzufügen', 'z. B. Flying durch ein Equipment') +
    `<input id="pickQ" class="name" type="search" placeholder="Keyword (englisch)" autocomplete="off">
     <div id="pickRes" class="kwgrid"></div>`;
}
function renderPick(q) {
  const lc = q.toLowerCase().trim();
  const ks = Object.keys(R.keywords).filter(k => !lc || k.toLowerCase().includes(lc) || ((REM[k] && REM[k].de && REM[k].de.name) || '').toLowerCase().includes(lc)).sort((a, b) => (a.toLowerCase().indexOf(lc) - b.toLowerCase().indexOf(lc)) || a.localeCompare(b)).slice(0, 40);
  $('#pickRes').innerHTML = ks.map(k => `<button class="chip" data-pick="${esc(k)}">${esc(k)}</button>`).join('');
}

/* ---------- views ---------- */
function deckCardsWith(deckId, k) {
  const d = decks.find(x => x.id === deckId); if (!d) return [];
  return d.entries.map(e => cards[e.oid]).filter(c => c && cardKws(c).some(x => x.k === k));
}
function cardRow(c, count, deckId) {
  const kws = cardKws(c);
  const th = (c.de ? c.de.faces[0].sm : null) || c.faces[0].sm;
  return `<button class="row" data-card="${c.oid}">${th ? `<img class="thumb" src="${esc(th)}" alt="" loading="lazy">` : ''}<span class="main"><span class="t">${count > 1 ? count + '× ' : ''}${esc(cardName(c))}</span>${c.de ? `<span class="s">${esc(c.name)}</span>` : ''}${kws.length ? `<span class="chips">${kws.slice(0, 6).map(k => `<span class="chip${k.m ? ' m' : ''}">${esc(k.k)}</span>`).join('')}</span>` : ''}</span></button>`;
}
function home() {
  const persisted = window.__persist;
  return `<h2>Decks</h2>` + (decks.length ? `<div class="list">${decks.map(d => `<button class="row" data-deck="${d.id}"><span class="main"><span class="t">${esc(d.name)}</span><span class="s">${d.entries.reduce((a, e) => a + e.count, 0)} Karten</span></span><span class="n">›</span></button>`).join('')}</div>` : `<p class="hint">Noch kein Deck. Füge eine Decklist ein (z. B. Export aus Moxfield oder Archidekt).</p>`) +
    `<button class="btn primary" data-act="import">Deck importieren</button>` +
    `<button class="btn" data-act="rules">Regelwerk lesen</button>` +
    (opp.length ? `<h2>Zuletzt nachgeschlagen</h2><div class="list">${opp.slice(0, 8).map(o => cards[o] ? cardRow(cards[o]) : '').join('')}</div>` : '') +
    `<p class="hint" style="margin-top:24px">Regeln: Comprehensive Rules, Stand ${esc(R ? R.effective : '…')}. Karten, Texte und Rulings: Scryfall. Keine eigenen Regeltexte.</p>` +
    (persisted === false ? `<p class="hint">⚠︎ Der Browser darf die Daten bei Platzmangel löschen. Auf dem iPhone: „Teilen → Zum Home-Bildschirm“, dann bleibt alles offline erhalten.</p>` : '') +
    (/iPhone|iPad/.test(navigator.userAgent) && !navigator.standalone ? `<p class="hint">Tipp: Über „Teilen → Zum Home-Bildschirm“ als App installieren, sonst löscht Safari die Daten nach einigen Tagen ohne Nutzung.</p>` : '');
}
function importView() {
  return `<p class="hint">Decklist einfügen – eine Karte pro Zeile, z. B. <code>1 Sol Ring (C21) 263</code>. Set und Nummer bestimmen die genaue (deutsche) Ausgabe.</p>
  <input id="dname" class="name" placeholder="Name des Decks" value="">
  <textarea id="dtext" placeholder="Commander\n1 Atraxa, Praetors' Voice (2X2) 190\n\nDeck\n1 Sol Ring (C21) 263\n…"></textarea>
  <button class="btn primary" data-act="doimport">Importieren</button><p id="istat" class="hint"></p>`;
}
function deckView() {
  const d = decks.find(x => x.id === route.id); if (!d) return '<p class="empty">Deck nicht gefunden.</p>';
  const tab = route.tab || 'rules';
  const seg = `<div class="seg"><button data-tab="rules" class="${tab === 'rules' ? 'on' : ''}">Regeln im Deck</button><button data-tab="cards" class="${tab === 'cards' ? 'on' : ''}">Karten</button></div>`;
  const ents = d.entries.filter(e => cards[e.oid]);
  const note = window.__note ? `<div class="links warn">⚠︎ ${esc(window.__note)} <button class="chip" data-act="note">OK</button></div>` : '';
  if (tab === 'rules') {
    const own = {}, ment = {};
    ents.forEach(e => cardKws(cards[e.oid]).forEach(k => { const t = k.m ? ment : own; t[k.k] = (t[k.k] || 0) + e.count; }));
    Object.keys(own).forEach(k => delete ment[k]);
    const chipList = o => Object.entries(o).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([k, n]) => `<button class="chip" data-kw="${esc(k)}">${esc(k)} <b>${n}</b></button>`).join('');
    return note + seg + (Object.keys(own).length ? `<h2>Keywords der Karten</h2><div class="kwgrid">${chipList(own)}</div>` : '<p class="empty">Keine Keywords.</p>') +
      (Object.keys(ment).length ? `<h2>Im Text erwähnt / verliehen</h2><div class="kwgrid">${chipList(ment).replace(/class="chip"/g, 'class="chip m"')}</div>` : '') +
      `<button class="btn danger" data-act="deldeck">Deck löschen</button>`;
  }
  const groups = {};
  ents.forEach(e => { const g = e.section === 'Commander' ? 'Commander' : e.section === 'Sideboard' ? 'Sideboard' : typeGroup(cards[e.oid]); (groups[g] = groups[g] || []).push(e); });
  const order = ['Commander'].concat(TYPES.map(t => t[1]), ['Sonstige', 'Sideboard']);
  return seg + order.filter(g => groups[g]).map(g => `<h2>${g} (${groups[g].reduce((a, e) => a + e.count, 0)})</h2><div class="list">${groups[g].sort((a, b) => cardName(cards[a.oid]).localeCompare(cardName(cards[b.oid]))).map(e => cardRow(cards[e.oid], e.count)).join('')}</div>`).join('');
}
function rulesHome() {
  const chapters = R.order.filter(n => /^\d{3}$/.test(n));
  return `<p class="hint">Comprehensive Rules, Stand ${esc(R.effective)}. Verbindlich ist nur dieser englische Text.</p>` +
    Object.entries(R.sections).map(([s, name]) => `<details class="sec"${route.open === s ? ' open' : ''}><summary>${s}. ${esc(name)}</summary><div class="list">${chapters.filter(c => c[0] === s).map(c => `<button class="row" data-ch="${c}"><span class="main"><span class="t">${c}. ${esc(R.rules[c])}</span></span><span class="n">›</span></button>`).join('')}</div></details>`).join('') +
    `<div class="list" style="margin-top:10px"><button class="row" data-ch="glossar"><span class="main"><span class="t">Glossar</span><span class="s">${Object.keys(R.glossary).length} Begriffe</span></span><span class="n">›</span></button></div>`;
}
function chapterView() {
  const ch = route.ch;
  if (ch === 'glossar') {
    const terms = Object.keys(R.glossary);
    const letters = [...new Set(terms.map(t => t[0].toUpperCase()))];
    return `<div class="toc">${letters.map(l => `<a class="chip" data-jump="g-${l}">${l}</a>`).join('')}</div>` +
      terms.map((t, i) => `${i === 0 || t[0].toUpperCase() !== terms[i - 1][0].toUpperCase() ? `<h2 id="g-${t[0].toUpperCase()}">${t[0].toUpperCase()}</h2>` : ''}<div class="rule gl"><b>${esc(t)}</b><br>${linkRules(R.glossary[t]).replace(/\n/g, '<br>')}</div>`).join('');
  }
  if (!R.rules[ch]) return '<p class="empty">Kapitel nicht gefunden.</p>';
  const nums = RB.subtree(ch), subs = nums.filter(n => /^\d{3}\.\d+$/.test(n));
  const all = R.order.filter(n => /^\d{3}$/.test(n)), i = all.indexOf(ch);
  const nav = `<div class="pager">${i > 0 ? `<button class="chip big" data-ch="${all[i - 1]}">‹ ${all[i - 1]}</button>` : '<span></span>'}${i < all.length - 1 ? `<button class="chip big" data-ch="${all[i + 1]}">${all[i + 1]} ›</button>` : ''}</div>`;
  const toc = subs.length > 12 ? `<details class="sec"><summary>Inhalt (${subs.length})</summary><div class="list">${subs.map(n => { const t = R.rules[n].split('\n')[0]; return `<button class="row" data-jump="r-${n}"><span class="main"><span class="t">${n} ${esc(t.length < 60 ? t : t.slice(0, 60) + '…')}</span></span></button>`; }).join('')}</div></details>` : '';
  return toc + nums.filter(n => n !== ch).map(n => `<div id="r-${n}">${ruleHTML(n, n === route.focus)}</div>`).join('') + nav;
}
function jumpTo(id) {
  const el = document.getElementById(id); if (!el) return;
  const y = el.getBoundingClientRect().top + window.scrollY - ($('#searchWrap').hidden ? 70 : 125);
  window.scrollTo(0, y);
}
function cmpKeywords() {   // [{k, from}]
  const out = [];
  cmp.forEach((it, i) => {
    if (it.t === 'kw') { const o = out.find(x => x.k === it.k); if (o) o.src.push(i); else out.push({ k: it.k, from: '', src: [i] }); return; }
    const c = cards[it.oid]; if (!c) return;
    cardKws(c, it.extra).forEach(k => { const o = out.find(x => x.k === k.k); if (o) { o.from += (o.from ? ', ' : '') + cardName(c); o.src.push(i); } else out.push({ k: k.k, from: cardName(c), m: k.m, src: [i] }); });
  });
  return out;
}
function compareView() {
  if (!cmp.length) return `<p class="empty">Noch nichts ausgewählt.<br><br>Öffne eine Karte oder ein Keyword und tippe „Zum Vergleich hinzufügen“ – oder suche oben.</p>`;
  const sel = cmp.map((it, i) => it.t === 'kw' ? `<span class="chip big on">${esc(it.k)}<button class="x" data-cmpdel="${i}" aria-label="entfernen" style="background:none;border:0;padding:0 0 0 6px">✕</button></span>`
    : `<span class="chip big">${esc(cards[it.oid] ? cardName(cards[it.oid]) : '?')}${(it.extra || []).map(k => ` +${esc(k)}`).join('')}<button class="x" data-addkw="${i}" style="background:none;border:0;padding:0 4px 0 8px;color:var(--acc)">+KW</button><button class="x" data-cmpdel="${i}" aria-label="entfernen" style="background:none;border:0;padding:0 0 0 4px">✕</button></span>`).join('');
  const kws = cmpKeywords().filter(x => R.keywords[x.k]);
  const other = cmpKeywords().filter(x => !R.keywords[x.k]);
  const hl = {}, conns = [];
  for (let i = 0; i < kws.length; i++) for (let j = i + 1; j < kws.length; j++) {
    if (cmp.length > 1 && kws[i].src.length === 1 && kws[j].src.length === 1 && kws[i].src[0] === kws[j].src[0]) continue;   // same card: skip
    const c = RB.connect(kws[i].k, kws[j].k); Object.assign(hl, c.hl); if (c.items.length) conns.push(c);
  }
  const KIND = { nennt: 'nennt', verweis: 'gemeinsamer Verweis auf', begriff: 'gemeinsamer Begriff' };
  const links = conns.length ? `<div class="links"><b>Mögliche Verbindungen</b> <span class="warn">– nur ein Hinweis, nicht vollständig</span><ul>${conns.map(c => `<li><b>${esc(c.a)} × ${esc(c.b)}</b>: ${c.items.map(it => `${KIND[it.kind]} ${it.kind === 'verweis' ? `<a class="ref" data-rule="${it.text}">${it.text}</a>` : '„' + esc(it.text) + '“'}${it.kind === 'verweis' ? ' (' + it.rules.slice(0, 4).map(n => `<a class="ref" data-rule="${n}">${n}</a>`).join(', ') + ')' : ''}`).join('; ')}</li>`).join('')}</ul></div>`
    : kws.length > 1 ? `<div class="links warn">Keine spezifische Verbindung gefunden. Das heißt nicht, dass es keine gibt – lies die Abschnitte unten.</div>` : '';
  const cols = kws.map(x => {
    const refs = [...new Set(RB.section(R.keywords[x.k].sec).flatMap(n => R.refs[n] || []))].filter(r => !r.startsWith(R.keywords[x.k].sec));
    return `<div class="col"><h4>${esc(x.k)}</h4><p class="sub">${R.keywords[x.k].sec}${x.from ? ' · ' + esc(x.from) : ''}</p>${remHTML(x.k)}${RB.section(R.keywords[x.k].sec).map(n => ruleHTML(n, hl[n])).join('')}${refs.length ? `<p class="sub" style="margin-top:8px">Verweist auf: ${refs.map(r => `<a class="ref" data-rule="${r}">${r}</a>`).join(', ')}</p>` : ''}</div>`;
  }).join('');
  return `<div class="sel">${sel}</div>` + links + (kws.length ? `<div class="cols">${cols}</div>` + (kws.length > 1 ? '<p class="hint">← wischen für weitere Keywords. Hervorgehoben: mögliche Berührungspunkte.</p>' : '') : '<p class="hint">Die gewählten Karten haben keine Keywords mit eigener Regel. Füge mit „+KW“ ein Keyword hinzu.</p>') +
    (other.length ? `<p class="hint">Ohne eigene Regel: ${other.map(o => esc(o.k)).join(', ')}</p>` : '') +
    `<button class="btn ghost" data-act="cmpclear">Vergleich leeren</button>`;
}

/* ---------- search ---------- */
let sTimer, sSeq = 0;
function searchView(q) {
  const lc = q.toLowerCase().trim();
  const ruleNum = /^\d{3}(\.\d+[a-z]?)?$/.test(lc) && R.rules[lc] ? lc : null;
  const all = Object.values(cards);
  const hit = c => c.name.toLowerCase().includes(lc) || (c.de && c.de.name.toLowerCase().includes(lc));
  const score = c => { const n = cardName(c).toLowerCase(), e = c.name.toLowerCase(); return (n.startsWith(lc) || e.startsWith(lc)) ? 0 : 1; };
  const own = all.filter(c => hit(c)).sort((a, b) => score(a) - score(b) || cardName(a).localeCompare(cardName(b))).slice(0, 15);
  const deHits = Object.keys(DE_KW).filter(n => n.includes(lc)).map(n => DE_KW[n]);
  const kws = [...new Set(deHits.concat(Object.keys(R.keywords).filter(k => k.toLowerCase().includes(lc))))].sort((a, b) => a.toLowerCase().indexOf(lc) - b.toLowerCase().indexOf(lc) || a.length - b.length).slice(0, 12);
  const words = lc.split(/\s+/).filter(w => w.length >= 3);
  const gl = lc.length >= 3 ? Object.keys(R.glossary).filter(g => { const gg = g.toLowerCase(); return !R.keywords[g] && (gg.includes(lc) || words.includes(gg)); }).slice(0, 6) : [];
  const rules = lc.length >= 4 && !ruleNum ? ruleSearch(lc, words) : { list: [], total: 0 };
  return (ruleNum ? `<h2>Regel</h2><div class="list"><button class="row" data-rule="${ruleNum}"><span class="main"><span class="t">${ruleNum}</span><span class="s">${esc(R.rules[ruleNum].slice(0, 100))}</span></span></button></div>` : '') +
    (kws.length ? `<h2>Keywords</h2><div class="kwgrid">${kws.map(k => { const d = REM[k] && REM[k].de && REM[k].de.name; return `<button class="chip" data-kw="${esc(k)}">${esc(k)}${d && d.toLowerCase() !== k.toLowerCase() ? ` <span style="opacity:.6">· ${esc(d)}</span>` : ''}</button>`; }).join('')}</div>` : '') +
    (own.length ? `<h2>Gespeicherte Karten</h2><div class="list">${own.map(c => cardRow(c)).join('')}</div>` : '') +
    (rules.list.length ? `<h2>In den Regeln (${rules.total})</h2><div class="list">${rules.list.map(n => `<button class="row" data-rule="${n}"><span class="main"><span class="t">${n} ${esc(heading(n))}</span><span class="s">${esc(snippet(R.rules[n], lc, words))}</span></span></button>`).join('')}</div>` : '') +
    (gl.length ? `<h2>Glossar</h2><div class="list">${gl.map(g => `<button class="row" data-gl="${esc(g)}"><span class="main"><span class="t">${esc(g)}</span><span class="s">${esc(R.glossary[g].split('\n')[0])}</span></span></button>`).join('')}</div>` : '') +
    `<h2>Online (Scryfall)</h2><div id="online">${lc.length < 3 ? '<p class="hint">Ab 3 Zeichen wird online gesucht.</p>' : navigator.onLine ? '<p class="hint"><span class="spin"></span>Suche …</p>' : '<p class="hint">Offline – gegnerische Karten über ihr Keyword nachschlagen.</p>'}</div>`;
}
function heading(n) {   // section title for a rule number, e.g. 903.8 -> "Commander"
  const top = n.slice(0, 3), mid = (n.match(/^\d{3}\.\d+/) || [])[0];
  const t = mid && R.rules[mid] && R.rules[mid].length < 45 && !/\.$/.test(R.rules[mid]) ? R.rules[mid] : '';
  return '· ' + (R.titles[top] || '') + (t && t !== R.titles[top] ? ' › ' + t : '');
}
function snippet(text, lc, words) {
  const t = text.split('\n')[0], l = t.toLowerCase();
  let i = l.indexOf(lc); if (i < 0) i = Math.max(0, ...words.map(w => l.indexOf(w)));
  const a = Math.max(0, i - 40);
  return (a ? '… ' : '') + t.slice(a, a + 130) + (t.length > a + 130 ? ' …' : '');
}
let RS_CACHE = {};
function ruleSearch(lc, words) {
  if (RS_CACHE[lc]) return RS_CACHE[lc];
  const hits = [];
  R.order.forEach((n, idx) => {
    const t = R.rules[n].toLowerCase();
    const phrase = t.includes(lc), all = words.length > 1 && words.every(w => t.includes(w));
    if (!phrase && !all) return;
    const head = (R.titles[n.slice(0, 3)] || '').toLowerCase();
    let s = (phrase ? 3 : 1) + (t.split(lc).length - 1);
    if (words.some(w => head.startsWith(w.slice(0, 5)))) s += 3;          // inside a section named like the query
    if (/^\d{3}\.\d+$/.test(n)) s += 1;                                  // main rules before sub-rules
    if (n[0] === '9' || n[0] === '8') s -= 1;                              // variants after core rules
    hits.push([s, n, idx]);
  });
  hits.sort((a, b) => b[0] - a[0] || a[2] - b[2]);
  if (Object.keys(RS_CACHE).length > 50) RS_CACHE = {};
  return (RS_CACHE[lc] = { list: hits.slice(0, 10).map(h => h[1]), total: hits.length });
}
let onlineRes = [];
async function runOnline(q) {
  const seq = ++sSeq;
  if (q.trim().length < 3 || !navigator.onLine) return;
  try {
    const res = await onlineSearch(q.trim());
    if (seq !== sSeq || !$('#online')) return;
    onlineRes = res;
    $('#online').innerHTML = res.length ? `<div class="list">${res.map((c, i) => `<button class="row" data-online="${i}">${img(faceList(c)[0], c, 'small') ? `<img class="thumb" src="${esc(img(faceList(c)[0], c, 'small'))}" alt="">` : ''}<span class="main"><span class="t">${esc(c.printed_name || c.name)}</span><span class="s">${esc(c.name)} · ${esc(c.type_line || '')}</span></span></button>`).join('')}</div>` : '<p class="hint">Nichts gefunden.</p>';
  } catch (e) { if ($('#online')) $('#online').innerHTML = `<p class="hint">Online-Suche fehlgeschlagen: ${esc(e.message)}</p>`; }
}

/* ---------- render ---------- */
function updCmpBtn() { $('#cmpN').textContent = cmp.length; $('#cmpBtn').hidden = route.v === 'compare'; }
function render() {
  const q = route.v === 'search' ? route.q || '' : '';
  if (!render.typing) $('#q').value = q;
  $('#back').hidden = route.v === 'home';
  $('#searchWrap').hidden = route.v === 'import';
  const d = route.v === 'deck' ? decks.find(x => x.id === route.id) : null;
  $('#title').textContent = route.v === 'deck' && d ? d.name : route.v === 'compare' ? 'Vergleich' : route.v === 'import' ? 'Deck importieren' :
    route.v === 'search' ? 'Suche' : route.v === 'rules' ? (route.ch === 'glossar' ? 'Glossar' : route.ch && R && R.rules[route.ch] ? route.ch + '. ' + R.rules[route.ch] : 'Regelwerk') : 'Regelbuch';
  updCmpBtn();
  if (!R) { $('#view').innerHTML = '<p class="empty"><span class="spin"></span>Regeln laden …</p>'; return; }
  if (route.v === 'search') { $('#view').innerHTML = searchView(q); if (!render.noOnline) { clearTimeout(sTimer); sTimer = setTimeout(() => runOnline(q), 300); } return; }
  $('#view').innerHTML = route.v === 'deck' ? deckView() : route.v === 'compare' ? compareView() : route.v === 'import' ? importView() :
    route.v === 'rules' ? (route.ch ? chapterView() : rulesHome()) : home();
  if (route.v === 'rules' && route.focus) requestAnimationFrame(() => jumpTo('r-' + route.focus));
}

/* ---------- events ---------- */
document.addEventListener('click', async e => {
  const t = e.target.closest('button,a,.scrim'); if (!t) return;
  const ds = t.dataset;
  if (t.classList.contains('scrim')) return closeSheet();
  if (t.id === 'back') return history.back();
  if (t.id === 'cmpBtn') return go({ v: 'compare' });
  if (ds.deck) return go({ v: 'deck', id: ds.deck, tab: 'rules' });
  if (ds.tab) { route.tab = ds.tab; history.replaceState({ r: route, s: 0 }, '', url(route)); return render(); }
  if (ds.ch) return go({ v: 'rules', ch: ds.ch });
  if (ds.jump) { const d = t.closest('details'); if (d && !d.contains(document.getElementById(ds.jump))) d.open = false; return jumpTo(ds.jump); }
  if (ds.card) return openSheet({ t: 'card', oid: ds.card });
  if (ds.kw) return openSheet({ t: 'kw', k: ds.kw, deck: route.v === 'deck' ? route.id : null });
  if (ds.rule) return openSheet({ t: 'rule', n: ds.rule });
  if (ds.gl) return openSheet({ t: 'gl', g: ds.gl });
  if (ds.online) {
    const sc = onlineRes[+ds.online]; t.querySelector('.s').innerHTML = '<span class="spin"></span>lade …';
    try { const c = await loadOpponent(sc); openSheet({ t: 'card', oid: c.oid }); } catch (err) { toast('Laden fehlgeschlagen'); }
    return;
  }
  if (ds.cmpdel != null && !ds.item) { cmp.splice(+ds.cmpdel, 1); saveCmp(); return render(); }
  if (ds.addkw != null) { openSheet({ t: 'pick', i: +ds.addkw }); renderPick(''); return; }
  if (ds.pick) { const s = stack[stack.length - 1]; const it = cmp[s.i]; it.extra = (it.extra || []).concat([ds.pick]); saveCmp(); closeSheet(); setTimeout(render, 30); return; }
  switch (ds.act) {
    case 'close': return closeSheet();
    case 'share': return share();
    case 'import': return go({ v: 'import' });
    case 'rules': return go({ v: 'rules' });
    case 'inbook': { const n = stack[stack.length - 1].n; const r = { v: 'rules', ch: n.slice(0, 3), focus: n }; stack = []; closeSheetUI(); route = r; history.replaceState({ r, s: 0 }, '', url(r)); render(); return; }
    case 'lang': { const s = stack[stack.length - 1]; s.lang = ds.lang; return showSheet(s); }
    case 'cmpadd': { cmp.push(JSON.parse(ds.item)); saveCmp(); toast('Zum Vergleich hinzugefügt (' + cmp.length + ')'); showSheet(stack[stack.length - 1]); if (route.v === 'compare') render(); return; }
    case 'cmpdel': { const it = JSON.parse(ds.item); cmp = cmp.filter(x => !(x.t === it.t && (x.oid ? x.oid === it.oid : x.k === it.k))); saveCmp(); showSheet(stack[stack.length - 1]); if (route.v === 'compare') render(); return; }
    case 'cmpclear': cmp = []; saveCmp(); return render();
    case 'note': window.__note = ''; return render();
    case 'deldeck': {
      if (t.dataset.sure !== '1') { t.dataset.sure = '1'; t.textContent = 'Wirklich löschen? Nochmal tippen'; return; }
      decks = decks.filter(x => x.id !== route.id); saveDecks();
      const used = new Set(decks.flatMap(x => x.entries.map(e => e.oid)).concat(opp));
      Object.keys(cards).forEach(o => { if (!used.has(o)) delete cards[o]; }); saveCards();
      return go({ v: 'home' }, true);
    }
    case 'doimport': {
      const name = $('#dname').value.trim(), text = $('#dtext').value;
      if (!navigator.onLine) return toast('Für den Import wird Internet gebraucht');
      t.disabled = true; const st = $('#istat');
      try {
        const r = await importDeck(name, text, m => st.innerHTML = '<span class="spin"></span>' + esc(m));
        toast(`Importiert: ${r.deck.entries.length} Karten`);
        window.__note = (r.missing.length || r.bad.length) ? 'Nicht gefunden: ' + r.missing.concat(r.bad).join(', ') : '';
        go({ v: 'deck', id: r.deck.id, tab: 'rules' }, true);
      } catch (err) { st.textContent = 'Fehler: ' + err.message; t.disabled = false; }
      return;
    }
  }
});
$('#q').addEventListener('input', () => {   // search is its own page: Zurück returns to the results
  const q = $('#q').value;
  if (!q.trim()) { if (route.v === 'search') history.back(); return; }
  if (route.v !== 'search') { route = { v: 'search', q }; history.pushState({ r: route, s: 0 }, '', url(route)); stack = []; closeSheetUI(); }
  else { route.q = q; history.replaceState({ r: route, s: 0 }, '', url(route)); }
  render.typing = true; render(); render.typing = false;
});
document.addEventListener('input', e => { if (e.target.id === 'pickQ') renderPick(e.target.value); });
$('#q').addEventListener('keydown', e => { if (e.key === 'Enter') e.target.blur(); });

/* ---------- start ---------- */
(async function start() {
  const init = parseHash(location.hash);
  route = init.r;
  history.replaceState({ r: route, s: 0 }, '', url(route));
  render();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => { });
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().then(p => { window.__persist = p; if (route.v === 'home') render(); });
  const [r, rm] = await Promise.all([fetch('rules.json'), fetch('reminders.json').catch(() => null)]);
  R = await r.json(); RB.init(R);
  try { if (rm && rm.ok) REM = await rm.json(); } catch (e) { REM = {}; }
  Object.keys(REM).forEach(k => { const n = REM[k].de && REM[k].de.name; if (n) DE_KW[n.toLowerCase()] = k; });
  // recompute "mentioned" keywords (rules may have changed) and retry missing rulings when online
  Object.values(cards).forEach(c => c.ment = RB.mentions(c.faces.map(f => f.oracle).join('\n'), c.kw));
  render();
  if (init.s && (init.s.t !== 'rule' || R.rules[init.s.n])) openSheet(init.s);
  if (navigator.onLine) prefetchImages(Object.values(cards));
  if (navigator.onLine) { const todo = Object.values(cards).filter(c => c.rulings == null).slice(0, 50); for (const c of todo) await fetchRulings(c); if (todo.length) saveCards(); }
})();
