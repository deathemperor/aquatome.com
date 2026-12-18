import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, vi } from 'vitest'
import { applyCreditReads, CREDIT_HOLDS, creditReadKind, HOLD_NOTE, holdForCreditRead, pageCredits, PHOTO_CREDITS, recordCredits, releaseCreditHolds, type PhotoCredit } from '../src/credit-reads'
import { listAgreed, unlistCleared, waitingEntry } from '../src/last-photo'
import { compactRejection } from '../src/photo-observations'
import { writePhotoState } from '../src/photo-state'
import { htmlToOutline } from '../src/outline'
import { mayTake, photoKey } from '../src/source-photos'

// The real write, which a test can make fail once.
vi.mock('../src/photo-state', async importOriginal => {
  const m = await importOriginal<typeof import('../src/photo-state')>()
  return { ...m, writePhotoState: vi.fn(m.writePhotoState) }
})

// Invented names throughout: no real person or agency.
const SITE = 'The Example Pets'
const terms = { refusedCredits: ['Example Pictures'] }
const media = { urlFor: (k: string) => `https://media.test/${k}` }
const PAGE = 'https://www.example-pets.test/fish-list'
const photo = (n: string, extra: object = {}) => ({ url: `https://media.test/examplepets/${n}.webp`, width: 1200, height: 800, licence: 'x', author: SITE, source: 'sprucepets', sourceUrl: PAGE, ...extra })
const json = async (f: string) => JSON.parse(await readFile(f, 'utf8'))

async function root(files: Record<string, unknown>) {
  const r = await mkdtemp(join(tmpdir(), 'credit-reads-'))
  for (const [f, v] of Object.entries(files)) { await mkdir(join(r, f, '..'), { recursive: true }); await writeFile(join(r, f), `${JSON.stringify(v, null, 2)}\n`) }
  await mkdir(join(r, 'engine-state'), { recursive: true })
  return r
}

test("a credit's kind: the site's own photographer or illustrator, a picture agency the record names, another party, or none", () => {
  expect(creditReadKind('The Example / Ann Example', SITE, terms)).toBe('own')
  expect(creditReadKind('Credit: The Example / Ann Example', SITE, terms)).toBe('own')
  expect(creditReadKind('Illustration: The Example Pets', SITE, terms)).toBe('own')
  expect(creditReadKind('somehandle/Example Pictures', SITE, terms)).toBe('agency')
  expect(creditReadKind('Example Pictures', SITE, terms)).toBe('agency')
  expect(creditReadKind('Bo Example/Flickr', SITE, terms)).toBe('other')
  expect(creditReadKind('Bo Example', SITE, terms)).toBe('other')
  // "The" alone is no site's name.
  expect(creditReadKind('The / Bo Example', SITE, terms)).toBe('other')
  expect(creditReadKind('', SITE, terms)).toBe('none')
  expect(creditReadKind(undefined, SITE, terms)).toBe('none')
})

test('a read page gives each photo of ours its credit kind by the address we store it under, a picture\'s copies one credit, the line as a hash', () => {
  const images = [
    { src: '/img/fish-a.jpg', alt: 'a', credit: 'The Example / Ann Example' },
    { src: '/img/fish-a-800x600.jpg', alt: 'a' },
    { src: '/img/fish-b.jpg', alt: 'b', credit: 'somehandle/Example Pictures' },
    { src: '/img/fish-c.jpg', alt: 'c' },
  ]
  const c = pageCredits(images, PAGE, 'sprucepets', SITE, terms, media, '2026-11-28')
  const at = (src: string) => c[media.urlFor(photoKey('sprucepets', new URL(src, PAGE).href))]
  expect(at('/img/fish-a.jpg')).toMatchObject({ kind: 'own', page: PAGE })
  expect(at('/img/fish-a-800x600.jpg')).toMatchObject({ kind: 'own' })
  expect(at('/img/fish-b.jpg')).toMatchObject({ kind: 'agency' })
  expect(at('/img/fish-c.jpg')).toEqual({ page: PAGE, kind: 'none', at: '2026-11-28' })
  expect(JSON.stringify(c)).not.toMatch(/Example/)
  expect(at('/img/fish-b.jpg')!.line).toMatch(/^sha256:[0-9a-f]{64}$/)
})

