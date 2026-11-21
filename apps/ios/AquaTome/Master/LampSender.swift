import FishLamp
import Foundation
import Observation
import Tanks

/// The phone's one broadcaster for the Love Ecology lamp, shared by its card and the master button: two would talk over
/// each other. Made at the first send.
@MainActor
enum LampRadio {
  static let air: LampAir = {
    #if DEBUG && targetEnvironment(simulator)
    FakeLampAir()
    #else
    BluetoothLampAir()
    #endif
  }()
  /// The light's gap between two broadcasts, whichever sends them: about two seconds (on 14 Nov it didn't take an orange
  /// begun 0.9 s after a yellow it took had ended). `-lamp-gap <seconds>` in a debug build, so a flow can act while a
  /// send waits its turn.
  nonisolated static let gap: Duration = {
    #if DEBUG
    let args = ProcessInfo.processInfo.arguments
    if let i = args.firstIndex(of: "-lamp-gap"), i + 1 < args.count, let s = Double(args[i + 1]) { return .seconds(s) }
    #endif
    return .seconds(2)
  }()
  /// Who broadcasts now. A stop from another (the card's three seconds ending after the button took over) is ignored.
  private static var holder: ObjectIdentifier?
  /// When the last broadcast ended, the card's or the button's: the next, either's, waits the gap after it. Kept here,
  /// not by the card, which may not have seen the button's step (Đèn not showing).
  private(set) static var lastEnded: ContinuousClock.Instant?

  /// A start Bluetooth had and cut before it answered (stopped, replaced, or Bluetooth reset as it began) may have gone:
  /// its end is marked as it's told, so the next broadcast, either's, waits the gap after it (Codex, 20 Nov).
  static func start(_ uuids: [String], by who: AnyObject, allowed: @escaping @MainActor () -> Bool = { true },
                    done told: @escaping @MainActor (LampAirError?) -> Void) {
    holder = ObjectIdentifier(who)
    let done: @MainActor (LampAirError?) -> Void = { e in
      if e == .cut { lastEnded = .now }
      told(e)
    }
    air.start(uuids, allowed: allowed, done: done)
  }

  /// Whether `who` still broadcasts: false once another took the broadcaster, or after a stop.
  static func holds(_ who: AnyObject) -> Bool { holder == ObjectIdentifier(who) }

  /// The end is marked before the broadcast stops: the stop answers a start not yet answered at once, and the card's
  /// answer may ask for its next send there, which must wait the gap after this one (Fable, 20 Nov).
  static func stop(by who: AnyObject) {
    guard holds(who) else { return }
    holder = nil
    lastEnded = .now
    air.stop()
  }

  /// The broadcaster for `who` (the button's lamp step): another's broadcast still going (the card's three seconds) ends
  /// here, and the step then waits the gap after it, as after any other.
  static func take(by who: AnyObject) {
    guard let h = holder, h != ObjectIdentifier(who) else { return }
    holder = nil
    lastEnded = .now
    air.stop()
  }

  /// Returns once the gap after the last broadcast has passed (at once if it has).
  static func gapPassed() async {
    while let e = lastEnded, ContinuousClock.now < e + gap {
      do { try await Task.sleep(until: e + gap, clock: .continuous) } catch { return }
    }
  }
}

/// The last command this phone sent the lamp (its card's off, on or a colour, or the master button's), kept across
/// launches: the lamp reports nothing, so this is all the phone knows of it, and what the master button puts it back to.
enum LampMemory {
  private static let key = "lamp.last", atKey = "lamp.lastAt", lookKey = "lamp.look", byteKey = "lamp.byte0"

  static var last: DeviceCommand? {
    UserDefaults.standard.data(forKey: key).flatMap { try? JSONDecoder().decode(DeviceCommand.self, from: $0) }
  }

  /// How the card left the lamp with `last`, when its recording alone can't say it: a swatch below 100%, or a wheel
  /// colour (`LampLook`). Nil when the recording says it, or when the lamp is off.
  static var look: LampLook? {
    UserDefaults.standard.data(forKey: lookKey).flatMap { try? JSONDecoder().decode(LampLook.self, from: $0) }
  }

  /// When it was sent.
  static var lastAt: Date? { UserDefaults.standard.object(forKey: atKey) as? Date }

  /// Every write sets the look with the command, or clears it: one off, one on in a colour not known, and one as its
  /// recording leave none.
  static func remember(_ c: DeviceCommand, look: LampLook? = nil) {
    let kept = DeviceCommand(device: c.device, on: c.on, colour: c.on ? c.colour : nil)
    UserDefaults.standard.set(try? JSONEncoder().encode(kept), forKey: key)
    UserDefaults.standard.set(c.on ? look.flatMap { try? JSONEncoder().encode($0) } : nil, forKey: lookKey)
    UserDefaults.standard.set(Date(), forKey: atKey)
  }

