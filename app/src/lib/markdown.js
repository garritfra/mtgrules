/* Pages as Markdown, for pasting into an AI chat or reading as plain text (the "Copy" menu, /<page>.md).
   Pure functions over plain page data – the same shapes the WebMCP tools return (app/src/pagedata.js builds them in the
   app, worker/markdown.js on the server), so a copied page, a .md URL and a tool call all say the same thing.
   Official text only; every page ends with where the text comes from. */

/** a ranked rule's reason token (key \u0001 arg \u0001 arg, from lib/rules.js / lib/concepts.js) as text.
    tr(key, vars): interface string 'why.<key>'; name(x, isConcept): display name of a keyword or concept id */
export function reason(w, tr, name) {
  const [k, a, b] = w.split('\u0001'), lab = x => x == null ? '' : name(x, k[0] === 'c');
  return tr('why.' + k, { a: lab(a), b: lab(b) });
}

const quote = s => String(s || '').split('\n').map(l => '> ' + l).join('\n');
const link = (label, url) => url ? `[${label}](${url})` : label;
const ruleLine = r => `**${r.number}** ${String(r.text || '').replace(/\n/g, '\n  ')}`;
const list = items => items.filter(Boolean).map(x => '- ' + x).join('\n');

function footer(o) {
  return '\n---\n' + [
    `Source: ${link('Rulebook', o.url)} – official text only.`,
    `Comprehensive Rules${o.rules_effective ? ` (effective ${o.rules_effective})` : ''}, Oracle text, reminder text and rulings © Wizards of the Coast; card data via Scryfall.`,
    o.lookup ? 'The rules listed for two things are a ranked lookup of possibly relevant rules, not a judge ruling.' : '',
  ].filter(Boolean).join('\n') + '\n';
}
const head = (title, kicker) => `# ${title}\n\n${kicker ? `*${kicker}*\n\n` : ''}`;

export function cardMd(c) {
  let s = head(c.name + (c.mana_cost ? ' ' + c.mana_cost : ''), [c.localized && `${c.localized.name} (${c.localized.lang})`, c.type].filter(Boolean).join(' · '));
  if (c.faces) {
    s += c.faces.map(f => (c.faces.length > 1 ? `## ${f.name}${f.mana_cost ? ' ' + f.mana_cost : ''}\n\n${f.type}\n\n` : '') +
      (f.oracle_text ? quote(f.oracle_text) : '*(no rules text)*') + (f.stats ? `\n\n${f.stats}` : '')).join('\n\n') + '\n\n';
  } else s += '*Oracle text could not be loaded.*\n\n';
  if (c.keywords && c.keywords.length) {
    s += '## Keywords\n\n' + c.keywords.map(k => `### ${link(k.name, k.url)}${k.section ? ` (rule ${k.section})` : ''}\n\n` +
      (k.reminder_text ? `Reminder text: *${k.reminder_text}*\n\n` : '') +
      (k.rules && k.rules.length ? k.rules.map(ruleLine).join('\n\n') + '\n\n' : '')).join('');
  }
  if (c.mentioned_keywords && c.mentioned_keywords.length) s += `Its text also mentions: ${c.mentioned_keywords.join(', ')}.\n\n`;
  if (c.topics && c.topics.length) s += '## Rules it touches\n\n' + list(c.topics.map(x => `${link(x.name, x.url)}: rules ${x.rules.join(', ')}`)) + '\n\n';
  if (c.rulings) s += '## Rulings\n\n' + (c.rulings.length ? list(c.rulings.map(r => `${r.date}: ${r.text}${r.source === 'scryfall' ? ' *(Scryfall note)*' : ''}`)) : 'No rulings.') + '\n';
  return s + footer(c);
}

export function keywordMd(k) {
  let s = head(k.name, [k.kind, k.section && 'rule ' + k.section].filter(Boolean).join(' · '));
  if (k.reminder_text) s += `Reminder text: *${k.reminder_text}*\n\n`;
  const names = Object.entries(k.names || {}).filter(([l]) => l !== 'en');
  if (names.length) s += `Names on cards: ${names.map(([l, n]) => `${n} (${l})`).join(', ')}\n\n`;
  if (k.note) s += k.note + '\n\n';
  if (k.rules && k.rules.length) s += '## Comprehensive Rules\n\n' + k.rules.map(ruleLine).join('\n\n') + '\n';
  return s + footer(k);
}

export function ruleMd(r) {
  let s = head(`Rule ${r.number}`, r.chapter);
  if (r.parent) s += `Part of ${link('rule ' + r.parent.number, r.parent.url)}: ${r.parent.text.split('\n')[0]}\n\n`;
  s += ruleLine(r) + '\n\n';
  if (r.subrules && r.subrules.length) s += r.subrules.map(ruleLine).join('\n\n') + '\n';
  return s + footer(r);
}

export function glossaryMd(g) {
  return head(g.term, 'Glossary of the Comprehensive Rules') + quote(g.text) + '\n' + footer(g);
}

export function topicMd(t) {
  return head(t.name, 'Rules topic') + '## Comprehensive Rules\n\n' + t.rules.map(ruleLine).join('\n\n') + '\n' + footer(t);
}

export function interactionMd(x) {
  let s = head(`${x.a.label} × ${x.b.label}`, 'Possibly relevant rules, ranked');
  s += x.rules.length ? x.rules.map(r => ruleLine(r) + (r.why && r.why.length ? `\n  *Why: ${r.why.join('; ')}*` : '')).join('\n\n') + '\n' : 'No rules connect these two directly.\n';
  if (x.rulings && x.rulings.length) s += '\n## Rulings that mention the other side\n\n' + list(x.rulings.map(r => `${r.card}, ${r.date}: ${r.text}`)) + '\n';
  return s + footer({ ...x, lookup: true });
}

/** {kind, data} -> Markdown */
export function pageMd({ kind, data }) {
  return { card: cardMd, kw: keywordMd, rule: ruleMd, gl: glossaryMd, topic: topicMd, x: interactionMd }[kind](data);
}