test("a rights hold a person decided takes even a page's last photo off, kept with its place; a credit read's own verdict on a last photo waits for a second look", async () => {
  const only = photo('only'), first = photo('first'), second = photo('second'), lone = photo('lone'), waiting = photo('waiting')
  const r = await root({
    'content/species/fish-a/entity.json': { id: 'fish-a', photos: [only] },
    'content/guides/list/entity.json': { id: 'list', photos: [first, second] },
    'content/species/fish-b/entity.json': { id: 'fish-b', photos: [lone, waiting] },
    'content/sources.json': { sprucepets: { publish: true } },
    'engine-state/_dead-screen.json': { [lone.url]: { dead: false } },
    'engine-state/_photo-faces.json': { [lone.url]: 0, [waiting.url]: 0 },
    'content/curation.json': { days: [{ date: '2026-11-27', guide: 'guides/list', guideImg: second.url }, { date: '2026-11-28', guideImg: 'https://media.test/other.webp' }] },
  })
  // The rights hold: the chief of staff's decision, not a step's verdict. The last-photo guard has no say.
  const h = await holdForCreditRead(r, [only.url, second.url], 'the chief of staff', '2026-11-14', 'credits unread')
  expect(h).toEqual({ held: [only.url, second.url], places: 2, calendar: 1 })
  expect((await json(join(r, 'content/species/fish-a/entity.json'))).photos).toEqual([])
  expect((await json(join(r, 'content/guides/list/entity.json'))).photos).toEqual([first])
  expect((await json(join(r, 'content/curation.json'))).days).toEqual([{ date: '2026-11-27', guide: 'guides/list' }, { date: '2026-11-28', guideImg: 'https://media.test/other.webp' }])
  const holds = await json(join(r, CREDIT_HOLDS))
  expect(holds[only.url]).toMatchObject({ page: PAGE, by: 'the chief of staff', places: [{ file: 'content/species/fish-a/entity.json', path: ['photos'], at: 0, photo: only }] })
  expect(holds[second.url].calendar).toEqual([{ file: 'content/curation.json', date: '2026-11-27', guide: 'guides/list' }])
  const rejected = await json(join(r, 'engine-state/_photo-rejected.json'))
  expect(rejected[only.url]).toBe(HOLD_NOTE)
  // A credit read's verdict is the engine's: on a page's only photo it is held for a second look, not taken off.
  await recordCredits(r, { [lone.url]: { page: PAGE, kind: 'other', line: `sha256:${'a'.repeat(64)}`, at: '2026-11-28' } })
  expect(await applyCreditReads(r)).toEqual({ removed: [], held: [lone.url] })
  expect((await json(join(r, 'content/species/fish-b/entity.json'))).photos).toEqual([lone, waiting])
  expect(Object.keys(await json(join(r, 'engine-state/_photo-second-look.json')))).toEqual([lone.url])
})

test("the credit read releases a held photo of the site's own back to its place and off the never-again list; another party's stays off; one the read didn't find stays held", async () => {
  const own = photo('own'), agency = photo('agency'), unread = photo('unread'), kept = photo('kept')
  const r = await root({
    'content/guides/list/entity.json': { id: 'list', photos: [own, kept, agency, unread] },
    'engine-state/_photo-rejected.json': {},
  })
  await holdForCreditRead(r, [own.url, agency.url, unread.url], 'the chief of staff', '2026-11-14', 'credits unread')
  expect((await json(join(r, 'content/guides/list/entity.json'))).photos).toEqual([kept])
  const read: Record<string, PhotoCredit> = { [own.url]: { page: PAGE, kind: 'own', line: 'sha256:x', at: '2026-11-28' }, [agency.url]: { page: PAGE, kind: 'agency', line: 'sha256:y', at: '2026-11-28' } }
  expect(await releaseCreditHolds(r, read)).toEqual({ back: [own.url], off: [agency.url], stuck: [] })
  expect((await json(join(r, 'content/guides/list/entity.json'))).photos).toEqual([own, kept])
  const rejected = await json(join(r, 'engine-state/_photo-rejected.json'))
  expect(Object.keys(rejected).sort()).toEqual([agency.url, unread.url].sort())
  expect(Object.keys(await json(join(r, CREDIT_HOLDS)))).toEqual([unread.url])
  // The record of what each read found keeps the kinds.
  await recordCredits(r, read)
  expect(Object.keys(await json(join(r, PHOTO_CREDITS))).sort()).toEqual([own.url, agency.url].sort())
})

