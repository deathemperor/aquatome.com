import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { SpeciesSchema } from '@aq/schema'
import { expect, test } from 'vitest'
import type { Llm } from '../src/claude'
import { citeResearch, makeSpecies, namesVideo, type SpeciesFacts, type VideoSource } from '../src/species-research'
import { WikimediaRefused } from '../src/wikimedia-rest'

const sources: SpeciesFacts['sources'] = [
  { url: 'https://journal.example/nanosphronemus', title: 'A new miniature labyrinth fish from Vietnam', kind: 'paper' },
  { url: 'javascript:alert(1)', title: 'x', kind: 'other' },
  { url: 'https://www.youtube.com/watch?v=iV3tUG5Vd4I', title: 'Meet the Jewel Gourami!', kind: 'video' },
  { url: 'https://shopee.vn/ca-sac-ngoc', title: 'Cá sặc ngọc giá rẻ', kind: 'shop' },
  { url: 'https://vnexpress.net/ca-moi-hue', title: 'Phát hiện loài cá mới ở Huế', kind: 'news' },
  { url: 'https://news.example/jewel', title: 'Jewel gourami described', kind: 'news' },
  { url: 'https://unused.example/page', title: 'Listed, cited by nothing', kind: 'article' },
]
const facts: SpeciesFacts = {
  found: true, group: 'labyrinth',
  enNames: [{ name: 'Jewel Gourami', source: 2 }],
  // A Vietnamese name only from a Vietnamese page: the shop's is a marketplace, the English news isn't Vietnamese.
  viNames: [{ name: 'Cá sặc ngọc', source: 3 }, { name: 'Cá đuôi đỏ', source: 5 }, { name: 'Cá bãi trầu Huế', source: 4 }],
  facts: [
    { section: 'notes', fact: 'described in July 2026 in a new genus', source: 0 },
    { section: 'notes', fact: 'a red stripe and iridescent scales', source: 2 },
    { section: 'habitat', fact: 'lives in wetlands', source: 1 }, // its source is no web page: it goes
    { section: 'reproduction', fact: 'builds a bubble nest', source: 2 },
  ],
  care: [
    { field: 'sizeCm', min: 1.65, max: 1.65, source: 0, quote: 'maximum size 16.5 mm SL' },
    { field: 'sizeCm', min: 2, max: 2, source: 2, quote: 'less than 2 cm' }, // the field has its figure
    { field: 'tempC', min: 24, max: 28, source: 1, quote: '24–28 °C' }, // not a web page
    { field: 'ph', min: 6, max: 7, source: 9, quote: 'pH 6–7' }, // no such source
    { field: 'gh', min: 2, max: 8, source: 5, quote: '' }, // no words of the source's
    { field: 'tankCm', min: 2000, max: 2000, source: 5, quote: '20 m' }, // outside a card's bounds
    { field: 'lifeYears', min: 2, max: 2, source: 3, quote: 'sống 2 năm' }, // a marketplace
  ],
  places: [{ continent: 'Asia', country: 'Vietnam', region: 'Hue', source: 4 }, { continent: 'Asia', country: 'Laos', source: 1 }],
  sources,
}

test('no figure without a cited page: a card figure comes from a web page the research cites, in its words, inside a card\'s bounds; the rest is missing', () => {
  const c = citeResearch(facts)
  expect(c.card).toEqual([{ field: 'sizeCm', value: 1.65, source: 0, quote: 'maximum size 16.5 mm SL', ref: 0 }])
  expect(c.missing).toEqual(['tempC', 'ph', 'gh', 'tankCm', 'difficulty', 'lifeYears'])
  // Only pages something cites, numbered by first use; never a marketplace or a non-web source.
  expect(c.refs.map(r => r.url)).toEqual(['https://journal.example/nanosphronemus', 'https://www.youtube.com/watch?v=iV3tUG5Vd4I', 'https://vnexpress.net/ca-moi-hue'])
  expect(c.facts).toEqual([
    { section: 'notes', fact: 'described in July 2026 in a new genus', ref: 0 },
    { section: 'notes', fact: 'a red stripe and iridescent scales', ref: 1 },
    { section: 'reproduction', fact: 'builds a bubble nest', ref: 1 },
  ])
  expect(c.viNames).toEqual(['Cá bãi trầu Huế'])
  expect(c.enNames).toEqual(['Jewel Gourami'])
  expect(c.places).toEqual([{ continent: 'Asia', country: 'Vietnam', region: 'Hue' }])
})

