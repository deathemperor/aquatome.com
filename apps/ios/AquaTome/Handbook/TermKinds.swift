import Handbook
import SwiftUI

/// A glossary term's kinds (docs/design/glossary.md §1.5): those with a photo as cards two across, one across at the
/// accessibility text sizes; then those without, as rows of words between hairlines, never a box where a photo would be.
/// Each opens its kind's sheet (KindSheet), whose kinds stand in the cards' order.
struct TermKinds: View {
  let kinds: [PageDoc.Term.Kind]
  private let photos: Int

  @State private var opened: Opened?
  /// A page of the site's tapped in the sheet, opened once the sheet has gone.
  @State private var after: URL?
  /// The card VoiceOver goes back to when its sheet closes.
  @State private var from: Int?
  @AccessibilityFocusState private var focus: Int?
  @Environment(\.dynamicTypeSize) private var size
  @Environment(\.openURL) private var openURL
  let title: String

  private struct Opened: Identifiable { let id: Int }

  init(_ kinds: PageDoc.Term.Kinds) {
    title = kinds.title
    // The site's order already, but for a kind whose photo this app couldn't read: in words, so among them.
    let pictured = kinds.items.filter { $0.photo != nil }
    self.kinds = pictured + kinds.items.filter { $0.photo == nil }
    photos = pictured.count
  }

  var body: some View {
    let across = size.isAccessibilitySize ? 1 : 2
    VStack(alignment: .leading, spacing: 12) {
      ForEach(Array(stride(from: 0, to: photos, by: across)), id: \.self) { row in
        HStack(alignment: .top, spacing: 12) {
          ForEach(row..<min(row + across, photos), id: \.self) { card($0) }
          // A last row of one keeps its column's width.
          if across == 2 && row + 1 == photos { Color.clear.frame(maxWidth: .infinity, maxHeight: 0) }
        }
        // Two side by side as tall as the taller.
        .fixedSize(horizontal: false, vertical: true)
      }
      if photos < kinds.count {
        VStack(spacing: 0) {
          ForEach(photos..<kinds.count, id: \.self) { i in
            Divider()
            words(i)
          }
          Divider()
        }
      }
    }
    .sheet(item: $opened) {
      if let after { openURL(after) } else { focus = from }
      after = nil
    } content: { o in
      KindSheet(title: title, kinds: kinds, at: o.id) {
        after = $0
        opened = nil
      }
      .ownerScreen("sheet kind")
    }
  }

  private func card(_ i: Int) -> some View {
    let kind = kinds[i]
    return open(i) {
      VStack(alignment: .leading, spacing: 0) {
        if let p = kind.photo { V2Photo(src: p.img.src, box: p.img.box).aspectRatio(4 / 3, contentMode: .fit) }
        VStack(alignment: .leading, spacing: 2) {
          Text(verbatim: kind.name).font(.callout.weight(.semibold))
          if let aka = kind.aka { Text(verbatim: aka).font(.footnote).foregroundStyle(.secondary) }
          Text(verbatim: kind.line).font(.footnote).foregroundStyle(.secondary).padding(.top, 2)
        }
        // Its words whole: the photo and they would share the card's height in halves, and cut the longer.
        .fixedSize(horizontal: false, vertical: true)
        .padding(12)
      }
      .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
      .background(.fill.quaternary)
      .clipShape(.rect(cornerRadius: 14))
      .contentShape(.rect(cornerRadius: 14))
    }
    .accessibilityIdentifier("term-kind")
  }

