# Design system

The app is a rules reference you read at the table, often on a phone, sometimes in a dim room.
Everything below follows from that.

Live style guide: [`/design.html`](https://mtg.slashdev.space/design.html) – rendered from the real `style.css`, switchable between themes.

## Principles

1. **Reading first.** Rules and card text are the product. They get the best typography; the chrome stays quiet.
2. **Two voices.** Serif (Source Serif 4) for anything you *read*: rule text, card text, reminder text, page and section titles. Sans (Source Sans 3) for anything you *operate*: buttons, chips, lists, labels, numbers. Never swap them.
3. **One accent.** Gold marks the current choice (selected chip, primary button, active tab) and rule numbers. Blue is reserved for links. Nothing else is coloured.
4. **Hierarchy through type and space, not boxes.** Surfaces are flat with a hairline border; shadows only for things that float (sheets, the zoomed card, the hero search).
5. **Same thing, same look.** A rule number looks the same in the rulebook, on a card page and in an interaction. Lists, chips and buttons have one style each with a few named variants.

## Layers in `app/style.css`

| Layer | Contains | Raw values allowed |
|---|---|---|
| 1 · primitives | fonts, type scale, spacing, radii, motion, layout widths | yes |
| 2 · themes | semantic colours for dark (default) and light | yes |
| 3 · base | reset, `h1`–`h3`, text styles | no |
| 4 · components | button, chip, list/item, field, segmented control, disclosure box, rule, reminder, kbd, sheet, toast | no |
| 5 · patterns | header, tab bar, card page, interaction, home | no |

`tests/unit/design.test.js` (runs in CI and in the Cloudflare build) fails on any hex/rgb colour, px font size or px radius below layer 2, on unknown tokens, and on inline `style=""` in `app.js`.

## Tokens

**Type** – nine sizes, nothing in between:
`--fs-1` 12 meta · `--fs-2` 13 secondary · `--fs-3` 14 notes/dense UI · `--fs-4` 16 UI body · `--fs-5` 17 reading text · `--fs-6` 20 section titles · `--fs-7` 27 page title · `--fs-8` 34 · `--fs-9` 40–60 wordmark.
Line heights: `--lh-tight` 1.2 (titles), `--lh-ui` 1.4, `--lh-read` 1.55 (rules). Numbers in counts and rule numbers use tabular figures.

**Space** – 4 px grid: `--s-0` 2 (only inside a control: segment and nav gaps, badge offsets) · `--s-1` 4 · `--s-2` 8 · `--s-3` 12 · `--s-4` 16 · `--s-5` 24 · `--s-6` 32 · `--s-7` 48. Page gutter is `--s-4`, section gap `--s-6`; heading → its list `--s-2`; rows of chips or buttons `--s-2` apart; a row of page actions keeps `--s-4` above and below. Chips come in two heights: 36 px, and 32 px compact (`.chip.sm`, language and filter rows). Form fields are blocks, so their margin collapses like any other block's. `tests/unit/design.test.js` rejects raw px spacing outside the token layer.

**Shape** – `--r-xs` 4 badges/kbd · `--r-sm` 8 controls · `--r-md` 12 surfaces · `--r-lg` 18 sheets and the hero search · `--r-pill` chips and tabs · `--r-card` the corner of a printed Magic card. Nested corners are concentric (`calc(var(--r-sm) - var(--s-1))`).

**Elevation** – `--shadow-1` resting images, `--shadow-2` floating controls, `--shadow-3` sheets and overlays.

**Motion** – `--t-fast` 120 ms for hover/press, `--t-base` 200 ms for things that appear; one easing curve. All motion is off under `prefers-reduced-motion`.

**Colour** – semantic names only; components never know which theme they are in:

| Token | Use |
|---|---|
| `--bg` | page |
| `--surface`, `--surface-2`, `--surface-3` | lists and boxes · controls and hover · pressed/selected |
| `--border`, `--border-strong` | hairlines · input outlines, hover |
| `--text`, `--text-2`, `--text-3` | primary · secondary · meta (all ≥ 4.5:1 on every surface, both themes) |
| `--accent`, `--on-accent`, `--accent-text`, `--accent-soft` | gold fill · text on gold · gold as text (darker in light mode) · tinted background |
| `--link`, `--link-line` | links and their underline |
| `--side-a`, `--side-b` | the two sides of an interaction |

Palette: warm neutrals (OKLCH hue 75–85, chroma ≈ 0.01) so the dark theme reads as ink on old paper rather than blue-grey software, and the light theme as paper. The hero always uses the dark tokens (`.theme-dark`) because it sits on card art.

## Components (one style each)

- **Button** – `.btn` default, `.primary` (at most one per screen), `.ghost`, `.danger`, `.block`. Height = `--tap` (44 px).
- **Chip** – `.chip` for filters, tags, quick links; `.on` selected, `.m` mentioned/secondary (dashed), `.sm` dense.
- **List** – `.list` > `.item` with `.t` title, `.s` secondary line, `.r` trailing. 52 px rows, hairline separators. The default way to show anything clickable.
- **Field** – `input.field`, `select.field`, `textarea`; gold border + soft ring on focus.
- **Segmented control** – `.seg` for 2–3 mutually exclusive views.
- **Disclosure** – `details.box` with a drawn chevron.
- **Rule** – `.rule` with `.num`; `.focus` for a rule you were linked to.
- **Reminder** – `.rem`, italic serif like the printed card, with a language tag.
- **Badges** – `.badge` (neutral), `.who.A/.B/.AB` (interaction sides).

Focus is always visible for keyboard users (`:focus-visible` gold outline); fields use the soft ring instead.

## Fonts

Shipped in `app/fonts/` (182 KB total, cached offline), both SIL OFL:
Source Serif 4 (variable, weight 400–600, optical size 16–48), its italic as a static 400 for reminder text, and Source Sans 3 (variable, 400–700).
Subset to Latin, Latin Extended-A and Cyrillic; CJK names fall back to the system font.

Rebuild (fontTools + brotli):

```sh
fonttools varLib.instancer "SourceSerif4[opsz,wght].ttf" wght=400:600 opsz=16:48 -o serif.ttf
fonttools varLib.instancer "SourceSerif4-Italic[opsz,wght].ttf" wght=400 opsz=17 -o serif-italic.ttf
fonttools varLib.instancer "SourceSans3[wght].ttf" wght=400:700 -o sans.ttf
pyftsubset <font>.ttf --flavor=woff2 --layout-features='kern,liga,calt,tnum,lnum,case' \
  --unicodes="U+0000-017F,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0400-045F,U+0490-0491,U+2000-206F,U+20AC,U+2122,U+2190-21FF,U+2212,U+2215"
```

## Adding something new

1. Can an existing component do it? Use it, maybe with a variant class.
2. If not, build it from tokens only. `npm test` tells you if you slipped.
3. Add it to `app/design.html` so it is visible next to the others in both themes.
