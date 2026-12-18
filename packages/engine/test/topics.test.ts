import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import type { Llm } from '../src/claude'
import { localizeTopic, makeTopic, recheckTopic, SOURCE_KINDS, sourceNumbers, usableFact, type TopicFacts } from '../src/topics'
import { denied } from './piece-admission'

const facts: TopicFacts = {
  found: true,
  facts: [
    { section: 'signs', fact: 'One or both eyes bulge out', source: 0 },
    { section: 'treatment', fact: 'Epsom salt 1 tablespoon per 5 gallons', source: 1 },
    { section: 'causes', fact: 'Poor water quality', source: 2 }, // its source is not a web page: dropped with it
    { section: 'what', fact: 'Popeye is a symptom, not a disease', source: 3 }, // a page listed twice: cites its first listing
  ],
  species: ['Carassius auratus', 'Betta splendens (Siamese fighting fish)', 'Nothing here'],
  sources: [{ url: 'https://edis.ifas.ufl.edu/x', title: 'UF/IFAS', kind: 'university' }, { url: 'https://example.org/epsom', title: 'Epsom', kind: 'keeper' }, { url: 'a book', title: 'Book', kind: 'other' }, { url: 'https://edis.ifas.ufl.edu/x', title: 'UF/IFAS (search summary)', kind: 'university' }],
}

async function site() {
  const r = await mkdtemp(join(tmpdir(), 'aq-topic-'))
  for (const [id, sci] of [['carassius-auratus', 'Carassius auratus'], ['betta-splendens', 'Betta splendens']] as const) {
    await mkdir(join(r, 'content/species', id), { recursive: true })
    await writeFile(join(r, 'content/species', id, 'entity.json'), JSON.stringify({ scientificName: sci }))
  }
  await mkdir(join(r, 'content/breeds/blue-diamond-discus'), { recursive: true })
  await writeFile(join(r, 'content/breeds/blue-diamond-discus/vi.json'), JSON.stringify({ name: 'Cá dĩa lam phấn (Blue Diamond discus)', altNames: [] }))
  await mkdir(join(r, 'content/breeds/oranda'), { recursive: true })
  await writeFile(join(r, 'content/breeds/oranda/vi.json'), JSON.stringify({ name: 'Cá vàng Oranda (Oranda)', altNames: [] }))
  await mkdir(join(r, 'content/guides/other'), { recursive: true })
  await writeFile(join(r, 'content/guides/other/vi.json'), JSON.stringify({ slug: 'ca-bi-loi-mat' })) // the address is taken
  // The engine's record of its sources: what research, and a guide's citations, keep to (cycle-only.ts).
  await mkdir(join(r, 'engine-state'), { recursive: true })
  await writeFile(join(r, 'engine-state/_sources.json'), '{}')
  return r
}

test('makeTopic: cited facts → Vietnamese guide checked against them, rewritten once on notes; refs, mentions, own source', async () => {
  const root = await site()
  const prompts: string[] = []
  let checks = 0
  const research: Llm = async () => facts as never
  const llm: Llm = async ({ prompt }) => {
    prompts.push(prompt)
    // The first write's read is near the bar, so it is read three times; the rewrite's is well clear of it.
    if (prompt.startsWith('Below are FACTS')) return (++checks <= 3 ? { score: 0.7, notes: ['"3 ngày" is not in the facts'] } : { score: 0.97, notes: [] }) as never
    return { name: 'Cá bị lồi mắt: nguyên nhân và cách chữa', summary: ['Mắt cá lồi ra.'], body: '<h3>Dấu hiệu</h3><p>Mắt lồi, cả ở Blue Diamond.</p><p>Muối Epsom 1 thìa cho mỗi 5 gallon.</p><script>x</script>', faq: [{ q: 'Có lây không?', a: 'Không rõ.' }, { q: ' ', a: 'x' }] } as never
  }
  const r = await makeTopic(root, { research, llm }, { topic: 'Cá bị lồi mắt (popeye)', kind: 'disease' }, { now: () => new Date('2026-10-31T00:00:00Z') })
  expect(r).toMatchObject({ id: 'aquatome-ca-bi-loi-mat-popeye', score: 0.97, refs: 2 })
  // The writer saw only cited facts, renumbered; the rewrite carried the checker's note.
  expect(prompts[0]).toContain('Epsom salt 1 tablespoon per 5 gallons')
  expect(prompts[0]).not.toContain('Poor water quality')
  expect(prompts[0]).toMatch(/"Popeye is a symptom, not a disease",\s*"source": 0/)
  // Each source's kind, numbered as the facts cite them, and how the page names each kind.
  expect(prompts[0]).toMatch(/"sources": \[\s*\{\s*"source": 0,\s*"kind": "university"\s*\},\s*\{\s*"source": 1,\s*"kind": "keeper"\s*\}\s*\]/)
  expect(prompts[0]).toContain('- society: "một hội người nuôi cá"')
  expect(checks).toBe(4)
  expect(prompts[4]).toContain('"3 ngày" is not in the facts')
  // The copies' line is the copies' alone: a Vietnamese guide's check has none.
  expect(prompts.filter(p => p.startsWith('Below are FACTS')).some(p => p.includes('balik kampung'))).toBe(false)
  const e = JSON.parse(await readFile(join(root, 'content/guides/aquatome-ca-bi-loi-mat-popeye/entity.json'), 'utf8'))
  expect(e).toMatchObject({ kind: 'disease', source: 'aquatome', html: '', photos: [], mentions: ['carassius-auratus', 'betta-splendens', 'blue-diamond-discus'], updatedAt: '2026-10-31' })
  expect(e.refs).toEqual([{ url: 'https://edis.ifas.ufl.edu/x', title: 'UF/IFAS' }, { url: 'https://example.org/epsom', title: 'Epsom' }])
  const vi = JSON.parse(await readFile(join(root, 'content/guides/aquatome-ca-bi-loi-mat-popeye/vi.json'), 'utf8'))
  expect(vi.slug).toBe('ca-bi-loi-mat-huong-dan')
  expect(vi.body).not.toContain('<script')
  expect(vi.body).toContain('<p>Muối Epsom 1 thìa cho mỗi 19 lít.</p>') // the facts' gallons, written in litres
  expect(vi.faq).toHaveLength(1)
  expect(vi.quality).toEqual({ score: 0.97, indexable: true })
  expect(e.sourceUrl).toBe('https://aquatome.com/vi/huong-dan/ca-bi-loi-mat-huong-dan/')

  // A rewrite from the kept research keeps the photos a later step put on the guide.
  const file = join(root, 'content/guides/aquatome-ca-bi-loi-mat-popeye/entity.json')
  const drawing = { url: 'https://media.aquatome.com/aquatome/guides-a.webp', width: 1540, height: 940, licence: 'dùng với sự cho phép', author: 'AquaTome', sourceUrl: 'https://aquatome.com/vi/gioi-thieu/', source: 'aquatome', section: { vi: 'Dấu hiệu' } }
  await writeFile(file, JSON.stringify({ ...e, photos: [drawing] }))
  await makeTopic(root, { research: async () => { throw new Error('not asked') }, llm }, { topic: 'Cá bị lồi mắt (popeye)', kind: 'disease' }, { reuse: true })
  expect(JSON.parse(await readFile(file, 'utf8')).photos).toEqual([drawing])
})

