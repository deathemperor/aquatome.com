import XCTest

/// "Bể của tôi": tanks added, edited and deleted on the phone, kept in the shared store (docs/my-tanks-sync.md) across
/// launches, with no account; a store the app can't keep whole is left alone.
final class TanksFlowTests: XCTestCase {
  override func setUp() { continueAfterFailure = false }

  @MainActor func testTankRowsSummarizeTheirContentsAndOpenTheTank() {
    let app = launch("-seed-tanks", "rows")
    let rows = app.buttons.matching(identifier: "tank")
    let planted = rows.matching(NSPredicate(format: "label CONTAINS %@", "Bể thủy sinh phòng khách")).firstMatch
    XCTAssertTrue(planted.waitForExistence(timeout: 5))
    for part in ["90 × 45 × 45 cm", "24 con", "8 loại cây", "2 thiết bị"] {
      XCTAssertTrue(planted.label.contains(part), planted.label)
    }
    XCTAssertFalse(planted.label.contains("Phân nền"), planted.label)
    XCTAssertEqual(planted.value as? String, "Phân nền (aqua soil)")
    XCTAssertFalse(planted.label.contains("quá tải"), planted.label)

    let clash = rows.matching(NSPredicate(format: "label CONTAINS %@", "Bể 60 phòng ngủ")).firstMatch
    XCTAssertTrue(clash.waitForExistence(timeout: 5))
    let warning = NSPredicate(format: "label CONTAINS %@", "Không nên nuôi chung · quá tải 188%")
    XCTAssertEqual(XCTWaiter.wait(for: [XCTNSPredicateExpectation(predicate: warning, object: clash)], timeout: 8), .completed, clash.label)
    clash.tap()
    XCTAssertTrue(app.navigationBars["Bể 60 phòng ngủ"].waitForExistence(timeout: 5))
    XCTAssertTrue(app.staticTexts["facts"].label.contains("Cát"))
  }

  func testTankRowsCountEachScientificPlantKindOnceAndKeepAnUnnamedKind() {
    let app = launch("-seed-tanks", "plant-match")
    let row = app.buttons["tank"].firstMatch
    let counted = NSPredicate(format: "label CONTAINS %@", "3 loại cây")
    XCTAssertEqual(XCTWaiter.wait(for: [XCTNSPredicateExpectation(predicate: counted, object: row)], timeout: 8), .completed, row.label)
  }

  func testTankRowsCountAllLiveSyncedDevicesOnce() {
    let app = launch("-seed-tanks", "row-compatibility")
    let row = app.buttons["tank"].firstMatch
    XCTAssertTrue(row.waitForExistence(timeout: 5))
    XCTAssertTrue(row.label.contains("2 thiết bị"), row.label)
  }

  func testTankRowsRetryWhenTheHandbookWasUnavailableOnLaunch() {
    let app = XCUIApplication()
    app.launchArguments = ["-AppleLanguages", "(vi)", "-AppleLocale", "vi_VN", "-fixed-handbook", "-reset-defaults",
                           "-v2", "YES", "-seed-tanks", "clash", "-index-fail-first"]
    app.launchForFlow()
    XCTAssertTrue(text(app, "Không tải được cẩm nang").waitForExistence(timeout: 5))
    app.openTab("Bể của tôi")
    let clash = app.buttons["tank"].firstMatch
    let warning = NSPredicate(format: "label CONTAINS %@", "Không nên nuôi chung · quá tải 188%")
    XCTAssertEqual(XCTWaiter.wait(for: [XCTNSPredicateExpectation(predicate: warning, object: clash)], timeout: 8), .completed, clash.label)
  }

  func testAddsATankWithItsSize() {
    let app = launch()
    XCTAssertTrue(app.buttons["add-first"].waitForExistence(timeout: 5), "the empty state")
    app.buttons["add-first"].tap()
    type(app, "name", "Bể 60")
    type(app, "l", "60")
    type(app, "w", "30")
    type(app, "h", "36")
    // Saved straight from the last field: the height counts without leaving it first.
    app.buttons["save"].tap()

    let row = app.buttons["tank"].firstMatch
    XCTAssertTrue(row.waitForExistence(timeout: 5), "no tank listed")
    XCTAssertTrue(row.label.contains("Bể 60"), row.label)
    XCTAssertTrue(row.label.contains("60 × 30 × 36 cm · 64,8 lít"), row.label)
  }

  func testShowsTheLitresWhileTypingAndRoundsHalvesUp() {
    let app = launch()
    app.buttons["add-first"].tap()
    type(app, "l", "100")
    type(app, "w", "45")
    type(app, "h", "45")
    // Still in the height field: the figure follows each key, as on the site.
    XCTAssertTrue(app.staticTexts["litres"].waitForExistence(timeout: 5), "no litres while typing")
    XCTAssertEqual(app.staticTexts["litres"].label, "202,5 lít")
    type(app, "name", "Bể lớn")
    app.buttons["save"].tap()
    // Whole litres from 100 up, a half rounded up as the browser does (not to the even 202).
    let row = app.buttons["tank"].firstMatch
    XCTAssertTrue(row.waitForExistence(timeout: 5))
    XCTAssertTrue(row.label.contains("100 × 45 × 45 cm · 203 lít"), row.label)
  }

  func testRefusesPartOfTheSize() {
    let app = launch()
    app.buttons["add-first"].tap()
    type(app, "name", "Bể nano")
    type(app, "l", "30")
    app.buttons["save"].tap()
    XCTAssertTrue(app.staticTexts["dims-error"].waitForExistence(timeout: 5), "partial size accepted")
    XCTAssertTrue(app.buttons["save"].exists, "the form closed")
  }

