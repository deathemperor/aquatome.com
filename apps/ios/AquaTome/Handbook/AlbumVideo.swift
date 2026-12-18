import Handbook
import SwiftUI
import UIKit
import WebKit

/// How many photos and videos a fish's album has, as its page and its grid say it (docs/design/album-videos.md): the photos
/// alone where it has no video.
struct AlbumCount: Equatable {
  let photos: Int
  var videos = 0

  /// "28 ảnh · 1 video".
  var text: Text {
    if videos == 0 { return Text("\(photos) ảnh") }
    return photos == 0 ? Text("\(videos) video") : Text("\(photos) ảnh · \(videos) video")
  }

  /// The way to all of them: "Xem tất cả 28 ảnh, 1 video".
  var all: Text { videos == 0 ? Text("Xem tất cả \(photos) ảnh") : Text("Xem tất cả \(photos) ảnh, \(videos) video") }
}

extension PageDoc.AlbumVideo {
  /// Whose it is and where it's from, where a photo has its credit: "Aquarium Co-op · YouTube", or "YouTube" alone.
  var credit: String { [channel, "YouTube"].compactMap { $0 }.joined(separator: " · ") }

  /// What VoiceOver reads for its tile: "Video YouTube, <title>, <channel>, 5 phút 33 giây".
  var spoken: String {
    let length = [durationSec >= 60 ? String(localized: "\(durationSec / 60) phút", bundle: .app) : nil,
                  durationSec % 60 > 0 ? String(localized: "\(durationSec % 60) giây", bundle: .app) : nil].compactMap { $0 }.joined(separator: " ")
    return [String(localized: "Video YouTube", bundle: .app), title, channel, length.isEmpty ? nil : length].compactMap { $0 }.joined(separator: ", ")
  }
}

/// A video's frame in a fish's album (its row, the grid, its slide): its approved still by the frame rule, with a dark disc in
/// its middle and its length at the bottom right. One that doesn't come is its place's plain fill, the disc still on it.
struct AlbumPoster: View {
  let video: PageDoc.AlbumVideo
  var ratio: CGFloat = 16 / 9
  var ground: Color?
  /// The disc's mark; none while YouTube's player comes.
  var symbol: String? = "play.fill"
  var disc: CGFloat = 36
  @Environment(\.accessibilityReduceTransparency) private var opaque

  var body: some View {
    V2Photo(src: video.poster.src, box: video.poster.box, ground: ground, mark: false)
      .aspectRatio(ratio, contentMode: .fit)
      .overlay {
        if let symbol {
          Image(systemName: symbol).font(.system(size: disc * 0.4, weight: .semibold)).foregroundStyle(.white)
            .frame(width: disc, height: disc)
            .background(.black.opacity(PageTop.ground(reduceTransparency: opaque)), in: .circle)
        }
      }
      .overlay(alignment: .bottomTrailing) {
        if symbol != nil, video.durationSec > 0 {
          Text(verbatim: clock(video.durationSec)).font(.footnote.weight(.semibold)).monospacedDigit().foregroundStyle(.white)
            .padding(.horizontal, 8).padding(.vertical, 2)
            .background(.black.opacity(0.6), in: .rect(cornerRadius: 6))
            .padding(10)
            .dynamicTypeSize(...DynamicTypeSize.accessibility1)
        }
      }
  }
}

/// A video's slide in the viewer (GalleryViewer), on its black: the frame at the screen's width with Play on it, then always
/// its title, whose it is and the way to YouTube. Played, YouTube's player takes the frame's place once it says it's playing.
/// The counter and the strip have their own place at the foot, so a tap that shows them moves nothing: the frame stands in the
/// screen's middle, moves up when the words would reach that place, and scrolls with them when that isn't enough or the text
/// is at the accessibility sizes. The phone turned, the frame alone, as large as fits between the buttons.
@available(iOS 18, *)
struct VideoSlide<Foot: View>: View {
  let video: PageDoc.AlbumVideo
  let player: PagePlayer
  let room: ViewerRoom
  /// The phone turned.
  let turned: Bool
  let motion: Bool
  /// The counter and the strip: drawn here when they scroll with the slide, else only their height (the viewer draws them).
  @ViewBuilder let foot: (_ drawn: Bool) -> Foot
  /// The black tapped.
  let tapped: () -> Void
  /// Whether the counter and the strip scroll with the slide, always shown.
  let scrolls: (Bool) -> Void
  let pulled: (CGFloat) -> Void
  let released: () -> Void
  /// Its words don't fit over the foot's place: they scroll with the frame.
  @State private var tall = false
  @State private var scrolled = false
  @State private var drag = CGSize.zero
  @State private var gone = false
  @Environment(HandbookModel.self) private var handbook
  @Environment(\.openURL) private var openURL
  @Environment(\.dynamicTypeSize) private var type

