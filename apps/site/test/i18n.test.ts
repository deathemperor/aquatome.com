import { expect, test } from 'vitest'
import { isVietnamese, isVietnameseTitle, langOf, LINK_MARK, localizeLinks, localizePath, routeIn, translator } from '../src/lib/i18n'
import { OTHER_LANGS } from '@aq/schema/langs'
import { readsVietnamese } from '@aq/schema/text'

test('a page file mounted in each language', () => {
  expect(routeIn('vi', 'index.astro')).toBe('/') // Vietnamese pages are at the root
  expect(routeIn('vi', 'ca/[slug].astro')).toBe('/ca/[slug]')
  expect(routeIn('id', 'index.astro')).toBe('/id')
  expect(routeIn('id', 'ca/[slug].astro')).toBe('/id/ikan/[slug]')
  expect(routeIn('th', 'ca/[slug]/anh.astro')).toBe('/th/fish/[slug]/photos')
  expect(routeIn('id', 'cong-cu/the-tich-be.astro')).toBe('/id/alat/volume-akuarium')
  expect(routeIn('th', 'cong-cu/den-chihiros.astro')).toBe('/th/tools/chihiros-light')
  expect(routeIn('id', 'cong-cu/nuoi-chung.astro')).toBe('/id/alat/kecocokan-ikan')
  expect(routeIn('th', 'cong-cu/nuoi-chung.astro')).toBe('/th/tools/tank-mates')
  expect(routeIn('id', 'cong-cu/du-toan-be.astro')).toBe('/id/alat/anggaran-akuarium')
  expect(routeIn('th', 'cong-cu/du-toan-be.astro')).toBe('/th/tools/tank-budget')
  expect(routeIn('th', 'video/kenh/[slug].astro')).toBe('/th/video/channel/[slug]')
  expect(routeIn('id', 'nguon-goc/[...path].astro')).toBe('/id/asal/[...path]')
  expect(routeIn('id', 'ca/index.astro')).toBe('/id/ikan')
})

test('paths: sections and fixed segments, never a slug; query and hash kept', () => {
  expect(localizePath('id', '/vi/ca/anh/')).toBe('/id/ikan/anh/') // a fish whose slug is "anh" stays
  expect(localizePath('id', '/vi/ca/x/anh/?a=1#b')).toBe('/id/ikan/x/foto/?a=1#b')
  expect(localizePath('th', '/vi/cay/x/anh/')).toBe('/th/plants/x/photos/') // a plant's gallery
  expect(localizePath('th', '/vi/')).toBe('/th/')
  expect(localizePath('vi', '/vi/ca/')).toBe('/ca/') // Vietnamese pages are at the root
  expect(localizePath('vi', '/vi/')).toBe('/')
  expect(localizePath('vi', '/vi/cong-cu/nuoi-chung/?ca=x:6#a')).toBe('/cong-cu/nuoi-chung/?ca=x:6#a')
  expect(localizePath('vi', '/ca/x/')).toBe('/ca/x/') // already an address
  expect(localizePath('id', '/go/shopee/')).toBe('/go/shopee/')
})

