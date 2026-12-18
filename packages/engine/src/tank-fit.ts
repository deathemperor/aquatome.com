import { resolveDataCard, type DataCardField, type Range, type WrittenLang } from '@aq/schema'

/**
 * No fish page gives as a need a tank under twice the adult fish (the chief of staff, 2026-11-16). The card has kept to it
 * since its first check (content-rules.ts cardSlips); these two read the text. A tank up to 5% short is let stand: the same
 * figure rounded another way.
 */
const NEAR = 0.95

/** The adult fish's length as the page's card shows it, from what each source gives; undefined when none does. */
export function adultCm(card: { field: DataCardField; source: string; value: Range | number }[]): number | undefined {
  const v = resolveDataCard(card.filter(c => c.field === 'sizeCm'), 'sizeCm')?.value
  return typeof v === 'object' ? v.max : v
}
const tooShort = (cm: number, adult: number) => cm < 2 * adult * NEAR

/**
 * Seriously Fish rates a fish difficult by fixed measures, and one of them reads "needs a tank at least 2 m long" for every
 * fish that needs a long one, a 1.2 m fish and a 3 m one alike. How each language writes it: the rating it explains (which
 * the card gives), the word for "because", and the need itself, whose length is its last two groups.
 */
const LENGTH = '(\\d+(?:[.,]\\d+)?)\\s*(cm|m(?:et(?:re|er)s?)?|mét|เมตร|ม\\.|ซม\\.?)(?!\\p{L})'
const LINE: Record<WrittenLang | 'en', { rated: string; why: string; need: string }> = {
  en: {
    rated: '(?:(?:(?:it|this) is |it\'s )?rated (?:as )?(?:difficult|so)|this is(?= because| since))', why: '(?:because|since|as) ',
    need: '(?:(?:it|this fish|this species) )?(?:(?:needs|requires) (?:a|an) (?:tank|aquarium)|the (?:tank|aquarium) (?:needs to be|must be)) (?:of |that is |measuring )?at least LENGTH(?: long| in length)?',
  },
  vi: {
    rated: '(?:(?:loài này|cá này|cá|nó) )?(?:(?:bị|được) )?(?:xếp|đánh giá) (?:(?:là|(?:vào |ở )?(?:loại|mức|nhóm|hạng)) )?khó(?: nuôi)?', why: '(?:vì|do|bởi) ',
    need: '(?:(?:loài này|cá này|cá|nó) )?(?:cần (?:một )?bể(?: phải)?|bể (?:cần|phải)) dài (?:ít nhất|tối thiểu) LENGTH',
  },
  id: {
    rated: '(?:tingkat (?:kesulitan|pemeliharaan)nya )?(?:dinilai|dianggap|tergolong|masuk kategori) (?:sulit(?: dipelihara)?|begitu|demikian)', why: 'karena ',
    need: '(?:(?:ikan ini|ia) )?(?:butuh|membutuhkan) akuarium (?:dengan panjang|sepanjang|yang panjangnya) (?:minimal|setidaknya) LENGTH',
  },
  ms: {
    rated: '(?:dinilai|dikira|dianggap|dikategorikan) (?:sukar|begitu)', why: 'kerana ',
    need: '(?:(?:ikan ini|ia) )?memerlukan tangki (?:yang panjangnya )?sekurang-kurangnya LENGTH(?: panjang)?',
  },
  th: {
    rated: '(?:ที่)?จัดว่า(?:เลี้ยง)?ยาก', why: '(?:เพราะ|เนื่องจาก)',
    need: 'ต้อง(?:ใช้|การ)ตู้(?:ปลา)?(?:ที่)?(?:มีความ)?ยาวอย่างน้อย ?LENGTH',
  },
}
const LINE_RE = Object.fromEntries(Object.entries(LINE).map(([lang, { rated, why, need }]) =>
  [lang, new RegExp(`${lang === 'th' ? '' : '(?<!\\p{L})'}(?:${rated} ?)?(?:${why})?${need.replace('LENGTH', LENGTH)}`, 'giu')])) as Record<WrittenLang | 'en', RegExp>
const cm = (n: string, unit: string) => Number(n.replace(',', '.')) * (/^(?:cm|ซม)/.test(unit) ? 1 : 100)
/** A tank for young fish is no adult's need: both rules leave the sentence be. */
const YOUNG: Record<WrittenLang | 'en', RegExp> = {
  en: /juvenile|young|sub-?adult|immature/i, vi: /chưa trưởng thành|còn nhỏ|cá (?:con|non)(?!\p{L})/iu, id: /belum dewasa|anakan|juvenil/iu,
  ms: /belum dewasa|anak ikan|juvenil/iu, th: /ยังไม่โต|ปลาเล็ก|วัยอ่อน/u,
}
/** The line as the end of a sentence of the page's own ("Chúng bơi nhiều nên cần bể dài ít nhất 90 cm"): cut, it would leave "Chúng bơi nhiều nên". */
const JOINED: Record<WrittenLang | 'en', RegExp> = {
  en: /(?<!\p{L})(?:and|so|but|then|that)$/iu, vi: /(?<!\p{L})(?:nên|và|nhưng|thì|bạn)$/iu, id: /(?<!\p{L})(?:dan|jadi|sehingga|maka|tetapi|anda)$/iu,
  ms: /(?<!\p{L})(?:dan|jadi|sehingga|maka|tetapi|anda)$/iu, th: /(?:จึง|และ|แต่|ก็|ว่า)$/u,
}
/** Whether a tank line at this place of its block is one to mend: too short for the adult, and not a young fish's. */
const slips = (block: string, at: number, n: string, unit: string, lang: WrittenLang | 'en', adult: number) =>
  tooShort(cm(n, unit), adult) && !YOUNG[lang].test(block.slice(0, at).split(/[.!?;>]/).at(-1)!)
