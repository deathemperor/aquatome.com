# Videos in a fish's album

A fish's album shows its videos after its photos: in the app (sections 1 to 5) and on the website (section 6). Step one is
YouTube clips, played only when tapped. Step two is AquaTome's own silent loops. It adds to [photo-grid.md](photo-grid.md)
and [v2-fish-page.md](v2-fish-page.md): what isn't said here stays as it is there.

![A fish's page and its photo grid with videos: the count on the photo, the row at the video and at its end, a fish with fewer than six in all, the grid's title, one video, four videos in dark, and the largest text](img/album-videos.webp)

## 1. Which videos, and the data

- **A YouTube clip is in the album only with an approved frame**: a still of the video itself that shows the fish, never the
  uploader's thumbnail, which often has words, faces or hands on it. A clip without one stays in the page's `Video` section
  alone. That section stays as it is, with every video.
- **Which clips, in what order:** those the page's `Video` section has in that language (`videos`, `species-page.ts`), in its
  order, less the ones with no frame.
- **The data to add:**
  - In the species file, each video gets an optional `poster` (`url`, `width`, `height` and, where the fish is known, its
    `box`) and an optional `channel` (`SpeciesSchema.videos`, `packages/schema/src/schemas.ts`).
  - In the page the app reads (`PageDoc`), one optional field beside `blocks`: `album: { videos: [{ youtubeId, title,
    durationSec, channel?, poster }] }`, `poster` written as any other picture there. Older builds ignore a field they don't
    know.
- **Photos and videos together count toward the six** an album page needs in the app (`APP_GALLERY_MIN`). So the site sends
  the `gallery` block when there is at least one photo and six in all.
- **Readers' photos** stay a part of their own, never in either count.

## 2. The fish's page

Where `Species.swift` draws it. A page drawn by `NativePage.swift` keeps its photos alone in step one: its row, its counts and
the grid and viewer it opens have no videos.

**Six or more in all, with at least one photo** (frames 1 to 3):

- The first video takes the row's last place before the `Xem tất cả` tile. The row holds six (`PhotoRow.shown`): five photos
  and the video, or fewer photos and the video. The photo it moves out, and the other videos, are in the grid.
- The tile is the photos' own: 1.6:1, the frame by the same rule (`V2Photo`, the fish whole), with a `36 pt` dark disc and a
  white `play.fill` in its middle and the length at the bottom right. Where a photo has its credit: `Aquarium Co-op ·
  YouTube`, or `YouTube` with no channel. The length and that line grow to `xxLarge` at most, as a credit
  there does. A tap opens the viewer on that video.
- The counts say both, each where the photos' count is today:
  - on the main photo, or on the credit's line under a photo shown whole: `28 ảnh · 1 video`;
  - on the last tile, and spoken by VoiceOver for the photo: `Xem tất cả 28 ảnh, 1 video`.
- `Ảnh` in Mục lục keeps its own count of photos, and opens the grid as today.

**Fewer than six in all, or no photo** (frame 4). This is most fish: of the 1,432 with a video, 1,180 have fewer than six
photos in their album.

- The row holds the videos alone, all of them, in the same tiles. The photos stay where they are today, between the page's
  sections.
- No `Xem tất cả` tile, no grid, no count on the main photo.

**No video:** nothing changes, nor does any count.

## 3. The photo grid (`PhotoGrid`)

- **The title** at the top says both, `28 ảnh · 1 video`, in the same serif, and so does the bar once it's scrolled away. The
  line under it and the photos' rows are today's.
- **`Video`** comes under the last row of photos and above `Ảnh bạn đọc`, with the same heading and the same space above it as
  that part has.
  - The pictures are 16:9, corners `12 pt`, 16 from the screen's edges, with the disc and the length as in the row. Under each,
    its title (semibold, up to 2 lines) and its channel as in the row.
  - One video takes the full width. Two or more stand in two columns, `12 pt` between them and `20 pt` between rows. From
    600 pt wide there are as many columns as fit at 200 pt or more.
  - At the accessibility sizes: one column, and the title whole.
- `Ảnh bạn đọc` and its line stay as they are: the line counts photos, and stays true.

## 4. The viewer (`GalleryViewer`)

Opened from the row or the grid, it holds the photos and then the videos, and opens on the one tapped. From a row of videos
alone, it holds those videos.

