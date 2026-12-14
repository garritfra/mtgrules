/* Rendering: one function draws the current page into #view. Pages are modules (pages/*.js) with
   render(route) -> html and optional after(route), actions, onInput, onChange, keep (view state that survives). */
import { $ } from './util.js';
import { t, localeLoaded } from './i18n.js';
import { settings } from './store.js';
import { SHORT, VERSION } from './config.js';
import { R, IDX, ensureCards } from './data.js';
import { route, here, updateRoute, aliasFix } from './router.js';
import { canonical } from './links.js';
import { ui } from './state.js';
import { pageFoot } from './ui/html.js';
import { PAGES, CRUMB } from './pages/index.js';
import { locName, kwLabel } from './data.js';
import { cName, thingLabel } from './model.js';
import { watchThumbs } from './thumbs.js';

export const currentPage = () => PAGES[route.p] || PAGES.home;
let KEEP = null;      // all pages' view-state keys (computed on first use: pages and this module import each other)
/** Pages that need the card index (35k cards). Rule, keyword, glossary and topic pages render as soon as the
    rulebook has loaded; card lists on them fill in when the index arrives. */
const needsCards = r => { const p = PAGES[r.p]; return !!p && (typeof p.needsCards === 'function' ? p.needsCards(r) : !!p.needsCards); };

/* Async updates go through scheduleRender: coalesced and always on a new task, so a bug can never chain renders in
   microtasks and freeze the tab. More than 30 renders in 2 s = a loop: stop and log it. While the user is typing
   into a field on the page (deck name, filters …) or has a menu open, background updates wait until it's done. */
let timer = 0, times = [], stopped = false, deferred = false;
const editing = () => { const a = document.activeElement; return !!document.querySelector('#view .copymenu .menu:not([hidden])') || (!!a && a.closest('#view') && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.type !== 'checkbox' && a.type !== 'radio'); };
export function scheduleRender() {
  if (timer || stopped) return;
  timer = setTimeout(() => {
    timer = 0;
    if (editing()) { deferred = true; return; }
    const now = Date.now(); times = times.filter(x => now - x < 2000); times.push(now);
    if (times.length > 30) {
      stopped = true;
      try { localStorage.setItem('rb2_loop', JSON.stringify({ at: new Date().toISOString(), hash: here(), v: VERSION })); } catch (e) { }
      console.error('Rulebook: render loop stopped on', here());
      return;
    }
    render();
  }, 0);
}
export function resumeDeferred() { if (deferred) { deferred = false; scheduleRender(); } }
export function resetLoopGuard() { stopped = false; times = []; }

/** re-render the current page keeping the scroll position (view-state changes: show more, filters …) */
/** re-render in place (keeps the scroll position) – new DOM, so the same after-render hooks as render() */
export function renderKeep() {
  const y = window.scrollY, page = currentPage();
  $('#view').innerHTML = page.render(route) + pageFoot(); window.scrollTo(0, y);
  if (page.after) page.after(route);
  watchThumbs();
}

/* home: the header floats transparent over the hero; past it, it becomes the normal header (else the language
   button hovers over the page content) */
function watchHero() {
  let past = null;
  const upd = force => {
    const hero = document.body.classList.contains('home') && document.querySelector('#view .hero');
    const p = !!hero && window.scrollY > hero.offsetHeight - document.getElementById('bar').offsetHeight;
    if (p === past && !force) return; past = p;
    document.body.classList.toggle('past-hero', p);
    document.getElementById('bar').classList.toggle('theme-dark', !!hero && !p);
  };
  window.addEventListener('scroll', upd, { passive: true });
  return upd;
}
const heroScroll = watchHero();

