import Chihiros
import ChihirosBLE
import Foundation
import Observation
import Tanks
import Telemetry
import UIKit

/// The lights screen, as the site's Chihiros page (pages/vi/cong-cu/den-chihiros.astro, scripts/light-page.ts): the light
/// card (find, connect, what the app knows of the light, quick actions), the schedule being edited, writing it.
@Observable
@MainActor
final class LightsModel {
  struct Notice: Equatable {
    let text: String
    var isError = false
    /// A button beside the text: put the last schedule back, or connect again to the light that dropped.
    var action: Action?
    /// It says what the light is doing now (a trial colour, today's colour until a time): kept across a language picked
    /// while it's still so (`noticeStillSo`).
    var lasting: Lasting?
  }
  enum Action { case undo, reconnect }
  enum Lasting { case trial, today }
  /// What the light card shows.
  enum Card { case unsupported, idle, connecting, ready }
  enum ClockState: Equatable {
    case right
    case unread
    /// Reset by a power cut: it isn't any real time.
    case lost
    /// Minutes ahead (negative: behind).
    case off(Int)
  }

  private(set) var found: [FoundLight] = []
  private(set) var isScanning = false
  /// While connecting: what it's doing (looking for a saved light, connecting, connecting again), which the card says in
  /// the app's language as it shows (`connectingText`), another picked meanwhile too.
  private(set) var connecting: Connecting?
  enum Connecting: Equatable {
    /// Looking for the saved light, by its name.
    case looking(String)
    case connecting
    case again
  }

  var connectingText: String? {
    switch connecting {
    case .looking(let name): String(localized: "Đang tìm \(name)…", bundle: .app)
    case .connecting: String(localized: "Đang kết nối…", bundle: .app)
    case .again: String(localized: "Đang kết nối lại…", bundle: .app)
    case nil: nil
    }
  }
  private(set) var light: FoundLight?
  private(set) var model: Model?
  private(set) var firmware: Int?
  private(set) var snapshot: Snapshot?
  /// When the light sent `snapshot`: its clock is compared with the phone's at that moment, not whenever the screen redraws.
  private var snapshotAt = Date()
  private(set) var isBusy = false
  private(set) var isWriting = false
  /// The light is in manual mode because of this app (a level set by hand): "Theo lịch" takes it back.
  private(set) var isManual = false
  /// Bluetooth refused or missing: the card says so, and planning still works.
  private(set) var refused: BluetoothError?
  /// The light dropped on its own; `lastLight` is connected to again without a scan.
  private(set) var isLost = false
  private var lastLight: FoundLight?
  /// The clock was set while connected.
  private(set) var synced = false
  /// The schedule written before the last write, to put back ("Hoàn tác").
  private var undo: (schedule: Schedule, name: String?)?
  var notice: Notice?
  /// "Bật với màu của lịch" left a period for today alone on the light connected, until this ends ("Theo lịch" or the
  /// first connection after it puts the schedule for every day back).
  private(set) var today: TodayMark?
  /// "Thử màu trên đèn": the light shows the colour being edited (manual mode) until the test ends.
  private(set) var trying = false
  /// The notice says what the light is doing now, and it still is: the trial colour on, today's colour before its end
  /// (Codex, 21 Nov: past it, the sentence no longer is), on the light's screen's clock (`now`, as the plan reads it).
  var noticeStillSo: Bool {
    switch notice?.lasting {
    case .trial: trying
    case .today: today.map { !$0.isOver(at: now) } ?? false
    case nil: false
    }
  }
  /// "Xem thử cả ngày": the minute of the day shown, while the day plays.
  private(set) var playMinute: Double?
  /// A schedule handle is being dragged sideways: the page holds still under the finger until it lets go.
  var draggingHandle = false
  private var playTask: Task<Void, Never>?
  /// The light the preview plays on (none: on screen only).
  private var playingOn: LightSession?
  /// The app is in the background: a preview ending there doesn't write the schedule again.
  private var leaving = false
  /// "Tắt đèn" or "Sáng hết" holds on the light (also when the store couldn't keep it): leaving the app keeps it.
  private var held = false
  /// "Tắt đèn" or "Sáng hết" is being sent: leaving or disconnecting doesn't undo it.
  private var quickRunning = false
  /// A write or "Theo lịch" is under way: it ends with the light on its schedule by itself.
  private var restoring = false
  /// The levels last sent from here (a colour test, the preview): what the light shows if the link drops.
  private var shown: [Int] = []
  /// Asked of iOS while the app, just sent to the background, puts the light back on its schedule.
  private var keptAwake = UIBackgroundTaskIdentifier.invalid
  /// The mix "Độ sáng" scales, as it was before the brightness moved: rescaling levels already rounded would drift.
  private var mix: [Int]?
  private var settingBrightness = false
  /// The app's anonymous telemetry: how connecting and writing went, never which light. The app sets it.
  @ObservationIgnored var telemetry: Telemetry?
  #if DEBUG
  /// The last frames sent, for the UI tests (the site's tests read the fake light's frames the same way).
  private(set) var sentFrames: [String] = []
  #endif

  /// The schedule being edited, kept on the phone (as the site keeps its draft) until written.
  var on = TimeOfDay(hour: 12, minute: 0) { didSet { if on != oldValue { planName = nil; edit() } } }
  var off = TimeOfDay(hour: 20, minute: 0) { didSet { if off != oldValue { planName = nil; edit() } } }
  var ramp = 30 { didSet { if ramp != oldValue { planName = nil; edit() } } }
  /// The preset the form came from, kept with the schedule written (as the site does); changing its hours drops it,
  /// changing only its levels keeps it.
  private(set) var planName: String?
  var levels = [70, 70, 70, 70] {
    didSet {
      guard levels != oldValue else { return }
      if !settingBrightness { mix = nil }
      edit()
      if trying, !filling { send(form.levels) }
    }
  }
  /// Touched since the app opened: a known light's schedule doesn't replace the reader's edits.
  private(set) var edited = false

