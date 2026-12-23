import AccountSync
import Foundation
import Observation
import Tanks
import Telemetry

/// "Bể của tôi" on this phone: the shared tank store (docs/my-tanks-sync.md), kept in Application Support. Works without
/// an account; signing in later sends these same records to the account.
@Observable
@MainActor
final class TanksModel {
  enum Problem: Equatable {
    /// The file on the phone is from a newer app (another store version): left untouched, not shown.
    case newerStore
    /// The file on the phone couldn't be read: left untouched, not shown, nothing saved over it.
    case unreadable
    case saveFailed
  }

  private(set) var store = TankStore()
  private(set) var problem: Problem?
  let care = TankCare()
  private let file: URL
  /// Readers' demand (docs/my-tanks-sync.md): where a save sends what it put on a tank without a page, and whether the
  /// handbook has a page for one (then it isn't sent), asked once its index is read. The app sets them.
  @ObservationIgnored var wanted: Wanted?
  @ObservationIgnored var hasPage: @MainActor (UnlistedEntry) async -> Bool = { _ in false }
  /// The app's anonymous telemetry: a tank added, or not. The app sets it.
  @ObservationIgnored var telemetry: Telemetry?
  #if DEBUG
  /// What the server took as wanted since launch, each body as sent (the UI tests read it).
  private(set) var wantedForTests: [String] = []
  #endif

  init(file: URL = TanksModel.defaultFile()) {
    self.file = file
    load()
    #if DEBUG
    let args = ProcessInfo.processInfo.arguments
    if let seed = args.firstIndex(of: "-seed-tanks"), args.indices.contains(seed + 1), args[seed + 1] == "unwritable" {
      let directory = file.deletingLastPathComponent()
      let fm = FileManager.default
      try? fm.createDirectory(at: directory.deletingLastPathComponent(), withIntermediateDirectories: true)
      fm.createFile(atPath: directory.path, contents: Data())
    }
    if args.contains("-seed-tank-reminders"),
       let tank = args.contains("-seed-reminder-on-second-tank") ? tanks.dropFirst().first : tanks.first {
      care.seedExamples(for: tank)
    }
    #endif
  }

  func refreshReminders() {
    if problem == .unreadable { load() }
    // Reconcile deletions only after reading the tank store.
    guard canEdit else { return }
    care.refresh(tanks: tanks)
  }

  func retryStore() {
    #if DEBUG
    if ProcessInfo.processInfo.arguments.contains("-test-gates"), TestGate.isOpen("tank-store-readable") {
      try? FileManager.default.setAttributes([.posixPermissions: 0o700], ofItemAtPath: file.deletingLastPathComponent().path)
    }
    #endif
    refreshReminders()
  }

  var reminderToOpen: TankReminder? { canEdit ? care.notificationToOpen : nil }
  var tanks: [Tank] { store.liveTanks }
  func devices(in tank: Tank) -> [Device] { store.devices(in: tank.id) }
  /// The chat's check of a tank, on the way to that tank's page, which takes it.
  var trial: TankTrial?
  /// Nothing to add to while the store on the phone isn't this app's to write; after a failed save, try again.
  var canAdd: Bool { canEdit && tanks.count < maxTanks }
  /// Whether this phone's store is this app's to write (none newer or unreadable is there); after a failed save, try again.
  var canEdit: Bool { problem == nil || problem == .saveFailed }

  /// The store as JSON, for "Tải bản sao" (the same file the site downloads).
  func exportData() -> Data? { try? store.data() }

  // MARK: Edits: each one saved at once. A store this app can't keep whole is never written over.

  @discardableResult
  func add(_ f: TankFields) throws -> Tank { try add(named: f.name) { f.apply(to: &$0) } }

  func update(_ id: String, _ f: TankFields) throws { try change(id) { f.apply(to: &$0) } }

  /// A new tank, with what `change` gives it (its fields, a fish), saved as one edit.
  @discardableResult
  func add(named name: String, _ change: (inout Tank) -> Void) throws -> Tank {
    var s = store
    let t: Tank
    do {
      t = try s.addTank(name: name)
      try s.updateTank(t.id) { change(&$0) }
      try commit(s)
    } catch {
      telemetry?.record(.action(.tankAdd, ok: false, kind: Event.Kind(error)))
      throw error
    }
    telemetry?.record(.action(.tankAdd, ok: true))
    saved(s.tank(t.id), before: nil)
    return s.tank(t.id) ?? t
  }

