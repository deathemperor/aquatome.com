import UIKit
import Vision
import XCTest

/// The native large title must be visible above the window line. The compact bar obscures scrolling copy beneath it.
final class OwnerCountTitleFlowTests: XCTestCase {
  @MainActor func testCountTitlesAtStandardTextInLight() throws { try titles(appearance: "light", largest: false) }
  @MainActor func testCountTitlesAtStandardTextInDark() throws { try titles(appearance: "dark", largest: false) }
  @MainActor func testCountTitlesAtLargestTextInLight() throws { try titles(appearance: "light", largest: true) }
  @MainActor func testCountTitlesAtLargestTextInDark() throws { try titles(appearance: "dark", largest: true) }

  @MainActor private func titles(appearance: String, largest: Bool) throws {
    let app = XCUIApplication()
    app.launchArguments = ["-AppleLanguages", "(vi)", "-AppleLocale", "vi_VN", "-reset-defaults", "-fixed-handbook"]
      + XCUIApplication.standInOwner
    if appearance == "dark" { app.launchArguments.append("-dark") }
    if largest { app.launchArguments += ["-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL"] }
    app.launchForFlow()
    app.openAccount()
    app.signInWithStandInApple()
    app.scrollToAndTap("owner-dashboard")

    for section in ["Accounts", "Affiliate"] {
      openSection(section, in: app)
      let scroll = app.scrollViews["owner-section-scroll"]
      let chart = app.descendants(matching: .any)["owner-chart-columns"].firstMatch
      guard chart.waitForExistence(timeout: 10) else {
        XCTFail("\(section) chart did not load")
        return
      }
      let title = app.navigationBars[section]
      XCTAssertTrue(title.exists, "no navigation title for \(section)")
      let key = "count-\(section.lowercased())-\(appearance)-\(largest ? "ax5" : "l")"
      let rest = shot(key + "-rest")
      let restWords = try words(in: rest)
      let date = restWords.first { $0.text.contains(section == "Affiliate" ? "The last 30" : "Wed 4 Nov") }
      XCTAssertNotNil(date, "\(section)'s window line is missing")
      let expanded = restWords.first { word in
        word.text == section && word.box.height >= 0.019 && (date.map { word.box.midY > $0.box.midY + 0.015 } ?? false)
      }
      XCTAssertNotNil(expanded, "\(section)'s large title is missing above the window line")

      // iOS 27 can fit the standard Account page in one screen. The 26.5 reference has a compact scrolled state.
      let mustFold: Bool
      if #available(iOS 27, *) { mustFold = largest } else { mustFold = true }
      if mustFold {
        scroll.swipeUp(velocity: .slow)
        let folded = shot(key + "-folded")
        let band = try words(in: folded).filter { $0.box.midY > 0.87 && $0.box.midY < 0.93 }
        XCTAssertTrue(band.contains { $0.text == section && $0.box.minX > 0.25 }, "\(section) has no readable folded title")
        XCTAssertFalse(band.contains { $0.text.localizedCaseInsensitiveContains("Nov") || $0.text.contains("The last") },
                       "\(section)'s window line crossed its folded title")
      }
      let counting = app.staticTexts["owner-counting"]
      for step in 1...18 {
        if counting.isHittable { break }
        scroll.swipeUp(velocity: .slow)
        if largest { _ = shot(key + "-walk-\(step)") }
      }
      XCTAssertTrue(counting.isHittable, "\(section) did not reach How it's counted")
      _ = shot(key + "-counting")
      title.buttons.element(boundBy: 0).tap()
    }
  }

  @MainActor private func openSection(_ section: String, in app: XCUIApplication) {
    XCTAssertTrue(app.buttons["owner-card-needs"].waitForExistence(timeout: 10))
    let overview = app.scrollViews["owner-overview-scroll"]
    let row = app.buttons.matching(NSPredicate(format: "identifier == 'owner-page' AND label BEGINSWITH %@", section + ",")).firstMatch
    let window = app.frame
    let tapBand = (window.minY + window.height * 0.23)...(window.minY + window.height * 0.79)
    // AX can report a partly covered row as hittable. Move its centre clear of both overlay edges before tapping.
    repeatUntil(row.isHittable && tapBand.contains(row.frame.midY), times: 40) {
      if row.exists, row.frame.midY < tapBand.lowerBound {
        overview.swipeDown(velocity: .slow)
      } else {
        overview.swipeUp(velocity: .slow)
      }
    }
    XCTAssertTrue(row.isHittable && tapBand.contains(row.frame.midY), "no fully reachable \(section) row")
    row.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
  }

  @MainActor private func shot(_ label: String) -> XCUIScreenshot {
    let image = XCUIScreen.main.screenshot()
    let attachment = XCTAttachment(screenshot: image)
    attachment.name = label
    attachment.lifetime = .keepAlways
    add(attachment)
    return image
  }

  @MainActor private func words(in image: XCUIScreenshot) throws -> [(text: String, box: CGRect)] {
    let handler = VNImageRequestHandler(data: image.pngRepresentation)
    let request = VNRecognizeTextRequest()
    request.recognitionLanguages = ["en-US"]
    try handler.perform([request])
    return (request.results ?? []).compactMap { line in
      line.topCandidates(1).first.map { ($0.string, line.boundingBox) }
    }
  }
}