  private var id: String { video.youtubeId }
  private var outside: Bool { !PageDoc.isYouTubeId(id) || player.refused.contains(id) }
  private var failed: Bool { player.failed == id }
  /// The player's web view while it plays this video.
  private var web: WKWebView? { player.id == id ? player.web : nil }
  /// Play tapped, YouTube's player not playing yet.
  private var loading: Bool { web != nil && !player.playing && !player.over }
  private var moves: Bool { !turned && (tall || type.isAccessibilitySize) }
  private var progress: CGFloat { min(max(drag.height / 400, 0), 1) }

  var body: some View {
    ScrollView {
      SlidePlace(room: room, turned: turned, atTop: moves) {
        frame
        if !turned {
          words
          foot(moves).padding(.horizontal)
        }
      }
      .background { Color.clear.contentShape(.rect).onTapGesture { if !turned, !moves { tapped() } }.accessibilityHidden(true) }
      .onGeometryChange(for: Bool.self) { [height = room.screen.height] in $0.size.height > height + 1 } action: { tall = $0 }
    }
    .scrollDisabled(!moves)
    .scrollIndicators(.hidden)
    .onScrollGeometryChange(for: Bool.self) { $0.contentOffset.y + $0.contentInsets.top > 1 } action: { scrolled = $1 }
    .scaleEffect(motion ? 1 - progress / 4 : 1)
    .offset(motion ? CGSize(width: drag.width, height: max(drag.height, 0) + (gone ? room.screen.height / 2 : 0)) : .zero)
    .opacity(motion && gone ? 0 : 1)
    .gesture(PullDown(begins: { !scrolled }, changed: { t in
      drag = t
      pulled(min(max(t.height / 400, 0), 1))
    }, ended: { t, speed in
      if t.height > 120 || speed > 800 {
        withAnimation(.easeOut(duration: 0.2)) { gone = true }
        released()
      } else {
        withAnimation(motion ? .spring(duration: 0.25) : nil) { drag = .zero }
        pulled(0)
      }
    }))
    .onChange(of: moves, initial: true) { scrolls(moves) }
    // Read out as they come: VoiceOver stays on the disc.
    .onChange(of: failed) { if failed { say("Không mở được video. Kiểm tra mạng rồi thử lại.") } }
    .onChange(of: player.refused.contains(id)) { _, refused in if refused { say("Video này chỉ xem được trên YouTube.") } }
  }

  private var frame: some View {
    ZStack {
      if let web {
        PlayerHost(web: web, holds: true, label: String(localized: "Video: \(video.title)", bundle: .app), name: "slide-player", keepsDrags: true,
                   gone: { [player, weak web] in if let web { player.gone(web) } })
      }
      if web == nil || !player.playing {
        Button {
          if outside { openURL(PagePlayer.watch(id, at: 0)) } else { player.play(id, at: 0, lang: handbook.lang, site: handbook.site) }
        } label: {
          AlbumPoster(video: video, symbol: loading ? nil : outside ? "arrow.up.right" : "play.fill", disc: 58)
            .overlay { if loading { ProgressView().controlSize(.large).tint(.white) } }
            // The phone turned has no words under the frame: the sentence at its foot, on the photos' fade.
            .overlay(alignment: .bottom) { if turned { sentence.dynamicTypeSize(...DynamicTypeSize.xxxLarge).modifier(OnFade()) } }
        }
        .buttonStyle(.plain)
        .allowsHitTesting(!loading)
        .accessibilityLabel(Text(loading ? "Đang tải video" : outside ? "Xem trên YouTube: \(video.title)" : "Phát video: \(video.title)"))
        .accessibilityRemoveTraits(loading || outside ? .isButton : [])
        .accessibilityAddTraits(outside ? .isLink : [])
        .accessibilityIdentifier("slide-play")
      }
    }
  }

