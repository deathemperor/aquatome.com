import XCTest

/// Where a flow starts: on Hôm nay, as the app opens, or on the search tab, whose fish and plants then open their full page
/// (`-on-search`, `-full-pages`).
enum Start { case today, search }

/// iOS 26 folds the tab bar into one button while the search tab's home is in front (at rest, scrolled, on a search's
/// results; with a page open on the tab it is whole). The button is the tab the search tab was reached from, or the first
/// tab after a launch there or a language picked there. iOS 27 keeps all five. Read on 26.5 and 27.2, 22 Dec: any other
/// iOS fails here until its bar is read too.
var searchFoldsTheBar: Bool {
  let ios = ProcessInfo.processInfo.operatingSystemVersion.majorVersion
  switch ios {
  case 26: return true
  case 27: return false
  default:
    XCTFail("the tab bar on the search tab's home hasn't been read on iOS \(ios)")
    return false
  }
}

extension XCUIApplication {
  /// Launches the app for a flow on `start`, with UIKit's animations off (`-no-animations`, AquaTomeApp): XCUITest waits for each one to end after every tap and swipe. Last, so it never
  /// comes between another argument and its value. Not for PerformanceTests, which measure the app as a reader sees it.
  func launchForFlow(_ start: Start = .today) {
    if start == .search { launchArguments += ["-on-search", "-full-pages"] }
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

  /// Off a page: iOS's back button (a Hôm nay post's ✕ is iOS's back, drawn as ✕).
  func leavePage() {
    pageBack.tap()
  }

  /// What the open page's ⋯ says of saving it ("Lưu để đọc sau", or "Bỏ lưu" once saved), tapped or only read, and the ⋯
  /// closed: a page with a photo at its head has no bookmark in its bar. The item by its id, its words read at once.
  func moreSays(_ words: String, tap: Bool = false, file: StaticString = #filePath, line: UInt = #line) {
    let more = buttons["page-more"], save = buttons["save-for-later"]
    XCTAssertTrue(more.waitForExistence(timeout: 5), "no ⋯ on the page", file: file, line: line)
    more.tap()
    XCTAssertTrue(save.waitForExistence(timeout: 3), "no save in the ⋯", file: file, line: line)
    XCTAssertEqual(save.label, words, "the ⋯'s save isn't \(words)", file: file, line: line)
    if tap { save.tap() } else { coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.9)).tap() }
    XCTAssertTrue(save.waitForNonExistence(timeout: 3), "the ⋯ stayed open", file: file, line: line)
  }

  /// The tab bar comes to have exactly `n` buttons.
  func barHas(_ n: Int, _ when: String, file: StaticString = #filePath, line: UInt = #line) {
    let exactly = XCTNSPredicateExpectation(predicate: NSPredicate(format: "count == \(n)"), object: tabBars.buttons)
    XCTAssertEqual(XCTWaiter.wait(for: [exactly], timeout: 5), .completed, "\(tabBars.buttons.count) buttons in the tab bar, not \(n), \(when)",
                   file: file, line: line)
  }

  /// The tab bar with the search tab's home in front, as this iOS draws it: `last` alone (the tab it was reached from) where
  /// it folds, else all five with the search tab chosen. The other iOS's shape fails.
  func searchHomeBar(last: String = "Hôm nay", file: StaticString = #filePath, line: UInt = #line) {
    barHas(searchFoldsTheBar ? 1 : 5, "on the search tab's home", file: file, line: line)
    XCTAssertTrue(tabBars.buttons[last].exists, "no \(last) in the tab bar on the search tab's home", file: file, line: line)
    if !searchFoldsTheBar { XCTAssertTrue(tabBars.buttons["Tìm kiếm"].isSelected, "the search tab isn't in front", file: file, line: line) }
  }

  /// From the search tab's home, no sheet over it, to another tab: the bar's shape there first, unfolded by its one button
  /// where it folds. To that button's own tab, `openTab`'s tap is the one tap: a second would take the tab to its top.
  /// `name` is in the bar by then, so `openTab`'s own wait gives a late tab no longer.
  func leaveSearchHome(to name: String, last: String = "Hôm nay", file: StaticString = #filePath, line: UInt = #line) {
    searchHomeBar(last: last, file: file, line: line)
    if searchFoldsTheBar, name != last {
      tabBars.buttons[last].tap()
      barHas(5, "once \(last) is tapped", file: file, line: line)
    }
    XCTAssertTrue(tabBars.buttons[name].exists, "no tab \(name)", file: file, line: line)
    openTab(name, file: file, line: line)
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
