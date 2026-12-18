import Handbook
import SwiftUI

/// A picture slot for a guide without a photo, using the site's category cloth, mark and slug seed.
struct GuideCover: View {
  let cloth: GuideCoverCloth
  var showsMark = true
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    let tone = Color(rgb: cloth.toneHex(dark: scheme == .dark))
    let ink = Color(rgb: scheme == .dark ? 0xe6efec : 0xf3eee3)
    GeometryReader { geometry in
      let height = geometry.size.height
      ZStack {
        tone
        // Shapes, not a Canvas: a Canvas keeps its picture of each cover in memory, 0.7 MB over the home's guide cards
        // (PerformanceTests, on one Mac, 18 Dec).
        ForEach(cloth.rings, id: \.self) { Rings(ring: $0).stroke(ink.opacity(scheme == .dark ? 0.075 : 0.11), lineWidth: 1) }
        if showsMark {
          if height >= 64 {
            let diameter = min(92, max(44, height * 0.52))
            Circle().fill(tone)
              .overlay { Circle().strokeBorder(ink.opacity(scheme == .dark ? 0.22 : 0.38), lineWidth: 1) }
              .frame(width: diameter, height: diameter)
          }
          let markSize = min(46, max(24, height * 0.34))
          cloth.mark.foregroundStyle(ink.opacity(scheme == .dark ? 0.88 : 1))
            .frame(width: markSize, height: markSize)
        }
      }
    }
    .clipped()
    // The rings run past the frame: clipped, they still made the card they stand in the whole screen's size for VoiceOver
    // and XCUITest.
    .contentShape(.rect)
    .allowsHitTesting(false)
    .accessibilityHidden(true)
  }
}

/// A set of rings about its centre, each a step out from the last until they pass the farthest corner.
private struct Rings: Shape {
  let ring: GuideCoverCloth.Ring

  func path(in rect: CGRect) -> Path {
    let centre = CGPoint(x: rect.width * ring.x, y: rect.height * ring.y)
    let reach = hypot(max(centre.x, rect.width - centre.x), max(centre.y, rect.height - centre.y))
    let spacing = max(4, reach * ring.spacing)
    var path = Path()
    for radius in stride(from: spacing, through: reach + 1, by: spacing) {
      path.addEllipse(in: CGRect(x: centre.x - radius, y: centre.y - radius, width: radius * 2, height: radius * 2))
    }
    return path
  }
}

extension GuideCoverCloth {
  var mark: some View {
    Image(assetName).renderingMode(.template).resizable().scaledToFit()
  }
}

private extension Color {
  init(rgb: UInt32) {
    self.init(
      red: Double((rgb >> 16) & 0xff) / 255,
      green: Double((rgb >> 8) & 0xff) / 255,
      blue: Double(rgb & 0xff) / 255
    )
  }
}
