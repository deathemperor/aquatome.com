import { readFileSync } from 'node:fs'
import { PictureSet } from '@aq/schema'
import { describe, expect, test } from 'vitest'
import { checkDist, checkPage, fishSections, loadFacts, type Facts } from '../scripts/page-check'
import { DIST, page } from './dist'
import { localizePath } from '../src/lib/i18n'

const facts = await loadFacts(process.env.CONTENT_ROOT!)

// Every page of the fixture build passes every check. A real exception goes into the check, with its reason.
test('no built page shows a picture twice, a wrong fish, a wrong link, a fish without its photo, wrong contents or an empty section', () => {
  expect(checkDist(DIST, facts)).toEqual([])
})

// The owner's report of 15 Nov: the fiddler crab's page said "Loài cá" at the head of its trail, as about 100 crabs',
// shrimps', snails', frogs', newts' and corals' pages did; and the site's own lines called them fish too (the Writing
// Lead, 17 Nov: the range's "có thể là cá do người thả ra"). The fixture's shrimp is one: its page and its group's say
// "Loài" there, no line of the site's calls it a fish, and the check over every
// page (the test above; live, every such page) finds "Loài cá" and every such line on any of them.
test('a shrimp\'s page and its group\'s trails say "Loài", and the check finds "Loài cá" there, and every line that calls it a fish', () => {
  for (const path of ['/ca/tep-red-cherry/', '/nhom/shrimp/']) {
    expect(facts.notFish, path).toContain(path)
    const { html, dom } = page(path)
    expect(dom.querySelector('nav.crumb a')!.text, path).toBe('Loài')
    expect(checkPage(path, html, facts).filter(p => p.check === 'not-fish'), path).toEqual([])
  }
  const { html, dom } = page('/ca/tep-red-cherry/')
  expect(html).toContain('con dài ')
  // The card's tips on tap say no fish either (Codex's read, 17 Nov: the size tip was "Chiều dài của cá khi trưởng thành.").
  const tips = dom.querySelectorAll('[data-tip]').map(e => e.getAttribute('data-tip'))
  expect(tips).toEqual(expect.arrayContaining(['Chiều dài khi trưởng thành.', 'Khoảng nhiệt độ nước mà loài này sống khỏe, tính bằng °C.']))
  expect(tips).not.toContain('Chiều dài của cá khi trưởng thành.')
  // The page as it was before 17 Nov: "Loài cá" in its trail and its structured data's, "cá gì" in its description, "cá
  // dài" in its card's size line, its card's tips, and (on a page with records outside its range, as 147 were live) the
  // range's line.
  const before = html.replace(/(<a href="\/ca\/"[^>]*>)Loài<\/a>/, '$1Loài cá</a>').replace('"name":"Loài"', '"name":"Loài cá"')
    .replaceAll('nuôi chung với con gì, sinh sản.', 'nuôi chung với cá gì, sinh sản.').replace('con dài ', 'cá dài ')
    .replace('</main>', '<p>GBIF có 9 ghi nhận ngoài tự nhiên. Ghi nhận ở nơi khác có thể là cá do người thả ra, hoặc nhận nhầm loài.</p></main>')
    .replaceAll('Chiều dài khi trưởng thành.', 'Chiều dài của cá khi trưởng thành.').replaceAll('Khoảng nhiệt độ nước mà loài này sống khỏe', 'Khoảng nhiệt độ nước mà cá sống khỏe')
  expect(checkPage('/ca/tep-red-cherry/', before, facts).filter(p => p.check === 'not-fish').map(p => p.detail).sort()).toEqual([
    'trail: "Loài cá"', 'structured data\'s trail: "Loài cá"',
    'line "Cách nuôi, thức ăn, nuôi chung với cá gì, sinh sản.": "Cách nuôi, thức ăn, nuôi chung với cá gì, sinh sản."',
    'line "cá dài {cm}": "cá dài"',
    'line "Ghi nhận ở nơi khác có thể là cá do người thả ra, hoặc nhận nhầm loài.": "Ghi nhận ở nơi khác có thể là cá do người thả ra, hoặc nhận nhầm loài."',
    'line "Chiều dài của cá khi trưởng thành.": "Chiều dài của cá khi trưởng thành."',
    'line "Khoảng nhiệt độ nước mà cá sống khỏe, tính bằng °C.": "Khoảng nhiệt độ nước mà cá sống khỏe, tính bằng °C."',
  ].sort())
  // A group's numbered page is its page, at each language's address (/id/kelompok/shrimp/halaman/2/), its trail in that
  // language's words. The fixture's shrimp is written in Vietnamese alone, so the other languages' group page is put in
  // their facts here (Codex's read: without it the numbered page was never checked).
  const group = (word: string) => page('/nhom/shrimp/').html.replace(/(<a href="\/ca\/"[^>]*>)Loài<\/a>/, `$1${word}</a>`)
  for (const [lang, word] of [['vi', 'Loài cá'], ['id', 'Spesies ikan'], ['th', 'สายพันธุ์ปลา'], ['ms', 'Spesies ikan']] as const) {
    const path = localizePath(lang, '/vi/nhom/shrimp/trang/2/')
    const known = { ...facts, notFish: new Set([...facts.notFish, localizePath(lang, '/vi/nhom/shrimp/')]) }
    expect(known.notFish.has(path), path).toBe(false)
    expect(checkPage(path, group(word), known).filter(p => p.check === 'not-fish').map(p => p.detail), path).toContain(`trail: "${word}"`)
  }
  expect(facts.notFish).not.toContain('/ca/ca-galaxy/')
})