  /// Why it isn't playing here: it didn't come (or there's no network: the player can't tell them apart), or YouTube keeps it
  /// to itself.
  @ViewBuilder private var sentence: some View {
    if failed {
      Text("Không mở được video. Kiểm tra mạng rồi thử lại.").font(.footnote).foregroundStyle(Color.warning).accessibilityIdentifier("slide-failed")
    } else if player.refused.contains(id) {
      Text("Video này chỉ xem được trên YouTube.").font(.footnote).foregroundStyle(.secondary).accessibilityIdentifier("slide-refused")
    }
  }

  private var words: some View {
    VStack(alignment: .leading, spacing: 4) {
      Group {
        sentence.padding(.bottom, 6)
        Text(verbatim: video.title).font(.headline).foregroundStyle(.white).lineLimit(type.isAccessibilitySize ? nil : 2)
          .accessibilityIdentifier("slide-title")
        Text(verbatim: video.credit).font(.subheadline).foregroundStyle(.secondary)
      }
      .fixedSize(horizontal: false, vertical: true)
      // A tap on them is the black's: over no picture, they're no part of the frame.
      .allowsHitTesting(false)
      Link(destination: PagePlayer.watch(id, at: 0)) {
        HStack(spacing: 8) {
          Text("Xem trên YouTube").multilineTextAlignment(.leading)
          if type.isAccessibilitySize { Spacer(minLength: 0) }
          Image(systemName: "arrow.up.right").imageScale(.small)
        }
        .font(.subheadline.weight(.semibold))
        .foregroundStyle(outside ? Color.black : .white)
        .padding(.horizontal, 18).padding(.vertical, 10)
        .frame(minHeight: 44)
        .background(outside ? Color.white : Color(uiColor: .systemGray5), in: .rect(cornerRadius: 22, style: .continuous))
      }
      .accessibilityLabel(Text("Xem trên YouTube: \(video.title)"))
      .accessibilityRemoveTraits(.isButton)
      .accessibilityAddTraits(.isLink)
      .accessibilityIdentifier("slide-youtube")
      .padding(.top, 8)
    }
    .frame(maxWidth: .infinity, alignment: .leading)
    .padding(.horizontal)
    .padding(.top, 14)
  }

  private func say(_ words: String.LocalizationValue) {
    AccessibilityNotification.Announcement(String(localized: words, bundle: .app)).post()
  }
}

/// A sentence over a picture's foot, on the dark fade a photo's credit stands on.
private struct OnFade: ViewModifier {
  func body(content: Content) -> some View {
    content
      .frame(maxWidth: .infinity, alignment: .leading)
      .padding(.horizontal, 16).padding(.top, 32).padding(.bottom, 12)
      .background(LinearGradient(colors: [.clear, .black.opacity(0.8)], startPoint: .top, endPoint: .bottom))
  }
}

/// The viewer's screen: its whole size and its safe area's insets.
struct ViewerRoom: Equatable {
  var screen = CGSize.zero
  var insets = EdgeInsets()
  /// The foot of the round buttons at the top, with room under it.
  var buttonsFoot: CGFloat { insets.top + 6 + 44 + 8 }
}

/// Where a video's slide puts its frame, its words and the foot's place (VideoSlide), in one pass: nothing is drawn in a place
/// it then moves from.
private struct SlidePlace: Layout {
  let room: ViewerRoom
  let turned: Bool
  /// The frame from just under the buttons, all of it scrolling.
  let atTop: Bool
  private static let gap: CGFloat = 16

  /// 16:9 at the screen's width; the phone turned, the largest between the buttons' margins.
  private var frame: CGSize {
    guard turned else { return CGSize(width: room.screen.width, height: room.screen.width * 9 / 16) }
    let across = max(0, room.screen.width - room.insets.leading - room.insets.trailing - 2 * 68)
    let down = max(0, room.screen.height - room.insets.top - room.insets.bottom)
    let w = min(across, down * 16 / 9)
    return CGSize(width: w, height: w * 9 / 16)
  }

