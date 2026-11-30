# Spike: UX audit (v2.12.0-spike)

Question: does reordering and relabelling (no new features, no new data) make the app easier to find your way around?
Audit done on 17 pages at 390 px (German UI) and 3 pages at 1366 px.

## What this branch changes

| # | Finding | Change |
|---|---------|--------|
| 1 | Card page: the image fills the first phone screen, the rules start two screens down | 96 px thumbnail next to the name (tap = full-screen zoom); order is now text → keywords → rules on this card → compare/share → Scryfall → rulings |
| 2 | "Interagiert mit …" reads like a statement, is the loudest button, shows up on rule/topic pages, and the picker offers the same card again | Renamed to "⇄ Vergleichen mit …" / "Compare with …", normal button style, only on card + keyword pages (and the popup); the picker hides the item already on the other side |
| 3 | Interaction page: up to 8 filter chips with duplicate names and mixed languages; A/B badges unexplained | Filters cut to *All / only A / only B*; one-line legend for the A/B/A+B badges |
| 4 | No way to reach the rulebook, keywords, topics or decks except via home; "DE" button looks like the UI language | Bottom tab bar on phones (Search · Rules · Keywords · Topics · Decks), inline in the header on desktop; button reads "Karten DE" / "Cards EN" |
| 5 | Unknown card says "check your connection"; empty search is a dead end | "No card named …", "Did you mean" with typo-tolerant suggestions (edit distance over EN + card-language names, ~190 ms, only when nothing else matched), "Search on Scryfall" link; links with a typo no longer auto-jump |
| 6 | Glossary letter bar out of order (…H J I K… R T S…) and scrolls away; 100-screen chapters lose their contents | Letters sorted and sticky; floating "☰ Contents" button on long chapters |
| 7 | German UI with English labels | Keyword tabs/kinds translated (Fähigkeiten, Aktionen, Fähigkeitswörter, Keyword-Fähigkeit …); keyword page title in card language with EN name below; card subtitle uses the printed type line when available |
| 8 | "Recently viewed" at the very bottom of home; placeholder cut off on phones | Recent items as chips under the search; placeholder "Karte, Keyword oder Regel" |
| – | Empty decks page doesn't say why you'd import one; 12-row radio list for card language | One-sentence explanation; card language is a dropdown |
| – | Glossary links still used the German route `#/rules/glossar` | `#/rules/glossary` |

## Not done (deliberately)

- Translating rule-text-adjacent type lines when Scryfall has no printed text: only official data.
- Desktop two-column card layout beyond the existing image column.
- Quieter report/coffee buttons on empty pages: left for a decision.

## Verdict: PARTIAL → recommend merging 1, 2, 5, 6 as is; 3, 4, 7, 8 after trying them on the phone

### What worked
- All tests, concept checks and locale checks pass; no new data, no new dependencies.
- Card page: rules visible on the first phone screen (before: ~2 screens of scrolling).
- Typo suggestions: `sol rnig` → Sol Ring, `blitzschlg` → Blitzschlag, `lightnig bolt` → Lightning Bolt.

### Open questions for review
- Bottom bar costs 56 px of every phone screen. Worth it, or would a menu button be enough?
- On desktop the tab bar replaces the breadcrumb in the header.
