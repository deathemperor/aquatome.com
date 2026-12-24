import AccountSync
import SwiftUI

/// Scoreboard detail page (`thanh-cong`): key metrics, 12-week charts, grouped week-over-week comparison cards,
/// countries, unmeasured items, and closing counting notes.
struct OwnerScoreboard: View {
  let model: OwnerScoreboardModel
  let chartRead: UUID
  let draw: OwnerDraw
  @Environment(\.dynamicTypeSize) private var textSize

  init?(section: Owner.Section, chartRead: UUID, draw: OwnerDraw) {
    guard let model = OwnerScoreboardModel(section: section) else { return nil }
    self.model = model
    self.chartRead = chartRead
    self.draw = draw
  }

  var body: some View {
    Text(verbatim: model.intro)
      .font(.footnote)
      .foregroundStyle(.secondary)
      .fixedSize(horizontal: false, vertical: true)
      .padding(.horizontal, 4)

    ForEach(model.beaconAlerts.indices, id: \.self) { i in
      OwnerDetailAlertCard(tone: .bad, title: nil, message: model.beaconAlerts[i])
    }

    keyMetricsCard

    ForEach(model.charts.indices, id: \.self) { i in
      let chart = model.charts[i]
      OwnerChart(chart: chart, sectionTitle: chart.title, allowEmptyPlot: true)
        .ownerCard()
        .id("\(chartRead.uuidString)-\(i)")
    }

    ForEach(model.groups.indices, id: \.self) { g in
      let group = model.groups[g]
      OwnerDetailHeader(title: group.title, anchor: group.anchor)
      ForEach(group.items.indices, id: \.self) { i in
        switch group.items[i] {
        case .note(let text, let tone):
          if tone == .bad || tone == .wait {
            OwnerDetailAlertCard(tone: tone, title: nil, message: text)
          } else {
            Text(verbatim: text)
              .font(.footnote)
              .foregroundStyle(.secondary)
              .padding(.horizontal, 4)
          }
        case .comparison(let rows):
          comparisonCard(rows)
        case .countries(let title, let anchor, let rows, let empty):
          OwnerDetailSubheader(title: title, anchor: anchor)
          countriesCard(rows, empty: empty)
        case .block(let block):
          draw.block(block)
        }
      }
    }

    if !model.notMeasured.isEmpty {
      OwnerDetailHeader(title: "Not measured yet", anchor: model.notMeasuredAnchor)
      VStack(alignment: .leading, spacing: 0) {
        ForEach(model.notMeasured.indices, id: \.self) { i in
          let item = model.notMeasured[i]
          if i > 0 { Divider().padding(.leading, 16) }
          VStack(alignment: .leading, spacing: 2) {
            Text(verbatim: item.name)
              .font(.subheadline.weight(.semibold))
              .fixedSize(horizontal: false, vertical: true)
            if let detail = item.detail {
              Text(verbatim: detail)
                .font(.footnote)
                .foregroundStyle(.secondary)
                .fixedSize(horizontal: false, vertical: true)
            }
          }
          .frame(maxWidth: .infinity, alignment: .leading)
          .padding(.horizontal, 16)
          .padding(.vertical, 11)
        }
      }
      .ownerCard(padded: false)
    }

    ForEach(model.extraBlocks.indices, id: \.self) { i in
      draw.block(model.extraBlocks[i])
    }

    OwnerCountingCard(lines: model.countingNotes)
  }

  private var keyMetricsCard: some View {
    VStack(alignment: .leading, spacing: 12) {
      leadTile(model.leadMetric)
      if !model.secondaryMetrics.isEmpty {
        Divider()
        if textSize.isAccessibilitySize {
          VStack(alignment: .leading, spacing: 12) {
            ForEach(model.secondaryMetrics.indices, id: \.self) { i in
              secondaryTile(model.secondaryMetrics[i])
            }
          }
        } else {
          let columns = [
            GridItem(.flexible(), spacing: 14, alignment: .topLeading),
            GridItem(.flexible(), spacing: 14, alignment: .topLeading),
          ]
          LazyVGrid(columns: columns, alignment: .leading, spacing: 12) {
            ForEach(model.secondaryMetrics.indices, id: \.self) { i in
              secondaryTile(model.secondaryMetrics[i])
            }
          }
        }
      }
    }
    .ownerCard()
  }

