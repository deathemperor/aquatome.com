# Glossary term page

Spec for an individual glossary term page (`/thuat-ngu/<slug>/` on the web and native term screens in the iOS app), consolidating Design's 16 Nov `glossary3` board, the Chief of Staff's 16 Nov photo & section rulings, and the iOS Content Lead's native kinds grid and sheet contract.

![Glossary term page mockups: Nền bể top with picture before meaning, dark word cards and related meanings, opened kind sheet, bare Amoniac term, and AX5 1-column kinds](img/glossary.webp)

![What the first board leaves out: the sources folded and opened, the sheet for a term of two kinds (first on the right, second with no photo on the left, in dark), and the sheet at the largest text with its steppers stacked](img/glossary-more.webp)

> **Web status:** `apps/site/src/pages/thuat-ngu/[slug].astro` already implements this layout for web. **iOS app gap:** `apps/site/src/lib/app-page.ts` (`glossaryDoc`) currently places definition before photo and omits `others` photos and structured `kinds`; builders updating the iOS glossary page should emit the structured fields below alongside the related-term meanings work on `origin/feat/ios-glossary-related-1205`.

## 1. Page structure and element order

Render sections in this exact order, omitting any optional section cleanly when the term has no data for it (never render placeholder frames or empty headings). On iOS the bar's buttons and the serif title are the app's own, as on every page; the boards draw older ones:

