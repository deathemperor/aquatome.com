import AccountSync
import SwiftUI

/// Readers' first figures and chart are drawn together. Unknown replies still use the section's ordinary block renderer.
struct OwnerReaders: View {
  let chart: Owner.Chart
  let tabs: Owner.Figure
  let readers: Owner.Figure
  let explanations: [String]
  let anchor: String?
  let chartRead: UUID
  private let remaining: [Part]
  let draw: OwnerDraw

  init?(section: Owner.Section, chartRead: UUID, draw: OwnerDraw) {
    let blocks = section.blocks
    guard blocks.count >= 4,
          case .note(let explanation, .plain) = blocks[0],
          case .figures(let figures) = blocks[1],
          figures.count == 2,
          let tabs = figures.first(where: { $0.label == "Tabs" }),
          let readers = figures.first(where: { $0.label == "Readers" }),
          tabs.sub == nil, tabs.meter == nil, tabs.delta == nil, readers.delta == nil,
          case .heading(_, _, let anchor) = blocks[2],
          case .chart(let chart) = blocks[3],
          chart.whole?.label == "Tabs",
          chart.series.count == 1, chart.series.first?.label == "Readers" else { return nil }
    self.tabs = tabs
    self.readers = readers
    self.chart = chart
    self.anchor = anchor
    self.chartRead = chartRead
    let (remaining, notes) = Self.details(afterSummary: blocks.dropFirst(4))
    self.remaining = remaining
    self.explanations = [explanation] + notes
    self.draw = draw
  }

  var body: some View {
    Text(verbatim: window).font(.subheadline).foregroundStyle(.secondary)
    total
    OwnerChart(chart: chart, sectionTitle: "By day", usesReadersBacking: true).ownerCard()
      .id(chartRead)
      .id(anchor)
    ForEach(remaining.indices, id: \.self) { i in
      switch remaining[i] {
      case .block(let block):
        draw.block(block)
      case .table(let group, let table, let anchor):
        OwnerReadersRows(group: group, table: table, readers: readers.value, draw: draw)
          .id(anchor)
      }
    }
    VStack(alignment: .leading, spacing: 6) {
      Text(verbatim: "How it's counted").font(.subheadline.weight(.semibold))
        .accessibilityAddTraits(.isHeader)
        .accessibilityIdentifier("owner-readers-counting")
      ForEach(explanations.indices, id: \.self) { i in
        Text(verbatim: explanations[i]).font(.footnote).foregroundStyle(.secondary)
      }
    }
    .ownerCard()
  }

  private enum Part {
    case block(Owner.Block)
    case table(OwnerReadersRows.Group, Owner.Table, String?)
  }

  /// The known Readers tables become rows. An unfamiliar table, extra data, or a paged reply still draws all its blocks.
  private static func details(afterSummary blocks: ArraySlice<Owner.Block>) -> ([Part], [String]) {
    var parts: [Part] = []
    var notes: [String] = []
    var i = blocks.startIndex
    while i < blocks.endIndex {
      guard case .heading(let title, _, let anchor) = blocks[i],
            let group = OwnerReadersRows.Group(rawValue: title) else {
        parts.append(.block(blocks[i]))
        i += 1
        continue
      }
      var next = i + 1
      var explanation: String?
      if next < blocks.endIndex, case .note(let text, .plain) = blocks[next] {
        explanation = text
        next += 1
      }
      let figures: [Owner.Figure]?
      if group == .returnVisits {
        guard next < blocks.endIndex, case .figures(let items) = blocks[next] else {
          parts.append(.block(blocks[i]))
          i += 1
          continue
        }
        figures = items
        next += 1
      } else {
        figures = nil
      }
      guard next < blocks.endIndex, case .table(let table) = blocks[next], group.canDraw(table) else {
        parts.append(.block(blocks[i]))
        i += 1
        continue
      }
      if let figures {
        parts.append(.block(blocks[i]))
        parts.append(.block(.figures(figures)))
      }
      parts.append(.table(group, table, figures == nil ? anchor : nil))
      if let explanation { notes.append(explanation) }
      i = next + 1
    }
    return (parts, notes)
  }

  private var window: String {
    let count = "The last \(chart.count) days"
    guard let today = chart.today, chart.readouts.indices.contains(today),
          let day = chart.readouts[today].detail.components(separatedBy: " · ").first,
          !day.isEmpty else { return count }
    return count + " · " + day.replacingOccurrences(of: ", so far", with: " so far")
  }

  private var total: some View {
    let ofTabs = "of \(tabs.value) tabs"
    return VStack(alignment: .leading, spacing: 6) {
      Text(verbatim: readers.label).font(.subheadline.weight(.semibold))
      Text(verbatim: readers.value).font(.title.bold()).monospacedDigit()
        + Text(verbatim: " " + ofTabs).font(.subheadline.weight(.semibold)).foregroundStyle(.secondary)
      if let sub = readers.sub {
        Text(verbatim: sub).font(.footnote).foregroundStyle(.secondary)
      }
      if let share = readers.meter {
        GeometryReader { geo in
          Capsule().fill(Color(uiColor: .tertiarySystemFill))
            .overlay(alignment: .leading) {
              Capsule().fill(OwnerChart.green).frame(width: geo.size.width * CGFloat(min(max(share, 0), 1)))
            }
        }
        .frame(height: 6)
      }
    }
    .ownerCard()
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(Text(verbatim: OwnerDraw.said(readers.label, readers.value + " " + ofTabs, readers.sub)))
    .accessibilityIdentifier("owner-figure")
  }
}

