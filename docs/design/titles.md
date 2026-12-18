# The big title behind the clock (iOS)

Drawn for **iPhone 13 Pro Max on iOS 27.2**, the owner's phone: 428 pt wide, a notch, the top safe area 47 pt. The
other specs' 402×874 mocks don't apply here. Positions are in points from the screen's top, at text size L unless said.
Each rule is stated by the top safe area, so it holds on CI's iPhone 17 (62 pt) as well.

The owner's row, open since Sun 22 Nov: on that phone a big title passes behind the clock, sharp, while Hôm nay scrolls.
Their words: "why our titles dont work like app store or ios native that it is big and stay on the left".

What stands from 12 and 13 Nov, as #1502 built it. The 12 Nov `spec-titles.md` in Design's folder is lost, and this
file replaces it.

- Every tab's title is big at the left at rest.
- Hôm nay and Khám phá have no bar. Their header (the title, the account button on its line, what's under it) scrolls
  away with the page. Nothing is pinned at the top but the clock.
- The other screens keep iOS's big title, which folds into a small centred title in the bar once scrolled, as iOS's own
  apps do. The chief of staff ruled so on 13 Nov.

![Two kinds of top, four frames each, and the first kind at the largest text](img/titles.webp)

## Words

- **The strip**: the top safe area, from the screen's top to 47 pt. It holds the clock in the left ear, the notch and
  the indicators in the right ear.
- **The bar's row**: on a screen with a bar, the 54 pt under the strip, from 47 to 101 pt. It holds Back or the account
  button and, once folded, the small title. On Tìm the search field is pinned under it.
- **A band**: the page's own ground, opaque. **The strip band** covers the strip alone. **The row band** covers the
  strip, the bar's row and, on Tìm, the search field.
- **The foot**: under each band, a fade from the ground to clear. It is 16 pt at size L and grows with the text to about
  50 pt at the largest.
- **Crossing**: from the frame the title's first glyph enters a foot to the frame its last glyph has left it.

## The rule, on every screen with a big title, in every frame

1. **No words are drawn sharp in the strip.** No glyph of the title or of any other text on the page passes behind the
   clock, the notch or the indicators. In a foot a glyph fades, and above the foot it's gone. A page whose top is a
   photo or its colour by design (a fish's page, a guide with a photo, a Hôm nay post) keeps that photo or colour under
   the clock. Only its words follow this rule.
2. **A band goes by where the page is, never by a timer.** It is fully there in the frame the first glyph reaches its
   foot, at any speed: a slow drag, a flick, or a fling that stops mid-title. A 0.2-second fade is what a flick outruns.
   Where the band is the page's own ground, its coming can't be seen, so it has no reason to fade. Where it comes over a
   photo (kind 3), it fades in by position too.
3. **At rest at the top the title is whole**, and on Tìm the search field too. No band, foot or fade lies over any part
   of them, the diacritics on "Hôm" included. On 17 Nov a band shown at rest wiped Tìm's big title.
4. **A band is the ground each page gives it today**: white or black, the grouped grey, or a fish page's top colour. It
   is never a frosted or tinted band, and never iOS's own soft or hard edge: on 10 Nov words stayed legible through
   both.
5. **The clock reads on a band**, a dark card under it or not. `V2FlowTests` checks this on Hôm nay in light. The proof
   below asks for it on the other screens, and in dark.

## Kind 1: Hôm nay and Khám phá (the header scrolls away)

- **At rest.** The strip is the page's ground with the clock alone. The title is big at x 20, its line 44 pt under the
  strip (top at 91 pt). The account button is on that line at the right, and Hôm nay's date is under it.
- **Moving.** The strip band is there from the first point of scroll. It is the page's ground, so a screenshot shows no
  change until something reaches it.
- **Crossing** (about 28 to 100 pt scrolled). The title rises into the foot (47 to 63 pt) and fades line by line. It is
  gone at 47 pt. The account button and the date go the same way. There's no bar and no small title, as before.
- **Scrolled.** The cards fade in the foot. The clock stays on plain ground.
- **Back at the top.** The band leaves only once the page is back at its top. Pulled down past the top to refresh, the
  strip is the page's ground and the spinner shows on it.
- **At the largest text.** The title is bigger and the foot deeper, about 50 pt (to 97 pt). Rule 3 still holds at rest.
  From the first point of scroll the title's top is in the foot, and that's right.

## Kind 2: iOS's big title

Bể của tôi, Đèn, the Week Aqua light, Tìm, a group's page from Khám phá, a saved tank, Bể bao nhiêu lít?, Kiểm tra nuôi
chung, and the handbook's lists that have a big title: the guides (all, or a subject's), the video guides, saved, read
recently, kept for offline, the glossary, what's new, a page's long list, and the ways in.

Not these. The fish and plant lists have a small title and their band always on. The dashboard opens inside the Tài
khoản sheet, so there's no clock above its bar.

- **At rest.** The bar's row holds the account button (a tab) or Back (a pushed screen). The big title sits at the left
  under the row, from about 111 pt, and Tìm's field sits under it. The strip and the row are the page's ground. No band
  lies over the title or the field.
- **Folding**, from the first point of scroll until iOS has folded the title. The strip band is there from the first
  point of scroll. It covers only the strip, so nothing stands over the title's place or Tìm's field. iOS folds the big
  title in the bar's row in its own way. Whatever of it rises past the row fades in the strip band's foot (47 to 63 pt)
  and is gone above 47 pt.
- **Folded.** The small title is centred. The row band is fully there in the frame the first row reaches its foot (101
  to 117 pt on most screens, under the field on Tìm). It doesn't come 0.2 seconds later, and it doesn't wait for another
  44 to 72 pt of scroll.
- **Back at the top.** The big title unfolds whole, with no band or foot left over it.

Today the row band waits until the scroll view's offset plus its inset passes the title's height (44 to 72 pt), then
fades in over 0.2 seconds. The Lab measures in frames whether that count includes the fold itself. Either way these
screens need the change, for the timer alone. What isn't seen yet on 27.2 is whether iOS lets its big title rise into
the strip while it folds.

**The Week Aqua light** gets Đèn's bands, on the grouped grey. Today it has no band at all, so iOS's own edge shows its
panels blurred under the bar.

## Kind 3: pages with their name big in the page, under a small bar

A fish, a plant, a guide, a kind of kit, a video series, a glossary term, a photo grid ("N ảnh"), and a fish or plant
page that falls back to the full page.

- Rules 1 to 3 hold for their words: no glyph of the name or the text sharp in the strip, the band by position, and the
  name whole at rest. The band covers the strip and the bar's row, with its foot under the row (from 101 pt).
- **Where a photo runs under the bar at rest** (a fish or plant page with a banner, a guide or kit with a photo): the band
  comes over the photo, so it can be seen coming. It fades in with the scroll. It is clear while the first words under the
  photo are 44 pt or more below the foot's end, and full in the frame they reach it.
- **On every other page** nothing but the page's ground or its top colour is under the bar at rest: a photo shown whole
  below the bar, a fish or plant with no photo, the full page, and the rest. The band is there from the first point of
  scroll, as in kind 1, and not at rest. The foot comes with it, but for a photo that starts right under the bar: there the
  foot fades in over the first 16 pt of scroll, so the photo's edge doesn't jump.
- **The band's colour and the bar's icons** go together, as today. On a fish or plant page the band is the top colour and
  the icons are white while that colour is under the bar, then both turn: the page's ground, and the icons for it. On a
  guide or kit with a photo the band is the page's ground, and the icons and the clock turn in the frame it is half there.
  A keeper can stop mid-fade: white words wouldn't read on a nearly full white band, nor dark ones on a faint one.
- What is wrong on these pages today: a fish or plant page, and a guide or kit with a photo, bring the band in over 0.2
  seconds. All of them but a fish or plant page with its photo whole do so only once their words reach the bar's row, when
  those words have already crossed the foot's place bare. The other pages keep the band and its foot on at rest. At size L
  that hardly touches the name. At the largest text the foot is about 50 pt deep and wipes the name's top.

## What doesn't change

- Hôm nay's and Khám phá's headers scroll away. They get no bar and no small title.
- Every tab's title is big at the left at rest, and kind 2 folds the iOS way.
- If the Hôm nay cards (#1947, a draft in the line) have landed when this is built, shoot a post opened from a scrolled
  Hôm nay again. Its `CardStatusBar` keeps that post's clock white over the photo and reads the state the band leaves
  behind. It isn't on main today.

## Proof (the PR's `## Parity`)

The first line names the Xcode and iOS 27.2 on iPhone 13 Pro Max. Then:

- **Screens.** Kind 1: Hôm nay and Khám phá. Kind 2: Tìm, Bể của tôi, Đèn, the Week Aqua light, a group's page, and Tất
  cả hướng dẫn. Kind 3: a fish's page, a fish with no photo, a guide with a photo, and a photo grid.
- **States.** At rest, crossing (a line of the title half in a foot; on kind 2, the title half folded), and scrolled.
- **Looks.** Light L, Dark L and Light at the largest text for every screen, plus Dark at the largest text for Hôm nay.
  On iOS 26.5 (iPhone 17), Light L for Hôm nay and Đèn.
- **The clock.** Scrolled, with the darkest thing that screen has under the band, the clock reads on every screen above, in
  light and dark at L. The measure is the last one in `V2FlowTests`' clock test for Hôm nay, the clock's figures against the
  band behind them. The check before it expects plain white or black, which a grouped grey or a fish page's colour isn't.

The check that fails without the fix has to see the band while the page moves: **a recording of a flick, read frame by
frame**, on iPhone 13 Pro Max (27.2) and iPhone 17 (26.5). It is made as AGENTS.md says (`scripts/quiet-recording.py`, with
its frame count from `scripts/frames-check.py`). The app is launched without `-no-animations`, which turns off UIKit's own,
such as iOS folding its title. No frame has a title glyph in the strip, read across its whole width and height. Measure the
clock's and the indicators' own boxes once from a shot at rest, and leave them out. The PR shows it failing on main's code.

Three checks that pass today, so none of them will do:

- a settled screenshot: once a drag has stopped, the 0.2-second fade has ended;
- the band's own flag read against the scroll position: on Hôm nay it is already on from half a point of scroll, and only
  the fade is late. Each step of a test's drag also outlasts that fade;
- today's `titleReadsCleanly`: it reads y 22 to 54 pt between 30 and 70% of the width, once the scroll has
  settled. A short title at the left (Tìm, Đèn, most of Hôm nay, at x 20 to 160 pt) passes the clock outside that box.
