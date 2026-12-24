import AccountSync
import SwiftUI

/// Columns over days, as the site's charts: the series stacked from the baseline in their order (a negative value below
/// it), `whole` pale behind them, today lighter (the day isn't over), a day not recorded or still to come a gap. A tap on
/// a column, or a finger dragged across, picks a day, and a label over it reads that day out, in the server's words
/// (`readouts`). One series: the day picked in full colour, the others paler; several: the day picked outlined.
struct OwnerChart: View {
  let chart: Owner.Chart
  /// Its title over it (a section's); the overview's card says what it is above it.
  var titled = true
  /// A detail page can put the selected day's figures above the plot and label the card itself.
  var sectionTitle: String?
  var usesReadersBacking = false
  /// Keep the scrubbable plot visible when every recorded day is 0 (e.g. a quiet week on Fish ID or Scoreboard).
  var allowEmptyPlot = false
  /// Optional inline note shown under an empty-but-interactive detail chart.
  var emptyNote: String? = nil
  /// Optional compact period-totals line shown above the selected-day readout (Growth multi-series charts).
  var periodSummary: String? = nil
  @Environment(\.colorScheme) private var colorScheme
  @Environment(\.dynamicTypeSize) private var textSize
  /// The day picked: nil, today (or the last day).
  @State private var picked: Int?
  /// The label's width, to keep it inside the chart's.
  @State private var label: CGFloat = 0

  /// The columns' height, and the room over them the label takes.
  private static let columns: CGFloat = 130, room: CGFloat = 50

  private var onDetailPage: Bool { sectionTitle != nil }
  private var darkBacking: Bool { (usesReadersBacking || (onDetailPage && chart.whole != nil)) && colorScheme == .dark }
  private var plotHeight: CGFloat { onDetailPage ? (textSize.isAccessibilitySize ? 80 : 64) : Self.columns }
  private var roomAbovePlot: CGFloat { onDetailPage ? 0 : Self.room }

  var body: some View {
    let drawPlot = !chart.isEmpty || (allowEmptyPlot && chart.hasMeasuredValues && !chart.labels.isEmpty)
    VStack(alignment: .leading, spacing: 6) {
      if titled {
        Text(verbatim: sectionTitle ?? (chart.unit == "usd" ? chart.title + " ($)" : chart.title))
          .font(.subheadline.weight(.semibold))
          .foregroundStyle(onDetailPage && !usesReadersBacking ? Color.secondary : Color.primary)
      }
      if !drawPlot {
        Text(verbatim: chart.empty ?? "").foregroundStyle(.secondary)
      } else {
        if onDetailPage, let periodSummary {
          Text(verbatim: periodSummary)
            .font(.footnote)
            .foregroundStyle(.secondary)
            .monospacedDigit()
            .fixedSize(horizontal: false, vertical: true)
        }
        if onDetailPage, let selected = chart.readouts[safe: shown] {
          sectionReadout(selected)
            .padding(.top, periodSummary == nil ? 4 : 2)
            .padding(.bottom, 4)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(Text(verbatim: [selected.title, selected.detail].filter { !$0.isEmpty }.joined(separator: "\n")))
            .accessibilityIdentifier("owner-chart-day")
        }
        let (low, high) = range
        Canvas { ctx, size in draw(ctx, size, low, high) }
          .frame(height: plotHeight + roomAbovePlot)
          .overlay(alignment: .topLeading) { if !onDetailPage { readout } }
          .overlay(ChartTouch { picked = column(at: $0) })
          .accessibilityElement()
          .accessibilityLabel(Text(verbatim: chart.title))
          .accessibilityValue(Text(verbatim: said(shown)))
          // VoiceOver: swiping up or down reads the next or the previous day.
          .accessibilityAdjustableAction { d in
            switch d {
            case .increment: picked = min(chart.count - 1, shown + 1)
            case .decrement: picked = max(0, shown - 1)
            @unknown default: break
            }
          }
          .accessibilityIdentifier("owner-chart-columns")
          .sensoryFeedback(.selection, trigger: shown) { _, _ in onDetailPage }
        axis.font(.caption2).foregroundStyle(.secondary).accessibilityHidden(true)
        if chart.series.count > 1 || chart.whole != nil {
          // The colours' squares aren't words: VoiceOver gets the names.
          key.font(.caption).accessibilityLabel(Text(verbatim: (chart.series + [chart.whole].compactMap { $0 }).map(\.label).joined(separator: ", ")))
        }
        if let m = chart.missing, chart.hasMissingValues {
          Text(verbatim: (onDetailPage ? "····· " : "— ") + m).font(.caption).foregroundStyle(.secondary)
        }
        if chart.isEmpty, let emptyNote {
          Text(verbatim: emptyNote)
            .font(.footnote)
            .foregroundStyle(.secondary)
            .fixedSize(horizontal: false, vertical: true)
            .padding(.top, 2)
        }
      }
    }
    .accessibilityElement(children: .contain)
    .accessibilityIdentifier("owner-chart")
  }

