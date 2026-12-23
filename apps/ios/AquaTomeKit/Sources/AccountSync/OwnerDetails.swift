import Foundation

/// Shared pure formatting helpers for the owner's detail pages (Scoreboard, Fish ID, Content and engine).
public enum OwnerDetailsFormat {
  /// Expands a 2-letter uppercase ISO region code to its English name, matching the Worker's `countryLabel`.
  public static func countryName(_ code: String) -> String {
    if code == "??" { return "Unknown" }
    if code.count == 2 && code.allSatisfy({ $0.isASCII && $0.isUppercase }) {
      return Locale(identifier: "en_US").localizedString(forRegionCode: code) ?? code
    }
    return code
  }

  /// Parses an ASCII integer formatted with commas (and optional leading `+` or `−`/`-`).
  public static func integerCount(_ text: String) -> Int? {
    let cleaned = text
      .trimmingCharacters(in: .whitespacesAndNewlines)
      .replacingOccurrences(of: ",", with: "")
      .replacingOccurrences(of: "−", with: "-")
    guard !cleaned.isEmpty, cleaned.allSatisfy(\.isASCII) else { return nil }
    return Int(cleaned)
  }

  /// Formats an integer with US grouping commas (`1,234`).
  public static func number(_ n: Int) -> String {
    n.formatted(.number.locale(Locale(identifier: "en_US")))
  }

  /// Formats a signed integer (`+12`, `0`, `−3`).
  public static func signed(_ n: Int) -> String {
    if n > 0 { return "+" + number(n) }
    if n < 0 { return "−" + number(-n) }
    return "0"
  }

  /// Compact period-totals line for Growth multi-series charts (e.g. `9 days: +10 fish · 0 plants · +5 guides`).
  public static func growthPeriodSummary(for chart: Owner.Chart) -> String? {
    guard chart.count > 0, !chart.series.isEmpty, chart.hasMeasuredValues else { return nil }
    let span = chart.count == 1 ? "1 day" : "\(chart.count) days"
    let parts = chart.seriesTotals().map { entry -> String in
      let total = Int(entry.total.rounded())
      return "\(signed(total)) \(compactSeriesName(entry.label))"
    }
    return "\(span): " + parts.joined(separator: " · ")
  }

  private static func compactSeriesName(_ label: String) -> String {
    switch label {
    case "Guides and video guides": return "guides"
    case "Fish and breeds", "Fish": return "fish"
    case "Plants": return "plants"
    default: return label
    }
  }
}

// MARK: - Scoreboard (thanh-cong)

/// Structured model for the owner's Scoreboard section (`thanh-cong`), parsed leniently from `Owner.Section`.
/// Returns `nil` when the expected lead shape is absent so `OwnerScreen` falls back to generic block rendering.
public struct OwnerScoreboardModel: Sendable {
  public struct ComparisonRow: Sendable {
    public let measure: String
    public let note: String?
    public let thisWeek: String
    public let delta: String?
    public let deltaTone: Owner.Tone
    public let samePoint: String
    public let allLastWeek: String
  }

  public struct CountryRow: Sendable {
    public let code: String
    public let name: String
    public let readers: String
  }

  public enum GroupItem: Sendable {
    case note(String, Owner.Tone)
    case comparison([ComparisonRow])
    case countries(title: String, anchor: String?, rows: [CountryRow], empty: String?)
    case block(Owner.Block)
  }

  public struct Group: Sendable {
    public let title: String
    public let anchor: String?
    public let items: [GroupItem]
  }

  public struct NotMeasured: Sendable {
    public let name: String
    public let detail: String?
  }

  public let intro: String
  public let beaconAlerts: [String]
  public let leadMetric: Owner.Figure
  public let secondaryMetrics: [Owner.Figure]
  public let charts: [Owner.Chart]
  public let groups: [Group]
  public let notMeasuredAnchor: String?
  public let notMeasured: [NotMeasured]
  public let extraBlocks: [Owner.Block]
  public let countingNotes: [String]

  private static let comparisonColumns = ["Measure", "This week", "Same point last week", "All of last week"]
  private static let countryColumns = ["Country", "Readers"]
  private static let docsSuffix = " What each measure means."

