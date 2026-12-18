import { expect, test } from 'vitest'
import { headingSubject, linkTerms } from '../src/link-terms'

const T = [
  { key: 'species:a', href: '/vi/ca/neon-xanh/', names: ['Paracheirodon simulans', 'Cá neon xanh'] },
  { key: 'species:b', href: '/vi/ca/neon/', names: ['Cá neon'] },
  { key: 'genus:p', href: '/vi/phan-loai/p/', names: ['Paracheirodon'], exact: true },
  { key: 'equipment:loc', href: '/vi/thiet-bi/loc/', names: ['bộ lọc', 'máy lọc'] },
]

test('first occurrence per target, longest name wins, case-insensitive Vietnamese, exact Latin', () => {
  const html = '<p>Cá neon xanh và cá neon. Lại cá neon xanh (Paracheirodon simulans). Chi Paracheirodon, không phải paracheirodon. Cần Bộ lọc tốt.</p>'
  const r = linkTerms(html, T, 'ml')
  expect(r.keys).toEqual(['species:a', 'species:b', 'genus:p', 'equipment:loc'])
  expect(r.html).toContain('<a href="/vi/ca/neon-xanh/" class="ml">Cá neon xanh</a> và <a href="/vi/ca/neon/" class="ml">cá neon</a>')
  expect(r.html).toContain('Chi <a href="/vi/phan-loai/p/" class="ml">Paracheirodon</a>, không phải paracheirodon')
  expect(r.html).toContain('<a href="/vi/thiet-bi/loc/" class="ml">Bộ lọc</a>')
  expect(r.html.match(/neon-xanh/g)).toHaveLength(1)
})

test('a worm\'s name is never read out of "ấu trùng"', () => {
  const worms = [{ key: 'glossary:trung-chi', href: '/vi/thuat-ngu/trung-chi/', names: ['Trùng chỉ', 'trùn chỉ'] }, { key: 'glossary:artemia', href: '/vi/thuat-ngu/artemia/', names: ['ấu trùng artemia'] }]
  expect(linkTerms('<p>Ấu trùng chỉ ăn Chaetoceros. Các ấu trùng chỉ lớn được trong nước lợ.</p>', worms, 'gl').keys).toEqual([])
  expect(linkTerms('<p>Ấu trùng chỉ ăn ấu trùng artemia, rồi trùng chỉ.</p>', worms, 'gl').keys).toEqual(['glossary:artemia', 'glossary:trung-chi'])
})

test('never inside existing links or headings; seen carries across calls; no-hit html is unchanged', () => {
  const r = linkTerms('<h2>Cá neon</h2><p><a href="/x">cá neon</a> rồi cá neon</p>', T, 'ml')
  expect(r.html).toBe('<h2>Cá neon</h2><p><a href="/x">cá neon</a> rồi <a href="/vi/ca/neon/" class="ml">cá neon</a></p>')
  const seen = new Set(['species:b'])
  expect(linkTerms('<p>cá neon</p>', T, 'ml', seen)).toEqual({ html: '<p>cá neon</p>', keys: [] })
  expect(linkTerms('<p>Cá neonxanh</p>', T, 'ml').keys).toEqual([]) // word boundaries
})

test('a page never links its own names, even when another page shares them; per-target class', () => {
  const targets = [{ key: 'species:other', href: '/vi/ca/other/', names: ['Cá chạch mặt ngựa lùn'] }, { key: 'glossary:ph', href: '/vi/thuat-ngu/ph/', names: ['pH'], cls: 'gl' }]
  const r = linkTerms('<p>Cá chạch mặt ngựa lùn ưa pH thấp.</p>', targets, 'ml', new Set(), new Set(['cá chạch mặt ngựa lùn']))
  expect(r.html).toBe('<p>Cá chạch mặt ngựa lùn ưa <a href="/vi/thuat-ngu/ph/" class="gl">pH</a> thấp.</p>')
})

test('a target with a tip carries it on the link, escaped', () => {
  const targets = [{ key: 'glossary:nh3', href: '/vi/thuat-ngu/amoniac/', names: ['Amoniac', 'NH3'], cls: 'gl', tip: { term: 'Amoniac', text: 'Chất "độc" <với> cá & tép' } }]
  expect(linkTerms('<p>Đo NH3 mỗi tuần.</p>', targets, 'ml').html).toBe('<p>Đo <a href="/vi/thuat-ngu/amoniac/" class="gl" data-term="Amoniac" data-tip="Chất &quot;độc&quot; &lt;với> cá &amp; tép">NH3</a> mỗi tuần.</p>')
})

