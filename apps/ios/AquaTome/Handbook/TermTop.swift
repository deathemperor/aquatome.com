import Handbook
import SwiftUI

extension NativePage {
  /// A glossary term's page from its parts (PageDoc.Term), as the Design Lead's drawing has its top
  /// (docs/design/glossary.md §1, items 1–4): its name, its other names and English name close under it, its photo
  /// before its meaning, its other photos two across, the links after its meaning as rows of their own, then the parts to
  /// jump to, its kinds as cards (§1.5, TermKinds) and its text; last, each in a card of its own, the terms to see next,
  /// the pages that use it and its sources (§1.7 to §1.9, TermLower.swift). Each part at the web page's address, where a
  /// jump lands.
  static func termPieces(_ doc: PageDoc, _ term: PageDoc.Term) -> [Piece] {
    var out: [Piece] = [.text(styled(doc.title, .pageTitle), look: .title)]
    if let aka = term.aka { out.append(.text(styled(aka, .subheadline, secondary: true), look: .line)) }
    out.append(.text(styled(term.en, font: .subheadline, secondary: true), look: .line))
    if !term.photos.isEmpty { out.append(.termPhotos(term.photos)) }
    if !term.definition.isEmpty { out.append(.text(styled(term.definition))) }
    out += term.links.map { .link($0) }
    if !term.jumps.isEmpty { out.append(.jumps(term.jumps)) }
    if let kinds = term.kinds {
      out.append(.kindsHead(kinds))
      for b in kinds.intro { add(b, to: &out) }
      out.append(.kinds(kinds))
    }
    for b in term.body { add(b, to: &out) }
    if let related = term.related, !related.items.isEmpty { out += [.cardHead(related.title, id: related.id), .related(related.items)] }
    if let used = term.used { out += [.cardHead(used.title, id: used.id), .used(used)] }
    // How many it has, in the heading: with five or fewer there's no "Xem cả … nguồn" to say it.
    if let refs = term.refs { out += [.cardHead("\(refs.title) · \(refs.items.count)", id: refs.id), .refs(refs)] }
    return out
  }
}

/// A glossary term's photos (docs/design/glossary.md §1.2): its own across the column, the widest scene of it, with its
/// words and credit under it; its others two across under that, one across at the accessibility text sizes; a single
/// other with its words in the half beside it. Its own whole whatever its shape, the others cut to no taller than 4:3,
/// the shape the web page cuts them to.
struct TermPhotos: View {
  let photos: [PageDoc.Term.Pictured]
  @Environment(\.dynamicTypeSize) private var size

  var body: some View {
    VStack(alignment: .leading, spacing: 16) {
      if let lead = photos.first { photo(lead, words: .footnote, id: "term-photo") }
      let others = Array(photos.dropFirst())
      let across = size.isAccessibilitySize ? 1 : 2
      if others.count == 1 {
        photo(others[0], words: .caption2, id: "term-other-photo", beside: across == 2)
      } else if !others.isEmpty {
        VStack(alignment: .leading, spacing: 16) {
          ForEach(Array(stride(from: 0, to: others.count, by: across)), id: \.self) { row in
            HStack(alignment: .top, spacing: 12) {
              ForEach(row..<min(row + across, others.count), id: \.self) { i in
                photo(others[i], words: .caption2, id: "term-other-photo").frame(maxWidth: .infinity, alignment: .leading)
              }
              // A last row of one keeps its column's width.
              if across == 2 && row + 1 == others.count { Color.clear.frame(maxWidth: .infinity, maxHeight: 0) }
            }
          }
        }
      }
    }
  }

  /// `id`: the photo and its words as one, for the UI tests (on the stack alone each of the two would carry it).
  private func photo(_ p: PageDoc.Term.Pictured, words font: Font, id: String, beside: Bool = false) -> some View {
    let stack = beside ? AnyLayout(HStackLayout(alignment: .top, spacing: 12)) : AnyLayout(VStackLayout(alignment: .leading, spacing: 6))
    return stack {
      // Words of its own only: the ones under it are read there (the site sends a photo's caption as its alt too).
      let shape = CGFloat(p.img.w) / CGFloat(p.img.h)
      PageImage(src: p.img.src, ratio: id == "term-photo" ? shape : max(shape, 4 / 3), alt: p.img.alt == p.caption ? nil : p.img.alt, corner: 14)
      // Its words, then whose photo it is, in one line of small print (the credit linking the photo's own page).
      let by = p.img.credit.map { c -> AttributedString in
        var a = credit(c)
        a.font = font
        return a
      }
      // The space between them in their font too: in the body's it made its line taller than the photo's beside it.
      let words = (p.caption.map { styled(by == nil ? $0 : $0 + " ", font) } ?? AttributedString()) + (by ?? AttributedString())
      if !words.characters.isEmpty {
        Text(words).foregroundStyle(.secondary).tint(Color.secondary).frame(maxWidth: .infinity, alignment: .leading)
      }
    }
    .accessibilityElement(children: .contain)
    .accessibilityIdentifier(id)
  }
}

