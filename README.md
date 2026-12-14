<div align="center">

# § Rulebook

**The rules database for Magic: The Gathering – every card linked to the rules it touches.**

[**Open the app → mtg.slashdev.space**](https://mtg.slashdev.space)

Made by [Garrit Franke](https://garrit.xyz)

[![CI](https://github.com/garritfra/mtgrules/actions/workflows/ci.yml/badge.svg)](https://github.com/garritfra/mtgrules/actions/workflows/ci.yml)
[![Data refresh](https://github.com/garritfra/mtgrules/actions/workflows/data-refresh.yml/badge.svg)](https://github.com/garritfra/mtgrules/actions/workflows/data-refresh.yml)
[![License: AGPL v3](https://img.shields.io/badge/license-AGPL--3.0-blue.svg)](LICENSE)
![PWA · offline](https://img.shields.io/badge/PWA-works%20offline-e7b04b)
![No account, no cookies](https://img.shields.io/badge/no%20account-no%20cookies-6cc08b)
[![Buy me a coffee](https://img.shields.io/badge/buy%20me%20a%20coffee-ffdd00?logo=buymeacoffee&logoColor=000)](https://buymeacoffee.com/garrit)

<img src="docs/screenshots/hero.png" alt="Rulebook on a phone: a card with its rules, a Japanese card, a card × card interaction, and the Ward keyword in ten languages" width="100%">

</div>

> *"My creature with deathtouch and double strike attacks an indestructible blocker – what happens?"*
> Today that means: Scryfall for the card, then digging through 300 pages of Comprehensive Rules.
> Rulebook puts the official rules for your cards one tap away – at the table, offline, in your language.

Scryfall is a database of cards. Rulebook is a database of *rules*, correlated with cards: open a card and see the
Comprehensive Rules for its keywords, card types, mana abilities and costs; put two cards side by side and get the rules
that are possibly relevant to their interaction. Every keyword, glossary term and rule number in any text is a link.

## Features

- **Cards in 11 languages.** Search card names in any language, flip a card between its printed translation and the binding Oracle text.
- **Keywords with official reminder text** in up to 10 languages, harvested from printed cards.
- **The full Comprehensive Rules and glossary**, readable chapter by chapter, linked throughout.
- **Interactions:** card × card, card × keyword, keyword × rule or topic, ranked with the reason for each rule. Two cards
  side by side (images, texts with the shared wording marked; ⇄ from a card's similar cards) get the official rulings that speak to both first, with the matching wording marked – measured, not guessed: `npm run eval`.
- **Topics:** mana, costs, ability types, actions, card types, Commander – rules grouped by what cards do.
- **Similar cards:** on a card, one tap loads [EDHREC](https://edhrec.com)'s list of cards Commander players see as alternatives; kept for offline use.
- **Similar cards:** on a card, one tap loads [EDHREC](https://edhrec.com)'s list of cards Commander players see as alternatives; kept for offline use.
- **Decks:** paste a decklist (Archidekt, Moxfield, Arena, plain names) and get every keyword and topic in the deck.
- **Works offline** after the first visit (PWA, installable). No account, no backend, no cookies – just cookieless, self-hosted [Plausible](https://plausible.io) page counts, which you can switch off in Settings.
- **Fast:** the whole card index (35,000 cards) and all 3,000+ rules live on your device; search is instant.
- **Shareable links** for every card, keyword, rule and interaction – e.g. [`/x/kw:deathtouch/kw:indestructible`](https://mtg.slashdev.space/x/kw:deathtouch/kw:indestructible).

**Try:** [Questing Beast](https://mtg.slashdev.space/card/questing-beast) ·
[Sol Ring × Arcane Signet](https://mtg.slashdev.space/x/card:sol-ring/card:arcane-signet) ·
[Ward in 10 languages](https://mtg.slashdev.space/kw/ward) ·
[the full rulebook](https://mtg.slashdev.space/rules) ·
[topics like mana and costs](https://mtg.slashdev.space/topics)

Rulebook never explains anything in its own words. It shows only official text – the Comprehensive Rules,
Oracle text, printed reminder text and rulings – and never claims an outcome. Rankings are pointers, not rulings.

## For AI agents

Rulebook is built to be used by AI agents too ([Lighthouse "Agentic Browsing"](https://developer.chrome.com/docs/lighthouse/agentic-browsing/scoring): all checks pass):

- [`/llms.txt`](https://mtg.slashdev.space/llms.txt) – what the site is, its URL scheme and data files; also served as an agent skill at `/skill.md`
- [`/.well-known/ard.json`](https://mtg.slashdev.space/.well-known/ard.json) – Agentic Resource Discovery manifest
- **WebMCP tools** (`app/src/agent.js`) in browsers that support [WebMCP](https://developer.chrome.com/docs/ai/webmcp): `search_rulebook`, `get_card`, `get_rule`, `get_keyword`, `find_interaction` (read-only, official text as JSON) and `open_page`

## Project layout

```
app/                 the PWA – deployed as static files by Cloudflare (no framework)
  index.html           the shell; loads app.js
  src/                 the app as ES modules – see docs/ARCHITECTURE.md
    main.js              start-up and wiring
    pages/               one module per page (home, search, card, keyword, rules, interaction, decks …)
    ui/                  shared HTML blocks, quick-look popover, search box
    lib/                 pure logic without DOM (rules, linker, search, decks, concepts) – shared with the Worker and the tests
  app.js               bundle of src/ (build output, not in git: node build/bundle.mjs)
  sw.js                service worker (offline cache; version = hash of the app's files)
  locales/             interface translations (en, de)
  data/                generated data – do not edit by hand (except concepts.json)
build/               data pipeline and build
  fetch_sources.py     downloads Scryfall bulk data and the current Comprehensive Rules
  parse_cr.py          Comprehensive Rules TXT -> data/rules.json
  build_data.py        Scryfall bulk -> data/cards.json, names-<lang>.json, reminders.json
  symbols.py, build_seo.py   mana symbols, the Worker's page data
  bundle.mjs           app/src -> app/app.js (esbuild)
  sw_version.js        service-worker cache version and offline file list
  rebuild.sh           all of the above + every test
tests/
  unit/                node:test – rules ranking, linker, search, decks, concepts, translations, design tokens, Worker
  e2e/                 Playwright – every feature in a real browser (Scryfall and EDHREC answers recorded in e2e/scryfall/)
docs/                ARCHITECTURE.md, DESIGN.md, I18N.md, CONCEPTS.md, spikes/
worker/              Cloudflare Worker: page titles/descriptions for search engines, share images, sitemap
wrangler.jsonc       Cloudflare config (assets = app/, worker routes, build + checks)
```

## Development

Requirements: Node 20+ (Python 3.10+ only for the data pipeline).

```sh
npm install
npm run serve                          # http://localhost:4173 – rebuilds the bundle on every reload
npm test                               # unit tests (a few seconds)
npm run test:e2e                       # end-to-end tests in Chromium (npx playwright install chromium once)
npm run lint
sh build/rebuild.sh                    # fetch sources, rebuild all data, run every test
```

Before committing, run `npm run build` (bundle + service-worker version; CI checks that `app/sw.js` is current).
New Scryfall requests in an end-to-end test: run it once with `RECORD=1` and commit the files in `tests/e2e/scryfall/`.

**Adding an interface language:** copy `app/locales/en.json`, translate it, register it in `LOCALES` in `app/src/config.js` – see [docs/I18N.md](docs/I18N.md).
**Adding or tuning a rules topic:** edit `app/data/concepts.json` and run `npm test` – see [docs/CONCEPTS.md](docs/CONCEPTS.md).

## Automation

- **CI** runs lint, unit tests and the end-to-end tests on each push and pull request.
- **Data refresh** runs every Monday: new cards, translations and rulings from Scryfall, new Comprehensive Rules from Wizards.
  It commits only if something changed and every test passed.
- **Cloudflare Workers** builds every push: the checks in `wrangler.jsonc` run first, then `main` goes live on mtg.slashdev.space and every other branch gets a preview at `https://<branch>-mtgrules.garritfranke-cloudflare.workers.dev`.

## Reporting problems

Every page has a "Report an issue" button that opens a prefilled issue with the page and environment details.
You can also [open an issue](../../issues/new) directly. German or English is fine.

## Support

Rulebook is free, ad-free and open source. If it saves your game night, you can [buy me a coffee ☕](https://buymeacoffee.com/garrit).

## License

© [Garrit Franke](https://garrit.xyz). The code in this repository is licensed under the [GNU Affero General Public License v3.0](LICENSE).

**Third-party content is not covered by that license:**

- Card data, translations, rulings and mana symbols come from [Scryfall](https://scryfall.com) and are used under Scryfall's API terms.
  Card images are loaded from Scryfall at runtime and are not part of this repository.
- "Similar cards" lists come from [EDHREC](https://edhrec.com), loaded only when a user asks for them, with a link back to EDHREC.
- The Comprehensive Rules, Oracle text, reminder text and rulings are © Wizards of the Coast LLC.

Rulebook is unofficial Fan Content permitted under the [Fan Content Policy](https://company.wizards.com/en/legal/fancontentpolicy).
Not approved/endorsed by Wizards. Portions of the materials used are property of Wizards of the Coast. © Wizards of the Coast LLC.