  /// The Week Aqua screen, on the same tab and the same Bluetooth.
  let weekAqua: WeekAquaModel
  private let radio: Radio
  private let store: UserDefaults
  /// "Bể của tôi": each light connected, the schedules written to it and when its clock was set, as on the site.
  private let tanks: TanksModel?
  private var session: LightSession?
  private var scanTask: Task<Void, Never>?
  private var pending: [Int: Int] = [:]
  private var flushing = false
  /// Counts connection attempts: one that was cancelled or overtaken reports nothing.
  private var attempt = 0
  private var filling = false
  private static let draftKey = "light.draft"
  /// The day preview's length: the site's ten seconds. Debug builds take `-preview-seconds N` for the UI tests, so that a
  /// step slowed down on a loaded runner can't outlast a preview the test means to stop.
  private var previewSeconds = DayPreview.seconds

  init(radio: Radio, store: UserDefaults = .standard, tanks: TanksModel? = nil) {
    self.radio = radio
    self.store = store
    self.tanks = tanks
    weekAqua = WeekAquaModel(radio: radio, tanks: tanks)
    if radio.isRefused { refused = .unauthorized }
    #if DEBUG
    if store.double(forKey: "preview-seconds") > 0 { previewSeconds = store.double(forKey: "preview-seconds") }
    #endif
    loadDraft()
  }

  var isConnected: Bool { session != nil }
  var card: Card {
    if connecting != nil { return .connecting }
    if session != nil { return .ready }
    return refused == nil ? .idle : .unsupported
  }
  /// The light's channels; before connecting, those of the light last used here.
  var channels: [Channel] {
    model?.channels ?? savedLights.lazy.compactMap { $0.bleName.flatMap(Model.of(name:)) }.first?.channels ?? [.red, .green, .blue]
  }
  var form: Schedule { Schedule(on: on, off: off, ramp: ramp, levels: Array(levels.prefix(channels.count))) }

  /// The Chihiros lights kept on the reader's tanks, the one changed last first (Week Aqua ones are on their own screen,
  /// the Love Ecology lamp on its card).
  var savedLights: [Device] {
    (tanks?.store.liveDevices ?? []).filter { $0.kind == "light" && !$0.isWeekAqua && !$0.isLoveEcology }
      .sorted { Array($1.updatedAt.utf16).lexicographicallyPrecedes(Array($0.updatedAt.utf16)) }
  }
  /// The record of the light connected (or the one that dropped).
  var device: Device? { (light ?? (isLost ? lastLight : nil)).flatMap { tanks?.store.light(bleName: $0.name) } }
  /// The schedule last written to this light from AquaTome (here or on the site). What the light runs isn't shown as
  /// such: it may have been changed since in the My Chihiros app.
  var active: SavedSchedule? { device.flatMap { d in d.schedules.first { $0.id == d.activeScheduleId } } }
  /// The form is the schedule last written: nothing to write.
  var formIsActive: Bool {
    guard let a = active else { return false }
    let f = form
    return a.on == f.on.description && a.off == f.off.description && a.ramp == f.ramp && a.levels == f.levels
  }
  var canWrite: Bool { isConnected && !isBusy && playTask == nil && form.problem == nil && (firmware ?? 0) >= 20 && !formIsActive }
  /// The schedules written to the light from AquaTome, the last one first, as many as the site lists: once it is
  /// connected and read (the site's ready state), not while it connects or after it dropped.
  var savedSchedules: [SavedSchedule] { card == .ready ? Array(device?.schedules.prefix(6) ?? []) : [] }
  /// The first write from AquaTome replaces whatever the light holds, maybe a schedule from the My Chihiros app: ask.
  var writeNeedsConfirming: Bool { active == nil }
  var canGoBackToSchedule: Bool { isConnected && !isBusy && (isManual || trying || device?.manual != nil || today != nil) }
  /// The schedule last written from AquaTome (`active`), as the light takes it; nil if none.
  private var known: Schedule? {
    active.flatMap { a in TimeOfDay(a.on).flatMap { on in TimeOfDay(a.off).map { Schedule(on: on, off: $0, ramp: a.ramp, levels: a.levels) } } }
  }

  var clock: ClockState {
    if synced { return .right }
    guard let c = snapshot?.clock else { return .unread }
    guard let d = c.drift(from: snapshotAt) else { return .lost }
    return abs(d) <= 1 ? .right : .off(d)
  }

  /// A saved light's name: the reader's, else its model.
  static func title(_ d: Device) -> String { d.nickname ?? d.model ?? d.bleName ?? "" }

  // MARK: Finding and connecting

  func scan() {
    guard !isScanning else { return }
    found = []
    isScanning = true
    notice = nil
    scanTask = Task {
      do {
        let stream = try await radio.scan()
        let stop = Task { do { try await Task.sleep(for: .seconds(15)); self.stopScan() } catch {} }
        for await l in stream where !found.contains(where: { $0.id == l.id }) && Model.of(name: l.name) != nil {
          found.append(l)
        }
        stop.cancel()
      } catch {
        fail(error)
      }
      isScanning = false
    }
  }

  func stopScan() {
    radio.stopScan()
    scanTask?.cancel()
    isScanning = false
  }

