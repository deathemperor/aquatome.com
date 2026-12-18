import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, expect, test, vi } from 'vitest'
import { slow } from '@aq/schema/test-time'
import { closeIndexers, ok, searchIndex, writeSearch } from '../scripts/search-index'
import { openSearch, type Search } from './search-node'

// The site search took seconds on its commonest words: on 18 December "thức ăn cho cá" 3 to 5 s on a Mac, 16 s at a slow
// phone's speed. Pagefind 1.5.2's search went through every match again for each page it found, and without marks "cá"
// begins hundreds of words (cảnh, cao, cây), on nearly every page. 1.6.0's does not. The test content has too few pages to
// show it, so an index of the live site's size is made here, as the build makes the site's.
const PAGES = 6000
// The best of five tries, so a busy runner doesn't count. On GitHub's runner the three searches took 1.5.2's search 1,829 to
// 4,241 ms and 1.6.0's 39 to 62. Only ever lowered.
const LIMIT_MS = slow(500)
let pagefind: Search

beforeAll(async () => {
  const dir = await mkdtemp(join(tmpdir(), 'aq-search-speed-')), index = await searchIndex()
  const letters = [...'bcdghklmnpqrstvx']
  const words = Array.from({ length: 60 }, (_, i) => `ca${letters[i % 16]}${letters[Math.floor(i / 16)]}`).join(' ')
  for (let p = 0; p < PAGES; p++) ok(await index.addCustomRecord({ url: `/${p}/`, language: 'vi', content: `Thức ăn cho cá cảnh ${words} ${p}`, meta: { title: `Trang ${p}` } }))
  await writeSearch(index, dir)
  pagefind = await openSearch(dir, 'vi')
}, slow(120_000))
afterAll(async () => { vi.unstubAllGlobals(); await closeIndexers() })

test.each(['cá cảnh', 'cho cá', 'thức ăn cho cá'])('a search of common words on as many pages as the site has is quick: "%s"', async q => {
  await pagefind.preload(q) // its files first: the time is the engine's alone
  const ms: number[] = []
  for (let i = 0; i < 5; i++) {
    const t = performance.now()
    const { results } = await pagefind.search(q)
    ms.push(performance.now() - t)
    expect(results).toHaveLength(PAGES)
  }
  expect(Math.min(...ms), `the best of ${ms.map(Math.round).join(', ')} ms`).toBeLessThan(LIMIT_MS)
})
