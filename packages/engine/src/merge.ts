import { dropCardRepeats, PLACE_ALIASES, SECTION_ORDER, nameKey, slugify, type GuideEntity, type PlaceEntity, type PlantEntity, type Section, type SourceId, type SpeciesEntity, type Translation } from '@aq/schema'
import { cleanAltNames, tidyName } from './alt-names'
import { kindWord, plainName } from './kind-words'
import { newPageGroup, type Taxon } from './gbif'
import { fixFirst } from './guide-sections'
import type { ProcessedPage } from './process'
import { isShop, withoutShopTalk } from './species-sources'
import { cleanLRecord } from './l-numbers'

// takenNames: other items' names as nameKey keys (two fish under one name can't be told apart, or picked by name in the tools).
type Ctx = { source: SourceId; url: string; now: string; takenSlugs: Set<string>; takenNames?: Set<string>; quality?: Translation['quality'] }
type Item<E> = { entity: E; vi: Translation }
/** A source's name for a species that names another kind of animal (kind-words.ts), and the name the page took instead. */
export type FellBack = { name: string; word: string }
type PagePlace = ProcessedPage['places'][number]

/** A place's id from its name; a country spelled another way ("USA", "DR Congo") gets the id it is kept under. */
export const placeId = (name: string) => PLACE_ALIASES[slugify(name)] ?? slugify(name)
/** A region must be one proper name (river, lake, province), not a phrase like "mainly western" or "Kentucky (introduced)". */
const VAGUE = /\b(north|south|east|west|northern|southern|eastern|western|central|mainly|except|introduced|around|and|parts?|possibly|probably)\b|[()]/i
export const usableRegion = (r?: string): r is string => !!r && !VAGUE.test(r) && r.trim().split(/\s+/).length <= 4
export const guideId = (source: SourceId, url: string) => `${source}-${slugify(new URL(url).pathname)}`
const DEFAULT_QUALITY = { score: 1, indexable: true }
const uniq = <T>(xs: T[]) => [...new Set(xs)]
const order = (k: string) => SECTION_ORDER.indexOf(k as (typeof SECTION_ORDER)[number])

/** Slug from the name, cut at a word boundary to ≤ 60 chars. */
const shortSlug = (name: string) => {
  const s = slugify(name)
  return s.length <= 60 ? s : s.slice(0, 61).replace(/-[^-]*$/, '')
}

export function pickSlug(name: string, suffix: string, taken: Set<string>): string {
  const base = shortSlug(name)
  for (const s of [base, `${base}-${slugify(suffix)}`]) if (!taken.has(s)) return s
  let i = 2
  while (taken.has(`${base}-${slugify(suffix)}-${i}`)) i++
  return `${base}-${slugify(suffix)}-${i}`
}

