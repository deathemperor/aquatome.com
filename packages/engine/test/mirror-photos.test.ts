import sharp from 'sharp'
import { mkdir, mkdtemp, readFile, rmdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { deadLooked, photoWaitsFor } from '@aq/schema'
import { mirrorPhotos, mirrorPlan, type MirrorDeps } from '../src/mirror-photos'

const C1280 = 'https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Oscar_%281%29.jpg/1280px-Oscar_%281%29.jpg?utm_source=commons.wikimedia.org'
const C500 = 'https://thumb.wikimedia.org/wikipedia/commons/thumb/a/ab/Oscar_%281%29.jpg/500px-Oscar_%281%29.jpg'
const CO2 = 'https://upload.wikimedia.org/wikipedia/commons/3/32/BioCo2.png'
const INAT = 'https://inaturalist-open-data.s3.amazonaws.com/photos/617421644/medium.jpg'
const OURS = 'https://media.aquatome.com/seriouslyfish/3f28df94d5975f39.webp'
const photo = (url: string, extra: object = {}) => ({ url, width: 1280, height: 960, licence: 'CC BY-SA 4.0', author: 'Ann', sourceUrl: `https://commons.wikimedia.org/wiki/File:${url.length}`, ...extra })

async function root() {
  const r = await mkdtemp(join(tmpdir(), 'aq-mirror-'))
  await mkdir(join(r, 'content/species/astronotus-ocellatus'), { recursive: true })
  await mkdir(join(r, 'content/gallery'), { recursive: true })
  await mkdir(join(r, 'content/equipment'), { recursive: true })
  await mkdir(join(r, 'engine-state'), { recursive: true })
  await writeFile(join(r, 'content/species/astronotus-ocellatus/entity.json'), JSON.stringify({ id: 'astronotus-ocellatus', photos: [photo(C1280, { caption: 'Oscar' }), photo(OURS)] }, null, 2) + '\n')
  await writeFile(join(r, 'content/gallery/astronotus-ocellatus.json'), JSON.stringify({ id: 'astronotus-ocellatus', photos: [photo(C500), photo(INAT)] }, null, 2) + '\n')
  await writeFile(join(r, 'content/equipment/co2.json'), JSON.stringify({ category: 'co2', types: [{ id: 'mini', photo: photo(CO2) }] }, null, 1) + '\n')
  await writeFile(join(r, 'engine-state/_photo-faces.json'), JSON.stringify({ [C1280]: 0 }))
  await writeFile(join(r, 'engine-state/_dead-screen.json'), JSON.stringify({ [C1280]: { dead: false } }))
  await writeFile(join(r, 'engine-state/_photo-dead-owed.json'), JSON.stringify({ [C1280]: '2026-11-21' }))
  return r
}

function deps() {
  const fetched: string[] = [], put: string[] = []
  const d: MirrorDeps = {
    bytes: async u => { fetched.push(u); if (u.includes('/large.')) throw new Error('404'); return new Uint8Array([1]) },
    media: { urlFor: k => `https://media.aquatome.com/${k}`, put: async k => { put.push(k); return { url: `https://media.aquatome.com/${k}`, thumb: `https://media.aquatome.com/${k.replace('.webp', '-480.webp')}`, width: 1200, height: 900 } } },
    sleep: async () => {},
  }
  return { d, fetched, put }
}
const read = async (r: string, f: string) => readFile(join(r, 'content', f), 'utf8')

test('mirrorPlan: one key per Commons file whatever the size or query; iNaturalist asks for the large size first; our own photos are left alone', () => {
  expect(mirrorPlan(C1280)!.key).toBe(mirrorPlan(C500)!.key)
  expect(mirrorPlan(C1280)!.key).toMatch(/^commons\/[0-9a-f]{16}\.webp$/)
  expect(mirrorPlan(INAT)).toEqual({ key: 'inaturalist/617421644.webp', fetch: [INAT.replace('/medium.', '/large.'), INAT] })
  // iNaturalist's oldest photos have no extension after the dot
  expect(mirrorPlan('https://inaturalist-open-data.s3.amazonaws.com/photos/1244973/large.')?.key).toBe('inaturalist/1244973.webp')
  expect(mirrorPlan(OURS)).toBeUndefined()
})

test('mirrorPlan: Flickr (from Openverse) one key per photo id; GBIF one per occurrence photo, fetched at 1200 px; Unsplash stays hot-linked', () => {
  expect(mirrorPlan('https://live.staticflickr.com/8518/8600709463_7a79b898cf_b.jpg')).toEqual({ key: 'flickr/8600709463.webp', fetch: ['https://live.staticflickr.com/8518/8600709463_7a79b898cf_b.jpg'] })
  expect(mirrorPlan('https://live.staticflickr.com/139/326984998_c9d1e0f570.jpg')!.key).toBe('flickr/326984998.webp')
  const g = 'https://api.gbif.org/v1/image/cache/fit-in/500x/occurrence/5008826009/media/8ef0275f1615a4c2927b22de444ec6a0'
  expect(mirrorPlan(g)).toEqual({ key: 'gbif/5008826009-8ef0275f1615a4c2.webp', fetch: [g.replace('500x', '1200x')] })
  expect(mirrorPlan('https://api.gbif.org/v1/occurrence/search?taxonKey=1')).toBeUndefined()
  expect(mirrorPlan('https://images.unsplash.com/photo-1?w=1280&q=80&fm=jpg&fit=max')).toBeUndefined()
})

test('hot-linked photos move to our bucket once each; credit, licence, source link and file formatting are kept; caches follow the new URL', async () => {
  const r = await root()
  const { d, fetched, put } = deps()
  const out = await mirrorPhotos(r, d)
  // The Commons file used by the species page and its gallery is stored once.
  expect(put.sort()).toEqual([mirrorPlan(C1280)!.key, mirrorPlan(CO2)!.key, 'inaturalist/617421644.webp'].sort())
  expect(out).toMatchObject({ mirrored: 3, files: 3, failed: [] })
  // iNaturalist's large size failed: the medium one was used.
  expect(fetched).toContain(INAT)

  const sp = JSON.parse(await read(r, 'species/astronotus-ocellatus/entity.json'))
  expect(sp.photos[0]).toEqual({ ...photo(C1280, { caption: 'Oscar' }), url: `https://media.aquatome.com/${mirrorPlan(C1280)!.key}`, thumb: `https://media.aquatome.com/${mirrorPlan(C1280)!.key.replace('.webp', '-480.webp')}`, width: 1200, height: 900 })
  expect(sp.photos[1].url).toBe(OURS)
  expect(await read(r, 'gallery/astronotus-ocellatus.json')).toMatch(/^\{\n {2}"id"/)
  const co2 = await read(r, 'equipment/co2.json')
  expect(co2).toMatch(/^\{\n "category"/)
  expect(JSON.parse(co2).types[0].photo.url).toContain('media.aquatome.com/commons/')

  const faces = JSON.parse(await readFile(join(r, 'engine-state/_photo-faces.json'), 'utf8'))
  expect(faces[sp.photos[0].url]).toBe(0)
  expect(faces[C1280]).toBe(0)
  const dead = JSON.parse(await readFile(join(r, 'engine-state/_dead-screen.json'), 'utf8'))
  expect(dead[sp.photos[0].url]).toEqual(dead[C1280])
  expect(dead[C1280]).toMatchObject({ dead: false })
  // A photo the dead-fish screen still owes a look keeps waiting at its new address (faces.ts screenNewPhotos).
  expect(JSON.parse(await readFile(join(r, 'engine-state/_photo-dead-owed.json'), 'utf8'))).toEqual({ [C1280]: '2026-11-21', [sp.photos[0].url]: '2026-11-21' })

  // A second run has nothing to do.
  const again = deps()
  expect(await mirrorPhotos(r, again.d)).toMatchObject({ mirrored: 0, files: 0, pending: 0 })
  expect(again.put).toEqual([])
})

test.each(['flickr square placement', 'iNaturalist larger download'])('the mirror receives no verdict from a different rendition (%s)', async kind => {
  const r = await root()
  const flickr = kind.startsWith('flickr')
  const source = flickr ? 'https://live.staticflickr.com/8518/8600709463_7a79b898cf_b.jpg' : INAT
  const other = flickr ? source.replace('_b.jpg', '_q.jpg') : undefined
  const judged = other ?? source
  await writeFile(join(r, 'content/species/astronotus-ocellatus/entity.json'), JSON.stringify({ id: 'astronotus-ocellatus', photos: [photo(source)] }))
  await writeFile(join(r, 'content/gallery/astronotus-ocellatus.json'), JSON.stringify({ id: 'astronotus-ocellatus', photos: other ? [photo(other)] : [] }))
  const file = join(r, 'engine-state/_dead-screen.json')
  await writeFile(file, JSON.stringify({ [judged]: { dead: false } }))
  const secondLookFile = join(r, 'engine-state/_photo-second-look.json')
  const clear = { why: 'dead: withheld', pages: ['species/alpha'], at: '2026-11-26', step: 'the dead-fish screen',
    look: { said: 'clear', on: '2026-11-26', by: 'reviewer' } }
  await writeFile(secondLookFile, JSON.stringify({ [judged]: clear }))
  const owedFile = join(r, 'engine-state/_photo-dead-owed.json')
  await writeFile(owedFile, JSON.stringify({ [judged]: '2026-11-26' }))
  const { d, fetched } = deps()
  d.bytes = async url => { fetched.push(url); return Uint8Array.of(1) }

  await mirrorPhotos(r, d)

  expect(fetched).toContain(mirrorPlan(source)!.fetch[0])
  expect(fetched).not.toContain(judged)
  const screen = JSON.parse(await readFile(file, 'utf8'))
  const secondLook = JSON.parse(await readFile(secondLookFile, 'utf8'))
  const destination = d.media.urlFor(mirrorPlan(source)!.key)
  expect(screen).toEqual({ [judged]: { dead: false } })
  expect(secondLook).toEqual({ [judged]: clear })
  expect(JSON.parse(await readFile(owedFile, 'utf8'))).toEqual({ [judged]: '2026-11-26' })
  expect(deadLooked({ screen, secondLook })(destination)).toBe(false)
  expect(JSON.parse(await read(r, 'species/astronotus-ocellatus/entity.json')).photos[0].url).toBe(destination)
})

test('the uploaded rendition keeps its human clear without copying the source recovery places', async () => {
  const r = await root()
  const file = join(r, 'engine-state/_photo-second-look.json')
  const look = { said: 'clear', by: 'reviewer', on: '2026-11-26' }
  const left = [{ file: 'content/gallery/astronotus-ocellatus.json', index: 0, capture: '1'.repeat(36) }]
  await writeFile(file, JSON.stringify({
    [C1280]: { why: 'dead: withheld', pages: ['species/astronotus-ocellatus'], at: '2026-11-26', step: 'the dead-fish screen',
      off: true, back: '2026-11-26', settled: left, look },
  }))
  const { d } = deps()

  await mirrorPhotos(r, d)

  const mark = JSON.parse(await readFile(file, 'utf8'))
  expect(mark[C1280].settled).toEqual(left)
  const copied = mark[d.media.urlFor(mirrorPlan(C1280)!.key)]
  expect(copied.look).toEqual(look)
  expect(copied).not.toHaveProperty('settled')
  expect(copied).toMatchObject({ off: true, back: look.on })
})

test('a refused crop leaves an independently passed mirror and its verdict intact', async () => {
  const r = await root()
  const square = 'https://live.staticflickr.com/8518/8600709463_7a79b898cf_q.jpg'
  const { d } = deps()
  const mirror = d.media.urlFor(mirrorPlan(square)!.key)
  const page = 'species/astronotus-ocellatus/entity.json'
  const album = 'gallery/astronotus-ocellatus.json'
  const rejected = join(r, 'engine-state/_photo-rejected.json')
  await writeFile(join(r, 'content', page), JSON.stringify({ photos: [photo(mirror)] }))
  await writeFile(join(r, 'content', album), JSON.stringify({ photos: [photo(square), photo(mirror)] }))
  await writeFile(join(r, 'engine-state/_dead-screen.json'), JSON.stringify({ [mirror]: { dead: false } }))
  await writeFile(rejected, JSON.stringify({ [square]: 'dead: withheld' }))

  await mirrorPhotos(r, d)

  expect(JSON.parse(await readFile(rejected, 'utf8'))).toEqual({ [square]: 'dead: withheld' })
  expect(JSON.parse(await read(r, page)).photos).toEqual([photo(mirror)])
  expect(JSON.parse(await read(r, album)).photos).toEqual([photo(square), photo(mirror)])
})

test.each(['refused', 'missing dead look', 'missing face count'])('a passed source is kept when its stored mirror cannot serve (%s)', async blocked => {
  const r = await root()
  const source = 'https://live.staticflickr.com/8518/8600709463_7a79b898cf_b.jpg'
  const { d } = deps()
  const mirror = d.media.urlFor(mirrorPlan(source)!.key)
  const page = 'species/astronotus-ocellatus/entity.json'
  await writeFile(join(r, 'content', page), JSON.stringify({ photos: [photo(source)] }))
  await writeFile(join(r, 'content/gallery/astronotus-ocellatus.json'), JSON.stringify({ photos: [photo(mirror)] }))
  const faces = blocked === 'missing face count' ? { [source]: 0 } : { [source]: 0, [mirror]: 0 }
  await writeFile(join(r, 'engine-state/_photo-faces.json'), JSON.stringify(faces))
  await writeFile(join(r, 'engine-state/_photo-dead-owed.json'), '{}')
  await writeFile(join(r, 'engine-state/_photo-check.json'), JSON.stringify({ [source]: { ok: 'yes', logo: false } }))
  if (blocked === 'missing face count') await writeFile(join(r, 'engine-state/_dead-screen.json'), JSON.stringify({ [mirror]: { dead: false } }))
  if (blocked === 'refused') await writeFile(join(r, 'engine-state/_photo-rejected.json'), JSON.stringify({ [mirror]: 'dead: withheld' }))

  await mirrorPhotos(r, d)

  expect(JSON.parse(await read(r, page)).photos).toEqual([photo(source)])
})

test('a visible album source keeps its place while reuse waits and the upload budget goes to fresh work', async () => {
  const r = await root()
  const source = 'https://live.staticflickr.com/8518/8600709463_7a79b898cf_b.jpg'
  const { d, put } = deps()
  const mirror = d.media.urlFor(mirrorPlan(source)!.key)
  const album = 'gallery/astronotus-ocellatus.json'
  await writeFile(join(r, 'content/species/astronotus-ocellatus/entity.json'), JSON.stringify({ photos: [] }))
  await writeFile(join(r, 'content/gallery/other.json'), JSON.stringify({ photos: [photo(mirror)] }))
  await writeFile(join(r, 'content', album), JSON.stringify({ photos: [photo(source)] }))
  await writeFile(join(r, 'engine-state/_photo-watermarks.json'), JSON.stringify({ [source]: { ocr: [] } }))
  await writeFile(join(r, 'engine-state/_photo-dead-owed.json'), '{}')
  await writeFile(join(r, 'engine-state/_dead-screen.json'), '{}')

  const report = await mirrorPhotos(r, d, { limit: 1 })

  expect(JSON.parse(await read(r, album)).photos).toEqual([photo(source)])
  expect(put).toEqual([mirrorPlan(CO2)!.key])
  expect(report.mirrored).toBe(1)
})

test('a mirror used only as a fallback original keeps the stored bytes and dimensions', async () => {
  const r = await root()
  const { d, fetched, put } = deps()
  const key = mirrorPlan(C1280)!.key
  const original = { url: d.media.urlFor(key), width: 1000, height: 720 }
  await writeFile(join(r, 'content/equipment/co2.json'), JSON.stringify({ hero: photo(OURS, {
    altered: [{ method: 'lanczos3-upscale' }], original,
  }) }))

  await mirrorPhotos(r, d)

  expect(put).not.toContain(key)
  expect(fetched).not.toContain(C1280)
  expect(JSON.parse(await read(r, 'species/astronotus-ocellatus/entity.json')).photos[0]).toMatchObject(original)
})

test('dry run counts what would move; limit caps the uploads in one run', async () => {
  const r = await root()
  const dry = deps()
  expect(await mirrorPhotos(r, dry.d, { dryRun: true })).toMatchObject({ mirrored: 0, pending: 4 })
  expect(dry.put).toEqual([])
  const one = deps()
  expect(await mirrorPhotos(r, one.d, { limit: 1 })).toMatchObject({ mirrored: 1 })
  expect(one.put).toHaveLength(1)
})

test('an unanswered source hold still applies to the copied mirror verdict', async () => {
  const r = await root()
  const path = (name: string) => join(r, 'engine-state', name)
  const hold = { why: 'dead: withheld', step: 'the dead-fish screen', at: '2026-11-26', pages: ['species/astronotus-ocellatus'] }
  await writeFile(path('_dead-screen.json'), JSON.stringify({ [C1280]: { dead: true } }))
  await writeFile(path('_photo-second-look.json'), JSON.stringify({ [C1280]: hold }))
  await mirrorPhotos(r, deps().d)
  const mirrored = `https://media.aquatome.com/${mirrorPlan(C1280)!.key}`
  const deadScreen = JSON.parse(await readFile(path('_dead-screen.json'), 'utf8'))
  const secondLook = JSON.parse(await readFile(path('_photo-second-look.json'), 'utf8'))
  expect(deadScreen[mirrored]).toMatchObject({ dead: true })
  expect(photoWaitsFor({ deadScreen, secondLook })(mirrored)).toBe(false)
  expect(Object.keys(secondLook)).toEqual([C1280])
})

test('an interrupted mirror transfer reuses bytes already attached to the destination verdict', async () => {
  const r = await root()
  const file = join(r, 'engine-state/_dead-screen.json')
  const staged = await readFile(file, 'utf8')
  const { unlink } = await import('node:fs/promises')
  await unlink(file)
  await mkdir(file)
  await expect(mirrorPhotos(r, deps().d)).rejects.toThrow()
  expect(JSON.parse(await read(r, 'species/astronotus-ocellatus/entity.json')).photos[0].url).toBe(C1280)
  await rmdir(file)
  const mirrored = `https://media.aquatome.com/${mirrorPlan(C1280)!.key}`
  await writeFile(file, JSON.stringify({ ...JSON.parse(staged), [mirrored]: { dead: false } }))
  const replay = deps()
  const fetch = replay.d.bytes
  replay.d.bytes = async url => url === mirrored
    ? sharp({ create: { width: 1200, height: 900, channels: 3, background: '#468' } }).webp().toBuffer()
    : fetch(url)
  await mirrorPhotos(r, replay.d)
  expect(replay.put).not.toContain(mirrorPlan(C1280)!.key)
  expect(JSON.parse(await readFile(file, 'utf8'))[mirrored]).toMatchObject({ dead: false })
  expect(JSON.parse(await read(r, 'species/astronotus-ocellatus/entity.json')).photos[0].url).toBe(mirrored)
})

test("a guide's Commons photo moves too, keeping the section it illustrates", async () => {
  const r = await root()
  const G = 'https://upload.wikimedia.org/wikipedia/commons/8/86/Discus.jpg'
  await mkdir(join(r, 'content/guides/aquatome-a'), { recursive: true })
  await writeFile(join(r, 'content/guides/aquatome-a/entity.json'), JSON.stringify({ id: 'aquatome-a', photos: [photo(G, { section: { vi: 'Màu' } })] }, null, 2) + '\n')
  await mirrorPhotos(r, deps().d)
  const g = JSON.parse(await read(r, 'guides/aquatome-a/entity.json'))
  expect(g.photos[0]).toMatchObject({ url: `https://media.aquatome.com/${mirrorPlan(G)!.key}`, section: { vi: 'Màu' } })
})

test("a guide keeps its served photo while the stored copy it would move to has no face reading, and moves once it has one", async () => {
  const r = await root()
  const source = 'https://live.staticflickr.com/8518/8600709463_7a79b898cf_b.jpg'
  const { d } = deps()
  const mirror = d.media.urlFor(mirrorPlan(source)!.key)
  const guide = 'guides/aquatome-a/entity.json'
  await mkdir(join(r, 'content/guides/aquatome-a'), { recursive: true })
  const figures = { figures: [{ photo: photo(source) }] }
  await writeFile(join(r, 'content/gallery/astronotus-ocellatus.json'), JSON.stringify({ photos: [photo(mirror)] }))
  const faces = join(r, 'engine-state/_photo-faces.json')
  await writeFile(faces, JSON.stringify({ [source]: 0 }))

  // Also while the photo waits for the guides' own look: a guide's own photo with no face reading waits in albums too,
  // so moving it there would take the stored copy off the fish's album.
  for (const looks of [undefined, {}]) {
    if (looks) await writeFile(join(r, 'engine-state/_photo-guides.json'), JSON.stringify(looks))
    await writeFile(join(r, 'content', guide), JSON.stringify({ id: 'aquatome-a', photos: [photo(source)], video: figures }))
    await mirrorPhotos(r, d)
    const kept = JSON.parse(await read(r, guide))
    expect(kept.photos, JSON.stringify(looks ?? 'no record')).toEqual([photo(source)])
    // The build asks no face reading of a video section's picture: it moves at once.
    expect(kept.video.figures[0].photo.url).toBe(mirror)
  }

  await writeFile(faces, JSON.stringify({ [source]: 0, [mirror]: 0 }))
  await mirrorPhotos(r, d)
  expect(JSON.parse(await read(r, guide)).photos[0].url).toBe(mirror)
})

test("a guide keeps its served photos while the stored copy hasn't passed the guides' own look for its kind, and they move once it has", async () => {
  const r = await root()
  const source = 'https://live.staticflickr.com/8518/8600709463_7a79b898cf_b.jpg'
  const { d } = deps()
  const mirror = d.media.urlFor(mirrorPlan(source)!.key)
  const guide = 'guides/aquatome-a/entity.json'
  await mkdir(join(r, 'content/guides/aquatome-a'), { recursive: true })
  await writeFile(join(r, 'content', guide), JSON.stringify({ id: 'aquatome-a', kind: 'care', photos: [photo(source)], video: { figures: [{ photo: photo(source) }] } }))
  await writeFile(join(r, 'content/guides/aquatome-a/vi.json'), JSON.stringify({ name: 'Hướng dẫn nuôi cá platy' }))
  await writeFile(join(r, 'content/gallery/astronotus-ocellatus.json'), JSON.stringify({ photos: [photo(mirror)] }))
  await writeFile(join(r, 'engine-state/_photo-faces.json'), JSON.stringify({ [source]: 0, [mirror]: 0 }))
  const passed = { person: false, mark: false, brand: false, other: { platy: false }, answeredSubjects: ['platy'] }
  const places = async () => { const g = JSON.parse(await read(r, guide)); return [g.photos[0].url, g.video.figures[0].photo.url] }

  for (const atMirror of [undefined, { person: false, mark: false, brand: false }, { ...passed, other: { platy: true } }, { ...passed, person: true }]) {
    await writeFile(join(r, 'engine-state/_photo-guides.json'), JSON.stringify({ [source]: passed, ...(atMirror ? { [mirror]: atMirror } : {}) }))
    await mirrorPhotos(r, d)
    expect(await places(), JSON.stringify(atMirror ?? 'none')).toEqual([source, source])
  }
  await writeFile(join(r, 'engine-state/_photo-guides.json'), JSON.stringify({ [source]: passed, [mirror]: passed }))
  await mirrorPhotos(r, d)
  expect(await places()).toEqual([mirror, mirror])
})

test.each(["the copy has a person's clear", "the guide doesn't show the source either"])("a guide's photo moves to its stored copy as the site's rule has it: %s", async why => {
  const r = await root()
  const source = 'https://live.staticflickr.com/8518/8600709463_7a79b898cf_b.jpg'
  const { d } = deps()
  const mirror = d.media.urlFor(mirrorPlan(source)!.key)
  await mkdir(join(r, 'content/guides/aquatome-a'), { recursive: true })
  await writeFile(join(r, 'content/guides/aquatome-a/entity.json'), JSON.stringify({ id: 'aquatome-a', kind: 'care', photos: [photo(source)] }))
  await writeFile(join(r, 'content/guides/aquatome-a/vi.json'), JSON.stringify({ name: 'Hướng dẫn nuôi cá platy' }))
  await writeFile(join(r, 'content/gallery/astronotus-ocellatus.json'), JSON.stringify({ photos: [photo(mirror)] }))
  await writeFile(join(r, 'engine-state/_photo-faces.json'), JSON.stringify({ [source]: 0, [mirror]: 0 }))
  const basic = { person: false, mark: false, brand: false }, passed = { ...basic, other: { platy: false }, answeredSubjects: ['platy'] }
  const cleared = why.includes('clear')
  await writeFile(join(r, 'engine-state/_photo-guides.json'), JSON.stringify(cleared ? { [source]: passed, [mirror]: { ...passed, mark: true } } : { [source]: basic, [mirror]: basic }))
  if (cleared) await writeFile(join(r, 'engine-state/_photo-second-look.json'), JSON.stringify({ [mirror]: { why: 'watermark: withheld', step: 'the guide photo check', at: '2026-12-18', pages: ['guides/aquatome-a'], look: { said: 'clear', by: 'a person', on: '2026-12-18' } } }))
  await mirrorPhotos(r, d)
  expect(JSON.parse(await read(r, 'guides/aquatome-a/entity.json')).photos[0].url).toBe(mirror)
})

test('a photo off at its first verdict, waiting for its second look, is not copied: its waiting entry and its record keep one address', async () => {
  const r = await root()
  const why = 'dead: withheld [sha256:' + 'a'.repeat(64) + ']'
  await writeFile(join(r, 'engine-state/_photo-second-look.json'), JSON.stringify({ [INAT]: { why, step: 'face detection', pages: ['species/astronotus-ocellatus'], at: '2026-11-20', off: true } }))
  await writeFile(join(r, 'engine-state/_photo-rejected.json'), JSON.stringify({ [INAT]: 'waiting: withheld [sha256:' + 'a'.repeat(64) + ']' }))
  const { d, put } = deps()
  await mirrorPhotos(r, d)
  expect(put).not.toContain('inaturalist/617421644.webp')
  expect(await read(r, 'gallery/astronotus-ocellatus.json')).toContain(INAT)
  expect(Object.keys(JSON.parse(await readFile(join(r, 'engine-state/_photo-rejected.json'), 'utf8')))).toEqual([INAT])
  // The others still move.
  expect(put).toContain(mirrorPlan(C1280)!.key)
})

test("a second look's clear follows its photo to our bucket, so the verdict copied with it doesn't take it off there", async () => {
  const r = await root()
  const rec = { why: 'dead: withheld [sha256:' + 'c'.repeat(64) + ']', step: 'the photo check', pages: ['species/astronotus-ocellatus'], at: '2026-11-20', off: true, look: { said: 'clear', by: 'the chief of staff', on: '2026-11-20' }, left: [{ file: 'content/species/astronotus-ocellatus/entity.json', index: 0, capture: '08e5e8b4-0eb7-41d7-b0ec-583bc495cdac' }] }
  await writeFile(join(r, 'engine-state/_photo-second-look.json'), JSON.stringify({ [INAT]: rec }))
  const { d, put } = deps()
  await mirrorPhotos(r, d)
  expect(put).toContain('inaturalist/617421644.webp')
  const sl = JSON.parse(await readFile(join(r, 'engine-state/_photo-second-look.json'), 'utf8'))
  const mirror = 'https://media.aquatome.com/inaturalist/617421644.webp'
  const { left: _left, ...review } = rec
  expect(sl).toEqual({ [INAT]: rec, [mirror]: { ...review, back: rec.look.on } })
  expect(photoWaitsFor({ deadScreen: { [mirror]: { dead: true } }, secondLook: sl })(mirror)).toBe(false)
})

test('a previously stored mirror never borrows a missing judgment from the current hotlink', async () => {
  const r = await root()
  const mirror = `https://media.aquatome.com/${mirrorPlan(C1280)!.key}`
  const gallery = join(r, 'content/gallery/astronotus-ocellatus.json')
  await writeFile(gallery, JSON.stringify({ id: 'astronotus-ocellatus', photos: [photo(mirror)] }))
  const replay = deps()
  await mirrorPhotos(r, replay.d)
  expect(replay.put).not.toContain(mirrorPlan(C1280)!.key)
  const state = JSON.parse(await readFile(join(r, 'engine-state/_dead-screen.json'), 'utf8'))
  expect(state[mirror]).toBeUndefined()
  expect(JSON.parse(await read(r, 'species/astronotus-ocellatus/entity.json')).photos[0].url).toBe(mirror)
})
