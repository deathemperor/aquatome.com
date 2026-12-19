import { readFileSync } from 'node:fs'
import { loadAll } from '@aq/schema'
import { expect, test } from 'vitest'
import { searchAliases } from '../src/lib/search'
import { NAMED_WINDOW, namedFirst, withinReach } from '../src/scripts/search-rank'

const doc = (url: string, title: string, aka = '') => ({ url, meta: { title, aka } })
const urls = (ds: { url: string }[]) => ds.map(d => d.url)

test('sa tùng is first for its title and every other name, ahead of a guide that mentions it', async () => {
  const c = await loadAll({ root: new URL('./fixture-content', import.meta.url).pathname, lang: 'vi', publicBuild: false })
  const m = c.materials.find(m => m.id === 'lua-sa-tung')!
  const aka = searchAliases(m.t, undefined, m.names)
  const ds = [doc('guide', 'Chọn lũa sa tùng cho bể'), doc('material', m.t.name, aka)]
  for (const query of [m.t.name, ...m.t.altNames, ...m.names, 'sa tung', 'lua sa tung', 'kim sa tung']) {
    expect(namedFirst(query, ds)[0]!.url, query).toBe('material')
  }
})

test('a page named exactly what was searched for comes first, by its title or another name; the rest keep their order', () => {
  // Pagefind's live order for "neon" and "bảy màu" on 2026-11-01.
  const neon = [doc('bong-neon', 'Cá bống neon', 'Elacatinus oceanops, Cá bống neon xanh'), doc('neon-xanh', 'Cá neon xanh', 'Paracheirodon innesi, Cá neon, Neon tetra'), doc('neon-vua', 'Cá neon vua')]
  expect(urls(namedFirst('neon', neon))).toEqual(['neon-xanh', 'bong-neon', 'neon-vua'])
  const guppy = [doc('koi', 'Bảy màu koi'), doc('tai-voi', 'Cá bảy màu tai voi'), doc('bay-mau', 'Cá bảy màu', 'Poecilia reticulata, Guppy')]
  expect(urls(namedFirst('bảy màu', guppy))).toEqual(['bay-mau', 'koi', 'tai-voi'])
})

test('accents, đ, a leading "cá" and a name in brackets are matched as readers type them', () => {
  const ds = [doc('lam-phan', 'Cá đĩa lam phấn'), doc('dia', 'Cá đĩa', 'Symphysodon discus'), doc('betta', 'Cá betta (cá xiêm)')]
  expect(urls(namedFirst('cá dĩa', ds))[0]).toBe('dia')
  expect(urls(namedFirst('ca dia', ds))[0]).toBe('dia')
  expect(urls(namedFirst('Betta', ds))[0]).toBe('betta')
})

// The chief of staff, 2026-11-13: renamed for the owner, each lands on its own page; the apple snails' "ốc táo" and the
// water hyacinth's "bèo tây" find no fish or frogbit first.
test('the names keepers use come first, and words another page shares only in part move nothing', () => {
  const ds = [doc('oc-mystery', 'Ốc mystery', 'Pomacea diffusa, Ốc táo gai, Mystery snail'), doc('ca-tao-do', 'Cá táo đỏ', 'Glossolepis incisus, Red rainbowfish, Cá cầu vồng đỏ, Cá cầu vồng táo đỏ'), doc('beo-nhat', 'Bèo Nhật', 'Limnobium laevigatum, Amazon frogbit')]
  expect(urls(namedFirst('táo đỏ', ds))[0]).toBe('ca-tao-do')
  expect(urls(namedFirst('cá cầu vồng táo đỏ', ds))[0]).toBe('ca-tao-do')
  expect(urls(namedFirst('cầu vồng đỏ', ds))[0]).toBe('ca-tao-do')
  expect(urls(namedFirst('bèo nhật', ds))[0]).toBe('beo-nhat')
  expect(urls(namedFirst('ốc táo', ds))).toEqual(urls(ds))
  expect(urls(namedFirst('bèo tây', ds))).toEqual(urls(ds))
})

test("a page's old name, kept as another name too, is one alias", () => {
  const t = { name: 'Cá đĩa', altNames: ['Discus', 'Cá đĩa nâu'], redirectFrom: [{ slug: 'ca-dia-nau', name: 'Cá đĩa nâu' }] }
  expect(searchAliases(t, 'Symphysodon aequifasciatus')).toBe('Symphysodon aequifasciatus, Discus, Cá đĩa nâu, Cá dĩa, Cá dĩa nâu')
})

// 2026-11-13: the skunk cory's page forwards the address it had under a tube worm's name, and search never finds it by the worm.
test('an old address forwarded with no name adds no alias', () => {
  const t = { name: 'Cá chuột skunk', altNames: ['Skunk Cory'], redirectFrom: [{ slug: 'ca-ditrupa-arietina', name: '' }] }
  expect(searchAliases(t, 'Corydoras arcuatus')).toBe('Corydoras arcuatus, Skunk Cory')
})

