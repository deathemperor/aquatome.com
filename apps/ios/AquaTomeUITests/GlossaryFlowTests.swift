import XCTest

final class GlossaryFlowTests: XCTestCase {
  override func setUp() { continueAfterFailure = false }

  func testARelatedTermShowsItsMeaningAndOpensItsPage() {
    let app = XCUIApplication()
    app.launchArguments = ["-AppleLanguages", "(vi)", "-AppleLocale", "vi_VN", "-reset-defaults", "-fixed-handbook", "-glossary-related"]
    app.launchForFlow(.v2)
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
    let definition = "Khả năng trung hòa axit của nước."
    let related = native.buttons.matching(NSPredicate(format: "label CONTAINS %@", definition)).firstMatch
    XCTAssertTrue(related.waitForExistence(timeout: 5), "the related term has no definition")
    XCTAssertTrue(related.label.contains("Độ kiềm"))
    related.tap()
    XCTAssertTrue(app.staticTexts["Tiếng Anh: Alkalinity"].waitForExistence(timeout: 5), "the related term didn't open")
  }
}