test("released photos go back in the order they stood, nested lists and the calendar card too; one rejected for another reason while held stays off", async () => {
  // Addresses that sort against their places (b's before a's), so a release in address order would misplace them.
  const a = photo('za'), b = photo('yb'), c = photo('c'), deep = photo('deep'), other = photo('other')
  const r = await root({
    'content/guides/list/entity.json': { id: 'list', photos: [a, b, c], sections: [{ key: 'x', photos: [deep, c] }] },
    'content/species/fish-c/entity.json': { id: 'fish-c', photos: [other, c] },
    'content/curation.json': { days: [{ date: '2026-11-27', guide: 'guides/list', guideImg: b.url }] },
  })
  await holdForCreditRead(r, [a.url, b.url, deep.url, other.url], 'the chief of staff', '2026-11-14', 'credits unread')
  expect(await json(join(r, 'content/guides/list/entity.json'))).toEqual({ id: 'list', photos: [c], sections: [{ key: 'x', photos: [c] }] })
  // Meanwhile another check puts one on the never-again list for a reason of its own.
  const rejected = await json(join(r, 'engine-state/_photo-rejected.json'))
  await writeFile(join(r, 'engine-state/_photo-rejected.json'), JSON.stringify({ ...rejected, [other.url]: `watermark: withheld [sha256:${'d'.repeat(64)}]` }))
  const own = (u: string): PhotoCredit => ({ page: PAGE, kind: 'own', line: 'sha256:x', at: '2026-11-28' })
  // Released in the order of their addresses (b before a), yet each list gets its order back.
  expect(await releaseCreditHolds(r, { [b.url]: own(b.url), [a.url]: own(a.url), [deep.url]: own(deep.url), [other.url]: own(other.url) })).toEqual({ back: [deep.url, b.url, a.url], off: [other.url], stuck: [] })
  expect(await json(join(r, 'content/guides/list/entity.json'))).toEqual({ id: 'list', photos: [a, b, c], sections: [{ key: 'x', photos: [deep, c] }] })
  expect((await json(join(r, 'content/curation.json'))).days).toEqual([{ date: '2026-11-27', guide: 'guides/list', guideImg: b.url }])
  expect((await json(join(r, 'content/species/fish-c/entity.json'))).photos).toEqual([c])
  expect(Object.keys(await json(join(r, 'engine-state/_photo-rejected.json')))).toEqual([other.url])
})

test("a hold takes a photo only from where it can put it back: one shown in a figure stops the hold before anything is written", async () => {
  const shown = photo('shown')
  const files = { 'content/guides/fig/entity.json': { id: 'fig', figures: [{ photo: shown }] }, 'content/species/fish-d/entity.json': { id: 'fish-d', photos: [shown] } }
  const r = await root(files)
  await expect(holdForCreditRead(r, [shown.url], 'the chief of staff', '2026-11-14', 'credits unread')).rejects.toThrow(/content\/guides\/fig\/entity.json/)
  expect(await json(join(r, 'content/species/fish-d/entity.json'))).toEqual(files['content/species/fish-d/entity.json'])
})

test("a returning photo finds its place by its neighbours and its list by what names it, whatever moved while it was held; a place that's gone keeps it held; a release repeated changes nothing more", async () => {
  const a = photo('a'), b = photo('b'), c = photo('c'), d = photo('d'), x = photo('x'), y = photo('y')
  const r = await root({
    'content/guides/list/entity.json': { id: 'list', photos: [a, b, c, d], sections: [{ key: 'one', source: 's', photos: [x] }, { key: 'two', source: 's', photos: [y] }] },
    'content/guides/gone/entity.json': { id: 'gone', sections: [{ key: 'three', source: 's', photos: [x] }] },
  })
  await holdForCreditRead(r, [b.url, c.url, x.url], 'the chief of staff', '2026-11-14', 'credits unread')
  // While they're held, another step takes a off, the sections change order, and one section goes.
  const file = join(r, 'content/guides/list/entity.json'), g = await json(file)
  await writeFile(file, JSON.stringify({ ...g, photos: [d], sections: [g.sections[1], g.sections[0]] }))
  const gone = join(r, 'content/guides/gone/entity.json')
  await writeFile(gone, JSON.stringify({ id: 'gone', sections: [] }))
  const own = (): PhotoCredit => ({ page: PAGE, kind: 'own', line: 'sha256:x', at: '2026-11-28' })
  const read = { [b.url]: own(), [c.url]: own(), [x.url]: own() }
  const holdsBefore = await readFile(join(r, CREDIT_HOLDS), 'utf8')
  expect(await releaseCreditHolds(r, read)).toEqual({ back: [b.url, c.url, x.url], off: [], stuck: [x.url] })
  const after = await json(file)
  expect(after.photos).toEqual([b, c, d])
  expect(after.sections).toEqual([{ key: 'two', source: 's', photos: [y] }, { key: 'one', source: 's', photos: [x] }])
  const holds = await json(join(r, CREDIT_HOLDS))
  expect(Object.keys(holds)).toEqual([x.url])
  expect(holds[x.url].places).toEqual([expect.objectContaining({ file: 'content/guides/gone/entity.json' })])
  expect(await json(join(r, 'engine-state/_photo-rejected.json'))).toEqual({})
  // As if the holds had never been written (a failure after the never-again list): the next release finishes the job.
  await writeFile(join(r, CREDIT_HOLDS), holdsBefore)
  await releaseCreditHolds(r, read)
  expect((await json(file)).photos).toEqual([b, c, d])
  expect((await json(file)).sections[1].photos).toEqual([x])
  expect(await json(join(r, 'engine-state/_photo-rejected.json'))).toEqual({})
})

