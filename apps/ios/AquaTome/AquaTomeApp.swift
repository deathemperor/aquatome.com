import AccountSync
import Handbook
import SwiftUI
#if DEBUG
import Tanks
#endif
import Telemetry
import WebKit

@main
struct AquaTomeApp: App {
  @State private var lights: LightsModel
  @State private var handbook: HandbookModel
  @State private var tanks: TanksModel
  @State private var account: AccountModel
  @State private var plugs: PlugsModel
  @State private var master: MasterModel
  @State private var telemetry: TelemetryModel
  /// Whether the chat is on (its entries), and the conversation kept.
  @State private var chat = ChatStore()
  /// The Love Ecology light's card's sends (LoveEcologyCard), here above the tabs a language picked draws again (`.id`):
  /// as the card's own, drawn again with them, a new card knew nothing of the send on air or what it had sent (the old
  /// one still ended it at its time, Codex, 21 Nov). Made in `init`, after the tests' reset: made before it, it kept the
  /// last test's record (Codex, 21 Nov).
  @State private var loveEcology: LoveEcologyModel
  @State private var tab = Tab.handbook
  /// v2's tab in front (V2Root), kept here so a language picked while the app runs leaves it in front.
  @State private var v2Tab = V2Tab.today
  /// The language shown (AppLanguageNow): picked in the Tài khoản sheet, at once.
  @State private var language = AppLanguageNow.shared
  @State private var tanksPath = NavigationPath()
  @State private var handbookPath = NavigationPath()
  /// The profile button's sheet (AccountView), open.
  @State private var showingAccount = false
  /// v2 (V2Root), or the old look where the reader turned it on in the Tài khoản sheet (V2Switch).
  @AppStorage(V2Switch.key) private var v2 = V2Switch.byDefault
  /// "Giao diện", set in the sheet (AppearanceRow): the phone's, or light or dark.
  @AppStorage(Appearance.key) private var appearance = Appearance.system
  /// A link from outside the app waiting for the handbook's index, to know the pages the app has (AppLink).
  @State private var opening: AppLink?
  @Environment(\.scenePhase) private var phase
  /// The owner's daily report notifications: APNs' token, and a tap on one.
  @UIApplicationDelegateAdaptor(OwnerNotifications.self) private var notifications

  enum Tab {
    case tanks, handbook, lights
    var screen: Screen {
      switch self {
      case .tanks: .tanks
      case .handbook: .handbook
      case .lights: .lights
      }
    }
  }