test('a rewrite from the kept research keeps a body fixed by hand', async () => {
  const root = await site()
  const llm: Llm = async ({ prompt }) => (prompt.startsWith('Below are FACTS') ? { score: 0.92, notes: [] } : { name: 'Cá bị lồi mắt', summary: ['Mắt cá lồi ra.'], body: '<p>viết lại</p>', faq: [] }) as never
  const topic = { topic: 'Cá bị lồi mắt (popeye)', kind: 'disease' } as const
  await makeTopic(root, { research: async () => facts as never, llm }, topic, { now: () => new Date('2026-10-31T00:00:00Z') })
  const file = join(root, 'content/guides/aquatome-ca-bi-loi-mat-popeye/vi.json')
  await writeFile(file, JSON.stringify({ ...JSON.parse(await readFile(file, 'utf8')), body: '<p>người sửa</p>', bodyFixed: true }))
  await makeTopic(root, { research: async () => { throw new Error('not asked') }, llm }, topic, { reuse: true })
  expect(JSON.parse(await readFile(file, 'utf8'))).toMatchObject({ body: '<p>người sửa</p>', bodyFixed: true })
  // The new draft is thrown away, so its summary and its score are no part of the guide, nor is a recheck's lower score.
  await writeFile(file, JSON.stringify({ ...JSON.parse(await readFile(file, 'utf8')), summary: ['Người sửa.'], faq: [{ q: 'Cũ?', a: 'Cũ.' }] }))
  const worse: Llm = async ({ prompt }) => (prompt.startsWith('Below are FACTS') ? { score: 0.4, notes: [] } : { name: 'Cá bị lồi mắt', summary: ['Tự đấu dây.'], body: '<p>viết lại</p>', faq: [{ q: 'Mới?', a: 'Tự đấu dây.' }] }) as never
  await makeTopic(root, { research: async () => { throw new Error('not asked') }, llm: worse }, topic, { reuse: true })
  expect(JSON.parse(await readFile(file, 'utf8'))).toMatchObject({ summary: ['Người sửa.'], faq: [{ q: 'Cũ?', a: 'Cũ.' }], quality: { score: 0.92, indexable: true } })
  await recheckTopic(root, worse, 'aquatome-ca-bi-loi-mat-popeye', 'vi')
  expect(JSON.parse(await readFile(file, 'utf8'))).toMatchObject({ quality: { score: 0.92, indexable: true } })
})

test('a rewrite from the kept research keeps an FAQ fixed by hand, and its mark', async () => {
  const root = await site()
  const llm: Llm = async ({ prompt }) => (prompt.startsWith('Below are FACTS') ? { score: 0.92, notes: [] } : { name: 'Cá bị lồi mắt', summary: ['Mắt cá lồi ra.'], body: '<p>viết lại</p>', faq: [{ q: 'Hỏi?', a: 'Máy trả lời.' }] }) as never
  const topic = { topic: 'Cá bị lồi mắt (popeye)', kind: 'disease' } as const
  await makeTopic(root, { research: async () => facts as never, llm }, topic, { now: () => new Date('2026-10-31T00:00:00Z') })
  const file = join(root, 'content/guides/aquatome-ca-bi-loi-mat-popeye/vi.json')
  const faq = [{ q: 'Hỏi?', a: 'Người sửa.' }]
  await writeFile(file, JSON.stringify({ ...JSON.parse(await readFile(file, 'utf8')), faq, faqFixed: true }))
  await makeTopic(root, { research: async () => { throw new Error('not asked') }, llm }, topic, { reuse: true })
  expect(JSON.parse(await readFile(file, 'utf8'))).toMatchObject({ body: '<p>viết lại</p>', faq, faqFixed: true })
})

// The chief of staff, 14 Nov 2026: research is denied a marketplace's pages and the hosts the engine reads only at its own
// pace, but its answer can still cite one it found through search. Such a citation goes, and a fact resting on it alone.
test("a guide never cites a page research may not read: a marketplace's, the magazine read for ideas, the Archive's, a shop that refused us, a site refused as a source", async () => {
  const root = await site()
  await writeFile(join(root, 'engine-state/_sources.json'), JSON.stringify({ aquazonefish: { blockedAt: '2026-11-14T00:00:00.000Z' } }))
  const off = ['https://shopee.vn/thuoc-loi-mat-i.1.2', 'https://www.tokopedia.com/toko/obat-mata-ikan', 'https://www.practicalfishkeeping.co.uk/fishkeeping-answers/popeye/', 'https://web.archive.org/web/2020/https://x.org/popeye', 'https://aquazonefish.vn/blogs/kien-thuc/popeye', 'https://cabaymau.vn/ca-bi-loi-mat/']
  const cited: TopicFacts = {
    ...facts,
    facts: [...facts.facts, ...off.map((_, i) => ({ section: 'treatment' as const, fact: `Only off-limits ${i}`, source: 4 + i })), { section: 'signs' as const, fact: 'Cloudy eyes too', source: 1 }],
    sources: [...facts.sources, ...off.map((url, i) => ({ url, title: `Off ${i}`, kind: 'other' as const }))],
  }
  const prompts: string[] = []
  const llm: Llm = async ({ prompt }) => { prompts.push(prompt); return (prompt.startsWith('Below are FACTS') ? { score: 0.95, notes: [] } : { name: 'Cá bị lồi mắt', summary: ['x'], body: '<p>x</p>', faq: [] }) as never }
  const r = await makeTopic(root, { research: async () => cited as never, llm }, { topic: 'Cá bị lồi mắt (popeye)', kind: 'disease' }, { now: () => new Date('2026-11-14T00:00:00Z') })
  expect(r).toMatchObject({ refs: 2 })
  expect(prompts[0]).toContain('Cloudy eyes too')
  for (const [i, url] of off.entries()) {
    expect(prompts[0], url).not.toContain(`Only off-limits ${i}`)
    expect(prompts[0], url).not.toContain(url)
  }
  const e = JSON.parse(await readFile(join(root, 'content/guides/aquatome-ca-bi-loi-mat-popeye/entity.json'), 'utf8'))
  expect(e.refs.map((x: { url: string }) => x.url)).toEqual(['https://edis.ifas.ufl.edu/x', 'https://example.org/epsom'])
  // The research kept holds no refused site's page, nor what it alone says; the other pages research may not read stay in
  // it, as before (the chief of staff, 17 Nov 2026: Thursday's change, refused-sources.ts).
  const kept = JSON.parse(await readFile(join(root, 'engine-state/topics/aquatome-ca-bi-loi-mat-popeye.json'), 'utf8')) as TopicFacts
  expect(kept.sources.map(x => x.url)).toEqual([...facts.sources.map(x => x.url), ...off.slice(0, 5)])
  expect(kept.facts.map(f => f.fact)).not.toContain('Only off-limits 5')
  expect(kept.facts.map(f => f.fact)).toContain('Only off-limits 4')
  // Checked again later (review-backfill.ts), against the facts its writer had: the same facts, numbered the same, none of
  // the refused pages' (Codex's read, 14 Nov 2026: the recheck read the research as saved, before the refusal).
  const factsOf = (p: string) => { const f = JSON.parse(p.slice(p.indexOf('FACTS:\n') + 7, p.indexOf('\n\nGUIDE:'))); return { facts: f.facts, sources: f.sources } }
  const written = factsOf(prompts.find(p => p.startsWith('Below are FACTS'))!)
  const before = prompts.length
  await recheckTopic(root, llm, 'aquatome-ca-bi-loi-mat-popeye', 'vi')
  const rechecked = prompts.slice(before).find(p => p.startsWith('Below are FACTS'))!
  expect(factsOf(rechecked)).toEqual(written)
  for (const i of off.keys()) expect(rechecked).not.toContain(`Only off-limits ${i}`)
})

