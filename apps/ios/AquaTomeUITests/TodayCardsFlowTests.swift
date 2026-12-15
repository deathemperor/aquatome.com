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
    capture(app, "today-card-photo-post-light")

    let aboutRow = scrollClearOfTabBar(app, to: app.buttons["v2-card-about-row"].firstMatch)
    XCTAssertTrue(aboutRow.waitForExistence(timeout: 5) && aboutRow.isHittable, "Liên quan trong cẩm nang row missing")
    XCTAssertTrue(aboutRow.label.contains("Cá neon"))
    XCTAssertGreaterThanOrEqual(heightOnPixels(aboutRow), 44)

    let sourceRow = scrollClearOfTabBar(app, to: app.links["v2-card-source-row"].firstMatch)
    XCTAssertTrue(sourceRow.waitForExistence(timeout: 5), "Nguồn source row missing or still exposed as button")
    XCTAssertGreaterThanOrEqual(heightOnPixels(sourceRow), 44)
    capture(app, "today-card-photo-post-bottom-light")

    // Tap handbook row, verify native species page opens, then Back returns to card post and ✕ restores Hôm nay scroll position.
    app.swipeDown()
    let related = scrollClearOfTabBar(app, to: app.buttons["v2-card-about-row"].firstMatch)
    related.tap()
    XCTAssertTrue(app.descendants(matching: .any)["v2-species"].waitForExistence(timeout: 5), "about species page did not push")
    app.pageBack.tap()
    XCTAssertTrue(app.descendants(matching: .any)["v2-today-card-post"].waitForExistence(timeout: 5), "Back did not return to card post")
    app.pageBack.tap()
    let restored = app.buttons["v2-today-card-trivia"].firstMatch
    XCTAssertTrue(restored.waitForExistence(timeout: 5) && restored.isHittable, "✕ did not restore Hôm nay at the card's scroll position")

    // Also verify left-edge swipe back from opened card post.
    restored.tap()
    XCTAssertTrue(app.descendants(matching: .any)["v2-today-card-post"].waitForExistence(timeout: 5))
    let edge = app.coordinate(withNormalizedOffset: CGVector(dx: 0.01, dy: 0.5))
    edge.press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.85, dy: 0.5)), withVelocity: .default, thenHoldForDuration: 0.05)
    XCTAssertTrue(restored.waitForExistence(timeout: 5) && restored.isHittable, "edge swipe back did not return to Hôm nay")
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
    axEventCard.tap()
    XCTAssertTrue(axEvent.descendants(matching: .any)["v2-card-event-meta"].waitForExistence(timeout: 5), "AX5 event metadata missing")
    capture(axEvent, "today-card-event-post-ax5")
  }

  func testRemainingTypesUnsplashCreditAndOfflinePhotoFallback() {
    // New species, product, and trend words-only cards.
    for (date, kindId, expectedTitle) in [
      ("2026-12-16", "v2-today-card-new-species", "Cá sặc tí hon"),
      ("2026-12-17", "v2-today-card-product", "Đèn Chihiros WRGB II Slim"),
      ("2026-12-18", "v2-today-card-trend", "Bể nước đen lá bàng"),
    ] {
      let app = launch(today: date)
      let card = scrollClearOfTabBar(app, to: app.buttons[kindId].firstMatch)
      XCTAssertTrue(card.waitForExistence(timeout: 5) && card.isHittable, "\(kindId) missing on \(date)")
      XCTAssertTrue(card.label.contains(expectedTitle))
      if date == "2026-12-16" { capture(app, "today-card-new-species-feed-light") }
      if date == "2026-12-17" { capture(app, "today-card-product-feed-light") }
    }

    // Unsplash feed credit on Hôm nay card (§3A) and inside opened post (§4).
    let unsplashApp = launch(today: "2026-12-19", extra: ["-fixed-pictures"])
    let uCard = scrollClearOfTabBar(unsplashApp, to: unsplashApp.buttons["v2-today-card-trivia"].firstMatch)
    XCTAssertTrue(uCard.waitForExistence(timeout: 5) && uCard.isHittable, "Unsplash trivia card missing")
    XCTAssertTrue(uCard.label.contains("Ảnh: Minh Tran trên Unsplash"), "Unsplash feed credit missing on card: \(uCard.label)")
    uCard.tap()
    let uCredit = unsplashApp.staticTexts["v2-card-post-credit"]
    XCTAssertTrue(uCredit.waitForExistence(timeout: 5), "Unsplash credit missing in opened post")
    XCTAssertTrue(uCredit.label.contains("Minh Tran") && uCredit.label.contains("Unsplash"))

    // Offline photo failure falls back cleanly to words-only without grey missing-photo icon (§5).
    let offlineApp = launch(today: "2026-12-14", extra: ["-fixed-pictures", "-fail-pictures", "perch"])
    let fallbackCard = scrollClearOfTabBar(offlineApp, to: offlineApp.buttons["v2-today-card-trivia"].firstMatch)
    XCTAssertTrue(fallbackCard.waitForExistence(timeout: 5) && fallbackCard.isHittable, "offline fallback card missing")
    XCTAssertFalse(offlineApp.images["v2-photo-missing"].exists, "offline photo card must fall back to words-only with no missing-photo icon")
  }

  private func launch(today: String, extra: [String] = []) -> XCUIApplication {
    let app = XCUIApplication()
    app.launchArguments = ["-AppleLanguages", "(vi)", "-AppleLocale", "vi_VN", "-reset-defaults",
                           "-fixed-handbook", "-today-cards", "-today", today] + extra
    app.launchForFlow(.v2)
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
}