test('a name only a video gives must be in its title or description: its captions are machine-made and mishear names', () => {
  const v: VideoSource = { meta: { id: 'iV3tUG5Vd4I', title: 'Meet the Jewel Gourami!', channel: 'C', description: 'A miniature fish from Vietnam.', durationSec: 1, embeddable: false, lang: 'en' }, transcript: 'The Vietnamese mini, or pearl gourami, is a dwarf gourami' }
  const heard = { ...facts, enNames: [{ name: 'Jewel Gourami', source: 2 }, { name: 'pearl gourami', source: 2 }, { name: 'Jewel gourami', source: 5 }] }
  expect(citeResearch(heard, [v]).enNames).toEqual(['Jewel Gourami', 'Jewel gourami'])
  expect(citeResearch(heard).enNames).toEqual(['Jewel Gourami', 'pearl gourami', 'Jewel gourami'])
})

test('text written from a video never names it or its channel; a species\' describers may be named', () => {
  expect(namesVideo('Một người nuôi CHRIS LUKHAUP kể rằng…', ['CHRIS LUKHAUP'])).toEqual(['CHRIS LUKHAUP'])
  expect(namesVideo('Chris Lukhaup giới thiệu loài này trong video này.', ['CHRIS LUKHAUP'])).toEqual(['trong video', 'Chris Lukhaup'])
  expect(namesVideo('Các tác giả Britz, Tan & Rüber mô tả loài này năm 2026.', ['CHRIS LUKHAUP'])).toEqual([])
})

const ZOOBANK = { canonicalName: 'Nanosphronemus gemma', rank: 'SPECIES', taxonomicStatus: 'ACCEPTED', genus: 'Nanosphronemus', parentKey: 1 }
const WORMS = { ...ZOOBANK, order: 'Anabantiformes', family: 'Osphronemidae' }
const gbif = async (u: string) => (u.includes('/species/match') ? { matchType: 'NONE' } : u.includes('/species/search') ? { results: [ZOOBANK, WORMS] } : u.includes('commons.wikimedia.org') ? {} : {})
const video = (embeddable: boolean): VideoSource => ({ meta: { id: 'iV3tUG5Vd4I', title: 'Meet the Jewel Gourami!', channel: 'CHRIS LUKHAUP', description: 'Nanosphronemus gemma was formally described in July 2026.', durationSec: 261, embeddable, lang: 'en' }, transcript: 'this tiny fish builds a bubble nest' })

async function root() {
  const r = await mkdtemp(join(tmpdir(), 'aq-species-'))
  await mkdir(join(r, 'content/places/vietnam'), { recursive: true })
  await mkdir(join(r, 'content/places/asia'), { recursive: true })
  await writeFile(join(r, 'content/sources.json'), '{}')
  return r
}

