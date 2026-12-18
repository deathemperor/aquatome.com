# Videos in a fish's album

Spec for adding approved YouTube clips and AquaTome silent loops into a species' photo strip, album grid, and full-screen gallery viewer in the iOS app (sections 1 to 5), and the YouTube clips into the website's strip and viewer (section 6) (extending [photo-grid.md](photo-grid.md) and [v2-fish-page.md](v2-fish-page.md)).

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

Tapping any photo or video in either the fish strip or the album grid opens that exact item in the existing full-screen `GalleryViewer`.

![A video's slide in the viewer: as it opens, tapped, loading, playing, failed, refused, at AX5, a loop, and the phone turned](img/album-video-slides.webp)

**This board replaces frames 3 and 4 of the first one.** They drew a clock, `✕` at the top left and the counter at the top. The viewer has none of that, as the owner chose on 11 Nov (`PhotoViewer.swift`): black in light and dark, no clock, `✕` at the top right, and the counter and the strip only after a tap. A video's slide keeps it so.

- **YouTube clip slide (step one), as it opens:**
  - The approved `16:9` poster, the screen's full width and centred in its height, with a centred **Play** (`58 pt` dark circle) and the duration. A poster that isn't on the phone and can't be fetched leaves its place in the app's own dark fill, Play still on it.
  - Under it, always: the video's title (up to 2 lines at L, whole at AX sizes), `Aquarium Co-op · YouTube` (the channel; with no channel, `YouTube`), and the pill **`Xem trên YouTube ↗`**. They stand on the black, over no picture, so they need no tap, and the photos' credit line at the foot isn't shown on this slide.
  - A tap on the black shows and hides the counter (`10/11 · 9 ảnh · 2 video`) and the strip at the foot, as on a photo. In the strip a video's thumbnail is its poster with a small play mark. There is no pinch or double-tap zoom on a poster.
- **Play tapped:**
  - Play and the duration go; the poster stays with a large white spinner, and YouTube's player takes its exact place only once it says it's playing (`PagePlayer.playing`), so YouTube's own thumbnail never shows.
  - **While it plays:** nothing of ours lies over the player. `✕`, the title, the channel and `Xem trên YouTube ↗` stay where they were; pause, time and captions are YouTube's own controls.
  - A drag that starts on the player is the player's (its time bar), so it neither turns the page nor pulls the viewer down. The black around it does both.
  - When it has played to its end, the poster and Play come back. Play starts it again.
  - No `Toàn màn hình` here: the viewer already is. **Turned sideways**, the player is the largest `16:9` that fits inside the safe area with `✕` and its margins (`68 pt` on each side) clear of it. The words and the YouTube link give way to it, and while it plays a tap brings nothing over it. Not playing, a tap shows them over the foot on the photos' dark fade.
- **It didn't come, or there's no network** (`PagePlayer.failed`; one state, since the player can't tell them apart): the poster and Play again, and under the poster, above the title, the page player's own sentence in `Color.warning`: **`Không mở được video. Kiểm tra mạng rồi thử lại.`** Play tries again, and `Xem trên YouTube ↗` still works. Sideways, the sentence shows over the foot with the other words, without a tap.
- **YouTube won't play it in an app** (`PagePlayer.refused`): under the poster, in the secondary colour, **`Video này chỉ xem được trên YouTube.`** The disc turns from Play to `arrow.up.right`, as a tap now leaves the app, and `Xem trên YouTube ↗` turns solid white. Both open the video there.
- **One player at a time:** the viewer has a `PagePlayer` of its own, and a video playing in the page under it pauses as the viewer opens.
- **AX1–AX5:** the poster moves up to just under `✕`, and the poster and its words scroll together, with the counter and the strip last in the same scroll, always shown. Nothing lies over the words. Pulling down closes the viewer only from the scroll's top.
- **AquaTome loop slide (step two):**
  - Plays **muted on repeat** automatically while its slide is the active slide, with a **Pause** button (`pause.fill`) just **left of Close (`✕`)** at the top right, the same circle, `8 pt` apart (swapping to **Play** when paused). No badge over the picture.
  - Below the frame, show the full Creative Commons attribution required by `LoopSchema` (`packages/schema/src/curation.ts`, `docs/curation.md`): **`loop.title`** (when present), **`loop.author`**, clickable licence text linked to **`loop.licenceUrl`** (e.g. `CC BY 3.0 ↗`), `"Cắt từ video gốc"` (noting the cut/loop modification required by CC BY / BY-SA), and clickable **`Nguồn ↗`** linked to **`loop.source`**.
  - **Reduce Motion enabled:** Do **not** autoplay. Open paused on the loop's poster still with a centred **Play** button; tapping Play starts muted repeat, and tapping Pause stops it.
- **Gestures, stop rules, and accessibility:**
  - Photo slides keep all existing pinch-to-zoom, double-tap, and swipe gestures unchanged.
  - Leaving a video or loop slide (swiping to an adjacent slide) or closing the viewer **immediately stops playback** and frees the player.
  - Closing the viewer restores accessibility focus to the exact strip or grid tile that opened it.
  - **VoiceOver:** Every video tile announces item kind (`Video YouTube` or `Video lặp`), title/channel or author, and duration when known (e.g. *"Video YouTube, Cardinal Tetras: What I Learned, Aquarium Co-op, 5 phút 33 giây"*). In the viewer, Play reads `Phát video: <title>`, the spinner `Đang tải video` (new), the pill `Xem trên YouTube: <title>` as a link, and a video's thumbnail in the strip `Video 10 trên 11` (new). The failure and refused sentences are announced as they appear, and VoiceOver stays on the disc.

## 5. Parity checklist and required pictures

A PR implementing videos in a fish's album attaches a `## Parity` comparison against `img/album-videos.webp` (its frames 1, 2 and 5) and `img/album-video-slides.webp` on **iPhone 13 Pro Max** (iOS 27.2) and **iPhone 17** (iOS 26.5):

- **Mixed fish strip (5 photos + 1 video, and 9 photos + 2 videos):** Video in last preview slot before `Xem tất cả`, play/repeat mark, duration, credit under poster, separate counts (`N ảnh · M video`) — Light L, Dark L.
- **Album grid:** Fish photos first, `Video` section (16:9 YouTube + source-ratio loop) below fish photos and above `Ảnh bạn đọc` — Light L, Dark L, Light AX5 (1-column Video stack).
- **YouTube full-screen slide**, against `img/album-video-slides.webp`: as it opens, tapped, loading, playing, playing sideways, failed (with the network off), refused, and the failure at AX5.
- **Loop full-screen slide** (step two), against the same board: muted repeat with Pause left of `✕` and licence credit; **Reduce Motion** still frame with Play button.
- **Edge counts:** Photos-only species (no Video heading or video count); video-only species (0 photos + 1 video still shows preview); close viewer restores focus and stops playback.

## 6. The website

![A fish's album videos on the website: the strip at rest and at its end, the viewer, playing, with no network, and on a computer](img/album-videos-site.webp)

Built after the app's step one, with the same data: a clip is in the album only with its approved frame, and photos keep their order, the videos after them. YouTube clips only. A loop comes with the app's step two, in a drawing of its own. The page's `Video` section stays at the foot as it is.

- **Strip** (`GalleryStrip.astro`):
  - The first video takes the strip's eighth place, or the place after the last photo when there are fewer. The photo it moves out is still in the viewer. The tile is the approved frame in the strip's own tile, with a white Play disc (`30 px`) and the length at the bottom right.
  - The button says both: `Xem tất cả 29 ảnh, 1 video`, each number kept on its word's line. With no video it stays `Xem tất cả 29 ảnh`. The heading, where it shows, is `Ảnh và video <name>`. When the button shows is decided as today, a video's tile counted like a photo's.
  - A page with no photo but its head, and a video, shows the strip with the video alone.
  - Without scripts the tile is a link to the video on YouTube.
- **Viewer** (`photo-viewer.ts`), its own buttons, gestures and colours unchanged:
  - A video's slide is the poster at `16:9`, as large as the stage allows, with a white Play disc (`60 px`) and the length. It doesn't zoom. A tap on it plays; a swipe on it steps.
  - Under it, where a photo has its caption and credit: the video's title, then `Video: <channel> trên YouTube · 30/30`, the channel a link to the video on YouTube. With no channel: `Video trên YouTube`, all of it the link.
  - Play puts YouTube's player in the poster's place, the same embed as the `Video` section's. Nothing of ours lies over it. A swipe that starts on the player is YouTube's; the step buttons, the black around it and `✕` work as before. Stepping away or closing takes the player out, so it stops.
  - YouTube's own message says when it won't play a video here. The channel's link still goes there.
  - Play tapped with no network (`navigator.onLine` is false): the poster stays, and a line under the title says `Không có mạng: thử lại khi có mạng.`, the site's own words, in `#ff9b7f` in both themes, read out as it appears. It goes at the next tap on Play or step.
- **Address:** a video's is `#v1`, `#v2`, beside the photos' `#a1`. Videos come after the photos, so a number counted through both would move each time a photo is added, and a shared link would open something else.
- **Screen readers:** the tile and Play read `Phát video: <title>`. The player takes the focus when it comes, and closing gives it back to the tile.
- **Proof** (the PR's `## Parity`): the six frames of the board, light and dark for the strip, on a phone and a computer, and one at the browser's 200% zoom for the viewer's words.
