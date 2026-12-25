# AquaTome for iOS

The native app: device control (Chihiros lights first) and the handbook. SwiftUI, iOS 17+.

Three tabs: **Tìm** opens on a home of shelves as the site arranges its pages (fish groups, plants by where they go,
guides by subject, the video series and video guides, equipment, tools, the glossary by letter; fish filtered to a tank, its water and difficulty, plants to its
light and CO₂, as the site's lists filter them; what's new on the site, as its list has it), searches and browses the handbook natively, draws the guides, fish (breeds too), plants, glossary terms, video series and equipment itself from the site's pages as blocks (`/app/pages/`; a fish's gallery, tank-mates, Vietnamese climate, breeds, videos and the sources behind its figures, a series' guides as cards, each photo credited, and its readers' photos and comments as the site has them, a reader signed in to aquatome.com posting their own (a photo shrunk and stripped of its location first, with their consent, and the link that takes it back shown once, to keep rather than tap), and any reader, signed in or not, reporting another's comment or photo or blocking who posted it on this phone (App Store guideline 1.2; the blocked listed in the Tài khoản sheet to let back),
kept on the phone with their pictures, so a guide read once reads offline, and a shelf of guides can be kept for offline at once, asking first on mobile data and not with too little room, stopped with nothing half-kept, the kept pages listed in one place on the Tìm home and let go of there; a group named in a page opens the app's shelf of that group, and a taxon or a place (a fish's family, its country) the app's shelf of the fish the site's taxon or origin page lists, in a language whose index carries them (in another, the web page); a part it can't draw opens the web page, and a page of the site it can't draw, the web page in the app),
and opens the other pages of aquatome.com in the app (kept on the phone for reading offline, without ads; videos
and the pages they link to become native the same way, tools stay web pages until rebuilt), the tank volume tool drawn by the app from any link to its page
(12 shapes, cm or inches, litres and US gallons, the water a tank holds, a box's front glass and its weight, the
ready-made tanks, and "Lưu vào Bể của tôi": a box by its sides, any other shape by its litres; the
site's own formulas ported to `Tanks`, held to its numbers by `protocols/volume-vectors.json`; its heater link opens the
site's calculators), the tank-mates tool drawn by the app from any link to its page (up to 6 of the handbook's fish
and how many of each, set by the link, a fish page's "Kiểm tra nuôi chung với loài khác →" to that fish (`TankMatesLink`),
checked by the check a tank's fish get, alone or with one of the reader's tanks and the fish already on it, and "Lưu vào
Bể của tôi" onto that tank or a new one), a fish's facts under its name as the site's data card has them (temperature, pH, hardness, size, lifespan, the shortest tank,
difficulty as the site's coloured word and its "6/8"; the sources behind each and whose text it is under them; its temperament and smallest school under its tank-mates) and a plant's care (difficulty, light, CO₂, growth, where it goes), from the index on the phone, so offline too, and the pages saved to read later and read last; **Bể của tôi** keeps the reader's tanks (name, inside size and litres,
substrate, notes, the fish and plants on it, each opening its page; put on from a fish or plant page, or from the tank, a fish with how many, and swiped to change the number or take one off; one the handbook has no page for put on by name, marked "chưa có trang" until a page has its scientific name, and sent once, with no account, as a name readers want pages for; checked as the site's tank-mates tool checks them: whether they go together, and whether the tank is big and long enough; and the guides that name them, the video guides apart) on the phone with no account, in the same store the
site uses, and shares a copy as JSON; **Đèn** controls the lights, and each light connected is kept on a tank with the
schedules written to it (as the site does). Week Aqua lights (model code 5746) have their own screen there: one or a
group written together, their colour, daily timer and clock, and, since they report nothing, what AquaTome last sent
them kept on their records, known by their address (`bleAddress`), as docs/my-tanks-sync.md describes. The profile button at the top right of each tab opens **Tài khoản**, a sheet
(as the App Store's), laid out as iOS's settings: the aquatome.com account (below: who is signed in and since when, the
sync's state with the one button that helps, a passkey), the owner's dashboard for the owner's account (with its to-dos
counted), the app's icon, its language (shown at once, every tab back at its first screen in it and the sheet staying open
in its words; kept as iOS's Settings → AquaTome → Language keeps it) and the pages kept to read offline (opening their
shelf on Tìm), the anonymous statistics'
switch and the posters blocked on this phone (their own page), the site's about, contact and privacy pages (in the
browser), then signing out, deleting the account and the app's version. It says so when the server offers no accounts or
can't be reached (the account signed in on the phone shows as last seen, with its last sync), and the button carries a
dot for a fault (a sync that failed, a session that ended, until the sheet is seen), none for no network: the changes
wait on the phone. A session that ended names the ways the account signed in and offers those first, so the reader
doesn't make a second account with another. An empty Bể của tôi offers a hint that opens it, and a list signed out a
link to keep the tanks on aquatome.com too. A tank also shows its Smart Life power strips ("Ổ cắm"), each outlet
named for what it powers, with its switch: the app calls Tuya's cloud itself, with the reader's own Tuya project keys
kept in the Keychain, and no AquaTome account (docs/smart-plugs.md). A light's card warns when the outlet the reader
picked for it has a Smart Life timer that cuts its power, which stops the light's clock.

