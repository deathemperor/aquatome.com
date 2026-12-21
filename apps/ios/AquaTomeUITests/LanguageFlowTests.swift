import XCTest

/// "Ngôn ngữ" in the Tài khoản sheet: a language picked there shows at once, without closing the app. The sheet stays open
/// and its words change under the finger; every tab goes back to its first screen in that language, as opening the app in
/// it would, the tab in front staying in front; the lights, the plugs and the account stay as they were. The language is
/// read off the app's words (the tab bar, the sheet's title, SwiftUI's own) and off the handbook's (a fish's name in the
/// test index: Cá neon, ปลานีออน), and "Theo máy" both ways.
final class LanguageFlowTests: XCTestCase {
  override func setUp() { continueAfterFailure = false }

  /// The words a `String(localized:)` looks up (the sheet's privacy line) follow too: each lookup is given the language
  /// picked (`bundle: .app`, which check-strings.py holds every one to).
  private static let lookupsFollow = true

  private struct Words {
    let fish, sheet, done, privacy: String
    let tabs: [String]
  }

  private static let vi = Words(fish: "Cá neon", sheet: "Tài khoản", done: "Xong", privacy: "Thống kê không gồm tài khoản",
                                tabs: ["Hôm nay", "Khám phá", "Bể của tôi", "Đèn"])
  private static let th = Words(fish: "ปลานีออน", sheet: "บัญชี", done: "เสร็จ", privacy: "สถิติไม่รวมบัญชี",
                                tabs: ["วันนี้", "สำรวจ", "ตู้ของฉัน", "ไฟ"])

  /// v2: a post open on Hôm nay, a fish's page on Khám phá and Week Aqua's screen on Đèn, Thai picked from Bể của tôi,
  /// then Tiếng Việt again. None comes back on any tab Đèn's stack is the lights' own, above the redraw: it stayed open (Codex, 21 Nov).
  func testAPickedLanguageShowsAtOnceOnV2() {
    let app = launch(.today, "-plan", "-today", "2026-11-15", "-seed-tanks", "litres")
    let card = app.buttons["v2-fish-of-the-day"]
    XCTAssertTrue(card.waitForExistence(timeout: 10), "no fish of the day on Hôm nay")
    card.tap()
    XCTAssertTrue(app.descendants(matching: .any)["v2-species"].waitForExistence(timeout: 5), "Hôm nay's post didn't open")
    XCTAssertTrue(app.pageBack.waitForExistence(timeout: 5), "the post has no close button")
    app.toTanksFromAPost()
    app.openTab("Khám phá")
    let neon = fish(app, Self.vi.fish)
    XCTAssertTrue(neon.waitForExistence(timeout: 10), "no Cá neon on Khám phá")
    neon.tap()
    XCTAssertTrue(app.buttons["v2-add"].waitForExistence(timeout: 5), "Cá neon's page didn't open")
    app.openTab("Đèn")
    app.scrollToAndTap("weekaqua")
    XCTAssertTrue(app.buttons["wa-scan"].waitForExistence(timeout: 5), "the Week Aqua screen didn't open")
    app.openTab("Bể của tôi")

    pick(app, "ภาษาไทย", Self.th)
    app.openTab("ไฟ")
    XCTAssertFalse(app.buttons["wa-scan"].waitForExistence(timeout: 3), "Week Aqua's screen is still open on Đèn")
    app.openTab("วันนี้")
    XCTAssertTrue(card.waitForExistence(timeout: 5), "Hôm nay's post is still open")
    XCTAssertFalse(app.pageBack.exists, "Hôm nay isn't at its first screen")
    app.openTab("สำรวจ")
    XCTAssertTrue(fish(app, Self.th.fish).waitForExistence(timeout: 10), "Khám phá's fish aren't in Thai")
    XCTAssertFalse(fish(app, Self.vi.fish).exists, "a Vietnamese name on Khám phá in Thai")
    XCTAssertFalse(app.buttons["v2-add"].exists, "the page opened before is still there")
    XCTAssertFalse(app.pageBack.exists, "Khám phá isn't at its first screen")

    pick(app, "Tiếng Việt", Self.vi, tab: "Khám phá")
    XCTAssertTrue(fish(app, Self.vi.fish).waitForExistence(timeout: 10), "Khám phá's fish aren't in Vietnamese again")
    XCTAssertFalse(fish(app, Self.th.fish).exists, "a Thai name on Khám phá in Vietnamese")
  }

