/* Regelbuch – Cloudflare Worker: page meta for search engines and link previews. See worker/seo.js. */
import { describe, sitemap, ORIGIN } from './seo.js';
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
class Set_ { constructor(fn) { this.fn = fn; } element(e) { this.fn(e); } }

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname === '/sitemap.xml') return sitemap(env, url);
    if (req.method !== 'GET' && req.method !== 'HEAD') return env.ASSETS.fetch(req);
    let m = null;
    try { m = await describe(env, url); } catch (e) { m = null; }
    if (m && m.redirect) return Response.redirect(url.origin + m.redirect + url.search, 301);
    const shell = await env.ASSETS.fetch(new Request(url.origin + '/', req));
    if (!m) return shell;
    const status = m.status || 200, canon = ORIGIN + (m.canonical || url.pathname.replace(/\/+$/, '') || '/');
    let rw = new HTMLRewriter();
    if (m.title) {
      rw = rw.on('title', new Set_(e => e.setInnerContent(m.title)))
        .on('meta[property="og:title"]', new Set_(e => e.setAttribute('content', m.title.replace(/ \| Regelbuch$/, ''))));
    }
    if (m.description) {
      rw = rw.on('meta[name="description"]', new Set_(e => e.setAttribute('content', m.description)))
        .on('meta[property="og:description"]', new Set_(e => e.setAttribute('content', m.description)));
    }
    rw = rw.on('link[rel="canonical"]', new Set_(e => e.setAttribute('href', canon)))
      .on('meta[property="og:url"]', new Set_(e => e.setAttribute('content', canon)))
      .on('head', new Set_(e => {
        if (status !== 200 || m.noindex || url.hostname !== new URL(ORIGIN).hostname) e.append('<meta name="robots" content="noindex">', { html: true });
        if (m.crumbs && m.crumbs.length > 1) e.append(`<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: m.crumbs.map(([name, p], i) => ({ '@type': 'ListItem', position: i + 1, name, item: ORIGIN + p })) }).replace(/</g, '\\u003c')}</script>`, { html: true });
      }));
    if (m.h1) rw = rw.on('main#view', new Set_(e => e.setInnerContent(
      `<article class="ssr">${m.kicker ? `<div class="kicker">${esc(m.kicker)}</div>` : ''}<h1>${esc(m.h1)}</h1>${m.lead ? `<p class="lead">${esc(m.lead)}</p>` : ''}${m.description ? `<p class="sub">${esc(m.description)}</p>` : ''}</article>`, { html: true })));
    const out = rw.transform(shell);
    const h = new Headers(out.headers); h.set('cache-control', 'public, max-age=0, must-revalidate'); h.delete('content-length');
    return new Response(out.body, { status, headers: h });
  }
};
