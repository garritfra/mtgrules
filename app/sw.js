/* Rulebook service worker: shell + core data offline, extra languages and card images cached on first use */
const V = 'rb-2bcbcd2d2c';
const SHELL = [
  './',
  'index.html',
  'plausible-init.js',
  'style.css',
  'manifest.json',
  'icon.svg',
  'icon-192.png',
  'icon-512.png',
  'data/rules.json',
  'data/reminders.json',
  'data/cards.json',
  'data/names-de.json',
  'data/concepts.json',
  'data/symbols.css',
  'data/symbols.json',
  'data/popular.json',
  'locales/en.json',
  'locales/de.json',
  'fonts/serif.woff2',
  'fonts/serif-italic.woff2',
  'fonts/sans.woff2',
  'src/config.js',
  'src/cotd.js',
  'src/data.js',
  'src/events.js',
  'src/i18n.js',
  'src/links.js',
  'src/main.js',
  'src/model.js',
  'src/prefs.js',
  'src/recent.js',
  'src/render.js',
  'src/router.js',
  'src/scryfall.js',
  'src/state.js',
  'src/store.js',
  'src/util.js',
  'src/lib/concepts.js',
  'src/lib/cotd.js',
  'src/lib/deck.js',
  'src/lib/linker.js',
  'src/lib/rules.js',
  'src/lib/search.js',
  'src/pages/card.js',
  'src/pages/decks.js',
  'src/pages/home.js',
  'src/pages/index.js',
  'src/pages/interaction.js',
  'src/pages/keyword.js',
  'src/pages/keywords.js',
  'src/pages/rules.js',
  'src/pages/search.js',
  'src/pages/settings.js',
  'src/pages/topics.js',
  'src/services/decks.js',
  'src/ui/html.js',
  'src/ui/popover.js',
  'src/ui/searchbox.js',
  'src/workers/cards.js',
];
self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V && k !== 'rb-img').map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (u.hostname === 'cards.scryfall.io') {
    e.respondWith(caches.open('rb-img').then(async c => {
      const hit = await c.match(e.request.url); if (hit) return hit;
      const r = await fetch(e.request.url, { mode: 'cors' }); if (r.ok) c.put(e.request.url, r.clone()); return r;
    }));
    return;
  }
  // page loads (/kw/ward, /card/sol-ring …) all get the app shell, so every page works offline
  if (e.request.mode === 'navigate' && u.origin === location.origin) {   // (not by file extension: /rule/702.19b is a page)
    e.respondWith(caches.open(V).then(async c => {
      try { const r = await fetch(e.request); if (r.ok || r.status === 404) return r; } catch (err) { }
      return (await c.match('index.html')) || (await c.match('./')) || fetch(e.request);
    }));
    return;
  }
  if (u.origin === location.origin) {        // cache first, refresh in the background
    e.respondWith(caches.open(V).then(async c => {
      const hit = await c.match(e.request, { ignoreSearch: true });
      const net = fetch(e.request).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; }).catch(() => hit);
      return hit || net;
    }));
  }
});