/** Replace this source's sections (entity: English, vi: translation); keep other sources'. */
function mergeSections(prev: Section[], prevVi: Record<string, string>, page: ProcessedPage, ctx: Ctx) {
  // A part a person fixed keeps its English and Vietnamese, whatever the source now says (schemas.ts Section.fixed).
  const fixed = new Set<string>(prev.filter(s => s.source === ctx.source && s.fixed).map(s => s.key))
  const kept = prev.filter(s => s.source !== ctx.source || s.fixed)
  // A page may give one part twice (two "quick facts" blocks): translations are keyed by part and source, so the two
  // become one section with both texts, or the second's translation would replace the first's.
  const parts = new Map<string, ProcessedPage['sections'][number]>()
  for (const s of page.sections) {
    const p = parts.get(s.key)
    parts.set(s.key, p ? { ...p, en: `${p.en}\n${s.en}`, vi: `${p.vi}\n${s.vi}` } : s)
  }
  // A shop's own talk ("we pick the best fish for our customers", "before purchase") stays off the page (species-sources.ts),
  // each part it cut from listed (`dropped`), as the sweep lists its own, so no cut is silent.
  const dropped: string[] = []
  if (isShop(ctx.source)) {
    for (const [k, p] of parts) {
      const { en, tr } = withoutShopTalk(p.en, { vi: p.vi })
      // A part a person fixed keeps its text whatever the source says (below): it isn't listed as cut.
      if (en !== p.en && !fixed.has(k)) dropped.push(`${k}:${ctx.source} (${en ? 'blocks' : 'the section'})`)
      if (en) parts.set(k, { ...p, en, vi: tr.vi })
      else parts.delete(k)
    }
  }
  // Quick facts keep only what the data card doesn't: a figure this page gives the card is on the card (with each
  // source's own figure one tap away), and the page's header names the family. A list of nothing else goes.
  const q = parts.get('quickFacts')
  if (q) {
    const card = Object.fromEntries(Object.entries(page.dataCard).map(([f, value]) => [f, [{ source: ctx.source, value }]]))
    const en = dropCardRepeats(q.en, q.en, ctx.source, card)
    if (en) parts.set('quickFacts', { ...q, en, vi: dropCardRepeats(q.en, q.vi, ctx.source, card) })
    else parts.delete('quickFacts')
  }
  for (const k of fixed) parts.delete(k)
  const added: Section[] = [...parts.values()].map(s => ({ key: s.key, source: ctx.source, sourceUrl: ctx.url, html: s.en }))
  // A source read again keeps its part's place under the heading: a note of ours set after it stays after it, a planting
  // how-to set first under care (planting.ts) stays first. A part the source didn't have before goes last.
  const was = new Map(prev.map((s, i) => [s, i] as const))
  const slot = new Map(prev.flatMap((s, i) => (s.source === ctx.source && !s.fixed ? [[s.key, i] as const] : [])))
  const at = (s: Section, i: number) => was.get(s) ?? slot.get(s.key) ?? prev.length + i
  const sections = [...kept, ...added].map((s, i) => [s, at(s, i)] as const).sort((a, b) => order(a[0].key) - order(b[0].key) || a[1] - b[1]).map(([s]) => s)
  const vi = Object.fromEntries(Object.entries(prevVi).filter(([k]) => !k.endsWith(`:${ctx.source}`) || fixed.has(k.slice(0, -ctx.source.length - 1))))
  for (const s of parts.values()) vi[`${s.key}:${ctx.source}`] = s.vi
  return { sections, vi, dropped }
}

function translation(prev: Translation | undefined, page: ProcessedPage, ctx: Ctx, fallbackName: string, suffix: string, sections: Record<string, string>, kind: 'species' | 'plants', wrongKind: (name: string) => boolean = () => false): Translation {
  // Seriously Fish names the species itself, so it may replace a name an earlier source gave; an owner-fixed name stays,
  // and so does a name the new one would make ambiguous (another fish's name: "Cá đĩa nâu" became "Cá đĩa", #228).
  // A new item never starts under another's name either: it takes the fallback (its scientific name), the source's
  // name staying findable as an alternative name. Each is written as hobbyists write it (tidyName), an owner-fixed name aside.
  // A name with a keepers' word for another kind of animal ("Cá trê" for a cichlid, "Tép" for a sea shrimp) is no name of
  // its: never the page's, nor one of its other names (kind-words.ts).
  const offered = page.viName && !wrongKind(page.viName) ? page.viName : ''
  const clash = !!offered && !!ctx.takenNames?.has(nameKey(offered))
  const picked = (prev ? (prev.nameFixed || clash || ctx.source !== 'seriouslyfish' ? prev.name : offered) : clash ? '' : offered) || prev?.name || fallbackName
  const name = prev?.nameFixed ? picked : tidyName(picked, kind)
  // A replaced name stays findable as an alternative name, unless a variety's (mergeSpecies, alt-names.ts).
  const altNames = uniq([...(prev?.altNames ?? []), ...(prev?.name ? [prev.name] : []), ...(!prev && offered ? [offered] : []), ...[...page.viAltNames, ...page.enCommonNames].filter(n => !wrongKind(n))].map(n => tidyName(n, kind))).filter(n => n !== name)
  return {
    slug: prev?.slug ?? pickSlug(name, suffix, ctx.takenSlugs), name, altNames, sections, quality: ctx.quality ?? prev?.quality ?? DEFAULT_QUALITY,
    ...(prev?.nameFixed ? { nameFixed: true } : {}), ...(prev?.redirectFrom ? { redirectFrom: prev.redirectFrom } : {}),
  }
}

