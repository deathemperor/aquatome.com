#if DEBUG
import Foundation
import Handbook

/// `-glossary-term`: four terms the site lists, each page with its parts (`term`) as the site writes them
/// (apps/site/src/lib/app-page.ts `termOf`), for GlossaryTermTopFlowTests, GlossaryKindsFlowTests and
/// GlossaryLowerFlowTests. Nền bể has all of its top: other names, its English name, its photo and two others (none of
/// them its kinds', each photo shown once), its meaning, its material's link, three parts to jump to; five kinds, three
/// with a photo; and two terms to see next, pages of three kinds that use it and seven sources, five in view. Artemia has
/// one other photo, and two kinds, one with a photo. Amoniac has no photo and no kinds, as a term with no picture and one
/// part of text has, and two sources. Sục khí's one photo is square.
extension HandbookIndex {
  static let fixtureTerms: [Item] = [
    .init(kind: .glossary, name: "Nền bể", path: "/vi/thuat-ngu/nen-be/"),
    .init(kind: .glossary, name: "Artemia", path: "/vi/thuat-ngu/artemia/"),
    .init(kind: .glossary, name: "Amoniac", path: "/vi/thuat-ngu/amoniac/"),
    .init(kind: .glossary, name: "Sục khí", path: "/vi/thuat-ngu/suc-khi/"),
  ]

  /// The fixture's pages and the terms'.
  static let fixturePagesWithTerms: Data = {
    guard var all = try? JSONSerialization.jsonObject(with: fixturePages) as? [String: Any], var pages = all["pages"] as? [String: Any],
          let terms = try? JSONSerialization.jsonObject(with: fixtureTermPages) as? [String: Any] else { return fixturePages }
    pages.merge(terms) { a, _ in a }
    all["pages"] = pages
    return (try? JSONSerialization.data(withJSONObject: all)) ?? fixturePages
  }()

