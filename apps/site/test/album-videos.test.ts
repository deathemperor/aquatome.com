import { expect, test } from 'vitest'
import type { Photo, SpeciesEntity } from '@aq/schema'
import { PageDoc, type Block } from '@aq/schema/app-page'
import { fishDoc } from '../src/lib/app-page'
import { getContent } from '../src/lib/content'

// A fish's videos with an approved still follow its photos in the app's album, and count with them toward the six an album
// needs (docs/design/album-videos.md): the page's `album`, and its `gallery` with a photo and six in all.
type Gallery = Extract<Block, { t: 'gallery' }>
const photo = (n: number): Photo => ({
  url: `https://media.aquatome.com/processed/album-${n}.webp`, width: 1200, height: 800, author: `Tác giả ${n}`, licence: 'cc-by-4.0',
  sourceUrl: `https://example.org/photo/${n}`,
}) as unknown as Photo
const video = (n: number, o: Partial<SpeciesEntity['videos'][number]> = {}) => ({ youtubeId: `clip-${n}`.padEnd(11, '-'), title: `Video ${n}`, durationSec: 333.4, lang: 'vi', ...o })
const box = { x: 0.1, y: 0.2, w: 0.5, h: 0.4 }
const still = (n: number) => ({ poster: { url: `https://media.aquatome.com/stills/${n}.webp`, width: 1280, height: 720, box } })

async function page(photos: number, videos: SpeciesEntity['videos'], lang: 'vi' | 'ms' = 'vi') {
  // The one fish the fixture content has in another language too.
  const c = await getContent(lang), was = c.species.find(s => s.id === 'apistogramma-cacatuoides')!
  const album = Array.from({ length: photos }, (_, i) => photo(i + 1))
  const s = { ...was, photos: album.slice(0, 1), videos }
  const doc = await fishDoc(lang, { ...c, species: c.species.map(x => (x.id === s.id ? s : x)), galleries: { ...c.galleries, [s.id]: album } }, s, new Set())
  expect(PageDoc.safeParse(doc).error).toBeUndefined()
  return { doc, gallery: doc.blocks.find((b): b is Gallery => b.t === 'gallery') }
}

test('a video with an approved still is in the album, with its channel where it has one; one without is in the Video part alone', async () => {
  const { doc } = await page(1, [video(1, { ...still(1), channel: 'Aquarium Co-op' }), video(2), video(3, still(3))])
  expect(doc.album).toEqual({ videos: [
    { youtubeId: 'clip-1-----', title: 'Video 1', durationSec: 333, channel: 'Aquarium Co-op', poster: { src: 'https://media.aquatome.com/stills/1.webp', w: 1280, h: 720, box } },
    { youtubeId: 'clip-3-----', title: 'Video 3', durationSec: 333, poster: { src: 'https://media.aquatome.com/stills/3.webp', w: 1280, h: 720, box } },
  ] })
  expect(doc.blocks.find(b => b.t === 'videos')).toMatchObject({ items: [{ youtubeId: 'clip-1-----' }, { youtubeId: 'clip-2-----' }, { youtubeId: 'clip-3-----' }] })
}, 120_000)

test('no video with a still: no album, and the photos count alone', async () => {
  const { doc, gallery } = await page(5, [video(1), video(2)])
  expect(doc.album).toBeUndefined()
  expect(gallery).toBeUndefined()
}, 120_000)

test('photos and videos together count toward six', async () => {
  expect((await page(4, [video(1, still(1))])).gallery).toBeUndefined()
  const { gallery } = await page(5, [video(1, still(1))])
  expect(gallery?.photos).toHaveLength(5)
  // The page's own photo is at its head, so the strip has the other four.
  expect(gallery?.strip).toEqual([1, 2, 3, 4])
}, 120_000)

test('a fish whose one photo heads its page has its album with five videos, and one with no photo has none', async () => {
  const clips = [1, 2, 3, 4, 5, 6].map(n => video(n, still(n)))
  const { gallery } = await page(1, clips.slice(0, 5))
  expect(gallery?.photos).toHaveLength(1)
  expect(gallery?.strip).toEqual([])
  const none = await page(0, clips)
  expect(none.gallery).toBeUndefined()
  expect(none.doc.album?.videos).toHaveLength(6)
}, 120_000)

test('a page in another language has no video spoken in Vietnamese in its album', async () => {
  const { doc } = await page(1, [video(1, still(1)), video(2, { ...still(2), lang: 'en' })], 'ms')
  expect(doc.album?.videos.map(v => v.youtubeId)).toEqual(['clip-2-----'])
}, 120_000)