  /// The card sent one of its recordings: off, on or a colour; or a swatch at a level below 100% (`look`). "On" keeps the
  /// colour and look the lamp was last left in. Its trials say nothing of what the lamp shows.
  static func sent(_ id: String, look: LampLook? = nil) {
    switch id {
    case "off": remember(DeviceCommand(device: "", on: false))
    case "on": remember(DeviceCommand(device: "", on: true, colour: last?.on == true ? last?.colour : nil), look: last?.on == true ? Self.look : nil)
    case _ where DeviceCommand.colours.contains(id): remember(DeviceCommand(device: "", on: true, colour: id), look: look)
    default: break
    }
  }

  /// Byte 0 for a lamp command built anew, the card's or the master button's: one count for both, so neither sends the
  /// other's last again (whether the light drops one it has seen lately is open, FishLamp.sequence). `card`: the card's
  /// own last, kept before this count was shared, which it starts from.
  static func nextByte(after card: UInt8?) -> UInt8 {
    let last = (UserDefaults.standard.object(forKey: byteKey) as? Int).map { UInt8(truncatingIfNeeded: $0) }
    let b = FishLamp.sequence(shared: last, card: card)
    UserDefaults.standard.set(Int(b), forKey: byteKey)
    return b
  }
}

/// A lamp command as the owner's recordings send it: off; on; or on, then the colour. Each for three seconds, two
/// seconds apart (a colour begun 0.9 s after another ended wasn't taken, 14 Nov); the first after the light's gap since
/// the last broadcast, the card's included, whose send still going ends first.
@MainActor
@Observable
final class LampSender {
  /// The recordings broadcast, by id, for the UI tests (`master-lamp-sent` on the master card, debug builds).
  private(set) var sent: [String] = []
  /// The recordings asked of the air, by id, whether they then went or not (`master-lamp-asked`): a flow sees one waiting
  /// for Bluetooth.
  private(set) var asked: [String] = []
  /// The recordings handed to Bluetooth and cut before it said they had started (`LampAirError.cut`): they may have gone.
  private(set) var cut: [String] = []
  /// How many recordings went out, or may have.
  var mayHaveGone: Int { sent.count + cut.count }
  /// A recording's start is waiting for its answer (the watchdog's to give up).
  @ObservationIgnored private var answering = false

  static func recordings(_ c: DeviceCommand) -> [FishLamp.Command] {
    let ids = !c.on ? ["off"] : ["on"] + (c.colour.map { [$0] } ?? [])
    return ids.compactMap { id in FishLamp.loveEcology.first { $0.id == id } }
  }

  /// What goes out for `c`: its recordings, or with the card's `look`, "on" then the card's colour built at its level
  /// (as the card builds it: a swatch at the hue and saturation Fish lamp sent for it, or the wheel's), named for the
  /// flows as the card names its sends (`yellow@35`, `wheel:hhhh:ssss@60`), the level and the wheel's colour read from
  /// the frame's own bytes (`FishLamp.level(of:)`), so the name says what went. Byte 0 is taken only when one is built
  /// (`sequence`, from `LampMemory.nextByte`).
  static func commands(_ c: DeviceCommand, look: LampLook?, sequence: () -> UInt8) -> [FishLamp.Command] {
    guard c.on, let look, look.colour == c.colour else { return recordings(c) }
    let on = recordings(DeviceCommand(device: c.device, on: true))
    let level = min(max(look.level, 1), 100), brightness = Double(level) / 100
    let built: FishLamp.Command?
    if let colour = look.colour {
      built = FishLamp.loveEcology.first { $0.id == colour }.flatMap { FishLamp.colour(like: $0, brightness: brightness, sequence: sequence()) }
        .flatMap { b in FishLamp.level(of: b).map { FishLamp.Command(id: "\(colour)@\($0)", sent: b.sent) } }
    } else if let hue = look.hue, let saturation = look.saturation {
      built = FishLamp.colour(hue: hue, saturation: saturation, brightness: brightness, sequence: sequence()).flatMap { b in
        let p = b.plain, hex = { (i: Int) in String(format: "%02x%02x", p[i], p[i + 1]) }
        return FishLamp.level(of: b).map { FishLamp.Command(id: "wheel:\(hex(10)):\(hex(12))@\($0)", sent: b.sent) }
      }
    } else {
      built = nil
    }
    // A look that can't be built (a colour no recording has) goes back as the recordings say it.
    guard let built, on.count == 1 else { return recordings(c) }
    return on + [built]
  }