  /// The day read out: the one picked, else today, else the last.
  private var shown: Int { min(picked ?? chart.today ?? chart.count - 1, max(chart.count - 1, 0)) }

  private func said(_ i: Int) -> String {
    chart.readouts[safe: i].map { [$0.title, $0.detail].filter { !$0.isEmpty }.joined(separator: ", ") } ?? ""
  }

  /// The label over the day picked: what it counts, then its day and the other figures, kept inside the chart.
  private var readout: some View {
    GeometryReader { g in
      let r = chart.readouts[safe: shown]
      let step = g.size.width / CGFloat(max(chart.count, 1))
      let x = min(max(step * (CGFloat(shown) + 0.5) - label / 2, 0), max(g.size.width - label, 0))
      VStack(alignment: .leading, spacing: 1) {
        Text(verbatim: r?.title ?? "").font(.footnote.weight(.semibold))
        if let d = r?.detail, !d.isEmpty { Text(verbatim: d).font(.caption2).opacity(0.85) }
      }
      .lineLimit(1)
      .foregroundStyle(Color(uiColor: .systemBackground))
      .padding(.horizontal, 9).padding(.vertical, 5)
      .background(Color.primary, in: .rect(cornerRadius: 8))
      .fixedSize()
      .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { label = $0 }
      .offset(x: x)
      .accessibilityElement(children: .combine)
      .accessibilityIdentifier("owner-chart-day")
    }
    .frame(height: Self.room - 6)
    .allowsHitTesting(false)
  }

  @ViewBuilder private func sectionReadout(_ value: Owner.Readout) -> some View {
    let details = value.detail.components(separatedBy: " · ")
    let when = details.first ?? ""
    let perDay = chart.labels[safe: shown] == "Today" && when.hasSuffix(", so far")
    let date = perDay ? String(when.dropLast(", so far".count)) : when
    let notCounted = value.title.hasSuffix(": not counted")
    let notSaved = value.title.hasSuffix(": not saved that day") || value.title.hasSuffix(": not saved")
    let readout: Text = {
      if notCounted || notSaved {
        return Text(verbatim: notCounted ? "Not counted" : "Not saved")
          .font(.subheadline.weight(.semibold))
          .foregroundStyle(.secondary)
      }
      let words = value.title.split(separator: " ", maxSplits: 1)
      let startsWithFigure = words.first?.first?.isNumber == true
      let figure = startsWithFigure ? String(words[0]) : value.title
      let unit = startsWithFigure && words.count == 2 ? String(words[1]) : ""
      let summary = [unit + (perDay ? " today so far" : ""), details.dropFirst().joined(separator: " · ")]
        .filter { !$0.isEmpty }.joined(separator: " · ")
      return Text(verbatim: figure).font(.subheadline.weight(.semibold)).monospacedDigit()
        + Text(verbatim: summary.isEmpty ? "" : " " + summary).font(.footnote).foregroundStyle(.secondary)
    }()
    let day = Text(verbatim: date).font(.footnote).foregroundStyle(.secondary)
    let stacked = VStack(alignment: .leading, spacing: 2) { readout; day }
      .fixedSize(horizontal: false, vertical: true)
    if textSize.isAccessibilitySize {
      stacked
    } else {
      ViewThatFits(in: .horizontal) {
        HStack(alignment: .firstTextBaseline, spacing: 8) {
          readout.fixedSize()
          Spacer(minLength: 0)
          day.fixedSize()
        }
        stacked
      }
    }
  }

