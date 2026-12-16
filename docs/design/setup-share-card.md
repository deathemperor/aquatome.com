# Tank setup share picture (web calculators)

Spec for the one-tap shareable setup image exported from AquaTome's two tank-planning calculators:

- **Fish-mates (`/cong-cu/nuoi-chung/`):** `apps/site/src/pages/cong-cu/nuoi-chung.astro`
- **Tank-size (`/cong-cu/the-tich-be/`):** `apps/site/src/pages/cong-cu/the-tich-be.astro`

Built to give hobbyists a crisp, readable specification card they can drop straight into Zalo, Facebook groups, Messenger, or save to their phone camera roll alongside the shared URL from `CopyLink` (`#1940`), earning organic brand familiarity and return visits without posting anything outside the browser.

![Tank setup share picture mockups: Fish-mates compatible 3-species, conflict and overstocked 6-species, single-species stocking, Tank-size box with water line, Tank-size flat-back hexagon, and on-page light and dark action bars](img/setup-share-card.webp)

> **Scope & guardrails:** Generated 100% locally in the reader's browser via HTML `<canvas>`. Makes **zero** third-party network requests, sends nothing to any server or social platform, stores no PII, and embeds **zero** third-party species photos (avoiding CC BY-NC, Unsplash referral, and publisher-permission redistribution conflicts as well as cross-origin canvas tainting).

## 1. Canvas format, palette, and typography

Both tools export a single **1:1 PNG at `1080 × 1080 px`** (`image/png`), sized to stay large and crisp inside phone-first Zalo and Facebook group feeds without horizontal squishing or awkward feed cropping.

### Fixed field-handbook palette (always light archival paper)

Exported PNGs **always** render on the warm light field-handbook palette—even when the reader's browser is in dark mode—so the saved image stays legible on both light and dark chat backgrounds without dissolving into dark chat bubbles or looking washed out on white feeds.

| Role | Token / Value | Contrast on `#fbf8f1` / `#f3eee3` |
| --- | --- | --- |
| Outer canvas ground | `#f3eee3` (`--c-paper`) with `1 px` `#d9d0bd` inset border | — |
| Card / plate fill | `#fbf8f1` (`--c-plate`) with `1 px` `#d9d0bd` (`--c-rule`) border | — |
| Primary ink | `#1d2a22` (`--c-ink`) | `14.1:1` / `12.9:1` |
| Secondary ink | `#4d5a52` (`--c-ink-soft`) | `6.8:1` / `6.3:1` |
| Faint metadata ink | `#5f6b63` (`--c-ink-faint`) | `5.3:1` / `4.8:1` |
| Wordmark | `Aqua` `#0a1a1d` (`--c-blackwater`) + `Tome` `#1d5b60` (`--cloth-care`) | `16.8:1` / `7.3:1` |
| Compatible / safe / light & ok stocking | `#2f6b4f` (`--c-moss`); banner fill `rgba(47, 107, 79, 0.09)`, border `rgba(47, 107, 79, 0.36)` | `5.9:1` / `5.4:1` |
| Full stocking (`85–100%`) | Bar `#c9a227`; text `#7d5b04` | `5.9:1` / `5.4:1` |
| Conflict / caution / overstocked (`> 100%`) / glass `> 19 mm` | `#a0522d` (`--c-cardinal`); banner fill `rgba(160, 82, 45, 0.09)`, border `rgba(160, 82, 45, 0.38)` | `5.3:1` / `4.9:1` |
| Unsure / missing data | `#4d5a52`; banner fill `rgba(77, 90, 82, 0.08)`, border `#d9d0bd` | `6.8:1` |
| Blueprint water & glass | Water fill `rgba(29, 91, 96, 0.16)`, meniscus `#1d5b60` (`3.5 px`), plan tint `rgba(29, 91, 96, 0.08)`, substrate band `rgba(160, 126, 76, 0.22)`, glass outline `#1d2a22` (`4 px`), engineering grid `rgba(29, 42, 34, 0.05)` | — |

