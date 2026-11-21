import AccountSync
import Handbook
import Foundation
import Handbook
import Observation
import Tanks

/// Signing in to aquatome.com (Apple, Google, a code sent by email, or a passkey), adding a passkey, and syncing "Bể của tôi" with
/// the account (protocols/accounts.openapi.json), as the
/// site's page does: right after signing in (the whole store, so tanks made before join the account), when the app
/// comes to the front, a moment after each change, and on "Đồng bộ ngay". Optional: signed out, tanks stay on the phone.
@Observable
@MainActor
final class AccountModel {
  enum State: Equatable {
    /// No answer from the server yet: before its first, or with no network then (`unreached`). A session kept on this
    /// phone starts `signedIn` instead, as the account was last seen.
    case unknown
    /// Accounts are off on the server.
    case off
    case signedOut
    case signedIn(AccountUser)
  }

  /// Why the last sync didn't go through, for the sync row and the profile button's dot (none for no network: the
  /// changes wait on the phone).
  enum SyncFault: Equatable {
    /// No network, or aquatome.com not answering: "Thử lại".
    case offline
    /// The account's store is from a newer app: "Cập nhật ứng dụng".
    case newerStore
    /// Refused or failed, and why. `retry`: trying again may help (the server busy or failing), not when it can't (the
    /// account full, records it won't take).
    case failed(String, retry: Bool)
  }

  private(set) var state = State.unknown
  /// The last sync that went through on this phone, kept across launches while signed in.
  private(set) var syncedAt: Date?
  /// The tanks the account held at the last sync on this phone, by id, kept across launches while signed in.
  private(set) var heldTanks: Set<String> = []
  private(set) var syncFault: SyncFault?
  /// The ways the account signed in when its session ended (it expired, or was signed out elsewhere): their buttons come
  /// first, so the reader doesn't make a second account with another, until an account signs in. Kept across launches.
  private(set) var endedWays: [String]?
  /// The reader has opened the Tài khoản sheet since the session ended: no dot for it any more.
  private(set) var endedSeen = false
  /// The last thing to tell the reader, and whether it is a problem.
  private(set) var message: (text: String, bad: Bool)?
  /// Signing in, out, or deleting the account.
  private(set) var working = false
  /// From the tap on "Đăng xuất" (or the account's deletion going ahead) until the server has answered: the owner counts
  /// as signed out for whatever sends to their devices, the master button and the light's card (`AquaTomeApp`), so none
  /// of them sends in the moment before the sign-out is done (Codex, 20 Nov). Back to false if it fails: still signed in.
  private(set) var signingOut = false
  private(set) var syncing = false
  /// Syncs done since launch (the UI tests wait on it).
  private(set) var syncs = 0
  /// The server offers email sign-in (it can send mail and check Turnstile).
  private(set) var offersEmail = false
  private(set) var offersPasskey = false
  private(set) var offersGoogle = false
  /// An email sign-in waiting for its code: the address it was sent to.
  private(set) var codeSentTo: String?
  /// "Thêm passkey" long after signing in on this phone: the server wants a sign-in first, and one to this account adds
  /// the passkey.
  private(set) var signingInAgain = false
  /// The server couldn't be reached the last time it was asked who is signed in.
  private(set) var unreached = false

  // Not shown, so not observed.
  @ObservationIgnored private let tanks: TanksModel
  @ObservationIgnored private let api: AccountsClient
  @ObservationIgnored private let apple: AppleSignIn
  @ObservationIgnored private let google: GoogleSignIn
  @ObservationIgnored private let passkey: PasskeySignIn
  @ObservationIgnored private let keychain: TokenStore
  /// Requests whose answers stream (the chat's), on their own session.
  @ObservationIgnored private let streams: ServerEvents.Send
  /// The UI tests' stand-in for the Turnstile check (no web page, a new token each time).
  @ObservationIgnored let fakeChecks: Bool
  @ObservationIgnored private var token: String?
  /// The secret the emailed code works with: in memory only.
  @ObservationIgnored private var flow: String?
  /// Counts the email sign-ins started and closed: a code asked for by one closed since is dropped.
  @ObservationIgnored private var emailRun = 0
  @ObservationIgnored private var later: Task<Void, Never>?
  @ObservationIgnored private var again = false
  /// The store as the last sync left it: a change seen after that is the reader's, and is sent.
  @ObservationIgnored private var synced: TankStore?
  /// The owner's dashboard (Owner/): shown only to the owner's account, read with its session; a reply saying the
  /// session is over signs it out.
  @ObservationIgnored private(set) lazy var owner = OwnerAccess(send: api.send, session: { [unowned self] in
    user.flatMap { u in token.map { (u.id, $0) } }
  }, ended: { [unowned self] in sessionEnded() })
  /// The daily report's notifications on this phone, for the owner's account (OwnerNotifications).
  @ObservationIgnored private(set) lazy var push = OwnerPush(owner: owner, environment: Self.apns)
  /// The APNs a build's token is from: a debug build's (Xcode, development signing) the sandbox's; TestFlight's and the
  /// App Store's, production's.
  #if DEBUG
  static let apns = "sandbox"
  #else
  static let apns = "production"
  #endif

