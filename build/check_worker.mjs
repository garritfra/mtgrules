// Tests for the Cloudflare Worker's page descriptions (worker/seo.js) against the real data in app/data/seo.
import { readFileSync } from 'node:fs';
import { describe, sitemap } from '../worker/seo.js';
await import('../worker/index.js');   // the entry module must at least parse
const root = new URL('../app', import.meta.url).pathname;
const env = { ASSETS: { fetch: async req => { const p = new URL(req.url).pathname; try { return new Response(readFileSync(root + p)); } catch (e) { return new Response('nf', { status: 404 }); } } } };
const d = p => describe(env, new URL('https://mtg.slashdev.space' + p));
let fail = 0;
const ok = (cond, msg, got) => { if (!cond) { fail++; console.log('FAIL', msg, got === undefined ? '' : JSON.stringify(got).slice(0, 300)); } };
let m = await d('/kw/ward');
ok(m.title.startsWith('Ward – MTG keyword ability, rule 702.21'), 'kw title', m.title);
ok(m.description.includes('Abwehr') && m.description.length <= 160, 'kw description', m.description);
ok(m.rules && m.rules.some(r => r[0] === '702.21a' && r[1].startsWith('Ward is a triggered ability')), 'kw page carries its rule section', m.rules);
ok((await d('/kw/Ward')).redirect === '/kw/ward', 'kw redirect to slug');
ok((await d('/kw/not-a-keyword')).status === 404, 'kw 404');
ok((await d('/kw/landfall')).title.includes('ability word'), 'ability word');
m = await d('/card/sol-ring'); ok(m.title.startsWith('Sol Ring – '), 'card title', m.title);
ok((await d('/card/Sol%20Ring')).redirect === '/card/sol-ring', 'card name -> slug', await d('/card/Sol%20Ring'));
ok((await d('/card/sol-ring/de')).title, 'card language page');
ok((await d('/card/lava-axe-unk-20230725')).title, 'suffixed slug');
ok((await d('/card/zzzz-nope')).status === 404, 'card 404');
m = await d('/rule/702.21a'); ok(m.title.startsWith('Rule 702.21a – Ward'), 'rule title', m.title);
ok((await d('/rule/999.9z')).status === 404, 'rule 404');
ok((await d('/rules/702')).title.startsWith('702. Keyword Abilities'), 'chapter');
ok((await d('/rules/702/702.21a')).canonical === '/rules/702', 'chapter focus canonical');
ok((await d('/rules/glossary')).title, 'glossary list');
ok((await d('/gl/commander-tax')).title.startsWith('Commander Tax'), 'glossary term');
ok((await d('/topic/artifact')).title.startsWith('Artifacts'), 'topic', await d('/topic/artifact'));
m = await d('/x/kw:deathtouch/kw:trample'); ok(m.title.startsWith('Deathtouch × Trample'), 'interaction', m);
ok((await d('/x/card:sol-ring/card:arcane-signet')).title.startsWith('Sol Ring × Arcane Signet'), 'card interaction');
ok((await d('/search/ward')).noindex, 'search noindex');
m = await d('/'); ok(m.home && !m.title && m.links.some(l => l[1] === '/rules/702'), 'home: links, keeps its own title', m);
m = await d('/card/sol-ring'); ok(m.card && m.card.name === 'Sol Ring' && m.card.lang === null, 'card image request', m.card);
ok((await d('/card/sol-ring/de')).card.lang === 'de', 'card image in the page language');
m = await d('/card/questing-beast'); ok(m.links.some(l => l[1] === '/kw/vigilance') && m.description.includes('Deathtouch'), 'card keyword links', m);
ok((await d('/kw/landfall')).description.includes('no rules meaning'), 'ability word description');
ok((await d('/rule/702.21a')).links.some(l => l[1] === '/kw/ward'), 'rule -> keyword link', (await d('/rule/702.21a')).links);
ok((await d('/gl/commander-tax')).links.some(l => l[1] === '/rule/903.8'), 'glossary -> rule link');
for (const p of ['/kw/ward', '/card/sol-ring', '/rule/702.21a', '/rules/702', '/gl/commander-tax', '/topic/artifact', '/keywords', '/topics', '/rules', '/rules/glossary', '/x/kw:deathtouch/kw:trample']) {
  const x = await d(p); ok(x.title.length <= 70, 'title length ' + p, x.title.length); ok(x.description.length <= 160 && x.description.length >= 70, 'description length ' + p, x.description.length);
}
const sm = await (await sitemap(env, new URL('https://mtg.slashdev.space/sitemap.xml'))).text();
const n = (sm.match(/<loc>/g) || []).length;
ok(n > 1000 && sm.includes('/kw/ward</loc>') && sm.includes('/gl/commander-tax</loc>'), 'sitemap', n);
if (fail) { console.log(`\ncheck_worker: ${fail} failure(s)`); process.exit(1); }
console.log(`check_worker ok: page descriptions, redirects, 404s, sitemap (${n} URLs)`);
