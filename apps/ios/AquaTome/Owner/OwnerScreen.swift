import AccountSync
import Handbook
import SwiftUI
import UIKit

/// The overview ("") or a section. The overview is drawn as its cards (OwnerOverview.swift), with a bell in the bar for
/// the daily report's delivery, and its Needs card's page from the same reply (anchor "needs"); a section block by block
/// (OwnerBlocks.swift), with its period menu in the bar when it has periods, and opens at the heading `anchor` names. A button sends its own request, asking first when it deletes
/// something, then the section is read again; a switch or a comments filter reads it from its own address. Only the
/// owner's account signed in now sees what was read: another account, a sign-out or a 401 drops it. The dashboard's own
/// words are English.
struct OwnerScreen: View {
  let key: String
  let anchor: String?
  @Environment(AccountModel.self) private var account
  @Environment(HandbookModel.self) private var handbook
  @State private var section: Owner.Section?
  @State private var detailChartRead = UUID()
  /// A detail-page reply belongs to this visit and query. Returning from a linked page keeps its chart and scroll view.
  @State private var detailRead: ReadRequest?
  /// The section's address as a switch or a filter last gave it (nil: its own).
  @State private var at: String?
  /// The period chosen in the bar's menu (nil: the section's own first).
  @State private var period: String?
  @State private var problem: String?
  /// What failed, to do again: offline, or the server's storage not answering just then.
  @State private var again: (@MainActor () async -> Void)?
  @State private var working = false
  @State private var asking: Owner.Action?
  @State private var bell = false
  @Environment(\.dynamicTypeSize) private var size
  @State private var shortViewport = false
  @State private var inlineHeadingHeight: CGFloat = 0
  @State private var inlineTitleScrolledPast = false
  /// The read in flight: a newer one cancels it, so an older answer never lands last.
  @State private var reading: Task<Void, Never>?

  private struct ReadRequest: Equatable {
    let address: String?
    let period: String?
    let era: Int
    let shown: Bool
  }

  private var readRequest: ReadRequest {
    ReadRequest(address: at, period: period, era: account.owner.era,
                shown: account.owner.isOwner == true && account.user != nil)
  }