test("a place no longer told apart, or taken, keeps its photo held: two lists of the same name, a calendar card now showing another picture", async () => {
  const x = photo('x'), y = photo('y'), b = photo('b'), other = photo('other'), z = photo('z'), w = photo('w')
  const r = await root({
    'content/guides/dup/entity.json': { id: 'dup', sections: [{ key: 'same', source: 's', photos: [x] }, { key: 'same', source: 's', photos: [y] }] },
    'content/guides/dup-gone/entity.json': { id: 'dup-gone', sections: [{ key: 'same', source: 's', photos: [w] }, { key: 'same', source: 's', photos: [z] }] },
    'content/curation.json': { days: [{ date: '2026-11-27', guide: 'guides/dup', guideImg: b.url }] },
  })
  await holdForCreditRead(r, [y.url, b.url, z.url], 'the chief of staff', '2026-11-14', 'credits unread')
  // The section z was held from goes; its sibling of the same name is now the only one, and still isn't its place.
  const gone = join(r, 'content/guides/dup-gone/entity.json')
  await writeFile(gone, JSON.stringify({ id: 'dup-gone', sections: [{ key: 'same', source: 's', photos: [w] }] }))
  const cal = join(r, 'content/curation.json')
  await writeFile(cal, JSON.stringify({ days: [{ date: '2026-11-27', guide: 'guides/dup', guideImg: other.url }] }))
  const own = (): PhotoCredit => ({ page: PAGE, kind: 'own', line: 'sha256:x', at: '2026-11-28' })
  expect(await releaseCreditHolds(r, { [y.url]: own(), [b.url]: own(), [z.url]: own() })).toEqual({ back: [b.url, y.url, z.url], off: [], stuck: [y.url, z.url, b.url] })
  expect((await json(gone)).sections).toEqual([{ key: 'same', source: 's', photos: [w] }])
  expect((await json(join(r, 'content/guides/dup/entity.json'))).sections).toEqual([{ key: 'same', source: 's', photos: [x] }, { key: 'same', source: 's', photos: [] }])
  expect((await json(cal)).days).toEqual([{ date: '2026-11-27', guide: 'guides/dup', guideImg: other.url }])
  const holds = await json(join(r, CREDIT_HOLDS))
  expect(holds[y.url].places).toHaveLength(1)
  expect(holds[b.url].calendar).toEqual([{ file: 'content/curation.json', date: '2026-11-27', guide: 'guides/dup' }])
})

test("a release that fails while writing the never-again list leaves no photo shown while barred, and is finished by the next: the photo back once, off the list, its hold gone", async () => {
  const a = photo('a'), b = photo('b')
  const r = await root({ 'content/species/fish-e/entity.json': { id: 'fish-e', photos: [a, b] } })
  await holdForCreditRead(r, [b.url], 'the chief of staff', '2026-11-14', 'credits unread')
  const read = { [b.url]: { page: PAGE, kind: 'own', line: 'sha256:x', at: '2026-11-28' } satisfies PhotoCredit }
  vi.mocked(writePhotoState).mockRejectedValueOnce(new Error('the disk is full'))
  await expect(releaseCreditHolds(r, read)).rejects.toThrow('the disk is full')
  // Between the failure and the next release, the photo is never shown while still barred.
  const shown = ((await json(join(r, 'content/species/fish-e/entity.json'))).photos as { url: string }[]).some(p => p.url === b.url)
  expect(shown && b.url in (await json(join(r, 'engine-state/_photo-rejected.json')))).toBe(false)
  await releaseCreditHolds(r, read)
  expect((await json(join(r, 'content/species/fish-e/entity.json'))).photos).toEqual([a, b])
  expect(await json(join(r, 'engine-state/_photo-rejected.json'))).toEqual({})
  expect(await json(join(r, CREDIT_HOLDS))).toEqual({})
})