  public init?(section: Owner.Section) {
    let blocks = section.blocks
    guard !blocks.isEmpty, case .note(let rawIntro, .plain) = blocks[0] else { return nil }
    let intro = rawIntro.hasSuffix(Self.docsSuffix)
      ? String(rawIntro.dropLast(Self.docsSuffix.count))
      : rawIntro

    var i = 1
    var beaconAlerts: [String] = []
    while i < blocks.count, case .note(let alert, .bad) = blocks[i] {
      beaconAlerts.append(alert)
      i += 1
    }

    guard i < blocks.count, case .figures(let metrics) = blocks[i], let lead = metrics.first else { return nil }
    let secondary = Array(metrics.dropFirst())
    i += 1

    var charts: [Owner.Chart] = []
    while i < blocks.count, case .chart(let chart) = blocks[i] {
      charts.append(chart)
      i += 1
    }
    guard !charts.isEmpty else { return nil }

    var groups: [Group] = []
    var currentTitle: String?
    var currentAnchor: String?
    var currentItems: [GroupItem] = []
    var inNotMeasured = false
    var notMeasuredAnchor: String?
    var notMeasured: [NotMeasured] = []
    var extraBlocks: [Owner.Block] = []

    func flushGroup() {
      if let title = currentTitle {
        groups.append(Group(title: title, anchor: currentAnchor, items: currentItems))
        currentTitle = nil
        currentAnchor = nil
        currentItems = []
      }
    }

    while i < blocks.count {
      let block = blocks[i]
      if case .heading(let title, let level, let anchor) = block, level <= 2 {
        flushGroup()
        if anchor == "g-later" || title == "Not measured yet" {
          inNotMeasured = true
          notMeasuredAnchor = anchor
        } else {
          inNotMeasured = false
          currentTitle = title
          currentAnchor = anchor
        }
        i += 1
        continue
      }

      if inNotMeasured {
        if case .note(let text, .plain) = block {
          notMeasured.append(Self.parseNotMeasured(text))
        } else {
          extraBlocks.append(block)
        }
        i += 1
        continue
      }

      guard currentTitle != nil else {
        extraBlocks.append(block)
        i += 1
        continue
      }

      switch block {
      case .note(let text, let tone):
        currentItems.append(.note(text, tone))
        i += 1
      case .table(let table) where Self.isComparisonTable(table):
        let rows = table.rows.map { row in
          ComparisonRow(
            measure: row[0].title,
            note: row[0].text,
            thisWeek: row[1].title,
            delta: row[1].text,
            deltaTone: row[1].tone,
            samePoint: row[2].title,
            allLastWeek: row[3].title
          )
        }
        currentItems.append(.comparison(rows))
        i += 1
      case .heading(let subTitle, 3, let subAnchor)
        where i + 1 < blocks.count:
        if case .table(let table) = blocks[i + 1], Self.isCountryTable(table) {
          let rows = table.rows.map { row in
            CountryRow(
              code: row[0].title,
              name: OwnerDetailsFormat.countryName(row[0].title),
              readers: row[1].title
            )
          }
          currentItems.append(.countries(title: subTitle, anchor: subAnchor, rows: rows, empty: table.empty))
          i += 2
        } else {
          currentItems.append(.block(block))
          i += 1
        }
      default:
        currentItems.append(.block(block))
        i += 1
      }
    }
    flushGroup()

    self.intro = intro
    self.beaconAlerts = beaconAlerts
    self.leadMetric = lead
    self.secondaryMetrics = secondary
    self.charts = charts
    self.groups = groups
    self.notMeasuredAnchor = notMeasuredAnchor
    self.notMeasured = notMeasured
    self.extraBlocks = extraBlocks
    self.countingNotes = [
      intro,
      "Vietnam time (GMT+7), Monday to Sunday. Same point last week compares the same elapsed days and hours of the previous week; dotted weeks predate reader tracking."
    ]
  }

  private static func isComparisonTable(_ table: Owner.Table) -> Bool {
    table.id == nil && table.next == nil && table.folded == nil
      && table.columns == comparisonColumns
      && table.rows.allSatisfy { $0.count == 4 && $0.allSatisfy { $0.to == nil } }
  }

  private static func isCountryTable(_ table: Owner.Table) -> Bool {
    table.id == nil && table.next == nil && table.folded == nil
      && table.columns == countryColumns
      && table.rows.allSatisfy { $0.count == 2 && $0.allSatisfy { $0.to == nil && $0.text == nil } }
  }

  private static func parseNotMeasured(_ text: String) -> NotMeasured {
    if let range = text.range(of: ". ") {
      let name = String(text[..<range.lowerBound])
      let detail = String(text[range.upperBound...]).trimmingCharacters(in: .whitespacesAndNewlines)
      if !name.isEmpty && !detail.isEmpty {
        return NotMeasured(name: name, detail: detail)
      }
    }
    return NotMeasured(name: text, detail: nil)
  }
}

// MARK: - Fish ID (nhan-dien-ca)

