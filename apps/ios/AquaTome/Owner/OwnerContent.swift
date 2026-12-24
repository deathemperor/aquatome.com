import AccountSync
import SwiftUI

/// Content and engine detail page (`noi-dung`): Quality lists, Totals, Growth stacked charts with period totals,
/// Engine status/video chart/rewrite meter/page sources, Missing & expandable low-score review notes, remaining
/// breakdowns, and closing counting notes.
struct OwnerContent: View {
  let model: OwnerContentModel
  let chartRead: UUID
  let draw: OwnerDraw
  @Environment(\.dynamicTypeSize) private var textSize

  init?(section: Owner.Section, chartRead: UUID, draw: OwnerDraw) {
    guard let model = OwnerContentModel(section: section) else { return nil }
    self.model = model
    self.chartRead = chartRead
    self.draw = draw
  }

  var body: some View {
    Text(verbatim: model.buildNote)
      .font(.footnote)
      .foregroundStyle(.secondary)
      .fixedSize(horizontal: false, vertical: true)
      .padding(.horizontal, 4)

    ForEach(model.sections.indices, id: \.self) { i in
      switch model.sections[i] {
      case .quality(let section):
        qualityView(section)
      case .totals(let section):
        totalsView(section)
      case .growth(let section):
        growthView(section)
      case .engine(let section):
        engineView(section)
      case .missing(let section):
        missingView(section)
      case .generic(let section):
        genericView(section)
      }
    }

    OwnerCountingCard(lines: model.countingNotes)
  }

  // MARK: - Quality

  @ViewBuilder private func qualityView(_ section: OwnerContentModel.QualitySection) -> some View {
    OwnerDetailHeader(title: section.title, anchor: section.anchor)
    if let status = section.statusNote {
      statusBlock(status.text, tone: status.tone)
    } else {
      if !section.summaryFigures.isEmpty {
        qualitySummaryCard(section.summaryFigures)
      }
      ForEach(section.lists.indices, id: \.self) { i in
        let list = section.lists[i]
        OwnerDetailSubheader(title: list.title, subtitle: list.subtitle)
        switch list.kind {
        case .scored(let rows, let empty):
          scoredListCard(rows, empty: empty)
        case .gaps(let rows, let empty):
          gapsListCard(rows, empty: empty)
        case .table(let table):
          draw.block(.table(table))
        }
      }
      ForEach(section.extraBlocks.indices, id: \.self) { i in
        draw.block(section.extraBlocks[i])
      }
    }
  }

  /// Key-value row card for Quality summary metrics (`Pages with data`, `Ranked`, `Search Console`).
  private func qualitySummaryCard(_ items: [Owner.Figure]) -> some View {
    VStack(spacing: 0) {
      ForEach(items.indices, id: \.self) { i in
        if i > 0 { Divider().padding(.leading, 16) }
        qualitySummaryRow(items[i])
      }
    }
    .ownerCard(padded: false)
  }

  private func qualitySummaryRow(_ figure: Owner.Figure) -> some View {
    let isNumeric = OwnerDetailsFormat.integerCount(figure.value) != nil
    let labelStack = VStack(alignment: .leading, spacing: 2) {
      Text(verbatim: figure.label)
        .font(.subheadline)
        .foregroundStyle(.primary)
        .fixedSize(horizontal: false, vertical: true)
      if let sub = figure.sub, !sub.isEmpty {
        Text(verbatim: sub)
          .font(.caption)
          .foregroundStyle(.secondary)
          .fixedSize(horizontal: false, vertical: true)
      }
    }
    var valueText = Text(verbatim: figure.value)
      .font(isNumeric ? .subheadline.weight(.semibold) : .subheadline)
      .monospacedDigit()
      .foregroundStyle(isNumeric ? Color.primary : Color.secondary)
    if let delta = figure.delta {
      valueText = valueText + Text(verbatim: " " + delta.text)
        .font(.footnote)
        .monospacedDigit()
        .foregroundStyle(delta.tone == .plain ? Color.secondary : OwnerDetailTone.color(for: delta.tone))
    }

    return Group {
      if textSize.isAccessibilitySize {
        VStack(alignment: .leading, spacing: 4) {
          labelStack
          valueText
            .fixedSize(horizontal: false, vertical: true)
        }
      } else {
        HStack(alignment: .firstTextBaseline, spacing: 12) {
          labelStack
            .frame(maxWidth: .infinity, alignment: .leading)
          valueText
            .multilineTextAlignment(.trailing)
            .fixedSize(horizontal: false, vertical: true)
            .layoutPriority(1)
        }
      }
    }
    .frame(maxWidth: .infinity, alignment: .leading)
    .padding(.horizontal, 16)
    .padding(.vertical, 11)
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(Text(verbatim: OwnerDraw.said(figure.label, figure.value, figure.delta?.text, figure.delta?.tone.said, figure.sub)))
    .accessibilityIdentifier("owner-figure")
  }

