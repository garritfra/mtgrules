/* Home: search-first hero over the card of the day, then everything to browse.
   Before the data has loaded, the hero (brand, search, examples) renders on its own – it is the largest element on
   the page, so drawing it early is what makes the first visit feel fast (Lighthouse LCP). Home never waits for the
   card index (35k cards): popular keywords come from data/popular.json, today's card from the Worker. */
import { esc, enc } from '../util.js';
import { t, num } from '../i18n.js';
import { settings, decks } from '../store.js';
import { REPO, VERSION } from '../config.js';
import { R, IDX, POPULAR, ABILITY_WORDS, awFromRules, cardIdx, locName, rowKws, kwLabel } from '../data.js';
import { cardHref, kwHref, xHref, topicHref } from '../links.js';
import { CG, cName, cardConcepts } from '../model.js';
import { cardOfDay, earlyCotd } from '../cotd.js';
import { recent, recentLabel } from '../recent.js';
import { mana, coffeeBtn } from '../ui/html.js';
import * as C from '../lib/concepts.js';

function hero(cd, cardLink, cardName) {
  const ex = settings.ui === 'de' ? 'questentier' : 'questing beast';   // a card with unexplained keywords, rulings and many rules
  const tries = [[ex, '/search/' + enc(ex)], ['deathtouch + trample', xHref('kw:Deathtouch', 'kw:Trample')], ['702.19b', '/rule/702.19b'],
    ['kw:ward', '/search/' + enc('kw:ward')], ['command zone', '/search/' + enc('command zone')]];
  return `<section class="hero theme-dark"${cd.art ? ` style="--art:url('${esc(cd.art)}')"` : ''}>
    <div class="hero-in${cd.img && cardLink ? ' withcard' : ''}"><div class="hero-main">
      <p class="game">Magic: The Gathering</p>
      <h1 class="brand"><img class="mark" src="/icon.svg" alt="">${t('app')}</h1>
      <p class="tag">${t('home.tag')}</p>
      <div class="hsearch"><input id="hq" type="search" placeholder="${esc(t('searchPh'))}" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search" aria-label="${esc(t('searchPh'))}"><kbd class="qkey">/</kbd></div>
      <p class="tries">${t('home.try')} ${tries.map(([q, h]) => `<a href="${h}">${esc(q)}</a>`).join('')}</p>
      <p class="unoff">${t('home.unofficial')}</p>
      ${recent.length && R ? `<div class="hrecent"><span>${t('home.recent')}</span>${recent.slice(0, 5).map(id => { let lb; try { lb = recentLabel(id).label; } catch (e) { return ''; } return `<a class="chip sm" href="${esc(id)}">${esc(lb)}</a>`; }).join('')}</div>` : ''}
    </div>${cd.img && cardLink ? `<a class="hcard" href="${cardLink}" aria-label="${esc(t('home.cotd'))}: ${esc(cardName)}"><img src="${esc(cd.img)}" alt="" width="488" height="680" loading="eager"><span>${t('home.cotd')}</span></a>` : ''}</div>
    ${cd.art && cardLink ? `<a class="credit" href="${cardLink}">${t('home.art', { artist: esc(cd.artist), card: esc(cardName) })}</a>` : ''}
  </section>`;
}
function browse() {
  const kws = POPULAR.slice(0, 14);
  return `<section class="browse">
    <div class="bcol">
      <a class="bh" href="/rules"><b>${t('home.book')}</b><span>${t('home.rulesSub', { n: num(R.order.length), date: esc(R.effective) })}</span></a>
      <ol class="chap" lang="en">${Object.entries(R.sections).map(([sn, name]) => `<li><a href="/rules/${sn}00"><span class="no">${sn}</span>${esc(name)}</a></li>`).join('')}
        <li><a href="/rules/glossary"><span class="no">A–Z</span>${t('glossary')} <span class="dim">${t('b.terms', { n: num(Object.keys(R.glossary).length) })}</span></a></li></ol>
    </div>
    <div class="bstack">
      <div class="bcol">
        <a class="bh" href="/keywords"><b>${t('home.kw')}</b><span>${t('home.kwSub', { n: Object.keys(R.keywords).length, aw: ABILITY_WORDS.length || awFromRules().length })}</span></a>
        <div class="bchips">${kws.map(k => `<a class="chip sm" href="${kwHref(k)}">${esc(kwLabel(k))}</a>`).join('')}<a class="chip sm more2" href="/keywords">${t('home.all')} →</a></div>
      </div>
      <div class="bcol">
        <a class="bh" href="/topics"><b>${t('home.topics')}</b><span>${t('home.topicsSub')}</span></a>
        <div class="bchips">${CG.filter(g => g !== 'type').map(g => C.list().filter(c => c.g === g).slice(0, 2).map(c => `<a class="chip sm" href="${topicHref(c.id)}">${esc(cName(c.id))}</a>`).join('')).join('')}<a class="chip sm more2" href="/topics">${t('home.all')} →</a></div>
      </div>
      <div class="bcol bduo">
        <a class="bh" href="/x"><b>${t('home.x')}</b><span>${t('home.xSub')}</span></a>
        <a class="bh" href="${decks.length ? '/decks' : '/import'}"><b>${t('home.decks')}</b><span>${decks.length ? t('home.decksSaved', { n: decks.length }) : t('home.decksNone')}</span></a>
      </div>
    </div>
  </section>`;
}
/** today's card as a section below (phones; on desktop it's the big card in the hero) */
function cotdSection(cd, ci, cardLink, cardName) {
  if (!cardLink) return '';
  const pic = cd.img ? `<img src="${esc(cd.img)}" alt="" width="488" height="680" loading="lazy">` : `<div class="cotd-ph">§</div>`;
  let txt;
  if (ci != null) {
    const k = rowKws(ci), cx = cardConcepts(ci).filter(id => C.get(id).g !== 'type');
    txt = `<b>${esc(locName(ci, settings.lang))}</b> ${mana(IDX.cards[ci][2])}<span class="sub">${esc(IDX.cards[ci][1])}</span>
      <span class="chips">${k.own.concat(k.ment).slice(0, 6).map(x => `<span class="chip sm">${esc(kwLabel(x))}</span>`).join('')}${cx.slice(0, 5).map(id => `<span class="chip sm m">${esc(cName(id))}</span>`).join('')}</span>`;
  } else {
    txt = `<b>${esc(cardName)}</b> ${mana(cd.mana || '')}${cd.type ? `<span class="sub">${esc(cd.type)}</span>` : ''}
      ${(cd.kws || []).length ? `<span class="chips">${cd.kws.slice(0, 6).map(x => `<span class="chip sm">${esc(kwLabel(x))}</span>`).join('')}</span>` : ''}`;
  }
  return `<section class="cotd"><h2>${t('home.cotd')}</h2><a class="cotd-card" href="${cardLink}">${pic}<div class="cotd-txt">${txt}<span class="go">${t('home.cotdGo')} →</span></div></a></section>`;
}
function render() {
  const cd = (IDX ? cardOfDay() : earlyCotd()) || {};
  const ci = !IDX ? null : cd.i != null && IDX.cards[cd.i] && IDX.cards[cd.i][0] === cd.name ? cd.i : cardIdx(cd.name);
  const cardLink = ci != null ? cardHref(ci) : cd.slug ? '/card/' + cd.slug : null, cardName = ci != null ? locName(ci, settings.lang) : (cd.pname || cd.name);
  const top = hero(cd, cardLink, cardName);
  if (!R) return top;
  return top + browse() + cotdSection(cd, ci, cardLink, cardName) +
    `<div class="support"><p>${t('coffee.home')}</p>${coffeeBtn()}</div>` +
    `<p class="foot">${t('home.foot', { date: esc(R.effective) })} ${t('version', { v: VERSION })} · <a href="/settings">${t('settings')}</a> · <a href="${REPO}" target="_blank" rel="noopener">GitHub</a></p>`;
}
export default { render };
