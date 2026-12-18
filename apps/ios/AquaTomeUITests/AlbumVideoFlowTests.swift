import XCTest

/// A fish's videos in its album (docs/design/album-videos.md), on v2's page of Cá neon with a stand-in album
/// (`-album-<photos>-<videos>`, HandbookIndex.fixturePagesWithAnAlbum) and a stand-in for YouTube (PagePlayer.standIn): after its
/// photos in the page's row, in the grid and in the viewer, counted with them, each played on its own slide only once Play is
/// tapped, and let go of as the slide is left.
final class AlbumVideoFlowTests: XCTestCase {
  private let first = "Đàn neon trong bể thủy sinh", second = "Cá neon ăn trùn chỉ", refused = "Cá neon đẻ trứng"

  override func setUp() { continueAfterFailure = false }
  override func tearDown() { XCUIDevice.shared.orientation = .portrait }

  /// 28 photos and a video: the counts say both, the video takes the row's sixth place, and the grid has it under the photos.
  func testAVideoFollowsThePhotosOnThePageInTheGridAndInTheViewer() {
    let app = openNeon("-album-28-1")
    let banner = app.buttons["v2-lead-photo-grid"]
    XCTAssertTrue(banner.waitForExistence(timeout: 5), "no way into the grid")
    XCTAssertTrue(banner.label.hasSuffix("Xem tất cả 28 ảnh, 1 video"), banner.label)
    let video = app.buttons["v2-album-video-1"], all = app.buttons["v2-gallery-all"]
    inTheRow(app, video)
    XCTAssertEqual(video.label, "Video YouTube, \(first), Aquarium Co-op, 5 phút 33 giây")
    XCTAssertTrue(app.buttons["Ảnh thử 5"].exists && !app.buttons["Ảnh thử 6"].exists, "not five photos before the video")
    inTheRow(app, all)
    XCTAssertTrue(all.label.contains("Xem tất cả 28 ảnh, 1 video"), all.label)
    all.tap()
    XCTAssertTrue(app.staticTexts["28 ảnh · 1 video"].waitForExistence(timeout: 5), "the grid's title doesn't count the video")
    let tile = app.buttons["grid-video-1"]
    XCTAssertTrue(app.scrolledDown(to: tile).isHittable, "no video under the photos")
    XCTAssertTrue(app.staticTexts["grid-videos-heading"].exists, "the videos have no heading")
    XCTAssertTrue(app.navigationBars["28 ảnh · 1 video"].exists, "the bar doesn't say both once the title is gone")
    tile.tap()
    XCTAssertTrue(app.staticTexts["slide-title"].waitForExistence(timeout: 5), "the viewer isn't on the video")
    XCTAssertFalse(app.staticTexts["29/29 · 28 ảnh · 1 video"].exists, "the counter shows before a tap")
    tapTheBlack(app)
    XCTAssertTrue(app.staticTexts["29/29 · 28 ảnh · 1 video"].waitForExistence(timeout: 3), "no counter after a tap on the black")
    // A photo's slide counts the same.
    swipeTheBlack(app, left: false)
    XCTAssertTrue(app.staticTexts["28/29 · 28 ảnh · 1 video"].waitForExistence(timeout: 5), "a photo's counter doesn't count the video")
    app.buttons["viewer-close"].tap()
    XCTAssertTrue(app.buttons["grid-photo-28"].waitForExistence(timeout: 5), "the grid isn't on the photo the viewer closed on")
  }

  /// No video: every count as it was, and the viewer's counter has the gallery's note.
  func testWithNoVideoTheCountsStayThePhotos() {
    let app = openNeon("-album-28-0")
    let banner = app.buttons["v2-lead-photo-grid"]
    XCTAssertTrue(banner.waitForExistence(timeout: 5), "no way into the grid")
    XCTAssertTrue(banner.label.hasSuffix("Xem tất cả 28 ảnh"), banner.label)
    banner.tap()
    XCTAssertTrue(app.staticTexts["28 ảnh"].waitForExistence(timeout: 5), "the grid's title changed")
    XCTAssertFalse(app.staticTexts["grid-videos-heading"].exists, "a Video part with no video")
    app.buttons["grid-photo-1"].tap()
    app.showViewerWords()
    XCTAssertTrue(app.staticTexts["1/28 · 28 ảnh từ iNaturalist và Wikimedia Commons, giấy phép mở."].waitForExistence(timeout: 5), "the counter lost the note")
  }

