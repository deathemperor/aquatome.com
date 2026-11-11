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
      first.v2Destinations(zoom: zoom)
    }
    .v2StackLinks($path)
    .environment(\.v2OpenStory, nil)
    .environment(\.v2CloseStory) { dismiss() }
    // No tab bar under it: nothing for a page to colour there.
    .environment(\.v2FootGround, nil)
    .environment(\.v2OpenFull) { item, at in path.append(FullPage(item: item, at: at)) }
    .overlay(alignment: .topTrailing) {
      Button { dismiss() } label: {
        Image(systemName: "xmark").font(.body.weight(.semibold)).frame(width: 44, height: 44).contentShape(Circle())
      }
      .buttonStyle(.plain)
      .modifier(RoundGlass())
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

/// iOS 26's glass, a round button's; before it, the bar's material.
private struct RoundGlass: ViewModifier {
  func body(content: Content) -> some View {
    if #available(iOS 26, *) { content.glassEffect(.regular.interactive(), in: Circle()) } else { content.background(.regularMaterial, in: Circle()) }
  }
}
