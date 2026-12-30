import XCTest

/// Screenshots of the handbook's pages, from top to bottom, for a pull request's before and after (docs/governance.md):
/// kept with the run (`shot-…`), and put in the `ios-page-shots` artifact by apps/ios/scripts/shots.py. A fish, a plant,
/// a guide, a glossary term (light and dark), a video series and a kind of kit, in light, the fish and the kit in dark too, the fish's top at a large text
/// size, and a guide's video playing in its page (the stand-in player); the fish-ID screen with its guesses, light and
/// dark; the chat, empty, waiting and answered with one of each kind of block, light, dark and at the largest text; photos
/// as stand-ins (`-fixed-pictures`). Also the Tài khoản sheet with the ways to sign in, in light and in
/// dark, on a new phone. And a search's results under the kinds it finds, light and dark, at the default and the
/// largest text size, with more found than listed, and with a kind picked that it finds none of, at both sizes; the app's
/// icon picker; the lights tab's card for the fake light, its clock lost, warning of its outlet's timer on the stand-in
/// Tuya cloud; Tìm's tools, light, dark and at the largest text; what's new, its row on the home then its list, and kit's
/// section on the home then a long list's whole list, light and dark; a gallery's photo grid, light, dark and at the largest text; Bể của tôi, empty and with a tank; and the owner's dashboard on the stand-in server, its
/// overview (light and dark, at the default and the largest text, and with nothing to do), its Needs card's page, its bell's sheet, a section with charts and tables
/// and Comments (each light, dark and at the largest text), and the daily report's settings; the tab bar over what scrolls
/// under it, a fish's long text and Tìm's photos, light and dark, on the site's own pages; and v2's Hôm nay, its fish of the
/// day's page and Khám phá, light, dark and at the largest text, and in Malay. The lights tab top to
/// bottom (its Week Aqua row on the first screen) and the Week Aqua screen with the simulator's group connected
/// (`-fake-weekaqua`), in v2, light and dark.
/// Each checks only that its screen opened (the chat's parity shot also measures "Thu gọn", as its section flow does):
/// what it shows, the other flows check.
final class PageShotsFlowTests: XCTestCase {
  override func setUp() { continueAfterFailure = false }

  func testAFish() { shoot("fish-light", "ca neon", "Cá neon") }
  func testAFishInTheDark() { shoot("fish-dark", "ca neon", "Cá neon", dark: true) }
  func testAFishInLargeText() { shoot("fish-large", "ca neon", "Cá neon", large: true, screens: 3) }
  func testAPlant() { shoot("plant-light", "rotala", "Rotala đỏ") }
  func testAGuide() { shoot("guide-light", "nuoi ca neon", "Nuôi cá neon trong bể nhỏ") }
  func testAGlossaryTerm() { shoot("glossary-light", "dem ph", "Đệm pH", more: ["-glossary-related"]) }
  func testAGlossaryTermInTheDark() { shoot("glossary-dark", "dem ph", "Đệm pH", dark: true, more: ["-glossary-related"]) }
  func testATodayCard() { shootTodayCard("today-card-light", today: "2026-12-14", dark: false) }
  func testATodayCardInTheDark() { shootTodayCard("today-card-dark", today: "2026-12-15", dark: true) }
  func testAVideoSeries() { shoot("series-light", "reu hai tu a", "Rêu hại từ A đến Z") }
  func testASearch() { shootSearch("search-light", more: ["-familiar", "5"]) }
  func testASearchInTheDark() { shootSearch("search-dark", dark: true, more: ["-familiar", "5"]) }
  func testASearchInTheLargestText() { shootSearch("search-largest-light", size: largest, more: ["-familiar", "5"]) }
  func testASearchInTheLargestTextInTheDark() { shootSearch("search-largest-dark", dark: true, size: largest, more: ["-familiar", "5"]) }
  // The lights in v2, the look the owner's app opens in.
  func testTheLightsTab() { shootLights("lights-light") }
  func testTheLightsTabInTheDark() { shootLights("lights-dark", dark: true) }
  private func shootLights(_ name: String, dark: Bool = false) {
    let app = launch(dark: dark, size: nil, look: .v2)
    app.openTab("Đèn")
    XCTAssertTrue(app.navigationBars["Đèn"].waitForExistence(timeout: 5), "the lights tab isn't titled Đèn")
    let entry = app.descendants(matching: .any)["weekaqua"]
    XCTAssertTrue(entry.waitForExistence(timeout: 5), "no Week Aqua row on the lights tab")
    XCTAssertTrue(entry.isHittable, "the Week Aqua row isn't on the first screen")
    capture(app, name, dark: dark, from: 0.6, x: 0.97)
  }
  func testTheWeekAquaScreen() { shootWeekAqua("weekaqua-light") }
  func testTheWeekAquaScreenInTheDark() { shootWeekAqua("weekaqua-dark", dark: true) }
  /// The Week Aqua screen with the simulator's group connected (`-fake-weekaqua`), top to bottom, in v2.
  private func shootWeekAqua(_ name: String, dark: Bool = false) {
    let app = launch(dark: dark, size: nil, ["-fake-weekaqua"], look: .v2)
    app.openTab("Đèn")
    let entry = app.descendants(matching: .any)["weekaqua"]
    XCTAssertTrue(entry.waitForExistence(timeout: 5), "no Week Aqua row on the lights tab")
    // In moments: from the top of Đèn it once froze the app (13 Nov), and a tap waits for the app to settle first.
    let start = Date()
    entry.tap()
    let scan = app.buttons["wa-scan"]
    XCTAssertTrue(scan.waitForExistence(timeout: 5), "the Week Aqua screen didn't open")
    XCTAssertLessThan(Date().timeIntervalSince(start), 8, "the Week Aqua screen was slow to open")
    scan.tap()
    let lights = app.buttons.matching(identifier: "wa-light")
    XCTAssertTrue(lights.element(boundBy: 2).waitForExistence(timeout: 20), "the three 5746 lights weren't found")
    for i in 0..<3 { lights.element(boundBy: i).tap() }
    app.buttons["wa-connect"].tap()
    XCTAssertTrue(app.staticTexts["wa-title"].waitForExistence(timeout: 10), "the group didn't connect")
    for _ in 0..<4 { app.swipeDown() }
    capture(app, name, dark: dark, from: 0.6, x: 0.97)
  }