// Pagefind's live order on 2026-12-18. "cá" begins "Cách" and "các", so a guide to planting a glass, its title ending in "hậu
// cảnh", came first for "cá cảnh", and Nanosphronemus and Nanobagrus before the nano tanks.
test('a page whose name holds every word typed, whole, comes before one that only begins with them', () => {
  const pets = [doc('ly', 'Cách trồng cây cho ly thủy sinh mini theo tiền, trung, hậu cảnh'), doc('amano', 'Tép Amano và các loài tép cảnh nhỏ: Khả năng nuôi chung'), doc('betta', 'Hướng dẫn chăm sóc cá betta – loài cá cảnh tốt nhất cho người mới bắt đầu'), doc('bat', 'Cách bắt cá cảnh như người chuyên nghiệp')]
  expect(urls(namedFirst('cá cảnh', pets))).toEqual(['betta', 'bat', 'ly', 'amano'])
  const nano = [doc('gemma', 'Cá Nanosphronemus gemma'), doc('armatus', 'Cá bagrid lùn Nanobagrus armatus'), doc('ke', 'Bố trí phòng nhiều bể nano: kệ, chỗ đặt bể và cách sưởi')]
  expect(urls(namedFirst('bể nano', nano))).toEqual(['ke', 'gemma', 'armatus'])
  // In any order, by another name, and after a page named exactly so.
  expect(urls(namedFirst('cá đĩa', [doc('oc', 'Ốc đĩa California'), doc('bac', 'Cá neon đĩa bạc'), doc('khac', 'Discus', 'Symphysodon, Cá đĩa xanh'), doc('dia', 'Cá đĩa')]))).toEqual(['dia', 'bac', 'khac', 'oc'])
})

test('the words are in one name, and one part of it: a list of topics after a colon is not a name', () => {
  // 2026-12-18, "độ pH": the guide to pH stays before one to a fern whose title goes "nhiệt độ, pH".
  const ph = [doc('ph', 'pH, GH, KH trong bể cá là gì: cách đo, chỉnh và xử lý pH tụt'), doc('duong-xi', 'Trồng dương xỉ Java cho người mới: đèn, nhiệt độ, pH và cách bám lũa')]
  expect(urls(namedFirst('độ ph', ph))).toEqual(['ph', 'duong-xi'])
  // A full stop is part of a name.
  expect(urls(namedFirst('betta sanggau', [doc('a', 'Cá betta đỏ'), doc('b', "Betta sp. 'Sanggau'")]))).toEqual(['b', 'a'])
  expect(urls(namedFirst('cá neon', [doc('a', 'Tép neon'), doc('b', 'Blue dream', 'Tép xanh, Neon shrimp, Cá tép')]))).toEqual(['a', 'b'])
})

test('a word typed with its tone is held by that word, wherever the tone is written; one typed without, by any', () => {
  const ds = [doc('loc', 'Cá lóc bông'), doc('loc-ca', 'Lọc cho bể cá'), doc('thuy', 'Đèn bể thủy sinh')]
  expect(urls(namedFirst('lọc cá', ds))).toEqual(['loc-ca', 'loc', 'thuy'])
  expect(urls(namedFirst('loc ca', [...ds].reverse()))).toEqual(['loc-ca', 'loc', 'thuy'])
  expect(urls(namedFirst('đèn thuỷ sinh', ds))).toEqual(['thuy', 'loc', 'loc-ca'])
})

// 2026-12-18, "ไม้น้ำ" (aquatic plants): split at its spaces, only the list's later pages hold the word by itself.
test('Thai is written without spaces between words, so a search in it keeps the order it had', () => {
  const ds = [doc('nano', 'วิธีจัดตู้ไม้น้ำขนาดเล็ก (ตู้นาโน): ขั้นตอนเซ็ตตู้'), doc('trang-6', 'ไม้น้ำ หน้า 6'), doc('cay', 'ไม้น้ำ')]
  expect(urls(namedFirst('ไม้น้ำ', ds))).toEqual(['cay', 'nano', 'trang-6'])
})

// A genus's list is named "Betta", as the fish is.
test('a page named exactly so is brought among the best, behind a fish of that name there', () => {
  const hits = [...Array.from({ length: 45 }, (_, i) => ({ id: `${i}`, meta: { title: i === 1 ? 'Cá betta (cá xiêm)' : `Cá betta ${i}` } as Record<string, string> })), { id: 'list', meta: { title: 'Betta' } }, { id: 'last', meta: { title: 'Cá mún' } }]
  const reached = withinReach(hits, new Set(['list']))
  expect(namedFirst('betta', reached.slice(0, NAMED_WINDOW)).slice(0, 3).map(h => h.id)).toEqual(['1', 'list', '0'])
  expect(reached.map(h => h.id).sort()).toEqual(hits.map(h => h.id).sort())
  for (const named of [new Set<string>(), new Set(['3']), new Set(['elsewhere'])]) expect(withinReach(hits, named)).toEqual(hits)
  expect(withinReach(hits.slice(0, 3), new Set(['1']))).toEqual(hits.slice(0, 3))
})

test('no page with that name, or a blank query: Pagefind\'s order unchanged', () => {
  const ds = [doc('a', 'Tép blue dream'), doc('b', 'Tép quạt')]
  expect(urls(namedFirst('tép', ds))).toEqual(['a', 'b'])
  expect(urls(namedFirst('  ', ds))).toEqual(['a', 'b'])
})

// Shared with the iOS app's tests, which run the app's own search on the same cases.
type Vectors = { cases: { note: string; query: string; items: { name: string; sub?: string; aka?: string[]; kind: string }[]; first: string[] }[] }
const v: Vectors = JSON.parse(readFileSync(new URL('../../../protocols/search-vectors.json', import.meta.url), 'utf8'))

test('each shared case starts with the pages named what was searched for, as the app\'s search does', () => {
  expect(v.cases.length).toBeGreaterThan(5)
  for (const c of v.cases) {
    // Each page's title and its `aka` metadata, as a species, breed or plant page sets them.
    const docs = c.items.map(i => ({ meta: { title: i.name, aka: searchAliases({ name: i.name, altNames: i.aka ?? [] }, i.sub) } }))
    const titles = namedFirst(c.query, docs).map(d => d.meta.title)
    expect(new Set(titles.slice(0, c.first.length)), `${c.note}: ${titles.join(' · ')}`).toEqual(new Set(c.first))
  }
})
