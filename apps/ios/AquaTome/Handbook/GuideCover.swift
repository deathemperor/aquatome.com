import Handbook
import SwiftUI

/// A picture slot for a guide without a photo, using the site's category cloth, mark and slug seed.
struct GuideCover: View {
  let cloth: Cloth
  var showsMark = true
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    let tone = cloth.tone(dark: scheme == .dark)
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

  struct Cloth {
    private let section: String
    private let seed: UInt32
    private let palette: (light: [UInt32], dark: [UInt32])

    init?(_ item: HandbookIndex.Item) {
      guard item.kind == .guide, let section = item.section, let palette = Self.tones[section],
            let slug = item.path.split(separator: "/").last else { return nil }
      self.section = section
      self.palette = palette
      seed = slug.utf16.reduce(2_166_136_261) { ($0 ^ UInt32($1)) &* 16_777_619 }
    }

    var mark: some View {
      Image("kind-\(section)").renderingMode(.template).resizable().scaledToFit()
    }

    func tone(dark: Bool) -> Color {
      let index = Int((seed % 3) * 3 + ((seed >> 3) % 3))
      return Color(rgb: (dark ? palette.dark : palette.light)[index])
    }

    var rings: [(x: CGFloat, y: CGFloat, spacing: CGFloat)] {
      func fraction(_ shift: UInt32, _ start: UInt32, _ range: UInt32) -> CGFloat {
        CGFloat(start + (seed >> shift) % range) / 100
      }
      return [
        (fraction(0, 4, 34), fraction(6, 6, 88), fraction(24, 5, 3)),
        (fraction(12, 62, 34), fraction(18, 6, 88), fraction(27, 8, 4)),
      ]
    }

    // Rendered sRGB tones from Design's cloth table. Index: lightness choice, then hue choice.
    private static let tones: [String: (light: [UInt32], dark: [UInt32])] = [
      "setup": (
        [0x304d5a, 0x334b5c, 0x364a5e, 0x395664, 0x3c5566, 0x405468, 0x42606e, 0x455f70, 0x495d72],
        [0x18303b, 0x1b2f3d, 0x1f2e3e, 0x213944, 0x243846, 0x273747, 0x2a424e, 0x2d4150, 0x304051]
      ),
      "care": (
        [0x115251, 0x105156, 0x13505b, 0x1e5c5a, 0x1d5b60, 0x1f5a65, 0x296664, 0x29656a, 0x2a646f],
        [0x093a3d, 0x0a3941, 0x0f3844, 0x154346, 0x16424a, 0x19414e, 0x1f4c4f, 0x204b54, 0x234a57]
      ),
      "breeding": (
        [0x694725, 0x654921, 0x604c1f, 0x73512e, 0x6f532b, 0x6a5629, 0x7d5a38, 0x795d35, 0x745f33],
        [0x382714, 0x362812, 0x332a12, 0x41301c, 0x3f311b, 0x3c321a, 0x4b3925, 0x483a24, 0x453b23]
      ),
      "disease": (
        [0x693836, 0x693a2f, 0x673b28, 0x73423f, 0x734338, 0x724531, 0x7e4b48, 0x7e4d41, 0x7c4e3b],
        [0x401b1a, 0x401c15, 0x3f1d0f, 0x4a2423, 0x4a251d, 0x492617, 0x542d2b, 0x542e26, 0x532f20]
      ),
      "aquascaping": (
        [0x4e4e1d, 0x475022, 0x3f5228, 0x575827, 0x505a2c, 0x485c32, 0x616231, 0x5a6436, 0x52663b],
        [0x2b2c11, 0x272d13, 0x232e17, 0x34351a, 0x30361c, 0x2c371f, 0x3d3e22, 0x393f25, 0x344028]
      ),
      "plantCare": (
        [0x30603d, 0x246146, 0x17614e, 0x3a6a46, 0x2f6b4f, 0x246c58, 0x447450, 0x3a7559, 0x307661],
        [0x193c25, 0x113d2b, 0x073d31, 0x22452e, 0x1b4634, 0x14463a, 0x2c4f37, 0x25503d, 0x1f5043]
      ),
      "discovery": (
        [0x343e63, 0x3b3c62, 0x413a60, 0x3d476d, 0x44456c, 0x4a436a, 0x465177, 0x4d4f76, 0x544c74],
        [0x1e2642, 0x242441, 0x282340, 0x272f4c, 0x2c2d4b, 0x312b4a, 0x2f3855, 0x353655, 0x3a3453]
      ),
    ]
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
