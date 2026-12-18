import { execSync } from 'node:child_process'
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { expect, test } from 'vitest'
import { LlmError } from '../src/claude'
import { loadAll } from '@aq/schema'
import { approveSummaries, cardBlock, cardOf, cardProblems, checkNumbers, draftSummaries, pageText, profile, readSummaries, reviewDoc } from '../src/summaries'

async function content() {
  const root = join(await mkdtemp(join(tmpdir(), 'sum-')), 'content')
  await cp(new URL('../../../apps/site/test/fixture-content', import.meta.url), root, { recursive: true })
  await rm(join(root, 'summaries'), { recursive: true, force: true }) // start with no summaries
  return root
}
const now = () => new Date('2026-10-29T00:00:00Z')
const card = { tempC: { min: 23, max: 27 }, ph: { min: 4.6, max: 6.2 }, gh: { min: 1, max: 4 }, sizeCm: 3.5, tankCm: 60, difficulty: 2 }
const page = 'Cá neon vua (Paracheirodon axelrodi). Bể có đáy từ 60 × 30 cm, chứa khoảng 54 lít. 23–29 °C. pH: 3,5–7,5. Nuôi đàn ít nhất 8–10 con. Thay 30% nước mỗi tuần. Bể trưng bày 1.200 lít.'
const draft = (summary: string, mistakes: string[] = []) => ({ summary, mistakes })

test('numbers from the data card and the page text pass', () => {
  expect(checkNumbers(draft('Hợp với bể từ 60 × 30 cm (khoảng 54 lít), nước 23–27 °C, pH 4,6–6,2, độ cứng 1–4 dGH, độ khó 2/8.', ['Thả lẻ vài con: nên nuôi đàn 8–10 con.']), card, page)).toEqual([])
  // Vietnamese thousands and decimals; adult size in mm is the card's cm; one pH value inside the card's range.
  expect(checkNumbers(draft('Cá dài 35 mm, hợp bể trưng bày 1.200 lít, pH 4,6.'), card, page)).toEqual([])
})

// 2026-11-07, a design lab: Cá neon vua's summary said 23–27 °C where its card (and the app's index) said 23–29 °C. The
// summary had passed against the card as it was then, its sources' overlap; that day the card took Seriously Fish's
// range, and nothing read the summary again. The sweep now does, each cycle, with the card's figures alone.
test('a summary\'s card figures read again against the card as it is now; other numbers are the draft check\'s', () => {
  const d = draft('Nước mềm, chua: 23–27 °C, pH 4,6–6,2, độ cứng 1–4 dGH. Bể dài từ 60 cm, cá dài 3,5 cm, độ khó 2/8.', ['Thay 30% nước mỗi tuần, sống 12 năm.'])
  expect(cardProblems(d, card)).toEqual([])
  expect(cardProblems(d, { ...card, tempC: { min: 23, max: 29 }, ph: { min: 3.5, max: 7.5 }, gh: { min: 1, max: 12 } })).toEqual([
    '"23–27 °C" is not the card\'s temperature (23–29 °C)', '"pH 4,6–6,2" is not the card\'s pH (3,5–7,5)', '"1–4 dGH" is not the card\'s hardness (1–12 dGH)',
  ])
  expect(cardProblems(d, { ...card, sizeCm: 5, difficulty: 4 })).toEqual(['"3,5 cm" is not the card\'s adult size (5 cm)', '"2/8" is not the card\'s difficulty (4/8)'])
  // "30%" and "12 năm" aren't the card's: the page text has them or not, which only the draft's own check reads.
  expect(checkNumbers(d, card, page)).toEqual(['the number "12" is in neither the page text nor the data card'])
})