  /// Each day's label under its column; past eight (five at AX sizes on detail pages), the first and the last.
  @ViewBuilder private var axis: some View {
    let limit = onDetailPage && textSize.isAccessibilitySize ? 5 : 8
    if chart.count <= limit {
      HStack(spacing: 0) {
        ForEach(chart.labels.indices, id: \.self) { i in
          Text(verbatim: chart.labels[i]).lineLimit(1).minimumScaleFactor(0.7).frame(maxWidth: .infinity)
            .fontWeight(i == shown ? .semibold : nil).foregroundStyle(i == shown ? Color.primary : .secondary)
        }
      }
    } else {
      HStack {
        Text(verbatim: chart.labels.first ?? "")
        Spacer()
        Text(verbatim: chart.labels.last ?? "")
      }
    }
  }

  /// The column under a finger `across` the chart (0…1).
  private func column(at across: CGFloat) -> Int {
    min(max(Int(across * CGFloat(chart.count)), 0), max(chart.count - 1, 0))
  }

  /// The lowest and highest the columns reach, 0 between them.
  private var range: (Double, Double) {
    var low = 0.0, high = 0.0
    for i in 0..<chart.count {
      let v = chart.series.compactMap { $0.values[safe: i] ?? nil }
      low = min(low, v.filter { $0 < 0 }.reduce(0, +))
      high = max(high, v.filter { $0 > 0 }.reduce(0, +), (chart.whole?.values[safe: i] ?? nil) ?? 0)
    }
    return (low, high > low ? high : low + 1)
  }

