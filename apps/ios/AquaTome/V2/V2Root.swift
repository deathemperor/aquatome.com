import Handbook
import SwiftUI
import UIKit

/// The app's v2 (the App Store's approach: editorial cards that open into their pages, artwork-led shelves, colour drawn
/// from the photos): the app's look, unless the reader turns the old one on in the Tài khoản sheet (V2Switch).
/// It runs on the app's own models (AquaTomeApp's environment), so switching back and forth keeps the tanks, the
/// account and the pages kept and saved. Its tabs: Hôm nay; Khám phá, the handbook's shelves, where links from pages and
/// from outside the app open (v1's Tìm tab, `handbookPath`); Bể của tôi and Đèn, v1's own; and Tìm, the search tab
/// (v1's Tìm screen as it is, its search and its lists; a fish found there opens v1's page).
@available(iOS 18, *)
struct V2Root: View {
  /// v1's tab: the app's links set it (AquaTomeApp.open), and v2 follows; v2 sets it for the tabs both have.
  @Binding var tab: AquaTomeApp.Tab
  @Binding var handbookPath: NavigationPath
  @Binding var tanksPath: NavigationPath
  /// The tab in front: the app keeps it, so a language picked in the Tài khoản sheet, which draws the tabs again, leaves
  /// it in front.
  @Binding var selection: V2Tab
  /// The language the tabs were drawn in: they're drawn again in another (AquaTomeApp.speak).
  let lang: String
  @State private var todayPath = NavigationPath()
  @State private var searchPath = NavigationPath()
  @Environment(HandbookModel.self) private var handbook
  /// Where the first of v2's own screens (FullPage, a group's page) sits on `handbookPath`, which v1 shares, and on Hôm
  /// nay's: v1 has no screen for it, so switching back cuts the path there.
  @State private var ownFrom: Int?
  @State private var todayOwnFrom: Int?

  var body: some View {
    TabView(selection: $selection) {
      Tab("Hôm nay", systemImage: "sparkles", value: V2Tab.today) {
        TodayView(path: $todayPath)
          .environment(\.v2OpenFull) { item, at in
            if todayOwnFrom == nil { todayOwnFrom = todayPath.count }
            todayPath.append(FullPage(item: item, at: at))
          }
          .v2ClearUnderTabBar()
      }
      Tab("Khám phá", systemImage: "square.grid.2x2", value: V2Tab.browse) {
        BrowseHome(path: $handbookPath, front: selection == .browse)
          .environment(\.v2OpenFull) { item, at in
            if ownFrom == nil { ownFrom = handbookPath.count }
            handbookPath.append(FullPage(item: item, at: at))
          }
          // A group's page as it appears, if it's the path's last: pushed by a chip's own link, not through here. One
          // drawn again as the tab comes back after a link replaced the stack (the kept pages' row) isn't on it now.
          .environment(\.v2OwnScreen) { route in
            guard ownFrom == nil, !handbookPath.isEmpty else { return }
            var p = handbookPath
            p.removeLast()
            p.append(route)
            if p == handbookPath { ownFrom = handbookPath.count - 1 }
          }
          .v2ClearUnderTabBar()
      }
      // v1's screens: at the sizes that take the fade, one of a set height, as their ends have no room for one that grows.
      Tab("Bể của tôi", systemImage: "fish", value: V2Tab.tanks) {
        TanksView(path: $tanksPath).v2ClearUnderTabBar(on: Color(.systemGroupedBackground), fade: V2Fade.height)
      }
      Tab("Đèn", systemImage: "lightbulb", value: V2Tab.lights) { LightsView().v2ClearUnderTabBar(on: Color(.systemGroupedBackground), fade: 10) }
      Tab(value: V2Tab.search, role: .search) {
        HandbookView(path: $searchPath).v2StackLinks($searchPath)
          .environment(\.v2Pages, true)
          .environment(\.v2OpenFull) { item, at in searchPath.append(FullPage(item: item, at: at)) }
          .v2ClearUnderTabBar(on: Color(.systemGroupedBackground), fade: V2Fade.height)
      }
    }
    // A link opening a tab or a page (AquaTomeApp.open): its tab here. A page pushed on the handbook's stack shows on
    // Khám phá, whichever tab was in front; one on the tanks' stack, on Bể của tôi.
    .onChange(of: tab) { follow(tab) }
    // From another tab this stack changes only by a link (the kept pages' row replaces it, whatever its length).
    .onChange(of: handbookPath) { old, new in
      if !new.isEmpty { selection = .browse }
      // Popped to where v2's own began or below, or replaced by a link (the kept pages' row, from another tab, whatever its length): what was v2's own
      // isn't on the path now, where a group's page at its root would leave the same count.
      if let f = ownFrom, new.count <= f || !(Self.starts(new, with: old) || Self.starts(old, with: new)) { ownFrom = nil }
    }
    .onChange(of: todayPath.count) { if let f = todayOwnFrom, todayPath.count <= f { todayOwnFrom = nil } }
    .onChange(of: tanksPath) { if !tanksPath.isEmpty { selection = .tanks } }
    .onChange(of: selection) {
      switch selection {
      case .browse, .today, .search: if tab != .handbook { tab = .handbook }
      case .tanks: tab = .tanks
      case .lights: tab = .lights
      }
    }
    .onAppear { follow(tab) }
    // "Tìm trong cẩm nang" in a chat open on any of the stacks: the search tab at its top, holding the words.
    .onChange(of: handbook.searchAsked) {
      todayPath = NavigationPath()
      searchPath = NavigationPath()
      selection = .search
    }
    .ownerShowsTab("\(selection)")
    // Switched back to v1: its Tìm tab shows `handbookPath`, up to the first screen only v2 draws; with nothing open on
    // Khám phá, what Hôm nay had open, or else the search tab (which pushes only v1's own screens).
    .onDisappear {
      // Drawn again in another language: every stack starts at its first screen, none taken over.
      guard AppLanguageNow.shared.code == lang else { return }
      if let f = ownFrom, handbookPath.count > f { handbookPath.removeLast(handbookPath.count - f) }
      if let f = todayOwnFrom, todayPath.count > f { todayPath.removeLast(todayPath.count - f) }
      if handbookPath.isEmpty { handbookPath = todayPath.isEmpty ? searchPath : todayPath }
    }
    // The app's home from outside (`aquatome://`, the site's home): AquaTomeApp empties Khám phá's stack, which v2 can't
    // tell from no change; v2's home is Hôm nay, at its top.
    .onOpenURL { url in
      guard AppLink.of(url, site: handbook.site) == .home else { return }
      todayPath = NavigationPath()
      searchPath = NavigationPath()
      selection = .today
    }
  }

