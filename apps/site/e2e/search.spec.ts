import { expect, test } from './fixtures'
import { LIVE } from './pages'
import { listParent } from '../worker/paths'

// The fish list's search (/ca/?q=…). The bug this guards: a search opened on 33 unfiltered breed cards, its
// results five phone screens below (2026-10-31).
const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase()
/** Every card on the page a reader can see, in reading order: breed cards, then the species list. */
const visibleCards = (page: import('@playwright/test').Page) =>
  page.$$eval('main .breeds li, main [data-slug]', els => els.filter(e => (e as HTMLElement).offsetParent !== null).map(e => ({ text: e.textContent ?? '', top: e.getBoundingClientRect().top + scrollY })))

test('a name search shows only matching cards, and the first one near the top', async ({ page }) => {
  await page.goto('/ca/?q=neon')
  await expect(page.locator('#species-count')).toHaveText(/\d+ loài phù hợp/)
  const cards = await visibleCards(page)
  expect(cards.length).toBeGreaterThan(0)
  for (const c of cards) expect(fold(c.text), 'a card that does not match "neon"').toContain('neon')
  // Within one and a half screens of the top: reachable with one swipe on a phone.
  expect(cards[0]!.top).toBeLessThan(page.viewportSize()!.height * 1.5)
})

test('a search with no match says so and shows no cards', async ({ page }) => {
  await page.goto('/ca/?q=khongcoloainao')
  await expect(page.locator('#species-count')).toHaveText(/Không có loài nào khớp/)
  expect(await visibleCards(page)).toEqual([])
})

test('typing a name and pressing Lọc filters the list and keeps the search in the address', async ({ page }) => {
  await page.goto('/ca/')
  // On a phone the filters start folded.
  const box = page.locator('#filter-box')
  if (!(await box.evaluate(d => (d as HTMLDetailsElement).open))) await box.locator('summary').click()
  await page.locator('input[name=q]').fill('neon vua')
  await page.locator('#species-filter button[type=submit]').click()
  await expect(page).toHaveURL(/\?q=neon\+vua/)
  // The list filters once the whole fish list has loaded ("Đang lọc…" until then; about a second on the live site).
  await expect(page.locator('#species-count')).toHaveText(/\d+ loài phù hợp/)
  const cards = await visibleCards(page)
  expect(cards.length).toBeGreaterThan(0)
  expect(cards.map(c => fold(c.text).includes('neon vua'))).toEqual(cards.map(() => true))
})

// The site search (/tim-kiem/, Pagefind). The bugs these guard (design critique 2026-10-31, #6, #7, #18): excerpts
// made of the accent-free alias list, redirect notes and the gallery's lightbox buttons; photo galleries outranking the
// species they show; and a nonsense word reported as "4 kết quả" from fragments of authors' initials ("X.-Y.").
/** A search's results, after "Xem thêm kết quả" has loaded them all, or its first `pages` pages of 10. */
async function siteSearch(page: import('@playwright/test').Page, path: string, pages = Infinity) {
  await page.goto(path)
  await expect(page.locator('[data-status]')).not.toHaveText(/^$|…/)
  const more = page.locator('[data-more]')
  for (let shown = 1; shown < pages && await more.isVisible(); shown++) { const n = await page.locator('[data-hits] li').count(); await more.click(); await expect(page.locator('[data-hits] li')).not.toHaveCount(n) }
  return page.$$eval('[data-hits] li', lis => lis.map(li => ({ href: li.querySelector('a')!.getAttribute('href')!, title: li.querySelector('a')!.textContent!, text: li.querySelector('p')!.textContent! })))
}

/** The number of results the page says it found. */
const total = async (page: import('@playwright/test').Page) => Number((await page.locator('[data-status]').textContent())!.match(/\d+/)![0])