// The rule (the chief of staff, 14 Nov): the rewriting never writes an address that language doesn't serve; and since the
// pilot (31 Oct), a link to a page that language lacks keeps its words only. The materials pages are Vietnamese only.
const lacks = /\/id\/[^"' >]*vat-lieu|\/id\/[^"' >]*\/lua/
test("a link to a page another language doesn't have keeps its words, in every form the rewriting takes", () => {
  const forms: [string, string][] = [
    ['<p><a href="/vi/vat-lieu/lua/">Lũa</a> và <a href="https://aquatome.com/vi/vat-lieu/lua-sa-tung/">sa tùng</a></p>', '<p>Lũa và sa tùng</p>'],
    [`<a href='/vi/vat-lieu/lua/'>Lũa</a>`, 'Lũa'],
    ['<A HREF="/vi/vat-lieu/lua/">Lũa</A>', 'Lũa'],
    ['<a href = "//aquatome.com/vi/vat-lieu/lua/">Lũa</a>', 'Lũa'],
    ['<a class="x" href="/vi/vat-lieu/lua/?a=1#b">Lũa</a >', 'Lũa'],
    // The three forms the second read found: no quotes; a quoted ">" before the href; a tag with hreflang in upper case,
    // a link between languages, left as it is.
    ['<a href=/vi/vat-lieu/lua/>Lũa</a>', 'Lũa'],
    ['<a title=">" href="/vi/vat-lieu/lua/">Lũa</a>', 'Lũa'],
    // The third read's: a page's address without its trailing "/", and a quoted ">" after the href.
    ['<a href="/vi/vat-lieu/lua">Lũa</a>', 'Lũa'],
    ['<a href="https://aquatome.com/vi/vat-lieu/lua?x=1">Lũa</a>', 'Lũa'],
    ['<a href="/vi/vat-lieu/lua/" title="a > b">Lũa</a>', 'Lũa'],
    // An opening tag it can't read whole (an unclosed quote) keeps the Vietnamese address, which is there.
    ['<a href="/vi/vat-lieu/lua/" title="a>Lũa</a>', '<a href="/vat-lieu/lua/" title="a>Lũa</a>'],
    ['<a href="/vi/vat-lieu/lua/" HREFLANG="vi">Lũa</a>', '<a href="/vi/vat-lieu/lua/" HREFLANG="vi">Lũa</a>'],
    // Structured data: the Vietnamese page for one Indonesian lacks, Indonesian for one it has.
    ['<script type="application/ld+json">{"item":"https://aquatome.com/vi/vat-lieu/lua/"},{"item":"https://aquatome.com/vi/ca/x/"}</script>',
      '<script type="application/ld+json">{"item":"https://aquatome.com/vat-lieu/lua/"},{"item":"https://aquatome.com/id/ikan/x/"}</script>'],
  ]
  for (const [html, out] of forms) {
    const got = localizeLinks(html, 'id', 'https://aquatome.com')
    expect(got, html).toBe(out)
    expect(got, html).not.toMatch(lacks)
    expect(got, html).not.toMatch(LINK_MARK)
  }
  // A page the language has is still localized, in the forms the rewriting newly takes too; Vietnamese pages are at the root.
  expect(localizeLinks(`<a href='/vi/ca/x/'>x</a> <a href="//aquatome.com/vi/ca/x/">x</a>`, 'id', 'https://aquatome.com')).toBe(`<a href='/id/ikan/x/'>x</a> <a href="//aquatome.com/id/ikan/x/">x</a>`)
  expect(localizeLinks('<a href="https://aquatome.com/vi/vat-lieu/lua/">Lũa</a>', 'vi', 'https://aquatome.com')).toBe('<a href="https://aquatome.com/vat-lieu/lua/">Lũa</a>')
  // A page Indonesian has, without its trailing "/", is localized as on main.
  expect(localizeLinks('<a href="/vi/ca/x">x</a>', 'id', 'https://aquatome.com')).toBe('<a href="/id/ikan/x">x</a>')
})

test("a page's own text can't forge the marker: a made-up one unwraps nothing and is left for the page check", () => {
  const forged = '\uE000aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa\uE001'
  const html = `<a href="${forged}/vi/ca/x/">x</a> <a href="/vi/ca/y/">y</a> ${forged}`
  expect(localizeLinks(html, 'id', 'https://aquatome.com')).toBe(`<a href="${forged}/vi/ca/x/">x</a> <a href="/id/ikan/y/">y</a> ${forged}`)
})

test('links in a rendered page: own site only, language links untouched', () => {
  const html = '<a href="/vi/ca/x/">x</a><link rel="alternate" hreflang="vi" href="https://aquatome.com/vi/ca/y/"><img src="https://i.ytimg.com/vi/abc/hq.jpg">{"item":"https://aquatome.com/vi/cay/"} ["/vi/*"] <a href="https://example.com/vi/a/">e</a>'
  expect(localizeLinks(html, 'id', 'https://aquatome.com')).toBe(
    '<a href="/id/ikan/x/">x</a><link rel="alternate" hreflang="vi" href="https://aquatome.com/vi/ca/y/"><img src="https://i.ytimg.com/vi/abc/hq.jpg">{"item":"https://aquatome.com/id/tanaman/"} ["/id/*"] <a href="https://example.com/vi/a/">e</a>')
  // A Vietnamese page: the root addresses, on the build's site and on aquatome.com (content's links) alike.
  expect(localizeLinks('<a href="/vi/">h</a><a href="/vi/ca/x/?q=1">x</a> {"url":"http://localhost:4321/vi/cay/"} <a href="https://aquatome.com/vi/gioi-thieu/">a</a> <a href="/data/vi/species.json">d</a>', 'vi', ['http://localhost:4321', 'https://aquatome.com'])).toBe(
    '<a href="/">h</a><a href="/ca/x/?q=1">x</a> {"url":"http://localhost:4321/cay/"} <a href="https://aquatome.com/gioi-thieu/">a</a> <a href="/data/vi/species.json">d</a>')
})

test('the apps keep Vietnamese pages\' /vi/ form until they read the root one (APP_VI_ROOT)', async () => {
  const { APP_VI_ROOT, appLinks, appPath } = await import('../src/lib/i18n')
  expect(APP_VI_ROOT).toBe(false)
  expect(appPath('vi', '/vi/ca/x/')).toBe('/vi/ca/x/')
  expect(appPath('id', '/vi/ca/x/')).toBe('/id/ikan/x/')
  expect(appLinks('<a href="/vi/ca/x/">x</a>', 'vi', 'https://aquatome.com')).toBe('<a href="/vi/ca/x/">x</a>')
  expect(appLinks('<a href="/vi/ca/x/">x</a>', 'th', 'https://aquatome.com')).toBe('<a href="/th/fish/x/">x</a>')
})

test('langOf: path or route pattern', () => {
  expect(langOf('/id/ikan/[slug]')).toBe('id')
  expect(langOf(new URL('https://aquatome.com/th/fish/'))).toBe('th')
  expect(langOf('/vi/ca/')).toBe('vi')
  expect(langOf('/ca/')).toBe('vi')
  expect(langOf('/')).toBe('vi')
  expect(langOf('/go/x/')).toBe('vi')
})

test('t: Vietnamese as is, placeholders filled; a missing translation is recorded', async () => {
  const { missing } = await import('../src/lib/i18n')
  expect(translator('vi')('Các dòng từ {name}', { name: 'Cá A' })).toBe('Các dòng từ Cá A')
  expect(translator('id')('Chuỗi chưa dịch')).toBe('Chuỗi chưa dịch')
  expect(missing.get('id')?.has('Chuỗi chưa dịch')).toBe(true)
  missing.clear()
})

test('src/i18n/client.json lists every ct()/msg() string', async () => {
  const { execFileSync } = await import('node:child_process')
  expect(() => execFileSync('node', ['scripts/i18n-client.mjs', '--check'], { cwd: new URL('..', import.meta.url).pathname, stdio: 'pipe' })).not.toThrow()
})

test('served: the pilot pages; a link to a page the language lacks keeps its text only', async () => {
  const { served, toVi } = await import('../src/lib/i18n')
  expect(served('vi', '/vi/thiet-bi/loc/')).toBe(true)
  expect(served('id', '/vi/ca/x/?q=1')).toBe(true)
  expect(served('id', '/vi/ca/x/anh/')).toBe(false) // an album opens over its fish's page: no page of its own since 18 Nov
  expect(served('id', '/vi/video/x/')).toBe(false)
  expect(served('th', '/vi/cong-cu/the-tich-be/')).toBe(true)
  expect(served('id', '/vi/cong-cu/nuoi-chung/?ca=x')).toBe(true)
  expect(served('th', '/vi/thiet-bi/loc/')).toBe(true)
  expect(served('th', '/vi/video/x/')).toBe(false)
  expect(localizeLinks('<a href="/vi/video/x/" class="x">Video</a> <a href="/vi/ca/">Fish</a> <a href="/vi/video/" hreflang="vi">vi</a>', 'id', ''))
    .toBe('Video <a href="/id/ikan/">Fish</a> <a href="/vi/video/" hreflang="vi">vi</a>')
  expect(toVi('/id/ikan/x/foto/')).toBe('/vi/ca/x/anh/')
  expect(toVi('/th/tools/tank-budget/')).toBe('/vi/cong-cu/du-toan-be/')
  expect(toVi('/id/tanaman/x/foto/')).toBe('/vi/cay/x/anh/')
  expect(toVi('/th/tools/tank-volume/')).toBe('/vi/cong-cu/the-tich-be/')
  expect(toVi('/id/alat/lampu-chihiros/')).toBe('/vi/cong-cu/den-chihiros/')
  expect(localizePath('id', '/vi/cong-cu/den-chihiros/#lich')).toBe('/id/alat/lampu-chihiros/#lich')
  expect(localizePath('th', '/vi/cong-cu/nuoi-chung/?ca=x:6')).toBe('/th/tools/tank-mates/?ca=x:6')
  expect(toVi('/id/alat/kecocokan-ikan/')).toBe('/vi/cong-cu/nuoi-chung/')
  // The data card's explainer, which every card label links to (with a section's anchor).
  expect(localizePath('id', '/vi/gioi-thieu/bang-du-lieu/#do-kho')).toBe('/id/tentang/tabel-data/#do-kho')
  expect(localizePath('th', '/vi/gioi-thieu/bang-du-lieu/')).toBe('/th/about/data-table/')
  expect(toVi('/th/about/data-table/')).toBe('/vi/gioi-thieu/bang-du-lieu/')
  for (const lang of OTHER_LANGS) expect(served(lang, '/vi/gioi-thieu/bang-du-lieu/#nhiet-do'), lang).toBe(true)
  expect(toVi('/vi/ca/')).toBe('/vi/ca/')
  expect(toVi('/ca/x/anh/')).toBe('/vi/ca/x/anh/') // a Vietnamese page's address
  expect(toVi('/')).toBe('/vi/')
})

// A fish group's numbered pages are linked from its page in every language: a link to a page the language isn't served
// would be dropped from the page (the fixture has no Indonesian or Thai species, so only this catches it).
test('numbered pages: the page word in each language, for the guide and plant lists and the fish groups', async () => {
  const { served, toVi } = await import('../src/lib/i18n')
  expect(routeIn('id', 'nhom/[group]/trang/[n].astro')).toBe('/id/kelompok/[group]/halaman/[n]')
  expect(routeIn('th', 'huong-dan/trang/[n].astro')).toBe('/th/guides/page/[n]')
  expect(localizePath('id', '/vi/nhom/catfish/trang/2/')).toBe('/id/kelompok/catfish/halaman/2/')
  expect(localizePath('th', '/vi/nhom/catfish/trang/12/')).toBe('/th/groups/catfish/page/12/')
  expect(localizePath('id', '/vi/huong-dan/trang/3/')).toBe('/id/panduan/halaman/3/')
  expect(localizePath('th', '/vi/cay/trang/2/')).toBe('/th/plants/page/2/')
  expect(toVi('/id/tanaman/halaman/2/')).toBe('/vi/cay/trang/2/')
  expect(toVi('/th/groups/catfish/page/2/')).toBe('/vi/nhom/catfish/trang/2/')
  expect(toVi('/id/panduan/halaman/3/')).toBe('/vi/huong-dan/trang/3/')
  for (const lang of OTHER_LANGS) for (const p of ['/vi/nhom/catfish/trang/2/', '/vi/cay/trang/2/']) expect(served(lang, p), `${lang} ${p}`).toBe(true)
  // A slug that is the page word stays a slug: only the word before a page number at the end is.
  expect(localizePath('id', '/vi/huong-dan/trang/')).toBe('/id/panduan/trang/')
  expect(localizePath('id', '/vi/ca/trang/anh/')).toBe('/id/ikan/trang/foto/')
})

test('licence: the stored permission note shows as none, licence names as they are', async () => {
  const { licenceLabel } = await import('../src/lib/i18n')
  expect(licenceLabel('dùng với sự cho phép')).toBe('')
  expect(licenceLabel('CC BY 4.0')).toBe('CC BY 4.0')
})

test('every UI translation keeps its {placeholders} and Pagefind [PLACEHOLDERS]', async () => {
  const marks = (s: string) => [...s.matchAll(/\{\w+\}|\[[A-Z_]+\]/g)].map(m => m[0]).sort()
  for (const lang of OTHER_LANGS) {
    const dict = (await import(`../src/i18n/${lang}.json`)).default as Record<string, string>
    const lost = Object.entries(dict).filter(([vi, tr]) => marks(vi).join() !== marks(tr).join()).map(([vi]) => vi)
    expect(lost, lang).toEqual([])
  }
})

test('a [...rest] page is served at its index too', async () => {
  const { served } = await import('../src/lib/i18n')
  expect(served('id', '/vi/nguon-goc/')).toBe(true)
  expect(served('id', '/vi/nguon-goc/asia/indonesia/')).toBe(true)
  expect(served('th', '/vi/phan-loai/')).toBe(true)
  expect(served('id', '/vi/video/')).toBe(false)
})

test('a Vietnamese source title is told apart from Spanish or Portuguese ones', () => {
  for (const s of ['Cá Ping Pong (Pearlscale Goldfish) – Sen A', 'Cá betta (cá xiêm) - Hoàng Hà Mobile', 'Vẻ đẹp của dòng cá Betta Halfmoon', 'Cá dĩa', 'Tép Blue Dream - Blue Velvet Shrimp']) expect(isVietnamese(s), s).toBe(true)
  for (const s of ['Tereso Hernández Morales', 'Río Orinoco', 'São Paulo', 'Seriously Fish', 'Balloon Molly - Aquariadise']) expect(isVietnamese(s), s).toBe(false)
})

test('language menu: this page in that language, else the nearest page the language has, else its home', async () => {
  const { switchTo } = await import('../src/lib/i18n')
  expect(switchTo('id', '/vi/ca/ca-neon-vua/', '/id/ikan/neon-kardinal/', true)).toBe('/id/ikan/neon-kardinal/')
  expect(switchTo('th', '/vi/ca/ca-neon-vua/', undefined, true)).toBe('/th/fish/') // no Thai page for this fish
  expect(switchTo('id', '/vi/ca/x/anh/', undefined, true)).toBe('/id/ikan/')
  expect(switchTo('id', '/vi/video/kenh/abc/', undefined, true)).toBe('/id/') // no video section in Indonesian
  expect(switchTo('th', '/vi/moi-cap-nhat/', undefined, false)).toBe('/th/')
  expect(switchTo('vi', '/vi/ca/ca-neon-vua/', undefined, true)).toBe('/ca/')
  expect(switchTo('id', '/404', undefined, false)).toBe('/id/') // not a /vi/…/ path (the 404 page)
  expect(switchTo('th', '/vi/ca', undefined, false)).toBe('/th/')
})

// A source's title or name is Vietnamese when it's written in Vietnamese, not when it names a Vietnamese place: the
// reader's find on #1681, an English article about Sóc Trăng's brine shrimp that a Malay page would have called Vietnamese.
const TITLES_VI = ['Thức Ăn Cá Cảnh - Vi Sinh Cá Cảnh Aquarium Care', 'Cách Nuôi Ấu Trùng Artemia Làm Thức ăn Cho Cá', 'Chợ Thủy Sinh', 'Diễn Đàn Cá Cảnh', 'Cá bầy đàn: nuôi bao nhiêu con là đủ', 'Cá Betta Dạ Quang GloFish – Betta\'s House', 'Tép ong đỏ (Crystal Red Bee – CRS) – Shrimp Touch', 'Halfmoon Việt Nam: Betta Halfmoon', 'Cá Koi – Mytour']
const TITLES_NOT = ['Sóc Trăng farmers reap bumper crop of brine shrimp eggs', 'Shoal', 'Seriously Fish', 'Frozen Fish Food Guide: Types, Storage and Feeding Tips', 'Pakan beku untuk ikan hias']
test('a source titled in Vietnamese is Vietnamese; one that only names a Vietnamese place or fish isn\'t', () => {
  for (const s of TITLES_VI) expect(isVietnameseTitle(s), s).toBe(true)
  for (const s of TITLES_NOT) expect(isVietnameseTitle(s), s).toBe(false)
})

// A caption's rule (@aq/schema/text readsVietnamese) keeps its own copy of the English words: this file is an input of the
// app's runs, which a change to the photos' captions shouldn't start. The two read every title the same.
test('a caption reads as Vietnamese as a source\'s title does', () => {
  for (const s of [...TITLES_VI, ...TITLES_NOT]) expect(readsVietnamese(s), s).toBe(isVietnameseTitle(s))
})
