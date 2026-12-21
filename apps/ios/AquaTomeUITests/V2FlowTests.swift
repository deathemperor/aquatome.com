import UIKit
import XCTest

/// The app's Hôm nay, Khám phá and search tabs, their navigation, handbook pages, and upgrade from the old look.
final class V2FlowTests: XCTestCase {
  private func launch(_ args: String...) -> XCUIApplication {
    let app = XCUIApplication()
    app.launchArguments = ["-AppleLanguages", "(vi)", "-AppleLocale", "vi_VN", "-fixed-handbook", "-reset-defaults"] + args
    return app
  }

  /// The app opens on Hôm nay with the current tabs on a clean installation.
  func testV2IsTheLookByDefault() {
    let app = launch()
    app.launchForFlow(nil)
    XCTAssertTrue(app.tabBars.buttons["Hôm nay"].waitForExistence(timeout: 10), "v2 isn't the look by default")
    XCTAssertTrue(app.tabBars.buttons["Khám phá"].exists)
    XCTAssertTrue(app.tabBars.buttons["Bể của tôi"].exists)
    XCTAssertTrue(app.tabBars.buttons["Đèn"].exists)
    XCTAssertFalse(app.tabBars.buttons["Tìm"].exists, "the old look's Tìm tab by default")
  }