### Typography & grid

- **Fonts:** Wait briefly for `document.fonts.ready` (with a `400 ms` timeout so offline or slow loads never block export), then draw with the page's loaded `'Newsreader Variable', Georgia, serif` (bold `700`, native in its `200–800` axis) for wordmark, verdict headline, and hero volume numbers, and `'Be Vietnam Pro', system-ui, sans-serif` (weights `400`, `500`, and `600`—the three weights registered in `fonts-vi.css`—using `600` for bold sans labels so browsers never synthesize faux-bold over stacked Vietnamese/Thai diacritics; align numeric columns by layout rather than relying on CSS `tabular-nums`, which Canvas 2D `ctx.font` ignores on detached canvases).
- **Diacritics & four languages (`vi`, `id`, `th`, `ms`):** Keep line height `≥ 1.35×` and generous vertical cell padding so Vietnamese stacked marks (`ế`, `ộ`, `ử`, `ặ`) and Thai tone/vowel marks (`ằ`, `ี้`, `ื้`) never clip. Wrap long strings with `Intl.Segmenter(lang, { granularity: 'word' })` (falling back to whitespace/character wrapping) so spaceless Thai text breaks cleanly at word boundaries.
- **Outer frame:** `48 px` horizontal padding (`984 px` inner measure), `44 px` top padding, `36 px` bottom padding, `22 px` vertical spacing between sections, `20 px` card radius (`16 px` inner cells, `14 px` count pills).

### Shared header & footer

- **Header (`68 px` height, `1 px #d9d0bd` bottom rule):**
  - Left: Same-origin `/favicon.png` mark (`48 × 48 px`, rounded `12 px`; if offline/load fails, draw a simple inline vector leaf-fish silhouette in `#1d5b60`—never throw or abort export) beside `AquaTome` wordmark (`38 px` Newsreader bold).
  - Right: Tracked uppercase tool kicker (`19 px`, `600`, `0.07em`, `#4d5a52`) — localized equivalent of `KIỂM TRA CÁ NUÔI CHUNG` or `THỂ TÍCH BỂ CÁ` — plus a rounded `#fbf8f1` shape pill (`Chữ nhật`, `Lục giác lưng phẳng`, etc.) on the tank-size card.
- **Footer (`58 px` height, `1 px #d9d0bd` top rule):**
  - Left: Clean localized path without protocol or query string, computed from `aquatome.com${location.pathname.replace(/\/$/, '')}` (e.g. `aquatome.com/cong-cu/nuoi-chung`, `aquatome.com/id/alat/volume-akuarium`, `22 px` `600` `#2f6b4f`). **Never** print raw `?ca=...` or `?hinh=...` query strings or a QR code onto the card (the companion `Chép link` button and Web Share `url` carry the live interactive address).
  - Right: Localized handbook descriptor (`Cẩm nang cá cảnh & thủy sinh`, `20 px`, `#5f6b63`).

## 2. Fish-mates share card (`/cong-cu/nuoi-chung/`)

Sections render top to bottom inside the `984 px` measure, matching the live outputs of `checkTankmates`, `verdictOf`, `warningsOf`, `stocking`, and `stockingNotes`:

1. **Header bar:** Mark + `AquaTome` left; `KIỂM TRA CÁ NUÔI CHUNG` right.
2. **Verdict banner (answer first):**
   - **2–6 chosen species:** Left `32 px` stroke icon matching `MARK[v.level]` (`yes` check circle, `care` warning triangle, `no` cross circle, `unsure` question circle) + Newsreader bold `v.head` (`31 px`) in the verdict's semantic tone, with reason/warning copy underneath (`22 px`, `#1d2a22`, capped at **2 concise lines**).
     - `yes`: single summary line from `v.reasons`.
     - `care` / `no` / `unsure`: top 2 distinct warnings from `verdictOf` / `warningsOf` (most serious first: predation → parameter clash → temperament / fin nipping → data gaps); if more warnings exist, end line 2 with muted `(+ N lưu ý trên web)` *(draft string)* so 6 conflicting fish never overflow the `1080 × 1080` frame.
   - **1 chosen species (`chosen.length === 1`):** Neutral `#fbf8f1` banner with fish outline icon, headline `Mật độ bể · 1 loài` *(draft)*, and sub-line `{count} con {name} · Thêm loài thứ 2 trên web để so nuôi chung.` *(draft)* — never fabricates a compatibility verdict.