test('nothing reliable found: nothing written', async () => {
  const root = await site()
  const r = await makeTopic(root, { research: async () => ({ ...facts, found: false }) as never, llm: async () => { throw new Error('no') } }, { topic: 'x', kind: 'care' })
  expect(r).toMatchObject({ skipped: expect.stringContaining('nothing reliable') })
})

test('localizeTopic: from the same facts, minus Vietnam-only ones; cites only the sources those facts use; Thai slug in English', async () => {
  const root = await site()
  const withVn: TopicFacts = { ...facts, facts: [...facts.facts, { section: 'vietnam', fact: 'Vietnamese shops sell it as "thuốc lồi mắt"', source: 1 }] }
  const llm0: Llm = async ({ prompt }) => (prompt.startsWith('Below are FACTS') ? { score: 0.9, notes: [] } : { name: 'Cá bị lồi mắt', summary: ['x'], body: '<p>x</p>', faq: [] }) as never
  const r0 = await makeTopic(root, { research: async () => withVn as never, llm: llm0 }, { topic: 'Cá bị lồi mắt (popeye)', kind: 'disease' })
  // Only the Vietnam fact cited the second source here: drop the Epsom fact to see that source go.
  const file = join(root, 'engine-state/topics', `${r0.id}.json`)
  const saved = JSON.parse(await readFile(file, 'utf8')) as TopicFacts
  await writeFile(file, JSON.stringify({ ...saved, facts: saved.facts.filter(f => !f.fact.startsWith('Epsom')) }))
  const prompts: string[] = []
  const llm: Llm = async ({ prompt }) => {
    prompts.push(prompt)
    if (prompt.startsWith('Below are FACTS')) return { score: 0.88, notes: [] } as never
    return { name: 'ตาโปนในปลา: สาเหตุและการรักษา', slug: 'fish-popeye-causes-treatment', summary: ['ตาปลาโปน'], body: '<h3>อาการ</h3><p>ตาโปน</p><p>อุณหภูมิ 78–80 °F</p>', faq: [] } as never
  }
  const r = await localizeTopic(root, llm, r0.id, 'th')
  expect(r).toMatchObject({ slug: 'fish-popeye-causes-treatment', score: 0.88 })
  expect(prompts[0]).toContain('Thai')
  expect(prompts[0]).toContain('shop: a fishkeeping guide, never the shop by name')
  expect(prompts[0]).not.toContain('{{')
  expect(prompts[0]).not.toContain('thuốc lồi mắt')
  // The Writing Lead's rules, for a reader in Thailand; the check reads time away by the reader's own name, and a fact by
  // its condition, as supported (a copy's alone).
  expect(prompts[0]).toContain('The reader lives in Thailand.')
  expect(prompts[0]).toContain('skip any with no facts, or with nothing for a reader in Thailand')
  expect(prompts[0]).toContain('- faq: up to 5 questions')
  const checked = prompts.filter(p => p.startsWith('Below are FACTS'))
  expect(checked.length).toBeGreaterThan(0)
  expect(checked.every(p => p.includes('Thai GUIDE') && p.includes('("mudik", "balik kampung"), and a fact given by its condition without the season or place it was tied to, count as supported'))).toBe(true)
  const th = JSON.parse(await readFile(join(root, 'content/guides', r0.id, 'th.json'), 'utf8'))
  expect(th.refs).toEqual([{ url: 'https://edis.ifas.ufl.edu/x', title: 'UF/IFAS' }])
  expect(th.quality).toEqual({ score: 0.88, indexable: true })
  expect(th.body).toContain('<p>อุณหภูมิ 26–27 °C</p>')
  expect(await localizeTopic(root, llm, r0.id, 'th')).toMatchObject({ skipped: 'done' })
})

// Codex's read of 21 Nov 2026: the magazine's post was held to its share when the Vietnamese guide was written, and not
// again when the other languages' were, from the facts as they are then.
test("another language's guide holds the magazine's post to its share again, on the facts it is written from: a reference gone leaves the post out", async () => {
  const root = await site()
  const POST = 'https://www.practicalfishkeeping.co.uk/features/cloudy-water-explained/'
  const research = async () => ({ found: true, species: [],
    sources: [{ url: POST, title: 'research calls it', kind: 'shop' }, { url: 'https://a.example/x', title: 'A', kind: 'vet' }, { url: 'https://b.example/y', title: 'B', kind: 'university' }],
    facts: [{ section: 'causes', fact: 'Post fact one.', source: 0 }, { section: 'causes', fact: 'Post fact two.', source: 0 }, { section: 'prevention', fact: 'A fact.', source: 1 }, { section: 'treatment', fact: 'B fact.', source: 2 }] }) as never
  const llm0: Llm = async ({ prompt }) => (prompt.startsWith('Below are FACTS') ? { score: 0.9, notes: [] } : { name: 'Nước đục', summary: ['x'], body: '<p>x</p>', faq: [] }) as never
  const r0 = await makeTopic(root, { research, llm: llm0 }, { topic: 'Nước bể cá bị đục', kind: 'care' }, { given: { url: POST, title: 'Cloudy water explained', text: 'Placeholder.' } })
  expect(r0).toMatchObject({ post: 'cited' })
  // B's reference gone from the guide since: the post would be half the facts beside one other site.
  const file = join(root, 'content/guides', r0.id, 'entity.json')
  const entity = JSON.parse(await readFile(file, 'utf8')) as { refs: { url: string }[] }
  expect(entity.refs.map(x => x.url)).toEqual([POST, 'https://a.example/x', 'https://b.example/y'])
  await writeFile(file, JSON.stringify({ ...entity, refs: entity.refs.filter(x => x.url !== 'https://b.example/y') }))
  const prompts: string[] = []
  const llm: Llm = async ({ prompt }) => {
    prompts.push(prompt)
    if (prompt.startsWith('Below are FACTS')) return { score: 0.9, notes: [] } as never
    return { name: 'Air keruh', slug: 'air-keruh', summary: ['x'], body: '<p>x</p>', faq: [] } as never
  }
  await localizeTopic(root, llm, r0.id, 'id')
  expect(prompts[0]).toContain('A fact.')
  expect(prompts[0]).not.toContain('Post fact')
  expect((JSON.parse(await readFile(join(root, 'content/guides', r0.id, 'id.json'), 'utf8')) as { refs: { url: string }[] }).refs.map(x => x.url)).toEqual(['https://a.example/x'])
})

// Codex's fresh read of 21 Nov 2026: a fact that cites the post also leans on it, there as on the Vietnamese guide.
test("another language's guide counts a fact that cites the post also as the post's", async () => {
  const root = await site()
  const POST = 'https://www.practicalfishkeeping.co.uk/features/cloudy-water-explained/'
  const research = async () => ({ found: true, species: [],
    sources: [{ url: POST, title: 'research calls it', kind: 'shop' }, { url: 'https://a.example/x', title: 'A', kind: 'vet' }, { url: 'https://b.example/y', title: 'B', kind: 'university' }, { url: 'https://c.example/z', title: 'C', kind: 'vet' }],
    facts: [{ section: 'causes', fact: 'Post fact one.', source: 0 }, { section: 'prevention', fact: 'A fact.', source: 1, also: [0] }, { section: 'treatment', fact: 'B fact.', source: 2 }, { section: 'treatment', fact: 'C fact.', source: 3 }] }) as never
  const llm0: Llm = async ({ prompt }) => (prompt.startsWith('Below are FACTS') ? { score: 0.9, notes: [] } : { name: 'Nước đục', summary: ['x'], body: '<p>x</p>', faq: [] }) as never
  const r0 = await makeTopic(root, { research, llm: llm0 }, { topic: 'Nước bể cá bị đục', kind: 'care' }, { given: { url: POST, title: 'Cloudy water explained', text: 'Placeholder.' } })
  // Two of four lean on the post: half, beside three other sites.
  expect(r0).toMatchObject({ post: 'cited', given: { from: 2, of: 4 } })
  // C's reference gone: two of three would lean on it. The post's own fact goes, and A's, which leans on it.
  const file = join(root, 'content/guides', r0.id, 'entity.json')
  const entity = JSON.parse(await readFile(file, 'utf8')) as { refs: { url: string }[] }
  await writeFile(file, JSON.stringify({ ...entity, refs: entity.refs.filter(x => x.url !== 'https://c.example/z') }))
  const prompts: string[] = []
  const llm: Llm = async ({ prompt }) => {
    prompts.push(prompt)
    if (prompt.startsWith('Below are FACTS')) return { score: 0.9, notes: [] } as never
    return { name: 'Air keruh', slug: 'air-keruh', summary: ['x'], body: '<p>x</p>', faq: [] } as never
  }
  await localizeTopic(root, llm, r0.id, 'id')
  expect(prompts[0]).toContain('B fact.')
  expect(prompts[0]).not.toContain('Post fact')
  expect(prompts[0]).not.toContain('A fact.')
})

