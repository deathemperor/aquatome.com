import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { CF, GENUS, knownNames, namedAs, namedOn, namedOrder, SPECIES, storedTitles, titledAs, type Named } from '../src/photo-named'

// The 30 heads on main whose source's words said "sp.", "spp." or "cf." (the chief of staff's rulings, 2026-11-14): each
// page's scientific name, the photo's address and its caption, as they were.
const THIRTY: [string, string, string, Named][] = [
  // Named only to the genus, as an undescribed form or as another fish.
  ['Colossoma macropomum', 'https://commons.wikimedia.org/wiki/File:Piaractus_sp,_Zoo_Leipzig_01.jpg', 'Piaractus sp., Zoo Leipzig', GENUS],
  ['Tropheops tropheops', 'https://commons.wikimedia.org/wiki/File:Tropheops_brooding.jpg', 'Tropheops spp. mouth brooding female, Thumbi West Island', GENUS],
  ['Uaru amphiacanthoides', 'https://commons.wikimedia.org/wiki/File:Uaru.jpg', 'Uaru sp.', GENUS],
  ['Corydoras melanotaenia', 'https://commons.wikimedia.org/wiki/File:Corydoras_sp._CW010.jpg', 'Nhóm cá chuột xanh vàng bơi trên nền sỏi trong bể', GENUS],
  ['Lepidocephalichthys hasselti', 'https://www.seriouslyfish.com/species/lepidocephalichthys-sp-le1', 'This undescribed species is rare in the trade.', GENUS],
  ['Ophthalmotilapia ventralis', 'https://commons.wikimedia.org/wiki/File:Ophthalmotilapia_sp._-_5287.jpg', 'Ophthalmotilapia in the Zoo Basel.', GENUS],
  ['Hemigrammus ulreyi', 'https://commons.wikimedia.org/wiki/File:Hemigrammus_ulreyi.JPG', 'Flaggensalmler (Hemigrammus ulreyi) o. Hyphessobrycon sp. "paraguay"', GENUS],
  ['Enteromius holotaenia', 'https://commons.wikimedia.org/wiki/File:Barbus_sp_line_(7003781859).jpg', 'Barbus sp., Barbus cf. holotaenia', GENUS],
  ['Botia rostrata', 'https://www.seriouslyfish.com/species/botia-rostrata', "Adult male of B. sp. 'Upper Brahmaputra'.", GENUS],
  // "cf.", but its source says the fish has what this species shouldn't: another fish (the chief of staff).
  ['Geophagus brachybranchus', 'https://www.seriouslyfish.com/species/geophagus-brachybranchus', 'Adult pair of G. cf. brachybranchus from Guyana. These match the description closely but appear to possess faint flank bars which this species should not have.', GENUS],
  // "cf.": the source isn't sure of the species.
  ['Badis badis', 'https://www.seriouslyfish.com/species/badis-badis', 'Male individual of Badis cf. badis from Buxa Tiger Reserve, Jalpaiguri district, Weat Bengal state, northern India.', CF],
  ['Eirmotus insignis', 'https://www.seriouslyfish.com/species/eirmotus-insignis', 'E. cf insignis from the ornamental trade.', CF],
  ['Hemiodus gracilis', 'https://commons.wikimedia.org/wiki/File:Hemiodopsis_cf_gracilis.jpg', 'Hemiodus cf gracilis', CF],
  ['Leporinus fasciatus', 'https://www.seriouslyfish.com/species/leporinus-fasciatus', 'Adult specimen of L. cf. fasciatus from the rio Negro, Brazil.', CF],
  ['Leptodoras cataniai', 'https://www.scotcat.com/doradidae/leptodoras_cataniai.htm', "Leptodoras cf. cataniai 'Nanay Form'", CF],
  ['Maylandia elegans', 'https://www.aquariumglaser.de/en/25-perchlike-fishes/25b-perchlike-fishes-2-cichlids-from-the-great-african-lakes/shell-dwelling-cichlids-from-lake-malawi-maylandia-cf-elegans-likoma/', '568352-maylandia-elegans-likoma-frau', CF],
  ['Moema hellneri', 'https://www.aquariumglaser.de/en/18-toothcarps-killis-and-livebearers/moema_hellneri_m_cf_ortegai__en/', '', CF],
  ['Pseudacanthicus leopardus', 'https://www.seriouslyfish.com/species/pseudacanthicus-cf-leopardus', 'Adult individual.', CF],
  ['Pseudohomaloptera leonardi', 'https://www.seriouslyfish.com/species/homaloptera-leonardi', 'H. cf. leonardi from the U.S. aquarium trade.', CF],
  ['Pseudohomaloptera sexmaculata', 'https://www.seriouslyfish.com/species/homaloptera-sexmaculata', 'H. cf. sexmaculata from the European aquarium trade.', CF],
  ['Rasbora dandia', 'https://www.seriouslyfish.com/species/rasbora-cf-dandia', 'R cf. dandia is normally sold as R. wilpita.', CF],
  ['Schistura balteata', 'https://www.seriouslyfish.com/species/schistura-cf-balteata', "Schistura sp. cf. balteata; 'pink' form.", CF],
  // This species: ScotCat's "Genus sp. epithet", a trade name, a shop's address with the epithet, a file code in capitals,
  // a sentence about the genus.
  ['Akysis ephippifer', 'https://www.scotcat.com/akysidae/akysis_ephippifer.htm', 'Akysis sp. ephippifer', SPECIES],
  ['Akysis varius', 'https://www.scotcat.com/akysidae/akysis_varius.htm', 'Akysis sp. varius', SPECIES],
  ['Boraras naevus', 'https://www.seriouslyfish.com/species/boraras-naevus', "This species has been traded as B. sp. 'micros' or 'red micros', B. sp. 'Petch Noi', B. sp. 'Thailand', B. sp. 'south Thailand' or 'strawberry rasbora'", SPECIES],
  ['Devario assamensis', 'https://www.seriouslyfish.com/species/devario-assamensis', "Specimen collected in northern West Bengal state, India. This population has been given the trade name D. sp. 'blood stripe'.", SPECIES],
  ['Lentipes ikeae', 'https://bwaquatics.com/products/lentipes-sp-ikeae', '', SPECIES],
  ['Schistura hypsiura', 'https://www.seriouslyfish.com/species/schistura-hypsiura', "This species has been traded as Schistura sp. 'super convict'.", SPECIES],
  ['Serrasalmus sanchezi', 'https://commons.wikimedia.org/wiki/File:SP_A0154.jpg', 'Serrasalmus sanchezi in the home aquaria', SPECIES],
  ['Vaillantella maassi', 'https://www.seriouslyfish.com/species/vaillantella-maassi', 'Vaillantella spp. are easily told apart from other loach genera by their unusually long dorsal fins.', SPECIES],
]

