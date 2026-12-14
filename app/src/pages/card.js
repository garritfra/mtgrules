/* A card: image, name and text (Oracle or printed in the card language), its keywords with reminder text,
   the rules topics it touches, rulings, decks it is in. Text, prints and rulings come from Scryfall (cached). */
import { $, esc, online } from '../util.js';
import { show } from '../ui/popover.js';
import { t } from '../i18n.js';
import { settings, cache } from '../store.js';
import { LANGS, SHORT } from '../config.js';
import { IDX, cardIdx, locName, rowKws } from '../data.js';
import { route as current } from '../router.js';
import { scheduleRender, renderKeep } from '../render.js';
import { cardHref, xHref, scryfallSearch } from '../links.js';
import { cardConcepts } from '../model.js';
import { pushRecent } from '../recent.js';
import { cardKey, cardPath, getPrint, getRulings, needRulings, loadCard, wasTried, isLoading, getPrints, getPrintByKey, printKey } from '../scryfall.js';
import { mana, L, kwLine, conceptList, rulingHTML, rulingsFoot, notFoundHTML, decksWith, extLink } from '../ui/html.js';
import { crName } from '../lib/rules.js';
import { copyMenu } from '../ui/copymenu.js';
import { edhrecSlug, edhrecPage, getSimilar, similarLoading, similarFailed, similarCards, localizeSimilar, similarPrintsSettled } from '../edhrec.js';

/** EDHREC's card page (null if the card isn't on EDHREC) */
const edhrec = (i, en) => { const s = edhrecSlug(i, en); return s ? edhrecPage(s) : null; };