// Fable's read of 21 Nov 2026: the Vietnamese guide written without the post, another language's still had a fact leaning
// on it, too few of them to be too much there.
test("another language's guide of one the post was left out of leaves out the facts citing it also", async () => {
  const root = await site()
  const POST = 'https://www.practicalfishkeeping.co.uk/features/cloudy-water-explained/'
  const research = async () => ({ found: true, species: [],
    sources: [{ url: POST, title: 'research calls it', kind: 'shop' }, { url: 'https://a.example/x', title: 'A', kind: 'vet' }, { url: 'https://b.example/y', title: 'B', kind: 'university' }, { url: 'https://c.example/z', title: 'C', kind: 'vet' }],
    facts: [...[1, 2, 3].map(i => ({ section: 'causes', fact: `Post fact ${i}.`, source: 0 })), { section: 'prevention', fact: 'A one.', source: 1 }, { section: 'prevention', fact: 'A two.', source: 1, also: [0] }, { section: 'treatment', fact: 'B fact.', source: 2 }, { section: 'treatment', fact: 'C fact.', source: 3 }] }) as never
  const llm0: Llm = async ({ prompt }) => (prompt.startsWith('Below are FACTS') ? { score: 0.9, notes: [] } : { name: 'Nước đục', summary: ['x'], body: '<p>x</p>', faq: [] }) as never
  const r0 = await makeTopic(root, { research, llm: llm0 }, { topic: 'Nước bể cá bị đục', kind: 'care' }, { given: { url: POST, title: 'Cloudy water explained', text: 'Placeholder.' } })
  expect(r0).toMatchObject({ post: 'too much of one source', given: { from: 0, of: 3 } })
  const prompts: string[] = []
  const llm: Llm = async ({ prompt }) => {
    prompts.push(prompt)
    if (prompt.startsWith('Below are FACTS')) return { score: 0.9, notes: [] } as never
    return { name: 'Air keruh', slug: 'air-keruh', summary: ['x'], body: '<p>x</p>', faq: [] } as never
  }
  await localizeTopic(root, llm, r0.id, 'id')
  expect(prompts[0]).toContain('A one.')
  expect(prompts[0]).not.toContain('A two.')
  expect(prompts[0]).not.toContain('Post fact')
})

// The chief of staff, 17 Nov 2026: the quarantine guide's Thai copy printed its facts' source numbers to readers 55 times.
test('a copy that prints the facts\' source numbers is written once more without them, and not saved if it still does', async () => {
  expect(sourceNumbers('<p>ตามแหล่งที่ 0 และแหล่งที่ 12 (แหล่งที่ 0)</p><p>แหล่งหนึ่ง</p>')).toEqual(['แหล่งที่ 0', 'แหล่งที่ 12'])
  // Codex's read of #1588: as the reader reads it (markup gone), with Thai digits, and Indonesian's and Malay's forms; a
  // count of sources, a year and a source by its kind are none.
  expect(sourceNumbers('<p><strong>แหล่งที่</strong> 3 และแหล่งข้อมูลที่ ๓</p>')).toEqual(['แหล่งที่ 3', 'แหล่งข้อมูลที่ ๓'])
  expect(sourceNumbers('<p>Menurut sumber 0 dan <em>Sumber</em> ke-2.</p>')).toEqual(['sumber 0', 'Sumber ke-2'])
  expect(sourceNumbers('<p>Dua sumber, 3 sumber lain, sumber 2024, sumbernya, แหล่งหนึ่ง, แหล่งที่มา.</p>')).toEqual([])
  // A measure isn't a source's number (Codex's second read): the source water's temperature, a volume, a range.
  expect(sourceNumbers('<p>Suhu air sumber 24 °C. Air sumber 5 liter, sumber 2–3 kali.</p>')).toEqual([])
  expect(sourceNumbers('<p>Suhu air sumber 24,5 °C. Air sumber 24.5 °C. Menurut sumber 2, 3.</p>')).toEqual(['sumber 2'])
  const root = await site()
  const llm0: Llm = async ({ prompt }) => (prompt.startsWith('Below are FACTS') ? { score: 0.9, notes: [] } : { name: 'Cá bị lồi mắt', summary: ['x'], body: '<p>x</p>', faq: [] }) as never
  const r0 = await makeTopic(root, { research: async () => facts as never, llm: llm0 }, { topic: 'Cá bị lồi mắt (popeye)', kind: 'disease' })
  const copy = (body: string) => ({ name: 'ตาโปนในปลา', slug: 'fish-popeye', summary: ['ตาปลาโปน'], body, faq: [] })
  const asked: string[] = []
  const once: Llm = async ({ prompt }) => {
    if (prompt.startsWith('Below are FACTS')) return { score: 0.9, notes: [] } as never
    asked.push(prompt)
    return (asked.length === 1 ? copy('<p>ตาโปน (แหล่งที่ 0)</p>') : copy('<p>ตาโปน ตามที่แหล่งหนึ่งบอก</p>')) as never
  }
  expect(await localizeTopic(root, once, r0.id, 'th')).toMatchObject({ slug: 'fish-popeye' })
  expect(asked[1]).toContain('It prints the facts\' source numbers, which readers never see: "แหล่งที่ 0"')
  expect(JSON.parse(await readFile(join(root, 'content/guides', r0.id, 'th.json'), 'utf8')).body).toBe('<p>ตาโปน ตามที่แหล่งหนึ่งบอก</p>')
  const salinan = (body: string) => ({ name: 'Mata ikan menonjol', slug: 'x', summary: ['Mata ikan menonjol.'], body, faq: [] })
  const always: Llm = async ({ prompt }) => (prompt.startsWith('Below are FACTS') ? { score: 0.9, notes: [] } : salinan('<p>Mata menonjol (sumber 2).</p>')) as never
  expect(await localizeTopic(root, always, r0.id, 'id')).toMatchObject({ skipped: 'prints its facts\' source numbers: sumber 2' })
  expect(existsSync(join(root, 'content/guides', r0.id, 'id.json'))).toBe(false)
  // The rewrite is read for both again: one that drops the numbers but names a season its readers don't have isn't saved,
  // and the copy on the site stays as it was (Codex's second read: in Thai, whose numbers the old check knew too).
  const th = join(root, 'content/guides', r0.id, 'th.json')
  const before = await readFile(th, 'utf8')
  let n = 0
  const swaps: Llm = async ({ prompt }) => (prompt.startsWith('Below are FACTS') ? { score: 0.9, notes: [] } : copy(n++ ? '<p>พบบ่อยในฤดูใบไม้ผลิ</p>' : '<p>ตาโปน (แหล่งที่ 2)</p>')) as never
  expect(await localizeTopic(root, swaps, r0.id, 'th', { redo: true })).toMatchObject({ skipped: 'names another place\'s season: ฤดูใบไม้ผลิ' })
  expect(await readFile(th, 'utf8')).toBe(before)
})