test.each(THIRTY)('%s: %s', (sci, sourceUrl, caption, want) => {
  expect(namedAs({ sourceUrl, caption }, { sci })).toBe(want)
})

test('a name elsewhere in a caption is another fish the sentence brings in, not the photo\'s subject', () => {
  const at = (sci: string, caption: string) => namedAs({ sourceUrl: 'https://www.seriouslyfish.com/species/x', caption }, { sci })
  expect(at('Hampala macrolepidota', 'Juveniles display a cryptic, vertically-barred patterning which may serve to conceal them among shoals of smaller Puntius spp.')).toBe(SPECIES)
  expect(at('Sewellia albisuera', "Ventral detail, a character which separates this species from S. sp. 'SEW01'.")).toBe(SPECIES)
  expect(at('Channa andrao', "Specimen from West Bengal state, northern India; this may have appeared in the trade as C. sp. 'real blue'.")).toBe(SPECIES)
  expect(at('Erromyzon sinensis', 'Erromyzon spp. typically possess four rostral barbels.')).toBe(SPECIES)
  expect(at('Lepidocephalichthys guntea', 'Lepidocephalichthys spp. do best when maintained in groups.')).toBe(SPECIES)
  // Its subject, after "of": the undescribed form.
  expect(at('Botia almorhae', "Adult female of B. sp. 'Teesta'.")).toBe(GENUS)
})