  /// The search tab: a fish's page open on it (from its every-fish shelf), Thai picked from Bể của tôi, then Tiếng Việt
  /// again from the search tab itself.
  func testAPickedLanguageShowsAtOnceOnTheSearchTab() {
    let app = launch(.search)
    openEveryFish(app, Self.vi.fish).tap()
    XCTAssertTrue(app.pageBack.waitForExistence(timeout: 5), "Cá neon's page didn't open")
    app.openTab("Bể của tôi")

    pick(app, "ภาษาไทย", Self.th)
    // Named by iOS: the last.
    guard let search = app.tabBars.buttons.allElementsBoundByIndex.last else { return XCTFail("no tab bar in Thai") }
    search.tap()
    XCTAssertFalse(app.pageBack.exists, "the page opened before is still there")
    XCTAssertTrue(openEveryFish(app, Self.th.fish).exists, "Tìm's fish aren't in Thai")
    XCTAssertFalse(item(app, Self.vi.fish).exists, "a Vietnamese name on Tìm in Thai")
    app.pageBack.tap()

    pick(app, "Tiếng Việt", Self.vi, tab: "Tìm kiếm")
    XCTAssertTrue(openEveryFish(app, Self.vi.fish).exists, "Tìm's fish aren't in Vietnamese again")
    // With a page open on the search tab the bar is whole on every iOS: each tab's name, the search tab's own among them.
    app.barHas(5, "with a page open on the search tab")
    for t in Self.vi.tabs + ["Tìm kiếm"] { XCTAssertTrue(app.tabBars.buttons[t].exists, "no \(t) in the tab bar") }
    XCTAssertTrue(app.tabBars.buttons["Tìm kiếm"].isSelected, "the search tab isn't in front")
  }

  /// "Theo máy" on a phone in Thai: Tiếng Việt picked, then Theo máy (in the menu's Vietnamese) gives the phone's Thai
  /// back, at once.
  func testTheoMayGivesThePhonesLanguageBackAtOnce() {
    let app = launch(.today, phone: "th")
    XCTAssertTrue(app.tabBars.buttons["ตู้ของฉัน"].waitForExistence(timeout: 10), "the app didn't open in the phone's Thai")
    app.openTab("ตู้ของฉัน")
    pick(app, "Tiếng Việt", Self.vi)
    pick(app, "Theo máy", Self.th)
  }

  /// "Theo máy" on a phone in Vietnamese: Thai picked, then Theo máy (in the menu's Thai) gives the phone's Vietnamese
  /// back, at once.
  func testTheoMayFromAnotherLanguageGoesBackToThePhones() {
    let app = launch()
    app.openTab("Bể của tôi")
    pick(app, "ภาษาไทย", Self.th)
    pick(app, "ตามเครื่อง", Self.vi)
  }

  /// Back to Vietnamese from an app opened in Thai: the words the app looks up as resources in its own locale (`.inApp`),
  /// a preset's name on Đèn and a name field's hint, come back in Vietnamese, whose .lproj has no strings of its own (its
  /// keys are the Vietnamese).
  func testBackToVietnameseFromThaiReachesThePresetsAndAFieldsHint() {
    let app = launch(.today, phone: "th")
    app.openTab("ไฟ")
    app.buttons["scan"].tap()
    let light = app.buttons["light"].firstMatch
    XCTAssertTrue(light.waitForExistence(timeout: 20), "no light found")
    light.tap()
    // Read, not tapped: its words are all the test needs, wherever the card has it.
    let preset = element(app, "preset-new")
    repeatUntil(preset.exists, times: 12) { app.swipeUp() }
    XCTAssertTrue(preset.label.contains("ตู้"), "the preset isn't in Thai to start with: \(preset.label)")
    pick(app, "Tiếng Việt", Self.vi)
    let again = element(app, "preset-new")
    repeatUntil(again.exists, times: 12) { app.swipeUp() }
    XCTAssertTrue(again.label.contains("Bể mới trồng"), "the preset's name isn't in Vietnamese: \(again.label)")
    app.openTab("Bể của tôi")
    // The light connected above made a tank (named in Thai, as the app was then), so the add is the list's row.
    XCTAssertTrue(app.buttons["add-row"].waitForExistence(timeout: 5), "no add row")
    app.buttons["add-row"].tap()
    let name = app.textFields["name"]
    XCTAssertTrue(name.waitForExistence(timeout: 5), "no tank form")
    XCTAssertEqual(name.placeholderValue, "Ví dụ: Bể 60 phòng khách", "the name field's hint isn't in Vietnamese")
  }

