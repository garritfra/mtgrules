# Architecture

Rulebook is a static PWA: plain JavaScript (ES modules, no framework), served by Cloudflare as static files with a
small Worker in front that only adds page metadata. All rules logic runs in the browser and works offline.

```
app/src/                       the app (bundled into app/app.js by build/bundle.mjs)
  main.js                      start-up: load data, wire events, register the service worker
  config.js                    version, links, languages
  store.js                     everything in localStorage: preferences, decks, card cache, recent pages
  i18n.js                      t('key') – interface text from locales/<lang>.json
  data.js                      loads the rulebook (at start) and the card index (on first need); live bindings R, REM, IDX …
  model.js                     questions about the data: keyword/rule/topic search, typo suggestions, "things" for interactions
  links.js                     URLs <-> names (slugs), canonical paths
  router.js                    path -> route, go(), history
  render.js                    draws the current page; scheduleRender() for async updates (with a loop guard)
  events.js                    one delegated listener per event type -> the current page's actions
  prefs.js                     changing language / card language / theme
  scryfall.js                  card text, prints and rulings from the Scryfall API (cached)
  edhrec.js                    similar cards from EDHREC's card JSON (on a tap, kept with the cached card)
  cotd.js, recent.js           card of the day, recently opened pages
  agent.js                     WebMCP tools for AI agents in the browser (search, card, rule, keyword, interaction, open page)
  services/decks.js            importing decks, keeping their cards available offline
  ui/                          html.js (shared HTML blocks – cardRow is THE card row of every list), popover.js (quick look), searchbox.js (header search)
  thumbs.js                    card thumbnails for list rows: loaded in batches as rows scroll into view, swapped in place
  pages/                       one module per page, registered in pages/index.js
  lib/                         pure logic, no DOM: rules ranking, inline linker, search/slugs, deck lists, concepts, card of the day,
                               rulematch.js + xrank.js (card × card: matching rulings, ranking rules from both card texts)
  workers/cards.js             parses and normalises the 35k card names off the main thread
worker/                        Cloudflare Worker: titles, descriptions, share images, sitemap index (pages, every rule, every card),
                               server-rendered body for card pages (Oracle text, keyword rules, official rulings) and rule pages
                               (full text, subrules) – ssr.js; imports app/src/lib for slugs, card of the day
tests/unit/                    node:test against the real data (lib/, translations, design tokens, Worker, service worker)
tests/eval/                    npm run eval: how useful the compare page is, in numbers (docs/spikes/compare.md)
tests/e2e/                     Playwright: every feature in Chromium, Scryfall answers replayed from tests/e2e/scryfall/
```

## Rules of the road

- **One component per thing.** A card in a list is always `cardRow` (ui/html.js): thumbnail, name in the card
  language, type, mana cost – options for deck counts and ⇄ compare. A page that needs a card row extends it instead of
  writing its own; `tests/e2e/thumbs.spec.js` fails if a card row without a thumbnail slot appears.
- **Dependencies point inward.** `lib/` imports nothing from the app. Pages import from `ui/`, `model`, `data`, `links`,
  `router`, `render`; nothing imports a page except `pages/index.js` (and `render.js` through it).
- **Modules declare, `main.js` wires.** No module registers listeners or loads data when it's imported (except
  `render.js` watching the desktop breakpoint; `store.js` reads localStorage). Event listeners, data loading and callbacks between modules are set up in `main.js`, so
  import cycles (router ↔ render ↔ pages) never matter.
- **State has one owner.** `store.js` owns what's persisted, `data.js` owns loaded data, `router.js` owns the route.
  Others read the exported live bindings and change them only through the owner's functions.
- **HTML is strings, escaped.** Pages return HTML; every value goes through `esc()`. `render()` swaps `#view`.
- **Background updates never fight the user.** `scheduleRender()` coalesces, and waits while a field on the page has
  focus; the search field is never written while it has focus.
- **Official text only.** Code never writes rules explanations (see README).

## A page

```js
// app/src/pages/example.js
export default {
  render(route) { return `<h1>…</h1>`; },        // required: the page as HTML (the footer is added for you)
  after(route) { },                               // after it's in the document: focus, auto-jump …
  needsCards: true,                               // wait for the card index (35k cards) – or route => bool
  keep: ['more'],                                 // view state on the route that survives re-renders
  actions: { more: (el, event, route) => { } },   // <button data-act="more">
  onInput(event, route) { }, onChange(event, route) { }, onClick(el, event, route) { },
};
```
Register it in `pages/index.js` and add the route in `router.js` `parse()`.

## Build

- `node build/bundle.mjs` – esbuild bundles `src/main.js` -> `app/app.js` and `src/workers/cards.js` -> `app/cards-worker.js`
  (minified, with source maps). Build output, not in git. One request instead of ~40 on a first visit.
- `node build/sw_version.js --write` – service-worker cache version (hash of everything the app ships) and the offline list.
- Cloudflare runs both plus the unit tests before every deploy (`wrangler.jsonc` → `build.command`).

## Tests

- `npm test` – unit tests, a few seconds. Real data, no mocks.
- `npm run test:e2e` – Playwright, phone-sized Chromium plus a desktop subset (`@desktop`). The app is served by
  `tests/serve.mjs` like Cloudflare serves it; Scryfall requests are answered from recordings (a missing recording
  fails the test – run it with `RECORD=1` once). The date is fixed, uncaught page errors fail a test.
  On systems where Playwright can't install a browser: `CHROME=/path/to/chrome npm run test:e2e`.
- CI runs lint, unit and e2e on every push; failing e2e runs upload traces.
