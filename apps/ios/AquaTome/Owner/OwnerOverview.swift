import AccountSync
import SwiftUI

/// The overview's first screen, as Design's board has it (board2, 14 Nov; the cards' parts, 15 Nov): when the figures were
/// read, then five cards, each one tap into its page: Needs you, Content, Readers and Shipped side by side, the cost;
/// then every page, grouped. Drawn from the overview's reply as it is: what the board shows and the server doesn't send
/// yet (countries, pages held, the day's spend against its cap) isn't drawn. Its own words in English, as the
/// dashboard's are.
struct OwnerOverview: View {
  let dashboard: Owner.Dashboard
  let draw: OwnerDraw
  let compact: Bool
  @Environment(\.dynamicTypeSize) private var size

  /// The rows of what needs the owner the card shows; the rest are on its page.
  static let needsShown = 3
  private var cardPadding: CGFloat { compact ? 8 : 12 }

  var body: some View {
    let d = dashboard
    VStack(alignment: .leading, spacing: 10) {
      VStack(alignment: .leading, spacing: compact ? 6 : 10) {
        if let at = d.asOf {
          Text(verbatim: Self.read(at, tz: d.tz)).font(.subheadline).foregroundStyle(.secondary)
            .padding(.horizontal, 4).padding(.top, compact || size.isAccessibilitySize ? 0 : -10)
        }
        needsCard(d)
        if let p = d.publishing { pagesCard(p, d) }
        if size.isAccessibilitySize {
          readersCard(d)
          shippedCard(d)
        } else {
          Grid(horizontalSpacing: 10) { GridRow { readersCard(d); shippedCard(d) } }
        }
        costCard(d)
      }
      if !d.pages.isEmpty {
        Text(verbatim: "Everything else".uppercased()).font(.footnote).foregroundStyle(.secondary)
          .padding(.horizontal, 16).padding(.top, 8)
          .accessibilityAddTraits(.isHeader)
        VStack(alignment: .leading, spacing: 0) {
          ForEach(d.pages.indices, id: \.self) { g in
            Text(verbatim: d.pages[g].name.uppercased()).font(.footnote).foregroundStyle(.secondary)
              .padding(.horizontal, 16).padding(.top, g == 0 ? 12 : 18).padding(.bottom, 2)
              .accessibilityAddTraits(.isHeader)
            ForEach(d.pages[g].pages.indices, id: \.self) { i in
              let p = d.pages[g].pages[i]
              if i > 0 { Divider().padding(.leading, 16) }
              draw.go(p.to, AnyView(OwnerRow(title: p.title, figure: p.figure, tone: p.tone, chevron: true)), "owner-page")
            }
          }
        }
        .padding(.bottom, 4)
        .ownerCard(padded: false)
      }
    }
  }

  /// When the figures were read, in the dashboard's zone: "Saturday 7 Nov · figures as of 9:41".
  static func read(_ at: Date, tz: String) -> String {
    let f = DateFormatter()
    f.locale = Locale(identifier: "en_GB")
    f.timeZone = TimeZone(identifier: tz) ?? .current
    f.dateFormat = "EEEE d MMM"
    let day = f.string(from: at)
    f.dateFormat = "H:mm"
    return day + " · figures as of " + f.string(from: at)
  }

  // MARK: The cards

