/**
 * A word typed with its marks finds that word: "lọc" finds filters, not snakeheads ("cá lóc"), as the app's search does
 * (#1313). Pagefind folds every mark, so on 18 December "lọc" listed the snakeheads first and "rồng" (arowana) the algae
 * ("rong"). Its exact-marks search finds only words written so: a page is kept when that search has it too.
 *
 * Only a word with its tone counts: one still being typed ("nươc", "đia") and one without marks match as before, every
 * mark let go. If no page has the words as typed ("lõc"), the marks are let go too.
 */

/** Sắc, huyền, hỏi, ngã, nặng as combining marks. */
const TONE = /[\u0301\u0300\u0309\u0303\u0323]/u

/** The word with its tone on the other vowel, where Vietnamese is written both ways: "thuỷ" for "thủy", "hoà" for "hòa". */
function otherPlacement(word: string): string | undefined {
  const d = word.normalize('NFD'), tone = d.match(TONE)![0]
  // oa, oe and uy at the word's end; the u of "quý" belongs to its q, and its tone has one place.
  const m = /^(.*)(o|u)(a|e|y)$/iu.exec(d.replace(tone, ''))
  if (!m || /q$/iu.test(m[1]!) || (m[2]!.toLowerCase() === 'u') !== (m[3]!.toLowerCase() === 'y')) return undefined
  const [, head, a, b] = m
  const first = `${head}${a}${tone}${b}`
  return (d === first ? `${head}${a}${b}${tone}` : first).normalize('NFC')
}

const wordsOf = (s: string) => s.match(/[\p{L}\p{M}\p{N}]+/gu) ?? []
const toned = (w: string) => TONE.test(w.normalize('NFD'))

/** What to ask the exact-marks search: the toned words as typed, then with each tone on the other vowel where it has one. */
export function markedQueries(query: string): string[] {
  const ws = wordsOf(query).filter(toned).map(w => w.normalize('NFC'))
  if (!ws.length) return []
  const other = ws.map(w => otherPlacement(w) ?? w)
  return other.join(' ') === ws.join(' ') ? [ws.join(' ')] : [ws.join(' '), other.join(' ')]
}

/**
 * The normal search's results held to the marks typed: those the exact-marks searches (markedQueries) found too. In the
 * exact search's order when every word typed has its tone, as it ranks by those words alone; else in the normal order,
 * which weighs every word. None left: the normal results, the marks let go.
 */
export function keepMarked<T extends { id: string }>(query: string, normal: T[], exact: { id: string }[][]): T[] {
  const place = new Map<string, number>()
  for (const r of exact.flat()) if (!place.has(r.id)) place.set(r.id, place.size)
  const kept = normal.filter(r => place.has(r.id))
  if (!kept.length) return normal
  return wordsOf(query).every(toned) ? kept.sort((a, b) => place.get(a.id)! - place.get(b.id)!) : kept
}
