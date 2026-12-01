/* Regelbuch – Cloudflare Worker: page meta for search engines and link previews. See worker/seo.js.
   Runs only for page routes (run_worker_first in wrangler.jsonc). Serves the normal app shell with
   title, description, canonical, robots, Open Graph image (card pages: the card from Scryfall), JSON-LD
   and a small static summary with links inside <main> that the app replaces once its data has loaded. */
import { describe, sitemap, ORIGIN } from './seo.js';
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const ld = o => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`;
class Set_ { constructor(fn) { this.fn = fn; } element(e) { this.fn(e); } }

/* Card image for link previews: newest print in the page's card language (else English), via the Scryfall API.
   Cached at the edge for a week (an hour when Scryfall had nothing), so Scryfall sees ~1 request per card. */
async function cardImage(name, lang, ctx) {
  const key = new Request(`https://og-cache.invalid/card/${encodeURIComponent(name)}/${lang || 'en'}`), cache = caches.default;
  try { const hit = await cache.match(key); if (hit) return await hit.json(); } catch (e) { }
  let out = null;
  try {
    const q = lang ? `/cards/search?unique=prints&order=released&dir=desc&q=${encodeURIComponent(`!"${name}" lang:${lang}`)}` : `/cards/named?exact=${encodeURIComponent(name)}`;
    const r = await fetch('https://api.scryfall.com' + q, { headers: { 'User-Agent': 'Regelbuch/1.0 (+https://mtg.slashdev.space)', Accept: 'application/json' }, signal: AbortSignal.timeout(2500) });
    if (r.ok) {
      let d = await r.json(); if (d.data) d = d.data[0];
      const f = (d.card_faces || [])[0] || {}, iu = d.image_uris || f.image_uris;
      if (iu) out = { img: iu.large || iu.normal, w: iu.large ? 672 : 488, h: iu.large ? 936 : 680, artist: d.artist || f.artist || '', name: d.printed_name || f.printed_name || d.name };
    } else if (lang && r.status === 404) return cardImage(name, null, ctx);
  } catch (e) { return null; }
  ctx.waitUntil(cache.put(key, new Response(JSON.stringify(out), { headers: { 'cache-control': `public, max-age=${out ? 604800 : 3600}` } })).catch(() => { }));
  return out;
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    if (url.pathname === '/sitemap.xml') return sitemap(env, url);
    if (req.method !== 'GET' && req.method !== 'HEAD') return env.ASSETS.fetch(req);
    let m = null;
    try { m = await describe(env, url); } catch (e) { m = null; }
    if (m && m.redirect) return Response.redirect(url.origin + m.redirect + url.search, 301);
    // Never forward the browser's If-None-Match/If-Modified-Since: the shell's ETag would match, the asset store
    // answers 304 with no body, and rewriting that gives an empty 200 page.
    const shell = await env.ASSETS.fetch(new Request(url.origin + '/', { headers: { accept: 'text/html' } }));
    if (!m) return env.ASSETS.fetch(req);
    const status = m.status || 200, path = m.canonical || url.pathname.replace(/\/+$/, '') || '/', canon = ORIGIN + path;
    const img = m.card ? await cardImage(m.card.name, m.card.lang, ctx) : null;
    const ogTitle = m.title ? m.title.replace(/ \| Regelbuch$/, '').replace(/ \| MTG$/, '') : null;
    let rw = new HTMLRewriter()
      .on('html', new Set_(e => { e.setAttribute('lang', 'en'); e.setAttribute('data-ssr', url.pathname); }));
    if (m.title) rw = rw.on('title', new Set_(e => e.setInnerContent(m.title))).on('meta[property="og:title"]', new Set_(e => e.setAttribute('content', img && img.name !== m.card.name ? `${img.name} (${m.card.name}) – MTG rules` : ogTitle)));
    if (m.description) rw = rw.on('meta[name="description"]', new Set_(e => e.setAttribute('content', m.description))).on('meta[property="og:description"]', new Set_(e => e.setAttribute('content', m.description)));
    if (img) {
      rw = rw.on('meta[property="og:image"]', new Set_(e => e.setAttribute('content', img.img)))
        .on('meta[property="og:image:width"]', new Set_(e => e.setAttribute('content', String(img.w))))
        .on('meta[property="og:image:height"]', new Set_(e => e.setAttribute('content', String(img.h))))
        .on('meta[property="og:image:alt"]', new Set_(e => e.setAttribute('content', `${img.name} – Magic: The Gathering card${img.artist ? ', art by ' + img.artist : ''}`)))
        .on('meta[name="twitter:card"]', new Set_(e => e.setAttribute('content', 'summary')));   // portrait card: X would crop a large image to a 2:1 strip
    }
    rw = rw.on('link[rel="canonical"]', new Set_(e => e.setAttribute('href', canon)))
      .on('meta[property="og:url"]', new Set_(e => e.setAttribute('content', canon)))
      .on('head', new Set_(e => {
        if (status !== 200 || m.noindex || url.hostname !== new URL(ORIGIN).hostname) e.append('<meta name="robots" content="noindex">', { html: true });
        if (m.crumbs && m.crumbs.length > 1) e.append(ld({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: m.crumbs.map(([name, p], i) => ({ '@type': 'ListItem', position: i + 1, name, item: ORIGIN + p })) }), { html: true });
        if (m.term) e.append(ld({ '@context': 'https://schema.org', '@type': 'DefinedTerm', name: m.term, description: m.lead || m.description, url: canon, inDefinedTermSet: { '@type': 'DefinedTermSet', name: 'Magic: The Gathering Comprehensive Rules', url: ORIGIN + '/rules' } }), { html: true });
      }));
    if (m.h1) rw = rw.on('main#view', new Set_(e => e.setInnerContent(
      `<article class="ssr">` +
      (m.crumbs && m.crumbs.length > 1 ? `<nav class="crumbs" aria-label="Breadcrumb">${m.crumbs.slice(0, -1).map(([n, p]) => `<a href="${esc(p)}">${esc(n)}</a>`).join(' › ')}</nav>` : '') +
      (m.kicker ? `<div class="kicker">${esc(m.kicker)}</div>` : '') + `<h1>${esc(m.h1)}</h1>` +
      (img ? `<img class="ssr-card" src="${esc(img.img)}" alt="${esc(img.name)}" width="${img.w}" height="${img.h}">` : '') +
      (m.lead ? `<p class="lead">${esc(m.lead)}</p>` : '') + (m.description && !m.home ? `<p class="sub">${esc(m.description)}</p>` : '') +
      (m.links && m.links.length ? `<ul class="ssr-links">${m.links.map(([n, p]) => `<li><a href="${esc(p)}">${esc(n)}</a></li>`).join('')}</ul>` : '') +
      `</article>`, { html: true })));
    const out = rw.transform(shell);
    const h = new Headers(out.headers); h.set('cache-control', 'public, max-age=0, must-revalidate');
    ['content-length', 'etag', 'last-modified'].forEach(k => h.delete(k));   // the body differs per page
    return new Response(out.body, { status, headers: h });
  }
};
