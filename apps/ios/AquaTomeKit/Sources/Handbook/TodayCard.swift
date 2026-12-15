import Foundation

/// A short editorial card carried on `home.days[].card` (`packages/schema/src/cards.ts`, `apps/site/src/lib/curation.ts`
/// `AppCard`): trivia, a newly described species, a trend, an event, or a product. Shown in Hôm nay's planned slot 3 and
/// opened as a full-screen post (`docs/design/today-cards.md`).
public struct TodayCard: Codable, Sendable, Hashable, Identifiable {
  public enum Kind: String, Codable, Sendable, Hashable, CaseIterable {
    case trivia
    case newSpecies = "new-species"
    case trend
    case event
    case product

    public var theme: Theme {
      switch self {
      case .trivia: Theme(top: .hex(0x263829), bottom: .hex(0x172419), symbol: "lightbulb.fill")
      case .newSpecies: Theme(top: .hex(0x1d4d44), bottom: .hex(0x12322c), symbol: "sparkles")
      case .trend: Theme(top: .hex(0x3d2e4c), bottom: .hex(0x261b30), symbol: "chart.line.uptrend.xyaxis")
      case .event: Theme(top: .hex(0x243b5e), bottom: .hex(0x172740), symbol: "calendar")
      case .product: Theme(top: .hex(0x5a3c24), bottom: .hex(0x3a2515), symbol: "wrench.and.screwdriver.fill")
      }
    }
  }

  public struct RGB: Sendable, Hashable {
    public let r: Double
    public let g: Double
    public let b: Double
    public init(r: Double, g: Double, b: Double) { self.r = r; self.g = g; self.b = b }
    static func hex(_ v: UInt32) -> RGB {
      RGB(r: Double((v >> 16) & 0xff) / 255, g: Double((v >> 8) & 0xff) / 255, b: Double(v & 0xff) / 255)
    }
  }

  public struct Theme: Sendable, Hashable {
    public let top: RGB
    public let bottom: RGB
    public let symbol: String
  }

  public struct Source: Codable, Sendable, Hashable, Identifiable {
    public let title: String
    public let publisher: String
    public let date: String
    public let url: String
    public var id: String { url + "|" + title }

    public init(title: String, publisher: String, date: String, url: String) {
      self.title = title; self.publisher = publisher; self.date = date; self.url = url
    }
  }

  public struct Photo: Codable, Sendable, Hashable {
    public let url: String
    public let width: Double
    public let height: Double
    public let licence: String
    public let author: String
    public let authorUrl: String?
    public let sourceUrl: String

    public init(url: String, width: Double, height: Double, licence: String, author: String, authorUrl: String? = nil, sourceUrl: String) {
      self.url = url; self.width = width; self.height = height; self.licence = licence
      self.author = author; self.authorUrl = authorUrl; self.sourceUrl = sourceUrl
    }

    public var aspectRatio: Double { height > 0 && width > 0 ? width / height : 4.0 / 3.0 }
    /// Feed card photo aspect ratio: natural ratio clamped between `4:3` and `16:10` (never cropped to `16:9`).
    public var clampedFeedAspect: Double { min(max(aspectRatio, 4.0 / 3.0), 16.0 / 10.0) }
    /// Licence label safe for display: suppresses `"dùng với sự cho phép"` per governance Photos / Credits rules.
    public var openLicence: String { licence == "dùng với sự cho phép" ? "" : licence }
    public var isUnsplash: Bool { licence.lowercased().contains("unsplash") }

    /// Friendly publisher name derived from `sourceUrl` (Wikimedia Commons, Flickr, Unsplash, etc.).
    public func sourceHostName() -> String {
      guard let host = URL(string: sourceUrl)?.host?.lowercased() else { return sourceUrl }
      let bare = host.hasPrefix("www.") ? String(host.dropFirst(4)) : host
      if bare == "commons.wikimedia.org" || bare.hasSuffix(".wikimedia.org") { return "Wikimedia Commons" }
      if bare == "flickr.com" || bare == "flic.kr" || bare.hasSuffix(".flickr.com") { return "Flickr" }
      if bare == "unsplash.com" || bare.hasSuffix(".unsplash.com") { return "Unsplash" }
      if bare == "inaturalist.org" || bare.hasSuffix(".inaturalist.org") { return "iNaturalist" }
      if bare == "gbif.org" || bare.hasSuffix(".gbif.org") { return "GBIF" }
      return bare
    }
  }

  public struct Event: Codable, Sendable, Hashable {
    public let start: String
    public let end: String
    public let place: String
    public let country: String
    public let organiser: String

    public init(start: String, end: String, place: String, country: String, organiser: String) {
      self.start = start; self.end = end; self.place = place; self.country = country; self.organiser = organiser
    }

