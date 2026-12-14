# Spike: making “compare” (card × card) useful – and proving it

**Question.** The compare page mostly listed generic rules and almost never the rule or ruling that decides an
interaction. Can it be made clearly more helpful **without a hand-maintained list of interactions** (that would rot),
and can that be shown with numbers instead of examples?

**Answer: yes, measurably – rulings first.** Run it yourself: `npm run eval` (2–3 s).

## What changed on the page (card × card)

1. **The cards side by side** – images first, then both texts with the wording they share marked (Sol Ring ×
   Manalith: “{T}: Add” – the unmarked rest is the difference). Same for card × keyword (the keyword's definition as
   the second column, the keyword marked where the card says it). Similar cards on a card page get a ⇄ button that
   opens exactly this. – `sharedSpans` in `app/src/lib/rulematch.js`
2. **Rulings about these two cards (or the card and the keyword), best match first.** Every official ruling of either card is scored by how much of
   the *other* card's distinctive wording it uses (or whether it names the other card). The matched words are
   marked. All other rulings follow, collapsed. – `app/src/lib/rulematch.js`
3. **Ranked rules by wording, through the rulebook.** Glossary terms in each card's text (“prevent”, “sacrifice”,
   “copy” …) point to rule sections (the glossary's own “See rule …”); a rule there scores by how much of *both*
   cards' wording it uses. Merged with the existing keyword/concept ranking. – `app/src/lib/xrank.js`
4. **Two keywords: how they connect.** A rule of each keyword's section that uses the same distinctive phrase, or names
   the other keyword, shown side by side with the wording marked (deathtouch 702.2c ⇄ trample 702.19b: “excess
   damage”; shroud ⇄ hexproof: “target of spells”). Phrases most keyword sections share (“multiple instances … are
   redundant”) are boilerplate – measured on the rulebook itself (a phrase in more than 1.2 % of keyword sections
   doesn't count), so there's no list. If nothing connects them, the page says so plainly (haste × first strike).

Everything is one idea – *find the other side's wording* – applied to rulings, to the rules, and to keyword
definitions. No pattern lists, no hand-tuned filters.

Nothing is hand-curated: the only inputs are Oracle text, Wizards' rulings (via Scryfall, already fetched by the app)
and the Comprehensive Rules. “Distinctive” = rare in the Comprehensive Rules (computed on the device, ~0.3 s once).

## How it's measured – `tests/eval/compare.mjs`

| | What | Ground truth | Size |
|---|---|---|---|
| 1 | Does the page put the ruling about A × B first? | Scryfall rulings of card A that **name** another card B (Wizards' own statement about that pair); only direct mentions, not “for example, B” | 441 pairs (cards with ≥ 5 rulings) |
| 2 | Noise: how often does it mark a ruling relevant for **unrelated** pairs? | 300 random Commander-legal pairs, no ruling naming each other | 300 |
| 3 | Is the **deciding Comprehensive Rule** in the top 5 / top 10? | 28 classic interactions (judge-FAQ material), rule numbers checked by hand | 28 |
| 4 | Two keywords: are the connecting rules shown – and nothing when nothing connects them? | 40 keyword pairs checked by hand against the rule texts: 18 connected, 22 not (`tests/eval/keyword-pairs.json`) | 40 |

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
- **Manual, not blocking.** `npm run eval` is run by hand when the matching changes. It is deliberately not a CI gate:
  the weekly data refresh must never get stuck because a new rules version shifts a ranking.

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
| Deciding rule in the top 10 | 21 % | **50 %** |
| Pairs with no rules at all | 50 % | **0 %** |
| **Keyword pairs: connected by the right rules** | – | **67 %** (tune 67 %) |
| **Keyword pairs: correctly “no rule connects them”** | – | **100 %** (tune 100 %) |

The keyword cutoff was chosen on the tune half (best “connected” with no false links): ≤ 2 sections connects 56 %,
≤ 3 (1.2 %) 67 %, ≤ 4 sections starts inventing links (holdout 91 % quiet). Deathtouch × trample, shroud × hexproof
and haste × first strike are also e2e tests (checked by wording, not rule numbers, so renumbering can't break them).

Tune-half numbers are similar (first ruling right 33 %, precision 65 %, rule top 5 43 %) – no sign of overfitting.
n = 223 pairs per half, so differences of a few points are noise; the gains above are far outside that.

Examples (classic pairs, page as shipped):
- **Questing Beast × Fog** → first ruling: “Questing Beast only stops combat damage from being prevented by effects that
  specifically use the word ‘prevent.’” (*combat damage*, *prevented*, *prevent* marked). Today: “No rules found.”
- **Platinum Angel × Laboratory Maniac** → both cards' rulings about not winning / not losing.
- **Humility × Opalescence** → the ruling both cards carry “This is the current interaction between Humility and Opalescence…”.
- **Shroud × Hexproof** → both definitions side by side, “target of spells” marked in both.

## What it doesn't do (yet)

- Many classic pairs have **no ruling about each other** (Greaves × Swords, Counterspell × Carnage Tyrant): then only
  the rules ranking helps, and that is better but still finds the deciding rule in the top 5 only ~4 times in 10.
- Layer questions (Humility, Blood Moon) are found through rulings, not through rule 613.
- The false-alarm rate is an upper bound: “unrelated” random pairs sometimes really share a mechanic (e.g. both cast
  something “without paying its mana cost”).

- Keyword links that need a single common word (shroud × ward / equip: “target”) or a synonym (phasing × equip:
  “Equipment”; enchant ↔ “Aura”) aren't found; neither is indestructible × deathtouch (“lethal damage” is in too many
  sections to count). The page then says no rule connects them – honest, but a miss.

## Tried and dropped

- **Matching the whole Comprehensive Rules against both card texts** (no candidate sections): 0 / 15 classic pairs.
- **A card-text phrase table** (`phrases.json`, phrase frequencies over all Oracle text, generated weekly): on tune
  slightly better (43 % vs 38 % top-3), on holdout equal within noise (31–33 %) – not worth an extra data file and
  build step.
- **Keyword-pattern boosts** (a keyword's rules mentioning a topic of the other card, e.g. ward ↔ “target”) and a
  **“only one of them has” block**: removed to keep the page to one idea; without the boost the holdout top 10 drops
  from 57 % to 50 %, top 5 unchanged.
- **A hand-made list of opposing effects** (target ↔ hexproof, prevent ↔ can't be prevented …): rejected up front –
  it would need upkeep as new mechanics appear.