/// Structured model for the owner's Fish ID section (`nhan-dien-ca`), parsed leniently from `Owner.Section`.
public struct OwnerFishIdModel: Sendable {
  public struct Lead: Sendable {
    public let heading: String
    public let figures: [Owner.Figure]
    public let chart: Owner.Chart
    public let chartNote: String?
    public let isZeroCallPeriod: Bool
    public let zeroCallNote: String?
  }

  public struct KeyRow: Sendable {
    public let name: String
    public let subtitle: String?
    public let state: String
    public let stateDetail: String?
    public let stateTone: Owner.Tone
    public let calls: String
    public let callsDetail: String?
  }

  public struct KeysSection: Sendable {
    public let title: String
    public let anchor: String?
    public let sinceHeader: String?
    public let rows: [KeyRow]
    public let emptyNote: String?
    public let failureNote: String?
    public let badSecretNote: String?
    public let detailTable: Owner.Table?
    public let extraBlocks: [Owner.Block]
  }

  public struct UnmatchedRow: Sendable {
    public let scientificName: String
    public let countText: String
    public let count: Int?
    public let averageConfidence: String
    public let share: Double
  }

  public struct UnmatchedSection: Sendable {
    public let title: String
    public let anchor: String?
    public let rows: [UnmatchedRow]
    public let empty: String?
  }

  public struct MoreSection: Sendable {
    public let title: String
    public let anchor: String?
    public let tables: [Owner.Table]
    public let extraBlocks: [Owner.Block]
  }

  public let statsFailure: String?
  public let lead: Lead?
  public let keys: KeysSection?
  public let unmatched: UnmatchedSection?
  public let more: MoreSection?
  public let extraBlocks: [Owner.Block]
  public let countingNotes: [String]

  private static let unmatchedColumns = ["Scientific name", "Times", "Sure, on average"]

  public init?(section: Owner.Section) {
    let blocks = section.blocks
    guard !blocks.isEmpty else { return nil }

    var i = 0
    var statsFailure: String?
    var lead: Lead?

    if case .note(let failure, .bad) = blocks[i] {
      statsFailure = failure
      i += 1
    } else if i + 2 < blocks.count,
              case .heading(let periodHeading, 3, _) = blocks[i],
              case .figures(let figs) = blocks[i + 1], !figs.isEmpty,
              case .chart(let callsChart) = blocks[i + 2] {
      i += 3
      var chartNote: String?
      if i < blocks.count, case .note(let noteText, let tone) = blocks[i], tone != .bad {
        chartNote = noteText
        i += 1
      }
      let isZeroCall = callsChart.isEmpty && callsChart.hasMeasuredValues
      let zeroCallNote = isZeroCall ? Self.zeroCallMessage(for: section) : nil
      lead = Lead(
        heading: periodHeading,
        figures: figs,
        chart: callsChart,
        chartNote: chartNote,
        isZeroCallPeriod: isZeroCall,
        zeroCallNote: zeroCallNote
      )
    }

    var keys: KeysSection?
    var unmatched: UnmatchedSection?
    var more: MoreSection?
    var extraBlocks: [Owner.Block] = []

    while i < blocks.count {
      guard case .heading(let title, let level, let anchor) = blocks[i], level <= 2 else {
        extraBlocks.append(blocks[i])
        i += 1
        continue
      }
      let start = i + 1
      var end = start
      while end < blocks.count {
        if case .heading(_, let nextLevel, _) = blocks[end], nextLevel <= 2 { break }
        end += 1
      }
      let slice = Array(blocks[start..<end])
      i = end

      if keys == nil && (anchor == "key" || title == "Anthropic keys") {
        keys = Self.parseKeys(title: title, anchor: anchor, blocks: slice)
      } else if unmatched == nil && title == "Guessed often, no page yet",
                slice.count == 1,
                case .table(let table) = slice[0],
                Self.isUnmatchedTable(table) {
        unmatched = Self.parseUnmatched(title: title, anchor: anchor, table: table)
      } else if more == nil && title == "More figures",
                slice.contains(where: { if case .table(let t) = $0 { return t.folded != nil && t.id != nil } else { return false } }) {
        more = Self.parseMore(title: title, anchor: anchor, blocks: slice)
      } else {
        extraBlocks.append(.heading(title, level: level, anchor: anchor))
        extraBlocks.append(contentsOf: slice)
      }
    }

    guard lead != nil || keys != nil else { return nil }

    self.statsFailure = statsFailure
    self.lead = lead
    self.keys = keys
    self.unmatched = unmatched
    self.more = more
    self.extraBlocks = extraBlocks

    var notes: [String] = []
    if let chartNote = lead?.chartNote, !chartNote.isEmpty {
      notes.append(chartNote)
    }
    let tzText = section.tz.isEmpty ? "GMT+7" : section.tz
    notes.append("Days follow your time zone (\(tzText)). Each identification that reaches Claude is billed from live token usage; calls stopped before Claude incur no model cost.")
    self.countingNotes = notes
  }