  private func words(_ i: Int) -> some View {
    let kind = kinds[i]
    return open(i) {
      HStack(alignment: .firstTextBaseline, spacing: 12) {
        VStack(alignment: .leading, spacing: 2) {
          Text(styled(kind.name, .callout.weight(.semibold)) + (kind.aka.map { styled(" (\($0))", .callout, secondary: true) } ?? AttributedString()))
          Text(verbatim: kind.line).font(.footnote).foregroundStyle(.secondary)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        Image(systemName: "chevron.right").font(.footnote.weight(.semibold)).foregroundStyle(.tertiary).accessibilityHidden(true)
      }
      .padding(.vertical, 12)
      .frame(minHeight: 44)
      .contentShape(.rect)
    }
    .accessibilityIdentifier("term-kind-words")
  }

  private func open(_ i: Int, @ViewBuilder _ label: () -> some View) -> some View {
    Button {
      from = i
      opened = Opened(id: i)
    } label: {
      label().multilineTextAlignment(.leading)
    }
    .buttonStyle(.plain)
    .accessibilityHint(Text("Mở chi tiết"))
    .accessibilityFocused($focus, equals: i)
  }
}

/// The kinds' heading: what they are kinds of, and how many at the line's end, or under it where the two don't fit.
struct TermKindsHead: View {
  let kinds: PageDoc.Term.Kinds
  /// Where VoiceOver goes after a jump here: the heading itself, not the count beside it.
  let focus: AccessibilityFocusState<String?>.Binding

  var body: some View {
    let title = Text(verbatim: kinds.title).font(.pageHeading).accessibilityAddTraits(.isHeader)
      .accessibilityFocused(focus, equals: kinds.id)
    let count = Text(verbatim: kinds.count).font(.subheadline).foregroundStyle(.secondary).accessibilityIdentifier("term-kinds-count")
    ViewThatFits(in: .horizontal) {
      HStack(alignment: .firstTextBaseline, spacing: 12) {
        title
        Spacer(minLength: 0)
        count
      }
      VStack(alignment: .leading, spacing: 2) {
        title
        count
      }
    }
    .frame(maxWidth: .infinity, alignment: .leading)
  }
}

/// A kind opened (docs/design/glossary.md §2): its place among them, its photo whole with its words and credit, its name
/// and its whole text, and the kinds either side by name at the foot, which take its place.
struct KindSheet: View {
  let title: String
  let kinds: [PageDoc.Term.Kind]
  @State var at: Int
  /// Opens a page of the site's, or a part of the term's, once this sheet has closed.
  let leave: (URL) -> Void
  @State private var tip: Tip?
  @AccessibilityFocusState private var onName: Bool
  @Environment(HandbookModel.self) private var handbook
  @Environment(\.dismiss) private var dismiss
  @Environment(\.openURL) private var openURL
  @Environment(\.dynamicTypeSize) private var size

