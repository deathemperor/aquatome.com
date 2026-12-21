import XCTest

/// Every tab's scrolling screens, flung to their end: their last words end above the tab bar, and nothing of what passed
/// under the title shows behind it. On the fixed handbook: Tìm's
/// home, a search's results, a fish, a plant, a guide, a video series and a kind of kit, a long list, what's new, the
/// fish-ID tool, the tank volume and tank-mates tools; Bể của tôi and a tank longer than the screen; Đèn, with no light and
/// with one connected.
final class ScrollEndFlowTests: XCTestCase {
  override func setUp() { continueAfterFailure = false }

  func testTimsHomeEndsAboveTheTabBar() {
    let app = launch(["-v2", "NO"])
    XCTAssertTrue(app.searchFields.firstMatch.waitForExistence(timeout: 10), "not Tìm's home")
    ends(app, "Tìm's home")
  }

  func testASearchsResultsEndAboveTheTabBar() {
    let app = launch(["-v2", "NO"])
    let field = app.searchFields.firstMatch
    XCTAssertTrue(field.waitForExistence(timeout: 10), "no search field")
    field.tap()
    field.typeText("ca\n")
    XCTAssertTrue(items(app).firstMatch.waitForExistence(timeout: 5), "no results")
    ends(app, "a search's results")
  }

  func testAFishsPageEndsAboveTheTabBar() { pageEnds("ca neon", "Cá neon", "a fish's page") }
  func testAPlantsPageEndsAboveTheTabBar() { pageEnds("rotala", "Rotala đỏ", "a plant's page") }
  func testAGuideEndsAboveTheTabBar() { pageEnds("nuoi ca neon", "Nuôi cá neon trong bể nhỏ", "a guide") }
  func testAVideoSeriesEndsAboveTheTabBar() { pageEnds("reu hai tu a", "Rêu hại từ A đến Z", "a video series") }
  func testAKindOfKitEndsAboveTheTabBar() { pageEnds("loc", "Lọc", "a kind of kit", ["-equipment"]) }

  func testALongListEndsAboveTheTabBar() {
    let app = launch(["-v2", "NO", "-equipment"])
    open(app, "loc", "Lọc")
    let all = app.descendants(matching: .any)["pages-all"]
    repeatUntil(all.exists && all.isHittable, times: 12) { app.swipeUp() }
    all.tap()
    XCTAssertTrue(app.navigationBars["Loài cá cần lọc"].waitForExistence(timeout: 5), "the list didn't open")
    ends(app, "a long list")
  }

  func testWhatsNewEndsAboveTheTabBar() {
    let app = launch(["-v2", "NO", "-whats-new"])
    let row = app.descendants(matching: .any)["all-latest"]
    XCTAssertTrue(app.searchFields.firstMatch.waitForExistence(timeout: 10), "not Tìm's home")
    repeatUntil(row.exists && row.isHittable, times: 8) { app.swipeUp() }
    row.tap()
    XCTAssertTrue(app.descendants(matching: .any)["latest"].firstMatch.waitForExistence(timeout: 5), "the list didn't open")
    ends(app, "what's new")
  }

  func testTheFishIdToolEndsAboveTheTabBar() {
    let app = launch(["-v2", "NO"])
    open(app, "nhan dien", "Đây là cá gì?")
    XCTAssertTrue(app.descendants(matching: .any)["fish-id"].waitForExistence(timeout: 10), "not the fish-ID screen")
    ends(app, "the fish-ID tool")
  }

  func testTheTankVolumeToolEndsAboveTheTabBar() {
    let app = launch(["-v2", "NO"])
    open(app, "the tich be", "Bể bao nhiêu lít?")
    XCTAssertTrue(app.navigationBars["Bể bao nhiêu lít?"].waitForExistence(timeout: 5), "the tool's screen didn't open")
    ends(app, "the tank volume tool")
  }

  func testTheTankMatesToolEndsAboveTheTabBar() {
    let app = launch(["-v2", "NO"])
    open(app, "ca neon", "Cá neon")
    let link = app.links["Kiểm tra nuôi chung với loài khác →"].firstMatch
    repeatUntil(link.exists && link.isHittable, times: 12) { app.swipeUp() }
    link.tap()
    XCTAssertTrue(app.buttons["add-mate"].waitForExistence(timeout: 5), "the tool's screen didn't open")
    ends(app, "the tank-mates tool")
  }