  /// A light kept on the tanks: the one that just dropped is connected to again as it was; any other is looked for by
  /// its name first.
  func connect(saved d: Device) async {
    guard let name = d.bleName else { return }
    if isLost, let l = lastLight, l.name == name { return await reconnect() }
    stopScan()
    attempt += 1
    let mine = attempt
    connecting = .looking(Self.title(d))
    notice = nil
    do {
      let stream = try await radio.scan()
      let stop = Task { do { try await Task.sleep(for: .seconds(15)); self.radio.stopScan() } catch {} }
      var hit: FoundLight?
      for await l in stream where l.name == name { hit = l; break }
      stop.cancel()
      radio.stopScan()
      guard mine == attempt else { return }
      guard let hit else {
        connecting = nil
        notice = Notice(text: String(localized: "Không thấy \(Self.title(d)) quanh đây. Bật đèn, lại gần rồi thử lại.", bundle: .app), isError: true)
        telemetry?.record(.action(.lightConnect, ok: false, kind: .notNearby))
        return
      }
      await connect(hit)
    } catch {
      guard mine == attempt else { return }
      connecting = nil
      telemetry?.record(.action(.lightConnect, ok: false, kind: Event.Kind(error)))
      fail(error)
    }
  }

  /// The light that dropped, without a scan; if that fails, looked for again by its name.
  func reconnect() async {
    guard let l = lastLight else { return }
    if await connect(l, again: true) {
      lastLight = nil
      if let d = tanks?.store.light(bleName: l.name) { await connect(saved: d) }
    }
  }

  /// Whether it failed (an error reported; not cancelled).
  @discardableResult
  func connect(_ l: FoundLight, again: Bool = false) async -> Bool {
    guard let m = Model.of(name: l.name) else {
      notice = Notice(text: String(localized: "Đèn \(l.name) chưa được hỗ trợ.", bundle: .app), isError: true)
      telemetry?.record(.action(.lightConnect, ok: false, kind: .unsupportedModel))
      return true
    }
    stopScan()
    stopPreview() // one playing on the screen only: the light connected wasn't part of it
    attempt += 1
    let mine = attempt
    connecting = again ? .again : .connecting
    notice = nil
    defer { if mine == attempt { connecting = nil } }
    var s: LightSession?
    do {
      let link = try await radio.connect(l) { [weak self] in self?.lost() }
      guard mine == attempt else { link.disconnect(); return false } // cancelled while connecting
      let new = LightSession(name: l.name, model: m, link: link, pacing: radio.pacing)
      #if DEBUG
      new.trace = { [weak self] sent, bytes in
        guard sent, let self else { return }
        self.sentFrames = Array((self.sentFrames + [bytes.map { String(format: "%02x", $0) }.joined(separator: " ")]).suffix(12))
      }
      #endif
      s = new
      session = new
      light = l
      let before = channels.count
      model = m
      found = []
      isManual = false
      isLost = false
      lastLight = nil
      synced = false
      undo = nil
      let snap = try await new.refresh()
      guard session === new else { return false } // disconnected while reading
      let known = tanks?.store.light(bleName: l.name) != nil
      tanks?.metLight(bleName: l.name, model: m.name)
      show(snap)
      if let a = active, !edited {
        fill(Schedule(on: TimeOfDay(a.on) ?? on, off: TimeOfDay(a.off) ?? off, ramp: a.ramp, levels: a.levels), name: a.name)
        keepDraft()
      } else {
        // The levels planned for another light, fitted to this one's channels (a white-only light takes the brightest).
        let fitted = fit(Array(levels.prefix(before)), to: m.channels.count)
        for (i, l) in fitted.enumerated() where i < levels.count { levels[i] = l }
      }
      // A period for today alone ("Bật với màu của lịch") whose day is over: the schedule for every day again, before the
      // same weekday comes round and runs it again. One that can't be written now stays marked, for the next connection or
      // "Theo lịch".
      var unended: Error?
      if let mark = loadToday(l.name), mark.isOver(at: now), let everyday = self.known, new.canWriteSchedule {
        do {
          if let written = try await new.backToSchedule(everyday, now: now) { show(written) }
          synced = true // the clock went first, acknowledged
          endToday(l.name)
        } catch {
          unended = error
        }
        guard session === new else { return false } // disconnected meanwhile
      }
      today = loadToday(l.name)
      let name = device?.nickname ?? m.name
      notice = Notice(text: !new.canWriteSchedule
        ? String(localized: "Đã kết nối \(m.name), firmware \(snap.firmware): bản này chưa hẹn giờ được từ ứng dụng, cập nhật firmware bằng ứng dụng My Chihiros.", bundle: .app)
        : known ? String(localized: "Đã kết nối \(name).", bundle: .app) : String(localized: "Đã kết nối \(m.name). Đèn mới: làm theo các bước trong khung này.", bundle: .app))
      if let unended { notice = Notice(text: Self.describe(unended), isError: true) }
      telemetry?.record(.action(.lightConnect, ok: true))
      return false
    } catch {
      guard mine == attempt, s == nil || session === s else { return false } // disconnected while reading: nothing to report
      session?.disconnect()
      session = nil
      light = nil
      telemetry?.record(.action(.lightConnect, ok: false, kind: Event.Kind(error)))
      fail(error)
      return true
    }
  }

