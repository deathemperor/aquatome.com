import XCTest

/// A glossary term's kinds in v2, as the Design Lead's drawings have them (docs/design/glossary.md §1.5 and §2): those
/// with a photo as cards two across, the rest as rows of words, each opening its sheet, which steps to the kinds either
/// side. On the fixture's Nền bể (five kinds, three with a photo) and Artemia (two, one with a photo), `-glossary-term`.
/// Each test keeps its screenshots (`glossary-kind…`) for Design's parity.
final class GlossaryKindsFlowTests: XCTestCase {
  override func setUp() { continueAfterFailure = false }

  func testKindsWithAPhotoAreCardsAndTheRestRowsOfWords() {
    for look in ["light", "dark"] {
      let app = launch("-appearance", look)
      open(app, "nen be", "Nền bể")
      let title = app.staticTexts["Các loại nền"], count = app.staticTexts["term-kinds-count"]
      let cards = app.buttons.matching(identifier: "term-kind"), words = app.buttons.matching(identifier: "term-kind-words")
      repeatUntil(cards.firstMatch.exists && cards.element(boundBy: 2).frame.maxY < app.frame.height * 0.85, times: 8) { drag(app) }
      XCTAssertEqual(count.label, "5 loại")
      XCTAssertGreaterThan(count.frame.minX, title.frame.maxX, "how many not at the heading's end")
      XCTAssertEqual(cards.count, 3, "not a card for each kind with a photo")
      XCTAssertEqual(words.count, 2, "not a row for each kind without")
      let a = cards.element(boundBy: 0), b = cards.element(boundBy: 1), c = cards.element(boundBy: 2)
      XCTAssertTrue(a.label.contains("Phân nền") && a.label.contains("aqua soil") && a.label.contains("Hạt tròn nhỏ 2–4 mm"), a.label)
      XCTAssertTrue(b.label.hasPrefix("Sỏi") && c.label.hasPrefix("Cát"), "not in the page's order")
      XCTAssertEqual(a.frame.minY, b.frame.minY, accuracy: 1, "the cards not side by side")
      XCTAssertEqual(a.frame.height, b.frame.height, accuracy: 1, "two cards side by side of two heights")
      XCTAssertLessThan(a.frame.maxX, b.frame.minX, "the cards touch")
      XCTAssertEqual(a.frame.width, c.frame.width, accuracy: 1, "a card alone in its row not a column wide")
      shot(app, "glossary-kinds-\(look)")

      let first = words.element(boundBy: 0), second = words.element(boundBy: 1)
      repeatUntil(second.frame.maxY < app.frame.height * 0.85, times: 4) { drag(app) }
      XCTAssertGreaterThan(first.frame.minY, c.frame.maxY - 1, "a kind in words before a card")
      XCTAssertGreaterThan(second.frame.minY, first.frame.maxY - 1)
      XCTAssertTrue(second.label.contains("Nham thạch, sỏi núi lửa (lava rock)"), second.label)
      for w in [first, second] { XCTAssertGreaterThanOrEqual(heightOnPixels(w), 44, "\(w.label) answers less than 44 points") }
      shot(app, "glossary-kinds-words-\(look)")
      app.terminate()
    }
  }

  func testAKindOpensWholeAndStepsToThoseEitherSide() {
    let app = launch()
    open(app, "nen be", "Nền bể")
    tapKind(app, "Phân nền")
    let name = app.staticTexts["kind-name"], place = app.staticTexts["kind-place"], photo = app.descendants(matching: .any)["kind-photo"].firstMatch
    XCTAssertTrue(name.waitForExistence(timeout: 5), "no sheet")
    XCTAssertEqual(name.label, "Phân nền")
    XCTAssertEqual(place.label, "1 trên 5")
    XCTAssertTrue(app.staticTexts["Tên khác: aqua soil"].exists, "not its other name")
    XCTAssertTrue(text(app, "Nhả dinh dưỡng từ từ cho cây").exists, "not its whole text")
    // Its photo whole, in its own shape (3:2): a card cuts it to 4:3.
    XCTAssertEqual(photo.frame.width / photo.frame.height, 1.5, accuracy: 0.02, "the photo cut")
    XCTAssertTrue(text(app, "Những hạt tròn nhỏ màu nâu đen").exists && text(app, "Ảnh: Tác giả 8").exists, "no words or credit")
    let before = app.buttons["kind-before"], after = app.buttons["kind-after"]
    XCTAssertEqual(before.label, "Loại trước: Nham thạch, sỏi núi lửa")
    XCTAssertEqual(after.label, "Loại tiếp theo: Sỏi")
    XCTAssertLessThan(before.frame.maxX, after.frame.minX, "the two not side by side")
    for s in [before, after] { XCTAssertGreaterThanOrEqual(heightOnPixels(s), 44, "\(s.label) answers less than 44 points") }
    shot(app, "glossary-kind-sheet-light")

    after.tap()
    expectName(app, "Sỏi")
    XCTAssertEqual(place.label, "2 trên 5")
    XCTAssertEqual(photo.frame.width / photo.frame.height, 1, accuracy: 0.02, "a square photo cut")
    before.tap()
    expectName(app, "Phân nền")
    // Round from the first to the last: one with no photo, its name first under the bar.
    before.tap()
    expectName(app, "Nham thạch, sỏi núi lửa")
    XCTAssertEqual(place.label, "5 trên 5")
    XCTAssertFalse(photo.exists, "a photo's place with no photo")
    XCTAssertLessThan(name.frame.minY - app.buttons["kind-close"].frame.maxY, 48, "room left for a photo")
    XCTAssertEqual(after.label, "Loại tiếp theo: Phân nền")

    app.buttons["kind-close"].tap()
    XCTAssertTrue(name.waitForNonExistence(timeout: 5), "✕ doesn't close it")
    XCTAssertTrue(app.buttons.matching(identifier: "term-kind").firstMatch.isHittable, "not back at the kinds")
  }

