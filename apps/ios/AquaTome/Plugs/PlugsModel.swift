import Foundation
import Observation
import Plugs
import Tanks
import Telemetry

/// The reader's smart plugs (docs/smart-plugs.md): the Tuya project keys kept on this phone, the source they open
/// (Tuya's cloud, called by the phone; no AquaTome account), and the board the tank screens show. Without keys there
/// is no source, and nothing is asked of anyone.
@Observable
@MainActor
final class PlugsModel {
  let board = PlugBoard()
  /// The data center of the keys kept here; nil when there are none.
  private(set) var dataCenter: TuyaDataCenter?
  /// Whose plugs the board shows (the keys' digest): the tank screen reads the list again when it changes.
  private(set) var owner: String?

  enum Check: Equatable {
    /// The keys work; they're kept.
    case ok(PlugList)
    /// Tuya refused them, or couldn't be reached: not kept.
    case failed(PlugError)
    /// They work, but the Keychain wouldn't keep them.
    case notKept
  }

  @ObservationIgnored private let store: TuyaKeyStore
  @ObservationIgnored private let source: (TuyaKeys) -> TuyaPlugs
  /// Where the plugs come from, with the keys kept here; nil without keys. A light's card reads its outlet's timers from it.
  @ObservationIgnored private(set) var current: TuyaPlugs?
  /// The app's anonymous telemetry: how each switch went, never which plug. The app sets it.
  @ObservationIgnored var telemetry: Telemetry?

  init(store: TuyaKeyStore = TuyaKeyStore(), source: @escaping (TuyaKeys) -> TuyaPlugs = { TuyaPlugs(keys: $0) }) {
    self.store = store
    self.source = source
    // The Keychain outlives the app: a reinstall starts with no keys, as a first install does.
    if !UserDefaults.standard.bool(forKey: "plugs.installed") {
      store.delete()
      UserDefaults.standard.set(true, forKey: "plugs.installed")
    }
    if let keys = store.read() { use(keys) }
    board.switched = { [weak self] outcome in
      let event: Event = switch outcome {
      case .confirmed: .action(.plugSwitch, ok: true)
      case .unconfirmed: .action(.plugSwitch, ok: false, kind: .unconfirmed)
      case .unknown: .action(.plugSwitch, ok: false, kind: .unknown)
      case .refused(let e): .action(.plugSwitch, ok: false, kind: Event.Kind(e))
      }
      self?.telemetry?.record(event)
    }
  }

  /// The tank screen opened, or the reader pulled to refresh.
  func refresh() async { await board.refresh(current) }

  /// Reads the list with these keys, and keeps them once they work.
  func check(_ keys: TuyaKeys) async -> Check {
    let s = source(keys)
    let list: PlugList
    do { list = try await s.list() } catch { return .failed(error as? PlugError ?? .badReply) }
    do { try store.save(keys) } catch { return .notKept }
    use(keys, s)
    return .ok(list)
  }

  /// Forgets the keys on this phone. The plug records on tanks stay; nothing is switched. False when the Keychain kept
  /// them: then nothing changes here.
  func removeKeys() async -> Bool {
    guard store.delete() else { return false }
    current = nil
    dataCenter = nil
    owner = nil
    await board.refresh(nil)
    return true
  }

  private func use(_ keys: TuyaKeys, _ s: TuyaPlugs? = nil) {
    let s = s ?? source(keys)
    current = s
    dataCenter = keys.dataCenter
    owner = s.owner
  }