  init(tanks: TanksModel, api: AccountsClient = AccountsClient(), apple: AppleSignIn = SystemAppleSignIn(), google: GoogleSignIn = SystemGoogleSignIn(), passkey: PasskeySignIn = SystemPasskeySignIn(), keychain: TokenStore = TokenStore(), fakeChecks: Bool = false, streams: @escaping ServerEvents.Send = AccountModel.streamSession()) {
    self.tanks = tanks
    self.streams = streams
    self.api = api
    self.apple = apple
    self.google = google
    self.passkey = passkey
    self.keychain = keychain
    self.fakeChecks = fakeChecks
    // The Keychain outlives the app: a reinstall starts signed out, as a first install does.
    if !UserDefaults.standard.bool(forKey: "account.installed") {
      keychain.delete()
      UserDefaults.standard.set(true, forKey: "account.installed")
    }
    token = keychain.read()
    // Signed in on this phone: shown as last seen until the server answers, so with no network too.
    if token != nil, let kept = UserDefaults.standard.data(forKey: Self.keptUser),
      let u = try? JSONDecoder().decode(AccountUser.self, from: kept) {
      state = .signedIn(u)
      syncedAt = UserDefaults.standard.object(forKey: Self.keptSyncedAt) as? Date
      heldTanks = Set(UserDefaults.standard.stringArray(forKey: Self.keptHeldTanks) ?? [])
    }
    endedWays = UserDefaults.standard.stringArray(forKey: Self.keptEnded)
    endedSeen = UserDefaults.standard.bool(forKey: Self.keptEndedSeen)
  }

  /// The account as last seen signed in on this phone (its id and ways to sign in; nothing secret).
  private static let keptUser = "account.user"
  private static let keptSyncedAt = "account.syncedAt"
  private static let keptHeldTanks = "account.heldTanks"
  private static let keptEnded = "account.endedWays"
  private static let keptEndedSeen = "account.endedSeen"

  /// Something the reader should see: a sync that failed (not for want of a network), or a session that ended and
  /// hasn't been seen in the sheet. The profile button's dot.
  var fault: Bool {
    if let f = syncFault, f != .offline { return true }
    return endedWays != nil && !endedSeen
  }

  /// The Tài khoản sheet is open: an ended session is seen.
  func sheetOpened() {
    guard endedWays != nil, !endedSeen else { return }
    endedSeen = true
    UserDefaults.standard.set(true, forKey: Self.keptEndedSeen)
  }

  /// A store on the phone this app can't keep whole (newer, unreadable) isn't sent or replaced.
  var canSync: Bool { tanks.problem == nil || tanks.problem == .saveFailed }
  var user: AccountUser? { if case .signedIn(let u) = state { u } else { nil } }
  var signsInWithApple: Bool { user?.methods.contains { $0.kind == "apple" } ?? false }
  var hasPasskey: Bool { user?.methods.contains { $0.kind == "passkey" } ?? false }
  /// The ways the account signs in, as the account section lists them ("Apple và passkey").
  var ways: String { Self.names(user?.methods.map(\.kind) ?? []) }

