/// A keeper's first try of AquaTome's commands on their own Love Ecology light (docs/design/light-any-keeper.md). The light
/// says nothing back, so what it did is what the keeper answers. Pure: the app sends, and draws the step.
///
/// Each send takes the other of two colours than the last that went out, or may have: a light that took an orange shows
/// nothing at a second one, and its keeper would answer no about a light that works.
public struct LampTry: Sendable, Equatable {
  public enum Step: Sendable, Equatable {
    /// What to do, before the first send.
    case before
    case sending
    /// It went whole: did the light turn `colour`?
    case question
    /// After a first no: closer to the light.
    case closer
    /// After a second: the light doesn't take the commands.
    case refused
  }

  public private(set) var step = Step.before
  /// The colour the step names, a recording's id: the next to send, or the one being sent or asked about.
  public private(set) var colour: String
  private var last: String?
  private var noes = 0

  /// `last`: the colour this phone last sent the light, or may have.
  public init(last: String?) {
    self.last = last
    colour = Self.next(after: last)
  }

  /// Neither is a colour a tank's light usually shows, and few people see the two alike.
  static func next(after last: String?) -> String { last == "orange" ? "blue" : "orange" }

  /// Gửi thử and Gửi thử lần nữa; after the question, "Chưa kịp nhìn, gửi lại", which is no answer.
  public mutating func send() {
    switch step {
    case .before, .closer, .question: colour = Self.next(after: last)
    case .sending, .refused: return
    }
    step = .sending
  }

  /// The send has ended: whole, or not. `last`: as in `init`, now.
  public mutating func ended(whole: Bool, last: String?) {
    guard step == .sending else { return }
    self.last = last
    if whole {
      step = .question
    } else {
      back()
    }
  }

  public mutating func no() {
    guard step == .question else { return }
    noes += 1
    back()
  }

  /// "Thử lại từ đầu".
  public mutating func restart() {
    noes = 0
    back()
  }

  private mutating func back() {
    colour = Self.next(after: last)
    step = noes == 0 ? .before : noes == 1 ? .closer : .refused
  }
}