test('a site search for a name lists that species first, without photo galleries', async ({ page, errors }) => {
  const hits = await siteSearch(page, '/tim-kiem/?q=neon', 3)
  expect(hits.length).toBeGreaterThan(1)
  expect(hits[0]!.href, 'the first result').toMatch(/^\/ca\/ca-neon-[a-z-]+\/$/)
  for (const h of hits) expect(h.href, 'a gallery page among the results').not.toMatch(/\/(anh|foto|photos)\/$/)
  expect(errors).toEqual([])
})

test('site search excerpts carry no alias lists, redirect notes or lightbox buttons', async ({ page }) => {
  for (const q of ['neon', 'tetra', 'cardinal']) {
    // The first 30 results a word (one builder makes every excerpt): all of the live site's hundreds took the test past
    // its time as pages were added. The neon search below reads its first 30 too, where a gallery outranking its species shows.
    for (const h of await siteSearch(page, `/tim-kiem/?q=${q}`, 3)) {
      // The alias list is the title without accents ("ca neon vua cardinal tetra"): the page's real text has them.
      if (fold(h.title) !== h.title.toLowerCase()) expect(h.text, `excerpt of ${h.href}`).not.toContain(fold(h.title))
      expect(h.text, `excerpt of ${h.href}`).not.toMatch(/Chuyển hướng từ|[‹›×]/)
    }
  }
})

// Marks were let go in every search: "lọc" (a filter) listed the snakeheads ("cá lóc") first and "rồng" (arowana) the
// algae ("rong"), on 18 December, as the app did until #1313. A word typed with its tone finds only pages with it written
// so; without marks, all of them. (Fixture: "trứng", eggs, against China's page, "Trung Quốc".)
test('a word typed with its marks finds the pages written so; typed without, every page', async ({ page, errors }) => {
  const word = LIVE ? 'lọc' : 'trứng'
  const engines: string[] = []
  page.on('request', r => { if (r.url().includes('/pagefind/wasm.')) engines.push(r.url()) })
  const hits = await siteSearch(page, `/tim-kiem/?q=${encodeURIComponent(word)}`, 1)
  expect(hits.length).toBeGreaterThan(0)
  // Two started at once, and the first one's ranking could be lost: one search in 40 came in another order.
  expect(engines, 'search engines the page started').toHaveLength(1)
  const marked = await total(page)
  for (const h of hits) {
    const html = await (await page.request.get(h.href)).text()
    // What the search reads of a page: its text, and its description.
    const main = `${html.match(/<meta name="description"[^>]*>/)?.[0]} ${html.slice(html.indexOf('<main'), html.lastIndexOf('</main>'))}`.normalize('NFC').toLowerCase()
    expect(main, `${h.href} has "${word}" as typed`).toMatch(new RegExp(`(?<![\\p{L}\\p{M}])${word}`, 'u'))
  }
  // A snakehead's page has a filter among its shop links: what comes first says more than what is listed.
  if (LIVE) expect(hits[0]!.title.normalize('NFC').toLowerCase(), 'the first result for "lọc"').toContain(word)
  await siteSearch(page, `/tim-kiem/?q=${fold(word)}`, 1)
  expect(await total(page), `pages with "${fold(word)}" in any marks`).toBeGreaterThan(marked)
  expect(errors).toEqual([])
})

// Where only some words have their tone, the marks were let go to rank: "cá sống chung" (fish that live together) had river
// fish ("sông") in its first ten on 19 December. (Test content: "đèn cho cây", lights for plants, opened on how to feed them.)
test('a search with marks has a page about the words as typed among its first', async ({ page, errors }) => {
  const [q, word, first] = LIVE ? ['cá sống chung', 'chung', 3] as const : ['đèn cho cây', 'đèn', 1] as const
  const titles = (await siteSearch(page, `/tim-kiem/?q=${encodeURIComponent(q)}`, 1)).slice(0, first).map(h => h.title.normalize('NFC').toLowerCase())
  expect(titles.filter(t => t.split(/[^\p{L}]+/u).includes(word)), `of the first for "${q}": ${titles.join(' | ')}`).not.toEqual([])
  expect(errors).toEqual([])
})

