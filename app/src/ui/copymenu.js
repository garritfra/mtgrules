/* "Copy" split button on content pages (like docs.n8n.io) – the menu is a dropdown with a mouse, a bottom sheet on touch: copy the page as Markdown for an AI chat, view it as
   Markdown (/<page>.md, served by the Worker), open it in ChatGPT or Claude, or go to llms.txt for agents.
   The Markdown is built in the app from the page's own data (works offline) – the .md URL says the same. */
import { $, esc, toast } from '../util.js';
import { t } from '../i18n.js';
import { route } from '../router.js';
import { routeData } from '../pagedata.js';
import { pageMd } from '../lib/markdown.js';
import { floating, show, closePop } from './popover.js';

const ICON = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg>';
const mdUrl = () => location.origin + location.pathname.replace(/\/+$/, '') + '.md';
const ask = base => base + encodeURIComponent(t('copy.prompt', { url: mdUrl() }));
const row = (title, sub, attrs) => `<${attrs.href ? 'a' : 'button'} class="mi" role="menuitem" ${Object.entries(attrs).map(([k, v]) => `${k}="${esc(v)}"`).join(' ')}><span class="t">${title}${attrs.href ? ' ↗' : ''}</span><span class="s">${sub}</span></${attrs.href ? 'a' : 'button'}>`;

/** the split button + its menu (links are built when the menu opens, from the current address) */
export const copyMenu = () => `<div class="copymenu"><button class="btn" data-act="copymd">${ICON}${t('copy.btn')}</button><button class="btn more-btn" data-act="copymenu" aria-haspopup="menu" aria-expanded="false" aria-label="${esc(t('copy.more'))}"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button><div class="menu" role="menu" hidden></div></div>`;

function menuHTML() {
  const out = { target: '_blank', rel: 'noopener' };
  return row(t('copy.page'), t('copy.pageSub'), { 'data-act': 'copymd' }) +
    row(t('copy.view'), t('copy.viewSub'), { href: mdUrl(), ...out }) +
    '<hr>' +
    row(t('copy.gpt'), t('copy.gptSub'), { href: ask('https://chatgpt.com/?q='), ...out }) +
    row(t('copy.claude'), t('copy.claudeSub'), { href: ask('https://claude.ai/new?q='), ...out }) +
    '<hr>' +
    row(t('copy.agents'), t('copy.agentsSub'), { href: '/llms.txt', ...out });
}

export function closeCopyMenu() {
  const m = $('.copymenu .menu'); if (!m || m.hidden) return;
  m.hidden = true; $('.copymenu .more-btn').setAttribute('aria-expanded', 'false');
}
function toggle(btn) {
  if (!floating()) return show(`<h3>${t('copy.more')}</h3><div class="menu-list gap-top" role="menu">${menuHTML()}</div>`, { label: t('copy.more') });   // touch: a bottom sheet
  const m = btn.parentElement.querySelector('.menu');
  if (!m.hidden) return closeCopyMenu();
  m.innerHTML = menuHTML(); m.hidden = false; btn.setAttribute('aria-expanded', 'true');
  m.querySelector('.mi').focus();
}

/** copy the current page as Markdown. The text is built asynchronously (card text may still be loading), so it goes
    to the clipboard as a promise where the browser supports that (Safari needs the write inside the tap). */
async function copy() {
  closeCopyMenu(); if (document.querySelector('#pop .menu-list')) closePop();
  const text = routeData(route).then(d => { if (!d) throw new Error('no page data'); return pageMd(d); });
  try {
    if (window.ClipboardItem && navigator.clipboard.write) await navigator.clipboard.write([new ClipboardItem({ 'text/plain': text.then(s => new Blob([s], { type: 'text/plain' })) })]);
    else await navigator.clipboard.writeText(await text);
    toast(t('copy.done'));
  } catch (e) {
    try { await navigator.clipboard.writeText(await text); toast(t('copy.done')); } catch (e2) { toast(t('copy.fail')); }
  }
}

export const COPY_ACTIONS = { copymd: () => copy(), copymenu: el => toggle(el) };
/** clicks outside / Escape close the menu */
export function initCopyMenu() {
  document.addEventListener('click', e => { if (!e.target.closest('.copymenu')) closeCopyMenu(); }, true);
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeCopyMenu(); });
}
