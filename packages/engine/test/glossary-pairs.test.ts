import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { pairCheck, speciesPages, type SpeciesPage } from '../src/glossary-pairs'

// The chief of staff's ruling of 22 Nov 2026, way (b): "page name (scientific name)" at an entry's first mention of a fish
// or plant with a page, the scientific name exactly as the page stores it, then the page name alone; the pair checked
// exactly by code. The pages below are main's as of 18 Dec 2026.
const PAGES: SpeciesPage[] = [
  { name: 'Cá neon Việt Nam', scientific: 'Tanichthys micagemmae' },
  { name: 'Cá neon xanh', scientific: 'Paracheirodon innesi' },
  { name: 'Cá betta (cá xiêm)', scientific: 'Betta splendens' },
  { name: 'Cá rồng châu Á', scientific: 'Scleropages formosus' },
  { name: 'Tép bee', scientific: 'Caridina cantonensis' },
  { name: 'Cá Abbottina rivularis', scientific: 'Abbottina rivularis' },
  { name: 'Cây crinum calamistratum', scientific: 'Crinum calamistratum' },
  { name: 'Cryptocoryne willisii', scientific: 'Cryptocoryne x willisii' },
]
const entry = (body: string, definition = 'Đặc hữu là loài chỉ sống ở một vùng.') => ({ definition, body })

test('a pair is the page\'s name and its scientific name exactly; the fact check is told it, and a page\'s name alone means it after', () => {
  const r = pairCheck(entry('<p>Cá neon Việt Nam (Tanichthys micagemmae) chỉ được biết ở một vùng.</p><p>Cá neon Việt Nam cần nước sạch.</p>'), PAGES)
  expect(r).toEqual({ notes: [], pairs: ['Cá neon Việt Nam = Tanichthys micagemmae'] })
  // Mid-sentence a page's name starts in lower case; a scientific name in italics is read as plain text.
  expect(pairCheck(entry('<p>Một loài như cá neon Việt Nam (<em>Tanichthys micagemmae</em>) chỉ sống ở đó.</p>'), PAGES).pairs).toEqual(['Cá neon Việt Nam = Tanichthys micagemmae'])
  // A page name with its own bracket takes its first part.
  expect(pairCheck(entry('<p>Cá betta (Betta splendens) sống ở ruộng lúa.</p>'), PAGES)).toEqual({ notes: [], pairs: ['Cá betta = Betta splendens'] })
  // No pair, nothing to tell: the reads judge the entry as they did.
  expect(pairCheck(entry('<p>Cá neon Việt Nam cần nước sạch.</p>'), PAGES)).toEqual({ notes: [], pairs: [] })
})

