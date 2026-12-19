import XCTest

@MainActor
final class GlossaryFlowTests: XCTestCase {
  override func setUp() { continueAfterFailure = false }

  func testARelatedTermShowsItsMeaningAndOpensItsPage() {
    let app = launch()
    let native = openDemPH(app)
    let alkalinity = "Khả năng trung hòa axit của nước, giúp pH trong bể không tụt đột ngột khi có thêm axit hoặc tanin."
    let driftwood = "Gỗ tự nhiên dùng tạo bố cục, buộc rêu và rỉ tanin."
    let first = scrollClearOfTabBar(app, to: native.buttons.matching(NSPredicate(format: "label CONTAINS %@", alkalinity)).firstMatch)
    let second = scrollClearOfTabBar(app, to: native.buttons.matching(NSPredicate(format: "label CONTAINS %@", driftwood)).firstMatch)
    let missingDef = scrollClearOfTabBar(app, to: native.buttons.matching(NSPredicate(format: "label == %@", "GH")).firstMatch)
    XCTAssertTrue(first.waitForExistence(timeout: 5) && first.isHittable, "the first related term has no definition")
    XCTAssertTrue(first.label.contains("Độ kiềm"))
    XCTAssertFalse(first.label.contains("Thuật ngữ"), "definition replaced by kind label")
    XCTAssertGreaterThanOrEqual(heightOnPixels(first), 44, "first related term row is shorter than 44 pt")
    XCTAssertGreaterThan(app.tinted(in: first.frame), 20, "related term title lost its tint in light mode")
    XCTAssertTrue(second.waitForExistence(timeout: 5) && second.isHittable, "the second related term has no definition")
    XCTAssertTrue(second.label.contains("Lũa"))
    XCTAssertFalse(second.label.contains("Thuật ngữ"), "definition replaced by kind label")
    XCTAssertGreaterThanOrEqual(heightOnPixels(second), 44, "second related term row is shorter than 44 pt")
    XCTAssertTrue(missingDef.waitForExistence(timeout: 5) && missingDef.isHittable, "definition-less related term fell back to generic label")
    XCTAssertGreaterThanOrEqual(heightOnPixels(missingDef), 44, "definition-less related term row is shorter than 44 pt")
    capture(app, "glossary-related-light")
    first.tap()
    XCTAssertTrue(app.staticTexts["Tiếng Anh: Alkalinity"].waitForExistence(timeout: 5), "the related term didn't open")
    app.pageBack.tap()
    XCTAssertTrue(first.waitForExistence(timeout: 5), "Back didn't return to Đệm pH")
  }

  func testRelatedTermsInDark() {
    let app = launch("-dark")
    let native = openDemPH(app)
    let first = scrollClearOfTabBar(app, to: native.buttons.matching(NSPredicate(format: "label CONTAINS %@", "Độ kiềm")).firstMatch)
    let missingDef = scrollClearOfTabBar(app, to: native.buttons.matching(NSPredicate(format: "label == %@", "GH")).firstMatch)
    XCTAssertTrue(first.waitForExistence(timeout: 5) && first.isHittable, "no related term in dark mode")
    XCTAssertTrue(first.label.contains("Khả năng trung hòa axit của nước"))
    XCTAssertFalse(first.label.contains("Thuật ngữ"), "definition replaced by kind label")
    XCTAssertGreaterThan(app.tinted(in: first.frame), 20, "related term title lost its tint in dark mode")
    XCTAssertTrue(missingDef.waitForExistence(timeout: 5), "definition-less related term missing in dark mode")
    capture(app, "glossary-related-dark")
  }

  func testRelatedTermsAtTheLargestText() {
    let app = launch("-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL")
    let native = openDemPH(app)
    let title = "Độ kiềm"
    let full = "Khả năng trung hòa axit của nước, giúp pH trong bể không tụt đột ngột khi có thêm axit hoặc tanin."
    let first = scrollClearOfTabBar(app, to: native.buttons.matching(NSPredicate(format: "label CONTAINS %@", full)).firstMatch)
    XCTAssertTrue(first.waitForExistence(timeout: 5) && first.isHittable, "no related term at AX5")
    XCTAssertTrue(first.label.contains(title))
    XCTAssertFalse(first.label.contains("Thuật ngữ"), "definition replaced by kind label")
    let traits = UITraitCollection(preferredContentSizeCategory: .accessibilityExtraExtraExtraLarge)
    let body = UIFont.preferredFont(forTextStyle: .body, compatibleWith: traits)
    let titleFont = UIFont.systemFont(ofSize: body.pointSize, weight: .medium)
    let caption = UIFont.preferredFont(forTextStyle: .caption1, compatibleWith: traits)
    let chevron = UIImage(systemName: "chevron.right", withConfiguration: UIImage.SymbolConfiguration(font: body))
    // Row horizontal insets (24), stack gap (8), and trailing chevron leave the text column width.
    let width = first.frame.width - 32 - (chevron?.size.width ?? 0)
    let bounds = CGSize(width: width, height: .greatestFiniteMagnitude)
    let titleHeight = (title as NSString).boundingRect(with: bounds, options: [.usesLineFragmentOrigin],
                                                       attributes: [.font: titleFont], context: nil).height
    let defHeight = (full as NSString).boundingRect(with: bounds, options: [.usesLineFragmentOrigin],
                                                    attributes: [.font: caption], context: nil).height
    XCTAssertGreaterThanOrEqual(first.frame.height + 10, titleHeight + defHeight + 22,
                                "AX5 related term definition appears truncated (\(first.frame.height) < \(titleHeight + defHeight + 22))")
    capture(app, "glossary-related-ax5")
  }

  private func launch(_ extra: String...) -> XCUIApplication {
    let app = XCUIApplication()
    app.launchArguments = ["-AppleLanguages", "(vi)", "-AppleLocale", "vi_VN", "-reset-defaults", "-fixed-handbook", "-glossary-related"] + extra
    app.launchForFlow(.today)
    return app
  }

  private func openDemPH(_ app: XCUIApplication) -> XCUIElement {
    app.openTab("Tìm kiếm")
    let field = app.searchFields.firstMatch
    XCTAssertTrue(field.waitForExistence(timeout: 5))
    field.tap()
    field.typeText("dem ph\n")
    let result = app.descendants(matching: .any)
      .matching(identifier: "item")
      .matching(NSPredicate(format: "label BEGINSWITH %@", "Đệm pH"))
      .firstMatch
    XCTAssertTrue(result.waitForExistence(timeout: 5), "Đệm pH search result not found")
    result.tap()
    let native = app.descendants(matching: .any)["native-page"].firstMatch
    XCTAssertTrue(native.waitForExistence(timeout: 5), "Đệm pH native page did not open")
    return native
  }

  /// Scroll `e` onto screen and clear of the tab bar's bottom fade/tap shield (ClearUnderTabBar).
  private func scrollClearOfTabBar(_ app: XCUIApplication, to e: XCUIElement) -> XCUIElement {
    let scrolled = app.scrolledDown(to: e)
    let tabMinY = app.tabBars.firstMatch.frame.minY
    let bottom = (tabMinY > 0 ? tabMinY : app.frame.height - 96) - 24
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