test("a page's own form, a genus's own page and a fish's own number are this fish", () => {
  const c = (sci: string, title: string, codes?: string[]) => namedAs({ sourceUrl: `https://commons.wikimedia.org/wiki/File:${title.replace(/ /g, '_')}.jpg` }, { sci, ...(codes ? { codes } : {}) })
  expect(c('Apistogramma hongsloi', 'Apistogramma hongsloi sp. "Red" 002')).toBe(SPECIES)
  expect(c('Cambarellus patzcuarensis', 'Cambarellus patzcuarensis sp. orange 2')).toBe(SPECIES)
  expect(c('Azolla', 'Azolla sp Palm Beach Gold Coast IMGP0005')).toBe(SPECIES)
  expect(c("Bucephalandra sp. 'Red'", 'Bucephalandra sp. Red 3')).toBe(SPECIES)
  expect(c("Bucephalandra sp. 'Red'", 'Bucephalandra sp. Degori')).toBe(GENUS)
  expect(c('Bucephalandra sp.', 'Bucephalandra sp. 4')).toBe(SPECIES)
  expect(namedAs({ sourceUrl: 'https://www.glaser.de/x', caption: 'Peckoltia sp. (L 134)' }, { sci: 'Peckoltia compta', codes: ['L134'] })).toBe(SPECIES)
  expect(namedAs({ sourceUrl: 'https://www.glaser.de/x', caption: 'Peckoltia sp. (L 134)' }, { sci: 'Peckoltia compta' })).toBe(GENUS)
  // "aff.": another fish close to this one.
  expect(c('Corydoras paleatus', 'Corydoras aff. paleatus')).toBe(GENUS)
})

test('a file named for another species the site has a page for is another fish; an old genus, a plant or this fish too is not', () => {
  const known = knownNames([{ scientificName: 'Betta raja' }, { scientificName: 'Betta anabatoides' }, { scientificName: 'Heros severus' }, { scientificName: 'Heros notatus' }, { scientificName: 'Apteronotus leptorhynchus' }, { scientificName: 'Esmaeilius persicus', synonyms: ['Aphanius persicus'] }])
  const at = (sci: string, sourceUrl: string, latin?: string[]) => namedAs({ sourceUrl }, { sci, known, ...(latin ? { latin } : {}) })
  expect(at('Betta raja', 'https://bwaquatics.com/products/betta-anabatoides-wild-type-bettas-1')).toBe(GENUS)
  // The digits a file's name runs on with ("Heros_notatus01") don't hide it.
  expect(at('Heros severus', 'https://commons.wikimedia.org/wiki/File:Heros_notatus01.jpg')).toBe(GENUS)
  expect(at('Apteronotus macrostomus', 'https://commons.wikimedia.org/wiki/File:Apteronotus_leptorhynchus_A._macrostomus_2.jpg')).toBe(SPECIES)
  expect(at('Aphanius persicus', 'https://www.seriouslyfish.com/species/esmaeilius-persicus', ['Esmaeilius persicus'])).toBe(SPECIES)
  // A plant in a fish's tank: the fish's names are the species' alone.
  expect(namedAs({ sourceUrl: 'https://commons.wikimedia.org/wiki/File:Anubias_barteri_with_a_betta.jpg' }, { sci: 'Betta raja', known: knownNames([{ scientificName: 'Betta raja' }]) })).toBe(SPECIES)
})

const ph = (url: string, words: string, o: { generated?: boolean } = {}) => ({ url, sourceUrl: `https://commons.wikimedia.org/wiki/File:${words.replace(/ /g, '_')}.jpg`, ...(o.generated ? { generated: true } : {}) })
const sci = { sci: 'Colossoma macropomum' }
const cls = (p: { sourceUrl?: string; caption?: string }) => namedAs(p, sci)

test('a genus-only head goes behind a passing photo named to the species, "cf." between, AI pictures last, and twice changes nothing', () => {
  const genus = ph('g', 'Piaractus sp Zoo'), cf = ph('c', 'Colossoma cf macropomum'), own = ph('o', 'Colossoma macropomum 1'), other = ph('x', 'Colossoma macropomum 2'), ai = ph('ai', 'Colossoma macropomum', { generated: true })
  const passes = (p: { url: string }) => p.url !== 'x'
  const once = namedOrder([genus, cf, other, own, ai], cls, passes)
  expect(once.map(p => p.url)).toEqual(['x', 'o', 'c', 'g', 'ai'])
  expect(namedOrder(once, cls, passes)).toEqual(once)
})

