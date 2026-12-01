/* Keywords A–Z: abilities, actions, ability words. */
import { t } from '../i18n.js';
import { R, ABILITY_WORDS } from '../data.js';
import { renderKeep } from '../render.js';
import { kwRow } from '../ui/html.js';

function render(route) {
  const f = route.kf || 'ability';
  const list = f === 'aw' ? ABILITY_WORDS.slice().sort() : Object.keys(R.keywords).filter(k => R.keywords[k].kind === f).sort();
  const tab = (v, k) => `<button data-act="kf" data-v="${v}" class="${f === v ? 'on' : ''}">${t(k)}</button>`;
  return `<h1>${t('keywords')}</h1><div class="seg">${tab('ability', 'kw.abilities')}${tab('action', 'kw.actions')}${tab('aw', 'kw.aw')}</div>
    <div class="list">${list.map(k => kwRow(k)).join('')}</div>`;
}
export default {
  render, needsCards: true, keep: ['kf'],
  actions: { kf: (el, e, route) => { route.kf = el.dataset.v; renderKeep(); } },
};