  /// An installation left in the old look opens in v2 after updating, offers no old-look switch, and keeps the account,
  /// tanks, saved pages, offline downloads, devices (light and smart plug), and app links.
  func testAnUpgradeFromTheOldLookOpensTheNewLookKeepingAccountTanksSavedDevicesAndLinks() {
    let app = launch("-seed-tanks", "plug", "-seed-tuya-keys", "-fake-accounts", "on", "-reset-fake-server", "-seed-old-look-preference")
    app.launchForFlow(.old)
    XCTAssertTrue(app.tabBars.buttons["Tìm"].waitForExistence(timeout: 10), "the old shell didn't open")

    // Sign in on the old look and wait for the first sync so account and tanks persist.
    app.openAccount()
    app.scrollToAndTap("apple-sign-in")
    let status = app.staticTexts["account-status"]
    XCTAssertTrue(status.waitForExistence(timeout: 10), "account didn't sign in on the old look")
    let synced = XCTNSPredicateExpectation(predicate: NSPredicate { _, _ in (Int(status.value as? String ?? "") ?? 0) >= 1 }, object: nil)
    XCTAssertEqual(XCTWaiter.wait(for: [synced], timeout: 10), .completed, "account didn't finish syncing")
    app.closeAccount()

    // Save a plant page to read later (also adds it to recent reads) and keep a guide shelf offline.
    XCTAssertTrue(app.handbookShown(timeout: 10), "no handbook on Tìm")
    let field = app.searchFields.firstMatch
    XCTAssertTrue(field.waitForExistence(timeout: 5), "no search field on Tìm")
    field.tap()
    field.typeText("rotala")
    let rotala = app.descendants(matching: .any).matching(identifier: "item").matching(NSPredicate(format: "label BEGINSWITH %@", "Rotala đỏ")).firstMatch
    XCTAssertTrue(rotala.waitForExistence(timeout: 5), "Rotala đỏ not found in Tìm")
    rotala.tap()
    let saveButton = app.buttons["save-for-later"]
    XCTAssertTrue(saveButton.waitForExistence(timeout: 5), "no save-for-later button on Rotala đỏ")
    saveButton.tap()
    XCTAssertEqual(saveButton.label, "Bỏ lưu", "Rotala đỏ didn't mark saved")
    app.navigationBars.buttons.element(boundBy: 0).tap()
    let closeSearch = app.buttons.matching(NSPredicate(format: "label IN {'Đóng', 'Hủy'}")).firstMatch
    XCTAssertTrue(closeSearch.waitForExistence(timeout: 5), "no way to close search")
    closeSearch.tap()

    let topic = app.buttons.matching(NSPredicate(format: "identifier == 'shelf' AND label BEGINSWITH %@", "Chăm sóc")).firstMatch
    app.scrolledDown(to: topic).tap()
    XCTAssertTrue(app.navigationBars["Chăm sóc"].waitForExistence(timeout: 5), "not the topic's guides")
    app.buttons["keep-offline"].tap()
    XCTAssertTrue(app.buttons["Đã tải về đọc offline"].waitForExistence(timeout: 10), "Chăm sóc wasn't kept offline")
    app.navigationBars.buttons.element(boundBy: 0).tap()

    // Confirm tank and smart plug on the old look.
    app.openTab("Bể của tôi")
    let oldTank = app.buttons.matching(identifier: "tank").matching(NSPredicate(format: "label BEGINSWITH %@", "Bể 60")).firstMatch
    XCTAssertTrue(oldTank.waitForExistence(timeout: 5), "the old shell didn't load the tank")
    oldTank.tap()
    XCTAssertTrue(app.staticTexts["plug-name"].waitForExistence(timeout: 5), "the old shell didn't load the smart plug")
    XCTAssertEqual(app.staticTexts["plug-name"].label, "Ổ cắm bể 60")
    app.navigationBars.buttons.element(boundBy: 0).tap()

    // Connect and write a schedule to a Chihiros light so it is saved on this device.
    app.openTab("Đèn")
    app.buttons["scan"].tap()
    let foundLight = app.buttons["light"].firstMatch
    XCTAssertTrue(foundLight.waitForExistence(timeout: 5), "no light found on Đèn")
    foundLight.tap()
    let notice = app.descendants(matching: .any)["notice"].firstMatch
    XCTAssertEqual(XCTWaiter.wait(for: [XCTNSPredicateExpectation(predicate: NSPredicate(format: "label CONTAINS %@", "Đã kết nối"), object: notice)], timeout: 5), .completed, "light didn't connect")
    let preset = app.descendants(matching: .any)["preset-new"].firstMatch
    let window = app.windows.firstMatch.frame
    let pinned = ["notice", "summary", "write"].map { app.descendants(matching: .any)[$0].firstMatch }
      .filter { $0.exists }.map { $0.frame.minY }.min() ?? window.maxY
    let navBar = app.navigationBars.firstMatch
    let topEdge = navBar.exists ? navBar.frame.maxY + 8 : window.minY
    let bottomEdge = min(window.maxY - window.height / 5, pinned - 16)
    let rightEdge = app.coordinate(withNormalizedOffset: CGVector(dx: 0.97, dy: min(0.65, bottomEdge / window.height)))
    repeatUntil(preset.exists && preset.frame.minY > topEdge && preset.frame.maxY < bottomEdge, times: 14) {
      rightEdge.press(forDuration: 0.05, thenDragTo: rightEdge.withOffset(CGVector(dx: 0, dy: -window.height / 4)),
                      withVelocity: .default, thenHoldForDuration: 0.2)
    }
    XCTAssertTrue(preset.exists && preset.isHittable && preset.frame.maxY < bottomEdge, "preset-new wasn't scrolled clear of the pinned bars")
    preset.tap()
    let hours = app.descendants(matching: .any)["hours"].firstMatch
    XCTAssertEqual(XCTWaiter.wait(for: [XCTNSPredicateExpectation(predicate: NSPredicate(format: "label CONTAINS %@", "Đèn sáng 6 tiếng mỗi ngày, sáng hẳn 5 tiếng."), object: hours)], timeout: 5), .completed, "preset-new didn't apply: \(hours.label)")
    let write = app.buttons["write"]
    XCTAssertTrue(write.waitForExistence(timeout: 5), "no write button")
    write.tap()
    let confirm = app.alerts.buttons["Ghi lịch"]
    XCTAssertTrue(confirm.waitForExistence(timeout: 5), "no write confirmation alert")
    confirm.tap()
    XCTAssertEqual(XCTWaiter.wait(for: [XCTNSPredicateExpectation(predicate: NSPredicate(format: "label CONTAINS %@", "Đã ghi: bật 13:00, tắt 19:00."), object: notice)], timeout: 10), .completed, "light schedule didn't write: \(notice.label)")
    app.terminate()

    // Relaunch without -reset-defaults or -v2: the persisted "v2" = false preference must be ignored.
    let upgraded = XCUIApplication()
    upgraded.launchArguments = ["-AppleLanguages", "(vi)", "-AppleLocale", "vi_VN", "-fixed-handbook", "-fake-accounts", "on", "-seed-tuya-keys"]
    upgraded.launchForFlow(nil)
    XCTAssertTrue(upgraded.tabBars.buttons["Hôm nay"].waitForExistence(timeout: 10), "the saved preference opened the old look")
    XCTAssertTrue(upgraded.tabBars.buttons["Khám phá"].exists)
    XCTAssertTrue(upgraded.tabBars.buttons["Bể của tôi"].exists)
    XCTAssertTrue(upgraded.tabBars.buttons["Đèn"].exists)
    XCTAssertFalse(upgraded.tabBars.buttons["Tìm"].exists, "the old look's Tìm tab opened after upgrade")

    // Account survived, offline downloads survived, and the old-look switch is absent from Tài khoản.
    upgraded.openAccount()
    XCTAssertTrue(upgraded.staticTexts["account-status"].waitForExistence(timeout: 10), "upgrade lost the signed-in account")
    var sawKept = upgraded.buttons["kept-row"].exists
    let version = upgraded.descendants(matching: .any)["app-version"].firstMatch
    let oldLook = upgraded.switches["old-look-switch"]
    let from = upgraded.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.7))
    let to = upgraded.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.45))
    repeatUntil(version.exists && version.isHittable, times: 14) {
      XCTAssertFalse(oldLook.exists, "the old look's switch is still offered")
      if upgraded.buttons["kept-row"].exists { sawKept = true }
      from.press(forDuration: 0.05, thenDragTo: to, withVelocity: .slow, thenHoldForDuration: 0.1)
    }
    XCTAssertTrue(version.exists && version.isHittable, "the account's settings didn't reach the end")
    XCTAssertFalse(oldLook.exists, "the old look's switch is still offered")
    XCTAssertTrue(sawKept || upgraded.buttons["kept-row"].exists, "upgrade lost the offline downloads row")
    upgraded.closeAccount()

    // Tank and smart plug survived.
    upgraded.openTab("Bể của tôi")
    let upgradedTank = upgraded.buttons.matching(identifier: "tank").matching(NSPredicate(format: "label BEGINSWITH %@", "Bể 60")).firstMatch
    XCTAssertTrue(upgradedTank.waitForExistence(timeout: 5), "upgrade lost the tank")
    upgradedTank.tap()
    XCTAssertTrue(upgraded.staticTexts["plug-name"].waitForExistence(timeout: 5), "upgrade lost the smart plug")
    XCTAssertEqual(upgraded.staticTexts["plug-name"].label, "Ổ cắm bể 60")
    XCTAssertTrue(upgraded.staticTexts["outlet-title-switch_1"].waitForExistence(timeout: 5), "upgrade lost the plug's outlets")
    upgraded.navigationBars.buttons.element(boundBy: 0).tap()

    // Saved Chihiros light and its written schedule survived.
    upgraded.openTab("Đèn")
    let cardTitle = upgraded.descendants(matching: .any)["card-title"].firstMatch
    XCTAssertTrue(cardTitle.waitForExistence(timeout: 5), "no light card after upgrade")
    XCTAssertTrue(cardTitle.label.contains("Đèn đã lưu trên máy này"), cardTitle.label)
    let savedMeta = upgraded.descendants(matching: .any)["saved-meta"].firstMatch
    XCTAssertTrue(savedMeta.waitForExistence(timeout: 5), "upgrade lost the saved light's schedule")
    XCTAssertTrue(savedMeta.label.contains("WRGB II Slim · lịch 13:00–19:00 · 40%"), savedMeta.label)

    // Saved page and offline chip survived on Khám phá.
    upgraded.openTab("Khám phá")
    let savedOnBrowse = upgraded.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "Rotala đỏ")).firstMatch
    repeatUntil(savedOnBrowse.exists && savedOnBrowse.isHittable, times: 8) { upgraded.swipeUp() }
    XCTAssertTrue(savedOnBrowse.exists, "upgrade lost the saved page on Khám phá")
    let keptChip = upgraded.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "Đã tải để đọc offline")).firstMatch
    repeatUntil(keptChip.exists && keptChip.isHittable, times: 6) { upgraded.swipeUp() }
    XCTAssertTrue(keptChip.exists, "upgrade lost the offline downloads chip on Khám phá")

    // External links route to v2's destinations after upgrading.
    follow(upgraded, URL(string: "aquatome://open?url=" + "https://aquatome.com/ca/ca-neon/".addingPercentEncoding(withAllowedCharacters: .alphanumerics)!)!)
    XCTAssertTrue(upgraded.descendants(matching: .any)["v2-species"].waitForExistence(timeout: 5), "the fish link didn't open in v2")
    XCTAssertEqual(XCTWaiter.wait(for: [XCTNSPredicateExpectation(predicate: NSPredicate(format: "isSelected == true"), object: upgraded.tabBars.buttons["Khám phá"])], timeout: 5), .completed, "the fish link opened on another tab")
    follow(upgraded, URL(string: "aquatome://open?url=" + "https://aquatome.com/cong-cu/be-cua-toi/".addingPercentEncoding(withAllowedCharacters: .alphanumerics)!)!)
    XCTAssertEqual(XCTWaiter.wait(for: [XCTNSPredicateExpectation(predicate: NSPredicate(format: "isSelected == true"), object: upgraded.tabBars.buttons["Bể của tôi"])], timeout: 5), .completed, "the tanks link didn't open Bể của tôi")
    follow(upgraded, URL(string: "aquatome://")!)
    XCTAssertTrue(upgraded.buttons["v2-fish-of-the-day"].waitForExistence(timeout: 5), "the home link didn't open Hôm nay's top")
    XCTAssertEqual(XCTWaiter.wait(for: [XCTNSPredicateExpectation(predicate: NSPredicate(format: "isSelected == true"), object: upgraded.tabBars.buttons["Hôm nay"])], timeout: 5), .completed, "the home link opened on another tab")

    // Check Tìm kiếm last (on iOS 26.5 the search tab collapses the other tab buttons).
    upgraded.openTab("Tìm kiếm")
    let allSaved = upgraded.descendants(matching: .any)["all-saved"].firstMatch
    XCTAssertTrue(allSaved.waitForExistence(timeout: 5) || upgraded.scrolledDown(to: allSaved).exists, "upgrade lost Đã lưu để đọc sau on Tìm kiếm")
    allSaved.tap()
    XCTAssertTrue(upgraded.descendants(matching: .any).matching(identifier: "item").matching(NSPredicate(format: "label BEGINSWITH %@", "Rotala đỏ")).firstMatch.waitForExistence(timeout: 5), "Rotala đỏ missing from saved list")
  }

  /// An installation left in the old look with a chosen app language opens in v2 in that same language after updating.
  func testAnUpgradeFromTheOldLookKeepsTheChosenLanguage() {
    let app = launch("-seed-old-look-preference")
    app.launchForFlow(.old)
    XCTAssertTrue(app.tabBars.buttons["Tìm"].waitForExistence(timeout: 10), "the old shell didn't open")

    app.openAccount()
    app.scrollToAndTap("language")
    let thai = app.buttons["ภาษาไทย"].firstMatch
    XCTAssertTrue(thai.waitForExistence(timeout: 5), "no ภาษาไทย in the language menu")
    thai.tap()
    XCTAssertTrue(app.navigationBars["บัญชี"].waitForExistence(timeout: 5), "the sheet didn't switch to Thai")
    app.closeAccount()
    XCTAssertTrue(app.tabBars.buttons["ค้นหา"].waitForExistence(timeout: 5), "the old shell didn't switch to Thai")
    app.terminate()

    // Relaunch without -AppleLanguages, -reset-defaults, or -v2: persisted Thai and v2 both apply.
    let upgraded = XCUIApplication()
    upgraded.launchArguments = ["-fixed-handbook"]
    upgraded.launchForFlow(nil)
    XCTAssertTrue(upgraded.tabBars.buttons["วันนี้"].waitForExistence(timeout: 10), "the upgraded app didn't open in v2 in Thai")
    XCTAssertTrue(upgraded.tabBars.buttons["วันนี้"].isSelected, "Hôm nay in Thai isn't in front")
    XCTAssertTrue(upgraded.tabBars.buttons["สำรวจ"].exists, "missing Khám phá in Thai")
    XCTAssertTrue(upgraded.tabBars.buttons["ตู้ของฉัน"].exists, "missing Bể của tôi in Thai")
    XCTAssertTrue(upgraded.tabBars.buttons["ไฟ"].exists, "missing Đèn in Thai")
    XCTAssertEqual(upgraded.tabBars.buttons.count, 5, "v2 should have five tabs after upgrade")
    upgraded.openAccount()
    XCTAssertTrue(upgraded.navigationBars["บัญชี"].waitForExistence(timeout: 5), "Tài khoản isn't in Thai after upgrade")
    let languageRow = upgraded.descendants(matching: .any)["language"].firstMatch
    XCTAssertTrue(upgraded.scrolledDown(to: languageRow).exists, "no language row on Tài khoản")
    XCTAssertTrue(languageRow.label.contains("ภาษาไทย") || (languageRow.value as? String)?.contains("ภาษาไทย") == true,
                  "language row didn't keep Thai: \(languageRow.label) / \(String(describing: languageRow.value))")
    let privacy = upgraded.descendants(matching: .any).matching(NSPredicate(format: "label BEGINSWITH %@", "สถิติไม่รวมบัญชี")).firstMatch
    XCTAssertTrue(upgraded.scrolledDown(to: privacy).exists, "the sheet's privacy line isn't in Thai after upgrade")
    XCTAssertFalse(upgraded.switches["old-look-switch"].exists, "the old look's switch is still offered in Thai")
    upgraded.closeAccount()
    upgraded.openTab("สำรวจ")
    XCTAssertTrue(upgraded.scrollViews.staticTexts["สำรวจ"].firstMatch.waitForExistence(timeout: 5), "Khám phá isn't in Thai after upgrade")
  }

  func testATankCardOpensTheTankInV2() {
    let app = launch("-seed-tanks", "clash", "-v2", "YES")
    app.launchForFlow()
    let card = app.buttons["v2-tank-card"]
    repeatUntil(card.exists && card.isHittable, times: 8) { app.swipeUp() }
    XCTAssertTrue(card.exists, "no tank card on Hôm nay")
    card.tap()
    XCTAssertTrue(app.navigationBars["Bể 60"].waitForExistence(timeout: 5), "the tank didn't open")
    XCTAssertTrue(app.tabBars.buttons["Bể của tôi"].isSelected, "the tank opened on another tab")
  }

  /// The chat opens from v2's fish page: "Hỏi về cá này", beside "Thêm vào bể" in one row, 10 pt after it, goes to a screen
  /// v2's own stack knows. (Without the destination there, the tap does nothing.) VoiceOver hears the fish's name; the
  /// page has no note under it (the chat says who answers as it opens).
  func testTheChatOpensFromAFishsPageInV2() {
    let (app, add, entry) = openNeonsButtons()
    XCTAssertEqual(entry.frame.minY, add.frame.minY, accuracy: 1, "Hỏi về isn't in Thêm vào bể's row: \(entry.frame) \(add.frame)")
    XCTAssertEqual(entry.frame.minX - add.frame.maxX, 10, accuracy: 1, "Hỏi về isn't 10 pt after Thêm vào bể: \(entry.frame) \(add.frame)")
    XCTAssertFalse(app.staticTexts["Trả lời dựa trên cẩm nang AquaTome"].exists, "the note under the ask")
    repeatUntil(entry.isHittable, times: 6) {
      app.coordinate(withNormalizedOffset: CGVector(dx: 0.02, dy: 0.7))
        .press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.02, dy: 0.5)), withVelocity: .fast, thenHoldForDuration: 0.1)
    }
    XCTAssertTrue(entry.isHittable, "Hỏi về can't be tapped")
    entry.tap()
    XCTAssertTrue(app.descendants(matching: .any)["chat"].firstMatch.waitForExistence(timeout: 5), "the entry opened nothing")
  }

  /// At the largest text the row doesn't fit: "Thêm vào bể" first, the ask under it, 10 pt apart.
  func testAtTheLargestTextTheAskGoesUnderThemVaoBe() {
    let (_, add, entry) = openNeonsButtons("-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL")
    XCTAssertGreaterThan(entry.frame.minY, add.frame.maxY, "Hỏi về isn't under Thêm vào bể: \(entry.frame) \(add.frame)")
    XCTAssertEqual(entry.frame.minY - add.frame.maxY, 10, accuracy: 1, "not 10 pt between them: \(entry.frame) \(add.frame)")
  }

  /// Cá neon's page from Khám phá, its "Thêm vào bể" and its ask (`chat-entry`), worded and named.
  private func openNeonsButtons(_ more: String...) -> (XCUIApplication, XCUIElement, XCUIElement) {
    let app = launch("-fake-accounts", "on", "-reset-fake-server")
    app.launchArguments += more
    app.launchForFlow()
    app.openTab("Khám phá")
    let fish = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "Cá neon")).firstMatch
    XCTAssertTrue(fish.waitForExistence(timeout: 5), "no Cá neon on Khám phá")
    fish.tap()
    let add = app.buttons["v2-add"], entry = app.descendants(matching: .any)["chat-entry"].firstMatch
    XCTAssertTrue(add.waitForExistence(timeout: 5), "no Thêm vào bể on the page")
    XCTAssertTrue(entry.waitForExistence(timeout: 5), "no Hỏi về on the fish's page")
    XCTAssertEqual(entry.label, "Hỏi về cá neon", "VoiceOver doesn't hear the fish's name")
    return (app, add, entry)
  }

  func testTheHomeFromOutsideIsHomNaysTop() {
    let app = launch("-v2", "YES")
    app.launchForFlow()
    let fish = app.buttons["v2-fish-of-the-day"]
    XCTAssertTrue(fish.waitForExistence(timeout: 10), "no fish of the day on Hôm nay")
    fish.tap()
    XCTAssertTrue(app.descendants(matching: .any)["v2-species"].waitForExistence(timeout: 5), "the fish's page didn't open")
    follow(app, URL(string: "aquatome://")!)
    XCTAssertTrue(fish.waitForExistence(timeout: 5), "the home link left the fish's page open")
    XCTAssertTrue(app.tabBars.buttons["Hôm nay"].isSelected, "the home link opened another tab")
  }

  /// A Hôm nay post is pushed full screen (spec-post-push.md, 13 Nov): iOS's back button at the top left drawn as ✕ and read
  /// "Đóng", the only way out, with no ✕ at the right and no tab bar; still so once scrolled; and back on Hôm nay, the tab
  /// bar again. The guide's story and the fish of the day, with animations on, as a reader has them.
  func testAHomNayPostIsPushedFullScreenWithIOSsBackAsItsClose() {
    var app = launch("-v2", "YES", "-plan", "-today", "2026-11-13", "-long-part", "-fixed-pictures", "-white-pictures", "-appearance", "light")
    app.launch()
    let story = openForSwipe(.homNayPost, app)
    assertPostClose(app, "the story", overHeader: true)
    postShot("post-story-top")
    app.swipeUp()
    app.swipeUp()
    assertPostClose(app, "the story, scrolled")
    postShot("post-story-scrolled")
    app.navigationBars.buttons["BackButton"].tap()
    XCTAssertTrue(story.waitForNonExistence(timeout: 5), "the ✕ didn't close the story")
    let tab = app.tabBars.buttons["Hôm nay"]
    let shown = XCTNSPredicateExpectation(predicate: NSPredicate(format: "isHittable == true"), object: tab)
    XCTAssertEqual(XCTWaiter.wait(for: [shown], timeout: 5), .completed, "no tab bar back on Hôm nay")
    postShot("post-return-to-today")
    // Use the default fish, whose whole article is available in the fixed handbook.
    app = launch("-v2", "YES", "-fixed-pictures", "-appearance", "light")
    app.launch()
    let fish = app.buttons["v2-fish-of-the-day"]
    XCTAssertTrue(fish.waitForExistence(timeout: 10), "no fish of the day on Hôm nay")
    fish.tap()
    XCTAssertTrue(app.descendants(matching: .any)["v2-species"].waitForExistence(timeout: 8), "the fish of the day didn't open")
    XCTAssertTrue(app.staticTexts["Tóm tắt nhanh"].waitForExistence(timeout: 5), "the fish's article didn't load")
    assertPostClose(app, "the fish of the day", overHeader: true)
    postShot("post-fish-top")
    app.swipeUp()
    app.swipeUp()
    assertPostClose(app, "the fish of the day, scrolled")
    postShot("post-fish-scrolled")
  }

  private func assertPostClose(_ app: XCUIApplication, _ post: String, overHeader: Bool = false) {
    let bar = app.navigationBars
    let back = bar.buttons["BackButton"]
    guard back.waitForExistence(timeout: 5) else { return XCTFail("\(post): no native Close button") }
    XCTAssertEqual(back.label, "Đóng", "\(post): the ✕ doesn't read \"Đóng\"")
    let frame = back.frame
    XCTAssertLessThan(frame.midX, app.frame.midX, "\(post): the ✕ isn't at the left")
    XCTAssertLessThanOrEqual(frame.width, frame.height + 12, "\(post): close should show its symbol alone, \(frame)")
    XCTAssertFalse(bar.buttons["v2-close-post"].exists, "\(post): a second ✕ at the right")
    XCTAssertFalse(app.tabBars.buttons["Hôm nay"].isHittable, "\(post): the tab bar shows on the post")

    let pixels = Pixels(XCUIScreen.main.screenshot())
    let ground = pixels.at(frame.midX, frame.midY + 15)
    if overHeader, ProcessInfo.processInfo.operatingSystemVersion.majorVersion == 26 {
      XCTAssertLessThan(max(ground.r, ground.g, ground.b), 70, "\(post): the close mark has no dark backing over the photo")
    }
    // An ✕ crosses its centre. A chevron leaves that centre mostly clear even when it still reads “Đóng”.
    let ink = (-3...3).reduce(0) { count, x in
      count + (-3...3).filter { y in
        let p = pixels.at(frame.midX + CGFloat(x), frame.midY + CGFloat(y))
        return abs(p.r - ground.r) + abs(p.g - ground.g) + abs(p.b - ground.b) >= 105
      }.count
    }
    XCTAssertGreaterThanOrEqual(ink, 20, "\(post): the native button no longer draws the ✕")
  }

  private func postShot(_ name: String) {
    let attachment = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
    attachment.name = name
    attachment.lifetime = .keepAlways
    add(attachment)
  }

  /// The editors' day (`-plan`): their fish, their guide and their story in their words, not Hôm nay's own picks (Cá neon,
  /// and the neon guide under its own title), and the story opens its page.
  func testHomNayShowsTheEditorsDay() {
    let app = launch("-v2", "YES", "-plan", "-today", "2026-11-13")
    app.launchForFlow()
    let fish = app.buttons["v2-fish-of-the-day"]
    XCTAssertTrue(fish.waitForExistence(timeout: 10), "no fish of the day on Hôm nay")
    XCTAssertTrue(fish.label.contains("Cá ngựa vằn"), "not the editors' fish: \(fish.label)")
    let guide = app.buttons.matching(NSPredicate(format: "label CONTAINS %@", "Cách hạn chế rêu hại")).firstMatch
    repeatUntil(guide.exists && guide.isHittable, times: 4) { app.swipeUp() }
    XCTAssertTrue(guide.exists, "not the editors' guide")
    let story = app.buttons.matching(NSPredicate(format: "label CONTAINS %@", "Đàn neon đầu tiên")).firstMatch
    repeatUntil(story.exists && story.isHittable, times: 4) { app.swipeUp() }
    XCTAssertTrue(story.exists, "no story in the editors' words")
    XCTAssertTrue(story.label.contains("Cho người mới") && story.label.contains("Sáu con trở lên"), story.label)
    XCTAssertFalse(app.buttons.matching(NSPredicate(format: "label CONTAINS %@", "Nuôi cá neon trong bể nhỏ")).firstMatch.exists,
                   "the story's page on a card under its own title too")
    story.tap()
    XCTAssertTrue(app.staticTexts["Nuôi cá neon trong bể nhỏ"].waitForExistence(timeout: 5), "the story's page didn't open")
  }

  /// A day the editors planned without a fish has no fish card: not one of Hôm nay's own picks in its place.
  func testADayPlannedWithoutAFishShowsNone() {
    let app = launch("-v2", "YES", "-plan", "-today", "2026-11-14")
    app.launchForFlow()
    let guide = app.buttons.matching(NSPredicate(format: "label CONTAINS %@", "Nuôi cá neon trong bể nhỏ")).firstMatch
    XCTAssertTrue(guide.waitForExistence(timeout: 10), "not the editors' guide")
    XCTAssertFalse(app.buttons["v2-fish-of-the-day"].exists, "a fish on a day planned without one")
  }

  /// A guide opens on its photo and name however long its page takes to be read, not on an empty screen with a spinner: the
  /// card zoomed into that, black in dark mode (the owner's report on build 339).
  func testAGuideOpensOnItsPhotoAndNameWhileItsPageIsRead() {
    let app = launch("-v2", "YES", "-plan", "-today", "2026-11-14", "-slow-pages")
    app.launchForFlow()
    let card = app.buttons.matching(NSPredicate(format: "label CONTAINS %@", "Nuôi cá neon trong bể nhỏ")).firstMatch
    XCTAssertTrue(card.waitForExistence(timeout: 10), "not the editors' guide")
    card.tap()
    // The page's own, under the bar: the bar's title alone says nothing of what's on the screen.
    XCTAssertTrue(app.descendants(matching: .any)["page-head"].waitForExistence(timeout: 2), "an empty screen while the page is read")
    XCTAssertFalse(app.staticTexts["Bể và nước"].exists, "the page came too soon to show what it opens on")
    XCTAssertTrue(app.staticTexts["Bể và nước"].waitForExistence(timeout: 8), "the page didn't come")
  }

  /// A date the editors haven't planned has Hôm nay's own picks: for a reader with no fish yet, Cá neon.
  func testADayNotPlannedHasHomNaysOwnPicks() {
    let app = launch("-v2", "YES", "-plan", "-today", "2026-11-15")
    app.launchForFlow()
    let fish = app.buttons["v2-fish-of-the-day"]
    XCTAssertTrue(fish.waitForExistence(timeout: 10), "no fish of the day on a day not planned")
    XCTAssertTrue(fish.label.contains("Cá neon"), fish.label)
  }

  /// On a phone whose calendar counts the Buddhist era (a Thai phone's own: 2569), the editors' day is still found by
  /// the date they wrote.
  func testHomNayFindsTheEditorsDayOnAThaiCalendar() {
    let app = XCUIApplication()
    app.launchArguments = ["-AppleLanguages", "(vi)", "-AppleLocale", "th_TH@calendar=buddhist", "-fixed-handbook", "-reset-defaults",
                           "-v2", "YES", "-plan", "-today", "2026-11-13"]
    app.launchForFlow()
    let fish = app.buttons["v2-fish-of-the-day"]
    XCTAssertTrue(fish.waitForExistence(timeout: 10), "no fish of the day on Hôm nay")
    XCTAssertTrue(fish.label.contains("Cá ngựa vằn"), "not the editors' fish: \(fish.label)")
  }

  /// At the largest text, a guide's or a story's card with a photo grows to hold its words: none cut to one line over an
  /// empty band between it and the next card ("Cách hạn…", council round 2). The cards stand the page's 28 pt apart.
  func testAGuidesCardWithAPhotoHoldsItsWordsAtTheLargestText() {
    let app = launch("-v2", "YES", "-plan", "-today", "2026-11-13", "-fixed-pictures",
                     "-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL")
    app.launchForFlow()
    func card(_ words: String) -> XCUIElement { app.buttons.matching(NSPredicate(format: "label CONTAINS %@", words)).firstMatch }
    let guide = card("Cách hạn chế rêu hại"), story = card("Đàn neon đầu tiên"), tank = app.buttons["v2-first-tank"]
    XCTAssertTrue(guide.waitForExistence(timeout: 10) && story.exists && tank.exists, "not the editors' day")
    for (a, b, what) in [(guide, story, "the guide"), (story, tank, "the story")] {
      let gap = b.frame.minY - a.frame.maxY
      XCTAssertLessThan(gap, 40, "an empty band of \(Int(gap)) pt under \(what)'s card")
    }
  }

  /// A guide's or story's card whose photo doesn't come (offline, nothing kept) waits on its own ground, rust or plum,
  /// not the tank card's green: one card twice.
  func testAPlannedCardWhosePhotoDoesntComeKeepsItsOwnGround() {
    // No `-fixed-pictures`: with the fixed index, no photo comes.
    let app = launch("-v2", "YES", "-plan", "-today", "2026-11-13")
    app.launchForFlow()
    for words in ["Cách hạn chế rêu hại", "Đàn neon đầu tiên"] {
      let card = app.buttons.matching(NSPredicate(format: "label CONTAINS %@", words)).firstMatch
      XCTAssertTrue(card.waitForExistence(timeout: 10), "no card for \(words)")
      bring(app, card, to: 200)
      let f = card.frame, ground = Pixels(XCUIScreen.main.screenshot()).at(f.midX, f.maxY - 8)
      XCTAssertGreaterThan(ground.r - ground.g, 30, "\(words)'s card on the tank card's green: \(ground)")
    }
  }

  /// At the largest text a card's round mark (a guide's book, a story's quote, a video's play) holds its symbol inside its
  /// circle, and grows no bigger than at the largest size before the accessibility ones: not a play triangle out past its
  /// circle, not a quarter of the screen of decoration. It leads each card the same way, over its eyebrow.
  func testACardsMarkHoldsItsSymbolAndStaysSmallAtTheLargestText() {
    let app = launch("-v2", "YES", "-plan", "-today", "2026-11-14", "-fixed-pictures",
                     "-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL")
    app.launchForFlow()
    for words in ["Nuôi cá neon trong bể nhỏ", "Ít rêu hơn khi bể đủ cây", "Rêu hại từ A đến Z"] {
      let card = app.buttons.matching(NSPredicate(format: "label CONTAINS %@", words)).firstMatch
      XCTAssertTrue(card.waitForExistence(timeout: 10), "no card for \(words)")
      bring(app, card, to: 230)
      let f = card.frame
      guard let mark = Pixels(XCUIScreen.main.screenshot()).mark(in: CGRect(x: f.minX + 14, y: f.minY + 10, width: 150, height: min(f.height - 20, 500)),
                                                              groundX: f.minX + 8) else {
        XCTFail("no mark found on \(words)'s card")
        continue
      }
      XCTAssertLessThanOrEqual(mark.circle.width, 72, "\(words)'s mark \(Int(mark.circle.width)) pt across")
      // First on each card, then its eyebrow: under a wrapped eyebrow it hung below a word left on its own line.
      XCTAssertLessThan(mark.circle.minY - f.minY, 32, "\(words)'s mark isn't the first thing on its card")
      XCTAssertTrue(mark.circle.insetBy(dx: -1, dy: -1).contains(mark.symbol), "\(words)'s symbol \(mark.symbol) out past its circle \(mark.circle)")
    }
  }

  func testALinkFromOutsideOpensItsPageOnKhamPha() {
    let app = launch("-v2", "YES")
    app.launchForFlow()
    XCTAssertTrue(app.buttons["v2-fish-of-the-day"].waitForExistence(timeout: 10), "no fish of the day on Hôm nay")
    follow(app, URL(string: "aquatome://open?url=" + "https://aquatome.com/ca/ca-neon/".addingPercentEncoding(withAllowedCharacters: .alphanumerics)!)!)
    XCTAssertTrue(app.descendants(matching: .any)["v2-species"].waitForExistence(timeout: 5), "the fish's page didn't open")
    XCTAssertTrue(app.staticTexts["Cá neon"].waitForExistence(timeout: 5), "not the fish the link names")
    XCTAssertTrue(app.tabBars.buttons["Khám phá"].isSelected, "the link opened on another tab")
  }

  /// The account's kept row replaces a nested Khám phá path from Hôm nay. The guide shelf is kept offline from Khám phá.
  func testTheSheetsKeptRowOpensItsShelfOnKhamPhaFromHomNay() {
    let app = launch("-newer-part")
    app.launchForFlow(nil)
    XCTAssertTrue(app.tabBars.buttons["Hôm nay"].waitForExistence(timeout: 10), "v2 didn't open")
    app.openTab("Khám phá")
    let topic = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "Chăm sóc")).firstMatch
    repeatUntil(topic.exists && topic.isHittable, times: 10) { app.swipeUp() }
    XCTAssertTrue(topic.isHittable, "no Chăm sóc chip on Khám phá")
    topic.tap()
    XCTAssertTrue(app.navigationBars["Chăm sóc"].waitForExistence(timeout: 5), "not the topic's guides")
    app.buttons["keep-offline"].tap()
    XCTAssertTrue(app.buttons["Đã tải về đọc offline"].waitForExistence(timeout: 10), "not kept")
    app.navigationBars.buttons.element(boundBy: 0).tap()
    let neon = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "Cá neon")).firstMatch
    repeatUntil(neon.exists && neon.isHittable, times: 10) { app.swipeDown() }
    XCTAssertTrue(neon.isHittable, "no Cá neon on Khám phá")
    neon.tap()
    XCTAssertTrue(app.descendants(matching: .any)["v2-species"].waitForExistence(timeout: 5), "the fish's page didn't open")
    // Two screens deep there: the row's one is a shorter path, not a longer one.
    let whole = app.buttons["v2-part-elsewhere"]
    repeatUntil(whole.exists && whole.isHittable, times: 8) { app.swipeUp() }
    whole.tap()
    XCTAssertFalse(app.buttons["v2-part-elsewhere"].waitForExistence(timeout: 2), "the whole page didn't open")
    app.openTab("Hôm nay")
    app.openAccount()
    let row = app.buttons["kept-row"]
    repeatUntil(row.exists && row.isHittable, times: 6) { app.swipeUp() }
    XCTAssertTrue(row.exists, "the sheet doesn't list the kept pages")
    row.tap()
    XCTAssertTrue(app.navigationBars["Đã tải để đọc offline"].waitForExistence(timeout: 5), "their shelf didn't show")
    XCTAssertTrue(app.tabBars.buttons["Khám phá"].isSelected, "stayed on another tab")
  }

  func testAFishsPageCreditsItsPhotosAndItsTankMatesOpen() {
    let app = launch("-v2", "YES")
    app.launchForFlow()
    XCTAssertTrue(app.buttons["v2-fish-of-the-day"].waitForExistence(timeout: 10), "no fish of the day on Hôm nay")
    follow(app, URL(string: "aquatome://open?url=" + "https://aquatome.com/ca/ca-neon/".addingPercentEncoding(withAllowedCharacters: .alphanumerics)!)!)
    XCTAssertTrue(app.descendants(matching: .any)["v2-species"].waitForExistence(timeout: 5), "the fish's page didn't open")
    // Its lead photo's too, past the photo's one stop for VoiceOver.
    XCTAssertTrue(app.links["John Roe"].waitForExistence(timeout: 5), "the lead photo without its credit")
    let gallery = app.links["Ảnh: Tác giả 1 · CC BY 2.0"]
    repeatUntil(gallery.exists, times: 6) { app.swipeUp() }
    XCTAssertTrue(gallery.exists, "a photo in the gallery without its credit")
    // The tank-mates' are one tap away, at the page's end.
    let credits = app.buttons["Ảnh và giấy phép"]
    repeatUntil(credits.isHittable, times: 8) { app.swipeUp() }
    XCTAssertTrue(credits.isHittable, "the tank-mates' photos' credits aren't at the page's end")
    XCTAssertFalse(app.links["Jane Doe"].exists, "the tank-mates' credits in the way")
    credits.tap()
    XCTAssertTrue(app.links["Jane Doe"].waitForExistence(timeout: 3), "a tank-mate's photo without its credit")
    let mate = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "Cá ngựa vằn")).firstMatch
    XCTAssertTrue(mate.exists, "no tank-mate")
    // Back up to its row, above the credits.
    repeatUntil(mate.isHittable, times: 8) { app.swipeDown() }
    mate.tap()
    XCTAssertTrue(app.staticTexts["Cá ngựa vằn"].waitForExistence(timeout: 5), "the tank-mate's page didn't open")
    XCTAssertTrue(app.tabBars.buttons["Khám phá"].isSelected, "the tank-mate opened on another tab")
  }

  /// No page v2 opens sends the reader to v1's whole page, however it's reached: Hôm nay's fish, guide and story, Khám
  /// phá, a tank-mate's row on another page and a search. A fish from each is v2's page. (Only a part v2 can't draw offers
  /// v1's page, at that part: "Xem phần này ở trang đầy đủ".)
  func testNoPageOffersTheWholePageWhereverItsOpenedFrom() {
    let app = launch("-v2", "YES", "-plan", "-today", "2026-11-13")
    app.launchForFlow()
    let species = app.descendants(matching: .any)["v2-species"]
    let fish = app.buttons["v2-fish-of-the-day"]
    XCTAssertTrue(fish.waitForExistence(timeout: 10), "no fish of the day on Hôm nay")
    fish.tap()
    readWhole(app, "Hôm nay's fish", opened: species)
    goBack(app)
    for (card, title) in [("Cách hạn chế rêu hại", "Cách hạn chế rêu hại"), ("Đàn neon đầu tiên", "Nuôi cá neon trong bể nhỏ")] {
      let c = app.buttons.matching(NSPredicate(format: "label CONTAINS %@", card)).firstMatch
      repeatUntil(c.exists && c.isHittable, times: 6) { app.swipeUp() }
      c.tap()
      readWhole(app, "Hôm nay's \(card)", opened: app.staticTexts[title])
      goBack(app)
    }
    app.openTab("Khám phá")
    let neon = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "Cá neon")).firstMatch
    XCTAssertTrue(neon.waitForExistence(timeout: 5), "no Cá neon on Khám phá")
    neon.tap()
    readWhole(app, "Khám phá's Cá neon", opened: species)
    let mate = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "Cá ngựa vằn")).firstMatch
    repeatUntil(mate.exists && mate.isHittable, times: 12) { app.swipeDown() }
    mate.tap()
    readWhole(app, "a tank-mate's page", opened: app.staticTexts["Cá ngựa vằn"])
    XCTAssertTrue(species.exists, "a tank-mate's page isn't v2's")
    app.tabBars.buttons.element(boundBy: app.tabBars.buttons.count - 1).tap()
    let field = app.searchFields.firstMatch
    XCTAssertTrue(field.waitForExistence(timeout: 5), "no search field")
    field.tap()
    field.typeText("ca neon")
    let found = app.descendants(matching: .any).matching(identifier: "item").matching(NSPredicate(format: "label BEGINSWITH 'Cá neon'")).firstMatch
    XCTAssertTrue(found.waitForExistence(timeout: 5), "no Cá neon found")
    found.tap()
    readWhole(app, "a search's Cá neon", opened: species)
  }

  /// v2's fish page carries the whole page, in its order, with no row sending the reader to v1's page for the rest: its
  /// sections, its breeds, the guides that mention it, its videos, its readers' comments and its sources.
  func testAFishsPageCarriesTheWholePage() {
    let app = openNeon()
    for part in ["Tóm tắt nhanh", "Nuôi ở Việt Nam", "Nuôi chung", "Thông tin nhanh", "Nước cần thế nào?", "Cho ăn gì?", "Sinh sản ra sao?",
                 "Các dòng và cá lai từ Cá neon", "Bài viết nhắc đến loài này", "Video"] {
      reveal(app, app.staticTexts[part])
    }
    reveal(app, app.descendants(matching: .any).matching(identifier: "comment").firstMatch)
    reveal(app, app.staticTexts["Nguồn và độ tin cậy"])
    reveal(app, app.staticTexts["Nguồn"])
    XCTAssertFalse(app.buttons["v2-full-page"].exists, "a row to the whole page")
    XCTAssertFalse(app.buttons["v2-part-elsewhere"].exists, "a part left to v1's page")
  }

  /// A long part folds between its pieces: its first paragraphs whole, then the next one's first lines with "thêm" at the
  /// end of the last, and the rest not there to read or touch until "thêm" opens it in place. A part of one long paragraph
  /// shows its opening the same way, and a link in it works.
  func testALongPartFoldsBetweenItsPiecesAndWhatShowsWorks() {
    let app = openNeon("-long-part")
    func text(_ s: String) -> XCUIElement { app.staticTexts.matching(NSPredicate(format: "label CONTAINS %@", s)).firstMatch }
    reveal(app, app.staticTexts["Cho ăn gì?"])
    XCTAssertTrue(text("Thức ăn viên nhỏ").exists, "the part's opening isn't there")
    XCTAssertFalse(text("Đoạn cuối về cho ăn").exists, "a paragraph folded away is still there to read")
    let folded = folds(app).firstMatch
    reveal(app, folded)
    guard let more = moreOnItsLastLine(app, folded) else { return XCTFail("no thêm at the end of the folded text's last line") }
    more.tap()
    XCTAssertTrue(text("Đoạn cuối về cho ăn").waitForExistence(timeout: 3), "thêm didn't open the part")
    // The long paragraph: its first lines, and the link in them.
    let mate = app.links["cá ngựa vằn"]
    reveal(app, mate)
    let breeding = folds(app).allElementsBoundByIndex
      .first { $0.staticTexts.firstMatch.label.contains("Muốn cho đẻ") }
    XCTAssertNotNil(breeding.flatMap { moreOnItsLastLine(app, $0) }, "the long paragraph isn't folded")
    mate.tap()
    XCTAssertTrue(app.staticTexts["Cá ngựa vằn"].waitForExistence(timeout: 5), "a link in a folded part's first lines doesn't work")
  }

  /// The navigator's title on the brightest photo: its word and chevron stand on its own dark capsule at 3:1 at least, the
  /// chevron in white, not the tint. And it has the room a section's name needs: cut with room to spare, it read "Nuôi chung với co…".
  func testTheNavigatorsTitleReadsOnAWhitePhotoAndHasRoomForASectionsName() {
    let app = ownersNeon("-long-part", "-fixed-pictures", "-white-pictures")
    let title = app.descendants(matching: .any)["page-navigator-title"].firstMatch
    XCTAssertTrue(title.waitForExistence(timeout: 5), "no title")
    XCTAssertTrue(app.buttons["page-more"].exists, "the title crowds the ⋯ into iOS's own")
    Thread.sleep(forTimeInterval: 1)
    func linear(_ c: Int) -> Double { let v = Double(c) / 255; return v <= 0.03928 ? v / 12.92 : pow((v + 0.055) / 1.055, 2.4) }
    func tinted(_ c: (Int, Int, Int)) -> Bool { max(c.0, c.1, c.2) - min(c.0, c.1, c.2) > 40 }
    let box = title.frame
    guard let top = pixels(app) else { return XCTFail("no pixels") }
    // The capsule's ground before the word, over the white photo; the lightest of it is the worst case.
    var lightest = 0.0
    for y in stride(from: box.midY - 6, to: box.midY + 6, by: 1) {
      let c = top(box.minX + 5, y)
      lightest = max(lightest, 0.2126 * linear(c.0) + 0.7152 * linear(c.1) + 0.0722 * linear(c.2))
    }
    let contrast = 1.05 / (lightest + 0.05)
    XCTAssertGreaterThanOrEqual(contrast, 3, "the title's white on the brightest photo is \(contrast):1")
    // The chevron's in white on the photo: nothing tinted in the title.
    let onPhoto = stride(from: box.minY, to: box.maxY, by: 1).contains { y in
      stride(from: box.minX, to: box.minX + 90, by: 0.5).contains { tinted(top($0, y)) }
    }
    XCTAssertFalse(onPhoto, "the chevron is tinted on the photo")
    // A section's name, whole: the chevron after all its words, in the room before the bookmark.
    title.tap()
    let row = app.buttons.matching(NSPredicate(format: "label == %@", "Nuôi chung với con gì?")).firstMatch
    XCTAssertTrue(row.waitForExistence(timeout: 5), "no row for the section")
    row.tap()
    let there = expectation(for: NSPredicate(format: "label CONTAINS %@", "Nuôi chung với con gì?"), evaluatedWith: title)
    XCTAssertEqual(XCTWaiter.wait(for: [there], timeout: 5), .completed, "the title doesn't name the section")
    Thread.sleep(forTimeInterval: 1)
    guard let read = pixels(app) else { return XCTFail("no pixels") }
    let needed = ("Nuôi chung với con gì?" as NSString).size(withAttributes: [.font: UIFont.systemFont(ofSize: 15, weight: .semibold)]).width
    let end = title.frame
    let chevron = stride(from: end.minX + 200, to: end.minX, by: -0.5).first { x in
      stride(from: end.minY, to: end.maxY, by: 1).contains { tinted(read(x, $0)) }
    }
    XCTAssertGreaterThanOrEqual((chevron ?? 0) - end.minX, ceil(needed) + 4 + 6, "the section's name is cut with room to spare")
    XCTAssertTrue(app.buttons["page-more"].exists, "a section's name crowds the ⋯ into iOS's own")
    XCTAssertLessThanOrEqual(title.frame.maxX, app.buttons["page-more"].frame.minX, "the title runs under the ⋯")
  }

  /// The screen's colour at a point of the app's, each read from one screenshot.
  private func pixels(_ app: XCUIApplication) -> ((CGFloat, CGFloat) -> (Int, Int, Int))? {
    guard let cg = XCUIScreen.main.screenshot().image.cgImage,
          let ctx = CGContext(data: nil, width: cg.width, height: cg.height, bitsPerComponent: 8, bytesPerRow: cg.width * 4,
                              space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue),
          let bytes = ctx.data?.assumingMemoryBound(to: UInt8.self) else { return nil }
    ctx.draw(cg, in: CGRect(x: 0, y: 0, width: cg.width, height: cg.height))
    let scale = CGFloat(cg.width) / app.frame.width
    return { x, y in
      withExtendedLifetime(ctx) {
        let p = (Int(y * scale) * cg.width + Int(x * scale)) * 4
        return (Int(bytes[p]), Int(bytes[p + 1]), Int(bytes[p + 2]))
      }
    }
  }

  /// A page that got shorter since its copy on the phone: opened twice in one run, the kept copy then the site's. The folds
  /// worked out for the first were places in its parts' pieces, and on the second the app crashed past the end of them.
  func testAPageThatGotShorterOpensAgainInTheSameRun() {
    func opened(_ more: String...) -> XCUIApplication {
      let app = XCUIApplication()
      app.launchArguments = ["-AppleLanguages", "(vi)", "-AppleLocale", "vi_VN", "-fixed-handbook", "-reset-defaults", "-v2", "YES", "-keep-pages"] + more
      app.launchForFlow()
      XCTAssertTrue(app.buttons["v2-fish-of-the-day"].waitForExistence(timeout: 10), "no fish of the day on Hôm nay")
      return app
    }
    let neon = URL(string: "aquatome://open?url=" + "https://aquatome.com/ca/ca-neon/".addingPercentEncoding(withAllowedCharacters: .alphanumerics)!)!
    func open(_ app: XCUIApplication) {
      follow(app, neon)
      XCTAssertTrue(app.descendants(matching: .any)["v2-species"].waitForExistence(timeout: 5), "the fish's page didn't open")
      Thread.sleep(forTimeInterval: 1)
    }
    let long = opened("-long-part")
    open(long)
    long.terminate()
    let app = opened()
    open(app)
    app.leavePage()
    open(app)
    XCTAssertEqual(app.state, .runningForeground, "the app crashed on the page's newer copy")
    reveal(app, app.staticTexts["Cho ăn gì?"])
  }

  /// A fold never stops on a line leading into what it hides ("…, gồm:"): the text before it ends in "thêm", and the line
  /// and its list come when it opens.
  func testAFoldDoesntStopOnALineLeadingIntoWhatItHides() {
    let app = openNeon("-long-part")
    func text(_ s: String) -> XCUIElement { app.staticTexts.matching(NSPredicate(format: "label CONTAINS %@", s)).firstMatch }
    reveal(app, app.staticTexts["Cần thiết bị gì?"])
    let before = folds(app).allElementsBoundByIndex.first { $0.staticTexts.firstMatch.label.contains("Bể nhỏ cho cá neon") }
    XCTAssertNotNil(before.flatMap { moreOnItsLastLine(app, $0) }, "the text before the lead-in doesn't end in thêm")
    XCTAssertFalse(text("gồm:").exists, "the fold stopped on a line leading into what it hides")
    openFold(app, of: text("Bể nhỏ cho cá neon"))
    XCTAssertTrue(text("gồm:").waitForExistence(timeout: 3), "thêm didn't open the part")
  }

  /// A fold ends as the App Store's description ends (the owner, 10 Nov: "the more on appstore looks very nicer than us"),
  /// dark and light: its last line runs to the column's edge and is cut there, no "…"; its words fade out over 1.75 em
  /// before "thêm", which stands on that line at the column's right edge, 20 points in.
  func testAFoldEndsAsTheAppStoresDescription() {
    for dark in [false, true] {
      let app = dark ? openNeon("-long-part", "-dark") : openNeon("-long-part")
      reveal(app, app.staticTexts["Cho ăn gì?"])
      let folded = folds(app).firstMatch
      reveal(app, folded)
      // Up the screen, its last line clear of the fade over the tab bar: where a reveal stops, it can be in it.
      bring(app, folded, to: 200)
      let look = dark ? "dark" : "light"
      XCTAssertFalse(folded.staticTexts.firstMatch.label.contains("…"), "a fold ends in '…', \(look)")
      guard let more = moreOnItsLastLine(app, folded) else { XCTFail("no thêm at the end of the last line, \(look)"); continue }
      // The words, at the body's 17 points (size L): "thêm" starts 12 points inside its button, which is 44 tall.
      let em: CGFloat = 17, word = more.frame.minX + 12
      let line = CGRect(x: 0, y: folded.frame.maxY - 22, width: app.frame.width, height: 22)
      guard let shot = XCUIScreen.main.screenshot().image.cgImage else { XCTFail("no screenshot"); continue }
      let start = ink(shot, app, CGRect(x: 20, y: line.minY, width: em * 1.75, height: line.height))
      let end = ink(shot, app, CGRect(x: word - em * 1.75, y: line.minY, width: em * 1.75, height: line.height))
      XCTAssertGreaterThan(start, 0.01, "no words at the last line's start, \(look)")
      XCTAssertLessThan(end, start * 0.3, "the words don't fade out before thêm, \(look): \(end) against \(start)")
      // The line runs on to where the fade starts (1.75 em and half an em before the word), not ending short of it.
      let edge = ink(shot, app, CGRect(x: word - em * 4.25, y: line.minY, width: em * 2, height: line.height))
      XCTAssertGreaterThan(edge, start * 0.3, "the last line stops short of the fade, \(look): \(edge) against \(start)")
      if !dark {
        // A tap on its words, away from "thêm", opens it, as the App Store's does.
        let before = folds(app).count
        folded.coordinate(withNormalizedOffset: CGVector(dx: 0.25, dy: 0.3)).tap()
        XCTAssertLessThan(folds(app).count, before, "a tap on the folded words didn't open the part")
      }
      app.terminate()
    }
  }

  /// The viewer counts the photos its note counts: opened from the photos under the top, where the top photo is the first
  /// of the gallery's, its "2/3" is the gallery's (the owner, 10 Nov: "1/8", then "9 ảnh").
  func testTheViewerCountsTheGalleryItsNoteCounts() {
    let app = openNeon("-lead-in-gallery")
    let row = app.descendants(matching: .any)["v2-photos-row"].firstMatch
    reveal(app, row)
    row.buttons.firstMatch.tap()
    app.showViewerWords()
    let counter = app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH %@", "2/3 · 3 ảnh")).firstMatch
    XCTAssertTrue(counter.waitForExistence(timeout: 5),
                  "the viewer doesn't count the gallery: \(app.staticTexts.matching(NSPredicate(format: "label CONTAINS %@", " ảnh")).firstMatch.label)")
  }

  /// A list's lines stand apart, a long one wrapping under its own words: as one text, it ran on under its bullet.
  func testAListsLinesWrapUnderTheirOwnWords() {
    let app = openNeon("-long-part")
    func text(_ s: String) -> XCUIElement { app.staticTexts.matching(NSPredicate(format: "label CONTAINS %@", s)).firstMatch }
    reveal(app, app.staticTexts["Cần thiết bị gì?"])
    openFold(app, of: text("Bể nhỏ cho cá neon"))
    let line = text("Sưởi có điều nhiệt")
    XCTAssertTrue(line.waitForExistence(timeout: 3), "the list didn't open")
    reveal(app, line)
    XCTAssertEqual(line.label, "Sưởi có điều nhiệt nếu phòng xuống dưới 22°C vào mùa lạnh.", "the list's lines are one text")
    XCTAssertGreaterThan(line.frame.minX, text("gồm:").frame.minX + 8, "a list's line isn't set in from its mark")
  }

  /// The sources' figures, compared, show whole: folded, the figure they disagree on was the one cut. A chip to a part a
  /// reader comes back for scrolls there, its heading just under the bar.
  func testTheSourcesShowWholeAndAChipGoesToItsPart() {
    let app = openNeon()
    let chips = app.descendants(matching: .any)["v2-jumps"]
    reveal(app, chips)
    chips.buttons["Sinh sản"].tap()
    let breeding = app.staticTexts["Sinh sản ra sao?"]
    XCTAssertTrue(breeding.waitForExistence(timeout: 5) && breeding.isHittable, "the chip didn't go to its part")
    // Under the bar, not behind it: at the screen's top, as a jump put it, the bar hid the heading.
    XCTAssertGreaterThan(breeding.frame.minY, app.pageBack.frame.maxY, "the part's heading behind the bar")
    reveal(app, app.staticTexts["Nguồn và độ tin cậy"])
    XCTAssertFalse(app.buttons["v2-more"].exists || app.links["thêm"].exists, "the sources' figures are folded")
  }

  /// The way round a long page (PageNavigator), the owner's alone for now: a reader's bar is as it was, no title in it.
  func testAReaderHasNoNavigatorOnV2sPage() {
    let app = openNeon("-long-part")
    app.swipeUp()
    XCTAssertFalse(app.descendants(matching: .any)["page-navigator-title"].exists, "a title for a reader")
  }

  /// The owner's bar names the page's parts, with no choosing it first: "Mục lục" beside the back button, its list dropped
  /// from under the bar and closed by a tap outside it, and a folded part chosen from it landed on, under the bar and open.
  func testTheOwnerGoesToAPartFromTheNavigatorsListOnV2sPage() {
    let app = ownersNeon("-long-part")
    let title = app.descendants(matching: .any)["page-navigator-title"].firstMatch
    XCTAssertTrue(title.waitForExistence(timeout: 5), "no title for the owner")
    XCTAssertEqual(title.label, "Mục lục")
    XCTAssertGreaterThan(title.frame.width, 100, "the title cut to nothing in the bar")
    XCTAssertLessThan(title.frame.minX - app.pageBack.frame.maxX, 24, "the title isn't beside the back button")
    XCTAssertFalse(app.buttons["page-actions"].exists, "a ⋯ to choose it")
    XCTAssertTrue(app.buttons["page-more"].exists, "the title crowds the ⋯ into iOS's own")
    XCTAssertFalse(app.descendants(matching: .any)["v2-jumps"].exists, "the chips for whoever has the navigator")
    let parts = app.buttons.matching(identifier: "page-navigator-part")
    title.tap()
    XCTAssertTrue(parts.firstMatch.waitForExistence(timeout: 5), "no list of parts")
    XCTAssertGreaterThan(parts.firstMatch.frame.minY, app.pageBack.frame.maxY, "the list isn't under the bar")
    // Outside it: the page dimmed at the screen's right, 40 points wide.
    app.coordinate(withNormalizedOffset: CGVector(dx: 0.98, dy: 0.5)).tap()
    wait(for: [expectation(for: NSPredicate(format: "exists == false"), evaluatedWith: parts.firstMatch)], timeout: 5)
    title.tap()
    let part = parts.matching(NSPredicate(format: "label == 'Cho ăn gì?'")).firstMatch
    XCTAssertTrue(part.waitForExistence(timeout: 5), "no part for feeding among \(parts.count)")
    part.tap()
    wait(for: [expectation(for: NSPredicate(format: "label == 'Mục lục, đang ở Cho ăn gì?'"), evaluatedWith: title)], timeout: 5)
    // The page's heading, not the bar's title naming it.
    let heading = app.scrollViews.staticTexts["Cho ăn gì?"].firstMatch
    wait(for: [expectation(for: NSPredicate(format: "isHittable == true"), evaluatedWith: heading)], timeout: 5)
    XCTAssertGreaterThan(heading.frame.minY, app.pageBack.frame.maxY, "the part's heading behind the bar")
    XCTAssertTrue(app.staticTexts.matching(NSPredicate(format: "label CONTAINS 'Đoạn cuối về cho ăn'")).firstMatch.exists,
                  "the part chosen is still folded")
    // The tank-mates are one row, named for the section on them: it comes to rest at the section, their rows follow its
    // text, and the title names it over both.
    title.tap()
    let mates = parts.matching(NSPredicate(format: "label BEGINSWITH 'Nuôi chung'"))
    XCTAssertTrue(mates.firstMatch.waitForExistence(timeout: 5), "no row for the tank-mates")
    XCTAssertEqual(mates.count, 1, "the tank-mates on more than one row")
    XCTAssertEqual(mates.firstMatch.label, "Nuôi chung với con gì?")
    mates.firstMatch.tap()
    let named = NSPredicate(format: "label == 'Mục lục, đang ở Nuôi chung với con gì?'")
    wait(for: [expectation(for: named, evaluatedWith: title)], timeout: 5)
    let section = app.scrollViews.staticTexts["Nuôi chung với con gì?"].firstMatch
    wait(for: [expectation(for: NSPredicate(format: "isHittable == true"), evaluatedWith: section)], timeout: 5)
    XCTAssertGreaterThan(section.frame.minY, app.pageBack.frame.maxY, "the section's heading behind the bar")
    let rows = app.scrollViews.staticTexts["Nuôi chung"].firstMatch
    XCTAssertTrue(rows.waitForExistence(timeout: 5), "no tank-mates under the section")
    XCTAssertGreaterThan(rows.frame.minY, section.frame.maxY, "the tank-mates aren't after the section's text")
    bring(app, rows, to: 100)
    wait(for: [expectation(for: named, evaluatedWith: title)], timeout: 5)
    // A long part's name in the title: cut short, the bar's buttons still its own.
    title.tap()
    parts.matching(NSPredicate(format: "label BEGINSWITH 'Các dòng và cá lai'")).firstMatch.tap()
    wait(for: [expectation(for: NSPredicate(format: "label CONTAINS 'Các dòng và cá lai'"), evaluatedWith: title)], timeout: 5)
    XCTAssertTrue(app.buttons["page-more"].exists, "a long part's name crowds the ⋯ into iOS's own")
    XCTAssertTrue(app.pageBack.exists, "a long part's name crowds the back button into iOS's own ⋯")
  }

  /// The bar holds back, Mục lục and one ⋯, at the top and scrolled (the owner, 11 Nov: "2B", and "Save and share: go with
  /// your recommendation"): no save or share button of its own, and once scrolled, Mục lục on one line, the part being
  /// read, the fish's name gone from over it. The ⋯ holds save, then share; a save from it lists the page under Tìm's
  /// saved pages, and it says "Bỏ lưu" after. Before: both were the bar's buttons.
  func testTheBarHoldsBackMucLucAndOneMoreAtTheTopAndScrolled() {
    let app = ownersNeon(animated: true, "-long-part")
    let title = app.descendants(matching: .any)["page-navigator-title"].firstMatch
    XCTAssertTrue(title.waitForExistence(timeout: 5), "no title for the owner")
    XCTAssertTrue(app.pageBack.exists && app.buttons["page-more"].exists, "not back and ⋯ at the top")
    XCTAssertFalse(app.buttons["save-for-later"].exists, "a save button outside the ⋯ at the top")
    XCTAssertFalse(app.buttons["Chia sẻ"].exists, "a share button outside the ⋯ at the top")
    title.tap()
    let part = app.buttons.matching(identifier: "page-navigator-part").matching(NSPredicate(format: "label == 'Cho ăn gì?'")).firstMatch
    XCTAssertTrue(part.waitForExistence(timeout: 5), "no part for feeding")
    part.tap()
    wait(for: [expectation(for: NSPredicate(format: "label BEGINSWITH 'Mục lục, đang ở'"), evaluatedWith: title)], timeout: 5)
    let more = app.buttons["page-more"]
    XCTAssertTrue(app.pageBack.exists, "no back button")
    XCTAssertTrue(more.exists, "no ⋯")
    XCTAssertFalse(app.buttons["save-for-later"].exists, "a save button outside the ⋯")
    XCTAssertFalse(app.buttons["Chia sẻ"].exists, "a share button outside the ⋯")
    XCTAssertLessThanOrEqual(title.frame.maxX, more.frame.minX, "the title runs under the ⋯")
    // One line of words in the title, not the name over the part: its ink no taller than a line of 15 points.
    Thread.sleep(forTimeInterval: 0.5)
    guard let shot = pixels(app) else { return XCTFail("no pixels") }
    let f = title.frame, ground = shot(f.maxX - 4, f.midY)
    func far(_ a: (Int, Int, Int), _ b: (Int, Int, Int)) -> Bool { abs(a.0 - b.0) + abs(a.1 - b.1) + abs(a.2 - b.2) > 150 }
    let inked = stride(from: f.minY, to: f.maxY, by: 1).filter { y in stride(from: f.minX, to: f.minX + 120, by: 1).contains { far(shot($0, y), ground) } }
    XCTAssertLessThan((inked.max() ?? 0) - (inked.min() ?? 0), 22, "the title is more than one line: the name over the part")
    // The ⋯: save, then share.
    more.tap()
    let save = app.buttons["Lưu để đọc sau"], share = app.buttons["Chia sẻ"]
    XCTAssertTrue(save.waitForExistence(timeout: 3), "no save in the ⋯")
    XCTAssertTrue(share.exists, "no share in the ⋯")
    XCTAssertLessThan(save.frame.minY, share.frame.minY, "share before save in the ⋯")
    save.tap()
    XCTAssertTrue(save.waitForNonExistence(timeout: 3), "the ⋯ stayed open")
    more.tap()
    let saved = app.buttons["Bỏ lưu"]
    XCTAssertTrue(saved.waitForExistence(timeout: 3), "the ⋯ doesn't say it's saved")
    app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.9)).tap()
    XCTAssertTrue(saved.waitForNonExistence(timeout: 3), "the ⋯ didn't close")
    app.tabBars.buttons["Tìm kiếm"].tap()
    let list = app.descendants(matching: .any)["all-saved"].firstMatch
    XCTAssertTrue(list.waitForExistence(timeout: 5) || app.scrolledDown(to: list).exists, "the page isn't listed as saved")
    XCTAssertTrue(list.label.contains("1"), list.label)
  }

  /// The owner's report of 15 Nov (build 379, iOS 27.2): on a fish page opened from Tìm, the summary ran under the glass tab
  /// bar and read through it. Drag each tab until its words reach the bar and check that the words under it do not read.
  /// Hôm nay is tested in the feed because its posts have no tab bar.
  @MainActor func testNoPagesWordsReadUnderTheTabBarFromAnyTab() throws { try noPagesWordsReadUnderTheTabBar() }

  /// The same at the largest text, where letters outlast iOS's hard edge (Design, 15 Nov): there the fade.
  @MainActor func testNoPagesWordsReadUnderTheTabBarAtTheLargestText() throws {
    try noPagesWordsReadUnderTheTabBar("-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL")
  }

  @MainActor private func noPagesWordsReadUnderTheTabBar(_ more: String...) throws {
    // The editors' day with its story (`-plan`, `-today`) for the post; the neon's long part, words enough to reach the bar.
    let app = launch("-v2", "YES", "-plan", "-today", "2026-11-13", "-long-part", "-seed-tanks", "many")
    app.launchArguments += more
    app.launchForFlow()
    XCTAssertTrue(app.buttons["v2-fish-of-the-day"].waitForExistence(timeout: 10), "no fish of the day on Hôm nay")
    _ = try bottomTabBar(in: app)
    XCTAssertTrue(app.tabBars.buttons["Hôm nay"].waitForExistence(timeout: 10), "no Hôm nay")
    // Every page measured before any fails, so one run says them all.
    var read: [String] = [], none: [String] = []
    for (screen, open) in pagesFromEachTab(app) {
      open()
      let bar = try bottomTabBar(in: app)
      let noticeTop = app.wordsReachTheTabBar(screen, bar: bar)
      let coveredByNotice = noticeTop != nil
      var sample = app.wordsUnderTheTabBar(screen, bar: bar, noticeTop: noticeTop)
      // A short drag can move only the scroll indicator. Require motion in the next sample as well.
      if sample.above < 400, sample.under == 0, !coveredByNotice || sample.page < 2000 {
        sample = app.wordsUnderTheTabBar(screen, bar: bar, noticeTop: noticeTop, drag: 120)
      }
      let (under, above, page) = sample
      print("words under the tab bar, \(screen): \(under) sharp under the bar, \(above) above it, \(page) higher up")
      // A fixed light notice can cover the foot. Require motion elsewhere on the screen when it does.
      if above < 400, !coveredByNotice || page < 2000 { none.append(screen) } else if under * 5 > max(above, 400) {
        read.append("\(screen) (\(under) under the bar, \(above) above)")
      }
    }
    XCTAssertTrue(none.isEmpty, "no words moved above the bar to measure against: " + none.joined(separator: "; "))
    XCTAssertTrue(read.isEmpty, "words read under the tab bar: " + read.joined(separator: "; "))
  }

  /// The measurements under the tab bar only describe layouts that place it at the foot of the screen.
  @MainActor private func bottomTabBar(in app: XCUIApplication) throws -> CGRect {
    let tabBar = app.tabBars.firstMatch, appFrame = app.frame
    let bar = tabBar.exists ? tabBar.frame : .null
    // The iPad's regular-width navigation can expose no TabBar element at all.
    let iPadWithoutBottomBar = bar.isEmpty && UIDevice.current.userInterfaceIdiom == .pad
    let topBar = !bar.isEmpty && bar.midY < appFrame.midY
    try XCTSkipIf(iPadWithoutBottomBar || topBar, "This check measures the bottom tab bar.")
    return try XCTUnwrap(bar.isEmpty ? nil : bar, "no bottom tab bar")
  }

  /// The tab bar as the App Store's for every reader, not the owner alone (the owner, 14 Nov: "make it default"): Hôm
  /// nay's cards run on under the bar, so what's under it and around it moves as the page scrolls, where the fade left
  /// one still ground; and the bar's own tap is still the bar's. Not on iOS 26, where the page fades out above the bar
  /// (Design, 20 Nov): there nothing of it is under the glass.
  @MainActor func testThePageShowsUnderTheTabBarForEveryReader() throws {
    // Hôm nay, the app's first screen: its cards are filled with strong colours, photo or none, from the top to under
    // the bar on every phone. Khám phá's rows are white and its cards pale, which change the bar's place little under any
    // glass: the owner's trial check, on them, read 0.14% on iOS 27.2 (#1502, 19 Nov), the owner's iOS, where it couldn't
    // tell glass from none, and on this change 0.0 under the bar with 6.6% above it on main (27.2, 20 Nov).
    let app = launch("-v2", "YES", "-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryL")
    app.launchForFlow()
    let card = app.buttons["v2-fish-of-the-day"]
    XCTAssertTrue(card.waitForExistence(timeout: 10), "no Hôm nay")
    // The page dragged up, from its top, so its cards pass under the bar: the share of the bar's place, glass and all,
    // that changed. The bar's own words stay where they are; only the page under it moves.
    let bar = try bottomTabBar(in: app), appFrame = app.frame, top = card.frame.minY
    let before = Pixels(XCUIScreen.main.screenshot())
    let from = app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.6))
    from.press(forDuration: 0.05, thenDragTo: from.withOffset(CGVector(dx: 0, dy: -200)), withVelocity: .slow, thenHoldForDuration: 0.5)
    Thread.sleep(forTimeInterval: 0.5)
    XCTAssertLessThan(card.frame.minY, top - 100, "the drag didn't scroll Hôm nay: \(top) then \(card.frame.minY)")
    let shot = XCUIScreen.main.screenshot(), after = Pixels(shot)
    let bounds = before.bounds.intersection(after.bounds)
    func moved(_ from: CGFloat, _ to: CGFloat, across xs: (CGFloat, CGFloat)? = nil) -> Double {
      let left = max((xs?.0 ?? appFrame.minX) + 6, bounds.minX)
      let right = min((xs?.1 ?? appFrame.maxX) - 6, bounds.maxX)
      let top = max(from, bounds.minY), bottom = min(to, bounds.maxY)
      guard left < right, top < bottom else {
        XCTFail("no screenshot pixels in the tab bar measurement")
        return 0
      }
      let spots = stride(from: left, to: right, by: 6).flatMap { x in stride(from: top, to: bottom, by: 4).map { (x, $0) } }
      return Double(spots.filter { before.at($0.0, $0.1).distance(to: after.at($0.0, $0.1)) > 30 }.count) / Double(spots.count)
    }
    // The bar's own place, its buttons' frames together: beside and below it the page shows whatever the bar is. And the
    // yardstick, a band above it and above any fade, where the page shows with the glass or without: there the colours
    // passing at the bar's height show, so a reading under the bar of none means none came through, not that nothing
    // passed.
    let pill = app.tabBarsOwnPlace
    // On iOS 26 the whole bar, the strip below its buttons to the screen's foot too, where 26's soft edge left a photo
    // credit sharp: with the fade nothing there moves. On 27 the glass alone.
    let under = softEdgeHolds ? moved(pill.minY + 4, pill.maxY - 4, across: (pill.minX, pill.maxX)) : moved(bar.minY + 4, bar.maxY - 2)
    let passing = moved(bar.minY - 140, bar.minY - 40)
    // Seen on a pass too, in the result's activities.
    XCTContext.runActivity(named: "GLASS moved: \(under) under the bar, \(passing) above it") { activity in
      let a = XCTAttachment(screenshot: shot)
      a.name = "glass-after"
      activity.add(a)
    }
    XCTAssertGreaterThan(passing, 0.1, "too little of the page passed at the bar's height to read the bar by: \(passing) above it")
    if softEdgeHolds {
      XCTAssertGreaterThan(under, 0.01, "nothing of the page under the tab bar: \(under) of the bar's place moved, \(passing) above it")
    } else {
      // iOS 26: the page fades out above the bar, and nothing of it is under the glass.
      XCTAssertLessThan(under, 0.01, "the page shows under the tab bar on iOS 26: \(under) of the bar's place moved, \(passing) above it")
    }
    app.tabBars.buttons["Khám phá"].tap()
    XCTAssertTrue(app.descendants(matching: .any)["v2-browse"].waitForExistence(timeout: 5), "the bar's tap didn't open Khám phá")
  }

  /// Hôm nay's feed, then a screen pushed from each other tab.
  private func pagesFromEachTab(_ app: XCUIApplication) -> [(String, () -> Void)] {
    func shows(_ id: String, _ screen: String) { XCTAssertTrue(app.descendants(matching: .any)[id].waitForExistence(timeout: 10), "\(screen) didn't open") }
    return [
      ("the Hôm nay feed", { app.openTab("Hôm nay") }),
      ("a fish from Khám phá", { _ = self.openForSwipe(.fishFromKhamPha, app) }),
      ("a tank", {
        app.openTab("Bể của tôi")
        app.buttons["tank"].firstMatch.tap()
        XCTAssertTrue(app.navigationBars["Bể đông"].waitForExistence(timeout: 5), "the tank didn't open")
      }),
      ("a light", {
        app.openTab("Đèn")
        app.buttons["scan"].tap()
        let light = app.buttons["light"].firstMatch
        XCTAssertTrue(light.waitForExistence(timeout: 20), "no light found")
        light.tap()
        shows("notice", "a light")
      }),
      ("a fish from Tìm", {
        app.openTab("Tìm kiếm")
        let field = app.searchFields.firstMatch
        XCTAssertTrue(field.waitForExistence(timeout: 5), "no search field")
        field.tap()
        field.typeText("ca neon")
        let row = app.descendants(matching: .any).matching(identifier: "item").matching(NSPredicate(format: "label BEGINSWITH %@", "Cá neon")).firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 5), "no Cá neon in Tìm")
        row.tap()
        shows("v2-species", "a fish from Tìm")
      }),
    ]
  }

  /// A page's photos all open as their grid (PhotoGrid) three ways: the banner, "N ảnh" in its corner, tapped anywhere;
  /// the carousel's last tile; and the title list's "Ảnh" with its count, which leaves the page where it was.
  func testAPagesPhotosOpenTheirGridFromTheBannerTheRowAndTheTitle() {
    let app = ownersNeon("-long-part", "-large-gallery", "-fixed-pictures")
    let grid = app.staticTexts["28 ảnh"], back = { app.navigationBars.buttons.element(boundBy: 0).tap() }
    let banner = app.buttons["v2-lead-photo-grid"]
    XCTAssertTrue(banner.waitForExistence(timeout: 5), "the banner isn't a way in")
    XCTAssertTrue(banner.label.hasSuffix("Xem tất cả 28 ảnh"), banner.label)
    // Its far corner, not only where the count is.
    banner.coordinate(withNormalizedOffset: CGVector(dx: 0.1, dy: 0.4)).tap()
    XCTAssertTrue(grid.waitForExistence(timeout: 5), "the banner didn't open the grid")
    XCTAssertTrue(app.buttons["grid-photo-1"].exists, "no photos in the grid")
    back()
    // The carousel's last tile, after the photos the page's row shows and not every photo. Up the screen first: at its
    // foot a drag lands on the tab bar.
    let first = app.buttons["Đàn cá neon trong bể"], all = app.buttons["v2-gallery-all"]
    reveal(app, first)
    bring(app, first, to: 300)
    let y = first.frame.midY / app.frame.height
    // By its place: a tile built off the screen has no point to tap, and asking whether it's hittable fails the test.
    func inView() -> Bool { all.exists && app.frame.contains(CGPoint(x: all.frame.midX, y: all.frame.midY)) }
    repeatUntil(inView(), times: 6) {
      app.coordinate(withNormalizedOffset: CGVector(dx: 0.85, dy: y)).press(forDuration: 0.05,
        thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.15, dy: y)), withVelocity: .fast, thenHoldForDuration: 0.1)
    }
    XCTAssertTrue(inView(), "no last tile to all the photos")
    XCTAssertFalse(app.buttons["Cá neon bơi"].exists, "a photo the row doesn't show, on the carousel")
    all.tap()
    XCTAssertTrue(grid.waitForExistence(timeout: 5), "the last tile didn't open the grid")
    back()
    // The title's list: "Ảnh" first, with how many, to the grid.
    let title = app.descendants(matching: .any)["page-navigator-title"].firstMatch
    title.tap()
    let photos = app.buttons.matching(identifier: "page-navigator-part").firstMatch
    XCTAssertTrue(photos.waitForExistence(timeout: 5), "no list")
    XCTAssertTrue(photos.label.hasPrefix("Ảnh") && photos.label.contains("28"), "not the photos first, with their count: \(photos.label)")
    let before = all.frame.minY
    photos.tap()
    XCTAssertTrue(grid.waitForExistence(timeout: 5), "the list's Ảnh didn't open the grid")
    back()
    XCTAssertEqual(all.frame.minY, before, accuracy: 2, "the page moved for its photos")
  }

  /// A plant's page has its care in its card as a fish's has its figures: how hard, its light, its CO₂, how fast it grows.
  func testAPlantsPageHasItsCareInItsCard() {
    let app = XCUIApplication()
    app.launchArguments = ["-AppleLanguages", "(vi)", "-AppleLocale", "vi_VN", "-fixed-handbook", "-reset-defaults", "-v2", "YES"]
    app.launchForFlow()
    XCTAssertTrue(app.buttons["v2-fish-of-the-day"].waitForExistence(timeout: 10), "no fish of the day on Hôm nay")
    follow(app, URL(string: "aquatome://open?url=" + "https://aquatome.com/cay/rotala-do/".addingPercentEncoding(withAllowedCharacters: .alphanumerics)!)!)
    XCTAssertTrue(app.descendants(matching: .any)["v2-species"].waitForExistence(timeout: 5), "the plant's page isn't v2's")
    for label in ["Ánh sáng", "Tốc độ mọc"] {
      XCTAssertTrue(app.staticTexts.matching(NSPredicate(format: "label CONTAINS[c] %@", label)).firstMatch.exists, "no \(label) in the plant's card")
    }
  }

  /// A part this build can't draw (a newer site's) offers v1's page there, never missing; v1's page opens from it.
  func testAPartV2CantDrawOffersTheWholePageThere() {
    let app = openNeon("-newer-part")
    let feeding = app.staticTexts["Cho ăn gì?"], elsewhere = app.buttons["v2-part-elsewhere"]
    reveal(app, feeding)
    reveal(app, elsewhere)
    XCTAssertGreaterThan(elsewhere.frame.minY, feeding.frame.minY, "the offer isn't in its part")
    XCTAssertLessThan(elsewhere.frame.minY, app.staticTexts["Sinh sản ra sao?"].frame.minY, "the offer isn't in its part")
    elsewhere.tap()
    XCTAssertTrue(app.descendants(matching: .any)["native-page"].waitForExistence(timeout: 5), "v1's page didn't open")
    // At that part, not at its top, sixteen screens from it on a long page.
    let web = app.buttons["page-web"]
    XCTAssertTrue(web.waitForExistence(timeout: 5), "v1's page offers the part nowhere")
    let at = expectation(for: NSPredicate(format: "hittable == true"), evaluatedWith: web)
    XCTAssertEqual(XCTWaiter.wait(for: [at], timeout: 3), .completed, "v1's page didn't open at the part")
  }

  /// "Thêm vào bể" on v2's page: the fish put on the tank, and "Xem trong Bể của tôi →" opening that tank on its tab.
  func testAFishPutOnATankFromItsPageOpensTheTank() {
    let app = launch("-seed-tanks", "litres") // one tank, "Bể cũ", no fish
    app.launchForFlow()
    XCTAssertTrue(app.buttons["v2-fish-of-the-day"].waitForExistence(timeout: 10), "no fish of the day on Hôm nay")
    follow(app, URL(string: "aquatome://open?url=" + "https://aquatome.com/ca/ca-neon/".addingPercentEncoding(withAllowedCharacters: .alphanumerics)!)!)
    XCTAssertTrue(app.descendants(matching: .any)["v2-species"].waitForExistence(timeout: 5), "the fish's page didn't open")
    let add = app.buttons["v2-add"]
    XCTAssertTrue(add.waitForExistence(timeout: 5), "no Thêm vào bể on the page")
    add.tap()
    let count = app.textFields["put-count"]
    XCTAssertTrue(count.waitForExistence(timeout: 5))
    XCTAssertEqual(count.value as? String, "6", "not the school size")
    count.clearAndType("12")
    app.buttons["put-save"].tap()
    XCTAssertTrue(app.staticTexts["put-saved"].waitForExistence(timeout: 5), "no word of the save")
    XCTAssertEqual(app.staticTexts["put-saved"].label, "Đã lưu vào “Bể cũ”.")
    app.buttons["put-open"].tap()
    XCTAssertTrue(app.navigationBars["Bể cũ"].waitForExistence(timeout: 5), "Xem trong Bể của tôi didn't open the tank")
    XCTAssertTrue(app.tabBars.buttons["Bể của tôi"].isSelected, "the tank opened off its tab")
    let neons = app.descendants(matching: .any).matching(identifier: "life").matching(NSPredicate(format: "label CONTAINS %@", "Cá neon")).firstMatch
    XCTAssertTrue(neons.label.contains("× 12"), neons.label)
  }

  func testAFishsPageReportsHowFarItIsRead() {
    let app = launch("-site-telemetry", "-v2", "YES")
    app.launchForFlow()
    XCTAssertTrue(app.buttons["v2-fish-of-the-day"].waitForExistence(timeout: 10), "no fish of the day on Hôm nay")
    follow(app, URL(string: "aquatome://open?url=" + "https://aquatome.com/ca/ca-neon/".addingPercentEncoding(withAllowedCharacters: .alphanumerics)!)!)
    XCTAssertTrue(app.descendants(matching: .any)["v2-species"].waitForExistence(timeout: 5), "the fish's page didn't open")
    // To its foot: the whole page is a long one.
    for _ in 0..<10 { app.swipeUp() }
    // Sent when the app goes to the background.
    XCUIDevice.shared.press(.home)
    let states = [XCUIApplication.State.runningBackground, .runningBackgroundSuspended].map { NSNumber(value: $0.rawValue) }
    let gone = expectation(for: NSPredicate(format: "state IN %@", states), evaluatedWith: app)
    XCTAssertEqual(XCTWaiter.wait(for: [gone], timeout: 5), .completed, "the app didn't go to the background")
    app.activate()
    let received = app.descendants(matching: .any)["telemetry-received"].firstMatch
    let sent = expectation(for: NSPredicate(format: "label CONTAINS %@", #""depth":90,"path":"/vi/ca/ca-neon/","t":"scroll""#), evaluatedWith: received)
    XCTAssertEqual(XCTWaiter.wait(for: [sent], timeout: 10), .completed, "not sent: \(received.label)")
  }

  /// A fish's page whose text hasn't come (the site's page in its place) and is left unread isn't read to the end.
  func testAFishsPageOpenedAndLeftUnreadReportsNoDepthPastTheScreen() {
    let app = launch("-site-telemetry", "-pages-later", "-v2", "YES")
    app.launchForFlow()
    let card = app.buttons["v2-fish-of-the-day"]
    XCTAssertTrue(card.waitForExistence(timeout: 10), "no fish of the day on Hôm nay")
    card.tap()
    XCTAssertTrue(app.descendants(matching: .any)["page"].waitForExistence(timeout: 8), "its text came")
    XCUIDevice.shared.press(.home)
    let states = [XCUIApplication.State.runningBackground, .runningBackgroundSuspended].map { NSNumber(value: $0.rawValue) }
    let gone = expectation(for: NSPredicate(format: "state IN %@", states), evaluatedWith: app)
    XCTAssertEqual(XCTWaiter.wait(for: [gone], timeout: 5), .completed, "the app didn't go to the background")
    app.activate()
    let received = app.descendants(matching: .any)["telemetry-received"].firstMatch
    // Nothing sent is fine: the page wasn't read.
    if received.waitForExistence(timeout: 5) {
      XCTAssertFalse(received.label.contains(#""depth":"#), "read to the end before a word was read: \(received.label)")
    }
  }

  /// A fish's page the app can't draw (the index doesn't say it draws fish): the site's page, as v1 showed it, under v1's
  /// bar, not a line saying it didn't come (the v2 Lab, 15 Nov: the old look's switch goes on Thu 19, and this was only
  /// v1's). Before: "Không tải được trang. Kiểm tra kết nối mạng." and "Thử lại". Opened from Hôm nay: a link brings Khám
  /// phá in front, which reads the whole index first.
  func testAFishsPageTheAppCantDrawShowsTheSitesPage() {
    let app = launch("-pages-count", "1", "-v2", "YES")
    app.launchForFlow()
    let card = app.buttons["v2-fish-of-the-day"]
    XCTAssertTrue(card.waitForExistence(timeout: 10), "no fish of the day on Hôm nay")
    card.tap()
    XCTAssertTrue(app.descendants(matching: .any)["page"].waitForExistence(timeout: 8), "not the site's page")
    // A web view's first start can take a while on a slow runner.
    let standIn = app.webViews.staticTexts.matching(NSPredicate(format: "label BEGINSWITH %@", "/vi/ca/")).firstMatch
    XCTAssertTrue(standIn.waitForExistence(timeout: 15), "not the stand-in page")
    XCTAssertFalse(app.buttons["Thử lại"].exists, "“Thử lại” over the site's page")
    XCTAssertFalse(app.descendants(matching: .any)["v2-species"].exists, "v2's fish page behind it")

    app.leavePage()
    app.openTab("Tìm kiếm")
    let field = app.searchFields.firstMatch
    XCTAssertTrue(field.waitForExistence(timeout: 5), "no search field")
    field.tap()
    field.typeText("Rotala")
    let plant = app.descendants(matching: .any).matching(identifier: "item")
      .matching(NSPredicate(format: "label CONTAINS[c] %@", "Rotala")).firstMatch
    XCTAssertTrue(plant.waitForExistence(timeout: 8), "the plant is missing from Tìm")
    plant.tap()
    let plantWebPage = app.webViews.staticTexts["/vi/cay/rotala-do/"].firstMatch
    XCTAssertTrue(plantWebPage.waitForExistence(timeout: 15), "the plant didn't open the website")
    app.leavePage()
    XCTAssertTrue(plant.waitForExistence(timeout: 5), "Back didn't restore the search result")
  }

  func testAFishWhoseWebFallbackFailsIsNotInRecentReads() {
    let app = launch("-pages-count", "1", "-unavailable-web-page", "-v2", "YES")
    app.launchForFlow()
    let card = app.buttons["v2-fish-of-the-day"]
    XCTAssertTrue(card.waitForExistence(timeout: 10))
    card.tap()
    XCTAssertTrue(app.staticTexts["page-status"].waitForExistence(timeout: 10), "no failed web page")
    app.leavePage()
    app.openTab("Tìm kiếm")
    XCTAssertTrue(app.buttons["tool-fish-id"].waitForExistence(timeout: 8), "not on Tìm")
    XCTAssertFalse(app.descendants(matching: .any)["recent"].exists, "the failed page was counted as read")
  }

  /// What only v1's fish page had, on v2's (the v2 Lab, 15 Nov, before the old look's switch goes): whose text the page
  /// is above the care text, its update date in sources, and "Mở trong trình duyệt" in the ⋯ after "Chia sẻ".
  func testAFishsPageHasWhatOnlyV1sHad() {
    let app = openNeon()
    let card = app.descendants(matching: .any)["facts-card"].firstMatch
    XCTAssertTrue(card.waitForExistence(timeout: 5), "no figures")
    let credit = app.descendants(matching: .any)["v2-page-credit"].firstMatch
    reveal(app, credit)
    XCTAssertTrue(credit.label.hasPrefix("Dịch và tổng hợp từ Seriously Fish"), "not the page's credit: \(credit.label)")
    XCTAssertGreaterThan(credit.frame.minY, card.frame.maxY, "the credit isn't under the figures")
    let photos = app.descendants(matching: .any)["v2-photos-row"].firstMatch
    XCTAssertTrue(photos.exists, "no photo strip")
    XCTAssertGreaterThanOrEqual(credit.frame.minY, photos.frame.maxY, "the credit is in the photo area")
    let care = app.staticTexts["Tóm tắt nhanh"].firstMatch
    XCTAssertTrue(care.exists, "no care text")
    XCTAssertLessThanOrEqual(credit.frame.maxY, care.frame.minY, "the credit is after the care text")
    XCTAssertFalse(credit.label.contains("Cập nhật"), "the credit still includes the update date")
    // The trust card exposes one accessibility label for the figures’ sources. The lifespan belongs there.
    let trust = app.staticTexts.matching(NSPredicate(format: "label CONTAINS %@ AND label CONTAINS %@",
                                                     "Các nguồn ghi khác nhau", "Tuổi thọ")).firstMatch
    XCTAssertTrue(trust.waitForExistence(timeout: 5), "the lifespan is missing from the sources")
    let onCard = card.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", "Tuổi thọ")).firstMatch
    XCTAssertFalse(onCard.exists, "the lifespan is on the figures card")
    let screenshot = XCUIScreen.main.screenshot()
    let pixels = Pixels(screenshot)
    let frame = credit.frame
    let surface = pixels.at(frame.minX - 6, frame.midY)
    XCTAssertGreaterThanOrEqual(pixels.contrast(in: frame, against: surface), 4.5, "the text credit needs 4.5:1 contrast")
    let creditShot = XCTAttachment(screenshot: screenshot)
    creditShot.name = "shot-v2-fish-credit"
    creditShot.lifetime = .keepAlways
    add(creditShot)
    credit.tap()
    let sources = app.staticTexts["Nguồn"].firstMatch
    let visible = XCTNSPredicateExpectation(predicate: NSPredicate(format: "isHittable == true"), object: sources)
    XCTAssertEqual(XCTWaiter().wait(for: [visible], timeout: 5), .completed, "the credit jumps to the sources")
    let update = app.staticTexts["Cập nhật 2026-10-28."].firstMatch
    XCTAssertTrue(update.exists, "the update date is missing from the sources")
    XCTAssertGreaterThan(update.frame.minY, sources.frame.maxY, "the update date is above the sources")

    let more = app.navigationBars.buttons["page-more"]
    XCTAssertTrue(more.waitForExistence(timeout: 5), "no ⋯")
    more.tap()
    let share = app.buttons["Chia sẻ"], web = app.buttons["Mở trong trình duyệt"]
    XCTAssertTrue(web.waitForExistence(timeout: 3), "no “Mở trong trình duyệt” in the ⋯")
    XCTAssertTrue(share.exists, "no “Chia sẻ” in the ⋯")
    XCTAssertLessThan(share.frame.minY, web.frame.minY, "the browser before share")
    let menuShot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
    menuShot.name = "shot-v2-fish-browser-menu"
    menuShot.lifetime = .keepAlways
    add(menuShot)
    app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.9)).tap()
    XCTAssertTrue(web.waitForNonExistence(timeout: 3), "the ⋯ didn't close")
  }

  /// The search tab shows its screen, not the tab that was in front.
  func testTheSearchTabReplacesTheTabInFront() {
    let app = launch("-v2", "YES")
    app.launchForFlow()
    app.openTab("Đèn")
    XCTAssertTrue(app.navigationBars["Đèn"].waitForExistence(timeout: 5), "no Đèn")
    app.openTab("Tìm kiếm")
    let search = app.searchFields.firstMatch
    XCTAssertTrue(search.waitForExistence(timeout: 5), "no search field at rest")
    XCTAssertTrue(search.isHittable, "the search field can't be tapped")
    XCTAssertFalse(app.navigationBars["Đèn"].exists, "Đèn stayed in front")
    let all = app.homeRow("all-fish")
    XCTAssertTrue(all.isHittable, "no Tất cả loài row after scrolling")
    all.tap()
    XCTAssertTrue(app.navigationBars["Tất cả loài"].waitForExistence(timeout: 5), "the fish list didn't open")
  }

  /// The owner's report (10 Nov, iOS 27.2, dark): "Search page but search is hidden". The field waited behind a pull, and a grey
  /// band with a line stood over the title. At rest, with no pull: the field is there to tap, and the bar is on the page's black.
  func testTheSearchTabShowsItsFieldWithNoBandAtRest() {
    let app = launch("-v2", "YES", "-dark")
    app.launchForFlow()
    app.openTab("Tìm kiếm")
    let field = app.searchFields.firstMatch
    XCTAssertTrue(field.waitForExistence(timeout: 5), "the search tab's field isn't there without a pull")
    XCTAssertTrue(field.isHittable, "the search tab's field can't be tapped without a pull")
    app.noBandBehindTheBar("the search tab, dark")
  }

  func testTheTabBarStaysWholeWhileScrolling() {
    let app = launch("-v2", "YES")
    app.launchForFlow()
    let fish = app.buttons["v2-fish-of-the-day"]
    XCTAssertTrue(fish.waitForExistence(timeout: 10), "no fish of the day on Hôm nay")
    func whole(_ screen: String) {
      for tab in ["Hôm nay", "Khám phá", "Bể của tôi", "Đèn"] {
        XCTAssertTrue(app.tabBars.buttons[tab].isHittable, "\(tab) went from the tab bar on \(screen)")
      }
    }
    app.swipeUp()
    app.swipeUp()
    whole("Hôm nay")
    // A fish's page from Khám phá: from Hôm nay's card it's a post, with no tab bar (spec-post-push.md).
    _ = openForSwipe(.fishFromKhamPha, app)
    app.swipeUp()
    whole("a fish's page")
  }

  /// iOS 26's own swipe from the middle takes a pushed page back, as in Settings: the app sets nothing on iOS's swipes (the
  /// chief, 12 Nov). A scroll up the page that leans a little scrolls it and stays.
  func testIOSsSwipeFromTheMiddleGoesBackAndASlantedScrollStays() {
    let app = launch("-v2", "YES")
    app.launch()
    var wrong: [String] = []
    for page in [SwipedPage.fishFromKhamPha, .guideFromKhamPha] {
      // From well in from the edge across most of the screen, moving at once, the page as it opens (no row under the
      // finger: a row scrolls instead). Across 70% of it, in 0.45 s: iOS itself lets a shorter one fall back. Just over
      // half (220 pt on 428) stayed 2 of 16 times in Settings and 5 of 41 on a fish page; 70% (300 pt) went back 12 of 12
      // (27.2, 15 Nov). The flow failed one run in six on main and on Đọc gần đây's branch alike (16 Nov).
      var shown = openForSwipe(page, app)
      let o = app.coordinate(withNormalizedOffset: .zero), w = app.frame.width, h = app.frame.height
      o.withOffset(CGVector(dx: w * 0.2, dy: h * 0.4)).press(forDuration: 0, thenDragTo: o.withOffset(CGVector(dx: w * 0.9, dy: h * 0.4)), withVelocity: XCUIGestureVelocity(w * 0.7 / 0.45), thenHoldForDuration: 0)
      if !shown.waitForNonExistence(timeout: 5) {
        wrong.append("\(page): the swipe from the middle stayed")
        app.leavePage()
        _ = shown.waitForNonExistence(timeout: 5)
      }
      // Up 400 pt, 40 to the right on the way, moving at once: it scrolls, and stays.
      shown = openForSwipe(page, app)
      let first = app.scrollViews.firstMatch.staticTexts.firstMatch, was = first.frame.minY
      o.withOffset(CGVector(dx: w * 0.5, dy: h * 0.8)).press(forDuration: 0, thenDragTo: o.withOffset(CGVector(dx: w * 0.5 + 40, dy: h * 0.8 - 400)), withVelocity: .default, thenHoldForDuration: 0)
      if shown.waitForNonExistence(timeout: 2) { wrong.append("\(page): a slanted scroll went back"); continue }
      if first.frame.minY > was - 100 { wrong.append("\(page): a slanted scroll didn't scroll") }
      app.leavePage()
      _ = shown.waitForNonExistence(timeout: 5)
    }
    XCTAssertEqual(wrong, [])
  }

  /// Inside a Hôm nay post (spec-post-push.md, 13 Nov): a page pushed from the post has iOS's back as iOS draws it, not the
  /// post's ✕, and no tab bar. Back one page at a time ends on the post, then on Hôm nay. A page pushed elsewhere has the
  /// tab bar and iOS's back.
  func testAPageInsideAHomNayPostHasIOSsBackAndNoTabBar() {
    let app = launch("-v2", "YES", "-plan", "-today", "2026-11-13")
    app.launchForFlow()
    let tab = app.tabBars.buttons["Hôm nay"]
    let story = app.buttons.matching(NSPredicate(format: "label CONTAINS %@", "Đàn neon đầu tiên")).firstMatch
    XCTAssertTrue(story.waitForExistence(timeout: 10), "no story card")
    repeatUntil(story.isHittable, times: 6) { app.swipeUp() }
    story.tap()
    let post = app.descendants(matching: .any)["native-page"].firstMatch
    XCTAssertTrue(post.waitForExistence(timeout: 8), "the story didn't open")
    // Inside the story's page, its link to the neon.
    let neon = post.links["neon"].firstMatch
    repeatUntil(neon.exists && neon.isHittable, times: 12) { app.swipeUp() }
    neon.tap()
    XCTAssertTrue(app.descendants(matching: .any)["v2-species"].waitForExistence(timeout: 5), "the link didn't open the fish inside the post")
    XCTAssertTrue(app.pageBack.waitForExistence(timeout: 5), "no back button on a page inside the post")
    XCTAssertNotEqual(app.pageBack.label, "Đóng", "the post's ✕ on a page inside it")
    XCTAssertFalse(tab.isHittable, "the tab bar on a page inside the post")
    app.pageBack.tap()
    XCTAssertTrue(post.waitForExistence(timeout: 5), "back from the fish isn't the story")
    assertPostClose(app, "the story, back from its linked fish")
    app.pageBack.tap()
    XCTAssertTrue(post.waitForNonExistence(timeout: 5), "back from the post isn't Hôm nay")
    let shown = XCTNSPredicateExpectation(predicate: NSPredicate(format: "isHittable == true"), object: tab)
    XCTAssertEqual(XCTWaiter.wait(for: [shown], timeout: 5), .completed, "no tab bar back on Hôm nay")
    // Elsewhere: iOS's back and the tab bar.
    _ = openForSwipe(.fishFromKhamPha, app)
    XCTAssertTrue(app.pageBack.waitForExistence(timeout: 5), "no back button on a page from Khám phá")
    XCTAssertNotEqual(app.pageBack.label, "Đóng", "a ✕ on a page from Khám phá")
    XCTAssertTrue(app.tabBars.buttons["Khám phá"].isHittable, "no tab bar on a page from Khám phá")
  }

  /// Inside a post, a page the page pushes by itself has no tab bar either (spec-post-push.md): the fish of the day's photo
  /// grid, from its banner, and the post again after it. Before, only the pages its stack pushes hid it. Then the post's
  /// link to another tab ("Xem trong Bể của tôi →") leaves it open: back on Hôm nay, the post with its ✕ (Design, 17 Nov).
  func testThePhotoGridInsideAPostHasNoTabBarAndATabsLinkLeavesThePostOpen() {
    let app = launch("-v2", "YES", "-large-gallery", "-fixed-pictures", "-seed-tanks", "litres")
    app.launchForFlow()
    let tab = app.tabBars.buttons["Hôm nay"], fish = app.buttons["v2-fish-of-the-day"]
    XCTAssertTrue(fish.waitForExistence(timeout: 10), "no fish of the day on Hôm nay")
    fish.tap()
    let banner = app.buttons["v2-lead-photo-grid"]
    XCTAssertTrue(banner.waitForExistence(timeout: 5), "the fish of the day's photo isn't a way into its grid")
    banner.tap()
    XCTAssertTrue(app.buttons["grid-photo-1"].waitForExistence(timeout: 5), "the grid didn't open")
    XCTAssertFalse(tab.isHittable, "the tab bar came back on the grid inside a post")
    postShot("post-nested-photo-grid")
    app.navigationBars.buttons.element(boundBy: 0).tap()
    XCTAssertTrue(banner.waitForExistence(timeout: 5), "not back on the post")
    assertPostClose(app, "the fish, back from its photo grid")
    app.toTanksFromAPost()
    app.openTab("Hôm nay")
    XCTAssertTrue(banner.waitForExistence(timeout: 5), "back on Hôm nay, the post isn't open")
    assertPostClose(app, "the open fish post after returning to Hôm nay")
  }

  /// Every card the spec lists opens as a post (spec-post-push.md, its checks): the fish of the day, the guide, the video
  /// series, a "Mới cập nhật" page and its "Xem tất cả" list, in turn from one launch. Each pushed with no tab bar and iOS's
  /// back reading "Đóng"; its ✕ closes it to Hôm nay with the tab bar. A card that slips back to a plain push fails here
  /// (Design, 17 Nov).
  func testEveryCardTheSpecListsOpensAPost() {
    // The editors' day (`-plan`, `-today`) for the guide; the site's what's new with photos (`-whats-new`,
    // `-wide-pictures`) for "Mới cập nhật", where Rotala đỏ is then a row.
    let app = launch("-v2", "YES", "-plan", "-today", "2026-11-13", "-whats-new", "-wide-pictures")
    app.launchForFlow()
    let tab = app.tabBars.buttons["Hôm nay"], back = app.navigationBars.buttons["BackButton"]
    XCTAssertTrue(app.buttons["v2-fish-of-the-day"].waitForExistence(timeout: 10), "no Hôm nay")
    func titled(_ words: String) -> XCUIElement { app.buttons.matching(NSPredicate(format: "label CONTAINS %@", words)).firstMatch }
    // Top to bottom, as Hôm nay lists them: each found by scrolling on down.
    let cards: [(post: String, card: XCUIElement, screenshot: String)] = [
      ("the fish of the day", app.buttons["v2-fish-of-the-day"], "post-card-fish"),
      ("the guide", titled("Cách hạn chế rêu hại"), "post-card-guide"),
      ("the video series", titled("Video hướng dẫn"), "post-card-video"),
      ("a Mới cập nhật page", app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "Rotala đỏ")).firstMatch, "post-card-latest-page"),
      ("the Mới cập nhật list", app.buttons["Xem tất cả"].firstMatch, "post-card-latest-list"),
    ]
    for (post, card, screenshot) in cards {
      repeatUntil(card.exists && card.isHittable, times: 12) { app.swipeUp() }
      XCTAssertTrue(card.isHittable, "no card for \(post) on Hôm nay")
      card.tap()
      assertPostClose(app, post)
      postShot(screenshot)
      back.tap()
      let shown = XCTNSPredicateExpectation(predicate: NSPredicate(format: "isHittable == true"), object: tab)
      XCTAssertEqual(XCTWaiter.wait(for: [shown], timeout: 5), .completed, "\(post): no tab bar back on Hôm nay")
    }
  }

  /// A post runs to the screen's foot (today-story.md, "The foot"): no tab bar, so no fade to stop above. Scrolled to its
  /// end, the fish of the day's last row ("Ảnh và giấy phép", 44 tall) ends the page's own 40 points and the home
  /// indicator's 34 above the foot (74), not 24 more for a fade that isn't there (98).
  func testAPostRunsToTheScreensFoot() {
    let app = launch("-v2", "YES", "-appearance", "light")
    app.launchForFlow()
    let fish = app.buttons["v2-fish-of-the-day"]
    XCTAssertTrue(fish.waitForExistence(timeout: 10), "no fish of the day on Hôm nay")
    fish.tap()
    XCTAssertTrue(app.descendants(matching: .any)["v2-species"].waitForExistence(timeout: 5), "the fish's page didn't open")
    let last = app.descendants(matching: .any)["v2-mates-credits"].firstMatch
    guard app.flungToTheEnd("Hôm nay post") != nil else { return }
    XCTAssertTrue(last.exists && app.frame.contains(last.frame), "the last row is outside the screen")
    postShot("post-fish-foot")
    assertPostClose(app, "the fish post's foot")
    let gap = app.frame.maxY - last.frame.maxY
    XCTContext.runActivity(named: "POST FOOT: the last row ends \(gap) pt above the screen's foot") { _ in }
    XCTAssertLessThanOrEqual(gap, 34 + 40 + 8, "the post's last row ends \(gap) pt above the screen's foot: above a fade that isn't there")

    // Release an interactive edge swipe before it goes back. The visible ✕ must survive the cancelled transition.
    let edge = app.coordinate(withNormalizedOffset: CGVector(dx: 0, dy: 0.46)).withOffset(CGVector(dx: 1, dy: 0))
    edge.press(forDuration: 0, thenDragTo: edge.withOffset(CGVector(dx: 43, dy: 0)),
               withVelocity: XCUIGestureVelocity(66), thenHoldForDuration: 0)
    XCTAssertTrue(last.exists && app.frame.contains(last.frame), "the short swipe left the fish post’s foot")
    assertPostClose(app, "the fish post after a cancelled edge swipe")
    postShot("post-fish-after-short-swipe")
  }

  func testAFastEdgeSwipeAcrossAPostsPhotoRowClosesThePost() {
    let app = launch("-v2", "YES", "-plan", "-today", "2026-11-15", "-large-gallery", "-fixed-pictures")
    app.launch()
    let card = app.buttons["v2-fish-of-the-day"]
    XCTAssertTrue(card.waitForExistence(timeout: 10))
    card.tap()
    let post = app.descendants(matching: .any)["v2-species"]
    XCTAssertTrue(post.waitForExistence(timeout: 8))
    let row = post.descendants(matching: .any)["v2-photos-row"].firstMatch
    repeatUntil(row.exists && row.isHittable && row.frame.midY < app.frame.height * 0.8, times: 8) { app.swipeUp() }
    guard row.isHittable, row.frame.midY < app.frame.height * 0.8 else { return XCTFail("no photo row in view") }
    Thread.sleep(forTimeInterval: 1)
    edgeSwipe(app, fast: true, at: row.frame.midY / app.frame.height)
    XCTAssertTrue(post.waitForNonExistence(timeout: 5), "the photo row took the post's fast edge swipe")
    XCTAssertTrue(app.tabBars.buttons["Hôm nay"].isHittable, "the tab bar did not return")
  }

  /// "Mới cập nhật"'s list is a post (spec-post-push.md): full screen, iOS's back as its ✕, read "Đóng". A page from it,
  /// on Hôm nay's stack but not a post, has iOS's chevron and never reads "Đóng" (Design, 17 Nov); back on the list, its ✕
  /// again; closed, Hôm nay with its tab bar. Twice. It can't see Hôm nay's own back item, put back as it was once a post
  /// has gone: only a page pushed straight on Hôm nay would read it, and none is. The card lists pages with a photo
  /// (`-wide-pictures`) from the site's what's new (`-whats-new`).
  func testTheLatestListIsAPostAndAPageFromItNeverReadsDong() {
    let app = launch("-v2", "YES", "-whats-new", "-wide-pictures")
    app.launchForFlow()
    let tab = app.tabBars.buttons["Hôm nay"], back = app.navigationBars.buttons["BackButton"]
    XCTAssertTrue(app.buttons["v2-fish-of-the-day"].waitForExistence(timeout: 10), "no Hôm nay")
    let all = app.buttons["Xem tất cả"].firstMatch
    repeatUntil(all.exists && all.isHittable, times: 12) { app.swipeUp() }
    for time in 1...2 {
      all.tap()
      XCTAssertTrue(back.waitForExistence(timeout: 5), "the list didn't open (\(time))")
      XCTAssertEqual(back.label, "Đóng", "the list's ✕ doesn't read \"Đóng\" (\(time))")
      XCTAssertFalse(tab.isHittable, "the tab bar on the list (\(time))")
      let row = app.descendants(matching: .any).matching(identifier: "latest").firstMatch
      XCTAssertTrue(row.waitForExistence(timeout: 5), "no page on the list (\(time))")
      row.tap()
      XCTAssertTrue(app.pageBack.waitForExistence(timeout: 5), "no back on a page from the list (\(time))")
      XCTAssertNotEqual(app.pageBack.label, "Đóng", "a page from the list reads \"Đóng\" (\(time))")
      XCTAssertFalse(tab.isHittable, "the tab bar on a page from the list (\(time))")
      app.pageBack.tap()
      XCTAssertTrue(row.waitForExistence(timeout: 5), "back from the page isn't the list (\(time))")
      XCTAssertEqual(back.label, "Đóng", "back on the list, its ✕ doesn't read \"Đóng\" (\(time))")
      back.tap()
      let shown = XCTNSPredicateExpectation(predicate: NSPredicate(format: "isHittable == true"), object: tab)
      XCTAssertEqual(XCTWaiter.wait(for: [shown], timeout: 5), .completed, "no tab bar back on Hôm nay (\(time))")
    }
  }

  /// From the left edge over a row that scrolls sideways (the photos, the chips), iOS's swipe still goes back, at each pace.
  func testFromTheLeftEdgeOverASidewaysRowThePageGoesBack() throws {
    try XCTSkipIf(true, "Rows as iOS has them in this build: a swipe from the very edge over a row scrolls the row, 0 of 12 back with the row piece on (27.2, 13 Nov); the fallback approved by the chief of staff, 13 Nov 2026, the limit in What to Test. The row piece comes back reworked.")
    let app = launch("-v2", "YES", "-long-part")
    app.launch()
    XCTAssertTrue(app.buttons["v2-fish-of-the-day"].waitForExistence(timeout: 10), "no fish of the day on Hôm nay")
    var missed: [String] = []
    for id in ["v2-photos-row", "v2-jumps"] {
      // At rest, and already scrolled left: the edge's 20 points aren't the row's either way (`EdgeTouch`).
      for scrolledLeft in [false, true] {
        for pace in SwipePace.allCases {
          follow(app, URL(string: "aquatome://open?url=" + "https://aquatome.com/ca/ca-neon/".addingPercentEncoding(withAllowedCharacters: .alphanumerics)!)!)
          let shown = app.descendants(matching: .any)["v2-species"]
          XCTAssertTrue(shown.waitForExistence(timeout: 8), "the fish's page didn't open")
          let row = app.descendants(matching: .any)[id].firstMatch
          repeatUntil(row.exists && row.isHittable && row.frame.midY < app.frame.height * 0.8, times: 8) { app.swipeUp() }
          XCTAssertTrue(row.isHittable, "no \(id) on the fish's page")
          if scrolledLeft {
            let o = app.coordinate(withNormalizedOffset: .zero), y = row.frame.midY, x = app.frame.width * 0.7
            o.withOffset(CGVector(dx: x, dy: y)).press(forDuration: 0, thenDragTo: o.withOffset(CGVector(dx: x - 160, dy: y)), withVelocity: XCUIGestureVelocity(400), thenHoldForDuration: 0)
            Thread.sleep(forTimeInterval: 1)
          }
          edgeSwipe(app, pace, at: row.frame.midY / app.frame.height)
          if !shown.waitForNonExistence(timeout: 5) {
            missed.append("\(id)\(scrolledLeft ? " scrolled left" : "") \(pace)")
            app.leavePage()
            _ = shown.waitForNonExistence(timeout: 5)
          }
        }
      }
    }
    XCTAssertEqual(missed, [], "edge swipes over a row that didn't go back, of 1 each")
  }

  /// A guard, never broken: a swipe that starts on what scrolls sideways is its own, as in the App Store, from its middle,
  /// a thumb's width in, or just past the screen's edge: the row scrolls both ways and to its last item, and the page stays;
  /// a swipe up that starts on it scrolls the page.
  func testASwipeOnAStripDoesntGoBack() {
    // With animations on, as a swipe back needs.
    let app = launch("-v2", "YES", "-long-part")
    app.launch()
    XCTAssertTrue(app.buttons["v2-fish-of-the-day"].waitForExistence(timeout: 10), "no fish of the day on Hôm nay")
    follow(app, URL(string: "aquatome://open?url=" + "https://aquatome.com/ca/ca-neon/".addingPercentEncoding(withAllowedCharacters: .alphanumerics)!)!)
    let shown = app.descendants(matching: .any)["v2-species"]
    XCTAssertTrue(shown.waitForExistence(timeout: 8), "the fish's page didn't open")
    // Moving at once, 160 pt in 0.4 s, from the row's middle and from a thumb's width (44 pt) in from the screen's edge.
    func pan(_ x: CGFloat, _ y: CGFloat, _ dx: CGFloat) {
      let o = app.coordinate(withNormalizedOffset: .zero)
      o.withOffset(CGVector(dx: x, dy: y)).press(forDuration: 0, thenDragTo: o.withOffset(CGVector(dx: x + dx, dy: y)), withVelocity: XCUIGestureVelocity(abs(dx) / 0.4), thenHoldForDuration: 0)
      Thread.sleep(forTimeInterval: 1)
    }
    for id in ["v2-jumps", "v2-photos-row"] {
      let strip = app.descendants(matching: .any)[id].firstMatch
      repeatUntil(strip.exists && strip.isHittable && strip.frame.midY < app.frame.height * 0.75, times: 8) { app.swipeUp() }
      XCTAssertTrue(strip.isHittable, "no \(id) on the fish's page")
      let first = strip.buttons.firstMatch, y = strip.frame.midY
      let middle = app.frame.width * 0.6
      for (from, name) in [(middle, "its middle"), (44, "a thumb's width in"), (24, "just past the screen's edge")] {
        let start = first.frame.minX
        pan(from, y, -160)
        XCTAssertLessThan(first.frame.minX, start - 40, "\(id) didn't scroll left from \(name)")
        let left = first.frame.minX
        pan(from == middle ? app.frame.width * 0.3 : from, y, 160)
        XCTAssertGreaterThan(first.frame.minX, left + 40, "\(id) didn't scroll back right from \(name)")
        XCTAssertTrue(shown.exists, "a swipe on \(id) from \(name) went back")
      }
      // Its items are buttons in the accessibility tree, and the row scrolls to its last one: what VoiceOver reads, and
      // its three-finger scroll. (The photos are a lazy row: its last item is in the tree once scrolled near.)
      var end = ""
      for _ in 0..<10 {
        strip.swipeLeft()
        let label = strip.buttons.allElementsBoundByIndex.last?.label ?? ""
        if label == end { break }
        end = label
      }
      XCTAssertTrue(strip.buttons.allElementsBoundByIndex.last?.isHittable == true, "\(id)'s last item never came into view")
      XCTAssertTrue(shown.exists, "scrolling \(id) to its end went back")
      // Up, from the row: the page scrolls. Held at the end, so it doesn't glide on past the next row; then back down.
      let top = strip.frame.minY, o = app.coordinate(withNormalizedOffset: .zero), x = app.frame.width * 0.5
      o.withOffset(CGVector(dx: x, dy: y)).press(forDuration: 0, thenDragTo: o.withOffset(CGVector(dx: x, dy: y - 200)), withVelocity: XCUIGestureVelocity(500), thenHoldForDuration: 0.5)
      Thread.sleep(forTimeInterval: 1)
      XCTAssertLessThan(strip.frame.minY, top - 100, "a swipe up that started on \(id) didn't scroll the page")
      XCTAssertTrue(shown.exists, "a swipe up on \(id) went back")
      o.withOffset(CGVector(dx: x, dy: y - 200)).press(forDuration: 0, thenDragTo: o.withOffset(CGVector(dx: x, dy: y)), withVelocity: XCUIGestureVelocity(500), thenHoldForDuration: 0.5)
      Thread.sleep(forTimeInterval: 1)
    }
  }


  /// A thumb going up the page from its edge, drifting in, scrolls it and stays; across from the edge, back.
  func testAFishsPageGoesBackByTheEdgeSwipe() {
    let app = launch("-v2", "YES")
    app.launch()
    XCTAssertTrue(app.buttons["v2-fish-of-the-day"].waitForExistence(timeout: 10), "no fish of the day on Hôm nay")
    follow(app, URL(string: "aquatome://open?url=" + "https://aquatome.com/ca/ca-neon/".addingPercentEncoding(withAllowedCharacters: .alphanumerics)!)!)
    let shown = app.descendants(matching: .any)["v2-species"], lead = app.links["John Roe"]
    XCTAssertTrue(lead.waitForExistence(timeout: 5), "the neon's page didn't come")
    let top = lead.frame.minY
    app.coordinate(withNormalizedOffset: CGVector(dx: 0.005, dy: 0.75))
      .press(forDuration: 0, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.3, dy: 0.25)), withVelocity: .default, thenHoldForDuration: 0)
    XCTAssertFalse(shown.waitForNonExistence(timeout: 2), "a drag up the page from its edge went back")
    XCTAssertLessThan(lead.frame.minY, top - 100, "a drag up the page from its edge didn't scroll it")
    // Off a sideways row: in this build a row takes a swipe from the very edge (`offRows`).
    edgeSwipe(app, fast: false, at: offRows(app, 0.5))
    XCTAssertTrue(shown.waitForNonExistence(timeout: 5), "the edge swipe didn't go back")
  }

  /// A photo that doesn't come (offline and not kept; none comes under test): a photo's place, not an empty box. None where
  /// there's no photo at all: the fixture's index has none, so none on Hôm nay. (The place is hidden from VoiceOver, which
  /// the tests can't see: they still find it.)
  func testAPhotoThatDoesntComeShowsItsPlace() {
    let app = launch("-v2", "YES")
    app.launchForFlow()
    XCTAssertTrue(app.buttons["v2-fish-of-the-day"].waitForExistence(timeout: 10), "no fish of the day on Hôm nay")
    XCTAssertFalse(app.images["v2-photo-missing"].exists, "a photo's place on Hôm nay, where nothing has a photo")
    follow(app, URL(string: "aquatome://open?url=" + "https://aquatome.com/ca/ca-neon/".addingPercentEncoding(withAllowedCharacters: .alphanumerics)!)!)
    XCTAssertTrue(app.links["John Roe"].waitForExistence(timeout: 5), "the neon's page didn't come")
    // The lead photo, one stop for VoiceOver with what it's of.
    let lead = app.images.matching(NSPredicate(format: "label BEGINSWITH %@", "Cá neon")).firstMatch
    XCTAssertTrue(lead.exists, "no lead photo on the neon's page")
    Thread.sleep(forTimeInterval: 1)
    // A mark at its middle, on the box's grey.
    let f = lead.frame, shot = Pixels(XCUIScreen.main.screenshot()), box = shot.at(f.midX - 60, f.midY)
    let mark = stride(from: f.midX - 16, through: f.midX + 16, by: 1).flatMap { x in
      stride(from: f.midY - 16, through: f.midY + 16, by: 1).map { shot.at(x, $0).distance(to: box) }
    }.max()!
    XCTAssertGreaterThan(mark, 25, "an empty box where the neon's photo didn't come")
  }

  /// The same fish's page opened over itself (a link to it from outside, the page open): its colour stays under the tab bar,
  /// not cleared by the one under it going.
  func testAFishsPageOpenedOverItselfKeepsItsColourUnderTheTabBar() {
    let app = launch("-v2", "YES")
    app.launchForFlow()
    XCTAssertTrue(app.buttons["v2-fish-of-the-day"].waitForExistence(timeout: 10), "no fish of the day on Hôm nay")
    let neon = URL(string: "aquatome://open?url=" + "https://aquatome.com/ca/ca-neon/".addingPercentEncoding(withAllowedCharacters: .alphanumerics)!)!
    follow(app, neon)
    XCTAssertTrue(app.links["John Roe"].waitForExistence(timeout: 5), "the neon's page didn't come")
    Thread.sleep(forTimeInterval: 1)
    let foot = { Pixels(XCUIScreen.main.screenshot()).at(6, app.frame.maxY - 6) }
    let colour = foot()
    XCTAssertGreaterThan(colour.distance(to: Pixels.RGB(r: 255, g: 255, b: 255)), 60, "the neon's page isn't on its colour under the tab bar: \(colour)")
    follow(app, neon)
    // Its push in, and the page under it gone from view.
    Thread.sleep(forTimeInterval: 2)
    XCTAssertTrue(app.links["John Roe"].exists, "the neon's page didn't come again")
    let after = foot()
    XCTAssertLessThan(colour.distance(to: after), 40, "the neon's colour gone from under the tab bar: \(colour) before, \(after) after")
  }

  /// Back from a fish's page to the fish's page under it: that page's colour under the tab bar again, not white.
  func testBackToAFishsPageKeepsItsColourUnderTheTabBar() {
    let app = launch("-v2", "YES")
    app.launchForFlow()
    XCTAssertTrue(app.buttons["v2-fish-of-the-day"].waitForExistence(timeout: 10), "no fish of the day on Hôm nay")
    func open(_ path: String) {
      follow(app, URL(string: "aquatome://open?url=" + "https://aquatome.com\(path)".addingPercentEncoding(withAllowedCharacters: .alphanumerics)!)!)
    }
    open("/ca/ca-neon/")
    XCTAssertTrue(app.links["John Roe"].waitForExistence(timeout: 5), "the neon's page didn't come")
    Thread.sleep(forTimeInterval: 1)
    let foot = { Pixels(XCUIScreen.main.screenshot()).at(6, app.frame.maxY - 6) }
    let colour = foot()
    XCTAssertGreaterThan(colour.distance(to: Pixels.RGB(r: 255, g: 255, b: 255)), 60, "the neon's page isn't on its colour under the tab bar: \(colour)")
    // Another fish's page over it: the discus's.
    open("/ca/ca-dia/")
    XCTAssertTrue(app.links["John Roe"].waitForNonExistence(timeout: 5), "the discus's page didn't open over the neon's")
    app.leavePage()
    XCTAssertTrue(app.links["John Roe"].waitForExistence(timeout: 5), "not back on the neon's page")
    Thread.sleep(forTimeInterval: 1)
    let after = foot()
    XCTAssertLessThan(colour.distance(to: after), 40, "the neon's colour gone from under the tab bar: \(colour) before, \(after) after")
  }

  /// The card's six figures fit, and the page's colour continues under the tab bar.
  func testAFishsPageShowsEveryFigureOnItsColourUnderTheTabBar() {
    checkFiguresOnThePageColour(appearance: "light")
  }

  func testAFishsPageKeepsItsColourUnderTheTabBarInDarkMode() {
    checkFiguresOnThePageColour(appearance: "dark")
  }

  private func checkFiguresOnThePageColour(appearance: String) {
    let app = launch("-v2", "YES", "-appearance", appearance, "-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryL")
    app.launchForFlow()
    XCTAssertTrue(app.buttons["v2-fish-of-the-day"].waitForExistence(timeout: 10), "no fish of the day on Hôm nay")
    follow(app, URL(string: "aquatome://open?url=" + "https://aquatome.com/ca/ca-neon/".addingPercentEncoding(withAllowedCharacters: .alphanumerics)!)!)
    XCTAssertTrue(app.links["John Roe"].waitForExistence(timeout: 5), "its text didn't come")
    let figure = app.descendants(matching: .any).matching(NSPredicate(format: "label BEGINSWITH %@", "Độ khó")).firstMatch
    repeatUntil(figure.exists, times: 2) { app.swipeUp() }
    XCTAssertTrue(figure.exists, "no last figure")
    XCTAssertEqual(app.descendants(matching: .any).matching(identifier: "fact").count, 6, "not the card's six figures")
    XCTAssertFalse(app.descendants(matching: .any).matching(NSPredicate(format: "label BEGINSWITH %@", "Tuổi thọ")).firstMatch.exists,
                   "its lifespan on the card")
    XCTAssertTrue(app.frame.contains(figure.frame), "a figure off the screen: \(figure.frame)")
    Thread.sleep(forTimeInterval: 0.5)
    let screenshot = XCUIScreen.main.screenshot()
    let shot = Pixels(screenshot)
    let colour = shot.at(6, app.frame.midY), foot = shot.at(6, app.frame.maxY - 6)
    // The fixed handbook runs without pictures. Its page uses PhotoColour.fallback.
    let expected = Pixels.RGB(r: 31, g: 69, b: 54)
    XCTAssertLessThan(colour.distance(to: expected), 12, "the fixed fish page has the wrong colour: \(colour)")
    XCTAssertLessThan(colour.distance(to: foot), 40, "wrong ground under the tab bar: \(colour) above, \(foot) under it")
    let attachment = XCTAttachment(screenshot: screenshot)
    attachment.name = "fish-foot-\(appearance)"
    attachment.lifetime = .keepAlways
    add(attachment)
  }

  /// A fish's page whose head shows its photo whole, at rest: the ⋯ in iOS's glass beside the back in its own, on the
  /// head's colour (Design's parity, 14 Nov). Before, it was bare dots there: not over the photo, so no dark circle, and in
  /// glass only once scrolled. The stand-in photo is 8:3, which goes whole (`-wide-pictures`, as WholePhotoFlowTests).
  func testAWholeHeadsMoreIsInGlassAtRest() {
    let app = launch("-v2", "YES", "-fixed-pictures", "-wide-pictures")
    app.launchForFlow()
    XCTAssertTrue(app.buttons["v2-fish-of-the-day"].waitForExistence(timeout: 10), "no fish of the day on Hôm nay")
    follow(app, URL(string: "aquatome://open?url=" + "https://aquatome.com/ca/ca-neon/".addingPercentEncoding(withAllowedCharacters: .alphanumerics)!)!)
    XCTAssertTrue(app.descendants(matching: .any)["v2-species"].waitForExistence(timeout: 10), "no fish page")
    let back = app.pageBack, more = app.buttons["page-more"]
    XCTAssertTrue(back.waitForExistence(timeout: 5) && more.exists, "no back or ⋯ in the bar")
    // The whole head under the bar: the stand-in's red end and its blue end both on the line just under the bar's foot.
    // A banner would cut both away, and the check below would no longer be about a whole head.
    Thread.sleep(forTimeInterval: 2)
    let seen = Pixels(XCUIScreen.main.screenshot()), line = app.navigationBars.firstMatch.frame.maxY + 12
    let along = stride(from: CGFloat(0), to: app.frame.width, by: 1).map { seen.at($0, line) }
    XCTAssertTrue(along.contains { $0.r > 170 && $0.g < 90 && $0.b < 90 } && along.contains { $0.b > 170 && $0.r < 90 && $0.g < 120 },
                  "the head isn't the whole photo: no red or no blue end under the bar")
    func glass(_ b: XCUIElement, edge: CGFloat) -> Double { seen.at(b.frame.midX, b.frame.midY + 15).distance(to: seen.at(edge, b.frame.midY + 15)) }
    let backGlass = glass(back, edge: 2), moreGlass = glass(more, edge: app.frame.width - 2)
    XCTAssertGreaterThan(backGlass, 4, "iOS's glass behind the back doesn't show on the head's colour")
    XCTAssertGreaterThan(moreGlass, backGlass / 2, "the ⋯ bare on a whole head's colour at rest, the back in its glass: \(moreGlass) against \(backGlass)")
  }

  /// What's on the bar reads, on the page's colour and after it, and the name, once it has left the page, stays in the bar's
  /// middle as the colour goes. On the colour the back and the ⋯ are in iOS's glass alike; after it iOS can keep the dark
  /// scheme, white on the white band.
  func testAFishsPageBarReadsOnItsColourAndAfterIt() {
    let app = launch("-v2", "YES")
    app.launchForFlow()
    XCTAssertTrue(app.buttons["v2-fish-of-the-day"].waitForExistence(timeout: 10), "no fish of the day on Hôm nay")
    follow(app, URL(string: "aquatome://open?url=" + "https://aquatome.com/ca/ca-neon/".addingPercentEncoding(withAllowedCharacters: .alphanumerics)!)!)
    XCTAssertTrue(app.links["John Roe"].waitForExistence(timeout: 5), "its text didn't come")
    let title = app.staticTexts["v2-bar-name"]
    func up() {
      app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.8))
        .press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.4)), withVelocity: .slow, thenHoldForDuration: 0.3)
    }
    let back = app.pageBack
    XCTAssertTrue(back.exists, "iOS's glass on the page's colour")
    // The ⋯ in iOS's glass on the colour, as the back is (Design's parity, 13 Nov: bare dots beside the back in its glass;
    // 14 Nov: at rest too, over the whole head's colour). Under each symbol, inside its circle, the ground stands apart
    // from the colour at the screen's edge on that line.
    let more = app.buttons["page-more"]
    func inGlass(_ when: String) {
      let seen = Pixels(XCUIScreen.main.screenshot())
      func glass(_ b: XCUIElement, edge: CGFloat) -> Double { seen.at(b.frame.midX, b.frame.midY + 15).distance(to: seen.at(edge, b.frame.midY + 15)) }
      let backGlass = glass(back, edge: 2), moreGlass = glass(more, edge: app.frame.width - 2)
      XCTAssertGreaterThan(backGlass, 4, "iOS's glass behind the back doesn't show on the colour \(when)")
      XCTAssertGreaterThan(moreGlass, backGlass / 2, "the ⋯ bare on the colour \(when), the back in its glass: \(moreGlass) against \(backGlass)")
    }
    // Once the head's colour has come: the screen's edge on that line no longer the screen's own ground.
    let plain = XCUIDevice.shared.appearance == .dark ? Pixels.RGB(r: 0, g: 0, b: 0) : Pixels.RGB(r: 255, g: 255, b: 255)
    func edge() -> Pixels.RGB { Pixels(XCUIScreen.main.screenshot()).at(2, back.frame.midY + 15) }
    repeatUntil(edge().distance(to: plain) > 8, times: 10) { Thread.sleep(forTimeInterval: 0.5) }
    XCTAssertGreaterThan(edge().distance(to: plain), 8, "the head's colour never came under the bar")
    inGlass("at rest")
    // The page's name under the bar, the bar still on the colour.
    let name = app.scrollViews.staticTexts["Cá neon"].firstMatch
    repeatUntil(name.frame.maxY < back.frame.maxY, times: 6) { up() }
    XCTAssertLessThan(name.frame.maxY, back.frame.maxY, "the name didn't go under the bar")
    // Sample the backing beside the white chevron while the bar is still over the header.
    let circle = Pixels(XCUIScreen.main.screenshot()).at(back.frame.minX + 7, back.frame.midY)
    XCTAssertGreaterThan(circle.contrastWithWhite, 3, "the back button's chevron doesn't read: \(circle)")
    inGlass("once the name has gone under the bar")
    // The name in the bar from then on, the colour still under it, in the bar's middle.
    XCTAssertTrue(title.waitForExistence(timeout: 2), "no name in the bar once it has left the page")
    let onColour = title.frame
    XCTAssertEqual(onColour.midX, app.frame.midX, accuracy: 2, "the bar's name isn't in its middle")
    // Between the buttons, not under them.
    XCTAssertGreaterThanOrEqual(onColour.minX, back.frame.maxX, "the bar's name runs under the back button")
    XCTAssertLessThanOrEqual(onColour.maxX, app.buttons["page-more"].frame.minX, "the bar's name runs under the ⋯")
    func reads(_ what: String) {
      let shot = Pixels(XCUIScreen.main.screenshot()), f = title.frame, ground = shot.at(f.minX - 6, f.midY)
      let strongest = stride(from: f.minX, to: f.maxX, by: 1).flatMap { x in stride(from: f.minY, to: f.maxY, by: 1).map { shot.at(x, $0).distance(to: ground) } }.max()!
      XCTAssertGreaterThan(strongest, 120, "the bar's name doesn't read \(what)")
    }
    reads("on the colour")
    // Past the colour: the name where it was, as the glass comes.
    func bar() -> Pixels.RGB { Pixels(XCUIScreen.main.screenshot()).at(onColour.minX - 6, onColour.midY) }
    repeatUntil(bar().contrastWithWhite < 1.1, times: 6) { up() }
    XCTAssertLessThan(bar().contrastWithWhite, 1.1, "the page's colour never went")
    XCTAssertEqual(title.frame.midX, onColour.midX, accuracy: 1, "the bar's name moved as the colour went")
    reads("after the colour")
  }

  /// Hôm nay has no bar (spec-titles.md): once a card passes under the clock, a band of the page's ground stands behind it
  /// and the clock reads on it. A dark card under it once turned the clock white on the white band.
  func testHomNaysClockReadsOnItsBandWhileACardPassesUnderIt() {
    let app = launch("-v2", "YES")
    app.launchForFlow()
    let fish = app.buttons["v2-fish-of-the-day"]
    XCTAssertTrue(fish.waitForExistence(timeout: 10), "no fish of the day on Hôm nay")
    func step() {
      app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.7))
        .press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.62)), withVelocity: .slow, thenHoldForDuration: 0.3)
    }
    // The card under the whole of the clock's line, from above its figures to below them.
    repeatUntil(fish.frame.minY < 8, times: 12) { step() }
    XCTAssertLessThan(fish.frame.minY, 8, "the card never went under the clock")
    XCTAssertGreaterThan(fish.frame.maxY, 50, "the card went past the clock")
    XCTAssertFalse(app.navigationBars.firstMatch.exists, "Hôm nay has a bar")
    let shot = Pixels(XCUIScreen.main.screenshot())
    // Over the card, above and under the clock's figures: the page's ground, not the card.
    let page = XCUIDevice.shared.appearance == .dark ? Pixels.RGB(r: 0, g: 0, b: 0) : Pixels.RGB(r: 255, g: 255, b: 255)
    for y in [CGFloat(4), 44] {
      XCTAssertLessThan(shot.at(60, y).distance(to: page), 8, "no band of the page's ground behind the clock at \(y): \(shot.at(60, y))")
    }
    let ground = shot.at(60, 4), clock = CGRect(x: 20, y: 8, width: 90, height: 34)
    let strongest = stride(from: clock.minX, to: clock.maxX, by: 1).flatMap { x in stride(from: clock.minY, to: clock.maxY, by: 1).map { shot.at(x, $0).distance(to: ground) } }.max()!
    XCTAssertGreaterThan(strongest, 120, "the clock doesn't read on the band")
  }

  /// Hôm nay's and Khám phá's headers are the page's own (spec-titles.md; the owner, 12 and 13 Nov): the name big at the
  /// left with the account button on its line, and no bar. Scrolled 600 points, both gone and no name in a bar: nothing at
  /// the top but the clock.
  func testHomNaysAndKhamPhasHeadersScrollAwayWithThePage() {
    let app = launch("-v2", "YES")
    app.launchForFlow()
    XCTAssertTrue(app.buttons["v2-fish-of-the-day"].waitForExistence(timeout: 10), "no fish of the day on Hôm nay")
    for tab in ["Hôm nay", "Khám phá"] {
      app.openTab(tab)
      let heading = app.scrollViews.staticTexts[tab].firstMatch, account = app.buttons["profile"].firstMatch
      XCTAssertTrue(heading.waitForExistence(timeout: 5), "no heading on \(tab)")
      XCTAssertLessThanOrEqual(heading.frame.minX, 20.5, "\(tab)'s heading isn't at the left")
      XCTAssertTrue(account.isHittable, "no account button on \(tab)")
      XCTAssertEqual(account.frame.midY, heading.frame.midY, accuracy: 8, "\(tab)'s heading and account button aren't on one line")
      XCTAssertFalse(app.navigationBars.firstMatch.exists, "\(tab) has a bar")
      for _ in 0..<3 {
        app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.8))
          .press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.57)), withVelocity: .slow, thenHoldForDuration: 0.3)
      }
      XCTAssertFalse(heading.exists && heading.isHittable, "\(tab)'s heading stayed")
      XCTAssertFalse(account.exists && account.isHittable, "\(tab)'s account button stayed")
      XCTAssertFalse(app.navigationBars.firstMatch.exists, "\(tab) has a bar once scrolled")
    }
  }

  /// Every tab's title big at the left at rest (spec-titles.md), its left edge within 20 points of the screen's: Tìm first,
  /// opened after a launch with animations on, where iOS drew it small and centred (10 Nov), its field shown at rest too.
  func testEveryTabsTitleIsBigAtTheLeftAtRest() {
    // Tanks enough for Bể của tôi to scroll.
    let app = launch("-v2", "YES", "-seed-tanks", "many")
    app.launch()
    // The open tab's account button: each tab has its own, and the others' stay in the tree.
    func account() -> XCUIElement {
      app.buttons.matching(identifier: "profile").allElementsBoundByIndex.first { $0.isHittable } ?? app.buttons["profile"].firstMatch
    }
    XCTAssertTrue(app.buttons["v2-fish-of-the-day"].waitForExistence(timeout: 10), "no fish of the day on Hôm nay")
    app.openTab("Tìm kiếm")
    let tim = app.navigationBars.staticTexts["Tìm"].firstMatch
    XCTAssertTrue(tim.waitForExistence(timeout: 5), "no title on Tìm")
    XCTAssertLessThanOrEqual(tim.frame.minX, 20.5, "Tìm's title isn't big at the left: \(tim.frame)")
    // Drawn, not only there: Tìm's band, shown at rest, stood over it (Design, 17 Nov). So every title, and what else
    // a check could find there while nothing of it shows: the account button, Hôm nay's date, Tìm's field.
    app.largeTitleIsOnScreen("Tìm")
    XCTAssertTrue(app.searchFields.firstMatch.isHittable, "no search field on Tìm at rest")
    app.inked(app.searchFields.firstMatch, "Tìm's field at rest")
    app.inked(account(), "Tìm's account button")
    for tab in ["Hôm nay", "Khám phá", "Bể của tôi", "Đèn"] {
      app.openTab(tab)
      // Hôm nay's and Khám phá's in the page; the others iOS's, in the bar.
      let title = tab == "Hôm nay" || tab == "Khám phá" ? app.scrollViews.staticTexts[tab].firstMatch : app.navigationBars.staticTexts[tab].firstMatch
      XCTAssertTrue(title.waitForExistence(timeout: 5), "no title on \(tab)")
      XCTAssertLessThanOrEqual(title.frame.minX, 20.5, "\(tab)'s title isn't at the left: \(title.frame)")
      app.inked(title, "\(tab)'s title at rest", atLeast: 200)
      app.inked(account(), "\(tab)'s account button")
      if tab == "Hôm nay" {
        // The faintest words on the screen: read at a smaller step.
        let date = app.scrollViews.staticTexts.matching(NSPredicate(format: "label CONTAINS %@", "tháng")).firstMatch
        app.inked(date, "Hôm nay's date", apart: 30)
      }
    }
    // Scrolled: the small title in the bar, and Tìm's field under it, drawn. The search tab last: on iOS 26.5 (CI's) its
    // field takes the tab bar's place, and the other tabs aren't buttons there.
    for (tab, title) in [("Bể của tôi", "Bể của tôi"), ("Đèn", "Đèn"), ("Tìm kiếm", "Tìm")] {
      app.openTab(tab)
      app.swipeUp()
      app.inked(app.navigationBars.staticTexts[title].firstMatch, "\(title)'s title once scrolled")
      if title == "Tìm" { app.inked(app.searchFields.firstMatch, "Tìm's field once scrolled") }
    }
  }

  /// A list's title is drawn, not only there (a band shown at rest stood over Tìm's big title, 17 Nov): "Tất cả loài", from
  /// Khám phá's "Xem tất cả".
  func testAListsTitleIsDrawn() {
    let app = launch("-v2", "YES")
    app.launchForFlow()
    app.openTab("Khám phá")
    let more = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "Xem tất cả")).firstMatch
    XCTAssertTrue(more.waitForExistence(timeout: 5), "no Xem tất cả on Khám phá")
    more.tap()
    app.largeTitleIsOnScreen("Tất cả loài", big: false)
  }

  /// A page pushed from Khám phá has iOS's bar, its back button named "Khám phá"; back by the edge swipe, from a fish's page
  /// and from a group's, Khám phá has no bar and is where it was (spec-titles.md: no bar flashing on the way back).
  func testBackFromAPageKhamPhaHasNoBarAndIsWhereItWas() {
    let app = launch("-v2", "YES")
    app.launchForFlow()
    app.openTab("Khám phá")
    let heading = app.scrollViews.staticTexts["Khám phá"].firstMatch
    XCTAssertTrue(heading.waitForExistence(timeout: 5), "no heading on Khám phá")
    app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.7))
      .press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.6)), withVelocity: .slow, thenHoldForDuration: 0.3)
    let at = heading.frame.minY
    let neon = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "Cá neon")).firstMatch
    XCTAssertTrue(neon.waitForExistence(timeout: 5), "no Cá neon on Khám phá")
    neon.tap()
    let shown = app.descendants(matching: .any)["v2-species"]
    XCTAssertTrue(shown.waitForExistence(timeout: 5), "the fish's page didn't open")
    XCTAssertEqual(app.pageBack.label, "Khám phá", "the back button isn't Khám phá's")
    edgeSwipe(app, fast: false, at: offRows(app, 0.5))
    XCTAssertTrue(shown.waitForNonExistence(timeout: 5), "the edge swipe didn't go back")
    XCTAssertFalse(app.navigationBars.firstMatch.waitForExistence(timeout: 1), "Khám phá has a bar after the way back")
    XCTAssertEqual(heading.frame.minY, at, accuracy: 1, "Khám phá isn't where it was")
    // And from a group's page, a chip's.
    let tetra = app.buttons.matching(identifier: "v2-chip").matching(NSPredicate(format: "label BEGINSWITH %@", "Tetra")).firstMatch
    XCTAssertTrue(tetra.isHittable, "no Tetra chip in view")
    tetra.tap()
    let group = app.descendants(matching: .any)["v2-chip-page"]
    XCTAssertTrue(group.waitForExistence(timeout: 5), "the group's page didn't open")
    edgeSwipe(app, fast: false, at: offRows(app, 0.5))
    XCTAssertTrue(group.waitForNonExistence(timeout: 5), "the edge swipe didn't go back from the group's page")
    XCTAssertFalse(app.navigationBars.firstMatch.waitForExistence(timeout: 1), "Khám phá has a bar after the way back from a group")
    XCTAssertEqual(heading.frame.minY, at, accuracy: 1, "Khám phá isn't where it was after a group's page")
  }

  /// Back from a Hôm nay post, Hôm nay has no bar (spec-titles.md: no bar flashing on the way back).
  func testBackFromAHomNayPostHomNayHasNoBar() {
    // With animations on, as a reader closes it.
    let app = launch("-v2", "YES")
    app.launch()
    let card = app.buttons["v2-fish-of-the-day"]
    XCTAssertTrue(card.waitForExistence(timeout: 10), "no fish of the day on Hôm nay")
    let heading = app.scrollViews.staticTexts["Hôm nay"].firstMatch
    app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.7))
      .press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.6)), withVelocity: .slow, thenHoldForDuration: 0.3)
    let at = heading.frame.minY
    let shown = app.descendants(matching: .any)["v2-species"]
    // Closed by its ✕, then by the swipe from the left edge (spec-titles.md: either way, no bar, Hôm nay where it was).
    for way in ["its ✕", "the edge swipe"] {
      card.tap()
      XCTAssertTrue(shown.waitForExistence(timeout: 8), "the fish of the day didn't open (\(way))")
      if way == "its ✕" { app.navigationBars.buttons["BackButton"].tap() } else { edgeSwipe(app, .slow, at: offRows(app, 0.5)) }
      XCTAssertTrue(shown.waitForNonExistence(timeout: 5), "the post didn't close by \(way)")
      XCTAssertFalse(app.navigationBars.firstMatch.waitForExistence(timeout: 1), "Hôm nay has a bar after \(way)")
      XCTAssertEqual(heading.frame.minY, at, accuracy: 1, "Hôm nay isn't where it was after \(way)")
    }
  }

  /// A page's end stops above the fade over the tab bar: the last of Khám phá isn't dimmed for good.
  func testAPagesEndClearsTheFadeOverTheTabBar() {
    let app = launch("-v2", "YES")
    app.launchForFlow()
    app.openTab("Khám phá")
    let last = app.buttons["Thuật ngữ"]
    XCTAssertTrue(app.descendants(matching: .any)["v2-browse"].waitForExistence(timeout: 5), "no Khám phá")
    for _ in 0..<12 { app.swipeUp(velocity: .fast) }
    XCTAssertTrue(last.exists, "no last tile")
    let bar = app.tabBars.buttons["Khám phá"].frame.minY
    XCTAssertLessThanOrEqual(last.frame.maxY, bar - 30, "the page ends in the fade")
  }

  /// What's faded out under the bar can't be tapped: at the sizes that take the fade (AX3 and up, Design's ladder, 15 Nov;
  /// every size on iOS 26, 20 Nov), a tap under it, with a card behind, opens nothing. At the other sizes the page under
  /// the glass is seen, and live. On 26 at L, where the tap opened the card behind until the fade.
  @MainActor func testATapUnderTheTabBarOpensNothing() throws {
    let app = launch("-v2", "YES", "-UIPreferredContentSizeCategoryName", softEdgeHolds ? "UICTContentSizeCategoryAccessibilityXL" : "UICTContentSizeCategoryL")
    app.launchForFlow()
    // Hôm nay's cards drawn before one is sought behind the tap point.
    XCTAssertTrue(app.buttons["v2-fish-of-the-day"].waitForExistence(timeout: 10), "no fish of the day on Hôm nay")
    _ = try bottomTabBar(in: app)
    let tab = app.tabBars.buttons["Hôm nay"], appFrame = app.frame
    guard tab.waitForExistence(timeout: 10) else { return XCTFail("no Hôm nay") }
    let at = CGPoint(x: appFrame.minX + 100, y: tab.frame.maxY + 10)
    guard appFrame.contains(at) else { return XCTFail("no room to tap under the tab bar") }
    // A card of the page's behind that point: hidden by the fade, still in the accessibility tree.
    let card = app.cardAt(at)
    XCTAssertTrue(card, "no card behind the bar to tap")
    let calm = Pixels(XCUIScreen.main.screenshot())
    app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: at.x - appFrame.minX, dy: at.y - appFrame.minY)).tap()
    // A post's, a guide's and a fish's page each have a ⋯; Hôm nay has none.
    XCTAssertFalse(app.descendants(matching: .any)["page-more"].waitForExistence(timeout: 2), "a tap under the bar opened what's behind it")
    // Any page pushed over Hôm nay, "Xem tất cả"'s list too (no ⋯, and v2's pages no iOS back button), changes the screen
    // above the bar; a tap that opened nothing leaves it as it was.
    let now = Pixels(XCUIScreen.main.screenshot()), foot = tab.frame.minY - 40
    let bounds = calm.bounds.intersection(now.bounds)
    let left = max(appFrame.minX + 20, bounds.minX), right = min(appFrame.maxX - 20, bounds.maxX)
    let top = max(appFrame.minY + 120, bounds.minY), bottom = min(foot, bounds.maxY)
    let spots = stride(from: left, to: right, by: 12).flatMap { x in stride(from: top, to: bottom, by: 12).map { (x, $0) } }
    guard !spots.isEmpty else { return XCTFail("no screenshot pixels above the tab bar to compare") }
    let changed = Double(spots.filter { calm.at($0.0, $0.1).distance(to: now.at($0.0, $0.1)) > 30 }.count) / Double(spots.count)
    XCTAssertLessThan(changed, 0.05, "a tap under the bar opened a page over Hôm nay: \(changed) of the screen changed")
    XCTAssertTrue(tab.isSelected, "a tap under the bar left Hôm nay")
  }

  /// Khám phá's chips (Design's spec-chips.md): a row under the title, from its left edge, two or more whole at size L; the
  /// Cá section's group tiles gone; scrolled 600 points, no chip left. At the largest text the row is there too.
  func testKhamPhasChipsAreUnderItsTitleAndScrollAwayWithIt() {
    for size in [[], ["-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL"]] {
      let app = XCUIApplication()
      app.launchArguments = ["-AppleLanguages", "(vi)", "-AppleLocale", "vi_VN", "-fixed-handbook", "-fixed-pictures", "-reset-defaults",
                             "-v2", "YES"] + size
      app.launchForFlow()
      app.openTab("Khám phá")
      let title = app.scrollViews.staticTexts["Khám phá"].firstMatch, chips = app.buttons.matching(identifier: "v2-chip")
      XCTAssertTrue(chips.firstMatch.waitForExistence(timeout: 5), "no chips on Khám phá \(size)")
      let first = chips.firstMatch.frame
      XCTAssertGreaterThan(first.minY, title.frame.maxY, "the chips aren't under the title \(size)")
      XCTAssertEqual(first.minX, title.frame.minX, accuracy: 2, "the chips don't start at the title's left edge \(size)")
      // Each drawn (Design, 17 Nov), not only there: its pictures loaded.
      Thread.sleep(forTimeInterval: 1)
      if size.isEmpty {
        let whole = chips.allElementsBoundByIndex.filter { $0.frame.minX >= 0 && $0.frame.maxX <= app.frame.width }
        XCTAssertGreaterThanOrEqual(whole.count, 2, "fewer than two whole chips on the screen")
        // Tapped over 44 points, drawn at 38 (spec-chips.md).
        XCTAssertGreaterThanOrEqual(chips.firstMatch.frame.height, 43.5, "a chip's tap is under 44 points: \(chips.firstMatch.frame)")
        for c in whole {
          // At L: the picture 33 × 22, 8 in from the chip's left, the name 8 after it and 14 short of the right; Cá thử has
          // no photo, its name 14 in.
          let f = c.frame, pictured = !c.label.hasPrefix("Cá thử"), lead: CGFloat = pictured ? 8 + 33 + 8 : 14
          XCTAssertGreaterThan(app.ink(in: CGRect(x: f.minX + lead, y: f.midY - 9, width: f.width - lead - 14, height: 18)), 50,
                               "\(c.label): its name isn't drawn")
          if pictured {
            XCTAssertGreaterThan(app.spread(in: CGRect(x: f.minX + 10, y: f.midY - 9, width: 29, height: 18)), 40,
                                 "\(c.label): its picture is the chip's flat fill, not a photo")
          }
        }
      } else {
        // The chip the screen's edge cuts: its fill runs on to the edge, with no fade or dimming over it. Read just under
        // its top edge, above its picture and its name's marks.
        let w = app.frame.width
        // Read 60 points in from the edge, so on a chip that covers at least the last 80: where the edge cuts one nearer its
        // start (at the largest text, the third starts 40 from it), the row is drawn along till one does.
        let row = chips.firstMatch.frame.midY / app.frame.height
        if let near = chips.allElementsBoundByIndex.first(where: { $0.frame.minX >= w - 80 && $0.frame.minX < w }) {
          let by = near.frame.minX - (w - 140)
          app.coordinate(withNormalizedOffset: CGVector(dx: 0.7, dy: row))
            .press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.7, dy: row)).withOffset(CGVector(dx: -by, dy: 0)),
                   withVelocity: .slow, thenHoldForDuration: 0.5)
          Thread.sleep(forTimeInterval: 0.5)
        }
        if let cut = chips.allElementsBoundByIndex.first(where: { $0.frame.minX < w - 80 && $0.frame.maxX > w }) {
          let y = cut.frame.minY + 3, inside = app.greyAt(CGPoint(x: w - 60, y: y)), edge = app.greyAt(CGPoint(x: w - 2, y: y))
          XCTAssertLessThanOrEqual(abs(edge - inside), 4, "the chip the edge cuts fades or dims there: \(inside) inside, \(edge) at the edge")
        } else {
          XCTFail("no chip cut by the screen's edge at the largest text")
        }
      }
      XCTAssertFalse(app.buttons.matching(NSPredicate(format: "label MATCHES %@", ".*[0-9]+ loài")).firstMatch.exists, "a group's tile is still on Khám phá \(size)")
      for _ in 0..<3 {
        app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.8))
          .press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.57)), withVelocity: .slow, thenHoldForDuration: 0.3)
      }
      XCTAssertFalse(chips.allElementsBoundByIndex.contains { $0.isHittable }, "a chip stayed once scrolled \(size)")
      app.terminate()
    }
  }

  /// With no chips in the index (a phone's kept one from before them, offline), Khám phá opens as if the row never existed:
  /// no row, no empty strip and no gap under the title (Design, 16 Nov). The first shelf moves up by the row and the room
  /// around it, nothing less.
  func testKhamPhaWithNoChipsHasNoRowAndNoGap() {
    var gaps: [CGFloat] = []
    for more in [[], ["-no-chips"]] {
      let app = XCUIApplication()
      app.launchArguments = ["-AppleLanguages", "(vi)", "-AppleLocale", "vi_VN", "-fixed-handbook", "-reset-defaults", "-v2", "YES"] + more
      app.launchForFlow()
      app.openTab("Khám phá")
      let title = app.scrollViews.staticTexts["Khám phá"].firstMatch, shelf = app.scrollViews.staticTexts["Loài quen thuộc"].firstMatch
      XCTAssertTrue(shelf.waitForExistence(timeout: 5), "no fish shelf on Khám phá \(more)")
      XCTAssertEqual(app.descendants(matching: .any)["v2-chips"].exists, more.isEmpty, "the chips' row with \(more.isEmpty ? "chips" : "none")")
      gaps.append(shelf.frame.minY - title.frame.maxY)
      app.terminate()
    }
    // The row as drawn at size L (38), the 12 over it and the header's 4 between its title and what's under it: the whole
    // difference, with no strip or gap left (27.2, 17 Nov: 69.8 against 19.8 with 8 over it).
    XCTAssertEqual(gaps[0] - gaps[1], 38 + 12 + 4, accuracy: 2, "Khám phá with no chips keeps room under its title: \(gaps)")
  }

  /// What a chip opens (spec-chips.md): a group of one page and no guide, that page; one with a guide, a pushed page under
  /// the chip's name with iOS's back button, whose photo the chip shows, a wide card (not the grid), then its guides and
  /// video guides; from six pages, the grid.
  func testAChipOpensItsGroupAsItsSizeSays() {
    // Square photos, as many are: a 3:2 card covers with one, some of it laid out above and below the card (Design, 17
    // Nov: the first card's photo took the taps of the photo line above it, which opened that card's fish).
    let app = launch("-v2", "YES", "-equipment", "-fixed-pictures", "-square-pictures")
    app.launchForFlow()
    app.openTab("Khám phá")
    func chip(_ name: String) -> XCUIElement { app.buttons.matching(identifier: "v2-chip").matching(NSPredicate(format: "label BEGINSWITH %@", name)).firstMatch }
    XCTAssertTrue(chip("Dĩa").waitForExistence(timeout: 5), "no Dĩa chip")
    chip("Dĩa").tap()
    XCTAssertTrue(app.descendants(matching: .any)["v2-species"].waitForExistence(timeout: 5), "a group of one page didn't open it")
    app.leavePage()
    chip("Tetra").tap()
    let page = app.descendants(matching: .any)["v2-chip-page"]
    XCTAssertTrue(page.waitForExistence(timeout: 5), "the chip's page didn't open")
    XCTAssertEqual(app.descendants(matching: .any).matching(identifier: "v2-chip-page").count, 1, "the chip's page's name is on more than the page")
    XCTAssertTrue(app.navigationBars["Tetra"].exists, "the chip's page isn't under its name")
    XCTAssertTrue(app.pageBack.exists, "no back button on the chip's page")
    XCTAssertTrue(app.staticTexts["1 trang · 1 bài viết"].exists, "the chip's page doesn't say what it holds")
    // Whose photo the chip shows, named, and opening that fish's page (the chief, 15 Nov).
    let photoOf = app.links["v2-chip-photo-of"]
    XCTAssertEqual(photoOf.label, "Ảnh đại diện nhóm: Cá neon", "the chip's page doesn't name whose photo it shows")
    // Drawn: its big title, and the fish's name in the tint, not only a link that's there (Design, 17 Nov).
    app.largeTitleIsOnScreen("Tetra")
    XCTAssertGreaterThan(app.tinted(in: photoOf.frame), 30, "the photo line's fish isn't in the tint")
    // Tapped 10 points above its words, in the reach of its 44-point tap (its frame holds the reach: 12 each side).
    photoOf.coordinate(withNormalizedOffset: CGVector(dx: 0.3, dy: 0)).withOffset(CGVector(dx: 0, dy: 2)).tap()
    XCTAssertTrue(app.descendants(matching: .any)["v2-species"].waitForExistence(timeout: 5), "the photo's fish didn't open")
    app.leavePage()
    XCTAssertTrue(page.waitForExistence(timeout: 5), "not back on the chip's page")
    // The grid has the list's filter; wide cards have none.
    XCTAssertFalse(app.buttons["filter"].exists, "a group of one page in the grid")
    XCTAssertTrue(app.staticTexts["Bài viết"].exists && app.staticTexts["Video"].exists, "no guides or video guides under the group")
    app.leavePage()
    // The fish the site names (`imgOf`), not the group's first: Cá nhỏ's photo is its second page's, Cá ngựa vằn.
    chip("Cá nhỏ").tap()
    XCTAssertTrue(page.waitForExistence(timeout: 5), "Cá nhỏ's page didn't open")
    XCTAssertEqual(photoOf.label, "Ảnh đại diện nhóm: Cá ngựa vằn", "Cá nhỏ's page names another fish than its photo's")
    // A small group's wide card: one stop for VoiceOver, the row under its photo, and its photo drawn above that row.
    let neon = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "Cá neon"))
    XCTAssertEqual(neon.count, 1, "a wide card is \(neon.count) stops for VoiceOver, not one")
    let row = neon.firstMatch.frame, side = app.frame.width - 40
    XCTAssertGreaterThan(app.spread(in: CGRect(x: 36, y: row.minY - 10 - side * 2 / 3 + 16, width: side - 32, height: side * 2 / 3 - 32)), 40,
                         "the wide card's photo isn't drawn")
    // A member with no photo: its row alone, with no grey box over it (Design, 17 Nov): its row under the last one's, not a
    // photo's height further down.
    let bare = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "Cá thử 1")).firstMatch
    let above = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "Cá ngựa vằn")).firstMatch
    XCTAssertTrue(bare.exists && above.exists, "no Cá thử 1 or Cá ngựa vằn on Cá nhỏ's page")
    XCTAssertLessThan(bare.frame.minY - above.frame.maxY, 60, "a member with no photo has a photo's box: \(above.frame) then \(bare.frame)")
    let count = app.staticTexts["3 trang"].firstMatch.frame
    photoOf.tap()
    let fish = app.descendants(matching: .any)["v2-species"]
    XCTAssertTrue(fish.waitForExistence(timeout: 5), "the photo's fish didn't open")
    XCTAssertTrue(fish.staticTexts["Cá ngựa vằn"].firstMatch.exists, "the photo's line opened another fish than Cá ngựa vằn")
    app.leavePage()
    XCTAssertTrue(page.waitForExistence(timeout: 5), "not back on Cá nhỏ's page")
    // As it was left: its big title back and drawn, its lines where they were (Design, 17 Nov: Dĩa's came back 60 points
    // up, its title folded into the bar).
    app.largeTitleIsOnScreen("Cá nhỏ")
    XCTAssertEqual(app.staticTexts["3 trang"].firstMatch.frame.minY, count.minY, accuracy: 1, "Cá nhỏ's page isn't where it was after back")
    // Scrolled: its title small in the bar, drawn.
    app.swipeUp()
    app.inked(app.navigationBars.staticTexts["Cá nhỏ"].firstMatch, "Cá nhỏ's title once scrolled")
    app.leavePage()
    // Along the row, at its own height, till the last chip is whole.
    let many = chip("Cá thử"), y = many.frame.midY / app.frame.height
    repeatUntil(many.frame.maxX <= app.frame.width, times: 4) {
      app.coordinate(withNormalizedOffset: CGVector(dx: 0.8, dy: y))
        .press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.3, dy: y)), withVelocity: .slow, thenHoldForDuration: 0.2)
    }
    many.tap()
    XCTAssertTrue(app.buttons["filter"].waitForExistence(timeout: 5), "a group of eight pages not in the grid")
    XCTAssertFalse(app.links["v2-chip-photo-of"].exists, "a chip with no photo names one")
  }


  /// A chip whose photo is a breed's (the site's Dĩa: the pigeon blood's): its line names the breed and opens the breed's
  /// own page, not its species' (Design, 17 Nov). Square photos: the species' card under the line overflows its box, as
  /// Dĩa's did on the site.
  func testABreedsPhotoLineOpensTheBreedsPage() {
    let app = launch("-v2", "YES", "-breeds", "-fixed-pictures", "-square-pictures")
    app.launchForFlow()
    app.openTab("Khám phá")
    let dia = app.buttons.matching(identifier: "v2-chip").matching(NSPredicate(format: "label BEGINSWITH %@", "Dĩa,")).firstMatch
    XCTAssertTrue(dia.waitForExistence(timeout: 5), "no Dĩa chip")
    dia.tap()
    let line = app.links["v2-chip-photo-of"]
    XCTAssertTrue(line.waitForExistence(timeout: 5), "Dĩa's page names no photo")
    XCTAssertEqual(line.label, "Ảnh đại diện nhóm: Cá đĩa Pigeon Blood", "Dĩa's line doesn't name the breed")
    line.tap()
    let fish = app.descendants(matching: .any)["v2-species"]
    XCTAssertTrue(fish.waitForExistence(timeout: 5), "the line opened no page")
    XCTAssertTrue(fish.staticTexts["Cá đĩa Pigeon Blood"].firstMatch.exists, "Dĩa's line opened another page than the breed's")
  }

  /// A group's page is back as it was left, from a fish's page opened by its row (Design, 17 Nov: Dĩa's came back 55
  /// points up, its big title folded into the bar): its title big and drawn, its lines where they were.
  func testAGroupsPageIsBackAsItWasLeft() {
    // `-equipment`: Cá nhỏ's third page, Cá thử 1, is one of the kit's fish.
    let app = launch("-v2", "YES", "-equipment", "-fixed-pictures", "-square-pictures")
    app.launchForFlow()
    app.openTab("Khám phá")
    let chip = app.buttons.matching(identifier: "v2-chip").matching(NSPredicate(format: "label BEGINSWITH %@", "Cá nhỏ")).firstMatch
    XCTAssertTrue(chip.waitForExistence(timeout: 5), "no Cá nhỏ chip")
    chip.tap()
    XCTAssertTrue(app.descendants(matching: .any)["v2-chip-page"].waitForExistence(timeout: 5), "Cá nhỏ's page didn't open")
    let count = app.staticTexts["3 trang"].firstMatch
    XCTAssertTrue(count.waitForExistence(timeout: 5), "Cá nhỏ's page doesn't say what it holds")
    let at = count.frame.minY
    app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "Cá neon")).firstMatch.tap()
    XCTAssertTrue(app.descendants(matching: .any)["v2-species"].waitForExistence(timeout: 5), "the fish's page didn't open")
    app.leavePage()
    XCTAssertTrue(count.waitForExistence(timeout: 5), "not back on Cá nhỏ's page")
    Thread.sleep(forTimeInterval: 0.5)
    app.largeTitleIsOnScreen("Cá nhỏ")
    XCTAssertEqual(count.frame.minY, at, accuracy: 1, "Cá nhỏ's page isn't where it was left")
  }

  func testAPageReadIsOnOneShelfOfKhamPha() {
    let app = launch("-v2", "YES")
    app.launchForFlow()
    app.openTab("Khám phá")
    let neon = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "Cá neon"))
    XCTAssertTrue(neon.firstMatch.waitForExistence(timeout: 5), "no Cá neon on Khám phá")
    neon.firstMatch.tap()
    XCTAssertTrue(app.descendants(matching: .any)["v2-species"].waitForExistence(timeout: 5), "the fish's page didn't open")
    app.leavePage()
    XCTAssertTrue(neon.firstMatch.waitForExistence(timeout: 5), "not back on Khám phá")
    XCTAssertEqual(neon.count, 1, "Cá neon is on two shelves")
  }

  func testAPageJustReadTakesItsPlaceOnKhamPhaOnlyNextTime() {
    let app = launch("-v2", "YES")
    app.launchForFlow()
    app.openTab("Khám phá")
    let neon = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "Cá neon")).firstMatch
    XCTAssertTrue(neon.waitForExistence(timeout: 5), "no Cá neon on Khám phá")
    XCTAssertFalse(app.staticTexts["Đọc gần đây"].exists, "something read already")
    neon.tap()
    XCTAssertTrue(app.descendants(matching: .any)["v2-species"].waitForExistence(timeout: 5), "the fish's page didn't open")
    app.leavePage()
    XCTAssertTrue(neon.waitForExistence(timeout: 5), "not back on Khám phá")
    // The shelves stay as they were on coming back.
    XCTAssertFalse(app.staticTexts["Đọc gần đây"].exists, "the shelves moved on coming back")
    app.openTab("Hôm nay")
    app.openTab("Khám phá")
    XCTAssertTrue(app.staticTexts["Đọc gần đây"].waitForExistence(timeout: 5), "it never took its place")
  }

  /// "Đọc gần đây" shows the 30 pages read last, and its "Xem tất cả" every page kept, newest first (the owner, 15 Nov:
  /// "Increase display of recently view to 30. Recording of recently viewed need to be big too").
  func testReadLastShowsThe30ReadLastAndItsListAllOfThem() {
    let app = launch("-v2", "YES", "-familiar", "40", "-read-familiar", "35")
    app.launchForFlow()
    app.openTab("Khám phá")
    let title = app.staticTexts["Đọc gần đây"]
    XCTAssertTrue(title.waitForExistence(timeout: 5), "no Đọc gần đây")
    // A fish by its name alone, as a row reads it ("Cá quen 1, Genus…"): "Cá quen 1" isn't "Cá quen 10".
    func fish(_ name: String, in q: XCUIElementQuery) -> XCUIElement {
      q.matching(NSPredicate(format: "label == %@ OR label BEGINSWITH %@", name, name + ",")).firstMatch
    }
    let newest = fish("Cá quen 35", in: app.buttons)
    XCTAssertTrue(newest.exists, "the last read isn't first")
    // The row, paged to its end a column at a time: its 30th is the 6th read, and the 5th isn't in it. Its three rows of
    // cards, by height, from the first; the shelves below hold the fish the row doesn't.
    // The row's pitch from its first two, as the cards' own frames are shorter than a row.
    let second = fish("Cá quen 34", in: app.buttons)
    XCTAssertTrue(second.exists, "no second read in the row")
    let y = newest.frame.midY, pitch = abs(second.frame.midY - y)
    let top = y - pitch / 2, bottom = y + 2.5 * pitch
    func inRow(_ e: XCUIElement) -> Bool { e.exists && e.frame.midY > top && e.frame.midY < bottom }
    let thirtieth = fish("Cá quen 6", in: app.buttons)
    let shown = { inRow(thirtieth) && app.frame.contains(thirtieth.frame) }
    for _ in 0..<14 where !shown() {
      app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: app.frame.width * 0.85, dy: y))
        .press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: app.frame.width * 0.15, dy: y)),
               withVelocity: .default, thenHoldForDuration: 0.1)
    }
    XCTAssertTrue(shown(), "the row doesn't reach its 30th, the 6th read")
    XCTAssertFalse(inRow(fish("Cá quen 5", in: app.buttons)), "a 31st in the row")
    let more = app.buttons.matching(NSPredicate(format: "label == %@", "Xem tất cả")).allElementsBoundByIndex
      .first { abs($0.frame.midY - title.frame.midY) < 30 }
    XCTAssertNotNil(more, "no Xem tất cả beside Đọc gần đây")
    more?.tap()
    let list = app.descendants(matching: .any)["recent"]
    XCTAssertTrue(list.waitForExistence(timeout: 5), "its list didn't open")
    XCTAssertEqual(app.descendants(matching: .any).matching(identifier: "recent").count, 1, "the list's name is on more than the list")
    let rows = list.descendants(matching: .any).matching(identifier: "item")
    XCTAssertTrue(rows.firstMatch.waitForExistence(timeout: 5), "an empty list")
    // Newest first, from the top.
    // A row can answer twice to `item` (its link and its words): each name once, in order from the top.
    var names: [String] = []
    for e in rows.allElementsBoundByIndex.filter({ app.frame.contains($0.frame) }).sorted(by: { $0.frame.minY < $1.frame.minY }) {
      let name = e.label.components(separatedBy: ",")[0]
      if names.last != name { names.append(name) }
    }
    let firstThree = Array(names.prefix(3))
    XCTAssertEqual(firstThree, ["Cá quen 35", "Cá quen 34", "Cá quen 33"], "the list isn't newest first")
    // Past the row's 30: the first one read, the 35th from the newest.
    let first = fish("Cá quen 1", in: rows)
    for _ in 0..<8 where !first.exists { list.swipeUp() }
    XCTAssertTrue(first.exists, "the list stops short of what's kept")
  }

  /// A page just opened (`opened` comes), read down to its end: nowhere a row to v1's whole page.
  private func readWhole(_ app: XCUIApplication, _ page: String, opened: XCUIElement) {
    XCTAssertTrue(opened.waitForExistence(timeout: 5), "\(page) didn't open as it should")
    let row = app.descendants(matching: .any)
      .matching(NSPredicate(format: "identifier == 'v2-full-page' OR label CONTAINS[c] 'xem trang đầy đủ'")).firstMatch
    for _ in 0..<8 {
      XCTAssertFalse(row.exists, "a row to the whole page on \(page)")
      app.swipeUp(velocity: .fast)
    }
    XCTAssertFalse(row.exists, "a row to the whole page at the end of \(page)")
  }

  /// Back a page: v2's own button on its page, iOS's on another.
  /// "thêm" at the end of this text: the page has one in each folded part.
  private func openFold(_ app: XCUIApplication, of paragraph: XCUIElement) {
    reveal(app, paragraph)
    let more = folds(app).allElementsBoundByIndex.first { $0.staticTexts.firstMatch.label == paragraph.label }.flatMap { moreOnItsLastLine(app, $0) }
    guard let more else { return XCTFail("no thêm in \(paragraph.label)") }
    reveal(app, more)
    more.tap()
  }

  /// The texts folds end in, as the eye sees them: the lines shown, not the text cut a line further.
  private func folds(_ app: XCUIApplication) -> XCUIElementQuery {
    app.descendants(matching: .any).matching(identifier: "v2-folded")
  }

  /// The fold's "thêm", where the App Store has its "more": its right edge on the column's, 20 points in, and its middle on
  /// the last line shown.
  private func moreOnItsLastLine(_ app: XCUIApplication, _ folded: XCUIElement) -> XCUIElement? {
    let more = folded.buttons["v2-more"]
    guard more.exists else { return nil }
    let edge = abs(more.frame.maxX - (app.frame.width - 20)) <= 1
    let onLast = more.frame.midY <= folded.frame.maxY && more.frame.midY >= folded.frame.maxY - 26
    return edge && onLast ? more : nil
  }

  /// How much a box of the screen differs from its own ground, on average: its words' ink, 0 for none.
  private func ink(_ shot: CGImage, _ app: XCUIApplication, _ box: CGRect) -> Double {
    let scale = CGFloat(shot.width) / app.frame.width
    guard let crop = shot.cropping(to: CGRect(x: box.minX * scale, y: box.minY * scale, width: box.width * scale, height: box.height * scale).integral)
    else { return 0 }
    let w = crop.width, h = crop.height
    var px = [UInt8](repeating: 0, count: w * h * 4)
    guard let ctx = CGContext(data: &px, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4, space: CGColorSpace(name: CGColorSpace.sRGB)!,
                              bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue) else { return 0 }
    ctx.draw(crop, in: CGRect(x: 0, y: 0, width: w, height: h))
    func gray(_ i: Int) -> Double { (0.2126 * Double(px[i]) + 0.7152 * Double(px[i + 1]) + 0.0722 * Double(px[i + 2])) / 255 }
    var often: [Int: Int] = [:]
    for i in stride(from: 0, to: px.count, by: 4) { often[Int(gray(i) * 255), default: 0] += 1 }
    guard let ground = often.max(by: { $0.value < $1.value })?.key else { return 0 }
    var sum = 0.0
    for i in stride(from: 0, to: px.count, by: 4) { sum += abs(gray(i) - Double(ground) / 255) }
    return sum / Double(w * h)
  }

  private func goBack(_ app: XCUIApplication) {
    app.leavePage()
  }

  /// The neon's page on v2, opened from a link.
  private func openNeon(_ args: String...) -> XCUIApplication {
    let app = XCUIApplication()
    app.launchArguments = ["-AppleLanguages", "(vi)", "-AppleLocale", "vi_VN", "-fixed-handbook", "-reset-defaults", "-v2", "YES"] + args
    app.launchForFlow()
    XCTAssertTrue(app.buttons["v2-fish-of-the-day"].waitForExistence(timeout: 10), "no fish of the day on Hôm nay")
    follow(app, URL(string: "aquatome://open?url=" + "https://aquatome.com/ca/ca-neon/".addingPercentEncoding(withAllowedCharacters: .alphanumerics)!)!)
    XCTAssertTrue(app.descendants(matching: .any)["v2-species"].waitForExistence(timeout: 5), "the fish's page didn't open")
    return app
  }

  /// Scrolled into view half a screen at a time, without a fling, so no part is scrolled past; only down, so parts found
  /// one after another are in that order on the page.
  private func reveal(_ app: XCUIApplication, _ e: XCUIElement) {
    repeatUntil(e.exists && e.isHittable, times: 30) {
      app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.7))
        .press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.3)), withVelocity: .fast,
               thenHoldForDuration: 0.1)
    }
    XCTAssertTrue(e.exists && e.isHittable, "\(e) not found")
  }

  /// The neon's page, signed in as the owner (the stand-in Apple's, `-fake-owner`); `animated`, as a reader sees it.
  private func ownersNeon(animated: Bool = false, _ args: String...) -> XCUIApplication {
    let app = XCUIApplication()
    app.launchArguments = ["-AppleLanguages", "(vi)", "-AppleLocale", "vi_VN", "-fixed-handbook", "-reset-defaults", "-v2", "YES",
                           "-fake-accounts", "on", "-reset-fake-server", "-fake-owner", "ui-apple"] + args
    if animated { app.launch() } else { app.launchForFlow() }
    XCTAssertTrue(app.buttons["v2-fish-of-the-day"].waitForExistence(timeout: 10), "no fish of the day on Hôm nay")
    app.openAccount()
    app.scrollToAndTap("apple-sign-in")
    XCTAssertTrue(app.descendants(matching: .any)["owner-dashboard"].waitForExistence(timeout: 20), "not the owner")
    app.closeAccount()
    follow(app, URL(string: "aquatome://open?url=" + "https://aquatome.com/ca/ca-neon/".addingPercentEncoding(withAllowedCharacters: .alphanumerics)!)!)
    XCTAssertTrue(app.descendants(matching: .any)["v2-species"].waitForExistence(timeout: 5), "the fish's page didn't open")
    return app
  }

  /// Dragged, without a fling, until its top is `y` points down the screen.
  private func bring(_ app: XCUIApplication, _ e: XCUIElement, to y: CGFloat) {
    for _ in 0..<12 {
      let dy = e.frame.minY - y
      if abs(dy) < 24 { return }
      let from = app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.6))
      from.press(forDuration: 0.05, thenDragTo: from.withOffset(CGVector(dx: 0, dy: -max(-300, min(300, dy)))), withVelocity: .slow,
                 thenHoldForDuration: 0.3)
    }
  }

  /// A link opened by the system to the running app (`XCUIApplication.open` launches it anew), past the system's question.
  private func follow(_ app: XCUIApplication, _ url: URL) {
    XCUIDevice.shared.system.open(url)
    let ask = XCUIApplication(bundleIdentifier: "com.apple.springboard").alerts.firstMatch
    if ask.waitForExistence(timeout: 2) { ask.buttons.element(boundBy: ask.buttons.count - 1).tap() }
    XCTAssertTrue(app.wait(for: .runningForeground, timeout: 5), "the app isn't in front")
  }
}