test('where nothing named to the species passes, "cf." isn\'t held back; where nothing passes at all, nothing moves', () => {
  const genus = ph('g', 'Piaractus sp Zoo'), cf = ph('c', 'Colossoma cf macropomum'), own = ph('o', 'Colossoma macropomum 1')
  expect(namedOrder([genus, cf, own], cls, p => p.url !== 'o').map(p => p.url)).toEqual(['c', 'o', 'g'])
  expect(namedOrder([genus, own], cls, () => false).map(p => p.url)).toEqual(['g', 'o'])
  // A page's only photo stays.
  expect(namedOrder([genus], cls, () => true).map(p => p.url)).toEqual(['g'])
})

test("the source's description naming this species outranks a file's name naming another (the chief of staff, 2026-11-14); our own Vietnamese captions aren't the source's words", () => {
  const known = knownNames([{ scientificName: 'Heros severus' }, { scientificName: 'Heros notatus' }])
  const at = (sci: string, title: string, caption: string) => namedAs({ sourceUrl: `https://commons.wikimedia.org/wiki/File:${title}.jpg`, caption }, { sci, known })
  expect(at('Colossoma macropomum', 'Piaractus_sp,_Zoo', 'Schwarzer Pacu (Colossoma macropomum), Tierpark Hellabrunn')).toBe(SPECIES)
  expect(at('Heros severus', 'Heros_notatus01', 'H. severus, adult male')).toBe(SPECIES)
  // Not where the description has its own "sp.", "cf." or doubt, or names it only further on.
  expect(at('Colossoma macropomum', 'Piaractus_sp,_Zoo', 'Colossoma macropomum or Piaractus sp.')).toBe(GENUS)
  expect(at('Ophthalmotilapia ventralis', 'Ophthalmotilapia_sp._-_5287', 'Ophthalmotilapia in the Zoo Basel. A label gave Ophthalmotilapia ventralis but I am unsure of that.')).toBe(GENUS)
  expect(at('Heros severus', 'Heros_notatus01', 'Heros severus, though I am unsure of that')).toBe(GENUS)
  // A second read (2026-11-14) wrote captions that name this fish without saying the photo shows it: a passing mention,
  // a denial, a trade name, a hedge in capitals or words, another fish beside it, or an initial another page shares.
  // None is plain enough to outrank the file's name.
  const piaractus = (caption: string) => at('Colossoma macropomum', 'Piaractus_sp,_Zoo', caption)
  for (const caption of [
    'Not Colossoma macropomum', 'Unlike Colossoma macropomum this fish has a red belly', 'Misidentified as Colossoma macropomum',
    'Adult male of Piaractus brachypomus. Kept in the company of Colossoma macropomum.',
    'Juveniles of Betta splendens conceal themselves among shoals of Colossoma macropomum', 'Sold as Colossoma macropomum',
    'cf. Colossoma macropomum', 'aff. Colossoma macropomum', 'cf. C. macropomum', 'Colossoma macropomum cf. Piaractus',
    'sp. Colossoma macropomum', 'Colossoma macropomum?', 'Probably Colossoma macropomum', 'Possibly Colossoma macropomum',
    'Perhaps Colossoma macropomum', 'Colossoma macropomum, I think', 'Colossoma macropomum, identification uncertain',
    'Piaractus brachypomus juvenile with Colossoma macropomum',
  ]) expect(piaractus(caption), caption).toBe(GENUS)
  expect(at('Heros severus', 'Heros_notatus01', 'Heros notatus, or possibly H. severus')).toBe(GENUS)
  // Another fish the site has a page for, named in full or by its genus: the description isn't about this one alone.
  expect(at('Heros severus', 'Heros_notatus01', 'Heros severus beside a Heros notatus')).toBe(GENUS)
  const cory = (caption: string) => namedAs({ sourceUrl: 'https://commons.wikimedia.org/wiki/File:Copella_sp.jpg', caption }, { sci: 'Corydoras nattereri', known: knownNames([{ scientificName: 'Corydoras nattereri' }, { scientificName: 'Copella nattereri' }]) })
  expect(cory('C. nattereri, adult')).toBe(GENUS)
  expect(cory('Corydoras nattereri, adult')).toBe(SPECIES)
  // A caption the album step wrote in Vietnamese: the file's name decides.
  expect(at('Ophthalmotilapia ventralis', 'Ophthalmotilapia_sp._-_5289', 'Cá Ophthalmotilapia ventralis màu vàng ô liu bơi trong bể thủy sinh')).toBe(GENUS)
  expect(at('Heros severus', 'Heros_notatus01', 'Cá severus đực màu tím ánh xanh, đốm đen')).toBe(GENUS)
})

