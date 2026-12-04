/* A card: image, name and text (Oracle or printed in the card language), its keywords with reminder text,
   the rules topics it touches, rulings, decks it is in. Text, prints and rulings come from Scryfall (cached). */
import { esc, online } from '../util.js';
import { t } from '../i18n.js';
import { settings, cache } from '../store.js';
import { LANGS, SHORT } from '../config.js';
import { IDX, cardIdx, locName, rowKws } from '../data.js';
import { route as current } from '../router.js';
import { scheduleRender, renderKeep } from '../render.js';
import { cardHref, xHref, scryfallSearch } from '../links.js';
import { cardConcepts } from '../model.js';
import { pushRecent } from '../recent.js';
import { cardKey, cardPath, getPrint, getRulings, needRulings, loadCard, wasTried, isLoading } from '../scryfall.js';
import { mana, L, kwLine, conceptList, rulingHTML, rulingsFoot, notFoundHTML, decksWith, extLink } from '../ui/html.js';
import { crName } from '../lib/rules.js';
import { slug } from '../lib/search.js';
import { copyMenu } from '../ui/copymenu.js';

/** EDHREC's card page: the same slug as ours, of the front face (Delver of Secrets, Fire // Ice -> fire). Not for
    digital-only cards (not on EDHREC), joke cards and names that need a set suffix (not there under a plain name). */
const edhrec = (i, en) => (i == null || (!IDX.cards[i][5] && !IDX.slugs[i] && !IDX.digital.has(i))) ? 'https://edhrec.com/cards/' + slug(en.split(' // ')[0]) : null;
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
  const p = c && l !== 'en' ? c.prints[l] : null;
  if (!c) loadThenRender(en, i != null && IDX.slugs[i] ? ck : null, i != null ? cardPath(i) : null);
  else if (l !== 'en' && p === undefined) getPrint(c, l).then(refresh(name));
  if (needRulings(c)) getRulings(c).then(refresh(name));
  pushRecent(cardHref(en));

  const locN = p ? p.name : (i != null ? locName(i, l) : en);
  const kws = row ? rowKws(i) : { own: (c.kw || []).map(k => crName(k) || k), ment: [] };
  const avail = ['en'].concat(row ? Object.keys(IDX.raw).filter(x => IDX.raw[x][i]) : []).concat(c ? Object.keys(c.prints).filter(x => c.prints[x]) : []);
  const langs = [...new Set(['en', l].concat(avail))];
  const showOracle = l === 'en' || route.oracle || (c && p === 0);
  const faces = c ? (showOracle || !p ? c.faces.map(f => ({ name: f.name, type: f.type, text: f.oracle, img: f.img })) : p.faces) : null;
  const image = c ? ((p && p.faces[0].img) || c.faces[0].img) : null;
  const scry = (p && p.uri) || (c && c.uri) || scryfallSearch('!"' + en + '"');
  const img2 = c && c.faces.length > 1 && c.faces[1].img && c.faces[1].img !== c.faces[0].img ? ((p && p.faces[1] && p.faces[1].img) || c.faces[1].img) : null;
  const tline = (p && !showOracle && p.faces.map(f => f.type).filter(Boolean).join(' // ')) || (row ? row[1] : c.faces.map(f => f.type).join(' // '));

  const text = !c ? `<p class="hint">${online() ? `<span class="spin"></span>${t('c.textLoading')}` : t('c.textOffline')}</p>`
    : (l !== 'en' && p ? `<div class="seg"><button data-act="txt" data-v="0" class="${!showOracle ? 'on' : ''}">${t('c.printed', { lang: esc(LANGS[l]) })}</button><button data-act="txt" data-v="1" class="${showOracle ? 'on' : ''}">${t('c.oracle')}</button></div>`
      : (l !== 'en' && p === 0 ? `<p class="hint">${t('c.noPrint', { lang: esc(LANGS[l]) })}</p>` : ''))
    + faces.map((f, j) => `<div class="ctext" lang="${showOracle ? 'en' : l}"><span class="tl">${faces.length > 1 ? esc(f.name) + ' · ' : ''}${esc(f.type || '')}</span>${L(f.text, { once: false, lang: showOracle ? 'en' : l }) || `<i>${t('c.noText')}</i>`}${c.faces[j] && c.faces[j].pt ? `<span class="pt">${esc(c.faces[j].pt)}</span>` : ''}</div>`).join('');
  const rulings = c && c.rulings ? (c.rulings.length ? `<div class="list rulings">${c.rulings.map(r => rulingHTML(r)).join('')}</div>${rulingsFoot()}` : `<p class="hint">${t('c.noRulings')}</p>`)
    : `<p class="hint">${online() ? `<span class="spin"></span>${t('loading')}` : t('offlineNA')}</p>`;

  return `<div class="cardhead"><div class="cimgs">${image ? `<button class="cimgbtn" data-act="zoom" aria-label="${esc(t('c.zoom'))}"><img class="cardimg" src="${esc(image)}" alt="">${img2 ? `<img class="cardimg" src="${esc(img2)}" alt="">` : ''}</button>` : ''}</div><div class="chead">
    <div class="kicker">${t('card')}</div><h1>${esc(locN)} ${mana(row ? row[2] : c.faces[0].mana)}</h1>
    <p class="sub">${locN !== en ? esc(en) + ' · ' : ''}${esc(tline)}</p></div><div class="cbody">
    <div class="langs">${langs.map(x => `<a class="chip${x === l ? ' on' : ''}" href="${cardHref(en, x)}" data-replace="1">${SHORT[x]}</a>`).join('')}</div>
    ${text}
  </div></div>` +
    (kws.own.length || kws.ment.length ? `<h2>${t('keywords')}</h2><div class="list">${kws.own.map(k => kwLine(k, false)).join('')}${kws.ment.map(k => kwLine(k, true)).join('')}</div>` : '') +
    conceptList(cardConcepts(i, c), t('c.rules')) +
    `<div class="actions"><a class="btn" href="${xHref('card:' + en)}">⇄ ${t('compare')}</a><button class="btn" data-act="share">${t('share')}</button>${copyMenu()}</div>` +
    extLink(scry, t('c.scryfall'), t('c.scryfallHint')) +
    (edhrec(i, en) ? extLink(edhrec(i, en), 'EDHREC', t('c.edhrecHint')) : '') +
    `<h2>${t('rulings')}</h2>` + rulings + decksWith(en);
}

export default {
  render, needsCards: true, keep: ['oracle'],
  actions: {
    txt: (el, e, route) => { route.oracle = el.dataset.v === '1' ? 1 : 0; renderKeep(); },
    zoom: (el, e) => { e.preventDefault(); el.classList.toggle('big'); },
  },
};
