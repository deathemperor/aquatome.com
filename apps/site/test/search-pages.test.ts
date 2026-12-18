import { mkdir, mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createIndex as newSearch } from 'pagefind'
import { createIndex } from 'pagefind-index'
import { afterAll, beforeAll, expect, test, vi } from 'vitest'
import { slow } from '@aq/schema/test-time'
import { addPages, closeIndexers, ok, SEARCH_FILE, searchIndex, writeSearch } from '../scripts/search-index'
import { namedFirst } from '../src/scripts/search-rank'
import { uncutThai } from '../src/scripts/thai-words'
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
  return { url, meta, excerpt, content, locations } as { url: string; meta: Record<string, string>; excerpt: string; content: string; locations: number[] }
}))

test.each([
  ['vi', ['cá neon', 'cá cảnh', 'bể cá', 'thức ăn cho cá', 'thay nước', 'lọc', 'neon']],
  ['id', ['ikan', 'akuarium', 'tanaman air', 'filter', 'lampu', 'pencahayaan', 'penyimpanan']], // the last two found by their stems, by Indonesian's own file
  ['ms', ['ikan', 'ikan hiasan', 'akuarium', 'tumbuhan akuatik', 'penapis']],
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

test('the built Thai search finds every page Pagefind 1.5.2 alone finds that has the words, and shows its text as the page has it', async () => {
  const [site, reference] = [await openSearch(BUILT, 'th'), await openSearch(whole, 'th')]
  for (const q of ['ปลา', 'ตู้ปลา', 'น้ำ', 'ไม้น้ำ', 'ไฟ', 'เครื่องมือ', 'สายพันธุ์']) {
    const [a, b] = [new Map((await found(site, q)).map(x => [x.url, x])), await found(reference, q)]
    for (const x of b) {
      const mine = a.get(x.url)
      if (x.content.includes(q)) expect(mine, `"${q}": ${x.url}`).toBeDefined()
      if (!mine) continue
      for (const k of Object.keys(x.meta)) expect(uncutThai(mine.meta[k]!), `"${q}": ${x.url}'s ${k}`).toBe(x.meta[k])
      // An excerpt is a piece of the text. Pagefind marks its own cuts with a space of no width, which isn't shown.
      expect(uncutThai(mine.content), `"${q}": ${x.url}'s text`).toBe(x.content.replaceAll('\u200B', ''))
    }
  }
})

test('every file the site searches with is the new release\'s', async () => {
  const one = await searchIndex(newSearch)
  for (const language of ['vi', 'id']) ok(await one.addCustomRecord({ url: `/${language}/`, content: 'x', language }))
  const its = new Map(ok(await one.getFiles()).files.map(f => [f.path, Buffer.from(f.content)])), files = (await readdir(BUILT)).filter(f => SEARCH_FILE.test(f))
  expect(files.sort()).toEqual([...its.keys()].filter(f => SEARCH_FILE.test(f)).sort())
  expect(files).toContain('wasm.id.pagefind') // Indonesian's own, the one language with one
  for (const f of files) expect((await readFile(join(BUILT, f))).equals(its.get(f)!), f).toBe(true)
})

test('the build stops with no pages, or with a search file the new release doesn\'t have', async () => {
  await expect(addPages(await searchIndex(), await scratch())).rejects.toThrow('no pages')
  const index = await searchIndex(), dir = await scratch()
  ok(await index.addCustomRecord({ url: '/', content: 'x', language: 'vi' }))
  await writeFile(join(dir, 'wasm.xx.pagefind'), '')
  await expect(writeSearch(index, dir)).rejects.toThrow('wasm.xx.pagefind')
})

// Thai, which neither release finds well by itself (src/scripts/thai-words.ts). On 18 December 1.5.2's own index missed over
// 500 of aquatome.com's 1,307 fish and plants with a Thai name, the last four here among them; 1.6.0's lost the discus, as
// a word on another page begins like a part of its name (the fourth). The test content has no fish page in Thai.
test('a Thai page comes first when its own name is searched', async () => {
  const pages = {
    'ปลาปอมปาดัวร์': 'ปลาปอมปาดัวร์ (Symphysodon aequifasciatus) เป็นปลาหมอสีจากลุ่มน้ำแอมะซอน',
    'ปลาคาร์ป': 'ดูรูปภาพทั้งหมด 126 รูป ปลาคาร์ปเป็นปลาตัวใหญ่ จึงต้องมีน้ำลึกและพื้นที่ว่าย',
    'ปลาปอมปาดัวร์เฮคเคล': 'ปลาปอมปาดัวร์ชนิดนี้ต้องการน้ำอุ่นและนิ่ง',
    'ซักเกอร์หนวด LDA8': 'แม่น้ำคลาโร เหนือสะพาน ในทิศทางไปชาปาดาดูสกีมาไรส์ รัฐมาตูโกรสซู ประเทศบราซิล',
    'ปลาเรดบาราคูด้าเตตร้า': 'ปลาล่าเหยื่อที่ต้องการตู้ใหญ่',
    'ชิลฮุยล์ซีแคทฟิช': 'ปลาหนังจากอเมริกากลาง',
    'ปลาอะไคซิส': 'ปลาหนังตัวเล็กจากเอเชีย',
    'ดรากอนโลช': 'ปลาหมูที่ชอบหลบใต้ก้อนหิน',
  }
  const dist = await scratch()
  for (const [i, [name, text]] of Object.entries(pages).entries()) {
    await mkdir(join(dist, 'th/fish', String(i)), { recursive: true })
    await writeFile(join(dist, 'th/fish', String(i), 'index.html'), `<!doctype html><html lang="th"><body><main data-pagefind-body><h1>${name}</h1><p>${text}</p></main></body></html>`)
  }
  await writeFile(join(dist, 'index.html'), '<!doctype html><html lang="vi"><body><main data-pagefind-body><h1>Bể cá</h1></main></body></html>')
  const dir = await scratch(), index = await searchIndex()
  expect(await addPages(index, dist)).toBe(Object.keys(pages).length + 1)
  await writeSearch(index, dir)
  const s = await openSearch(dir, 'th')
  // As the search page shows them: a page named what was searched for before one that only has the words.
  const first = await Promise.all(Object.keys(pages).map(async name => [name, namedFirst(name, (await found(s, name)).map(x => ({ meta: { title: uncutThai(x.meta.title!) } })))[0]?.meta.title ?? 'nothing found']))
  expect(Object.fromEntries(first)).toEqual(Object.fromEntries(Object.keys(pages).map(name => [name, name])))
})