    /// Formats ISO dates `start`..`end` as `"18–20/12/2026"`, `"18/12/2026"`, `"28/11–02/12/2026"`, or `"30/12/2026–02/01/2027"`.
    public func dateRangeText() -> String {
      guard let s = TodayCard.isoDay(start), let e = TodayCard.isoDay(end) else {
        return start == end ? start : "\(start)–\(end)"
      }
      if s.y == e.y && s.m == e.m && s.d == e.d { return String(format: "%02d/%02d/%04d", s.d, s.m, s.y) }
      if s.y == e.y && s.m == e.m { return String(format: "%02d–%02d/%02d/%04d", s.d, e.d, s.m, s.y) }
      if s.y == e.y { return String(format: "%02d/%02d–%02d/%02d/%04d", s.d, s.m, e.d, e.m, s.y) }
      return String(format: "%02d/%02d/%04d–%02d/%02d/%04d", s.d, s.m, s.y, e.d, e.m, e.y)
    }

    /// Concise city/locality suffix from `place` (last comma-separated segment when present).
    public func cityLabel() -> String {
      let parts = place.split(separator: ",").map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }.filter { !$0.isEmpty }
      return parts.last ?? place
    }

    /// Feed card event pill text: `"18–20/12/2026 · Kuala Lumpur"`.
    public func pillText() -> String { "\(dateRangeText()) · \(cityLabel())" }

