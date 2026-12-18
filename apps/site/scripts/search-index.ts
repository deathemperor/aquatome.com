// Post-build: dist/pagefind, what the site search asks (pages/tim-kiem): the index made by Pagefind 1.5.2 (the dependency
// `pagefind-index`), the files that search it by 1.6.0 (`pagefind`), each as its maker ships it.
// 1.5.2's own search takes seconds on the commonest words. 1.6.0's index cuts Thai into words a new way, which the browser
// doesn't cut the typed words by: it found 5 of the 40 pages about the discus (18 December). Pagefind doesn't promise that
// one release reads the other's index, and says so in the browser's console at a page's first search (console.warn);
// test/search-pages.test.ts and test/search-speed.test.ts hold it. Once one release does both well, `pagefind` alone makes
// both.
import { readdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { close as closeSearch, createIndex as newSearch, type PagefindIndex } from 'pagefind'
import { close as closeIndex, createIndex } from 'pagefind-index'

/** The files that search, among those an index comes with. */
export const SEARCH_FILE = /^(?:pagefind\.js|pagefind-worker\.js|wasm\.[\w-]+\.pagefind)$/
/** What Pagefind answered, or its errors thrown: it never throws them itself. */
export const ok = <T extends { errors: string[] }>(r: T): T => { if (r.errors.length) throw new Error(`pagefind: ${r.errors.join('; ')}`); return r }

/** Ends both releases' indexers, which otherwise run beside this process until it does. */
export const closeIndexers = () => Promise.all([closeIndex(), closeSearch()])

/** An empty index, its pages to be added. */
export const searchIndex = async (make: typeof createIndex = createIndex) => ok(await make()).index!

/** Writes an index to a folder, then over its maker's own search files those of the release that searches it. */
export async function writeSearch(index: PagefindIndex, outputPath: string): Promise<void> {
  ok(await index.writeFiles({ outputPath }))
  // A release hands its files out only beside an index, a language's own among them: one word in each language.
  const { languages } = JSON.parse(await readFile(join(outputPath, 'pagefind-entry.json'), 'utf8')) as { languages: Record<string, unknown> }
  const one = await searchIndex(newSearch)
  for (const language of Object.keys(languages)) ok(await one.addCustomRecord({ url: `/${language}/`, content: 'x', language }))
  const files = ok(await one.getFiles()).files.filter(f => SEARCH_FILE.test(f.path))
  const left = (await readdir(outputPath)).filter(f => SEARCH_FILE.test(f) && !files.some(x => x.path === f))
  if (left.length) throw new Error(`pagefind: the index's own release would still search with ${left.join(', ')}`)
  for (const f of files) await writeFile(join(outputPath, f.path), f.content)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dist = 'dist', index = await searchIndex()
  const { page_count } = ok(await index.addDirectory({ path: dist }))
  if (!page_count) throw new Error(`pagefind: no pages in ${dist}`)
  await writeSearch(index, join(dist, 'pagefind'))
  console.log(`search: ${page_count} pages indexed`)
  await closeIndexers()
}
