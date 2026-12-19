import Handbook
import ObjectiveC
import SwiftUI
import UIKit

/// Hôm nay's editorial card tile (`docs/design/today-cards.md`, §3): photo card with whole 4:3–16:10 framing and extracted
/// colour band, or words-only card with per-type gradient and mark (never borrows another species' photo; falls back to
/// words-only if a remote photo fails offline, and retries on pull-to-refresh).
@available(iOS 18, *)
struct TodayCardTile: View {
  let card: TodayCard
  @Environment(HandbookModel.self) private var handbook
  @Environment(\.dynamicTypeSize) private var size
  @Environment(\.v2PhotoTries) private var tries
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
                           minAspect: 4.0 / 3.0, maxAspect: 16.0 / 10.0,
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
                .lineLimit(size.isAccessibilitySize ? nil : 4)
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
                .lineLimit(size.isAccessibilitySize ? nil : 4)
                .multilineTextAlignment(.leading)
            }
            .fixedSize(horizontal: false, vertical: true)
            if let event = card.event {
              Group {
                if size.isAccessibilitySize {
                  let dateRange = event.dateRangeText()
                  VStack(alignment: .leading, spacing: 2) {
                    Text(verbatim: dateRange)
                      .lineLimit(dateRange.count <= 16 ? 1 : nil)
                      .minimumScaleFactor(0.85)
                    Text(verbatim: event.cityLabel())
                  }
                } else {
                  Text(verbatim: event.pillText())
                }
              }
              .font(.footnote.weight(.semibold))
              .padding(.horizontal, size.isAccessibilitySize ? 14 : 12)
              .padding(.vertical, size.isAccessibilitySize ? 10 : 6)
              .background {
                if size.isAccessibilitySize {
                  RoundedRectangle(cornerRadius: 14, style: .continuous).fill(.white.opacity(0.16))
                } else {
                  Capsule().fill(.white.opacity(0.16))
                }
              }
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
    .onChange(of: tries) { if photoFailed { photoFailed = false } }
    .onChange(of: card.photo?.url) { photoFailed = false }
    .accessibilityElement(children: .combine)
    .accessibilityLabel(Text(verbatim: [
      card.eyebrow,
      card.title,
      card.event?.pillText(),
      showsPhoto ? card.photo.flatMap(unsplashFeedCredit) : nil,
    ].compactMap { $0 }.joined(separator: ", ")))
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
  @Environment(\.v2IsPost) private var isPost
  @Environment(\.v2InPost) private var inPost
  @Environment(\.openScreen) private var openScreen
  @Environment(\.openURL) private var openURL
  @Environment(\.dynamicTypeSize) private var size
  @Environment(\.colorScheme) private var scheme
  @Environment(\.accessibilityReduceMotion) private var reduceMotion
  @Environment(\.v2PhotoTries) private var tries
  @State private var colour: Color
  @State private var photoFailed = false
  @State private var barFoot: CGFloat = 100
  @State private var scrolled = false
  @State private var titleGone = false
  @State private var onSite: URL?

  init(card: TodayCard) {
    self.card = card
    _colour = State(initialValue: PhotoColour.cached(card.photo?.url) ?? card.type.theme.topColor)
  }

  private var aboutItems: [HandbookIndex.Item] {
    var seen = Set<String>()
    return card.about.compactMap { path in
      guard seen.insert(path).inserted else { return nil }
      return handbook.item(at: path)
    }
  }

  private var showsPhoto: Bool { card.photo != nil && !photoFailed }

  private var needsHeaderContrast: Bool {
    if #available(iOS 27, *) { return false }
    if #available(iOS 26, *) { return isPost && scheme == .light && !scrolled }
    return false
  }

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
    .onGeometryChange(for: CGFloat.self) { $0.safeAreaInsets.top } action: { if $0 > 0 { barFoot = $0 } }
    .onChange(of: tries) { if photoFailed { photoFailed = false } }
    .onChange(of: card.photo?.url) { photoFailed = false }
    .background(Color(.systemBackground))
    .navigationBarTitleDisplayMode(.inline)
    .toolbarBackground(.hidden, for: .navigationBar)
    .toolbar {
      ToolbarItem(placement: .principal) {
        Text(verbatim: card.title)
          .font(.headline)
          .lineLimit(1)
          .opacity(titleGone ? 1 : 0)
          .accessibilityHidden(!titleGone)
      }
    }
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
    .toolbarColorScheme(!scrolled ? .dark : scheme, for: .navigationBar)
    .background {
      if isPost {
        PostBack(appearance: .init(backed: needsHeaderContrast, scrolled: scrolled, titleVisible: titleGone))
          .frame(width: 0, height: 0)
      }
      CardStatusBar(style: scheme == .light ? (!scrolled ? .lightContent : .darkContent) : nil)
        .frame(width: 0, height: 0)
    }
    .navigationDestination(item: $onSite) { WebScreen(url: $0).v2ClearOfTheFade().v2InPost(inPost) }
    .ownerScreen("card \(card.id)")
    .accessibilityIdentifier("v2-today-card-post")
  }

  @ViewBuilder private var header: some View {
    if let photo = card.photo, !photoFailed {
      VStack(alignment: .leading, spacing: 0) {
        CardWholePhoto(src: photo.url, ground: colour, aspect: min(max(photo.aspectRatio, 0.75), 2.0),
                       minAspect: 0.75, maxAspect: 2.0,
                       colour: { colour = $0 }, onFail: { photoFailed = true })
          .onGeometryChange(for: Bool.self) { [barFoot] in $0.frame(in: .scrollView).maxY < barFoot } action: { scrolled = $0 }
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
            .onGeometryChange(for: Bool.self) { [barFoot] in $0.frame(in: .scrollView).maxY < barFoot } action: { gone in
              withAnimation(reduceMotion ? nil : .easeInOut(duration: 0.2)) { titleGone = gone }
            }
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
          .onGeometryChange(for: Bool.self) { [barFoot] in $0.frame(in: .scrollView).maxY < barFoot } action: { gone in
            withAnimation(reduceMotion ? nil : .easeInOut(duration: 0.2)) { titleGone = gone }
          }
      }
      .frame(maxWidth: .infinity, alignment: .leading)
      .padding(.horizontal, 20)
      .padding(.top, max(barFoot + 12, 112))
      .padding(.bottom, 22)
      .background(card.type.theme.gradient)
      .onGeometryChange(for: Bool.self) { [barFoot] in $0.frame(in: .scrollView).maxY < barFoot } action: { scrolled = $0 }
    }
  }

  @ViewBuilder private func eventCard(_ event: TodayCard.Event) -> some View {
    Group {
      if size.isAccessibilitySize {
        VStack(alignment: .leading, spacing: 12) {
          eventStackedRow("Thời gian", value: event.dateRangeText(), bold: true)
          eventStackedRow("Địa điểm", value: event.placeWithCountry, bold: false)
          eventStackedRow("Tổ chức", value: event.organiser, bold: false)
        }
      } else {
        Grid(alignment: .leadingFirstTextBaseline, horizontalSpacing: 14, verticalSpacing: 10) {
          eventGridRow("Thời gian", value: event.dateRangeText(), bold: true)
          eventGridRow("Địa điểm", value: event.placeWithCountry, bold: false)
          eventGridRow("Tổ chức", value: event.organiser, bold: false)
        }
      }
    }
    .frame(maxWidth: .infinity, alignment: .leading)
    .padding(16)
    .background(Color(.secondarySystemBackground), in: RoundedRectangle(cornerRadius: 14, style: .continuous))
    .overlay {
      RoundedRectangle(cornerRadius: 14, style: .continuous).strokeBorder(.primary.opacity(0.08), lineWidth: 0.5)
    }
    .accessibilityIdentifier("v2-card-event-meta")
  }

  private func eventStackedRow(_ label: LocalizedStringKey, value: String, bold: Bool) -> some View {
    VStack(alignment: .leading, spacing: 2) {
      Text(label).font(.subheadline).foregroundStyle(.secondary)
      Text(verbatim: value).font(bold ? .subheadline.weight(.semibold) : .subheadline).foregroundStyle(.primary)
        .fixedSize(horizontal: false, vertical: true)
    }
    .accessibilityElement(children: .combine)
  }

  private func eventGridRow(_ label: LocalizedStringKey, value: String, bold: Bool) -> some View {
    GridRow {
      Text(label).font(.subheadline).foregroundStyle(.secondary)
        .fixedSize(horizontal: true, vertical: false)
      Text(verbatim: value).font(bold ? .subheadline.weight(.semibold) : .subheadline).foregroundStyle(.primary)
        .frame(maxWidth: .infinity, alignment: .leading)
        .fixedSize(horizontal: false, vertical: true)
    }
    .accessibilityElement(children: .combine)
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
    .environment(\.openURL, OpenURLAction { url in follow(url) })
    .accessibilityIdentifier("v2-card-post-body")
  }

  private var relatedSection: some View {
    VStack(alignment: .leading, spacing: 10) {
      Text("Liên quan trong cẩm nang")
        .font(.footnote.weight(.semibold)).textCase(.uppercase).foregroundStyle(.secondary)
        .accessibilityAddTraits(.isHeader)
        .accessibilityIdentifier("v2-card-related")
      VStack(spacing: 0) {
        ForEach(Array(aboutItems.enumerated()), id: \.element.path) { idx, item in
          if idx > 0 { Divider().padding(.leading, size.isAccessibilitySize ? 14 : 78) }
          NavigationLink(value: item) {
            HStack(spacing: 12) {
              if !size.isAccessibilitySize {
                Group {
                  // A guide with no photo shows its category's cover, as every other list does (`GuideCover`).
                  if item.img == nil, let cloth = GuideCoverCloth(item) {
                    GuideCover(cloth: cloth)
                  } else {
                    V2Photo(src: item.img, box: item.imgBox)
                      .overlay {
                        if item.img == nil {
                          Image(systemName: item.kind.symbol).font(.body).foregroundStyle(.secondary).accessibilityHidden(true)
                        }
                      }
                  }
                }
                .frame(width: 56, height: 42)
                .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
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
      .background(Color(.secondarySystemBackground), in: RoundedRectangle(cornerRadius: 14, style: .continuous))
      .overlay {
        RoundedRectangle(cornerRadius: 14, style: .continuous).strokeBorder(.primary.opacity(0.08), lineWidth: 0.5)
      }
    }
  }

  private var sourcesSection: some View {
    VStack(alignment: .leading, spacing: 10) {
      Text("Nguồn")
        .font(.footnote.weight(.semibold)).textCase(.uppercase).foregroundStyle(.secondary)
        .accessibilityAddTraits(.isHeader)
        .accessibilityIdentifier("v2-card-sources")
      VStack(spacing: 8) {
        ForEach(Array(card.sources.enumerated()), id: \.offset) { _, source in
          sourceRow(source)
        }
      }
    }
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
    .background(Color(.secondarySystemBackground), in: RoundedRectangle(cornerRadius: 14, style: .continuous))
    .overlay {
      RoundedRectangle(cornerRadius: 14, style: .continuous).strokeBorder(.primary.opacity(0.08), lineWidth: 0.5)
    }
    .contentShape(.rect)

    if let url = URL(string: source.url) {
      Link(destination: url) { content }
        .buttonStyle(.plain)
        .accessibilityElement(children: .combine)
        .accessibilityRemoveTraits(.isButton)
        .accessibilityAddTraits(.isLink)
        .accessibilityIdentifier("v2-card-source-row")
    } else {
      content
        .accessibilityElement(children: .combine)
        .accessibilityIdentifier("v2-card-source-row")
    }
  }

  private func follow(_ url: URL) -> OpenURLAction.Result {
    let u = url.scheme == nil ? URL(string: url.relativeString, relativeTo: handbook.site)?.absoluteURL ?? url : url
    if let screen = AppScreen.of(u, site: handbook.site, lang: handbook.lang, listed: { handbook.item(at: $0) != nil },
                                 group: { !handbook.shelves.fish(group: $0, handbook.labels).isEmpty }) {
      openScreen(screen)
      return .handled
    }
    if ShopLink.is(u, site: handbook.site) {
      Task { await OwnCopy.open(u, site: handbook.site) }
      return .handled
    }
    if PageRoute.of(u, site: handbook.site, mainFrame: true, newWindow: false) == .app {
      onSite = u
      return .handled
    }
    openURL(u)
    return .handled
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
                                   licence: photo.openLicence, url: photo.sourceUrl, author: photo.author, authorUrl: photo.authorUrl)
      return credit(c)
    }
    var out = AttributedString(String(localized: "Ảnh: \(photo.author)", bundle: .app))
    if let authorUrl = photo.authorUrl.flatMap(URL.init(string:)), let range = out.range(of: photo.author) {
      out[range].link = authorUrl
      out[range].underlineStyle = .single
    }
    if !photo.openLicence.isEmpty {
      out.append(AttributedString(" · \(photo.openLicence)"))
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
  let minAspect: Double
  let maxAspect: Double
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

  /// Match the loaded image's own natural aspect ratio (clamped to `minAspect...maxAspect`), falling back to metadata
  /// `aspect` while loading, so 4:3/3:2 photos sit edge-to-edge without unintended mat strips.
  private var displayedAspect: Double {
    let raw: Double = if let image, image.size.height > 0 {
      Double(image.size.width / image.size.height)
    } else {
      aspect
    }
    return min(max(raw, minAspect), maxAspect)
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
      .aspectRatio(displayedAspect, contentMode: .fit)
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

/// Sets an explicit status-bar style while `TodayCardPostView` is at the top of a navigation stack in Light Mode.
/// - On iOS 18–26, toggling `navigationBar.barStyle = .black` makes `UINavigationController.preferredStatusBarStyle`
///   return `.lightContent` over a dark photo/gradient header (`FishBackContrast`).
/// - On iOS 27, `SwiftUI.UIKitNavigationController` keeps `childForStatusBarStyle == nil` while the navigation bar is
///   visible and returns `.default` even with `barStyle = .black` or `.toolbarColorScheme(.dark, ...)`, leaving iOS 27's
///   adaptive sampler stuck on scrolled Hôm nay's black clock over the dark header. Patching `preferredStatusBarStyle` on
///   that navigation controller class (scoped strictly to when this post is `topViewController` and visible) supplies the
///   explicit `.lightContent` / `.darkContent` style without affecting any other screen.
private struct CardStatusBar: UIViewControllerRepresentable {
  let style: UIStatusBarStyle?

  func makeUIViewController(context: Context) -> Holder { Holder(style: style) }
  func updateUIViewController(_ holder: Holder, context: Context) { holder.update(style: style) }
  static func dismantleUIViewController(_ holder: Holder, coordinator: ()) { holder.restore() }

  final class Holder: UIViewController {
    private final class WeakHolder {
      weak var value: Holder?
      init(_ value: Holder) { self.value = value }
    }

    @MainActor private static var holderKey: UInt8 = 0
    @MainActor private static var patchedClasses = Set<ObjectIdentifier>()

    private var style: UIStatusBarStyle?
    private var visible = false
    private weak var statusNavigation: UINavigationController?
    private weak var hostScreen: UIViewController?
    private var originalBarStyle: UIBarStyle?

    init(style: UIStatusBarStyle?) {
      self.style = style
      super.init(nibName: nil, bundle: nil)
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) { nil }

    override func viewWillAppear(_ animated: Bool) {
      super.viewWillAppear(animated)
      visible = true
      apply()
    }

    override func viewDidAppear(_ animated: Bool) {
      super.viewDidAppear(animated)
      visible = true
      apply()
      // Re-assert on the next run-loop turn after SwiftUI finishes its push appearance updates.
      DispatchQueue.main.async { [weak self] in self?.apply() }
    }

    override func viewWillDisappear(_ animated: Bool) {
      super.viewWillDisappear(animated)
      visible = false
      restore()
    }

    func update(style: UIStatusBarStyle?) {
      self.style = style
      apply()
    }

    private func preferredOverride(in nav: UINavigationController) -> UIStatusBarStyle? {
      guard visible, let style, !nav.isNavigationBarHidden,
            let screen = hostScreen, nav.topViewController === screen else { return nil }
      return style
    }

    private static func activeHolder(for nav: UINavigationController) -> Holder? {
      (objc_getAssociatedObject(nav, &holderKey) as? WeakHolder)?.value
    }

    private static func installOverride(on cls: AnyClass) {
      let key = ObjectIdentifier(cls)
      guard patchedClasses.insert(key).inserted else { return }
      let sel = #selector(getter: UIViewController.preferredStatusBarStyle)
      guard let method = class_getInstanceMethod(cls, sel) else { return }
      let types = method_getTypeEncoding(method)
      let origIMP = method_getImplementation(method)
      let origFn = unsafeBitCast(origIMP, to: (@convention(c) (AnyObject, Selector) -> Int).self)
      let block: @convention(block) (AnyObject) -> Int = { obj in
        MainActor.assumeIsolated {
          if let nav = obj as? UINavigationController,
             let style = activeHolder(for: nav)?.preferredOverride(in: nav) {
            return style.rawValue
          }
          return origFn(obj, sel)
        }
      }
      let newIMP = imp_implementationWithBlock(block)
      if !class_addMethod(cls, sel, newIMP, types) {
        method_setImplementation(method, newIMP)
      }
    }

    private func apply() {
      guard visible, let style else { restore(); return }
      var screen: UIViewController = self
      while let parent = screen.parent, !(parent is UINavigationController) { screen = parent }
      guard let nav = screen.navigationController, nav.topViewController === screen else { return }
      if statusNavigation !== nav {
        restore()
        statusNavigation = nav
        if #unavailable(iOS 27) {
          originalBarStyle = nav.navigationBar.barStyle
        }
      }
      hostScreen = screen
      if #available(iOS 27, *) {
        Self.installOverride(on: type(of: nav))
        objc_setAssociatedObject(nav, &Self.holderKey, WeakHolder(self), .OBJC_ASSOCIATION_RETAIN_NONATOMIC)
        nav.setNeedsStatusBarAppearanceUpdate()
      } else {
        if style == .lightContent {
          if nav.navigationBar.barStyle != .black {
            nav.navigationBar.barStyle = .black
            nav.setNeedsStatusBarAppearanceUpdate()
          }
        } else if let originalBarStyle, nav.navigationBar.barStyle == .black {
          nav.navigationBar.barStyle = originalBarStyle
          nav.setNeedsStatusBarAppearanceUpdate()
        }
      }
    }

    func restore() {
      if let nav = statusNavigation {
        if #available(iOS 27, *) {
          if Self.activeHolder(for: nav) === self {
            objc_setAssociatedObject(nav, &Self.holderKey, nil, .OBJC_ASSOCIATION_RETAIN_NONATOMIC)
          }
          nav.setNeedsStatusBarAppearanceUpdate()
        } else if let originalBarStyle {
          if nav.navigationBar.barStyle == .black { nav.navigationBar.barStyle = originalBarStyle }
          nav.setNeedsStatusBarAppearanceUpdate()
        }
      }
      originalBarStyle = nil
      hostScreen = nil
      statusNavigation = nil
    }
  }
}
