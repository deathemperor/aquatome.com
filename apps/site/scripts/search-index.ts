// Post-build: dist/pagefind, what the site search asks (pages/tim-kiem): the index made by Pagefind 1.5.2 (the dependency
// `pagefind-index`), the files that search it by 1.6.0 (`pagefind`), each as its maker ships it.
// 1.5.2's own search takes seconds on the commonest words. 1.6.0's index cuts Thai into words a new way, which the browser
// doesn't cut the typed words by: it found 5 of the 40 pages about the discus (18 December). Pagefind doesn't promise that
// one release reads the other's index, and says so in the browser's console once a visit (console.warn);
// test/search-pages.test.ts and test/search-speed.test.ts hold it. Once one release does both well, `pagefind` alone makes
// both.
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { LANGS } from '@aq/schema/langs'
import { createIndex as newSearch, type PagefindIndex } from 'pagefind'
import { createIndex } from 'pagefind-index'

const SEARCH_FILE = /^(?:pagefind\.js|pagefind-worker\.js|wasm\.[\w-]+\.pagefind)$/
const ok = <T extends { errors: string[] }>(r: T): T => { if (r.errors.length) throw new Error(`pagefind: ${r.errors.join('; ')}`); return r }

/** An empty index, its pages to be added. */
export const searchIndex = async (make: typeof createIndex = createIndex) => ok(await make()).index!

/** Writes an index to a folder, then over its maker's own search files those of the release that searches it. */
export async function writeSearch(index: PagefindIndex, outputPath: string): Promise<void> {
  ok(await index.writeFiles({ outputPath }))
  await writeSearchFiles(outputPath)
}

export async function writeSearchFiles(outputPath: string, release: typeof createIndex = newSearch): Promise<void> {
  // A release hands them out only beside an index, a language's own among them: one word in each language.
  const one = await searchIndex(release)
  for (const language of LANGS) ok(await one.addCustomRecord({ url: '/', content: 'x', language }))
  for (const f of ok(await one.getFiles()).files) if (SEARCH_FILE.test(f.path)) await writeFile(join(outputPath, f.path), f.content)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dist = 'dist', index = await searchIndex()
  const { page_count } = ok(await index.addDirectory({ path: dist }))
  await writeSearch(index, join(dist, 'pagefind'))
  console.log(`search: ${page_count} pages indexed`)
  process.exit(0) // each release's indexer runs beside this until it ends
}
