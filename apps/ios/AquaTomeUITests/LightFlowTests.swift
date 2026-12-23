import XCTest

/// The lights screen's main flows, on the simulator's fake light: a WRGB II Slim (firmware 24) holding
/// 12:00–20:00 at 70% with a 30-minute ramp, answering the way the real one did in hands-on tests. The launch arguments
/// that change it are listed on `FakeRadio`.
final class LightFlowTests: XCTestCase {
  override func setUp() { continueAfterFailure = false }

  func testConnectsANewLightWithItsSetupSteps() {
    let app = launch()
    connect(app)
    expect(app, "notice", contains: "Đèn mới: làm theo các bước")
    XCTAssertTrue(element(app, "steps").exists, "no setup steps for a new light")
    expect(app, "light-meta", contains: "firmware 24")
    expect(app, "clock", contains: "Đồng hồ đèn đúng giờ.")
    // The light's own schedule is never shown as what it runs: only what AquaTome wrote, and nothing is yet.
    expect(app, "saved", contains: "Chưa ghi lịch nào từ AquaTome.")
    XCTAssertFalse(element(app, "quick-auto").isEnabled, "“Theo lịch” with nothing set by hand")
  }

  func testTheLightsOwnScheduleIsNeverShownAsWhatItRuns() {
    // The fake light holds 10:00–17:00 at 55% (the form starts at 12:00–20:00, 70%): none of it reaches the screen.
    let app = launch("-fake-other-schedule")
    connect(app)
    expect(app, "saved", contains: "Chưa ghi lịch nào từ AquaTome.")
    expect(app, "hours", contains: "Đèn sáng 8 tiếng mỗi ngày, sáng hẳn 7 tiếng.")
    expect(app, "master", value: "70%")
  }

  func testPutsRightAClockThatIsSevenHoursSlow() {
    let app = launch("-fake-clock-slow")
    connect(app)
    expect(app, "clock", contains: "Đồng hồ đèn chậm 7 tiếng: lịch sẽ chạy lệch.")
    tap(app, "sync-clock")
    expect(app, "notice", contains: "Đã chỉnh giờ đèn")
    expect(app, "clock", contains: "Đồng hồ đèn đúng giờ.")
  }

  func testSetsAClockLostInAPowerCut() {
    let app = launch("-fake-clock-unset")
    connect(app)
    expect(app, "clock", contains: "Đèn mất giờ, có thể do mất điện")
    tap(app, "sync-clock")
    expect(app, "notice", contains: "Đã chỉnh giờ đèn")
    expect(app, "clock", contains: "Đồng hồ đèn đúng giờ.")
  }

  func testWritesAPresetThenAnotherThenUndoesBackToTheFirst() {
    let app = launch()
    connect(app)
    tap(app, "preset-new")
    expect(app, "hours", contains: "Đèn sáng 6 tiếng mỗi ngày, sáng hẳn 5 tiếng.")
    write(app) // the first write asks: it replaces whatever the light holds
    expect(app, "notice", contains: "Đã ghi: bật 13:00, tắt 19:00.")
    expect(app, "saved", contains: "Lịch 13:00–19:00 · 40%, sáng dần 30 phút")
    expect(app, "saved", contains: "Ghi từ AquaTome ngày")
    XCTAssertFalse(element(app, "steps").exists, "setup steps after the first write")
    expect(app, "write", contains: "Đèn đang dùng lịch này")
    XCTAssertFalse(element(app, "write").isEnabled)

    // The second needs no confirmation (the first is known), and can be undone.
    tap(app, "preset-settled")
    tap(app, "write")
    // Written without asking: had it asked, nothing would be written until answered.
    expect(app, "notice", contains: "Đã ghi: bật 12:00, tắt 20:00.")
    XCTAssertFalse(app.alerts.firstMatch.exists, "asked again with a known schedule on the light")
    expect(app, "notice-action", contains: "Hoàn tác")
    tap(app, "notice-action")
    expect(app, "notice", contains: "Đã ghi: bật 13:00, tắt 19:00.")
    expect(app, "saved", contains: "Lịch 13:00–19:00 · 40%")
    expect(app, "hours", contains: "Đèn sáng 6 tiếng mỗi ngày, sáng hẳn 5 tiếng.")
    XCTAssertFalse(element(app, "notice-action").exists, "an undo of the undo")

    // Off by hand, then back: the schedule AquaTome wrote is written again as it was (clear, scene, the same bytes).
    tap(app, "quick-off")
    expect(app, "hand", contains: "Đèn đang tắt bằng tay")
    tap(app, "quick-auto")
    expect(app, "notice", contains: "Đèn chạy lại theo lịch.")
    expectFrames(app, ".* 07 02 00 .. \\| .* 05 28 ff ff .. \\| .* 05 12 ff ff .. \\| a5 01 13 .. .. 19 0d 00 13 00 1e 7f 28 28 28 ff .*")
  }

  func testKeepsTheLightAndWhatWasWrittenOnATank() {
    let app = launch()
    connect(app)
    // Met: kept on a new tank, as the site does, with nothing written yet.
    app.openTab("Bể của tôi")
    let row = app.buttons["tank"].firstMatch
    XCTAssertTrue(row.waitForExistence(timeout: 5), "the light wasn't kept on a tank")
    XCTAssertTrue(row.label.contains("Bể của tôi") && row.label.contains("1 thiết bị"), row.label)
    row.tap()
    XCTAssertTrue(text(app, "WRGB II Slim").waitForExistence(timeout: 5))
    XCTAssertTrue(text(app, "Chưa lưu lịch nào cho đèn này.").exists)

    app.openTab("Đèn")
    tap(app, "preset-new")
    write(app)
    expect(app, "notice", contains: "Đã ghi: bật 13:00, tắt 19:00.")
    app.openTab("Bể của tôi")
    XCTAssertTrue(text(app, "13:00 → 19:00 · sáng dần 30 phút · Bể mới trồng").waitForExistence(timeout: 5),
                  "the schedule written wasn't kept with its preset's name")
  }

  // A light on a tank was shown there but did nothing when tapped.
  func testALightOnATankOpensOnTheLightsTabAndConnects() {
    let app = launch()
    connect(app)
    tap(app, "disconnect")
    XCTAssertTrue(element(app, "scan").waitForExistence(timeout: 5), "not disconnected")
    app.openTab("Bể của tôi")
    let tank = app.buttons["tank"].firstMatch
    XCTAssertTrue(tank.waitForExistence(timeout: 5), "the light wasn't kept on a tank")
    tank.tap()
    let light = app.buttons["tank-light"].firstMatch
    XCTAssertTrue(light.waitForExistence(timeout: 5), "the light on the tank can't be tapped")
    light.tap()
    let lightsTab = XCTNSPredicateExpectation(predicate: NSPredicate(format: "isSelected == true"), object: app.tabBars.buttons["Đèn"])
    XCTAssertEqual(XCTWaiter().wait(for: [lightsTab], timeout: 5), .completed, "the light didn't open on the Đèn tab")
    expect(app, "notice", contains: "Đã kết nối")
  }

  // A light already connected stays as it is: the tap opens Đèn, and no second connection starts and lets it go.
  func testALightOnATankOpensTheConnectedLightAsItIs() {
    let app = launch()
    connect(app)
    // What was written to the light: a second connection would read the light again, and add to it.
    let written = element(app, "frames").label
    app.openTab("Bể của tôi")
    let tank = app.buttons["tank"].firstMatch
    XCTAssertTrue(tank.waitForExistence(timeout: 5), "the light wasn't kept on a tank")
    tank.tap()
    let light = app.buttons["tank-light"].firstMatch
    XCTAssertTrue(light.waitForExistence(timeout: 5), "the light on the tank can't be tapped")
    light.tap()
    // On Đèn: the tap has done what it does, and a second connection would be looking for the light by now.
    let lightsTab = XCTNSPredicateExpectation(predicate: NSPredicate(format: "isSelected == true"), object: app.tabBars.buttons["Đèn"])
    XCTAssertEqual(XCTWaiter().wait(for: [lightsTab], timeout: 5), .completed, "the light didn't open on the Đèn tab")
    // A second connection clears the notice before its first wait (LightsModel's connect(saved:)), and the tap's task has
    // run by the time the tab shows: the first connection's "Đã kết nối", still there at once, means none started.
    let notice = element(app, "notice")
    let said = notice.exists ? notice.label : "nothing"
    XCTAssertTrue(said.contains("Đã kết nối"), "a second connection started: the notice says \(said)")
    let looking = app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH 'Đang tìm'")).firstMatch
    XCTAssertFalse(looking.exists, "a second connection started")
    XCTAssertEqual(element(app, "frames").label, written, "a second connection started")
    XCTAssertTrue(element(app, "disconnect").exists, "the light was let go")
  }

  func testASavedLightIsListedAfterARelaunchAndConnectsWithWhatWasWritten() {
    var app = launch()
    connect(app)
    tap(app, "preset-new")
    write(app)
    expect(app, "notice", contains: "Đã ghi: bật 13:00, tắt 19:00.")
    tap(app, "preset-settled") // edited but not written: kept as the plan, not as the light's
    app.terminate()

    app = launch(reset: false)
    expect(app, "card-title", contains: "Đèn đã lưu trên máy này")
    expect(app, "saved-meta", contains: "WRGB II Slim · lịch 13:00–19:00 · 40%")
    expect(app, "hours", contains: "Đèn sáng 8 tiếng mỗi ngày, sáng hẳn 7 tiếng.") // the plan left last time
    tap(app, "saved-light")
    expect(app, "notice", contains: "Đã kết nối WRGB II Slim.")
    XCTAssertFalse(element(app, "steps").exists, "setup steps for a light already written to")
    expect(app, "saved", contains: "Lịch 13:00–19:00 · 40%, sáng dần 30 phút")
    // Not edited since the app opened: the form takes what was written to this light.
    expect(app, "hours", contains: "Đèn sáng 6 tiếng mỗi ngày, sáng hẳn 5 tiếng.")
  }

  func testThePlanIsKeptWithoutALight() {
    var app = launch()
    tap(app, "preset-algae")
    expect(app, "hours", contains: "Đèn sáng 6 tiếng mỗi ngày, sáng hẳn 5 tiếng.")
    XCTAssertFalse(element(app, "write").isEnabled)
    app.terminate()
    app = launch(reset: false)
    expect(app, "hours", contains: "Đèn sáng 6 tiếng mỗi ngày, sáng hẳn 5 tiếng.")
  }

  func testQuickActionsLeaveTheScheduleAndComeBackToIt() {
    let app = launch()
    connect(app)
    tap(app, "quick-off")
    expect(app, "notice", contains: "Đã tắt đèn.")
    expect(app, "hand", contains: "Đèn đang tắt bằng tay, không chạy theo lịch.")
    tap(app, "quick-full")
    expect(app, "hand", contains: "Đèn đang chỉnh tay (100%), không chạy theo lịch.")
    tap(app, "quick-auto")
    expect(app, "notice", contains: "Đèn chạy lại theo lịch.")
    XCTAssertTrue(element(app, "hand").waitForNonExistence(timeout: 5), "still shown as set by hand")
    XCTAssertFalse(element(app, "quick-auto").isEnabled)
    // Nothing written from AquaTome yet: the light only goes back to the schedule it holds, one frame after the levels.
    expectFrames(app, ".* 07 02 64 .. \\| 5a 01 08 .. .. 05 12 ff ff ..")
  }

  // "Bật với màu của lịch". The weekday masks are today's, whichever day the flow runs: the kit's tests check the bits.
  private let sixDays = "(3f|5f|6f|77|7b|7d|7e)", oneDay = "(40|20|10|08|04|02|01)"

  func testLightsUpWithTheSchedulesColoursUntilItsOffThenTheoLichWritesEveryDayAgain() {
    let app = launch("-now", "08:00") // before the schedule's on
    connect(app)
    // Only with a schedule AquaTome wrote: the light's own isn't known.
    XCTAssertFalse(element(app, "quick-as-scheduled").exists, "offered with no schedule written from AquaTome")
    tap(app, "preset-new")
    write(app)
    expect(app, "notice", contains: "Đã ghi: bật 13:00, tắt 19:00.")
    tap(app, "quick-as-scheduled")
    let confirm = app.alerts.buttons["Bật với màu của lịch"]
    XCTAssertTrue(confirm.waitForExistence(timeout: 5), "no confirmation")
    let asked = app.alerts.staticTexts.matching(NSPredicate(format: "label == %@", "Đèn sáng từ bây giờ tới 19:00 (giờ tắt của lịch), 11 giờ."))
    XCTAssertTrue(asked.firstMatch.exists, "the confirmation doesn't say until when")
    confirm.tap()
    expect(app, "notice", contains: "Đèn sáng với màu của lịch tới 19:00, rồi tự chạy lại theo lịch.")
    // The scenes cleared, the six other days as they were, today's from a ramp ago (07:30) to the schedule's own 19:00,
    // then one status read.
    expectFrames(app, ".* 05 28 ff ff .. \\| .* 05 12 ff ff .. \\| a5 01 13 .. .. 19 0d 00 13 00 1e \(sixDays) 28 28 28 ff ff ff ff ff .. "
                 + "\\| a5 01 13 .. .. 19 07 1e 13 00 1e \(oneDay) 28 28 28 ff ff ff ff ff .. \\| 5a 01 06 .. .. 04 01 ..")

    // "Theo lịch": the schedule for every day again, and nothing left to take back.
    tap(app, "quick-auto")
    expect(app, "notice", contains: "Đèn chạy lại theo lịch.")
    expectFrames(app, ".* 05 28 ff ff .. \\| .* 05 12 ff ff .. \\| a5 01 13 .. .. 19 0d 00 13 00 1e 7f 28 28 28 ff .*")
    let back = XCTNSPredicateExpectation(predicate: NSPredicate(format: "isEnabled == false"), object: element(app, "quick-auto"))
    XCTAssertEqual(XCTWaiter().wait(for: [back], timeout: 5), .completed, "“Theo lịch” still offered")
  }