test('another page\'s name, or one of its other names, beside a scientific name stops; so does a scientific name not as the page stores it', () => {
  // The neon tetra's page name on the Vietnamese neon's scientific name.
  const wrong = pairCheck(entry('<p>Cá neon xanh (Tanichthys micagemmae) chỉ được biết ở một vùng.</p>'), PAGES)
  expect(wrong.notes).toEqual(['Rule 6: "Cá neon xanh (Tanichthys micagemmae)": the site\'s page for Tanichthys micagemmae is named "Cá neon Việt Nam": write "Cá neon Việt Nam (Tanichthys micagemmae)" at its first mention, then "Cá neon Việt Nam" alone.'])
  expect(wrong.pairs).toEqual([])
  // The arowana's other names are its forms' (the chief of staff, 22 Nov 2026): one of them beside the species' name stops.
  expect(pairCheck(entry('<p>Cá rồng huyết long (Scleropages formosus) cần bể lớn.</p>'), PAGES).notes).toEqual(['Rule 6: "Cá rồng huyết long (Scleropages formosus)": the site\'s page for Scleropages formosus is named "Cá rồng châu Á": write "Cá rồng châu Á (Scleropages formosus)" at its first mention, then "Cá rồng châu Á" alone.'])
  // So does the Red Bee's strain name beside the species' (the chief of staff's second case).
  expect(pairCheck(entry('<p>Tép red bee (Caridina cantonensis) cần nước mềm.</p>'), PAGES).notes).toHaveLength(1)
  // A page's own bracket is no part of the pair.
  expect(pairCheck(entry('<p>Cá betta (cá xiêm) (Betta splendens) sống ở ruộng lúa.</p>'), PAGES).notes).toHaveLength(1)
  // Not as stored: a synonym, a lower-case genus, "×" for the stored "x", an English name in the brackets.
  const as = (body: string) => pairCheck(entry(body), PAGES).notes
  expect(as('<p>Cá neon xanh (Hyphessobrycon innesi) sống thành đàn.</p>')).toEqual(['Rule 6: "Cá neon xanh (Hyphessobrycon innesi)": the page "Cá neon xanh" stores its scientific name as "Paracheirodon innesi": write "Cá neon xanh (Paracheirodon innesi)", the scientific name exactly as the page stores it.'])
  expect(as('<p>Cá neon xanh (paracheirodon innesi) sống thành đàn.</p>')).toHaveLength(1)
  expect(as('<p>Cá neon xanh (Neon tetra) sống thành đàn.</p>')).toHaveLength(1)
  expect(as('<p>Cá Neon xanh (Paracheirodon innesi) sống thành đàn.</p>')).toHaveLength(1)
  expect(as('<p>Cryptocoryne willisii (Cryptocoryne × willisii) mọc chậm.</p>')).toEqual(['Rule 6: "Cryptocoryne willisii (Cryptocoryne × willisii)": the page "Cryptocoryne willisii" stores its scientific name as "Cryptocoryne x willisii": write "Cryptocoryne willisii (Cryptocoryne x willisii)", the scientific name exactly as the page stores it.'])
  // A page whose name holds its scientific name needs no pair, so a Latin bracket after it is not judged.
  expect(as('<p>Cá Abbottina rivularis (Abbottina rivularis rivularis) ăn tạp.</p>')).toEqual([])
  // Vietnamese words in brackets, a single word or a list are no pair.
  expect(as('<p>Cá neon xanh (thường gọi là neon) sống thành đàn.</p><p>Cá neon xanh (Paracheirodon innesi và Paracheirodon axelrodi).</p>')).toEqual([])
})

test('a page\'s name before its pair, and a pair written twice, are advice, never a stop; headings and pointers don\'t count', () => {
  const r = pairCheck(entry('<p>Cá neon Việt Nam sống ở suối.</p><p>Cá neon Việt Nam (Tanichthys micagemmae) chỉ được biết ở một vùng.</p><p>Một tiệm ghi cá neon Việt Nam (Tanichthys micagemmae) dễ nuôi.</p>'), PAGES)
  expect(r.notes).toEqual([
    'Rule 16: "Cá neon Việt Nam (Tanichthys micagemmae)" again: after its first mention, write "Cá neon Việt Nam" alone.',
    'Rule 16: "Cá neon Việt Nam" stands in "Cá neon Việt Nam sống ở suối." before "Cá neon Việt Nam (Tanichthys micagemmae)": write the pair at its first mention outside headings, and "Cá neon Việt Nam" alone after it.',
  ])
  // Still told: the pair holds.
  expect(r.pairs).toEqual(['Cá neon Việt Nam = Tanichthys micagemmae'])
  // Earlier in the pair's own sentence.
  expect(pairCheck(entry('<p>Cá neon Việt Nam, tức cá neon Việt Nam (Tanichthys micagemmae), sống ở suối.</p>'), PAGES).notes).toHaveLength(1)
  // A heading, and a sentence the house forms pass, aren't a first mention.
  const pointer = 'Xem thêm Cá neon Việt Nam.'
  expect(pairCheck(entry(`<h3>Cá neon Việt Nam</h3><p>${pointer}</p><p>Cá neon Việt Nam (Tanichthys micagemmae) sống ở suối.</p>`), PAGES, t => t === pointer).notes).toEqual([])
  // A page named by its Latin name needs no pair, wherever it stands ("Cây crinum calamistratum" too, its genus in lower case).
  expect(pairCheck(entry('<p>Cá Abbottina rivularis sống ở suối.</p><p>Cá Abbottina rivularis ăn tạp.</p><p>Cây crinum calamistratum mọc ở sông.</p>'), PAGES).notes).toEqual([])
  // Every note here is advice: the rule number says so (RULE_SIDE, glossary-entry.ts).
  expect(r.notes.every(n => n.startsWith('Rule 16:'))).toBe(true)
})

