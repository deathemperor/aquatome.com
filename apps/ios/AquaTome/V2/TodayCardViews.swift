import Handbook
import SwiftUI
import UIKit

/// Hôm nay's editorial card tile (`docs/design/today-cards.md`, §3): photo card with whole 4:3–16:10 framing and extracted
/// colour band, or words-only card with per-type gradient and mark (never borrows another species' photo; falls back to
/// words-only if a remote photo fails offline).
@available(iOS 18, *)
struct TodayCardTile: View {
  let card: TodayCard
  @Environment(HandbookModel.self) private var handbook
  @Environment(\.dynamicTypeSize) private var size
  @State private var colour: Color
  @State private var photoFailed = false

  init(card: TodayCard) {
    self.card = card
    _colour = State(initialValue: PhotoColour.cached(card.photo?.url) ?? card.type.theme.topColor)
  }

  private var showsPhoto: Bool { card.photo != nil && !photoFailed }

  var body: some View {
    NavigationLink(value: CardPost(card: card)) {
      Group {
        if let photo = card.photo, !photoFailed {
          VStack(spacing: 0) {
            CardWholePhoto(src: photo.url, ground: colour, aspect: photo.clampedFeedAspect,
                           colour: { colour = $0 }, onFail: { photoFailed = true })
              .overlay(alignment: .bottom) {
                LinearGradient(colors: [colour.opacity(0), colour], startPoint: .top, endPoint: .bottom)
                  .frame(height: 36)
                  .allowsHitTesting(false)
              }
            VStack(alignment: .leading, spacing: 6) {
              Text(verbatim: card.eyebrow)
                .font(.footnote.weight(.bold)).textCase(.uppercase).opacity(0.82)
              Text(verbatim: card.title)
                .font(.system(.title, weight: .heavy))
                .lineLimit(size.isAccessibilitySize ? 8 : 4)
                .multilineTextAlignment(.leading)
              if !size.isAccessibilitySize, let excerpt = card.leadExcerpt {
                Text(verbatim: excerpt)
                  .font(.subheadline).opacity(0.9)
                  .lineLimit(2)
                  .multilineTextAlignment(.leading)
                  .fixedSize(horizontal: false, vertical: true)
              }
              if let credit = unsplashFeedCredit(photo) {
                Text(verbatim: credit)
                  .font(.caption2).opacity(0.82)
                  .padding(.top, 2)
                  .accessibilityIdentifier("v2-card-unsplash-credit")
              }
            }
            .foregroundStyle(.white)
            .fixedSize(horizontal: false, vertical: true)
            .padding(.horizontal, 20).padding(.top, 14).padding(.bottom, 20)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(colour)
          }
        } else {
          VStack(alignment: .leading, spacing: 14) {
            CardMark(symbol: card.type.theme.symbol)
            VStack(alignment: .leading, spacing: 6) {
              Text(verbatim: card.eyebrow)
                .font(.footnote.weight(.bold)).textCase(.uppercase).opacity(0.82)
              Text(verbatim: card.title)
                .font(.system(.title, weight: .heavy))
                .lineLimit(size.isAccessibilitySize ? 8 : 4)
                .multilineTextAlignment(.leading)
            }
            if let event = card.event {
              Text(verbatim: event.pillText())
                .font(.footnote.weight(.semibold))
                .padding(.horizontal, 12).padding(.vertical, 6)
                .background(Capsule().fill(.white.opacity(0.16)))
                .multilineTextAlignment(.leading)
                .fixedSize(horizontal: false, vertical: true)
            }
          }
          .foregroundStyle(.white)
          .frame(maxWidth: .infinity, alignment: .leading)
          .padding(20)
          .background(card.type.theme.gradient)
        }
      }
      .animation(.easeInOut(duration: 0.4), value: colour)
      .v2Card()
    }
    .buttonStyle(CardPress())
    .padding(.horizontal, 20)
    .accessibilityElement(children: .combine)
    .accessibilityLabel(Text(verbatim: [card.eyebrow, card.title, card.event?.pillText()].compactMap { $0 }.joined(separator: ", ")))
    .accessibilityIdentifier("v2-today-card-\(card.type.rawValue)")
  }

