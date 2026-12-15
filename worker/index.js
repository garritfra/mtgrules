/* Rulebook – Cloudflare Worker: page meta for search engines and link previews. See worker/seo.js.
   Runs only for page routes (run_worker_first in wrangler.jsonc). Serves the normal app shell with
   title, description, canonical, robots, Open Graph image (card pages: the card from Scryfall), JSON-LD
   and a small static summary with links inside <main> that the app replaces once its data has loaded. */
import { describe, sitemap, sitemapPart, ORIGIN } from './seo.js';
import { cardSSR, ruleSSR } from './ssr.js';
import { cotdIndex } from '../app/src/lib/cotd.js';
import { pageMarkdown } from './markdown.js';   // the same card of the day as the app
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const ld = o => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`;
class Set_ { constructor(fn) { this.fn = fn; } element(e) { this.fn(e); } }

/* Card image for link previews: newest print in the page's card language (else English), via the Scryfall API.
   Cached at the edge for a week (an hour when Scryfall had nothing), so Scryfall sees ~1 request per card. */
async function cardImage(name, lang, ctx, timeout = 2500, print = null) {
  const key = new Request(`https://og-cache.invalid/card/${encodeURIComponent(name)}/${lang || 'en'}${print ? '/' + encodeURIComponent(print) : ''}`), cache = caches.default;
  try { const hit = await cache.match(key); if (hit) { const v = await hit.json(); if (!v || v.art) return v; } } catch (e) { }   // entries cached before art_crop was kept are refreshed
  let out = null;
  try {
    const pk = print && /^([a-z0-9]+)-(.+)$/i.exec(print);
    const q = pk ? `/cards/${encodeURIComponent(pk[1].toLowerCase())}/${encodeURIComponent(pk[2])}${lang ? '/' + lang : ''}` : lang ? `/cards/search?unique=prints&order=released&dir=desc&q=${encodeURIComponent(`!"${name}" lang:${lang}`)}` : `/cards/named?exact=${encodeURIComponent(name)}`;
    const get = () => fetch('https://api.scryfall.com' + q, { headers: { 'User-Agent': 'Rulebook/1.0 (+https://mtg.slashdev.space)', Accept: 'application/json' }, signal: AbortSignal.timeout(timeout) });
    let r = await get();
    if (r.status === 429 || r.status >= 500) { await new Promise(ok => setTimeout(ok, 300)); r = await get(); }
    if (r.ok) {
      let d = await r.json(); if (d.data) d = d.data[0];
      const f = (d.card_faces || [])[0] || {}, iu = d.image_uris || f.image_uris;
      if (iu) out = { img: iu.large || iu.normal, normal: iu.normal, png: iu.png, art: iu.art_crop, oid: d.oracle_id, w: iu.large ? 672 : 488, h: iu.large ? 936 : 680, artist: d.artist || f.artist || '', name: d.printed_name || f.printed_name || d.name };
    } else if (print && r.status === 404) return cardImage(name, lang, ctx, timeout);   // unknown print: the card's default image
    else if (lang && r.status === 404) return cardImage(name, null, ctx, timeout);
    else if (r.status !== 404) return null;          // rate limit / outage: don't remember "no image"
  } catch (e) { return null; }
  ctx.waitUntil(cache.put(key, new Response(JSON.stringify(out), { headers: { 'cache-control': `public, max-age=${out ? 604800 : 3600}` } })).catch(() => { }));
  return out;
}

/* Share image for a card. Default: the printed card itself, uncropped (like Scryfall) – Telegram, Discord, Mastodon,
   Slack, iMessage show a portrait image whole. ?w=1: a 1200×630 composition (the art blurred and darkened, the Rulebook
   badge left, the card right) for the services that crop everything to a wide strip (see WIDE_BOTS). The wide one is
   composed by Cloudflare Image Transformations (sources cards.scryfall.io + this site); if that fails it falls back to
   the plain card. Served from our URL so the preview URL is known from the slug alone, and cached here. */
