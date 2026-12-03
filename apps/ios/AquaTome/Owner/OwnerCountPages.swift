import AccountSync
import SwiftUI

/// Accounts and Affiliate share the same one-series chart. Replies outside these section shapes keep the block renderer.
struct OwnerCountPages: View {
  private enum Figures {
    case accounts(Owner.Figure, recent: Owner.Figure, synced: Owner.Figure, signedIn: Owner.Figure, methods: Owner.Table)
    case affiliate(Int, shops: Owner.Table, shopTotal: Double?, pages: Owner.Table, products: AffiliateProducts.Snapshot)
  }

  private let figures: Figures
  private let chart: Owner.Chart
  private let explanation: String
  private let chartRead: UUID
  private let draw: OwnerDraw
  @Environment(\.dynamicTypeSize) private var size

  init?(key: String, section: Owner.Section, chartRead: UUID, draw: OwnerDraw) {
    let blocks = section.blocks
    let chart: Owner.Chart
    let figures: Figures
    let explanation: String
    switch key {
    case "tai-khoan":
      guard blocks.count == 6,
            case .note(let note, .plain) = blocks[0],
            case .figures(let items) = blocks[1], items.count == 4,
            let accounts = items.first(where: { $0.label == "Accounts" }),
            let recent = items.first(where: { $0.label == "New accounts · 7 days" }),
            let synced = items.first(where: { $0.label == "With synced tanks" }),
            let signedIn = items.first(where: { $0.label == "Signed in now" }),
            accounts.sub == nil, accounts.delta == nil, accounts.meter == nil, recent.sub == nil, recent.meter == nil,
            case .heading("By day", _, nil) = blocks[2],
            case .chart(let daily) = blocks[3], daily.series.first?.label == "New accounts",
            case .heading("How they sign in", _, nil) = blocks[4],
            case .table(let methods) = blocks[5], CountRows.accepts(methods, columns: ["Sign-in", "Accounts"]) else { return nil }
      chart = daily
      figures = .accounts(accounts, recent: recent, synced: synced, signedIn: signedIn, methods: methods)
      explanation = note
    case "affiliate":
      guard blocks.count >= 8,
            case .note(let note, .plain) = blocks[0],
            case .heading("By day", _, nil) = blocks[1],
            case .chart(let daily) = blocks[2], let last = daily.today,
            let values = daily.series.first?.values, daily.series.first?.label == "Clicks",
            values.count == daily.count, last == values.count - 1,
            values.allSatisfy({ $0.map { $0 >= 0 && Int(exactly: $0) != nil } == true }),
            let total = Int(exactly: values.compactMap { $0 }.reduce(0, +)),
            case .heading("By shop · 14 days", _, nil) = blocks[3],
            case .table(let shops) = blocks[4], CountRows.accepts(shops, columns: ["Shop · group", "Clicks"]),
            case .heading("Pages that send the most · 14 days", _, nil) = blocks[5],
            case .table(let pages) = blocks[6], CountRows.accepts(pages, columns: ["Page", "Clicks"]),
            let products = AffiliateProducts.Snapshot(blocks.dropFirst(7)) else { return nil }
      let listed = shops.rows.compactMap { CountRows.count($0[1].title) }.reduce(0, +)
      // The shop query caps the result at 30 groups. At the cap, use the uncapped daily counts for the same 14 days.
      let recent = values.suffix(14).compactMap { $0 }.reduce(0, +)
      let shopTotal: Double? = shops.rows.count < 30 ? listed : (recent >= listed ? recent : nil)
      chart = daily
      figures = .affiliate(total, shops: shops, shopTotal: shopTotal, pages: pages, products: products)
      explanation = note
    default:
      return nil
    }
    guard chart.count == 30, chart.series.count == 1, chart.whole == nil, chart.unit == nil else { return nil }
    self.figures = figures
    self.chart = chart
    self.explanation = explanation
    self.chartRead = chartRead
    self.draw = draw
  }

