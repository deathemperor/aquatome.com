# App dashboard: Scoreboard, Fish ID, Content and engine

Spec for the three remaining owner dashboard detail pages in the iOS app: **Scoreboard** (`thanh-cong`), **Fish ID** (`nhan-dien-ca`), and **Content and engine** (`noi-dung`). Together with the overview and generic block rules in [dashboard.md](dashboard.md) and the Readers detail pattern in draft PR `#1900` (`origin/feat/ios-owner-readers-1203`: `OwnerReaders.swift` and the detail-page `OwnerChart.swift` update, not yet merged to `main`), this file gives builders everything needed to build and verify all three pages without guesswork.

> **Supersedes the Nov 7 Fish ID mockup for detail charts:** `img/dash-sections.png` in [dashboard.md](dashboard.md) showed an early floating black pill tooltip over the bars. From the 15 Nov revamp and draft PR `#1900` onward, every detail-page chart places its readout **above** the plot so nothing ever hides a bar.

## Shared detail-page rules

Every detail page reads **`GET /api/owner/sections/{key}`** (with `?period=<key>` for Fish ID and **`GET /api/owner/sections/{key}/tables/{id}`** for folded tables, defined in `protocols/owner-dashboard.openapi.json`, fixtures in `protocols/owner-dashboard-vectors.json`, client in `apps/ios/AquaTomeKit/Sources/AccountSync/OwnerClient.swift`) and follows the same native iOS chrome and typography established by Readers:

- **Chrome and toolbar:** Standard iOS navigation bar with leading back chevron and large title scrolling inline. The owner report button (`OwnerReportToolbarButton`) lives in the **trailing toolbar** — never as a floating button overlapping rows. Sections with `periods` (only **Fish ID**) add the period picker pill (`This week ⌄`) immediately left of the report button.
- **Surfaces and rows:** Grouped background (`.systemGroupedBackground`), white / dark-elevated cards (`14 pt` corner radius, `16 pt` horizontal padding), `11 pt` vertical row padding, uppercase `.footnote` semibold section headers, and `.monospacedDigit()` on every count, currency, percentage, and date figure.
- **Typography and Dynamic Type (AX5):** At standard sizes (L), labels wrap left and figures sit right-aligned on the first baseline. At accessibility sizes (`textSize.isAccessibilitySize`, checked at AX5), every figure stacks cleanly beneath its label, multi-column comparison rows stack into labelled lines (`This week`, `Same point last week`, `All of last week`), and no text truncates.
- **Detail-page charts (`OwnerChart` with detail layout):**
  - **Above-plot readout:** Card title (`.subheadline.weight(.semibold)` secondary), optional period totals line (Growth multi-series charts), then the selected day or week's primary figure and detail line directly above the bars. Never float a pill over the plot.
  - **Plot height & touch:** `64 pt` at standard sizes, `80 pt` at accessibility sizes. Tap or drag across columns to scrub; emit `.sensoryFeedback(.selection, trigger: shown)` when the selected index changes. VoiceOver exposes `.accessibilityAdjustableAction` to step forward/backward by day or week.
  - **Axis labels:** Show every column label up to 8 columns at standard sizes (up to 5 columns at AX sizes), bolding the selected column. Beyond that (12-week charts, 30-day charts, or 7-day charts at AX5), show the first and last labels only; the selected date or week is always stated in the readout above.
  - **Missing vs zero vs partial:**
    - `null` (not counted / not saved / future day): `2 pt` dotted baseline line, paired with a `····· not counted` (or `····· not saved`) legend entry. **Never** draw a missing point as `0`.
    - Measured `0`: `3 pt` muted grey baseline tick (`#c7c7cc` light / `#48484a` dark; red only when marking a fault).
    - Current unfinished day or week (`partialLast` / `today`): softer opacity (`0.72` selected, `0.25` unselected).
  - **Chart colours:** Green (`#2e6b4f` light / `#4fae84` dark), blue (`.blue`), grey (`.gray`), muted context (`#c7c7cc` light / `#48484a` dark), and backing layer (`#dde8e1` light / `#22382e` dark; darkened backing `#606065` / selected `#405F59` where a dark two-layer chart needs stronger separation). **Never** use orange or red for chart series.
- **Semantic tones:**
  - `good` (green): positive comparison deltas and passing scores.
  - `wait` (orange `#b25000` light / `#ffb340` dark): strictly items waiting on the owner (e.g. a Cloudflare/Turnstile browser check).
  - `bad` (red `#c62828` light / `#ff6961` dark): strictly faults, unusable API keys, failed counts, and low quality scores.
