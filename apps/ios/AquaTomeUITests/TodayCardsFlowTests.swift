import XCTest

@MainActor
final class TodayCardsFlowTests: XCTestCase {
  override func setUp() { continueAfterFailure = false }

  func testPhotoTriviaCardInFeedAndOpenedPostLightAndDark() {
    let app = launch(today: "2026-12-14", extra: ["-fixed-pictures"])
    let card = scrollClearOfTabBar(app, to: app.buttons["v2-today-card-trivia"].firstMatch)
    XCTAssertTrue(card.waitForExistence(timeout: 5) && card.isHittable, "photo trivia card missing in Hôm nay")
    XCTAssertTrue(card.label.contains("Cá rô đồng bò trên cạn bằng nắp mang"))
    capture(app, "today-card-photo-feed-light")

    card.tap()
    XCTAssertTrue(app.descendants(matching: .any)["v2-today-card-post"].waitForExistence(timeout: 5), "photo card post did not open")
    XCTAssertFalse(app.tabBars.firstMatch.isHittable, "tab bar should be hidden on opened card post")
    XCTAssertTrue(app.staticTexts["v2-card-post-credit"].waitForExistence(timeout: 5), "photo credit missing")
    XCTAssertTrue(app.staticTexts["v2-card-post-credit"].label.contains("Abu Hamas"))
    XCTAssertTrue(app.staticTexts["v2-card-post-credit"].label.contains("Wikimedia Commons"))
    assertLightStatusBar(context: "photo card post opened from scrolled Hôm nay in Light Mode")
    capture(app, "today-card-photo-post-light")

    let aboutRow = scrollClearOfTabBar(app, to: app.buttons["v2-card-about-row"].firstMatch)
    XCTAssertTrue(aboutRow.waitForExistence(timeout: 5) && aboutRow.isHittable, "Liên quan trong cẩm nang row missing")
    XCTAssertTrue(aboutRow.label.contains("Cá neon"))
    XCTAssertGreaterThanOrEqual(heightOnPixels(aboutRow), 44)

    let sourceRows = app.links.matching(identifier: "v2-card-source-row")
    let sourceRow = sourceRows.firstMatch
    XCTAssertTrue(sourceRow.waitForExistence(timeout: 5), "Nguồn source row missing or still exposed as button")
    let lastSource = sourceRows.element(boundBy: max(0, sourceRows.count - 1))
    repeatUntil(lastSource.exists && lastSource.frame.maxY > 0 && lastSource.frame.maxY <= app.frame.maxY - 24, times: 4) {
      app.swipeUp()
    }
    XCTAssertGreaterThanOrEqual(heightOnPixels(sourceRow), 44)
    capture(app, "today-card-photo-post-bottom-light")

    // Tap handbook row, verify native species page opens, then Back returns to card post and ✕ restores Hôm nay scroll position.
    let related = app.buttons["v2-card-about-row"].firstMatch
    if !related.isHittable { app.swipeDown() }
    XCTAssertTrue(related.waitForExistence(timeout: 5) && related.isHittable, "Liên quan row not hittable after scrolling")
    related.tap()
    XCTAssertTrue(app.descendants(matching: .any)["v2-species"].waitForExistence(timeout: 5), "about species page did not push")
    app.pageBack.tap()
    XCTAssertTrue(app.descendants(matching: .any)["v2-today-card-post"].waitForExistence(timeout: 5), "Back did not return to card post")
    app.pageBack.tap()
    let restored = app.buttons["v2-today-card-trivia"].firstMatch
    XCTAssertTrue(restored.waitForExistence(timeout: 5) && restored.isHittable, "✕ did not restore Hôm nay at the card's scroll position")

    // Verify real interactive left-edge swipe back (animations on, using the repo's zero-hold `edgeSwipe` helper).
    let swipeApp = launch(today: "2026-12-14", extra: ["-fixed-pictures"], animations: true)
    let swipeCard = scrollClearOfTabBar(swipeApp, to: swipeApp.buttons["v2-today-card-trivia"].firstMatch)
    XCTAssertTrue(swipeCard.waitForExistence(timeout: 5) && swipeCard.isHittable)
    swipeCard.tap()
    let post = swipeApp.descendants(matching: .any)["v2-today-card-post"].firstMatch
    XCTAssertTrue(post.waitForExistence(timeout: 5))
    edgeSwipe(swipeApp, .slow, at: 0.5)
    XCTAssertTrue(post.waitForNonExistence(timeout: 5), "edge swipe back did not close card post")
    XCTAssertTrue(swipeCard.waitForExistence(timeout: 5) && swipeCard.isHittable, "edge swipe back did not return to Hôm nay")

    // Dark L: photo trivia card in feed and opened post (§6 required Dark L photo post).
    let darkPhotoApp = launch(today: "2026-12-14", extra: ["-dark", "-fixed-pictures"])
    let darkCard = scrollClearOfTabBar(darkPhotoApp, to: darkPhotoApp.buttons["v2-today-card-trivia"].firstMatch)
    XCTAssertTrue(darkCard.waitForExistence(timeout: 5) && darkCard.isHittable, "Dark photo trivia card missing")
    darkCard.tap()
    XCTAssertTrue(darkPhotoApp.descendants(matching: .any)["v2-today-card-post"].waitForExistence(timeout: 5), "Dark photo post did not open")
    XCTAssertTrue(darkPhotoApp.buttons["v2-card-about-row"].waitForExistence(timeout: 5), "Dark photo post about row missing")
    capture(darkPhotoApp, "today-card-photo-post-dark")
  }

