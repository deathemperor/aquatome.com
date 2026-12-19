import Handbook
import SwiftUI

/// The handbook: before a search, a home arranged as the site arranges it (HomeList: fish by group, plants by where
/// they go, guides by subject, equipment, the tools, the glossary); while searching, every page that matches, of one kind if
/// picked. A page opens as the app draws it (guides), the site's page, or the app's own screen for it (the Chihiros
/// tool is the Lights tab, "Bể của tôi" the tanks tab, the fish-ID tool a screen of its own).
struct HandbookView: View {
  /// The pages open in the tab: a link in a page the app draws pushes onto it (AppScreen.page).
  @Binding var path: NavigationPath
  @Environment(HandbookModel.self) private var handbook
  /// On v2's search tab: a fish's or plant's page as v2 draws it (SpeciesPage), with v1's for a part it can't (FullPage).
  @Environment(\.v2Pages) private var v2Pages

  @State private var resultListID = 0

  var body: some View {
    @Bindable var handbook = handbook
    let sections = handbook.sections
    NavigationStack(path: $path) {
      ZStack {
        List {
          if handbook.query.isEmpty {
            HomeList()
          } else {
            Section {
              if sections.isEmpty {
                ForEach(handbook.results) { item in Row(item: item) }
                if handbook.results.isEmpty, let kind = handbook.kind, handbook.counts[nil, default: 0] > 0 {
                  NoneOfKind(kind: kind).listRowBackground(Color.clear)
                }
              }
            } header: {
              KindChips().padding(.bottom, sections.isEmpty ? 4 : 0).listRowInsets(EdgeInsets()).textCase(nil)
            } footer: {
              if sections.isEmpty, handbook.left > 0 { MoreResults() }
            }

            ForEach(sections, id: \.kind) { section in
              Section {
                ForEach(section.items) { item in Row(item: item) }
                if section.count > section.items.count {
                  SeeAll(count: section.count) {
                    handbook.kind = section.kind
                    // A long filtered list can retain the grouped list's offset. Give it a fresh list at the top.
                    resultListID += 1
                  }
                  .accessibilityIdentifier("see-all-\(section.kind.rawValue)")
                }
              } header: {
                Text(section.kind.title).font(.headline).foregroundStyle(Color.primary).textCase(nil)
                  .listRowInsets(EdgeInsets(top: 0, leading: 0, bottom: 10, trailing: 0))
                  .accessibilityAddTraits(.isHeader)
                  .accessibilityIdentifier("results-\(section.kind.rawValue)")
              }
            }
          }
        }
        .id(resultListID)
      }
      .listStyle(.insetGrouped)
      .listSectionSpacing(sections.isEmpty ? .default : .custom(20))
      // The chips right under the search field, not a section's space below it; the home keeps its own.
      .contentMargins(.top, handbook.query.isEmpty ? nil : 4, for: .scrollContent)
      // Placed, not left to iOS: iOS 27 keeps a search tab's field out of sight until the page is pulled down.
      .searchable(text: $handbook.query, placement: .navigationBarDrawer(displayMode: .always), prompt: Text("Tìm loài cá, cây, hướng dẫn"))
      // The band once the big title has gone up, as Bể của tôi's and Đèn's: shown at rest it stood over the title, which
      // was there and not drawn (Design, 17 Nov).
      .modifier(ClearUnderLargeTitle(ground: Color(.systemGroupedBackground)))
      .background(OpensAtTop())
      .navigationTitle("Tìm")
      .profileButton()
      .navigationDestination(for: HandbookIndex.Item.self) { item in
        if #available(iOS 18, *), v2Pages, item.kind == .fish || item.kind == .plant { SpeciesPage(item: item) } else {
          PageView(item: item, url: handbook.url(item))
        }
      }
      .navigationDestination(for: FullPage.self) { PageView(item: $0.item, url: handbook.url($0.item), at: $0.at) }
      // A Hôm nay post v2 had open, handed to the old look by its switch (V2Root): the post's page, as v1 draws a page.
      // Without it, a blank page with SwiftUI's warning triangle.
      .navigationDestination(for: Post.self) { PageView(item: $0.item, url: handbook.url($0.item)) }
      .navigationDestination(for: PostList.self) { BrowseView(browse: $0.browse) }
      .navigationDestination(for: CardPost.self) { $0.page }
      .navigationDestination(for: Browse.self) { BrowseView(browse: $0) }
      .navigationDestination(for: VolumeTool.self) { TankVolumeView(query: $0.query) }
      .navigationDestination(for: FishIdRoute.self) { _ in FishIdView() }
      .navigationDestination(for: SitePage.self) { WebScreen(url: $0.url) }
      .navigationDestination(for: TankMatesTool.self) { TankMatesView(query: $0.query) }
      .navigationDestination(for: ChatRoute.self) { ChatView(route: $0) }
      .overlay {
        if handbook.status == .loading { ProgressView() }
        // Nothing found of any kind (none of one, with others found, is a row: NoneOfKind).
        else if !handbook.query.isEmpty && handbook.counts[nil, default: 0] == 0 { ContentUnavailableView.search(text: handbook.query) }
      }
      #if DEBUG
      // UI tests (`-watch-tank-searches`): how many times what the tanks tab searches has changed (HandbookModel).
      .overlay(alignment: .bottomLeading) {
        if let n = handbook.tankSearchChanges { Text(verbatim: "\(n)").font(.caption2).accessibilityIdentifier("tank-search-changes") }
      }
      #endif
      .task { await handbook.appear() }
      .refreshable { await handbook.load() }
    }
  }
}