  /// A change to a tank (its fields, its fish and plants).
  func change(_ id: String, _ change: (inout Tank) -> Void) throws {
    var s = store
    let before = s.tank(id)
    try s.updateTank(id) { change(&$0) }
    try commit(s)
    saved(s.tank(id), before: before)
  }

  /// After a save: each entry it put on the tank without a page, that no page has, is sent as wanted, once (a number
  /// changed later isn't new). Only the reader's own saves: not a sync, nor a page's (it sends its own).
  private func saved(_ t: Tank?, before: Tank?) {
    guard let wanted, let t else { return }
    for e in t.unlistedAdded(since: before) {
      Task {
        // Once the index is read: while it reads, which pages there are isn't known, and an entry left then was never
        // sent (Codex, 21 Nov).
        guard await !hasPage(e) else { return }
        #if DEBUG
        if await wanted.send(e) { wantedForTests.append(String(decoding: wanted.request(e).httpBody ?? Data(), as: UTF8.self)) }
        #else
        await wanted.send(e)
        #endif
      }
    }
  }

  func delete(_ id: String) throws {
    var s = store
    try s.deleteTank(id)
    try commit(s)
    care.tankDeleted(id, tanks: tanks)
  }

  /// A sync's result (AccountModel): the account's store with the phone's changes since, saved as an edit is.
  func commitSynced(_ s: TankStore) throws { try commit(s) }

  #if DEBUG
  func testSyncDeleting(_ id: String) throws {
    var changed = store
    try changed.deleteTank(id)
    try commitSynced(changed)
  }
  #endif

  // MARK: Plugs on a tank (docs/smart-plugs.md): records only; what a plug reports is never kept

  func plugs(in tank: Tank) -> [Device] { store.plugs(in: tank.id) }
  /// The tank a plug is on, if it is on one: a strip is on one tank.
  func tankOf(plug brand: String, _ remoteId: String) -> String? { store.plug(brand: brand, remoteId: remoteId)?.tankId }

  /// One of the account's plugs put on a tank, its outlets labelled with the maker's names for them.
  @discardableResult
  func addPlug(tankId: String, brand: String, remoteId: String, name: String, outlets: [(code: String, name: String?)]) throws -> Device {
    var s = store
    let d = try s.addPlug(tankId: tankId, brand: brand, remoteId: remoteId, name: name, outlets: outlets)
    try commit(s)
    return d
  }

  func updatePlug(_ id: String, outlets: [PlugOutlet]) throws {
    var s = store
    try s.updateDevice(id) { $0.outlets = outlets }
    try commit(s)
  }

  /// Takes a plug off its tank: its record becomes a tombstone. The plug itself is left as it is.
  func removePlug(_ id: String) throws {
    var s = store
    try s.deleteDevice(id)
    try commit(s)
  }

  // MARK: The site's pages in the app (PageBridge): they save to these same tanks

  /// The store for a page of the site, or nil while this phone's store isn't this app's to write (a page won't get a
  /// store it could save over), or the last save failed: then pages keep their own saves, and send them again with each
  /// page until one is kept.
  func storeForPages() -> String? {
    guard problem == nil, let data = try? store.data() else { return nil }
    return String(decoding: data, as: UTF8.self)
  }

  /// A store a page sent: merged record by record (the newer copy of each wins, docs/my-tanks-sync.md) and saved if it
  /// changed anything. One the app can't read (another version) is left alone.
  func mergeFromPage(_ data: Data) {
    guard problem == nil || problem == .saveFailed, let page = try? TankStore(data: data) else { return }
    let merged = TankStore.merge(kept: store, incoming: page)
    if merged != store { try? commit(merged) }
  }

  // MARK: Lights, remembered as the site's light page does (a failed save shows on this tab; the light goes on working)

  /// The tank a light met for the first time goes on, when there is none yet.
  /// In the app's language as a light first connects: a name kept once written, as the reader's own.
  static var newTankName: String { String(localized: "Bể của tôi", bundle: .app) }

  /// A Chihiros light just connected: its saved record, or a new one on the first tank.
  func metLight(bleName: String, model: String) {
    var s = store
    guard (try? s.metLight(bleName: bleName, model: model, tankName: Self.newTankName)) != nil else { return }
    try? commit(s)
  }

