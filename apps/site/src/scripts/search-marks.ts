/**
 * A word typed with its marks finds that word: "lọc" finds filters, not snakeheads ("cá lóc"), as the app's search does
 * (#1313). Pagefind folds every mark, so on 18 December "lọc" listed the snakeheads first and "rồng" (arowana) the algae
 * ("rong"). Its exact-marks search finds only words written so: a page is kept when that search has it too.
 *
 * Only a word with its tone counts: one still being typed ("nươc", "đia") and one without marks match as before, every
 * mark let go. If no page has the words as typed ("lõc"), the marks are let go too.
 */

/** Sắc, huyền, hỏi, ngã, nặng as combining marks. */
export const TONES = '\u0301\u0300\u0309\u0303\u0323'
const TONE = new RegExp(`[${TONES}]`)
/** A word ending in oa, oe or uy, with its tone on either vowel or none. */
const TWO_PLACES = new RegExp(`^(.*)([ou])([${TONES}]?)([aey])([${TONES}]?)$`, 'i')

/** The word with its tone on the other vowel, where Vietnamese is written both ways: "thuỷ" for "thủy", "hoà" for "hòa". */
function otherPlacement(word: string): string | undefined {
  const [, head = '', a = '', onA, b = '', onB] = TWO_PLACES.exec(word.normalize('NFD')) ?? []
  // One tone, on one of the two; the u of "quý" belongs to its q, and its tone has one place.
  if (!onA === !onB || /q$/i.test(head) || /u/i.test(a) !== /y/i.test(b)) return undefined
  return `${head}${a}${onB}${b}${onA}`.normalize('NFC')
}

/** The words as Pagefind cuts them: at spaces, anything between that isn't a letter or a digit let go ("vi-rút": "virút"). */
const wordsOf = (s: string) => s.split(/\s+/).map(w => w.replace(/[^\p{L}\p{M}\p{N}]/gu, '')).filter(Boolean)
export const toned = (w: string) => TONE.test(w.normalize('NFD'))
/** Every word typed has its tone: the exact-marks searches alone then say which pages stay and in what order (keepMarked). */
export const allToned = (query: string) => wordsOf(query).every(toned)

/**
 * What to ask the exact-marks search: the toned words as typed, then with each tone on the other vowel where it has one,
 * every mix of them, as a page has its own ("hoà" typed beside "thủy"): for the first three such words, so eight at most.
 *
 * "cá" is on nearly every page: 250,000 places to list, 2 s on a Mac, to leave out 15 pages of 6,473. So it is asked only
 * where it helps rank, among other words all with their tone ("cá cảnh"), not for "cá neon" or "thức ăn cho cá".
 */
export function markedQueries(query: string): string[] {
  const typed = wordsOf(query).map(w => w.normalize('NFC'))
  const ws = typed.filter(w => toned(w) && (w.toLowerCase() !== 'cá' || (typed.length > 1 && typed.every(toned))))
  let qs = ws.length ? [[] as string[]] : []
  for (const w of ws) {
    const other = qs.length < 8 ? otherPlacement(w) : undefined
    qs = [w, ...(other ? [other] : [])].flatMap(x => qs.map(q => [...q, x]))
  }
  return qs.map(q => q.join(' '))
}

/**
 * What to ask the exact-marks search to rank by, where a word has a mark but not all have a tone: each as typed, but "cá".
 * The normal search takes "sông" for "sống": on 19 December "cá sống chung" (fish that live together) opened on river fish.
 */
export function writtenQuery(query: string): string | undefined {
  const typed = wordsOf(query).map(w => w.normalize('NFC')), ws = typed.filter(w => w.toLowerCase() !== 'cá')
  const tells = ws.length > 1 || typed.length === 1 // "nuôi cá" is more than "nuôi"
  return tells && !typed.every(toned) && ws.some(w => /[À-ɏḀ-ỹ]/.test(w)) ? ws.join(' ') : undefined
}

type Found = { id: string; score: number }
/**
 * The normal search's results held to the marks typed: those the exact-marks searches (markedQueries) found too. None
 * left: the normal results, the marks let go.
 *
 * In the exact searches' order, the best first whichever spelling found it, when every word typed has its tone, as they
 * rank by those words alone. Else first those that `written` (writtenQuery) has, in its order, if they are half of them or
 * more. Fewer, and a word was typed without its marks: "thức an cho cá" has "an" on a fifth of its pages, not "ăn".
 */
export function keepMarked<T extends { id: string }>(query: string, normal: T[], exact: Found[][], written: Found[] = []): T[] {
  const place = new Map<string, number>()
  for (const r of exact.flat().sort((a, b) => b.score - a.score)) if (!place.has(r.id)) place.set(r.id, place.size)
  const marked = normal.filter(r => place.has(r.id)), kept = marked.length ? marked : normal
  if (marked.length && allToned(query)) return marked.sort((a, b) => place.get(a.id)! - place.get(b.id)!)
  const at = new Map(written.map((r, i) => [r.id, i])), typed = kept.filter(r => at.has(r.id))
  if (typed.length < kept.length / 2) return kept
  return [...typed.sort((a, b) => at.get(a.id)! - at.get(b.id)!), ...kept.filter(r => !at.has(r.id))]
}
