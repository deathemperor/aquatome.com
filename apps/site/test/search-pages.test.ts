import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createIndex } from 'pagefind-index'
import { afterAll, beforeAll, expect, test, vi } from 'vitest'
import { searchIndex, writeSearch } from '../scripts/search-index'
import { openSearch, type Search } from './search-node'

// The search files are one Pagefind release's and the index another's, which Pagefind doesn't promise to work
// (scripts/search-index.ts): either release moving on has to pass here.
const DIST = fileURLToPath(new URL('../dist', import.meta.url))
const scratch = () => mkdtemp(join(tmpdir(), 'aq-search-pages-'))
afterAll(() => { vi.unstubAllGlobals() })

// Pagefind 1.5.2 whole, its own index of the built pages and its own search: what the site's search found before the two
// were paired.
let whole = ''
beforeAll(async () => {
  const index = await searchIndex(createIndex)
  await index.addDirectory({ path: DIST })
  await index.writeFiles({ outputPath: whole = await scratch() })
}, 60_000)

/** What the search page takes from each result: its address, names, description and picture, its text and excerpt, and where the words are. */
const found = async (s: Search, q: string) => Promise.all((await s.search(q)).results.map(async h => {
  const { url, meta, excerpt, content, locations } = await h.data()
  return { url, meta, excerpt, content, locations }
}))

test.each([
  ['vi', ['cá neon', 'cá cảnh', 'bể cá', 'thức ăn cho cá', 'thay nước', 'lọc', 'neon']],
  ['id', ['ikan', 'akuarium', 'tanaman air', 'filter', 'lampu']],
  ['ms', ['ikan', 'ikan hiasan', 'akuarium', 'tumbuhan akuatik', 'penapis']],
  ['th', ['ปลา', 'ตู้ปลา', 'น้ำ', 'ไม้น้ำ', 'ไฟ']],
] as const)('the built search finds the pages Pagefind 1.5.2 alone finds, each result the same: %s', async (lang, searches) => {
  const [site, reference] = [await openSearch(join(DIST, 'pagefind'), lang), await openSearch(whole, lang)]
  for (const q of searches) {
    const [a, b] = [await found(site, q), await found(reference, q)]
    const urls = (r: typeof a) => r.map(x => x.url).sort(), byUrl = (r: typeof a) => Object.fromEntries(r.map(x => [x.url, x]))
    expect(b.length, `"${q}" on the test content`).toBeGreaterThan(0)
    expect(urls(a), `"${q}": the pages found`).toEqual(urls(b))
    expect(byUrl(a), `"${q}": what each result shows`).toEqual(byUrl(b))
  }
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
  for (const [name, content] of Object.entries(pages)) await index.addCustomRecord({ url: `/${name}/`, language: 'th', content, meta: { title: name } })
  await writeSearch(index, dir)
  const s = await openSearch(dir, 'th')
  const first = await Promise.all(Object.keys(pages).map(async name => [name, (await (await s.search(name)).results[0]?.data())?.url ?? 'nothing found']))
  expect(Object.fromEntries(first)).toEqual(Object.fromEntries(Object.keys(pages).map(name => [name, `/${name}/`])))
})
