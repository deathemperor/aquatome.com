import Handbook
import SwiftUI

/// What a Hôm nay card opens: a page, or the list of what's new. It opens as an App Store story does, over the whole
/// screen, the tab bar too, zooming out of its card (the owner, 11 Nov: "Full screen, no tab bar, a close button").
enum Story: Identifiable, Hashable {
  case page(HandbookIndex.Item), latest

  /// Its card's `matchedTransitionSource`, the zoom's start and end.
  var id: String {
    switch self {
    case .page(let item): item.path
    case .latest: "latest"
    }
  }
}

extension EnvironmentValues {
  /// On Hôm nay: a card opens its page as a story, not on the stack (`StoryLink`). Nil inside a story, where a page's own
  /// links push in it.
  @Entry var v2OpenStory: ((Story) -> Void)?
  /// Inside a story: closes it, whatever's pushed in it.
  @Entry var v2CloseStory: (() -> Void)?
}

/// A card's or a row's way to its page: a story on Hôm nay, a push elsewhere.
struct StoryLink<Label: View>: View {
  let story: Story
  @ViewBuilder var label: Label
  @Environment(\.v2OpenStory) private var open

  var body: some View {
    if let open {
      Button { open(story) } label: { label }
    } else {
      switch story {
      case .page(let item): NavigationLink(value: item) { label }
      case .latest: NavigationLink(value: Browse.latest) { label }
      }
    }
  }
}

/// A story open: its page on a stack of its own, so a link in it pushes in it and the X closes the lot.
@available(iOS 18, *)
struct StoryCover: View {
  let story: Story
  @State private var path = NavigationPath()
  @Namespace private var zoom
  @Environment(\.dismiss) private var dismiss
  @Environment(HandbookModel.self) private var handbook

  var body: some View {
    NavigationStack(path: $path) {
      first
        // A swipe across its first page closes it, from anywhere (the owner's back swipe); on a page pushed in it, iOS's
        // own takes that page back. Off while a page is over it: `PageSwipes` leaves as its page does.
        .background { PageSwipes(flickedBack: { dismiss() }, anyPace: true).frame(width: 0, height: 0) }
        .v2Destinations(zoom: zoom)
    }
    .v2StackLinks($path)
    .environment(\.v2OpenStory, nil)
    .environment(\.v2CloseStory) { dismiss() }
    // No tab bar under it: nothing for a page to colour there.
    .environment(\.v2FootGround, nil)
    .environment(\.v2OpenFull) { item, at in path.append(FullPage(item: item, at: at)) }
    .overlay(alignment: .topTrailing) {
      // White on a dark disc, as the fish page's buttons over its photo: iOS's glass measured 2.4:1 over a pale photo,
      // the disc 3.4:1 on white (the Design Lead, 11 Nov).
      Button { dismiss() } label: {
        Image(systemName: "xmark")
          .font(.body.weight(.semibold))
          .dynamicTypeSize(...DynamicTypeSize.xLarge)
          .foregroundStyle(.white)
          .frame(width: 44, height: 44)
          .background(.black.opacity(0.45), in: Circle())
          .contentShape(Circle())
      }
      .buttonStyle(.plain)
      .padding(.trailing, 16)
      .accessibilityLabel(Text("Đóng"))
      .accessibilityIdentifier("v2-story-close")
    }
    .accessibilityAction(.escape) { dismiss() }
  }

  @ViewBuilder private var first: some View {
    switch story {
    case .page(let item):
      if item.kind == .fish || item.kind == .plant { SpeciesPage(item: item) } else { PageView(item: item, url: handbook.url(item)) }
    case .latest:
      BrowseView(browse: .latest)
    }
  }
}
