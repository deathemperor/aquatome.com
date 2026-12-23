import Foundation

extension PageDoc {
  /// A glossary term's page in its parts (packages/schema/src/app-page.ts `Term`), as its web page draws them, each part
  /// at the web page's address: the app draws the page from it, not from `blocks`, which are the same page for the apps
  /// before it (the Design Lead's drawing, docs/design/glossary.md). Read leniently: a part this app can't read is left
  /// out; without its English line or its text the whole is none, and the page is drawn from its blocks.
  public struct Term: Sendable {
    /// A photo with the words its page prints under it; its credit is the image's.
    public struct Pictured: Sendable {
      public let img: Image
      public let caption: String?
    }

    /// A link that is a row of its own (its material's page, the guide that treats it), or a part to jump to (`#id`).
    public struct Link: Sendable {
      public let text: String
      public let href: String
    }

    /// One kind of the thing (its card and, opened, its whole text): `line`, what it looks like in a sentence; `photo`,
    /// the closest photo of it.
    public struct Kind: Sendable {
      public let id: String
      public let name: String
      public let aka: String?
      public let line: String
      public let text: [Block]
      public let photo: Pictured?
    }

    /// Its kinds: their heading (`id`, its address) and how many, as the page says it ("5 loại"), the text over them,
    /// those with a photo first.
    public struct Kinds: Sendable {
      public let id: String
      public let title: String
      public let count: String
      public let intro: [Block]
      public let items: [Kind]

      /// The kinds either side of the one at `i` of `n`, round from the last to the first; of two, the other alone, on
      /// its own side.
      public static func beside(_ i: Int, of n: Int) -> (before: Int?, after: Int?) {
        (n > 2 || i > 0 ? (i + n - 1) % n : nil, n > 2 || i < n - 1 ? (i + 1) % n : nil)
      }
    }

    /// A term to see next, with its meaning's first sentence.
    public struct Related: Sendable {
      public let path: String
      public let name: String
      public let line: String?
    }

    /// The pages that use it, by kind, each kind's count in its title, each row with the picture the page shows by it;
    /// `more`, the search for the rest.
    public struct Used: Sendable {
      public let id: String
      public let title: String
      public let groups: [(title: String, items: [Card])]
      public let more: Link?
    }

    /// Its sources: the first `shown` in view, the rest folded under `more` ("Xem cả 8 nguồn").
    public struct Refs: Sendable {
      public let id: String
      public let title: String
      public let items: [(title: String, url: String)]
      public let shown: Int
      public let more: String?
    }

    /// Its other names ("Tên khác: …").
    public let aka: String?
    /// Its English name, with its Latin or chemical one ("Tiếng Anh: …").
    public let en: [Run]
    /// Its own photo first, then its others.
    public let photos: [Pictured]
    public let definition: [Run]
    /// Its material's page, the guide that treats it.
    public let links: [Link]
    /// Its parts to jump to, its kinds first; none for a term of fewer than two.
    public let jumps: [Link]
    public let kinds: Kinds?
    /// The rest of its text, each heading with its address.
    public let body: [Block]
    public let related: (id: String, title: String, items: [Related])?
    public let used: Used?
    public let refs: Refs?

    init?(json v: Any?) {
      guard let o = v as? [String: Any], let en = Run.list(o["en"]), let body = o["body"] as? [Any] else { return nil }
      self.en = en
      self.body = body.map(Block.read)
      aka = o["aka"] as? String
      photos = Self.list(o["photos"], Pictured.init(json:))
      definition = Run.list(o["definition"]) ?? []
      links = Self.list(o["links"], Link.init(json:))
      jumps = Self.list(o["jumps"], Link.init(json:))
      kinds = Kinds(json: o["kinds"])
      if let r = o["related"] as? [String: Any], let id = r["id"] as? String, let title = r["title"] as? String {
        related = (id, title, Self.list(r["items"]) { i -> Related? in
          guard let i = i as? [String: Any], let path = i["path"] as? String, let name = i["name"] as? String else { return nil }
          return Related(path: path, name: name, line: i["line"] as? String)
        })
      } else {
        related = nil
      }
      used = Used(json: o["used"])
      refs = Refs(json: o["refs"])
    }

    /// The list's elements this app can read, the others left out.
    static func list<T>(_ v: Any?, _ f: (Any) -> T?) -> [T] { (v as? [Any])?.compactMap(f) ?? [] }

    /// Every picture it shows: its photos, its kinds' and the rows' of the pages that use it.
    public var pictures: [String] {
      photos.map(\.img.src) + (kinds?.items.compactMap { $0.photo?.img.src } ?? [])
        + (used?.groups.flatMap { $0.items.compactMap { $0.img.map { $0.thumb ?? $0.src } } } ?? [])
    }
  }
}

extension PageDoc.Term.Pictured {
  init?(json v: Any) {
    guard let o = v as? [String: Any], let img = PageDoc.Image(json: o["img"]) else { return nil }
    self.img = img
    caption = o["caption"] as? String
  }
}

extension PageDoc.Term.Link {
  init?(json v: Any) {
    guard let o = v as? [String: Any], let text = o["text"] as? String, let href = o["href"] as? String else { return nil }
    self.text = text; self.href = href
  }
}

extension PageDoc.Term.Kinds {
  init?(json v: Any?) {
    guard let o = v as? [String: Any], let id = o["id"] as? String, let title = o["title"] as? String, let count = o["count"] as? String else { return nil }
    self.id = id; self.title = title; self.count = count
    intro = ((o["intro"] as? [Any]) ?? []).map(PageDoc.Block.read)
    items = PageDoc.Term.list(o["items"]) { k -> PageDoc.Term.Kind? in
      guard let k = k as? [String: Any], let id = k["id"] as? String, let name = k["name"] as? String, let line = k["line"] as? String else { return nil }
      return PageDoc.Term.Kind(id: id, name: name, aka: k["aka"] as? String, line: line, text: ((k["text"] as? [Any]) ?? []).map(PageDoc.Block.read),
                               photo: k["photo"].flatMap(PageDoc.Term.Pictured.init(json:)))
    }
    if items.isEmpty { return nil }
  }
}

extension PageDoc.Term.Used {
  init?(json v: Any?) {
    guard let o = v as? [String: Any], let id = o["id"] as? String, let title = o["title"] as? String else { return nil }
    self.id = id; self.title = title
    groups = PageDoc.Term.list(o["groups"]) { g -> (title: String, items: [PageDoc.Card])? in
      guard let g = g as? [String: Any], let title = g["title"] as? String else { return nil }
      return (title, PageDoc.Term.list(g["items"], PageDoc.Card.init(json:)))
    }
    more = o["more"].flatMap(PageDoc.Term.Link.init(json:))
    if groups.isEmpty { return nil }
  }
}

extension PageDoc.Term.Refs {
  init?(json v: Any?) {
    guard let o = v as? [String: Any], let id = o["id"] as? String, let title = o["title"] as? String else { return nil }
    self.id = id; self.title = title
    items = PageDoc.Term.list(o["items"]) { i -> (title: String, url: String)? in
      guard let i = i as? [String: Any], let t = i["title"] as? String, let u = i["url"] as? String else { return nil }
      return (t, u)
    }
    shown = max(o["shown"] as? Int ?? items.count, 1)
    more = o["more"] as? String
    if items.isEmpty { return nil }
  }
}
