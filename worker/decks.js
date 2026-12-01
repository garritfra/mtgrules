/* Deck import by URL – SPIKE (branch spike/decks).
   GET /api/deck?url=<deck page URL>  ->  { name, source, url, text }   text = plain decklist the app's parser reads
   Deck sites don't allow browsers on other origins to read their APIs (CORS), so the Worker fetches the public
   deck and converts it to a decklist. Only the hosts below are fetched (no open proxy); answers cached 10 min. */

const UA = 'Rulebook/1.0 (+https://mtg.slashdev.space; deck import)';
const SITES = [
  { // https://archidekt.com/decks/123456/name
    name: 'Archidekt', host: /(^|\.)archidekt\.com$/, id: p => (p.match(/\/decks\/(\d+)/) || [])[1],
    api: id => `https://archidekt.com/api/decks/${id}/`,
    parse: j => ({
      name: j.name,
      lines: (j.cards || []).filter(c => !(c.categories || []).some(x => /maybe/i.test(x))).map(c => {
        const cats = c.categories || [], sec = cats.some(x => /^commander$/i.test(x)) ? 'Commander' : cats.some(x => /^sideboard$/i.test(x)) ? 'Sideboard' : '';
        const n = (c.card && c.card.oracleCard && c.card.oracleCard.name) || (c.card && c.card.name);
        return n ? `${c.quantity} ${n}${sec ? ` [${sec}]` : ''}` : null;
      })
    })
  },
  { // https://moxfield.com/decks/<publicId>
    name: 'Moxfield', host: /(^|\.)moxfield\.com$/, id: p => (p.match(/\/decks\/([\w-]+)/) || [])[1],
    api: id => `https://api2.moxfield.com/v3/decks/all/${id}`,
    parse: j => {
      const lines = [], b = j.boards || {};
      const add = (board, sec) => Object.values((b[board] && b[board].cards) || {}).forEach(c => c.card && lines.push(`${c.quantity} ${c.card.name}${sec ? ` [${sec}]` : ''}`));
      add('commanders', 'Commander'); add('companions', 'Sideboard'); add('mainboard', ''); add('sideboard', 'Sideboard');
      return { name: j.name, lines };
    }
  },
  { // https://www.mtggoldfish.com/deck/6250417  or /archetype/... (only numeric decks)
    name: 'MTGGoldfish', host: /(^|\.)mtggoldfish\.com$/, id: p => (p.match(/\/deck\/(?:download\/)?(\d+)/) || [])[1],
    api: id => `https://www.mtggoldfish.com/deck/download/${id}`, text: true,
    parse: (t, id) => { let sb = false; return { name: 'MTGGoldfish ' + id, lines: t.split(/\r?\n/).map(l => { if (!l.trim()) { sb = true; return null; } return sb ? l.trim() + ' [Sideboard]' : l.trim(); }) }; }
  },
  { // https://edhrec.com/average-decks/<commander-slug>  or  https://edhrec.com/commanders/<commander-slug>
    name: 'EDHREC', host: /(^|\.)edhrec\.com$/, id: p => (p.match(/\/(?:average-decks|commanders)\/([\w-]+)/) || [])[1],
    api: id => `https://json.edhrec.com/pages/average-decks/${id}.json`,
    parse: j => {
      const d = j.deck || {}, lines = (d.commander || []).map(n => `1 ${n} [Commander]`);
      Object.values(d.cards || {}).forEach(group => group.forEach(([n, q]) => lines.push(`${q || 1} ${n}`)));
      return { name: (j.header || 'EDHREC average deck').replace(/^Average Deck for /, '') + ' (EDHREC average)', lines };
    }
  },
  { // https://tappedout.net/mtg-decks/<slug>/
    name: 'TappedOut', host: /(^|\.)tappedout\.net$/, id: p => (p.match(/\/mtg-decks\/([\w-]+)/) || [])[1],
    api: id => `https://tappedout.net/mtg-decks/${id}/?fmt=txt`, text: true,
    parse: (t, id) => { let sec = ''; return { name: id.replace(/-/g, ' '), lines: t.split(/\r?\n/).map(l => { if (/^sideboard:?$/i.test(l.trim())) { sec = 'Sideboard'; return null; } return l.trim() && /^\d/.test(l.trim()) ? l.trim() + (sec ? ` [${sec}]` : '') : null; }) }; }
  }
];

export async function deckImport(url, ctx) {
  let target;
  try { target = new URL(url.searchParams.get('url') || ''); } catch (e) { return json({ error: 'bad-url' }, 400); }
  const site = SITES.find(s => s.host.test(target.hostname)), id = site && site.id(target.pathname);
  if (!site || !id) return json({ error: 'unsupported', supported: SITES.map(s => s.name) }, 400);
  const key = new Request(`https://deck-cache.invalid/${site.name}/${id}`), cache = caches.default;
  try { const hit = await cache.match(key); if (hit) return hit; } catch (e) { }
  let r;
  try { r = await fetch(site.api(id), { headers: { 'User-Agent': UA, Accept: site.text ? 'text/plain,*/*' : 'application/json' }, signal: AbortSignal.timeout(8000) }); }
  catch (e) { return json({ error: 'fetch-failed', site: site.name }, 502); }
  if (r.status === 404) return json({ error: 'not-found', site: site.name }, 404);
  const body = await r.text();
  if (!r.ok || /<title>Just a moment/i.test(body)) return json({ error: 'blocked', site: site.name, status: r.status }, 502);   // bot protection / private deck
  let d;
  try { d = site.parse(site.text ? body : JSON.parse(body), id); } catch (e) { return json({ error: 'parse-failed', site: site.name }, 502); }
  const lines = d.lines.filter(Boolean);
  if (!lines.length) return json({ error: 'empty', site: site.name }, 404);
  const out = json({ name: d.name || site.name, source: site.name, url: target.href, text: lines.join('\n') }, 200, 600);
  ctx.waitUntil(cache.put(key, out.clone()).catch(() => { }));
  return out;
}
const json = (o, status = 200, maxAge = 0) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': `public, max-age=${maxAge}` } });
