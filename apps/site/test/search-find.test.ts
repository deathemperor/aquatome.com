import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, expect, test, vi } from 'vitest'
import { slow } from '@aq/schema/test-time'
import { closeIndexers, ok, searchIndex, writeSearch } from '../scripts/search-index'
import { findPages, NOT_LATER, type Engine } from '../src/scripts/search-find'
import { allToned, keepMarked, markedQueries, writtenQuery } from '../src/scripts/search-marks'
import { nameFilter, pagesNamed, withinReach } from '../src/scripts/search-rank'
import { openSearch } from './search-node'

type R = { id: string; score: number }
/**
 * A stand-in for Pagefind that answers from a table and writes down every search asked of it. `index.later` is a list's
 * later pages, `index.pages` whether it has any page, and `index.fails` a search it throws on.
 */
function counting(normal: Record<string, R[]>, exact: Record<string, R[]>, later: string[] = []) {
  const asked: string[] = [], index = { later, pages: true, fails: '', marks: false }
  const pf: Engine<R> = {
    options: async o => { if ('exactDiacritics' in o) index.marks = !!(o as { exactDiacritics: boolean }).exactDiacritics },
    search: async (q, o) => {
      const f = (o as { filters?: Record<string, unknown> } | undefined)?.filters
      const what = q === null ? `pages ${JSON.stringify(f ?? {})}` : `${index.marks ? 'exact' : 'normal'} "${q}"${f ? ' not later' : ''}`
      asked.push(what)
      if (what === index.fails) throw new Error(`${what} failed`)
      if (q === null) return { results: f && 'later' in f ? index.later.map(id => ({ id, score: 0 })) : f || !index.pages ? [] : [{ id: 'any', score: 0 }] }
      return { results: (index.marks ? exact[q] : normal[q]) ?? [] }
    },
  }
  return { pf, asked, index }
}
const r = (id: string, score: number): R => ({ id, score })

test('every word with its tone: the exact-marks search alone, no search of every page that lets the marks go', async () => {
  const { pf, asked } = counting({ 'bể cá': [r('a', 9), r('b', 8), r('c', 7), r('x', 6)] }, { 'bể cá': [r('c', 9), r('l', 8), r('a', 7), r('b', 1)] }, ['l'])
  expect((await findPages(pf, 'bể cá', () => true)).map(h => h.id)).toEqual(['c', 'a', 'b'])
  expect(asked).toEqual(['pages {"later":"1"}', 'exact "bể cá"', `pages {"name":"${nameFilter('bể cá')}"}`])
})

test('a list\'s later pages are read for each search: the index loaded anew after a deploy may have others', async () => {
  const { pf, index } = counting({ 'bể cá': [r('a', 9), r('c', 7)] }, { 'bể cá': [r('c', 9), r('a', 7)] }, [])
  expect((await findPages(pf, 'bể cá', () => true)).map(h => h.id)).toEqual(['c', 'a'])
  index.later = ['c']
  expect((await findPages(pf, 'bể cá', () => true)).map(h => h.id)).toEqual(['a'])
  // A read that failed is not kept for the next search.
  index.fails = 'pages {"later":"1"}'
  await expect(findPages(pf, 'bể cá', () => true)).rejects.toThrow('failed')
  index.fails = ''
  expect((await findPages(pf, 'bể cá', () => true)).map(h => h.id)).toEqual(['a'])
})

test('whether marks count is back off after a search, and after one that failed', async () => {
  const { pf, index } = counting({ 'bể cá': [r('a', 9)] }, { 'bể cá': [r('a', 9)] })
  await findPages(pf, 'bể cá', () => true)
  expect(index.marks).toBe(false)
  index.fails = 'exact "bể cá"'
  await expect(findPages(pf, 'bể cá', () => true)).rejects.toThrow('failed')
  expect(index.marks).toBe(false)
})

test('an index with no page says so, whichever way the search went', async () => {
  for (const q of ['bể cá', 'thuc an']) {
    const { pf, index } = counting({}, {})
    index.pages = false
    await expect(findPages(pf, q, () => true), q).rejects.toThrow('no pages in the index')
  }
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

test('a Thai, Indonesian or Malay query has none of Vietnamese\'s tones: the normal search alone, as before', async () => {
  // Thai's own tone marks (ไม้, น้ำ, ตู้) are not Vietnamese's.
  for (const q of ['ไม้น้ำ', 'ตู้ปลา', 'ปลากัด', 'ikan cupang', 'tanaman air', 'ikan laga', 'pokok air']) {
    const { pf, asked } = counting({ [q]: [r('a', 2), r('b', 1)] }, {})
    expect(markedQueries(q), q).toEqual([])
    expect(writtenQuery(q), q).toBeUndefined()
    expect((await findPages(pf, q, () => true)).map(h => h.id), q).toEqual(['a', 'b'])
    expect(asked[0], q).toBe(`normal "${q}" not later`)
    expect(asked.filter(a => a.startsWith('exact') || a.includes('later"')), q).toEqual([])
  }
})

test('a search no longer the one asked for asks nothing more', async () => {
  const { pf, asked } = counting({ 'bể cá': [r('a', 1)] }, { 'bể cá': [r('a', 1)] })
  let now = true
  const done = findPages(pf, 'bể cá', () => now)
  now = false
  expect(await done).toEqual([])
  expect(asked.filter(a => !a.startsWith('pages'))).toEqual([])
  // Replaced once the exact-marks search has answered: no search of every page, and no names read.
  for (const q of ['bể cá', 'lõc']) {
    const late = counting({ 'bể cá': [r('a', 1)], 'lõc': [r('a', 1)] }, { 'bể cá': [r('a', 1)] })
    expect(await findPages(late.pf, q, () => !late.asked.some(a => a.startsWith('exact'))), q).toEqual([])
    expect(late.asked.filter(a => a.startsWith('normal') || a.includes('"name"')), q).toEqual([])
  }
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
  // What the one search rests on: each page the exact-marks searches find, but a list's later pages, the normal one has.
  if (!markedQueries(q).length || !allToned(q)) return
  const later = new Set((await pf.search(null, { filters: { later: '1' } })).results.map(h => h.id))
  const normal = new Set((await pf.search(q, NOT_LATER)).results.map(h => h.id))
  await pf.options({ exactDiacritics: true })
  try {
    for (const m of markedQueries(q)) for (const h of (await pf.search(m)).results) if (!later.has(h.id)) expect(normal.has(h.id), `"${m}": ${h.id}`).toBe(true)
  }
  finally { await pf.options({ exactDiacritics: false }) }
})