  /// What must not drop: the account signed in, a plug on a tank and its outlets, the light connected (nothing more sent to
  /// it), across Thai and back.
  func testTheAccountThePlugsAndTheLightStayAcrossASwitch() {
    let app = launch(.today, "-fake-accounts", "on", "-reset-fake-server", "-seed-tuya-keys")
    app.openTab("Bể của tôi")
    XCTAssertTrue(app.buttons["add-first"].waitForExistence(timeout: 5), "not a new phone")
    app.buttons["add-first"].tap()
    let name = app.textFields["name"]
    XCTAssertTrue(name.waitForExistence(timeout: 5), "no tank form")
    name.tap()
    name.typeText("Bể 60")
    app.buttons["save"].tap()
    openTank(app)
    tap(app, "add-plug")
    let plug = app.buttons.matching(identifier: "plug-choice").matching(NSPredicate(format: "label BEGINSWITH %@", "Ổ cắm bể 60")).firstMatch
    XCTAssertTrue(plug.waitForExistence(timeout: 5), "no plug offered")
    plug.tap()
    XCTAssertTrue(app.buttons["save-plug"].waitForExistence(timeout: 5), "no outlet form")
    app.buttons["save-plug"].tap()
    XCTAssertTrue(element(app, "plug-name").waitForExistence(timeout: 5), "the plug isn't on the tank")
    app.leavePage()

    app.openTab("Đèn")
    app.buttons["scan"].tap()
    let light = app.buttons["light"].firstMatch
    XCTAssertTrue(light.waitForExistence(timeout: 20), "no light found")
    light.tap()
    XCTAssertTrue(element(app, "notice").waitForExistence(timeout: 10), "no notice after connecting")
    let frames = element(app, "frames")
    XCTAssertTrue(waitFor { frames.exists && !frames.label.isEmpty }, "nothing sent to the light")
    let sent = frames.label

    app.openAccount()
    tap(app, "apple-sign-in")
    XCTAssertTrue(app.staticTexts["account-status"].waitForExistence(timeout: 10), "not signed in")

    pickInSheet(app, "ภาษาไทย")
    XCTAssertTrue(app.navigationBars[Self.th.sheet].waitForExistence(timeout: 5), "the sheet isn't in Thai")
    XCTAssertTrue(reached(app, "account-status").exists, "signed out by the switch")
    app.closeAccount()
    XCTAssertTrue(app.tabBars.buttons["ไฟ"].isSelected, "Đèn isn't in front after the switch")
    XCTAssertTrue(element(app, "nickname").waitForExistence(timeout: 5), "the light isn't connected after the switch")
    XCTAssertFalse(element(app, "notice").exists, "the notice from before the switch is still there")
    XCTAssertEqual(element(app, "frames").label, sent, "the switch sent the light something")

    app.openTab("ตู้ของฉัน")
    openTank(app)
    XCTAssertTrue(element(app, "plug-name").waitForExistence(timeout: 10), "the plug isn't on the tank after the switch")
    XCTAssertTrue(app.switches["outlet-switch_1"].waitForExistence(timeout: 10), "the plug's outlets weren't read again")
    app.leavePage()

    app.openAccount()
    pickInSheet(app, "Tiếng Việt")
    XCTAssertTrue(app.navigationBars[Self.vi.sheet].waitForExistence(timeout: 5), "the sheet isn't in Vietnamese again")
    XCTAssertTrue(reached(app, "account-status").exists, "signed out by the switch back")
    app.closeAccount()
    app.openTab("Đèn")
    XCTAssertTrue(element(app, "nickname").waitForExistence(timeout: 5), "the light isn't connected after the switch back")
    XCTAssertEqual(element(app, "frames").label, sent, "the switch back sent the light something")
  }

