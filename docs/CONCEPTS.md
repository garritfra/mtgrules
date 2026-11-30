# Rules concepts ("Themen")

Keywords already link to their CR sections. Concepts extend that to everything else a card does:
card types, producing mana, costs, ability types, common actions (search, sacrifice, tokens …), Commander.

- Definitions: `app/data/concepts.json`. Each concept has an id, interface names (en/de), the rule numbers it points to,
  and regexes on the Oracle text (`o`, lowercased, reminder text removed), type line (`t`) and mana cost (`c`).
  Regexes must run in both Python and JavaScript (no lookbehind).
- `pairs` connect two concepts across two cards (e.g. `mana` × `generic` → 107.4b, 605.3a …). That is what lets
  Sol Ring × Arcane Signet find "generic mana can be paid with any type of mana".
- `build/build_data.py` computes the concepts for every card (`cx` in cards.json, aligned with `cards`).
  `app/concepts.js` does the same for cards fetched online and ranks interactions; scores are merged with the keyword ranking.
- No rule text is written by us: a concept only selects rule numbers. Topic names are interface labels.

Check after changes: `node build/test_concepts.js` (expected concepts on known cards, card × card top 5, coverage)
and `node build/test_concepts.js --deck` to eyeball every card of the test deck.