  func testTheAppIcons() { shootIcons("icons-light") }
  func testTheAppIconsInTheDark() { shootIcons("icons-dark", dark: true) }
  func testALightsCardWarningOfItsOutletsTimer() { shootLightCard("light-outlet") }
  func testTheOwnersDashboard() { shootOwner("owner-light", section: nil) }
  func testTheOwnersDashboardInTheDark() { shootOwner("owner-dark", section: nil, dark: true) }
  func testTheOwnersDashboardInTheLargestText() { shootOwner("owner-largest", section: nil, size: largest) }
  func testTheOwnersDashboardInTheDarkInTheLargestText() { shootOwner("owner-dark-largest", section: nil, dark: true, size: largest) }
  /// The needs rows at the largest text, from the Needs you tile, which scrolls to them.
  func testTheOwnersNeedsInTheLargestText() { shootOwner("owner-needs-largest", section: nil, size: largest, needs: true, screens: 5) }
  func testTheOwnersDashboardWithNothingToDo() { shootOwner("owner-all-clear", section: nil, more: ["-owner-overview", "dashboard: nothing needs you"]) }
  func testTheOwnersDashboardWithNothingToDoInTheDark() {
    shootOwner("owner-all-clear-dark", section: nil, dark: true, more: ["-owner-overview", "dashboard: nothing needs you"])
  }
  func testTheOwnersDashboardWithTheBeaconDown() {
    shootOwner("owner-beacon-down", section: nil, fitCards: false,
               overview: "dashboard: the readers' beacon down", readersMessage: "Couldn’t load the readers’ beacon")
  }
  func testTheOwnersDashboardWithMissingFiguresAndLinks() {
    shootOwner("owner-missing-figures", section: nil, more: ["-owner-overview", "dashboard: missing figures and links"], fitCards: false)
  }
  func testTheOwnersDashboardWithAMissingPublishingTotal() {
    shootOwner("owner-missing-total", section: nil, fitCards: false, overview: "dashboard: missing publishing total")
  }
  func testTheOwnersDashboardBeforeTheNightlyPublishingSave() {
    shootOwner("owner-before-nightly-save", section: nil, fitCards: false, overview: "dashboard: before the nightly publishing save")
  }
  func testTheOwnersDashboardWithAPublishingLoss() {
    shootOwner("owner-publishing-loss", section: nil, fitCards: false, overview: "dashboard: publishing loss",
               readersMessage: "App and web")
  }
  func testTheDailyReportsDelivery() { shootOwner("owner-bell-light", section: nil, bell: true) }
  func testAnOwnersSection() { shootOwner("owner-section-light", section: "Calls and keys") }
  func testAnOwnersSectionInTheDark() { shootOwner("owner-section-dark", section: "Calls and keys", dark: true) }
  func testAnOwnersSectionInTheLargestText() { shootOwner("owner-section-largest", section: "Calls and keys", size: largest) }
  func testTheOwnersReaders() { shootOwner("owner-readers-light", section: "Readers") }
  func testTheOwnersComments() { shootOwner("owner-comments-light", section: "Comments", shows: "owner-comment-filter") }
  func testTheOwnersCommentsInTheDark() { shootOwner("owner-comments-dark", section: "Comments", shows: "owner-comment-filter", dark: true) }
  func testTheOwnersCommentsInTheLargestText() { shootOwner("owner-comments-largest", section: "Comments", shows: "owner-comment-filter", size: largest) }
  func testTheDailyReportsSettings() { shootOwner("owner-report-light", section: "Daily reports", shows: "owner-action") }
  func testSigningIn() { shootSignIn("sign-in-light") }
  func testSigningInInTheDark() { shootSignIn("sign-in-dark", dark: true) }
  func testSigningInInTheLargestText() { shootSignIn("sign-in-largest-light", size: largest) }
  func testTheAccountSignedIn() { shootAccount("account-light") }
  func testTheAccountSignedInInTheDark() { shootAccount("account-dark", dark: true) }
  func testTheAccountSignedInInTheLargestText() { shootAccount("account-largest-light", size: largest) }
  func testTheChat() { shootChat("chat-light") }
  func testTheChatInTheDark() { shootChat("chat-dark", dark: true) }
  func testTheChatInTheLargestText() { shootChat("chat-largest-light", size: largest) }
  /// For Design's parity (Báo sai, 16 Nov), the mock's five states (docs/design/img/chat-report.webp): "Báo sai" under a
  /// finished answer, after its cards; its sheet empty; the mock's reason typed; sending; the answer once reported.
  func testTheReport() { shootReport("chat-report-light") }
  func testTheReportInTheDark() { shootReport("chat-report-dark", dark: true) }
  func testTheReportInTheLargestText() { shootReport("chat-report-largest-light", size: largest) }
  /// For Design's parity (15 Nov): a species card's page and iOS's back to the chat, where it was left; then a long section
  /// opened, its "Thu gọn" in view and measured. v2, light.
  func testTheChatsOpenSectionAndBackFromACardsPage() {
    let app = launch(dark: false, size: nil, ["-fake-accounts", "on", "-reset-fake-server", "-chat-blocks"], look: .v2)
    let tabs = app.tabBars.buttons
    XCTAssertTrue(tabs.firstMatch.waitForExistence(timeout: 10), "no tabs")
    tabs.element(boundBy: tabs.count - 1).tap()
    open(app, "ca neon", "Cá neon")
    let entry = app.scrolledDown(to: app.descendants(matching: .any)["chat-entry"].firstMatch)
    entry.tap()
    let sign = app.descendants(matching: .any)["apple-sign-in"].firstMatch
    XCTAssertTrue(sign.waitForExistence(timeout: 5), "no sign-in")
    sign.tap()
    let chip = app.buttons.matching(identifier: "chat-chip").firstMatch
    XCTAssertTrue(chip.waitForExistence(timeout: 10), "no starters")
    chip.tap()
    XCTAssertTrue(app.descendants(matching: .any)["chat-answer"].firstMatch.waitForExistence(timeout: 60), "no whole answer")
    func shot(_ what: String) {
      settle()
      let a = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
      a.name = "shot-chat-parity-\(what)"
      a.lifetime = .keepAlways
      add(a)
    }
    // As ChatFlowTests' `reveal`: fast drags until it's on screen and clear of the box. A slow scroll stopped short of the
    // section, which sits under the species cards and the comparison (15 Nov 12:32).
    let box = app.descendants(matching: .any)["chat-box"].firstMatch
    func reveal(_ e: XCUIElement) {
      func clear() -> Bool { e.exists && e.isHittable && (!box.exists || e.frame.midY < box.frame.minY - 16) }
      repeatUntil(clear(), times: 12) {
        app.coordinate(withNormalizedOffset: CGVector(dx: 0.02, dy: 0.7))
          .press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.02, dy: 0.4)), withVelocity: .fast,
                 thenHoldForDuration: 0.1)
      }
      XCTAssertTrue(clear(), "\(e) not found, or behind the box")
    }
    // The species card comes first in the answer: its page, and back to the chat.
    let page = app.buttons.matching(identifier: "chat-card-open").firstMatch
    reveal(page)
    shot("01-before-the-page")
    page.tap()
    XCTAssertTrue(app.descendants(matching: .any)["v2-species"].waitForExistence(timeout: 10), "the card's page didn't open")
    app.leavePage()
    XCTAssertTrue(app.descendants(matching: .any)["v2-species"].waitForNonExistence(timeout: 5), "the card's page stayed")
    XCTAssertTrue(page.waitForExistence(timeout: 5), "not back in the chat")
    shot("02-back-in-the-chat")
    // Then the long section, below the comparison: opened, with its "Thu gọn" in view and measured.
    let section = app.descendants(matching: .any)["chat-section"].firstMatch
    reveal(section)
    section.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
    let close = app.buttons["Thu gọn"]
    XCTAssertTrue(close.waitForExistence(timeout: 5), "the section didn't open")
    reveal(close)
    shot("03-section-open")
    let size = XCTAttachment(string: "Thu gọn: \(close.frame.width) × \(close.frame.height) pt at \(close.frame.minX), \(close.frame.minY)")
    size.name = "chat-parity-thu-gon-frame"
    size.lifetime = .keepAlways
    add(size)
    XCTAssertGreaterThanOrEqual(heightOnPixels(close), 44, "Thu gọn under 44 pt")
  }
  func testFishId() { shootFishId("fish-id-light") }
  func testFishIdInTheDark() { shootFishId("fish-id-dark", dark: true) }
  func testAKindOfKit() { shoot("kit-light", "loc", "Lọc", more: ["-equipment"]) }
  func testAKindOfKitInTheDark() { shoot("kit-dark", "loc", "Lọc", dark: true, more: ["-equipment"]) }
  func testTheToolsOnTim() { shootTools("tools-light") }
  func testTheToolsOnTimInTheDark() { shootTools("tools-dark", dark: true) }
  func testTheToolsOnTimInTheLargestText() { shootTools("tools-largest-light", size: largest, screens: 2) }
  func testTheHome() { shootHome("tim-light") }
  func testTheHomeOnANewPhone() { shootHome("tim-new-light", read: false) }
  func testTheHomeInTheDark() { shootHome("tim-dark", dark: true) }
  func testTheHomeInTheLargestText() { shootHome("tim-largest-light", size: largest) }
  func testKitOnTheHomeAndALongList() { shootKit("kit-home-light") }
  func testKitOnTheHomeAndALongListInTheDark() { shootKit("kit-home-dark", dark: true) }
  func testWhatsNew() { shootWhatsNew("whats-new-light") }
  func testWhatsNewInTheDark() { shootWhatsNew("whats-new-dark", dark: true) }
  func testTheTabBarOverText() { shootTabBar("tab-bar-text-light", overText: true) }
  func testTheTabBarOverTextInTheDark() { shootTabBar("tab-bar-text-dark", overText: true, dark: true) }
  func testTheTabBarOverPhotos() { shootTabBar("tab-bar-photos-light", overText: false) }
  func testTheTabBarOverPhotosInTheDark() { shootTabBar("tab-bar-photos-dark", overText: false, dark: true) }
  // v2's glass bar over a page's text, a page from each of the five tabs (the owner's report of 15 Nov).
  func testTheBarOverAPagesTextFromEachTab() { shootBarOverText("bar-text-light") }
  func testTheBarOverAPagesTextFromEachTabInTheDark() { shootBarOverText("bar-text-dark", dark: true) }
  func testV2() { shootV2("v2-light") }
  func testV2InTheDark() { shootV2("v2-dark", dark: true) }
  func testV2InTheLargestText() { shootV2("v2-largest-light", size: largest) }
  func testV2InMalayInTheDarkAtTheLargestText() { shootV2("v2-ms-largest-dark", dark: true, size: largest, lang: ("ms", "ms_MY", "Teroka")) }
  // The big titles, the headers and Khám phá's chips (spec-titles.md, spec-chips.md), for Design's parity.
  func testTheTitles() { shootTitles("titles-light") }
  func testTheTitlesInTheDark() { shootTitles("titles-dark", dark: true) }
  func testTheTitlesInTheLargestText() { shootTitles("titles-largest-light", size: largest) }
  func testTheTitlesInTheLargestTextInTheDark() { shootTitles("titles-largest-dark", dark: true, size: largest) }

  // Three to a page (`-search-page`), so "Xem thêm kết quả" shows on the first screen, as it does under 200 rows.
  func testASearchFindingMoreThanItLists() {
    shootSearch("search-more-light", more: ["-search-page", "3", "-familiar", "6"]) { app in
      app.buttons["kind-fish"].tap()
      return app.staticTexts["more-note"]
    }
  }
  func testAKindASearchFindsNoneOf() { shootSearch("search-none-of-kind-light", typing: "do", then: noneOfPlants) }
  func testAKindASearchFindsNoneOfInTheLargestText() {
    shootSearch("search-none-of-kind-largest-light", size: largest, typing: "do", then: noneOfPlants)
  }

  /// "Cây" picked, then a letter more that finds no plant: there once it says so, with its way back to every kind.
  private func noneOfPlants(_ app: XCUIApplication) -> XCUIElement {
    app.buttons["kind-plant"].tap()
    app.searchFields.firstMatch.typeText("n\n")
    return app.buttons["see-all"]
  }

  private let largest = "UICTContentSizeCategoryAccessibilityXXXL"

  /// Bể của tôi empty (signed out: the hint that opens the Tài khoản sheet), then with a tank: the list, to its end.
  func testTheTanksList() {
    let app = XCUIApplication()
    app.launchArguments = ["-AppleLanguages", "(vi)", "-AppleLocale", "vi_VN", "-reset-defaults", "-fixed-handbook", "-fake-accounts", "on",
                           "-reset-fake-server"]
    app.launchForFlow(.v2)
    app.openTab("Bể của tôi")
    let first = app.buttons["add-first"]
    XCTAssertTrue(first.waitForExistence(timeout: 5), "no tanks tab")
    XCTAssertTrue(app.buttons["sign-in-hint"].waitForExistence(timeout: 10), "no hint to sign in on the empty tab")
    // Empty first: no tanks, signed out.
    settle()
    let empty = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
    empty.name = "shot-tanks-empty-light-01"
    empty.lifetime = .keepAlways
    add(empty)
    first.tap()
    let field = app.textFields["name"]
    XCTAssertTrue(field.waitForExistence(timeout: 5), "no tank form")
    field.tap()
    field.typeText("Bể 60")
    app.buttons["save"].tap()
    XCTAssertTrue(app.buttons["tank"].firstMatch.waitForExistence(timeout: 5), "the tank isn't listed")
    app.swipeUp()
    settle()
    let a = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
    a.name = "shot-tanks-light-01"
    a.lifetime = .keepAlways
    add(a)
  }

  @MainActor func testTheTankRows() { shootTankRows("tanks-rows-light") }
  @MainActor func testTheTankRowsInTheDark() { shootTankRows("tanks-rows-dark", dark: true) }
  @MainActor func testTheTankRowsInTheLargestText() { shootTankRows("tanks-rows-largest", size: largest) }
  @MainActor func testTheTankRowsInTheDarkAtTheLargestText() { shootTankRows("tanks-rows-dark-largest", dark: true, size: largest) }
  @MainActor func testTheTankRowsSignedOut() { shootTankRows("tanks-rows-signed-out", signedOut: true) }

  @MainActor func testTheTankRowsWithUnknownFishQuantities() { shootQuantities("tank-fish-quantities", fish: true) }
  @MainActor func testTheTankRowsWithUnknownFishQuantitiesAtAX5() { shootQuantities("tank-fish-quantities-ax5", fish: true, size: largest) }
  @MainActor func testTheTankRowsWithUnknownShrimpAndSnailQuantities() { shootQuantities("tank-other-quantities", fish: false) }
  @MainActor func testTheTankRowsWithUnknownShrimpAndSnailQuantitiesAtAX5() { shootQuantities("tank-other-quantities-ax5", fish: false, size: largest) }

  @MainActor func testTheTankRowWithRepeatedPlantNames() {
    let app = launch(dark: false, ["-seed-tanks", "plant-match"], look: .v2)
    app.openTab("Bể của tôi")
    let row = app.buttons.matching(identifier: "tank").firstMatch
    let count = NSPredicate(format: "label CONTAINS %@", "3 loại cây")
    XCTAssertEqual(XCTWaiter.wait(for: [XCTNSPredicateExpectation(predicate: count, object: row)], timeout: 8), .completed, row.label)
    settle()
    snap("tank-repeated-plant-names")
  }

  @MainActor func testTheTankRowWithAnUncountedSeaSlug() {
    let app = launch(dark: false, ["-seed-tanks", "substrate-without-size", "-tank-sea-slug"], look: .v2)
    app.openTab("Bể của tôi")
    let row = app.buttons.matching(identifier: "tank").firstMatch
    XCTAssertTrue(row.waitForExistence(timeout: 5))
    row.tap()
    let slug = app.buttons.matching(identifier: "life")
      .matching(NSPredicate(format: "label CONTAINS %@", "Sên biển cừu lá")).firstMatch
    XCTAssertTrue(slug.waitForExistence(timeout: 5), "the handbook entry with a blank order must be loaded")
    app.navigationBars.buttons.firstMatch.tap()
    XCTAssertTrue(row.waitForExistence(timeout: 5))
    XCTAssertTrue(row.label.hasSuffix("Chưa ghi số lượng"), row.label)
  }

  @MainActor func testTheTankRowWithSandAndNoDimensions() {
    let app = launch(dark: false, ["-seed-tanks", "substrate-without-size", "-tank-sea-slug"], look: .v2)
    app.openTab("Bể của tôi")
    let rows = app.buttons.matching(identifier: "tank")
    let sand = rows.matching(NSPredicate(format: "label BEGINSWITH %@", "Bể sên")).firstMatch
    let empty = rows.matching(NSPredicate(format: "label BEGINSWITH %@", "Bể trống")).firstMatch
    XCTAssertTrue(sand.waitForExistence(timeout: 5))
    XCTAssertTrue(empty.waitForExistence(timeout: 5))
    XCTAssertEqual(sand.value as? String, "Cát")
    settle()
    snap("tank-sand-without-dimensions")
    XCTAssertTrue(hasSandBand(sand.screenshot().image), "sand must show in the fallback tank drawing")
    XCTAssertFalse(hasSandBand(empty.screenshot().image), "the tank with no substrate has no band")
  }

  @MainActor func testTheTankRowShowsAnUnknownSubstrateInItsFacts() {
    let app = launch(dark: false, ["-seed-tanks", "row-compatibility"], look: .v2)
    app.openTab("Bể của tôi")
    let row = app.buttons["tank"].firstMatch
    XCTAssertTrue(row.waitForExistence(timeout: 5))
    snap("tank-unknown-substrate")
    XCTAssertTrue(row.label.contains("64,8 lít · akadama"), row.label)
    // VoiceOver reads the label, then the value: the name is in them once.
    let spoken = [row.label, row.value as? String ?? ""].joined(separator: " | ")
    XCTAssertEqual(spoken.components(separatedBy: "akadama").count - 1, 1, spoken)
  }

  private func hasSandBand(_ image: UIImage) -> Bool {
    let width = 128, height = 32
    var pixels = [UInt8](repeating: 0, count: width * height * 4)
    guard let cg = image.cgImage, let srgb = CGColorSpace(name: CGColorSpace.sRGB),
          let ctx = CGContext(data: &pixels, width: width, height: height, bitsPerComponent: 8,
                              bytesPerRow: width * 4, space: srgb,
                              bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return false }
    ctx.draw(cg, in: CGRect(x: 0, y: 0, width: width, height: height))
    var sandPixels = 0
    for i in stride(from: 0, to: pixels.count, by: 4) {
      if (190...216).contains(pixels[i]), (168...194).contains(pixels[i + 1]), (115...145).contains(pixels[i + 2]) {
        sandPixels += 1
      }
    }
    return sandPixels >= 12
  }

  @MainActor private func shootQuantities(_ name: String, fish: Bool, size: String? = nil) {
    let app = launch(dark: false, size: size, ["-seed-tanks", fish ? "fish-quantities" : "other-quantities"], look: .v2)
    app.openTab("Bể của tôi")
    let rows = app.buttons.matching(identifier: "tank")
    let expected = fish ? [
      ("Bể cá neon", "Ít nhất 2 con · còn cá chưa ghi số lượng", "mixed"),
      ("Bể cá đĩa", "Chưa ghi số lượng cá", "unknown")
    ] : [
      ("Bể tép", "Ít nhất 2 con · chưa ghi đủ số lượng", "mixed"),
      ("Bể ốc", "Chưa ghi số lượng", "unknown")
    ]
    for (tank, message, state) in expected {
      let row = rows.matching(NSPredicate(format: "label CONTAINS %@", tank)).firstMatch
      let bar = app.tabBars.firstMatch
      let bottom = bar.frame.minY - 24
      let start = app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.75))
      repeatUntil(row.exists && row.frame.maxY <= bottom, times: 8) {
        start.press(forDuration: 0.1, thenDragTo: start.withOffset(CGVector(dx: 0, dy: -110)), withVelocity: .slow,
                    thenHoldForDuration: 0.2)
      }
      XCTAssertTrue(row.isHittable)
      let wording = NSPredicate(format: "label ENDSWITH %@", message)
      XCTAssertEqual(XCTWaiter.wait(for: [XCTNSPredicateExpectation(predicate: wording, object: row)], timeout: 8), .completed, row.label)
      XCTAssertLessThanOrEqual(row.frame.maxY, bottom, "the fish quantity is under the tab bar")
      let titleBar = app.navigationBars.firstMatch
      if titleBar.exists {
        XCTAssertGreaterThanOrEqual(row.frame.minY, titleBar.frame.maxY, "the fish quantity is under the title bar")
      }
      settle()
      snap("\(name)-\(state)")
    }
  }

  @MainActor private func shootTankRows(_ name: String, dark: Bool = false, size: String? = nil, signedOut: Bool = false) {
    let seed = signedOut ? "rows-signed-out" : "rows"
    let app = launch(dark: dark, size: size, ["-seed-tanks", seed, "-fake-accounts", "on", "-reset-fake-server"], look: .v2)
    if !signedOut {
      app.openAccount()
      app.signInWithStandInApple()
    }
    app.openTab("Bể của tôi")
    let clash = app.buttons.matching(identifier: "tank")
      .matching(NSPredicate(format: "label CONTAINS %@", "Không nên nuôi chung · quá tải 188%")).firstMatch
    XCTAssertTrue(clash.waitForExistence(timeout: 10), "the tank's warning is missing")
    if signedOut { XCTAssertTrue(app.buttons["keep-online-hint"].waitForExistence(timeout: 10)) }
    else if size == nil { XCTAssertFalse(app.buttons["keep-online-hint"].exists) }
    if size != nil {
      capture(app, name, dark: dark, large: true, screens: 1)
      // Place the warning between the bars, away from the fades at their edges.
      let bottom = app.tabBars.firstMatch.frame.minY - 24
      let start = app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.75))
      repeatUntil(clash.exists && clash.frame.maxY <= bottom, times: 8) {
        start.press(forDuration: 0.1, thenDragTo: start.withOffset(CGVector(dx: 0, dy: -110)), withVelocity: .slow,
                    thenHoldForDuration: 0.2)
      }
      XCTAssertLessThanOrEqual(clash.frame.maxY, bottom, "the warning is still under the tab bar")
      capture(app, name + "-warning", dark: dark, large: true, screens: 1)
    } else {
      capture(app, name, dark: dark, screens: 5)
    }
  }

  /// The Tài khoản sheet on a new phone, signed out, with each way to sign in the stand-in server offers, screen by
  /// screen to its end (the app's settings, the site's pages about itself).
  private func shootSignIn(_ name: String, dark: Bool = false, size: String? = nil) {
    let app = launch(dark: dark, size: size, ["-fake-accounts", "on", "-reset-fake-server"])
    app.openAccount()
    XCTAssertTrue(app.descendants(matching: .any)["apple-sign-in"].waitForExistence(timeout: 5), "no sign-in")
    capture(app, name, dark: dark, large: size != nil, screens: size == nil ? 6 : 10)
  }

  /// The Tài khoản sheet signed in, as the owner (the dashboard's row too), screen by screen to its end (signing out,
  /// deleting the account, the version).
  private func shootAccount(_ name: String, dark: Bool = false, size: String? = nil) {
    let app = launch(dark: dark, size: size, XCUIApplication.standInOwner)
    app.openAccount()
    // Signed in, back at the sheet's top: at the largest text the button is a few screens down.
    app.scrollToAndTap("apple-sign-in")
    let top = app.staticTexts["account-status"], owner = app.descendants(matching: .any)["owner-dashboard"].firstMatch
    repeatUntil(top.exists && top.isHittable, times: 12) { app.swipeDown() }
    XCTAssertTrue(top.waitForExistence(timeout: 10), "not signed in")
    // At the largest text the dashboard's row is screens under the account's: down to it, and back up.
    repeatUntil(owner.exists, times: 6) { app.swipeUp() }
    XCTAssertTrue(owner.waitForExistence(timeout: 10), "not the owner's account")
    // Back to the sheet's top, its first line under the bar (and the avatar, above it at the largest text): short slow
    // drags, held before letting go, so none flings or pulls the sheet away.
    let first = app.staticTexts["Đã đăng nhập"], bar = app.navigationBars.firstMatch
    let middle = app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.4))
    let clear: CGFloat = size == nil ? 0 : 70
    repeatUntil(first.exists && first.frame.minY > bar.frame.maxY + clear, times: 20) {
      middle.press(forDuration: 0.1, thenDragTo: middle.withOffset(CGVector(dx: 0, dy: 160)), withVelocity: .slow, thenHoldForDuration: 0.2)
    }
    XCTAssertGreaterThan(first.frame.minY, bar.frame.maxY + clear, "not at the sheet's top")
    capture(app, name, dark: dark, large: size != nil, screens: size == nil ? 6 : 12)
  }

  /// The tab bar with what scrolls under it, screen by screen: a fish's long text, or Tìm's photos. The site's own pages and
  /// photos, read from the network: the stand-ins are a dim gradient, which hides what a bright photo does to the bar.
  private func shootTabBar(_ name: String, overText: Bool, dark: Bool = false) {
    let app = XCUIApplication()
    app.launchArguments = ["-AppleLanguages", "(vi)", "-AppleLocale", "vi_VN", "-reset-defaults"] + (dark ? ["-dark"] : [])
    app.launchForFlow(.old)
    let field = app.searchFields.firstMatch
    XCTAssertTrue(field.waitForExistence(timeout: 30), "no home")
    XCTAssertTrue(app.descendants(matching: .any).matching(identifier: "item").firstMatch.waitForExistence(timeout: 30), "the handbook didn't come")
    if overText {
      field.tap()
      field.typeText("ca neon")
      let row = app.descendants(matching: .any).matching(identifier: "item").matching(NSPredicate(format: "label BEGINSWITH 'Cá neon'")).firstMatch
      XCTAssertTrue(row.waitForExistence(timeout: 30), "no Cá neon")
      row.tap()
      XCTAssertTrue(app.descendants(matching: .any)["native-page"].waitForExistence(timeout: 30), "not drawn by the app")
    }
    // Time for the photos to come.
    let until = Date().addingTimeInterval(5)
    while Date() < until { RunLoop.current.run(until: Date().addingTimeInterval(0.1)) }
    capture(app, name, dark: dark, large: true, screens: 6)
  }

  /// v2's glass tab bar over a page's text (the owner's report of 15 Nov: the fiddler crab's page, opened from Tìm, had its
  /// summary under the bar, bent by the glass): a page opened from each of the five tabs, each scrolled until its text
  /// reaches the bar. Hôm nay's own feed (a post has no tab bar), Khám phá's first guide, Bể của tôi's tank, the Đèn tab itself, and the
  /// neon's page from a search. A shot where a page didn't open shows where it stopped, for the shots to say so.
  private func shootBarOverText(_ name: String, dark: Bool = false) {
    let app = launch(dark: dark, size: nil, ["-seed-tanks", "life"], look: .v2)
    var n = 0
    func shot(_ tab: String) {
      // Up most of a screen twice, slowly: the page's text under the bar, not flung past it.
      for _ in 0..<2 {
        app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.8))
          .press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.3)), withVelocity: .slow,
                 thenHoldForDuration: 0.3)
      }
      n += 1
      settle()
      let a = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
      a.name = String(format: "shot-%@-%02d-%@", name, n, tab)
      a.lifetime = .keepAlways
      add(a)
    }
    let page = app.descendants(matching: .any)["v2-species"]
    // Hôm nay's own feed: a post has no tab bar (spec-post-push.md).
    _ = app.buttons["v2-fish-of-the-day"].waitForExistence(timeout: 10)
    shot("hom-nay")
    app.openTab("Khám phá")
    let guide = app.buttons.matching(NSPredicate(format: "label CONTAINS %@", "Nuôi cá neon trong bể nhỏ")).firstMatch
    if app.scrolledDown(to: guide).exists { guide.tap() }
    shot("kham-pha")
    app.openTab("Bể của tôi")
    let tank = app.buttons.matching(NSPredicate(format: "label CONTAINS %@", "Bể cá neon")).firstMatch
    if tank.waitForExistence(timeout: 5) { tank.tap() }
    shot("be-cua-toi")
    app.openTab("Đèn")
    shot("den")
    // Tìm kiếm, the search tab: the last.
    let tabs = app.tabBars.buttons
    tabs.element(boundBy: tabs.count - 1).tap()
    let field = app.searchFields.firstMatch
    if field.waitForExistence(timeout: 5) {
      field.tap()
      field.typeText("ca neon")
      let row = app.descendants(matching: .any).matching(identifier: "item").firstMatch
      if row.waitForExistence(timeout: 5) {
        row.tap()
        _ = page.waitForExistence(timeout: 5)
      }
    }
    shot("tim-kiem")
  }

  /// What's new (`-whats-new`): its row at the end of the Tìm home, then the list it opens.
  private func shootWhatsNew(_ name: String, dark: Bool = false) {
    let app = XCUIApplication()
    app.launchArguments = ["-AppleLanguages", "(vi)", "-AppleLocale", "vi_VN", "-reset-defaults", "-fixed-handbook", "-fixed-pictures", "-whats-new"] + (dark ? ["-dark"] : [])
    app.launchForFlow(.old)
    let row = app.descendants(matching: .any)["all-latest"]
    XCTAssertTrue(app.searchFields.firstMatch.waitForExistence(timeout: 5), "no home")
    repeatUntil(row.exists && row.isHittable, times: 8) { app.swipeUp() }
    XCTAssertTrue(row.exists, "no row for what's new")
    for n in 1...2 {
      if n == 2 {
        row.tap()
        XCTAssertTrue(app.descendants(matching: .any)["latest"].firstMatch.waitForExistence(timeout: 5), "the list didn't open")
      }
      settle()
      let a = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
      a.name = String(format: "shot-%@-%02d", name, n)
      a.lifetime = .keepAlways
      add(a)
    }
  }

  /// v2 (V2Root), the app's look: Hôm nay's first screen, its fish of the day's page, Hôm nay's next screen, and Khám
  /// phá's first. `lang`: the app's language, its locale and its name for Khám phá (the fixed handbook's pages stay
  /// Vietnamese).
  private func shootV2(_ name: String, dark: Bool = false, size: String? = nil,
                       lang: (code: String, locale: String, khamPha: String) = ("vi", "vi_VN", "Khám phá")) {
    let app = XCUIApplication()
    app.launchArguments = ["-AppleLanguages", "(\(lang.code))", "-AppleLocale", lang.locale, "-reset-defaults", "-fixed-handbook",
                           "-fixed-pictures"] + (dark ? ["-dark"] : []) + (size.map { ["-UIPreferredContentSizeCategoryName", $0] } ?? [])
    app.launchForFlow(.v2)
    let fish = app.buttons["v2-fish-of-the-day"]
    XCTAssertTrue(fish.waitForExistence(timeout: 10), "no fish of the day on Hôm nay")
    var n = 0
    func shot() {
      n += 1
      settle()
      let a = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
      a.name = String(format: "shot-%@-%02d", name, n)
      a.lifetime = .keepAlways
      add(a)
    }
    shot()
    fish.tap()
    XCTAssertTrue(app.descendants(matching: .any)["v2-species"].waitForExistence(timeout: 5), "the fish's page didn't open")
    shot()
    app.leavePage()
    XCTAssertTrue(fish.waitForExistence(timeout: 5), "not back on Hôm nay")
    app.swipeUp()
    shot()
    app.openTab(lang.khamPha)
    // Its title is the page's own, with no bar over it (spec-titles.md).
    XCTAssertTrue(app.scrollViews.staticTexts[lang.khamPha].firstMatch.waitForExistence(timeout: 5), "no Khám phá")
    shot()
  }

  /// Every tab at rest and scrolled, Khám phá's chips, and two groups' pages, each at rest and scrolled. On the site's own
  /// index where the runner's `SHOT_INDEX` names its file (`TEST_RUNNER_SHOT_INDEX`): Ali's and Cá chuột's pages, as
  /// Design asked; else the fixed one's Tetra and Cá nhỏ.
  private func shootTitles(_ name: String, dark: Bool = false, size: String? = nil) {
    let live = ProcessInfo.processInfo.environment["SHOT_INDEX"]
    let app = XCUIApplication()
    app.launchArguments = ["-AppleLanguages", "(vi)", "-AppleLocale", "vi_VN", "-reset-defaults"]
      + (live.map { ["-index-file", $0] } ?? ["-fixed-handbook", "-fixed-pictures"])
      + (dark ? ["-dark"] : []) + (size.map { ["-UIPreferredContentSizeCategoryName", $0] } ?? [])
    app.launchForFlow(.v2)
    var n = 0
    func shot() {
      n += 1
      settle()
      let a = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
      a.name = String(format: "shot-%@-%02d", name, n)
      a.lifetime = .keepAlways
      add(a)
    }
    func atRestAndScrolled() {
      shot()
      app.swipeUp()
      shot()
      app.swipeDown()
      app.swipeDown()
    }
    XCTAssertTrue(app.buttons["v2-fish-of-the-day"].waitForExistence(timeout: 10), "no Hôm nay")
    atRestAndScrolled()
    app.openTab("Khám phá")
    let chips = app.buttons.matching(identifier: "v2-chip")
    XCTAssertTrue(chips.firstMatch.waitForExistence(timeout: 10), "no chips on Khám phá")
    atRestAndScrolled()
    for group in live == nil ? ["Tetra", "Cá nhỏ"] : ["Ali", "Cá chuột"] {
      guard let chip = chipInView(app, group) else { XCTFail("no \(group) chip"); continue }
      chip.tap()
      XCTAssertTrue(app.descendants(matching: .any)["v2-chip-page"].waitForExistence(timeout: 5), "\(group)'s page didn't open")
      atRestAndScrolled()
      app.leavePage()
    }
    // The search tab last: on iOS 26.5 (CI's) its field takes the tab bar's place, and the other tabs aren't buttons there.
    for tab in ["Bể của tôi", "Đèn", "Tìm kiếm"] {
      app.openTab(tab)
      atRestAndScrolled()
    }
  }

  /// Khám phá's chip for `group`, its row dragged until the chip is whole on screen, by as much as it lies past the edge
  /// (at the largest text the live row is about 6,000 points long, and Cá chuột its 16th). Whole before it's asked
  /// whether it can be tapped: asked of a chip off the screen, XCUITest fails the test.
  private func chipInView(_ app: XCUIApplication, _ group: String) -> XCUIElement? {
    let chips = app.buttons.matching(identifier: "v2-chip")
    let chip = chips.matching(NSPredicate(format: "label BEGINSWITH %@", group + ",")).firstMatch
    guard chip.waitForExistence(timeout: 5) else { return nil }
    let w = app.frame.width, y = chips.firstMatch.frame.midY, o = app.coordinate(withNormalizedOffset: .zero)
    for _ in 0..<30 {
      let f = chip.frame
      if f.minX >= 0 && f.maxX <= w { return chip.isHittable ? chip : nil }
      let dx = f.maxX > w ? -min(f.maxX - w + 24, w * 0.7) : min(24 - f.minX, w * 0.7)
      let x = dx < 0 ? w * 0.85 : w * 0.15
      o.withOffset(CGVector(dx: x, dy: y))
        .press(forDuration: 0.05, thenDragTo: o.withOffset(CGVector(dx: x + dx, dy: y)), withVelocity: .slow, thenHoldForDuration: 0.2)
    }
    return nil
  }

  /// Tìm's first screen: its tools, fish ID's card leading them, then their tiles (at the largest text, the next screen
  /// too).
  private func shootTools(_ name: String, dark: Bool = false, size: String? = nil, screens: Int = 1) {
    let app = launch(dark: dark, size: size)
    XCTAssertTrue(app.buttons["tool-fish-id"].waitForExistence(timeout: 5), "no tools")
    XCTAssertTrue(app.buttons.matching(identifier: "tool-tile").firstMatch.waitForExistence(timeout: 5), "no tiles")
    for n in 1...screens {
      if n > 1 { app.swipeUp() }
      settle()
      let a = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
      a.name = String(format: "shot-%@-%02d", name, n)
      a.lifetime = .keepAlways
      add(a)
    }
  }

  /// Tìm before a search, top to bottom, with every shelf (nine video series, a kind of kit, what's new): after a page is
  /// read and saved ("Đọc tiếp"), or on a new phone (`read` false).
  private func shootHome(_ name: String, dark: Bool = false, size: String? = nil, read: Bool = true) {
    let app = launch(dark: dark, size: size, ["-equipment", "-whats-new", "-series", "9"])
    XCTAssertTrue(app.buttons["tool-fish-id"].waitForExistence(timeout: 5), "no home")
    if read {
      let field = app.searchFields.firstMatch
      field.tap()
      field.typeText("nuoi ca neon")
      let guide = app.descendants(matching: .any).matching(identifier: "item").matching(NSPredicate(format: "label BEGINSWITH 'Nuôi cá neon'")).firstMatch
      XCTAssertTrue(guide.waitForExistence(timeout: 5), "the guide not found")
      guide.tap()
      let save = app.buttons["save-for-later"]
      XCTAssertTrue(save.waitForExistence(timeout: 5), "the guide didn't open")
      save.tap()
      app.navigationBars.buttons.element(boundBy: 0).tap()
      let close = app.buttons.matching(NSPredicate(format: "label IN {'Đóng', 'Hủy'}")).firstMatch
      XCTAssertTrue(close.waitForExistence(timeout: 5), "no way out of the search")
      close.tap()
      // Under the tools (at the largest text, screens down), then back to the top for the shots.
      let saved = app.descendants(matching: .any)["all-saved"].firstMatch
      XCTAssertTrue(saved.waitForExistence(timeout: 2) || app.scrolledDown(to: saved).exists, "nothing read and saved")
      let top = app.buttons["tool-fish-id"]
      repeatUntil(top.exists && top.isHittable, times: 8) { app.swipeDown() }
      app.swipeDown()
    }
    capture(app, name, dark: dark, large: size != nil, screens: size == nil ? 6 : 16)
  }

  /// The home's section for kit, then a long list's whole list: screens a kind of kit's own shots don't reach.
  private func shootKit(_ name: String, dark: Bool = false) {
    let app = launch(dark: dark, size: nil, ["-equipment"])
    let row = app.buttons.matching(identifier: "kit").matching(NSPredicate(format: "label BEGINSWITH %@", "Lọc")).firstMatch
    XCTAssertTrue(app.searchFields.firstMatch.waitForExistence(timeout: 5), "no home")
    repeatUntil(row.exists && row.isHittable, times: 8) { app.swipeUp() }
    XCTAssertTrue(row.exists, "no kit on the home")
    for n in 1...2 {
      if n == 2 {
        row.tap()
        XCTAssertTrue(app.descendants(matching: .any)["native-page"].waitForExistence(timeout: 5), "not drawn by the app")
        let all = app.descendants(matching: .any)["pages-all"]
        repeatUntil(all.exists && all.isHittable, times: 12) { app.swipeUp() }
        all.tap()
        XCTAssertTrue(app.navigationBars["Loài cá cần lọc"].waitForExistence(timeout: 5), "the list didn't open")
      }
      settle()
      let a = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
      a.name = String(format: "shot-%@-%02d", name, n)
      a.lifetime = .keepAlways
      add(a)
    }
  }

  /// The app's icon picker (`-app-icons` opens it until its Tài khoản row is in): its top, and a screen further down.
  private func shootIcons(_ name: String, dark: Bool = false) {
    let app = XCUIApplication()
    app.launchArguments = ["-AppleLanguages", "(vi)", "-AppleLocale", "vi_VN", "-reset-defaults", "-app-icons"] + (dark ? ["-dark"] : [])
    app.launchForFlow(.old)
    XCTAssertTrue(app.buttons["app-icon-default"].waitForExistence(timeout: 10), "the picker didn't open")
    for n in 1...2 {
      settle()
      let a = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
      a.name = String(format: "shot-%@-%02d", name, n)
      a.lifetime = .keepAlways
      add(a)
      app.swipeUp(velocity: .slow)
    }
  }

  func testAVideoPlaying() {
    shoot("video-playing", "han che reu", "Cách hạn chế rêu hại") { app in
      app.buttons["Phát video: Hạn chế rêu hại"].tap()
      XCTAssertTrue(app.webViews.staticTexts["play"].waitForExistence(timeout: 15), "no player")
    }
  }

  /// The page found by `query`, each screen of it, scrolled most of a screen at a time without a fling, to its end;
  /// `then`, what's done on it first.
  private func shoot(_ name: String, _ query: String, _ row: String, dark: Bool = false, large: Bool = false, screens: Int = 12, more: [String] = [],
                     then: (XCUIApplication) -> Void = { _ in }) {
    let app = launch(dark: dark, size: large ? "UICTContentSizeCategoryAccessibilityL" : nil, more)
    open(app, query, row)
    XCTAssertTrue(app.descendants(matching: .any)["native-page"].waitForExistence(timeout: 5), "\(row) isn't drawn by the app")
    then(app)
    capture(app, name, dark: dark, large: large, screens: screens)
  }

  private func shootTodayCard(_ name: String, today: String, dark: Bool) {
    let app = launch(dark: dark, size: nil, ["-today-cards", "-today", today], look: .v2)
    let id = today == "2026-12-15" ? "v2-today-card-event" : "v2-today-card-trivia"
    let card = app.scrolledDown(to: app.buttons[id].firstMatch)
    XCTAssertTrue(card.waitForExistence(timeout: 5), "\(name): card missing")
    let tabBar = app.tabBars.firstMatch
    if tabBar.exists && tabBar.isHittable {
      let limit = tabBar.frame.minY - 16
      let start = app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.72))
      repeatUntil(card.frame.midY < limit, times: 6) {
        start.press(forDuration: 0.08, thenDragTo: start.withOffset(CGVector(dx: 0, dy: -110)), withVelocity: .slow,
                    thenHoldForDuration: 0.15)
      }
    }
    card.tap()
    XCTAssertTrue(app.descendants(matching: .any)["v2-today-card-post"].waitForExistence(timeout: 5), "\(name): post missing")
    capture(app, name, dark: dark, screens: 4)
  }

  /// The fish-ID screen, signed in on the stand-in server, with the stand-in's guesses for a photo as if picked.
  private func shootFishId(_ name: String, dark: Bool = false) {
    let app = launch(dark: dark, size: nil, ["-fake-accounts", "on", "-reset-fake-server", "-picked-photo"])
    open(app, "nhan dien", "Đây là cá gì?")
    let sign = app.descendants(matching: .any)["apple-sign-in"].firstMatch
    XCTAssertTrue(sign.waitForExistence(timeout: 5), "no sign-in")
    sign.tap()
    let send = app.descendants(matching: .any)["fish-id-send"].firstMatch
    XCTAssertTrue(send.waitForExistence(timeout: 10), "no tool")
    repeatUntil(send.isHittable, times: 6) { app.swipeUp() }
    send.tap()
    XCTAssertTrue(app.descendants(matching: .any)["fish-id-guess"].firstMatch.waitForExistence(timeout: 10), "no guesses")
    // From the top: the screen scrolls to the guesses when they come.
    for _ in 0..<4 { app.swipeDown() }
    capture(app, name, dark: dark, large: false, screens: 8)
  }

  private func tapChatFromPage(_ app: XCUIApplication) -> Bool {
    let entry = app.descendants(matching: .any)["chat-entry"].firstMatch
    // At the largest text size, XCUITest can call the tall button hittable while the tab bar covers its midpoint.
    let bar = app.tabBars.firstMatch
    func clear() -> Bool {
      entry.exists && entry.isHittable &&
        entry.frame.midY < (bar.exists ? bar.frame.minY : app.windows.firstMatch.frame.maxY) - 8
    }
    repeatUntil(clear(), times: 12) { app.swipeUp() }
    guard clear() else {
      XCTFail("chat entry did not scroll clear of the tab bar")
      return false
    }
    entry.tap()
    return true
  }

  /// The neon's chat: empty with its starters, the wait with its steps, then a whole answer with one of each kind of block,
  /// from its top.
  private func shootChat(_ name: String, dark: Bool = false, size: String? = nil) {
    let app = launch(dark: dark, size: size, ["-fake-accounts", "on", "-reset-fake-server", "-chat-slow", "-chat-blocks"])
    open(app, "ca neon", "Cá neon")
    guard tapChatFromPage(app) else { return }
    let sign = app.descendants(matching: .any)["apple-sign-in"].firstMatch
    XCTAssertTrue(sign.waitForExistence(timeout: 5), "no sign-in")
    sign.tap()
    let chip = app.buttons.matching(identifier: "chat-chip").firstMatch
    XCTAssertTrue(chip.waitForExistence(timeout: 10), "no starters")
    capture(app, name + "-empty", dark: dark, large: true, screens: 1)
    chip.tap()
    XCTAssertTrue(app.descendants(matching: .any)["chat-step"].firstMatch.waitForExistence(timeout: 10), "no wait")
    capture(app, name + "-wait", dark: dark, large: true, screens: 1)
    XCTAssertTrue(app.descendants(matching: .any)["chat-answer"].firstMatch.waitForExistence(timeout: 60), "no whole answer")
    // Its blocks too: they come after the text.
    let tool = app.buttons.matching(identifier: "chat-tool").element(boundBy: 1)
    XCTAssertTrue(tool.waitForExistence(timeout: 30), "no blocks")
    for _ in 0..<4 { app.swipeDown() }
    capture(app, name + "-answer", dark: dark, large: size != nil, screens: size == nil ? 16 : 20)
  }

  private func shootReport(_ name: String, dark: Bool = false, size: String? = nil) {
    // `-chat-report-slow`: the fake server holds a report 6 s, so "Đang gửi…" can be shot.
    let app = launch(dark: dark, size: size, ["-fake-accounts", "on", "-reset-fake-server", "-chat-blocks", "-chat-report-slow"])
    open(app, "ca neon", "Cá neon")
    guard tapChatFromPage(app) else { return }
    let sign = app.descendants(matching: .any)["apple-sign-in"].firstMatch
    XCTAssertTrue(sign.waitForExistence(timeout: 5), "no sign-in")
    sign.tap()
    let chip = app.buttons.matching(identifier: "chat-chip").firstMatch
    XCTAssertTrue(chip.waitForExistence(timeout: 10), "no starters")
    chip.tap()
    let report = app.buttons["chat-report"]
    XCTAssertTrue(report.waitForExistence(timeout: 60), "no Báo sai under the answer")
    // As the chat's flows: fast drags until it's on screen and clear of the box.
    let box = app.descendants(matching: .any)["chat-box"].firstMatch
    func clear() -> Bool { report.exists && report.isHittable && (!box.exists || report.frame.midY < box.frame.minY - 16) }
    repeatUntil(clear(), times: 20) {
      app.coordinate(withNormalizedOffset: CGVector(dx: 0.02, dy: 0.7))
        .press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.02, dy: 0.4)), withVelocity: .fast,
               thenHoldForDuration: 0.1)
    }
    XCTAssertTrue(clear(), "Báo sai behind the box")
    still(name + "-under", dark: dark)
    report.tap()
    let reason = app.descendants(matching: .any)["chat-report-reason"].firstMatch
    XCTAssertTrue(reason.waitForExistence(timeout: 5), "no sheet")
    still(name + "-sheet", dark: dark)
    reason.tap()
    reason.typeText("Bể 60 cm là 54 lít, không phải 60 lít")
    still(name + "-typed", dark: dark)
    let send = app.buttons["chat-report-send"]
    send.tap()
    let sending = XCTNSPredicateExpectation(predicate: NSPredicate(format: "label == %@", "Đang gửi…"), object: send)
    XCTAssertEqual(XCTWaiter().wait(for: [sending], timeout: 2), .completed, "no Đang gửi…: \(send.label)")
    still(name + "-sending", dark: dark)
    // Still sending once shot: a late shot of "Đã báo" would pass as this one.
    XCTAssertEqual(send.label, "Đang gửi…", "the sending shot came too late")
    XCTAssertTrue(app.descendants(matching: .any)["chat-reported"].firstMatch.waitForExistence(timeout: 8), "not reported")
    still(name + "-sent", dark: dark)
  }

  /// One screen as it is, not scrolled after (`capture` drags after each shot, which would move the sheet, type on the
  /// keyboard or scroll the answer before the next tap), in the appearance asked for.
  private func still(_ name: String, dark: Bool) {
    settle()
    let shot = XCUIScreen.main.screenshot()
    XCTAssertEqual(lightness(shot.image) < 0.5, dark, "\(name) isn't \(dark ? "dark" : "light"): \(lightness(shot.image))")
    let a = XCTAttachment(screenshot: shot)
    a.name = "shot-\(name)-01"
    a.lifetime = .keepAlways
    add(a)
  }

  /// The handbook's row for `row`, found by `query`, opened.
  private func open(_ app: XCUIApplication, _ query: String, _ row: String) {
    let field = app.searchFields.firstMatch
    XCTAssertTrue(field.waitForExistence(timeout: 5), "no search field")
    field.tap()
    field.typeText(query)
    let item = app.descendants(matching: .any).matching(identifier: "item").matching(NSPredicate(format: "label BEGINSWITH %@", row)).firstMatch
    XCTAssertTrue(item.waitForExistence(timeout: 5), "no \(row)")
    item.tap()
  }

  /// The owner's dashboard, signed in as its owner on the stand-in server: the overview, or one of its sections.
  /// `shows`: what the section has once it's loaded.
  private func shootOwner(_ name: String, section: String?, shows: String = "owner-chart", dark: Bool = false, size: String? = nil,
                          more: [String] = [], bell: Bool = false, needs: Bool = false, screens: Int? = nil,
                          fitCards: Bool = true, overview: String? = nil, readersMessage: String? = nil) {
    let environment = overview.map { ["AQ_OWNER_OVERVIEW": $0] } ?? [:]
    let app = launch(dark: dark, size: size, XCUIApplication.standInOwner + more, look: .v2, environment: environment)
    app.openAccount()
    app.signInWithStandInApple()
    app.scrollToAndTap("owner-dashboard")
    XCTAssertTrue(app.buttons["owner-card-needs"].firstMatch.waitForExistence(timeout: 10), "the overview didn't load")
    if let readersMessage {
      XCTAssertTrue(app.buttons["owner-card-readers"].label.contains(readersMessage), "the readers fixture did not load")
    }
    if let section {
      app.openOwnersSection(section)
      XCTAssertTrue(app.descendants(matching: .any)[shows].firstMatch.waitForExistence(timeout: 10), "\(section) didn't load")
    }
    if needs {
      app.buttons["owner-card-needs"].tap()
      XCTAssertTrue(app.buttons["owner-need"].firstMatch.waitForExistence(timeout: 10), "the Needs card's page didn't open")
      if size == largest { checkNeedsTitlesAtTheLargestText(app) }
    }
    if bell {
      app.buttons["owner-bell"].tap()
      XCTAssertTrue(app.switches["owner-email"].waitForExistence(timeout: 10), "the bell's sheet didn't open")
    }
    let isOverview = section == nil && !bell && !needs
    let isReaders = section == "Readers"
    var reachedReadersCounting = false
    let overviewScroll = app.scrollViews["owner-overview-scroll"].firstMatch
    let onScreen: (() -> Bool)? = isOverview ? {
      overviewScroll.waitForExistence(timeout: 3) || app.buttons["owner-card-cost"].exists
        || app.buttons.matching(identifier: "owner-page").firstMatch.exists
    } : needs ? { app.buttons["owner-need"].firstMatch.exists } : isReaders ? {
      guard app.state == .runningForeground, app.navigationBars["Readers"].exists else { return false }
      reachedReadersCounting = reachedReadersCounting || app.staticTexts["owner-readers-counting"].isHittable
      return true
    } : nil
    capture(app, name, dark: dark, large: size != nil || bell, screens: screens ?? (bell ? 1 : size != nil ? 30 : 16),
            x: 0.025, staysOn: onScreen, swipe: isOverview || needs || isReaders) {
      if isOverview && size == nil && fitCards {
        let cost = app.buttons["owner-card-cost"]
        let window = app.windows.firstMatch.frame
        XCTAssertTrue(cost.isHittable && cost.frame.maxY <= window.maxY - 34,
                      "the five cards don't fit above the home indicator: cost \(cost.frame), window \(window)")
      }
    }
    if isOverview {
      let last = app.buttons.matching(identifier: "owner-page").allElementsBoundByIndex.last
      XCTAssertEqual(last?.isHittable, true, "\(name) didn't reach the last page row")
    }
    if isReaders { XCTAssertTrue(reachedReadersCounting, "\(name) didn't reach How it's counted") }
  }

  private func checkNeedsTitlesAtTheLargestText(_ app: XCUIApplication) {
    let traits = UITraitCollection(preferredContentSizeCategory: .accessibilityExtraExtraExtraLarge)
    let body = UIFont.preferredFont(forTextStyle: .body, compatibleWith: traits)
    let subheadline = UIFont.preferredFont(forTextStyle: .subheadline, compatibleWith: traits)
    let footnote = UIFont.preferredFont(forTextStyle: .footnote, compatibleWith: traits)
    let chevronFont = UIFont.systemFont(ofSize: footnote.pointSize, weight: .semibold)
    let chevron = UIImage(systemName: "chevron.right", withConfiguration: UIImage.SymbolConfiguration(font: chevronFont))
    for (title, subtitle) in [
      ("2Hr Aquarist needs a browser check", "2Hr Aquarist since Wed 4 Nov, 5:00"),
      ("5 comments held for review", "Cá neon vua · Cá betta (cá xiêm)"),
    ] {
      let row = app.buttons.matching(identifier: "owner-need")
        .matching(NSPredicate(format: "label BEGINSWITH %@", title)).firstMatch
      XCTAssertTrue(row.exists, "no Needs you row titled \(title)")
      // The text column excludes both insets, the leading icon, both gaps and the trailing chevron.
      let width = row.frame.width - 84 - (chevron?.size.width ?? 0)
      let bounds = CGSize(width: width, height: .greatestFiniteMagnitude)
      let titleHeight = (title as NSString).boundingRect(with: bounds, options: [.usesLineFragmentOrigin],
                                                         attributes: [.font: body], context: nil).height
      let subtitleHeight = (subtitle as NSString).boundingRect(with: bounds, options: [.usesLineFragmentOrigin],
                                                               attributes: [.font: subheadline], context: nil).height
      // The row has 11 points above and below the text. Allow for line-height rounding across UIKit and SwiftUI.
      XCTAssertGreaterThanOrEqual(row.frame.height + 6, titleHeight + subtitleHeight + 22, "the row clips \(title)")
    }
  }

  /// Each screen from where it is, scrolled most of a screen at a time without a fling (from `from` of the height, above a
  /// bar pinned to the bottom; at `x` of the width, the right edge to stay clear of sliders), to its end.
  private func capture(_ app: XCUIApplication, _ name: String, dark: Bool, large: Bool = false, screens: Int = 12,
                       from: CGFloat = 0.8, x: CGFloat = 0.5, staysOn: (() -> Bool)? = nil, swipe: Bool = false,
                       verifyFirst: (() -> Void)? = nil) {
    var seen: [[UInt8]] = []
    var ended = false
    for n in 1...screens {
      settle()
      let shot = XCUIScreen.main.screenshot()
      if let staysOn, !staysOn() {
        let failure = XCTAttachment(screenshot: shot)
        failure.name = "Screen after scrolling \(name)"
        failure.lifetime = .keepAlways
        add(failure)
        let tree = XCTAttachment(string: app.debugDescription)
        tree.name = "Accessibility after scrolling \(name)"
        tree.lifetime = .keepAlways
        add(tree)
        return XCTFail("\(name) left its screen while scrolling")
      }
      // The end of the page: a screen already kept (scrolling there moves nothing, or bounces between two). Told by how
      // the page looks below the bars (the status bar's clock moves on, the glass bar's tint shifts): not by its bytes.
      let look = look(shot.image)
      if seen.contains(where: { same($0, look) }) { ended = true; break }
      seen.append(look)
      // Shot in the appearance asked for: a dark run that came out light (as the runner's own setting left it) fails.
      if n == 1 { XCTAssertEqual(lightness(shot.image) < 0.5, dark, "\(name) isn't \(dark ? "dark" : "light"): \(lightness(shot.image))") }
      let a = XCTAttachment(screenshot: shot)
      a.name = String(format: "shot-%@-%02d", name, n)
      a.lifetime = .keepAlways
      add(a)
      if n == 1 { verifyFirst?() }
      if swipe {
        app.swipeUp(velocity: .slow)
      } else {
        let start = app.coordinate(withNormalizedOffset: CGVector(dx: x, dy: from))
        start.press(forDuration: 0.1, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: x, dy: from - 0.55)), withVelocity: .slow,
                    thenHoldForDuration: 0.2)
      }
    }
    // A whole screen (not the large text's top screens) ends before the shots run out: else its end wasn't seen, and the
    // shots repeat it to the last.
    if !large { XCTAssertTrue(ended, "\(name): no end found in \(screens) screens") }
  }

  /// The results of a search that finds most kinds, under its chips, the keyboard put away: one screen.
  /// `then`, after typing, gives what shows once the screen is there: a result row unless it says otherwise.
  private func shootSearch(_ name: String, dark: Bool = false, size: String? = nil, more: [String] = [], typing query: String = "ca\n",
                           then: ((XCUIApplication) -> XCUIElement)? = nil) {
    let app = launch(dark: dark, size: size, more, look: .v2)
    app.openTab("Tìm kiếm")
    let field = app.searchFields.firstMatch
    XCTAssertTrue(field.waitForExistence(timeout: 5), "no search field")
    field.tap()
    field.typeText(query)
    let there = then?(app) ?? app.descendants(matching: .any)["item"].firstMatch
    XCTAssertTrue(there.waitForExistence(timeout: 5), "\(name): not there")
    settle()
    let shot = XCUIScreen.main.screenshot()
    XCTAssertEqual(lightness(shot.image) < 0.5, dark, "\(name) isn't \(dark ? "dark" : "light"): \(lightness(shot.image))")
    let a = XCTAttachment(screenshot: shot)
    a.name = "shot-\(name)-01"
    a.lifetime = .keepAlways
    add(a)
  }

  /// The fake light connected on the Đèn tab, its clock lost in a cut, on a tank with the stand-in strip whose outlet
  /// "Đèn" Smart Life turns off every night: the outlet picked and its warning shown. One screen.
  private func shootLightCard(_ name: String) {
    let app = launch(dark: false, size: nil, ["-seed-tanks", "plug", "-seed-tuya-keys", "-stand-in-timer", "enabled", "-fake-clock-unset"])
    app.openTab("Đèn")
    app.buttons["scan"].tap()
    let light = app.buttons["light"].firstMatch
    XCTAssertTrue(light.waitForExistence(timeout: 20), "no light found")
    light.tap()
    let pick = app.descendants(matching: .any)["pick-outlet"].firstMatch
    XCTAssertTrue(pick.waitForExistence(timeout: 10), "no outlet to pick")
    pick.tap()
    let item = app.buttons["Đèn · Ổ cắm bể 60 (gợi ý)"].firstMatch
    XCTAssertTrue(item.waitForExistence(timeout: 5), "the outlet isn't offered")
    item.tap()
    XCTAssertTrue(app.descendants(matching: .any)["outlet-warning"].waitForExistence(timeout: 10), "no warning")
    settle()
    let a = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
    a.name = "shot-\(name)-01"
    a.lifetime = .keepAlways
    add(a)
  }

  private func launch(dark: Bool, size: String? = nil, _ more: [String] = [], look: Look = .old,
                      environment: [String: String] = [:], reset: Bool = true) -> XCUIApplication {
    let app = XCUIApplication()
    // Dark by the app's own switch: the runner's appearance setting (XCUIDevice) left the shots light.
    app.launchArguments = ["-AppleLanguages", "(vi)", "-AppleLocale", "vi_VN", "-fixed-handbook", "-fixed-pictures"]
      + (reset ? ["-reset-defaults"] : []) + (dark ? ["-dark"] : [])
      + (size.map { ["-UIPreferredContentSizeCategoryName", $0] } ?? []) + more
    app.launchEnvironment.merge(environment) { _, override in override }
    app.launchForFlow(look)
    return app
  }

  /// A screen as a small grey picture, below the status bar and the navigation bar.
  private func look(_ image: UIImage) -> [UInt8] {
    let w = 24, h = 48
    var px = [UInt8](repeating: 0, count: w * h)
    guard let cg = image.cgImage, let below = cg.cropping(to: CGRect(x: 0, y: cg.height / 7, width: cg.width, height: cg.height - cg.height / 7)),
      let ctx = CGContext(data: &px, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w, space: CGColorSpaceCreateDeviceGray(),
                          bitmapInfo: CGImageAlphaInfo.none.rawValue) else { return px }
    ctx.interpolationQuality = .high
    ctx.draw(below, in: CGRect(x: 0, y: 0, width: w, height: h))
    return px
  }

  /// Two looks of the same place: within 5 of 255 a pixel on average. In CI's shots a page at rest at its end differed
  /// by under 0.5; a page scrolled on, by 13 or more.
  private func same(_ a: [UInt8], _ b: [UInt8]) -> Bool {
    var d = 0
    for i in a.indices { d += abs(Int(a[i]) - Int(b[i])) }
    return d < a.count * 5
  }

  /// How light a screen is on average, from 0 (black) to 1 (white).
  private func lightness(_ image: UIImage) -> CGFloat {
    let n = 16
    var px = [UInt8](repeating: 0, count: n * n * 4)
    guard let cg = image.cgImage, let ctx = CGContext(data: &px, width: n, height: n, bitsPerComponent: 8, bytesPerRow: n * 4,
      space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return -1 }
    ctx.interpolationQuality = .high
    ctx.draw(cg, in: CGRect(x: 0, y: 0, width: n, height: n))
    // A plain loop: the closure form took CI's compiler past its time to type-check it.
    var sum = 0
    for i in stride(from: 0, to: px.count, by: 4) {
      let r = Int(px[i]), g = Int(px[i + 1]), b = Int(px[i + 2])
      sum += r + g + b
    }
    return CGFloat(sum) / CGFloat(n * n * 3 * 255)
  }

  /// Photos drawn and the scroll at rest.
  private func settle() {
    let until = Date().addingTimeInterval(0.8)
    while Date() < until { RunLoop.current.run(until: Date().addingTimeInterval(0.1)) }
  }

  // The photo grid, top, further down and the readers' part (`-hundreds-gallery`: 300 of a gallery's shapes).
  func testThePhotoGrid() { shootGrid("grid-light") }
  func testThePhotoGridInTheDark() { shootGrid("grid-dark", dark: true) }
  func testThePhotoGridInTheLargestText() { shootGrid("grid-largest-light", size: largest) }

  private func shootGrid(_ name: String, dark: Bool = false, size: String? = nil) {
    let app = launch(dark: dark, size: size, ["-hundreds-gallery"])
    let field = app.searchFields.firstMatch
    XCTAssertTrue(field.waitForExistence(timeout: 5), "no search field")
    field.tap()
    field.typeText("ca neon")
    let item = app.descendants(matching: .any).matching(identifier: "item").matching(NSPredicate(format: "label BEGINSWITH 'Cá neon'")).firstMatch
    XCTAssertTrue(item.waitForExistence(timeout: 5), "no Cá neon")
    item.tap()
    let lead = app.buttons["lead-photo-grid"]
    XCTAssertTrue(lead.waitForExistence(timeout: 5), "no way into the grid")
    settle()
    snap("\(name)-lead")
    lead.tap()
    XCTAssertTrue(app.buttons["grid-photo-1"].waitForExistence(timeout: 5), "no grid")
    settle()
    snap("\(name)-01")
    app.swipeUp()
    settle()
    snap("\(name)-02")
    app.swipeDown(velocity: .fast)
    app.swipeDown(velocity: .fast)
    let link = app.links["Xem 2 ảnh bạn đọc gửi ↓"].firstMatch
    XCTAssertTrue(link.waitForExistence(timeout: 5), "no link to the readers' photos")
    link.tap()
    settle()
    snap("\(name)-03")
  }

  func testTheTankStoreCannotBeOpened() {
    let app = launch(dark: false, ["-seed-tanks", "unreadable"], look: .v2)
    app.openTab("Bể của tôi")
    XCTAssertTrue(app.staticTexts["Không mở được danh sách bể"].waitForExistence(timeout: 5))
    XCTAssertTrue(app.buttons["tank-store-retry"].isHittable)
    settle()
    snap("tank-store-unavailable")
  }

  func testTheTankReminderEditor() { shootReminders("tank-reminders-light") }
  func testTheTankReminderEditorInTheDark() { shootReminders("tank-reminders-dark", dark: true) }
  func testTheTankReminderEditorInTheLargestText() { shootReminders("tank-reminders-largest", size: largest) }
  func testTheTankReminderEditorInTheDarkAtTheLargestText() { shootReminders("tank-reminders-dark-largest", dark: true, size: largest) }

  private func shootReminders(_ name: String, dark: Bool = false, size: String? = nil) {
    let openTank = { (app: XCUIApplication) in
      app.openTab("Bể của tôi")
      let tank = app.buttons["tank"].firstMatch
      XCTAssertTrue(tank.waitForExistence(timeout: 5))
      tank.tap()
    }

    let args = ["-seed-tanks", "life"]
    var app = launch(dark: dark, size: size, args, look: .v2)
    openTank(app)
    let add = app.buttons["tank-reminder-add"]
    XCTAssertTrue(app.scrolledDown(to: add).isHittable)
    snap(name + "-empty")
    add.tap()
    var save = app.buttons["tank-reminder-save"]
    XCTAssertTrue(save.waitForExistence(timeout: 5))
    capture(app, name + "-add", dark: dark, large: true, screens: size == nil ? 1 : 3)
    app.buttons["Hủy"].tap()
    let life = app.buttons["life"].firstMatch
    XCTAssertTrue(app.scrolledDown(to: life).isHittable)
    snap(name + "-reference-list")
    app.buttons["edit"].tap()
    XCTAssertTrue(app.buttons["save"].waitForExistence(timeout: 5))
    snap(name + "-reference-form")

    // What a tank says of a notice that isn't set: the waiting line as a reminder is saved, the others at the next opening.
    let gates = Gates()
    defer { try? FileManager.default.removeItem(atPath: gates.path) }
    gates.open("tank-notices-tries")
    for (mode, says) in [("silent", "unanswered"), ("refuses", "refused"), ("unknown", "restart")] {
      app.terminate()
      app = launch(dark: dark, size: size, args + ["-tank-notices", mode, "-test-gates", gates.path], look: .v2, reset: mode == "silent")
      openTank(app)
      let add = app.buttons["tank-reminder-add"]
      XCTAssertTrue(app.scrolledDown(to: add).isHittable)
      if mode == "silent" {
        add.tap()
        let notify = app.switches["tank-reminder-notify"]
        if size != nil { app.swipeUp() } // the switch whole, not half under the screen's edge
        XCTAssertTrue(app.scrolledDown(to: notify).isHittable)
        notify.coordinate(withNormalizedOffset: CGVector(dx: 0.92, dy: 0.5)).tap()
        XCTAssertEqual(notify.value as? String, "1", "the switch didn't turn on")
        app.buttons["tank-reminder-save"].tap()
      }
      let line = app.staticTexts["tank-reminder-line"]
      if size != nil { app.swipeUp() } // under the list, which fills the screen: not drawn until it's scrolled to
      XCTAssertTrue(line.waitForExistence(timeout: 15), "nothing says the notice isn't set (\(says))")
      XCTAssertTrue(app.scrolledDown(to: mode == "refuses" ? app.buttons["tank-reminder-schedule-retry"] : line).exists)
      if size != nil { // the line whole, which takes most of the screen: its top just under the bar
        repeatUntil(abs(line.frame.minY - 130) < 30, times: 6) {
          let by = min(max(130 - line.frame.minY, -350), 350)
          let from = app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: by < 0 ? 0.75 : 0.25))
          from.press(forDuration: 0.05, thenDragTo: from.withOffset(CGVector(dx: 0, dy: by)), withVelocity: .slow, thenHoldForDuration: 0.1)
        }
      }
      snap(name + "-" + says)
    }

    app.terminate()
    app = launch(dark: dark, size: size, args + ["-seed-tank-reminders", "-tank-reminder-notifications-off"], look: .v2)
    openTank(app)
    let rows = app.buttons.matching(identifier: "tank-reminder")
    let overdue = rows.matching(NSPredicate(format: "label CONTAINS %@", "Thay nước")).firstMatch
    let completed = rows.matching(NSPredicate(format: "label CONTAINS %@", "Đã làm")).firstMatch
    XCTAssertTrue(app.scrolledDown(to: overdue).isHittable)
    XCTAssertTrue(overdue.label.contains("Quá hạn"), overdue.label)
    snap(name + "-populated")
    XCTAssertTrue(app.scrolledDown(to: completed).isHittable)
    snap(name + "-completed")
    let settings = app.buttons["tank-reminder-settings"]
    XCTAssertTrue(app.scrolledDown(to: settings).isHittable, "no Settings action while notification permission is denied")
    snap(name + "-settings")
    // Back up to the overdue row, into the open between the bars: a row scrolled under the navigation bar still reads as
    // hittable and a tap there lands on the bar, as one whose middle is under the tab bar (iPhone 17, iOS 26.5, at the
    // largest text, with the tank's ask row above the reminders).
    // The bar must be there to be measured against: without it the old tap under the bar would pass unseen.
    let bar = app.navigationBars.firstMatch, tabs = app.tabBars.firstMatch
    XCTAssertTrue(bar.exists, "no navigation bar on the tank's page to keep the overdue reminder clear of")
    func inTheOpen() -> Bool {
      overdue.exists && overdue.isHittable && overdue.frame.minY >= bar.frame.maxY
        && (!tabs.exists || overdue.frame.midY < tabs.frame.minY)
    }
    repeatUntil(inTheOpen(), times: 8) {
      // A row the list hasn't drawn yet is above, where the scroll down to Settings left it.
      let up = !overdue.exists || overdue.frame.midY < app.frame.midY
      let from = app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: up ? 0.35 : 0.65))
      from.press(forDuration: 0.05, thenDragTo: from.withOffset(CGVector(dx: 0, dy: up ? 250 : -250)), withVelocity: .slow,
                 thenHoldForDuration: 0.1)
    }
    XCTAssertTrue(inTheOpen(), "the overdue reminder isn't clear of the bars: "
                  + (overdue.exists ? "\(overdue.frame)" : "not drawn") + ", the bar's end \(bar.frame.maxY)")
    overdue.tap()
    save = app.buttons["tank-reminder-save"]
    XCTAssertTrue(save.waitForExistence(timeout: 5))
    if size != nil {
      let width = app.windows.firstMatch.frame
      for id in ["tank-reminder-date", "tank-reminder-time"] {
        let control = app.descendants(matching: .any)[id].firstMatch
        XCTAssertTrue(control.exists, "\(id) is missing")
        XCTAssertGreaterThanOrEqual(control.frame.minX, width.minX + 20, "\(id) extends past the form's left edge")
        XCTAssertLessThanOrEqual(control.frame.maxX, width.maxX - 20, "\(id) extends past the form's right edge")
      }
    }
    capture(app, name + "-edit", dark: dark, large: true, screens: size == nil ? 2 : 5)
    if size != nil {
      let delete = app.buttons["Xóa lời nhắc"]
      XCTAssertTrue(app.scrolledDown(to: delete).isHittable, "delete is unreachable in the largest text")
    }
  }

  private func snap(_ name: String) {
    let a = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
    a.name = "shot-" + name
    a.lifetime = .keepAlways
    add(a)
  }

  // The photo viewer over the fish's gallery, black whatever the phone's appearance: so its light, dark and large-text
  // shots differ in the page they open over and in the words' size.
  func testTheGalleryViewer() { shootViewer("viewer-light") }
  func testTheGalleryViewerInTheDark() { shootViewer("viewer-dark", dark: true) }
  func testTheGalleryViewerInLargeText() { shootViewer("viewer-large", large: true) }

  /// The viewer on Cá neon's first photo, its full photo come: as it opens, then with its bar and words hidden by a tap.
  private func shootViewer(_ name: String, dark: Bool = false, large: Bool = false) {
    let app = XCUIApplication()
    app.launchArguments = ["-AppleLanguages", "(vi)", "-AppleLocale", "vi_VN", "-reset-defaults", "-fixed-handbook", "-fixed-pictures"]
      + (dark ? ["-dark"] : [])
      + (large ? ["-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityL"] : [])
    app.launchForFlow(.old)
    let field = app.searchFields.firstMatch
    XCTAssertTrue(field.waitForExistence(timeout: 5), "no search field")
    field.tap()
    field.typeText("ca neon")
    let item = app.descendants(matching: .any).matching(identifier: "item").matching(NSPredicate(format: "label BEGINSWITH 'Cá neon'")).firstMatch
    XCTAssertTrue(item.waitForExistence(timeout: 5), "no Cá neon")
    item.tap()
    XCTAssertTrue(app.descendants(matching: .any)["native-page"].waitForExistence(timeout: 5), "Cá neon isn't drawn by the app")
    // The page under it in the appearance asked for.
    let page = lightness(XCUIScreen.main.screenshot().image)
    XCTAssertEqual(page < 0.5, dark, "\(name)'s page isn't \(dark ? "dark" : "light"): \(page)")
    let photo = app.buttons["Đàn cá neon trong bể"].firstMatch
    repeatUntil(photo.exists && photo.isHittable, times: 24) {
      app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.7))
        .press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.3)), withVelocity: .fast,
               thenHoldForDuration: 0.1)
    }
    photo.tap()
    let shown = app.descendants(matching: .any)["picture-shown"]
    XCTAssertTrue(shown.waitForExistence(timeout: 5), "no viewer")
    XCTAssertTrue(XCTWaiter().wait(for: [XCTNSPredicateExpectation(predicate: NSPredicate(format: "label == 'full'"), object: shown)], timeout: 5)
      == .completed, "the full photo didn't come")
    for (n, tap) in [(1, false), (2, true)] {
      if tap { app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.45)).tap() }
      settle()
      let a = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
      a.name = String(format: "shot-%@-%02d", name, n)
      a.lifetime = .keepAlways
      add(a)
    }
  }
}
