# Spike: making “compare” (card × card) useful – and proving it

**Question.** The compare page mostly listed generic rules and almost never the rule or ruling that decides an
interaction. Can it be made clearly more helpful **without a hand-maintained list of interactions** (that would rot),
and can that be shown with numbers instead of examples?

**Answer: yes, measurably – rulings first.** Run it yourself: `npm run eval` (2–3 s).

## What changed on the page (card × card)

1. **Both card texts side by side.**
2. **Rulings about these two cards, best match first.** Every official ruling of either card is scored by how much of
   the *other* card's distinctive wording it uses (or whether it names the other card). The matched words are
   marked. All other rulings follow, collapsed. – `app/src/lib/rulematch.js`
3. **What only one of them has:** keywords and rules topics only A / only B / both.
4. **Ranked rules, better.** Glossary terms in each card's text (“prevent”, “sacrifice”, “copy” …) point to rule
   sections (the glossary's own “See rule …”); a rule scores by how much of *both* cards' wording it uses. A keyword's
   rules that mention what the other card does (ward/shroud/hexproof rules say “target”, Swords targets) score extra.
   Merged with the existing keyword/concept ranking. – `app/src/lib/xrank.js`

Nothing is hand-curated: the only inputs are Oracle text, Wizards' rulings (via Scryfall, already fetched by the app)
and the Comprehensive Rules. “Distinctive” = rare in the Comprehensive Rules (computed on the device, ~0.3 s once).

## How it's measured – `tests/eval/compare.mjs`

| | What | Ground truth | Size |
|---|---|---|---|
| 1 | Does the page put the ruling about A × B first? | Scryfall rulings of card A that **name** another card B (Wizards' own statement about that pair); only direct mentions, not “for example, B” | 441 pairs (cards with ≥ 5 rulings) |
| 2 | Noise: how often does it mark a ruling relevant for **unrelated** pairs? | 300 random Commander-legal pairs, no ruling naming each other | 300 |
| 3 | Is the **deciding Comprehensive Rule** in the top 5 / top 10? | 28 classic interactions (judge-FAQ material), rule numbers checked by hand | 28 |

Rules of the game for the evaluation:
- **Name-blind.** For (1) the page must find the ruling *without* B's name – the realistic case: you compare with any
  card that does what B does, and the ruling won't name yours. (On the page, a ruling that names the other card is
  of course shown first.)
- **Tune / holdout.** Every set is split in half (even / odd index) before anything was tuned. Parameters were chosen
  on *tune* only (rule: best “right ruling among the first 3” with ≤ 5 % false alarms); the honest numbers are *holdout*.
- **Reproducible.** `tests/eval/build_compare_data.py` rebuilds the data from Scryfall bulk files (fixed seed); on the
  same bulk files it reproduces the content of `compare-data.json.gz` exactly.
- **Label quality.** 40 random ground-truth pairs checked by hand: 37 are genuinely about how A behaves with a card
  like B; 3 are weak (a ruling listing Role tokens names the card that makes one).
- **Guarded.** `tests/unit/compare-eval.test.js` runs the holdout numbers in CI and fails if they drop below what
  shipped.

## Results (holdout)

| | today | new |
|---|---|---|
| **The first ruling shown is the right one** | 9 % | **27 %** |
| Right ruling among the first 3 shown | 18 % | **31 %** |
| When a ruling is shown first, it's the right one (precision) | 24 % | **53 %** |
| All rulings listed (avg 10.5 per card): right one among the first 3 | 43 % (Scryfall order) | **62 %** (best match first) |
| Mean reciprocal rank of the right ruling | 0.34 | **0.57** |
| Unrelated pairs with a ruling marked relevant | 3 % | 7 % |
| **Deciding rule in the top 5** (classic interactions) | 14 % | **43 %** |
| Deciding rule in the top 10 | 21 % | **57 %** |
| Pairs with no rules at all | 50 % | **0 %** |

Tune-half numbers are similar (first ruling right 33 %, precision 65 %, rule top 5 43 %) – no sign of overfitting.
n = 223 pairs per half, so differences of a few points are noise; the gains above are far outside that.

Examples (classic pairs, page as shipped):
- **Questing Beast × Fog** → first ruling: “Questing Beast only stops combat damage from being prevented by effects that
  specifically use the word ‘prevent.’” (*combat damage*, *prevented*, *prevent* marked). Today: “No rules found.”
- **Platinum Angel × Laboratory Maniac** → both cards' rulings about not winning / not losing.
- **Humility × Opalescence** → the ruling both cards carry “This is the current interaction between Humility and Opalescence…”.
- **Lightning Greaves × Swords to Plowshares** → shroud 702.18a moves from rank 15 into the top 5.

## What it doesn't do (yet)

- Many classic pairs have **no ruling about each other** (Greaves × Swords, Counterspell × Carnage Tyrant): then only
  the rules ranking helps, and that is better but still finds the deciding rule in the top 5 only ~4 times in 10.
- Layer questions (Humility, Blood Moon) are found through rulings, not through rule 613.
- The false-alarm rate is an upper bound: “unrelated” random pairs sometimes really share a mechanic (e.g. both cast
  something “without paying its mana cost”).

## Tried and dropped

- **Matching the whole Comprehensive Rules against both card texts** (no candidate sections): 0 / 15 classic pairs.
- **A card-text phrase table** (`phrases.json`, phrase frequencies over all Oracle text, generated weekly): on tune
  slightly better (43 % vs 38 % top-3), on holdout equal within noise (31–33 %) – not worth an extra data file and
  build step.
- **A hand-made list of opposing effects** (target ↔ hexproof, prevent ↔ can't be prevented …): rejected up front –
  it would need upkeep as new mechanics appear.