  /// A schedule written over another, its undo offered, then Thai picked: the undo is still there after the switch, and
  /// puts the first schedule back. The notice is the only place it's offered, and a switch cleared every notice (Fable,
  /// 21 Nov); one with a button or a warning now stays, in its words. Then the trial colour on, and Tiếng Việt again: its
  /// notice stays too, as the light is still so; and today's colour until the schedule's off (`-now 08:00`, before its on),
  /// and Thai again: its notice stays, before its end.
  func testTheUndoOfASchedulesWriteStaysAcrossASwitch() {
    let app = launch(.today, "-now", "08:00")
    app.openTab("Đèn")
    app.buttons["scan"].tap()
    let light = app.buttons["light"].firstMatch
    XCTAssertTrue(light.waitForExistence(timeout: 20), "no light found")
    light.tap()
    XCTAssertTrue(element(app, "notice").waitForExistence(timeout: 10), "no notice after connecting")
    tap(app, "preset-new")
    tap(app, "write")
    let confirm = app.alerts.buttons["Ghi lịch"]
    XCTAssertTrue(confirm.waitForExistence(timeout: 5), "no confirmation of the first write")
    confirm.tap()
    XCTAssertTrue(waitFor { self.element(app, "notice").label.contains("13:00") }, "the first schedule wasn't written")
    tap(app, "preset-settled")
    tap(app, "write")
    XCTAssertTrue(element(app, "notice-action").waitForExistence(timeout: 10), "no undo after the second write")

    pick(app, "ภาษาไทย", Self.th)
    XCTAssertTrue(reached(app, "notice-action").exists, "the switch took the undo away")
    tap(app, "notice-action")
    XCTAssertTrue(waitFor { self.element(app, "notice").label.contains("13:00") }, "the undo after the switch didn't put the first schedule back")

    let undone = element(app, "notice").label
    scrolledTo(app, "try").tap()
    XCTAssertTrue(waitFor { self.element(app, "try").isSelected && self.element(app, "notice").label != undone }, "no trial colour's notice")
    let trial = element(app, "notice").label
    pick(app, "Tiếng Việt", Self.vi)
    XCTAssertTrue(reached(app, "notice").exists, "the switch took the notice of the trial colour on")
    XCTAssertEqual(element(app, "notice").label, trial, "not the trial colour's notice after the switch")

    scrolledTo(app, "try").tap()
    // Its notice changed too: set as the light's write ends, when "Bật với màu của lịch" takes a tap again (Fable, 21 Nov).
    XCTAssertTrue(waitFor { !self.element(app, "try").isSelected && self.element(app, "notice").label != trial }, "the trial didn't end")
    tap(app, "quick-as-scheduled")
    let confirm2 = app.alerts.buttons["Bật với màu của lịch"]
    XCTAssertTrue(confirm2.waitForExistence(timeout: 5), "no confirmation of today's colour")
    confirm2.tap()
    XCTAssertTrue(waitFor { self.element(app, "notice").label.contains("19:00") }, "no notice of today's colour until 19:00")
    let today = element(app, "notice").label
    pick(app, "ภาษาไทย", Self.th)
    XCTAssertTrue(reached(app, "notice").exists, "the switch took the notice of today's colour, before its end")
    XCTAssertEqual(element(app, "notice").label, today, "not today's colour's notice after the switch")
  }

  /// The Love Ecology light's colour on air (held past `airTime` by `-lamp-on-air-held` + `-test-gates` until the test
  /// opens `lamp-on-air`) as a language is picked: the card after the switch is the same, its sends kept, and red ends
  /// once the gate opens, however slow the switch. As the card's own, its model was drawn again with the tabs: the new
  /// one knew nothing of red (its sends empty), though the old one still ended it (Codex, 21 Nov: the stops alone held
  /// without the fix).
  func testTheLampsColourOnAirEndsAtItsTimeAcrossASwitch() {
    let gates = Gates()
    defer { try? FileManager.default.removeItem(atPath: gates.path) }
    let app = launch(.today, "-fake-accounts", "on", "-reset-fake-server", "-fake-owner", "ui-apple",
                     "-lamp-on-air-held", "-test-gates", gates.path)
    app.openAccount()
    app.signInWithStandInApple()
    app.openTab("Đèn")
    tap(app, "lamp-red")
    XCTAssertTrue(waitFor(timeout: 30) { self.element(app, "lamp-starts").label == "1" }, "red never went on air")
    app.openAccount()
    pickInSheet(app, "ภาษาไทย")
    XCTAssertTrue(app.navigationBars[Self.th.sheet].waitForExistence(timeout: 15), "the sheet isn't in Thai")
    app.closeAccount()
    // The card's own record of what it sent, by model: a new card's is empty.
    let sent = element(app, "lamp-sent")
    XCTAssertTrue(sent.waitForExistence(timeout: 15), "lamp-sent missing after closing Account")
    let sends = sent.label
    XCTAssertTrue(sends.hasPrefix("red@"), "the card after the switch isn't the one that sent red: its sends read \"\(sends)\"")
    XCTAssertEqual(element(app, "lamp-stops").label, "0", "red stopped at the switch, before its time")
    // Open the on-air gate: red ends once, then.
    gates.open("lamp-on-air")
    XCTAssertTrue(waitFor(timeout: 30) { self.element(app, "lamp-stops").label == "1" }, "red still on air past its time, after the switch")
  }

