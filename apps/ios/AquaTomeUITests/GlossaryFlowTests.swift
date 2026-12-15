import XCTest

@MainActor
final class GlossaryFlowTests: XCTestCase {
  override func setUp() { continueAfterFailure = false }

  func testARelatedTermShowsItsMeaningAndOpensItsPage() {
    let app = launch()
    let native = openDemPH(app)
    let alkalinity = "Khả năng trung hòa axit của nước, giúp pH trong bể không tụt đột ngột khi có thêm axit hoặc tanin."
    let driftwood = "Gỗ tự nhiên dùng tạo bố cục, buộc rêu và rỉ tanin."
    let first = app.scrolledDown(to: native.buttons.matching(NSPredicate(format: "label CONTAINS %@", alkalinity)).firstMatch)
    let second = app.scrolledDown(to: native.buttons.matching(NSPredicate(format: "label CONTAINS %@", driftwood)).firstMatch)
    XCTAssertTrue(first.waitForExistence(timeout: 5) && first.isHittable, "the first related term has no definition")
    XCTAssertTrue(first.label.contains("Độ kiềm"))
    XCTAssertFalse(first.label.contains("Thuật ngữ"), "definition replaced by kind label")
    XCTAssertTrue(second.waitForExistence(timeout: 5) && second.isHittable, "the second related term has no definition")
    XCTAssertTrue(second.label.contains("Lũa"))
    XCTAssertFalse(second.label.contains("Thuật ngữ"), "definition replaced by kind label")
    capture(app, "glossary-related-light")
    first.tap()
    XCTAssertTrue(app.staticTexts["Tiếng Anh: Alkalinity"].waitForExistence(timeout: 5), "the related term didn't open")
    app.pageBack.tap()
    XCTAssertTrue(first.waitForExistence(timeout: 5), "Back didn't return to Đệm pH")
  }

  func testRelatedTermsInDark() {
    let app = launch("-dark")
    let native = openDemPH(app)
    let first = app.scrolledDown(to: native.buttons.matching(NSPredicate(format: "label CONTAINS %@", "Độ kiềm")).firstMatch)
    XCTAssertTrue(first.waitForExistence(timeout: 5) && first.isHittable, "no related term in dark mode")
    XCTAssertTrue(first.label.contains("Khả năng trung hòa axit của nước"))
    XCTAssertFalse(first.label.contains("Thuật ngữ"), "definition replaced by kind label")
    capture(app, "glossary-related-dark")
  }

  func testRelatedTermsAtTheLargestText() {
    let app = launch("-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL")
    let native = openDemPH(app)
    let full = "Khả năng trung hòa axit của nước, giúp pH trong bể không tụt đột ngột khi có thêm axit hoặc tanin."
    let first = app.scrolledDown(to: native.buttons.matching(NSPredicate(format: "label CONTAINS %@", full)).firstMatch)
    XCTAssertTrue(first.waitForExistence(timeout: 5) && first.isHittable, "no related term at AX5")
    XCTAssertTrue(first.label.contains("Độ kiềm"))
    XCTAssertFalse(first.label.contains("Thuật ngữ"), "definition replaced by kind label")
    capture(app, "glossary-related-ax5")
  }

  private func launch(_ extra: String...) -> XCUIApplication {
    let app = XCUIApplication()
    app.launchArguments = ["-AppleLanguages", "(vi)", "-AppleLocale", "vi_VN", "-reset-defaults", "-fixed-handbook", "-glossary-related"] + extra
    app.launchForFlow(.v2)
    return app
  }

  private func openDemPH(_ app: XCUIApplication) -> XCUIElement {
    app.openTab("Tìm kiếm")
    let field = app.searchFields.firstMatch
    XCTAssertTrue(field.waitForExistence(timeout: 5))
    field.tap()
    field.typeText("dem ph")
    let result = app.descendants(matching: .any).matching(identifier: "item").firstMatch
    XCTAssertTrue(result.waitForExistence(timeout: 5))
    result.tap()
    let native = app.descendants(matching: .any)["native-page"].firstMatch
    XCTAssertTrue(native.waitForExistence(timeout: 5))
    return native
  }

  private func capture(_ app: XCUIApplication, _ name: String) {
    let attachment = XCTAttachment(screenshot: app.screenshot())
    attachment.name = name
    attachment.lifetime = .keepAlways
    add(attachment)
  }
}