  func testEventNoPhotoCardAndPostInDarkAndAX5() {
    // Dark L: event card with date/place pill and opened post with event metadata + omitted Liên quan section.
    let darkApp = launch(today: "2026-12-15", extra: ["-dark"])
    let eventCard = scrollClearOfTabBar(darkApp, to: darkApp.buttons["v2-today-card-event"].firstMatch)
    XCTAssertTrue(eventCard.waitForExistence(timeout: 5) && eventCard.isHittable, "event card missing in Dark Hôm nay")
    XCTAssertTrue(eventCard.label.contains("18–20/12/2026 · Kuala Lumpur"))
    capture(darkApp, "today-card-event-feed-dark")

    eventCard.tap()
    XCTAssertTrue(darkApp.descendants(matching: .any)["v2-today-card-post"].waitForExistence(timeout: 5), "event card post did not open")
    XCTAssertFalse(darkApp.tabBars.firstMatch.isHittable, "tab bar should be hidden on opened event post")
    XCTAssertTrue(darkApp.descendants(matching: .any)["v2-card-event-meta"].waitForExistence(timeout: 5), "event metadata card missing")
    XCTAssertFalse(darkApp.descendants(matching: .any)["v2-card-related"].exists, "Liên quan section must be omitted when about is empty")
    XCTAssertTrue(darkApp.descendants(matching: .any)["v2-card-sources"].exists, "Nguồn section missing on event post")
    capture(darkApp, "today-card-event-post-dark")

    // Light AX5: photo trivia card + opened event post stacked metadata.
    let axPhoto = launch(today: "2026-12-14", extra: ["-fixed-pictures", "-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL"])
    let axCard = scrollClearOfTabBar(axPhoto, to: axPhoto.buttons["v2-today-card-trivia"].firstMatch)
    XCTAssertTrue(axCard.waitForExistence(timeout: 5) && axCard.isHittable, "AX5 photo card missing")
    capture(axPhoto, "today-card-photo-feed-ax5")

    let axEvent = launch(today: "2026-12-15", extra: ["-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL"])
    let axEventCard = scrollClearOfTabBar(axEvent, to: axEvent.buttons["v2-today-card-event"].firstMatch)
    XCTAssertTrue(axEventCard.waitForExistence(timeout: 5) && axEventCard.isHittable, "AX5 event card missing")
    capture(axEvent, "today-card-event-feed-ax5")
    axEventCard.tap()
    XCTAssertTrue(axEvent.descendants(matching: .any)["v2-card-event-meta"].waitForExistence(timeout: 5), "AX5 event metadata missing")
    assertLightStatusBar(context: "AX5 event post opened from scrolled Hôm nay in Light Mode")
    capture(axEvent, "today-card-event-post-ax5")

    XCTAssertFalse(axEvent.descendants(matching: .any)["v2-card-related"].exists, "Liên quan section must be omitted on AX5 event post")
    axEvent.swipeUp()
    capture(axEvent, "today-card-event-post-mid-ax5")
    let axSources = axEvent.links.matching(identifier: "v2-card-source-row")
    XCTAssertTrue(axSources.firstMatch.waitForExistence(timeout: 5), "AX5 event post Nguồn row missing")
    let lastAxSource = axSources.element(boundBy: max(0, axSources.count - 1))
    repeatUntil(lastAxSource.exists && lastAxSource.frame.maxY > 0 && lastAxSource.frame.maxY <= axEvent.frame.maxY - 24, times: 8) {
      axEvent.swipeUp()
    }
    XCTAssertGreaterThanOrEqual(heightOnPixels(axSources.firstMatch), 44)
    capture(axEvent, "today-card-event-post-bottom-ax5")
  }

