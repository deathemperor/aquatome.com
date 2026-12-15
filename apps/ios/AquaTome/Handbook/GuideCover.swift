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
        Canvas { context, size in
          let stroke = ink.opacity(scheme == .dark ? 0.075 : 0.11)
          for ring in cloth.rings {
            let centre = CGPoint(x: size.width * ring.x, y: size.height * ring.y)
            let reach = hypot(max(centre.x, size.width - centre.x), max(centre.y, size.height - centre.y))
            let spacing = max(4, reach * ring.spacing)
            var path = Path()
            for radius in stride(from: spacing, through: reach + 1, by: spacing) {
              path.addEllipse(in: CGRect(x: centre.x - radius, y: centre.y - radius, width: radius * 2, height: radius * 2))
            }
            context.stroke(path, with: .color(stroke), lineWidth: 1)
          }
        }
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
    .allowsHitTesting(false)
    .accessibilityHidden(true)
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