3. **Shared water parameters strip (`3` equal cards, `16 px` gap):**
   - `NHIỆT ĐỘ`, `PH`, `ĐỘ CỨNG (DGH)` with values formatted via `Intl.NumberFormat(lang, { maximumFractionDigits: 1 })`:
     - Overlap present: value in `#2f6b4f` (`23–25 °C`, `6–7,4`, `1–10`). If `p.missing.length > 0` while `chosen.length - p.missing.length >= 1`, add tiny muted sub-line `Thiếu {n} loài` *(draft, `18 px` `#5f6b63`)* underneath so missing data is never mistaken for verified overlap.
     - No overlap (`chosen.length - p.missing.length >= 2 && !p.shared`): `Không có` in `#a0522d` with cardinal tint border (`rgba(160, 82, 45, 0.42)`).
     - All species missing that field: `—` in `#5f6b63`.
4. **Stocking meter panel (`#fbf8f1` plate):**
   - **Valid dimensions (`l > 0 && w > 0 && h > 0`) and ≥ 1 sized species:**
     - Top line: left `{pct}% · {LEVEL[level][0]}` (`28 px` `600`: `#2f6b4f` for `light`/`ok`, `#7d5b04` for `full`, `#a0522d` for `over`); right `Bể {l} × {w} × {h} cm · ~{water} lít nước` (`21 px`, `#4d5a52`).
     - Meter track (`18 px` tall, full inner width, pill radius): fill width `Math.min(100, percent / 1.5)%` (`#2f6b4f` / `#c9a227` / `#a0522d`) with a `4 px` `#1d2a22` vertical tick at `66.67%` (`100%` benchmark, matching `#st-out .meter`) and `100%` micro-label underneath.
     - Meta line (`20 px`): when `tooShort` or `school` notes exist, show up to 2 short stocking warnings in `#a0522d` (`Cá đĩa cần bể dài từ 120 cm · Cá tứ vân cần bể dài từ 80 cm`); else if filter `flow` is entered (`r.turnover !== undefined`), show `Lọc {flow} L/h ({turnover}×/giờ)` (turning `#a0522d` if `< 4×` or `> 10×`) + concise `LEVEL[level][1]` advice; when `flow` is omitted and no stocking warnings apply, omit the `Lọc … ·` prefix and show only `LEVEL[level][1]`.
   - **Invalid/empty dimensions:** Single compact muted line (`Chưa nhập kích thước bể`) — never draws `0%` or `NaN`.
   - **No species with `sizeCm`:** Single compact muted line (`Chưa có kích thước cá để ước mật độ`) — matches `tank-check.ts:101-103`.
5. **Chosen species roster (`LOÀI TRONG BỂ (N)` left, `{sum} con` right):**
   - **1–3 species → 1-column grouped plate** (`#fbf8f1` with `1 px #e7e0cf` inner dividers): Vietnamese name (`25 px` `600`), italic scientific name (`20 px` `#5f6b63`, omitted when `!sciBeside(name, scientificName)`), adult size (`{sizeCm} cm`, omitted when unknown), and right-aligned count pill `×{count}` (`23 px` `600` `#2f6b4f` on `#f3eee3` pill). For 1-species cards, also include `Đàn từ {schoolMin} con` and `Bể từ {tankCm} cm` when known, plus the subtle adult-size footnote below the plate.
   - **4–6 species → 2-column × up to 3-row card grid** (`16 px` horizontal gap, `12 px` vertical gap, `484 px` cell width): single-line ellipsized Vietnamese name (`22 px` `600`), second line italic scientific name + `· {sizeCm} cm` (`18 px` `#5f6b63`), trailing `×{count}` pill. Guarantees all 6 species fit comfortably inside `1080 × 1080 px` with zero overlap or clipping.