  var body: some View {
    if let today = chart.today, chart.readouts.indices.contains(today) {
      let day = chart.readouts[today].detail
      let prefix = draw.key == "affiliate" ? "The last 30 days · " : ""
      Text(verbatim: prefix + day.replacingOccurrences(of: ", so far", with: " so far"))
        .font(.subheadline).foregroundStyle(.secondary)
    }
    switch figures {
    case let .accounts(accounts, recent, synced, signedIn, methods):
      let change = recent.value + " new in 7 days"
      let delta = recent.delta
      let comparisonSuffix = " vs the 7 days before"
      let comparesWeeks = delta?.text.hasSuffix(comparisonSuffix) == true
      let trend = delta.map { comparesWeeks ? String($0.text.dropLast(comparisonSuffix.count)) : $0.text }
      summaryText("Accounts", value: accounts.value, unit: nil, detail: trend.map { change + ", " + $0 } ?? change,
                  tone: delta?.tone ?? .plain, comparison: comparesWeeks ? "on the 7 days before" : nil)
        .ownerCard()
      let small = [synced, signedIn]
      let layout = size.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: .leading, spacing: 10))
        : AnyLayout(HStackLayout(alignment: .top, spacing: 10))
      layout {
        ForEach(small.indices, id: \.self) { i in OwnerFigures(items: [small[i]]).ownerCard() }
      }
      OwnerChart(chart: chart, sectionTitle: "New accounts by day", includesPreviousDay: true).ownerCard().id(chartRead)
      CountRows(title: "How they sign in", table: methods, total: CountRows.count(accounts.value), suffix: "", draw: draw)
    case let .affiliate(total, shops, shopTotal, pages, products):
      VStack(alignment: .leading, spacing: 10) {
        summaryText("Clicks to the shops", value: total.formatted(.number.locale(Locale(identifier: "en_US"))),
                    unit: "in 30 days", detail: nil, tone: .plain)
        OwnerChart(chart: chart, titled: false, sectionTitle: "Clicks by day").id(chartRead)
      }
      .ownerCard()
      CountRows(title: "By shop · 14 days", table: shops, total: shopTotal, suffix: " clicks", draw: draw)
      CountRows(title: "Pages that send the most · 14 days", table: pages, total: nil, suffix: " clicks", draw: draw)
      AffiliateProducts(snapshot: products)
    }
    VStack(alignment: .leading, spacing: 6) {
      Text(verbatim: "How it's counted").font(.subheadline.weight(.semibold)).accessibilityAddTraits(.isHeader)
        .accessibilityIdentifier("owner-counting")
      Text(verbatim: explanation).font(.footnote).foregroundStyle(.secondary)
    }
    .ownerCard()
  }

  private func summaryText(_ title: String, value: String, unit: String?, detail: String?, tone: Owner.Tone,
                           comparison: String? = nil) -> some View {
    VStack(alignment: .leading, spacing: 6) {
      Text(verbatim: title).font(.subheadline.weight(.semibold))
      Text(verbatim: value).font(.title.bold()).monospacedDigit()
        + Text(verbatim: unit.map { " " + $0 } ?? "").font(.subheadline.weight(.semibold)).foregroundStyle(.secondary)
      if let detail {
        let trend = Text(verbatim: detail).foregroundStyle(tone == .plain ? Color.secondary : tone.color)
        let qualification = Text(verbatim: comparison.map { " " + $0 } ?? "").foregroundStyle(.secondary)
        (trend + qualification).font(.footnote)
      }
    }
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(Text(verbatim: OwnerDraw.said(title, value, unit, detail, comparison, tone.said)))
    .accessibilityIdentifier("owner-figure")
  }
}

private struct CountRows: View {
  let title: String
  let table: Owner.Table
  let total: Double?
  let suffix: String
  let draw: OwnerDraw

  static func accepts(_ table: Owner.Table, columns: [String]) -> Bool {
    table.columns == columns && table.id == nil && table.next == nil && table.folded == nil && table.figure == nil
      && table.count == nil
      && table.rows.allSatisfy { cells in
        cells.count == 2 && cells[0].tone == .plain && cells[1].tone == .plain && cells[1].text == nil
          && cells[1].to == nil && count(cells[1].title) != nil
      }
  }

  static func count(_ text: String) -> Double? {
    guard let n = Int(text.replacingOccurrences(of: ",", with: "")), n >= 0 else { return nil }
    return Double(n)
  }