  /// Ngắt kết nối, or Hủy while connecting.
  func disconnect() {
    attempt += 1
    radio.stopScan()
    connecting = nil
    let s = session, l = light, m = model
    // Mid-test, mid-preview or with levels sent from here: the light runs its schedule again (one frame, as when the app
    // leaves) before the link drops; otherwise it would stay on them, and nothing here would remember it. "Tắt đèn" and
    // "Sáng hết" are meant to hold.
    let resume = !quickRunning && !restoring && (trying || playTask != nil || (isManual && !held))
    reset()
    isLost = false
    lastLight = nil
    notice = nil
    guard let s else { return }
    guard resume else { s.disconnect(); return }
    Task {
      // Queued after anything already on its way (LightSession runs one command at a time); `flush` stops with the
      // level it is sending.
      if (try? await s.resumeSchedule()) != nil, let l, let m {
        self.tanks?.changeLight(bleName: l.name, model: m.name) { $0.manual = nil }
      }
      s.disconnect()
    }
  }

  /// A Love Ecology light a keeper tried and kept (LampTrySheet).
  func kept(_ d: Device) {
    let tank = tanks?.store.tank(d.tankId)?.name ?? ""
    notice = Notice(text: String(localized: "Đã lưu đèn vào \(tank).", bundle: .app))
  }

  func forget(_ d: Device) {
    if isLost, lastLight?.name == d.bleName { isLost = false; lastLight = nil }
    tanks?.forgetLight(d.id)
    notice = Notice(text: String(localized: "Đã quên đèn trên máy này.", bundle: .app))
  }

  /// Back from the Settings app, maybe with Bluetooth allowed now.
  func checkBluetooth() {
    if refused == .unauthorized, !radio.isRefused { refused = nil }
  }

  private func lost() {
    guard session != nil, let l = light else { return }
    // A link that dropped can't be told anything: the light stays on the test colour or the preview's levels. Its
    // record says so, so that the card connected again says it is off its schedule and offers "Theo lịch".
    if !held, trying || playTask != nil || isManual, !shown.isEmpty { keepManual() }
    attempt += 1
    connecting = nil // dropped while its status was being read
    reset()
    isLost = true
    lastLight = l
    notice = Notice(text: String(localized: "Mất kết nối với đèn. Lại gần đèn rồi bấm “Kết nối lại”.", bundle: .app), isError: true, action: .reconnect)
  }

  private func reset() {
    session = nil
    light = nil
    snapshot = nil
    firmware = nil
    isBusy = false
    isManual = false
    synced = false
    undo = nil
    pending = [:]
    trying = false
    held = false
    shown = []
    today = nil
    stopPreview()
  }

  private func fail(_ error: Error) {
    if let e = error as? BluetoothError, e == .unauthorized || e == .unsupported { refused = e }
    notice = Notice(text: Self.describe(error), isError: true)
  }

  // MARK: Commands

  /// A preset's hours, and its brightness for the colours as mixed (the site keeps the mix); the ramp stays.
  func applyPreset(_ p: Preset) {
    on = p.on
    off = p.off
    levels = fit(scaled(Array(levels.prefix(channels.count)), to: p.level), to: levels.count)
    planName = String(localized: p.name.inApp)
    edited = true // even a preset the form already matched: chosen
    keepDraft()
  }

  /// "Dùng lại": a schedule written to this light before, back in the form to be written again (as the site's list of
  /// saved schedules). Tried on the light, its colour shows there.
  func useSaved(_ s: SavedSchedule) {
    guard let on = TimeOfDay(s.on), let off = TimeOfDay(s.off) else { return }
    self.on = on
    self.off = off
    ramp = s.ramp
    levels = fit(fit(s.levels, to: channels.count), to: levels.count)
    planName = s.name
    edited = true
    keepDraft()
    notice = Notice(text: String(localized: "Đã mở lịch \(label(s)). Bấm “Ghi lịch vào đèn” để dùng.", bundle: .app))
  }

  /// The preset the form is: its hours and its brightness (as the site marks the pressed one).
  func matches(_ p: Preset) -> Bool { on == p.on && off == p.off && form.top == p.level }

  /// A timeline handle dragged (or adjusted with VoiceOver) to minute `m`: snapped to 15 minutes, kept apart.
  func move(_ h: Schedule.Handle, to m: Double) {
    let s = form.moving(h, to: m)
    on = s.on
    off = s.off
  }

  /// The ramp handle dragged to `m` minutes after on: the nearest ramp that fits.
  func setRamp(near m: Double) { ramp = form.ramp(near: m) }

  /// The ramp handle adjusted with VoiceOver: the next ramp that fits.
  func stepRamp(up: Bool) { ramp = form.ramp(steppedUp: up) }

  func rename(_ text: String) {
    let name = TankFields.capped(text.trimmingCharacters(in: .whitespacesAndNewlines), TankFields.nameMax)
    let new = name.isEmpty ? nil : name
    // Unchanged: the same name, or none given (or the model's) where there was none.
    guard let d = device, new != d.nickname, !(d.nickname == nil && (new == nil || new == model?.name)) else { return }
    if changeLight({ $0.nickname = new }) { notice = Notice(text: String(localized: "Đã đổi tên đèn.", bundle: .app)) }
  }

  /// Writes the form's schedule, then offers to put back the one written before it.
  func writeSchedule() async { await write(form, name: planName, undoing: false) }

  /// "Hoàn tác": the schedule written before the last write, written again.
  func undoWrite() async {
    guard let u = undo else { return }
    stopPreview()
    trying = false
    fill(u.schedule, name: u.name)
    keepDraft()
    await write(u.schedule, name: u.name, undoing: true)
  }