  /// A card: its name and a chevron, then what it shows; the whole card one tap into its page (`needs`: the needs' own),
  /// said as one.
  private func card<Content: View>(_ name: Text, _ id: String, said: String, to: Owner.Destination?, needs: Bool = false, details: String = "",
                                   @ViewBuilder _ content: () -> Content) -> AnyView {
    let v = VStack(alignment: .leading, spacing: 4) {
      HStack(alignment: .firstTextBaseline) {
        name.font(.subheadline.weight(.semibold))
        Spacer(minLength: 4)
        if to != nil || needs { OwnerRow.chevron }
      }
      content()
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    .ownerCard(verticalPadding: cardPadding, minHeight: compact ? 44 : nil)
    .contentShape(.rect)
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(Text(verbatim: said))
    .accessibilityValue(Text(verbatim: details))
    guard needs else { return draw.go(to, AnyView(v), id) }
    return AnyView(NavigationLink(value: OwnerRoute(key: "", anchor: OwnerNeeds.anchor)) { v }.buttonStyle(.plain).accessibilityIdentifier(id))
  }

  private func figure(_ value: String) -> Text { Text(verbatim: value).font(.title.bold()).monospacedDigit() }

  /// A change: its figure ("+12%", the words' first) in its tone (plain or muted: secondary), the rest secondary.
  private func change(_ c: Owner.Chip) -> Text {
    let figure = c.text.prefix { $0 != " " }, rest = c.text.dropFirst(figure.count)
    return Text(verbatim: String(figure)).foregroundStyle(c.tone == .plain || c.tone == .muted ? Color.secondary : c.tone.color)
      + Text(verbatim: String(rest)).foregroundStyle(.secondary)
  }

  /// What the Readers card's figure counts, as the contract's `answers.figures` do.
  static let thisWeek = "this week"

  /// What needs the owner, most pressing first, each a dot in its tone over its line; the rest counted. Nothing: the
  /// all-clear line, and the owner's last action under it. Opens every one of them on a page of its own.
  private func needsCard(_ d: Owner.Dashboard) -> AnyView {
    let tile = d.tiles.first { $0.key == "needs" }
    let label = tile?.label ?? "Needs you"
    let entries = OwnerNeeds.ordered(d.needs)
    let ordered = entries.map { ($0, OwnerNeeds.tone($0)) }
    let tone: Owner.Tone = ordered.isEmpty ? .good : ordered.first?.1 ?? .plain
    var name = Text(verbatim: "")
    if tone == .good { name = Text(Image(systemName: "checkmark.circle.fill")).foregroundStyle(tone.color) + Text(verbatim: " ") }
    else if tone != .plain { name = Text(Image(systemName: "exclamationmark.triangle.fill")) + Text(verbatim: " ") }
    name = name + Text(verbatim: label)
    if !entries.isEmpty && !size.isAccessibilitySize {
      name = name + Text(verbatim: " · \(entries.count)").foregroundStyle(.secondary)
    }
    let shown = ordered.prefix(Self.needsShown), more = entries.count - shown.count
    let head = OwnerDraw.said(label, entries.isEmpty ? d.needsEmpty : String(entries.count), tone.said)
    let lines = shown.map { OwnerDraw.said($0.0.text, $0.0.sub, $0.1.said) }
    let rest: String? = more > 0 ? "\(more) more" : nil
    let lastAction = entries.isEmpty ? d.lastAction.map { OwnerDraw.said($0.title, $0.figure) } : nil
    let said = ([head] + lines + [rest, lastAction].compactMap { $0 }).joined(separator: ", ")
    return card(name, "owner-card-needs", said: said, to: nil, needs: true) {
      if d.needs.isEmpty {
        Text(verbatim: d.needsEmpty).font(.subheadline)
        if let a = d.lastAction { Text(verbatim: a.title + (a.figure.map { " · " + $0 } ?? "")).font(.footnote).foregroundStyle(.secondary) }
      } else {
        VStack(alignment: .leading, spacing: 0) {
          if size.isAccessibilitySize {
            Text(verbatim: entries.count == 1 ? "1 item" : "\(entries.count) items")
              .font(.footnote).foregroundStyle(.secondary)
          }
          ForEach(Array(shown.enumerated()), id: \.offset) { i, entry in
            let (n, tone) = entry
            if i > 0 { Divider() }
            HStack(alignment: .firstTextBaseline, spacing: 10) {
              Image(systemName: "circle.fill").font(.system(size: 8)).foregroundStyle(tone.color).frame(width: 12)
              VStack(alignment: .leading, spacing: 1) {
                Text(verbatim: n.text).font(.subheadline.weight(.semibold)).lineLimit(size.isAccessibilitySize ? 3 : 1)
                if let sub = n.sub { Text(verbatim: sub).font(.footnote).foregroundStyle(.secondary).lineLimit(size.isAccessibilitySize ? nil : 1) }
              }
            }
            .padding(.vertical, size.isAccessibilitySize ? 6 : 3)
          }
          if more > 0 { Text(verbatim: "\(more) more").font(.footnote).foregroundStyle(.secondary).padding(.leading, 22).padding(.top, 2) }
        }
      }
    }
  }

  /// New pages by kind: the four kinds' totals added up, what today has added so far, then a line a kind: its name, its
  /// last seven days as small bars, its total and today's.
  private func pagesCard(_ p: Owner.Publishing, _ d: Owner.Dashboard) -> AnyView {
    let order = ["fish", "videoGuide", "guide", "plant"]
    let kinds = order.compactMap { key in p.kinds.first { $0.key == key } }
      + p.kinds.filter { !order.contains($0.key) }
    let hasAllKinds = order.allSatisfy { key in kinds.contains { $0.key == key } }
    let totals = kinds.compactMap { $0.total.flatMap(Self.count) }
    let total = hasAllKinds && totals.count == kinds.count ? totals.reduce(0, +) : nil
    let dates = Set(kinds.map(Self.openDay))
    let amounts = kinds.compactMap(\.openChange)
    let amount = hasAllKinds && dates.count == 1 && amounts.count == kinds.count ? amounts.reduce(0, +) : nil
    let openDate = dates.count == 1 ? dates.compactMap { $0 }.first : nil
    let dashboardDate = d.asOf.map { Self.dateKey($0, tz: d.tz) }
    let suffix = Self.publishingSuffix(openDate, dashboardDate: dashboardDate)
    let unavailable = Self.publishingUnavailable(openDate, dashboardDate: dashboardDate)
    let window = kinds.compactMap(\.bars).first
    let title = "Content · pages written"
    let head = OwnerDraw.said(title, total.map { Self.written($0) + " written" } ?? "Written total unavailable",
                             amount.map { Self.signed($0) + suffix } ?? unavailable)
    let lines = kinds.map { kind in
      OwnerDraw.said(Self.kindLabel(kind), kind.total ?? "total unavailable",
                    kind.openChange.map { Self.signed($0) + Self.publishingSuffix(Self.openDay(kind), dashboardDate: dashboardDate) })
    }
    let said = ([head] + lines).joined(separator: ", ")
    let trends = kinds.compactMap(Self.trendDetails).joined(separator: ". ")
    let name = Text(verbatim: "Content") + Text(verbatim: " · pages written").foregroundStyle(.secondary)
    return card(name, "owner-card-pages", said: said, to: section("noi-dung", d), details: trends) {
      let summary = ViewThatFits(in: .horizontal) {
        HStack(alignment: .firstTextBaseline) {
          publishingTotal(total)
          Spacer(minLength: 4)
          publishingAmount(amount, suffix: suffix, unavailable: unavailable)
        }
        VStack(alignment: .leading, spacing: 2) {
          publishingTotal(total)
          publishingAmount(amount, suffix: suffix, unavailable: unavailable)
        }
      }
      summary
      if size.isAccessibilitySize {
        VStack(alignment: .leading, spacing: 10) {
          ForEach(kinds.indices, id: \.self) { i in
            let k = kinds[i]
            VStack(alignment: .leading, spacing: 4) {
              HStack(alignment: .firstTextBaseline) { kindName(k); Spacer(minLength: 8); kindTotal(k); kindToday(k) }
              kindBars(k)
            }
          }
          if let window {
            days(window.days, in: Self.week(window))
            Text(verbatim: Self.written).font(.caption2).foregroundStyle(.secondary).accessibilityHidden(true)
          }
        }
        .padding(.top, 4)
      } else {
        Grid(alignment: .bottomLeading, horizontalSpacing: 8, verticalSpacing: 6) {
          ForEach(kinds.indices, id: \.self) { i in
            let k = kinds[i]
            GridRow {
              kindName(k)
              kindBars(k)
              kindTotal(k).gridColumnAlignment(.trailing)
              kindToday(k).gridColumnAlignment(.trailing)
            }
          }
          if let window {
            GridRow {
              Text(verbatim: Self.written).font(.caption2).foregroundStyle(.secondary).lineLimit(1).accessibilityHidden(true)
              days(window.days, in: Self.week(window))
            }
          }
        }
        .padding(.top, 4)
      }
    }
  }

  private func kindName(_ k: Owner.PublishingKind) -> some View {
    Text(verbatim: Self.kindLabel(k)).font(.footnote).foregroundStyle(.secondary).lineLimit(size.isAccessibilitySize ? nil : 1)
      .fixedSize(horizontal: false, vertical: true)
  }

  private func kindBars(_ k: Owner.PublishingKind) -> some View {
    let r: Range<Int> = k.bars.map(Self.week) ?? 0..<0
    var open: Int?
    if let t = k.bars?.today, r.contains(t) { open = t - r.lowerBound }
    return OwnerSmallBars(values: k.bars.map { Array($0.values[r]) } ?? [], open: open)
      .frame(maxWidth: .infinity)
  }

  private func kindTotal(_ k: Owner.PublishingKind) -> some View {
    Text(verbatim: k.total ?? "—").font(.subheadline.weight(.semibold)).monospacedDigit()
      .foregroundStyle(k.total == nil ? Color.secondary : Color.primary)
  }

  private func kindToday(_ k: Owner.PublishingKind) -> some View {
    let t = k.openChange
    return Text(verbatim: t.map(Self.signed) ?? "").font(.footnote).monospacedDigit()
      .foregroundStyle(Self.publishingTone(t ?? 0))
      .frame(minWidth: 28, alignment: .trailing)
  }

  private static func kindLabel(_ kind: Owner.PublishingKind) -> String {
    switch kind.key {
    case "fish": kind.label.hasPrefix("Fish") ? "Fish" : "Species"
    case "videoGuide": "Video guides"
    case "guide": "Guides"
    case "plant": "Plants"
    default: kind.label
    }
  }

  @ViewBuilder private func publishingTotal(_ total: Int?) -> some View {
    if let total {
      figure(Self.written(total)) + Text(verbatim: " written").font(.subheadline.weight(.semibold)).foregroundStyle(.secondary)
    } else {
      Text(verbatim: "Written total unavailable").font(.footnote).foregroundStyle(.secondary)
    }
  }

  private static func publishingSuffix(_ date: String?, dashboardDate: String?) -> String {
    guard let date else { return " on the open day" }
    if date == dashboardDate { return " today" }
    return " on " + day(date, format: "EEE d MMM")
  }

  private static func publishingUnavailable(_ date: String?, dashboardDate: String?) -> String {
    guard let date else { return "Daily total unavailable" }
    if date == dashboardDate { return "Today’s total unavailable" }
    return "Total unavailable for " + day(date, format: "EEE d MMM")
  }

  @ViewBuilder private func publishingAmount(_ amount: Int?, suffix: String, unavailable: String) -> some View {
    if let amount {
      (Text(verbatim: Self.signed(amount)).foregroundStyle(Self.publishingTone(amount))
       + Text(verbatim: suffix).foregroundStyle(.secondary)).font(.footnote)
    } else {
      Text(verbatim: unavailable).font(.footnote).foregroundStyle(.secondary)
    }
  }

  private static func trendDetails(_ kind: Owner.PublishingKind) -> String? {
    guard let bars = kind.bars, !bars.readouts.isEmpty else { return nil }
    let entries = week(bars).map { i in
      let entry = bars.readouts[i]
      return OwnerDraw.said(entry.detail, entry.title)
    }
    return "\(kindLabel(kind)): " + entries.joined(separator: ". ")
  }

  /// The week's first day and its last, under the bars.
  private func days(_ all: [String], in r: Range<Int>) -> some View {
    HStack {
      Text(verbatim: all.indices.contains(r.lowerBound) ? Self.day(all[r.lowerBound]) : "")
      Spacer()
      Text(verbatim: all.indices.contains(r.upperBound - 1) ? Self.day(all[r.upperBound - 1]) : "")
    }
    .font(.caption2).foregroundStyle(.secondary)
    .accessibilityHidden(true)
  }

  /// Readers this week against the same point last week; without them, why not.
  private func readersCard(_ d: Owner.Dashboard) -> AnyView {
    let f = d.answers?.figures.first { $0.label == "Readers" }, tile = d.tiles.first { $0.key == "answers" }
    let name = f?.label ?? "Readers"
    let unavailable = "Reader count unavailable"
    let beaconDown = tile?.tone == .bad
    let beaconNeed = d.needs.first {
      if $0.kind == "failed", case .section("thanh-cong", _)? = $0.to { return true }
      return false
    }
    let to = f == nil && beaconDown ? beaconNeed?.to ?? section("thanh-cong", d) : section("doc-gia", d)
    let line = f?.delta?.text ?? (f == nil && beaconDown ? tile?.sub : nil)
    let tone = f?.delta?.tone.said ?? (f == nil && beaconDown ? tile?.tone.said : nil)
    let said = OwnerDraw.said(name, f?.value ?? unavailable, f == nil ? nil : Self.thisWeek, line, tone, f?.sub)
    return card(Text(verbatim: name), "owner-card-readers", said: said, to: to) {
      if let f { figure(f.value) }
      else { Text(verbatim: unavailable).font(.subheadline.weight(.semibold)).foregroundStyle(.secondary) }
      Group {
        if let f {
          // The contract's readers are this week's so far; the change's figure in its tone, its words grey (the board).
          Text(verbatim: Self.thisWeek + (f.delta == nil ? "" : " · ")).foregroundStyle(.secondary) + (f.delta.map(change) ?? Text(verbatim: ""))
          if let s = f.sub { Text(verbatim: s).foregroundStyle(.secondary) }
        } else if beaconDown, let line {
          Text(verbatim: line).foregroundStyle(Owner.Tone.bad.color)
        }
      }
      .font(.footnote)
    }
  }

  /// Changes shipped in the last 24 hours, by where, and the newest in its words.
  private func shippedCard(_ d: Owner.Dashboard) -> AnyView {
    let tile = d.tiles.first { $0.key == "shipped" }, newest = d.shipped?.lines.first?.text
    let name = "Shipped, 24 h"
    let to = d.shipped?.more?.to ?? section("thay-doi", d)
    return card(Text(verbatim: name), "owner-card-shipped", said: OwnerDraw.said(name, tile?.value, tile?.sub, newest), to: to) {
      if let v = tile?.value { figure(v) }
      if let s = tile?.sub { Text(verbatim: s).font(.footnote).foregroundStyle(.secondary) }
      if let newest {
        Text(verbatim: newest).font(.footnote).fixedSize(horizontal: false, vertical: true).padding(.top, 2)
      }
    }
  }

  /// What the server counts of the cost, on one row: its figure and what it's made of. Opens the keys' page.
  private func costCard(_ d: Owner.Dashboard) -> AnyView {
    let tile = d.tiles.first { $0.key == "cost" }
    let to: Owner.Destination?
    if case .section(let k, _)? = d.costs?.keys?.to { to = .section(k, anchor: nil) }
    else { to = section("nhan-dien-ca", d) }
    guard let tile else { return AnyView(EmptyView()) }
    let said = OwnerDraw.said(tile.label, tile.value, tile.sub)
    let row = HStack(alignment: .firstTextBaseline, spacing: compact ? 4 : 10) {
      Text(verbatim: tile.label).font(.subheadline.weight(.semibold))
      Text(verbatim: tile.value).font(.subheadline.weight(.semibold)).monospacedDigit()
      if let s = tile.sub { Text(verbatim: s).font(.footnote).foregroundStyle(.secondary) }
      Spacer(minLength: 4)
      if to != nil { OwnerRow.chevron }
    }
    let v = ViewThatFits(in: .horizontal) {
      if !size.isAccessibilitySize { row }
      HStack(alignment: .top) {
        VStack(alignment: .leading, spacing: 2) {
          Text(verbatim: tile.label).font(.subheadline.weight(.semibold))
          (Text(verbatim: tile.value).font(.subheadline.weight(.semibold)).monospacedDigit()
            + Text(verbatim: tile.sub.map { "  " + $0 } ?? "").font(.footnote).foregroundStyle(.secondary))
        }
        Spacer(minLength: 4)
        if to != nil { OwnerRow.chevron }
      }
    }
    .ownerCard(verticalPadding: cardPadding, minHeight: compact ? 44 : nil)
    .contentShape(.rect)
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(Text(verbatim: said))
    return draw.go(to, AnyView(v), "owner-card-cost")
  }

  /// A section the overview lists, by its key.
  private func section(_ key: String, _ d: Owner.Dashboard) -> Owner.Destination? {
    d.name(of: key) == nil ? nil : .section(key, anchor: nil)
  }

  // MARK: Figures

  /// What a day's bar counts (the board's words): that night's count less the night before, held pages too.
  static let written = "written a day"

  /// The last seven days of a kind's bars, up to today (or the last).
  static func week(_ b: Owner.Bars) -> Range<Int> {
    let end = (b.today ?? b.values.count - 1) + 1
    return max(0, end - 7)..<end
  }

  private static func publishingTone(_ amount: Int) -> Color {
    if amount < 0 { return Owner.Tone.bad.color }
    return amount > 0 ? Owner.Tone.good.color : .secondary
  }

  private static func openDay(_ kind: Owner.PublishingKind) -> String? {
    guard let bars = kind.bars, let i = bars.today, bars.days.indices.contains(i) else { return nil }
    return bars.days[i]
  }

  private static func dateKey(_ date: Date, tz: String) -> String {
    let f = DateFormatter()
    f.locale = Locale(identifier: "en_US_POSIX")
    f.timeZone = TimeZone(identifier: tz) ?? .current
    f.dateFormat = "yyyy-MM-dd"
    return f.string(from: date)
  }

  /// A count the server wrote as a tile's value ("2,503"); nil for anything else.
  static func count(_ s: String) -> Int? {
    let digits = s.replacingOccurrences(of: ",", with: "")
    return !digits.isEmpty && digits.allSatisfy(\.isASCII) ? Int(digits) : nil
  }

  static func written(_ n: Int) -> String { n.formatted(.number.locale(Locale(identifier: "en_US"))) }
  static func signed(_ n: Int) -> String { n > 0 ? "+" + written(n) : written(n) }

  /// A bar's day, "2026-11-08", as "Sun 8".
  static func day(_ s: String, format: String = "EEE d") -> String {
    let f = DateFormatter()
    f.locale = Locale(identifier: "en_GB")
    f.timeZone = TimeZone(identifier: "UTC")
    f.dateFormat = "yyyy-MM-dd"
    guard let d = f.date(from: s) else { return "" }
    f.dateFormat = format
    return f.string(from: d)
  }
}

/// Every thing that needs the owner, on a page of its own (from the Needs card): its icon by kind, level with its title
/// (which wraps in full at accessibility sizes), the line under it (the pages, or the source) and the readers' photos
/// waiting as thumbnails, as the site draws them (the Design Lead, 9 Nov), each opening where it's dealt with.
/// Nothing: one line that says so, and the owner's last action under it, opening the section it was in.
struct OwnerNeeds: View {
  let dashboard: Owner.Dashboard
  let draw: OwnerDraw
  @Environment(\.dynamicTypeSize) private var size