test("a credit refusal on a guide alteration holds the fish page's bare original", async () => {
  const original = photo('only-original'), stored = photo('guide-alteration')
  const r = await root({
    'content/species/fish-a/entity.json': { id: 'fish-a', photos: [original] },
    'content/guides/list/entity.json': { id: 'list', photos: [{ ...stored, altered: [{ method: 'lanczos3-upscale' }], original }] },
    'content/sources.json': { sprucepets: { publish: true } },
    'engine-state/_photo-watermarks.json': { [original.url]: { ocr: [] } },
    'engine-state/_dead-screen.json': { [original.url]: { dead: false } },
    'engine-state/_photo-faces.json': { [original.url]: 0 },
  })
  await recordCredits(r, { [stored.url]: { page: PAGE, kind: 'agency', at: '2026-11-26' } })
  expect(await applyCreditReads(r)).toEqual({ removed: [], held: [stored.url] })
  expect(await json(join(r, 'engine-state/_photo-rejected.json'))).toEqual({})
  expect((await json(join(r, 'engine-state/_photo-second-look.json')))[stored.url].pages).toEqual(['species/fish-a'])
})

test.each(['none', 'before', 'after'])('a credit release lifts only its own hold (independent refusal: %s)', async independent => {
  const picture = 'https://www.example-pets.test/fish.jpg'
  const original = photo('held-original', { url: media.urlFor(photoKey('sprucepets', picture)) })
  const wrapper = photo('held-alteration', { original, altered: [{ method: 'lanczos3-upscale' }] })
  const file = 'content/species/fish-e/entity.json'
  const r = await root({ [file]: { id: 'fish-e', photos: [wrapper] } })
  const rejected = join(r, 'engine-state/_photo-rejected.json')
  const reason = 'waiting: withheld [sha256:' + 'a'.repeat(64) + ']'
  if (independent === 'before') await writeFile(rejected, JSON.stringify({ [original.url]: reason }))
  await holdForCreditRead(r, [wrapper.url], 'the chief of staff', '2026-11-14', 'credits unread')
  expect(await json(rejected)).toEqual({ [wrapper.url]: HOLD_NOTE, ...(independent === 'before' ? { [original.url]: reason } : {}) })
  if (independent === 'after') await writeFile(rejected, JSON.stringify({ [wrapper.url]: HOLD_NOTE, [original.url]: reason }))
  const read = pageCredits([{ src: picture, alt: '', credit: SITE }], PAGE, 'sprucepets', SITE, terms, media, '2026-11-28')
  expect(Object.keys(read)).toEqual([original.url])
  expect(read[original.url]?.kind).toBe('own')

  expect(await releaseCreditHolds(r, read)).toEqual({ back: [wrapper.url], off: [], stuck: [] })
  expect((await json(join(r, file))).photos).toEqual([wrapper])
  expect(await json(rejected)).toEqual(independent === 'none' ? {} : { [original.url]: reason })
})

test('an agency credit refusal supersedes a waived shop watermark', async () => {
  const marked = photo('shop', { url: 'https://media.aquatome.com/glaser/a.webp', source: 'glaser', sourceUrl: 'https://www.aquariumglaser.de/example/' })
  const spare = photo('spare', { source: undefined, licence: 'CC BY 4.0' })
  const r = await root({
    'content/species/fish-a/entity.json': { id: 'fish-a', photos: [marked, spare] },
    'content/sources.json': { glaser: { publish: true } },
    'engine-state/_photo-rejected.json': { [marked.url]: 'watermark: withheld' },
    'engine-state/_photo-watermarks.json': {
      [marked.url]: { ocr: [], watermark: true, retainedOwnMark: { owner: 'source', source: 'glaser', sourceUrl: marked.sourceUrl } },
      [spare.url]: { ocr: [] },
    },
  })
  await recordCredits(r, { [marked.url]: { page: marked.sourceUrl, kind: 'agency', at: '2026-11-26' } })

  expect((await applyCreditReads(r)).held).toEqual([])
  expect((await json(join(r, 'engine-state/_photo-rejected.json')))[marked.url]).toMatch(/^rejected:/)
})

test('the credit check excludes a bare original already refused through another placement', async () => {
  const original = photo('refused-original'), stored = photo('refused-alteration'), last = photo('last-eligible')
  const r = await root({
    'content/species/fish-a/entity.json': { id: 'fish-a', photos: [last, original] },
    'content/guides/list/entity.json': { id: 'list', photos: [{ ...stored, altered: [{ method: 'lanczos3-upscale' }], original }] },
    'content/sources.json': { sprucepets: { publish: true } },
    'engine-state/_photo-rejected.json': { [stored.url]: 'logo: withheld' },
    'engine-state/_photo-watermarks.json': { [last.url]: { ocr: [] }, [original.url]: { ocr: [] } },
  })
  await recordCredits(r, { [last.url]: { page: PAGE, kind: 'agency', at: '2026-11-26' } })
  expect(await applyCreditReads(r)).toEqual({ removed: [], held: [last.url] })
  expect((await json(join(r, 'content/species/fish-a/entity.json'))).photos).toEqual([last, original])
})