  private static func zeroCallMessage(for section: Owner.Section) -> String {
    let label = section.periods.first { $0.key == section.period }?.label
    switch label {
    case "Today":
      return "No Claude calls today yet. Switch periods in the menu above to compare earlier activity."
    case "This week":
      return "No Claude calls in this week yet. Switch periods in the menu above to compare earlier activity."
    default:
      return "No Claude calls in this period yet. Switch periods in the menu above to compare earlier activity."
    }
  }

  private static func parseKeys(title: String, anchor: String?, blocks: [Owner.Block]) -> KeysSection {
    var sinceHeader: String?
    var rows: [KeyRow] = []
    var emptyNote: String?
    var failureNote: String?
    var badSecretNote: String?
    var detailTable: Owner.Table?
    var extra: [Owner.Block] = []
    var sawKeysTable = false

    for block in blocks {
      switch block {
      case .table(let table)
        where !sawKeysTable && table.id == nil && table.next == nil && table.folded == nil
          && table.columns.count == 3 && table.columns[0] == "Key" && table.columns[1] == "State"
          && table.rows.allSatisfy({ $0.count == 3 }):
        sawKeysTable = true
        sinceHeader = table.columns[2]
        emptyNote = table.empty
        rows = table.rows.map { row in
          KeyRow(
            name: row[0].title,
            subtitle: row[0].text,
            state: row[1].title,
            stateDetail: row[1].text,
            stateTone: row[1].tone,
            calls: row[2].title,
            callsDetail: row[2].text
          )
        }
      case .table(let table) where detailTable == nil && table.folded != nil && table.id != nil:
        detailTable = table
      case .note(let text, .muted) where !sawKeysTable && emptyNote == nil:
        emptyNote = text
      case .note(let text, .bad):
        if sawKeysTable && badSecretNote == nil {
          badSecretNote = text
        } else if failureNote == nil {
          failureNote = text
        } else {
          extra.append(block)
        }
      default:
        extra.append(block)
      }
    }

    return KeysSection(
      title: title,
      anchor: anchor,
      sinceHeader: sinceHeader,
      rows: rows,
      emptyNote: emptyNote,
      failureNote: failureNote,
      badSecretNote: badSecretNote,
      detailTable: detailTable,
      extraBlocks: extra
    )
  }

  private static func isUnmatchedTable(_ table: Owner.Table) -> Bool {
    table.id == nil && table.next == nil && table.folded == nil
      && table.columns == unmatchedColumns
      && table.rows.allSatisfy { $0.count == 3 && $0.allSatisfy { $0.to == nil } }
  }

  private static func parseUnmatched(title: String, anchor: String?, table: Owner.Table) -> UnmatchedSection {
    let counts = table.rows.map { OwnerDetailsFormat.integerCount($0[1].title) }
    let peak = max(counts.compactMap { $0 }.max() ?? 0, 1)
    let rows = zip(table.rows, counts).map { row, count in
      let share = count.map { min(max(Double($0) / Double(peak), 0), 1) } ?? 0
      return UnmatchedRow(
        scientificName: row[0].title,
        countText: row[1].title,
        count: count,
        averageConfidence: row[2].title,
        share: share
      )
    }
    return UnmatchedSection(title: title, anchor: anchor, rows: rows, empty: table.empty)
  }

  private static func parseMore(title: String, anchor: String?, blocks: [Owner.Block]) -> MoreSection {
    var tables: [Owner.Table] = []
    var extra: [Owner.Block] = []
    for block in blocks {
      if case .table(let table) = block, table.folded != nil, table.id != nil {
        tables.append(table)
      } else {
        extra.append(block)
      }
    }
    return MoreSection(title: title, anchor: anchor, tables: tables, extraBlocks: extra)
  }
}

// MARK: - Content and engine (noi-dung)

/// Structured model for the owner's Content and engine section (`noi-dung`), parsed leniently from `Owner.Section`.
public struct OwnerContentModel: Sendable {
  public struct ScoredRow: Sendable {
    public let page: Owner.Link
    public let score: String
    public let why: String
  }

  public struct GapRow: Sendable {
    public let askedFor: String
    public let source: String
    public let why: String
  }

  public struct QualityList: Sendable {
    public enum Kind: Sendable {
      case scored([ScoredRow], empty: String?)
      case gaps([GapRow], empty: String?)
      case table(Owner.Table)
    }

