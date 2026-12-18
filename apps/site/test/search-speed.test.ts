import { readFileSync } from 'node:fs'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { close, createIndex } from 'pagefind'
import { afterAll, beforeAll, expect, test, vi } from 'vitest'

// The site search took seconds on its commonest words: on 18 December "thức ăn cho cá" 3 to 5 s on a Mac, 16 s at a slow
// phone's speed. Pagefind 1.5.2 went through every match again for each page it found, and without marks "cá" begins
// hundreds of words (cảnh, cao, cây), on nearly every page. 1.6.0 does not. The test content has too few pages to show
// it, so an index of the live site's size is made here, with the Pagefind the build uses, and asked by the engine that
// Pagefind puts beside it.
const PAGES = 6000
// The best of five tries, so a busy runner doesn't count. On that Mac 1.5.2 took 1,450 ms and 1.6.0 46. Only ever lowered.
const LIMIT_MS = 500

type Search = { options(o: object): Promise<void>; preload(q: string): Promise<void>; search(q: string): Promise<{ results: unknown[] }> }
let pagefind: Search

beforeAll(async () => {
  const dir = await mkdtemp(join(tmpdir(), 'aq-search-speed-'))
  const { index } = await createIndex()
  const letters = [...'bcdghklmnpqrstvx']
  const words = Array.from({ length: 60 }, (_, i) => `ca${letters[i % 16]}${letters[Math.floor(i / 16)]}`).join(' ')
  for (let p = 0; p < PAGES; p++) await index!.addCustomRecord({ url: `/${p}/`, language: 'vi', content: `Thức ăn cho cá cảnh ${words} ${p}`, meta: { title: `Trang ${p}` } })
  await index!.writeFiles({ outputPath: dir })
  vi.stubGlobal('fetch', async (u: string | URL) => {
    const at = String(u).replace(/\?.*$/, '')
    return new Response(readFileSync(at.startsWith('file:') ? fileURLToPath(at) : at))
  })
  pagefind = await import(/* @vite-ignore */ pathToFileURL(join(dir, 'pagefind.js')).href) as Search
  await pagefind.options({ basePath: `${dir}/` })
}, 120_000)
afterAll(async () => { vi.unstubAllGlobals(); await close() })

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
