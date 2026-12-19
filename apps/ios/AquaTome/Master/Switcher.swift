import FishLamp
import Foundation
import Plugs
import Tanks

/// Sets one device as a `DeviceCommand` says: a plug's outlet through the plug board (docs/smart-plugs.md), the Love
/// Ecology lamp by broadcast. Once, never retried or queued. The master button's steps go through it, and so do the
/// chat's commands (never undone at the master button's end: they aren't its steps).
@MainActor
final class Switcher {
  let tanks: TanksModel
  let plugs: PlugsModel
  let lamp = LampSender()

  init(tanks: TanksModel, plugs: PlugsModel) {
    self.tanks = tanks
    self.plugs = plugs
  }

  #if DEBUG
  /// Roles by outlet code, standing in for the outlet's record: one changed while a press runs (another phone's sync),
  /// for the UI tests (`-master-role-mid-press`).
  var changedRoles: [String: String] = [:]
  #endif

  /// The outlet's role as it is now: a heater or CO2 when any record of the same strip marks it so, whichever record the
  /// command was made from (TankStore.strictestRole, the chief, 18 Nov); else its record's own.
  func role(_ c: DeviceCommand) -> String? {
    guard let code = c.outlet else { return nil }
    #if DEBUG
    if let role = changedRoles[code] { return role }
    #endif
    return tanks.store.strictestRole(device: c.device, outlet: code)
  }

  /// `set`, for the master button: refused unless the outlet's role now allows it (MasterButton.allows: CO2 never on, a
  /// heater never), whatever its role was when the button was pressed, and `still` says yes (the owner signed in, in the
  /// press's session). Checked as it is sent, and again right before each command leaves: a plug's after any wait for
  /// a token, and once more if it is sent again for a stale one; each of the lamp's recordings (Codex, 17 Nov). With
  /// whether its command may have reached the device (false when refused before anything went).
  func send(_ c: DeviceCommand, still: @escaping @MainActor @Sendable () -> Bool) async -> (result: SwitchResult, mayHaveSent: Bool) {
    if let why = withdrawal(c, still: still) { return (.failed(words(why, c)), false) }
    let allowed: @MainActor @Sendable () -> Bool = { [unowned self] in self.withdrawal(c, still: still) == nil }
    // Withdrawn as it was about to go: why, in the button's words, only when nothing of it went (CommandEnd).
    let (result, sent) = await set(c, allowed: allowed, withdrawn: { self.withdrawal(c, still: still) })
    return (result, sent)
  }

  func setByButton(_ c: DeviceCommand, still: @escaping @MainActor @Sendable () -> Bool) async -> SwitchResult {
    await send(c, still: still).result
  }

  /// `set`, for a switch the reader confirmed in the chat: it goes only while `holds` says yes (the same account, and the
  /// records' stricter guard, DeviceCommand.mayGo), asked as it is sent and again right before each command leaves.
  func send(_ c: DeviceCommand, holds: @escaping @MainActor @Sendable () -> Bool) async -> (result: SwitchResult, mayHaveSent: Bool) {
    guard holds() else { return (.failed(words(.role, c)), false) }
    let (result, sent) = await set(c, allowed: holds, withdrawn: { holds() ? nil : .role })
    return (result, sent)
  }

  private func withdrawal(_ c: DeviceCommand, still: @MainActor () -> Bool) -> CommandEnd.Withdrawal? {
    if !still() { return .signedOut }
    // Its record no longer on a tank (a sync deleted it, as the command waited for a token): its role, and so whether
    // another record of the strip marks it a heater, can't be read, so it doesn't go (Fable, 19 Nov).
    if gone(c) != nil || !MasterButton.allows(c, role: role(c)) { return .role }
    return nil
  }

  private func words(_ w: CommandEnd.Withdrawal, _ c: DeviceCommand) -> String {
    switch w {
    case .signedOut: MasterModel.signedOut
    // A device no longer on a tank says so, as `set` would have (Fable, 19 Nov).
    case .role: gone(c) ?? String(localized: "Nút không bật tắt ổ \(name(c)) được trong bản này.", bundle: .app)
    }
  }