test('a temperature, pH or hardness figure must be the card one, even when the page text says otherwise', () => {
  expect(checkNumbers(draft('Nước 23–29 °C, pH 3,5–7,5.'), card, page)).toEqual([
    '"23–29 °C" is not the card\'s temperature (23–27 °C)',
    '"pH 3,5–7,5" is not the card\'s pH (4,6–6,2)',
  ])
  expect(checkNumbers(draft('Chịu được pH 7, GH 1–12.'), card, page)).toEqual([
    '"pH 7" is not the card\'s pH (4,6–6,2)',
    '"GH 1–12" is not the card\'s hardness (1–4 dGH)',
  ])
  // One value inside the card's range is fine only when the page says it.
  expect(checkNumbers(draft('Giữ nước quanh 25 °C.'), card, page)).toEqual(['the number "25" is in neither the page text nor the data card'])
  expect(checkNumbers(draft('Độ khó 5/8, khá kén nước.'), card, page)).toEqual(['"5/8" is not the card\'s difficulty (2/8)'])
  expect(checkNumbers(draft('Độ khó 5/8, khá kén nước.'), {}, page)).toEqual(['"5/8": the card gives no difficulty'])
})

test('a tank or adult-size figure must be the card one: after "bể" the tank, after a size word the fish, else either', () => {
  expect(checkNumbers(draft('Cá lớn tới 3,5 cm, bể dài tối thiểu 60 cm. Cần bể rộng, dài từ 60 cm.', ['Cá neon vua (Paracheirodon axelrodi) dài khoảng 3,5 cm.']), card, page)).toEqual([])
  // The page's text says 5 cm and a 75 cm tank; the card says 3,5 and 60.
  expect(checkNumbers(draft('Cá lớn tới 5 cm, cần bể dài 75 cm.'), card, page + ' Cá dài 5 cm. Bể 75 cm.')).toEqual([
    '"5 cm" is not the card\'s adult size (3,5 cm)',
    '"75 cm" is not the card\'s minimum tank (60 cm)',
  ])
  expect(checkNumbers(draft('Bể 90 × 30 cm là đủ.'), card, page)).toEqual(['"90 × 30 cm" is not the card\'s minimum tank (60 cm)'])
  // The nearer word decides: a fish in a tank sentence is still a fish; "bể cá" is a tank; "60 cm x 30 cm" are dimensions.
  expect(checkNumbers(draft('Nên dành một bể riêng cho cá dài 3,5 cm này.', ['Chọn bể quá ngắn vì thấy cá chỉ 3,5 cm; cần bể cá dài 60 cm.', 'Bể có đáy 60 cm x 30 cm.']), card, page)).toEqual([])
  expect(checkNumbers(draft('Tránh nuôi chung với cá dưới 2 cm.'), card, page)).toEqual(['"2 cm" is not the card\'s adult size (3,5 cm)'])
  expect(checkNumbers(draft('Hạ mực nước thấp hơn miệng 5 cm.'), card, page + ' 5 cm')).toEqual(['"5 cm" is neither the card\'s adult size (3,5 cm) nor its minimum tank (60 cm)'])
  // A card without that field: no figure for it at all, even one the page text gives.
  expect(checkNumbers(draft('Cá lớn tới 5 cm, bể 75 cm, nước 23–29 °C.'), {}, page + ' Cá dài 5 cm. Bể 75 cm.')).toEqual([
    '"23–29 °C": the card gives no temperature',
    '"5 cm": the card gives no adult size',
    '"75 cm": the card gives no minimum tank',
  ])
})

test('a number written nowhere on the page is invented: worked-out litres, conversions, rounding', () => {
  expect(checkNumbers(draft('Bể 60 × 30 × 30 cm là khoảng 54 lít, tức 14 gallon.'), card, page)).toEqual(['the number "14" is in neither the page text nor the data card'])
  expect(checkNumbers(draft('Thay 25% nước mỗi tuần.'), card, page)).toEqual(['the number "25" is in neither the page text nor the data card'])
})

test('reference lists (years, page numbers) are not the page saying a number', async () => {
  const c = await loadAll({ root: await content(), lang: 'vi', publicBuild: false })
  const neon = c.species.find(s => s.id === 'paracheirodon-innesi')!
  expect(profile(neon)).toContain('2005') // the writer sees the references
  expect(checkNumbers(draft('Mô tả năm 2005, cá đàn hiền lành.'), cardOf(neon), pageText(neon))).toEqual(['the number "2005" is in neither the page text nor the data card'])
})