/// Tìm opens with its title big at the left, as the other tabs (Design's spec-titles.md, 12 Nov). 27.2 shows the search
/// tab's list first a little scrolled, past where iOS draws the big title, with its field always shown; pulled down and back
/// it draws it big (10 Nov). So the first time the list is shown, it's set at its very top and the bar measures itself
/// again, which is when it draws its title big; setting the list's place alone left it small (15 Nov). Nothing else is
/// touched. And back from a page pushed over it, a screen left at its top comes back there with its title big, as it was
/// left: iOS brought a group's page back 55 points up, its title folded into the bar (Design, 17 Nov).
struct OpensAtTop: UIViewControllerRepresentable {
  func makeUIViewController(context: Context) -> Holder { Holder() }
  func updateUIViewController(_ holder: Holder, context: Context) {}

  final class Holder: UIViewController {
    private var first = true
    /// The list's top inset when it was left at its top: the bar's height with its title big.
    private var leftAt: CGFloat?

    override func viewWillDisappear(_ animated: Bool) {
      super.viewWillDisappear(animated)
      guard let list = list() else { return }
      leftAt = list.contentOffset.y <= -list.adjustedContentInset.top + 1 ? list.adjustedContentInset.top : nil
    }

    override func viewDidAppear(_ animated: Bool) {
      super.viewDidAppear(animated)
      if first {
        first = false
        top()
        // Again once iOS has laid the bar out after its own appearance.
        DispatchQueue.main.async { [weak self] in self?.top() }
      } else if let inset = leftAt {
        leftAt = nil
        back(to: inset)
        // Again once iOS has laid the bar out, and once its title has grown.
        DispatchQueue.main.async { [weak self] in self?.back(to: inset) }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) { [weak self] in self?.back(to: inset) }
      }
    }

    /// Back at the top it was left at. Folded, the list is pulled down past the folded bar's top by what the big title
    /// takes, where iOS grows the title, and the bar measures itself again; grown, the list has moved down with the bar
    /// (55 points), so it's set at the grown bar's top.
    private func back(to inset: CGFloat) {
      guard let bar = navigationController?.navigationBar, let list = list(), !list.isTracking else { return }
      if list.adjustedContentInset.top < inset - 1 {
        list.setContentOffset(CGPoint(x: list.contentOffset.x, y: -inset), animated: false)
        bar.sizeToFit()
      }
      if list.adjustedContentInset.top >= inset - 1, list.contentOffset.y < -list.adjustedContentInset.top - 1 {
        list.setContentOffset(CGPoint(x: list.contentOffset.x, y: -list.adjustedContentInset.top), animated: false)
      }
    }

    private func top() {
      guard let bar = navigationController?.navigationBar, let list = list() else { return }
      list.setContentOffset(CGPoint(x: list.contentOffset.x, y: -list.adjustedContentInset.top), animated: false)
      bar.sizeToFit()
    }

