import { mkdtemp, readdir, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createIndex } from 'pagefind-index'
import { afterAll, beforeAll, expect, test, vi } from 'vitest'
import { slow } from '@aq/schema/test-time'
import { closeIndexers, ok, SEARCH_FILE, searchIndex, writeSearch } from '../scripts/search-index'
import { openSearch, type Search } from './search-node'

// The search files are one Pagefind release's and the index another's, which Pagefind doesn't promise to work
// (scripts/search-index.ts): either release moving on has to pass here.
const DIST = fileURLToPath(new URL('../dist', import.meta.url)), BUILT = join(DIST, 'pagefind')
const scratch = () => mkdtemp(join(tmpdir(), 'aq-search-pages-'))
afterAll(async () => { vi.unstubAllGlobals(); await closeIndexers() })

// Pagefind 1.5.2 whole, its own index of the built pages and its own search: what the site's search found before the two
// were paired.
let whole = ''
beforeAll(async () => {
  const index = await searchIndex(createIndex)
  ok(await index.addDirectory({ path: DIST }))
  ok(await index.writeFiles({ outputPath: whole = await scratch() }))
}, slow(60_000))

/** What the search page takes from each result: its address, names, description and picture, its text and excerpt, and where the words are. */
const found = async (s: Search, q: string) => Promise.all((await s.search(q)).results.map(async h => {
  const { url, meta, excerpt, content, locations } = await h.data()
  return { url, meta, excerpt, content, locations }
}))

test.each([
  ['vi', ['cá neon', 'cá cảnh', 'bể cá', 'thức ăn cho cá', 'thay nước', 'lọc', 'neon']],
  ['id', ['ikan', 'akuarium', 'tanaman air', 'filter', 'lampu', 'pencahayaan', 'penyimpanan']], // the last two found by their stems, by Indonesian's own file
  ['ms', ['ikan', 'ikan hiasan', 'akuarium', 'tumbuhan akuatik', 'penapis']],
  ['th', ['ปลา', 'ตู้ปลา', 'น้ำ', 'ไม้น้ำ', 'ไฟ']],
] as const)('the built search finds the pages Pagefind 1.5.2 alone finds, each result the same: %s', async (lang, searches) => {
  const [site, reference] = [await openSearch(BUILT, lang), await openSearch(whole, lang)]
  // As the search page asks: without the marks, then held to them.
  for (const exactDiacritics of [false, true]) for (const q of searches) {
    for (const s of [site, reference]) await s.options({ excerptLength: 24, ranking: { metaWeights: { title: 5, aka: 5, description: 0, full_description: 0 } }, exactDiacritics })
    const [a, b] = [await found(site, q), await found(reference, q)]
    const urls = (r: typeof a) => r.map(x => x.url).sort(), byUrl = (r: typeof a) => Object.fromEntries(r.map(x => [x.url, x]))
    if (!exactDiacritics) expect(b.length, `"${q}" on the test content`).toBeGreaterThan(0)
    expect(urls(a), `"${q}": the pages found`).toEqual(urls(b))
    expect(byUrl(a), `"${q}": what each result shows`).toEqual(byUrl(b))
  }
})

test('every file the site searches with is the new release\'s', async () => {
  const files = (await readdir(BUILT)).filter(f => SEARCH_FILE.test(f))
  expect(files.sort()).toEqual((await readdir(whole)).filter(f => SEARCH_FILE.test(f)).sort())
  expect(files).toContain('wasm.id.pagefind') // Indonesian's own, the one language with one
  for (const f of files) expect((await readFile(join(BUILT, f))).equals(await readFile(join(whole, f))), f).toBe(false)
})

// Thai is written without spaces: the index cuts it into words when it's made, the browser cuts the typed words, and a page
// is found where the two meet. 1.6.0's index cuts these names another way than browsers do: on aquatome.com's pages the
// discus was found on 5 of its 40, its own not among them, and a koi search's first ten had no koi (18 December). Texts as
// those pages have them; the last is why the discus went missing, as a word in it begins like a part of the fish's name.
// The test content has no fish page in Thai.
test('a Thai page comes first when its own name is searched', async () => {
  const pages = {
    'ปลาปอมปาดัวร์': 'รูปภาพ ปลาปอมปาดัวร์. ข้อมูลโดยย่อ. ปลาปอมปาดัวร์ (Symphysodon aequifasciatus) เป็นปลาหมอสีจากลุ่มน้ำแอมะซอน',
    'ปลาคาร์ป': 'รูปภาพ ปลาคาร์ป. ดูรูปภาพทั้งหมด 126 รูป. ข้อมูลโดยย่อ. ปลาคาร์ปเป็นปลาตัวใหญ่ จึงต้องมีน้ำลึกและพื้นที่ว่าย',
    'ซักเกอร์หนวด LDA8': 'แม่น้ำคลาโร เหนือสะพาน ในทิศทางไปชาปาดาดูสกีมาไรส์ รัฐมาตูโกรสซู ประเทศบราซิล',
  }
  const dir = await scratch(), index = await searchIndex()
  for (const [name, content] of Object.entries(pages)) ok(await index.addCustomRecord({ url: `/${name}/`, language: 'th', content, meta: { title: name } }))
  await writeSearch(index, dir)
  const s = await openSearch(dir, 'th')
  const first = await Promise.all(Object.keys(pages).map(async name => [name, (await (await s.search(name)).results[0]?.data())?.url ?? 'nothing found']))
  expect(Object.fromEntries(first)).toEqual(Object.fromEntries(Object.keys(pages).map(name => [name, `/${name}/`])))
})
