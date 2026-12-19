// Post-build: dist/pagefind, what the site search asks (pages/tim-kiem): the index made by Pagefind 1.5.2 (the dependency
// `pagefind-index`), the files that search it by 1.6.0 (`pagefind`), each as its maker ships it.
// 1.5.2's own search takes seconds on the commonest words. 1.6.0's index cuts Thai into words a new way, which the browser
// doesn't cut the typed words by: it found 5 of the 40 pages about the discus (18 December). 1.5.2's does too, less often, so
// the Thai pages go in already cut (src/scripts/thai-words.ts). Pagefind doesn't promise that one release reads the other's
// index, and says so in the browser's console at a page's first search (console.warn); test/search-pages.test.ts and
// test/search-speed.test.ts hold it. Once one release does both well, `pagefind` alone makes both.
import { glob, mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { close as closeSearch, createIndex as newSearch, type PagefindIndex } from 'pagefind'
import { close as closeIndex, createIndex } from 'pagefind-index'
import { cutThai } from '../src/scripts/thai-words.ts'
import { listParent } from '../worker/paths.ts'

/** The files that search, among those an index comes with. */
export const SEARCH_FILE = /^(?:pagefind\.js|pagefind-worker\.js|wasm\.[\w-]+\.pagefind)$/
/** What Pagefind answered, or its errors thrown: it never throws them itself. */
export const ok = <T extends { errors: string[] }>(r: T): T => { if (r.errors.length) throw new Error(`pagefind: ${r.errors.join('; ')}`); return r }

/** Ends both releases' indexers, which otherwise run beside this process until it does. */
export const closeIndexers = () => Promise.all([closeIndex(), closeSearch()])

/** An empty index, its pages to be added. */
export const searchIndex = async (make: typeof createIndex = createIndex) => ok(await make()).index!

/**
 * The built site's pages into an index, and how many. Thai's go in as `tha`, Thai's other code: Pagefind cuts the text of a
 * page in `th` by its own word list, and takes the words of one in `tha` as they stand.
 * A list's later pages (/nhom/catfish/trang/15/) go in marked `later`, and the search page asks for results without them: all
 * they hold is the names of other pages, and on 19 December nine of the first ten results for "ikan hias" (pet fish) were
 * such pages. Left out instead, their words would leave too, and the order of other searches change with them.
 */
export async function addPages(index: PagefindIndex, dist: string): Promise<number> {
  const others = (await readdir(dist, { withFileTypes: true })).filter(d => d.isDirectory() && d.name !== 'th' && !d.name.startsWith('.')).flatMap(d => [`${d.name}/*.html`, `${d.name}/**/*[!0-9]*/*.html`])
  // Pagefind's own pass over the folders, but for pages in a folder named by a number: which of those are lists' is seen below.
  let { page_count } = ok(await index.addDirectory({ path: dist, glob: `{${['*.html', ...others].join(',')}}` }))
  for await (const sourcePath of glob('**/*.html', { cwd: dist })) {
    const thai = sourcePath.startsWith('th/')
    if (!thai && !/\/\d+\/[^/]*$/.test(sourcePath)) continue
    let content = await readFile(join(dist, sourcePath), 'utf8')
    if (listParent(`/${dirname(sourcePath)}/`)) content = content.replace('<main ', '<main data-pagefind-filter="later:1" ')
    if (thai) content = cutThai(content).replace(/(<html\b[^>]*\blang=")th"/, '$1tha"')
    const { file } = ok(await index.addHTMLFile({ sourcePath, content }))
    if (file.url) page_count++
  }
  if (!page_count) throw new Error(`pagefind: no pages in ${dist}`)
  return page_count
}

/**
 * An index's files into a folder, taken from Pagefind and written here. Its own `writeFiles` answers before they are whole (it
 * doesn't wait for the disk, its src/output/mod.rs): on 18 December a build on GitHub read the first of them while it was
 * empty, and stopped. Closing the indexer then, which ends it at once, could leave the site a search with files cut short.
 */
export async function writeIndex(index: PagefindIndex, outputPath: string): Promise<void> {
  for (const { path, content } of ok(await index.getFiles()).files) {
    await mkdir(dirname(join(outputPath, path)), { recursive: true })
    await writeFile(join(outputPath, path), content)
  }
}

/** Writes an index to a folder, then over its maker's own search files those of the release that searches it. */
export async function writeSearch(index: PagefindIndex, outputPath: string): Promise<void> {
  await writeIndex(index, outputPath)
  const entry = join(outputPath, 'pagefind-entry.json'), made = JSON.parse(await readFile(entry, 'utf8')) as { languages: Record<string, unknown> }
  // A page in `th` asks for the index in `th`, and Pagefind cuts the words typed there as the browser does.
  if (made.languages.th) throw new Error('pagefind: a Thai page went in uncut')
  const languages = made.languages = Object.fromEntries(Object.entries(made.languages).map(([l, x]) => [l === 'tha' ? 'th' : l, x]))
  await writeFile(entry, JSON.stringify(made))
  // A release hands its files out only beside an index, a language's own among them: one word in each language.
  const one = await searchIndex(newSearch)
  for (const language of Object.keys(languages)) ok(await one.addCustomRecord({ url: `/${language}/`, content: 'x', language }))
  const files = ok(await one.getFiles()).files.filter(f => SEARCH_FILE.test(f.path))
  const left = (await readdir(outputPath)).filter(f => SEARCH_FILE.test(f) && !files.some(x => x.path === f))
  if (left.length) throw new Error(`pagefind: the index's own release would still search with ${left.join(', ')}`)
  for (const f of files) await writeFile(join(outputPath, f.path), f.content)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dist = 'dist', index = await searchIndex()
  const pages = await addPages(index, dist)
  await writeSearch(index, join(dist, 'pagefind'))
  console.log(`search: ${pages} pages indexed`)
  await closeIndexers()
}