  func testRemainingTypesUnsplashCreditAndOfflinePhotoFallback() {
    // Event (Light L), new species, product, and trend words-only cards (§6 all five types).
    for (date, kindId, expectedTitle, shot) in [
      ("2026-12-15", "v2-today-card-event", "Triển lãm cá cảnh ở Kuala Lumpur", "today-card-event-feed-light"),
      ("2026-12-16", "v2-today-card-new-species", "Cá sặc tí hon", "today-card-new-species-feed-light"),
      ("2026-12-17", "v2-today-card-product", "Đèn Chihiros WRGB II Slim", "today-card-product-feed-light"),
      ("2026-12-18", "v2-today-card-trend", "Bể nước đen lá bàng", "today-card-trend-feed-light"),
    ] {
      let app = launch(today: date)
      let card = scrollClearOfTabBar(app, to: app.buttons[kindId].firstMatch)
      XCTAssertTrue(card.waitForExistence(timeout: 5) && card.isHittable, "\(kindId) missing on \(date)")
      XCTAssertTrue(card.label.contains(expectedTitle))
      capture(app, shot)
    }

    // Unsplash feed credit on Hôm nay card (§3A) and inside opened post (§4).
    let unsplashApp = launch(today: "2026-12-19", extra: ["-fixed-pictures"])
    let uCard = scrollClearOfTabBar(unsplashApp, to: unsplashApp.buttons["v2-today-card-trivia"].firstMatch)
    XCTAssertTrue(uCard.waitForExistence(timeout: 5) && uCard.isHittable, "Unsplash trivia card missing")
    XCTAssertTrue(uCard.label.contains("Ảnh: Minh Tran trên Unsplash"), "Unsplash feed credit missing on card: \(uCard.label)")
    capture(unsplashApp, "today-card-unsplash-feed-light")
    uCard.tap()
    let uCredit = unsplashApp.staticTexts["v2-card-post-credit"]
    XCTAssertTrue(uCredit.waitForExistence(timeout: 5), "Unsplash credit missing in opened post")
    XCTAssertTrue(uCredit.label.contains("Minh Tran") && uCredit.label.contains("Unsplash License"),
                  "Unsplash credit mismatch: \(uCredit.label)")
    assertLightStatusBar(context: "Unsplash photo post opened from scrolled Hôm nay in Light Mode")
    capture(unsplashApp, "today-card-unsplash-post-light")

    // Offline photo failure falls back cleanly to words-only without grey missing-photo icon (§5).
    let offlineApp = launch(today: "2026-12-14", extra: ["-fixed-pictures", "-fail-pictures", "perch"])
    let fallbackCard = scrollClearOfTabBar(offlineApp, to: offlineApp.buttons["v2-today-card-trivia"].firstMatch)
    XCTAssertTrue(fallbackCard.waitForExistence(timeout: 5) && fallbackCard.isHittable, "offline fallback card missing")
    XCTAssertFalse(offlineApp.images["v2-photo-missing"].exists, "offline photo card must fall back to words-only with no missing-photo icon")
  }

  /// A card's page open under a fish's as the look is switched: the old look's Tìm, handed both, shows the fish's page and
  /// the card's behind it, not a blank one, and keeps its tab bar, which only a post on Hôm nay hides. That screen opens a
  /// card's page with its type erased (`CardPost.page`).
  func testACardsPageOpenAsTheLookIsSwitchedOpensInTheOldLook() {
    let app = launch(today: "2026-12-14", extra: ["-seed-tanks", "litres", "-fixed-pictures"], look: nil)
    let card = scrollClearOfTabBar(app, to: app.buttons["v2-today-card-trivia"].firstMatch)
    XCTAssertTrue(card.waitForExistence(timeout: 5) && card.isHittable, "no card on Hôm nay")
    card.tap()
    let post = app.descendants(matching: .any)["v2-today-card-post"].firstMatch
    XCTAssertTrue(post.waitForExistence(timeout: 5), "the card's page didn't open")
    scrollClearOfTabBar(app, to: app.buttons["v2-card-about-row"].firstMatch).tap()
    XCTAssertTrue(app.descendants(matching: .any)["v2-species"].waitForExistence(timeout: 5), "the fish's page didn't open")
    app.toTanksFromAPost()
    app.openTab("Khám phá")
    app.openAccount()
    let toggle = app.switches["old-look-switch"]
    repeatUntil(toggle.exists && toggle.isHittable, times: 6) { app.swipeUp() }
    XCTAssertTrue(toggle.exists, "no switch to the old look")
    toggle.coordinate(withNormalizedOffset: CGVector(dx: 0.93, dy: 0.5)).tap()
    app.closeAccount()
    XCTAssertTrue(app.tabBars.buttons["Tìm"].waitForExistence(timeout: 5), "the old look didn't open, or opened with no tab bar")
    XCTAssertTrue(app.descendants(matching: .any)["native-page"].waitForExistence(timeout: 8), "Tìm doesn't show the fish's page")
    app.pageBack.tap()
    XCTAssertTrue(post.waitForExistence(timeout: 5), "the card's page isn't behind it in the old look")
    XCTAssertTrue(app.staticTexts["v2-card-post-credit"].waitForExistence(timeout: 5), "the card's page is blank")
    XCTAssertTrue(app.tabBars.buttons["Tìm"].isHittable, "no tab bar on the card's page in the old look")
    capture(app, "today-card-photo-post-old-look")
  }