test("a source page's own title stands for its address where it says which fish it is (the chief of staff, 2026-11-14: five heads were counted as another fish by an old or copied address)", () => {
  const known = knownNames(['Betta raja', 'Betta anabatoides', 'Parosphromenus parvulus', 'Parosphromenus linkei', 'Schismatogobius ampluvinculus', 'Stiphodon ornatus', 'Esmaeilius persicus', 'Aphanius farsicus', 'Moema hellneri', 'Annamia thuathienensis'].map(scientificName => ({ scientificName })))
  const at = (sci: string, sourceUrl: string, stored?: string, caption = '') => namedAs({ sourceUrl, caption }, { sci, known }, stored)
  // The five, as main had them on 14 Nov: the address alone said another fish or "cf."; the page's title says ours.
  expect(at('Betta raja', 'https://bwaquatics.com/products/betta-anabatoides-wild-type-bettas-1')).toBe(GENUS)
  expect(at('Betta raja', 'https://bwaquatics.com/products/betta-anabatoides-wild-type-bettas-1', 'Betta Raja | Wild Type Bettas – BWAquatics')).toBe(SPECIES)
  expect(at('Parosphromenus parvulus', 'https://bwaquatics.com/products/parosphromenus-linkei-9g6xs-y9399', 'Parosphromenus Parvulus – BWAquatics')).toBe(SPECIES)
  expect(at('Schismatogobius ampluvinculus', 'https://bwaquatics.com/products/stiphodon-ornatus-copy', 'Schismatogobius ampluvinculus (Micro Dragon Goby) – BWAquatics')).toBe(SPECIES)
  expect(at('Esmaeilius persicus', 'https://www.seriouslyfish.com/species/aphanius-farsicus', 'Esmaeilius persicus (Farsi Toothcarp) · Seriously Fish', "Adult male specimen in spawning condition; 'Lake Maharlu 1,2' population.")).toBe(SPECIES)
  expect(at('Moema hellneri', 'https://www.aquariumglaser.de/en/18-toothcarps-killis-and-livebearers/moema_hellneri_m_cf_ortegai__en/')).toBe(CF)
  expect(at('Moema hellneri', 'https://www.aquariumglaser.de/en/18-toothcarps-killis-and-livebearers/moema_hellneri_m_cf_ortegai__en/', 'Moema hellneri - Aquarium Glaser GmbH')).toBe(SPECIES)
  // The other way: a plain address whose page's own title says "cf." (Seriously Fish's "Annamia cf. thuathienensis").
  expect(at('Annamia thuathienensis', 'https://www.seriouslyfish.com/species/annamia-thuathienensis', 'Annamia cf. thuathienensis · Seriously Fish')).toBe(CF)
  // A title that names no fish leaves the address to decide; a caption still counts as before.
  expect(at('Betta raja', 'https://bwaquatics.com/products/betta-anabatoides-wild-type-bettas-1', 'Wild Type Bettas – BWAquatics')).toBe(GENUS)
  expect(at('Esmaeilius persicus', 'https://www.seriouslyfish.com/species/aphanius-farsicus', 'Esmaeilius persicus (Farsi Toothcarp) · Seriously Fish', "Adult male of A. sp. 'Maharlu'.")).toBe(GENUS)
})

