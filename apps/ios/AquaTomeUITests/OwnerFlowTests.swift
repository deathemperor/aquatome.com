import XCTest

/// The owner's dashboard, against the stand-in server serving protocols/owner-dashboard-vectors.json
/// (`-fake-owner <account>`): the row only for the owner's account; the overview's cards, each opening its page, and
/// the sections' charts read by touch; sections drawn by the app, with their period menu, folded tables and long ones read 50 rows
/// at a time; Comments shown, hidden and shown again; the buttons' requests and the section read again after each; the
/// daily report's delivery from the bell; the server's own message for a refusal, a session that ends while the
/// dashboard is open, and the server's storage down for a moment.
final class OwnerFlowTests: XCTestCase {
  override func setUp() { continueAfterFailure = false }

  func testNeedsYouOpensLoadedRowsOfflineAndOnlyShowsAnErrorAfterRefresh() throws {
    let gates = Gates()
    defer { try? FileManager.default.removeItem(atPath: gates.path) }
    let app = launch(overview: nil, "-test-gates", gates.path)
    signIn(app)
    open(app, "owner-dashboard")
    let needs = card(app, "needs")
    gates.open("owner-dashboard-offline")
    needs.tap()
    let rows = app.buttons.matching(identifier: "owner-need")
    XCTAssertTrue(app.navigationBars["Needs you"].waitForExistence(timeout: 10))
    XCTAssertEqual(rows.count, 5)
    let problem = app.staticTexts["owner-message"]
    let retry = app.buttons["owner-again"]
    XCTAssertFalse(problem.waitForExistence(timeout: 3), "opening the loaded rows triggered a network error")
    XCTAssertFalse(retry.exists)

    let loaded = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
    loaded.name = "needs-you-loaded-offline"
    loaded.lifetime = .keepAlways
    add(loaded)

    let scroll = app.scrollViews["owner-section-scroll"]
    let start = scroll.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.28))
    let end = scroll.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.78))
    start.press(forDuration: 0.05, thenDragTo: end, withVelocity: .slow, thenHoldForDuration: 0.3)
    XCTAssertTrue(problem.waitForExistence(timeout: 5))
    XCTAssertEqual(problem.label, "Couldn’t refresh")
    XCTAssertEqual(retry.label, "Retry")
    XCTAssertEqual(rows.count, 5)

    let refresh = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
    refresh.name = "needs-you-refresh-failed"
    refresh.lifetime = .keepAlways
    add(refresh)

    try FileManager.default.removeItem(at: URL(fileURLWithPath: gates.path).appending(path: "owner-dashboard-offline"))
    retry.tap()
    XCTAssertTrue(problem.waitForNonExistence(timeout: 5))
    XCTAssertEqual(rows.count, 5)
  }

  /// The first screen as Design's board has it (14-15 Nov): five cards, each one tap into its page, then every page.
  func testTheOverviewShowsItsCardsAndEachOpensItsPage() {
    let app = launch("-owner-readers-return-visits")
    signIn(app)
    open(app, "owner-dashboard")
    XCTAssertTrue(app.navigationBars["Dashboard"].waitForExistence(timeout: 10), "not the dashboard")
    XCTAssertTrue(app.staticTexts["Wednesday 4 Nov · figures as of 16:00"].exists, "when the figures were read")
    // What needs the owner, counted: the first three, said whole, and how many more.
    let needs = card(app, "needs")
    XCTAssertTrue(needs.label.hasPrefix("Needs you, 5, needs fixing, Fish ID and chat are down, Every key resting, the first until Wed 4 Nov, 16:30., needs fixing, "), needs.label)
    XCTAssertTrue(needs.label.hasSuffix(", No new video guides, Since Tue 27 Oct, 3:17, needs fixing, "
                        + "2Hr Aquarist needs a browser check, 2Hr Aquarist since Wed 4 Nov, 5:00, waiting for you, 2 more"), needs.label)
    // New pages: the kinds' totals added up and what today added so far, then a line a kind.
    XCTAssertEqual(card(app, "pages").label, "Content · pages written, 1,132 written, 0 today, Species, 730, 0 today, Video guides, 0, 0 today, "
                   + "Guides, 310, 0 today, Plants, 92, 0 today")
    XCTAssertEqual(card(app, "readers").label, "Readers, 21, this week, −12% vs the same point last week, needs fixing")
    XCTAssertEqual(card(app, "shipped").label, "Shipped, 24 h, 3, 1 site · 1 app · 1 engine, Comments held for review now show on the owner's dashboard.")
    XCTAssertEqual(card(app, "cost").label, "Fish ID cost, this week, $0.63, 58 Claude calls")

    // The Needs card opens every one of them; the keys' opens their section at its heading.
    needs.tap()
    XCTAssertTrue(app.navigationBars["Needs you"].waitForExistence(timeout: 10), "the Needs card opened nothing")
    XCTAssertEqual(app.buttons.matching(identifier: "owner-need").count, 5, "a line each of what needs the owner")
    let key = app.buttons.matching(identifier: "owner-need").firstMatch
    XCTAssertTrue(key.label.hasPrefix("Fish ID and chat are down, Every key resting, the first until Wed 4 Nov, 16:30."), key.label)
    key.tap()
    let heading = app.staticTexts["Anthropic keys"]
    XCTAssertTrue(heading.waitForExistence(timeout: 10), "the section didn't open")
    XCTAssertTrue(becomesHittable(heading), "not at its heading")
    back(app)
    back(app)
    // Each other card opens its page.
    for (name, title) in [("pages", "Content and engine"), ("readers", "Readers"), ("shipped", "Changelog"), ("cost", "Fish ID")] {
      let c = card(app, name)
      repeatUntil(c.isHittable, times: 4) { app.swipeUp() }
      c.tap()
      XCTAssertTrue(app.navigationBars[title].waitForExistence(timeout: 10), "the \(name) card didn't open \(title)")
      if name == "readers" { checkReadersChart(app) }
      back(app)
      XCTAssertTrue(app.navigationBars["Dashboard"].waitForExistence(timeout: 10), "not back on the dashboard")
    }

    // Every page, grouped, each with its figure.
    let comments = page(app, "Comments")
    XCTAssertTrue(comments.label.hasPrefix("Comments, 5 held, waiting for you"), comments.label)
    XCTAssertEqual(app.buttons.matching(identifier: "owner-page").count, 15, "every page")
  }

  /// The cards from the overview's other replies: the readers' beacon down says so on the Readers card, and the engine
  /// quiet is the one thing that needs the owner.
  func testTheCardsSayWhatTheirPartCouldntRead() {
    var app = launch(overview: "dashboard: the readers' beacon down")
    signIn(app)
    open(app, "owner-dashboard")
    let readers = card(app, "readers")
    XCTAssertEqual(readers.label, "Readers, Reader count unavailable, Couldn’t load the readers’ beacon, needs fixing")
    XCTAssertTrue(card(app, "needs").label.hasPrefix("Needs you, 6, needs fixing, "), card(app, "needs").label)
    repeatUntil(readers.isHittable, times: 4) { app.swipeUp() }
    readers.tap()
    XCTAssertTrue(app.navigationBars["Scoreboard"].waitForExistence(timeout: 10))
    app.terminate()
    app = launch(overview: "dashboard: the engine quiet")
    signIn(app)
    open(app, "owner-dashboard")
    XCTAssertEqual(card(app, "needs").label, "Needs you, 1, needs fixing, Nothing new published, Since Tue 3 Nov, 3:17, needs fixing")
    XCTAssertTrue(card(app, "pages").label.hasPrefix("Content · pages written, 1,132 written, 0 today, "), card(app, "pages").label)
  }

  func testMissingFiguresStayUnavailableAndCardsKeepTheirSectionLinks() {
    let app = launch(overview: "dashboard: missing figures and links")
    signIn(app)
    open(app, "owner-dashboard")
    XCTAssertEqual(card(app, "readers").label, "Readers, Reader count unavailable")
    XCTAssertEqual(card(app, "pages").label,
                   "Content · pages written, 1,132 written, Today’s total unavailable, Species, 730, 0 today, "
                   + "Video guides, 0, 0 today, Guides, 310, 0 today, Plants, 92")
    for (name, title) in [("readers", "Readers"), ("shipped", "Changelog"), ("cost", "Fish ID")] {
      let destination = card(app, name)
      repeatUntil(destination.isHittable, times: 4) { app.swipeUp() }
      destination.tap()
      XCTAssertTrue(app.navigationBars[title].waitForExistence(timeout: 10), "the \(name) card didn't open \(title)")
      if name == "readers" {
        XCTAssertTrue(app.descendants(matching: .any)["owner-chart-columns"].firstMatch.waitForExistence(timeout: 10))
        XCTAssertFalse(app.staticTexts["Return visits"].exists)
      }
      back(app)
    }
  }

  func testTheWrittenTotalIsUnavailableWhenAKindHasNoCount() {
    let app = launch(overview: "dashboard: missing publishing total")
    signIn(app)
    open(app, "owner-dashboard")
    let content = card(app, "pages")
    let pages = content.label
    XCTAssertTrue(pages.hasPrefix("Content · pages written, Written total unavailable, 0 today"), pages)
    XCTAssertTrue(pages.contains("Species, 730, 0 today"), pages)
    XCTAssertTrue(pages.contains("Video guides, 0, 0 today"), pages)
    XCTAssertTrue(pages.contains("Guides, 310, 0 today"), pages)
    XCTAssertTrue(pages.contains("Plants, total unavailable, 0 today"), pages)
    XCTAssertTrue((content.value as? String ?? "").contains("Plants:"))
  }

  func testPublishingReportsALossWithoutUsingTheBarHeight() {
    let app = launch(overview: "dashboard: publishing loss")
    signIn(app)
    open(app, "owner-dashboard")
    let pages = card(app, "pages")
    XCTAssertTrue(pages.label.hasPrefix("Content · pages written, 1,132 written, -2 today"), pages.label)
    XCTAssertTrue(pages.label.contains("Species, 730, -2 today"), pages.label)
    XCTAssertTrue((pages.value as? String ?? "").contains("2 fewer"))
  }

  func testVoiceOverReadsTheReadersSubtitle() {
    let app = launch(overview: "dashboard: publishing loss")
    signIn(app)
    open(app, "owner-dashboard")
    let readers = card(app, "readers")
    XCTAssertTrue(readers.label.hasSuffix("App and web"), readers.label)
    XCTAssertTrue(app.buttons["owner-card-readers"].isHittable)
  }

  func testPublishingUsesTheOpenDayBeforeTheNightlySave() {
    let app = launch(overview: "dashboard: before the nightly publishing save")
    signIn(app)
    open(app, "owner-dashboard")
    XCTAssertTrue(app.staticTexts["Thursday 5 Nov · figures as of 2:00"].exists)
    let pages = card(app, "pages").label
    XCTAssertTrue(pages.hasPrefix("Content · pages written, 1,133 written, +2 on Wed 4 Nov"), pages)
    XCTAssertTrue(pages.contains("Species, 730, +2 on Wed 4 Nov"), pages)
  }

  func testVoiceOverCanReadTheTwoGuideTrendsAndOpenContent() throws {
    let app = launch(overview: "dashboard: before the nightly publishing save")
    signIn(app)
    open(app, "owner-dashboard")
    let pages = card(app, "pages")
    let trends = pages.value as? String ?? ""
    let start = try XCTUnwrap(trends.range(of: "Video guides: "))
    let end = try XCTUnwrap(trends.range(of: ". Guides: "))
    XCTAssertLessThan(start.upperBound, end.lowerBound)
    XCTAssertTrue(trends[start.upperBound..<end.lowerBound].contains("Tue 3 Nov, +1 video guide"), trends)
    XCTAssertTrue(trends[end.upperBound...].contains("Tue 3 Nov, +5 guides"), trends)
    pages.tap()
    XCTAssertTrue(app.navigationBars["Content and engine"].waitForExistence(timeout: 10))
  }

  /// v2, the app's look (the owner, 8 Nov): the dashboard opens from its profile button, as from v1's.
  func testTheDashboardOpensInV2() {
    let app = launch("-v2", "YES")
    signIn(app)
    open(app, "owner-dashboard")
    XCTAssertTrue(app.navigationBars["Dashboard"].waitForExistence(timeout: 10), "not the dashboard")
    for name in ["needs", "pages", "readers", "shipped", "cost"] { XCTAssertTrue(card(app, name).exists, "no \(name) card") }
    card(app, "cost").tap()
    XCTAssertTrue(app.navigationBars["Fish ID"].waitForExistence(timeout: 10), "the cost card didn't open its page")
  }

  /// The report button remains accessible without covering the overview's cards or its final row.
  func testTheReportButtonClearsTheDashboardCardsAndLastRow() {
    let app = launch()
    signIn(app)
    open(app, "owner-dashboard")
    XCTAssertTrue(app.buttons["owner-card-needs"].waitForExistence(timeout: 10), "the overview didn't load")
    let button = app.buttons["owner-report"]
    XCTAssertTrue(button.waitForExistence(timeout: 10), "no report button")
    let needs = card(app, "needs")
    XCTAssertLessThanOrEqual(button.frame.maxY, needs.frame.minY, "the report button covers the first card")
    let last = app.buttons.matching(identifier: "owner-page").allElementsBoundByIndex.last
    guard let last else { return XCTFail("no pages") }
    repeatUntil(last.isHittable, times: 12) { app.swipeUp() }
    XCTAssertTrue(last.isHittable, "the last row can't be reached")
    XCTAssertFalse(last.frame.intersects(button.frame), "the report button covers the last row")
  }

  func testNothingNeedingTheOwnerSaysSoInOneLine() {
    let app = launch("-owner-overview", "dashboard: nothing needs you")
    signIn(app)
    open(app, "owner-dashboard")
    let needs = card(app, "needs")
    XCTAssertEqual(needs.label, "Needs you, Nothing needs you right now, good, You hid a comment on Ikan neon (Indonesian), Wed 4 Nov, 8:00")
    // Its page: the line in one.
    needs.tap()
    XCTAssertTrue(app.descendants(matching: .any)["owner-needs-empty"].waitForExistence(timeout: 10), "not said in one line")
    XCTAssertFalse(app.buttons["owner-need"].exists)
    // Under it, the owner's last action, which opens the section it was in.
    let last = app.buttons["owner-last-action"]
    XCTAssertTrue(last.exists, "no last action")
    XCTAssertEqual(last.label, "You hid a comment on Ikan neon (Indonesian), Wed 4 Nov, 8:00")
    last.tap()
    XCTAssertTrue(app.segmentedControls["owner-comment-filter"].waitForExistence(timeout: 10), "its section didn't open")
  }

  /// The owner asked for a bar's own figures on a phone: a tap on a column, or a finger dragged across, reads that day,
  /// in a label over it.
  func testTappingOrDraggingAcrossAChartReadsThatDay() {
    let app = launch()
    signIn(app)
    open(app, "owner-dashboard")
    section(app, "Calls and keys")
    let chart = app.descendants(matching: .any).matching(identifier: "owner-chart")
      .containing(NSPredicate(format: "label == 'Calls by day'")).firstMatch
    let columns = chart.descendants(matching: .any)["owner-chart-columns"], day = chart.descendants(matching: .any)["owner-chart-day"]
    XCTAssertTrue(columns.waitForExistence(timeout: 10), "no chart")
    // All of it on screen, not just its top: a finger at its middle must be on the screen.
    let screen = app.windows.firstMatch.frame
    let shown = { columns.isHittable && columns.frame.maxY < screen.maxY - 60 }
    repeatUntil(shown(), times: 6) { app.swipeUp(velocity: .slow) }
    XCTAssertTrue(shown(), "the chart isn't on screen")
    // A finger that starts on the chart and goes up scrolls the page, as anywhere else.
    let top = columns.frame.minY
    let chartStart = columns.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.6))
    chartStart.press(forDuration: 0.05, thenDragTo: chartStart.withOffset(CGVector(dx: 0, dy: -220)))
    XCTAssertLessThan(columns.frame.minY, top - 100, "the page didn't scroll from the chart")
    // Back where it was, by as much as it went, with a finger below the chart held at the end so the page doesn't coast:
    // a chart scrolled up but still "on screen" can have its columns under the navigation bar, where a tap misses them.
    let below = app.windows.firstMatch.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.45))
    below.press(forDuration: 0.05, thenDragTo: below.withOffset(CGVector(dx: 0, dy: top - columns.frame.minY)), withVelocity: .slow, thenHoldForDuration: 0.3)
    XCTAssertTrue(shown() && abs(columns.frame.minY - top) < 40, "the chart isn't back where it was: \(columns.frame.minY) for \(top)")
    // Untouched: today, the third of its week's seven, not over yet.
    XCTAssertTrue(reads(day, "17 named", "Wed 4 Nov, so far"), day.label)
    let at = { (i: Double) in columns.coordinate(withNormalizedOffset: CGVector(dx: (i + 0.5) / 7, dy: 0.8)) }
    // A tap on the first column: its day and figures.
    at(0).tap()
    XCTAssertTrue(reads(day, "24 named", "Mon 2 Nov"), day.label)
    // A finger pressed there and dragged to the second: the column under it.
    at(0).press(forDuration: 0.1, thenDragTo: at(1))
    XCTAssertTrue(reads(day, "16 named", "Tue 3 Nov"), day.label)
  }

  private func checkReadersChart(_ app: XCUIApplication) {
    XCTAssertTrue(app.staticTexts["The last 14 days · Wed 4 Nov so far"].waitForExistence(timeout: 10))
    let total = app.descendants(matching: .any)["owner-figure"].firstMatch
    XCTAssertTrue(total.label.contains("610 of 1,240 tabs"), total.label)

    let columns = app.descendants(matching: .any)["owner-chart-columns"].firstMatch
    XCTAssertTrue(columns.isHittable)
    XCTAssertTrue(app.navigationBars["Readers"].buttons["owner-report"].isHittable)
    XCTAssertTrue((columns.value as? String ?? "").contains("56 readers, Wed 4 Nov, so far · 109 tabs"))
    columns.coordinate(withNormalizedOffset: CGVector(dx: 7.5 / 14, dy: 0.5)).tap()
    let picked = NSPredicate(format: "value CONTAINS %@", "44 readers, Thu 29 Oct · 91 tabs")
    XCTAssertEqual(
      XCTWaiter.wait(for: [XCTNSPredicateExpectation(predicate: picked, object: columns)], timeout: 5),
      .completed
    )
    let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
    shot.name = "readers-picked-day"
    shot.lifetime = .keepAlways
    add(shot)

    let scroll = app.scrollViews["owner-section-scroll"]
    let start = scroll.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.28))
    let end = scroll.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.78))
    start.press(forDuration: 0.05, thenDragTo: end, withVelocity: .slow, thenHoldForDuration: 0.3)
    let today = NSPredicate(format: "value CONTAINS %@", "56 readers, Wed 4 Nov, so far · 109 tabs")
    XCTAssertEqual(XCTWaiter.wait(for: [XCTNSPredicateExpectation(predicate: today, object: columns)], timeout: 10), .completed)

    let google = app.descendants(matching: .any).matching(NSPredicate(format: "label BEGINSWITH %@", "Google, 420 · 800 tabs")).firstMatch
    XCTAssertTrue(google.waitForExistence(timeout: 5))
    XCTAssertEqual(google.value as? String, "69% of readers")

    let returnVisits = app.staticTexts["Return visits"]
    repeatUntil(returnVisits.isHittable, times: 6) { app.swipeUp(velocity: .slow) }
    XCTAssertTrue(returnVisits.isHittable)
    let landingPage = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "/ca/ca-neon/, 3 returning visitors")).firstMatch
    repeatUntil(landingPage.isHittable, times: 6) { app.swipeUp(velocity: .slow) }
    XCTAssertTrue(landingPage.isHittable)
    landingPage.tap()
    XCTAssertTrue(app.navigationBars["Cá neon"].waitForExistence(timeout: 10))
    back(app)
    XCTAssertTrue(app.navigationBars["Readers"].waitForExistence(timeout: 10))
  }

  func testReadersBackKeepsThePickedDay() {
    let app = launch("-owner-readers-ranked-neon")
    openReaders(app)
    let columns = app.descendants(matching: .any)["owner-chart-columns"].firstMatch
    XCTAssertTrue(columns.waitForExistence(timeout: 10))
    XCTAssertTrue(columns.isHittable)
    columns.coordinate(withNormalizedOffset: CGVector(dx: 7.5 / 14, dy: 0.5)).tap()
    let picked = NSPredicate(format: "value CONTAINS %@", "44 readers, Thu 29 Oct · 91 tabs")
    XCTAssertEqual(XCTWaiter.wait(for: [XCTNSPredicateExpectation(predicate: picked, object: columns)], timeout: 5), .completed)

    rankedNeon(app).tap()
    XCTAssertTrue(app.navigationBars["Cá neon"].waitForExistence(timeout: 10))
    back(app)
    XCTAssertTrue(app.navigationBars["Readers"].waitForExistence(timeout: 10))
    let scroll = app.scrollViews["owner-section-scroll"]
    repeatUntil(columns.exists && columns.isHittable, times: 8) { scroll.swipeDown(velocity: .slow) }
    XCTAssertTrue(columns.isHittable, "the chart didn't return")
    XCTAssertEqual(XCTWaiter.wait(for: [XCTNSPredicateExpectation(predicate: picked, object: columns)], timeout: 5), .completed,
                   "Back reset the chosen day")
  }

  func testReadersBackRestoresTheRankedRowInPlace() {
    let gates = Gates()
    defer { try? FileManager.default.removeItem(atPath: gates.path) }
    let app = launch("-owner-readers-ranked-neon", "-test-gates", gates.path)
    openReaders(app)
    let chart = app.descendants(matching: .any)["owner-chart-columns"].firstMatch
    XCTAssertTrue(chart.waitForExistence(timeout: 10))
    let initialY = chart.frame.minY
    let scroll = app.scrollViews["owner-section-scroll"]
    let start = scroll.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.78))
    let end = scroll.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.60))
    start.press(forDuration: 0.05, thenDragTo: end, withVelocity: .slow, thenHoldForDuration: 0.3)
    XCTAssertTrue(chart.exists)
    XCTAssertLessThan(chart.frame.minY, initialY - 40, "the test must leave the top before opening the ranked row")
    let row = rankedNeon(app)
    let position = row.frame.midY
    row.tap()
    XCTAssertTrue(app.navigationBars["Cá neon"].waitForExistence(timeout: 10))
    // The loaded reply still owns the scroll view. A new read would get a 404 and remove its rows.
    gates.open("owner-readers-not-found")
    back(app)
    XCTAssertTrue(app.navigationBars["Readers"].waitForExistence(timeout: 10))
    XCTAssertFalse(app.staticTexts["owner-message"].waitForExistence(timeout: 5), "Back tried to read Readers again")
    XCTAssertTrue(row.isHittable, "Back didn't restore the ranked row")
    XCTAssertEqual(row.frame.midY, position, accuracy: 8, "the ranked row moved after Back")
  }

  func testTheFishFromReadersOpensItsChat() {
    let app = launch("-owner-readers-ranked-neon")
    openReaders(app)
    rankedNeon(app).tap()
    XCTAssertTrue(app.navigationBars["Cá neon"].waitForExistence(timeout: 10))
    let entry = app.descendants(matching: .any)["chat-entry"].firstMatch
    XCTAssertTrue(entry.waitForExistence(timeout: 10))
    repeatUntil(entry.isHittable, times: 8) { app.swipeUp(velocity: .slow) }
    XCTAssertTrue(entry.isHittable)
    entry.tap()
    let about = app.descendants(matching: .any)["chat-about"].firstMatch
    XCTAssertTrue(about.waitForExistence(timeout: 10), "the fish's chat didn't open from the account sheet")
    XCTAssertTrue(about.label.contains("Về: Cá neon"), about.label)
    back(app)
    XCTAssertTrue(app.navigationBars["Cá neon"].waitForExistence(timeout: 10))
  }

  private func openReaders(_ app: XCUIApplication) {
    signIn(app)
    open(app, "owner-dashboard")
    let readers = card(app, "readers")
    repeatUntil(readers.isHittable, times: 4) { app.swipeUp(velocity: .slow) }
    XCTAssertTrue(readers.isHittable)
    readers.tap()
    XCTAssertTrue(app.navigationBars["Readers"].waitForExistence(timeout: 10))
  }

  private func rankedNeon(_ app: XCUIApplication) -> XCUIElement {
    let row = app.buttons.matching(NSPredicate(format: "label == %@", "/ca/ca-neon/, 421 views")).firstMatch
    let scroll = app.scrollViews["owner-section-scroll"]
    XCTAssertTrue(scroll.waitForExistence(timeout: 10))
    repeatUntil(row.exists && row.isHittable, times: 12) { scroll.swipeUp(velocity: .slow) }
    XCTAssertTrue(row.isHittable, "the ranked fish page didn't reach the screen")
    return row
  }

  /// A review's notes (some 4 KB on the site, a note a line) show two lines until tapped, and the review's line always.
  func testALongCellShowsTwoLinesUntilTapped() {
    let app = launch()
    signIn(app)
    open(app, "owner-dashboard")
    section(app, "Content and engine")
    // The video guide's three notes, the third with `&` and `<don't>` in it, as written; the review's line said too.
    let notes = app.buttons.matching(NSPredicate(format: "identifier == 'owner-fold' AND label CONTAINS 'Phụ đề tự động' AND label CONTAINS %@",
                                                 "Keep them hedged & <don't> give")).firstMatch
    XCTAssertTrue(notes.waitForExistence(timeout: 10), "no notes cell")
    XCTAssertTrue(notes.label.contains("Review of the video guide, 3 Nov · 3 notes"), notes.label)
    XCTAssertEqual(notes.value as? String, "More")
    // Down the section to its table, then across it to the notes' column: dragged and held, never flung, so it isn't
    // scrolled past.
    let window = app.windows.firstMatch.frame
    func drag(_ from: CGVector, _ by: CGVector) {
      let start = app.coordinate(withNormalizedOffset: .zero).withOffset(from)
      start.press(forDuration: 0.05, thenDragTo: start.withOffset(by), withVelocity: .fast, thenHoldForDuration: 0.1)
    }
    repeatUntil(notes.isHittable, times: 24) {
      let f = notes.frame
      if f.minY > window.maxY - 200 { drag(CGVector(dx: window.midX, dy: window.height * 0.7), CGVector(dx: 0, dy: -window.height * 0.4)) }
      else if f.minY < window.minY + 160 { drag(CGVector(dx: window.midX, dy: window.height * 0.3), CGVector(dx: 0, dy: window.height * 0.3)) }
      else { drag(CGVector(dx: window.width * 0.85, dy: f.minY + 10), CGVector(dx: -window.width * 0.6, dy: 0)) }
    }
    XCTAssertTrue(notes.isHittable, "the notes cell isn't on screen")
    let folded = notes.frame.height
    // Tapped near its top, which stays put as it opens downwards.
    notes.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.1)).tap()
    let opened = expectation(for: NSPredicate(format: "value == 'Less'"), evaluatedWith: notes)
    wait(for: [opened], timeout: 5)
    XCTAssertGreaterThan(notes.frame.height, folded * 2, "not all of it")
    notes.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.1)).tap()
    let closed = expectation(for: NSPredicate(format: "value == 'More'"), evaluatedWith: notes)
    wait(for: [closed], timeout: 5)
    XCTAssertEqual(notes.frame.height, folded, accuracy: 1, "not two lines again")
  }

  /// Content and engine wraps its heading across 2 lines at the largest text without truncating in the nav bar,
  /// draws the Quality summary as key-value rows, and reveals the inline bar title once scrolled past.
  func testContentAndEngineWrapsItsHeadingAtTheLargestTextAndShowsItInTheBarWhenScrolled() {
    let app = launch("-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL")
    signIn(app)
    open(app, "owner-dashboard")
    let pages = card(app, "pages")
    repeatUntil(pages.isHittable, times: 12) { app.swipeUp(velocity: .slow) }
    pages.tap()

    let buildNote = app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH %@", "From the build of")).firstMatch
    XCTAssertTrue(buildNote.waitForExistence(timeout: 10), "Content and engine didn't load")

    let scroll = app.scrollViews["owner-section-scroll"]
    let heading = scroll.staticTexts["Content and engine"]
    XCTAssertTrue(heading.waitForExistence(timeout: 5), "Content and engine heading should render in the scroll view at AX5")
    XCTAssertTrue(heading.isHittable, "the AX5 heading isn't visible at rest")
    // Single-line AX5 largeTitle is ~60-75 pt tall; two wrapped lines are well over 100 pt.
    XCTAssertGreaterThan(heading.frame.height, 100, "Content and engine did not wrap to 2 lines at AX5 (height \(heading.frame.height))")
    XCTAssertLessThan(heading.frame.maxY, buildNote.frame.minY + 4, "heading should sit above the build note")
    XCTAssertFalse(app.navigationBars["Content and engine"].exists, "inline bar duplicated the title while the top heading is visible")

    for (key, expected) in [
      ("Pages with data", "Pages with data, 120"),
      ("Ranked", "Ranked, 34, 20+ tabs or 100+ impressions in 28 days"),
      ("Search Console", "Search Console, 2026-10-10 to 2026-11-06"),
    ] {
      let row = figure(app, key)
      repeatUntil(row.exists && row.isHittable, times: 10) { scroll.swipeUp(velocity: .slow) }
      XCTAssertTrue(row.exists, "missing Quality summary row \(key)")
      XCTAssertEqual(row.label, expected)
    }

    let inlineBar = app.navigationBars["Content and engine"]
    repeatUntil(inlineBar.exists, times: 6) { scroll.swipeUp(velocity: .slow) }
    XCTAssertTrue(inlineBar.exists, "inline bar didn't show Content and engine once scrolled past the heading")

    repeatUntil(heading.exists && heading.isHittable && !inlineBar.exists, times: 14) { scroll.swipeDown(velocity: .slow) }
    XCTAssertTrue(heading.isHittable, "scrolling back didn't restore the top heading")
    XCTAssertFalse(inlineBar.exists, "inline bar didn't clear after scrolling back to top")
  }

  /// Fish ID for another period, from the bar's menu: every figure of the page is for it.
  func testThePeriodMenuReadsTheSectionForThatPeriod() {
    let app = launch()
    signIn(app)
    open(app, "owner-dashboard")
    section(app, "Calls and keys")
    let menu = app.buttons["owner-period"]
    XCTAssertTrue(menu.waitForExistence(timeout: 10), "no period menu")
    XCTAssertEqual(menu.value as? String, "This week")
    XCTAssertTrue(figure(app, "Claude calls, 58").exists, figure(app, "Claude calls").label)
    menu.tap()
    app.buttons["30 days"].tap()
    XCTAssertTrue(figure(app, "Claude calls, 570").waitForExistence(timeout: 10), "not read for 30 days")
    XCTAssertEqual(menu.value as? String, "30 days")
  }

  /// A folded table opens its rows on a page of its own; a long one shows its first 50 rows and reads the rest on asking.
  func testAFoldedTableOpensItsRowsAndALongOneReadsTheRest() {
    let app = launch()
    signIn(app)
    open(app, "owner-dashboard")
    section(app, "Calls and keys")
    XCTAssertTrue(folded(app, "Since 7:00, in detail").waitForExistence(timeout: 10), "no folded table")
    app.scrollToAndTap("owner-folded")
    XCTAssertTrue(app.navigationBars["Since 7:00, in detail"].waitForExistence(timeout: 10), "its page didn't open")
    XCTAssertTrue(app.descendants(matching: .any)["owner-table"].waitForExistence(timeout: 10), "its rows weren't read")
    XCTAssertTrue(app.staticTexts["Fell back to one call"].exists, "not its rows")
    back(app)

    // Every request this week: 50, then the other 9.
    let requests = folded(app, "Every request")
    repeatUntil(requests.exists && requests.isHittable, times: 10) { app.swipeUp(velocity: .slow) }
    requests.tap()
    XCTAssertTrue(app.navigationBars["Every request"].waitForExistence(timeout: 10), "its page didn't open")
    let more = app.buttons["owner-more"]
    XCTAssertTrue(more.waitForExistence(timeout: 10), "no more to read")
    repeatUntil(more.isHittable, times: 30) { app.swipeUp() }
    XCTAssertEqual(more.label, "Show 9 more of 59")
    XCTAssertFalse(app.staticTexts["Mon 2 Nov, 0:30"].exists, "the last row before it was read")
    more.tap()
    let last = app.staticTexts["Mon 2 Nov, 0:30"]
    XCTAssertTrue(last.waitForExistence(timeout: 10), "the rest weren't read")
    XCTAssertFalse(more.exists, "more to read after the last page")
  }

  /// Comments: held ones first, shown or hidden by the owner, a hidden one shown again; each filter with its count.
  func testCommentsAreShownHiddenAndShownAgain() {
    let app = launch()
    signIn(app)
    open(app, "owner-dashboard")
    section(app, "Comments")
    let filter = app.segmentedControls["owner-comment-filter"]
    XCTAssertTrue(filter.waitForExistence(timeout: 10), "no filter")
    XCTAssertTrue(filter.buttons["Held · 5"].isSelected, "not the held ones first")
    let held = comment(app, "banhmi_fish")
    XCTAssertTrue(held.exists)
    XCTAssertTrue(held.descendants(matching: .any)["owner-comment-reason"].label.contains("Held when posted: it has “zalo:”, a blocked term"))
    XCTAssertEqual(app.descendants(matching: .any).matching(identifier: "owner-comment").count, 3)
    XCTAssertFalse(app.staticTexts["Held"].exists, "a Held badge under the Held filter")
    // The other two held, 50 at a time, said as how many are left.
    let more = app.buttons["owner-more"]
    repeatUntil(more.exists && more.isHittable, times: 6) { app.swipeUp() }
    XCTAssertEqual(more.label, "Show 2 more of 5")
    more.tap()
    XCTAssertTrue(comment(app, "Reader 00").waitForExistence(timeout: 10), "the rest weren't read")
    XCTAssertTrue(comment(app, "Reader 00").staticTexts["a page no longer on the site"].exists)

    // Shown: it leaves the held ones, and the counts follow.
    repeatUntil(filter.isHittable, times: 6) { app.swipeDown() }
    held.buttons["Show"].tap()
    XCTAssertTrue(filter.buttons["Held · 4"].waitForExistence(timeout: 10), "the held count didn't follow")
    XCTAssertTrue(filter.buttons["Shown · 21"].exists)
    XCTAssertFalse(comment(app, "banhmi_fish").exists, "still held")
    filter.buttons["Shown · 21"].tap()
    let shown = comment(app, "banhmi_fish")
    XCTAssertTrue(shown.waitForExistence(timeout: 10), "not among the shown")
    XCTAssertTrue(shown.descendants(matching: .any)["owner-comment-reason"].label.contains("Shown by the owner"))

    // Hidden, then shown again.
    shown.buttons["Hide"].tap()
    XCTAssertTrue(filter.buttons["Hidden · 3"].waitForExistence(timeout: 10), "the hidden count didn't follow")
    filter.buttons["Hidden · 3"].tap()
    let hidden = comment(app, "banhmi_fish")
    XCTAssertTrue(hidden.waitForExistence(timeout: 10), "not among the hidden")
    // The one hidden more than 30 days ago can't be shown again: no button.
    XCTAssertFalse(comment(app, "Bình").buttons["owner-action"].exists)
    hidden.buttons["Show again"].tap()
    XCTAssertTrue(filter.buttons["Hidden · 2"].waitForExistence(timeout: 10))
    XCTAssertFalse(comment(app, "banhmi_fish").exists)
  }

  func testRemovingAReadersPhotoAsksFirst() throws {
    let app = launch()
    signIn(app)
    open(app, "owner-dashboard")
    section(app, "Reader photos")
    // The waiting photo has Approve. The other card's Remove can come first in accessibility order.
    let approve = app.buttons.matching(NSPredicate(format: "identifier == 'owner-action' AND label == 'Approve'")).firstMatch
    XCTAssertTrue(approve.waitForExistence(timeout: 10), "no photo waiting")
    let midpoint = app.frame.midX
    let approvalFrame = approve.frame
    let removes = app.buttons.matching(NSPredicate(format: "identifier == 'owner-action' AND label == 'Remove'"))
    let remove = try XCTUnwrap(removes.allElementsBoundByIndex
      .filter { ($0.frame.midX < midpoint) == (approvalFrame.midX < midpoint) }
      .min { abs($0.frame.midY - approvalFrame.midY) < abs($1.frame.midY - approvalFrame.midY) },
      "no Remove on the waiting photo's card")
    let otherPhoto = text(app, "label CONTAINS 'breed:betta-halfmoon' AND label CONTAINS 'Approved · goes up at the next pass'")
    XCTAssertTrue(otherPhoto.exists, "the other waiting card wasn't there")
    remove.tap()
    // Asked first, and nothing gone before the answer.
    XCTAssertTrue(app.staticTexts["This can't be undone."].waitForExistence(timeout: 5), "removed without asking")
    XCTAssertTrue(approve.exists, "removed before the answer")
    app.buttons.matching(NSPredicate(format: "label == 'Remove' AND identifier != 'owner-action'")).firstMatch.tap()
    let gone = expectation(for: NSPredicate(format: "exists == false"), evaluatedWith: approve)
    wait(for: [gone], timeout: 10)
    XCTAssertTrue(otherPhoto.exists, "removed the other photo")
  }

  func testTheOwnerApprovesAReadersPhoto() {
    let app = launch()
    signIn(app)
    open(app, "owner-dashboard")
    section(app, "Reader photos")
    let approve = app.buttons.matching(NSPredicate(format: "identifier == 'owner-action' AND label == 'Approve'")).firstMatch
    XCTAssertTrue(approve.waitForExistence(timeout: 10), "no photo waiting")
    // Lan's photo, the one waiting to be approved.
    let approved = text(app, "label BEGINSWITH 'Lan' AND label CONTAINS 'Approved · goes up at the next pass'")
    XCTAssertFalse(approved.exists)
    approve.tap()
    // Read again: the photo approved is marked so, and has nothing more to approve.
    XCTAssertTrue(approved.waitForExistence(timeout: 10), "not marked approved")
    XCTAssertFalse(approve.exists, "still waiting to be approved")
  }

  func testHidesAPageThenBringsItBack() {
    let app = launch()
    signIn(app)
    open(app, "owner-dashboard")
    section(app, "Hidden pages")
    hide(app, "/ca/ca-y/", note: "sai loài")
    let page = text(app, "label BEGINSWITH '/ca/ca-y/'")
    XCTAssertTrue(page.waitForExistence(timeout: 10), "not listed as hidden")
    XCTAssertTrue(page.label.contains("sai loài"), page.label)
    // The newest first: its "Show again".
    let again = app.buttons.matching(NSPredicate(format: "identifier == 'owner-action' AND label == 'Show again'")).firstMatch
    XCTAssertEqual(app.buttons.matching(NSPredicate(format: "identifier == 'owner-action' AND label == 'Show again'")).count, 3)
    again.tap()
    let gone = expectation(for: NSPredicate(format: "exists == false"), evaluatedWith: page)
    wait(for: [gone], timeout: 10)
    XCTAssertTrue(text(app, "label BEGINSWITH '/ca/ca-x/'").exists, "the others stay hidden")
  }

  func testARefusedButtonShowsTheServersMessage() {
    let app = launch()
    signIn(app)
    open(app, "owner-dashboard")
    section(app, "Hidden pages")
    hide(app, "/")
    let said = app.staticTexts["owner-message"]
    XCTAssertTrue(said.waitForExistence(timeout: 10), "nothing said")
    // The Worker's own words, as the contract's vector has them ("hide the home page"): English since its version 2.
    XCTAssertEqual(said.label, "Only one page of the site can be hidden, and not the home page.")
  }

  /// The bell: the daily report's email turned off, kept off when the bell is opened again, then on again.
  func testTheOwnerTurnsTheDailyReportsEmailOffThenOnAgain() {
    let app = launch()
    signIn(app)
    open(app, "owner-dashboard")
    var email = delivery(app)["owner-email"]
    XCTAssertTrue(becomes(email, "1"), "email isn't said on")
    email.coordinate(withNormalizedOffset: CGVector(dx: 0.92, dy: 0.5)).tap()
    XCTAssertTrue(becomes(email, "0"), "not off")
    app.buttons["Done"].tap()
    email = delivery(app)["owner-email"]
    XCTAssertTrue(becomes(email, "0"), "not kept off")
    email.coordinate(withNormalizedOffset: CGVector(dx: 0.92, dy: 0.5)).tap()
    XCTAssertTrue(becomes(email, "1"), "not on again")
  }

  func testStorageDownSaysSoAndTriesAgain() {
    let app = launch("-owner-storage-down")
    signIn(app)
    open(app, "owner-dashboard")
    section(app, "Readers")
    let said = app.staticTexts["owner-message"]
    XCTAssertTrue(said.waitForExistence(timeout: 10), "nothing said")
    // As the contract's vector "storage down" has it: English since its version 2.
    XCTAssertEqual(said.label, "Couldn't do that just now: the server couldn't read or write its storage. Try again later.")
    app.buttons["owner-again"].tap()
    XCTAssertTrue(app.descendants(matching: .any)["owner-chart"].firstMatch.waitForExistence(timeout: 10), "the section didn't come")
    XCTAssertFalse(said.exists)
  }

  /// The daily report's notifications on this phone, from the bell: off at first (the site sends none to phones);
  /// turned on (iOS asks, the first time on this simulator) and allowed, they're on here and at the site, and stay on
  /// when the bell is opened again (the token itself, which the simulator doesn't get, is the kit's to test:
  /// OwnerPushTests); turned off again.
  func testTheReportsNotificationsAreTurnedOnHereOnceIOSAllowsThem() {
    let app = launch()
    signIn(app)
    open(app, "owner-dashboard")
    var row = delivery(app)["owner-push"]
    XCTAssertTrue(row.waitForExistence(timeout: 10), "no notifications row")
    XCTAssertEqual(row.value as? String, "0")
    // The switch itself, at the row's end (the words are the label's).
    row.coordinate(withNormalizedOffset: CGVector(dx: 0.92, dy: 0.5)).tap()
    let ask = XCUIApplication(bundleIdentifier: "com.apple.springboard").alerts.firstMatch
    if ask.waitForExistence(timeout: 5) { ask.buttons.element(boundBy: ask.buttons.count - 1).tap() }
    XCTAssertTrue(becomes(row, "1"), "not on")
    // What the app and the site keep, not the switch's own state: the bell opened again.
    app.buttons["Done"].tap()
    row = delivery(app)["owner-push"]
    XCTAssertTrue(becomes(row, "1"), "not kept on")
    row.coordinate(withNormalizedOffset: CGVector(dx: 0.92, dy: 0.5)).tap()
    XCTAssertTrue(becomes(row, "0"), "not off")
  }

  func testAnotherAccountSeesNoDashboard() {
    // The stand-in's owner is another account: this one's overview answers 404.
    let app = launch(owner: "someone-else")
    signIn(app)
    // The dashboard asked about this account and was told it isn't the owner's: then no row.
    let told = expectation(for: NSPredicate(format: "value == 'not owner'"), evaluatedWith: app.buttons["sync-now"])
    wait(for: [told], timeout: 10)
    XCTAssertFalse(app.descendants(matching: .any)["owner-dashboard"].exists, "a dashboard row for an account that isn't the owner's")
  }

  func testASessionEndingWhileTheDashboardIsOpenAsksToSignInAgainAndKeepsTheRow() {
    let app = launch("-owner-session-ends")
    signIn(app)
    open(app, "owner-dashboard")
    section(app, "Readers")
    let said = app.staticTexts["owner-message"]
    XCTAssertTrue(said.waitForExistence(timeout: 10), "nothing said")
    XCTAssertEqual(said.label, "Your session has ended: sign in again to see the dashboard.")
    back(app)
    back(app)

    // Signed out as a sync told the same is; the row stays, saying why it can't open. Under the ways to sign in, out of
    // view until scrolled to: the list makes its rows as they come into view.
    let row = app.descendants(matching: .any)["owner-dashboard"].firstMatch
    repeatUntil(row.exists, times: 6) { app.swipeUp() }
    XCTAssertTrue(row.waitForExistence(timeout: 5), "the row went")
    XCTAssertTrue(row.label.contains("đăng nhập lại"), row.label)
    let ended = app.staticTexts["session-ended"]
    XCTAssertTrue(ended.waitForExistence(timeout: 5))
    XCTAssertEqual(ended.label, "Phiên đăng nhập đã hết. Lần trước bạn đăng nhập bằng Apple.")

    // Signed in again (its button back up the list): the dashboard opens as before.
    repeatUntil(app.descendants(matching: .any)["apple-sign-in"].firstMatch.exists, times: 6) { app.swipeDown() }
    signIn(app)
    let plain = expectation(for: NSPredicate(format: "NOT (label CONTAINS 'đăng nhập lại')"), evaluatedWith: row)
    wait(for: [plain], timeout: 10)
    open(app, "owner-dashboard")
    section(app, "Readers")
    XCTAssertTrue(app.descendants(matching: .any)["owner-chart"].firstMatch.waitForExistence(timeout: 10), "the section didn't open")
    XCTAssertFalse(app.staticTexts["owner-message"].exists)
  }

  // MARK: Helpers

  /// A new phone, the stand-in's accounts empty, `owner` its owner's account (`ui-apple`: the stand-in Apple sign-in's), in
  /// the Tài khoản sheet.
  private func launch(owner: String = "ui-apple", overview: String? = nil, _ args: String...) -> XCUIApplication {
    let app = XCUIApplication()
    app.launchArguments = ["-AppleLanguages", "(vi)", "-AppleLocale", "vi_VN", "-fixed-handbook", "-v2", "YES", "-fake-accounts", "on", "-reset-defaults",
                           "-reset-fake-server", "-fake-owner", owner] + args
    if let overview { app.launchEnvironment["AQ_OWNER_OVERVIEW"] = overview }
    app.launch()
    app.openAccount()
    return app
  }

  // ——— The owner's report ———

  /// The sheet: the keyboard up for the dictation key, what was on the screen attached, and a send that closes it.
  func testTheOwnerReportsWhatsOnTheScreenFromTheButton() {
    let app = launch()
    signIn(app)
    let button = app.buttons["owner-report"]
    XCTAssertTrue(button.waitForExistence(timeout: 10), "no report button for the owner")
    button.tap()
    let words = app.textViews["owner-report-words"].exists ? app.textViews["owner-report-words"] : app.textFields["owner-report-words"]
    XCTAssertTrue(words.waitForExistence(timeout: 10), "no sheet")
    XCTAssertTrue(app.keyboards.firstMatch.waitForExistence(timeout: 5), "the keyboard should come up by itself")
    XCTAssertTrue(app.images["owner-report-image"].exists, "what was on the screen isn't attached")
    words.typeText("Ảnh bị lệch")
    app.buttons["owner-report-send"].tap()
    // The sheet goes by itself only once it's sent, and the button comes back.
    XCTAssertTrue(app.buttons["owner-report-send"].waitForNonExistence(timeout: 20), "not sent: the sheet stayed")
    XCTAssertTrue(button.waitForExistence(timeout: 10), "the button didn't come back")
  }

  /// v2, the owner's default: the report names v2's tab, the page on it and its item, and its picture is what the screen
  /// shows. A page left for another tab is no longer named: a post, left by its own link (it has no tab bar).
  func testTheReportNamesV2sScreenAndThePageOnIt() {
    let app = launch(owner: "ui-apple", "-v2", "YES", "-seed-tanks", "litres")
    signIn(app)
    app.closeAccount()
    XCTAssertTrue(app.tabBars.buttons["Hôm nay"].isSelected, "v2 didn't open on Hôm nay")
    let home = XCUIScreen.main.screenshot().image
    let today = report(app)
    XCTAssertTrue(today.hasPrefix("v2 today · "), today)

    app.buttons["v2-fish-of-the-day"].tap()
    XCTAssertTrue(app.descendants(matching: .any)["v2-species"].waitForExistence(timeout: 10), "the fish's page didn't open")
    _ = XCTWaiter.wait(for: [XCTestExpectation(description: "settled")], timeout: 2)
    let screen = XCUIScreen.main.screenshot().image
    let fish = report(app) { picture in
      // Near the screen it was taken from, and nearer it than Hôm nay's: a check that any picture would pass can't.
      let (near, other, spread) = (Self.difference(picture, screen), Self.difference(picture, home), Self.spread(picture))
      print("owner report picture: \(near) from the screen, \(other) from Hôm nay's, spread \(spread)")
      XCTAssertLessThan(near, 0.08, "the picture isn't what the screen showed: \(near)")
      XCTAssertLessThan(near * 2, other, "the picture is as near another screen as its own: \(near) against \(other)")
      XCTAssertGreaterThan(spread, 0.05, "the picture is one flat colour")
    }
    XCTAssertTrue(fish.hasPrefix("v2 today / species "), fish)
    XCTAssertTrue(fish.contains("/ca/"), fish)

    app.toTanksFromAPost()
    let tanks = report(app)
    XCTAssertTrue(tanks.hasPrefix("v2 tanks · "), tanks)
    XCTAssertFalse(tanks.contains("/ca/"), "the fish's page, left on Hôm nay, still named: \(tanks)")
  }

  /// The chat, pushed over a fish's page on Hôm nay: the report names the chat, which conversation and which answer was on
  /// the screen, and back on the fish's page names that again. Before, the chat was reported as the tab under it.
  func testTheReportNamesTheChatOverHomNayItsConversationAndItsAnswer() {
    let app = launch(owner: "ui-apple", "-v2", "YES")
    signIn(app)
    app.closeAccount()
    let any = app.descendants(matching: .any)
    app.buttons["v2-fish-of-the-day"].tap()
    XCTAssertTrue(any["v2-species"].waitForExistence(timeout: 10), "the fish's page didn't open")
    let entry = any["chat-entry"].firstMatch
    repeatUntil(entry.exists && entry.isHittable, times: 8) { app.swipeUp() }
    entry.tap()
    XCTAssertTrue(any["chat"].waitForExistence(timeout: 10), "no chat")
    let chip = app.buttons.matching(identifier: "chat-chip").firstMatch
    XCTAssertTrue(chip.waitForExistence(timeout: 15), "no starters")
    chip.tap()
    XCTAssertTrue(any["chat-answer"].firstMatch.waitForExistence(timeout: 20), "no answer")
    XCTAssertTrue(chip.waitForExistence(timeout: 20), "the answer didn't finish")

    let chat = report(app)
    XCTAssertTrue(chat.hasPrefix("v2 today / chat "), chat)
    XCTAssertNotNil(chat.range(of: " · [0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12} · câu 1 · ", options: .regularExpression), chat)

    app.navigationBars.buttons.element(boundBy: 0).tap()
    XCTAssertTrue(any["v2-species"].waitForExistence(timeout: 10), "not back on the fish's page")
    let fish = report(app)
    XCTAssertTrue(fish.hasPrefix("v2 today / species "), fish)
    XCTAssertFalse(fish.contains("câu"), "the chat's answer named on the fish's page: \(fish)")
  }

  /// A fish found on Tìm kiếm: the tab, the page and its slug, not Tìm kiếm alone.
  func testTheReportNamesAFishPageOverTimKiemWithItsSlug() {
    let app = launch(owner: "ui-apple", "-v2", "YES")
    signIn(app)
    app.closeAccount()
    let tabs = app.tabBars.buttons
    tabs.element(boundBy: tabs.count - 1).tap()
    XCTAssertTrue(report(app).hasPrefix("v2 search · "), "Tìm kiếm itself")
    let field = app.searchFields.firstMatch
    XCTAssertTrue(field.waitForExistence(timeout: 5), "no search field")
    field.tap()
    field.typeText("Ca neon")
    let row = app.descendants(matching: .any).matching(identifier: "item").firstMatch
    XCTAssertTrue(row.waitForExistence(timeout: 5), "nothing found")
    row.tap()
    XCTAssertTrue(app.keyboards.firstMatch.waitForNonExistence(timeout: 10), "the keyboard stayed over the button")
    let fish = report(app)
    XCTAssertNotNil(fish.range(of: "^v2 search / (species|fish page) ([a-z0-9-]+) · (/vi)?/ca/\\2/ · ", options: .regularExpression), fish)
  }

  /// A screen opened inside a sheet: the owner's dashboard in the Tài khoản sheet was reported as the account.
  func testTheReportNamesTheDashboardInsideTheAccountSheet() {
    let app = launch(owner: "ui-apple", "-v2", "YES")
    signIn(app)
    XCTAssertTrue(report(app).hasPrefix("v2 today / account · "), "the account sheet itself")
    open(app, "owner-dashboard")
    XCTAssertTrue(app.navigationBars["Dashboard"].waitForExistence(timeout: 10), "not the dashboard")
    let dashboard = report(app)
    XCTAssertTrue(dashboard.hasPrefix("v2 today / account / dashboard home · "), dashboard)
  }

  /// The report's sheet from the button: what it says it sends with the words, after `look` at its picture; then closed.
  private func report(_ app: XCUIApplication, look: ((UIImage) -> Void)? = nil, line: UInt = #line) -> String {
    let button = app.buttons["owner-report"]
    XCTAssertTrue(button.waitForExistence(timeout: 10), "no report button", line: line)
    button.tap()
    let sent = app.staticTexts["owner-report-where"]
    XCTAssertTrue(sent.waitForExistence(timeout: 10), "no sheet", line: line)
    let image = app.images["owner-report-image"]
    XCTAssertTrue(image.exists, "no picture attached", line: line)
    look?(image.screenshot().image)
    let said = sent.label
    app.buttons["owner-report-close"].tap()
    XCTAssertTrue(sent.waitForNonExistence(timeout: 10), "the sheet didn't close", line: line)
    return said
  }

  /// Two pictures as a small grid of greys, 0 to 1: how far apart, on average.
  private static func difference(_ a: UIImage, _ b: UIImage) -> Double {
    let (x, y) = (greys(a), greys(b))
    return zip(x, y).map { abs($0 - $1) }.reduce(0, +) / Double(x.count)
  }

  /// How far a picture's greys stray from their mean: near 0 for one colour.
  private static func spread(_ a: UIImage) -> Double {
    let g = greys(a)
    let mean = g.reduce(0, +) / Double(g.count)
    return (g.map { ($0 - mean) * ($0 - mean) }.reduce(0, +) / Double(g.count)).squareRoot()
  }

  private static func greys(_ image: UIImage, columns: Int = 9, rows: Int = 19) -> [Double] {
    var bytes = [UInt8](repeating: 0, count: columns * rows)
    bytes.withUnsafeMutableBytes { buffer in
      guard let cg = image.cgImage,
            let context = CGContext(data: buffer.baseAddress, width: columns, height: rows, bitsPerComponent: 8, bytesPerRow: columns,
                                    space: CGColorSpaceCreateDeviceGray(), bitmapInfo: CGImageAlphaInfo.none.rawValue) else { return }
      context.interpolationQuality = .medium
      context.draw(cg, in: CGRect(x: 0, y: 0, width: columns, height: rows))
    }
    return bytes.map { Double($0) / 255 }
  }

  /// A normal iPhone screenshot offers a report, without getting in the way: nothing opens until it's tapped.
  func testAScreenshotOffersAReport() {
    let app = launch(owner: "ui-apple", "-owner-screenshot-after", "6")
    signIn(app)
    let button = app.buttons["owner-report"]
    XCTAssertTrue(button.waitForExistence(timeout: 10), "no report button")
    let offered = XCTNSPredicateExpectation(predicate: NSPredicate(format: "value == 'ảnh vừa chụp'"), object: button)
    XCTAssertEqual(XCTWaiter.wait(for: [offered], timeout: 20), .completed, "no offer after the screenshot")
    XCTAssertFalse(app.buttons["owner-report-send"].exists, "a screenshot alone shouldn't open the sheet")
    button.tap()
    XCTAssertTrue(app.buttons["owner-report-send"].waitForExistence(timeout: 10), "no sheet")
    XCTAssertTrue(app.images["owner-report-image"].exists, "the screenshot isn't attached")
    app.buttons["owner-report-close"].tap()
    XCTAssertTrue(button.waitForExistence(timeout: 10), "the button didn't come back")
  }

  func testTheDashboardToolbarOffersTheScreenshotAndRestoresItsReportButton() {
    let gates = Gates()
    defer { try? FileManager.default.removeItem(atPath: gates.path) }
    let app = launch("-owner-screenshot-gates", "-test-gates", gates.path)
    signIn(app)
    open(app, "owner-dashboard")
    XCTAssertTrue(app.navigationBars["Dashboard"].waitForExistence(timeout: 10))
    let button = app.buttons["owner-report"]
    let offered = NSPredicate(format: "value == %@", "ảnh vừa chụp")
    gates.open("owner-screenshot-1")
    wait(for: [XCTNSPredicateExpectation(predicate: offered, object: button)], timeout: 5)
    XCTAssertFalse(app.buttons["owner-report-send"].exists)
    XCTAssertTrue(report(app).hasPrefix("v2 today / account / dashboard home · "))

    gates.open("owner-screenshot-2")
    wait(for: [XCTNSPredicateExpectation(predicate: offered, object: button)], timeout: 5)
    let ordinary = NSPredicate { _, _ in button.exists && (button.value as? String ?? "").isEmpty }
    wait(for: [XCTNSPredicateExpectation(predicate: ordinary, object: nil)], timeout: 12)
    XCTAssertTrue(button.isHittable)
  }

  /// Another account never sees it: the site would refuse it anyway.
  func testAnotherAccountHasNoReportButton() {
    let app = launch(owner: "someone-else")
    signIn(app)
    XCTAssertFalse(app.buttons["owner-report"].waitForExistence(timeout: 5), "a report button for another account")
  }

  func testSigningOutTakesTheReportButtonAway() {
    let app = launch()
    signIn(app)
    XCTAssertTrue(app.buttons["owner-report"].waitForExistence(timeout: 10), "no report button")
    // At the sheet's foot: the list makes the row only once it scrolls into view, and not under the sheet's bar.
    let out = app.descendants(matching: .any)["sign-out"].firstMatch
    let bar = app.navigationBars["Tài khoản"]
    repeatUntil(out.exists && out.isHittable && (!bar.exists || out.frame.minY >= bar.frame.maxY), times: 10) { app.swipeUp() }
    XCTAssertTrue(out.isHittable, "no sign-out")
    out.tap()
    XCTAssertTrue(app.buttons["owner-report"].waitForNonExistence(timeout: 10), "the report button stayed after signing out")
  }

  private func signIn(_ app: XCUIApplication) { app.signInWithStandInApple() }
  private func open(_ app: XCUIApplication, _ id: String) { app.scrollToAndTap(id) }
  private func section(_ app: XCUIApplication, _ name: String) { app.openOwnersSection(name) }
  /// A card of the first screen's, by its name, once it's there.
  private func card(_ app: XCUIApplication, _ name: String) -> XCUIElement {
    let c = app.buttons["owner-card-" + name]
    XCTAssertTrue(c.waitForExistence(timeout: 10), "no \(name) card")
    return c
  }
  /// A page of "Every page", by its name, scrolled to.
  private func page(_ app: XCUIApplication, _ name: String) -> XCUIElement {
    let row = app.buttons.matching(NSPredicate(format: "identifier == 'owner-page' AND label BEGINSWITH %@", name + ",")).firstMatch
    repeatUntil(row.exists && row.isHittable, times: 12) { app.swipeUp() }
    XCTAssertTrue(row.isHittable, "no page \(name)")
    return row
  }
  /// A section's figure, by what it counts.
  private func figure(_ app: XCUIApplication, _ label: String) -> XCUIElement {
    app.descendants(matching: .any).matching(NSPredicate(format: "identifier == 'owner-figure' AND label BEGINSWITH %@", label + ",")).firstMatch
  }
  /// A folded table's row, by its name.
  private func folded(_ app: XCUIApplication, _ name: String) -> XCUIElement {
    app.buttons.matching(NSPredicate(format: "identifier == 'owner-folded' AND label BEGINSWITH %@", name)).firstMatch
  }
  /// A comment, by the name its reader gave.
  private func comment(_ app: XCUIApplication, _ name: String) -> XCUIElement {
    app.descendants(matching: .any).matching(identifier: "owner-comment").containing(NSPredicate(format: "label BEGINSWITH %@", name + " · ")).firstMatch
  }
  /// The bell's sheet, opened: its switches.
  private func delivery(_ app: XCUIApplication) -> XCUIElementQuery {
    app.buttons["owner-bell"].tap()
    XCTAssertTrue(app.navigationBars["Daily report"].waitForExistence(timeout: 5), "the bell's sheet didn't open")
    return app.switches
  }
  /// Whether `e`'s value becomes `value` within 10 s (the sheet reads the server's first).
  private func becomes(_ e: XCUIElement, _ value: String) -> Bool {
    XCTWaiter.wait(for: [expectation(for: NSPredicate(format: "value == %@", value), evaluatedWith: e)], timeout: 10) == .completed
  }
  /// Whether `e` can be tapped within 5 s (scrolled to).
  private func becomesHittable(_ e: XCUIElement) -> Bool {
    XCTWaiter.wait(for: [expectation(for: NSPredicate(format: "isHittable == true"), evaluatedWith: e)], timeout: 5) == .completed
  }
  /// A chart's label reads `title` then `detail` within 5 s.
  private func reads(_ e: XCUIElement, _ title: String, _ detail: String) -> Bool {
    XCTWaiter().wait(for: [XCTNSPredicateExpectation(predicate: NSPredicate(format: "label BEGINSWITH %@ AND label CONTAINS %@", title, detail), object: e)], timeout: 5) == .completed
  }

  /// A text by its words: a part's lines are one text, its first line first.
  private func text(_ app: XCUIApplication, _ predicate: String) -> XCUIElement {
    app.staticTexts.matching(NSPredicate(format: predicate)).firstMatch
  }

  /// A button of the section's, by its words, once it's there.
  private func button(_ app: XCUIApplication, _ label: String) -> XCUIElement {
    let b = app.buttons.matching(NSPredicate(format: "identifier == 'owner-action' AND label == %@", label)).firstMatch
    XCTAssertTrue(b.waitForExistence(timeout: 10), "no \(label)")
    return b
  }

  private func back(_ app: XCUIApplication) {
    app.navigationBars.buttons.element(boundBy: 0).tap()
  }

  /// The section's form to hide a page: the page, and why.
  private func hide(_ app: XCUIApplication, _ path: String, note: String? = nil) {
    let field = app.textFields["owner-field-path"]
    XCTAssertTrue(field.waitForExistence(timeout: 10), "no form to hide a page")
    field.tap()
    field.typeText(path)
    if let note {
      app.textFields["owner-field-note"].tap()
      app.textFields["owner-field-note"].typeText(note)
    }
    app.buttons["owner-submit"].tap()
  }
}

