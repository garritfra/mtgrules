/* Quick look (5etools style): tapping a linked keyword, glossary term or rule in any text opens it in a sheet. */
import { $, esc } from '../util.js';
import { t } from '../i18n.js';
import { settings } from '../store.js';
import { LANGS, LOCALES } from '../config.js';
import { R, REM, kwName } from '../data.js';
import { kwHref, glHref, xHref, cardHref } from '../links.js';
import { go } from '../router.js';
import { isAbilityWord, section } from '../lib/rules.js';
import { L, ruleHTML, remHTML, kindLabel } from './html.js';

export function openPop(id) {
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
  show(h + `<div class="actions"><a class="btn primary" href="${open}">${t('open')}</a><a class="btn" href="${xHref(id)}">⇄ ${t('compare')}</a></div>`);
}
/** card language and interface language in one sheet (header button) */
export function openLangPop() {
  show(`<h3>${t('set.cardLang')}</h3><div class="chips gap-top">${Object.keys(LANGS).map(l => `<button class="chip${l === settings.lang ? ' on' : ''}" data-setlang="${l}">${LANGS[l]}</button>`).join('')}</div>
    <h3 class="gap-top">${t('set.ui')}</h3><div class="chips gap-top">${Object.keys(LOCALES).map(l => `<button class="chip${l === settings.ui ? ' on' : ''}" data-setui="${l}">${LOCALES[l]}</button>`).join('')}</div>
    <p class="hint">${t('pop.langHint')} <a href="/settings">${t('pop.more')}</a></p>`);
}
export function show(html) { const pc = $('.pop-card'); pc.innerHTML = html; $('#pop').hidden = false; pc.scrollTop = 0; }
export function closePop() { $('#pop').hidden = true; }