  /// A change to a connected light, made to its record as the store has it now (met again if its tank went).
  @discardableResult
  func changeLight(bleName: String, model: String, _ change: (inout Device) -> Void) -> Bool {
    var s = store
    guard let d = try? s.metLight(bleName: bleName, model: model, tankName: Self.newTankName),
          (try? s.updateDevice(d.id) { change(&$0) }) != nil else { return false }
    return (try? commit(s)) != nil
  }

  /// Week Aqua lights just connected together: their saved records, or new ones, the group on one tank.
  func metWeekAqua(_ lights: [(address: String, bleName: String)]) {
    var s = store
    guard (try? s.metWeekAqua(lights, model: Self.weekAquaModel, tankName: Self.newTankName)) != nil else { return }
    try? commit(s)
  }

  /// A change to a connected Week Aqua light's record, as the store has it now (met again if its tank went).
  func changeWeekAqua(address: String, bleName: String, _ change: (inout Device) -> Void) {
    var s = store
    guard let d = try? s.metWeekAqua([(address, bleName)], model: Self.weekAquaModel, tankName: Self.newTankName).first,
          (try? s.updateDevice(d.id) { change(&$0) }) != nil else { return }
    try? commit(s)
  }

  /// The Love Ecology lamp's record, made on the first tank when the master button first takes it, so its steps can name it.
  func keepLoveEcology() -> Device? {
    var s = store
    guard let d = try? s.keepLoveEcology(tankName: Self.newTankName) else { return nil }
    return (try? commit(s)) != nil ? d : nil
  }

  /// Lights moved to another of the reader's tanks, the one they light (the Week Aqua screen's "Bể").
  func moveDevices(_ ids: [String], to tankId: String) {
    var s = store
    for id in ids { guard (try? s.updateDevice(id, { $0.tankId = tankId })) != nil else { return } }
    try? commit(s)
  }

  /// The model a Week Aqua light's record names: the only code this app drives.
  static let weekAquaModel = "Week Aqua 5746"

  /// "Quên đèn này" on the lights screen: a tombstone, so a copy elsewhere doesn't bring it back when they sync.
  func forgetLight(_ id: String) {
    var s = store
    guard (try? s.deleteDevice(id)) != nil else { return }
    try? commit(s)
  }

  private func commit(_ s: TankStore) throws {
    guard problem == nil || problem == .saveFailed else { throw TankStoreError.unknownVersion }
    do {
      try FileManager.default.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
      try s.data().write(to: file, options: .atomic)
      store = s
      problem = nil
    } catch {
      problem = .saveFailed
      throw error
    }
  }

  private func load() {
    do {
      store = try TankStore(data: Data(contentsOf: file))
      problem = nil
    } catch CocoaError.fileReadNoSuchFile {
      store = TankStore()
      problem = nil
    } catch TankStoreError.unknownVersion {
      problem = .newerStore
    } catch {
      problem = .unreadable
    }
  }

  static func defaultFile() -> URL {
    FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
      .appendingPathComponent("tanks", isDirectory: true).appendingPathComponent("store.json")
  }

