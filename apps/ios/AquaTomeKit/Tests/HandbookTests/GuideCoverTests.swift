import Testing
@testable import Handbook

/// A guide's cover is the site's own: the same seed, centres, spacing and tone as `coverStyle` (cover-style.ts) gives for the
/// same address, so a guide reads the same on the phone and on the site. The numbers are the site's, run in node.
@Test func aGuidesCoverIsTheSitesForTheSameAddress() {
  #expect(GuideCoverStyle.seed("hoi-chung-be-moi") == 4_006_420_809)
  #expect(GuideCoverStyle.seed("nuoi-ca-neon") == 1_137_526_458)
  #expect(GuideCoverStyle.seed("") == 2_166_136_261)
  let a = GuideCoverStyle(path: "/vi/huong-dan/hoi-chung-be-moi/", section: "disease")
  #expect([a.x1, a.y1, a.x2, a.y2, a.s1, a.s2, a.tone] == [9, 35, 80, 65, 6, 9, 1])
  let b = GuideCoverStyle(path: "/huong-dan/cach-han-che-reu-hai/", section: "plantCare")
  #expect([b.x1, b.y1, b.x2, b.y2, b.s1, b.s2, b.tone] == [23, 50, 67, 45, 5, 10, 8])
  // The path's form doesn't matter: the slug is its last part.
  #expect(GuideCoverStyle(path: "/huong-dan/hoi-chung-be-moi/", section: "disease") == a)
}

@Test func aCoversClothIsItsKindsInItsTone() {
  // Tone 4 is the site's colour unshifted (--cloth-setup, --cloth-disease in tokens.css).
  let neon = GuideCoverStyle(path: "/vi/huong-dan/nuoi-ca-neon/", section: "care")
  #expect(neon.tone == 2 && neon.cloth(dark: false) == "#13505b" && neon.cloth(dark: true) == "#0f3844")
  #expect(GuideCoverStyle.cloth["setup"]?.light[4] == "#3c5566" && GuideCoverStyle.cloth["disease"]?.dark[4] == "#4a251d")
  // Disease's light cloth quieter at card size (Design, 15 Nov 07:50): #734338, no longer #7f3a2b.
  #expect(GuideCoverStyle.cloth["disease"]?.light[4] == "#734338")
  #expect(GuideCoverStyle.kinds.allSatisfy { GuideCoverStyle.cloth[$0].map { $0.light.count == 9 && $0.dark.count == 9 } == true })
  // No section (an index from before them), or one the app doesn't know: a cover all the same, never none.
  #expect(GuideCoverStyle(path: "/vi/huong-dan/x/", section: nil).kind == "discovery")
  #expect(GuideCoverStyle(path: "/vi/huong-dan/x/", section: "podcast").kind == "discovery")
}
