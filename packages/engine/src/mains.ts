import type { Lang } from '@aq/schema'

/**
 * Mains power in a guide (the chief of staff, 18 Dec 2026). Two guides taught a stranger to wire 220 V beside a tank, step by
 * step, from films made for 110 V; one gave the same grey wire as the earth and as live, and a third had them open a
 * television and break its picture tube. No guide says how, even when its source does: an electrician does that side, by the
 * diagram printed on the unit. The one rule, for every writer of a guide and for each reviewer that would otherwise mark the
 * missing steps down, or the two lines no source gave. What counts, in one place: a reader connects, cuts, strips, joins,
 * extends or moves something that carries mains power, or takes a mains device apart beyond what its maker has them do.
 */
export const MAINS = {
  vi: 'Điện lưới (220 V từ ổ tường): không viết cách đấu, kể cả khi nguồn dạy. Không có bước nào để người đọc nối, cắt, tuốt, nối dài hay dời thứ có điện lưới chạy qua (dây nguồn, phích, ổ cắm, công tắc, dây của cầu dao, chân 220 V của relay hay bộ điều khiển), nói dây nào vào chân nào, hay thử điện khi mối nối còn hở. Cũng không có bước tháo máy cắm điện lưới quá mức hãng để người dùng tự làm (mở tivi, bộ nguồn, chấn lưu đèn). Ví dụ, không viết "cắt dây bơm, luồn qua lỗ rồi đấu lại phích", "nối dây nóng vào chân relay", "tháo chấn lưu cũ ra gắn vào chân đế". Chỉ khi nguồn có bước như vậy và bạn bỏ nó đi, viết vào đúng chỗ đó hai câu của AquaTome, dù nguồn không nói: nhờ thợ điện làm phần 220 V theo sơ đồ in trên máy, và rút phích trước khi thò tay vào nước. Nguồn không có bước đó thì không thêm hai câu này. Giới hạn công suất thì viết "theo số ghi trên máy". Bài vẫn nói món đó để làm gì, gồm những gì, đặt ở đâu và chỉnh ra sao. Vẫn viết như thường: cắm và rút phích của máy, chỉnh bộ điều khiển hay ổ hẹn giờ, lời dặn an toàn ("ngắt cầu dao trước", "rút điện rồi mới thò tay vào nước"), chừa vòng võng cho dây, dây 12 V hay 24 V phía sau một bộ nguồn làm sẵn (phía 220 V của bộ nguồn vẫn là điện lưới), vệ sinh máy như sách của hãng chỉ (rửa lọc và ống, lấy cánh quạt bơm ra chùi), và khuyên có CB hay ổ cắm chống giật do thợ điện lắp.',
  en: 'Mains power (the wall socket\'s 220 V): never say how to wire it, even when the source teaches it. No step has the reader connect, cut, strip, join, extend or move anything that carries it (a power cord, a plug, a socket, a switch, a breaker\'s cable, the 220 V pins of a relay or a controller), says which wire goes to which terminal, or tries it with the joints bare. Nor does a step take a mains device apart beyond what its maker has the user do (opening a television, a power supply, a light\'s ballast). So never "cut the pump\'s cord, pass it through the hole and wire the plug back on", "join the live wire to the relay" or "take the old ballast out and fit it in the stand". Only where the source has such a step and you leave it out, write AquaTome\'s two lines in its place, though the source doesn\'t say them: an electrician does the 220 V side by the diagram printed on the unit, and unplug it before a hand goes in the water. Where the source has no such step, don\'t add those lines. A power limit is "the figure printed on the unit". The guide still says what the thing is for, what it is made of, where it goes and how it is set. Written as usual: plugging a device in and unplugging it, setting a controller or a timer, safety lines ("turn the breaker off first", "unplug before a hand goes in the water"), a drip loop in the cord, low-voltage wires (12 V or 24 V) after a factory-made supply (that supply\'s 220 V side is still mains), cleaning a device as its maker\'s manual says (rinsing a filter and its hoses, taking a pump\'s impeller out to clean it), and advice to have a residual-current breaker or socket, fitted by an electrician.',
  review: 'Mains power: the writer is told never to say how to wire it (connecting, cutting, stripping, joining, extending or moving a power cord, a plug, a socket, a switch, a breaker\'s cable or the 220 V pins of a relay or a controller), nor to have a reader take a mains device apart beyond what its maker has them do (a television, a power supply, a light\'s ballast), even when the source teaches it. Where the source has such a step, the writer says in its place that an electrician does the 220 V side by the diagram printed on the unit, that its power limit is the figure printed there, and to unplug before a hand goes in the water. So such a step left out is not a gap, and those lines in its place count as supported: neither is ever one of the notes. These are not such steps: plugging a device in and unplugging it, setting a controller or a timer, safety lines, a drip loop, low-voltage wires (12 V or 24 V) after a factory-made supply, cleaning a device as its maker\'s manual says, and advice to have a residual-current breaker or socket, fitted by an electrician. A guide that does give such a step scores below 0.75, with a note that quotes it and says to put those lines in its place.',
} as const