// Codex's read of #1588: a body a person fixed is kept, so the generated one, thrown away, is no reason to write again.
test('a copy whose body a person fixed is read for what this write puts on the page', async () => {
  const root = await site()
  const llm0: Llm = async ({ prompt }) => (prompt.startsWith('Below are FACTS') ? { score: 0.9, notes: [] } : { name: 'Cá bị lồi mắt', summary: ['x'], body: '<p>x</p>', faq: [] }) as never
  const r0 = await makeTopic(root, { research: async () => facts as never, llm: llm0 }, { topic: 'Cá bị lồi mắt (popeye)', kind: 'disease' })
  const file = join(root, 'content/guides', r0.id, 'th.json')
  let writes = 0
  const llm: Llm = async ({ prompt }) => {
    if (prompt.startsWith('Below are FACTS')) return { score: 0.9, notes: [] } as never
    writes++
    return { name: 'ตาโปนในปลา', slug: 'fish-popeye', summary: ['ใหม่'], body: '<p>ตาโปน (แหล่งที่ 1)</p>', faq: [] } as never
  }
  await writeFile(file, JSON.stringify({ slug: 'fish-popeye', name: 'ตาโปนในปลา', body: '<p>แก้ด้วยมือ</p>', bodyFixed: true }))
  expect(await localizeTopic(root, llm, r0.id, 'th', { redo: true })).toMatchObject({ slug: 'fish-popeye' })
  expect(writes).toBe(1)
  const saved = JSON.parse(await readFile(file, 'utf8'))
  expect(saved.body).toBe('<p>แก้ด้วยมือ</p>')
  expect(saved.summary).toEqual(['ใหม่'])
})

// The chief of staff, 16 Nov 2026: a copy's body a person fixed is theirs, as the Vietnamese one is, so a redo (a copy the
// fit read flags is written again by itself) can't bring back what the hand fix took out.
test('localizeTopic: a redo keeps a body a person fixed, and its mark', async () => {
  const root = await site()
  const llm0: Llm = async ({ prompt }) => (prompt.startsWith('Below are FACTS') ? { score: 0.9, notes: [] } : { name: 'Cá bị lồi mắt', summary: ['x'], body: '<p>x</p>', faq: [] }) as never
  const r0 = await makeTopic(root, { research: async () => facts as never, llm: llm0 }, { topic: 'Cá bị lồi mắt (popeye)', kind: 'disease' })
  const llm: Llm = async ({ prompt }) => (prompt.startsWith('Below are FACTS') ? { score: 0.9, notes: [] } : { name: 'Mata ikan menonjol', slug: 'x', summary: ['baru'], body: '<p>tulisan baru, 3–5 hari</p>', faq: [] }) as never
  await localizeTopic(root, llm, r0.id, 'id')
  const file = join(root, 'content/guides', r0.id, 'id.json')
  const t = JSON.parse(await readFile(file, 'utf8'))
  await writeFile(file, JSON.stringify({ ...t, body: '<p>diperbaiki dengan tangan</p>', bodyFixed: true }))
  await localizeTopic(root, llm, r0.id, 'id', { redo: true })
  const again = JSON.parse(await readFile(file, 'utf8'))
  expect(again.body).toBe('<p>diperbaiki dengan tangan</p>')
  expect(again.bodyFixed).toBe(true)
  // Its summary is the body in short, and its score the body's: both stay with it.
  await writeFile(file, JSON.stringify({ ...again, summary: ['dengan tangan'], faq: [{ q: 'Lama?', a: 'Lama.' }] }))
  const worse: Llm = async ({ prompt }) => (prompt.startsWith('Below are FACTS') ? { score: 0.4, notes: [] } : { name: 'Mata ikan menonjol', slug: 'x', summary: ['baru'], body: '<p>tulisan baru</p>', faq: [{ q: 'Baru?', a: 'Baru.' }] }) as never
  await localizeTopic(root, worse, r0.id, 'id', { redo: true })
  expect(JSON.parse(await readFile(file, 'utf8'))).toMatchObject({ summary: ['dengan tangan'], faq: [{ q: 'Lama?', a: 'Lama.' }], quality: { score: 0.9, indexable: true } })
})

// The chief of staff, 21 Nov 2026: an FAQ a person fixed in a copy is theirs too (the live-food guide's Malay allergy
// answer), so a redo keeps it and its mark, and writes the rest afresh.
test('localizeTopic: a redo keeps an FAQ a person fixed, and its mark', async () => {
  const root = await site()
  const llm0: Llm = async ({ prompt }) => (prompt.startsWith('Below are FACTS') ? { score: 0.9, notes: [] } : { name: 'Cá bị lồi mắt', summary: ['x'], body: '<p>x</p>', faq: [] }) as never
  const r0 = await makeTopic(root, { research: async () => facts as never, llm: llm0 }, { topic: 'Cá bị lồi mắt (popeye)', kind: 'disease' })
  const llm: Llm = async ({ prompt }) => (prompt.startsWith('Below are FACTS') ? { score: 0.9, notes: [] } : { name: 'Mata tersembul', slug: 'x', summary: ['baru'], body: '<p>tulisan baru</p>', faq: [{ q: 'Soalan?', a: 'Jawapan baru.' }] }) as never
  await localizeTopic(root, llm, r0.id, 'ms')
  const file = join(root, 'content/guides', r0.id, 'ms.json')
  const t = JSON.parse(await readFile(file, 'utf8'))
  const fixed = [{ q: 'Soalan?', a: 'Jawapan dibetulkan dengan tangan.' }]
  await writeFile(file, JSON.stringify({ ...t, faq: fixed, faqFixed: true }))
  await localizeTopic(root, llm, r0.id, 'ms', { redo: true })
  const again = JSON.parse(await readFile(file, 'utf8'))
  expect(again.faq).toEqual(fixed)
  expect(again.faqFixed).toBe(true)
  expect(again.body).toBe('<p>tulisan baru</p>')
  expect(again.summary).toEqual(['baru'])
})

test('localizeTopic in Malay: addressed by its name, and a name another guide has takes its word for "guide"', async () => {
  const root = await site()
  const llm0: Llm = async ({ prompt }) => (prompt.startsWith('Below are FACTS') ? { score: 0.9, notes: [] } : { name: 'Cá bị lồi mắt', summary: ['x'], body: '<p>x</p>', faq: [] }) as never
  const r0 = await makeTopic(root, { research: async () => facts as never, llm: llm0 }, { topic: 'Cá bị lồi mắt (popeye)', kind: 'disease' })
  await writeFile(join(root, 'content/guides/other/ms.json'), JSON.stringify({ slug: 'mata-tersembul', name: 'Mata tersembul' }))
  const prompts: string[] = []
  const llm: Llm = async ({ prompt }) => {
    prompts.push(prompt)
    if (prompt.startsWith('Below are FACTS')) return { score: 0.9, notes: [] } as never
    return { name: 'Mata tersembul: punca', slug: 'ignored', summary: ['Mata ikan tersembul.'], body: '<p>Suhu 68 °F, 1 gelen.</p>', faq: [] } as never
  }
  const r = await localizeTopic(root, llm, r0.id, 'ms')
  expect(r).toMatchObject({ slug: 'mata-tersembul-panduan' })
  expect(prompts[0]).toContain('Malay')
  expect(prompts[0]).toContain('Malaysia')
  expect(JSON.parse(await readFile(join(root, 'content/guides', r0.id, 'ms.json'), 'utf8')).body).toBe('<p>Suhu 20 °C, 3.8 liter.</p>')
})