  private func leadTile(_ figure: Owner.Figure) -> some View {
    VStack(alignment: .leading, spacing: 4) {
      Text(verbatim: figure.label)
        .font(.subheadline.weight(.semibold))
        .foregroundStyle(.secondary)
        .fixedSize(horizontal: false, vertical: true)
      if textSize.isAccessibilitySize {
        VStack(alignment: .leading, spacing: 2) {
          Text(verbatim: figure.value)
            .font(.title.bold())
            .monospacedDigit()
          if let delta = figure.delta {
            Text(verbatim: delta.text)
              .font(.footnote.weight(.semibold))
              .monospacedDigit()
              .foregroundStyle(delta.tone == .plain ? Color.secondary : OwnerDetailTone.color(for: delta.tone))
              .fixedSize(horizontal: false, vertical: true)
          }
        }
      } else {
        HStack(alignment: .firstTextBaseline, spacing: 8) {
          Text(verbatim: figure.value)
            .font(.title.bold())
            .monospacedDigit()
          if let delta = figure.delta {
            Text(verbatim: delta.text)
              .font(.footnote.weight(.semibold))
              .monospacedDigit()
              .foregroundStyle(delta.tone == .plain ? Color.secondary : OwnerDetailTone.color(for: delta.tone))
              .fixedSize(horizontal: false, vertical: true)
          }
        }
      }
      if let sub = figure.sub {
        Text(verbatim: sub)
          .font(.footnote)
          .foregroundStyle(.secondary)
          .fixedSize(horizontal: false, vertical: true)
      }
    }
    .frame(maxWidth: .infinity, alignment: .leading)
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(Text(verbatim: OwnerDraw.said(figure.label, figure.value, figure.delta?.text, figure.delta?.tone.said, figure.sub)))
    .accessibilityIdentifier("owner-figure")
  }

  private func secondaryTile(_ figure: Owner.Figure) -> some View {
    VStack(alignment: .leading, spacing: 2) {
      Text(verbatim: figure.value)
        .font(.title3.bold())
        .monospacedDigit()
      Text(verbatim: figure.label)
        .font(.footnote)
        .foregroundStyle(.secondary)
        .fixedSize(horizontal: false, vertical: true)
      if let delta = figure.delta {
        Text(verbatim: delta.text)
          .font(.caption)
          .monospacedDigit()
          .foregroundStyle(delta.tone == .plain ? Color.secondary : OwnerDetailTone.color(for: delta.tone))
          .fixedSize(horizontal: false, vertical: true)
      }
      if let sub = figure.sub {
        Text(verbatim: sub)
          .font(.caption)
          .foregroundStyle(.secondary)
          .fixedSize(horizontal: false, vertical: true)
      }
    }
    .frame(maxWidth: .infinity, alignment: .leading)
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(Text(verbatim: OwnerDraw.said(figure.label, figure.value, figure.delta?.text, figure.delta?.tone.said, figure.sub)))
    .accessibilityIdentifier("owner-figure")
  }

  private func comparisonCard(_ rows: [OwnerScoreboardModel.ComparisonRow]) -> some View {
    VStack(spacing: 0) {
      if !textSize.isAccessibilitySize {
        HStack(alignment: .firstTextBaseline, spacing: 6) {
          Text(verbatim: "Measure")
            .frame(maxWidth: .infinity, alignment: .leading)
          Text(verbatim: "This wk")
            .frame(width: 64, alignment: .trailing)
          Text(verbatim: "Same pt")
            .frame(width: 56, alignment: .trailing)
          Text(verbatim: "Last wk")
            .frame(width: 56, alignment: .trailing)
        }
        .font(.caption2.weight(.semibold))
        .foregroundStyle(.secondary)
        .padding(.horizontal, 16)
        .padding(.top, 10)
        .padding(.bottom, 6)
        .accessibilityHidden(true)
      }

      ForEach(rows.indices, id: \.self) { i in
        if i > 0 || !textSize.isAccessibilitySize { Divider().padding(.leading, 16) }
        comparisonRow(rows[i])
      }
    }
    .ownerCard(padded: false)
  }