test("the stored title is read from the engine's copy of the source page, only where the copy is that address's, and through namedOn", async () => {
  const root = await mkdtemp(join(tmpdir(), 'named-titles-'))
  await mkdir(join(root, 'sources/bwaquatics'), { recursive: true })
  await mkdir(join(root, 'sources/glaser'), { recursive: true })
  await writeFile(join(root, 'sources/bwaquatics/products-betta-anabatoides-wild-type-bettas-1.md'), '---\nurl: https://bwaquatics.com/products/betta-anabatoides-wild-type-bettas-1\ntitle: Betta Raja | Wild Type Bettas – BWAquatics\n---\n\nText.\n')
  await writeFile(join(root, 'sources/glaser/en-moema-hellneri-en.md'), '---\nurl: https://www.aquariumglaser.de/en/moema_hellneri_en/\ntitle: Moema hellneri (= M. cf. ortegai) - Aquarium Glaser GmbH\n---\n')
  const titles = storedTitles(join(root, 'sources'))
  expect(titles({ source: 'bwaquatics', sourceUrl: 'https://bwaquatics.com/products/betta-anabatoides-wild-type-bettas-1' })).toBe('Betta Raja | Wild Type Bettas – BWAquatics')
  // A former name in brackets is left out; a trailing slash on either address is the same address.
  expect(titles({ source: 'glaser', sourceUrl: 'https://www.aquariumglaser.de/en/moema_hellneri_en' })).toBe('Moema hellneri - Aquarium Glaser GmbH')
  // No copy, another address's copy, or a Commons file: none.
  expect(titles({ source: 'bwaquatics', sourceUrl: 'https://bwaquatics.com/products/nothing-here' })).toBeUndefined()
  expect(titles({ sourceUrl: 'https://bwaquatics.com/products/betta-anabatoides-wild-type-bettas-1' })).toBeUndefined()
  expect(titles({ source: 'bwaquatics', sourceUrl: 'https://commons.wikimedia.org/wiki/File:Betta_anabatoides.jpg' })).toBeUndefined()
  await writeFile(join(root, 'sources/bwaquatics/products-moved.md'), '---\nurl: https://bwaquatics.com/products/other\ntitle: Betta Raja\n---\n')
  expect(titles({ source: 'bwaquatics', sourceUrl: 'https://bwaquatics.com/products/moved' })).toBeUndefined()
  // namedOn reads them beside content/.
  for (const [id, sci] of [['betta-raja', 'Betta raja'], ['betta-anabatoides', 'Betta anabatoides']] as const) {
    await mkdir(join(root, 'content/species', id), { recursive: true })
    await writeFile(join(root, 'content/species', id, 'entity.json'), JSON.stringify({ scientificName: sci, photos: [] }))
  }
  const on = await namedOn(join(root, 'content'))
  expect(on('betta-raja')({ source: 'bwaquatics', sourceUrl: 'https://bwaquatics.com/products/betta-anabatoides-wild-type-bettas-1' })).toBe(SPECIES)
})

test("the second and third reads' captions that don't plainly say the photo shows this fish (2026-11-14), and a genus typed with a capital I", () => {
  const known = knownNames(['Colossoma macropomum', 'Piaractus brachypomus', 'Corydoras elegans', 'Clarias batrachus'].map(scientificName => ({ scientificName })))
  const at = (sci: string, title: string, caption: string) => namedAs({ sourceUrl: `https://commons.wikimedia.org/wiki/File:${title}.jpg`, caption }, { sci, known })
  for (const caption of ["This isn't Colossoma macropomum", 'Similar to Colossoma macropomum', 'Rather than Colossoma macropomum', 'Instead of Colossoma macropomum', 'c.f. Colossoma macropomum', 'Colossoma macropomum. Piaractus'])
    expect(at('Colossoma macropomum', 'Piaractus_sp', caption), caption).toBe(GENUS)
  // A plain description whose name in brackets ends the sentence.
  expect(at('Corydoras elegans', 'Corydoras_sp', 'The Elegant corydoras (Corydoras elegans).')).toBe(SPECIES)
  expect(at('Clarias batrachus', '小丑武士_CIarias_sp._-_panoramio', '')).toBe(GENUS)
})