  init() {
    #if DEBUG
    // UI tests start from a clean phone (no schedule or tank kept from an earlier run), its web views too: a page keeps
    // the tanks it was handed and sends them back to the app (PageBridge), which would bring an earlier test's tanks in.
    if ProcessInfo.processInfo.arguments.contains("-reset-defaults"), let id = Bundle.main.bundleIdentifier {
      UserDefaults.standard.removePersistentDomain(forName: id)
      WKWebsiteDataStore.default().removeData(ofTypes: WKWebsiteDataStore.allWebsiteDataTypes(), modifiedSince: .distantPast) {}
      try? FileManager.default.removeItem(at: TelemetryModel.file)
      try? FileManager.default.removeItem(at: ChatModel.file)
    }
    TanksModel.prepareForTests(ProcessInfo.processInfo.arguments)
    // `-drop-kept-account`: the account kept on the phone is gone (unreadable after an update) while its token stays.
    if ProcessInfo.processInfo.arguments.contains("-drop-kept-account") { UserDefaults.standard.removeObject(forKey: "account.user") }
    // The UI flows (`-no-animations`): after each tap or swipe XCUITest waits for the app to be idle, UIKit's animations
    // ended (a push, a sheet, an alert, the tab bar), up to about 2 s a step on a busy Mac. SwiftUI's own animations
    // turned off too shortened none of those waits, so they stay. Never in the performance tests: they measure the app
    // as a reader sees it.
    if ProcessInfo.processInfo.arguments.contains("-no-animations") { UIView.setAnimationsEnabled(false) }
    #endif
    // The phone's language, taken while the app has none of its own (after the tests' reset): what "Theo máy" gives
    // once it has, though the sheet was never opened (Language.swift).
    _ = AppLanguage.phone
    // Read after the tests' reset above (the handbook keeps the pages read).
    let handbook = HandbookModel()
    _handbook = State(initialValue: handbook)
    let tanks = TanksModel()
    _tanks = State(initialValue: tanks)
    let lights = LightsModel(radio: AquaTomeApp.radio(), tanks: tanks)
    _lights = State(initialValue: lights)
    _loveEcology = State(initialValue: LoveEcologyModel())
    let (account, wanted) = AquaTomeApp.server(tanks)
    _account = State(initialValue: account)
    // What a save puts on a tank without a page, that no page has, is sent as wanted: asked once the index is read (at
    // launch, and after a language picked, whose first read can take the network's time; Fable, Codex, 21 Nov).
    tanks.wanted = wanted
    tanks.hasPage = { e in
      await handbook.settled()
      return handbook.page(for: e) != nil
    }
    let plugs = AquaTomeApp.plugs()
    _plugs = State(initialValue: plugs)
    let master = MasterModel(switcher: Switcher(tanks: tanks, plugs: plugs))
    // The master button is the owner's: a press stops sending once the owner signs out (MasterCard shows it to them alone).
    master.owner = { account.user == nil ? false : account.owner.isOwner }
    _master = State(initialValue: master)
    // Each records where it knows how an action went.
    let telemetry = TelemetryModel(lang: handbook.lang)
    _telemetry = State(initialValue: telemetry)
    handbook.telemetry = telemetry.telemetry
    tanks.telemetry = telemetry.telemetry
    lights.telemetry = telemetry.telemetry
    plugs.telemetry = telemetry.telemetry
  }