/* ---------- similar cards: EDHREC's list, loaded when the section scrolls into view, then kept with the card ---------- */
const simRow = (j, l, settled, en) => {
  const loc = locName(j, l), cc = cache[cardKey(j)], pr = cc && l !== 'en' ? cc.prints[l] : null;
  // the thumbnail shows the print the card page will show: the one in the card language, English only if there is none
  const sm = cc && (pr ? pr.faces[0].sm : (pr === null || pr === 0 || settled) ? cc.faces[0].sm : null);
  const row = `<a class="item" href="${cardHref(j)}">${sm ? `<img class="thumb" src="${esc(sm)}" alt="" loading="lazy">` : '<span class="thumb" aria-hidden="true"></span>'}<span class="main"><span class="t">${esc(loc)} ${mana(IDX.cards[j][2])}</span><span class="s">${loc !== IDX.cards[j][0] ? esc(IDX.cards[j][0]) + ' · ' : ''}${esc(IDX.cards[j][1])}</span></span></a>`;
  return en ? `<div class="simrow">${row}<a class="simx" href="${xHref('card:' + en, 'card:' + IDX.cards[j][0])}" aria-label="${esc(t('c.compareWith', { a: en, b: IDX.cards[j][0] }))}" title="${esc(t('c.compareWith', { a: en, b: IDX.cards[j][0] }))}">⇄</a></div>` : row;
};
/** six placeholder rows while loading: the page doesn't jump when the list arrives */
const simSkeleton = busy => `<div class="list similar skel" aria-busy="${busy}">${'<div class="item"><span class="thumb"></span><span class="main"><span class="t"></span><span class="s"></span></span></div>'.repeat(6)}</div>`;
function similarHTML(i, en, c, l) {
  const s = edhrecSlug(i, en); if (!s || !c) return '';
  const head = `<h2>${t('c.similar')}</h2>`, foot = `<p class="note">${t('c.similarFoot', { link: `<a href="${esc(edhrecPage(s))}" target="_blank" rel="noopener">EDHREC</a>` })}</p>`;
  if (c.similar) {
    const js = similarCards(c);
    if (l !== 'en') localizeSimilar(c, l).then(ch => ch && current.p === 'card' && scheduleRender());
    const settled = similarPrintsSettled(c, l);
    return head + (js.length ? `<div class="list similar">${js.map(j => simRow(j, l, settled, en)).join('')}</div>` + foot : `<p class="hint">${t('c.similarNone')}</p>`);
  }
  if (!online()) return '';
  if (similarFailed(s)) return head + `<p class="hint">${t('c.similarNone')}</p>`;
  return `<section id="similar">${head}${simSkeleton(similarLoading(s))}${foot}</section>`;
}
let simObs = null;
/** start loading when the section comes near the viewport (no request for people who never scroll there) */
function watchSimilar(route) {
  if (simObs) { simObs.disconnect(); simObs = null; }
  const el = $('#similar'); if (!el) return;
  const i = route.ci != null ? route.ci : cardIdx(route.name); if (i == null) return;
  const go = () => {
    const c = cache[cardKey(i)], s = edhrecSlug(i, IDX.cards[i][0]);
    getSimilar(c, s).then(refresh(route.name));
    if (similarLoading(s)) { const sk = $('#similar .skel'); if (sk) sk.setAttribute('aria-busy', 'true'); }
  };
  if (!('IntersectionObserver' in window)) return go();
  simObs = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { simObs.disconnect(); simObs = null; go(); } }, { rootMargin: '300px 0px' });
  simObs.observe(el);
}
/* ---------- editions ---------- */
const year = d => (d || '').slice(0, 4);
/** the print on screen: the one in the URL, else the newest in the card language (English: Scryfall's default print) */
const shownPrint = (route, c, l, p) => (route.print && p) || (p && p.set ? p : l === 'en' ? c : null);
/** compact chip next to the languages: "SLD · #2868 · 2026 ▾" – opens the list of prints */
function printChip(route, c, l, p) {
  const cur = shownPrint(route, c, l, p);
  const label = cur && cur.set ? [cur.set.toUpperCase(), cur.cn && '#' + cur.cn, year(cur.date)].filter(Boolean).join(' · ') : t('c.print');
  return `<button class="chip pchip" data-act="prints" aria-haspopup="dialog" title="${esc(cur && cur.setName ? t('c.printOf', { p: cur.setName }) : t('c.print'))}">${esc(label)}<span class="caret" aria-hidden="true">▾</span></button>`;
}
/** the sheet: every print in the card language, newest first (loaded from Scryfall when first opened) */
function printSheet(route, c, en, l, p) {
  const cur = shownPrint(route, c, l, p), curKey = cur && cur.set && cur.cn ? printKey(cur) : null;
  const list = (c.printList || {})[l];
  const h = `<div data-sheet="prints"><div class="kicker">${t('c.prints')} · ${esc(LANGS[l] || l)}</div><h3>${esc(en)}</h3>`;
  if (!list) return h + `<p class="hint">${online() ? `<span class="spin"></span>${t('loading')}` : t('offlineNA')}</p></div>`;
  if (!list.items.length) return h + `<p class="hint">${t('c.noPrints')}</p></div>`;
  return h + `<div class="list prints gap-top">` + list.items.map(x => {
    const k = printKey(x), on = k === curKey;
    return `<a class="item${on ? ' on' : ''}" href="${cardHref(en, l, k)}" data-replace="1"${on ? ' aria-current="true"' : ''}><span class="main"><span class="t">${esc(x.setName || x.set.toUpperCase())}</span><span class="s">${esc(x.set.toUpperCase())} · #${esc(x.cn)} · ${year(x.date)}${x.digital ? ' · ' + t('c.digitalOnly') : ''}</span></span>${on ? '<span class="r">✓</span>' : ''}</a>`;
  }).join('') + (list.next ? `<button class="more" data-act="moreprints">${t('showMore')}</button>` : '') + `</div></div>`;
}
function openPrints(route, more) {
  const i = route.ci != null ? route.ci : cardIdx(route.name), c = cache[i != null ? cardKey(i) : (route.name || '').toLowerCase()]; if (!c) return;
  const l = route.lang || settings.lang, en = i != null ? IDX.cards[i][0] : c.name;
  const p = route.print ? (c.byPrint || {})[route.print + '/' + l] : l !== 'en' ? c.prints[l] : null;
  const draw = () => show(printSheet(route, c, en, l, p || null));
  if (!more) draw();
  getPrints(c, l, more).then(ok => { if (ok && $('#pop [data-sheet="prints"]')) { const y = $('.pop-card').scrollTop; draw(); $('.pop-card').scrollTop = y; } });
}

