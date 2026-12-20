import { allToned, keepMarked, markedQueries, writtenQuery } from './search-marks'
import { pagesNamed, withinReach } from './search-rank'

type Found = { id: string; score: number }
/** Pagefind's browser API, the parts the search page asks of it. */
export type Engine<H extends Found> = { options: (o: object) => Promise<void>; search: (q: string | null, o?: object) => Promise<{ results: H[] }> }

/** Not a list's later pages (scripts/search-index.ts). */
export const NOT_LATER = { filters: { not: { later: '1' } } }

/**
 * A list's later pages, read for each search: the index the page asks may have been loaded anew since the last one, and
 * a filter alone loads no page (182 pages in 1 ms on the live site, 19 December, once the index is loaded).
 */
const laterPages = async (pf: Engine<Found>) => new Set((await pf.search(null, { filters: { later: '1' } })).results.map(h => h.id))

/**
 * The exact-marks searches' pages, best first whichever spelling found them (as keepMarked orders them), a list's later
 * pages left out.
 */
export function onlyMarked<H extends Found>(exact: H[][], left: Set<string>): H[] {
  const seen = new Set<string>()
  return exact.flat().sort((a, b) => b.score - a.score).filter(r => !left.has(r.id) && !seen.has(r.id) && !!seen.add(r.id))
}

/**
 * The pages found for `q`, in the order the search page lists them. `current` says whether this search is still the
 * one asked for: once it isn't, nothing more is asked of the index.
 *
 * Where every word typed has its tone, the page keeps only the pages the exact-marks searches found, in their order
 * (keepMarked), and the normal search, which lets the marks go, has every one of them. So those are asked alone, and
 * the normal search only when they find no page outside a list's later pages. For the commonest words each search goes
 * through nearly every page: on 19 December "bể cá" missed the live check's 2 s twice on GitHub's runner (2.0 to
 * 2.3 s), its two searches 5,000 pages each.
 */
export async function findPages<H extends Found>(pf: Engine<H>, q: string, current: () => boolean): Promise<H[]> {
  // Composed: Pagefind ranks a word typed decomposed (its tone its own character, as some keyboards type it) otherwise.
  q = q.normalize('NFC')
  const asked = markedQueries(q), typed = writtenQuery(q)
  let marked: H[][] | undefined
  if (asked.length && allToned(q)) {
    const left = await laterPages(pf)
    marked = await exactly(pf, asked, current)
    const kept = onlyMarked(marked, left)
    if (kept.length && current()) return withinReach(kept, await pagesNamed(pf, q))
  }
  if (!current()) return []
  const { results } = await pf.search(q, NOT_LATER)
  // Pagefind says nothing of a list of pages it couldn't load, and finds none: asked for every page, it has none then.
  if (!results.length && !(await pf.search(null)).results.length) throw new Error('no pages in the index')
  let written: H[] = []
  if ((asked.length || typed) && current()) {
    marked ??= await exactly(pf, asked, current)
    if (typed && current()) written = (await exactly(pf, [typed], current))[0] ?? []
  }
  const kept = keepMarked(q, results, marked ?? [], written)
  return kept.length && current() ? withinReach(kept, await pagesNamed(pf, q)) : kept
}

/**
 * The exact-marks search for each of `qs`. Whether marks count is set for the whole search, so one search waits for the
 * last (the page's turn), and a second Pagefind instance won't do: started beside the first, its engine can replace the
 * first one's, which then ranks without our weights (4 of 170 tries).
 */
async function exactly<H extends Found>(pf: Engine<H>, qs: string[], current: () => boolean): Promise<H[][]> {
  const found: H[][] = []
  await pf.options({ exactDiacritics: true })
  try {
    for (const q of qs) if (current()) found.push((await pf.search(q)).results)
  }
  finally { await pf.options({ exactDiacritics: false }) }
  return found
}
