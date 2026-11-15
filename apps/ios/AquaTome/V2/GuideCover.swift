import Handbook
import SwiftUI

/// A guide with no picture, in the slot a photo fills: its cover, as the site draws it, never a grey box with iOS's book
/// (Design's board of 15 Nov, `guide-nopic/board-app.png`). Its kind's cloth in the guide's own tone, rings round two points
/// its address picks (`GuideCoverStyle`, the site's seed), and the kind's mark, on a seal where the slot is 64 pt tall or
/// more. The slot's own corners clip it. Decorative: the row's name and its line carry it for VoiceOver.
struct GuideCover: View {
  let item: HandbookIndex.Item
  /// Under a card's words (Hôm nay's): its cloth and rings only, the kind's mark in the card's badge.
  var ground = false
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    let style = GuideCoverStyle(path: item.path, section: item.section)
    let dark = scheme == .dark
    let cloth = Color(cover: style.cloth(dark: dark))
    // The rings', the seal's and the mark's colour: the site's paper, cooler in dark.
    let paper = Color(cover: dark ? "#e6efec" : "#f3eee3")
    GeometryReader { g in
      let height = g.size.height
      ZStack {
        cloth
        Canvas { context, size in
          for (x, y, s) in [(style.x1, style.y1, style.s1), (style.x2, style.y2, style.s2)] {
            let c = CGPoint(x: size.width * CGFloat(x) / 100, y: size.height * CGFloat(y) / 100)
            // As the site's repeating radial gradient: its spacing a share of the way to the farthest corner, a 1-pt ring
            // at the end of each step; never closer than 4 pt.
            let far = [CGPoint.zero, CGPoint(x: size.width, y: 0), CGPoint(x: 0, y: size.height), CGPoint(x: size.width, y: size.height)]
              .map { hypot($0.x - c.x, $0.y - c.y) }.max() ?? 0
            let step = max(4, far * CGFloat(s) / 100)
            var rings = Path()
            var r = step - 0.5
            while r <= far {
              rings.addEllipse(in: CGRect(x: c.x - r, y: c.y - r, width: 2 * r, height: 2 * r))
              r += step
            }
            context.stroke(rings, with: .color(paper.opacity(dark ? 0.075 : 0.11)), lineWidth: 1)
          }
        }
        if !ground, height >= 64 {
          let across = min(max(44, height * 0.52), 92)
          Circle().fill(cloth)
            .overlay { Circle().strokeBorder(paper.opacity(dark ? 0.22 : 0.38), lineWidth: 1) }
            .frame(width: across, height: across)
        }
        if !ground {
          Image("kind-\(style.kind)")
            .renderingMode(.template)
            .resizable()
            .scaledToFit()
            .frame(height: min(max(24, height * 0.34), 46))
            .foregroundStyle(paper.opacity(dark ? 0.88 : 1))
        }
      }
      .frame(width: g.size.width, height: height)
    }
    .accessibilityHidden(true)
  }
}

private extension Color {
  /// "#rrggbb", as Design's `cloth.json` and the site's tokens write it.
  init(cover hex: String) {
    let v = UInt32(hex.dropFirst(), radix: 16) ?? 0
    self.init(red: Double((v >> 16) & 0xff) / 255, green: Double((v >> 8) & 0xff) / 255, blue: Double(v & 0xff) / 255)
  }
}
