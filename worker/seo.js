/* Page descriptions for the Worker (index.js). Pure functions over app/data/seo/*.json, tested by tests/unit/worker.test.js.
   Rulebook – Cloudflare Worker in front of the static app (app/ is served as static assets).
   Only HTML page routes run through here (see run_worker_first in wrangler.jsonc). For those it serves the
   normal app shell (index.html) but fills in what search engines and link previews need:
   <title>, description, canonical URL, Open Graph tags, robots, a 404 status for unknown pages and a short
   static summary inside <main> that the app replaces once it has loaded.
   It also serves /sitemap.xml and 301-redirects old "#/…"-style names to their canonical slug.
   Data: app/data/seo/*.json (build/build_seo.py), official text only. No other logic, no storage. */

import { slug } from '../app/src/lib/search.js';   // the same slugs as the app

const SITE = 'Rulebook';
export const ORIGIN = 'https://mtg.slashdev.space';   // canonical host, also on *.workers.dev and previews
const cache = {};
async function data(env, origin, path) {
  if (!cache[path]) cache[path] = env.ASSETS.fetch(new Request(origin + path)).then(r => r.ok ? r.json() : null).catch(() => null);
  const v = await cache[path]; if (v == null) delete cache[path]; return v;
}
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const dec = s => { try { return decodeURIComponent(s); } catch (e) { return s; } };
const plain = s => String(s || '').replace(/\{([^}]+)\}/g, '{$1}');
const shard = sl => { const c = sl[0] || '0'; return c >= 'a' && c <= 'z' ? c : '0'; };
const cut = (s, n = 158) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length <= n ? s : s.slice(0, n).replace(/\s+\S*$/, '') + ' …'; };

/* one thing from an interaction segment: kw:ward, card:sol-ring, topic:mana-ability, rule:702.2 */
async function thing(env, origin, seg, P) {
  const i = seg.indexOf(':'); if (i < 0) return null;
  const ty = seg.slice(0, i), v = dec(seg.slice(i + 1));
  if (ty === 'kw') { const k = P.kw[slug(v)]; return k ? { label: k[0], path: 'kw:' + slug(k[0]) } : null; }
  if (ty === 'topic') { const c = P.topics[v]; return c ? { label: c[0], path: 'topic:' + v } : null; }
  if (ty === 'rule') return P.titles[v.slice(0, 3)] ? { label: 'Rule ' + v, path: 'rule:' + v } : null;
  if (ty === 'card') { const sl = slug(v), C = await data(env, origin, `/data/seo/cards-${shard(sl)}.json`); const c = C && C[sl]; return c ? { label: c[0], path: 'card:' + sl } : null; }
  return null;
}