test('a whole credit refusal holds a fallback original even when the alteration already has a version refusal', async () => {
  const original = photo('original'), stored = photo('altered')
  const wrapper = { ...stored, altered: [{ method: 'lanczos3-upscale' }], original }
  const r = await root({
    'content/species/fish-a/entity.json': { id: 'fish-a', photos: [wrapper] },
    'content/sources.json': { sprucepets: { publish: true } },
    'engine-state/_photo-rejected.json': { [stored.url]: 'dead: withheld' },
    'engine-state/_photo-watermarks.json': { [original.url]: { ocr: [] } },
  })
  await recordCredits(r, { [stored.url]: { page: PAGE, kind: 'agency', at: '2026-11-26' } })
  expect(await applyCreditReads(r)).toEqual({ removed: [], held: [stored.url] })
  expect((await json(join(r, 'content/species/fish-a/entity.json'))).photos).toEqual([wrapper])
  expect((await json(join(r, 'engine-state/_photo-second-look.json')))[stored.url].originals).toEqual([original.url])
})

test.each([false, true])('credit release preserves an agreement when the sweep has %s run', async swept => {
  const held = photo('agreed')
  const file = 'content/species/fish-e/entity.json'
  const r = await root({ [file]: { id: 'fish-e', photos: [held] } })
  const why = 'people: a face (face detection)'
  await writeFile(join(r, 'engine-state/_photo-second-look.json'), JSON.stringify({
    [held.url]: { why, pages: ['species/fish-e'], step: 'face detection', at: '2026-11-26' },
  }))
  await holdForCreditRead(r, [held.url], 'reviewer', '2026-11-26', 'credit unread')
  expect((await json(join(r, 'engine-state/_photo-rejected.json')))[held.url]).toBe(HOLD_NOTE)
  const marks = await json(join(r, 'engine-state/_photo-second-look.json'))
  marks[held.url].look = { said: 'agree', by: 'reviewer', on: '2026-11-26' }
  await writeFile(join(r, 'engine-state/_photo-second-look.json'), JSON.stringify(marks))
  if (swept) await listAgreed(r)
  const read = { [held.url]: { page: PAGE, kind: 'own', at: '2026-11-26' } satisfies PhotoCredit }

  expect(await releaseCreditHolds(r, read)).toEqual({ back: [], off: [held.url], stuck: [] })
  expect((await json(join(r, file))).photos).toEqual([])
  expect(await json(join(r, 'engine-state/_photo-rejected.json'))).toEqual({ [held.url]: compactRejection(why) })
})

test('a release by the original never copies a wrapper-only wait to the other version', async () => {
  const image = 'https://www.example-pets.test/waiting-alteration.jpg'
  const original = photo('held-original', { url: media.urlFor(photoKey('sprucepets', image)) })
  const wrapper = photo('held-alteration', { original, altered: [{ method: 'lanczos3-upscale' }] })
  const file = 'content/species/fish-e/entity.json'
  const why = 'dead: withheld'
  const r = await root({ [file]: { id: 'fish-e', photos: [wrapper] },
    'engine-state/_photo-rejected.json': { [wrapper.url]: waitingEntry(why) } })
  await holdForCreditRead(r, [wrapper.url], 'reviewer', '2026-11-26', 'credit unread')
  const read = pageCredits([{ src: image, alt: '', credit: SITE }], PAGE, 'sprucepets', SITE, terms, media, '2026-11-26')
  expect(await releaseCreditHolds(r, read)).toEqual({ back: [wrapper.url], off: [], stuck: [] })
  expect((await json(join(r, file))).photos).toEqual([wrapper])
  expect(await json(join(r, 'engine-state/_photo-rejected.json'))).toEqual({ [wrapper.url]: waitingEntry(why) })
  await writeFile(join(r, 'engine-state/_photo-second-look.json'), JSON.stringify({
    [wrapper.url]: { why, pages: ['species/fish-e'], step: 'the photo check', at: '2026-11-26', off: true,
      look: { said: 'clear', by: 'reviewer', on: '2026-11-26' } },
  }))
  expect(await unlistCleared(r)).toEqual([wrapper.url])
  expect(await json(join(r, 'engine-state/_photo-rejected.json'))).toEqual({})
})

