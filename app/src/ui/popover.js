/* Popovers: one component, two modes, chosen by input method (not screen width):
   - touch (phones, tablets): a bottom sheet with a scrim (#pop)
   - mouse/trackpad: a floating panel anchored to what was clicked or hovered (#float), like Scryfall's dropdowns –
     below the trigger, flipped above when there's no room, kept inside the window; Escape, a click outside or
     scrolling the page closes it, focus returns to the trigger.
   Quick look (5etools style): a linked keyword, glossary term or rule in any text opens in it – on desktop also on hover. */
import { $, esc } from '../util.js';
import { t } from '../i18n.js';
import { settings } from '../store.js';
import { LANGS, LOCALES } from '../config.js';
import { R, REM, kwName } from '../data.js';
import { kwHref, glHref, xHref, cardHref } from '../links.js';
import { go } from '../router.js';
import { isAbilityWord, section } from '../lib/rules.js';
import { L, ruleHTML, remHTML, kindLabel } from './html.js';

/** quick look for a thing ('kw:Ward', 'gl:Mana Value', 'rule:702.19b'); anchor: the link (desktop: float next to it) */
export function openPop(id, anchor, opts) {
  const [ty, ...rest] = id.split(':'), v = rest.join(':');
  let h = '', open = '';
  if (ty === 'kw') {
    const kw = R.keywords[v], rem = REM[v] || {}, l = settings.lang, local = kwName(v, l);
    h = `<div class="kicker">${kw ? kindLabel(kw) + ' · ' + kw.sec : isAbilityWord(v) ? t('kind.aw') : t('kind.kw')}</div><h3>${esc(v)}${local ? ` <span class="sub">· ${esc(local)}</span>` : ''}</h3>` +
      (rem[l] && l !== 'en' ? remHTML(rem[l], l, 'kw:' + v) : '') + (rem.en ? remHTML(rem.en, 'en', 'kw:' + v) : '') +
      (!(rem.en && rem.en.text) && kw ? ruleHTML(section(kw.sec)[1] || kw.sec) : '') + (!kw && isAbilityWord(v) ? `<p class="hint">${t('aw.noRule')}</p>` : '');
    open = kwHref(v);
  } else if (ty === 'gl') {
    h = `<div class="kicker">${t('glossary')}</div><h3>${esc(v)}</h3><div class="rule" lang="en">${L(R.glossary[v] || '', { self: id }).replace(/\n/g, '<br>')}</div>`;
    open = glHref(v);
  } else if (ty === 'rule') {
    if (!R.rules[v]) return;
    h = `<div class="kicker">${t('rule')}</div>` + ruleHTML(v);
    open = '/rule/' + v;
  } else if (ty === 'card') { return go(cardHref(v)); }
  present(h + `<div class="actions"><a class="btn primary" href="${open}">${t('open')}</a><a class="btn" href="${xHref(id)}">⇄ ${t('compare')}</a></div>`, anchor, Object.assign({ label: v }, opts));
}
/** card language and interface language in one sheet (header button) */
export function openLangPop(anchor) {
  present(`<h3>${t('set.cardLang')}</h3><div class="chips gap-top">${Object.keys(LANGS).map(l => `<button class="chip${l === settings.lang ? ' on' : ''}" data-setlang="${l}">${LANGS[l]}</button>`).join('')}</div>
    <h3 class="gap-top">${t('set.ui')}</h3><div class="chips gap-top">${Object.keys(LOCALES).map(l => `<button class="chip${l === settings.ui ? ' on' : ''}" data-setui="${l}">${LOCALES[l]}</button>`).join('')}</div>
    <p class="hint">${t('pop.langHint')} <a href="/settings">${t('pop.more')}</a></p>`, anchor, { label: t('set.cardLang') });
}
/* ---------- the two modes ---------- */
const FINE = window.matchMedia ? window.matchMedia('(hover: hover) and (pointer: fine)') : { matches: false };
export const floating = () => FINE.matches;
let trigger = null, hoverOpen = false;
const floatEl = () => $('#float');

/** show html in a popover: floating next to the anchor on desktop, else in the bottom sheet.
    opts: {hover: opened by hover (no focus move, closes when the mouse leaves), keep: keep the scroll position (redraw), label} */