  /// Ways to sign in by their kinds, named and listed ("Apple và passkey").
  static func names(_ kinds: [String]) -> String {
    let names = ["apple": "Apple", "google": "Google", "email": "email", "passkey": "passkey"]
    var list: [String] = []
    for k in kinds { let w = names[k] ?? k; if !list.contains(w) { list.append(w) } }
    return list.formatted(.list(type: .and, width: .narrow).locale(.app))
  }

  /// Sends one of the reader's own posts to a page (a comment, a photo: protocols/talk.openapi.json) as this account,
  /// `make` given the session's token: its status and body, or nil signed out or offline. A session the site says is over
  /// is looked up again, so the reader is asked to sign in.
  func post(_ make: (String) -> URLRequest) async -> (Data, Int)? { try? await send(make) }

  /// As `post`, with what stopped the request when it went nowhere (URLSession's error: no network, or no answer in
  /// the request's time).
  func send(_ make: (String) -> URLRequest) async throws -> (Data, Int)? {
    guard let token else { return nil }
    let (data, res) = try await api.send(make(token))
    if res.statusCode == 401 { await refresh() }
    return (data, res.statusCode)
  }

  /// Sends a reader's report of another's comment or photo (protocols/talk.openapi.json): `make` given the session's
  /// token when signed in (the account's own day's limit), else nil (as the site's page sends it). Its status and body,
  /// or nil offline.
  func report(_ make: (String?) -> URLRequest) async -> (Data, Int)? {
    let signedIn: String? = if case .signedIn = state { token } else { nil }
    guard let (data, res) = try? await api.send(make(signedIn)) else { return nil }
    if res.statusCode == 401 { await refresh() }
    return (data, res.statusCode)
  }

  /// Asks as this account for an answer that streams (the chat's), `make` given the session's token: the answer and its
  /// bytes as they come, or nil signed out. Throws what stopped it (no network).
  func stream(_ make: (String) -> URLRequest) async throws -> (response: HTTPURLResponse, bytes: AsyncThrowingStream<UInt8, any Error>)? {
    guard let token else { return nil }
    return try await streams(make(token))
  }

  /// A session for answers that stream: no cookies and no cache, as AccountsClient's, and a request's own time limit
  /// (the chat's 65 s between bytes), not that session's 20.
  nonisolated static func streamSession() -> ServerEvents.Send {
    let c = URLSessionConfiguration.ephemeral
    c.httpShouldSetCookies = false
    c.httpCookieAcceptPolicy = .never
    c.httpCookieStorage = nil
    c.urlCache = nil
    c.timeoutIntervalForRequest = 65
    return ServerEvents.urlSession(URLSession(configuration: c))
  }

  /// A request that needs no account (the fish-ID tool's state), through the same server: its status and body, or nil
  /// offline.
  func fetch(_ r: URLRequest) async -> (Data, Int)? {
    guard let (data, res) = try? await api.send(r) else { return nil }
    return (data, res.statusCode)
  }

  /// At launch, and when the app comes to the front: who is signed in, then a sync.
  func refresh() async {
    let asked = token
    do {
      let answer = try await api.session(token: asked)
      unreached = false
      // Signed in, out, or deleted meanwhile: the answer is about a session that has gone.
      guard token == asked, !working else { return }
      if case .on(let p, _, _) = answer { offersEmail = p.email; offersPasskey = p.passkey; offersGoogle = p.google }
      switch answer {
      case .off:
        state = .off
      case .on(_, _, let u?):
        signedIn(u)
        await pictureArrived(u)
        await sync()
      case .on(_, _, nil):
        // A token whose session ended elsewhere (signed out there, or the account deleted).
        if token != nil { ended() } else { forget() }
      }
    } catch is CancellationError {
      // The Tài khoản sheet closed before the answer (its task cancelled): nothing learned about the network.
    } catch AccountError.offline {
      // Offline: as it was, said so while nothing is known.
      unreached = true
      if user != nil { syncFault = .offline }
    } catch {
      // The server answered, but not with who is signed in (it failed, or its reply wasn't read): a fault, with "Thử lại".
      unreached = true
      if user != nil { syncFault = .failed(problem(error), retry: true) }
    }
  }

  func signInWithApple() async {
    guard !working else { return }
    working = true
    defer { working = false }
    message = nil
    do {
      let nonce = try await api.nonce()
      let a = try await apple.authorize(nonceHash: sha256Hex(nonce))
      try await took(api.signInWithApple(idToken: a.idToken, nonce: nonce, replacing: token))
    } catch is AppleSignInCancelled {
    } catch {
      say(problem(error), bad: true)
    }
  }