  private func scoredListCard(_ rows: [OwnerContentModel.ScoredRow], empty: String?) -> some View {
    VStack(spacing: 0) {
      if rows.isEmpty {
        Text(verbatim: empty ?? "No page has enough data yet.")
          .font(.subheadline)
          .foregroundStyle(.secondary)
          .frame(maxWidth: .infinity, alignment: .leading)
          .padding(.horizontal, 16)
          .padding(.vertical, 11)
      } else {
        ForEach(rows.indices, id: \.self) { i in
          let row = rows[i]
          if i > 0 { Divider().padding(.leading, 16) }
          scoredRow(row)
        }
      }
    }
    .ownerCard(padded: false)
  }

  /// Neutral score badge (never `wait` orange); linked title in app green; reason wraps underneath.
  private func scoredRow(_ row: OwnerContentModel.ScoredRow) -> AnyView {
    let titleText = Text(verbatim: row.page.title)
      .font(.subheadline.weight(.semibold))
      .foregroundStyle(row.page.to == nil ? Color.primary : OwnerChart.green)
      .fixedSize(horizontal: false, vertical: true)
    let badge = Text(verbatim: row.score)
      .font(.caption.weight(.semibold))
      .monospacedDigit()
      .foregroundStyle(row.score == "—" ? Color.secondary : Color.primary)
      .padding(.horizontal, 8)
      .padding(.vertical, 3)
      .background(Color(uiColor: .tertiarySystemFill), in: Capsule())

    let content = VStack(alignment: .leading, spacing: 4) {
      if textSize.isAccessibilitySize {
        titleText
        badge
      } else {
        HStack(alignment: .firstTextBaseline, spacing: 10) {
          titleText.frame(maxWidth: .infinity, alignment: .leading)
          badge
        }
      }
      Text(verbatim: row.why)
        .font(.footnote)
        .foregroundStyle(.secondary)
        .fixedSize(horizontal: false, vertical: true)
    }
    .frame(maxWidth: .infinity, alignment: .leading)
    .padding(.horizontal, 16)
    .padding(.vertical, 11)
    .contentShape(.rect)
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(Text(verbatim: OwnerDraw.said(row.page.title, "score \(row.score)", row.why)))

    return draw.go(row.page.to, AnyView(content), "")
  }

  private func gapsListCard(_ rows: [OwnerContentModel.GapRow], empty: String?) -> some View {
    VStack(spacing: 0) {
      if rows.isEmpty {
        Text(verbatim: empty ?? "No gap with enough demand yet.")
          .font(.subheadline)
          .foregroundStyle(.secondary)
          .frame(maxWidth: .infinity, alignment: .leading)
          .padding(.horizontal, 16)
          .padding(.vertical, 11)
      } else {
        ForEach(rows.indices, id: \.self) { i in
          let row = rows[i]
          if i > 0 { Divider().padding(.leading, 16) }
          VStack(alignment: .leading, spacing: 4) {
            if textSize.isAccessibilitySize {
              Text(verbatim: row.askedFor)
                .font(.subheadline.weight(.semibold))
                .fixedSize(horizontal: false, vertical: true)
              Text(verbatim: row.source)
                .font(.caption)
                .foregroundStyle(.secondary)
            } else {
              HStack(alignment: .firstTextBaseline, spacing: 10) {
                Text(verbatim: row.askedFor)
                  .font(.subheadline.weight(.semibold))
                  .frame(maxWidth: .infinity, alignment: .leading)
                  .fixedSize(horizontal: false, vertical: true)
                Text(verbatim: row.source)
                  .font(.caption)
                  .foregroundStyle(.secondary)
              }
            }
            Text(verbatim: row.why)
              .font(.footnote)
              .foregroundStyle(.secondary)
              .fixedSize(horizontal: false, vertical: true)
          }
          .frame(maxWidth: .infinity, alignment: .leading)
          .padding(.horizontal, 16)
          .padding(.vertical, 11)
          .accessibilityElement(children: .ignore)
          .accessibilityLabel(Text(verbatim: OwnerDraw.said(row.askedFor, row.source, row.why)))
        }
      }
    }
    .ownerCard(padded: false)
  }