test('a part another source speaks for (content/one-voice.json) is not read as the page: its figures are the ones the page stopped giving', async () => {
  const root = await content()
  const at = (await loadAll({ root, lang: 'vi', publicBuild: false })).species.find(s => new Set(s.sections.filter(x => x.key === 'waterConditions').map(x => x.source)).size > 1)!
  const [one, other] = at.sections.filter(x => x.key === 'waterConditions').map(x => x.source)
  const file = join(root, 'species', at.id, 'vi.json')
  const vi = JSON.parse(await readFile(file, 'utf8'))
  vi.sections[`waterConditions:${other}`] = '<p>Nhiệt độ: 11–13 °C</p>'
  await writeFile(file, JSON.stringify(vi, null, 2))
  const read = async () => (await loadAll({ root, lang: 'vi', publicBuild: false })).species.find(s => s.id === at.id)!
  expect(profile(await read())).toContain('11–13')
  await writeFile(join(root, 'one-voice.json'), JSON.stringify({ [at.id]: { waterConditions: one } }))
  const s = await read()
  expect(profile(s)).not.toContain('11–13')
  expect(pageText(s)).not.toContain('11–13')
})

test('the prompt shows the card as the page does, Vietnamese decimals', () => {
  expect(cardBlock(card)).toContain('- pH: 4,6–6,2')
  expect(cardBlock(card)).toContain('- Kích thước trưởng thành: 3,5 cm')
  expect(cardBlock(card)).toContain('- Độ khó: 2/8')
  expect(cardBlock({})).toContain('(trống)')
})

type Call = { prompt: string; schema: { properties?: Record<string, unknown> } }
const isCheck = (a: Call) => 'pass' in (a.schema.properties ?? {})
/** A fake model: drafts with `write(prompt)`, checks with `verdict(prompt)`. */
function fake(write: (prompt: string) => object, verdict: (prompt: string) => object = () => ({ pass: true, problems: [] })) {
  const calls: Call[] = []
  const llm = async <T,>(a: Call) => { calls.push(a); return (isCheck(a) ? verdict(a.prompt) : write(a.prompt)) as T }
  return { llm, calls }
}
// Numbers in the fixture text and cards: none here, so no draft trips the number check by accident.
const OK = { summary: 'Hợp với bể cộng đồng nhỏ, nước mềm, cần nuôi theo đàn.', mistakes: ['Thả đơn lẻ: nên nuôi theo đàn để cá bớt nhát.'] }

test('every published species, indexable or not, the ones readers look for first; checked drafts are approved', async () => {
  const root = await content()
  const { llm, calls } = fake(() => OK)
  const r = await draftSummaries(root, llm, { top: 100, now, publicBuild: false })
  // Staples first (neon, cardinal, discus, angelfish, cherry shrimp, ram), then the most-kept fish, then the rest.
  expect(r.approved.slice(0, 6)).toEqual(['paracheirodon-innesi', 'paracheirodon-axelrodi', 'symphysodon-aequifasciatus', 'pterophyllum-scalare', 'neocaridina-davidi', 'mikrogeophagus-ramirezi'])
  expect(r.approved).toContain('boraras-brigittae') // below the indexing bar, still a page readers open
  expect(r.approved.length).toBe(9)
  expect(r).toMatchObject({ pending: [], failed: [], stopped: '' })
  const first = calls.find(c => !isCheck(c))!.prompt
  expect(first).toContain('Chỉ dùng thông tin có trong hồ sơ')
  expect(first).toContain('THẺ DỮ LIỆU')
  expect(first).not.toMatch(/<p>/)
  expect(calls.find(isCheck)!.prompt).toContain('SUMMARY:')
  expect((await readSummaries(root)).every(s => s.review === 'approved' && !s.problems)).toBe(true)
  // Unchanged pages are not done again.
  expect((await draftSummaries(root, llm, { top: 100, now, publicBuild: false })).approved).toEqual([])
})

test('a draft the check fails is written once more with the problems as notes', async () => {
  const root = await content()
  let n = 0
  const { llm, calls } = fake(() => OK, () => (n++ === 0 ? { pass: false, problems: ['"cần nuôi theo đàn" is not on the page'] } : { pass: true, problems: [] }))
  const r = await draftSummaries(root, llm, { top: 1, now, publicBuild: false })
  expect(r.approved).toEqual(['paracheirodon-innesi'])
  expect(calls.length).toBe(4) // draft, check, redraft, check
  expect(calls[2]!.prompt).toContain('Lỗi phải sửa:\n- "cần nuôi theo đàn" is not on the page')
})