  /// Signs in with Google: its page in a browser sheet, then the code it sends back exchanged for an ID token. Declining
  /// on Google's page is closing it: nothing to say.
  func signInWithGoogle() async {
    guard !working else { return }
    working = true
    defer { working = false }
    message = nil
    do {
      let nonce = try await api.nonce()
      let g = GoogleOAuth(nonce: nonce)
      let code = try g.code(from: try await google.open(g.url))
      let idToken = try await g.idToken(code: code, send: google.send)
      try await took(api.signInWithGoogle(idToken: idToken, nonce: nonce, replacing: token))
    } catch is GoogleSignInCancelled, GoogleError.refused("access_denied") {
    } catch AccountError.refused("provider_off") {
      // Turned off on the server since the app asked: the button goes.
      offersGoogle = false
      say(String(localized: "Đăng nhập bằng Google đang tắt: đăng nhập cách khác.", bundle: .app), bad: true)
    } catch is GoogleError, AccountError.refused("bad_token"), AccountError.refused("bad_nonce") {
      // Another sign-in's answer, Google saying no, or a token or nonce the server won't take (one left 10 minutes).
      say(String(localized: "Google chưa xác nhận được: thử lại.", bundle: .app), bad: true)
    } catch {
      say(problem(error), bad: true)
    }
  }

  /// Signs in with a passkey added to the account on aquatome.com (iCloud Keychain brings it to this phone, or a phone
  /// nearby lends it).
  func signInWithPasskey() async {
    guard !working else { return }
    working = true
    defer { working = false }
    message = nil
    do {
      let a = try await passkey.assert(try await api.passkeyChallenge())
      try await took(api.signInWithPasskey(a, replacing: token))
    } catch is PasskeySignInCancelled {
    } catch {
      say(problem(error), bad: true)
    }
  }

  /// Signed in on this phone: the token kept, the whole store synced, then the passkey added when this was signing in
  /// again to its account for it. After the sync, so a sync doesn't clear what the add says; the sign-in buttons (and
  /// the email sheet on one of them) stay until the passkey is made.
  private func took(_ s: SignedIn) async throws {
    try keychain.save(s.token)
    let adding = signingInAgain && s.user.id == user?.id
    if !adding { signingInAgain = false }
    token = s.token
    signedIn(s.user)
    await pictureArrived(s.user)
    await sync(first: true)
    if adding { await register(s.token) }
  }

  /// "Thêm passkey": a passkey for the account signed in, made on this phone (kept in iCloud Keychain, so the reader's
  /// other Apple devices have it too).
  func addPasskey() async {
    guard let token, user != nil, !working else { return }
    working = true
    defer { working = false }
    message = nil
    await register(token)
  }

  /// "Hủy" while signing in again: no passkey.
  func cancelSigningInAgain() { signingInAgain = false }

  private func register(_ token: String) async {
    var again = false
    defer { signingInAgain = again }
    do {
      let p = try await passkey.register(try await api.newPasskeyChallenge(token: token))
      let u = try await api.addPasskey(p, token: token)
      // Signed out meanwhile (a sync told the session had ended): nothing to show.
      guard self.token == token else { return }
      signedIn(u)
      say(String(localized: "Đã thêm passkey. Lần sau bấm “Đăng nhập bằng passkey” rồi mở khóa bằng Face ID, vân tay hoặc mã PIN của máy.", bundle: .app))
    } catch AccountError.refused("reauth_needed") {
      again = true
    } catch is PasskeySignInCancelled {
    } catch is PasskeyExists {
      say(String(localized: "Máy này đã có passkey của tài khoản này.", bundle: .app))
    } catch AccountError.signedOut {
      ended()
    } catch AccountError.refused("bad_passkey") {
      say(String(localized: "Chưa thêm được passkey: thử lại.", bundle: .app), bad: true)
    } catch {
      say(problem(error), bad: true)
    }
  }

  /// The app's language as shown now, for the Turnstile check and the mail: one the site has.
  static var lang: String { AppLanguageNow.code }
  var turnstilePage: URL { api.turnstilePage(lang: Self.lang) }