  private func write(_ s: Schedule, name: String?, undoing: Bool) async {
    guard let session, s.problem == nil else { return }
    stopPreview()
    trying = false
    let before = active, lightName = light?.name
    isWriting = true
    restoring = true
    defer { isWriting = false; restoring = false }
    await run(session) {
      // The levels being sent by hand stop: the schedule comes next, after any already on their way.
      self.pending = [:]
      while self.flushing { try await Task.sleep(for: .milliseconds(20)) }
      let snap: Snapshot
      do { snap = try await session.writeSchedule(s) } catch {
        if self.session === session { self.telemetry?.record(.action(.lightWrite, ok: false, kind: Event.Kind(error))) }
        throw error
      }
      // Written for every day, whether or not the light reads it back yet: a period for today alone is gone.
      if let lightName { self.endToday(lightName) }
      guard self.session === session else { return }
      self.show(snap)
      self.isManual = false
      self.held = false
      // Kept only once the light read it back: one it didn't confirm isn't recorded as written.
      self.synced = true // the clock went first, acknowledged
      guard snap.holds(s, channels: self.channels.count) else {
        // Not recorded as written, but the levels set by hand no longer hold and the clock was set.
        self.changeLight {
          $0.manual = nil
          $0.clockSyncedAt = Timestamp.string(Date())
        }
        self.notice = Notice(text: String(localized: "Đèn chưa báo lại lịch mới. Kiểm tra lại sau ít phút.", bundle: .app), isError: true)
        self.telemetry?.record(.action(.lightWrite, ok: false, kind: .notReadBack))
        return
      }
      self.telemetry?.record(.action(.lightWrite, ok: true))
      self.remember(s, name: name, at: Date())
      self.undo = undoing ? nil : before.flatMap { b in
        TimeOfDay(b.on).flatMap { on in TimeOfDay(b.off).map { (Schedule(on: on, off: $0, ramp: b.ramp, levels: b.levels), b.name) } }
      }
      self.notice = Notice(text: String(localized: "Đã ghi: bật \(s.on.description), tắt \(s.off.description). Đèn chạy theo lịch từ bây giờ.", bundle: .app),
                           action: self.undo == nil ? nil : .undo)
    }
  }

  func syncClock() async {
    guard let session else { return }
    await run(session) {
      let snap = try await session.syncClock()
      guard self.session === session else { return }
      self.show(snap)
      self.synced = true
      self.changeLight { $0.clockSyncedAt = Timestamp.string(Date()) }
      self.notice = Notice(text: String(localized: "Đã chỉnh giờ đèn: \(Date().formatted(Date.FormatStyle(date: .omitted, time: .shortened, locale: .app))).", bundle: .app))
    }
  }

  /// "Tắt đèn" (off: true) or "Sáng hết": every channel by hand, kept on the light's record (the light can't report
  /// levels set by hand), until "Theo lịch" or a schedule is written.
  func quick(off: Bool) async {
    guard let session else { return }
    let levels = channels.map { _ in off ? 0 : 100 }
    stopPreview()
    trying = false
    quickRunning = true
    defer { quickRunning = false }
    await run(session) {
      self.pending = [:]
      while self.flushing { try await Task.sleep(for: .milliseconds(20)) }
      for (c, l) in levels.enumerated() { try await session.setLevel(channel: c, level: l) }
      guard self.session === session else { return }
      self.isManual = true
      self.held = true
      self.changeLight { $0.manual = (levels, Timestamp.string(Date())) }
      self.notice = Notice(text: off
        ? String(localized: "Đã tắt đèn. Đèn bỏ qua lịch cho tới khi bấm “Theo lịch”.", bundle: .app)
        : String(localized: "Đèn sáng hết. Đèn bỏ qua lịch cho tới khi bấm “Theo lịch”.", bundle: .app))
    }
  }

  /// "Theo lịch": a schedule AquaTome wrote is written again as it was; any other (the My Chihiros app's) is left to run
  /// with one frame (LightSession.backToSchedule). Ends a colour test and the day preview too.
  func backToSchedule(done: Bool = false) async {
    guard let session else { return }
    stopPreview()
    trying = false
    let known = self.known, name = light?.name
    restoring = true
    defer { restoring = false }
    await run(session) {
      self.pending = [:]
      while self.flushing { try await Task.sleep(for: .milliseconds(20)) }
      let snap = try await session.backToSchedule(known)
      // Written again for every day: a period for today alone is gone.
      if snap != nil, let name { self.endToday(name) }
      guard self.session === session else { return }
      if let snap { self.show(snap) }
      self.isManual = false
      self.held = false
      self.changeLight { $0.manual = nil }
      self.notice = Notice(text: done ? String(localized: "Xong. Đèn chạy lại theo lịch.", bundle: .app) : String(localized: "Đèn chạy lại theo lịch.", bundle: .app))
    }
  }

  /// "Thử màu trên đèn", or "Thôi thử, chạy theo lịch": the light shows the colour being edited, then runs its schedule
  /// again.
  func toggleTrying() async {
    guard isConnected else { return }
    if trying { await backToSchedule(); return }
    stopPreview()
    supersedeHeld()
    trying = true
    send(form.levels)
    notice = Notice(text: String(localized: "Đèn đang hiện màu thử.", bundle: .app), lasting: .trial)
  }

  // MARK: "Bật với màu của lịch"

  /// Now, as the light's screen gives it (`shownNow`: a debug build's `-now HH:MM`).
  private var now: Date { shownNow(Date()) }

  /// The ends "Bật với màu của lịch" offers at `date`. None (no button) without a light connected that keeps a period per
  /// weekday and takes schedules from the app, and a schedule AquaTome wrote to it: never one the My Chihiros app set,
  /// which the app doesn't know. None either while that schedule has the light on.
  func todayEnds(at date: Date) -> [TodayEnd] {
    guard isConnected, (firmware ?? 0) >= 20, let light, Model.hasWeekdayPeriods(name: light.name), let known else { return [] }
    return known.todayEnds(at: date)
  }

  struct Refusal: Error { let reason: String }

