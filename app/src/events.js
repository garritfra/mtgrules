/* One listener per event type for the whole app (event delegation). Clicks on:
   - links inside the app -> router (no page load)
   - [data-t] inline links in official text -> quick look
   - [data-act] buttons -> the current page's actions, then the app-wide ones below
   input / change events go to the current page's onInput / onChange. */
import { $, toast } from './util.js';
import { t } from './i18n.js';
import { route, go } from './router.js';
import { currentPage, resumeDeferred } from './render.js';
import { openPop, openLangPop, closePop, initPopovers } from './ui/popover.js';
import { jumpTo } from './pages/rules.js';
import { setCardLang, setUI } from './prefs.js';
import { COPY_ACTIONS, initCopyMenu } from './ui/copymenu.js';

/** share the page: the system share sheet, else copy the link */
async function share() {
  const link = location.href, h1 = $('h1'), title = h1 ? h1.textContent.trim() : t('app');
  try { if (navigator.share) { await navigator.share({ title, url: link }); return; } } catch (e) { if (e.name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(link); toast(t('linkCopied')); } catch (e) { toast(link, 6000); }
}
const ACTIONS = { share, ...COPY_ACTIONS };

const internal = (a, e) => {
  const href = a.tagName === 'A' ? a.getAttribute('href') : null;
  return href && href.startsWith('/') && !href.startsWith('//') && !a.target && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && !/\.[a-z0-9]+$/i.test(href) ? href : null;
};

function onClick(e) {
  const a = e.target.closest('a,button,.pop-scrim'); if (!a) return;
  if (a.classList.contains('pop-scrim')) return closePop();
  const d = a.dataset, page = currentPage();
  if (d.t) { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); return openPop(d.t, a); }   // with a modifier: the page in a new tab
  const act = d.act && ((page.actions || {})[d.act] || ACTIONS[d.act]);
  if (act) return act(a, e, route);
  const href = internal(a, e);
  if (href) { e.preventDefault(); return go(href, !!d.replace); }
  if (a.id === 'back') return history.length > 1 ? history.back() : go('/');
  if (a.id === 'langBtn') return openLangPop(a);
  if (d.setlang) { closePop(); return setCardLang(d.setlang); }
  if (d.setui) { closePop(); return setUI(d.setui); }
  if (d.jump) { const det = a.closest('details'); if (det) det.open = false; return jumpTo(d.jump); }
  if (page.onClick) page.onClick(a, e, route);
}

export function initEvents() {
  document.addEventListener('click', onClick);
  initCopyMenu();
  initPopovers();
  document.addEventListener('input', e => { const p = currentPage(); if (p.onInput) p.onInput(e, route); });
  document.addEventListener('change', e => { const p = currentPage(); if (p.onChange) p.onChange(e, route); });
  document.addEventListener('focusout', () => setTimeout(resumeDeferred, 0));   // background updates that waited for a field
}
