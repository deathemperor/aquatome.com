import Foundation
import Tanks

// Smart plugs through aquatome.com (protocols/plugs.openapi.json, docs/smart-plugs.md): the account's makers and plugs
// as they are now, and one outlet set on or off. Plugs are cloud devices: the server reaches each maker's cloud with
// keys only it holds, so every call needs the account's bearer token. Refusals are `AccountError`s, as for accounts.

/// A maker (Tuya, eWeLink) as this account has it.
public struct PlugMaker: Sendable, Equatable {
  /// "tuya" or "ewelink".
  public let id: String
  public let linked: Bool
  /// This account can link it now.
  public let available: Bool
  /// Linked, but its plugs couldn't be listed: "relink", "unreachable", "quota", or a code a newer server sends.
  public let problem: String?
}

/// An outlet as the plug reports it now.
public struct LiveOutlet: Sendable, Equatable {
  public let code: String
  /// The name the maker's app gives it.
  public let name: String?
  /// Nil when it isn't known.
  public let on: Bool?
}

/// One of the account's plugs as its maker's cloud has it now: what a plug record on a tank shows.
public struct LivePlug: Sendable, Equatable, Identifiable {
  public let provider: String
  /// The maker's id for the device: a plug record's `remoteId`.
  public let id: String
  /// As named in the maker's app.
  public let name: String
  public let online: Bool
  public let outlets: [LiveOutlet]
}

/// GET /api/v1/plugs: the makers this app knows, and their plugs.
public struct PlugList: Sendable, Equatable {
  public let makers: [PlugMaker]
  public let plugs: [LivePlug]

  public func maker(_ id: String) -> PlugMaker? { makers.first { $0.id == id } }
  public func plug(provider: String, id: String) -> LivePlug? { plugs.first { $0.provider == provider && $0.id == id } }
}

/// A switch's answer: the outlet as the plug reported it after the command.
public struct Switched: Sendable, Equatable {
  /// What the plug reported last; nil if it couldn't be read.
  public let on: Bool?
  /// The plug reported the state asked for within 3 seconds.
  public let confirmed: Bool
}

public struct PlugsClient: Sendable {
  /// The makers this app knows; the list's others are skipped, as the contract says.
  static let makers = ["tuya", "ewelink"]

  let api: AccountsClient

  public init(base: URL = AccountsClient.site, send: @escaping Send = AccountsClient.urlSession()) {
    api = AccountsClient(base: base, send: send)
  }

  /// The makers and the linked plugs, as they are now (at most 15 seconds old). Asked for when the reader opens or
  /// refreshes a screen, never on a timer.
  public func list(token: String) async throws -> PlugList {
    let o = try await api.call("GET", "/api/v1/plugs", token: token)
    guard let providers = o["providers"]?.array, let plugs = o["plugs"]?.array else { throw AccountError.badReply }
    let makers = try providers.map { p -> PlugMaker in
      guard let p = p.object, let id = p["id"]?.string, case .bool(let linked)? = p["linked"], case .bool(let available)? = p["available"]
      else { throw AccountError.badReply }
      return PlugMaker(id: id, linked: linked, available: available, problem: p["problem"]?.string)
    }
    return PlugList(makers: makers.filter { Self.makers.contains($0.id) }, plugs: try plugs.map(Self.plug).filter { Self.makers.contains($0.provider) })
  }

  /// Sets one outlet on or off (never toggles: the same request twice does no harm). Sent once, only on the reader's
  /// tap; never retried or queued. The answer is the outlet as the plug then reports it, which is what to show.
  public func set(provider: String, device: String, outlet code: String, on: Bool, token: String) async throws -> Switched {
    let path = "/api/v1/plugs/\(Self.segment(provider))/devices/\(Self.segment(device))/outlets/\(Self.segment(code))"
    let o = try await api.call("POST", path, token: token, body: ["on": .bool(on)])
    guard let outlet = o["outlet"]?.object, case .bool(let confirmed)? = o["confirmed"], let reported = outlet["on"] else { throw AccountError.badReply }
    switch reported {
    case .bool(let b): return Switched(on: b, confirmed: confirmed)
    case .null: return Switched(on: nil, confirmed: confirmed)
    default: throw AccountError.badReply
    }
  }

  /// Starts linking a maker's account: the maker's sign-in page, opened in an authentication session with callback
  /// scheme `aquatome`. `challenge`: `sha256Hex` of a random verifier kept until `completeLink`. Today it answers
  /// `not_available` (403): no maker lets every account link yet (docs/smart-plugs.md).
  public func link(provider: String, challenge: String, token: String) async throws -> URL {
    let o = try await api.call("POST", "/api/v1/plugs/\(Self.segment(provider))/link", token: token, body: ["challenge": .string(challenge)])
    guard let s = o["url"]?.string, let url = URL(string: s) else { throw AccountError.badReply }
    return url
  }

  /// Finishes a link with the callback's one-time ticket and the verifier whose SHA-256 started it.
  public func completeLink(provider: String, ticket: String, verifier: String, token: String) async throws {
    _ = try await api.call("POST", "/api/v1/plugs/\(Self.segment(provider))/link/complete", token: token, body: ["ticket": .string(ticket), "verifier": .string(verifier)])
  }

  /// Unlinks a maker: its plugs are no longer listed. Plug records on tanks stay.
  public func unlink(provider: String, token: String) async throws {
    _ = try await api.call("DELETE", "/api/v1/plugs/\(Self.segment(provider))/link", token: token)
  }

  private static func plug(_ v: JSON) throws -> LivePlug {
    guard let p = v.object, let provider = p["provider"]?.string, let id = p["id"]?.string, let name = p["name"]?.string,
          case .bool(let online)? = p["online"], let outlets = p["outlets"]?.array else { throw AccountError.badReply }
    return LivePlug(provider: provider, id: id, name: name, online: online, outlets: try outlets.map { o in
      guard let o = o.object, let code = o["code"]?.string else { throw AccountError.badReply }
      let on: Bool? = switch o["on"] {
      case .bool(let b)?: b
      case .null?: nil
      default: throw AccountError.badReply
      }
      return LiveOutlet(code: code, name: o["name"]?.string, on: on)
    })
  }

  /// A path segment: everything but the unreserved characters percent-encoded (a device id or code with a slash in it
  /// stays one segment; the server decodes each).
  static func segment(_ s: String) -> String {
    s.addingPercentEncoding(withAllowedCharacters: unreserved)!
  }
  private static let unreserved = CharacterSet(charactersIn: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~")
}