  /// The outlet a command names, as the plug board knows it, and what the app calls it.
  func outlet(_ c: DeviceCommand) -> (key: PlugBoard.Outlet, name: String)? {
    guard let code = c.outlet, let plug = tanks.store.device(c.device), plug.kind == "plug", let brand = plug.brand,
          let remote = plug.remoteId, let i = plug.outlets.firstIndex(where: { $0.code == code }) else { return nil }
    let live = plugs.board.list?.plug(provider: brand, id: remote)?.outlets.first { $0.code == code }?.name
    return (PlugBoard.Outlet(provider: brand, device: remote, code: code), plug.outlets[i].title(number: i + 1, live: live))
  }

  /// What the card says of a device a command may have reached, its state not known since.
  func notKnown(_ c: DeviceCommand) -> String {
    c.isLamp ? String(localized: "Không rõ đèn Love Ecology đã nhận lệnh chưa. Bạn xem lại đèn.", bundle: .app)
      : String(localized: "Không rõ ổ \(name(c)) đã đổi chưa: xem trong Bể của tôi.", bundle: .app)
  }

  /// What the app calls the device: the lamp's name, or the outlet's.
  func name(_ c: DeviceCommand) -> String {
    c.isLamp ? String(localized: "Đèn Love Ecology", bundle: .app) : outlet(c)?.name ?? String(localized: "Ổ cắm", bundle: .app)
  }

  /// Why which devices are on a tank isn't known: the tanks on this phone weren't read (a newer app's, or unreadable), so
  /// none can be called deleted. The tank list's own words.
  var unreadTanks: String? {
    switch tanks.problem {
    case .newerStore: String(localized: "Các bể trên máy này được lưu bằng bản ứng dụng mới hơn. Cập nhật AquaTome để xem và sửa.", bundle: .app)
    case .unreadable: String(localized: "Không đọc được các bể đã lưu trên máy này. Dữ liệu được giữ nguyên.", bundle: .app)
    default: nil
    }
  }

  /// Why a command can't be sent whatever happens: its device is no longer on a tank. Nil while it is.
  func gone(_ c: DeviceCommand) -> String? {
    if c.isLamp { return tanks.store.device(c.device)?.isLoveEcology == true ? nil : String(localized: "Đèn này không còn trên bể nào.", bundle: .app) }
    return outlet(c) == nil ? String(localized: "Ổ cắm này không còn trên bể nào.", bundle: .app) : nil
  }

  /// Sets it, from the list last read (read it first: `plugs.refresh()`).
  func set(_ c: DeviceCommand) async -> SwitchResult { await set(c, allowed: { true }, withdrawn: { nil }).result }

  /// `allowed` is asked right before each command leaves; no, and nothing more goes. `withdrawn`, asked once it has
  /// ended: why it would be withdrawn now. With whether the command may have reached the device: a plug's answer lost
  /// or not confirmed may still have switched it; one refused, withdrawn or not sent didn't (CommandEnd).
  private func set(_ c: DeviceCommand, allowed: @escaping @MainActor @Sendable () -> Bool,
                   withdrawn: @MainActor () -> CommandEnd.Withdrawal?) async -> (result: SwitchResult, sent: Bool) {
    if let gone = gone(c) { return (.failed(gone), false) }
    if c.isLamp {
      await LampRadio.takeTurn()
      defer { LampRadio.endTurn() }
      let before = lamp.sent.count
      let e = await lamp.send(c, allowed: allowed)
      let end = CommandEnd.lamp(sentAny: lamp.sent.count > before, cut: e == .cut, failed: e != nil,
                                withReason: e != nil && e != .failed && e != .cut, withdrawn: withdrawn())
      return (said(end, c, name: name(c), lamp: e), !end.nothingSent)
    }
    guard let o = outlet(c) else { return (.failed(String(localized: "Ổ cắm này không còn trên bể nào.", bundle: .app)), false) }
    let (key, name) = o
    let board = plugs.board
    guard plugs.current != nil else { return (.failed(String(localized: "Chưa có khóa Tuya trên máy này: thêm trong Bể của tôi.", bundle: .app)), false) }
    guard let live = board.list?.plug(provider: key.provider, id: key.device) else {
      return (.failed(board.list == nil ? Self.unreached(name) : String(localized: "Không thấy ổ \(name) trong dự án Tuya.", bundle: .app)), false)
    }
    guard live.online, board.online(provider: key.provider, device: key.device) == true else { return (.failed(String(localized: "Ổ \(name) đang mất kết nối.", bundle: .app)), false) }
    // The board sends nothing for an outlet already being switched.
    guard !board.switching.contains(key) else { return (.failed(String(localized: "Ổ \(name) đang được bật tắt: thử lại sau.", bundle: .app)), false) }
    // This call's own outcome, even when the keys changed while it was on its way.
    let end = CommandEnd.plug(await board.set(key, on: c.on, allowed: { await allowed() }), withdrawn: withdrawn())
    return (said(end, c, name: name), !end.nothingSent)
  }