// A reason to keep a species away is about that species: on a fish's page, a crayfish kept away for eating what fits its
// mouth isn't "Cá săn mồi"; a fish kept away for it is.
test('a reason to keep a shrimp, a crab or a snail away doesn\'t call it a fish', () => {
  const mates = (href: string, why: string) => `<html><body><main><h1>Cá neon vua</h1><section class="mates"><ul><li><a href="${href}"><span class="nm">X<span class="why" data-reason="predator">${why}</span></span></a></li></ul></section></main></body></html>`
  const found = (html: string) => checkPage('/ca/ca-neon-vua/', html, facts).filter(p => p.check === 'not-fish').map(p => p.detail)
  expect(found(mates('/ca/tep-red-cherry/', 'Cá săn mồi, ăn con nào vừa miệng'))).toEqual(['reason for /ca/tep-red-cherry/: "Cá săn mồi, ăn con nào vừa miệng"'])
  expect(found(mates('/ca/tep-red-cherry/', 'Săn mồi, ăn con nào vừa miệng'))).toEqual([])
  expect(found(mates('/ca/ca-galaxy/', 'Cá săn mồi, ăn con nào vừa miệng'))).toEqual([])
  // A fin nipper that isn't a fish: "Hay cắn vây", not "… vây cá".
  expect(found(mates('/ca/tep-red-cherry/', 'Hay cắn vây cá'))).toEqual(['reason for /ca/tep-red-cherry/: "Hay cắn vây cá"'])
  expect(found(mates('/ca/tep-red-cherry/', 'Hay cắn vây'))).toEqual([])
  // The page's own fish, named in the shrimp's reason, is that fish's name.
  expect(found(mates('/ca/tep-red-cherry/', 'Chỉ dài 3 cm, có thể bị Cá neon vua ăn'))).toEqual([])
})

// 2026-11-02, the check on aquatome.com: "rêu Java (Vesicularia dubyana)", "Amazon sword (Echinodorus amazonicus)" linked
// the right plants under old names their pages didn't list. A plant's former scientific names (`synonyms`) are its own:
// the fixture's "ráy nana (Anubias nana)" in the setup guide fails the test above without them.
test("a plant's former scientific names are its names, for the checks and for the links", () => {
  expect(facts.living.get('plant:anubias-barteri-nana')!.names).toContain('anubias nana')
  expect(facts.targets.vi.find(t => t.key === 'plant:anubias-barteri-nana')!.names).toContain('Anubias nana')
  const { dom } = page('/huong-dan/setup-be-thuy-sinh-dau-tien/')
  const a = dom.querySelector('.prose a[href="/cay/ray-nana/"]')!
  expect([a.text, a.nextSibling?.rawText.slice(0, 15)]).toEqual(['ráy nana', ' (Anubias nana)'])
})

