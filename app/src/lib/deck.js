/* Decklist parser: "1 Sol Ring (C21) 263", "1x Sol Ring", "Sol Ring", section headers */
export function parseDeck(text) {
  const out = [], bad = []; let section = 'Deck';
  text.split(/\r?\n/).forEach(function (raw) {
    // Archidekt: "1x Name (set) 123 *F* [Removal,Commander{top}]"; Moxfield: "*F*" foil markers
    const cat = /\s\[([^\]]*)\]\s*$/.exec(raw), cats = cat ? cat[1] : '';
    const line = raw.replace(/\s\[[^\]]*\]\s*$/, '').replace(/\s+\*[A-Z]+\*/g, '').replace(/\s+#.*$/, '').trim();
    const catSection = /(^|,)\s*commander/i.test(cats) ? 'Commander' : /maybeboard|sideboard|\{nodeck\}/i.test(cats) ? 'Sideboard' : null;
    if (!line || /^\/\//.test(line) && !/^\/\/\s*(commander|companion|sideboard)/i.test(line)) return;
    const h = /^(?:\/\/\s*)?(commander|companion|deck|main(?:board)?|sideboard|maybeboard|tokens?)\s*:?\s*(\(\d+\))?$/i.exec(line);
    if (h) { section = /commander/i.test(h[1]) ? 'Commander' : /side|maybe|token/i.test(h[1]) ? 'Sideboard' : 'Deck'; return; }
    const m = /^(\d+)\s*x?\s+(.+?)(?:\s+\(([A-Za-z0-9]{2,6})\)(?:\s+([^\s]+))?)?$/.exec(line) ||
            /^()(.+?)(?:\s+\(([A-Za-z0-9]{2,6})\)(?:\s+([^\s]+))?)?$/.exec(line);
    if (!m) { bad.push(raw); return; }
    out.push({ count: parseInt(m[1] || '1', 10), name: m[2].trim(), set: m[3] ? m[3].toLowerCase() : null, cn: m[4] || null, section: catSection || section });
  });
  return { entries: out, bad: bad };
}


export const SECTIONS = ['Commander', 'Deck', 'Sideboard'];
export const deckCount = d => d.entries.reduce((a, e) => a + e.count, 0);
/** Plain decklist (Moxfield / Archidekt / Arena paste format), sections as [tags]. */
export function deckText(d) {
  return SECTIONS.flatMap(sec => d.entries.filter(e => (e.section || 'Deck') === sec).map(e => `${e.count} ${e.name}${sec !== 'Deck' ? ` [${sec}]` : ''}`)).join('\n');
}
