#if DEBUG
// Tests and the simulator only: not in a release build.
import Foundation
import Tanks

/// The plugs server, in process, for tests and the simulator's UI tests: answers as apps/site/worker/plugs does
/// (protocols/plugs.openapi.json), with one Smart Life account's plugs standing in for Tuya's cloud. Reached two ways:
/// over HTTP (`send`, behind `PlugsClient`), or as a `PlugSource` itself (`source(token:)`). No maker lets every account
/// link yet, so linking answers as the server does today (`not_available`); a test links an account itself
/// (`link(account:)`). Who a bearer token belongs to comes from the accounts stand-in.
@MainActor
public final class FakePlugs {
  public struct Plug: Sendable {
    public var id: String
    public var name: String
    public var online: Bool
    public var outlets: [(code: String, name: String?, on: Bool)]
    /// Takes commands and keeps its state: a plug that doesn't switch (the answer is unconfirmed).
    public var ignores = false
    /// Its state can't be read back after a command (the answer's `on` is null, unconfirmed).
    public var unreadable = false
    /// Tuya refuses its commands (the device's command failed): one sent, the answer is maker_error.
    public var refuses = false
    /// Listed online, then gone offline by the time a switch reaches it.
    public var dropsOff = false

    public init(id: String, name: String, online: Bool = true, outlets: [(code: String, name: String?, on: Bool)]) {
      self.id = id
      self.name = name
      self.online = online
      self.outlets = outlets
    }
  }

  /// This stand-in as a plug source, for the account a bearer token is signed in to.
  public struct Source: PlugSource {
    let fake: FakePlugs
    let token: String
    public let owner: String
    public func list() async throws -> PlugList { try await fake.list(token: token) }
    public func set(provider: String, device: String, outlet code: String, on: Bool) async throws -> Switched {
      try await fake.set(token: token, provider: provider, device: device, code: code, on: on)
    }
  }

  public var accountsOn = true
  /// No network: every request fails as URLSession does.
  public var offline = false
  /// The server has Tuya's keys.
  public var tuyaConfigured = true
  /// Tuya's cloud lists the plugs with this problem (`unreachable`, `relink`, `quota`) and switches nothing.
  public var tuyaProblem: String?
  /// Every signed-in account has the Smart Life account linked (the simulator's `-fake-plugs on`).
  public var linkEveryAccount = false
  /// The linked Smart Life account's plugs.
  public var plugs: [Plug]
  public var now: () -> Date = Date.init
  /// How long a switch takes to answer (the server reads the plug back for up to 3 seconds).
  public var switchTakes: Duration = .zero
  /// Every request received over HTTP, in order.
  public private(set) var requests: [URLRequest] = []
  /// Lists and switches asked for, either way, in order: "list" or "set".
  public private(set) var asked: [String] = []
  /// Every command sent to the maker's cloud, in order.
  public private(set) var commands: [(device: String, code: String, on: Bool)] = []

  private let accountOf: @MainActor (String) -> String?
  private var linked: Set<String> = []
  private var unlinked: Set<String> = []
  private var calls: [String: [Date]] = [:]

  /// `accountOf`: the account a bearer token is signed in to, if any.
  public init(plugs: [Plug] = [], accountOf: @escaping @MainActor (String) -> String?) {
    self.plugs = plugs
    self.accountOf = accountOf
  }

  public func source(token: String) -> Source { Source(fake: self, token: token, owner: accountOf(token) ?? "") }

  /// Links the Smart Life account to an AquaTome account, as the owner's hand-run command does today.
  public func link(account: String) { linked.insert(account); unlinked.remove(account) }
  public func isLinked(_ account: String) -> Bool { linked.contains(account) || (linkEveryAccount && !unlinked.contains(account)) }

  // MARK: As the server answers

  public func list(token: String?) throws -> PlugList {
    asked.append("list")
    let account = try signedIn(token)
    guard allow("plugs|\(account)", 60) else { throw AccountError.refused("rate_limited") }
    var problem: String?, listed: [LivePlug] = []
    if isLinked(account) {
      problem = tuyaProblem ?? (tuyaConfigured ? nil : "unreachable")
      if problem == nil {
        listed = plugs.map { p in
          LivePlug(provider: "tuya", id: p.id, name: p.name, online: p.online, outlets: p.outlets.map { LiveOutlet(code: $0.code, name: $0.name, on: $0.on) })
        }
      }
    }
    return PlugList(makers: [
      PlugMaker(id: "tuya", linked: isLinked(account), available: false, problem: problem),
      PlugMaker(id: "ewelink", linked: false, available: false, problem: nil),
    ], plugs: listed)
  }

  public func set(token: String?, provider: String, device: String, code: String, on: Bool) async throws -> Switched {
    asked.append("set")
    let account = try signedIn(token)
    guard ["tuya", "ewelink"].contains(provider) else { throw AccountError.refused("unknown_provider") }
    guard !device.isEmpty, device.unicodeScalars.count <= 64, !code.isEmpty, code.unicodeScalars.count <= 40 else { throw AccountError.refused("bad_request") }
    guard provider == "tuya", tuyaConfigured else { throw AccountError.refused("not_configured") }
    guard isLinked(account) else { throw AccountError.refused("not_linked") }
    guard allow("plug-switch|\(account)", 30) else { throw AccountError.refused("rate_limited") }
    if tuyaProblem == "relink" { throw AccountError.refused("relink") }
    if tuyaProblem != nil { throw AccountError.refused("maker_error") }
    // Only this account's plugs, as they are now, and only an outlet the plug has.
    guard let i = plugs.firstIndex(where: { $0.id == device }) else { throw AccountError.refused("no_such_plug") }
    guard let j = plugs[i].outlets.firstIndex(where: { $0.code == code }) else { throw AccountError.refused("no_such_outlet") }
    if plugs[i].dropsOff { plugs[i].online = false }
    guard plugs[i].online else { throw AccountError.refused("offline") }
    commands.append((device, code, on))
    if plugs[i].refuses { throw AccountError.refused("maker_error") }
    if !plugs[i].ignores { plugs[i].outlets[j].on = on }
    if switchTakes > .zero { try? await Task.sleep(for: switchTakes) }
    let reported: Bool? = plugs[i].unreadable ? nil : plugs[i].outlets[j].on
    return Switched(on: reported, confirmed: reported == on)
  }

