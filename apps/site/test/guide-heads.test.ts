import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { beforeAll, expect, test } from 'vitest'
import { fitsCard, loadAll, stillShown, thumbOf, unmarked, type Content, type Photo } from '@aq/schema'
import { slow } from '@aq/schema/test-time'
import { guideImage, guideImages, seriesImage, titleNames, withOffCards, withVietnameseHeads } from '../src/lib/mentions'
import picks from '../src/lib/guide-heads-picks.json' with { type: 'json' }
import frames from '../src/lib/guide-frames.json' with { type: 'json' }

const CONTENT = fileURLToPath(new URL('../../../content', import.meta.url))
const LANGS = ['vi', 'id', 'th', 'ms'] as const

// Every guide of the real content in every served language, which takes a few minutes on a busy machine.
const all = {} as Record<(typeof LANGS)[number], Content>
beforeAll(async () => {
  for (const lang of LANGS) all[lang] = await loadAll({ root: CONTENT, lang, publicBuild: false })
  // As the site loads them (content.ts): each language's heads are chosen by the Vietnamese titles.
  for (const lang of LANGS) withVietnameseHeads(all[lang], all.vi)
  // And each card skips a photo the calendar keeps off cards.
  for (const lang of LANGS) withOffCards(all[lang], avoid)
}, slow(900_000))

const avoid = (JSON.parse(readFileSync(new URL('../../../content/curation.json', import.meta.url), 'utf8')) as { avoid?: Record<string, string> }).avoid ?? {}
/** A guide's own pictures, as its card reads them: its own photos and its video's stills that pass the stills' bar. */
const own = (g: Content['guides'][number]): string[] => [
  ...g.photos.filter(p => !p.generated).map(p => p.url),
  ...(g.video?.figures ?? []).flatMap(f => f.moments).filter(stillShown).map(m => m.url),
]
/** The stock photos the picture step found for a video guide's parts, which its card never shows. */
const parts = (g: Content['guides'][number]): string[] =>
  (g.video?.figures ?? []).flatMap(f => f.photo ?? []).filter(fitsCard).filter(p => !p.generated).map(p => p.url)
/** A page's photo a guide borrows: its head, or where the calendar holds that off cards, its next photo with no mark on it. */
const headOf = (photos: Photo[]): Photo | undefined => {
  const [head, ...rest] = photos
  return !head || head.generated ? undefined : Object.hasOwn(avoid, head.url) ? rest.find(p => !p.generated && unmarked(p) && !Object.hasOwn(avoid, p.url)) : head
}
/** What the Vietnamese title names, as this language's pages (a guide the Vietnamese doesn't have: its own title's). */
const named = (c: Content, g: Content['guides'][number]): Photo[] => {
  const vg = all.vi.guides.find(x => x.id === g.id)
  const pages = vg ? titleNames(all.vi, vg).map(x => [...c.species, ...c.plants, ...c.breeds].find(p => p.id === x.id && p.photos[0]?.url === x.photos[0]?.url)) : titleNames(c, g)
  return pages.flatMap(x => (x && headOf(x.photos)) ?? [])
}

// The owner's report, 15 Nov 2026: the discus guide opened on an oscar its text names in passing, as on 13 Nov a guppy guide
// on a water louse. A guide borrows only what its title names (the chief of staff, 15 Nov 2026). The ones that borrowed
// another fish before then Curation kept as picks or dropped (guide-heads-picks.json), and the drops went with the guide
// card's cover (16 Nov): no guide borrows otherwise.
test("every guide's head is its own photo, its video's, what its title names or its pick", () => {
  const left: string[] = []
  for (const lang of LANGS) for (const g of all[lang].guides) {
    const head = guideImage(all[lang], g)
    // A guide picked by hand is the next test's.
    if (!head || own(g).includes(head.url) || named(all[lang], g).includes(head) || g.id in picks || g.id in frames) continue
    left.push(`${lang} ${g.id}`)
  }
  expect(left).toEqual([])
}, slow(300_000))

// The chief of staff, 15 Nov 2026: a guide picturing the wrong animal shows no photo until its page is right, in no language.
test('a guide picked by hand shows only its own photos and its pick, the same in every language', () => {
  for (const lang of LANGS) for (const [id, pick] of Object.entries(picks as Record<string, string | null>)) {
    const g = all[lang].guides.find(x => x.id === id)
    if (!g) continue
    const head = guideImage(all[lang], g)
    // Not one the calendar keeps off cards, which no card shows (withOffCards): an engine run may bring one already held onto a
    // guide with no photo of its own, and the pick stands then.
    const mine = own(g).filter(u => !Object.hasOwn(avoid, u))
    if (mine.length) { expect(head?.url, `${lang} ${id}`).toBe(mine[0]); continue }
    if (pick === null) { expect(head, `${lang} ${id}`).toBeUndefined(); continue }
    const [kind, page] = pick.split('/')
    const x = (kind === 'species' ? all[lang].species : kind === 'plant' ? all[lang].plants : all[lang].breeds).find(p => p.id === page)
    expect(head?.url, `${lang} ${id}`).toBe(x && headOf(x.photos)?.url)
  }
})

// The owner's report, 16 Nov 2026: a coffee-table tank's series opened on an office ceiling light, a stock photo the
// picture step found for one of its parts. A video guide picked by hand opens on its own video's still, its only picture, in
// every language it is in, credited to the channel; a pick naming a still the guide doesn't have, or one the stills' bar
// doesn't show (a person in it, soft, small), fails here, not quietly on the site. The stock photo taken off its part
// (the engine's refused list, which its runs read) stays off.
// A pick on a guide whose body no person fixed is named here with its day: once the engine writes that guide again it starts
// with no stills, and its new ones wait for their own look, so the still may be gone or not shown yet. The site then shows
// the guide's usual pictures (framePicked), and that isn't a mistake in the pick. A guide not named here is held to its pick.
const PICKED: Record<string, string> = { 'youtube-MHdRdN3t0i8': '2026-12-21', 'youtube-uHt88QgoeZY': '2026-12-21' }
test("a video guide picked by hand opens on its own video's still at that second, and on nothing else, in every language", () => {
  const refused = JSON.parse(readFileSync(new URL('../../../engine-state/_photo-rejected.json', import.meta.url), 'utf8')) as Record<string, string>
  for (const [id, t] of Object.entries(frames as Record<string, number>)) {
    const langs = LANGS.filter(lang => all[lang].guides.some(x => x.id === id))
    expect(langs, id).toContain('vi')
    for (const lang of langs) {
      const g = all[lang].guides.find(x => x.id === id)!
      expect((g.video?.figures ?? []).flatMap(f => f.photo ? [f.photo.url] : []).filter(u => u in refused), `${lang} ${id}: a refused photo on a part`).toEqual([])
      const still = (g.video?.figures ?? []).flatMap(f => f.moments).find(m => m.t === t)
      if (PICKED[id] && !all.vi.guides.find(x => x.id === id)!.t.bodyFixed && g.updatedAt > PICKED[id] && !(still && stillShown(still))) continue
      expect(still, `${lang} ${id} has a still at ${t} s`).toBeDefined()
      expect(stillShown(still!), `${lang} ${id}: the still at ${t} s passes the stills' bar`).toBe(true)
      expect(guideImages(all[lang], g), `${lang} ${id}`).toEqual([expect.objectContaining({ url: still!.url, thumb: thumbOf(still!.url), licence: 'YouTube', author: g.video!.channel, source: 'youtube' })])
    }
  }
})