// The chief of staff, 13 Nov 2026: a season, place or occasion that isn't the reader's goes, and the condition stays.
test('a copy naming a season its readers don\'t have is written once more with the condition, and not saved while it still names one', async () => {
  const root = await site()
  const llm0: Llm = async ({ prompt }) => (prompt.startsWith('Below are FACTS') ? { score: 0.9, notes: [] } : { name: 'Cá bị lồi mắt', summary: ['x'], body: '<p>x</p>', faq: [] }) as never
  const r0 = await makeTopic(root, { research: async () => facts as never, llm: llm0 }, { topic: 'Cá bị lồi mắt (popeye)', kind: 'disease' })
  const prompts: string[] = []
  const writer = (bodies: string[]): Llm => {
    let n = 0
    return (async ({ prompt }) => {
      prompts.push(prompt)
      if (prompt.startsWith('Below are FACTS')) return { score: 0.9, notes: [] }
      return { name: 'Mata ikan menonjol', slug: 'x', summary: ['Mata menonjol.'], body: bodies[Math.min(n++, bodies.length - 1)], faq: [] }
    }) as Llm
  }
  // Named, then written with the condition: saved without the season.
  const r = await localizeTopic(root, writer(['<p>Paling sering pada musim panas.</p>', '<p>Paling sering saat air di atas 28 °C.</p>']), r0.id, 'id')
  expect(r).toMatchObject({ score: 0.9 })
  expect(prompts[0]).toContain('Heat, a rainy season and power cuts are Indonesia\'s too')
  expect(prompts.some(p => p.includes('It names another place\'s season: "musim panas"'))).toBe(true)
  const file = join(root, 'content/guides', r0.id, 'id.json')
  expect(JSON.parse(await readFile(file, 'utf8')).body).toBe('<p>Paling sering saat air di atas 28 °C.</p>')
  // Still named after the try: nothing saved, and the copy on the site stays as it was.
  const before = await readFile(file, 'utf8')
  const log = join(root, 'engine-state/reviews/topic.json')
  const logged = async () => (JSON.parse(await readFile(log, 'utf8')) as Record<string, { kept: boolean }[]>)[`id/guides/${r0.id}`] ?? []
  const earlier = (await logged()).length
  expect(await localizeTopic(root, writer(['<p>Pada musim dingin.</p>']), r0.id, 'id', { redo: true })).toMatchObject({ skipped: 'names another place\'s season: musim dingin' })
  expect(await readFile(file, 'utf8')).toBe(before)
  // Each try's review is logged, and none as kept (Astra's read).
  const now = await logged()
  expect(now.length).toBeGreaterThan(earlier)
  expect(now.slice(0, now.length - earlier).every(t => !t.kept)).toBe(true)
  // A season written with an entity in it is read as the reader reads it.
  expect(await localizeTopic(root, writer(['<p>Saat musim&#32;panas.</p>']), r0.id, 'id', { redo: true })).toMatchObject({ skipped: 'names another place\'s season: musim panas' })
  expect(await readFile(file, 'utf8')).toBe(before)
  // And as it would be saved (Astra's read): escaped twice, or split into blocks the sanitizer joins.
  expect(await localizeTopic(root, writer(['<p>Saat musim&amp;#32;panas.</p>']), r0.id, 'id', { redo: true })).toMatchObject({ skipped: 'names another place\'s season: musim panas' })
  expect(await readFile(file, 'utf8')).toBe(before)
  expect(await localizeTopic(root, writer(['<div>ฤดู</div><div>ใบไม้ผลิ</div>']), r0.id, 'th')).toMatchObject({ skipped: 'names another place\'s season: ฤดูใบไม้ผลิ' })
  expect(existsSync(join(root, 'content/guides', r0.id, 'th.json'))).toBe(false)
})