6. **Footer bar:** `aquatome.com/<localized-path>` + handbook tagline.

## 3. Tank-size share card (`/cong-cu/the-tich-be/`)

Sections render top to bottom inside the `984 px` measure, matching the live outputs of `shapeVolume`, `WATER_SHARE`, `glassThickness`, `glassKg`, and the ready-made weight formula (`the-tich-be.astro:38`):

1. **Header bar:** Mark + `AquaTome` left; `THỂ TÍCH BỂ CÁ` + localized `SHAPES[id].name` pill right.
2. **Proportional blueprint diagram plate (`984 × 408 px`, `#fbf8f1` fill with `24 px` engineering grid):**
   - Split vertically by a dashed `#d9d0bd` divider into two orthographic views:
     - **Left pane (`54%` width) — `MẶT BẰNG (NHÌN TỪ TRÊN)`** (or `MẶT BẰNG (LƯNG ÁP TƯỜNG Ở TRÊN)` for asymmetric wall-backed shapes): draws the user's selected shape across **all 12 `ShapeId` values** (`chu-nhat`, `lap-phuong`, `luc-giac`, `bat-giac`, `luc-giac-lung`, `tru`, `nua-tru`, `goc-tron`, `elip`, `goc-ngu-giac`, `chu-l`, `goc-tam-giac`) with the flat back edge at the top (matching `the-tich-be.astro`'s `ICON` orientation).
       - Scale proportionally to the user's entered dimensions, clamping the rendered bounding-box aspect ratio to `[0.25, 4.0]` so extreme shapes (e.g. `300 × 20 cm`) remain legible while dimension labels always display the exact entered numbers in the active unit (`cm` or `in`).
       - Keep at least `24 px` clearance between glass outlines and external dimension tick lines so labels never overlap or graze the tank stroke.
       - Caption beneath the plan: footprint summary (e.g. `Đáy 60 × 30 cm (1.800 cm²)` or `Kính hông 22 cm · Kính trước 50 cm`).
     - **Right pane (`46%` width) — `MẶT ĐỨNG (MỰC NƯỚC)` / `MẶT ĐỨNG (ĐẦY BỂ)`:** draws the proportional front elevation (aspect ratio clamped to `[0.35, 2.5]`):
       - Outer glass box (`4 px #1d2a22`), vertical facet seam lines (`0.35` opacity) for angled/polygonal fronts (`luc-giac`, `bat-giac`, `luc-giac-lung`, `goc-ngu-giac`), subtle bottom `15%` sand-tint substrate reference band, translucent teal water fill, and `#1d5b60` surface line.
       - When custom `fill < height`: fill height is exact `fill / height` of the box; place the teal dashed `fill` callout cleanly on the **left** side of the elevation box (`32 cm`) and the total height callout (`Cao 36 cm`) on the **right** side so dimension lines never cross.
       - When `fill` is omitted (`đầy bể`): fill to `94%` rim margin with total height on the right (`Cao 45 cm`) and `Mực nước đầy (45 cm)` below.
3. **Hero volume lockup:**
   - Primary line: Newsreader bold **`{litres} lít`** (`66 px` `#1d2a22`) + baseline-aligned **`({gallons} gallon Mỹ)`** (`28 px` `#4d5a52`).
   - Secondary line: when `v.filled !== undefined`, **`Tới mực nước {fill} {unit}: {filled} lít`** (`25 px` `600` `#1d5b60`); otherwise `{SHAPES[id].name} · Diện tích đáy {area} cm²` (`22 px` `#5f6b63`; since `SHAPES[id].area(d)` always computes in `cm²`, when `unit === 'in'` keep `cm²` matched to the number or convert via `÷ 2.54²` to `in²`).