/// A screenshot's colours, by the screen's points.
private struct Pixels {
  struct RGB: CustomStringConvertible {
    let r, g, b: Double
    func distance(to o: RGB) -> Double { max(abs(r - o.r), abs(g - o.g), abs(b - o.b)) }
    private var luminance: Double {
      func lin(_ c: Double) -> Double { let x = c / 255; return x <= 0.04045 ? x / 12.92 : pow((x + 0.055) / 1.055, 2.4) }
      return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
    }
    var contrastWithWhite: Double { 1.05 / (luminance + 0.05) }
    func contrast(against background: RGB) -> Double {
      let a = luminance, b = background.luminance
      return (max(a, b) + 0.05) / (min(a, b) + 0.05)
    }
    var description: String { "(\(Int(r)), \(Int(g)), \(Int(b)))" }
  }

  private let bitmap: CGContext
  private let scale: CGFloat
  var bounds: CGRect { CGRect(x: 0, y: 0, width: CGFloat(bitmap.width) / scale, height: CGFloat(bitmap.height) / scale) }

  init(_ shot: XCUIScreenshot) {
    let cg = shot.image.cgImage!
    scale = shot.image.scale
    bitmap = CGContext(data: nil, width: cg.width, height: cg.height, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(),
                       bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
    bitmap.draw(cg, in: CGRect(x: 0, y: 0, width: cg.width, height: cg.height))
  }

  func at(_ x: CGFloat, _ y: CGFloat) -> RGB { pixel(Int(x * scale), Int(y * scale)) }

  func contrast(in area: CGRect, against background: RGB) -> Double {
    let frame = area.intersection(bounds)
    guard !frame.isEmpty else { return 1 }
    let x = Int(frame.minX * scale)..<Int(frame.maxX * scale)
    let y = Int(frame.minY * scale)..<Int(frame.maxY * scale)
    var strongest = 1.0
    for row in y {
      for col in x { strongest = max(strongest, pixel(col, row).contrast(against: background)) }
    }
    return strongest
  }


  private func pixel(_ x: Int, _ y: Int) -> RGB {
    let bytes = bitmap.data!.assumingMemoryBound(to: UInt8.self), o = y * bitmap.bytesPerRow + x * 4
    return RGB(r: Double(bytes[o]), g: Double(bytes[o + 1]), b: Double(bytes[o + 2]))
  }

  /// A card's round mark in `area`, in points: its circle, white at 18 % on the card's ground (read at `groundX`, left of
  /// it, on each line), the largest solid run of that tone; and its symbol, the white joined to what's white inside the
  /// circle, all of it, so a symbol out past its circle shows as one.
  func mark(in area: CGRect, groundX: CGFloat) -> (circle: CGRect, symbol: CGRect)? {
    let s = scale, x0 = max(Int(area.minX * s), 0), x1 = min(Int(area.maxX * s), bitmap.width - 1)
    let y0 = max(Int(area.minY * s), 0), y1 = min(Int(area.maxY * s), bitmap.height - 1), gx = Int(groundX * s)
    guard x1 > x0 + 4, y1 > y0 + 4 else { return nil }
    let w = x1 - x0 + 1, h = y1 - y0 + 1
    var tone = [Bool](repeating: false, count: w * h)
    for y in 0..<h {
      let g = pixel(gx, y + y0), c = RGB(r: g.r * 0.82 + 255 * 0.18, g: g.g * 0.82 + 255 * 0.18, b: g.b * 0.82 + 255 * 0.18)
      for x in 0..<w where pixel(x + x0, y + y0).distance(to: c) < 18 { tone[y * w + x] = true }
    }
    // Solid: the tone on a pixel and the eight round it, not a letter's soft edge.
    var solid = [Bool](repeating: false, count: w * h)
    for y in 1..<(h - 1) {
      for x in 1..<(w - 1) { solid[y * w + x] = (-1...1).allSatisfy { dy in (-1...1).allSatisfy { dx in tone[(y + dy) * w + x + dx] } } }
    }
    typealias Box = (minX: Int, minY: Int, maxX: Int, maxY: Int)
    func run(from start: [Int], _ inside: (Int) -> Bool, _ seen: inout [Bool]) -> (n: Int, box: Box) {
      var stack = start, n = 0, box: Box = (.max, .max, .min, .min)
      for i in start { seen[i] = true }
      while let j = stack.popLast() {
        n += 1
        let x = j % w, y = j / w
        box = (min(box.minX, x), min(box.minY, y), max(box.maxX, x), max(box.maxY, y))
        for (nx, ny) in [(x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)] where nx >= 0 && ny >= 0 && nx < w && ny < h {
          let k = ny * w + nx
          if !seen[k] && inside(k) { seen[k] = true; stack.append(k) }
        }
      }
      return (n, box)
    }
    var seen = [Bool](repeating: false, count: w * h), circle: (n: Int, box: Box)?
    for i in solid.indices where solid[i] && !seen[i] {
      let r = run(from: [i], { solid[$0] }, &seen)
      if r.n > (circle?.n ?? 0) { circle = r }
    }
    guard let c = circle?.box else { return nil }
    func white(_ k: Int) -> Bool { let p = pixel(k % w + x0, k / w + y0); return min(p.r, p.g, p.b) > 225 }
    let inner = (c.minY...c.maxY).flatMap { y in (c.minX...c.maxX).map { y * w + $0 } }.filter(white)
    guard !inner.isEmpty else { return nil }
    var seenWhite = [Bool](repeating: false, count: w * h)
    let symbol = run(from: inner, white, &seenWhite).box
    func points(_ b: Box) -> CGRect {
      CGRect(x: CGFloat(b.minX + x0) / s, y: CGFloat(b.minY + y0) / s, width: CGFloat(b.maxX - b.minX + 1) / s, height: CGFloat(b.maxY - b.minY + 1) / s)
    }
    return (points(c), points(symbol))
  }
}

private extension XCUIElement {
  /// Taps at the end of the text, deletes it all (a few more times than it has letters: the first key can be lost while
  /// the field takes focus), then types.
  func clearAndType(_ text: String) {
    let old = value as? String ?? ""
    coordinate(withNormalizedOffset: CGVector(dx: 0.98, dy: 0.5)).tap()
    typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: old.count + 3) + text)
  }
}