// A list's cards show one picture wherever they are built: the HTML's first page, and the cards the browser builds from
// the list's data file for "Xem thêm" or a filter. None shows a picture the page shows already (above the list, or an
// earlier card), so the page the browser adds to keeps the rule too (lib/pictures.ts listPictures).
test.each([
  ['/huong-dan/', 'guides', '#guide-start img', '#guide-list > a'],
  ['/ca/', 'species', 'section.breeds img', 'main div[data-slug]'],
  ['/cay/', 'plants', '', 'main article.pc[data-slug]'],
])('the cards of %s and of its data file show the same pictures, none twice', (path, file, above, cards) => {
  const { dom } = page(path)
  const items = JSON.parse(readFileSync(`${DIST}/data/vi/${file}.json`, 'utf8')) as { photo?: { src: string } }[]
  const html = dom.querySelectorAll(cards).filter(x => !x.closest('template')).map(x => x.querySelector('img')?.getAttribute('src'))
  expect(html.length).toBeGreaterThan(0)
  expect(html).toEqual(items.slice(0, html.length).map(i => i.photo?.src))
  const pics = new PictureSet(facts.hashes)
  for (const src of [...(above ? dom.querySelectorAll(above).map(x => x.getAttribute('src')!) : []), ...items.flatMap(i => i.photo ? [i.photo.src] : [])]) {
    expect(pics.has(src), src).toBe(false)
    pics.add(src)
  }
})