  func testKeepsANameToTheSitesLength() {
    let app = launch()
    app.buttons["add-first"].tap()
    // Typed fast past the cut, the field once went on showing 81–89 characters while 80 were kept, about one time in
    // three: typed ten times, the field shows what's kept each time, and the tank is saved with it.
    let field = app.textFields["name"]
    XCTAssertTrue(field.waitForExistence(timeout: 5), "no name field")
    field.tap()
    for round in 1...10 {
      if round > 1 { field.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: 90)) }
      field.typeText(String(repeating: "a", count: 90))
      let cut = expectation(for: NSPredicate(format: "value == %@", String(repeating: "a", count: 80)), evaluatedWith: field)
      XCTAssertEqual(XCTWaiter.wait(for: [cut], timeout: 8), .completed, "round \(round): the field shows \((field.value as? String)?.count ?? 0) characters, not 80")
    }
    app.buttons["save"].tap()
    let row = app.buttons["tank"].firstMatch
    XCTAssertTrue(row.waitForExistence(timeout: 5), "no tank listed")
    XCTAssertTrue(row.label.contains(String(repeating: "a", count: 80)) && !row.label.contains(String(repeating: "a", count: 81)), row.label)
  }

  func testEditsATankKeepingItsOtherFieldsAndFindsItAfterARelaunch() {
    var app = launch()
    app.buttons["add-first"].tap()
    type(app, "name", "Bể cũ")
    type(app, "l", "60")
    type(app, "w", "30")
    type(app, "h", "36")
    app.buttons["substrate"].tap()
    app.buttons["Cát"].firstMatch.tap()
    type(app, "notes-field", "Thay nước thứ bảy")
    app.buttons["save"].tap()

    app.buttons["tank"].firstMatch.tap()
    app.buttons["edit"].tap()
    let name = app.textFields["name"]
    XCTAssertTrue(name.waitForExistence(timeout: 5))
    XCTAssertEqual(name.value as? String, "Bể cũ", "the form isn't filled with the tank")
    name.clearAndType("Bể phòng khách")
    app.buttons["save"].tap()
    XCTAssertTrue(app.navigationBars["Bể phòng khách"].waitForExistence(timeout: 5))
    XCTAssertEqual(app.staticTexts["facts"].label, "60 × 30 × 36 cm · 64,8 lít · Cát")
    XCTAssertEqual(app.staticTexts["notes"].label, "Thay nước thứ bảy")

    app.terminate()
    app = launch(reset: false)
    let row = app.buttons["tank"].firstMatch
    XCTAssertTrue(row.waitForExistence(timeout: 5), "the tank wasn't kept")
    XCTAssertTrue(row.label.contains("Bể phòng khách"), row.label)
    XCTAssertEqual(app.buttons.matching(identifier: "tank").count, 1, "the edit made another tank")
  }

  // A phone in a language the app doesn't have (English): the app's words are Vietnamese, and so are its numbers. Once the
  // app had Malay, iOS made its locale Malay's (8 Nov): a decimal took Malay's point (64.8 lít), and the words looked up
  // through a LocalizedStringResource (a field's prompt, Đèn's presets) came in Malay.
  func testAPhoneInEnglishGetsTheAppsWordsAndDecimals() { phoneInEnglish(["-v2", Look.old.rawValue]) }
  /// v2, the app's look (the owner, 8 Nov), whose tabs hold the same screens; the one above, the old look, which a
  /// reader can still switch on.
  func testAPhoneInEnglishGetsTheAppsWordsAndDecimalsInV2() { phoneInEnglish(["-v2", "YES"]) }

  private func phoneInEnglish(_ more: [String] = []) {
    let app = XCUIApplication()
    app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US", "-fixed-handbook", "-reset-defaults"] + more
    app.launchForFlow()
    app.openTab("Bể của tôi")
    XCTAssertTrue(app.buttons["add-first"].waitForExistence(timeout: 5), "the empty state")
    app.buttons["add-first"].tap()
    let name = app.descendants(matching: .any)["name"].firstMatch
    XCTAssertTrue(name.waitForExistence(timeout: 5), "no field name")
    XCTAssertEqual(name.placeholderValue, "Ví dụ: Bể 60 phòng khách")
    type(app, "name", "Bể 60")
    type(app, "l", "60")
    type(app, "w", "30")
    type(app, "h", "36")
    app.buttons["save"].tap()
    let row = app.buttons["tank"].firstMatch
    XCTAssertTrue(row.waitForExistence(timeout: 5), "no tank listed")
    XCTAssertTrue(row.label.contains("64,8 lít"), row.label)
    app.openTab("Đèn")
    XCTAssertTrue(app.staticTexts["Bể mới trồng"].waitForExistence(timeout: 5), "Đèn's presets not in the app's words")
  }

  func testANewSizeDropsLitresGivenForTheOldOne() {
    let app = launch("-seed-tanks", "litres")
    let row = app.buttons["tank"].firstMatch
    XCTAssertTrue(row.waitForExistence(timeout: 5))
    XCTAssertTrue(row.label.contains("100 × 40 × 50 cm · 180 lít"), row.label) // the litres someone gave, over the box's 200
    row.tap()
    app.buttons["edit"].tap()
    let h = app.textFields["h"]
    XCTAssertTrue(h.waitForExistence(timeout: 5))
    h.clearAndType("30")
    app.buttons["save"].tap()
    XCTAssertTrue(app.staticTexts["facts"].waitForExistence(timeout: 5))
    XCTAssertEqual(app.staticTexts["facts"].label, "100 × 40 × 30 cm · 120 lít", "the old size's litres stayed")
  }

  func testListsATanksFishAndPlantsAndOpensTheirPages() {
    let app = launch("-seed-tanks", "life")
    app.buttons["tank"].firstMatch.tap()
    let neon = app.buttons.matching(identifier: "life").matching(NSPredicate(format: "label CONTAINS 'Cá neon'")).firstMatch
    XCTAssertTrue(neon.waitForExistence(timeout: 5), "the fish isn't named from the handbook")
    XCTAssertTrue(neon.label.contains("× 12"), neon.label)
    XCTAssertTrue(text(app, "Rotala đỏ").exists, "the plant isn't listed")
    XCTAssertTrue(text(app, "loai-chua-co-trang").exists, "a fish the handbook doesn't have isn't shown as it is")
    neon.tap()
    XCTAssertTrue(app.navigationBars["Cá neon"].waitForExistence(timeout: 5), "its page didn't open")
  }

  func testDeletesATank() {
    let app = launch()
    add(app, "Bể tạm")
    app.buttons["tank"].firstMatch.tap()
    let delete = app.buttons["delete"]
    delete.tap()
    let confirm = app.buttons["Xóa"].firstMatch
    XCTAssertTrue(confirm.waitForExistence(timeout: 5), "no confirmation")
    // It pointed at the top of the screen, far from the button tapped at the tank's end: 261 pt off, where on its button it's 23.
    XCTAssertLessThan(abs(confirm.frame.midY - delete.frame.midY), 150, "the question isn't by the button that asked it")
    confirm.tap()
    XCTAssertTrue(app.buttons["add-first"].waitForExistence(timeout: 5), "the tank is still listed")
  }

  // The + in the bar above was easy to miss: a second tank is added from the list itself.
  func testAddsAnotherTankFromTheList() {
    let app = launch()
    add(app, "Bể 60")
    let more = app.buttons["add-row"]
    XCTAssertTrue(more.waitForExistence(timeout: 5) && more.isHittable, "no “Thêm bể” in the list")
    more.tap()
    type(app, "name", "Bể 90")
    app.buttons["save"].tap()
    XCTAssertTrue(app.buttons.matching(identifier: "tank").matching(NSPredicate(format: "label CONTAINS 'Bể 90'")).firstMatch
      .waitForExistence(timeout: 5), "the second tank isn't listed")
    XCTAssertEqual(app.buttons.matching(identifier: "tank").count, 2)
  }

  func testLeavesAStoreFromANewerAppAlone() {
    let app = launch("-seed-tanks", "newer")
    XCTAssertTrue(text(app, "bản ứng dụng mới hơn").waitForExistence(timeout: 5))
    XCTAssertFalse(app.buttons["add"].isEnabled, "it could be written over")
    XCTAssertFalse(app.buttons["add-row"].isEnabled, "it could be written over from the list")
    XCTAssertFalse(app.buttons["add-first"].exists)
  }

  func testLeavesAStoreItCantReadAlone() {
    let app = launch("-seed-tanks", "unreadable")
    XCTAssertTrue(text(app, "Không mở được danh sách bể").waitForExistence(timeout: 5))
    XCTAssertFalse(app.buttons["add"].isEnabled, "it could be written over")
  }

  func testCanTryAgainAfterASaveFails() {
    let app = launch("-seed-tanks", "unwritable")
    app.buttons["add-first"].tap()
    type(app, "name", "Bể 60")
    app.buttons["save"].tap()
    XCTAssertTrue(text(app, "Chưa lưu được thay đổi").waitForExistence(timeout: 5), "the failure isn't said")
    app.buttons["Hủy"].tap()
    XCTAssertTrue(app.buttons["add-first"].waitForExistence(timeout: 5))
    XCTAssertTrue(app.buttons["add-first"].isEnabled && app.buttons["add"].isEnabled, "adding is stuck after one failure")
  }

  // MARK: Helpers

  @MainActor func testKeepsAReminderOnItsTankAndCanMarkItDone() {
    let gates = Gates()
    defer { try? FileManager.default.removeItem(atPath: gates.path) }
    var app = launch("-seed-tanks", "two", "-fake-tank-reminder-permission")
    let tank = app.buttons.matching(identifier: "tank").firstMatch
    XCTAssertTrue(tank.waitForExistence(timeout: 5))
    tank.tap()
    let add = app.buttons["tank-reminder-add"]
    XCTAssertTrue(app.scrolledDown(to: add).isHittable)
    add.tap()
    XCTAssertTrue(app.buttons["tank-reminder-save"].waitForExistence(timeout: 5))
    app.buttons["tank-reminder-save"].tap()

    app.terminate()
    app = launch(reset: false, "-fake-tank-reminder-permission", "-test-gates", gates.path,
                 "-open-tank-reminder-on-gate")
    let first = app.buttons.matching(identifier: "tank").firstMatch
    XCTAssertTrue(first.waitForExistence(timeout: 5))
    first.tap()
    let reminder = app.buttons["tank-reminder"].firstMatch
    XCTAssertTrue(app.scrolledDown(to: reminder).isHittable)
    XCTAssertTrue(reminder.label.contains("Thay nước"), reminder.label)
    reminder.tap()
    let done = app.buttons["tank-reminder-done"]
    XCTAssertTrue(app.scrolledDown(to: done).isHittable)
    done.tap()
    XCTAssertTrue(reminder.waitForExistence(timeout: 5))
    XCTAssertTrue(reminder.label.contains("Đã làm"), reminder.label)

    app.pageBack.tap()
    app.buttons.matching(identifier: "tank").element(boundBy: 1).tap()
    XCTAssertTrue(app.scrolledDown(to: app.buttons["tank-reminder-add"]).isHittable)
    XCTAssertFalse(app.buttons["tank-reminder"].exists)

    // An existing recurring task can first opt into notifications as it is completed. The stand-in refreshes the
    // schedule at the same time as the permission request, as a tank sync could.
    app.buttons["tank-reminder-add"].tap()
    app.buttons["tank-reminder-repeat"].tap()
    app.buttons["Hằng tuần"].tap()
    app.buttons["tank-reminder-save"].tap()
    XCTAssertTrue(reminder.waitForExistence(timeout: 5))
    let permission = app.staticTexts["tank-reminder-permission"]
    XCTAssertEqual(permission.label, "0")
    let originalDue = reminder.label
    reminder.tap()
    let notify = app.switches["tank-reminder-notify"]
    XCTAssertTrue(notify.isHittable)
    notify.coordinate(withNormalizedOffset: CGVector(dx: 0.92, dy: 0.5)).tap()
    XCTAssertEqual(notify.value as? String, "1", "the switch didn't turn on")
    XCTAssertTrue(app.scrolledDown(to: done).isHittable)
    done.tap()
    XCTAssertTrue(reminder.waitForExistence(timeout: 5))
    XCTAssertNotEqual(reminder.label, originalDue, "completing the weekly reminder should change its due date")
    XCTAssertFalse(reminder.label.contains("Đã làm"), "the next weekly occurrence should remain open")
    let asked = NSPredicate(format: "label == %@", "1")
    XCTAssertEqual(XCTWaiter.wait(for: [XCTNSPredicateExpectation(predicate: asked, object: permission)], timeout: 5), .completed)
    let retry = app.buttons["tank-reminder-permission-retry"]
    XCTAssertTrue(app.scrolledDown(to: retry).isHittable)
    retry.tap()
    let retried = NSPredicate(format: "label == %@", "2")
    XCTAssertEqual(XCTWaiter.wait(for: [XCTNSPredicateExpectation(predicate: retried, object: permission)], timeout: 5), .completed)

    // A tap for another reminder in the same tank replaces the editor that was already open.
    XCTAssertTrue(app.scrolledDown(to: app.buttons["tank-reminder-add"]).isHittable)
    app.buttons["tank-reminder-add"].tap()
    app.buttons["tank-reminder-kind"].tap()
    app.buttons["Cắt tỉa cây"].tap()
    app.buttons["tank-reminder-save"].tap()
    let water = app.buttons.matching(identifier: "tank-reminder")
      .matching(NSPredicate(format: "label CONTAINS %@", "Thay nước")).firstMatch
    XCTAssertTrue(water.waitForExistence(timeout: 5))
    XCTAssertTrue(app.scrolledDown(to: water).isHittable)
    water.tap()
    let other = app.buttons["tank-reminder-test-notification"]
    XCTAssertTrue(app.scrolledDown(to: other).isHittable)
    other.tap()
    let kind = app.buttons["tank-reminder-kind"]
    let trimming = NSPredicate { _, _ in kind.exists && ((kind.value as? String) == "Cắt tỉa cây" || kind.label.contains("Cắt tỉa cây")) }
    XCTAssertEqual(XCTWaiter.wait(for: [XCTNSPredicateExpectation(predicate: trimming, object: nil)], timeout: 10), .completed)

    // The next notification waits for the keeper to finish an edit.
    app.buttons["Hủy"].tap()
    app.buttons["edit"].tap()
    type(app, "notes-field", "Draft note")
    deliverReminder(gates)
    XCTAssertTrue(app.buttons["save"].isHittable)
    XCTAssertFalse(kind.exists, "the notification interrupted the tank form")
    app.buttons["save"].tap()
    XCTAssertEqual(XCTWaiter.wait(for: [XCTNSPredicateExpectation(predicate: trimming, object: nil)], timeout: 10), .completed)
    app.buttons["Hủy"].tap()
    let note = app.staticTexts["notes"]
    XCTAssertTrue(note.waitForExistence(timeout: 5))
    XCTAssertEqual(note.label, "Draft note")
  }

  func testOpenReminderKeepsItsDraftWhenAnotherNotificationArrives() {
    let gates = Gates()
    defer { try? FileManager.default.removeItem(atPath: gates.path) }
    let app = launch("-seed-tanks", "two", "-seed-tank-reminders", "-fake-tank-reminder-permission",
                     "-test-gates", gates.path, "-open-tank-reminder-on-gate")
    app.buttons["tank"].firstMatch.tap()
    let water = app.buttons.matching(identifier: "tank-reminder")
      .matching(NSPredicate(format: "label CONTAINS %@", "Thay nước")).firstMatch
    XCTAssertTrue(app.scrolledDown(to: water).isHittable)
    water.tap()
    let kind = app.buttons["tank-reminder-kind"]
    kind.tap()
    app.buttons["Kiểm tra sưởi"].tap()
    deliverReminder(gates)
    XCTAssertTrue((kind.value as? String) == "Kiểm tra sưởi" || kind.label.contains("Kiểm tra sưởi"))
    app.buttons["tank-reminder-save"].tap()
    let trimming = NSPredicate { _, _ in kind.exists && ((kind.value as? String) == "Cắt tỉa cây" || kind.label.contains("Cắt tỉa cây")) }
    XCTAssertEqual(XCTWaiter.wait(for: [XCTNSPredicateExpectation(predicate: trimming, object: nil)], timeout: 10), .completed)
    app.buttons["Hủy"].tap()
    let heater = app.buttons.matching(identifier: "tank-reminder")
      .matching(NSPredicate(format: "label CONTAINS %@", "Kiểm tra sưởi")).firstMatch
    XCTAssertTrue(heater.waitForExistence(timeout: 5), "the edited reminder was not saved")
  }

  func testTheOpenTankAnnouncesTheReminderWhenItBecomesOverdue() {
    let gates = Gates()
    defer { try? FileManager.default.removeItem(atPath: gates.path) }
    let app = launch("-seed-tanks", "two", "-test-gates", gates.path, "-start-overdue-reminder-on-gate")
    app.buttons["tank"].firstMatch.tap()
    XCTAssertTrue(app.scrolledDown(to: app.buttons["tank-reminder-add"]).isHittable)
    deliverReminder(gates)
    let row = app.buttons["tank-reminder"].firstMatch
    XCTAssertTrue(row.waitForExistence(timeout: 5))
    XCTAssertFalse(row.label.contains("Quá hạn"), "the test reminder must start in the future")
    let late = NSPredicate(format: "label CONTAINS %@", "Quá hạn")
    XCTAssertEqual(XCTWaiter.wait(for: [XCTNSPredicateExpectation(predicate: late, object: row)], timeout: 20), .completed)
  }

  func testTheSpeciesPageKeepsItsFishCountDraftUntilTheReminderCanOpen() {
    checkSpeciesPageDraft(v2: "YES")
  }

  func testTheOriginalHandbookPageKeepsItsFishCountDraftUntilTheReminderCanOpen() {
    checkSpeciesPageDraft(v2: "NO")
  }

  private func checkSpeciesPageDraft(v2: String) {
    let gates = Gates()
    defer { try? FileManager.default.removeItem(atPath: gates.path) }
    let app = launch("-seed-tanks", "life", "-v2", v2, "-seed-tank-reminders",
                     "-test-gates", gates.path, "-open-tank-reminder-on-gate")
    app.buttons["tank"].firstMatch.tap()
    let fish = app.buttons.matching(identifier: "life")
      .matching(NSPredicate(format: "label CONTAINS %@", "Cá neon")).firstMatch
    XCTAssertTrue(app.scrolledDown(to: fish).isHittable)
    fish.tap()
    let put = v2 == "YES" ? app.buttons["Thêm vào bể"] : app.buttons["put-on-tank"]
    XCTAssertTrue(app.scrolledDown(to: put).isHittable)
    put.tap()
    let count = app.textFields["put-count"]
    XCTAssertTrue(count.waitForExistence(timeout: 5))
    count.clearAndType("19")
    deliverReminder(gates)
    let kind = app.buttons["tank-reminder-kind"]
    XCTAssertFalse(kind.exists, "the notification interrupted the fish form")
    XCTAssertEqual(count.value as? String, "19")
    app.buttons["put-save"].tap()
    XCTAssertTrue(app.staticTexts["put-saved"].waitForExistence(timeout: 5))
    app.buttons["Xong"].tap()
    XCTAssertTrue(kind.waitForExistence(timeout: 10))
    XCTAssertTrue((kind.value as? String) == "Cắt tỉa cây" || kind.label.contains("Cắt tỉa cây"))
    app.buttons["Hủy"].tap()
    XCTAssertTrue(app.scrolledDown(to: fish).isHittable)
    XCTAssertTrue(fish.label.contains("× 19"), fish.label)
  }

  func testACompletedOneOffCanBeMadeWeeklyWithoutLosingItsHistory() {
    let app = launch("-seed-tanks", "two", "-seed-tank-reminders", "-fake-tank-reminder-permission")
    app.buttons["tank"].firstMatch.tap()
    let trim = app.buttons.matching(identifier: "tank-reminder")
      .matching(NSPredicate(format: "label CONTAINS %@", "Cắt tỉa cây")).firstMatch
    XCTAssertTrue(app.scrolledDown(to: trim).isHittable)
    XCTAssertTrue(trim.label.contains("Đã làm"), trim.label)
    trim.tap()
    let history = app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH %@", "Lần làm gần nhất")).firstMatch
    XCTAssertTrue(app.scrolledDown(to: history).exists)
    let kept = history.label
    let repeats = app.buttons["tank-reminder-repeat"]
    if !repeats.isHittable { app.swipeDown() }
    XCTAssertTrue(repeats.isHittable)
    repeats.tap()
    app.buttons["Hằng tuần"].tap()
    let notify = app.switches["tank-reminder-notify"]
    notify.coordinate(withNormalizedOffset: CGVector(dx: 0.92, dy: 0.5)).tap()
    XCTAssertEqual(notify.value as? String, "1")
    app.buttons["tank-reminder-save"].tap()
    XCTAssertTrue(trim.waitForExistence(timeout: 5))
    XCTAssertFalse(trim.label.contains("Đã làm"), trim.label)
    XCTAssertFalse(trim.label.contains("Quá hạn"), trim.label)
    XCTAssertTrue(app.scrolledDown(to: trim).isHittable)
    trim.tap()
    XCTAssertTrue(app.scrolledDown(to: history).exists)
    XCTAssertEqual(history.label, kept)
  }

  func testSaveRejectsAReminderThatExpiredWhileItsEditorWasOpen() {
    let gates = Gates()
    defer { try? FileManager.default.removeItem(atPath: gates.path) }
    let app = launch("-seed-tanks", "two", "-test-gates", gates.path, "-expire-reminder-editor-on-gate")
    app.buttons["tank"].firstMatch.tap()
    let add = app.buttons["tank-reminder-add"]
    XCTAssertTrue(app.scrolledDown(to: add).isHittable)
    add.tap()
    let notify = app.switches["tank-reminder-notify"]
    notify.coordinate(withNormalizedOffset: CGVector(dx: 0.92, dy: 0.5)).tap()
    XCTAssertEqual(notify.value as? String, "1")
    gates.open("tank-reminder-start-expiry")
    waitForReminderReceipt("tank-reminder-editor-expired", gates, timeout: 15)
    app.buttons["tank-reminder-save"].tap()
    let error = app.staticTexts["tank-reminder-future-required"]
    XCTAssertTrue(error.waitForExistence(timeout: 5), "an expired reminder was accepted")
    XCTAssertEqual(error.label, "Chọn thời gian nhắc trong tương lai.")
    XCTAssertEqual(notify.value as? String, "0", "the expired reminder must leave notifications off")
    let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
    shot.name = "tank-reminder-expired"
    shot.lifetime = .keepAlways
    self.add(shot)
    app.buttons["Hủy"].tap()
    XCTAssertTrue(add.waitForExistence(timeout: 5))
    XCTAssertFalse(app.buttons["tank-reminder"].exists)
  }

  func testEnablingNotificationsOnAnOverdueReminderKeepsTheSwitchOff() {
    let app = launch("-seed-tanks", "two", "-seed-tank-reminders", "-tank-reminder-notifications-off")
    app.buttons["tank"].firstMatch.tap()
    let row = app.buttons.matching(identifier: "tank-reminder")
      .matching(NSPredicate(format: "label CONTAINS %@", "Quá hạn")).firstMatch
    XCTAssertTrue(app.scrolledDown(to: row).isHittable)
    row.tap()
    let notify = app.switches["tank-reminder-notify"]
    let save = app.buttons["tank-reminder-save"]
    XCTAssertTrue(notify.waitForExistence(timeout: 5))
    XCTAssertEqual(notify.value as? String, "1")
    let control = notify.coordinate(withNormalizedOffset: CGVector(dx: 0.92, dy: 0.5))
    control.tap()
    XCTAssertEqual(notify.value as? String, "0")
    save.tap()
    XCTAssertTrue(save.waitForNonExistence(timeout: 5))

    XCTAssertTrue(app.scrolledDown(to: row).isHittable)
    row.tap()
    XCTAssertTrue(notify.waitForExistence(timeout: 5))
    XCTAssertEqual(notify.value as? String, "0")
    control.tap()
    let error = app.staticTexts["tank-reminder-future-required"]
    XCTAssertTrue(error.waitForExistence(timeout: 5))
    XCTAssertEqual(error.label, "Chọn thời gian nhắc trong tương lai.")
    XCTAssertEqual(notify.value as? String, "0")
    XCTAssertTrue(save.exists)

    let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
    shot.name = "overdue-reminder-notice-stays-off"
    shot.lifetime = .keepAlways
    add(shot)
  }

  func testTankReminderWaitsUntilEmailVerificationFinishes() {
    let gates = Gates()
    defer { try? FileManager.default.removeItem(atPath: gates.path) }
    let app = launch(openTanks: false, "-fake-accounts", "on", "-reset-fake-server", "-seed-tanks", "two",
                     "-seed-tank-reminders", "-test-gates", gates.path, "-open-tank-reminder-on-gate")
    app.openAccount()
    app.scrollToAndTap("email-sign-in")
    let address = "reader@example.com"
    type(app, "email-address", address)
    let send = app.buttons["send-code"]
    let enabled = NSPredicate(format: "isEnabled == true")
    XCTAssertEqual(XCTWaiter.wait(for: [XCTNSPredicateExpectation(predicate: enabled, object: send)], timeout: 5), .completed)
    send.tap()
    let code = app.textFields["email-code"]
    XCTAssertTrue(code.waitForExistence(timeout: 5))
    code.typeText("123")
    deliverReminder(gates)
    let reminder = app.buttons["tank-reminder-kind"]
    XCTAssertFalse(reminder.exists, "the reminder dismissed email verification")
    XCTAssertEqual(code.value as? String, "123")
    let recipient = app.staticTexts.containing(NSPredicate(format: "label CONTAINS %@", address)).firstMatch
    XCTAssertTrue(recipient.exists)
    XCTAssertTrue(app.keyboards.firstMatch.exists)

    let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
    shot.name = "email-verification-with-queued-reminder"
    shot.lifetime = .keepAlways
    add(shot)

    code.typeText("456")
    app.buttons["verify-code"].tap()
    XCTAssertTrue(reminder.waitForExistence(timeout: 10))
    XCTAssertTrue((reminder.value as? String) == "Cắt tỉa cây" || reminder.label.contains("Cắt tỉa cây"))
    app.buttons["Hủy"].tap()
    XCTAssertTrue(app.navigationBars["Bể 60"].waitForExistence(timeout: 5))
    app.pageBack.tap()
    app.openAccount()
    XCTAssertTrue(app.staticTexts["account-status"].waitForExistence(timeout: 5), "the email sign-in did not finish")
  }

  func testADeletedNotificationTargetLeavesTheOpenTankInPlace() {
    let gates = Gates()
    defer { try? FileManager.default.removeItem(atPath: gates.path) }
    let app = launch("-seed-tanks", "two", "-seed-tank-reminders", "-seed-reminder-on-second-tank",
                     "-test-gates", gates.path, "-open-tank-reminder-on-gate", "-delete-notified-tank-on-gate")
    app.buttons["tank"].firstMatch.tap()
    let detail = app.navigationBars["Bể 60"]
    XCTAssertTrue(detail.waitForExistence(timeout: 5))
    app.buttons["edit"].tap()
    let save = app.buttons["save"]
    XCTAssertTrue(save.waitForExistence(timeout: 5))
    deliverReminder(gates)
    gates.open("tank-reminder-delete-target")
    waitForReminderReceipt("tank-reminder-target-deleted", gates)
    XCTAssertTrue(save.isHittable)
    app.buttons["Hủy"].tap()
    XCTAssertTrue(save.waitForNonExistence(timeout: 5))
    XCTAssertTrue(detail.waitForExistence(timeout: 5), "the notification navigated away after its tank was deleted")
    XCTAssertFalse(app.buttons["tank-reminder-kind"].exists)
  }

  func testAuthorizedReminderSchedulesTheExpectedRequestAndCancelsItWhenDisabled() {
    let app = launch("-seed-tanks", "two", "-inspect-tank-notifications")
    app.buttons["tank"].firstMatch.tap()
    let add = app.buttons["tank-reminder-add"]
    XCTAssertTrue(app.scrolledDown(to: add).isHittable)
    add.tap()
    let notify = app.switches["tank-reminder-notify"]
    notify.coordinate(withNormalizedOffset: CGVector(dx: 0.92, dy: 0.5)).tap()
    XCTAssertEqual(notify.value as? String, "1")
    app.buttons["tank-reminder-save"].tap()
    let system = XCUIApplication(bundleIdentifier: "com.apple.springboard").alerts.firstMatch
    if system.waitForExistence(timeout: 5) {
      let allow = system.buttons.matching(NSPredicate(format: "label IN %@", ["Allow", "Cho phép"])).firstMatch
      XCTAssertTrue(allow.exists, "no Allow action in the notification alert")
      // The prompt is iOS's answer: while the keeper reads it, the screen doesn't say iOS is silent.
      XCTAssertFalse(app.staticTexts["tank-reminder-line"].waitForExistence(timeout: 3), "iOS asked, and the screen says it hasn't answered")
      allow.tap()
    }
    let audit = app.staticTexts["tank-reminder-notice-audit"]
    XCTAssertTrue(app.scrolledDown(to: audit).exists)
    let scheduled = NSPredicate(format: "label == %@", "scheduled")
    XCTAssertEqual(XCTWaiter.wait(for: [XCTNSPredicateExpectation(predicate: scheduled, object: audit)], timeout: 12), .completed,
                   "no system request with the expected reminder ID, tank ID and due date")
    let row = app.buttons["tank-reminder"].firstMatch
    row.tap()
    notify.coordinate(withNormalizedOffset: CGVector(dx: 0.92, dy: 0.5)).tap()
    XCTAssertEqual(notify.value as? String, "0")
    app.buttons["tank-reminder-save"].tap()
    let cancelled = NSPredicate(format: "label == %@", "none")
    XCTAssertEqual(XCTWaiter.wait(for: [XCTNSPredicateExpectation(predicate: cancelled, object: audit)], timeout: 12), .completed,
                   "the pending system request was not cancelled")
  }

  private static let silentLine = "Chưa lên lịch được thông báo vì iOS chưa trả lời. Cứ để ứng dụng mở, AquaTome sẽ tự làm tiếp."
  private static let restartLine = "Chưa lên lịch được thông báo vì iOS chưa nhận ra AquaTome. Khởi động lại máy rồi mở AquaTome, ứng dụng sẽ tự lên lịch."

  /// On a phone that has just started, iOS can leave the app's question about notices unanswered for half a minute and more
  /// (27.2, 18 Dec): the reminder was saved, no prompt came and the screen said nothing.
  func testAReminderSaysIOSHasNotAnsweredUntilItDoes() {
    let gates = Gates()
    defer { try? FileManager.default.removeItem(atPath: gates.path) }
    // The first tank's reminder has its notice: without gates, the stand-in takes it.
    var app = launch("-seed-tanks", "two", "-tank-notices", "refuses")
    app.buttons["tank"].firstMatch.tap()
    saveAReminderWithItsNotice(app)
    app.terminate()

    app = launch(reset: false, "-seed-tanks", "two", "-fake-tank-reminder-permission", "-tank-notices", "silent", "-test-gates", gates.path)
    let line = app.staticTexts["tank-reminder-line"]
    let retry = app.buttons["tank-reminder-permission-retry"]
    let first = app.buttons["tank"].firstMatch, second = app.buttons.matching(identifier: "tank").element(boundBy: 1)
    let add = app.buttons["tank-reminder-add"]
    first.tap()
    XCTAssertTrue(app.scrolledDown(to: add).isHittable)
    XCTAssertTrue(app.buttons["tank-reminder"].firstMatch.exists, "no reminder to open on")
    XCTAssertFalse(line.waitForExistence(timeout: 4), "at an ordinary opening, a notice set before is said not to be")
    app.pageBack.tap()

    second.tap()
    saveAReminderWithItsNotice(app)
    XCTAssertTrue(line.waitForExistence(timeout: 8), "saved with its notice on, and the screen says nothing while iOS doesn't answer")
    XCTAssertEqual(line.label, Self.silentLine)
    XCTAssertFalse(retry.exists)
    app.pageBack.tap()
    first.tap()
    XCTAssertTrue(app.scrolledDown(to: add).isHittable)
    XCTAssertFalse(line.exists, "another tank says it, whose notice was set before")
    app.pageBack.tap()
    second.tap()
    XCTAssertTrue(app.scrolledDown(to: add).isHittable)
    XCTAssertEqual(line.label, Self.silentLine)

    // iOS answers: the app goes on by itself. The stand-in fails the first request.
    gates.open("tank-notices-answer")
    XCTAssertTrue(retry.waitForExistence(timeout: 5), "the app didn't go on when iOS answered")
    XCTAssertEqual(line.label, "Chưa xin được quyền gửi thông báo.")

    // Tried again while iOS is silent again. 44 points to tap: 18 above the word's middle is the button's too.
    XCTAssertNoThrow(try FileManager.default.removeItem(atPath: (gates.path as NSString).appendingPathComponent("tank-notices-answer")))
    XCTAssertTrue(app.scrolledDown(to: retry).isHittable)
    retry.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).withOffset(CGVector(dx: 0, dy: -18)).tap()
    XCTAssertTrue(retry.waitForNonExistence(timeout: 5), "the line it was tried from stays while it tries")
    XCTAssertTrue(line.waitForExistence(timeout: 8), "tried again, and the screen says nothing while iOS doesn't answer")
    XCTAssertEqual(line.label, Self.silentLine)
    gates.open("tank-notices-answer")
    XCTAssertTrue(app.buttons["tank-reminder-settings"].waitForExistence(timeout: 5), "the app didn't go on when iOS answered")
    XCTAssertEqual(line.label, "AquaTome chưa được phép gửi thông báo.")
  }

  /// The same when iOS says what is allowed, then goes silent at the request to allow notices: no prompt comes.
  func testAReminderSaysIOSHasNotAnsweredWhenNoPromptComes() {
    let gates = Gates()
    defer { try? FileManager.default.removeItem(atPath: gates.path) }
    let app = launch("-seed-tanks", "two", "-fake-tank-reminder-permission", "-tank-notices", "silent-ask", "-test-gates", gates.path)
    app.buttons["tank"].firstMatch.tap()
    saveAReminderWithItsNotice(app)
    let line = app.staticTexts["tank-reminder-line"]
    XCTAssertTrue(line.waitForExistence(timeout: 8), "no prompt, and the screen says nothing")
    XCTAssertEqual(line.label, Self.silentLine)
    gates.open("tank-notices-answer")
    XCTAssertTrue(app.buttons["tank-reminder-permission-retry"].waitForExistence(timeout: 5), "the app didn't go on when iOS answered")
    XCTAssertNotEqual(line.label, Self.silentLine)
  }

  func testARefusedNoticeCanBeTriedAgainFromTheTank() {
    let gates = Gates()
    defer { try? FileManager.default.removeItem(atPath: gates.path) }
    let app = launch("-seed-tanks", "two", "-tank-notices", "refuses", "-test-gates", gates.path)
    app.buttons["tank"].firstMatch.tap()
    saveAReminderWithItsNotice(app)
    let line = app.staticTexts["tank-reminder-line"]
    let retry = app.buttons["tank-reminder-schedule-retry"]
    XCTAssertTrue(retry.waitForExistence(timeout: 8), "a refused notice can't be tried again here")
    XCTAssertEqual(line.label, "Chưa lên lịch được thông báo.")
    gates.open("tank-notices-answer")
    XCTAssertTrue(app.scrolledDown(to: retry).isHittable)
    // 44 points to tap: 18 under the word's middle is the button's too.
    retry.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).withOffset(CGVector(dx: 0, dy: 18)).tap()
    XCTAssertTrue(line.waitForNonExistence(timeout: 5), "iOS took the notice, and the screen still says it isn't scheduled")
  }

  /// iOS refuses an app it doesn't know (27.2, 18 Dec). In a phone's first seconds that is any app, and the same notice is
  /// taken a second later; an app installed while the phone was still starting is refused until the phone starts again.
  func testAnAppIOSDoesNotKnowTriesAgainThenSaysToRestart() {
    let gates = Gates()
    defer { try? FileManager.default.removeItem(atPath: gates.path) }
    let args = ["-seed-tanks", "two", "-tank-notices", "unknown", "-test-gates", gates.path]
    var app = launch(args)
    var line: XCUIElement { app.staticTexts["tank-reminder-line"] }
    app.buttons["tank"].firstMatch.tap()
    saveAReminderWithItsNotice(app)
    XCTAssertTrue(line.waitForExistence(timeout: 6), "iOS refuses the notice, and the screen says nothing")
    XCTAssertEqual(line.label, Self.silentLine)
    gates.open("tank-notices-answer")
    XCTAssertTrue(line.waitForNonExistence(timeout: 4), "iOS takes the notice now, and the app didn't try again")
    app.terminate()

    // Refused on and on: an ordinary opening says so once the app has tried, with no second try, which can't work.
    XCTAssertNoThrow(try FileManager.default.removeItem(atPath: (gates.path as NSString).appendingPathComponent("tank-notices-answer")))
    app = launch(reset: false, args)
    app.buttons["tank"].firstMatch.tap()
    XCTAssertTrue(app.scrolledDown(to: app.buttons["tank-reminder-add"]).isHittable)
    XCTAssertFalse(line.exists, "a phone that has just started would be told to start again")
    gates.open("tank-notices-tries")
    XCTAssertTrue(line.waitForExistence(timeout: 15), "iOS goes on refusing, and the screen says nothing")
    XCTAssertEqual(line.label, Self.restartLine)
    XCTAssertFalse(app.buttons["tank-reminder-schedule-retry"].exists, "a second try that can't work is offered")
  }

  func testTheLineAboutANoticeGoesWhenTheRemindersTimePasses() {
    let gates = Gates()
    defer { try? FileManager.default.removeItem(atPath: gates.path) }
    let app = launch("-seed-tanks", "two", "-tank-notices", "refuses", "-test-gates", gates.path, "-start-overdue-reminder-on-gate")
    app.buttons["tank"].firstMatch.tap()
    XCTAssertTrue(app.scrolledDown(to: app.buttons["tank-reminder-add"]).isHittable)
    deliverReminder(gates)
    let line = app.staticTexts["tank-reminder-line"]
    XCTAssertTrue(line.waitForExistence(timeout: 8))
    XCTAssertTrue(line.waitForNonExistence(timeout: 20), "a notice is promised for a time that has passed")
  }

  private func saveAReminderWithItsNotice(_ app: XCUIApplication) {
    let add = app.buttons["tank-reminder-add"]
    XCTAssertTrue(app.scrolledDown(to: add).isHittable)
    add.tap()
    let notify = app.switches["tank-reminder-notify"]
    XCTAssertTrue(notify.waitForExistence(timeout: 5))
    notify.coordinate(withNormalizedOffset: CGVector(dx: 0.92, dy: 0.5)).tap()
    XCTAssertEqual(notify.value as? String, "1", "the switch didn't turn on")
    let save = app.buttons["tank-reminder-save"]
    save.tap()
    XCTAssertTrue(save.waitForNonExistence(timeout: 5), "the reminder wasn't saved")
  }

  func testAReminderNotificationAtLaunchOpensItsTankAndEditor() {
    let app = XCUIApplication()
    app.launchArguments = ["-AppleLanguages", "(vi)", "-AppleLocale", "vi_VN", "-reset-defaults", "-fixed-handbook",
                           "-v2", "YES", "-seed-tanks", "two", "-seed-tank-reminders", "-open-tank-reminder-at-launch"]
    app.launchForFlow()
    let kind = app.buttons["tank-reminder-kind"]
    XCTAssertTrue(kind.waitForExistence(timeout: 10), "the notification didn't present a reminder")
    XCTAssertTrue((kind.value as? String) == "Cắt tỉa cây" || kind.label.contains("Cắt tỉa cây"),
                  "the notification opened a different reminder")
    app.buttons["Hủy"].tap()
    XCTAssertTrue(app.navigationBars["Bể 60"].waitForExistence(timeout: 5), "the notification opened a different tank")
  }

  func testAnUnreadableTankStoreDoesNotReconcileReminders() {
    var app = launch("-seed-tanks", "two", "-seed-tank-reminders", "-fake-tank-reminder-permission")
    let refreshes = app.staticTexts["tank-reminder-refreshes"]
    XCTAssertTrue(refreshes.waitForExistence(timeout: 5))
    XCTAssertGreaterThan(Int(refreshes.label) ?? 0, 0, "a readable store should reconcile its reminders")
    app.terminate()

    app = launch(reset: false, "-seed-tanks", "unreadable", "-fake-tank-reminder-permission")
    XCTAssertTrue(text(app, "Không mở được danh sách bể").waitForExistence(timeout: 5))
    let blocked = app.staticTexts["tank-reminder-refreshes"]
    XCTAssertTrue(blocked.exists)
    XCTAssertEqual(blocked.label, "0", "an unreadable store can't tell which reminders to cancel")
  }

  func testInaccessibleTankDirectoryKeepsRemindersUntilRetryReadsTheTank() {
    let gates = Gates()
    defer { try? FileManager.default.removeItem(atPath: gates.path) }
    var app = launch("-seed-tanks", "two", "-seed-tank-reminders")
    XCTAssertTrue(app.buttons["tank"].firstMatch.waitForExistence(timeout: 5))
    app.terminate()

    app = launch(reset: false, "-seed-tanks", "inaccessible", "-fake-tank-reminder-permission", "-test-gates", gates.path,
                 "-open-tank-reminder-at-launch")
    XCTAssertTrue(text(app, "Không mở được danh sách bể").waitForExistence(timeout: 5))
    XCTAssertFalse(app.buttons["add-first"].exists)
    let refreshes = app.staticTexts["tank-reminder-refreshes"]
    XCTAssertTrue(refreshes.exists)
    XCTAssertEqual(refreshes.label, "0")
    gates.open("tank-store-readable")
    app.buttons["tank-store-retry"].tap()
    let kind = app.buttons["tank-reminder-kind"]
    XCTAssertTrue(kind.waitForExistence(timeout: 10))
    XCTAssertTrue((kind.value as? String) == "Cắt tỉa cây" || kind.label.contains("Cắt tỉa cây"))
    app.buttons["Hủy"].tap()
    XCTAssertTrue(app.navigationBars["Bể 60"].waitForExistence(timeout: 5))
    app.pageBack.tap()
    XCTAssertGreaterThan(Int(refreshes.label) ?? 0, 0)
  }

  func testThePlugFormKeepsItsDraftUntilTheReminderCanOpen() {
    let gates = Gates()
    defer { try? FileManager.default.removeItem(atPath: gates.path) }
    let app = launch("-seed-tanks", "plug", "-seed-tank-reminders", "-fake-tank-reminder-permission",
                     "-test-gates", gates.path, "-open-tank-reminder-on-gate")
    app.buttons["tank"].firstMatch.tap()
    let editPlug = app.buttons["edit-plug"]
    XCTAssertTrue(app.scrolledDown(to: editPlug).isHittable)
    editPlug.tap()
    let label = app.textFields["label-switch_1"]
    XCTAssertTrue(label.waitForExistence(timeout: 5))
    label.clearAndType("Pump")
    deliverReminder(gates)
    let save = app.buttons["save-plug"]
    XCTAssertTrue(save.isHittable)
    XCTAssertFalse(app.buttons["tank-reminder-kind"].exists, "the notification interrupted the plug form")
    save.tap()
    let kind = app.buttons["tank-reminder-kind"]
    XCTAssertTrue(kind.waitForExistence(timeout: 10))
    XCTAssertTrue((kind.value as? String) == "Cắt tỉa cây" || kind.label.contains("Cắt tỉa cây"))
    app.buttons["Hủy"].tap()
    let saved = app.staticTexts["outlet-title-switch_1"]
    XCTAssertTrue(app.scrolledDown(to: saved).isHittable)
    XCTAssertEqual(saved.label, "Pump")
  }

  private func deliverReminder(_ gates: Gates) {
    gates.open("tank-reminder-arrived")
    waitForReminderReceipt("tank-reminder-received", gates)
  }

  private func waitForReminderReceipt(_ name: String, _ gates: Gates, timeout: TimeInterval = 5) {
    let receipt = URL(fileURLWithPath: gates.path).appending(path: name).path
    let received = NSPredicate { _, _ in FileManager.default.fileExists(atPath: receipt) }
    XCTAssertEqual(XCTWaiter.wait(for: [XCTNSPredicateExpectation(predicate: received, object: nil)], timeout: timeout), .completed)
  }

  private func launch(reset: Bool = true, openTanks: Bool = true, _ args: String...) -> XCUIApplication {
    launch(reset: reset, openTanks: openTanks, args)
  }

  private func launch(reset: Bool = true, openTanks: Bool = true, _ args: [String]) -> XCUIApplication {
    let app = XCUIApplication()
    app.launchArguments = ["-AppleLanguages", "(vi)", "-AppleLocale", "vi_VN", "-fixed-handbook"] + (reset ? ["-reset-defaults"] : []) + args
    app.launchForFlow()
    if openTanks { app.openTab("Bể của tôi") }
    return app
  }

  private func add(_ app: XCUIApplication, _ name: String) {
    XCTAssertTrue(app.buttons["add-first"].waitForExistence(timeout: 5))
    app.buttons["add-first"].tap()
    type(app, "name", name)
    app.buttons["save"].tap()
    XCTAssertTrue(app.buttons["tank"].firstMatch.waitForExistence(timeout: 5), "no tank listed")
  }

  private func type(_ app: XCUIApplication, _ id: String, _ text: String) {
    let field = app.descendants(matching: .any)[id].firstMatch
    XCTAssertTrue(field.waitForExistence(timeout: 5), "no field \(id)")
    field.tap()
    field.typeText(text)
  }

  private func text(_ app: XCUIApplication, _ part: String) -> XCUIElement {
    app.staticTexts.matching(NSPredicate(format: "label CONTAINS %@", part)).firstMatch
  }
}

private extension XCUIElement {
  /// Taps at the end of the text, deletes it all, then types.
  func clearAndType(_ text: String) {
    let old = value as? String ?? ""
    coordinate(withNormalizedOffset: CGVector(dx: 0.98, dy: 0.5)).tap()
    typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: old.count) + text)
  }
}