  private func comparisonRow(_ row: OwnerScoreboardModel.ComparisonRow) -> some View {
    let deltaColor: Color = row.deltaTone == .plain || row.deltaTone == .muted
      ? .secondary
      : OwnerDetailTone.color(for: row.deltaTone)
    let spoken = OwnerDraw.said(
      row.measure,
      row.note,
      "This week \(row.thisWeek)",
      row.delta,
      row.deltaTone.said,
      "Same point last week \(row.samePoint)",
      "All of last week \(row.allLastWeek)"
    )

    return Group {
      if textSize.isAccessibilitySize {
        VStack(alignment: .leading, spacing: 6) {
          Text(verbatim: row.measure)
            .font(.subheadline.weight(.semibold))
            .fixedSize(horizontal: false, vertical: true)
          if let note = row.note {
            Text(verbatim: note)
              .font(.footnote)
              .foregroundStyle(.secondary)
              .fixedSize(horizontal: false, vertical: true)
          }
          stackedMetricLine("This week", value: row.thisWeek, delta: row.delta, deltaColor: deltaColor, bold: true)
          stackedMetricLine("Same point last week", value: row.samePoint, delta: nil, deltaColor: .secondary, bold: false)
          stackedMetricLine("All of last week", value: row.allLastWeek, delta: nil, deltaColor: .secondary, bold: false)
        }
      } else {
        HStack(alignment: .top, spacing: 6) {
          VStack(alignment: .leading, spacing: 2) {
            Text(verbatim: row.measure)
              .font(.subheadline)
              .fixedSize(horizontal: false, vertical: true)
            if let note = row.note {
              Text(verbatim: note)
                .font(.caption)
                .foregroundStyle(.secondary)
                .fixedSize(horizontal: false, vertical: true)
            }
          }
          .frame(maxWidth: .infinity, alignment: .leading)

          VStack(alignment: .trailing, spacing: 1) {
            Text(verbatim: row.thisWeek)
              .font(.subheadline.weight(.semibold))
              .monospacedDigit()
              .lineLimit(1)
              .minimumScaleFactor(0.75)
            if let delta = row.delta {
              Text(verbatim: delta)
                .font(.caption2.weight(.semibold))
                .monospacedDigit()
                .foregroundStyle(deltaColor)
                .multilineTextAlignment(.trailing)
            }
          }
          .frame(width: 64, alignment: .trailing)

          Text(verbatim: row.samePoint)
            .font(.subheadline)
            .monospacedDigit()
            .lineLimit(1)
            .minimumScaleFactor(0.75)
            .foregroundStyle(.secondary)
            .frame(width: 56, alignment: .trailing)

          Text(verbatim: row.allLastWeek)
            .font(.subheadline)
            .monospacedDigit()
            .lineLimit(1)
            .minimumScaleFactor(0.75)
            .foregroundStyle(.secondary)
            .frame(width: 56, alignment: .trailing)
        }
      }
    }
    .padding(.horizontal, 16)
    .padding(.vertical, 11)
    .frame(maxWidth: .infinity, alignment: .leading)
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(Text(verbatim: spoken))
  }

  private func stackedMetricLine(_ label: String, value: String, delta: String?, deltaColor: Color, bold: Bool) -> some View {
    VStack(alignment: .leading, spacing: 1) {
      Text(verbatim: label)
        .font(.caption)
        .foregroundStyle(.secondary)
      let base = Text(verbatim: value)
        .font(bold ? .subheadline.weight(.semibold) : .subheadline)
        .monospacedDigit()
      if let delta {
        base + Text(verbatim: "  " + delta).font(.footnote).monospacedDigit().foregroundStyle(deltaColor)
      } else {
        base
      }
    }
  }

  private func countriesCard(_ rows: [OwnerScoreboardModel.CountryRow], empty: String?) -> some View {
    VStack(spacing: 0) {
      if rows.isEmpty {
        Text(verbatim: empty ?? "None yet.")
          .font(.subheadline)
          .foregroundStyle(.secondary)
          .frame(maxWidth: .infinity, alignment: .leading)
          .padding(.horizontal, 16)
          .padding(.vertical, 11)
      } else {
        ForEach(rows.indices, id: \.self) { i in
          if i > 0 { Divider().padding(.leading, 16) }
          OwnerRow(title: rows[i].name, figure: rows[i].readers, tone: .plain)
        }
      }
    }
    .ownerCard(padded: false)
  }
}
