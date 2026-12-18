# Hôm nay's new cards (trivia, new species, trends, events, products)

Spec for the short editorial cards carried on `home.days[].card` (`packages/schema/src/cards.ts`, `apps/site/src/lib/curation.ts` `AppCard`) in the iOS app's **Hôm nay** tab (`apps/ios/AquaTome/V2/Today.swift`).

![Hôm nay's new cards mockups: photo card in feed, words-only cards by type, opened photo post, opened dark event post, and AX5](img/today-cards.webp)

## 1. Data contract and card types

Each planned day in `home.days[]` may carry an optional `card` of one of five types (`packages/schema/src/cards.ts`):

| Type | Vietnamese eyebrow (typical) | Optional `photo` | Optional `about[]` | Optional `event` |
| --- | --- | --- | --- | --- |
| `trivia` | `Chuyện ít ai biết` | Common (4:3 / 3:2) | Common (species/plant) | — |
| `new-species` | `Loài mới được mô tả` | Optional (often absent) | Optional (often `[]`) | — |
| `trend` | `Xu hướng` *(draft label)* | Optional | Optional | — |
| `event` | `Sự kiện` | Optional (often absent) | Optional (often `[]`) | Present (`start`, `end`, `place`, `country`, `organiser`) |
| `product` | `Thiết bị` | Optional (often absent) | Optional (`products/...`) | — |

Payload fields: `id`, `type`, `eyebrow` (≤ 24 chars), `title` (≤ 70 chars), `body` (HTML, ~70–80 words, ≤ 2,000 chars), `sources[]` (`title`, `publisher`, `date`, `url`), `about[]` (listed handbook paths), optional `photo` (`url`, `width`, `height`, `licence`, `author`, `authorUrl?`, `sourceUrl`), and optional `event` (`start`, `end`, `place`, `country`, `organiser`).

## 2. Placement in Hôm nay (`TodayView`)

- **Slot order:** Render the day's `AppCard` in the planned editorial slot directly after **Fish of the day** and **Guide of the day** (slot 3, replacing or following `story`), above the seasonal card, the reader's tank card, video series, and what's new.
- **Shape and spacing:** Reuse `.v2Card()` (`22 pt` corner radius), `.padding(.horizontal, 20)`, and `CardPress()` inside `TodayView`'s `28 pt` vertical stack.
- **Empty slot:** When a day's plan has no `card`, omit the slot completely — never show a placeholder.

## 3. Card appearance in the feed

### A. Card WITH a photo (`photo != nil`)

- **Whole-photo framing (strict):** Card photos arrive at `4:3` or `3:2` and carry **no `PhotoBox`**. Do **not** force-crop them to `16:9` (which clips fish fins, heads, or tails). Draw the photo **whole** (`scaledToFit` inside a frame matching the photo's natural aspect ratio, clamped between `4:3` and `16:10` with the extracted dark ground filling any narrow mat) so the whole subject stays visible.
- **Colour band and text:** Blend the bottom `36 pt` of the photo cleanly into the card's extracted dark ground (`PhotoColour`), followed by `14–20 pt` padded white text:
  - Uppercase bold `.footnote` `eyebrow` (`0.82` opacity, contrast ≥ 4.5:1)
  - Heavy `.title` `title` (up to 4 lines at L, unwrapped up to 8 lines at AX5 — never clipped mid-word)
  - Optional 1–2 line lead excerpt from the opening sentence of `body` at standard sizes (omitted at AX5 so the card stays scannable).
  - **Unsplash feed credit:** If `AppCard.photo` is an Unsplash photo (`AppIndex.credits[photo.url]`, `apps/site/src/lib/app-index.ts:135-138`), display its compact `"Ảnh: <name> trên Unsplash"` credit line on the feed card itself as well as inside the opened post.

### B. Card WITHOUT a photo (`photo == nil`) — Words alone

- **No borrowed photos (strict):** A card with no `photo` renders as **words alone** — **never** fall back to another species' photo or a linked `about` page's photo (superseding the older fallback remark in `docs/curation.md` per the 17 Nov ruling).
- **Layout:** `20 pt` padding, leading circular `CardMark` (`44–48 pt` at standard sizes, capped at `64 pt` at AX sizes per `Today.swift`), uppercase bold `eyebrow`, heavy `title`, and for `event` cards a compact date + city pill (`18–20/12/2026 · Kuala Lumpur`, translucent white `0.16` fill).
- **Per-type ground gradients** (distinct from `TankCard`'s green, `GuideCard`'s rust, and `Story`'s plum; all maintain ≥ 7:1 contrast with white text in both light and dark modes):
  - `trivia`: deep forest slate (`#263829` → `#172419`), SF Symbol `lightbulb.fill`
  - `new-species`: deep spruce teal (`#1d4d44` → `#12322c`), SF Symbol `sparkles`
  - `trend`: deep slate plum (`#3d2e4c` → `#261b30`), SF Symbol `chart.line.uptrend.xyaxis`
  - `event`: deep indigo navy (`#243b5e` → `#172740`), SF Symbol `calendar`
  - `product`: deep warm umber (`#5a3c24` → `#3a2515`), SF Symbol `wrench.and.screwdriver.fill`

## 4. Tap destination: Opened card post

Tapping any `AppCard` pushes a full-screen editorial post following `TodayView`'s `Post` navigation pattern (leading circular `✕` button, left-edge swipe back, tab bar hidden; returning restores the exact scroll position in Hôm nay):

1. **Top header:**
   - *With photo:* Full-width whole photo (`4:3` / `3:2`) with translucent circular `✕` at top-leading, followed immediately below the photo by the **photo credit line** (`Ảnh: <author> · <licence> · <Source ↗>`, keeping author link and Unsplash referral rules when present).
   - *Without photo:* Tinted header band in the card's type gradient containing the top-leading `✕`, uppercase `eyebrow`, and heavy `title` (no empty image frame).
2. **Eyebrow and title** (below photo credit when photographed; inside the tinted header when words-only).
3. **Event metadata card** (only when `event != nil`): Inset grouped card directly above the body with three labelled rows (`Thời gian`, `Địa điểm`, `Tổ chức`), stacking label above value at AX5.
4. **Full HTML body:** Rendered cleanly in `.body` (15–17 pt scaled with Dynamic Type), supporting paragraphs, italics (`<em>` for scientific names), bold, and inline links.
5. **`Liên quan trong cẩm nang` (only when `about` resolves to ≥ 1 indexed handbook page):** Standard `Lockup` rows (thumbnail + name + subtitle + chevron) pushing the native handbook page inside the same navigation stack. Omit this section completely when `about` is empty.
6. **`Nguồn` (Sources):** Grouped rows listing every entry in `sources[]`: source title (wrapping up to 2 lines at L, unwrapped at AX5), secondary line `Publisher · Date`, and trailing external-link glyph (`↗`) opening the source URL in Safari / in-app browser.

## 5. Accessibility, dark mode, and offline

- **Dark mode:** Photo cards keep their dark extracted band; words-only cards keep their deep type gradients; opened post surfaces use `.systemBackground` / `.secondarySystemBackground` with high-contrast accent links (the app's own: `#6FD6BE` in dark, `#2F6B4F` in light).
- **Dynamic Type (AX5):** Feed card titles never truncate; whole photo stays intact without text overlaid on top of the subject; opened post event rows stack vertically; source rows wrap cleanly with `≥ 44 pt` tap height.
- **Offline:** Cached card text, event metadata, and source rows remain readable; if a remote card photo is unavailable offline, fall back gracefully to the card's words-only layout (no broken grey icon box in Hôm nay).
- **VoiceOver:** Feed card combines into a single tappable element announcing eyebrow, title, and (for events) date/place. Opened post announces heading levels for `Liên quan trong cẩm nang` and `Nguồn`, and marks external source rows as links.

## 6. Parity checklist and required pictures

A PR implementing Hôm nay's new cards attaches a `## Parity` side-by-side against `img/today-cards.webp` on **iPhone 13 Pro Max** (iOS 27.2) and **iPhone 17** (iOS 26.5):

- **Feed cards (all 5 types):** At least one photo card (`trivia`, whole 4:3/3:2 framing, no cropped fish) and words-only cards (`new-species`, `event` with date/place pill, `product`, and `trend` when fixture present) in Light L, Dark L, and Light AX5.
- **Opened photo post (with `about` + `sources`):** Whole photo, photo credit + licence link, eyebrow/title, full body, `Liên quan trong cẩm nang` row (tap opens handbook page and returns cleanly), `Nguồn` rows — Light L and Dark L.
- **Opened no-photo `event` post (empty `about`):** Tinted header band (no placeholder photo), Event metadata card (`Thời gian`, `Địa điểm`, `Tổ chức`), body, omitted `Liên quan` section, `Nguồn` rows — Dark L and Light AX5.
- **Tap and return:** Returning via `✕` and left-edge swipe restores Hôm nay at the exact card position without tab-bar flicker.