  /// "Bật với màu của lịch" until `end`, planned at `time` (now); or why it can't be done then, in the reader's words.
  /// Always from the schedule written to the light (`active`), never the form, which may hold edits not written.
  func plan(_ end: TodayEnd, at time: Date? = nil) -> Result<TodayPlan, Refusal> {
    guard isConnected, let light else { return .failure(Refusal(reason: String(localized: "Chưa kết nối đèn.", bundle: .app))) }
    guard let known else { return .failure(Refusal(reason: String(localized: "Chưa ghi lịch nào từ AquaTome.", bundle: .app))) }
    do { return .success(try known.today(end, at: time ?? now, light: light.name)) } catch {
      return .failure(Refusal(reason: Self.describe(error)))
    }
  }

  /// What `a` changes, in the reader's words, or why it can't be done now.
  func describe(_ a: LightAction) -> String {
    switch a {
    case .onWithScheduleColours(let end):
      switch plan(end) {
      case .success(let p): String(localized: "Bật ngay với màu của lịch tới \(p.ends.description), rồi chạy lại theo lịch.", bundle: .app)
      case .failure(let r): r.reason
      }
    }
  }

  func perform(_ a: LightAction) async -> LightAction.Outcome {
    switch a {
    case .onWithScheduleColours(let end): await onWithScheduleColours(until: end)
    }
  }

  /// The schedule written as two periods (`LightSession.writeToday`): the six other days as they are, today's stretched to
  /// light the light from now until `end`. Marked on this phone until the schedule for every day is written again.
  private func onWithScheduleColours(until end: TodayEnd) async -> LightAction.Outcome {
    let time = now
    let p: TodayPlan
    switch plan(end, at: time) {
    case .success(let planned): p = planned
    case .failure(let r):
      notice = Notice(text: r.reason, isError: true)
      return .failed(r.reason)
    }
    guard let session, let name = light?.name else { return .cancelled }
    stopPreview()
    trying = false
    restoring = true
    defer { restoring = false }
    let failure = await run(session) {
      self.pending = [:]
      while self.flushing { try await Task.sleep(for: .milliseconds(20)) }
      // Kept before the first frame: a write cut off part-way may still leave today's period on the light, and a later
      // connection (or "Theo lịch", which the mark enables) puts the schedule for every day back either way.
      self.keepToday(p.mark, name)
      let snap = try await session.writeToday(p, now: time)
      guard self.session === session else { return }
      self.show(snap)
      self.synced = true // the clock went first, acknowledged
      self.isManual = false
      self.held = false
      self.changeLight {
        $0.manual = nil
        $0.clockSyncedAt = Timestamp.string(Date())
      }
      self.notice = Notice(text: String(localized: "Đèn sáng với màu của lịch tới \(p.ends.description), rồi tự chạy lại theo lịch.", bundle: .app),
                           lasting: .today)
    }
    guard self.session === session else { return .cancelled }
    return failure.map { .failed($0) } ?? .done
  }

  /// The mark, kept by the light's Bluetooth name on this phone only: the light's record is shared with the site, and
  /// this isn't part of it.
  private static func todayKey(_ name: String) -> String { "light.today.\(name)" }

  private func loadToday(_ name: String) -> TodayMark? {
    guard let d = store.dictionary(forKey: Self.todayKey(name)), let day = d["day"] as? String, let weekday = d["weekday"] as? Int,
          let end = (d["end"] as? String).flatMap(TimeOfDay.init) else { return nil }
    return TodayMark(day: day, weekday: weekday, end: end)
  }

  private func keepToday(_ m: TodayMark, _ name: String) {
    store.set(["day": m.day, "weekday": m.weekday, "end": m.end.description] as [String: Any], forKey: Self.todayKey(name))
    if light?.name == name { today = m }
  }

  /// The schedule for every day was written to the light named so.
  private func endToday(_ name: String) {
    store.removeObject(forKey: Self.todayKey(name))
    if light?.name == name { today = nil }
  }

  // MARK: Colour, as the site's page sets it

  /// "Độ sáng": the brightest channel to `level`, the others with it (the mix kept; all at `level` from off).
  func setBrightness(_ level: Int) {
    let base = mix ?? levels
    mix = base
    settingBrightness = true
    defer { settingBrightness = false }
    levels = fit(scaled(Array(base.prefix(channels.count)), to: level), to: levels.count)
  }

  /// A colour look at the brightness now (70% from off).
  func applyLook(_ l: Look) {
    levels = fit(l.levels(channels, top: form.top), to: levels.count)
    // The look at full is the mix "Độ sáng" scales: levels rounded at another brightness would be off by one.
    mix = fit(l.levels(channels, top: 100), to: levels.count)
  }

  func setChannel(_ i: Int, _ level: Int) { levels[i] = level }

  // MARK: The day in ten seconds

  /// "Xem thử cả ngày" (on the light too, when one is connected), or "Dừng": the light then runs its schedule again.
  func togglePreview() async {
    if playTask != nil {
      if let s = stopPreview(), session === s, !leaving { await backToSchedule(done: true) }
      return
    }
    guard form.problem == nil else { return }
    trying = false
    notice = nil // what it says next (stopped, played, left) is about this preview
    if session != nil { supersedeHeld() }
    let on = session
    playingOn = on
    playMinute = 0
    let length = previewSeconds
    playTask = Task { [weak self] in
      let start = ContinuousClock.now
      var last = -1
      while !Task.isCancelled, let self {
        let m = DayPreview.minute(at: (ContinuousClock.now - start) / .seconds(1), lasting: length)
        self.playMinute = m
        // The form as it is now: edited during the preview, the light follows the screen.
        if let on, self.session === on, self.form.problem == nil {
          let s = self.form
          let share = s.level(atMinute: Int(m))
          let percent = Int((share * 100).rounded())
          if DayPreview.sends(percent, after: last) {
            last = percent
            self.send(s.levels.map { Int((Double($0) * share).rounded()) })
          }
        }
        if m >= Double(Day.minutes) {
          // The end: the light, if it played, runs its schedule again (not from the background: see `leave`).
          self.playTask = nil
          self.playMinute = nil
          self.playingOn = nil
          if let on, self.session === on, !self.leaving { await self.backToSchedule(done: true) }
          return
        }
        try? await Task.sleep(for: .milliseconds(33))
      }
    }
  }

