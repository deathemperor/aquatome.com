import Foundation
import Testing
@testable import Handbook

// A glossary term's page in its parts (PageDoc.Term; protocols/page-vectors.json's term case, which PageTests reads back
// whole): read leniently, a part this app can't read left out and never the page.

private func termCase() throws -> [String: Any] {
  var url = URL(fileURLWithPath: #filePath)
  for _ in 0..<6 { url.deleteLastPathComponent() }
  let data = try Data(contentsOf: url.appendingPathComponent("protocols/page-vectors.json"))
  let added = (try JSONSerialization.jsonObject(with: data) as? [String: Any])?["added"] as? [[String: Any]] ?? []
  return try #require(added.lazy.compactMap { $0["doc"] as? [String: Any] }.first { $0["term"] != nil })
}

private func read(_ o: [String: Any]) throws -> PageDoc {
  try #require(PageDoc(data: JSONSerialization.data(withJSONObject: o)))
}

private func text(_ runs: [PageDoc.Run]) -> String { runs.map(\.text).joined() }

@Test func aTermsPartsAreReadAsTheSiteWritesThem() throws {
  let d = try read(termCase())
  let t = try #require(d.term)
  #expect(text(t.en).hasPrefix("Tiếng Anh: "))
  #expect(t.en.contains { $0.bold })
  // Its own photo first, then its other one, each with its words and credit.
  #expect(t.photos.count == 2)
  #expect(t.photos.allSatisfy { $0.caption != nil && $0.img.credit != nil })
  #expect(!t.definition.isEmpty)
  // Its kinds first among the parts to jump to, each part's address one the page holds.
  #expect(t.jumps.first?.href == "#" + (t.kinds?.id ?? "-"))
  let anchors = Set([t.kinds?.id, t.used?.id].compactMap { $0 } + t.body.compactMap { if case let .heading(_, id?) = $0 { id } else { nil } })
  for j in t.jumps { #expect(anchors.contains(String(j.href.dropFirst())), "\(j.href)") }
  #expect(t.kinds?.items.first?.photo != nil)
  // Offline, the page keeps the pictures it draws: its photos, its kinds' and its rows'.
  for p in t.photos { #expect(d.pictures.contains(p.img.src)) }
  for k in t.kinds?.items ?? [] { if let p = k.photo { #expect(d.pictures.contains(p.img.src)) } }
}

@Test func aTermThatDoesntReadLeavesThePageToItsBlocks() throws {
  var o = try termCase()
  var term = try #require(o["term"] as? [String: Any])
  term["en"] = 5
  o["term"] = term
  let d = try read(o)
  #expect(d.term == nil)
  #expect(!d.blocks.isEmpty)
  #expect(!d.blocks.contains { $0.t == "web" })
}

@Test func aPartOfATermThatDoesntReadIsLeftOutAlone() throws {
  var o = try termCase()
  var term = try #require(o["term"] as? [String: Any])
  // A photo with no size, a jump with no address, a kinds part with nothing in it, sources from a newer site with a
  // field this app doesn't know.
  var photos = try #require(term["photos"] as? [[String: Any]])
  photos[1]["img"] = ["src": "https://media.aquatome.com/x.webp", "w": 0, "h": 0]
  term["photos"] = photos
  var jumps = try #require(term["jumps"] as? [[String: Any]])
  jumps[0]["href"] = nil
  term["jumps"] = jumps
  term["kinds"] = ["id": "cac-loai", "title": "Các loại", "count": "0 loại", "intro": [], "items": []]
  var refs = try #require(term["refs"] as? [String: Any])
  refs["foldedAt"] = "bottom"
  term["refs"] = refs
  term["poster"] = ["kind": "new"]
  o["term"] = term
  let t = try #require(try read(o).term)
  #expect(t.photos.count == 1)
  #expect(t.jumps.count == (jumps.count - 1))
  #expect(t.kinds == nil)
  #expect(t.refs?.items.count == 2)
  #expect(t.refs?.shown == 5)
}

@Test func theKindsEitherSideGoRoundAndOfTwoTheOtherComesOnce() {
  func beside(_ i: Int, _ n: Int) -> [Int?] { let b = PageDoc.Term.Kinds.beside(i, of: n); return [b.before, b.after] }
  #expect([beside(0, 5), beside(2, 5), beside(4, 5)] == [[4, 1], [1, 3], [3, 0]])
  #expect([beside(0, 2), beside(1, 2)] == [[nil, 1], [0, nil]])
  #expect(beside(0, 1) == [nil, nil])
}