// 2026-11-01, the 5-gallon nano guide: "3. Cá neon xanh (Paracheirodon simulans)", then "cá neon xanh" in its text linked
// P. innesi, the site's "Cá neon xanh". The 11-fish guide: "8. Cá cherry barb (Puntius titteya)".
const fish = [
  { key: 'species:paracheirodon-innesi', href: '/vi/ca/ca-neon-xanh/', names: ['Paracheirodon innesi', 'Cá neon xanh', 'Cá neon thường'] },
  { key: 'species:paracheirodon-simulans', href: '/vi/ca/ca-neon-xanh-luc/', names: ['Paracheirodon simulans', 'Cá neon xanh lục'] },
  { key: 'species:puntius-titteya', href: '/vi/ca/ca-anh-dao/', names: ['Puntius titteya', 'Cá anh đào'] },
  { key: 'species:puntigrus-tetrazona', href: '/vi/ca/ca-tu-van/', names: ['Puntigrus tetrazona', 'Tiger barb'] },
  { key: 'genus:Paracheirodon', href: '/vi/phan-loai/p/', names: ['Paracheirodon'], exact: true },
  { key: 'group:tetras', href: '/vi/nhom/tetras/', names: ['cá tetra'] },
]
test('a name before a scientific name in brackets links to that species, on the whole page, the heading too', () => {
  const r = linkTerms('<h3>3. Cá neon xanh (Paracheirodon simulans)</h3><p>Nhìn qua thì cá neon xanh giống cá neon thường.</p>', fish, 'ml')
  expect(r.html).toContain('<a href="/vi/ca/ca-neon-xanh-luc/" class="ml">cá neon xanh</a> giống <a href="/vi/ca/ca-neon-xanh/" class="ml">cá neon thường</a>')
  expect(r.keys).toEqual(['species:paracheirodon-simulans', 'species:paracheirodon-innesi'])
  // A name the site doesn't have yet becomes the species' name on this page.
  const t = linkTerms('<h3>8. Cá cherry barb (Puntius titteya)</h3><p>Không như cá hổ (Tiger barb), cá cherry barb hiền.</p>', fish, 'ml')
  expect(t.html).toContain('<a href="/vi/ca/ca-anh-dao/" class="ml">cá cherry barb</a> hiền')
  expect(linkTerms('<p>Cá cherry barb (Puntius titteya) hiền.</p>', fish, 'ml').keys).toEqual(['species:puntius-titteya'])
})

test('a scientific name the site has no page for, in a genus it has, leaves the name unlinked; a group keeps its name', () => {
  expect(linkTerms('<p>Cá neon xanh (Paracheirodon axelrodi) đẹp.</p>', fish, 'ml').keys).toEqual(['genus:Paracheirodon'])
  expect(linkTerms('<p>Một loài cá tetra (Paracheirodon innesi) và cá tetra khác.</p>', fish, 'ml').html).toContain('<a href="/vi/nhom/tetras/" class="ml">cá tetra</a> (<a href="/vi/ca/ca-neon-xanh/"')
  expect(linkTerms('<p>Cá neon xanh (Paracheirodon innesi).</p>', fish, 'ml').html).toContain('<a href="/vi/ca/ca-neon-xanh/" class="ml">Cá neon xanh</a>')
})

test('what a heading is about: its scientific name in brackets decides, else the only fish it names', () => {
  expect(headingSubject('3. Cá neon xanh (Paracheirodon simulans)', fish)?.key).toBe('species:paracheirodon-simulans')
  expect(headingSubject('8. Cá cherry barb (Puntius titteya)', fish)?.key).toBe('species:puntius-titteya')
  expect(headingSubject('Cá anh đào', fish)?.key).toBe('species:puntius-titteya')
  expect(headingSubject('Cá anh đào và cá neon thường', fish)).toBeUndefined()
  expect(headingSubject('Lời kết', fish)).toBeUndefined()
  expect(headingSubject('11. Cá neon thường (Paracheirodon axelrodi)', fish)).toBeUndefined() // a species without a page here, whatever its name
})