    /// The screen's own list, the tallest of its scroll views (a group's grid has a sideways row of filters in it): from
    /// the screen this sits in, not the stack's top, which is the page pushed over it by the time this one goes.
    private func list() -> UIScrollView? {
      var screen: UIViewController = self
      while let up = screen.parent, !(up is UINavigationController) { screen = up }
      return Self.scrolls(in: screen.view).max { $0.bounds.height < $1.bounds.height }
    }

    private static func scrolls(in v: UIView) -> [UIScrollView] {
      var found = [UIScrollView]()
      if let s = v as? UIScrollView { found.append(s) }
      for sub in v.subviews { found += scrolls(in: sub) }
      return found
    }
  }
}

/// The kinds a search finds, under the search field, each with how many it finds: picking one narrows the results to
/// it. A kind with nothing found has no chip, except the one picked, so there's always a way back to the others.
private struct KindChips: View {
  @Environment(HandbookModel.self) private var handbook

  var body: some View {
    let counts = handbook.counts
    let kinds = [nil] + HandbookIndex.Kind.allCases.filter { counts[$0, default: 0] > 0 || $0 == handbook.kind }
    ScrollViewReader { proxy in
      ScrollView(.horizontal, showsIndicators: false) {
        HStack(spacing: 8) {
          ForEach(kinds, id: \.self) { k in
            KindChip(title: k?.title ?? String(localized: "Tất cả", bundle: .app), count: counts[k, default: 0], picked: handbook.kind == k) { handbook.kind = k }
              .id(k)
              .accessibilityIdentifier("kind-\(k?.rawValue ?? "all")")
          }
        }
      }
      // Lined up with the results' edge, and running on to the screen's.
      .scrollClipDisabled()
      // The chip picked stays in view, as kinds come and go while the reader types and when one is picked at the edge.
      .onChange(of: kinds) { withAnimation { proxy.scrollTo(handbook.kind) } }
      .onChange(of: handbook.kind) { withAnimation { proxy.scrollTo(handbook.kind) } }
      // The list can recreate this header as "Xem tất cả" returns to it.
      .onAppear { if handbook.kind != nil { proxy.scrollTo(handbook.kind) } }
    }
    .accessibilityElement(children: .contain)
    .accessibilityLabel("Lọc kết quả")
    .accessibilityIdentifier("kinds")
  }
}

private struct KindChip: View {
  let title: String
  let count: Int
  let picked: Bool
  let pick: () -> Void

  var body: some View {
    Button(action: pick) {
      HStack(spacing: 6) {
        Text(title)
        // Faded only off the picked chip (faded on its green, the count falls under 4.5:1), and less than the system's
        // secondary there, which measured 3.1:1 on the chip's fill.
        Text(count, format: .number).monospacedDigit().opacity(picked ? 1 : 0.6)
      }
      .font(.subheadline.weight(.medium))
      .lineLimit(1)
      // White on the light look's dark green, black on the dark look's light green: the contrast each needs.
      .foregroundStyle(picked ? Color(.systemBackground) : Color.primary)
      .padding(.horizontal, 14)
      .padding(.vertical, 8)
      .background(Capsule().fill(picked ? Color.accentColor : Color(.tertiarySystemFill)))
      // 44 points to tap, the space above and below the capsule too.
      .frame(minHeight: 44)
      .contentShape(.rect)
    }
    .buttonStyle(.plain)
    .accessibilityLabel(title)
    .accessibilityValue(Text(count, format: .number))
    .accessibilityAddTraits(picked ? .isSelected : [])
  }
}

/// Under results that stop short of what the kind picked finds: how many show, and a page more, as the site's search
/// page has it. A page more is the next part of what the search ranked (SearchState): no search.
private struct MoreResults: View {
  @Environment(HandbookModel.self) private var handbook

  var body: some View {
    let shown = handbook.results.count
    VStack(alignment: .leading, spacing: 4) {
      Text("Đang hiện \(shown.formatted(.number.locale(.app))) trong \((shown + handbook.left).formatted(.number.locale(.app))) kết quả. Gõ thêm để thu hẹp.")
        // As the chips' counts: the footer's secondary measured 3.3:1 on the light look's background.
        .foregroundStyle(Color.primary.opacity(0.6))
        .accessibilityIdentifier("more-note")
      Button("Xem thêm kết quả") { handbook.showMore() }
        .font(.subheadline.weight(.medium))
        .frame(minHeight: 44)
        .accessibilityIdentifier("more")
    }
  }
}

