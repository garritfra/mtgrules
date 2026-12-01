/* Settings: languages, theme, search languages, statistics opt-out, storage, feedback and support. */
import { esc, toast } from '../util.js';
import { t, num } from '../i18n.js';
import { prefs, settings, cache, detectUI, detectCard, savePrefs, clearCache, statsOn, setStats } from '../store.js';
import { LOCALES, LANGS, VERSION } from '../config.js';
import { R, IDX, loadLang } from '../data.js';
import { render as renderPage } from '../render.js';
import { coffeeBtn, feedbackURL, authorLink } from '../ui/html.js';
import { setTheme, setUI, setCardLang } from '../prefs.js';

function render() {
  const kb = Math.round(JSON.stringify(localStorage).length / 1024);
  const autoUI = LOCALES[detectUI()], autoCard = LANGS[prefs.ui && LANGS[prefs.ui] ? prefs.ui : detectCard()];
  const radio = (name, val, label, on) => `<label class="opt"><input type="radio" name="${name}" value="${val}" ${on ? 'checked' : ''}> ${label}</label>`;
  return `<h1>${t('settings')}</h1>
    <h2>${t('set.ui')}</h2><div class="list">${radio('ui', '', esc(t('set.uiAuto', { lang: autoUI })), !prefs.ui)}${Object.keys(LOCALES).map(l => radio('ui', l, esc(LOCALES[l]), prefs.ui === l)).join('')}</div>
    <h2>${t('set.theme')}</h2><div class="seg">${['', 'dark', 'light'].map(v => `<button data-act="theme" data-v="${v}" class="${(prefs.theme || '') === v ? 'on' : ''}">${t('set.theme.' + (v || 'auto'))}</button>`).join('')}</div>
    <h2>${t('set.cardLang')}</h2><select class="field" name="lang"><option value="">${esc(t('set.cardAuto', { lang: autoCard }))}</option>${Object.keys(LANGS).map(l => `<option value="${l}"${prefs.lang === l ? ' selected' : ''}>${esc(LANGS[l])}</option>`).join('')}</select>
    <h2>${t('set.search')}</h2><div class="list">${Object.keys(LANGS).filter(l => l !== 'en').map(l => `<label class="opt"><input type="checkbox" name="sl" value="${l}" ${settings.search.includes(l) ? 'checked' : ''}> ${LANGS[l]}</label>`).join('')}</div>
    <p class="hint">${t('set.searchHint')}</p>
    <h2>${t('set.stats')}</h2><div class="list"><label class="opt"><input type="checkbox" name="stats" ${statsOn() ? 'checked' : ''}> ${t('set.statsOn')}</label></div>
    <p class="hint">${t('set.statsHint')}</p>
    <h2>${t('set.storage')}</h2><p class="hint">${t('set.stored', { n: num(Object.keys(cache).length), kb: num(kb) })}</p><button class="btn block" data-act="clearcache">${t('set.clear')}</button>
    <h2>${t('feedback.title')}</h2><div class="support"><p>${t('feedback.text')}</p><a class="btn" href="${esc(feedbackURL())}" target="_blank" rel="noopener">✎ ${t('feedback')}</a></div>
    <h2>${t('coffee.title')}</h2><div class="support"><p>${t('coffee.home')}</p>${coffeeBtn()}</div>
    <p class="foot">${t('foot.by', { author: authorLink() })}.<br>${t('set.foot', { v: VERSION, date: esc(R.effective), n: num(IDX.cards.length) })}</p>`;
}

export default {
  render, needsCards: true,
  actions: {
    theme: el => setTheme(el.dataset.v),
    clearcache: () => { clearCache(); toast(t('set.cleared')); renderPage(); },
  },
  onChange(e) {
    const el = e.target;
    if (el.name === 'ui') setUI(el.value);
    if (el.name === 'lang') setCardLang(el.value);
    if (el.name === 'stats') setStats(el.checked);
    if (el.name === 'sl') { prefs.search = [...document.querySelectorAll('input[name=sl]:checked')].map(x => x.value); savePrefs(); settings.search.forEach(loadLang); }
  },
};