// 2026-11-16, the live site's page check on every deploy: the green-water guide's "water sprite (Ceratopteris siliquosa)"
// linked C. thalictroides, which has "water sprite" among its names. The site has no page for C. siliquosa, and a plant's
// genus has no page of its own to say the site knows it: its scientific name says so (LinkTarget.sci).
const ferns = [
  { key: 'plant:ceratopteris-thalictroides', href: '/vi/cay/duong-xi-nuoc/', names: ['Ceratopteris thalictroides', 'Dương xỉ nước', 'water sprite'], sci: 'Ceratopteris thalictroides' },
  { key: 'plant:salvinia-natans', href: '/vi/cay/beo-tai-chuot/', names: ['Salvinia natans'], sci: 'Salvinia natans' },
]
test("a plant named with another species' scientific name, of a genus the site has, isn't linked to the one it has", () => {
  const r = linkTerms('<p>Misalnya Salvinia natans, water sprite (Ceratopteris siliquosa), hornwort.</p>', ferns, 'ml')
  expect(r.keys).toEqual(['plant:salvinia-natans'])
  expect(r.html).not.toContain('/vi/cay/duong-xi-nuoc/')
  // Its own scientific name, or none, still links it.
  expect(linkTerms('<p>Water sprite (Ceratopteris thalictroides) mọc nhanh.</p>', ferns, 'ml').keys).toEqual(['plant:ceratopteris-thalictroides'])
  expect(linkTerms('<p>Thêm water sprite cho bể.</p>', ferns, 'ml').keys).toEqual(['plant:ceratopteris-thalictroides'])
  // A heading about the species without a page is about none of the site's plants.
  expect(headingSubject('Water sprite (Ceratopteris siliquosa)', ferns)).toBeUndefined()
  expect(headingSubject('Water sprite (Ceratopteris thalictroides)', ferns)?.key).toBe('plant:ceratopteris-thalictroides')
})

// 2026-11-07, a design lab: the "5 easy plants" guide's "Pogostemon stellatus Octopus" linked P. stellatus (strong light,
// CO₂), when the easy Octopus shops sell is P. quadrifolius, whose page has "Pogostemon stellatus 'Octopus'". The 50 red
// plants guide wrote it ‘Octopus’. A trade or cultivar name is the same name with or without its quotes, in any style.
const plants = [
  { key: 'plant:pogostemon-stellatus', href: '/vi/cay/stellatus/', names: ['Pogostemon stellatus', 'Cây sao nước'] },
  { key: 'plant:pogostemon-quadrifolius', href: '/vi/cay/quadrifolius/', names: ['Pogostemon quadrifolius', "Pogostemon stellatus 'Octopus'"] },
  { key: 'species:hypancistrus-sp', href: '/vi/ca/l066/', names: ["Hypancistrus sp. 'L066'", "Sterba's cory"] },
]
test('a trade or cultivar name in quotes links its page however the text quotes it, or with no quotes', () => {
  for (const written of ['Pogostemon stellatus Octopus', "Pogostemon stellatus 'Octopus'", 'Pogostemon stellatus ‘Octopus’', 'Pogostemon stellatus “Octopus”', 'Pogostemon stellatus "Octopus"', 'pogostemon stellatus octopus']) {
    expect(linkTerms(`<p>${written} mọc nhanh.</p>`, plants, 'ml').keys, written).toEqual(['plant:pogostemon-quadrifolius'])
  }
  // The species alone is still the species, and a name with one apostrophe is as it was.
  expect(linkTerms('<p>Pogostemon stellatus cần CO₂.</p>', plants, 'ml').keys).toEqual(['plant:pogostemon-stellatus'])
  expect(linkTerms("<p>Sterba's cory và Hypancistrus sp. L066.</p>", plants, 'ml').keys).toEqual(['species:hypancistrus-sp'])
  expect(linkTerms('<p>Sterbas cory.</p>', plants, 'ml').keys).toEqual([])
  // Its own page doesn't link it, however it is written, nor the species its first words name.
  expect(linkTerms('<p>Pogostemon stellatus Octopus mọc nhanh.</p>', plants, 'ml', new Set(['plant:pogostemon-quadrifolius'])).keys).toEqual([])
  // A heading about it is about it.
  expect(headingSubject('3. Pogostemon stellatus Octopus', plants)?.key).toBe('plant:pogostemon-quadrifolius')
})