  func testAfterTheSchedulesOffItLightsUpForAnHourOrTwo() {
    let app = launch("-now", "21:00") // after the schedule's off
    connect(app)
    tap(app, "preset-new")
    write(app)
    expect(app, "notice", contains: "Đã ghi: bật 13:00, tắt 19:00.")
    tap(app, "quick-as-scheduled")
    let hour = app.buttons["1 giờ, tới 22:00"]
    XCTAssertTrue(hour.waitForExistence(timeout: 5), "no hour to choose")
    XCTAssertTrue(app.buttons["2 giờ, tới 23:00"].exists, "no two hours to choose")
    hour.tap()
    expect(app, "notice", contains: "Đèn sáng với màu của lịch tới 22:00, rồi tự chạy lại theo lịch.")
    // Today's period is the schedule's own, stretched to 22:00: never past it into the night.
    expectFrames(app, ".* a5 01 13 .. .. 19 0d 00 13 00 1e \(sixDays) 28 28 28 ff ff ff ff ff .. "
                 + "\\| a5 01 13 .. .. 19 0d 00 16 00 1e \(oneDay) 28 28 28 ff ff ff ff ff .. \\| 5a 01 06 .. .. 04 01 ..")
  }

  func testTheFirstConnectionAfterItEndsPutsTheScheduleForEveryDayBack() {
    var app = launch("-now", "08:00")
    connect(app)
    tap(app, "preset-new")
    write(app)
    expect(app, "notice", contains: "Đã ghi: bật 13:00, tắt 19:00.")
    tap(app, "quick-as-scheduled")
    let confirm = app.alerts.buttons["Bật với màu của lịch"]
    XCTAssertTrue(confirm.waitForExistence(timeout: 5), "no confirmation")
    confirm.tap()
    expect(app, "notice", contains: "Đèn sáng với màu của lịch tới 19:00")
    app.terminate()

    // Past its end: connected again, the light gets the schedule for every day before the card says it's connected.
    app = launch("-now", "20:00", reset: false)
    tap(app, "saved-light")
    expect(app, "notice", contains: "Đã kết nối WRGB II Slim.")
    expectFrames(app, ".* 05 28 ff ff .. \\| .* 05 12 ff ff .. \\| a5 01 13 .. .. 19 0d 00 13 00 1e 7f 28 28 28 ff .*")
    XCTAssertFalse(element(app, "quick-auto").isEnabled, "still taken for a light with a period for today alone")
  }

  func testADroppedLightConnectsAgainWithoutAScan() {
    // The fake light drops at the first level set by hand, and no scan sees it again: only connecting to it as it was
    // works.
    let app = launch("-fake-drop")
    connect(app)
    tap(app, "quick-off")
    expect(app, "notice", contains: "Mất kết nối với đèn.")
    expect(app, "card-title", contains: "Mất kết nối với WRGB II Slim")
    expect(app, "saved-light", contains: "Kết nối lại")
    tap(app, "notice-action")
    expect(app, "notice", contains: "Đã kết nối WRGB II Slim.")
    expect(app, "light-meta", contains: "firmware 24")
  }

  func testALightThatDropsWhileBeingReadCanBeConnectedAgain() {
    let app = launch("-fake-drop-reading")
    tap(app, "scan")
    XCTAssertTrue(app.buttons["light"].firstMatch.waitForExistence(timeout: 20), "no light found")
    tap(app, "light")
    expect(app, "notice", contains: "Mất kết nối với đèn.")
    XCTAssertTrue(element(app, "scan").waitForExistence(timeout: 5), "the card stayed on “Đang kết nối…”")
    tap(app, "notice-action")
    expect(app, "notice", contains: "Đã kết nối WRGB II Slim.")
  }

  // At the largest text the row's button squeezed its words into a narrow column beside it (shot in v2's tabs, 8 Nov).
  func testASavedLightsButtonGoesUnderItsWordsAtTheLargestText() {
    let app = launch("-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL")
    tap(app, "scan")
    XCTAssertTrue(app.buttons["light"].firstMatch.waitForExistence(timeout: 20), "no light found")
    tap(app, "light")
    expect(app, "notice", contains: "Đã kết nối")
    tap(app, "disconnect")
    let button = scrolledTo(app, "saved-light")
    XCTAssertTrue(button.isHittable, "Kết nối not reached by scrolling")
    XCTAssertGreaterThanOrEqual(button.frame.minY, element(app, "saved-meta").frame.maxY, "Kết nối beside the light's words")
  }