/* path -> page meta. null = not a page we describe (served unchanged). {redirect} = 301. {status:404} = unknown. */
export async function describe(env, url) {
  const origin = url.origin, parts = url.pathname.replace(/\/+$/, '').split('/').slice(1).filter(Boolean), [p, a, b] = parts;
  const P = await data(env, origin, '/data/seo/pages.json'); if (!P) return null;
  const crumbs = [['Rulebook', '/']];
  switch (p) {
    case 'kw': {
      const key = slug(dec(parts.slice(1).join('/'))), k = P.kw[key];
      if (!k) return { status: 404 };
      if (parts.slice(1).join('/') !== key) return { redirect: '/kw/' + key };
      const [name, sec, kind, rem, de] = k, what = kind === 'aw' ? 'ability word' : kind === 'action' ? 'keyword action' : 'keyword ability';
      crumbs.push(['Keywords', '/keywords'], [name, url.pathname]);
      const ch = sec.slice(0, 3);
      return {
        title: `${name} – MTG ${what}${kind === 'aw' ? '' : ', rule ' + sec} | ${SITE}`,
        description: cut(kind === 'aw'
          ? `${name}${de ? ' (' + de + ')' : ''} is an ability word in Magic: The Gathering: it has no rules meaning of its own (rule 207.2c). See every card with ${name} and the rules its abilities use.`
          : `${name}${de ? ' (' + de + ')' : ''}: ${plain(rem) || ''} Official Comprehensive Rules ${sec}, reminder text in every language and all cards with ${name}.`),
        kicker: `${what} · rule ${sec}`, h1: name, lead: rem, crumbs, term: name,
        rules: kind === 'aw' ? null : ((await data(env, origin, '/data/seo/kwrules.json')) || {})[key],
        links: [[`Rule ${sec}`, '/rule/' + sec], [`${ch}. ${P.chapters[ch] || ''}`, '/rules/' + ch], ['All keywords', '/keywords']]
      };
    }
    case 'gl': {
      const key = slug(dec(parts.slice(1).join('/'))), g = P.gl[key];
      if (!g) return { status: 404 };
      if (parts.slice(1).join('/') !== key) return { redirect: '/gl/' + key };
      crumbs.push(['Glossary', '/rules/glossary'], [g[0], url.pathname]);
      const refs = [...new Set((g[1].match(/\b\d{3}(?:\.\d+[a-z]?)?\b/g) || []))].slice(0, 6).map(n => ['Rule ' + n, '/rule/' + n]);
      return { title: `${g[0]} – MTG rules glossary | ${SITE}`, description: cut(`${g[0]}: ${g[1]}`), kicker: 'Glossary · Comprehensive Rules', h1: g[0], lead: g[1], crumbs, term: g[0], links: refs.concat([['Glossary A–Z', '/rules/glossary']]) };
    }
    case 'rule': {
      const R = await data(env, origin, '/data/seo/rules.json'), tx = R && R[a];
      if (!tx || parts.length > 2) return { status: 404 };
      const head = P.titles[(a.match(/^\d{3}\.\d+/) || [])[0]] || P.titles[a.slice(0, 3)] || '';
      crumbs.push(['Comprehensive Rules', '/rules'], [`${a.slice(0, 3)}. ${P.titles[a.slice(0, 3)] || ''}`, '/rules/' + a.slice(0, 3)], ['Rule ' + a, url.pathname]);
      const kwOf = Object.entries(P.kw).find(([, k]) => k[2] !== 'aw' && (a === k[1] || a.startsWith(k[1]) && /^[a-z]$/.test(a.slice(k[1].length))));
      const up = /^\d{3}\.\d+[a-z]$/.test(a) ? a.replace(/[a-z]$/, '') : null;
      return { title: `Rule ${a}${head ? ' – ' + head : ''} | MTG Comprehensive Rules | ${SITE}`, description: cut(`${a} ${tx}`), kicker: `Rule · ${P.titles[a.slice(0, 3)] || ''}`, h1: a, lead: tx, crumbs,
        links: [up && ['Rule ' + up, '/rule/' + up], kwOf && [kwOf[1][0] + ' (keyword)', '/kw/' + kwOf[0]], [`${a.slice(0, 3)}. ${P.titles[a.slice(0, 3)] || ''}`, '/rules/' + a.slice(0, 3)]].filter(Boolean) };
    }
    case 'rules': {
      if (!a) return { title: `MTG Comprehensive Rules (${P.effective}) – full rulebook | ${SITE}`, description: cut(`The complete Magic: The Gathering Comprehensive Rules, effective ${P.effective}: every chapter and rule, linked to keywords, cards and the glossary. Free, works offline.`), h1: 'Comprehensive Rules', lead: Object.entries(P.sections).map(([s, n]) => `${s}. ${n}`).join(' · '), crumbs: crumbs.concat([['Comprehensive Rules', '/rules']]),
        links: Object.entries(P.chapters).map(([n, t]) => [`${n}. ${t}`, '/rules/' + n]).concat([['Glossary', '/rules/glossary']]) };
      if (a === 'glossary' && !b) return { title: `MTG rules glossary – ${Object.keys(P.gl).length} terms | ${SITE}`, description: cut('Every term from the glossary of the Magic: The Gathering Comprehensive Rules, A–Z, linked to the rules.'), h1: 'Glossary', crumbs: crumbs.concat([['Comprehensive Rules', '/rules'], ['Glossary', url.pathname]]) };
      const ch = P.chapters[a]; if (!ch || parts.length > 3) return { status: 404 };
      if (b) return { canonical: '/rules/' + a, noindex: true };
      crumbs.push(['Comprehensive Rules', '/rules'], [`${a}. ${ch}`, url.pathname]);
      const all = Object.keys(P.chapters), i = all.indexOf(a), kws = Object.entries(P.kw).filter(([, k]) => k[1].startsWith(a + '.')).map(([sl, k]) => [k[0], '/kw/' + sl]);
      return { title: `${a}. ${ch} – MTG Comprehensive Rules | ${SITE}`, description: cut(`Chapter ${a} “${ch}” of the Magic: The Gathering Comprehensive Rules (${P.effective}), every rule linked to keywords and cards.`), kicker: `${a[0]}. ${P.sections[a[0]] || ''}`, h1: `${a}. ${ch}`, crumbs,
        links: kws.concat([i > 0 && [`‹ ${all[i - 1]}. ${P.chapters[all[i - 1]]}`, '/rules/' + all[i - 1]], i < all.length - 1 && [`${all[i + 1]}. ${P.chapters[all[i + 1]]} ›`, '/rules/' + all[i + 1]]].filter(Boolean)) };
    }
    case 'topic': {
      const c = P.topics[a]; if (!c) return { status: 404 };
      crumbs.push(['Topics', '/topics'], [c[0], url.pathname]);
      return { title: `${c[0]} – MTG rules topic | ${SITE}`, description: cut(`The Comprehensive Rules about ${c[0].toLowerCase()} in Magic: The Gathering (${c[2].join(', ')}), grouped in one place, with related topics.`), kicker: 'Topic', h1: c[0], crumbs,
        links: c[2].map(n => ['Rule ' + n, /^\d{3}$/.test(n) ? '/rules/' + n : '/rule/' + n]).concat([['All topics', '/topics']]) };
    }
    case 'card': {
      const raw = dec(a || ''), sl = slug(raw); if (!sl) return { status: 404 };
      const C = await data(env, origin, `/data/seo/cards-${shard(sl)}.json`), c = C && (C[raw] || C[sl]);
      if (!c) return { status: 404 };
      const key = C[raw] ? raw : sl;
      const pr = parts[3] && /^[a-z0-9]+-[^/]+$/i.test(dec(parts[3])) ? parts[3] : null;   // a print: /card/<slug>/<lang>/<set>-<number>
      if (a !== key || parts.length > 4 || (parts[3] && !pr)) return { redirect: '/card/' + key + (b ? '/' + b + (pr ? '/' + pr : '') : '') };
      crumbs.push([c[0], '/card/' + key]);
      const kws = (c[3] || []).map(k => [k, P.kw[slug(k)] ? '/kw/' + slug(k) : null]).filter(x => x[1]);
      return { title: `${c[0]} – rules, keywords & rulings | MTG | ${SITE}`, description: cut(`${c[0]}${c[2] ? ' ' + c[2] : ''} · ${c[1]}. The Magic: The Gathering rules this card touches: ${kws.length ? kws.map(x => x[0]).join(', ') + ', ' : 'keywords, '}Comprehensive Rules and official rulings.`), kicker: c[1], h1: c[0], canonical: '/card/' + key, crumbs,
        card: { name: c[0], lang: b && /^[a-z]{2,3}$/.test(b) && b !== 'en' ? b : null, print: pr ? dec(pr) : null }, links: kws };
    }
    case 'x': {
      const A = a && await thing(env, origin, dec(a), P), B = b && await thing(env, origin, dec(b), P);
      if (!A || (b && !B)) return { noindex: true };
      const label = B ? `${A.label} × ${B.label}` : A.label;
      return { title: `${label} – MTG rules interaction | ${SITE}`, description: cut(`How ${A.label}${B ? ' and ' + B.label : ''} interact in Magic: The Gathering: the possibly relevant Comprehensive Rules, ranked, with rulings. Official rule text only.`), kicker: 'Rules interaction', h1: label, canonical: '/x/' + [A.path, B && B.path].filter(Boolean).join('/'), crumbs };
    }
    case 'keywords': return { title: `All MTG keywords and ability words A–Z | ${SITE}`, description: cut(`Every keyword ability, keyword action and ability word of Magic: The Gathering with its Comprehensive Rules section and reminder text in every language.`), h1: 'Keywords', crumbs: crumbs.concat([['Keywords', '/keywords']]),
      links: Object.entries(P.kw).sort((x, y) => x[1][0].localeCompare(y[1][0])).map(([sl, k]) => [k[0], '/kw/' + sl]) };
    case 'topics': return { title: `MTG rules by topic – mana, costs, card types, combat | ${SITE}`, description: cut('The Comprehensive Rules grouped by what cards do: card types, mana, costs, abilities, actions and multiplayer variants.'), h1: 'Topics', crumbs: crumbs.concat([['Topics', '/topics']]),
      links: Object.entries(P.topics).map(([id, c]) => [c[0], '/topic/' + id]) };
    case undefined: return { home: true, h1: 'Rulebook – the rules for every Magic: The Gathering card', lead: 'The official Comprehensive Rules for every card, keyword and interaction. Reminder text in 11 languages, the full rulebook and glossary. Free, works offline.',
      links: [['Comprehensive Rules', '/rules'], ['Keywords A–Z', '/keywords'], ['Rules by topic', '/topics'], ['Glossary', '/rules/glossary']].concat(Object.entries(P.chapters).map(([n, t]) => [`${n}. ${t}`, '/rules/' + n])) };
    case 'search': case 'decks': case 'deck': case 'import': case 'settings': return { noindex: true };
  }
  return null;
}