    public let title: String
    public let subtitle: String?
    public let kind: Kind
  }

  public struct QualitySection: Sendable {
    public let title: String
    public let anchor: String?
    public let statusNote: (text: String, tone: Owner.Tone)?
    public let summaryFigures: [Owner.Figure]
    public let lists: [QualityList]
    public let extraBlocks: [Owner.Block]
  }

  public struct LanguageRow: Sendable {
    public let kind: String
    public let items: String
    public let indonesian: String
    public let thai: String
    public let malay: String
  }

  public struct TotalsSection: Sendable {
    public let title: String
    public let anchor: String?
    public let figures: [Owner.Figure]
    public let rows: [LanguageRow]
    public let extraBlocks: [Owner.Block]
  }

  public struct GrowthChart: Sendable {
    public let chart: Owner.Chart
    public let periodSummary: String?
  }

  public struct SourceAddedRow: Sendable {
    public let source: String
    public let added: String
  }

  public struct GrowthSection: Sendable {
    public let title: String
    public let anchor: String?
    public let statusNote: (text: String, tone: Owner.Tone)?
    public let charts: [GrowthChart]
    public let bySourceTitle: String?
    public let bySourceRows: [SourceAddedRow]
    public let bySourceEmpty: String?
    public let extraBlocks: [Owner.Block]
  }

  public struct EngineSourceRow: Sendable {
    public let name: String
    public let badge: String?
    public let tone: Owner.Tone
    public let waiting: String
    public let failed: String
    public let blocked: String
    public let lastChange: String
    public let found: String
    public let made: String
    public let skipped: String
  }

  public struct EngineSection: Sendable {
    public let title: String
    public let anchor: String?
    public let statusNote: (text: String, tone: Owner.Tone)?
    public let waitAlert: String?
    public let videosTitle: String?
    public let videoFigures: [Owner.Figure]
    public let videoChart: Owner.Chart?
    public let rewriteTitle: String?
    public let rewriteFigures: [Owner.Figure]
    public let sourcesTitle: String?
    public let sources: [EngineSourceRow]
    public let sourcesEmpty: String?
    public let footnote: String?
    public let extraBlocks: [Owner.Block]
  }

  public struct MissingItem: Sendable {
    public let figure: Owner.Figure
    public let foldedTable: Owner.Table?
  }

  public struct MissingKind: Sendable {
    public let title: String
    public let items: [MissingItem]
  }

  public struct LowScoreRow: Sendable {
    public let page: Owner.Link
    public let kind: String
    public let language: String?
    public let score: String
    public let readers: String?
    public let review: Owner.Link
  }

  public struct LowScoreSection: Sendable {
    public let title: String
    public let note: String?
    public let statusNote: (text: String, tone: Owner.Tone)?
    public let counts: [Owner.Figure]
    public let rows: [LowScoreRow]
    public let moreNote: String?
    public let extraBlocks: [Owner.Block]
  }

  public struct MissingSection: Sendable {
    public let title: String
    public let anchor: String?
    public let note: String?
    public let kinds: [MissingKind]
    public let lowScore: LowScoreSection?
    public let extraBlocks: [Owner.Block]
  }

  public struct GenericSection: Sendable {
    public let title: String
    public let anchor: String?
    public let blocks: [Owner.Block]
  }

  public enum SectionPart: Sendable {
    case quality(QualitySection)
    case totals(TotalsSection)
    case growth(GrowthSection)
    case engine(EngineSection)
    case missing(MissingSection)
    case generic(GenericSection)
  }

  public let buildNote: String
  public let sections: [SectionPart]
  public let countingNotes: [String]

  private static let scoredColumns = ["Page", "Score", "Why"]
  private static let gapColumns = ["Asked for", "From", "Why"]
  private static let totalsColumns = ["Kind", "Items", "In Indonesian", "In Thai", "In Malay"]
  private static let bySourceColumns = ["Source", "Items added"]
  private static let engineSourceColumns = [
    "Source", "Waiting", "Failed 3 times", "Blocked", "Last change", "Addresses found", "Made pages", "Skipped"
  ]