  var body: some View {
    let owner = account.owner
    let request = readRequest
    let overview = key.isEmpty && !needs
    let customDetailPage = Self.detailKeys.contains(key)
    let compactOverview = overview && shortViewport && !size.isAccessibilitySize
    let screenTitle = needs ? owner.dashboard?.tiles.first { $0.key == "needs" }?.label ?? "Needs you"
      : key.isEmpty ? "Dashboard" : section?.title ?? owner.dashboard?.name(of: key) ?? ""
    let inlineAccessibilityHeading = key == "noi-dung" && size.isAccessibilitySize
    let inlineThreshold = max(inlineHeadingHeight - 8, 24)
    let shown = request.shown
    let draw = OwnerDraw(key: key, period: section?.period, working: working, run: run, send: send, open: { at = $0 },
                         item: { handbook.item(at: $0) ?? handbook.item(at: "/vi" + $0) }, site: owner.page)
    ScrollViewReader { proxy in
      ScrollView {
        VStack(alignment: .leading, spacing: 10) {
          if inlineAccessibilityHeading, !screenTitle.isEmpty {
            Text(verbatim: screenTitle)
              .font(.largeTitle.bold())
              .multilineTextAlignment(.leading)
              .fixedSize(horizontal: false, vertical: true)
              .frame(maxWidth: .infinity, alignment: .leading)
              .padding(.top, 2)
              .padding(.horizontal, 4)
              .accessibilityAddTraits(.isHeader)
              .accessibilityHeading(.h1)
              .accessibilityIdentifier("owner-page-title")
              .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { inlineHeadingHeight = $0 }
          }
          if let problem {
            if customDetailPage, let s = section {
              let title = s.title.isEmpty ? (owner.dashboard?.name(of: key) ?? "section") : s.title
              OwnerDetailAlertCard(tone: .bad, title: "Couldn't update \(title).", message: problem, messageIdentifier: "owner-message", retry: again)
            } else {
              Text(verbatim: problem).foregroundStyle(.red).accessibilityIdentifier("owner-message")
              if let again {
                Button { Task { await again() } } label: { Text(verbatim: needs ? "Retry" : "Try again") }
                  .buttonStyle(.bordered).accessibilityIdentifier("owner-again")
              }
            }
          }
          if shown, key.isEmpty, let d = owner.dashboard {
            if needs { OwnerNeeds(dashboard: d, draw: draw) }
            else { OwnerOverview(dashboard: d, draw: draw, compact: compactOverview) }
          } else if shown, !key.isEmpty, let s = section {
            detailBody(section: s, draw: draw)
          } else if shown && problem == nil {
            ProgressView().frame(maxWidth: .infinity)
          }
        }
        .padding(.horizontal)
        .padding(.bottom)
      }
      .accessibilityIdentifier(overview ? "owner-overview-scroll" : "owner-section-scroll")
      .modifier(InlineTitleScroll(active: inlineAccessibilityHeading, threshold: inlineThreshold, scrolledPast: $inlineTitleScrolledPast))
      .scrollBounceBehavior(needs ? .always : .automatic, axes: .vertical)
      .refreshable { await load() }
      .clearOfOwnerReport(overview || customDetailPage ? [] : .bottom)
      .background(Color(uiColor: .systemGroupedBackground))
      // Read the first time: at the heading the link named.
      .onChange(of: section == nil) { if let anchor { proxy.scrollTo(anchor, anchor: .top) } }
    }
    .background {
      if overview { DashboardViewport { shortViewport = $0 } }
    }
    .modifier(ClearUnderLargeTitle(ground: Color(.systemGroupedBackground), startsInline: compactOverview || inlineAccessibilityHeading))
    .navigationTitle(Text(verbatim: inlineAccessibilityHeading && !inlineTitleScrolledPast ? "" : screenTitle))
    .navigationBarTitleDisplayMode(compactOverview || inlineAccessibilityHeading ? .inline : .large)
    .onChange(of: inlineAccessibilityHeading) {
      if !inlineAccessibilityHeading { inlineTitleScrolledPast = false }
    }
    .toolbar {
      if overview && shown {
        ToolbarItemGroup(placement: .topBarTrailing) {
          OwnerReportToolbarButton(covered: bell)
          Button { bell = true } label: { Image(systemName: "bell.badge") }
            .accessibilityLabel(Text(verbatim: "Daily report"))
            .accessibilityIdentifier("owner-bell")
        }
      } else if customDetailPage && shown {
        ToolbarItemGroup(placement: .topBarTrailing) {
          if let s = section, !s.periods.isEmpty {
            periodMenu(for: s)
          }
          OwnerReportToolbarButton(covered: false)
        }
      } else if let s = section, !s.periods.isEmpty {
        ToolbarItem(placement: .topBarTrailing) {
          periodMenu(for: s)
        }
      }
    }
    // Two switches: a sheet of their height, the whole screen only at the largest text.
    .sheet(isPresented: $bell) { OwnerDelivery().presentationDetents(size.isAccessibilitySize ? [.large] : [.medium]).ownerScreen("sheet report-delivery") }
    .task(id: request) {
      if !hasLoadedNeeds && !(customDetailPage && section != nil && detailRead == request) {
        await load()
      }
    }
    // Another account, a sign-out, the session over: what this screen read goes with it.
    .onChange(of: owner.era) {
      section = nil
      detailRead = nil
    }
    .confirmationDialog(Text(verbatim: "This can't be undone."), isPresented: Binding(get: { asking != nil }, set: { if !$0 { asking = nil } }),
                        titleVisibility: .visible, presenting: asking) { a in
      Button(role: .destructive) { Task { _ = await send(a) } } label: { Text(verbatim: a.label) }
    }
    .ownerScreen("dashboard \(needs ? "needs" : key.isEmpty ? "home" : key)")
  }

  private static let detailKeys: Set<String> = ["doc-gia", "thanh-cong", "nhan-dien-ca", "noi-dung"]

  @ViewBuilder private func detailBody(section s: Owner.Section, draw: OwnerDraw) -> some View {
    if key == "doc-gia", let readers = OwnerReaders(section: s, chartRead: detailChartRead, draw: draw) {
      readers
    } else if key == "thanh-cong", let scoreboard = OwnerScoreboard(section: s, chartRead: detailChartRead, draw: draw) {
      scoreboard
    } else if key == "nhan-dien-ca", let fishId = OwnerFishId(section: s, chartRead: detailChartRead, draw: draw) {
      fishId
    } else if key == "noi-dung", let content = OwnerContent(section: s, chartRead: detailChartRead, draw: draw) {
      content
    } else {
      ForEach(s.blocks.indices, id: \.self) { draw.block(s.blocks[$0]) }
    }
  }