async function cardShareImage(url, env, ctx) {
  const m = /^\/og\/card\/([a-z0-9-]+)(?:\/([a-z]{2,3}))?(?:\/([a-z0-9]+-[^/]+))?\.jpg$/i.exec(url.pathname); if (!m) return new Response('not found', { status: 404 });
  const cache = caches.default, key = new Request(ORIGIN + url.pathname + url.search);
  try { const hit = await cache.match(key); if (hit) return hit; } catch (e) { }
  const d = await describe(env, new URL(url.origin + '/card/' + m[1]));
  if (!d || !d.card) return new Response('not found', { status: 404 });
  const img = await cardImage(d.card.name, m[2] && m[2] !== 'en' ? m[2] : null, ctx, 6000, m[3] ? decodeURIComponent(m[3]) : null);
  if (!img) return new Response(null, { status: 302, headers: { location: ORIGIN + '/og.jpg', 'cache-control': 'no-store' } });
  const keep = r => { const out = new Response(r.body, { headers: { 'content-type': 'image/jpeg', 'cache-control': 'public, max-age=604800' } }); ctx.waitUntil(cache.put(key, out.clone()).catch(() => { })); return out; };
  if (url.searchParams.get('w') === '1') try {      // card as PNG: transparent rounded corners
    const r = await fetch(img.art || img.img, { cf: { image: { width: 1200, height: 630, fit: 'cover', blur: 45, brightness: 0.45, format: 'jpeg', quality: 84,
      draw: [{ url: ORIGIN + '/og-badge.png', left: 64, top: 165 }, { url: img.png || img.img, height: 574, right: 80, top: 28 }] } } });
    if (r.ok && r.headers.get('cf-resized') && !/err=/.test(r.headers.get('cf-resized'))) return keep(r);
  } catch (e) { }
  try { const r = await fetch(img.img); if (r.ok) return keep(r); } catch (e) { }
  return new Response(null, { status: 302, headers: { location: img.img, 'cache-control': 'no-store' } });
}
/** link-preview bots of services that crop previews to ~1.91:1 or shrink portrait images to a thumbnail */
export const WIDE_BOTS = /^(?!.*telegrambot).*(?:facebookexternalhit|facebookcatalog|meta-externalagent|linkedinbot|twitterbot|whatsapp)/i;   // Telegram's bot says "like TwitterBot"

/* Card of the day for the home page: same pool (data/seo/cotd.json) and date hash as the app (app/src/lib/cotd.js). The Worker
   resolves it once per day (cached), so the hero art can be preloaded and drawn before the app's data arrives. */
let COTD = null;   // per isolate: { day, value }
async function cardOfDay(env, url, ctx) {
  const day = new Date().toISOString().slice(0, 10);
  if (COTD && COTD.day === day) return COTD.value;
  const value = await pickCardOfDay(env, url, ctx, day);
  if (value) COTD = { day, value };
  return value;
}
async function pickCardOfDay(env, url, ctx, day) {
  try {
    const pool = await (await env.ASSETS.fetch(new Request(url.origin + '/data/seo/cotd.json'))).json();
    const sl = pool[cotdIndex(day, pool.length)];
    const C = await (await env.ASSETS.fetch(new Request(`${url.origin}/data/seo/cards-${/^[a-z]/.test(sl) ? sl[0] : '0'}.json`))).json(), c = C[sl];
    const img = c && await cardImage(c[0], null, ctx);
    return img ? { date: day, name: c[0], slug: sl, type: c[1], mana: c[2], kws: c[3] || [], art: img.art, img: img.normal || img.img, artist: img.artist, oid: img.oid } : null;
  } catch (e) { return null; }
}