  /// Five photos and a video, then one photo, the page's own, and five videos: six in all have the row, the last tile and the grid.
  func testFewPhotosAndVideosMakingSixHaveTheRowTheTileAndTheGrid() {
    for (flag, count) in [("-album-5-1", "5 ảnh, 1 video"), ("-album-1-5", "1 ảnh, 5 video")] {
      let app = openNeon(flag)
      let all = app.buttons["v2-gallery-all"]
      inTheRow(app, app.buttons["v2-album-video-1"])
      XCTAssertFalse(app.buttons["v2-album-video-2"].exists, "\(flag): more than the first video in the row")
      inTheRow(app, all)
      XCTAssertTrue(all.label.contains("Xem tất cả \(count)"), "\(flag): \(all.label)")
      all.tap()
      XCTAssertTrue(app.staticTexts[count.replacingOccurrences(of: ", ", with: " · ")].waitForExistence(timeout: 5), "\(flag): no grid")
      XCTAssertTrue(app.scrolledDown(to: app.buttons["grid-video-1"]).isHittable, "\(flag): no video in the grid")
      app.terminate()
    }
  }

  /// No photo in the album, or fewer than six in all: the row is the videos alone, all of them, with no way to a grid. In the
  /// viewer nothing of YouTube's loads before Play; its player then takes the frame's place, keeps a drag that starts on it, and
  /// goes with its slide and with the viewer.
  func testAVideoPlaysOnItsSlideAndGoesWithIt() {
    let app = openNeon("-album-0-2")
    let video = app.buttons["v2-album-video-1"]
    inTheRow(app, video)
    XCTAssertTrue(app.buttons["v2-album-video-2"].exists, "not every video in the row")
    XCTAssertFalse(app.buttons["v2-gallery-all"].exists || app.buttons["v2-lead-photo-grid"].exists, "a way to a grid")
    video.tap()
    let play = app.descendants(matching: .any)["slide-play"], player = app.descendants(matching: .any)["slide-player"]
    XCTAssertTrue(play.waitForExistence(timeout: 5), "no Play")
    XCTAssertEqual(play.label, "Phát video: \(first)")
    XCTAssertTrue(app.links["Xem trên YouTube: \(first)"].exists, "no way to YouTube")
    expectPlayers(app, "made 0 alive 0", "a player before Play")
    let place = play.frame
    XCTAssertEqual(place.midY, app.frame.midY, accuracy: 1, "the frame isn't in the screen's middle")
    play.tap()
    XCTAssertTrue(asked(app, "video neonVid_001 from 0").waitForExistence(timeout: 15), "it didn't play")
    XCTAssertTrue(play.waitForNonExistence(timeout: 5), "the frame still over the player")
    XCTAssertEqual(player.frame, place, "the player isn't in the frame's place")
    // A drag on the player is the player's; on the black, the pager's.
    drag(app, from: CGVector(dx: 0.8, dy: 0.5), to: CGVector(dx: 0.2, dy: 0.5))
    XCTAssertTrue(asked(app, "video neonVid_001").exists, "a drag on the player turned the page")
    swipeTheBlack(app, left: true)
    XCTAssertTrue(app.links["Xem trên YouTube: \(second)"].waitForExistence(timeout: 5), "a drag on the black didn't turn the page")
    expectPlayers(app, "made 1 alive 0", "the player stayed after its slide")
    tapTheBlack(app)
    XCTAssertTrue(app.staticTexts["2/2 · 2 video"].waitForExistence(timeout: 3), "no counter")
    XCTAssertTrue(app.buttons["Video 1 trên 2"].exists, "no strip")
    app.buttons["Phát video: \(second)"].tap()
    XCTAssertTrue(asked(app, "video neonVid_002 from 0").waitForExistence(timeout: 15), "the second didn't play")
    // Pulled down on the black, it closes, and the player with it.
    drag(app, from: CGVector(dx: 0.5, dy: 0.2), to: CGVector(dx: 0.5, dy: 0.6))
    XCTAssertTrue(app.buttons["viewer-close"].waitForNonExistence(timeout: 5), "a pull down didn't close it")
    XCTAssertTrue(app.buttons["v2-album-video-1"].waitForExistence(timeout: 5), "not back on the page")
    expectPlayers(app, "made 2 alive 0", "the player stayed after the viewer")
  }