  var body: some Scene {
    WindowGroup {
      let tabs = Group {
        // v2, unless the reader went back to the old look (V2Switch): the same models and links (V2Root). iOS 17 has
        // the old look alone.
        if v2, #available(iOS 18, *) {
          V2Root(tab: $tab, handbookPath: $handbookPath, tanksPath: $tanksPath, selection: $v2Tab, lang: language.code)
        } else {
          TabView(selection: $tab) {
            HandbookView(path: $handbookPath)
              .tabItem { Label("Tìm", systemImage: "magnifyingglass") }
              .tag(Tab.handbook)
            TanksView(path: $tanksPath)
              .tabItem { Label("Bể của tôi", systemImage: "fish") }
              .tag(Tab.tanks)
            LightsView()
              .tabItem { Label("Đèn", systemImage: "lightbulb") }
              .tag(Tab.lights)
          }
        }
      }
      // A language picked in the Tài khoản sheet: every tab drawn again in it, at its first screen (`speak`), as opening
      // the app in it would. Here, under the sheet, which stays open, and over nothing that runs once a launch.
      .id(language.code)
      // The account and the app's settings: a sheet from the profile button on every tab (ProfileButton), as the App
      // Store's is, not a tab of its own.
      .sheet(isPresented: $showingAccount, onDismiss: openPendingTankReminder) { AccountView() }
      // The tab bar stays whole and where it is on every screen, as the App Store's does, with iOS's own glass and the soft
      // fade of what scrolls under it (the owner, 7 Nov).
      .tabBarNeverMinimizes()
      .titleOverWhatScrolls()
      #if DEBUG
      // Whatever tab or page is showing, for the video tests: the pages' players still alive; and for the lamp's: its
      // broadcasts started and stopped.
      .background {
        PlayerCount()
        LampCount()
      }
      #endif
      // The owner's report button, and its offer after a screenshot (OwnerReport): the owner's account alone. Inside the
      // environment below, which it reads the account from.
      .ownerReports { OwnerReportHere.place(tab: tab.screen.rawValue, lang: handbook.lang) }
      .environment(lights)
      .environment(handbook)
      .environment(tanks)
      .environment(account)
      .environment(plugs)
      .environment(master)
      .environment(loveEcology)
      .environment(telemetry)
      .environment(chat)
      .environment(language)
      // SwiftUI's own words (Text keys, titles, buttons, tabs, alerts), dates and numbers in the app's language
      // (Locale.app), and in another at once.
      .environment(\.locale, language.locale)
      .environment(\.speak) { speak($0) }
      // The site's pages the app has as its own tabs (the handbook's Chihiros tool, a page's "Xem trong Bể của tôi →").
      .environment(\.openScreen) { open($0) }
      // A link for the browser (About, Privacy, "Mở trong trình duyệt"…): our copies' to the site go marked (OwnCopy).
      .environment(\.openURL, OpenURLAction { .systemAction(OwnCopy.marked($0, site: handbook.site)) })

      let tabsWithAccountEvents = tabs
      // A link from a web page (the site's "Mở trong ứng dụng"): the site's page it names, as a link in a page opens.
      // Opening the app, before the index is read, it waits for it.
      .onOpenURL { url in
        // Anything else is ignored, and leaves a link waiting as it is.
        guard let link = AppLink.of(url, site: handbook.site) else { return }
        opening = link
        if handbook.status != .loading { openLink() }
      }
      .onChange(of: handbook.status) { if handbook.status != .loading { openLink() } }
      // Signed in: a change to the tanks goes to the account a moment later; coming to the front, the account's come back.
      .onChange(of: tanks.store) {
        account.changed()
        tanks.refreshReminders()
      }
      // Signed out or in: what the master button was still to send doesn't go (MasterModel.accountChanged).
      .onChange(of: account.user?.id) { master.accountChanged() }
      // The owner known (at each launch, once the account answers): an end due goes then.
      .onChange(of: account.owner.isOwner) { master.tick() }
      .onChange(of: phase, initial: true) {
        // The latest chat's answer stops in the background, and is asked for again on return (ChatStore).
        if phase == .background { chat.inFront(false) }
        guard phase == .active else { return }
        chat.inFront(true)
        tanks.refreshReminders()
        Task { await account.refresh() }
        // The index again if this run's is old (HandbookModel.staleAfter): what's new and the day's card come with it.
        Task { await handbook.cameToFront() }
        // Whether the chat is on: its entries show only then.
        Task { await chat.refresh(account: account, site: handbook.site) }
      }
      // After the first screen: iOS's reports, and sending every 30 s once the site (its index read fresh this launch)
      // and the reader allow it.
      .task { await telemetry.start() }
      .onChange(of: handbook.siteTelemetry, initial: true) { if let on = handbook.siteTelemetry { telemetry.siteAllows(on) } }
      .onChange(of: tab, initial: true) { telemetry.telemetry.record(.view(tab.screen)) }
      // Whether the account signed in is the owner's (the dashboard's row, OwnerEntry), when it changes and after each sync
      // (which also says the phone is online again); the owner's, this phone's token for the daily report, if it's wanted
      // and not sent with this session yet. Whichever tab is open: the notifications don't wait for the Tanks tab.
      .task(id: "\(account.user?.id ?? "")|\(account.syncs)") {
        // Not before the server has answered or an account kept on the phone shows: no account yet isn't signed out
        // (which forgets an account that isn't the owner's, so it would ask again each launch).
        guard account.state != .unknown else { return }
        await account.owner.check()
        await account.push.send()
      }

      tabsWithAccountEvents
      .onChange(of: tanks.reminderToOpen, initial: true) {
        openPendingTankReminder()
      }
      // The owner's notifications turned on here: this launch's token, sent once the owner is known (OwnerPush).
      .task {
        notifications.received = { token in Task { await account.push.received(token) } }
        notifications.openReminder = { tank, id in
          tanks.care.openFromNotification(tankID: tank, reminderID: id)
        }
        #if DEBUG
        if ProcessInfo.processInfo.arguments.contains("-open-tank-reminder-at-launch"),
           let reminder = tanks.care.items.first(where: { $0.kind == .trim }) {
          notifications.openReminder?(reminder.tankID, reminder.id)
        }
        #endif
        await OwnerNotifications.register(account.push)
        #if DEBUG
        await runReminderTestGate()
        #endif
      }
      // Whatever tab is showing: a light left on a test colour goes back to its schedule (LightsModel.leave).
      .onChange(of: phase) {
        if phase == .background { lights.leave(); telemetry.leave(); master.wentAway() } else if phase == .active { lights.returned(); master.cameBack() }
        // At launch the window may come after the first apply below.
        if phase == .active { applyAppearance() }
      }
      // "Giao diện", app-wide at once; the page shots' dark run (PageShotsFlowTests) over it: the runner's own appearance
      // setting doesn't reach the app.
      .onChange(of: appearance, initial: true) { applyAppearance() }
      // The old look and back: v2 opens on Hôm nay (or the tab the old look had in front, V2Root.follow), as it always has.
      .onChange(of: v2) { _, on in if !on { v2Tab = .today } }
      .appIconsForTests()
      #if DEBUG
      .background {
        // What the stand-in Worker received, and whether the queue's file is on the phone, for the UI tests to read
        // (debug builds only).
        VStack {
          Text(verbatim: telemetry.received.isEmpty ? "none" : telemetry.received.joined(separator: " | ")).accessibilityIdentifier("telemetry-received")
          Text(verbatim: telemetry.queueKept ? "kept" : "none").accessibilityIdentifier("telemetry-queue")
          if tanks.care.testsPermission {
            Text(verbatim: String(tanks.care.permissionRequests)).accessibilityIdentifier("tank-reminder-permission")
          }
          AppearanceProbe(id: "appearance-app")
        }
        .font(.system(size: 1)).opacity(0.01)
      }
      #endif
    }
  }

  private func applyAppearance() {
    Appearance.apply(Self.testScheme ?? appearance.scheme)
  }

  /// UI tests: `-dark`, the app dark whatever the phone is set to.
  private static var testScheme: ColorScheme? {
    #if DEBUG
    ProcessInfo.processInfo.arguments.contains("-dark") ? .dark : nil
    #else
    nil
    #endif
  }

  /// A language picked in the Tài khoản sheet, shown at once, as opening the app in it would but without closing it: every
  /// tab back at its first screen (the one in front stays in front, and the sheet stays open), the notices on screen gone,
  /// the handbook's index in it read; the lights' connections, the plugs and the account as they were.
  private func speak(_ to: SiteLanguage) {
    guard to != language.site else { return }
    // Before the tabs are drawn again: a page left on a stack would open once more, onto the new language's pages read.
    handbookPath = NavigationPath()
    tanksPath = NavigationPath()
    // Đèn's stack is the lights' own, above the redraw: Week Aqua's screen closes too (Codex, 21 Nov). Its connection and
    // a write going on stay: they're the model's, not the screen's.
    lights.weekAqua.path = []
    // Sentences finished in the old language, what they told done: gone. A warning (a schedule the light didn't read
    // back, a write cut short), a notice with a button (the undo of the schedule just written, connect again), and one of
    // what the light is doing now while it still is (a trial colour, today's colour until a time) stay in their words: the
    // button is the only way to it, and the state is still so (Fable, Codex, 21 Nov).
    if let n = lights.notice, !n.isError, n.action == nil, !lights.noticeStillSo { lights.notice = nil }
    if lights.weekAqua.notice?.isError == false { lights.weekAqua.notice = nil }
    account.clearMessage()
    // What was recorded in the old language goes with it, first.
    telemetry.speaks(to.code)
    handbook.speak(to.code)
    language.use(to)
    tanks.refreshReminders()
    // After the words: the press's end notification, waiting, in them.
    Task { await master.speaks() }
  }

  /// One of the app's own screens: its tab, and the tank the link names if it's one of the reader's.
  #if DEBUG
  private func runReminderTestGate() async {
    let args = ProcessInfo.processInfo.arguments
    let deadline = args.contains("-start-overdue-reminder-on-gate")
    guard deadline || args.contains("-open-tank-reminder-on-gate"),
          let i = args.firstIndex(of: "-test-gates"), args.indices.contains(i + 1) else { return }
    let directory = URL(fileURLWithPath: args[i + 1])
    do {
      try await TestGate.wait("tank-reminder-arrived", or: .seconds(0))
      if deadline, let tank = tanks.tanks.first {
        var reminder = TankReminder(tankID: tank.id, due: .now.addingTimeInterval(12))
        reminder.notify = args.contains("-tank-notices")
        try tanks.care.save(reminder, tanks: tanks.tanks)
      } else if let reminder = tanks.care.items.first(where: { $0.kind == .trim }) {
        notifications.openReminder?(reminder.tankID, reminder.id)
        if args.contains("-delete-notified-tank-on-gate") {
          try Data().write(to: directory.appending(path: "tank-reminder-received"))
          try await TestGate.wait("tank-reminder-delete-target", or: .seconds(0))
          try tanks.testSyncDeleting(reminder.tankID)
          try Data().write(to: directory.appending(path: "tank-reminder-target-deleted"))
          return
        }
      } else { return }
      try Data().write(to: directory.appending(path: "tank-reminder-received"))
    } catch { /* An interrupted test does not leave its gate running. */ }
  }
  #endif

  private func openPendingTankReminder() {
    guard let target = tanks.reminderToOpen else { return }
    if showingAccount {
      guard tanks.tanks.contains(where: { $0.id == target.tankID }),
            tanks.care.items.contains(where: { $0.id == target.id && $0.tankID == target.tankID }) else { return }
      // Leave the reminder pending until Tài khoản has finished dismissing.
      showingAccount = false
    } else if let tank = tanks.care.routeNotification(in: tanks.tanks) {
      open(.tanks(tank))
    }
  }

  private func open(_ screen: AppScreen) {
    // Any screen but the sheet itself opens under it: the sheet goes first.
    if screen != .account { showingAccount = false }
    switch screen {
    case .lights: tab = .lights
    case .account: showingAccount = true
    case .kept:
      // From the Tài khoản sheet (closed above): the shelf on the Tìm tab, where its pages open.
      var path = NavigationPath()
      path.append(Browse.kept)
      handbookPath = path
      tab = .handbook
    case .fishId:
      // A tool of the handbook's: on the Tìm tab, where the pages its guesses lead to open too.
      tab = .handbook
      handbookPath.append(FishIdRoute())
    case .tanks(let id):
      var path = NavigationPath()
      if let id, tanks.tanks.contains(where: { $0.id == id }) { path.append(id) }
      tanksPath = path
      tab = .tanks
    case .page(let path):
      // A page the app draws linking to another: pushed on the tab it's in.
      guard let item = handbook.item(at: path) else { return }
      push(item)
    case .group(let group):
      // A group named in a page's text: its shelf, pushed on the tab the page is in.
      push(Browse.fish(group))
    case .tankVolume(let query):
      push(VolumeTool(query: query))
    case .tankMates(let query):
      push(TankMatesTool(query: query))
    case .search(let words):
      // Tìm's home, its search field holding the words.
      tab = .handbook
      handbookPath = NavigationPath()
      handbook.query = words
      handbook.searchAsked += 1
    }
  }

  /// A screen pushed on the tab in front: the tanks tab, else the Tìm tab.
  private func push(_ value: some Hashable) {
    if tab == .tanks { tanksPath.append(value) } else { tab = .handbook; handbookPath.append(value) }
  }

  /// The link from outside waiting, if any: the home's top, with no search; a shop outside, as a page's link opens it;
  /// else the page on the Tìm tab, as its own screen (a tool's on its tab: AppScreen) or its web page.
  private func openLink() {
    guard let link = opening else { return }
    opening = nil
    // Opened from a page in the browser while the Tài khoản sheet was up (its about links): the page, not the sheet.
    showingAccount = false
    switch link {
    case .home:
      tab = .handbook
      handbookPath = NavigationPath()
      handbook.query = ""
    case .page(let url):
      if ShopLink.is(url, site: handbook.site) {
        Task { await OwnCopy.open(url, site: handbook.site) }
        return
      }
      tab = .handbook
      if let screen = AppScreen.of(url, site: handbook.site, lang: handbook.lang, listed: { handbook.item(at: $0) != nil },
                                   group: { !handbook.shelves.fish(group: $0, handbook.labels).isEmpty }) {
        open(screen)
      } else {
        handbookPath.append(SitePage(url: url))
      }
    }
  }

  /// aquatome.com's accounts, and where readers' demand for pages goes (Wanted). A debug build on the simulator (every UI
  /// and performance test) never reaches it: it gets one stand-in server in the app for both (accounts off unless
  /// `-fake-accounts on`), a stand-in Apple sheet, Google page and Turnstile check, as it gets a fake light; `-real-accounts` to try
  /// the real server from the simulator.
  @MainActor
  private static func server(_ tanks: TanksModel) -> (AccountModel, Wanted) {
    #if DEBUG && targetEnvironment(simulator)
    let args = ProcessInfo.processInfo.arguments
    if !args.contains("-real-accounts") {
      let fake = FakeServer(args)
      let send: Send = { try await fake.send($0) }
      return (AccountModel(tanks: tanks, api: AccountsClient(send: send), apple: FakeAppleSignIn(), google: FakeGoogleSignIn(args), passkey: FakePasskeySignIn(), keychain: TokenStore(inDefaults: true), fakeChecks: true,
                           streams: { r in try await fake.stream(r) }),
              Wanted(send: send, ours: { OwnCopy.isOurs }))
    }
    #endif
    return (AccountModel(tanks: tanks), Wanted(ours: { OwnCopy.isOurs }))
  }

  /// The reader's Tuya plugs, with their own project's keys. A debug build on the simulator (every UI test) never
  /// reaches Tuya: it gets a stand-in cloud, as it gets a fake light; `-real-tuya` to try Tuya from the simulator.
  @MainActor
  private static func plugs() -> PlugsModel {
    #if DEBUG && targetEnvironment(simulator)
    let args = ProcessInfo.processInfo.arguments
    if !args.contains("-real-tuya") { return PlugsModel.forSimulator(args) }
    #endif
    return PlugsModel()
  }

  /// Bluetooth on a device; the simulator has none, so a debug build there (every UI test) gets a fake light.
  @MainActor
  private static func radio() -> Radio {
    #if DEBUG && targetEnvironment(simulator)
    FakeRadio()
    #else
    BluetoothRadio()
    #endif
  }
}