  /// Whether `path` begins with all of `start`: a push or a pop, where a link's replacement doesn't.
  private static func starts(_ path: NavigationPath, with start: NavigationPath) -> Bool {
    guard start.count <= path.count else { return false }
    var front = path
    front.removeLast(path.count - start.count)
    return front == start
  }

  private func follow(_ tab: AquaTomeApp.Tab) {
    switch tab {
    case .tanks: selection = .tanks
    case .lights: selection = .lights
    case .handbook: if selection == .tanks || selection == .lights { selection = .browse }
    }
  }
}

/// v2's tabs.
enum V2Tab: Hashable { case today, browse, tanks, lights, search }

/// v2 or the old look. v2 is the app's look for everyone (the owner, 2026-11-08), installs from before too: on unless
/// the reader turned it off by hand (a stored false), where it stays off. The Tài khoản sheet's switch offers the old
/// look back; iOS 17 has the old look alone, as v2 needs iOS 18. `-v2 NO` gives a launch the old look, `-v2 YES` v2.
enum V2Switch {
  /// The UserDefaults key, and its value where the reader never set it.
  static let key = "v2"
  static let byDefault = true
}

@available(iOS 18, *)
extension View {
  /// The pages, shelves and tools a v2 stack opens. A fish opens v2's page, the others v1's.
  func v2Destinations() -> some View { modifier(Destinations()) }

  /// Links in the pages of a v2 stack (a page's link to another, a group, a tool) push on that stack, not on Khám phá's;
  /// the app's own tabs (tanks, lights, the account) open as everywhere.
  func v2StackLinks(_ path: Binding<NavigationPath>) -> some View { modifier(StackLinks(path: path)) }
}