- **Shared states:**
  - **First load:** Standard centred progress indicator below the title; never blank white chrome.
  - **Refresh error:** Inline red-tinted alert card (`Couldn't update <Section>.`) keeping the last saved copy underneath; retry via pull-to-refresh or inline retry button. Never overlap rows.
  - **Link tap & return:** Tapping a linked site page (`Owner.Destination.page`) pushes the native handbook page when indexed (or opens in-app browser otherwise). Returning restores the exact scroll position and picked chart day/week.
  - **Closing card:** Every detail page ends with a `"How it's counted"` card assembled client-side from the section's explanatory plain `note` blocks (matching `OwnerReaders.swift` — the API sends plain `note` blocks rather than a separate `"How it's counted"` heading), summarizing the window, time zone (`Asia/Ho_Chi_Minh`, GMT+7), and definitions.

---

## 1. Scoreboard (`thanh-cong`)

![Scoreboard detail mockups: light top, dark tables, picked missing/zero week states, and AX5](img/dash-scoreboard.webp)

**Source contract:** `apps/site/worker/admin/scoreboard.ts`, vector `#5` (`section thanh-cong`) in `protocols/owner-dashboard-vectors.json`. No `periods` menu.

### Screen order and elements

1. **Header & intro note:** Large title `Scoreboard`, trailing report button, and the plain period note (*"Weeks run Monday to Sunday, Vietnam time; this week is … Readers are counted from …, and the weeks before are blank."*).
2. **Key metrics card (`figures`):** Five tiles inside one grouped card:
   - Full-width lead tile: **Readers who found their answer** (large bold value + subtitle explaining search arrival + 30 s or 50% scroll).
   - 2×2 grid below at standard widths (1 column stacked at AX5): **Readers**, **Readers from search**, **Sessions with a next step**, **Shop clicks per 1,000 readers**.
3. **Two 12-week weekly charts:**
   - **`Readers who found their answer` (`w-star`):** Single green series (`partialLast: true`), dotted baseline for `null` weeks before tracking began, muted baseline tick for measured `0` weeks, above-plot readout updating on tap/drag (including explicit `"Not counted"` readout when tapping a `null` week and `"0 readers who found their answer"` on a measured zero week).
   - **`Readers` (`w-readers`):** Green `Readers` bar overlaid on pale `Sessions` (`whole`) backing bar; readout displays the server's `title` and `detail` (`21 readers` / `Week of 2 Nov, so far · 33 sessions`). Legend lists `Readers`, `Sessions`, and `····· not counted` when any week is `null`.
4. **Grouped week-comparison sections:** `Reach`, `Countries, this week`, `Countries, last week`, `Action`, `Coming back`, `Community`, `App`, `Content`, and `Quality guard`.
   - Comparison tables have 4 columns: `Measure`, `This week` (bold value + delta chip when present), `Same point last week`, and `All of last week`.
   - At standard phone width (L), compact column headers (`Measure | This wk | Same pt | Last wk`) fit without horizontal scrolling. At AX5, each measure becomes a stacked block listing `This week`, `Same point last week`, and `All of last week` on their own labelled rows.
   - Country tables use standard two-column `OwnerRow` layout (Country left, monospaced Readers right; `"None yet."` when empty).
5. **Not measured yet & How it's counted:** Plain note cards naming unmeasured items (`AdSense revenue`, `Affiliate commission`, `App installs and weekly users`) followed by the `"How it's counted"` closing card.

---

## 2. Fish ID (`nhan-dien-ca`)

![Fish ID detail mockups: light top with period menu, dark folded tables, zero-call week, and AX5](img/dash-fishid.webp)

**Source contract:** `apps/site/worker/admin/fishid.ts`, `apps/site/worker/admin/pages.ts`, vectors `#15` and `#22`–`#29` in `protocols/owner-dashboard-vectors.json`.

### Screen order and elements