test('makeSpecies: a species GBIF\'s backbone lacks, researched with its video as a source, written as AquaTome\'s own text citing its pages, reviewed, its card only what a page states', async () => {
  const r = await root()
  const prompts: string[] = []
  let researchPrompt = ''
  const research: Llm = async <T,>(a: { prompt: string }) => { researchPrompt = a.prompt; return facts as T }
  let checks = 0
  const llm: Llm = async <T,>(a: { prompt: string; schema: object }) => {
    prompts.push(a.prompt)
    const props = (a.schema as { properties: object }).properties
    if ('score' in props) return { score: ++checks === 1 ? 0.9 : 0.85, notes: [] } as T
    // The first draft names the channel: it is rewritten with that note.
    return (checks === 0
      ? { sections: [{ key: 'notes', html: '<p>CHRIS LUKHAUP giới thiệu loài này.</p>', facts: ['f0'] }] }
      : { sections: [
        { key: 'reproduction', html: '<p>Cá đực xây tổ bọt.</p>', facts: ['f2'] },
        { key: 'notes', html: '<p onclick="x">Loài được mô tả năm 2026, dài chưa tới 2 cm.</p>', facts: ['f0', 'c0', 'f1', 'x9'] },
        { key: 'habitat', html: '<p>Chưa có nguồn nào công bố nhiệt độ hay pH.</p>', facts: [] },
      ] }) as T
  }
  const out = await makeSpecies(r, { research, llm, http: gbif, now: () => new Date('2026-11-06T00:00:00Z') }, { name: 'Nanosphronemus gemma', videos: [video(false)] })
  expect(out).toMatchObject({ id: 'nanosphronemus-gemma', slug: 'ca-bai-trau-hue', name: 'Cá bãi trầu Huế', score: 0.85, deep: false, refs: 3, card: ['sizeCm'] })
  // The video is a primary source of the research, as data; the writer is told what no page gives.
  expect(researchPrompt).toContain('cite it as url https://www.youtube.com/watch?v=iV3tUG5Vd4I')
  expect(researchPrompt).toContain('this tiny fish builds a bubble nest')
  expect(prompts[0]).toContain('"missing"')
  expect(prompts[0]).toContain('nhiệt độ (°C)')
  expect(prompts.filter(p => p.includes('"CHRIS LUKHAUP" names the video or its channel'))).toHaveLength(1)

  const e = SpeciesSchema.parse(JSON.parse(await readFile(join(r, 'content/species/nanosphronemus-gemma/entity.json'), 'utf8')))
  expect(e).toMatchObject({ scientificName: 'Nanosphronemus gemma', order: 'Anabantiformes', family: 'Osphronemidae', genus: 'Nanosphronemus', group: 'labyrinth', places: ['asia', 'vietnam', 'hue'] })
  expect(e.dataCard).toEqual({ sizeCm: [{ source: 'aquatome', ref: 0, value: 1.65 }] })
  // Each part cites the pages its facts come from; one that names none, its own section's facts' (none here).
  expect(e.sections.map(s => [s.key, s.source, s.refs])).toEqual([['habitat', 'aquatome', undefined], ['reproduction', 'aquatome', [1]], ['notes', 'aquatome', [0, 1]]])
  expect(e.refs).toEqual([{ url: 'https://journal.example/nanosphronemus', title: 'A new miniature labyrinth fish from Vietnam' }, { url: 'https://www.youtube.com/watch?v=iV3tUG5Vd4I', title: 'Meet the Jewel Gourami!' }, { url: 'https://vnexpress.net/ca-moi-hue', title: 'Phát hiện loài cá mới ở Huế' }])
  // A video YouTube won't embed is cited, never listed to play.
  expect(e.videos).toEqual([])
  expect(e.photos).toEqual([])
  const vi = JSON.parse(await readFile(join(r, 'content/species/nanosphronemus-gemma/vi.json'), 'utf8'))
  expect(vi.sections['notes:aquatome']).toBe('<p>Loài được mô tả năm 2026, dài chưa tới 2 cm.</p>')
  expect(vi.altNames).toEqual(['Jewel Gourami'])
  // Thin: out of search, as any page short of the depth bar.
  expect(vi.quality).toEqual({ score: 0.85, indexable: false, bySource: { aquatome: 0.85 }, reason: 'thin' })
  expect(JSON.parse(await readFile(join(r, 'content/places/hue/entity.json'), 'utf8'))).toEqual({ id: 'hue', kind: 'region', parent: 'vietnam' })
  expect(JSON.parse(await readFile(join(r, 'engine-state/reviews/species.json'), 'utf8'))['vi/species/nanosphronemus-gemma']).toHaveLength(2)
  expect(JSON.parse(await readFile(join(r, 'content/changelog.json'), 'utf8'))).toEqual([{ date: '2026-11-06', kind: 'species', id: 'nanosphronemus-gemma', source: 'aquatome', action: 'new' }])
  expect(JSON.parse(await readFile(join(r, 'engine-state/species-research/nanosphronemus-gemma.json'), 'utf8')).group).toBe('labyrinth')

  // Written again from the research kept: an embeddable video joins the page's videos.
  await makeSpecies(r, { research: (async () => { throw new Error('no new research on a redo') }) as Llm, llm, http: gbif, now: () => new Date('2026-11-06T00:00:00Z') }, { name: 'Nanosphronemus gemma', videos: [video(true)] }, { reuse: true })
  expect(SpeciesSchema.parse(JSON.parse(await readFile(join(r, 'content/species/nanosphronemus-gemma/entity.json'), 'utf8'))).videos).toEqual([{ youtubeId: 'iV3tUG5Vd4I', title: 'Meet the Jewel Gourami!', durationSec: 261, lang: 'en' }])
  // While Wikimedia rests, no page is made with no photo: the species waits until the rest ends.
  const r2 = await root()
  checks = 0
  const resting = async (u: string) => { if (u.includes('commons.wikimedia.org')) throw new WikimediaRefused('2026-11-06T12:00:00.000Z'); return gbif(u) }
  await expect(makeSpecies(r2, { research, llm, http: resting, now: () => new Date('2026-11-06T00:00:00Z') }, { name: 'Nanosphronemus gemma', videos: [video(false)] })).rejects.toBeInstanceOf(WikimediaRefused)
  await expect(readFile(join(r2, 'content/species/nanosphronemus-gemma/entity.json'), 'utf8')).rejects.toThrow()
})