  /// `look`: nil for a test that flips the look itself, which one named at launch would hold.
  private func launch(today: String, extra: [String] = [], animations: Bool = false, look: Look? = .v2) -> XCUIApplication {
    let app = XCUIApplication()
    app.launchArguments = ["-AppleLanguages", "(vi)", "-AppleLocale", "vi_VN", "-reset-defaults",
                           "-fixed-handbook", "-today-cards", "-today", today] + extra
    if animations {
      app.launchArguments += ["-v2", Look.v2.rawValue]
      app.launch()
    } else {
      app.launchForFlow(look)
    }
    return app
  }

  private func scrollClearOfTabBar(_ app: XCUIApplication, to e: XCUIElement) -> XCUIElement {
    let scrolled = app.scrolledDown(to: e)
    let tabBar = app.tabBars.firstMatch
    guard tabBar.exists && tabBar.isHittable else { return scrolled }
    let bottom = tabBar.frame.minY - 24
    let start = app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.72))
    repeatUntil(scrolled.exists && scrolled.frame.maxY <= bottom, times: 8) {
      start.press(forDuration: 0.08, thenDragTo: start.withOffset(CGVector(dx: 0, dy: -110)), withVelocity: .slow,
                  thenHoldForDuration: 0.15)
    }
    return scrolled
  }

  private func capture(_ app: XCUIApplication, _ name: String) {
    let attachment = XCTAttachment(screenshot: app.screenshot())
    attachment.name = name
    attachment.lifetime = .keepAlways
    add(attachment)
  }

  /// Verifies both the leading status-bar clock and trailing status icons render in bright white ink over a dark card
  /// header (`docs/design/today-cards.md`, §4). Uses raw pixel luminance so an adaptive-legibility mismatch (black clock
  /// on a dark photo or gradient, even when trailing icons are white) fails immediately.
  private func assertLightStatusBar(context: String, file: StaticString = #filePath, line: UInt = #line) {
    let shot = XCUIScreen.main.screenshot()
    guard let cg = shot.image.cgImage else {
      XCTFail("missing screenshot cgImage (\(context))", file: file, line: line)
      return
    }
    let scale = shot.image.scale
    let w = cg.width, h = cg.height
    let widthPt = CGFloat(w) / scale
    guard let ctx = CGContext(data: nil, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4,
                              space: CGColorSpaceCreateDeviceRGB(),
                              bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue),
          let data = ctx.data else {
      XCTFail("failed to allocate RGBA bitmap (\(context))", file: file, line: line)
      return
    }
    ctx.draw(cg, in: CGRect(x: 0, y: 0, width: w, height: h))
    let ptr = data.assumingMemoryBound(to: UInt8.self)

    func check(_ side: String, _ rectPt: CGRect) {
      let x0 = max(0, Int(rectPt.minX * scale)), x1 = min(w, Int(rectPt.maxX * scale))
      let y0 = max(0, Int(rectPt.minY * scale)), y1 = min(h, Int(rectPt.maxY * scale))
      var bright = 0, darkBg = 0, total = 0, maxL = 0.0
      for y in y0..<y1 {
        for x in x0..<x1 {
          let i = (y * w + x) * 4
          let l = 0.2126 * Double(ptr[i]) + 0.7152 * Double(ptr[i + 1]) + 0.0722 * Double(ptr[i + 2])
          if l > maxL { maxL = l }
          if l >= 210 { bright += 1 }
          if l <= 150 { darkBg += 1 }
          total += 1
        }
      }
      let brightShare = total > 0 ? Double(bright) / Double(total) : 0
      let darkShare = total > 0 ? Double(darkBg) / Double(total) : 0
      XCTAssertGreaterThan(darkShare, 0.5,
                           "status bar \(side) is not over a dark header (\(context); darkShare=\(String(format: "%.3f", darkShare)))",
                           file: file, line: line)
      XCTAssertGreaterThanOrEqual(maxL, 210,
                                  "status bar \(side) ink is dark over a dark header (\(context); maxL=\(Int(maxL)), bright=\(bright)/\(total))",
                                  file: file, line: line)
      XCTAssertGreaterThan(brightShare, 0.015,
                           "status bar \(side) lacks white glyph pixels (\(context); brightShare=\(String(format: "%.4f", brightShare)), bright=\(bright)/\(total))",
                           file: file, line: line)
    }

    check("clock", CGRect(x: 18, y: 10, width: 97, height: 34))
    check("trailing icons", CGRect(x: widthPt - 115, y: 10, width: 97, height: 34))
  }
}