/// The last row of a kind's section that found more than it lists: how many in all, as its chip says.
private struct SeeAll: View {
  let count: Int
  let pick: () -> Void

  var body: some View {
    Button(action: pick) {
      HStack {
        Text("Xem tất cả \(count)")
        Spacer()
        Image(systemName: "chevron.right").foregroundStyle(.tertiary).accessibilityHidden(true)
      }
      .frame(minHeight: 44)
      // The whole row answers a tap, the space before the chevron too.
      .contentShape(.rect)
    }
    .buttonStyle(.plain)
  }
}

/// The kind picked finds nothing the search finds elsewhere: which kinds have some, and a way to all of them.
private struct NoneOfKind: View {
  let kind: HandbookIndex.Kind
  @Environment(HandbookModel.self) private var handbook

  var body: some View {
    let found = HandbookIndex.Kind.allCases.compactMap { k in handbook.counts[k].map { "\(k.title) (\($0.formatted(.number.locale(.app))))" } }
    ContentUnavailableView {
      Label("Không có kết quả trong “\(kind.title)”", systemImage: "magnifyingglass")
    } description: {
      Text("“\(handbook.query)” có kết quả trong \(found.formatted(.list(type: .and).locale(.app))).")
    } actions: {
      Button("Xem tất cả") { handbook.kind = nil }.accessibilityIdentifier("see-all")
    }
  }
}

/// A page in a list: the site's page, or the app's own screen for it.
struct Row: View {
  let item: HandbookIndex.Item
  /// Outside a list (a page's "pages" block), which draws no chevron of its own.
  var chevron = false
  /// In a panel of rows (the page's "pages" block): its margins inside what answers a tap, none dead at its edges.
  var inPanel = false
  var showTermDefinition = false
  @Environment(HandbookModel.self) private var handbook
  @Environment(\.openScreen) private var openScreen

  var body: some View {
    if item.kind == .tool, let screen = AppScreen.of(handbook.url(item), site: handbook.site) {
      Button { openScreen(screen) } label: { label }
    } else {
      NavigationLink(value: item) { label }
    }
  }

  private var label: some View {
    HStack {
      ItemRow(item: item, showTermDefinition: inPanel || showTermDefinition)
      if chevron {
        Spacer()
        Image(systemName: "chevron.right").foregroundStyle(.tertiary).accessibilityHidden(true)
      }
    }
    .padding(.horizontal, inPanel ? 12 : 0)
    .padding(.vertical, inPanel ? 10 : 0)
    .frame(minHeight: inPanel ? 44 : nil)
    // The whole row answers a tap, the space before the chevron too (a plain button takes only what it draws).
    .contentShape(.rect)
  }
}

struct StatusText: View {
  @Environment(HandbookModel.self) private var handbook
  var body: some View {
    switch handbook.status {
    case .offline: Text("Đang dùng bản đã lưu trên máy (\(handbook.count) trang).")
    case .failed: Text("Không tải được cẩm nang. Kiểm tra kết nối mạng rồi kéo xuống để thử lại.").foregroundStyle(Color.warning)
    case .ready: Text("\(handbook.count) trang")
    case .loading: EmptyView()
    }
  }
}

struct ItemRow: View {
  let item: HandbookIndex.Item
  var showTermDefinition = false
  @Environment(\.dynamicTypeSize) private var size