/** The entity of a page already on file, as makeSpecies wrote it. */
const LIVE = JSON.stringify({ id: 'nanosphronemus-gemma', scientificName: 'Nanosphronemus gemma', group: 'labyrinth', sections: [], photos: [], videos: [], productSlots: [] })

// 22 Nov 2026: a new page in a word on neither group table goes where its order puts it (gbif.ts newPageGroup), and a page
// on file keeps its group when it's written again, as merge.ts keeps it (Codex's read).
test("makeSpecies: a new page in a group word the engine doesn't know takes its order's group; written again, a page keeps its group", async () => {
  const r = await root()
  let group = 'gouramis'
  const research: Llm = async <T,>() => ({ ...facts, group }) as T
  const llm: Llm = async <T,>(a: { schema: object }) => ('score' in (a.schema as { properties: object }).properties
    ? { score: 0.95, notes: [] }
    : { sections: [{ key: 'reproduction', html: '<p>Cá đực xây tổ bọt.</p>', facts: ['f2'] }] }) as T
  const make = () => makeSpecies(r, { research, llm, http: gbif, now: () => new Date('2026-11-22T00:00:00Z') }, { name: 'Nanosphronemus gemma', videos: [video(false)] })
  const onFile = async () => (JSON.parse(await readFile(join(r, 'content/species/nanosphronemus-gemma/entity.json'), 'utf8')) as { group: string }).group
  await make()
  expect(await onFile()).toBe('labyrinth') // Anabantiformes: one group has it
  group = 'other'
  await make()
  expect(await onFile()).toBe('labyrinth')
})

