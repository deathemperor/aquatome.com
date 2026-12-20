/** Letters only Vietnamese uses, or its words for fish and shrimp ("Cá Ping Pong – …", "Tép Blue Dream"): plain á, é… alone are Spanish and Portuguese too. */
export const isVietnamese = (s: string) => /[ăĩũạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹđơư]|(?<!\p{L})(cá|tép)(?!\p{L})/iu.test(s)

/**
 * A line in Vietnamese: its letters, or where it has only letters other languages share, one of its small words ("Hoa trên
 * thân cây", not "Barbe im Tiergarten Schönbrunn"); not English that names a place of ours ("Male specimen from Đồng Tháp
 * province"). The site's isVietnameseTitle (apps/site/src/lib/i18n.ts) reads a source's title by the same English words.
 */
const ENGLISH = new Set(['a', 'an', 'and', 'are', 'at', 'by', 'for', 'from', 'how', 'in', 'is', 'of', 'on', 'the', 'to', 'what', 'why', 'with', 'you', 'your'])
export const readsVietnamese = (s: string) => {
  if (!isVietnamese(s) && !/(?<!\p{L})(và|trên|trong|bông|cành|cây|cùng)(?!\p{L})/iu.test(s)) return false
  const words = s.split(/[^\p{L}]+/u).filter(Boolean)
  const marked = words.filter(w => /[^\x00-\x7f]/.test(w) || /^(cá|tép)$/i.test(w)).length
  return !(words.some(w => ENGLISH.has(w.toLowerCase())) && marked * 5 < words.length * 2)
}
/**
 * An album photo's caption, when it's ours: the album step writes one in Vietnamese for each photo it picks. A partner's
 * photo (`source`) comes with the partner's own words (a file's name, a Latin name, English; a Vietnamese forum's are not
 * ours either), and so does any other photo that step wrote nothing for.
 */
export const albumWords = (p: { caption?: string; source?: string }): string | undefined =>
  p.caption && !p.source && readsVietnamese(p.caption) ? p.caption : undefined

const VIETNAMESE_LETTER = /[ăĩũạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹđơư]/iu
/**
 * Another language's HTML with the Vietnamese names in it marked as Vietnamese: a run of capitalised words with a letter
 * only Vietnamese uses ("sungai Đồng Nai di Vietnam") goes in `<span lang="vi">`, so screen readers say it as Vietnamese
 * and the check for Vietnamese left on Indonesian and Thai pages (e2e invariants) passes over it. Vietnamese left
 * untranslated has lower-case Vietnamese words ("bể thủy sinh", "Hướng dẫn cách …"), which stay unmarked and still show.
 */
export function markVietnameseNames(html: string): string {
  let inVi = 0 // inside a span already marked Vietnamese (its own spans counted, to find its end)
  return html.split(/(<[^>]*>)/).map(part => {
    if (part.startsWith('<')) {
      if (/^<span\b/i.test(part) && (inVi || /\slang="vi"/.test(part))) inVi++
      else if (inVi && /^<\/span>/i.test(part)) inVi--
      return part
    }
    return inVi ? part : part.replace(/\p{Lu}[\p{L}\p{M}]*(?:[ \u00a0]+\p{Lu}[\p{L}\p{M}]*)*/gu, run => (VIETNAMESE_LETTER.test(run) ? `<span lang="vi">${run}</span>` : run))
  }).join('')
}

/** The five tone marks, decomposed: huyền, sắc, ngã, hỏi, nặng. */
const TONE = '[\u0300\u0301\u0303\u0309\u0323]'
/** The vowel pairs the old and new placings mark on different vowels: oa, oe and uy ("hòa", "hoà"; "khỏe", "khoẻ"; "thủy", "thuỷ"). */
const PLACED = new RegExp(`o(${TONE})([ae])|u(${TONE})y`, 'gu')
/**
 * One key for a Vietnamese name in the old tone placing or the new: "Oxy hoà tan" and "Oxy hòa tan" are one name, as are
 * "thuỷ" and "thủy" (the chief of staff, 19 Nov 2026, after "Oxy hoà tan" came back as Oxy hòa tan's other name). Only those
 * pairs' mark moves, so another language's accents keep their places ("público" and "publicó" stay two: Codex, 19 Nov
 * 2026). Case folded; every other mark stays where it is, so "hóa" and "hoa", "ô" and "o", "đ" and "d" stay apart.
 */
export const toneKey = (s: string) => s.normalize('NFD').toLowerCase().replace(PLACED, (_, t1: string | undefined, v: string | undefined, t2: string | undefined) => (t1 ? `o${v}${t1}` : `uy${t2}`)).normalize('NFC')

/**
 * Two names a reader can't tell apart get the same key: the tank-mates picker's folding (accents off, đ → d, lower case,
 * punctuation dropped; Thai keeps its marks) with the spaces dropped too, since Thai writes one name with or without them
 * ("อนูเบียสนานา", "อนูเบียส นานา").
 */
export const nameKey = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[đĐ]/g, 'd').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, '')