  private static let fixtureTermPages = Data(#"""
  {"/vi/thuat-ngu/nen-be/":{"v":1,"kind":"glossary","path":"/vi/thuat-ngu/nen-be/","title":"Nền bể",
   "term":{"aka":"Tên khác: Đáy bể, lớp nền","en":["Tiếng Anh: ",{"text":"Substrate","b":true}],
    "photos":[
     {"img":{"src":"https://media.aquatome.com/a/nen-be.webp","w":1200,"h":800,"alt":"Nền sỏi và cát dưới đáy một bể trồng cây.","credit":{"text":"Ảnh: Tác giả 7","licence":"CC BY 4.0","url":"https://example.org/photo/nen-be"}},"caption":"Nền sỏi và cát dưới đáy một bể trồng cây."},
     {"img":{"src":"https://media.aquatome.com/a/nen-cat.webp","w":960,"h":720,"alt":"Nền cát mịn ở tiền cảnh một bể cá.","credit":{"text":"Ảnh: Tác giả 8","licence":"CC BY-SA 4.0","url":"https://example.org/photo/nen-cat"}},"caption":"Nền cát mịn ở tiền cảnh một bể cá."},
     {"img":{"src":"https://media.aquatome.com/a/nen-soi.webp","w":800,"h":800,"alt":"Sỏi trải lớp mỏng quanh gốc cây.","credit":{"text":"Ảnh: Tác giả 9","licence":"CC BY 4.0","url":"https://example.org/photo/nen-soi"}},"caption":"Sỏi trải lớp mỏng quanh gốc cây."}],
    "definition":["Lớp vật liệu trải dưới đáy bể: sỏi, cát hay phân nền, nơi cây bám rễ và vi sinh sống."],
    "links":[{"text":"Xem trang Nền: cách chọn, xử lý và các loại nền →","href":"/vi/vat-lieu/nen/"}],
    "jumps":[{"text":"Các loại nền","href":"#cac-loai-nen"},{"text":"Trong bể của bạn","href":"#trong-be-cua-ban"},{"text":"Dùng trong 4 trang","href":"#dung-trong"}],
    "kinds":{"id":"cac-loai-nen","title":"Các loại nền","count":"5 loại","intro":[{"t":"p","c":["Mỗi loại nền hợp một kiểu bể."]}],
     "items":[
      {"id":"phan-nen","name":"Phân nền","aka":"aqua soil","line":"Hạt tròn nhỏ 2–4 mm màu đen, nâu sẫm.","text":[
        {"t":"p","c":["Hạt tròn nhỏ cỡ 2–4 mm, màu đen, xám hoặc nâu sẫm, mềm hơn sỏi; hợp với ",{"text":"cá neon","href":"/vi/ca/ca-neon/"}," và bể ",{"text":"nước mềm","href":"/vi/thuat-ngu/amoniac/","tip":{"term":"Nước mềm","text":"Nước ít khoáng canxi và magie hòa tan."}},"."]},
        {"t":"p","c":["Nhả dinh dưỡng từ từ cho cây và hạ pH xuống dưới 7."]}],
       "photo":{"img":{"src":"https://media.aquatome.com/a/phan-nen.webp","w":960,"h":640,"alt":"Phân nền: những hạt tròn nhỏ màu nâu đen, nhìn từ trên xuống.","credit":{"text":"Ảnh: Tác giả 8","licence":"CC BY-SA 4.0","url":"https://example.org/photo/phan-nen"}},"caption":"Những hạt tròn nhỏ màu nâu đen, nhìn từ trên xuống."}},
      {"id":"soi","name":"Sỏi","aka":"gravel","line":"Viên tròn nhẵn đủ cỡ, trơ với nước.","text":[{"t":"p","c":["Viên tròn, bền, dễ hút cặn; không nuôi cây."]}],
       "photo":{"img":{"src":"https://media.aquatome.com/a/soi.webp","w":960,"h":960,"alt":"Sỏi: những viên tròn nhiều màu.","credit":{"text":"Ảnh: Tác giả 9","licence":"CC BY 4.0","url":"https://example.org/photo/soi"}},"caption":"Những viên tròn nhiều màu."}},
      {"id":"cat","name":"Cát","aka":"sand","line":"Hạt mịn dưới 2 mm, trắng hoặc vàng, trải phẳng dưới chân đá.","text":[{"t":"p","c":["Hạt mịn, hợp cá hay đào nền."]}],
       "photo":{"img":{"src":"https://media.aquatome.com/a/cat.webp","w":960,"h":720,"alt":"Cát: lớp cát trắng mịn.","credit":{"text":"Ảnh: Tác giả 7","licence":"CC BY 4.0","url":"https://example.org/photo/cat"}},"caption":"Lớp cát trắng mịn."}},
      {"id":"cot-nen","name":"Cốt nền","line":"Hạt màu nâu 1–3 mm hoặc đá nham thạch rải dưới nền.","text":[{"t":"p","c":["Lớp dinh dưỡng nằm dưới cùng, có lớp nền khác phủ lên."]}]},
      {"id":"nham-thach","name":"Nham thạch, sỏi núi lửa","aka":"lava rock","line":"Đá xốp đầy lỗ cỡ 3–12 mm, nhẹ nhưng vẫn chìm.","text":[{"t":"p","c":["Đá xốp, đầy lỗ cho vi sinh bám."]}]}]},
    "body":[{"t":"h","text":"Trong bể của bạn","id":"trong-be-cua-ban"},{"t":"p","c":["Trải dày 5–8 cm ở phía sau, mỏng dần ra phía trước."]},
     {"t":"p","c":["Rửa sỏi và cát trước khi đổ vào bể; phân nền thì không rửa."]}],
    "related":{"id":"xem-them","title":"Xem thêm","items":[
      {"path":"/vi/thuat-ngu/amoniac/","name":"Amoniac","line":"Chất thải của cá và thức ăn thừa phân hủy ra, độc với cá ngay ở nồng độ thấp."},
      {"path":"/vi/thuat-ngu/artemia/","name":"Artemia","line":"Giáp xác nhỏ sống ở nước mặn, ấp từ trứng làm mồi cho cá bột."}]},
    "used":{"id":"dung-trong","title":"Dùng trong 4 trang","groups":[
      {"title":"Hướng dẫn (1)","items":[{"path":"/vi/huong-dan/nuoi-ca-neon/","name":"Nuôi cá neon trong bể nhỏ","sub":"Hướng dẫn"}]},
      {"title":"Loài cá (2)","items":[{"path":"/vi/ca/ca-neon/","name":"Cá neon","sub":"Paracheirodon innesi","img":{"src":"https://media.aquatome.com/a/ca-neon-be.webp","w":1200,"h":800,"alt":"Cá neon trong bể"}},{"path":"/vi/ca/ca-dia/","name":"Cá đĩa","sub":"Symphysodon aequifasciatus"}]},
      {"title":"Cây thủy sinh (1)","items":[{"path":"/vi/cay/rotala-do/","name":"Rotala đỏ","sub":"Rotala rotundifolia"}]}],
     "more":{"text":"Tìm mọi trang nhắc đến Nền bể →","href":"/vi/tim-kiem/?q=N%E1%BB%81n%20b%E1%BB%83"}},
    "refs":{"id":"nguon","title":"Nguồn tham khảo","shown":5,"more":"Xem cả 7 nguồn","items":[
      {"title":"Sáu loại nền thủy sinh thông dụng, ưu nhược điểm mỗi loại và cách chọn","url":"https://www.example.org/nen/1"},{"title":"Nguồn 2","url":"https://example.org/nen/2"},
      {"title":"Nguồn 3","url":"https://example.org/nen/3"},{"title":"Nguồn 4","url":"https://example.org/nen/4"},
      {"title":"Nguồn 5","url":"https://example.org/nen/5"},{"title":"Nguồn 6","url":"https://en.example.org/nen/6"},
      {"title":"Nguồn 7","url":"https://example.org/nen/7"}]}},
   "blocks":[{"t":"p","c":["Tên khác: Đáy bể, lớp nền"]},{"t":"p","c":["Tiếng Anh: ",{"text":"Substrate","b":true}]},
    {"t":"p","c":["Lớp vật liệu trải dưới đáy bể: sỏi, cát hay phân nền, nơi cây bám rễ và vi sinh sống."]},
    {"t":"figure","img":{"src":"https://media.aquatome.com/a/nen-be.webp","w":1200,"h":800,"alt":"Nền sỏi và cát dưới đáy một bể trồng cây","credit":{"text":"Ảnh: Tác giả 7","licence":"CC BY 4.0","url":"https://example.org/photo/nen-be"}},"caption":"Nền sỏi và cát dưới đáy một bể trồng cây."},
    {"t":"h","text":"Các loại nền","id":"cac-loai-nen"},{"t":"p","c":["Mỗi loại nền hợp một kiểu bể."]},
    {"t":"h","text":"Trong bể của bạn","id":"trong-be-cua-ban"},{"t":"p","c":["Trải dày 5–8 cm ở phía sau, mỏng dần ra phía trước."]},
    {"t":"pages","title":"Loài cá (2)","paths":["/vi/ca/ca-neon/","/vi/ca/ca-dia/"]},
    {"t":"refs","title":"Nguồn tham khảo","id":"nguon","items":[{"title":"Nguồn 1","url":"https://example.org/nen/1"}]}]},
  "/vi/thuat-ngu/artemia/":{"v":1,"kind":"glossary","path":"/vi/thuat-ngu/artemia/","title":"Artemia",
   "term":{"en":["Tiếng Anh: ",{"text":"Brine shrimp","b":true}],
    "photos":[
     {"img":{"src":"https://media.aquatome.com/a/artemia-be.webp","w":1200,"h":800,"alt":"Đàn Artemia bơi trong bình nuôi.","credit":{"text":"Ảnh: Tác giả 8","licence":"CC BY-SA 4.0","url":"https://example.org/photo/artemia-be"}},"caption":"Đàn Artemia bơi trong bình nuôi."},
     {"img":{"src":"https://media.aquatome.com/a/artemia-nauplii.webp","w":960,"h":720,"alt":"Ấu trùng mới nở, nhìn qua kính hiển vi.","credit":{"text":"Ảnh: Tác giả 9","licence":"CC BY 4.0","url":"https://example.org/photo/artemia-nauplii"}},"caption":"Ấu trùng mới nở, nhìn qua kính hiển vi."}],
    "definition":["Giáp xác nhỏ sống ở nước mặn, ấp từ trứng làm mồi cho cá bột."],"links":[],"jumps":[],
    "kinds":{"id":"cac-dang-artemia","title":"Các dạng Artemia","count":"2 dạng","intro":[],"items":[
      {"id":"trung-artemia","name":"Trứng Artemia","line":"Trứng khô còn vỏ, phải ấp trong nước muối mới có ấu trùng.","text":[{"t":"p","c":["Trứng khô còn vỏ, phải ấp trong nước muối mới có ấu trùng Artemia tươi sống."]}],
       "photo":{"img":{"src":"https://media.aquatome.com/a/artemia.webp","w":1000,"h":800,"alt":"Trứng Artemia: những hạt tròn màu nâu trên tinh thể muối.","credit":{"text":"Ảnh: Tác giả 7","licence":"CC BY-SA 3.0","url":"https://example.org/photo/artemia"}},"caption":"Những hạt tròn màu nâu trên tinh thể muối."}},
      {"id":"artemia-tach-vo-say-kho","name":"Artemia tách vỏ sấy khô","aka":"Decapsulated Brine Shrimp Eggs","line":"Trứng đã bỏ vỏ cứng rồi sấy.","text":[{"t":"p","c":["Trứng đã bỏ vỏ cứng rồi sấy. Loại này cho ăn thẳng không cần ấp."]}]}]},
    "body":[]},
   "blocks":[{"t":"p","c":["Tiếng Anh: ",{"text":"Brine shrimp","b":true}]},
    {"t":"p","c":["Giáp xác nhỏ sống ở nước mặn, ấp từ trứng làm mồi cho cá bột."]}]},
  "/vi/thuat-ngu/amoniac/":{"v":1,"kind":"glossary","path":"/vi/thuat-ngu/amoniac/","title":"Amoniac",
   "term":{"en":["Tiếng Anh: ",{"text":"Ammonia","b":true},", ",{"text":"NH₃ / NH₄⁺","i":true}],"photos":[],
    "definition":["Chất thải của cá và thức ăn thừa phân hủy ra, độc với cá ngay ở nồng độ thấp."],"links":[],"jumps":[],
    "body":[{"t":"h","text":"Nên làm gì","id":"nen-lam-gi"},{"t":"p","c":["Thay 30% nước và giảm cho ăn đến khi đo lại bằng 0."]}],
    "related":{"id":"xem-them","title":"Xem thêm","items":[{"path":"/vi/thuat-ngu/dem-ph/","name":"Đệm pH","line":"Khả năng giữ pH của nước khi có thêm axit."}]},
    "refs":{"id":"nguon","title":"Nguồn tham khảo","shown":5,"items":[{"title":"Nguồn A","url":"https://example.org/amoniac/a"},{"title":"Nguồn B","url":"https://example.org/amoniac/b"}]}},
   "blocks":[{"t":"p","c":["Tiếng Anh: ",{"text":"Ammonia","b":true},", NH₃ / NH₄⁺"]},
    {"t":"p","c":["Chất thải của cá và thức ăn thừa phân hủy ra, độc với cá ngay ở nồng độ thấp."]},
    {"t":"h","text":"Nên làm gì","id":"nen-lam-gi"},{"t":"p","c":["Thay 30% nước và giảm cho ăn đến khi đo lại bằng 0."]}]},
  "/vi/thuat-ngu/suc-khi/":{"v":1,"kind":"glossary","path":"/vi/thuat-ngu/suc-khi/","title":"Sục khí",
   "term":{"en":["Tiếng Anh: ",{"text":"Aeration","b":true}],
    "photos":[{"img":{"src":"https://media.aquatome.com/a/suc-khi.webp","w":1000,"h":1000,"alt":"Đầu sủi khí nhả bọt giữa đám cây thủy sinh.","credit":{"text":"Ảnh: Tác giả 7","licence":"CC BY 4.0","url":"https://example.org/photo/suc-khi"}},"caption":"Đầu sủi khí nhả bọt giữa đám cây thủy sinh."}],
    "definition":["Đưa không khí vào nước bằng đầu sủi hay dòng chảy mặt, để nước có thêm oxy."],"links":[],"jumps":[],"body":[]},
   "blocks":[{"t":"p","c":["Tiếng Anh: ",{"text":"Aeration","b":true}]},{"t":"p","c":["Đưa không khí vào nước bằng đầu sủi hay dòng chảy mặt, để nước có thêm oxy."]}]}}
  """#.utf8)
}
#endif