  /// A video alone has no counter and no strip. One that never comes: the frame and Play again with the page player's words, and
  /// Play tries again.
  func testAVideoThatDoesNotComeSaysSoAndPlaysAgainOnATap() {
    let app = openNeon("-album-0-1", "-silent-player", "-impatient")
    inTheRow(app, app.buttons["v2-album-video-1"])
    app.buttons["v2-album-video-1"].tap()
    let play = app.buttons["Phát video: \(first)"]
    XCTAssertTrue(play.waitForExistence(timeout: 5), "no Play")
    tapTheBlack(app)
    XCTAssertFalse(app.staticTexts["1/1 · 1 video"].waitForExistence(timeout: 1), "a counter for one video")
    play.tap()
    XCTAssertTrue(app.descendants(matching: .any)["Đang tải video"].waitForExistence(timeout: 3), "no sign it's coming")
    let failed = app.staticTexts["slide-failed"]
    XCTAssertTrue(failed.waitForExistence(timeout: 20), "the spinner stayed")
    XCTAssertEqual(failed.label, "Không mở được video. Kiểm tra mạng rồi thử lại.")
    XCTAssertTrue(play.exists, "no Play to try again")
    XCTAssertLessThan(failed.frame.maxY, app.staticTexts["slide-title"].frame.minY + 1, "the words aren't between the frame and the title")
    expectPlayers(app, "made 1 alive 0", "the player that never came up stayed")
    play.tap()
    expectPlayers(app, "made 2 alive 0", "no second try, or it stayed", timeout: 20)
  }

  /// One YouTube's player refuses: the words, and the frame opens it on YouTube, read as a link.
  func testAVideoYouTubeRefusesOpensThere() {
    let app = openNeon("-album-0-3")
    inTheRow(app, app.buttons["v2-album-video-3"])
    app.buttons["v2-album-video-3"].tap()
    let play = app.buttons["Phát video: \(refused)"]
    XCTAssertTrue(play.waitForExistence(timeout: 5), "no Play")
    play.tap()
    XCTAssertTrue(app.staticTexts["slide-refused"].waitForExistence(timeout: 15), "no words that it plays only on YouTube")
    expectPlayers(app, "made 1 alive 0", "the refused player stayed")
    let out = app.links.matching(identifier: "slide-play").firstMatch
    XCTAssertEqual(out.label, "Xem trên YouTube: \(refused)", "the frame doesn't say it leaves the app")
    out.tap()
    let safari = XCUIApplication(bundleIdentifier: "com.apple.mobilesafari")
    XCTAssertTrue(safari.wait(for: .runningForeground, timeout: 15), "the frame didn't open it on YouTube")
    app.activate()
  }

  /// The phone turned: the frame alone between the buttons, the way to YouTube in its margin, the player playing on; turned back,
  /// its words again.
  func testThePhoneTurnedShowsTheVideoAloneAndPlaysOn() {
    let app = openNeon("-album-0-2")
    inTheRow(app, app.buttons["v2-album-video-1"])
    app.buttons["v2-album-video-1"].tap()
    app.buttons["Phát video: \(first)"].tap()
    XCTAssertTrue(asked(app, "video neonVid_001 from 0").waitForExistence(timeout: 15), "it didn't play")
    XCUIDevice.shared.orientation = .landscapeLeft
    let out = app.links["viewer-youtube"], player = app.descendants(matching: .any)["slide-player"]
    XCTAssertTrue(out.waitForExistence(timeout: 5), "no way to YouTube in the margin")
    XCTAssertFalse(app.staticTexts["slide-title"].exists, "the title still there")
    let f = player.frame
    XCTAssertEqual(f.width / f.height, 16 / 9, accuracy: 0.02, "\(f) isn't 16:9")
    XCTAssertGreaterThanOrEqual(f.minX, out.frame.maxX, "\(f) is under the way to YouTube")
    XCTAssertLessThanOrEqual(f.maxX, app.buttons["viewer-close"].frame.minX, "\(f) is under ✕")
    XCTAssertTrue(asked(app, "video neonVid_001").exists, "another player")
    XCUIDevice.shared.orientation = .portrait
    XCTAssertTrue(app.staticTexts["slide-title"].waitForExistence(timeout: 5), "its words didn't come back")
    expectPlayers(app, "made 1 alive 1", "the player didn't play on through the turns")
  }

