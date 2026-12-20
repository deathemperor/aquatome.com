import { glob, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createIndex as newSearch } from 'pagefind'
import { createIndex } from 'pagefind-index'
import { afterAll, beforeAll, expect, test, vi } from 'vitest'
import { slow } from '@aq/schema/test-time'
import { addPages, closeIndexers, ok, SEARCH_FILE, searchIndex, writeIndex, writeSearch } from '../scripts/search-index'
import { NAMED_WINDOW, namedFirst, nameFilter, pagesNamed, withinReach } from '../src/scripts/search-rank'
import { findPages, type Engine } from '../src/scripts/search-find'
import { cutThai, uncutThai } from '../src/scripts/thai-words'
import { openSearch, type Hit, type Search } from './search-node'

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
  await writeIndex(index, whole = await scratch())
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
    expect(b.filter(x => x.content.includes(q)).length, `"${q}" on the test content`).toBeGreaterThan(0)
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

// Pagefind puts spaces and full stops of its own at tags, which cutThai follows (SPACED there).
test('Thai text reads the same cut or not, whatever tags are in it', async () => {
  const fragments = ['<p>น้ำ</p><p>ไฟ</p>', '<p>น้ำ </p><p>ไฟ</p>', '<p>น้ำ</p> <p>ไฟ</p>', '<p>น้ำ<br>ไฟ</p>', '<ul><li>น้ำ</li><li>ไฟ</li></ul>', 'น้ำ<div></div>ไฟ', 'น้ำ<h5>ไฟ</h5>ตู้', '<table><thead><tr><th>น้ำ</th><th>ไฟ</th></tr></thead><tbody><tr><th>ตู้</th><td>ปลา</td><td>กุ้ง</td></tr></tbody></table>',
    '<button>น้ำ</button><button>ไฟ</button><button id="x">ตู้</button>', '<p>เลี้ยง<a href="/x/">ปลานีออน</a>และ<b>กุ้ง</b> หอย</p>', '<p>น้ำ&nbsp;ไฟ</p>', '<p>ตู้60ลิตร pH 7 ๆ</p><p>ไฟ</p>', '<p>ใช้ CO₂</p><p>ไฟ</p>', '<p>ปลา < 2 ตัว isn\'t</p><p>น้ำ</p>', '<p>น้ำ<!-- ปลา -->ไฟ</p>', '<dl><dt>น้ำ</dt><dd>ไฟ</dd></dl>']
  const text = async (language: string, html: (s: string) => string) => {
    const index = await searchIndex(createIndex), dir = await scratch()
    for (const [i, f] of fragments.entries()) ok(await index.addHTMLFile({ url: `/${i}/`, content: `<!doctype html><html lang="${language}"><body><main data-pagefind-body><h1>xyz</h1>${html(f)}</main></body></html>` }))
    await writeIndex(index, dir)
    return new Map((await found(await openSearch(dir, language), 'xyz')).map(x => [fragments[Number(x.url.slice(1, -1))]!, x.content]))
  }
  const [plain, cut] = [await text('th', f => f), await text('tha', cutThai)]
  expect(cut.size).toBe(fragments.length)
  expect(Object.fromEntries([...cut].map(([f, c]) => [f, uncutThai(c)]))).toEqual(Object.fromEntries([...plain].map(([f, c]) => [f, c.replaceAll('\u200B', '')])))
})

test('every file the site searches with is the new release\'s', async () => {
  const one = await searchIndex(newSearch)
  for (const language of ['vi', 'id']) ok(await one.addCustomRecord({ url: `/${language}/`, content: 'x', language }))
  const its = new Map(ok(await one.getFiles()).files.map(f => [f.path, Buffer.from(f.content)])), files = (await readdir(BUILT)).filter(f => SEARCH_FILE.test(f))
  expect(files.sort()).toEqual([...its.keys()].filter(f => SEARCH_FILE.test(f)).sort())
  expect(files).toContain('wasm.id.pagefind') // Indonesian's own, the one language with one
  for (const f of files) expect((await readFile(join(BUILT, f))).equals(its.get(f)!), f).toBe(true)
})