  #if DEBUG
  /// The simulator (every UI test): a stand-in Tuya cloud with made-up keys and strips, keys kept in memory, so no test
  /// reaches Tuya; `-seed-tuya-keys` starts with its keys entered. `-real-tuya` tries Tuya itself from the simulator.
  /// `-stand-in-strip <name>` names the first strip as its owner would in Smart Life (the App Store's screenshots, in
  /// each language). `-stand-in-timer enabled` gives its first outlet ("Đèn") Smart Life timers, off at 00:00 and on at
  /// 18:00 every day; `disabled`, the same timers turned off. `-stand-in-offline`: no network to it. `-stand-in-hand
  /// switch_1=off,10`: 10 s after the stand-in cloud is next told to switch the first strip's outlet the other way, a
  /// hand switches it so (the master button's flows).
  static func forSimulator(_ args: [String]) -> PlugsModel {
    let strip = args.firstIndex(of: "-stand-in-strip").flatMap { $0 + 1 < args.count ? args[$0 + 1] : nil } ?? "Ổ cắm bể 60"
    let timer = args.firstIndex(of: "-stand-in-timer").flatMap { $0 + 1 < args.count ? args[$0 + 1] : nil }
    var first = FakeTuya.Device(id: "fake-strip-1", name: strip, status: [("switch_1", .bool(true)), ("switch_2", .bool(false)), ("switch_3", .bool(false)), ("switch_led", .bool(true)), ("countdown_1", .number(0))],
                                names: [("switch_1", "Đèn"), ("switch_2", "CO2")])
    if let timer, timer == "enabled" || timer == "disabled" {
      let status = timer == "enabled" ? 1 : 0
      first.timers = try! JSON.parse(Data(#"""
        [{ "category": { "category": "category_switch_1", "status": 1 }, "groups": [
          { "id": "1000000001", "timers": [{ "functions": [{ "code": "switch_1", "value": false }], "loops": "1111111", "time": "00:00", "status": \#(status), "timezone_id": "Asia/Ho_Chi_Minh", "date": "20261101" }] },
          { "id": "1000000002", "timers": [{ "functions": [{ "code": "switch_1", "value": true }], "loops": "1111111", "time": "18:00", "status": \#(status), "timezone_id": "Asia/Ho_Chi_Minh", "date": "20261101" }] }
        ] }]
        """#.utf8))
    }
    let fake = FakeTuya(accessId: standInKeys.accessId, accessSecret: standInKeys.accessSecret, devices: [
      first,
      // One that never confirms, one that drops off the network when switched.
      // The first has a second outlet for the chat's switch card alone: its CO2, not known to have shut.
      { var d = FakeTuya.Device(id: "fake-strip-2", name: "Ổ cắm kệ", status: [("switch_1", .bool(true))] + (args.contains("chat-switch") ? [("switch_2", .bool(true))] : []), names: [("switch_1", "Lọc")]); d.ignores = true; return d }(),
      { var d = FakeTuya.Device(id: "fake-strip-3", name: "Ổ cắm ban công", status: [("switch_1", .bool(true))], names: [("switch_1", "Sủi khí")]); d.dropsOff = true; return d }(),
      FakeTuya.Device(id: "fake-sensor", name: "Nhiệt kế", status: [("va_temperature", .number(260))]),
    ])
    fake.offline = args.contains("-stand-in-offline")
    if let i = args.firstIndex(of: "-stand-in-hand"), i + 1 < args.count {
      let parts = args[i + 1].split(separator: ",").map(String.init)
      let kv = parts[0].split(separator: "=").map(String.init)
      if parts.count == 2, kv.count == 2, let after = Double(parts[1]) {
        let (code, on) = (kv[0], kv[1] == "on")
        let told: @Sendable (JSON) -> Bool = { c in c.object?["commands"]?.array?.first?.object?["code"]?.string == code && c.object?["commands"]?.array?.first?.object?["value"] == .bool(!on) }
        Task { @MainActor in
          let before = fake.commands.count
          while !fake.commands.dropFirst(before).contains(where: told) { try? await Task.sleep(for: .milliseconds(300)) }
          try? await Task.sleep(for: .seconds(after))
          if let j = fake.devices[0].status.firstIndex(where: { $0.code == code }) { fake.devices[0].status[j].value = .bool(on) }
        }
      }
    }
    let model = PlugsModel(store: TuyaKeyStore(inMemory: true)) { TuyaPlugs(keys: $0, send: { try await fake.send($0) }) }
    if args.contains("-seed-tuya-keys") {
      TuyaKeyStore.memory = standInKeys
      model.use(standInKeys)
    }
    return model
  }

  /// The stand-in project's keys, as a UI test types them.
  static let standInKeys = TuyaKeys(accessId: "fake-access-id", accessSecret: "fake-access-secret", dataCenter: .westernAmerica)
  #endif
}