  // MARK: - Totals

  @ViewBuilder private func totalsView(_ section: OwnerContentModel.TotalsSection) -> some View {
    OwnerDetailHeader(title: section.title, anchor: section.anchor)
    if !section.figures.isEmpty {
      OwnerFigures(items: section.figures).ownerCard()
    }
    if !section.rows.isEmpty {
      VStack(spacing: 0) {
        if !textSize.isAccessibilitySize {
          HStack(alignment: .firstTextBaseline, spacing: 6) {
            Text(verbatim: "Kind").frame(maxWidth: .infinity, alignment: .leading)
            Text(verbatim: "Items").frame(width: 48, alignment: .trailing)
            Text(verbatim: "ID").frame(width: 40, alignment: .trailing)
            Text(verbatim: "TH").frame(width: 40, alignment: .trailing)
            Text(verbatim: "MS").frame(width: 40, alignment: .trailing)
          }
          .font(.caption2.weight(.semibold))
          .foregroundStyle(.secondary)
          .padding(.horizontal, 16)
          .padding(.top, 10)
          .padding(.bottom, 6)
          .accessibilityHidden(true)
        }

        ForEach(section.rows.indices, id: \.self) { i in
          let row = section.rows[i]
          if i > 0 || !textSize.isAccessibilitySize { Divider().padding(.leading, 16) }
          Group {
            if textSize.isAccessibilitySize {
              VStack(alignment: .leading, spacing: 3) {
                Text(verbatim: row.kind).font(.subheadline.weight(.semibold))
                Text(verbatim: "Items \(row.items)").font(.subheadline).monospacedDigit()
                Text(verbatim: "ID \(row.indonesian) · TH \(row.thai) · MS \(row.malay)")
                  .font(.footnote).monospacedDigit().foregroundStyle(.secondary)
              }
            } else {
              HStack(alignment: .firstTextBaseline, spacing: 6) {
                Text(verbatim: row.kind)
                  .font(.subheadline)
                  .frame(maxWidth: .infinity, alignment: .leading)
                  .fixedSize(horizontal: false, vertical: true)
                Text(verbatim: row.items)
                  .font(.subheadline.weight(.semibold)).monospacedDigit()
                  .lineLimit(1).minimumScaleFactor(0.75)
                  .frame(width: 48, alignment: .trailing)
                Text(verbatim: row.indonesian)
                  .font(.subheadline).monospacedDigit().foregroundStyle(.secondary)
                  .lineLimit(1).minimumScaleFactor(0.75)
                  .frame(width: 40, alignment: .trailing)
                Text(verbatim: row.thai)
                  .font(.subheadline).monospacedDigit().foregroundStyle(.secondary)
                  .lineLimit(1).minimumScaleFactor(0.75)
                  .frame(width: 40, alignment: .trailing)
                Text(verbatim: row.malay)
                  .font(.subheadline).monospacedDigit().foregroundStyle(.secondary)
                  .lineLimit(1).minimumScaleFactor(0.75)
                  .frame(width: 40, alignment: .trailing)
              }
            }
          }
          .padding(.horizontal, 16)
          .padding(.vertical, 11)
          .frame(maxWidth: .infinity, alignment: .leading)
          .accessibilityElement(children: .ignore)
          .accessibilityLabel(Text(verbatim: OwnerDraw.said(row.kind, "\(row.items) items", "Indonesian \(row.indonesian)", "Thai \(row.thai)", "Malay \(row.malay)")))
        }
      }
      .ownerCard(padded: false)
    }
    ForEach(section.extraBlocks.indices, id: \.self) { i in
      draw.block(section.extraBlocks[i])
    }
  }

  // MARK: - Growth