test('the index has every language\'s pages, as many as Pagefind 1.5.2 alone', async () => {
  const pages = async (dir: string) => Object.fromEntries(Object.entries((JSON.parse(await readFile(join(dir, 'pagefind-entry.json'), 'utf8')) as { languages: Record<string, { page_count: number }> }).languages).map(([l, x]) => [l, x.page_count]))
  expect(await pages(BUILT)).toEqual(await pages(whole))
})

// On 19 December nine of the first ten results for "ikan hias" (pet fish) were a catfish list's later pages.
test("a list's later pages are in no search's results, and its first page and the pages on it are", async () => {
  const dist = await scratch(), dir = await scratch()
  const first = { vi: ['/', '/ca/', '/ca/ca-neon/', '/nhom/catfish/', '/huong-dan/2025/', '/huong-dan/2025/ca-neon/', '/huong-dan/10-loai-ca/'], id: ['/id/', '/id/kelompok/catfish/'], ms: ['/ms/', '/ms/kumpulan/catfish/'], th: ['/th/', '/th/groups/catfish/', '/th/guides/2025/'] }
  const later = { vi: ['/nhom/catfish/trang/2/', '/nhom/catfish/trang/15/', '/cay/trang/3/'], id: ['/id/kelompok/catfish/halaman/15/'], ms: ['/ms/kumpulan/catfish/halaman/2/'], th: ['/th/groups/catfish/page/2/'] }
  for (const pages of [first, later]) for (const [lang, urls] of Object.entries(pages)) for (const url of urls) {
    await mkdir(join(dist, url), { recursive: true })
    await writeFile(join(dist, url, 'index.html'), `<!doctype html><html lang="${lang}"><body><main data-pagefind-body><h1>xyz</h1></main></body></html>`)
  }
  const index = await searchIndex()
  await addPages(index, dist); await writeSearch(index, dir)
  for (const lang of ['vi', 'id', 'ms', 'th'] as const) {
    const s = await openSearch(dir, lang), urls = async (o?: object) => (await Promise.all((await s.search('xyz', o)).results.map(async h => (await h.data()).url))).sort()
    expect(await urls({ filters: { not: { later: '1' } } }), lang).toEqual([...first[lang]].sort())
    // As the search page asks (scripts/search-find.ts).
    const asked = await findPages(s as unknown as Engine<Hit & { score: number }>, 'xyz', () => true)
    expect((await Promise.all(asked.map(async h => (await h.data()).url))).sort(), `${lang}, the search page's`).toEqual([...first[lang]].sort())
    expect(await urls(), `${lang}, every page`).toEqual([...first[lang], ...later[lang]].sort())
  }
})

test('the build stops with no pages, a Thai page uncut, or a search file the new release doesn\'t have', async () => {
  await expect(addPages(await searchIndex(), await scratch())).rejects.toThrow('no pages')
  const index = await searchIndex(), dir = await scratch()
  ok(await index.addCustomRecord({ url: '/', content: 'x', language: 'vi' }))
  await writeFile(join(dir, 'wasm.xx.pagefind'), '')
  await expect(writeSearch(index, dir)).rejects.toThrow('wasm.xx.pagefind')
  const thai = await searchIndex()
  ok(await thai.addCustomRecord({ url: '/th/', content: 'น้ำ', language: 'th' }))
  await expect(writeSearch(thai, await scratch())).rejects.toThrow('uncut')
})

