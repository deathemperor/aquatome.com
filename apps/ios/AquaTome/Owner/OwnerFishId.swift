import AccountSync
import SwiftUI

/// Fish ID detail page (`nhan-dien-ca`): combined lead summary + Calls by day chart (interactive even in a zero-call
/// period), Anthropic keys card with red fault state and detail disclosure, unmatched species list, folded tables,
/// and closing counting notes.
struct OwnerFishId: View {
  let model: OwnerFishIdModel
  let chartRead: UUID
  let draw: OwnerDraw
  @Environment(\.dynamicTypeSize) private var textSize

  init?(section: Owner.Section, chartRead: UUID, draw: OwnerDraw) {
    guard let model = OwnerFishIdModel(section: section) else { return nil }
    self.model = model
    self.chartRead = chartRead
    self.draw = draw
  }

  var body: some View {
    if let statsFailure = model.statsFailure {
      OwnerDetailAlertCard(tone: .bad, title: nil, message: statsFailure)
    }

    if let lead = model.lead {
      Text(verbatim: lead.heading)
        .font(.subheadline)
        .foregroundStyle(.secondary)
        .padding(.horizontal, 4)

      VStack(alignment: .leading, spacing: 10) {
        leadFigures(lead.figures)
        Divider()
        OwnerChart(
          chart: lead.chart,
          sectionTitle: lead.chart.title,
          allowEmptyPlot: true,
          emptyNote: lead.zeroCallNote
        )
        .id(chartRead)
      }
      .ownerCard()

      if let note = lead.chartNote {
        Text(verbatim: note)
          .font(.footnote)
          .foregroundStyle(.secondary)
          .padding(.horizontal, 4)
      }
    }

    if let keys = model.keys {
      OwnerDetailHeader(title: keys.title, anchor: keys.anchor)
      keysSection(keys)
    }

    if let unmatched = model.unmatched {
      OwnerDetailHeader(title: unmatched.title, anchor: unmatched.anchor)
      unmatchedCard(unmatched)
    }

    if let more = model.more {
      OwnerDetailHeader(title: more.title, anchor: more.anchor)
      moreCard(more)
    }

    ForEach(model.extraBlocks.indices, id: \.self) { i in
      draw.block(model.extraBlocks[i])
    }

    OwnerCountingCard(lines: model.countingNotes)
  }

  @ViewBuilder private func leadFigures(_ figures: [Owner.Figure]) -> some View {
    if textSize.isAccessibilitySize {
      VStack(alignment: .leading, spacing: 10) {
        ForEach(figures.indices, id: \.self) { i in
          leadFigureCell(figures[i])
        }
      }
    } else {
      HStack(alignment: .top, spacing: 10) {
        ForEach(figures.indices, id: \.self) { i in
          leadFigureCell(figures[i])
            .frame(maxWidth: .infinity, alignment: .leading)
        }
      }
    }
  }

  /// Comparison subtitles stay muted secondary so higher Claude cost is never tinted green (pages.ts:327).
  private func leadFigureCell(_ figure: Owner.Figure) -> some View {
    VStack(alignment: .leading, spacing: 2) {
      Text(verbatim: figure.value)
        .font(.title2.bold())
        .monospacedDigit()
      Text(verbatim: figure.label)
        .font(.footnote)
        .foregroundStyle(.secondary)
        .fixedSize(horizontal: false, vertical: true)
      if let delta = figure.delta {
        Text(verbatim: delta.text)
          .font(.caption)
          .foregroundStyle(.secondary)
          .fixedSize(horizontal: false, vertical: true)
      }
      if let sub = figure.sub {
        Text(verbatim: sub)
          .font(.caption)
          .foregroundStyle(.secondary)
          .fixedSize(horizontal: false, vertical: true)
      }
    }
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(Text(verbatim: OwnerDraw.said(figure.label, figure.value, figure.delta?.text, figure.sub)))
    .accessibilityIdentifier("owner-figure")
  }

  @ViewBuilder private func keysSection(_ keys: OwnerFishIdModel.KeysSection) -> some View {
    if let failure = keys.failureNote {
      OwnerDetailAlertCard(tone: .bad, title: nil, message: failure)
    } else if keys.rows.isEmpty {
      VStack(spacing: 0) {
        Text(verbatim: keys.emptyNote ?? "No keys.")
          .font(.subheadline)
          .foregroundStyle(.secondary)
          .frame(maxWidth: .infinity, alignment: .leading)
          .padding(.horizontal, 16)
          .padding(.vertical, 11)
        if let detail = keys.detailTable {
          Divider().padding(.leading, 16)
          OwnerFoldedRow(table: detail, draw: draw)
        }
      }
      .ownerCard(padded: false)
    } else {
      VStack(spacing: 0) {
        if let since = keys.sinceHeader, !textSize.isAccessibilitySize {
          HStack {
            Text(verbatim: "Key")
            Spacer()
            Text(verbatim: since)
          }
          .font(.caption2.weight(.semibold))
          .foregroundStyle(.secondary)
          .padding(.horizontal, 16)
          .padding(.top, 10)
          .padding(.bottom, 6)
          .accessibilityHidden(true)
        }
        ForEach(keys.rows.indices, id: \.self) { i in
          if i > 0 || (!textSize.isAccessibilitySize && keys.sinceHeader != nil) {
            Divider().padding(.leading, 16)
          }
          keyRow(keys.rows[i], sinceHeader: keys.sinceHeader)
        }
        if let detail = keys.detailTable {
          Divider().padding(.leading, 16)
          OwnerFoldedRow(table: detail, draw: draw)
        }
      }
      .ownerCard(padded: false)
    }

    if let badSecret = keys.badSecretNote {
      OwnerDetailAlertCard(tone: .bad, title: nil, message: badSecret)
    }

    ForEach(keys.extraBlocks.indices, id: \.self) { i in
      draw.block(keys.extraBlocks[i])
    }
  }

