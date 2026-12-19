import UIKit
import XCTest

/// The chat screen on the stand-in server (FakeChat: the contract's recorded answers, an event every half second): from a
/// fish's page and from fish ID's result, signed in from the screen; the wait, its steps, the fold and the text as the
/// answer streams; each way a question doesn't go (the day used, offline, too long) leaving it in the box; each way an
/// answer fails, asked again under the same bubble; leaving mid-answer and coming back; a conversation that has ended
/// going on in a new one; starting over; the blocks under an answer. Hidden while the server says chat is off.
final class ChatFlowTests: XCTestCase {
  override func setUp() { continueAfterFailure = false }

  /// From a fish's page: signed in on the screen, a starter asked; the wait and its steps, then the steps folded into the
  /// pages read, the text, and the next questions.
  func testAFishsPageAsksAndTheAnswerComesInAfterItsSteps() {
    // An event every 3 s: the wait and its steps stay long enough to be seen.
    let app = launch("-chat-slow")
    openChat(app)
    XCTAssertTrue(element(app, "chat-about").label.contains("Về: Cá neon"), element(app, "chat-about").label)
    XCTAssertTrue(element(app, "chat-about").label.contains("Paracheirodon innesi"), "no Latin name: \(element(app, "chat-about").label)")
    XCTAssertFalse(app.tabBars.firstMatch.isHittable, "the tab bar on the chat")
    XCTAssertTrue(app.staticTexts["Hỏi gì về cá neon?"].exists, "no empty screen's question")
    // No answer on this phone yet: who answers, in full.
    XCTAssertTrue(app.staticTexts["Claude (AI của Anthropic) trả lời theo cẩm nang AquaTome, chỗ nào cẩm nang chưa nói đến thì dùng kiến thức chung về nuôi cá."].exists, "not the whole line about who answers")
    signIn(app)
    let starter = app.buttons.matching(identifier: "chat-chip").firstMatch
    XCTAssertTrue(starter.waitForExistence(timeout: 5), "no starters after signing in")
    // One to a row, down the left.
    let starters = app.buttons.matching(identifier: "chat-chip")
    XCTAssertEqual(starters.count, 3)
    XCTAssertEqual(starters.element(boundBy: 0).frame.minX, starters.element(boundBy: 1).frame.minX, accuracy: 1, "the starters not down the left")
    XCTAssertGreaterThan(starters.element(boundBy: 1).frame.minY, starters.element(boundBy: 0).frame.maxY, "two starters on a row")
    let asked = starter.label
    starter.tap()
    XCTAssertTrue(app.staticTexts["chat-question"].waitForExistence(timeout: 5), "no question's bubble")
    XCTAssertEqual(app.staticTexts["chat-question"].label, "Bạn hỏi: \(asked)")
    XCTAssertTrue(element(app, "chat-wait").waitForExistence(timeout: 5), "no wait")
    XCTAssertTrue(app.staticTexts["Thường mất chưa tới nửa phút."].exists, "no wait's line under the box")
    XCTAssertTrue(element(app, "chat-step").waitForExistence(timeout: 5), "no step while waiting")
    // The text starts: the steps fold into the pages read; the wait goes.
    let fold = app.buttons["chat-fold"]
    XCTAssertTrue(fold.waitForExistence(timeout: 20), "the steps didn't fold")
    XCTAssertTrue(fold.label.contains("Đã đọc 2 trang trong cẩm nang"), fold.label)
    XCTAssertFalse(element(app, "chat-wait").exists, "still waiting with the text in")
    // No piece for 0.3 s before done: the spinner, with no words, under the last line; gone once the answer is whole.
    XCTAssertTrue(element(app, "chat-pause").waitForExistence(timeout: 5), "no spinner while nothing comes")
    let answer = element(app, "chat-answer")
    XCTAssertTrue(answer.waitForExistence(timeout: 20), "no whole answer")
    XCTAssertFalse(element(app, "chat-pause").exists, "the spinner stayed under the whole answer")
    XCTAssertTrue(answer.staticTexts.firstMatch.label.hasPrefix("Cá neon xanh dễ nuôi"), answer.staticTexts.firstMatch.label)
    XCTAssertTrue(app.buttons.matching(identifier: "chat-chip").firstMatch.waitForExistence(timeout: 5), "no next questions")
    // The fold opened lists the steps again, a page read opening that page.
    fold.tap()
    XCTAssertTrue(app.buttons.matching(NSPredicate(format: "label == 'Đã đọc Cá neon xanh'")).firstMatch.waitForExistence(timeout: 5),
                  "the fold doesn't list the pages read")
    XCTAssertEqual(app.staticTexts.matching(identifier: "chat-question").count, 1)
  }

  /// The largest text, the keyboard up for a draft while waiting: as the first words come, the question goes back under
  /// the bar, as with the keyboard down, and the draft stays in the box.
  func testAtTheLargestTextTheFirstWordsPinTheQuestionWithTheKeyboardUp() {
    let app = launch("-chat-slow", "-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL")
    openChat(app)
    signIn(app)
    ask(app, "Neon sống bao lâu?")
    XCTAssertTrue(element(app, "chat-wait").waitForExistence(timeout: 10), "no wait")
    let box = element(app, "chat-box")
    box.tap()
    box.typeText("Còn tép")
    XCTAssertTrue(app.buttons["chat-fold"].waitForExistence(timeout: 30), "the text didn't start")
    let bar = app.navigationBars.firstMatch, bubble = app.staticTexts["chat-question"]
    let pinned = XCTNSPredicateExpectation(predicate: NSPredicate { _, _ in abs(bubble.frame.minY - bar.frame.maxY) < 44 }, object: nil)
    XCTAssertEqual(XCTWaiter().wait(for: [pinned], timeout: 3), .completed,
                   "the question isn't under the bar: its top at \(bubble.frame.minY), the bar's end at \(bar.frame.maxY)")
    XCTAssertEqual(box.value as? String, "Còn tép", "the draft left the box")
  }

  /// "Báo sai" under a finished answer: a reason, sent, and the control saying so instead of being a button.
  func testAWrongAnswerIsReportedAndSaysSo() {
    let app = launch()
    openReportSheet(app)
    let reason = element(app, "chat-report-reason")
    XCTAssertTrue(reason.waitForExistence(timeout: 5), "no sheet")
    reason.tap()
    reason.typeText("Sai số lít")
    app.buttons["chat-report-send"].tap()
    let done = element(app, "chat-reported")
    XCTAssertTrue(done.waitForExistence(timeout: 5), "not said to be reported")
    XCTAssertEqual(done.label, "Đã báo")
    XCTAssertFalse(app.buttons["chat-report"].exists, "still a button")
    XCTAssertFalse(reason.exists, "the sheet stayed")
  }

  /// A report that fails keeps the sheet and says to send again.
  func testAReportThatFailsCanBeSentAgain() {
    let app = launch("-chat-report-fails")
    openReportSheet(app)
    let send = app.buttons["chat-report-send"]
    XCTAssertTrue(send.waitForExistence(timeout: 5), "no sheet")
    send.tap()
    XCTAssertTrue(element(app, "chat-report-failed").waitForExistence(timeout: 5), "no line saying it failed")
    XCTAssertTrue(send.exists, "the sheet went")
    send.tap()
    XCTAssertTrue(element(app, "chat-reported").waitForExistence(timeout: 5), "not sent the second time")
  }

  /// Refused for good (the conversation hidden on another device): said once, not a button to retry forever.
  func testAReportRefusedForGoodSaysSoAndStops() {
    let app = launch("-chat-report-gone")
    openReportSheet(app)
    let send = app.buttons["chat-report-send"]
    XCTAssertTrue(send.waitForExistence(timeout: 5), "no sheet")
    send.tap()
    XCTAssertTrue(element(app, "chat-report-refused").waitForExistence(timeout: 5), "not said")
    XCTAssertFalse(app.buttons["chat-report"].exists, "still a button")
  }

  /// The keyboard's return sends, and a report another device already sent reads the same as one sent now.
  func testTheKeyboardsReturnSendsAReportAndOneSentBeforeReadsTheSame() {
    let app = launch("-chat-report-already")
    openReportSheet(app)
    let reason = element(app, "chat-report-reason")
    XCTAssertTrue(reason.waitForExistence(timeout: 5), "no sheet")
    reason.tap()
    reason.typeText("Sai số lít\n")
    XCTAssertTrue(element(app, "chat-reported").waitForExistence(timeout: 5), "the return key didn't send it")
    XCTAssertFalse(app.buttons["chat-report"].exists, "still a button")
  }

