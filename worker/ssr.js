/* Server-rendered page body for search engines (and the first paint before the app loads) – card and rule pages.
   Official text only, from the same builders as the Markdown pages (worker/markdown.js): the card's Oracle text,
   its keywords with their defining rules, its official rulings (Scryfall, cached at the edge for a day), and for a
   rule its full text with parent and subrules. Nothing written by hand; it follows the weekly data refresh. */
import * as RB from '../app/src/lib/rules.js';
import { slug } from '../app/src/lib/search.js';
import { load, makeBuilders } from './markdown.js';

const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const br = s => esc(s).replace(/\n/g, '<br>');
const cut = (s, n = 158) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length <= n ? s : s.slice(0, n).replace(/\s+\S*$/, '') + ' …'; };
const ruleLine = r => `<div class="rule" lang="en"><a class="num" href="/rule/${esc(r.number)}">${esc(r.number)}</a> ${br(r.text)}</div>`;

/** card page: {html, description} or null (Scryfall unreachable: the page keeps its short summary) */
export async function cardSSR(env, origin, ctx, sl) {
  await load(env, origin); const B = makeBuilders(env, origin, ctx);
  const row = await B.cardRow(sl); if (!row) return null;
  const c = await B.cardData(row); if (!c.faces) return null;
  let h = `<h2>Card text</h2>` + c.faces.map(f => `<div class="ctext" lang="en"><b>${esc(f.name)}</b>${f.mana_cost ? ' ' + esc(f.mana_cost) : ''}<br>${esc(f.type)}${f.oracle_text ? '<br>' + br(f.oracle_text) : ''}${f.stats ? '<br>' + esc(f.stats) : ''}</div>`).join('');
  const kws = c.keywords.filter(k => k.section);
  if (kws.length) h += `<h2>Keywords and their rules</h2>` + kws.map(k => `<h3><a href="/kw/${slug(k.name)}">${esc(k.name)}</a> · rule ${esc(k.section)}</h3>` +
    (k.reminder_text ? `<p class="sub">${esc(k.reminder_text)}</p>` : '') + k.rules.slice(1, 4).map(ruleLine).join('')).join('');
  if (c.rulings && c.rulings.length) h += `<h2>Official rulings</h2><ul class="ssr-rulings">` + c.rulings.map(r => `<li lang="en"><small>${esc(r.date)}${r.source === 'scryfall' ? ' · Scryfall note' : ''}</small> ${esc(r.text)}</li>`).join('') + `</ul>`;
  if (c.topics.length) h += `<h2>Rules topics</h2><ul class="ssr-links">` + c.topics.map(t => `<li><a href="/topic/${esc(t.id)}">${esc(t.name)}</a></li>`).join('') + `</ul>`;
  const f = c.faces[0], text = c.faces.map(x => x.oracle_text).filter(Boolean).join(' // ');
  const description = cut(`${c.name}${f.mana_cost ? ' ' + f.mana_cost : ''} · ${c.type}. ${text}` + (c.rulings && c.rulings.length ? ` ${c.rulings.length} official ruling${c.rulings.length > 1 ? 's' : ''}.` : '') + ' Rules and rulings for this MTG card.');
  return { html: h, description };
}

/** rule page: the full rule (the summary is clipped), its parent and its subrules */
export async function ruleSSR(env, origin, ctx, n) {
  const D = await load(env, origin), B = makeBuilders(env, origin, ctx);
  if (!D.R.rules[n]) return null;
  const par = /^\d{3}\.\d+[a-z]$/.test(n) ? RB.parentOf(n) : null, subs = RB.subtree(n).filter(x => x !== n).slice(0, 80);
  let h = '';
  if (subs.length) h += `<h2>Subrules</h2>` + subs.map(x => ruleLine(B.rule(x))).join('');
  if (par && D.R.rules[par]) h += `<h2>Part of rule ${esc(par)}</h2>` + ruleLine(B.rule(par));
  return { lead: D.R.rules[n], html: h };
}