  var body: some View {
    // At the accessibility text sizes, no picture: beside one, the name and the scientific name broke mid-word.
    // Related glossary terms (`Xem thêm`) also omit the placeholder box and show their published definition underneath.
    let relatedTerm = showTermDefinition && item.kind == .glossary
    let pictured = !size.isAccessibilitySize && !relatedTerm
    let lengthInLine = !pictured && item.sub == nil && item.video != nil
    HStack(spacing: 12) {
      if pictured { picture }
      VStack(alignment: .leading, spacing: 2) {
        Text(item.name)
          .font(relatedTerm ? .body.weight(.medium) : .body)
          .foregroundStyle(relatedTerm ? AnyShapeStyle(.tint) : AnyShapeStyle(.primary))
          .multilineTextAlignment(.leading)
        // A scientific name in italics; a video series' channel; else what it is (a video guide: a video, and its length
        // when there's no picture to show it on). Related glossary terms show only their published definition when present.
        if relatedTerm {
          if let definition = item.definition {
            Text(verbatim: definition)
              .font(.caption)
              .foregroundStyle(.secondary)
              .lineLimit(size.isAccessibilitySize ? nil : 2)
              .multilineTextAlignment(.leading)
              .fixedSize(horizontal: false, vertical: true)
          }
        } else if let sub = item.subUnderName { Text(sub).font(.caption).italic(item.kind != .video).foregroundStyle(.secondary) }
        else if lengthInLine, let s = item.video { Text(verbatim: "\(HandbookIndex.Kind.video.title) · \(clock(s))").font(.caption).foregroundStyle(.secondary) }
        else { Text(item.video != nil ? HandbookIndex.Kind.video.title : item.kindTitle).font(.caption).foregroundStyle(.secondary) }
      }
    }
    .accessibilityElement(children: .combine)
    .accessibilityValue(Text(verbatim: lengthInLine ? "" : item.video.map(clock) ?? ""))
    .accessibilityIdentifier("item")
  }

  private var picture: some View {
    Group {
      if item.img == nil, let cloth = GuideCoverCloth(item) {
        GuideCover(cloth: cloth)
      } else {
        // By the frame rule, the whole fish in the square. No photo: the kind's glyph in the square a photo fills, so the names
        // beside them line up.
        V2Photo(src: item.img, box: item.imgBox)
          .overlay {
            if item.img == nil { Image(systemName: item.kind.symbol).font(.system(size: 22)).foregroundStyle(.secondary).accessibilityHidden(true) }
          }
      }
    }
    .frame(width: 56, height: 56)
    .clipShape(RoundedRectangle(cornerRadius: 8))
    // A video guide's length on its picture, as the site's cards show it (read after the name, as the row's value).
    .overlay(alignment: .bottomTrailing) {
      if let s = item.video {
        Text(verbatim: clock(s))
          .font(.caption2.weight(.semibold)).monospacedDigit()
          .foregroundStyle(.white).padding(.horizontal, 3).background(.black.opacity(0.75), in: RoundedRectangle(cornerRadius: 3))
          .padding(2)
          .accessibilityHidden(true)
      }
    }
  }
}

extension HandbookIndex.Item {
  /// What it is, where a line under its name says so: its kind's word, but "Loài" for a crab's, a shrimp's or a snail's
  /// fish page (`isFish`; the owner's report of 15 Nov), never "Loài cá".
  var kindTitle: String { kind == .fish && !isFish ? String(localized: "Loài", bundle: .app) : kind.title }
}

extension HandbookIndex.Kind {
  var title: String {
    switch self {
    case .fish: String(localized: "Loài cá", bundle: .app)
    case .plant: String(localized: "Cây", bundle: .app)
    case .guide: String(localized: "Hướng dẫn", bundle: .app)
    case .glossary: String(localized: "Thuật ngữ", bundle: .app)
    case .tool: String(localized: "Công cụ", bundle: .app)
    case .video: String(localized: "Video", bundle: .app)
    case .equipment: String(localized: "Thiết bị", bundle: .app)
    case .material: String(localized: "Vật liệu", bundle: .app)
    case .taxon: String(localized: "Phân loại", bundle: .app)
    case .origin: String(localized: "Nguồn gốc", bundle: .app)
    }
  }
  var symbol: String {
    switch self {
    case .fish: "fish"
    case .plant: "leaf"
    case .guide: "book"
    case .glossary: "character.book.closed"
    case .tool: "wrench.and.screwdriver"
    case .video: "play.rectangle"
    case .equipment: "gearshape"
    case .material: "mountain.2"
    case .taxon: "list.bullet.indent"
    case .origin: "globe.asia.australia"
    }
  }
}

/// A page of the site the app has no screen for, opened from outside the app (AppLink): its web page, on the Tìm tab.
struct SitePage: Hashable {
  let url: URL
}