/// The owner's dashboard on the stand-in server, for these flows and the page shots.
extension XCUIApplication {
  static let standInOwner = ["-fake-accounts", "on", "-reset-fake-server", "-fake-owner", "ui-apple"]

  /// Signs in with the stand-in Apple sheet, and waits for the sync that follows.
  func signInWithStandInApple(file: StaticString = #filePath, line: UInt = #line) {
    scrollToAndTap("apple-sign-in", file: file, line: line)
    let status = staticTexts["account-status"]
    // At the largest text the button is screens under the sheet's top, where the status is, and a list doesn't keep what's
    // that far off screen: once the button has gone (signed in), back up to it.
    if !status.waitForExistence(timeout: 3), descendants(matching: .any)["apple-sign-in"].firstMatch.waitForNonExistence(timeout: 10) {
      repeatUntil(status.exists, times: 12) { swipeDown() }
    }
    XCTAssertTrue(status.waitForExistence(timeout: 10), "not signed in", file: file, line: line)
    let synced = XCTNSPredicateExpectation(predicate: NSPredicate { _, _ in Int(status.value as? String ?? "") ?? 0 >= 1 }, object: nil)
    XCTAssertEqual(XCTWaiter.wait(for: [synced], timeout: 10), .completed, "no sync", file: file, line: line)
  }

