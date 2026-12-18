import sharp from 'sharp'
import { writePhotoState } from './photo-state'
import { readPhotoWaits } from './photo-visibility'
import { readdir, readFile, writeFile } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { GUIDE_LOOKS_FILE, guidePhotoRule, IMAGE_SWITCHES, isInatNonCommercial, isNonCommercial, isVersionRejection, mirrorPlan, PHOTO_SCREEN_FILE, photoLookAnswer, photoVersionAddressSet, retainedOwnMark, subjectForGuide, THUMB_WIDTH, type ImageSwitches, type PhotoScreenEntry } from '@aq/schema'
import type { Media } from './source-photos'
import { looks, readSecondLook, writeSecondLook } from './last-photo'

type Stored = Awaited<ReturnType<Media['put']>>
type Photo = Stored & { licence: string; author: string; sourceUrl: string; original?: Stored }
type Guide = { kind?: string; source?: string; photos?: Photo[]; video?: { title?: string; figures?: { photo?: Photo }[] } }
export type MirrorDeps = { bytes: (url: string) => Promise<Uint8Array>; media: Media; sleep: (ms: number) => Promise<void> }

export { mirrorPlan } from '@aq/schema'

const isPhoto = (x: unknown): x is Photo => !!x && typeof x === 'object' && typeof (x as Photo).url === 'string' && typeof (x as Photo).licence === 'string' && typeof (x as Photo).sourceUrl === 'string'
function photosIn(x: unknown, out: Photo[] = []): Photo[] {
  if (isPhoto(x)) out.push(x)
  else if (Array.isArray(x)) for (const v of x) photosIn(v, out)
  else if (x && typeof x === 'object') for (const v of Object.values(x)) photosIn(v, out)
  return out
}

/** Content files that hold photos: species, plant and breed pages, guides, galleries, equipment guides. */
async function files(content: string) {
  const out: string[] = []
  for (const kind of ['species', 'plants', 'breeds', 'guides', 'glossary']) for (const id of await readdir(join(content, kind)).catch(() => [] as string[])) out.push(join(content, kind, id, 'entity.json'))
  for (const kind of ['gallery', 'equipment']) for (const f of await readdir(join(content, kind), { recursive: kind === 'equipment' }).catch(() => [] as string[])) if (f.endsWith('.json')) out.push(join(content, kind, f))
  return out
}

/**
 * Caches keyed by photo URL: a mirrored photo keeps its verdicts (no second vision call), and the old URL stays known.
 * The dead-fish screen's list of photos it owes a look too, so one still owed keeps waiting at its new address.
 */
const URL_KEYED = ['_album-ask.json', '_dead-screen.json', '_photo-check.json', '_photo-dead-owed.json', '_photo-faces.json', '_photo-guides.json', '_photo-rejected.json', '_photo-subjects.json', '_photo-watermarks.json']

/**
 * Commons, iNaturalist, Flickr and GBIF photos are served from our media bucket instead of hot-linked: their hosts set third-party
 * cookies (Lighthouse Best Practices), send JPEGs with a short cache life, and each is one more connection before the
 * page's main picture. Each photo becomes a ≤1200 px WebP plus a 480 px thumb; credit, licence and the link to the
 * photo's own page are kept. `limit`: uploads this run. Idempotent: a photo already on our host is left alone. A
 * non-commercial photo is copied only where the site shows it: an iNaturalist photo under CC BY-NC or CC BY-NC-SA in an
 * album or on a fish's page, which keeps one only as its head (gallery.ts dropNonCommercial), its switch on (`switches`,
 * IMAGE_SWITCHES.inatNonCommercial).
 */