  public init?(section: Owner.Section) {
    let blocks = section.blocks
    guard !blocks.isEmpty, case .note(let buildNote, .plain) = blocks[0] else { return nil }

    var parts: [SectionPart] = []
    var countingNotes: [String] = []
    var recognized = 0
    var i = 1

    while i < blocks.count {
      guard case .heading(let title, let level, let anchor) = blocks[i], level <= 2 else {
        // Unexpected block before first H2: keep in an untitled generic part rather than dropping.
        parts.append(.generic(GenericSection(title: "", anchor: nil, blocks: [blocks[i]])))
        i += 1
        continue
      }
      let start = i + 1
      var end = start
      while end < blocks.count {
        if case .heading(_, let nextLevel, _) = blocks[end], nextLevel <= 2 { break }
        end += 1
      }
      let slice = Array(blocks[start..<end])
      i = end

      if anchor == "chat-luong" || title == "Quality" {
        recognized += 1
        let (parsed, helpNote) = Self.parseQuality(title: title, anchor: anchor, blocks: slice)
        if let helpNote { countingNotes.append(helpNote) }
        parts.append(.quality(parsed))
      } else if anchor == "tong" || title == "Totals" {
        recognized += 1
        parts.append(.totals(Self.parseTotals(title: title, anchor: anchor, blocks: slice)))
      } else if anchor == "tang" || title == "Growth" {
        recognized += 1
        let (parsed, timingNote) = Self.parseGrowth(title: title, anchor: anchor, blocks: slice)
        if let timingNote { countingNotes.append(timingNote) }
        parts.append(.growth(parsed))
      } else if anchor == "engine" || title == "Engine" {
        recognized += 1
        parts.append(.engine(Self.parseEngine(title: title, anchor: anchor, blocks: slice)))
      } else if anchor == "thieu" || title == "Missing" {
        recognized += 1
        parts.append(.missing(Self.parseMissing(title: title, anchor: anchor, blocks: slice)))
      } else {
        parts.append(.generic(GenericSection(title: title, anchor: anchor, blocks: slice)))
      }
    }

    guard recognized >= 2 else { return nil }

    let tzText = section.tz.isEmpty ? "GMT+7" : section.tz
    countingNotes.append("Reader, comment, and affiliate breakdowns cover 30-day windows (\(tzText)). Pages scoring under 0.75 in automatic quality review stay out of Google and the sitemap until a rewrite passes.")

    self.buildNote = buildNote
    self.sections = parts
    self.countingNotes = countingNotes
  }

  private static func parseQuality(title: String, anchor: String?, blocks: [Owner.Block]) -> (QualitySection, String?) {
    var i = 0
    var helpNote: String?
    if i < blocks.count, case .note(let text, .plain) = blocks[i], text.hasPrefix("Score, 0 to 100") {
      helpNote = text
      i += 1
    }

    if i < blocks.count, i + 1 == blocks.count, case .note(let text, let tone) = blocks[i] {
      return (QualitySection(title: title, anchor: anchor, statusNote: (text, tone), summaryFigures: [], lists: [], extraBlocks: []), helpNote)
    }

    var summary: [Owner.Figure] = []
    if i < blocks.count, case .figures(let figs) = blocks[i] {
      summary = figs
      i += 1
    }

    var lists: [QualityList] = []
    var extra: [Owner.Block] = []
    while i < blocks.count {
      guard case .heading(let subTitle, 3, _) = blocks[i] else {
        extra.append(blocks[i])
        i += 1
        continue
      }
      var next = i + 1
      var subtitle: String?
      if next < blocks.count, case .note(let sub, .muted) = blocks[next] {
        subtitle = sub
        next += 1
      }
      guard next < blocks.count, case .table(let table) = blocks[next] else {
        extra.append(blocks[i])
        i += 1
        continue
      }
      let kind: QualityList.Kind
      if table.id == nil && table.next == nil && table.folded == nil
          && table.columns == scoredColumns && table.rows.allSatisfy({ $0.count == 3 }) {
        let rows = table.rows.map { row in
          ScoredRow(page: row[0], score: row[1].title, why: row[2].title)
        }
        kind = .scored(rows, empty: table.empty)
      } else if table.id == nil && table.next == nil && table.folded == nil
          && table.columns == gapColumns && table.rows.allSatisfy({ $0.count == 3 }) {
        let rows = table.rows.map { row in
          GapRow(askedFor: row[0].title, source: row[1].title, why: row[2].title)
        }
        kind = .gaps(rows, empty: table.empty)
      } else {
        kind = .table(table)
      }
      lists.append(QualityList(title: subTitle, subtitle: subtitle, kind: kind))
      i = next + 1
    }

    return (QualitySection(title: title, anchor: anchor, statusNote: nil, summaryFigures: summary, lists: lists, extraBlocks: extra), helpNote)
  }