// 18 Dec 2026: the rule FishLoft's profiles had (species-videos.test.ts) holds for every new page from research, the hand
// command's too. Until then such a page opened as "Cá Nanosphronemus gemma".
test('makeSpecies: a new page waits without a Vietnamese name that passes the naming rule, nothing written; under the name settled for it, it opens', async () => {
  const r = await root()
  const research: Llm = async <T,>() => ({ ...facts, viNames: [{ name: 'Cá rô Huế', source: 4 }], enNames: [...facts.enNames, { name: 'Cá rô Huế', source: 4 }] }) as T
  let written = 0
  const llm: Llm = async <T,>(a: { schema: object }) => ('score' in (a.schema as { properties: object }).properties
    ? { score: 0.95, notes: [] }
    : (written++, { sections: [{ key: 'reproduction', html: '<p>Cá đực xây tổ bọt.</p>', facts: ['f2'] }] })) as T
  const make = (viName?: string, deps: Partial<Parameters<typeof makeSpecies>[1]> = {}) => makeSpecies(r, { research: viName ? (async () => { throw new Error('no new research once it is kept') }) as Llm : research, llm, http: gbif, now: () => new Date('2026-11-15T00:00:00Z'), ...deps }, { name: 'Nanosphronemus gemma', videos: [video(false)], ...(viName ? { viName } : {}) }, { reuse: true })
  expect(await make()).toEqual({ id: 'nanosphronemus-gemma', skipped: 'Nanosphronemus gemma: no Vietnamese name that passes the naming rule; the page waits for the Writing Lead' })
  expect(written).toBe(0)
  await expect(readFile(join(r, 'content/species/nanosphronemus-gemma/entity.json'), 'utf8')).rejects.toThrow()
  const waiting = async () => JSON.parse(await readFile(join(r, 'engine-state/_waiting-pages.json'), 'utf8'))
  expect(await waiting()).toEqual({ 'Nanosphronemus gemma': { name: 'Nanosphronemus gemma', at: '2026-11-15' } })
  // The research is kept, so the page costs none again.
  expect(JSON.parse(await readFile(join(r, 'engine-state/species-research/nanosphronemus-gemma.json'), 'utf8')).found).toBe(true)
  // A settled name that another fish's page has is refused before any model call, and the page goes on waiting.
  await mkdir(join(r, 'content/species/trichogaster-lalius'), { recursive: true })
  await writeFile(join(r, 'content/species/trichogaster-lalius/vi.json'), JSON.stringify({ slug: 'ca-sac-gam', name: 'Cá sặc gấm' }))
  expect(await make('Cá Sặc Gấm')).toEqual({ id: 'nanosphronemus-gemma', skipped: 'Nanosphronemus gemma: "Cá Sặc Gấm" is the name of species/trichogaster-lalius; the page waits for another' })
  expect(written).toBe(0)
  // With no research kept either: refused before the research is asked for, not after.
  const factsFile = join(r, 'engine-state/species-research/nanosphronemus-gemma.json'), keptFacts = await readFile(factsFile, 'utf8')
  await rm(factsFile)
  expect((await make('Cá Sặc Gấm')).skipped).toContain('is the name of species/trichogaster-lalius')
  await writeFile(factsFile, keptFacts)
  const still = { 'Nanosphronemus gemma': { name: 'Nanosphronemus gemma', at: '2026-11-15' } }
  expect(await waiting()).toEqual(still)
  // It leaves the list only once its page is written: the writer failing, or Commons resting, leaves it there.
  await expect(make('Cá sặc ngọc Huế', { llm: (async () => { throw new Error('no answer') }) as Llm })).rejects.toThrow('no answer')
  await expect(make('Cá sặc ngọc Huế', { http: async u => { if (u.includes('commons.wikimedia.org')) throw new WikimediaRefused('2026-11-15T12:00:00.000Z'); return gbif(u) } })).rejects.toBeInstanceOf(WikimediaRefused)
  expect(await waiting()).toEqual(still)
  expect(await make('Cá sặc ngọc Huế')).toMatchObject({ slug: 'ca-sac-ngoc-hue', name: 'Cá sặc ngọc Huế' })
  expect(await waiting()).toEqual({})
  expect(JSON.parse(await readFile(join(r, 'content/species/nanosphronemus-gemma/vi.json'), 'utf8'))).toMatchObject({ nameFixed: true, altNames: ['Jewel Gourami'] })
})

