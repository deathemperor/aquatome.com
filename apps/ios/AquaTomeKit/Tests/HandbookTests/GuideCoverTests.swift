import Foundation
import Testing
@testable import Handbook

private func repoRoot() -> URL {
  var root = URL(fileURLWithPath: #filePath)
  for _ in 0..<6 { root.deleteLastPathComponent() }
  return root
}

@Test func guideCoverAssetsMatchSiteIcons() throws {
  let root = repoRoot()
  for section in GuideCoverCloth.sections {
    let siteSVG = root.appendingPathComponent("apps/site/public/icons/kind-\(section).svg")
    let iosDir = root.appendingPathComponent("apps/ios/AquaTome/Assets.xcassets/kind-\(section).imageset")
    let iosSVG = iosDir.appendingPathComponent("kind-\(section).svg")
    let contents = iosDir.appendingPathComponent("Contents.json")
    #expect(FileManager.default.fileExists(atPath: iosSVG.path), "missing iOS asset kind-\(section).svg")
    #expect(FileManager.default.fileExists(atPath: contents.path), "missing Contents.json for kind-\(section)")
    let expected = try String(contentsOf: siteSVG, encoding: .utf8).trimmingCharacters(in: .whitespacesAndNewlines)
    let actual = try String(contentsOf: iosSVG, encoding: .utf8).trimmingCharacters(in: .whitespacesAndNewlines)
    #expect(actual == expected, "kind-\(section).svg drifted from site icon")
  }
}

@Test func guideCoverBaseTonesMatchSiteTokens() throws {
  let css = try String(contentsOf: repoRoot().appendingPathComponent("apps/site/src/styles/tokens.css"), encoding: .utf8)
  let darkStart = try #require(css.range(of: ":root[data-theme=\"dark\"]")).lowerBound
  let lightPart = String(css[..<darkStart])
  let darkPart = String(css[darkStart...])

  func tokenHex(_ section: String, in text: String) throws -> UInt32 {
    let regex = try Regex("--cloth-\(section):\\s*#([0-9a-fA-F]{6})")
    let match = try #require(text.firstMatch(of: regex), "missing --cloth-\(section)")
    return try #require(UInt32(match.output[1].substring ?? "", radix: 16))
  }

  for section in GuideCoverCloth.sections {
    let palette = try #require(GuideCoverCloth.tones[section])
    #expect(palette.light.count == 9 && palette.dark.count == 9)
    #expect(palette.light[4] == (try tokenHex(section, in: lightPart)), "light base tone for \(section)")
    #expect(palette.dark[4] == (try tokenHex(section, in: darkPart)), "dark base tone for \(section)")
  }
}

@Test func guideCoverSeedMatchesSiteCoverStyle() throws {
  let item = HandbookIndex.Item(kind: .guide, name: "Nuôi cá neon trong bể nhỏ", path: "/vi/huong-dan/nuoi-ca-neon/", section: "care")
  let cloth = try #require(GuideCoverCloth(item))
  // FNV-1a 32-bit of "nuoi-ca-neon": matches apps/site/src/lib/cover-style.ts (`0x43cd46ba`).
  #expect(cloth.seed == 0x43cd46ba)
  #expect(cloth.toneIndex == 2)
  #expect(cloth.toneHex(dark: false) == 0x13505b)
  #expect(cloth.toneHex(dark: true) == 0x0f3844)
  #expect(cloth.assetName == "kind-care")
  #expect(cloth.rings == [
    .init(x: 0.22, y: 0.56, spacing: 0.06),
    .init(x: 0.66, y: 0.33, spacing: 0.08),
  ])
}

@Test func guideCoverReturnsNilForNonGuidesOrUnknownSection() {
  let fish = HandbookIndex.Item(kind: .fish, name: "Cá neon", path: "/vi/ca/ca-neon/")
  let unknown = HandbookIndex.Item(kind: .guide, name: "Khác", path: "/vi/huong-dan/x/", section: "unknown")
  let noSection = HandbookIndex.Item(kind: .guide, name: "Không mục", path: "/vi/huong-dan/x/")
  let emptyPath = HandbookIndex.Item(kind: .guide, name: "Trống", path: "/", section: "setup")
  let sectionRoot = HandbookIndex.Item(kind: .guide, name: "Hướng dẫn", path: "/huong-dan/", section: "setup")
  #expect(GuideCoverCloth(fish) == nil)
  #expect(GuideCoverCloth(unknown) == nil)
  #expect(GuideCoverCloth(noSection) == nil)
  #expect(GuideCoverCloth(emptyPath) == nil)
  #expect(GuideCoverCloth(sectionRoot) == nil)
}

@Test func guideCoverContrastHoldsAcrossAllTones() {
  func lin(_ c: Double) -> Double { c <= 0.04045 ? c / 12.92 : pow((c + 0.055) / 1.055, 2.4) }
  func lum(_ r: Double, _ g: Double, _ b: Double) -> Double { 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b) }
  func contrast(_ l1: Double, _ l2: Double) -> Double { (max(l1, l2) + 0.05) / (min(l1, l2) + 0.05) }

  for (section, palette) in GuideCoverCloth.tones {
    for hex in palette.light {
      // Worst case on Hôm nay card in light mode: two crossing rings (0.11 each of #f3eee3) under 0.18 black scrim.
      let a = 1 - (1 - 0.11) * (1 - 0.11)
      let r = (Double((hex >> 16) & 0xff) / 255 * (1 - a) + Double(0xf3) / 255 * a) * 0.82
      let g = (Double((hex >> 8) & 0xff) / 255 * (1 - a) + Double(0xee) / 255 * a) * 0.82
      let b = (Double(hex & 0xff) / 255 * (1 - a) + Double(0xe3) / 255 * a) * 0.82
      #expect(contrast(1.0, lum(r, g, b)) >= 4.5, "light contrast below 4.5 for \(section) \(String(hex, radix: 16))")
    }
    for hex in palette.dark {
      let a = 1 - (1 - 0.075) * (1 - 0.075)
      let r = Double((hex >> 16) & 0xff) / 255 * (1 - a) + Double(0xe6) / 255 * a
      let g = Double((hex >> 8) & 0xff) / 255 * (1 - a) + Double(0xef) / 255 * a
      let b = Double(hex & 0xff) / 255 * (1 - a) + Double(0xec) / 255 * a
      let bg = lum(r, g, b)
      let fg = lum(r * 0.2 + 0.8, g * 0.2 + 0.8, b * 0.2 + 0.8)
      #expect(contrast(fg, bg) >= 4.5, "dark eyebrow contrast below 4.5 for \(section) \(String(hex, radix: 16))")
    }
  }
}