/** A prompt with the rule in place of its {{MAINS_VI}}, {{MAINS_EN}} or {{MAINS_REVIEW}}. One that has lost its place for it stops here. */
export const withMains = (prompt: string) => {
  if (!/\{\{MAINS_(?:VI|EN|REVIEW)\}\}/.test(prompt)) throw new Error('a guide\'s prompt has no place for the rule on mains power (mains.ts)')
  return prompt.replaceAll('{{MAINS_VI}}', MAINS.vi).replaceAll('{{MAINS_EN}}', MAINS.en).replaceAll('{{MAINS_REVIEW}}', MAINS.review)
}

type Words = {
  /** A step itself: the verb with the mains thing it is done to. */
  step: RegExp[]
  /** Opening a device that plugs into the wall (DEVICE), whatever voltage it gives. */
  open: RegExp[]
  /**
   * A mains device altered, opened to mend it, or used as no maker means it, each written from a guide the cuts of 18 and 19 Dec 2026
   * took it out of, and kept narrow: a hit holds a guide. Malay has none, as no Malay text had such a step to write one from.
   */
  misuse: RegExp[]
  /** Right before a step: told not to, or somebody's mistake. */
  not: RegExp
  /** An electrician does it. */
  electrician: RegExp
}
const W = (s: string) => `(?<![\\p{L}\\p{N}])(?:${s})(?![\\p{L}\\p{N}])`
const re = (s: string) => new RegExp(s, 'giu')
/** A cord, or one of the wires in it. An extension lead is one once it's cut or joined, never when something is plugged in it. */
const CORD = { vi: 'dây\\s+(?:nguồn|điện|(?:máy\\s+)?bơm|sưởi|đèn|nối dài|nóng|lửa|nguội|trung tính|tiếp địa|thiết bị|(?:của\\s+)?(?:cầu dao|công tắc|aptomat|phao)|của\\s+(?:(?:máy\\s+)?bơm|sưởi|đèn))', id: 'kabel\\s+(?:listrik|daya|power|pompa|heater|pemanas|lampu|roll?|sambungan|perpanjangan|fase|netral)', ms: '(?:wayar|kabel|kord)\\s+(?:elektrik|kuasa|pam|pemanas|lampu|sambungan|hidup|neutral)' }
/** What mains power goes through: a plug, a socket, a switch, a breaker, a relay, an old tube light's ballast. */
const FIT = { vi: 'phích(?:\\s+cắm)?|ổ cắm|ổ điện|công tắc|cầu dao|aptomat|chấn lưu|relay|rơ[\\s-]?le', id: 'steker|colokan|stop\\s?kontak|sakelar|saklar|MCB|relai|relay|ballast', ms: 'palam|plag|soket|suis|pemutus litar|geganti|relay|balast' }
/** What "cắt" is done to as a step. "Cắt cầu dao" turns the breaker off, the safety line itself. */
const CUT_FIT = 'phích(?:\\s+cắm)?|ổ cắm|ổ điện|chấn lưu|relay|rơ[\\s-]?le'
/** A line of air or string, never mains. */
const AIR = 'oxy|khí|hơi|sủi|sục|dẫn\\s+(?:khí|hơi|oxy)|cước|rút|leo|câu'
/** To join, in the two languages that say it of a plug too ("hubungkan pompa ke stopkontak" plugs it in): then only a wire named as one counts. */
const JOIN = { id: 'sambung|sambungkan|menyambung|menyambungkan|hubungkan|menghubungkan|rangkai', ms: 'sambung|sambungkan|menyambung|menyambungkan|hubungkan|menghubungkan' }
/** What plugs into the wall and no maker has its user open: a television, a power supply, a light's ballast. A pump or a filter isn't one: its manual has the user open it to clean it. */
const DEVICE: Record<Lang, string> = {
  vi: 'ti\\s?vi|TV|màn hình|bộ nguồn|cục nguồn|adapt[eo]r|cục sạc|chấn lưu|tăng phô|ballast|driver',
  id: 'TV|televisi|adaptor|catu daya|power supply|trafo|ballast|driver',
  ms: 'TV|televisyen|penyesuai kuasa|adapt[eo]r|bekalan kuasa|balast|ballast|driver',
  th: 'ทีวี|โทรทัศน์|อะแดปเตอร์|บัลลาสต์|แหล่งจ่ายไฟ|พาวเวอร์ซัพพลาย|หม้อแปลง|ไดรเวอร์',
}
const WORDS: Record<Lang, Words> = {
  vi: {
    step: [
      re(`(?<!kìm\\s)${W('cắt|rạch|lột|tuốt')}(?:\\s+(?:bỏ|đôi|đứt|rời|hết|luôn|vỏ|đầu|cái|sợi|một|phần|lớp))*\\s+${W(`${CORD.vi}|${CUT_FIT}`)}`),
      re(`${W('đấu')}(?:\\s+(?:lại|nối|thẳng|trực tiếp))?\\s+${W(`dây(?!\\s+(?:nào|(?:các\\s+)?mạch|${AIR}))|điện|${CORD.vi}|${FIT.vi}`)}`),
      re(`${W('đấu|nối|cắm lại')}(?:\\s+(?:lại|các|hai|mấy|từng|một))*\\s+(?:đầu|sợi|dây)(?:\\s+(?!vào|với|sang|qua)[\\p{L}\\p{N}()-]+){0,8}\\s+(?:vào|với|sang|qua)\\s+(?:[\\p{L}\\p{N}-]+\\s+){0,6}${W(`${FIT.vi}|đèn|hộp nối|cọc|${CORD.vi}`)}`),
      re(`${W('đấu|nối|bắt|cắm|gắn|siết|vặn|chạm|đưa')}(?:\\s+(?:các|hai|mấy|từng|lại|đầu|sợi))*\\s+dây\\s+${W('nóng|lửa|nguội|trung tính|tiếp địa')}`),
      re(`${W('đấu|nối|chập|xoắn|bện')}(?:\\s+(?:các|hai|mấy|từng|lại|những))*\\s+(?:${W(CORD.vi)}|(?:đầu|sợi)\\s+dây(?!\\s+(?:${AIR}|đen|đỏ)))(?:\\s+[\\p{L}\\p{N}]+){0,4}\\s+(?:lại\\s+)?(?:với|vào)\\s+nhau`),
      re(`${W('lắp|gắn|thay|bắt')}(?:\\s+(?:thêm|lại|một|hai|cái|mới))*\\s+(?:${W('ổ cắm|ổ điện|cầu dao|aptomat')}(?!\\s+(?:điện\\s+)?(?:hẹn giờ|thông minh|nối dài|kéo dài|đa năng|di động|chống|timer|wifi|có))|${W('công tắc')}(?!\\s+(?:điện\\s+)?(?:hẹn giờ|timer|dimmer|phao|nổi|mực nước|áp suất)))`),
      re(`${W('đấu')}(?:\\s+[\\p{L}\\p{N}]+){1,5}\\s+(?:vào|với|qua)\\s+(?:chân\\s+)?${W(FIT.vi)}`),
      re(`${W('kéo\\s+thêm')}\\s+(?:một\\s+)?(?:ổ cắm|ổ điện|dây điện|đường điện)(?!\\s+(?:nối dài|kéo dài|đa năng))`),
      re(`${W('cắm lại|đấu lại|nối lại')}\\s+(?:các|hai|mấy)\\s+đầu dây`),
      re(`${W('gắn|lắp|thay|nối')}(?:\\s+(?:lại|một|cái|dây và))*\\s+phích(?:\\s+cắm)?(?!\\s+vào\\s+ổ)`),
      re(`${W('nối dài|nối thêm')}\\s+${CORD.vi}|dây(?:\\s+(?!${AIR})\\p{L}+)?\\s+được\\s+nối dài`),
      re(`${W('đi dây')}(?![^.;\\n]{0,60}(?:võng|thành\\s+(?:một\\s+)?vòng|(?<!ổ\\s)cắm(?:\\s+(?:điện|(?:\\p{L}+\\s+){0,2}vào))))[^.;\\n]{0,40}${W('hộp (?:đấu )?nối|công tắc|ổ cắm')}`),
      re(`${W('dời|di dời')}(?:\\s+(?:các|cái|sợi|đường))?\\s+${W(`dây(?!\\s+(?:${AIR}))|${FIT.vi}`)}`),
      re(`${W('tìm|xác định')}(?:\\s+(?:đúng|sợi))*\\s+dây\\s+(?:nóng|lửa|nguội|trung tính|tiếp địa)`),
      // A lamp's cord swapped for its colour, pinned to wood, or run into a wall.
      re(`${W('thay|đổi')}\\s+(?:(?:bỏ|hết|các|sợi|đoạn)\\s+)*dây(?:\\s+(?:điện|nguồn|đèn|xám|trắng))+\\s+(?:bằng|sang|thành)\\s+(?:(?:sợi|loại)\\s+)?dây(?!\\s+(?:${AIR}))|${W('đổi sang')}\\s+dây\\s+${W('đen|trắng|điện|nguồn')}`),
      re(`${W('ghim|đóng đinh')}\\s+dây(?!\\s+(?:${AIR}))`),
      re(`${W('dây')}(?!\\s+(?:${AIR}))[^.;,\\n]{0,30}\\s(?:luồn|đi|chạy|chui)\\s+(?:gọn\\s+)?(?:vào|trong)\\s+(?:trong\\s+)?tường`),
    ],
    open: [
      re(`${W('tháo|mở|cạy|bung|khui|gỡ')}(?:\\s+(?:bỏ|rời|tung))*\\s+(?:nắp|vỏ|lưng|mặt sau|ruột|thùng)(?:\\s+(?:sau|của|cục|bộ|cái|chiếc|hộp))*\\s+${W(DEVICE.vi)}`),
      re(`${W('tháo|cạy|bung|khui|phá')}(?:\\s+(?:rời|tung|bỏ|cái|chiếc|bộ))*\\s+${W('ti\\s?vi|TV|chấn lưu|tăng phô|ballast')}`),
      re(`${W('đập|phá|chọc|cắt|tách|xả')}[^.;\\n]{0,40}${W('đèn hình(?!\\s+(?:chữ|tròn|vuông|ống|dài))|bóng hình')}`),
    ],
    misuse: [
      // Hung by its own cord. A pendant lamp is made to hang by its own.
      re(`${W('treo')}(?![^.;\\n]{0,30}${W('đèn thả|chao đèn')})[^.;\\n]{0,30}\\s(?:bằng|vào|trên)\\s+(?:chính\\s+)?(?:sợi\\s+)?dây\\s+(?:điện|nguồn)`),
      // A pump water got into opened, or one opened for its parts. A filter or a pump opened to be cleaned is its maker's own step.
      re(`${W('mở|tháo|cạy')}(?:\\s+(?:được|bỏ|rời))*\\s+vỏ\\s+${W('máy|đèn')}(?!\\s+lọc)|${W('tháo')}(?:\\s+(?:ra|rời|máy|bơm|đèn|để|và))*\\s+thay\\s+linh kiện|${W('tháo')}\\s+đèn\\s+ra[^.;\\n]{0,60}\\sthay`),
      // A powerhead bored out, a fridge drilled, a lamp's holder sawn, a light's housing or transformer changed.
      re(`${W('khoét|khoan|mài|doa|mở rộng')}(?:\\s+(?:rộng|thêm|to|bớt|thủng|lỗ|trên|ở|vào|cái))*\\s+(?:${W('powerhead')}|vỏ\\s+(?:trong|bơm|powerhead)|buồng cánh quạt|đường nước vào cánh quạt)`),
      re(`${W('khoan|khoét|đục|cắt')}[^.;\\n]{0,40}\\s${W('vỏ tủ lạnh|vỏ tủ|thành tủ lạnh|tủ lạnh')}|${W('tháo')}(?:\\s+(?:bỏ|rời|cửa|cánh|nắp))*\\s+ngăn đá`),
      re(`${W('gọt|cưa|mài|giũa')}(?:\\s+(?:bớt|nhỏ|mỏng|phần|cái))*\\s+đui|${W('đui')}[^.;\\n]{0,30}\\s${W('gọt|cưa|mài|giũa')}\\s+bớt`),
      re(`${W('biến áp')}(?:\\s+(?:đã|được))*\\s+thay|${W('thay|đổi')}\\s+(?:cái\\s+|cục\\s+)?${W('biến áp')}|vỏ đèn(?:\\s+(?:đã|được))*\\s+cải tạo|${W('cải tạo')}\\s+(?:lại\\s+)?(?:vỏ đèn|bộ đèn|máng đèn)`),
      // A mains heater shut in a home-made pipe outside the tank, and a whole filter put under water and plugged in again.
      re(`${W('tự làm|tự chế|tự ráp')}\\s+(?:một\\s+|bộ\\s+|cây\\s+)*sưởi\\s+(?:inline|ngoài)|sưởi\\s+(?:inline|ngoài)\\s+tự\\s+(?:làm|chế|ráp)`),
      re(`${W('ngâm|nhúng|dìm')}\\s+(?:(?:cả|nguyên|toàn bộ|luôn)\\s+)+(?:(?:cái|chiếc|bộ|máy)\\s+)?${W('lọc|bơm')}(?!\\s+(?:vi sinh|sứ))`),
    ],
    not: /(?:không|đừng|khỏi|chớ|tránh|chưa|thay cho việc|nghĩ)(?:\s+(?:rằng|phải|cần|chỉ|được|nên|có|bao giờ|tự ý|tự|việc|hướng dẫn))*(?:\s+\p{L}+\s+(?:hay|hoặc))?\s*$/iu,
    electrician: /^(?!.*(?:(?<!(?:đừng|chớ|không|đừng có|chớ có|đừng bao giờ|không bao giờ|không nên|không được|không phải|không thể)\s+)(?<!\p{L})tự\s+(?!động|ý|cắm\s+(?:lại\s+)?(?:phích|điện|máy|bơm|đèn)|bật|tắt|chỉnh|đặt|hẹn|mua|chọn)|(?:không|khỏi|chẳng)\s+(?:có|cần|phải)\s+(?:(?:nhờ|gọi|thuê)\s+)?thợ điện)).*thợ điện(?!\s+(?:kiểm tra|xem))/isu,
  },
  id: {
    step: [
      re(`${W('potong|memotong|kupas|mengupas|belah|iris')}(?:\\s+(?:putus|kulit|ujung|salah satu|bagian))*\\s+${W(`${CORD.id}|${FIT.id}|kabel(?!\\s+(?:ties?|udara|serat))`)}`),
      re(`${W(JOIN.id)}(?:\\s+[\\p{L}\\p{N}-]+){0,3}?\\s+${W('(?:kabel|ujung|serabut)\\s+(?:kabel\\s+)?(?:fase|netral|arde|ground|tembaga|terkelupas)')}`),
      re(`${W(JOIN.id)}(?!(?:\\s+(?!fase|netral|relai|relay|sakelar|saklar|MCB|ballast)[\\p{L}\\p{N}-]+){0,7}\\s+ke\\s+(?:stop\\s?kontak|(?:sakelar|saklar)\\s+timer|colokan|timer|pengatur waktu|(?:sumber\\s+)?(?:listrik|daya)|adaptor|UPS|power\\s?bank|(?:thermostat|termostat|kontroler)\\s+colok))(?:\\s+[\\p{L}\\p{N}-]+){0,5}?\\s+${W(`${CORD.id}|${FIT.id}`)}`),
      re(`${W('ganti|mengganti')}\\s+(?:kepala\\s+)?${W('steker|colokan|sakelar|saklar|stop\\s?kontak')}`),
      // "Pasang (kembali) steker" plugs it in: fitting one names the cord's end, or a new plug.
      re(`${W('pasang|memasang')}(?:\\s+(?:kembali|lagi|ulang|kepala))*\\s+${W('steker|colokan')}(?=\\s+(?:yang\\s+)?baru|\\s+(?:baru\\s+)?(?:pada|di|ke)\\s+(?:ujung|kabel))`),
      re(`${W('pasang|memasang')}(?:\\s+(?:kembali|lagi|sebuah|satu))*\\s+${W('sakelar|saklar|stop\\s?kontak')}(?!\\s+(?:sambungan|ekstensi|timer|pintar|anti|apung|pelampung|tekanan|multi|dengan|ber))`),
      re(`${W('pindahkan|memindahkan|geser')}(?:\\s+(?:titik|posisi))?\\s+${W('stop\\s?kontak|sakelar|saklar|kabel listrik|jalur listrik')}`),
    ],
    open: [
      re(`${W('buka|membuka|lepas|lepaskan|melepas')}\\s+(?:casing|rumah|penutup|tutup|bodi|kotak)(?:\\s+(?:belakang|luar))*\\s+${W(DEVICE.id)}`),
      re(`${W('bongkar|membongkar')}\\s+${W(DEVICE.id)}`),
      re(`${W('buka|membuka')}\\s+${W('adaptor|catu daya|power supply|trafo|ballast|driver')}`),
    ],
    misuse: [
      re(`${W('gantung|gantungkan|menggantung')}(?:\\s+[\\p{L}\\p{N}]+){0,2}\\s+(?:pada|dengan|di)\\s+(?:kabelnya|kabel\\s+(?:listrik|daya)(?:nya)?)`),
      re(`${W('buka|membuka|lepas|lepaskan')}\\s+(?:casingnya|casing(?:\\s+(?:pompa|mesin|aerator))(?:nya)?)`),
    ],
    not: /(?:jangan|tidak|tanpa|hindari|tak|bukan|daripada)(?:\s+(?:perlu|usah|boleh|pernah|harus|sendiri))*\s*$/iu,
    electrician: /^(?!.*(?:(?:atau|(?<!tidak\s)(?:bisa|boleh))\s+(?:\p{L}+\s+){0,4}sendiri|tidak ada\s+(?:tukang|teknisi|ahli))).*(?:tukang|teknisi|ahli|instalatir)\s+listrik(?!\s+(?:untuk\s+)?(?:memeriksa|mengecek|periksa|cek))/isu,
  },
  ms: {
    step: [
      re(`${W('potong|memotong|kupas|mengupas|belah')}(?:\\s+(?:putus|kulit|hujung|salah satu|bahagian))*\\s+${W(`${CORD.ms}|${FIT.ms}|(?:wayar|kord|kabel)(?!\\s+(?:ties?|udara|dawai))`)}`),
      re(`${W(JOIN.ms)}(?:\\s+[\\p{L}\\p{N}-]+){0,3}?\\s+${W('(?:wayar|hujung|teras)\\s+(?:wayar\\s+)?(?:hidup|neutral|bumi|kuprum)')}`),
      re(`${W(JOIN.ms)}(?!(?:\\s+(?!hidup|neutral|suis|geganti|relay|balast|pemutus)[\\p{L}\\p{N}-]+){0,7}\\s+ke\\s+(?:soket|palam|plag|pemasa|timer|(?:bekalan|punca)\\s+(?:elektrik|kuasa)|elektrik|UPS))(?:\\s+[\\p{L}\\p{N}-]+){0,5}?\\s+${W(`${CORD.ms}|wayar[^.;\\n]{0,30}\\s(?:${FIT.ms})|suis|pemutus litar|geganti|balast`)}`),
      re(`${W('ganti|menggantikan|tukar|menukar')}\\s+(?:kepala\\s+)?${W('palam|plag|suis|soket')}`),
      re(`${W('pasang|memasang')}(?:\\s+(?:semula|balik|kepala))*\\s+${W('palam|plag')}(?=\\s+(?:yang\\s+)?baharu|\\s+(?:baharu\\s+)?(?:pada|di|ke)\\s+(?:hujung|wayar|kord|kabel))`),
      re(`${W('pasang|memasang')}(?:\\s+(?:semula|balik|satu))*\\s+${W('suis|soket')}(?!\\s+(?:sambungan|pemasa|pintar|pelampung|apungan|tekanan|dengan|ber))`),
      re(`${W('alihkan|mengalihkan|pindahkan|memindahkan')}\\s+${W('soket|suis|wayar elektrik|pendawaian')}`),
    ],
    open: [
      re(`${W('buka|membuka|tanggalkan|menanggalkan')}\\s+(?:penutup|tudung|sarung|kes|bekas|badan)(?:\\s+(?:belakang|luar))*\\s+${W(DEVICE.ms)}`),
      re(`${W('leraikan|meleraikan|bongkar|membongkar')}\\s+${W(DEVICE.ms)}`),
    ],
    misuse: [],
    not: /(?:jangan|tidak|tanpa|elakkan|tak|bukan|daripada)(?:\s+(?:perlu|usah|boleh|sekali-kali|harus|sendiri))*\s*$/iu,
    electrician: /^(?!.*(?:(?:atau|(?<!tidak\s)boleh)\s+(?:\p{L}+\s+){0,4}sendiri|(?:tiada|tidak ada)\s+juru)).*(?:juru\s?elektrik|juruteknik elektrik|pendawai(?!an))(?!\s+(?:untuk\s+)?(?:memeriksa|periksa|menyemak|semak))/isu,
  },
  // Thai has no spaces between words: the words alone, and what comes right before them.
  th: {
    step: [
      re('(?:ตัด|ปอก|ผ่า)(?:เปลือก|ปลาย)?(?:สายไฟ|สายปั๊ม|สายฮีตเตอร์|สายพ่วง|หัวปลั๊ก|ปลั๊ก)'),
      re('(?:ต่อ|เชื่อม|พ่วง)(?:สาย|ขั้ว|ปลาย)[^\\s.]{0,30}(?:เข้ากับ|เข้า|กับ|ไปยัง)(?:(?:ขั้ว|ขา|หัว)(?:ปลั๊ก|เต้ารับ|เต้าเสียบ)|(?:ขั้ว|ขา|หัว)?(?:สวิตช์(?!ตั้งเวลา)|รีเลย์|เบรกเกอร์|บัลลาสต์|สายไฟ))'),
      re('(?:ต่อ|เชื่อม|พัน|บิด)สายไฟ[^\\s.]{0,20}(?:เข้าด้วยกัน|ติดกัน|ให้ยาว|ยาวขึ้น)'),
      re('ติดตั้ง(?:เต้ารับ|เต้าเสียบ|สวิตช์|เบรกเกอร์)(?!กัน|ตั้งเวลา|แบบ|ลูกลอย|ระดับน้ำ|พ่วง)'),
      re('(?:ใส่|ติด|เปลี่ยน|เข้า)หัวปลั๊ก(?:ใหม่|กลับ)'),
      re('(?:ย้าย|เดิน)(?:จุด)?(?:สายไฟ|เต้ารับ|เต้าเสียบ|ปลั๊กไฟ|สวิตช์)(?:ใหม่|เข้าผนัง|ในผนัง|ในกำแพง)?'),
    ],
    open: [
      re(`(?:ถอด|เปิด|แกะ|งัด)(?:ฝาหลัง|ฝา|เคส|ตัวเครื่อง|กรอบ)(?:ของ)?(?:${DEVICE.th})`),
      re(`(?:แกะ|งัด|ชำแหละ)(?:${DEVICE.th})`),
    ],
    misuse: [
      re('แขวน[^\\s.]{0,20}(?:ด้วย|กับ)สายไฟ'),
      re('(?:เปิด|ถอด|แกะ)ฝาเครื่อง'),
    ],
    not: /(?:ห้าม|อย่า|ไม่ต้อง|ไม่ควร|ไม่จำเป็นต้อง|โดยไม่|ไม่)\s*$/u,
    electrician: /^(?!.*(?:หรือ[^\s]{0,20}เอง|ไม่มีช่างไฟ)).*ช่างไฟ(?!(?:ฟ้า)?(?:มา)?(?:ตรวจ|เช็))/su,
  },
}
/** Low voltage, the side of a factory-made supply a reader may join: named in the sentence, with nothing of the mains in it. */
const LOW = /(?<![\p{L}\p{N}.,])(?:3(?:[.,]\d)?|5|6|9|12|24)\s?V(?![\p{L}\p{N}])|USB|adapt[eo]r|อะแดปเตอร์|(?<!\p{L})(?:pin|baterai|bateri|driver)(?!\p{L})|แบตเตอรี่/iu
const MAINS_WORD = re(`(?:1[12]0|2[2-4]0)\\s?V(?!\\p{L})|điện lưới|${W(`${FIT.vi}|${FIT.id}|${FIT.ms}|dây nóng|dây lửa|trung tính|listrik PLN`)}|ปลั๊ก|เต้ารับ|รีเลย์|เบรกเกอร์`)