  /// What the card says of how it ended.
  private func said(_ end: CommandEnd, _ c: DeviceCommand, name: String, lamp: LampAirError? = nil) -> SwitchResult {
    switch end {
    case .done: .done
    case .withdrawn(let w): .failed(words(w, c))
    case .notSent: .failed(Self.unreached(name))
    case .refused(.plugOffline): .failed(String(localized: "Ổ \(name) đang mất kết nối.", bundle: .app))
    case .refused(let e): .failed(String(localized: "Không tới được ổ \(name): \(PlugProblem.text(e))", bundle: .app))
    case .lampNotSent: .failed((lamp ?? .failed).line)
    case .unconfirmed: .failed(String(localized: "Ổ \(name) chưa báo đã đổi.", bundle: .app))
    case .unknown: .failed(String(localized: "Không rõ ổ \(name) đã đổi chưa: xem trong Bể của tôi.", bundle: .app))
    case .lampOnOnly(.signedOut): .failed(String(localized: "Đèn Love Ecology đã bật nhưng chưa đổi màu vì bạn đã đăng xuất.", bundle: .app))
    case .lampOnOnly(.own): .failed(String(localized: "Đèn Love Ecology đã bật nhưng chưa đổi màu: \((lamp ?? .failed).line)", bundle: .app))
    case .lampOnOnly(.unknown): .failed(String(localized: "Đèn Love Ecology đã bật nhưng chưa đổi màu. Thử lại.", bundle: .app))
    case .lampUnknown(onWent: false): .failed(String(localized: "Không rõ đèn Love Ecology đã nhận lệnh chưa. Bạn xem lại đèn.", bundle: .app))
    case .lampUnknown(onWent: true): .failed(String(localized: "Đèn Love Ecology đã bật, nhưng không rõ đã đổi màu chưa. Bạn xem lại đèn.", bundle: .app))
    }
  }

  static func unreached(_ name: String) -> String { String(localized: "Không tới được ổ \(name): kiểm tra mạng rồi thử lại", bundle: .app) }

  /// What the chat may switch, as it is now: each outlet on, off or not known, and whether its plug was reached (the
  /// list read once); the lamp, only what this phone last sent it and when, never whether it is on.
  struct State: Equatable {
    let target: DeviceTarget
    let on: Bool?
    let reached: Bool
    let lastSent: DeviceCommand?
    let lastSentAt: Date?
  }

  /// `lamp`: where the app offers the lamp (the owner's account).
  func states(lamp: Bool) async -> [State] {
    await plugs.refresh()
    return DeviceCommand.offerable(tanks.store, lamp: lamp).map { t in
      if t.outlet == nil { return State(target: t, on: nil, reached: false, lastSent: LampMemory.last, lastSentAt: LampMemory.lastAt) }
      let key = outlet(DeviceCommand(device: t.device, outlet: t.outlet, on: true))?.key
      let reached = key.map { plugs.board.online(provider: $0.provider, device: $0.device) == true } ?? false
      return State(target: t, on: key.flatMap(plugs.board.on), reached: reached, lastSent: nil, lastSentAt: nil)
    }
  }
}