const joined = (block: string, at: number, lang: WrittenLang | 'en') => JOINED[lang].test(block.slice(0, at).trimEnd())
const BLOCK = /<(li|p)(?:\s[^>]*)?>[\s\S]*?<\/\1>/g

/**
 * A section's text with that line cut where the tank it names is under twice the adult: the rating before it stays ("Độ khó:
 * 6/8 (khó)"), and a line that said nothing else goes whole. '' when the section said nothing else. One that ends a sentence
 * of the page's own stays, for a person (shortTanks).
 */
export const cutTankLine = (html: string, lang: WrittenLang | 'en', adult: number) => {
  const out = html.replace(BLOCK, block => {
    const cut = block.replace(LINE_RE[lang], (said, n: string, unit: string, at: number) =>
      (slips(block, at, n, unit, lang, adult) && !joined(block, at, lang) ? '\u0000' : said))
    if (cut === block) return block
    const left = cut.replace(/[\s,;–—-]*\u0000/g, '').replace(/\s*\(\s*\)/g, '').replace(/([.!?])\s*\.(?!\.)/g, '$1')
    const text = left.replace(/<[^>]+>/g, '').trim()
    return /\p{L}/u.test(text) && !/:\s*\.?$/.test(text) ? left : ''
  })
  return out === html ? html : out.replace(/<(ul|ol)>\s*<\/\1>/g, '')
}

const NUMBER = '(\\d+(?:[.,]\\d+)?)'
const SIZES = new RegExp(`${NUMBER}\\s*[×x]\\s*${NUMBER}(?:\\s*[×x]\\s*${NUMBER})?\\s*(?:cm|ซม)`, 'giu')
/** Per language: a tank; a least size; a need. */
const NEED: Record<WrittenLang, { tank: RegExp; least: RegExp; must: RegExp }> = {
  vi: { tank: /(?<!\p{L})(?:bể|đáy)(?!\p{L})/iu, least: /ít nhất|tối thiểu|nhỏ nhất/iu, must: /(?<!\p{L})(?:cần|phải)(?!\p{L})/iu },
  id: { tank: /akuarium/iu, least: /minim|setidaknya/iu, must: /butuh/iu },
  ms: { tank: /tangki|akuarium/iu, least: /minimum|sekurang-kurangnya/iu, must: /[pm]erlu/iu },
  th: { tank: /ตู้/u, least: /ขั้นต่ำ|อย่างน้อย/u, must: /ต้อง/u },
}
/**
 * The sentences that give a source's own tank size ("Bể 180 × 60 × 60 cm là mức tối thiểu") as what the fish needs, where
 * its longest side is under twice the adult: as the least it needs, or as a need with no word of how long the adult is.
 * Also a tank's length that ends a sentence of the page's own, which the sweep leaves.
 * Listed, not mended: a person writes the sentence again as what one source gives, with the adult's length beside it, and
 * fixes the part (schemas.ts Section.fixed).
 */
export function shortTanks(html: string, lang: WrittenLang, adult: number): string[] {
  const { tank, least, must } = NEED[lang]
  const beside = new RegExp(`(?<![\\d.,])${adult} ?(?:cm|ซม)`, 'u')
  const blocks = (html.match(BLOCK) ?? []).map(b => b.replace(/<[^>]+>/g, ''))
  const lines = blocks.flatMap(b => [...b.matchAll(LINE_RE[lang])].filter(m => slips(b, m.index, m[1]!, m[2]!, lang, adult) && joined(b, m.index, lang))
    .map(m => `${b.slice(0, m.index).split(/(?<=[.!?])\s/).at(-1)}${m[0]}`))
  return [...lines, ...blocks.flatMap(b => b.split(/(?<=[.!?])\s+(?=[\p{Lu}\d])/u)).filter(s =>
    tank.test(s) && (least.test(s) || (must.test(s) && !beside.test(s))) && !YOUNG[lang].test(s)
    && [...s.matchAll(SIZES)].some(m => tooShort(Math.max(...m.slice(1, 4).filter(Boolean).map(n => Number(n!.replace(',', '.')))), adult)))]
}