  private func periodMenu(for s: Owner.Section) -> some View {
    Menu {
      Picker(selection: Binding(get: { s.period ?? s.periods[0].key }, set: { period = $0 })) {
        ForEach(s.periods.indices, id: \.self) { Text(verbatim: s.periods[$0].label).tag(s.periods[$0].key) }
      } label: { Text(verbatim: "Period") }
    } label: {
      HStack(spacing: 4) {
        Text(verbatim: s.periods.first { $0.key == s.period }?.label ?? s.periods[0].label)
        Image(systemName: "chevron.up.chevron.down").font(.caption.weight(.semibold))
      }
    }
    .disabled(working)
    .accessibilityLabel(Text(verbatim: "Period"))
    .accessibilityValue(Text(verbatim: s.periods.first { $0.key == s.period }?.label ?? ""))
    .accessibilityIdentifier("owner-period")
  }

  /// The Needs card's page: the overview's needs, read with it.
  private var needs: Bool { key.isEmpty && anchor == OwnerNeeds.anchor }
  private var hasLoadedNeeds: Bool { needs && account.owner.dashboard != nil }

  private func load() async {
    reading?.cancel()
    let t = Task { await read() }
    reading = t
    await t.value
  }

  private func read() async {
    let request = readRequest
    guard request.shown else { return }
    do {
      if key.isEmpty {
        try await account.owner.overview()
      } else {
        let s = try await account.owner.ask { [key] c in
          if let at = request.address { try await c.section(at: at) } else { try await c.section(key, period: request.period) }
        }
        try Task.checkCancellation()
        section = s
        if Self.detailKeys.contains(key) {
          detailRead = request
          detailChartRead = UUID()
        }
      }
      problem = nil
      again = nil
    } catch {
      await failed(error, overview: key.isEmpty) { await load() }
    }
  }

  private func run(_ a: Owner.Action) {
    if a.asks { asking = a } else { Task { _ = await send(a) } }
  }

  /// A button's or a form's request, then the section read again. Whether the server took it (200).
  private func send(_ a: Owner.Action) async -> Bool {
    working = true
    defer { working = false }
    do {
      try await account.owner.ask { try await $0.run(a) }
      await load()
      return true
    } catch {
      await failed(error, overview: false) { _ = await send(a) }
      return false
    }
  }

  /// Says what went wrong, and offers to do it again when that may help soon. A 401 or a 404 takes the section away.
  private func failed(_ e: Error, overview: Bool, retry: @escaping @MainActor () async -> Void) async {
    guard let said = await account.owner.say(e, overview: overview) else { return }
    switch e as? OwnerError {
    case .signedOut?, .notFound?: section = nil
    default: break
    }
    let canRetry = (e as? OwnerError)?.passes == true
    problem = hasLoadedNeeds && canRetry ? "Couldn’t refresh" : said
    again = canRetry ? retry : nil
  }
}

/// Tracks when an in-scroll accessibility heading has scrolled past the inline navigation bar.
private struct InlineTitleScroll: ViewModifier {
  let active: Bool
  let threshold: CGFloat
  @Binding var scrolledPast: Bool

  func body(content: Content) -> some View {
    if #available(iOS 18, *) {
      content.onScrollGeometryChange(for: Bool.self) { g in
        active && (g.contentOffset.y + g.contentInsets.top >= threshold)
      } action: { _, past in
        scrolledPast = past
      }
    } else {
      content
    }
  }
}

/// Reads the dashboard's own window so expanding or collapsing the navigation title cannot move the breakpoint.
private struct DashboardViewport: UIViewRepresentable {
  let onChange: (Bool) -> Void

  func makeUIView(context: Context) -> WindowProbe {
    let view = WindowProbe()
    view.isUserInteractionEnabled = false
    view.onChange = onChange
    return view
  }

  func updateUIView(_ view: WindowProbe, context: Context) {
    view.onChange = onChange
  }

  final class WindowProbe: UIView {
    var onChange: ((Bool) -> Void)?
    private var short: Bool?

    override func didMoveToWindow() {
      super.didMoveToWindow()
      reportHeight()
    }

    override func layoutSubviews() {
      super.layoutSubviews()
      reportHeight()
    }

    private func reportHeight() {
      guard let height = window?.bounds.height, height > 0 else { return }
      // The 874 pt window needs the inline title and tighter bands. The 926 pt window fits the roomy layout.
      let isShort = height < 900
      guard short != isShort else { return }
      short = isShort
      DispatchQueue.main.async { [weak self] in self?.onChange?(isShort) }
    }
  }
}