test('the publisher original releases an owner crop and remains available for a calendar retry', async () => {
  const image = 'https://www.example-pets.test/owner-crop.jpg'
  const original = photo('crop-original', { url: media.urlFor(photoKey('sprucepets', image)) })
  const crop = photo('owner-crop', { original, ownerCrop: { by: 'reviewer' } })
  const guide = 'content/guides/list/entity.json', calendar = 'content/curation.json'
  const day = { date: '2026-11-27', guide: 'guides/list' }
  const r = await root({ [guide]: { id: 'list', photos: [crop] }, [calendar]: { days: [{ ...day, guideImg: crop.url }] } })
  await holdForCreditRead(r, [crop.url], 'reviewer', '2026-11-26', 'credit unread')
  const read = pageCredits([{ src: image, alt: '', credit: SITE }], PAGE, 'sprucepets', SITE, terms, media, '2026-11-26')
  await writeFile(join(r, calendar), JSON.stringify({ days: [{ ...day, guideImg: photo('other').url }] }))

  expect(await releaseCreditHolds(r, read)).toEqual({ back: [crop.url], off: [], stuck: [crop.url] })
  expect((await json(join(r, guide))).photos).toEqual([crop])
  expect((await json(join(r, CREDIT_HOLDS)))[crop.url]).toMatchObject({ places: [], originals: [original.url], released: true })
  await writeFile(join(r, calendar), JSON.stringify({ days: [day] }))
  expect(await releaseCreditHolds(r, read)).toEqual({ back: [crop.url], off: [], stuck: [] })
  expect((await json(join(r, calendar))).days).toEqual([{ ...day, guideImg: crop.url }])
  expect(await json(join(r, CREDIT_HOLDS))).toEqual({})
})

test('a publisher refusal on the original applies to its approved crop on the page and in its album', async () => {
  const image = 'https://www.example-pets.test/crop.jpg'
  const original = photo('original', { url: media.urlFor(photoKey('sprucepets', image)) })
  const crop = photo('owner-crop', { original, ownerCrop: { id: 'approved-crop' } })
  const spare = photo('spare', { source: undefined, licence: 'CC BY 4.0' })
  const page = 'content/species/fish-e/entity.json', album = 'content/gallery/fish-e.json'
  const r = await root({ [page]: { id: 'fish-e', photos: [crop, spare] }, [album]: { id: 'fish-e', photos: [crop] } })
  const read = pageCredits([{ src: image, alt: '', credit: 'Independent Picture Agency' }], PAGE, 'sprucepets', SITE, terms, media, '2026-11-26')
  expect(read[original.url]?.kind).toBe('other')
  await recordCredits(r, read)

  expect((await applyCreditReads(r)).held).toEqual([])
  expect((await json(join(r, page))).photos).toEqual([spare])
  expect((await json(join(r, album))).photos).toEqual([])
  const rejected = await json(join(r, 'engine-state/_photo-rejected.json'))
  expect(rejected[crop.url]).toMatch(/^rejected: /)
  expect(rejected[original.url]).toMatch(/^rejected: /)
})

test("a person's clear on the original keeps its approved crop on the page and in its album", async () => {
  const original = photo('original'), crop = photo('owner-crop', { original, ownerCrop: { id: 'approved-crop' } })
  const spare = photo('spare', { source: undefined, licence: 'CC BY 4.0' })
  const page = 'content/species/fish-e/entity.json', album = 'content/gallery/fish-e.json'
  const r = await root({ [page]: { id: 'fish-e', photos: [crop, spare] }, [album]: { id: 'fish-e', photos: [crop] },
    'engine-state/_photo-second-look.json': { [original.url]: { why: 'rejected: other credit', pages: ['species/fish-e'], step: 'the credit read',
      at: '2026-11-26', look: { said: 'clear', by: 'reviewer', on: '2026-11-26' } } } })
  await recordCredits(r, { [original.url]: { page: PAGE, kind: 'other', at: '2026-11-26' } })

  expect(await applyCreditReads(r)).toEqual({ removed: [], held: [] })
  expect((await json(join(r, page))).photos).toEqual([crop, spare])
  expect((await json(join(r, album))).photos).toEqual([crop])
})

test.each([
  ['a first refusal waiting for its look', { off: true }],
  ['a hold as another page\u2019s last photo', {}],
] as const)("a credit refusal still takes off the crop of an original with %s", async (_, state) => {
  const original = photo('original'), crop = photo('owner-crop', { original, ownerCrop: { id: 'approved-crop' } })
  const spare = photo('spare', { source: undefined, licence: 'CC BY 4.0' })
  const page = 'content/species/fish-e/entity.json'
  const r = await root({ [page]: { id: 'fish-e', photos: [crop, spare] }, 'engine-state/_photo-second-look.json': {
    [original.url]: { why: 'people: a face (face detection)', pages: ['species/fish-a'], step: 'face detection', at: '2026-11-26', ...state } } })
  await recordCredits(r, { [original.url]: { page: PAGE, kind: 'agency', at: '2026-11-26' } })

  expect((await applyCreditReads(r)).removed).toHaveLength(1)
  expect((await json(join(r, page))).photos).toEqual([spare])
  expect((await json(join(r, 'engine-state/_photo-rejected.json')))[crop.url]).toMatch(/^rejected: /)
})

