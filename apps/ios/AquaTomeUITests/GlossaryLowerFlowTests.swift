import XCTest

/// A glossary term's lower page in v2, as the Design Lead's drawings have it (docs/design/glossary.md §1.7 to §1.9): the terms
/// to see next with their meanings, the pages that use it by kind, and its sources, each in a card of its own, the sources
/// past five folded. On the fixture's Nền bể and Amoniac, `-glossary-term`. Each test keeps its screenshots
/// (`glossary-lower…`) for Design's parity.
final class GlossaryLowerFlowTests: XCTestCase {
  override func setUp() { continueAfterFailure = false }

  func testTheTermsToSeeNextAndThePagesThatUseItAreCardsOfRows() {
    for look in ["light", "dark"] {
      let app = launch("-appearance", look)
      open(app, "nen be", "Nền bể")
      let related = app.buttons.matching(identifier: "term-related"), used = app.buttons.matching(identifier: "term-used")
      let search = app.descendants(matching: .any).matching(identifier: "term-link")
        .matching(NSPredicate(format: "label BEGINSWITH %@", "Tìm mọi trang nhắc đến Nền bể")).firstMatch
      repeatUntil(search.exists && search.frame.maxY < app.frame.height * 0.85, times: 16) { drag(app) }
      XCTAssertEqual(related.count, 2, "not a row for each term to see next")
      let a = related.element(boundBy: 0), b = related.element(boundBy: 1)
      XCTAssertTrue(a.label.hasPrefix("Amoniac") && a.label.contains("độc với cá ngay ở nồng độ thấp"), "no meaning with its name: \(a.label)")
      XCTAssertTrue(b.label.hasPrefix("Artemia") && b.label.contains("Giáp xác nhỏ"), b.label)
      // The small headings over their cards, in the page's order; each kind of page's inside the one card.
      let order = ["Xem thêm", "Dùng trong 4 trang", "Hướng dẫn (1)", "Loài cá (2)", "Cây thủy sinh (1)"].map { app.staticTexts[$0] }
      for h in order { XCTAssertTrue(h.exists, "no heading \(h)") }
      for (x, y) in zip(order, order.dropFirst()) { XCTAssertLessThan(x.frame.maxY, y.frame.minY, "\(y.label) not after \(x.label)") }
      XCTAssertEqual(used.count, 4, "not a row for each page that uses it")
      XCTAssertEqual((0..<4).map { used.element(boundBy: $0).label }, ["Nuôi cá neon trong bể nhỏ", "Cá neon", "Cá đĩa", "Rotala đỏ"])
      XCTAssertGreaterThan(search.frame.minY, used.element(boundBy: 3).frame.maxY - 1, "the search not the card's last row")
      XCTAssertEqual(search.frame.width, a.frame.width, accuracy: 1, "the search's row narrower than the card")
      for r in [a, b, used.element(boundBy: 0), used.element(boundBy: 1), search] {
        XCTAssertGreaterThanOrEqual(heightOnPixels(r), 44, "\(r.label) answers less than 44 points")
      }
      shot(app, "glossary-lower-\(look)")
      app.terminate()
    }
  }

  func testATermToSeeNextAndAPageThatUsesItOpenAndComeBack() {
    let app = launch()
    open(app, "nen be", "Nền bể")
    let next = app.buttons.matching(identifier: "term-related").firstMatch
    repeatUntil(next.exists && next.frame.maxY < app.frame.height * 0.8, times: 16) { drag(app) }
    next.tap()
    XCTAssertTrue(text(app, "Tiếng Anh: Ammonia").waitForExistence(timeout: 8), "the term to see next didn't open")
    app.leavePage()
    let fish = app.buttons.matching(identifier: "term-used").matching(NSPredicate(format: "label == 'Cá neon'")).firstMatch
    XCTAssertTrue(fish.waitForExistence(timeout: 5), "not back on the term")
    repeatUntil(fish.frame.maxY < app.frame.height * 0.8, times: 6) { drag(app) }
    // Anywhere on its row, past its name.
    fish.coordinate(withNormalizedOffset: CGVector(dx: 0.8, dy: 0.5)).tap()
    XCTAssertTrue(app.descendants(matching: .any)["facts-card"].firstMatch.waitForExistence(timeout: 8), "the fish that uses it didn't open")
    XCTAssertTrue(text(app, "Paracheirodon innesi").exists, "another fish opened")
    app.leavePage()
    XCTAssertTrue(fish.waitForExistence(timeout: 5), "not back on the term")
  }