// The chief of staff, 16 Nov: Adolfo's cory and Corydoras duplicareus both opened on one comparison figure of the two, and
// Botia histrionica on one with B. kubotai beside it. A description naming another fish the site has a page for, in full or
// by an initial only it shares, ranks the photo as another fish's, so it goes behind one named to the species.
test('a description naming another species the site has a page for beside this one ranks the photo as another fish', () => {
  const known = knownNames(['Corydoras adolfoi', 'Corydoras duplicareus', 'Botia histrionica', 'Botia kubotai', 'Botia almorhae'].map(scientificName => ({ scientificName })))
  const at = (sci: string, caption: string, sourceUrl = 'https://www.seriouslyfish.com/species/x') => namedAs({ sourceUrl, caption }, { sci, known })
  const figure = 'Typical colour pattern of Corydoras duplicareus (left) vs. C. adolfoi (right), although the differences are not always as pronounced.'
  expect(at('Corydoras adolfoi', figure)).toBe(GENUS)
  expect(at('Corydoras duplicareus', figure)).toBe(GENUS)
  expect(at('Botia histrionica', 'In this subadult the vertical body bars have started to anastomose/break up. Pictured with a younger conspecific (right) and B. kubotai (left).')).toBe(GENUS)
  // This fish alone, by its own name or a synonym, beside a fish the site has no page for, or another fish as a trade name: as before.
  expect(at('Corydoras adolfoi', 'A single Corydoras adolfoi.')).toBe(SPECIES)
  expect(namedAs({ sourceUrl: 'https://www.seriouslyfish.com/species/x', caption: 'Corydoras adolfoi, adult' }, { sci: 'Hoplisoma adolfoi', latin: ['Corydoras adolfoi'], known })).toBe(SPECIES)
  expect(at('Corydoras adolfoi', 'Corydoras adolfoi, Corydoras imitator')).toBe(SPECIES)
  expect(at('Botia histrionica', 'Botia histrionica, often sold as Botia kubotai')).toBe(SPECIES)
  // A name the sentence only brings in, not joined to the picture (the reviewer of #1515), and any name on a genus's own page.
  const barbs = knownNames(['Pethia conchonius', 'Pethia ticto', 'Apistogramma cacatuoides', 'Apistogramma agassizii', 'Echinodorus bleheri'].map(scientificName => ({ scientificName })))
  const on = (sci: string, caption: string) => namedAs({ sourceUrl: 'https://www.seriouslyfish.com/species/x', caption }, { sci, known: barbs })
  expect(on('Pethia conchonius', 'Male Pethia conchonius in breeding colour; the similar Pethia ticto has a second spot.')).not.toBe(GENUS)
  expect(on('Apistogramma agassizii', 'Male Apistogramma agassizii, which differs from A. cacatuoides in its tail.')).not.toBe(GENUS)
  expect(on('Pethia conchonius', 'Pethia conchonius with Pethia ticto')).toBe(GENUS)
  // Either way round, and in a list: the fish named first, joined to this one's name after it, is in the picture too (the
  // reader of #1515).
  expect(on('Pethia ticto', 'Pethia conchonius with Pethia ticto')).toBe(GENUS)
  expect(at('Corydoras adolfoi', 'Corydoras duplicareus and C. adolfoi')).toBe(GENUS)
  expect(at('Botia almorhae', 'Botia histrionica, B. kubotai and B. almorhae')).toBe(GENUS)
  expect(at('Botia histrionica', 'Botia histrionica, B. kubotai and B. almorhae')).toBe(GENUS)
  expect(on('Echinodorus', 'Echinodorus bleheri and Echinodorus bleheri')).not.toBe(GENUS)
})

test("the source's own description, kept beside our caption from the album step's intake, is read before our caption (the chief of staff, 2026-11-14)", () => {
  const known = knownNames(['Pseudoplatystoma fasciatum', 'Pseudoplatystoma tigrinum'].map(scientificName => ({ scientificName })))
  const photo = { sourceUrl: 'https://commons.wikimedia.org/wiki/File:Pseudoplatystoma_tigrinum1.jpg', caption: 'Cá da trơn mũi xẻng sọc bơi trong nước, râu dài' }
  const page = { sci: 'Pseudoplatystoma fasciatum', known }
  // Without it, our Vietnamese caption says nothing and the file's name names another fish.
  expect(namedAs(photo, page)).toBe(GENUS)
  expect(namedAs({ ...photo, sourceCaption: 'Tiger sorubim Pseudoplatystoma fasciatum' }, page)).toBe(SPECIES)
  // It counts as the source's words, hedges and all.
  expect(namedAs({ ...photo, sourceCaption: 'Possibly Pseudoplatystoma fasciatum' }, page)).toBe(GENUS)
})