private extension View {
  @ViewBuilder func tabBarNeverMinimizes() -> some View {
    if #available(iOS 26.0, *) { tabBarMinimizeBehavior(.never) } else { self }
  }

  /// What scrolls under a screen's title is cut off there. iOS's soft edge leaves it readable behind the clock and title,
  /// the larger the text the more so (8 Nov). The bottom stays soft, under the tab bar.
  @ViewBuilder func titleOverWhatScrolls() -> some View {
    if #available(iOS 26.0, *) { scrollEdgeEffectStyle(.hard, for: .top) } else { self }
  }
}

extension Locale {
  /// The app's: its words' language as shown now (AppLanguageNow), with the phone's own locale when that's in the same
  /// language. A phone in a language the app doesn't have (English) shows the app's words in Vietnamese, but once the app
  /// had Malay, iOS made `Locale.current` Malay's (ms_US, 8 Nov), and dates and decimals followed it. Read each time: a
  /// language picked while the app runs changes it.
  static var app: Locale { AppLanguageNow.locale }
}

extension LocalizedStringResource {
  /// Looked up in the app's language (Locale.app). A resource looks its words up in its own locale, `Locale.current`, so on
  /// a phone in a language the app doesn't have, Đèn's presets read in Malay (8 Nov).
  var inApp: LocalizedStringResource {
    var r = self
    r.locale = .app
    return r
  }
}

extension EnvironmentValues {
  /// Opens one of the app's own screens in place of the site's page for it (AppScreen).
  @Entry var openScreen: (AppScreen) -> Void = { _ in }
}
