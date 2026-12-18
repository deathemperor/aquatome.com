import Handbook
import SwiftUI

/// A glossary term's lower page (docs/design/glossary.md §1.7 to §1.9): the terms to see next, the pages that use it and its
/// sources, each a card of rows under a small heading in capitals.
struct TermCardHead: View {
  let title: String
  let id: String
  let focus: AccessibilityFocusState<String?>.Binding

  var body: some View {
    Text(verbatim: title).textCase(.uppercase).font(.footnote.weight(.semibold)).foregroundStyle(.secondary)
      .frame(maxWidth: .infinity, alignment: .leading)
      // Its words as written: capitals can be spelled out.
      .accessibilityLabel(Text(verbatim: title))
      .accessibilityAddTraits(.isHeader)
      .accessibilityFocused(focus, equals: id)
  }
}

/// Rows in one card, a hairline across it between each two.
private struct TermCard<Content: View>: View {
  @ViewBuilder let content: Content

  var body: some View {
    VStack(alignment: .leading, spacing: 0) { content }
      .frame(maxWidth: .infinity, alignment: .leading)
      .background(.fill.quaternary, in: .rect(cornerRadius: 14))
      .clipShape(.rect(cornerRadius: 14))
  }
}

private struct Chevron: View {
  var body: some View {
    Image(systemName: "chevron.right").font(.footnote.weight(.semibold)).foregroundStyle(.tertiary).accessibilityHidden(true)
  }
}

/// The terms to see next, each with its meaning's first sentence.
struct TermRelated: View {
  let items: [PageDoc.Term.Related]
  @Environment(\.openURL) private var openURL

  var body: some View {
    TermCard {
      ForEach(Array(items.enumerated()), id: \.offset) { i, r in
        if i > 0 { Divider() }
        Button { if let u = URL(string: r.path) { openURL(u) } } label: {
          HStack(alignment: .firstTextBaseline, spacing: 12) {
            VStack(alignment: .leading, spacing: 2) {
              Text(verbatim: r.name).font(.callout.weight(.medium)).foregroundStyle(.tint)
              if let line = r.line { Text(verbatim: line).font(.footnote).foregroundStyle(.secondary) }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            Chevron()
          }
          .multilineTextAlignment(.leading)
          .padding(.horizontal, 14)
          .padding(.vertical, 12)
          .frame(minHeight: 44)
          .contentShape(.rect)
        }
        .buttonStyle(.plain)
        .accessibilityIdentifier("term-related")
      }
    }
  }
}

/// The pages that use it, by kind, each kind's heading with how many; last, the search for every page that does.
struct TermUsed: View {
  let used: PageDoc.Term.Used
  @Environment(\.openURL) private var openURL
  @Environment(\.dynamicTypeSize) private var size

  var body: some View {
    TermCard {
      ForEach(Array(used.groups.enumerated()), id: \.offset) { i, g in
        if i > 0 { Divider() }
        Text(verbatim: g.title).textCase(.uppercase).font(.caption.weight(.semibold)).foregroundStyle(.secondary)
          .accessibilityLabel(Text(verbatim: g.title))
          .accessibilityAddTraits(.isHeader)
          .padding(.horizontal, 14)
          .padding(.top, 12)
        ForEach(Array(g.items.enumerated()), id: \.offset) { j, c in
          if j > 0 { Divider().padding(.leading, 14) }
          row(c)
        }
      }
      if let more = used.more {
        Divider()
        TermLink(link: more, inset: 14)
      }
    }
  }

  private func row(_ c: PageDoc.Card) -> some View {
    Button { if let u = URL(string: c.path) { openURL(u) } } label: {
      // Beside its photo at the accessibility sizes a name had a few letters a line: the photo over it there.
      let stack = size.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: .leading, spacing: 8)) : AnyLayout(HStackLayout(spacing: 12))
      HStack(spacing: 12) {
        stack {
          if let img = c.img { V2Photo(src: img.thumb ?? img.src, box: img.box).frame(width: 54, height: 36).clipShape(.rect(cornerRadius: 6)) }
          Text(verbatim: c.name).font(.callout.weight(.semibold))
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        Chevron()
      }
      .multilineTextAlignment(.leading)
      .padding(.horizontal, 14)
      .padding(.vertical, 10)
      .frame(minHeight: 44)
      .contentShape(.rect)
    }
    .buttonStyle(.plain)
    .accessibilityIdentifier("term-used")
  }
}

/// Its sources, numbered: the first in view, the rest under a row that opens and folds them where it stands.
struct TermRefs: View {
  let refs: PageDoc.Term.Refs
  @State private var open = false
  @Environment(\.openURL) private var openURL
  @Environment(\.accessibilityReduceMotion) private var reduceMotion
  @ScaledMetric(relativeTo: .callout) private var number: CGFloat = 24

  var body: some View {
    let rows = Array(refs.items.enumerated())
    // None folded without the words for the row that opens them.
    let shown = refs.more == nil ? rows.count : min(refs.shown, rows.count)
    TermCard {
      ForEach(rows[..<shown], id: \.offset) { i, r in
        if i > 0 { Divider() }
        row(i, r)
      }
      if let more = refs.more, shown < rows.count {
        Divider()
        Button { withAnimation(reduceMotion ? nil : .easeInOut(duration: 0.2)) { open.toggle() } } label: {
          HStack(spacing: 12) {
            Text(verbatim: more).font(.callout.weight(.semibold)).multilineTextAlignment(.leading).frame(maxWidth: .infinity, alignment: .leading)
            Image(systemName: "chevron.down").font(.footnote.weight(.semibold)).rotationEffect(.degrees(open ? 180 : 0)).accessibilityHidden(true)
          }
          .foregroundStyle(.tint)
          .padding(.horizontal, 14)
          .padding(.vertical, 12)
          .frame(minHeight: 44)
          .contentShape(.rect)
        }
        .buttonStyle(.plain)
        .accessibilityValue(Text(open ? "Đã mở rộng" : "Đã thu gọn"))
        .accessibilityIdentifier("term-refs-more")
        if open {
          ForEach(rows[shown...], id: \.offset) { i, r in
            Divider()
            row(i, r)
          }
        }
      }
    }
  }

  private func row(_ i: Int, _ r: (title: String, url: String)) -> some View {
    let host = URL(string: r.url)?.host().map { $0.hasPrefix("www.") ? String($0.dropFirst(4)) : $0 }
    return Button { if let u = URL(string: r.url) { openURL(u) } } label: {
      HStack(alignment: .firstTextBaseline, spacing: 8) {
        Text(verbatim: "\(i + 1).").font(.callout.monospacedDigit()).foregroundStyle(.secondary).frame(minWidth: number, alignment: .trailing)
        VStack(alignment: .leading, spacing: 2) {
          Text(verbatim: r.title).font(.callout).foregroundStyle(.tint)
          // Its arrow with its last letters, never alone on a line.
          if let host { Text(verbatim: "\(host)\u{A0}↗").font(.footnote).foregroundStyle(.secondary) }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
      }
      .multilineTextAlignment(.leading)
      .padding(.horizontal, 14)
      .padding(.vertical, 10)
      .frame(minHeight: 44)
      .contentShape(.rect)
    }
    .buttonStyle(.plain)
    .accessibilityLabel(Text(verbatim: ["\(i + 1). \(r.title)", host].compactMap(\.self).joined(separator: ", ")))
    .accessibilityRemoveTraits(.isButton)
    .accessibilityAddTraits(.isLink)
    .accessibilityIdentifier("term-ref")
  }
}
