// Pages as Markdown: app/src/lib/markdown.js and the Worker's /<page>.md (worker/markdown.js), against the real data.
// Scryfall is answered from the e2e recordings, so card pages are deterministic too.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const app = p => new URL('../../app/' + p, import.meta.url);
const env = { ASSETS: { fetch: async req => { const p = new URL(req.url).pathname; try { return new Response(readFileSync(app(p.slice(1)))); } catch (e) { return new Response('nf', { status: 404 }); } } } };
const REC = new URL('../e2e/scryfall/', import.meta.url);
const recorded = new Map(readdirSync(REC).map(f => JSON.parse(readFileSync(new URL(f, REC), 'utf8'))).filter(r => r.request).map(r => [r.request.replace(/^GET /, ''), r]));
globalThis.caches = { default: { match: async () => null, put: async () => { } } };
globalThis.fetch = async u => { const r = recorded.get(String(u)); return r ? new Response(JSON.stringify(r.body), { status: r.status }) : new Response('{}', { status: 404 }); };
const ctx = { waitUntil() { } };
const { pageMarkdown } = await import('../../worker/markdown.js');
const md = async p => { const r = await pageMarkdown(env, new URL('https://mtg.slashdev.space' + p), ctx); return { status: r.status, type: r.headers.get('content-type'), text: await r.text() }; };

test('keyword, rule, glossary and topic pages as Markdown', async () => {
  let m = await md('/kw/ward.md');
  assert.equal(m.status, 200); assert.match(m.type, /text\/markdown/);
  assert.match(m.text, /^# Ward\n\n\*keyword ability · rule 702\.21\*/);
  assert.match(m.text, /Reminder text: \*Ward/);
  assert.match(m.text, /\*\*702\.21a\*\* Ward is a triggered ability/);
  assert.match(m.text, /Abwehr \(de\)/);
  assert.match(m.text, /Source: \[Rulebook\]\(https:\/\/mtg\.slashdev\.space\/kw\/ward\)/);
  m = await md('/rule/702.19b.md');
  assert.match(m.text, /^# Rule 702\.19b/); assert.match(m.text, /Part of \[rule 702\.19\]/);
  assert.match((await md('/gl/mana-value.md')).text, /^# Mana Value\n/);
  assert.match((await md('/topic/artifact.md')).text, /^# Artifacts\n[\s\S]*\*\*301\.1\*\*/);
  assert.equal((await md('/kw/nope.md')).status, 404);
});

test('a card: Oracle text, keywords with their rules, rulings', async () => {
  const m = await md('/card/questing-beast.md');
  assert.match(m.text, /^# Questing Beast \{2\}\{G\}\{G\}\n\n\*Legendary Creature — Beast\*/);
  assert.match(m.text, /> Vigilance, deathtouch, haste/);
  assert.match(m.text, /### \[Deathtouch\]\(https:\/\/mtg\.slashdev\.space\/kw\/deathtouch\) \(rule 702\.2\)/);
  assert.match(m.text, /## Rulings\n\n- 20/);
});

test('an interaction: ranked rules with reasons', async () => {
  const m = await md('/x/kw:deathtouch/kw:trample.md');
  assert.match(m.text, /^# Deathtouch × Trample\n/);
  assert.match(m.text, /\*\*702\.19c\*\*/);
  assert.match(m.text, /\*Why: /);
  assert.match(m.text, /not a judge ruling/);
});
