import Foundation
import Testing
@testable import AccountSync
import Tanks

// Smart plugs (docs/smart-plugs.md) against the contract (protocols/plugs.openapi.json) and FakePlugs, which answers
// as apps/site/worker/plugs does. Device ids here are made up.

let plugsContract: [String: JSON] = {
  var url = URL(fileURLWithPath: #filePath)
  for _ in 0..<6 { url.deleteLastPathComponent() }
  return try! JSON.parse(Data(contentsOf: url.appendingPathComponent("protocols/plugs.openapi.json"))).object!["paths"]!.object!
}()

/// The contract's path a request is for, its {templates} matching one segment each.
func contractPath(_ path: String) -> String? {
  let parts = path.split(separator: "/", omittingEmptySubsequences: false)
  return plugsContract.keys.first { k in
    let t = k.split(separator: "/", omittingEmptySubsequences: false)
    return t.count == parts.count && zip(t, parts).allSatisfy { $0.hasPrefix("{") || $0 == $1 }
  }
}

func strip(_ id: String = "fake-strip-1") -> FakePlugs.Plug {
  FakePlugs.Plug(id: id, name: "Ổ cắm bể 60", outlets: [("switch_1", "Đèn", true), ("switch_2", "CO2", false), ("switch_usb1", nil, true)])
}

/// An account signed in on the accounts stand-in, with its Smart Life account linked (or not) on the plugs one, both
/// behind one server as in the app.
@MainActor
struct PlugsWorld {
  let accounts = FakeAccounts()
  let fake: FakePlugs
  let client: PlugsClient
  let token: String
  let account: String

  init(linked: Bool = true, plugs: [FakePlugs.Plug] = [strip()]) async throws {
    let accounts = self.accounts
    fake = FakePlugs(plugs: plugs) { accounts.account(token: $0) }
    let fake = self.fake
    let send: Send = { r in r.url!.path.hasPrefix("/api/v1/plugs") ? try await fake.send(r) : try await accounts.send(r) }
    let s = try await signIn(AccountsClient(send: send, wait: { _ in }), "apple-1")
    token = s.token
    account = s.user.id
    client = PlugsClient(send: send)
    if linked { fake.link(account: account) }
  }

  var posts: Int { fake.requests.filter { $0.httpMethod == "POST" }.count }
  var lists: Int { fake.requests.filter { $0.httpMethod == "GET" && $0.url!.path == "/api/v1/plugs" }.count }

  /// The plugs from aquatome.com's server (over HTTP to the stand-in), or from the stand-in as a source itself: the
  /// board must not care which.
  func source(_ via: Via) -> any PlugSource {
    switch via {
    case .server: ServerPlugs(client: client, token: token, account: account)
    case .fake: fake.source(token: token)
    }
  }
  /// Switches and lists asked of the source, either way.
  var switches: Int { fake.asked.filter { $0 == "set" }.count }
  var reads: Int { fake.asked.filter { $0 == "list" }.count }
}

enum Via: CaseIterable, Sendable { case server, fake }

let lamp = PlugBoard.Outlet(provider: "tuya", device: "fake-strip-1", code: "switch_1")

// MARK: The client

@MainActor @Test("Every request: the bearer token, no cookie, a JSON body on a switch; every path and method is in the contract")
func plugRequests() async throws {
  let w = try await PlugsWorld()
  _ = try await w.client.list(token: w.token)
  _ = try await w.client.set(provider: "tuya", device: "fake-strip-1", outlet: "switch_2", on: true, token: w.token)
  await #expect(throws: AccountError.refused("not_available")) { try await w.client.link(provider: "tuya", challenge: sha256Hex("v"), token: w.token) }
  await #expect(throws: AccountError.refused("bad_ticket")) {
    try await w.client.completeLink(provider: "tuya", ticket: "t", verifier: String(repeating: "v", count: 43), token: w.token)
  }
  try await w.client.unlink(provider: "tuya", token: w.token)

  for r in w.fake.requests {
    let path = r.url!.path(percentEncoded: true), what = "\(r.httpMethod!) \(path)"
    let p = contractPath(path)
    #expect(p.flatMap { plugsContract[$0]?.object?[r.httpMethod!.lowercased()] } != nil, "\(what) is not in the contract")
    #expect(r.url!.host == "aquatome.com" && r.url!.scheme == "https", "\(what)")
    #expect(r.value(forHTTPHeaderField: "Authorization") == "Bearer \(w.token)", "\(what)")
    #expect(r.value(forHTTPHeaderField: "Cookie") == nil && r.httpShouldHandleCookies == false, "\(what)")
    if r.httpBody != nil { #expect(r.value(forHTTPHeaderField: "Content-Type") == "application/json", "\(what)") }
    if p == "/api/v1/plugs/{provider}/devices/{device}/outlets/{code}" {
      #expect(r.httpBody.flatMap { try? JSON.parse($0) } == .object(["on": .bool(true)]), "a switch sets a state: \(what)")
    }
  }
  #expect(Set(w.fake.requests.compactMap { r in contractPath(r.url!.path(percentEncoded: true)).map { "\(r.httpMethod!) \($0)" } }) == [
    "GET /api/v1/plugs", "POST /api/v1/plugs/{provider}/devices/{device}/outlets/{code}", "POST /api/v1/plugs/{provider}/link",
    "POST /api/v1/plugs/{provider}/link/complete", "DELETE /api/v1/plugs/{provider}/link",
  ])
}