  func testTheTanksTabEndsAboveTheTabBar() {
    let app = launch()
    app.openTab("Bể của tôi")
    ends(app, "Bể của tôi")
  }

  func testATankLongerThanTheScreenEndsAboveTheTabBar() {
    let app = launch(["-seed-tanks", "many"])
    app.openTab("Bể của tôi")
    app.buttons["tank"].firstMatch.tap()
    XCTAssertTrue(app.navigationBars["Bể đông"].waitForExistence(timeout: 5), "the tank didn't open")
    ends(app, "a tank")
  }

  func testTheLightsTabEndsAboveTheTabBar() {
    let app = launch()
    app.openTab("Đèn")
    ends(app, "Đèn")
  }

  func testALightConnectedEndsAboveTheTabBar() {
    let app = launch()
    app.openTab("Đèn")
    app.buttons["scan"].tap()
    let light = app.buttons["light"].firstMatch
    XCTAssertTrue(light.waitForExistence(timeout: 20), "no light found")
    light.tap()
    XCTAssertTrue(app.descendants(matching: .any)["notice"].waitForExistence(timeout: 10), "not connected")
    ends(app, "a light connected")
  }

  // Part-way down a screen, where its words are under the title, as well as at its end. Đèn's words at the largest text
  // read through the soft edge behind the clock and title (8 Nov); so did Tìm's tools, and a fish's page at any size.
  func testAFishsTitleReadsCleanly() { pageTitleReads("a fish's page") }
  func testAFishsTitleReadsCleanlyInTheDark() { pageTitleReads("a fish's page, dark", ["-dark"]) }
  func testAFishsTitleReadsCleanlyAtTheLargestText() { pageTitleReads("a fish's page, the largest text", Self.largest) }

  func testTimsTitleReadsCleanlyAtTheLargestText() {
    let app = launch(["-v2", "NO"] + Self.largest)
    XCTAssertTrue(app.searchFields.firstMatch.waitForExistence(timeout: 10), "not Tìm's home")
    downAWay(app)
    app.titleReadsCleanly("Tìm's home, the largest text")
  }

  func testTheLightsTitleReadsCleanlyAtTheLargestText() {
    let app = launch(["-v2", "NO"] + Self.largest)
    app.openTab("Đèn")
    downAWay(app)
    app.titleReadsCleanly("Đèn, the largest text")
  }

  // v2, the app's look (the owner, 8 Nov): its tabs lay their own band behind the bar (ClearUnderTopBar).
  // The band behind the bar comes only once a large title has gone up: at rest it would stand over the title (10 Nov).
  func testLargeTitlesAreOnScreenAtRest() {
    let app = launch(["-v2", "YES", "-seed-tanks", "life"])
    for (tab, title) in [("Bể của tôi", "Bể của tôi"), ("Đèn", "Đèn")] {
      app.openTab(tab)
      app.largeTitleIsOnScreen(title)
    }
  }

  func testV2sTodayTitleReadsCleanly() { v2TitleReads("Hôm nay", "v2's Hôm nay") }
  func testV2sBrowseTitleReadsCleanly() { v2TitleReads("Khám phá", "v2's Khám phá") }
  func testV2sTanksTitleReadsCleanly() { v2TitleReads("Bể của tôi", "v2's Bể của tôi", ["-seed-tanks", "many"]) }
  func testV2sLightsTitleReadsCleanlyAtTheLargestText() { v2TitleReads("Đèn", "v2's Đèn, the largest text", Self.largest) }

  // A flick, with the app's animations on: the band behind the clock comes by where the page is, never by a timer
  // (docs/design/titles.md). On 22 Nov Hôm nay's big title went behind the clock, sharp, before a fade of 0.2 seconds was done.
  func testAFlickNeverOutrunsHomNaysBand() {
    let (app, log) = launchLoggingBands()
    XCTAssertTrue(app.buttons["v2-fish-of-the-day"].waitForExistence(timeout: 10), "no fish of the day on Hôm nay")
    // Its title's top is 44 points under the clock's strip, and the band's foot 16 deep.
    bandKeepsUp(app, log, past: 28, "Hôm nay")
  }

  func testAFlickNeverOutrunsAFishPagesBand() {
    let (app, log) = launchLoggingBands()
    let name = openNeon(app)
    // Its photo runs under the bar: the band is all there once its first words, the photo's credit above the name, reach the
    // band's foot, so before the name does.
    bandKeepsUp(app, log, past: name.frame.minY - app.navigationBars.firstMatch.frame.maxY - 16, "a fish's page")
  }

