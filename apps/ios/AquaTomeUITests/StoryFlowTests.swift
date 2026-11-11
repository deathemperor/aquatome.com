import XCTest

/// A post opened from Hôm nay covers the whole screen, the tab bar too, as an App Store story (the owner, 11 Nov: "Full
/// screen, no tab bar, a close button"); from Khám phá the same page keeps the bar. With animations on: the zoom and its
/// gestures are iOS's, and none of them runs without.
final class StoryFlowTests: XCTestCase {
  override func setUp() { continueAfterFailure = false }

  private func launch() -> XCUIApplication {
    let app = XCUIApplication()
    app.launchArguments = ["-AppleLanguages", "(vi)", "-AppleLocale", "vi_VN", "-fixed-handbook", "-reset-defaults", "-v2", "YES"]
    app.launch()
    XCTAssertTrue(app.tabBars.buttons["Hôm nay"].waitForExistence(timeout: 10), "no Hôm nay")
    return app
  }

  /// Each of Hôm nay's posts: no tab bar to tap, "Đóng" at the top right, and the X back to Hôm nay with its bar.
  func testAPostFromHomNayCoversTheTabBarAndItsXClosesIt() {
    let app = launch()
    for (what, card) in cards(app) {
      let close = open(app, card(), what)
      XCTAssertFalse(app.tabBars.buttons["Khám phá"].isHittable, "the tab bar can be tapped over \(what)")
      let f = close.frame
      XCTAssertGreaterThan(f.maxX, app.frame.width - 28, "\(what)'s X isn't at the right: \(f)")
      XCTAssertLessThan(f.minY, 120, "\(what)'s X isn't at the top: \(f)")
      close.tap()
      XCTAssertTrue(close.waitForNonExistence(timeout: 5), "the X didn't close \(what)")
      XCTAssertTrue(app.tabBars.buttons["Khám phá"].waitForExistence(timeout: 3) && app.tabBars.buttons["Khám phá"].isHittable,
                    "no tab bar on Hôm nay after \(what) closed")
    }
  }

  /// The same fish from Khám phá is on Khám phá's stack, under its tab bar, as approved on 9 Nov.
  func testAFishFromKhamPhaKeepsTheTabBar() {
    let app = launch()
    app.tabBars.buttons["Khám phá"].tap()
    let fish = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "Cá neon")).firstMatch
    XCTAssertTrue(app.scrolledDown(to: fish).isHittable, "no neon on Khám phá")
    fish.tap()
    XCTAssertTrue(app.buttons["v2-back"].waitForExistence(timeout: 8), "the neon's page didn't open")
    XCTAssertFalse(app.buttons["v2-story-close"].exists, "a fish from Khám phá opened as a story")
    XCTAssertTrue(app.tabBars.buttons["Hôm nay"].isHittable, "no tab bar on a fish from Khám phá")
  }

  /// A swipe across a post's first page closes it, from its middle and its right third, quick or slow: iOS's zoom out of a
  /// full-screen cover takes only one from the edge (`PageSwipes`, `anyPace`).
  func testASwipeAcrossAPostClosesIt() {
    let app = launch()
    let posts = cards(app)
    for (from, pace, place) in [(0.5, 0.1, "middle, quick"), (0.654, 0.1, "right third, quick"), (0.5, 0.8, "middle, slow")] {
      for (what, card) in posts.prefix(2) {
        let close = open(app, card(), what)
        swipe(app, from: from, seconds: pace)
        XCTAssertTrue(close.waitForNonExistence(timeout: 5), "a swipe from the \(place) didn't close \(what)")
      }
    }
  }

  /// A drag down from the post's top closes it into its card; a short one leaves it open.
  func testADragDownFromTheTopClosesAPostAndAShortOneDoesnt() {
    let app = launch()
    let (what, card) = cards(app)[0]
    var close = open(app, card(), what)
    drag(app, down: 60)
    XCTAssertFalse(close.waitForNonExistence(timeout: 2), "a short drag down closed \(what)")
    close.tap()
    XCTAssertTrue(close.waitForNonExistence(timeout: 5), "the X didn't close \(what)")
    close = open(app, card(), what)
    drag(app, down: 280)
    XCTAssertTrue(close.waitForNonExistence(timeout: 5), "a drag down from the top didn't close \(what)")
  }

  // MARK: -

  /// Hôm nay's posts, each found afresh as Hôm nay is back: the fish of the day, the guide, the video series, the first
  /// page under "Mới cập nhật".
  private func cards(_ app: XCUIApplication) -> [(String, () -> XCUIElement)] {
    [
      ("the fish of the day", { app.buttons["v2-fish-of-the-day"] }),
      ("the guide", { app.buttons.matching(NSPredicate(format: "label CONTAINS %@", "Nuôi cá neon trong bể nhỏ")).firstMatch }),
      ("the video series", { app.buttons.matching(NSPredicate(format: "label CONTAINS %@", "Video hướng dẫn")).firstMatch }),
      ("a page in Mới cập nhật", {
        let head = app.scrolledDown(to: app.staticTexts["Mới cập nhật"])
        return app.buttons.allElementsBoundByIndex.first { $0.frame.minY > head.frame.maxY + 20 && $0.frame.minY < head.frame.maxY + 200 }
          ?? app.buttons["no page under Mới cập nhật"]
      }),
    ]
  }

  /// `card` opened, scrolled to on Hôm nay; the post's X.
  @discardableResult
  private func open(_ app: XCUIApplication, _ card: XCUIElement, _ what: String) -> XCUIElement {
    XCTAssertTrue(app.scrolledDown(to: card).isHittable, "no way into \(what) on Hôm nay")
    card.tap()
    let close = app.buttons["v2-story-close"]
    XCTAssertTrue(close.waitForExistence(timeout: 8), "\(what) didn't open as a story")
    return close
  }

  /// Across the page high up, clear of what scrolls sideways, in `seconds`: a tenth is a thumb's flick.
  private func swipe(_ app: XCUIApplication, from: CGFloat, seconds: TimeInterval) {
    let across = (0.99 - from) * app.frame.width
    app.coordinate(withNormalizedOffset: CGVector(dx: from, dy: 0.25))
      .press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.99, dy: 0.25)),
             withVelocity: XCUIGestureVelocity(across / seconds), thenHoldForDuration: 0)
  }

  /// Down from a third of the way down the post, at its top, `points` at a finger's pace.
  private func drag(_ app: XCUIApplication, down points: CGFloat) {
    let start = app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.3))
    start.press(forDuration: 0.05, thenDragTo: start.withOffset(CGVector(dx: 0, dy: points)), withVelocity: XCUIGestureVelocity(points / 0.5),
                thenHoldForDuration: 0)
  }
}