test('a name or a scientific name two pages share is told to no read', () => {
  const twins: SpeciesPage[] = [...PAGES, { name: 'Cá neon Việt Nam', scientific: 'Tanichthys albonubes' }, { name: 'Cá rồng xanh', scientific: 'Scleropages formosus' }]
  expect(pairCheck(entry('<p>Cá neon Việt Nam (Tanichthys micagemmae) sống ở suối.</p>'), twins)).toEqual({ notes: [], pairs: [] })
  expect(pairCheck(entry('<p>Cá rồng châu Á (Scleropages formosus) cần bể lớn.</p>'), twins)).toEqual({ notes: [], pairs: [] })
  // A shared scientific name still takes only one of its pages' names.
  expect(pairCheck(entry('<p>Cá rồng huyết long (Scleropages formosus) cần bể lớn.</p>'), twins).notes).toHaveLength(1)
})

test('the pages are every species and plant page with a scientific name, as stored', async () => {
  const root = await mkdtemp(join(tmpdir(), 'aq-glossary-pairs-'))
  const page = async (kind: string, id: string, name: string, scientificName?: string) => {
    await mkdir(join(root, 'content', kind, id), { recursive: true })
    await writeFile(join(root, 'content', kind, id, 'vi.json'), JSON.stringify({ name }))
    await writeFile(join(root, 'content', kind, id, 'entity.json'), JSON.stringify(scientificName ? { scientificName } : {}))
  }
  await page('species', 'tanichthys-micagemmae', 'Cá neon Việt Nam', 'Tanichthys micagemmae ')
  await page('plants', 'crinum-calamistratum', 'Cây crinum calamistratum', 'Crinum calamistratum')
  await page('species', 'no-name', 'Cá chưa rõ')
  expect(await speciesPages(root)).toEqual([{ name: 'Cá neon Việt Nam', scientific: 'Tanichthys micagemmae' }, { name: 'Cây crinum calamistratum', scientific: 'Crinum calamistratum' }])
})

// The outside read of #1958 (18 Dec 2026), each on main's real pages.
const PLANTS: SpeciesPage[] = [
  { name: 'Bucephalandra lá tròn', scientific: 'Bucephalandra sp. Round Leaf' },
  { name: 'Rêu lửa', scientific: "Taxiphyllum sp. 'Flame Moss'" },
  { name: 'Cây Monte Carlo', scientific: "Micranthemum tweediei 'Monte Carlo'" },
  { name: 'Cây Vallisneria', scientific: 'Vallisneria sp.' },
  { name: 'Vallisneria (cỏ lươn)', scientific: 'Vallisneria' },
  { name: 'Cây tiền xu bò (Creeping Jenny)', scientific: 'Lysimachia nummularia' },
  { name: 'Cá barb Đài Loan', scientific: 'Puntius' },
]
const stops = (body: string, pages = [...PAGES, ...PLANTS]) => pairCheck(entry(body), pages).notes.filter(n => n.startsWith('Rule 6:')).length

test('a scientific name with "sp." or a cultivar is read whole: a right pair is told, a wrong one stops', () => {
  expect(pairCheck(entry('<p>Bucephalandra lá tròn (Bucephalandra sp. Round Leaf) mọc chậm trên lũa.</p><p>Bucephalandra lá tròn ưa bóng râm.</p>'), PLANTS)).toEqual({ notes: [], pairs: ['Bucephalandra lá tròn = Bucephalandra sp. Round Leaf'] })
  expect(stops('<p>Rêu lửa (Bucephalandra sp. Round Leaf) mọc chậm.</p>')).toBe(1)
  expect(stops('<p>Rêu lửa (Taxiphyllum sp. Flame Moss) ưa mát.</p>')).toBe(1)
  expect(stops('<p>Cây Monte Carlo (Micranthemum sp. "Monte Carlo") bò sát nền.</p>')).toBe(1)
  expect(stops('<p>Cây Monte Carlo (Micranthemum tweediei "Monte Carlo") bò sát nền.</p>')).toBe(1)
  expect(stops('<p>Cây Monte Carlo (Micranthemum \'Monte Carlo\') cần sáng.</p>')).toBe(1)
})