export function present(html, anchor, opts = {}) {
  if (!anchor && floatEl() && !floatEl().hidden && trigger) anchor = trigger;        // redraw of an open float
  if (floating() && anchor && anchor.isConnected) return showFloat(html, anchor, opts);
  return show(html, opts);
}
/** bottom sheet */
export function show(html, opts = {}) {
  hideFloat();
  const pc = $('.pop-card'), y = pc.scrollTop;
  pc.innerHTML = html; $('#pop').hidden = false; pc.scrollTop = opts.keep ? y : 0;
  if (opts.label) pc.setAttribute('aria-label', opts.label);
  return pc;
}
function showFloat(html, anchor, opts) {
  $('#pop').hidden = true;
  const f = floatEl(), wasOpen = !f.hidden, y = f.scrollTop;
  f.innerHTML = html; f.hidden = false;
  if (opts.label) f.setAttribute('aria-label', opts.label);
  if (trigger && trigger !== anchor) trigger.removeAttribute('aria-expanded');
  trigger = anchor; hoverOpen = !!opts.hover;
  if (anchor.hasAttribute('aria-haspopup')) anchor.setAttribute('aria-expanded', 'true');
  place(f, anchor);
  f.scrollTop = opts.keep && wasOpen ? y : 0;
  if (!opts.keep) { const cur = f.querySelector('[aria-current="true"]'); if (cur) f.scrollTop = cur.offsetTop - f.clientHeight / 3; }
  if (!opts.hover && !opts.keep) { const first = f.querySelector('[aria-current="true"]') || f.querySelector('a[href],button'); if (first) first.focus({ preventScroll: true }); }
  return f;
}
/** below the anchor (above when there's clearly more room there), inside the window */
function place(f, anchor) {
  const r = anchor.getBoundingClientRect(), vw = document.documentElement.clientWidth, vh = window.innerHeight, gap = 6, m = 8;
  f.style.maxHeight = ''; f.style.top = ''; f.style.bottom = '';
  const w = f.offsetWidth, below = vh - r.bottom - gap - m, above = r.top - gap - m, h = f.scrollHeight;
  const up = h > below && above > below;
  const left = r.left + w <= vw - m ? r.left : r.right - w;            // start at the trigger's left edge, else end at its right edge
  f.style.left = Math.max(m, Math.min(left, vw - w - m)) + 'px';
  if (up) { f.style.bottom = (vh - r.top + gap) + 'px'; f.style.maxHeight = above + 'px'; }
  else { f.style.top = (r.bottom + gap) + 'px'; f.style.maxHeight = below + 'px'; }
  f.dataset.side = up ? 'top' : 'bottom';
}
function hideFloat(refocus) {
  const f = floatEl(); if (!f || f.hidden) return;
  f.hidden = true; f.innerHTML = '';
  if (trigger) { trigger.removeAttribute('aria-expanded'); if (refocus && trigger.isConnected) trigger.focus({ preventScroll: true }); }
  trigger = null; hoverOpen = false;
}
/** after a re-render: a float whose trigger was replaced follows the new element (same data-act / data-t / id), else closes */
export function reanchorFloat() {
  if (!trigger || trigger.isConnected) return;
  const d = trigger.dataset, sel = trigger.id ? '#' + trigger.id : d.act ? `[data-act="${d.act}"]` : d.t ? `[data-t="${CSS.escape(d.t)}"]` : null;
  const next = sel && document.querySelector(sel);
  if (!next) return hideFloat();
  trigger = next; if (next.hasAttribute('aria-haspopup')) next.setAttribute('aria-expanded', 'true');
  place(floatEl(), next);
}
export function closePop(refocus) { $('#pop').hidden = true; hideFloat(refocus); }
export const popOpen = () => !$('#pop').hidden || (floatEl() && !floatEl().hidden);

/* ---------- desktop: hover for quick look, closing, keyboard ---------- */
let hoverT = null, leaveT = null;
function onOver(e) {
  if (!floating()) return;
  const f = floatEl();
  if (f && f.contains(e.target)) { clearTimeout(leaveT); return; }          // inside the float: keep it
  const a = e.target.closest && e.target.closest('a[data-t]');
  if (!a) return;
  clearTimeout(leaveT); clearTimeout(hoverT);
  if (trigger === a) return;
  if (f && !f.hidden && !hoverOpen) return;                                // a clicked (pinned) popover stays until closed
  hoverT = setTimeout(() => { if (a.isConnected && a.matches(':hover')) openPop(a.dataset.t, a, { hover: true }); }, 350);
}
function onOut(e) {
  if (!floating()) return;
  clearTimeout(hoverT);
  const to = e.relatedTarget, f = floatEl();
  if (!hoverOpen || !f || f.hidden) return;
  if (to && (f.contains(to) || to === trigger || (trigger && trigger.contains(to)))) return;
  clearTimeout(leaveT); leaveT = setTimeout(() => { if (hoverOpen) hideFloat(); }, 250);
}
function onKey(e) {
  if (!popOpen()) return;
  if (e.key === 'Escape') { closePop(true); return; }
  const f = floatEl();
  if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && f && !f.hidden) {         // move through the items of a list
    const items = [...f.querySelectorAll('.item, .chip, .btn, .more')]; if (!items.length) return;
    e.preventDefault();
    const i = items.indexOf(document.activeElement);
    items[(i < 0 ? 0 : i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length].focus();
  }
}
export function initPopovers() {
  document.addEventListener('mouseover', onOver);
  document.addEventListener('mouseout', onOut);
  document.addEventListener('keydown', onKey);
  document.addEventListener('pointerdown', e => {                       // a click outside closes the float
    const f = floatEl(); if (!f || f.hidden) return;
    if (f.contains(e.target) || (trigger && trigger.contains(e.target))) return;
    hideFloat();
  }, true);
  window.addEventListener('scroll', () => hideFloat(), { passive: true });
  window.addEventListener('resize', () => hideFloat());
  if (FINE.addEventListener) FINE.addEventListener('change', () => closePop());
}