test('a draft with a number off the card skips the model check and goes back; still wrong, it stays pending with the problems', async () => {
  const root = await content()
  const { llm, calls } = fake(() => ({ ...OK, summary: 'Hợp với bể cộng đồng, nước 10–40 °C, nuôi theo đàn.' }))
  const r = await draftSummaries(root, llm, { top: 1, now, publicBuild: false })
  expect(calls.length).toBe(2) // draft, redraft: the number check failed both, no model check
  expect(r.approved).toEqual([])
  expect(r.pending).toEqual([{ id: 'paracheirodon-innesi', problems: ['"10–40 °C" is not the card\'s temperature (20–26 °C)'] }])
  const [s] = await readSummaries(root)
  expect(s).toMatchObject({ id: 'paracheirodon-innesi', review: 'pending', problems: r.pending[0]!.problems })
  const doc = await reviewDoc(root, false)
  expect(doc).toContain('id: `paracheirodon-innesi`')
  expect(doc).toContain('- "10–40 °C" is not the card\'s temperature (20–26 °C)')
  // Its page hasn't changed: not tried again every run.
  expect((await draftSummaries(root, llm, { top: 1, now, publicBuild: false })).pending.map(p => p.id)).toEqual(['paracheirodon-axelrodi'])
  // The owner can still approve it by hand; the check's problems go with the pending state.
  expect(await approveSummaries(root, ['paracheirodon-innesi'])).toEqual(['paracheirodon-innesi'])
  const approved = JSON.parse(await readFile(join(root, 'summaries', 'paracheirodon-innesi.json'), 'utf8'))
  expect(approved.review).toBe('approved')
  expect(approved.problems).toBeUndefined()
  expect(await reviewDoc(root, false)).not.toContain('id: `paracheirodon-innesi`')
})

test('a pending draft from before the check is checked; a changed page is done again', async () => {
  const root = await content()
  const { llm } = fake(() => OK)
  await draftSummaries(root, llm, { top: 2, now, publicBuild: false })
  const file = join(root, 'summaries', 'paracheirodon-innesi.json')
  const s = JSON.parse(await readFile(file, 'utf8'))
  await writeFile(file, JSON.stringify({ ...s, review: 'pending' }))
  await writeFile(join(root, 'summaries', 'paracheirodon-axelrodi.json'), JSON.stringify({ ...s, id: 'paracheirodon-axelrodi', speciesUpdatedAt: '2026-01-01' }))
  expect((await draftSummaries(root, llm, { top: 100, now, publicBuild: false })).approved.slice(0, 2)).toEqual(['paracheirodon-innesi', 'paracheirodon-axelrodi'])
})

// 15 Nov 2026, the chief of staff: a shown summary likely to say what its page dropped comes off the page (pending) until
// it's written again, and is written first, before the fish readers look for first.
test('a summary taken off its page until rewritten is written first, then the most-read', async () => {
  const root = await content()
  const { llm } = fake(() => OK)
  await draftSummaries(root, llm, { top: 100, now, publicBuild: false })
  const file = (id: string) => join(root, 'summaries', `${id}.json`)
  const neon = JSON.parse(await readFile(file('paracheirodon-innesi'), 'utf8')), last = JSON.parse(await readFile(file('boraras-brigittae'), 'utf8'))
  await writeFile(file('paracheirodon-innesi'), JSON.stringify({ ...neon, speciesUpdatedAt: '2026-01-01' })) // due, and read most
  await writeFile(file('boraras-brigittae'), JSON.stringify({ ...last, review: 'pending' })) // taken off its page
  expect((await draftSummaries(root, llm, { top: 1, now, publicBuild: false })).approved).toEqual(['boraras-brigittae'])
  expect((await draftSummaries(root, llm, { top: 1, now, publicBuild: false })).approved).toEqual(['paracheirodon-innesi'])
})