  /// Compact Unsplash feed credit when the card's photo is from Unsplash (`docs/design/today-cards.md` §3A).
  private func unsplashFeedCredit(_ photo: TodayCard.Photo) -> String? {
    if let credit = handbook.credits[photo.url] { return credit.text }
    if photo.isUnsplash { return String(localized: "Ảnh: \(photo.author) trên Unsplash", bundle: .app) }
    return nil
  }
}

/// Full-screen opened editorial post for a Hôm nay card (`docs/design/today-cards.md`, §4): leading `✕` (`PostBack`),
/// left-edge swipe back, tab bar hidden, whole photo + credit or tinted type header, optional event card, full HTML body,
/// optional `Liên quan trong cẩm nang` rows, and `Nguồn` external links.
@available(iOS 18, *)
struct TodayCardPostView: View {
  let card: TodayCard
  @Environment(HandbookModel.self) private var handbook
  @Environment(\.v2Posts) private var posts
  @Environment(\.dynamicTypeSize) private var size
  @Environment(\.colorScheme) private var scheme
  @Environment(\.accessibilityReduceMotion) private var reduceMotion
  @State private var colour: Color
  @State private var photoFailed = false
  @State private var scrolled = false
  @State private var titleGone = false

  init(card: TodayCard) {
    self.card = card
    _colour = State(initialValue: PhotoColour.cached(card.photo?.url) ?? card.type.theme.topColor)
  }

  private var aboutItems: [HandbookIndex.Item] {
    card.about.compactMap { handbook.item(at: $0) }
  }

  private var showsPhoto: Bool { card.photo != nil && !photoFailed }

  var body: some View {
    ScrollView {
      VStack(alignment: .leading, spacing: 0) {
        header
        VStack(alignment: .leading, spacing: 20) {
          if let event = card.event {
            eventCard(event)
          }
          bodySection
          if !aboutItems.isEmpty {
            relatedSection
          }
          if !card.sources.isEmpty {
            sourcesSection
          }
        }
        .padding(.horizontal, 20)
        .padding(.top, showsPhoto ? 14 : 20)
        .padding(.bottom, 40)
      }
    }
    .ignoresSafeArea(edges: .top)
    .onScrollGeometryChange(for: Bool.self) { $0.contentOffset.y + $0.contentInsets.top > 120 } action: { _, v in scrolled = v }
    .onScrollGeometryChange(for: Bool.self) { $0.contentOffset.y + $0.contentInsets.top > 240 } action: { _, v in titleGone = v }
    .background(Color(.systemBackground))
    .navigationTitle(card.title)
    .navigationBarTitleDisplayMode(.inline)
    .toolbarBackground(.hidden, for: .navigationBar)
    .toolbarColorScheme(!scrolled ? .dark : scheme, for: .navigationBar)
    .toolbar(.hidden, for: .tabBar)
    .overlay(alignment: .top) {
      if showsPhoto {
        LinearGradient(stops: [.init(color: .black.opacity(PageTop.shadeOpacity), location: 0),
                               .init(color: .black.opacity(PageTop.shadeHeldOpacity), location: PageTop.shadeHeld),
                               .init(color: .clear, location: 1)], startPoint: .top, endPoint: .bottom)
          .frame(height: PageTop.shadeHeight)
          .ignoresSafeArea(edges: .top)
          .opacity(scrolled ? 0 : 1)
          .animation(reduceMotion ? nil : .easeInOut(duration: 0.2), value: scrolled)
          .allowsHitTesting(false)
      }
    }
    .modifier(ClearUnderTopBar(shown: scrolled, ground: Color(.systemBackground)))
    .background {
      if posts != nil {
        PostBack(appearance: .init(backed: true, scrolled: scrolled, titleVisible: titleGone))
          .frame(width: 0, height: 0)
      }
    }
    .accessibilityIdentifier("v2-today-card-post")
  }

