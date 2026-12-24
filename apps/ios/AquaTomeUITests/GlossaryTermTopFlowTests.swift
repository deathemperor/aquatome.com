import UIKit
import XCTest

/// A glossary term's top in v2, as the Design Lead's drawing has it (docs/design/glossary.md §1, items 1–4), drawn from
/// the page's parts (`term`, `-glossary-term`): its other names and English name under its name, its photo before its
/// meaning across the column, its other photos two across under it (one across at the largest text; a single one with
/// its words beside it), its material's link a row of its own after the meaning, then a chip for each part, a tap landing
/// that part under the bar. A term with no photo and one part goes from its English name to its meaning, with no photo
/// box and no chips. Each test keeps its screenshots (`glossary-…`) for Design's parity.
final class GlossaryTermTopFlowTests: XCTestCase {
  override func setUp() { continueAfterFailure = false }

  func testATermsPhotoComesBeforeItsMeaningAndItsPartsAreChips() {
    for look in ["light", "dark"] {
      let app = launch("-appearance", look)
      open(app, "nen be", "Nền bể")
      let en = text(app, "Tiếng Anh: Substrate"), aka = text(app, "Tên khác: Đáy bể, lớp nền")
      XCTAssertTrue(en.waitForExistence(timeout: 8), "no English name: not drawn from its parts")
      XCTAssertTrue(aka.exists, "no other names")
      XCTAssertLessThan(aka.frame.maxY, en.frame.minY + 1, "the other names not above the English name")
      let photo = app.descendants(matching: .any)["term-photo"].firstMatch
      XCTAssertTrue(photo.exists, "no photo")
      XCTAssertLessThan(en.frame.maxY, photo.frame.minY + 1, "the photo above the English name")
      let page = app.descendants(matching: .any)["native-page"].firstMatch
      XCTAssertGreaterThan(photo.frame.width, page.frame.width - 48, "the photo not across the column")
      shot(app, "glossary-top-\(look)")

      // The other photos under it, side by side, each half the column.
      let others = app.descendants(matching: .any).matching(identifier: "term-other-photo")
      XCTAssertEqual(others.count, 2, "not its two other photos")
      let a = others.element(boundBy: 0), b = others.element(boundBy: 1)
      XCTAssertGreaterThan(a.frame.minY, photo.frame.maxY - 1, "the other photos not under its photo")
      XCTAssertEqual(a.frame.minY, b.frame.minY, accuracy: 1, "the other photos not side by side")
      XCTAssertLessThan(a.frame.maxX, b.frame.minX, "the other photos overlap")
      XCTAssertLessThan(a.frame.width, photo.frame.width * 0.55, "an other photo wider than half the column")
      // Their words, two lines each, level side by side. iOS sets them 30 points high together (2.3 of the font's own
      // lines); with a space of the body's size between a photo's words and its credit they were 39 (18 Dec).
      let line = UIFont.preferredFont(forTextStyle: .caption2, compatibleWith: UITraitCollection(preferredContentSizeCategory: .large)).lineHeight
      for (i, (p, words)) in [(photo, "Nền sỏi và cát dưới đáy một bể trồng cây."), (a, "Nền cát mịn ở tiền cảnh một bể cá."),
                              (b, "Sỏi trải lớp mỏng quanh gốc cây.")].enumerated() {
        let caption = p.staticTexts.matching(NSPredicate(format: "label BEGINSWITH %@", words)).firstMatch
        XCTAssertTrue(caption.exists, "no words under a photo")
        // Read once, with their credit: the photo's alt is the same words, as the site sends it, and isn't read as well.
        XCTAssertEqual(p.descendants(matching: .any).matching(NSPredicate(format: "label == %@", words)).count, 0, "'\(words)' read twice")
        if i > 0 { XCTAssertLessThan(caption.frame.height, line * 2.5, "a line of '\(words)' taller than the others") }
      }

      // Its meaning after the photos, its material's link after the meaning, then the chips.
      let meaning = text(app, "Lớp vật liệu trải dưới đáy bể")
      let link = app.descendants(matching: .any)["term-link"].firstMatch
      let chips = app.buttons.matching(identifier: "term-jump")
      // Clear of the tab bar, behind which a chip can be hit already.
      repeatUntil(chips.firstMatch.exists && chips.element(boundBy: 2).frame.maxY < app.frame.height * 0.8, times: 4) { drag(app) }
      XCTAssertTrue(meaning.exists && link.exists, "no meaning or no material link")
      XCTAssertGreaterThan(meaning.frame.minY, b.frame.maxY - 1, "the meaning before the other photos")
      XCTAssertEqual(link.label, "Xem trang Nền: cách chọn, xử lý và các loại nền\u{A0}→")
      XCTAssertGreaterThan(link.frame.minY, meaning.frame.maxY - 1, "the link not after the meaning")
      XCTAssertGreaterThanOrEqual(heightOnPixels(link), 44, "the link answers less than 44 points")
      XCTAssertEqual(chips.count, 3, "not a chip for each part")
      XCTAssertEqual((0..<chips.count).map { chips.element(boundBy: $0).label }, ["Các loại nền", "Trong bể của bạn", "Dùng trong 4 trang"])
      for i in 0..<chips.count {
        let c = chips.element(boundBy: i)
        XCTAssertGreaterThanOrEqual(heightOnPixels(c), 44, "chip \(c.label) answers less than 44 points")
        XCTAssertGreaterThan(c.frame.minY, link.frame.maxY - 1, "chip \(c.label) before the link")
      }
      shot(app, "glossary-chips-\(look)")

      // A chip lands its part under the bar.
      let used = app.staticTexts["Dùng trong 4 trang"]
      XCTAssertFalse(used.exists && used.isHittable, "the part already on screen")
      chips.element(boundBy: 2).tap()
      wait(for: [expectation(for: NSPredicate(format: "exists == true AND isHittable == true"), evaluatedWith: used)], timeout: 5)
      let bar = app.navigationBars.firstMatch
      XCTAssertGreaterThan(used.frame.minY, bar.frame.maxY - 1, "the part behind the bar")
      XCTAssertLessThan(used.frame.minY, bar.frame.maxY + 120, "the part not brought up under the bar")
      shot(app, "glossary-landed-\(look)")
      app.terminate()
    }
  }