private extension View {
  /// `ground`: what the tab's pages stand on, if it isn't the screen's own (a grouped list's grey).
  /// `fade`: at the sizes that take the fade, a set height where a pinned footer of v1's ends just above the bar;
  /// otherwise it grows with the text.
  func v2ClearUnderTabBar(on ground: Color = .clear, fade: CGFloat? = nil) -> some View {
    modifier(ClearUnderTabBar(ground: ground, fade: fade))
  }
}

enum V2Fade {
  static let height: CGFloat = 24
  /// iOS stops growing a large title short of the largest text, so how far it takes to go up stops too.
  static let largeTitleAtMost: CGFloat = 72
}

extension View {
  /// A stack whose page may stand the tab on its colour: clear as it goes back to its first screen, which has none, not once
  /// the page has gone (a tab's second tap). A page's own back clears its colour itself, so the one it goes back to keeps
  /// its own: cleared here, a fish's page under another's would lose it, as it sets it before this runs.
  func v2ClearsFootGoingBack(_ depth: Int) -> some View { modifier(ClearsFootGoingBack(depth: depth)) }

  /// A scroll view of v2's own: its end stops above the fade over the tab bar, not in it.
  func v2ClearOfTheFade() -> some View { modifier(ClearOfTheFade()) }

  /// Inside a Hôm nay post (spec-post-push.md): no tab bar, and said so (`v2InPost`). The tab bar is the page in front's
  /// to hide, so a page that pushes another by itself, not through its stack's destinations, passes this on.
  @ViewBuilder func v2InPost(_ on: Bool) -> some View {
    if on { toolbar(.hidden, for: .tabBar).environment(\.v2InPost, true) } else { self }
  }
}

private struct ClearsFootGoingBack: ViewModifier {
  let depth: Int
  @Environment(\.v2FootGround) private var footGround

  func body(content: Content) -> some View {
    content.onChange(of: depth) { _, new in if new == 0 { footGround?.wrappedValue = nil } }
  }
}

private struct ClearOfTheFade: ViewModifier {
  @ScaledMetric(relativeTo: .body) private var fade = V2Fade.height
  /// A post has no tab bar, so no fade: its page runs to the screen's foot (today-story.md, "The foot").
  @Environment(\.v2InPost) private var inPost
  func body(content: Content) -> some View { content.safeAreaPadding(.bottom, inPost ? 0 : fade) }
}

/// The tab bar as the App Store's (the owner, 14 Nov, of their trial since 11 Nov: "It works. Remove the option to enable
/// it, make it default"): a tab's pages run on under the bar, on the tab's ground. What's under its glass doesn't read, by
/// text size (Design's ladder, 15 Nov, a heading stopped at the bar on four screens, light and dark):
/// - up to XL, iOS's soft edge blurs it into colour;
/// - XXL to AX2, iOS's hard edge: the soft one's blur doesn't grow with the text, and body lines read below the bar;
/// - AX3 and up, a fade above the bar, as tall as a line of the text: below the hard one's hairline letters that size
///   could still be made out.
/// On iOS 26 the fade at every size (Design, 20 Nov): 26's soft edge leaves the strip below the floating bar sharp, where a
/// fish page's photo credit read (26.5), and its hard edge paints an opaque band across a coloured page's foot. The page
/// doesn't run under the bar there, and a tap under it opens nothing, as at AX3.
/// On iOS 27 a coloured page uses the fade while its colour reaches the bar. The native edge paints a pale band over
/// that colour in light mode. Plain pages still use the native edge (Design, 22 Nov).
private struct ClearUnderTabBar: ViewModifier {
  let ground: Color
  /// The fade's height, if it's a set one. Short: v1's pinned controls end just above it. v2's own pages end above it
  /// (`v2ClearOfTheFade`); an inset out here doesn't reach inside a navigation stack.
  let fade: CGFloat?
  /// Otherwise as tall as a line of the text, near enough: a line at the largest size is gone before the glass.
  @ScaledMetric(relativeTo: .body) private var scaled = V2Fade.height
  /// What a page asks to stand on while its colour reaches the bar (`v2FootGround`): the colour runs on under the bar,
  /// with no white fog between.
  @State private var footGround: FootGround?
  /// The bar's height with what's under it. Not the keyboard's: above that, nothing is under a bar.
  @State private var bar: CGFloat = 0
  @Environment(\.dynamicTypeSize) private var size
  /// iOS 27's soft edge blurs the strip below the floating bar too; 26's doesn't.
  private var softHolds: Bool { if #available(iOS 27, *) { true } else { false } }
  private var needsFade: Bool { !softHolds || size >= .accessibility3 || footGround != nil }

  func body(content: Content) -> some View {
    if #available(iOS 26, *) {
      content
        .environment(\.v2FootGround, $footGround)
        .background {
          Color.clear.ignoresSafeArea(.keyboard).onGeometryChange(for: CGFloat.self) { $0.safeAreaInsets.bottom } action: { bar = $0 }
        }
        .mask {
          VStack(spacing: 0) {
            Color.black
            // A bar at the foot of the screen; an iPad's is at the top, with only the home indicator's inset here.
            if needsFade, bar >= 49 {
              LinearGradient(colors: [.black, .clear], startPoint: .top, endPoint: .bottom).frame(height: fade ?? scaled)
              Color.clear.frame(height: bar)
            }
          }
          .ignoresSafeArea()
        }
        .background { (footGround?.colour ?? ground).ignoresSafeArea().animation(.easeInOut(duration: 0.2), value: footGround) }
        // A mask hides what's under it but leaves it live: a tap beside or under the bar stops here, not on a card that
        // can't be seen. VoiceOver still reaches what's hidden, and scrolls it into view.
        .overlay {
          if needsFade, bar >= 49 {
            VStack(spacing: 0) {
              Spacer(minLength: 0)
              Color.clear.contentShape(.rect).frame(height: bar).onTapGesture {}.accessibilityHidden(true)
            }
            .ignoresSafeArea()
          }
        }
        .scrollEdgeEffectStyle(size >= .xxLarge ? .hard : .soft, for: .bottom)
        .scrollEdgeEffectHidden(needsFade, for: .bottom)
    } else {
      content
    }
  }
}