  @ViewBuilder private var header: some View {
    if let photo = card.photo, !photoFailed {
      VStack(alignment: .leading, spacing: 0) {
        CardWholePhoto(src: photo.url, ground: colour, aspect: min(max(photo.aspectRatio, 0.75), 2.0),
                       colour: { colour = $0 }, onFail: { photoFailed = true })
        VStack(alignment: .leading, spacing: 8) {
          Text(photoCreditLine(photo))
            .font(.caption)
            .foregroundStyle(.secondary)
            .tint(Color.accentColor)
            .fixedSize(horizontal: false, vertical: true)
            .accessibilityIdentifier("v2-card-post-credit")
          Text(verbatim: card.eyebrow)
            .font(.footnote.weight(.bold)).textCase(.uppercase)
            .foregroundStyle(Color.accentColor)
            .padding(.top, 4)
          Text(verbatim: card.title)
            .font(.system(.title, weight: .heavy))
            .foregroundStyle(.primary)
            .fixedSize(horizontal: false, vertical: true)
            .accessibilityAddTraits(.isHeader)
        }
        .padding(.horizontal, 20)
        .padding(.top, 10)
      }
    } else {
      VStack(alignment: .leading, spacing: 8) {
        Text(verbatim: card.eyebrow)
          .font(.footnote.weight(.bold)).textCase(.uppercase)
          .foregroundStyle(.white.opacity(0.82))
        Text(verbatim: card.title)
          .font(.system(.title, weight: .heavy))
          .foregroundStyle(.white)
          .fixedSize(horizontal: false, vertical: true)
          .accessibilityAddTraits(.isHeader)
      }
      .frame(maxWidth: .infinity, alignment: .leading)
      .padding(.horizontal, 20)
      .padding(.top, 112)
      .padding(.bottom, 22)
      .background(card.type.theme.gradient)
    }
  }