  /// Its route's anchor on the overview's key.
  static let anchor = "needs"

  var body: some View {
    let d = dashboard
    if d.needs.isEmpty {
      VStack(alignment: .leading, spacing: 8) {
        Label { Text(verbatim: d.needsEmpty) } icon: { Image(systemName: "checkmark.circle.fill").foregroundStyle(.green) }
          .ownerCard()
          .accessibilityIdentifier("owner-needs-empty")
        if let a = d.lastAction {
          draw.go(a.to, AnyView((Text(verbatim: a.title).foregroundStyle(a.to == nil ? Color.secondary : OwnerChart.green)
                                 + Text(verbatim: a.figure.map { " · " + $0 } ?? "").foregroundStyle(.secondary))
            .font(.subheadline)
            .padding(.horizontal, 4)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(Text(verbatim: OwnerDraw.said(a.title, a.figure)))), "owner-last-action")
        }
      }
    } else {
      VStack(alignment: .leading, spacing: 0) {
        let ordered = Self.ordered(d.needs)
        ForEach(ordered.indices, id: \.self) { i in
          let n = ordered[i]
          let tone = Self.tone(n)
          if i > 0 { Divider().padding(.leading, 16) }
          draw.go(n.to, AnyView(HStack(spacing: 12) {
            HStack(alignment: .firstTextBaseline, spacing: 12) {
              Image(systemName: Self.icon(n.kind)).font(.title3).foregroundStyle(tone.color)
                .dynamicTypeSize(...DynamicTypeSize.large)
                .frame(width: 28).accessibilityHidden(true)
              VStack(alignment: .leading, spacing: 2) {
                Text(verbatim: n.text).lineLimit(size.isAccessibilitySize ? nil : 1)
                  .fixedSize(horizontal: false, vertical: true)
                if let sub = n.sub { Text(verbatim: sub).font(.subheadline).foregroundStyle(.secondary) }
                if !size.isAccessibilitySize, !n.photos.isEmpty {
                  HStack(spacing: 4) { ForEach(n.photos.prefix(2).indices, id: \.self) { OwnerImage(src: n.photos[$0]).frame(width: 36, height: 36) } }
                    .padding(.top, 4)
                }
              }
              .frame(maxWidth: .infinity, alignment: .leading)
            }
            if n.to != nil { OwnerRow.chevron }
          }
          .padding(.horizontal, 16).padding(.vertical, 11)
          .contentShape(.rect)
          .accessibilityElement(children: .ignore)
          .accessibilityLabel(Text(verbatim: OwnerDraw.said(n.text, n.sub, tone.said)))), "owner-need")
        }
      }
      .ownerCard(padded: false)
    }
  }

  /// Earlier dashboard replies classified a source's browser check as an engine fault.
  static func tone(_ need: Owner.Need) -> Owner.Tone {
    need.kind == "engine" && need.text.hasSuffix("browser check") ? .wait : need.tone
  }

  static func ordered(_ needs: [Owner.Need]) -> [Owner.Need] {
    needs.filter { tone($0) == .bad } + needs.filter { tone($0) != .bad }
  }

  static func icon(_ kind: String) -> String {
    switch kind {
    case "comments": "bubble.left.fill"
    case "photos": "person.2.fill"
    case "key": "key.fill"
    case "spend": "dollarsign.circle.fill"
    case "moderation": "checkmark.shield.fill"
    case "failed": "xmark.octagon.fill"
    default: "exclamationmark.triangle.fill"
    }
  }
}