/* prints being fetched right now (oracle id + ':' + language or print/language) */
const inflight = new Set();
/** fetch a print once (same keys as scryfall.js) and re-render when it's done – also when it failed */
function track(name, k, fetchIt) {
  if (inflight.has(k) || wasTried('print:' + k) || !online()) return;
  inflight.add(k);
  fetchIt().finally(() => { inflight.delete(k); if (stillHere(name)) scheduleRender(); });
}
const stillHere = name => current.p === 'card' && current.name === name;
const refresh = name => changed => changed && stillHere(name) && scheduleRender();
const loadThenRender = (name, key, path) => loadCard(name, key, path).then(ok => { if (current.p === 'card' || current.p === 'x') scheduleRender(); return ok; });

function render(route) {
  const name = route.name, i = route.ci != null ? route.ci : cardIdx(name);
  const ck = i != null ? cardKey(i) : (name || '').toLowerCase(), c = cache[ck];
  const l = route.lang || settings.lang;
  if (i == null && !c) {
    loadThenRender(name);
    return wasTried('card:' + name) && !isLoading(name) ? notFoundHTML(name, online() ? 'c.notFound' : 'c.offline') : `<p class="empty"><span class="spin"></span>${t('c.loading')}</p>`;
  }
  const row = i != null ? IDX.cards[i] : null, en = row ? row[0] : c.name;
  // the print shown: the one in the URL (/card/<slug>/<lang>/<set>-<number>), else the newest in the card language
  const chosen = c && route.print ? (c.byPrint || {})[route.print + '/' + l] : undefined;
  const p = c && route.print && chosen ? chosen : c && l !== 'en' ? c.prints[l] : null;
  if (!c) loadThenRender(en, i != null && IDX.slugs[i] ? ck : null, i != null ? cardPath(i) : null);
  else if (route.print && chosen === undefined) track(name, c.oid + ':' + route.print + '/' + l, () => getPrintByKey(c, route.print, l));
  else if (l !== 'en' && (!route.print || chosen === 0) && c.prints[l] === undefined) track(name, c.oid + ':' + l, () => getPrint(c, l));
  // the print for this language is on its way: wait for it (< 1 s) instead of showing the English one and switching
  const printPending = c && (inflight.has(c.oid + ':' + route.print + '/' + l) || (!route.print && inflight.has(c.oid + ':' + l)));
  if (needRulings(c)) getRulings(c).then(refresh(name));
  pushRecent(cardHref(en));

  const locN = p ? p.name : (i != null ? locName(i, l) : en);
  const kws = row ? rowKws(i) : { own: (c.kw || []).map(k => crName(k) || k), ment: [] };
  const avail = ['en'].concat(row ? Object.keys(IDX.raw).filter(x => IDX.raw[x][i]) : []).concat(c ? Object.keys(c.prints).filter(x => c.prints[x]) : []);
  const langs = [...new Set(['en', l].concat(avail))];
  const showOracle = l === 'en' || route.oracle || (c && p === 0);   // English prints: Scryfall has only the Oracle text
  const faces = c ? (showOracle || !p ? c.faces.map(f => ({ name: f.name, type: f.type, text: f.oracle, img: f.img })) : p.faces) : null;
  const image = c && !printPending ? ((p && p.faces[0].img) || c.faces[0].img) : null;
  const scry = (p && p.uri) || (c && c.uri) || scryfallSearch('!"' + en + '"');
  const img2 = c && c.faces.length > 1 && c.faces[1].img && c.faces[1].img !== c.faces[0].img ? ((p && p.faces[1] && p.faces[1].img) || c.faces[1].img) : null;
  const tline = (p && !showOracle && p.faces.map(f => f.type).filter(Boolean).join(' // ')) || (row ? row[1] : c.faces.map(f => f.type).join(' // '));

  const text = !c ? `<p class="hint">${online() ? `<span class="spin"></span>${t('c.textLoading')}` : t('c.textOffline')}</p>`
    : (l !== 'en' && p ? `<div class="seg"><button data-act="txt" data-v="0" class="${!showOracle ? 'on' : ''}">${t('c.printed', { lang: esc(LANGS[l]) })}</button><button data-act="txt" data-v="1" class="${showOracle ? 'on' : ''}">${t('c.oracle')}</button></div>`
      : (l !== 'en' && p === 0 ? `<p class="hint">${t('c.noPrint', { lang: esc(LANGS[l]) })}</p>` : ''))
    + faces.map((f, j) => `<div class="ctext" lang="${showOracle ? 'en' : l}"><span class="tl">${faces.length > 1 ? esc(f.name) + ' · ' : ''}${esc(f.type || '')}</span>${L(f.text, { once: false, lang: showOracle ? 'en' : l }) || `<i>${t('c.noText')}</i>`}${c.faces[j] && c.faces[j].pt ? `<span class="pt">${esc(c.faces[j].pt)}</span>` : ''}</div>`).join('');
  const rulings = c && c.rulings ? (c.rulings.length ? `<div class="list rulings">${c.rulings.map(r => rulingHTML(r)).join('')}</div>${rulingsFoot()}` : `<p class="hint">${t('c.noRulings')}</p>`)
    : `<p class="hint">${online() ? `<span class="spin"></span>${t('loading')}` : t('offlineNA')}</p>`;

  return `<div class="cardhead"><div class="cimgs">${printPending ? '<span class="cardimg" aria-hidden="true"></span>' : ''}${image ? `<button class="cimgbtn${route.zoom ? ' big' : ''}" data-act="zoom" aria-label="${esc(t('c.zoom'))}"><img class="cardimg" src="${esc(image)}" alt="">${img2 ? `<img class="cardimg" src="${esc(img2)}" alt="">` : ''}</button>` : ''}</div><div class="chead">
    <div class="kicker">${t('card')}</div><h1>${esc(locN)} ${mana(row ? row[2] : c.faces[0].mana)}</h1>
    <p class="sub">${locN !== en ? esc(en) + ' · ' : ''}${esc(tline)}</p></div><div class="cbody">
    <div class="langs">${langs.map(x => `<a class="chip${x === l ? ' on' : ''}" href="${cardHref(en, x)}" data-replace="1">${SHORT[x]}</a>`).join('')}${c ? printChip(route, c, l, p) : ''}</div>
    ${c && route.print && c.byPrint && c.byPrint[route.print + '/' + l] === 0 ? `<p class="hint">${t('c.printMissing', { p: esc(route.print) })}</p>` : ''}
    ${text}
  </div></div>` +
    (kws.own.length || kws.ment.length ? `<h2>${t('keywords')}</h2><div class="list">${kws.own.map(k => kwLine(k, false)).join('')}${kws.ment.map(k => kwLine(k, true)).join('')}</div>` : '') +
    conceptList(cardConcepts(i, c), t('c.rules')) +
    `<div class="actions"><a class="btn" href="${xHref('card:' + en)}">⇄ ${t('compare')}</a><button class="btn" data-act="share">${t('share')}</button>${copyMenu()}</div>` +
    extLink(scry, t('c.scryfall'), t('c.scryfallHint')) +
    (edhrec(i, en) ? extLink(edhrec(i, en), 'EDHREC', t('c.edhrecHint')) : '') +
    `<h2>${t('rulings')}</h2>` + rulings + similarHTML(i, en, c, l) + decksWith(en);
}

export default {
  render, needsCards: true, keep: ['oracle', 'zoom'],   // zoom: the enlarged image survives background re-renders
  after: watchSimilar,
  actions: {
    prints: (el, e, route) => openPrints(route),
    moreprints: (el, e, route) => openPrints(route, true),
    txt: (el, e, route) => { route.oracle = el.dataset.v === '1' ? 1 : 0; renderKeep(); },
    zoom: (el, e, route) => { e.preventDefault(); route.zoom = route.zoom ? 0 : 1; el.classList.toggle('big', !!route.zoom); },
  },
};