extension EnvironmentValues {
  /// A fish's or plant's page as v1 draws it (FullPage), pushed on the stack in front where v2's holds a part it can't draw
  /// ("Xem phần này ở trang đầy đủ"), counted for switching back to v1 (V2Root).
  @Entry var v2OpenFull: (HandbookIndex.Item, _ at: String?) -> Void = { _, _ in }
  /// A screen of v2's own that v1 has no screen for (a group's page), on Khám phá's stack: it calls this with its route
  /// as it appears, so switching back to v1 cuts the path there (V2Root's `ownFrom`).
  @Entry var v2OwnScreen: (ChipRoute) -> Void = { _ in }
  /// On v2's search tab, whose screen is v1's (HandbookView): a fish's or plant's page opens as v2 draws it there too.
  @Entry var v2Pages = false
  /// What the tab stands on under its bar and fade, for a page whose colour reaches them (ClearUnderTabBar).
  @Entry var v2FootGround: Binding<FootGround?>?
  /// Hôm nay's posts (`Post`), on Hôm nay's stack; nil on the others.
  @Entry var v2Posts: Posts?
  /// A page inside a Hôm nay post, the post's own first page too (`v2InPost(_:)`).
  @Entry var v2InPost = false
  /// The first page of a Hôm nay post, which has a close symbol on the native Back control.
  @Entry var v2IsPost = false
  /// How many times the screen has been asked again ("Thử lại", a pull to refresh): a photo that didn't come tries again.
  @Entry var v2PhotoTries = 0
}

/// The colour a page has the tab stand on, and whose it is: two pages can have the same one. Whose by the page itself, not
/// its fish: the same fish can be open twice, one over the other (a link to it from outside).
struct FootGround: Equatable {
  let page: UUID
  let colour: Color
}

/// A page a Hôm nay card opens: a post, as the App Store's Today stories (the owner, 12 Nov: "for today posts they only
/// support left edge swipe and close button"). It's pushed full screen, with iOS's back drawn as ✕ (`PostBack`), so iOS's
/// swipe from the left edge takes it back at any speed. A page opened from inside it has iOS's own back button, and no
/// tab bar either (spec-post-push.md, 13 Nov).
/// On another tab after switching looks, the same route opens as a regular page.
struct Post: Hashable {
  let item: HandbookIndex.Item
}

/// A list a Hôm nay card opens ("Mới cập nhật"'s "Xem tất cả"), a post as its pages are (spec-post-push.md).
struct PostList: Hashable {
  let browse: Browse
}

/// Hôm nay's posts: whether one is open.
struct Posts {
  var open: Binding<Bool>
}