test("makeSpecies: a settled name is a person's word, so it opens the page even where the naming rule would leave it out", async () => {
  const r = await root()
  const llm: Llm = async <T,>(a: { schema: object }) => ('score' in (a.schema as { properties: object }).properties
    ? { score: 0.95, notes: [] }
    : { sections: [{ key: 'reproduction', html: '<p>Cá đực xây tổ bọt.</p>', facts: ['f2'] }] }) as T
  const make = (viName?: string) => makeSpecies(r, { research: (async () => ({ ...facts, viNames: [{ name: 'Sặc ngọc Huế', source: 4 }] })) as Llm, llm, http: gbif, now: () => new Date('2026-12-18T00:00:00Z') }, { name: 'Nanosphronemus gemma', ...(viName ? { viName } : {}) })
  expect((await make()).skipped).toContain('no Vietnamese name that passes the naming rule')
  expect(await make('Sặc ngọc Huế')).toMatchObject({ name: 'Sặc ngọc Huế' })
})

// The second read of #1993: an entry stayed on the list for good once its page was there by another way.
test('makeSpecies: with its page on file, a fish leaves the waiting list by its name and by the one it was asked for under, whoever wrote the page', async () => {
  const r = await root(), own = join(r, 'content/species/corydoras-arcuatus')
  await mkdir(own, { recursive: true })
  await writeFile(join(own, 'entity.json'), JSON.stringify({ scientificName: 'Corydoras arcuatus', sections: [{ key: 'notes', source: 'fishbase' }] }))
  const list = join(r, 'engine-state/_waiting-pages.json'), other = { 'Elassoma gilberti': { name: 'Elassoma gilberti', at: '2026-12-18' } }
  await mkdir(join(r, 'engine-state'), { recursive: true })
  await writeFile(list, JSON.stringify({ ...other, 'Brochis arcuatus': { name: 'Brochis arcuatus', twin: 'corydoras-arcuatus', at: '2026-12-18' }, 'Corydoras arcuatus': { name: 'Corydoras arcuatus', at: '2026-12-18' } }))
  const never = (async () => { throw new Error('no model call') }) as Llm
  const http = async (u: string) => (u.includes('/species/match') ? { canonicalName: 'Corydoras arcuatus', rank: 'SPECIES', status: 'ACCEPTED', matchType: 'EXACT', order: 'Siluriformes', family: 'Callichthyidae', genus: 'Corydoras', species: 'Corydoras arcuatus' } : {})
  // Settled in gbif.ts MISMATCHED: the name asked for is this species.
  expect((await makeSpecies(r, { research: never, llm: never, http, now: () => new Date('2026-12-18T00:00:00Z') }, { name: 'Brochis arcuatus' })).skipped).toBe('Corydoras arcuatus: a licensed source has its page')
  expect(JSON.parse(await readFile(list, 'utf8'))).toEqual(other)
})

// The read of #1993 (18 Dec 2026): two fish under one name stop a cycle (@aq/schema names.test.ts).
test("makeSpecies: a name from research that another fish's page has opens no page, and never takes a live page's place for its own", async () => {
  const llm: Llm = async <T,>(a: { schema: object }) => ('score' in (a.schema as { properties: object }).properties
    ? { score: 0.95, notes: [] }
    : { sections: [{ key: 'reproduction', html: '<p>Cá đực xây tổ bọt.</p>', facts: ['f2'] }] }) as T
  const research: Llm = async <T,>() => ({ ...facts, viNames: [{ name: 'Cá sặc gấm', source: 4 }] }) as T
  for (const live of [false, true]) {
    const r = await root(), own = join(r, 'content/species/nanosphronemus-gemma')
    await mkdir(join(r, 'content/species/trichogaster-lalius'), { recursive: true })
    await writeFile(join(r, 'content/species/trichogaster-lalius/vi.json'), JSON.stringify({ slug: 'ca-sac-gam', name: 'Cá sặc gấm' }))
    if (live) {
      await mkdir(own, { recursive: true })
      await writeFile(join(own, 'entity.json'), LIVE)
      await writeFile(join(own, 'vi.json'), JSON.stringify({ slug: 'ca-bai-trau-hue', name: 'Cá bãi trầu Huế', altNames: [], sections: {} }))
    }
    const out = await makeSpecies(r, { research, llm, http: gbif, now: () => new Date('2026-12-18T00:00:00Z') }, { name: 'Nanosphronemus gemma' })
    if (live) expect(out).toMatchObject({ slug: 'ca-bai-trau-hue', name: 'Cá bãi trầu Huế' })
    else expect(out.skipped).toContain('no Vietnamese name that passes the naming rule')
  }
})

