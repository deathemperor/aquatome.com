import Foundation
import Testing
@testable import Handbook

/// The fish pages that aren't fish (the owner's report of 15 Nov: the fiddler crab's page said "Hỏi về cá này"), by the
/// orders and groups the live Vietnamese index gave them that day.
private func page(_ name: String, group: String? = nil, tax: [String]?) -> HandbookIndex.Item {
  .init(kind: .fish, contentId: name, name: name, path: "/vi/ca/\(name)/", group: group, tax: tax)
}

@Test func aCrabAShrimpASnailAFrogANewtOrACoralIsntAFish() {
  #expect(!page("cua-dong-ho", group: "other", tax: ["Decapoda", "Ocypodidae", "Austruca"]).isFish)
  #expect(!page("ech-mong-vuot-lun", group: "other", tax: ["Anura", "Pipidae", "Hymenochirus"]).isFish)
  #expect(!page("sa-giong", group: "other", tax: ["Caudata", "Salamandridae", "Tylototriton"]).isFish)
  #expect(!page("san-ho-duncan", group: "other", tax: ["Scleractinia", "Dendrophylliidae", "Duncanopsammia"]).isFish)
  #expect(!page("oc-nerite", group: "snails", tax: ["Cycloneritida", "Neritidae", "Neritina"]).isFish)
  #expect(!page("dia-chau-a", group: "other", tax: ["Euhirudinea", "Hirudinidae", "Hirudinaria"]).isFish)
  // The shrimp and snail groups, whatever their order says, or with none (a bred form).
  #expect(!page("tep-blue-dream", group: "shrimp", tax: nil).isFish)
  #expect(!page("oc-tai", group: "snails", tax: nil).isFish)
}

@Test func aFishIsAFish() {
  #expect(page("ca-neon", group: "tetras", tax: ["Characiformes", "Characidae", "Paracheirodon"]).isFish)
  #expect(page("ca-dia", group: "cichlids", tax: ["Cichliformes", "Cichlidae", "Symphysodon"]).isFish)
  #expect(page("ca-duoi", group: "other", tax: ["Myliobatiformes", "Potamotrygonidae", "Potamotrygon"]).isFish)
  // A bred form, with no order of its own: its group's, a fish's.
  #expect(page("ca-la-han", group: "cichlids", tax: nil).isFish && page("ca-koi", group: "other", tax: nil).isFish)
  // A plant or a guide is no fish either.
  #expect(!HandbookIndex.Item(kind: .plant, name: "Rotala đỏ", path: "/vi/cay/rotala-do/").isFish)
}

@Test func nonFishSizeWordingMatchesCareNeedsVectors() throws {
  var repoRoot = URL(fileURLWithPath: #filePath)
  for _ in 0..<6 { repoRoot.deleteLastPathComponent() }
  let vectorsURL = repoRoot.appendingPathComponent("protocols/care-needs-vectors.json")
  let catalogURL = repoRoot.appendingPathComponent("apps/ios/AquaTome/Localizable.xcstrings")
  let vectors = try #require(try JSONSerialization.jsonObject(with: Data(contentsOf: vectorsURL)) as? [String: Any])
  let words = try #require(vectors["words"] as? [String: [String: Any]])
  let catalog = try #require(try JSONSerialization.jsonObject(with: Data(contentsOf: catalogURL)) as? [String: Any])
  let strings = try #require(catalog["strings"] as? [String: Any])
  let viKey = try #require(words["vi"]?["sizeOther"] as? String).replacingOccurrences(of: "{cm}", with: "%@")
  #expect(viKey == "con dài %@")
  let entry = try #require(strings[viKey] as? [String: Any], "missing \(viKey) in Localizable.xcstrings")
  let localizations = try #require(entry["localizations"] as? [String: [String: Any]])
  for lang in ["id", "ms", "th"] {
    let expected = try #require(words[lang]?["sizeOther"] as? String).replacingOccurrences(of: "{cm}", with: "%@")
    let unit = try #require(localizations[lang]?["stringUnit"] as? [String: Any])
    #expect(unit["state"] as? String == "translated")
    #expect(unit["value"] as? String == expected)
  }
}

@Test func nonFishSpeciesSizeFormatting() {
  let vi = Locale(identifier: "vi")
  #expect(page("cua-dong-ho", group: "other", tax: ["Decapoda", "Ocypodidae", "Austruca"]).usesNonFishSizeWording)
  #expect(page("tep-blue-dream", group: "shrimp", tax: nil).usesNonFishSizeWording)
  #expect(page("oc-nerite", group: "snails", tax: ["Cycloneritida", "Neritidae", "Neritina"]).usesNonFishSizeWording)
  #expect(!page("ca-neon", group: "tetras", tax: ["Characiformes", "Characidae", "Paracheirodon"]).usesNonFishSizeWording)
  #expect(!page("ca-la-han", group: "cichlids", tax: nil).usesNonFishSizeWording)
  #expect(!HandbookIndex.Item(kind: .plant, name: "Rotala đỏ", path: "/vi/cay/rotala-do/").usesNonFishSizeWording)
  #expect(!HandbookIndex.Item(kind: .guide, name: "Nuôi cá neon", path: "/vi/huong-dan/nuoi-ca-neon/").usesNonFishSizeWording)

  #expect(HandbookIndex.Facts.size(3, vi, nonFish: true) { "con dài \($0)" } == "con dài 3 cm")
  #expect(HandbookIndex.Facts.size(3.5, vi, nonFish: true) { "con dài \($0)" } == "con dài 3,5 cm")
  #expect(HandbookIndex.Facts.size(4, vi, nonFish: false) { "con dài \($0)" } == "4 cm")
}