The site's pages in the app share the reader's tanks with it (`PageBridge`): the tools' "Lưu vào Bể của tôi" saves to
the app's tanks, merged record by record, and each page sees them. A link to "Bể của tôi" or the Chihiros page, and
those tools in the handbook, open the app's own tab (`AppScreen`); the tools' "Xem trong Bể của tôi →" opens the tank
just saved. A Vietnamese page is read in either form, at the site's root as it's served or as /vi/…, as the app index
lists it. A web page opens the app with `aquatome://open?url=<the page's address, percent-encoded>` (the site's "Mở
trong ứng dụng", `AppLink`): the page on the Tìm tab, as a link in a page opens it (a tool's on its tab, a shop outside),
else its web page; a bare `aquatome://` or the site's home opens the app's home, and anything but aquatome.com's pages
over https is ignored. The scheme is declared in `Config/AquaTome-Info.plist`, merged with the keys Xcode writes. The fish-ID tool is the app's own screen too (`FishIdView`): a photo from the library or the camera, one fish
boxed on it if the reader likes, shrunk and stripped as the site's page sends it, and sent as the reader's aquatome.com
account (`protocols/fishid.openapi.json`: a bearer in place of the page's Turnstile check, counted per account); the
guesses as the site shows them, each page opening in the app. Signed out, the sign-in comes first. Claude has up to
25 s on the Worker, so the request waits 65 s and the screen says so after the first seconds; meanwhile the photo can't
be changed, so its guesses come in under it.

The site's Vietnamese pages may be under "/vi/" ("/vi/ca/ca-neon/") or at the root ("/ca/ca-neon/"), Indonesian and Thai
staying under "/id/" and "/th/" (`PathForm`; the sections the site's `VI_SECTIONS` lists). The app index's own paths
say which: the app looks up every page path in that form, a link or a kept path in the other finding its page too, and
when the index's form changes it moves what it keeps by path (the reading list, the pages kept for offline and their
shards) to it, either way (`HandbookPaths`); the form is saved once all of it has moved, so a move cut short runs again.

Signing in from the Tài khoản sheet (Sign in with Apple, Google, a code sent by email, or a passkey) syncs the tanks with an
aquatome.com account, as the site's page does: the token is in the Keychain, on this phone only. Google's sign-in has no
Google SDK (the size budget): Google's own page opens in the system's browser sheet (`ASWebAuthenticationSession`, OAuth
2.0 for installed apps, a code with PKCE), the app exchanges the code at Google for the ID token (an iOS client has no
secret), and the server checks that token as it checks Apple's (`GoogleOAuth`). "Thêm passkey" adds one made on the
phone, as on the site: more than 10 minutes after signing in, the server asks for a sign-in first, and one to the same
account carries on. An account that has a passkey is told so, and still offered one for this phone ("Thêm passkey cho
máy này"): its passkey may be another device's, and the server refuses a second for the same phone. The email sign-in's
Turnstile check runs in a web view on the site's page for it (`/api/v1/auth/email/turnstile`), since Turnstile runs
only in a web page on the site's host. Passkeys are aquatome.com's, shared with the app through its webcredentials
association (`Config/AquaTome.entitlements` and the site's `/.well-known/apple-app-site-association`); only a signed
build on an iPhone can use them, so the simulator never runs the real passkey sheet.

**v2**, the App Store's approach (editorial cards that open into their pages with a zoom, shelves of pages, colour drawn
from each photo), is the app's look on iOS 18 and later. An upgrade ignores the previous appearance switch and keeps
the same account, tanks, saved pages, offline downloads, language, devices and links. Debug builds still accept `-v2 NO`
to run the three-tab shell's remaining flows and performance tests while their coverage moves to the new look. Its tabs:
Hôm nay (a fish of the day, a guide, the northern winter's fish that need a heater, the reader's tank, a video series,
what's new), Khám phá (the handbook's shelves; links from pages and from outside open there, as on v1's Tìm), v1's Bể
của tôi and Đèn, and Tìm as the search tab. A fish opens v2's page (its photo's colour behind its name, facts and
gallery, following the photo shown), with v1's whole page one tap away. iOS 17 still uses the three-tab shell.

The site's owner signed in sees one more row in "Bể của tôi", **Bảng điều khiển**: the owner's dashboard (the site's
/_ab/ pages), drawn by the app from the site's JSON (`protocols/owner-dashboard.openapi.json`) with the account's
session: the first screen's five cards (what needs the owner, new pages by kind with their last seven days, readers, what
shipped, the cost; each one tap into its page) and every page under them, and each section's charts, tables, photos and buttons,
its form and switch. The server drives it, so a new section, block or button needs no app release. Only the account the
overview answers 200 sees the row; its photos stay in memory, never on the phone's storage. At the overview's top,
"Nhận thông báo báo cáo trên máy này" brings the 07:00 daily report to this phone as a notification (`OwnerPush`,
`OwnerNotifications`): turned on, iOS asks first; the phone's APNs token (lowercase hex, `sandbox` from a debug build,
`production` from TestFlight and the App Store) goes to `POST /api/owner/push-token` with the owner's session once a
launch and again after each sign-in (the site keeps it with the session), whichever tab is open, and is taken back (`DELETE`) when it's turned off or before the account signs out. A tap opens the report,
an aquatome.com page over https, in the browser. Whether the site sends it at all is its own "Báo cáo" section's.
A debug build on the simulator (every UI and performance test) gets a stand-in server, Apple sheet, Google page and token
endpoint (`FakeGoogle`; `-fake-google cancel` closes the page), passkey sheet and Turnstile check inside the app instead
(`AquaTome/Account/FakeServer.swift`; accounts on with `-fake-accounts on`;
every emailed code is `123456`; `-seed-passkey` gives an account the stand-in's passkey; a session kept from an earlier
launch counts as signed in long ago; `-fake-owner <account>` serves the owner's dashboard from
`protocols/owner-dashboard-vectors.json` to that account (`ui-apple` is the stand-in Apple sheet's), `-owner-session-ends`
ends its session at the first section read and `-owner-storage-down` answers that read 503), so no test reaches
aquatome.com; `-real-accounts` tries the real server from the simulator.
Likewise for the plugs: a stand-in Tuya cloud with made-up keys and strips (`PlugsModel.forSimulator`;
`-seed-tuya-keys` starts with its keys entered), so no test reaches Tuya; `-real-tuya` tries Tuya itself.
And for the handbook: `-fixed-handbook` gives a small fixed index and guide pages (`HandbookIndex.fixture`), with
`-whats-new` the site's what's new too (`HandbookIndex.fixtureLatest`), with `-equipment` a kind of kit and the many fish
it's for (`HandbookIndex.fixtureKit`), and each of the site's web pages opens as a stand-in page naming its path
(`WebPage.standIn`), so no test reaches aquatome.com. With `-vi-at-root` too, the same
index and pages have their Vietnamese pages at the root, as the site has them once it takes "/vi" out of their addresses.
A video's player gets a stand-in for YouTube's script that shows what the page asked of it (`PagePlayer.standIn`;
`-slow-player` makes it late, `-silent-player` never ready, `-impatient` gives up on it after 3 s; a video id starting
`noEmbed` is refused), so no test reaches YouTube. `-count-players` has the app count its players' web views, made and
still alive (`PlayerCount`).

## The app

```text
AquaTome.xcodeproj   # folders are synchronized: new files need no project edits
AquaTome/            # the app (Vietnamese source strings; Indonesian, Malay and Thai in Localizable.xcstrings)
AquaTomeUITests/     # the main flows, on the simulator's fake light
Config/Base.xcconfig # includes Local.xcconfig (git-ignored) for signing
```

- **Simulator:** no setup. It has no Bluetooth, so the app gets a fake light (`FakeRadio`) that answers like the real
  one. The UI tests run there:

  ```sh
  xcodebuild test -project AquaTome.xcodeproj -scheme AquaTome -destination 'platform=iOS Simulator,name=iPhone 17'
  python3 scripts/check-strings.py ~/Library/Developer/Xcode/DerivedData/AquaTome-*   # translations
  ```

  The lights flows (`AquaTomeUITests/LightFlowTests`) follow the site's Chihiros page; the fake light's launch arguments
  (a slow or lost clock, old firmware, a drop, no Bluetooth…) are listed on `FakeRadio` (`AquaTome/Lights/Radio.swift`).
  The photo viewer's flows (`AquaTomeUITests/PhotoViewerFlowTests`) use stand-in photos (`-fixed-pictures`), a gallery's
  full photos held back 20 s (`-slow-pictures`), pictures that don't come (`-fail-pictures <part of their address>`)
  and a gallery of 28 (`-large-gallery`); in debug builds the viewer shows the tests which full photos it fetched and
  which it stopped on their way (with `-slow-pictures`; `PictureLog`), and the size of the picture it shows.

  A change to how a screen looks shows it before and after (`docs/governance.md`, Mobile apps rule 6):
  `AquaTomeUITests/PageShotsFlowTests` screenshots a fish, a plant, a guide, a kind of kit and the fish-ID screen top to bottom, light
  and dark, and Tìm's tools (light, dark and the largest text), and CI's job `handbook (1)` uploads them as the `ios-page-shots` artifact whenever it runs them: every run on main, and a pull
  request's shots of the screens its change reaches (all of them labelled `ios-full`). Locally:

  ```sh
  scripts/sim-run.py xcodebuild test -project AquaTome.xcodeproj -scheme AquaTome -destination 'platform=iOS Simulator,name=iPhone 17' \
    -resultBundlePath /tmp/shots.xcresult -only-testing:AquaTomeUITests/PageShotsFlowTests
  python3 scripts/shots.py /tmp/shots.xcresult /tmp/shots
  ```

- **A real iPhone:** copy `Config/Local.xcconfig.example` to `Config/Local.xcconfig` and put your team ID in it. The
  public project never holds the team ID.

A new string in the code: add its Indonesian, Malay and Thai to `Localizable.xcstrings` (Xcode adds the key when it
builds); `check-strings.py` fails CI otherwise. A `String(localized:)` or `AttributedString(localized:)` passes
`bundle: .app`, the language the reader picked while the app runs (without it, the lookup stays in the language the app
opened in); `check-strings.py` fails one without it, naming its file and line (`scripts/localized_calls.py`). Reuse the site's translation when the Vietnamese is the same
(`apps/site/src/i18n/{id,ms,th}.json`). `pnpm --filter @aq/engine exec tsx scripts/translate-app.ts ms` fills a
language's missing strings in both catalogs: the site's first, then Opus.

## TestFlight

`.github/workflows/testflight.yml` signs the app and uploads it to TestFlight, where the internal group "Owner" gets
each build by itself:

- on every push to main that changes `apps/ios/` or `protocols/`
- on Mondays at 09:00 Vietnam time, when `apps/ios/`, `protocols/` or the workflow changed since the last upload (or
  that build is 60 days old: TestFlight builds expire after 90)
- by hand (Actions → "iOS app: TestFlight upload" → Run workflow)

Main's uploads run on the own Mac's upload runner, as AquaTome CI ("CI's own Mac"), while the repository variable
`TESTFLIGHT_OWN_MAC` is on, and on GitHub's Macs otherwise; one that fails on the own Mac runs again on GitHub's by
itself. There its build waits while macOS has taken cores away, then takes the checks queue: beside one simulator run
at most, never beside another build or test suite. Turn the variable off while that runner is down, or uploads wait
for it.

Signing is Xcode's automatic, cloud-managed signing with the App Store Connect API key (secret
`APP_STORE_CONNECT_API_KEY`; variables `APP_STORE_CONNECT_KEY_ID`, `APP_STORE_CONNECT_ISSUER_ID`, `APPLE_TEAM_ID`):
no certificate or profile is in the repository. Only the export signs: the archive is built unsigned and carries its
entitlements in an ad-hoc signature, because signing the archive on a fresh runner makes a new development certificate
each time, until Apple's cap stops the build. The job signs a local copy first and checks it has every entitlement in
`Config/AquaTome.entitlements`; only then does it export again to App Store Connect. The build number is the workflow's run number. A pull request that changes the project,
`Config/` or the workflow signs and exports without uploading.

Each upload's "What to Test" lists the pull requests merged into the app since the last upload, newest first, their
titles in plain words (`scripts/testflight-notes.py`, at most TestFlight's 4,000 bytes, without the "<" and emoji it
refuses). It's set in English once Apple has processed the build, in en-US, Vietnamese and any language the build
already has; a note that can't be set is a warning, not a failed upload.

## App Store listing

`store/listing.json` is the App Store listing: its copy in Vietnamese (the primary language), Indonesian and Thai, the
categories, a free price in every territory, the content rights, the age rating answers and the notes for App Review.
`.github/workflows/app-store.yml` applies it with `scripts/asc-listing.mjs`:

- a pull request that changes it is checked against Apple's limits (`--check`, whose own test is `--test`), and gets
  what App Store Connect has now beside it (`--report`)
- by hand (Actions → "iOS app: App Store listing" → Run workflow), it makes the screenshots and keeps them with the run:
  `AquaTomeUITests/StoreShotsFlowTests`, six screens in each language, on an iPhone 17 Pro Max (6.9"), an iPhone 17
  (6.3", the iPhone set Apple requires) and an iPad Pro 13-inch, from aquatome.com's handbook and the simulator's stand-in light and plugs (`scripts/store-shots.py` exports
  them). With "apply" ticked, it also writes the listing and the screenshots to App Store Connect (`--apply`).

The script never submits the app for review, attaches a build or releases it: its requests for those are refused before
they're sent. The App Review contact is entered on the App Store Connect website, never here.

Before the first submission (the owner's to approve), by hand in App Store Connect: the App Privacy answers match
`AquaTome/PrivacyInfo.xcprivacy` and the telemetry below, the install id among them: a Device ID, not linked to the
reader, for analytics.

## Telemetry

What the privacy policy lists, to aquatome.com's own Worker, nothing to anyone else (`AquaTomeKit/Sources/Telemetry`,
to the contract `protocols/app-telemetry.openapi.json`; `Wire.swift` holds the requests):

- **Events**, in batches of up to 100 with the app's version, iOS's version, the phone's model (`iPhone17,3`), the
  language, a session id made anew at each launch and never reused for another launch (a batch waiting in the queue
  keeps its launch's), and this install's id (`Install`: random, made at the first batch, kept in UserDefaults so it
  goes with the app, made anew after 13 months, deleted when the reader turns telemetry off; in no other request, never
  beside the account): `view` (a page opened, drawn by the app or as
  the web page, by its path; a tab, a tank's screen, a shelf), and on a page the app draws, `scroll` (50 and 90%) and
  `time` (30, 60 and 180 s on the screen with the app in front), the site beacon's marks, and `aff` (a shop link
  tapped); and `action` (`light.connect`, `light.write`, `plug.switch`, `tank.add`, `post.comment`, `post.photo`, and
  `fishid` once its screen is in: whether it worked and why not, as a code from a fixed list, `Event.Kind`, or a post's
  refusal by the site's code from a list, else `other`; never an error's text). No account, name, device address or
  name, tank name, search text or photo. An event the contract wouldn't take isn't sent (`Event.fits`); `ContractTests`
  checks the app's rules against the contract's schema, and fails when they differ.
- **iOS's reports** (MetricKit), cut down to what the privacy policy names by an allow-list at every level
  (`Diagnostic.kept`; a field it doesn't name, or of another shape, is dropped, and a report left empty isn't sent): of a day's measures,
  the build, iOS's version, the model and the quit, hang, launch and memory measures; crashes and hangs with their call
  stacks, their codes or length, and no free text. The region, low power mode, network, cellular, location, display,
  GPU, disk and animation measures and other kinds of diagnostics never leave the phone. In a
  `{kind, app, os, device, payload}` wrapper; one over 1 MiB isn't sent.
- **When**: every 30 s and when the app goes to the background, off the main thread. They wait in a file in the caches
  folder (500 events at most, the oldest dropped; 8 reports). After a failure the next try waits 30 s, doubling up to 30
  minutes; a batch refused as it is, or for too many this hour (429), is dropped. Our own copies are marked as their
  page views are (`OwnCopy`), and the Worker stores theirs as tests. The site's pages they open in Safari carry
  `aqcheck=1` (`SiteMark`), every link, so the site leaves that tab's views out of its readers'.
- **Off** until the site's index, read fresh at this launch, says `telemetry: true` (`HandbookIndex.telemetry`; the
  copy kept from an earlier launch doesn't count; absent or false, the app drops what waits and records nothing), and
  whenever the reader turns off "Gửi thống kê" (in the Tài khoản sheet). Either switch holds at once: nothing more is sent, the queue asks both before each request, and
  what waits is dropped.

On the simulator the requests go to a stand-in Worker (`FakeCollector`), shown to the UI tests as `telemetry-received`
(`TelemetryFlowTests`), and whether the queue's file is on the phone as `telemetry-queue`; `-site-telemetry` gives the
fixed index the site's flag, `-index-kept-only` reads only the copy kept from an earlier launch (the site's never
comes), and `-telemetry-down` makes the stand-in answer 503.

## Performance budgets

`AquaTomeUITests/PerformanceTests` measures launch (to the first screen answering touches) and flinging through 800 fish
(`-large-handbook`: the app's CPU time and peak memory). Job `perf` runs them on a GitHub-hosted Mac's simulator, archives the app
unsigned for its size, and `scripts/check-perf.py` checks each median against `perf-budgets.json`; a budgeted measurement
that's missing or reads 0 fails. A method tried more than once leaves a set of measurements for each attempt that
measured, with nothing in them to tell which: the check reads every set, says how many, and budgets the worse median of
each measure (it never keeps the last alone), and it names an attempt that failed before its measurements were kept,
from the tests' tree. The simulator reports no scroll hitches, so the list is budgeted by the CPU time it
costs (1.7% apart run to run on CI); the runners' virtual Macs read CPU instructions as 0.
Budgets only tighten (`docs/governance.md`, Mobile apps rule 5). They're kept in that file rather than an Xcode
`.xcbaseline`, which belongs to one machine model and would silently stop applying when the hosted runners change.

Reading a change on one Mac: build main and the change, run `testFlingingThroughTheFish` on one simulator copy, main and
the change in turn (at least main, change, main, change), and give the runs' result bundles to `scripts/check-perf.py
--paired` in the order they ran. On the leads' Mac (iPhone 17, iOS 26.5, Debug) the peak moves with the build itself:
main with another change's code compiled in and never called read 565 kB above main, and unused code on the fling's path
read 0.9 MB below it (2026-12-20). So a rise counts only at about 1 MB or more, past main's own spread in the same turn,
with no overlap between the runs; then it is shown by its cause (the code taken out, the level back), as the guide
cover's drawing and the Hôm nay cards' page were (2026-12-18). Under that the reading says no rise is shown, and a run
that crossed the two levels voids the pair. The budget step on GitHub is the gate; a reading on one Mac gates nothing.

The app icons a reader chooses (`AppIconPicker`, drawn by `scripts/app-icons.py`) are much of the app's size: 32
alternates at home-screen sizes only (iPhone 60 pt @2x/@3x, iPad 76 and 83.5 pt @2x; iOS scales them down for
Spotlight, Settings and notifications), measured on one Mac, 2026-11-03 (the previews 2026-11-04):

| Icons | Archive (all devices) | One iPhone (phone @3x)* |
| --- | --- | --- |
| 23 fish | 3,921.7 kB | 924.0 kB |
| 6 seasonal | 882.4 kB | 207.6 kB |
| 3 earlier designs | 58.5 kB | 13.5 kB |
| Their previews in the picker (33, with the default's) | 297.5 kB | 183.1 kB |
| The app without them | 3,078.1 kB | 3,052.7 kB |
| The app with them | 8,229.9 kB | 4,395.5 kB |

\* An estimate: `assetutil` thinning of the archive's `Assets.car` for an iPhone at @3x, the rest as archived (the
binary is arm64 only). Not an App Store export's thinning report, which needs signing. The size budget is on the
archive. Each icon cost about 150 kB there and 40 kB on one iPhone, before quantizing: its gradients barely compress
(CoreUI keeps each size as ARGB, lzfse), where the flat earlier designs cost 20 kB. With the 40, 29 and 20 pt sizes too
the archive was 10,625 kB. An icon set doesn't load as an image, so the picker shows each icon from a preview at its 64
points, @2x and @3x, stored lossy: 308 kB for the 33 by actool alone, where lossless pictures are 1,178 kB and SVG 2,233
kB (actool keeps three pictures of an SVG beside it). The last row also has #445's code (+18 kB).

The default since 2026-11-04, the round fish with leaf fins (the owner's choice; the AT stays an alternate), costs more
than the AT did. Its 1024 is kept for iPhone and iPad (one universal entry; actool writes one for each, and a device gets
its own), in three looks: as drawn, dark and tinted. They are gradients, which CoreUI stores as ARGB, lzfse, whatever the
asset catalog says, so `app-icons.py` quantizes each (pngquant, dithered, 256 colours): the drawn one costs 246.4 kB a
device where it cost 467.9 lossless, alike at home-screen and App Store sizes (faint rings around its glows only at full
size). Without dithering it bands; without its glows it would cost 155 kB lossless but look flatter. Per device: the
drawn 1024 246.4 kB (the AT's 25.3), dark 89.1, tinted 33.7; the home-screen PNGs beside the app 49.2 kB (the AT's 8.5).
With the picker's three new alternates (a book-page fin, a magnifier, the AT) and their previews, the archive is 9,367.4
kB, 4,933.5 kB on one iPhone (the same estimate).

The alternates drawn by `app-icons.py` (34 of them; the AT, flat and hand-drawn, isn't: its gamma moves its colour) are
quantized the same way since 2026-11-04: Assets.car 6,243.8 → 3,171.9 kB, so the archive is 6,295.5 kB, 4,211.8 kB on
one iPhone (the table above is from before). At home-screen size each looks as it did; zoomed in with the contrast
pushed, the dark glows show faint grain, and one glow's edge faint rings; no bands.

Release builds optimize for size (`-Osize`: the project's Release setting, and `swiftSettings` for the kit's modules):
the app does nothing CPU-heavy, and its archive is 10% smaller (1,310 → 1,180 kB, 2026-11-01). The performance tests run
Debug builds, so they don't see it.

## The flows on CI

The handbook flows check mixed searches in Tìm. Each kind shows up to three matches, with videos counted separately from written guides. “Xem tất cả” selects that kind and returns to its chip and first result, including long lists at the largest text size. A kind’s full list still loads a page at a time.

The glossary flows verify that related terms in `Xem thêm` show their published meanings (wrapping up to two lines at standard sizes and unwrapped at accessibility sizes, omitting generic labels when a definition is absent) and push their native pages.

The Hôm nay editorial card flows (`TodayCardsFlowTests`) verify all five planned card types (`trivia`, `new-species`, `trend`, `event`, `product`) in feed and opened-post views, whole-photo framing, Unsplash feed credits, offline fallback to words-only, event metadata cards, `Liên quan trong cẩm nang` push/return, and `Nguồn` links.

`ios.yml` runs the UI flows in two tiers:

The guide-top flows cover a guide's category cover on Hôm nay, Khám phá, lists, and read-next rows, and its title and single page menu when it has no lead photo.

- **A pull request** runs the smoke set, ten flows across the app's main journeys (the app starts and its tabs open, a
  search opens a page the app draws, a fish's facts, a tank made and a fish put on it, the tank-mates check, the fake
  light connected and a preset written, a sign-in on the stand-in server, a shelf kept for offline: about 6 minutes
  after the build), when its change can reach any flow. With it: the whole class of each flow file it edits, so a
  check added or changed is seen to pass; and the page shots of the screens its change reaches (governance rule 6;
  `SHOTS` in `flow_lists.py` names each shot's screen), all of them when it can reach every flow or edits
  `PageShotsFlowTests`. The whole class took 30 minutes of a pull request's run on GitHub's Macs (2026-11-08). The other flows its change can reach run on main after the merge: `scripts/flow_lists.py`
  maps the app's folders and files to them, and the job "which flows this change needs" names their classes in a
  notice. Label the pull request `ios-full` to run them on it, as on a change to a model many flows share
  (LightsModel, HandbookModel's fixture, AccountModel). `ios.yml`, `flows-to-run.py`, the scripts the flow jobs run
  and the flows' shared code (a file in `AquaTomeUITests` that isn't a class's own) run every flow. The lists
  `flows-to-run.py` reads (`flow_lists.py`: what a test of each class takes, and what each path reaches) run none, as
  they change only what a run picks: its `--test` checks them on every run, and fails when a flow they name is renamed.
  A pull request's flows go into as few jobs as hold them in 25 minutes of tests each (a class's time is its tests'
  count times its `TEST_SECONDS` in `flow_lists.py`; a class past 25 minutes goes by test), as each job builds the app
  and waits for one of GitHub's five Macs; the run's notice "Flows by job" names what each ran. Job `perf` (with the kit's tests and the translations) runs on every ready
  pull request; job `kit` runs the kit's tests nightly, when `perf` doesn't. Until 2026-11-05 a pull request also ran
  every flow its change could reach, one to two and a half hours of GitHub's Macs: the owner chose this instead.
  The species-page flows cover credit placement and its jump to Sources, missing fish and plant documents, the browser
  menu, and a chat link that keeps its heading in the web fallback.
- **Every flow** runs on main after merges, every night at 02:30 Vietnam time on main (without `perf`: each change was
  measured by its pull request's run), by hand (Actions → "iOS app: build and tests" → Run workflow), and on a pull
  request labelled `ios-full`: in ten jobs, packed by their time, and `flows-to-run.py --test` fails when one would hold
  more than 75 minutes of flows (about 85 with its build; GitHub stops a job at 120). Job `app (2)` runs every flow the
  others don't name, so a test or a class the script's reading of the files misses still runs. Adding a label runs the pull request again, in place of its run in progress: `ios-full`
  with every flow, any other label as a push would. A main run that started is never cancelled; of those waiting for
  it, only the newest is kept (a merge, the nightly run or one by hand), and it covers every merge since the last run
  (a full run for each merge held the own Mac for hours when several merged at once). So a run by hand on main that is
  still waiting is dropped when a merge lands, and a break main's run catches may come from any merge since its last
  run.

A failed job on main's run opens an issue labelled `ios-main-red` (job `report`), or comments on the one open; main's
next run with every job passed closes it. A break that only main's run catches is fixed forward first, in a pull request
of its own. If the notice on the pull request that broke it didn't name the flow, give `flow_lists.py` the rule that
would have.

## CI's own Mac

Jobs `app`, `handbook` and `lights` of `ios.yml` run on the repository's own Mac (a self-hosted runner, label
`aquatome`) for main: after merges, the nightly run and a run by hand; job `kit` too, nightly. GitHub's Macs keep every pull request, which then
have their five to themselves, and job `perf` (its budgets are GitHub's Macs' readings). One runner takes them,
`aquatome-ci`, one job at a time: that Mac is also someone's working machine, and two runners with pull requests on
them overloaded it on 2026-11-05. Its service has `Nice` 10, which reaches its builds but not the simulator's processes:
launchd starts those, at normal priority. Its flow jobs test on one simulator, with no copies: with two, a 0.4 s job on
the Mac took 5 to 12 s (2026-11-08). They take their turn with everyone else's simulator runs through
`scripts/sim-run.py` (one at a time, at most two copies of a simulator), so a job can wait for a lead's run and a lead's
run for a job, and the job's time limit there is longer to allow for it. A full run on main takes hours on one runner;
of the runs waiting, only the newest is kept.

The runners run as AquaTome CI (`aquatomeci`), a standard macOS user of CI's own, not as the owner: CI's code can't
read the owner's home folder, which is closed to other users, or use the owner's keys, and a TestFlight upload's
keychain changes are that user's alone. `ios.yml` only routes: a fork's pull request runs its own copy of
the workflows, which can name the label. What keeps others' code off the Mac is the runner's job-started hook
(`ACTIONS_RUNNER_HOOK_JOB_STARTED` in its `.env`, a script outside the repository): any job but one of main's (a push,
the nightly run, a run by hand) fails before its first step, and so does any job with under 40 GB free on that Mac. Its
job-completed hook (`ACTIONS_RUNNER_HOOK_JOB_COMPLETED`) deletes the job's `build/`, so builds and test results don't
pile up. Approving an outside contributor's run (required for every one, by the repository's Actions setting) runs
their workflows, on GitHub's Macs if the hook holds; read them first.

- Off, when the Mac is away or asleep: `gh variable set IOS_LOCAL_RUNNER --body off`. New runs then go to GitHub's Macs;
  runs already queued for the Mac wait for it. "Re-run failed jobs" keeps where the jobs ran: re-run all jobs instead.
  `--body on` brings them back.
- The runners: in AquaTome CI's home, `actions-runner/aquatome-upload` holds `aquatome-ci` (label `aquatome`, main's
  flows) and `actions-runner/upload` holds `aquatome-upload` (label `aquatome-upload`, TestFlight's uploads, so an
  upload never waits behind the flows). Their hooks are in `actions-runner/hooks/`; the upload runner's job-started hook
  takes only `testflight.yml` on main. One LaunchDaemon, `run.aquatome.ci-runner` (`Nice` 10, its own security
  session), starts both at boot with nobody signed in: its program, `runsvc.sh` in the first folder, runs each runner's
  own service script (`bin/runsvc.sh`); never `svc.sh install`, which writes a login service. An admin made the user
  and the daemon once (`sudo bash apps/ios/scripts/ci-user.sh`, `--undo` to take them away). The owner's account can
  act as that user (`sudo -u aquatomeci`) and restart the daemon (`sudo launchctl kickstart -k
  system/run.aquatome.ci-runner`) without a password, never the other way round. The owner's own runners,
  `aquatome-mac-1` and `aquatome-mac-2`, stay registered, stopped and disabled, to fall back on. The Mac must not
  sleep. They build with that Mac's own Xcode, which can be newer than GitHub's, the one TestFlight's builds use: main
  can fail what a pull request's run passed, or pass what the shipped build gets wrong.
- One queue for both users: each one's `~/.cache/aquatome/checks.lock` and `sim.lock` link to the same files in
  `/Users/Shared/aquatome/`, so the runner's jobs take their turns with the leads' work.
- The flows' simulator: `aquatome-ci-1` among AquaTome CI's own simulators (the owner's own `aquatome-ci-1` was
  `aquatome-mac-1`'s), made in the daemon's context with
  `xcrun simctl create aquatome-ci-1 "iPhone 17" com.apple.CoreSimulator.SimRuntime.iOS-26-5`, with its id in the
  runner's `.env` as `AQ_CI_UDID=<id>`. The owner's `simctl` doesn't list it. The simulator jobs' `scripts/wait-for-simulator.sh` erases it first, points
  xcodebuild at it, and shuts it down after. The flow jobs run xcodebuild with `exec`, so a cancelled job's stop
  reaches it; as a net under that, the script also stops any xcodebuild still working in that runner's own checkout
  (after a job, and before the next) and clears `build/` before a job. Two runners never share one (each would erase
  the other's mid-test), and nothing else on that Mac may use a simulator named `aquatome-ci-*`.

## AquaTomeKit

`AquaTomeKit/` is a Swift package with the device code, no UI:

| Module | What |
| --- | --- |
| `Chihiros` | Frames and replies (a port of the site's `apps/site/src/scripts/chihiros.ts`), the timeline's rules as the site's light page has them (`Plan.swift`: handles kept apart, ramps that fit, the day's curve, the day preview's pace; `Colour.swift`: the colour a mix shows, a tank lit by it, the looks), `LightSession` (the order and pace the light accepts, and going back to the schedule after levels set by hand), `FakeLight` (tests, simulator) |
| `WeekAqua` | Week Aqua lights of model code 5746 (docs/research/aquarium-device-control.md): the frames, the light told by its manufacturer data and name (other codes listed, never written to), `WeekAquaSession` (one light or a group, in the order the lights take: clock, manual mode, levels, timer, manual mode, each frame to every light, half a second apart; the lights never answer), `FakeWeekAqua` (tests, simulator) |
| `ChihirosBLE` | CoreBluetooth: scan for lights (Chihiros and Week Aqua), connect, acknowledged writes; a Week Aqua light's frames go to `fff2` only, without response, never to its firmware-update service |
| `light-harness` | A Mac command line that drives a real light through the same code |
| `Tanks` | "Bể của tôi": the site's tank and device records (`packages/schema/src/tanks.ts`), checked and merged as `docs/my-tanks-sync.md` says; a plug put on a tank and its outlets named (`PlugRecord`), the outlet a light is plugged into (`PowerOutlet`); the volume tool's formulas and its page's form (`Volume.swift`, `VolumeForm.swift`, ports of `apps/site/src/scripts/volume.ts` and its page's script) |
| `Handbook` | The site's page index for the app (`/app/<lang>.json`, `apps/site/src/lib/app-index.ts`), with each fish's figures and behaviour under the tank-mates tool's names, each guide's subject and the fish and plants it names, a video guide's length, the video series, and each tool's own words for search, what it's browsed by (fish groups, plant care, the site's home picks and its words for them), the pages as blocks to draw natively (`PageDoc`, `/app/pages/`, read leniently: a block it can't read is "open on the web"; `PageCache` keeps their shards on the phone, read again once a run), and searching it: without accents, đ as d, any word order, a page named what was searched for first (by its name, scientific name or another name, as the site's search ranks it: "bảy màu" finds Cá bảy màu before Bảy màu Koi), a tool's own words after every name; where a link in a page goes (`PageRoute`, `AppScreen`, whose `page` case is a page the index lists, opened on the tab in front, or a taxon or origin page `HandbookShelves.page(at:)` draws from the fish's taxa and places; `ShopLink`, the site's /go/ links, which our own copies resolve under their mark before opening the shop; `AboutTheSite`, the site's about, contact and privacy pages, which open in the browser); the tank-mates tool's fish and tank from its link, as its page reads them (`TankMatesLink`); the script that shares the tanks with a page (`PageBridge`, tested in JavaScriptCore); the fish-ID tool's request and answers (`FishId`); the chat's (`Chat`, `protocols/chat.openapi.json`: the question, its stream's events by name, a turn's blocks with the index's figures and the page's blocks, when a question starts a new conversation), its stream read by `ServerEvents`, by the event-stream standard's rules and by any event's name; what's new on the site (`Latest`, `/app/latest/<lang>.json`, `apps/site/src/lib/app-latest.ts`: its /vi/moi-cap-nhat/ list, each entry a page the index lists; `LatestFile` keeps it on the phone) |
| `TankCheck` | A tank's fish checked as the site's tank-mates tool checks them: the site's own code (`apps/site/src/scripts/tank-check.ts`), bundled into `tank-check.js` by `apps/site/scripts/app-tank-check.mjs` and run in JavaScriptCore, never ported. The site's tests fail when the bundle is older than the site's code. A breed that is a form of a species (`of` in the index) goes to it as that species, and the check makes a species and its breeds one fish |
| `AccountSync` | Signing in to an aquatome.com account and syncing "Bể của tôi" with it (`protocols/accounts.openapi.json`): a bearer token, no cookies; Google's sign-in without its SDK (`GoogleOAuth`: its page, its answer, the code exchanged with PKCE); `FakeAccounts`, the server in process, and `FakeGoogle`, Google's page and token endpoint in process (tests, simulator), the fish-ID tool's too. The owner's dashboard (`protocols/owner-dashboard.openapi.json`): `Owner`, its replies read leniently; `OwnerClient`, its requests with the account's session; `OwnerAccess`, who sees it (200 the owner, the Worker's 404 not, 401 signed out) and what is kept; `FakeOwner`, its replies on the stand-in server |
| `Telemetry` | The app's anonymous telemetry (below): the events the privacy policy lists, the queue and its sending, the site's and the reader's switches; `FakeCollector`, the Worker's endpoints in process (tests, simulator) |
| `Plugs` | Smart plugs (docs/smart-plugs.md): `PlugSource`, where they come from (`TuyaPlugs`: Tuya's cloud with the reader's project keys, signed requests, the list, a switch read back, a strip's timers read: `PlugTimer`, once per light's card: `OutletTimers`), `PlugBoard`, what the app shows and the switching rules, whichever source it is; `FakeTuya`, Tuya's cloud in process (tests, simulator) |
| `FishLamp` | The owner's Love Ecology light, which the Fish lamp app drives by broadcast (docs/research/aquarium-device-control.md): their recorded commands (`love-ecology.json`, off, on and eight colours), the service UUIDs that carry one, and a command unscrambled, which the tests check each recording's command against |

```sh
cd apps/ios/AquaTomeKit
swift test
```

A read-only check of the Tuya route against a real project (the owner's): `AQUATOME_TUYA_LIVE=1` with `TUYA_ACCESS_ID`
and `TUYA_ACCESS_SECRET` set, `swift test --filter liveListRead`. It reads the list once, switches nothing, and prints
counts only.

The tests read `protocols/chihiros-vectors.json`, `protocols/tanks-vectors.json`, `protocols/tankmates-vectors.json`,
`protocols/filter-vectors.json`, `protocols/search-vectors.json`, `protocols/page-vectors.json`,
`protocols/unlisted-vectors.json` and `protocols/volume-vectors.json`, the same vectors as the site's tests, and the
chat's recorded answers (`protocols/chat-stream-*.sse`, `chat-rate.json`), which the site's tests check against the
contract, and `protocols/weekaqua-vectors.json`, for the site to share when it drives Week Aqua lights. A protocol or
schema change updates the vectors and both implementations together.

## Testing on a real light

The iOS Simulator has no Bluetooth. Drive the light from a Mac with the harness, from a terminal that has Bluetooth
permission:

```sh
swift run light-harness status                       # firmware, clock, saved schedule
swift run light-harness write 13:00 19:00 15 40 50 60
swift run light-harness clock-at 03:07               # a wrong clock…
swift run light-harness clock                        # …set right again
swift run light-harness restore                      # always, at the end
```

`restore` writes the owner's everyday schedule (12:00–20:00, 70% red/green/blue, 30-minute ramp) and checks the light
reports it. Light names carry the device's address, so the harness doesn't print them; keep them out of the repository.

Week Aqua lights (model code 5746 only; another code is listed, never connected to or written):

```sh
swift run light-harness weekaqua scan                                 # model codes, the end of each address
swift run light-harness weekaqua write 54 114 57 117 02:50 02:40      # R G B UV (0–235), on, off: every 5746 light as one group
swift run light-harness weekaqua write 0 0 235 0 02:50 02:40 --manual-bytes 2   # manual mode as FD F1 alone
```

They report nothing back, so check each write by eye. `weekaqua write 54 114 57 117 02:50 02:40` puts the owner's group back
as WEEK AQUA leaves it.