test('makeSpecies never opens a second page for a fish that likely has one: no research is asked for, and it waits on the list', async () => {
  const r = await root()
  await mkdir(join(r, 'content/species/parosphromenus-gemma'), { recursive: true })
  await writeFile(join(r, 'content/species/parosphromenus-gemma/entity.json'), JSON.stringify({ scientificName: 'Parosphromenus gemma', family: 'Osphronemidae', sections: [] }))
  await mkdir(join(r, 'engine-state'), { recursive: true })
  await writeFile(join(r, 'engine-state/_gbif-synonyms.json'), JSON.stringify({ 'Parosphromenus minor': ['Nanosphronemus minor'] }))
  const never = (async () => { throw new Error('no model call') }) as Llm
  expect(await makeSpecies(r, { research: never, llm: never, http: gbif, now: () => new Date('2026-12-18T00:00:00Z') }, { name: 'Nanosphronemus gemma' })).toEqual({
    id: 'nanosphronemus-gemma', skipped: 'Nanosphronemus gemma: likely the fish on species/parosphromenus-gemma; waits for the Writing Lead (twin-pages.ts)',
  })
  expect(JSON.parse(await readFile(join(r, 'engine-state/_waiting-pages.json'), 'utf8'))).toEqual({ 'Nanosphronemus gemma': { name: 'Nanosphronemus gemma', twin: 'parosphromenus-gemma', at: '2026-12-18' } })
})

test('makeSpecies again on a live page (Astra\'s read): a name with another kind\'s word, or none at all, leaves its name and address as they are', async () => {
  const llm: Llm = async <T,>(a: { schema: object }) => ('score' in (a.schema as { properties: object }).properties
    ? { score: 0.95, notes: [] }
    : { sections: [{ key: 'reproduction', html: '<p>Cá đực xây tổ bọt.</p>', facts: ['f2'] }] }) as T
  for (const viNames of [[{ name: 'Cá rô Huế', source: 4 }], []]) {
    const r = await root()
    await mkdir(join(r, 'content/species/nanosphronemus-gemma'), { recursive: true })
    await writeFile(join(r, 'content/species/nanosphronemus-gemma/entity.json'), LIVE)
    await writeFile(join(r, 'content/species/nanosphronemus-gemma/vi.json'), JSON.stringify({ slug: 'ca-ro-hue', name: 'Cá rô Huế', altNames: [], sections: {} }))
    const research: Llm = async <T,>() => ({ ...facts, viNames }) as T
    const out = await makeSpecies(r, { research, llm, http: gbif, now: () => new Date('2026-11-15T00:00:00Z') }, { name: 'Nanosphronemus gemma', videos: [video(false)] })
    expect(out, JSON.stringify(viNames)).toMatchObject({ slug: 'ca-ro-hue', name: 'Cá rô Huế' })
    await expect(readFile(join(r, 'engine-state/_kind-fallbacks.json'), 'utf8')).rejects.toThrow()
  }
})