  /// Scrolls until the element is on screen, then taps it.
  func scrollToAndTap(_ id: String, file: StaticString = #filePath, line: UInt = #line) {
    let e = descendants(matching: .any)[id].firstMatch
    // A row screens down a list isn't there until it's scrolled near (the largest text).
    if !e.waitForExistence(timeout: 10) { repeatUntil(e.exists, times: 8) { swipeUp() } }
    XCTAssertTrue(e.exists, "no \(id)", file: file, line: line)
    repeatUntil(e.isHittable, times: 6) { swipeUp() }
    e.tap()
  }

  /// A section, from the overview's "Every page", at its end, by its name there.
  func openOwnersSection(_ name: String, file: StaticString = #filePath, line: UInt = #line) {
    XCTAssertTrue(buttons["owner-card-needs"].waitForExistence(timeout: 10), "the overview didn't load", file: file, line: line)
    let row = buttons.matching(NSPredicate(format: "identifier == 'owner-page' AND label BEGINSWITH %@", name + ",")).firstMatch
    // Slowly, and back if it's gone by: a fling can carry the row past the screen, and at the largest text "Every page" is
    // many screens down.
    repeatUntil(row.exists && row.isHittable, times: 40) {
      if row.exists, row.frame.maxY < frame.height * 0.2 { swipeDown(velocity: .slow) } else { swipeUp(velocity: .slow) }
    }
    XCTAssertTrue(row.isHittable, "no section \(name)", file: file, line: line)
    row.tap()
  }
}