describe('each check, on a page made to fail it', () => {
  const T = { key: 'species:a', href: '/ca/a/', names: ['Aus bus', 'Cá a'] }
  const U = { key: 'species:b', href: '/ca/b/', names: ['Aus cus', 'Cá b'] }
  const f: Facts = {
    hashes: { 'https://m/1.webp': '0d4367a7830b31d1', 'https://m/2.webp': '0d4367a7830b31d3' },
    byPath: new Map([['/ca/a/', 'species:a'], ['/ca/b/', 'species:b']]),
    living: new Map([['species:a', { names: new Set(['aus bus', 'cá a']), photos: new Set(['https://m/a.webp']) }], ['species:b', { names: new Set(['aus cus', 'cá b']), photos: new Set(['https://m/b.webp', 'https://m/b2.webp']) }]]),
    owner: new Map([['https://m/a.webp', 'species:a'], ['https://m/b.webp', 'species:b']]),
    targets: { vi: [T, U], id: [T, U], th: [T, U], ms: [T, U] },
    genera: new Set(['Aus']),
    credits: new Map([['https://m/c1.webp', new Set(['https://src/c1'])], ['https://m/c2.webp', new Set(['https://src/c2', 'https://src/c2-again'])]]),
    notFish: new Set(),
    sourceWords: {},
  }
  const fig = (src: string, href?: string) => `<figure class="inl"><img src="${src}" width="1" height="1" alt=""><figcaption>${href ? `<a href="${href}">x</a>` : ''}</figcaption></figure>`
  const checks = (html: string) => checkPage('/huong-dan/x/', html, f).map(p => p.check)
  test('a page that ships with a link marker left in it (localizeLinks), in any language', () => {
    expect(checks('<p>Lũa \uE0000b6f2c1e-1d2a-4c3b-9e8f-7a6b5c4d3e2f\uE001</p>')).toEqual(['link-mark'])
    expect(checks('<p>Lũa</p>')).toEqual([])
  })
  test('one picture in two files, a card\'s thumb of it, a video\'s two thumbnails', () => {
    expect(checks(`<img src="https://m/1.webp"><img src="https://m/2-480.webp"><img src="https://i.ytimg.com/vi/v/hq.jpg"><img src="https://i.ytimg.com/vi_webp/v/mq.webp"><template><img src="https://m/1.webp"></template>`)).toEqual(['repeat', 'repeat'])
  })
  // 15 November: a term's rows, a fish's tank mates and the guide cards under fish, plants and products showed photos the
  // page's credits left out. A credit is a link to (or the data-src of) the source a record of that photo names.
  test('a photo shown without its credit: the footer\'s list, a figure\'s ©, a caption\'s line; the photo\'s small copy too', () => {
    const credited = (html: string) => `<img src="https://m/c1-480.webp"><img src="https://m/c2.webp">${html}`
    expect(checks(credited(''))).toEqual(['uncredited', 'uncredited'])
    expect(checks(credited('<div id="photo-credits"><a href="https://src/c1">A</a></div><a class="cite pic" href="https://src/c2-again">©</a>'))).toEqual([])
    expect(checks(credited('<span class="pic-by" data-src="https://src/c1"></span><a href="https://src/c2/more">B</a>'))).toEqual(['uncredited'])
    // A text source's link to the article a photo came from is no credit: no author, no licence.
    expect(checks(credited('<p>Theo <a href="https://src/c1">bài gốc</a></p><div id="photo-credits"><a href="https://src/c2">B</a></div>'))).toEqual(['uncredited'])
    expect(checks('<template><img src="https://m/c1.webp"></template><img src="https://m/x.webp">')).toEqual([])
  })
  test('a whole tile\'s blurred ground is a backdrop, not the picture twice', () => {
    expect(checks(`<span class="whole"><img class="ground" src="https://m/1-480.webp" alt="" aria-hidden="true"><img src="https://m/1-480.webp" alt=""></span>`)).toEqual([])
  })
  test('a figure of another fish under a fish\'s heading; a fish\'s section with no photo', () => {
    expect(checks(`<div class="prose"><h3>1. Cá a (Aus bus)</h3><p>…</p>${fig('https://m/b.webp')}<h3>2. Cá b (Aus cus)</h3><p>…</p></div>`)).toEqual(['wrong-fish', 'missing-photo'])
    expect(checks(`<div class="prose"><h3>1. Cá a (Aus bus)</h3><p>…</p>${fig('https://m/x.webp', '/ca/b/')}<h3>2. Cá b (Aus cus)</h3><p>…</p>${fig('https://m/b.webp')}</div>`)).toEqual(['wrong-fish'])
  })
  test('a name linked to another fish than its scientific name in brackets, in the text or in the heading', () => {
    expect(checks(`<div class="prose"><p><a href="/ca/a/">Cá a</a> (Aus cus) và <a href="/ca/a/">Cá a</a> (Aus bus).</p></div>`)).toEqual(['wrong-link'])
    expect(checks(`<div class="prose"><h3>Cá xanh (Aus cus)</h3><p><a href="/ca/a/">cá xanh</a> đẹp.</p></div>`)).toEqual(['wrong-link'])
    expect(checks(`<div class="prose"><p><a href="/ca/a/">Cá a</a> (German blue ram).</p></div>`)).toEqual([]) // not a scientific name
  })
  test('contents that disagree with the headings; numbers out of order', () => {
    const toc = (items: string) => `<nav class="toc"><ol>${items}</ol></nav>`
    expect(checks(`${toc('<li><a href="#a">Một</a></li><li><a href="#b">Hai</a></li>')}<div class="prose"><h3 id="b">Hai</h3><p>…</p><h3 id="a">Một</h3><p>…</p></div>`)).toEqual(['toc', 'toc'])
    expect(checks(`${toc('<li><a href="#a">Một</a></li>')}<div class="prose"><h3 id="a">Mốt</h3><p>…</p></div>`)).toEqual(['toc'])
    // The list's own number must be the heading's: an unnumbered heading first shifts every number after it.
    expect(checks(`${toc('<li><a href="#i">Giới thiệu</a></li><li><a href="#a">Cá</a></li>')}<div class="prose"><h3 id="i">Giới thiệu</h3><p>…</p><h3 id="a">1. Cá</h3><p>…</p></div>`)).toEqual(['toc'])
    expect(checks(`${toc('<li class="un"><a href="#i">Giới thiệu</a></li><li value="1"><a href="#a">Cá</a></li>')}<div class="prose"><h3 id="i">Giới thiệu</h3><p>…</p><h3 id="a">1. Cá</h3><p>…</p></div>`)).toEqual([])
    expect(checks(`<div class="prose"><h3>1. A</h3><p>…</p><h3>3. B</h3><p>…</p><h3>1. C</h3><p>…</p></div>`)).toEqual(['toc']) // a new list may start again at 1
    expect(checks(`<div class="prose"><h3>Mở đầu</h3><p>…</p><h3>3. A</h3><p>…</p><h3>2. B</h3><p>…</p><h3>1. C</h3><p>…</p></div>`)).toEqual([]) // a countdown
    // A heading over sub-sections is an h2 with an entry of its own, its numbered run in a list under it, numbered there.
    const group = `<div class="prose"><h2 id="g">Ưu điểm</h2><h3 id="a">1. Lọc</h3><p>…</p><h3 id="b">2. Đẹp</h3><p>…</p><h3 id="k">Kết luận</h3><p>…</p></div>`
    expect(checks(`${toc('<li><a href="#g">Ưu điểm</a><ol><li><a href="#a">Lọc</a></li><li><a href="#b">Đẹp</a></li></ol></li><li><a href="#k">Kết luận</a></li>')}${group}`)).toEqual([])
    expect(checks(`${toc('<li><a href="#a">Lọc</a></li><li><a href="#b">Đẹp</a></li><li><a href="#k">Kết luận</a></li>')}${group}`)).toEqual(['toc', 'toc', 'toc', 'toc'])
  })
  test('a heading with nothing under it: nothing until a heading of its level or higher, or the end', () => {
    expect(checks(`<div class="prose"><h3>Ưu điểm</h3><h3>Nhược điểm</h3><p>…</p><h3>Để lại bình luận</h3></div>`)).toEqual(['empty-section', 'empty-section'])
    expect(checks(`<div class="prose"><h2>Phần một</h2><h2>Lựa chọn loài</h2><h3>Botia dario</h3><p>…</p><h2>Kết luận</h2></div>`)).toEqual(['empty-section', 'empty-section'])
    // A heading over sub-sections, an h2 (lib/toc.ts), has them under it.
    expect(checks(`<div class="prose"><h2>Lựa chọn loài</h2><h3>Botia dario</h3><p>…</p><h3>Botia kubotai</h3><p>…</p></div>`)).toEqual([])
  })
})