/* Sitemaps: /sitemap.xml is an index of /sitemaps/pages.xml (keywords, glossary, chapters, topics), rules.xml (every
   numbered rule) and cards-<a…z,0>.xml (every card, one file per first character – each far below the 50,000 limit). */
const SHARDS = 'abcdefghijklmnopqrstuvwxyz0'.split('');
const xml = body => new Response(`<?xml version="1.0" encoding="UTF-8"?>\n${body}\n`, { headers: { 'content-type': 'application/xml; charset=utf-8', 'cache-control': 'public, max-age=3600' } });
const urlset = paths => xml(`<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${paths.map(p => `<url><loc>${esc(ORIGIN + p)}</loc></url>`).join('')}</urlset>`);
export async function sitemap(env, url) {
  const P = await data(env, url.origin, '/data/seo/pages.json'); if (!P) return new Response('unavailable', { status: 503 });
  const parts = ['pages', 'rules'].concat(SHARDS.map(c => 'cards-' + c));
  return xml(`<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${parts.map(p => `<sitemap><loc>${ORIGIN}/sitemaps/${p}.xml</loc></sitemap>`).join('')}</sitemapindex>`);
}
export async function sitemapPart(env, url) {
  const m = /^\/sitemaps\/(pages|rules|cards-([a-z0]))\.xml$/.exec(url.pathname); if (!m) return new Response('not found', { status: 404 });
  if (m[2]) {
    const C = await data(env, url.origin, `/data/seo/cards-${m[2]}.json`); if (!C) return new Response('not found', { status: 404 });
    return urlset(Object.keys(C).sort().map(sl => '/card/' + sl));
  }
  const P = await data(env, url.origin, '/data/seo/pages.json'); if (!P) return new Response('unavailable', { status: 503 });
  if (m[1] === 'rules') {
    const R = await data(env, url.origin, '/data/seo/rules.json'); if (!R) return new Response('unavailable', { status: 503 });
    return urlset(Object.keys(R).filter(n => n.includes('.')).map(n => '/rule/' + n));
  }
  return urlset(['/', '/rules', '/rules/glossary', '/keywords', '/topics']
    .concat(Object.keys(P.chapters).map(n => '/rules/' + n))
    .concat(Object.keys(P.kw).map(k => '/kw/' + k))
    .concat(Object.keys(P.topics).map(id => '/topic/' + id))
    .concat(Object.keys(P.gl).map(g => '/gl/' + g)));
}