// A page that loads its pictures late gives them all one stand-in until then: it is nobody's picture.
test.each([
  ['a drawn one in src', 'src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" data-srcset'],
  ['a file in src', 'src="/img/blank.svg" data-srcset'],
  ['a drawn one in srcset', 'src="/img/real.jpg" srcset="data:image/gif;base64,R0lGODlhAQABAAAAACw= 1w" data-x'],
])("an agency's credit on one late-loaded picture refuses that picture alone (the stand-in: %s)", (_, late) => {
  const img = (name: string) => `<img ${late.replace('real', name)}="/img/${name}-300.jpg 300w, /img/${name}.jpg 1200w" width="900" height="600" alt="Fish ${name}">`
  const images = htmlToOutline(`<main><h1>Fish</h1>${img('one')}${img('two')}</main>`).images
  images[0]!.credit = 'Example Pictures'
  const read = pageCredits(images, PAGE, 'sprucepets', SITE, terms, media, '2026-12-18')
  const blocked = Object.fromEntries(Object.entries(read).filter(([, c]) => c.kind === 'agency').map(([u]) => [u, 'rejected: agency credit']))
  const take = mayTake('sprucepets', SITE, { ...terms, media, blocked })
  const at = (i: (typeof images)[number]) => ({ ...i, src: new URL(i.src, PAGE).href, renditions: i.renditions?.map(r => new URL(r, PAGE).href), minWidth: 400 })
  expect(images.map(i => take(at(i)))).toEqual(['no', 'yes'])
})

// Where the stand-in is all the reader takes of a late-loaded picture, its credit is filed under the stand-in alone.
test.each([
  ['data-src', (n: string) => `data-src="/img/${n}.jpg"`],
  ['sizes by density', (n: string) => `data-srcset="/img/${n}.jpg 1x, /img/${n}-2x.jpg 2x"`],
])("an agency's credit on a stand-in reaches no other picture's address (%s)", (_, late) => {
  const images = htmlToOutline(`<main><h1>Fish</h1>${['one', 'two'].map(n => `<img src="/img/blank.svg" ${late(n)} alt="Fish ${n}">`).join('')}</main>`).images
  images[0]!.credit = 'Example Pictures'
  expect(Object.keys(pageCredits(images, PAGE, 'sprucepets', SITE, terms, media, '2026-12-18'))).toEqual([media.urlFor(photoKey('sprucepets', new URL('/img/blank.svg', PAGE).href))])
})

test.each([false, true])('an agency agreement survives a competing watermark agreement (agency processed first: %s)', async agencyFirst => {
  const original = photo('shared'), first = photo('first'), second = photo('second')
  const r = await root({})
  const review = { step: 'the guide photo check', pages: ['species/fish-e'], at: '2026-11-26', originals: [original.url],
    look: { said: 'agree', by: 'reviewer', on: '2026-11-26' } }
  const agency = 'rejected: agency credit'
  const agreed = {
    [first.url]: { ...review, why: agencyFirst ? agency : 'watermark: dealer mark' },
    [second.url]: { ...review, why: agencyFirst ? 'watermark: dealer mark' : agency },
  }
  await writeFile(join(r, 'engine-state/_photo-second-look.json'), JSON.stringify(agreed))

  await listAgreed(r)
  expect((await json(join(r, 'engine-state/_photo-rejected.json')))[original.url]).toBe(compactRejection(agency))
})

test('own-credit release leaves an owner crop off after an independent whole-photo refusal', async () => {
  const original = photo('shared-original')
  const crop = photo('owner-crop', { original, ownerCrop: { id: 'approved-crop' } })
  const sibling = photo('sibling')
  const page = 'content/species/fish-e/entity.json', album = 'content/gallery/fish-e.json'
  const r = await root({ [page]: { id: 'fish-e', photos: [crop] }, [album]: { id: 'fish-e', photos: [crop] } })
  await holdForCreditRead(r, [crop.url], 'reviewer', '2026-11-26', 'credit unread')
  await writeFile(join(r, 'engine-state/_photo-second-look.json'), JSON.stringify({
    [sibling.url]: { why: 'rejected: independent credit refusal', originals: [original.url], pages: ['species/fish-e'],
      step: 'the credit read', at: '2026-11-26', look: { said: 'agree', by: 'reviewer', on: '2026-11-26' } },
  }))
  expect(await releaseCreditHolds(r, { [original.url]: { page: PAGE, kind: 'own', at: '2026-11-26' } })).toEqual({ back: [], off: [crop.url], stuck: [] })
  expect((await json(join(r, page))).photos).toEqual([])
  expect((await json(join(r, album))).photos).toEqual([])
})