private struct OwnerReadersRows: View {
  enum Group: String {
    case source = "Sources"
    case page = "Most read pages"
    case country = "Readers’ countries"
    case returnVisits = "Return visits"
    case platform = "Web and app"
    case excluded = "Left out of the count"

    var heading: String {
      switch self {
      case .source: "Where they came from"
      case .country: "Countries"
      case .returnVisits: "Pages they first landed on"
      default: rawValue
      }
    }

    private var columns: [String] {
      switch self {
      case .source: ["Source", "Tabs", "Readers"]
      case .page: ["Page", "Views"]
      case .country: ["Country", "Readers"]
      case .returnVisits: ["Page they first landed on", "Visitors who came back"]
      case .platform: ["Where", "Tabs", "Readers"]
      case .excluded: ["Left out", "Tabs", "Would-be readers"]
      }
    }

    func canDraw(_ table: Owner.Table) -> Bool {
      table.id == nil && table.next == nil && table.folded == nil && table.columns == columns
        && table.rows.allSatisfy { row in
          row.count == columns.count && row.allSatisfy { $0.tone == .plain && $0.figure == nil }
            && row.dropFirst().allSatisfy { $0.to == nil && $0.text == nil }
        }
    }
  }

  let group: Group
  let table: Owner.Table
  let readers: String
  let draw: OwnerDraw
  @Environment(\.dynamicTypeSize) private var textSize

  var body: some View {
    Text(verbatim: group.heading.uppercased()).font(.footnote).foregroundStyle(.secondary)
      .padding(.top, 8).padding(.leading, 16)
      .accessibilityHeading(.h2)
    VStack(spacing: 0) {
      if table.rows.isEmpty, let empty = table.empty {
        Text(verbatim: empty).foregroundStyle(.secondary)
          .frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 16).padding(.vertical, 11)
      }
      ForEach(table.rows.indices, id: \.self) { i in
        if i > 0 { Divider().padding(.leading, 16) }
        row(table.rows[i])
      }
    }
    .ownerCard(padded: false)
    .clipShape(.rect(cornerRadius: 14))
  }

  private func row(_ cells: [Owner.Link]) -> some View {
    let first = cells[0]
    let labels = words(first)
    let (value, suffix, share) = figures(cells)
    let line = Text(verbatim: labels.title)
      .foregroundStyle(first.to == nil ? Color.primary : Color.accentColor)
      + (labels.subtitle.map { Text(verbatim: "\n" + $0).font(.subheadline).foregroundStyle(.secondary) } ?? Text(verbatim: ""))
    let number = Text(verbatim: value).fontWeight(.semibold).monospacedDigit()
      + Text(verbatim: suffix).font(.subheadline).foregroundStyle(.secondary)
    let stacked = VStack(alignment: .leading, spacing: 4) { line; number }
      .frame(maxWidth: .infinity, alignment: .leading)
      .fixedSize(horizontal: false, vertical: true)
    let view = SwiftUI.Group {
      if textSize.isAccessibilitySize {
        stacked
      } else {
        HStack(alignment: .firstTextBaseline, spacing: 10) {
          line.fixedSize(horizontal: false, vertical: true)
            .frame(minWidth: 88, maxWidth: .infinity, alignment: .leading)
          number.fixedSize(horizontal: false, vertical: true)
            .multilineTextAlignment(.trailing)
            .layoutPriority(1)
        }
      }
    }
    .padding(.horizontal, 16).padding(.vertical, 11)
    .background(alignment: .leading) {
      if let share {
        GeometryReader { geo in
          Rectangle().fill(OwnerChart.green.opacity(0.14)).frame(width: geo.size.width * CGFloat(share))
        }
      }
    }
    .contentShape(.rect)
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(Text(verbatim: OwnerDraw.said(labels.title, labels.subtitle, value + suffix)))
    .accessibilityValue(Text(verbatim: share.map { "\(Int(($0 * 100).rounded()))% of readers" } ?? ""))
    return draw.go(first.to, AnyView(view), "")
  }

  private func words(_ cell: Owner.Link) -> (title: String, subtitle: String?) {
    switch group {
    case .source where cell.title == "(direct)": return ("Direct", cell.text)
    case .country:
      let name = Locale(identifier: "en_US").localizedString(forRegionCode: cell.title)
      return (name ?? cell.title, cell.text)
    case .platform where cell.text == nil && cell.title.hasSuffix(")"):
      let parts = cell.title.components(separatedBy: " (")
      if parts.count == 2 { return (parts[0], String(parts[1].dropLast())) }
      return (cell.title, nil)
    default: return (cell.title, cell.text)
    }
  }

  private func figures(_ cells: [Owner.Link]) -> (value: String, suffix: String, share: Double?) {
    let first = cells[1].title
    switch group {
    case .source: return (cells[2].title, " · \(first) tabs", fraction(cells[2].title, of: readers))
    case .page: return (first, first == "1" ? " view" : " views", nil)
    case .country: return (first, "", fraction(first, of: readers))
    case .returnVisits: return (first, first == "1" ? " returning visitor" : " returning visitors", nil)
    case .platform: return (cells[2].title, " · \(first) tabs", nil)
    case .excluded: return (first, " tabs · \(cells[2].title) would-be", nil)
    }
  }

  private func fraction(_ part: String, of total: String) -> Double? {
    guard let piece = Double(part.replacingOccurrences(of: ",", with: "")),
          let full = Double(total.replacingOccurrences(of: ",", with: "")),
          piece.isFinite, full.isFinite, full > 0 else { return nil }
    return min(max(piece / full, 0), 1)
  }
}