1. **Header & period menu:** Large title `Fish ID`. Trailing toolbar holds the **period picker pill** (`This week` default, `Today`, `7 days`, `30 days`, `<Current month>`) and the report button. Switching periods reloads the section via **`GET /api/owner/sections/nhan-dien-ca?period=<key>`** while keeping the menu accessible even during an empty period.
2. **Lead summary + stacked chart card:** Combined inside one top grouped card under the active period label (`This week so far`, `Today so far`, `7 days to yesterday`, etc.):
   - Three lead figures across at L (stacked vertically at AX5): **Claude calls**, **Claude cost**, **Led to a page**, each with its period-over-period comparison subtitle (`+5% vs last week`). Keep comparison subtitles in **muted secondary** tone (per `pages.ts:327` — never tint higher `Claude cost` green).
   - Hairline divider, then **`Calls by day` (`f-calls`)**: above-plot readout (`17 named` / `Wed 4 Nov · 0 no answer · 0 stopped before Claude`), stacked bars in **green** (`Named`), **blue** (`No answer`), and **muted grey** (`Stopped before Claude`). Selected bar takes a `2 pt` `.primary` outline; future days in the current week draw as dotted missing marks.
   - Caption note below the card: *"Days in your time (GMT+7), weeks Monday to Sunday."*
3. **Zero-call period state:** When the selected period has 0 calls (e.g. start of a quiet week), keep the lead card (`0`, `$0.00`, `—`), keep the `Calls by day` chart visible with muted zero baseline ticks for elapsed days (note: `OwnerChart` currently short-circuits to `Text(chart.empty)` when `chart.isEmpty` is true; detail charts with elapsed measured `0`s must bypass that text-only shortcut so the scrubbable zero ticks remain interactive), keep every day tappable/scrubbable, show an inline plain note (*"No Claude calls in this week yet. Switch periods in the menu above…"*), and keep the period picker enabled.
4. **Anthropic keys (`key`):** Grouped card listing each key (`Key 1` with its key hash prefix subtitle, `Key 2 · workspace`), its state line below, and the **`Since 7:00`** figure on the right (`6 calls`, subtitle `all answered`, per vector `#15`). An unusable key (out of credit, quota/auth fault) uses **`bad` red** for its state line — never orange. Directly below the keys sits the folded row **`Since 7:00, in detail`** (`>` chevron), which pushes `OwnerTableRoute` (`GET /api/owner/sections/nhan-dien-ca/tables/<id>`) with model and fallback/limit/refund counts (vector `#23`).
5. **Guessed often, no page yet:** Ranked list of scientific names in italic (`Betta macrostoma`, `Pethia padamya`) with average confidence subtitle, thin green proportion bar, and monospaced count right (`"None yet."` when empty).
6. **More figures (folded tables):** Five disclosure rows in one card opening dedicated paginated table screens (`OwnerTableRoute`, vectors `#24`–`#29`):
   - `Every period side by side`
   - `Cost by day` (trailing total cost)
   - `Tokens in by day` (trailing total tokens)
   - `Tokens out by day` (trailing total tokens)
   - `Every request` (trailing request count; supports cursor pagination)
7. **How it's counted:** Closing card explaining GMT+7 days, Monday–Sunday weeks, and live token billing.

---

## 3. Content and engine (`noi-dung`)

![Content and engine detail mockups: light quality/totals, dark growth/engine, missing/review notes, and AX5](img/dash-content.webp)

**Source contract:** `apps/site/worker/admin/content-page.ts`, `apps/site/worker/admin/quality.ts`, vector `#8` (`section noi-dung`) in `protocols/owner-dashboard-vectors.json`. No `periods` menu.

### Screen order and elements

