import Foundation

/// A guide with no picture gets a cover, as on the site (Design's board of 15 Nov, `guide-nopic`), never a grey box: its
/// kind's cloth in the guide's own tone, rings round two points its address picks, and its kind's mark. The seed is the
/// site's own (`coverStyle`, FNV-1a over the slug), so a guide's cover is the same on the phone and on the site.
public struct GuideCoverStyle: Sendable, Equatable {
  /// The guide's kind, as the site names it (its section): its cloth and its mark ("kind-<kind>").
  public let kind: String
  /// Where the rings' two centres are, in percent of the cover's width (x) and height (y).
  public let x1, y1, x2, y2: Int
  /// Each centre's spacing between rings, in percent of its distance to the cover's farthest corner.
  public let s1, s2: Int
  /// Which of the kind's nine tones: the site's lightness and hue shift (`--dl`, `--dh`), as `cloth.json` precomputes them.
  public let tone: Int

  /// The site's seven kinds of guide (`packages/schema`); an index from before sections names none: the last one's cloth.
  public static let kinds = ["setup", "care", "breeding", "disease", "aquascaping", "plantCare", "discovery"]

  /// The cover of the guide at `path` ("/vi/huong-dan/hoi-chung-be-moi/"), of the kind its `section` says.
  public init(path: String, section: String?) {
    let h = Self.seed(path.split(separator: "/").last.map(String.init) ?? "")
    let p = { (shift: UInt32, lo: Int, span: UInt32) in lo + Int((h >> shift) % span) }
    kind = section.flatMap { Self.kinds.contains($0) ? $0 : nil } ?? "discovery"
    (x1, y1, x2, y2) = (p(0, 4, 34), p(6, 6, 88), p(12, 62, 34), p(18, 6, 88))
    (s1, s2) = (p(24, 5, 3), p(27, 8, 4))
    tone = Int(h % 3) * 3 + Int((h >> 3) % 3)
  }

  /// FNV-1a, 32-bit, as the site's `coverStyle` runs it: each character's first UTF-16 unit (every slug is ASCII).
  public static func seed(_ slug: String) -> UInt32 {
    var h: UInt32 = 2_166_136_261
    for c in slug.unicodeScalars { h = (h ^ UInt32(String(c).utf16.first ?? 0)) &* 16_777_619 }
    return h
  }

  /// The cloth, "#rrggbb", in light or dark: the site's colour with its tone's shift, from Design's `cloth.json`.
  public func cloth(dark: Bool) -> String {
    let tones = Self.cloth[kind] ?? Self.cloth["discovery"]!
    return (dark ? tones.dark : tones.light)[tone]
  }

  /// Design's `guide-nopic/build/cloth.json`: 7 kinds × light, dark × 9 tones, checked against the site's oklch in Chrome.
  static let cloth: [String: (light: [String], dark: [String])] = [
    "setup": (light: ["#304d5a", "#334b5c", "#364a5e", "#395664", "#3c5566", "#405468", "#42606e", "#455f70", "#495d72"],
                 dark: ["#18303b", "#1b2f3d", "#1f2e3e", "#213944", "#243846", "#273747", "#2a424e", "#2d4150", "#304051"]),
    "care": (light: ["#115251", "#105156", "#13505b", "#1e5c5a", "#1d5b60", "#1f5a65", "#296664", "#29656a", "#2a646f"],
                dark: ["#093a3d", "#0a3941", "#0f3844", "#154346", "#16424a", "#19414e", "#1f4c4f", "#204b54", "#234a57"]),
    "breeding": (light: ["#694725", "#654921", "#604c1f", "#73512e", "#6f532b", "#6a5629", "#7d5a38", "#795d35", "#745f33"],
                    dark: ["#382714", "#362812", "#332a12", "#41301c", "#3f311b", "#3c321a", "#4b3925", "#483a24", "#453b23"]),
    "disease": (light: ["#693836", "#693a2f", "#673b28", "#73423f", "#734338", "#724531", "#7e4b48", "#7e4d41", "#7c4e3b"],
                   dark: ["#401b1a", "#401c15", "#3f1d0f", "#4a2423", "#4a251d", "#492617", "#542d2b", "#542e26", "#532f20"]),
    "aquascaping": (light: ["#4e4e1d", "#475022", "#3f5228", "#575827", "#505a2c", "#485c32", "#616231", "#5a6436", "#52663b"],
                       dark: ["#2b2c11", "#272d13", "#232e17", "#34351a", "#30361c", "#2c371f", "#3d3e22", "#393f25", "#344028"]),
    "plantCare": (light: ["#30603d", "#246146", "#17614e", "#3a6a46", "#2f6b4f", "#246c58", "#447450", "#3a7559", "#307661"],
                     dark: ["#193c25", "#113d2b", "#073d31", "#22452e", "#1b4634", "#14463a", "#2c4f37", "#25503d", "#1f5043"]),
    "discovery": (light: ["#343e63", "#3b3c62", "#413a60", "#3d476d", "#44456c", "#4a436a", "#465177", "#4d4f76", "#544c74"],
                     dark: ["#1e2642", "#242441", "#282340", "#272f4c", "#2c2d4b", "#312b4a", "#2f3855", "#353655", "#3a3453"]),
  ]
}