// 15 Nov 2026, the chief of staff: the killifish's summary kept the importer's stock remark the rewrite had taken out of its
// page, and "bred in tanks" a hand fix had. Neither moved the page's date, which was all this step read.
const AXEL = (root: string) => join(root, 'species', 'paracheirodon-axelrodi', 'vi.json')
async function dropLastSection(root: string) {
  const page = JSON.parse(await readFile(AXEL(root), 'utf8'))
  const keys = Object.keys(page.sections)
  await writeFile(AXEL(root), JSON.stringify({ ...page, sections: Object.fromEntries(keys.slice(0, -1).map(k => [k, page.sections[k]])) }))
}
const asBefore = async (root: string) => {
  for (const { writtenFrom: _, ...s } of await readSummaries(root)) await writeFile(join(root, 'summaries', `${s.id}.json`), `${JSON.stringify(s, null, 2)}\n`)
}
const commit = (root: string, what: string) => execSync(`git add -A && git -c user.email=t@example.com -c user.name=t -c commit.gpgsign=false commit -qm '${what}'`, { cwd: dirname(root) })
const gitInit = (root: string) => { execSync('git init -q', { cwd: dirname(root) }); commit(root, 'summaries') }

test('a page whose text changed is summarised again, though its date didn\'t move; a change outside its text is not', async () => {
  const root = await content()
  const { llm } = fake(() => OK)
  await draftSummaries(root, llm, { top: 100, now, publicBuild: false })
  expect((await readSummaries(root)).every(s => s.writtenFrom)).toBe(true)
  const page = JSON.parse(await readFile(AXEL(root), 'utf8'))
  await writeFile(AXEL(root), JSON.stringify({ ...page, quality: { ...page.quality, score: 0.5 } }, null, 1)) // a score, and the file's layout
  expect((await draftSummaries(root, llm, { top: 100, now, publicBuild: false })).approved).toEqual([])
  await dropLastSection(root)
  expect((await draftSummaries(root, llm, { top: 100, now, publicBuild: false })).approved).toEqual(['paracheirodon-axelrodi'])
  expect((await draftSummaries(root, llm, { top: 100, now, publicBuild: false })).approved).toEqual([])
})

test('a summary from before it kept its page\'s text: git says whether the page changed since; one unchanged is stamped, not written again', async () => {
  const root = await content()
  const { llm, calls } = fake(() => OK)
  await draftSummaries(root, llm, { top: 100, now, publicBuild: false })
  await asBefore(root)
  gitInit(root)
  const before = new Map((await readSummaries(root)).map(s => [s.id, s.generatedAt]))
  const innesi = join(root, 'summaries', 'paracheirodon-innesi.json'), raw = await readFile(innesi, 'utf8')
  await dropLastSection(root)
  calls.length = 0
  const later = () => new Date('2026-11-15T00:00:00Z')
  expect((await draftSummaries(root, llm, { top: 100, now: later, publicBuild: false })).approved).toEqual(['paracheirodon-axelrodi'])
  const after = await readSummaries(root)
  expect(after.every(s => s.writtenFrom)).toBe(true)
  expect(after.filter(s => s.generatedAt !== before.get(s.id)).map(s => s.id)).toEqual(['paracheirodon-axelrodi'])
  // Stamped: the field added at the end, the rest of the file as it was, to the character.
  const { writtenFrom } = after.find(s => s.id === 'paracheirodon-innesi')!
  expect(await readFile(innesi, 'utf8')).toBe(raw.replace(/\n\}\n$/, `,\n  "writtenFrom": ${JSON.stringify(writtenFrom)}\n}\n`))
  expect(calls.length).toBe(2) // one draft and its check
}, 30_000)

// Fable's read, 15 Nov 2026: the last commit to touch a summary isn't always the one that wrote it. pristella-maxillaris was
// written 1 Nov, its page changed 2 Nov and a name fix touched the summary 7 Nov: read at the name fix, the page looked
// unchanged, and the summary was stamped and never written again.
test('a summary touched after its page changed, its writing date kept (a name fix), is still written again', async () => {
  const root = await content()
  const { llm } = fake(() => OK)
  await draftSummaries(root, llm, { top: 100, now, publicBuild: false })
  await asBefore(root)
  gitInit(root)
  await dropLastSection(root)
  commit(root, 'the page changes')
  const file = join(root, 'summaries', 'paracheirodon-axelrodi.json')
  const s = JSON.parse(await readFile(file, 'utf8'))
  await writeFile(file, `${JSON.stringify({ ...s, summary: s.summary.replace('nhỏ', 'nhỏ gọn') }, null, 2)}\n`)
  commit(root, 'a name fix in the summary')
  expect((await draftSummaries(root, llm, { top: 100, now, publicBuild: false })).approved).toEqual(['paracheirodon-axelrodi'])
}, 30_000)