  #if DEBUG
  /// UI tests: no tanks (`-reset-defaults`), then maybe a store this app must leave alone (`-seed-tanks newer`,
  /// `unreadable`), a place it can't save to (`unwritable`), a tank another client gave litres of its own (`litres`),
  /// one with fish and plants on it (`life`), one with 20 kinds of fish, longer than the screen, named in 12 letters or
  /// more, which the words-under-the-tab-bar check takes for a page's line (`many`), a 60 cm tank
  /// with discus and neons, which don't go together (`clash`), or one with the stand-in Tuya cloud's first strip on it,
  /// its outlets named "Đèn" and "CO2" (`plug`), or a 120 cm tank with discus and a
  /// breed of the discus (`breed`, with `-breeds`).
  static func prepareForTests(_ args: [String], file: URL = defaultFile()) {
    let dir = file.deletingLastPathComponent()
    let fm = FileManager.default
    if args.contains("-reset-defaults") {
      try? fm.setAttributes([.posixPermissions: 0o700], ofItemAtPath: dir.path)
      try? fm.removeItem(at: dir)
    }
    guard let i = args.firstIndex(of: "-seed-tanks"), i + 1 < args.count else { return }
    switch args[i + 1] {
    case "rows", "rows-signed-out":
      try? fm.createDirectory(at: dir, withIntermediateDirectories: true)
      try? Data(rowFixture(signedOut: args[i + 1] == "rows-signed-out").utf8).write(to: file)
    case "chat-tank":
      try? fm.createDirectory(at: dir, withIntermediateDirectories: true)
      try? Data(Self.chatTankFixture.utf8).write(to: file)
    case "newer", "unreadable", "litres", "life", "plant-match", "fish-quantities", "other-quantities", "substrate-without-size", "row-compatibility", "many", "clash", "plug", "breed", "two", "master":
      let many = (["paracheirodon-innesi"] + (1...19).map { "loai-thu-nghiem-\($0)" }).map { #"{"id":"\#($0)","count":2}"# }.joined(separator: ",")
      let store = [
        "newer": #"{"v":2,"tanks":[],"devices":[]}"#,
        "unreadable": "{not json",
        "litres": #"{"v":1,"tanks":[{"id":"00000000-0000-4000-8000-000000000001","name":"Bể cũ","dims":{"l":100,"w":40,"h":50},"litres":180,"species":[],"plants":[],"createdAt":"2026-10-01T08:00:00.000Z","updatedAt":"2026-10-01T08:00:00.000Z"}],"devices":[]}"#,
        "life": #"{"v":1,"tanks":[{"id":"00000000-0000-4000-8000-000000000002","name":"Bể cá neon","species":[{"id":"paracheirodon-innesi","count":12},{"id":"loai-chua-co-trang"}],"plants":[{"id":"rotala-rotundifolia"}],"createdAt":"2026-10-01T08:00:00.000Z","updatedAt":"2026-10-01T08:00:00.000Z"}],"devices":[]}"#,
        "plant-match": #"{"v":1,"tanks":[{"id":"00000000-0000-4000-8000-000000000006","name":"Bể cây","species":[],"plants":[{"id":"rotala-rotundifolia"}],"unlisted":[{"id":"00000000-0000-4000-8000-000000000019","kind":"plant","name":"Rotala","sci":"Rotala rotundifolia"},{"id":"00000000-0000-4000-8000-000000000020","kind":"plant","name":"Cây chưa rõ tên"},{"id":"00000000-0000-4000-8000-000000000021","kind":"plant","name":"Cây đỏ","sci":"Rotala exemplaris"},{"id":"00000000-0000-4000-8000-000000000022","kind":"plant","name":"Cây lá tròn","sci":"rotala EXEMPLARIS"}],"createdAt":"2026-10-01T08:00:00.000Z","updatedAt":"2026-10-01T08:00:00.000Z"}],"devices":[]}"#,
        "fish-quantities": Self.fishQuantityFixture,
        "other-quantities": Self.otherQuantityFixture,
        "substrate-without-size": Self.substrateWithoutSizeFixture,
        "row-compatibility": Self.rowCompatibilityFixture,
        "many": #"{"v":1,"tanks":[{"id":"00000000-0000-4000-8000-000000000004","name":"Bể đông","species":["# + many + #"],"plants":[],"createdAt":"2026-10-01T08:00:00.000Z","updatedAt":"2026-10-01T08:00:00.000Z"}],"devices":[]}"#,
        "clash": #"{"v":1,"tanks":[{"id":"00000000-0000-4000-8000-000000000003","name":"Bể 60","dims":{"l":60,"w":30,"h":36},"species":[{"id":"symphysodon-aequifasciatus","count":2},{"id":"paracheirodon-innesi","count":12}],"plants":[],"createdAt":"2026-10-01T08:00:00.000Z","updatedAt":"2026-10-01T08:00:00.000Z"}],"devices":[]}"#,
        "plug": #"{"v":1,"tanks":[{"id":"00000000-0000-4000-8000-000000000005","name":"Bể 60","species":[],"plants":[],"createdAt":"2026-10-01T08:00:00.000Z","updatedAt":"2026-10-01T08:00:00.000Z"}],"devices":[{"id":"00000000-0000-4000-8000-000000000040","tankId":"00000000-0000-4000-8000-000000000005","kind":"plug","brand":"tuya","remoteId":"fake-strip-1","nickname":"Ổ cắm bể 60","outlets":[{"code":"switch_1","label":"Đèn"},{"code":"switch_2","label":"CO2"},{"code":"switch_3"}],"createdAt":"2026-10-01T08:00:00.000Z","updatedAt":"2026-10-01T08:00:00.000Z"}]}"#,
        "breed": #"{"v":1,"tanks":[{"id":"00000000-0000-4000-8000-000000000006","name":"Bể đĩa","dims":{"l":120,"w":50,"h":50},"species":[{"id":"symphysodon-aequifasciatus","count":2},{"id":"pigeon-blood-discus","count":3}],"plants":[],"createdAt":"2026-10-01T08:00:00.000Z","updatedAt":"2026-10-01T08:00:00.000Z"}],"devices":[]}"#,
        // The master button's flows: the stand-in strip's light, CO2 and fan outlets, and a filter on another strip.
        "master": #"{"v":1,"tanks":[{"id":"00000000-0000-4000-8000-000000000005","name":"Bể 60","species":[],"plants":[],"createdAt":"2026-10-01T08:00:00.000Z","updatedAt":"2026-10-01T08:00:00.000Z"}],"devices":[{"id":"00000000-0000-4000-8000-000000000040","tankId":"00000000-0000-4000-8000-000000000005","kind":"plug","brand":"tuya","remoteId":"fake-strip-1","nickname":"Ổ cắm bể 60","outlets":[{"code":"switch_1","label":"Đèn","role":"light"},{"code":"switch_2","label":"CO2","role":"co2"},{"code":"switch_3","label":"Quạt","role":"fan"},{"code":"switch_4","label":"Sưởi","role":"heater"}],"createdAt":"2026-10-01T08:00:00.000Z","updatedAt":"2026-10-01T08:00:00.000Z"},{"id":"00000000-0000-4000-8000-000000000042","tankId":"00000000-0000-4000-8000-000000000005","kind":"plug","brand":"tuya","remoteId":"fake-strip-2","nickname":"Ổ cắm kệ","outlets":[{"code":"switch_1","label":"Lọc","role":"filter"}],"createdAt":"2026-10-01T08:00:00.000Z","updatedAt":"2026-10-01T08:00:00.000Z"}]}"#,
        "two": #"{"v":1,"tanks":[{"id":"00000000-0000-4000-8000-000000000007","name":"Bể 60","species":[],"plants":[],"createdAt":"2026-10-01T08:00:00.000Z","updatedAt":"2026-10-01T08:00:00.000Z"},{"id":"00000000-0000-4000-8000-000000000008","name":"Bể nước đen","species":[],"plants":[],"createdAt":"2026-10-02T08:00:00.000Z","updatedAt":"2026-10-02T08:00:00.000Z"}],"devices":[]}"#,
      ][args[i + 1]]!
      try? fm.createDirectory(at: dir, withIntermediateDirectories: true)
      try? Data(store.utf8).write(to: file)
    case "inaccessible":
      try? fm.setAttributes([.posixPermissions: 0o000], ofItemAtPath: dir.path)
    default: break
    }
  }

  private static let fishQuantityFixture = """
  {"v":1,"tanks":[
    {"id":"00000000-0000-4000-8000-000000000106","name":"Bể cá neon","species":[{"id":"paracheirodon-innesi","count":2}],"plants":[],"unlisted":[{"id":"00000000-0000-4000-8000-000000000107","kind":"fish","name":"Cá ngựa vằn","sci":"Danio rerio"}],"createdAt":"2026-11-01T08:00:00.000Z","updatedAt":"2026-11-01T08:00:00.000Z"},
    {"id":"00000000-0000-4000-8000-000000000108","name":"Bể cá đĩa","species":[{"id":"symphysodon-aequifasciatus"}],"plants":[],"createdAt":"2026-11-01T08:00:00.000Z","updatedAt":"2026-11-01T08:00:00.000Z"}
  ],"devices":[]}
  """

  private static let otherQuantityFixture = """
  {"v":1,"tanks":[
    {"id":"00000000-0000-4000-8000-000000000109","name":"Bể tép","species":[],"plants":[],"unlisted":[{"id":"00000000-0000-4000-8000-000000000110","kind":"fish","name":"Tép đỏ","count":2},{"id":"00000000-0000-4000-8000-000000000111","kind":"fish","name":"Tép xanh"}],"createdAt":"2026-11-01T08:00:00.000Z","updatedAt":"2026-11-01T08:00:00.000Z"},
    {"id":"00000000-0000-4000-8000-000000000112","name":"Bể ốc","species":[],"plants":[],"unlisted":[{"id":"00000000-0000-4000-8000-000000000113","kind":"fish","name":"Ốc vằn"}],"createdAt":"2026-11-01T08:00:00.000Z","updatedAt":"2026-11-01T08:00:00.000Z"}
  ],"devices":[]}
  """

  private static let substrateWithoutSizeFixture = """
  {"v":1,"tanks":[
    {"id":"00000000-0000-4000-8000-000000000114","name":"Bể sên","substrate":"sand","species":[{"id":"costasiella-kuroshimae"}],"plants":[],"createdAt":"2026-11-01T08:00:00.000Z","updatedAt":"2026-11-01T08:00:00.000Z"},
    {"id":"00000000-0000-4000-8000-000000000115","name":"Bể trống","species":[],"plants":[],"createdAt":"2026-11-01T08:00:00.000Z","updatedAt":"2026-11-01T08:00:00.000Z"}
  ],"devices":[]}
  """

  private static let chatTankFixture = """
  {"v":1,"tanks":[
    {"id":"00000000-0000-4000-8000-000000000301","name":"Bể 60 phòng khách","dims":{"l":60,"w":30,"h":36},"substrate":"soil","notes":"Bể mới set 3 tuần, gần đây lá ráy hơi bám rêu nâu.","species":[{"id":"paracheirodon-innesi","count":10},{"id":"symphysodon-aequifasciatus","count":2}],"plants":[{"id":"rotala-rotundifolia"}],"unlisted":[{"id":"00000000-0000-4000-8000-000000000311","kind":"plant","name":"Ráy nana","sci":"Anubias barteri var. nana"}],"createdAt":"2026-11-01T08:00:00.000Z","updatedAt":"2026-11-01T08:00:00.000Z"},
    {"id":"00000000-0000-4000-8000-000000000302","name":"Bể 90 phòng khách","dims":{"l":90,"w":45,"h":45},"substrate":"soil","species":[{"id":"paracheirodon-innesi","count":10}],"plants":[{"id":"rotala-rotundifolia"}],"createdAt":"2026-11-01T08:00:00.000Z","updatedAt":"2026-11-01T08:00:00.000Z"},
    {"id":"00000000-0000-4000-8000-000000000303","name":"Bể mới 45 cm","dims":{"l":45,"w":30,"h":30},"species":[],"plants":[],"createdAt":"2026-11-01T08:00:00.000Z","updatedAt":"2026-11-01T08:00:00.000Z"},
    {"id":"00000000-0000-4000-8000-000000000304","name":"Bể trống","species":[],"plants":[],"createdAt":"2026-11-01T08:00:00.000Z","updatedAt":"2026-11-01T08:00:00.000Z"},
    {"id":"00000000-0000-4000-8000-000000000305","name":"Bể chỉ có đèn","species":[],"plants":[],"createdAt":"2026-11-01T08:00:00.000Z","updatedAt":"2026-11-01T08:00:00.000Z"}
  ],"devices":[
    {"id":"00000000-0000-4000-8000-000000000321","tankId":"00000000-0000-4000-8000-000000000301","kind":"light","brand":"chihiros","model":"WRGB II Slim","nickname":"Đèn bể 60","createdAt":"2026-11-01T08:00:00.000Z","updatedAt":"2026-11-01T08:00:00.000Z"},
    {"id":"00000000-0000-4000-8000-000000000322","tankId":"00000000-0000-4000-8000-000000000301","kind":"plug","brand":"tuya","remoteId":"fake-strip-1","nickname":"Ổ cắm bể 60","outlets":[{"code":"switch_1","label":"Đèn"},{"code":"switch_2","label":"Lọc"}],"createdAt":"2026-11-01T08:00:00.000Z","updatedAt":"2026-11-01T08:00:00.000Z"},
    {"id":"00000000-0000-4000-8000-000000000323","tankId":"00000000-0000-4000-8000-000000000305","kind":"light","brand":"chihiros","model":"C2 RGB","nickname":"Đèn bể trống","createdAt":"2026-11-01T08:00:00.000Z","updatedAt":"2026-11-01T08:00:00.000Z"}
  ]}
  """

  private static let rowCompatibilityFixture = """
  {"v":1,"tanks":[
    {"id":"00000000-0000-4000-8000-000000000116","name":"Bể 60","substrate":"akadama","dims":{"l":60,"w":30,"h":36},"species":[],"plants":[],"createdAt":"2026-11-01T08:00:00.000Z","updatedAt":"2026-11-01T08:00:00.000Z"}
  ],"devices":[
    {"id":"00000000-0000-4000-8000-000000000204","tankId":"00000000-0000-4000-8000-000000000116","kind":"light","createdAt":"2026-11-01T08:00:00.000Z","updatedAt":"2026-11-01T08:00:00.000Z"},
    {"id":"00000000-0000-4000-8000-000000000205","tankId":"00000000-0000-4000-8000-000000000116","kind":"co2-controller","createdAt":"2026-11-01T08:00:00.000Z","updatedAt":"2026-11-01T08:00:00.000Z"},
    {"id":"00000000-0000-4000-8000-000000000206","tankId":"00000000-0000-4000-8000-000000000116","kind":"plug","createdAt":"2026-11-01T08:00:00.000Z","updatedAt":"2026-11-02T08:00:00.000Z","deletedAt":"2026-11-02T08:00:00.000Z"}
  ]}
  """

  /// Design’s five synthetic tanks and three devices, also used for the list shots.
  private static func rowFixture(signedOut: Bool) -> String {
    let tanks = [
      #"{"id":"00000000-0000-4000-8000-000000000101","name":"Bể thủy sinh phòng khách","dims":{"l":90,"w":45,"h":45},"substrate":"soil","species":[{"id":"paracheirodon-axelrodi","count":20},{"id":"otocinclus-vittatus","count":4}],"plants":[{"id":"rotala-rotundifolia"},{"id":"anubias-barteri-var-nana"},{"id":"bacopa-caroliniana"},{"id":"blyxa-japonica"},{"id":"bolbitis-heudelotii"},{"id":"aponogeton-ulvaceus"},{"id":"acorus-gramineus"},{"id":"alternanthera-reineckii"}],"createdAt":"2026-11-01T08:00:00.000Z","updatedAt":"2026-11-01T08:00:00.000Z"}"#,
      #"{"id":"00000000-0000-4000-8000-000000000102","name":"Bể 60 phòng ngủ","dims":{"l":60,"w":30,"h":36},"substrate":"sand","species":[{"id":"symphysodon-aequifasciatus","count":2},{"id":"paracheirodon-innesi","count":12}],"plants":[],"createdAt":"2026-11-01T08:00:00.000Z","updatedAt":"2026-11-01T08:00:00.000Z"}"#,
      #"{"id":"00000000-0000-4000-8000-000000000103","name":"Bể tép bàn làm việc","dims":{"l":30,"w":30,"h":30},"substrate":"soil","species":[{"id":"neocaridina-davidi","count":20}],"plants":[{"id":"anubias-barteri-var-nana"},{"id":"bucephalandra"},{"id":"bolbitis-heteroclita"},{"id":"aegagropila-linnaei"}],"createdAt":"2026-11-01T08:00:00.000Z","updatedAt":"2026-11-01T08:00:00.000Z"}"#,
      #"{"id":"00000000-0000-4000-8000-000000000104","name":"Bể cá vàng ngoài hiên nhà bà ngoại ở quê","litres":120,"species":[{"id":"carassius-auratus","count":5}],"plants":[],"createdAt":"2026-11-01T08:00:00.000Z","updatedAt":"2026-11-01T08:00:00.000Z"}"#,
      #"{"id":"00000000-0000-4000-8000-000000000105","name":"Bể mới","species":[],"plants":[],"createdAt":"2026-11-01T08:00:00.000Z","updatedAt":"2026-11-01T08:00:00.000Z"}"#,
    ]
    let devices = [
      #"{"id":"00000000-0000-4000-8000-000000000201","tankId":"00000000-0000-4000-8000-000000000101","kind":"light","brand":"chihiros","model":"WRGB II Slim","nickname":"Đèn bể 90","createdAt":"2026-11-01T08:00:00.000Z","updatedAt":"2026-11-01T08:00:00.000Z"}"#,
      #"{"id":"00000000-0000-4000-8000-000000000202","tankId":"00000000-0000-4000-8000-000000000101","kind":"plug","brand":"tuya","remoteId":"fake-strip-1","nickname":"Ổ cắm bể 90","outlets":[{"code":"switch_1","label":"Lọc"},{"code":"switch_2","label":"Đèn"}],"createdAt":"2026-11-01T08:00:00.000Z","updatedAt":"2026-11-01T08:00:00.000Z"}"#,
      #"{"id":"00000000-0000-4000-8000-000000000203","tankId":"00000000-0000-4000-8000-000000000103","kind":"light","brand":"chihiros","model":"C2 RGB","nickname":"Đèn tép","createdAt":"2026-11-01T08:00:00.000Z","updatedAt":"2026-11-01T08:00:00.000Z"}"#,
    ]
    let records = signedOut ? [tanks[1], tanks[4]] : tanks
    let kept = signedOut ? [] : devices
    return #"{"v":1,"tanks":[\#(records.joined(separator: ","))],"devices":[\#(kept.joined(separator: ","))]}"#
  }
  #endif
}

/// What the tank form edits, as typed. A field left empty is removed from the record; keys a newer client added stay.
struct TankFields: Equatable {
  /// The site form's limits (its inputs' maxlength), within the store's.
  static let nameMax = 80
  static let notesMax = 4000