export function mergeSpecies(existing: { entity?: SpeciesEntity; vi?: Translation }, page: ProcessedPage, ctx: Ctx & { taxon: Taxon }): Item<SpeciesEntity> & { fellBack?: FellBack; dropped?: string[] } {
  const { taxon } = ctx
  const prev = existing.entity
  const genus = taxon.genus ?? taxon.canonicalName.split(' ')[0] ?? ''
  // The record on file first, written as keepers write it (l-numbers.ts).
  const record = prev?.lNumber ?? page.lNumber
  const lNumber = record ? cleanLRecord(record) : undefined
  const { sections, vi, dropped } = mergeSections(prev?.sections ?? [], existing.vi?.sections ?? {}, page, ctx)
  const dataCard: SpeciesEntity['dataCard'] = {}
  const fields = uniq([...Object.keys(prev?.dataCard ?? {}), ...Object.keys(page.dataCard)]) as (keyof SpeciesEntity['dataCard'])[]
  for (const f of fields) {
    const had = prev?.dataCard[f]?.find(v => v.source === ctx.source)
    const value = page.dataCard[f]
    // Overruled by two other sources (schemas.ts): so while this source gives the same figure; a new one is judged again.
    const overruled = had?.overruled && JSON.stringify(had.value) === JSON.stringify(value) ? { overruled: had.overruled } : {}
    const values = [...(prev?.dataCard[f] ?? []).filter(v => v.source !== ctx.source), ...(value !== undefined ? [{ source: ctx.source, value, ...overruled }] : [])]
    if (values.length) dataCard[f] = values
  }
  const entity: SpeciesEntity = {
    id: slugify(taxon.canonicalName), scientificName: taxon.canonicalName, order: taxon.order ?? '', family: taxon.family ?? '', genus,
    group: prev?.group ?? newPageGroup(page.group ?? 'other', taxon.order), ...(lNumber ? { lNumber } : {}),
    places: uniq([...(prev?.places ?? []), ...page.places.flatMap(p => [p.continent, p.country, usableRegion(p.region) ? p.region : undefined].filter((x): x is string => !!x).map(placeId))]),
    // The range step's (range.ts): read again there when this source's text changes it.
    ...(prev?.range ? { range: prev.range } : {}),
    // The water step's (water.ts), the same way.
    ...(prev?.water ? { water: prev.water } : {}),
    dataCard, sections, photos: prev?.photos ?? [], videos: prev?.videos ?? [],
    productSlots: prev?.productSlots.length ? prev.productSlots : page.productSlots, updatedAt: ctx.now,
    // What parts and figures of ours cite (a video, a paper): kept, or the page no longer parses.
    ...(prev?.refs?.length ? { refs: prev.refs } : {}),
  }
  // Its other names are its own: a shop listing's variety ("Cá betta Green Alien") or one name twice never adds up.
  // With no name of its own that passes, its plain scientific form: "Cá …" for a fish, "Tép …", "Ốc …" for the rest.
  const kin = { order: taxon.order, family: taxon.family, genus }
  const word = page.viName ? kindWord(page.viName, kin) : undefined
  const t = translation(existing.vi, page, ctx, plainName(taxon.canonicalName, kin), genus, vi, 'species', n => kindWord(n, kin)?.fits === false)
  const fellBack = word && !word.fits ? { name: page.viName!, word: word.word } : undefined
  return { entity, vi: { ...t, altNames: cleanAltNames({ name: t.name, sci: taxon.canonicalName, altNames: t.altNames }).altNames }, ...(fellBack ? { fellBack } : {}), ...(dropped.length ? { dropped } : {}) }
}

