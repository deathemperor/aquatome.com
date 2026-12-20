import Foundation
import Testing
@testable import Handbook

@Test func plannedDayCardAndUnsplashCreditsSurviveIndexCache() throws {
  let json = Data(#"""
  {
    "version": 1,
    "lang": "vi",
    "items": [
      {"kind":"fish","id":"anabas-testudineus","name":"Cá rô đồng","sub":"Anabas testudineus","path":"/vi/ca/ca-ro-dong/"}
    ],
    "home": {
      "days": [
        {
          "date": "2026-12-14",
          "fish": "/vi/ca/ca-ro-dong/",
          "card": {
            "id": "trivia-climbing-perch-land",
            "type": "trivia",
            "eyebrow": "Chuyện ít ai biết",
            "title": "Cá rô đồng bò trên cạn bằng nắp mang",
            "body": "<p>Khi lên cạn, cá rô đồng (<em>Anabas testudineus</em>) chống hai nắp mang xuống đất làm điểm tựa. Nhóm nghiên cứu Việt &ndash; Nga đo hormone tăng sau 20 phút.</p>",
            "sources": [
              {"title": "Terrestrial locomotion", "publisher": "Journal of Experimental Biology", "date": "2024-06", "url": "https://doi.org/10.1242/jeb.247238"}
            ],
            "about": ["/vi/ca/ca-ro-dong/", "/vi/ca/khong-ton-tai/"],
            "photo": {
              "url": "https://media.aquatome.com/unsplash/perch-large.webp",
              "width": 1600,
              "height": 1200,
              "licence": "Unsplash",
              "author": "Abu Hamas",
              "authorUrl": "https://unsplash.com/@abuhamas",
              "sourceUrl": "https://unsplash.com/photos/perch"
            }
          }
        },
        {
          "date": "2026-12-15",
          "fish": "/vi/ca/ca-ro-dong/",
          "card": {
            "id": "future-unknown",
            "type": "quiz",
            "eyebrow": "Đố vui",
            "title": "Loại mới",
            "body": "<p>Chưa hỗ trợ.</p>",
            "sources": [{"title": "S", "publisher": "P", "date": "2026", "url": "https://example.com"}],
            "about": []
          }
        }
      ]
    },
    "credits": {
      "https://media.aquatome.com/unsplash/perch-large.webp": {
        "text": "Ảnh: Abu Hamas trên Unsplash",
        "licence": "Unsplash",
        "url": "https://unsplash.com/photos/perch",
        "author": "Abu Hamas",
        "authorUrl": "https://unsplash.com/@abuhamas"
      }
    }
  }
  """#.utf8)

  let index = try JSONDecoder().decode(HandbookIndex.self, from: json)
  let shelves = HandbookShelves(index)
  let day = try #require(shelves.plan["2026-12-14"])
  let card = try #require(day.card)
  #expect(card.id == "trivia-climbing-perch-land")
  #expect(card.type == .trivia)
  #expect(card.photo?.width == 1600 && card.photo?.height == 1200)
  #expect(day.cardAbout.map(\.path) == ["/vi/ca/ca-ro-dong/"])
  #expect(index.credits["https://media.aquatome.com/unsplash/perch-large.webp"]?.author == "Abu Hamas")

  // Unknown future card type drops only the card, keeping the planned day and its fish.
  let futureDay = try #require(shelves.plan["2026-12-15"])
  #expect(futureDay.fish?.path == "/vi/ca/ca-ro-dong/")
  #expect(futureDay.card == nil)

  // Cache round-trip preserves both `home.days[].card` and `credits`.
  let encoded = try JSONEncoder().encode(index)
  let cached = try JSONDecoder().decode(HandbookIndex.self, from: encoded)
  #expect(cached.home?.days.first?.card == card)
  #expect(cached.credits == index.credits)
}

@Test func cardBodyHtmlParsingAndLeadExcerpt() {
  let card = TodayCard(
    id: "html-test", type: .trivia, eyebrow: "Chuyện ít ai biết", title: "Tiêu đề",
    body: #"<p>Cá rô đồng (<em>Anabas testudineus</em>) chịu <strong>khô hạn</strong> 25&deg;C &plusmn; 2&deg;C &amp; 3&times;4 &micro;m với <a data-href="https://bad.example" href="https://example.com/paper">bài báo</a>, <a href="//evil.example/x">tương đối kép</a> lẫn <a href="javascript:alert(1)">mã xấu</a>. Câu thứ hai ngắn hơn.</p><p>Dòng một.<br>Dòng hai.</p>"#,
    sources: [.init(title: "S", publisher: "P", date: "2024-06", url: "https://example.com")],
    about: []
  )
  let paragraphs = card.paragraphs
  #expect(paragraphs.count == 2)
  #expect(paragraphs[0].spans.contains { $0.text == "Anabas testudineus" && $0.italic && !$0.bold })
  #expect(paragraphs[0].spans.contains { $0.text == "khô hạn" && $0.bold })
  #expect(paragraphs[0].spans.contains { $0.text == "bài báo" && $0.href == "https://example.com/paper" })
  #expect(paragraphs[0].spans.allSatisfy { $0.href != "javascript:alert(1)" && $0.href != "//evil.example/x" && $0.href != "https://bad.example" })
  #expect(paragraphs[0].spans.contains { $0.text.contains("mã xấu") && $0.href == nil })
  #expect(paragraphs[0].plainText.contains("25°C ± 2°C & 3×4 µm"))
  #expect(paragraphs[1].plainText == "Dòng một.\nDòng hai.")
  #expect(card.leadExcerpt == "Cá rô đồng (Anabas testudineus) chịu khô hạn 25°C ± 2°C & 3×4 µm với bài báo, tương đối kép lẫn mã xấu.")

  // Does not truncate mid-scientific-name on "K. minor" (real seed card trivia-glass-catfish-name).
  let glassCatfish = TodayCard(
    id: "glass", type: .trivia, eyebrow: "Chuyện ít ai biết", title: "Cá thủy tinh",
    body: "<p>Hơn 80 năm qua, loài cá thủy tinh trong bể cảnh thường được bán dưới tên <em>Kryptopterus bicirrhis</em> hoặc <em>K. minor</em>, hai loài khác cùng chi. Mãi đến năm 2013 mới đổi tên.</p>",
    sources: [.init(title: "S", publisher: "P", date: "2013", url: "https://example.com")],
    about: []
  )
  #expect(glassCatfish.leadExcerpt == "Hơn 80 năm qua, loài cá thủy tinh trong bể cảnh thường được bán dưới tên Kryptopterus bicirrhis hoặc K. minor, hai loài khác cùng chi.")
}

@Test func eventDatesSourceDatesAndPhotoAspectHelpers() {
  let sameMonth = TodayCard.Event(start: "2026-12-18", end: "2026-12-20", place: "Pavilion Bukit Jalil, Kuala Lumpur", country: "MY", organiser: "Murni Ekspo Sdn Bhd")
  #expect(sameMonth.dateRangeText() == "18–20/12/2026")
  #expect(sameMonth.pillText() == "18–20/12/2026 · Kuala Lumpur")
  #expect(sameMonth.placeWithCountry == "Pavilion Bukit Jalil, Kuala Lumpur (MY)")

  let singleDay = TodayCard.Event(start: "2026-12-18", end: "2026-12-18", place: "Hà Nội", country: "VN", organiser: "Hội")
  #expect(singleDay.dateRangeText() == "18/12/2026")
  #expect(singleDay.pillText() == "18/12/2026 · Hà Nội")

  let crossMonth = TodayCard.Event(start: "2026-11-28", end: "2026-12-02", place: "Bangkok", country: "TH", organiser: "Org")
  #expect(crossMonth.dateRangeText() == "28/11–02/12/2026")

  let crossYear = TodayCard.Event(start: "2026-12-30", end: "2027-01-02", place: "Jakarta", country: "ID", organiser: "Org")
  #expect(crossYear.dateRangeText() == "30/12/2026–02/01/2027")

  #expect(TodayCard.formatSourceDate("2024-06") == "06/2024")
  #expect(TodayCard.formatSourceDate("2025-07-23") == "23/07/2025")
  #expect(TodayCard.formatSourceDate("2026") == "2026")

  let fourThree = TodayCard.Photo(url: "https://media.aquatome.com/a.webp", width: 1600, height: 1200, licence: "CC BY-SA 4.0", author: "Abu", sourceUrl: "https://commons.wikimedia.org/wiki/File:A.jpg")
  #expect(abs(fourThree.clampedFeedAspect - 4.0 / 3.0) < 0.001)
  #expect(fourThree.sourceHostName() == "Wikimedia Commons")

  let wide = TodayCard.Photo(url: "https://media.aquatome.com/b.webp", width: 1920, height: 1080, licence: "CC BY 2.0", author: "Bob", sourceUrl: "https://www.flickr.com/photos/bob/123")
  #expect(abs(wide.clampedFeedAspect - 1.6) < 0.001)
  #expect(wide.sourceHostName() == "Flickr")

  let tall = TodayCard.Photo(url: "https://media.aquatome.com/c.webp", width: 800, height: 1000, licence: "Unsplash", author: "Eve", sourceUrl: "https://unsplash.com/photos/abc")
  #expect(abs(tall.clampedFeedAspect - 4.0 / 3.0) < 0.001)
  #expect(tall.sourceHostName() == "Unsplash")

  // Permissioned photo suppresses "dùng với sự cho phép" in display credit (governance.md Photos / Credits).
  let perm = TodayCard.Photo(url: "https://media.aquatome.com/d.webp", width: 1200, height: 900, licence: "dùng với sự cho phép", author: "Author", sourceUrl: "https://example.com/photo")
  #expect(perm.openLicence.isEmpty)
  #expect(fourThree.openLicence == "CC BY-SA 4.0")
}

@Test func allFiveCardThemesMeetSevenToOneContrastAndAreDistinct() {
  func lum(_ rgb: TodayCard.RGB) -> Double {
    func ch(_ x: Double) -> Double { x <= 0.04045 ? x / 12.92 : pow((x + 0.055) / 1.055, 2.4) }
    return 0.2126 * ch(rgb.r) + 0.7152 * ch(rgb.g) + 0.0722 * ch(rgb.b)
  }
  func contrastWhite(_ rgb: TodayCard.RGB, alpha: Double = 1) -> Double {
    let fg = TodayCard.RGB(r: rgb.r * (1 - alpha) + alpha, g: rgb.g * (1 - alpha) + alpha, b: rgb.b * (1 - alpha) + alpha)
    return (lum(fg) + 0.05) / (lum(rgb) + 0.05)
  }
  let themes = TodayCard.Kind.allCases.map(\.theme)
  #expect(themes.count == 5)
  #expect(Set(themes.map(\.symbol)).count == 5)
  #expect(Set(themes.map { "\($0.top.r),\($0.top.g),\($0.top.b)" }).count == 5)
  for kind in TodayCard.Kind.allCases {
    let t = kind.theme
    #expect(contrastWhite(t.top) >= 7.0, "\(kind.rawValue) top stop under 7:1")
    #expect(contrastWhite(t.bottom) >= 7.0, "\(kind.rawValue) bottom stop under 7:1")
    #expect(contrastWhite(t.top, alpha: 0.82) >= 4.5, "\(kind.rawValue) eyebrow 0.82 under 4.5:1")
  }
}