  var body: some View {
    Text(verbatim: title.uppercased()).font(.footnote).foregroundStyle(.secondary)
      .accessibilityAddTraits(.isHeader).padding(.horizontal, 16).padding(.top, 8)
    VStack(spacing: 0) {
      if table.rows.isEmpty, let empty = table.empty {
        Text(verbatim: empty).foregroundStyle(.secondary).frame(maxWidth: .infinity, alignment: .leading)
          .padding(.horizontal, 16).padding(.vertical, 11)
      }
      ForEach(table.rows.indices, id: \.self) { i in
        if i > 0 { Divider().padding(.leading, 16) }
        row(table.rows[i])
      }
    }
    .ownerCard(padded: false).clipShape(.rect(cornerRadius: 14))
  }

  private func row(_ cells: [Owner.Link]) -> some View {
    let first = cells[0]
    let count = Self.count(cells[1].title) ?? 0
    let share = total.flatMap { $0 > 0 && count <= $0 ? count / $0 : nil }
    let row = OwnerRow(title: first.title, text: first.text, figure: cells[1].title + suffix, tone: .plain)
      .background(alignment: .leading) {
        if let share {
          GeometryReader { frame in
            Rectangle().fill(OwnerChart.green.opacity(0.14)).frame(width: frame.size.width * CGFloat(share))
          }
        }
      }
      .accessibilityValue(Text(verbatim: share.map { "\(Int(($0 * 100).rounded()))%" } ?? ""))
    return draw.go(first.to, AnyView(row), "")
  }
}

private struct AffiliateProducts: View {
  enum Snapshot {
    case legacy(String)
    case checked(working: String, gone: String, when: String)

    init?(_ blocks: ArraySlice<Owner.Block>) {
      let parts = Array(blocks)
      if parts.count == 1, case .note(let note, .plain) = parts[0], note.hasPrefix("Products:") {
        self = .legacy(note)
        return
      }
      let prefix = "Last checked: "
      guard parts.count == 3, case .heading("Product links", _, "product-links") = parts[0],
            case .table(let table) = parts[1], table.columns == ["Status", "Links"],
            table.id == nil, table.next == nil, table.folded == nil, table.count == nil,
            table.rows.count == 2, table.rows.allSatisfy({ cells in
              cells.count == 2 && cells.allSatisfy { $0.to == nil && $0.text == nil }
                && cells[0].tone == .plain && CountRows.count(cells[1].title) != nil
            }),
            table.rows[0][0].title == "Working", table.rows[0][1].tone == .plain,
            table.rows[1][0].title == "Gone", table.rows[1][1].tone == .bad,
            case .note(let checked, .plain) = parts[2], checked.hasPrefix(prefix) else { return nil }
      self = .checked(working: table.rows[0][1].title, gone: table.rows[1][1].title,
                      when: String(checked.dropFirst(prefix.count)))
    }
  }

  let snapshot: Snapshot
  @Environment(\.dynamicTypeSize) private var size

  var body: some View {
    Text(verbatim: "PRODUCT LINKS").font(.footnote).foregroundStyle(.secondary)
      .accessibilityAddTraits(.isHeader).padding(.horizontal, 16).padding(.top, 8).id("product-links")
    switch snapshot {
    case .legacy(let note):
      Text(verbatim: note).font(.footnote).foregroundStyle(.secondary).ownerCard()
    case .checked(let working, let gone, let when):
      VStack(spacing: 0) {
        row("Working", count: working)
        Divider().padding(.leading, 16)
        row("Gone", detail: when == "never" ? "Never checked" : "checked " + when, count: gone, colour: .orange)
      }
      .ownerCard(padded: false)
    }
  }

  private func row(_ title: String, detail: String? = nil, count: String, colour: Color = .primary) -> some View {
    let words = VStack(alignment: .leading, spacing: 2) {
      Text(verbatim: title)
      if let detail { Text(verbatim: detail).font(.subheadline).foregroundStyle(.secondary) }
    }
    let number = Text(verbatim: count).monospacedDigit().foregroundStyle(colour)
    let layout = size.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: .leading, spacing: 4))
      : AnyLayout(HStackLayout(alignment: .firstTextBaseline, spacing: 8))
    return layout {
      words.frame(maxWidth: .infinity, alignment: .leading)
      number
    }
    .padding(.horizontal, 16).padding(.vertical, 11)
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(Text(verbatim: OwnerDraw.said(title, detail, count)))
  }
}