  private func draw(_ ctx: GraphicsContext, _ size: CGSize, _ low: Double, _ high: Double) {
    let n = chart.count, step = size.width / CGFloat(max(n, 1)), top = roomAbovePlot, height = size.height - top
    let y = { (v: Double) in top + height * CGFloat((high - v) / (high - low)) }
    let one = chart.series.count == 1
    func shade(_ i: Int) -> Double {
      if onDetailPage {
        if usesReadersBacking { return one && i != shown ? 0.55 : 1 }
        if i == chart.today { return i == shown ? 0.72 : 0.25 }
        return one && i != shown ? 0.55 : 1
      }
      let today = i == chart.today
      return one ? (i == shown ? (today ? 0.7 : 1) : today ? 0.25 : 0.4) : today ? 0.5 : 1
    }
    func rect(_ i: Int, _ from: Double, _ to: Double) -> CGRect {
      let t = y(max(from, to))
      let gap = onDetailPage ? min(4, step / 2) : step * 0.24
      return CGRect(x: CGFloat(i) * step + gap / 2, y: t, width: step - gap, height: max(1, y(min(from, to)) - t))
    }
    for i in 0..<n {
      if usesReadersBacking, let today = chart.today, i > today { continue }
      let whole = chart.whole?.values[safe: i] ?? nil
      if let whole, !onDetailPage || whole != 0 {
        let r = rect(i, 0, whole)
        let backing = if darkBacking {
          i == shown ? Self.darkPickedTabs : Self.darkTabs
        } else {
          onDetailPage ? Self.whole.opacity(i == shown ? 1 : 0.55) : Self.whole
        }
        ctx.fill(Path(roundedRect: r, cornerRadius: onDetailPage ? 2 : 0), with: .color(backing))
      }
      if onDetailPage, whole == nil || whole == 0 {
        let values = chart.series.compactMap { $0.values[safe: i] ?? nil }
        if values.allSatisfy({ $0 == 0 }) {
          let r = rect(i, 0, 0)
          let baseline = min(max(r.minY - 1.5, top + 1.5), size.height - 1.5)
          let pickedEmpty = !usesReadersBacking && i == shown
          if pickedEmpty {
            let guide = Path { p in
              p.move(to: CGPoint(x: r.midX, y: top))
              p.addLine(to: CGPoint(x: r.midX, y: baseline - 2))
            }
            ctx.stroke(guide, with: .color(.primary.opacity(0.22)), style: StrokeStyle(lineWidth: 1.5, dash: [2, 2]))
          }
          if values.isEmpty && whole == nil {
            let tick = Path { p in
              p.move(to: CGPoint(x: r.minX, y: baseline))
              p.addLine(to: CGPoint(x: r.maxX, y: baseline))
            }
            ctx.stroke(tick, with: .color(pickedEmpty ? Color.primary.opacity(0.65) : Self.mute), style: StrokeStyle(lineWidth: 2, dash: [2, 2]))
          } else {
            ctx.fill(
              Path(roundedRect: CGRect(x: r.minX, y: baseline - 1.5, width: r.width, height: 3), cornerRadius: 1.5),
              with: .color(pickedEmpty ? Color.primary.opacity(0.75) : Self.mute)
            )
          }
        }
      }
      var up = 0.0, down = 0.0
      for (s, series) in chart.series.enumerated() {
        guard let v = series.values[safe: i] ?? nil, v != 0 else { continue }
        let r = v > 0 ? rect(i, up, up + v) : rect(i, down, down + v)
        if v > 0 { up += v } else { down += v }
        ctx.fill(Path(roundedRect: r, cornerRadius: min(onDetailPage ? 2 : 3, r.width / 4)), with: .color(color(s).opacity(shade(i))))
      }
      // Several series: the day picked outlined, around all its parts.
      if !one, i == shown, up != 0 || down != 0 {
        ctx.stroke(Path(roundedRect: rect(i, down, up).insetBy(dx: -2, dy: -2), cornerRadius: 4), with: .color(.primary), lineWidth: 2)
      }
    }
    if !onDetailPage {
      ctx.fill(Path(CGRect(x: 0, y: y(0), width: size.width, height: 0.5)), with: .color(.secondary.opacity(0.5)))
    }
  }

  /// The series' colours, in a line.
  private var key: Text {
    var t = Text(verbatim: "")
    for s in chart.series.indices { t = t + Text(verbatim: "● ").foregroundStyle(color(s)) + Text(verbatim: chart.series[s].label + "   ") }
    if let w = chart.whole {
      t = t + Text(verbatim: "● ").foregroundStyle(darkBacking ? Self.darkTabs : Self.whole) + Text(verbatim: w.label)
    }
    return t.foregroundStyle(.secondary)
  }

  /// The chart's own colours, never orange or red (they mean waiting on the owner, and a fault): green, blue, grey;
  /// `mute` context only.
  private func color(_ s: Int) -> Color {
    switch chart.series[s].tone ?? ["s1", "s2", "s3"][min(s, 2)] {
    case "s2": .blue
    case "s3": .gray
    case "mute": Self.mute
    default: Self.green
    }
  }

  /// The app's green, as the dashboard's mockups draw it in each mode.
  static let green = Color(light: 0x2e6b4f, dark: 0x4fae84)
  static let mute = Color(light: 0xc7c7cc, dark: 0x48484a)
  static let whole = Color(light: 0xdde8e1, dark: 0x22382e)
  private static let darkTabs = Color(red: 96 / 255, green: 96 / 255, blue: 101 / 255)
  private static let darkPickedTabs = Color(red: 64 / 255, green: 95 / 255, blue: 89 / 255)
}

/// The first screen's small bars (Design, 15 Nov), a day each: 26 pt high and 3 pt apart, the latest day in the chart's
/// green and the others grey; a zero a 2-pt tick, red on a day that's over and grey on the day still open; a day not
/// counted a 2-pt dotted line, never a zero. No readout and no touch of their own: the card they're on is one tap into its
/// page, which charts them in full.
struct OwnerSmallBars: View {
  let values: [Double?]
  /// The day still open, if it's among them.
  let open: Int?