  private func signedIn(_ token: String?) throws -> String {
    if offline { throw AccountError.offline }
    guard accountsOn else { throw AccountError.refused("accounts_off") }
    guard let account = token.flatMap(accountOf) else { throw AccountError.signedOut }
    return account
  }

  // MARK: Over HTTP

  public func send(_ r: URLRequest) async throws -> (Data, HTTPURLResponse) {
    requests.append(r)
    if offline { throw URLError(.notConnectedToInternet) }
    let method = r.httpMethod ?? "GET"
    func reply(_ status: Int, _ o: [String: JSON]? = nil, headers: [String: String] = ["Content-Type": "application/json"]) throws -> (Data, HTTPURLResponse) {
      (try o.map { try JSON.object($0).data() } ?? Data(), HTTPURLResponse(url: r.url!, statusCode: status, httpVersion: nil, headerFields: headers)!)
    }
    let fail = { (code: String) in try reply(Self.status[code] ?? 500, ["error": .string(code)]) }
    guard accountsOn else { return try fail("accounts_off") }

    // After /api/v1/plugs, each segment decoded as the server decodes it.
    let raw = (r.url?.path(percentEncoded: true) ?? "").split(separator: "/", omittingEmptySubsequences: false).dropFirst(4).map(String.init)
    let parts = raw.last == "" ? Array(raw.dropLast()) : raw
    let provider = parts.first
    if let provider, !["tuya", "ewelink"].contains(provider) { return try fail("unknown_provider") }
    if method == "GET" && parts.count == 2 && parts[1] == "callback" {
      return try reply(302, headers: ["Location": "/vi/cong-cu/be-cua-toi/?provider=\(provider!)&result=failed"])
    }
    let bearer = r.value(forHTTPHeaderField: "Authorization").flatMap { $0.hasPrefix("Bearer ") ? String($0.dropFirst(7)) : nil }
    guard let account = bearer.flatMap(accountOf) else { return try fail("signed_out") }

    do {
      if method == "GET" && parts.isEmpty { return try reply(200, Self.json(try list(token: bearer))) }
      if parts.count == 2 && parts[1] == "link" {
        if method == "DELETE" {
          linked.remove(account)
          unlinked.insert(account)
          return try reply(204)
        }
        if method == "POST" { return try fail(provider == "tuya" && tuyaConfigured ? "not_available" : "not_configured") }
      }
      // No link can have been started, so no ticket is good.
      if method == "POST" && parts.count == 3 && parts[1] == "link" && parts[2] == "complete" { return try fail("bad_ticket") }
      if method == "POST" && parts.count == 5 && parts[1] == "devices" && parts[3] == "outlets" {
        let isJSON = r.value(forHTTPHeaderField: "Content-Type")?.hasPrefix("application/json") == true
        guard let device = parts[2].removingPercentEncoding, let code = parts[4].removingPercentEncoding, isJSON,
              let body = r.httpBody.flatMap({ try? JSON.parse($0).object }), case .bool(let on)? = body["on"]
        else { return try fail("bad_request") }
        let s = try await set(token: bearer, provider: provider!, device: device, code: code, on: on)
        return try reply(200, ["outlet": .object(["code": .string(code), "on": s.on.map(JSON.bool) ?? .null]), "confirmed": .bool(s.confirmed)])
      }
    } catch AccountError.refused(let code) {
      return try fail(code)
    }
    return try fail("not_found")
  }

  /// Each refusal's status, as the contract lists them.
  static let status = [
    "bad_request": 400, "bad_ticket": 400, "signed_out": 401, "not_available": 403, "accounts_off": 404, "unknown_provider": 404,
    "not_linked": 404, "no_such_plug": 404, "no_such_outlet": 404, "not_found": 404, "offline": 409, "relink": 409,
    "rate_limited": 429, "maker_error": 502, "not_configured": 503,
  ]

  /// At most `limit` requests a minute for this key, as the server's rate limits.
  private func allow(_ key: String, _ limit: Int) -> Bool {
    let t = now()
    let recent = (calls[key] ?? []).filter { t.timeIntervalSince($0) < 60 }
    calls[key] = recent + (recent.count < limit ? [t] : [])
    return recent.count < limit
  }

  private static func json(_ l: PlugList) -> [String: JSON] {
    [
      "providers": .array(l.makers.map { m in
        .object(["id": .string(m.id), "linked": .bool(m.linked), "available": .bool(m.available)].merging(m.problem.map { ["problem": .string($0)] } ?? [:]) { a, _ in a })
      }),
      "plugs": .array(l.plugs.map { p in
        .object(["provider": .string(p.provider), "id": .string(p.id), "name": .string(p.name), "online": .bool(p.online), "outlets": .array(p.outlets.map { o in
          .object(["code": .string(o.code), "on": o.on.map(JSON.bool) ?? .null].merging(o.name.map { ["name": .string($0)] } ?? [:]) { a, _ in a })
        })])
      }),
    ]
  }
}
#endif