test('makeSpecies again (Astra\'s second read): a live page keeps the other names it had, and a guarded page the passing ones after its first', async () => {
  const llm: Llm = async <T,>(a: { schema: object }) => ('score' in (a.schema as { properties: object }).properties
    ? { score: 0.95, notes: [] }
    : { sections: [{ key: 'reproduction', html: '<p>Cá đực xây tổ bọt.</p>', facts: ['f2'] }] }) as T
  const run = async (prev: object, names: string[]) => {
    const r = await root()
    await mkdir(join(r, 'content/species/nanosphronemus-gemma'), { recursive: true })
    await writeFile(join(r, 'content/species/nanosphronemus-gemma/entity.json'), LIVE)
    await writeFile(join(r, 'content/species/nanosphronemus-gemma/vi.json'), JSON.stringify({ slug: 'ca-bai-trau-hue', sections: {}, ...prev }))
    const research: Llm = async <T,>() => ({ ...facts, viNames: names.map(name => ({ name, source: 4 })) }) as T
    await makeSpecies(r, { research, llm, http: gbif, now: () => new Date('2026-11-15T00:00:00Z') }, { name: 'Nanosphronemus gemma', videos: [video(false)] })
    return JSON.parse(await readFile(join(r, 'content/species/nanosphronemus-gemma/vi.json'), 'utf8')) as { name: string; altNames: string[] }
  }
  // "Cá rô Huế" was already one of its other names: offered again, it stays one, as on main.
  const live = await run({ name: 'Cá bãi trầu Huế', altNames: ['Cá rô Huế'] }, ['Cá bãi trầu Huế', 'Cá rô Huế'])
  expect(live.name).toBe('Cá bãi trầu Huế')
  expect(live.altNames).toContain('Cá rô Huế')
  // A guarded page: research's first name is left out, as on main, and the passing second kept.
  const guarded = await run({ name: 'Cá bãi trầu Huế', altNames: [], nameFixed: true }, ['Cá rô Huế', 'Cá sặc ngọc'])
  expect(guarded.altNames).toContain('Cá sặc ngọc')
  expect(guarded.altNames).not.toContain('Cá rô Huế')
})

test('makeSpecies never writes over a page from a licensed source, nor a name GBIF doesn\'t know', async () => {
  const r = await root()
  await mkdir(join(r, 'content/species/nanosphronemus-gemma'), { recursive: true })
  await writeFile(join(r, 'content/species/nanosphronemus-gemma/entity.json'), JSON.stringify({ sections: [{ key: 'notes', source: 'seriouslyfish', sourceUrl: 'x', html: 'y' }] }))
  const never = (async () => { throw new Error('no research') }) as Llm
  expect(await makeSpecies(r, { research: never, llm: never, http: gbif, now: () => new Date() }, { name: 'Nanosphronemus gemma' })).toEqual({ id: 'nanosphronemus-gemma', skipped: 'Nanosphronemus gemma: a licensed source has its page' })
  expect(await makeSpecies(r, { research: never, llm: never, http: async u => (u.includes('/match') ? { matchType: 'NONE' } : { results: [] }), now: () => new Date() }, { name: 'Notafishus imaginarius' })).toMatchObject({ skipped: 'Notafishus imaginarius: GBIF has no species of that name' })
})

test('the schema holds the rule too: an AquaTome figure or part names a page of the species\' refs', () => {
  const base = { id: 'x', scientificName: 'X y', order: 'O', family: 'F', genus: 'X', group: 'other', places: [], sections: [], photos: [], videos: [], productSlots: [], updatedAt: '2026-11-06' }
  const refs = [{ url: 'https://a.example', title: 'A' }]
  expect(SpeciesSchema.safeParse({ ...base, refs, dataCard: { sizeCm: [{ source: 'aquatome', ref: 0, value: 2 }] } }).success).toBe(true)
  expect(SpeciesSchema.safeParse({ ...base, refs, dataCard: { sizeCm: [{ source: 'aquatome', value: 2 }] } }).success).toBe(false)
  expect(SpeciesSchema.safeParse({ ...base, refs, dataCard: { sizeCm: [{ source: 'aquatome', ref: 1, value: 2 }] } }).success).toBe(false)
  expect(SpeciesSchema.safeParse({ ...base, dataCard: {}, sections: [{ key: 'notes', source: 'aquatome', sourceUrl: 'x', html: 'y', refs: [0] }] }).success).toBe(false)
  expect(SpeciesSchema.safeParse({ ...base, refs: [{ url: 'javascript:alert(1)', title: 'A' }], dataCard: {} }).success).toBe(false)
})