4. **Adaptive metrics strip (`#fbf8f1` cards, zero empty slots):**
   - **Box shapes (`chu-nhat`, `lap-phuong`) with `glass.order != null` (`3` equal cards):**
     1. `Nước thực tế`: **`~{water} lít`** (`~{water} kg nước · 85% sau nền & đá lũa`, where `water = (v.filled ?? v.litres) * WATER_SHARE`).
     2. `Kính đề xuất`: **`{glass.order} mm`** (`Tối thiểu {glass.min} mm · Kính ~{glassMass} kg`).
     3. `Nặng khi đầy`: **`~{totalKg} kg`** (`Nước, kính & ~15% nền (chưa tủ)`, matching `the-tich-be.astro:38`: `Math.round((water + glassMass + v.litres * 0.15 * 1.6) / 5) * 5`).
   - **Box shapes with `glass.order === null` (`> 19 mm`, `3` equal cards):**
     1. `Nước thực tế`: **`~{water} lít`**.
     2. `Kính đề xuất` (cardinal `#a0522d` border & value): **`> 19 mm`** (`Tối thiểu {glass.min} mm · Để thợ tính`).
     3. `Kích thước lòng bể`: **`{l} × {w} × {h} {unit}`** (`Cần kính dán nhiều lớp hoặc giằng`).
   - **Non-box shapes (the other `10` shapes, `2` equal cards):**
     1. `Nước thực tế`: **`~{water} lít`** (`~{water} kg nước · 85% sau nền, đá lũa và chừa mép`).
     2. `Kích thước lòng bể`: primary dimensions on the value line (e.g. `80 × 40 × 45 cm` or `Ø 40 × 50 cm`) and secondary shape fields from `SHAPES[id].fields` underneath (`Kính trước 50 cm · Kính hông 22 cm`).
5. **Micro-disclaimer (`19 px` `#5f6b63`):** `Đo lòng bể (trừ độ dày kính) · Kính thường (kính nổi), hệ số an toàn 3,8.` (for non-box shapes: `Đo lòng bể (trừ độ dày kính) · Bể không phải hình hộp cần hỏi thợ về độ dày kính.`).
6. **Footer bar:** `aquatome.com/<localized-path>` + handbook tagline.

## 4. On-page controls, interaction, and technical constraints

- **Placement & styling:** Add an opt-in prop on `CopyLink.astro` (e.g. `shareImage?: boolean`, default `false` so `/cong-cu/du-toan-be/` stays unchanged without rendering an unwired button) to render a sibling secondary outline pill button **`Lưu ảnh`** *(draft; add localized `id`/`th`/`ms` strings and run `node apps/site/scripts/i18n-client.mjs`)* directly beside `Chép link` inside the existing `.copy-link` flex row on `/cong-cu/nuoi-chung/` and `/cong-cu/the-tich-be/` (above `SaveToTank`).
  - Matches `CopyLink.astro`'s exact pill geometry and theme tokens (`min-height: 2.75rem` / `44 px`, `border-radius: 999px`, `border: 1px solid var(--c-rule)`, `background: var(--c-plate)`, `color: var(--c-ink)`, `2px solid var(--c-focus)` on `:focus-visible`, `16 × 16` stroke image icon `aria-hidden="true"`).
  - Adapts automatically to Light (`#f3eee3` / `#fbf8f1`) and Dark (`#0b1a1e` / `#11262b` / `#6fd6be`) page modes.
  - Wraps cleanly (`flex-wrap: wrap`) on narrow `360 px` phones in longer Indonesian, Thai, and Malay labels with zero sideways scroll.
  - Shown/hidden in lockstep with `CopyLink` (`hidden` when inputs are incomplete or invalid); never visible in `Accept: text/markdown` copies (`<button>` is stripped by `markdown.ts`).