@available(iOS 18, *)
private struct Destinations: ViewModifier {
  @Environment(HandbookModel.self) private var handbook
  /// Hôm nay's stack only.
  @Environment(\.v2Posts) private var posts

  func body(content: Content) -> some View {
    content
      // Pushed with iOS's own push and back button: its swipe from the left edge follows the finger, as in Settings.
      .navigationDestination(for: HandbookIndex.Item.self) { page($0).modifier(ClosesPost(posts: posts, always: false)) }
      // A post is pushed as any page (spec-post-push.md, 13 Nov): iOS's push and pop, which go back at any speed, where the
      // zoom's swipe ignored a quick one. Its way out is iOS's own back button, drawn as ✕ (`PostBack`).
      .navigationDestination(for: Post.self) { post in
        if posts == nil {
          page(post.item)
        } else {
          page(post.item)
            .modifier(ClosesPost(posts: posts, always: true))
            .onAppear { posts?.open.wrappedValue = true }
        }
      }
      .navigationDestination(for: PostList.self) { post in
        let list = BrowseView(browse: post.browse).v2ClearOfTheFade()
        if posts == nil {
          list
        } else {
          list
            .background(PostBack())
            .modifier(ClosesPost(posts: posts, always: true))
            .onAppear { posts?.open.wrappedValue = true }
        }
      }
      .navigationDestination(for: FullPage.self) {
        PageView(item: $0.item, url: handbook.url($0.item), at: $0.at).v2ClearOfTheFade().modifier(ClosesPost(posts: posts, always: false))
      }
      .navigationDestination(for: Browse.self) { BrowseView(browse: $0).v2ClearOfTheFade().modifier(ClosesPost(posts: posts, always: false)) }
      .navigationDestination(for: ChipRoute.self) { ChipPage(shelf: $0.shelf).v2ClearOfTheFade().modifier(ClosesPost(posts: posts, always: false)) }
      .navigationDestination(for: VolumeTool.self) { TankVolumeView(query: $0.query).v2ClearOfTheFade().modifier(ClosesPost(posts: posts, always: false)) }
      .navigationDestination(for: FishIdRoute.self) { _ in FishIdView().v2ClearOfTheFade().modifier(ClosesPost(posts: posts, always: false)) }
      // Not clear of the fade: the chat hides the tab bar, and its box sits at the foot of the screen.
      .navigationDestination(for: ChatRoute.self) { ChatView(route: $0).modifier(ClosesPost(posts: posts, always: false)) }
      .navigationDestination(for: SitePage.self) { WebScreen(url: $0.url).v2ClearOfTheFade().modifier(ClosesPost(posts: posts, always: false)) }
      .navigationDestination(for: TankMatesTool.self) { TankMatesView(query: $0.query).v2ClearOfTheFade().modifier(ClosesPost(posts: posts, always: false)) }
  }

  /// A fish's or a plant's page is v2's own, the whole page; the others v1's.
  @ViewBuilder private func page(_ item: HandbookIndex.Item) -> some View {
    if item.kind == .fish || item.kind == .plant {
      SpeciesPage(item: item)
    } else {
      PageView(item: item, url: handbook.url(item)).v2ClearOfTheFade()
    }
  }
}

private struct ClosesPost: ViewModifier {
  /// Full screen: no tab bar on a post, nor on a page pushed inside it (spec-post-push.md). Fixed when the page is made, so
  /// a page inside a post isn't made again as the post closes under it (back's long press, to Hôm nay).
  @State private var inPost: Bool
  let isPostRoot: Bool

  init(posts: Posts?, always: Bool) {
    _inPost = State(initialValue: posts.map { always || $0.open.wrappedValue } ?? false)
    isPostRoot = always
  }

  func body(content: Content) -> some View {
    content.v2InPost(inPost).environment(\.v2IsPost, isPostRoot)
  }
}

/// A post's way out (spec-post-push.md, 13 Nov): iOS's own back button, its glass circle, its place and its swipe, with ✕
/// for its symbol and read "Đóng". Set on the post's own item, so a page pushed inside the post keeps iOS's chevron; the
/// visible mark and accessibility name are set separately, so iOS can show the symbol alone.
struct PostBack: UIViewControllerRepresentable {
  struct Appearance: Equatable {
    var backed = false
    var scrolled = false
    var titleVisible = false
  }

