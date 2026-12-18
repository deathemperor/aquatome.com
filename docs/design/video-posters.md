# Video posters: "Tất cả video" and a series' page (iOS)

Tìm's "Tất cả video" opens a plain list of series, and a series' page lists its guides as rows. Both become a grid of
posters, two across. Design's first drawing of this, from November, is lost, so this replaces it.

![Tất cả video in light and scrolled in dark, a series' page, and the largest text](img/video-posters.webp)

## The pictures

- A poster is a page photo that already passed the photo checks: a series' picture (`img` with `imgBox` in the app
  index, the first of its guides' photos), or a guide's own. It is never a YouTube thumbnail, which the photo rules ban
  (docs/design/tim.md).
- It is cropped to 3:2, the shape of the handbook's row pictures, with the whole fish kept in the frame (`PhotoFrame`).
- A series or guide with no picture is Khám phá's tinted card (`BrowseHome`'s tints) with the play mark in its middle.
  It never shows an empty grey box.

## A poster

- The corners are 12 pt. The badge sits 8 pt in from the bottom right: white on black at 62%, `.caption` semibold with
  monospaced digits.
  - A series' badge: a play mark and its count, "79 video".
  - A guide's badge: its length, "15:58", or "1:02:10" from an hour on.
- The name is under it, `.subheadline` semibold, up to 3 lines. At the accessibility sizes it shows whole.
- Then one quiet line:
  - a series: its channel.
  - a guide: its subject, and its parts when it has more than one ("Chăm sóc · 3 đoạn"). The length is left out of this
    line, since the badge has it. The page copy's card holds the length only inside that line ("Chăm cây · 3 đoạn ·
    29:15"), so take the length from the index's `video`, or give the card a field of its own.
- On a series' page, the photo's credit comes last, `.caption2` and secondary: "Ảnh: Henryk Niestrój · CC BY 4.0". It
  wraps and is never cut short. "Tất cả video" has no credits in the index, the same as its rows today.
- The whole poster with its words is one button. It presses as v2's cards do (`CardPress`). VoiceOver reads the name,
  then the channel and the count, or the subject and the length in words, then the credit.

## "Tất cả video"

- The title "Video hướng dẫn" is big at the left, as today, with the keep-for-offline button. The page stands on the
  screen's ground (white or black) instead of the list's grouped grey.
- Two columns on a phone, with 20 pt margins, 12 pt between columns and 20 pt between rows. Rows line up by the tops of
  their posters. On a wider window, as many columns as fit at 160 pt or more.
- Every series the index lists, in its order (the most guides first).
- At the accessibility sizes, one column, each poster the full width.

## A series' page

- Its name, its line ("15 bài · 2 giờ 57 phút video · theo playlist … của kênh …") and its intro stay as they are.
- Then the heading "Video" with the count at the right, then its guides as posters in the playlist's order.
- A poster opens its guide's page. Back returns to the same place in the grid.

## What doesn't change

- Khám phá's Video shelf and Hôm nay's series card keep their tinted cards.
- Keeping the guides for offline works as it does now.
- A video inside a fish's album is another spec, [album-videos.md](album-videos.md).

## Proof (the PR's `## Parity`)

The first line names the Xcode, and iOS 27.2 on iPhone 13 Pro Max. Then, on real content (`SHOT_INDEX`):

- "Tất cả video" at rest and scrolled, in Light L, Dark L and Light at the largest text;
- a series' page from its top to its first two rows, in the same three looks;
- a series or a guide with no picture, in Light L;
- a tap on a poster and Back, on both screens.
