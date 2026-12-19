import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, expect, test, vi } from 'vitest'
import { slow } from '@aq/schema/test-time'
import { closeIndexers, ok, searchIndex, writeSearch } from '../scripts/search-index'
import { findPages, NOT_LATER, type Engine } from '../src/scripts/search-find'
import { keepMarked, markedQueries, writtenQuery } from '../src/scripts/search-marks'
import { nameFilter, pagesNamed, withinReach } from '../src/scripts/search-rank'
import { openSearch } from './search-node'

type R = { id: string; score: number }
/** A stand-in for Pagefind that answers from a table and writes down every search asked of it. */
function counting(normal: Record<string, R[]>, exact: Record<string, R[]>, later: string[] = []) {
  const asked: string[] = []
  let marks = false
  const pf: Engine<R> = {
    options: async o => { if ('exactDiacritics' in o) marks = !!(o as { exactDiacritics: boolean }).exactDiacritics },
    search: async (q, o) => {
      const f = (o as { filters?: Record<string, unknown> } | undefined)?.filters
      asked.push(q === null ? `pages ${JSON.stringify(f ?? {})}` : `${marks ? 'exact' : 'normal'} "${q}"${f ? ' not later' : ''}`)
      if (q === null) return { results: f && 'later' in f ? later.map(id => ({ id, score: 0 })) : f ? [] : [{ id: 'any', score: 0 }] }
      return { results: (marks ? exact[q] : normal[q]) ?? [] }
    },
  }
  return { pf, asked }
}
const r = (id: string, score: number): R => ({ id, score })

test('every word with its tone: the exact-marks search alone, no search of every page that lets the marks go', async () => {
  const { pf, asked } = counting({ 'bể cá': [r('a', 9), r('b', 8), r('c', 7), r('x', 6)] }, { 'bể cá': [r('c', 9), r('l', 8), r('a', 7), r('b', 1)] }, ['l'])
  expect((await findPages(pf, 'bể cá', () => true)).map(h => h.id)).toEqual(['c', 'a', 'b'])
  expect(asked).toEqual(['pages {"later":"1"}', 'exact "bể cá"', `pages {"name":"${nameFilter('bể cá')}"}`])
  // A list's later pages are read once for each index.
  asked.length = 0
  await findPages(pf, 'bể cá', () => true)
  expect(asked).toEqual(['exact "bể cá"', `pages {"name":"${nameFilter('bể cá')}"}`])
})

test('every word with its tone and no page written so: the search that lets the marks go, the exact one not asked twice', async () => {
  const { pf, asked } = counting({ 'lõc': [r('a', 2), r('b', 1)] }, {})
  expect((await findPages(pf, 'lõc', () => true)).map(h => h.id)).toEqual(['a', 'b'])
  expect(asked.filter(a => a.startsWith('exact'))).toEqual(['exact "lõc"'])
  expect(asked).toContain('normal "lõc" not later')
})

test('a word without its tone: both searches, as before', async () => {
  const { pf, asked } = counting({ 'thức ăn cho cá': [r('a', 2), r('b', 1)] }, { 'thức': [r('b', 3), r('a', 2)], 'thức ăn cho': [r('b', 3)] })
  await findPages(pf, 'thức ăn cho cá', () => true)
  expect(asked.slice(0, 3)).toEqual(['normal "thức ăn cho cá" not later', 'exact "thức"', 'exact "thức ăn cho"'])
})

test('a search no longer the one asked for asks nothing more', async () => {
  const { pf, asked } = counting({ 'bể cá': [r('a', 1)] }, { 'bể cá': [r('a', 1)] })
  let now = true
  const done = findPages(pf, 'bể cá', () => now)
  now = false
  expect(await done).toEqual([])
  expect(asked.filter(a => !a.startsWith('pages'))).toEqual([])
})

// On a real index: the list and its order as the page had them with two searches (the normal one, then the exact one).
const PAGES = [
  ...Array.from({ length: 60 }, (_, i) => `Bể cá ${i}: nuôi cá cảnh trong bể kính, ${'cá '.repeat(i % 7)}`),
  ...Array.from({ length: 40 }, (_, i) => `Cả bể ${i}: cà, ca, cạ và bê, ${'be '.repeat(i % 5)}cá`),
  ...Array.from({ length: 30 }, (_, i) => `Cá rồng ${i} và rong, ${'rồng '.repeat(i % 4)}bể thủy sinh, hoà`),
  ...Array.from({ length: 30 }, (_, i) => `Lọc ${i}: cá lóc, lọc thùng, ${'lọc '.repeat(i % 3)}thuỷ sinh, hòa`),
]
let pf: Engine<R>
beforeAll(async () => {
  const dir = await mkdtemp(join(tmpdir(), 'aq-search-find-')), index = await searchIndex()
  for (const [i, content] of PAGES.entries()) {
    ok(await index.addCustomRecord({ url: `/${i}/`, language: 'vi', content, meta: { title: `Trang ${i}` }, filters: i % 9 === 4 ? { later: ['1'] } : {} }))
  }
  await writeSearch(index, dir)
  pf = await openSearch(dir, 'vi') as unknown as Engine<R>
  await pf.options({ excerptLength: 24, ranking: { metaWeights: { title: 5, aka: 5, description: 0, full_description: 0 } }, exactDiacritics: false })
}, slow(60_000))
afterAll(async () => { vi.unstubAllGlobals(); await closeIndexers() })

/** The page's search before 19 December: the normal search, then the exact-marks ones, then keepMarked. */
async function twoSearches(q: string): Promise<string[]> {
  const normal = (await pf.search(q, NOT_LATER)).results, asked = markedQueries(q), typed = writtenQuery(q), marked: R[][] = []
  let written: R[] = []
  if (asked.length || typed) {
    await pf.options({ exactDiacritics: true })
    for (const m of asked) marked.push((await pf.search(m)).results)
    if (typed) written = (await pf.search(typed)).results
    await pf.options({ exactDiacritics: false })
  }
  const kept = keepMarked(q, normal, marked, written)
  return (kept.length ? withinReach(kept, await pagesNamed(pf, q)) : kept).map(h => h.id)
}

test.each(['bể cá', 'cá cảnh', 'rồng', 'cá rồng', 'lọc', 'bể thủy sinh', 'thuỷ sinh', 'hoà', 'lõc', 'cả bể', 'nuôi cá', 'cá'])('on a real index, "%s" lists the same pages in the same order', async q => {
  const before = await twoSearches(q)
  expect(before.length, 'a search the test content answers').toBeGreaterThan(0)
  expect((await findPages(pf, q, () => true)).map(h => h.id)).toEqual(before)
})
