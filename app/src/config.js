/* Constants: version, links, languages. */
export const VERSION = '3.0.0-spike';
export const API = 'https://api.scryfall.com';
export const REPO = 'https://github.com/garritfra/mtgrules';
export const COFFEE = 'https://buymeacoffee.com/garrit';
export const AUTHOR = { name: 'Garrit Franke', url: 'https://garrit.xyz' };
/* Link scheme for generated links. 'slug' = /card/lava-axe, 'name' = /card/Lava%20Axe (v0.3 and older).
   Both forms are always understood, so switching never breaks shared links. */
export const LINKS = 'slug';
/* interface languages: add locales/<code>.json and one entry here */
export const LOCALES = { en: 'English', de: 'Deutsch' };
/* card languages (Scryfall) */
export const LANGS = { en: 'English', de: 'Deutsch', fr: 'Français', it: 'Italiano', es: 'Español', pt: 'Português', ja: '日本語', ko: '한국어', ru: 'Русский', zhs: '简体中文', zht: '繁體中文' };
export const SHORT = { en: 'EN', de: 'DE', fr: 'FR', it: 'IT', es: 'ES', pt: 'PT', ja: 'JA', ko: 'KO', ru: 'RU', zhs: '简', zht: '繁' };
