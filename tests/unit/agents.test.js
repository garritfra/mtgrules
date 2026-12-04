// What AI agents find: llms.txt, the ARD manifest (/.well-known/ard.json) and the skill the Worker serves from llms.txt.
// The checks follow Lighthouse's "Agentic Browsing" audits (llms-txt, ard-schema).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

const app = p => new URL('../../app/' + p, import.meta.url);
const llms = readFileSync(app('llms.txt'), 'utf8');
const rules = JSON.parse(readFileSync(app('data/rules.json'), 'utf8'));

test('llms.txt: a title, links, and every example URL points at something that exists', () => {
  assert.match(llms, /^# Rulebook$/m);
  assert.ok(llms.length > 500);
  const links = [...llms.matchAll(/\]\((https:\/\/mtg\.slashdev\.space[^)]*)\)/g)].map(m => new URL(m[1]).pathname);
  assert.ok(links.length >= 10, String(links.length));
  for (const p of links) {
    if (p.startsWith('/data/')) assert.ok(existsSync(app(p.slice(1))), p);
    const rule = /^\/rule\/(.+)$/.exec(p); if (rule) assert.ok(rules.rules[rule[1]], p);
  }
  for (const tool of ['search_rulebook', 'get_card', 'get_rule', 'get_keyword', 'find_interaction', 'open_page']) assert.ok(llms.includes('`' + tool + '('), tool);
});

test('ARD manifest: valid entries (urn:air identifiers, exactly one of url/data, 2–5 queries)', () => {
  const ard = JSON.parse(readFileSync(app('.well-known/ard.json'), 'utf8'));
  assert.ok(Array.isArray(ard.entries) && ard.entries.length);
  for (const e of ard.entries) {
    assert.match(e.identifier, /^urn:air:[a-zA-Z0-9.-]+:[a-zA-Z0-9._~!$&'()*+,;=@/-]+(:[a-zA-Z0-9._~!$&'()*+,;=@/-]+)?$/);
    assert.ok(e.displayName && e.type, e.identifier);
    assert.ok(('url' in e) !== ('data' in e), e.identifier);
    assert.ok(e.representativeQueries.length >= 2 && e.representativeQueries.length <= 5, e.identifier);
    const p = new URL(e.url).pathname; if (p.startsWith('/data/')) assert.ok(existsSync(app(p.slice(1))), p);
  }
});

test('the Worker serves llms.txt as an agent skill at /skill.md', async () => {
  const { default: worker } = await import('../../worker/index.js');
  const env = { ASSETS: { fetch: async req => { const p = new URL(req.url).pathname; try { return new Response(readFileSync(app(p.slice(1)))); } catch (e) { return new Response('nf', { status: 404 }); } } } };
  const r = await worker.fetch(new Request('https://mtg.slashdev.space/skill.md'), env, { waitUntil() { } });
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type'), /text\/markdown/);
  const s = await r.text();
  assert.match(s, /^---\nname: rulebook\ndescription: .+\n---\n\n# Rulebook\n/);
});