  var appearance = Appearance()

  func makeUIViewController(context: Context) -> Holder { Holder() }
  func updateUIViewController(_ holder: Holder, context: Context) { holder.update(appearance) }

  final class Holder: UIViewController {
    private var appearance = Appearance()
    private var refreshPending = false
    private var leaving = false
    private var triedRefresh = Set<String>()
    private typealias AppearanceSlot = ReferenceWritableKeyPath<UINavigationItem, UINavigationBarAppearance?>
    private static let slots: [AppearanceSlot] = [\.standardAppearance, \.scrollEdgeAppearance, \.compactAppearance, \.compactScrollEdgeAppearance]
    private weak var observedItem: UINavigationItem?
    private var observations: [NSKeyValueObservation] = []
    private typealias BarAppearanceSlot = ReferenceWritableKeyPath<UINavigationBar, UINavigationBarAppearance?>
    private static let barSlots: [BarAppearanceSlot] = [\.scrollEdgeAppearance, \.compactAppearance, \.compactScrollEdgeAppearance]
    private var originalBarAppearance: UINavigationBarAppearance?
    private var originalBarSlots: [(slot: BarAppearanceSlot, appearance: UINavigationBarAppearance?)] = []

    private static let closeMark: UIImage? = {
      let config = UIImage.SymbolConfiguration(pointSize: 22, weight: .semibold)
      guard let original = UIImage(systemName: "xmark", withConfiguration: config) else { return nil }
      #if DEBUG
      if ProcessInfo.processInfo.arguments.contains("-post-navigation-bitmap") {
        let size = CGSize(width: 23, height: 23)
        return UIGraphicsImageRenderer(size: size).image { _ in
          original.draw(at: CGPoint(x: (size.width - original.size.width) / 2, y: (size.height - original.size.height) / 2))
        }.withRenderingMode(.alwaysTemplate)
      }
      #endif
      return UIImage(systemName: "xmark", withConfiguration: UIImage.SymbolConfiguration(weight: .semibold))
    }()
    private static let backedCloseMark: UIImage? = {
      if #available(iOS 26, *) { return FishBackContrast.backedIndicator("xmark") }
      return nil
    }()

    /// Hôm nay's back item as it was before the post set its own: put back once the post has gone, so a page pushed on
    /// Hôm nay that isn't a post never reads "Đóng" (Design, 17 Nov).
    private weak var below: UINavigationItem?
    private var was: (item: UIBarButtonItem?, mode: UINavigationItem.BackButtonDisplayMode)?
    /// The stack and the post's screen as they were when the ✕ was set: by `viewDidDisappear` iOS may have taken the post
    /// out of its stack, and it would no longer find either.
    private weak var nav: UINavigationController?
    private weak var post: UIViewController?

    override func viewWillAppear(_ animated: Bool) {
      super.viewWillAppear(animated)
      leaving = false
      apply()
    }

    override func viewDidDisappear(_ animated: Bool) {
      super.viewDidDisappear(animated)
      // Gone, not covered by a page inside it: no longer on its stack.
      guard let nav, let post, !nav.viewControllers.contains(post), let below, let was else { return }
      below.backBarButtonItem = was.item
      below.backButtonDisplayMode = was.mode
      self.was = nil
    }

    /// The screen the post is on: the controller this sits in that the navigation stack holds.
    private func screen() -> UIViewController? {
      var screen: UIViewController? = self
      while let s = screen, !(s.parent is UINavigationController) { screen = s.parent }
      return screen
    }

    override func viewDidAppear(_ animated: Bool) {
      super.viewDidAppear(animated)
      leaving = false
      apply()
      refreshAfterToolbarUpdate()
    }

    override func viewWillDisappear(_ animated: Bool) {
      super.viewWillDisappear(animated)
      leaving = true
      observations.removeAll()
      observedItem = nil
      // Release the bar defaults before another destination appears. SwiftUI may have already replaced some slots.
      if let bar = nav?.navigationBar {
        if let originalBarAppearance, Self.isCloseMark(bar.standardAppearance.backIndicatorImage) {
          bar.standardAppearance = originalBarAppearance
        }
        for (slot, original) in originalBarSlots {
          if let current = bar[keyPath: slot], Self.isCloseMark(current.backIndicatorImage) {
            bar[keyPath: slot] = original
          }
        }
      }
      originalBarAppearance = nil
      originalBarSlots.removeAll()
    }

