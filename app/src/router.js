/* Routing: real paths (/kw/ward) with the History API. The Cloudflare Worker answers every such path with the
   app shell (plus title/description for search engines); old #/ links and German route names are rewritten. */
import { resolveCard, resolveKw, resolveGl, resolveId, slugIndex } from './links.js';
import { ui } from './state.js';

/** the current page: {p: 'card', name, ci, lang} … plus page-local view state (more, oracle, pick …) */
export let route = { p: 'home' };
export const here = () => location.pathname;

/* route names are English; the German ones from v2.x still work and get rewritten */
const ALIAS = { suche: 'search', regeln: 'rules', themen: 'topics', einstellungen: 'settings' };
export function aliasFix(path) {
  const m = /^#?\/([^/]+)(.*)$/.exec(path || '');
  if (m && ALIAS[m[1]]) return '/' + ALIAS[m[1]] + m[2].replace(/^\/glossar(?=$|\/)/, '/glossary').replace(/^(\/[^/]+)\/(regeln|karten)$/, (x, id, tb) => id + '/' + (tb === 'regeln' ? 'rules' : 'cards'));
  if (/^\/deck\/[^/]+\/(regeln|karten)$/.test(path)) return path.replace(/regeln$/, 'rules').replace(/karten$/, 'cards');
  return null;
}
/** path -> route */
export function parse(path) {
  const s = path.replace(/^#?\/?/, '').split('/').map(x => { try { return decodeURIComponent(x); } catch (e) { return x; } });
  const p = ALIAS[s[0]] || s[0] || 'home';
  switch (p) {
    case 'search': return { p: 'search', q: s.slice(1).join('/') };
    case 'card': return { p: 'card', name: resolveCard(s[1]), ci: slugIndex(s[1]), lang: s[2] || null, print: s[3] || null };
    case 'kw': return { p: 'kw', k: resolveKw(s.slice(1).join('/')) };
    case 'rule': return { p: 'rule', n: s[1] };
    case 'gl': return { p: 'gl', g: resolveGl(s.slice(1).join('/')) };
    case 'x': return { p: 'x', a: resolveId(s[1]), b: resolveId(s[2]) };
    case 'rules': return { p: 'book', ch: s[1] === 'glossar' ? 'glossary' : s[1] || null, focus: s[2] || null };
    case 'topic': return { p: 'topic', id: s[1] };
    case 'topics': return { p: 'topics' };
    case 'deck': return { p: 'deck', id: s[1], tab: { regeln: 'rules', karten: 'cards' }[s[2]] || s[2] || 'rules' };
    case 'settings': return { p: 'settings' };
    case 'keywords': case 'decks': case 'import': return { p };
    default: return { p: 'home' };
  }
}
/** Re-read the route from the address bar. View state listed in `keep` survives when the page itself is the same. */
export function updateRoute(keep) {
  const prev = route; route = parse(here());
  const strip = r => { const o = Object.assign({}, r); keep.forEach(k => delete o[k]); return JSON.stringify(o); };
  if (prev && strip(prev) === strip(route)) keep.forEach(k => { if (prev[k]) route[k] = prev[k]; });
  return route;
}

let onNavigate = () => { };
/** main.js: what to do after the address changed (close popups, render) */
export const setNavigateHandler = f => { onNavigate = f; };
/** go to a path inside the app; replace = no new history entry */
export function go(path, replace) {
  ui.searchTyped = false;
  if (path.startsWith('#')) path = path.slice(1);
  if (!path.startsWith('/')) path = '/' + path;
  if (here() === path) return onNavigate({ same: true });
  history[replace ? 'replaceState' : 'pushState'](null, '', path);
  onNavigate({ scrollTop: true });
}
export function startRouter() {
  if (location.hash.startsWith('#/')) history.replaceState(null, '', location.hash.slice(1));
  // back to a search never jumps forward again
  window.addEventListener('popstate', () => { ui.searchTyped = true; onNavigate({ back: true }); });
}