test('a farm\'s or forum\'s figure is a dose when it names a treatment, or is a measure, a level not the water\'s own or a rate; another page of the same forum is no second source', () => {
  const sources: TopicFacts['sources'] = [
    { url: 'https://farm.example/ca', title: 'Nuôi cá', kind: 'farm' },
    { url: 'https://forum.example/t/1', title: 'Thread', kind: 'forum' },
    { url: 'https://forum.example/t/1?page=2', title: 'Thread, page 2', kind: 'forum' },
  ]
  const usable = (fact: string, source = 0, also?: number[]) => usableFact({ found: true, species: [], sources, facts: [] }, { section: 'treatment', fact, source, ...(also ? { also } : {}) })
  for (const [fact, source] of [
    ['Formalin at 25 ppm; add aeration because it lowers oxygen', 1],
    ['Copper sulfate at 1 ppm only when KH is above 5', 1],
    ['A 3% saline solution', 0],
    ['Salt bath at 3 percent', 0],
    ['20–30‰ salt water', 0],
    ['Tắm nước muối 20‰', 0],
    ['1 capful per 40 litres', 1],
    // A treatment the rules have no name for, by its level, measure or rate.
    ['Hydrogen peroxide at 25 ppm for 30 minutes', 1],
    ['Ivermectin at 0.1 ppm kills worms', 1],
    ['Dose Cupramine to 0.5 ppm', 1],
    ['Dose 1 capful of Paraguard daily', 1],
    ['Oxy già 3% liều 1 ml cho 4 lít', 1],
    ['A 3% hydrogen peroxide dip for 5 minutes', 1],
    ['Toltrazuril 10 mg per kg of food', 1],
    ['Vitamin C 200–300 g per 100 kg of feed', 0],
    // Measures, levels and rates in each language, and treatments by kind.
    ['Maracyn: 1 packet per 10 gallons daily for 5 days', 1],
    ['Emamectin benzoate 50 mcg/kg of fish for 7 days', 1],
    ['Hòa 2 g thuốc Furan vào 10 lít nước', 1],
    ['Larutkan 1 sendok makan garam dalam 10 liter', 1],
    ['Teteskan 2 tetes per liter', 1],
    ['Gunakan 1 bungkus per 40 liter', 1],
    ['ใส่ยา 1 ซองต่อน้ำ 40 ลิตร', 1],
    ['หยด 2 หยดต่อลิตร', 1],
    ['ใช้ 1 เม็ดต่อน้ำ 20 ลิตร', 1],
    ['Hydrogen peroxide 25 ppm; boost oxygen first', 1],
    ['Ivermectin 0.1 ppm, keep oxygen high', 1],
    ['Emamectin 0.05 ppm, keep oxygen high', 1],
    ['Use half a teaspoon of Epsom salt per 5 gallons', 1],
    ['A 1:2000 formalin bath for 30 minutes', 1],
    // A mineral with its compound is a treatment; a measure in words; grams per volume beside a water level.
    ['Magnesium sulfate at 1,000 ppm for dropsy.', 1],
    ['Calcium hypochlorite at 5 ppm to disinfect.', 1],
    ['Use 1 g per 10 litres; nitrate stays under 20 ppm.', 1],
    ['Larutkan 2 sudu besar garam dalam 1 liter air untuk rendaman.', 1],
    ['1 kapsul untuk setiap 20 liter.', 1],
    ['Half a capful per 40 litres.', 1],
    ['One tablet per 20 litres.', 1],
    ['Oxygen above 5 ppm with treatment at 25 ppm.', 1],
    // Milligrams per so many litres, or per kg of food or fish, are a dose; per litre alone, the water's level.
    ['Florfenicol 10 mg/kg thức ăn, cho ăn 5 ngày.', 0],
    ['Neomycin 250 mg cho 40 lít nước.', 1],
    ['Pha 500 mg mỗi 20 lít, lặp lại sau 3 ngày.', 1],
    ['Neomycin 250 mg per 40 litres.', 1],
    ['Berikan 10 mg per kg berat badan ikan selama 5 hari.', 0],
    // A fish's weight elsewhere in the fact leaves the dose a dose.
    ['Cho 2 g/kg thức ăn, cá nặng 1 kg ăn 30 g mỗi ngày.', 0],
    ['Add a pinch of salt to the bath.', 1],
    // A level raised with salt is a dose; a treatment or a new sentence ends a list of the water's levels.
    ['Channel catfish farmers keep chloride at 50–100 mg/L with sodium chloride.', 0],
    ['Keep oxygen above 5 mg/L and treat with formalin at 25 mg/L.', 0],
    ['Keep oxygen above 5 mg/L, then copper at 0.2 mg/L.', 0],
    ['Ammonia under 0.02 mg/L. Then add Product X at 5 mg/L.', 0],
  ] as const) expect(usable(fact, source), fact).toBe(false)
  // The water's levels as farms write them: a second figure of a list, nitrogen forms, the word after the figure.
  for (const fact of [
    'To limit nitrite toxicity, keep dissolved oxygen above 3 mg/L for warmwater fish or 5 mg/L for coldwater fish.',
    'Keep dissolved oxygen above 2 mg/l, preferably 5 mg/l.',
    'Safe long-term nitrite-nitrogen is about 0.5–2.5 mg/L for warmwater fish, and 0.0125–0.5 mg/L for coldwater fish.',
    'Fish die at 0.5 mg/L NO2-N in soft water.',
    'Nitrite-nitrogen (0.5–2 mg/L) stresses warmwater fish.',
    'NH3 above 0.05 mg/L harms gills.',
    'H2S above 0.002 mg/L kills fish.',
    'Giữ oxy hòa tan trên 5 mg/L cho cá nước ấm và trên 6 mg/L cho cá nước lạnh.',
    'Oksigen terlarut di atas 5 mg/L untuk ikan air hangat dan 6 mg/L untuk ikan air dingin.',
    'ออกซิเจนละลายน้ำควรสูงกว่า 5 mg/L',
    'แอมโมเนียไม่ควรเกิน 0.02 ppm',
  ]) expect(usable(fact), fact).toBe(true)
  for (const fact of ['Keep dissolved oxygen above 5 mg/L', 'Ammonia above 0.5 mg/L burns gills', 'Fingerlings under 10 g die first', 'Grass carp of 2 kg are most affected', 'Change 30% of the water each week', 'Cá rô đồng nặng 200 g sau 4 tháng', 'Cộng đồng người nuôi giữ nitrat dưới 20 ppm', 'ปลายาว 15 cm หนัก 200 g', 'Feed 3% of body weight per day', 'Calcium 20 ppm for shrimp', 'Iron 0.1 ppm for plants', 'Phosphate 1 ppm', 'Magnesium 10 ppm', 'Silicate 2 mg/L causes diatoms', 'Nitrate stays at 20–40 ppm in planted tanks.', 'TDS of 150–250 ppm suits discus.', 'Fish weigh 20 g per litre of tank at most.', 'Feed a pinch of flakes twice a day.']) expect(usable(fact), fact).toBe(true)
  expect(usable('1 capful per 40 litres', 1, [2])).toBe(false)
  // Another page of the same forum is no second source: its addresses can't tell a thread's pages from its posts.
  const second = (a: string, b: string) => usableFact({ found: true, species: [], sources: [{ url: a, title: 'A', kind: 'forum' }, { url: b, title: 'B', kind: 'forum' }], facts: [] }, { section: 'treatment', fact: 'Formalin at 25 ppm', source: 0, also: [1] })
  for (const [a, b] of [
    ['https://forum.example/threads/ich.9/', 'https://forum.example/threads/ich.9/page-2'],
    ['https://forum.example/threads/ich.9/', 'https://forum.example/posts/123/'],
    ['https://forum.example/viewtopic.php?t=1', 'https://forum.example/viewtopic.php?p=55#p55'],
    ['https://forum.example/index.php?topic=12.0', 'https://forum.example/index.php?topic=12.15'],
    ['https://www.reddit.com/r/Aquariums/comments/abc/ich/', 'https://old.reddit.com/r/Aquariums/comments/abc/ich/def456/'],
    ['https://m.forum.example/t/ich/123', 'https://forum.example/t/ich/123/45'],
    ['https://www.reddit.com/r/Aquariums/comments/abc/x/', 'https://redd.it/abc'],
    ['https://www.reddit.com/r/Aquariums/comments/abc/x/', 'https://np.reddit.com/r/Aquariums/comments/abc/x/'],
    ['https://www.facebook.com/groups/1/posts/2', 'https://vi-vn.facebook.com/groups/1/posts/2'],
    ['https://www.facebook.com/groups/1/posts/2', 'https://fb.com/groups/1/posts/2'],
    ['https://diendan.cacanh.vn/t/1', 'https://cacanh.vn/x'],
    ['https://forum.example.com.vn/t/1', 'https://example.com.vn/bai-viet'],
    ['https://www.fishforum.com./t/1', 'https://fishforum.com/t/2'],
  ]) expect(second(a!, b!), b).toBe(false)
  expect(second('https://forum.a.com.vn/t/1', 'https://b.com.vn/x')).toBe(true)
  // A blog host's blogs are each their own site.
  expect(second('https://a.blogspot.com/x', 'https://b.blogspot.com/y')).toBe(true)
  expect(second('https://a.wordpress.com/x', 'https://b.wordpress.com/y')).toBe(true)
  expect(second('https://a.github.io/x', 'https://b.github.io/y')).toBe(true)
  expect(second('https://a.blogspot.com/x', 'https://a.blogspot.com/y')).toBe(false)
  expect(second('https://forum.example/viewtopic.php?t=1', 'https://other.example/threads/ich.5/')).toBe(true)
})

