/* Rulebook – start-up and wiring. Static PWA, no backend logic (the Cloudflare Worker only adds page metadata).
   Pages: /  /search/<q>  /card/<name>[/<lang>]  /kw/<name>  /rule/<n>  /gl/<term>  /x/<a>/<b>  /rules[/<chapter>[/<rule>]]
          /topics  /topic/<id>  /keywords  /decks  /deck/<id>[/cards]  /import  /settings
   See docs/ARCHITECTURE.md for how the modules fit together. */
import { prefs, migrate, settings } from './store.js';
import { loadLocale } from './i18n.js';
import { IDX, loadRules, ensureCards, onCards } from './data.js';
import { buildRuleSlugs, buildSlugs } from './links.js';
import { route, startRouter, setNavigateHandler } from './router.js';
import { safeRender, scheduleRender, applyTheme, resetLoopGuard } from './render.js';
import { initEvents } from './events.js';
import { initSearchBox } from './ui/searchbox.js';
import { closePop } from './ui/popover.js';
import { onCotdUpdate } from './cotd.js';
import { onDeckProgress, syncAll } from './services/decks.js';
import { decks } from './store.js';
import { registerAgentTools } from './agent.js';

applyTheme(prefs.theme);
setNavigateHandler(({ same, scrollTop } = {}) => {
  resetLoopGuard(); delete document.documentElement.dataset.ssr;
  if (!same) closePop();
  safeRender();
  if (scrollTop) window.scrollTo(0, 0);
});
onCards(kind => {
  if (kind === 'cards') { buildSlugs(IDX.base); syncAll(); }
  scheduleRender();
});
onCotdUpdate(() => { if (route.p === 'home') scheduleRender(); });
onDeckProgress(deck => { if (route.p === 'deck' && route.id === deck.id) scheduleRender(); });

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  // a new version takes over -> reload once, so nobody keeps running a stale build
  if (navigator.serviceWorker.controller) navigator.serviceWorker.addEventListener('controllerchange', () => { if (!window.__reloading) { window.__reloading = true; location.reload(); } });
  navigator.serviceWorker.register('/sw.js').then(reg => {
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => { }); });
  }).catch(() => { });
}

(async function start() {
  { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'data/symbols.css'; document.head.appendChild(l); }   // mana symbols: not render-blocking
  startRouter(); initEvents(); initSearchBox();
  registerAgentTools();                                  // WebMCP tools for AI agents (no-op without browser support)
  safeRender();
  registerServiceWorker();
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
  migrate();
  await Promise.all([loadLocale('en'), loadLocale(settings.ui)]);
  safeRender();
  await loadRules();
  buildRuleSlugs();
  safeRender();                                          // everything that doesn't list cards is usable from here
  if (decks.length) (window.requestIdleCallback || setTimeout)(() => ensureCards(), { timeout: 10000 });   // keep saved decks in sync
})();