  func testAFlickNeverOutrunsTheBandOfAFishWithNoPhoto() {
    let (app, log) = launchLoggingBands(["-no-photo"])
    _ = openNeon(app)
    // Only its colour is under the bar: the band from the first point of scroll.
    bandKeepsUp(app, log, past: 1, "a fish with no photo")
  }

  // iOS's big titles: the bar's band is there once iOS has folded the title, not 44 to 72 points of scroll later. Week Aqua
  // had no band at all.
  func testAFlickNeverOutrunsTheLightsBands() {
    let (app, log) = launchLoggingBands(["-fake-weekaqua"])
    app.openTab("Đèn")
    XCTAssertTrue(app.navigationBars["Đèn"].waitForExistence(timeout: 10), "not Đèn")
    bandKeepsUp(app, log, "Đèn")
    app.swipeDown(velocity: .fast)
    app.swipeDown(velocity: .fast)
    app.scrollToAndTap("weekaqua")
    XCTAssertTrue(app.navigationBars["Đèn Week Aqua"].waitForExistence(timeout: 10), "Week Aqua's screen didn't open")
    bandKeepsUp(app, log, "Week Aqua")
  }

  func testAFlickNeverOutrunsTimsBand() {
    let (app, log) = launchLoggingBands()
    app.openTab("Tìm kiếm")
    XCTAssertTrue(app.searchFields.firstMatch.waitForExistence(timeout: 10), "not Tìm's home")
    bandKeepsUp(app, log, "Tìm")
  }

  // Its search field is more than twice as tall there: on 18 Dec the band ended halfway down it, and a card showed through.
  func testAFlickNeverOutrunsTimsBandAtTheLargestText() {
    let (app, log) = launchLoggingBands(Self.largest)
    app.openTab("Tìm kiếm")
    XCTAssertTrue(app.searchFields.firstMatch.waitForExistence(timeout: 10), "not Tìm's home")
    bandKeepsUp(app, log, "Tìm, the largest text")
  }

  // MARK: Helpers

  /// v2 with animations on, writing the bands it draws to a file (`BandLog`).
  private func launchLoggingBands(_ more: [String] = []) -> (XCUIApplication, URL) {
    let log = FileManager.default.temporaryDirectory.appending(path: "bands-\(UUID().uuidString)")
    addTeardownBlock { try? FileManager.default.removeItem(at: log) }
    let app = XCUIApplication()
    app.launchArguments = ["-AppleLanguages", "(vi)", "-AppleLocale", "vi_VN", "-reset-defaults", "-fixed-handbook", "-fake-accounts", "on",
                           "-reset-fake-server", "-v2", "YES", "-log-bands", log.path] + more
    app.launch()
    return (app, log)
  }