  @ViewBuilder private func growthView(_ section: OwnerContentModel.GrowthSection) -> some View {
    OwnerDetailHeader(title: section.title, anchor: section.anchor)
    if let status = section.statusNote {
      statusBlock(status.text, tone: status.tone)
    } else {
      ForEach(section.charts.indices, id: \.self) { i in
        let item = section.charts[i]
        OwnerChart(
          chart: item.chart,
          sectionTitle: item.chart.title,
          allowEmptyPlot: true,
          periodSummary: item.periodSummary
        )
        .ownerCard()
        .id("\(chartRead.uuidString)-growth-\(i)")
      }
      if let title = section.bySourceTitle {
        OwnerDetailSubheader(title: title)
        VStack(spacing: 0) {
          if section.bySourceRows.isEmpty {
            Text(verbatim: section.bySourceEmpty ?? "None yet.")
              .font(.subheadline)
              .foregroundStyle(.secondary)
              .frame(maxWidth: .infinity, alignment: .leading)
              .padding(.horizontal, 16)
              .padding(.vertical, 11)
          } else {
            ForEach(section.bySourceRows.indices, id: \.self) { i in
              if i > 0 { Divider().padding(.leading, 16) }
              OwnerRow(title: section.bySourceRows[i].source, figure: section.bySourceRows[i].added, tone: .plain)
            }
          }
        }
        .ownerCard(padded: false)
      }
      ForEach(section.extraBlocks.indices, id: \.self) { i in
        draw.block(section.extraBlocks[i])
      }
    }
  }

  // MARK: - Engine

  @ViewBuilder private func engineView(_ section: OwnerContentModel.EngineSection) -> some View {
    OwnerDetailHeader(title: section.title, anchor: section.anchor)
    if let status = section.statusNote {
      statusBlock(status.text, tone: status.tone)
    } else {
      if let waitAlert = section.waitAlert {
        OwnerDetailAlertCard(tone: .wait, title: "Needs your browser check", message: waitAlert)
      }

      if let videosTitle = section.videosTitle {
        OwnerDetailSubheader(title: videosTitle)
        VStack(alignment: .leading, spacing: 12) {
          if !section.videoFigures.isEmpty {
            engineVideoFigures(section.videoFigures)
          }
          if let chart = section.videoChart {
            if !section.videoFigures.isEmpty { Divider() }
            OwnerChart(chart: chart, sectionTitle: chart.title, allowEmptyPlot: true)
              .id("\(chartRead.uuidString)-videos")
          }
        }
        .ownerCard()
      }

      if let rewriteTitle = section.rewriteTitle, !section.rewriteFigures.isEmpty {
        OwnerDetailSubheader(title: rewriteTitle)
        rewriteCard(section.rewriteFigures)
      }

      if let sourcesTitle = section.sourcesTitle {
        OwnerDetailSubheader(title: sourcesTitle)
        engineSourcesCard(section.sources, empty: section.sourcesEmpty)
      }

      if let footnote = section.footnote {
        Text(verbatim: footnote)
          .font(.footnote)
          .foregroundStyle(.secondary)
          .fixedSize(horizontal: false, vertical: true)
          .padding(.horizontal, 4)
      }

      ForEach(section.extraBlocks.indices, id: \.self) { i in
        draw.block(section.extraBlocks[i])
      }
    }
  }

  @ViewBuilder private func engineVideoFigures(_ items: [Owner.Figure]) -> some View {
    if textSize.isAccessibilitySize {
      VStack(alignment: .leading, spacing: 10) {
        ForEach(items.indices, id: \.self) { i in engineVideoTile(items[i]) }
      }
    } else {
      let columns = [
        GridItem(.flexible(), spacing: 12, alignment: .topLeading),
        GridItem(.flexible(), spacing: 12, alignment: .topLeading),
      ]
      LazyVGrid(columns: columns, alignment: .leading, spacing: 10) {
        ForEach(items.indices, id: \.self) { i in engineVideoTile(items[i]) }
      }
    }
  }

  private func engineVideoTile(_ figure: Owner.Figure) -> some View {
    let isFailedCount = figure.label == "Failed 3 times" && (OwnerDetailsFormat.integerCount(figure.value) ?? 0) > 0
    return VStack(alignment: .leading, spacing: 2) {
      Text(verbatim: figure.value)
        .font(.title2.bold())
        .monospacedDigit()
        .foregroundStyle(isFailedCount ? OwnerDetailTone.bad : Color.primary)
      Text(verbatim: figure.label)
        .font(.footnote)
        .foregroundStyle(isFailedCount ? OwnerDetailTone.bad : Color.secondary)
        .fixedSize(horizontal: false, vertical: true)
      if let sub = figure.sub {
        Text(verbatim: sub)
          .font(.caption)
          .foregroundStyle(.secondary)
          .fixedSize(horizontal: false, vertical: true)
      }
    }
    .frame(maxWidth: .infinity, alignment: .leading)
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(Text(verbatim: OwnerDraw.said(figure.label, figure.value, isFailedCount ? Owner.Tone.bad.said : nil, figure.sub)))
    .accessibilityIdentifier("owner-figure")
  }