/** Our own line to a reader who did a step from the page before it was taken off: unplug it, and stop using it. */
const EARLIER = /^(?:bạn\s+)?đã\s.*theo trang này từ trước/iu

/**
 * The sentences that have a reader work on mains power, found by code: connect, cut, strip, join, extend or move anything
 * that carries it (a cord, a plug, a socket, a switch, a breaker's cable, a relay's 220 V pins), or open a device no maker has
 * its user open (DEVICE). Not among them: plugging a device in by its own plug or pulling it, setting a controller or a timer,
 * passing a cord through a hole, a drip loop, a breaker to turn off first, low voltage after a factory-made supply, cleaning a
 * filter or a pump as its manual says, a line that says not to, one that has an electrician do it, and a question (its answer
 * is read). It also finds a mains device altered, opened to mend it, or used as no maker means it, in the words the cut guides had
 * (`misuse`): another wording of the same thing may pass, and so does a text that never says who wires a part it has the reader fit.
 * Those are for whoever reads the guide. The gate holds a new guide that has one, and puts a live guide's old text back (fit.ts, `mains`), whatever wrote it.
 */
export function mainsSteps(text: string, lang: Lang): string[] {
  const { step, open, misuse, not, electrician } = WORDS[lang]
  return text.split(/(?<=[.!?])\s+|\n+/).map(s => s.trim()).filter(s => {
    if (!s || /\?$/.test(s) || electrician.test(s) || EARLIER.test(s)) return false
    MAINS_WORD.lastIndex = 0
    const low = LOW.test(s) && !MAINS_WORD.test(s)
    return [...(low ? [] : step), ...open, ...misuse].some(r => [...s.matchAll(r)].some(m => !not.test(s.slice(Math.max(0, m.index - 40), m.index))))
  })
}