  /// A term's links are rows: its material's page opens from one, and the search for every page that uses it from the end
  /// of its row, well past its words on any phone.
  func testATermsLinksAreRows() {
    let app = launch()
    open(app, "nen be", "Nền bể")
    let links = app.descendants(matching: .any).matching(identifier: "term-link")
    let material = links.matching(NSPredicate(format: "label BEGINSWITH %@", "Xem trang Nền")).firstMatch
    let search = links.matching(NSPredicate(format: "label BEGINSWITH %@", "Tìm mọi trang nhắc đến Nền bể")).firstMatch
    XCTAssertTrue(material.waitForExistence(timeout: 8), "no material link")
    repeatUntil(material.frame.maxY < app.frame.height * 0.8, times: 4) { drag(app) }
    material.tap()
    XCTAssertTrue(webPage(app, "/vi/vat-lieu/nen/").waitForExistence(timeout: 15), "the material's page doesn't open")
    app.leavePage()
    XCTAssertTrue(search.waitForExistence(timeout: 5), "no search for the rest")
    repeatUntil(search.frame.maxY < app.frame.height * 0.8, times: 12) { drag(app) }
    XCTAssertGreaterThanOrEqual(heightOnPixels(search), 44, "the search answers less than 44 points")
    XCTAssertGreaterThan(search.frame.width, app.frame.width - 48, "the search's row not across the column")
    search.coordinate(withNormalizedOffset: CGVector(dx: 0.9, dy: 0.5)).tap()
    XCTAssertTrue(webPage(app, "/vi/tim-kiem/?q=Nền bể").waitForExistence(timeout: 15), "the end of the search's row doesn't open it")
  }

  /// Amoniac, with no photo and one part: from its English name to its meaning, no photo box, no chips.
  func testATermWithNoPhotoAndOnePartHasNoPhotoBoxAndNoChips() {
    let app = launch()
    open(app, "amoniac", "Amoniac")
    let en = text(app, "Tiếng Anh: Ammonia, NH₃ / NH₄⁺")
    XCTAssertTrue(en.waitForExistence(timeout: 8), "no English name and formula: not drawn from its parts")
    let meaning = text(app, "Chất thải của cá và thức ăn thừa phân hủy ra")
    XCTAssertTrue(meaning.exists, "no meaning")
    XCTAssertLessThan(meaning.frame.minY - en.frame.maxY, 40, "room for a photo between the English name and the meaning")
    XCTAssertFalse(app.descendants(matching: .any)["term-photo"].exists, "a photo box with no photo")
    XCTAssertFalse(app.buttons["term-jump"].exists, "chips for one part")
    XCTAssertTrue(text(app, "Nên làm gì").exists, "no part")
    shot(app, "glossary-bare-light")
  }