  /// The sheet and a tab's first screen in each language at the largest text, Thai and Malay among them: shots kept with
  /// the run (`language-<code>-sheet`, `language-<code>-tab`).
  func testEachLanguageAtTheLargestText() {
    let app = launch(.today, "-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL")
    app.openTab("Khám phá")
    for (name, code, tab) in [("Bahasa Indonesia", "id", "Jelajahi"), ("ภาษาไทย", "th", "สำรวจ"), ("Bahasa Melayu", "ms", "Teroka"),
                              ("Tiếng Việt", "vi", "Khám phá")] {
      app.openAccount()
      pickInSheet(app, name)
      // The row in view, its new words under it.
      _ = reached(app, "language")
      shot("language-\(code)-sheet")
      app.closeAccount()
      XCTAssertTrue(app.tabBars.buttons[tab].waitForExistence(timeout: 5), "no \(tab) in the tab bar")
      XCTAssertTrue(app.tabBars.buttons[tab].isSelected, "\(tab) isn't in front")
      _ = XCTWaiter.wait(for: [XCTestExpectation(description: "drawn")], timeout: 1)
      shot("language-\(code)-tab")
    }
  }

  // MARK: Helpers

  private func launch(_ start: Start = .today, phone: String = "vi", _ args: String...) -> XCUIApplication {
    let app = XCUIApplication()
    let locale = ["vi": "vi_VN", "th": "th_TH"][phone] ?? "vi_VN"
    app.launchArguments = ["-AppleLanguages", "(\(phone))", "-AppleLocale", locale, "-fixed-handbook", "-reset-defaults"] + args
    app.launchForFlow(start)
    return app
  }

  /// A language picked in the sheet, opened from the tab in front: the sheet stays open in its words, and once closed the
  /// tab bar is in them with the same tab in front (`tab`, else the one in `words` at the same place as before). On the
  /// search tab's home the bar is also in this iOS's shape: folded, its one button is the first tab, in the new words.
  private func pick(_ app: XCUIApplication, _ name: String, _ words: Words, tab: String? = nil,
                    file: StaticString = #filePath, line: UInt = #line) {
    let before = app.tabBars.buttons.allElementsBoundByIndex.firstIndex { $0.isSelected }
    app.openAccount()
    pickInSheet(app, name)
    XCTAssertTrue(app.buttons["account-done"].exists, "the sheet closed", file: file, line: line)
    XCTAssertTrue(app.navigationBars[words.sheet].waitForExistence(timeout: 5), "the sheet's title isn't \(words.sheet)", file: file, line: line)
    if Self.lookupsFollow {
      let privacy = app.descendants(matching: .any).matching(NSPredicate(format: "label BEGINSWITH %@", words.privacy)).firstMatch
      XCTAssertTrue(app.scrolledDown(to: privacy).exists, "the sheet's privacy line isn't in the new words", file: file, line: line)
    }
    app.buttons["account-done"].tap()
    XCTAssertTrue(app.buttons["account-done"].waitForNonExistence(timeout: 5), "the sheet didn't close", file: file, line: line)
    if tab == "Tìm kiếm" {
      app.searchHomeBar(last: words.tabs[0], file: file, line: line)
      if searchFoldsTheBar { return }
    }
    for t in words.tabs {
      XCTAssertTrue(app.tabBars.buttons[t].waitForExistence(timeout: 5), "no \(t) in the tab bar", file: file, line: line)
    }
    let front = tab ?? before.map { words.tabs[$0] }
    if let front { XCTAssertTrue(app.tabBars.buttons[front].isSelected, "\(front) isn't in front", file: file, line: line) }
  }

