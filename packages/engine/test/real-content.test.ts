import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { readdir, readFile } from 'node:fs/promises'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test } from 'vitest'
import { GALLERY_POST, LANGS, loadAll, mayPublish, RETIRED_GUIDES, resolveDataCard, retiredTo, slugify, tankKeywordFits, WRITTEN_LANGS, type GuideEntity, type SpeciesEntity, type Translation } from '@aq/schema'
import { checkPages, countMismatch, hasEmail, isLink, isMediaFile, mayHoldEmail, photoCaptions, RATCHETED, ratcheted, refCredits, RULES, SWEPT_KINDS, thanksLines } from '../src/content-rules'
import { englishOf } from '../src/english'
import { tilapiaUnnamed } from '../src/kind-words'
import { droppedName, FISH_NAMES, KIND_PASSAGES, oldNames, renamings } from '../src/names'
import { altKey, NOT_ITS } from '../src/alt-names'
import { GROUP_ORDERS, GROUPS, MISMATCHED } from '../src/gbif'
import { fitText, productOf } from '../src/fit'
import { mainsSteps } from '../src/mains'
import { guideText, hardProducts, PRODUCTS, REMEDIES } from '../src/market'
import { fixedParts, loadPages } from '../src/pages'
import { ENGLISH_PLACE_WORD, kindTwice } from '../src/place-names'
import { roundPage } from '../src/round'
import { snapshotName } from '../src/snapshot'
import { mendPart } from '../src/source-figures'
import { fishThaiLai, wordingSlips } from '../src/sanitize'
import { cardOf, cardProblems, readSummaries } from '../src/summaries'
import { cardSchool, readTraits } from '../src/traits'
import { sweepTranslation } from '../src/sweep'
import { refusedScan, WAITING } from '../src/refused-sources'
import { namesSomeone } from '../src/video-covers'
import { slow } from '@aq/schema/test-time'

// The real content/, not the test store, as a public build shows it. Each class of defect here has a fix the engine
// makes on every page each cycle, before the build (`pnpm engine sweep`, sweep.ts; `pnpm engine metric` for units), so a
// page that has one is a page the fix missed: fix the sweep, not the page. Only the kinds of page each fix covers
// (RATCHETED). Pages with one on 2026-11-01, of 2,599: the source site's comments or related posts 22, a heading left at
// the end 2, a repeated paragraph 12, a photo of another fish or a map 25, a card figure out of bounds 12, a title
// promising a count the text lacks 4, numbered labels out of order 1, an imperial figure 1.
test('no page has a defect the sweep fixes', async () => {
  const pages = await loadPages(fileURLToPath(new URL('../../../content', import.meta.url)))
  const { findings, errors } = checkPages(pages, RULES.filter(r => r.id in RATCHETED))
  expect(errors).toEqual([])
  const held = ratcheted(findings)
  const left = Object.fromEntries(Object.keys(RATCHETED).map(id => [id, held.filter(f => f.rule === id).map(f => `${f.page.path}: ${f.detail}`)]))
  expect(left, 'run pnpm engine sweep').toEqual(Object.fromEntries(Object.keys(RATCHETED).map(id => [id, []])))
}, slow(300_000)) // every page of the real content, in three languages: about 100 s on 2,599 pages

// Page Recovery, 2026-11-12: a source's photo captions and credits left in a guide's text (121 lines in 21 Vietnamese
// guides), its thanks to the people who helped it (17 pages), and the compiler's name after "©" in about 130 fish pages'
// references. The sweep cuts them each cycle, before the build; this holds what it leaves, on every stored page as the
// sweep would leave it. In memory: the content here is the last cycle's, and its next sweep writes the cut. What fails
// names the page, the part and how many, never the words: they carry people's names, and this log is public.
test('after the sweep, no page keeps a stray photo caption, a source\'s thanks or a name after "©" in its references', async () => {
  const content = fileURLToPath(new URL('../../../content', import.meta.url))
  const left: string[] = []
  for (const kind of SWEPT_KINDS) for (const id of await readdir(join(content, kind)).catch(() => [] as string[])) for (const lang of WRITTEN_LANGS) {
    const raw = await readFile(join(content, kind, id, `${lang}.json`), 'utf8').catch(() => null)
    if (!raw) continue
    const t = sweepTranslation(JSON.parse(raw) as Translation & { body?: string; definition?: string }, kind).t
    const fields = [...Object.entries(t.sections ?? {}).map(([k, html]) => [`sections.${k}`, html] as const), ...(t.body !== undefined ? [['body', t.body] as const] : []), ...(t.definition !== undefined ? [['definition', t.definition] as const] : [])]
    for (const [field, html] of fields) {
      const refs = field.startsWith('sections.references')
      const n = { captions: kind === 'guides' && field === 'body' ? photoCaptions(html).length : 0, thanks: refs ? 0 : thanksLines(html).length, '©': refs ? refCredits(html).length : 0 }
      for (const [what, k] of Object.entries(n)) if (k) left.push(`${lang}/${kind}/${id} ${field}: ${what} ×${k}`)
    }
  }
  expect(left, 'fix the sweep (content-rules.ts dropPhotoCaptions, dropThanks, dropRefCredits)').toEqual([])
}, slow(300_000)) // every stored page in four languages, swept in memory: about 40 s

// The owner's names of 2026-11-07. The sweep writes each when the sentence says which fish it is (renameSwapped), so what
// fails here is a sentence it left, the fish unclear: a page that keeps one is written again.
test('no page calls a fish by the name it no longer has', async () => {
  const pages = await loadPages(fileURLToPath(new URL('../../../content', import.meta.url)))
  const { findings, errors } = checkPages(pages, RULES.filter(r => r.id === 'swapped-name'))
  expect(errors).toEqual([])
  expect(findings.map(f => `${f.page.path}: ${f.detail}`)).toEqual([])
}, slow(300_000))

// The owner, 2026-11-11: "Cá thài lài doesn't exist in Vietnamese". The sweep writes the fish it named by their names
// (sanitize.ts WORDING); what fails here is a "thài lài" it left ("họ thài lài"): the page is written again.
test('no page, fish summary or caption calls a fish "thài lài"', async () => {
  const content = fileURLToPath(new URL('../../../content', import.meta.url))
  const { findings, errors } = checkPages(await loadPages(content), RULES.filter(r => r.id === 'fish-words'))
  expect(errors).toEqual([])
  const files = [...(await readdir(join(content, 'summaries'))).map(f => `summaries/${f}`), ...readdirSync(join(content, 'captions')).map(f => `captions/${f}`)]
  const left = (await Promise.all(files.map(async f => fishThaiLai(await readFile(join(content, f), 'utf8')).map(q => `${f}: ${q}`)))).flat()
  expect([...findings.map(f => `${f.page.path}: ${f.detail}`), ...left]).toEqual([])
}, slow(300_000))

// The owner, 2026-11-15, on a fiddler crab's page headed "Cá Austruca annulipes": an animal that isn't a fish is never
// named as one. Not a fish: a shrimp or a snail, or an order that isn't a fish's (kind-words.ts isFish; the app's rule
// too, agreed with the iOS Content Lead). A new page takes its kind's word (kind-words.ts plainName, since 14 Nov); a
// page's name is kept once written, so one named before that keeps "Cá" until a person renames it (names.ts FISH_NAMES).
// Indonesian and Malay "Ikan", Thai "ปลา", but for Thai's own names of a starfish (ปลาดาว) and a squid (ปลาหมึก).
const FISH_WORD: Partial<Record<string, RegExp>> = { vi: /^cá(?![\p{L}\p{M}])/iu, id: /^ikan(?!\p{L})/iu, ms: /^ikan(?!\p{L})/iu, th: /^ปลา(?!ดาว|หมึก)/u }
test('no page for an animal that isn\'t a fish names it a fish, in any language', () => {
  const species = fileURLToPath(new URL('../../../content/species', import.meta.url))
  const named = readdirSync(species).flatMap(id => {
    const e = JSON.parse(readFileSync(join(species, id, 'entity.json'), 'utf8')) as { order?: string; group?: string }
    if (!['shrimp', 'snails'].includes(e.group ?? '') && !(e.order && !/iformes$/.test(e.order))) return []
    return Object.entries(FISH_WORD).flatMap(([lang, word]) => {
      const file = join(species, id, `${lang}.json`)
      const name = existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as Translation).name : undefined
      return name && word!.test(name.normalize('NFC').trim()) ? [`${id} (${e.order ?? e.group}) ${lang}: ${name}`] : []
    })
  })
  expect(named).toEqual([])
})

// The owner's names of 2026-11-11, each guarded (nameFixed) so a later source read keeps it: the eartheaters the trade
// calls Hải Hồ (Geophagus, Satanoperca, Acarichthys heckelii; not Biotodoma or Gymnogeophagus, which no source calls so),
// and the four fish once headed "thài lài".
test("the owner's Hải Hồ and the names that replaced \"thài lài\" stay, each guarded", async () => {
  const dir = fileURLToPath(new URL('../../../content/species', import.meta.url))
  const vi = (id: string) => JSON.parse(readFileSync(join(dir, id, 'vi.json'), 'utf8')) as Translation
  const eartheaters = readdirSync(dir).filter(id => /^(?:geophagus|satanoperca)-/.test(id) || id === 'acarichthys-heckelii')
  expect(eartheaters.length).toBeGreaterThanOrEqual(29)
  for (const id of eartheaters) expect([id, vi(id).name.startsWith('Cá hải hồ '), vi(id).nameFixed]).toEqual([id, true, true])
  for (const id of readdirSync(dir).filter(id => /^(?:biotodoma|gymnogeophagus)-/.test(id))) expect(vi(id).name, id).not.toMatch(/hải hồ/i)
  const four = { 'trichogaster-chuna': 'Cá sặc mật ong', 'trichopsis-vittata': 'Cá bã trầu', 'parosphromenus-phoenicurus': 'Cá liquorice gourami phoenicurus', 'ctenops-nobilis': 'Cá Ctenops nobilis' }
  for (const [id, name] of Object.entries(four)) expect([vi(id).name, vi(id).nameFixed]).toEqual([name, true])
})

// The chief of staff's names of 2026-11-13 (names.ts FISH_NAMES), set by the sweep (nameFish): each page has its name,
// guarded, its old name among its other names unless the row drops it, and the address it had, or the row's own with the
// old one forwarding (with no note when the old name is dropped). No other page has the name, none has an old one in its
// own, and no fish summary or caption keeps an old one (the sweep renames the text; the swapped-name test above holds the
// pages).
const KEPT_ADDRESS: Record<string, string> = {
  'pseudomugil-luminatus': 'ca-cau-vong-neon-do-mat-xanh',
  // Renamed with their addresses kept until the owner says to move them (the chief of staff, 16 Nov 2026).
  'champsochromis-caeruleus': 'ca-tre-malawi',
  'pelvicachromis-kribensis': 'ca-rong-do-kribensis',
  'amphilius-frieli': 'ca-da-tron-suoi-amphilius-frieli',
  'corbicula-fluminea': 'trai-nuoc-ngot-corbicula',
  'aphyosemion-gabunense': 'ca-killi-duoi-dan-lia-gabon-gabon-lyretail',
  'boulengerella-cuvieri': 'ca-cuvieri-boulengerella-cuvieri',
  'myriophyllum-elatinoides': 'cay-rong-duoi-chon-nuoc-myriophyllum-elatinoides',
  // Its row only says its own words; its address waits for the owner's answer on addresses.
  'trichopsis-pumila': 'ca-sac-lun-trichopsis',
  'trichopodus-leerii': 'ca-sac-ngoc-trai',
  'symphysodon-aequifasciatus': 'ca-dia',
  // Their pages had the name and the address before the row, which only carries the name into the other pages (18 Dec 2026).
  'chromobotia-macracanthus': 'ca-heo-he',
  'ambastaia-sidthimunki': 'ca-heo-lun',
  'sewellia-lineolata': 'ca-ty-ba-buom-ho',
  'balantiocheilos-melanopterus': 'ca-hoa-tien',
  'apteronotus-albifrons': 'ca-long-ga',
  'danio-margaritatus': 'ca-thien-ha',
  'tanichthys-albonubes': 'ca-kim-to',
  'nymphaea-zenkeri': 'sen-tiger',
}
test("the chief of staff's fish and plant names stay, each guarded, the old name kept for search or dropped, the address as it was or forwarding", () => {
  const content = fileURLToPath(new URL('../../../content', import.meta.url))
  const pages = ['species', 'plants', 'breeds'].flatMap(kind => readdirSync(join(content, kind)).filter(id => existsSync(join(content, kind, id, 'vi.json')))
    .map(id => ({ page: `${kind}/${id}`, t: JSON.parse(readFileSync(join(content, kind, id, 'vi.json'), 'utf8')) as Translation & { redirectFrom?: { slug: string; name: string }[] } })))
  const old = (was: string) => new RegExp(`(?<!\\p{L})${was.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?!\\p{L})`, 'iu')
  for (const r of FISH_NAMES) {
    const at = `${r.kind ?? 'species'}/${r.id}`
    const t = pages.find(p => p.page === at)!.t
    expect([r.id, t.name, t.nameFixed, t.slug]).toEqual([r.id, r.name, true, r.slug ?? KEPT_ADDRESS[r.id]])
    expect(t.altNames).toEqual(expect.arrayContaining([r.was, ...(r.alts ?? [])].filter(n => n !== r.name && !droppedName(r, n))))
    expect(t.altNames.filter(n => droppedName(r, n)), r.id).toEqual([])
    if (r.slug) expect(t.redirectFrom?.at(-1)?.name, r.id).toBe(droppedName(r, r.was) ? '' : r.was)
    // A row that keeps the page's name only adds other names: nothing is renamed, so the rest holds no name to.
    if (!oldNames(r).length) continue
    const others = pages.filter(p => p.page !== at)
    expect(others.filter(p => [p.t.name, ...p.t.altNames].some(n => n.toLowerCase() === r.name.toLowerCase())).map(p => p.page), r.name).toEqual([])
    // An old name is this one's alone (Astra, 2026-11-13): no other page is called by it, or by a name it begins, but for
    // another species' longer name the row lists, which the text rename leaves whole ("Cá platy variatus").
    const theirs = (n: string) => (r.longer ?? []).some(l => `${n.toLowerCase()} `.startsWith(`${l.toLowerCase()} `))
    for (const { was } of renamings(r)) expect(others.filter(p => [p.t.name, ...p.t.altNames].some(n => old(was).test(n) && !theirs(n))).map(p => p.page), was).toEqual([])
  }
  const files = [...readdirSync(join(content, 'summaries')).map(f => `summaries/${f}`), ...readdirSync(join(content, 'captions')).map(f => `captions/${f}`)]
  // Less the longer names the rows list, which keep their words ("Cá platy variatus (Xiphophorus variatus) dễ nuôi").
  const longer = FISH_NAMES.flatMap(r => r.longer ?? []).map(l => new RegExp(old(l).source, 'giu'))
  const holdsOld = (f: string) => {
    const words = longer.reduce((s, l) => s.replace(l, ''), readFileSync(join(content, f), 'utf8').normalize('NFC'))
    return FISH_NAMES.some(r => renamings(r).some(({ was }) => old(was).test(words)))
  }
  expect(files.filter(holdsOld)).toEqual([])
  // The passages a person found read as they said (names.ts KIND_PASSAGES), on the page and in a fish's summary above its text.
  // A row whose page is gone fails here; a fish may have no summary.
  for (const r of KIND_PASSAGES) {
    const summary = r.page.replace(/^species\/(.*)$/, 'summaries/$1.json')
    for (const f of [`${r.page}/vi.json`, ...(summary !== r.page && existsSync(join(content, summary)) ? [summary] : [])]) {
      expect(readFileSync(join(content, f), 'utf8').normalize('NFC'), f).not.toContain(JSON.stringify(r.was).slice(1, -1))
    }
  }
})

// The naming rule's caption check (the chief of staff, 17 Nov): a caption is also its picture's alt text everywhere on the
// site, so it names its animal as the pages do. No caption, on a fish's, plant's, breed's or guide's photos, their
// albums or a video's stills, keeps a renamed fish's old name (names.ts FISH_NAMES, which the sweep renames); and no
// fish's own photos carry a name a person found is another fish's (alt-names.ts NOT_ITS).
test('no caption keeps a renamed fish\'s old name, and no fish\'s photos carry another fish\'s name', () => {
  const content = fileURLToPath(new URL('../../../content', import.meta.url))
  const old = (was: string) => new RegExp(`(?<!\\p{L})${was.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+')}(?!\\p{L})`, 'iu')
  const longer = FISH_NAMES.flatMap(r => r.longer ?? []).map(l => new RegExp(old(l).source, 'giu'))
  const renamed = FISH_NAMES.flatMap(r => renamings(r).map(({ was }) => ({ was, re: old(was) })))
  type Photo = { caption?: string }
  type Figure = { photo?: Photo; moments?: Photo[] }
  const captionsOf = (f: string) => {
    const e = JSON.parse(readFileSync(f, 'utf8').normalize('NFC')) as { photos?: Photo[]; video?: { figures?: Figure[] } }
    return [...(e.photos ?? []), ...(e.video?.figures ?? []).flatMap(x => [...(x.photo ? [x.photo] : []), ...(x.moments ?? [])])].map(p => p.caption ?? '').filter(Boolean)
  }
  const files = [
    ...readdirSync(join(content, 'gallery')).filter(f => f.endsWith('.json')).map(f => join(content, 'gallery', f)),
    ...['species', 'plants', 'breeds', 'guides'].flatMap(k => readdirSync(join(content, k)).map(id => join(content, k, id, 'entity.json')).filter(f => existsSync(f))),
  ]
  const left: string[] = []
  for (const f of files) for (const c of captionsOf(f)) {
    const words = longer.reduce((s, l) => s.replace(l, ''), c)
    for (const r of renamed) if (r.re.test(words)) left.push(`${f.slice(content.length + 1)}: "${c}" (${r.was})`)
  }
  // Another fish's name on a fish's own photos: its album and its page. Read without the fish's own names, which can hold
  // the other's ("Cá molly vây buồm" holds "Cá molly", "Cá tetra Congo cam" holds "Cá tetra Congo").
  for (const id of readdirSync(join(content, 'species'))) {
    const e = JSON.parse(readFileSync(join(content, 'species', id, 'entity.json'), 'utf8')) as { scientificName: string }
    const off = NOT_ITS[e.scientificName]
    if (!off) continue
    const page = JSON.parse(readFileSync(join(content, 'species', id, 'vi.json'), 'utf8').normalize('NFC')) as { name: string; altNames?: string[] }
    const own = [page.name, ...(page.altNames ?? [])].sort((a, b) => b.length - a.length).map(n => new RegExp(old(n).source, 'giu'))
    for (const f of [join(content, 'gallery', `${id}.json`), join(content, 'species', id, 'entity.json')].filter(x => existsSync(x)))
      for (const c of captionsOf(f)) {
        const words = own.reduce((s, n) => s.replace(n, ' '), c)
        for (const x of off) if (old(x.name).test(words)) left.push(`${f.slice(content.length + 1)}: "${c}" (${x.name})`)
      }
  }
  expect(left).toEqual([])
})

// Two fish pages' photos kept a name their page had dropped (the Writing Lead's count of 17 Nov, 6 of 10,654 captions):
// Abbottina rivularis's "cá gudgeon giả Trung Quốc" and Mystus leucophasis's "cá nheo ngửa châu Á". A caption is also its
// photo's alt text, so they say the page's name.
test('two fish pages\' photos say the name their page has, not the one it dropped', () => {
  const gallery = fileURLToPath(new URL('../../../content/gallery', import.meta.url))
  const captions = (id: string) => (JSON.parse(readFileSync(join(gallery, `${id}.json`), 'utf8')) as { photos: { caption?: string }[] }).photos.map(p => p.caption ?? '')
  expect(captions('abbottina-rivularis').filter(c => /gudgeon giả/iu.test(c))).toEqual([])
  expect(captions('mystus-leucophasis').filter(c => /nheo ngửa/iu.test(c))).toEqual([])
})

// Three plecos' L numbers, settled from the saved sources (the Writing Lead's read, 16 Nov): Glaser and ScotCat give
// Spectracanthicus zuanoni L20 as well as L354; ScotCat calls L165 the true P. gibbiceps and lists L83; and of the two fish
// sold as L200, Glaser's stock list and Seriously Fish give Baryancistrus demantoides "L200a", Hemiancistrus subviridis
// keeping L200. The record is kept as it is (merge.ts), and each head shows its first number.
test('three plecos carry the L numbers their saved sources give, and each head shows the first', () => {
  const content = fileURLToPath(new URL('../../../content/species', import.meta.url))
  const read = (id: string, f: string) => JSON.parse(readFileSync(join(content, id, f), 'utf8')) as { lNumber?: string; name?: string }
  expect(['spectracanthicus-zuanoni', 'pterygoplichthys-gibbiceps', 'baryancistrus-demantoides', 'hemiancistrus-subviridis'].map(id => read(id, 'entity.json').lNumber))
    .toEqual(['L354, L20', 'L165, L83', 'L200a', 'L200'])
  for (const lang of ['vi', 'id', 'th']) expect(read('baryancistrus-demantoides', `${lang}.json`).name, lang).toMatch(/ L200a$/)
})

// Two plant names a person fixed lose the scientific name in brackets and keep their address (the naming plan, 14 Nov);
// and the marimo, an alga, is no moss in Tropica's quick facts in any language, the part fixed so a later read of Tropica
// doesn't bring the line back (Curation's card, 21 Nov).
test('two fixed plant names carry no brackets, and the marimo is called no moss in its quick facts', () => {
  const content = fileURLToPath(new URL('../../../content', import.meta.url))
  const vi = (id: string) => JSON.parse(readFileSync(join(content, 'plants', id, 'vi.json'), 'utf8')) as Translation
  for (const [id, name, slug] of [['anubias-barteri-var-glabra', 'Ráy lá dài', 'ray-la-dai'], ['limnophila-sessiliflora', 'Cây tiểu bảo tháp', 'cay-tieu-bao-thap']] as const)
    expect([vi(id).name, vi(id).nameFixed, vi(id).slug]).toEqual([name, true, slug])
  const dir = join(content, 'plants', 'aegagropila-linnaei')
  const tropica = (JSON.parse(readFileSync(join(dir, 'entity.json'), 'utf8')) as { sections: { key: string; source: string; html: string; fixed?: boolean }[] }).sections
    .find(s => s.key === 'quickFacts' && s.source === 'tropica')!
  expect([tropica.html, tropica.fixed]).toEqual([expect.not.stringMatching(/Type:/), true])
  for (const [lang, word] of [['vi', 'Loại:'], ['id', 'Jenis:'], ['th', 'ประเภท:'], ['ms', 'Jenis:']] as const) {
    const t = JSON.parse(readFileSync(join(dir, `${lang}.json`), 'utf8')) as { sections: Record<string, string> }
    expect(t.sections['quickFacts:tropica'], lang).not.toContain(word)
  }
})

// The owner, 2026-11-07: "fritz slim out is not for Vietnamese. I can effectively treat this with very cheap oxy già."
// And 2026-11-08, on a box stuck over the translated article: "The mention of US med is so irrelevant here." These two
// guides' treatment is written for a keeper in Vietnam: nothing not sold here, in any field of any language's file, and
// nothing explaining its absence. Fritz Slime Out, Tetra AlguMin Plus and AlgoStop depot: no listing on 22 Vietnamese
// shops' own search. Ultralife's only listing is a general pet wholesaler's, not counted as sold.
// The chief of staff, 2026-11-12: a source is never credited with words it did not say. Our lines (the peroxide method
// on Co-op's guide, which never names peroxide; the pharmacy and shop prices and the 40-litre example on Aquarium Breeder's)
// are a labelled note beside each source's body, citing where its dose and prices come from. The two checks below stay as
// strict over every file; only the note's own label, which says whom the note is for, is taken out before them.
const AQUATOME_NOTE = 'Ghi chú của AquaTome cho bạn đọc ở Việt Nam:'
const BLUE_GREEN_ALGAE = {
  'aquariumcoop-blogs-aquarium-blue-green-algae': { cited: ['https://aquariumbreeder.com/blue-green-algae-cyanobacteria-profile-and-how-to-remove/', 'https://www.pharmacity.vn/oxy-gia-vp-3-60ml-loc-10-chai.html'], dose: 'note' },
  'aquariumbreeder-blue-green-algae-cyanobacteria-profile-and-how-to-remove': { cited: ['https://aquariumbreeder.com/blue-green-algae-cyanobacteria-profile-and-how-to-remove/', 'https://www.pharmacity.vn/oxy-gia-vp-3-60ml-loc-10-chai.html'], dose: 'body' },
} as const
test.each(Object.entries(BLUE_GREEN_ALGAE))('blue-green algae: %s names no product not sold in Vietnam, keeps our lines in a labelled note with their sources, and the engine keeps it', async (id, { cited, dose: doseIn }) => {
  const dir = fileURLToPath(new URL(`../../../content/guides/${id}/`, import.meta.url))
  const t = JSON.parse(await readFile(join(dir, 'vi.json'), 'utf8')) as Translation
  const label = `<p><strong>${AQUATOME_NOTE}</strong> `
  expect(t.localNote?.html.startsWith(label)).toBe(true)
  for (const file of await readdir(dir)) {
    const raw = await readFile(join(dir, file), 'utf8')
    // The one label at the head of vi.json's note is taken out, and nothing else: the label anywhere else still fails.
    const text = file === 'vi.json' ? JSON.stringify({ ...t, localNote: { ...t.localNote!, html: t.localNote!.html.slice(label.length) } }) : raw
    expect(text, file).not.toMatch(/fritz|slime\s*out|slime\s*stain|algu\s*min|algo\s*stop|ultra\s*life/iu)
    expect(text, file).not.toMatch(/bài gốc|ở mỹ|ở việt nam|aquatome thêm/iu)
  }
  expect(t.bodyFixed).toBe(true)
  // The dose is for 3% peroxide, the pharmacy's, wherever a strength is named.
  for (const m of `${t.body}${t.localNote!.html}`.matchAll(/(?:oxy già|loại)\s*(\d+(?:[.,]\d+)?)\s*%/giu)) expect(m[0]).toMatch(/\b3\s*%$/u)
  // No writer drops the note or its sources when the source is read again (merge.ts writeGuide).
  expect(t.localNote?.refs.map(r => r.url)).toEqual(expect.arrayContaining([...cited]))
  // Our lines never sit under the source's name again: no pharmacy, no price, no shop, no worked example in its body.
  expect(t.body).not.toMatch(/nhà thuốc|\d[\d.,–]* đồng|shop thủy sinh|bể 40 lít|hướng dẫn trên nhãn|chỉ dùng loại 3%/iu)
  if (doseIn === 'note') expect(t.body).not.toMatch(/oxy già/iu)
  // The dose says what it's for and carries its cautions in the same step, wherever it is, so it can't be read against
  // another guide's 0.4 ml for a whole tank.
  const where = doseIn === 'note' ? t.localNote!.html : t.body!
  const dose = where.match(/<li>[^<]*3 ml cho mỗi 4 lít[^<]*<\/li>/)?.[0]
  expect(dose).toContain('oxy già 3%')
  expect(dose).toContain('liều bơm tại chỗ, không phải liều châm đều cả bể')
  expect(dose).toMatch(/bỏng mang.*tép/)
  expect(dose).toMatch(/tò mò bơi tới chỗ đang bơm/)
  for (const step of t.localNote!.html.match(/<(p|li)>.*?<\/\1>/g) ?? []) {
    if (!/3 ml cho mỗi 4 lít|40 lít/.test(step)) continue
    expect(step).toMatch(/oxy già 3%|loại 3%/)
    expect(step).toContain('liều bơm tại chỗ, không phải liều châm đều cả bể')
    expect(step).toMatch(/bỏng mang/)
    expect(step).toMatch(/tò mò bơi tới chỗ đang bơm/)
  }
})

// The source's own figures (the chief of staff, 2026-11-12): until then the rounding rounded a figure a fish page's English
// gives in metric itself, Seriously Fish's "90 × 38 × 30 cm" to "90 × 40 × 30 cm", and on the Ophthalmotilapia page one
// line gave two lengths. Each cycle's mender puts them back from the English (source-figures.ts), at the chief's pace, and
// the rounding keeps them. These three, the cases the chief named, go first: the steps a cycle runs give today's files
// the source's figures back, and keep them.
const SOURCE_FIGURES = [
  ['vi', 'dianema-longibarbis', 'aquariumSize:seriouslyfish', ['Đáy bể: 90 × 38 cm', 'Một bể 90 × 38 × 30 cm']],
  ['vi', 'ophthalmotilapia-ventralis', 'aquariumSize:seriouslyfish', ['Đáy bể: 135 × 45 cm', '(135 × 45 × 38 cm)']],
  ['vi', 'cichla-monoculus', 'aquariumSize:seriouslyfish', ['305 x 91 x 122 cm']],
  ['id', 'cichla-monoculus', 'quickFacts:seriouslyfish', ['305 x 91 x 122 cm']],
] as const
// The chief of staff's rulings of 15 Nov on the pages the source-figure pass left: a figure the source itself gives in
// metric stays as the source has it (the glass tetra's 60 × 38 cm, 68 litres, which add up, as 60 × 40 × 30 doesn't);
// litres we converted from US gallons are rounded, with "about" (the black ghost's 200, 300, 450 and 700); and the
// decorator crab's breeding line keeps the source's words, our labelled note beside it, and the page is out. Each part
// fixed, so no read of the source, translation or mender changes it, and the English says the same, as a language not yet
// written is translated from it. Whether the crab stays out is the gate's: its hold isn't held here.
test("the chief of staff's rulings on the source figures stay, each part fixed", () => {
  const root = fileURLToPath(new URL('../../../content/species', import.meta.url))
  const read = (id: string, file: string) => JSON.parse(readFileSync(join(root, id, file), 'utf8'))
  const parts = (id: string) => read(id, 'entity.json').sections as { key: string; source: string; html: string; fixed?: boolean }[]
  const fixed = (id: string, key: string, source: string) => parts(id).find(s => s.key === key && s.source === source)?.fixed
  const english = (id: string, key: string, source: string) => parts(id).find(s => s.key === key && s.source === source)!.html
  const tetra = read('moenkhausia-oligolepis', 'vi.json').sections['aquariumSize:seriouslyfish']
  expect(tetra).toContain('Đáy bể 60 × 38 cm. Thể tích khoảng 68 lít.')
  expect(tetra).toContain('Một bể 60 × 38 × 30 cm, tức khoảng 68 lít')
  expect(tetra).not.toMatch(/60 × 40/)
  expect(fixed('moenkhausia-oligolepis', 'aquariumSize', 'seriouslyfish')).toBe(true)
  const about = { vi: 'khoảng', id: 'sekitar', th: 'ประมาณ' } as const
  for (const [lang, word] of Object.entries(about)) {
    const ghost = read('apteronotus-albifrons', `${lang}.json`).sections['aquariumSize:aquariumcoop'] as string
    for (const n of ['200', '300', '450']) expect(ghost, `${lang} ${n}`).toMatch(new RegExp(`${word}\\s*${n}`))
    expect(ghost, lang).toMatch(/700/)
    expect(ghost, lang).not.toMatch(/208|284|454|681/)
  }
  expect(fixed('apteronotus-albifrons', 'aquariumSize', 'aquariumcoop')).toBe(true)
  expect(english('apteronotus-albifrons', 'aquariumSize', 'aquariumcoop')).toMatch(/about 200 litres.*about 300 litres.*about 450 or 700 litres/)
  expect(english('apteronotus-albifrons', 'aquariumSize', 'aquariumcoop')).not.toMatch(/208|284|454|681|gallon/)
  const note = {
    vi: '<p><strong>Ghi chú của AquaTome:</strong> Chỉ tắt sục khí trong lúc gom ấu trùng, rồi bật lại ngay.</p>',
    id: '<p><strong>Catatan AquaTome:</strong> Hentikan aerasi hanya selama mengumpulkan larva, lalu segera nyalakan kembali.</p>',
    th: '<p><strong>หมายเหตุจาก AquaTome:</strong> หยุดให้อากาศเฉพาะระหว่างรวบรวมลูกปูวัยอ่อนเท่านั้น แล้วกลับมาให้อากาศทันที</p>',
  } as const
  for (const [lang, said] of Object.entries(note)) {
    const t = read('camposcia-retusa', `${lang}.json`) as Translation
    expect(t.sections!['reproduction:aquatome'], lang).toBe(said)
    expect(t.sections!['reproduction:aquariumbreeder'], lang).toMatch(/26[.,]7–28[.,]9/)
  }
  expect(english('camposcia-retusa', 'reproduction', 'aquatome')).toBe("<p><strong>AquaTome's note:</strong> Turn the aeration off only while gathering the larvae, then back on straight away.</p>")
  const breeding = parts('camposcia-retusa').map(s => `${s.key}:${s.source}`)
  expect(breeding.indexOf('reproduction:aquatome')).toBe(breeding.indexOf('reproduction:aquariumbreeder') + 1)
  expect(fixed('camposcia-retusa', 'reproduction', 'aquatome')).toBe(true)
  expect(fixed('camposcia-retusa', 'reproduction', 'aquariumbreeder')).toBe(true)
  // The engine's figure steps find nothing to change in any of them: the mender (which doesn't read `fixed`) and the rounding.
  const ruled = [['moenkhausia-oligolepis', 'aquariumSize:seriouslyfish', ['vi']], ['apteronotus-albifrons', 'aquariumSize:aquariumcoop', ['vi', 'id', 'th']],
    ['camposcia-retusa', 'reproduction:aquariumbreeder', ['vi', 'id', 'th']]] as const
  for (const [id, part, langs] of ruled) {
    const en = englishOf(read(id, 'entity.json').sections)
    for (const lang of langs) {
      const text = (read(id, `${lang}.json`) as Translation).sections![part]!
      const m = mendPart(text, en.sections[part]!, lang)
      expect(m && 'text' in m ? m.text : text, `${lang} ${id} mender`).toBe(text)
      expect(roundPage({ sections: { [part]: text } }, lang, en).sections![part], `${lang} ${id} rounding`).toBe(text)
    }
  }
})

test.each(SOURCE_FIGURES)("the source's own figures: %s %s keeps the English's tank", async (lang, id, part, want) => {
  const dir = fileURLToPath(new URL(`../../../content/species/${id}/`, import.meta.url))
  const en = englishOf(JSON.parse(await readFile(join(dir, 'entity.json'), 'utf8')).sections)
  const text = (JSON.parse(await readFile(join(dir, `${lang}.json`), 'utf8')) as Translation).sections![part]!
  // Today's file, and the same file once a cycle's mender has put the figures back. The mender has nothing left to do
  // on the second (undefined), and a rewrite cycle failed its tests there (2026-11-12): the check read undefined's 'why'.
  const first = mendPart(text, en.sections[part]!, lang)
  for (const t of [text, first && 'text' in first ? first.text : text]) {
    const m = mendPart(t, en.sections[part]!, lang)
    expect(m ?? {}).not.toHaveProperty('why')
    const kept = roundPage({ sections: { [part]: m ? (m as { text: string }).text : t } }, lang, en).sections![part]!
    for (const w of want) expect(kept).toContain(w)
  }
})

// Praziquantel mixed into food, in all four languages, by the fish's weight (University of Florida; a trial on grass carp doses
// the same way). The guide had "35–125 mg/kg", which doesn't say a kilo of what, and a koi seller's own mix, per kilo of food,
// that no second source backs (2026-11-10).
test('the gill fluke guide gives praziquantel in food by the fish\'s weight, and the engine keeps it', async () => {
  const dir = fileURLToPath(new URL('../../../content/guides/aquatome-ca-bi-san-mang-gill-flukes-dau-hieu-cach-chua-va-phong/', import.meta.url))
  for (const lang of ['vi', 'id', 'th', 'ms']) {
    const t = JSON.parse(await readFile(join(dir, `${lang}.json`), 'utf8')) as Translation
    expect(t.bodyFixed, lang).toBe(true)
    expect(t.body, lang).not.toMatch(/35–125|50–75 (?:mg|มก)/u)
    expect(t.body, lang).toMatch(/<td>40 (?:mg|มก)/u)
    expect(t.body, `${lang}: Florida's warning beside its food dose`).toMatch(/nghiên cứu|diteliti|dikaji|วิจัย/u)
  }
})

// The chief of staff, 17 Nov 2026: a US seller's three quarantine medicines (sold there, with their doses per 10 US gallons)
// came off the site with the video guide built on them. The general guide had the same protocol in every language, and its
// Thai page printed the writer's source numbers ("(แหล่งที่ 0)"). Its saved facts no longer name the medicines, and the copy
// writer doesn't save a copy that prints source numbers (topics.ts sourceNumbers), so no rewrite brings either back.
test('the quarantine guide names no US seller\'s medicine in any language, nor its saved facts, and Thai prints no source number', async () => {
  const id = 'aquatome-cach-ly-ca-moi-mua-be-cach-ly-va-quy-trinh'
  const dir = fileURLToPath(new URL(`../../../content/guides/${id}/`, import.meta.url))
  const brands = /Maracyn|ParaCleanse|Ich-X|PraziPro|ParaGuard|quarantine trio|bộ ba thuốc/iu
  // The protocol unnamed too (Codex's read of #1588: Malay gave it as "a combination of" three medicines): its seven
  // days without food, in each language's words on main before, and Malay's combination.
  const protocol = /7 ngày[^.]*không cho ăn|7 hari tanpa (?:diberi pakan|memberi makan)|7 วันโดยไม่ให้อาหาร|gabungan ubat antibakteria/u
  for (const lang of ['vi', 'id', 'th', 'ms']) {
    const t = JSON.parse(await readFile(join(dir, `${lang}.json`), 'utf8')) as Translation
    expect(JSON.stringify([t.body, t.summary, t.faq]), lang).not.toMatch(brands)
    expect(JSON.stringify([t.body, t.summary, t.faq]), lang).not.toMatch(protocol)
  }
  expect((JSON.parse(await readFile(join(dir, 'vi.json'), 'utf8')) as Translation).bodyFixed).toBe(true)
  expect((JSON.parse(await readFile(join(dir, 'th.json'), 'utf8')) as Translation).body).not.toMatch(/แหล่งที่\s*\d/u)
  const facts = await readFile(fileURLToPath(new URL(`../../../engine-state/topics/${id}.json`, import.meta.url)), 'utf8')
  expect(facts).not.toMatch(brands)
})

// University of Florida's angelfish paper: "50mg/kg body weight for five consecutive days". A dose per kilo says a kilo of what.
test('the hexamita guide says the food dose is per kilo of the fish, in every language', async () => {
  const dir = fileURLToPath(new URL('../../../content/guides/aquatome-ca-di-phan-trang-benh-trung-roi-hexamita-ca-dia-nguyen-nhan-cach-chua/', import.meta.url))
  for (const lang of ['vi', 'id', 'th', 'ms']) {
    const t = JSON.parse(await readFile(join(dir, `${lang}.json`), 'utf8')) as Translation
    expect(t.body, lang).toMatch(/50 (?:mg|มก\.)(?:\/(?:kg|กก\.) | cho mỗi kg )(?:berat|น้ำหนัก|trọng lượng)/u)
    expect(t.body, lang).not.toMatch(/50 (?:mg|มก\.)\/(?:kg|กก\.)(?! (?:berat|น้ำหนัก))/u)
  }
})

// A fish's summary states its card's figures, as the card is now: the sweep sends back any that doesn't (cardProblems).
// On 2026-11-07, 54 of 505 approved summaries didn't (size 27 figures, temperature 23, pH 18, hardness 10, difficulty 10,
// minimum tank 5): checked once when written, against a card that changed after (Cá neon vua: 23–27 °C, card 23–29 °C).
test('no approved summary states a figure its card doesn\'t show', async () => {
  const root = fileURLToPath(new URL('../../../content', import.meta.url))
  const cards = new Map((await loadAll({ root, lang: 'vi', publicBuild: true })).species.map(s => [s.id, cardOf(s)]))
  const left = (await readSummaries(root)).filter(s => s.review === 'approved' && cards.has(s.id)).flatMap(s => cardProblems(s, cards.get(s.id)!).map(p => `${s.id}: ${p}`))
  expect(left, 'run pnpm engine sweep').toEqual([])
}, slow(300_000)) // the real content loaded once: about 60 s on a loaded machine

// Every place, not the one a reader complained of: the sweep puts a generic word in Vietnamese each cycle, and the
// place-names step gives the name readers use (place-names.ts). 147 of 816 places on 2026-11-08, before them.
test('no Vietnamese place name keeps River, Island, Lake, Basin, Province, Mountains, Peninsula or Rio in another language', () => {
  const dir = fileURLToPath(new URL('../../../content/places', import.meta.url))
  const names = readdirSync(dir).map(id => (JSON.parse(readFileSync(`${dir}/${id}/vi.json`, 'utf8')) as { name: string }).name)
  expect(names.filter(n => ENGLISH_PLACE_WORD.test(n))).toEqual([])
})

// "dãy Cardamon range": the sweep keeps the Vietnamese kind word alone (the chief of staff, 14 Nov 2026).
test('no Vietnamese place name says its kind in Vietnamese and again in English', () => {
  const dir = fileURLToPath(new URL('../../../content/places', import.meta.url))
  const names = readdirSync(dir).map(id => (JSON.parse(readFileSync(`${dir}/${id}/vi.json`, 'utf8')) as { name: string }).name)
  expect(names.filter(n => kindTwice(n))).toEqual([])
})

// Alone, these read as a province or as nothing: "Bắc Giang" on a Chinese fish, "Mã" on a Vietnamese one.
test('no river a Vietnamese reader knows by name goes without its "sông"', () => {
  const dir = fileURLToPath(new URL('../../../content/places', import.meta.url))
  const names = readdirSync(dir).map(id => (JSON.parse(readFileSync(`${dir}/${id}/vi.json`, 'utf8')) as { name: string }).name)
  const known = ['Bắc Giang', 'Đông Giang', 'Tây Giang', 'Châu Giang', 'Mân Giang', 'Tùng Hoa', 'Nin', 'Dương Tử', 'Mê Kông', 'Sê Kông', 'Hoàng Hà', 'Lam', 'Mã', 'Vệ', 'Thu Bồn', 'Trà Khúc', 'Bến Hải']
  expect(names.filter(n => known.includes(n))).toEqual([])
})

// Settled from the fungus guide's source (Practical Fishkeeping, "Dealing with fish egg 'fungus'"): 1 ml per about 3.5
// litres is for 35% hydrogen peroxide. A reader here buys oxy già at the pharmacy, where it is 3% (market.ts), so a 35%
// dose that doesn't say so reads as a dose for that bottle, at about a twelfth of the strength.
test('a Vietnamese page that doses 35% oxy già says it isn\'t the pharmacy\'s 3%', async () => {
  const pages = await loadPages(fileURLToPath(new URL('../../../content', import.meta.url)), ['vi'])
  const strong = /(?:oxy già|hydrogen peroxide|H2O2)[^.!?]{0,40}35\s*%|35\s*%[^.!?]{0,40}(?:oxy già|hydrogen peroxide|H2O2)/i
  const told = /không phải[^.!?]{0,40}3\s*%[^.!?]{0,40}nhà thuốc/i
  const text = (p: (typeof pages)[number]) => [...p.fields.map(f => f.html), ...p.lines.map(l => l.text)].join(' ').replace(/<[^>]+>/g, ' ')
  expect(pages.filter(p => strong.test(text(p)) && !told.test(text(p))).map(p => p.path)).toEqual([])
}, slow(300_000))

// Two independent sources agreed against Seriously Fish on an adult size, far apart (Glaser, and FishBase from the checklist
// of South American fishes): the figure they agree on is the page's, on the card and in the text, whatever a re-read writes.
// Size and tank travel together: no source gives a tank for the larger fish, so the page shows none and says so.
const shownText = (fish: { sections: { key: string; source: string }[]; t: Translation }) => fish.sections.map(s => fish.t.sections[`${s.key}:${s.source}`] ?? '').join(' ')
test('a size two independent sources overrule is gone from the card and the text, and so is the tank set for the smaller fish', async () => {
  const root = fileURLToPath(new URL('../../../content', import.meta.url))
  const { species } = await loadAll({ root, lang: 'vi', publicBuild: true })
  for (const [id, size, old] of [['myloplus-schomburgkii', 45, /\(SL\)\s*:?\s*12 cm|120 × 40/], ['moenkhausia-oligolepis', 12, /\(SL\)\s*:?\s*5 cm|60 × 40|45 × 25/]] as const) {
    const fish = species.find(x => x.id === id)!
    expect(resolveDataCard(fish.dataCard.sizeCm!, 'sizeCm')?.value, id).toBe(size)
    expect(fish.dataCard.tankCm, id).toBeUndefined()
    expect(shownText(fish), id).not.toMatch(old)
    expect(shownText(fish), id).toContain(`không ghi kích thước bể cho cá dài tới ${size} cm`)
  }
}, slow(120_000))

// Seriously Fish's keeping range for it contradicts the wild reading on its own page; BW Aquatics sides with the reading.
test('a hardness against its source\'s own measured reading gives way to the source that sides with the reading, in every language', async () => {
  const root = fileURLToPath(new URL('../../../content', import.meta.url))
  for (const lang of ['vi', 'id', 'th'] as const) {
    const fish = (await loadAll({ root, lang, publicBuild: true })).species.find(x => x.id === 'pseudomugil-furcatus')!
    expect(resolveDataCard(fish.dataCard.gh!, 'gh'), lang).toMatchObject({ value: { min: 4, max: 12 }, sources: ['bwaquatics'] })
    expect(shownText(fish), lang).not.toMatch(/15\s*[–-]\s*30/)
  }
}, slow(240_000))

// A shop search carries the words a page's text uses: the sweep writes them the readers' way (sanitize.ts viSearchWords),
// so one the writers' rules would change can't sit where the wording rule doesn't look (the reader of #1135, 2026-11-12).
test('no shop search has words the text writes another way', () => {
  const root = fileURLToPath(new URL('../../../content', import.meta.url))
  const slips: string[] = []
  for (const kind of ['species', 'plants']) for (const id of readdirSync(join(root, kind))) {
    let e: { productSlots?: { keywords: string[] }[] }
    try { e = JSON.parse(readFileSync(join(root, kind, id, 'entity.json'), 'utf8')) } catch { continue }
    for (const row of e.productSlots ?? []) for (const k of row.keywords) if (wordingSlips(k).length) slips.push(`${kind}/${id}: ${k}`)
  }
  expect(slips).toEqual([])
})

// The owner's report of 10 Nov: the Altum page said a hard, neutral tank is enough and that soft water is a must, under one
// heading. Where the sources can't both be true, the page shows the one that speaks for that heading (Seriously Fish for
// water, the owner's rule of 2026-11-06), whatever a later read of a source writes back into the page's file.
// The owner's report of 10 Nov: the chat rightly said the Altum page disagreed with itself about water. One block now, our
// figures first, the other source's reported in one sentence, and three editors at 9 (docs/review/editors.md).
test('the Altum page speaks with one voice about water, its own figures first', async () => {
  const root = fileURLToPath(new URL('../../../content', import.meta.url))
  const fish = (await loadAll({ root, lang: 'vi', publicBuild: true })).species.find(s => s.id === 'pterophyllum-altum')!
  expect(fish.sections.filter(s => s.key === 'waterConditions').map(s => s.source)).toEqual(['aquatome'])
  const water = fish.t.sections['waterConditions:aquatome']!
  expect(water.indexOf('4,8 đến 6,2')).toBeGreaterThan(-1)
  expect(water.indexOf('4,8 đến 6,2')).toBeLessThan(water.indexOf('Có tài liệu khác lại ghi là'))
}, slow(120_000))

test('a heading whose sources could not both be true speaks with one voice', async () => {
  const root = fileURLToPath(new URL('../../../content', import.meta.url))
  const voices = JSON.parse(readFileSync(join(root, 'one-voice.json'), 'utf8')) as Record<string, Record<string, string | false>>
  expect(Object.keys(voices)).toContain('pterophyllum-altum')
  const { species } = await loadAll({ root, lang: 'vi', publicBuild: true })
  const heard = (id: string, key: string) => species.find(s => s.id === id)?.sections.filter(x => x.key === key).map(x => x.source)
  for (const [id, keep] of Object.entries(voices)) for (const [key, source] of Object.entries(keep)) expect(heard(id, key), `${id} ${key}`).toEqual(source === false ? [] : [source])
}, slow(120_000))

// The chief of staff, 15 Nov 2026: Seriously Fish gives the African snakehead, a 40 cm predator, a 38 × 38 cm base and 55
// litres. Neither that figure nor the page's rounding of it is fit to read, so no source speaks under its tank heading
// (one-voice.json), and its quick facts lose their tank line, fixed so no read or translation brings it back. It stays so
// until a second source we may use gives a size that fits the fish. Its buy list's tank search, written with the page,
// said 55 litres too: it goes, and the sweep writes a tank search only from a tank the card shows. Held as the rule, so a
// fitting tank from a second source (the card shows it, the sweep writes its search) passes, and a too-small one doesn't.
test('the African snakehead shows no tank size, in any language, and the engine keeps it so', async () => {
  const root = fileURLToPath(new URL('../../../content', import.meta.url))
  const dir = join(root, 'species/parachanna-obscura')
  const facts = (JSON.parse(readFileSync(join(dir, 'entity.json'), 'utf8')) as { sections: { key: string; html: string; fixed?: boolean }[] }).sections.find(s => s.key === 'quickFacts')!
  expect(facts.fixed).toBe(true)
  const tank = /38\s*[×x]\s*38|40\s*[×x]\s*40|55\s*(?:lít|liter|litre|ลิตร)|aquarium size|kích thước bể|ukuran akuarium|ขนาดตู้|saiz akuarium/iu
  expect(facts.html).not.toMatch(tank)
  for (const lang of LANGS) {
    if (!existsSync(join(dir, `${lang}.json`))) continue
    const fish = (await loadAll({ root, lang, publicBuild: true })).species.find(s => s.id === 'parachanna-obscura')!
    expect(fish.sections.filter(s => s.key === 'aquariumSize'), lang).toEqual([])
    // Nor its text, which the gate's checks and the summary's writer read.
    expect(Object.keys(fish.t.sections).filter(k => k.startsWith('aquariumSize:')), lang).toEqual([])
    expect(Object.values(fish.t.sections).join(' '), lang).not.toMatch(tank)
    const shown = resolveDataCard(fish.dataCard.tankCm ?? [], 'tankCm')?.value
    const size = resolveDataCard(fish.dataCard.sizeCm ?? [], 'sizeCm')?.value
    if (typeof shown === 'number') expect(shown, `${lang}: a tank the card shows is at least twice the fish`).toBeGreaterThanOrEqual(2 * Number(size))
    if (lang !== 'vi') continue
    // The buy list is Vietnamese only.
    const slots = (JSON.parse(readFileSync(join(dir, 'entity.json'), 'utf8')) as { productSlots: { category: string; keywords: string[] }[] }).productSlots
    const tanks = slots.find(x => x.category === 'be-ca')?.keywords ?? []
    if (typeof shown === 'number') for (const k of tanks) expect(tankKeywordFits(k, shown), k).toBe(true)
    else expect(tanks).toEqual(['bể cá lớn nuôi cá săn mồi'])
  }
  const summary = JSON.parse(readFileSync(join(root, 'summaries/parachanna-obscura.json'), 'utf8')) as { summary: string; mistakes: string[] }
  expect([summary.summary, ...summary.mistakes].join(' ')).not.toMatch(/lít|\d\s*[×x]\s*\d/u)
}, slow(120_000))

// The neon tetra's blue stripe: The Spruce Pets said it starts at the tip of the nose, photos start it at the eye, and no
// other source says where it starts (2026-11-11). The page keeps what the sources agree on: it runs to the adipose fin.
test('the neon tetra\'s stripe has no starting point no source agrees on, in any language, and the engine keeps it so', async () => {
  const root = fileURLToPath(new URL('../../../content', import.meta.url))
  const notes = (JSON.parse(readFileSync(join(root, 'species/paracheirodon-innesi/entity.json'), 'utf8')) as { sections: { key: string; source: string; html: string; fixed?: boolean }[] })
    .sections.find(s => s.key === 'notes' && s.source === 'sprucepets')!
  expect(notes.fixed).toBe(true)
  expect(notes.html).not.toMatch(/tip of the nose/)
  expect(notes.html).toMatch(/blue stripe that runs along the body to the adipose fin/)
  const nose = { vi: /chóp mõm đến vây mỡ/, id: /ujung moncong hingga/, th: /ปลายจมูกถึงครีบไขมัน/, ms: /hujung muncung hingga/ }
  for (const [lang, said] of Object.entries(nose)) {
    const t = JSON.parse(readFileSync(join(root, `species/paracheirodon-innesi/${lang}.json`), 'utf8')) as { sections: Record<string, string> }
    expect(t.sections['notes:sprucepets'], lang).not.toMatch(said)
  }
})

// The chief of staff, 2026-11-11: a card's school size is Seriously Fish's where it gives one (traits.ts sfSchool), as the
// card's other figures are. The cardinal tetra's card said 6 from another source, where Seriously Fish says 8-10.
test("every card's school size is Seriously Fish's where it gives one, never below another source's on the page; the cardinal tetra's is 8", async () => {
  const root = fileURLToPath(new URL('../../../content', import.meta.url))
  const sources = JSON.parse(readFileSync(join(root, 'sources.json'), 'utf8')) as Record<string, Parameters<typeof mayPublish>[0]>
  const wrong: string[] = []
  for (const t of await readTraits(root)) {
    const e = JSON.parse(readFileSync(join(root, 'species', t.id, 'entity.json'), 'utf8')) as { sections: { key: string; source: string; html: string }[] }
    const n = cardSchool(e.sections, s => mayPublish(sources[s], 'text'))
    if (n !== null && n !== t.schoolMin) wrong.push(`${t.id}: ${t.schoolMin} (should be ${n})`)
  }
  expect(wrong).toEqual([])
  expect((await readTraits(root)).find(t => t.id === 'paracheirodon-axelrodi')?.schoolMin).toBe(8)
})

// The owner, 2026-11-11, on the app's list of guides: "Duplicated". No two guides in a language share a title, and none is
// only a name (content-rules.ts guide-title), in every language. The pages here had one on 11 Nov: 2Hr Aquarist's 27 tank
// pages, titled with the aquascaper's name, and two videos with one title: all 29 titled by hand (nameFixed). A new one
// the sweep doesn't title (guide-titles.ts, ten a run) fails here.
test('no two guides in a language share a title, and none is only a name', async () => {
  const guides = (await loadPages(fileURLToPath(new URL('../../../content', import.meta.url)))).filter(p => p.kind === 'guides')
  const { findings, errors } = checkPages(guides, RULES.filter(r => r.id === 'guide-title'))
  expect(errors).toEqual([])
  expect(findings.map(f => `${f.page.lang}/${f.page.id}: ${f.detail}`)).toEqual([])
}, slow(300_000))

// The chief of staff, 18 Dec 2026: no guide of ours has a reader work on mains power, or open a mains device. Ten did, and were
// cut by hand. The gate holds a new one (fit.ts, `mains`) and puts a live one's old text back, so only a hand edit is red here.
test('no guide on the site has a step on mains power, in any language', async () => {
  const content = fileURLToPath(new URL('../../../content', import.meta.url))
  const pages = (await loadPages(content, LANGS)).filter(p => p.kind === 'guides')
  const held = (p: { id: string; lang: string }) => !!(JSON.parse(readFileSync(join(content, 'guides', p.id, `${p.lang}.json`), 'utf8')) as { held?: unknown }).held
  // A guide held off the site may have one, but for those mended by hand on 19 Dec, whose own words must not be taken for a step.
  const mended = new Set([
    'M9PjxgM38FM', 'mccSmIuItEY', 'HlXrfMjRcQI', 'L8tiOsI7dyk', 'MCLyq24fzNM', '8qCMy4BnnDI', 'a_eNAJHUHpw', '37GntJo93ec', 'Pc-uoB80jyk',
    'WGrLKaTbst4', 'XfF2QNpEFPE', 'cfBKt5dc_IQ', 'tWu-EMSl6vU', 'mB3je2t-Bo8', '3OYP0CMIcf0', 'C1nL0JhS3oo', 'N3uNPHmKkjc', 'NnedKiWs71U',
    'PGgJNhjbXNg', 'UUEH_Ewta2U', 'UkkP80wMn_s', 'ahKKqSGy0Mw', 'eVTVg6NeTjM', 'lM3-zxjaako', 'nhYS0j1dtbM', 'fXiFGMTtUyk',
  ].map(id => `youtube-${id}`))
  const open = pages.filter(p => !held(p) || mended.has(p.id))
  for (const lang of LANGS) expect(open.some(p => p.lang === lang), lang).toBe(true)
  // How to clean a filter and its impeller is the maker's manual's, and stays on the site.
  for (const lang of ['vi', 'id', 'th']) expect(open.some(p => p.lang === lang && p.id === 'aquatome-ve-sinh-loc-be-ca-dung-cach-de-khong-mat-vi-sinh'), lang).toBe(true)
  expect(open.flatMap(p => fitText(p).parts.flatMap(x => mainsSteps(x.text, p.lang)).map(s => `${p.lang}/${p.kind}/${p.id}: ${s}`))).toEqual([])
}, slow(300_000))

// Curation & Media, 2026-11-15: "Một loài cá rô phi lùn hoàn toàn mới" for "A brand-new dwarf cichlid". "Cá rô phi" is a
// tilapia, and a guide's title heads it, picks its picture and made its address. A guide whose English is kept here
// (sources/) says "rô phi" in its title only where that English names a tilapia; a video's transcript isn't kept here, and
// isn't judged. The two that did on 15 Nov were titled by hand (nameFixed), their old address forwarding with no note, so
// the tilapia's words aren't searched for.
const CICHLID_TITLES: Record<string, { name: string; was: string }> = {
  'glaser-en-25-perchlike-fishes-25d-perchlike-fishes-4-south-american-dwarf-cichlids-a-brandnew-dwarf-cichlid-apistogramma-sp-cristal-en':
    { name: 'Một loài cá cichlid lùn hoàn toàn mới: Apistogramma sp. Cristal', was: 'mot-loai-ca-ro-phi-lun-hoan-toan-moi-apistogramma-sp-cristal' },
  'seriouslyfish-articles-major-changes-in-new-world-cichlid-taxonomy':
    { name: 'Những thay đổi lớn trong phân loại cá cichlid Tân Thế Giới', was: 'nhung-thay-doi-lon-trong-phan-loai-ca-ro-phi-tan-the-gioi' },
}
test('no guide calls a cichlid a tilapia in its title', () => {
  const root = fileURLToPath(new URL('../../../', import.meta.url))
  const dir = join(root, 'content/guides')
  const wrong = readdirSync(dir).filter(id => existsSync(join(dir, id, 'vi.json'))).flatMap(id => {
    const e = JSON.parse(readFileSync(join(dir, id, 'entity.json'), 'utf8')) as { source: string; sourceUrl: string }
    const en = join(root, 'sources', e.source, `${snapshotName(e.sourceUrl)}.md`)
    const t = JSON.parse(readFileSync(join(dir, id, 'vi.json'), 'utf8')) as Translation
    return existsSync(en) && tilapiaUnnamed(t.name, readFileSync(en, 'utf8')) ? [`${id}: ${t.name}`] : []
  })
  expect(wrong).toEqual([])
  for (const [id, r] of Object.entries(CICHLID_TITLES)) {
    const t = JSON.parse(readFileSync(join(dir, id, 'vi.json'), 'utf8')) as Translation & { redirectFrom?: { slug: string; name: string }[] }
    expect([t.name, t.nameFixed, t.altNames.filter(n => /rô phi/i.test(n)), t.redirectFrom], id).toEqual([r.name, true, [], [{ slug: r.was, name: '' }]])
    expect(t.slug, id).not.toMatch(/ro-phi/)
  }
})

// The chief of staff, 14 Nov 2026: the gallery posts of other people's tanks (66 on 14 Nov) and the 13 Nov sheet's
// seller-site notices go off for good, every address forwarding (@aq/schema retired.ts). Each named one is a guide the
// content has, and each forwards to a page it has: a typo would leave a guide up, or forward to nothing.
// The seller-site notices (the chief of staff, 14 Nov 2026): the lasting fact in each goes to its fish's page under the
// dealer's name and the notice's address, in the notice's own sentences, cut and never added to (the Writing Lead's rule
// for a part fixed by hand), and fixed, so no read of the source or rewrite takes it again. The notice then goes off.
// [fish, part, the notice's address, its stored English in sources/glaser/]
const FOLDS: [string, string, string, string][] = [
  ['corydoras-adolfoi', 'notes', 'https://www.aquariumglaser.de/en/10-catfishes/10a-catfishes-corydoras-co/corydoras_eques_c_sp_aff_armatus_and_corydoras_duplicareus_en/', 'en-10-catfishes-10a-catfishes-corydoras-co-corydoras-eques-c-sp-aff-armatus-and-corydoras-duplicareus-en.md'],
  ['corydoras-duplicareus', 'notes', 'https://www.aquariumglaser.de/en/10-catfishes/10a-catfishes-corydoras-co/corydoras_eques_c_sp_aff_armatus_and_corydoras_duplicareus_en/', 'en-10-catfishes-10a-catfishes-corydoras-co-corydoras-eques-c-sp-aff-armatus-and-corydoras-duplicareus-en.md'],
  ['scleropages-leichardti', 'reproduction', 'https://www.aquariumglaser.de/en/03-bony-tongues/scleropages_jardinii_and_s_leichardti_en/', 'en-03-bony-tongues-scleropages-jardinii-and-s-leichardti-en.md'],
  ['scleropages-leichardti', 'behaviour', 'https://www.aquariumglaser.de/en/03-bony-tongues/scleropages_jardinii_and_s_leichardti_en/', 'en-03-bony-tongues-scleropages-jardinii-and-s-leichardti-en.md'],
  ['gasteropelecus-maculatus', 'notes', 'https://www.aquariumglaser.de/en/09-characoids-tetra-relationship/thoracocharax-stellatus-gasteropelecus-maculatus-jumbo-carnegiella-myersi-carnegiella-strigata-2/', 'en-09-characoids-tetra-relationship-thoracocharax-stellatus-gasteropelecus-maculatus-jumbo-carnegiella-myersi-carnegiella-strigata-2.md'],
  ['limia-perugiae', 'behaviour', 'https://www.aquariumglaser.de/en/18-toothcarps-killis-and-livebearers/limia_special_en/', 'en-18-toothcarps-killis-and-livebearers-limia-special-en.md'],
  ['limia-melanogaster', 'behaviour', 'https://www.aquariumglaser.de/en/18-toothcarps-killis-and-livebearers/limia_special_en/', 'en-18-toothcarps-killis-and-livebearers-limia-special-en.md'],
  ['limia-nigrofasciata', 'behaviour', 'https://www.aquariumglaser.de/en/18-toothcarps-killis-and-livebearers/limia_special_en/', 'en-18-toothcarps-killis-and-livebearers-limia-special-en.md'],
  ['limia-nigrofasciata', 'notes', 'https://www.aquariumglaser.de/en/18-toothcarps-killis-and-livebearers/limia_special_en/', 'en-18-toothcarps-killis-and-livebearers-limia-special-en.md'],
  ['hyphessobrycon-pyrrhonotus', 'notes', 'https://www.aquariumglaser.de/en/fisharchive/hyphessobrycon-pyrrhonotus-juvenile/', 'en-fisharchive-hyphessobrycon-pyrrhonotus-juvenile.md'],
  ['cichla-ocellaris', 'notes', 'https://www.aquariumglaser.de/en/general/cichla-ocellaris-x-melaniae-hybrid-2/', 'en-general-cichla-ocellaris-x-melaniae-hybrid-2.md'],
  ['protopterus-dolloi', 'behaviour', 'https://www.aquariumglaser.de/en/29-lungfishes/lungfishes-from-the-congo/', 'en-29-lungfishes-lungfishes-from-the-congo.md'],
  ['protopterus-annectens', 'behaviour', 'https://www.aquariumglaser.de/en/29-lungfishes/lungfishes-from-the-congo/', 'en-29-lungfishes-lungfishes-from-the-congo.md'],
  ['corydoras-robustus', 'dimorphism', 'https://www.aquariumglaser.de/en/10-catfishes/10a-catfishes-corydoras-co/show_corydoras_arrived__en/', 'en-10-catfishes-10a-catfishes-corydoras-co-show-corydoras-arrived-en.md'],
  ['distichodus-sexfasciatus', 'notes', 'https://www.aquariumglaser.de/en/32-all-the-rest/congo_importation_arrived__en/', 'en-32-all-the-rest-congo-importation-arrived-en.md'],
  ['pelvicachromis-rubrolabiatus', 'dimorphism', 'https://www.aquariumglaser.de/en/32-all-the-rest/finally_an_import_from_guinea__en/', 'en-32-all-the-rest-finally-an-import-from-guinea-en.md'],
  ['thoracocharax-stellatus', 'notes', 'https://www.aquariumglaser.de/en/09-characoids-tetra-relationship/thoracocharax-stellatus-gasteropelecus-maculatus-jumbo-carnegiella-myersi-carnegiella-strigata-2/', 'en-09-characoids-tetra-relationship-thoracocharax-stellatus-gasteropelecus-maculatus-jumbo-carnegiella-myersi-carnegiella-strigata-2.md'],
  ['carnegiella-myersi', 'dimorphism', 'https://www.aquariumglaser.de/en/09-characoids-tetra-relationship/thoracocharax-stellatus-gasteropelecus-maculatus-jumbo-carnegiella-myersi-carnegiella-strigata-2/', 'en-09-characoids-tetra-relationship-thoracocharax-stellatus-gasteropelecus-maculatus-jumbo-carnegiella-myersi-carnegiella-strigata-2.md'],
  ['acanthicus-adonis', 'notes', 'https://www.aquariumglaser.de/en/10-catfishes/10b-catfishes-suckermouths-plecos-and-l-numbers/huge_acanthicus_adonis_arrived__en/', 'en-10-catfishes-10b-catfishes-suckermouths-plecos-and-l-numbers-huge-acanthicus-adonis-arrived-en.md'],
]
// Another fish's source page, filed under a fish (the owner's row on water figures that contradict each other, 10 Nov;
// the chief of staff, 17 Nov): BW Aquatics' four "Betta antuta" sale pages on Betta antoni, a fish of another group, and
// Glaser's page for Hemichromis cf. cristatus 'Benue' on the jewel cichlid. Their parts, card figures, photos and range
// quotes are off the page in every language, with what was read off them (a "predator" mark and a "big mouth" on a shy
// 5 cm betta), and each is in the engine's list of source pages kept off a species page (engine-state/_variety-pages.json):
// the engine never files it under a fish again, and the sweep takes it off if it is.
// Four more pages had it worse (found 18 Dec): a source's page on a look-alike ("cf.", "sp.") had replaced that same
// source's own page on the fish, which came back word for word from this repository's history (`back`). And two showed a
// look-alike beside their own fish: Herichthys carpintis on the Texas cichlid, the catfish C142 on Corydoras kanei.
// Only these pages are refused: a page of the same shop's that is about the fish is welcome.
// `urls`: the other fish's pages. `places`: what only those gave (the origin pages that no longer list the fish), while
// the page has no source but `own`. `back`: the source's own page on the fish is on it again. `name`: the other fish's
// name, which the Vietnamese page had taken.
const BW = 'https://bwaquatics.com/products/', GL = 'https://www.aquariumglaser.de/en/', SF = 'https://www.seriouslyfish.com/species/'
const WRONG_FISH: { fish: string; source: string; urls: string[]; places?: string[]; own?: string[]; back?: true; name?: string }[] = [
  { fish: 'betta-antoni', source: 'bwaquatics', urls: [`${BW}betta-antuta-high-quality-wild-betta-fish-lb`, `${BW}betta-antuta-long-buang-f1`, `${BW}betta-antuta-ts`, `${BW}copy-of-betta-antuta-lb-grade-b`] },
  { fish: 'hemichromis-bimaculatus', source: 'glaser', urls: [`${GL}25-perchlike-fishes/25c-perchlike-fishes-3-remaining-cichlids-from-africa/hemichromis_cf_cristatus_benue__en/`], places: ['cameroon', 'benue', 'nigeria'], own: [`${SF}hemichromis-bimaculatus`] },
  { fish: 'lepidocephalichthys-hasselti', source: 'seriouslyfish', urls: [`${SF}lepidocephalichthys-sp-le1`], places: ['da-nang'], own: [`${SF}lepidocephalichthys-hasselti`], back: true, name: 'Cá chạch lợn Việt Nam' },
  { fish: 'microrasbora-rubescens', source: 'seriouslyfish', urls: [`${SF}microrasbora-cf-rubescens`], places: ['salween'], own: [`${SF}microrasbora-rubescens`, `${GL}fisharchive/microrasbora-rubescens-2/`], back: true, name: 'Cá rasbora lửa đỏ' },
  { fish: 'schistura-balteata', source: 'seriouslyfish', urls: [`${SF}schistura-cf-balteata`], places: ['ataran'], own: [`${SF}schistura-balteata`], back: true, name: 'Cá sumo II' },
  { fish: 'schistura-balteata', source: 'glaser', urls: [`${GL}07-carp-like-fishes-1-loaches/schistura-cf-balteata-4/`] },
  { fish: 'ctenopoma-kingsleyae', source: 'glaser', urls: [`${GL}25-perchlike-fishes/ctenopoma-breviventrale-2/`], back: true },
  { fish: 'herichthys-cyanoguttatus', source: 'glaser', urls: [`${GL}25-perchlike-fishes/herichthys-carpinte-2/`, `${GL}25-perchlike-fishes/25e-perchlike-fishes-5-remaining-cichlids-from-south-and-central-america/pearl_cichlids_german_bred_ones_available__en/`] },
  { fish: 'corydoras-kanei', source: 'glaser', urls: [`${GL}10-catfishes/10a-catfishes-corydoras-co/corydoras_cf_kanei_c142_en/`], places: ['tapajos'], own: [`${SF}hoplisoma-kanei`] },
]
test('no fish page keeps the parts, figures or range of another fish\'s source page', async () => {
  const root = fileURLToPath(new URL('../../../content', import.meta.url))
  const json = <T>(f: string) => JSON.parse(readFileSync(join(root, f), 'utf8')) as T
  const kept = json<Record<string, { species: string; at: string }>>('../engine-state/_variety-pages.json')
  for (const { fish, source, urls, places = [], own = [], back, name } of WRONG_FISH) {
    for (const url of urls) expect(kept[url]?.species, `${url} in _variety-pages.json`).toBe(fish)
    const e = json<{
      sections: { source: string; sourceUrl: string }[]; dataCard?: Record<string, { source: string }[]>; photos?: { sourceUrl?: string }[]
      range?: { native?: { sources: string[]; quotes: { source: string }[] } }; places: string[]
    }>(`species/${fish}/entity.json`)
    expect(e.sections.filter(s => urls.includes(s.sourceUrl)), fish).toEqual([])
    expect((e.photos ?? []).filter(p => urls.includes(p.sourceUrl ?? '')), fish).toEqual([])
    // What was read while those pages were on it is read again from what is left: the traits by their rules (traits.ts
    // dueFields), where the last read is older than the day they came off.
    const traits = json<{ rules?: object; generatedAt: string }>(`traits/${fish}.json`)
    if (traits.generatedAt.slice(0, 10) < kept[urls[0]!]!.at) expect(traits.rules, `traits/${fish}`).toEqual({})
    if (name) expect(json<Translation>(`species/${fish}/vi.json`).name, fish).not.toBe(name)
    if (back) expect(e.sections.filter(s => s.source === source).length, `${fish}: ${source}'s own page`).toBeGreaterThan(0)
    // A figure, a quote, a language's part and a place name only their source: the wrong page's while the source gives the
    // fish no page of its own, the places while no new page joins its own.
    if (e.sections.every(s => own.includes(s.sourceUrl))) expect(e.places.filter(p => places.includes(p)), fish).toEqual([])
    if (e.sections.some(s => s.source === source)) continue
    expect(Object.entries(e.dataCard ?? {}).filter(([, vs]) => vs.some(v => v.source === source)).map(([f]) => f), fish).toEqual([])
    expect([...(e.range?.native?.sources ?? []), ...(e.range?.native?.quotes ?? []).map(q => q.source)].filter(s => s === source), fish).toEqual([])
    for (const lang of WRITTEN_LANGS) {
      if (!existsSync(join(root, 'species', fish, `${lang}.json`))) continue
      expect(Object.keys(json<Translation>(`species/${fish}/${lang}.json`).sections ?? {}).filter(k => k.endsWith(`:${source}`)), `${lang}/${fish}`).toEqual([])
    }
  }
  // The sumo loach's page had a video of its look-alike (Schistura cf. balteata): on the list that keeps a video off every page.
  expect(json<Record<string, string>>('../engine-state/_video-rejected.json').iCTismmiPfg).toMatch(/^another fish/)
  expect(json<{ videos?: { youtubeId: string }[] }>('species/schistura-balteata/entity.json').videos?.map(v => v.youtubeId)).not.toContain('iCTismmiPfg')
  // Betta antoni's summary said "khá hung dữ, miệng to", the antuta page's words: Seriously Fish's fish is easily scared.
  expect(json<{ summary: string }>('summaries/betta-antoni.json').summary).not.toMatch(/miệng (?:to|rộng)/)
})

// Reading a source again had given these pages new English parts while a language kept its old text, which then matched none
// of them: nothing to read, or a 404 (the Writing Lead, 18 Dec 2026; old-parts.ts). Their old parts are back from our history.
test('the three fish whose text sat hidden behind a newer read of their source show text in each language they have', () => {
  const dir = fileURLToPath(new URL('../../../content/species', import.meta.url))
  for (const fish of ['biotoecus-dicentrarchus', 'apistogramma-gephyra', 'hemigrammus-rubrostriatus']) {
    if (!existsSync(join(dir, fish, 'entity.json'))) continue // joined to another page since
    const e = JSON.parse(readFileSync(join(dir, fish, 'entity.json'), 'utf8')) as SpeciesEntity
    for (const lang of WRITTEN_LANGS) {
      if (!existsSync(join(dir, fish, `${lang}.json`))) continue
      const t = JSON.parse(readFileSync(join(dir, fish, `${lang}.json`), 'utf8')) as Translation
      expect(e.sections.filter(s => s.html.trim() && t.sections[`${s.key}:${s.source}`]?.trim()).length, `${lang}/${fish}`).toBeGreaterThan(0)
    }
  }
})

// Puntius puntio's whole page was Glaser's on the lipstick barb (sold as "Barbus cf. puntio" until 2008), which has its own
// page, pethia-erythromycter. Off it came, and with no part at all the site would drop the page, which only the owner may
// do: one short part of AquaTome's own stands there, what GBIF holds and no word on keeping it (the chief of staff, 18 Dec).
test('Puntius puntio says nothing read off the lipstick barb\'s page, and stays a page', async () => {
  const root = fileURLToPath(new URL('../../../content', import.meta.url))
  const json = <T>(f: string) => JSON.parse(readFileSync(join(root, f), 'utf8')) as T
  const lipstick = `${GL}08-carp-like-fishes-2-barbs-minnows-carps-goldfish-etc/barbus_erythromycter_lipstick_barb_en/`
  expect(json<Record<string, { species: string }>>('../engine-state/_variety-pages.json')[lipstick]?.species).toBe('puntius-puntio')
  const e = json<SpeciesEntity>('species/puntius-puntio/entity.json')
  expect(e.sections.filter(s => s.sourceUrl === lipstick)).toEqual([])
  expect(e.photos.filter(p => p.sourceUrl === lipstick)).toEqual([])
  expect(Object.values(e.dataCard).flat().filter(v => v.source === 'glaser' && !e.sections.some(s => s.source === 'glaser'))).toEqual([])
  expect(e.sections.find(s => s.source === 'aquatome' && s.key === 'quickFacts')?.fixed ?? e.sections.some(s => s.source !== 'aquatome'), 'our part is fixed until another source writes about the fish').toBe(true)
  for (const lang of WRITTEN_LANGS) {
    if (!existsSync(join(root, 'species/puntius-puntio', `${lang}.json`))) continue
    const t = json<Translation>(`species/puntius-puntio/${lang}.json`)
    expect(t.altNames.filter(n => /lipstick|môi son|ria mép/i.test(n)), lang).toEqual([])
    expect(Object.keys(t.sections).filter(k => !e.sections.some(s => `${s.key}:${s.source}` === k)), lang).toEqual([])
  }
  if (existsSync(join(root, 'summaries/puntius-puntio.json'))) expect(json<{ summary: string }>('summaries/puntius-puntio.json').summary).not.toMatch(/ria mép|2008|barb lùn/)
  const { species } = await loadAll({ root, lang: 'vi', publicBuild: true })
  expect(species.map(s => s.id)).toContain('puntius-puntio')
}, slow(300_000))

test('each seller notice\'s lasting fact is on its fish\'s page as the build shows it, cited to the notice, in its own sentences, and fixed', async () => {
  const root = fileURLToPath(new URL('../../../content', import.meta.url))
  const { species } = await loadAll({ root, lang: 'vi', publicBuild: true })
  const words = (x: string) => x.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase()
  for (const [fish, key, url, file] of FOLDS) {
    const page = species.find(s => s.id === fish)
    expect(page, fish).toBeDefined()
    const part = page!.sections.find(s => s.key === key && s.source === 'glaser' && s.sourceUrl === url)
    expect(part, `${fish} ${key}`).toBeDefined()
    expect(part!.fixed, fish).toBe(true)
    expect(page!.t.sections[`${key}:glaser`], fish).toMatch(/^<p>.+<\/p>$/)
    // Credited to the dealer by the page's references, never named in a sentence (the page read's rule; the Writing Lead,
    // 15 Nov 2026).
    expect(page!.t.sections[`${key}:glaser`], fish).not.toMatch(/Glaser/)
    // Every English sentence is the notice's own, word for word.
    const said = words(readFileSync(join(root, '../sources/glaser', file), 'utf8'))
    for (const sentence of words(part!.html).split(/(?<=[.!?])\s+/)) expect(said, `${fish}: "${sentence}"`).toContain(sentence.replace(/[.!?]$/, ''))
  }
}, slow(300_000)) // the real content loaded once, as the build does

// The seller notices kept as guides (the Writing Lead, 15 Nov 2026): cut, a sentence of the dealer's own kept under the
// dealer's name, and fixed, so no rewrite brings a stock line back; the two whose titles announced an arrival renamed from
// the notice's own facts, the old address forwarding.
// The Cichla hybrid notice's lasting line (the Writing Lead, 15 Nov 2026): the genus grown from five species to 15, on C.
// ocellaris's dealer part, where the wild-hybrids line is; not the dealer's own hybrids' looks, nor the genus's record size.
test('C. ocellaris\'s dealer notes say the genus grew from five species to 15, and give no second size', () => {
  const dir = fileURLToPath(new URL('../../../content/species/cichla-ocellaris', import.meta.url))
  const en = (JSON.parse(readFileSync(join(dir, 'entity.json'), 'utf8')) as { sections: { key: string; source: string; html: string }[] }).sections.find(s => s.key === 'notes' && s.source === 'glaser')!.html
  const vi = (JSON.parse(readFileSync(join(dir, 'vi.json'), 'utf8')) as Translation).sections!['notes:glaser']!
  expect(en).toContain('The 5 species known until then have become 15 species.')
  expect(vi).toContain('chỉ có 5 loài được biết đến, nay đã thành 15 loài')
  expect(`${en} ${vi}`).not.toMatch(/80|100 cm|intermediate|trung gian/)
})

// The lungfish notice's bites (the Writing Lead, 15 Nov 2026): on P. annectens's page, the site having no P. aethiopicus
// page, hedged as the notice is ("often", "it seems").
test('P. annectens\'s dealer part says its bites often seem a mistake for food, hedged as the notice is', () => {
  const vi = (JSON.parse(readFileSync(fileURLToPath(new URL('../../../content/species/protopterus-annectens/vi.json', import.meta.url)), 'utf8')) as Translation).sections!['behaviour:glaser']
  expect(vi).toBe('<p>Cá cắn nhau nhiều khi có vẻ là đớp nhầm vì tưởng là mồi.</p>')
})

// C. robustus's sexing part (the Writing Lead, 15 Nov 2026): the narcissus notice's two lines under its address, so the
// ventral fins link to a page that says them; "females a little bigger" stays in the quick facts, under the bred article.
// Indonesian and Thai lose their old text, so the translator makes the new part: either may have the part, never the old
// text (until 16 Nov this asked for no part at all, and held two rewrite cycles whose translations were right).
const ROBUSTUS_OLD_SEXING: Record<string, string> = {
  id: '<p>Betina tumbuh sedikit lebih besar daripada jantan. Jari-jari sirip punggung pada kedua jenis kelamin tumbuh panjang.</p>',
  th: '<p>ตัวเมียโตกว่าตัวผู้เล็กน้อย ทั้งสองเพศมีก้านครีบหลังยาว</p>',
}
test('C. robustus\'s dealer sexing part is the notice\'s ventral-fins line, and its quick facts keep the females\' size', () => {
  const dir = fileURLToPath(new URL('../../../content/species/corydoras-robustus', import.meta.url))
  const read = <T>(f: string) => JSON.parse(readFileSync(join(dir, f), 'utf8')) as T
  const parts = read<{ sections: { key: string; source: string; html: string }[] }>('entity.json').sections.filter(s => s.source === 'glaser')
  expect(parts.find(s => s.key === 'dimorphism')!.html).toContain('The sexes can be told best apart by the shape of the ventral fins.')
  expect(parts.find(s => s.key === 'quickFacts')!.html).toContain('Females become somewhat bigger than males.')
  expect(read<Translation>('vi.json').sections!['dimorphism:glaser']).toBe('<p>Ở C. robustus, cả cá đực lẫn cá cái đều có vây lưng dài. Cách phân biệt đực cái tốt nhất là nhìn hình dạng vây bụng.</p>')
  for (const l of ['id', 'th']) expect(read<Translation>(`${l}.json`).sections?.['dimorphism:glaser'], l).not.toBe(ROBUSTUS_OLD_SEXING[l])
  // The notice itself forwards to C. narcissus, the fish it's mostly about; nothing of narcissus moves (ruling b).
  expect(RETIRED_GUIDES['glaser-en-10-catfishes-10a-catfishes-corydoras-co-show-corydoras-arrived-en']).toEqual({ kind: 'species', id: 'corydoras-narcissus' })
})

// Two more lasting lines (the Writing Lead, 15 Nov 2026), each under its notice's address so its link goes to a page that
// says it: the lungfish notice's "predators, for experienced keepers only" on P. dolloi, with its other lines, about the
// group ("Các loài … đều"), since "Cá phổi châu Phi" is P. annectens's page name; and the eques notice's look-alike line
// on C. duplicareus, after the name's meaning in the part already under that address (the Writing Lead, 16:24).
// Indonesian and Thai had no such part, so the translator makes it: when it has, both lines, each naming C. adolfoi.
test('P. dolloi\'s dealer part says African lungfishes are predators for experienced keepers, and C. duplicareus\'s that it is hard to tell from C. adolfoi', () => {
  const read = <T>(fish: string, f: string) => JSON.parse(readFileSync(fileURLToPath(new URL(`../../../content/species/${fish}/${f}`, import.meta.url)), 'utf8')) as T
  const en = (fish: string, key: string) => read<{ sections: { key: string; source: string; html: string }[] }>(fish, 'entity.json').sections.find(s => s.key === key && s.source === 'glaser')!.html
  expect(en('protopterus-dolloi', 'behaviour')).toMatch(/^<p>African lungfishes are predatory fish and suited only for specialists\. The pugnacity/)
  expect(read<Translation>('protopterus-dolloi', 'vi.json').sections!['behaviour:glaser']).toMatch(/^<p>Các loài cá phổi châu Phi đều là cá săn mồi, chỉ hợp với người chơi đã có kinh nghiệm\. Có vẻ/)
  expect(en('corydoras-duplicareus', 'notes')).toBe('<p>duplicareus: Latin for doubled; refers to the extreme similarity to C. adolfoi.</p><p>The only problem with this Corydoras gem is to distinguish it from its close relative C. adolfoi. Otherwise the fish is undemanding.</p>')
  expect(read<Translation>('corydoras-duplicareus', 'vi.json').sections!['notes:glaser']).toBe('<p>duplicareus: tiếng Latinh nghĩa là "nhân đôi", ý chỉ loài này cực kỳ giống C. adolfoi.</p><p>Cái khó duy nhất với loài cá chuột này là phân biệt nó với cá chuột Adolfo (C. adolfoi), một loài rất gần. Ngoài chuyện đó thì cá dễ nuôi.</p>')
  for (const l of ['id', 'th']) {
    const part = read<Translation>('corydoras-duplicareus', `${l}.json`).sections?.['notes:glaser']
    if (part !== undefined) expect(part.split('</p>').filter(p => p.trim()).map(p => /adolfoi/.test(p)), l).toEqual([true, true])
  }
})

test('the seller notices kept as guides say nothing of the dealer\'s stock, and the two renamed forward', () => {
  const dir = fileURLToPath(new URL('../../../content/guides', import.meta.url))
  const kept: [string, string?, string?][] = [
    ['glaser-en-08-carp-like-fishes-2-barbs-minnows-carps-goldfish-etc-labeo-parvus-and-l-barbatus-en'],
    ['glaser-en-10-catfishes-10b-catfishes-suckermouths-plecos-and-l-numbers-l167-arrived-en', 'Cá L167: loài Cochliodon ăn gỗ từ Rio Negro', 'ca-l167-da-duoc-nhap-ve'],
    ['glaser-en-10-catfishes-10c-catfishes-remaining-catfish-from-south-america-astroblepus-from-peru-imported-en', 'Cá Astroblepus: họ hàng không có giáp của các loài cá L', 'ca-da-tron-astroblepus-tu-peru-lan-dau-duoc-nhap-khau'],
  ]
  for (const [id, name, was] of kept) {
    const t = JSON.parse(readFileSync(join(dir, id, 'vi.json'), 'utf8')) as Translation & { redirectFrom?: { slug: string; name: string }[] }
    expect(t.bodyFixed, id).toBe(true)
    expect(t.body, id).not.toMatch(/chúng tôi|khách hàng|hàng tồn kho|bán buôn|có hàng trở lại|đang có|Đợt này|lần đầu tiên|Lô cá này|Văn bản và ảnh|Glaser|nhập về đến giờ/iu)
    if (name) expect([t.name, t.nameFixed, t.slug, t.redirectFrom], id).toEqual([name, true, slugify(name), [{ slug: was, name: '' }]])
  }
})

test('every guide taken off for good is one the content has, and forwards to a page it has', () => {
  const content = fileURLToPath(new URL('../../../content', import.meta.url))
  for (const [id, to] of Object.entries(RETIRED_GUIDES)) {
    expect(existsSync(join(content, 'guides', id, 'vi.json')), id).toBe(true)
    if (to !== 'guides') expect(existsSync(join(content, to.kind, to.id, 'vi.json')), `${id} → ${to.kind}/${to.id}`).toBe(true)
  }
  expect(Object.keys(RETIRED_GUIDES)).toHaveLength(34)
  expect(readdirSync(join(content, 'guides')).filter(id => GALLERY_POST.test(id)).length).toBeGreaterThanOrEqual(66)
})

// The chief of staff's rulings of 2026-11-12 on the tap-water report. Each is a hand fix the engine keeps: a guide's body
// marked bodyFixed, a page's part marked fixed (in English and in each language beside it), a note of ours in localNote.
// The own-voice audit (the chief of staff, 2026-11-12: a source is never credited with words it did not say). A hand fix
// may cut a source's part; it adds nothing the source didn't say. The porthole catfish's breeding part had gained "and it
// is rarely bred in home aquaria", which is Scotcat's and Fishkeeper's, under Seriously Fish's name.
test('a source\'s part fixed by hand says only what the source says: the porthole catfish\'s breeding part is Seriously Fish\'s', () => {
  const root = fileURLToPath(new URL('../../../content', import.meta.url))
  const read = <T>(path: string) => JSON.parse(readFileSync(join(root, path), 'utf8')) as T
  const e = read<{ sections: { key: string; source: string; html: string; fixed?: boolean }[] }>('species/dianema-longibarbis/entity.json')
  const sf = e.sections.find(s => s.key === 'reproduction' && s.source === 'seriouslyfish')!
  expect(sf.fixed).toBe(true)
  expect(sf.html).toBe('<p>Very scant information exists regarding the spawning of this fish in captivity.</p>')
  const vi = read<{ sections: Record<string, string> }>('species/dianema-longibarbis/vi.json').sections
  expect(vi['reproduction:seriouslyfish']).toBe('<p>Hiện có rất ít thông tin về chuyện loài này sinh sản trong bể nuôi.</p>')
})

// The chief of staff, 15 Nov 2026: the rewrite of 14 Nov took two care facts whole for a half its read flagged ("but these
// fish are quite peaceful so far", the source's own batch; "in a hot country", written for a reader in a cold one). Each
// is back with its general half only, fixed by hand so no rewrite, read of its source or translation takes it again. The
// source's "tropical pond" is about the water, and the north of Vietnam has cold winters: the pond keeps its warmth, said of
// the water, naming no country (the chief of staff, 15 Nov 2026: a climate condition is kept as warmth, never dropped).
test('two care facts a rewrite took whole are back with their general half, fixed: Leporinus fight their own kind, Osphronemus breed in a huge tank or a pond warm all year', () => {
  const root = fileURLToPath(new URL('../../../content', import.meta.url))
  const read = <T>(path: string) => JSON.parse(readFileSync(join(root, path), 'utf8')) as T
  const part = (id: string, key: string, source: string) => {
    const s = read<{ sections: { key: string; source: string; html: string; fixed?: boolean }[] }>(`species/${id}/entity.json`).sections.find(x => x.key === key && x.source === source)
    return { en: s, vi: read<{ sections: Record<string, string> }>(`species/${id}/vi.json`).sections[`${key}:${source}`] }
  }
  const leporinus = part('leporinus-fasciatus-tigrinus', 'behaviour', 'glaser')
  expect(leporinus.en?.fixed).toBe(true)
  expect(leporinus.en?.html).toBe('<p>Leporinus are known to be sometimes quarrelsome against their own kind.</p>')
  expect(leporinus.vi).toBe('<p>Cá Leporinus đôi khi hay gây gổ với cá cùng loài.</p>')
  const osphronemus = part('osphronemus-exodon', 'reproduction', 'seriouslyfish')
  expect(osphronemus.en?.fixed).toBe(true)
  expect(osphronemus.en?.html).toMatch(/Obviously an enormous aquarium, or perhaps a tropical pond, would be required for any serious breeding attempt\.<\/p>$/)
  expect(osphronemus.vi).toMatch(/Muốn cho đẻ nghiêm túc thì dĩ nhiên phải có bể cực lớn, hoặc có lẽ là một cái ao nước ấm quanh năm\.<\/p>$/)
  expect(osphronemus.vi).not.toMatch(/xứ nóng/)
})

test('the care facts a product\'s sentence carried are back without the product, each in a part a person fixed', () => {
  // 15 Nov 2026: the products-first cut took these sentences whole for naming a product; their care fact goes back in
  // general words the same day (the chief of staff), fixed so the writer and the translator leave it.
  const root = fileURLToPath(new URL('../../../content', import.meta.url))
  const read = <T>(path: string) => JSON.parse(readFileSync(join(root, path), 'utf8')) as T
  const part = (id: string, key: string, source: string) => {
    const s = read<{ sections: { key: string; source: string; fixed?: boolean }[] }>(`species/${id}/entity.json`).sections.find(x => x.key === key && x.source === source)
    return { fixed: s?.fixed, vi: read<{ sections: Record<string, string> }>(`species/${id}/vi.json`).sections[`${key}:${source}`] ?? '' }
  }
  const species: [string, string, RegExp][] = [
    ['neocaridina-davidi', 'waterConditions', /San hô vụn giúp tăng KH\. Còn muốn tăng GH thì dùng khoáng bổ sung\./],
    ['melanotaenia-praecox', 'waterConditions', /Muốn tăng GH thì dùng thêm khoáng bổ sung\./],
    ['colomesus-asellus', 'beforeYouBuy', /rồi chờ hai tuần\. Sau đó, cho cá dùng một đợt thuốc tẩy giun theo hướng dẫn trên hộp, rồi chờ một tháng\. Cuối cùng/],
  ]
  for (const [id, key, said] of species) {
    const x = part(id, key, 'aquariumcoop')
    expect(x.fixed, id).toBe(true)
    expect(x.vi, id).toMatch(said)
  }
  const guides: [string, RegExp][] = [
    ['aquariumbreeder-how-to-remove-brown-algae-diatoms-in-freshwater-tanks', /Bạn có hai cách chính để tăng CO2:<\/p><ul><li>Châm CO2 bằng bình khí nén\.<\/li><li>Dùng cacbon nước\.<\/li><\/ul>/],
    ['aquariumcoop-blogs-aquarium-55-gallon-fish', /Nếu GH thấp, hãy bổ sung khoáng để cá và cây luôn khỏe\./],
    ['aquariumcoop-blogs-aquarium-algae-removal', /<li>Nếu nitrat dưới 20 ppm, bạn châm phân nước tổng hợp \(all-in-one\) cho đến khi nitrat trong nước lên 20 ppm\.<\/li>/],
  ]
  for (const [id, said] of guides) {
    const t = read<{ body: string; bodyFixed?: boolean }>(`guides/${id}/vi.json`)
    expect(t.bodyFixed, id).toBe(true)
    expect(t.body, id).toMatch(said)
  }
  // None names the products the cut took them off for.
  const all = [...species.map(([id, key]) => part(id, key, 'aquariumcoop').vi), ...guides.map(([id]) => read<{ body: string }>(`guides/${id}/vi.json`).body)].join(' ')
  expect(all).not.toMatch(/Wonder Shell|Equilibrium|ParaCleanse|Flourish Excel|Easy Carbo|Easy Green/)
})

// The Glossary lead, the Writing lead and the chief of staff, 17 Nov 2026: six live guides said a Singapore shop's figures, or research's own
// "relevant to Vietnam", as if of Vietnam (the research prompt filed other countries' pages under its Vietnam section). Each
// figure keeps the place its page measured, a line no page supports goes, and each body is a person's (bodyFixed), so no
// writer puts one back.
const PLACE_KEPT: Record<string, { gone: string[]; said: string[] }> = {
  'aquatome-ca-bi-san-mang-gill-flukes-dau-hieu-cach-chua-va-phong': { gone: ['Ở xứ nóng, phòng không máy lạnh'], said: ['Ở Singapore, phòng không máy lạnh có thể lên 28–31 °C.'] },
  'aquatome-ca-bo-an-khong-chiu-an-nguyen-nhan-va-cach-xu-ly': {
    gone: ['gần giống miền Nam', '<li>Bể đặt trong phòng không máy lạnh', '<li>Phòng có máy lạnh lúc bật lúc tắt', 'nhanh. Rủi ro chính về nhiệt độ'],
    said: ['Ở Singapore, rủi ro chính về nhiệt độ là nước quá nóng chứ không phải quá lạnh.', 'Một cửa hàng cá ở Singapore ghi: bể đặt trong phòng không máy lạnh có thể vượt 32°C', 'Một cửa hàng cá ở Singapore khuyên: phòng có máy lạnh lúc bật lúc tắt thì cài sưởi ở 25–26°C'],
  },
  'aquatome-san-dep-planaria-va-thuy-tuc-hydra-trong-be-ca-be-tep-nhan-biet-va-cach-diet': { gone: ['Nước ở vùng nhiệt đới thường ở mức 28–32', 'ở đây cho ăn cẩn thận'], said: ['Một cửa hàng cá ở Singapore ghi: trong nước nhiệt đới 28–32 °C, chất hữu cơ phân hủy rất nhanh, vì vậy cho ăn cẩn thận'] },
  'aquatome-cach-lam-trong-nuoc-be-ca-bi-duc': { gone: ['mùa nóng ở nước mình'], said: ['Bể đã chạy lâu mà tự dưng đục trắng thì có thể là do những tháng nóng, hoặc do bể đón ánh sáng ban ngày quá lâu.'] },
  'aquatome-nuoc-be-ca-bi-xanh-do-tao-xanh-va-cach-xu-ly': { gone: ['mùa nóng ở Việt Nam', 'nguy hiểm nhất'], said: ['nên nước càng ấm thì đêm thiếu oxy càng nguy hiểm.'] },
  'aquatome-nuoi-ca-trong-binh-chau-khong-loc-khong-sui-oxy-loai-nao-song-duoc-va-cach-cham': { gone: ['không riêng Việt Nam', 'mùa hè ở mình'], said: ['Nước càng ấm thì càng giữ được ít oxy. Vì vậy vào mùa nóng, bình đặt trong nhà dễ cần sủi thêm hơn.'] },
}
test.each(Object.entries(PLACE_KEPT))('advice for elsewhere: %s keeps each figure\'s place and says nothing of Vietnam its pages don\'t', (id, { gone, said }) => {
  const t = JSON.parse(readFileSync(fileURLToPath(new URL(`../../../content/guides/${id}/vi.json`, import.meta.url)), 'utf8')) as { body: string; bodyFixed?: boolean }
  expect(t.bodyFixed).toBe(true)
  for (const g of gone) expect(t.body).not.toContain(g)
  for (const x of said) expect(t.body).toContain(x)
})

// The chief of staff, 17 Nov 2026: code's cut of a sentence naming a foreign product takes the care fact in it too (the
// 16:55 run's first cuts), so its general half goes back by hand the same day, in the sentence's place, and the body is a
// person's (bodyFixed), so no rewrite takes it out or brings the product back. Put back on 18 Dec 2026 (the hand fix of
// 17 Nov had never reached main); the salt and the livebearer-breeding guides had theirs back from a later rewrite.
const HALVES_BACK: Record<string, { gone: string[]; said: string[] }> = {
  'aquariumcoop-blogs-aquarium-30-gallon-oddball-fish': {
    gone: ['Nếu nước nhà bạn có GH thấp, nhớ bổ sung khoáng, ví dụ Wonder Shell và Seachem Equilibrium.'],
    said: ['Nếu nước nhà bạn có GH thấp, nhớ bổ sung khoáng.'],
  },
  'aquariumcoop-blogs-aquarium-7-colorful-fish-for-10-gallon-aquarium': {
    gone: ['Nếu nước máy nhà bạn mềm, hãy dùng san hô vụn, Wonder Shell hoặc Seachem Equilibrium để tăng khoáng cho bể.'],
    said: ['Nếu nước máy nhà bạn mềm, hãy dùng san hô vụn hoặc bổ sung khoáng để tăng khoáng cho bể.'],
  },
  'aquariumcoop-blogs-aquarium-how-to-get-started-with-aquarium-plants': {
    gone: ['Đừng lo – dưới đây là bốn mẹo đã được kiểm chứng của Aquarium Co-Op để bắt đầu với những cây thủy sinh đầu tiên!', 'Cách dễ nhất để biết loài cá nào thân thiện với cây là tìm hiểu trên mạng hoặc hỏi những người trong nhóm Facebook của Aquarium Co-Op.', 'Với người mới, Aquarium Co-Op khuyên nên mua mỗi loại cây bạn thích một cây.'],
    said: ['Đừng lo – dưới đây là bốn mẹo để bắt đầu với những cây thủy sinh đầu tiên!', 'Cách dễ nhất để biết loài cá nào thân thiện với cây là tìm hiểu trên mạng.', 'Với người mới, nên mua mỗi loại cây bạn thích một cây.'],
  },
  'aquariumcoop-blogs-aquarium-molly-fish-care': {
    gone: ['Ở nơi nước máy mềm, bạn nên bổ sung Wonder Shells hoặc Seachem Equilibrium để tăng lượng canxi, magiê và các khoáng có lợi khác trong bể.'],
    said: ['Ở nơi nước máy mềm, bạn nên bổ sung khoáng để tăng lượng canxi, magiê và các khoáng có lợi khác trong bể.'],
  },
  'aquariumcoop-blogs-aquarium-nano-fish': {
    gone: ['Nếu nước nhà bạn mềm thì có thể bổ sung Wonder Shells hoặc Seachem Equilibrium.'],
    said: ['Nếu nước nhà bạn mềm thì có thể bổ sung khoáng.'],
  },
  'aquariumcoop-blogs-aquarium-plant-nutrient-deficiencies': {
    gone: ['Nếu tình trạng vẫn còn trong khi nitrat và photphat đều dư dả, bạn dùng thêm Easy Potassium để bổ sung kali, châm song song với Easy Green.', 'Chẳng hạn, Easy Green gần như không làm thay đổi độ cứng hay lượng canxi trong nước.', 'Còn khi châm thêm Easy Green hoặc viên nhét nền Easy Root Tabs, cây có thêm cả chất đa lượng lẫn vi lượng, và đều ở đúng tỉ lệ.', 'Easy Green là phân nước tổng hợp chứa đủ các chất thiết yếu mà cây thủy sinh cần để phát triển, nên bạn không phải tự đong đếm từng loại chất bổ sung.'],
    said: ['Nếu tình trạng vẫn còn trong khi nitrat và photphat đều dư dả, bạn dùng thêm phân kali riêng, châm song song với phân tổng hợp.', 'Còn khi châm thêm phân nước tổng hợp, hoặc nhét thêm viên phân nền có đủ đa lượng và vi lượng, cây có thêm cả hai nhóm chất này.'],
  },
  'aquariumcoop-blogs-aquarium-plants-for-african-cichlids': {
    gone: ['Bạn châm phân nước tổng hợp Easy Green vào bể, cây mẹ sẽ bắt đầu đi ngó và ra cây con nối nhau thành chuỗi trên nền.'],
    said: ['Bạn châm phân nước tổng hợp vào bể, cây mẹ thường sẽ bắt đầu đi ngó và ra cây con nối nhau thành chuỗi trên nền.'],
  },
  'aquariumcoop-blogs-aquarium-platy-care-guide': {
    gone: ['Nếu nước máy chỗ bạn quá mềm, bạn có thể bù khoáng bằng Seachem Equilibrium hoặc Wonder Shell.'],
    said: ['Nếu nước máy chỗ bạn quá mềm, bạn có thể bù khoáng.'],
  },
}
test.each(Object.entries(HALVES_BACK))('foreign products: %s has each care fact back without the product, and stays a person\'s', (id, { gone, said }) => {
  const t = JSON.parse(readFileSync(fileURLToPath(new URL(`../../../content/guides/${id}/vi.json`, import.meta.url)), 'utf8')) as { body: string; bodyFixed?: boolean }
  expect(t.bodyFixed).toBe(true)
  for (const g of gone) expect(t.body).not.toContain(g)
  for (const x of said) expect(t.body).toContain(x)
})

// A text a person fixed is never written again (bodyFixed, faqFixed; a section's `fixed`), so a product readers here can't easily buy
// left in one stays for good: no Vietnamese text a person fixed names one the market table calls hard to find, or one the
// shop whose articles these were sells under its own name (the owner's complaint, 7 Nov 2026: "The mention of US med is so
// irrelevant here"). The how-to-start and nutrient guides still named Easy Green on 18 Dec 2026, and the live-food, molly
// and nano guides the shop's own foods.
const SHOPS_OWN = /\bEasy (?:Plant LED|Planter|Shrimp|Potassium|Iron|Fry|Flow|Carbon)\b/i
test('foreign products: no Vietnamese text a person fixed names a product hard to find here', async () => {
  const content = fileURLToPath(new URL('../../../content', import.meta.url))
  const named: string[] = []
  let texts = 0
  for (const kind of ['guides', 'species', 'plants', 'breeds', 'glossary', 'materials']) for (const id of readdirSync(join(content, kind))) {
    const file = join(content, kind, id, 'vi.json')
    if (!existsSync(file)) continue
    const t = JSON.parse(readFileSync(file, 'utf8')) as Parameters<typeof guideText>[0] & { bodyFixed?: boolean; faqFixed?: boolean; definition?: string; sections?: Record<string, string> }
    const sections = Object.entries(t.sections ?? {}).map(([key, text]) => [`sections.${key}`, text] as const)
    const fixed = await fixedParts(join(content, kind, id))
    // A questions' list no one fixed can still be written again with the product: the reader-fit read finds it there.
    const parts = [
      ...(t.bodyFixed ? [['body', [t.body, ...t.summary ?? [], t.definition].join(' ')] as const, ...sections] : sections.filter(([field]) => fixed.has(field))),
      ...(t.faqFixed ? [['faq', (t.faq ?? []).map(f => `${f.q} ${f.a}`).join(' ')] as const] : []),
    ].map(([field, html]) => [field, guideText({ body: html })] as const)
    for (const [field, text] of parts) {
      texts++
      named.push(...[...hardProducts('vi', text).map(p => p.name), ...text.match(SHOPS_OWN) ?? []].map(p => `${kind}/${id} ${field}: ${p}`))
    }
  }
  expect(texts).toBeGreaterThan(150)
  expect(named).toEqual([])
})

// Harmful lines mended by hand on 18 Dec 2026, the first four on open pages, the rest on held ones: freshwater fish offered
// as company for sea animals, salinities the source typed as "%" where it means "‰", ten times too much, a bleach dip with no
// word on its strength, and a cool-water crayfish left at room temperature. Each part is a person's, in every language.
// Every other page is read by the `salinity-percent` content rule, which lists a line and stops nothing.
test.each([
  ['species/lysmata-wurdemanni', 'behaviour', /tetra/i],
  ['species/neopetrolisthes-maculatus', 'reproduction', /3[45][.,]0\s*%/],
  ['species/halocaridina-rubra', 'waterConditions', /(?:–|đến) ?50%\s*[.;]/],
  ['species/procambarus-clarkii', 'maintenance', /15\s*%/],
  ['species/cardisoma-armatum', 'maintenance', /5–10\s*%/],
  ['species/cardisoma-armatum', 'reproduction', /\d\s*%/],
  ['species/parasesarma-bidens', 'reproduction', /[23][05]\s*%/],
  ['species/parasesarma-bidens', 'notes', /neon/i],
  ['species/clibanarius-tricolor', 'notes', /tetra|guppies|mollies|molly|bảy màu/i],
  ['species/rhynchocinetes-durbanensis', 'behaviour', /tetra|เตตร้า/i],
  ['species/cambarellus-shufeldtii', 'waterConditions', /room temperature|nhiệt độ phòng|suhu ruangan|อุณหภูมิห้อง/],
  ['plants/limnobium-laevigatum', 'behaviour', /clownfish|cá hề|ikan badut|การ์ตูน/],
  ['plants/hemianthus-micranthemoides', 'beforeYouBuy', /in a bleach solution|thuốc tẩy để|larutan pemutih untuk|larutan peluntur untuk|ฟอกขาวเจือจางเพื่อ/],
] as const)('%s no longer gives advice that kills, in English and each language', (id, key, gone) => {
  const dir = fileURLToPath(new URL(`../../../content/${id}/`, import.meta.url))
  const part = (JSON.parse(readFileSync(join(dir, 'entity.json'), 'utf8')) as { sections: { key: string; source: string; html: string; fixed?: boolean }[] }).sections.find(s => s.key === key && s.source === 'aquariumbreeder')!
  expect(part.fixed).toBe(true)
  expect(part.html).not.toMatch(gone)
  for (const lang of WRITTEN_LANGS.filter(l => existsSync(join(dir, `${l}.json`))))
    expect((JSON.parse(readFileSync(join(dir, `${lang}.json`), 'utf8')) as { sections: Record<string, string> }).sections[`${key}:aquariumbreeder`], lang).not.toMatch(gone)
})

// The harmful lines the engine's reader recorded on held guides, mended by hand on 18 Dec 2026: what a reader would have been
// told to do, and what the page says now. No figure in a mend is ours: where the source's was wrong, the page says in words
// what to do or check. The quarantine guide is with the other treatment guides (TREATED below).
test.each([
  ['aquariumbreeder-7-things-every-shrimp-keeper-must-have', /không sợ quá liều/, /vẫn nên châm đúng liều ghi trên nhãn/],
  ['aquariumbreeder-ammonia-in-shrimp-tanks', /nhớ tắt lọc/, /giữ trong một xô nước bể có sục khí/],
  ['aquariumbreeder-asterina-starfish-friend-or-foe', /cắt một cánh|mọc lại cánh/, /Diệt xong, không còn sao biển cho nó ăn thì nên trả tép harlequin/],
  ['aquariumbreeder-dragonfly-and-damselfly-nymphs-aliens-in-a-shrimp-tank', /cách của một người nuôi tép\. Thay 50% nước/, /Chỉ nên làm khi đã chuyển hết tép và cá sang bể khác/],
  ['aquariumbreeder-how-to-care-for-ricordea-coral', /15 ppt/, /dung dịch iodine dành cho san hô, pha đúng như hướng dẫn trên chai/],
  ['aquariumbreeder-how-to-clean-and-disinfect-used-aquariums-and-accessories', /thuốc tẩy, giấm, hoặc cả hai/, /Tuyệt đối không pha thuốc tẩy với giấm/],
  ['aquariumbreeder-how-to-remove-snails-from-a-shrimp-tank', /thay 30–50% nước|Thuốc này không hại tép/, /thay gần hết nước, vì oxy già còn sót có thể làm bỏng mang/],
  ['aquariumbreeder-rotifers-profile-and-culture-guide', /muối Epsom, muối biển|ít nhất 53 micron/, /Muối Epsom không thay được/],
  ['aquariumbreeder-top-5-substrates-for-planted-aquariums', /không phải lo amoniac vọt lên/, /phải đo amoniac và chờ bể chạy xong chu trình nitơ/],
  ['aquariumcoop-blogs-aquarium-fish-parasites', /kể cả khi nhãn ghi không dùng/, /Nhãn ghi không dùng cho loài nào thì đừng dùng cho loài đó/],
  ['aquariumcoop-blogs-aquarium-how-to-treat-ich-on-freshwater-fish', /kể cả khi nhãn ghi không dùng/, /Nhãn ghi không dùng cho loài nào thì đừng dùng cho loài đó/],
  ['youtube-2AKSK5DHDUw', /cả hai bể\."|một lần như liều thường/, /Bể đang có cá hay tép thì châm theo đúng liều ghi trên nhãn/],
  ['youtube-8DffJuK_nqI', /thì cũng không sao|"a": ?"Không cần\./, /nên bể đang ở pH 8 thì đừng thả loài này vào/],
  ['youtube-cPBLU4VMwWU', /thả hai ba con|vài con neon|một hai con cá thần tiên/, /Cá betta, neon vua xanh và cá thần tiên đều cần bể lớn hơn/],
  ['youtube-EReEvfJgglY', /để lái dòng\.<\/p>(?!<p>Xi măng mới)/, /trước khi thả cá, ngâm và xả vách qua nhiều lượt nước rồi đo pH/],
  ['youtube-jmOoiLzV0Z8', /bay hơi hết nên an toàn/, /axit gặp thuốc tẩy sinh ra khí clo rất độc/],
  ['youtube-S-FR9u--jVs', /không cần mua (?:thêm chất|hóa chất) khử clo|Không cần\. Bạn chỉ cần/, /clo bay đi, nhưng cloramin thì không/],
  ['youtube-TwJC13KPcYM', /khử sau khi thay|Sau khi thay xong, khử clo/, /Khử clo cho nước mới trước khi bơm vào bể/],
  ['youtube-wBmmyQRjsE0', /đặt lũa lên sàn/, /đặt lũa vào chậu lớn có sẵn một lớp nước của bể/],
  ['youtube-YVHk7_7S7vM', /không cần thuần nước/, /Cá mua về phải thuần nước rồi mới thả/],
] as const)('%s no longer gives the harmful line its reader recorded', (id, gone, says) => {
  const t = JSON.parse(readFileSync(fileURLToPath(new URL(`../../../content/guides/${id}/vi.json`, import.meta.url)), 'utf8')) as Translation
  expect(t.bodyFixed).toBe(true)
  expect(JSON.stringify([t.body, t.summary, t.faq])).not.toMatch(gone)
  expect(t.body).toMatch(says)
})

test('our notes on three held guides: the chocolate gourami\'s water and the mini tank\'s fish by Seriously Fish\'s figures, new cement by its pH', () => {
  const note = (id: string) => (JSON.parse(readFileSync(fileURLToPath(new URL(`../../../content/guides/${id}/vi.json`, import.meta.url)), 'utf8')) as Translation).localNote!
  const gourami = note('youtube-8DffJuK_nqI'), mini = note('youtube-cPBLU4VMwWU')
  for (const figure of ['4,0–6,5', '0–3 dGH', '10 dGH']) expect(gourami.html).toContain(figure)
  expect(gourami.refs.map(r => r.url)).toEqual(['https://www.seriouslyfish.com/species/sphaerichthys-osphromenoides'])
  expect(mini.html).toContain('45 × 30 cm')
  expect(mini.refs.map(r => r.url)).toEqual(['https://www.seriouslyfish.com/species/betta-splendens', 'https://www.seriouslyfish.com/species/paracheirodon-simulans'])
  expect(note('youtube-EReEvfJgglY').html).toMatch(/Đo pH rồi mới thả cá.*href="\/vi\/huong-dan\/ho-xi-mang-moi\/"/)
})

// The chief of staff, 20 Nov 2026: a page never tells a reader to set out water for mosquitoes to breed in, as fish food.
// These four did until 18 Dec 2026, each cut by hand; three bodies are a person's, and the outdoor-tub video's waits for a
// rewrite of its other faults, which works from this text. Every other page is read by the `mosquito-water` content rule,
// which lists one and stops nothing: it finds words side by side, and an innocent line must not stop a cycle.
test.each([
  ['aquariumcoop-blogs-aquarium-live-fish-foods', 'chờ muỗi đến đẻ trứng', true],
  ['loachesonline-care-the-loach-almanac', 'chờ muỗi mẹ làm nốt phần việc của nó', true],
  ['aquariumcoop-blogs-aquarium-how-to-breed-egg-scatterers', 'để một xô nước nhỏ ngoài trời vào mùa ấm là có', true],
  ['youtube-SEnv3QWLIMw', 'Đặt riêng một xô nước 20 lít không cá ngoài trời rồi vớt lăng quăng', false],
] as const)('%s doesn\'t tell a reader to breed mosquitoes', (id, gone, fixed) => {
  const t = JSON.parse(readFileSync(fileURLToPath(new URL(`../../../content/guides/${id}/vi.json`, import.meta.url)), 'utf8')) as { body: string; bodyFixed?: boolean }
  expect(t.body).not.toContain(gone)
  if (fixed) expect(t.bodyFixed).toBe(true)
})

test('the tap-water fixes hold: Seachem Prime named at its dose, our note on water for lucky bamboo beside its source\'s, our chloramine note, artemia salt in grams', () => {
  const root = fileURLToPath(new URL('../../../content', import.meta.url))
  const read = <T>(path: string) => JSON.parse(readFileSync(join(root, path), 'utf8')) as T
  type Guide = { body: string; bodyFixed?: boolean; faqFixed?: boolean; summary?: string[]; faq?: { q: string; a: string }[]; localNote?: { html: string; refs: { url: string }[] } }
  // Our dechlorinating guide: the dose's product is one the shops here sell, so the reader check doesn't hold the dose.
  const prime = read<Guide>('guides/aquatome-khu-clo-nuoc-may-cho-be-ca-cac-cach-va-cach-nao-an-toan/vi.json')
  expect(prime.bodyFixed).toBe(true)
  expect(prime.body).toMatch(/<h3>Liều dùng Seachem Prime theo nhà sản xuất<\/h3>\s*<p>[^<]*<\/p>\s*<ul>\s*<li>1 nắp \(5 mL\) cho 200 L/)
  expect(productOf('Seachem Prime', 'vi')?.status).toBe('sold')
  // Lucky bamboo (the chief of staff, 2026-11-12: a source is never credited with words it did not say). Aquarium Breeder's
  // parts keep what it says, RO or distilled water and dechlorinated tap water if you use it; the ruling, RO with minerals
  // added back where animals share the water and pure water only for the plant by itself, is our own part, labelled, with
  // its sources, in every language the page has.
  const ours = { en: /^<p><strong>AquaTome's note:<\/strong> RO or distilled water with no minerals added back, as above, is for lucky bamboo kept by itself\. Where fish, shrimp or snails share the water, use RO water with minerals added back: shrimp and snails need minerals that pure water lacks\.<\/p>$/, vi: /^<p><strong>Ghi chú của AquaTome:<\/strong> [^<]*chỉ hợp khi trồng trúc phú quý riêng\. Bể có cá, tép hay ốc sống chung thì dùng nước RO đã bù khoáng, vì tép và ốc cần khoáng/, id: /^<p><strong>Catatan AquaTome:<\/strong> [^<]*hanya cocok kalau bambu hoki dipelihara sendiri\. Kalau ada ikan, udang, atau siput di air yang sama, gunakan air RO yang sudah ditambah mineral, karena udang dan siput butuh mineral/, th: /^<p><strong>หมายเหตุจาก AquaTome:<\/strong> [^<]*เหมาะเฉพาะเมื่อปลูกไผ่กวนอิมไว้อย่างเดียว ถ้ามีปลา กุ้ง หรือหอยอยู่ในน้ำเดียวกัน ให้ใช้น้ำ RO ที่เติมแร่ธาตุแล้ว เพราะกุ้งและหอยต้องการแร่ธาตุ/ }
  // Tap water is Aquarium Breeder's to say (its care part), so the note leaves it out.
  const tap = { en: /tap water/i, vi: /nước máy|khử clo/, id: /air keran|klorin/, th: /น้ำประปา|คลอรีน/ }
  const ruling = { en: /minerals added back|kept by itself/, vi: /bù khoáng|trồng (?:trúc phú quý )?riêng/, id: /ditambah mineral|dipelihara sendiri/, th: /เติมแร่ธาตุ|ไว้อย่างเดียว/ }
  const plant = read<{ sections: { key: string; source: string; html: string; refs?: number[]; fixed?: boolean }[]; refs?: { url: string }[] }>('plants/dracaena-sanderiana/entity.json')
  const note = plant.sections.find(s => s.key === 'waterConditions' && s.source === 'aquatome')!
  expect(note.fixed).toBe(true)
  expect(note.html).toMatch(ours.en)
  // Its mark names the page its facts come from (docs/governance.md): shrimp need minerals in the water, RO/DI water takes a
  // remineralizer, and snails suffer in distilled water, which has none (the last in its author's reply there). No page it
  // cites says otherwise: Seneye's RO page, which says pure RO is never used on its own, isn't cited (the third
  // independent read). Whom the advice is for, fish included, is the ruling's, by the label.
  expect(note.refs!.map(i => plant.refs![i]!.url)).toEqual(['https://aquariumbreeder.com/shrimp-keeping-can-i-remineralize-tap-water/'])
  expect(note.html).not.toMatch(tap.en)
  // Aquarium Breeder's care part says the weekly water change too, RO or distilled water only (the gate's harm read of
  // 9 Nov quoted it): our note right after it as well, the same ruling, its source and label, so the care part read alone
  // has it.
  const label = { vi: 'Ghi chú của AquaTome', id: 'Catatan AquaTome', th: 'หมายเหตุจาก AquaTome' }
  const careAt = plant.sections.findIndex(s => s.key === 'maintenance' && s.source === 'aquatome')
  const care = plant.sections[careAt]!
  expect(plant.sections[careAt - 1]).toMatchObject({ key: 'maintenance', source: 'aquariumbreeder' })
  expect([care.fixed, care.refs!.map(i => plant.refs![i]!.url)]).toEqual([true, ['https://aquariumbreeder.com/shrimp-keeping-can-i-remineralize-tap-water/']])
  expect(care.html).toMatch(/^<p><strong>AquaTome's note:<\/strong> For the weekly water change too, /)
  expect(care.html).toMatch(ruling.en)
  expect(care.html).not.toMatch(tap.en)
  // What Aquarium Breeder says stays its own, in every language: RO or distilled water, tap water dechlorinated first.
  const says = { vi: [/nước RO hoặc nước cất/, /khử clo trước/], id: [/air RO atau air suling/, /hilangkan klorinnya dulu/], th: [/น้ำ RO หรือน้ำกลั่น/, /ต้องกำจัดคลอรีนก่อน/] }
  for (const lang of ['vi', 'id', 'th'] as const) {
    const t = read<{ sections: Record<string, string> }>(`plants/dracaena-sanderiana/${lang}.json`).sections
    expect(t['waterConditions:aquatome'], lang).toMatch(ours[lang])
    expect(t['waterConditions:aquatome'], lang).not.toMatch(tap[lang])
    expect(t['maintenance:aquatome'], lang).toMatch(new RegExp(`^<p><strong>${label[lang]}:</strong> `))
    expect(t['maintenance:aquatome'], lang).toMatch(ruling[lang])
    expect(t['maintenance:aquatome'], lang).not.toMatch(tap[lang])
    for (const key of ['maintenance', 'waterConditions']) expect(t[`${key}:aquariumbreeder`], `${lang} ${key}`).not.toMatch(ruling[lang])
    expect(t['maintenance:aquariumbreeder'], lang).toMatch(says[lang][0]!)
    expect(t['maintenance:aquariumbreeder'], lang).toMatch(says[lang][1]!)
    expect(t['waterConditions:aquariumbreeder'], lang).toMatch(says[lang][0]!)
  }
  for (const key of ['maintenance', 'waterConditions']) {
    const ab = plant.sections.find(s => s.key === key && s.source === 'aquariumbreeder')!
    expect(ab.html, key).toMatch(/Use only RO or distilled water/)
    if (key === 'maintenance') expect(ab.html).toMatch(/If you still use tap water, dechlorinate it first/)
    expect(ab.html, key).not.toMatch(ruling.en)
  }
  // The stand-tap-water video guide: the video's advice stays the video's, our note goes beside it, and "chỉ phí tiền" goes.
  const stand = read<Guide>('guides/youtube-S-FR9u--jVs/vi.json')
  // The note is ours and says no more than its sources: EPA on chloramine left standing, and the Hanoi study, where only
  // the groundwater high in ammonia bound the chlorine as chloramine. It names no video (the reader check's rule).
  expect(stand.bodyFixed).toBe(true)
  expect(stand.faqFixed).toBe(true)
  expect(stand.localNote?.html).toMatch(/^<p><strong>Ghi chú của AquaTome cho bạn đọc ở Việt Nam:<\/strong> Nước máy một số nơi có cloramin, để qua đêm không hết; không chắc thì dùng chất khử clo\. Ở Hà Nội, [^<]*nguồn nước ngầm nhiều amoni/)
  expect(stand.localNote?.html).not.toMatch(/video/i)
  expect(stand.localNote?.refs.map(r => r.url)).toEqual(['https://19january2017snapshot.epa.gov/www3/region9/water/chloramine.html', 'https://doi.org/10.1016/S0043-1354(03)00138-6'])
  expect(JSON.stringify([stand.body, stand.summary, stand.faq])).not.toMatch(/phí tiền/)
  // Artemia hatching water: about 30 g of salt a litre, in grams alone (a tablespoon is nearer 18 g).
  const spoon = { vi: /30 g[^.]{0,40}1 muỗng canh/, id: /30 g[^.]{0,60}1 sendok makan/, th: /30 กรัม[^<"]{0,60}1 ช้อนโต๊ะ/, ms: /30 g[^.]{0,80}1 sudu besar/ }
  for (const [lang, said] of Object.entries(spoon)) {
    const g = read<Guide>(`guides/aquatome-ap-trung-artemia-lam-thuc-an-cho-ca-con-cach-lam-tai-nha/${lang}.json`)
    expect(g.bodyFixed, lang).toBe(true)
    expect(JSON.stringify([g.body, g.summary, g.faq]), lang).not.toMatch(said)
  }
})

// A scan of every open page for advice that hurts (18 Dec 2026): what no recorded finding had caught, or a finding nothing
// had acted on. Each mend is a person's: the guide's body marked bodyFixed, a fish's part marked fixed, or a note of ours
// (localNote), which every writer carries over.
test.each([
  ['aquariumbreeder-how-to-remove-black-beard-algae', /mà phải châm quá liều/, /Châm theo đúng liều ghi trên nhãn\..*Bể đang có cá hay tép thì đừng làm theo/],
  ['aquariumbreeder-how-to-remove-staghorn-algae-in-aquariums', /châm quá liều thật mạnh/, /Châm theo đúng liều ghi trên nhãn\..*Bể đang có cá hay tép thì đừng làm theo/],
  ['aquariumcoop-blogs-aquarium-hydra', /an toàn với ốc|Safe-Guard/, /fenbendazole/],
  ['aquatome-cach-tang-cuong-he-mien-dich-va-phong-benh-cho-ca-canh-vitamin-toi-muoi', /giúp cá tiết thêm nhớt\. Nếu không/, /0,5–10 phút ở mức 30 g\/L \(tức 3%\), tùy loài/],
  ['aquatome-nuoi-ca-koi-trong-be-kinh-va-ho-nho-the-tich-loc-thuc-an-va-mat-do', /muối 3–5 g cho 1\.000 L|Elbagin/, /Nếu dùng muối thì xem liều trong bài/],
  ['youtube-awWblosRzrQ', /cho nước ra màu\.|nước sôi rồi đổ/, /Khi nước đã nguội bằng nước bể/],
] as const)('%s no longer gives the advice that hurts', (id, gone, says) => {
  const t = JSON.parse(readFileSync(fileURLToPath(new URL(`../../../content/guides/${id}/vi.json`, import.meta.url)), 'utf8')) as Translation
  expect(t.bodyFixed).toBe(true)
  expect(JSON.stringify([t.body, t.summary, t.faq])).not.toMatch(gone)
  expect(t.body).toMatch(says)
})

test('our notes stand on two guides: snails come out before fenbendazole, a drill sprayed with water goes in a socket that cuts out', () => {
  const read = (id: string) => JSON.parse(readFileSync(fileURLToPath(new URL(`../../../content/guides/${id}/vi.json`, import.meta.url)), 'utf8')) as Translation
  expect(read('aquariumcoop-blogs-aquarium-hydra').localNote?.html).toMatch(/bắt hết ốc ra trước khi dùng fenbendazole/)
  expect(read('youtube-5k5NAA0K30I').localNote?.html).toMatch(/ổ cắm có chống giật.*đừng cắm hay rút phích khi tay còn ướt/)
})

// "Room temperature" in a German shop is 18 to 22 °C; a room here is far warmer.
test.each([['epiplatys-chevalieri', 'maintenance', ['vi', 'id', 'th']], ['xiphophorus-milleri', 'waterConditions', ['vi']]] as const)('%s wants cool water, not "room temperature"', (id, key, langs) => {
  const read = <T>(file: string) => JSON.parse(readFileSync(fileURLToPath(new URL(`../../../content/species/${id}/${file}.json`, import.meta.url)), 'utf8')) as T
  const en = read<{ sections: { key: string; source: string; html: string; fixed?: boolean }[] }>('entity').sections.find(x => x.key === key && x.source === 'glaser')!
  expect(en.fixed).toBe(true)
  for (const html of [en.html, ...langs.map(l => read<{ sections: Record<string, string> }>(l).sections[`${key}:glaser`]!)]) expect(html).not.toMatch(/room temperature|nhiệt độ phòng|suhu ruangan|อุณหภูมิห้อง/)
})

// The site lead, 15 Nov 2026, at the chief of staff's word: the rewrites of 14 and 15 Nov cut flagged sentences, and a
// rule then took any part left with one line or none, so ten fish lost a part whole. A care fact the source supports goes
// back, fixed by hand; a remark, a source's own notes, habitat and distribution stay off. Two come back here (Leporinus's
// came back on its own change): Geophagus harreri's spawning without its fry counts, the author's own, and Compsaraia
// samueli's food without "in the fishhouse". The darter's garden pond and Beaufortia's unheated tank stay off: each was
// written for a reader in a cold country.
test('two care facts a rewrite took whole are back, fixed: Geophagus harreri spawns in the open on roots or stones, Compsaraia samueli eats Tubifex and small feeder fish', () => {
  const root = fileURLToPath(new URL('../../../content', import.meta.url))
  const read = <T>(path: string) => JSON.parse(readFileSync(join(root, path), 'utf8')) as T
  const part = (id: string, key: string, source: string, lang: string) => ({
    en: read<{ sections: { key: string; source: string; html: string; fixed?: boolean }[] }>(`species/${id}/entity.json`).sections.find(x => x.key === key && x.source === source),
    t: read<{ sections: Record<string, string> }>(`species/${id}/${lang}.json`).sections[`${key}:${source}`],
  })
  const geophagus = part('geophagus-harreri', 'reproduction', 'glaser', 'vi')
  expect(geophagus.en?.fixed).toBe(true)
  expect(geophagus.en?.html).toBe('<p>The species belongs to the open brooders and uses roots or stones for spawning.</p>')
  expect(geophagus.t).toBe('<p>Loài này đẻ trứng lộ thiên, đẻ lên rễ cây hoặc đá.</p>')
  const compsaraia = part('compsaraia-samueli', 'diet', 'glaser', 'vi')
  expect(compsaraia.en?.fixed).toBe(true)
  expect(compsaraia.en?.html).toBe('<p>The fish are fed with Tubifex and small feeder fish (Tanichthys).</p>')
  expect(compsaraia.t).toBe('<p>Cá được cho ăn trùng chỉ và cá mồi nhỏ (cá kim tơ, Tanichthys).</p>')
  expect(part('compsaraia-samueli', 'diet', 'glaser', 'id').t).toBe('<p>Ikan ini diberi pakan cacing sutra dan ikan kecil sebagai pakan hidup (Tanichthys).</p>')
  expect(part('compsaraia-samueli', 'diet', 'glaser', 'th').t).toBe('<p>ปลาชนิดนี้ได้รับอาหารเป็นไส้เดือนน้ำ (Tubifex) และปลาเล็กที่ใช้เป็นอาหาร (Tanichthys)</p>')
})

// GBIF's fuzzy matches made a catfish page a tube worm's (Brochis arcuata → Ditrupa arietina, Sabellida), and its exact
// Mollienisia, a moth's genus, gave a molly page a moth's family (Noctuidae). The engine now takes a match only of an animal
// the page's group can be (gbif.ts pageTaxon). This holds each fish or shrimp page's order to its group; "other" and
// "snails", too many orders to name, are held by that class check alone. The two above are folded (page-folds.ts). The
// table is the engine's own (gbif.ts GROUP_ORDERS), which places a new page by it (pageGroup). A spiny eel filed with the
// loaches went to "other" with the order's 16 other pages (the chief of staff, 14 Nov 2026).
test('every species page\'s order fits its group', () => {
  const root = fileURLToPath(new URL('../../../content/species', import.meta.url))
  const off = readdirSync(root).filter(id => {
    const e = JSON.parse(readFileSync(join(root, id, 'entity.json'), 'utf8')) as { group: string; order: string }
    return GROUP_ORDERS[e.group] !== undefined && !GROUP_ORDERS[e.group]!.includes(e.order)
  })
  expect(off.sort()).toEqual([])
})

// The chief of staff, 22 Nov 2026: a page's group is one the engine accepts (gbif.ts GROUPS), each of which the site names
// in every served language (apps/site/test/labels.test.ts), so a run whose page has any other fails here before it
// publishes. Three groups the site had no name for printed "characins: 8 loài, cách nuôi" as a group page's title.
test('every species page is in a group the engine accepts', () => {
  const root = fileURLToPath(new URL('../../../content/species', import.meta.url))
  const off = readdirSync(root).flatMap(id => {
    const { group } = JSON.parse(readFileSync(join(root, id, 'entity.json'), 'utf8')) as { group: string }
    return GROUPS.includes(group) ? [] : [`${id}: ${group}`]
  })
  expect(off.sort()).toEqual([])
})

// The chief of staff, 2026-11-13: the skunk cory's text under a tube worm's name ends as one page with its fish's, the
// worm's address forwarding there with the worm's name in neither its note nor search; Spruce Pets' molly article, about
// several species, gives "Cá molly" nothing but its forwarded address; the torrent catfish is under its own name. And the
// engine's record of GBIF's answers keeps none a person found wrong (gbif.ts MISMATCHED).
test('the pages filed under another animal are each their fish\'s, and GBIF\'s wrong answers are gone from the record', () => {
  const content = fileURLToPath(new URL('../../../content', import.meta.url))
  const page = (id: string) => ({ e: JSON.parse(readFileSync(join(content, 'species', id, 'entity.json'), 'utf8')), vi: JSON.parse(readFileSync(join(content, 'species', id, 'vi.json'), 'utf8')) as Translation })
  for (const id of ['ditrupa-arietina', 'mollienisia', 'liobagrus-chenghaiensis']) expect(existsSync(join(content, 'species', id)), id).toBe(false)
  const skunk = page('corydoras-arcuatus')
  expect(skunk.e.sections.map((x: { source: string }) => x.source)).toEqual(expect.arrayContaining(['seriouslyfish', 'planetcatfish']))
  expect(skunk.e.lNumber).toBe('C020')
  expect(skunk.vi.redirectFrom).toEqual(expect.arrayContaining([{ slug: 'ca-ditrupa-arietina', name: '' }]))
  expect(JSON.stringify(skunk)).not.toMatch(/ditrupa arietina|Cá Ditrupa/i)
  const molly = page('poecilia-sphenops')
  expect(molly.vi.redirectFrom).toEqual(expect.arrayContaining([{ slug: 'ca-molly-bryophila', name: 'Các loài cá molly' }]))
  expect(molly.e.sections.some((x: { sourceUrl: string }) => x.sourceUrl.includes('the-mollie'))).toBe(false)
  expect([page('liobagrus-chengduensis').e.scientificName, page('liobagrus-chengduensis').vi.slug]).toEqual(['Liobagrus chengduensis', 'ca-tre-suoi-thanh-do'])
  const record = JSON.parse(readFileSync(fileURLToPath(new URL('../../../engine-state/_gbif-names.json', import.meta.url)), 'utf8')) as Record<string, unknown>
  expect(Object.keys(MISMATCHED).filter(k => k in record)).toEqual([])
})

// Names a person found are another fish's (alt-names.ts NOT_ITS: Boraras merah's "Chili rasbora", and the chief of staff's
// ten of 2026-11-13) are on none of those pages, in any language: the sweep's cleaner takes them off each cycle.
test('no page keeps another fish\'s name a person found on it', () => {
  const root = fileURLToPath(new URL('../../../content/species', import.meta.url))
  const left: string[] = []
  for (const id of readdirSync(root)) {
    const e = JSON.parse(readFileSync(join(root, id, 'entity.json'), 'utf8')) as { scientificName: string }
    const off = NOT_ITS[e.scientificName]
    if (!off) continue
    for (const f of readdirSync(join(root, id)).filter(f => f !== 'entity.json' && f.endsWith('.json'))) {
      const t = JSON.parse(readFileSync(join(root, id, f), 'utf8')) as Translation
      for (const n of t.altNames ?? []) if (off.some(x => altKey(x.name) === altKey(n))) left.push(`${id}/${f}: ${n}`)
    }
  }
  expect(left).toEqual([])
})

// A mend of 14 Nov made the fire-bellied toad guide say of every tank built for toads what its video says of one tank.
// The chief of staff, 15 Nov: held by hand until the sentence-only mend cuts that line. The hold names the guide as its
// folder does, and every language the guide has is held with it, so the site's build leaves it out.
test('the fire-bellied toad guide is held by hand in every language it has', () => {
  const id = 'youtube-UkkP80wMn_s'
  const byHand = JSON.parse(readFileSync(fileURLToPath(new URL('../../../engine-state/held-by-hand.json', import.meta.url)), 'utf8')) as Record<string, { checks: string[]; at: string }>
  const hold = { checks: ['source'], at: '2026-11-15' }
  expect(byHand[`guides/${id}`]).toMatchObject(hold)
  const dir = fileURLToPath(new URL(`../../../content/guides/${id}`, import.meta.url))
  const langs = readdirSync(dir).filter(f => f !== 'entity.json' && f.endsWith('.json'))
  expect(langs).toContain('vi.json')
  for (const f of langs) expect((JSON.parse(readFileSync(join(dir, f), 'utf8')) as Translation).held, f).toEqual(hold)
})

// The chief of staff, 17 Nov 2026: three pages a foreign seller's products or medicines make up go off for good. The
// shopping list goes to the guides list, the iron fertiliser to the guide on choosing a fertiliser, and the quarantine video
// built on three medicines sold abroad to our general quarantine guide. Each target is a page and stays.
test('the two kits and the quarantine video are off for good, each to the page it names', () => {
  expect(retiredTo('aquariumcoop-blogs-aquarium-aquarium-shopping-list')).toBe('guides')
  const want = {
    'aquariumcoop-blogs-aquarium-iron-fertilizer': 'aquariumcoop-blogs-aquarium-which-aquatic-fertilizer-is-right-for-you',
    'youtube-LrRhfOYfXns': 'aquatome-cach-ly-ca-moi-mua-be-cach-ly-va-quy-trinh',
  }
  for (const [id, target] of Object.entries(want)) {
    expect(retiredTo(id), id).toEqual({ kind: 'guides', id: target })
    expect(retiredTo(target), target).toBeUndefined()
    expect(existsSync(fileURLToPath(new URL(`../../../content/guides/${target}/vi.json`, import.meta.url))), target).toBe(true)
  }
})

// The Writing Lead's answer of 15 Nov 2026 on 60 findings in 17 held video guides (the source talking, units, prices),
// fixed by hand: each guide is bodyFixed, and the pond guide's FAQ faqFixed, so no run takes a fix back. Each line is in
// test/fixtures/held-video-fixes.json: what went, and what stands in its place.
const handFixesHold = (fixture: string, prefix = 'youtube-', lang = 'vi') => {
  const root = fileURLToPath(new URL('../../../content/guides', import.meta.url))
  const fixes = JSON.parse(readFileSync(fileURLToPath(new URL(`./fixtures/${fixture}`, import.meta.url)), 'utf8')) as Record<string, { in: 'body' | 'summary' | 'faq' | 'faqQ'; gone?: string; now?: string }[]>
  for (const [id, edits] of Object.entries(fixes)) {
    const t = JSON.parse(readFileSync(join(root, `${prefix}${id}`, `${lang}.json`), 'utf8')) as { body: string; bodyFixed?: boolean; summary?: string[]; faq?: { q: string; a: string }[]; faqFixed?: boolean }
    expect(t.bodyFixed, id).toBe(true)
    const text = { body: t.body, summary: (t.summary ?? []).join('\n'), faq: (t.faq ?? []).map(q => q.a).join('\n'), faqQ: (t.faq ?? []).map(q => q.q).join('\n') }
    for (const e of edits) {
      if (e.in === 'faq' || e.in === 'faqQ') expect(t.faqFixed, id).toBe(true)
      if (e.gone) expect(text[e.in], `${id}: ${e.gone}`).not.toContain(e.gone)
      if (e.now) expect(text[e.in], `${id}: ${e.now}`).toContain(e.now)
    }
  }
}
test('the hand fixes to the 17 held video guides hold: each cut line is gone, each rewrite or care fact put back is there', () => handFixesHold('held-video-fixes.json'))

// Wed 23 Dec, H3: the betta care guide's credited study table changes all the water each day of a treatment (rule line 97:
// 100% empties the tank), so the line before it names the heater and the filter (line 110), in each language's ruled words
// (test/fixtures/hand-empty-h3-{vi,id,ms,th}-1223.json; the Thai page is held).
test('the betta care guide\'s hand line before its 100% water changes names the heater and the filter, in four languages', () => {
  handFixesHold('hand-empty-h3-vi-1223.json', '')
  handFixesHold('hand-empty-h3-id-1223.json', '', 'id')
  handFixesHold('hand-empty-h3-ms-1223.json', '', 'ms')
  handFixesHold('hand-empty-h3-th-1223.json', '', 'th')
})

// Thu 24 Dec, the hand draft after H3: a planted-tank video guide's makers' table changes all the water the day after set
// and again on a schedule (Dennerle's row), so the line before the tip that leads into it unplugs the filter, and the
// skimmer where there is one, each time at that level (rule lines 77, 81, 97, 110; test/fixtures/hand-table-o5ku-vi-1224.json).
test('the planted-tank tips guide\'s line before its makers\' table unplugs the filter at each full change', () => {
  handFixesHold('hand-table-o5ku-vi-1224.json', '')
})
// The same day: the Indonesian, Malay and Thai summary items and answers that order a change of half the water or more
// carry their body's heater line, as the Vietnamese ones do since 23 Dec (the English rule's lines 48, 66, 164 d;
// test/fixtures/hand-water-h2b-{id,ms,th}-1224.json).
test('the water lines hold in the marked Indonesian, Malay and Thai summaries and answers', () => {
  handFixesHold('hand-water-h2b-id-1224.json', '', 'id')
  handFixesHold('hand-water-h2b-ms-1224.json', '', 'ms')
  handFixesHold('hand-water-h2b-th-1224.json', '', 'th')
})

// Thu 24 Dec: the bacteria guide names a skimmer only in a maker's recipe ("switch off UV, skimmer and ozone"), so a surface
// skimmer the tank may have (rule lines 101, 104, 125), and its emergency change is capped at 50%, which reaches half: its body
// and its summary item unplug the skimmer under its case in a sentence of its own after the heater's, in four languages (the
// chief of staff's hand form; test/fixtures/hand-skimmer-bacteria-{vi,id,ms,th}-1224.json).
test('the bacteria guide\'s emergency change unplugs the skimmer under its case, in its body and its summary', () => {
  handFixesHold('hand-skimmer-bacteria-vi-1224.json', '')
  handFixesHold('hand-skimmer-bacteria-id-1224.json', '', 'id')
  handFixesHold('hand-skimmer-bacteria-ms-1224.json', '', 'ms')
  handFixesHold('hand-skimmer-bacteria-th-1224.json', '', 'th')
})

// 20 Dec 2026 (the Photo Sourcing lead's reader): a video guide called its jewel cichlids "cá hồng két châu Phi", a parrot cichlid's
// word that no page of ours gives a Hemichromis. They take the species page's own other name, "cá hồng ngọc châu Phi"
// (hemichromis-bimaculatus), in the summary, the body and a question (test/fixtures/jewel-name-1220.json).
test('a video guide calls its jewel cichlids by the name the site gives them, not a parrot cichlid\'s', () => {
  handFixesHold('jewel-name-1220.json')
  // The site puts a part's figure under the body heading of the same text (apps/site/src/lib/video.ts), so the figure follows.
  const e = JSON.parse(readFileSync(fileURLToPath(new URL('../../../content/guides/youtube-4PqiPjmQYPo/entity.json', import.meta.url)), 'utf8')) as GuideEntity
  const heads = (e.video?.figures ?? []).map(f => f.heading)
  expect(heads).toContain('Cá hồng ngọc châu Phi đẻ trong bể mới')
  expect(heads.join('\n')).not.toContain('hồng két')
})

// 20 Dec 2026 (the chief of staff: the plain backlog is Page Recovery's count of record, 62 Vietnamese texts waiting): the unplug
// form's thirty-second Vietnamese batch. Twelve Vietnamese texts had a one-line care order to clean a filter, change its media, flush
// its sludge or add fine floss, or the right way to wash it in tank water, with no line anywhere on the page
// (test/fixtures/unplug-batch32-1220.json).
test('twelve more Vietnamese guides say to unplug a filter before a care order cleans it or changes its media', () => {
  handFixesHold('unplug-batch32-1220.json', '')
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/unplug-batch32-1220.json', import.meta.url)), 'utf8')) as Record<string, unknown>
  expect(Object.keys(fixture)).toHaveLength(12)
})

// 19 Dec 2026 (the chief of staff): the unplug form's first batch from Page Recovery's sheet. Fifteen guides had a hand take
// out, open or wash a filter, a pump or a lamp with its own plug on a running tank, or put media into a running filter, with
// nothing said about its power: each such step now says "Rút phích {thiết bị} trước khi {việc}." Two of them drain half the water
// or more from a tank with a heater whose place isn't said, and say the bared-heater sentence right before that step
// (test/fixtures/unplug-batch1-1219.json).
test('fifteen guides say to unplug a device before a hand takes it out, opens it or washes it', () => {
  handFixesHold('unplug-batch1-1219.json', '')
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/unplug-batch1-1219.json', import.meta.url)), 'utf8')) as Record<string, unknown>
  expect(Object.keys(fixture)).toHaveLength(15)
})

// 20 Dec 2026 (the chief of staff: the plain backlog is Page Recovery's count of record, 62 Vietnamese texts waiting): the unplug
// form's thirty-third Vietnamese batch. Eleven Vietnamese texts had a hand wash a filter's bio balls or floss, change its carbon,
// take its Purigen out to regenerate, put peat or bio balls in, look inside a canister, or a one-line order to clean a filter or a
// powerhead, with no line anywhere on the page (test/fixtures/unplug-batch33-1220.json).
test('eleven more Vietnamese guides say to unplug a filter or powerhead before its media are washed, changed or put in', () => {
  handFixesHold('unplug-batch33-1220.json', '')
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/unplug-batch33-1220.json', import.meta.url)), 'utf8')) as Record<string, unknown>
  expect(Object.keys(fixture)).toHaveLength(11)
})

// 19 Dec 2026 (the chief of staff): the unplug form's third batch, Page Recovery's batch 07 and every other step of the kind in
// those six guides: a hand lines or rinses a filter's floss, takes chemical media out, lifts out a pump-driven bottle, changes a
// UV lamp's bulb or a filter's cartridge, each now after "Rút phích {thiết bị} trước khi {việc}."
// (test/fixtures/unplug-batch3-1219.json).
test('six more guides say to unplug a filter, a pump or a UV lamp before a hand opens it, takes it out or changes its parts', () => {
  handFixesHold('unplug-batch3-1219.json', '')
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/unplug-batch3-1219.json', import.meta.url)), 'utf8')) as Record<string, unknown>
  expect(Object.keys(fixture)).toHaveLength(6)
})

// 20 Dec 2026 (the chief of staff: the plain backlog is Page Recovery's count of record, 62 Vietnamese texts waiting): the unplug
// form's thirty-fourth Vietnamese batch. Thirteen Vietnamese texts had a hand take a donor filter's media or sponge out, put coral
// rubble, nitrate pads or a plant's roots in a filter, change its pads or sponge, open a canister, wash a filter on a schedule,
// or drain most of the water with the filter left running, with no line anywhere on the page
// (test/fixtures/unplug-batch34-1220.json).
test('thirteen more Vietnamese guides say to unplug a filter before its media come out, go in or are changed, or the water goes down', () => {
  handFixesHold('unplug-batch34-1220.json', '')
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/unplug-batch34-1220.json', import.meta.url)), 'utf8')) as Record<string, unknown>
  expect(Object.keys(fixture)).toHaveLength(13)
})

// 19 Dec 2026 (the chief of staff): the unplug form in Indonesian, second draft, its fills written by a fresh Indonesian keeper and
// read by another. Six Indonesian texts had a hand rinse a canister's media, open it when the power comes back, clean its impeller,
// rinse a filter's media, change its floss or take carbon out, with nothing said of its power; two that lower the water to half or
// change half or more, in guides that name a heater, carry the bared-heater sentence (test/fixtures/unplug-id2-1219.json).
test('six more Indonesian guides say to unplug a filter or a heater before a hand opens it, rinses its media or the water goes down', () => {
  handFixesHold('unplug-id2-1219.json', '', 'id')
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/unplug-id2-1219.json', import.meta.url)), 'utf8')) as Record<string, unknown>
  expect(Object.keys(fixture)).toHaveLength(6)
})

// 20 Dec 2026 (the chief of staff: the plain backlog is Page Recovery's count of record, 62 Vietnamese texts waiting): the unplug
// form's thirty-fifth Vietnamese batch, the last of the 62. Fourteen Vietnamese texts had a hand take a donor filter's media out,
// put coral rubble, carbon, peat, floss or plants in a filter, swap a dead heater, or order big water changes with a heater in
// the tank, with no line anywhere on the page (test/fixtures/unplug-batch35-1220.json).
test('fourteen more Vietnamese guides say to unplug a filter or heater before media go in or come out, or the water goes down', () => {
  handFixesHold('unplug-batch35-1220.json', '')
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/unplug-batch35-1220.json', import.meta.url)), 'utf8')) as Record<string, unknown>
  expect(Object.keys(fixture)).toHaveLength(14)
})

// 19 Dec 2026 (the chief of staff): the unplug form in Indonesian, third draft, its fills written by a fresh Indonesian keeper and
// read by another. Six Indonesian texts had a hand add or wash a filter's floss, change a UV bulb, put coral into a filter or take
// carbon out, empty a canister when the power comes back, or swap a dead heater, with nothing said of its power; the not-eating
// guide's changes of half the water or more carry the bared-heater sentence (test/fixtures/unplug-id3-1219.json).
test('six more Indonesian guides say to unplug a filter, a UV lamp or a heater before a hand opens it or the water goes down', () => {
  handFixesHold('unplug-id3-1219.json', '', 'id')
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/unplug-id3-1219.json', import.meta.url)), 'utf8')) as Record<string, unknown>
  expect(Object.keys(fixture)).toHaveLength(6)
})

// 20 Dec 2026 (the chief of staff: then the sort of the doubtful places on re-read pages): the unplug form's thirty-sixth
// Vietnamese batch. Ten Vietnamese texts had a sorbent regenerated, carbon reused unrinsed, a canister's foam rinsed each month,
// a filter taken back from another tank, a whole system cleaned, old media taken out, a tank drained dry with its filter running,
// a heater soaked in bleach, or a pump's inlet mended, with no line covering it; the filter-move video's summary and answer widen
// their line to name the move back, first in each (test/fixtures/unplug-batch36-1220.json; batch 16's rows follow the widened line).
test('ten more Vietnamese guides say to unplug a filter, heater or pump before media come out, a soak, a repair or a drain', () => {
  handFixesHold('unplug-batch36-1220.json', '')
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/unplug-batch36-1220.json', import.meta.url)), 'utf8')) as Record<string, unknown>
  expect(Object.keys(fixture)).toHaveLength(10)
})

// 19 Dec 2026 (the chief of staff): the unplug form in Indonesian, fourth draft, its fills written by a fresh Indonesian keeper
// and read by another. Eight Indonesian texts had a hand take a filter out, clean a pump's impeller chamber, take carbon out or
// put it back, or change a lamp, or a one-line order to clean the filter, with nothing said of its power; a change of at least
// half the water carries the bared-heater sentence. Two earlier places move out of a source's words (the placement read), so the
// second draft's fixture follows them (test/fixtures/unplug-id4-1219.json).
test('eight more Indonesian guides say to unplug a filter, a pump, a lamp or a heater before a hand opens it or the water goes down', () => {
  handFixesHold('unplug-id4-1219.json', '', 'id')
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/unplug-id4-1219.json', import.meta.url)), 'utf8')) as Record<string, unknown>
  expect(Object.keys(fixture)).toHaveLength(8)
})

// 20 Dec 2026 (the chief of staff: then the sort of the doubtful places on re-read pages): the unplug form in Malay, sixth
// draft. The fungus guide's mistake of leaving the carbon filter running through a treatment (an act skipped: ours the item's
// last sentence), and the mass-deaths guide's whole system cleaned for old tank syndrome, in the body and answer 3
// (test/fixtures/unplug-ms6-1220.json).
test('two more Malay guides say to unplug the filter before the carbon comes out or the whole system is cleaned', () => {
  handFixesHold('unplug-ms6-1220.json', '', 'ms')
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/unplug-ms6-1220.json', import.meta.url)), 'utf8')) as Record<string, unknown>
  expect(Object.keys(fixture)).toHaveLength(2)
})

// 19 Dec 2026 (the chief of staff, the piles ruling of 14:41 and Page Recovery's second places): the unplug form in Indonesian,
// fifth draft. Eight Indonesian texts had a hand rinse or clean a filter or its media, change its carbon, swap a dead heater or
// rinse a canister and its impeller when the power comes back, with nothing said of its power; a credited 50% change in a guide
// that names a heater carries the bared-heater sentence, and the gill-flukes guide's emptied tank the filter-alone sentence
// (test/fixtures/unplug-id5-1219.json). Each id.json is bodyFixed, and faqFixed where an answer is filled.
test('eight more Indonesian guides say to unplug a filter or a heater before a hand cleans it, changes it or the water goes down', () => {
  handFixesHold('unplug-id5-1219.json', '', 'id')
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/unplug-id5-1219.json', import.meta.url)), 'utf8')) as Record<string, unknown>
  expect(Object.keys(fixture)).toHaveLength(8)
})

// 19 Dec 2026 (the chief of staff, 20:37): the unplug form in Indonesian, sixth draft, Page Recovery's plain, borderline and
// whole-read rows for pages that already carry a line. A later step on another occasion says it again: a step for when the power is
// back, a maintenance item with its own time or condition, the right way told beside a mistake, a schedule or a frame where the
// sources differ, an old lamp changed, the media arranged or a pad offered, and each summary item and answer that orders such a step
// (test/fixtures/unplug-id6-1219.json). Each id.json is bodyFixed, and faqFixed where an answer is filled.
test('seven more Indonesian guides say to unplug a filter, pump or lamp at each later step that opens it, washes it or changes its media', () => {
  handFixesHold('unplug-id6-1219.json', '', 'id')
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/unplug-id6-1219.json', import.meta.url)), 'utf8')) as Record<string, unknown>
  expect(Object.keys(fixture)).toHaveLength(7)
})

// 20 Dec 2026 (the chief of staff, the whole read's borderlines sorted in, a guide's own unplug held to the four tests, acts on a
// plugged device during a power cut, and the pH page's mistake item mended): the unplug form in Indonesian, seventh draft. Eleven
// Indonesian texts had a hand take media from another tank's filter, move a spare filter, take Purigen or carbon out, change a
// sponge, floss or chemical media on its own condition, arrange a canister's media, or take a filter or its media out during a cut,
// with no line covering it; four mistakes that skip the act end on ours (test/fixtures/unplug-id7-1219.json). Id batch 3's row for
// the pH page now holds the mended item.
test('eleven more Indonesian guides say to unplug a filter or canister before its media come out, are changed or arranged', () => {
  handFixesHold('unplug-id7-1219.json', '', 'id')
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/unplug-id7-1219.json', import.meta.url)), 'utf8')) as Record<string, unknown>
  expect(Object.keys(fixture)).toHaveLength(11)
})

// 19 Dec 2026 (the chief of staff): the unplug form's sixth batch, Page Recovery's batch 10 (its Vietnamese rows) and every other step
// of the kind in those five guides: a hand opens a hang-on's lid, stuffs floss into a canister, or takes a sponge out of a running
// filter, each now with "Rút phích {thiết bị} trước khi {việc}."; and a tank drained to plant, with a heater, carries the
// bared-heater sentence (test/fixtures/unplug-batch6-1219.json).
test('five more guides say to unplug a filter before a hand opens it or takes its sponge out, and one the heater before draining', () => {
  handFixesHold('unplug-batch6-1219.json', '')
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/unplug-batch6-1219.json', import.meta.url)), 'utf8')) as Record<string, unknown>
  expect(Object.keys(fixture)).toHaveLength(5)
})

// The Writing Lead's eight live sentences of 20 Nov 2026 on six video guides, each checked against the video's own words,
// put in by hand as written: four that could cost fish (fish added the next day, the first water change, the bag left
// to warm, the new shrimp colony) and four that said more than the video; and the nano tank's summary line, which made
// its one tank a rule. Each guide is bodyFixed, which keeps its summary too, and the self-balancing tank's FAQ faqFixed,
// so no run takes them back (test/fixtures/mend-fixes-1120.json).
test("the Writing Lead's eight sentences of 20 Nov hold on their six guides", () => handFixesHold('mend-fixes-1120.json'))

// 20 Dec 2026 (the chief of staff: then the 24 not shown): the unplug form on Thai texts not shown on the site. Three held texts
// from Page Recovery's list: the white-faeces guide, the cloudy-water guide and the filter-choosing guide; the two mistake-item
// rows wait on the chief of staff (test/fixtures/unplug-notshown-th-1220.json).
test('three Thai texts not shown on the site say to unplug the filter before its carbon or media come out, go in or are washed', () => {
  handFixesHold('unplug-notshown-th-1220.json', '', 'th')
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/unplug-notshown-th-1220.json', import.meta.url)), 'utf8')) as Record<string, unknown>
  expect(Object.keys(fixture)).toHaveLength(3)
})

// 19 Dec 2026 (the chief of staff, the Thai gate): the unplug form in Thai, third draft, its fills written by a fresh Thai keeper
// and read by another (the chief of staff, 12:05). Three Thai texts lower the water to half or change half of it with a named
// heater, wash filter media, replace a broken heater, or wash a canister and its impeller when the power is back, with nothing
// said of power (test/fixtures/unplug-th3-1219.json). Each th.json is bodyFixed, the surface-breathing guide's faqFixed too.
test('three more Thai guides say to unplug a heater or a filter before the water goes down or a hand takes it out or washes it', () => {
  handFixesHold('unplug-th3-1219.json', '', 'th')
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/unplug-th3-1219.json', import.meta.url)), 'utf8')) as Record<string, unknown>
  expect(Object.keys(fixture)).toHaveLength(3)
})

// 20 Dec 2026 (the chief of staff: then the 24 not shown, and ruling (fc)): the unplug form on Indonesian texts not shown on the
// site. Three held texts from Page Recovery's list: the white-faeces guide, the cloudy-water guide (an act skipped, ours last) and
// the filter-choosing guide, whose power-cut soak under its own condition takes a line (test/fixtures/unplug-notshown-id-1220.json).
test('three Indonesian texts not shown on the site say to unplug the filter before its carbon or media come out, go in or are rinsed', () => {
  handFixesHold('unplug-notshown-id-1220.json', '', 'id')
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/unplug-notshown-id-1220.json', import.meta.url)), 'utf8')) as Record<string, unknown>
  expect(Object.keys(fixture)).toHaveLength(3)
})

// 19 Dec 2026 (the chief of staff): the unplug form in Thai, fifth draft, its fills written by a fresh Thai keeper and read by
// another. Five Thai texts had a hand wash a filter or its floss, put carbon, sponge or floss into a filter, take a UV lamp out or
// change its bulb, take media from another tank's running filter, or empty a filter when the power comes back, with nothing said
// of its power (test/fixtures/unplug-th5-1219.json).
test('five more Thai guides say to unplug a filter or a UV lamp before a hand opens it, washes it or puts media in', () => {
  handFixesHold('unplug-th5-1219.json', '', 'th')
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/unplug-th5-1219.json', import.meta.url)), 'utf8')) as Record<string, unknown>
  expect(Object.keys(fixture)).toHaveLength(5)
})

// 19 Dec 2026 (the chief of staff): the keeper in a guide's video has one name, "người nuôi trong bài" where a text first
// says who it is, then "người nuôi". Ten guides said it short before it was said in full, or had a second name for the same
// person; one spoke of earlier episodes the reader never saw (test/fixtures/one-name-1219.json). Each body is guarded.
test('ten video guides name their keeper in full first, and by one name', () => {
  handFixesHold('one-name-1219.json')
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/one-name-1219.json', import.meta.url)), 'utf8')) as Record<string, unknown>
  expect(Object.keys(fixture)).toHaveLength(10)
  for (const id of Object.keys(fixture)) {
    const t = JSON.parse(readFileSync(fileURLToPath(new URL(`../../../content/guides/youtube-${id}/vi.json`, import.meta.url)), 'utf8')) as { body: string; summary: string[]; faq: { q: string; a: string }[] }
    // The summary stands above the text on the page, and the reader check reads it after: each says it in full first, and so do the answers.
    for (const text of [t.body, t.summary.join('\n'), t.faq.map(f => `${f.q}\n${f.a}`).join('\n')]) {
      const first = /người nuôi(?: trong bài)?/iu.exec(text)?.[0]
      if (first) expect(first, id).toMatch(/trong bài$/u)
      // "Một số người set bể" is some keepers, not this one.
      expect(text, id).not.toMatch(/(?<!một số )người set bể|người làm hồ|chủ bể/iu)
    }
  }
})

// 19 Dec 2026 (the chief of staff, ruling cc and the gate of 11:09): the unplug form in Indonesian, "Cabut steker {alat} sebelum
// {tindakan}.", first draft, its fills written by a fresh Indonesian keeper. Five Indonesian texts had a hand clean a pump's
// impeller, take carbon out of a filter, rinse a filter's sponge or take media from a running filter, with nothing said of power;
// one also changes 30–50% of a heated tank's water (test/fixtures/unplug-id1-1219.json). Each id.json is bodyFixed.
test('five Indonesian guides say to unplug a pump or a filter before a hand opens it, washes it or takes media out', () => {
  handFixesHold('unplug-id1-1219.json', '', 'id')
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/unplug-id1-1219.json', import.meta.url)), 'utf8')) as Record<string, unknown>
  expect(Object.keys(fixture)).toHaveLength(5)
})

// 19 Dec 2026 (the chief of staff): the unplug form's second batch from Page Recovery's sheet. Four guides had a hand take out,
// open or wash a pump or a filter with its own plug on a running tank: a bottle filter built round a pump, an internal filter
// stuffed with floss while it clears the water (unplugged before, plugged in after, as ruled for the sponge on a motor filter),
// a pond pump washed, carbon taken out of a filter. The last also changes 30–50% of a heated tank's water and says the
// bared-heater sentence right before that step (test/fixtures/unplug-batch2-1219.json).
test('four more guides say to unplug a device before a hand takes it out, opens it or washes it', () => {
  handFixesHold('unplug-batch2-1219.json', '')
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/unplug-batch2-1219.json', import.meta.url)), 'utf8')) as Record<string, unknown>
  expect(Object.keys(fixture)).toHaveLength(4)
})

// 19 Dec 2026 (the chief of staff): the unplug form's fifth batch, Page Recovery's batch 09 inside the edge and every other step
// of the kind in those five guides: a hand takes carbon or media out of a filter or puts it back, rinses a filter, takes out a
// heater or a pump, each now with "Rút phích {thiết bị} trước khi {việc}."; and three big water changes in a guide that names a
// heater carry the bared-heater sentence right before them (test/fixtures/unplug-batch5-1219.json). The sick-fish guide's row
// waits: its text names three medicines sold abroad, and a text a person fixed may not.
test('five more guides say to unplug a filter, a pump or a heater before a hand takes it or its media out, and one the heater before big water changes', () => {
  handFixesHold('unplug-batch5-1219.json', '')
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/unplug-batch5-1219.json', import.meta.url)), 'utf8')) as Record<string, unknown>
  expect(Object.keys(fixture)).toHaveLength(5)
})

// 19 Dec 2026 (the chief of staff): the unplug form's fourth batch, Page Recovery's batch 08 and every other step of the kind in
// those six guides: a hand cleans a skimmer's tray, takes a filter out to soak or move it, lifts out a bottle on a powerhead,
// takes a cartridge from a running filter or a box of pumps out, each now with "Rút phích {thiết bị} trước khi {việc}."
// (test/fixtures/unplug-batch4-1219.json).
test('six more guides say to unplug a filter, a skimmer or a pump before a hand takes it out or opens it', () => {
  handFixesHold('unplug-batch4-1219.json', '')
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/unplug-batch4-1219.json', import.meta.url)), 'utf8')) as Record<string, unknown>
  expect(Object.keys(fixture)).toHaveLength(6)
})

// 19 Dec 2026 (the chief of staff): the unplug form's seventh batch, Page Recovery's batch 12 and batch 11's PVC tube, and the
// Vietnamese copies of the nano tank, the canister and the quarantine guide that the Thai second draft carries: a hand takes a lamp
// off, opens a hang-on to plant in it, lifts a pump out of its tube, opens a canister when the power comes back or to clean it,
// washes media or takes carbon out, each now with "Rút phích {thiết bị} trước khi {việc}." (test/fixtures/unplug-batch7-1219.json).
test('six more guides say to unplug a lamp, a filter or a pump before a hand takes it off, opens it or washes its media', () => {
  handFixesHold('unplug-batch7-1219.json', '')
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/unplug-batch7-1219.json', import.meta.url)), 'utf8')) as Record<string, unknown>
  expect(Object.keys(fixture)).toHaveLength(6)
})

// 19 Dec 2026 (the chief of staff): the unplug form's eighth batch, Page Recovery's batches 11 and 14: a hand moves an Eheim canister
// to another tank, changes a filter's floss or cleans its media, uses adsorbent in it or cleans a betta's filter, each now with
// "Rút phích {thiết bị} trước khi {việc}."; two weekly changes that reach half the water, in guides that name a heater, carry the
// bared-heater sentence; and the arowana's keepers' table loses the fill batch 1 put in its cell, so batch 1's fixture drops that
// row (test/fixtures/unplug-batch8-1219.json). That table's line stands before its lead-in (hand-lines-vi-1221.json).
test('five more guides say to unplug a filter or a heater before a hand moves it, changes its floss or the water goes down', () => {
  handFixesHold('unplug-batch8-1219.json', '')
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/unplug-batch8-1219.json', import.meta.url)), 'utf8')) as Record<string, unknown>
  expect(Object.keys(fixture)).toHaveLength(5)
})

// 19 Dec 2026 (the chief of staff): the unplug form's eleventh Vietnamese batch, its fills written by a fresh Vietnamese keeper
// and read by another. A hand shakes out a filter's floss, cleans a pump's impeller or its chamber, wipes or opens an air pump,
// puts media in or takes carbon out, changes a bulb or checks a lamp, or a one-line order cleans the filter or changes its
// media; where a source is credited, ours stands before its words (test/fixtures/unplug-batch11-1219.json).
test('eight more Vietnamese guides say to unplug a filter, a pump, an air pump or a lamp before a hand opens it or puts media in', () => {
  handFixesHold('unplug-batch11-1219.json', '')
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/unplug-batch11-1219.json', import.meta.url)), 'utf8')) as Record<string, unknown>
  expect(Object.keys(fixture)).toHaveLength(8)
})

// 19 Dec 2026 (the chief of staff): the unplug form's fourteenth Vietnamese batch, nine backlog texts that carry Page Recovery's
// waiting second places. A hand cleans a filter before a treatment, changes a bottle filter's floss on its pump or Maxi-Jet (a step
// that says "tắt bơm" keeps it and adds the unplug), puts carbon or Purigen in, rinses or changes a hang-on cartridge, takes a small
// or internal filter out, or moves a filter to another tank, in the text, its summary and its answers
// (test/fixtures/unplug-batch14-1219.json).
test('nine more Vietnamese guides say to unplug a filter or its pump before a hand cleans it, changes its media or takes it out', () => {
  handFixesHold('unplug-batch14-1219.json', '')
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/unplug-batch14-1219.json', import.meta.url)), 'utf8')) as Record<string, unknown>
  expect(Object.keys(fixture)).toHaveLength(9)
})

// 19 Dec 2026 (the chief of staff, 20:37: the plain misses are mended now, ahead of the act, which conforms under both drafts):
// the unplug form's twenty-third Vietnamese batch. Page Recovery's plain rows and the borderline places that sorted in, for seven
// pages that already carried a line: a later step on another occasion (a when-to-change list, a power-back step, a cartridge, a
// carbon change), a bulb in a credited prevention list, and a pump's schedule after a frame. The arowana keepers' table
// has none in its cell (batch 8's check): its line stands before its lead-in (test/fixtures/unplug-batch23-1219.json).
test('seven more Vietnamese guides say to unplug a filter, pump or lamp at each later step that opens it or changes its media', () => {
  handFixesHold('unplug-batch23-1219.json', '')
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/unplug-batch23-1219.json', import.meta.url)), 'utf8')) as Record<string, unknown>
  expect(Object.keys(fixture)).toHaveLength(7)
})

// 19 Dec 2026 (the chief of staff): the unplug form's seventeenth Vietnamese batch, backlog texts with Page Recovery's recorded rows.
// A hand moves a running filter to another tank, takes its sponge or media out for a new tank, squeezes its sponge, changes a
// canister's impeller, slides a canister out of its cabinet to clean it, or takes a sponge out before a water change; a teardown
// drained as low as it goes says to unplug the heater first, in the text, its summary and its answers
// (test/fixtures/unplug-batch17-1219.json).
test('nine more Vietnamese guides say to unplug a filter before a hand moves it or takes its media out, or a heater before a drain', () => {
  handFixesHold('unplug-batch17-1219.json', '')
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/unplug-batch17-1219.json', import.meta.url)), 'utf8')) as Record<string, unknown>
  expect(Object.keys(fixture)).toHaveLength(9)
})

// 19 Dec 2026 (the chief of staff): the unplug form's ninth batch, its fills written by a fresh Vietnamese keeper and read by
// another: the Vietnamese copies of the guides the Indonesian and Thai drafts carry. A hand washes a filter's media, takes carbon
// out, opens a filter when the power comes back or swaps a dead heater; changes that reach half carry the bared-heater sentence;
// where a step is credited to a source, our sentence stands before it (ruling ci, 12:47), so the not-eating guide's flowerhorn
// fills move out of that list and batch 5's fixture drops its two rows for them (test/fixtures/unplug-batch9-1219.json).
test('six more guides say to unplug a filter, a heater or a UV lamp before a hand opens it or the water goes down, before a source\'s step', () => {
  handFixesHold('unplug-batch9-1219.json', '')
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/unplug-batch9-1219.json', import.meta.url)), 'utf8')) as Record<string, unknown>
  expect(Object.keys(fixture)).toHaveLength(6)
})

// 19 Dec 2026 (the chief of staff): the unplug form's tenth Vietnamese batch, its fills written by a fresh Vietnamese keeper and
// read by another. A hand washes a filter or its media, puts carbon in or changes it, takes media from another tank's filter,
// empties a canister when the power comes back, or a one-line order says to clean the filter; a change of at least half the
// water carries the bared-heater sentence, and emptying the tank the filter's. Three earlier places move out of a source's
// words (the placement read), so batch 9's fixture follows them (test/fixtures/unplug-batch10-1219.json).
test('nine more Vietnamese guides say to unplug a filter or a heater before a hand opens it, puts media in or the water goes down', () => {
  handFixesHold('unplug-batch10-1219.json', '')
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/unplug-batch10-1219.json', import.meta.url)), 'utf8')) as Record<string, unknown>
  expect(Object.keys(fixture)).toHaveLength(9)
})

// 19 Dec 2026 (the chief of staff): the unplug form's sixteenth Vietnamese batch, backlog texts with Page Recovery's recorded rows.
// A hand moves a running filter to another tank or connects it there, takes a seasoned sponge out of another tank's filter or puts
// one in, takes a canister's media out before cleaning it, adds or changes floss, puts carbon or Purigen in, takes a heater, a UV
// light and a skimmer off to cool a tank, or cleans equipment after a treatment for black beard algae, in the text, its summary and
// its answers (test/fixtures/unplug-batch16-1219.json).
test('eight more Vietnamese guides say to unplug a filter or other equipment before a hand moves it, opens it or changes its media', () => {
  handFixesHold('unplug-batch16-1219.json', '')
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/unplug-batch16-1219.json', import.meta.url)), 'utf8')) as Record<string, unknown>
  expect(Object.keys(fixture)).toHaveLength(8)
})

// 19 Dec 2026 (the chief of staff, 20:37): the unplug form's twenty-fourth Vietnamese batch, Page Recovery's plain, borderline and
// whole-read rows for pages that already carry a line. A later step on another occasion says it again: a how-often section, a
// when-to-change list, the right way told beside a mistake, a step for when the power is back, another filter's own section, a way
// offered or a put-in offered, a weekly wash, and each summary item and answer that orders such a step. Ours goes ahead of the act,
// as its own sentence before a sentence that carries a soft word, a purpose or its own "trước khi"
// (test/fixtures/unplug-batch24-1219.json).
test('eight more Vietnamese guides say to unplug a filter or pump at each later step that opens it, washes it or changes its media', () => {
  handFixesHold('unplug-batch24-1219.json', '')
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/unplug-batch24-1219.json', import.meta.url)), 'utf8')) as Record<string, unknown>
  expect(Object.keys(fixture)).toHaveLength(8)
})

// 19 Dec 2026 (the chief of staff, the whole read's plain places, the borderlines sorted in and Page Recovery's re-read of
// cleared pages): the unplug form's twenty-seventh Vietnamese batch. Twelve Vietnamese texts had a hand wash a filter or change
// its pad or floss, put floss in, take a filter out of a running tank to move it, soak it or carry it, or open a hang-on to put
// plants in, in a step, a summary item or a way offered that no line covered (test/fixtures/unplug-batch27-1219.json).
test('twelve more Vietnamese guides say to unplug a filter or pump before a wash, a pad or floss change, or taking it out to move it', () => {
  handFixesHold('unplug-batch27-1219.json', '')
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/unplug-batch27-1219.json', import.meta.url)), 'utf8')) as Record<string, unknown>
  expect(Object.keys(fixture)).toHaveLength(12)
})

// Vietnamese batch 25 of the unplug form: Page Recovery's rows for eight more pages, the sump move and the impeller step whose next
// sentence pointed back at the act, and the lines that stood after their act or under "chỉ cần" moved ahead of it
// (test/fixtures/unplug-batch25-1219.json).
test('nine more Vietnamese guides say to unplug a filter, pump or UV lamp before the step that opens it, washes it or changes its media or bulb', () => {
  handFixesHold('unplug-batch25-1219.json', '')
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/unplug-batch25-1219.json', import.meta.url)), 'utf8')) as Record<string, unknown>
  expect(Object.keys(fixture)).toHaveLength(9)
})

// 20 Dec 2026 (the chief of staff, the borderlines sorted in, a guide's own unplug held to the four tests, and the fishy-smell
// page's line widened): the unplug form's twenty-ninth Vietnamese batch. Thirteen Vietnamese texts had a hand take media out of a
// running filter to seed a new tank or keep it alive through a cut, wash a sponge or change floss, take a skimmer off, put carbon
// in, or swap filters between tanks, in a step, a summary item, an answer or a way offered that no line covered: a time clause,
// a condition, "khi cần", or a guide's own unplug that names no device or holds only under its own condition
// (test/fixtures/unplug-batch29-1219.json).
test('thirteen more Vietnamese guides say to unplug a filter, pump or skimmer before media come out, a sponge is washed or floss changed', () => {
  handFixesHold('unplug-batch29-1219.json', '')
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/unplug-batch29-1219.json', import.meta.url)), 'utf8')) as Record<string, unknown>
  expect(Object.keys(fixture)).toHaveLength(13)
})

// 19 Dec 2026 (the chief of staff, the whole read's plain places and the borderlines sorted in): the unplug form's
// twenty-sixth Vietnamese batch. Twelve Vietnamese texts had a hand change a lamp's bulb, put media into a filter, wash a
// filter, a skimmer or a pond pump, or add pellets to a reactor's pump, in a step, a summary item or an answer that no line
// covered: a later step on another occasion, a way offered, the keeper's part of the work, or "dùng thêm" of a medium
// (test/fixtures/unplug-batch26-1219.json).
test('twelve more Vietnamese guides say to unplug a lamp, filter or pump before a bulb change, a wash or media put in', () => {
  handFixesHold('unplug-batch26-1219.json', '')
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/unplug-batch26-1219.json', import.meta.url)), 'utf8')) as Record<string, unknown>
  expect(Object.keys(fixture)).toHaveLength(12)
})

// 20 Dec 2026 (the chief of staff, the whole read's borderlines sorted in, and the chief's rulings on mistakes that skip an act
// and on when the guide's own unplug covers a later act): the unplug form's twenty-eighth Vietnamese batch. Thirteen
// Vietnamese texts had a hand take a filter or equipment out, take its media out, wash it, change or add its media, or clean
// it when the power is back, with no line covering it: a branch, a time marker, a credited or label advice, a due sentence, a
// mistake that skips the act, or a power-cut page whose own unplug a backup power source undoes
// (test/fixtures/unplug-batch28-1219.json).
test('thirteen more Vietnamese guides say to unplug a filter before its media come out, are washed or changed, or it is taken out', () => {
  handFixesHold('unplug-batch28-1219.json', '')
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/unplug-batch28-1219.json', import.meta.url)), 'utf8')) as Record<string, unknown>
  expect(Object.keys(fixture)).toHaveLength(13)
})

// 20 Dec 2026 (the chief of staff: the plain backlog is Page Recovery's count of record, 62 Vietnamese texts waiting): the unplug
// form's thirty-first Vietnamese batch. Eleven Vietnamese texts had a one-line order to clean a filter or change its media, a hang-on
// filter's pad pulled and its box tipped out, a canister carried off and opened, or a donor filter's sludge squeezed out, with no line
// anywhere on the page (test/fixtures/unplug-batch31-1220.json).
test('eleven more Vietnamese guides say to unplug a filter before a one-line order cleans it or changes its media', () => {
  handFixesHold('unplug-batch31-1220.json', '')
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/unplug-batch31-1220.json', import.meta.url)), 'utf8')) as Record<string, unknown>
  expect(Object.keys(fixture)).toHaveLength(11)
})

// 20 Dec 2026 (the chief of staff, the sample's and the whole read's places sorted in, a guide's own unplug held to the four tests,
// and the ruling that an act on a plugged device during a power cut takes a line): the unplug form's thirtieth Vietnamese batch.
// Nineteen Vietnamese texts had a hand wash a filter or change its media, scrub a heater, take a broken heater out, mend an air
// pump, take media out during a power cut or wash a filter when the power is back, with no line covering it: a branch, a time
// marker, a way offered or passed on, a mistake that skips the act, or a guide's own unplug that names no device
// (test/fixtures/unplug-batch30-1220.json).
test('nineteen more Vietnamese guides say to unplug a filter, heater, pump or air pump before media come out, a wash or a repair', () => {
  handFixesHold('unplug-batch30-1220.json', '')
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/unplug-batch30-1220.json', import.meta.url)), 'utf8')) as Record<string, unknown>
  expect(Object.keys(fixture)).toHaveLength(19)
})

// 19 Dec 2026 (the chief of staff): the unplug form's twelfth Vietnamese batch, with one pump row and one filter-alone row and
// Page Recovery's second places for its texts. A paludarium drained after its pumps' test run says to unplug them before the water
// goes down, and a dark start's tank emptied after three weeks says it of its filter. A hand cleans a pump hidden in the hardscape,
// cleans equipment after a blackout, changes, washes or adds a filter's media, takes carbon out for a treatment or puts it back, or a
// one-line order says to clean the filter; a maker's line that ends a treatment with all the water changed carries the filter's
// sentence before it (test/fixtures/unplug-batch12-1219.json).
test('eight more Vietnamese guides say to unplug a pump or a filter before a hand cleans it, changes its media or the water goes down', () => {
  handFixesHold('unplug-batch12-1219.json', '')
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/unplug-batch12-1219.json', import.meta.url)), 'utf8')) as Record<string, unknown>
  expect(Object.keys(fixture)).toHaveLength(8)
})

// 19 Dec 2026 (the chief of staff): the unplug form's twenty-first Vietnamese batch, Page Recovery's pump and filter-alone rows.
// Where a sump is drained, a tank's water goes down by a drain or a pump, or a tank is emptied, the step says first to unplug the
// return pump and skimmer, the wavemakers, the powerhead or the surface skimmer left running in that water, or the filter, after a
// step's own opener and never before it; a one-line order to wash a skimmer's sponge says it too
// (test/fixtures/unplug-batch21-1219.json).
test('nine more Vietnamese guides say to unplug a pump, skimmer or filter before the water goes down', () => {
  handFixesHold('unplug-batch21-1219.json', '')
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/unplug-batch21-1219.json', import.meta.url)), 'utf8')) as Record<string, unknown>
  expect(Object.keys(fixture)).toHaveLength(9)
})

// 21 Dec 2026 (the chief of staff): the dark-start guide says some tanks have a skimmer and some don't, so its line at the emptying
// opens on that case, and the step that sucks the last water out, an item of its own, carries the line too
// (test/fixtures/skimmer-vi-1221.json).
test('the dark-start guide says to unplug a skimmer, where the tank has one, at the emptying and at the last of the water', () => {
  handFixesHold('skimmer-vi-1221.json', '', 'vi')
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/skimmer-vi-1221.json', import.meta.url)), 'utf8')) as Record<string, unknown[]>
  expect(Object.values(fixture).flat()).toHaveLength(2)
})

// 19 Dec 2026 (the chief of staff): the unplug form's eighteenth Vietnamese batch, backlog texts with Page Recovery's recorded rows.
// A hand lifts a bottle filter out to rinse its media, takes media from a running tank's filter, pulls a powerhead's bottle off to
// change its floss, puts GFO into a canister or reactor or changes it, pours media back into a filter, takes a filter out for a
// substrate change, cleans a filter or equipment against staghorn algae or takes the media out and back, or unhooks a canister to
// carry it off or rinse its pad; where half the water or more goes out of a tank with a heater, the step says to unplug it first
// (test/fixtures/unplug-batch18-1219.json).
test('eight more Vietnamese guides say to unplug a filter before a hand opens it or changes its media, or a heater before the water goes', () => {
  handFixesHold('unplug-batch18-1219.json', '')
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/unplug-batch18-1219.json', import.meta.url)), 'utf8')) as Record<string, unknown>
  expect(Object.keys(fixture)).toHaveLength(8)
})

// 19 Dec 2026 (the chief of staff): the unplug form's twentieth Vietnamese batch, the backlog's last hand texts. A hand takes a sump's
// equipment off to move a tank, moves a seeded outside filter, takes media from an old filter, clears a running surface skimmer,
// takes one of two filters off, refills a bio-pellet bottle, cleans floss daily, takes carbon out for a treatment, or opens a filter
// as a maker advises; a 50% change with that skimmer still running says to unplug it first, in the text and its answers
// (test/fixtures/unplug-batch20-1219.json).
test('eight more Vietnamese guides say to unplug a filter, pump or skimmer before a hand moves it, clears it or changes its media', () => {
  handFixesHold('unplug-batch20-1219.json', '')
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/unplug-batch20-1219.json', import.meta.url)), 'utf8')) as Record<string, unknown>
  expect(Object.keys(fixture)).toHaveLength(8)
})

// 19 Dec 2026 (the chief of staff): the unplug form's thirteenth Vietnamese batch, the backlog texts that carry Page Recovery's
// waiting second places, and those of a guide already mended. A hand opens a running filter to seed a new one, moves a filter to
// another tank, lays or changes floss, takes carbon out or changes its pad, puts lava rock into a filter, takes off a running
// surface skimmer, or a one-line order says to clean the filter, in the text, its summary and its answers; where a label is
// credited, ours stands before its words (test/fixtures/unplug-batch13-1219.json).
test('nine more Vietnamese guides say to unplug a filter or a skimmer before a hand opens it, moves it or changes its media', () => {
  handFixesHold('unplug-batch13-1219.json', '')
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/unplug-batch13-1219.json', import.meta.url)), 'utf8')) as Record<string, unknown>
  expect(Object.keys(fixture)).toHaveLength(9)
})

// 19 Dec 2026 (the chief of staff): the unplug form's twenty-second Vietnamese batch. Four tanks emptied with their filter still
// running say first to unplug it, after a step's own opener and never before it; and seven earlier lines of ours that sat right
// after a softener ("chỉ cần rút phích", "nên rút phích", "chỉ việc rút phích") stand as sentences of their own, the guide's soft
// word back on the guide's own act. The earlier batches' fixtures follow the mended text (test/fixtures/unplug-batch22-1219.json).
test('nine more Vietnamese guides say to unplug a filter before a tank is emptied, and no line of ours sits under a softener', () => {
  handFixesHold('unplug-batch22-1219.json', '')
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/unplug-batch22-1219.json', import.meta.url)), 'utf8')) as Record<string, unknown>
  expect(Object.keys(fixture)).toHaveLength(9)
})

// 19 Dec 2026 (the chief of staff, "never optional"): a softener right before an unplug line ("chỉ cần rút phích", "nên rút
// phích") reads as optional, or as if unplugging were all there is to do; the rule's list is "chỉ cần", "nên", "có thể",
// "nếu muốn", "nếu cần", "tùy", and "chỉ việc" means "chỉ cần". This holds every Vietnamese guide to it. Two lines are the
// guides' own words, not ours, and stay: unplugging a filter during a long power cut, and which plug to pull.
test('no Vietnamese guide puts a softener right before an unplug line', () => {
  const root = fileURLToPath(new URL('../../../content/guides', import.meta.url))
  const own = new Set(['aquatome-ve-sinh-loc-be-ca-dung-cach-de-khong-mat-vi-sinh: nên rút phích lọc ra', 'loachesonline-articles-my-clown-loach-aquarium: nên rút phích nào'])
  const soft = /(?<!\p{L})(chỉ cần|chỉ việc|nên|có thể|nếu muốn|nếu cần|tùy)\s+(?:bạn\s+|hãy\s+|phải\s+)?rút phích[^.<]{0,12}/giu
  const found: string[] = []
  for (const id of readdirSync(root)) {
    const file = join(root, id, 'vi.json')
    if (!existsSync(file)) continue
    const t = JSON.parse(readFileSync(file, 'utf8')) as { body?: string; summary?: string[]; faq?: { a: string }[] }
    const text = [t.body ?? '', ...(t.summary ?? []), ...(t.faq ?? []).map(q => q.a)].join('\n')
    for (const m of text.matchAll(soft)) if (!own.has(`${id}: ${m[0]}`)) found.push(`${id}: ${m[0]}`)
  }
  expect(found).toEqual([])
})

// 19 Dec 2026 (the chief of staff, "never optional"): the same for Thai. In three Thai places, the guide's own "ควร" ended up right
// before our unplug verb when our line went in: a nano tank's filter wash, and a UV lamp's bulb change, in the cloudy-water text and
// in its answer. The guide's ควร now sits on the guide's own act again (test/fixtures/unplug-th-soft-1219.json).
test('two Thai guides keep the guide\'s ควร on its own act, not on the unplug line', () => {
  handFixesHold('unplug-th-soft-1219.json', '', 'th')
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/unplug-th-soft-1219.json', import.meta.url)), 'utf8')) as Record<string, unknown>
  expect(Object.keys(fixture)).toHaveLength(2)
})

// Thai batch 9 of the unplug form: Page Recovery's Thai rows (the Thai and Malay re-read, and the borderlines sorted in) for five
// pages that already carry a line. A later step on another occasion says it again: a care table, a when-to-change list, the right
// way beside a mistake, a step for when the power is back, and each summary item and answer that orders such a step. Ours goes ahead
// of the act by the Thai slot rule: before a frame, "ส่วน…ให้" after a source's report, never under the guide's "ควร" or "แค่"
// (test/fixtures/unplug-th9-1219.json).
test('five more Thai guides say to unplug a filter or pump at each later step that opens it, washes it or changes its media', () => {
  handFixesHold('unplug-th9-1219.json', '', 'th')
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/unplug-th9-1219.json', import.meta.url)), 'utf8')) as Record<string, unknown>
  expect(Object.keys(fixture)).toHaveLength(5)
})

// 19 Dec 2026 (the chief of staff, Page Recovery's Thai rows and the borderlines sorted in): Thai batch 10 of the unplug form.
// Four Thai texts had a hand put carbon in or change it, wash or change a canister's media, take carbon out of a filter for a
// medicine, or clean the filter system, at a place no line covered: a list of sources' views, a care list's items with their
// own time or branch, three answers, a maker's list, and a page with no filter line at all (test/fixtures/unplug-th10-1219.json).
test('four more Thai guides say to unplug a filter before its carbon or media go in, come out, are washed or changed', () => {
  handFixesHold('unplug-th10-1219.json', '', 'th')
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/unplug-th10-1219.json', import.meta.url)), 'utf8')) as Record<string, unknown>
  expect(Object.keys(fixture)).toHaveLength(4)
})

// 20 Dec 2026 (the chief of staff, Page Recovery's own-unplug places held to the four tests, the canister's layout list and the
// ruling that an act on a plugged device during a power cut takes a line): Thai batch 11 of the unplug form. Seven Thai texts had a
// hand move a spare filter from another tank, change a sponge, floss or spent chemical media, take media out or drain a filter
// during a power cut, or lay a canister's media, at a place no line covered: a mistake that skips the act, an act on its own
// condition, a guide's own unplug too far before, a layout list, a summary item and three answers.
// The pH page's mistake item gets its act back, with our line closing it (test/fixtures/unplug-th11-1220.json).
test('seven more Thai guides say to unplug a filter before its media come out, are washed, changed or laid, during a power cut too', () => {
  handFixesHold('unplug-th11-1220.json', '', 'th')
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/unplug-th11-1220.json', import.meta.url)), 'utf8')) as Record<string, unknown>
  expect(Object.keys(fixture)).toHaveLength(7)
})

// The rule's Thai list is "แค่", "ควร", "อาจ", "สามารถ", "ถ้าต้องการ", "ถ้าจำเป็น", "ตามสะดวก". One line is the guide's own words and
// stays: in hot weather, unplug the heater or turn it down.
test('no Thai guide puts a softener right before an unplug line', () => {
  const root = fileURLToPath(new URL('../../../content/guides', import.meta.url))
  const own = new Set(['aquatome-giu-be-ca-mat-trong-mua-nong: ควรถอดปลั๊กหรือลดฮี'])
  const soft = /(แค่|ควร|อาจ|สามารถ|ถ้าต้องการ|ถ้าจำเป็น|ตามสะดวก)\s*(?:จะ\s*)?(?:ต้อง\s*)?(?:ให้\s*)?ถอดปลั๊ก[^<\n]{0,8}/gu
  const found: string[] = []
  for (const id of readdirSync(root)) {
    const file = join(root, id, 'th.json')
    if (!existsSync(file)) continue
    const t = JSON.parse(readFileSync(file, 'utf8')) as { body?: string; summary?: string[]; faq?: { a: string }[] }
    const text = [t.body ?? '', ...(t.summary ?? []), ...(t.faq ?? []).map(q => q.a)].join('\n')
    for (const m of text.matchAll(soft)) if (!own.has(`${id}: ${m[0]}`)) found.push(`${id}: ${m[0]}`)
  }
  expect(found).toEqual([])
})

// 19 Dec 2026 (the chief of staff): the unplug form's fifteenth Vietnamese batch, the last backlog texts that carry Page Recovery's
// waiting second places, and heater rows. Where half the water or more goes out of a tank with a heater in it (a new tank's daily
// changes, a planted tank drained for planting, a brackish or shrimp tank's changes, a dry start flooded, a killifish tank drained for
// its eggs, a quarantine tub emptied), the step's sentence says to unplug the heater before the water reaches it. A hand opens a
// jammed filter to clean its impeller, in the text, its summary and its answer, or a one-line order says to clean a canister's
// coarse stage (test/fixtures/unplug-batch15-1219.json).
test('nine more Vietnamese guides say to unplug a heater before the water goes down, or a filter before a hand cleans it', () => {
  handFixesHold('unplug-batch15-1219.json', '')
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/unplug-batch15-1219.json', import.meta.url)), 'utf8')) as Record<string, unknown>
  expect(Object.keys(fixture)).toHaveLength(9)
})

// 19 Dec 2026 (the chief of staff): the unplug form's nineteenth Vietnamese batch, backlog texts with Page Recovery's recorded rows.
// A hand takes a canister's coarse stage or its heater out, moves media from an established tank, takes carbon or chemical media out
// for a treatment, cleans a filter before one or on a schedule, changes a hanging lamp's bulb or moves a heater to a fish's temporary
// home; where half the water or more goes out of a tank with a heater, the step says to unplug it first, in the text, its summary and
// its answers (test/fixtures/unplug-batch19-1219.json).
test('eight more Vietnamese guides say to unplug a filter, heater or lamp before a hand opens it, moves it or changes its media', () => {
  handFixesHold('unplug-batch19-1219.json', '')
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/unplug-batch19-1219.json', import.meta.url)), 'utf8')) as Record<string, unknown>
  expect(Object.keys(fixture)).toHaveLength(8)
})

// 19 Dec 2026 (the chief of staff): a guide can't take it that its reader saw the video. Six guides pointed at the tank on the
// screen ("bể này", "hồ này", "ở đây"), at the day it was filmed or at "this time"; they say "bể trong bài" or "hồ trong bài",
// the house form, or nothing (test/fixtures/video-tank-1219.json). None of the six has one of those phrases anywhere in its text.
test("six video guides don't point at the video's tank as if the reader saw it", () => {
  handFixesHold('video-tank-1219.json')
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/video-tank-1219.json', import.meta.url)), 'utf8')) as Record<string, unknown>
  expect(Object.keys(fixture)).toHaveLength(6)
  for (const id of Object.keys(fixture)) {
    const t = JSON.parse(readFileSync(fileURLToPath(new URL(`../../../content/guides/youtube-${id}/vi.json`, import.meta.url)), 'utf8')) as { body: string; summary: string[]; faq: { q: string; a: string }[] }
    expect([t.body, ...t.summary, ...t.faq.flatMap(f => [f.q, f.a])].join('\n'), id).not.toMatch(/(?:bể|hồ) này|ở đây|quay video|lần này/iu)
  }
})

// 19 Dec 2026 (the chief of staff): the 80-litre tank's trim said the red plant had to be cut "tuần này hay tuần sau" and spoke
// of "buổi này", the day of the video, twice. It says "một hai tuần nữa" and "buổi bảo trì" (test/fixtures/session-words-1219.json).
test("the 80-litre tank's trim doesn't speak of the week or the day it was filmed", () => {
  handFixesHold('session-words-1219.json')
  const t = JSON.parse(readFileSync(fileURLToPath(new URL('../../../content/guides/youtube-AsK_yxCXVrY/vi.json', import.meta.url)), 'utf8')) as { body: string; summary: string[]; faq: { q: string; a: string }[] }
  expect([t.body, ...t.summary, ...t.faq.flatMap(f => [f.q, f.a])].join('\n')).not.toMatch(/(?:tuần|buổi) này/iu)
})

// 19 Dec 2026 (the chief of staff): the house form for a hand that takes a mains device out, opens it or washes it, "Rút phích
// {thiết bị} trước khi {việc}.", in the step, as a sentence of its own, or closing a condition ("…thì rút phích cắm trước."). Five
// guides that said nothing, or only "tắt", say it, and a sixth, whose motor stirs the water for the siphon once the sponge is
// out, says to unplug before the sponge comes off and plug in after (test/fixtures/unplug-six-1219.json). Each is bodyFixed.
test('six guides say to unplug the device before a hand takes it out, opens it or washes it', () => {
  handFixesHold('unplug-six-1219.json', '')
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/unplug-six-1219.json', import.meta.url)), 'utf8')) as Record<string, unknown>
  expect(Object.keys(fixture)).toHaveLength(6)
})

// 19 Dec 2026 (the chief of staff, ruling cc): the unplug form in Thai, "ถอดปลั๊ก{อุปกรณ์}ก่อน{การกระทำ}", and the bared-heater
// sentence, first draft. Five Thai texts had a hand take carbon, media or an impeller out of a filter or a pump on a running tank,
// or wash a filter's pipes, with nothing said of its power; one also changes 30–50% of a heated tank's water
// (test/fixtures/unplug-th1-1219.json). Each th.json is bodyFixed.
test('five Thai guides say to unplug a device before a hand takes it out, opens it or washes it', () => {
  handFixesHold('unplug-th1-1219.json', '', 'th')
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/unplug-th1-1219.json', import.meta.url)), 'utf8')) as Record<string, unknown>
  expect(Object.keys(fixture)).toHaveLength(5)
})

// 20 Dec 2026 (the chief of staff: then the sort of the doubtful places on re-read pages): the unplug form in Thai, fourteenth
// draft. The mass-deaths guide's whole system washed and set up again for old tank syndrome, in the body and answer 3
// (test/fixtures/unplug-th14-1220.json).
test('one more Thai guide says to unplug the filter before the whole system is washed and set up again', () => {
  handFixesHold('unplug-th14-1220.json', '', 'th')
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/unplug-th14-1220.json', import.meta.url)), 'utf8')) as Record<string, unknown>
  expect(Object.keys(fixture)).toHaveLength(1)
})

// 20 Dec 2026 (the chief of staff, ruling (fe)): the unplug form on Thai texts not shown on the site, the follow-up draft. Two
// orders of ours inside lists of mistakes take "ทั้งนี้ ให้", since a bare verb phrase there reads as one more mistake: the cloudy-water
// guide's carbon washed before reuse, and the filter-choosing guide's tap-water mistake (test/fixtures/unplug-notshown-th2-1220.json).
test('two Thai texts not shown on the site say, inside their lists of mistakes, to unplug the filter before its carbon or media are washed', () => {
  handFixesHold('unplug-notshown-th2-1220.json', '', 'th')
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/unplug-notshown-th2-1220.json', import.meta.url)), 'utf8')) as Record<string, unknown>
  expect(Object.keys(fixture)).toHaveLength(2)
})

// 19 Dec 2026 (the chief of staff): the unplug form in Thai, sixth draft, written by a fresh Thai keeper under the Thai slot rule
// (our sentence never right after a source's words) and read by another. Four Thai texts had a hand take carbon out of a filter or
// put a coral bag in it, lift a filter out to run elsewhere or change a lamp's bulb, with nothing said of its power; two credited
// changes of half the water, or a range that reaches it, in guides that name a heater, carry the bared-heater sentence before them
// (test/fixtures/unplug-th6-1219.json). Each th.json is bodyFixed, the algae guide's faqFixed too.
test('four more Thai guides say to unplug a filter, a lamp or a heater before a hand opens it or the water goes down', () => {
  handFixesHold('unplug-th6-1219.json', '', 'th')
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/unplug-th6-1219.json', import.meta.url)), 'utf8')) as Record<string, unknown>
  expect(Object.keys(fixture)).toHaveLength(4)
})

// 20 Dec 2026 (the chief of staff: then the 24 not shown, and ruling (fc)): the unplug form on Malay texts not shown on the site.
// Three held texts from Page Recovery's list: the white-faeces guide, the cloudy-water guide (an act skipped, ours last) and the
// filter-choosing guide, whose power-cut soak under its own condition takes a line (test/fixtures/unplug-notshown-ms-1220.json).
test('three Malay texts not shown on the site say to unplug the filter before its carbon or media come out, go in or are rinsed', () => {
  handFixesHold('unplug-notshown-ms-1220.json', '', 'ms')
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/unplug-notshown-ms-1220.json', import.meta.url)), 'utf8')) as Record<string, unknown>
  expect(Object.keys(fixture)).toHaveLength(3)
})

// 19 Dec 2026 (the chief of staff, the piles ruling of 14:41): the unplug form in Thai, eighth draft. Five Thai texts had a
// one-line order to wash or service a filter, or to take media out of a running tank's filter, with nothing said of its power: the
// guide's line stays whole and ours follows it. The gill-flukes guide empties its treated tank and now says to unplug the filter
// before the water goes down (test/fixtures/unplug-th8-1219.json). Each th.json is bodyFixed, the mass-death guide's faqFixed too.
test('six more Thai guides say to unplug a filter before a hand washes it, services it, takes its media out or the tank is emptied', () => {
  handFixesHold('unplug-th8-1219.json', '', 'th')
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/unplug-th8-1219.json', import.meta.url)), 'utf8')) as Record<string, unknown>
  expect(Object.keys(fixture)).toHaveLength(6)
})

// 20 Dec 2026 (the chief of staff, applying the ruling that a mistake skipping an act takes a line opened with ให้): Thai batch 12
// of the unplug form. The gasping page's mistake of running a long-stopped canister on without washing it ends on our line, opened
// with ให้ so it can't read as more of the mistake (test/fixtures/unplug-th12-1220.json).
test('the Thai gasping guide says to unplug the canister before washing it, after the mistake of restarting it unwashed', () => {
  handFixesHold('unplug-th12-1220.json', '', 'th')
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/unplug-th12-1220.json', import.meta.url)), 'utf8')) as Record<string, unknown>
  expect(Object.keys(fixture)).toHaveLength(1)
})

// 20 Dec 2026 (the chief of staff's ruling (ep)): Thai batch 13 of the unplug form. The canister guide's Thai summary 3 had our
// line folded into the guide's "เวلาล้างกรอง" clause, naming no act, and a monthly chemical change with no line. Ours now stands first
// and names the item's own act, ล้างกรอง, and the chemical change; the guide's frame phrase "เวลาล้างกรอง", which pointed back at the
// act and read as the unplug's frame, is the only guide words dropped (test/fixtures/unplug-th13-1220.json). Thai batches 2 and 7,
// which wrote and moved the old line, hold the new one.
test('the Thai canister guide\'s summary says to unplug it before washing the filter or changing the chemical media, once', () => {
  handFixesHold('unplug-th13-1220.json', '', 'th')
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/unplug-th13-1220.json', import.meta.url)), 'utf8')) as Record<string, unknown>
  expect(Object.keys(fixture)).toHaveLength(1)
})

// 19 Dec 2026 (the chief of staff): the unplug form on the equipment pages, in all four languages. The filter page's canister
// pick, its list of mistakes and its answer have a hand clean a filter or change its media, and the substrate page's answer puts
// activated carbon into a filter, with nothing said of its power: each now says to unplug it first. The CO2 page's bottle pick
// wires a solenoid to a timer and now carries the house pair on mains wiring and unplugging. The engine never rewrites the
// Vietnamese pages and redoes a translation only from them, so the fixture holds every page
// (test/fixtures/unplug-gear-1219.json, keyed by the page's path under content/equipment).
test('the filter, substrate and CO2 pages say to unplug a filter before a hand cleans it or puts media in, in every language', () => {
  const root = fileURLToPath(new URL('../../../content/equipment', import.meta.url))
  const fixes = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/unplug-gear-1219.json', import.meta.url)), 'utf8')) as Record<string, { in: 'types' | 'mistakes' | 'faq'; gone?: string; now: string }[]>
  for (const [page, edits] of Object.entries(fixes)) {
    const p = JSON.parse(readFileSync(join(root, page), 'utf8')) as { types?: { desc?: string; pick?: string }[]; mistakes?: string[]; faq?: { q: string; a: string }[] }
    const text = { types: (p.types ?? []).flatMap(t => [t.desc ?? '', t.pick ?? '']).join('\n'), mistakes: (p.mistakes ?? []).join('\n'), faq: (p.faq ?? []).map(q => q.a).join('\n') }
    for (const e of edits) {
      if (e.gone) expect(text[e.in], `${page}: ${e.gone}`).not.toContain(e.gone)
      expect(text[e.in], `${page}: ${e.now}`).toContain(e.now)
    }
  }
  expect(Object.keys(fixes)).toHaveLength(12)
})

// 20 Dec 2026 (the chief of staff: then the 24 not shown): the unplug form on Vietnamese texts not shown on the site, first
// draft. Seven held texts from Page Recovery's list: the bubble-algae, saltwater, shrimp-mistakes, blue-green-algae and
// fish-parasites guides, the white-faeces guide and the filter-choosing guide (test/fixtures/unplug-notshown-vi1-1220.json).
test('seven Vietnamese texts not shown on the site say to unplug a filter, skimmer, UV lamp or heater before a hand or the water reaches them', () => {
  handFixesHold('unplug-notshown-vi1-1220.json', '', 'vi')
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/unplug-notshown-vi1-1220.json', import.meta.url)), 'utf8')) as Record<string, unknown>
  expect(Object.keys(fixture)).toHaveLength(7)
})

// 19 Dec 2026 (the chief of staff, the Thai gate of 11:09): the unplug form in Thai, second draft. Four Thai texts had a hand wash
// filter media, open a canister when the power comes back, wash its impeller or take carbon out before dosing, with nothing said
// of its power (test/fixtures/unplug-th2-1219.json). Each th.json is bodyFixed, the nano tank's faqFixed too.
test('four more Thai guides say to unplug a filter before a hand opens it, washes its media or takes carbon out', () => {
  handFixesHold('unplug-th2-1219.json', '', 'th')
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/unplug-th2-1219.json', import.meta.url)), 'utf8')) as Record<string, unknown>
  expect(Object.keys(fixture)).toHaveLength(4)
})

// 19 Dec 2026 (the chief of staff, 14:03 and 14:24): the Thai pattern. Thai has no stop to keep our sentence apart from the
// guide's words, and one read of all 37 merged Thai places found ours inside a source's list, order or dose table, or right after
// a source's words, the act said twice, "โดย" making the unplug the means, and "ก่อน ให้…". Ten Thai texts now have ours before the
// credited list's head or frame, naming every act in it that it covers, or folded once in front of the guide's own verb, or
// opening on "ส่วน…ให้" (test/fixtures/unplug-th7-1219.json); the first four drafts' rows follow each moved place.
test('ten Thai guides keep the unplug sentence apart from a source\'s words and say the act once', () => {
  handFixesHold('unplug-th7-1219.json', '', 'th')
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/unplug-th7-1219.json', import.meta.url)), 'utf8')) as Record<string, unknown>
  expect(Object.keys(fixture)).toHaveLength(10)
})

// 20 Dec 2026 (the chief of staff: then the 24 not shown): the unplug form on Vietnamese texts not shown on the site, second
// draft. Six held texts from Page Recovery's list: the feeding-when-away guide, and five video guides (the chores a new keeper
// should expect, a saltwater tank's blue-green algae, the hang-on filter upgrade, a tank without CO2 and a low-light planted tank)
// (test/fixtures/unplug-notshown-vi2-1220.json).
test('six Vietnamese texts not shown on the site say to unplug a filter before it is cleaned or its media change', () => {
  handFixesHold('unplug-notshown-vi2-1220.json', '', 'vi')
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/unplug-notshown-vi2-1220.json', import.meta.url)), 'utf8')) as Record<string, unknown>
  expect(Object.keys(fixture)).toHaveLength(6)
})

// 20 Dec 2026 (the chief of staff, after Page Recovery's 07:00 run reopened them): three Vietnamese video guides had places
// sorted to take the unplug line on 19 Dec with none on the page: a fungus guide's two treatment parts, a take-down's order in
// its summary and answer, and a filter guide's floss swapped for ceramic (test/fixtures/unplug-reopened-vi-1220.json). The
// Malay copy of the power-cut guide gets the line its three sisters carry before the filter-media ways
// (test/fixtures/unplug-reopened-ms-1220.json).
test('three reopened Vietnamese guides and the Malay power-cut guide say to unplug the filter before it is cleaned or its media change', () => {
  handFixesHold('unplug-reopened-vi-1220.json', '', 'vi')
  handFixesHold('unplug-reopened-ms-1220.json', '', 'ms')
  const vi = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/unplug-reopened-vi-1220.json', import.meta.url)), 'utf8')) as Record<string, unknown>
  const ms = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/unplug-reopened-ms-1220.json', import.meta.url)), 'utf8')) as Record<string, unknown>
  expect(Object.keys(vi)).toHaveLength(3)
  expect(Object.keys(ms)).toHaveLength(1)
})

// 20 Dec 2026 (the chief of staff, 08:03: the writers' rule applied, not a new ruling): the power-cut guide names a heater, never
// orders it off or unplugged, and offers power that can run it, and the power can come back with the water low. Each of its four
// copies has two body steps whose water reaches half (a 25–50% change, and up to 70% poured out to move the tank, with the
// Vietnamese copy's 20–50% beside its 25–50%); each takes the rule's bared-heater sentence
// (test/fixtures/power-cut-heater-{vi,id,th,ms}-1220.json).
test.each(['vi', 'id', 'th', 'ms'] as const)('the power-cut guide (%s) says to unplug the heater before a change of half the water', lang => {
  handFixesHold(`power-cut-heater-${lang}-1220.json`, '', lang)
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL(`./fixtures/power-cut-heater-${lang}-1220.json`, import.meta.url)), 'utf8')) as Record<string, unknown[]>
  expect(fixture['aquatome-be-ca-khi-mat-dien-giu-ca-song-the-nao']).toHaveLength(2)
})

// 20 Dec 2026 (the chief of staff, 10:27, on Page Recovery's count of the falling-water kind across the shown guides): two
// Vietnamese video guides that name a heater and never order it off ask the reader to change a lot of water at one time or
// 30–50% of it; each takes the rule's bared-heater sentence just before the step (test/fixtures/falling-water-strict-vi-1220.json).
test('two Vietnamese video guides say to unplug the heater before a lot of the water comes out', () => {
  handFixesHold('falling-water-strict-vi-1220.json', '', 'vi')
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/falling-water-strict-vi-1220.json', import.meta.url)), 'utf8')) as Record<string, unknown>
  expect(Object.keys(fixture)).toHaveLength(2)
})

// 20 Dec 2026 (the chief of staff's three points of 10:27, on Page Recovery's doubtful falling-water places): the low-tech and
// high-tech guide's EI method changes 50% of the water each week, the 1,400-litre tank's home-made backdrop empties the tank and its
// weekly change drains 80-90% (the page's switch-off stands under the monthly scrub), the sump tank's driftwood colour clears with
// more water changed, no figure on it, and the paludarium's first week changes 50% a day where the room is not warm enough to go
// without a heater; no guide orders the heater (or the pump and filter) off on that occasion, so each takes the rule's water line just
// before the step (test/fixtures/falling-water-b-vi-1220.json).
test('four more Vietnamese video guides say to unplug the heater, and on one the pump and filter too, before the water falls', () => {
  handFixesHold('falling-water-b-vi-1220.json', '', 'vi')
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/falling-water-b-vi-1220.json', import.meta.url)), 'utf8')) as Record<string, unknown>
  expect(Object.keys(fixture)).toHaveLength(4)
})

// 21 Dec 2026 (the chief of staff, after 09:03, 09:18 and 09:35): lines owed under the rule already merged that the pages
// didn't carry. Changes of "a lot of water" with no figure and no "nhiều" (a drip system's first change, a discus move's, a tank
// moved, a low-oxygen rescue, an overflow weir's drain), three with "nhiều" (an unfiltered bowl's quick fix, a rich substrate's
// first weeks, a quarantine tank with nothing to seed it), a refit, the Endler weeks' repeats, two lines placed or worded off the
// rule (a leaning clause, a winter-only heater) and a sump's backdrop that takes the pump's line, not a filter's
// (test/fixtures/merged-misses-vi-1221.json); the bowl guide's Indonesian and Thai copies take its two heater lines too
// (merged-misses-id-1221.json, merged-misses-th-1221.json).
test('13 Vietnamese guides, and the bowl guide in Indonesian and Thai, carry the water lines the merged rule owes them', () => {
  handFixesHold('merged-misses-vi-1221.json', '', 'vi')
  handFixesHold('merged-misses-id-1221.json', '', 'id')
  handFixesHold('merged-misses-th-1221.json', '', 'th')
  const read = (f: string) => JSON.parse(readFileSync(fileURLToPath(new URL(`./fixtures/${f}`, import.meta.url)), 'utf8')) as Record<string, unknown[]>
  expect(Object.keys(read('merged-misses-vi-1221.json'))).toHaveLength(13)
  for (const f of ['merged-misses-id-1221.json', 'merged-misses-th-1221.json']) expect(read(f)['aquatome-nuoi-ca-trong-binh-chau-khong-loc-khong-sui-oxy-loai-nao-song-duoc-va-cach-cham']).toHaveLength(2)
})

// 21 Dec 2026 (the chief of staff, 09:40): where a Vietnamese guide carries one of our lines before a step that its Indonesian or
// Thai text also has, that text carries the line in its own ruled words. Two Indonesian guides (dropsy's prevention, the old-tank
// item of a mass death) and four Thai ones (the 50% and 75% steps for flowerhorns, a mini tank's used media in its body and its
// first answer, carbon left in during dosing, the week between washing a filter and changing water); each line read by a fresh
// reader in its language (test/fixtures/others-gaps-{id,th}-1221.json).
test('two Indonesian and four Thai guides carry the line their Vietnamese text has before the same step', () => {
  handFixesHold('others-gaps-id-1221.json', '', 'id')
  handFixesHold('others-gaps-th-1221.json', '', 'th')
  const read = (f: string) => JSON.parse(readFileSync(fileURLToPath(new URL(`./fixtures/${f}`, import.meta.url)), 'utf8')) as Record<string, unknown[]>
  expect(Object.keys(read('others-gaps-id-1221.json'))).toHaveLength(2)
  expect(Object.keys(read('others-gaps-th-1221.json'))).toHaveLength(4)
})

// 19 Dec 2026 (the chief of staff): the unplug form in Thai, fourth draft, its fills written by a fresh Thai keeper and read by
// another. Five Thai texts had a hand change a lamp's old bulb, clean a pump's impeller chamber, wash a filter's media or take
// carbon out before dosing, with nothing said of its power; two that change half the water or a range that reaches it, in guides
// that name a heater, carry the bared-heater sentence (test/fixtures/unplug-th4-1219.json).
test('five more Thai guides say to unplug a lamp, a pump, a filter or a heater before a hand opens it or the water goes down', () => {
  handFixesHold('unplug-th4-1219.json', '', 'th')
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/unplug-th4-1219.json', import.meta.url)), 'utf8')) as Record<string, unknown>
  expect(Object.keys(fixture)).toHaveLength(5)
})

// 19 Dec 2026 (the chief of staff): the unplug form in Malay, first draft, its fills written by a fresh Malay keeper and read by
// another. Six Malay texts had a hand rinse a filter's media or sponge, take carbon out before dosing, clean an impeller when the
// power comes back or swap a dead heater, with nothing said of its power; three that change half the water or a range that
// reaches it, in guides that name a heater, carry the bared-heater sentence (test/fixtures/unplug-ms1-1219.json).
test('six Malay guides say to unplug a filter or a heater before a hand opens it, rinses its media or the water goes down', () => {
  handFixesHold('unplug-ms1-1219.json', '', 'ms')
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/unplug-ms1-1219.json', import.meta.url)), 'utf8')) as Record<string, unknown>
  expect(Object.keys(fixture)).toHaveLength(6)
})

// 19 Dec 2026 (the chief of staff): the unplug form in Malay, second draft, its fills written by a fresh Malay keeper and read by
// another. Six Malay texts had a hand rinse a filter's media, take carbon out or put it in, or swap a dead heater, or a one-line
// order to service the filter, with nothing said of its power; changes of half the water or more carry the bared-heater
// sentence, and emptying the tank the filter's. Where a source is credited, ours stands before its words. The quarantine guide's
// earlier sentence folds into the guide's own "before medicine" item (the placement read), so the first draft's fixture follows it
// (test/fixtures/unplug-ms2-1219.json).
test('six more Malay guides say to unplug a filter or a heater before a hand opens it, puts media in or the water goes down', () => {
  handFixesHold('unplug-ms2-1219.json', '', 'ms')
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/unplug-ms2-1219.json', import.meta.url)), 'utf8')) as Record<string, unknown>
  expect(Object.keys(fixture)).toHaveLength(6)
})

// 19 Dec 2026 (the chief of staff, the piles ruling of 14:41): the unplug form in Malay, third draft. Five Malay texts had a hand
// take carbon out of a filter, take a healthy tank's filter media, rinse or wash a filter's media, or clean a filter under a
// credited list, with nothing said of its power (test/fixtures/unplug-ms3-1219.json). Each ms.json is bodyFixed, the
// fungus guide's faqFixed too.
test('five more Malay guides say to unplug a filter before a hand takes its carbon or media out, rinses it or cleans it', () => {
  handFixesHold('unplug-ms3-1219.json', '', 'ms')
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/unplug-ms3-1219.json', import.meta.url)), 'utf8')) as Record<string, unknown>
  expect(Object.keys(fixture)).toHaveLength(5)
})

// 19 Dec 2026 (the chief of staff, the piles ruling of 14:41, and the borderlines sorted in): the unplug form in Malay, fourth
// batch. Three Malay texts already said to unplug a filter once, but a later step on another occasion had none: the power
// cut's step for when the power is back, the canister's care list and two answers (each item with its own time or branch),
// and a keeper's credited tip to move a running spare filter into the quarantine tank (test/fixtures/unplug-ms4-1219.json).
// Each ms.json is bodyFixed, the canister guide's faqFixed too.
test('three more Malay guides say to unplug a filter at each later step that empties it, cleans it, changes its media or moves it', () => {
  handFixesHold('unplug-ms4-1219.json', '', 'ms')
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/unplug-ms4-1219.json', import.meta.url)), 'utf8')) as Record<string, unknown>
  expect(Object.keys(fixture)).toHaveLength(3)
})

// 20 Dec 2026 (the chief of staff, the canister's layout list, a mistake that skips the act, and the ruling that an act on a plugged
// device during a power cut takes a line): the unplug form in Malay, fifth batch. Five Malay texts had a hand wash a stopped
// canister, take used media from a mature tank's filter, lay a canister's media, add its fine pad, change spent chemical media, take
// a filter or its media out during a power cut, or empty and rinse it when the power is back, at a place no line covered
// (test/fixtures/unplug-ms5-1220.json). Each ms.json is bodyFixed, and faqFixed where an answer changed.
test('five more Malay guides say to unplug a filter before its media are laid, changed or taken out, or it is washed, a power cut too', () => {
  handFixesHold('unplug-ms5-1220.json', '', 'ms')
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/unplug-ms5-1220.json', import.meta.url)), 'utf8')) as Record<string, unknown>
  expect(Object.keys(fixture)).toHaveLength(5)
})

// 20 Dec 2026 (the chief of staff's ruling that a line of ours in an answer or summary item is widened to name a missing act on
// the same device, never a second line): the rule gives one sentence per device in an answer or tip, naming every act. The canister
// guide's Indonesian summary 2 and answer 2, Malay summary 2 and answer 1, and Thai answer 1 each had one line of ours for another
// act; each line now names the media layout too and stands first (test/fixtures/unplug-widen1-{id,ms,th}-1220.json). The rows of
// the batches that wrote the five lines follow them.
test('the canister guide\'s answers and summary items in three languages say to unplug it once, naming every act', () => {
  handFixesHold('unplug-widen1-id-1220.json', '', 'id')
  handFixesHold('unplug-widen1-ms-1220.json', '', 'ms')
  handFixesHold('unplug-widen1-th-1220.json', '', 'th')
})

// The morning check of 20 Nov 2026 found four things the night's steps took from guides (the Endlers guide's condition and
// another's hedge, which the cutter took; the rummynose guide's warning, which the topic check took; the egg scatterers'
// frame step, which the reader-fit rewrite took). They came back as they stood, then in the Writing Lead's words of the
// same day, with its answer on every finding standing on each guide: what was done said as done with its condition, the
// keeper's hedge kept as the keeper's, the shop's own captions and shopping out. Each guide is bodyFixed, and faqFixed
// where its FAQ changed; each stays held until the gate's read lets it out (test/fixtures/guarded-four-1120.json, by each
// guide's whole id).
test("the Writing Lead's words hold on the four guides the night of 19 Nov cut", () => handFixesHold('guarded-four-1120.json', ''))

// The gang valve guide's PVC pipe, "½ to ¾ inch" at its source: two pipe sizes, which a keeper buys as phi 21 and phi 27,
// not the inches' length in millimetres ("13–19 mm"). Fixed by hand, bodyFixed, and held for the gate's read (the chief of
// staff, 21 Nov 2026; test/fixtures/pipe-range-1121.json). A rule in units.ts for such ranges was tried and taken out after
// eleven reads found phrases it read worse than main (22 Nov); the writers get the rule instead, with the gallon rule.
test("the gang valve guide's pipe is said as the two pipe sizes", () => handFixesHold('pipe-range-1121.json', ''))

// The Writing Lead's words of 22 Nov 2026 on the same line (the chief of staff): the gate held the guide for the pipe's wall
// grade by its US name, which pipe here isn't sold by. The grade's name goes and "loại thành dày", what it is there for,
// stays, with no wall figure worked out from it. The body stays bodyFixed (test/fixtures/gang-valve-wall-1122.json).
test("the gang valve guide's pipe says its thick wall without the US grade's name", () => {
  handFixesHold('gang-valve-wall-1122.json', '')
  const vi = JSON.parse(readFileSync(fileURLToPath(new URL('../../../content/guides/aquariumcoop-blogs-aquarium-air-pump-with-multiple-tanks/vi.json', import.meta.url)), 'utf8')) as Translation
  expect(JSON.stringify(vi)).not.toMatch(/schedule\s*\d/iu)
})

// The chief of staff's yes of 21 Nov 2026 on the live-food guide's Indonesian and Malay copies: the bloodworm survey said
// in the Writing Lead's fix of 20 Nov, the Thai page's form (an informal 2018 survey of 445 respondents, 34% known or
// suspected, the median of four years), and the Malay FAQ's allergy line no more than the English. Each copy's body is
// bodyFixed and the Malay FAQ faqFixed, so a redo keeps them; both stay held until the gate's read lets them out, as it
// did both on 21 Nov, so this holds their words and not their hold (test/fixtures/live-food-1121-id.json, -ms.json, by
// the guide's whole id). The saved fact the writers read says respondents too, so no copy written from it says "readers"
// again (Codex's read, 21 Nov).
test("the live-food guide's Indonesian and Malay survey lines hold", () => {
  handFixesHold('live-food-1121-id.json', '', 'id')
  handFixesHold('live-food-1121-ms.json', '', 'ms')
  const facts = readFileSync(fileURLToPath(new URL('../../../engine-state/topics/aquatome-cac-loai-thuc-an-cho-ca-thuc-an-song-trun-chi-trung-huyet-artemia-bobo.json', import.meta.url)), 'utf8')
  expect(facts).toContain('survey of 445 respondents')
  expect(facts).not.toContain('445 readers')
})

// The Writing Lead's words of 22 Nov 2026 on the live-food guide's Malay copy (the chief of staff): the gate's read of
// 21 Nov found its betta keeper's two tips said as any keeper's, where the Indonesian, which read clean, says a keeper on
// a forum. Both lines now say so. The body stays bodyFixed, so a redo keeps them, and the page stays held until the gate's
// read of these words lets it out, so this holds the words and not the hold (test/fixtures/live-food-1122-ms.json).
test("the live-food guide's Malay copy says its betta keeper's tips come from a forum", () => handFixesHold('live-food-1122-ms.json', '', 'ms'))

// The Writing Lead's dose answers of 22 Nov 2026 (the chief of staff): Aquarium Breeder means the US gallon, as these four
// guides convert it everywhere else, so each of their doses is per 3,8 lít, the staghorn guide's spot dose too, so one page
// never gives a gallon as 3,8 lít in one line and 4 lít in the next; the algae guide's whole-tank figures take the comma a
// Vietnamese decimal takes. The Malay live-food copy says "alahan", the Malaysian word, in its five places. Each body is
// bodyFixed (the Malay FAQ faqFixed too), so no run takes a line back (test/fixtures/doses-1122.json, -ms.json).
test("the Writing Lead's dose lines of 22 Nov hold: Aquarium Breeder's gallon as 3,8 lít, and the Malay allergy word", () => {
  handFixesHold('doses-1122.json', '')
  handFixesHold('doses-1122-ms.json', '', 'ms')
  const guide = (id: string, lang = 'vi') => JSON.parse(readFileSync(fileURLToPath(new URL(`../../../content/guides/${id}/${lang}.json`, import.meta.url)), 'utf8')) as Translation
  for (const id of ['black-beard-algae', 'staghorn-algae-in-aquariums', 'hair-algae-in-aquariums'].map(s => `aquariumbreeder-how-to-remove-${s}`).concat('aquariumbreeder-rust-disease-in-a-shrimp-tank-treatment')) {
    expect(guide(id).body, id).not.toMatch(/ml cho mỗi 4(?:,5)? lít/u)
  }
  expect(JSON.stringify(guide('aquatome-cac-loai-thuc-an-cho-ca-thuc-an-song-trun-chi-trung-huyet-artemia-bobo', 'ms'))).not.toMatch(/alergi/iu)
})

// The Writing Lead's answer of 22 Nov 2026 on the two held algae guides (the chief of staff): products the market table
// has as not sold here, or doesn't list, go. The black beard guide names Flourish Excel alone for liquid carbon, its Tetra
// Algizit section goes whole with its tablet dose and JBL Algol, and the sections after it move up a number. The staghorn
// guide's EasyCarbo, AlgaeFIX and Razor Freshwater parts go whole, each from its heading to the next. Both bodies stay
// bodyFixed and both stay held until the gate's read of the new text lets them out (test/fixtures/held-guides-1122.json).
test("the Writing Lead's cuts of 22 Nov hold on the black beard and staghorn guides", () => {
  handFixesHold('held-guides-1122.json', '')
  const body = (s: string) => (JSON.parse(readFileSync(fileURLToPath(new URL(`../../../content/guides/aquariumbreeder-how-to-remove-${s}/vi.json`, import.meta.url)), 'utf8')) as { body: string }).body
  for (const s of ['black-beard-algae', 'staghorn-algae-in-aquariums']) expect(body(s), s).not.toMatch(/Easy ?-?Carbo|Easy[ -]Life|Algizit|Algol|AlgaeFix|Razor|Brightwell/iu)
  expect([...body('black-beard-algae').matchAll(/<h3>(\d+)\. /gu)].map(m => Number(m[1]))).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
})

// The Writing Lead's yes or no of 20 Nov 2026 on what that change left as it was, each checked against the saved source
// or the video's transcript: three of the shop's photo captions out of the egg scatterers' body and the fourth moved to
// the paragraph it belongs to; the keeper's own hedge on why the Endlers tank still needs water changes, and the snails
// and shrimp as his tank's; the low-tech keeper's fertiliser, his two or three tanks and his water changes as his, and
// his plants looking better the day after a water change as what he tells of his own tanks (the second read, 21 Nov); the
// small tanks' CO2 and the untrimmed Limnophila as the tanks in the video. Three stay held for the gate's read; the gate
// let the egg scatterers' guide out before this, and it is on the read list
// (test/fixtures/left-as-they-are-1121.json, by each guide's whole id).
test("the Writing Lead's yes or no on what the four guarded guides left as they were holds", () => handFixesHold('left-as-they-are-1121.json', ''))

// The chief of staff, 21 Nov 2026: the ten-tips guide's third read found five more sentences telling what the keeper got
// in his own tanks as what any tank does, for the Writing Lead's words. The gate lets a held page out on a clean read, so
// the guide is held by hand until those words are in: the gate neither reads it nor lets it out while its line is there.
test('the ten-tips low-tech guide is held by hand in every language it has', () => {
  const id = 'youtube-6R-aFWdSN6Y'
  const byHand = JSON.parse(readFileSync(fileURLToPath(new URL('../../../engine-state/held-by-hand.json', import.meta.url)), 'utf8')) as Record<string, { checks: string[]; at: string }>
  const hold = { checks: ['source'], at: '2026-11-21' }
  expect(byHand[`guides/${id}`]).toMatchObject(hold)
  const dir = fileURLToPath(new URL(`../../../content/guides/${id}`, import.meta.url))
  const langs = readdirSync(dir).filter(f => f !== 'entity.json' && f.endsWith('.json'))
  expect(langs).toContain('vi.json')
  for (const f of langs) expect((JSON.parse(readFileSync(join(dir, f), 'utf8')) as Translation).held, f).toEqual(hold)
})

// The Writing Lead's words of 22 Nov 2026 on those five sentences (the chief of staff): the red plants and the cheap
// lights, the mixed substrate, the algae, the tank with no filter as the keeper's own tanks, and the summary's
// fertiliser point as his advice to dose sparingly with his routine told as his. The body stays bodyFixed, which keeps its
// summary too, and the guide stays held by hand (test/fixtures/ten-tips-five-1122.json).
test("the ten-tips guide's five sentences and its summary's fertiliser point hold in the Writing Lead's words", () => handFixesHold('ten-tips-five-1122.json', ''))

// The Writing Lead's words of 22 Nov 2026 on the goldfish guide (the chief of staff): the video names two plants, each as
// it went in the keeper's tanks, so the title, the intro, the heading and one FAQ question no longer promise a list of
// plants goldfish leave alone, and the two tanks are the Rotala's alone. The title is fixed by hand (nameFixed), the body and
// the FAQ stay bodyFixed and faqFixed, and the video's pictures for that section name the new heading, so they stay under
// it and don't drop to the end of the page (test/fixtures/goldfish-1122.json).
test("the goldfish guide says the two plants its keeper tried, under its own title and heading", () => {
  handFixesHold('goldfish-1122.json')
  const dir = fileURLToPath(new URL('../../../content/guides/youtube-N_35ut9PWGM', import.meta.url))
  const vi = JSON.parse(readFileSync(join(dir, 'vi.json'), 'utf8')) as Translation
  expect(vi.name).toBe("Bể cá vàng trồng cây: xử lý tảo nâu, và hai cây đã thử với cá vàng")
  expect(vi.nameFixed).toBe(true)
  const heading = "Hai cây đàn cá vàng của người nuôi không phá"
  expect(vi.body).toContain(`<h3>${heading}</h3>`)
  const e = JSON.parse(readFileSync(join(dir, 'entity.json'), 'utf8')) as { video: { figures: { heading: string }[] } }
  expect(e.video.figures.map(f => f.heading)).toContain(heading)
})

// The Writing Lead's lines of 20 Nov 2026 on eight more video guides, in the house form (the maker's tank is "bể trong
// bài", what was done is said as done, the maker's own hedge stays), each checked against the video's words: the rest of
// the list of guides where a step the video took had become advice. Each guide is bodyFixed, and faqFixed where its FAQ
// changed (test/fixtures/mend-fixes-1120-rest.json).
test("the Writing Lead's lines of 20 Nov hold on eight more guides", () => handFixesHold('mend-fixes-1120-rest.json'))

// The Writing Lead's answers of 20 Nov 2026 on two guides of ours and two video guides (the chief of staff): the live-food
// guide's survey figure said whose it is, the substrate guide's 8 cm back as the maker's example, and two sections the
// rewrite dropped back whole, the 24-hour light's warning with its question second in the FAQ, and the white clouds'
// breeding (test/fixtures/held-dropped-1120.json). Each Vietnamese body guarded; the light guide's FAQ too.
test("the Writing Lead's answers on two guides of ours and two video guides hold", () => {
  handFixesHold('held-dropped-1120.json', '')
  const light = JSON.parse(readFileSync(fileURLToPath(new URL('../../../content/guides/youtube-FqNP9rxudYs/vi.json', import.meta.url)), 'utf8')) as { faq: { q: string; a: string }[] }
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/held-dropped-1120.json', import.meta.url)), 'utf8')) as Record<string, { in: string; now?: string }[]>
  const answer = fixture['youtube-FqNP9rxudYs']!.find(e => e.in === 'faq')?.now
  // The question and its answer, as one pair, second in the FAQ: the helper reads all answers together.
  expect(light.faq[1]?.q).toBe('Bể mới trồng cây để đèn sáng cả đêm có hại không?')
  expect(answer).toBeTruthy()
  expect(light.faq[1]?.a).toContain(answer)
})

// The Writing Lead, 15 Nov 2026, on the rainbowfish guide's label ("Bể cầu vồng của …"): no video guide's label, the
// words over its thumbnail, names the person in the video or the channel.
test('no video guide\'s label names a person or the channel', () => {
  const dir = fileURLToPath(new URL('../../../content/guides', import.meta.url))
  const named = readdirSync(dir).filter(id => id.startsWith('youtube-') && existsSync(join(dir, id, 'vi.json'))).flatMap(id => {
    const { cover } = JSON.parse(readFileSync(join(dir, id, 'vi.json'), 'utf8')) as Translation
    const { video } = JSON.parse(readFileSync(join(dir, id, 'entity.json'), 'utf8')) as { video?: { channel?: string } }
    return cover && namesSomeone(cover, video?.channel) ? [id] : []
  })
  expect(named).toEqual([])
})

// The read of the cutter's 17 cuts (20 Nov 2026): five took something nothing else on the page carried. Each is back in
// the Writing Lead's words, said as the keeper's, and the goldfish guide's summary and FAQ keep to what the keeper saw in
// two tanks (test/fixtures/cutter-answers-1120.json). Each body guarded; the goldfish guide's FAQ too. The goldfish
// guide's summary point, FAQ question and answer are in the Writing Lead's words of 22 Nov (goldfish-1122.json).
test("the Writing Lead's answers to five of the cutter's cuts hold", () => {
  handFixesHold('cutter-answers-1120.json')
  // Each where the Lead put it (#1721's reader): the check above would pass a passage moved whole within its field.
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/cutter-answers-1120.json', import.meta.url)), 'utf8')) as Record<string, { in: string; now?: string }[]>
  const guide = (id: string) => JSON.parse(readFileSync(fileURLToPath(new URL(`../../../content/guides/youtube-${id}/vi.json`, import.meta.url)), 'utf8')) as { body: string; summary: string[]; faq: { q: string; a: string }[] }
  // What stands just before each new body passage, in the fixture's order ('' = the page's opening).
  const before: Record<string, string[]> = {
    '3jqe5KGD9lI': ['Nếu ít tiền thì đèn LED loại dùng cho nhà xưởng cũng là một lựa chọn. '],
    '6MVlcgTchtE': ['những cây không đòi nhiều dinh dưỡng, ít phải chăm và '],
    'LiotY1HIneo': ['Có thể giữ nguyên cục chì ở gốc khi trồng, vì ráy kiếm có chì vẫn lên tốt. '],
    'N_35ut9PWGM': ['Khi cây cao thì cắt tỉa rồi cắm lại ngọn ', 'Cây lên màu xanh tươi và mọc tốt. '],
    '5yH835oMU04': [''],
  }
  for (const [id, entries] of Object.entries(fixture)) {
    const g = guide(id)
    const bodies = entries.filter(e => e.in === 'body' && e.now).map(e => e.now!)
    const want = before[id] ?? []
    expect(bodies.length, id).toBe(want.length)
    bodies.forEach((now, i) => {
      const at = g.body.indexOf(now), b = want[i] ?? ''
      expect(g.body.slice(0, at).endsWith(b) && (b !== '' || at === 0), `${id}: ${now}`).toBe(true)
    })
  }
  const goldfish = guide('N_35ut9PWGM')
  const said = (where: string) => fixture['N_35ut9PWGM']!.find(e => e.in === where)!.now!
  expect(goldfish.summary[3]).toContain(said('summary'))
  expect(goldfish.faq[2]?.q).toBe('Cá vàng có phá rong đuôi chồn và Rotala không?')
  expect(goldfish.faq[2]?.a).toContain(said('faq'))
})

// The chief of staff, 15 Nov 2026: care facts the lane's whole-sentence cuts would take go on hand-fixed text first, so
// the fact never leaves the page. Two climate lines and two places stay as they were, their parts fixed; in four guides
// the fact stays in plain words, only the comparison, the product or the shop goes, and the body is fixed.
test('the care facts the lane would cut whole are on hand-fixed text: a temperature, no heater, places, a size, a quarantine step, minerals, fertiliser', () => {
  const read = <T>(path: string) => JSON.parse(readFileSync(fileURLToPath(new URL(`../../../content/${path}`, import.meta.url)), 'utf8')) as T
  const part = (fish: string, key: string) => read<{ sections: { key: string; source: string; html: string; fixed?: boolean }[] }>(`species/${fish}/entity.json`).sections.find(s => s.key === key && s.source === 'glaser')!
  for (const [fish, key, vi] of [
    ['rachoviscus-crassiceps', 'waterConditions', 'từ 16 đến 24°C'],
    ['paramesotriton-labiatus', 'maintenance', 'Không cần sưởi.'],
    ['serrasalmus-eigenmanni', 'quickFacts', 'Peru'],
    ['ophichthus-apicalis', 'distribution', 'Việt Nam'],
  ] as const) {
    expect(part(fish, key).fixed, fish).toBe(true)
    expect(read<Translation>(`species/${fish}/vi.json`).sections![`${key}:glaser`], fish).toContain(vi)
  }
  for (const [guide, kept, gone] of [
    ['aquariumcoop-blogs-aquarium-clown-loach', ['Thân cá mập, cao 13–15 cm.', 'giun vi sinh', 'thuốc trị đốm trắng hoặc muối'], ['bóng bầu dục', 'đúc kết từ hơn 10 năm', 'Ich-X', 'Repashy', 'giun micro', 'trùn vi sinh']],
    ['aquariumcoop-blogs-aquarium-hatchetfish', ['điều trị phòng ngừa luôn trong thời gian cách ly', 'thuốc trị đốm trắng', 'thuốc tẩy giun'], ['bộ ba thuốc', 'Ich-X', 'ParaCleanse']],
    ['aquariumcoop-blogs-aquarium-hard-water-fish', ['miễn là châm thêm khoáng cho bể.', 'trùng huyết và artemia', 'các dòng cá biến đổi gen phát huỳnh quang'], ['Wonder Shell', 'Equilibrium', 'Vibra Bites', 'GloFish']],
    ['aquariumcoop-blogs-aquarium-aquarium-plants-for-profit', ['bán cây sống qua các trang thương mại điện tử.', 'châm phân nước tổng hợp vào bể.', 'phí vận chuyển'], ['AquaBid', 'Easy Green']],
  ] as const) {
    const t = read<Translation & { bodyFixed?: boolean }>(`guides/${guide}/vi.json`)
    expect(t.bodyFixed, guide).toBe(true)
    for (const s of kept) expect(t.body, `${guide}: ${s}`).toContain(s)
    for (const s of gone) expect(t.body, `${guide}: ${s}`).not.toContain(s)
  }
})

// The cutter's read of 20 Nov 2026 (the chief of staff): the Thai micro crab guide lost the one size it gives for the
// unfiltered bowl the crabs live in, cut 15 Nov for the maker's voice. Back in the Writing Lead's house form, which
// answers that source finding, the body guarded, the page open (test/fixtures/crab-bowl-1120.json).
test("the crab bowl's 13 litres are back on the Thai micro crab guide", () => handFixesHold('crab-bowl-1120.json'))

// Page Recovery, 16 Nov 2026 (the chief of staff): the leak-repair guide sent a keeper here to seven American silicones and
// super glues by name, none in the market table, so no check of the gate saw them; it was held by hand. The Writing
// Lead's plain words replace the three lists (what to look for on the tube, a small tube, thin super glue), the body is
// fixed by hand, and the hold is let go.
test('the leak-repair guide says what to buy in plain words, no brands, and is out', () => {
  const root = fileURLToPath(new URL('../../../', import.meta.url))
  const id = 'aquariumbreeder-how-to-fix-a-leaking-aquarium-with-and-without-draining'
  const byHand = JSON.parse(readFileSync(join(root, 'engine-state/held-by-hand.json'), 'utf8')) as Record<string, unknown>
  const t = JSON.parse(readFileSync(join(root, `content/guides/${id}/vi.json`), 'utf8')) as Translation & { bodyFixed?: boolean; held?: unknown }
  for (const gone of ['GE Silicone', 'ASI Aquarium', 'Aqueon', 'Tub Clear', 'Ultra Gel', 'Insta-Cure', '57 g']) expect(t.body, gone).not.toContain(gone)
  for (const kept of ['Khi mua keo silicone, chọn tuýp:', 'ghi rõ dùng được cho bể cá, hoặc là silicone 100%', 'không có chất chống nấm mốc', 'một tuýp nhỏ loại như trên là đủ', 'Keo 502 loại thật loãng, chảy gần như nước.']) expect(t.body, kept).toContain(kept)
  expect(t.bodyFixed).toBe(true)
  expect(t.held).toBeUndefined()
  expect(byHand[`guides/${id}`]).toBeUndefined()
})

// The chief of staff, 16 Nov 2026: two titles say their true count again, fixed by hand so the sweep's count rule, which
// counts headings and not a summary table's rows or the text's own "ten", doesn't take it off again. The algae guide's
// read "8 lý do" while its text gave ten; the hard-water one had lost its 10 when it was written.
test('two guide titles say the count their own text gives, and are fixed by hand so the count rule leaves them', () => {
  for (const [id, name, said] of [
    ['youtube-DkuoQLxF7u8', '10 loài cá cảnh nuôi chung hợp với nước cứng', '10 loài'],
    ['youtube-Ejng2T-a2Gk', '10 lý do bể thủy sinh vẫn còn rêu hại và cách khắc phục', 'Lý do cuối cùng'],
  ] as const) {
    const t = JSON.parse(readFileSync(fileURLToPath(new URL(`../../../content/guides/${id}/vi.json`, import.meta.url)), 'utf8')) as Translation & { nameFixed?: boolean }
    expect(t.name, id).toBe(name)
    expect(t.nameFixed, id).toBe(true)
    expect(t.body, id).toContain(said)
    // The rule now reads the text's own count, its table and its chapters, and keeps both counts too.
    expect(countMismatch(t.name, t.body!, t.chapters), id).toBeUndefined()
  }
})

// The chief of staff's ask, 16 Nov 2026, in the Writing Lead's words: five held video guides get their one sentence by
// hand (the video maker's own fish, rack or tank; a tank converted from gallons), each body fixed so no mend undoes it.
// The gate's next read held the shrimp-tank move for one more sentence on the maker's own tank ("Bể vốn đã khá sạch"),
// and named "nhựa sóng", roofing sheet here: both in the Writing Lead's words too (16 Nov, 06:35).
test('five held video guides say their one sentence plainly, in the Writing Lead\'s words, and are fixed by hand', () => {
  for (const [id, kept, gone, flags] of [
    ['youtube-gJuWCudImSc', ['Đám cá con này quen người từ nhỏ. Còn cá lớn từng nuôi trong bể trong nhà', 'khi chuyển ra hồ có thể trở nên nhát như cá hoang', 'Cây không chịu lạnh thì đợi trời ấm hẳn, hết rét rồi mới đem ra hồ trồng.'], ['còn cá lớn từng nuôi trong nhà, chuyển ra hồ', 'Cá con sinh ra ngay trong hồ thường quen người'], ['bodyFixed']],
    ['youtube-3jqe5KGD9lI', ['nhưng nếu kệ đủ chắc và bể có viền thì không thật sự cần', 'Nếu kệ đủ chắc và bể có viền thì không thật sự cần.', 'Nước bể còn sạch thì giữ phần này lại để đổ vào bể sau khi chuyển.', 'hai tấm nhựa PP rỗng ruột'], ['kệ kiểu này', 'Bể vốn đã khá sạch', 'nhựa sóng', 'coroplast'], ['bodyFixed', 'faqFixed']],
    ['youtube-hTqxIrD_Vho', ['phần nước hơi nhỏ, kể cả với cá tí hon như Phoenix rasbora', 'Phần nước của một bể ốc đảo mini như vậy hơi nhỏ'], ['của bể này', 'mini này'], ['bodyFixed', 'faqFixed']],
    ['youtube-Iinv7wWjhzA', ['40–120 lít', 'bể 40, 80 hay 100 lít', 'từ khoảng 120 lít trở xuống', 'Trong bể 100–120 lít', 'từ 80 lít trở lên'], ['38', '75 lít', '110 lít'], ['nameFixed', 'bodyFixed', 'faqFixed']],
    ['youtube-OrW6PZgqKSM', ['khoảng 90 lít'], ['91 lít'], ['bodyFixed']],
  ] as const) {
    const t = JSON.parse(readFileSync(fileURLToPath(new URL(`../../../content/guides/${id}/vi.json`, import.meta.url)), 'utf8')) as Translation & Record<string, unknown>
    const all = [t.name, t.body, ...(t.summary ?? []), ...(t.faq ?? []).flatMap(f => [f.q, f.a])].join('\n')
    for (const s of kept) expect(all, `${id}: ${s}`).toContain(s)
    for (const s of gone) expect(all, `${id}: ${s}`).not.toContain(s)
    for (const f of flags) expect(t[f], `${id}: ${f}`).toBe(true)
  }
})

// The chief of staff, 16 Nov 2026: the chat answers sick-fish questions from the ich and parasite guides, and both sent a
// keeper here to US medicines by name (Ich-X and four more), at each maker's dose turned into litres, with the makers'
// "safe for every fish, shrimp and snail". In the Writing Lead's words: each medicine by its active ingredients, the
// label's dose, cautions from the University of Florida's ich circular and the labels in place of the safety claims, and
// the circular's salt figure with its conditions. Both bodies are fixed by hand; the two US medicine boxes in the parasite
// guide's photos leave it and every page, on the never-again list. The two sources the new lines rest on are listed on both.
test('the ich and parasite guides name no US medicine, give the label\'s dose, and show no medicine box', () => {
  const root = fileURLToPath(new URL('../../../', import.meta.url))
  const read = (id: string) => JSON.parse(readFileSync(join(root, `content/guides/${id}/vi.json`), 'utf8')) as Translation & { bodyFixed?: boolean }
  const ich = read('aquariumcoop-blogs-aquarium-how-to-treat-ich-on-freshwater-fish'), parasites = read('aquariumcoop-blogs-aquarium-fish-parasites')
  for (const t of [ich, parasites]) {
    expect(t.bodyFixed, t.slug).toBe(true)
    for (const gone of ['Ich-X', 'Ich X', 'Hikari', 'Aquarium Solutions', 'Pond Solutions', 'Fritz', 'ParaCleanse', 'PraziPro', 'CyroPro', 'Expel-P', 'Maracyn', 'Repashy', 'Purigen', 'Aquarium Co-Op', 'muỗng cà phê', 'cho mỗi 38 lít', 'an toàn với', 'Vorticella'])
      expect(t.body, `${t.slug}: ${gone}`).not.toContain(gone)
    expect(t.body, t.slug).toContain('đủ liều ghi trên nhãn')
    expect(t.body, t.slug).toContain('4–5 g muối mỗi lít trong 7–10 ngày')
  }
  for (const kept of ['malachite green và formalin', 'soi mẫu da hoặc mang dưới kính hiển vi', 'ít nhất 3–5 lần', 'thay ngay nước sạch, nhiều oxy']) expect(ich.body, kept).toContain(kept)
  // The fresh read's hold: never "stop after the minimum treatments" beside "don't stop while fish die"; the old 5 days
  // stays for the "maybe not ich" stop, and a label's own schedule wins over the page's.
  expect(ich.body).toContain('Đó là số lần tối thiểu: cá còn chết vì ich thì chưa ngừng thuốc. Trong nước ấm, trị 5 ngày mà đốm vẫn không giảm')
  expect(ich.body).not.toContain('Trị đủ số lần như vậy')
  expect(ich.body).toContain('Nhãn ghi lịch châm khác thì theo nhãn.')
  expect(parasites.body?.match(/nhãn ghi (?:lịch châm )?khác thì theo nhãn/g)?.length).toBe(4)
  expect(parasites.body).toContain('Cá da trơn và cá chạch có thể nhạy hơn với thay đổi độ mặn')
  for (const kept of ['Thuốc có praziquantel và metronidazole', 'Scutariella japonica', 'Thuốc có cyromazine', 'Thuốc có levamisole']) expect(parasites.body, kept).toContain(kept)
  for (const t of [ich, parasites]) expect((t as Translation & { refs?: { url: string }[] }).refs?.map(r => r.url), t.slug).toEqual(['https://ask.ifas.ufl.edu/publication/FA006/pdf', 'https://rainbowfish.angfa.org.au/disease_prevention_and_control/chemical_treatments.html'])
  const boxes = ['b300caaf93b370a4', '623edd3a383cea26'].map(h => `https://media.aquatome.com/aquariumcoop/${h}.webp`)
  const rejected = JSON.parse(readFileSync(join(root, 'engine-state/_photo-rejected.json'), 'utf8')) as Record<string, string>
  for (const u of boxes) expect(rejected[u], u).toMatch(/^subject: withheld/)
  const e = JSON.parse(readFileSync(join(root, 'content/guides/aquariumcoop-blogs-aquarium-fish-parasites/entity.json'), 'utf8')) as { photos: { url: string; section?: { vi: string } }[] }
  expect(e.photos.map(p => p.url).filter(u => boxes.includes(u))).toEqual([])
  // Each photo still sits under a heading the text has.
  for (const p of e.photos) if (p.section) expect(parasites.body, p.url).toContain(`>${p.section.vi}</h3>`)
})

// The chief of staff, 19 Dec 2026: the sick-fish guide's table, all lettering, whose header row names the three medicines
// its text dropped that day (#2080), comes off that guide and every page, on the never-again list, as the parasite guide's
// medicine boxes did above on the ruling of 16 Nov. Its lettering is written out nowhere.
test('the sick-fish guide shows no table of the medicines its text dropped', () => {
  const root = fileURLToPath(new URL('../../../', import.meta.url))
  const table = 'https://media.aquatome.com/aquariumcoop/7385ebb75ac10c55.webp'
  const rejected = JSON.parse(readFileSync(join(root, 'engine-state/_photo-rejected.json'), 'utf8')) as Record<string, string>
  expect(rejected[table]).toMatch(/^subject: withheld/)
  const e = JSON.parse(readFileSync(join(root, 'content/guides/aquariumcoop-blogs-aquarium-how-to-treat-sick-aquarium-fish/entity.json'), 'utf8')) as { photos: { url: string }[] }
  expect(e.photos.map(p => p.url)).not.toContain(table)
})

// The chief of staff, 20 Dec 2026: on any shown guide, a picture that shows what the page's present words tell the reader not
// to do comes off. The power-cut guide says to run a generator outdoors only, away from doors and windows; its first photo
// had one against the house wall right beside a window, a cord run over the wall. It comes off that page and every page, on
// the never-again list, and the page opens on its tank with no power instead.
test('the power-cut guide shows no generator beside a window', () => {
  const root = fileURLToPath(new URL('../../../', import.meta.url))
  const generator = 'https://media.aquatome.com/aquariumcoop/06643fefd1049a97.webp'
  const rejected = JSON.parse(readFileSync(join(root, 'engine-state/_photo-rejected.json'), 'utf8')) as Record<string, string>
  expect(rejected[generator]).toMatch(/^subject: withheld/)
  const e = JSON.parse(readFileSync(join(root, 'content/guides/aquariumcoop-blogs-aquarium-power-outage/entity.json'), 'utf8')) as { photos: { url: string }[] }
  expect(e.photos.map(p => p.url)).not.toContain(generator)
  expect(e.photos[0]?.url).toBe('https://media.aquatome.com/aquariumcoop/d595f8451d3b9287.webp')
})

// 20 Dec 2026 (the Photo Sourcing lead, on the Writing lead's note): the video guide on an African river tank's second week
// showed a kribensis (Pelvicachromis) under its part on the jewel cichlids (Hemichromis) spawning. It comes off that part,
// listed so the picture step leaves it off this guide; the part keeps its heading and text.
test('the African river tank guide shows no kribensis under its jewel cichlids', async () => {
  const root = fileURLToPath(new URL('../../../', import.meta.url))
  const kribensis = 'https://commons.wikimedia.org/wiki/File:Pelvicachromis_pulcher_(male)_02.jpg'
  const e = JSON.parse(await readFile(join(root, 'content/guides/youtube-4PqiPjmQYPo/entity.json'), 'utf8')) as GuideEntity
  expect((e.video?.figures ?? []).flatMap(f => f.photo ? [f.photo.sourceUrl] : [])).not.toContain(kribensis)
  const off = JSON.parse(await readFile(join(root, 'engine-state/_part-photos-off.json'), 'utf8')) as Record<string, { guides?: string[] }>
  expect(off[kribensis]?.guides).toContain('youtube-4PqiPjmQYPo')
})

// The chief of staff, 16 Nov 2026: "a live title whose number disagrees with its own text fails." Every guide on the site,
// in every language, a title fixed by hand too (the sweep leaves those, so only this sees them): its number stands on what
// the text says, a run, a list, a table, its chapters, its bold leads or its headings, and no larger count the text has.
// What fails names the page and the reason, which the title and its numbers make.
test('no live guide title promises a number its own text disagrees with', async () => {
  const dir = fileURLToPath(new URL('../../../content/guides', import.meta.url))
  const wrong: string[] = []
  for (const id of (await readdir(dir)).sort()) for (const f of (await readdir(join(dir, id))).filter(f => f !== 'entity.json' && f.endsWith('.json'))) {
    const t = JSON.parse(await readFile(join(dir, id, f), 'utf8')) as Translation & { held?: unknown }
    if (t.held || !t.name || !t.body) continue
    const why = countMismatch(t.name, t.body, t.chapters)
    if (why) wrong.push(`${f.replace('.json', '')}/guides/${id}: "${t.name}": ${why}`)
  }
  expect(wrong).toEqual([])
})

// The chief of staff, 16 Nov 2026: 13 guides whose text gives a count got it back in their title, by hand, with Writing
// reading each wording, and the brackish plants guide says "Hơn 30 loại" over its table of 31, as its address does. Each
// title is fixed, so the sweep leaves it; what each text says of the count, or its table, is held too.
test('fourteen guide titles say the count their own text gives, fixed by hand', () => {
  const rows = (html: string) => (html.match(/<tr[\s>][\s\S]*?<\/tr>/g) ?? []).filter(r => r.includes('<td')).length
  for (const [id, name, said] of [
    ['youtube-0MzfLrSqfXY', '10 loài cá hợp nuôi trong bể 40 lít', '10 loài'],
    ['youtube-mGmIvhtIM9k', '10 loài cá dễ nuôi cho người mới chơi bể cá nước ngọt', '10 loài'],
    ['youtube-vl1Lx9iWDYU', '28 mẹo phòng và giảm rêu hại cho bể thủy sinh', '28 mẹo'],
    ['aquariumcoop-blogs-aquarium-plants-for-african-cichlids', '10 loại cây dễ nuôi trong bể cá cichlid châu Phi', '10 loại cây'],
    ['youtube-OSR9EPaO78Q', '6 loại rêu hại hay gặp trong bể thủy sinh và cách xử lý', 'sáu loại'],
    ['aquariumbreeder-50-underwater-red-plants-for-your-tank', 'Hơn 50 loại cây thủy sinh đỏ cho bể cá', 'Hơn 50 loại'],
    ['aquariumbreeder-brackish-water-plants', 'Hơn 30 loại cây thủy sinh chịu được nước lợ', 31],
    ['youtube-4tfp4V1usjA', '10 loài cá dễ nuôi, ít bệnh nên chọn khi mua ở chuỗi tiệm thú cưng lớn', '10 loài'],
    ['youtube-LRTzeSTeN-8', '10 loài cá heo, cá chạch dễ nuôi cho bể cá cảnh', '10 loài'],
    ['youtube-Z3jAT8oNNAo', '10 loài cá nuôi chung đẹp, dễ nuôi mà ít người để ý', '10 loài'],
    ['youtube-aN80dX_RktA', '10 loài cá nhỏ hợp bể nano nước ngọt và cách nuôi từng loài', '10 loài'],
    ['youtube-iVpF5Ya3lIw', '10 loài cá tầng mặt cho bể thủy sinh và cách nuôi từng loài', '10 loài'],
    ['youtube-z_AdgDUSZkw', '10 loài cá chuột (Corydoras) đáng nuôi và cách chọn', 'mười loài'],
    ['youtube-ldbE9N7RUTQ', 'Cá vàng nuôi chung với cá gì: 10 loài hợp và cách chọn', '10 loài'],
  ] as const) {
    const t = JSON.parse(readFileSync(fileURLToPath(new URL(`../../../content/guides/${id}/vi.json`, import.meta.url)), 'utf8')) as Translation & { nameFixed?: boolean }
    expect(t.name, id).toBe(name)
    expect(t.nameFixed, id).toBe(true)
    if (typeof said === 'number') expect(rows(t.body!), id).toBe(said)
    else expect(t.body!.replace(/<[^>]+>/g, ' '), id).toContain(said)
  }
})

// The chief of staff, 16 Nov 2026: the popeye guide said fish clinics exist in Hà Nội, TP.HCM and Đà Nẵng, and to get help
// after 3–5 days of home treatment. Its one source for both, a shop's page, names no clinic and reads as machine-written.
// The clinic sentences and the day count go by hand, every language's body is fixed so the topic writers keep it, and the
// page still says whom to ask and when.
test('the popeye guide names no clinic in a place and no day count, still says whom to ask, and is fixed by hand', () => {
  const read = (lang: string) => JSON.parse(readFileSync(fileURLToPath(new URL(`../../../content/guides/aquatome-ca-bi-loi-mat-popeye-nguyen-nhan-cach-chua-va-phong/${lang}.json`, import.meta.url)), 'utf8')) as Translation & Record<string, unknown>
  for (const lang of ['vi', 'id', 'th', 'ms']) {
    const t = read(lang)
    const all = [t.name, t.body, ...(t.summary ?? []), ...(t.faq ?? []).flatMap(f => [f.q, f.a])].join('\n')
    for (const s of ['phòng khám', 'Hà Nội', 'TP.HCM', 'Đà Nẵng', 'kính hiển vi']) expect(all, `${lang}: ${s}`).not.toContain(s)
    expect(all, `${lang}: a day count`).not.toMatch(/3\s*(?:[–-]|đến|sampai|hingga|ถึง)\s*5\s*(?:ngày|hari|วัน)/u)
    expect(t.bodyFixed, `${lang}: bodyFixed`).toBe(true)
  }
  const vi = read('vi').body ?? ''
  expect(vi).toContain('Bạn nên nhờ bác sĩ thú y có chữa cá, hoặc tiệm cá cảnh có người rành bệnh cá, xem giúp nếu gặp một trong các trường hợp sau:')
  expect(vi).toContain('<li>Chữa ở nhà mà cá không đỡ.</li>')
  // The saved facts lose both too, so a redo of the summary, the FAQ or another language can't bring them back.
  const facts = readFileSync(fileURLToPath(new URL('../../../engine-state/topics/aquatome-ca-bi-loi-mat-popeye-nguyen-nhan-cach-chua-va-phong.json', import.meta.url)), 'utf8')
  for (const s of ['3–5 days', 'Hà Nội', 'TP.HCM', 'Đà Nẵng', 'clinics']) expect(facts, `facts: ${s}`).not.toContain(s)
})

// The Writing Lead, 16 Nov 2026, after the leak-repair guide's fresh read: the super glue step gets its caution (it bonds
// skin and eyes in seconds and heats as it sets; gloves, air, soak a stuck finger), acetone its fire and fumes line, the
// no-drain steps their "Cách làm:" lead-in, and coral leaves a freshwater guide. The two safety sheets are its sources.
test('the leak-repair guide warns about super glue and acetone, and cites the safety sheets it does so from', () => {
  const root = fileURLToPath(new URL('../../../', import.meta.url))
  const t = JSON.parse(readFileSync(join(root, 'content/guides/aquariumbreeder-how-to-fix-a-leaking-aquarium-with-and-without-draining/vi.json'), 'utf8')) as Translation & { bodyFixed?: boolean; refs?: { url: string }[] }
  for (const kept of ['Keo 502 dính da và mắt chỉ trong vài giây, và tỏa nhiệt khi đông cứng.', 'ngâm tay vào nước xà phòng ấm rồi gỡ từ từ.', '<p>Cách làm:</p><ul><li>Rắc baking soda lên chỗ rò.', 'Acetone rất dễ cháy', 'chuyển cá, tép sang bể tạm']) expect(t.body, kept).toContain(kept)
  expect(t.body).not.toContain('san hô')
  expect(t.bodyFixed).toBe(true)
  expect(t.refs?.map(r => r.url)).toEqual(['https://files.canon-europe.com/files/webcontent/safety-data-sheets/EU_Service-Materials/lo0045405_-_loctite_454_superglue_5g_pdf.pdf', 'https://www.cdc.gov/niosh/npg/npgd0004.html'])
})

// The chief of staff, 16 Nov 2026: the algae guide was held in Vietnamese since 11 Nov for a liquid carbon's dose and its
// makers' products, and by hand in every language once its Thai page was found carrying the same doses. Vietnamese and
// Thai take the Indonesian's way, in the Writing Lead's words: the liquid carbon by kind, at the dose on the label of the
// product bought, every caution kept. All three bodies are fixed, so a redo keeps them: the gate reads no dose or product
// outside Vietnamese. A redo still writes the summary and FAQ fresh, from facts that name the products, so those are
// checked here too. The hand hold is lifted.
test('the algae guide gives the label\'s dose for liquid carbon in every language, names no product, and keeps its cautions', () => {
  const root = fileURLToPath(new URL('../../../', import.meta.url))
  const id = 'aquatome-reu-hai-trong-be-thuy-sinh-nguyen-nhan-va-cach-loai-bo'
  const byHand = JSON.parse(readFileSync(join(root, 'engine-state/held-by-hand.json'), 'utf8')) as Record<string, unknown>
  expect(byHand[`guides/${id}`]).toBeUndefined()
  const page = (lang: string) => JSON.parse(readFileSync(join(root, `content/guides/${id}/${lang}.json`), 'utf8')) as Translation & { bodyFixed?: boolean; held?: unknown }
  const want: Record<string, { label: string; kept: string[]; gone: string[] }> = {
    vi: {
      label: 'Theo liều ghi trên nhãn sản phẩm bạn mua',
      kept: ['Nồng độ cao làm hao oxy, phải sục khí mạnh.', 'tuyệt đối không trộn chung', 'rêu san hô (Riccardia) và Riccia fluitans, nên giữ thuốc tránh xa chúng', 'đeo kính và găng tay', 'không bán sản phẩm của mình như một thuốc diệt rêu', 'châm quá liều hoặc bơm thẳng lên cây có thể làm hại cây', 'Liều lớn có thể làm rữa lá Vallisneria', 'Anacharis chịu sản phẩm này đặc biệt kém', '5 ml cho mỗi 30 L'],
      gone: ['1 ml cho mỗi 50 L', '5 mL cho 40 L', '5 mL cho 200 L'],
    },
    th: {
      label: 'ตามขนาดบนฉลากของผลิตภัณฑ์ที่ซื้อมา',
      kept: ['ความเข้มข้นสูงจะดึงออกซิเจนในน้ำ', 'ห้ามผสมกันเด็ดขาด', 'Riccardia (มอสปะการัง) และ Riccia fluitans อย่าให้น้ำยาโดน', 'ใส่แว่นตาและถุงมือ', 'ไม่ได้ขายผลิตภัณฑ์ของตนเป็นยากำจัดตะไคร่', 'การใส่เกินขนาดหรือหยอดลงบนต้นไม้โดยตรง', 'ใบวาลิสเนอเรียละลาย', 'อนาคาริสไวต่อผลิตภัณฑ์นี้เป็นพิเศษ', '5 มล. ต่อปริมาตรตู้ 30 ลิตร'],
      gone: ['1 มล. ต่อ 50 ลิตร', '5 มล. ต่อ 40 ลิตร', '5 มล. ต่อ 200 ลิตร'],
    },
    id: {
      label: 'Gunakan dosis sesuai label produk yang Anda beli',
      kept: ['Konsentrasi tinggi menghabiskan oksigen', 'jangan pernah dicampur', 'Riccardia (coral moss) dan Riccia fluitans', 'kacamata pelindung dan sarung tangan', 'tidak dipasarkan sebagai pembasmi alga', 'overdosis atau penyemprotan langsung ke tanaman', 'daun Vallisneria meleleh', 'Anacharis termasuk sangat sensitif'],
      gone: [],
    },
  }
  for (const [lang, w] of Object.entries(want)) {
    const t = page(lang)
    expect(t.held, lang).toBeUndefined()
    expect(t.bodyFixed, lang).toBe(true)
    const seen = [t.name, t.body, ...(t.summary ?? []), ...(t.faq ?? []).flatMap(f => [f.q, f.a])].join('\n')
    for (const name of ['Easy Carbo', 'Flourish', 'Excel', 'OxiClean', 'Seachem', ...w.gone]) expect(seen, `${lang}: ${name}`).not.toContain(name)
    for (const s of [w.label, ...w.kept]) expect(t.body, `${lang}: ${s}`).toContain(s)
  }
})

// The chief of staff, 16 Nov 2026: the video guide on where to learn aquascaping named three private hobbyists in passing
// (a group's admin, a website's owner, the keeper of a well-known tank). The names go by hand, each said by role; the group
// and the site stay named. The body, the questions and the title are fixed, since a redo writes from the video's
// transcript, which still says them. The check reads a peer's form of address before a capitalised name, so the test
// needn't repeat the names, and every check is a yes or no, so a failure prints no page text.
test('the guide on where to learn aquascaping names no private person in passing, and is fixed by hand', () => {
  const t = JSON.parse(readFileSync(fileURLToPath(new URL('../../../content/guides/youtube-qzPVpr89Ugo/vi.json', import.meta.url)), 'utf8')) as Translation & Record<string, unknown>
  const all = [t.name, t.body, ...(t.summary ?? []), ...(t.faq ?? []).flatMap(f => [f.q, f.a])].join('\n')
  // A form of address before a capitalised name, a space, a no-break space or an inline tag between; not "anh em" nor
  // "tiếng Anh", and never across a block's tags ("Ghi chú</th>").
  expect(/(?<!\p{L})(?:(?<!tiếng\s)[Aa]nh|[Cc]hị|(?<![Aa]nh\s)[Ee]m|[Bb]ác|[Cc]hú|[Cc]ô)(?:[ \t\u00a0]|&nbsp;|<(?:strong|b|em|i|a)\b[^>]*>)+\p{Lu}/u.test(all), 'a form of address before a name').toBe(false)
  for (const said of [
    'Admin nhóm đã đăng nhiều bài hữu ích trong mục thông báo.',
    'Trang này tìm trên Google là dễ gặp.',
    'Kho bài còn có một topic dài 40 trang về bể nổi tiếng của một người chơi từng dự thi và đạt nhiều giải quốc tế.',
    'Thủy Sinh AZ',
  ]) expect((t.body ?? '').includes(said), said).toBe(true)
  for (const mark of ['bodyFixed', 'faqFixed', 'nameFixed']) expect(t[mark], mark).toBe(true)
})

// The chief of staff, 16 Nov 2026: a Loaches Online article on how a Botia's markings change as it grows printed its
// author's email in each letter's header. The addresses go by hand and the author stays credited. The body is fixed,
// since a redo translates the source page again, which still has them. Every check is a yes or no, so a failure prints
// no page text, and the author is checked by the letters' headers, so the test needn't write the name.
test('the Botia markings guide prints no email address, still credits its author, and is fixed by hand', () => {
  const t = JSON.parse(readFileSync(fileURLToPath(new URL('../../../content/guides/loachesonline-articles-botia-rostrata-development-of-markings-during-growth/vi.json', import.meta.url)), 'utf8')) as Translation & Record<string, unknown>
  const all = [t.name, t.body, ...(t.summary ?? []), ...(t.faq ?? []).flatMap(f => [f.q, f.a])].join('\n')
  expect(all.includes('@'), 'an "@", an address or any of it').toBe(false)
  expect((t.body ?? '').match(/<strong>Từ:<\/strong> \p{Lu}\p{L}+ (?:\p{Lu}\. )?\p{Lu}\p{L}+/gu)?.length, 'letters whose header names their sender').toBe(2)
  expect(t.bodyFixed).toBe(true)
})

// The chief of staff, 16 Nov 2026: the acclimation guide filled a fish bag a third oxygen, the wrong way round (Tetra and
// the trade association's transport code: a third water, two thirds oxygen), and the Lũa material said shop wood comes
// with no chemicals, where a keepers' page tells of oiled wood that killed every fish in a few tanks. Both rested on a
// refused shop alone, and both are mended by hand: the guide's body is fixed, and the material was already.
test('a fish bag is a third water and two thirds oxygen, and shop wood is smelled before use, both fixed by hand', () => {
  const root = fileURLToPath(new URL('../../../', import.meta.url))
  const guide = join(root, 'content/guides/aquatome-tha-ca-moi-mua-vao-be-cach-thuan-nuoc-dung')
  const t = JSON.parse(readFileSync(join(guide, 'vi.json'), 'utf8')) as Translation & { bodyFixed?: boolean }
  expect(t.body).toContain('Túi đựng cá nên có khoảng 1/3 là nước và 2/3 là oxy.')
  expect(t.body).not.toMatch(/1\/3 là oxy/)
  expect(t.bodyFixed).toBe(true)
  const refs = (JSON.parse(readFileSync(join(guide, 'entity.json'), 'utf8')) as { refs: { url: string }[] }).refs.map(r => r.url)
  expect(refs).toEqual(expect.arrayContaining(['https://blog.tetra.net/en-en/fish-transport-and-acclimatisation/', 'https://ornamentalfish.org/wp-content/uploads/OATA-Transport-Code-Oct-2022.pdf']))
  const lua = JSON.parse(readFileSync(join(root, 'content/materials/lua/vi.json'), 'utf8')) as { sections: { about: string }; bodyFixed?: boolean }
  expect(lua.sections.about).not.toContain('không tẩm hóa chất')
  expect(lua.sections.about).toContain('Gỗ có mùi hóa chất thì đừng cho vào bể.')
  expect(lua.sections.about).toContain('đã làm chết hết cá trong vài bể [14]')
  expect(lua.bodyFixed).toBe(true)
  const sources = (JSON.parse(readFileSync(join(root, 'content/materials/lua/entity.json'), 'utf8')) as { sources: { url: string }[] }).sources
  expect(sources[13]?.url).toBe('https://aquariumscience.org/14-10-wood/')
})

// The chief of staff, 16 Nov 2026: the same guide watched new fish in quarantine for 1–2 weeks in a 20–40 L tank, from the
// refused shop alone, where a keeper's page says always at least four weeks and gives no tank size. Mended by hand in the
// three languages it has, each named as a keeper (topic.md), each body fixed so a redo keeps it, the page in each
// language's references (Indonesian and Thai keep their own list), and the research's fact now says the keeper's page.
test('new fish are quarantined at least four weeks, in every language of the guide, fixed by hand', () => {
  const root = fileURLToPath(new URL('../../../', import.meta.url))
  const guide = join(root, 'content/guides/aquatome-tha-ca-moi-mua-vao-be-cach-thuan-nuoc-dung')
  const quarantine = 'https://aquariumscience.org/index.php/12-3-quarantine-tanks'
  const lines = {
    vi: 'Một người chơi khuyên nên luôn giữ cá mới trong bể cách ly ít nhất 4 tuần.',
    id: 'Seorang penghobi menyarankan ikan baru selalu dikarantina minimal 4 minggu.',
    th: 'ผู้เลี้ยงรายหนึ่งแนะนำให้กักโรคปลาใหม่ทุกครั้ง อย่างน้อย 4 สัปดาห์',
  }
  for (const [lang, line] of Object.entries(lines)) {
    const t = JSON.parse(readFileSync(join(guide, `${lang}.json`), 'utf8')) as Translation & { bodyFixed?: boolean; refs?: { url: string }[] }
    expect(t.body, lang).toContain(line)
    expect(t.body, lang).not.toMatch(/20–40 (?:L|ลิตร)/)
    expect(t.bodyFixed, lang).toBe(true)
    if (lang !== 'vi') expect(t.refs?.map(r => r.url), lang).toContain(quarantine)
  }
  const refs = (JSON.parse(readFileSync(join(guide, 'entity.json'), 'utf8')) as { refs: { url: string }[] }).refs.map(r => r.url)
  expect(refs).toContain(quarantine)
  const research = JSON.parse(readFileSync(join(root, 'engine-state/topics/aquatome-tha-ca-moi-mua-vao-be-cach-thuan-nuoc-dung.json'), 'utf8')) as { sources: { url: string }[]; facts: { fact: string; source: number }[] }
  const fact = research.facts.find(f => f.fact.includes('at least four weeks'))
  expect(research.sources[fact?.source ?? -1]?.url).toBe(quarantine)
  expect(research.facts.some(f => f.fact.includes('20–40 L'))).toBe(false)
})

// The chief of staff, 18 Dec 2026: a stranger isn't taught to wire 220 V beside a tank. Two guides did it step by step: the
// automatic top-off (relay pins named by their place, under photos of a car's 12 V relays, then a first run with the joints
// bare) and the heater controller (one grey wire was the earth in one line and live in another). Their steps, tests and photos
// are off, and their power limit, which no source gave. What stays says what the thing does and its parts, and leaves the
// 220 V side to an electrician, by the diagram on the unit. A person's, so no writer brings the steps back from the film.
test.each([
  { id: 'youtube-VdIT8peLndI', unit: 'relay', off: ['4_pin_and_5_pin_-12v_and_24v.jpg', 'Socket_for_automotive_relays.jpg', 'Cross_section_of_a_reed_relay.png'] },
  { id: 'youtube-OCqPnXpxHTU', unit: 'máy', off: ['USB_power_outlet_with_light_switch,_wiring_visible.jpg', 'Receptacle_tester_demonstration.jpg'] },
])('$id gives no mains wiring, in words or photos, and leaves the 220 V side to an electrician', async ({ id, unit, off }) => {
  const root = fileURLToPath(new URL('../../../', import.meta.url))
  const dir = join(root, 'content/guides', id)
  const t = JSON.parse(await readFile(join(dir, 'vi.json'), 'utf8')) as Translation
  const said = [t.body, ...t.summary ?? [], ...(t.faq ?? []).flatMap(f => [f.q, f.a]), t.cover].join('\n')
  expect(said).not.toMatch(/đấu (?:dây|nối|vào|xong|đúng|sợi)|đấu chung|sợi (?:xám|đen|trắng|nóng|nguội|cắt)|dây (?:nóng|nguội|mát)|\bchân (?:số )?\d|tuốt|băng keo điện|nối dây|cọc|dây nhảy/)
  expect(said).toContain(`Nhờ thợ điện làm phần 220 V, theo sơ đồ in trên ${unit}.`)
  expect(said).toContain('Trước khi thò tay vào nước, luôn rút phích cắm.')
  expect(said).toContain('Rút phích ra và nhờ thợ điện kiểm tra lại phần 220 V rồi hãy dùng tiếp.')
  expect([t.bodyFixed, t.faqFixed, t.nameFixed]).toEqual([true, true, true])
  const list = JSON.parse(await readFile(join(root, 'engine-state/_part-photos-off.json'), 'utf8')) as Record<string, { guides?: string[] }>
  const entity = await readFile(join(dir, 'entity.json'), 'utf8')
  // Vietnamese is the only language either has, as every guide from a source: one written later is read for these too.
  for (const f of await readdir(dir)) expect(f === 'entity.json' ? '' : await readFile(join(dir, f), 'utf8'), f).not.toMatch(/\b(?:COM|NO|NC)\b|\d\s?W\b|USD|eBay/)
  for (const file of off.map(f => `https://commons.wikimedia.org/wiki/File:${f}`)) {
    expect(entity).not.toContain(file)
    expect(list[file]?.guides).toEqual([id])
  }
})

// The same day, the other two open guides that had a reader work on mains power: a flood light over a tank (cut an extension
// cord, strip it, join it to the light) and a tank set into a wall (move a wall socket and its cable). Right or not, no
// mains wiring of ours is on the site. The rest of each guide stays.
test.each([
  { id: 'youtube-LU_y6OK2qK0', says: 'Nhờ thợ điện làm phần 220 V, theo sơ đồ in trên đèn.', off: 'https://media.aquatome.com/video/LU_y6OK2qK0/at315-hd.webp' },
  { id: 'youtube-9TtB817u8eE', says: 'Có dây điện hay ổ cắm nằm trong chỗ định cắt thì nhờ thợ điện dời, xong rồi mới cắt tường.', off: 'https://commons.wikimedia.org/wiki/File:Wall_almost_finished_to_hold_electric_wires.jpg' },
])('$id leaves mains power to an electrician, and keeps the rest of its build', async ({ id, says, off }) => {
  const root = fileURLToPath(new URL('../../../', import.meta.url))
  const dir = join(root, 'content/guides', id)
  const t = JSON.parse(await readFile(join(dir, 'vi.json'), 'utf8')) as Translation
  const said = [t.name, t.body, ...t.summary ?? [], ...(t.faq ?? []).flatMap(f => [f.q, f.a]), t.cover].join('\n')
  expect(said).not.toMatch(/đấu (?:dây|nối|điện|vào|thêm)|cắt (?:bỏ )?(?:đầu ổ cắm|phích|dây nối dài|một sợi dây nối dài)|tuốt|lõi dây|co nhiệt|tháo mặt ổ cắm|nhổ ghim|rồi (?:mới )?dời (?:dây|ổ cắm)|luồn dây điện|USD/i)
  expect(said).toContain(says)
  expect(said).toContain('Trước khi thò tay vào nước, luôn rút phích cắm.')
  if (id === 'youtube-9TtB817u8eE') expect(t.body).toContain('Ngắt cầu dao phần tường đó trước khi gỡ hay cắt thạch cao.')
  expect((t.body ?? '').match(/<h3>/g)?.length).toBeGreaterThanOrEqual(7)
  expect([t.bodyFixed, t.faqFixed, t.nameFixed]).toEqual([true, true, true])
  expect(await readFile(join(dir, 'entity.json'), 'utf8')).not.toContain(off)
  const list = JSON.parse(await readFile(join(root, 'engine-state/_part-photos-off.json'), 'utf8')) as Record<string, { guides?: string[] }>
  expect(list[off]?.guides).toEqual([id])
})

// The wall's breaker goes off before any plasterboard comes off, wherever the page says to look inside; and a breaker against
// shocks is an electrician's to fit, in each language of the pump's guide.
test('the wall tank turns the breaker off before plasterboard comes off, and an electrician fits the pump guide\'s breaker', () => {
  const guide = (id: string, lang: string) => JSON.parse(readFileSync(fileURLToPath(new URL(`../../../content/guides/${id}/${lang}.json`, import.meta.url)), 'utf8')) as Translation
  const wall = guide('youtube-9TtB817u8eE', 'vi')
  const looks = [wall.body, ...wall.summary ?? []].join('\n').match(/[^.<>\n]*gỡ (?:một mảng |tấm )?thạch cao ra xem/g) ?? []
  expect(looks).toHaveLength(3)
  for (const l of looks) expect(l).toMatch(/ngắt cầu dao .*rồi gỡ|ngắt cầu dao rồi gỡ/)
  for (const [lang, says] of [['vi', 'Việc lắp thì để thợ điện làm.'], ['id', 'Pemasangannya serahkan ke teknisi listrik.'], ['th', 'ให้ช่างไฟเป็นคนติดตั้ง']] as const) {
    const t = guide('aquatome-su-co-may-bom-nuoc-keu-to-giat-cuc-nong-yeu-nhiem-dien-chay', lang)
    expect(t.bodyFixed).toBe(true)
    expect(t.body).toContain(says)
    expect(t.body).not.toContain('GFCI')
  }
})

// The same evening, five more that a word search had missed, and one sentence of a sixth: the moss terrarium (cut the pump's
// cord, wire its plug back on), the coffee-table tank (an old light out of its housing, its wires put back "as they were"), the
// tank under a flood light, the two-bucket water change (a kit that switches the pump), the tank made of an old television
// (open it, cut its wires, break the picture tube), and the arowana tank's wall switch.
test.each([
  { id: 'youtube-9zhkRJllCNg', says: ['Đừng cắt dây bơm: dây đó mang điện lưới 220 V.', 'Rút phích ra và nhờ thợ điện kiểm tra lại phần 220 V rồi hãy dùng tiếp.'], off: ['https://commons.wikimedia.org/wiki/File:M16_cable_gland.jpg', 'https://media.aquatome.com/video/9zhkRJllCNg/at335-hd.webp'], sections: 7 },
  { id: 'youtube-SAO9fY_5ATA', says: ['Nhờ thợ điện làm phần 220 V của đèn, theo sơ đồ in trên đèn.', 'Rút phích ra và nhờ thợ điện kiểm tra lại phần 220 V rồi hãy dùng tiếp.', 'đừng để ổ nối dài trong chân đế, ngay dưới bể nước'], off: ['https://media.aquatome.com/video/SAO9fY_5ATA/at1130-hd.webp'], sections: 9 },
  { id: 'youtube-OBvaJ0FgHPI', says: ['Đem vào nhà thì nhờ thợ điện làm phần 220 V, theo sơ đồ in trên đèn.'], off: [], sections: 8 },
  { id: 'youtube-XtekO7RRRcA', says: ['Nhờ thợ điện làm phần 220 V của bộ châm nước tự động, theo sơ đồ đi kèm, sao cho timer bật được bơm và bộ này ngắt được bơm khi xô gần cạn.', 'Đừng cắt dây bơm.'], off: [], sections: 6 },
  { id: 'youtube-z3PJqCTO8uQ', says: ['thì nhờ thợ điện đi dây và lắp một công tắc âm tường gần cửa ra vào.'], off: [], sections: 8 },
  { id: 'youtube-oc5mid3nQLY', says: ['Mở tivi, tháo bóng hình và xử lý cho an toàn là việc của thợ sửa tivi, đừng tự làm.'], off: ['https://commons.wikimedia.org/wiki/File:CRT_Television_Screen.jpg', 'https://commons.wikimedia.org/wiki/File:Mini_Star_416_-_cathode_ray_tube_with_deflection_coils-2212.jpg', 'https://media.aquatome.com/video/oc5mid3nQLY/at640-hd.webp', 'https://media.aquatome.com/video/oc5mid3nQLY/at650-hd.webp', 'https://media.aquatome.com/video/oc5mid3nQLY/at660-hd.webp'], sections: 1 },
])('$id has no reader work on mains power or open a television', async ({ id, says, off, sections }) => {
  const root = fileURLToPath(new URL('../../../', import.meta.url))
  const dir = join(root, 'content/guides', id)
  const t = JSON.parse(await readFile(join(dir, 'vi.json'), 'utf8')) as Translation
  const said = [t.name, t.body, ...t.summary ?? [], ...(t.faq ?? []).flatMap(f => [f.q, f.a]), t.cover].join('\n')
  expect(said).not.toMatch(/(?<!Đừng )cắt (?:hết |bỏ )?dây (?:bơm(?! theo trang này)|nguồn|nối)|đấu (?:lại|dây|nối)|ốc siết cáp|chấn lưu|đầu dây|hộp đấu nối|nối bơm với|Dự định sắp tới|tấm lưng|xả khí|rạch|búa|gõ|bo mạch|cắm điện bơm vào timer|ổ nối dài nằm trong|luồn ra ngoài qua/iu)
  for (const x of says) expect(said).toContain(x)
  // The picture tube's guide has no tank standing yet, and the arowana tank's line is about a wall, not the water.
  if (!['youtube-oc5mid3nQLY', 'youtube-z3PJqCTO8uQ'].includes(id)) expect(said).toContain('Trước khi thò tay vào nước, luôn rút phích cắm.')
  if (id !== 'youtube-z3PJqCTO8uQ') expect(said).toContain('Hình hay clip nào làm khác, kể cả clip trên trang này, thì cũng đừng làm theo.')
  expect((t.body ?? '').match(/<h3>/g)?.length).toBeGreaterThanOrEqual(sections)
  expect([t.bodyFixed, t.faqFixed, t.nameFixed]).toEqual([true, true, true])
  const entity = await readFile(join(dir, 'entity.json'), 'utf8')
  const list = JSON.parse(await readFile(join(root, 'engine-state/_part-photos-off.json'), 'utf8')) as Record<string, { guides?: string[] }>
  for (const x of off) { expect(entity).not.toContain(x); expect(list[x]?.guides).toContain(id) }
  // A picture under a heading the text no longer has goes to the end of the page: here every one left has its heading.
  if (id === 'youtube-9zhkRJllCNg' || id === 'youtube-oc5mid3nQLY') for (const f of (JSON.parse(entity) as { video: { figures: { heading: string }[] } }).video.figures) expect(t.body).toContain(`<h3>${f.heading}</h3>`)
})

// The chief of staff, 20 Dec 2026: on a guide whose wiring step was cut, a picture stays only if it can be told not to show what
// the cut act left in view (an opened or re-wired fitting, a cord or socket arrangement, a hole made for a cord), or if it
// shows another thing than its part explains. On the coffee-table tank: cords and a box at the stand's foot, where its part
// warns against an extension socket; a cord at the closed stand's rear, an arrangement the page now tells the reader not to
// make; and, under the filter's part, a frame with no filter media in it. On the float-switch guide: a cut-open float of
// another kind than its part explains, and a sump with no float in it under the part on fitting the float. Each is off its
// guide and on the list the picture step reads, a frame with the seconds within 10 of it, so a guide written again doesn't
// bring it back. The tank lit from below at 1870 s stays: no cord, switch, socket, fitting, hole or the stand's rear is in
// it, the page still says a light shines up from the stand, and it is the guide's and its series' head (guide-frames.json).
// That evening the chief ruled a picture off where mains wiring made by hand, left bare or opened is in view: on the pot-lamp
// guide, a socket whose cord is joined by hand at connector blocks, offered as the socket to use where the guide's materials
// name a ready-made pendant cord set; and a floodlight with a bare cable end, on each shown guide that held it: the floodlight
// guide and the blackwater tank (the test is what the picture shows, not the guide). No guide's head moves: a stock photo of a
// part is never a guide's head (lib/mentions.ts guideImages). On the baby-turtle pond guide, a hair-grass bed on round granules
// whose on-screen caption calls it the gravel bed, where the page says to use only fine sand and gravel too big to swallow,
// since a turtle eats the middle sizes and can die of them: a don't-do of that page, so barred for that guide only.
// On 21 Dec a look at every section stock photo stored by a guide out of hold, each read alone by fresh readers, took off
// three more, each barred on every guide (the chief of staff): the cut-open float switch, now for what it shows (its case open,
// its switch and terminals in view), off the float guide where it stood under two parts; a lamp's ballast and lamp holder out
// of any housing, off the shop-light guide; and an LED strip's driver with a mains cord's stripped wires in its screw
// terminals, off the LED-tube guide.
// The same day's look at the video frames took off the head and share image of a guide on cheap tank lights: of six fresh
// reads of that still alone, three name loose wire ends with nothing fitted on them at the top of a hung ceiling lamp, and
// three can't tell (the chief of staff's call). The guide's next still, at 155 s, leads it now.
// And the head and share image of the guide on what to buy before a betta: of six fresh reads of that still alone, six name
// one fish flat on the bottom of its cup, its fins spread and slack (the chief of staff's call). A swimming betta leads it.
// And a shop's wall box off the bonsai tank guide, no head: of six reads, two name loose wire ends fanned out under it, and
// nothing shows or says what feeds it (the chief of staff's call). And a bare, lit LED chip on two crocodile clips, off a held
// guide on hanging a lamp: nothing shows or says what feeds that either (the chief of staff's call). And a still of the
// plywood tank guide, too soft to be drawn: two of six reads name two wires joined by hand at a wall plate.
// And a circuit board with a joint closed with tape on a thin lead at its edge, off the guide on an LED light made at home:
// a guide's words on its supply cover only a still of its own device, and nothing shows or says what feeds this one. Both it
// and the LED chip are stock photos, so each is barred on every guide (the chief of staff, 21 Dec).
// And three video guides' heads where a reader can take a fish for dead, with no words beside it that say otherwise: a dark
// animal on the gravel under an algae scrubber, a pale shape flat on a shop tank's gravel, and a pale fish on the floor among
// red ones. A fish lies for as long as its scene runs, so each scene is barred whole. Its cut was not measured, which needs
// the video, so the bar runs up to the nearest still that shows another scene, the widest it can be. The third video comes
// back to its scene, so all of it is barred but the two seconds whose stills stand (the chief of staff, 21 Dec).
// And 24 pictures under guides' parts, off 29 places, where a reader can take a fish for dead: of six fresh reads of each
// alone, two or more name one and fewer clear it, no words beside it (its caption's or its part's) say that it rests or how
// its kind lives, and its part is not on a fish sick, treated, taken or dead. Two are stock photos, barred on every guide. A
// still is barred up to the nearest stills that show another scene, or for ten seconds either side where another still of
// its scene stands. The ones that stay by that rule are held off cards (guide-heads.test.ts) (the chief of staff, 21 Dec).
test.each([
  { id: 'youtube-SAO9fY_5ATA', url: 'https://media.aquatome.com/video/SAO9fY_5ATA/at1600-hd.webp', t: 1600, emptied: 'Van một chiều và cách đi dây khí' },
  { id: 'youtube-SAO9fY_5ATA', url: 'https://media.aquatome.com/video/SAO9fY_5ATA/at1260-hd.webp', t: 1260, emptied: 'Trải nền hạt thủy tinh' },
  { id: 'youtube-SAO9fY_5ATA', url: 'https://media.aquatome.com/video/SAO9fY_5ATA/at1280-hd.webp', t: 1280, emptied: '' },
  { id: 'youtube-SAO9fY_5ATA', url: 'https://media.aquatome.com/video/SAO9fY_5ATA/at1340-hd.webp', t: 1340, emptied: 'Lọc sủi tầng sôi cho bể bàn trà' },
  { id: 'youtube-VdIT8peLndI', url: 'https://commons.wikimedia.org/wiki/File:Float_switch_off.jpg', t: undefined, emptied: 'Phao, relay và adapter làm gì', everywhere: true },
  { id: 'youtube-VdIT8peLndI', url: 'https://commons.wikimedia.org/wiki/File:Reef_Aquarium_New_Sump.jpg', t: undefined, emptied: 'Lắp phao lên bể và giữ an toàn', everywhere: true },
  { id: 'youtube--kWRT3X_uPE', url: 'https://commons.wikimedia.org/wiki/File:20250228_LeereLampenfassung_DSC02672_fromRaw_PtrQs.jpg', t: undefined, emptied: 'Lắp đui đèn vào chao', everywhere: true },
  { id: 'youtube-LU_y6OK2qK0', url: 'https://commons.wikimedia.org/wiki/File:Led_flood_outdoor_lamp.JPG', t: undefined, emptied: 'Vì sao đèn pha LED dùng được cho bể thủy sinh', everywhere: true },
  { id: 'youtube-arwgrqnRe-o', url: 'https://commons.wikimedia.org/wiki/File:Led_flood_outdoor_lamp.JPG', t: undefined, emptied: 'Chọn đèn cho bể nước đen', everywhere: true },
  { id: 'youtube-HLrQzpFLI5U', url: 'https://commons.wikimedia.org/wiki/File:Float_switch_off.jpg', t: undefined, emptied: 'Phao điện là gì và hoạt động ra sao', everywhere: true },
  { id: 'youtube-HLrQzpFLI5U', url: 'https://commons.wikimedia.org/wiki/File:Float_switch_off.jpg', t: undefined, emptied: 'Chiều lắp phao quyết định khi nào còi kêu', everywhere: true },
  { id: 'youtube-eAYYKYfvtX0', url: 'https://commons.wikimedia.org/wiki/File:Cold-cathode_fluorescent_lamp_connected_to_transformer.jpg', t: undefined, emptied: 'Lắp máng đèn', everywhere: true },
  { id: 'youtube-_EYC3obFY4w', url: 'https://commons.wikimedia.org/wiki/File:How_to_wire_LED-strip.JPG', t: undefined, emptied: 'Vì sao nên quấn dây LED quanh ống PVC', everywhere: true },
  { id: 'youtube-A-FCn_K1X5g', url: 'https://commons.wikimedia.org/wiki/File:Eleocharis_parvula-3-veda_aquarium-bengaluru-India.jpg', t: undefined, emptied: 'Trồng cây ao và bổ sung phân' },
  { id: 'youtube-e0oyJw7PaL4', url: 'https://media.aquatome.com/video/e0oyJw7PaL4/at240-hd.webp', t: 240, emptied: 'Các loại đèn đã thử và giá tham khảo' },
  { id: 'youtube-SkR_Mbh3qzE', url: 'https://media.aquatome.com/video/SkR_Mbh3qzE/at65-hd.webp', t: 65, emptied: 'Vì sao betta cần sưởi' },
  { id: 'youtube-UK4S3ZFTTS8', url: 'https://media.aquatome.com/video/UK4S3ZFTTS8/at545-hd.webp', t: 545, emptied: '' },
  { id: 'youtube-xU-Lb0cpV9U', url: 'https://commons.wikimedia.org/wiki/File:High_Power_COB-LED_with_low_current_at_5pct.JPG', t: undefined, emptied: '', everywhere: true },
  { id: 'youtube-lnOzt5QoSzY', url: 'https://commons.wikimedia.org/wiki/File:Circuit_board_2.jpg', t: undefined, emptied: 'Đấu dây các mạch', everywhere: true },
  { id: 'youtube-6FDUfglurns', url: 'https://media.aquatome.com/video/6FDUfglurns/at420-hd.webp', t: 420, emptied: '' },
  { id: 'youtube--PSAFtluTy4', url: 'https://media.aquatome.com/video/-PSAFtluTy4/at24-hd.webp', t: 24, emptied: 'Gỡ rêu bằng tay và dụng cụ', scene: [0, 65] },
  { id: 'youtube-MHdRdN3t0i8', url: 'https://media.aquatome.com/video/MHdRdN3t0i8/at440-hd.webp', t: 440, emptied: '', scene: [0, 599] },
  { id: 'youtube-uHt88QgoeZY', url: 'https://media.aquatome.com/video/uHt88QgoeZY/at44-hd.webp', t: 44, emptied: 'Dấu hiệu cá, tép nhảy ra ngoài', scene: [0, 133], but: [0, 20] },
  { id: 'youtube-mmg1EIMdbkU', url: 'https://commons.wikimedia.org/wiki/File:Moenkhausia_costae_(ZSM-007586).jpg', t: undefined, emptied: '', everywhere: true },
  { id: 'youtube--bQ0WmRct84', url: 'https://media.aquatome.com/video/-bQ0WmRct84/at195-hd.webp', t: 195, emptied: '', scene: [166, 205], but: [205] },
  { id: 'youtube-2Spfw4pWphk', url: 'https://media.aquatome.com/video/2Spfw4pWphk/at460-hd.webp', t: 460, emptied: '', scene: [381, 519] },
  { id: 'youtube-dNppH_3q7uw', url: 'https://media.aquatome.com/video/dNppH_3q7uw/at130-hd.webp', t: 130, emptied: '', scene: [96, 144] },
  { id: 'youtube-8afh_cil1IM', url: 'https://commons.wikimedia.org/wiki/File:The_complete_aquarium_book;_the_care_and_breeding_of_goldfish_and_tropical_fishes_(1936)_(20049231384).jpg', t: undefined, emptied: 'Bảo vệ cá và giảm đèn trong lúc xử lý', everywhere: true },
  { id: 'youtube-jPF9kXcR3ZA', url: 'https://commons.wikimedia.org/wiki/File:The_complete_aquarium_book;_the_care_and_breeding_of_goldfish_and_tropical_fishes_(1936)_(20049231384).jpg', t: undefined, emptied: '', everywhere: true },
  { id: 'youtube-mSA2Qe9dv44', url: 'https://commons.wikimedia.org/wiki/File:The_complete_aquarium_book;_the_care_and_breeding_of_goldfish_and_tropical_fishes_(1936)_(20049231384).jpg', t: undefined, emptied: '', everywhere: true },
  { id: 'youtube-Fu2brnj_kuk', url: 'https://commons.wikimedia.org/wiki/File:The_complete_aquarium_book;_the_care_and_breeding_of_goldfish_and_tropical_fishes_(1936)_(20049231384).jpg', t: undefined, emptied: '', everywhere: true },
  { id: 'youtube-an_VB8nHpk4', url: 'https://commons.wikimedia.org/wiki/File:The_complete_aquarium_book;_the_care_and_breeding_of_goldfish_and_tropical_fishes_(1936)_(20049231384).jpg', t: undefined, emptied: '', everywhere: true },
  { id: 'youtube-EOoIy3lGrxY', url: 'https://commons.wikimedia.org/wiki/File:The_complete_aquarium_book;_the_care_and_breeding_of_goldfish_and_tropical_fishes_(1936)_(20049231384).jpg', t: undefined, emptied: 'Gửi cá sang bể tạm thế nào cho đỡ sốc', everywhere: true },
  { id: 'youtube-ERomxf3YVHs', url: 'https://media.aquatome.com/video/ERomxf3YVHs/at395-hd.webp', t: 395, emptied: '' },
  { id: 'youtube-LU_y6OK2qK0', url: 'https://media.aquatome.com/video/LU_y6OK2qK0/at95-hd.webp', t: 95, emptied: 'Đèn pha khác đèn thủy sinh chuyên dụng ở đâu', scene: [6, 374] },
  { id: 'youtube-0KkgA9W52kQ', url: 'https://media.aquatome.com/video/0KkgA9W52kQ/at705-hd.webp', t: 705, emptied: '' },
  { id: 'youtube-0MzfLrSqfXY', url: 'https://media.aquatome.com/video/0MzfLrSqfXY/at80-hd.webp', t: 80, emptied: '' },
  { id: 'youtube-6SZOh445BG8', url: 'https://media.aquatome.com/video/6SZOh445BG8/at465-hd.webp', t: 465, emptied: '' },
  { id: 'youtube-CB0xdwzxQ_4', url: 'https://media.aquatome.com/video/CB0xdwzxQ_4/at480-hd.webp', t: 480, emptied: '', scene: [470, 609], but: [470] },
  { id: 'youtube-CB0xdwzxQ_4', url: 'https://media.aquatome.com/video/CB0xdwzxQ_4/at610-hd.webp', t: 610, emptied: '', scene: [481, 634] },
  { id: 'youtube-Gqf_mMnUbUU', url: 'https://media.aquatome.com/video/Gqf_mMnUbUU/at106-hd.webp', t: 106, emptied: '', scene: [87, 158] },
  { id: 'youtube-Jf2NkrQm6pg', url: 'https://media.aquatome.com/video/Jf2NkrQm6pg/at205-hd.webp', t: 205, emptied: 'Dùng thuốc và muối khi cách ly', scene: [166, 244] },
  { id: 'youtube-LEFJcwQdUvU', url: 'https://media.aquatome.com/video/LEFJcwQdUvU/at60-hd.webp', t: 60, emptied: '' },
  { id: 'youtube-RSG9M7lgzG8', url: 'https://media.aquatome.com/video/RSG9M7lgzG8/at95-hd.webp', t: 95, emptied: '' },
  { id: 'youtube-Z09QE4PpB9Q', url: 'https://media.aquatome.com/video/Z09QE4PpB9Q/at840-hd.webp', t: 840, emptied: '', scene: [830, 956], but: [830] },
  { id: 'youtube-d1IqnjVMBnI', url: 'https://media.aquatome.com/video/d1IqnjVMBnI/at180-hd.webp', t: 180, emptied: '', scene: [136, 229] },
  { id: 'youtube-oTi2e3FQKHE', url: 'https://media.aquatome.com/video/oTi2e3FQKHE/at90-hd.webp', t: 90, emptied: '' },
  { id: 'youtube-oTi2e3FQKHE', url: 'https://media.aquatome.com/video/oTi2e3FQKHE/at420-hd.webp', t: 420, emptied: '', scene: [401, 479] },
  { id: 'youtube-tPF5788brsw', url: 'https://media.aquatome.com/video/tPF5788brsw/at250-hd.webp', t: 250, emptied: '', scene: [236, 284] },
  { id: 'youtube-u7kayU6-NGY', url: 'https://media.aquatome.com/video/u7kayU6-NGY/at310-hd.webp', t: 310, emptied: 'Chân bể', scene: [271, 354] },
  { id: 'youtube-wICf_0o6ys4', url: 'https://media.aquatome.com/video/wICf_0o6ys4/at500-hd.webp', t: 500, emptied: '' },
  { id: 'youtube-NOEpK-M6av4', url: 'https://media.aquatome.com/video/NOEpK-M6av4/at155-hd.webp', t: 155, emptied: '', scene: [131, 384] },
])('$id shows no $url', async ({ id, url, t, emptied, everywhere, scene, but }) => {
  const root = fileURLToPath(new URL('../../../', import.meta.url))
  const entity = await readFile(join(root, 'content/guides', id, 'entity.json'), 'utf8')
  const list = JSON.parse(await readFile(join(root, 'engine-state/_part-photos-off.json'), 'utf8')) as Record<string, { guides?: string[]; seconds?: number[] }>
  expect(entity).not.toContain(url)
  // A file barred for what it shows is barred on every guide (no `guides`: see the check below); one barred for what its
  // page says, for its guide alone.
  if (everywhere) expect(list[url] && !('guides' in list[url])).toBe(true)
  else expect(list[url]?.guides).toEqual([id])
  if (t !== undefined) for (const s of [t - 10, t, t + 10]) if (!LEFT_OPEN[url]?.seconds.includes(s)) expect(list[url]?.seconds).toContain(s)
  // A scene barred whole: every second of it but the ones named, whose own stills stand.
  if (scene) expect(Array.from({ length: scene[1]! - scene[0]! + 1 }, (_, i) => scene[0]! + i).filter(s => !list[url]?.seconds?.includes(s))).toEqual(but ?? [])
  // The guide keeps its list of figures, even an empty one, so the picture step passes it by; a part whose only picture went
  // keeps no figure under its heading. Not once the engine has written the guide again since: a body no person fixed starts
  // with no list, and stays so while YouTube or Commons refuses the step, which then fills it outside the barred seconds.
  const { updatedAt, video } = JSON.parse(entity) as GuideEntity
  const { bodyFixed } = JSON.parse(await readFile(join(root, 'content/guides', id, 'vi.json'), 'utf8')) as Translation
  const figures = video?.figures
  if (bodyFixed || updatedAt <= '2026-12-21') {
    expect(Array.isArray(figures)).toBe(true)
    if (emptied) expect(figures?.map(f => f.heading)).not.toContain(emptied)
  }
  // Nor does it ever keep another still inside the seconds barred with this one.
  if (t !== undefined) expect((figures ?? []).flatMap(f => f.moments.map(m => m.t)).filter(s => list[url]?.seconds?.includes(s))).toEqual([])
})

// The chief of staff, 21 Dec 2026: a frame taken off is barred with every second from 10 before it to 10 after. The picture
// step cuts frames 5 seconds before a planned time and 5 and 10 after it, so a guide written again could land beside a single
// barred second and bring the same picture back. A second left open is named here with its reason: its own still was looked at.
const barredSpan = (t: number) => Array.from({ length: 21 }, (_, i) => t - 10 + i).filter(s => s >= 0)
const LEFT_OPEN: Record<string, { seconds: number[]; why: string }> = {
  'https://media.aquatome.com/video/UK4S3ZFTTS8/at545-hd.webp': { seconds: [555], why: 'the still at 555 s is clean, the wall box out of its frame, and it stays' },
  'https://media.aquatome.com/video/6FDUfglurns/at420-hd.webp': { seconds: [410], why: 'the still at 410 s is clean, the tank seen from its other end with no socket or cord, and it stays' },
  'https://media.aquatome.com/video/-bQ0WmRct84/at195-hd.webp': { seconds: [205], why: 'the still at 205 s shows a red bucket: none of its six readers names a fish so' },
  'https://media.aquatome.com/video/0MzfLrSqfXY/at80-hd.webp': { seconds: [75], why: 'of six reads of its own still one names a fish so, and it takes two to take a picture off' },
  'https://media.aquatome.com/video/6SZOh445BG8/at465-hd.webp': { seconds: [470], why: 'of six reads of its own still one names a fish so, and it takes two to take a picture off' },
  'https://media.aquatome.com/video/CB0xdwzxQ_4/at480-hd.webp': { seconds: [470], why: 'the still at 470 s shows two bettas in cups: three of its six readers clear it, and none names a fish so' },
  'https://media.aquatome.com/video/LEFJcwQdUvU/at60-hd.webp': { seconds: [66], why: 'of six reads of its own still one names a fish so, and it takes two to take a picture off' },
  'https://media.aquatome.com/video/RSG9M7lgzG8/at95-hd.webp': { seconds: [88], why: 'the still at 88 s shows the small tank on its stand: none of its six readers names a fish so' },
  'https://media.aquatome.com/video/Z09QE4PpB9Q/at840-hd.webp': { seconds: [830], why: 'the still at 830 s was read and cleared' },
  'https://media.aquatome.com/video/oTi2e3FQKHE/at90-hd.webp': { seconds: [80], why: 'the still at 80 s was read and cleared' },
  'https://media.aquatome.com/video/wICf_0o6ys4/at500-hd.webp': { seconds: [505], why: 'the still at 505 s was read and cleared' },
}
test('every frame taken off is barred with every second within 10 of it, but for the ones named as left open', async () => {
  const root = fileURLToPath(new URL('../../../', import.meta.url))
  const list = JSON.parse(await readFile(join(root, 'engine-state/_part-photos-off.json'), 'utf8')) as Record<string, { seconds?: number[] }>
  const at = (url: string) => /^https:\/\/media\.aquatome\.com\/video\/[^/]+\/a?t(\d+)(?:-hd)?\.webp$/.exec(url)?.[1]
  const open: Record<string, number[]> = {}
  for (const [url, { seconds }] of Object.entries(list)) {
    const t = at(url)
    if (t === undefined) { expect(seconds, url).toBeUndefined(); continue }
    const missing = barredSpan(Number(t)).filter(s => !seconds?.includes(s))
    if (missing.length) open[url] = missing
  }
  // Exact both ways: a second missing that isn't named fails, and so does one named here that is barred after all.
  expect(open).toEqual(Object.fromEntries(Object.entries(LEFT_OPEN).map(([url, o]) => [url, o.seconds])))
})

// The chief of staff, 20 Dec 2026: a stock photo taken off for what it shows (mains wiring made by hand, left bare or opened)
// comes off every guide that shows it, not only the one it was found on, since a stock photo stands on many: the socket
// joined by hand, the floodlight's bare cable end, and the sump with a bare or open wire end at its wall, on 31 guides more.
// The list bars each on every guide (an entry with no `guides`), so the picture step never picks it again. That bar works only
// when a guide's parts are picked (video-images.ts), never on parts already stored, so this check guards the guides: none
// out of hold stores the file. A held guide doesn't show; the ones still storing it are named here, owed a mend before the
// reader-fit gate lets them out (gate.ts), and a guide let out still storing it fails here. On 21 Dec the held ones were
// mended too (the floodlight off 5, the sump off 15; the chief of staff), so none is named, and a held guide storing one fails.
// The 21 Dec look's three (the float switch, the lamp's ballast, the LED strip's driver) were stored by no held guide, nor were
// that day's last two (the LED chip on clips, the circuit board), nor two where a reader can take a fish for dead (a specimen
// out of water, an old plate).
const BARRED_EVERYWHERE: Record<string, string[]> = {
  'https://commons.wikimedia.org/wiki/File:20250228_LeereLampenfassung_DSC02672_fromRaw_PtrQs.jpg': [],
  'https://commons.wikimedia.org/wiki/File:Led_flood_outdoor_lamp.JPG': [],
  'https://commons.wikimedia.org/wiki/File:Reef_Aquarium_New_Sump.jpg': [],
  'https://commons.wikimedia.org/wiki/File:Float_switch_off.jpg': [],
  'https://commons.wikimedia.org/wiki/File:Cold-cathode_fluorescent_lamp_connected_to_transformer.jpg': [],
  'https://commons.wikimedia.org/wiki/File:How_to_wire_LED-strip.JPG': [],
  'https://commons.wikimedia.org/wiki/File:High_Power_COB-LED_with_low_current_at_5pct.JPG': [],
  'https://commons.wikimedia.org/wiki/File:Circuit_board_2.jpg': [],
  'https://commons.wikimedia.org/wiki/File:Moenkhausia_costae_(ZSM-007586).jpg': [],
  'https://commons.wikimedia.org/wiki/File:The_complete_aquarium_book;_the_care_and_breeding_of_goldfish_and_tropical_fishes_(1936)_(20049231384).jpg': [],
}
test.each(Object.entries(BARRED_EVERYWHERE))('no guide out of hold stores %s, and the picture step bars it on every guide', async (url, owed) => {
  const root = fileURLToPath(new URL('../../../', import.meta.url))
  const list = JSON.parse(await readFile(join(root, 'engine-state/_part-photos-off.json'), 'utf8')) as Record<string, { guides?: string[] }>
  expect(list[url] && !('guides' in list[url])).toBe(true)
  const shown: string[] = [], held: string[] = []
  for (const id of await readdir(join(root, 'content/guides'))) {
    const dir = join(root, 'content/guides', id)
    if (!(await readFile(join(dir, 'entity.json'), 'utf8').catch(() => '')).includes(url)) continue
    const langs = (await readdir(dir)).filter(f => f !== 'entity.json' && f.endsWith('.json'))
    const holds = await Promise.all(langs.map(async f => 'held' in (JSON.parse(await readFile(join(dir, f), 'utf8')) as object)))
    if (holds.length && holds.every(Boolean)) held.push(id)
    else shown.push(id)
  }
  expect(shown).toEqual([])
  for (const id of held) expect(owed).toContain(id)
})

// Then a reader went through the build guides whole, not by words (its first 144 texts). A pump water got into was opened, dried
// and plugged in to try, and hung by its own cord; a UV light was taken apart only switched off; a keeper's light had its
// transformer changed and its burnt housing refitted; powerheads were bored out round the impeller, under water. An LED
// light's supply only lacked "unplug first".
test.each([
  { file: 'aquatome-may-sui-oxy-cong-dung-co-ton-dien-khong-su-co-vao-nuoc-va-cach-tao-oxy-khi-khong/vi', says: ['Đừng mở vỏ máy, cũng đừng cắm điện chạy thử.', 'Thay máy mới, hoặc nhờ thợ điện kiểm tra rồi mới dùng lại.', 'thì ngắt cầu dao trước rồi mới rút phích', 'Ổ cắm hay dây điện cũng ướt thì ngắt cầu dao trước.'], never: /vỏ máy thì mở|(?<!tự )làm khô máy|chạy thử vài phút|bằng chính dây điện/u, faq: true },
  { file: 'aquatome-may-sui-oxy-cong-dung-co-ton-dien-khong-su-co-vao-nuoc-va-cach-tao-oxy-khi-khong/id', says: ['Jangan membuka casingnya, dan jangan mencolokkannya lagi untuk mencoba.', 'minta tukang listrik memeriksanya dulu', 'matikan MCB dulu, baru cabut steker'], never: /buka casingnya kalau|keringkan (?:di|1)|coba nyalakan|gantung pompa/iu, faq: true },
  { file: 'aquatome-may-sui-oxy-cong-dung-co-ton-dien-khong-su-co-vao-nuoc-va-cach-tao-oxy-khi-khong/th', says: ['อย่าเปิดฝาเครื่อง และอย่าเสียบปลั๊กเพื่อลองเครื่อง', 'หรือให้ช่างไฟตรวจก่อนนำกลับมาใช้', 'ให้สับเบรกเกอร์ลงก่อนแล้วค่อยถอดปลั๊ก'], never: /ถ้าเปิดฝาเครื่องได้|ผึ่งไว้ใน|ผึ่งในที่|ลองเปิด|แขวนปั๊ม/u, faq: true },
  { file: 'aquariumcoop-blogs-aquarium-aquarium-air-pump/vi', says: ['Lót một chiếc khăn nhỏ'], never: /bằng chính dây điện/u },
  { file: 'aquariumbreeder-uv-sterilizer-in-aquarium/vi', says: ['phải tắt đèn và rút phích', 'rút phích đèn và máy bơm', 'Bộ phận khác hỏng thì nhờ thợ sửa, đừng tháo thêm gì.'], never: /Bộ phận nào hỏng thì tháo đèn/u },
  { file: 'loachesonline-articles-my-clown-loach-aquarium/vi', says: ['Việc đi dây và lắp bảng công tắc như vậy thì nhờ thợ điện làm.', 'Dùng lại vỏ lọc như vậy thì đừng cắm điện cho nó.'], never: /Biến áp|chấn lưu|Vỏ đèn/u },
  { file: 'loachesonline-articles-water-movement-in-the-loach-aquarium/vi', says: ['Đừng khoét, mài hay nới phần nhựa nào của powerhead để tăng dòng.', 'rút phích ra và đừng dùng máy đó nữa', 'đầu nối ống tháo rời được, không phải thân máy'], never: /cách hơi lạ|khoét rộng|mũi khoét|bo tròn|gỡ tấm|sửa được theo cách tương tự|chứng minh làm máy chạy mạnh/iu },
  { file: 'youtube-4rLFh3Q_FEA/vi', says: ['Rút phích driver khỏi ổ điện, rồi dùng tua vít 4 cạnh', 'lúc driver đã rút phích'], never: /<li>Dùng tua vít|để mở driver/u, faq: true },
])('$file has no reader open a wet or live mains device', async ({ file, says, never, faq }) => {
  const root = fileURLToPath(new URL('../../../', import.meta.url))
  const t = JSON.parse(await readFile(join(root, 'content/guides', `${file}.json`), 'utf8')) as Translation
  const said = [t.name, t.body, ...t.summary ?? [], ...(t.faq ?? []).flatMap(f => [f.q, f.a])].join('\n')
  for (const x of says) expect(said).toContain(x)
  expect(said).not.toMatch(never)
  expect(t.bodyFixed).toBe(true)
  if (faq) expect(t.faqFixed).toBe(true)
  // The saved facts a later language is written from
  if (file.startsWith('aquatome-')) for (const part of [t.body, t.summary?.join('\n'), t.faq?.map(f => f.a).join('\n')]) expect(part).toMatch(/ngắt cầu dao trước|matikan MCB dulu|สับเบรกเกอร์ลงก่อน/u)
  if (file.startsWith('aquatome-')) expect(await readFile(join(root, 'engine-state/topics', `${file.split('/')[0]}.json`), 'utf8')).not.toMatch(/open the case|test it for|hang it by/u)
})

// 18 Dec 2026 (the chief of staff, after the fresh reader of the build guides): a mains heater run enclosed in a pipe, outside
// the water its maker has it sit in, is safe only while a pump runs, so neither guide tells how to build one, shows the build
// or lists its parts. A hanging lamp's bulb holder was sawn and sanded, and a light strip's cord lengthened to hang it.
test.each([
  { file: 'youtube-1pUtynNgoYc', says: ['Trang này không hướng dẫn tự làm sưởi ngoài bể. Cây sưởi thì dùng đúng như hãng chỉ dẫn.', 'kể cả clip trên trang này, thì cũng đừng làm theo', 'Rút phích cây sưởi ra, đừng dùng bộ đó nữa.'], never: /khoan|luồn|dán|keo|co nối|cút|nút bịt|<li>|<h3>|\d/iu, heater: [220, 280, 285] },
  { file: 'youtube-AdOl8K9Ri4Q', says: ['cũng không hướng dẫn ghép sưởi vào lọc. Cây sưởi thì dùng đúng như hãng chỉ dẫn.', 'kể cả clip trên trang này, thì cũng đừng làm theo', 'Rút phích cây sưởi ra, đừng dùng phần sưởi đó nữa.', '<h3>Nước chạy trong bộ lọc theo thứ tự nào</h3>'], never: /ống sưởi|buồng sưởi|đoạn sưởi|lắp sưởi|gắn sưởi|khoan|luồn|keo|nút bịt/iu, heater: [76, 92, 112, 122, 136] },
  { file: 'youtube--kWRT3X_uPE', says: ['đừng cưa hay gọt đui đèn'], never: /cưa nhỏ|gọt đui khi cần|(?<!đừng )cưa |mài đui/u },
  { file: 'youtube-A-FCn_K1X5g', says: ['Buộc thêm dây treo để nó lơ lửng phía trên'], never: /Nối thêm dây/u },
])('$file has no reader enclose a mains heater or alter a lamp', async ({ file, says, never, heater }) => {
  const root = fileURLToPath(new URL('../../../', import.meta.url))
  const t = JSON.parse(await readFile(join(root, 'content/guides', file, 'vi.json'), 'utf8')) as Translation
  const said = [t.body, ...t.summary ?? [], ...(t.faq ?? []).flatMap(f => [f.q, f.a])].join('\n')
  for (const x of says) expect(said).toContain(x)
  expect(said).not.toMatch(never)
  expect([t.bodyFixed, t.faqFixed]).toEqual([true, true])
  if (!heater) return
  expect(t.summary?.join('\n')).toContain('Cây sưởi thì dùng đúng như hãng chỉ dẫn.')
  expect(t.nameFixed).toBe(true)
  expect(`${t.name}\n${t.cover}`).not.toMatch(/tự làm sưởi|ghép sưởi|giấu sưởi/iu)
  // No still of the film on the page, and each one listed so the picture step leaves it off, with every second within 10 of it;
  // the guide keeps its list of figures, even an empty one, so the step passes it by. No heater among its equipment.
  const e = JSON.parse(await readFile(join(root, 'content/guides', file, 'entity.json'), 'utf8')) as GuideEntity
  expect(Array.isArray(e.video?.figures)).toBe(true)
  expect((e.video?.figures ?? []).flatMap(f => f.moments ?? [])).toEqual([])
  expect((e.video?.gear ?? []).filter(g => g.category === 'suoi')).toEqual([])
  const off = JSON.parse(await readFile(join(root, 'engine-state/_part-photos-off.json'), 'utf8')) as Record<string, { guides?: string[]; seconds?: number[] }>
  for (const sec of heater) expect(off[`https://media.aquatome.com/video/${file.slice(8)}/at${sec}-hd.webp`], `${sec} s`).toMatchObject({ guides: [file], seconds: expect.arrayContaining(barredSpan(sec)) })
})

// The chief of staff, 16 Nov 2026: no email address in any file under content/, in any field, a page's text or a video's
// title or a photo's credit. The repository is public, and an address belongs to a person. No list of allowed addresses: a
// list would print them here. A failure names the file and the field, never the address (a key with one is named by its
// place, not its words, and so is a key on the way to one). The sweep cuts one from every field of every file each cycle
// (sweep.ts dropEmailsEverywhere), reading them as this does, so a hit here is one it missed: both read a file's strings,
// never its raw text, leave a string that is one link whole (isLink), and read every file but a picture or a video.
// sources/ and engine-state/ join this once their copies are cleaned.
test('no email address in any file under content/', async () => {
  const root = fileURLToPath(new URL('../../../content/', import.meta.url))
  const found: string[] = []
  const walk = (x: unknown, at: string, file: string): void => {
    if (typeof x === 'string') { if (!isLink(x) && hasEmail(x)) found.push(`${file} ${at || '(text)'}`); return }
    if (Array.isArray(x)) { x.forEach((v, i) => walk(v, `${at}[${i}]`, file)); return }
    if (!x || typeof x !== 'object') return
    Object.entries(x).forEach(([k, v], i) => {
      const name = hasEmail(k) ? `(key ${i + 1})` : k
      if (name !== k) found.push(`${file} ${at ? `${at}.` : ''}${name}`)
      walk(v, at ? `${at}.${name}` : name, file)
    })
  }
  for (const f of (await readdir(root, { recursive: true, withFileTypes: true })).filter(d => d.isFile() && !isMediaFile(d.name)).map(d => relative(root, join(d.parentPath, d.name))).sort()) {
    const raw = await readFile(join(root, f), 'utf8')
    if (!mayHoldEmail(raw)) continue
    if (!f.endsWith('.json')) { if (hasEmail(raw)) found.push(`${f} (text)`); continue }
    let data: unknown
    try { data = JSON.parse(raw) } catch { found.push(`${f} (not JSON)`); continue }
    walk(data, '', f)
  }
  expect(found).toEqual([])
}, slow(120_000))

// The chief of staff, 17 Nov 2026 (Thursday's change): no page names a refused site's page (cycle-only.ts REFUSED_SITES), in
// any language or any part of it (references, sources, photos' pages), and no research the engine keeps holds one. A page
// whose text cites its sources by number waits for its text (WAITING), and is held to still having it, so it leaves that
// list the day its text is fixed. A buying list keeps an entry it has (engine-state/shop-lists, not a facts file). No model:
// every string in every file, as `pnpm engine refused-sweep` leaves them (refused-sources.ts refusedScan).
test('no page lists a refused site\'s page in any language, and no kept research cites one', async () => {
  const repo = fileURLToPath(new URL('../../..', import.meta.url))
  const { naming, proxied } = await refusedScan(repo)
  expect(naming, 'run pnpm engine refused-sweep').toEqual(Object.keys(WAITING).sort())
  // No address on a proxy's host (Google's cache, Translate's proxy, a reader proxy), whose original isn't read: none on
  // 17 Nov 2026, and it stays none, so a refused site's facts can't come back through one unseen (the chief of staff).
  expect(proxied).toEqual([])
}, slow(120_000))

// 18 Dec 2026 (the chief of staff, after more of the fresh reader's batches): a chiller made by drilling a mini fridge, a
// lamp's cord run into the wall, and a hang-on filter dunked whole then plugged in are gone. Three builds that never said
// a word about their device's 220 V side (a pump in a food box, twice, and floodlights in a box) have the electrician line.
// The line has two forms (19 Dec 2026, the chief of staff). Where a wiring step was cut there is wiring to do, by the diagram on the device.
// Where a text is silent, the device may have a plug or be home-made: the line says who does the wiring if there is any, and unplugging, in
// its own sentence, is for every reader.
const MAINS_DONE = 'nhờ thợ điện làm phần 220 V theo sơ đồ in trên đèn, và rút phích trước khi thò tay vào nước.'
const MAINS_LINE = 'Chỗ nào phải đấu điện 220 V thì nhờ thợ điện làm. Rút phích trước khi thò tay vào nước.'
test.each([
  { file: 'youtube-n5s8Cu59-NM', says: ['Trang này không hướng dẫn tự làm chiller từ tủ lạnh.', 'đừng tự khoan vỏ hay tháo bộ phận của nó', 'Rút phích tủ ra, đừng dùng tủ đó nữa.', '<h3>Nối chiller vào bể</h3>'], never: /mũi khoan|khoan lỗ|luồn ống|tháo cửa|ngăn đá|ống tưới|keo bọt|tủ lạnh mini/iu, fixed: ['nameFixed', 'bodyFixed', 'faqFixed'] },
  { file: 'youtube-fc2vp6Hvo2I', says: [`<strong>Bơm.</strong> ${MAINS_LINE}`], never: /làm phần 220 V/u, fixed: ['bodyFixed'] },
  { file: 'youtube-K2U29-mR8a0', says: [`<strong>Hai đèn pha.</strong> ${MAINS_LINE}`], never: /làm phần 220 V/u, fixed: ['bodyFixed'] },
  { file: 'youtube-o9X1DEWskHE', says: [`<strong>Máy bơm.</strong> ${MAINS_LINE}`], never: /làm phần 220 V/u, fixed: ['bodyFixed'] },
  { file: 'youtube-XX61L_oweGg', says: [MAINS_DONE, 'Rút phích đèn ra và nhờ thợ điện xem lại.'], never: /luồn vào tường|đi (?:gọn )?vào tường/iu, fixed: ['bodyFixed', 'faqFixed'] },
  { file: 'youtube-hN27R9bp18M', says: ['Đừng ngâm hay nhúng cả lọc vào nước rồi cắm điện', 'đừng cắm lại, cho đến khi thợ điện đã kiểm tra'], never: /nhúng thẳng vào bể|vào một xô nước|ngâm lọc|thì ngâm vào nước/iu, fixed: ['bodyFixed', 'faqFixed'] },
])('$file has no reader drill a fridge, run a cord into a wall or plug in a soaked filter', async ({ file, says, never, fixed }) => {
  const root = fileURLToPath(new URL('../../../', import.meta.url))
  const t = JSON.parse(await readFile(join(root, 'content/guides', file, 'vi.json'), 'utf8')) as Translation
  const said = [t.name, t.cover ?? '', t.body, ...t.summary ?? [], ...(t.faq ?? []).flatMap(f => [f.q, f.a])].join('\n')
  for (const x of says) expect(said).toContain(x)
  if (never) expect(said).not.toMatch(never)
  for (const mark of fixed) expect(t, mark).toHaveProperty(mark, true)
  if (file !== 'youtube-n5s8Cu59-NM') return
  // The three stock photos of its parts and its drill bit are off the page, and listed so the picture step leaves them off.
  // Its last, the sump under "Nối chiller vào bể", went on 20 Dec with the sump off every guide (the check of files barred on
  // every guide): the list of figures stays, empty, so the picture step passes the guide by.
  const e = JSON.parse(await readFile(join(root, 'content/guides', file, 'entity.json'), 'utf8')) as GuideEntity
  expect(e.video?.figures).toEqual([])
  const off = Object.values(JSON.parse(await readFile(join(root, 'engine-state/_part-photos-off.json'), 'utf8')) as Record<string, { guides?: string[] }>)
  expect(off.filter(o => o.guides?.includes(file)).length).toBeGreaterThanOrEqual(3)
})

// 22 Dec 2026 (the chief of staff): the rule never writes "ngâm hay nhúng cả cái lọc … hoặc cả cái bơm vào nước khi hãng không ghi
// là ngâm được". A rescape guide had the reader stand its filter, a canister, in a bin of water and plug it in. Two guides had the
// whole filter soaked in a bucket. Three more told it so that a reader could take it the same way. A sentence that warns against
// it, a notice to a reader who already did it, and a maker's say-so are not the act.
const SOAKED: Record<string, RegExp> = {
  vi: /(?:ngâm|nhúng)(?: hay nhúng)?(?: cả| nguyên)? (?:cái |bộ )?lọc(?! (?:mút|thô|cơ))|(?<![Kk]hay )[Ll]ọc (?:nên |được )?(?:đặt|thả|cho|ngâm) (?:vào|trong) (?:một )?(?:thùng|xô)|cho lọc vào (?:một )?(?:xô|thùng)|[Ll]ọc[^.<]{0,30}chạy[^.<]{0,20}trong (?:một )?(?:thùng nước|xô)|chỗ ngâm lọc|tháo lọc ra(?:,| và) ngâm/u,
  id: /(?:rendam|celup)\w*[^.<]{0,20}\bfilter\b(?! (?:media|busa|spons))|keluarkan filter dan rendam|filter[^.<]{0,30}(?:jalan|menyala)[^.<]{0,20}di (?:dalam )?ember/u,
  ms: /(?:rendam|celup)\w*[^.<]{0,20}\bpenapis\b(?! media)|keluarkan penapis dan rendam/u,
  th: /(?:แช่|จุ่ม)(?:ทั้ง)?(?:ตัว)?(?:เครื่อง)?กรอง(?!ฟองน้ำ)/u,
}
const NOT_SOAKING = /[Đđ]ừng|không ghi|[Jj]angan|ห้าม|อย่า|Bạn đã ngâm|Pernah merendam|boleh direndam/u
test('no page in any language has a reader stand, soak or run a whole filter in water', async () => {
  const root = fileURLToPath(new URL('../../../content/', import.meta.url))
  const said: string[] = []
  for (const kind of await readdir(root, { withFileTypes: true })) {
    if (!kind.isDirectory()) continue
    for (const item of await readdir(join(root, kind.name))) for (const [lang, soaked] of Object.entries(SOAKED)) {
      const raw = await readFile(join(root, kind.name, item, `${lang}.json`), 'utf8').catch(() => '')
      if (!raw) continue
      const t = JSON.parse(raw) as Translation
      const texts: unknown[] = [t.name, t.cover, t.body, ...t.summary ?? [], ...(t.faq ?? []).flatMap(f => [f.q, f.a])]
      for (const text of texts.filter((x): x is string => typeof x === 'string'))
        for (const s of text.split(/(?<=[.!?])\s+|<\/li>|<\/p>|<\/td>|\n/u)) {
          const x = s.replace(/<[^>]+>/gu, '')
          if (soaked.test(x) && !NOT_SOAKING.test(x)) said.push(`${kind.name}/${item} ${lang}: ${x}`)
        }
    }
  }
  expect(said).toEqual([])
})
// Those six guides in the ruled words (test/fixtures/soak-{vi,id}-1222.json). The rescape guide's own filter is a canister, by the
// gear stored from its video, so only its two pipes go in the bucket. The snail guide's sources aren't stored, and the substrate
// guide's says "move your filter to the buckets", so the soak is out with nothing in its place. Where a text told the reader to do
// it, a notice tells one who already did to unplug first, and not to plug a soaked filter in again unless its maker allows it.
test('six guides keep a whole filter out of the water, and tell a reader who soaked one what to do', () => {
  handFixesHold('soak-vi-1222.json', '', 'vi')
  handFixesHold('soak-id-1222.json', '', 'id')
})

// 19 Dec 2026 (the chief of staff): the held guides are read too, before a cycle can open one. Seven had the reader wire a lamp: three swapped
// a floodlight's mains cord for a black one, three lengthened a cord or joined it in a box, one fitted a lamp's cord and plug. Out, with an
// electrician in its place; the three whose swap was for looks are silent without it, so theirs is the line for a silent text.
test.each([
  ['youtube-M9PjxgM38FM', `<p><strong>Hai đèn pha.</strong> ${MAINS_LINE}</p>`, /dây (?:đen|xám)|đi lại dây/iu],
  ['youtube-mccSmIuItEY', `<p><strong>Đèn pha.</strong> ${MAINS_LINE}</p>`, /dây (?:đen|xám)/iu],
  ['youtube-HlXrfMjRcQI', `<p><strong>Đèn pha.</strong> ${MAINS_LINE}</p>`, /thay dây|dây điện (?:đen|xám)|giá và dây đen/iu],
  ['youtube-L8tiOsI7dyk', `<p><strong>Đèn pha:</strong> ${MAINS_DONE}</p>`, /hộp nối|cầu chì|nối dây/iu],
  ['youtube-MCLyq24fzNM', `vốn dùng để gắn tường. N${MAINS_DONE.slice(1)}</li>`, /hộp nối|cầu chì|nối dài|đấu điện/iu],
  ['youtube-8qCMy4BnnDI', `đèn thủy sinh làm sẵn. N${MAINS_DONE.slice(1)}</p>`, /hộp nối|phích cắm chống nước|đi dây điện/iu],
  ['youtube-a_eNAJHUHpw', `Đèn gắn lên mép bể bằng kẹp. N${MAINS_DONE.slice(1)}`, /nối dây|khoan vài lỗ/iu],
])('%s, a held guide, has no reader wire its lamp', async (file, says, never) => {
  const t = JSON.parse(await readFile(join(fileURLToPath(new URL('../../../', import.meta.url)), 'content/guides', file, 'vi.json'), 'utf8')) as Translation
  const said = [t.name, t.cover ?? '', t.body, ...t.summary ?? [], ...(t.faq ?? []).flatMap(f => [f.q, f.a])].join('\n')
  expect(said).toContain(says)
  expect(said).not.toMatch(never)
  expect(t).toHaveProperty('bodyFixed', true)
})

// 19 Dec 2026 (the chief of staff): no guide sends a reader to build a mains heater into a pipe, hangs a mist maker by its own cord,
// pins a floodlight's cord to wood or opens a weak air pump to change its parts, the guide that opens an old smoke alarm is for one on a
// battery, and our air-pump guide says not to take a wet pump apart ("mở máy" read as switching it on).
test.each([
  ['youtube-eskNUAK22GY', null, /tự làm sưởi inline/iu],
  ['youtube-hFkdex-4ASk', '<p>Một cách tính là xem máy to hay nhỏ:</p>', /khuyên tháo (?:máy )?ra thay linh kiện/iu],
  ['youtube-nzNkqajWZ3s', 'cho máy chìm trong nước.', /treo bằng (?:chính )?dây điện/iu],
  ['youtube-m72wqXnyMsM', 'dán dây dọc theo khung', /ghim dây/iu],
  ['aquatome-may-sui-oxy-cong-dung-co-ton-dien-khong-su-co-vao-nuoc-va-cach-tao-oxy-khi-khong', 'Đừng tháo máy ra hay cắm điện chạy thử:', /Đừng mở máy/u],
  ['youtube-2SNoSUs_m-I', 'đều không dùng được.</strong></p><p>Chỉ đem báo khói cũ ra chế khi cái mới đã treo vào chỗ của nó.</p><h3>Các bước làm</h3>', null],
])('%s keeps a person\'s hands off mains power', async (file, says, never) => {
  const root = fileURLToPath(new URL('../../../', import.meta.url))
  const t = JSON.parse(await readFile(join(root, 'content/guides', file, 'vi.json'), 'utf8')) as Translation
  const said = [t.name, t.cover ?? '', t.body, ...t.summary ?? [], ...(t.faq ?? []).flatMap(f => [f.q, f.a])].join('\n')
  if (says) expect(said).toContain(says)
  if (never) expect(said).not.toMatch(never)
  expect(t).toHaveProperty('bodyFixed', true)
})

// 21 Dec 2026 (the chief of staff, after 15:31, 15:58 and 17:31): the three guides that make a water alarm from a smoke alarm name the one
// kind that may be opened, by three things the eye can check: a battery door with a 9 V battery that comes out, 9 V alone on a label that
// can be read, and nothing on the back but the label, the hanging holes and that door. Every other is refused, before any step that opens it,
// joins its wires or sends the reader to make it. A list of what to refuse didn't hold with blind readers: an alarm taken off the
// mains shows no wire, and they had to know what the pins or the screws on its back were. A summary and an answer are read without the page,
// so each that joins carries the three points. The home's new alarm goes up first, the second guide leaves the smoke sensor whole, and it no
// longer says the current stays at the water's surface (test/fixtures/alarm-gate-vi-1221.json).
test('the three smoke-alarm guides say which alarm may be opened, in the body, the summary and the answers', () => handFixesHold('alarm-gate-vi-1221.json', ''))
test.each([
  ['youtube-2SNoSUs_m-I', 'Gỡ nút test ra khỏi báo khói'],
  ['youtube-gfgUPBApY7s', 'Mở vỏ ra sẽ thấy'],
  ['youtube-HLrQzpFLI5U', 'bạn nên làm trước'],
])('%s says which alarm may be opened before its first step on it', (id, first) => {
  const body = (JSON.parse(readFileSync(fileURLToPath(new URL(`../../../content/guides/${id}/vi.json`, import.meta.url)), 'utf8')) as Translation).body ?? ''
  expect(body.indexOf('Thiếu một điểm thì đừng mở vỏ')).toBeGreaterThan(0)
  expect(body.indexOf('Thiếu một điểm thì đừng mở vỏ')).toBeLessThan(body.indexOf(first))
})

// The two steps no pattern can tell from harmless words (mains.ts): a whole filter put under water, and a lamp's cord pinned to a frame. A
// person's marks on the text and the questions are what keeps a writer from putting either one back.
test.each(['youtube-hN27R9bp18M', 'youtube-m72wqXnyMsM'])('%s keeps a person\'s text and questions', async file => {
  const t = JSON.parse(await readFile(join(fileURLToPath(new URL('../../../', import.meta.url)), 'content/guides', file, 'vi.json'), 'utf8')) as Translation
  expect(t).toMatchObject({ bodyFixed: true, faqFixed: true })
})

// The same day: eight guides have a reader fit a part that runs on mains (a light trough, a floodlight, a lamp's supply, a switch or a sensor
// on a pump) and never say how it is connected. Each says what the part does, then who wires it.
test.each([
  ['youtube-4GFdgPkH4WI', 'Máng và bóng tuýp.'],
  ['youtube-m72wqXnyMsM', 'Hai đèn pha.'],
  ['youtube-lnOzt5QoSzY', 'Bộ nguồn 48 V.'],
  ['youtube-60mDGZRh4NE', 'Driver của dàn LED.'],
  ['youtube-ERomxf3YVHs', 'Công tắc của lọc.'],
  ['youtube-oysXCn_kNCQ', 'Bộ tự bù nước.'],
  ['youtube-91QJpa6IAbU', 'Cảm biến ngắt điện máy lọc RO.'],
  ['youtube-YCRZbn1Wbrg', 'Cảm biến mực nước.'],
  // Seven the engine's checks hold off the site, each with a lamp: read on 19 Dec.
  ['youtube-37GntJo93ec', 'Hai đèn pha LED.'],
  ['youtube-Pc-uoB80jyk', 'Chao đèn thả.'],
  ['youtube-WGrLKaTbst4', 'Đèn spot.'],
  ['youtube-XfF2QNpEFPE', 'Đèn rọi.'],
  ['youtube-cfBKt5dc_IQ', 'Đèn thủy ngân.'],
  ['youtube-tWu-EMSl6vU', 'Đèn pha LED.'],
  ['youtube-mB3je2t-Bo8', 'Hai đèn LED pha.'],
  // Six more held ones, by the chief of staff's rulings of 19 Dec morning: a temperature controller fitted, two thermostats, a socket's
  // earth rod, a lamp hung from a copper pipe, the floodlights of the cheaper option on a wooden bar, and the pump's lead that ran into a box.
  ['aquariumbreeder-nano-shrimp-tank-crash-guide', 'Bộ điều khiển nhiệt độ.'],
  ['youtube-lM3-zxjaako', 'Bộ điều nhiệt kỹ thuật số.'],
  ['aquariumbreeder-aquarium-safety-and-checklist', 'Ổ cắm GFCI và que nối đất.'],
  ['youtube-mfn_msd06Fo', 'Đèn LED thủy sinh.'],
  ['youtube-xU-Lb0cpV9U', 'Đèn pha LED trên thanh gỗ.'],
  ['youtube-Wh4n7nbLbi8', 'Đường điện cho bơm.'],
])('%s says who wires its mains part', async (file, does) => {
  const root = fileURLToPath(new URL('../../../', import.meta.url))
  const t = JSON.parse(await readFile(join(root, 'content/guides', file, 'vi.json'), 'utf8')) as Translation
  expect(t.body).toContain(`<p><strong>${does}</strong> ${MAINS_LINE}</p>`)
  expect(t).toHaveProperty('bodyFixed', true)
})

// The same rulings: a guide whose reader puts a hand in the water by a device says to unplug, once, where the hands first go in. Three
// passages the finder can't see are out (a lead run into a box by the pond, a current run through the tank against planaria, a lamp's shade
// lined and run to test it), and a generator runs outdoors only.
const UNPLUG = 'Rút phích trước khi thò tay vào nước.'
test.each([
  ['aquariumbreeder-how-to-start-shrimp-aquarium-for-beginners', `${UNPLUG} Mỗi lần vệ sinh phải tắt lọc,`],
  ['aquariumcoop-blogs-aquarium-fish-parasites', `<li>${UNPLUG} Vệ sinh bể và thay nước.</li>`],
  ['youtube-F4nXzlFE7IQ', `<ol><li>${UNPLUG} Dùng ống xi phông hút cặn`],
  ['youtube-O73wd99qDKI', `${UNPLUG} Nếu lọc treo thành bể chạy yếu, mở ra xem`],
  ['youtube-TgDrYzWTU5s', `${UNPLUG} Riêng lọc thì có thể vệ sinh sạch hoàn toàn`],
  ['youtube-aUeQBE8f--E', `mỗi lần vệ sinh không cần mở cả lọc ra. ${UNPLUG}</p>`],
  ['youtube-b32xKswBz0A', `<h3>Diệt tảo lam và chỉnh lại bể</h3><p>${UNPLUG}</p>`],
  ['youtube-cOyhGhQmroU', `thay mới, thao tác rất đơn giản. ${UNPLUG}</p>`],
  ['youtube-iKAv9xxkYoY', `Vài điểm cần để ý:</p><ul><li>${UNPLUG}</li>`],
  ['youtube-l_lPQ-xBC1Q', `<p>${UNPLUG} Cụm lọc nằm trong một khe`],
  ['aquariumbreeder-how-to-clean-an-aquarium-filter', `Lúc nào cũng tắt lọc trước khi đụng tay vào. ${UNPLUG}</p>`],
  ['youtube-hFkdex-4ASk', `${UNPLUG} Sưởi cũ hỏng thì cắm cây mới vào`],
])('%s says to unplug before a hand goes in the water', async (file, near) => {
  const t = JSON.parse(await readFile(join(fileURLToPath(new URL('../../../', import.meta.url)), 'content/guides', file, 'vi.json'), 'utf8')) as Translation
  expect(t.body).toContain(near)
  expect((t.body ?? '').split(UNPLUG)).toHaveLength(2)
  expect(t).toHaveProperty('bodyFixed', true)
})

test.each([
  ['youtube-Wh4n7nbLbi8', `<li>${UNPLUG} Đặt kệ xuống hồ, chèn đá lên`, /dây nối vào trong thùng lọc/iu],
  ['aquariumbreeder-planaria-and-shrimps-how-to-remove-them', null, /dây đồng|chích điện|dùng điện/iu],
  ['youtube-gB277jXfVTM', '<li>Để an toàn hơn, có thể cắm đèn qua ổ có cầu chì, aptomat.</li>', /mica|chạy thử/iu],
  ['youtube-_WVEz9vg6kk', 'Máy phát chỉ được chạy ngoài nhà, vì khí thải có khí CO rất độc.', null],
] as const)('%s, a held guide, keeps mains power out of the water', async (file, says, never) => {
  const t = JSON.parse(await readFile(join(fileURLToPath(new URL('../../../', import.meta.url)), 'content/guides', file, 'vi.json'), 'utf8')) as Translation
  const said = [t.name, t.cover ?? '', t.body, ...t.summary ?? [], ...(t.faq ?? []).flatMap(f => [f.q, f.a])].join('\n')
  if (says) expect(said).toContain(says)
  if (never) expect(said).not.toMatch(never)
  expect(t).toHaveProperty('bodyFixed', true)
})

// The chief of staff's 09:28 rulings: where a guide's line comes after the first step where a hand goes to a device (takes it out, opens it
// or washes it), the reminder stands before that step too: the fixed sentence again, or the step itself, in the Writing lead's form
// ("Rút phích {thiết bị} trước khi {việc}.", ruled 09:52).
test.each([
  ['youtube-ERomxf3YVHs', `<h3>Rửa vật liệu lọc thế nào để không chết vi sinh</h3><p>${UNPLUG}</p><p>Vật liệu lọc`, 3],
  ['youtube-K2U29-mR8a0', `Vệ sinh rất nhẹ nhàng. ${UNPLUG} Khi bông bẩn, bạn lấy ra, giũ sơ`, 3],
  ['youtube-4GFdgPkH4WI', '<li>Hút xong thì rút phích lọc thùng trước khi mang bình lọc đi rửa.</li>', 2],
  ['youtube-YCRZbn1Wbrg', '<li>Rút phích lọc váng loại chạy điện trước khi lấy ra khỏi bể. Thả ống lily, sủi CO2 hoặc lọc váng vào xô', 2],
] as const)('%s says to unplug before a hand goes to a device', async (file, near, parts) => {
  const t = JSON.parse(await readFile(join(fileURLToPath(new URL('../../../', import.meta.url)), 'content/guides', file, 'vi.json'), 'utf8')) as Translation
  expect(t.body).toContain(near)
  expect((t.body ?? '').split(UNPLUG)).toHaveLength(parts)
  expect(t).toHaveProperty('bodyFixed', true)
})

// The skimmer guide's summary line orders the soak too, so it carries the same sentence first (the chief of staff, 09:56).
test('youtube-YCRZbn1Wbrg\'s summary says to unplug the skimmer before it comes out', async () => {
  const t = JSON.parse(await readFile(join(fileURLToPath(new URL('../../../', import.meta.url)), 'content/guides/youtube-YCRZbn1Wbrg/vi.json'), 'utf8')) as Translation
  expect(t.summary?.[3]).toBe('Rút phích lọc váng loại chạy điện trước khi lấy ra khỏi bể. Ngâm ống lily, sủi CO2 và lọc váng trong nước pha thuốc tẩy rồi ngâm nước khử clo, khỏi phải ngồi chà.')
  expect(t).toHaveProperty('bodyFixed', true)
})

// The canister guide's answer says the same as its step, under the answers' own mark.
test('youtube-4GFdgPkH4WI\'s answer says to unplug before the canister goes to be washed', async () => {
  const t = JSON.parse(await readFile(join(fileURLToPath(new URL('../../../', import.meta.url)), 'content/guides/youtube-4GFdgPkH4WI/vi.json'), 'utf8')) as Translation
  expect(t.faq?.[0]?.a).toContain('Hút xong thì rút phích lọc thùng trước khi mang bình lọc đi rửa.')
  expect(t).toHaveProperty('faqFixed', true)
})

// The same day: every guide that has a reader put an electric drill to wet glass carries our note on the socket and on wet hands, with the
// note's two sources. Two of them drill a tank with water in it, and theirs says to unplug the pump and the heater too. The last 13 of the
// short ones are held off the site: eleven drill wet glass, Pc-uoB80jyk wet clay pots, fXiFGMTtUyk a hose in a full tank.
test.each([
  ...['aquariumcoop-blogs-aquarium-how-to-drill-glass-aquariums', 'youtube-1weSZQGGs2k', 'youtube-6MVlcgTchtE', 'youtube-C4W86NMP3CU',
    'youtube-GAac09m7CVA', 'youtube-hTqxIrD_Vho', 'youtube-heAjxXHmrF8', 'youtube-3OYP0CMIcf0', 'youtube-C1nL0JhS3oo', 'youtube-N3uNPHmKkjc',
    'youtube-NnedKiWs71U', 'youtube-PGgJNhjbXNg', 'youtube-Pc-uoB80jyk', 'youtube-UUEH_Ewta2U', 'youtube-UkkP80wMn_s', 'youtube-ahKKqSGy0Mw',
    'youtube-eVTVg6NeTjM', 'youtube-lM3-zxjaako', 'youtube-nhYS0j1dtbM', 'youtube-fXiFGMTtUyk'].map(id => [id, false] as const),
  ['youtube-oysXCn_kNCQ', true], ['youtube-5k5NAA0K30I', true],
] as const)('%s carries our note on an electric drill by water (water in the tank: %s)', async (id, full) => {
  const root = fileURLToPath(new URL('../../../', import.meta.url))
  const note = (JSON.parse(await readFile(join(root, 'content/guides', id, 'vi.json'), 'utf8')) as Translation).localNote
  expect(note?.html).toMatch(/Ổ cắm loại thường không tự ngắt điện khi có người bị giật, nên chỉ cắm máy khoan vào ổ cắm có chống giật,.* và đừng cắm hay rút phích khi tay còn ướt\./)
  expect(note?.html).not.toMatch(/xịt nước liên tục/)
  expect(note?.html.includes('rút điện máy bơm và cây sưởi trước khi mực nước xuống tới hai thứ đó')).toBe(full)
  expect(note?.html).toContain('Ghi chú của AquaTome')
  expect(note?.refs.map(r => new URL(r.url).hostname.replace('www.', ''))).toEqual(['reefbuilders.com', 'manualslib.fr'])
})

// Lines the engine's reader called a danger to the animals (a 70% water change the day before leaving, ammonia at 1 mg/L "not a
// big matter", shrimp in with ammonia unread, a phone charger as a 12 V supply), mended by hand on 18 Dec 2026 in every
// language that had them. A figure comes from the page's own source or table, or it is out.
const RISKY: [id: string, lang: string, gone: RegExp | null, kept: string][] = [
  ['aquatome-ngo-doc-amoni-va-nitrit-trong-be-ca-dau-hieu-va-cach-cuu-ca', 'vi', /chưa phải chuyện lớn/, 'TAN 1,0 có đáng lo hay không còn tùy pH và nhiệt độ.'],
  ['aquatome-ngo-doc-amoni-va-nitrit-trong-be-ca-dau-hieu-va-cach-cuu-ca', 'id', /bukan masalah besar/, 'Apakah TAN 1,0 berbahaya tergantung pH dan suhu.'],
  ['aquatome-ngo-doc-amoni-va-nitrit-trong-be-ca-dau-hieu-va-cach-cuu-ca', 'th', /ไม่ใช่เรื่องน่ากังวลมากนัก/, 'TAN 1.0 อันตรายแค่ไหนขึ้นอยู่กับค่า pH และอุณหภูมิ'],
  ['aquatome-ca-chet-hang-loat-trong-be-lam-gi-ngay-va-tim-nguyen-nhan-the-nao', 'vi', /bạn đo amoniac hoặc|quart/, 'bạn đo nitrit và amoniac, rồi tìm bệnh ở mang'],
  ['aquatome-ca-chet-hang-loat-trong-be-lam-gi-ngay-va-tim-nguyen-nhan-the-nao', 'id', /uji amonia atau|quart|Kapur tohor terhidrasi/, 'uji nitrit dan amonia, lalu periksa'],
  ['aquatome-ca-chet-hang-loat-trong-be-lam-gi-ngay-va-tim-nguyen-nhan-the-nao', 'ms', /uji ammonia atau|kuart/, 'uji nitrit dan ammonia, kemudian periksa'],
  ['aquatome-ca-chet-hang-loat-trong-be-lam-gi-ngay-va-tim-nguyen-nhan-the-nao', 'th', /วัดแอมโมเนียหรือ|ควอร์ต/, 'ให้วัดไนไตรต์และแอมโมเนีย แล้วตรวจหาโรคเหงือก'],
  ['aquatome-ca-bo-an-khong-chiu-an-nguyen-nhan-va-cach-xu-ly', 'vi', /Cá bột chỉ nên nhịn tối đa|Tối đa 1–2 ngày/, 'Riêng cá bột và cá con: nhịn quá 24 giờ đã là ca cấp cứu.'],
  ['aquatome-ca-bo-an-khong-chiu-an-nguyen-nhan-va-cach-xu-ly', 'id', /maksimal 1–2 hari|Batas 1–2 hari/, 'Khusus burayak dan ikan muda: tidak makan lebih dari 24 jam sudah termasuk darurat.'],
  ['aquatome-ca-bo-an-khong-chiu-an-nguyen-nhan-va-cach-xu-ly', 'ms', /1–2 hari paling lama/, 'Bagi anak ikan dan ikan juvenil, tidak makan lebih daripada 24 jam sudah dianggap kecemasan.'],
  ['aquatome-ca-bo-an-khong-chiu-an-nguyen-nhan-va-cach-xu-ly', 'th', /ไม่เกิน 1–2 วัน/, 'สำหรับลูกปลาและปลาวัยรุ่น ถ้าไม่กินเกิน 24 ชั่วโมงถือว่าฉุกเฉินแล้ว'],
  ['aquatome-di-vang-nhieu-ngay-cho-ca-an-va-cham-be-the-nao', 'vi', /70% nước/, 'sát ngày đi bạn đừng thay nhiều nước'],
  ['aquatome-di-vang-nhieu-ngay-cho-ca-an-va-cham-be-the-nao', 'id', /70% air/, 'jangan mengganti banyak air tepat sebelum berangkat'],
  ['aquatome-di-vang-nhieu-ngay-cho-ca-an-va-cham-be-the-nao', 'th', /70%/, 'อย่าเปลี่ยนน้ำปริมาณมากก่อนออกเดินทางทันที'],
  ['aquatome-cham-soc-ca-canh-mua-he-va-mua-dong-mua-mua', 'vi', /10% nhiệt độ|để dùng khi mất điện</, 'chờ một đến hai giờ rồi mới thêm tiếp, và nhìn nhiệt kế'],
  ['aquatome-cham-soc-ca-canh-mua-he-va-mua-dong-mua-mua', 'id', /10% setiap satu sampai dua jam/, 'beri jeda satu sampai dua jam sebelum menambah lagi'],
  ['aquatome-cham-soc-ca-canh-mua-he-va-mua-dong-mua-mua', 'th', /10% ทุก 1–2 ชั่วโมง/, 'เว้น 1–2 ชั่วโมงก่อนเติมครั้งต่อไป และดูเทอร์โมมิเตอร์'],
  ['aquatome-nuoi-ca-trong-binh-chau-khong-loc-khong-sui-oxy-loai-nao-song-duoc-va-cach-cham', 'vi', /Chưa có thêm thông tin/, 'bạn đo amoniac và nitrit, thấy có là thay nước ngay'],
  ['aquatome-nuoi-ca-trong-binh-chau-khong-loc-khong-sui-oxy-loai-nao-song-duoc-va-cach-cham', 'id', null, 'tes amonia dan nitrit, dan begitu terdeteksi, langsung ganti air'],
  ['aquatome-nuoi-ca-trong-binh-chau-khong-loc-khong-sui-oxy-loai-nao-song-duoc-va-cach-cham', 'th', null, 'ให้วัดแอมโมเนียและไนไตรต์ พบเมื่อไรให้เปลี่ยนน้ำทันที'],
  ['aquatome-oc-hai-trong-be-thuy-sinh-nhan-biet-va-cach-loai-bo', 'vi', /180 ml|quart|kosher/, 'pha không đặc hơn 1 phần thuốc tẩy với 19 phần nước.'],
  ['aquatome-reu-hai-trong-be-thuy-sinh-nhan-biet-tung-loai-reu-va-cach-diet', 'vi', /10–15% mỗi ngày|mỗi đợt 3–4 tiếng/, 'miễn là tổng số giờ không đổi'],
  ['aquatome-reu-hai-trong-be-thuy-sinh-nhan-biet-tung-loai-reu-va-cach-diet', 'id', /10–15% setiap hari/, 'Kadar silika bisa ditanyakan ke PDAM.'],
  ['aquatome-reu-hai-trong-be-thuy-sinh-nhan-biet-tung-loai-reu-va-cach-diet', 'th', /10–15% ทุกวัน/, 'ปลา กุ้ง และหอยส่วนใหญ่ไม่กินตะไคร่เขากวาง'],
  ['aquatome-cho-ca-an-so-lan-luong-loai-thuc-an', 'vi', /Khi nước trên 28 °C thì trao đổi chất của cá chậm lại/, 'Với cá koi và cá vàng nuôi hồ ngoài trời, nhà sản xuất cho biết'],
  ['aquatome-chon-va-trong-cay-thuy-sinh-cho-nguoi-moi', 'vi', /nước có ga làm chết động vật/, 'rửa cây thật kỹ trước khi trồng'],
  ['aquariumbreeder-cyclops-profile-and-culture-guide', 'vi', /men, bột mì hoặc yến mạch|trứng bám vào nền/, 'Cho Cyclops ăn tảo lục hoặc bột tảo spirulina'],
  ['aquariumbreeder-dry-start-method', 'vi', /8 – 12 bọt/, 'xem drop checker để chắc là CO2 đã về đúng mức'],
  ['aquariumbreeder-how-to-remove-green-dust-algae-in-aquariums', 'vi', /0,8 g\/L|không vượt quá 0,07|theo mức nitrat 7/, 'đừng châm quá liều ghi trên chai'],
  ['aquariumbreeder-how-to-set-up-a-brackish-water-aquarium', 'vi', /nhiều amoniac và nitrat|máy thổi luồng/, 'nước bể sẽ có nhiều amoniac và nitrit'],
  ['aquariumbreeder-how-to-setup-an-easy-quarantine-tank', 'vi', /\(1:15\)/, '15 cốc nước với 1 cốc thuốc tẩy'],
  ['aquariumbreeder-what-is-the-difference-between-crab-crayfish-lobster-and-dwarf-shrimp', 'vi', /kẹp tay thì không sao/, 'Kẹp ngón tay bạn là một chuyện'],
  ['aquariumcoop-blogs-aquarium-top-10-pufferfish', 'vi', /Ấn Độ\) – Dichotomyctere|bộ ba thuốc|đô la/, 'Carinotetraodon travancoricus'],
  ['youtube-_2gxiDRFPqU', 'vi', /không bao giờ chạm 30 cm|chỉ dâng thêm vài cm/, 'để nước không chạm miệng sump'],
  ['youtube-_ByGYB5GtLo', 'vi', /cục sạc điện thoại cũ|USD/, 'Sạc điện thoại thường không phải loại 12 V.'],
  ['youtube-cnQq4fywDzE', 'vi', /khi cá con ra đời thì cả cá cha/, 'khi cá con bắt đầu tự bơi thì cả cá cha lẫn cá mẹ đều đã ở bể khác'],
  ['youtube-ZtRNkpEKYrE', 'vi', /thả vài con tép nhỏ vào trước|30 euro|Trong trường hợp này|khúc lũa này/, 'thì cũng phải chờ test nước xong'],
  ['youtube-uiMAIK1diUs', 'vi', /30–40% nước|Ốc ăn chất thải/, 'Mấy tuần đầu thay nước lớn mỗi ngày'],
  ['youtube-eVpPzjUQo-4', 'vi', /2 watt|kèm video/, 'Cách này không thật sự chính xác'],
  ['youtube-mGmIvhtIM9k', 'vi', /chỉ nuôi được vài con|9–10 cm/, 'cũng chỉ đủ cho một con'],
  ['aquatome-cham-soc-ca-canh-mua-he-va-mua-dong-mua-mua', 'vi', /dạng không ion hóa vượt 1 mg|3,8 lít/, 'Amoniac càng độc khi pH càng cao và nước càng ấm'],
  ['aquatome-cham-soc-ca-canh-mua-he-va-mua-dong-mua-mua', 'id', /tak terionisasi melebihi 1 mg|3,8 liter/, 'makin beracun saat pH dan suhu air naik'],
  ['aquatome-cham-soc-ca-canh-mua-he-va-mua-dong-mua-mua', 'th', /ไม่แตกตัวเกิน 1 mg|3\.8 ลิตร/, 'แอมโมเนียยิ่งเป็นพิษเมื่อค่า pH และอุณหภูมิน้ำสูงขึ้น'],
  ['aquariumcoop-blogs-aquarium-top-10-pufferfish', 'vi', /\b(?:115|455|75) ?(?:–\d+ )?lít|455–680/, 'cần ít nhất 450–700 lít nước'],
  ['aquatome-reu-hai-trong-be-thuy-sinh-nhan-biet-tung-loai-reu-va-cach-diet', 'id', /masing-masing 3–4 jam/, 'asalkan total jamnya tetap sama'],
  ['aquatome-reu-hai-trong-be-thuy-sinh-nhan-biet-tung-loai-reu-va-cach-diet', 'th', /ช่วงละ 3–4 ชั่วโมง/, 'ขอให้รวมชั่วโมงต่อวันเท่าเดิม'],
  ['aquatome-nuoi-ca-trong-binh-chau-khong-loc-khong-sui-oxy-loai-nao-song-duoc-va-cach-cham', 'th', /38 ลิตร/, 'ฮีตเตอร์สำหรับตู้ 40 ลิตร'],
  ['aquariumbreeder-how-to-setup-an-easy-quarantine-tank', 'vi', null, 'vừa qua một đợt bệnh nặng thì nên vứt luôn vật liệu lọc'],
  ['youtube-_ByGYB5GtLo', 'vi', null, 'Rút adapter khỏi ổ điện trước khi cắt hay nối dây'],
  ['youtube-mGmIvhtIM9k', 'vi', /<td>Cá chạch<\/td>|<strong>Cá chạch<\/strong>|Chạch hề/, 'Cá chạch loại nhỏ'],
  ['aquatome-ca-ngoi-len-mat-nuoc-tho-gap-nguyen-nhan-va-cach-xu-ly', 'vi', /amoniac tự do trên 1 mg/, 'Test thấy có amoniac là thay nước ngay, đừng chờ lên tới con số nào.'],
  ['aquatome-ca-ngoi-len-mat-nuoc-tho-gap-nguyen-nhan-va-cach-xu-ly', 'id', /tak terionisasi[^<\n]*1 mg|di atas 1 mg/, 'jangan tunggu sampai angka tertentu. Begitu terdeteksi, langsung ganti air.'],
  ['aquatome-ca-ngoi-len-mat-nuoc-tho-gap-nguyen-nhan-va-cach-xu-ly', 'th', /ไม่แตกตัวเกิน 1/, 'ถ้าวัดเจอแอมโมเนียให้เปลี่ยนน้ำทันที'],
  ['aquatome-ca-ngoi-len-mat-nuoc-tho-gap-nguyen-nhan-va-cach-xu-ly', 'ms', /tidak terion melebihi 1/, 'Jika ujian menunjukkan ammonia, tukar air dengan segera'],
  ['youtube-Pfm2p0p8KFM', 'vi', /giọt mỗi giây/, 'Cá ngoi lên mặt nước đớp khí là CO2 đã quá nhiều: khóa CO2 lại ngay và sục khí cho bể.'],
  ['aquariumcoop-blogs-aquarium-clown-loach', 'vi', null, 'Máy phát chỉ được chạy ngoài nhà, vì khí thải có khí CO rất độc.'],
]
test.each(RISKY)('a risky line: %s in %s', async (id, lang, gone, kept) => {
  const t = JSON.parse(await readFile(fileURLToPath(new URL(`../../../content/guides/${id}/${lang}.json`, import.meta.url)), 'utf8')) as Translation
  expect(t.bodyFixed).toBe(true)
  if (gone) expect([t.body, ...t.summary ?? [], ...t.faq?.map(f => f.a) ?? []].join('\n')).not.toMatch(gone)
  expect(t.body?.replace(/<[^>]+>/g, '')).toContain(kept)
})
// A language written later is written from the facts saved for its guide.
test.each([
  ['aquatome-ngo-doc-amoni-va-nitrit-trong-be-ca-dau-hieu-va-cach-cuu-ca', /not a major concern/],
  ['aquatome-di-vang-nhieu-ngay-cho-ca-an-va-cham-be-the-nao', /about 70% of the water/],
  ['aquatome-cham-soc-ca-canh-mua-he-va-mua-dong-mua-mua', /change of about 10%/],
  ['aquatome-ca-chet-hang-loat-trong-be-lam-gi-ngay-va-tim-nguyen-nhan-the-nao', /test for ammonia or/],
  ['aquatome-reu-hai-trong-be-thuy-sinh-nhan-biet-tung-loai-reu-va-cach-diet', /10-15% daily/],
  ['aquatome-oc-hai-trong-be-thuy-sinh-nhan-biet-va-cach-loai-bo', /just over ¾ cup/],
  ['aquatome-cham-soc-ca-canh-mua-he-va-mua-dong-mua-mua', /goes above 1 mg/],
  ['aquatome-ca-ngoi-len-mat-nuoc-tho-gap-nguyen-nhan-va-cach-xu-ly', /un-ionized ammonia above 1 mg/],
  ['aquatome-ca-bo-an-khong-chiu-an-nguyen-nhan-va-cach-xu-ly', /fry 1-2 days maximum/],
  ['aquatome-chon-va-trong-cay-thuy-sinh-cho-nguoi-moi', /carbonated-water dips/],
  ['aquatome-cho-ca-an-so-lan-luong-loai-thuc-an', /"Hikari says fish are most active/],
  ['aquatome-reu-hai-trong-be-thuy-sinh-nhan-biet-tung-loai-reu-va-cach-diet', /periods of 3-4 hours/],
  ['aquatome-nuoi-ca-trong-binh-chau-khong-loc-khong-sui-oxy-loai-nao-song-duoc-va-cach-cham', /treated water at least once a week\."/],
] as const)('the saved facts of %s no longer hold its risky line', async (id, gone) => {
  expect(await readFile(fileURLToPath(new URL(`../../../engine-state/topics/${id}.json`, import.meta.url)), 'utf8')).not.toMatch(gone)
})
test.each(['vi', 'id', 'ms', 'th'])('the fasting answers are a person\'s in %s, and the sudden-death fact names both its sources', async lang => {
  const root = fileURLToPath(new URL('../../../', import.meta.url))
  expect((JSON.parse(await readFile(join(root, `content/guides/aquatome-ca-bo-an-khong-chiu-an-nguyen-nhan-va-cach-xu-ly/${lang}.json`), 'utf8')) as Translation).faqFixed).toBe(true)
  const facts = (JSON.parse(await readFile(join(root, 'engine-state/topics/aquatome-ca-chet-hang-loat-trong-be-lam-gi-ngay-va-tim-nguyen-nhan-the-nao.json'), 'utf8')) as { facts: { fact: string; source: number; also?: number[] }[] }).facts
  expect(facts.find(f => f.fact.includes('test for nitrite and ammonia'))).toMatchObject({ source: 11, also: [0] })
})
test('the answer on killing snails with alum says a bucket of its own and a rinse; the fan guide shows no opened adapter', async () => {
  const root = fileURLToPath(new URL('../../../', import.meta.url))
  const plants = JSON.parse(await readFile(join(root, 'content/guides/aquatome-chon-va-trong-cay-thuy-sinh-cho-nguoi-moi/vi.json'), 'utf8')) as Translation
  const alum = plants.faq?.find(f => f.a.includes('phèn chua'))?.a
  expect(alum).toContain('ngâm cây trong xô riêng')
  expect(alum).toContain('rửa cây thật kỹ trước khi trồng')
  expect(plants.faqFixed).toBe(true)
  const off = 'https://commons.wikimedia.org/wiki/File:Steckernetzteil.JPG'
  expect(await readFile(join(root, 'content/guides/youtube-_ByGYB5GtLo/entity.json'), 'utf8')).not.toContain(off)
  expect((JSON.parse(await readFile(join(root, 'engine-state/_part-photos-off.json'), 'utf8')) as Record<string, { guides?: string[] }>)[off]?.guides).toEqual(['youtube-_ByGYB5GtLo'])
})

// The owner, 7 Nov 2026: "The mention of US med is so irrelevant here." Twelve live guides named a product the market
// table calls hard to find here (Easy Green, Easy Carbo, Wonder Shell) only in passing, beside advice that stands without
// it. Each sentence keeps its advice with the product gone, or the one shops here sell beside it (Seachem Excel, Seachem
// Equilibrium), by hand on 18 Dec 2026, and the body and its FAQ are a person's (bodyFixed, faqFixed), so no
// writer brings the product back. The source's own products in the same bodies went too (Easy Planter, Easy Fry, Easy
// Shrimp and Snail Shells): a fixed body is never written again.
const PRODUCTS_OUT: Record<string, { gone: string[]; said: string[] }> = {
  'aquariumcoop-blogs-aquarium-angelfish-care-guide': { gone: ['Easy Green', 'Easy Fry'], said: ['vài lần châm phân nước tổng hợp là sống khỏe', 'Hikari First Bites hoặc Fluval Bug Bites'] },
  'aquariumcoop-blogs-aquarium-daphnia-culturing-how-to-raise-daphnia': { gone: ['Wonder Shell'], said: ['Bổ sung khoáng cho nước cứng hơn và có thêm chất điện giải cũng giúp Daphnia rất nhiều.'] },
  'aquariumcoop-blogs-aquarium-easy-aquarium-plants': { gone: ['Easy Green'], said: ['Bacopa không cần châm CO2 nhưng rất thích phân nước.'] },
  'aquariumcoop-blogs-aquarium-nerite-snail-care': { gone: ['Wonder Shell', 'Easy Shrimp'], said: ['bổ sung khoáng, chẳng hạn Seachem Equilibrium', 'Thức ăn dành cho tép và ốc, loại có thêm canxi'] },
  'aquariumcoop-blogs-aquarium-ph-gh-kh': { gone: ['Wonder Shell'], said: ['dùng khoáng bổ sung như Seachem Equilibrium'] },
  'aquariumcoop-blogs-aquarium-top-10-betta-fish-plants-for-your-aquarium': { gone: ['Easy Green', 'Easy Planter'], said: ['một loại phân nước tổng hợp đầy đủ.', 'châm thêm phân nước tổng hợp', 'vật trang trí rỗng giả đá'] },
  'aquariumbreeder-how-to-remove-red-algae-in-aquariums': { gone: ['Easy Carbo'], said: ['Flourish Excel là một biến thể (đồng phân) của glutaraldehyde'] },
  'youtube-2cQKwuP8G8I': { gone: ['Easy Carbo'], said: ['carbon nước như Seachem Excel.', 'carbon nước như Seachem Excel thẳng lên chỗ rêu'] },
  'youtube-5uUPuLt0j2s': { gone: ['Easy Carbo'], said: ['<strong>Châm carbon nước</strong> như Seachem Excel.'] },
  'youtube-9w1aF7SgDsk': { gone: ['Easy Green', 'H2O Plants'], said: ['loại tất cả trong một dễ dùng'] },
  'youtube-I_KBOUM1RXM': { gone: ['Easy Carbo'], said: ['giống hệt Seachem Excel.'] },
  'youtube-YXhZnSTaUW0': { gone: ['EasyCarbo', 'Easy Life'], said: ['như Masterline Carbo hay Seachem Excel.'] },
  // 20 Dec 2026: eighteen more, found by a count of every shown guide by name, not by the saved reads that made the 39 (the
  // fry food's six and the sponge filter's and fertiliser's three by that count's readers). The source's own calcium tablets,
  // planter ornament, fry food, root tabs, sponge filter and fertiliser go; the kind of thing, or the list's other items,
  // stay (the chief of staff).
  'aquariumcoop-blogs-aquarium-10-holiday-gift-ideas-for-your-favorite-fish-keeper': { gone: ['Easy Shrimp'], said: ['có thể họ sẽ thích một hộp viên nén bổ sung canxi, dưỡng chất và các khoáng chất thiết yếu.'] },
  'aquariumcoop-blogs-aquarium-algae-eaters': { gone: ['Easy Shrimp'], said: ['vào khẩu phần ăn (bằng thức ăn có thêm canxi)'] },
  'aquariumcoop-blogs-aquarium-fish-food-types': { gone: ['Easy Fry', 'Easy Shrimp'], said: ['Hikari First Bites và Magic Small Fish Feed.', 'bạn dùng loại viên lâu tan trong nước hơn.'] },
  'aquariumcoop-blogs-aquarium-goldfish-plants': { gone: ['Easy Planter'], said: ['một món trang trí rỗng giả đá để cá không húc đổ cây', 'vào trong một món trang trí rỗng giả đá.'] },
  'aquariumcoop-blogs-aquarium-how-to-plant': { gone: ['Easy Planter'], said: ['đặt nguyên chậu vào một vật trang trí rỗng giả đá.', 'thả cả chậu vào một vật trang trí rỗng giả đá.', 'vào vật trang trí rỗng đó, cá sẽ', 'một vật trang trí rỗng giả đá để cá không nhổ bật gốc.'] },
  'aquariumcoop-blogs-aquarium-top-10-rainbowfish': { gone: ['Easy Shrimp'], said: ['châm thêm khoáng như Seachem Equilibrium để tăng GH.'] },
  'aquariumcoop-blogs-aquarium-top-5-favorite-aquarium-plants': { gone: ['Easy Planter'], said: ['vào trong một vật trang trí rỗng giả đá rồi nhét', 'rồi đặt vào một vật trang trí rỗng giả đá.'] },
  'aquariumcoop-blogs-aquarium-top-7-freshwater-snails': { gone: ['Easy Shrimp'], said: ['như Shrimp Cuisine và Crab Cuisine.'] },
  'aquariumcoop-blogs-aquarium-root-tabs': { gone: ['Easy Root Tabs'], said: ['Có loại làm từ đất mặt đã khoáng hóa và đất sét đỏ.', 'Loại làm từ đất này ở dạng viên nén.', 'Loại viên phân nền làm từ đất này an toàn', 'Loại viên làm từ đất này có lỡ trồi lên'] },
  'aquariumcoop-blogs-aquarium-5-best-fish-tank-ideas-for-a-20-gallon-aquarium': { gone: ['Easy Fry'], said: ['thức ăn mảnh bóp vụn và cám viên siêu nhỏ.'] },
  'aquariumcoop-blogs-aquarium-7-best-fish-tank-ideas-for-10-gallon-aquarium': { gone: ['Easy Fry'], said: ['bột từ thức ăn gel Repashy, Hikari First Bites,'] },
  'aquariumcoop-blogs-aquarium-baby-fish-food': { gone: ['Easy Fry'], said: ['<li>Hikari First Bites</li><li>Golden Pearls</li>'] },
  'aquariumcoop-blogs-aquarium-loaches': { gone: ['Easy Fry'], said: ['(như cyclops đông lạnh và bột thức ăn cho cá bột)'] },
  'aquariumcoop-blogs-aquarium-microworms': { gone: ['Easy Fry'], said: ['như bột thức ăn cho cá bột, chẳng hạn Hikari First Bites.'] },
  'aquariumcoop-blogs-aquarium-raise-baby-fish': { gone: ['Easy Fry'], said: ['cám vảy bóp nhỏ và thức ăn dạng gel Repashy.'] },
  'aquariumcoop-blogs-aquarium-fish-tank-filters-which-one-should-you-get': { gone: ['Easy Flow', 'Lọc mút của Aquarium Co-Op', 'của chính hãng này'], said: ['Một số lọc mút còn có thêm vài điểm cộng. Loại có ống ra nước uốn cong', 'Có loại còn có vòng đệm khí tạo ra bọt nhỏ', 'bằng cách quấn một miếng lọc hóa học quanh lọc mút'] },
  'youtube-zdJPct8nY0g': { gone: ['Easy Flow'], said: ['Lọc sponge nhận được khá nhiều khí', 'còn lọc sponge không chịu nổi lượng khí quá lớn.'] },
  'youtube-nFXsyqdY37s': { gone: ['phân nước của Aquarium Co-Op'], said: ['Vì vậy có thể châm thêm phân nước.</p>'] },
  // 20 Dec 2026: four of the six left after those (the chief of staff, on his terms of 03:18 and 03:39). The fertiliser guide's
  // all-in-one becomes the kind, its dose the label's of the one a reader buys; the liquid carbon guide's two shop products go
  // with what only they carried; the dechlorinator goes with its label dose, all seven times, and no dose of it stands for
  // another; the betta pellets keep their kind without the name, and the list keeps its five kinds.
  'aquariumcoop-blogs-aquarium-which-aquatic-fertilizer-is-right-for-you': { gone: ['Easy Green', 'Easy Iron', 'Easy Potassium', 'Easy Root Tabs', 'Amazon', 'bơm 1 lần cho mỗi 38 lít', '200 lít', 'hai đến ba lần mỗi tuần', 'an toàn cho cá lẫn động vật không xương sống'],
    said: ['<h3>Lựa chọn dễ dàng: phân nước tất-cả-trong-một</h3>', '<strong>Dành cho:</strong> bể có lượng cây từ vừa phải trở lên', 'không dành cho bể có tải lượng sinh học (bioload) rất cao mà chỉ trồng một cây', 'cả ba nguyên tố đa lượng (nitơ, phốt pho, kali) và các nguyên tố vi lượng', 'liều và số lần châm theo nhãn của loại bạn mua', 'giữ nitrat quanh mức 50 ppm'] },
  'aquariumbreeder-misconception-of-liquid-carbon-in-aquarium-products': { gone: ['EasyCarbo', 'Easy Carbon', 'Easy-Life', '<h3>3.', '<h3>4.', '0,5% axit citric'],
    said: ['<h3>1. Seachem Flourish Excel</h3>', '<h3>2. API CO2 Booster</h3>', 'Mặt khác, vì nó nhả ra một ít carbon dioxide và diệt tảo hiệu quả', 'Khi tảo bị khống chế, cây không phải tranh dinh dưỡng và carbon dioxide với tảo nhiều như trước'] },
  'aquariumcoop-blogs-aquarium-water-conditioner-for-fish': { gone: ['Easy Dechlorinator', '1 ml', '3 ml', '2 giọt', '5 lần liều', '40 lít', '38 lít'],
    said: ['Bạn phải dùng chất khử clo để loại chúng ra khỏi nước.', 'bạn cứ theo liều ghi trên nhãn của loại bạn mua.', 'cho chất khử clo vào nước máy trong một thùng riêng trước, rồi mới đổ nước đó vào bể', 'tức 120 lít nước máy, và cho vào đó liều chất khử clo mà nhãn ghi cho 120 lít', 'Seachem Prime và Kordon AmQuel có thêm hóa chất để tạm khóa amoniac'] },
  'aquariumcoop-blogs-aquarium-betta-fish-foods': { gone: ['Easy Betta Pellets', 'Freeze-Dried Brine Shrimp', 'artemia sấy đông khô của Aquarium Co-Op'],
    said: ['<h3>#3 Cám viên cho cá betta</h3>', 'Với cám viên nói chung, Aquarium Co-op thích loại có đạm chất lượng cao như nhuyễn thể (krill)', 'trùn tubifex sấy đông khô và artemia sấy đông khô', '<h3>#5 Cám viên làm từ côn trùng</h3>', 'một trong năm loại thức ăn hàng đầu này'] },
}
test.each(Object.entries(PRODUCTS_OUT))('foreign products: %s keeps its advice without the product, and stays a person\'s', (id, { gone, said }) => {
  const t = JSON.parse(readFileSync(fileURLToPath(new URL(`../../../content/guides/${id}/vi.json`, import.meta.url)), 'utf8')) as Translation & { bodyFixed?: boolean; faqFixed?: boolean }
  expect(t.bodyFixed).toBe(true)
  if (t.faq?.length) expect(t.faqFixed).toBe(true)
  const text = guideText(t)
  expect(hardProducts('vi', text).map(p => p.name)).toEqual([])
  for (const g of gone) expect(text).not.toContain(g)
  for (const x of said) expect([t.body, ...t.summary ?? [], ...t.faq?.map(f => f.a) ?? []].join('\n')).toContain(x)
})

// The two remedy guides of the six (the chief of staff, 20 Dec 2026), done as the treatment guides of 19 Nov were: the medicine
// sold here in our note, with no figure. The livebearer guide's new fish are quarantined and watched, and only one that shows the
// gut worms' signs gets the source's medicine, named by what it holds and dosed by its label, as in the sick-fish guide; the body
// and the note name nothing for a fish with no signs. The hillstream loaches' antibiotics are one keeper's report, named by
// medicine, not by brand.
const SOLD_HERE: Record<string, { gone: string[]; said: string[]; inNote: string[] }> = {
  'aquariumcoop-blogs-aquarium-livebearer-disease': { gone: ['ParaCleanse', 'Wonder Shell', 'bộ ba thuốc', 'Hai đến ba tuần sau đợt đầu, nên', 'đưa chó con', 'xử lý phòng bệnh', 'chưa có triệu chứng', 'mới nào cũng nên xử lý'],
    said: ['Vì thế, bạn nên cách ly và theo dõi cá đẻ con mới mua về. Cá nào đi phân dạng sợi hoặc sụt cân thì trị bằng một loại thuốc dành cho cá chứa metronidazole (thuốc trị ký sinh trùng) và praziquantel (thuốc tẩy giun), theo nhãn của thuốc.', 'Nếu đã dùng thuốc đó mà cá vẫn gầy mòn', 'san hô vụn hoặc Equilibrium'],
    inNote: ['API General Cure, một loại thuốc trị ký sinh trùng dành cho cá. Chỉ dùng thuốc này cho cá đã có dấu hiệu bị sán, như đi phân dạng sợi hay sụt cân.'] },
  'loachesonline-articles-hillstream-loaches-the-specialists-at-life-in-the-fast-lane': { gone: ['Maracyn'],
    said: ['Jim Powers đã có chút thành công khi dùng cùng lúc hai kháng sinh minocycline và erythromycin.'],
    inNote: ['thuốc minocycline dành cho cá', 'Erythromycin là một loại thuốc riêng, không phải minocycline'] },
}
test.each(Object.entries(SOLD_HERE))('foreign products: %s names its medicine, not a shop\'s, and our note what is sold here with no figure', (id, { gone, said, inNote }) => {
  const t = JSON.parse(readFileSync(fileURLToPath(new URL(`../../../content/guides/${id}/vi.json`, import.meta.url)), 'utf8')) as Translation & { bodyFixed?: boolean }
  expect(t.bodyFixed).toBe(true)
  const html = t.localNote!.html, note = html.replace(/<[^>]+>/g, '')
  expect(hardProducts('vi', [guideText(t), note].join(' ')).map(p => p.name)).toEqual([])
  for (const g of gone) expect(guideText(t), g).not.toContain(g)
  for (const x of said) expect(t.body).toContain(x)
  for (const x of inNote) expect(note).toContain(x)
  // The label is the note's word, but for the one dose the body was ruled to give by it.
  expect(said.reduce((b, x) => b.replaceAll(x, ''), t.body ?? '')).not.toMatch(/theo nhãn|shop trong nước/iu)
  expect(html.startsWith(`<p><strong>${AQUATOME_NOTE}</strong> `)).toBe(true)
  expect(note.replace(AQUATOME_NOTE, '')).not.toMatch(/video|bài gốc|ở mỹ|ở việt nam|không bán|khó mua|Maracyn|ParaCleanse/iu)
  // No figure, and for a fish with no symptoms the note names nothing.
  expect(note).not.toMatch(/\d/)
  expect(note).not.toMatch(/cá mới|cách ly|phòng bệnh|trị phòng|không có triệu chứng/u)
  expect(note).toMatch(/thuốc dành cho cá.*Đừng dùng thuốc của người cho cá, cũng đừng tự tính liều/u)
  expect(note).toContain('Trước khi dùng hai thuốc cùng lúc, đọc lời dặn trên nhãn của cả hai')
})

// The second half of that scan: the English text behind every open fish page, and the Indonesian, Thai and Malay guides. An
// iodine bath for corals at "15 ppt", many times any coral dip, is mixed as its bottle says; a fish that wants cool water isn't
// sent to "room temperature" with no figure beside it, a German room's 18 to 22 °C; and the Indonesian hot-weather guide gives
// the degrees its source means ("the high 80s or low 90s °F"), as the Vietnamese one does.
test.each([
  ['clavularia-viridis', 'notes:aquariumbreeder', /(?:iodine|iốt|iodin|ไอโอดีน)[^.]{0,12}\(?15 ?ppt/],
  ['fimbriaphyllia-divisa', 'notes:aquariumbreeder', /(?:iodine dip|iốt) \(15 ?ppt/],
  ['corydoras-longipinnis', 'equipment:glaser', /garden ponds during summertime|Nhà nào có ao ngoài vườn/],
  ...([['pethia-erythromycter', 'maintenance'], ['corydoras-longipinnis', 'waterConditions'], ['pseudobagrus-trilineatus', 'maintenance'], ['pseudolaguvia-muricata', 'maintenance'],
    ['heterandria-formosa', 'waterConditions'], ['mimagoniates-barberi', 'waterConditions'], ['devario-annandalei', 'maintenance']] as const)
    .map(([id, key]) => [id, `${key}:glaser`, /room temperature|nhiệt độ phòng|suhu ruang|อุณหภูมิห้อง/] as const),
] as const)('%s: its part %s no longer gives advice that hurts here, in English and each language', (id, part, gone) => {
  const dir = fileURLToPath(new URL(`../../../content/species/${id}/`, import.meta.url)), [key, source] = part.split(':')
  const en = (JSON.parse(readFileSync(join(dir, 'entity.json'), 'utf8')) as { sections: { key: string; source: string; html: string; fixed?: boolean }[] }).sections.find(s => s.key === key && s.source === source)!
  expect(en.fixed).toBe(true)
  expect(en.html).not.toMatch(gone)
  for (const lang of WRITTEN_LANGS.filter(l => existsSync(join(dir, `${l}.json`)))) {
    const html = (JSON.parse(readFileSync(join(dir, `${lang}.json`), 'utf8')) as { sections: Record<string, string> }).sections[part]
    if (html) expect(html, lang).not.toMatch(gone)
  }
})
test('the Indonesian hot-weather guide gives the degrees its source means, as the Vietnamese one does', () => {
  const read = (lang: string) => JSON.parse(readFileSync(fileURLToPath(new URL(`../../../content/guides/aquatome-cham-soc-ca-canh-mua-he-va-mua-dong-mua-mua/${lang}.json`, import.meta.url)), 'utf8')) as Translation
  const id = read('id')
  expect(id.bodyFixed).toBe(true)
  expect(id.body).not.toMatch(/32–37 °C|bagian (?:atas|bawah)|12–14 °C/)
  expect(id.body).toMatch(/tahan di suhu sekitar 31–33 °C selama sehari atau lebih/)
  expect(read('vi').body).toMatch(/khoảng 31 °C đến khoảng 33 °C trong một ngày hoặc lâu hơn/)
})

// Lines that could hurt a person (the chief of staff, 18 Dec 2026): a hospital that "can do nothing" for a stingray's sting, a
// generator and a wood stove with no word on their fumes, boiling water poured into a plastic bottle, a CO2 cylinder's danger
// waved away. The line is gone from the text, its summary and its answers.
const PERSON = [
  ['youtube--Rj-jBl65Mc', 'vi', /bệnh viện không làm được gì/, 'Bị đâm thì đi khám ngay, dù vết đâm trông nhẹ hay nặng.'],
  ['youtube-Pfm2p0p8KFM', 'vi', /có người sợ bình nổ|dập lửa/, 'CO2 rò ra phòng kín có thể làm người trong phòng bị ngạt'],
  ['youtube-Pfm2p0p8KFM', 'vi', /vẫn để trong nhà đun nấu/, 'Không khóa được thì ra khỏi phòng ngay'],
  ['youtube-Pfm2p0p8KFM', 'vi', /<li>Mở van tổng\. Lúc này/, 'Vặn đóng núm tinh chỉnh rồi mới mở van tổng.'],
  ['aquariumbreeder-all-about-power-outage-in-shrimp-and-fish-tanks', 'vi', /khí thải chứa carbon/, 'tuyệt đối không chạy máy trong nhà'],
  ['aquariumcoop-blogs-aquarium-power-outage', 'vi', /propane|bếp củi/, 'Đừng đốt than, củi hay gas trong phòng kín'],
  ['aquariumcoop-blogs-aquarium-power-outage', 'vi', /tầng hầm/, 'Chỉ chạy máy phát ngoài nhà'],
  ['aquatome-be-ca-khi-mat-dien-giu-ca-song-the-nao', 'vi', /mượn máy phát điện\.(?! Máy phát chỉ)/, 'Máy phát chỉ được chạy ngoài nhà, vì khí thải có khí CO'],
  ['aquatome-be-ca-khi-mat-dien-giu-ca-song-the-nao', 'id', /pinjam genset\.</, 'Jalankan genset hanya di luar rumah: asapnya mengandung gas CO'],
  ['aquatome-be-ca-khi-mat-dien-giu-ca-song-the-nao', 'ms', /pinjam generator</, 'Jalankan generator di luar rumah sahaja: asapnya mengandungi gas CO'],
  ['aquatome-be-ca-khi-mat-dien-giu-ca-song-the-nao', 'th', /ยืมเครื่องปั่นไฟ</, 'เครื่องปั่นไฟต้องเดินเครื่องนอกบ้านเท่านั้น เพราะไอเสียมีก๊าซ CO'],
  ['aquatome-be-ca-khi-mat-dien-giu-ca-song-the-nao', 'vi', /đun nước bằng bếp ga/, 'Đừng rót nước sôi, vì chai nhựa sẽ mềm ra'],
  ['aquatome-be-ca-khi-mat-dien-giu-ca-song-the-nao', 'id', /panaskan air di kompor gas/, 'Jangan memakai air mendidih'],
  ['aquatome-be-ca-khi-mat-dien-giu-ca-song-the-nao', 'ms', /panaskan air di dapur gas/, 'Jangan guna air mendidih'],
  ['aquatome-be-ca-khi-mat-dien-giu-ca-song-the-nao', 'th', /ต้มน้ำด้วยเตาแก๊ส/, 'อย่าใช้น้ำเดือด'],
  ['aquatome-be-ca-khi-mat-dien-giu-ca-song-the-nao', 'vi', /cho nước nóng vào chai/, 'Muốn làm ấm thì rót nước ấm, đừng rót nước sôi'],
  ['aquatome-be-ca-khi-mat-dien-giu-ca-song-the-nao', 'vi', /Máy phát điện hoặc|lọc đáy/, 'Máy phát điện (chỉ chạy ngoài nhà) hoặc'],
  ['aquatome-be-ca-khi-mat-dien-giu-ca-song-the-nao', 'id', /Genset atau|undergravel/, 'Genset (hanya di luar rumah) atau'],
  ['aquatome-be-ca-khi-mat-dien-giu-ca-song-the-nao', 'ms', /Generator atau|undergravel/, 'Generator (di luar rumah sahaja) atau'],
  ['aquatome-be-ca-khi-mat-dien-giu-ca-song-the-nao', 'th', /เครื่องปั่นไฟหรือ|กรองใต้พื้น/, 'อาจใช้เครื่องปั่นไฟที่ตั้งไว้นอกบ้าน'],
  ['aquatome-su-co-may-bom-nuoc-keu-to-giat-cuc-nong-yeu-nhiem-dien-chay', 'vi', /GFCI|bằng máy phát nếu có\./, 'Máy phát chỉ được chạy ngoài nhà, vì khí thải có khí CO'],
] as const
test.each(PERSON)('a line that could hurt a person: %s in %s no longer says %s', async (id, lang, gone, kept) => {
  const t = JSON.parse(await readFile(fileURLToPath(new URL(`../../../content/guides/${id}/${lang}.json`, import.meta.url)), 'utf8')) as Translation
  expect(t.bodyFixed).toBe(true)
  expect([t.body, ...t.summary ?? [], ...t.faq?.map(f => f.a) ?? []].join('\n')).not.toMatch(gone)
  expect(t.body?.replace(/<[^>]+>/g, '')).toContain(kept)
})

// An answer stands alone in search and in the chat, so it carries the warning itself.
test.each([
  ['youtube--Rj-jBl65Mc', 'vi', 'Bị gai cá đuối đâm vào tay', /^Đi khám ngay/],
  ['aquatome-su-co-may-bom-nuoc-keu-to-giat-cuc-nong-yeu-nhiem-dien-chay', 'vi', 'Mất điện lâu', /máy phát phải đặt ngoài nhà/],
  ['aquatome-be-ca-khi-mat-dien-giu-ca-song-the-nao', 'id', 'Bolehkah pemanas', /berisi air hangat, bukan air mendidih/],
  ['aquatome-be-ca-khi-mat-dien-giu-ca-song-the-nao', 'th', 'เทน้ำร้อนลงตู้', /ให้ใส่น้ำอุ่น ไม่ใช่น้ำเดือด/],
] as const)('the answer carries its warning, and stays a person\'s: %s in %s, %s', async (id, lang, question, says) => {
  const t = JSON.parse(await readFile(fileURLToPath(new URL(`../../../content/guides/${id}/${lang}.json`, import.meta.url)), 'utf8')) as Translation
  expect(t.faqFixed).toBe(true)
  expect(t.faq?.find(f => f.q.startsWith(question))?.a).toMatch(says)
})

test('a stung reader\'s summary says to see a doctor, and a fire extinguisher isn\'t called an aquarium\'s cylinder', async () => {
  const read = async <T>(file: string) => JSON.parse(await readFile(fileURLToPath(new URL(`../../../content/guides/${file}`, import.meta.url)), 'utf8')) as T
  expect((await read<Translation>('youtube--Rj-jBl65Mc/vi.json')).summary?.join('\n')).toContain('đi khám ngay')
  const figures = (await read<GuideEntity>('youtube-Pfm2p0p8KFM/entity.json')).video?.figures ?? []
  const captions = figures.map(f => f.photo?.caption ?? '').filter(c => c.includes('chữa cháy'))
  expect(captions.length).toBe(1)
  for (const c of captions) expect(c).toContain('Đây không phải bình cho bể thủy sinh')
})

// A language written later, or a redo, is written from the facts saved for the guide.
test.each([
  'aquatome-be-ca-khi-mat-dien-giu-ca-song-the-nao', 'aquatome-su-co-may-bom-nuoc-keu-to-giat-cuc-nong-yeu-nhiem-dien-chay',
])('the saved facts of %s run a generator outdoors only', async id => {
  const { facts } = JSON.parse(await readFile(fileURLToPath(new URL(`../../../engine-state/topics/${id}.json`, import.meta.url)), 'utf8')) as { facts: { fact: string }[] }
  const run = facts.filter(f => /generator/i.test(f.fact))
  expect(run.length).toBeGreaterThan(0)
  for (const f of run) expect(f.fact).toMatch(/outdoors only/)
  for (const f of facts.filter(f => /gas hob/.test(f.fact))) expect(f.fact).toMatch(/never to the boil/)
  expect(facts.filter(f => /undergravel/.test(f.fact))).toEqual([])
})

// Guides that tied an American medicine to its dose (Ich-X, Maracyn). A product cut from a dose leaves a dose of nothing, so
// these went by hand (the chief of staff, 18 Dec 2026): the source's text keeps what it says of the disease, the antibiotic
// and the salt, and loses what was true of that medicine alone: its dose, its days, "safe with shrimp". What's sold here is
// our labelled note, its words and sources the market table's. The note gives no figure: salt's and the pharmacy peroxide's
// doses come from an article, not a label, and belong with their steps, on the guide the note links to.
const TREATED: Record<string, { remedy: 'salt' | 'peroxide'; also?: 'general-cure'; more: string; gone: string[]; said: string[]; inNote?: { gone: string[]; said: string[] } }> = {
  'aquariumcoop-blogs-aquarium-fish-fungus': { remedy: 'salt', more: 'muoi-ho-ca-cach-dung-dung-de-dieu-tri-ca-benh',
    gone: ['38 lít', '24 giờ', '5 ngày', 'trọn một tuần', 'malachite'],
    said: ['những bệnh này phải trị bằng kháng sinh', 'dùng đủ liệu trình, kể cả khi triệu chứng có vẻ đã hết', '1 muỗng canh muối cho mỗi 11 lít nước', 'Tuyệt đối không được cho chúng tiếp xúc với muối'] },
  'aquariumcoop-blogs-aquarium-aquarium-algae': { remedy: 'peroxide', more: 'tao-lam-vi-khuan-lam-cyanobacteria-dac-diem-va-cach-loai-bo',
    gone: ['40 lít', 'một gói', 'thêm một đợt'],
    said: ['gỡ tay càng nhiều BGA càng tốt, thay nước kèm hút nền, rồi trị bể bằng kháng sinh erythromycin.'] },
  'youtube-RSG9M7lgzG8': { remedy: 'salt', more: 'muoi-ho-ca-cach-dung-dung-de-dieu-tri-ca-benh',
    gone: ['38 lít', '24 giờ', '5 ngày', 'ngâm 7 ngày'],
    said: ['làm theo hướng dẫn trên hộp thuốc', 'Dùng đủ liệu trình mới diệt hẳn được', 'Không an toàn với cây thủy sinh', 'cực kỳ nhạy với muối'] },
  'youtube-wICf_0o6ys4': { remedy: 'salt', more: 'muoi-ho-ca-cach-dung-dung-de-dieu-tri-ca-benh',
    gone: ['38 lít', 'không cho ăn', 'không cho cá ăn', 'Sau 7 ngày', 'không theo hướng dẫn', 'an toàn với cá'],
    said: ['Vì vậy bạn phải xử lý cả hai', 'Gỡ hết vật liệu lọc hóa học', 'giữ nước đủ oxy', 'nó không an toàn với cây thủy sinh, ốc và một số loài khác'] },
  'aquariumcoop-blogs-aquarium-quarantine-tank': { remedy: 'salt', more: 'muoi-ho-ca-cach-dung-dung-de-dieu-tri-ca-benh',
    gone: ['40 lít', '7 ngày', 'không cho cá ăn', '3,8 lít', 'an toàn cho cá không vảy', 'bộ ba thuốc'],
    said: ['Đừng tự cho cá nhịn ăn cả tuần, nhất là cá bột và cá yếu', 'muối không an toàn cho cây thủy sinh, ốc và một số loài cá'] },
  'youtube-EO2WPrekSF8': { remedy: 'salt', more: 'muoi-ho-ca-cach-dung-dung-de-dieu-tri-ca-benh',
    gone: ['38 lít', '76 lít', '5 ml', 'đủ liều', 'nửa liều', '5 ngày', 'ngày thứ', 'trị phòng', 'thay khoảng 1/3'],
    said: ['Đây là lý do không nên ngưng thuốc ngay khi cá vừa hết đốm', '<td>Cá da trơn, chạch</td><td>Không dùng</td>'] },
  // The shop's three medicines for every new fish, at its own dose (19 Dec 2026). The note names salt, and the gut parasites'
  // medicine sold here, by the problem each treats; for a fish with no symptoms it names nothing (the chief of staff).
  'aquariumcoop-blogs-aquarium-how-to-treat-sick-aquarium-fish': { remedy: 'salt', also: 'general-cure', more: 'muoi-ho-ca-cach-dung-dung-de-dieu-tri-ca-benh',
    gone: ['38 lít', 'thìa cà phê', '1 tuần', 'ngày thứ 4', '30%', 'đô la', 'đều an toàn', 'bộ ba thuốc', 'tuần thứ ba', 'chưa qua thử nghiệm', 'sản phẩm chưa rõ nguồn gốc', 'Đừng châm thuốc theo liều ghi trên hộp', 'hai đến ba tuần'],
    said: ['trị đúng bệnh đó trước bằng thuốc phù hợp', 'bằng thuốc phổ rộng dành cho cá', 'kháng sinh và thuốc trị nấm, đều là loại dành cho cá', 'Nhớ trị nhắc lại theo hướng dẫn của nhà sản xuất', 'có những loại thuốc dùng chung với nhau sẽ gây độc', 'vi khuẩn rất dễ tấn công tiếp vào vết thương đó',
      // Where the source keeps a new fish with no symptoms, every medicine it speaks of is one made for fish (the chief of staff, 19 Dec).
      'cho cá dùng thuốc phòng, loại dành cho cá', 'nhiễm khuẩn, nấm và ký sinh trùng) và chỉ dùng thuốc dành cho cá', 'trị phòng trước bằng thuốc dành cho cá',
      'trị cả bể bằng thuốc dành cho cá', 'bằng thuốc phù hợp dành cho cá', 'dùng đúng thuốc dành cho cá trị bệnh đó', 'trị cho cả đàn bằng thuốc dành cho cá', 'Thuốc dành cho cá thì đúng là có thể đắt'],
    // The note names no ingredient a person's pharmacy sells, in its words or its sources' titles, and no medicine of people.
    inNote: { gone: ['metronidazole', 'praziquantel'], said: ['Đừng dùng thuốc của người cho cá'] } },
}
test.each(Object.entries(TREATED))('treatment guides: %s gives no American medicine or its dose, and our note names what is sold here with its cautions', (id, { remedy, also, more, gone, said, inNote }) => {
  const read = (file: string) => JSON.parse(readFileSync(fileURLToPath(new URL(`../../../content/guides/${id}/${file}`, import.meta.url)), 'utf8'))
  const t = read('vi.json') as Translation
  expect(t.bodyFixed).toBe(true)
  if (t.faq?.length) expect(t.faqFixed).toBe(true)
  const html = t.localNote!.html, note = html.replace(/<[^>]+>/g, '')
  // A video's pictures sit under its headings by their exact words, with captions of their own.
  const video = id.startsWith('youtube-') ? (read('entity.json') as GuideEntity).video : undefined
  const captions = (video?.figures ?? []).flatMap(f => [f.photo?.caption, ...f.moments.map(m => m.caption)])
  for (const f of video?.figures ?? []) expect(t.body).toContain(`<h3>${f.heading}</h3>`)
  expect(hardProducts('vi', [guideText(t), note, ...captions].join(' ')).map(p => p.name)).toEqual([])
  for (const g of gone) expect(guideText(t), g).not.toContain(g)
  for (const x of said) expect(t.body).toContain(x)
  for (const g of inNote?.gone ?? []) expect([note, ...t.localNote!.refs.map(x => x.title)].join(' '), g).not.toContain(g)
  for (const x of inNote?.said ?? []) expect(note).toContain(x)
  // Ours stays out of the source's text, and the note neither speaks for the source nor explains what's missing.
  expect(t.body).not.toMatch(/theo nhãn|shop trong nước|Maracyn/iu)
  expect(html.startsWith(`<p><strong>${AQUATOME_NOTE}</strong> `)).toBe(true)
  expect(note.replace(AQUATOME_NOTE, '')).not.toMatch(/video|bài gốc|ở mỹ|ở việt nam|không bán|khó mua/iu)
  // No figure: the one number is the peroxide's strength.
  expect(note.replaceAll('3%', '')).not.toMatch(/\d/)
  expect(html).toContain(`<a href="/vi/huong-dan/${more}/">`)
  const r = REMEDIES.vi!.find(x => x.id === remedy)!
  // An antibiotic's only label a reader is likely to meet here may be a person's.
  if (/erythromycin/u.test(t.body!)) expect(note).toMatch(/thuốc dành cho cá.*đừng lấy thuốc của người rồi tự tính liều/u)
  if (remedy === 'salt') {
    expect(note).toContain(r.risks!)
    expect(note).toMatch(/không vảy.*tép/u)
    expect(note).toContain('Đừng dùng muối ăn, muối pha cho bể cá biển hay muối Epsom.')
  } else {
    expect(note).toContain('Chỉ dùng loại 3%')
    expect(note).toContain('oxy già có thể làm bỏng mang')
    for (const x of ['Rêu cảnh, hẹ nước (Vallisneria) và Bucep có thể bị nhũn lá', 'Chưa sửa nguyên nhân thì tảo lam vẫn có thể quay lại']) { expect(r.risks).toContain(x); expect(note).toContain(x) }
    expect(note).toMatch(/hại cả cá và tép/u)
  }
  // Its sources: where the remedy comes from and who sells it, by the table, then the page on mixing medicines.
  const urls = t.localNote!.refs.map(x => x.url)
  // The salt guide's source has the figures and the overdose, the ich article the catfish and loaches.
  for (const x of [...r.refs.slice(0, 2), ...r.lead.refs]) expect(urls).toContain(x.url)
  const a = also && REMEDIES.vi!.find(x => x.id === also)!
  if (a) {
    expect(note).toContain(a.name)
    for (const x of a.lead.refs) expect(urls).toContain(x.url)
    expect(note).not.toMatch(/cá mới|cách ly|phòng bệnh|trị phòng|không có triệu chứng/u)
  }
  const known = [r, ...(a ? [a] : [])].flatMap(x => [...x.refs, ...x.lead.refs, ...x.uses.flatMap(u => u.refs ?? [])]).concat(PRODUCTS.map(p => p.ingredient.ref)).map(x => x.url)
  expect(urls.filter(u => !known.includes(u) && u !== 'https://www.aquariumcoop.com/blogs/aquarium/how-to-treat-sick-aquarium-fish')).toEqual([])
})
test('treatment guides: the ich video guide has a title that promises no dose, and keeps its address', () => {
  const t = JSON.parse(readFileSync(fileURLToPath(new URL('../../../content/guides/youtube-EO2WPrekSF8/vi.json', import.meta.url)), 'utf8')) as Translation
  expect(t).toMatchObject({ name: 'Trị bệnh đốm trắng (Ich) cho cá: nhận biết đúng bệnh và lúc nào thuốc có tác dụng', nameFixed: true, slug: 'tri-benh-dom-trang-ich-cho-ca-nhan-biet-dung-va-lich-dung' })
})

// Fish, shrimp and crayfish of cool water told, for a European house, to do without a heater or to live at "room temperature
// (18-22 °C)". A room here is far warmer: the degrees stay, the house goes, in English and every language (18 Dec 2026). A
// guppy's heater, the same fault the other way round ("few homes are warm enough"), goes with them.
const COOL_HOUSE: Record<string, string[]> = {
  'beforeYouBuy:seriouslyfish': ['species/aphyocharax-anisitsi', 'species/danio-jaintianensis'],
  'equipment:aquariumbreeder': ['species/cambarellus-diminutus', 'species/cambarus-bartonii'],
  'equipment:sprucepets': ['species/poecilia-reticulata'],
  'maintenance:glaser': ['species/ataeniobius-toweri', 'species/austrolebias-nigripinnis', 'species/channa-asiatica', 'species/chapalichthys-pardalis', 'species/hypostomus-ancistroides', 'species/rhodeus-amarus', 'species/sinobdella-sinensis', 'species/skiffia-multipunctata'],
  'notes:seriouslyfish': ['species/aphyocharax-anisitsi', 'species/corydoras-nattereri'],
  'quickFacts:glaser': ['species/cobitis-macrostigma', 'species/elassoma-evergladei', 'species/sinibotia-robusta'],
  'reproduction:glaser': ['species/geophagus-brasiliensis'],
  'waterConditions:aquariumbreeder': ['plants/dracaena-sanderiana', 'species/cambarellus-puer', 'species/cambarellus-texanus', 'species/procambarus-cubensis'],
  'waterConditions:aquariumcoop': ['species/danio-margaritatus', 'species/tanichthys-albonubes'],
  'waterConditions:glaser': ['species/acanthocobitis-rubidipinnis', 'species/badis-badis', 'species/botia-dario', 'species/caridina-mariae', 'species/corydoras-semiaquilus', 'species/dario-hysginon', 'species/devario-auropurpureus', 'species/devario-maetaengensis', 'species/gambusia-vittata', 'species/geophagus-brasiliensis', 'species/hypostomus-luteus', 'species/indostomus-paradoxus', 'species/nemacheilus-corica', 'species/oreichthys-crenuchoides', 'species/rhinogobius-zhoui', 'species/schistura-savona', 'species/yunnanilus-brevis'],
  'waterConditions:seriouslyfish': ['species/badis-assamensis', 'species/badis-blosyrus', 'species/badis-corycaeus', 'species/badis-ferrarisi', 'species/badis-kyar', 'species/badis-pyema', 'species/badis-ruber', 'species/ctenops-nobilis', 'species/danio-jaintianensis', 'species/dario-dayingensis', 'species/dario-hysginon', 'species/dario-tigris', 'species/devario-acuticephala', 'species/oryzias-latipes', 'species/tanichthys-albonubes'],
}
const HOUSE = /[Rr]oom temperature|raised? (?:the temperature )?to 2\d|nâng nhiệt lên 2\d|well-insulated|unheated|unnecessary to heat|not normally need heating|As a general rule, you need a heater|Phần lớn trường hợp cần một cây sưởi|Secara umum(?:nya)?, (?:heater|pemanas) diperlukan|โดยทั่วไปต้องใช้ฮีตเตอร์|without (?:artificial )?heating|heater in home|no heater|unplug the heating|not require (?:a heater|(?:additional (?:aquarium )?)?heating)|not need additional heating|additional heating\.|extra aquarium heater|heater unnecessary|\(in living rooms\)|few homes|outside of spring|nhiệt độ phòng|cách nhiệt|không (?:cần |bật |có )?(?:máy )?sưởi|rút sưởi|không cần (?:thêm|dùng|lắp thêm) sưởi|không (?:dùng )?sưởi|ngoài mùa xuân|suhu (?:ruang|kamar|bilik)|tanpa (?:pemanas|heater)|tidak (?:membutuhkan|memerlukan|butuh) (?:heater|pemanas)|insulasi|bertebat|sedikit rumah|banyak rumah yang|musim semi|อุณหภูมิห้อง|ไม่(?:ต้อง)?ใช้ฮีตเตอร์|ไม่มีฮีตเตอร์|ไม่(?:จำเป็น)?ต้องใช้ฮีตเตอร์|ฮีตเตอร์: ไม่จำเป็นต้องใช้|เก็บความร้อน|บ้านไม่มาก|ฤดูใบไม้ผลิ/
test.each(Object.entries(COOL_HOUSE).flatMap(([part, ids]) => ids.map(id => [id, part] as const)))('%s: its %s speaks of the water, not of a cool house', (id, part) => {
  const dir = fileURLToPath(new URL(`../../../content/${id}/`, import.meta.url)), [key, source] = part.split(':')
  const en = (JSON.parse(readFileSync(join(dir, 'entity.json'), 'utf8')) as { sections: { key: string; source: string; html: string; fixed?: boolean }[] }).sections.find(s => s.key === key && s.source === source)!
  expect(en.fixed).toBe(true)
  expect(en.html).not.toMatch(HOUSE)
  for (const lang of WRITTEN_LANGS.filter(l => existsSync(join(dir, `${l}.json`)))) {
    const html = (JSON.parse(readFileSync(join(dir, `${lang}.json`), 'utf8')) as { sections: Record<string, string> }).sections[part]
    if (html) expect(html, lang).not.toMatch(HOUSE)
  }
})
// The polka-dot goodeid's only words on temperature: the Vietnamese page had lost the sentence, and said just that it's easy.
test('Chapalichthys pardalis: every language says cool water, hardly ever above 20 °C in the wild', () => {
  const dir = fileURLToPath(new URL('../../../content/species/chapalichthys-pardalis/', import.meta.url))
  for (const lang of WRITTEN_LANGS.filter(l => existsSync(join(dir, `${l}.json`)))) {
    const html = (JSON.parse(readFileSync(join(dir, `${lang}.json`), 'utf8')) as { sections: Record<string, string> }).sections['maintenance:glaser']
    if (html) expect(html, lang).toMatch(/20 ?°C/)
  }
})


// Open guides where the engine's second reader found a figure that can't be right, two lines that contradict each other, or a
// line broken off, mended from the guide's own source or its own table, or the figure taken out (18 Dec 2026). Each is kept (`bodyFixed`), so the other
// faults recorded on the same guide went with it.
const SECOND_READER: [id: string, gone: RegExp, kept: string][] = [
  ['aquariumbreeder-how-to-set-up-a-caridina-shrimp-tank', /không còn nitrat|Cần thứ tự|dễ dung thứ/, 'nghĩa là amoniac và nitrit trong bể đã về 0'],
  ['aquariumbreeder-how-to-set-up-a-crayfish-tank', /không được có nitrat|7,0 hoặc 8,0/, 'lúc này amoniac và nitrit phải về 0'],
  ['aquariumbreeder-how-to-care-for-hammer-corals', /nước ngọt \(15 ?ppt\)|đẹp, lớn nhanh|turkey/, 'pha theo hướng dẫn trên chai'],
  ['aquariumbreeder-light-co2-and-nutrients-why-aquarium-plants-struggle-to-grow', /1:10|\(GH\) thì chứa|một sơ đồ|Bước 5: Kiểm tra|Đọc thêm/, 'Bạn cần đo và theo dõi nitrat (NO3) và photpho (P)'],
  ['sprucepets-common-fish-names-beginning-with-s-1378555', /từ 75 lít trở lên|đực chung với cái thì không sao/, 'nó cần bể rất rộng'],
  ['aquariumbreeder-bloodworms-profile-life-cycle-and-culture-guide', /pH: 0 –|oxy càng nhiều càng tốt|giao tử/, 'pH: không quá 8,0'],
  ['aquariumbreeder-blackworms-profile-and-culture-guide', /Trùng huyết làm giống|tầng hầm|turkey/, 'Giun đen sống làm giống ban đầu'],
  ['aquariumbreeder-how-temperature-affects-sex-ration-of-red-cherry-shrimp', /đực\/cái giảm|51 – 50|rụng hết trứng|<h3>Vùng đỏ/, 'nhiệt độ càng tăng thì đàn con càng nghiêng về tép đực'],
  ['aquariumbreeder-how-to-culture-daphnia-in-aquariums', /nuôi thêm con gì khác|vì vớt nhiều quá/, 'chỉ dùng cục chặn nặng của lọc mút và ống đẩy nước'],
  ['aquariumbreeder-top-7-nano-aquarium-plants', /nhiệt độ nước 22 – 25°C|tiền cảnh và hậu cảnh là hợp|không chịu được bị vùi rễ/, 'hợp nhất là 18 – 22°C, và chỉ chịu được tới 25°C'],
  ['aquariumbreeder-tank-lids-necessary-or-optional-pros-and-cons', /ngay cả khi…|Aquarium Breeder|emersed/, 'giữ được dáng vẻ ban đầu.'],
  ['seriouslyfish-articles-cycling-an-aquarium', /độc hơn ở pH thấp|diễn đàn|Knowledge Base|chúng tôi/, 'pH càng cao thì phần amoniac độc'],
  ['youtube-HwD_FoRC2Ig', /3 ngày|chờ thêm vài ngày/, 'khi đo thấy amoniac và nitrit đều về 0'],
  ['youtube-cJLZq603RAY', /tách con đực khỏi các con cái/, 'nên vớt con cái ra để nó khỏi bị thương'],
  ['youtube-c_ZRJG6WbLE', /50–70 con|bể 80 lít còn nhỏ/, 'Đàn càng đông thì bể phải càng rộng'],
  ['youtube-nSfYE7PXUmY', /<td>28–29 °C<\/td>|ngày thứ 5 thì có thể thả/, 'hãy chờ đến khi đo thấy amoniac và nitrit đều về 0 rồi mới thả'],
  ['youtube-swFoi1J7YTk', /úp (?:mặt|bể)|foot|đem trả lại/, 'đặt bể nằm ngửa, mặt trước hướng lên'],
  ['youtube-KhxHJd5O7_4', /thành ba đoạn|170 lít|hai ngón tay|Chạm tay/, 'vì một tấm không đủ dài cho cả ba đoạn'],
  ['youtube-qJAUu-YLvjQ', /phi 69|lỗ khoảng 2 cm|USD|quả sủi/i, 'lỗ phải nhỏ hơn hẳn đường kính ống'],
  ['youtube-zHy4CtmnzeA', /1\/8 thìa cà phê nước|khoảng 6 mm trên|38 lít|USD|dưới khoảng 150 lít/, 'Một ít nước ấm (trên 38°C) để hòa men'],
  ['youtube-lnOzt5QoSzY', /vặn ốp vào|trong video|theo sơ đồ hàn/, 'Bài này không kèm sơ đồ màu.'],
]
test.each(SECOND_READER)('second reader: %s no longer has the line it found wrong', async (id, gone, kept) => {
  const t = JSON.parse(await readFile(fileURLToPath(new URL(`../../../content/guides/${id}/vi.json`, import.meta.url)), 'utf8')) as Translation
  expect(t.bodyFixed).toBe(true)
  expect([t.body, ...t.summary ?? [], ...t.faq?.map(f => f.a) ?? []].join('\n')).not.toMatch(gone)
  expect(t.body).toContain(kept)
})
// Lines on open guides that said the opposite of the page's own other line or table, with the other faults recorded on the
// same guides, mended by hand on 19 Dec 2026. The engine leaves a hand-mended text alone, so the lines stay gone.
const CONTRADICTIONS: [id: string, gone: string[], kept: string][] = [
  ['2hraquarist-blogs-algae-control-algae-and-tank-maturity', ['Ảnh bên phải là nó chỉ hai tuần sau. Nếu xử lý đúng cách, tình hình có thể', 'Ảnh minh họa là 2 lô Bucephalandra brownie ghost 2011 lấy từ cùng một bể trại', 'các loại tảo khác đánh nặng (ảnh bên phải).'], 'Chỉ hai tuần sau, lô cây đó đã khá hẳn lên.'],
  ['aquariumbreeder-30-frequently-asked-questions-about-snails-in-freshwater-tanks', ['Sinh sản vô tính (lưỡng tính). Mỗi con ốc có cả bộ phận sinh sản đực lẫn cái,', 'Cả hai đều lưỡng tính và đều sinh sản vô tính, riêng ốc ao còn sinh sản hữu'], 'Thường thì chúng trao đổi tinh trùng với con khác.'],
  ['aquariumbreeder-aquarium-floating-plants-pros-and-cons', ['Bể cá hay bể tép muốn chạy ổn thì không thể thiếu chúng.'], 'Với phần lớn bể cá và bể tép, cây nổi giúp bể chạy ổn hơn.'],
  ['aquariumbreeder-best-corals-for-a-nano-reef-tank', ['bể có ánh sáng trung bình, dòng chảy trung bình đến mạnh và thông số nước ổn', 'những loài đã cho thấy qua thời gian là khỏe và bền, chịu được nhiệt độ và hóa', 'Tính tình: Bán hung dữ'], 'Tốt nhất là bể có ánh sáng trung bình và thông số nước ổn định.'],
  ['aquariumbreeder-breeding-and-life-cycle-of-amano-shrimp', ['Nên cho tảo nghỉ đèn một khoảng ngắn, ít nhất 3–5 giờ.', 'chuyện chăm sóc tép Amano. Nếu cần phần đó, bạn xem bài hướng dẫn riêng về', 'Sau đó rút nước trong tô xuống sát đáy'], 'Đang bật đèn 24 giờ mà tảo tàn thì cho tảo nghỉ đèn một khoảng ngắn, ít nhất 3–5 giờ.'],
  ['aquariumbreeder-breeding-and-life-cycle-of-crayfish', ['một cặp chân bơi dùng để thụ tinh trong.', 'Nó dùng chân bơi để giữ trứng sạch bẩn và đủ oxy.', 'Cherax destructor non có thể lột 5–7 ngày một lần, còn yabby non thường 3–4'], 'Con đực có thêm một cặp chân bơi dùng để gắn tinh vào con cái.'],
  ['aquariumbreeder-crayfish-external-anatomy', ['Vùng ngực lại có 3 đốt, chỉ nhìn thấy khi lật mặt bụng tôm lên. Mỗi đốt mang', 'Con đực dùng chúng để thụ tinh trong.'], 'Vùng ngực lại chia thành đốt, chỉ nhìn thấy khi lật mặt bụng tôm lên.'],
  ['aquariumbreeder-diy-root-tabs-pros-and-cons', ['nhớ Osmocote có chứa đồng (khoảng 0,024%) so với phân nhét thông thường.', 'miếng vuông nhỏ, mỗi cạnh khoảng 1,3 cm.', 'Đừng nhét nhiều loại phân này trong bể tép', 'May là nồng độ này không đủ cao để gây hại'], 'Nên nhớ Osmocote có chứa đồng, và nhiều hơn phân nhét thông thường (xem bảng so sánh).'],
  ['aquariumbreeder-do-crabs-crayfish-or-shrimp-feel-pain', ['Nghĩa là phản ứng phải như nhau bất kể con vật đang có những ưu tiên nào khác.', 'Suy cho cùng, có rất nhiều bằng chứng cho thấy chúng thật sự biết đau.', 'chứng từ các nghiên cứu này cho thấy khá rõ rằng giáp xác đúng là biết đau.', 'dù đói hay no thì phản ứng cũng phải giống nhau'], 'Suy cho cùng, đã có khá nhiều bằng chứng cho thấy chúng có thể biết đau.'],
  ['aquariumbreeder-fast-growing-plants-in-the-tank', ['và chỉ cần chăm rất ít. Cứ chọn lấy một hai loại rồi bắt tay vào trồng. Châm', 'pH: hơi chua đến trung tính (thường 6,0 – 8,0)', 'pH: hơi chua đến trung tính (thường 6,0 – 7,5)'], 'nhưng nhiều cây phải tỉa thường xuyên để không tràn kín bể.'],
  ['aquariumbreeder-guide-to-planted-tank-lighting', ['50) hợp với cây cần sáng vừa tới mạnh,', '(như Dwarf baby tears, Glossostigma elatinoides,'], 'Bể high-tech (PAR 30 – 50) hợp với cây cần sáng vừa,'],
  ['aquariumbreeder-how-to-set-up-a-freshwater-crab-tank', ['Loài cua nào cũng hoạt động về đêm, nên', 'Lúc nào cũng thấy chúng bò khắp nơi, mò mẫm mọi thứ.'], 'Loài cua nào cũng hoạt động mạnh về đêm, nên'],
  ['aquariumbreeder-how-to-spot-nutrient-deficiencies-in-aquatic-plants', ['Bể nuôi quá nhiều cá mà quá ít cây cũng hay gặp chuyện này.', 'thì cây sẽ thiếu phosphat nó cần.', 'canxi rất quan trọng với tép.'], 'thì cây sẽ thiếu nitơ.'],
  ['aquariumbreeder-phosphates-in-reef-tanks', ['Skimmer lấy ra rất tốt các chất hòa tan nồng độ cao như phosphat, nitrat, và', 'Nên giữ phosphat ≤ 0,05 ppm (ít nhất là ≤ 0,1 ppm).'], 'Skimmer lấy ra rất tốt phosphat hữu cơ, nitrat, và cả chất hữu cơ dạng hạt trong nước bể.'],
  ['aquariumbreeder-profile-of-diving-beetles-monsters-in-shrimp-and-fish-tanks', ['Ấu trùng chủ động săn và ăn các sinh vật nhỏ dưới nước.', 'chúng ăn xác chết, chất hữu cơ đang phân hủy hoặc xác động vật', 'bọ cánh cứng lặn thích thịt. Bạn đặt một cái đĩa nông'], 'Ấu trùng săn và ăn các sinh vật nhỏ dưới nước.'],
  ['aquariumbreeder-top-10-corals-for-beginners', ['chịu được đèn yếu hơn và dòng chảy mạnh hơn, nên là một trong những loài san', 'ưa đèn sáng hơn và dòng chảy chậm. Đèn yếu hơn thì nó vẫn lớn rất tốt, nhưng', 'chỉ cần rất ít ánh sáng, vì gần như loại đèn nào, mạnh hay yếu, nó cũng sống'], 'thích đèn mạnh nhưng chịu được cả đèn yếu hơn và dòng chảy mạnh, nên là một trong những loài san hô khỏe.'],
  ['aquariumbreeder-top-10-weirdly-beautiful-aquarium-plants', ['rất đẹp, độc đáo, dùng được cho bể nano, có nhiều bề mặt', 'Aquarium Breeder đã gom lại danh sách những loài cây đặc biệt, cuốn hút và lạ', 'Đây là những lựa chọn hàng đầu của Aquarium Breeder:'], 'rất đẹp, độc đáo, có nhiều bề mặt'],
  ['aquariumbreeder-top-5-exotic-and-hardy-aquarium-shrimp', ['Con tép chỉ khoảng 1,5 cm nên bể 20 lít là nuôi được.', 'trong bể nước mặn hoàn toàn, khoản này cũng khác người.', 'Muốn nuôi thứ gì khác khác một chút', '<td>Rất đẹp, trang trí bể đẹp</td><td></td>'], 'Con tép nhỏ nên bể 20 lít là nuôi được.'],
  ['aquariumbreeder-top-8-carpeting-plants-for-planted-tanks', ['Đèn yếu, trung bình hay mạnh đều lên được.', 'Nếu không đủ sáng, cây bắt đầu mọc…', 'bằng cách gọi là “nghỉ trưa” (siesta)'], 'Đèn trung bình hay mạnh đều lên được.'],
  ['aquariumbreeder-top-aquarium-plants-that-grow-in-tanks-with-gravel-or-sand', ['trên sỏi tốt hơn trên cát hay phân nền.', 'Dùng sỏi nhỏ cỡ 3 – 5 mm là được. Cỡ hạt hợp nhất thường là 3 – 8 mm.', 'Ngược lại, cát dồn dày quá thì có thể giữ lại khí hydro sunfua'], 'Đèn: vừa đến mạnh, đèn yếu vẫn sống được.'],
  ['aquariumbreeder-vinegar-eels-profile-and-culture-guide-3-methods', ['Khi nước đã trong hẳn thì gạn bỏ phần nước đục.', 'cửa hàng trực tuyến có bán, và bạn cũng có thể tìm thấy chúng trên các sàn'], 'Khi giun đã lắng hết xuống đáy thì gạn bỏ phần nước đục.'],
  ['aquariumbreeder-what-are-lps-and-sps-corals', ['SPS (soft polyp stony)', '“Soft Polyp Stony” hay “Soft Polyp Scleractinian”'], 'SPS (small polyp stony)'],
  ['glaser-en-09-characoids-tetra-relationship-black-winged-dwarf-hatchets', ['Thật ra hai loài này có màu gần như giống nhau.'], 'schereri và Gasteropelecus sternicla có màu gần như giống nhau.'],
  ['glaser-en-25-perchlike-fishes-25d-perchlike-fishes-4-south-american-dwarf-cichlids-en-33', ['Cỡ cá thường có: 4–5 cm'], 'Cỡ cá bán ra: 4–5 cm'],
  ['seriouslyfish-articles-whaddaya-mean-too-hot', ['gần như chưa từng có bệnh cá nào xuất hiện trong bất kỳ bể nào của anh ấy,', 'Những tấm ảnh này chụp cùng một địa điểm ở dãy núi Western Ghats, miền nam', 'đến cách nghĩ về nhiệt độ, và cũng liên quan đến một phần sau của loạt bài'], 'chưa từng có bệnh cá nào xuất hiện trong bất kỳ bể nào của anh ấy.'],
  ['sprucepets-aquarium-catfish-breeds-5115234', ['nhưng ngoài tự nhiên loài này có thể dài tới cả mét.', 'còn có dòng xanh lục và dòng albino.'], 'còn có dòng xanh lục.'],
  ['youtube-8QHCBrdtk4o', ['được gì là do dòng chảy yếu. Lọc thùng có thể thay cánh quạt: cánh nhỏ hơn cho', 'Bể cũ trong tiệm sau vài năm bị một loại rêu hại mọc kín, gần như không thể', 'So với bể cũ, bể mới được nâng cấp vài thứ:'], 'Còn dòng mạnh quá thì khóa bớt van ở dưới, hoặc thay cánh quạt nhỏ hơn cho lọc thùng.'],
  ['youtube-9WaC5d14Ij0', ['tầng trên chứa bông, tầng dưới chứa vật liệu vi sinh.', 'lít trở lên, có người dùng từ 190 lít.', 'đáng làm từ khoảng 400 lít, có người dùng từ 190 lít. Bể nhỏ hơn vẫn làm được'], 'tầng trên chứa bông, tầng giữa chứa vật liệu vi sinh.'],
  ['youtube-C4W86NMP3CU', ['Ví dụ co 2 cm dùng mũi khoảng 38 mm.', 'Vì vậy về mặt kỹ thuật không ai khoan kính cường lực cả.', 'sáng và loại kính râm, nên đừng chỉ dựa vào nó.'], 'Vì vậy kính cường lực coi như không khoan được.'],
  ['youtube-Wb9aj3MXwiQ', ['Có hai chi tiết bạn cần làm đúng:', 'Màng dầu protein trên mặt nước sẽ bị phá và oxy trao đổi tốt hơn.'], 'Có mấy chi tiết cần làm đúng:'],
  ['youtube-Z09QE4PpB9Q', ['cho khoảng 1.135 lít nước, và mùa đông vẫn còn dư.', 'Con cá rồng này trước đây sống trong một bể thấp đặt sát góc phòng kho.', 'Đèn là dải LED tự làm, giá khoảng 25 USD, ăn chưa tới 10 W.'], 'đủ cho khoảng 1.135 lít nước, kể cả mùa đông.'],
  ['youtube-ZlJrXnSlg5U', ['Nền lúc này chỉ là cát, chưa có dinh dưỡng.', 'Vì vậy cần nhét nhiều phân nhét vào các khu trồng cây.', 'cần nhét nhiều phân nhét vào khu trồng'], 'Nền lúc này chỉ có sỏi và cát, chưa có dinh dưỡng.'],
  ['youtube-naWrFEnwALY', ['Lọc thùng chạy thực tế thường chỉ đạt chưa tới một nửa lưu lượng ghi trên hộp.', 'xăng và các chất lỏng khác, giá khoảng 30–40 USD.', 'Dưới đây là số liệu đo trên hai hệ thống: Eheim 1500'], 'Lọc thùng lắp với ống zin có thể chỉ đạt chưa tới một nửa lưu lượng ghi trên hộp.'],
  ['youtube-qMgSEhoBfPM', ['Cá rồng (arowana)', 'sớm muộn cũng bị ăn, kể cả khi lớn lên cùng nhau.', 'chúng ăn chủ yếu giáp xác, côn trùng, ốc và các loài không xương sống khác,'], 'sớm muộn cũng bị ăn.'],
  ['youtube-r9rJ8JljJC0', ['các sọc đậm chạy dọc thân,', 'Một con mua về lúc còn nhỏ, nuôi hai năm trong bể khoảng 150 lít, mới đạt', 'Nếu nhà bạn luôn giữ ở mức này thì cá vẫn sống được khi không có sưởi.'], 'các sọc đậm chạy ngang thân,'],
  ['youtube-rHLy_nO3sgY', ['Bạn cài timer bật đúng khoảng đó rồi tắt, mỗi ngày một lần.', 'bán riêng, mua đủ bộ thì hết khoảng 200 USD. Tự làm theo cách dưới đây chỉ tốn', 'Hộp này giá chừng 2,5 USD.', '200 giây</td>'], 'Timer chỉ hẹn được theo từng phút thì cài số phút tròn gần nhất, rồi chỉnh lại van cho đủ 400 giọt trong'],
  ['youtube-yTK42TWeN0M', ['Cặn nằm ngay dưới miệng chai cũng bị hút lên theo dòng nước.', 'Nếu đã có máy sủi thì cả bộ chỉ tốn chưa tới 1–2 USD.'], 'Cặn nằm ngay dưới đáy chai (chỗ vừa cắt) cũng bị hút lên theo dòng nước.'],
  ['youtube-jHg4Dx3rPSo', ['hoàn toàn không gây hại cho cá', 'thiết bị không gây hại cho cá', 'Khớp nối 5 cm', 'USD</td>', 'Đèn lồng cắm trại', 'Theo một ý kiến cá nhân', 'và nó chạy được', 'gười làm', '<td>Xử lý nước liên tục</td>'], 'Nó cũng chưa đủ để nói dùng lâu thì cá vẫn an toàn.'],
]
test.each(CONTRADICTIONS)('contradictions: %s no longer says both', async (id, gone, kept) => {
  const t = JSON.parse(await readFile(fileURLToPath(new URL(`../../../content/guides/${id}/vi.json`, import.meta.url)), 'utf8')) as Translation
  expect(t.bodyFixed).toBe(true)
  const text = [t.body, ...t.summary ?? [], ...t.faq?.map(f => f.a) ?? []].join('\n')
  for (const line of gone) expect(text).not.toContain(line)
  expect(text).toContain(kept)
})
test('contradictions: questions mended by hand carry their mark', async () => {
  for (const id of ['youtube-9WaC5d14Ij0', 'youtube-C4W86NMP3CU', 'youtube-Z09QE4PpB9Q', 'youtube-ZlJrXnSlg5U', 'youtube-jHg4Dx3rPSo', 'youtube-qMgSEhoBfPM', 'youtube-r9rJ8JljJC0', 'youtube-rHLy_nO3sgY']) expect((JSON.parse(await readFile(fileURLToPath(new URL(`../../../content/guides/${id}/vi.json`, import.meta.url)), 'utf8')) as Translation).faqFixed, id).toBe(true)
})

// Faults the engine had recorded on open guides that were already kept as a person's text (`bodyFixed`), so no engine step would
// have mended them: a price in dollars, a converted inch or gallon, "the tank in the video", a shop or a forum readers here don't
// have, a photo the page doesn't show (19 Dec 2026). Each row: what is gone, and what the guide says now.
const RECORDED: [id: string, gone: string[], kept: string][] = [
  ['aquariumbreeder-bloodworms-profile-life-cycle-and-culture-guide', ['Không cần nhiều, nền dày 2,5 cm là đủ.', 'phía trên nền có một lớp nước trong dày 2,5 – 5 cm'], 'nền dày 2–3 cm là đủ'],
  ['aquariumbreeder-top-7-nano-aquarium-plants', ['Đầu lá tròn, trông giống cỏ biển.'], 'Lá dài và hẹp, đầu lá tròn, suốt đời'],
  ['aquariumcoop-blogs-aquarium-aquarium-air-pump', ['bạn dùng lọc bọt biển Aquarium Co-Op có kèm ống chụp khí (air collar)', 'Máy sục khí Aquarium Co-Op đứng đầu danh sách vì có sẵn pin dự phòng', 'Trong hàng chục mẫu máy sục khí đã thử qua nhiều năm, có hai mẫu nổi'], 'Bạn cắt dây dẫn khí ở một chỗ giữa lọc bọt biển và máy sục khí, rồi gắn van một chiều vào giữa.'],
  ['aquatome-may-sui-oxy-cong-dung-co-ton-dien-khong-su-co-vao-nuoc-va-cach-tao-oxy-khi-khong', ['Đa số cửa hàng thú cưng tốt đều có bán'], 'Muốn đo oxy thì dùng bộ test oxy hòa tan.'],
  ['loachesonline-articles-my-clown-loach-aquarium', ['Ở góc sau bên trái, bạn có thể thấy hai máy sưởi', 'Đây là bể vào tối hôm set xong.', 'tặng vài bể nhỏ cho các thành viên khác của Loaches Online'], 'mang chúng tới một cửa hàng cá cảnh, cá trông'],
  ['loachesonline-articles-water-movement-in-the-loach-aquarium', ['Cập nhật lần cuối ngày 26/07/2008, lúc 06:44.', 'Bài Oxygen In The Aquarium đã giải thích lý do sinh lý', 'Bài ra đời vì trên Loach Forum cứ lặp đi lặp lại những câu hỏi về'], 'Những loài cá này cần nhiều oxy hòa tan.'],
  ['sprucepets-common-fish-names-beginning-with-s-1378555', ['cá sống dễ chịu hơn hẳn khi có ít nhất khoảng 7,5 lít nước'], 'cá sống dễ chịu hơn hẳn khi có ít nhất khoảng 8 lít nước'],
  ['youtube--kWRT3X_uPE', ['Bản rẻ nhất chỉ tốn khoảng 7 đô một đèn.', 'Bản rẻ nhất tốn khoảng 7 đô cho mỗi đèn, chưa tính sơn.', 'chậu nhựa khoảng 3 đô, bộ dây đui khoảng 3 đô, bóng CFL nhỏ khoảng 1'], 'Cách làm này dùng cho bể cỡ nào cũng được, chỉ cần đổi cỡ chao.'],
  ['youtube-1weSZQGGs2k', ['Cây bắt đầu sống thủy canh, sau đó rễ mới xuống tới lớp phân nền dưới'], 'Lúc đầu cây hút dinh dưỡng trong nước, về sau rễ mới mọc xuống tới lớp phân nền dưới đáy.'],
  ['youtube-2SNoSUs_m-I', ['Tổng chi phí khoảng 1 USD, làm mất vài phút, không cần hàn.', 'Một phao điện loại nhỏ, giá khoảng 1 USD.', 'Phao điện có giá khoảng 1 USD'], 'Tốn rất ít tiền, làm mất vài phút, không cần hàn.'],
  ['youtube-4rLFh3Q_FEA', ['Dây nối thường có các cỡ khoảng 2,5 cm, 7,5 cm và có thể có loại 12,5', 'Mẫu đèn này dùng bốn màu, mỗi màu 10 bóng, tổng cộng 40 bóng', 'dù cá trong phòng nuôi lại có vẻ rất thích màu này'], 'Xanh dương đậm (royal blue):'],
  ['youtube-60mDGZRh4NE', ['giá khoảng 2 USD một viên, tổng cộng chừng 48–50 USD', 'mỗi viên chừng 2 USD, tổng cộng khoảng 48–50 USD', 'Phòng này chỉ dành riêng cho bể, nên chuyện chiếm chỗ không thành vấn'], 'Chân bể cần 24 viên.'],
  ['youtube-6MVlcgTchtE', ['Lượng cây nhiều thì khoảng cách giữa các lần thay nước giãn ra đáng'], 'Trồng nhiều cây thì lâu hơn mới phải thay nước, mà bể lại không có tiếng ồn của lọc.'],
  ['youtube-91QJpa6IAbU', ['Bể ở đây cỡ 100 x 40 x 50 cm', 'Bắt hết tép (ở đây là tép cherry)', 'Lũa dùng ở đây là lũa Ancient Juniper'], 'Với bể cỡ 100 x 40 x 50 cm, việc dọn bể và dựng lại phần đá lũa làm xong được trong một ngày.'],
  ['youtube-9zhkRJllCNg', ['Bể mẫu là một bể Exo Terra kích thước 30 x 30 x 45 cm.', 'Ở bể mẫu, phần lớn phông nền ướt tốt nhưng phía bên phải còn hơi'], 'Ngoài bể và đèn, bạn cần:'],
  ['youtube-A-FCn_K1X5g', ['Dán rêu bằng keo lên đá và cành để lấp khe.', 'Với một con rùa con thì bể thấp như vậy vẫn đủ rộng.'], 'Bể thấp vẫn đủ rộng cho một con rùa con.'],
  ['youtube-GAac09m7CVA', ['Nếu bể chỉ định giữ một hai năm, có thể dùng ít foam nở, silicone và'], 'Chúng dính chặt, nên sau này khó tháo ra để dùng lại đá và kính.'],
  ['youtube-K2U29-mR8a0', ['Loại này giá rẻ, khoảng 7,5 USD', 'Toàn bộ phần đèn tốn khoảng 30 USD.', '(tương đương 2 W mỗi 3,8 lít)'], 'Bể làm bằng mica dày khoảng 19 mm.'],
  ['youtube-OBvaJ0FgHPI', ['Tránh loại lũa giống lũa chìm còn mới.', 'Thả 5–10 con tép Amano là dọn được tảo silic và rêu tóc.'], 'Tránh dùng lũa còn mới.'],
  ['youtube-SAO9fY_5ATA', ['Khe hở nên rộng chừng 2,5–5 cm và phải chạy đều trên cả bốn vách.', 'mũi phay ăn xuống khoảng 3,8 cm tính từ mép tấm', 'Khoét khe hở rộng khoảng 2,5–5 cm chạy quanh cả bốn vách'], 'Khe hở nên rộng chừng 3–5 cm và'],
  ['youtube-XX61L_oweGg', ['Trong mẫu này, mặt ván cách sàn khoảng 203 cm.', '46 cm'], 'Khi có cả dãy bể đặt dọc theo tường, một cách'],
  ['youtube-XtekO7RRRcA', ['Tùy mỗi lần cài chạy bao lâu một lượt, việc còn lại chỉ là đổ đầy xô'], 'Việc còn lại chỉ là đổ đầy xô nước mới khi nó cạn.'],
  ['youtube-YCRZbn1Wbrg', ['Tránh loại không mùi (unscented) hoặc loại chống bắn (low splash)'], 'Tránh loại pha thêm hóa chất khác, vì chúng yếu hơn nhiều.'],
  ['youtube-cJLZq603RAY', ['nên dùng bể từ khoảng 115 lít trở lên', 'Bể khoảng 110–150 lít là lựa chọn tốt nếu bạn có điều kiện.'], 'bể khoảng 80 lít vẫn có thể nuôi được'],
  ['youtube-eskNUAK22GY', ['ghi trên hộp là dùng cho bể tới 227 lít', 'mua giảm giá được 20 USD', 'Toàn bộ thiết bị ở đây đều tự bỏ tiền mua. Lý do là sau hơn 10 năm'], 'Dưới đây là từng món thiết bị cho một bể cube khoảng 120 lít:'],
  ['youtube-fc2vp6Hvo2I', ['dùng làm khay đỡ nước ở dưới'], 'dùng làm khay đỡ, đặt ở phía dưới'],
  ['youtube-hTqxIrD_Vho', ['Lót một tấm lót tự cân bằng (self-leveling mat) vào khay để kính'], 'Lót một tấm lót bể (self-leveling mat) vào khay'],
  ['youtube-m72wqXnyMsM', ['lấy một sợi đồ thủ công dài cuộn lại luồn qua chà'], 'thì lấy một sợi kẽm nhung dài (loại làm đồ thủ công), cuộn lại rồi luồn qua ống mà chà.'],
  ['youtube-o9X1DEWskHE', ['Máy dùng ở đây có công suất 300 lít/giờ.', 'Lần chạy thử đầu thì lọc vẫn chạy tốt nhưng hơi rỉ nước ở chỗ đầu', 'Bể cube 10 lít này dự định chạy không CO2.'], 'có thể bỏ qua, bể trong bài dự định chạy không CO2.'],
  ['youtube-oysXCn_kNCQ', ['Có thể mua bộ tưới nhỏ giọt giá rẻ, khoảng 15–20 USD', 'Nên dùng loại 20–25 psi (khoảng 1,4–1,7 bar)', 'nếu nhà bạn phải tốn tiền đun nước nóng, chẳng hạn đun bằng dầu'], 'Nên dùng loại khoảng 1,4–1,7 bar (trên nhãn có thể ghi 20–25 psi).'],
  ['youtube-swFoi1J7YTk', ['Bể trong ví dụ có thể tích khoảng 1.400 lít.', 'dài khoảng 183 cm, cao khoảng 61 cm', 'mua lại một bể kính cũ khoảng 490 lít'], 'Một cách tiết kiệm là mua lại một bể kính cũ cỡ lớn, tháo ra và lấy tấm kính còn đẹp nhất.'],
  ['youtube-z3PJqCTO8uQ', ['Giá dưới đây tính bằng đô Canada, làm tròn đến 5 đô.', 'giá trung bình đã khoảng 5.000 đô, chưa tính thuế và vận chuyển', 'Cả hệ thống tự làm tốn khoảng 3.000 đô Canada'], 'Bể dài 240 cm, cao 64 cm, rộng 90 cm, chứa khoảng 1.400 lít nước.'],
  ['youtube-zHy4CtmnzeA', ['Tổng chiều dài chừng 1,8 m', 'tấm gỗ có khoan lỗ 3,8 cm', 'Một chai khoảng 75 lít, hai chai tới khoảng 150–190 lít'], 'Tổng chiều dài chừng 2 m, tùy'],
]
test.each(RECORDED)('recorded faults: %s no longer has the lines the engine marked', async (id, gone, kept) => {
  const t = JSON.parse(await readFile(fileURLToPath(new URL(`../../../content/guides/${id}/vi.json`, import.meta.url)), 'utf8')) as Translation
  expect(t.bodyFixed).toBe(true)
  const text = [t.body, ...t.summary ?? [], ...t.faq?.map(f => f.a) ?? []].join('\n')
  for (const line of gone) expect(text).not.toContain(line)
  expect(text).toContain(kept)
})
test('recorded faults: questions mended by hand carry their mark, and the warning on Cyclops stands after its list', async () => {
  const read = async (id: string) => JSON.parse(await readFile(fileURLToPath(new URL(`../../../content/guides/${id}/vi.json`, import.meta.url)), 'utf8')) as Translation
  for (const id of ['youtube-2SNoSUs_m-I', 'youtube-60mDGZRh4NE', 'youtube-YCRZbn1Wbrg', 'youtube-cJLZq603RAY', 'youtube-eskNUAK22GY', 'youtube-o9X1DEWskHE']) expect((await read(id)).faqFixed, id).toBe(true)
  expect((await read('aquariumbreeder-cyclops-profile-and-culture-guide')).body).toContain('</ul><p><strong>Cảnh báo.</strong> Cyclops là loài săn mồi.')
})

// Lines on open guides that told the reader something other than the guide's own film, as the check of each guide against its film
// noted (a fitting of 1.5 cm on a phi 21 pipe, glass of 180 x 190 cm for 183 x 185), or that couldn't be right by the page's own
// rule, mended by hand on 19 Dec 2026 with the other faults recorded on the same guides. Each row: what is gone, what it says now.
const FILM_SAYS: [id: string, gone: string[], kept: string][] = [
  ['youtube-UZytENJZtJw', ['phi phi 34', 'phi 27, 2,5 cm và 4 cm', 'USD', 'Theo thử nghiệm của người làm'], 'Ví dụ dưới đây dùng ống tràn phi 34:'],
  ['youtube-lYyEHHmeZY0', ['Khoan một vòng lỗ ở đầu vừa cắt', 'và miệng chai nhô hơi cao hơn', 'USD'], 'Khoan một vòng lỗ quanh thành chai, cách mép vừa cắt khoảng 2,5 cm. Nước sẽ ra ở các lỗ này.'],
  ['youtube-AqBogTwt6c4', ['244 cm khối', 'nặng hơn 1 kg một chút', 'đẩy nước về bể 700', 'mỗi inch khối', 'còn thiếu khoảng 60 lít', 'hoặc 6 lít vật liệu lọc tràn', 'Về lý thuyết thì gần như đủ'], 'Oscar trưởng thành thường nặng khoảng 1 kg, có con có thể tới khoảng 2,3 kg.'],
  ['youtube-CfZUX2nFQoA', ['Nắp bịt 1,5 cm', 'Co 90 độ 1,5 cm', 'USD'], '<strong>Nắp bịt phi 21</strong>.'],
  ['youtube-UVWqq73mW_4', ['Silicone loại dùng cho cửa kính', 'tới ngang chân khớp nối ở nắp trên', 'ống phi 10 cm', 'USD', '190–280 lít'], 'Loại có chất chống nấm mốc có thể hại cá.'],
  ['youtube-J84ZNH5jfRw', ['CPVC phi 21', 'to cỡ phi 21', 'CPVC cỡ nhỏ', 'Cùng ghi 1,27 cm', 'USD', 'bài này chưa thử', 'Vật liệu và chi phí', 'đều khá rẻ', 'inch'], 'Ống PVC phi 21 vẫn dùng được nếu bạn thấy tiện, chỉ là khung sẽ to hơn.'],
  ['youtube-NwZwN9LvxLc', ['mở tủ dưới chừng một lần', 'để xem lọc và thiết bị có chạy', 'Nắp tự đóng thường', 'USD'], 'Nắp tự làm ở nhà thường bị lỏng, đóng không khít.'],
  ['youtube-o8olS_u-y3o', ['180 x 190 cm', 'gỗ 2x2', 'USD', 'Nhìn giá một hộp', 'đã xây từ trước'], 'Kính có kích thước 183 x 185 cm thì đáy phải cắt rộng thêm 3,8 cm mỗi cạnh, tức khoảng 190 x 193 cm.'],
  ['youtube-rXQS95MHmTk', ['Cá ăn tôm rất nhạy', 'dễ mua, rẻ, khoảng 25% đạm', 'Công thức dưới đây đã nuôi'], 'Cá rất chịu ăn tôm.'],
  ['youtube-JXMp5tbsgkk', ['dồn xuống khoảng 15 lít', 'rơi lả tả', 'dễ chịu nhất'], 'Ví dụ bể 400 lít cao khoảng 60 cm thì sẽ dồn xuống khoảng 17 lít.'],
  ['youtube-CfcC7FQV-vM', ['nằm ngang với mặt tủ'], 'mặt kính phẳng với mặt tủ.'],
  ['youtube-8SwotDmf5eM', ['chỗ đó trồng toàn cỏ cọc'], 'Bình này không dùng loại cây lá hơi to mà dùng cỏ cọc.'],
  ['youtube-qjVZkXOHBto', ['vẫn dùng lọc thùng hoặc lọc treo'], 'vẫn dùng lọc thùng hoặc lọc vách.'],
]
test.each(FILM_SAYS)('the film: %s no longer says something else', async (id, gone, kept) => {
  const t = JSON.parse(await readFile(fileURLToPath(new URL(`../../../content/guides/${id}/vi.json`, import.meta.url)), 'utf8')) as Translation
  expect(t.bodyFixed).toBe(true)
  const text = [t.body, ...t.summary ?? [], ...t.faq?.map(f => f.a) ?? []].join('\n')
  for (const line of gone) expect(text).not.toContain(line)
  expect(text).toContain(kept)
})
test('the film: the divider guide sizes its elbows by the CPVC pipe, not the PVC one it names beside it', async () => {
  const t = JSON.parse(await readFile(fileURLToPath(new URL('../../../content/guides/youtube-J84ZNH5jfRw/vi.json', import.meta.url)), 'utf8')) as Translation
  for (const x of ['CPVC cùng cỡ ghi với ống PVC phi 21', 'bốn co góc vừa với ống CPVC đó', '<td>Co nối góc vuông (cút L), vừa với ống CPVC</td>']) expect(t.body).toContain(x)
})
test('the film: questions mended by hand carry their mark', async () => {
  for (const id of ['youtube-AqBogTwt6c4', 'youtube-CfZUX2nFQoA', 'youtube-UVWqq73mW_4', 'youtube-lYyEHHmeZY0', 'youtube-rXQS95MHmTk'])
    expect((JSON.parse(await readFile(fileURLToPath(new URL(`../../../content/guides/${id}/vi.json`, import.meta.url)), 'utf8')) as Translation).faqFixed, id).toBe(true)
})

// Figures that can't be right on open guides, as the engine's second reader recorded them: litres that don't fit the tank's sides, a
// part cut to a size its own rule rules out, a pipe's size read off the wrong name, a flow that runs both ways (19 Dec 2026). The
// figure is the guide's own other one or our table's, or it came out. Each guide is kept (`bodyFixed`), so its other recorded
// faults went with it. Each row: what is gone, and what the guide says now.
const FIGURES: [id: string, gone: string[], kept: string][] = [
  ['2hraquarist-blogs-algae-control-prevent-algae-growth', ['nên chiếu tối thiểu 5-6 giờ', '(mũi tên', 'trong ảnh', 'lúc chụp', 'Bể Iwagumi phía trên', 'Cây lấy nitơ và phốt phát', 'chỉ sạch tảo khi được chăm rất kỹ', 'phủ kín cây, chạy 200', 'trông gọn gàng, sạch sẽ'], 'Bể mới muốn hạn chế kích tảo thì chỉ nên chiếu 5-6 giờ.'],
  ['loachesonline-articles-fishes-of-the-genus-botia-in-the-indian-region-part-2', ['B. dario có 6 đôi râu', 'B. dario có mắt nhỏ hơn', 'nhưng có lẽ là cá trưởng thành', 'nằm gọn trong khoảng', 'lần trong chiều dài mõm ở'], 'Ông nói B. dario có 6 râu, còn C. geto có 8.'],
  ['loachesonline-articles-sewellia-lineolata-natural-habitat-and-how-they-get-to-our-aquariums', ['với các cỡ từ 4 đến 10', 'Cà Mau', 'Vẫn con cá đó, đặt cạnh một bao thuốc lá'], '110 loại cá khác, mỗi loại có từ 4 đến 10 cỡ.'],
  ['sprucepets-gourami-species-1381077', ['Kích thước trưởng thành: 40 cm', 'Nhiệt độ: 18 – 24 °C'], '<li>Kích thước trưởng thành: 30 cm</li>'],
  ['youtube-1F7-mRplxeo', ['phi 114 (khoảng phi 114)', 'Một nắp bịt 10 cm thường', '25 USD'], 'Một nắp bịt thường phi 114 cho đầu còn lại.'],
  ['youtube-2beOiIgBvUM', ['2.000 lít, tức hơn 2.000 lít', 'vài trăm gallon', 'tầng trệt', 'gần như mọi tải trọng'], 'Bể chứa được khoảng 2.000 lít nước.'],
  ['youtube-7DFk4bnIxEg', ['hai ống tràn cỡ phi 42.', 'miền đông Canada', 'theo hình mẫu', '<td>2,5 cm</td>'], '<td>phi 27</td>'],
  ['youtube-7nEatEnYWH8', ['khoảng 400 lít', 'một bể 400 lít', 'cao khoảng 51 cm', 'gần như không thể vỡ'], 'bể mica khoảng 380 lít'],
  ['youtube-8j3tBq_SQs0', ['cao 122 cm', 'len thép', '100 USD'], 'Cắt tấm hậu dài khoảng 190 cm, cao khoảng 120 cm.'],
  ['youtube-FQzWS0GwGvM', ['hai bể 100 lít', 'Hai bể 100 lít', 'đô la'], 'Ví dụ hai bể tổng cộng 190 lít thì cần bơm khoảng 760 đến 1.135 lít/giờ.'],
  ['youtube-Hup_8APVIhs', ['nước rất cứng', 'cá trong nghề', 'cho cá nuôi chung, kết hợp'], 'Ai đo GH thì mức 8–12 là hợp. Ở mức này'],
  ['youtube-JpAXeFEVws8', ['tầng 1', 'ứng toàn bộ nước cũ', 'Hứng hết nước cũ'], 'Sàn căn hộ cũng có thể không chịu nổi sức nặng của bể 150 cm.'],
  ['youtube-NJ0a2eaOg5E', ['25–30 cm'], 'lớp xốp dày chừng 2,5 cm.'],
  ['youtube-NsTJkrUrc_U', ['có thể đến 400 lít', 'ASTM', '38 mm'], 'Ống chính có van để chỉnh dòng.'],
  ['youtube-OF1q4cex-fI', ['uniseal 5 cm', '121 lít', 'USD', '19.000', '170 lít'], 'dùng uniseal cho ống phi 60 trong lỗ khoan 7,5 cm'],
  ['youtube-YVlI7fGRKOw', ['uốn thành móc để thả về bể', 'Bơm đẩy nước vào đỉnh lọc', 'giảm từ 3/4 xuống', 'không đáng lo'], '<li>Nước từ bể vào ở đỉnh lọc.</li>'],
  ['youtube-_jOnulN5myE', ['87,5 cm', '25 USD', 'bắt buộc phải chấp nhận'], 'trừ đi độ dày của hai thanh dài, khoảng 3,8 cm.'],
  ['youtube-aGrKKWNFl2k', ['40 lít', 'cỏ thìa', 'Hà Lan'], 'kích thước 30 x 30 x 30 cm.'],
  ['youtube-awbC9AkUd6A', ['một viên cho mỗi 10 cm', 'thỉnh thoảng thay nước', 'Cắt kính lần đầu hóa ra dễ hơn tưởng'], 'Liều dùng in trên bao bì viên phân nhét nền.'],
  ['youtube-heAjxXHmrF8', ['bulkhead 4 cm', 'Đổi ống phi 34 sang ống thẳng', 'quay ra ngoài'], 'Thay ống Durso bằng ống thẳng phi 34 thì tổng lên khoảng 9.500 lít/giờ'],
  ['youtube-iMdL-mkSSJY', ['khoảng 60 cm', 'cùng họ cá lưỡi xương'], 'Cá flagtail prochilodus lớn tới khoảng 30–35 cm.'],
  ['youtube-jN4Y9AYuwcQ', ['(bể 120 x 90 cm)', 'ví dụ bể 120 cm thì làm khung', 'Bể dài từ 1,8 m trở lên cần thêm cột', 'cho bể 120 cm, khoảng 570', 'cứ yên tâm dùng gỗ 2x4'], 'đóng cho bể dài 122 cm, rộng 91 cm.'],
  ['youtube-kiDrZPqHKTs', ['nửa gam', 'phần trên của chai', 'phần đầu chai'], 'Cắt bỏ khoảng 30% chai, giữ lại đầu sẽ gắn vào bơm.'],
  ['youtube-nF0uT_39Ots', ['163 cm', 'cách tính dung tích thật', '114 x 66 cm'], 'Bể gỗ ép trong bài khoảng 1.100 lít, làm để nuôi 7 con cá oscar.'],
  ['youtube-nvA3c_8w77I', ['độ dày ván', 'USD', 'gần như không phải lo'], 'Bản lề và tay nắm cho một cánh cửa đã ngang tiền cả bộ khung.'],
  ['youtube-rho_cQXD7yA', ['68 lít', '144 lít', 'Pha sẵn đủ keo'], 'Bể cỡ 40 x 40 x 40 cm hay 40 x 40 x 80 cm dùng tấm dày 10 mm là đủ.'],
  ['youtube-tCBEjxXYv6o', ['hai ống xả phi 60'], 'Ví dụ với hai ống xả đường kính 5 cm: chiều dài là 3 × 2 × 5 cm'],
  ['youtube-wPMn0xXjZF4', ['rộng và cao 91 cm'], 'Một bể khoảng 1.420 lít, dài 244 cm, tự nó nặng khoảng 180 kg.'],
]
test.each(FIGURES)('wrong figures: %s no longer has the figure the engine marked', async (id, gone, kept) => {
  const t = JSON.parse(await readFile(fileURLToPath(new URL(`../../../content/guides/${id}/vi.json`, import.meta.url)), 'utf8')) as Translation
  expect(t.bodyFixed).toBe(true)
  const text = [t.body, ...t.summary ?? [], ...t.faq?.map(f => f.a) ?? []].join('\n')
  for (const line of gone) expect(text).not.toContain(line)
  expect(text).toContain(kept)
})
test('wrong figures: questions mended by hand carry their mark', async () => {
  for (const id of ['youtube-1F7-mRplxeo', 'youtube-2beOiIgBvUM', 'youtube-7DFk4bnIxEg', 'youtube-8j3tBq_SQs0', 'youtube-FQzWS0GwGvM', 'youtube-NsTJkrUrc_U', 'youtube-OF1q4cex-fI', 'youtube-YVlI7fGRKOw', 'youtube-aGrKKWNFl2k', 'youtube-awbC9AkUd6A', 'youtube-kiDrZPqHKTs', 'youtube-nvA3c_8w77I'])
    expect((JSON.parse(await readFile(fileURLToPath(new URL(`../../../content/guides/${id}/vi.json`, import.meta.url)), 'utf8')) as Translation).faqFixed, id).toBe(true)
})

// More lines on open guides that told the reader something other than the guide's own film (the big stones before the small ones, a
// price called high that the film calls low, a glass tank whose base and front differ by a centimetre), mended by hand on 19 Dec 2026
// with the other faults recorded on the same guides. Each row: what is gone, what it says now.
const FILM_SAYS_MORE: [id: string, gone: string[], kept: string][] = [
  ['youtube-HSKIT2OLOYQ', ['90 x 70 x 30', 'đáy dài khoảng 90 cm', '197 lít', 'USD', 'tì sát vào thanh gỗ', 'chừa đầu thò ra', 'Đừng đợi dán xong hết', 'Bể mẫu'], 'Ở bể trong bài, đáy dài khoảng 91 cm thì tấm trước và tấm sau cũng dài khoảng 91 cm.'],
  ['youtube-AQOs5D7B-CM', ['Cá không tự dừng lớn', 'hút luôn thức ăn', 'Mài giũa kỹ năng', 'một bể nuôi chung cá peacock bass'], 'cá ngừng lớn là vì bị còi: nội tạng vẫn lớn tiếp, cá đau đớn và chết sớm.'],
  ['youtube-AnakIetIR0U', ['toàn bộ cây buộc bằng cước', 'không đồng ý với cách này', 'khó ôm sát vào lũa', 'Nút đơn dễ tuột', 'Cả ba đều dùng được', 'khó nhất là làm sao'], 'Trừ cây ráy vàng gắn bằng keo, các cây trong bài đều buộc bằng cước câu màu xanh lá.'],
  ['youtube-BV0J8fUMceU', ['cứ để bể tự chạy, chỉ cần chà rêu', 'do đèn sáng so với', 'một con cá bảy màu tự nuôi', 'thay mỗi tuần một lần là đủ', 'nếu bể có màng'], 'Bể nhiều chất hữu cơ thì dù vừa thay nước vẫn còn thấy một ít váng.'],
  ['youtube-TF2YmaJ8PAQ', ['ba ngày', 'ba bốn ngày', 'sáng thứ Năm', 'Kiểm tra lại thông số nước', 'Đừng nhờ người trông'], 'Đi vắng khoảng bốn ngày thì có thể chỉ cho cá ăn một lần'],
  ['youtube-XaHIqAHi4MU', ['rêu tóc lên vào tuần thứ hai là do', 'quá dày', 'Hai thứ cần chỉnh', 'Một cách tự nhiên và hiệu quả', 'thay nước quá thường xuyên', 'Không thay nước đều', 'chưa ăn được bao nhiêu', 'nên ăn ít', 'chưa có rễ nên', 'bể mới set này'], 'Ở bể trong bài, rêu tóc lên vào tuần thứ hai còn có thể do đèn bật quá lâu.'],
  ['youtube-IJxYhZygwKc', ['Hai loại này đã đến lúc cân nhắc tỉa', '6 euro', 'tảo silic', 'thả tạm một con otocinclus.', 'Một thứ tự trồng hợp lý'], 'HC cần tỉa rồi nhưng có thể đợi thêm một tuần, còn cỏ tóc có lẽ cũng nên tỉa.'],
  ['youtube-Jf2NkrQm6pg', ['vì dùng chung đồ', 'clo hoặc thuốc tẩy', 'Sterilite', 'molly bụng tròn', 'bơi chống dòng mạnh không nổi'], 'Có thể dùng thuốc tẩy: pha dung dịch khoảng 10% và ngâm mọi thứ trong 10 phút.'],
  ['youtube-M8-oNwl3X4k', ['Nghe thì hơi đắt', 'USD', 'Amazon giá', 'Miracle-Gro', 'chủ yếu là sở thích', 'không hối tiếc'], 'Một cuộn phim mờ dài 2 m không đắt mà dùng được lâu: cuộn trong bài đã dán cho 3 bể mà vẫn còn dư nhiều.'],
  ['youtube-R4CcI2Uemnk', ['ngưu mao chiên', 'tép bạc', 'tới khoảng giữa bể', 'nổi bật hơn hẳn', 'trước khi thả cá. Ngày hôm sau nước hơi đục'], 'Thêm cỏ Glossostigma.'],
  ['youtube-eSOzDN6wfk8', ['sẽ nhiều gấp đôi', 'là lúc thả tép Amano', 'tảo silic', 'chưa phải dấu hiệu bể hỏng'], 'Một cách là thả tép Amano khi bể đã chạy vài tuần.'],
  ['youtube-iS8fJvjUa1Q', ['hơn sump cũ khoảng 15 lít', 'Bảo trì sump hằng ngày', 'nền manzanita', 'bể chỉ trống', 'khoảng 50%', 'không phải ai cũng làm', 'Bể đầu tiên có ít vật liệu', 'đủ chỗ cho khay'], 'Ở dàn bể trong bài, cặn đen là do lũa manzanita.'],
  ['youtube-j794dsqnNJI', ['phân nền, đá lớn, đá nhỏ', 'Đặt đá lớn trước', 'thì phải bỏ đó hai tuần', 'dễ làm phần trên bị chật', 'hai khúc chẻ ra được bốn nửa', 'jelly bean', 'Bộ này đủ cho'], '<li>Cho đá nhỏ vào trước.</li><li>Tiếp theo đặt đá lớn.'],
]
test.each(FILM_SAYS_MORE)('the film, more: %s no longer says something else', async (id, gone, kept) => {
  const t = JSON.parse(await readFile(fileURLToPath(new URL(`../../../content/guides/${id}/vi.json`, import.meta.url)), 'utf8')) as Translation
  expect(t.bodyFixed).toBe(true)
  if (id !== 'youtube-j794dsqnNJI') expect(t.faqFixed).toBe(true)
  const text = [t.body, ...t.summary ?? [], ...t.faq?.flatMap(f => [f.q, f.a]) ?? []].join('\n')
  for (const line of gone) expect(text).not.toContain(line)
  expect(text).toContain(kept)
})
test('the film, more: a photo keeps its section under the new heading, and a caption names the plant rightly', async () => {
  const figures = async (id: string) => JSON.stringify((JSON.parse(await readFile(fileURLToPath(new URL(`../../../content/guides/${id}/entity.json`, import.meta.url)), 'utf8')) as { video: { figures: unknown[] } }).video.figures)
  expect(await figures('youtube-iS8fJvjUa1Q')).toContain('Bảo trì sump định kỳ')
  expect(await figures('youtube-iS8fJvjUa1Q')).not.toContain('hằng ngày')
  expect(await figures('youtube-R4CcI2Uemnk')).toContain('Một cụm cỏ tóc tiên lùn nhỏ có rễ')
  expect(await figures('youtube-R4CcI2Uemnk')).not.toContain('tép bạc')
  expect(await figures('youtube-XaHIqAHi4MU')).toContain('Vì sao bể trong bài lên rêu tóc')
})
// "30 x 30 x 30 cm (khoảng 40 lít)": a tank holds its length by its width by its height. The check lets a quarter over pass.
test('an open guide gives no tank a quarter more litres than its sides hold', async () => {
  const dir = fileURLToPath(new URL('../../../content/guides/', import.meta.url)), n = (s: string) => Number(s.replaceAll('.', '').replace(',', '.')), wrong: string[] = []
  let read = 0
  for (const id of await readdir(dir)) {
    if (!existsSync(join(dir, id, 'vi.json'))) continue
    const t = JSON.parse(await readFile(join(dir, id, 'vi.json'), 'utf8')) as Translation
    if (t.held) continue
    const text = [t.body, ...t.summary ?? [], ...t.faq?.map(f => f.a) ?? []].join('\n').replace(/<[^>]+>/g, ' ')
    for (const [said, l, w, h, litres] of text.matchAll(/(\d+(?:,\d+)?) ?[x×] ?(\d+(?:,\d+)?) ?[x×] ?(\d+(?:,\d+)?) ?cm[\s,(]*(?:(?:chứa|tức|tổng thể tích|khoảng|gần) ?)*(\d[\d.,]*) lít(?!\/)/g)) {
      read++
      if (n(litres!) > n(l!) * n(w!) * n(h!) / 1000 * 1.25) wrong.push(`${id}: ${said}`)
    }
  }
  expect(read).toBeGreaterThan(5)
  expect(wrong).toEqual([])
})

test('second reader: an answer mended by hand carries its mark, and a photo its section\'s new heading', async () => {
  const read = async <T>(file: string) => JSON.parse(await readFile(fileURLToPath(new URL(`../../../content/guides/${file}`, import.meta.url)), 'utf8')) as T
  for (const id of ['youtube-HwD_FoRC2Ig', 'youtube-KhxHJd5O7_4', 'youtube-qJAUu-YLvjQ', 'youtube-swFoi1J7YTk', 'youtube-zHy4CtmnzeA']) expect((await read<Translation>(`${id}/vi.json`)).faqFixed, id).toBe(true)
  const airlift = await read<GuideEntity>('youtube-qJAUu-YLvjQ/entity.json'), lift = await read<Translation>('youtube-qJAUu-YLvjQ/vi.json')
  for (const f of airlift.video?.figures ?? []) expect(lift.body).toContain(`<h3>${f.heading}</h3>`)
  const cycling = await read<GuideEntity>('seriouslyfish-articles-cycling-an-aquarium/entity.json'), cycle = await read<Translation>('seriouslyfish-articles-cycling-an-aquarium/vi.json')
  expect(cycling.photos.some(p => p.section)).toBe(true)
  for (const p of cycling.photos) if (p.section) expect(cycle.body).toContain(`<h3>${p.section.vi}</h3>`)
})
// The soda lifts KH by less than the "2–3 dKH" its source says (5 g in 100 litres is under 2), and the tank that must never go
// under 2 dKH isn't the Caridina or discus tank that the guide's own table keeps there.
test.each([
  ['vi', /nâng KH thêm khoảng/, /Cho xong thì đo lại KH/, 'Ngoại lệ là tép Caridina và cá dĩa'],
  ['id', /menaikkan KH sekitar/, /ukur lagi KH-nya/, 'Pengecualiannya udang Caridina dan discus'],
  ['th', /เพิ่ม KH ได้ราว/, /วัด KH ซ้ำ/, 'ยกเว้นกุ้ง Caridina และปลาปอมปาดัวร์'],
] as const)('the pH, GH and KH guide in %s promises no rise for its soda, and lets a soft-water tank be', async (lang, rise, again, except) => {
  const t = JSON.parse(await readFile(fileURLToPath(new URL(`../../../content/guides/aquatome-ph-gh-kh-trong-be-ca-la-gi-do-va-chinh-the-nao/${lang}.json`, import.meta.url)), 'utf8')) as Translation
  expect(t).toMatchObject({ bodyFixed: true, faqFixed: true })
  for (const text of [t.body, JSON.stringify(t.faq)]) {
    expect(text).not.toMatch(rise)
    expect(text).toMatch(again)
  }
  expect(t.body).toContain(except)
})
// Its Malay copy is still to be written, from the facts saved for it.
test('the pH, GH and KH guide\'s saved facts promise no rise either, and let a soft-water tank be', async () => {
  const facts = await readFile(fileURLToPath(new URL('../../../engine-state/topics/aquatome-ph-gh-kh-trong-be-ca-la-gi-do-va-chinh-the-nao.json', import.meta.url)), 'utf8')
  expect(facts).not.toMatch(/raises KH by/)
  expect(facts).toContain('Outside discus tanks and Caridina tanks on active substrate, do not let KH fall to 2 dKH or below')
})

// 21 Dec 2026 (the chief of staff, after 09:35, 11:20 and 12:40): the lines the merged rule owes where a tank's drain lowers its
// running sump (the sump's pump, and a heater that sits in it), where a small pump empties a sump and must not run dry, and where a
// later step drains again; two arowana guides whose heater is for winter say so. Fresh readers wrote each line from the rule and
// the guide alone; where they split on one of the rule's seven doubts, the line went in (test/fixtures/sump-lines-vi-1221.json).
test('Vietnamese guides on sumps, a substrate change and arowana carry the water lines the merged rule owes them', () => {
  handFixesHold('sump-lines-vi-1221.json', '', 'vi')
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/sump-lines-vi-1221.json', import.meta.url)), 'utf8')) as Record<string, unknown[]>
  expect(Object.keys(fixture)).toHaveLength(15)
  expect(Object.values(fixture).flat()).toHaveLength(26)
})

// 21 Dec 2026 (the chief of staff, after 14:03): four lines for a hand on a device in guides the sump draft read: a sump's
// equipment taken apart, a skimmer's cup taken off, a filter and a lamp put back long after the filter came out (and no step took
// the lamp away), and coral sand put into a filter in a keepers' table. That table is advice passed on, by a blind read of its words, so its line stands before the table's lead-in and
// never in the cell, which keeps the words batch 8 pins (test/fixtures/hand-lines-vi-1221.json).
test('four Vietnamese guides say to unplug a device before a hand takes it apart, puts it back or fills it', () => {
  handFixesHold('hand-lines-vi-1221.json', '', 'vi')
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/hand-lines-vi-1221.json', import.meta.url)), 'utf8')) as Record<string, unknown[]>
  expect(Object.keys(fixture)).toHaveLength(4)
})

// The same day (the chief of staff, after 15:13): the arowana guide's Indonesian and Thai copies hold the same table and the same
// act, so each carries the same line in the same place, in its language's ruled words (test/fixtures/hand-lines-{id,th}-1221.json).
test('the arowana guide says to unplug the filter before coral sand goes into it in Indonesian and Thai too', () => {
  handFixesHold('hand-lines-id-1221.json', '', 'id')
  handFixesHold('hand-lines-th-1221.json', '', 'th')
})

// The same day (the chief of staff, after 15:58): a program sorted every guide that readers can open for a step that takes half
// of a tank's water or more, or empties it, with no unplug line of ours in that step. Fresh readers read each page in doubt
// whole against the merged rule. The first 15 Vietnamese guides they found carry the line now, before the water goes down.
// Four lines for a hand on a filter move before their act, and two lines on pages where only some tanks run a heater open on
// "bể có cắm sưởi thì" (test/fixtures/sweep-water-vi-1221.json).
test('fifteen Vietnamese guides say to unplug the heater, the pump or the filter before most of the water goes out', () => {
  handFixesHold('sweep-water-vi-1221.json', '', 'vi')
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/sweep-water-vi-1221.json', import.meta.url)), 'utf8')) as Record<string, unknown[]>
  expect(Object.keys(fixture)).toHaveLength(15)
  expect(Object.values(fixture).flat()).toHaveLength(26)
})

// The same day, the sweep's second draft: thirteen more texts that readers can open (six Vietnamese, three Indonesian, two Malay, two
// Thai). At a step that lowers the water, the unplug line was missing, stood ahead of a whole list, or left a device out. It stands in
// or right before its own step now, in fresh readers' words, and eighteen older pins follow the text they hold
// (test/fixtures/sweep-water-2-{vi,id,ms,th}-1221.json).
test.each([['vi', 6, 17], ['id', 3, 8], ['ms', 2, 4], ['th', 2, 2]] as const)('the sweep\'s second draft holds in %s: the unplug line stands in the step that lowers the water', (lang, texts, places) => {
  handFixesHold(`sweep-water-2-${lang}-1221.json`, '', lang)
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL(`./fixtures/sweep-water-2-${lang}-1221.json`, import.meta.url)), 'utf8')) as Record<string, unknown[]>
  expect(Object.keys(fixture)).toHaveLength(texts)
  expect(Object.values(fixture).flat()).toHaveLength(places)
})

// The same day, the sweep's third draft: the readers who read whole pages for the water lines also found hands at work on a running
// device with no line (media taken from another tank's filter, a canister's pipes taken off, floss or coral put in, a filter washed
// as the keeper's part). Thirteen Vietnamese guides say to unplug it now (test/fixtures/sweep-hand-vi-1221.json).
test('thirteen Vietnamese guides say to unplug a filter or a pump before a hand takes it apart, washes it or changes its media', () => {
  handFixesHold('sweep-hand-vi-1221.json', '', 'vi')
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/sweep-hand-vi-1221.json', import.meta.url)), 'utf8')) as Record<string, unknown[]>
  expect(Object.keys(fixture)).toHaveLength(13)
  expect(Object.values(fixture).flat()).toHaveLength(21)
})

// 22 Dec 2026, the sweep's fourth draft: fifteen more Vietnamese pages the whole-page readers found with a hand at work on a running
// filter, pump or lamp and no line (a canister lifted out, a home-made filter's lid opened, a sponge squeezed while the tank fills).
// Each says to unplug it now, in the readers' words, and the pages' own lines that stood away from their act move to it
// (test/fixtures/sweep-hand-2-vi-1222.json).
test('fifteen more Vietnamese guides say to unplug a filter, a pump or a lamp before a hand opens it, washes it or takes it out', () => {
  handFixesHold('sweep-hand-2-vi-1222.json', '', 'vi')
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/sweep-hand-2-vi-1222.json', import.meta.url)), 'utf8')) as Record<string, unknown[]>
  expect(Object.keys(fixture)).toHaveLength(15)
  expect(Object.values(fixture).flat()).toHaveLength(43)
})

// The same day, the lines the chief of staff's rulings of the day settle or add: a warning not to soak a whole filter where a guide
// gives the bucket way; an unplug line where a hand works on a running filter or pump the page left unnamed, and the plug-back after
// it where the page keeps that filter running in a bucket; the heater's line in one case where a page warms the water and names no
// heater; and a skimmer, a sump's pump or an open filter box joined to the line at the step that lowers the water
// (test/fixtures/sweep-rulings-{vi,id,ms,th}-1222.json).
test.each([['vi', 14, 19], ['id', 1, 1], ['ms', 1, 1], ['th', 1, 1]] as const)('the day\'s ruled lines hold in %s: the warning, the hand lines and the water lines stand where the rulings put them', (lang, texts, places) => {
  handFixesHold(`sweep-rulings-${lang}-1222.json`, '', lang)
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL(`./fixtures/sweep-rulings-${lang}-1222.json`, import.meta.url)), 'utf8')) as Record<string, unknown[]>
  expect(Object.keys(fixture)).toHaveLength(texts)
  expect(Object.values(fixture).flat()).toHaveLength(places)
})

// The same day, step 4: the doubts the whole-page readers left, each settled by a second fresh reader and, where the two split, a
// third. A filter taken out later, a filter cleaned as the keeper's part in an answer, a drum filter's floss changed by its own pump,
// a lamp chain's limit read from the lamp, and replacing a pump in the Thai pump-trouble guide now carry their lines
// (test/fixtures/sweep-doubts-{vi,th}-1222.json).
test.each([['vi', 4, 8], ['th', 1, 2]] as const)('step 4\'s settled doubts hold in %s: each line stands where its readers put it', (lang, texts, places) => {
  handFixesHold(`sweep-doubts-${lang}-1222.json`, '', lang)
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL(`./fixtures/sweep-doubts-${lang}-1222.json`, import.meta.url)), 'utf8')) as Record<string, unknown[]>
  expect(Object.keys(fixture)).toHaveLength(texts)
  expect(Object.values(fixture).flat()).toHaveLength(places)
})

// Wed 23 Dec, the hand draft of the chief of staff's morning rulings: the bucket answer's refit unplug, its own sentence after the
// plug-back and before the refit, then plugged back in once the new tank is filled, before the fish go in, with the canister by the
// page's own name on both unplugs; a skimmer whose presence the page leaves open, in brackets beside the filter at each line that
// lowers the water; a tank's own skimmer first in the drain's line (test/fixtures/hand-unplug-vi-1223.json).
test('the morning\'s hand lines hold: the refit unplug after the plug-back, the skimmer in brackets and first where the rulings put it', () => {
  handFixesHold('hand-unplug-vi-1223.json', '')
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/hand-unplug-vi-1223.json', import.meta.url)), 'utf8')) as Record<string, unknown[]>
  expect(Object.keys(fixture)).toHaveLength(3)
  expect(Object.values(fixture).flat()).toHaveLength(6)
})

// Wed 23 Dec, the hand draft's second part: 50JGkDV2v2A's planting step empties a tank whose filter runs on in a bucket. One line
// for the heater, the floor cable and both canisters stands before the page's "Trước khi trồng," sentence, and the plug-back names
// only the canister whose hoses are in the bucket; the summary and the answer unplug both canisters before the hoses come out
// (test/fixtures/hand-unplug-2-vi-1223.json).
test('the planting step\'s lines hold: every device the emptying endangers unplugged, and only the canister in the bucket plugged back', () => {
  handFixesHold('hand-unplug-2-vi-1223.json', '')
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/hand-unplug-2-vi-1223.json', import.meta.url)), 'utf8')) as Record<string, unknown[]>
  expect(Object.keys(fixture)).toHaveLength(1)
  expect(Object.values(fixture).flat()).toHaveLength(3)
})

// Wed 23 Dec, H2a: the water line in marked Vietnamese summary items and answers that themselves order the change (rule
// line 49: the body's words, its own sentence right before the order), on sixteen guides; a heater kept only in a case
// names the case (line 84; the chief of staff's 17:09 on the white spot guide), and a repeat in one item says each time
// at this level (line 81); three bodies take the same case as their summary or answer (the chief of staff's 17:18), and the
// new substrate tank's body names its level after an ammonia figure (17:28) (test/fixtures/hand-water-h2a-vi-1223.json).
test('the water lines hold in the marked summaries, answers and four bodies of sixteen Vietnamese guides', () => {
  handFixesHold('hand-water-h2a-vi-1223.json', '')
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/hand-water-h2a-vi-1223.json', import.meta.url)), 'utf8')) as Record<string, unknown[]>
  expect(Object.keys(fixture)).toHaveLength(16)
  expect(Object.values(fixture).flat()).toHaveLength(22)
})

// Wed 23 Dec, the hand draft of the skimmer at half the water on marked Vietnamese pages: a surface skimmer in the tank takes its
// line at a change of half the water or more and at a large change with no figure, plain where the tank has it and opened by
// "Bể có … thì" where the page only offers it; and the cleaning list's repeat heater unplug comes out
// (test/fixtures/hand-skimmer-vi-1223.json).
test('the skimmer\'s hand lines hold at half the water and at a large change, and the repeat heater unplug is gone', () => {
  handFixesHold('hand-skimmer-vi-1223.json', '')
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/hand-skimmer-vi-1223.json', import.meta.url)), 'utf8')) as Record<string, unknown[]>
  expect(Object.keys(fixture)).toHaveLength(6)
  expect(Object.values(fixture).flat()).toHaveLength(9)
})

// Wed 23 Dec, H1b: the surface skimmer's line at a large change on two more marked Vietnamese pages, by the chief of staff's
// 16:12 rulings: in a summary's chain and the second tank's recap just before the change, after a step's "Lau xong,", and the
// repeat of a 50% change in the same paragraph and in an answer that repeats its schedule (test/fixtures/hand-skimmer-h1b-vi-1223.json).
test('the skimmer\'s hand lines hold at a large change on the maintenance and algae guides, repeats included', () => {
  handFixesHold('hand-skimmer-h1b-vi-1223.json', '')
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/hand-skimmer-h1b-vi-1223.json', import.meta.url)), 'utf8')) as Record<string, unknown[]>
  expect(Object.keys(fixture)).toHaveLength(2)
  expect(Object.values(fixture).flat()).toHaveLength(7)
})