export function render() {
  updateRoute(KEEP || (KEEP = [...new Set(Object.values(PAGES).flatMap(p => p.keep || []))]));
  $('#back').hidden = route.p === 'home';
  document.body.classList.toggle('home', route.p === 'home');
  heroScroll(true);                                                   // home: transparent header over the (always dark) hero
  if (!localeLoaded()) { if (!$('#view .ssr')) $('#view').innerHTML = '<p class="empty"><span class="spin"></span></p>'; return; }
  chrome();
  $('#crumb').textContent = CRUMB[route.p] ? t(CRUMB[route.p]) : '';
  // never write into the search field while it has focus: a background render (data arriving) would reset what
  // was typed since the last results update – on phones that looked like skipped characters
  if (!ui.typing && document.activeElement !== $('#q')) $('#q').value = route.p === 'search' ? route.q : '';
  if (R && !IDX && needsCards(route)) ensureCards();
  if (!R || (!IDX && needsCards(route))) {
    if (route.p === 'home') { if (!$('#view .hero')) $('#view').innerHTML = PAGES.home.render(route); }
    else if (!$('#view .ssr')) $('#view').innerHTML = `<p class="empty"><span class="spin"></span>${t('loadingData')}</p>`;
    return;
  }
  const fixed = aliasFix(here());
  if (fixed) history.replaceState(null, '', fixed);
  const can = canonical(route);
  if (can && can !== here()) history.replaceState(null, '', can);
  const page = currentPage();
  $('#view').innerHTML = page.render(route) + pageFoot();
  heroScroll(true);
  document.documentElement.style.setProperty('--bar-h', $('#bar').offsetHeight + 'px');
  if (page.after) page.after(route);
  watchThumbs();                                             // card rows: thumbnails as they scroll into view
  const need = !IDX && $('#view [data-need-cards]');      // card list further down: load the index when it comes into view
  if (need) { if (window.IntersectionObserver) new IntersectionObserver((es, o) => { if (es.some(x => x.isIntersecting)) { o.disconnect(); ensureCards(); } }).observe(need); else ensureCards(); }
}
/** start-up must go on loading data even if one render throws */
export const safeRender = () => { try { render(); } catch (e) { console.error('Rulebook: render failed', e); } };

/* ---------- the shell around the page: header, title, navigation ---------- */
const DESK = matchMedia('(min-width:900px)');
function placeNav() {         // phone: fixed bottom bar; desktop: inside the header row, before the card-language button
  const nav = $('#nav'); if (!nav) return;
  if (DESK.matches) { if (nav.parentNode !== $('#bar .row1')) $('#bar .row1').insertBefore(nav, $('#langBtn')); }
  else if (nav.parentNode !== document.body) document.body.insertBefore(nav, $('#pop'));
}
DESK.addEventListener('change', placeNav);
const NAV = [['/', 'nav.search', 'home|search'], ['/rules', 'nav.rules', 'book|rule|gl'], ['/keywords', 'nav.kws', 'keywords|kw'], ['/topics', 'nav.topics', 'topics|topic'], ['/decks', 'nav.decks', 'decks|deck|import']];
function chrome() {
  document.documentElement.lang = settings.ui;
  if (document.documentElement.dataset.ssr !== here()) document.title = pageTitle();   // the first page keeps the Worker's SEO title
  $('#logoname').textContent = t('app');
  $('#q').placeholder = t('searchPh');
  $('#qkey').title = t('kbd.focus');
  $('#qhint').innerHTML = t('kbd.hint', { up: '<kbd>↑</kbd><kbd>↓</kbd>', enter: '<kbd>Enter</kbd>', esc: '<kbd>Esc</kbd>' });
  $('#qhint').classList.toggle('on', route.p === 'search');
  $('#back').setAttribute('aria-label', t('back'));
  $('#langBtn').textContent = t('cardsShort') + ' ' + SHORT[settings.lang];
  $('#langBtn').setAttribute('aria-label', $('#langBtn').textContent + ' – ' + t('cardLangBtn'));   // accessible name contains the visible text
  placeNav();
  $('#nav').innerHTML = NAV.map(([h, k, ps]) => `<a href="${h}"${ps.split('|').includes(route.p) ? ' class="on" aria-current="page"' : ''}>${t(k)}</a>`).join('');
}
/** tab / bookmark / search-result title for the current page */
function pageTitle() {
  const r = route, app = t('app');
  if (!R || r.p === 'home' || (!IDX && needsCards(r))) return t('title.home');
  const name = r.p === 'card' ? (r.ci != null ? locName(r.ci, settings.lang) : r.name) : r.p === 'kw' ? kwLabel(r.k) : r.p === 'rule' ? t('ruleN', { n: r.n })
    : r.p === 'gl' ? r.g : r.p === 'topic' ? cName(r.id) : r.p === 'x' ? [r.a, r.b].filter(Boolean).map(thingLabel).join(' × ') : CRUMB[r.p] ? t(CRUMB[r.p]) : '';
  return name ? name + ' – ' + app : app;
}
/* theme: '' follows the OS (CSS media query), 'dark' / 'light' force it. Tokens live in style.css. */
export function applyTheme(th) {
  const html = document.documentElement;
  if (th) html.dataset.theme = th; else delete html.dataset.theme;
  const dark = th ? th === 'dark' : !matchMedia('(prefers-color-scheme: light)').matches;
  document.querySelectorAll('meta[name=theme-color]').forEach(m => { m.content = dark ? '#12100e' : '#f8f5ef'; if (th) m.removeAttribute('media'); });
}