1. **Header & build timestamp:** Large title `Content and engine` (wraps to 2 lines at AX5 — never abbreviated) + plain build freshness note (*"From the build of … The engine updates content every 3 hours."*).
2. **Quality (`chat-luong`):**
   - Summary card: **Pages with data**, **Ranked** (`20+ tabs or 100+ impressions in 28 days`), and **Search Console** date window.
   - Five subsections in order: **Rewrite first**, **Decaying**, **Gaps: asked for, not written**, **Best pages**, **Worst pages**.
   - **Scored page rows (`Rewrite first`, `Decaying`, `Best pages`, `Worst pages`):** Display the **linked page title** in app green, its untinted **neutral score badge** (`0–100` from the server's plain `Score` cell, or `"—"` when `score === null` on `Decaying` — **never** use `wait` orange on quality scores, which are not owner-blocked actions) on the top right (below the title at AX5), and the **reason (`Why`)** wrapping underneath so narrow screens and AX5 never clip or sideways-scroll.
   - **`Gaps: asked for, not written` rows:** Three-field layout matching server columns `["Asked for", "From", "Why"]`: unlinked search query or wanted name in bold primary text on the left, source (`Google` or `readers`) in muted secondary text on the right (no score badge), and `Why` wrapping underneath.
   - Tapping a linked page opens the native page (or web page) and returns to the exact scroll position in Content and engine.
3. **Totals (`tong`):** Summary counts (`Items`, `Pages built` with VI/ID/TH/MS breakdown, `Photos on pages`, `Other items`) plus the per-kind language table (`Kind | Items | ID | TH | MS`).
4. **Growth (`tang`):**
   - Two stacked multi-series daily charts using the detail-page above-plot readout:
     - **`New items by day (Vietnamese)` (`n-added`):** Green (`Fish`), blue (`Plants`), grey (`Guides and video guides`).
     - **`New translations by day` (`n-langs`):** Green (`Indonesian`), blue (`Thai`), grey (`Malay`).
   - Both charts display a **compact period-totals line** (`9 days: +42 fish · +8 plants · +15 guides`) directly above the selected-day readout, and draw unrecorded nights (`null`) as `····· not saved`.
   - **`By source, since <date>`** table follows. The nightly-save timing note (*"saved once a night at 3:17"*) moves to **`How it's counted`** at the bottom rather than repeating mid-page.
5. **Engine (`engine`):**
   - When any source is blocked on Cloudflare/Turnstile, show an **orange `wait` banner** at the top of Engine naming the blocked source(s) and date.
   - **`Guides from YouTube videos`:** Lead counts (`Videos to write`, `Written`, `Skipped`, `Failed 3 times` in `bad` red) + 30-day selectable **`Video guides written by day`** bar chart (`n-videos`, first/last axis labels).
   - **`Rewriting old Vietnamese`:** Progress meter bar in app green (`Rewritten`, `Waiting`, `failed` count, percentage right).
   - **`Page sources`:** Server emits 8 columns (`Source`, `Waiting`, `Failed 3 times`, `Blocked`, `Last change`, `Addresses found`, `Made pages`, `Skipped`, per `content-page.ts:190`). Render each source as a stacked card/row showing `Source` + `Last change` on the header line and compact labelled figures (`Waiting`, `Failed`, `Blocked`, `Found`, `Made`, `Skipped`) wrapping cleanly underneath, or use horizontally scrollable `OwnerTable` columns — never silently drop columns.
6. **Missing (`thieu`):**
   - Per-kind missing counts (`Fish`, `Plants`) with **folded** disclosure rows opening full page lists (common and beginner species first).
   - **`Out of search for a low score`:** Summary counts by kind + table of low-score pages (`< 0.75`, tinted **`bad` red** on the failing score) where long multi-line review notes (`Last review`) default to 2 lines and **expand in place on tap** (`OwnerFold`) to reveal the full review note without clipping.
7. **Photos (`anh`), Readers by kind (`doc`), Comments and reader photos (`binh-luan`), Affiliate by kind (`affiliate`), Content sources (`nguon`):** Grouped cards following the standard `OwnerRow` / `OwnerTable` / folded-row patterns, preserving linked page navigation. Keep automated queue counts like `Waiting to copy to media server` in **plain primary/secondary text** — never `wait` orange (no owner action is needed).
8. **How it's counted:** Closing card documenting nightly 3:17 GMT+7 snapshot timing, 30-day reader windows, and review score thresholds (`< 0.75`).

---

## Parity checklist and required pictures

A PR implementing any of these three pages attaches a `## Parity` side-by-side against the boards above plus screenshots on **iPhone 13 Pro Max** (iOS 27.2) and **iPhone 17** (iOS 26.5):

| Page | Required states | Modes & sizes |
| --- | --- | --- |
| **Scoreboard** | Top metrics + both 12-week charts; picked unmeasured (`null`) week readout; measured `0` week vs positive week; grouped Reach/Countries/Action tables; Not measured yet + How it's counted; refresh error state | Light L, Dark L, Light AX5 |
| **Fish ID** | Populated `This week` with period menu + above-plot readout + red key fault; switched period (`30 days`); opened folded table (`Since 7:00, in detail` and one `More figures` table); **zero-call week** empty chart with selectable day & active menu | Light L, Dark L, Light AX5 |
| **Content and engine** | Quality lists (`Rewrite first`, `Gaps`) + Totals; Growth multi-series charts (with period totals + picked day + missing day); Engine orange `wait` alert + 30-day video chart + rewrite meter; Missing folded row + expanded low-score review note; tap a linked page and return preserving picked day and scroll | Light L, Dark L, Light AX5 |