  /// While it goes, the button says so and can't be sent twice.
  func testAReportOnItsWaySaysSoOnItsButton() {
    let app = launch("-chat-report-slow")
    openReportSheet(app)
    let send = app.buttons["chat-report-send"]
    XCTAssertTrue(send.waitForExistence(timeout: 5), "no sheet")
    XCTAssertEqual(send.label, "Gửi")
    send.tap()
    XCTAssertTrue(soon(send.label == "Đang gửi…"), "the button didn't say it's sending: \(send.label)")
    XCTAssertFalse(send.isEnabled, "it can be sent twice")
    // While it sends, a swipe down doesn't take the sheet away, and its close is off.
    let close = app.buttons["chat-report-close"]
    XCTAssertFalse(close.isEnabled, "the sheet can be closed while it sends")
    // A long, fast drag from the title, which dismisses the sheet when nothing holds it (an element's own swipe travels
    // only within the title's few points, and left an unheld sheet in place).
    let title = app.staticTexts["Báo câu trả lời sai"].coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5))
    title.press(forDuration: 0.05, thenDragTo: title.withOffset(CGVector(dx: 0, dy: 600)), withVelocity: .fast, thenHoldForDuration: 0)
    XCTAssertTrue(send.exists && send.label == "Đang gửi…", "a swipe took the sheet away while it sends")
    // Longer than the stand-in's 6 s hold.
    XCTAssertTrue(element(app, "chat-reported").waitForExistence(timeout: 12), "not sent")
  }

  /// At the largest text the field keeps a short placeholder, and "optional" moves to the line under it.
  func testAtTheLargestTextTheReportSheetSaysOptionalUnderTheField() {
    let app = launch("-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL")
    openReportSheet(app)
    let reason = element(app, "chat-report-reason")
    XCTAssertTrue(reason.waitForExistence(timeout: 5), "no sheet")
    XCTAssertEqual(reason.placeholderValue, "Sai ở đâu?")
    XCTAssertTrue(app.staticTexts["Không bắt buộc. AquaTome sẽ xem lại câu trả lời này."].exists, "no line saying it's optional")
    XCTAssertTrue(app.buttons["chat-report-send"].isHittable, "Gửi is off the sheet")
  }

  /// At the largest text with the keyboard up, "Gửi" sits whole above the keyboard, its 44-point tap area too, and the
  /// field doesn't move while the reason is typed (Design, 13 Nov). Before: the sheet held its height and the keyboard
  /// covered "Gửi".
  func testAtTheLargestTextGuiSitsAboveTheKeyboard() {
    let app = launch("-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL")
    openReportSheet(app)
    let reason = element(app, "chat-report-reason")
    XCTAssertTrue(reason.waitForExistence(timeout: 5), "no sheet")
    reason.tap()
    let keyboard = app.keyboards.firstMatch
    XCTAssertTrue(keyboard.waitForExistence(timeout: 5), "no keyboard")
    let send = app.buttons["chat-report-send"]
    // Settled: the keyboard's glide and the sheet's move done.
    RunLoop.current.run(until: Date().addingTimeInterval(1.5))
    XCTAssertTrue(send.exists, "no Gửi")
    XCTAssertLessThanOrEqual(send.frame.maxY, keyboard.frame.minY + 0.5, "Gửi under the keyboard: \(send.frame) and \(keyboard.frame)")
    XCTAssertGreaterThanOrEqual(heightOnPixels(send), 44, "Gửi's tap area cut: \(send.frame)")
    XCTAssertTrue(send.isHittable, "Gửi can't be tapped")
    let field = reason.frame
    reason.typeText("Sai số lít ở câu thứ hai")
    RunLoop.current.run(until: Date().addingTimeInterval(0.5))
    XCTAssertEqual(reason.frame.minY, field.minY, accuracy: 1, "the field moved while typing")
    send.tap()
    XCTAssertTrue(element(app, "chat-reported").waitForExistence(timeout: 5), "not sent")
  }

  /// The sheet at its tallest: at the largest text, a send that failed says so under "Gửi", and with the keyboard up "Gửi"
  /// still sits whole above it (Design, 15 Nov: the line that makes the sheet tallest).
  func testAtTheLargestTextAFailedSendKeepsGuiAboveTheKeyboard() {
    let app = launch("-chat-report-fails", "-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL")
    openReportSheet(app)
    let reason = element(app, "chat-report-reason")
    XCTAssertTrue(reason.waitForExistence(timeout: 5), "no sheet")
    reason.tap()
    let keyboard = app.keyboards.firstMatch
    XCTAssertTrue(keyboard.waitForExistence(timeout: 5), "no keyboard")
    reason.typeText("Sai số lít ở câu thứ hai")
    let send = app.buttons["chat-report-send"]
    send.tap()
    XCTAssertTrue(element(app, "chat-report-failed").waitForExistence(timeout: 5), "no line saying it failed")
    // The keyboard up again if the tap took it down.
    if !keyboard.exists { reason.tap() }
    XCTAssertTrue(keyboard.waitForExistence(timeout: 5), "no keyboard")
    RunLoop.current.run(until: Date().addingTimeInterval(1.5))
    XCTAssertLessThanOrEqual(send.frame.maxY, keyboard.frame.minY + 0.5, "Gửi under the keyboard: \(send.frame) and \(keyboard.frame)")
    XCTAssertGreaterThanOrEqual(heightOnPixels(send), 44, "Gửi's tap area cut: \(send.frame)")
    XCTAssertTrue(send.isHittable, "Gửi can't be tapped")
  }

  /// A failure has no finished answer to report.
  func testAFailedAnswerHasNoReport() {
    let app = launch("-chat-failed")
    openChat(app)
    signIn(app)
    ask(app, "Neon sống bao lâu?")
    XCTAssertTrue(element(app, "chat-failed").waitForExistence(timeout: 15), "no failure card")
    XCTAssertFalse(app.buttons["chat-report"].exists, "a report on a failure")
  }

  private func openReportSheet(_ app: XCUIApplication) {
    openChat(app)
    signIn(app)
    ask(app, "Neon sống bao lâu?")
    let report = app.buttons["chat-report"]
    XCTAssertTrue(report.waitForExistence(timeout: 30), "no Báo sai under the answer")
    reveal(app, report)
    report.tap()
  }

  /// The mock's largest text, empty: the title names the fish, so the screen starts at it, and the line about who answers
  /// and the starters clear the box.
  func testAtTheLargestTextTheEmptyScreenStartsAtItsTitle() {
    let app = launch("-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXL")
    openChat(app)
    // Signed out, the button can rest half under the box at this size: a tap there would be the box's.
    element(app, "chat").swipeUp()
    signIn(app)
    element(app, "chat").swipeDown()
    let starter = app.buttons.matching(identifier: "chat-chip").firstMatch
    XCTAssertTrue(starter.waitForExistence(timeout: 5), "no starters")
    XCTAssertFalse(element(app, "chat-about").exists, "the card on the empty screen")
    let top = element(app, "chat-box").frame.minY
    let who = app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH %@", "Claude")).firstMatch
    XCTAssertLessThan(who.frame.maxY, top, "the line about who answers runs under the box")
    XCTAssertLessThan(starter.frame.minY, top, "no starter on screen")
  }

  /// A photo's title names no fish: at the largest text its card stays.
  func testAtTheLargestTextAPhotosCardStays() {
    let app = launch("-picked-photo", "-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXL")
    openFishIdChat(app)
    XCTAssertTrue(element(app, "chat-about").waitForExistence(timeout: 5), "no card on a photo's chat")
  }

  /// The very largest text: the card keeps the mock's sizes rather than growing with the text, so its Latin name doesn't
  /// break mid-word, and the round ↓ is 60 points.
  func testAtTheVeryLargestTextTheCardAndTheArrowKeepTheMocksSizes() {
    let app = launch("-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL")
    openChat(app)
    signIn(app)
    ask(app, "Neon ăn gì?")
    XCTAssertTrue(app.buttons.matching(identifier: "chat-chip").firstMatch.waitForExistence(timeout: 30), "no first answer")
    let card = element(app, "chat-about")
    XCTAssertTrue(card.exists, "the card didn't come back once asked")
    XCTAssertLessThan(card.frame.height, 125, "the card grew with the text")
    ask(app, "Neon sống bao lâu?")
    XCTAssertTrue(soon(app.staticTexts.matching(identifier: "chat-question").count == 2), "the next question not asked")
    XCTAssertTrue(app.buttons.matching(identifier: "chat-chip").firstMatch.waitForExistence(timeout: 30), "no second answer")
    let toEnd = app.buttons["chat-to-end"]
    repeatUntil(toEnd.exists, times: 6) { element(app, "chat").swipeDown() }
    XCTAssertTrue(toEnd.exists, "no ↓ up in the earlier turn")
    XCTAssertEqual(toEnd.frame.width, 60, accuracy: 1, "the ↓ isn't the mock's size")
    XCTAssertEqual(toEnd.frame.height, 60, accuracy: 1, "the ↓ isn't the mock's size")
  }

  /// A short newest turn: the round ↓ puts its question back under the bar, where it sat when answered.
  func testTheRoundArrowPutsAShortLastTurnBackUnderTheBar() {
    // Claude unreachable: each turn is only its question and a card, and earlier turns stand above the newest.
    let app = launch("-chat-unavailable")
    openChat(app)
    signIn(app)
    ask(app, String(repeating: "Bể neon của mình bị rêu tóc mọc kín, ", count: 10))
    let cards = app.descendants(matching: .any).matching(identifier: "chat-failed")
    XCTAssertTrue(cards.element(boundBy: 0).waitForExistence(timeout: 20), "no first card")
    let more = app.buttons["chat-more"]
    reveal(app, more)
    more.tap()
    for (n, q) in ["Neon ăn gì?", "Neon sống bao lâu?", "Neon đẻ thế nào?"].enumerated() {
      ask(app, q)
      XCTAssertTrue(cards.element(boundBy: n + 1).waitForExistence(timeout: 20), "no card for \(q)")
    }
    let toEnd = app.buttons["chat-to-end"]
    repeatUntil(toEnd.exists, times: 4) { element(app, "chat").swipeDown() }
    XCTAssertTrue(toEnd.exists, "no ↓ up in the earlier turns")
    toEnd.tap()
    let bar = app.navigationBars.firstMatch, newest = app.staticTexts.matching(identifier: "chat-question").element(boundBy: 3)
    XCTAssertTrue(soon(abs(newest.frame.minY - bar.frame.maxY) < 44),
                  "the question isn't under the bar: its top at \(newest.frame.minY), the bar's end at \(bar.frame.maxY)")
  }

  /// A long question shows its first six lines in the bubble, and "Xem thêm" under it opens it whole.
  func testALongQuestionShowsSixLinesAndXemThemOpensItWhole() {
    let app = launch()
    openChat(app)
    signIn(app)
    ask(app, String(repeating: "Bể neon của mình bị rêu tóc mọc kín, ", count: 10))
    let bubble = app.staticTexts["chat-question"], more = app.buttons["chat-more"]
    XCTAssertTrue(more.waitForExistence(timeout: 5), "no Xem thêm under a long question")
    let cut = bubble.frame.height
    more.tap()
    XCTAssertTrue(more.waitForNonExistence(timeout: 5), "Xem thêm stayed")
    XCTAssertGreaterThan(bubble.frame.height, cut * 1.5, "not opened whole")
    // Opened, it stays open as the thread goes on: the next question doesn't make its turn a new view.
    XCTAssertTrue(app.buttons.matching(identifier: "chat-chip").firstMatch.waitForExistence(timeout: 15), "no answer")
    ask(app, "Neon ăn gì?")
    XCTAssertTrue(soon(app.staticTexts.matching(identifier: "chat-question").count == 2), "the next question not asked")
    XCTAssertGreaterThan(app.staticTexts.matching(identifier: "chat-question").element(boundBy: 0).frame.height, cut * 1.5,
                         "closed again by the next question")
    XCTAssertFalse(more.exists, "Xem thêm back under the question opened whole")
  }

  /// Long-pressed, the reader's question offers "Sao chép", which copies it as asked, and "Sửa và hỏi lại", which puts it
  /// back in the box above the words there, keyboard up; nothing is edited in place.
  func testALongPressedQuestionIsCopiedOrPutBackInTheBox() {
    let app = launch()
    openChat(app)
    signIn(app)
    let q = "Neon sống bao lâu?"
    ask(app, q)
    XCTAssertTrue(app.buttons.matching(identifier: "chat-chip").firstMatch.waitForExistence(timeout: 15), "no whole answer")
    let bubble = app.staticTexts["chat-question"], box = element(app, "chat-box")
    bubble.press(forDuration: 1)
    XCTAssertTrue(app.buttons["Sửa và hỏi lại"].waitForExistence(timeout: 5), "no Sửa và hỏi lại")
    app.buttons["Sao chép"].tap()
    // Pasted into the empty box from its own menu: what was copied.
    box.press(forDuration: 1.2)
    let paste = app.menuItems["Dán"]
    XCTAssertTrue(paste.waitForExistence(timeout: 5), "no Dán in the box's menu")
    paste.tap()
    XCTAssertTrue(soon(box.value as? String == q), "not copied as asked: \(box.value ?? "")")
    // A drag down on the conversation, into the keyboard, lowers it (a flick doesn't reach it).
    app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.3))
      .press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.97)), withVelocity: .slow, thenHoldForDuration: 0.1)
    XCTAssertTrue(app.keyboards.firstMatch.waitForNonExistence(timeout: 5), "the keyboard stayed")
    bubble.press(forDuration: 1)
    let edit = app.buttons["Sửa và hỏi lại"]
    XCTAssertTrue(edit.waitForExistence(timeout: 5), "no Sửa và hỏi lại")
    edit.tap()
    XCTAssertTrue(soon(box.value as? String == q + "\n" + q), "not above the words in the box: \(box.value ?? "")")
    XCTAssertTrue(app.keyboards.firstMatch.waitForExistence(timeout: 5), "the keyboard didn't rise")
    XCTAssertEqual(app.staticTexts.matching(identifier: "chat-question").count, 1, "edited in place, or asked again")
    XCTAssertTrue(element(app, "chat-answer").exists, "the answer above went")
  }

  /// Typing on the empty screen: at the first letter the starters fade, and they come back when the box is empty; the
  /// line about who answers stays.
  func testTypingOnTheEmptyScreenTheStartersFade() {
    let app = launch()
    openChat(app)
    signIn(app)
    let box = element(app, "chat-box"), starter = app.buttons.matching(identifier: "chat-chip").firstMatch
    box.tap()
    box.typeText("N")
    XCTAssertTrue(starter.waitForNonExistence(timeout: 5), "the starters stayed with a letter typed")
    XCTAssertTrue(app.staticTexts["Claude (AI của Anthropic) trả lời theo cẩm nang AquaTome, chỗ nào cẩm nang chưa nói đến thì dùng kiến thức chung về nuôi cá."].exists, "the line about who answers went")
    box.typeText(XCUIKeyboardKey.delete.rawValue)
    XCTAssertTrue(starter.waitForExistence(timeout: 5), "the starters didn't come back with the box empty")
  }

  /// Up in earlier turns, the newest question below the box: a small round ↓ brings the end back. Never while the newest
  /// question or its answer is on screen.
  func testUpInEarlierTurnsARoundArrowBringsTheEndBack() {
    let app = launch()
    openChat(app)
    signIn(app)
    // A long first question, opened whole: the turns above the newest are taller than the screen.
    ask(app, String(repeating: "Bể neon của mình bị rêu tóc mọc kín, ", count: 10))
    XCTAssertTrue(app.buttons.matching(identifier: "chat-chip").firstMatch.waitForExistence(timeout: 15), "no first answer")
    let more = app.buttons["chat-more"]
    reveal(app, more)
    more.tap()
    // Two turns above the newest: one, even opened, sat above the box with the view at the top.
    ask(app, "Neon ăn gì?")
    let answers = app.descendants(matching: .any).matching(identifier: "chat-answer")
    XCTAssertTrue(answers.element(boundBy: 1).waitForExistence(timeout: 15), "no second answer")
    XCTAssertTrue(soon(app.buttons.matching(identifier: "chat-chip").firstMatch.exists, timeout: 15), "the second answer not whole")
    ask(app, "Neon sống bao lâu?")
    let second = answers.element(boundBy: 2)
    XCTAssertTrue(second.waitForExistence(timeout: 15), "no third answer")
    let toEnd = app.buttons["chat-to-end"]
    XCTAssertFalse(toEnd.exists, "a ↓ with the newest question on screen")
    repeatUntil(toEnd.exists, times: 4) { element(app, "chat").swipeDown() }
    let questions = app.staticTexts.matching(identifier: "chat-question")
    XCTAssertTrue(toEnd.exists, "no ↓ up in the earlier turns: the newest question at \(questions.element(boundBy: 2).frame), the box at "
                  + "\(element(app, "chat-box").frame), the first question \(questions.element(boundBy: 0).frame.height) high")
    XCTAssertEqual(toEnd.label, "Xuống cuối cuộc trò chuyện")
    XCTAssertEqual(toEnd.frame.width, 40, accuracy: 1, "the ↓ isn't the mock's size")
    XCTAssertEqual(toEnd.frame.height, 40, accuracy: 1, "the ↓ isn't the mock's size")
    toEnd.tap()
    XCTAssertTrue(toEnd.waitForNonExistence(timeout: 5), "the ↓ stayed at the end")
    // The next questions end the thread: the answer's own words can be a screen above them, under its cards.
    XCTAssertTrue(soon(app.buttons.matching(identifier: "chat-chip").firstMatch.isHittable), "not back at the end")
  }

  /// A crab among the fish pages (the owner's report of 15 Nov: the fiddler crab's page said "Hỏi về cá này"): nothing the
  /// app writes on its page or in its chat says "cá này", and at the largest text the chat's box asks about "loài này".
  func testACrabsPageAndItsChatSayLoaiNotCaNay() {
    let app = launch("-crab", "-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL")
    open(app, "Cua dong ho")
    XCTAssertTrue(element(app, "v2-species").waitForExistence(timeout: 10), "no page")
    let entry = element(app, "chat-entry")
    reveal(app, entry)
    let saying = { app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS[c] %@ OR value CONTAINS[c] %@", "cá này", "cá này")) }
    XCTAssertEqual(saying().count, 0, "the crab's page says: \(saying().allElementsBoundByIndex.map { $0.label })")
    entry.tap()
    let box = element(app, "chat-box")
    XCTAssertTrue(box.waitForExistence(timeout: 5), "no chat")
    XCTAssertEqual(box.placeholderValue ?? box.value as? String, "Hỏi về loài này…")
    XCTAssertEqual(saying().count, 0, "the crab's chat says: \(saying().allElementsBoundByIndex.map { $0.label })")
  }

  /// Off on the server: no way into the chat from a fish's page.
  func testWhileChatIsOffNoEntryShows() {
    let app = launch("-chat-off")
    open(app, "Ca neon")
    XCTAssertTrue(element(app, "v2-species").waitForExistence(timeout: 10), "no page")
    reveal(app, app.buttons["v2-add"])
    XCTAssertFalse(element(app, "chat-entry").exists, "the chat's entry on a page while it's off")
  }

  /// On for the owner alone: GET says so only to the owner's session. The app asks as the account, and again as the
  /// reader signs in, so a page's entry shows once they have (signed in from the Tài khoản sheet, no relaunch).
  func testOnForTheOwnerAloneTheEntryShowsOnceSignedIn() {
    let app = launch("-chat-owner-only")
    open(app, "Ca neon")
    XCTAssertTrue(element(app, "v2-species").waitForExistence(timeout: 10), "no page")
    reveal(app, app.buttons["v2-add"])
    XCTAssertFalse(element(app, "chat-entry").exists, "the chat's entry signed out")
    app.leavePage()
    // Out of the search, its words gone, then Hôm nay's profile button.
    for word in ["Đóng", "Hủy"] where app.buttons[word].firstMatch.waitForExistence(timeout: 2) { app.buttons[word].firstMatch.tap() }
    app.openTab("Hôm nay")
    app.openAccount()
    let apple = element(app, "apple-sign-in")
    reveal(app, apple)
    apple.tap()
    XCTAssertTrue(apple.waitForNonExistence(timeout: 10), "still signed out")
    app.closeAccount()
    open(app, "Ca neon")
    let entry = element(app, "chat-entry")
    reveal(app, entry)
    XCTAssertTrue(entry.exists, "no entry once signed in")
  }

  /// Fish ID's result hands its guesses over (never the photo), worded as fish ID words them.
  func testFishIdsResultAsksWithItsGuesses() {
    let app = launch("-picked-photo")
    openFishIdChat(app)
    let about = element(app, "chat-about")
    XCTAssertTrue(about.waitForExistence(timeout: 5), "no chat")
    XCTAssertTrue(about.label.contains("Về: ảnh của bạn"), about.label)
    XCTAssertTrue(about.label.contains("Gần như chắc chắn Cá neon, có thể Green neon tetra"), about.label)
    // By its label: XCUITest refuses an identifier query this long.
    let line = "Claude (AI của Anthropic) trả lời theo cẩm nang AquaTome, chỗ nào cẩm nang chưa nói đến thì dùng kiến thức chung về nuôi cá. AquaTome không gửi ảnh của bạn kèm câu hỏi."
    XCTAssertTrue(app.staticTexts.matching(NSPredicate(format: "label == %@", line)).firstMatch.exists, "not the line about who answers, with the photo")
    XCTAssertTrue(app.buttons["Làm sao phân biệt với green neon tetra?"].exists, "no starter telling the guesses apart")
  }

  /// The reader's day used: the question stays in the box, unsent, with when to ask again; "Tìm trong cẩm nang" looks it
  /// up in Tìm.
  func testWithTheDayUsedTheQuestionStaysInTheBox() {
    let app = launch("-chat-rate")
    openChat(app)
    signIn(app)
    ask(app, "Neon sống bao lâu?")
    let card = element(app, "chat-stopped")
    XCTAssertTrue(card.waitForExistence(timeout: 5), "no day-used card")
    XCTAssertTrue(card.staticTexts["Hết 30 câu hỏi hôm nay"].exists, "not the day used")
    XCTAssertFalse(app.staticTexts["chat-question"].exists, "the question went")
    XCTAssertEqual(element(app, "chat-box").value as? String, "Neon sống bao lâu?")
    element(app, "chat-search").tap()
    let field = app.searchFields.firstMatch
    XCTAssertTrue(field.waitForExistence(timeout: 5), "not Tìm")
    XCTAssertEqual(field.value as? String, "Neon sống bao lâu?")
  }

  /// A failed answer that counts: said so, and asked again under the same bubble, never a second one.
  func testAFailedAnswerIsAskedAgainUnderTheSameBubble() {
    let app = launch("-chat-failed", "-chat-slow")
    openChat(app)
    signIn(app)
    ask(app, "Neon sống bao lâu?")
    let failed = element(app, "chat-failed")
    XCTAssertTrue(failed.waitForExistence(timeout: 20), "no failed card")
    XCTAssertTrue(failed.staticTexts["Không nhận được câu trả lời"].exists)
    XCTAssertTrue(failed.staticTexts["Câu này vẫn bị tính vào 30 câu hôm nay."].exists)
    let again = app.buttons["chat-again"]
    XCTAssertEqual(again.label, "Hỏi lại · tính thêm 1 câu")
    again.tap()
    XCTAssertTrue(element(app, "chat-wait").waitForExistence(timeout: 5), "not asked again")
    XCTAssertTrue(failed.waitForExistence(timeout: 20), "no failed card the second time")
    XCTAssertEqual(app.staticTexts.matching(identifier: "chat-question").count, 1, "the question posted twice")
  }

  /// An answer cut off after its text began: what was read stays, a card under it says it isn't counted, and "Hỏi lại"
  /// asks again under the same bubble, the text gone and the wait back.
  func testAnAnswerCutOffAfterItsTextBeganKeepsItAndIsntCounted() {
    let app = launch("-chat-cut-off")
    openChat(app)
    signIn(app)
    ask(app, "Neon sống bao lâu?")
    let card = element(app, "chat-cut-off")
    XCTAssertTrue(card.waitForExistence(timeout: 20), "no cut-off card")
    XCTAssertTrue(card.staticTexts["Câu trả lời bị ngắt giữa chừng"].exists)
    XCTAssertTrue(card.staticTexts["Câu hỏi này không bị tính."].exists)
    XCTAssertTrue(element(app, "chat-answer").exists, "what was read went")
    // The app closed and opened again, still signed in: the text and its card as they were, not a counted failure.
    app.terminate()
    app.launchArguments.removeAll { $0 == "-reset-defaults" || $0 == "-reset-fake-server" }
    app.launchForFlow()
    openChat(app)
    XCTAssertTrue(card.waitForExistence(timeout: 10), "back as a counted failure")
    XCTAssertTrue(card.staticTexts["Câu hỏi này không bị tính."].exists, "back as counted")
    XCTAssertTrue(element(app, "chat-answer").exists, "what was read went with the app")
    let again = app.buttons["chat-again"]
    XCTAssertEqual(again.label, "Hỏi lại")
    again.tap()
    XCTAssertTrue(element(app, "chat-wait").waitForExistence(timeout: 5), "not asked again")
    XCTAssertFalse(element(app, "chat-answer").exists, "the cut-off text stayed while asking again")
    XCTAssertTrue(card.waitForExistence(timeout: 20), "no card the second time")
    XCTAssertEqual(app.staticTexts.matching(identifier: "chat-question").count, 1, "the question posted twice")
  }

  /// Claude unreachable: not counted, "Thử lại".
  func testClaudeUnreachableIsntCounted() {
    let app = launch("-chat-unavailable")
    openChat(app)
    signIn(app)
    ask(app, "Neon sống bao lâu?")
    let failed = element(app, "chat-failed")
    XCTAssertTrue(failed.waitForExistence(timeout: 10), "no card")
    XCTAssertTrue(failed.staticTexts["Chưa kết nối được với Claude. Câu này không bị tính."].exists)
    XCTAssertEqual(app.buttons["chat-again"].label, "Thử lại")
  }

  /// Left mid-answer: back in front, the question is asked again with its key, and its answer comes whole, once.
  func testLeftMidAnswerTheAnswerComesBackOnReturn() {
    let app = launch("-chat-slow")
    openChat(app)
    signIn(app)
    ask(app, "Neon sống bao lâu?")
    XCTAssertTrue(element(app, "chat-wait").waitForExistence(timeout: 5), "no wait")
    XCUIDevice.shared.press(.home)
    sleep(2)
    app.activate()
    XCTAssertTrue(element(app, "chat-answer").waitForExistence(timeout: 10), "no answer on return")
    XCTAssertEqual(app.staticTexts.matching(identifier: "chat-question").count, 1)
  }

  /// Back past the conversation's 24 hours: the answer can't be had; "Hỏi lại" asks it in a new conversation.
  func testAnAnswerLostPast24HoursIsAskedAgain() {
    let app = launch("-chat-slow", "-chat-lost")
    openChat(app)
    signIn(app)
    ask(app, "Neon sống bao lâu?")
    XCTAssertTrue(element(app, "chat-wait").waitForExistence(timeout: 5), "no wait")
    XCUIDevice.shared.press(.home)
    sleep(2)
    app.activate()
    let lost = element(app, "chat-lost")
    XCTAssertTrue(lost.waitForExistence(timeout: 10), "no lost card")
    app.buttons["chat-again"].tap()
    XCTAssertTrue(app.buttons["chat-fold"].waitForExistence(timeout: 40), "not asked again")
    XCTAssertEqual(app.staticTexts.matching(identifier: "chat-question").count, 1)
  }

  /// Past the conversation's questions: the next goes on in a new one, a divider before it; "Bắt đầu cuộc mới" empties
  /// the screen after asking.
  func testAnEndedConversationGoesOnInANewOneAndStartingOverEmptiesIt() {
    let app = launch("-chat-turns", "1")
    openChat(app)
    signIn(app)
    ask(app, "Neon sống bao lâu?")
    XCTAssertTrue(element(app, "chat-answer").waitForExistence(timeout: 15), "no first answer")
    ask(app, "Neon ăn gì?")
    XCTAssertTrue(element(app, "chat-new-conversation").waitForExistence(timeout: 5), "no divider")
    XCTAssertTrue(app.descendants(matching: .any).matching(identifier: "chat-answer").element(boundBy: 1).waitForExistence(timeout: 15),
                  "no answer in the new conversation")
    app.buttons["chat-new"].tap()
    let start = app.buttons["Bắt đầu cuộc mới"]
    XCTAssertTrue(start.waitForExistence(timeout: 5), "no question before starting over")
    start.tap()
    XCTAssertTrue(app.staticTexts["Hỏi gì về cá neon?"].waitForExistence(timeout: 5), "not empty")
    XCTAssertFalse(app.staticTexts["chat-question"].exists)
    // This phone has had an answer: only that Claude, an AI, answers from the handbook.
    XCTAssertTrue(app.staticTexts["Claude\u{00A0}(AI) trả lời theo cẩm nang AquaTome."].exists, "not the short line after an answer")
    XCTAssertFalse(app.staticTexts["Claude (AI của Anthropic) trả lời theo cẩm nang AquaTome, chỗ nào cẩm nang chưa nói đến thì dùng kiến thức chung về nuôi cá."].exists, "still the whole line after an answer")
  }

  /// No network: said over the box, send off, a starter tapped goes into the box.
  func testOfflineAStarterGoesIntoTheBox() {
    let app = launch("-chat-path-offline")
    openChat(app)
    signIn(app)
    XCTAssertTrue(element(app, "chat-offline").waitForExistence(timeout: 5), "not said offline")
    let starter = app.buttons.matching(identifier: "chat-chip").firstMatch
    let words = starter.label
    starter.tap()
    XCTAssertEqual(element(app, "chat-box").value as? String, words)
    XCTAssertFalse(app.buttons["chat-send"].isEnabled, "send on offline")
    XCTAssertFalse(app.staticTexts["chat-question"].exists)
  }

  /// A long question: counted from 450 characters; past 500, said too long, send off.
  func testPast500CharactersSendIsOff() {
    let app = launch()
    openChat(app)
    signIn(app)
    let box = element(app, "chat-box")
    box.tap()
    box.typeText(String(repeating: "a", count: 501))
    XCTAssertEqual(element(app, "chat-length").label, "501/500")
    XCTAssertTrue(app.staticTexts["Câu hỏi đã quá 500 ký tự. Rút gọn rồi gửi nhé."].exists)
    XCTAssertFalse(app.buttons["chat-send"].isEnabled)
  }

  /// Counted in characters as the reader sees them, as the box and the Worker count: 300 fish (600 UTF-16 units) under
  /// a limit of 500 go when sent.
  func testAQuestionUnderTheLimitAsTheReaderCountsItGoes() {
    let app = launch()
    openChat(app)
    signIn(app)
    UIPasteboard.general.string = String(repeating: "🐟", count: 300)
    let box = element(app, "chat-box")
    box.press(forDuration: 1.2)
    let paste = app.menuItems["Dán"]
    XCTAssertTrue(paste.waitForExistence(timeout: 5), "no Dán in the box's menu")
    paste.tap()
    let send = app.buttons["chat-send"]
    XCTAssertTrue(soon(send.isEnabled), "send off under the limit")
    send.tap()
    XCTAssertTrue(app.staticTexts["chat-question"].waitForExistence(timeout: 5), "sent, and nothing went")
  }

  /// A Worker that takes less than its status said: the question it refused as too long back in the box, which says its
  /// limit (grouped as Vietnamese writes a number) with send off.
  func testAQuestionTheWorkerFindsTooLongGoesBackInTheBoxWithItsLimit() {
    let app = launch("-chat-max", "1500", "-chat-refuses-over", "1000")
    openChat(app)
    signIn(app)
    let box = element(app, "chat-box")
    box.tap()
    let words = String(repeating: "a", count: 1001)
    box.typeText(words)
    XCTAssertFalse(app.staticTexts["Câu hỏi đã quá 1.500 ký tự. Rút gọn rồi gửi nhé."].exists, "said too long at the status's limit")
    app.buttons["chat-send"].tap()
    XCTAssertTrue(app.staticTexts["Câu hỏi đã quá 1.000 ký tự. Rút gọn rồi gửi nhé."].waitForExistence(timeout: 5),
                  "the Worker's limit not said")
    XCTAssertEqual(box.value as? String, words, "the question didn't come back to the box")
    XCTAssertFalse(app.staticTexts["chat-question"].exists, "the refused question stayed as a bubble")
    XCTAssertFalse(app.buttons["chat-send"].isEnabled)
  }

  // MARK: The wait's first line

  /// The first line leads the wait's box, above its step, "Đang soạn câu trả lời…" last; as the text comes it folds with the
  /// steps, and their row opened lists it first.
  func testTheFirstLineLeadsTheWaitAndFoldsWithTheSteps() {
    let app = launch("-chat-opening", "-chat-slow")
    openChat(app)
    signIn(app)
    ask(app, "Nuôi cá neon theo đàn thế nào?")
    let line = element(app, "chat-opening")
    XCTAssertTrue(line.waitForExistence(timeout: 10), "no first line while it waits")
    XCTAssertEqual(line.label, "Mình đang tra cẩm nang về cách nuôi cá neon xanh theo đàn cho bạn.")
    let step = element(app, "chat-step"), wait = element(app, "chat-wait")
    XCTAssertTrue(step.waitForExistence(timeout: 10), "no step")
    XCTAssertLessThan(line.frame.minY, step.frame.minY, "the line not above the step")
    XCTAssertLessThan(step.frame.minY, wait.frame.minY, "the wait not last")
    let fold = app.buttons["chat-fold"]
    XCTAssertTrue(fold.waitForExistence(timeout: 20), "the steps didn't fold")
    XCTAssertTrue(line.waitForNonExistence(timeout: 5), "the line stayed with the text in")
    XCTAssertTrue(app.buttons.matching(identifier: "chat-chip").firstMatch.waitForExistence(timeout: 20), "no whole answer")
    fold.tap()
    XCTAssertTrue(line.waitForExistence(timeout: 5), "the opened row doesn't list the line")
    let read = app.buttons.matching(NSPredicate(format: "label == 'Đã đọc Cá neon xanh'")).firstMatch
    XCTAssertTrue(read.exists, "the opened row doesn't list the step")
    XCTAssertLessThan(line.frame.minY, read.frame.minY, "the line not first in the opened row")
  }

  /// An answer that turned out off topic: `done` without the line takes it away; the opened row doesn't list it.
  func testDoneWithoutTheFirstLineTakesItAway() {
    let app = launch("-chat-opening-dropped")
    openChat(app)
    signIn(app)
    ask(app, "Nuôi cá neon theo đàn thế nào?")
    XCTAssertTrue(element(app, "chat-opening").waitForExistence(timeout: 10), "no first line while it waits")
    XCTAssertTrue(app.buttons.matching(identifier: "chat-chip").firstMatch.waitForExistence(timeout: 20), "no whole answer")
    app.buttons["chat-fold"].tap()
    XCTAssertTrue(app.buttons.matching(NSPredicate(format: "label == 'Đã đọc Cá neon xanh'")).firstMatch.waitForExistence(timeout: 5), "not opened")
    XCTAssertFalse(element(app, "chat-opening").exists, "the line kept though done took it back")
  }

  /// A break after the first line, before any text: the cut-off card, not counted.
  func testABreakAfterTheFirstLineIsCutOffAndIsntCounted() {
    let app = launch("-chat-opening-cut")
    openChat(app)
    signIn(app)
    ask(app, "Nuôi cá neon theo đàn thế nào?")
    let card = element(app, "chat-cut-off")
    XCTAssertTrue(card.waitForExistence(timeout: 20), "no cut-off card")
    XCTAssertTrue(card.staticTexts["Câu hỏi này không bị tính."].exists, "counted")
    XCTAssertFalse(element(app, "chat-answer").exists, "an answer with no text")
    XCTAssertTrue(app.buttons["chat-fold"].exists, "the box didn't fold into its row")
  }

  // MARK: The blocks

  /// A species' card: "Xem trang" opens its page, "Thêm vào bể" puts it on a tank. The chat's own fish has a thumbnail where
  /// another has its whole photo.
  func testASpeciesCardOpensItsPageAndPutsItOnATank() {
    // With the cards' photos: a photo filling its band overflowed it, unseen, and took the tap off the card above's foot.
    let app = launch("-chat-blocks", "-seed-tanks", "litres", "-fixed-pictures")
    answerWithEveryBlock(app)
    let cards = app.descendants(matching: .any).matching(identifier: "chat-card")
    XCTAssertTrue(cards.firstMatch.waitForExistence(timeout: 5), "no card")
    // Top to bottom: `reveal` only scrolls down.
    let open = app.buttons.matching(identifier: "chat-card-open").element(boundBy: 0)
    reveal(app, open)
    open.tap()
    let page = element(app, "v2-species")
    XCTAssertTrue(page.waitForExistence(timeout: 10), "no page")
    XCTAssertTrue(page.descendants(matching: .any).matching(NSPredicate(format: "label BEGINSWITH 'Cá neon'")).firstMatch.exists, "not the card's page")
    app.leavePage()
    let put = app.buttons.matching(identifier: "chat-card-put").element(boundBy: 1)
    reveal(app, put)
    XCTAssertGreaterThan(cards.element(boundBy: 1).frame.height - cards.element(boundBy: 0).frame.height, 100, "the page's own fish has its whole photo again")
    put.tap()
    XCTAssertTrue(app.navigationBars["Cá đĩa"].waitForExistence(timeout: 5), "not putting the card's fish")
    XCTAssertTrue(app.buttons["put-save"].exists, "can't save")
  }

  /// A card long-pressed: "Mở" opens its page, "Chia sẻ" shares it; a section's too.
  func testALongPressedCardOpensOrSharesItsPage() {
    let app = launch("-chat-blocks")
    answerWithEveryBlock(app)
    let card = app.descendants(matching: .any).matching(identifier: "chat-card").firstMatch
    XCTAssertTrue(card.waitForExistence(timeout: 5), "no card")
    reveal(app, card)
    card.press(forDuration: 1)
    XCTAssertTrue(app.buttons["Chia sẻ"].waitForExistence(timeout: 5), "no Chia sẻ")
    app.buttons["Mở"].tap()
    let page = element(app, "v2-species")
    XCTAssertTrue(page.waitForExistence(timeout: 10), "no page")
    XCTAssertTrue(page.descendants(matching: .any).matching(NSPredicate(format: "label BEGINSWITH 'Cá neon'")).firstMatch.exists, "not the card's page")
    app.leavePage()
    let section = app.descendants(matching: .any).matching(identifier: "chat-section").firstMatch
    reveal(app, section)
    section.press(forDuration: 1)
    XCTAssertTrue(app.buttons["Mở"].waitForExistence(timeout: 5), "no Mở on a section")
    XCTAssertTrue(app.buttons["Chia sẻ"].exists, "no Chia sẻ on a section")
    // On the dimmed page, above the menu: the status bar's area doesn't take the tap.
    app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.15)).tap()
    XCTAssertTrue(app.buttons["Chia sẻ"].waitForNonExistence(timeout: 5), "the menu stayed")
    let tool = app.descendants(matching: .any).matching(identifier: "chat-tool").firstMatch
    reveal(app, tool)
    tool.press(forDuration: 1)
    XCTAssertTrue(app.buttons["Mở"].waitForExistence(timeout: 5), "no Mở on a tool")
    XCTAssertTrue(app.buttons["Chia sẻ"].exists, "no Chia sẻ on a tool")
  }

  /// A comparison: a row whose figures differ says so, the one that alone differs named over "the others", a missing figure
  /// said to be missing and never a difference; a fish's name opens its page, one with no page is only its name.
  func testAComparisonMarksTheRowsThatDifferAndOpensAPage() {
    let app = launch("-chat-blocks")
    answerWithEveryBlock(app)
    let compare = element(app, "chat-compare")
    XCTAssertTrue(compare.waitForExistence(timeout: 5), "no comparison")
    // The names first: `reveal` only scrolls down, and they're at the card's top.
    let name = compare.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Cá neon'")).firstMatch
    reveal(app, name)
    let differs = compare.descendants(matching: .any).matching(NSPredicate(format: "label BEGINSWITH 'Bể tối thiểu, khác:'")).firstMatch
    XCTAssertTrue(differs.label.contains("Cá đĩa 120 cm"), differs.label)
    XCTAssertTrue(differs.label.contains("hai loài kia 60 cm"), differs.label)
    XCTAssertTrue(differs.label.contains("Cá lạ chưa có"), differs.label)
    XCTAssertTrue(compare.descendants(matching: .any).matching(NSPredicate(format: "label BEGINSWITH 'Nhiệt độ:'")).firstMatch.exists,
                  "the same figures said to differ, or a missing one counted")
    XCTAssertFalse(compare.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Cá lạ'")).firstMatch.exists, "a button to no page")
    name.tap()
    XCTAssertTrue(element(app, "v2-species").waitForExistence(timeout: 10), "the name didn't open its page")
  }

  /// A section: tapped, it opens in place, with what's left and "Thu gọn"; "Đọc tiếp" opens the page at its heading.
  func testASectionOpensInPlaceAndItsLinkOpensThePageAtItsHeading() {
    let app = launch("-chat-blocks")
    answerWithEveryBlock(app)
    let link = app.buttons.matching(identifier: "chat-section-open").element(boundBy: 0)
    XCTAssertTrue(link.waitForExistence(timeout: 5), "no section")
    reveal(app, link)
    XCTAssertTrue(link.label.contains("Đọc tiếp trong “Nuôi cá neon trong bể nhỏ”"), link.label)
    XCTAssertFalse(app.buttons["Thu gọn"].exists, "open already")
    let section = element(app, "chat-section")
    let top = section.frame.minY
    let firstLine = section.descendants(matching: .staticText).matching(NSPredicate(format: "label BEGINSWITH 'Ngày hai lần'")).firstMatch
    // Closed, a long step wraps: it isn't squeezed to one line and cut.
    let step = section.descendants(matching: .staticText).matching(NSPredicate(format: "label BEGINSWITH 'Bước 1'")).firstMatch
    XCTAssertTrue(step.exists, "no step")
    XCTAssertGreaterThan(step.frame.height, firstLine.frame.height * 1.5, "closed, a step was squeezed to one line")
    section.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
    let close = app.buttons["Thu gọn"]
    XCTAssertTrue(close.waitForExistence(timeout: 5), "didn't open")
    XCTAssertGreaterThanOrEqual(heightOnPixels(close), 44, "Thu gọn under 44 pt to tap")
    XCTAssertEqual(section.frame.minY, top, accuracy: 2, "the view moved as the section opened")
    XCTAssertTrue(drawn(firstLine), "opened, and its text never reached the screen")
    let left = app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH 'còn tiếp:'")).firstMatch
    XCTAssertTrue(left.waitForExistence(timeout: 5), "doesn't say what's left")
    XCTAssertTrue(left.label.contains("bước") && left.label.contains("1 đoạn"), left.label)
    reveal(app, close)
    close.tap()
    XCTAssertTrue(close.waitForNonExistence(timeout: 5), "didn't close")
    reveal(app, link)
    XCTAssertTrue(drawn(firstLine), "closed, and its text never reached the screen")
    link.tap()
    let page = element(app, "native-page")
    XCTAssertTrue(page.waitForExistence(timeout: 10), "no page")
    let heading = page.descendants(matching: .any).matching(NSPredicate(format: "label == 'Cho ăn'")).firstMatch
    let there = XCTNSPredicateExpectation(predicate: NSPredicate(format: "isHittable == true"), object: heading)
    XCTAssertEqual(XCTWaiter().wait(for: [there], timeout: 5), .completed, "not at the heading")
    XCTAssertLessThan(heading.frame.minY, app.frame.height * 0.35, "the page didn't open at the heading")
  }

  /// A section of a fish's page: "Đọc tiếp" opens that page at its part, under the bar.
  func testASectionOfAFishsPageOpensItAtItsPart() {
    let app = launch("-chat-blocks")
    answerWithEveryBlock(app)
    let link = app.buttons.matching(identifier: "chat-section-open").element(boundBy: 2)
    XCTAssertTrue(link.waitForExistence(timeout: 5), "no section")
    reveal(app, link, times: 40)
    link.tap()
    XCTAssertTrue(element(app, "v2-species").waitForExistence(timeout: 10), "no page")
    let heading = app.staticTexts["Sinh sản ra sao?"]
    XCTAssertTrue(soon(heading.exists && heading.isHittable, timeout: 5), "not at its part")
    XCTAssertGreaterThan(heading.frame.minY, app.pageBack.frame.maxY, "the part's heading behind the bar")
  }

  func testASectionOfAFishsPageKeepsItsHeadingInTheWebFallback() {
    let app = launch("-chat-blocks", "-pages-count", "1", "-picked-photo")
    // Start from the fish identifier so chat opens while fish pages use their web fallback.
    openFishIdChat(app)
    ask(app, "Neon và cá đĩa khác nhau thế nào?")
    XCTAssertTrue(element(app, "chat-answer").waitForExistence(timeout: 30), "no whole answer")
    let link = app.buttons.matching(identifier: "chat-section-open").element(boundBy: 2)
    XCTAssertTrue(link.waitForExistence(timeout: 5), "no section")
    reveal(app, link, times: 40)
    link.tap()
    let destination = app.webViews.staticTexts.matching(NSPredicate(format: "label ENDSWITH %@", "#muc-reproduction")).firstMatch
    XCTAssertTrue(destination.waitForExistence(timeout: 15), "the web fallback lost the heading")
  }

  /// A short section has nothing to open; it draws a summary, its links work, and what it can't draw is counted. A tool whose
  /// tank the reader no longer has, and no link, opens their tanks.
  func testAShortSectionHasNothingToOpenAndAToolsTankCanBeGone() {
    let app = launch("-chat-blocks")
    answerWithEveryBlock(app)
    let open = app.buttons.matching(identifier: "chat-section-open").element(boundBy: 1)
    XCTAssertTrue(open.waitForExistence(timeout: 5), "no second section")
    reveal(app, open)
    XCTAssertTrue(app.staticTexts["Tóm tắt nhanh"].exists, "a summary lost")
    XCTAssertTrue(app.staticTexts["còn tiếp: 1 phần"].waitForExistence(timeout: 5), "what it can't draw isn't counted")
    let linked = app.links["Cá neon sống theo đàn"]
    XCTAssertTrue(linked.exists, "no link in its text")
    // On its text, where a long one opens: the header has no tap of its own, so a tap there would pass with or without.
    app.descendants(matching: .any).matching(identifier: "chat-section").element(boundBy: 1).staticTexts["Tóm tắt nhanh"].firstMatch.tap()
    XCTAssertFalse(app.buttons["Thu gọn"].waitForExistence(timeout: 2), "nothing to open, and yet it opened")
    linked.tap()
    XCTAssertTrue(element(app, "v2-species").waitForExistence(timeout: 10), "the link in its text did nothing")
    app.leavePage()
    let gone = app.buttons.matching(identifier: "chat-tool").element(boundBy: 1)
    reveal(app, gone)
    gone.tap()
    XCTAssertTrue(app.navigationBars["Bể của tôi"].waitForExistence(timeout: 5), "didn't open the reader's tanks")
  }

  /// Not in the handbook: said under the answer, and its section labelled the nearest page.
  func testWhatTheHandbookDoesntCoverLabelsItsSectionTheNearestPage() {
    let app = launch("-chat-uncovered")
    openChat(app)
    signIn(app)
    ask(app, "Nuôi cá neon với rùa được không?")
    XCTAssertTrue(element(app, "chat-answer").waitForExistence(timeout: 30), "no whole answer")
    XCTAssertTrue(app.staticTexts["Đã ghi lại câu hỏi để cẩm nang viết thêm."].waitForExistence(timeout: 5), "not said")
    let section = element(app, "chat-section")
    XCTAssertTrue(section.waitForExistence(timeout: 5), "no section")
    XCTAssertTrue(section.descendants(matching: .any).matching(NSPredicate(format: "label BEGINSWITH 'Trang gần nhất'")).firstMatch.exists, "not labelled the nearest page")
  }

  /// The tank-mates tool: from a link, the fish it's set to, opening the app's tool; checked against a tank, what was checked
  /// and the check's own words, opening that tank at "Nuôi chung" with the added fish shown and not saved.
  func testAToolCardOpensTheToolSetToItsFishOrTheTankItChecked() {
    let app = launch("-chat-blocks", "-seed-tanks", "litres")
    answerWithEveryBlock(app)
    let tools = app.buttons.matching(identifier: "chat-tool")
    XCTAssertTrue(tools.firstMatch.waitForExistence(timeout: 5), "no tool")
    reveal(app, tools.element(boundBy: 0))
    XCTAssertTrue(app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS 'Cá neon × 6'")).firstMatch.exists, "doesn't name the fish alone")
    tools.element(boundBy: 0).tap()
    XCTAssertTrue(app.navigationBars["Kiểm tra nuôi chung"].waitForExistence(timeout: 5), "not the app's tool")
    XCTAssertEqual(element(app, "mate-count").value as? String, "6", "not set to the link's fish")
    app.leavePage()
    let tank = tools.element(boundBy: 1)
    reveal(app, tank)
    XCTAssertTrue(app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS 'Bể cũ, 100 cm: Cá neon × 6, Ốc lạ, thêm Cá betta × 1'")).firstMatch.exists,
                  "doesn't say what was checked")
    XCTAssertTrue(app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS 'Không nên nuôi chung: Cá betta (cá xiêm) hung dữ.'")).firstMatch.exists,
                  "not the check's own words")
    tank.tap()
    XCTAssertTrue(app.navigationBars["Bể cũ"].waitForExistence(timeout: 5), "didn't open the tank it checked")
    let added = element(app, "trial-added")
    XCTAssertTrue(added.waitForExistence(timeout: 5), "the added fish aren't shown")
    XCTAssertEqual(added.label, "Thêm Cá betta × 1, chưa lưu vào bể.")
    let verdict = element(app, "verdict")
    let there = XCTNSPredicateExpectation(predicate: NSPredicate(format: "isHittable == true"), object: verdict)
    XCTAssertEqual(XCTWaiter().wait(for: [there], timeout: 5), .completed, "not at \"Nuôi chung\"")
    XCTAssertTrue(verdict.label.contains("Không nên nuôi chung"), "not the check the answer read: \(verdict.label)")
  }

  /// At the largest text: a card's two buttons stack, a comparison's figures each say whose they are with no list of names over
  /// them, each line opening its page, a section closed far down comes back to its heading, and a tool says where it goes.
  func testAtTheLargestTextTheBlocksRearrange() {
    let app = launch("-chat-blocks", "-seed-tanks", "litres", "-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL")
    answerWithEveryBlock(app)
    let open = app.buttons.matching(identifier: "chat-card-open").element(boundBy: 0)
    reveal(app, open, times: 40)
    let put = app.buttons.matching(identifier: "chat-card-put").element(boundBy: 0)
    reveal(app, put, times: 10)
    XCTAssertGreaterThanOrEqual(put.frame.minY, open.frame.maxY, "a card's buttons aren't one under the other")
    let compare = element(app, "chat-compare")
    let differs = compare.descendants(matching: .any).matching(NSPredicate(format: "label BEGINSWITH 'Bể tối thiểu, khác:'")).firstMatch
    reveal(app, differs, times: 40)
    XCTAssertTrue(differs.label.contains("Cá đĩa 120 cm"), differs.label)
    XCTAssertFalse(compare.buttons.matching(NSPredicate(format: "label == 'Cá đĩa'")).firstMatch.exists, "a list of names over the figures")
    let fish = compare.descendants(matching: .any).matching(NSPredicate(format: "label == 'Cá đĩa: 120 cm'")).firstMatch
    XCTAssertEqual(fish.elementType, .link, "a fish's line isn't announced as a link")
    XCTAssertGreaterThanOrEqual(heightOnPixels(fish), 44, "a fish's line is too small to tap")
    reveal(app, fish, times: 10)
    fish.tap()
    XCTAssertTrue(element(app, "v2-species").waitForExistence(timeout: 10), "a fish's line didn't open its page")
    app.leavePage()
    let heading = app.descendants(matching: .any).matching(identifier: "chat-section").firstMatch.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS 'Cho ăn'")).firstMatch
    reveal(app, heading, times: 40)
    // Its text, which is what opens it: a point partway down a card this tall can be behind the box.
    let line = element(app, "chat-section").descendants(matching: .staticText).matching(NSPredicate(format: "label BEGINSWITH 'Ngày hai lần'")).firstMatch
    reveal(app, line, times: 6)
    line.tap()
    let close = app.buttons["Thu gọn"]
    XCTAssertTrue(close.waitForExistence(timeout: 5), "didn't open")
    reveal(app, close, times: 20)
    close.tap()
    let back = XCTNSPredicateExpectation(predicate: NSPredicate(format: "isHittable == true"), object: heading)
    XCTAssertEqual(XCTWaiter().wait(for: [back], timeout: 5), .completed, "closed, and its heading stayed off the screen")
    XCTAssertTrue(drawn(heading), "closed, and its heading never reached the screen")
    let tools = app.buttons.matching(identifier: "chat-tool")
    reveal(app, tools.element(boundBy: 0), times: 40)
    XCTAssertTrue(app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS 'Mở công cụ nuôi chung'")).firstMatch.exists, "the tool doesn't say where it goes")
  }

  // MARK: Asking from a saved tank (docs/design/chat.md)

  /// From a saved tank with a Nuôi chung warning: entry directly under Thông tin bể above the fold, signed-out gate
  /// keeping the tank header, warning starters, `from: "tank"` + `tank: <id>` sent on turn 1 only, live rename preserving
  /// the open thread and updating the header.
  func testSavedTankChatEntryWarningStartersRenameRetentionAndBack() {
    let tankId = "00000000-0000-4000-8000-000000000301"
    let app = launch("-seed-tanks", "chat-tank", "-chat-expect-tank", tankId)
    openTank(app, "Bể 60 phòng khách")
    let facts = element(app, "facts")
    XCTAssertTrue(facts.waitForExistence(timeout: 5), "no Thông tin bể")
    let entry = element(app, "chat-entry")
    XCTAssertTrue(entry.waitForExistence(timeout: 5), "no Hỏi về bể này entry")
    XCTAssertTrue(entry.isHittable, "Hỏi về bể này isn't above the fold")
    XCTAssertTrue(entry.label.contains("Hỏi về bể này"), entry.label)
    XCTAssertGreaterThan(entry.frame.minY, facts.frame.maxY - 2, "entry isn't below Thông tin bể")
    XCTAssertFalse(entry.images["chevron.forward"].exists, "List added a trailing disclosure chevron beside AskEntry")
    XCTAssertTrue(app.staticTexts["Trả lời dựa trên cẩm nang AquaTome"].exists, "no entry caption")
    // Confirm the handbook index loaded cleanly (fish named in Vietnamese) without scrolling off the top of TankDetail.
    let neon = app.buttons.matching(identifier: "life").matching(NSPredicate(format: "label CONTAINS %@", "Cá neon")).firstMatch
    XCTAssertTrue(neon.waitForExistence(timeout: 8), "handbook didn't load tank livestock")
    XCTAssertEqual(entry.frame.width, neon.frame.width, accuracy: 2, "AskEntry capsule doesn't span the full card width")
    attachShot(app, "chat-tank-detail-light")

    entry.tap()
    XCTAssertTrue(element(app, "chat").waitForExistence(timeout: 5), "no tank chat")
    XCTAssertFalse(app.tabBars.firstMatch.isHittable, "tab bar visible on tank chat")
    let about = element(app, "chat-about")
    XCTAssertTrue(about.waitForExistence(timeout: 5), "no tank header")
    XCTAssertTrue(about.label.contains("Về: Bể 60 phòng khách"), about.label)
    XCTAssertTrue(about.label.contains("60 × 30 × 36\u{00A0}cm · 64,8\u{00A0}lít · 12\u{00A0}con · 2\u{00A0}loại cây · 2\u{00A0}thiết bị"), about.label)
    XCTAssertTrue(app.staticTexts["Hỏi gì về bể này?"].exists, "no empty tank heading")
    XCTAssertTrue(app.staticTexts["Claude (AI của Anthropic) trả lời theo cẩm nang AquaTome, chỗ nào cẩm nang chưa nói đến thì dùng kiến thức chung về nuôi cá."].exists,
                  "no who-answers line")
    XCTAssertEqual(element(app, "chat-box").placeholderValue, "Hỏi về bể này…")
    XCTAssertTrue(element(app, "apple-sign-in").waitForExistence(timeout: 5), "no sign-in gate")
    attachShot(app, "chat-tank-signed-out-light")

    signIn(app)
    for starter in [
      "Bể đang có cảnh báo, nên xử lý gì trước?",
      "Bể bị rêu hại, xử lý sao?",
      "Nước đục hoặc cá yếu thì kiểm tra gì trước?",
    ] {
      XCTAssertTrue(app.buttons[starter].waitForExistence(timeout: 5), "missing warning starter: \(starter)")
    }
    attachShot(app, "chat-tank-warning-open-light")

    app.buttons["Bể bị rêu hại, xử lý sao?"].tap()
    let fold = app.buttons["chat-fold"]
    XCTAssertTrue(fold.waitForExistence(timeout: 15), "no fold row")
    XCTAssertTrue(fold.label.contains("Đã đọc 2 trang trong cẩm nang"), fold.label)
    XCTAssertTrue(element(app, "chat-answer").waitForExistence(timeout: 15), "no troubleshooting answer")
    XCTAssertTrue(element(app, "chat-section").waitForExistence(timeout: 5), "no supporting guide section")
    fold.tap()
    XCTAssertTrue(app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", "Đã xem bể của bạn")).firstMatch.waitForExistence(timeout: 5),
                  "unfolded steps don't include Đã xem bể của bạn")

    app.leavePage()
    XCTAssertTrue(app.navigationBars["Bể 60 phòng khách"].waitForExistence(timeout: 5), "Back didn't return to tank")
    app.buttons["edit"].tap()
    let nameField = app.textFields["name"]
    XCTAssertTrue(nameField.waitForExistence(timeout: 5), "no tank name field")
    clearAndType(nameField, "Bể 60 mới")
    app.buttons["save"].tap()
    XCTAssertTrue(app.navigationBars["Bể 60 mới"].waitForExistence(timeout: 5), "tank didn't rename")

    let renamedEntry = element(app, "chat-entry")
    XCTAssertTrue(renamedEntry.waitForExistence(timeout: 5), "no entry after rename")
    renamedEntry.tap()
    XCTAssertTrue(about.waitForExistence(timeout: 5), "no header after rename")
    XCTAssertTrue(about.label.contains("Về: Bể 60 mới"), "header didn't live-update: \(about.label)")
    XCTAssertEqual(app.staticTexts.matching(identifier: "chat-question").count, 1, "renaming discarded the open thread")
    XCTAssertTrue(element(app, "chat-answer").exists, "first answer lost after rename")

    // Turn 2: fake server asserts `from` and `tank` are omitted on follow-up turns.
    ask(app, "Chỉnh đèn 6 tiếng có đủ cho ráy không?")
    XCTAssertTrue(soon(app.staticTexts.matching(identifier: "chat-question").count == 2), "follow-up question not sent")
    XCTAssertTrue(app.descendants(matching: .any).matching(identifier: "chat-answer").element(boundBy: 1).waitForExistence(timeout: 15),
                  "no follow-up answer")
  }

  /// Saved-tank chat off, healthy populated starters, empty/bare/device-only/uncounted summaries, and deleted-tank fallback.
  func testSavedTankChatOffHealthyEmptyBareAndDeletedFallback() {
    // 1. Chat off: entry omitted completely from TankDetail.
    let offApp = launch("-chat-off", "-seed-tanks", "chat-tank")
    openTank(offApp, "Bể 60 phòng khách")
    XCTAssertTrue(element(offApp, "facts").waitForExistence(timeout: 5), "no Thông tin bể")
    XCTAssertFalse(element(offApp, "chat-entry").exists, "entry shown while chat is off")
    offApp.terminate()

    // 2. Healthy populated, empty-with-dims, bare empty, and device-only empty tanks.
    let app = launch("-seed-tanks", "chat-tank")
    openTank(app, "Bể 90 phòng khách")
    element(app, "chat-entry").tap()
    signIn(app)
    let about = element(app, "chat-about")
    XCTAssertTrue(about.label.contains("Về: Bể 90 phòng khách"), about.label)
    XCTAssertTrue(about.label.contains("90 × 45 × 45\u{00A0}cm · 182\u{00A0}lít · 10\u{00A0}con · 1\u{00A0}loại cây"), about.label)
    XCTAssertTrue(app.buttons["Bể này ổn không?"].waitForExistence(timeout: 5), "missing healthy starter")
    attachShot(app, "chat-tank-healthy-open-light")

    app.leavePage()
    app.leavePage()
    openTankRow(app, "Bể mới 45 cm")
    element(app, "chat-entry").tap()
    XCTAssertTrue(about.waitForExistence(timeout: 5))
    XCTAssertTrue(about.label.contains("Về: Bể mới 45 cm"), about.label)
    XCTAssertTrue(about.label.contains("45 × 30 × 30\u{00A0}cm · 40,5\u{00A0}lít · Chưa ghi cá hay cây"), about.label)
    for starter in [
      "Bể này nên nuôi cá và cây gì?",
      "Cách chạy lọc tạo vi sinh cho bể mới?",
      "Cần thêm thiết bị gì cho bể này?",
    ] {
      XCTAssertTrue(app.buttons[starter].waitForExistence(timeout: 5), "missing empty starter: \(starter)")
    }
    attachShot(app, "chat-tank-empty-light")

    app.leavePage()
    app.leavePage()
    openTankRow(app, "Bể trống")
    element(app, "chat-entry").tap()
    XCTAssertTrue(about.waitForExistence(timeout: 5))
    XCTAssertTrue(about.label.contains("Về: Bể trống"), about.label)
    XCTAssertTrue(about.label.contains("Chưa ghi cá hay kích thước"), about.label)
    XCTAssertTrue(app.buttons["Bể này nên nuôi cá và cây gì?"].waitForExistence(timeout: 5), "missing bare setup starter")

    app.leavePage()
    app.leavePage()
    openTankRow(app, "Bể chỉ có đèn")
    element(app, "chat-entry").tap()
    XCTAssertTrue(about.waitForExistence(timeout: 5))
    XCTAssertTrue(about.label.contains("Về: Bể chỉ có đèn"), about.label)
    XCTAssertTrue(about.label.contains("1\u{00A0}thiết bị · Chưa ghi cá hay cây"), about.label)
    XCTAssertTrue(app.buttons["Bể này nên nuôi cá và cây gì?"].waitForExistence(timeout: 5), "missing device-only setup starter")
    app.terminate()

    // 3. Uncounted fish (`count == nil`): uses TankRow's animalSummary instead of "0 con".
    let qtyApp = launch("-seed-tanks", "fish-quantities")
    openTank(qtyApp, "Bể cá đĩa")
    element(qtyApp, "chat-entry").tap()
    let qtyAbout = element(qtyApp, "chat-about")
    XCTAssertTrue(qtyAbout.waitForExistence(timeout: 5))
    XCTAssertTrue(qtyAbout.label.contains("Chưa ghi số lượng cá"), qtyAbout.label)
    XCTAssertFalse(qtyAbout.label.contains("0\u{00A0}con") || qtyAbout.label.contains("0 con"), qtyAbout.label)
    qtyApp.terminate()

    // 4. Deleted tank: live lookup falls back to "Về: Bể đã xóa" with no subtitle and stays askable.
    let delApp = launch("-seed-tanks", "chat-tank", "-open-deleted-tank-chat")
    delApp.openTab("Bể của tôi")
    let delAbout = element(delApp, "chat-about")
    XCTAssertTrue(delAbout.waitForExistence(timeout: 5), "deleted tank chat didn't open")
    XCTAssertTrue(delAbout.label.contains("Về: Bể đã xóa"), delAbout.label)
    XCTAssertFalse(delAbout.label.contains("Bể cũ đã xóa"), "stale subject name shown: \(delAbout.label)")
    XCTAssertFalse(delAbout.label.contains("Chưa ghi"), "unexpected subtitle on deleted tank: \(delAbout.label)")
    signIn(delApp)
    attachShot(delApp, "chat-tank-deleted-light")
    ask(delApp, "Bể này ổn không?")
    XCTAssertTrue(element(delApp, "chat-answer").waitForExistence(timeout: 15), "deleted tank chat not askable")
  }

  /// Dark mode troubleshooting turn + Dark AX5 entry & text-only tank header parity captures.
  func testSavedTankChatDarkTroubleshootingAndAX5() {
    let tankId = "00000000-0000-4000-8000-000000000301"
    let dark = launch("-dark", "-seed-tanks", "chat-tank", "-chat-expect-tank", tankId)
    openTank(dark, "Bể 60 phòng khách")
    let entry = element(dark, "chat-entry")
    XCTAssertTrue(entry.waitForExistence(timeout: 5), "no entry in dark")
    XCTAssertFalse(entry.images["chevron.forward"].exists, "List added a trailing disclosure chevron in dark")
    XCTAssertTrue(dark.buttons.matching(identifier: "life").matching(NSPredicate(format: "label CONTAINS %@", "Cá neon")).firstMatch.waitForExistence(timeout: 8),
                  "handbook didn't load tank livestock in dark")
    attachShot(dark, "chat-tank-detail-dark")

    entry.tap()
    signIn(dark)
    XCTAssertTrue(dark.buttons["Bể đang có cảnh báo, nên xử lý gì trước?"].waitForExistence(timeout: 5))
    attachShot(dark, "chat-tank-warning-open-dark")

    dark.buttons["Bể bị rêu hại, xử lý sao?"].tap()
    XCTAssertTrue(dark.buttons["chat-fold"].waitForExistence(timeout: 15), "no fold row in dark")
    XCTAssertTrue(element(dark, "chat-answer").waitForExistence(timeout: 15), "no answer in dark")
    XCTAssertTrue(element(dark, "chat-section").waitForExistence(timeout: 5), "no guide section in dark")
    XCTAssertTrue(dark.buttons["Chỉnh đèn 6 tiếng có đủ cho ráy không?"].waitForExistence(timeout: 5), "no follow-up chips in dark")
    attachShot(dark, "chat-tank-turn-dark")

    dark.leavePage()
    XCTAssertTrue(dark.navigationBars["Bể 60 phòng khách"].waitForExistence(timeout: 5), "Back didn't return in dark")
    dark.terminate()

    // Dark AX5: entry capsule unclipped + text-only tank header kept visible above heading & starter.
    let ax = launch("-dark", "-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL", "-seed-tanks", "chat-tank")
    openTank(ax, "Bể 60 phòng khách")
    let axEntry = element(ax, "chat-entry")
    repeatUntil(axEntry.exists && axEntry.isHittable, times: 4) { ax.swipeUp() }
    XCTAssertTrue(axEntry.waitForExistence(timeout: 5), "no entry at AX5")
    XCTAssertGreaterThanOrEqual(heightOnPixels(axEntry), 44, "entry too small at AX5")
    attachShot(ax, "chat-tank-detail-dark-ax5")

    axEntry.tap()
    XCTAssertTrue(element(ax, "chat").waitForExistence(timeout: 5), "no chat at AX5")
    let apple = element(ax, "apple-sign-in")
    repeatUntil(apple.exists && apple.isHittable, times: 4) { element(ax, "chat").swipeUp() }
    signIn(ax)
    for _ in 0..<3 { element(ax, "chat").swipeDown() }
    let axAbout = element(ax, "chat-about")
    XCTAssertTrue(axAbout.waitForExistence(timeout: 5), "tank header dropped at AX5")
    XCTAssertTrue(axAbout.label.contains("Về: Bể 60 phòng khách"), axAbout.label)
    XCTAssertTrue(ax.staticTexts["Hỏi gì về bể này?"].exists, "no heading at AX5")
    XCTAssertEqual(element(ax, "chat-box").placeholderValue, "Hỏi về bể này…")
    attachShot(ax, "chat-tank-open-dark-ax5")
    element(ax, "chat").swipeUp()
    XCTAssertTrue(ax.buttons["Bể đang có cảnh báo, nên xử lý gì trước?"].waitForExistence(timeout: 5), "missing wrapped starter at AX5")
    attachShot(ax, "chat-tank-starters-dark-ax5")
  }

  // MARK: Helpers

  // MARK: A switch the chat offers (docs/design/chat-equipment-confirm.md)

  private static let switchTank = "00000000-0000-4000-8000-000000000401"
  /// The nth answer's offer, as the Worker writes it: `device` by the fixture's number (1 works, 2 never confirms, 3 drops
  /// off, 4 the lamp).
  private func offer(_ role: String, _ device: Int, _ outlet: String? = nil, on: Bool) -> String {
    let outlet = outlet.map { #""outlet":"\#($0)","# } ?? ""
    return #"{"tank":"\#(Self.switchTank)","role":"\#(role)","command":{"device":"00000000-0000-4000-8000-00000000041\#(device)",\#(outlet)"on":\#(on)}}"#
  }

  /// The tank's chat, as the owner (the lamp is offered to no one else), with these offers.
  private func switchChat(_ offers: [String], _ more: String...) -> XCUIApplication {
    let app = XCUIApplication()
    app.launchArguments = ["-AppleLanguages", "(vi)", "-AppleLocale", "vi_VN", "-reset-defaults", "-fixed-handbook", "-seed-tanks", "chat-switch", "-seed-tuya-keys"]
      + XCUIApplication.standInOwner + ["-chat-offers", "[" + offers.joined(separator: ",") + "]"] + more
    app.launchForFlow()
    openTank(app, "Bể 60 phòng ngủ")
    openTankChat(app)
    signIn(app)
    return app
  }

  private func openTankChat(_ app: XCUIApplication) {
    let entry = element(app, "chat-entry")
    XCTAssertTrue(app.scrolledDown(to: entry).isHittable, "no Hỏi về bể này entry")
    entry.tap()
    XCTAssertTrue(element(app, "chat").waitForExistence(timeout: 5), "no tank chat")
  }

  /// Asks, and the nth answer is whole.
  private func askForSwitch(_ app: XCUIApplication, _ n: Int) {
    ask(app, "Câu \(n)")
    XCTAssertTrue(app.descendants(matching: .any).matching(identifier: "chat-answer").element(boundBy: n - 1).waitForExistence(timeout: 15), "no answer \(n)")
  }

  /// The newest answer's card, by its title.
  private func card(_ app: XCUIApplication, says title: String, timeout: TimeInterval = 5) -> Bool {
    let t = app.staticTexts.matching(identifier: "chat-switch-title")
    return soon(t.count > 0 && t.element(boundBy: t.count - 1).label == title, timeout: timeout)
  }

  private func fanIsOn(_ app: XCUIApplication) -> String? {
    let fan = app.switches["outlet-switch_3"]
    XCTAssertTrue(app.scrolledDown(to: fan).isHittable, "no fan on the tank's page")
    return fan.value as? String
  }

  func testASwitchTheChatOffersGoesOnceConfirmedAndSaysWhatTheDeviceDid() {
    let app = switchChat([offer("fan", 1, "switch_3", on: true), offer("fan", 1, "switch_3", on: true), offer("fan", 2, "switch_1", on: false),
                          offer("co2", 3, "switch_1", on: false), offer("lamp", 4, on: false)])
    let confirm = app.buttons["chat-switch-confirm"], cancel = app.buttons["chat-switch-cancel"], line = app.staticTexts.matching(identifier: "chat-switch-line")
    askForSwitch(app, 1)
    XCTAssertTrue(card(app, says: "Bật quạt làm mát?"), "no card")
    XCTAssertTrue(app.staticTexts["Bể 60 phòng ngủ"].exists, "it doesn't say which tank")
    XCTAssertEqual(line.firstMatch.label, "Quạt chỉ bật khi bạn xác nhận.")
    XCTAssertEqual(confirm.label, "Bật quạt")
    XCTAssertGreaterThanOrEqual(confirm.frame.height, 44)
    XCTAssertGreaterThanOrEqual(cancel.frame.height, 44)
    XCTAssertLessThan(element(app, "chat-answer").frame.maxY, confirm.frame.minY, "the card isn't under the answer")
    XCTAssertGreaterThan(app.buttons["Nhiệt độ bao nhiêu thì nên bật lại quạt?"].frame.minY, confirm.frame.maxY, "the next questions aren't under the card")
    attachShot(app, "chat-switch-offered-light")

    // Cancelled: nothing goes.
    reveal(app, cancel)
    cancel.tap()
    XCTAssertTrue(app.staticTexts["Đã hủy"].waitForExistence(timeout: 5), "not cancelled")
    XCTAssertFalse(confirm.exists, "cancelled, and it can still be confirmed")
    attachShot(app, "chat-switch-cancelled-light")
    app.leavePage()
    XCTAssertEqual(fanIsOn(app), "0", "cancelled, and the fan switched")
    repeatUntil(element(app, "chat-entry").isHittable, times: 8) { app.swipeDown(velocity: .slow) }
    openTankChat(app)

    // Confirmed: it goes, and the plug says it did.
    askForSwitch(app, 2)
    XCTAssertTrue(confirm.waitForExistence(timeout: 5), "no card")
    reveal(app, confirm)
    confirm.tap()
    XCTAssertTrue(card(app, says: "Đã bật quạt", timeout: 20), "the plug reported it, and the card doesn't say so")
    XCTAssertFalse(confirm.exists, "it can be sent again")
    attachShot(app, "chat-switch-done-light")

    // One that never confirms: not called done, no second try offered.
    askForSwitch(app, 3)
    XCTAssertTrue(card(app, says: "Tắt quạt làm mát?"), "no card")
    reveal(app, confirm)
    confirm.tap()
    XCTAssertTrue(card(app, says: "Quạt không phản hồi", timeout: 40), "no answer, and the card doesn't say so")
    XCTAssertEqual(line.element(boundBy: line.count - 1).label, "Chưa xác nhận quạt đã tắt. Kiểm tra quạt tại bể trước khi thử lại.")
    XCTAssertFalse(confirm.exists, "a second send is offered")
    attachShot(app, "chat-switch-no-answer-light")

    // CO2 whose plug dropped off: it never went, and it may still be open.
    askForSwitch(app, 4)
    XCTAssertTrue(card(app, says: "Tắt CO₂?"), "no card")
    reveal(app, confirm)
    confirm.tap()
    XCTAssertTrue(card(app, says: "Chưa gửi được lệnh", timeout: 40), "nothing went, and the card doesn't say so")
    XCTAssertEqual(line.element(boundBy: line.count - 1).label, "Ổ CO2 phụ đang mất kết nối.\nCO₂ có thể vẫn đang mở. Kiểm tra CO₂ tại bể.")
    attachShot(app, "chat-switch-not-sent-light")

    // The lamp answers nothing: sent, never done.
    askForSwitch(app, 5)
    XCTAssertTrue(card(app, says: "Tắt đèn bể?"), "no card")
    reveal(app, confirm)
    confirm.tap()
    XCTAssertTrue(card(app, says: "Đã gửi lệnh tắt đèn. Kiểm tra đèn tại bể.", timeout: 40), "the lamp's command went, and the card doesn't say so")
    XCTAssertTrue(app.staticTexts["Bể 60 phòng ngủ · Đèn Love Ecology"].exists, "it doesn't say which lamp")
    XCTAssertEqual(element(app, "lamp-starts").label, "1", "not one broadcast")
    attachShot(app, "chat-switch-sent-light")

    // "Xem thiết bị" opens the plug's tank; the fan the chat switched is on there.
    let open = app.buttons.matching(identifier: "chat-switch-open").firstMatch
    repeatUntil(open.isHittable, times: 12) { app.swipeDown(velocity: .slow) }
    open.tap()
    XCTAssertTrue(app.navigationBars["Bể 60 phòng ngủ"].waitForExistence(timeout: 5), "didn't open the device's tank")
    XCTAssertEqual(fanIsOn(app), "1", "the fan the chat said it switched is off")
  }

  /// A CO2 plug that never confirms, a lamp's command cut as it began, and one the app was left during (iOS stops the
  /// broadcast then): each may have arrived, and none is called done nor offered again.
  func testASwitchNotKnownToHaveArrivedSaysSo() {
    let app = switchChat([offer("co2", 2, "switch_2", on: false), offer("lamp", 4, on: true), offer("lamp", 4, on: false)],
                         "-fake-lamp-cuts", "1", "-lamp-command", "30")
    let confirm = app.buttons["chat-switch-confirm"], line = app.staticTexts.matching(identifier: "chat-switch-line")
    askForSwitch(app, 1)
    XCTAssertTrue(card(app, says: "Tắt CO₂?"), "no card")
    reveal(app, confirm)
    confirm.tap()
    XCTAssertTrue(card(app, says: "Thiết bị không phản hồi", timeout: 40), "no answer, and the card doesn't say so")
    XCTAssertEqual(line.element(boundBy: line.count - 1).label, "Chưa xác nhận CO₂ đã tắt. Kiểm tra CO₂ tại bể trước khi thử lại.")
    XCTAssertFalse(confirm.exists, "a second send is offered")
    attachShot(app, "chat-switch-co2-no-answer-light")

    askForSwitch(app, 2)
    XCTAssertTrue(card(app, says: "Bật đèn bể?"), "no card")
    reveal(app, confirm)
    confirm.tap()
    XCTAssertTrue(card(app, says: "Chưa rõ đèn đã nhận lệnh chưa", timeout: 40), "its command was cut, and the card doesn't say so")
    XCTAssertEqual(line.element(boundBy: line.count - 1).label, "Kiểm tra đèn tại bể trước khi thử lại.")
    XCTAssertTrue(app.staticTexts["Bể 60 phòng ngủ · Đèn Love Ecology"].exists, "it doesn't say which lamp")
    XCTAssertFalse(confirm.exists, "a second send is offered")
    attachShot(app, "chat-switch-lamp-unknown-light")

    askForSwitch(app, 3)
    XCTAssertTrue(card(app, says: "Tắt đèn bể?"), "no card")
    reveal(app, confirm)
    confirm.tap()
    XCTAssertTrue(soon(confirm.label == "Đang gửi…", timeout: 5), "it doesn't say it's being sent")
    XCUIDevice.shared.press(.home)
    XCTAssertTrue(soon([.runningBackground, .runningBackgroundSuspended].contains(app.state), timeout: 30), "still in front")
    app.activate()
    XCTAssertTrue(card(app, says: "Chưa rõ đèn đã nhận lệnh chưa", timeout: 60), "left while it was sent, and the card doesn't say it isn't known")
    let open = app.buttons.matching(identifier: "chat-switch-open")
    reveal(app, open.element(boundBy: open.count - 1))
    open.element(boundBy: open.count - 1).tap()
    XCTAssertTrue(app.navigationBars["Đèn"].waitForExistence(timeout: 5), "the lamp's card didn't open Đèn")
  }

  /// The lamp hears one broadcast at a time: two of the chat's confirmed together and a colour tapped on Đèn meanwhile
  /// each go whole, in turn. Side by side, one's end cut the next short, and all three were called sent.
  func testTheLampsCommandsGoOneAtATime() {
    let app = switchChat([offer("lamp", 4, on: false), offer("lamp", 4, on: true)], "-lamp-command", "10")
    askForSwitch(app, 1)
    askForSwitch(app, 2)
    XCTAssertTrue(card(app, says: "Bật đèn bể?"), "no card")
    let confirms = app.buttons.matching(identifier: "chat-switch-confirm"), cancels = app.buttons.matching(identifier: "chat-switch-cancel")
    XCTAssertEqual(confirms.count, 2)
    reveal(app, confirms.element(boundBy: 1))
    confirms.element(boundBy: 1).tap()
    let first = confirms.element(boundBy: 0)
    repeatUntil(first.isHittable, times: 12) { app.swipeDown(velocity: .slow) }
    first.tap()
    // It waits for the other's ten seconds, then has its own.
    XCTAssertTrue(soon(first.label == "Đang gửi…", timeout: 5), "it doesn't say it's being sent")
    XCTAssertFalse(first.isEnabled || cancels.element(boundBy: 0).isEnabled, "it can be tapped again while it's sent")
    // The chat hides the tab bar; its sends go on once it's left, and the tank's chat opened again is the same thread.
    app.leavePage()
    app.openTab("Đèn")
    let yellow = app.buttons["lamp-yellow"]
    XCTAssertTrue(app.scrolledDown(to: yellow).isHittable, "no Vàng")
    yellow.tap()
    let status = element(app, "lamp-status")
    XCTAssertTrue(soon(status.label.contains("Đã gửi “Vàng”"), timeout: 90), "Vàng never went: \(status.label)")
    XCTAssertEqual(element(app, "lamp-starts").label, "3")
    XCTAssertEqual(element(app, "lamp-stops").label, "3", "one's end cut another short")
    app.openTab("Bể của tôi")
    openTankChat(app)
    for says in ["Đã gửi lệnh bật đèn. Kiểm tra đèn tại bể.", "Đã gửi lệnh tắt đèn. Kiểm tra đèn tại bể."] {
      XCTAssertTrue(app.staticTexts[says].waitForExistence(timeout: 5), "no “\(says)”")
    }
  }

  /// A command Bluetooth took and never answers is given up, and says it may have gone: the next one goes. Waited for
  /// without end, it kept every later one from the lamp, the master button's and Đèn's too.
  func testALampCommandNeverAnsweredLetsTheNextGo() {
    let app = switchChat([offer("lamp", 4, on: false), offer("lamp", 4, on: true)], "-fake-lamp-silent", "1", "-lamp-answer", "3")
    let confirm = app.buttons["chat-switch-confirm"]
    askForSwitch(app, 1)
    XCTAssertTrue(card(app, says: "Tắt đèn bể?"), "no card")
    reveal(app, confirm)
    confirm.tap()
    XCTAssertTrue(card(app, says: "Chưa rõ đèn đã nhận lệnh chưa", timeout: 40), "still waiting for Bluetooth")
    askForSwitch(app, 2)
    XCTAssertTrue(card(app, says: "Bật đèn bể?"), "no card")
    reveal(app, confirm)
    confirm.tap()
    XCTAssertTrue(card(app, says: "Đã gửi lệnh bật đèn. Kiểm tra đèn tại bể.", timeout: 40), "the next command never went")
    XCTAssertEqual(element(app, "lamp-starts").label, "2")
  }

  /// No card for a switch the reader's own records don't hold, whatever the answer offers: CO2 on, a heater called a fan, an
  /// outlet that isn't there. None in a fish's chat, which can't confirm one.
  func testNoCardForASwitchTheReadersRecordsDontHold() {
    let app = switchChat([offer("co2", 1, "switch_2", on: true), offer("fan", 1, "switch_1", on: false), offer("fan", 1, "switch_4", on: false),
                          offer("fan", 1, "switch_3", on: true)])
    for n in 1...3 { askForSwitch(app, n) }
    XCTAssertFalse(element(app, "chat-switch").waitForExistence(timeout: 2), "a card for a switch that may not go")
    // One that may, then its plug taken off the tank: confirmed, it doesn't go.
    askForSwitch(app, 4)
    XCTAssertTrue(card(app, says: "Bật quạt làm mát?"), "no card")
    app.leavePage()
    let edit = app.buttons.matching(identifier: "edit-plug").firstMatch
    XCTAssertTrue(app.scrolledDown(to: edit).isHittable)
    edit.tap()
    let remove = app.buttons["remove-plug"]
    XCTAssertTrue(app.scrolledDown(to: remove).isHittable)
    remove.tap()
    let sure = app.buttons["confirm-remove-plug"].firstMatch
    XCTAssertTrue(sure.waitForExistence(timeout: 5))
    sure.tap()
    XCTAssertTrue(sure.waitForNonExistence(timeout: 5))
    repeatUntil(element(app, "chat-entry").isHittable, times: 8) { app.swipeDown(velocity: .slow) }
    openTankChat(app)
    let confirm = app.buttons["chat-switch-confirm"]
    reveal(app, confirm)
    confirm.tap()
    XCTAssertTrue(card(app, says: "Không còn điều khiển được thiết bị này từ đây."), "its plug is off the tank, and the card doesn't say so")
    XCTAssertFalse(confirm.exists)
    attachShot(app, "chat-switch-gone-light")
  }

  /// The offer is the live answer's alone: the app closed and opened again has the answer, without it; nor does a fish's chat
  /// get one.
  func testAnOfferedSwitchDoesntComeBackWithTheThread() {
    let app = switchChat([offer("fan", 1, "switch_3", on: true)])
    askForSwitch(app, 1)
    XCTAssertTrue(card(app, says: "Bật quạt làm mát?"), "no card")
    app.terminate()
    app.launchArguments.removeAll { $0 == "-reset-defaults" || $0 == "-reset-fake-server" }
    app.launchForFlow()
    openTank(app, "Bể 60 phòng ngủ")
    openTankChat(app)
    XCTAssertTrue(element(app, "chat-answer").waitForExistence(timeout: 10), "the thread didn't come back")
    XCTAssertFalse(element(app, "chat-switch").waitForExistence(timeout: 2), "an old offer came back, ready to send")
    app.leavePage()
    openChat(app)
    ask(app, "Nuôi chung với cá gì?")
    XCTAssertTrue(element(app, "chat-answer").waitForExistence(timeout: 30), "no answer")
    XCTAssertFalse(element(app, "chat-switch").exists, "a fish's chat offers a switch")
  }

  /// At the largest text the card fills the screen: its icon just under the bar, for the shot.
  private func cardsTop(_ app: XCUIApplication) {
    let title = app.staticTexts["chat-switch-title"]
    repeatUntil(abs(title.frame.minY - 195) < 25, times: 6) {
      let by = min(max(195 - title.frame.minY, -250), 250)
      let from = app.coordinate(withNormalizedOffset: CGVector(dx: 0.02, dy: by < 0 ? 0.65 : 0.35))
      from.press(forDuration: 0.05, thenDragTo: from.withOffset(CGVector(dx: 0, dy: by)), withVelocity: .slow, thenHoldForDuration: 0.1)
    }
  }

  /// The card in the dark, and at the largest text, where its icon stands above the words and its buttons one over the
  /// other, Hủy first.
  func testTheSwitchCardInTheDarkAndAtTheLargestText() {
    for (name, more) in [("dark", []), ("dark-ax5", ["-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL"])] {
      let app = XCUIApplication()
      app.launchArguments = ["-AppleLanguages", "(vi)", "-AppleLocale", "vi_VN", "-reset-defaults", "-fixed-handbook", "-seed-tanks", "chat-switch", "-seed-tuya-keys", "-dark"]
        + XCUIApplication.standInOwner + ["-chat-offers", "[\(offer("fan", 2, "switch_1", on: false))]"] + more
      app.launchForFlow()
      openTank(app, "Bể 60 phòng ngủ")
      openTankChat(app)
      signIn(app)
      askForSwitch(app, 1)
      let confirm = app.buttons["chat-switch-confirm"], cancel = app.buttons["chat-switch-cancel"]
      XCTAssertTrue(confirm.waitForExistence(timeout: 5), "no card")
      reveal(app, confirm)
      if more.isEmpty { XCTAssertEqual(cancel.frame.midY, confirm.frame.midY, accuracy: 1) } else {
        XCTAssertLessThan(cancel.frame.maxY, confirm.frame.minY, "not one over the other, Hủy first")
        XCTAssertGreaterThanOrEqual(confirm.frame.height, 48)
        let title = app.staticTexts["chat-switch-title"], line = app.staticTexts["chat-switch-line"]
        XCTAssertEqual(title.frame.minX, line.frame.minX, accuracy: 1, "the title isn't on the card's full width")
      }
      if !more.isEmpty { cardsTop(app) }
      attachShot(app, "chat-switch-offered-\(name)")
      reveal(app, confirm)
      confirm.tap()
      let sending = app.staticTexts["Đang gửi…"]
      if sending.waitForExistence(timeout: 2) { attachShot(app, "chat-switch-sending-\(name)") }
      XCTAssertTrue(card(app, says: "Quạt không phản hồi", timeout: 40))
      reveal(app, app.buttons["chat-switch-open"])
      if !more.isEmpty { cardsTop(app) }
      attachShot(app, "chat-switch-no-answer-\(name)")
      app.terminate()
    }
  }

  private func openTank(_ app: XCUIApplication, _ name: String) {
    app.openTab("Bể của tôi")
    openTankRow(app, name)
  }

  private func openTankRow(_ app: XCUIApplication, _ name: String) {
    let row = app.buttons.matching(identifier: "tank").matching(NSPredicate(format: "label CONTAINS %@", name)).firstMatch
    XCTAssertTrue(row.waitForExistence(timeout: 5), "no tank row \(name)")
    row.tap()
    XCTAssertTrue(app.navigationBars[name].waitForExistence(timeout: 5), "tank \(name) didn't open")
  }

  private func clearAndType(_ field: XCUIElement, _ text: String) {
    let old = field.value as? String ?? ""
    field.coordinate(withNormalizedOffset: CGVector(dx: 0.98, dy: 0.5)).tap()
    field.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: old.count) + text)
  }

  private func attachShot(_ app: XCUIApplication, _ name: String) {
    RunLoop.current.run(until: Date().addingTimeInterval(0.35))
    let a = XCTAttachment(screenshot: app.screenshot())
    a.name = name
    a.lifetime = .keepAlways
    add(a)
  }

  /// The neon's chat, signed in, its question answered with one of each kind of block.
  private func answerWithEveryBlock(_ app: XCUIApplication) {
    openChat(app)
    signIn(app)
    ask(app, "Neon và cá đĩa khác nhau thế nào?")
    XCTAssertTrue(element(app, "chat-answer").waitForExistence(timeout: 30), "no whole answer")
  }

  private func launch(_ more: String...) -> XCUIApplication {
    let app = XCUIApplication()
    app.launchArguments = ["-AppleLanguages", "(vi)", "-AppleLocale", "vi_VN", "-reset-defaults", "-fixed-handbook", "-fake-accounts", "on",
                           "-reset-fake-server"] + more
    // The old look's: every flow here opens the chat through Tìm's search. V2FlowTests opens it in v2.
    app.launchForFlow()
    return app
  }

  private func element(_ app: XCUIApplication, _ id: String) -> XCUIElement { app.descendants(matching: .any)[id].firstMatch }

  /// `e` reached the screen: its pixels aren't one flat colour. XCUITest's tree keeps a view that was never drawn.
  private func drawn(_ e: XCUIElement) -> Bool {
    RunLoop.current.run(until: Date().addingTimeInterval(0.6))
    guard let image = e.screenshot().image.cgImage else { return false }
    let w = image.width, h = image.height
    var pixels = [UInt8](repeating: 0, count: w * h * 4)
    let drew: Void? = CGContext(data: &pixels, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4, space: CGColorSpaceCreateDeviceRGB(),
                                bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)?.draw(image, in: CGRect(x: 0, y: 0, width: w, height: h))
    guard drew != nil else { return false }
    var low = Int.max, high = Int.min
    for i in stride(from: 0, to: pixels.count, by: 4) {
      let r = Int(pixels[i]), g = Int(pixels[i + 1]), b = Int(pixels[i + 2])
      let tone: Int = r + g + b
      low = min(low, tone)
      high = max(high, tone)
    }
    return high - low > 200
  }

  /// True once `done` holds, within `timeout` seconds.
  private func soon(_ done: @autoclosure () -> Bool, timeout: TimeInterval = 5) -> Bool {
    let end = Date().addingTimeInterval(timeout)
    while Date() < end {
      if done() { return true }
      RunLoop.current.run(until: Date().addingTimeInterval(0.2))
    }
    return done()
  }

  /// The neon's page, its chat's entry under its facts.
  private func openFishIdChat(_ app: XCUIApplication) {
    openFishId(app)
    let apple = element(app, "apple-sign-in")
    reveal(app, apple)
    apple.tap()
    let send = element(app, "fish-id-send")
    reveal(app, send)
    send.tap()
    let entry = element(app, "chat-entry")
    reveal(app, entry)
    XCTAssertTrue(entry.label.contains("Hỏi về con cá này"), entry.label)
    entry.tap()
  }

  private func openChat(_ app: XCUIApplication) {
    open(app, "Ca neon")
    let entry = element(app, "chat-entry")
    reveal(app, entry)
    XCTAssertTrue(entry.label.contains("Hỏi về cá neon"), entry.label)
    entry.tap()
    XCTAssertTrue(element(app, "chat").waitForExistence(timeout: 5), "no chat screen")
  }

  private func open(_ app: XCUIApplication, _ query: String) {
    let field = searchField(app)
    XCTAssertTrue(field.waitForExistence(timeout: 5), "no search field")
    field.tap()
    field.typeText(query)
    let row = app.descendants(matching: .any).matching(identifier: "item").firstMatch
    XCTAssertTrue(row.waitForExistence(timeout: 5), "nothing found for \(query)")
    row.tap()
  }

  /// v2's search, its last tab.
  private func searchField(_ app: XCUIApplication) -> XCUIElement {
    let tabs = app.tabBars.buttons
    XCTAssertTrue(tabs.firstMatch.waitForExistence(timeout: 10), "no tabs")
    tabs.element(boundBy: tabs.count - 1).tap()
    return app.searchFields.firstMatch
  }

  private func openFishId(_ app: XCUIApplication) {
    let field = searchField(app)
    XCTAssertTrue(field.waitForExistence(timeout: 5), "no search field")
    field.tap()
    field.typeText("nhan dien")
    let row = app.descendants(matching: .any).matching(identifier: "item").matching(NSPredicate(format: "label BEGINSWITH 'Đây là cá gì?'")).firstMatch
    XCTAssertTrue(row.waitForExistence(timeout: 5), "no fish-ID tool")
    row.tap()
  }

  /// From the screen's own sign-in card.
  private func signIn(_ app: XCUIApplication) {
    let apple = element(app, "apple-sign-in")
    XCTAssertTrue(apple.waitForExistence(timeout: 5), "no sign-in on the chat")
    apple.tap()
    XCTAssertTrue(app.buttons.matching(identifier: "chat-chip").firstMatch.waitForExistence(timeout: 10), "still signed out")
  }

  private func ask(_ app: XCUIApplication, _ q: String) {
    let box = element(app, "chat-box")
    XCTAssertTrue(box.waitForExistence(timeout: 5), "no box")
    box.tap()
    box.typeText(q)
    app.buttons["chat-send"].tap()
  }

  /// Scrolls until `e` can be tapped, its middle above the box. XCUITest calls an element hittable with a sliver of it on
  /// the screen, or its middle behind the box's glass, where a tap reaches neither.
  private func reveal(_ app: XCUIApplication, _ e: XCUIElement, times: Int = 12) {
    let box = element(app, "chat-box")
    func clear() -> Bool { e.exists && e.isHittable && (!box.exists || e.frame.midY < box.frame.minY - 16) }
    repeatUntil(clear(), times: times) {
      app.coordinate(withNormalizedOffset: CGVector(dx: 0.02, dy: 0.7))
        .press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.02, dy: 0.4)), withVelocity: .fast, thenHoldForDuration: 0.1)
    }
    XCTAssertTrue(clear(), "\(e) not found, or behind the box")
  }
}
