import { TONES, toned } from './search-marks'

/** How many of Pagefind's best results are looked at for the pages named what was searched for. */
export const NAMED_WINDOW = 20

/** A word without its accents, lower case: "Đá" is "da". The search page folds with it too. */
export const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/gi, 'd').toLowerCase()
/** A name as a reader types it: no accents, no leading "cá", nothing in brackets ("Cá betta (cá xiêm)" → "betta"). */
const nameKey = (s: string) => fold(s).replace(/\([^)]*\)/g, ' ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().replace(/^ca /, '')

const ALL_TONES = new RegExp(`[${TONES}]`, 'g')
/** A word with its tone last, wherever it was written: "thuỷ" and "thủy" are one. */
const toneLast = (w: string) => { const d = w.normalize('NFD'); return d.replace(ALL_TONES, '') + (d.match(ALL_TONES) ?? []).join('') }
/** A word typed with its tone is that word (search-marks.ts), one typed without is any that has its letters. */
const same = (typed: string, word: string) => toned(typed) ? toneLast(typed) === toneLast(word) : fold(typed) === fold(word)
const wordsOf = (s: string) => s.toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean)
/**
 * The parts of a page's names that stand by themselves: one name, or what stands between two marks in a title. "Trồng dương
 * xỉ Java: đèn, nhiệt độ, pH" isn't named "độ pH".
 */
const partsOf = (names: string) => names.split(/[,;:!?()–—]/).map(wordsOf)

/**
 * Pagefind's results with the pages named exactly what was searched for first: by their title or one of their other
 * names (`aka`, comma-separated). The rest keep Pagefind's order. Pagefind ranks short pages up, so a fish's varieties
 * outrank the fish itself ("bảy màu": Bảy màu koi before Cá bảy màu), and near-equal scores flip on any change
 * ("neon": the neon goby by 35.41 to 35.32 over the neon tetra, whose other names include "Cá neon").
 *
 * Next, the pages whose name holds every word typed, whole. Pagefind also counts a word that only begins with the one
 * typed, and "Cách trồng cây cho ly… hậu cảnh" came first for "cá cảnh" (18 December). Not in Thai, whose words have no
 * spaces between them to tell them by.
 */
export function namedFirst<T extends { meta: Record<string, string | undefined> }>(query: string, docs: T[]): T[] {
  const q = nameKey(query), typed = wordsOf(query)
  if (!q) return docs
  const rank = ({ meta: { title = '', aka = '' } }: T) =>
    [title, ...aka.split(',')].some(n => nameKey(n) === q) ? 0
    : !/[\u0E00-\u0E7F]/.test(query) && partsOf(`${title},${aka}`).some(part => typed.every(t => part.some(w => same(t, w)))) ? 1
    : 2
  return [0, 1, 2].flatMap(r => docs.filter(d => rank(d) === r))
}

/** A name as the index's filter has it (layouts/Browse.astro): in plain letters, as Thai ones would be cut into words (thai-words.ts). */
export const nameFilter = (name: string) => encodeURIComponent(nameKey(name))
/**
 * Which pages' own name is what was searched for, wherever the search has them: the pages of Browse.astro, which are lists,
 * terms and kinds of equipment. Such a page is long or has its name once, and comes far behind the fish that share a word:
 * on 19 December "tép" (shrimp) had its own list 46th, "corydoras" 57th and "ตู้ปลา" (fish tank) 40th.
 */
export async function pagesNamed(pagefind: { search: (q: null, o: object) => Promise<{ results: { id: string }[] }> }, query: string): Promise<Set<string>> {
  return new Set((await pagefind.search(null, { filters: { name: nameFilter(query) } })).results.map(r => r.id))
}
/**
 * The results with the pages in `named` among the best that namedFirst looks at: last there, so a fish of that name in
 * Pagefind's best stays before them ("betta" is the fish, and its genus's list too).
 */
export function withinReach<T extends { id: string }>(hits: T[], named: Set<string>): T[] {
  const late = hits.slice(NAMED_WINDOW).filter(h => named.has(h.id)).slice(0, 5), near = NAMED_WINDOW - late.length
  return [...hits.slice(0, near), ...late, ...hits.slice(near).filter(h => !late.includes(h))]
}
