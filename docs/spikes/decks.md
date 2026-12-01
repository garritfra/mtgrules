# Spike: deck editing (v2.17.0-spike)

Questions:
1. Can decks be imported from a link, given that deck sites don't let other websites read their data (CORS)?
2. What does editing need to feel right on a phone: counts, sections, rename, adding cards, removing a deck?
3. Can "add this card to a deck" live on the card page without clutter?

## 1 · Import by link: PARTIAL

The browser can't read deck sites directly (Archidekt only allows `localhost:3000`, Moxfield none), so the Worker fetches the
public deck and turns it into a plain decklist (`worker/decks.js`, `GET /api/deck?url=…`, only the hosts below, cached 10 min).

| Site | Result from Cloudflare | Notes |
|---|---|---|
| Archidekt | ✅ works | public JSON API, sections from categories (Commander / Sideboard, Maybeboard skipped) |
| EDHREC average decks | ✅ works | `edhrec.com/average-decks/<commander>` or `/commanders/<commander>` → the average 100-card list |
| Moxfield | ⚠️ works when the user's browser asks, blocked (403) for scripted requests | their API isn't public; it can stop working any day. Ask Moxfield for an API agreement before relying on it |
| MTGGoldfish | ❌ Cloudflare challenge | paste fallback with export instructions |
| TappedOut | ❌ Cloudflare challenge | paste fallback with export instructions |

Unsupported or blocked links give a specific message and the import page explains how to export from those sites.
A deck imported from a link remembers its source: **"Update from source"** re-imports it.

Found on the way: the service worker answered `/api/deck?url=…` from its cache with `ignoreSearch`, so every link imported
the first deck again. `/api/` is now never cached.

## 2 · Editing: VALIDATED (needs polish)

- **Edit / Done** toggle on the deck page (cards tab): per card − count +, a section menu (Commander / Deck / Sideboard), count 0 removes the card.
- **Rename** and **add cards** (search inside the deck, all card languages) at the top in edit mode.
- **Copy list** (clipboard, Moxfield/Arena format with `[Commander]` / `[Sideboard]` tags) – the way back into other tools.
- **New empty deck** on the decks page; **delete** stays at the bottom with the existing "tap again" confirmation.
- New cards are fetched for offline use in the background, like on import.

## 3 · Add to deck from the card page: VALIDATED

A "＋ Deck" button next to Compare / Share opens a sheet: decks (most recently changed first, with "1 in deck"),
plus "New deck with this card". One tap adds one copy; a toast confirms.

## Not done (for the real build)

- **Singleton rules**: Commander decks let you add a second Sol Ring without a warning. Mark the deck format and warn.
- **Undo** for remove / section moves (a toast with "Undo" would be enough).
- **Edit rows on small phones**: name and controls now wrap to two lines; a swipe-to-remove or a compact row might be nicer.
- **Sort/group options** in edit mode (currently by type, like the read view).
- **Moxfield**: ask for permission / an API key, or drop it.
- **Sync between devices**: decks live in the browser only (no account, by design). Export/import covers moving decks.

## Verdict

Editing and "add to deck" are ready to be built properly. Import by link works reliably for Archidekt and EDHREC, unofficially for
Moxfield, not at all for MTGGoldfish/TappedOut – the paste fallback stays the main path for those.