test('a dose from a fish farm\'s page or a forum post is written only when another page, not a farm\'s, gives it too', async () => {
  const research: TopicFacts = {
    found: true,
    species: [],
    sources: [
      { url: 'https://tepbac.example/nam', title: 'Bệnh nấm trên cá', kind: 'farm' },
      { url: 'https://forum.example/arowana', title: 'Arowana diseases', kind: 'forum' },
      { url: 'https://vet.example/dips', title: 'Dips', kind: 'vet' },
      { url: 'https://farm2.example/dips', title: 'Tắm muối cho cá', kind: 'farm' },
    ],
    facts: [
      { section: 'treatment', fact: 'Bath in NaCl 2–3% for 15–30 minutes', source: 0 },
      { section: 'treatment', fact: '1% salt with 0.8 g quinine per liter', source: 1 },
      { section: 'treatment', fact: 'Tắm muối định kỳ 2–3% trong 15–20 phút', source: 0, also: [3] }, // another farm: not enough
      { section: 'treatment', fact: 'A 30 g/L salt dip for 0.5–10 minutes', source: 0, also: [2] }, // a vet gives it too
      { section: 'signs', fact: 'White cotton-like tufts on the skin', source: 0 }, // no dose: kept
      { section: 'treatment', fact: 'Keepers raise the temperature 2–3 °C and add aeration', source: 1 }, // no dose: kept
      { section: 'prevention', fact: 'Keep nitrate below 20 ppm', source: 1 }, // the water's own level: kept
      { section: 'treatment', fact: 'Copper at 0.2 ppm for two weeks', source: 1 }, // a medicine's level: a dose
      { section: 'treatment', fact: 'Remove the fish if it rolls onto its side', source: 2 },
    ],
  }
  const root = await site()
  const prompts: string[] = []
  const llm: Llm = async ({ prompt }) => {
    prompts.push(prompt)
    if (prompt.startsWith('Below are FACTS')) return { score: 0.92, notes: [] } as never
    return { name: 'Cá bị nấm', slug: 'fish-fungus', summary: ['x'], body: '<p>x</p>', faq: [] } as never
  }
  const r = await makeTopic(root, { research: async () => research as never, llm }, { topic: 'Cá bị nấm', kind: 'disease' })
  const written = (p: string) => research.facts.filter(f => p.includes(f.fact)).map(f => f.fact)
  const kept = ['A 30 g/L salt dip for 0.5–10 minutes', 'White cotton-like tufts on the skin', 'Keepers raise the temperature 2–3 °C and add aeration', 'Keep nitrate below 20 ppm', 'Remove the fish if it rolls onto its side']
  expect(written(prompts[0]!)).toEqual(kept)
  // Nor in another language, from the same research.
  prompts.length = 0
  await localizeTopic(root, llm, r.id, 'id')
  expect(written(prompts[0]!)).toEqual(kept)
})

test('the Vietnamese writer has a name for every kind of source', async () => {
  const prompt = await readFile(join(import.meta.dirname, '../src/prompts/topic.md'), 'utf8')
  for (const kind of Object.keys(SOURCE_KINDS)) expect(prompt).toMatch(new RegExp(`^\\s*- ${kind}: "`, 'm'))
})

test("a farm's figures for raising live food need no second page; a fish treated, a pond page and a forum post still do", () => {
  const sources: TopicFacts['sources'] = [
    { url: 'https://fao.example/artemia', title: 'Hatching of Artemia (brine shrimp) eggs', kind: 'farm' },
    { url: 'https://fao.example/ponds', title: 'Pond fish health', kind: 'farm' },
    { url: 'https://forum.example/t/1', title: 'Hatching brine shrimp', kind: 'forum' },
  ]
  const usable = (fact: string, source: number) => usableFact({ found: true, species: [], sources, facts: [] }, { section: 'steps', fact, source })
  for (const [fact, source] of [
    // The page is about live food, or the fact names it.
    ['Salt water: about 30 g NaCl per litre, roughly 1 tablespoon of kitchen salt per litre of tap water.', 0],
    ['Disinfection without decapsulation: about 200 ppm hypochlorite for 30 min.', 0],
    ['Decapsulation dose: 0.5 g active hypochlorite per g of cysts, plus 0.15 g NaOH per g.', 1],
    ['Neutralize decapsulated cysts with a dip of under 1 min in 0.1% sodium thiosulfate.', 1],
    ['Culture daphnia with 1 g of yeast per 10 litres every 3 days.', 1],
    ['Feed microworms 1 teaspoon of oats per culture.', 1],
    ['Ấp trứng artemia: hòa 30 g muối hột cho 1 lít nước.', 1],
    ['Penetasan artemia: larutkan 30 g garam dalam 1 liter air.', 1],
    ['ฟักไรทะเลด้วยเกลือ 30 กรัมต่อน้ำ 1 ลิตร', 1],
  ] as const) expect(usable(fact, source), fact).toBe(true)
  for (const [fact, source] of [
    // A fish treated, on a live food page or beside live food.
    ['Treat larvae with formalin at 20 ppm before feeding artemia.', 0],
    ['Formalin 25 ppm for fish fed live daphnia.', 1],
    ['Tắm cá bằng muối 3% trước khi cho ăn artemia.', 1],
    // A pond page's figure with no live food named; a forum post, whose rule this isn't.
    ['Salt water: about 30 g NaCl per litre.', 1],
    ['Use 30 g of salt per litre to hatch brine shrimp.', 2],
  ] as const) expect(usable(fact, source), fact).toBe(false)
})

test("a test's lethal level never reaches a guide's writer, from any source; the plain statement does", () => {
  const sources: TopicFacts['sources'] = [{ url: 'https://vet.example/a', title: 'Vet', kind: 'vet' }, { url: 'https://keeper.example/b', title: 'Keeper', kind: 'keeper' }]
  const usable = (fact: string, source = 0) => usableFact({ found: true, species: [], sources, facts: [] }, { section: 'what', fact, source })
  for (const fact of [
    'Freshwater prawns are highly sensitive to nitrite, with a 96-h LC50 of 8.6 mg/L nitrite-nitrogen.',
    'Nitrite becomes more toxic as temperature rises. The sea bass LC50 fell from 274 mg/L at 17°C to 154 mg/L at 27°C.',
    'The temperature lethal to 50% of the population was 39°C.',
  ]) expect(usable(fact), fact).toBe(false)
  expect(usable('Copper sulfate: the 96-hour LC50 for pond snails at 20 °C is 0.39 mg/L.', 1)).toBe(false)
  for (const fact of ['Nitrite above 0.1 mg/L is listed as toxic, especially in freshwater with little chloride.', 'About 2 mg/L of un-ionized ammonia is lethal to many fish.', 'Because nitrite gets more toxic as temperature rises, the hot season raises the risk.']) expect(usable(fact), fact).toBe(true)
})

test('last item cost refuses admission without calls or content writes', async () => {
  const root = await site()
  let calls = 0
  await denied('localize-guides', root, async () => {
    // Refused as a usage limit, so the redo list (seasons.ts redoCopies) stops without counting a try.
    await expect(localizeTopic(root, async () => { calls++; throw new Error('must not call') }, 'other', 'th')).rejects.toThrow(/not started/)
    expect(calls).toBe(0)
  })
})

// Frozen food's research wrote "This applies equally to Vietnam's tropical climate" onto a Singapore shop's thaw time, and
// guides' research wrote "relevant to Vietnam's hot season" onto other countries' pages, all filed under the "vietnam"
// section. A figure keeps its page's place; the section itself stays as it was (the chief of staff, 17 Nov 2026).
test('a guide\'s research keeps a figure to its page\'s place and adds Vietnam nowhere the page doesn\'t; the vietnam section stays', async () => {
  const root = await site()
  let asked = ''
  const r = await makeTopic(root, { research: async ({ prompt }) => { asked = prompt; return { ...facts, found: false } as never }, llm: async () => { throw new Error('nothing is written') } }, { topic: 'Cá bỏ ăn', kind: 'care' })
  expect(r).toMatchObject({ skipped: 'Cá bỏ ăn: nothing reliable found' })
  expect(asked).toContain('A figure keeps its page\'s place: a figure a page gives for one country, city or climate (room temperatures in Singapore, a pond\'s in Florida) names that place in the fact, as the page does.')
  expect(asked).not.toContain('anywhere wider than the page names')
  expect(asked).toContain('A fact from a page outside Vietnam says Vietnam only where the page itself does')
  // Not "anywhere wider than the page names", which reads loosely (the chief of staff, 17 Nov 2026, on the reader's point).
  expect(asked).toContain('A fact names no place its page doesn\'t name: never add Vietnam, a region or a climate ("the tropics", "Southeast Asia", "hot countries") to what a page says')
  expect(asked).toContain('vietnam (anything specific to Vietnam: tropical climate and hot season, tap water, power cuts, products or names used there)')
})