// The owner's report, 16 Nov 2026 (above), and the chief of staff's rule that day: a video guide's card is its first still
// that passes the stills' bar, else the fish or plant its title names, and never the stock photo the picture step found for
// one of its parts (that day's count: most show no fish and no plant). One with neither takes a card's own look.
test("a video guide's card is its first still, else what its title names, and never a part's stock photo", () => {
  for (const lang of LANGS) for (const g of all[lang].guides) {
    if (!g.video || g.id in frames) continue
    const pics = guideImages(all[lang], g).map(p => p.url), stills = own(g)
    // A still the calendar keeps off cards gives way to the next, as a borrowed head does (headOf above; the chief of staff, 21 Dec).
    const first = stills.find(u => !Object.hasOwn(avoid, u))
    if (first) expect(pics[0], `${lang} ${g.id}`).toBe(first)
    expect(pics.filter(u => parts(g).includes(u) && !stills.includes(u)), `${lang} ${g.id}`).toEqual([])
  }
})

// The chief of staff, 21 Dec 2026: pictures where a reader can take a fish for dead when they stand alone, which stay under
// their parts: words beside it say that it rests, how its kind lives or that it is being treated or taken, or as many readers
// clear it as name one. content/curation.json has each one's reason.
const STAY_OFF_CARDS = [
  'video/9_o6AAKAABU/at820-hd.webp', // rays flat on a dark floor
  'video/9QSxJymRBak/at20-hd.webp', // two rays on a glass floor
  'video/JQiui3Wmurs/at1010-hd.webp', // a pale fish low on gravel
  'video/2EvDsbrS9Dg/p2-SmlfSGVyb24uanBn.webp', // a heron at its bill, a part's stock photo
  'video/wICf_0o6ys4/at315-hd.webp', // three orange shapes in a tub, its part on treating sick fish
  'video/KYQc-uWNhEA/at220-hd.webp', // a betta under its nest
  'video/KYQc-uWNhEA/p7-NwYXduaW5nLmpwZw.webp', // two bettas spawning, a part's stock photo
  'video/9_o6AAKAABU/at900-hd.webp', // three rays on the floor
  'video/TfHU7I5OGbY/at3040-hd.webp', // two loaches along the rock
  'video/hQgZb6U3iPw/at170-hd.webp', // a pale fish on the sand by a shell
  'video/0MzfLrSqfXY/at125-hd.webp', // loaches stretched out on sand
  'aquariumcoop/04b2124c7c2253ce.webp', // a puffer lying still, an article's own photo
  'video/MHdRdN3t0i8/at810-hd.webp', // cave fish under the duckweed
].map(x => `https://media.aquatome.com/${x}`)

// The chief of staff, 21 Dec 2026: no guide's head changes without their word. The check above asks for the first still that
// isn't held off cards, so a hold on a video guide's still moves its head with nothing red there, and for a guide whose
// every still is held it compares no head at all. This one covers both: a video guide's still (or own photo) put on the
// calendar's list fails here until it is named here.
test('the pictures of video guides held off cards are the ones named here', () => {
  const named = new Set([
    'https://media.aquatome.com/video/SkR_Mbh3qzE/at310-hd.webp', // a shelf of empty bowls, which its guide says to pass over
    'https://media.aquatome.com/video/iMdL-mkSSJY/at30-hd.webp', // a butterfly fish still at the surface, as its part's words say it lies
    ...STAY_OFF_CARDS,
  ])
  const pictures = LANGS.flatMap(lang => all[lang].guides).filter(g => g.video)
    .flatMap(g => [...g.photos, ...(g.video!.figures ?? []).flatMap(f => f.moments)].map(p => p.url))
  // Only a hold nobody named: an engine run may take a named still out of its guide, and that holds nothing up.
  expect([...new Set(pictures)].filter(u => Object.hasOwn(avoid, u) && !named.has(u)).sort()).toEqual([])
})