  var body: some View {
    let kind = kinds[at]
    VStack(spacing: 0) {
      bar
      Divider()
      ScrollView {
        VStack(alignment: .leading, spacing: 0) {
          if let p = kind.photo { photo(p).padding(.bottom, 20) }
          Text(verbatim: kind.name).font(.system(.title, design: .serif, weight: .bold))
            .accessibilityAddTraits(.isHeader)
            .accessibilityFocused($onName)
            .accessibilityIdentifier("kind-name")
          if let aka = kind.aka { Text("Tên khác: \(aka)").font(.subheadline).foregroundStyle(.secondary).padding(.top, 4) }
          ForEach(Array(texts(kind).enumerated()), id: \.offset) { Text($0.element).lineSpacing(3).padding(.top, 12) }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(16)
      }
      // Another kind from its top.
      .id(at)
      .safeAreaInset(edge: .bottom, spacing: 0) { if kinds.count > 1 { steppers } }
    }
    .environment(\.openURL, OpenURLAction { url in
      if url.scheme == "page-tip" {
        tip = Tip(url)
      } else if url.scheme == nil || url.scheme == "page-anchor" || url.host() == handbook.site.host() {
        leave(url)
      } else {
        // A photo's own page: the browser, the sheet staying.
        openURL(url)
      }
      return .handled
    })
    .alert(tip?.term ?? "", isPresented: Binding(get: { tip != nil }, set: { if !$0 { tip = nil } }), presenting: tip) { t in
      if let h = t.href, let u = URL(string: h) { Button("Xem thêm") { leave(u) } }
      Button("Đóng", role: .cancel) {}
    } message: { t in
      Text(t.text)
    }
  }

  /// The sides take what the title leaves in equal parts, which keeps it in the middle.
  private var bar: some View {
    HStack(spacing: 8) {
      Text(verbatim: "\(at + 1) / \(kinds.count)").font(.subheadline.monospacedDigit()).foregroundStyle(.secondary)
        .fixedSize()
        .accessibilityLabel(Text("\(at + 1) trên \(kinds.count)"))
        .accessibilityIdentifier("kind-place")
        .frame(maxWidth: .infinity, alignment: .leading)
      Text(verbatim: title).font(.headline).multilineTextAlignment(.center)
        .accessibilityAddTraits(.isHeader)
        .layoutPriority(1)
      Button { dismiss() } label: {
        Image(systemName: "xmark").font(.body.weight(.semibold))
          .frame(width: 44, height: 44)
          .background(.fill.tertiary, in: .circle)
      }
      .buttonStyle(.plain)
      .accessibilityLabel(Text("Đóng"))
      .accessibilityIdentifier("kind-close")
      .frame(maxWidth: .infinity, alignment: .trailing)
    }
    .padding(.horizontal, 16)
    .padding(.vertical, 12)
    // As iOS's own bars, which stop growing before the page's text does.
    .dynamicTypeSize(...(.accessibility2))
  }

  private func photo(_ p: PageDoc.Term.Pictured) -> some View {
    VStack(alignment: .leading, spacing: 8) {
      PageImage(src: p.img.src, ratio: CGFloat(p.img.w) / CGFloat(p.img.h), alt: p.img.alt == p.caption ? nil : p.img.alt, corner: 12)
        .accessibilityIdentifier("kind-photo")
      let by = p.img.credit.map { c -> AttributedString in
        var a = credit(c)
        a.font = .footnote
        return a
      }
      let words = (p.caption.map { styled(by == nil ? $0 : $0 + " ", .footnote) } ?? AttributedString()) + (by ?? AttributedString())
      if !words.characters.isEmpty { Text(words).foregroundStyle(.secondary) }
    }
  }

  /// Its text as the page draws text: a kind's is paragraphs and lists (a list's item on the site), never a photo.
  private func texts(_ kind: PageDoc.Term.Kind) -> [AttributedString] {
    var pieces: [NativePage.Piece] = []
    for b in kind.text { NativePage.add(b, to: &pieces) }
    return pieces.compactMap { if case let .text(s, _, _) = $0 { s } else { nil } }
  }

  @ViewBuilder private var steppers: some View {
    let (before, after) = PageDoc.Term.Kinds.beside(at, of: kinds.count)
    Group {
      if size.isAccessibilitySize {
        VStack(spacing: 8) {
          if let before { step(before, back: true) }
          if let after { step(after, back: false) }
        }
      } else {
        HStack(spacing: 12) {
          if let before { step(before, back: true) } else { Color.clear.frame(maxWidth: .infinity, maxHeight: 0) }
          if let after { step(after, back: false) } else { Color.clear.frame(maxWidth: .infinity, maxHeight: 0) }
        }
      }
    }
    // As tall as their names, two side by side as the taller: the sheet's height is its text's.
    .fixedSize(horizontal: false, vertical: true)
    .padding(.horizontal, 16)
    .padding(.vertical, 12)
    .background(.background)
  }

  private func step(_ to: Int, back: Bool) -> some View {
    let name = kinds[to].name
    return Button {
      at = to
      onName = true
    } label: {
      // Its arrow on its own side, never alone on a line.
      Text(verbatim: back ? "←\u{A0}\(name)" : "\(name)\u{A0}→")
        .font(.subheadline.weight(.semibold))
        .foregroundStyle(.tint)
        .multilineTextAlignment(back ? .leading : .trailing)
        .padding(.horizontal, 14)
        .padding(.vertical, 10)
        .frame(maxWidth: .infinity, minHeight: 44, maxHeight: .infinity, alignment: back ? .leading : .trailing)
        .background(.fill.tertiary, in: .rect(cornerRadius: 14))
        .contentShape(.rect)
    }
    .buttonStyle(.plain)
    .accessibilityLabel(back ? Text("Loại trước: \(name)") : Text("Loại tiếp theo: \(name)"))
    .accessibilityIdentifier(back ? "kind-before" : "kind-after")
  }
}
