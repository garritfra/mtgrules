/* Changing preferences: interface language, card language, theme. Each one saves and re-renders. */
import { prefs, setPref, settings } from './store.js';
import { loadLocale } from './i18n.js';
import { loadLang } from './data.js';
import { route } from './router.js';
import { render, applyTheme } from './render.js';

export async function setUI(l) { setPref('ui', l); await loadLocale(settings.ui); await loadLang(settings.lang); render(); }
export async function setCardLang(l) { setPref('lang', l); await loadLang(settings.lang); if (route.p === 'card') route.lang = null; render(); }
export function setTheme(th) { setPref('theme', th); applyTheme(prefs.theme); render(); }