  var isPlaying: Bool { playTask != nil }

  /// The preview stopped where it is; the light it played on, if any, is left to the caller.
  @discardableResult
  private func stopPreview() -> LightSession? {
    guard let t = playTask else { return nil }
    t.cancel()
    playTask = nil
    playMinute = nil
    defer { playingOn = nil }
    return playingOn
  }

  // MARK: Leaving the app

  /// The app went to the background while the light shows a test colour, the day preview or levels sent from here (not
  /// "Tắt đèn" or "Sáng hết", which are meant to hold): it goes back to its schedule with one frame, as the site does
  /// when its page is hidden. One only: the app may be stopped any moment, and a rewrite cut off between clearing the
  /// light's scenes and writing the schedule would leave it with none. A command under way (a write, "Theo lịch",
  /// setting the clock) goes first: the frame is queued after it.
  func leave() {
    leaving = true
    guard let session, !held, trying || playTask != nil || isManual else { return }
    stopPreview()
    trying = false
    pending = [:]
    // "Tắt đèn" being sent is meant to hold; a write or "Theo lịch" under way ends on the schedule by itself.
    guard !quickRunning, !restoring else { return }
    // The seconds this takes, asked of iOS: an app in the background is suspended soon.
    if keptAwake == .invalid { keptAwake = UIApplication.shared.beginBackgroundTask { [weak self] in self?.letSleep() } }
    Task {
      defer { self.letSleep() }
      // Levels already on their way go first; then nothing follows the scene mode.
      while flushing { try? await Task.sleep(for: .milliseconds(20)) }
      // Back already, with a new test or preview: it isn't overwritten.
      guard self.session === session, !trying, playTask == nil else { return }
      do {
        try await session.resumeSchedule()
        guard self.session === session else { return }
        isManual = false
        changeLight { $0.manual = nil }
        notice = Notice(text: String(localized: "Đèn chạy lại theo lịch.", bundle: .app))
      } catch {
        guard self.session === session else { return }
        notice = Notice(text: Self.describe(error), isError: true)
      }
    }
  }

  private func letSleep() {
    guard keptAwake != .invalid else { return }
    UIApplication.shared.endBackgroundTask(keptAwake)
    keptAwake = .invalid
  }

  /// Back in the foreground.
  func returned() { leaving = false }

  /// A colour test or the day preview on the light replaces "Tắt đèn" or "Sáng hết": the light no longer holds them.
  private func supersedeHeld() {
    guard held || device?.manual != nil else { return }
    held = false
    changeLight { $0.manual = nil }
  }

  /// Levels to the light now. While a write is under way, only each channel's latest level waits to go next.
  private func send(_ levels: [Int]) {
    shown = levels
    for (c, l) in levels.enumerated() { pending[c] = l }
    Task { await flush() }
  }

  /// The light's record says it shows `shown` by hand (as "Tắt đèn" keeps it), until "Theo lịch" or a write.
  private func keepManual() { changeLight { $0.manual = (self.shown, Timestamp.string(Date())) } }

  private func flush() async {
    guard !flushing, let session else { return }
    flushing = true
    defer { flushing = false }
    do {
      while !pending.isEmpty, self.session === session {
        let batch = pending.sorted { $0.key < $1.key }
        pending = [:]
        for (c, l) in batch {
          // Disconnected meanwhile: the rest stays unsent, so the scene mode `disconnect` queues is the last frame.
          guard self.session === session else { return }
          try await session.setLevel(channel: c, level: l)
        }
        guard self.session === session else { return }
        isManual = true
        // The first levels of a test or the preview: kept on the light's record, as "Tắt đèn" is.
        if device?.manual == nil { keepManual() }
      }
    } catch {
      guard self.session === session else { return }
      pending = [:]
      notice = Notice(text: Self.describe(error), isError: true)
    }
  }

  /// A command on `s`. Once `s` is no longer the light shown (disconnected, dropped), its outcome is not reported: the
  /// screen already says what happened. Returns what went wrong, as reported.
  @discardableResult
  private func run(_ s: LightSession, _ body: @escaping @MainActor () async throws -> Void) async -> String? {
    isBusy = true
    defer { if session === s { isBusy = false } }
    do { try await body() } catch {
      guard session === s else { return nil }
      notice = Notice(text: Self.describe(error), isError: true)
      return notice?.text
    }
    return nil
  }

  /// After a write: the clock was set and levels set by hand no longer hold, as the site keeps them.
  private func remember(_ s: Schedule, name: String?, at: Date) {
    changeLight {
      $0.wrote(on: s.on.description, off: s.off.description, ramp: s.ramp, levels: s.levels, name: name, at: at)
      $0.manual = nil
      $0.clockSyncedAt = Timestamp.string(at)
    }
  }

  /// Whether it was saved.
  @discardableResult
  private func changeLight(_ change: (inout Device) -> Void) -> Bool {
    guard let light, let model, let tanks else { return false }
    return tanks.changeLight(bleName: light.name, model: model.name, change)
  }

