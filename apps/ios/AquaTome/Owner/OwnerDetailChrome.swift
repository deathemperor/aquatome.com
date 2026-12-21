import AccountSync
import SwiftUI

/// Semantic colors for owner dashboard detail pages (docs/design/dashboard-details.md).
enum OwnerDetailTone {
  static let good = Color(light: 0x2e6b4f, dark: 0x4fae84)
  static let wait = Color(light: 0xb25000, dark: 0xffb340)
  static let bad = Color(light: 0xc62828, dark: 0xff6961)

  static func color(for tone: Owner.Tone) -> Color {
    switch tone {
    case .plain: .primary
    case .muted: .secondary
    case .good: good
    case .wait: wait
    case .bad: bad
    }
  }
}

/// Uppercase section header matching Readers' detail-page chrome while keeping original casing in VoiceOver and UI queries.
struct OwnerDetailHeader: View {
  let title: String
  var anchor: String? = nil

  var body: some View {
    let header = Text(verbatim: title.uppercased())
      .font(.footnote.weight(.semibold))
      .foregroundStyle(.secondary)
      .padding(.top, 10)
      .padding(.leading, 16)
      .accessibilityLabel(Text(verbatim: title))
      .accessibilityAddTraits(.isHeader)
      .accessibilityHeading(.h2)
    if let anchor {
      header.id(anchor)
    } else {
      header
    }
  }
}

/// Secondary subsection heading inside a detail-page group, with an optional muted explanation line.
struct OwnerDetailSubheader: View {
  let title: String
  var subtitle: String? = nil
  var anchor: String? = nil

  var body: some View {
    let header = VStack(alignment: .leading, spacing: 2) {
      Text(verbatim: title)
        .font(.subheadline.weight(.semibold))
        .foregroundStyle(.secondary)
        .accessibilityAddTraits(.isHeader)
        .accessibilityHeading(.h3)
      if let subtitle, !subtitle.isEmpty {
        Text(verbatim: subtitle)
          .font(.footnote)
          .foregroundStyle(.secondary)
          .fixedSize(horizontal: false, vertical: true)
      }
    }
    .padding(.top, 4)
    .padding(.horizontal, 4)
    if let anchor {
      header.id(anchor)
    } else {
      header
    }
  }
}

/// Inline tinted alert card used for refresh errors (`bad`), failed data sources (`bad`), and owner-blocked engine alerts (`wait`).
struct OwnerDetailAlertCard: View {
  let tone: Owner.Tone
  let title: String?
  let message: String
  var messageIdentifier: String? = nil
  var retry: (@MainActor () async -> Void)? = nil

  var body: some View {
    let accent = OwnerDetailTone.color(for: tone)
    VStack(alignment: .leading, spacing: 8) {
      HStack(alignment: .top, spacing: 10) {
        Image(systemName: "exclamationmark.triangle.fill")
          .font(.subheadline)
          .foregroundStyle(accent)
          .padding(.top, 1)
          .accessibilityHidden(true)
        VStack(alignment: .leading, spacing: 3) {
          if let title, !title.isEmpty {
            Text(verbatim: title)
              .font(.subheadline.weight(.semibold))
              .foregroundStyle(accent)
              .fixedSize(horizontal: false, vertical: true)
          }
          let bodyText = Text(verbatim: message)
            .font(.footnote)
            .foregroundStyle(title == nil ? accent : Color.primary)
            .fixedSize(horizontal: false, vertical: true)
          if let messageIdentifier {
            bodyText.accessibilityIdentifier(messageIdentifier)
          } else {
            bodyText
          }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
      }
      if let retry {
        Button { Task { await retry() } } label: {
          Text(verbatim: "Try again")
        }
        .buttonStyle(.bordered)
        .tint(accent)
        .accessibilityIdentifier("owner-again")
      }
    }
    .padding(.vertical, 12)
    .padding(.horizontal, 14)
    .frame(maxWidth: .infinity, alignment: .leading)
    .background(accent.opacity(0.12), in: .rect(cornerRadius: 14))
    .overlay(
      RoundedRectangle(cornerRadius: 14)
        .stroke(accent.opacity(0.28), lineWidth: 1)
    )
    .accessibilityElement(children: .contain)
  }
}

/// Closing card documenting window, time zone, and metric definitions on each detail page.
struct OwnerCountingCard: View {
  let lines: [String]

  var body: some View {
    if !lines.isEmpty {
      VStack(alignment: .leading, spacing: 6) {
        Text(verbatim: "How it's counted")
          .font(.subheadline.weight(.semibold))
          .accessibilityAddTraits(.isHeader)
          .accessibilityIdentifier("owner-counting")
        ForEach(lines.indices, id: \.self) { i in
          Text(verbatim: lines[i])
            .font(.footnote)
            .foregroundStyle(.secondary)
            .fixedSize(horizontal: false, vertical: true)
        }
      }
      .ownerCard()
    }
  }
}

/// Disclosure row for a folded table, preserving `owner-folded` and `OwnerTableRoute` navigation.
struct OwnerFoldedRow: View {
  let table: Owner.Table
  let draw: OwnerDraw

  var body: some View {
    if let id = table.id, let folded = table.folded {
      let route = OwnerTableRoute(
        key: draw.key,
        id: id,
        title: folded,
        columns: table.columns,
        count: table.count,
        period: draw.period
      )
      NavigationLink(value: route) {
        OwnerRow(title: folded, figure: table.figure ?? table.count.map(String.init), tone: .plain, chevron: true)
      }
      .buttonStyle(.plain)
      .accessibilityIdentifier("owner-folded")
    }
  }
}

/// Capsule progress bar shared across detail cards.
struct OwnerProgressBar: View {
  let fraction: Double
  var tint: Color = OwnerChart.green
  var height: CGFloat = 6

  var body: some View {
    GeometryReader { geo in
      Capsule()
        .fill(Color(uiColor: .tertiarySystemFill))
        .overlay(alignment: .leading) {
          Capsule()
            .fill(tint)
            .frame(width: geo.size.width * CGFloat(min(max(fraction, 0), 1)))
        }
    }
    .frame(height: height)
    .accessibilityHidden(true)
  }
}