  private static func parseTotals(title: String, anchor: String?, blocks: [Owner.Block]) -> TotalsSection {
    var figs: [Owner.Figure] = []
    var rows: [LanguageRow] = []
    var extra: [Owner.Block] = []
    for block in blocks {
      switch block {
      case .figures(let items) where figs.isEmpty:
        figs = items
      case .table(let table)
        where rows.isEmpty && table.id == nil && table.next == nil && table.folded == nil
          && table.columns == totalsColumns && table.rows.allSatisfy({ $0.count == 5 }):
        rows = table.rows.map { row in
          LanguageRow(kind: row[0].title, items: row[1].title, indonesian: row[2].title, thai: row[3].title, malay: row[4].title)
        }
      default:
        extra.append(block)
      }
    }
    return TotalsSection(title: title, anchor: anchor, figures: figs, rows: rows, extraBlocks: extra)
  }

  private static func parseGrowth(title: String, anchor: String?, blocks: [Owner.Block]) -> (GrowthSection, String?) {
    if blocks.count == 1, case .note(let text, let tone) = blocks[0] {
      return (GrowthSection(title: title, anchor: anchor, statusNote: (text, tone), charts: [], bySourceTitle: nil, bySourceRows: [], bySourceEmpty: nil, extraBlocks: []), nil)
    }

    var charts: [GrowthChart] = []
    var bySourceTitle: String?
    var bySourceRows: [SourceAddedRow] = []
    var bySourceEmpty: String?
    var timingNote: String?
    var extra: [Owner.Block] = []

    var i = 0
    while i < blocks.count {
      switch blocks[i] {
      case .chart(let chart):
        charts.append(GrowthChart(chart: chart, periodSummary: OwnerDetailsFormat.growthPeriodSummary(for: chart)))
        i += 1
      case .heading(let subTitle, 3, _)
        where bySourceTitle == nil && i + 1 < blocks.count:
        if case .table(let table) = blocks[i + 1],
           table.id == nil && table.next == nil && table.folded == nil
            && table.columns == bySourceColumns && table.rows.allSatisfy({ $0.count == 2 }) {
          bySourceTitle = subTitle
          bySourceRows = table.rows.map { SourceAddedRow(source: $0[0].title, added: $0[1].title) }
          bySourceEmpty = table.empty
          i += 2
        } else {
          extra.append(blocks[i])
          i += 1
        }
      case .note(let text, .plain) where timingNote == nil && text.hasPrefix("The totals are saved once a night"):
        timingNote = text
        i += 1
      default:
        extra.append(blocks[i])
        i += 1
      }
    }

    return (
      GrowthSection(
        title: title,
        anchor: anchor,
        statusNote: nil,
        charts: charts,
        bySourceTitle: bySourceTitle,
        bySourceRows: bySourceRows,
        bySourceEmpty: bySourceEmpty,
        extraBlocks: extra
      ),
      timingNote
    )
  }

  private static func parseEngine(title: String, anchor: String?, blocks: [Owner.Block]) -> EngineSection {
    if blocks.count == 1, case .note(let text, let tone) = blocks[0] {
      return EngineSection(
        title: title, anchor: anchor, statusNote: (text, tone), waitAlert: nil,
        videosTitle: nil, videoFigures: [], videoChart: nil,
        rewriteTitle: nil, rewriteFigures: [],
        sourcesTitle: nil, sources: [], sourcesEmpty: nil, footnote: nil, extraBlocks: []
      )
    }

    var waitAlert: String?
    var videosTitle: String?
    var videoFigures: [Owner.Figure] = []
    var videoChart: Owner.Chart?
    var rewriteTitle: String?
    var rewriteFigures: [Owner.Figure] = []
    var sourcesTitle: String?
    var sources: [EngineSourceRow] = []
    var sourcesEmpty: String?
    var footnote: String?
    var extra: [Owner.Block] = []

    var i = 0
    if i < blocks.count, case .note(let alert, .wait) = blocks[i] {
      waitAlert = alert
      i += 1
    }

    while i < blocks.count {
      if case .heading(let sub, 3, _) = blocks[i] {
        if sub == "Guides from YouTube videos" && videosTitle == nil {
          videosTitle = sub
          i += 1
          if i < blocks.count, case .figures(let figs) = blocks[i] {
            videoFigures = figs
            i += 1
          }
          if i < blocks.count, case .chart(let chart) = blocks[i] {
            videoChart = chart
            i += 1
          }
          continue
        }
        if sub == "Rewriting old Vietnamese" && rewriteTitle == nil {
          rewriteTitle = sub
          i += 1
          if i < blocks.count, case .figures(let figs) = blocks[i] {
            rewriteFigures = figs
            i += 1
          }
          continue
        }
        if sub == "Page sources" && sourcesTitle == nil,
           i + 1 < blocks.count,
           case .table(let table) = blocks[i + 1],
           table.id == nil && table.next == nil && table.folded == nil
            && table.columns == engineSourceColumns && table.rows.allSatisfy({ $0.count == 8 }) {
          sourcesTitle = sub
          sourcesEmpty = table.empty
          sources = table.rows.map { row in
            EngineSourceRow(
              name: row[0].title,
              badge: row[0].text,
              tone: row[0].tone,
              waiting: row[1].title,
              failed: row[2].title,
              blocked: row[3].title,
              lastChange: row[4].title,
              found: row[5].title,
              made: row[6].title,
              skipped: row[7].title
            )
          }
          i += 2
          continue
        }
      }
      if case .note(let text, .plain) = blocks[i], footnote == nil, i == blocks.count - 1 {
        footnote = text
        i += 1
        continue
      }
      extra.append(blocks[i])
      i += 1
    }

    return EngineSection(
      title: title, anchor: anchor, statusNote: nil, waitAlert: waitAlert,
      videosTitle: videosTitle, videoFigures: videoFigures, videoChart: videoChart,
      rewriteTitle: rewriteTitle, rewriteFigures: rewriteFigures,
      sourcesTitle: sourcesTitle, sources: sources, sourcesEmpty: sourcesEmpty,
      footnote: footnote, extraBlocks: extra
    )
  }

