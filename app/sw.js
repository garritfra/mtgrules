/* Regelbuch service worker: app shell offline, card images cache-first */
const V = 'rb-v12';
const SHELL = ['./', 'index.html', 'app.js', 'logic.js', 'style.css', 'rules.json', 'reminders.json', 'manifest.json', 'icon.svg', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V && k !== 'rb-img').map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (u.hostname === 'cards.scryfall.io') {           // images: cache first
    e.respondWith(caches.open('rb-img').then(async c => {
      const hit = await c.match(e.request.url); if (hit) return hit;
      const r = await fetch(e.request.url, { mode: 'cors' }); if (r.ok) c.put(e.request.url, r.clone()); return r;
    }));
    return;
  }
  if (u.origin === location.origin) {                 // shell: cache first, refresh in background
    e.respondWith(caches.open(V).then(async c => {
      const hit = await c.match(e.request, { ignoreSearch: true });
      const net = fetch(e.request).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; }).catch(() => hit);
      return hit || net;
    }));
  }
});