// The same for an article guide's own photo that a person holds. An engine run holds nothing in a person's name, but it may
// bring a photo already held onto a guide, and no head changes by that: so neither the photos of a fish's, plant's or
// breed's page nor the wholesaler's lettered banners, held as a kind since 15 Nov, are asked about.
test("the article guides' own photos a person holds off cards are the ones named here", () => {
  const named = new Set([
    'aquariumbreeder/b40dca8c4c2540cf.webp', // a line diagram of a snail with English labels
    '2hraquarist/8a54f19dbc68c9c7.webp', // two photos joined, their seam across the card
    'loachesonline/990ebe630a8db10c.webp', // loach fry among the gravel, as its text says they hide between stones
    'aquariumcoop/04b2124c7c2253ce.webp', // a puffer lying still
    // Held on their fish's pages: the engine's photo step brings either onto a guide whose source page shows it.
    'seriouslyfish/df72499a9847ce5d.webp',
    'seriouslyfish/24e3739ae989c261.webp',
  ].map(x => `https://media.aquatome.com/${x}`))
  const onPages = new Set(LANGS.flatMap(lang => [...all[lang].species, ...all[lang].plants, ...all[lang].breeds]).flatMap(x => x.photos.map(p => p.url)))
  const photos = LANGS.flatMap(lang => all[lang].guides).filter(g => !g.video).flatMap(g => g.photos.map(p => p.url))
  const byHand = (u: string) => Object.hasOwn(avoid, u) && !/^(engine: |a wholesaler's logo banner)/.test(avoid[u]!)
  expect([...new Set(photos)].filter(u => byHand(u) && !onPages.has(u) && !named.has(u)).sort()).toEqual([])
})

// The chief of staff, 16 Nov 2026: a face that stands for more than one fish never takes a head the calendar keeps off
// cards (content/curation.json `avoid`), and a guide's card stands for more than one. The photo stays on its own page.
test("a guide card never shows a photo the calendar keeps off cards, and a borrowed head held off cards gives way to its page's next photo", () => {
  for (const lang of LANGS) for (const g of all[lang].guides)
    expect(guideImages(all[lang], g).map(p => p.url).filter(u => Object.hasOwn(avoid, u)), `${lang} ${g.id}`).toEqual([])
  const g = all.vi.guides.find(x => !x.video && !own(x).length && guideImage(all.vi, x))!
  const head = guideImage(all.vi, g)!.url
  const held = withOffCards({ ...all.vi }, { [head]: 'a test' })
  expect(guideImages(held, g).map(p => p.url)).not.toContain(head)
  expect(guideImages(all.vi, g).map(p => p.url)).toContain(head)
}, slow(300_000))

// The chief of staff, 21 Dec 2026: the guide on what to buy before a betta says to pass over bowls and jars, so its video's
// still of a shelf of them for sale never stands for it: no head, no share image, no card. It stays under its part, which
// speaks of them. The hold is a person's entry, which the engine keeps when it rebuilds its own.
test("the guide on what to buy before a betta never opens on the shelf of bowls its text says to pass over", () => {
  const shelf = 'https://media.aquatome.com/video/SkR_Mbh3qzE/at310-hd.webp'
  for (const lang of LANGS) for (const g of all[lang].guides.filter(x => x.id === 'youtube-SkR_Mbh3qzE'))
    expect(guideImages(all[lang], g).map(p => p.url), lang).not.toContain(shelf)
  expect(avoid[shelf]).toBeDefined()
  expect(avoid[shelf]).not.toMatch(/^engine: /)
}, slow(300_000))

// The chief of staff, 21 Dec 2026, after a look at every guide's head for a fish a reader can take for dead: a head stands
// alone, with no words beside it. Where the text beside the picture says the fish lies so (a butterfly fish still at the
// surface, loach fry hiding between stones), the picture stays there and is held off heads, share images and cards, in a
// person's entry, which the engine keeps when it rebuilds its own. Where nothing says so, it is off the guide: an article's
// own photo on the engine's refused list, which every step that takes an article's photos passes over (a video's still is
// barred by its seconds: real-content.test.ts).
test('the pictures named here, where a reader can take a fish for dead, lead no guide: two are held off heads, and three articles lost the photo', () => {
  const refused = JSON.parse(readFileSync(new URL('../../../engine-state/_photo-rejected.json', import.meta.url), 'utf8')) as Record<string, string>
  const media = 'https://media.aquatome.com/'
  const held = { 'youtube-iMdL-mkSSJY': `${media}video/iMdL-mkSSJY/at30-hd.webp`, 'loachesonline-articles-breeding-experience-with-pangio-oblonga': `${media}loachesonline/990ebe630a8db10c.webp` }
  const off = ['bc77965ec1846e9c', '3daae828484670c9', 'cc9dfd39494f663f'].map(x => `${media}aquariumcoop/${x}.webp`)
  for (const [id, url] of Object.entries(held)) {
    expect(avoid[url], url).toBeDefined()
    expect(avoid[url], url).not.toMatch(/^engine: /)
    for (const lang of LANGS) for (const g of all[lang].guides.filter(x => x.id === id)) expect(guideImages(all[lang], g).map(p => p.url), `${lang} ${id}`).not.toContain(url)
  }
  expect(off.filter(url => !refused[url])).toEqual([])
  for (const lang of LANGS) expect(all[lang].guides.flatMap(g => [...own(g), ...guideImages(all[lang], g).map(p => p.url)]).filter(url => off.includes(url)), lang).toEqual([])
}, slow(300_000))

test('the pictures that stay under their parts, where a reader can take a fish for dead, never stand alone: no head, no share image, no card', () => {
  // Each in a person's entry, which the engine keeps when it rebuilds its own.
  for (const url of STAY_OFF_CARDS) { expect(avoid[url], url).toBeDefined(); expect(avoid[url], url).not.toMatch(/^engine: /) }
  for (const lang of LANGS) for (const g of all[lang].guides) expect(guideImages(all[lang], g).map(p => p.url).filter(u => STAY_OFF_CARDS.includes(u)), `${lang} ${g.id}`).toEqual([])
}, slow(300_000))

// The chief of staff, 22 Dec 2026: the two bettas spawning stay under their guide's part, whose caption says what they do,
// and nowhere else. Not in the betta page's album, whose words name one male. Not in the page's text either, where nothing
// ties the photo to the part on breeding. Both copies are on the engine's refused list, which the album's and the page's
// photo steps honour.
test("the two bettas spawning stand under their guide's part, and in no album and on no fish page", () => {
  const refused = JSON.parse(readFileSync(new URL('../../../engine-state/_photo-rejected.json', import.meta.url), 'utf8')) as Record<string, string>
  const off = ['commons/68c0938df0b97751.webp', 'seriouslyfish/dbda9af50c31faee.webp'].map(x => `https://media.aquatome.com/${x}`)
  expect(off.filter(u => !refused[u])).toEqual([])
  for (const lang of LANGS) {
    const c = all[lang]
    const shown = [...c.species, ...c.plants, ...c.breeds].flatMap(x => [...x.photos, ...(c.galleries[x.id] ?? [])]).map(p => p.url)
    expect(shown.filter(u => off.includes(u)), lang).toEqual([])
  }
  const guide = all.vi.guides.find(g => g.id === 'youtube-KYQc-uWNhEA')!
  expect(guide.video!.figures!.map(f => f.photo?.url)).toContain('https://media.aquatome.com/video/KYQc-uWNhEA/p7-NwYXduaW5nLmpwZw.webp')
}, slow(300_000))

// The chief of staff, 22 Dec 2026: a fish page's photo in which six reads found a fish a person could take for dead comes
// off, with its copies, from every page, album and guide in every language. Each is on the engine's refused list, so no run
// brings it back. The twenty pages it leaves with no photo of their own are on the list of pages first in line for one,
// while they still have none.
const DEAD_LOOK_OFF = [
  'aquariumbreeder/1d134577f10962da', 'bwaquatics/f2046f256901a819', 'commons/03045451ec655491',
  'commons/210aaefda8ced161', 'commons/3368eeafb203fe1b', 'commons/3b460d9b2b61368f', 'commons/555eb50401616e48',
  'commons/5cd6bc58073c7ecd', 'commons/600cf22ff8752850', 'commons/618961beb219e7b2', 'commons/833c7c2bc5352270',
  'commons/87bc3d56b351b9ae', 'commons/9e2ea185bfd6713c', 'commons/b722c7253e7494cf', 'commons/e8d4fa52e1b9e183',
  'commons/eec490fd7b73aaa5', 'glaser/06071983774d707c', 'glaser/a917bfa8da55eed6', 'inaturalist/100615791',
  'inaturalist/107112568', 'inaturalist/160251048', 'inaturalist/172923166', 'inaturalist/224141889',
  'inaturalist/248756053', 'inaturalist/320749645', 'inaturalist/340049379', 'inaturalist/404816204',
  'inaturalist/463510303', 'inaturalist/5587164', 'inaturalist/592314823', 'inaturalist/616951330',
  'inaturalist/655000511', 'inaturalist/664172351', 'inaturalist/666944236', 'panitvong/inat-179197659',
  'panitvong/inat-192754945', 'scotcat/218a6bceed2babf7', 'scotcat/2347ca5a43988d44', 'scotcat/62433b36c0a6ef20',
  'scotcat/706ec3a4e0f3d7c6', 'scotcat/750c4eeb107baab0', 'scotcat/88fe273aaf98dfd8', 'scotcat/92f8e4e814f1bc36',
  'scotcat/a0a1480bbcde6e2b', 'scotcat/bce3fa723cbd9feb', 'scotcat/d1658f8d19419a70', 'scotcat/de00e4b2acdeebc2',
  'scotcat/ed5bcf5e27e2584d', 'scotcat/f8ad06aeffc4772c', 'scotcat/ff894021bbb7695b', 'seriouslyfish/1e1b2d95d08113ae',
  'seriouslyfish/4e97ed1c22764372', 'seriouslyfish/a9fd4fd96dc8cdde', 'seriouslyfish/ad3b91095030db02',
  'seriouslyfish/e71903871220ddb3',
].map(x => `https://media.aquatome.com/${x}.webp`)
const DEAD_LOOK_EMPTIED = [
  'astroblepus-itae', 'atractosteus-tristoechus', 'belontia-hasselti', 'betta-pulchra', 'enneacampus-ansorgii',
  'farlowella-oxyrryncha', 'hemibagrus-planiceps', 'hemiodontichthys-acipenserinus', 'heterotis-niloticus',
  'listrura-nematopteryx', 'macrobrachium-dayanum', 'monopterus-albus', 'oreoglanis-siamensis', 'pangio-doriae',
  'papyrocranus-afer', 'protopterus-dolloi', 'pseudobunocephalus-timbira', 'rasbora-elegans', 'sciades-proops',
  'synbranchus-marmoratus',
].map(id => `species/${id}`)
test('the photos that read as a dead fish are refused, and on no page, album or guide in any language', () => {
  const refused = JSON.parse(readFileSync(new URL('../../../engine-state/_photo-rejected.json', import.meta.url), 'utf8')) as Record<string, string>
  expect(DEAD_LOOK_OFF.filter(u => !refused[u])).toEqual([])
  for (const lang of LANGS) {
    const c = all[lang]
    const shown = [...c.species, ...c.plants, ...c.breeds].flatMap(x => [...x.photos, ...(c.galleries[x.id] ?? [])]).map(p => p.url)
    expect(shown.filter(u => DEAD_LOOK_OFF.includes(u)), lang).toEqual([])
    expect(c.guides.flatMap(g => guideImages(c, g)).map(p => p.url).filter(u => DEAD_LOOK_OFF.includes(u)), lang).toEqual([])
  }
  // A page leaves that list only when it is gone, folded into another or renamed (listEmptied, emptied-pages.ts), and one that
  // has a photo of its own again needn't stay on it.
  const emptied = JSON.parse(readFileSync(new URL('../../../engine-state/_priority-emptied.json', import.meta.url), 'utf8')) as Record<string, string>
  const here = new Set(all.vi.species.map(s => `species/${s.id}`))
  const own = new Set(all.vi.species.filter(s => s.photos.length).map(s => `species/${s.id}`))
  expect(DEAD_LOOK_EMPTIED.filter(p => !emptied[p] && here.has(p) && !own.has(p))).toEqual([])
}, slow(300_000))

// The chief of staff, 22 Dec 2026, on the albums the readers went through next: an album photo in which six reads, or the first
// four, found a fish a person could take for dead comes off, with its copies, from every page, album and guide in every
// language, and is on the engine's refused list. Every page it came from had no photo of its own, so each stays on the list
// of pages first in line for one.
const DEAD_LOOK_ALBUMS_OFF = [
  'commons/0653fe0db7d4a48b', 'inaturalist/105601892', 'inaturalist/107112552', 'inaturalist/1128638',
  'inaturalist/116944946', 'inaturalist/116944956', 'inaturalist/124917137', 'inaturalist/127621638',
  'inaturalist/128995928', 'inaturalist/136936192', 'inaturalist/139977932', 'inaturalist/139978049',
  'inaturalist/169535417', 'inaturalist/169706918', 'inaturalist/169707014', 'inaturalist/172708595',
  'inaturalist/172923155', 'inaturalist/173567463', 'inaturalist/173567494', 'inaturalist/190650607',
  'inaturalist/20292398', 'inaturalist/203730701', 'inaturalist/204767082', 'inaturalist/20845329', 'inaturalist/20845529',
  'inaturalist/21395055', 'inaturalist/216738808', 'inaturalist/217542478', 'inaturalist/241156186',
  'inaturalist/246252790', 'inaturalist/246252803', 'inaturalist/249427343', 'inaturalist/26734676', 'inaturalist/28503056',
  'inaturalist/299463887', 'inaturalist/398132140', 'inaturalist/404816340', 'inaturalist/40971455', 'inaturalist/43715116',
  'inaturalist/43715196', 'inaturalist/4402832', 'inaturalist/46536194', 'inaturalist/56895571', 'inaturalist/612535926',
  'inaturalist/652759072', 'inaturalist/663901019', 'inaturalist/71446796', 'inaturalist/73028266', 'inaturalist/744704932',
  'inaturalist/82014700', 'inaturalist/89034267', 'inaturalist/89035211', 'inaturalist/90064018', 'inaturalist/90064030',
  'inaturalist/98844090',
].map(x => `https://media.aquatome.com/${x}.webp`)
const DEAD_LOOK_ALBUM_PAGES: string[] = [
  'atractosteus-tristoechus', 'belontia-hasselti', 'betta-pulchra', 'hemiodontichthys-acipenserinus', 'monopterus-albus',
  'papyrocranus-afer', 'synbranchus-marmoratus',
].map(id => `species/${id}`)
test('the album photos that read as a dead fish are refused, and on no page, album or guide in any language', () => {
  const refused = JSON.parse(readFileSync(new URL('../../../engine-state/_photo-rejected.json', import.meta.url), 'utf8')) as Record<string, string>
  expect(DEAD_LOOK_ALBUMS_OFF.filter(u => !refused[u])).toEqual([])
  for (const lang of LANGS) {
    const c = all[lang]
    const shown = [...c.species, ...c.plants, ...c.breeds].flatMap(x => [...x.photos, ...(c.galleries[x.id] ?? [])]).map(p => p.url)
    expect(shown.filter(u => DEAD_LOOK_ALBUMS_OFF.includes(u)), lang).toEqual([])
    expect(c.guides.flatMap(g => guideImages(c, g)).map(p => p.url).filter(u => DEAD_LOOK_ALBUMS_OFF.includes(u)), lang).toEqual([])
  }
  // On that list, or has a photo of its own, or is no longer a page (listEmptied, emptied-pages.ts).
  const emptied = JSON.parse(readFileSync(new URL('../../../engine-state/_priority-emptied.json', import.meta.url), 'utf8')) as Record<string, string>
  const here = new Set(all.vi.species.map(s => `species/${s.id}`))
  const own = new Set(all.vi.species.filter(s => s.photos.length).map(s => `species/${s.id}`))
  expect(DEAD_LOOK_ALBUM_PAGES.filter(p => !emptied[p] && here.has(p) && !own.has(p))).toEqual([])
}, slow(300_000))

// The chief of staff, 23 Dec 2026, on ScotCat's pictures the readers went through: a picture a fish page shows in its text, in
// which six reads, or the first four, found a fish a person could take for dead, comes off that page in every language and is
// on the engine's refused list. None was a page's first photo, and each page kept a photo of its own.
const DEAD_LOOK_TEXT_OFF = [
  'scotcat/2ed930ae06076d13', 'scotcat/36eae0d74f1955fc', 'scotcat/40045ad9f6c0d225', 'scotcat/56d72585e02d3d84',
  'scotcat/648717c1f959f9fc', 'scotcat/8a1bed12e600c754', 'scotcat/b8665eb54a4d81e4',
].map(x => `https://media.aquatome.com/${x}.webp`)
const DEAD_LOOK_TEXT_PAGES: string[] = [
  'belonoglanis-tenuis', 'bunocephalus-larai', 'chaca-chaca', 'glyptothorax-cavia', 'phractura-ansorgii', 'rineloricaria-fallax',
  'xyliphius-sofiae',
]
test("the pictures in a fish page's text that read as a dead fish are refused, and on no page, album or guide in any language", () => {
  const refused = JSON.parse(readFileSync(new URL('../../../engine-state/_photo-rejected.json', import.meta.url), 'utf8')) as Record<string, string>
  expect(DEAD_LOOK_TEXT_OFF.filter(u => !refused[u])).toEqual([])
  for (const lang of LANGS) {
    const c = all[lang]
    const shown = [...c.species, ...c.plants, ...c.breeds].flatMap(x => [...x.photos, ...(c.galleries[x.id] ?? [])]).map(p => p.url)
    expect(shown.filter(u => DEAD_LOOK_TEXT_OFF.includes(u)), lang).toEqual([])
    expect(c.guides.flatMap(g => guideImages(c, g)).map(p => p.url).filter(u => DEAD_LOOK_TEXT_OFF.includes(u)), lang).toEqual([])
  }
  // Each page has a photo of its own, or is on the list of pages first in line for one, or is no longer a page
  // (listEmptied, emptied-pages.ts).
  const emptied = JSON.parse(readFileSync(new URL('../../../engine-state/_priority-emptied.json', import.meta.url), 'utf8')) as Record<string, string>
  const here = new Set(all.vi.species.map(s => s.id))
  const own = new Set(all.vi.species.filter(s => s.photos.length).map(s => s.id))
  expect(DEAD_LOOK_TEXT_PAGES.filter(id => here.has(id) && !own.has(id) && !emptied[`species/${id}`])).toEqual([])
}, slow(300_000))

// The chief of staff, 23 Dec 2026, on iNaturalist's album photos: one in which every read, or the reads before the
// two closer looks, found a fish a person could take for dead comes off, with its copies, from every page, album and
// guide in every language, and is on the engine's refused list.
const DEAD_LOOK_INAT_OFF = [
  'inaturalist/105171892', 'inaturalist/107110043', 'inaturalist/107801652', 'inaturalist/109904081',
  'inaturalist/109905718', 'inaturalist/110660506', 'inaturalist/110678857', 'inaturalist/110733309',
  'inaturalist/110733320', 'inaturalist/110802250', 'inaturalist/110802254', 'inaturalist/111694176',
  'inaturalist/112214421', 'inaturalist/113721369', 'inaturalist/115187513', 'inaturalist/123392102',
  'inaturalist/130041687', 'inaturalist/130041777', 'inaturalist/14053445', 'inaturalist/14085881',
  'inaturalist/141733590', 'inaturalist/142580868', 'inaturalist/142803381', 'inaturalist/146545490',
  'inaturalist/147011896', 'inaturalist/151485173', 'inaturalist/158142713', 'inaturalist/158881603',
  'inaturalist/158881651', 'inaturalist/159786595', 'inaturalist/161822294', 'inaturalist/163970851',
  'inaturalist/164083379', 'inaturalist/165619803', 'inaturalist/167491728', 'inaturalist/167491950',
  'inaturalist/168842952', 'inaturalist/169306254', 'inaturalist/171394962', 'inaturalist/17259726',
  'inaturalist/174759627', 'inaturalist/175222367', 'inaturalist/183079268', 'inaturalist/184201468',
  'inaturalist/184201520', 'inaturalist/184997852', 'inaturalist/18656569', 'inaturalist/19250115',
  'inaturalist/19250157', 'inaturalist/200680905', 'inaturalist/201400400', 'inaturalist/203504556',
  'inaturalist/204082778', 'inaturalist/204286976', 'inaturalist/204287002', 'inaturalist/204287031',
  'inaturalist/208309754', 'inaturalist/208988073', 'inaturalist/211327605', 'inaturalist/211660356',
  'inaturalist/21326952', 'inaturalist/214572161', 'inaturalist/216478332', 'inaturalist/216478368',
  'inaturalist/216484493', 'inaturalist/217361555', 'inaturalist/218820179', 'inaturalist/220982469',
  'inaturalist/225433023', 'inaturalist/225433040', 'inaturalist/225433128', 'inaturalist/226384322',
  'inaturalist/228391730', 'inaturalist/228391787', 'inaturalist/228583970', 'inaturalist/229091589',
  'inaturalist/230446236', 'inaturalist/231601765', 'inaturalist/232976355', 'inaturalist/234862923',
  'inaturalist/235490536', 'inaturalist/235490545', 'inaturalist/238422766', 'inaturalist/245252913',
  'inaturalist/245252942', 'inaturalist/246085070', 'inaturalist/24755444', 'inaturalist/250977634',
  'inaturalist/251314051', 'inaturalist/25407251', 'inaturalist/258919627', 'inaturalist/259968410',
  'inaturalist/2610794', 'inaturalist/261121843', 'inaturalist/26210713', 'inaturalist/262592037',
  'inaturalist/262745731', 'inaturalist/265260763', 'inaturalist/26666729', 'inaturalist/26666803',
  'inaturalist/267217636', 'inaturalist/273192924', 'inaturalist/282868651', 'inaturalist/285086575',
  'inaturalist/287819803', 'inaturalist/287820887', 'inaturalist/288012739', 'inaturalist/28855810',
  'inaturalist/28855813', 'inaturalist/28855816', 'inaturalist/28855819', 'inaturalist/28971815',
  'inaturalist/291426676', 'inaturalist/293213368', 'inaturalist/295490651', 'inaturalist/296283112',
  'inaturalist/296283525', 'inaturalist/296283535', 'inaturalist/301475654', 'inaturalist/301524127',
  'inaturalist/303960046', 'inaturalist/303960064', 'inaturalist/303960087', 'inaturalist/304071640',
  'inaturalist/304558652', 'inaturalist/321595943', 'inaturalist/322360063', 'inaturalist/322697370',
  'inaturalist/323260430', 'inaturalist/323597743', 'inaturalist/32438978', 'inaturalist/331945679',
  'inaturalist/333296937', 'inaturalist/333931357', 'inaturalist/342222708', 'inaturalist/342222709',
  'inaturalist/343044348', 'inaturalist/343044480', 'inaturalist/344412433', 'inaturalist/344412472',
  'inaturalist/344412479', 'inaturalist/347158791', 'inaturalist/347158793', 'inaturalist/348008050',
  'inaturalist/348885015', 'inaturalist/350454848', 'inaturalist/350894935', 'inaturalist/352332286',
  'inaturalist/353457309', 'inaturalist/356269656', 'inaturalist/35724184', 'inaturalist/35724191',
  'inaturalist/358536722', 'inaturalist/360672988', 'inaturalist/360673792', 'inaturalist/364440269',
  'inaturalist/365345278', 'inaturalist/367146545', 'inaturalist/367146549', 'inaturalist/36850803',
  'inaturalist/369699971', 'inaturalist/370173473', 'inaturalist/371599588', 'inaturalist/37544097',
  'inaturalist/389552355', 'inaturalist/394411580', 'inaturalist/400922546', 'inaturalist/409255578',
  'inaturalist/416842463', 'inaturalist/418719915', 'inaturalist/42117881', 'inaturalist/421279337',
  'inaturalist/42481458', 'inaturalist/427337940', 'inaturalist/428109543', 'inaturalist/434068981',
  'inaturalist/439599008', 'inaturalist/441398253', 'inaturalist/443237946', 'inaturalist/444977546',
  'inaturalist/445554485', 'inaturalist/44906894', 'inaturalist/44950111', 'inaturalist/44950260',
  'inaturalist/449919958', 'inaturalist/455005984', 'inaturalist/455880163', 'inaturalist/457829754',
  'inaturalist/46074232', 'inaturalist/46320155', 'inaturalist/472502981', 'inaturalist/473606191',
  'inaturalist/474038457', 'inaturalist/477239365', 'inaturalist/478597948', 'inaturalist/479377947',
  'inaturalist/48372322', 'inaturalist/48807828', 'inaturalist/490614687', 'inaturalist/492192922',
  'inaturalist/494400665', 'inaturalist/495743362', 'inaturalist/49681251', 'inaturalist/49681264',
  'inaturalist/497707504', 'inaturalist/505525672', 'inaturalist/51862072', 'inaturalist/523076298',
  'inaturalist/523076319', 'inaturalist/529620111', 'inaturalist/53178955', 'inaturalist/531968402',
  'inaturalist/537971168', 'inaturalist/54508053', 'inaturalist/552636971', 'inaturalist/55659886',
  'inaturalist/559157339', 'inaturalist/560659756', 'inaturalist/560875750', 'inaturalist/561782647',
  'inaturalist/56412196', 'inaturalist/564823734', 'inaturalist/571128094', 'inaturalist/57138769',
  'inaturalist/571661366', 'inaturalist/572645364', 'inaturalist/582870027', 'inaturalist/591552903',
  'inaturalist/597090770', 'inaturalist/603154015', 'inaturalist/604133127', 'inaturalist/6059053',
  'inaturalist/608386783', 'inaturalist/608386802', 'inaturalist/613478044', 'inaturalist/613853049',
  'inaturalist/618953691', 'inaturalist/618953753', 'inaturalist/625626528', 'inaturalist/626562962',
  'inaturalist/6286600', 'inaturalist/637346599', 'inaturalist/638001032', 'inaturalist/638414207',
  'inaturalist/64089989', 'inaturalist/641184278', 'inaturalist/641184282', 'inaturalist/641546672',
  'inaturalist/642407786', 'inaturalist/645023616', 'inaturalist/646382351', 'inaturalist/64686415',
  'inaturalist/652524671', 'inaturalist/65469494', 'inaturalist/65478484', 'inaturalist/65478486',
  'inaturalist/65478488', 'inaturalist/654836322', 'inaturalist/656413146', 'inaturalist/66665789',
  'inaturalist/666939521', 'inaturalist/667057731', 'inaturalist/668133554', 'inaturalist/668730959',
  'inaturalist/68773983', 'inaturalist/688379897', 'inaturalist/70385006', 'inaturalist/712771997',
  'inaturalist/724929492', 'inaturalist/724929523', 'inaturalist/725025425', 'inaturalist/727231729',
  'inaturalist/727231760', 'inaturalist/727250495', 'inaturalist/728489825', 'inaturalist/729506149',
  'inaturalist/73051707', 'inaturalist/735490787', 'inaturalist/740173019', 'inaturalist/740787571',
  'inaturalist/762819977', 'inaturalist/76615039', 'inaturalist/7772887', 'inaturalist/77858646',
  'inaturalist/78401380', 'inaturalist/83330100', 'inaturalist/86185556', 'inaturalist/89433613', 'inaturalist/9105135',
  'inaturalist/91286215', 'inaturalist/92364112', 'inaturalist/99278101',
].map(x => `https://media.aquatome.com/${x}.webp`)
const DEAD_LOOK_INAT_PAGES = [
  'acheilognathus-macropterus', 'amatitlania-nigrofasciata', 'ameiurus-melas', 'amia-calva', 'amphilophus-labiatus',
  'anabas-testudineus', 'aplocheilus-lineatus', 'ariopsis-felis', 'astronotus-ocellatus', 'atractosteus-spatula',
  'auchenoglanis-occidentalis', 'bagre-marinus', 'barbus-barbus', 'betta-anabatoides', 'betta-apollon',
  'betta-imbellis', 'betta-kuehnei', 'betta-raja', 'betta-splendens', 'boulengerella-maculata', 'butis-butis',
  'carassius-auratus', 'channa-argus', 'channa-asiatica', 'channa-bankanensis', 'channa-micropeltes',
  'cherax-destructor', 'chitala-ornata', 'chrosomus-erythrogaster', 'cirrhinus-molitorella', 'clarias-batrachus',
  'clarias-gariepinus', 'cnidoglanis-macrocephalus', 'corydoras-paleatus', 'cryptoheros-cutteri',
  'cyprinodon-variegatus', 'cyprinus-rubrofuscus', 'danio-rerio', 'dermogenys-pusilla', 'dermogenys-siamensis',
  'devario-assamensis', 'dichotomyctere-nigroviridis', 'elassoma-zonatum', 'enneacanthus-gloriosus',
  'etheostoma-caeruleum', 'etheostoma-fusiforme', 'etroplus-maculatus', 'gymnogeophagus-meridionalis',
  'hemiancistrus-aspidolepis', 'herichthys-carpintis', 'herichthys-cyanoguttatus', 'heterandria-formosa',
  'heterotilapia-buttikoferi', 'hippichthys-spicifer', 'iksookimia-hugowolfeldi', 'lacustricola-katangae',
  'lepidosiren-paradoxa', 'lepisosteus-oculatus', 'lepomis-gibbosus', 'lepomis-megalotis', 'leucaspius-delineatus',
  'lucania-goodei', 'macrognathus-siamensis', 'macropodus-opercularis', 'mastacembelus-armatus',
  'melanotaenia-splendida', 'melanotaenia-trifasciata', 'microphis-leiaspis', 'microphis-lineatus',
  'misgurnus-anguillicaudatus', 'nematogenys-inermis', 'neoarius-graeffei', 'neoceratodus-forsteri',
  'notropis-chrosomus', 'noturus-elegans', 'noturus-eleutherus', 'noturus-insignis', 'noturus-leptacanthus',
  'oreochromis-niloticus', 'oryzias-latipes', 'osphronemus-goramy', 'osteoglossum-bicirrhosum',
  'pangasianodon-hypophthalmus', 'paramisgurnus-dabryanus', 'paravandellia-oxyptera', 'phoxinus-phoxinus',
  'pimephales-promelas', 'poecilia-latipinna', 'poecilia-mexicana', 'poecilia-reticulata', 'poecilia-sphenops',
  'poecilia-wingei', 'potamorrhaphis-guianensis', 'protopterus-aethiopicus-congicus', 'pseudomugil-furcatus',
  'pseudomugil-signifer', 'pseudophallus-mindii', 'pseudorasbora-parva', 'puntius-titteya', 'sarotherodon-melanotheron',
  'scatophagus-argus', 'scleropages-formosus', 'silurus-glanis', 'sphaerichthys-osphromenoides',
  'sphoeroides-annulatus', 'stiphodon-atropurpureus', 'symphysodon-aequifasciatus', 'taenioides-cirratus',
  'takifugu-ocellatus', 'tanichthys-albonubes', 'terapon-jarbua', 'tinca-tinca', 'toxotes-jaculatrix',
  'trichopodus-leerii', 'trichopodus-trichopterus', 'trichopsis-vittata', 'umbra-pygmaea', 'xenotoca-variata',
  'xiphophorus-hellerii', 'xiphophorus-maculatus', 'xiphophorus-variatus', 'zacco-platypus',
]
test('the iNaturalist album photos that read as a dead fish are refused, and on no page, album or guide in any language', () => {
  const refused = JSON.parse(readFileSync(new URL('../../../engine-state/_photo-rejected.json', import.meta.url), 'utf8')) as Record<string, string>
  expect(DEAD_LOOK_INAT_OFF.filter(u => !refused[u])).toEqual([])
  for (const lang of LANGS) {
    const c = all[lang]
    const shown = [...c.species, ...c.plants, ...c.breeds].flatMap(x => [...x.photos, ...(c.galleries[x.id] ?? [])]).map(p => p.url)
    expect(shown.filter(u => DEAD_LOOK_INAT_OFF.includes(u)), lang).toEqual([])
    expect(c.guides.flatMap(g => guideImages(c, g)).map(p => p.url).filter(u => DEAD_LOOK_INAT_OFF.includes(u)), lang).toEqual([])
  }
  // Each page it came from still shows a photo, its own or its album's, or is on the list of pages first in line for one,
  // or is no longer a page (listEmptied, emptied-pages.ts).
  const emptied = JSON.parse(readFileSync(new URL('../../../engine-state/_priority-emptied.json', import.meta.url), 'utf8')) as Record<string, string>
  const here = new Set(all.vi.species.map(s => s.id))
  const shows = new Set(all.vi.species.filter(s => s.photos.length || (all.vi.galleries[s.id] ?? []).length).map(s => s.id))
  expect(DEAD_LOOK_INAT_PAGES.filter(id => here.has(id) && !shows.has(id) && !emptied[`species/${id}`])).toEqual([])
}, slow(300_000))

// The chief of staff, 24 Dec 2026: the iNaturalist album photos that had one read get a second, on the same rule. One in
// which every read, or the reads before the two closer looks, found a fish a person could take for dead comes off, with
// its copies, from every page, album and guide in every language, and is on the engine's refused list.
const DEAD_LOOK_INAT_OFF_2 = [
  'inaturalist/123392120', 'inaturalist/298292334', 'inaturalist/31197366', 'inaturalist/335517042',
  'inaturalist/363094259', 'inaturalist/3858126', 'inaturalist/418026645', 'inaturalist/444325590',
  'inaturalist/445553665', 'inaturalist/457194895', 'inaturalist/472149661', 'inaturalist/524812571',
  'inaturalist/543890514', 'inaturalist/632123616',
].map(x => `https://media.aquatome.com/${x}.webp`)
const DEAD_LOOK_INAT_PAGES_2 = [
  'acrochordonichthys-rugosus', 'astronotus-ocellatus', 'betta-splendens', 'boleophthalmus-boddarti',
  'candidia-barbata', 'carassius-auratus', 'clarias-batrachus', 'fossorochromis-rostratus', 'heterandria-formosa',
  'misgurnus-anguillicaudatus', 'monocirrhus-polyacanthus', 'trichogaster-chuna', 'trichopsis-vittata',
  'zaireichthys-rotundiceps',
]
test("the second read's iNaturalist album photos that read as a dead fish are refused, and on no page, album or guide in any language", () => {
  const refused = JSON.parse(readFileSync(new URL('../../../engine-state/_photo-rejected.json', import.meta.url), 'utf8')) as Record<string, string>
  expect(DEAD_LOOK_INAT_OFF_2.filter(u => !refused[u])).toEqual([])
  for (const lang of LANGS) {
    const c = all[lang]
    const shown = [...c.species, ...c.plants, ...c.breeds].flatMap(x => [...x.photos, ...(c.galleries[x.id] ?? [])]).map(p => p.url)
    expect(shown.filter(u => DEAD_LOOK_INAT_OFF_2.includes(u)), lang).toEqual([])
    expect(c.guides.flatMap(g => guideImages(c, g)).map(p => p.url).filter(u => DEAD_LOOK_INAT_OFF_2.includes(u)), lang).toEqual([])
  }
  // Each page it came from still shows a photo, its own or its album's, or is on the list of pages first in line for one,
  // or is no longer a page (listEmptied, emptied-pages.ts).
  const emptied = JSON.parse(readFileSync(new URL('../../../engine-state/_priority-emptied.json', import.meta.url), 'utf8')) as Record<string, string>
  const here = new Set(all.vi.species.map(s => s.id))
  const shows = new Set(all.vi.species.filter(s => s.photos.length || (all.vi.galleries[s.id] ?? []).length).map(s => s.id))
  expect(DEAD_LOOK_INAT_PAGES_2.filter(id => here.has(id) && !shows.has(id) && !emptied[`species/${id}`])).toEqual([])
}, slow(300_000))

// The chief of staff, 29 Dec 2026 (rulings qb and qj): the fish album round's first batch. A photo, a page's own or an
// album's, in which every read, or the first read and the three fresh reads, found a fish (or the page's animal) a person
// could take for dead comes off, with its copies, from every page, album and guide in every language, and is on the
// engine's refused list, so no run brings it back.
const DEAD_LOOK_ROUND_1_OFF = [
  'bwaquatics/0246a65baeb8c5f3', 'bwaquatics/07331825d3058bed', 'commons/00fcf09115ead61a', 'commons/0c9c68c3630040fd',
  'commons/0d5d6f7efb9b3638', 'commons/1a0ff3148a189ab0', 'commons/1c4f01f631a7d163', 'commons/1ced08b4a1a6d500',
  'commons/21393f1ac015fcb1', 'commons/234dff36b34361de', 'commons/2375fc140c627ebe', 'commons/27c0fc8b12c95e92',
  'commons/2ba48ff845c98549', 'commons/2c26b42ee46fe735', 'commons/35d22c3308bc5eae', 'commons/3643ff820fa0659f',
  'commons/394d848ac29d7704', 'commons/420b60405e0de91d', 'commons/4df0dca3192ab9ea', 'commons/4e6d2b6efe36a006',
  'commons/4ee290da538353aa', 'commons/5aae743bba5ec7d9', 'commons/5fffd3b33779839b', 'commons/62de714e7cbc9b67',
  'commons/6a21aac459630df6', 'commons/6b87d1043562e699', 'commons/6ececc45fbfcf841', 'commons/70b86a85bb559b28',
  'commons/7af5d9b8d4226395', 'commons/821af89610891617', 'commons/827bb3ddce01b3fb', 'commons/8b4679b353c468a2',
  'commons/8cfcc41ecef75124', 'commons/a15db053c7514ce6', 'commons/a2769188d12caeb4', 'commons/ad0f98c4bb194fc4',
  'commons/b04508b4c7671ade', 'commons/b761cd301b595b63', 'commons/c39e9bdc58a8ff91', 'commons/c44ffafade1179f0',
  'commons/c4698a207a076cfe', 'commons/c48c0557cb2ba0b4', 'commons/cf7697582bcb2ac5', 'commons/d10edd54ab470607',
  'commons/e000e9ffdecbc952', 'commons/e2aacd9755454d8b', 'commons/e2abc3bc9cc3e603', 'commons/e631c719e958466a',
  'commons/e859ed68ed635a33', 'commons/e91d8be8f61b9938', 'commons/ea2460227e072635', 'commons/ec46a8af327340ea',
  'commons/ef0b958fb6b5e450', 'commons/ef7d4536200c80ba', 'commons/f0341b5f219e0438', 'commons/f67ee4271397580e',
  'commons/f7ffbcdc67597d8f', 'commons/fa0773c683815dc2', 'commons/fbe7fab6e946616f', 'commons/fe0ba89749cce846',
  'gbif/3995154497-99912998176759ee', 'gbif/4034578816-319f8ec140f13b89', 'gbif/4155901096-5e080d3db6b2ae01',
  'gbif/4956411873-aaae49463447b139', 'gbif/6150864875-15fa807cae3d204c', 'gbif/6151300818-f7a30c962c44dc38',
  'glaser/75dbac3a6bbbc92c', 'glaser/e5d9a9671f8a7309', 'inaturalist/147698118', 'inaturalist/160357966',
  'inaturalist/177220108', 'inaturalist/220155174', 'inaturalist/264989794', 'inaturalist/277794138',
  'inaturalist/318736956', 'inaturalist/341710206', 'inaturalist/342586710', 'inaturalist/404816254',
  'inaturalist/464093675', 'inaturalist/51451521', 'panitvong/inat-179197808', 'panitvong/inat-707069213',
  'processed/604fb2b42a1f6f403b1e150476b3fed1', 'seriouslyfish/2084de80e5414e15', 'seriouslyfish/3b36ed665198b235',
  'seriouslyfish/44eaef7a248a6a02', 'seriouslyfish/4c38d79ecd678cad', 'seriouslyfish/5c8d038f3b99aafc',
  'seriouslyfish/717f10eb32d883b0', 'seriouslyfish/b874dd7f15a4ac8d', 'seriouslyfish/c22fd8df94607edf',
].map(x => `https://media.aquatome.com/${x}.webp`)
const DEAD_LOOK_ROUND_1_PAGES = [
  'breeds/koi', 'species/akysis-prashadi', 'species/anableps-anableps', 'species/annamia-thuathienensis',
  'species/aplocheilus-panchax', 'species/apricaphanius-baeticus', 'species/asellus-aquaticus',
  'species/astacus-astacus', 'species/astronotus-ocellatus', 'species/atractosteus-tropicus', 'species/betta-brownorum',
  'species/betta-splendens', 'species/betta-unimaculata', 'species/carnegiella-myersi', 'species/channa-baramensis',
  'species/chitala-ornata', 'species/clarias-batrachus', 'species/clarias-gariepinus', 'species/copella-arnoldi',
  'species/corydoras-pygmaeus', 'species/ctenolucius-hujeta', 'species/cyprinus-rubrofuscus',
  'species/electrophorus-electricus', 'species/enteromius-fasciolatus', 'species/eriocheir-sinensis',
  'species/hemigrammus-unilineatus', 'species/heterandria-formosa', 'species/hymenochirus-boettgeri',
  'species/hymenochirus-curtipes', 'species/hypostomus-roseopunctatus', 'species/limnopilos-naiyanetri',
  'species/liniparhomaloptera-disparis', 'species/macrobrachium-dayanum', 'species/macrobrachium-rosenbergii',
  'species/monopterus-albus', 'species/myloplus-schomburgkii', 'species/neoarius-graeffei',
  'species/neocaridina-davidi', 'species/neoceratodus-forsteri', 'species/neritina-pulligera',
  'species/notopterus-notopterus', 'species/oreochromis-mossambicus', 'species/oryzias-javanicus',
  'species/planorbella-duryi', 'species/polypterus-senegalus', 'species/procambarus-clarkii',
  'species/protopterus-annectens', 'species/radix-rubiginosa', 'species/rhodeus-amarus',
  'species/salminus-brasiliensis', 'species/sandelia-capensis', 'species/schistura-denisoni',
  'species/schistura-spilota', 'species/seriatopora-hystrix', 'species/silurus-glanis', 'species/sphoeroides-annulatus',
  'species/stiphodon-atropurpureus', 'species/sulcospira-testudinaria', 'species/toxotes-chatareus',
  'species/xenopus-tropicalis', 'species/xiphophorus-hellerii', 'species/xiphophorus-maculatus',
]
const DEAD_LOOK_ROUND_1_EMPTIED: string[] = []
test("the fish album round's first batch: photos that read as dead are refused, and on no page, album or guide in any language", () => {
  const refused = JSON.parse(readFileSync(new URL('../../../engine-state/_photo-rejected.json', import.meta.url), 'utf8')) as Record<string, string>
  expect(DEAD_LOOK_ROUND_1_OFF.filter(u => !refused[u])).toEqual([])
  for (const lang of LANGS) {
    const c = all[lang]
    const shown = [...c.species, ...c.plants, ...c.breeds].flatMap(x => [...x.photos, ...(c.galleries[x.id] ?? [])]).map(p => p.url)
    expect(shown.filter(u => DEAD_LOOK_ROUND_1_OFF.includes(u)), lang).toEqual([])
    expect(c.guides.flatMap(g => guideImages(c, g)).map(p => p.url).filter(u => DEAD_LOOK_ROUND_1_OFF.includes(u)), lang).toEqual([])
  }
  // Each page it came from still shows a photo, its own or its album's, or is on the list of pages first in line for one,
  // or is no longer a page (listEmptied, emptied-pages.ts); and one it left with no photo of its own is on that list while
  // it still has none.
  const emptied = JSON.parse(readFileSync(new URL('../../../engine-state/_priority-emptied.json', import.meta.url), 'utf8')) as Record<string, string>
  const v = all.vi
  const pages = [...v.species.map(x => [`species/${x.id}`, x] as const), ...v.breeds.map(x => [`breeds/${x.id}`, x] as const), ...v.plants.map(x => [`plants/${x.id}`, x] as const)]
  const here = new Set<string>(pages.map(([k]) => k))
  const own = new Set<string>(pages.filter(([, x]) => x.photos.length).map(([k]) => k))
  const shows = new Set<string>(pages.filter(([, x]) => x.photos.length || (v.galleries[x.id] ?? []).length).map(([k]) => k))
  expect(DEAD_LOOK_ROUND_1_PAGES.filter(p => here.has(p) && !shows.has(p) && !emptied[p])).toEqual([])
  expect(DEAD_LOOK_ROUND_1_EMPTIED.filter(p => here.has(p) && !own.has(p) && !emptied[p])).toEqual([])
}, slow(300_000))

// The chief of staff, 31 Dec 2026 (rulings rl and rm): the fish album round's second batch. A photo, a page's own or an
// album's, in which every read, or the reads before the two closer looks, found a fish a person could take for dead comes
// off, with its copies, from every page, album and guide in every language, and is on the engine's refused list, so no run
// brings it back.
const DEAD_LOOK_ROUND_2_OFF = [
  'commons/15934252a12ce521', 'commons/1fb0ce55dbb11fc1', 'commons/2c0e58a74ceeaf7c', 'commons/3d83821e9053fe08',
  'commons/887bd094693906cd', 'commons/ee1a999f9255d077', 'glaser/ce1d960fb21294fb', 'glaser/fbe17298ddfbf29e',
  'inaturalist/83184351',
].map(x => `https://media.aquatome.com/${x}.webp`)
const DEAD_LOOK_ROUND_2_PAGES = [
  'breeds/butterfly-koi', 'breeds/flowerhorn-cichlid', 'breeds/koi', 'species/hoplias-malabaricus',
  'species/lepomis-megalotis', 'species/potamotrygon-wallacei', 'species/squaliforma-emarginata',
]
const DEAD_LOOK_ROUND_2_EMPTIED: string[] = []
test("the fish album round's second batch: photos that read as dead are refused, and on no page, album or guide in any language", () => {
  const refused = JSON.parse(readFileSync(new URL('../../../engine-state/_photo-rejected.json', import.meta.url), 'utf8')) as Record<string, string>
  expect(DEAD_LOOK_ROUND_2_OFF.filter(u => !refused[u])).toEqual([])
  for (const lang of LANGS) {
    const c = all[lang]
    const shown = [...c.species, ...c.plants, ...c.breeds].flatMap(x => [...x.photos, ...(c.galleries[x.id] ?? [])]).map(p => p.url)
    expect(shown.filter(u => DEAD_LOOK_ROUND_2_OFF.includes(u)), lang).toEqual([])
    expect(c.guides.flatMap(g => guideImages(c, g)).map(p => p.url).filter(u => DEAD_LOOK_ROUND_2_OFF.includes(u)), lang).toEqual([])
  }
  // Each page it came from still shows a photo, its own or its album's, or is on the list of pages first in line for one,
  // or is no longer a page (listEmptied, emptied-pages.ts); and one it left with no photo of its own is on that list while
  // it still has none.
  const emptied = JSON.parse(readFileSync(new URL('../../../engine-state/_priority-emptied.json', import.meta.url), 'utf8')) as Record<string, string>
  const v = all.vi
  const pages = [...v.species.map(x => [`species/${x.id}`, x] as const), ...v.breeds.map(x => [`breeds/${x.id}`, x] as const), ...v.plants.map(x => [`plants/${x.id}`, x] as const)]
  const here = new Set<string>(pages.map(([k]) => k))
  const own = new Set<string>(pages.filter(([, x]) => x.photos.length).map(([k]) => k))
  const shows = new Set<string>(pages.filter(([, x]) => x.photos.length || (v.galleries[x.id] ?? []).length).map(([k]) => k))
  expect(DEAD_LOOK_ROUND_2_PAGES.filter(p => here.has(p) && !shows.has(p) && !emptied[p])).toEqual([])
  expect(DEAD_LOOK_ROUND_2_EMPTIED.filter(p => here.has(p) && !own.has(p) && !emptied[p])).toEqual([])
}, slow(300_000))

// The chief of staff, 16 Nov 2026: a series' card is its first part that has a picture, so a series whose first part has
// none still shows one; none only where no part has a picture.
test("a series' card is its first part that has a picture", () => {
  for (const lang of LANGS) for (const s of all[lang].series) {
    const parts = all[lang].guides.filter(g => g.video?.series?.id === s.id).sort((a, b) => a.video!.series!.position - b.video!.series!.position)
    const first = parts.find(g => guideImage(all[lang], g))
    expect(seriesImage(all[lang], parts)?.url, `${lang} ${s.id}`).toBe(first && guideImage(all[lang], first)?.url)
  }
}, slow(300_000))

// The chief of staff, 15 Nov 2026: a guide's head is chosen once and shows in every language, so the languages can't
// disagree. A language without the page the Vietnamese borrows shows none rather than another.
test('a guide shows the same head in every language as in Vietnamese, or none where the language lacks its page', () => {
  const vi = new Map(all.vi.guides.map(g => [g.id, guideImage(all.vi, g)?.url]))
  const differ: string[] = []
  for (const lang of LANGS) for (const g of all[lang].guides) {
    const head = guideImage(all[lang], g)?.url
    if (vi.has(g.id) && head !== undefined && head !== vi.get(g.id)) differ.push(`${lang} ${g.id}`)
  }
  expect(differ).toEqual([])
}, slow(300_000))

test("the discus guide opens on the discus, and the flowerhorn guide on the flowerhorn breed, in every language", () => {
  for (const lang of LANGS) {
    const c = all[lang]
    const head = (prefix: string) => { const g = c.guides.find(g => g.id.startsWith(prefix)); return g && { g, head: guideImage(c, g) } }
    const discus = head('aquatome-ca-di-phan-trang-')
    if (discus) expect(discus.head?.url, lang).toBe(own(discus.g)[0] ?? headOf(c.species.find(s => s.id === 'symphysodon-aequifasciatus')!.photos)?.url)
    const laHan = head('aquatome-nuoi-ca-la-han-')
    // The flowerhorn breed's head is held off cards (its head outside a card's crop): the guide shows the breed's next photo.
    if (laHan) expect(laHan.head?.url, lang).toBe(own(laHan.g)[0] ?? headOf(c.breeds.find(b => b.id === 'flowerhorn-cichlid')!.photos)?.url)
  }
}, slow(300_000))