  /// How `c` reads in the master button's log, by what `commands` sends, with nothing built.
  static func names(_ c: DeviceCommand, look: LampLook?) -> String {
    commands(c, look: look, sequence: { 0 }).map(\.id).joined(separator: "+")
  }

  #if DEBUG
  /// `-lamp-colour-wait <seconds>`: a colour waits that much longer after "on", so a flow can sign out between them; with
  /// `-test-gates`, until the test opens `lamp-colour-<n>` (n: 1 for the first colour due since launch, 2 for the next).
  private static let colourWait = ProcessInfo.processInfo.arguments.firstIndex(of: "-lamp-colour-wait")
    .flatMap { i in ProcessInfo.processInfo.arguments.dropFirst(i + 1).first.flatMap(TimeInterval.init) }
  private static var colours = 0
  #endif

  /// Nil when every recording went out; why not otherwise (then the rest aren't sent). `allowed` is asked before each
  /// recording, and again as its broadcast begins, after any wait for Bluetooth: no, and it and the rest don't go (the
  /// master button's owner signed out since, Codex, 17 Nov). `hold`, first, as each recording is due (after the light's
  /// gap): the master button's wait for a sign-out tapped and not yet answered, then whether it may still go. A colour due
  /// while a sign-out that then failed was on its way was dropped (Codex, 21 Nov).
  func send(_ c: DeviceCommand, look: LampLook? = nil, allowed: @escaping @MainActor () -> Bool = { true },
            hold: @MainActor () async -> Bool = { true }) async -> LampAirError? {
    let list = Self.commands(c, look: look, sequence: { LampMemory.nextByte(after: LoveEcologyModel.keptByte0) })
    guard !list.isEmpty else { return .failed }
    for (i, r) in list.enumerated() {
      if i > 0 {
        try? await Task.sleep(for: .seconds(2))
      } else {
        LampRadio.take(by: self)
        await LampRadio.gapPassed()
      }
      #if DEBUG
      if i > 0, let wait = Self.colourWait {
        Self.colours += 1
        try? await TestGate.wait("lamp-colour-\(Self.colours)", or: .seconds(wait))
      }
      #endif
      guard await hold(), allowed() else {
        // "On" went out and its colour doesn't: the lamp is on, in a colour not known.
        if i > 0 { LampMemory.remember(DeviceCommand(device: c.device, on: true)) }
        return .failed
      }
      asked.append(r.id)
      // Given up after the card's five seconds with no answer, as the card gives up: stopped, the broadcaster answers it at
      // once, `.cut` if Bluetooth had it (it may have gone), `.failed` if not. Without it, a start Bluetooth never answered
      // held the press for good (Codex, 20 Nov).
      answering = true
      let watchdog = Task { [weak self] in
        try? await Task.sleep(for: LoveEcologyModel.answer)
        guard !Task.isCancelled, let self, self.answering else { return }
        LampRadio.stop(by: self)
      }
      // Answered once: when the broadcast started, or why not.
      let started: LampAirError? = await withCheckedContinuation { done in
        LampRadio.start(r.uuids, by: self, allowed: allowed) { [weak self] e in
          self?.answering = false
          done.resume(returning: e)
        }
      }
      watchdog.cancel()
      if let started {
        if started == .cut { cut.append(r.id) }
        // "On" went out and its colour didn't: the lamp is on, in a colour not known.
        if i > 0 { LampMemory.remember(DeviceCommand(device: c.device, on: true)) }
        return started
      }
      sent.append(r.id)
      try? await Task.sleep(for: LoveEcologyModel.seconds)
      LampRadio.stop(by: self)
    }
    // The look only when its frame went: one that couldn't be built went back as the recordings say (Fable, 21 Nov).
    LampMemory.remember(c, look: list.map(\.id) == Self.recordings(c).map(\.id) ? nil : look)
    return nil
  }
}

extension LampAirError {
  /// What the lamp's card says of it.
  var line: String {
    switch self {
    case .off: String(localized: "Bật Bluetooth để gửi lệnh tới đèn.", bundle: .app)
    case .refused: String(localized: "AquaTome chưa được dùng Bluetooth. Bật trong Cài đặt → AquaTome → Bluetooth.", bundle: .app)
    case .unsupported: String(localized: "Máy này không có Bluetooth.", bundle: .app)
    case .failed: String(localized: "Không gửi được lệnh tới đèn. Thử lại.", bundle: .app)
    case .cut: String(localized: "Không rõ đèn Love Ecology đã nhận lệnh chưa. Bạn xem lại đèn.", bundle: .app)
    }
  }
}