- **Lazy loading (Lighthouse `50 KB` JS budget):** Keep the `<canvas>` renderer in its own module loaded via dynamic `import(...)` on the first click of `[data-share-image]`. Initial page load adds only the button markup and tiny click wiring (`< 0.5 KB`), keeping both calculator pages comfortably under `lighthouse.spec.ts`'s `50 KB` JS budget and `0.1` CLS budget (`the-tich-be.astro` renders the row visible on initial load via `shown`).
- **Share & download behavior:**
  1. Guard against double clicks while rendering (`button.disabled = true` / `aria-busy="true"` until export settles).
  2. Export `1080 × 1080` PNG blob (`canvas.toBlob(cb, 'image/png')`) with sanitized ASCII filename `aquatome-nuoi-chung-{l}x{w}x{h}.png` (or `aquatome-nuoi-chung.png` without valid dims) and `aquatome-the-tich-{shape}.png`.
  3. If `navigator.canShare?.({ files: [file], title: document.title, url: location.href })` is true, call `navigator.share({ files: [file], title: document.title, url: location.href })`; else if `navigator.canShare?.({ files: [file] })` is true (browsers/Android targets that accept files without a combined URL), call `navigator.share({ files: [file], title: document.title })`. Treat `AbortError` silently (clear status, no error); on any other share error, fall back to direct download.
  4. Otherwise trigger `<a download>` via `URL.createObjectURL(blob)` (revoking the URL after a short delay such as `setTimeout(..., 1000)` so Safari/Firefox never race download start) and announce **`Đã lưu ảnh`** *(draft)* in the shared polite `role="status"` region for `3 s` (clearing immediately if any input changes). If canvas/blob export fails, announce **`Không tạo được ảnh.`** *(draft)* in `--c-cardinal`, and ensure `initCopyLink`'s `reset()` clears that error class/style before subsequent `Đã chép` / `Đã lưu ảnh` announcements.

## 5. Verification and parity checklist

A PR implementing the setup share picture attaches before/after screenshots (`apps/site/e2e/page-shots.mjs`) and exported PNG captures verified against `img/setup-share-card.webp`:

- **On-page controls (phone `412 px` & desktop `1280 px`, Light & Dark, plus `vi` / `id` / `th` / `ms`):** `Chép link` and `Lưu ảnh` aligned cleanly above `Lưu vào Bể của tôi`, `≥ 44 px` height, zero sideways scroll, hidden when inputs are empty/invalid, and absent from `Accept: text/markdown`.
- **Fish-mates PNG (`1080 × 1080 px`):**
  - Compatible 3-species setup with filter (`yes`, `ok`, 1-column roster).
  - Conflict & overstocked 6-species setup (`no`, `over`, 2-column dense grid, `Không có` parameter cell, `Thiếu N loài` note, capped 2-line warning with `(+ N lưu ý trên web)`).
  - Single-species setup (`1 loài`, no fake compatibility verdict) and invalid-dimensions / unsized-species fallback (no `0%` or `NaN`).
- **Tank-size PNG (`1080 × 1080 px`):**
  - Rectangular box with custom water line (`fill < h`, 3 metric cards, non-crossing `fill` and `Cao` callouts).
  - Box with `glass.order === null` (`> 19 mm` cardinal warning card).
  - Non-box shape (e.g. `luc-giac-lung` or `tru`, proportional plan + 2-card metric strip, no blank glass card) and `inch` unit switch.
- **Thai / Indonesian / Malay PNG check:** No clipped diacritics/tone marks and clean word-boundary wrapping (`Intl.Segmenter`) on long translated labels.
- **Checks:** `pnpm test`, `pnpm typecheck`, Playwright e2e journey verifying PNG blob dimensions (`1080 × 1080`, `image/png` header), download/share fallback, and `E2E_LIGHTHOUSE=1` staying within the `50 KB` JS budget on `/cong-cu/nuoi-chung/` and `/cong-cu/the-tich-be/`.