    /// Full venue location with ISO country code suffix (`"Pavilion Bukit Jalil, Kuala Lumpur (MY)"`).
    public var placeWithCountry: String {
      let tag = "(\(country))"
      return country.isEmpty || place.contains(tag) ? place : "\(place) \(tag)"
    }
  }

  public struct InlineSpan: Sendable, Hashable {
    public let text: String
    public let italic: Bool
    public let bold: Bool
    public let href: String?
    public init(text: String, italic: Bool = false, bold: Bool = false, href: String? = nil) {
      self.text = text; self.italic = italic; self.bold = bold; self.href = href
    }
  }

  public struct BodyParagraph: Sendable, Hashable {
    public let spans: [InlineSpan]
    public var plainText: String { spans.map(\.text).joined() }
    public init(spans: [InlineSpan]) { self.spans = spans }
  }

  public let id: String
  public let type: Kind
  public let eyebrow: String
  public let title: String
  public let body: String
  public let sources: [Source]
  public let about: [String]
  public let photo: Photo?
  public let event: Event?

  public init(id: String, type: Kind, eyebrow: String, title: String, body: String, sources: [Source],
              about: [String] = [], photo: Photo? = nil, event: Event? = nil) {
    self.id = id; self.type = type; self.eyebrow = eyebrow; self.title = title; self.body = body
    self.sources = sources; self.about = about; self.photo = photo; self.event = event
  }

  enum CodingKeys: String, CodingKey { case id, type, eyebrow, title, body, sources, about, photo, event }

  public init(from decoder: any Decoder) throws {
    let c = try decoder.container(keyedBy: CodingKeys.self)
    id = try c.decode(String.self, forKey: .id)
    type = try c.decode(Kind.self, forKey: .type)
    eyebrow = try c.decode(String.self, forKey: .eyebrow)
    title = try c.decode(String.self, forKey: .title)
    body = try c.decode(String.self, forKey: .body)
    guard !id.isEmpty, !eyebrow.isEmpty, !title.isEmpty, !body.isEmpty else {
      throw DecodingError.dataCorruptedError(forKey: .id, in: c, debugDescription: "empty card field")
    }
    sources = ((try? c.decodeIfPresent([HandbookIndex.Lenient<Source>].self, forKey: .sources)) ?? nil)?.compactMap(\.value) ?? []
    about = ((try? c.decodeIfPresent([String].self, forKey: .about)) ?? nil) ?? []
    photo = (try? c.decodeIfPresent(Photo.self, forKey: .photo)) ?? nil
    event = (try? c.decodeIfPresent(Event.self, forKey: .event)) ?? nil
  }

  /// Formats a source date (`"2024-06"` -> `"06/2024"`, `"2025-07-23"` -> `"23/07/2025"`, `"2026"` -> `"2026"`).
  public static func formatSourceDate(_ raw: String) -> String {
    let p = raw.split(separator: "-")
    if p.count == 3, let y = Int(p[0]), let m = Int(p[1]), let d = Int(p[2]) {
      return String(format: "%02d/%02d/%04d", d, m, y)
    }
    if p.count == 2, let y = Int(p[0]), let m = Int(p[1]) {
      return String(format: "%02d/%04d", m, y)
    }
    return raw
  }

  /// Parsed HTML body paragraphs supporting `<p>`, `<br>`, `<em>`/`<i>`, `<strong>`/`<b>`, safe `<a href>`, and entities.
  public var paragraphs: [BodyParagraph] { Self.parseHTML(body) }

  /// Opening sentence of the card's body in plain text for the optional 1–2 line lead excerpt on photographed feed cards.
  /// Skips periods inside genus initials (`K. minor`), taxonomic/common abbreviations (`sp.`, `spp.`, `cf.`, `var.`, `al.`,
  /// `dkk.`, `tp.`, `dr.`), and decimal/lowercase continuations.
  public var leadExcerpt: String? {
    guard let first = paragraphs.first?.plainText
      .replacingOccurrences(of: #"\s+"#, with: " ", options: .regularExpression)
      .trimmingCharacters(in: .whitespacesAndNewlines),
      !first.isEmpty else { return nil }
    let abbrevs: Set<String> = ["sp", "spp", "cf", "var", "al", "dkk", "dr", "tp", "mr", "ms", "st", "vs", "etc"]
    var i = first.startIndex
    var chars = 0
    while i < first.endIndex {
      let ch = first[i]
      let next = first.index(after: i)
      chars += 1
      if (ch == "." || ch == "!" || ch == "?"), chars >= 25, next == first.endIndex || first[next].isWhitespace {
        if ch == "." {
          // Word immediately before the period.
          var wStart = i
          while wStart > first.startIndex {
            let prev = first.index(before: wStart)
            if first[prev].isLetter { wStart = prev } else { break }
          }
          let word = String(first[wStart..<i])
          let isInitial = word.count == 1 && word.first?.isUppercase == true
          let isAbbrev = abbrevs.contains(word.lowercased())
          // Next non-whitespace character after the period: a lowercase start (`K. minor`) continues the sentence.
          var after = next
          while after < first.endIndex && first[after].isWhitespace { after = first.index(after: after) }
          let nextIsLower = after < first.endIndex && first[after].isLowercase
          if isInitial || isAbbrev || nextIsLower {
            i = next
            continue
          }
        }
        return String(first[..<next]).trimmingCharacters(in: .whitespacesAndNewlines)
      }
      i = next
    }
    return first
  }

  private static func isoDay(_ raw: String) -> (y: Int, m: Int, d: Int)? {
    let p = raw.split(separator: "-")
    guard p.count == 3, let y = Int(p[0]), let m = Int(p[1]), let d = Int(p[2]), (1...12).contains(m), (1...31).contains(d) else { return nil }
    return (y, m, d)
  }

  private static func safeHref(_ raw: String?) -> String? {
    guard let raw = raw?.trimmingCharacters(in: .whitespacesAndNewlines), !raw.isEmpty else { return nil }
    if raw.hasPrefix("/") && !raw.hasPrefix("//") { return raw }
    guard let u = URL(string: raw), let scheme = u.scheme?.lowercased(), scheme == "http" || scheme == "https" else { return nil }
    return raw
  }

  /// Minimal HTML inline parser for `CardTextSchema.body` (`<p>`, `<br>`, `<em>`/`<i>`, `<strong>`/`<b>`, `<a href>`).
  static func parseHTML(_ html: String) -> [BodyParagraph] {
    var result: [BodyParagraph] = []
    var current: [InlineSpan] = []
    var italicDepth = 0
    var boldDepth = 0
    var hrefStack: [String?] = []

    func flushParagraph() {
      // Trim leading/trailing whitespace on the paragraph's edges.
      var spans = current
      while let first = spans.first {
        let t = first.text.replacingOccurrences(of: #"^\s+"#, with: "", options: .regularExpression)
        if t.isEmpty { spans.removeFirst() } else {
          spans[0] = InlineSpan(text: t, italic: first.italic, bold: first.bold, href: first.href)
          break
        }
      }
      while let last = spans.last {
        let t = last.text.replacingOccurrences(of: #"\s+$"#, with: "", options: .regularExpression)
        if t.isEmpty { spans.removeLast() } else {
          spans[spans.count - 1] = InlineSpan(text: t, italic: last.italic, bold: last.bold, href: last.href)
          break
        }
      }
      if !spans.isEmpty { result.append(BodyParagraph(spans: spans)) }
      current = []
    }

    func appendText(_ raw: String) {
      let decoded = decodeEntities(raw)
      guard !decoded.isEmpty else { return }
      var collapsed = decoded.replacingOccurrences(of: #"[ \t\r\n]+"#, with: " ", options: .regularExpression)
      // Drop leading space right after a hard <br> newline.
      if let last = current.last, last.text.hasSuffix("\n") {
        collapsed = collapsed.replacingOccurrences(of: #"^ +"#, with: "", options: .regularExpression)
      }
      guard !collapsed.isEmpty else { return }
      let italic = italicDepth > 0
      let bold = boldDepth > 0
      let href = hrefStack.last ?? nil
      if let last = current.last, last.italic == italic, last.bold == bold, last.href == href {
        current[current.count - 1] = InlineSpan(text: last.text + collapsed, italic: italic, bold: bold, href: href)
      } else {
        current.append(InlineSpan(text: collapsed, italic: italic, bold: bold, href: href))
      }
    }

    func appendLineBreak() {
      if let last = current.last {
        let trimmed = last.text.replacingOccurrences(of: #" +$"#, with: "", options: .regularExpression)
        current[current.count - 1] = InlineSpan(text: trimmed + "\n", italic: last.italic, bold: last.bold, href: last.href)
      }
    }

    var idx = html.startIndex
    while idx < html.endIndex {
      if let lt = html[idx...].firstIndex(of: "<") {
        if lt > idx { appendText(String(html[idx..<lt])) }
        guard let gt = html[lt...].firstIndex(of: ">") else {
          appendText(String(html[lt...]))
          break
        }
        let inner = String(html[html.index(after: lt)..<gt]).trimmingCharacters(in: .whitespacesAndNewlines)
        let closing = inner.hasPrefix("/")
        let bodyTag = closing ? String(inner.dropFirst()).trimmingCharacters(in: .whitespacesAndNewlines) : inner
        let name = bodyTag.split(whereSeparator: { $0.isWhitespace || $0 == "/" }).first?.lowercased() ?? ""
        switch name {
        case "p":
          flushParagraph()
        case "br":
          appendLineBreak()
        case "em", "i":
          italicDepth = max(0, italicDepth + (closing ? -1 : 1))
        case "strong", "b":
          boldDepth = max(0, boldDepth + (closing ? -1 : 1))
        case "a":
          if closing {
            if !hrefStack.isEmpty { hrefStack.removeLast() }
          } else {
            hrefStack.append(safeHref(extractHref(bodyTag)))
          }
        default:
          break
        }
        idx = html.index(after: gt)
      } else {
        appendText(String(html[idx...]))
        break
      }
    }
    flushParagraph()
    return result
  }

  private static func extractHref(_ tag: String) -> String? {
    guard let range = tag.range(of: #"(?:^|\s)href\s*=\s*("([^"]*)"|'([^']*)')"#, options: [.regularExpression, .caseInsensitive]) else { return nil }
    let match = String(tag[range])
    guard let eq = match.firstIndex(of: "=") else { return nil }
    let val = match[match.index(after: eq)...].trimmingCharacters(in: .whitespacesAndNewlines)
    guard val.count >= 2 else { return nil }
    return decodeEntities(String(val.dropFirst().dropLast()))
  }

  private static func decodeEntities(_ s: String) -> String {
    guard s.contains("&") else { return s }
    let named: [(String, String)] = [
      ("&amp;", "&"), ("&lt;", "<"), ("&gt;", ">"), ("&quot;", "\""), ("&#39;", "'"),
      ("&apos;", "'"), ("&nbsp;", "\u{00A0}"), ("&ndash;", "–"), ("&mdash;", "—"),
      ("&ldquo;", "“"), ("&rdquo;", "”"), ("&lsquo;", "‘"), ("&rsquo;", "’"), ("&hellip;", "…"),
      ("&deg;", "°"), ("&times;", "×"), ("&plusmn;", "±"), ("&micro;", "µ"),
    ]
    var out = ""
    var i = s.startIndex
    while i < s.endIndex {
      if s[i] == "&", let semi = s[i...].firstIndex(of: ";"), s.distance(from: i, to: semi) <= 12 {
        let token = String(s[i...semi])
        if let hit = named.first(where: { $0.0 == token }) {
          out.append(hit.1)
          i = s.index(after: semi)
          continue
        }
        if token.hasPrefix("&#x") || token.hasPrefix("&#X") {
          let hex = String(token.dropFirst(3).dropLast())
          if let code = UInt32(hex, radix: 16), let scalar = UnicodeScalar(code) {
            out.append(Character(scalar))
            i = s.index(after: semi)
            continue
          }
        } else if token.hasPrefix("&#") {
          let dec = String(token.dropFirst(2).dropLast())
          if let code = UInt32(dec, radix: 10), let scalar = UnicodeScalar(code) {
            out.append(Character(scalar))
            i = s.index(after: semi)
            continue
          }
        }
      }
      out.append(s[i])
      i = s.index(after: i)
    }
    return out
  }
}