  private static func parseMissing(title: String, anchor: String?, blocks: [Owner.Block]) -> MissingSection {
    var i = 0
    var introNote: String?
    if i < blocks.count, case .note(let text, .plain) = blocks[i] {
      introNote = text
      i += 1
    }

    var kinds: [MissingKind] = []
    var lowScore: LowScoreSection?
    var extra: [Owner.Block] = []

    while i < blocks.count {
      guard case .heading(let sub, 3, _) = blocks[i] else {
        extra.append(blocks[i])
        i += 1
        continue
      }
      let start = i + 1
      var end = start
      while end < blocks.count {
        if case .heading(_, 3, _) = blocks[end] { break }
        end += 1
      }
      let slice = Array(blocks[start..<end])
      i = end

      if sub == "Out of search for a low score" && lowScore == nil {
        lowScore = parseLowScore(title: sub, blocks: slice)
      } else {
        var items: [MissingItem] = []
        var j = 0
        var allMatched = !slice.isEmpty
        while j < slice.count {
          guard case .figures(let figs) = slice[j], figs.count == 1 else {
            allMatched = false
            break
          }
          var folded: Owner.Table?
          if j + 1 < slice.count, case .table(let t) = slice[j + 1], t.folded != nil, t.id != nil {
            folded = t
            j += 2
          } else {
            j += 1
          }
          items.append(MissingItem(figure: figs[0], foldedTable: folded))
        }
        if allMatched {
          kinds.append(MissingKind(title: sub, items: items))
        } else {
          extra.append(.heading(sub, level: 3, anchor: nil))
          extra.append(contentsOf: slice)
        }
      }
    }

    return MissingSection(title: title, anchor: anchor, note: introNote, kinds: kinds, lowScore: lowScore, extraBlocks: extra)
  }

  private static func parseLowScore(title: String, blocks: [Owner.Block]) -> LowScoreSection {
    if blocks.count == 1, case .note(let text, let tone) = blocks[0] {
      return LowScoreSection(title: title, note: nil, statusNote: (text, tone), counts: [], rows: [], moreNote: nil, extraBlocks: [])
    }
    var intro: String?
    var counts: [Owner.Figure] = []
    var rows: [LowScoreRow] = []
    var moreNote: String?
    var extra: [Owner.Block] = []

    for block in blocks {
      switch block {
      case .note(let text, .plain) where intro == nil && counts.isEmpty && rows.isEmpty:
        intro = text
      case .figures(let figs) where counts.isEmpty:
        counts = figs
      case .table(let table)
        where rows.isEmpty && table.id == nil && table.next == nil && table.folded == nil
          && (table.columns == ["Page", "Kind", "Score", "Last review"]
              || table.columns == ["Page", "Kind", "Score", "Readers", "Last review"])
          && table.rows.allSatisfy({ $0.count == table.columns.count }):
        let hasReaders = table.columns.count == 5
        rows = table.rows.map { row in
          LowScoreRow(
            page: row[0],
            kind: row[1].title,
            language: row[1].text,
            score: row[2].title,
            readers: hasReaders ? row[3].title : nil,
            review: row[hasReaders ? 4 : 3]
          )
        }
      case .note(let text, .plain) where moreNote == nil && !rows.isEmpty:
        moreNote = text
      default:
        extra.append(block)
      }
    }

    return LowScoreSection(title: title, note: intro, statusNote: nil, counts: counts, rows: rows, moreNote: moreNote, extraBlocks: extra)
  }
}