  var name = ""
  /// Inside length, width, height in cm, as typed ("64,8" or "64.8"): all three, from 1 to 1000, or none.
  var l = ""
  var w = ""
  var h = ""
  var substrate: String?
  var notes = ""

  init() {}

  init(_ t: Tank) {
    name = t.name
    if let d = t.dims { (l, w, h) = (Self.text(d.l), Self.text(d.w), Self.text(d.h)) }
    substrate = t.substrate
    notes = t.notes ?? ""
  }

  enum Problem: Equatable { case blankName, partialDims }

  var problem: Problem? {
    if name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty { return .blankName }
    if dims == nil && ![l, w, h].allSatisfy({ $0.trimmingCharacters(in: .whitespaces).isEmpty }) { return .partialDims }
    return nil
  }

  /// The size, when all three are given and in range.
  var dims: (l: Double, w: Double, h: Double)? {
    let v = [l, w, h].compactMap(Self.cm)
    return v.count == 3 ? (v[0], v[1], v[2]) : nil
  }

  /// The box of the inside size, in litres (what the form shows as it's typed).
  var litres: Double? { dims.map { $0.l * $0.w * $0.h / 1000 } }

  func apply(to t: inout Tank) {
    t.name = name.trimmingCharacters(in: .whitespacesAndNewlines)
    // Litres someone entered for the old size would no longer match a new one (as the site does).
    if let size = dims, t.dims.map({ $0.l != size.l || $0.w != size.w || $0.h != size.h }) ?? true { t.litres = nil }
    t.dims = dims
    t.substrate = substrate
    let n = notes.trimmingCharacters(in: .whitespacesAndNewlines)
    t.notes = n.isEmpty ? nil : n
  }

