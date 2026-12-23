import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { beforeAll, expect, test, vi } from 'vitest'
import { loadAll, type Content } from '@aq/schema'
import { LANGS } from '@aq/schema/langs'
import { localizePath } from '../src/lib/i18n'
import { albumOf, hasAlbum } from '../src/lib/photo-page'
import { plantParts } from '../src/lib/plant-page'
import { renamedPages } from '../src/lib/renamed'
import { sitemapEntries } from '../src/lib/sitemap'
import { galleryParent } from '../worker/paths'

// Live checks 43567146477, 43569272679 and 43570533645, 14 Nov 2026: the sitemap listed a plant's photo page in Malay
// (/ms/tumbuhan/cryptocoryne-spiralis-red/foto/) that the build never made. Its gallery holds 6 files, two of them one
// picture (perceptual hashes 5 bits apart), and an album counts 6 distinct pictures. Since 18 Nov an album opens over its
// fish's or plant's page and has no page of its own (the owner, 17 Nov: "opening a new page for it is unnecessary"):
// every address it had forwards to that page.
let content: Content
vi.mock('../src/lib/content', () => ({ getContent: async () => content }))

let base: Content
beforeAll(async () => {
  base = await loadAll({ root: fileURLToPath(new URL('./fixture-content', import.meta.url)), lang: 'vi', publicBuild: false })
})

// Distinct pictures and two files of the same picture (one bit apart).
const FAR = ['0000000000000000', 'ffffffffffffffff', '00000000ffffffff', 'ffffffff00000000', '0000ffff0000ffff', 'ffff0000ffff0000']
const SAME = [FAR[0]!, '0000000000000001']
const PLANT = 'cryptocoryne-wendtii'

/** The fixture with the plant's gallery as photos whose pictures have these hashes. */
function withGallery(hashes: string[]): Content {
  const photos = base.galleries[PLANT]!.slice(0, hashes.length)
  expect(photos).toHaveLength(hashes.length)
  return { ...base, galleries: { ...base.galleries, [PLANT]: photos }, pictureHashes: { ...base.pictureHashes, ...Object.fromEntries(photos.map((p, i) => [p.url, hashes[i]!])) } }
}

test('one distinct picture is enough for an album', () => {
  const plant = { id: PLANT }
  const album = albumOf(withGallery(SAME), 'plants', plant)
  expect(album).toHaveLength(1)
  expect(hasAlbum(album)).toBe(true)
  expect(hasAlbum([])).toBe(false)
})

// The Design Lead, 19 Dec 2026: a tap on a page's big photo opens the viewer on it, at 1. On 778 of 2,385 fish pages the
// gallery hadn't it, on 173 it came later, and 1,153 have no gallery.
test('a page\'s big photo is the first of its album, once, wherever its gallery has it; the strip under it still shows eight', () => {
  const plant = base.plants.find(p => p.id === PLANT)!, lead = plant.photos[0]!, photo = (i: number) => ({ ...lead, url: `https://media.aquatome.com/x/${i}.webp` })
  const ten = Array.from({ length: 10 }, (_, i) => photo(i)), copy = photo(99)
  const of = (gallery: typeof ten, o = {}) => plantParts('vi', { ...base, galleries: { ...base.galleries, [PLANT]: gallery }, pictureHashes: { [lead.url]: SAME[0]!, [copy.url]: SAME[1]! } }, plant, o)
  for (const [where, gallery] of [['not in it', ten], ['in the middle', [...ten.slice(0, 4), lead, ...ten.slice(4)]], ['another file of it', [...ten.slice(0, 4), copy, ...ten.slice(4)]]] as const) {
    const p = of([...gallery])
    expect(p.gallery, where).toEqual([lead, ...ten])
    expect(p.strip, where).toEqual([null, ...ten.slice(0, 8)])
  }
  expect(of([]).gallery).toEqual([lead])
  // The app's copy keeps the gallery's own order, and its count.
  expect(of(ten, { app: true }).gallery).toEqual(ten)
  expect(of(ten, { app: true }).strip).toEqual(ten.slice(0, 8))
})