test('a word two ways of writing share finds the same pages: "thuỷ" and "thủy"; and "cá dĩa", as the South writes it, the discus', async ({ page, errors }) => {
  expect((await siteSearch(page, `/tim-kiem/?q=${encodeURIComponent('thủy sinh')}`, 1)).length).toBeGreaterThan(0)
  const thuy = await total(page)
  // As many, not in the same order: pages written as typed rank a little higher.
  await siteSearch(page, `/tim-kiem/?q=${encodeURIComponent('thuỷ sinh')}`, 1)
  expect(await total(page)).toBe(thuy)
  expect((await siteSearch(page, `/tim-kiem/?q=${encodeURIComponent('cá dĩa')}`, 1)).map(h => h.href)).toContain('/ca/ca-dia/')
  // On the test content that holds the discus's name with d (a guide there has "dĩa" in its text, so the marks aren't let
  // go), and the check above holds the marks: every page there with "ca" and "dia" has "cá dĩa" too. Live, far fewer do.
  if (LIVE) {
    const dia = await total(page)
    await siteSearch(page, '/tim-kiem/?q=ca+dia', 1)
    expect(await total(page)).toBeGreaterThan(dia)
  }
  expect(errors).toEqual([])
})

// The search index holds Thai with a space between its words (src/scripts/thai-words.ts), which the page takes out again, as
// Thai has none: no result shows a space where its page has the same words without one, however its tags are read.
test('a Thai result reads as its page does, no spaces between its words', async ({ page, errors }) => {
  for (const q of ['ตู้ปลา', 'ปลาสวยงาม']) {
    const hits = await siteSearch(page, `/th/search/?q=${encodeURIComponent(q)}`, 1)
    expect(hits.length, `"${q}"`).toBeGreaterThan(0)
    for (const h of hits) {
      const html = (await (await page.request.get(h.href)).text()).replace(/<(script|style)\b.*?<\/\1>/gs, '')
      const itsText = [html, html.replace(/<[^>]*>/g, ''), html.replace(/<[^>]*>/g, ' ')].map(t => t.replace(/(?:\s|&nbsp;)+/g, ' '))
      const spaces = [...`${h.title}. ${h.text}`.matchAll(/([\u0E00-\u0E7F]+) (?=([\u0E00-\u0E7F]+))/g)].map(([, a, b]) => [`${a} ${b}`, `${a}${b}`] as const)
      expect(spaces.filter(([apart, joined]) => itsText.some(t => t.includes(joined)) && !itsText.some(t => t.includes(apart))).map(([apart]) => apart), `"${q}": ${h.href}`).toEqual([])
    }
  }
  expect(errors).toEqual([])
})

// The test content has "ฮาล์ฟมูน" (halfmoon) in one page's description alone, inside "ปลากัดฮาล์ฟมูน": the page was found, and
// the reader told nothing was, as its names and description were compared as one long word.
test('a Thai word inside a longer one finds the page whose description has it', async ({ page, errors }) => {
  expect((await siteSearch(page, `/th/search/?q=${encodeURIComponent('ฮาล์ฟมูน')}`, 1)).length).toBeGreaterThan(0)
  expect(errors).toEqual([])
})

// A deploy puts new index files in place of the old, under other names. On 18 December a search page opened before it said the
// search couldn't be loaded, or that nothing was found, until it was loaded again.
/** A deploy under an open page: the files `gone` names are no longer there, until the page has read the new list of files. */
async function deployUnder(page: import('@playwright/test').Page, gone: RegExp) {
  let read = false
  await page.route(/\/pagefind\/pagefind-entry\.json/, async r => { const now = await r.fetch(); await r.fulfill({ response: now, body: `${await now.text()} ` }); read = true })
  await page.route(gone, r => read ? r.continue() : r.fulfill({ status: 404 }))
}