@MainActor @Test("The list: the makers and the linked account's plugs, their outlets with the maker's names; not linked, nothing")
func plugList() async throws {
  let w = try await PlugsWorld()
  let l = try await w.client.list(token: w.token)
  #expect(l.makers == [PlugMaker(id: "tuya", linked: true, available: false, problem: nil), PlugMaker(id: "ewelink", linked: false, available: false, problem: nil)])
  #expect(l.plugs == [LivePlug(provider: "tuya", id: "fake-strip-1", name: "Ổ cắm bể 60", online: true, outlets: [
    LiveOutlet(code: "switch_1", name: "Đèn", on: true), LiveOutlet(code: "switch_2", name: "CO2", on: false), LiveOutlet(code: "switch_usb1", name: nil, on: true),
  ])])
  #expect(w.fake.commands.isEmpty, "listing switches nothing")

  let unlinked = try await PlugsWorld(linked: false)
  let u = try await unlinked.client.list(token: unlinked.token)
  #expect(u.maker("tuya") == PlugMaker(id: "tuya", linked: false, available: false, problem: nil) && u.plugs.isEmpty)
  // Linked, but Tuya can't be reached: its problem, no plugs.
  w.fake.tuyaProblem = "unreachable"
  let down = try await w.client.list(token: w.token)
  #expect(down.maker("tuya")?.problem == "unreachable" && down.plugs.isEmpty)
}