test("a source page's title says whether it is about the fish it was filed under, its look-alike, or another name of its genus (18 Dec 2026)", () => {
  const TITLES: [string, string, 0 | 1 | 2, string?][] = [
    ['Schistura balteata', 'Schistura balteata (Sumo Loach) · Seriously Fish', 0],
    ['Schistura balteata', 'Schistura cf. balteata (Sumo Loach II) · Seriously Fish', 2],
    ['Lepidocephalichthys hasselti', "Lepidocephalichthys sp. 'LE1' (Vietnamese Marbled Hog-faced Loach) · Seriously Fish", 2],
    ['Satanoperca jurupari', 'Satanoperca sp. aff. jurupari "Tapajos" - Aquarium Glaser GmbH', 2],
    ['Biotoecus opercularis', 'Biotoecus sp. „Tapajos – New“ - Aquarium Glaser GmbH', 2],
    ['Crenicichla regani', 'Crenicichla sp. "regani-Orinoco" - Aquarium Glaser GmbH', 2],
    // GBIF counts it as Ctenopoma kingsleyae; Glaser has a page for each.
    ['Ctenopoma kingsleyae', 'Ctenopoma breviventrale - Aquarium Glaser GmbH', 1],
    ['Ctenopoma kingsleyae', 'Ctenopoma kingsleyae - Aquarium Glaser GmbH', 0],
    // An old name, a slip in it, or no Latin name: the same fish.
    ['Sahyadria denisonii', 'Barbus denisonii - Aquarium Glaser GmbH', 0],
    ['Sahyadria denisonii', 'Phantastic wild collected Sahyadria denisionii from Karnataka! - Aquarium Glaser GmbH', 0],
    ['Epalzeorhynchos frenatus', 'Epalzeorhynchos frenatum (Rainbow Shark) · Seriously Fish', 0],
    ['Danio choprae', 'Danio choprai - Aquarium Glaser GmbH', 0],
    ['Formosania lacustre', 'Formosania lacustris (Tasseled-mouth Loach) · Seriously Fish', 0],
    ['Myloplus schomburgkii', 'Myloplus (formerly: Myleus) schomburgkii - Aquarium Glaser GmbH', 0],
    ['Apistogramma mendezi', 'Apistogramma paucisquamis and A. mendezi - Aquarium Glaser GmbH', 0],
    ['Nematobrycon palmeri', 'Emperor tetras in show size arrived - Aquarium Glaser GmbH', 0],
    // Its name beside a form's, or beside the trade name it had.
    ['Ancistrus patronus', 'Ancistrus patronus and Ancistrus sp. "Rio Tocantins" - Aquarium Glaser GmbH', 0],
    ['Auchenoglanis biscutatus', 'Auchenoglanis sp. Niger (A. biscutatus) - Aquarium Glaser GmbH', 0],
    // A trade name that repeats the epithet isn't the fish's Latin name, and doesn't outweigh the "cf.".
    ['Hypostomus cochliodon', 'Hypostomus cf. cochliodon (Spotted Cochliodon) · Seriously Fish', 2, 'L50'],
    // The L number on our record: before a look-alike without it, after a page that gives the species plainly.
    ['Acanthicus hystrix', 'Acanthicus sp. L155 Furo Maguari - Aquarium Glaser GmbH', 1, 'L155'],
    ['Acanthicus hystrix', 'Acanthicus sp. L155 Furo Maguari - Aquarium Glaser GmbH', 2, 'L200'],
    ['Squaliforma emarginata', 'Aphanotorulus sp. L11 - Aquarium Glaser GmbH', 1, 'L11, L35, L108, L116'],
    ['Baryancistrus beggini', 'L 239, Ancistrinae gen. sp. Blue - Aquarium Glaser GmbH', 1, 'L239'],
    ['Pseudacanthicus leopardus', 'Pseudacanthicus cf. leopardus: L 114 big and small - Aquarium Glaser GmbH', 1, 'L114'],
    ['Pseudacanthicus leopardus', 'Pseudacanthicus leopardus LDA7 - Aquarium Glaser GmbH', 0, 'L114'],
    // No copy of the page is kept: nothing is known against it.
    ['Nematobrycon palmeri', '', 0],
  ]
  for (const [sci, title, is, record] of TITLES) expect(titledAs(title, sci, record), `${title} on ${sci}`).toBe(is)
})
