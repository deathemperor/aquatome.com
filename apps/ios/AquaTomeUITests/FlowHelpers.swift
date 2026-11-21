import XCTest

/// The look a flow runs on (V2Switch): v2, the app's own, or the old one, which a reader can still switch on. Named on
/// every launch, so a look switched by hand in one flow never carries into the next on the same simulator.
enum Look: String {
  case v2 = "YES", old = "NO"
}

extension XCUIApplication {
  /// Launches the app for a flow on `look`, unless its arguments name one already (`-v2`); nil for a flow that flips
  /// the Tài khoản sheet's switch, which a look named at launch would hold. With UIKit's animations off
  /// (`-no-animations`, AquaTomeApp): XCUITest waits for each one to end after every tap and swipe. Last, so it never
  /// comes between another argument and its value. Not for PerformanceTests, which measure the app as a reader sees it.
  func launchForFlow(_ look: Look? = .v2) {
    if let look, !launchArguments.contains("-v2") { launchArguments += ["-v2", look.rawValue] }
    if !launchArguments.contains("-no-animations") { launchArguments.append("-no-animations") }
    launch()
  }

  /// The photo viewer's words (its caption, who took it, its place and the strip), shown by a tap on the photo: it opens on
  /// the photo alone (the owner, 11 Nov).
  func showViewerWords() {
    XCTAssertTrue(buttons["viewer-close"].waitForExistence(timeout: 5), "no viewer")
    coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.45)).tap()
  }

  /// iOS's own back button (`BackButton`, iOS's name for it). A fish's page has iOS's, not one of its own: iOS's swipe
  /// from the left edge goes with it (the owner, 12 Nov).
  var pageBack: XCUIElement { navigationBars.buttons["BackButton"].firstMatch }

  /// Off a page: iOS's back button, or a Hôm nay post's ✕ (a page a Hôm nay card opens has no back button).
  func leavePage() {
    if pageBack.exists { pageBack.tap() } else { buttons["v2-close-post"].firstMatch.tap() }
  }

  /// Tìm's home has the handbook: its first shelf's chips, on the first screen under the tools.
  func handbookShown(timeout: TimeInterval = 5) -> Bool {
    descendants(matching: .any)["shelf"].firstMatch.waitForExistence(timeout: timeout)
  }

  /// A row of Tìm's home past the first screen ("all-fish": Tất cả loài), scrolled to.
  func homeRow(_ id: String) -> XCUIElement { scrolledDown(to: descendants(matching: .any)[id].firstMatch) }

  /// An element down a list, scrolled to half a screen at a time: a list draws its rows only as they come on screen, and
  /// a fling would carry them past.
  func scrolledDown(to e: XCUIElement) -> XCUIElement {
    let from = coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.7))
    repeatUntil(e.exists && e.isHittable, times: 10) {
      from.press(forDuration: 0.05, thenDragTo: coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.4)), withVelocity: .slow,
                 thenHoldForDuration: 0.1)
    }
    return e
  }

  /// Apple's button on the Tài khoản sheet, signed out. Signed out at the sheet's foot (`sign-out` scrolled to), its ways
  /// to sign in are at its top, which a sheet this long no longer draws from there (as AccountFlowTests' `reached`).
  /// When the sheet goes back to its top at once after "Đăng xuất" (Design's ruling, 21 Nov; the Lab's change), the drags
  /// come out of this check, for every flow that calls it, and Apple's button gets a plain short wait again (the chief,
  /// 22 Nov).
  func signedOut() -> Bool {
    let apple = descendants(matching: .any).matching(identifier: "apple-sign-in").firstMatch
    // Landed first, within main's 10 s: "Đăng xuất" is drawn only while signed in. Only then scrolled back up, so a drag
    // never reaches the sheet's top before the sign-out has landed and pulls the sheet down (Fable, 21 Nov).
    guard descendants(matching: .any).matching(identifier: "sign-out").firstMatch.waitForNonExistence(timeout: 10) else { return apple.exists }
    if apple.waitForExistence(timeout: 2) { return true }
    repeatUntil(apple.exists, times: 8) {
      coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.35)).press(
        forDuration: 0.05, thenDragTo: coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.75)), withVelocity: .fast,
        thenHoldForDuration: 0.2)
    }
    return apple.exists
  }
}

/// `step` until `done`, at most `times` times. `done` is asked before each step and not again once it holds: a
/// `for … where !done` loop asks it every time round, each a query of the app, long after the element was found.
func repeatUntil(_ done: @autoclosure () -> Bool, times: Int, _ step: () -> Void) {
  for _ in 0..<times {
    if done() { return }
    step()
  }
}

/// `e`'s height as the screen draws it: on its pixel grid. XCUITest's frames carry floating-point dust (a 44-pt
/// "Thu gọn" read 43.999999999999886 pt on GitHub's run of main, 19 Nov), never a real fraction of a pixel. Compared on
/// the grid, a floor stays the floor: 44 pt passes, a button a pixel short (43⅔ pt at 3×) still fails.
func heightOnPixels(_ e: XCUIElement) -> CGFloat {
  let scale = e.screenshot().image.scale
  return (e.frame.height * scale).rounded() / scale
}