  private func show(_ snap: Snapshot) {
    snapshot = snap
    snapshotAt = Date()
    firmware = snap.firmware
  }

  // MARK: The schedule being edited, kept on the phone

  private func edit() {
    guard !filling else { return }
    edited = true
    keepDraft()
  }

  private func fill(_ s: Schedule, name: String?) {
    filling = true
    defer { filling = false }
    on = s.on
    off = s.off
    ramp = s.ramp
    for (i, l) in s.levels.enumerated() where i < levels.count { levels[i] = l }
    planName = name
  }

  private func keepDraft() {
    var d: [String: Any] = ["on": on.description, "off": off.description, "ramp": ramp, "levels": levels]
    if let planName { d["name"] = planName }
    store.set(d, forKey: Self.draftKey)
  }

  private func loadDraft() {
    guard let d = store.dictionary(forKey: Self.draftKey), let on = (d["on"] as? String).flatMap(TimeOfDay.init),
          let off = (d["off"] as? String).flatMap(TimeOfDay.init), let ramp = d["ramp"] as? Int, let levels = d["levels"] as? [Int],
          levels.count == self.levels.count else { return }
    fill(Schedule(on: on, off: off, ramp: ramp, levels: levels), name: d["name"] as? String)
  }

  // MARK: Messages

  static func describe(_ error: Error) -> String {
    switch error {
    case BluetoothError.unauthorized:
      String(localized: "AquaTome chưa được dùng Bluetooth. Bật trong Cài đặt → AquaTome → Bluetooth.", bundle: .app)
    case BluetoothError.poweredOff:
      String(localized: "Bluetooth đang tắt. Bật Bluetooth rồi thử lại.", bundle: .app)
    case BluetoothError.unsupported:
      String(localized: "Máy này không có Bluetooth.", bundle: .app)
    case BluetoothError.notFound, BluetoothError.timeout, BluetoothError.noUART, BluetoothError.failed:
      String(localized: "Không kết nối được. Lại gần đèn, đóng ứng dụng My Chihiros trên các máy khác rồi thử lại.", bundle: .app)
    case SessionError.noStatus:
      String(localized: "Đèn không trả lời. Ngắt kết nối rồi kết nối lại.", bundle: .app)
    case SessionError.firmwareTooOld:
      String(localized: "Firmware của đèn chưa hẹn giờ được từ ứng dụng. Cập nhật firmware bằng ứng dụng My Chihiros.", bundle: .app)
    case TodayProblem.noWeekdayPeriods:
      String(localized: "Đèn này chỉ giữ một lịch cho mọi ngày, nên không bật riêng hôm nay được.", bundle: .app)
    case TodayProblem.lit:
      String(localized: "Đèn đang sáng theo lịch rồi.", bundle: .app)
    case TodayProblem.onlyUntilItsOff:
      String(localized: "Trước giờ bật của lịch, đèn chỉ bật được tới giờ tắt của lịch.", bundle: .app)
    case TodayProblem.onlyAnHourOrTwo:
      String(localized: "Sau giờ tắt của lịch, đèn chỉ bật thêm 1 hoặc 2 giờ: để đèn sáng qua đêm dễ sinh rêu.", bundle: .app)
    case TodayProblem.tooLate:
      String(localized: "Đã 23:59: hôm nay không còn giờ để bật thêm.", bundle: .app)
    default:
      String(localized: "Không gửi được lệnh tới đèn. Lại gần đèn rồi thử lại.", bundle: .app)
    }
  }
}

/// What the light can be asked to do, by its own button and later the master button and the chat, as plain values:
/// `LightsModel.describe(_:)` says what it changes, `LightsModel.perform(_:)` does it.
enum LightAction: Equatable, Sendable {
  /// "Bật với màu của lịch": the light on now with its schedule's colours, today only, until `until`; then it runs its
  /// schedule again by itself. An end not offered now fails with the reason; another is never picked instead.
  case onWithScheduleColours(until: TodayEnd)

  enum Outcome: Equatable, Sendable {
    case done
    /// Why, in the reader's words (also shown on the screen).
    case failed(String)
    /// The light was let go or dropped before it was done.
    case cancelled
  }
}

/// Starting points by tank type: 6–8 hours a day at a fixed time, less and dimmer while a tank is new or fighting algae.
/// The same as the site's Chihiros page.
struct Preset: Identifiable {
  let id: String
  let name: LocalizedStringResource
  let why: LocalizedStringResource
  let on: TimeOfDay
  let off: TimeOfDay
  let level: Int

  static let all = [
    Preset(id: "new", name: "Bể mới trồng", why: "2–4 tuần đầu: ít giờ, đèn nhẹ để rêu khó bám.",
           on: TimeOfDay(hour: 13, minute: 0), off: TimeOfDay(hour: 19, minute: 0), level: 40),
    Preset(id: "settled", name: "Bể đã ổn định", why: "Cây đã bén rễ, có phân và CO₂ đều.",
           on: TimeOfDay(hour: 12, minute: 0), off: TimeOfDay(hour: 20, minute: 0), level: 70),
    Preset(id: "algae", name: "Bể đang bị rêu", why: "1–2 tuần, kèm thay nước, vệ sinh.",
           on: TimeOfDay(hour: 14, minute: 0), off: TimeOfDay(hour: 20, minute: 0), level: 50),
    Preset(id: "fish", name: "Bể cá, không trồng cây", why: "Đủ để ngắm cá, ít rêu.",
           on: TimeOfDay(hour: 12, minute: 0), off: TimeOfDay(hour: 20, minute: 0), level: 40),
  ]
}