// On 18 December a build on GitHub stopped at "Unexpected end of JSON input": Pagefind answers that its files are written before
// they are, and the list of them was read while it was empty.
test('the build waits for no file Pagefind says it has written', async () => {
  const index = await searchIndex(), dir = await scratch()
  ok(await index.addCustomRecord({ url: '/', content: 'nước', language: 'vi' }))
  const early = async ({ outputPath = '' } = {}) => { await mkdir(outputPath, { recursive: true }); await writeFile(join(outputPath, 'pagefind-entry.json'), ''); return { errors: [], outputPath } }
  await writeSearch({ ...index, writeFiles: early }, dir)
  expect((await found(await openSearch(dir, 'vi'), 'nước')).map(x => x.url)).toEqual(['/'])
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

// On 19 December "ตู้ปลา" (fish tank) had its own page 40th, under tetras, and "tép" (shrimp) its list 46th: past the best
// results the search page looks at.
test('a page named exactly what was searched for is first, however far down the search has it', async () => {
  const dist = await scratch(), put = async (path: string, lang: string, name: string, text: string, filter = '') => {
    await mkdir(join(dist, path), { recursive: true })
    await writeFile(join(dist, path, 'index.html'), `<!doctype html><html lang="${lang}"><body><main data-pagefind-body><h1${filter}>${name}</h1><p>${text}</p></main></body></html>`)
  }
  const named = (name: string) => ` data-pagefind-filter="name[data-name]" data-name="${nameFilter(name)}"` // as layouts/Browse.astro
  for (let i = 0; i < NAMED_WINDOW + 5; i++) {
    await put(`huong-dan/${i}`, 'vi', `Thức ăn ${i}`, 'Thức ăn cho cá')
    await put(`th/guides/${i}`, 'th', `ตู้ปลา ${i}`, 'ตู้ปลา')
  }
  await put('thiet-bi/thuc-an', 'vi', 'Thức ăn', 'Cám viên, trùn chỉ. '.repeat(80), named('Thức ăn'))
  await put('th/equipment/be-ca', 'th', 'ตู้ปลา', 'กระจก อะคริลิก '.repeat(80), named('ตู้ปลา'))
  const dir = await scratch(), index = await searchIndex()
  await addPages(index, dist); await writeSearch(index, dir)
  for (const [lang, name, url] of [['vi', 'thức ăn', '/thiet-bi/thuc-an/'], ['th', 'ตู้ปลา', '/th/equipment/be-ca/']] as const) {
    const s = await openSearch(dir, lang), { results } = await s.search(name), ids = await pagesNamed(s, name)
    const urls = (hits: typeof results) => Promise.all(hits.map(async h => (await h.data()).url))
    expect((await urls(results)).indexOf(url), `"${name}" as the search has it`).toBeGreaterThanOrEqual(NAMED_WINDOW)
    expect((await urls(withinReach(results, ids).slice(0, NAMED_WINDOW))).at(-1), `"${name}"`).toBe(url)
    for (const none of ['cá neon', '(neon)', '"']) expect((await pagesNamed(s, none)).size, none).toBe(0)
  }
  // Its file of names gone, as a deploy's are: no page is named so, and the search stays as it was.
  await rm(join(dir, 'filter'), { recursive: true })
  const s = await openSearch(dir, 'vi'), { results } = await s.search('thức ăn')
  expect(results.length).toBeGreaterThan(NAMED_WINDOW)
  expect(withinReach(results, await pagesNamed(s, 'thức ăn'))).toEqual(results)
})

// The layout works the name out by itself (layouts/Browse.astro), and the search page by nameFilter: here they have to agree.
test('every built list, term and kind of equipment can be asked for by its heading', async () => {
  const pages: Record<string, [string, string][]> = {}
  for await (const file of glob('**/*.html', { cwd: DIST })) {
    const html = await readFile(join(DIST, file), 'utf8'), heading = /<h1[^>]* data-pagefind-filter="name\[data-name\]"[^>]*>(.*?)<\/h1>/s.exec(html)?.[1]
    if (heading && html.includes('data-pagefind-body')) (pages[/<html[^>]* lang="(\w+)"/.exec(html)![1]!] ??= []).push([`/${file.replace(/index\.html$/, '')}`, heading.replace(/<[^>]*>/g, '').replace(/&#?\w+;/g, ' ')])
  }
  expect(Object.keys(pages).sort()).toEqual(['id', 'ms', 'th', 'vi'])
  for (const [lang, named] of Object.entries(pages)) {
    const s = await openSearch(BUILT, lang)
    for (const [url, heading] of named) {
      const { results } = await s.search(null, { filters: { name: nameFilter(heading) } })
      expect(await Promise.all(results.map(async h => (await h.data()).url)), heading).toContain(url)
    }
  }
})
