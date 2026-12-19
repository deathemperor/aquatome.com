import Testing
@testable import FishLamp

/// The steps and the two colours of a keeper's first try (docs/design/light-any-keeper.md, sections 2 and 4).
@Suite struct LampTryTests {
  /// One send that goes whole; the colour it sent.
  private func sent(_ t: inout LampTry) -> String {
    t.send()
    #expect(t.step == .sending)
    let colour = t.colour
    t.ended(whole: true, last: colour)
    #expect(t.step == .question)
    #expect(t.colour == colour, "the question names another colour than the one sent")
    return colour
  }

  @Test func twoNoesEndIt() {
    var t = LampTry(last: nil)
    #expect(t.step == .before)
    #expect(t.colour == "orange")
    #expect(sent(&t) == "orange")
    t.no()
    #expect(t.step == .closer)
    #expect(t.colour == "blue", "closer names the colour just sent")
    #expect(sent(&t) == "blue")
    t.no()
    #expect(t.step == .refused)
    t.send()
    #expect(t.step == .refused)
  }

  @Test func sentAgainIsNoAnswerAndTakesTheOtherColour() {
    var t = LampTry(last: nil)
    #expect([sent(&t), sent(&t), sent(&t)] == ["orange", "blue", "orange"])
    t.no()
    #expect(t.step == .closer, "two sends again counted as a no")
    #expect(sent(&t) == "blue")
  }

  @Test func aSendThatNeverStartedKeepsItsColourAndPage() {
    var t = LampTry(last: nil)
    t.send()
    t.ended(whole: false, last: nil)
    #expect(t.step == .before)
    #expect(t.colour == "orange")
    _ = sent(&t)
    t.no()
    t.send()
    t.ended(whole: false, last: "orange")
    #expect(t.step == .closer, "it counted as a no, or lost the first")
    #expect(t.colour == "blue")
  }

  @Test func aSendCutPartWayTakesTheOtherColourNext() {
    var t = LampTry(last: nil)
    t.send()
    t.ended(whole: false, last: "orange")
    #expect(t.step == .before)
    #expect(t.colour == "blue")
  }

  @Test func startedAgainCountsFromNothingInTheNextColour() {
    var t = LampTry(last: nil)
    _ = sent(&t); t.no(); _ = sent(&t); t.no()
    t.restart()
    #expect(t.step == .before)
    #expect(t.colour == "orange")
    #expect(sent(&t) == "orange")
    t.no()
    #expect(t.step == .closer, "the noes before were still counted")
  }

  @Test func openedAgainNeverRepeatsTheLastColour() {
    #expect(LampTry(last: "orange").colour == "blue")
    #expect(LampTry(last: "blue").colour == "orange")
    #expect(LampTry(last: "red").colour == "orange")
  }

  @Test func aLateEndChangesNothing() {
    var t = LampTry(last: nil)
    _ = sent(&t)
    t.ended(whole: false, last: "blue")
    #expect(t.step == .question)
    #expect(t.colour == "orange")
    t.no()
    t.no()
    #expect(t.step == .closer, "one answer counted twice")
  }

  /// Both are colours the kit can send.
  @Test(arguments: ["orange", "blue"]) func eachIsARecordedColour(_ id: String) {
    let c = FishLamp.loveEcology.first { $0.id == id }
    #expect(c.flatMap { FishLamp.colour(like: $0, brightness: 0.5, sequence: 1) } != nil)
  }
}