  /// At most `max` characters (Unicode scalars, as the store counts them).
  static func capped(_ s: String, _ max: Int) -> String {
    s.unicodeScalars.count > max ? String(String.UnicodeScalarView(s.unicodeScalars.prefix(max))) : s
  }

  private static func cm(_ s: String) -> Double? {
    let t = s.trimmingCharacters(in: .whitespaces).replacingOccurrences(of: ",", with: ".")
    guard t.allSatisfy({ $0.isASCII && ($0.isNumber || $0 == ".") }), let v = Double(t), v >= 1, v <= 1000 else { return nil }
    return v
  }

  private static func text(_ v: Double) -> String { v.formatted(.number.locale(.app).grouping(.never).precision(.fractionLength(0...6))) }
}

/// Litres as the site writes them: one decimal under 100, whole above; halves round up, as the browser rounds.
func litresText(_ l: Double, digits: Int? = nil) -> String {
  let style = FloatingPointFormatStyle<Double>.number.locale(.app).rounded(rule: .toNearestOrAwayFromZero)
    .precision(.fractionLength(0...(digits ?? (l < 100 ? 1 : 0))))
  return String(localized: "\(l.formatted(style)) lít", bundle: .app)
}

/// Substrates the site lists (Known.substrate), with its labels. A value from a newer client is shown as it is.
enum Substrate {
  static func label(_ value: String) -> String {
    switch value {
    case "soil": String(localized: "Phân nền (aqua soil)", bundle: .app)
    case "sand": String(localized: "Cát", bundle: .app)
    case "gravel": String(localized: "Sỏi", bundle: .app)
    case "lava": String(localized: "Đá nham thạch", bundle: .app)
    case "bare": String(localized: "Không trải nền", bundle: .app)
    case "other": String(localized: "Nền khác", bundle: .app)
    default: value
    }
  }
}
