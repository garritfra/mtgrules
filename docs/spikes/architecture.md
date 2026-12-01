# Spike: architecture and tests (v3.0.0-spike)

**Goal:** turn the one-file app into a maintainable codebase with tests that prove every feature still works –
without changing what users see, and without a framework.

## How it was done

1. **Tests first, against the old code.** 44 end-to-end tests (Playwright, phone + 6 on desktop) for every feature:
   home, search (typing, keyboard, auto-jump, languages, typos), card pages, keyword/rule/glossary/book/topic pages,
   interactions (ranking, filters, picker), decks (import, rename, copy, delete), settings, old links, offline.
   Scryfall is replayed from recordings, so the tests are fast and deterministic. 42 of 43 passed on the old code;
   the failing one was a real bug (below).
2. **Then the refactor**, until the same tests passed unchanged.
3. **Unit tests** replace `build/test*.js` and `build/check_*.js`, plus ESLint.

## Before → after

| | before | after |
|---|---|---|
| app code | `app.js` 1,361 lines / 105 KB in one file, + `logic.js`, `concepts.js` | 38 modules, largest 209 lines (`lib/rules.js`) |
| structure | global variables shared by everything | `store` / `data` / `router` own their state; pages are modules with a 5-part contract |
| shipped JS | 3 files, 131 KB unminified | 1 bundle, 80 KB minified (+ source map) |
| tests | 2 scripts printing PASS/FAIL, no browser tests | 43 unit tests + 50 browser tests, ESLint; CI runs all three |
| duplicated code | slugs and card-of-the-day hash copied into the Worker | Worker imports them from `app/src/lib` |
| first visit (throttled phone, median of 8) | hero 1.04 s, rules 1.95 s, keyword page 1.88 s | 1.08 s, 2.13 s, 1.64 s – about the same |

Unbundled modules were tried first: ~1 s slower on a throttled phone (40 requests) and sometimes stalled, so the
source stays modules and esbuild bundles them at build time (`build/bundle.mjs`; the only build dependency).

## Bugs the tests found (fixed here)

1. **Typing into the search field could lose characters** while the card data was still loading: the background
   re-render reset the field to the last results. Very likely the "skips a character on my phone" report.
2. **Renaming a deck right after importing it**: the background sync re-rendered the page and threw away what you typed.
   Renders now wait while a field on the page has focus.
3. **Japanese and Chinese keyword names with two characters (飛行 = Flying) were never linked** – the minimum length
   for names was meant for Latin script.
4. **Offline, rule pages like `/rule/702.19b` didn't open** – the service worker took `.19b` for a file extension.

## For review

- Preview: https://spike-architecture-mtgrules.garritfranke-cloudflare.workers.dev – should look and behave exactly like the live site.
- `docs/ARCHITECTURE.md` – how the pieces fit, how to add a page.
- Development now needs `npm install` (esbuild, Playwright, ESLint – dev tools only, nothing ships but the bundle).
- Cloudflare's build installs esbuild and runs the unit tests before deploying.

## Not done

- **Python data pipeline** (`build/*.py`) is unchanged – it isn't part of this refactor and has no tests of its own
  beyond the data checks in the unit tests.
- **CSS** stays one file (474 lines, already organised in token layers by the design-system spike).
- **The Worker's own logic** (`worker/index.js`, share images) is covered by the existing description tests only.