  private func keyRow(_ row: OwnerFishIdModel.KeyRow, sinceHeader: String?) -> some View {
    let stateLine = [row.state, row.stateDetail].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " · ")
    let stateColor: Color = row.stateTone == .bad
      ? OwnerDetailTone.bad
      : (row.stateTone == .plain || row.stateTone == .muted ? .secondary : OwnerDetailTone.color(for: row.stateTone))

    let left = VStack(alignment: .leading, spacing: 2) {
      HStack(alignment: .firstTextBaseline, spacing: 6) {
        Text(verbatim: row.name)
          .font(.subheadline.weight(.semibold))
        if let sub = row.subtitle, !textSize.isAccessibilitySize {
          Text(verbatim: sub)
            .font(.caption)
            .foregroundStyle(.secondary)
            .monospacedDigit()
        }
      }
      if let sub = row.subtitle, textSize.isAccessibilitySize {
        Text(verbatim: sub)
          .font(.caption)
          .foregroundStyle(.secondary)
          .monospacedDigit()
      }
      Text(verbatim: stateLine)
        .font(row.stateTone == .bad ? .footnote.weight(.semibold) : .footnote)
        .foregroundStyle(stateColor)
        .fixedSize(horizontal: false, vertical: true)
    }

    let right = VStack(alignment: textSize.isAccessibilitySize ? .leading : .trailing, spacing: 1) {
      if textSize.isAccessibilitySize, let sinceHeader {
        Text(verbatim: sinceHeader)
          .font(.caption)
          .foregroundStyle(.secondary)
      }
      Text(verbatim: row.calls)
        .font(.subheadline.weight(.semibold))
        .monospacedDigit()
      if let detail = row.callsDetail {
        Text(verbatim: detail)
          .font(.caption)
          .foregroundStyle(.secondary)
      }
    }

    return Group {
      if textSize.isAccessibilitySize {
        VStack(alignment: .leading, spacing: 6) { left; right }
      } else {
        HStack(alignment: .top, spacing: 10) {
          left.frame(maxWidth: .infinity, alignment: .leading)
          right
        }
      }
    }
    .padding(.horizontal, 16)
    .padding(.vertical, 11)
    .frame(maxWidth: .infinity, alignment: .leading)
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(Text(verbatim: OwnerDraw.said(row.name, row.subtitle, stateLine, row.stateTone.said, sinceHeader, row.calls, row.callsDetail)))
  }

  private func unmatchedCard(_ unmatched: OwnerFishIdModel.UnmatchedSection) -> some View {
    VStack(spacing: 0) {
      if unmatched.rows.isEmpty {
        Text(verbatim: unmatched.empty ?? "None yet.")
          .font(.subheadline)
          .foregroundStyle(.secondary)
          .frame(maxWidth: .infinity, alignment: .leading)
          .padding(.horizontal, 16)
          .padding(.vertical, 11)
      } else {
        ForEach(unmatched.rows.indices, id: \.self) { i in
          let row = unmatched.rows[i]
          if i > 0 { Divider().padding(.leading, 16) }
          VStack(alignment: .leading, spacing: 6) {
            if textSize.isAccessibilitySize {
              VStack(alignment: .leading, spacing: 2) {
                Text(verbatim: row.scientificName)
                  .italic()
                  .font(.subheadline.weight(.semibold))
                Text(verbatim: row.countText)
                  .font(.subheadline.weight(.semibold))
                  .monospacedDigit()
              }
            } else {
              HStack(alignment: .firstTextBaseline, spacing: 10) {
                Text(verbatim: row.scientificName)
                  .italic()
                  .font(.subheadline.weight(.semibold))
                  .frame(maxWidth: .infinity, alignment: .leading)
                Text(verbatim: row.countText)
                  .font(.subheadline.weight(.semibold))
                  .monospacedDigit()
              }
            }
            Text(verbatim: "\(row.averageConfidence) sure, on average")
              .font(.caption)
              .foregroundStyle(.secondary)
            OwnerProgressBar(fraction: row.share, tint: OwnerChart.green, height: 4)
          }
          .padding(.horizontal, 16)
          .padding(.vertical, 11)
          .accessibilityElement(children: .ignore)
          .accessibilityLabel(Text(verbatim: OwnerDraw.said(row.scientificName, row.countText, "\(row.averageConfidence) sure, on average")))
        }
      }
    }
    .ownerCard(padded: false)
  }

  @ViewBuilder private func moreCard(_ more: OwnerFishIdModel.MoreSection) -> some View {
    VStack(spacing: 0) {
      ForEach(more.tables.indices, id: \.self) { i in
        if i > 0 { Divider().padding(.leading, 16) }
        OwnerFoldedRow(table: more.tables[i], draw: draw)
      }
    }
    .ownerCard(padded: false)

    ForEach(more.extraBlocks.indices, id: \.self) { i in
      draw.block(more.extraBlocks[i])
    }
  }
}