test('a cut genus, a wrong capital with a synonym, a pair in quotes and a longer page\'s name stop; a gloss, a place or a reading doesn\'t', () => {
  expect(stops('<p>Cá neon xanh (P. innesi) sống thành đàn.</p>')).toBe(1)
  expect(stops('<p>Cá Neon xanh (Hyphessobrycon innesi) ưa nước mềm.</p>')).toBe(1)
  expect(stops('<p>Một tiệm gọi là "cá neon xanh (Neon tetra)".</p>')).toBe(1)
  expect(stops('<p>Cây Vallisneria (Vallisneria) mọc nhanh.</p>')).toBe(1)
  for (const b of ['con non', 'Rio Negro', 'pH 6', 'đực', '3 cm']) expect(stops(`<p>Cá neon xanh (${b}) sống thành đàn.</p>`), b).toBe(0)
  // A page's own bracket, as saved entries write it, and a genus after a group's words are no break.
  expect(stops('<p>Cá betta (cá xiêm) và cây tiền xu bò (Creeping Jenny) dễ nuôi.</p>')).toBe(0)
  expect(stops('<p>Nhiều loài cá đòng đong (Puntius) bơi theo đàn.</p>')).toBe(0)
})

test('a page whose name holds its scientific name is never asked for a pair', () => {
  expect(pairCheck(entry('<p>Cỏ lươn (Vallisneria) mọc nhanh.</p><p>Cá đục (Abbottina rivularis) ăn tạp.</p>'), [...PAGES, ...PLANTS]).notes).toEqual(['Rule 6: "Cá đục (Abbottina rivularis)": the site\'s page for Abbottina rivularis is named "Cá Abbottina rivularis": write "Cá Abbottina rivularis", with no brackets: the name holds its scientific name.'])
  expect(pairCheck(entry('<p>Vallisneria (Vallisneria) mọc nhanh.</p>'), PLANTS).notes).toEqual(['Rule 16: "Vallisneria (Vallisneria)": the name already holds its scientific name: write "Vallisneria" alone.'])
})

test('another page\'s longer name is no mention of the shorter one, and a pair in a heading is no first mention', () => {
  const bettas: SpeciesPage[] = [...PAGES, { name: 'Cá betta Mahachai', scientific: 'Betta mahachaiensis' }]
  expect(pairCheck(entry('<p>Cá betta Mahachai (Betta mahachaiensis) sống ở đầm nước lợ.</p><p>Cá betta (Betta splendens) sống ở ruộng lúa.</p>'), bettas).notes).toEqual([])
  expect(pairCheck(entry('<h3>Cá betta (Betta splendens)</h3><p>Cá betta (Betta splendens) sống ở ruộng lúa.</p>'), bettas).notes).toEqual([])
  expect(pairCheck(entry('<p>(Betta splendens) sống ở ruộng lúa.</p>'), [{ name: '(Cá xiêm)', scientific: 'Betta splendens' }])).toEqual({ notes: [], pairs: [] })
})

// The fix-only read of #1958 (18 Dec 2026).
test('a name after "/" or a dash is read as one after a space: a right pair passes, a wrong one stops', () => {
  for (const b of ['Người nuôi thả cá trâm/cá neon xanh (Paracheirodon innesi) theo đàn.', 'Một loài nhỏ—cá neon xanh (Paracheirodon innesi)—sống thành đàn.', 'Hai loài: "cá neon xanh (Paracheirodon innesi)".']) expect(pairCheck(entry(`<p>${b}</p>`), PAGES), b).toEqual({ notes: [], pairs: ['Cá neon xanh = Paracheirodon innesi'] })
  expect(stops('<p>Người nuôi thả cá trâm/cá neon xanh (Neon tetra).</p>')).toBe(1)
  expect(stops('<p>Người nuôi trồng bèo/cây Vallisneria (Vallisneria) cho mát.</p>')).toBe(1)
  // "xcá neon xanh" holds no page's name as whole words.
  expect(stops('<p>Từ xcá neon xanh (Neon tetra) là lỗi gõ.</p>')).toBe(0)
})

test('a cut genus before a cultivar in a bracket is read whole, and stops', () => {
  expect(stops('<p>Cây Monte Carlo (M. "Monte Carlo") bò sát nền.</p>')).toBe(1)
  expect(stops('<p>Bucephalandra lá tròn (B. Round Leaf) mọc chậm.</p>')).toBe(1)
})
