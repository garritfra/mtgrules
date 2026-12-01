<div align="center">

# § Regelbuch

**The rules database for Magic: The Gathering – every card linked to the rules it touches.**

[**Open the app → mtg.slashdev.space**](https://mtg.slashdev.space)

Made by [Garrit Franke](https://garrit.xyz)

[![CI](https://github.com/garritfra/mtgrules/actions/workflows/ci.yml/badge.svg)](https://github.com/garritfra/mtgrules/actions/workflows/ci.yml)
[![Data refresh](https://github.com/garritfra/mtgrules/actions/workflows/data-refresh.yml/badge.svg)](https://github.com/garritfra/mtgrules/actions/workflows/data-refresh.yml)
[![License: AGPL v3](https://img.shields.io/badge/license-AGPL--3.0-blue.svg)](LICENSE)
![PWA · offline](https://img.shields.io/badge/PWA-works%20offline-e7b04b)
![No account, no cookies](https://img.shields.io/badge/no%20account-no%20cookies-6cc08b)
[![Buy me a coffee](https://img.shields.io/badge/buy%20me%20a%20coffee-ffdd00?logo=buymeacoffee&logoColor=000)](https://buymeacoffee.com/garrit)

<img src="docs/screenshots/hero.png" alt="Regelbuch on a phone: a card with its rules, a Japanese card, a card × card interaction, and the Ward keyword in ten languages" width="100%">

</div>

> *"My creature with deathtouch and double strike attacks an indestructible blocker – what happens?"*
> Today that means: Scryfall for the card, then digging through 300 pages of Comprehensive Rules.
> Regelbuch puts the official rules for your cards one tap away – at the table, offline, in your language.

Scryfall is a database of cards. Regelbuch is a database of *rules*, correlated with cards: open a card and see the
Comprehensive Rules for its keywords, card types, mana abilities and costs; put two cards side by side and get the rules
that are possibly relevant to their interaction. Every keyword, glossary term and rule number in any text is a link.

## Features

- **Cards in 11 languages.** Search card names in any language, flip a card between its printed translation and the binding Oracle text.
- **Keywords with official reminder text** in up to 10 languages, harvested from printed cards.
- **The full Comprehensive Rules and glossary**, readable chapter by chapter, linked throughout.
- **Interactions:** card × card, card × keyword, keyword × rule or topic, ranked with the reason for each rule.
- **Topics:** mana, costs, ability types, actions, card types, Commander – rules grouped by what cards do.
- **Decks:** paste a decklist (Archidekt, Moxfield, Arena, plain names) and get every keyword and topic in the deck.
- **Works offline** after the first visit (PWA, installable). No account, no backend, no cookies – just cookieless, self-hosted [Plausible](https://plausible.io) page counts, which you can switch off in Settings.
- **Fast:** the whole card index (35,000 cards) and all 3,000+ rules live on your device; search is instant.
- **Shareable links** for every card, keyword, rule and interaction – e.g. [`/x/kw:deathtouch/kw:indestructible`](https://mtg.slashdev.space/x/kw:deathtouch/kw:indestructible).

**Try:** [Questing Beast](https://mtg.slashdev.space/card/questing-beast) ·
[Sol Ring × Arcane Signet](https://mtg.slashdev.space/x/card:sol-ring/card:arcane-signet) ·
[Ward in 10 languages](https://mtg.slashdev.space/kw/ward) ·
[the full rulebook](https://mtg.slashdev.space/rules) ·
[topics like mana and costs](https://mtg.slashdev.space/topics)

Regelbuch never explains anything in its own words. It shows only official text – the Comprehensive Rules,
Oracle text, printed reminder text and rulings – and never claims an outcome. Rankings are pointers, not rulings.

## Project layout

```
app/                 the PWA – static files, deployed as is (no bundler, no framework)
  index.html, app.js   UI, routing, pages
  logic.js             parsing, search, inline linker, interaction ranking (also runs in Node for tests)
  concepts.js          rules topics ("concepts") detection and ranking
  sw.js                service worker (offline cache; version = hash of app files)
  locales/             interface translations (en, de)
  data/                generated data – do not edit by hand (except concepts.json)
build/               data pipeline and tests
  fetch_sources.py     downloads Scryfall bulk data and the current Comprehensive Rules
  parse_cr.py          Comprehensive Rules TXT -> data/rules.json
  build_data.py        Scryfall bulk -> data/cards.json, names-<lang>.json, reminders.json
  symbols.py           official mana symbols -> data/symbols.css
  sw_version.py        service-worker cache version from the app's contents
  rebuild.sh           all of the above + every test
  test.js, test_concepts.js, check_locales.js
docs/                design notes (V2.md, I18N.md, CONCEPTS.md)
.github/workflows/   CI, weekly data refresh
worker/              Cloudflare Worker: page titles/descriptions for search engines, sitemap
wrangler.jsonc       Cloudflare config (assets = app/, worker routes, build checks)
```

## Development

Requirements: Python 3.10+ and Node 18+. No dependencies to install.

```sh
python3 -m http.server -d app 8000     # serve the app locally
node build/test.js                     # rules, search, links, deck import
node build/test_concepts.js            # rules topics on known cards
node build/check_locales.js            # translations complete
sh build/rebuild.sh                    # fetch sources, rebuild all data, run every test
```

After changing anything in `app/`, run `python3 build/sw_version.py` so installed apps pick up the update (CI checks this).

**Adding an interface language:** copy `app/locales/en.json`, translate it, register it in `LOCALES` in `app/app.js` – see [docs/I18N.md](docs/I18N.md).
**Adding or tuning a rules topic:** edit `app/data/concepts.json` and run `node build/test_concepts.js` – see [docs/CONCEPTS.md](docs/CONCEPTS.md).

## Automation

- **CI** runs every check on each push and pull request.
- **Data refresh** runs every Monday: new cards, translations and rulings from Scryfall, new Comprehensive Rules from Wizards.
  It commits only if something changed and every test passed.
- **Cloudflare Workers** builds every push: the checks in `wrangler.jsonc` run first, then `main` goes live on mtg.slashdev.space and every other branch gets a preview at `https://<branch>-mtgrules.garritfranke-cloudflare.workers.dev`.

## Reporting problems

Every page has a "Report an issue" button that opens a prefilled issue with the page and environment details.
You can also [open an issue](../../issues/new) directly. German or English is fine.

## Support

Regelbuch is free, ad-free and open source. If it saves your game night, you can [buy me a coffee ☕](https://buymeacoffee.com/garrit).

## License

© [Garrit Franke](https://garrit.xyz). The code in this repository is licensed under the [GNU Affero General Public License v3.0](LICENSE).

**Third-party content is not covered by that license:**

- Card data, translations, rulings and mana symbols come from [Scryfall](https://scryfall.com) and are used under Scryfall's API terms.
  Card images are loaded from Scryfall at runtime and are not part of this repository.
- The Comprehensive Rules, Oracle text, reminder text and rulings are © Wizards of the Coast LLC.

Regelbuch is unofficial Fan Content permitted under the [Fan Content Policy](https://company.wizards.com/en/legal/fancontentpolicy).
Not approved/endorsed by Wizards. Portions of the materials used are property of Wizards of the Coast. © Wizards of the Coast LLC.