  private func rewriteCard(_ figures: [Owner.Figure]) -> some View {
    let primary = figures[0]
    let secondary = figures.dropFirst().first
    let percent = primary.meter.map { "\(Int(($0 * 100).rounded()))%" }

    return VStack(alignment: .leading, spacing: 8) {
      if textSize.isAccessibilitySize {
        VStack(alignment: .leading, spacing: 2) {
          Text(verbatim: primary.label).font(.subheadline.weight(.semibold)).foregroundStyle(.secondary)
          Text(verbatim: primary.value).font(.title2.bold()).monospacedDigit()
          if let percent {
            Text(verbatim: percent).font(.subheadline.weight(.semibold)).monospacedDigit().foregroundStyle(OwnerChart.green)
          }
        }
      } else {
        HStack(alignment: .firstTextBaseline) {
          VStack(alignment: .leading, spacing: 2) {
            Text(verbatim: primary.label).font(.footnote).foregroundStyle(.secondary)
            Text(verbatim: primary.value).font(.title2.bold()).monospacedDigit()
          }
          Spacer()
          if let percent {
            Text(verbatim: percent).font(.title3.weight(.semibold)).monospacedDigit().foregroundStyle(OwnerChart.green)
          }
        }
      }

      if let meter = primary.meter {
        OwnerProgressBar(fraction: meter, tint: OwnerChart.green, height: 6)
      }

      if let sub = primary.sub {
        Text(verbatim: sub).font(.footnote).foregroundStyle(.secondary)
      }

      if let secondary {
        Divider()
        let lead = "\(secondary.value) \(secondary.label.lowercased())"
        let detail = [lead, secondary.sub].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " · ")
        Text(verbatim: detail)
          .font(.footnote)
          .monospacedDigit()
          .foregroundStyle(.secondary)
          .fixedSize(horizontal: false, vertical: true)
      }
    }
    .ownerCard()
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(Text(verbatim: OwnerDraw.said(primary.label, primary.value, primary.sub, secondary?.label, secondary?.value, secondary?.sub)))
    .accessibilityIdentifier("owner-figure")
  }

  private func engineSourcesCard(_ sources: [OwnerContentModel.EngineSourceRow], empty: String?) -> some View {
    VStack(spacing: 0) {
      if sources.isEmpty {
        Text(verbatim: empty ?? "None yet.")
          .font(.subheadline)
          .foregroundStyle(.secondary)
          .frame(maxWidth: .infinity, alignment: .leading)
          .padding(.horizontal, 16)
          .padding(.vertical, 11)
      } else {
        ForEach(sources.indices, id: \.self) { i in
          if i > 0 { Divider().padding(.leading, 16) }
          engineSourceRow(sources[i])
        }
      }
    }
    .ownerCard(padded: false)
  }

  /// Displays all 8 server columns (`Source`, `Last change`, `Waiting`, `Failed 3 times`, `Blocked`, `Addresses found`,
  /// `Made pages`, `Skipped`) in a wrapped card layout without dropping columns or sideways scrolling.
  private func engineSourceRow(_ row: OwnerContentModel.EngineSourceRow) -> some View {
    let hasFailed = (OwnerDetailsFormat.integerCount(row.failed) ?? 0) > 0
    let hasBlockedWait = row.tone == .wait && (OwnerDetailsFormat.integerCount(row.blocked) ?? 0) > 0

    let nameText = Text(verbatim: row.name)
      .font(.subheadline.weight(.semibold))
      .fixedSize(horizontal: false, vertical: true)

    let badgeColor = OwnerDetailTone.color(for: row.tone)
    let badgeText = (row.badge?.isEmpty == false) ? row.badge : nil

    let standardColumns = Array(
      repeating: GridItem(.flexible(), spacing: 10, alignment: .topLeading),
      count: 3
    )

    return VStack(alignment: .leading, spacing: 8) {
      if textSize.isAccessibilitySize {
        VStack(alignment: .leading, spacing: 4) {
          nameText
          if let badgeText {
            Text(verbatim: badgeText)
              .font(.caption2.weight(.semibold))
              .foregroundStyle(badgeColor)
              .padding(.horizontal, 6)
              .padding(.vertical, 2)
              .background(badgeColor.opacity(0.14), in: Capsule())
          }
          Text(verbatim: "Last change: \(row.lastChange)")
            .font(.caption)
            .foregroundStyle(.secondary)
            .monospacedDigit()
            .fixedSize(horizontal: false, vertical: true)
        }
      } else {
        HStack(alignment: .firstTextBaseline, spacing: 8) {
          HStack(alignment: .firstTextBaseline, spacing: 6) {
            nameText
            if let badgeText {
              Text(verbatim: badgeText)
                .font(.caption2.weight(.semibold))
                .foregroundStyle(badgeColor)
                .padding(.horizontal, 6)
                .padding(.vertical, 2)
                .background(badgeColor.opacity(0.14), in: Capsule())
            }
          }
          Spacer(minLength: 4)
          Text(verbatim: row.lastChange)
            .font(.caption)
            .foregroundStyle(.secondary)
            .monospacedDigit()
            .multilineTextAlignment(.trailing)
        }
      }

      if textSize.isAccessibilitySize {
        VStack(alignment: .leading, spacing: 6) {
          sourceStat("Waiting", row.waiting, color: .primary)
          sourceStat("Failed", row.failed, color: hasFailed ? OwnerDetailTone.bad : .secondary)
          sourceStat("Blocked", row.blocked, color: hasBlockedWait ? OwnerDetailTone.wait : .secondary)
          sourceStat("Found", row.found, color: .secondary)
          sourceStat("Made", row.made, color: .primary)
          sourceStat("Skipped", row.skipped, color: .secondary)
        }
      } else {
        LazyVGrid(columns: standardColumns, alignment: .leading, spacing: 6) {
          sourceStat("Waiting", row.waiting, color: .primary)
          sourceStat("Failed", row.failed, color: hasFailed ? OwnerDetailTone.bad : .secondary)
          sourceStat("Blocked", row.blocked, color: hasBlockedWait ? OwnerDetailTone.wait : .secondary)
          sourceStat("Found", row.found, color: .secondary)
          sourceStat("Made", row.made, color: .primary)
          sourceStat("Skipped", row.skipped, color: .secondary)
        }
      }
    }
    .padding(.horizontal, 16)
    .padding(.vertical, 11)
    .frame(maxWidth: .infinity, alignment: .leading)
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(Text(verbatim: OwnerDraw.said(
      row.name, row.badge, row.tone.said,
      "Last change \(row.lastChange)",
      "Waiting \(row.waiting)",
      "Failed 3 times \(row.failed)",
      "Blocked \(row.blocked)",
      "Addresses found \(row.found)",
      "Made pages \(row.made)",
      "Skipped \(row.skipped)"
    )))
  }

  private func sourceStat(_ label: String, _ value: String, color: Color) -> some View {
    VStack(alignment: .leading, spacing: 1) {
      Text(verbatim: label)
        .font(.caption2)
        .foregroundStyle(.secondary)
      Text(verbatim: value)
        .font(.footnote.weight(.semibold))
        .monospacedDigit()
        .foregroundStyle(color)
        .fixedSize(horizontal: false, vertical: true)
    }
  }

  // MARK: - Missing & low scores

  @ViewBuilder private func missingView(_ section: OwnerContentModel.MissingSection) -> some View {
    OwnerDetailHeader(title: section.title, anchor: section.anchor)
    if let note = section.note {
      Text(verbatim: note)
        .font(.footnote)
        .foregroundStyle(.secondary)
        .fixedSize(horizontal: false, vertical: true)
        .padding(.horizontal, 4)
    }

    ForEach(section.kinds.indices, id: \.self) { k in
      let kind = section.kinds[k]
      OwnerDetailSubheader(title: kind.title)
      VStack(spacing: 0) {
        ForEach(kind.items.indices, id: \.self) { i in
          let item = kind.items[i]
          if i > 0 { Divider().padding(.leading, 16) }
          VStack(alignment: .leading, spacing: 6) {
            if textSize.isAccessibilitySize {
              VStack(alignment: .leading, spacing: 2) {
                Text(verbatim: item.figure.label)
                  .font(.subheadline)
                  .fixedSize(horizontal: false, vertical: true)
                Text(verbatim: [item.figure.value, item.figure.sub].compactMap { $0 }.joined(separator: " · "))
                  .font(.subheadline.weight(.semibold))
                  .monospacedDigit()
              }
            } else {
              HStack(alignment: .firstTextBaseline, spacing: 10) {
                Text(verbatim: item.figure.label)
                  .font(.subheadline)
                  .frame(maxWidth: .infinity, alignment: .leading)
                  .fixedSize(horizontal: false, vertical: true)
                (Text(verbatim: item.figure.value).font(.subheadline.weight(.semibold)).monospacedDigit()
                 + Text(verbatim: item.figure.sub.map { " · " + $0 } ?? "").font(.footnote).monospacedDigit().foregroundStyle(.secondary))
              }
            }
            if let meter = item.figure.meter {
              OwnerProgressBar(fraction: meter, tint: OwnerChart.green, height: 4)
            }
          }
          .padding(.horizontal, 16)
          .padding(.vertical, 11)
          .accessibilityElement(children: .ignore)
          .accessibilityLabel(Text(verbatim: OwnerDraw.said(item.figure.label, item.figure.value, item.figure.sub)))
          .accessibilityIdentifier("owner-figure")

          if let folded = item.foldedTable {
            Divider().padding(.leading, 16)
            OwnerFoldedRow(table: folded, draw: draw)
          }
        }
      }
      .ownerCard(padded: false)
    }

    if let low = section.lowScore {
      lowScoreView(low)
    }

    ForEach(section.extraBlocks.indices, id: \.self) { i in
      draw.block(section.extraBlocks[i])
    }
  }

  @ViewBuilder private func lowScoreView(_ low: OwnerContentModel.LowScoreSection) -> some View {
    OwnerDetailSubheader(title: low.title)
    if let status = low.statusNote {
      statusBlock(status.text, tone: status.tone)
    } else {
      if let note = low.note {
        Text(verbatim: note)
          .font(.footnote)
          .foregroundStyle(.secondary)
          .fixedSize(horizontal: false, vertical: true)
          .padding(.horizontal, 4)
      }
      if !low.counts.isEmpty {
        OwnerFigures(items: low.counts).ownerCard()
      }
      if !low.rows.isEmpty {
        VStack(spacing: 0) {
          ForEach(low.rows.indices, id: \.self) { i in
            if i > 0 { Divider().padding(.leading, 16) }
            lowScoreRow(low.rows[i])
          }
        }
        .ownerCard(padded: false)
      }
      if let more = low.moreNote {
        Text(verbatim: more)
          .font(.footnote)
          .foregroundStyle(.secondary)
          .padding(.horizontal, 4)
      }
      ForEach(low.extraBlocks.indices, id: \.self) { i in
        draw.block(low.extraBlocks[i])
      }
    }
  }

  private func lowScoreRow(_ row: OwnerContentModel.LowScoreRow) -> some View {
    let titleView = Text(verbatim: row.page.title)
      .font(.subheadline.weight(.semibold))
      .foregroundStyle(row.page.to == nil ? Color.primary : OwnerChart.green)
      .fixedSize(horizontal: false, vertical: true)
      .frame(maxWidth: .infinity, alignment: .leading)

    let scoreBadge = Text(verbatim: row.score)
      .font(.caption.weight(.semibold))
      .monospacedDigit()
      .foregroundStyle(OwnerDetailTone.bad)
      .padding(.horizontal, 8)
      .padding(.vertical, 3)
      .background(OwnerDetailTone.bad.opacity(0.12), in: Capsule())
      .accessibilityLabel(Text(verbatim: "Score \(row.score), \(Owner.Tone.bad.said ?? "")"))

    let meta = [row.kind, row.language, row.readers.map { "\($0) readers" }]
      .compactMap { $0 }
      .filter { !$0.isEmpty }
      .joined(separator: " · ")

    return VStack(alignment: .leading, spacing: 6) {
      if textSize.isAccessibilitySize {
        VStack(alignment: .leading, spacing: 4) {
          draw.go(row.page.to, AnyView(titleView), "")
          scoreBadge
        }
      } else {
        HStack(alignment: .firstTextBaseline, spacing: 10) {
          draw.go(row.page.to, AnyView(titleView), "")
          scoreBadge
        }
      }

      if !meta.isEmpty {
        Text(verbatim: meta)
          .font(.caption)
          .foregroundStyle(.secondary)
      }

      OwnerFold(cell: row.review, said: OwnerDraw.said(row.review.title, row.review.text, row.review.tone.said))
        .font(.footnote)
        .frame(maxWidth: .infinity, alignment: .leading)
    }
    .padding(.horizontal, 16)
    .padding(.vertical, 11)
    .frame(maxWidth: .infinity, alignment: .leading)
  }

  // MARK: - Remaining sections (Photos, Readers by kind, Comments, Affiliate, Content sources)

  @ViewBuilder private func genericView(_ section: OwnerContentModel.GenericSection) -> some View {
    if !section.title.isEmpty {
      OwnerDetailHeader(title: section.title, anchor: section.anchor)
    }
    ForEach(section.blocks.indices, id: \.self) { i in
      genericBlock(section.blocks[i])
    }
  }

  @ViewBuilder private func genericBlock(_ block: Owner.Block) -> some View {
    switch block {
    case .heading(let title, let level, let anchor):
      if level <= 2 {
        OwnerDetailHeader(title: title, anchor: anchor)
      } else {
        OwnerDetailSubheader(title: title, anchor: anchor)
      }
    case .note(let text, let tone):
      statusBlock(text, tone: tone)
    case .table(let table) where table.folded != nil && table.id != nil:
      OwnerFoldedRow(table: table, draw: draw)
        .ownerCard(padded: false)
    case .table(let table)
      where table.id == nil && table.next == nil && table.folded == nil
        && table.columns.count == 2
        && table.rows.allSatisfy({ $0.count == 2 && $0.dropFirst().allSatisfy { $0.text == nil && $0.to == nil } }):
      twoColumnCard(table)
    case .table(let table)
      where table.id == nil && table.next == nil && table.folded == nil
        && table.columns.count == 3
        && table.rows.allSatisfy({ $0.count == 3 && $0.dropFirst().allSatisfy { $0.text == nil && $0.to == nil } }):
      threeColumnCard(table)
    default:
      draw.block(block)
    }
  }

  private func twoColumnCard(_ table: Owner.Table) -> some View {
    VStack(spacing: 0) {
      if table.rows.isEmpty {
        Text(verbatim: table.empty ?? "None yet.")
          .font(.subheadline)
          .foregroundStyle(.secondary)
          .frame(maxWidth: .infinity, alignment: .leading)
          .padding(.horizontal, 16)
          .padding(.vertical, 11)
      } else {
        ForEach(table.rows.indices, id: \.self) { i in
          let row = table.rows[i]
          if i > 0 { Divider().padding(.leading, 16) }
          let view = OwnerRow(
            title: row[0].title,
            text: row[0].text,
            figure: row[1].title,
            tone: row[1].tone,
            chevron: row[0].to != nil
          )
          draw.go(row[0].to, AnyView(view), "")
        }
      }
    }
    .ownerCard(padded: false)
  }

  private func threeColumnCard(_ table: Owner.Table) -> some View {
    let secondLabel = table.columns[1].lowercased()
    let thirdLabel = table.columns[2].lowercased()
    return VStack(spacing: 0) {
      if table.rows.isEmpty {
        Text(verbatim: table.empty ?? "None yet.")
          .font(.subheadline)
          .foregroundStyle(.secondary)
          .frame(maxWidth: .infinity, alignment: .leading)
          .padding(.horizontal, 16)
          .padding(.vertical, 11)
      } else {
        ForEach(table.rows.indices, id: \.self) { i in
          let row = table.rows[i]
          if i > 0 { Divider().padding(.leading, 16) }
          let summary = "\(row[1].title) \(secondLabel) · \(row[2].title) \(thirdLabel)"
          let view = OwnerRow(
            title: row[0].title,
            text: row[0].text,
            figure: summary,
            tone: .plain,
            chevron: row[0].to != nil
          )
          draw.go(row[0].to, AnyView(view), "")
        }
      }
    }
    .ownerCard(padded: false)
  }

  @ViewBuilder private func statusBlock(_ text: String, tone: Owner.Tone) -> some View {
    if tone == .bad || tone == .wait {
      OwnerDetailAlertCard(tone: tone, title: nil, message: text)
    } else {
      Text(verbatim: text)
        .font(.footnote)
        .foregroundStyle(.secondary)
        .fixedSize(horizontal: false, vertical: true)
        .padding(.horizontal, 4)
    }
  }
}
