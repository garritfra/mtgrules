/* All pages, by route name (see router.js parse()). A page module exports:
     render(route) -> html          the page (the footer is added by render.js)
     after(route)                   optional: after the html is in the document (focus, auto-jump …)
     needsCards: bool | route=>bool optional: wait for the card index before rendering
     keep: [keys]                   optional: view state on the route that survives re-renders (show more, filters …)
     actions: {name: (el, event)}   optional: handlers for data-act="name" buttons on the page
     onInput / onChange (event)     optional: input/change events from fields on the page */
import home from './home.js';
import search from './search.js';
import card from './card.js';
import keyword from './keyword.js';
import { rule, glossary, book } from './rules.js';
import keywords from './keywords.js';
import { topic, topics } from './topics.js';
import interaction from './interaction.js';
import { decks, deck, importPage } from './decks.js';
import settings from './settings.js';

export const PAGES = { home, search, card, kw: keyword, rule, gl: glossary, book, keywords, topic, topics, x: interaction, decks, deck, import: importPage, settings };
/* breadcrumb next to the logo */
export const CRUMB = { topic: 'crumb.topic', topics: 'crumb.topics', search: 'crumb.search', card: 'crumb.card', kw: 'crumb.kw', rule: 'crumb.rule', gl: 'crumb.gl', x: 'crumb.x', book: 'crumb.book', keywords: 'crumb.keywords', decks: 'crumb.decks', deck: 'crumb.deck', import: 'crumb.import', settings: 'crumb.settings' };
