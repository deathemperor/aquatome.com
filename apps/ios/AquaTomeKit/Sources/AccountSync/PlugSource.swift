import Foundation

/// Where the reader's plugs come from: aquatome.com's server today (`ServerPlugs`), the stand-in in tests and the
/// simulator (`FakePlugs.Source`); the phone calling a maker's cloud itself could be another. `PlugBoard`, the app's
/// screens and the plug records on tanks depend only on this, never on which one is used.
///
/// A source answers as protocols/plugs.openapi.json says, whatever it calls underneath: refusals are `AccountError`s with
/// the contract's codes (`offline` for a plug that is offline, `maker_error` when the maker's cloud failed and the
/// outlet may have switched, …), `AccountError.offline` without a network, `.signedOut` when its credentials no longer work.
public protocol PlugSource: Sendable {
  /// Whose plugs these are (an account's id): answers from a source with another owner are dropped. Never shown.
  var owner: String { get }
  /// The makers with their link state, and the linked plugs as they are now. Read when the reader opens or refreshes a
  /// screen, never on a timer.
  func list() async throws -> PlugList
  /// Sets one outlet once (never toggles, never retried), then reads it back: what the plug then reports, and whether
  /// that is the state asked for.
  func set(provider: String, device: String, outlet code: String, on: Bool) async throws -> Switched
}

/// The plugs of a signed-in account, through aquatome.com's server (`PlugsClient`).
public struct ServerPlugs: PlugSource {
  let client: PlugsClient
  let token: String
  public let owner: String

  /// `token`: the account's bearer token; `account`: its id.
  public init(client: PlugsClient, token: String, account: String) {
    self.client = client
    self.token = token
    owner = account
  }

  public func list() async throws -> PlugList { try await client.list(token: token) }

  public func set(provider: String, device: String, outlet code: String, on: Bool) async throws -> Switched {
    try await client.set(provider: provider, device: device, outlet: code, on: on, token: token)
  }
}