// The Design Lead, 19 Dec 2026: the big photo opens the album on itself, and over words in the page's language.
test('a big photo that opens another photo, or over its source\'s words', () => {
  const at = '/ca/ca-neon-xanh/', { html } = page(at), found = (h: string, path = at) => checkPage(path, h, facts).filter(p => p.check === 'album' || p.check === 'words')
  expect(found(html)).toEqual([])
  expect(found(html.replace('"c":"Cá neon xanh bơi trong bể cây"', '"c":"Neon tetras (Paracheirodon innesi)"'))).toEqual([{ check: 'words', detail: 'Neon tetras (Paracheirodon innesi)' }])
  // Words no content has (the live site, some hours older), and each other language's own.
  type Album = { photos: { u: string; c?: string }[] }
  const withAlbum = (photos: (was: Album['photos']) => Album['photos']) => html.replace(/(<script type="application\/json"[^>]*>)(\{[^<]*"photos":[\s\S]*?)(<\/script>)/, (_, open, json, close) => {
    const a = JSON.parse(json) as Album
    return open + JSON.stringify({ ...a, photos: photos(a.photos) }) + close
  })
  const says = (path: string, words: string) => found(withAlbum(([first, ...rest]) => [{ ...first!, c: words }, ...rest.map(({ c: _, ...p }) => p)]), path).map(p => p.detail)
  expect(says(at, 'A school of neon tetras')).toEqual(['A school of neon tetras'])
  for (const [path, ours, theirs] of [
    ['/th/fish/x/', 'ปลานีออนว่ายในตู้ไม้น้ำ', 'A school of neon tetras'], ['/th/fish/x/', 'ปลานีออน', 'Cá neon xanh bơi trong bể cây'],
    ['/id/ikan/x/', 'Ikan neon berenang di akuarium', 'Cá neon xanh bơi trong bể cây'], ['/ms/ikan/x/', 'Ikan neon berenang', 'Neon tetras (Paracheirodon innesi)'],
  ] as const) {
    facts.sourceWords.ms!.add('Neon tetras (Paracheirodon innesi)') // the test content has no neon in Malay
    expect([says(path, ours), says(path, theirs)], path).toEqual([[], [theirs]])
  }
  // Every other photo of the album too: a partner's file name stood under three fish's until 19 Dec 2026.
  const second = (c: string, path = at) => found(withAlbum(all => all.map(({ c: _, ...p }, i) => (i === 1 ? { ...p, c } : p))), path)
  expect(second('Hoa trên thân cây')).toEqual([])
  expect(second('ปลานีออน', '/th/fish/x/')).toEqual([])
  for (const c of ['451802-brevibora-schwarm', 'Brevibora dorsiocellata', 'Süßwasserfisch im Tiergarten Schönbrunn']) for (const path of [at, '/th/fish/x/']) expect(second(c, path), path).toEqual([{ check: 'words', detail: c }])
  // Ours left untranslated, by its small words alone, on the other languages' pages.
  for (const path of ['/id/ikan/x/', '/ms/ikan/x/', '/th/fish/x/']) expect(second('Hoa trên thân cây', path), path).toEqual([{ check: 'words', detail: 'Hoa trên thân cây' }])
  const big = /<button[^>]*\bplate\b[\s\S]*?<img src="([^"]+)"/.exec(html)![1]!
  expect(found(html.replace(`"photos":[{"u":"${big}"`, '"photos":[{"u":"https://media.aquatome.com/x/1.webp"'))).toEqual([{ check: 'album', detail: `the big photo shows ${big}, opens https://media.aquatome.com/x/1.webp` }])
})

