# Videos in a fish's album

Spec for adding approved YouTube clips and AquaTome silent loops into a species' photo strip, album grid, and full-screen gallery viewer in the iOS app (extending [photo-grid.md](photo-grid.md) and [v2-fish-page.md](v2-fish-page.md)).

![Videos in a fish's album mockups: fish strip, album grid, YouTube slide, loop slide, and AX5](img/album-videos.webp)

## 1. Eligibility, framing, and data contract

- **Order and sources:** Keep the species' existing album photos in their current order, followed by eligible **YouTube clips** showing that fish (`entity.json` `videos`) and eligible **AquaTome loops** (`content/curation.json` `loops`). YouTube is the only external video source for this release.
- **Data contract gap to wire in `schemas.ts` / `PageDoc` / `AppIndex`:**
  - `SpeciesSchema.videos` (`packages/schema/src/schemas.ts`) and `PageDoc`'s `videos` block (`packages/schema/src/app-page.ts`, `apps/site/src/lib/app-page.ts`) currently emit `{ youtubeId, title, durationSec, lang }`. To qualify for the album strip and grid, extend them with optional **`poster`** (`url`, `width`, `height`, `box?` for `PhotoFrame`) and **`channel?`**. A YouTube clip is album-eligible **only** when `poster` is present.
  - AquaTome loops (`LoopSchema` in `packages/schema/src/curation.ts`) carry `{ src, h264?, poster, w, h, seconds, author, title?, licence, licenceUrl, source, frame? }` and are already emitted on `AppIndex.items[].loop` (`apps/site/src/lib/app-index.ts`); expose them on the species' album media list (via `AppIndex.items[].loop` or an optional `PageDoc` field keeping existing `PageDoc.blocks` backward-compatible).
  - In `apps/site/src/lib/species-page.ts` and `apps/site/src/lib/app-page.ts`, count eligible album videos and loops alongside `p.gallery.length` against **`APP_GALLERY_MIN = 6`** (`apps/site/src/lib/gallery.ts`, distinct from web's `GALLERY_MIN = 1`), and emit the strip/media payload even when `p.gallery.length == 0` if ≥ 1 eligible video or loop exists.
- **Poster rule (strict):**
  - A YouTube clip **must** carry an approved extracted frame showing the fish — **never** the uploader's thumbnail (thumbnails carry overlaid text, faces, or hands).
  - An AquaTome loop uses its own `poster` image (`https://media.aquatome.com/loops/<slug>.webp`).
  - Frame the whole fish in every strip tile and grid tile using the existing `PhotoFrame` clearance rules.
  - A video without an eligible approved frame stays out of the album strip and grid (it remains only in the page's existing Video section).
- **Reader photos stay separate:** Reader-submitted photos (`Ảnh bạn đọc`) remain in their own section beneath the species' own media and are never mixed into the species photo or video counts.

## 2. Fish page photo strip (`PhotoRow`)

- **Preview slot placement:** Keep v2's existing 1.6:1 horizontal preview strip (`Species.swift` `PhotoRow`, sitting headless on the hero colour band with its single trailing **`Xem tất cả`** tile — no duplicate top-right link), total preview cap (`PhotoRow.shown`), and photo order. Give the **last preview slot** directly before **`Xem tất cả`** to the **first eligible video**. If the strip was already full of photos, the displaced last preview photo moves into the album grid alongside the other photos.
- **Marks and credit:**
  - **YouTube clip tile:** Translucent centred play mark (`play.fill` in `36 pt` dark circle) + bottom-right duration pill (`5:33`, `.monospacedDigit()`). Channel name sits in secondary caption text underneath the poster (`Aquarium Co-op · YouTube`).
  - **AquaTome loop tile:** Repeat badge (`repeat` symbol + `Loop`) in the corner — no fake duration counter — with author/licence credit underneath (`Andrea Janitzki · CC BY 3.0`).
- **Separate counts and 6-item threshold:**
  - Display photo and video counts separately in the hero media pill and the **`Xem tất cả`** tile: e.g. `9 ảnh · 2 video` (never a blurred total like `11 ảnh`).
  - Count **both** eligible photos and eligible videos toward the 6-item app grid threshold (**`APP_GALLERY_MIN = 6`** in `apps/site/src/lib/gallery.ts`). For example, **5 photos + 1 eligible video** reaches 6 items and opens the full album grid.
- **Empty and video-only states:**
  - **Photos + 0 eligible videos:** Show the existing photo-only strip and grid verbatim; omit the `Video` section heading and omit any video count (`9 ảnh`).
  - **0 photos + ≥1 eligible video:** Show a video-only preview strip (e.g. `1 video`) so keepers can still watch the clip or loop from the top of the species page.
  - **0 photos + 0 eligible videos:** Show no album strip at all.

## 3. Album grid (`PhotoGrid`)

- **Section order:**
  1. **Species photos (`Ảnh <Tên loài>`):** Existing aspect-preserving row layout from [photo-grid.md](photo-grid.md).
  2. **`Video` section:** Placed **below** the species' photos and **above** `Ảnh bạn đọc`, showing all eligible videos in source order.
     - YouTube clips render at **`16:9`** with the play mark, duration pill, video title (up to 2 lines at L, unwrapped at AX5), and channel credit below.
     - AquaTome loops render at their **source aspect ratio** (e.g. `1:1` square) with the repeat mark and author + licence credit below.
     - At standard sizes (L), tiles sit cleanly in a mixed row or 2-across layout respecting their aspect ratios. At accessibility sizes (AX5), every video item stacks **1 column wide** with enlarged play/repeat marks and full unwrapped title and credit.
  3. **Reader photos (`Ảnh bạn đọc`):** Existing reader photo section below `Video`, unchanged.
- **Navigation title:** Shows separate counts (`9 ảnh · 2 video`) when videos are present, or photo count alone (`9 ảnh`) when none are eligible.

## 4. Full-screen gallery viewer (`GalleryViewer`)

Tapping any photo or video in either the fish strip or the album grid opens that exact item in the existing full-screen `GalleryViewer` (dark canvas `#000000`, slide counter `i / n`, top-leading circular close button `✕`).

- **YouTube clip slide:**
  - Opens on the approved `16:9` poster frame with a prominent centred **Play** button (`58 pt` dark glass circle), duration pill, video title, channel name, and a pill action button **`Xem trên YouTube ↗`**.
  - Tapping **Play** starts the embedded `PagePlayer` directly inside that slide.
  - **Playback failure:** Keep the poster visible, show an inline plain message (`"Không mở được video này."`), and keep **`Xem trên YouTube ↗`** active so the keeper can still watch it externally.
  - **Offline:** Show the cached/saved poster; if the keeper taps Play while offline, keep the poster and display an unavailable-offline message without crashing or showing a blank WebView.
- **AquaTome loop slide:**
  - Plays **muted on repeat** automatically while its slide is the active slide, with a **Pause** button (`pause.fill`) placed **beside Close (`✕`)** in the top bar (swapping to **Play** when paused).
  - Below the frame, show the full Creative Commons attribution required by `LoopSchema` (`packages/schema/src/curation.ts`, `docs/curation.md`): **`loop.title`** (when present), **`loop.author`**, clickable licence text linked to **`loop.licenceUrl`** (e.g. `CC BY 3.0 ↗`), `"Cắt từ video gốc"` (noting the cut/loop modification required by CC BY / BY-SA), and clickable **`Nguồn ↗`** linked to **`loop.source`**.
  - **Reduce Motion enabled:** Do **not** autoplay. Open paused on the loop's poster still with a centred **Play** button; tapping Play starts muted repeat, and tapping Pause stops it.
- **Gestures, stop rules, and accessibility:**
  - Photo slides keep all existing pinch-to-zoom, double-tap, and swipe gestures unchanged.
  - Leaving a video or loop slide (swiping to an adjacent slide) or closing the viewer **immediately stops playback** and frees the player.
  - Closing the viewer restores accessibility focus to the exact strip or grid tile that opened it.
  - **VoiceOver:** Every video tile announces item kind (`Video YouTube` or `Video lặp`), title/channel or author, and duration when known (e.g. *"Video YouTube, Cardinal Tetras: What I Learned, Aquarium Co-op, 5 phút 33 giây"*).

## 5. Parity checklist and required pictures

A PR implementing videos in a fish's album attaches a `## Parity` comparison against `img/album-videos.webp` on **iPhone 13 Pro Max** (iOS 27.2) and **iPhone 17** (iOS 26.5):

- **Mixed fish strip (5 photos + 1 video, and 9 photos + 2 videos):** Video in last preview slot before `Xem tất cả`, play/repeat mark, duration, credit under poster, separate counts (`N ảnh · M video`) — Light L, Dark L.
- **Album grid:** Fish photos first, `Video` section (16:9 YouTube + source-ratio loop) below fish photos and above `Ảnh bạn đọc` — Light L, Dark L, Light AX5 (1-column Video stack).
- **YouTube full-screen slide:** Poster + Play + title/channel + `Xem trên YouTube`; active embedded playback; error / offline fallback keeping poster.
- **Loop full-screen slide:** Muted repeat with Pause beside `✕` and licence credit; **Reduce Motion** still frame with Play button.
- **Edge counts:** Photos-only species (no Video heading or video count); video-only species (0 photos + 1 video still shows preview); close viewer restores focus and stops playback.