@Test("The list as the contract has it: makers and plugs this app doesn't know skipped, an outlet whose state isn't known, replies that aren't the contract's")
func plugListReplies() async throws {
  let reply = #"""
    {"providers":[{"id":"tuya","linked":true,"available":false},{"id":"acme","linked":true,"available":true}],
     "plugs":[{"provider":"tuya","id":"d1","name":"Ổ","online":false,"outlets":[{"code":"switch_1","on":null}]},
              {"provider":"acme","id":"d2","name":"X","online":true,"outlets":[]}]}
    """#
  let l = try await PlugsClient(send: { try await Stub([(200, reply)]).send($0) }).list(token: "t")
  #expect(l.makers.map(\.id) == ["tuya"])
  #expect(l.plugs == [LivePlug(provider: "tuya", id: "d1", name: "Ổ", online: false, outlets: [LiveOutlet(code: "switch_1", name: nil, on: nil)])])
  for bad in [#"{"providers":[]}"#, #"{"providers":[{"id":"tuya"}],"plugs":[]}"#, #"{"providers":[],"plugs":[{"provider":"tuya","id":"d","name":"x","online":true,"outlets":[{"code":"s","on":"yes"}]}]}"#] {
    await #expect(throws: AccountError.badReply) { try await PlugsClient(send: { try await Stub([(200, bad)]).send($0) }).list(token: "t") }
  }
  let stub = Stub([(200, #"{"outlet":{"code":"switch_1","on":null},"confirmed":false}"#)])
  #expect(try await PlugsClient(send: { try await stub.send($0) }).set(provider: "tuya", device: "d1", outlet: "switch_1", on: true, token: "t") == Switched(on: nil, confirmed: false))
  await #expect(throws: AccountError.badReply) {
    try await PlugsClient(send: { try await Stub([(200, #"{"outlet":{"code":"switch_1"},"confirmed":true}"#)]).send($0) }).set(provider: "tuya", device: "d1", outlet: "switch_1", on: true, token: "t")
  }
  let offline = Stub([])
  await offline.failing(URLError(.notConnectedToInternet))
  await #expect(throws: AccountError.offline) { try await PlugsClient(send: { try await offline.send($0) }).list(token: "t") }
}

@MainActor @Test("A switch sends one command and answers with what the plug then reports, not what was asked")
func plugSwitch() async throws {
  let w = try await PlugsWorld(plugs: [strip(), { var p = strip("fake-stuck"); p.ignores = true; return p }(), { var p = strip("fake-mute"); p.unreadable = true; return p }()])
  #expect(try await w.client.set(provider: "tuya", device: "fake-strip-1", outlet: "switch_2", on: true, token: w.token) == Switched(on: true, confirmed: true))
  // Set, not toggled: the same request again leaves it on.
  #expect(try await w.client.set(provider: "tuya", device: "fake-strip-1", outlet: "switch_2", on: true, token: w.token) == Switched(on: true, confirmed: true))
  #expect(try await w.client.list(token: w.token).plug(provider: "tuya", id: "fake-strip-1")?.outlets[1].on == true)
  #expect(try await w.client.set(provider: "tuya", device: "fake-stuck", outlet: "switch_2", on: true, token: w.token) == Switched(on: false, confirmed: false))
  #expect(try await w.client.set(provider: "tuya", device: "fake-mute", outlet: "switch_2", on: true, token: w.token) == Switched(on: nil, confirmed: false))
  #expect(w.fake.commands.map(\.device) == ["fake-strip-1", "fake-strip-1", "fake-stuck", "fake-mute"])
}

@MainActor @Test("A device id or outlet code is one path segment, whatever it holds")
func plugPathSegments() async throws {
  let odd = FakePlugs.Plug(id: "fake/strip ổ?1", name: "Ổ", outlets: [("switch 1/a", nil, false)])
  let w = try await PlugsWorld(plugs: [odd])
  #expect(try await w.client.set(provider: "tuya", device: "fake/strip ổ?1", outlet: "switch 1/a", on: true, token: w.token) == Switched(on: true, confirmed: true))
  #expect(w.fake.requests.last!.url!.path(percentEncoded: true) == "/api/v1/plugs/tuya/devices/fake%2Fstrip%20%E1%BB%95%3F1/outlets/switch%201%2Fa")
}

@MainActor @Test("Refusals, as the server answers them; nothing sent to the plug for any but the maker's own error")
func plugRefusals() async throws {
  let w = try await PlugsWorld(plugs: [strip(), { var p = strip("fake-offline"); p.online = false; return p }(), { var p = strip("fake-refuses"); p.refuses = true; return p }()])
  func set(_ device: String, _ code: String = "switch_1", token: String? = nil, provider: String = "tuya") async throws -> Switched {
    try await w.client.set(provider: provider, device: device, outlet: code, on: true, token: token ?? w.token)
  }
  await #expect(throws: AccountError.refused("no_such_plug")) { try await set("fake-not-mine") }
  await #expect(throws: AccountError.refused("no_such_outlet")) { try await set("fake-strip-1", "switch_led") }
  await #expect(throws: AccountError.refused("offline")) { try await set("fake-offline") }
  await #expect(throws: AccountError.refused("not_configured")) { try await set("fake-strip-1", provider: "ewelink") }
  await #expect(throws: AccountError.refused("unknown_provider")) { try await set("fake-strip-1", provider: "acme") }
  await #expect(throws: AccountError.signedOut) { try await set("fake-strip-1", token: "not-a-token") }
  await #expect(throws: AccountError.signedOut) { try await w.client.list(token: "not-a-token") }
  #expect(w.fake.commands.isEmpty)
  // Tuya refuses the command itself: one sent, never again.
  await #expect(throws: AccountError.refused("maker_error")) { try await set("fake-refuses") }
  #expect(w.fake.commands.count == 1)
  w.fake.tuyaProblem = "unreachable"
  await #expect(throws: AccountError.refused("maker_error")) { try await set("fake-strip-1") }
  w.fake.tuyaProblem = "relink"
  await #expect(throws: AccountError.refused("relink")) { try await set("fake-strip-1") }
  #expect(w.fake.commands.count == 1)

  let unlinked = try await PlugsWorld(linked: false)
  await #expect(throws: AccountError.refused("not_linked")) { try await unlinked.client.set(provider: "tuya", device: "fake-strip-1", outlet: "switch_1", on: true, token: unlinked.token) }
  unlinked.fake.accountsOn = false
  await #expect(throws: AccountError.refused("accounts_off")) { try await unlinked.client.list(token: unlinked.token) }
}

@MainActor @Test("Limits: 30 switches and 60 lists a minute per account")
func plugLimits() async throws {
  let w = try await PlugsWorld()
  var t = Date(timeIntervalSince1970: 1_790_000_000)
  w.fake.now = { t }
  for i in 0..<30 { _ = try await w.client.set(provider: "tuya", device: "fake-strip-1", outlet: "switch_1", on: i % 2 == 0, token: w.token) }
  await #expect(throws: AccountError.refused("rate_limited")) { try await w.client.set(provider: "tuya", device: "fake-strip-1", outlet: "switch_1", on: true, token: w.token) }
  for _ in 0..<60 { _ = try await w.client.list(token: w.token) }
  await #expect(throws: AccountError.refused("rate_limited")) { try await w.client.list(token: w.token) }
  t += 61
  _ = try await w.client.list(token: w.token)
}

@MainActor @Test("Linking: not open to every account yet; unlinking ends the list's plugs")
func plugLinking() async throws {
  let w = try await PlugsWorld()
  await #expect(throws: AccountError.refused("not_available")) { try await w.client.link(provider: "tuya", challenge: sha256Hex("v"), token: w.token) }
  await #expect(throws: AccountError.refused("not_configured")) { try await w.client.link(provider: "ewelink", challenge: sha256Hex("v"), token: w.token) }
  try await w.client.unlink(provider: "tuya", token: w.token)
  let l = try await w.client.list(token: w.token)
  #expect(l.maker("tuya")?.linked == false && l.plugs.isEmpty)
  // The stand-in that links every account (the simulator's) unlinks one too.
  let every = try await PlugsWorld(linked: false)
  every.fake.linkEveryAccount = true
  #expect(try await every.client.list(token: every.token).plugs.count == 1)
  try await every.client.unlink(provider: "tuya", token: every.token)
  #expect(try await every.client.list(token: every.token).plugs.isEmpty)
}

// MARK: The board: what the app shows, and switching, from either source

@MainActor @Test("A tap sets the outlet; it shows what the plug reported, with a confirmation, after one request", arguments: Via.allCases)
func boardConfirmed(via: Via) async throws {
  let w = try await PlugsWorld()
  let board = PlugBoard()
  await board.refresh(w.source(via))
  #expect(board.on(lamp) == true && board.online(provider: "tuya", device: "fake-strip-1") == true)
  await board.set(lamp, on: false)
  #expect(board.on(lamp) == false && board.outcome(lamp) == .confirmed)
  #expect(w.switches == 1 && w.reads == 1)
  #expect(w.fake.commands.map(\.on) == [false])
  // The next read (the screen opened again) shows the list, without the note.
  await board.refresh(w.source(via))
  #expect(board.on(lamp) == false && board.outcome(lamp) == nil)
}

@MainActor @Test("A plug that doesn't confirm: the list read once more, never the switch sent again; it shows what the plug reports", arguments: Via.allCases)
func boardUnconfirmed(via: Via) async throws {
  var stuck = strip()
  stuck.ignores = true
  let w = try await PlugsWorld(plugs: [stuck])
  let board = PlugBoard()
  await board.refresh(w.source(via))
  await board.set(lamp, on: false)
  #expect(board.on(lamp) == true, "shown as the plug reports it, not as asked")
  #expect(board.outcome(lamp) == .unconfirmed)
  #expect(w.switches == 1 && w.reads == 2)
  // One that confirms only when read again (it lagged): confirmed then.
  let lagging = try await PlugsWorld(plugs: [{ var p = strip(); p.unreadable = true; return p }()])
  let b2 = PlugBoard()
  await b2.refresh(lagging.source(via))
  await b2.set(lamp, on: false)
  #expect(b2.on(lamp) == false && b2.outcome(lamp) == .confirmed)
  #expect(lagging.switches == 1 && lagging.reads == 2)
}

@MainActor @Test("The maker's error or a lost answer: unknown, the list read once more, nothing sent again", arguments: Via.allCases)
func boardMakerError(via: Via) async throws {
  var refusing = strip()
  refusing.refuses = true
  let w = try await PlugsWorld(plugs: [refusing])
  let board = PlugBoard()
  await board.refresh(w.source(via))
  await board.set(lamp, on: false)
  // Read again: the plug still reports on.
  #expect(board.on(lamp) == true && board.outcome(lamp) == .unconfirmed)
  #expect(w.switches == 1 && w.reads == 2 && w.fake.commands.count == 1)

  // Tuya gone between the list and the switch: the list read again can't say either, so it's unknown.
  let down = try await PlugsWorld()
  let b2 = PlugBoard()
  await b2.refresh(down.source(via))
  down.fake.tuyaProblem = "unreachable"
  await b2.set(lamp, on: false)
  #expect(b2.on(lamp) == nil && b2.outcome(lamp) == .unknown)
  #expect(down.switches == 1 && down.reads == 2)

  // No network as the switch went: the same, and nothing queued for later.
  let net = try await PlugsWorld()
  let b3 = PlugBoard()
  await b3.refresh(net.source(via))
  net.fake.offline = true
  await b3.set(lamp, on: false)
  #expect(b3.on(lamp) == nil && b3.outcome(lamp) == .unknown && b3.listError == .offline)
  net.fake.offline = false
  await b3.refresh(net.source(via))
  #expect(net.fake.commands.isEmpty && b3.on(lamp) == true)
}

@MainActor @Test("An offline plug: no switch sent while it's listed offline; one gone offline since is refused and shown offline", arguments: Via.allCases)
func boardOffline(via: Via) async throws {
  var dropping = strip()
  dropping.dropsOff = true
  let w = try await PlugsWorld(plugs: [dropping, { var p = strip("fake-offline"); p.online = false; return p }()])
  let board = PlugBoard()
  await board.refresh(w.source(via))
  await board.set(PlugBoard.Outlet(provider: "tuya", device: "fake-offline", code: "switch_1"), on: false)
  #expect(w.switches == 0, "sent to a plug listed offline")
  await board.set(lamp, on: false)
  #expect(board.online(provider: "tuya", device: "fake-strip-1") == false && board.outcome(lamp) == .refused("offline"))
  #expect(board.on(lamp) == true && w.fake.commands.isEmpty)
  await board.set(lamp, on: false)
  #expect(w.switches == 1, "sent again to a plug found offline")
  // Not before a list, nor once signed out.
  let fresh = PlugBoard()
  await fresh.set(lamp, on: false)
  await board.refresh(nil)
  await board.set(lamp, on: false)
  #expect(w.switches == 1)
}

@MainActor @Test("One switch at a time per outlet: a second tap while one is on its way sends nothing", arguments: Via.allCases)
func boardInFlight(via: Via) async throws {
  let w = try await PlugsWorld()
  w.fake.switchTakes = .milliseconds(200)
  let board = PlugBoard()
  await board.refresh(w.source(via))
  let first = Task { await board.set(lamp, on: false) }
  while !board.switching.contains(lamp) { await Task.yield() }
  await board.set(lamp, on: true)
  await first.value
  #expect(w.fake.commands.map(\.on) == [false] && board.on(lamp) == false && board.switching.isEmpty)
}

/// A source whose lists are answered at once, and reach the phone when the gate opens.
struct Gated: PlugSource {
  let base: any PlugSource
  let gate: Gate
  var owner: String { base.owner }
  func list() async throws -> PlugList {
    let l = try await base.list()
    await gate.wait()
    return l
  }
  func set(provider: String, device: String, outlet code: String, on: Bool) async throws -> Switched {
    try await base.set(provider: provider, device: device, outlet: code, on: on)
  }
}

@MainActor @Test("A list answer older than a switch answer doesn't put the old state back", arguments: Via.allCases)
func boardStaleList(via: Via) async throws {
  let w = try await PlugsWorld()
  let gate = Gate()
  let source = Gated(base: w.source(via), gate: gate)
  let board = PlugBoard()
  await gate.open()
  await board.refresh(source)
  await gate.close()
  // A read is answered with the outlet on; the switch's answer (off) reaches the phone first.
  let slow = Task { await board.refresh(source) }
  while !board.loading || w.reads < 2 { await Task.yield() }
  await board.set(lamp, on: false)
  #expect(board.on(lamp) == false)
  await gate.open()
  await slow.value
  #expect(board.on(lamp) == false, "the older list answer put the old state back")
}

@MainActor @Test("Signed out where the plugs come from: the app is told; signed out here, nothing shown", arguments: Via.allCases)
func boardSignedOut(via: Via) async throws {
  let w = try await PlugsWorld()
  var told = 0
  let board = PlugBoard { told += 1 }
  await board.refresh(w.source(via))
  w.accounts.endSessions(of: "apple-1")
  await board.set(lamp, on: false)
  #expect(told == 1 && w.fake.commands.isEmpty)
  await board.refresh(w.source(via))
  #expect(told == 2)
  await board.refresh(nil)
  #expect(board.list == nil && board.on(lamp) == nil)
}

@MainActor @Test("Another account's source: what the last one showed goes")
func boardAnotherAccount() async throws {
  let w = try await PlugsWorld()
  let board = PlugBoard()
  await board.refresh(w.source(.server))
  #expect(board.list != nil)
  let other = try await PlugsWorld(linked: false)
  await board.refresh(other.source(.server))
  #expect(board.list?.plugs.isEmpty == true && board.on(lamp) == nil)
}

/// Holds requests until opened.
actor Gate {
  private var isOpen = false
  private var waiting: [CheckedContinuation<Void, Never>] = []
  func wait() async { if !isOpen { await withCheckedContinuation { waiting.append($0) } } }
  func open() { isOpen = true; waiting.forEach { $0.resume() }; waiting = [] }
  func close() { isOpen = false }
}