export function mergePlant(existing: { entity?: PlantEntity; vi?: Translation }, page: ProcessedPage, ctx: Ctx): (Item<PlantEntity> & { dropped?: string[] }) | null {
  if (!page.plant || !page.scientificName) return null
  const prev = existing.entity
  const { sections, vi, dropped } = mergeSections(prev?.sections ?? [], existing.vi?.sections ?? {}, page, ctx)
  const entity: PlantEntity = {
    id: slugify(page.scientificName), scientificName: page.scientificName, ...(prev?.synonyms?.length ? { synonyms: prev.synonyms } : {}), ...page.plant,
    sections, photos: prev?.photos ?? [], productSlots: prev?.productSlots.length ? prev.productSlots : page.productSlots, updatedAt: ctx.now,
    ...(prev?.refs?.length ? { refs: prev.refs } : {}),
  }
  return { entity, vi: translation(existing.vi, page, ctx, page.scientificName, page.scientificName.split(' ')[0] ?? '', vi, 'plants'), ...(dropped.length ? { dropped } : {}) }
}

/** Guides are single-source: the English text stays in the sources/ snapshot; the entity carries provenance. */
export function writeGuide(page: ProcessedPage, ctx: Ctx & { existing?: { entity?: GuideEntity; vi?: Translation } }): Item<GuideEntity> | null {
  if (!page.guide) return null
  const u = new URL(ctx.url)
  const prev = ctx.existing
  const entity: GuideEntity = {
    id: guideId(ctx.source, ctx.url), kind: page.guide.kind, source: ctx.source, sourceUrl: `${u.origin}${u.pathname}`, html: '',
    photos: prev?.entity?.photos ?? [], mentions: prev?.entity?.mentions ?? [], updatedAt: ctx.now,
  }
  // A person's title and a renamed guide's old addresses stay when the source is read again.
  const name = prev?.vi?.nameFixed ? prev.vi.name : page.guide.viTitle.replace(/\s+\|\s+.*$/, '') // a page's <title> often ends in " | its section"
  // A guide that fixes a problem leads with the fix (guide-sections.ts).
  // A body fixed by hand, the pages it cites and a note for local readers stay too.
  const fixed = prev?.vi?.bodyFixed ? prev.vi.body : undefined
  return { entity, vi: {
    slug: prev?.vi?.slug ?? pickSlug(name, ctx.source, ctx.takenSlugs), name, altNames: [], sections: {}, body: fixed ?? fixFirst(name, page.guide.kind, page.guide.viBody),
    // The score is the new translation's. A body fixed by hand stays, so its guide keeps its own (as youtube.ts).
    quality: prev?.vi?.bodyFixed && prev.vi.quality ? prev.vi.quality : ctx.quality ?? DEFAULT_QUALITY,
    ...(prev?.vi?.nameFixed ? { nameFixed: true } : {}), ...(prev?.vi?.redirectFrom ? { redirectFrom: prev.vi.redirectFrom } : {}),
    ...(prev?.vi?.bodyFixed ? { bodyFixed: true, ...(prev.vi.refs ? { refs: prev.vi.refs } : {}) } : {}), ...(prev?.vi?.localNote ? { localNote: prev.vi.localNote } : {}),
  } }
}

const regionKind = (name: string): PlaceEntity['kind'] => /\b(rio|river|río)\b/i.test(name) ? 'river' : 'region'

/** Places the page mentions that don't exist yet, parents first. Names stay English until a translator pass names them. */
export function ensurePlaces(places: PagePlace[], known: Set<string>): Item<PlaceEntity>[] {
  const out: Item<PlaceEntity>[] = []
  const add = (name: string, kind: PlaceEntity['kind'], parent?: string) => {
    const id = placeId(name)
    if (known.has(id)) return id
    known.add(id)
    out.push({ entity: { id, kind, ...(parent ? { parent } : {}) }, vi: { slug: id, name, altNames: [], sections: {}, quality: DEFAULT_QUALITY } })
    return id
  }
  for (const p of places) {
    let parent = add(p.continent, 'continent')
    if (p.country) parent = add(p.country, 'country', parent)
    if (usableRegion(p.region)) add(p.region, regionKind(p.region), parent)
  }
  return out
}

/** A river or region only a species' range names, so the translator pass names it and the page shows it in each language. */
export function rangePlace(name: string, countries: string[] = []): Item<PlaceEntity> {
  const id = placeId(name)
  return { entity: { id, kind: regionKind(name), ...(countries.length ? { countries } : {}) }, vi: { slug: id, name, altNames: [], sections: {}, quality: DEFAULT_QUALITY } }
}