  private var wide: ProposedViewSize { ProposedViewSize(width: room.screen.width, height: nil) }

  /// The heights under the frame: the words', and the foot's with the room around it.
  private func under(_ subviews: Subviews) -> (words: CGFloat, foot: CGFloat) {
    guard subviews.count > 2 else { return (subviews.count > 1 ? subviews[1].sizeThatFits(wide).height : 0, room.insets.bottom + 4) }
    let foot = subviews[2].sizeThatFits(wide).height
    return (subviews[1].sizeThatFits(wide).height, room.insets.bottom + 4 + (foot > 0 ? foot + Self.gap : 0))
  }

  func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
    guard !turned else { return room.screen }
    let u = under(subviews)
    return CGSize(width: room.screen.width, height: max(room.screen.height, room.buttonsFoot + frame.height + u.words + u.foot))
  }

  func placeSubviews(in b: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
    guard let picture = subviews.first else { return }
    let size = frame
    if turned {
      let across = b.minX + (room.insets.leading + room.screen.width - room.insets.trailing) / 2
      let down = b.minY + (room.insets.top + room.screen.height - room.insets.bottom) / 2
      return picture.place(at: CGPoint(x: across, y: down), anchor: .center, proposal: ProposedViewSize(size))
    }
    let u = under(subviews)
    // In the middle, or up by what its words lack, at most to just under the buttons.
    let middle = (b.height - size.height) / 2, free = b.height - u.foot - u.words - size.height
    let y = b.minY + (atTop ? room.buttonsFoot : max(room.buttonsFoot, min(middle, free)))
    picture.place(at: CGPoint(x: b.minX, y: y), proposal: ProposedViewSize(size))
    if subviews.count > 1 { subviews[1].place(at: CGPoint(x: b.minX, y: y + size.height), proposal: wide) }
    if subviews.count > 2 { subviews[2].place(at: CGPoint(x: b.minX, y: b.maxY - room.insets.bottom - 4), anchor: .bottomLeading, proposal: wide) }
  }
}

/// A pull down on a video's slide, as ZoomView's on a photo: only down, only from the scroll's top, and never from YouTube's
/// player, whose drags are its own. Across, it's the pager's, which waits to see which it is.
@available(iOS 18, *)
private struct PullDown: UIGestureRecognizerRepresentable {
  let begins: () -> Bool
  let changed: (CGSize) -> Void
  /// How far it went, and its speed down when let go.
  let ended: (CGSize, CGFloat) -> Void

  func makeCoordinator(converter: CoordinateSpaceConverter) -> Judge { Judge() }

  func makeUIGestureRecognizer(context: Context) -> UIPanGestureRecognizer {
    let pan = UIPanGestureRecognizer()
    pan.delegate = context.coordinator
    context.coordinator.begins = begins
    return pan
  }

  func updateUIGestureRecognizer(_ pan: UIPanGestureRecognizer, context: Context) { context.coordinator.begins = begins }

  func handleUIGestureRecognizerAction(_ pan: UIPanGestureRecognizer, context: Context) {
    let t = pan.translation(in: pan.view?.window)
    switch pan.state {
    case .began, .changed: changed(CGSize(width: t.x, height: t.y))
    case .ended: ended(CGSize(width: t.x, height: t.y), pan.velocity(in: pan.view?.window).y)
    case .cancelled, .failed: ended(.zero, 0)
    default: break
    }
  }

  @MainActor final class Judge: NSObject, UIGestureRecognizerDelegate {
    var begins: () -> Bool = { false }

    func gestureRecognizer(_ g: UIGestureRecognizer, shouldReceive touch: UITouch) -> Bool {
      var v = touch.view
      while let here = v {
        if here is WKWebView { return false }
        v = here.superview
      }
      return true
    }

    func gestureRecognizerShouldBegin(_ g: UIGestureRecognizer) -> Bool {
      guard let pan = g as? UIPanGestureRecognizer, begins() else { return false }
      let v = pan.velocity(in: pan.view)
      return v.y > abs(v.x)
    }

    func gestureRecognizer(_ g: UIGestureRecognizer, shouldBeRequiredToFailBy other: UIGestureRecognizer) -> Bool { other.view is UIScrollView }
  }
}