  /// Emails a sign-in code, with a token from the Turnstile check (used either way). Whether it was sent; if not, the
  /// message says why.
  func sendCode(to email: String, turnstile: String) async -> Bool {
    guard !working else { return false }
    working = true
    defer { working = false }
    message = nil
    let address = email.trimmingCharacters(in: .whitespacesAndNewlines)
    let run = emailRun
    do {
      let f = try await api.emailStart(address, turnstile: turnstile, lang: Self.lang)
      // Closed ("Hủy") while it was on its way: the next opening starts from the address again.
      guard run == emailRun else { return false }
      flow = f
      codeSentTo = address
      return true
    } catch {
      if run == emailRun { say(problem(error), bad: true) }
      return false
    }
  }

  /// Signs in with the emailed code. Whether it did.
  func verify(code: String) async -> Bool {
    guard let flow, !working else { return false }
    working = true
    defer { working = false }
    message = nil
    do {
      let s = try await api.emailVerify(flow: flow, code: code, replacing: token)
      // The code step stays until the sheet closes (`emailClosed`), so the address form doesn't flash in its place.
      self.flow = nil
      try await took(s)
      return true
    } catch {
      say(problem(error), bad: true)
      return false
    }
  }

  /// Back to the address, for another code or another address.
  func cancelEmail() {
    emailRun += 1
    flow = nil
    codeSentTo = nil
    message = nil
  }

  /// The email sheet opened: what was said before is about something else.
  func emailOpened() {
    if user == nil { message = nil }
  }

  /// The email sheet closed. Not signed in ("Hủy"): its messages go with it. Signed in: what the first sync said stays.
  func emailClosed() {
    emailRun += 1
    flow = nil
    codeSentTo = nil
    if user == nil { message = nil }
  }

  /// Sends the phone's store and takes back the account's. One at a time: a change during a sync is sent after it.
  func sync(first: Bool = false) async {
    guard user != nil, let sent = token, canSync else { return }
    if syncing { again = true; return }
    syncing = true
    // A sync waiting to start isn't needed now (one that is running has left `later`).
    later?.cancel()
    later = nil
    let before = tanks.tanks.count
    do {
      let r = try await api.sync(tanks.store, token: sent)
      // Signed out, the account deleted, or someone else signed in while it was on its way: its answer is stale.
      guard token == sent else { throw CancellationError() }
      try tanks.commitSynced(r.applied(to: tanks.store))
      synced = tanks.store
      syncedAt = Date()
      UserDefaults.standard.set(syncedAt, forKey: Self.keptSyncedAt)
      heldTanks = Set(r.store.tanks.map(Tank.init(json:)).filter { !$0.isTombstone }.map(\.id))
      UserDefaults.standard.set(Array(heldTanks), forKey: Self.keptHeldTanks)
      syncs += 1
      let added = tanks.tanks.count - before
      syncFault = r.refused.isEmpty ? nil : .failed(String(localized: "\(r.refused.count) bản ghi không hợp lệ nên chưa vào tài khoản.", bundle: .app), retry: false)
      if first && added > 0 { say(String(localized: "Đã thêm \(added) bể từ tài khoản.", bundle: .app)) }
      else if message?.bad == true { message = nil }
    } catch _ where token != sent {
      // Stale, as above: nothing to say about a session that has gone.
    } catch AccountError.signedOut {
      ended()
    } catch AccountError.offline {
      syncFault = .offline
    } catch AccountError.newerStore {
      syncFault = .newerStore
    } catch is CancellationError {
    } catch {
      // The account full: deleting tanks, not trying again, gets it through.
      syncFault = .failed(problem(error), retry: error as? AccountError != .refused("too_many"))
    }
    syncing = false
    if again { again = false; await sync() }
  }

  /// Whether the account held `tank` at the last sync on this phone: signed in, and the tank neither added since nor
  /// refused by the server. A tank's chat ("Hỏi về bể này") can ask the server only about a tank it holds.
  func holds(_ tank: Tank) -> Bool { user != nil && heldTanks.contains(tank.id) }

