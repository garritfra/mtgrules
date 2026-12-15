// The Cloudflare Worker's page descriptions (worker/seo.js) against the real data in app/data/seo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, sitemap, sitemapPart } from '../../worker/seo.js';

const root = new URL('../../app', import.meta.url).pathname;
const env = { ASSETS: { fetch: async req => { const p = new URL(req.url).pathname; try { return new Response(readFileSync(root + p)); } catch (e) { return new Response('nf', { status: 404 }); } } } };
const d = p => describe(env, new URL('https://mtg.slashdev.space' + p));

test('the Worker entry module loads', async () => { await import('../../worker/index.js'); });

test('titles, descriptions, redirects, 404s, links', async () => {
  const fails = [];
  const check = (cond, msg, got) => { if (!cond) fails.push(msg + (got === undefined ? '' : ' ' + JSON.stringify(got).slice(0, 200))); };
  let m = await d('/kw/ward');
  check(m.title.startsWith('Ward – MTG keyword ability, rule 702.21'), 'kw title', m.title);
  check(m.description.includes('Abwehr') && m.description.length <= 160, 'kw description', m.description);
  check(m.rules && m.rules.some(r => r[0] === '702.21a' && r[1].startsWith('Ward is a triggered ability')), 'kw page carries its rule section', m.rules);
  check((await d('/kw/Ward')).redirect === '/kw/ward', 'kw redirect to slug');
  check((await d('/kw/not-a-keyword')).status === 404, 'kw 404');
  check((await d('/kw/landfall')).title.includes('ability word'), 'ability word');
  m = await d('/card/sol-ring'); check(m.title.startsWith('Sol Ring – '), 'card title', m.title);
  check((await d('/card/Sol%20Ring')).redirect === '/card/sol-ring', 'card name -> slug', await d('/card/Sol%20Ring'));
  check((await d('/card/sol-ring/de')).title, 'card language page');
  m = await d('/card/questing-beast/de/eld-171'); check(m.card && m.card.print === 'eld-171' && m.card.lang === 'de' && m.canonical === '/card/questing-beast', 'print page', m.card);
  check((await d('/card/Questing%20Beast/de/eld-171')).redirect === '/card/questing-beast/de/eld-171', 'print redirect keeps the print', await d('/card/Questing%20Beast/de/eld-171'));
  check((await d('/card/questing-beast/de/eld-171/x')).redirect === '/card/questing-beast/de/eld-171', 'extra segments dropped');
  check((await d('/card/lava-axe-unk-20230725')).title, 'suffixed slug');
  check((await d('/card/zzzz-nope')).status === 404, 'card 404');
  m = await d('/rule/702.21a'); check(m.title.startsWith('Rule 702.21a – Ward'), 'rule title', m.title);
  check((await d('/rule/999.9z')).status === 404, 'rule 404');
  check((await d('/rules/702')).title.startsWith('702. Keyword Abilities'), 'chapter');
  check((await d('/rules/702/702.21a')).canonical === '/rules/702', 'chapter focus canonical');
  check((await d('/rules/glossary')).title, 'glossary list');
  check((await d('/gl/commander-tax')).title.startsWith('Commander Tax'), 'glossary term');
  check((await d('/topic/artifact')).title.startsWith('Artifacts'), 'topic', await d('/topic/artifact'));
  m = await d('/x/kw:deathtouch/kw:trample'); check(m.title.startsWith('Deathtouch × Trample'), 'interaction', m);
  check((await d('/x/card:sol-ring/card:arcane-signet')).title.startsWith('Sol Ring × Arcane Signet'), 'card interaction');
  check((await d('/search/ward')).noindex, 'search noindex');
  m = await d('/'); check(m.home && !m.title && m.links.some(l => l[1] === '/rules/702'), 'home: links, keeps its own title', m);
  m = await d('/card/sol-ring'); check(m.card && m.card.name === 'Sol Ring' && m.card.lang === null, 'card image request', m.card);
  check((await d('/card/sol-ring/de')).card.lang === 'de', 'card image in the page language');
  m = await d('/card/questing-beast'); check(m.links.some(l => l[1] === '/kw/vigilance') && m.description.includes('Deathtouch'), 'card keyword links', m);
  check((await d('/kw/landfall')).description.includes('no rules meaning'), 'ability word description');
  check((await d('/rule/702.21a')).links.some(l => l[1] === '/kw/ward'), 'rule -> keyword link', (await d('/rule/702.21a')).links);
  check((await d('/gl/commander-tax')).links.some(l => l[1] === '/rule/903.8'), 'glossary -> rule link');
  for (const p of ['/kw/ward', '/card/sol-ring', '/rule/702.21a', '/rules/702', '/gl/commander-tax', '/topic/artifact', '/keywords', '/topics', '/rules', '/rules/glossary', '/x/kw:deathtouch/kw:trample']) {
    const x = await d(p); check(x.title.length <= 70, 'title length ' + p, x.title.length); check(x.description.length <= 160 && x.description.length >= 70, 'description length ' + p, x.description.length);
  }
  const idx = await (await sitemap(env, new URL('https://mtg.slashdev.space/sitemap.xml'))).text();
  const parts = [...idx.matchAll(/<loc>https:\/\/mtg\.slashdev\.space(\/sitemaps\/[^<]+)<\/loc>/g)].map(x => x[1]);
  check(idx.includes('<sitemapindex') && parts.length === 29, 'sitemap index', parts);
  const all = [];
  for (const p of parts) { const r = await sitemapPart(env, new URL('https://mtg.slashdev.space' + p)); check(r.status === 200, 'sitemap part ' + p, r.status); const x = (await r.text()).match(/<loc>[^<]+/g) || []; check(x.length < 50000, 'sitemap part size ' + p, x.length); all.push(...x.map(l => l.slice(5 + 'https://mtg.slashdev.space'.length))); }
  check(all.includes('/kw/ward') && all.includes('/gl/commander-tax') && all.includes('/rule/702.21a') && all.includes('/card/sol-ring'), 'sitemap contents');
  check(all.length > 38000 && new Set(all).size === all.length, 'sitemap: every page once', all.length);
  for (const p of ['/card/sol-ring', '/rule/702.21a', '/kw/ward', '/gl/commander-tax']) check(!(await d(p)).status && !(await d(p)).redirect, 'sitemap URL is a real page ' + p);
  for (const p of all.filter((x, i) => i % 997 === 0)) { const x = await d(p); check(x && !x.status && !x.redirect, 'sampled sitemap URL resolves ' + p, x); }
  assert.deepEqual(fails, []);
});

