/* The header search field: results while typing, keyboard navigation (↑/↓ Enter Esc), "/" to focus from anywhere.
   The field itself is never touched by a render while typing (ui.typing), and results are drawn at most once per
   animation frame, after the browser has drawn the typed character. */
import { $, enc } from '../util.js';
import { loadSearchLangs } from '../data.js';
import { route } from '../router.js';
import { ui } from '../state.js';
import { render } from '../render.js';

let qTimer = 0;
function onType() {
  loadSearchLangs(); ui.searchTyped = true; ui.sel = -1;
  if (qTimer) return;
  qTimer = setTimeout(() => requestAnimationFrame(() => {
    qTimer = 0;
    const q = $('#q').value;
    ui.typing = true;
    if (!q.trim()) { if (route.p === 'search') history.back(); ui.typing = false; return; }
    const h = '/search/' + enc(q);
    if (route.p !== 'search') history.pushState(null, '', h); else history.replaceState(null, '', h);
    render(); ui.typing = false;
  }), 60);
}

/* keyboard: ↑/↓ moves through the results while the cursor stays in the field, Enter opens, Esc leaves */
function resultItems() {
  const root = route.p === 'x' && $('#pickres') ? $('#pickres') : $('#view');
  return [...root.querySelectorAll('a.btn.primary.block, a.item, button.item, button.more')].filter(el => el.offsetParent !== null && !el.classList.contains('ext'));
}
function markSel(list) {
  list.forEach((el, i) => el.classList.toggle('ksel', i === ui.sel));
  const el = list[ui.sel]; if (!el) return;          // keep it visible below the sticky header
  const r = el.getBoundingClientRect(), top = $('#bar').offsetHeight + 8;
  if (r.top < top) window.scrollBy(0, r.top - top);
  else if (r.bottom > innerHeight - 8) window.scrollBy(0, r.bottom - innerHeight + 8);
}
export function resultKeys(e) {
  const list = resultItems();
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    if (!list.length) return;
    e.preventDefault();
    ui.sel = e.key === 'ArrowDown' ? Math.min(ui.sel + 1, list.length - 1) : Math.max(ui.sel - 1, -1);
    if (ui.sel === -1) window.scrollTo(0, 0);
    markSel(list);
  } else if (e.key === 'Enter') {
    e.preventDefault();
    const el = list[ui.sel >= 0 ? ui.sel : 0];
    ui.sel = -1;
    if (el) { e.target.blur(); el.click(); }
  } else if (e.key === 'Escape') {
    if (ui.sel >= 0) { ui.sel = -1; markSel(list); } else e.target.blur();
  }
}

export function initSearchBox() {
  const q = $('#q');
  q.addEventListener('focus', loadSearchLangs);
  q.addEventListener('input', onType);
  q.addEventListener('keydown', resultKeys);
  document.addEventListener('keydown', e => {
    if (e.target.id === 'pickq') return resultKeys(e);     // the interaction picker works the same way
    // '/' focuses the search from anywhere (like Scryfall/GitHub)
    if (e.key === '/' && !/INPUT|TEXTAREA/.test(document.activeElement.tagName)) { e.preventDefault(); const f = $('#hq') || q; f.focus(); f.select(); }
  });
  document.addEventListener('input', e => {
    if (e.target.id !== 'hq') return;      // home: hand over to the header search (hidden on home) and keep typing there
    const v = e.target.value; document.body.classList.remove('home');
    q.value = v; q.focus(); q.setSelectionRange(v.length, v.length); q.dispatchEvent(new Event('input'));
  });
}