  func testRenamesAndForgetsTheLight() {
    let app = launch()
    connect(app)
    let field = scrolledTo(app, "nickname")
    field.tap()
    field.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: 20) + "Bể phòng khách\n")
    expect(app, "notice", contains: "Đã đổi tên đèn.")
    expect(app, "light-meta", contains: "WRGB II Slim · firmware 24")
    tap(app, "disconnect")
    expect(app, "saved-name", contains: "Bể phòng khách")
    tap(app, "forget")
    expect(app, "notice", contains: "Đã quên đèn trên máy này.")
    expect(app, "card-title", contains: "Kết nối đèn của bạn")
    XCTAssertFalse(element(app, "saved-name").exists)
  }

  func testWithoutBluetoothTheScheduleCanStillBePlanned() {
    let app = launch("-fake-no-bluetooth")
    expect(app, "unsupported", contains: "AquaTome chưa được dùng Bluetooth.")
    XCTAssertTrue(element(app, "settings").exists, "no way to the Settings app")
    XCTAssertFalse(element(app, "scan").exists)
    tap(app, "preset-new")
    expect(app, "hours", contains: "Đèn sáng 6 tiếng mỗi ngày, sáng hẳn 5 tiếng.")
    XCTAssertFalse(element(app, "write").isEnabled)
  }

  func testOldFirmwareCannotWriteSchedules() {
    let app = launch("-fake-old-firmware")
    connect(app)
    expect(app, "notice", contains: "firmware 19: bản này chưa hẹn giờ được")
    XCTAssertFalse(element(app, "write").isEnabled)
  }

  func testDisconnectGoesBackToFindingLights() {
    let app = launch()
    connect(app)
    app.buttons["disconnect"].tap()
    XCTAssertTrue(app.buttons["scan"].waitForExistence(timeout: 5))
    XCTAssertFalse(element(app, "notice").exists, "the connected light's notice stayed")
  }

  func testDisconnectWhileReadingTheLightReportsNothing() {
    // The first status read takes seconds. At -fake-slow's 1.5 s the card turned to the connected screen between the tap on
    // Hủy being aimed and landing, so it hit nothing and the light stayed connected (main's run, 7 Nov).
    let app = launch("-fake-slower")
    app.buttons["scan"].tap()
    let light = app.buttons["light"].firstMatch
    XCTAssertTrue(light.waitForExistence(timeout: 20), "no light found")
    light.tap()
    XCTAssertTrue(app.buttons["disconnect"].waitForExistence(timeout: 5), "not connecting")
    XCTAssertEqual(app.buttons["disconnect"].label, "Hủy", "already connected: not a disconnect while reading")
    app.buttons["disconnect"].tap()
    XCTAssertTrue(app.buttons["scan"].waitForExistence(timeout: 5))
    // The read stops without an answer (timeout 2 s, after a 4 s frame): that is no error to the reader.
    let notice = element(app, "notice")
    let shown = XCTWaiter.wait(for: [expectation(for: NSPredicate(format: "exists == true"), evaluatedWith: notice)], timeout: 8)
    XCTAssertNotEqual(shown, .completed, "notice after a deliberate disconnect: “\(notice.label)”")
  }

  func testWritingAScheduleEndsTheManualLevels() {
    let app = launch()
    connect(app)
    tap(app, "try")
    expect(app, "notice", contains: "Đèn đang hiện màu thử.")
    expect(app, "try", contains: "Thôi thử, chạy theo lịch")
    expectFrames(app, ".*5a 01 08 .. .. 05 0b ff ff .. \\| .* 07 02 46 ..") // the light in manual mode, at 70%
    write(app)
    expect(app, "notice", contains: "Đã ghi")
    // The light runs the schedule again: the test colour no longer holds.
    expect(app, "try", contains: "Thử màu trên đèn")
    XCTAssertFalse(element(app, "quick-auto").isEnabled, "“Theo lịch” with nothing set by hand")
  }


  func testPresetsByTankTypeSayWhyMarkTheChosenOneAndKeepTheMix() {
    let app = launch()
    expect(app, "preset-fish", contains: "Bể cá, không trồng cây")
    expect(app, "preset-fish", contains: "12:00–20:00 · 40%")
    expect(app, "preset-fish", contains: "Đủ để ngắm cá, ít rêu.")
    XCTAssertTrue(element(app, "preset-settled").isSelected, "the form starts as “Bể đã ổn định”, unmarked")
    // A look mixed first (70, 56, 35): a preset sets the brightness and keeps the mix.
    tap(app, "look-warm")
    tap(app, "each")
    expect(app, "level-1", value: "56%")
    tap(app, "preset-fish")
    XCTAssertTrue(element(app, "preset-fish").isSelected, "the chosen preset unmarked")
    XCTAssertFalse(element(app, "preset-settled").isSelected, "a preset with the same hours but brighter marked too")
    expect(app, "hours", contains: "Đèn sáng 8 tiếng mỗi ngày, sáng hẳn 7 tiếng. 6–8 tiếng là vừa cho bể thủy sinh.")
    expect(app, "master", value: "40%")
    expect(app, "level-1", value: "32%")
    expect(app, "level-2", value: "20%")
    XCTAssertTrue(element(app, "look-warm").isSelected, "the mix not kept")
    tap(app, "preset-settled")
    expect(app, "master", value: "70%")
    expect(app, "level-1", value: "56%")
    XCTAssertFalse(element(app, "preset-fish").isSelected, "the preset left still marked")
  }

  func testTheDaysHandlesAndTheRampMenuSetTheScheduleWritten() {
    let app = launch()
    connect(app)
    expect(app, "handle-on", value: "Bật lúc 12:00")
    expect(app, "handle-off", value: "Tắt lúc 20:00")
    expect(app, "handle-ramp", value: "30 phút")
    // A touch held still changes nothing, even one beside the handle's line (it once jumped the time to the finger).
    _ = scrolledTo(app, "day")
    element(app, "handle-on").coordinate(withNormalizedOffset: CGVector(dx: 0.1, dy: 0.8)).press(forDuration: 0.6)
    element(app, "handle-off").coordinate(withNormalizedOffset: CGVector(dx: 0.9, dy: 0.8)).press(forDuration: 0.6)
    expect(app, "handle-on", value: "Bật lúc 12:00")
    expect(app, "handle-off", value: "Tắt lúc 20:00")
    XCTAssertTrue(element(app, "preset-settled").isSelected, "a touch on a handle changed the schedule")
    drag(app, "handle-on", from: 12 * 60, to: 14 * 60)
    expect(app, "handle-on", value: "Bật lúc 14:00")
    expect(app, "hours", contains: "Đèn sáng 6 tiếng mỗi ngày, sáng hẳn 5 tiếng. 6–8 tiếng là vừa")
    drag(app, "handle-off", from: 20 * 60, to: 23 * 60)
    expect(app, "handle-off", value: "Tắt lúc 23:00")
    expect(app, "hours", contains: "Đèn sáng 9 tiếng mỗi ngày, sáng hẳn 8 tiếng. Trên 8 tiếng dễ lên rêu.")
    drag(app, "handle-ramp", from: 30, to: 60)
    expect(app, "handle-ramp", value: "60 phút")
    expect(app, "hours", contains: "sáng hẳn 7 tiếng")
    // Off stays two ramps after on, however far it is dragged.
    drag(app, "handle-off", from: 23 * 60, to: 12 * 60)
    expect(app, "handle-off", value: "Tắt lúc 16:00")
    expect(app, "hours", contains: "Đèn sáng 2 tiếng mỗi ngày, sáng hẳn 0 tiếng. Dưới 5 tiếng, cây trồng lớn chậm.")
    drag(app, "handle-off", from: 16 * 60, to: 22 * 60)
    expect(app, "handle-off", value: "Tắt lúc 22:00")
    // The exact fields follow, and the ramp menu sets the ramp.
    XCTAssertEqual(element(app, "on").buttons.firstMatch.value as? String, "14:00", "the on time doesn't follow the day")
    XCTAssertEqual(element(app, "off").buttons.firstMatch.value as? String, "22:00", "the off time doesn't follow the day")
    tap(app, "ramp")
    let choice = app.buttons["45 phút"]
    XCTAssertTrue(choice.waitForExistence(timeout: 5), "no 45-minute ramp in the menu")
    choice.tap()
    expect(app, "handle-ramp", value: "45 phút")
    write(app)
    expect(app, "notice", contains: "Đã ghi: bật 14:00, tắt 22:00.")
    // 14:00, 22:00, a 45-minute ramp, 70% each.
    expectFrames(app, ".*a5 01 13 .. .. 19 0e 00 16 00 2d 7f 46 46 46 .*")
  }

  func testLooksOneBrightnessAndEachColourMixTheLight() {
    let app = launch()
    expect(app, "tank-now", contains: "Bây giờ")
    expect(app, "tank-now", contains: "Màu trên màn hình chỉ gần đúng.")
    XCTAssertTrue(element(app, "look-natural").isSelected, "an even mix not marked “Tự nhiên”")
    tap(app, "look-red")
    XCTAssertTrue(element(app, "look-red").isSelected, "the chosen look unmarked")
    XCTAssertFalse(element(app, "look-natural").isSelected, "the look left still marked")
    tap(app, "each")
    expect(app, "level-0", value: "70%")
    expect(app, "level-1", value: "56%")
    expect(app, "level-2", value: "53%")
    // One brightness for every channel: the mix stays the look.
    // Down to almost nothing and back up: the look as it is at full, not a mix rounded low (100/80/80) or at 70%
    // (100/80/76). Not to 0%, which is no look at all, as on the site.
    let low = slideLow(app, "master")
    XCTAssertFalse(["70%", "0%"].contains(low ?? ""), "the brightness at \(low ?? "?"), not low and above 0")
    XCTAssertTrue(element(app, "look-red").isSelected, "the mix changed with the brightness (at \(low ?? "?"))")
    slideToEnd(app, "master")
    expect(app, "master", value: "100%")
    expect(app, "level-0", value: "100%")
    expect(app, "level-1", value: "80%")
    expect(app, "level-2", value: "75%")
    XCTAssertTrue(element(app, "look-red").isSelected, "the mix changed with the brightness")
    // One colour by hand: no look any more, and the brightness is the brightest channel's.
    slideToEnd(app, "level-1")
    expect(app, "level-1", value: "100%")
    expect(app, "master", value: "100%")
    XCTAssertFalse(element(app, "look-red").isSelected, "a look marked for a mix of its own")
  }

  func testTryingAColourShowsItOnTheLightThenTheScheduleRunsAgain() {
    let app = launch()
    connect(app)
    tap(app, "try")
    expect(app, "notice", contains: "Đèn đang hiện màu thử.")
    // Manual mode, then each channel at 70%.
    expectFrames(app, ".*5a 01 08 .. .. 05 0b ff ff .. \\| 5a 01 07 .. .. 07 00 46 .. \\| 5a 01 07 .. .. 07 01 46 .. \\| 5a 01 07 .. .. 07 02 46 ..")
    // Each change shows at once.
    tap(app, "look-warm")
    expectFrames(app, ".* 07 00 46 .. \\| 5a 01 07 .. .. 07 01 38 .. \\| 5a 01 07 .. .. 07 02 23 ..")
    tap(app, "try")
    expect(app, "notice", contains: "Đèn chạy lại theo lịch.")
    expect(app, "try", contains: "Thử màu trên đèn")
    // Nothing written from AquaTome yet: only the scene mode, after the levels.
    expectFrames(app, ".* 07 02 23 .. \\| 5a 01 08 .. .. 05 12 ff ff ..")
  }

  func testTheDayPreviewStopsAtOnceOnTheScreenAndOnTheLight() {
    // Two minutes long: no step of the test, however slow the runner, outlasts it, so only "Dừng" can end it.
    let app = launch("-preview-seconds", "120")
    // Without a light: on the screen only.
    tap(app, "play")
    expect(app, "play", contains: "Dừng")
    tap(app, "play")
    expect(app, "play", contains: "Xem thử cả ngày", timeout: 3)
    // One playing on the screen stops when a light connects: the light wasn't part of it.
    tap(app, "play")
    expect(app, "play", contains: "Dừng")
    connect(app)
    expect(app, "play", contains: "Xem thử cả ngày trên đèn")
    // "Dừng" on the light: its own schedule again at once (the scene mode: nothing written yet). Nothing is written
    // while it plays.
    XCTAssertTrue(element(app, "write").isEnabled, "the schedule can't be written before the preview")
    tap(app, "play")
    expectFrames(app, ".*5a 01 08 .. .. 05 0b ff ff .*")
    XCTAssertFalse(element(app, "write").isEnabled, "the schedule can be written while the day plays on the light")
    tap(app, "play")
    expect(app, "notice", contains: "Xong. Đèn chạy lại theo lịch.", timeout: 4)
    expectFrames(app, ".* 5a 01 08 .. .. 05 12 ff ff ..")
    let writable = expectation(for: NSPredicate(format: "enabled == true"), evaluatedWith: element(app, "write"))
    XCTAssertEqual(XCTWaiter.wait(for: [writable], timeout: 5), .completed, "writing still off after the preview")
  }

  func testTheDayPreviewPlaysOnTheLightThenTheScheduleRunsAgain() {
    // Ninety seconds (the site's ten, slowed): the light holds full for about 26 of them (from 47 s to 73 s), and the
    // frames read keep only the last twelve, which the evening's dimming then replaces. At forty seconds it held full
    // for twelve, and a look on GitHub's Mac took longer: twice (16 and 17 Nov) the first try read only the dimming.
    let app = launch("-preview-seconds", "90")
    connect(app)
    // The whole day: the light follows it to full (70%) at noon, off at 20:00, then its own schedule.
    tap(app, "play")
    expectFrames(app, ".* 07 02 46 .*", timeout: 80)
    expect(app, "play", contains: "Xem thử cả ngày trên đèn", timeout: 60)
    expectFrames(app, ".* 07 02 00 .. \\| 5a 01 08 .. .. 05 12 ff ff ..")
  }

  func testLeavingTheAppPutsATestColourBackOnTheScheduleWithOneFrame() {
    let app = launch("-preview-seconds", "120") // the preview is stopped by leaving, never by its end

    connect(app)
    tap(app, "try")
    expectFrames(app, ".* 07 02 46 ..")
    leaveAndComeBack(app)
    // One frame, the scene mode: the light runs what it holds; nothing cleared, nothing written again.
    expectFrames(app, ".* 07 02 46 .. \\| 5a 01 08 .. .. 05 12 ff ff ..")
    expect(app, "try", contains: "Thử màu trên đèn")
    // The day preview too: once it has sent its first levels (manual mode, off before 12:00), it stops there.
    tap(app, "play")
    expectFrames(app, ".* 05 12 ff ff .. \\| 5a 01 08 .. .. 05 0b ff ff .. \\| .*")
    XCTAssertFalse(element(app, "notice").exists, "the last notice still showing as the preview starts")
    leaveAndComeBack(app)
    expect(app, "notice", contains: "Đèn chạy lại theo lịch.")
    expect(app, "notice", lacks: "Xong") // stopped, not played to its end
    expect(app, "play", contains: "Xem thử cả ngày trên đèn")
    expectFrames(app, ".* 07 02 .. .. \\| 5a 01 08 .. .. 05 12 ff ff ..")
    // "Tắt đèn" is meant to hold: it stays when the app leaves.
    tap(app, "quick-off")
    expect(app, "hand", contains: "Đèn đang tắt bằng tay")
    expectFrames(app, ".* 07 02 00 ..")
    leaveAndComeBack(app)
    // Still last: the "off" level (any frame after it would be the light sent back to its schedule).
    let undone = expectation(for: NSPredicate(format: "NOT (label MATCHES %@)", ".* 07 02 00 .."), evaluatedWith: element(app, "frames"))
    XCTAssertEqual(XCTWaiter.wait(for: [undone], timeout: 4), .timedOut, "“Tắt đèn” undone when the app left")
  }

  func testLeavingWhileATestColourIsStillOnItsWaySendsTheSceneModeLast() {
    // The slow fake light takes 1.5 s a frame: the app leaves while the colour's levels are still being sent.
    let app = launch("-fake-slow")
    connect(app)
    tap(app, "try")
    expectFrames(app, ".*5a 01 08 .. .. 05 0b ff ff ..")
    leaveAndComeBack(app)
    // The levels already on their way, then the scene mode, and nothing after it (no manual mode again).
    expectFrames(app, ".* 07 02 46 .. \\| 5a 01 08 .. .. 05 12 ff ff ..", timeout: 20)
    let more = expectation(for: NSPredicate(format: "NOT (label MATCHES %@)", ".* 05 12 ff ff .."), evaluatedWith: element(app, "frames"))
    XCTAssertEqual(XCTWaiter.wait(for: [more], timeout: 4), .timedOut, "frames after the scene mode")
  }

  func testDisconnectingMidTestPutsTheLightBackOnItsSchedule() {
    let app = launch()
    connect(app)
    tap(app, "try")
    expectFrames(app, ".* 07 02 46 ..")
    XCTAssertFalse(element(app, "hand").exists, "the card says “set by hand” for a colour being tried")
    // "Ngắt kết nối" mid-test: the scene mode goes first, then the link drops.
    tap(app, "disconnect")
    expectFrames(app, ".* 07 02 46 .. \\| 5a 01 08 .. .. 05 12 ff ff ..")
    // Connected again: nothing left set by hand.
    connect(app)
    XCTAssertFalse(element(app, "hand").exists, "the light is kept as set by hand after it went back to its schedule")
    XCTAssertFalse(element(app, "quick-auto").isEnabled, "“Theo lịch” with nothing set by hand")
  }

  func testDisconnectingMidPreviewPutsTheLightBackOnItsSchedule() {
    let app = launch("-preview-seconds", "120")
    connect(app)
    // Once it has sent its first levels: manual mode, then off (before 12:00).
    tap(app, "play")
    expectFrames(app, ".*5a 01 08 .. .. 05 0b ff ff .. \\| .* 07 02 00 ..")
    tap(app, "disconnect")
    expectFrames(app, ".* 5a 01 07 .. .. 07 02 .. .. \\| 5a 01 08 .. .. 05 12 ff ff ..")
    expect(app, "play", contains: "Xem thử cả ngày")
  }

  func testALightThatDropsMidTestIsKeptAsSetByHandUntilTheoLich() {
    // The fake light drops at the first level set by hand: the colour test's first level.
    let app = launch("-fake-drop")
    connect(app)
    tap(app, "try")
    expect(app, "notice", contains: "Mất kết nối với đèn.")
    tap(app, "notice-action")
    expect(app, "notice", contains: "Đã kết nối WRGB II Slim.")
    // It can't be told to go back while dropped: the card says it is off its schedule, and "Theo lịch" takes it back.
    expect(app, "hand", contains: "Đèn đang chỉnh tay (70%), không chạy theo lịch.")
    XCTAssertTrue(element(app, "quick-auto").isEnabled, "no “Theo lịch” for a light left on a test colour")
    tap(app, "quick-auto")
    expect(app, "notice", contains: "Đèn chạy lại theo lịch.")
    expectFrames(app, ".* 5a 01 08 .. .. 05 12 ff ff ..")
    XCTAssertFalse(element(app, "hand").exists, "still kept as set by hand after “Theo lịch”")
  }

  func testTheWriteBarStaysInViewAndSaysWhatWillBeWritten() {
    let app = launch()
    // Without a light: what would be written, and why it can't be yet, in view at the top of the screen.
    expect(app, "summary", contains: "12:00–20:00 · 70% · 8 tiếng")
    XCTAssertTrue(element(app, "write").isHittable, "the write bar isn't in view at the top of the screen")
    XCTAssertFalse(element(app, "write").isEnabled)
    XCTAssertTrue(text(app, "Kết nối đèn để ghi lịch. Lịch này được nhớ trên máy.").exists, "no note without a light")
    tap(app, "preset-new")
    expect(app, "summary", contains: "13:00–19:00 · 40% · 6 tiếng")
    drag(app, "handle-off", from: 19 * 60, to: 19 * 60 + 30)
    expect(app, "summary", contains: "13:00–19:30 · 40% · 6,5 tiếng")
    connect(app)
    XCTAssertFalse(text(app, "Kết nối đèn để ghi lịch.").exists, "the note for no light, with a light")
    // At the end of the screen too: written from wherever the reader is.
    _ = scrolledTo(app, text(app, "AquaTome không liên quan tới hãng Chihiros"))
    XCTAssertTrue(element(app, "write").isHittable, "the write bar isn't in view at the end of the screen")
    write(app)
    expect(app, "notice", contains: "Đã ghi: bật 13:00, tắt 19:30.")
    expect(app, "write", contains: "Đèn đang dùng lịch này")
    expectWholeBar(app)
    // What writing does is said once, in the notes at the end.
    XCTAssertEqual(app.staticTexts.matching(NSPredicate(format: "label CONTAINS %@", "Ghi lịch mới sẽ xóa các lịch đang lưu trên đèn")).count, 1)
  }

  // Indonesian's "Lampu sedang memakai jadwal ini" left the summary beside it a column so narrow its times broke over
  // four lines (12:00– / 20:00 · / 70% · 8 / jam): it goes above the button instead, on one line.
  func testTheWriteBarKeepsItsTimesWholeBesideALongerButton() {
    let app = launch(indonesian: true)
    app.buttons["scan"].tap()
    let light = app.buttons["light"].firstMatch
    XCTAssertTrue(light.waitForExistence(timeout: 20), "no light found")
    light.tap()
    expect(app, "notice", contains: "terhubung") // its status read: Đã kết nối
    tap(app, "write")
    let confirm = app.alerts.buttons["Simpan jadwal"]
    XCTAssertTrue(confirm.waitForExistence(timeout: 5), "no confirmation")
    confirm.tap()
    expect(app, "write", contains: "Lampu sedang memakai jadwal ini")
    XCTAssertEqual(element(app, "summary").label, "12:00–20:00 · 70% · 8 jam")
    expectWholeBar(app)
  }

  func testASavedScheduleIsUsedAgainAndTheLastSixAreListed() {
    let app = launch()
    connect(app)
    XCTAssertFalse(text(app, "Lịch đã ghi cho đèn này").exists, "a list with nothing written")
    tap(app, "preset-new")
    write(app)
    expect(app, "notice", contains: "Đã ghi: bật 13:00, tắt 19:00.")
    tap(app, "preset-settled")
    tap(app, "write")
    expect(app, "notice", contains: "Đã ghi: bật 12:00, tắt 20:00.")
    // The last one written first, in use; the one before it can be used again, with its preset's name and ramp.
    var rows = savedRows(app)
    XCTAssertEqual(rows.count, 2, "\(rows)")
    XCTAssertTrue(rows[0].contains("12:00–20:00 · 70%") && rows[0].contains("Bể đã ổn định · sáng dần 30 phút"), rows[0])
    XCTAssertTrue(rows[1].contains("13:00–19:00 · 40%") && rows[1].contains("Bể mới trồng · sáng dần 30 phút"), rows[1])
    XCTAssertEqual(app.descendants(matching: .any).matching(identifier: "in-use").count, 1)
    let first = element(app, "saved-schedule").frame
    XCTAssertTrue(first.minY...first.maxY ~= element(app, "in-use").frame.midY, "“Đang dùng” isn't on the last one written")

    // Used again while a colour is tried on the light: the form takes it, and the light shows its colour.
    tap(app, "try")
    expect(app, "notice", contains: "Đèn đang hiện màu thử.")
    let again = app.buttons.matching(identifier: "reuse").firstMatch
    XCTAssertEqual(again.label, "Dùng lại: 13:00–19:00 · 40%")
    scrolledTo(app, again).tap()
    expect(app, "notice", contains: "Đã mở lịch 13:00–19:00 · 40%. Bấm “Ghi lịch vào đèn” để dùng.")
    expect(app, "summary", contains: "13:00–19:00 · 40% · 6 tiếng")
    expectFrames(app, ".* 07 00 28 .. \\| 5a 01 07 .. .. 07 01 28 .. \\| 5a 01 07 .. .. 07 02 28 ..")
    tap(app, "write")
    expect(app, "notice", contains: "Đã ghi: bật 13:00, tắt 19:00.")
    XCTAssertFalse(app.alerts.firstMatch.exists, "asked again with a known schedule on the light")
    expectFrames(app, ".*a5 01 13 .. .. 19 0d 00 13 00 1e 7f 28 28 28 ff .*")
    // Written again, it is the one in use, first, with its name; nothing is listed twice.
    rows = savedRows(app)
    XCTAssertEqual(rows.count, 2, "\(rows)")
    XCTAssertTrue(rows[0].contains("13:00–19:00 · 40%") && rows[0].contains("Bể mới trồng"), rows[0])
    XCTAssertEqual(app.buttons.matching(identifier: "reuse").firstMatch.label, "Dùng lại: 12:00–20:00 · 70%")
    // Its colour changed and written: a new schedule, still with the name of the one used again.
    tap(app, "look-warm")
    tap(app, "write")
    expect(app, "notice", contains: "Đã ghi: bật 13:00, tắt 19:00.")
    expectFrames(app, ".*a5 01 13 .. .. 19 0d 00 13 00 1e 7f 28 20 14 ff .*")
    rows = savedRows(app)
    XCTAssertEqual(rows.count, 3, "\(rows)")
    XCTAssertTrue(rows[0].contains("13:00–19:00 · 40%") && rows[0].contains("Bể mới trồng"), rows[0])

    // Seven different schedules written: the last six are listed, and the one written longest ago (“Bể đã ổn định”)
    // drops off.
    for (preset, time) in [("preset-algae", "bật 14:00, tắt 20:00"), ("preset-fish", "bật 12:00, tắt 20:00")] {
      tap(app, preset)
      tap(app, "write")
      expect(app, "notice", contains: "Đã ghi: \(time).")
    }
    for off in [21, 22] {
      drag(app, "handle-off", from: Double(off - 1) * 60, to: Double(off) * 60)
      tap(app, "write")
      expect(app, "notice", contains: "Đã ghi: bật 12:00, tắt \(off):00.")
    }
    rows = savedRows(app)
    XCTAssertEqual(rows.count, 6, "\(rows)")
    XCTAssertTrue(rows[0].contains("12:00–22:00 · 40%"), rows[0])
    XCTAssertFalse(rows.contains { $0.contains("12:00–20:00 · 70%") }, "the one written longest ago is still listed: \(rows)")
  }

  func testSchedulesWrittenAreListedOnlyWhileTheLightIsConnected() {
    // Dropping at the first level set by hand.
    let app = launch("-fake-drop")
    connect(app)
    write(app)
    expect(app, "notice", contains: "Đã ghi: bật 12:00, tắt 20:00.")
    XCTAssertEqual(savedRows(app).count, 1)
    // Dropped: not listed, as on the site, which lists them only for a light that is ready.
    tap(app, "try")
    expect(app, "card-title", contains: "Mất kết nối với WRGB II Slim")
    XCTAssertFalse(element(app, "saved-schedule").exists, "schedules listed for a light that dropped")
    // Connected again: listed once the light is read.
    tap(app, "saved-light")
    expect(app, "notice", contains: "Đã kết nối WRGB II Slim.", timeout: 20)
    XCTAssertEqual(savedRows(app).count, 1)
  }

  func testWarnsWhenTheLightsOutletHasATimerThatCutsItsPower() {
    // The light's tank has the stand-in strip on it, its first outlet named "Đèn" in Smart Life, which turns that outlet
    // off at 00:00 and on at 18:00 every day: the light lost its clock in the cut.
    var app = launch("-seed-tanks", "plug", "-seed-tuya-keys", "-stand-in-timer", "enabled", "-fake-clock-unset")
    connect(app)
    expect(app, "clock", contains: "Đèn mất giờ, có thể do mất điện")
    // Nothing assumed: the outlet named for a light is offered first, and only the reader's pick is kept.
    XCTAssertFalse(element(app, "outlet-warning").exists, "warned before an outlet was picked")
    pickOutlet(app, "Đèn · Ổ cắm bể 60 (gợi ý)")
    expect(app, "light-outlet", contains: "Cắm vào ổ “Đèn” (Ổ cắm bể 60).")
    expect(app, "outlet-warning", contains: "Ổ “Đèn” tự tắt lúc 00:00 mỗi ngày. Mất điện là đèn mất giờ nên không tự bật theo lịch của nó.")
    app.terminate()

    // The timers turned off in Smart Life: the pick is kept, the timers read again, and no warning.
    app = launch("-seed-tuya-keys", "-stand-in-timer", "disabled", reset: false)
    connect(app)
    expect(app, "outlet-timers", contains: "Không thấy hẹn giờ tắt nào của ổ này trong Smart Life.")
    expect(app, "light-outlet", contains: "Cắm vào ổ “Đèn” (Ổ cắm bể 60).")
    XCTAssertFalse(element(app, "outlet-warning").exists, "warned of a timer turned off")
  }

  // A phone in another zone than the plug's (its owner abroad): the plug keeps its own time, so the warning says whose.
  func testAnOutletsTimerInAnotherZoneSaysWhose() {
    let app = launch("-seed-tanks", "plug", "-seed-tuya-keys", "-stand-in-timer", "enabled", zone: "Europe/Berlin")
    connect(app)
    pickOutlet(app, "Đèn · Ổ cắm bể 60 (gợi ý)")
    expect(app, "outlet-warning", contains: "Ổ “Đèn” tự tắt lúc 00:00 mỗi ngày (giờ Asia/Ho_Chi_Minh).")
  }

  func testTakingTheOutletBackAsksAgainAndDropsTheWarning() {
    var app = launch("-seed-tanks", "plug", "-seed-tuya-keys", "-stand-in-timer", "enabled")
    connect(app)
    pickOutlet(app, "Đèn · Ổ cắm bể 60 (gợi ý)")
    expect(app, "outlet-warning", contains: "Ổ “Đèn” tự tắt lúc 00:00 mỗi ngày.")
    // "Đổi ổ" → "Bỏ chọn ổ": no outlet, no warning, the question again.
    pickOutlet(app, "Bỏ chọn ổ")
    expect(app, "outlet-question", contains: "Đèn cắm vào ổ nào?")
    XCTAssertFalse(element(app, "outlet-warning").exists || element(app, "light-outlet").exists, "the outlet taken back is still shown")
    app.terminate()
    // Gone from the light's record, not only from the screen.
    app = launch("-seed-tuya-keys", "-stand-in-timer", "enabled", reset: false)
    connect(app)
    expect(app, "outlet-question", contains: "Đèn cắm vào ổ nào?")
    XCTAssertFalse(element(app, "light-outlet").exists, "the outlet taken back was kept")
  }

  func testALightNotOnASmartPlugIsAskedNoMoreOnThisPhone() {
    var app = launch("-seed-tanks", "plug", "-seed-tuya-keys", "-stand-in-timer", "enabled")
    connect(app)
    expect(app, "outlet-question", contains: "Đèn cắm vào ổ nào?")
    pickOutlet(app, "Đèn không cắm ổ cắm Smart Life")
    // The question goes; a quiet way to pick after all stays.
    expect(app, "pick-outlet", contains: "Chọn ổ cắm của đèn")
    XCTAssertFalse(element(app, "outlet-question").exists, "still asked which outlet")
    app.terminate()
    // Kept on this phone across a launch.
    app = launch("-seed-tuya-keys", "-stand-in-timer", "enabled", reset: false)
    connect(app)
    expect(app, "pick-outlet", contains: "Chọn ổ cắm của đèn")
    XCTAssertFalse(element(app, "outlet-question").exists, "asked again after a launch")
    // Picked after all: the outlet and its warning.
    pickOutlet(app, "Đèn · Ổ cắm bể 60 (gợi ý)")
    expect(app, "outlet-warning", contains: "Ổ “Đèn” tự tắt lúc 00:00 mỗi ngày.")
  }

  // MARK: Week Aqua

  // The Week Aqua screen, on the simulator's three 5746 lights and one 5745 (`-fake-weekaqua`). These lights answer
  // nothing: what the app shows is what it sent.

  func testWeekAquaFindsItsLightsAndSendsNothingToAnotherCode() {
    let app = launch("-fake-weekaqua")
    findWeekAqua(app)
    XCTAssertEqual(app.buttons.matching(identifier: "wa-light").count, 3)
    expect(app, "wa-unsupported", contains: "Mã 5745: chưa hỗ trợ, AquaTome không gửi gì tới đèn này.")
    XCTAssertFalse(text(app, "DYSL30").exists, "a Chihiros light listed with the Week Aqua ones")
    expect(app, "wa-no-report", contains: "Đèn Week Aqua không báo lại gì")
    // The 5745 light can't be chosen: nothing to connect to, nothing sent.
    scrolledTo(app, "wa-unsupported").tap()
    XCTAssertFalse(element(app, "wa-connect").isEnabled, "a light of another code chosen")
    XCTAssertFalse(element(app, "wa-write").isEnabled)
    let frames = element(app, "wa-frames")
    XCTAssertTrue(!frames.exists || frames.label.isEmpty, "frames sent: \(frames.label)")
    // The Chihiros screen still finds its own light only.
    app.navigationBars.buttons.firstMatch.tap()
    tap(app, "scan")
    XCTAssertTrue(app.buttons["light"].firstMatch.waitForExistence(timeout: 20), "no Chihiros light found")
    XCTAssertEqual(app.buttons.matching(identifier: "light").count, 1, "Week Aqua lights listed with the Chihiros one")
  }

  func testWeekAquaWritesAGroupInTheOrderTheLightsTakeThenSetsTheirClock() {
    let app = launch("-fake-weekaqua")
    connectWeekAquaGroup(app)
    expect(app, "wa-title", contains: "3 đèn đang kết nối")
    expect(app, "wa-last-sent", contains: "AquaTome chưa gửi gì tới các đèn này.")
    XCTAssertFalse(element(app, "wa-clock").isEnabled, "the clock set with nothing sent yet")
    // The owner's timer: on 02:50, off 02:40, past midnight.
    pick(app, "wa-on-hour", "02")
    pick(app, "wa-on-minute", "50")
    pick(app, "wa-off-hour", "02")
    pick(app, "wa-off-minute", "40")
    expect(app, "wa-hours", contains: "Đèn sáng 23 tiếng 50 phút mỗi ngày.")
    tap(app, "wa-preset-green")
    tap(app, "wa-write")
    let confirm = app.alerts.buttons["Ghi màu và giờ"]
    XCTAssertTrue(confirm.waitForExistence(timeout: 5), "the first write didn't ask")
    confirm.tap()
    expect(app, "wa-notice", contains: "Đã ghi vào 3 đèn: bật 02:50, tắt 02:40.")
    expectWeekAquaWrite(app, levels: "6c e3 73 eb", timer: "02 50 02 40 01")
    expect(app, "wa-last-sent", contains: "Lần gửi cuối từ AquaTome: Green 100% · bật 02:50, tắt 02:40")

    // The clock: the same order again, with what was sent last.
    tap(app, "wa-clock")
    expect(app, "wa-notice", contains: "Đã chỉnh giờ 3 đèn theo máy này")
    expectWeekAquaWrite(app, levels: "6c e3 73 eb", timer: "02 50 02 40 01", writes: 2)
    expect(app, "wa-clock-at", contains: "Chỉnh giờ lần cuối")
  }

  func testWeekAquaColourByHandAndItsBrightness() {
    let app = launch("-fake-weekaqua")
    connectWeekAquaGroup(app)
    tap(app, "wa-preset-green")
    slideToStart(app, "wa-uv")
    expect(app, "wa-uv", value: "0%")
    XCTAssertFalse(element(app, "wa-preset-green").isSelected, "still Green with its UV off")
    let shown = slideLow(app, "wa-brightness")
    let b = Int(shown?.dropLast() ?? "") ?? -1
    XCTAssertTrue((1..<50).contains(b), "brightness \(shown ?? "none")")
    // Green without its UV, scaled by the brightness, each level rounded.
    let l = [108, 227, 115, 0].map { ($0 * b + 50) / 100 }
    expect(app, "wa-levels", contains: "Sẽ gửi: đỏ \(l[0]), xanh lá \(l[1]), xanh dương \(l[2]), UV 0, trên thang 235.")
    tap(app, "wa-write")
    app.alerts.buttons["Ghi màu và giờ"].tap()
    expect(app, "wa-notice", contains: "Đã ghi vào 3 đèn: bật 12:00, tắt 20:00.")
    expectWeekAquaWrite(app, levels: l.prefix(3).map { String(format: "%02x", $0) }.joined(separator: " ") + " 00", timer: "12 00 20 00 01")
    expect(app, "wa-last-sent", contains: "Màu riêng \(b)% · bật 12:00, tắt 20:00")
  }

  func testWeekAquaKeepsTheGroupOnATankAndConnectsItFromThere() {
    let app = launch("-fake-weekaqua")
    connectWeekAquaGroup(app)
    tap(app, "wa-write")
    app.alerts.buttons["Ghi màu và giờ"].tap()
    expect(app, "wa-notice", contains: "Đã ghi vào 3 đèn: bật 12:00, tắt 20:00.")
    tap(app, "wa-disconnect")
    XCTAssertTrue(element(app, "wa-saved").waitForExistence(timeout: 5), "the group isn't listed as saved")
    // Kept on one new tank, each light with what was sent.
    app.openTab("Bể của tôi")
    let row = app.buttons["tank"].firstMatch
    XCTAssertTrue(row.waitForExistence(timeout: 5), "the lights weren't kept on a tank")
    XCTAssertTrue(row.label.contains("Bể của tôi") && row.label.contains("3 thiết bị"), row.label)
    row.tap()
    let sent = app.staticTexts.matching(NSPredicate(format: "label == %@", "Green 100% · bật 12:00, tắt 20:00"))
    XCTAssertTrue(sent.firstMatch.waitForExistence(timeout: 5), "what was sent isn't on the tank")
    XCTAssertEqual(sent.count, 3)
    // A light there opens the Week Aqua screen and connects the whole group.
    app.buttons["tank-light"].firstMatch.tap()
    expect(app, "wa-notice", contains: "Đã kết nối 3 đèn Week Aqua.", timeout: 20)
    expect(app, "wa-last-sent", contains: "Green 100% · bật 12:00, tắt 20:00")
    // The Chihiros screen doesn't list them among its saved lights.
    app.navigationBars.buttons.firstMatch.tap()
    expect(app, "card-title", contains: "Kết nối đèn của bạn")
    XCTAssertFalse(element(app, "saved-light").exists, "a Week Aqua light among the Chihiros ones")
  }

  /// Two tanks: the group lands on the first, and its "Bể" moves all three to the tank they light (the owner, 13 Nov:
  /// "my blackwater, weekaqua").
  func testWeekAquaTheGroupMovesToTheTankItLights() {
    let app = launch("-fake-weekaqua", "-seed-tanks", "two")
    connectWeekAquaGroup(app)
    tap(app, "wa-tank")
    let other = app.buttons["Bể nước đen"].firstMatch
    XCTAssertTrue(other.waitForExistence(timeout: 5), "no other tank in the group's Bể")
    other.tap()
    app.openTab("Bể của tôi")
    let row = app.buttons.matching(identifier: "tank").matching(NSPredicate(format: "label CONTAINS %@", "Bể nước đen")).firstMatch
    XCTAssertTrue(row.waitForExistence(timeout: 5), "no Bể nước đen in the list")
    XCTAssertTrue(row.label.contains("3 thiết bị"), row.label)
  }

  func testWeekAquaALightLostWhileWritingLeavesTheOthersWrittenWholeAndTheRecordTrue() {
    let app = launch("-fake-weekaqua", "-fake-weekaqua-drop")
    connectWeekAquaGroup(app)
    tap(app, "wa-write")
    app.alerts.buttons["Ghi màu và giờ"].tap()
    // The second light drops once it took the levels; the other two get the timer and manual mode after them.
    expect(app, "wa-notice", contains: "Mất kết nối với WEEKAQUA3.0 · …E5:F7 khi đang ghi: các đèn còn lại đã nhận đủ.")
    let clock = "ff [0-9]{2} [0-9]{2} [0-9]{2} 55 55 55 55", manual = "fd f1 55 55 55 55 55 55"
    let each: [(frame: String, lights: Int)] = [(clock, 3), (manual, 3), ("fb f9 6c e3 73 eb 55 55", 3), ("fe f9 12 00 20 00 01 00", 2),
                                                (manual, 2)]
    let frames = each.map { Array(repeating: $0.frame, count: $0.lights).joined(separator: " \\| ") }.joined(separator: " \\| ")
    wait(app, "wa-frames", NSPredicate(format: "label MATCHES %@", frames), "frames like /\(frames)/", file: #filePath, line: #line)
    // The group let go whole, to be connected again together.
    XCTAssertTrue(element(app, "wa-saved").waitForExistence(timeout: 5), "the group wasn't let go")
    // On the tank: the two written with what they were sent, the lost one with nothing.
    app.openTab("Bể của tôi")
    let row = app.buttons["tank"].firstMatch
    XCTAssertTrue(row.waitForExistence(timeout: 5), "the lights weren't kept on a tank")
    row.tap()
    let sent = app.staticTexts.matching(NSPredicate(format: "label == %@", "Green 100% · bật 12:00, tắt 20:00"))
    XCTAssertTrue(sent.firstMatch.waitForExistence(timeout: 5), "what was sent isn't on the tank")
    XCTAssertEqual(sent.count, 2)
    XCTAssertEqual(app.staticTexts.matching(NSPredicate(format: "label == %@", "AquaTome chưa gửi gì tới đèn này.")).count, 1)
    // Connected again, the group asks before writing: one of its lights has nothing from AquaTome yet.
    app.buttons["tank-light"].firstMatch.tap()
    expect(app, "wa-notice", contains: "Đã kết nối 3 đèn Week Aqua.", timeout: 20)
    tap(app, "wa-write")
    XCTAssertTrue(app.alerts.buttons["Ghi màu và giờ"].waitForExistence(timeout: 5), "the light never written to wasn't asked for")
  }

  /// The owner's Love Ecology light (13 Nov: "I cant control love exology on app"): its card is the owner's account's
  /// alone. Off goes as recorded; a swatch, then a drag of Độ sáng, each go once as a colour built at the slider's level
  /// (the simulator's stand-in keeps what it was given), the line saying what was sent without moving what's under it.
  func testTheOwnersLoveEcologyLightTakesOffThenAColour() {
    let app = launch("-fake-accounts", "on", "-reset-fake-server", "-fake-owner", "ui-apple")
    XCTAssertFalse(element(app, "lamp-off").waitForExistence(timeout: 2), "the light's card before the owner signed in")
    XCTAssertFalse(element(app, "lamp-level").exists, "the slider before the owner signed in")
    XCTAssertFalse(element(app, "lamp-trial-off").exists, "the trial row before the owner signed in")
    app.openAccount()
    app.signInWithStandInApple()
    app.openTab("Đèn")
    expect(app, "lamp-status", contains: "Chưa gửi lệnh nào từ máy này")
    // Bật and Tắt are buttons, not swatches too: the eight colours and Khác.
    XCTAssertEqual(app.buttons.matching(NSPredicate(format: "identifier IN %@", ["lamp-on", "lamp-off"])).count, 2)
    // Scrolled to: the colour grid builds only what is on the screen, and on GitHub's iPhone 17 the card's colours start
    // below the master button's card (17 Nov: "no Khác" on both tries, the recording showing the grid off the screen).
    XCTAssertTrue(scrolledTo(app, "lamp-other").exists, "no Khác")
    // Nothing sent yet: the slider rests at 100%.
    expect(app, "lamp-level", value: "100%")
    // The line is two lines high from the first frame, so sending moves nothing under it (the trial row).
    let under = gap(app, "lamp-level", "lamp-trial-off")
    tap(app, "lamp-off")
    expect(app, "lamp-status", contains: "Đã gửi “Tắt” lúc")
    // The time as the schedule writes it, 24-hour whatever the phone's setting.
    XCTAssertNotNil(element(app, "lamp-status").label.range(of: #"lúc \d{2}:\d{2}\.$"#, options: .regularExpression), element(app, "lamp-status").label)
    XCTAssertEqual(gap(app, "lamp-level", "lamp-trial-off"), under, accuracy: 0.5, "the first send moved the trial row")
    // A swatch, tapped within the light's gap after Tắt: it waits its turn, then goes at the slider's level.
    tap(app, "lamp-cyan")
    expect(app, "lamp-status", contains: "Đã gửi “Xanh lơ”, 100% lúc", timeout: 15)
    // A drag sends nothing while it moves: once, when the finger lifts, the card's colour at the new level. Aimed at 35%
    // (1–100%), where Design drew its words while the finger is down, which the line kept for the tests holds.
    let level = dragSlider(app, "lamp-level", to: 34.0 / 99)
    expect(app, "lamp-lines", contains: "Ngừng kéo để gửi “Xanh lơ”, \(level)")
    expect(app, "lamp-status", contains: "Đã gửi “Xanh lơ”, \(level) lúc", timeout: 15)
    XCTAssertEqual(element(app, "lamp-sent").label, "off cyan@100 cyan@\(level.dropLast())")
    // The owner's trial of on and off built anew (14 Nov), each broadcast as the recorded ones are, in turn.
    let trials = [("trial-off", "Tắt (tự tạo 1)"), ("trial-on", "Bật (tự tạo 1)"), ("trial-off-recorded", "Tắt (tự tạo 2)"),
                  ("trial-on-recorded", "Bật (tự tạo 2)")]
    for (id, name) in trials {
      tap(app, "lamp-" + id)
      expect(app, "lamp-status", contains: "Đã gửi “\(name)” lúc", timeout: 15)
      expect(app, "lamp-sent", contains: id)
      expect(app, "lamp-status", contains: "Đợi 10 giây rồi bấm tiếp.")
    }
  }

  // MARK: A Love Ecology light of any keeper's (docs/design/light-any-keeper.md), on the stand-in broadcaster

  /// Đèn for a signed-in keeper who isn't the owner, with two tanks.
  private func keeper(_ args: String...) -> XCUIApplication {
    let app = launch(["-fake-accounts", "on", "-reset-fake-server", "-love-ecology-any-keeper", "-seed-tanks", "two"] + args)
    XCTAssertFalse(element(app, "lamp-try").waitForExistence(timeout: 2), "the way in before signing in")
    app.openAccount()
    app.signInWithStandInApple()
    app.openTab("Đèn")
    return app
  }

  private func openTheTry(_ app: XCUIApplication) {
    tap(app, "lamp-try")
    expect(app, "lamp-try-title", contains: "Thử với đèn của bạn")
  }

  /// The page names `colour`, sends it, and asks about it.
  private func tryColour(_ app: XCUIApplication, _ colour: String, from button: String = "lamp-try-send", file: StaticString = #filePath, line: UInt = #line) {
    if button == "lamp-try-send" {
      XCTAssertTrue(app.staticTexts.matching(NSPredicate(format: "label CONTAINS %@", colour)).firstMatch.exists, "the page doesn't name \(colour)", file: file, line: line)
    }
    element(app, button).tap()
    let asks = app.staticTexts["Đèn có chuyển sang \(colour) không?"]
    XCTAssertTrue(asks.waitForExistence(timeout: 20), "it didn't ask about \(colour)", file: file, line: line)
  }

  func testAKeeperTriesTheirOwnLoveEcologyLightAndKeepsIt() {
    let app = keeper()
    XCTAssertTrue(scrolledTo(app, "lamp-try").exists, "no way in")
    XCTAssertFalse(element(app, "lamp-off").exists, "the card before a light is kept")
    openTheTry(app)
    let tank = element(app, "lamp-try-tank")
    XCTAssertGreaterThanOrEqual(heightOnPixels(tank), 44)
    // At its edge, over the word: the area takes taps, not only its frame.
    tank.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0)).withOffset(CGVector(dx: 0, dy: 3)).tap()
    XCTAssertTrue(app.buttons["Bể nước đen"].firstMatch.waitForExistence(timeout: 5), "a tap at its edge opens nothing")
    app.buttons["Bể nước đen"].firstMatch.tap()
    XCTAssertTrue(app.staticTexts["Đèn cùng loại ở gần (bể khác, nhà bên) cũng có thể đổi màu."].exists, "the neighbour's light isn't named before the send")
    tryColour(app, "màu cam")
    let yes = element(app, "lamp-yes"), no = element(app, "lamp-no")
    XCTAssertEqual(yes.frame.width, no.frame.width, accuracy: 1)
    XCTAssertEqual(yes.frame.height, no.frame.height, accuracy: 1)
    yes.tap()
    // The card, at its colour and half brightness, on the tank picked; none of the owner's trials.
    expect(app, "notice", contains: "Đã lưu đèn vào Bể nước đen.")
    expect(app, "lamp-tank", contains: "Bể nước đen")
    expect(app, "lamp-status", contains: "Đã gửi “Cam”, 50% lúc")
    expect(app, "lamp-level", value: "50%")
    XCTAssertFalse(element(app, "lamp-trial-off").exists, "the owner's trial row")
    XCTAssertFalse(element(app, "lamp-try").exists, "the way in with a light kept")

    // The first Tắt is asked about; no takes Bật and Tắt away, and the colours stay.
    tap(app, "lamp-off")
    XCTAssertTrue(element(app, "lamp-asks-off").waitForExistence(timeout: 20), "the first Tắt isn't asked about")
    tap(app, "lamp-no")
    XCTAssertTrue(element(app, "lamp-no-off").waitForExistence(timeout: 5), "it doesn't say the light takes no Tắt")
    XCTAssertFalse(element(app, "lamp-off").exists)
    XCTAssertTrue(scrolledTo(app, "lamp-blue").exists, "the colours went too")

    // Forgotten: the way in is back, and a light tried again gets Bật and Tắt back.
    tap(app, "lamp-forget")
    expect(app, "notice", contains: "Đã quên đèn trên máy này.")
    XCTAssertFalse(element(app, "lamp-tank").exists, "the card of a light forgotten")
    app.openTab("Bể của tôi")
    app.buttons.matching(NSPredicate(format: "identifier == 'tank' AND label CONTAINS %@", "Bể nước đen")).firstMatch.tap()
    XCTAssertTrue(element(app, "facts").waitForExistence(timeout: 5))
    XCTAssertFalse(element(app, "tank-light").exists, "the row of a light forgotten")
    app.openTab("Đèn")
    openTheTry(app)
    tryColour(app, "màu xanh dương")
    element(app, "lamp-yes").tap()
    XCTAssertTrue(element(app, "lamp-off").waitForExistence(timeout: 5), "a light kept again has no Tắt")
  }

  /// Each send takes the other colour, or a light that took the last shows nothing and its keeper answers no.
  func testATryNeverSendsAColourTwiceRunningAndTwoNoesKeepNothing() {
    let app = keeper()
    openTheTry(app)
    tryColour(app, "màu cam")
    tryColour(app, "màu xanh dương", from: "lamp-try-again")
    element(app, "lamp-no").tap()
    expect(app, "lamp-try-title", contains: "Thử lại ở gần hơn")
    XCTAssertTrue(app.staticTexts.matching(NSPredicate(format: "label CONTAINS %@", "Lần này là màu cam")).firstMatch.exists, "it names the colour just sent")
    // Closed and opened again: from the start, still the other colour.
    element(app, "lamp-try-x").tap()
    openTheTry(app)
    tryColour(app, "màu cam")
    element(app, "lamp-no").tap()
    expect(app, "lamp-try-title", contains: "Thử lại ở gần hơn")
    tryColour(app, "màu xanh dương")
    element(app, "lamp-no").tap()
    expect(app, "lamp-try-title", contains: "Đèn của bạn chưa dùng được với AquaTome")
    XCTAssertEqual(element(app, "lamp-try-sent").label, "orange@50 blue@50 orange@50 blue@50")
    element(app, "lamp-try-restart").tap()
    expect(app, "lamp-try-title", contains: "Thử với đèn của bạn")
    XCTAssertTrue(app.staticTexts.matching(NSPredicate(format: "label CONTAINS %@", "màu cam")).firstMatch.exists)
    element(app, "lamp-try-x").tap()
    XCTAssertTrue(scrolledTo(app, "lamp-try").exists, "the way in went with nothing kept")
    XCTAssertFalse(element(app, "lamp-tank").exists, "a light that took nothing was kept")
  }

  /// A send that didn't go says why on the page it came from, and is no answer; tapped again with nothing changed, it says
  /// so again.
  func testATryThatDoesntGoSaysWhyOnItsPage() {
    var app = keeper("-fake-lamp-off")
    openTheTry(app)
    for n in 1...2 {
      element(app, "lamp-try-send").tap()
      wait(app, "lamp-starts", NSPredicate(format: "label == %@", "\(n)"), "try \(n)", file: #filePath, line: #line)
      expect(app, "lamp-try-problem", contains: "Bật Bluetooth để gửi lệnh tới đèn.")
      expect(app, "lamp-try-title", contains: "Thử với đèn của bạn")
    }
    app.terminate()

    app = keeper("-fake-lamp-refused")
    openTheTry(app)
    element(app, "lamp-try-send").tap()
    expect(app, "lamp-try-problem", contains: "AquaTome chưa được dùng Bluetooth.")
    XCTAssertTrue(element(app, "lamp-try-settings").exists, "no way to Cài đặt")
    XCTAssertFalse(element(app, "lamp-try-send").exists)
    app.terminate()

    // The app left while the first is on air, which stops it there: it may have gone, so the next is the other colour.
    app = keeper("-lamp-on-air", "60")
    openTheTry(app)
    element(app, "lamp-try-send").tap()
    expect(app, "lamp-try-sent", contains: "orange@50")
    XCUIDevice.shared.press(.home)
    XCTAssertTrue(app.wait(for: .runningBackground, timeout: 10))
    app.activate()
    expect(app, "lamp-try-problem", contains: "Lệnh bị ngắt vì bạn rời ứng dụng.")
    XCTAssertTrue(app.staticTexts.matching(NSPredicate(format: "label CONTAINS %@", "đổi sang màu xanh dương")).firstMatch.exists, "the colour cut part-way is sent again")
  }

  /// A kept light's row on its tank's page says what this phone last sent it, whole or cut, and not a send under way or one
  /// that never started. A tap opens its card and sends nothing; signed out, it opens Tài khoản.
  func testAKeptLoveEcologyLightHasARowOnItsTanksPage() {
    let any = ["-fake-accounts", "on", "-love-ecology-any-keeper"]
    // Each send stays on air until the test lets it end, however slow the looks in between.
    let gates = LampGates()
    var app = launch(any + ["-reset-fake-server", "-seed-tanks", "lamp", "-lamp-on-air-held", "-test-gates", gates.path])
    let row = element(app, "tank-light"), title = app.staticTexts["Đèn Love Ecology"]
    app.openTab("Bể của tôi")
    app.buttons["tank"].firstMatch.tap()
    expect(app, "tank-light", contains: "Đèn Love Ecology, Đăng nhập để dùng đèn này.")
    row.tap()
    app.signInWithStandInApple()
    app.openTab("Đèn")
    openWeekAqua(app, scrolledTo(app, "weekaqua"))
    app.openTab("Bể của tôi")
    expect(app, "tank-light", contains: "Chưa gửi lệnh nào từ máy này")
    row.tap()
    XCTAssertTrue(app.navigationBars["Đèn"].waitForExistence(timeout: 5), "it doesn't open Đèn, or leaves Week Aqua's screen there")
    XCTAssertTrue(title.waitForExistence(timeout: 5) && title.isHittable, "its card isn't in view")
    XCTAssertFalse(element(app, "disconnect").exists, "it connected to a light")
    XCTAssertEqual(element(app, "lamp-starts").label, "0", "the tap sent something")

    tap(app, "lamp-orange")
    expect(app, "lamp-sent", contains: "orange@100")
    app.openTab("Bể của tôi")
    XCTAssertTrue(row.label.contains("Chưa gửi lệnh nào từ máy này"), "said before it went whole: \(row.label)")
    gates.open("lamp-on-air")
    expect(app, "tank-light", contains: "Lần cuối máy này gửi: “Cam”, 100% · ", timeout: 20)
    gates.close("lamp-on-air")
    app.openTab("Đèn")
    tap(app, "lamp-blue")
    expect(app, "lamp-sent", contains: "blue@100")
    leaveAndComeBack(app)
    expect(app, "lamp-status", contains: "Gửi “Xanh dương”, 100% bị ngắt vì bạn rời ứng dụng.")
    app.openTab("Bể của tôi")
    expect(app, "tank-light", contains: "Gửi “Xanh dương”, 100% bị ngắt vì bạn rời ứng dụng.")
    XCTAssertFalse(row.label.contains("Cam"), "an older send called the last")
    app.terminate()

    // The owner's too, at the largest text, where the master button's card fills the screen above it. Bluetooth off now. The
    // app keeps that this account isn't the owner's (OwnerAccess.notOwner): overridden, so it asks again.
    app = launch(any + ["-fake-owner", "ui-apple", "-owner.notOwner", "no one", "-fake-lamp-off", "-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL"],
                 reset: false)
    XCTAssertTrue(element(app, "master-create").waitForExistence(timeout: 20), "not the owner")
    app.openTab("Bể của tôi")
    app.buttons["tank"].firstMatch.tap()
    let again = element(app, "tank-light"), card = app.staticTexts["Đèn Love Ecology"]
    XCTAssertTrue(app.scrolledDown(to: again).isHittable, "no row for the owner")
    again.tap()
    XCTAssertTrue(card.waitForExistence(timeout: 5))
    // In the upper half, not at one height: 26.5 stops the large title's height lower than 27.2 does.
    let atTop = NSPredicate { _, _ in card.isHittable && card.frame.minY < app.frame.midY }
    XCTAssertEqual(XCTWaiter.wait(for: [expectation(for: atTop, evaluatedWith: nil)], timeout: 30), .completed, "its card isn't scrolled to: \(card.frame)")
    tap(app, "lamp-orange")
    expect(app, "lamp-status", contains: "Bật Bluetooth để gửi lệnh tới đèn.")
    app.openTab("Bể của tôi")
    expect(app, "tank-light", contains: "Lần cuối máy này gửi: “Cam”, 100% · ")
    app.scrollToAndTap("delete")
    XCTAssertTrue(app.staticTexts["Xóa bể “Bể 60” cùng 1 đèn đã lưu trên bể?"].waitForExistence(timeout: 5), "the light isn't counted in what goes")
  }

  /// Until the owner says yes, Đèn is as it was: no way in and no card for a keeper, with a light on their tank or none;
  /// and the owner's card is the same with it on.
  func testNoLoveEcologyLightForAnyKeeperUntilItsSwitchIsOn() {
    var app = launch("-fake-accounts", "on", "-reset-fake-server", "-seed-tanks", "lamp")
    app.openAccount()
    app.signInWithStandInApple()
    app.openTab("Đèn")
    XCTAssertTrue(element(app, "weekaqua").waitForExistence(timeout: 5))
    XCTAssertFalse(element(app, "lamp-try").exists, "the way in, with its switch off")
    XCTAssertFalse(element(app, "lamp-level").exists, "another keeper's card, with its switch off")
    app.openTab("Bể của tôi")
    app.buttons["tank"].firstMatch.tap()
    XCTAssertTrue(element(app, "facts").waitForExistence(timeout: 5))
    XCTAssertFalse(element(app, "tank-light").exists, "its row on the tank's page, with its switch off")
    app.terminate()

    app = launch("-fake-accounts", "on", "-reset-fake-server", "-seed-tanks", "lamp", "-fake-owner", "ui-apple", "-love-ecology-any-keeper")
    app.openAccount()
    app.signInWithStandInApple()
    app.openTab("Đèn")
    tap(app, "lamp-off")
    expect(app, "lamp-status", contains: "Đã gửi “Tắt” lúc")
    for id in ["lamp-asks-off", "lamp-tank", "lamp-forget", "lamp-try"] { XCTAssertFalse(element(app, id).exists, "\(id) on the owner's card") }
    XCTAssertTrue(scrolledTo(app, "lamp-trial-off").exists, "the owner's trial row went")
  }

  /// What this phone last sent to the Love Ecology light comes back after a relaunch, with the slider where it was; and
  /// leaving the app while a colour waits its turn cuts it off: back in the app the line says so, and "Gửi lại" sends it.
  func testTheLoveEcologyCardKeepsWhatWasSentAndWhatLeavingCutOff() {
    var app = launch("-fake-accounts", "on", "-reset-fake-server", "-fake-owner", "ui-apple")
    app.openAccount()
    app.signInWithStandInApple()
    app.openTab("Đèn")
    // Before any colour, the slider sends white.
    let level = dragSlider(app, "lamp-level", to: 0.35)
    expect(app, "lamp-status", contains: "Đã gửi “Trắng”, \(level) lúc", timeout: 15)
    XCTAssertEqual(element(app, "lamp-sent").label, "white@\(level.dropLast())")
    app.terminate()
    // The light's gap made 8 s (`-lamp-gap`), and held past it until the test opens it (`-lamp-gap-held`): green still
    // waits when the app leaves the front, however slow the taps. On 21 Nov GitHub's Mac took 11 and 13 s from red's tap
    // to green's, past red's three seconds and the gap, so green had gone in full and the card rightly said so.
    let gates = LampGates()
    app = launch("-fake-accounts", "on", "-fake-owner", "ui-apple", "-lamp-gap", "8", "-lamp-gap-held", "-test-gates", gates.path,
                 reset: false)
    expect(app, "lamp-status", contains: "Lần cuối máy này gửi: “Trắng”, \(level) · ", timeout: 20)
    expect(app, "lamp-level", value: level)
    let under = gap(app, "lamp-level", "lamp-trial-off")
    // Red goes at once; green waits for its end and the light's gap.
    tap(app, "lamp-red")
    tap(app, "lamp-green")
    expect(app, "lamp-status", contains: "Đang gửi “Xanh lá”, \(level)…")
    leaveAndComeBack(app)
    expect(app, "lamp-status", contains: "Gửi “Xanh lá”, \(level) bị ngắt vì bạn rời ứng dụng.")
    XCTAssertEqual(gap(app, "lamp-level", "lamp-trial-off"), under, accuracy: 0.5, "Gửi lại moved the trial row")
    // Red alone went: green hadn't gone when the app left (held, or still in its gap on a quick run; a hold that didn't
    // hold fails here on a slow one, never passes). The hold let go, and past the gap (8 s from red's end, a second's look
    // at the gate) green still doesn't go: leaving dropped it, not the hold.
    let n = level.dropLast()
    XCTAssertEqual(element(app, "lamp-sent").label, "red@\(n)", "green went before the app left: the flow proves nothing")
    gates.open("lamp-gap")
    let more = expectation(for: NSPredicate(format: "label != %@", "red@\(n)"), evaluatedWith: element(app, "lamp-sent"))
    more.isInverted = true
    XCTAssertEqual(XCTWaiter.wait(for: [more], timeout: 12), .completed, "green went after the app left: \(element(app, "lamp-sent").label)")
    tap(app, "lamp-again")
    expect(app, "lamp-status", contains: "Đã gửi “Xanh lá”, \(level) lúc", timeout: 15)
    XCTAssertEqual(element(app, "lamp-sent").label, "red@\(n) green@\(n)")
  }

  /// Khác's wheel: a drag on it sends once, when the finger lifts, its colour at the slider's level. VoiceOver reads it as
  /// two values: the hue by its name, one name every 15° (Design's blues at 195°, 210° and 225°), and the saturation in
  /// percent. White from its centre goes as the light took it, hue 00 00. (XCUITest can't step VoiceOver's adjustable
  /// values on iOS: the steps themselves aren't driven here.)
  func testKhacsWheelSendsOncePerDragAndIsTwoValuesToAdjust() {
    let app = signedIn()
    tap(app, "lamp-other")
    let wheel = element(app, "lamp-wheel")
    XCTAssertTrue(wheel.waitForExistence(timeout: 5), "no wheel")
    let centre = wheel.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5))
    // From the centre right (yellow-green), then down (cyan), each to 80%.
    centre.press(forDuration: 0.1, thenDragTo: wheel.coordinate(withNormalizedOffset: CGVector(dx: 0.9, dy: 0.5)))
    expect(app, "lamp-status", contains: "Đã gửi màu tự chọn, 100% lúc", timeout: 15)
    centre.press(forDuration: 0.1, thenDragTo: wheel.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.9)))
    element(app, "wheel-done").tap()
    wait(app, "lamp-sent", NSPredicate(format: "label MATCHES %@", "wheel:[0-9a-f]{4}:[0-9a-f]{4}@100 wheel:[0-9a-f]{4}:[0-9a-f]{4}@100"),
         "one send a drag", timeout: 20, file: #filePath, line: #line)
    tap(app, "lamp-other")
    let hue = element(app, "wheel-hue"), saturation = element(app, "wheel-saturation")
    XCTAssertTrue(hue.waitForExistence(timeout: 5), "no hue to adjust")
    XCTAssertEqual(hue.label, "Sắc màu")
    XCTAssertEqual(saturation.label, "Độ đậm")
    XCTAssertEqual(hue.value as? String, "xanh lơ")
    XCTAssertEqual(saturation.value as? String, "80%")
    // Round the blues near the edge, 15° apart: each its own name.
    for (degrees, name) in [(195.0, "xanh da trời"), (210, "xanh biển"), (225, "xanh coban"), (240, "xanh dương")] {
      let a = degrees * .pi / 180
      wheel.coordinate(withNormalizedOffset: CGVector(dx: 0.5 + 0.45 * sin(a), dy: 0.5 - 0.45 * cos(a))).tap()
      expect(app, "wheel-hue", value: name)
    }
    centre.tap()
    expect(app, "wheel-saturation", value: "0%")
    element(app, "wheel-done").tap()
    wait(app, "lamp-sent", NSPredicate(format: "label ENDSWITH %@", "wheel:0000:0000@100"), "white sent as hue 00 00", timeout: 25,
         file: #filePath, line: #line)
  }

  /// A record kept by an earlier build reads as far as it goes: one without a level still says what was last sent, the
  /// slider at 100%; and a kept wheel colour with a hue below 0 is taken round (−30° is 330°, "hồng"), never a crash.
  func testAKeptRecordWithoutALevelOrWithAHueBelowZeroStillReads() {
    let kept = #"{"last":{"send":{"choice":{"recording":{"_0":"off"}}},"at":785000000},"wheel":{"hue":-30,"saturation":0.5}}"#
    let app = signedIn("-loveEcology.sent", "\"" + kept.replacingOccurrences(of: "\"", with: "\\\"") + "\"")
    expect(app, "lamp-status", contains: "Lần cuối máy này gửi: “Tắt” · ")
    expect(app, "lamp-level", value: "100%")
    tap(app, "lamp-other")
    expect(app, "wheel-hue", value: "hồng")
    expect(app, "wheel-saturation", value: "50%")
  }

  /// Leaving Đèn while one colour is on air and another waits its turn (the light's gap made a minute, `-lamp-gap`):
  /// the one on air finishes, the one waiting never goes, and back on Đèn the line says what was sent.
  func testLeavingTheLightsScreenDropsWhatWaits() {
    let app = signedIn("-lamp-gap", "60")
    tap(app, "lamp-red")
    tap(app, "lamp-green")
    expect(app, "lamp-status", contains: "Đang gửi “Xanh lá”, 100%…")
    app.openTab("Bể của tôi")
    app.openTab("Đèn")
    expect(app, "lamp-status", contains: "Đã gửi “Đỏ”, 100% lúc", timeout: 15)
    XCTAssertEqual(element(app, "lamp-sent").label, "red@100")
  }

  /// A start whose answer doesn't come (the stand-in's first, eight seconds late): after about five seconds the line says
  /// it didn't go and the card takes the next tap; the late answer, when it comes, credits nothing.
  func testAStartThatDoesntAnswerGivesUpAndItsLateAnswerCreditsNothing() {
    let app = signedIn("-fake-lamp-late-first", "8")
    tap(app, "lamp-red")
    expect(app, "lamp-status", contains: "Không gửi được lệnh tới đèn. Thử lại.", timeout: 10)
    tap(app, "lamp-green")
    // On air from about seven seconds to ten, past red's late answer at eight.
    expect(app, "lamp-status", contains: "Đã gửi “Xanh lá”, 100% lúc", timeout: 15)
    XCTAssertEqual(element(app, "lamp-sent").label, "green@100")
  }

  /// A start Bluetooth had that never answers (`-fake-lamp-silent 1`): given up after five seconds, it may have gone out,
  /// so the card says that isn't known, never "Không gửi được" (the phone's broadcaster tells a stopped start it had
  /// `.cut`, Codex 18 Nov). It isn't counted as sent, and the next send goes as ever.
  func testAStartBluetoothHadThatNeverAnswersIsNotSaidNotSent() {
    let app = signedIn("-fake-lamp-silent", "1")
    tap(app, "lamp-red")
    expect(app, "lamp-status", contains: "Không rõ đèn Love Ecology đã nhận lệnh chưa. Bạn xem lại đèn.", timeout: 10)
    expect(app, "lamp-lines", lacks: "Không gửi được lệnh tới đèn")
    tap(app, "lamp-green")
    expect(app, "lamp-status", contains: "Đã gửi “Xanh lá”, 100% lúc", timeout: 15)
    XCTAssertEqual(element(app, "lamp-sent").label, "green@100", "red counted as sent")
  }

  /// A start Bluetooth had and cut before it answered (the stand-in waits 3 s for Bluetooth, then cuts it as it begins) may
  /// have gone out: what waits after it still waits the light's gap (a minute here), as after any broadcast. Without it,
  /// green went as soon as Bluetooth was back (Codex, 20 Nov).
  func testWhatWaitsAfterAStartBluetoothCutStillWaitsTheGap() {
    let app = signedIn("-fake-lamp-waits", "3", "-fake-lamp-cuts", "1", "-lamp-gap", "60")
    tap(app, "lamp-red")
    tap(app, "lamp-green")
    expect(app, "lamp-status", contains: "Đang gửi “Xanh lá”")
    // Red is cut 3 s in; green would go at once without the gap.
    _ = XCTWaiter.wait(for: [XCTestExpectation(description: "past red's cut")], timeout: 8)
    XCTAssertEqual(element(app, "lamp-starts").label, "1", "green went without the gap after red's cut")
    // Red was cut, not aired: one aired for its 3 s would have been stopped at its end, and green waited after that.
    XCTAssertEqual(element(app, "lamp-stops").label, "0", "red wasn't cut: the flow proves nothing")
    expect(app, "lamp-status", contains: "Đang gửi “Xanh lá”")
  }

  /// Signing out while a colour waits its turn: the one waiting never goes, even after the gap is released.
  /// Read from the phone's one broadcaster, on Đèn whoever is signed in: the card may be built anew after a sign-out.
  @MainActor func testSigningOutDropsWhatWaits() {
    let gates = LampGates()
    defer { try? FileManager.default.removeItem(atPath: gates.path) }
    let app = signedIn("-lamp-gap", "8", "-lamp-gap-held", "-test-gates", gates.path)
    tap(app, "lamp-red")
    expect(app, "lamp-status", contains: "Đã gửi “Đỏ”, 100% lúc", timeout: 30)
    tap(app, "lamp-green")
    expect(app, "lamp-status", contains: "Đang gửi “Xanh lá”, 100%…", timeout: 30)
    app.openAccount()
    let out = app.descendants(matching: .any)["sign-out"].firstMatch
    repeatUntil(out.exists && out.isHittable, times: 10) { app.swipeUp() }
    out.tap()
    XCTAssertTrue(app.signedOut(), "not signed out")
    app.closeAccount()

    // The debug gate only delays green. Open it and watch past the lamp's gap so a surviving send fails the test.
    let starts = element(app, "lamp-starts")
    XCTAssertTrue(starts.waitForExistence(timeout: 15), "lamp-starts missing after closing Account")
    XCTAssertEqual(starts.label, "1", "only red should have started before the gap opens")
    gates.open("lamp-gap")
    let anotherBroadcast = expectation(for: NSPredicate(format: "label != '1'"), evaluatedWith: starts)
    anotherBroadcast.isInverted = true
    XCTAssertEqual(XCTWaiter.wait(for: [anotherBroadcast], timeout: 12), .completed, "green started after sign-out")
    XCTAssertEqual(starts.label, "1", "green started after sign-out")
  }

  /// Signed out on another tab while the card's send is on air (held five minutes here): it stops at the sign-out, not
  /// when its time is up, though the card isn't on screen.
  func testSigningOutOnAnotherTabStopsTheCardsSendOnAir() {
    let app = signedIn("-lamp-on-air", "300")
    tap(app, "lamp-red")
    let red = Date()
    expect(app, "lamp-status", contains: "Đang gửi “Đỏ”, 100%…")
    wait(app, "lamp-starts", NSPredicate(format: "label == '1'"), "red on air", file: #filePath, line: #line)
    app.openTab("Bể của tôi")
    app.openAccount()
    let out = app.descendants(matching: .any)["sign-out"].firstMatch
    repeatUntil(out.exists && out.isHittable, times: 10) { app.swipeUp() }
    out.tap()
    XCTAssertTrue(app.signedOut(), "not signed out")
    app.closeAccount()
    app.openTab("Đèn")
    wait(app, "lamp-stops", NSPredicate(format: "label == '1'"), "red stopped at the sign-out", file: #filePath, line: #line)
    XCTAssertLessThan(Date().timeIntervalSince(red), 290, "past red's five minutes on air: the check proves nothing")
  }

  // MARK: Helpers

  /// The owner signed in on the stand-in server, on Đèn.
  private func signedIn(_ args: String...) -> XCUIApplication {
    let app = launch(["-fake-accounts", "on", "-reset-fake-server", "-fake-owner", "ui-apple"] + args)
    app.openAccount()
    app.signInWithStandInApple()
    app.openTab("Đèn")
    return app
  }

  /// A slider's thumb dragged to about `position` (0 to 1) in one movement and let go at once, and the value it landed on.
  private func dragSlider(_ app: XCUIApplication, _ id: String, to position: CGFloat) -> String {
    let s = scrolledTo(app, id)
    let row = s.coordinate(withNormalizedOffset: CGVector(dx: 0, dy: 0.5))
    let x = 14 + s.normalizedSliderPosition * (s.frame.width - 28)
    row.withOffset(CGVector(dx: x, dy: 0)).press(forDuration: 0.1, thenDragTo: row.withOffset(CGVector(dx: 14 + position * (s.frame.width - 28), dy: 0)))
    return element(app, id).value as? String ?? ""
  }

  /// How far below the first element's top the second's is.
  private func gap(_ app: XCUIApplication, _ above: String, _ below: String) -> CGFloat {
    // A list builds a row only as it comes on screen: under the master card, the card's foot starts below it.
    _ = scrolledTo(app, below)
    return element(app, below).frame.minY - element(app, above).frame.minY
  }

  /// The Week Aqua screen, its lights found (`-fake-weekaqua`).
  private func findWeekAqua(_ app: XCUIApplication) {
    openWeekAqua(app, scrolledTo(app, "weekaqua"))
    tap(app, "wa-scan")
    XCTAssertTrue(app.buttons.matching(identifier: "wa-light").element(boundBy: 2).waitForExistence(timeout: 20), "the three 5746 lights weren't found")
  }

  /// Opens the Week Aqua screen from its row on Đèn, in moments: from the top of Đèn it once froze the app before the
  /// screen opened (13 Nov), and a tap waits for the app to settle before any timeout starts.
  private func openWeekAqua(_ app: XCUIApplication, _ row: XCUIElement, file: StaticString = #filePath, line: UInt = #line) {
    XCTAssertTrue(row.isHittable, "the Week Aqua row isn't reachable", file: file, line: line)
    let start = Date()
    row.tap()
    XCTAssertTrue(app.buttons["wa-scan"].waitForExistence(timeout: 5), "the Week Aqua screen didn't open", file: file, line: line)
    let took = Date().timeIntervalSince(start)
    XCTAssertLessThan(took, 8, "the Week Aqua screen took \(Int(took)) s to open", file: file, line: line)
  }

  /// The three 5746 lights chosen and connected as one group.
  private func connectWeekAquaGroup(_ app: XCUIApplication) {
    findWeekAqua(app)
    for i in 0..<3 { scrolledTo(app, app.buttons.matching(identifier: "wa-light").element(boundBy: i)).tap() }
    expect(app, "wa-connect", contains: "Kết nối 3 đèn")
    tap(app, "wa-connect")
    expect(app, "wa-notice", contains: "Đã kết nối 3 đèn Week Aqua.")
  }

  /// A menu picker set to `value` ("02").
  private func pick(_ app: XCUIApplication, _ id: String, _ value: String) {
    tap(app, id)
    // The menu's item, not a picker already showing the same value.
    let item = app.buttons.matching(NSPredicate(format: "label == %@ AND NOT (identifier BEGINSWITH 'wa-')", value)).firstMatch
    XCTAssertTrue(item.waitForExistence(timeout: 5), "no \(value) in \(id)")
    item.tap()
  }

  /// The last of `writes` writes in a row, each its five frames to the three lights, frame by frame: the clock, manual
  /// mode, the levels, the timer, manual mode.
  private func expectWeekAquaWrite(_ app: XCUIApplication, levels: String, timer: String, writes: Int = 1, file: StaticString = #filePath, line: UInt = #line) {
    let clock = "ff [0-9]{2} [0-9]{2} [0-9]{2} 55 55 55 55", manual = "fd f1 55 55 55 55 55 55"
    let one = [clock, manual, "fb f9 \(levels) 55 55", "fe f9 \(timer) 00", manual]
      .map { Array(repeating: $0, count: 3).joined(separator: " \\| ") }.joined(separator: " \\| ")
    let pattern = Array(repeating: one, count: writes).joined(separator: " \\| ")
    wait(app, "wa-frames", NSPredicate(format: "label MATCHES %@", "(.* \\| )?" + pattern), "frames like /\(pattern)/", file: file, line: line)
  }

  /// A slider dragged to 0%: its thumb taken well past the start (as `slideToEnd`, the other way).
  private func slideToStart(_ app: XCUIApplication, _ id: String) {
    for _ in 0..<3 {
      let s = scrolledTo(app, id)
      let x = 14 + s.normalizedSliderPosition * (s.frame.width - 28)
      s.coordinate(withNormalizedOffset: CGVector(dx: 0, dy: 0.5)).withOffset(CGVector(dx: x, dy: 0))
        .press(forDuration: 0.1, thenDragTo: s.coordinate(withNormalizedOffset: CGVector(dx: 0, dy: 0.5)).withOffset(CGVector(dx: -80, dy: 0)))
      if element(app, id).value as? String == "0%" { return }
    }
  }

  /// The app on its Đèn tab, in Vietnamese or in Indonesian (whose words run longer).
  /// `zone`: the phone's time zone, Vietnam's unless a flow says otherwise. GitHub's simulators run in UTC, the own
  /// Mac's in Vietnam time; the stand-in plug keeps Vietnam's, and a time shown in a zone not the phone's says whose.
  private func launch(_ args: String..., reset: Bool = true, indonesian: Bool = false,
                      zone: String = "Asia/Ho_Chi_Minh") -> XCUIApplication {
    launch(args, reset: reset, indonesian: indonesian, zone: zone)
  }

  private func launch(_ args: [String], reset: Bool = true, indonesian: Bool = false, zone: String = "Asia/Ho_Chi_Minh") -> XCUIApplication {
    let app = XCUIApplication()
    app.launchEnvironment["TZ"] = zone
    let (language, locale, tab) = indonesian ? ("id", "id_ID", "Lampu") : ("vi", "vi_VN", "Đèn")
    app.launchArguments = ["-AppleLanguages", "(\(language))", "-AppleLocale", locale, "-fixed-handbook"] + (reset ? ["-reset-defaults"] : []) + args
    app.launchForFlow()
    app.openTab(tab)
    return app
  }

  /// Opens the light's outlet menu ("Chọn ổ", "Đổi ổ") and taps one of its items.
  private func pickOutlet(_ app: XCUIApplication, _ item: String) {
    tap(app, "pick-outlet")
    let b = app.buttons[item].firstMatch
    XCTAssertTrue(b.waitForExistence(timeout: 5), "no “\(item)” in the outlet menu")
    b.tap()
  }

  /// Connects and waits for the first status read (the notice says so), not just the light's screen.
  private func connect(_ app: XCUIApplication) {
    app.buttons["scan"].tap()
    let light = app.buttons["light"].firstMatch
    // 5 s is one look on GitHub's Macs, begun before the light came (18 Dec).
    XCTAssertTrue(light.waitForExistence(timeout: 20), "no light found")
    light.tap()
    expect(app, "notice", contains: "Đã kết nối")
  }

  private func write(_ app: XCUIApplication) {
    tap(app, "write")
    let confirm = app.alerts.buttons["Ghi lịch"]
    XCTAssertTrue(confirm.waitForExistence(timeout: 5), "no confirmation")
    confirm.tap()
  }

  /// The write bar's words whole: its button on one line (no taller than "Xem thử cả ngày", a button of its size) and
  /// the summary, read as one line, broken once at most (no taller than the button).
  private func expectWholeBar(_ app: XCUIApplication, file: StaticString = #filePath, line: UInt = #line) {
    let play = scrolledTo(app, "play"), button = element(app, "write"), summary = element(app, "summary")
    XCTAssertLessThanOrEqual(button.frame.height, play.frame.height + 1, "the write button's words broken", file: file, line: line)
    XCTAssertLessThanOrEqual(summary.frame.height, button.frame.height, "the summary broken more than once", file: file, line: line)
    XCTAssertFalse(summary.label.contains("\n"), "the summary read with its break", file: file, line: line)
  }

  private func text(_ app: XCUIApplication, _ part: String) -> XCUIElement {
    app.staticTexts.matching(NSPredicate(format: "label CONTAINS %@", part)).firstMatch
  }

  /// By its identifier. The lookup also matches labels, so a text anywhere in the app that reads the same is found too.
  private func element(_ app: XCUIApplication, _ id: String) -> XCUIElement {
    app.descendants(matching: .any).matching(identifier: id).firstMatch
  }

  /// A slider dragged low but not to 0%, and what it then reads. A drag is only "best effort" (XCUIElement): ones aimed
  /// at 5% and at 10% landed on 0% on CI, so it is aimed a little higher each time until the slider reads above 0%.
  private func slideLow(_ app: XCUIApplication, _ id: String) -> String? {
    var value: String?
    for position in [0.1, 0.15, 0.2, 0.3] {
      scrolledTo(app, id).adjust(toNormalizedSliderPosition: position)
      value = element(app, id).value as? String
      if let v = value, let n = Int(v.dropLast()), n > 0, n < 50 { break }
    }
    return value
  }

  /// A slider dragged to 100%: its thumb taken well past the end, where the slider stops at its maximum however the
  /// drag's last steps land. `adjust(toNormalizedSliderPosition: 1)` is only "best effort" (XCUIElement) and stopped at
  /// 87%, 95% and 97% on CI's iPhone, even dragged again. The thumb is found where UIKit draws it: its centre half its
  /// width (28 pt) in from either end of the track at 0 and 1.
  private func slideToEnd(_ app: XCUIApplication, _ id: String) {
    for _ in 0..<3 {
      let s = scrolledTo(app, id)
      let x = 14 + s.normalizedSliderPosition * (s.frame.width - 28)
      s.coordinate(withNormalizedOffset: CGVector(dx: 0, dy: 0.5)).withOffset(CGVector(dx: x, dy: 0))
        .press(forDuration: 0.1, thenDragTo: s.coordinate(withNormalizedOffset: CGVector(dx: 1, dy: 0.5)).withOffset(CGVector(dx: 80, dy: 0)))
      if element(app, id).value as? String == "100%" { return }
    }
  }

  /// Scrolled until the element is clear of the navigation bar above and the status and write bars pinned below (the
  /// content scrolls under them), however tall the notice in them is.
  private func scrolledTo(_ app: XCUIApplication, _ id: String) -> XCUIElement {
    let e = element(app, id)
    // The bars pinned to the bottom: always in view.
    if id.hasPrefix("notice") || id == "write" || id == "summary" || id == "wa-notice" || id == "wa-write" { _ = e.waitForExistence(timeout: 2); return e }
    return scrolledTo(app, e)
  }

  private func scrolledTo(_ app: XCUIApplication, _ e: XCUIElement) -> XCUIElement {
    _ = e.waitForExistence(timeout: 2) // it may still be appearing
    var downs = 0
    // Read once (each query costs the test a moment): the bars don't move while the content scrolls. The navigation
    // bar is at its tallest here or taller than it will be, so the margin only grows.
    let window = app.windows.firstMatch.frame
    let pinned = ["notice", "summary", "write", "wa-notice", "wa-write"].map { element(app, $0) }.filter { $0.exists }.map { $0.frame.minY }.min() ?? .infinity
    let bar = app.navigationBars.firstMatch
    let top = bar.exists ? bar.frame.maxY + 8 : window.minY
    let bottom = min(window.maxY - window.height / 5, pinned - 16)
    let third = window.height / 3
    // The content moves about half again as far as the finger (446 pt for a 291 pt drag on the iPhone 17 simulator CI
    // uses, the large title not counted): a drag shortened by that much lands at the band's middle, and one that misses
    // still ends nearer, whatever that ratio is up to three.
    let carry: CGFloat = 1.5
    for _ in 0..<20 {
      let f = e.exists ? e.frame : nil
      if let f, f.minY > top, f.maxY < bottom { break }
      // To the middle of the clear band, as far as a drag goes. A fixed drag of about a third moved the content past the
      // band each time (the quick actions: 20 drags, up and down, then a tap where they happened to be). Not built yet
      // (off the screen): down the screen first, then back up.
      if let f {
        drag(app, by: max(-third, min(third, ((top + bottom) / 2 - f.midY) / carry)), above: bottom / window.height)
      } else {
        drag(app, by: downs < 8 ? -third : third, above: bottom / window.height)
        downs += 1
      }
    }
    return e
  }

  /// A drag of `dy` points (up when negative) at the screen's right edge, clear of sliders and handles, held before it
  /// lets go so the content settles where the next read finds it. An upward drag starts above `above` (a fraction of the
  /// window): at the largest text the notice bar reaches above 0.65, and a drag begun on it moves nothing.
  private func drag(_ app: XCUIApplication, by dy: CGFloat, above: CGFloat) {
    let a = app.coordinate(withNormalizedOffset: CGVector(dx: 0.97, dy: dy < 0 ? min(0.65, above) : 0.3))
    a.press(forDuration: 0.05, thenDragTo: a.withOffset(CGVector(dx: 0, dy: dy)), withVelocity: .default, thenHoldForDuration: 0.2)
  }

  private func tap(_ app: XCUIApplication, _ id: String) {
    let e = scrolledTo(app, id)
    XCTAssertTrue(e.waitForExistence(timeout: 5), "\(id) missing")
    XCTAssertTrue(e.isHittable, "\(id) not reached by scrolling")
    e.tap()
  }

  /// The schedules listed as written to this light, the last one first.
  private func savedRows(_ app: XCUIApplication) -> [String] {
    app.descendants(matching: .any).matching(identifier: "saved-schedule").allElementsBoundByIndex.map { $0.label }
  }

  private func expect(_ app: XCUIApplication, _ id: String, contains text: String, timeout: TimeInterval = 10, file: StaticString = #filePath, line: UInt = #line) {
    wait(app, id, NSPredicate(format: "label CONTAINS %@", text), "“\(text)”", timeout: timeout, file: file, line: line)
  }

  private func expect(_ app: XCUIApplication, _ id: String, lacks text: String, file: StaticString = #filePath, line: UInt = #line) {
    wait(app, id, NSPredicate(format: "exists == true AND NOT (label CONTAINS %@)", text), "no “\(text)”", file: file, line: line)
  }

  private func expect(_ app: XCUIApplication, _ id: String, value: String, file: StaticString = #filePath, line: UInt = #line) {
    wait(app, id, NSPredicate(format: "value CONTAINS %@", value), "the value “\(value)”", file: file, line: line)
  }

  /// Drags a handle of the day from where it is (`at`, minutes) by as much as it takes to reach `minute`: the day's
  /// width is 24 hours. Below the ramp knob for on and off. A drag that lands a step off (the runners' touches do, now
  /// and then: 20:00 to 23:00 landed on 23:15, twice) is put right by going back an hour the way it came and dragging
  /// the last hour: a step alone is shorter than a handle needs to start moving. Further off is left to fail the test.
  private func drag(_ app: XCUIApplication, _ id: String, from at: Double, to minute: Double) {
    slide(app, id, by: minute - at)
    let back = minute + (minute < at ? 60 : -60)
    for _ in 0..<2 {
      guard let now = minutes(app, id), now != minute, abs(now - minute) <= 30 else { return }
      slide(app, id, by: back - now)
      guard let then = minutes(app, id) else { return }
      slide(app, id, by: minute - then)
    }
  }

  /// One drag of a handle of the day, by `span` minutes.
  private func slide(_ app: XCUIApplication, _ id: String, by span: Double) {
    let day = scrolledTo(app, "day").frame
    let start = element(app, id).coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: id == "handle-ramp" ? 0.5 : 0.8))
    let end = start.withOffset(CGVector(dx: day.width * span / 1440, dy: 0))
    start.press(forDuration: 0.1, thenDragTo: end, withVelocity: .slow, thenHoldForDuration: 0.1)
  }

  /// A handle's value in minutes: “Tắt lúc 23:15” is 1395, “60 phút” is 60.
  private func minutes(_ app: XCUIApplication, _ id: String) -> Double? {
    guard let value = element(app, id).value as? String else { return nil }
    if let t = value.firstMatch(of: #/(\d+):(\d+)/#), let h = Double(t.1), let m = Double(t.2) { return h * 60 + m }
    return value.firstMatch(of: #/\d+/#).flatMap { Double($0.0) }
  }

  /// The fake light's last frames (hex, " | " between them), as the app shows them to the tests, match `pattern`.
  private func expectFrames(_ app: XCUIApplication, _ pattern: String, timeout: TimeInterval = 10, file: StaticString = #filePath, line: UInt = #line) {
    wait(app, "frames", NSPredicate(format: "label MATCHES %@", pattern), "frames like /\(pattern)/", timeout: timeout, file: file, line: line)
  }

  /// To the home screen until the app is in the background, then back to it.
  private func leaveAndComeBack(_ app: XCUIApplication, file: StaticString = #filePath, line: UInt = #line) {
    XCUIDevice.shared.press(.home)
    let states = [XCUIApplication.State.runningBackground, .runningBackgroundSuspended].map { NSNumber(value: $0.rawValue) }
    let gone = expectation(for: NSPredicate(format: "state IN %@", states), evaluatedWith: app)
    // Up to 30 s, not 5: on GitHub's Mac the Home press twice (16 and 17 Nov) took longer than 5 s to send the app away.
    XCTAssertEqual(XCTWaiter.wait(for: [gone], timeout: 30), .completed, "the app didn't go to the background", file: file, line: line)
    app.activate()
  }

  /// Every element of this screen is there without scrolling (it isn't a lazy list): only taps need to scroll.
  private func wait(_ app: XCUIApplication, _ id: String, _ p: NSPredicate, _ what: String, timeout: TimeInterval = 10, file: StaticString, line: UInt) {
    let e = element(app, id)
    // Checked once more after the wait: on a loaded CI runner a snapshot can take the whole timeout, and the screen was
    // already right ("expected X, got X", PR #212).
    if XCTWaiter.wait(for: [expectation(for: p, evaluatedWith: e)], timeout: timeout) != .completed, !p.evaluate(with: e) {
      XCTFail("\(id): expected \(what), got “\(e.exists ? e.label : "(missing)")”\(e.exists ? " (value “\(e.value.map { "\($0)" } ?? "")”)" : "")", file: file, line: line)
    }
  }
}

/// The app's waits this flow moves on itself (`TestGate`), as the fish-ID flows' `Gates`: a folder of its own, where
/// opening one writes its file. This flow's own copy: to the flow lists a helper in a flow's file is that class's alone
/// (flow_lists.py), so one shared by several flows needs a file and a row of its own, which come with the sign-out
/// change, whose flows hold gates too. Kept here (21 Nov) so this change and language step one, which shares the fish-ID
/// flows' own, merge in either order.
private struct LampGates {
  let path = FileManager.default.temporaryDirectory.appending(path: "gates-\(UUID().uuidString)").path

  init() { try? FileManager.default.createDirectory(atPath: path, withIntermediateDirectories: true) }

  func open(_ name: String) {
    XCTAssertTrue(FileManager.default.createFile(atPath: (path as NSString).appendingPathComponent(name), contents: Data()), "gate \(name) not opened")
  }

  /// Holds what comes next there again.
  func close(_ name: String) {
    XCTAssertNoThrow(try FileManager.default.removeItem(atPath: (path as NSString).appendingPathComponent(name)))
  }
}
