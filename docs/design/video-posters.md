# Video posters: "Tất cả video" and a series' page (iOS)

Tìm's "Tất cả video" opens a plain list of series, and a series' page lists its guides as rows. Both become a grid of
posters, two across. Design's first drawing of this, from November, is lost, so this replaces it.

![Tất cả video at rest and scrolled, a series' page from its top to its credits, and the largest text](img/video-posters.webp)

The board's names, order, lengths, pictures and credits are the app's own data on aquatome.com, read on 18 Dec.

## The pictures

- A poster shows the picture the app's row shows today: a series' `img` in the app index, or its guide's card `img` in the
  page's copy. Nearly all are stills from the videos, and the rest are a fish's or plant's page photo. It is never a
  YouTube thumbnail.
- It is **16:9**, the stills' own shape, so most show whole. Corners are 12 pt.
- A picture of another shape is framed by the frame rule for rows and tiles (`V2Photo` with its `box`, `clear` off). The
  site's copy of a series' page gives its cards' pictures no `box` today. It adds one, the field a page's head already has
  (`photoBox`), and the whole area for a picture that has none and is narrower than 6:5: 35 of today's 780 are, most of
  them upright, and 16:9 would cut them by a third or more. A page kept on the phone before that has no `box`, and its
  picture is cropped at the middle.
- With no picture, the poster is Khám phá's tinted card: one of `Browse`'s four tints, the first such poster in the grid
  taking the first tint and so on, with the play mark in its middle (`play.fill` in a 36 pt circle of white at 20%, as
  there). Today 40 guides have none and every series has one.
- On "Tất cả video", a series whose picture is an Unsplash photo gets the tinted card: that photo's credit must stand in
  view and link out, and the app doesn't read the index's credits. No series has one today. On a series' page the credits
  under the grid name it.

## A poster

- The badge sits 8 pt in from the bottom right: white on black at 62%, `.caption` semibold with monospaced digits.
  - A series' badge: a play mark and its count, "79 video" (`parts`).
  - A guide's badge: its length, "15:58", or "1:02:10" from an hour on.
- The name is under it, `.subheadline` semibold, up to 3 lines.
- Then one quiet line, `.footnote` and secondary:
  - a series: its channel (`sub`).
  - a guide: its subject, and its parts when it has more than one ("Chăm sóc · 3 đoạn").
- A guide's card has both in one line, its `sub`: "Chăm cây · 3 đoạn · 29:15". Split it at its last " · ". When what
  follows is a clock (digits and colons), that is the badge and the rest is the quiet line. When it isn't, there's no
  badge and the line stays whole. All 820 cards end in a clock today. This works on pages already kept on the phone, and
  needs nothing new from the site.
- **At the accessibility sizes** there's no badge. The name shows whole, and the quiet line carries the count or the
  length at its end: "MJ Aquascaping · 79 video", "Chăm sóc · 12:54".
- The whole poster with its words is one button. It presses as v2's cards do (`CardPress`). VoiceOver reads the name, then
  the channel and the count, or the subject, the parts and the length in words (`Duration`'s wide units, "12 phút 54 giây").

## The grid

- **Under 600 pt of width:** two columns, on every phone held upright, a 320 pt one too. 12 pt between columns, 20 pt
  between rows. Rows line up by the tops of their posters.
- **From 600 pt** (a phone on its side, an iPad): as many columns as fit at 200 pt or more.
- **At the accessibility sizes:** one column under 600 pt, two from there.

## "Tất cả video"

- The title "Video hướng dẫn" and the keep-for-offline button stay as they are. The page stands on the screen's ground
  (white or black) instead of the list's grouped grey, and so does its band under the bar. Its margins are 20 pt.
- Every series the index lists, in its order (the most guides first).

## A series' page

- Everything above the list stays as it is: the bar, the photo and its credit, the name, the line ("15 bài · 2 giờ 57 phút
  video · theo playlist … của kênh …"), the intro and the heading "Video". The margins stay the page's own 16 pt. The
  photo is the first pictured guide's, so it shows again on that guide's poster, as it does in today's rows.
- Its guides are posters in the playlist's order. Only a video series' page (`kind` "video") draws its `cards` so. A fish's,
  a breed's and a kind of kit's stay rows.
- The photos' credits stay **under the grid**, as they are under the rows today (`CardsPart`'s own list): each names who
  took the photo and links its page, which a line inside a poster's button can't.
- A poster opens its guide's page, or the website for one the index doesn't list, as a row does today. Back returns to the
  same place in the grid.

## What doesn't change

- Khám phá's Video shelf, the old Tìm's series shelf and Hôm nay's series card keep their tinted cards.
- Keeping the guides for offline works as it does now.
- A video inside a fish's album is another spec, [album-videos.md](album-videos.md).

## Proof (the PR's `## Parity`)

The first line names the Xcode, and iOS 27.2 on iPhone 13 Pro Max. Then, on the site's real data:

- "Tất cả video" at rest and scrolled, in Light L, Dark L and Light at the largest text;
- a series' page at its top, at its posters and at its credits, in the same three looks. "Nuôi cá betta từ cơ bản đến
  nâng cao" has two guides with no picture (the 7th and the 11th);
- an upright still, shown whole (the 3rd guide of "Thiết kế và setup hồ thủy sinh từng bước");
- a series with no picture, from a test's own index, since none is without one today;
- both screens with the phone on its side, in Light L;
- a tap on a poster and Back, on both screens.