test('server-rendered body: card text, keyword rules and rulings; a rule in full with its subrules', async () => {
  const { cardSSR, ruleSSR } = await import('../../worker/ssr.js');
  globalThis.caches = { default: { match: async () => null, put: async () => {} } };
  const realFetch = globalThis.fetch;
  globalThis.fetch = async u => {      // Scryfall, offline
    u = String(u);
    if (u.includes('/cards/named')) return new Response(JSON.stringify({ id: 'qb', name: 'Questing Beast', mana_cost: '{2}{G}{G}', type_line: 'Legendary Creature — Beast', oracle_text: 'Vigilance, deathtouch, haste\nQuesting Beast can\'t be blocked by creatures with power 2 or less.', power: '4', toughness: '4', scryfall_uri: 'https://scryfall.com/card/x' }));
    if (u.includes('/rulings')) return new Response(JSON.stringify({ data: [{ published_at: '2019-10-04', comment: 'Questing Beast only stops combat damage from being prevented …', source: 'wotc' }] }));
    return new Response('{}', { status: 404 });
  };
  try {
    const ctx = { waitUntil: () => {} };
    const c = await cardSSR(env, 'https://mtg.slashdev.space', ctx, 'questing-beast');
    assert.ok(c.html.includes('can&#39;t be blocked') || c.html.includes("can't be blocked"), 'oracle text');
    assert.ok(c.html.includes('href="/kw/deathtouch"') && c.html.includes('702.2b'), 'keyword with its rules');
    assert.ok(c.html.includes('Official rulings') && c.html.includes('only stops combat damage'), 'rulings');
    assert.ok(c.description.startsWith('Questing Beast {2}{G}{G} · Legendary Creature') && c.description.length <= 160, c.description);
    const r = await ruleSSR(env, 'https://mtg.slashdev.space', ctx, '702.26');
    assert.ok(r.lead === 'Phasing' && r.html.includes('702.26a') && r.html.includes('702.26b'), 'rule with subrules');
    const r2 = await ruleSSR(env, 'https://mtg.slashdev.space', ctx, '702.6a');
    assert.ok(r2.lead.startsWith('Equip is an activated ability') && r2.lead.includes('Activate only as a sorcery') && r2.html.includes('Part of rule 702.6'), 'full rule text + parent');
  } finally { globalThis.fetch = realFetch; }
});

test('wide share image only for the bots of services that crop previews', async () => {
  const { WIDE_BOTS } = await import('../../worker/index.js');
  for (const ua of ['facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)', 'LinkedInBot/1.0 (compatible; Mozilla/5.0)', 'Twitterbot/1.0', 'WhatsApp/2.23.20.0 A']) assert.ok(WIDE_BOTS.test(ua), ua);
  for (const ua of ['TelegramBot (like TwitterBot)', 'Mozilla/5.0 (compatible; Discordbot/2.0)', 'Slackbot-LinkExpanding 1.0', 'Mastodon/4.3 (http.rb/5.2; +https://mastodon.social/)', 'Mozilla/5.0 (iPhone) Safari']) assert.equal(WIDE_BOTS.test(ua), false, ua);
});