export async function mirrorPhotos(root: string, d: MirrorDeps, o: { limit?: number; dryRun?: boolean; switches?: Readonly<ImageSwitches> } = {}) {
  const nc = (o.switches ?? IMAGE_SWITCHES).inatNonCommercial
  const albums = join(root, 'content', 'gallery')
  const shows = (file: string) => file.startsWith(albums) || ['species', 'plants', 'breeds'].some(k => file.startsWith(join(root, 'content', k)) && file.endsWith('entity.json'))
  const report = { mirrored: 0, files: 0, pending: 0, failed: [] as string[] }
  const done = new Map<string, Stored>()
  const moved: [string, string][] = []
  const uploaded = new Map<string, string>()
  const edits = new Map<string, string>()
  // A photo off at its first verdict is coming off every page: it isn't copied, so its waiting entry and its record keep
  // one address (last-photo.ts; the independent reader, 20 Nov).
  const marked = looks(await readSecondLook(root)).pendingOff
  const caches = new Map<string, Record<string, unknown>>()
  const recorded = new Set<string>()
  for (const name of URL_KEYED) {
    const path = join(root, 'engine-state', name)
    const raw = await readFile(path, 'utf8').catch((error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT') return undefined
      throw error
    })
    if (raw === undefined) continue
    const cache = JSON.parse(raw) as Record<string, unknown>
    caches.set(path, cache)
    for (const url of Object.keys(cache)) recorded.add(url)
  }
  const docs = new Map<string, { raw: string; data: unknown }>()
  const placed = new Map<string, Stored>()
  for (const file of await files(join(root, 'content'))) {
    const raw = await readFile(file, 'utf8').catch(() => null)
    if (!raw) continue
    const data = JSON.parse(raw) as unknown
    docs.set(file, { raw, data })
    for (const p of photosIn(data)) for (const version of [p, p.original]) {
      if (!version?.url) continue
      const { url, thumb, width, height } = version
      recorded.add(url)
      if (width && height) placed.set(url, { url, ...(thumb ? { thumb } : {}), width, height })
    }
  }
  const rejected = caches.get(join(root, 'engine-state', '_photo-rejected.json'))
  const faces = caches.get(join(root, 'engine-state', '_photo-faces.json'))
  const marks = caches.get(join(root, 'engine-state', PHOTO_SCREEN_FILE)) as Record<string, PhotoScreenEntry> | undefined
  const guideRule = guidePhotoRule(caches.get(join(root, 'engine-state', GUIDE_LOOKS_FILE)), await readSecondLook(root), url => !!retainedOwnMark(url, marks?.[url]))
  let photoWaits: ReturnType<typeof readPhotoWaits> | undefined
  for (const [file, { raw, data }] of docs) {
    const own = ['species', 'plants'].some(kind => file.startsWith(join(root, 'content', kind) + '/'))
    const guide = file.startsWith(join(root, 'content/guides') + '/') ? data as Guide : undefined
    const guidePhotos = guide?.photos ?? []
    const sectionPhotos = (guide?.video?.figures ?? []).flatMap(f => f.photo ? [f.photo] : [])
    let subject: Promise<string | undefined> | undefined
    const guideSubject = () => subject ??= readFile(join(dirname(file), 'vi.json'), 'utf8')
      .catch((e: NodeJS.ErrnoException) => { if (e.code === 'ENOENT') return '{}'; throw e })
      .then(raw => subjectForGuide(guide!, basename(dirname(file)), (JSON.parse(raw) as { name?: string }).name))
    let changed = false
    for (const p of photosIn(data)) {
      const plan = mirrorPlan(p.url)
      if (!plan || marked(p.url)) continue
      if (isNonCommercial(p.licence) && !(nc && shows(file) && isInatNonCommercial(p))) continue
      let stored = done.get(plan.key)
      if (!stored) {
        if (o.dryRun) { report.pending++; continue }
        try {
          const url = d.media.urlFor(plan.key)
          stored = placed.get(url)
          if (!stored && recorded.has(url)) {
            const { width, height } = await sharp(await d.bytes(url)).metadata()
            if (!width || !height) throw new Error('the stored mirror has no dimensions')
            stored = { url, thumb: d.media.urlFor(plan.key.replace(/\.webp$/, `-${THUMB_WIDTH}.webp`)), width, height }
          }
          if (!stored) {
            if (o.limit !== undefined && uploaded.size >= o.limit) { report.pending++; continue }
            let image: { url: string; bytes: Uint8Array } | undefined
            for (const url of plan.fetch) {
              const bytes = await d.bytes(url).catch(() => undefined)
              if (bytes) { image = { url, bytes }; break }
            }
            if (!image) throw new Error('not downloadable')
            stored = await d.media.put(plan.key, image.bytes)
            uploaded.set(stored.url, image.url)
            await d.sleep(500) // Wikimedia asks bulk clients to go gently
          }
          done.set(plan.key, stored)
        } catch (e) {
          report.failed.push(`${p.url}: ${(e as Error).message.slice(0, 120)}`)
          continue
        }
      }
      if (uploaded.get(stored.url) !== p.url && !photoVersionAddressSet([p.url])(stored.url)) {
        // Leave two separately judged renditions independent. Keep a served source until its replacement qualifies.
        const refusals = [rejected?.[p.url], rejected?.[stored.url]]
        if (refusals.some(reason => typeof reason === 'string' && isVersionRejection(reason))) continue
        const waits = await (photoWaits ??= readPhotoWaits(root))
        // The build hides a guide's own photo with no face reading, and a fish's or a plant's with no dead look either.
        // The faces step doesn't read a copy only an album shows, so the source stays until something else has it read.
        const unread = guidePhotos.includes(p) && !!faces && !Object.hasOwn(faces, stored.url)
        // On a guide, its own photo or its video section's shows only once the guides' own look has passed it there.
        const onGuide = guidePhotos.includes(p) || sectionPhotos.includes(p), about = onGuide ? await guideSubject() : undefined
        const serves = (url: string) => !onGuide || guideRule(url, about)
        if (!waits(p.url) && (unread || waits(stored.url, own) || (serves(p.url) && !serves(stored.url)))) continue
      }
      moved.push([p.url, stored.url])
      Object.assign(p, { url: stored.url, thumb: stored.thumb, width: stored.width, height: stored.height })
      changed = true
    }
    if (changed) {
      const indent = raw.match(/^\{\n( +)/)?.[1]?.length ?? 2
      edits.set(file, `${JSON.stringify(data, null, indent)}\n`)
    }
  }
  // A refusal follows the picture identity. An automated judgment follows the rendition actually uploaded.
  const copies = [...uploaded].map(([to, from]) => [from, to] as const)
  if (moved.length) for (const [path, cache] of caches) {
    const name = basename(path)
    let n = 0
    const refusals = name === '_photo-rejected.json'
    for (const [from, to] of refusals ? moved : copies) if (from in cache && !(to in cache)) {
      const value = cache[from]
      if (refusals && typeof value === 'string' && value.startsWith('waiting:')) continue
      cache[to] = value
      n++
    }
    if (n) await writePhotoState(path, cache)
  }

  // The same uploaded rendition keeps its review answer. Recovery places still belong to the source record.
  if (copies.length) {
    const marks = await readSecondLook(root)
    let changed = false
    for (const [from, to] of copies) {
      const mark = marks[from]
      const look = photoLookAnswer(mark)
      if (!mark || look?.said !== 'clear' || to in marks) continue
      const { why, step, pages, at, off } = mark
      // This alias has no restore work. Keep the restriction on which verdict its clear answers.
      marks[to] = { why, step, pages, at, look, ...(off ? { off, back: look.on } : {}) }
      changed = true
    }
    if (changed) await writeSecondLook(root, marks)
  }
  // Keep a source reference available for retry until its transferred records are durable.
  for (const [file, raw] of edits) await writeFile(file, raw)
  report.files = edits.size
  report.mirrored = new Set(moved.map(([, destination]) => destination)).size
  return report
}
