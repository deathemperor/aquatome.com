import Foundation

/// Deterministic category cover for a guide without a lead photo, matching the site's `coverStyle(slug)`
/// (`apps/site/src/lib/cover-style.ts`) and `GuideCard.astro` cloth palette (`apps/site/src/styles/tokens.css`).
public struct GuideCoverCloth: Sendable, Hashable {
  public struct Ring: Sendable, Hashable {
    public let x: Double
    public let y: Double
    public let spacing: Double

    public init(x: Double, y: Double, spacing: Double) {
      self.x = x; self.y = y; self.spacing = spacing
    }
  }

  public let section: String
  public let seed: UInt32
  private let light: [UInt32]
  private let dark: [UInt32]

  public static let sections = ["setup", "care", "breeding", "disease", "aquascaping", "plantCare", "discovery"]

  public init?(_ item: HandbookIndex.Item) {
    let parts = item.path.split(separator: "/")
    guard item.kind == .guide, let section = item.section, let palette = Self.tones[section],
          parts.count >= 2, let slug = parts.last, !slug.isEmpty else { return nil }
    self.section = section
    light = palette.light
    dark = palette.dark
    seed = Self.hash(String(slug))
  }

  /// FNV-1a 32-bit over UTF-16 code units, matching JavaScript `charCodeAt(0)` in `cover-style.ts`.
  public static func hash(_ slug: String) -> UInt32 {
    slug.utf16.reduce(2_166_136_261) { ($0 ^ UInt32($1)) &* 16_777_619 }
  }

  public var assetName: String { "kind-\(section)" }

  public var toneIndex: Int { Int((seed % 3) * 3 + ((seed >> 3) % 3)) }

  public func toneHex(dark isDark: Bool) -> UInt32 {
    (isDark ? dark : light)[toneIndex]
  }

  public var rings: [Ring] {
    func fraction(_ shift: UInt32, _ start: UInt32, _ span: UInt32) -> Double {
      Double(start + (seed >> shift) % span) / 100
    }
    return [
      Ring(x: fraction(0, 4, 34), y: fraction(6, 6, 88), spacing: fraction(24, 5, 3)),
      Ring(x: fraction(12, 62, 34), y: fraction(18, 6, 88), spacing: fraction(27, 8, 4)),
    ]
  }

  /// Rendered sRGB tones from Design's cloth table (index: lightness shift `[-0.035, 0, +0.035]`, then hue shift `[-10, 0, +10]`).
  /// Index 4 (`dl = 0, dh = 0`) is the base `--cloth-<section>` token from `apps/site/src/styles/tokens.css`.
  public static let tones: [String: (light: [UInt32], dark: [UInt32])] = [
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