  /// The largest text: the frame under ✕, its words whole under it, and the counter and the strip last in the same scroll.
  func testAtTheLargestTextTheSlideScrolls() {
    let app = openNeon("-album-0-4", "-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL")
    inTheRow(app, app.buttons["v2-album-video-4"])
    app.buttons["v2-album-video-4"].tap()
    let play = app.descendants(matching: .any)["slide-play"], close = app.buttons["viewer-close"], counter = app.staticTexts["4/4 · 4 video"]
    XCTAssertTrue(play.waitForExistence(timeout: 5), "no Play")
    XCTAssertEqual(play.frame.minY, close.frame.maxY + 8, accuracy: 2, "the frame isn't just under ✕")
    XCTAssertTrue(counter.waitForExistence(timeout: 3), "the counter isn't always there at this size")
    repeatUntil(counter.isHittable, times: 6) { drag(app, from: CGVector(dx: 0.5, dy: 0.8), to: CGVector(dx: 0.5, dy: 0.4)) }
    XCTAssertTrue(counter.isHittable, "the counter isn't at the scroll's end")
    XCTAssertTrue(close.exists, "a scroll closed the viewer")
    XCTAssertLessThan(app.links["slide-youtube"].frame.maxY, counter.frame.minY, "the counter covers the words")
  }

  /// A video playing in the page pauses as the viewer opens over it: its cover is clear, so the page isn't told it's gone.
  func testThePagesVideoPausesAsTheViewerOpens() {
    let app = openNeon("-album-0-2")
    let play = app.buttons["Phát video: \(first)"]
    repeatUntil(play.exists && play.isHittable, times: 30) { app.swipeUp() }
    play.tap()
    XCTAssertTrue(asked(app, "video neonVid_001 from 0").waitForExistence(timeout: 15), "it didn't play")
    let video = app.buttons["v2-album-video-1"]
    repeatUntil(video.exists && video.isHittable, times: 30) { app.swipeDown() }
    XCTAssertFalse(asked(app, "paused").exists, "paused before the viewer opened")
    video.tap()
    XCTAssertTrue(app.buttons["viewer-close"].waitForExistence(timeout: 5), "no viewer")
    app.buttons["viewer-close"].tap()
    XCTAssertTrue(asked(app, "paused").waitForExistence(timeout: 5), "the page's video played on under the viewer")
  }

  // MARK: Helpers

  private func openNeon(_ flags: String...) -> XCUIApplication {
    let app = XCUIApplication()
    app.launchArguments = ["-AppleLanguages", "(vi)", "-AppleLocale", "vi_VN", "-reset-defaults", "-fixed-handbook", "-fixed-pictures", "-count-players"] + flags
    app.launchForFlow()
    let fish = app.buttons["v2-fish-of-the-day"]
    XCTAssertTrue(fish.waitForExistence(timeout: 10), "no fish of the day")
    fish.tap()
    XCTAssertTrue(app.descendants(matching: .any)["v2-species"].waitForExistence(timeout: 5), "the fish's page didn't open")
    return app
  }

  /// Scrolls the page to its row of photos, then the row to `e`.
  private func inTheRow(_ app: XCUIApplication, _ e: XCUIElement) {
    let row = app.scrollViews["v2-photos-row"]
    _ = app.scrolledDown(to: row)
    XCTAssertTrue(row.exists, "no row of photos")
    repeatUntil(e.exists && e.isHittable && app.frame.contains(e.frame), times: 12) { row.swipeLeft(velocity: .slow) }
    XCTAssertTrue(e.exists && e.isHittable, "not in the row: \(e)")
  }

  private func tapTheBlack(_ app: XCUIApplication) { app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.2)).tap() }

  private func swipeTheBlack(_ app: XCUIApplication, left: Bool) {
    drag(app, from: CGVector(dx: left ? 0.85 : 0.15, dy: 0.2), to: CGVector(dx: left ? 0.1 : 0.9, dy: 0.2))
  }

  private func drag(_ app: XCUIApplication, from: CGVector, to: CGVector) {
    app.coordinate(withNormalizedOffset: from).press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: to), withVelocity: .fast, thenHoldForDuration: 0.05)
  }

  /// A line the stand-in player shows: what it was asked.
  private func asked(_ app: XCUIApplication, _ s: String) -> XCUIElement {
    app.webViews.staticTexts.matching(NSPredicate(format: "label CONTAINS %@", s)).firstMatch
  }

  /// The players' web views the app made and those still alive (`-count-players`), as "made 1 alive 0", within `timeout`.
  private func expectPlayers(_ app: XCUIApplication, _ count: String, _ why: String, timeout: TimeInterval = 5,
                             file: StaticString = #filePath, line: UInt = #line) {
    let e = app.staticTexts.matching(identifier: "players").firstMatch, p = NSPredicate(format: "label == %@", count)
    if XCTWaiter.wait(for: [expectation(for: p, evaluatedWith: e)], timeout: timeout) != .completed, !p.evaluate(with: e) {
      XCTFail("\(why): \(e.exists ? e.label : "no count")", file: file, line: line)
    }
  }
}