// The Design Lead, 19 Dec 2026, on the first build: Cá betta's big photo opened with its source's English words in place of
// the album's Vietnamese caption of the same picture (49 fish), and 1,502 other pages' with words no page had shown.
test('a big photo opens with the album\'s words for that picture, else its own, and only those in the page\'s language', () => {
  const ours = 'Cá betta đực đuôi hồng xanh trong bể nền đá tối', theirs = 'Siamese fighting fish (Betta splendens)', malay = 'Ikan laga jantan berekor merah jambu'
  const plant = base.plants.find(p => p.id === PLANT)!, { caption: _, ...bare } = plant.photos[0]!
  const says = (lead?: string, same?: string, { url = bare.url, captions }: { url?: string; captions?: Set<string> } = {}) => {
    const photo = (caption?: string, url = bare.url) => ({ ...bare, url, ...(caption ? { caption } : {}) })
    const c = { galleries: { [PLANT]: [photo('Cây khác', 'https://media.aquatome.com/x/1.webp'), ...(same === undefined ? [] : [photo(same, url)])] }, pictureHashes: { [bare.url]: SAME[0]!, [`${bare.url}?2`]: SAME[1]! }, captions }
    return albumOf(c, 'plants', { id: PLANT }, photo(lead))[0]!.caption
  }
  // The album has the picture, by its address or as another file: its words.
  expect(says(theirs, ours)).toBe(ours)
  expect(says(theirs, ours, { url: `${bare.url}?2` })).toBe(ours)
  expect(says(ours, '')).toBe(ours) // the album's copy has none, and the photo's own is ours
  // It hasn't: the photo's own, if they are Vietnamese; not an English line that names a place here.
  expect(says(ours)).toBe(ours)
  expect(says(theirs)).toBeUndefined()
  expect(says('Male specimen from Đồng Tháp province, southern Vietnam.')).toBeUndefined()
  // Ours in letters other languages share, told by a small word: the album's copy, or the photo's own.
  expect(says(theirs, 'Hoa trên thân cây')).toBe('Hoa trên thân cây')
  expect(says('Hoa trên thân cây')).toBe('Hoa trên thân cây')
  // The album's own words may be a source's too, and then the photo's, if those are ours.
  expect(says(ours, 'Captive-raised juvenile.')).toBe(ours)
  expect(says(undefined, 'Captive-raised juvenile.')).toBeUndefined()
  // Another language: only the captions translated for it.
  const captions = new Set([malay])
  expect(says(theirs, malay, { captions })).toBe(malay)
  expect(says(malay, undefined, { captions })).toBe(malay)
  expect(says(theirs, undefined, { captions })).toBeUndefined()
})

// Until 19 Dec 2026 three fish's albums said "451802-brevibora-schwarm" and the like: a partner's photo comes with its file's
// name. And six of our captions stood in Vietnamese on Malay pages, not translated yet.
test('an album\'s other photos say our words in the page\'s language, or nothing: the app\'s copy too', () => {
  const plant = base.plants.find(p => p.id === PLANT)!, { caption: _, ...bare } = plant.photos[0]!
  const photo = (caption: string, i: number, source?: 'glaser') => ({ ...bare, url: `https://media.aquatome.com/x/${i}.webp`, caption, ...(source ? { source } : {}) })
  const words = ['451802-brevibora-schwarm', 'Brevibora dorsiocellata', 'Specimen from the Río Nanay, Peru.']
  const gallery = [...words.map((w, i) => photo(w, i, 'glaser')), photo('Süßwasserfisch im Tiergarten Schönbrunn', 3), photo('Hoa trên thân cây', 4), photo('Tép đỏ', 5), photo('Bunga di batang', 6)]
  const says = (captions?: Set<string>, lead?: typeof bare) => albumOf({ galleries: { [PLANT]: gallery }, pictureHashes: {}, ...(captions ? { captions } : {}) }, 'plants', plant, lead).map(p => p.caption)
  const none = [undefined, undefined, undefined, undefined]
  expect(says()).toEqual([...none, 'Hoa trên thân cây', 'Tép đỏ', undefined])
  expect(says(new Set(['Bunga di batang']))).toEqual([...none, undefined, undefined, 'Bunga di batang'])
  expect(says(undefined, bare)).toEqual([undefined, ...none, 'Hoa trên thân cây', 'Tép đỏ', undefined])
  // The six of ours that only small words tell, and an English line that names a place of ours.
  const six = ['Hai bông hoa tím trên cành Bacopa caroliniana', 'Lá chia thùy và hoa Rau má Brazil', 'Hai bông hoa vàng Ludwigia lá kim cùng lá xanh', 'Hoa Murdannia keisak trên lá dài', 'Lá và hoa Nymphoides hydrophylla trong ao', 'Lá tròn và bông hoa Peperomia prostrata trên thân cây']
  const keeps = (words: string[]) => albumOf({ galleries: { [PLANT]: words.map((w, i) => photo(w, i)) }, pictureHashes: {} }, 'plants', plant).map(p => p.caption)
  expect(keeps(six)).toEqual(six)
  for (const w of ['bông', 'cành', 'cùng', 'trong', 'và', 'trên', 'cây']) expect(keeps([`Hoa ${w} la`]), w).toEqual([`Hoa ${w} la`])
  expect(keeps(['Male specimen from Đồng Tháp province, southern Vietnam.'])).toEqual([undefined])
  expect(albumOf({ galleries: { [PLANT]: gallery }, pictureHashes: {} }, 'plants', plant)[0]).toMatchObject({ author: bare.author, licence: bare.licence, source: 'glaser' }) // its credit stays
})

test('another language\'s content says which captions are ours, translated; Vietnamese content needs no list', async () => {
  const ms = await loadAll({ root: fileURLToPath(new URL('./fixture-content', import.meta.url)), lang: 'ms', publicBuild: false })
  expect([...ms.captions!]).toContain('Ikan laga jantan merah')
  expect(base.captions).toBeUndefined()
})

