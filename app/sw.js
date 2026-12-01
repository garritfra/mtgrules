/* Rulebook service worker: shell + core data offline, extra languages and card images cached on first use */
const V = 'rb-c1fab1ac27';
const SHELL = ['./', 'index.html', 'app.js', 'logic.js', 'concepts.js', 'cards-worker.js', 'data/concepts.json', 'style.css', 'manifest.json', 'icon.svg', 'icon-192.png', 'icon-512.png',
  'data/rules.json', 'data/reminders.json', 'data/cards.json', 'data/names-de.json', 'data/symbols.css', 'data/symbols.json', 'data/popular.json',
  'locales/en.json', 'locales/de.json', 'fonts/serif.woff2', 'fonts/serif-italic.woff2', 'fonts/sans.woff2'];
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
  if (e.request.mode === 'navigate' && u.origin === location.origin && !/\.[a-z0-9]+$/i.test(u.pathname)) {
    e.respondWith(caches.open(V).then(async c => {
      try { const r = await fetch(e.request); if (r.ok || r.status === 404) return r; } catch (err) { }
      return (await c.match('index.html')) || (await c.match('./')) || fetch(e.request);
    }));
    return;
  }
  if (u.origin === location.origin && u.pathname.startsWith('/api/')) return;   // live answers (deck import): never from the cache
  if (u.origin === location.origin) {        // cache first, refresh in the background
    e.respondWith(caches.open(V).then(async c => {
      const hit = await c.match(e.request, { ignoreSearch: true });
      const net = fetch(e.request).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; }).catch(() => hit);
      return hit || net;
    }));
  }
});
