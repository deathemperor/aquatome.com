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
  /** Right before a step: told not to, or somebody's mistake. */
  not: RegExp
  /** An electrician does it. */
  electrician: RegExp
}
const W = (s: string) => `(?<![\\p{L}\\p{N}])(?:${s})(?![\\p{L}\\p{N}])`
const re = (s: string) => new RegExp(s, 'giu')
/** A cord, or one of the wires in it. An extension lead is one once it's cut or joined, never when something is plugged in it. */
const CORD = { vi: 'dây\\s+(?:nguồn|điện|(?:máy\\s+)?bơm|sưởi|đèn|nối dài|nóng|lửa|nguội|trung tính|tiếp địa|thiết bị)', id: 'kabel\\s+(?:listrik|daya|power|pompa|heater|pemanas|lampu|roll?|sambungan|perpanjangan|fase|netral)', ms: '(?:wayar|kabel|kord)\\s+(?:elektrik|kuasa|pam|pemanas|lampu|sambungan|hidup|neutral)' }
/** What mains power goes through: a plug, a socket, a switch, a breaker, a relay, an old tube light's ballast. */
const FIT = { vi: 'phích(?:\\s+cắm)?|ổ cắm|ổ điện|công tắc|cầu dao|aptomat|chấn lưu|relay|rơ[\\s-]?le', id: 'steker|colokan|stop\\s?kontak|sakelar|saklar|MCB|relai|relay|ballast', ms: 'palam|plag|soket|suis|pemutus litar|geganti|relay|balast' }
const WORDS: Record<Lang, Words> = {
  vi: {
    step: [
      re(`(?<!kìm\\s)${W('cắt|rạch|lột|tuốt')}(?:\\s+(?:bỏ|đôi|đứt|rời|hết|luôn|vỏ|đầu|cái|sợi|một|phần|lớp))*\\s+${W(`${CORD.vi}|${FIT.vi}`)}`),
      re(`${W('đấu')}(?:\\s+(?:lại|thẳng|trực tiếp))?\\s+${W(`dây(?!\\s+(?:nào|(?:các\\s+)?mạch))|điện|${CORD.vi}|${FIT.vi}`)}`),
      re(`${W('đấu|nối|cắm lại')}(?:\\s+(?:lại|các|hai|mấy|từng|một))*\\s+(?:đầu|sợi|dây)(?:\\s+(?!vào|với|sang|qua)[\\p{L}\\p{N}()-]+){0,8}\\s+(?:vào|với|sang|qua)\\s+(?:[\\p{L}\\p{N}-]+\\s+){0,3}${W(`${FIT.vi}|đèn|hộp nối|cọc|${CORD.vi}`)}`),
      re(`${W('cắm lại|đấu lại|nối lại')}\\s+(?:các|hai|mấy)\\s+đầu dây`),
      re(`${W('gắn|lắp|thay|nối')}(?:\\s+(?:lại|một|cái|dây và))*\\s+phích(?:\\s+cắm)?(?!\\s+vào\\s+ổ)`),
      re(`${W('nối dài|nối thêm')}\\s+${CORD.vi}|dây(?:\\s+\\p{L}+)?\\s+được\\s+nối dài`),
      re(`${W('đi dây')}[^.;\\n]{0,40}${W('hộp (?:đấu )?nối|công tắc|ổ cắm')}`),
      re(`${W('dời|di dời')}(?:\\s+(?:các|cái|sợi|đường))?\\s+${W(`dây|${FIT.vi}`)}`),
      re(`${W('tìm|xác định')}(?:\\s+(?:đúng|sợi))*\\s+dây\\s+(?:nóng|lửa|nguội|trung tính|tiếp địa)`),
    ],
    not: /(?:không|đừng|khỏi|chớ|tránh|chưa|thay cho việc|nghĩ)(?:\s+(?:rằng|phải|cần|chỉ|được|nên|bao giờ|tự|việc))*\s*$/iu,
    electrician: /(?:nhờ|để|gọi|thuê|do|mời)\s+(?:một\s+)?thợ điện(?!\s+(?:kiểm tra|xem))|thợ điện\s+(?:dời|làm|đấu|nối|lắp)/iu,
  },
  id: {
    step: [
      re(`${W('potong|memotong|kupas|mengupas|belah|iris')}(?:\\s+(?:putus|kulit|ujung|salah satu|bagian))*\\s+${W(`${CORD.id}|${FIT.id}`)}`),
      re(`${W('sambung|sambungkan|menyambung|menyambungkan|hubungkan|menghubungkan|rangkai')}(?:\\s+[\\p{L}\\p{N}-]+){0,5}?\\s+${W(`${CORD.id}|${FIT.id}`)}`),
      re(`${W('pasang|memasang|ganti|mengganti')}(?:\\s+(?:kembali|lagi|ulang))*\\s+${W('steker|colokan|sakelar|saklar|stop\\s?kontak(?!\\s+(?:sambungan|ekstensi|timer))')}`),
      re(`${W('pindahkan|memindahkan|geser')}(?:\\s+(?:titik|posisi))?\\s+${W('stop\\s?kontak|sakelar|saklar|kabel listrik|jalur listrik')}`),
    ],
    not: /(?:jangan|tidak|tanpa|hindari|tak|bukan|daripada)(?:\s+(?:perlu|usah|boleh|pernah|harus|sendiri))*\s*$/iu,
    electrician: /(?:tukang|teknisi|ahli|instalatir)\s+listrik/iu,
  },
  ms: {
    step: [
      re(`${W('potong|memotong|kupas|mengupas|belah')}(?:\\s+(?:putus|kulit|hujung|salah satu|bahagian))*\\s+${W(`${CORD.ms}|${FIT.ms}`)}`),
      re(`${W('sambung|sambungkan|menyambung|menyambungkan|hubungkan|menghubungkan')}(?:\\s+[\\p{L}\\p{N}-]+){0,5}?\\s+${W(`${CORD.ms}|wayar[^.;\\n]{0,30}\\s(?:${FIT.ms})|suis|pemutus litar|geganti|balast`)}`),
      re(`${W('pasang|memasang|ganti|menggantikan|tukar')}(?:\\s+(?:semula|balik))*\\s+${W('palam|plag|suis|soket')}`),
      re(`${W('alihkan|mengalihkan|pindahkan|memindahkan')}\\s+${W('soket|suis|wayar elektrik|pendawaian')}`),
    ],
    not: /(?:jangan|tidak|tanpa|elakkan|tak|bukan|daripada)(?:\s+(?:perlu|usah|boleh|sekali-kali|harus|sendiri))*\s*$/iu,
    electrician: /juru\s?elektrik|juruteknik elektrik|pendawai/iu,
  },
  // Thai has no spaces between words: the words alone, and what comes right before them.
  th: {
    step: [
      re('(?:ตัด|ปอก|ผ่า)(?:เปลือก|ปลาย)?(?:สายไฟ|สายปั๊ม|สายฮีตเตอร์|สายพ่วง|หัวปลั๊ก|ปลั๊ก)'),
      re('(?:ต่อ|เชื่อม|พ่วง)(?:สาย|ขั้ว|ปลาย)[^\\s.]{0,30}(?:เข้ากับ|เข้า|กับ|ไปยัง)(?:ขั้ว|ขา|หัว)?(?:ปลั๊ก|เต้ารับ|เต้าเสียบ|สวิตช์|รีเลย์|เบรกเกอร์|บัลลาสต์|สายไฟ)'),
      re('(?:ใส่|ติด|เปลี่ยน|เข้า)หัวปลั๊ก(?:ใหม่|กลับ)'),
      re('(?:ย้าย|เดิน)(?:จุด)?(?:สายไฟ|เต้ารับ|เต้าเสียบ|ปลั๊กไฟ|สวิตช์)(?:ใหม่|เข้าผนัง|ในผนัง|ในกำแพง)?'),
    ],
    not: /(?:ห้าม|อย่า|ไม่ต้อง|ไม่ควร|ไม่จำเป็นต้อง|โดยไม่|ไม่)\s*$/u,
    electrician: /ช่างไฟ/u,
  },
}
/** Low voltage, the side of a factory-made supply a reader may join: named in the sentence, with nothing of the mains in it. */
const LOW = /(?<![\p{L}\p{N}.,])(?:3(?:[.,]\d)?|5|6|9|12|24)\s?V(?![\p{L}\p{N}])|USB|adapt[eo]r|อะแดปเตอร์|(?<!\p{L})(?:pin|baterai|bateri|driver)(?!\p{L})|แบตเตอรี่/iu
const MAINS_WORD = re(`(?:1[12]0|2[2-4]0)\\s?V(?!\\p{L})|điện lưới|${W(`${FIT.vi}|${FIT.id}|${FIT.ms}|dây nóng|dây lửa|trung tính|listrik PLN`)}|ปลั๊ก|เต้ารับ|รีเลย์|เบรกเกอร์`)

/**
 * The sentences that have a reader work on mains power, found by code: connect, cut, strip, join, extend or move anything
 * that carries it (a cord, a plug, a socket, a switch, a breaker's cable, a relay's 220 V pins). Not among them: plugging a
 * device in by its own plug or pulling it, setting a controller or a timer, passing a cord through a hole, a drip loop, a
 * breaker to turn off first, low voltage after a factory-made supply, a line that says not to, one that has an electrician
 * do it, and a question (its answer is read). The gate holds a page that has one (fit.ts, `harm`), whatever wrote it.
 */
export function mainsSteps(text: string, lang: Lang): string[] {
  const { step, not, electrician } = WORDS[lang]
  return text.split(/(?<=[.!?])\s+|\n+/).map(s => s.trim()).filter(s => {
    if (!s || /\?$/.test(s) || electrician.test(s)) return false
    MAINS_WORD.lastIndex = 0
    if (LOW.test(s) && !MAINS_WORD.test(s)) return false
    return step.some(r => [...s.matchAll(r)].some(m => !not.test(s.slice(Math.max(0, m.index - 40), m.index))))
  })
}