  /// Of two kinds each names the other once, on its side: from the first on the right, from the second on the left.
  func testOfTwoKindsTheOtherStandsAloneOnItsSide() {
    for look in ["light", "dark"] {
      let app = launch("-appearance", look)
      open(app, "artemia", "Artemia")
      tapKind(app, "Trứng Artemia")
      let before = app.buttons["kind-before"], after = app.buttons["kind-after"]
      XCTAssertTrue(after.waitForExistence(timeout: 5), "not the other kind")
      XCTAssertFalse(before.exists, "the other kind twice")
      XCTAssertEqual(after.label, "Loại tiếp theo: Artemia tách vỏ sấy khô")
      XCTAssertGreaterThan(after.frame.minX, app.frame.midX - 1, "not on the right half")
      inTheMiddle(app, after)
      shot(app, "glossary-kind-two-first-\(look)")
      after.tap()
      expectName(app, "Artemia tách vỏ sấy khô")
      XCTAssertTrue(app.staticTexts["Tên khác: Decapsulated Brine Shrimp Eggs"].exists, "not its other name")
      XCTAssertFalse(after.exists, "the other kind twice")
      XCTAssertEqual(before.label, "Loại trước: Trứng Artemia")
      XCTAssertLessThan(before.frame.maxX, app.frame.midX + 1, "not on the left half")
      inTheMiddle(app, before)
      shot(app, "glossary-kind-two-second-\(look)")
      app.terminate()
    }
  }

  /// A kind's text links as the page's: a word's tip shows over the sheet; a page of the site's opens once it has closed.
  func testALinkInAKindsTextOpensItsPage() {
    let app = launch()
    open(app, "nen be", "Nền bể")
    tapKind(app, "Phân nền")
    let name = app.staticTexts["kind-name"]
    XCTAssertTrue(name.waitForExistence(timeout: 5), "no sheet")
    app.links["nước mềm"].firstMatch.tap()
    let tip = app.alerts["Nước mềm"]
    XCTAssertTrue(tip.waitForExistence(timeout: 5), "no tip")
    XCTAssertTrue(tip.staticTexts["Nước ít khoáng canxi và magie hòa tan."].exists, "no meaning in the tip")
    tip.buttons["Đóng"].tap()
    XCTAssertTrue(tip.waitForNonExistence(timeout: 5))
    XCTAssertEqual(name.label, "Phân nền", "the sheet closed with the tip")
    app.links["nước mềm"].firstMatch.tap()
    XCTAssertTrue(tip.waitForExistence(timeout: 5), "no tip")
    tip.buttons["Xem thêm"].tap()
    XCTAssertTrue(text(app, "Tiếng Anh: Ammonia").waitForExistence(timeout: 8), "the tip's page didn't open")
    XCTAssertFalse(name.exists, "the sheet over the page it opened")
    app.leavePage()

    tapKind(app, "Phân nền")
    XCTAssertTrue(name.waitForExistence(timeout: 5), "no sheet")
    app.links["cá neon"].firstMatch.tap()
    XCTAssertTrue(app.descendants(matching: .any)["facts-card"].firstMatch.waitForExistence(timeout: 8), "the fish's page didn't open")
    XCTAssertFalse(name.exists, "the sheet over the page it opened")
  }