    func update(_ appearance: Appearance) {
      let changed = self.appearance != appearance
      self.appearance = appearance
      apply()
      // SwiftUI replaces navigation appearances when the photo leaves or the inline title arrives.
      if changed { refreshAfterToolbarUpdate() }
    }

    private func refreshAfterToolbarUpdate() {
      guard !refreshPending else { return }
      refreshPending = true
      DispatchQueue.main.async { [weak self] in
        guard let self else { return }
        refreshPending = false
        apply()
      }
    }

    private func observe(_ item: UINavigationItem, bar: UINavigationBar) {
      guard observedItem !== item else { return }
      observedItem = item
      let changed: @Sendable () -> Void = { [weak self] in
        DispatchQueue.main.async { [weak self] in
          guard let self, !leaving else { return }
          refreshAfterToolbarUpdate()
        }
      }
      observations = Self.slots.map { slot in item.observe(slot) { _, _ in changed() } }
      observations += Self.barSlots.map { slot in bar.observe(slot) { _, _ in changed() } }
      observations.append(bar.observe(\.standardAppearance) { _, _ in changed() })
    }

    private static func isCloseMark(_ mark: UIImage) -> Bool {
      mark.isEqual(closeMark) || mark.isEqual(backedCloseMark)
    }

    private func apply() {
      guard let post = screen(), let nav = post.navigationController, let at = nav.viewControllers.firstIndex(of: post), at > 0 else { return }
      let below = nav.viewControllers[at - 1].navigationItem
      if was == nil {
        was = (below.backBarButtonItem, below.backButtonDisplayMode)
        self.below = below
        self.nav = nav
        self.post = post
      }
      let close = String(localized: "Đóng", bundle: .app)
      if below.backBarButtonItem?.accessibilityLabel != close {
        // SwiftUI can restore the Back display mode during a push. An empty title keeps the symbol alone in either mode.
        let item = UIBarButtonItem(title: "", style: .plain, target: nil, action: nil)
        item.accessibilityLabel = close
        below.backBarButtonItem = item
      }
      if below.backButtonDisplayMode != .minimal { below.backButtonDisplayMode = .minimal }
      guard let mark = appearance.backed ? Self.backedCloseMark ?? Self.closeMark : Self.closeMark else { return }
      let item = post.navigationItem
      func setIndicator(_ slot: AppearanceSlot,
                        fallback: UINavigationBarAppearance?) {
        let current = item[keyPath: slot]
        if current?.backIndicatorImage.isEqual(mark) == true { return }
        let appearance = (current ?? fallback ?? nav.navigationBar.standardAppearance).copy()
        appearance.setBackIndicatorImage(mark, transitionMaskImage: mark)
        item[keyPath: slot] = appearance
      }
      setIndicator(\.standardAppearance, fallback: nil)
      setIndicator(\.scrollEdgeAppearance, fallback: item.standardAppearance)
      setIndicator(\.compactAppearance, fallback: item.standardAppearance)
      setIndicator(\.compactScrollEdgeAppearance, fallback: item.scrollEdgeAppearance)

      guard !leaving, nav.topViewController === post else { return }
      let bar = nav.navigationBar
      observe(item, bar: bar)
      let current = bar.standardAppearance
      func marked(_ appearance: UINavigationBarAppearance) -> UINavigationBarAppearance {
        let copy = appearance.copy()
        copy.setBackIndicatorImage(mark, transitionMaskImage: mark)
        return copy
      }
      if !current.backIndicatorImage.isEqual(mark) {
        if !Self.isCloseMark(current.backIndicatorImage) { originalBarAppearance = current }
        bar.standardAppearance = marked(current)
      }
      for slot in Self.barSlots {
        let appearance = bar[keyPath: slot]
        if appearance?.backIndicatorImage.isEqual(mark) == true { continue }
        if appearance.map({ !Self.isCloseMark($0.backIndicatorImage) }) ?? true {
          originalBarSlots.removeAll { $0.slot == slot }
          originalBarSlots.append((slot, appearance))
        }
        bar[keyPath: slot] = marked(appearance ?? current)
      }

      #if DEBUG
      if ProcessInfo.processInfo.arguments.contains("-post-navigation-legacy"),
         bar.backIndicatorImage?.isEqual(mark) != true {
        bar.backIndicatorTransitionMaskImage = mark
        bar.backIndicatorImage = mark
      }
      if ProcessInfo.processInfo.arguments.contains("-post-navigation-trace") {
        let stage = appearance
        DispatchQueue.main.asyncAfter(deadline: .now() + .milliseconds(550)) { [weak self] in
          guard let self, self.appearance == stage, let screen = self.screen(),
                let nav = screen.navigationController, nav.topViewController === screen else { return }
          self.trace(screen, on: nav, mark: mark, stage: stage)
        }
      }
      #endif
    }

