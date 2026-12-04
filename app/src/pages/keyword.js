/* A keyword or ability word: names in all languages, reminder text, its Comprehensive Rules, cards with it. */
import { esc } from '../util.js';
import { t, num } from '../i18n.js';
import { settings } from '../store.js';
import { LANGS, SHORT } from '../config.js';
import { R, REM, IDX, ABILITY_WORDS, kwName, kwLabel } from '../data.js';
import { renderKeep } from '../render.js';
import { kwHref, xHref, scryfallSearch } from '../links.js';
import { pushRecent } from '../recent.js';
import { remHTML, ruleHTML, cardRow, kindLabel, extLink } from '../ui/html.js';
import { isAbilityWord, section } from '../lib/rules.js';
import { copyMenu } from '../ui/copymenu.js';

function render(route) {
  const k = route.k, kw = R.keywords[k], rem = REM[k] || {}, l = settings.lang;
  const isAW = !kw && (isAbilityWord(k) || ABILITY_WORDS.includes(k));
  pushRecent(kwHref(k));
  const kwi = IDX ? IDX.kw.indexOf(k) : -1, withIt = [], grants = [];
  if (kwi >= 0) IDX.cards.forEach((c, i) => { if (c[3].includes(kwi)) withIt.push(i); else if ((c[4] || []).includes(kwi)) grants.push(i); });
  const names = Object.keys(LANGS).filter(x => x !== 'en' && kwName(k, x)).map(x => `<span class="chip sm${x === l ? ' on' : ''}">${SHORT[x]} · ${esc(kwName(k, x))}</span>`).join('');
  const lim = route.more ? 200 : 12, title = esc(kwLabel(k));
  return `<div class="kicker">${kw ? kindLabel(kw) + ' · ' + t('ruleN', { n: kw.sec }) : isAW ? t('kind.aw') : t('kind.kw')}</div><h1>${title}</h1>${kwLabel(k) !== k ? `<p class="sub">${esc(k)}</p>` : ''}` +
    (names ? `<div class="chips kw-names">${names}</div>` : '') +
    (rem[l] && l !== 'en' ? remHTML(rem[l], l, 'kw:' + k) : '') + (rem.en ? remHTML(rem.en, 'en', 'kw:' + k) : '') +
    `<div class="actions"><a class="btn" href="${xHref('kw:' + k)}">⇄ ${t('compare')}</a><button class="btn" data-act="share">${t('share')}</button>${copyMenu()}</div>` +
    (kw ? `<h2>${t('crTitle')} <span class="binding">· ${t('binding')}</span></h2>${section(kw.sec).map(n => ruleHTML(n, { self: 'kw:' + k })).join('')}`
      : isAW ? `<h2>${t('rule')}</h2><p class="hint">${t('aw.noRuleCard')}</p>${ruleHTML('207.2c')}`
        : `<p class="hint">${t('k.noSection', { date: esc(R.effective) })}</p>`) +
    (!IDX ? `<h2>${t('k.withIt', { k: title })}</h2><p class="hint" data-need-cards><span class="spin"></span>${t('loading')}</p>` : '') +
    (withIt.length ? `<h2>${t('k.withIt', { k: title })} <span class="n">${num(withIt.length)}</span></h2><div class="list">${withIt.slice(0, lim).map(i => cardRow(i)).join('')}${withIt.length > lim ? `<button class="more" data-act="more">${t('showMore')}</button>` : ''}</div>` : '') +
    (grants.length ? `<h2>${t('k.grants', { k: title })} <span class="n">${num(grants.length)}</span></h2><div class="list">${grants.slice(0, route.more ? 200 : 6).map(i => cardRow(i)).join('')}</div>` : '') +
    `<div class="list gap-top">${extLink(scryfallSearch((kw ? 'keyword:"' : 'o:"') + k.toLowerCase() + '"'), t('k.scryfall'), t('c.scryfallHint'))}</div>`;
}

export default {
  render, keep: ['more'],
  needsCards: route => !R.keywords[route.k],        // ability words are only known from the card index
  actions: { more: (el, e, route) => { route.more = 1; renderKeep(); } },
};