  /// At the largest text: a card across the column, and in its sheet the two steps stacked, the one before above.
  func testAtTheLargestTextCardsAreOneAcrossAndTheStepsStacked() {
    let app = launch("-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL")
    open(app, "nen be", "Nền bể")
    let cards = app.buttons.matching(identifier: "term-kind"), title = app.staticTexts["Các loại nền"], count = app.staticTexts["term-kinds-count"]
    repeatUntil(count.exists && count.frame.maxY < app.frame.height * 0.6, times: 16) { drag(app) }
    XCTAssertGreaterThan(count.frame.minY, title.frame.maxY - 1, "how many not under a heading that fills its line")
    shot(app, "glossary-kinds-head-ax5")
    repeatUntil(cards.firstMatch.exists && cards.firstMatch.frame.minY < app.frame.height * 0.5, times: 16) { drag(app) }
    let a = cards.element(boundBy: 0), b = cards.element(boundBy: 1)
    XCTAssertGreaterThan(b.frame.minY, a.frame.maxY - 1, "the cards side by side at the largest text")
    XCTAssertGreaterThan(a.frame.width, app.frame.width - 48, "a card not the column's width")
    shot(app, "glossary-kinds-ax5")
    // Its words whole: the last line at the card's foot, left empty when the photo took half the card and they were cut.
    repeatUntil(a.frame.maxY < app.frame.height * 0.85, times: 8) { drag(app) }
    XCTAssertGreaterThan(app.ink(in: CGRect(x: a.frame.minX + 12, y: a.frame.maxY - 52, width: a.frame.width - 24, height: 40)), 100,
                         "a card's words cut short")
    shot(app, "glossary-kinds-ax5-end")
    a.tap()
    let before = app.buttons["kind-before"], after = app.buttons["kind-after"], name = app.staticTexts["kind-name"]
    XCTAssertTrue(before.waitForExistence(timeout: 5), "no sheet")
    XCTAssertGreaterThan(after.frame.minY, before.frame.maxY - 1, "the steps not stacked, the one before above")
    for s in [before, after] { XCTAssertGreaterThan(s.frame.width, app.frame.width - 48, "\(s.label) not the width of the sheet") }
    XCTAssertLessThan(after.frame.height, before.frame.height, "a short name as tall as a long one: the steps stretched")
    XCTAssertGreaterThan(before.frame.minY, app.frame.height / 2, "the steps over half the sheet")
    shot(app, "glossary-kind-sheet-ax5")
    // Its text scrolls clear of them.
    let last = text(app, "Nhả dinh dưỡng từ từ cho cây")
    repeatUntil(last.exists && last.frame.maxY < before.frame.minY, times: 12) { dragIn(app) }
    XCTAssertLessThan(last.frame.maxY, before.frame.minY + 1, "the end of its text under the steps")
    XCTAssertTrue(name.exists)
    shot(app, "glossary-kind-sheet-ax5-end")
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

  /// A kind's card, brought clear of the bars and tapped.
  private func tapKind(_ app: XCUIApplication, _ name: String) {
    let card = app.buttons.matching(identifier: "term-kind").matching(NSPredicate(format: "label BEGINSWITH %@", name)).firstMatch
    XCTAssertTrue(card.waitForExistence(timeout: 8), "no \(name)")
    repeatUntil(card.frame.midY < app.frame.height * 0.75, times: 8) { drag(app) }
    card.tap()
  }

  /// A step's name in the middle of its button, as drawn: as much of its green on either half (it stood at its own side).
  private func inTheMiddle(_ app: XCUIApplication, _ step: XCUIElement, file: StaticString = #filePath, line: UInt = #line) {
    let f = step.frame.insetBy(dx: 2, dy: 4), half = f.width / 2
    let left = app.tinted(in: CGRect(x: f.minX, y: f.minY, width: half, height: f.height))
    let right = app.tinted(in: CGRect(x: f.midX, y: f.minY, width: half, height: f.height))
    XCTAssertGreaterThan(left + right, 50, "\(step.label): no green name", file: file, line: line)
    XCTAssertLessThan(abs(left - right), (left + right) / 4, "\(step.label) not in the middle: \(left) left, \(right) right", file: file, line: line)
  }

  private func expectName(_ app: XCUIApplication, _ name: String) {
    let is_ = NSPredicate(format: "label == %@", name)
    wait(for: [expectation(for: is_, evaluatedWith: app.staticTexts["kind-name"])], timeout: 5)
  }

  private func text(_ app: XCUIApplication, _ s: String) -> XCUIElement {
    app.staticTexts.matching(NSPredicate(format: "label CONTAINS %@", s)).firstMatch
  }

  /// Up a third of the screen, slowly, so the page comes to rest where the drag left it.
  private func drag(_ app: XCUIApplication) { drag(app, from: 0.7, to: 0.4) }

  /// The same in the sheet at the largest text, above its steps.
  private func dragIn(_ app: XCUIApplication) { drag(app, from: 0.5, to: 0.25) }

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
