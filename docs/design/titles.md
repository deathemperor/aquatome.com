# The big title behind the clock (iOS)

Drawn for **iPhone 13 Pro Max on iOS 27.2**, the owner's phone: 428 pt wide, a notch, the top safe area 47 pt. The
other specs' 402×874 mocks don't apply here. Positions are in points from the screen's top, at text size L unless said.

The owner's row, open since Sun 22 Nov: on that phone a big title passes behind the clock, sharp, while Hôm nay scrolls.
Their words: "why our titles dont work like app store or ios native that it is big and stay on the left".

What stands from 12 and 13 Nov, as #1502 built it. The 12 Nov `spec-titles.md` in Design's folder is lost, and this
file replaces it.

- Every tab's title is big at the left at rest.
- Hôm nay and Khám phá have no bar. Their header (the title, the account button on its line, what's under it) scrolls
  away with the page. Nothing is pinned at the top but the clock.
- The other screens keep iOS's big title, which folds into a small centred title in the bar once scrolled, as iOS's own
  apps do. The chief of staff ruled so on 13 Nov.

![Three kinds of top, four frames each](img/titles.webp)

## Words

- **The strip**: the status bar's space, from the screen's top to 47 pt: the clock in the left ear, the notch, the
  indicators in the right ear.
- **The bar's row**: on a screen with a bar, the 54 pt under the strip, from 47 to 101 pt. It holds Back or the account
  button and, once folded, the small title.
- **The band**: the page's own ground, opaque, over the strip and, on a screen with a bar, the bar's row. Below it is
  **the foot**, a fade from the ground to clear: 16 pt at size L, growing with the text to about 50 pt at the largest.
- **Crossing**: from the frame the title's first glyph enters the foot to the frame its last glyph has left it.

## The rule, on every screen with a big title, in every frame

1. **Nothing of the page is drawn sharp in the strip.** No glyph of the title, and nothing else of the page, behind the
   clock, the notch or the indicators. The strip shows the band, or at rest the page's own ground. In the foot a glyph
   fades; above the foot it's gone.
2. **The band goes by where the page is, never by a timer.** It's fully there in the frame the first glyph reaches its
   foot, at any speed: a slow drag, a flick, or a fling that stops mid-title. A 0.2-second fade is what a flick
   outruns. Where the band is the page's own ground, its coming can't be seen, so it has no reason to fade.
3. **At rest at the top the title is whole.** No band, foot or fade over any part of it, the diacritics on "Hôm"
   included. On 17 Nov a band shown at rest wiped Tìm's big title.
4. **The band is the page's ground**: white or black, or the grouped grey where the page stands on it. It is never a
   frosted or tinted band, and never iOS's own soft or hard edge: on 10 Nov words stayed legible through both.
5. **The clock reads on the band**, a dark card under it or not. `V2FlowTests` holds this today.

## Kind 1: Hôm nay and Khám phá (the header scrolls away)

- **At rest.** The strip is the page's ground with the clock alone. The title is big at x 20, its line 44 pt under the
  strip (top at 91 pt). The account button is on that line at the right, and Hôm nay's date is under it.
- **Moving.** The band is over the strip from the first point of scroll. It's the page's ground, so nothing changes on
  screen until something reaches it.
- **Crossing** (about 28 to 100 pt scrolled). The title rises into the foot (47 to 63 pt) and fades line by line, gone
  at 47 pt. The account button and the date go the same way. There's no bar and no small title, as before.
- **Scrolled.** The cards fade in the foot. The clock stays on plain ground.
- **Back at the top.** The band leaves only once the page is back at its top. Pulled down past the top to refresh, the
  strip is the page's ground and the spinner shows on it.
- **At the largest text.** The title is bigger and the foot deeper (about 50 pt, to 97 pt). Rule 3 still holds at rest.
  From the first point of scroll the title's top is in the foot, and that's right.

## Kind 2: iOS's big title

Tìm, Bể của tôi, Đèn, the Week Aqua light, a group's page from Khám phá, the handbook's lists, a saved tank, Bể bao
nhiêu lít?, Kiểm tra nuôi chung, and the dashboard.

- **At rest.** The bar's row holds the account button (a tab) or Back (a pushed screen). The big title sits at the left
  under the row. The strip and the row are the page's ground, and no band stands over the title.
- **Folding** (from the first point of scroll to the title's height, 44 to 72 pt). The big title goes up and the small
  title comes in, centred in the bar, as iOS's own apps do. No glyph of the big title is drawn sharp in the strip, or in
  the bar's row under the small title. If iOS lets it rise there, it fades out in the band's foot at the row's lower
  edge (101 to 117 pt), as in kind 1.
- **Folded.** The small title is centred. The band covers the strip and the bar's row and is fully there in the frame
  the first row reaches its foot, not 0.2 seconds later. Rows fade in the foot.
- **Back at the top.** The big title unfolds whole, with no band or foot left over it.

Not yet seen on 27.2: whether iOS lets the big title rise into the strip while it folds. The Site lead read the code
(the band off for the first 44 to 72 pt, then a 0.2-second fade). The Lab's frames say whether these screens need a
change or only the check.

**The Week Aqua light** is kind 2, like Đèn, which opens it. Today it has no band at all, so iOS's own edge shows its
panels blurred under the bar. It gets Đèn's band, the grouped grey.

## Pages that carry their name big in the page

A fish, a plant, a guide: their name is big in the page, under a small bar. Rules 1 and 2 hold. The band's colour is
the page's top colour, as today. One frame of a name crossing goes in the proof below.

## What doesn't change

- Hôm nay's and Khám phá's headers scroll away. They get no bar and no small title.
- Every tab's title is big at the left at rest. The other screens fold the iOS way.
- A post opened from a scrolled Hôm nay keeps a white clock over its photo. #1947's `CardStatusBar` reads the state
  the band leaves behind, so that post is shot again with the change.

## Proof (the PR's `## Parity`)

The first line names the Xcode and iOS 27.2 on iPhone 13 Pro Max. Then:

- **Screens.** Kind 1: Hôm nay and Khám phá. Kind 2: Tìm, Bể của tôi, Đèn, the Week Aqua light, a group's page and
  one list (Hướng dẫn). A fish's page.
- **States.** At rest; crossing (a line of the title half in the foot); scrolled; and **one frame taken mid-flick**, a
  screenshot during a fast swipe before it settles.
- **Looks.** Light L, Dark L and Light at the largest text for every screen. iOS 26.5, Light L, for Hôm nay and Đèn.
- The post opened from a scrolled Hôm nay, light: a white clock on its photo.

The check that fails without the fix reads the strip in the mid-flick and crossing frames, **beside the clock too**.
Every pixel of the strip outside the clock's and the indicators' own boxes is the band's ground. Today's
`titleReadsCleanly` reads only between the clock and the icons (30 to 70% of the width), which on this phone is mostly
the notch. It can't see a title passing behind the clock at the left.