// A run's commit rebased on main carries main's newer page beside a summary written from the page the run had: from that
// commit alone the page looks unchanged. So a summary whose writing commit changed its page too is written again.
test('a summary written in the same commit that changed its page is written again, from the page as it is', async () => {
  const root = await content()
  const { llm } = fake(() => OK)
  await draftSummaries(root, llm, { top: 100, now, publicBuild: false })
  await asBefore(root)
  gitInit(root)
  await dropLastSection(root)
  const file = join(root, 'summaries', 'paracheirodon-axelrodi.json')
  await writeFile(file, `${JSON.stringify({ ...JSON.parse(await readFile(file, 'utf8')), generatedAt: '2026-11-01T00:00:00.000Z' }, null, 2)}\n`)
  commit(root, 'a run: the page and its summary')
  expect((await draftSummaries(root, llm, { top: 100, now, publicBuild: false })).approved).toEqual(['paracheirodon-axelrodi'])
  expect((await draftSummaries(root, llm, { top: 100, now, publicBuild: false })).approved).toEqual([])
}, 30_000)

test('without git, a summary from before it kept its page\'s text goes by the page\'s date, as before', async () => {
  const root = await content()
  const { llm } = fake(() => OK)
  await draftSummaries(root, llm, { top: 100, now, publicBuild: false })
  await asBefore(root)
  await dropLastSection(root)
  expect((await draftSummaries(root, llm, { top: 100, now, publicBuild: false })).approved).toEqual([])
})

test('--only redoes the given species, whatever their state', async () => {
  const root = await content()
  const { llm } = fake(() => OK)
  await draftSummaries(root, llm, { top: 100, now, publicBuild: false })
  const later = () => new Date('2026-11-01T00:00:00Z')
  const r = await draftSummaries(root, llm, { top: 100, now: later, publicBuild: false, only: ['danio-margaritatus', 'paracheirodon-axelrodi'] })
  expect(r.approved).toEqual(['paracheirodon-axelrodi', 'danio-margaritatus']) // reading order, not the order given
  expect((await readSummaries(root)).filter(s => s.generatedAt.startsWith('2026-11-01')).map(s => s.id).sort()).toEqual(['danio-margaritatus', 'paracheirodon-axelrodi'])
})

test('bad model output fails that species, nothing written; a failed model call stops the run', async () => {
  const root = await content()
  const bad = await draftSummaries(root, async <T,>() => ({ summary: 'x' }) as T, { top: 1, now, publicBuild: false })
  expect(bad).toMatchObject({ approved: [], failed: ['paracheirodon-innesi'] })
  expect(await readSummaries(root)).toEqual([])
  let n = 0
  const r = await draftSummaries(root, async <T,>(a: Call) => { if (++n > 4) throw new LlmError('usage limit'); return (isCheck(a) ? { pass: true, problems: [] } : OK) as T }, { top: 100, now, publicBuild: false, jobs: 1 })
  expect(r.approved).toEqual(['paracheirodon-innesi', 'paracheirodon-axelrodi'])
  expect(r.stopped).toBe('symphysodon-aequifasciatus: usage limit')
  expect((await readSummaries(root)).map(s => s.id).sort()).toEqual(['paracheirodon-axelrodi', 'paracheirodon-innesi'])
})

test('jobs run species side by side and finish them all', async () => {
  const root = await content()
  let open = 0
  let most = 0
  const llm = async <T,>(a: Call) => { most = Math.max(most, ++open); await new Promise(r => setTimeout(r, 5)); open--; return (isCheck(a) ? { pass: true, problems: [] } : OK) as T }
  const r = await draftSummaries(root, llm, { top: 100, now, publicBuild: false, jobs: 4 })
  expect(r.approved.length).toBe(9)
  expect(most).toBe(4)
})
