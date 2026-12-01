/* Small DOM and string helpers. */
export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];
export const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const enc = encodeURIComponent;
export const sleep = ms => new Promise(r => setTimeout(r, ms));
export const tick = () => new Promise(r => setTimeout(r, 0));    // let the browser breathe between big chunks of work
export async function loadJSON(u) { const r = await fetch(u); if (!r.ok) throw new Error(u + ' ' + r.status); return r.json(); }
export const today = () => new Date().toISOString().slice(0, 10);
export const online = () => navigator.onLine;

let toastT;
export function toast(m, ms = 2200) {
  const el = $('#toast'); if (!el) return;
  el.textContent = m; el.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => el.hidden = true, ms);
}