![A video's slide in the viewer: as it opens, tapped, loading, playing, failed, refused, at the largest text, a loop, and the phone turned, playing and failed](img/album-video-slides.webp)

The viewer is the owner's of 11 Nov: black in light and dark, no clock, `✕` at the top right, the words only after a tap. A
video's slide keeps it so.

- **As it opens** (frame 1):
  - The frame at 16:9, the screen's full width, with **Play** (`58 pt` dark disc) in its middle and the length. If it can't be
    fetched, its place is the app's own dark fill, with Play still on it.
  - Under it, always: the title (up to 2 lines, whole at the accessibility sizes), `Aquarium Co-op · YouTube`, and the pill
    **`Xem trên YouTube ↗`**. They stand on the black, over no picture, so they need no tap. The photos' credit line isn't
    shown on this slide.
  - No pinch or double tap on it.
- **The counter and the strip** (frame 2) show and hide with a tap on the black, as on a photo.
  - With a video in the album, every slide's counter reads `29/29 · 28 ảnh · 1 video`, a photo's too. It takes the place of the
    gallery's note there, whose `28 ảnh` wouldn't match the `29`. The note itself doesn't change: the grid's line is made from
    it, and each photo still has its own credit and licence above the counter. With no video, the counter is today's.
  - Videos alone: `1/4 · 4 video`. One video alone has no counter and no strip.
  - In the strip a video is its frame with a small play mark.
- **Nothing covers the words.** The counter and the strip have their own place at the foot, kept free whether they show or
  not, so a tap moves nothing.
  - The frame is in the middle of the screen while its words end above that place.
  - When they'd reach into it (larger text, a smaller phone, a square loop), the frame moves up by what's missing, at most to
    just under `✕`.
  - When that isn't enough, and always at the accessibility sizes (frame 7), the frame and the words scroll together, with the
    counter and the strip last in the same scroll, always shown. Pulling down then closes the viewer only from the scroll's
    top.
- **Play tapped** (frames 3 and 4):
  - Play and the length go. The frame stays with a large white spinner, and YouTube's player takes its exact place only once it
    says it's playing (`PagePlayer.playing`), so YouTube's own thumbnail never shows.
  - Nothing of ours lies over the player. `✕`, the title, the channel and the pill stay where they were. Pause, time and
    captions are YouTube's own controls.
  - A drag that starts on the player is the player's (its time bar). The black around it turns the page and closes, as ever.
  - At the video's end the frame and Play come back, and Play starts it again.
  - No `Toàn màn hình` here: the viewer already is.
- **It didn't come, or there's no network** (frame 5; `PagePlayer.failed`, one state, as the player can't tell them apart): the
  frame and Play again, and between the frame and the title the page player's own sentence in `Color.warning`: **`Không mở được
  video. Kiểm tra mạng rồi thử lại.`** Play tries again, and the pill still works.
- **YouTube won't play it in an app** (frame 6; `PagePlayer.refused`): in the same place, in the secondary colour, **`Video này
  chỉ xem được trên YouTube.`** The disc turns from Play to `arrow.up.right`, as a tap now leaves the app, and the pill turns
  solid white. Both open the video there.
- **The phone turned** (frames 9 and 10):
  - The frame, or the player, is the largest 16:9 that fits the safe area with `68 pt` clear at each side. In that margin, at the
    top left, a round button like `✕` with `arrow.up.right` opens the video on YouTube.
  - The title, the channel, the pill, the counter and the strip aren't there, and a tap on the black does nothing. Turned back,
    they are.
  - The failed or refused sentence shows without a tap, at the frame's foot on the photos' dark fade, no larger than `xxxLarge`.
- **One player at a time:** the viewer has a `PagePlayer` of its own. The page pauses the one playing in it as the viewer opens.
  It has to do it itself: the viewer's cover is clear, so the page under it isn't told it's gone (`VideoSlot.onDisappear`).
- **Leaving the slide or closing the viewer** stops the video at once and lets the player go.
- **VoiceOver:**
  - A tile in the row or the grid reads `Video YouTube, <title>, <channel>, 5 phút 33 giây`.
  - Play reads `Phát video: <title>`. Once refused, the disc leaves the app, so it reads `Xem trên YouTube: <title>` as a link,
    as do the pill and the turned phone's button. The spinner reads `Đang tải video`, and a video in the strip `Video 29 trên
    29`.
  - The failed and refused sentences are read out as they appear, and VoiceOver stays on the disc.
  - Closed, VoiceOver is on the item the viewer closed on: in the grid, which scrolls to a video too (`closing`), and in the row
    when the row has it. Otherwise it's on what opened the viewer.

**A loop's slide, step two** (frame 8):

- It plays muted on repeat while its slide is the one shown, with **Pause** (`pause.fill`, then Play) just left of `✕`, the same
  disc, `8 pt` apart. No mark over the picture. With Reduce Motion on, it opens paused on its poster with Play in the middle.
- Under it: the title, the author, then `CC BY 3.0 ↗ · Cắt từ video gốc · Nguồn ↗`, the licence linked to `licenceUrl` and the
  source to `source` (`LoopSchema`, `packages/schema/src/curation.ts`). Its licence asks for all of it.
- VoiceOver: `Dừng video: <title>` and `Phát video: <title>`, with the fish's name for a loop that has no title. Its tiles read
  `Video lặp, <title>, <author>`.
- In the row and the grid it keeps the videos' places, with a `repeat` mark and no length. In the grid it keeps its own shape,
  its author and licence under it. Step two draws those tiles and the phone turned before it's built.

## 5. What the app's PR shows

`## Parity`, beside the two boards above, on iPhone 13 Pro Max (iOS 27.2) and iPhone 17 (iOS 26.5):

- **The page:** frames 1 to 4 in Light L, and frames 2 and 4 at the largest text.
- **The grid:** frames 5 and 6 in Light L, frame 7 in Dark L, frame 8.
- **The viewer:** frames 1 to 7, 9 and 10, the failure with the network off.
- **Counts:** a fish with no video is as it is today on all three screens. A fish with one to five photos and six in all has the
  row, the last tile and the grid.

## 6. The website

![A fish's album videos on the website: the strip at rest and at its end, the viewer, playing, with no network, the viewer on a computer, and the strip on a computer](img/album-videos-site.webp)

Built after the app's step one, with the same data: a clip is in the album only with its approved frame, and the videos come
after the photos. YouTube clips only. A loop comes with the app's step two, in a drawing of its own. The page's `Video`
section stays at the foot as it is.

- **Strip** (`GalleryStrip.astro`):
  - The first video is the strip's eighth tile, or the one after its last photo when fewer than eight show. Only where eight
    photos show does it move one out. The tile is framed as the strip's photos are, with a white Play disc (`30 px`) and the
    length at the bottom right. Other videos have no tile.
  - On a tall computer screen it's the eighth tile too (frame 7), not the last: past the column's last whole row it would be
    clipped. The photo it moved out comes right after it, first of the photos that follow.
  - The button says both: `Xem tất cả 28 ảnh, 1 video`, each number kept on its word's line. In the phone's button that is four
    lines at most in the four languages, which its height holds (measured 18 Dec, with 145 photos and 4 videos). The heading is
    `Ảnh và video <name>`.
  - The button shows as today: unless the strip shows everything. A video with no tile counts as not shown.
  - **An album with no photo** still has its strip, whether the page has a main photo or not: the first video's tile, the
    heading `Video <name>`, and with two videos or more the button `Xem tất cả 4 video`, which opens `#v1`. The main photo isn't
    in the album, and stays out of the viewer.
  - The jump row's `Ảnh 28` still counts the photos and opens the first. With no photo in the album there's no such chip.
  - Without scripts the tile is a link to the video on YouTube.
- **Viewer** (`photo-viewer.ts`), its own buttons, gestures and colours unchanged:
  - A video's slide is the frame at 16:9, as large as the stage allows, with a white Play disc (`60 px`) and the length. It
    doesn't zoom. A tap on it plays; a swipe on it steps.
  - Under it, where a photo has its caption and credit: the video's title, then `Video: <channel> trên YouTube · 29/29`, the
    channel a link to the video on YouTube. With no channel: `Video trên YouTube`, all of it the link.
  - Play puts YouTube's player in the frame's place, the same embed as the `Video` section's. Nothing of ours lies over it. A
    swipe that starts on the player is YouTube's; the step buttons, the black around it and `✕` work as before. Stepping away
    or closing takes the player out, so it stops.
  - YouTube's own message says when it won't play a video here. The channel's link still goes there.
  - Play tapped with no network (`navigator.onLine` is false): the frame stays, and a line under the title says `Không có mạng:
    thử lại khi có mạng.`, the site's own words, in `#ff9b7f` in both themes, read out at each such tap. It goes when the player
    comes, at a step, and when the viewer closes.
- **Address:** a video's is `#v1`, `#v2`, beside the photos' `#a1`. Videos come after the photos, so a number counted through
  both would move each time a photo is added, and a shared link would open something else. A tap before the album's script has
  run (the strip's inline script) goes to the tile's own address too, so a video's tile opens the video.
- **Keyboard and screen readers:**
  - The tile and Play read `Phát video: <title>`.
  - When the player comes, the focus goes to the slide, named by the video's title, and the next Tab enters the player. It isn't
    put inside the player: from in there `Esc` is YouTube's and wouldn't close the viewer.
  - Closed on a video, the focus goes to its tile, or to the first video's tile for one that has none.
- **Proof** (the PR's `## Parity`): the seven frames of the board, frames 1, 2 and 7 in dark too, one at the browser's 200% zoom
  for the viewer's words, and an album with no photo.
