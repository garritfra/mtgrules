// The Cloudflare Worker's page descriptions (worker/seo.js) against the real data in app/data/seo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, sitemap } from '../../worker/seo.js';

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
  const sm = await (await sitemap(env, new URL('https://mtg.slashdev.space/sitemap.xml'))).text();
  const n = (sm.match(/<loc>/g) || []).length;
  check(n > 1000 && sm.includes('/kw/ward</loc>') && sm.includes('/gl/commander-tax</loc>'), 'sitemap', n);
  assert.deepEqual(fails, []);
});