  /// A change made on the phone: synced a moment later.
  func changed() {
    guard user != nil, tanks.store != synced else { return }
    later?.cancel()
    later = Task {
      try? await Task.sleep(for: .seconds(1.5))
      guard !Task.isCancelled else { return }
      // Running now: nothing may cancel it (a request in a cancelled task fails as cancelled).
      later = nil
      await sync()
    }
  }

  /// The account's fish picture (ProfilePictures) sent to the account, so the reader's other phones have it; the phone
  /// shows it at once (AccountPicture.key). One not sent (offline, or the server failed) is sent at the next refresh.
  func sendPicture(_ id: String?) async {
    guard let token, let u = user else { return }
    UserDefaults.standard.set(u.id, forKey: AccountPicture.unsent)
    do {
      let now = try await api.setPicture(id, token: token)
      guard self.token == token else { return }
      UserDefaults.standard.removeObject(forKey: AccountPicture.unsent)
      signedIn(now)
    } catch AccountError.signedOut {
      ended()
    } catch AccountError.refused("bad_picture") {
      // One of this app's set the server's hasn't (their sets differ): kept on this phone alone.
      UserDefaults.standard.removeObject(forKey: AccountPicture.unsent)
    } catch {}
  }

  /// The account's picture as the server has it, taken on this phone; this phone's own choice instead while it's still
  /// to be sent, which it then is.
  private func pictureArrived(_ u: AccountUser) async {
    let stored = UserDefaults.standard.string(forKey: AccountPicture.key) ?? ""
    if !UserDefaults.standard.bool(forKey: AccountPicture.carried) {
      UserDefaults.standard.set(true, forKey: AccountPicture.carried)
      if AccountPicture.chosen(stored, by: u) != nil { UserDefaults.standard.set(u.id, forKey: AccountPicture.unsent) }
    }
    if UserDefaults.standard.string(forKey: AccountPicture.unsent) == u.id {
      await sendPicture(AccountPicture.chosen(stored, by: u)?.id)
    } else {
      UserDefaults.standard.set(u.picture.flatMap { ProfilePicture.with(id: $0) }.map { AccountPicture.stored($0, by: u) } ?? "", forKey: AccountPicture.key)
    }
  }

  /// "Đăng xuất": from the tap, nothing more goes to the owner's devices (`signingOut`, set before anything waits). A
  /// command already on its way when it's tapped can't be recalled.
  func signOut() {
    guard let token, !working else { return }
    working = true
    signingOut = true
    Task { await signOut(token) }
  }

  private func signOut(_ token: String) async {
    defer {
      working = false
      signingOut = false
    }
    // While the session holds: the site stops sending the owner's notifications to this phone.
    await push.signingOut()
    do {
      try await api.signOut(token: token)
    } catch AccountError.signedOut {
    } catch {
      say(problem(error), bad: true)
      return
    }
    forget()
    say(String(localized: "Đã đăng xuất. Các bể vẫn còn trên máy này.", bundle: .app))
  }

  /// Deletes the account and the tanks in it; the phone's stay. An account that signs in with Apple is confirmed with
  /// Apple first, so its Apple sign-in is revoked too.
  func deleteAccount() async {
    guard let token, !working else { return }
    working = true
    defer {
      working = false
      signingOut = false
    }
    message = nil
    var code: String?
    if signsInWithApple {
      do {
        code = try await apple.authorize(nonceHash: nil).code
      } catch {
        say(String(localized: "Chưa xóa: cần đăng nhập lại bằng Apple để xác nhận.", bundle: .app), bad: true)
        return
      }
    }
    // Going ahead: as signed out from here (`signingOut`), as at "Đăng xuất".
    signingOut = true
    await push.signingOut()
    do {
      try await api.deleteAccount(token: token, appleCode: code)
      forget()
      say(String(localized: "Đã xóa tài khoản. Các bể vẫn còn trên máy này.", bundle: .app))
    } catch AccountError.signedOut {
      ended()
    } catch AccountError.refused("apple_reauth") {
      // Apple was added to the account elsewhere since: its step on the next press.
      if case .on(_, _, let u?) = try? await api.session(token: token) { signedIn(u) }
      say(problem(AccountError.refused("apple_reauth")), bad: true)
    } catch {
      say(problem(error), bad: true)
    }
  }