  private func eventCard(_ event: TodayCard.Event) -> some View {
    VStack(alignment: .leading, spacing: 10) {
      eventRow("Thời gian", value: event.dateRangeText(), bold: true)
      eventRow("Địa điểm", value: event.place, bold: false)
      eventRow("Tổ chức", value: event.organiser, bold: false)
    }
    .frame(maxWidth: .infinity, alignment: .leading)
    .padding(16)
    .background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 14, style: .continuous))
    .overlay {
      RoundedRectangle(cornerRadius: 14, style: .continuous).strokeBorder(.primary.opacity(0.08), lineWidth: 0.5)
    }
    .accessibilityIdentifier("v2-card-event-meta")
  }

  @ViewBuilder private func eventRow(_ label: LocalizedStringKey, value: String, bold: Bool) -> some View {
    if size.isAccessibilitySize {
      VStack(alignment: .leading, spacing: 2) {
        Text(label).font(.subheadline).foregroundStyle(.secondary)
        Text(verbatim: value).font(bold ? .subheadline.weight(.semibold) : .subheadline).foregroundStyle(.primary)
          .fixedSize(horizontal: false, vertical: true)
      }
      .accessibilityElement(children: .combine)
    } else {
      HStack(alignment: .firstTextBaseline, spacing: 12) {
        Text(label).font(.subheadline).foregroundStyle(.secondary).frame(width: 78, alignment: .leading)
        Text(verbatim: value).font(bold ? .subheadline.weight(.semibold) : .subheadline).foregroundStyle(.primary)
          .fixedSize(horizontal: false, vertical: true)
        Spacer(minLength: 0)
      }
      .accessibilityElement(children: .combine)
    }
  }

  private var bodySection: some View {
    VStack(alignment: .leading, spacing: 14) {
      ForEach(Array(card.paragraphs.enumerated()), id: \.offset) { _, p in
        Text(attributed(p))
          .font(.body)
          .foregroundStyle(.primary)
          .tint(Color.accentColor)
          .lineSpacing(4)
          .fixedSize(horizontal: false, vertical: true)
      }
    }
    .accessibilityIdentifier("v2-card-post-body")
  }

  private var relatedSection: some View {
    VStack(alignment: .leading, spacing: 10) {
      Text("Liên quan trong cẩm nang")
        .font(.footnote.weight(.semibold)).textCase(.uppercase).foregroundStyle(.secondary)
        .accessibilityAddTraits(.isHeader)
      VStack(spacing: 0) {
        ForEach(Array(aboutItems.enumerated()), id: \.element.id) { idx, item in
          if idx > 0 { Divider().padding(.leading, size.isAccessibilitySize ? 14 : 78) }
          NavigationLink(value: item) {
            HStack(spacing: 12) {
              if !size.isAccessibilitySize {
                V2Photo(src: item.img, box: item.imgBox)
                  .frame(width: 56, height: 42)
                  .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
                  .overlay {
                    if item.img == nil {
                      Image(systemName: item.kind.symbol).font(.body).foregroundStyle(.secondary).accessibilityHidden(true)
                    }
                  }
              }
              VStack(alignment: .leading, spacing: 2) {
                Text(verbatim: item.name)
                  .font(.body.weight(.semibold)).foregroundStyle(.primary)
                  .multilineTextAlignment(.leading)
                if let sub = relatedSubtitle(item) {
                  Text(verbatim: sub)
                    .font(.caption).foregroundStyle(.secondary)
                    .lineLimit(size.isAccessibilitySize ? nil : 2)
                    .multilineTextAlignment(.leading)
                }
              }
              Spacer(minLength: 8)
              Image(systemName: "chevron.right").font(.footnote.weight(.semibold)).foregroundStyle(.tertiary)
                .accessibilityHidden(true)
            }
            .padding(.horizontal, 14).padding(.vertical, 10)
            .frame(minHeight: 44)
            .contentShape(.rect)
          }
          .buttonStyle(.plain)
          .accessibilityIdentifier("v2-card-about-row")
        }
      }
      .background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 14, style: .continuous))
      .overlay {
        RoundedRectangle(cornerRadius: 14, style: .continuous).strokeBorder(.primary.opacity(0.08), lineWidth: 0.5)
      }
    }
    .accessibilityIdentifier("v2-card-related")
  }

  private var sourcesSection: some View {
    VStack(alignment: .leading, spacing: 10) {
      Text("Nguồn")
        .font(.footnote.weight(.semibold)).textCase(.uppercase).foregroundStyle(.secondary)
        .accessibilityAddTraits(.isHeader)
      VStack(spacing: 0) {
        ForEach(Array(card.sources.enumerated()), id: \.element.id) { idx, source in
          if idx > 0 { Divider().padding(.leading, 14) }
          sourceRow(source)
        }
      }
      .background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 14, style: .continuous))
      .overlay {
        RoundedRectangle(cornerRadius: 14, style: .continuous).strokeBorder(.primary.opacity(0.08), lineWidth: 0.5)
      }
    }
    .accessibilityIdentifier("v2-card-sources")
  }

  @ViewBuilder private func sourceRow(_ source: TodayCard.Source) -> some View {
    let content = HStack(alignment: .center, spacing: 12) {
      VStack(alignment: .leading, spacing: 3) {
        Text(verbatim: source.title)
          .font(.subheadline.weight(.medium)).foregroundStyle(.primary)
          .lineLimit(size.isAccessibilitySize ? nil : 2)
          .multilineTextAlignment(.leading)
          .fixedSize(horizontal: false, vertical: true)
        Text(verbatim: "\(source.publisher) · \(TodayCard.formatSourceDate(source.date))")
          .font(.caption).foregroundStyle(.secondary)
          .multilineTextAlignment(.leading)
      }
      Spacer(minLength: 8)
      Image(systemName: "arrow.up.right")
        .font(.footnote.weight(.semibold)).foregroundStyle(Color.accentColor)
        .accessibilityHidden(true)
    }
    .padding(.horizontal, 14).padding(.vertical, 12)
    .frame(minHeight: 44)
    .contentShape(.rect)

    if let url = URL(string: source.url) {
      Link(destination: url) { content }
        .buttonStyle(.plain)
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(.isLink)
        .accessibilityIdentifier("v2-card-source-row")
    } else {
      content
        .accessibilityElement(children: .combine)
        .accessibilityIdentifier("v2-card-source-row")
    }
  }

  private func relatedSubtitle(_ item: HandbookIndex.Item) -> String? {
    let parts = [item.subUnderName, factsLine(item, handbook.lang)].compactMap { $0 }
    return parts.isEmpty ? item.kindTitle : parts.joined(separator: " · ")
  }

  private func attributed(_ paragraph: TodayCard.BodyParagraph) -> AttributedString {
    var out = AttributedString()
    for span in paragraph.spans {
      var piece = AttributedString(span.text)
      if span.bold && span.italic {
        piece.inlinePresentationIntent = [.stronglyEmphasized, .emphasized]
      } else if span.bold {
        piece.inlinePresentationIntent = .stronglyEmphasized
      } else if span.italic {
        piece.inlinePresentationIntent = .emphasized
      }
      if let href = span.href {
        piece.link = URL(string: href, relativeTo: handbook.site)?.absoluteURL
        piece.underlineStyle = .single
      }
      out.append(piece)
    }
    return out
  }

  private func photoCreditLine(_ photo: TodayCard.Photo) -> AttributedString {
    if let existing = handbook.credits[photo.url] { return credit(existing) }
    if photo.isUnsplash {
      let c = PageDoc.Image.Credit(text: String(localized: "Ảnh: \(photo.author) trên Unsplash", bundle: .app),
                                   licence: photo.licence, url: photo.sourceUrl, author: photo.author, authorUrl: photo.authorUrl)
      return credit(c)
    }
    var out = AttributedString(String(localized: "Ảnh: \(photo.author)", bundle: .app))
    if let authorUrl = photo.authorUrl.flatMap(URL.init(string:)), let range = out.range(of: photo.author) {
      out[range].link = authorUrl
      out[range].underlineStyle = .single
    }
    if !photo.licence.isEmpty {
      out.append(AttributedString(" · \(photo.licence)"))
    }
    out.append(AttributedString(" · "))
    var source = AttributedString("\(photo.sourceHostName()) ↗")
    if let u = URL(string: photo.sourceUrl) {
      source.link = u
      source.underlineStyle = .single
    }
    out.append(source)
    return out
  }
}