  /// Cá neon's page, from Khám phá: its name.
  private func openNeon(_ app: XCUIApplication, file: StaticString = #filePath, line: UInt = #line) -> XCUIElement {
    app.openTab("Khám phá")
    let neon = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "Cá neon")).firstMatch
    XCTAssertTrue(neon.waitForExistence(timeout: 10), "no Cá neon on Khám phá", file: file, line: line)
    neon.tap()
    let name = app.descendants(matching: .any)["v2-species"].staticTexts["Cá neon"].firstMatch
    XCTAssertTrue(name.waitForExistence(timeout: 10), "the fish's page didn't open", file: file, line: line)
    return name
  }

  /// Flicked from its top, the page has its whole band and foot drawn in every frame in which it has scrolled more than `past`
  /// points, or, under a big title of iOS's, in which its top has gone up past the folded bar's foot: down to that foot then,
  /// and no further than the clock's strip before. A screenshot can't say: it comes once the flick has settled.
  private func bandKeepsUp(_ app: XCUIApplication, _ log: URL, past: CGFloat? = nil, _ screen: String, file: StaticString = #filePath, line: UInt = #line) {
    func lines() -> [Substring] { ((try? String(contentsOf: log, encoding: .utf8)) ?? "").split(separator: "\n") }
    let before = lines().count
    app.swipeUp(velocity: .fast)
    _ = XCTWaiter.wait(for: [XCTestExpectation(description: "still")], timeout: 2)
    // `scroll <seconds> <points> <top inset>` at each step of the page, and after it `band <seconds> <band> <foot>` if drawn again.
    let all = lines().map { $0.split(separator: " ") }.enumerated().filter { $0.element.count == 4 }
    // The inset shrinks to the folded bar's as iOS folds the title.
    let folded = all.filter { $0.offset >= before && $0.element[0] == "scroll" }.compactMap { Double($0.element[3]) }.min() ?? 0
    // `covers <seconds> <height covered> <the clock's strip>`, under a big title of iOS's.
    var band = "", covers: (height: Double, strip: Double)?, at: (y: Double, inset: Double)?, frames = 0, late: [String] = []
    func read() {
      guard let at else { return }
      guard past.map({ at.y > $0 }) ?? (at.inset - at.y < folded - 0.5) else {
        if past == nil, at.inset - at.y > folded + 1, let covers, covers.height > covers.strip { late.append("\(Int(at.inset - at.y)) pt down: covered over its title") }
        return
      }
      frames += 1
      if band != "1.000 1.000" { late.append("\(Int(at.y)) pt: \(band)") }
      else if past == nil, let covers, covers.height < folded - 1 { late.append("\(Int(at.y)) pt: covers \(Int(covers.height)) of \(Int(folded))") }
    }
    for (i, f) in all {
      if f[0] == "covers" { covers = (Double(f[2]) ?? 0, Double(f[3]) ?? 0) } else if f[0] == "band" { band = "\(f[2]) \(f[3])" } else if i >= before { read(); at = (Double(f[2]) ?? 0, Double(f[3]) ?? 0) }
    }
    read()
    XCTAssertGreaterThan(frames, 3, "\(screen): the flick's steps weren't logged", file: file, line: line)
    XCTAssertEqual(late, [], "\(screen): its band wasn't all there (band, foot) in \(late.count) of \(frames) frames", file: file, line: line)
  }

  private static let largest = ["-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL"]

  private func ends(_ app: XCUIApplication, _ screen: String, file: StaticString = #filePath, line: UInt = #line) {
    app.endsAboveTheTabBar(screen, file: file, line: line)
    app.titleReadsCleanly(screen, file: file, line: line)
  }

  private func downAWay(_ app: XCUIApplication) {
    app.swipeUp()
    app.swipeUp()
    _ = XCTWaiter.wait(for: [XCTestExpectation(description: "still")], timeout: 1)
  }

  private func pageTitleReads(_ screen: String, _ more: [String] = [], file: StaticString = #filePath, line: UInt = #line) {
    let app = launch(["-v2", "NO"] + more)
    open(app, "ca neon", "Cá neon")
    XCTAssertTrue(app.descendants(matching: .any)["native-page"].waitForExistence(timeout: 10), "\(screen) didn't open", file: file, line: line)
    downAWay(app)
    app.titleReadsCleanly(screen, file: file, line: line)
  }

  /// A tab of v2's, part-way down.
  private func v2TitleReads(_ tab: String, _ screen: String, _ more: [String] = [], file: StaticString = #filePath, line: UInt = #line) {
    let app = launch(["-v2", "YES"] + more)
    app.openTab(tab)
    downAWay(app)
    app.titleReadsCleanly(screen, file: file, line: line)
  }

  private func launch(_ more: [String] = []) -> XCUIApplication {
    let app = XCUIApplication()
    app.launchArguments = ["-AppleLanguages", "(vi)", "-AppleLocale", "vi_VN", "-reset-defaults", "-fixed-handbook", "-fake-accounts", "on",
                           "-reset-fake-server"] + more
    app.launchForFlow()
    return app
  }

  private func pageEnds(_ query: String, _ name: String, _ screen: String, _ more: [String] = []) {
    let app = launch(["-v2", "NO"] + more)
    open(app, query, name)
    XCTAssertTrue(app.descendants(matching: .any)["native-page"].waitForExistence(timeout: 10), "\(screen) didn't open")
    ends(app, screen)
  }

  private func items(_ app: XCUIApplication) -> XCUIElementQuery { app.descendants(matching: .any).matching(identifier: "item") }

  /// A page of the handbook, found by its words in Tìm's search.
  private func open(_ app: XCUIApplication, _ query: String, _ name: String) {
    let field = app.searchFields.firstMatch
    XCTAssertTrue(field.waitForExistence(timeout: 10), "no search field")
    field.tap()
    field.typeText(query)
    let row = items(app).matching(NSPredicate(format: "label BEGINSWITH %@", name)).firstMatch
    XCTAssertTrue(row.waitForExistence(timeout: 5), "no \(name)")
    row.tap()
  }
}