    #if DEBUG
    private func trace(_ screen: UIViewController, on nav: UINavigationController, mark: UIImage, stage: Appearance) {
      let bar = nav.navigationBar
      let item = screen.navigationItem
      let actual = bar.topItem
      func described(_ image: UIImage?) -> String {
        guard let image else { return "-" }
        if image.isEqual(mark) { return "close" }
        return "\(Int(image.size.width))x\(Int(image.size.height))"
      }
      let itemMarks = Self.slots.map { described(item[keyPath: $0]?.backIndicatorImage) }.joined(separator: ",")
      let topMarks = actual.map { top in Self.slots.map { described(top[keyPath: $0]?.backIndicatorImage) }.joined(separator: ",") } ?? "-"
      let barMarks = Self.barSlots.map { described(bar[keyPath: $0]?.backIndicatorImage) }.joined(separator: ",")
      func visibleImages(in view: UIView) -> [String] {
        guard view.alpha > 0.1, !view.isHidden else { return [] }
        if let v = view as? UIImageView, v.convert(v.bounds, to: bar).intersects(
          CGRect(x: 8, y: 0, width: 50, height: bar.bounds.height)
        ) { return [described(v.image)] }
        return view.subviews.flatMap(visibleImages)
      }
      let styles = "\(bar.traitCollection.userInterfaceStyle.rawValue),\(screen.traitCollection.userInterfaceStyle.rawValue)"
      if ProcessInfo.processInfo.arguments.contains("-post-navigation-rebuild"),
         visibleImages(in: bar).contains("12x17"), !triedRefresh.contains(styles) {
        triedRefresh.insert(styles)
        if let below, let label = below.backBarButtonItem?.accessibilityLabel {
          let button = UIBarButtonItem(title: "", style: .plain, target: nil, action: nil)
          button.accessibilityLabel = label
          below.backBarButtonItem = button
        }
        bar.setNeedsLayout()
        bar.layoutIfNeeded()
      }
      let text = "styles=\(styles) scroll=\(stage.scrolled) title=\(stage.titleVisible) backing=\(stage.backed) sameItem=\(item === actual) " +
                 "type=\(type(of: screen)) item=\(itemMarks) top=\(topMarks) standard=\(described(bar.standardAppearance.backIndicatorImage)) " +
                 "bar=\(barMarks) legacy=\(described(bar.backIndicatorImage)) imgs=\(visibleImages(in: bar)) " +
                 "left=\(item.leftBarButtonItems?.count ?? 0) groups=\(item.leadingItemGroups.count) customBackAction=\(item.backAction != nil)"
      let file = URL.cachesDirectory.appendingPathComponent("post-navigation-trace.txt")
      let line = Data((text + "\n").utf8)
      if let writer = try? FileHandle(forWritingTo: file) {
        _ = try? writer.seekToEnd()
        try? writer.write(contentsOf: line)
        try? writer.close()
      } else {
        try? line.write(to: file)
      }
    }
    #endif
  }
}

private struct StackLinks: ViewModifier {
  @Binding var path: NavigationPath
  @Environment(\.openScreen) private var parent
  @Environment(HandbookModel.self) private var handbook

  func body(content: Content) -> some View {
    content
      .environment(\.openScreen) { screen in
        switch screen {
        case .page(let p): if let item = handbook.item(at: p) { path.append(item) }
        case .group(let g): path.append(Browse.fish(g))
        case .tankVolume(let q): path.append(VolumeTool(query: q))
        case .tankMates(let q): path.append(TankMatesTool(query: q))
        case .fishId: path.append(FishIdRoute())
        default: parent(screen)
        }
      }
  }
}