/// Whole-photo renderer for Hôm nay cards (`docs/design/today-cards.md`, §3A & §5): draws the photo whole (`scaledToFit`)
/// on the extracted dark `ground` mat inside `aspect`, never forced-cropping to 16:9, and notifies `onFail` if the remote
/// image is unavailable offline so the card falls back gracefully to words-only.
private struct CardWholePhoto: View {
  let src: String
  let ground: Color
  let aspect: Double
  var colour: ((Color) -> Void)?
  var onFail: (() -> Void)?

  @State private var picture: (src: String, image: UIImage)?
  @State private var pixels = CGSize.zero
  @Environment(\.displayScale) private var scale
  @Environment(\.v2PhotoTries) private var tries

  private var image: UIImage? {
    if let picture, picture.src == src { return picture.image }
    return PageImages.cached(V2Photo.full(src)) ?? PageImages.cached(src)
  }

  var body: some View {
    Rectangle().fill(ground)
      .overlay {
        if let image {
          Image(uiImage: image)
            .resizable()
            .scaledToFit()
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .transition(.opacity)
        }
      }
      .aspectRatio(aspect, contentMode: .fit)
      .clipped()
      .contentShape(.rect)
      .onGeometryChange(for: CGSize.self) { $0.size } action: { pixels = CGSize(width: $0.width * scale, height: $0.height * scale) }
      .task(id: "\(src)|\(Int(pixels.width))x\(Int(pixels.height))|\(tries)") {
        guard pixels.width > 0 else { return }
        let size = PageImages.Size.filling(pixels)
        let full = V2Photo.full(src)
        let shown = image
        if let colour, let shown { colour(await PhotoColour.of(shown, key: src)) }
        var loaded: UIImage?
        if full != src, pixels.width > 600 || pixels.height > 600 { loaded = await PageImages.image(full, size) }
        if loaded == nil { loaded = await PageImages.image(src, size) }
        guard !Task.isCancelled else { return }
        guard let loaded else {
          if shown == nil { onFail?() }
          return
        }
        withAnimation(shown == nil ? .easeOut(duration: 0.2) : nil) { picture = (src, loaded) }
        if let colour { colour(await PhotoColour.of(loaded, key: src)) }
      }
  }
}

private extension TodayCard.Theme {
  var topColor: Color { Color(red: top.r, green: top.g, blue: top.b) }
  var bottomColor: Color { Color(red: bottom.r, green: bottom.g, blue: bottom.b) }
  var gradient: LinearGradient { LinearGradient(colors: [topColor, bottomColor], startPoint: .topLeading, endPoint: .bottomTrailing) }
}