// 2026-11-01, aquarium Co-op's 5-gallon guide: the pea puffer 4 times (the guide's own photo and the puffer page's, one
// picture in two files; the cards; the next guide's borrowed cover), the green neon tetra linked to the neon tetra.
describe('the nano guide (the owner\'s report)', () => {
  const path = '/huong-dan/ca-nano-cho-be-19-lit/'
  const { html, dom } = page(path)
  test('shows no picture twice', () => {
    expect(checkPage(path, html, facts).filter(p => p.check === 'repeat')).toEqual([])
  })
  test('its own angelfish photo sits in the angelfish\'s section, the page\'s copy of it nowhere', () => {
    const h = dom.querySelectorAll('.prose h3')
    const under = (i: number) => { const out: string[] = []; for (let n = h[i]!.nextElementSibling; n && n.tagName !== 'H3'; n = n.nextElementSibling) out.push(...n.querySelectorAll('img').map(x => x.getAttribute('src')!), ...(n.tagName === 'IMG' ? [n.getAttribute('src')!] : [])); return out }
    expect(under(0)).toEqual(['https://media.aquatome.com/aquariumcoop/00000000000000b1.webp'])
    expect(under(2)).toEqual(['https://media.aquatome.com/aquariumcoop/00000000000000b2.webp']) // "celestial pearl danios"
    expect(html).not.toContain('commons/0c21cb038569ae13')
  })
  test('the name before a scientific name in brackets links that species', () => {
    expect(dom.querySelector('.prose a[href="/ca/ca-neon-vua/"]')?.text).toBe('cá neon xanh')
    expect(dom.querySelector('.prose a[href="/ca/ca-neon-xanh/"]')).toBeNull()
  })
})

// 2026-11-01, Spruce Pets' "11 easiest fish": 4 of 11 fish sections had a photo; the goldfish under the molly, the tiger
// barb (named in passing) under the cherry barb.
test('the easy-fish guide (the owner\'s report): each fish section shows that fish', () => {
  const path = '/huong-dan/ca-de-nuoi-nhat-cho-nguoi-moi/'
  const { html, dom } = page(path)
  expect(fishSections(path, html, facts).map(x => [x.fish, x.photo])).toEqual([
    ['species:symphysodon-aequifasciatus', true], ['species:mikrogeophagus-ramirezi', true], ['species:boraras-brigittae', true], ['species:neocaridina-davidi', true],
  ])
  expect(checkPage(path, html, facts)).toEqual([])
  // "Năm loài dễ nuôi" over the numbered fish, "Chăm sóc chung" over "Thay nước": a level above them, the fish nested
  // under theirs in the contents.
  expect(dom.querySelectorAll('.prose h2').map(h => h.text)).toEqual(['Năm loài dễ nuôi', 'Chăm sóc chung'])
  expect(dom.querySelectorAll('nav.toc > ol > li').map(li => [li.querySelector('a')!.text, li.querySelectorAll('ol a').length])).toEqual([
    ['Năm loài dễ nuôi', 5], ['Chăm sóc chung', 0], ['Thay nước', 0], ['Cho ăn', 0], ['Lời kết', 0],
  ])
  // The guide's own photo in its section, captioned with the fish's name and its page.
  const own = dom.querySelector('img[src="https://media.aquatome.com/sprucepets/00000000000000c3.webp"]')!.closest('figure')!
  expect(own.querySelector('figcaption a')?.getAttribute('href')).toBe('/ca/ca-boraras-do/')
  expect(dom.querySelector('.prose')!.innerHTML).not.toContain('Cacatuoides') // the apisto, named in passing, shows nowhere in the text
})
