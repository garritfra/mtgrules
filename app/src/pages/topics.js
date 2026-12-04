/* Rules topics (concepts): which rules a card touches beyond its keywords – mana, costs, ability types … */
import { esc } from '../util.js';
import { t } from '../i18n.js';
import { R } from '../data.js';
import { topicHref } from '../links.js';
import { CG, cName } from '../model.js';
import { pushRecent } from '../recent.js';
import { ruleHTML, topicRow } from '../ui/html.js';
import * as C from '../lib/concepts.js';
import { subtree } from '../lib/rules.js';
import { copyMenu } from '../ui/copymenu.js';

export const topic = {
  render(route) {
    const c = C.get(route.id); if (!c) return `<p class="empty">${t('s.noneShort')}</p>`;
    pushRecent(topicHref(c.id));
    const body = c.rules.map(n => /^\d{3}$/.test(n)
      ? `<details class="box"><summary>${n}. ${esc(R.rules[n])}</summary><div class="in">${subtree(n).filter(x => x !== n).slice(0, 80).map(x => ruleHTML(x)).join('')}</div></details>`
      : ruleHTML(n)).join('');
    const rel = [...new Set(C.list().filter(o => o.id !== c.id && o.rules.some(n => c.rules.includes(n))).map(o => o.id))];
    return `<div class="kicker">${t('kind.topic')} · ${t('cg.' + c.g)}</div><h1>${esc(cName(c.id))}</h1>
      <div class="actions"><button class="btn" data-act="share">${t('share')}</button>${copyMenu()}</div>
      <h2>${t('crTitle')} <span class="binding">· ${t('binding')}</span></h2>${body}` +
      (rel.length ? `<h2>${t('topic.related')}</h2><div class="chips">${rel.map(id => `<a class="chip" href="${topicHref(id)}">${esc(cName(id))}</a>`).join('')}</div>` : '') +
      `<p class="note">${t('topic.note')}</p>`;
  },
};
export const topics = {
  render: () => `<h1>${t('topics.title')}</h1><p class="sub">${t('topics.sub')}</p>` +
    CG.map(g => `<h2>${t('cg.' + g)}</h2><div class="list">${C.list().filter(c => c.g === g).map(c => topicRow(c.id)).join('')}</div>`).join(''),
};