/** For a search that loads the index again, on a slow machine. */
const AGAIN = { timeout: 15_000 }

test('a word typed after a deploy is found, though the file it is listed in was replaced', async ({ page }) => {
  await siteSearch(page, '/tim-kiem/?q=neon', 1)
  await deployUnder(page, /\/pagefind\/index\//)
  // In another file than "neon" is: in the test content, the second of two.
  await page.locator('[data-search] input').fill('xanh')
  await expect(page.locator('[data-status]')).toHaveText(/^\d+ kết quả cho “xanh”$/, AGAIN)
  await expect(page.locator('[data-hits] li')).toHaveCount(10)
})

test("a search after a deploy shows its pages, though the old pages' files were replaced, and so do more results", async ({ page }) => {
  test.slow() // the index is loaded three times
  await siteSearch(page, '/tim-kiem/?q=neon', 1)
  await deployUnder(page, /\/pagefind\/fragment\//)
  const hits = page.locator('[data-hits] li'), more = page.locator('[data-more]')
  await page.locator('[data-search] input').fill('nước')
  await expect(page.locator('[data-status]')).toHaveText(/^\d+ kết quả cho “nước”$/, AGAIN)
  await expect(hits).toHaveCount(10, AGAIN)
  await more.click()
  await expect(hits).toHaveCount(20, AGAIN)
  // A second deploy. The page has read its best 20 results by then, and not the next: the tap for them starts the list again
  // from the new index, and the taps after it go on.
  await page.unrouteAll()
  await deployUnder(page, /\/pagefind\/fragment\//)
  await expect(async () => {
    if (await hits.count() <= 20) await more.click()
    await expect(more).toBeEnabled(AGAIN)
    expect(await hits.count()).toBeGreaterThan(20)
  }).toPass({ timeout: 40_000 })
})

test("a search page whose list of pages didn't load does not say nothing was found", async ({ page }) => {
  let first = true
  await page.route(/\/pagefind\/[^/]+\.pf_meta$/, r => { const was = first; first = false; return was ? r.fulfill({ status: 404 }) : r.continue() })
  expect((await siteSearch(page, '/tim-kiem/?q=neon', 1)).length).toBeGreaterThan(0)
})

// The commonest words took seconds at every search, files loaded or not (test/search-speed.test.ts has the cause): on
// 18 December "thức ăn cho cá" 3 to 5 s on a Mac. The test content is too small to show it; the live site isn't. On
// GitHub's runner, the real pages, a first try: 3.9 to 5.1 s before, 0.7 to 1.1 s after.
test('a search of the commonest words answers quickly', async ({ page, errors }) => {
  await page.goto('/tim-kiem/')
  for (const q of ['thức ăn cho cá', 'cá cảnh', 'bể cá']) {
    // Its files come with the first try, and a busy runner slows any one of them: the best of the three after it.
    // "thức ăn cho cá" is slowest at its last try in 20 of 20 sets (ten live runs, 20 December), the other two in 16 of
    // 40: for it, in practice the best of two. Why isn't shown (a garbage collection, maybe).
    const ms = await page.evaluate(async q => {
      const form = document.querySelector<HTMLFormElement>('[data-search]')!, input = form.querySelector('input')!, status = document.querySelector('[data-status]')!
      const tries: number[] = []
      for (let i = 0; i < 4; i++) {
        input.value = ''; form.requestSubmit()
        while (status.textContent) await new Promise(r => setTimeout(r, 5))
        const t = performance.now()
        input.value = q; form.requestSubmit()
        // Its answer, of any kind: "… kết quả cho …", or that nothing was found or loaded.
        while (!/kết quả|Không/.test(status.textContent!)) await new Promise(r => setTimeout(r, 5))
        tries.push(Math.round(performance.now() - t))
        if (!/^\d/.test(status.textContent!)) throw new Error(`"${q}": ${status.textContent}`)
      }
      return tries
    }, q)
    // On the live site every phrase's tries go in the run's log, a pass too: its margin to the limit.
    if (process.env.E2E_BASE_URL) console.log(`search speed: "${q}" ${ms.join(', ')} ms`)
    expect(Math.min(...ms.slice(1)), `"${q}": ${ms.join(', ')} ms`).toBeLessThan(2000) // only ever lowered
  }
  expect(errors).toEqual([])
})

// On the live site, 19 December: "tép" (shrimp) had its own list 46th, past the best results the search page looks at.
// Before it there may be a fish that has that name too.
test("a list's or a kind of equipment's own name finds its page among the first three", async ({ page, errors }) => {
  test.slow()
  for (const path of ['/thiet-bi/thuc-an/', '/nhom/shrimp/']) {
    await page.goto(path)
    const name = (await page.locator('h1').textContent())!.trim()
    const hits = await siteSearch(page, `/tim-kiem/?q=${encodeURIComponent(name)}`, 1)
    expect(hits.slice(0, 3).map(h => h.href), `the first results for "${name}"`).toContain(path)
  }
  expect(errors).toEqual([])
})

// A fish's page gave the search its other names and a term's did not: in main's real content on 19 December "rêu hại" (nuisance
// algae) had its own term 182nd, and 77 of the 265 other names of terms, in the four languages, didn't find theirs first.
test("a term's English name and its other names find its page first", async ({ page, errors }) => {
  test.slow()
  const path = '/thuat-ngu/ca-dan/'
  await page.goto(path)
  const names = await page.$$eval('main p.en [lang="en"], main p.aka', els => els.flatMap(e => e.textContent!.replace(/^.*?: /, '').split(', ')))
  expect(names).toContain('Shoaling fish')
  for (const name of names) expect((await siteSearch(page, `/tim-kiem/?q=${encodeURIComponent(name)}`, 1))[0]!.href, `the first result for "${name}"`).toBe(path)
  expect(errors).toEqual([])
})

// On the live site, 19 December: nine of the first ten results for "ikan hias" (pet fish) were a catfish list's pages 2 to 15.
// The test content's lists have no later pages.
test("no result is a list's later page", async ({ page, errors }) => {
  for (const path of ['/id/cari/?q=ikan+hias', '/id/cari/?q=tanaman+air', '/ms/cari/?q=co2', '/th/search/?q=co2', '/tim-kiem/?q=ph']) {
    expect((await siteSearch(page, path, 1)).map(h => h.href).filter(listParent), path).toEqual([])
  }
  expect(errors).toEqual([])
})

test('a site search by scientific name finds the species first', async ({ page }) => {
  const hits = await siteSearch(page, '/tim-kiem/?q=Paracheirodon+axelrodi', 1)
  expect(hits[0]?.href).toBe('/ca/ca-neon-vua/')
})

test('site search shows the short description and confirms matches beyond its end', async ({ page }) => {
  const url = '/huong-dan/setup-be-thuy-sinh-dau-tien/'
  const title = 'Bể thủy sinh đầu tiên'
  const description = 'Chọn nơi đặt bể và chuẩn bị cây thủy sinh.'
  const result = {
    url, content: '', locations: [], excerpt: 'Cách pha nước khi thay nước cho bể.',
    meta: { title, description, full_description: `${description} ${'Lắp đèn và giữ nền ẩm trước khi thêm nước. '.repeat(4)}Đo lượng khoáng.` },
  }
  // Keep the search hit's title and matching locations fixed so the second query can match only the full description.
  await page.route('**/pagefind/pagefind.js', route => route.fulfill({
    contentType: 'text/javascript',
    body: `export const options = async () => {}; export const search = async () => ({results: [{id: 'hit', data: async () => (${JSON.stringify(result)})}]});`,
  }))

  await page.goto(`/tim-kiem/?q=${encodeURIComponent(title)}`)
  await expect(page.locator('[data-hits] li p')).toHaveText(description)

  await page.goto('/tim-kiem/?q=kho%C3%A1ng')
  await expect(page.locator('[data-status]')).toContainText('1 kết quả')
  await expect(page.locator('[data-hits] li a')).toHaveAttribute('href', url)
  await expect(page.locator('[data-hits] li p')).toHaveText(result.excerpt)
  await expect(page.locator('[data-none]')).toBeHidden()
})

test('Pagefind retrieves the Indonesian tank tool for a term that occurs only in its full description', async ({ page }) => {
  await page.goto('/id/cari/?q=ketebalan+kaca+disarankan+galon')
  await expect(page.locator('[data-hits] a[href="/id/alat/volume-akuarium/"]')).toBeVisible()
  await expect(page.locator('[data-none]')).toBeHidden()
})

for (const [path, all] of [['/tim-kiem/', '/ca/'], ['/id/cari/', '/id/ikan/'], ['/th/search/', '/th/fish/'], ['/ms/cari/', '/ms/ikan/']] as const) {
  test(`a nonsense word says there is nothing, with a way on (${path})`, async ({ page, errors }) => {
    await page.goto(`${path}?q=xyzzyq`)
    await expect(page.locator('[data-none]')).toBeVisible()
    await expect(page.locator('[data-status]')).toContainText('xyzzyq')
    await expect(page.locator('[data-hits] li')).toHaveCount(0)
    const link = page.locator('[data-none] a[href]').last()
    await expect(link).toHaveAttribute('href', all)
    expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    // The Latin-name example is a search that finds something (the test content has species in Vietnamese only).
    if (path === '/tim-kiem/') {
      await page.locator('[data-none] a.sci').click()
      await expect(page.locator('[data-hits] li').first()).toBeVisible()
    }
    expect(errors).toEqual([])
  })
}

test('a search of several words far apart on a page still lists it (only one place shows in its excerpt)', async ({ page }) => {
  for (const q of ['betta bể nhỏ', 'cá neon bể nhỏ', 'cá neon nước mềm']) {
    await page.goto(`/tim-kiem/?q=${encodeURIComponent(q)}`)
    await expect(page.locator('[data-hits] li').first(), q).toBeVisible()
    await expect(page.locator('[data-none]'), q).toBeHidden()
  }
})

test('tapping "Xem thêm kết quả" twice quickly loads the next page once', async ({ page }) => {
  await page.goto('/tim-kiem/?q=c')
  const more = page.locator('[data-more]')
  // One letter gives the fixture build more than one page of results. On aquatome.com it matches ~3,500 pages, and a
  // fresh page takes 6–7 s to rank them (Pagefind's index for "c…"), past the 5 s default: the live check failed on it.
  await expect(more).toBeVisible({ timeout: 20_000 })
  await more.evaluate(b => { (b as HTMLButtonElement).click(); (b as HTMLButtonElement).click() })
  await expect(page.locator('[data-hits] li')).not.toHaveCount(10)
  const hrefs = await page.$$eval('[data-hits] li a', as => as.map(a => a.getAttribute('href')))
  expect(new Set(hrefs).size, 'each result once').toBe(hrefs.length)
})

test('an empty site search shows the field and a hint, not a count or a no-results message', async ({ page }) => {
  await page.goto('/tim-kiem/')
  await expect(page.locator('input[type=search]')).toBeFocused()
  await expect(page.locator('[data-hint]')).toBeVisible()
  await expect(page.locator('[data-none]')).toBeHidden()
  await expect(page.locator('[data-status]')).toHaveText('')
  // Typing searches, and clearing goes back to the empty state.
  await page.locator('input[type=search]').fill('neon')
  await expect(page.locator('[data-hits] li').first()).toBeVisible()
  await expect(page).toHaveURL(/\?q=neon/)
  await page.getByRole('button', { name: 'Xóa' }).click()
  await expect(page.locator('[data-hits] li')).toHaveCount(0)
  await expect(page.locator('[data-hint]')).toBeVisible()
})