  /// "Ngôn ngữ" set from its menu in the open sheet: the item whose name starts so ("Theo máy" has the phone's language
  /// under it). The row is scrolled clear of the sheet's foot first, not only until it reads as hittable: at the largest
  /// text, after Malay, one swipe left it at 812.7 under a list that ends at 812, hittable to XCUITest, so the tap landed
  /// at 843 below the list and no menu opened (main's nightly run, 22 Nov).
  private func pickInSheet(_ app: XCUIApplication, _ name: String) {
    scrolledTo(app, "language").tap()
    let item = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", name)).firstMatch
    XCTAssertTrue(item.waitForExistence(timeout: 5), "no \(name) in the menu")
    item.tap()
  }

  private func fish(_ app: XCUIApplication, _ name: String) -> XCUIElement {
    app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", name)).firstMatch
  }

  private func item(_ app: XCUIApplication, _ name: String) -> XCUIElement {
    app.descendants(matching: .any).matching(identifier: "item").matching(NSPredicate(format: "label BEGINSWITH %@", name)).firstMatch
  }

  private func element(_ app: XCUIApplication, _ id: String) -> XCUIElement { app.descendants(matching: .any)[id].firstMatch }

  /// Tìm's every-fish shelf, opened from its home, and the fish named so on it.
  private func openEveryFish(_ app: XCUIApplication, _ name: String) -> XCUIElement {
    let all = app.homeRow("all-fish")
    XCTAssertTrue(all.exists, "no Tất cả loài on Tìm")
    all.tap()
    let fish = item(app, name)
    _ = fish.waitForExistence(timeout: 10)
    return fish
  }

  /// Down the sheet or the screen until it's there, then back up if it isn't.
  private func reached(_ app: XCUIApplication, _ id: String) -> XCUIElement {
    let e = element(app, id)
    if !e.waitForExistence(timeout: 3) { repeatUntil(e.exists, times: 8) { app.swipeUp() } }
    repeatUntil(e.exists, times: 8) { app.swipeDown() }
    return e
  }

  private func tap(_ app: XCUIApplication, _ id: String) {
    let e = reached(app, id)
    repeatUntil(e.isHittable, times: 4) { app.swipeUp() }
    e.tap()
  }

  /// Scrolled until the element is clear of the bars, as LightFlowTests does (copied from LoveEcologyShotsFlowTests): for the
  /// trial button, which `tap` once left under Đèn's pinned bars and the tab bar, reading as hittable, so the tap landed on
  /// the tab bar's top edge (22 Nov).
  private func scrolledTo(_ app: XCUIApplication, _ id: String) -> XCUIElement {
    let e = element(app, id)
    _ = e.waitForExistence(timeout: 2)
    var downs = 0
    let window = app.windows.firstMatch.frame
    let pinned = ["notice", "summary", "write"].map { element(app, $0) }.filter { $0.exists }.map { $0.frame.minY }.min() ?? .infinity
    let bar = app.navigationBars.firstMatch
    let top = bar.exists ? bar.frame.maxY + 8 : window.minY
    let bottom = min(window.maxY - window.height / 5, pinned - 16)
    let third = window.height / 3
    for _ in 0..<20 {
      let f = e.exists ? e.frame : nil
      if let f, f.minY > top, f.maxY < bottom { break }
      if let f {
        drag(app, by: max(-third, min(third, ((top + bottom) / 2 - f.midY) / 1.5)), above: bottom / window.height)
      } else {
        drag(app, by: downs < 8 ? -third : third, above: bottom / window.height)
        downs += 1
      }
    }
    return e
  }

  /// A drag of `dy` points (up when negative) at the screen's right edge, held before it lets go so the content settles.
  private func drag(_ app: XCUIApplication, by dy: CGFloat, above: CGFloat) {
    let a = app.coordinate(withNormalizedOffset: CGVector(dx: 0.97, dy: dy < 0 ? min(0.65, above) : 0.3))
    a.press(forDuration: 0.05, thenDragTo: a.withOffset(CGVector(dx: 0, dy: dy)), withVelocity: .default, thenHoldForDuration: 0.2)
  }

  private func openTank(_ app: XCUIApplication) {
    let tank = app.buttons["tank"].firstMatch
    XCTAssertTrue(tank.waitForExistence(timeout: 5), "no tank")
    tank.tap()
  }

  private func waitFor(timeout: TimeInterval = 10, _ done: @escaping () -> Bool) -> Bool {
    let until = Date().addingTimeInterval(timeout)
    while Date() < until {
      if done() { return true }
      RunLoop.current.run(until: Date().addingTimeInterval(0.25))
    }
    return done()
  }

  private func shot(_ name: String) {
    let a = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
    a.name = name
    a.lifetime = .keepAlways
    add(a)
  }
}