test('a plant shows a strip only when the album adds a picture to its lead', () => {
  const plant = base.plants.find(p => p.id === PLANT)!
  const lead = plant.photos[0]!
  const extra = base.galleries[PLANT]!.find(p => p.url !== lead.url)!
  const withPhotos = (...photos: typeof plant.photos) =>
    plantParts('vi', { ...base, galleries: { ...base.galleries, [PLANT]: photos }, pictureHashes: {} }, plant)

  expect(withPhotos(lead, extra).strip).toEqual([null, extra])
  expect(withPhotos(lead).strip.filter(Boolean)).toEqual([])
})

// The strip's reader, 21 Nov: an album's order is its photos' addresses (an old /anh/ address's #aN opens the Nth) and the
// app's album order, so it stays the gallery's, a marked Glaser photo first included.
test('an album keeps its gallery\'s order, a marked Glaser photo first included', () => {
  const clean = base.galleries[PLANT]![0]!
  const marked = { ...base.galleries[PLANT]![1]!, source: 'glaser' as const }
  const content = { ...base, galleries: { [PLANT]: [marked, clean] }, pictureHashes: {} }
  expect(albumOf(content, 'plants', { id: PLANT }).map(p => p.url)).toEqual([marked.url, clean.url])
})

test('the browser fixtures have a two-photo album with its lead and a lead-only album', async () => {
  for (const [id, count] of [['paracheirodon-innesi', 2], ['boraras-brigittae', 1]] as const) {
    const fish = base.species.find(s => s.id === id)!
    const album = albumOf(base, 'species', fish)
    expect(album).toHaveLength(count)
    expect(album[0]?.url).toBe(fish.photos[0]?.url)
  }
})

test('the sitemap lists no photo page, in any language, a plant with an album or not', async () => {
  const slug = base.plants.find(p => p.id === PLANT)!.t.slug
  for (const c of [withGallery(FAR), withGallery([])]) {
    content = c
    const entries = await sitemapEntries()
    expect(entries.filter(e => e.path.includes(`/${slug}/`)).length, 'the plant\'s own pages are listed').toBeGreaterThanOrEqual(LANGS.length)
    expect(entries.filter(e => galleryParent(e.path)).map(e => e.path)).toEqual([])
  }
})

test("a renamed plant's old photo address leads to its page in one step, at any album length", () => {
  const renamed = (c: Content): Content => ({ ...c, plants: c.plants.map(p => (p.id === PLANT ? { ...p, t: { ...p.t, redirectFrom: [{ slug: 'ten-cu', name: 'Tên cũ' }] } } : p)) })
  const slug = base.plants.find(p => p.id === PLANT)!.t.slug
  expect(renamedPages(renamed(withGallery(FAR)))['/cay/ten-cu/anh/']).toBe(`/cay/${slug}/`)
  const short = renamedPages(renamed(withGallery([])))
  expect(short['/cay/ten-cu/']).toBe(`/cay/${slug}/?tu=ten-cu`)
  expect(short['/cay/ten-cu/anh/']).toBe(`/cay/${slug}/`)
})

// Each language's photo page addresses, written out: the Worker forwards each to its fish's or plant's page, and is asked
// for it (run_worker_first). The Malay one once answered 404 where the Vietnamese one forwarded: its pattern and its line
// had left Malay out. A language that joins fails here until its two forms are listed.
const FORMS: Record<string, [string, string][]> = {
  vi: [['/ca/x/anh/', '/ca/x/'], ['/cay/x/anh/', '/cay/x/']],
  id: [['/id/ikan/x/foto/', '/id/ikan/x/'], ['/id/tanaman/x/foto/', '/id/tanaman/x/']],
  th: [['/th/fish/x/photos/', '/th/fish/x/'], ['/th/plants/x/photos/', '/th/plants/x/']],
  ms: [['/ms/ikan/x/foto/', '/ms/ikan/x/'], ['/ms/tumbuhan/x/foto/', '/ms/tumbuhan/x/']],
}
test('every photo page address forwards to its page in every language, and the Worker is asked for it', () => {
  const config = JSON.parse(readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8').replace(/^\s*\/\/.*$/gm, ''))
  const first: string[] = config.assets.run_worker_first
  const glob = (p: string) => new RegExp(`^${p.split('*').map(s => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*')}$`)
  expect(Object.keys(FORMS).sort()).toEqual([...LANGS].sort())
  for (const lang of LANGS) {
    expect(FORMS[lang]!.map(([from]) => from)).toEqual(['ca', 'cay'].map(kind => localizePath(lang, `/vi/${kind}/x/anh/`)))
    for (const [from, to] of FORMS[lang]!) {
      expect(galleryParent(from), from).toBe(to)
      expect(galleryParent(from.slice(0, -1)), from).toBe(to)
      expect(first.some(r => !r.startsWith('!') && glob(r).test(from)), `${from}: its line in run_worker_first`).toBe(true)
    }
  }
})