/// A link that is a row of its own (docs/design/glossary.md §1.3, §1.8: its material's page, the guide that treats it, the
/// search for every page that uses it): the whole row answers a tap, 44 points of it or more.
struct TermLink: View {
  let link: PageDoc.Term.Link
  /// The room at its sides in a card, a part of the row that answers.
  var inset: CGFloat = 0
  @Environment(\.openURL) private var openURL

  var body: some View {
    Button { if let u = URL(string: link.href) { openURL(u) } } label: {
      // Its arrow with its last word, never alone on a line.
      Text(verbatim: link.text.replacingOccurrences(of: " →", with: "\u{A0}→"))
        .font(.body.weight(.semibold))
        .foregroundStyle(.tint)
        .multilineTextAlignment(.leading)
        .padding(.horizontal, inset)
        .padding(.vertical, inset > 0 ? 12 : 0)
        .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
        .contentShape(.rect)
    }
    .buttonStyle(.plain)
    .accessibilityRemoveTraits(.isButton)
    .accessibilityAddTraits(.isLink)
    .accessibilityIdentifier("term-link")
  }
}

/// A term's parts to jump to (docs/design/glossary.md §1.4): a chip for each, wrapping, each landing its part under the
/// screen's top as a `#id` link does. Each chip answers a tap over 44 points of height.
struct TermJumps: View {
  let jumps: [PageDoc.Term.Link]
  @Environment(\.openURL) private var openURL
  @Environment(\.dynamicTypeSize) private var size

  var body: some View {
    // Up to the largest standard size a chip is shorter than the 44 points it answers, which keep two rows apart; past
    // it a chip fills them, so the rows need room of their own.
    ChipFlow(spacing: 8, rowSpacing: size.isAccessibilitySize ? 8 : 0) {
      ForEach(jumps.indices, id: \.self) { i in
        Button {
          let id = String(jumps[i].href.drop { $0 == "#" })
          if let u = URL(string: "page-anchor:" + (id.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? "")) { openURL(u) }
        } label: {
          Text(jumps[i].text)
            .font(.footnote.weight(.semibold))
            .foregroundStyle(.primary)
            .padding(.horizontal, 12)
            .padding(.vertical, 6)
            .background(.fill.tertiary, in: .capsule)
            .frame(minHeight: 44)
            .contentShape(.rect)
        }
        .buttonStyle(.plain)
        .accessibilityIdentifier("term-jump")
      }
    }
    .accessibilityElement(children: .contain)
  }
}

/// Views in rows, each row as many as fit; one wider than the row on a row of its own, as wide as the row.
private struct ChipFlow: Layout {
  var spacing: CGFloat
  var rowSpacing: CGFloat

  func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
    let width = proposal.width ?? .infinity
    var x: CGFloat = 0, y: CGFloat = 0, row: CGFloat = 0, widest: CGFloat = 0
    for s in subviews {
      let size = s.sizeThatFits(ProposedViewSize(width: width, height: nil))
      if x > 0 && x + size.width > width { y += row + rowSpacing; x = 0; row = 0 }
      x += min(size.width, width) + spacing
      row = max(row, size.height)
      widest = max(widest, x - spacing)
    }
    return CGSize(width: min(widest, width), height: y + row)
  }

  func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
    var x = bounds.minX, y = bounds.minY, row: CGFloat = 0
    for s in subviews {
      let size = s.sizeThatFits(ProposedViewSize(width: bounds.width, height: nil))
      if x > bounds.minX && x + size.width > bounds.maxX { y += row + rowSpacing; x = bounds.minX; row = 0 }
      s.place(at: CGPoint(x: x, y: y), proposal: ProposedViewSize(width: min(size.width, bounds.width), height: size.height))
      x += min(size.width, bounds.width) + spacing
      row = max(row, size.height)
    }
  }
}