  static let height: CGFloat = 26, gap: CGFloat = 3

  var body: some View {
    Canvas { ctx, size in
      let n = values.count
      guard n > 0 else { return }
      let w = (size.width - Self.gap * CGFloat(n - 1)) / CGFloat(n), high = max(values.compactMap { $0 }.max() ?? 0, 1)
      for i in 0..<n {
        let x = CGFloat(i) * (w + Self.gap)
        guard let v = values[i] else {
          var line = Path()
          line.move(to: CGPoint(x: x, y: size.height - 1))
          line.addLine(to: CGPoint(x: x + w, y: size.height - 1))
          ctx.stroke(line, with: .color(OwnerChart.mute), style: StrokeStyle(lineWidth: 2, dash: [2, 2]))
          continue
        }
        guard v > 0 else {
          ctx.fill(Path(roundedRect: CGRect(x: x, y: size.height - 2, width: w, height: 2), cornerRadius: 1),
                   with: .color(i == open ? OwnerChart.mute : Owner.Tone.bad.color))
          continue
        }
        let h = max(2, size.height * CGFloat(v / high))
        ctx.fill(Path(roundedRect: CGRect(x: x, y: size.height - h, width: w, height: h), cornerRadius: 2),
                 with: .color(i == n - 1 ? OwnerChart.green : OwnerChart.mute))
      }
    }
    .frame(height: Self.height)
    .accessibilityHidden(true)
  }
}

/// A chart's taps and sideways drags, as UIKit's recognizers take them, reported as how far across (0…1) the finger is.
/// A drag that starts up or down fails at once and the page scrolls, as anywhere else: a SwiftUI drag on a scroll
/// view's content keeps it from scrolling, even one alongside it (the flow checks both).
private struct ChartTouch: UIViewRepresentable {
  let touched: (CGFloat) -> Void

  func makeUIView(context: Context) -> UIView {
    let v = UIView()
    v.backgroundColor = .clear
    v.isAccessibilityElement = false
    v.addGestureRecognizer(UITapGestureRecognizer(target: context.coordinator, action: #selector(Coordinator.touch(_:))))
    let pan = UIPanGestureRecognizer(target: context.coordinator, action: #selector(Coordinator.touch(_:)))
    pan.delegate = context.coordinator
    v.addGestureRecognizer(pan)
    return v
  }
  func updateUIView(_ v: UIView, context: Context) { context.coordinator.touched = touched }
  func makeCoordinator() -> Coordinator { Coordinator(touched) }

  @MainActor final class Coordinator: NSObject, UIGestureRecognizerDelegate {
    var touched: (CGFloat) -> Void
    init(_ touched: @escaping (CGFloat) -> Void) { self.touched = touched }
    @objc func touch(_ g: UIGestureRecognizer) {
      guard let v = g.view, v.bounds.width > 0 else { return }
      touched(min(max(g.location(in: v).x / v.bounds.width, 0), 1))
    }
    // Only a sideways drag is the chart's.
    func gestureRecognizerShouldBegin(_ g: UIGestureRecognizer) -> Bool {
      guard let pan = g as? UIPanGestureRecognizer else { return true }
      let v = pan.velocity(in: pan.view)
      return abs(v.x) > abs(v.y)
    }
  }
}

extension Color {
  init(light: UInt32, dark: UInt32) {
    func rgb(_ c: UInt32) -> UIColor { UIColor(red: CGFloat(c >> 16 & 0xff) / 255, green: CGFloat(c >> 8 & 0xff) / 255, blue: CGFloat(c & 0xff) / 255, alpha: 1) }
    self.init(uiColor: UIColor { $0.userInterfaceStyle == .dark ? rgb(dark) : rgb(light) })
  }
}

private extension Array {
  /// A value on a day it may have none for (a series shorter than its days).
  subscript(safe i: Int) -> Element? { indices.contains(i) ? self[i] : nil }
}