  /// Signed in as `u`, kept on the phone for a launch with no network.
  private func signedIn(_ u: AccountUser) {
    // Another account: the last one's tanks aren't this one's until its first sync says which are.
    if u.id != user?.id {
      heldTanks = []
      UserDefaults.standard.removeObject(forKey: Self.keptHeldTanks)
    }
    state = .signedIn(u)
    UserDefaults.standard.set(try? JSONEncoder().encode(u), forKey: Self.keptUser)
    endedWays = nil
    endedSeen = false
    for k in [Self.keptEnded, Self.keptEndedSeen] { UserDefaults.standard.removeObject(forKey: k) }
  }

  /// Another request with the token was told the session is over (401 `signed_out`): signed out, and said so, as a sync
  /// told the same is.
  func sessionEnded() { ended() }

  /// The session is over (it expired, or was signed out elsewhere): signed out, its ways to sign in kept to offer first.
  private func ended() {
    var kinds: [String] = []
    for k in user?.methods.map(\.kind) ?? endedWays ?? [] where !kinds.contains(k) { kinds.append(k) }
    forget()
    message = nil
    // No account known on the phone (its kept copy unreadable after an update, say): nothing to name, so plain signed
    // out, not a sentence with no way in it.
    guard !kinds.isEmpty else { return }
    endedWays = kinds
    endedSeen = false
    UserDefaults.standard.set(kinds, forKey: Self.keptEnded)
    UserDefaults.standard.set(false, forKey: Self.keptEndedSeen)
  }

  private func forget() {
    keychain.delete()
    UserDefaults.standard.removeObject(forKey: Self.keptUser)
    UserDefaults.standard.removeObject(forKey: AccountPicture.unsent)
    token = nil
    signingInAgain = false
    synced = nil
    syncedAt = nil
    heldTanks = []
    syncFault = nil
    UserDefaults.standard.removeObject(forKey: Self.keptSyncedAt)
    UserDefaults.standard.removeObject(forKey: Self.keptHeldTanks)
    later?.cancel()
    if state != .off { state = .signedOut }
  }

  private func say(_ text: String, bad: Bool = false) { message = (text, bad) }

  /// Another language picked (AquaTomeApp.speak): the line said in the old one goes, as what it told is done.
  func clearMessage() { message = nil }

  private func problem(_ e: Error) -> String {
    switch e as? AccountError {
    case .offline: String(localized: "Không có mạng: thử lại khi có mạng.", bundle: .app)
    case .newerStore: String(localized: "Tài khoản có dữ liệu từ bản ứng dụng mới hơn: cập nhật AquaTome để đồng bộ.", bundle: .app)
    case .refused("rate_limited"): String(localized: "Thử quá nhiều lần: đợi một lát rồi thử lại.", bundle: .app)
    case .refused("too_many"): String(localized: "Tài khoản đã đủ chỗ (200 bể, 400 đèn): xóa bớt rồi đồng bộ lại.", bundle: .app)
    case .refused("credential_in_use"): String(localized: "Cách đăng nhập này đã thuộc một tài khoản khác.", bundle: .app)
    case .refused("apple_other_account"): String(localized: "Đó là một Apple ID khác: đăng nhập bằng Apple ID của tài khoản này.", bundle: .app)
    case .refused("apple_revoke_failed"): String(localized: "Apple chưa xác nhận được: thử lại.", bundle: .app)
    case .refused("apple_reauth"): String(localized: "Chưa xóa: cần đăng nhập lại bằng Apple để xác nhận.", bundle: .app)
    case .refused("bad_email"): String(localized: "Địa chỉ email chưa đúng.", bundle: .app)
    case .refused("bad_passkey"): String(localized: "Passkey này không mở được tài khoản nào: đăng nhập cách khác.", bundle: .app)
    case .refused("bad_code"): String(localized: "Mã không đúng hoặc đã hết hạn: kiểm tra lại, hoặc gửi mã mới.", bundle: .app)
    case .refused("turnstile"): String(localized: "Không qua được kiểm tra chống spam, vui lòng thử lại.", bundle: .app)
    case .refused("mail_failed"): String(localized: "Chưa gửi được email: thử lại sau.", bundle: .app)
    default: String(localized: "Có lỗi, chưa làm được: thử lại.", bundle: .app)
    }
  }
}