  /// Artemia has one other photo: its words in the half beside it, level with its top, not an empty half; under it at the
  /// largest text.
  func testASingleOtherPhotoHasItsWordsBesideIt() {
    for size in ["L", "AccessibilityXXXL"] {
      let app = launch("-UIPreferredContentSizeCategoryName", "UICTContentSizeCategory\(size)")
      open(app, "artemia", "Artemia")
      let others = app.descendants(matching: .any).matching(identifier: "term-other-photo"), other = others.firstMatch
      XCTAssertTrue(other.waitForExistence(timeout: 8), "no other photo")
      XCTAssertEqual(others.count, 1)
      let words = other.staticTexts.firstMatch, whole = other.frame
      XCTAssertTrue(words.label.hasPrefix("Ấu trùng mới nở"), words.label)
      XCTAssertGreaterThan(whole.width, app.frame.width - 48, "the photo and its words not across the column")
      if size == "L" {
        XCTAssertGreaterThan(words.frame.minX, whole.midX, "its words not in the half beside it")
        XCTAssertEqual(words.frame.minY, whole.minY, accuracy: 4, "its words not level with its top")
        XCTAssertEqual(whole.height, (whole.width - 12) / 2 * 3 / 4, accuracy: 2, "the photo not half the column wide")
      } else {
        XCTAssertGreaterThan(words.frame.minY, whole.minY + whole.width * 0.7, "its words not under it at the largest text")
      }
      repeatUntil(whole.height > app.frame.height / 2 ? words.isHittable : other.frame.maxY < app.frame.height * 0.8, times: 6) { drag(app) }
      shot(app, size == "L" ? "glossary-one-other-light" : "glossary-one-other-ax5")
      app.terminate()
    }
  }

  /// Sục khí's photo is square: the whole of it across the column, as on its web page, not cut to 4:3.
  func testATermsUprightPhotoIsWhole() {
    let app = launch()
    open(app, "suc khi", "Sục khí")
    let photo = app.descendants(matching: .any)["term-photo"].firstMatch
    XCTAssertTrue(photo.waitForExistence(timeout: 8), "no photo")
    let words = photo.staticTexts.firstMatch
    XCTAssertTrue(words.exists, "no words under the photo")
    // Its words 6 points under it.
    XCTAssertEqual(words.frame.minY - photo.frame.minY, photo.frame.width + 6, accuracy: 2, "a square photo not drawn square")
    shot(app, "glossary-square-light")
  }

  /// At the largest text the other photos are one across, each the column's width, and the chips wrap in it.
  func testAtTheLargestTextTheOtherPhotosAreOneAcross() {
    let app = launch("-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL")
    open(app, "nen be", "Nền bể")
    let photo = app.descendants(matching: .any)["term-photo"].firstMatch
    XCTAssertTrue(photo.waitForExistence(timeout: 8), "no photo")
    shot(app, "glossary-top-ax5")
    let others = app.descendants(matching: .any).matching(identifier: "term-other-photo")
    XCTAssertEqual(others.count, 2, "not its two other photos")
    let b = others.element(boundBy: 1)
    repeatUntil(b.exists && b.isHittable, times: 6) { drag(app) }
    let a = others.element(boundBy: 0)
    XCTAssertGreaterThan(b.frame.minY, a.frame.maxY - 1, "the other photos side by side at the largest text")
    XCTAssertEqual(a.frame.width, photo.frame.width, accuracy: 2, "an other photo not the column's width")
    let chips = app.buttons.matching(identifier: "term-jump")
    repeatUntil(chips.element(boundBy: 2).exists && chips.element(boundBy: 2).frame.maxY < app.frame.height * 0.85, times: 8) { drag(app) }
    let meaning = text(app, "Lớp vật liệu trải dưới đáy bể"), link = app.descendants(matching: .any)["term-link"].firstMatch
    XCTAssertGreaterThanOrEqual(link.frame.minY, meaning.frame.maxY + 11, "a link of many lines too close to the meaning")
    XCTAssertGreaterThanOrEqual(chips.firstMatch.frame.minY, link.frame.maxY + 15, "the chips too close to a link of many lines")
    let page = app.descendants(matching: .any)["native-page"].firstMatch
    for i in 0..<chips.count {
      let c = chips.element(boundBy: i).frame
      XCTAssertLessThanOrEqual(c.maxX, page.frame.maxX + 1, "a chip past the column")
      // On rows of their own here (each fills its 44 points and more), with room between them.
      if i > 0 { XCTAssertGreaterThanOrEqual(c.minY, chips.element(boundBy: i - 1).frame.maxY + 7, "two rows of chips touch") }
    }
    shot(app, "glossary-chips-ax5")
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

  /// The stand-in of a page of the site's opened in the app (WebPage.standIn: its address).
  private func webPage(_ app: XCUIApplication, _ address: String) -> XCUIElement {
    app.webViews.staticTexts[address].firstMatch
  }

  private func text(_ app: XCUIApplication, _ s: String) -> XCUIElement {
    app.staticTexts.matching(NSPredicate(format: "label CONTAINS %@", s)).firstMatch
  }

  /// Up a third of the screen, slowly, so the page comes to rest where the drag left it.
  private func drag(_ app: XCUIApplication) {
    app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.7))
      .press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.4)), withVelocity: .slow,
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