1. **Navigation and title block:**
   - Leading back button (the app's round one with no words on iOS; breadcrumb on web).
   - Large title: Vietnamese term name (`Nền bể`, `Lũa`, `Amoniac`).
   - Optional secondary metadata lines directly beneath the title:
     - `Tên khác: <altNames>` (when non-empty)
     - `Tiếng Anh: <en>`, then, after a comma and in italics, its scientific or chemical notation when it has one (`Ammonia, NH₃ / NH₄⁺`).
2. **Lead picture BEFORE meaning:**
   - Whenever the term has at least one term-level photo (`images[0]`), draw it **above** the definition paragraph at full column width (`3:2` or natural landscape ratio, rounded `14 pt` on iOS) with its Vietnamese caption and photographer/source credit directly beneath.
   - **Lead vs kind photo rule (16 Nov ruling):** The term's lead photo takes the **widest scene** showing the concept in a tank (e.g. a planted gravel floor for `Nền bể`). Each kind's card takes the **closest photo of the thing itself** (e.g. close-up gravel stones for `Sỏi`).
   - **One-photo-once rule:** A photo shown on a kind's card must **not** appear again in the lead or `others` gallery.
   - If the term has additional term-level photos (`images.slice(1)`), render them directly below the lead photo (2-across grid on phones, 1 across at the accessibility sizes). **A single extra photo** takes the left half and its caption and credit the half beside it, level with its top, on the web and on iOS; at the accessibility sizes it is across the column with its words under it.
   - If the term has **no photos** (bare term such as `Amoniac`), skip directly to the definition with no empty box.
3. **Definition and optional dedicated-page link:**
   - Lead definition paragraph in clear `.body` prose.
   - Where the term links to a dedicated material/equipment page (`p.material`, e.g. `Lũa` → `/vat-lieu/lua/`) or disease/treatment guide (`p.treat`, per `apps/site/src/pages/thuat-ngu/[slug].astro:73-74`), show a prominent inline link row to that page. Only drop duplicated `Nên làm gì` / `Sai lầm hay gặp` sections when that linked page carries the same content; every other term keeps `Nên làm gì` and `Sai lầm hay gặp`.
4. **Jump chips:**
   - Pill chips: one for the kinds section and one for each body section, in the page's order (`Các loại nền`, `Trong bể của bạn`), then `Dùng trong` when any page uses the term. Shown **only** when the kinds section and the body sections make **2 or more**. On iOS they wrap, and `Dùng trong` has its heading's words (`Dùng trong 4 trang`). On the web they are one scrolling line with `Dùng trong` pinned at its end, so there it stays short (`Dùng trong 4`). `Xem thêm`, short and right above `Dùng trong`, and `Nguồn tham khảo` have no chip. Omit on short/bare terms.
5. **Kinds (`Các loại <term>`):**
   - Section heading with total count right-aligned (`5 loại`).
   - **Photo cards first:**
     - Grid of **2 columns across** on phones up to the largest standard text size (`xxxLarge`), collapsing to **1 column** at accessibility sizes (AX1–AX5).
     - Each card (`14 pt` corner radius, grouped secondary surface) holds: `4:3` close-up photo (respecting per-card focal position where set), bold kind name (`Phân nền`), optional English/aka subtitle (`aqua soil`), and a **one-line look description** describing appearance (grain size, shape, colour — never shop use notes). Keep cards concise; full kind prose lives behind the tap.
   - **Photo-less word cards:**
     - Kinds without a photo sit **directly under** the photo grid as compact rows separated by hairlines (kind name, optional aka in secondary text, one-line description, trailing chevron `›`) — never fake grey photo boxes.
6. **Body sections:** Remaining structured sections (`Trong bể của bạn`, `Nên làm gì`, `Sai lầm hay gặp`, etc.) in standard handbook prose typography.
7. **Related terms (`Xem thêm`):**
   - Inset grouped list of related glossary terms where **each row shows both the linked term name and its short definition** underneath (matching `ItemRow` subtitle support in `origin/feat/ios-glossary-related-1205`), plus trailing chevron `›`. Tapping pushes the target term page natively.
8. **Used in (`Dùng trong N trang`):**
   - Grouped by page kind in exact order with per-group counts: **`Hướng dẫn (N)`**, **`Loài cá (N)`**, **`Cây thủy sinh (N)`** (omitting empty groups, matching `thuat-ngu/[slug].astro:42-46, 140` and `app-page.ts:346-350`).
   - Each row displays a `3:2` framed thumbnail (omitted cleanly if that page has no photo), page title, and trailing chevron `›`.
   - Ends with a full-width action row **`Tìm mọi trang nhắc đến <Term> →`** opening site/handbook search pre-filtered for the term.
9. **Sources (`Nguồn tham khảo`):**
   - Show the **first 5** references inline; fold any remaining references behind **`Xem cả <total> nguồn`** (matching web's localized fold label in `thuat-ngu/[slug].astro:161`, expanding in place on tap).
   - **Heading (iOS):** the total always sits in the heading, `NGUỒN THAM KHẢO · 24`, with 5 sources or fewer too.
   - **Rows (iOS):** one grouped card (`14 pt` corners, as `Xem thêm` and `Dùng trong`). Each row is the number, the source's title in the link colour (wrapping, never truncated) and beneath it, in secondary text, the address's host without a leading `www.` and `↗` (`aquariumcoop.com ↗`, `en.wikipedia.org ↗`); the whole row (`≥ 44 pt`) opens the source.
   - **The fold row (iOS)** is the card's last row, full width, `Xem cả 24 nguồn` with a trailing chevron down. Opening it keeps the row and its label where they are, turns the chevron up and puts the rest under it, numbered on from 6; a second tap folds them again, and nothing above the row moves. (The web page hides its fold line once opened.) VoiceOver adds `Đã thu gọn` or `Đã mở rộng`, as a fish page's folds do. With 5 sources or fewer there's no fold row.

## 2. Opened Kind sheet (iOS) / Large kind view (web)

Tapping any photo card **or** word card in `Các loại …` opens the large kind view (native `.sheet` on iOS, lightbox dialog on web):

- **Top bar:** Position counter (`1 / 5`) leading, section title (`Các loại nền`) centred, circular close button (`✕`) trailing.
- **Whole uncropped photo:** If the kind has a photo, display it **whole without cropping** (`scaledToFit` in a dark/neutral frame, `12 pt` corner radius) so grain, texture, or silhouette is never clipped, followed by full caption, author, licence, and clickable source link (`Flickr ↗`, `Wikimedia Commons ↗`). For a kind with no photo, omit the frame and its credit line: the kind's name comes first, right under the top bar.
- **Order:** the counter and the steppers follow the cards as the page shows them, the kinds with a photo first and then those in words (as `glossary-page.ts` orders them), so a term's last word card reads `9 / 9`.
- **Title and complete text:** Large bold kind name (`Phân nền`), optional `Tiếng Anh: …` / `Tên khác: …`, and the kind's **complete** prose text (never truncated; scrollable inside the sheet).
- **Named previous / next steppers:** Anchored at the bottom of the sheet with full `≥ 44 pt` tap targets:
  - **3 or more kinds:** Show both `← <Previous kind>` and `<Next kind> →`, wrapping cyclically from first to last and last to first.
  - **Exactly 2 kinds:** Show only the **other** kind once on its corresponding side (do not repeat the same kind on both left and right buttons): from the first, the second on the right; from the second, the first on the left. At the standard sizes it is half the bar wide and the other half stays empty; a long name wraps to two lines in it. At the accessibility sizes (AX1–AX5) it takes the full width, with its arrow on its own side.
  - **1 kind:** Omit the stepper bar.
  - **Accessibility sizes (AX1–AX5):** always stack the steppers, short names too: the previous kind above the next, each full width, its arrow on its own side, its name whole. At the standard sizes they stay side by side, each half the bar, and a long name wraps to two lines. The kind's text scrolls above them, so they never cover it.
- **Dismissal & focus:** Tapping `✕` or swiping down closes the sheet and restores VoiceOver focus to the card that opened it.

## 3. Data and Accessibility requirements

- **iOS `glossaryDoc` level-2 `PageDoc` compatibility (`apps/site/src/lib/app-page.ts`):** `glossaryDoc` produces shards validated at `PAGE_LEVELS.glossary = 2` (`packages/schema/src/app-page.ts`, `apps/site/test/app-page.test.ts:217-250`). **Keep valid level-2 `PageDoc.blocks`** (with `p.treat` as well as `p.material`) so shipped level-2 iOS clients continue rendering glossary pages natively while ignoring unknown top-level fields. `blocks` keeps the photo **after** the meaning: only the installed apps and the chat read it, and the chat sees a part's first 160 characters, which a caption would fill. The photo comes first in the structure below, which the new app draws. Emit the rich glossary structure (`leadPhoto?`, `otherPhotos[]`, `definition`, `materialLink?`, `treatLink?`, `kinds[]` with `{ id, name, aka?, summary, body, photo? }`, `related[]` with `{ name, path, definition }`, `usedIn` grouped in `Hướng dẫn → Loài cá → Cây thủy sinh` order, and `refs[]`) as optional top-level field(s) on `PageDoc` rather than replacing `blocks` or introducing an unversioned `Block.t`.
- **VoiceOver:** Photo captions and credits are readable; kind cards announce name, aka, look summary, and `"mở chi tiết"`; sheet steppers announce `"Loại trước: <name>"` / `"Loại tiếp theo: <name>"`.
- **Dark mode:** High-contrast card fills (`#1c1c1e` on `#0c0d0e`), links in the app's accent (`#6FD6BE`), hairlines `rgba(235,235,245,0.16)`, photos retain full clarity without dark dimming overlays.

## 4. Parity checklist and required pictures

A PR implementing the iOS glossary term page attaches a `## Parity` side-by-side against `img/glossary.webp` and `img/glossary-more.webp` (where the two differ, as on Nền bể's kinds count and sources, the second holds) on **iPhone 13 Pro Max** (iOS 27.2) and **iPhone 17** (iOS 26.5):

- **Rich term with kinds (`Nền bể` or `Lũa`):** Top with picture before meaning, caption/credit, definition, jump chips, 2-across `Các loại` photo cards + word cards, `Xem thêm` with definitions, `Dùng trong` grouped by kind, folded `Nguồn tham khảo` — Light L, Dark L.
- **A single extra photo (`Lá bàng`, the only term with one today):** its words in the half beside it — Light L; across the column with its words under it — Light AX5.
- **Opened Kind sheet:** Whole uncropped photo + caption/credit, full text, `i / n` counter, named prev/next steppers (and verify 2-kind single-side rule + photo-less kind sheet) — Light L, Dark L.
- **Bare term (`Amoniac` or another photo-less, kind-less term):** Clean title, English/notation, definition directly with no empty image box, no jump chips when `< 2` body sections, `Xem thêm` with meanings — Light L.
- **Largest text (AX5):** `Các loại` collapsed to **1 column**, wrapped kind text and related definitions, stacked sheet steppers with zero truncation — Light AX5.
- **Navigation:** Tap a related term in `Xem thêm` and tap a `Dùng trong` row; verify native push and clean return.