  /// Five sources, then a row that opens the rest under it, numbered on, and folds them again where it stands.
  func testSourcesPastFiveFoldUnderARowThatStays() {
    let app = launch()
    open(app, "nen be", "Nền bể")
    let head = app.staticTexts["Nguồn tham khảo · 7"], rows = app.descendants(matching: .any).matching(identifier: "term-ref")
    let more = app.buttons["term-refs-more"]
    repeatUntil(more.exists && more.frame.maxY < app.frame.height * 0.7, times: 20) { drag(app) }
    XCTAssertTrue(head.exists, "no heading with how many")
    XCTAssertEqual(rows.count, 5, "not five sources in view")
    let first = rows.element(boundBy: 0)
    XCTAssertEqual(first.label, "1. Sáu loại nền thủy sinh thông dụng, ưu nhược điểm mỗi loại và cách chọn, example.org")
    XCTAssertEqual(more.label, "Xem cả 7 nguồn")
    XCTAssertEqual(more.value as? String, "Đã thu gọn")
    for r in [first, rows.element(boundBy: 4), more] { XCTAssertGreaterThanOrEqual(heightOnPixels(r), 44, "\(r.label) answers less than 44 points") }
    shot(app, "glossary-lower-sources-light")

    let place = more.frame.minY
    more.tap()
    wait(for: [expectation(for: NSPredicate(format: "count == 7"), evaluatedWith: rows)], timeout: 5)
    XCTAssertEqual(more.value as? String, "Đã mở rộng")
    XCTAssertEqual(more.label, "Xem cả 7 nguồn", "the row's words changed")
    XCTAssertEqual(more.frame.minY, place, accuracy: 1, "the row moved")
    let sixth = rows.element(boundBy: 5)
    XCTAssertEqual(sixth.label, "6. Nguồn 6, en.example.org", "not numbered on")
    XCTAssertGreaterThan(sixth.frame.minY, more.frame.maxY - 1, "the rest not under the row")
    shot(app, "glossary-lower-sources-open-light")
    more.tap()
    wait(for: [expectation(for: NSPredicate(format: "count == 5"), evaluatedWith: rows)], timeout: 5)
    XCTAssertEqual(more.value as? String, "Đã thu gọn")
  }

  /// Amoniac: two sources, so its heading says how many and no row folds any.
  func testAFewSourcesHaveNoRowToFoldThem() {
    let app = launch()
    open(app, "amoniac", "Amoniac")
    let head = app.staticTexts["Nguồn tham khảo · 2"]
    XCTAssertTrue(head.waitForExistence(timeout: 8), "no heading with how many")
    repeatUntil(head.frame.maxY < app.frame.height * 0.6, times: 6) { drag(app) }
    XCTAssertEqual(app.descendants(matching: .any).matching(identifier: "term-ref").count, 2)
    XCTAssertFalse(app.buttons["term-refs-more"].exists, "a row to fold with nothing to fold")
    shot(app, "glossary-lower-bare-light")
  }

  /// At the largest text a page's photo is over its name, and a source's row stays in the column.
  func testAtTheLargestTextThePhotoIsOverTheName() {
    let app = launch("-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL")
    open(app, "nen be", "Nền bể")
    let next = app.buttons.matching(identifier: "term-related").firstMatch, used = app.buttons.matching(identifier: "term-used")
    repeatUntil(next.exists && next.frame.minY < app.frame.height * 0.35, times: 40) { drag(app) }
    shot(app, "glossary-lower-ax5")
    // Two names of one line: Cá neon has a photo, Cá đĩa none.
    let pictured = used.element(boundBy: 1), bare = used.element(boundBy: 2)
    repeatUntil(pictured.exists && pictured.frame.minY < app.frame.height * 0.35, times: 12) { drag(app) }
    XCTAssertGreaterThan(pictured.frame.height, bare.frame.height + 36, "no photo over a page's name")
    shot(app, "glossary-lower-used-ax5")
    let source = app.descendants(matching: .any).matching(identifier: "term-ref").firstMatch
    repeatUntil(source.exists && source.frame.minY < app.frame.height * 0.35, times: 12) { drag(app) }
    XCTAssertLessThanOrEqual(source.frame.maxX, app.frame.width - 15, "a source past the column")
    shot(app, "glossary-lower-sources-ax5")
  }

  private func launch(_ more: String...) -> XCUIApplication {
    let app = XCUIApplication()
    app.launchArguments = ["-AppleLanguages", "(vi)", "-AppleLocale", "vi_VN", "-fixed-handbook", "-reset-defaults", "-fixed-pictures",
                           "-glossary-term"] + more
    app.launchForFlow()
    return app
  }

  /// A term from Tìm's search, by its name.
  private func open(_ app: XCUIApplication, _ query: String, _ name: String) {
    app.openTab("Tìm kiếm")
    let field = app.searchFields.firstMatch
    XCTAssertTrue(field.waitForExistence(timeout: 5), "no search field")
    field.tap()
    field.typeText(query)
    let row = app.descendants(matching: .any).matching(identifier: "item").matching(NSPredicate(format: "label BEGINSWITH %@", name)).firstMatch
    XCTAssertTrue(row.waitForExistence(timeout: 5), "no \(name)")
    row.tap()
    XCTAssertTrue(app.descendants(matching: .any)["native-page"].waitForExistence(timeout: 8), "\(name) not drawn by the app")
  }

  private func text(_ app: XCUIApplication, _ s: String) -> XCUIElement {
    app.staticTexts.matching(NSPredicate(format: "label CONTAINS %@", s)).firstMatch
  }

  /// Up a third of the screen, slowly, so the page comes to rest where the drag left it.
  private func drag(_ app: XCUIApplication) { drag(app, from: 0.7, to: 0.4) }

  private func drag(_ app: XCUIApplication, from: CGFloat, to: CGFloat) {
    app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: from))
      .press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: to)), withVelocity: .slow,
             thenHoldForDuration: 0.3)
  }

  private func shot(_ app: XCUIApplication, _ name: String) {
    RunLoop.current.run(until: Date().addingTimeInterval(1))
    let a = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
    a.name = name
    a.lifetime = .keepAlways
    add(a)
  }
}