/* /skill.md: llms.txt as an agent skill (frontmatter + the same text), listed in /.well-known/ard.json */
async function agentSkill(env, url) {
  const r = await env.ASSETS.fetch(new Request(url.origin + '/llms.txt'));
  if (!r.ok) return new Response('not found', { status: 404 });
  const head = '---\nname: rulebook\ndescription: Look up the official Magic: The Gathering Comprehensive Rules for any card, keyword or rule number on mtg.slashdev.space, and the rules that possibly matter when two cards or keywords meet. Use for MTG rules questions; official text only.\n---\n\n';
  return new Response(head + await r.text(), { headers: { 'content-type': 'text/markdown; charset=utf-8', 'cache-control': 'public, max-age=3600', 'access-control-allow-origin': '*' } });
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    if (url.pathname === '/sitemap.xml') return sitemap(env, url);
    if (url.pathname.startsWith('/sitemaps/')) return sitemapPart(env, url);
    if (url.pathname === '/skill.md') return agentSkill(env, url);
    if (/^\/(card|kw|rule|gl|topic|x)\/.+\.md$/.test(url.pathname)) return pageMarkdown(env, url, ctx);
    if (url.pathname.startsWith('/og/card/')) return cardShareImage(url, env, ctx);
    if (req.method !== 'GET' && req.method !== 'HEAD') return env.ASSETS.fetch(req);
    let m = null;
    try { m = await describe(env, url); } catch (e) { m = null; }
    if (m && m.redirect) return Response.redirect(url.origin + m.redirect + url.search, 301);
    // Never forward the browser's If-None-Match/If-Modified-Since: the shell's ETag would match, the asset store
    // answers 304 with no body, and rewriting that gives an empty 200 page.
    const shell = await env.ASSETS.fetch(new Request(url.origin + '/', { headers: { accept: 'text/html' } }));
    if (!m) return env.ASSETS.fetch(req);
    const status = m.status || 200, path = m.canonical || url.pathname.replace(/\/+$/, '') || '/', canon = ORIGIN + path;
    // full page body for search engines: card text + rulings, a rule's full text + subrules (best effort, never blocks the page)
    const extraP = status !== 200 ? null : m.card ? cardSSR(env, url.origin, ctx, path.split('/')[2]) : /^\/rule\//.test(path) ? ruleSSR(env, url.origin, ctx, path.split('/')[2]) : null;
    const [img, extra] = await Promise.all([m.card ? cardImage(m.card.name, m.card.lang, ctx, 2500, m.card.print) : null, extraP ? extraP.catch(() => null) : null]);
    if (extra && extra.description && !m.card.lang && !m.card.print) m.description = extra.description;
    if (extra && extra.lead) m.lead = extra.lead;
    const cotd = m.home ? await cardOfDay(env, url, ctx) : null;
    const ogTitle = m.title ? m.title.replace(/ \| Rulebook$/, '').replace(/ \| MTG$/, '') : null;
    let rw = new HTMLRewriter()
      .on('html', new Set_(e => { e.setAttribute('lang', 'en'); e.setAttribute('data-ssr', url.pathname); }));
    if (m.title) rw = rw.on('title', new Set_(e => e.setInnerContent(m.title))).on('meta[property="og:title"]', new Set_(e => e.setAttribute('content', img && img.name !== m.card.name ? `${img.name} (${m.card.name}) – MTG rules` : ogTitle)));
    if (m.description) rw = rw.on('meta[name="description"]', new Set_(e => e.setAttribute('content', m.description))).on('meta[property="og:description"]', new Set_(e => e.setAttribute('content', m.description)));
    if (m.card) {   // the whole printed card (see cardShareImage). Always set, even when Scryfall was slow just now: the image
                    // URL only needs the slug, and the image route retries. (Mastodon: every instance fetches at once; one
                    // miss = generic preview, cached for weeks.)
      // wide composition for the bots of services that crop to a strip, else the whole card (no size declared when the
      // card image is unknown right now: the route may fall back to the 1200×630 site banner)
      const wide = WIDE_BOTS.test(req.headers.get('user-agent') || '');
      const share = `${ORIGIN}/og/card/${path.split('/')[2]}${m.card.lang || m.card.print ? '/' + (m.card.lang || 'en') : ''}${m.card.print ? '/' + encodeURIComponent(m.card.print) : ''}.jpg?v=4${wide ? '&w=1' : ''}`;
      const [w, h] = wide ? [1200, 630] : img ? [img.w, img.h] : [null, null];
      rw = rw.on('meta[property="og:image"]', new Set_(e => e.setAttribute('content', share)))
        .on('meta[property="og:image:width"]', new Set_(e => w ? e.setAttribute('content', String(w)) : e.remove()))
        .on('meta[property="og:image:height"]', new Set_(e => h ? e.setAttribute('content', String(h)) : e.remove()))
        .on('meta[name="twitter:card"]', new Set_(e => e.setAttribute('content', wide ? 'summary_large_image' : 'summary')))
        .on('meta[property="og:image:alt"]', new Set_(e => e.setAttribute('content', `${(img && img.name) || m.card.name} – Magic: The Gathering card${img && img.artist ? ', art by ' + img.artist : ''}`)));
    }
    rw = rw.on('link[rel="canonical"]', new Set_(e => e.setAttribute('href', canon)))
      .on('meta[property="og:url"]', new Set_(e => e.setAttribute('content', canon)))
      .on('head', new Set_(e => {
        if (status !== 200 || m.noindex || url.hostname !== new URL(ORIGIN).hostname) e.append('<meta name="robots" content="noindex">', { html: true });
        if (cotd) e.append(`${cotd.art ? `<link rel="preload" as="image" href="${esc(cotd.art)}" fetchpriority="high">` : ''}<meta name="rb-cotd" content="${esc(JSON.stringify(cotd))}">`, { html: true });
        if (m.crumbs && m.crumbs.length > 1) e.append(ld({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: m.crumbs.map(([name, p], i) => ({ '@type': 'ListItem', position: i + 1, name, item: ORIGIN + p })) }), { html: true });
        if (m.term) e.append(ld({ '@context': 'https://schema.org', '@type': 'DefinedTerm', name: m.term, description: m.lead || m.description, url: canon, inDefinedTermSet: { '@type': 'DefinedTermSet', name: 'Magic: The Gathering Comprehensive Rules', url: ORIGIN + '/rules' } }), { html: true });
      }));
    if (m.h1) rw = rw.on('main#view', new Set_(e => e.setInnerContent(
      `<article class="ssr">` +
      (m.crumbs && m.crumbs.length > 1 ? `<nav class="crumbs" aria-label="Breadcrumb">${m.crumbs.slice(0, -1).map(([n, p]) => `<a href="${esc(p)}">${esc(n)}</a>`).join(' › ')}</nav>` : '') +
      (m.kicker ? `<div class="kicker">${esc(m.kicker)}</div>` : '') + `<h1>${esc(m.h1)}</h1>` +
      (img ? `<img class="ssr-card" src="${esc(img.img)}" alt="${esc(img.name)}" width="${img.w}" height="${img.h}">` : '') +
      (m.lead ? `<p class="lead">${esc(m.lead)}</p>` : '') + (m.description && !m.home && !m.rules ? `<p class="sub">${esc(m.description)}</p>` : '') +
      (m.rules && m.rules.length ? `<h2>Comprehensive Rules</h2>${m.rules.map(([n, tx]) => `<div class="rule" lang="en"><a class="num" href="/rule/${esc(n)}">${esc(n)}</a>${esc(tx).replace(/\n/g, '<br>')}</div>`).join('')}` : '') +
      (extra && extra.html ? extra.html : '') +
      (m.links && m.links.length ? `<ul class="ssr-links">${m.links.map(([n, p]) => `<li><a href="${esc(p)}">${esc(n)}</a></li>`).join('')}</ul>` : '') +
      `</article>`, { html: true })));
    const out = rw.transform(shell);
    const h = new Headers(out.headers); h.set('cache-control', 'public, max-age=0, must-revalidate');
    ['content-length', 'etag', 'last-modified'].forEach(k => h.delete(k));   // the body differs per page
    return new Response(out.body, { status, headers: h });
  }
};
