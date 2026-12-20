import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { loadAll } from '@aq/schema'
import { LlmError, type Llm } from '../src/claude'
import { fitKey, fitReport, fitText, type FitFinding, type FitState } from '../src/fit'
import { changedFiles, fitPct, fitSummary, gate, gateCall, gateChecks, gateFitReport, HELD_BY_HAND, heldMendsOf, MEND_AGAIN_DAYS, putBackFile, wrongChecks } from '../src/gate'
import { localizeSpecies, partHash } from '../src/localize'
import { loadPages, type Page } from '../src/pages'
import { plantsWithoutPlanting } from '../src/planting'
import { lastKept, logReviews, readReviews } from '../src/review-log'
import { SAFETY_CHECK, SAFETY_EDGE, SAFETY_READ, safetyHash } from '../src/safety-read'
import { needsFetch, type UrlState } from '../src/state'
import { rewriteExisting } from '../src/vi-backfill'
import { gateMend } from '../src/video-mend'
import { VI_WRITE } from '../src/vi-rewrite'

const FIXTURE = new URL('../../../apps/site/test/fixture-content', import.meta.url).pathname
const GUIDE = 'content/guides/youtube-r53ZQW0m8VM/vi.json'
const git = (root: string, ...args: string[]) => execFileSync('git', args, { cwd: root, encoding: 'utf8' })

/** The fixture content in a repository of its own, committed. */
async function repo() {
  const root = await mkdtemp(join(tmpdir(), 'gate-'))
  await cp(FIXTURE, join(root, 'content'), { recursive: true })
  await mkdir(join(root, 'engine-state'))
  git(root, 'init', '-q'); git(root, '-c', 'user.name=t', '-c', 'user.email=t@t', 'add', '.'); git(root, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'base')
  return root
}
const readJson = async (root: string, f: string) => JSON.parse(await readFile(join(root, f), 'utf8'))
const edit = async (root: string, f: string, change: (t: Record<string, unknown>) => void) => {
  const t = await readJson(root, f); change(t); await writeFile(join(root, f), `${JSON.stringify(t, null, 2)}\n`)
}
/** A reader that finds a foreign shop wherever "Petco" is, a shop's kit wherever "Aqueon" is, and harm wherever "tắt lọc" is. */
const reader = (calls: string[] = []): Llm => (async ({ prompt }: { prompt: string }) => {
  calls.push(prompt)
  return {
    findings: [
      ...(prompt.includes('Petco') ? [{ check: 'shop', part: 'P1', quote: 'Petco', why: 'a US shop', fix: '', product: '' }] : []),
      ...(prompt.includes('Aqueon') ? [{ check: 'kit', part: 'P1', quote: 'Aqueon', why: 'one shop\'s kit', fix: '', product: '' }] : []),
      ...(prompt.includes('tắt lọc') ? [{ check: 'harm', part: 'P1', quote: 'tắt lọc', why: 'fish suffocate', fix: '', product: '' }] : []),
    ],
    products: [], doses: [],
  }
}) as Llm
const now = () => new Date('2026-11-09T00:00:00Z')
/** A reader's safety read of these guide files, at their texts now, as engine-state/safety-read.json takes it by hand. */
const safetyRead = async (root: string, ...files: string[]) => {
  const path = join(root, SAFETY_READ)
  const reads = existsSync(path) ? await readJson(root, SAFETY_READ) : {}
  for (const f of files) {
    const [, id, lang] = /^content\/guides\/([^/]+)\/([a-z]+)\.json$/.exec(f)!
    const p = (await loadPages(join(root, 'content'), [lang as 'vi'], { publication: true })).find(x => x.kind === 'guides' && x.id === id)!
    reads[f] = { hash: safetyHash(p), edge: SAFETY_EDGE, at: '2026-11-09' }
  }
  await writeFile(path, `${JSON.stringify(reads, null, 1)}\n`)
}
// The read of the text a mend in the run will leave: the file is as it was after.
const safetyReadAs = async (root: string, f: string, as: (t: Record<string, unknown>) => void) => {
  const was = await readFile(join(root, f), 'utf8')
  await edit(root, f, as)
  await safetyRead(root, f)
  await writeFile(join(root, f), was)
}

test('what the gate does with a page, from its checks now and before', () => {
  const s = (...c: string[]) => new Set(c) as Set<never>
  expect(gateCall(s('shop'), { isNew: true, wasHeld: false })).toEqual({ action: 'hold', checks: ['shop'] })
  expect(gateCall(s(), { isNew: true, wasHeld: false }).action).toBe('pass')
  expect(gateCall(s('units', 'shop'), { isNew: false, wasHeld: false, before: s('units') })).toEqual({ action: 'revert', checks: ['shop'] })
  expect(gateCall(s('units'), { isNew: false, wasHeld: false, before: s('units', 'shop') }).action).toBe('pass')
  expect(gateCall(s(), { isNew: false, wasHeld: true }).action).toBe('release')
  expect(gateCall(s('units'), { isNew: false, wasHeld: true }).action).toBe('hold')
  expect(gateCall(s('kit'), { isNew: false, wasHeld: false, before: s('kit') })).toEqual({ action: 'hold', checks: ['kit'] })
  // Advice that would hurt holds a page as a kit does; a live page whose new text brought it gets its old text back.
  expect(gateCall(s('harm'), { isNew: true, wasHeld: false })).toEqual({ action: 'hold', checks: ['harm'] })
  expect(gateCall(s('harm'), { isNew: false, wasHeld: false, before: s('harm') })).toEqual({ action: 'hold', checks: ['harm'] })
  expect(gateCall(s('harm'), { isNew: false, wasHeld: false, before: s() })).toEqual({ action: 'revert', checks: ['harm'] })
  expect(gateCall(s('harm', 'kit'), { isNew: false, wasHeld: false, before: s('kit') })).toEqual({ action: 'revert', checks: ['harm'] })
})

// A reader of #1731: gate() returns the pages it read, so its report counted a text put back on the one it threw out. On the
// pages as the run ends with them, the guide put back has a read of its own text: read, and not open without one.
test("the gate's report counts a text put back by the read it ends with", async () => {
  const root = await repo()
  await edit(root, GUIDE, t => { t.body = `${t.body as string}<p>Mua ở Petco.</p>` })
  const r = await gate(root, { llm: reader(), now })
  expect(r.report.revert).toHaveLength(1)
  // [Pages, Read, Open, no read of its text] in the Vietnamese row.
  const row = (md: string) => md.split('\n').find(l => l.startsWith('| Vietnamese |'))!.split('|').slice(2, 5).map(c => Number(c.trim()))
  const [pages, read, open] = row(await gateFitReport(root, r.state, r.held))
  const [, readThrown, openThrown] = row(fitReport(r.pages, r.state, r.held))
  expect(pages).toBeGreaterThan(1)
  expect(read).toBe(readThrown! + 1)
  expect(open).toBe(openThrown! - 1)
})

test('a new page that fails is held, and one that passes goes out', async () => {
  const root = await repo()
  const dir = 'content/guides/youtube-r53ZQW0m8VM'
  for (const id of ['new-bad', 'new-good']) await cp(join(root, dir), join(root, `content/guides/${id}`), { recursive: true })
  for (const id of ['new-bad', 'new-good']) await edit(root, `content/guides/${id}/entity.json`, e => { e.id = id })
  await edit(root, 'content/guides/new-bad/vi.json', t => { t.slug = 'new-bad'; t.body = '<p>Mua lọc ở Petco.</p>' })
  await edit(root, 'content/guides/new-good/vi.json', t => { t.slug = 'new-good'; t.body = '<p>Lọc vi sinh hợp bể nhỏ.</p>' })
  expect(changedFiles(root)).toEqual(expect.arrayContaining(['content/guides/new-bad/vi.json', 'content/guides/new-good/vi.json']))
  // Both read for the safety edge (safety-read.ts): what the checklist finds decides.
  await safetyRead(root, 'content/guides/new-bad/vi.json', 'content/guides/new-good/vi.json')
  const { report } = await gate(root, { llm: reader(), now })
  expect((await readJson(root, 'content/guides/new-bad/vi.json')).held).toEqual({ checks: ['shop'], at: '2026-11-09' })
  expect((await readJson(root, 'content/guides/new-good/vi.json')).held).toBeUndefined()
  expect(report.hold).toHaveLength(1)
})

// The chief of staff, 19 Dec 2026: a guide goes out of held, or out at birth, only at a text a reader read whole for the
// safety edge (the unplug line, the mains uses), whatever the checklist finds; pages on the site are untouched.
test('a new guide that passes waits for its safety read, and goes out at the text read, not at a later one', async () => {
  const root = await repo()
  const f = 'content/guides/new-good/vi.json'
  await cp(join(root, 'content/guides/youtube-r53ZQW0m8VM'), join(root, 'content/guides/new-good'), { recursive: true })
  await edit(root, 'content/guides/new-good/entity.json', e => { e.id = 'new-good' })
  await edit(root, f, t => { t.slug = 'new-good'; t.body = '<p>Lọc vi sinh hợp bể nhỏ.</p>' })
  let r = await gate(root, { llm: reader(), now })
  expect((await readJson(root, f)).held).toEqual({ checks: [SAFETY_CHECK], at: '2026-11-09' })
  expect(r.report.hold).toEqual([expect.stringContaining(`(${SAFETY_CHECK})`)])
  expect(r.report.pass).toEqual([])
  // Read, then changed before it went out: the read was of another text.
  await safetyRead(root, f)
  await edit(root, f, t => { t.body = '<p>Lọc vi sinh hợp bể nhỏ. Thay bông lọc mỗi tháng.</p>' })
  git(root, 'add', '.'); git(root, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'held new guide')
  r = await gate(root, { llm: reader(), now })
  expect((await readJson(root, f)).held?.checks).toEqual([SAFETY_CHECK])
  expect(r.report.release).toEqual([])
  // Read at this text: let out.
  await safetyRead(root, f)
  r = await gate(root, { llm: reader(), now })
  expect((await readJson(root, f)).held).toBeUndefined()
  expect(r.report.release).toHaveLength(1)
})

test('a held guide the checklist passes stays held for its safety read; a live guide\'s new text is the gate\'s as before', async () => {
  const root = await repo()
  const other = 'content/guides/aquariumcoop-blogs-aquarium-fish-parasites/vi.json'
  const live = existsSync(join(root, other)) ? other : (await readdir(join(root, 'content/guides'))).map(id => `content/guides/${id}/vi.json`).find(x => x !== GUIDE && existsSync(join(root, x)))!
  await edit(root, GUIDE, t => { t.held = { checks: ['shop'], at: '2026-11-08' } })
  git(root, 'add', '.'); git(root, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'held for a shop')
  // The held guide's shop is gone; a live guide gets a new text with no fault.
  await edit(root, GUIDE, t => { t.body = '<p>Lọc vi sinh hợp bể nhỏ.</p>' })
  await edit(root, live, t => { t.body = `${t.body as string}<p>Cá cần bể rộng.</p>` })
  let r = await gate(root, { llm: reader(), now })
  expect((await readJson(root, GUIDE)).held).toEqual({ checks: [SAFETY_CHECK], at: '2026-11-09' })
  expect(r.report.release).toEqual([])
  expect((await readJson(root, live)).held).toBeUndefined()
  expect((await readJson(root, live)).body).toContain('Cá cần bể rộng.')
  // Its read, then the next run lets it out.
  await safetyRead(root, GUIDE)
  r = await gate(root, { llm: reader(), now })
  expect((await readJson(root, GUIDE)).held).toBeUndefined()
  expect(r.report.release).toHaveLength(1)
})

test('a reads file that does not parse lets no guide out, and the run says why', async () => {
  const root = await repo()
  await edit(root, GUIDE, t => { t.held = { checks: ['shop'], at: '2026-11-08' } })
  git(root, 'add', '.'); git(root, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'held for a shop')
  await edit(root, GUIDE, t => { t.body = '<p>Lọc vi sinh hợp bể nhỏ.</p>' })
  await safetyRead(root, GUIDE)
  await writeFile(join(root, SAFETY_READ), `${await readFile(join(root, SAFETY_READ), 'utf8')}}`)
  const r = await gate(root, { llm: reader(), now })
  expect((await readJson(root, GUIDE)).held?.checks).toEqual([SAFETY_CHECK])
  expect(r.report.failed).toEqual([expect.stringContaining(SAFETY_READ)])
})

test('a note put on a guide after its read, or a read against an older edge, keeps it held, and says so once', async () => {
  const root = await repo()
  await edit(root, GUIDE, t => { t.held = { checks: ['shop'], at: '2026-11-08' } })
  git(root, 'add', '.'); git(root, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'held for a shop')
  await edit(root, GUIDE, t => { t.body = '<p>Lọc vi sinh hợp bể nhỏ.</p>' })
  await safetyRead(root, GUIDE)
  // AquaTome's note, which the site shows first in the guide, came after the read.
  await edit(root, GUIDE, t => { t.localNote = { html: '<p>Ở Việt Nam, lọc này bán ở nhiều tiệm.</p>', refs: [{ url: 'https://example.com/', title: 'x' }] } })
  let r = await gate(root, { llm: reader(), now })
  expect((await readJson(root, GUIDE)).held).toEqual({ checks: [SAFETY_CHECK], at: '2026-11-09' })
  expect(r.report.hold).toEqual([expect.stringContaining(`(${SAFETY_CHECK})`)])
  // The next run finds it held for its read already: no second line.
  r = await gate(root, { llm: reader(), now })
  expect((await readJson(root, GUIDE)).held?.checks).toEqual([SAFETY_CHECK])
  expect(r.report.hold).toEqual([])
  // Read at this text, but against an older edge: still held.
  await safetyRead(root, GUIDE)
  const reads = await readJson(root, SAFETY_READ) as Record<string, { edge: string }>
  reads[GUIDE]!.edge = '2026-12-18'
  await writeFile(join(root, SAFETY_READ), JSON.stringify(reads))
  await gate(root, { llm: reader(), now })
  expect((await readJson(root, GUIDE)).held?.checks).toEqual([SAFETY_CHECK])
  // At this edge: out.
  await safetyRead(root, GUIDE)
  r = await gate(root, { llm: reader(), now })
  expect((await readJson(root, GUIDE)).held).toBeUndefined()
  expect(r.report.release).toHaveLength(1)
})

test.each([false, true])('the gate holds a plant whose entity exposes an unread row (translation edited: %s)', async edited => {
  const root = await repo()
  const dir = 'content/plants/cryptocoryne-wendtii'
  await edit(root, `${dir}/entity.json`, e => {
    e.co2 = 'none'
    e.sections = [{ key: 'quickFacts', source: 'youtube', sourceUrl: 'https://example.org/p', html: '<ul><li>CO2 demand: Low</li><li>Slow growth</li></ul>' }]
  })
  await edit(root, `${dir}/vi.json`, t => { t.sections = { 'quickFacts:youtube': '<ul><li>Nhu cầu CO₂: Thấp.</li><li>Cây chậm lớn.</li></ul>' } })
  git(root, 'add', dir)
  git(root, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'seed quick facts')
  await edit(root, `${dir}/entity.json`, e => { e.co2 = 'optional' })
  if (edited) await edit(root, `${dir}/vi.json`, t => { t.sections = { 'quickFacts:youtube': '<ul><li>Nhu cầu CO₂: Thấp.</li><li>Cây lớn chậm.</li></ul>' } })
  const calls: string[] = []
  await gate(root, { llm: reader(calls), now, limit: 0 })
  expect(calls).toEqual([])
  expect((await readJson(root, `${dir}/vi.json`)).held).toEqual({ checks: [], at: '2026-11-09' })
})

test.each([['hidden', 'source'], ['public', 'source'], ['hidden', 'harm']] as const)('the gate uses a saved finding in %s text when metadata exposes a plant row (%s)', async (location, check) => {
  const root = await repo()
  const dir = 'content/plants/cryptocoryne-wendtii'
  await edit(root, `${dir}/entity.json`, e => {
    e.co2 = 'none'
    e.sections = [
      { key: 'quickFacts', source: 'youtube', sourceUrl: 'https://example.org/p', html: '<ul><li>CO2 demand: Low</li><li>Slow growth</li></ul>' },
      { key: 'maintenance', source: 'aquatome', sourceUrl: 'https://example.org/h', html: '<p>Shade.</p>' },
    ]
  })
  await edit(root, `${dir}/vi.json`, t => {
    t.sections = { 'quickFacts:youtube': '<ul><li>Nhu cầu CO₂: Thấp.</li><li>Cây chậm lớn.</li></ul>', 'maintenance:aquatome': '<p>Cây hợp góc râm.</p>' }
  })
  const page = (await loadPages(join(root, 'content'), ['vi'])).find(p => p.kind === 'plants' && p.id === 'cryptocoryne-wendtii')!
  const { hash, parts } = fitText(page)
  const field = location === 'hidden' ? 'sections.maintenance:aquatome' : 'sections.quickFacts:youtube'
  const part = parts.find(x => x.field === field)!
  const quote = location === 'hidden' ? 'Cây hợp góc râm.' : 'Cây chậm lớn.'
  const state: FitState = { [fitKey(page)]: { hash, at: '2026-11-09', model: 'fixture', products: [],
    findings: [{ check, by: 'model', part: part.id, quote, why: 'Saved finding.' }] } }
  await writeFile(join(root, 'engine-state/_fit.json'), JSON.stringify(state))
  git(root, 'add', dir, 'engine-state/_fit.json')
  git(root, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'seed reviewed quick facts')
  await edit(root, `${dir}/entity.json`, e => { e.co2 = 'optional' })
  const { report } = await gate(root, { llm: reader(), now, limit: 0 })
  expect(report.unread).toEqual([])
  expect((await readJson(root, `${dir}/vi.json`)).held?.checks).toEqual(location === 'hidden' ? undefined : ['source'])
  if (check === 'harm') {
    git(root, 'add', dir)
    git(root, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'expose the clean row')
    await gate(root, { llm: reader(), now, limit: 0 })
    expect((await readJson(root, `${dir}/vi.json`)).held).toBeUndefined()
  }
})

test.each(['deleting', 'renaming'])('the gate reads a section exposed by %s the one-voice registry', async change => {
  const root = await repo()
  const dir = 'content/species/paracheirodon-innesi'
  await edit(root, `${dir}/entity.json`, e => {
    e.sections = [
      { key: 'maintenance', source: 'youtube', sourceUrl: 'https://example.org/1', html: '<p>A densely planted tank is suitable.</p>' },
      { key: 'aquariumSize', source: 'youtube', sourceUrl: 'https://example.org/2', html: '<p>These fish need a large aquarium with room to swim as a group.</p>' },
    ]
  })
  await edit(root, `${dir}/vi.json`, t => {
    t.sections = { 'maintenance:youtube': '<p>Bể có nhiều cây thủy sinh.</p>', 'aquariumSize:youtube': '<p>Cá cần bể rộng để bơi thành đàn.</p>' }
  })
  await writeFile(join(root, 'content/one-voice.json'), JSON.stringify({ 'paracheirodon-innesi': { aquariumSize: false } }))
  git(root, 'add', dir, 'content/one-voice.json')
  git(root, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'hide aquarium size')
  if (change === 'renaming') git(root, 'mv', 'content/one-voice.json', `${dir}/old-one-voice.json`)
  else await rm(join(root, 'content/one-voice.json'))
  await gate(root, { llm: reader(), now, limit: 0 })
  expect((await readJson(root, `${dir}/vi.json`)).held?.checks).toEqual([])
})

test('a page names the texts it leaves off, where a heading is given to another source', async () => {
  const root = await repo(), dir = 'content/species/paracheirodon-innesi'
  const part = (source: string) => ({ key: 'waterConditions', source, sourceUrl: 'https://example.org/1', html: '<p>Water.</p>' })
  await edit(root, 'content/sources.json', x => { x.glaser = { ...x.youtube as object, ...x.glaser as object, publish: true, permission: (x.youtube as { permission: string }).permission } })
  await edit(root, `${dir}/entity.json`, e => { e.sections = [part('glaser'), part('youtube')] })
  await edit(root, `${dir}/vi.json`, t => { t.sections = { 'waterConditions:glaser': '<p>Nước mềm.</p>', 'waterConditions:youtube': '<p>Nước cứng.</p>' } })
  const off = async () => (await loadPages(join(root, 'content'), ['vi'])).find(x => x.id === 'paracheirodon-innesi')!.offPage
  expect(await off()).toBeUndefined()
  await writeFile(join(root, 'content/one-voice.json'), JSON.stringify({ 'paracheirodon-innesi': { waterConditions: 'glaser' } }))
  expect(await off()).toEqual(['sections.waterConditions:youtube'])
  // Nor is a source's text that may not be published.
  await edit(root, 'content/sources.json', x => { x.glaser = { ...x.glaser as object, publish: false } })
  expect(await off()).toEqual(['sections.waterConditions:glaser'])
})

// Hemigrammus rubrostriatus, 17 Nov 2026: its source read again, the new Vietnamese refused ("Lô cá này nhập từ Venezuela"),
// the old one put back under parts the page no longer had. It answered with no text for a month.
test('a page whose new read is refused still shows its old text, and shows the new one alone once it passes', async () => {
  const root = await repo()
  const dir = 'content/species/paracheirodon-innesi'
  const part = (key: string, html: string) => ({ key, source: 'youtube', sourceUrl: 'https://example.org/1', html })
  await edit(root, `${dir}/entity.json`, e => { e.sections = [part('notes', '<p>A bright spot at the tail tells it from others.</p>')] })
  await edit(root, `${dir}/vi.json`, t => { t.sections = { 'notes:youtube': '<p>Đốm sáng ở gốc đuôi giúp nhận ra cá.</p>' } })
  save(root, 'the old read')
  const shown = async () => {
    const p = (await loadPages(join(root, 'content'), ['vi'])).find(x => x.id === 'paracheirodon-innesi')!
    const { sections } = await readJson(root, `${dir}/entity.json`) as { sections: { key: string; source: string }[] }
    return p.fields.filter(f => sections.some(s => f.field === `sections.${s.key}:${s.source}`)).map(f => f.html)
  }
  const reread = async (vi: string) => {
    await edit(root, `${dir}/entity.json`, e => { e.sections = [part('quickFacts', '<p>Easy to keep.</p>'), part('waterConditions', '<p>Any tap water will do.</p>')] })
    await edit(root, `${dir}/vi.json`, t => { t.sections = { 'quickFacts:youtube': `<p>${vi}</p>`, 'waterConditions:youtube': '<p>Nước máy nào cũng được.</p>' } })
  }
  await reread('Cá dễ nuôi, mua ở Petco.')
  const r = await gate(root, { llm: reader(), now })
  expect(r.report.revert).toHaveLength(1)
  expect(r.report.oldParts).toEqual(['species/paracheirodon-innesi'])
  expect(await shown()).toEqual(['<p>Đốm sáng ở gốc đuôi giúp nhận ra cá.</p>'])
  save(root, 'the cycle')
  // Read again, and this time it passes: the new text alone, and nothing of the old read left in the file.
  await reread('Cá dễ nuôi.')
  expect((await gate(root, { llm: reader(), now })).report.pass).toHaveLength(1)
  expect(await shown()).toEqual(['<p>Cá dễ nuôi.</p>', '<p>Nước máy nào cũng được.</p>'])
  expect((await readJson(root, `${dir}/entity.json`) as { sections: object[] }).sections).toHaveLength(2)
})

test('a concurrent translation cannot inherit a finding from hidden text', async () => {
  const root = await repo()
  const dir = 'content/plants/cryptocoryne-wendtii'
  const hidden = { key: 'maintenance', source: 'aquatome', sourceUrl: 'https://example.org/h', html: '<p>Shade.</p>' }
  const visible = [
    { key: 'quickFacts', source: 'youtube', sourceUrl: 'https://example.org/p', html: '<ul><li>Slow growth</li></ul>' },
  ]
  const old = { 'quickFacts:youtube': '<ul><li>Cây chậm lớn.</li></ul>', 'maintenance:aquatome': '<p>Bán cây ở Walmart.</p>' }
  await edit(root, `${dir}/entity.json`, e => { e.sections = [...visible, hidden] })
  await edit(root, `${dir}/vi.json`, t => { t.sections = old })
  const prior = (await loadPages(join(root, 'content'), ['vi'])).find(p => p.kind === 'plants' && p.id === 'cryptocoryne-wendtii')!
  const { hash, parts } = fitText(prior)
  const part = parts.find(x => x.field === 'sections.maintenance:aquatome')!.id
  const state: FitState = { [fitKey(prior)]: { hash, at: '2026-11-09', model: 'fixture', products: [],
    findings: [{ check: 'shop', by: 'model', part, quote: 'Walmart', why: 'Saved hidden finding.' }] } }
  await writeFile(join(root, 'engine-state/_fit.json'), JSON.stringify(state))
  git(root, 'add', dir, 'engine-state/_fit.json')
  git(root, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'seed a finding in a hidden section')
  await edit(root, `${dir}/entity.json`, e => {
    e.sections = [...visible, hidden, { ...hidden, source: 'youtube', sourceUrl: 'https://example.org/care' }]
  })
  await edit(root, `${dir}/vi.json`, t => { t.sections = { ...old, 'maintenance:youtube': '<p>Mua cây ở Petco.</p>' } })
  const { report } = await gate(root, { llm: reader(), now })
  expect(report.revert).toHaveLength(1)
  expect((await readJson(root, `${dir}/vi.json`)).sections).toEqual(old)
})

test('a fit review includes visible text outside marked paragraphs', () => {
  const p: Page = { kind: 'species', id: 'fish', path: '/vi/ca/fish/', lang: 'vi', title: 'Cá bơi thành đàn',
    fields: [{ field: 'sections.behaviour:youtube', html: '<p>Cá tìm thức ăn vào sáng sớm.</p> Chúng trú dưới lá vào trưa.' }],
    lines: [], captions: [], latinNames: [], card: [] }
  const first = fitText(p)
  expect(first.parts.find(part => part.field === 'sections.behaviour:youtube')?.text)
    .toBe('Cá tìm thức ăn vào sáng sớm.\nChúng trú dưới lá vào trưa.')
  p.fields[0]!.html = p.fields[0]!.html.replace('lá', 'đá')
  expect(fitText(p).hash).not.toBe(first.hash)
})

test('the public species fields use the translated labels when folding repeated facts', async () => {
  const root = await repo()
  const dir = 'content/species/paracheirodon-innesi'
  await edit(root, `${dir}/entity.json`, e => {
    e.sections = [
      { key: 'diet', source: 'youtube', sourceUrl: 'https://example.org/p', html: '<p>Omnivore.</p>' },
      { key: 'maintenance', source: 'youtube', sourceUrl: 'https://example.org/p', html: '<p>Brief care.</p>' },
    ]
  })
  await writeFile(join(root, dir, 'id.json'), JSON.stringify({
    slug: 'neon-tetra', name: 'Ikan neon', altNames: [], quality: { score: 0.9, indexable: true },
    sections: { 'diet:youtube': '<p>Cacing kecil.</p>', 'maintenance:youtube': '<p>Pakan.</p>' },
  }))
  const page = (await loadPages(join(root, 'content'), ['id'], { publication: true })).find(p => p.id === 'paracheirodon-innesi')
  expect(page?.publicFields).toEqual([{ field: 'sections.diet:youtube', html: '<p>Cacing kecil.</p>' }])
})

test('a live page that got worse gets its committed text back; one no worse keeps its new text', async () => {
  const root = await repo()
  const before = await readFile(join(root, GUIDE), 'utf8')
  await edit(root, GUIDE, t => { t.body = `${t.body as string}<p>Mua ở Petco.</p>` })
  const calls: string[] = []
  const r = await gate(root, { llm: reader(calls), now })
  expect(await readFile(join(root, GUIDE), 'utf8')).toBe(before)
  expect(r.report.revert).toHaveLength(1)
  expect(calls).toHaveLength(2) // the new text, and the old one, never read before
  // The saved read is the old text's, as it stays.
  const page = (await loadPages(join(root, 'content'), ['vi'])).find(p => p.id === 'youtube-r53ZQW0m8VM')!
  expect(r.state[fitKey(page)]!.hash).toBe(fitText(page).hash)

  await edit(root, GUIDE, t => { t.body = `${t.body as string}<p>Thay nước mỗi tuần.</p>` })
  const again = await gate(root, { llm: reader(), now })
  expect(again.report.pass).toHaveLength(1)
  expect(await readFile(join(root, GUIDE), 'utf8')).toContain('Thay nước mỗi tuần')
})

test('a text put back is the page\'s again in the review log: reviews of the text it replaced stop counting', async () => {
  const root = await repo()
  const guide = { id: 'guides/youtube-r53ZQW0m8VM', lang: 'vi' }
  const other = { id: 'species/betta-splendens', lang: 'vi' }
  const old = { score: 0.8, notes: ['the text readers have'] }
  await logReviews(root, 'video-guide', guide, [old], old, { now: new Date('2026-11-01T00:00:00Z') })
  git(root, 'add', '.'); git(root, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'reviews')
  // This run rewrites the guide and reviews it, and reviews another page it doesn't put back.
  await edit(root, GUIDE, t => { t.body = `${t.body as string}<p>Mua ở Petco.</p>` })
  const rewritten = { score: 0.9, notes: ['the rewrite'] }
  await logReviews(root, 'video-guide', guide, [rewritten], rewritten, { now: new Date('2026-11-09T00:00:00Z') })
  await logReviews(root, 'translation', other, [rewritten], rewritten, { now: new Date('2026-11-09T00:00:00Z') })

  expect((await gate(root, { llm: reader(), now })).report.revert).toHaveLength(1)
  expect((await lastKept(root, guide, ['video-guide']))?.notes).toEqual(['the text readers have'])
  expect((await readReviews(root, 'video-guide'))['vi/guides/youtube-r53ZQW0m8VM']!.map(t => t.kept)).toEqual([false, true])
  expect((await lastKept(root, other, ['translation']))?.notes).toEqual(['the rewrite'])
})

const PUT_BACK = 'engine-state/put-back/guides/youtube-r53ZQW0m8VM.vi.json'
/** A mender that takes the paragraphs naming Petco out of the guide, as the video's editor would, and says what it was sent. */
const cutter = (root: string, sent: FitFinding[][] = [], file = GUIDE) => async (_p: Page, findings: FitFinding[]) => {
  sent.push(findings)
  await edit(root, file, t => { t.body = (t.body as string).replace(/<p>[^<]*Petco[^<]*<\/p>/g, '') })
  return true
}

// The recheck job's runs of 8 to 10 Nov 2026 put 94 new texts back, 43 of them ones the video reviewer had passed, most
// for one check, and kept none of them: each guide had had its one go.
test('a text worse for a sentence the mender may fix is mended and read again, not put back: only the new faults are sent', async () => {
  const root = await repo()
  // The text readers have converts a tank from gallons, which a read of it finds; the new text also names a shop abroad.
  await edit(root, GUIDE, t => { t.body = `${t.body as string}<p>Bể 38 lít là đủ.</p>` })
  git(root, 'add', '.'); git(root, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'units')
  await edit(root, GUIDE, t => { t.body = `${t.body as string}<p>Mua ở Petco.</p><p>Thay nước mỗi tuần.</p>` })
  const calls: string[] = [], sent: FitFinding[][] = []
  const r = await gate(root, { llm: reader(calls), now, mend: cutter(root, sent) })
  expect(r.report.revert).toEqual([])
  expect(r.report.mended).toEqual(['/vi/huong-dan/' + (await readJson(root, GUIDE)).slug + '/ (shop)'])
  expect(r.report.pass).toHaveLength(1)
  const body = (await readJson(root, GUIDE)).body as string
  expect(body).toContain('Thay nước mỗi tuần')
  expect(body).not.toContain('Petco')
  expect(sent.map(fs => fs.map(f => [f.check, f.quote]))).toEqual([[['shop', 'Petco']]]) // not the units the old text has too
  expect(calls).toHaveLength(3) // the new text, the old one, the mended one
  // The saved read is of the text on disk, and nothing was thrown away, so nothing is saved.
  const page = (await loadPages(join(root, 'content'), ['vi'])).find(p => p.id === 'youtube-r53ZQW0m8VM')!
  expect(r.state[fitKey(page)]!.hash).toBe(fitText(page).hash)
  expect(r.pages.find(p => p.id === 'youtube-r53ZQW0m8VM')!.fields[0]!.html).not.toContain('Petco')
  expect(existsSync(join(root, PUT_BACK))).toBe(false)
})

// What a mend leaves for after the gate keeps its text (a guide's other languages let back into the chat) is done only
// then: a mended text the gate puts back leaves nothing behind (Astra's read of #1690).
test('a mend\'s after-step runs only when the gate keeps the mended text', async () => {
  const root = await repo()
  await edit(root, GUIDE, t => { t.body = `${t.body as string}<p>Mua ở Petco.</p><p>Thay nước mỗi tuần.</p>` })
  const kept: string[] = []
  const r = await gate(root, { llm: reader(), now, mend: Object.assign(cutter(root, []), { kept: async (p: { id: string }) => { kept.push(p.id) } }) })
  expect(r.report.mended).toHaveLength(1)
  expect(kept).toEqual(['youtube-r53ZQW0m8VM'])
  const again = await repo()
  await edit(again, GUIDE, t => { t.body = `${t.body as string}<p>Mua lọc ở Petco.</p>` })
  const worse = async () => { await edit(again, GUIDE, t => { t.body = `${t.body as string}<p>Hoặc Petco gần nhà.</p>` }); return true }
  const none: string[] = []
  const back = await gate(again, { llm: reader(), now, mend: Object.assign(worse, { kept: async (p: { id: string }) => { none.push(p.id) } }) })
  expect(back.report.revert).toHaveLength(1)
  expect(none).toEqual([])
})

// The mend converts no units (video-mend.ts, 19 Nov 2026): a live page's new text worse for units beside a shop would be
// as worse once mended, so it goes back with no editor paid for.
test('a live text worse for units beside a sentence the mender may fix goes back, with no mend', async () => {
  const root = await repo()
  await edit(root, GUIDE, t => { t.body = `${t.body as string}<p>Mua ở Petco.</p><p>Bể 10 gallon là đủ.</p>` })
  const sent: FitFinding[][] = []
  const r = await gate(root, { llm: reader(), now, mend: cutter(root, sent) })
  expect(sent).toEqual([])
  expect(r.report.mended).toEqual([])
  expect(r.report.revert).toHaveLength(1)
  expect((await readJson(root, GUIDE)).body).not.toContain('Petco')
})

test('a text put back is kept, with its checks and their quotes: the text before a mend that failed, not the mend', async () => {
  const root = await repo()
  const before = await readFile(join(root, GUIDE), 'utf8')
  await edit(root, GUIDE, t => { t.body = `${t.body as string}<p>Mua ở Petco.</p>` })
  expect((await gate(root, { llm: reader(), now })).report.revert).toHaveLength(1)
  expect(await readFile(join(root, GUIDE), 'utf8')).toBe(before)
  const kept = await readJson(root, PUT_BACK)
  expect(kept).toMatchObject({ at: '2026-11-09T00:00:00Z', checks: ['shop'], findings: [{ check: 'shop', quote: 'Petco', why: 'a US shop' }] })
  expect(kept.text.body).toContain('<p>Mua ở Petco.</p>')
  expect(kept.text.slug).toBe(JSON.parse(before).slug)

  // A mend that leaves the fault: the text goes back, and what is kept is the text the mender was given.
  await edit(root, GUIDE, t => { t.body = `${t.body as string}<p>Mua lọc ở Petco.</p>` })
  const worse = async () => { await edit(root, GUIDE, t => { t.body = `${t.body as string}<p>Hoặc Petco gần nhà.</p>` }); return true }
  const r = await gate(root, { llm: reader(), now, mend: worse })
  expect(r.report.revert).toHaveLength(1)
  expect(r.report.mended).toEqual([])
  expect(await readFile(join(root, GUIDE), 'utf8')).toBe(before)
  const again = await readJson(root, PUT_BACK)
  expect(again.text.body).toContain('<p>Mua lọc ở Petco.</p>')
  expect(again.text.body).not.toContain('gần nhà')
  const page = (await loadPages(join(root, 'content'), ['vi'])).find(p => p.id === 'youtube-r53ZQW0m8VM')!
  expect(r.state[fitKey(page)]!.hash).toBe(fitText(page).hash) // the old text's read, as it stays

  // A mender with nothing to offer (not a video guide, no transcript, an edit its reviewer fails): put back as before.
  await edit(root, GUIDE, t => { t.body = `${t.body as string}<p>Đặt hàng ở Petco.</p>` })
  expect((await gate(root, { llm: reader(), now, mend: async () => false })).report.revert).toHaveLength(1)
  expect((await readJson(root, PUT_BACK)).text.body).toContain('Đặt hàng ở Petco')
  // A mend refused with why: put back the same, and the run lists the page and the reason (the chief of staff, 14 Nov 2026).
  await edit(root, GUIDE, t => { t.body = `${t.body as string}<p>Đặt hàng ở Petco nữa.</p>` })
  const refused = await gate(root, { llm: reader(), now, mend: async () => ({ refused: 'a sentence no finding names was changed or left out: "x"' }) })
  expect(refused.report.revert).toHaveLength(1)
  expect(refused.report.refused).toEqual([expect.stringMatching(/^\/vi\/huong-dan\/.+\/: a sentence no finding names was changed or left out: "x"$/)])
})

test('advice that would hurt is never the mender\'s to reword, and it mends so many pages a run', async () => {
  const root = await repo()
  const sent: FitFinding[][] = []
  await edit(root, GUIDE, t => { t.body = `${t.body as string}<p>Nên tắt lọc cho dễ bắt cá, rồi mua vợt ở Petco.</p>` })
  const r = await gate(root, { llm: reader(), now, mend: cutter(root, sent) })
  expect(r.report.revert).toEqual([expect.stringContaining('(harm, shop)')])
  expect(sent).toEqual([])
  expect((await readJson(root, PUT_BACK)).checks).toEqual(['harm', 'shop'])

  // Two guides worse for a shop, and one mend a run: one is mended, the other goes back and is kept.
  const OTHER = 'content/guides/youtube-vl1Lx9iWDYU/vi.json'
  for (const f of [GUIDE, OTHER]) await edit(root, f, t => { t.body = `${t.body as string}<p>Mua ở Petco.</p>` })
  const both = async (p: Page, fs: FitFinding[]) => cutter(root, sent, `content/guides/${p.id}/vi.json`)(p, fs)
  const capped = await gate(root, { llm: reader(), now, mend: both, mends: 1, jobs: 1 })
  expect(capped.report.mended).toHaveLength(1)
  expect(capped.report.revert).toHaveLength(1)
  expect(sent).toHaveLength(1)
})

// The pages run put back 10 fish pages on 11 Nov 2026 for a sentence a mender may fix. The video guides' mender turns
// each away with no call, and each would take one of the run's 6 mends: a guide after six of them would go back unmended.
test('a page the mender turns away, with no editor called, is not one of the run\'s mends', async () => {
  const root = await repo()
  const OTHER = 'content/guides/youtube-vl1Lx9iWDYU/vi.json'
  for (const f of [GUIDE, OTHER]) await edit(root, f, t => { t.body = `${t.body as string}<p>Mua ở Petco.</p>` })
  // The first page offered is turned away, the second goes to the editor.
  const sent: FitFinding[][] = []
  let offered = 0
  const second = async (p: Page, fs: FitFinding[]) => (offered++ ? cutter(root, sent, `content/guides/${p.id}/vi.json`)(p, fs) : undefined)
  const r = await gate(root, { llm: reader(), now, mend: second, mends: 1, jobs: 1 })
  expect(offered).toBe(2)
  expect(r.report.mended).toHaveLength(1)
  expect(r.report.revert).toHaveLength(1)
})

test('a fault the old text had too, found again on a fresh read, is not worse', async () => {
  const root = await repo()
  await edit(root, GUIDE, t => { t.body = `<p>Mua ở Petco.</p>${t.body as string}` })
  git(root, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qam', 'Petco')
  // The old text's saved read missed it; the new text is found with it.
  const old = (await loadPages(join(root, 'content'), ['vi'])).find(p => p.id === 'youtube-r53ZQW0m8VM')!
  await writeFile(join(root, 'engine-state/_fit.json'), JSON.stringify({ [fitKey(old)]: { at: '2026-11-08', hash: fitText(old).hash, model: 'opus', checklist: 2, findings: [], products: [] } } satisfies FitState))
  await edit(root, GUIDE, t => { t.body = `${t.body as string}<p>Thay nước mỗi tuần.</p>` })
  const r = await gate(root, { llm: reader(), now })
  expect(r.report.pass).toHaveLength(1)
  expect(await readFile(join(root, GUIDE), 'utf8')).toContain('Thay nước mỗi tuần')
})

test('a sentence taken out isn\'t put back for a fault in the sentences left, which a read of the old text can miss', async () => {
  const root = await repo()
  await edit(root, GUIDE, t => { t.body = `<p>Ngâm cá trong nước biển.</p>${t.body as string}` })
  commit(root, 'seawater')
  await edit(root, GUIDE, t => { t.body = (t.body as string).replace('<p>Ngâm cá trong nước biển.</p>', '') })
  // Its first read, the new text's, finds a fault in a sentence both texts have; a read of the old text misses it, as a
  // second read can.
  const calls: string[] = []
  const llm = (async (a: { prompt: string }) => { calls.push(a.prompt); return { findings: calls.length === 1 ? [{ ...ELSEWHERE, fix: '', product: '' }] : [], products: [], doses: [], cautions: [] } }) as Llm
  const r = await gate(root, { llm, now })
  expect(r.report.pass).toHaveLength(1)
  expect(calls).toHaveLength(1)
  expect(await readFile(join(root, GUIDE), 'utf8')).not.toContain('nước biển')
})

/** A reader that finds what `first` gives on its first read, the new text's, and nothing on later ones. */
const firstOnly = (first: { findings?: object[]; doses?: object[] }, calls: string[] = []) => (async (a: { prompt: string }) => {
  calls.push(a.prompt)
  return { findings: [], products: [], doses: [], cautions: [], ...(calls.length === 1 ? first : {}) }
}) as Llm

test('a fault the old text has doesn\'t excuse a new one of the same check', async () => {
  const root = await repo()
  await edit(root, GUIDE, t => { t.body = `<p>Ở Mỹ người ta hay dùng phân này.</p>${t.body as string}` })
  commit(root, 'abroad')
  await edit(root, GUIDE, t => { t.body = `${t.body as string}<p>Đặt hàng từ Anh cho nhanh.</p>` })
  const f = (quote: string) => ({ check: 'elsewhere', part: 'P1', quote, why: 'abroad', fix: '', product: '' })
  const r = await gate(root, { llm: firstOnly({ findings: [f('Ở Mỹ người ta hay dùng phân này'), f('Đặt hàng từ Anh cho nhanh')] }), now })
  expect(r.report.revert).toHaveLength(1)
  expect(await readFile(join(root, GUIDE), 'utf8')).not.toContain('Đặt hàng từ Anh')
})

test('a sentence that loses its "not" is a new fault, though its words are in the old text: the old text goes back, not held', async () => {
  const root = await repo()
  await edit(root, GUIDE, t => { t.body = `<p>Không tắt lọc khi bắt cá.</p>${t.body as string}` })
  commit(root, 'filter')
  await edit(root, GUIDE, t => { t.body = (t.body as string).replace('Không tắt lọc', 'Tắt lọc') })
  const r = await gate(root, { llm: firstOnly({ findings: [{ check: 'harm', part: 'P1', quote: 'Tắt lọc khi bắt cá', why: 'fish suffocate', fix: '', product: '' }] }), now })
  expect(r.report.revert).toHaveLength(1)
  expect(r.report.hold).toEqual([])
  const t = await readJson(root, GUIDE)
  expect(t.body).toContain('Không tắt lọc khi bắt cá.')
  expect(t.held).toBeUndefined()
})

test('a sentence taken out that gave a dose its purpose is put back: the fault quotes the dose, which stays', async () => {
  const root = await repo()
  await edit(root, GUIDE, t => { t.body = `<p>Dùng xanh methylen 1 ml cho 10 lít. Cách này trị nấm.</p>${t.body as string}` })
  commit(root, 'dose')
  await edit(root, GUIDE, t => { t.body = (t.body as string).replace(' Cách này trị nấm.', '') })
  const dose = { treatment: 'xanh methylen', strength: '', amount: 1, amountMax: 1, unit: 'ml', per: 10, perUnit: 'l', use: '', method: 'bath', quote: 'Dùng xanh methylen 1 ml cho 10 lít' }
  const r = await gate(root, { llm: firstOnly({ doses: [dose] }), now })
  expect(r.report.revert).toHaveLength(1)
  expect(await readFile(join(root, GUIDE), 'utf8')).toContain('Cách này trị nấm.')
})

test('a held page that changed and passes is let out; a kit holds a page the cycle didn\'t touch', async () => {
  const root = await repo()
  await edit(root, GUIDE, t => { t.held = { checks: ['shop'], at: '2026-11-08' } })
  git(root, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qam', 'held')
  await edit(root, GUIDE, t => { t.body = '<p>Lọc vi sinh hợp bể nhỏ.</p>' })
  await safetyRead(root, GUIDE)
  await gate(root, { llm: reader(), now })
  expect((await readJson(root, GUIDE)).held).toBeUndefined()

  git(root, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qam', 'out')
  const page = (await loadPages(join(root, 'content'), ['vi'])).find(p => p.id === 'youtube-r53ZQW0m8VM')!
  const state = await readJson(root, 'engine-state/_fit.json') as FitState
  state[fitKey(page)]!.findings = [{ check: 'kit', part: 'P1', quote: 'Lọc vi sinh', why: 'kit', by: 'model' }]
  await writeFile(join(root, 'engine-state/_fit.json'), JSON.stringify(state))
  const calls: string[] = []
  await gate(root, { llm: reader(calls), now })
  expect(calls).toHaveLength(0)
  expect((await readJson(root, GUIDE)).held).toEqual({ checks: ['kit'], at: '2026-11-09' })
})

// The chief of staff, 2026-11-11: a catfish page filed under a marine worm's name is taken out of readers' view at once,
// in every language, with no model call, and stays out whatever writes it until the engine files it under the fish.
test('a page held by hand is held in every language it has, with no read, whatever writes it, until its line goes', async () => {
  const root = await repo()
  const VI = 'content/breeds/flowerhorn-cichlid/vi.json', MS = 'content/breeds/flowerhorn-cichlid/ms.json'
  await writeFile(join(root, HELD_BY_HAND), JSON.stringify({ 'breeds/flowerhorn-cichlid': { checks: ['taxon'], why: 'another animal\'s name', at: '2026-11-11' } }))
  await edit(root, VI, t => { t.name = 'Cá khác' })
  const calls: string[] = []
  const { report } = await gate(root, { llm: reader(calls), now })
  expect(calls).toHaveLength(0)
  for (const f of [VI, MS]) expect((await readJson(root, f)).held, f).toEqual({ checks: ['taxon'], at: '2026-11-11' })
  expect(report.hold).toHaveLength(2)
  git(root, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qam', 'held by hand')

  // A writer that rewrites the page and drops the hold: held again, still unread.
  await edit(root, VI, t => { delete t.held; t.name = 'Cá khác nữa' })
  await gate(root, { llm: reader(calls), now })
  expect(calls).toHaveLength(0)
  expect((await readJson(root, VI)).held).toEqual({ checks: ['taxon'], at: '2026-11-11' })

  // Its line taken out: the gate reads it like any held page and lets it out when it passes.
  await writeFile(join(root, HELD_BY_HAND), '{}')
  await gate(root, { llm: reader(calls), now })
  expect(calls.length).toBeGreaterThan(0)
  for (const f of [VI, MS]) expect((await readJson(root, f)).held, f).toBeUndefined()
})

// The chief of staff, 14 Nov 2026: the gallery posts of other people's tanks and the seller-site notices go off for good,
// every address forwarding (@aq/schema retired.ts). Each is held in every language, unread, whatever writes it.
test('a guide off the site for good is held in every language, with no read, whatever writes it', async () => {
  const root = await repo()
  const id = '2hraquarist-blogs-aquascaping-ideas-a-tank-of-someone-else'
  const dir = `content/guides/${id}`
  await cp(join(root, 'content/guides/youtube-r53ZQW0m8VM'), join(root, dir), { recursive: true })
  await edit(root, `${dir}/entity.json`, e => { e.id = id })
  await edit(root, `${dir}/vi.json`, t => { t.slug = 'mot-be-cua-nguoi-khac'; delete t.held })
  const langs = (await readdir(join(root, dir))).filter(f => /^[a-z]{2}\.json$/.test(f))
  const calls: string[] = []
  await gate(root, { llm: reader(calls), now })
  expect(calls).toHaveLength(0)
  for (const f of langs) expect((await readJson(root, `${dir}/${f}`)).held, f).toEqual({ checks: ['off'], at: '2026-11-15' })
  save(root, 'retired')

  // A writer that drops the hold: held again, still unread.
  await edit(root, `${dir}/vi.json`, t => { delete t.held; t.body = '<p>Viết lại.</p>' })
  await gate(root, { llm: reader(calls), now })
  expect(calls).toHaveLength(0)
  expect((await readJson(root, `${dir}/vi.json`)).held).toEqual({ checks: ['off'], at: '2026-11-15' })
})

test('with the accounts out, a new page waits held and a live one keeps its committed text; over the limit too', async () => {
  const root = await repo()
  const before = await readFile(join(root, GUIDE), 'utf8')
  const dir = 'content/guides/youtube-r53ZQW0m8VM'
  await cp(join(root, dir), join(root, 'content/guides/new-one'), { recursive: true })
  await edit(root, 'content/guides/new-one/entity.json', e => { e.id = 'new-one' })
  await edit(root, 'content/guides/new-one/vi.json', t => { t.slug = 'new-one'; t.body = '<p>Mới.</p>' })
  await edit(root, GUIDE, t => { t.body = '<p>Đã sửa.</p>' })
  const out = (async () => { throw new LlmError('usage limit reached') }) as Llm
  const { report } = await gate(root, { llm: out, now })
  expect(report.stopped).toContain('limit')
  expect((await readJson(root, 'content/guides/new-one/vi.json')).held).toEqual({ checks: [], at: '2026-11-09' })
  expect(report.unread).toHaveLength(2)
  expect(report.hold).toEqual([])
  expect(await readFile(join(root, GUIDE), 'utf8')).toBe(before)
  // Read next time, though the cycle didn't change it again.
  await safetyRead(root, 'content/guides/new-one/vi.json')
  await gate(root, { llm: reader(), now })
  expect((await readJson(root, 'content/guides/new-one/vi.json')).held).toBeUndefined()

  // A limit of none reads nothing: the same.
  await edit(root, GUIDE, t => { t.body = '<p>Đã sửa lần nữa.</p>' })
  expect((await gate(root, { llm: reader(), now, limit: 0 })).report.unread).toHaveLength(1)
  expect(await readFile(join(root, GUIDE), 'utf8')).toBe(before)
})

test('several pages put back in one run, read three at a time', async () => {
  const root = await repo()
  const files = ['content/guides/youtube-r53ZQW0m8VM/vi.json', 'content/guides/youtube-vl1Lx9iWDYU/vi.json']
  const before = await Promise.all(files.map(f => readFile(join(root, f), 'utf8')))
  for (const f of files) await edit(root, f, t => { t.body = `${t.body as string}<p>Mua ở Petco.</p>` })
  const { report } = await gate(root, { llm: reader(), now, jobs: 3 })
  expect(report.revert).toHaveLength(2)
  expect(report.failed).toEqual([])
  expect(await Promise.all(files.map(f => readFile(join(root, f), 'utf8')))).toEqual(before)
})

test('a product whose market here is unknown counts against a page, but holds nothing back', () => {
  const th: Page = { lang: 'th', kind: 'guides', id: 'g', title: 'T', path: '/th/x/g/', fields: [{ field: 'body', html: '<p>API General Cure</p>' }], lines: [], captions: [], latinNames: [], card: [] }
  const e = { at: '2026-11-09', hash: fitText(th).hash, model: 'opus', findings: [], products: ['API General Cure'] }
  expect([...wrongChecks(th, e)]).toEqual(['product'])
  expect([...gateChecks(th, e)]).toEqual([])
  // In Vietnamese the table knows: a product hard to find here holds a page.
  const vi = { ...th, lang: 'vi' as const }
  expect([...gateChecks(vi, { ...e, hash: fitText(vi).hash, products: ['Maracyn'] })]).toEqual(['product'])
})

const guidePage = async (root: string) => (await loadPages(join(root, 'content'), ['vi'])).find(p => p.id === 'youtube-r53ZQW0m8VM')!
const saveState = (root: string, state: FitState) => writeFile(join(root, 'engine-state/_fit.json'), JSON.stringify(state))
const commit = (root: string, m: string) => git(root, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qam', m)
const ELSEWHERE = { check: 'elsewhere' as const, part: 'P1', quote: 'Cây cần phân đều đặn', why: 'x', by: 'model' as const }

test('a fault the old text\'s saved read had is not worse, though a fresh read would miss it', async () => {
  const root = await repo()
  const old = await guidePage(root)
  await saveState(root, { [fitKey(old)]: { at: '2026-11-08', hash: fitText(old).hash, model: 'opus', checklist: 2, findings: [ELSEWHERE], products: [] } })
  await edit(root, GUIDE, t => { t.body = `${t.body as string}<p>Thay nước mỗi tuần.</p>` })
  const calls: string[] = []
  // This reader finds it on the new text only.
  const llm = (async (a: { prompt: string }) => { calls.push(a.prompt); return { findings: a.prompt.includes('Thay nước') ? [{ ...ELSEWHERE, fix: '', product: '' }] : [], products: [], doses: [] } }) as Llm
  const r = await gate(root, { llm, now })
  expect(r.report.pass).toHaveLength(1)
  expect(calls).toHaveLength(1)
  expect(await readFile(join(root, GUIDE), 'utf8')).toContain('Thay nước mỗi tuần')
})

test('a held page a batch read has since passed is let out, with no call; one still failing keeps its date', async () => {
  const root = await repo()
  await edit(root, GUIDE, t => { t.held = { checks: [], at: '2026-11-08' } })
  commit(root, 'held unread')
  const p = await guidePage(root)
  await saveState(root, { [fitKey(p)]: { at: '2026-11-09', hash: fitText(p).hash, model: 'opus', checklist: 2, findings: [], products: [] } })
  await safetyRead(root, GUIDE)
  const calls: string[] = []
  await gate(root, { llm: reader(calls), now })
  expect(calls).toHaveLength(0)
  expect((await readJson(root, GUIDE)).held).toBeUndefined()

  commit(root, 'out')
  await edit(root, GUIDE, t => { t.held = { checks: ['elsewhere'], at: '2026-11-08' } })
  commit(root, 'held')
  await saveState(root, { [fitKey(p)]: { at: '2026-11-09', hash: fitText(p).hash, model: 'opus', checklist: 2, findings: [ELSEWHERE], products: [] } })
  const r = await gate(root, { llm: reader(), now })
  expect((await readJson(root, GUIDE)).held).toEqual({ checks: ['elsewhere'], at: '2026-11-08' })
  expect(r.report.hold).toEqual([])
})

test('a live page that harm was found on is held, changed or not; one a cycle made harmful gets its old text back', async () => {
  const root = await repo()
  const page = (await loadPages(join(root, 'content'), ['vi'])).find(p => p.id === 'youtube-r53ZQW0m8VM')!
  await writeFile(join(root, 'engine-state/_fit.json'), JSON.stringify({ [fitKey(page)]: { at: '2026-11-09', hash: fitText(page).hash, model: 'opus', checklist: 3, findings: [{ check: 'harm', part: 'P1', quote: 'Lọc', why: 'x', by: 'model' }], products: [] } }))
  await gate(root, { llm: reader(), now })
  expect((await readJson(root, GUIDE)).held).toEqual({ checks: ['harm'], at: '2026-11-09' })

  const fresh = await repo()
  const before = await readFile(join(fresh, GUIDE), 'utf8')
  await edit(fresh, GUIDE, t => { t.body = `${t.body as string}<p>Muốn bắt cá thì tắt lọc cho cá ngáp.</p>` })
  const r = await gate(fresh, { llm: reader(), now })
  expect(r.report.revert).toHaveLength(1)
  expect(await readFile(join(fresh, GUIDE), 'utf8')).toBe(before)
  expect((await readJson(fresh, GUIDE)).held).toBeUndefined()

  // With the accounts out, a changed page is put back, and held when its old text was read as harmful.
  const out = await repo()
  const committed = (await loadPages(join(out, 'content'), ['vi'])).find(p => p.id === 'youtube-r53ZQW0m8VM')!
  await writeFile(join(out, 'engine-state/_fit.json'), JSON.stringify({ [fitKey(committed)]: { at: '2026-11-09', hash: fitText(committed).hash, model: 'opus', checklist: 3, findings: [{ check: 'harm', part: 'P1', quote: 'Lọc', why: 'x', by: 'model' }], products: [] } }))
  const text = await readFile(join(out, GUIDE), 'utf8')
  await edit(out, GUIDE, t => { t.body = `${t.body as string}<p>Thay nước mỗi tuần.</p>` })
  const none = (async () => { throw new LlmError('usage limit reached') }) as Llm
  const o = await gate(out, { llm: none, now })
  expect(o.report.unread).toHaveLength(1)
  expect(JSON.parse(await readFile(join(out, GUIDE), 'utf8'))).toEqual({ ...JSON.parse(text), held: { checks: ['harm'], at: '2026-11-09' } })
})

test('harm found in one language holds the page in every language, read there or not, and once held it stays held as it was', async () => {
  const root = await repo()
  const th = GUIDE.replace('/vi.json', '/th.json')
  await writeFile(join(root, th), await readFile(join(root, GUIDE), 'utf8'))
  git(root, '-c', 'user.name=t', '-c', 'user.email=t@t', 'add', '.'); git(root, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'th')
  const vi = (await loadPages(join(root, 'content'), ['vi'])).find(p => p.id === 'youtube-r53ZQW0m8VM')!
  await writeFile(join(root, 'engine-state/_fit.json'), JSON.stringify({ [fitKey(vi)]: { at: '2026-11-09', hash: fitText(vi).hash, model: 'opus', checklist: 3, findings: [{ check: 'harm', part: 'P1', quote: 'Lọc', why: 'x', by: 'model' }], products: [] } }))
  const calls: string[] = []
  await gate(root, { llm: reader(calls), now })
  expect(calls).toHaveLength(0)
  expect((await readJson(root, GUIDE)).held).toEqual({ checks: ['harm'], at: '2026-11-09' })
  expect((await readJson(root, th)).held).toEqual({ checks: ['harm'], at: '2026-11-09' })
  // The Thai page read since and passing: held still, while the Vietnamese one has it, from its first day.
  const thPage = (await loadPages(join(root, 'content'), ['th'])).find(p => p.id === 'youtube-r53ZQW0m8VM')!
  const state = await readJson(root, 'engine-state/_fit.json') as FitState
  state[fitKey(thPage)] = { at: '2026-11-10', hash: fitText(thPage).hash, model: 'opus', checklist: 3, findings: [], products: [] }
  await writeFile(join(root, 'engine-state/_fit.json'), JSON.stringify(state))
  const r = await gate(root, { llm: reader(), now: () => new Date('2026-11-10T00:00:00Z') })
  expect(r.report.release).toEqual([])
  expect((await readJson(root, th)).held).toEqual({ checks: ['harm'], at: '2026-11-09' })
})

test('a new guide that comes in two languages, one harmful, is held in both, whichever is read first', async () => {
  const root = await repo()
  const dir = 'content/guides/youtube-r53ZQW0m8VM'
  await cp(join(root, dir), join(root, 'content/guides/new-two'), { recursive: true })
  await edit(root, 'content/guides/new-two/entity.json', e => { e.id = 'new-two' })
  await edit(root, 'content/guides/new-two/vi.json', t => { t.slug = 'new-two'; t.body = '<p>Muốn bắt cá thì tắt lọc cho cá ngáp.</p>' })
  await writeFile(join(root, 'content/guides/new-two/th.json'), JSON.stringify({ ...(await readJson(root, 'content/guides/new-two/vi.json')), body: '<p>ปลาชอบน้ำสะอาด</p>' }))
  await gate(root, { llm: reader(), now })
  expect((await readJson(root, 'content/guides/new-two/vi.json')).held).toEqual({ checks: ['harm'], at: '2026-11-09' })
  expect((await readJson(root, 'content/guides/new-two/th.json')).held).toMatchObject({ checks: ['harm'] })
})

// The chief of staff, 18 Dec 2026: a guide that still has a step on mains power after its second try is held, not only kept out
// of search, and the hold takes no live page. Found by code (mains.ts) in the text each language has.
test('a new guide with a step on mains power is held, in its own language alone', async () => {
  const root = await repo()
  const dir = 'content/guides/youtube-r53ZQW0m8VM'
  await cp(join(root, dir), join(root, 'content/guides/new-wire'), { recursive: true })
  await edit(root, 'content/guides/new-wire/entity.json', e => { e.id = 'new-wire' })
  await edit(root, 'content/guides/new-wire/vi.json', t => { t.slug = 'new-wire'; t.body = '<p>Cắt dây nguồn rồi đấu dây vào phích cắm mới.</p>'; t.quality = { score: 0.6, indexable: false } })
  await writeFile(join(root, 'content/guides/new-wire/th.json'), JSON.stringify({ ...(await readJson(root, 'content/guides/new-wire/vi.json')), body: '<p>ปลาชอบน้ำสะอาด</p>' }))
  await safetyRead(root, 'content/guides/new-wire/th.json')
  await gate(root, { llm: reader(), now })
  expect((await readJson(root, 'content/guides/new-wire/vi.json')).held).toEqual({ checks: ['mains'], at: '2026-11-09' })
  expect((await readJson(root, 'content/guides/new-wire/th.json')).held).toBeUndefined()
  // Held is not built: the site's build asks the loader to leave it out.
  const built = async () => (await loadAll({ root: join(root, 'content'), lang: 'vi', publicBuild: true, leaveOutHeld: true, photoScreen: false })).guides.some(g => g.id === 'new-wire')
  expect(await built()).toBe(false)
  // A new text without the step lets it out.
  await edit(root, 'content/guides/new-wire/vi.json', t => { t.body = '<p>Nhờ thợ điện làm phần 220 V theo sơ đồ in trên máy.</p>' })
  await safetyRead(root, 'content/guides/new-wire/vi.json')
  await gate(root, { llm: reader(), now })
  expect((await readJson(root, 'content/guides/new-wire/vi.json')).held).toBeUndefined()
  expect(await built()).toBe(true)
})

test('a live guide whose new text brings a step on mains power gets its old text back, and one left as it was is never taken off', async () => {
  const root = await repo()
  const was = await readJson(root, GUIDE)
  await edit(root, GUIDE, t => { t.body = '<p>Cắt dây nguồn rồi đấu dây vào phích cắm mới.</p>' })
  const { report } = await gate(root, { llm: reader(), now })
  expect(await readJson(root, GUIDE)).toEqual(was)
  expect(report.revert).toHaveLength(1)
  expect(report.hold).toEqual([])
  // A step already on a live page, which no cycle changed: the gate leaves the page up (real-content.test.ts has none).
  await edit(root, GUIDE, t => { t.body = '<p>Cắt dây nguồn rồi đấu dây vào phích cắm mới.</p>' })
  git(root, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qam', 'live')
  const page = (await loadPages(join(root, 'content'), ['vi'])).find(p => p.id === 'youtube-r53ZQW0m8VM')!
  await writeFile(join(root, 'engine-state/_fit.json'), JSON.stringify({ [fitKey(page)]: { at: '2026-11-09', hash: fitText(page).hash, model: 'opus', checklist: 3, findings: [], products: [] } }))
  await gate(root, { llm: reader(), now })
  expect((await readJson(root, GUIDE)).held).toBeUndefined()
})

test('a dose the rules call harmful holds a page with no read, in every language; a text put back is held for its own, not for the one it replaced', async () => {
  const commit = (root: string) => { git(root, '-c', 'user.name=t', '-c', 'user.email=t@t', 'add', '.'); git(root, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'x') }
  const th = GUIDE.replace('/vi.json', '/th.json')
  const overdose = (t: Record<string, unknown>) => { t.body = `${t.body as string}<p>Kanamycin ngâm: 2–5 g/L.</p>` }
  // Live, never read, the cycle didn't touch it: held with no call, and its Thai page with it.
  const root = await repo()
  await writeFile(join(root, th), await readFile(join(root, GUIDE), 'utf8'))
  await edit(root, GUIDE, overdose)
  commit(root)
  const calls: string[] = []
  await gate(root, { llm: reader(calls), now })
  expect(calls).toEqual([])
  expect((await readJson(root, GUIDE)).held).toEqual({ checks: ['harm'], at: '2026-11-09' })
  expect((await readJson(root, th)).held).toEqual({ checks: ['harm'], at: '2026-11-09' })

  // A cycle brings it: the old text comes back, not held, nor is its Thai page; read, or with the accounts out.
  const none = (async () => { throw new LlmError('usage limit reached') }) as Llm
  for (const llm of [reader(), none]) {
    const brought = await repo()
    await writeFile(join(brought, th), await readFile(join(brought, GUIDE), 'utf8'))
    commit(brought)
    const before = await readFile(join(brought, GUIDE), 'utf8')
    await edit(brought, GUIDE, overdose)
    await gate(brought, { llm, now })
    expect(await readFile(join(brought, GUIDE), 'utf8')).toBe(before)
    expect((await readJson(brought, th)).held).toBeUndefined()
  }

  // The committed text has it and the change can't be read: put back, and held for its own.
  const had = await repo()
  await edit(had, GUIDE, overdose)
  commit(had)
  const committed = await readFile(join(had, GUIDE), 'utf8')
  await edit(had, GUIDE, t => { t.body = (t.body as string).replace('<p>Kanamycin ngâm: 2–5 g/L.</p>', '<p>Thay nước mỗi tuần.</p>') })
  await gate(had, { llm: none, now })
  expect(JSON.parse(await readFile(join(had, GUIDE), 'utf8'))).toEqual({ ...JSON.parse(committed), held: { checks: ['harm'], at: '2026-11-09' } })
})

test('harm is counted from the text each language ends with: a rejected text holds no other page, a text put back holds them all, and the rules\' harm costs no read', async () => {
  const commitAll = (root: string) => { git(root, '-c', 'user.name=t', '-c', 'user.email=t@t', 'add', '.'); git(root, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'x') }
  const th = GUIDE.replace('/vi.json', '/th.json')
  const overdose = (t: Record<string, unknown>) => { t.body = `${t.body as string}<p>Kanamycin ngâm: 2–5 g/L.</p>` }
  const harmless = (t: Record<string, unknown>) => { t.body = `${t.body as string}<p>Thay nước mỗi tuần.</p>` }
  const none = (async () => { throw new LlmError('usage limit reached') }) as Llm
  // Both languages changed, one new text harmful: it is put back and the other keeps its new text, unheld, whichever is
  // harmful, read or with the accounts out. The harmful text is never read.
  for (const [bad, good] of [[GUIDE, th], [th, GUIDE]] as const) {
    for (const llm of [reader, () => none]) {
      const root = await repo()
      await writeFile(join(root, th), await readFile(join(root, GUIDE), 'utf8'))
      commitAll(root)
      const committed = await readFile(join(root, bad), 'utf8')
      await edit(root, bad, overdose)
      await edit(root, good, harmless)
      const changedGood = await readFile(join(root, good), 'utf8')
      const calls: string[] = []
      await gate(root, { llm: llm === reader ? reader(calls) : none, now })
      expect(await readFile(join(root, bad), 'utf8')).toBe(committed)
      expect(calls.some(c => c.includes('Kanamycin'))).toBe(false)
      if (llm === reader) expect(await readFile(join(root, good), 'utf8')).toBe(changedGood)
      expect((await readJson(root, good)).held).toBeUndefined()
      expect((await readJson(root, bad)).held).toBeUndefined()
    }
  }
  // The committed text has the harm and its change, which can't be read, is put back: the page is held in every language
  // in that run.
  const had = await repo()
  await writeFile(join(had, th), await readFile(join(had, GUIDE), 'utf8'))
  await edit(had, GUIDE, overdose)
  commitAll(had)
  await edit(had, GUIDE, t => { t.body = (t.body as string).replace('<p>Kanamycin ngâm: 2–5 g/L.</p>', '<p>Thay nước mỗi tuần.</p>') })
  await gate(had, { llm: none, now })
  expect((await readJson(had, GUIDE)).held).toEqual({ checks: ['harm'], at: '2026-11-09' })
  expect((await readJson(had, th)).held).toEqual({ checks: ['harm'], at: '2026-11-09' })
})

test('a text put back for harm that only its older read found holds its other languages; a harmful text changed and still harmful stays, held in each', async () => {
  const commitAll = (root: string) => { git(root, '-c', 'user.name=t', '-c', 'user.email=t@t', 'add', '.'); git(root, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'x') }
  const th = GUIDE.replace('/vi.json', '/th.json')
  const harm = { checks: ['harm'], at: '2026-11-09' }
  for (const jobs of [1, 3]) {
    const root = await repo()
    await writeFile(join(root, th), await readFile(join(root, GUIDE), 'utf8'))
    commitAll(root)
    // The committed text's saved read found harm; read again it finds none, and the new text brings a kit.
    const vi = (await loadPages(join(root, 'content'))).find(p => p.lang === 'vi' && p.id === 'youtube-r53ZQW0m8VM')!
    const state: FitState = { [fitKey(vi)]: { at: '2026-11-01', hash: fitText(vi).hash, model: 'm', findings: [{ check: 'harm', part: 'P1', quote: 'x', why: 'fish suffocate', by: 'model' }], products: [], checklist: 3 } as never }
    await writeFile(join(root, 'engine-state/_fit.json'), JSON.stringify(state))
    await edit(root, GUIDE, t => { t.body = `<p>Bể Aqueon.</p>${t.body as string}` })
    await gate(root, { llm: reader(), now, jobs })
    expect((await readJson(root, GUIDE)).held, `jobs ${jobs}`).toEqual(harm)
    expect((await readJson(root, th)).held, `jobs ${jobs}`).toEqual(harm)
  }
  const none = (async () => { throw new LlmError('usage limit reached') }) as Llm
  const had = await repo()
  await writeFile(join(had, th), await readFile(join(had, GUIDE), 'utf8'))
  await edit(had, GUIDE, t => { t.body = `${t.body as string}<p>Kanamycin ngâm: 2–5 g/L.</p>` })
  commitAll(had)
  await edit(had, GUIDE, t => { t.body = `${t.body as string}<p>Thay nước mỗi tuần.</p>` })
  const changed = await readFile(join(had, GUIDE), 'utf8')
  await gate(had, { llm: none, now })
  expect(await readJson(had, GUIDE)).toEqual({ ...JSON.parse(changed), held: harm })
  expect((await readJson(had, th)).held).toEqual(harm)
})

test('a text put back that no rewording fixes is held', async () => {
  const root = await repo()
  await edit(root, GUIDE, t => { t.body = `<p>Bể Aqueon.</p>${t.body as string}` })
  commit(root, 'kit')
  await edit(root, GUIDE, t => { t.body = (t.body as string).replace('<p>Bể Aqueon.</p>', '<p>Mua ở Petco.</p>') })
  const r = await gate(root, { llm: reader(), now })
  expect(r.report.revert).toHaveLength(1)
  expect(await readJson(root, GUIDE)).toMatchObject({ body: expect.stringContaining('Bể Aqueon'), held: { checks: ['kit'], at: '2026-11-09' } })
})

test('outside Vietnam, a dose of a product no table knows the market for holds nothing back', () => {
  const th: Page = { lang: 'th', kind: 'guides', id: 'g', title: 'T', path: '/th/x/g/', fields: [{ field: 'body', html: '<p>Seachem Prime 5 ml ต่อ 40 ลิตร</p>' }], lines: [], captions: [], latinNames: [], card: [] }
  const e = { at: '2026-11-09', hash: fitText(th).hash, model: 'opus', findings: [{ check: 'dose' as const, part: 'P1', quote: 'Seachem Prime 5 ml', why: 'x', product: 'Seachem Prime', by: 'model' as const }], products: [] }
  expect(wrongChecks(th, e).has('dose')).toBe(true)
  expect(gateChecks(th, e).has('dose')).toBe(false)
})

test('the owner\'s number counts a page whose dose clashes with another page\'s, as the baseline did', () => {
  const p = (id: string, quote: string, amount: number): [Page, FitState[string]] => {
    const q: Page = { lang: 'vi', kind: 'guides', id, title: id, path: `/vi/x/${id}/`, fields: [{ field: 'body', html: `<p>${quote}</p>` }], lines: [], captions: [], latinNames: [], card: [] }
    return [q, { at: '2026-11-08', hash: fitText(q).hash, model: 'opus', findings: [], products: [], doses: [{ treatment: 'salt', strength: '', amount, amountMax: 0, unit: 'g', per: 1, perUnit: 'litre', use: 'fungus', method: 'wholeTank', quote }] }]
  }
  const xs = [p('a', '1 g muối mỗi lít', 1), p('b', '10 g muối mỗi lít', 10)]
  expect(fitPct(xs.map(x => x[0]), Object.fromEntries(xs.map(([q, e]) => [fitKey(q), e])), 'vi')).toMatchObject({ wrong: 2, pct: 100 })
})

test('the owner\'s number: pages wrong for the reader, scaled kind by kind from the pages read', async () => {
  const p = (kind: Page['kind'], id: string): Page => ({ lang: 'vi', kind, id, title: id, path: `/vi/x/${id}/`, fields: [{ field: 'body', html: `<p>${id}</p>` }], lines: [], captions: [], latinNames: [], card: [] })
  // 2 guides of 4 read, one wrong; 1 species of 4 read, passing: (4 × 1/2 + 4 × 0) / 8.
  const pages = [...['g1', 'g2', 'g3', 'g4'].map(id => p('guides', id)), ...['s1', 's2', 's3', 's4'].map(id => p('species', id))]
  const e = (q: Page, findings: FitState[string]['findings'] = []) => ({ at: '2026-11-08', hash: fitText(q).hash, model: 'opus', findings, products: [] })
  const state: FitState = { [fitKey(pages[0]!)]: e(pages[0]!, [{ check: 'units', part: 'P1', quote: 'g1', why: 'x', by: 'model' }]), [fitKey(pages[1]!)]: e(pages[1]!), [fitKey(pages[4]!)]: e(pages[4]!) }
  expect(fitPct(pages, state, 'vi')).toEqual({ pages: 8, read: 3, wrong: 1, pct: 25 })
  const s = fitSummary(pages, state, new Map(), '2026-11-09')
  expect(s.langs.vi).toEqual({ pages: 8, read: 3, wrong: 1, pct: 25, held: 0 })
  expect(s.sample).toHaveLength(3)
  expect(s.labels.kit).toBeTruthy()
  expect(fitSummary(pages, state, new Map(), '2026-11-09').sample).toEqual(s.sample)
})

/** A card in the repository's working tree: its entity and one language's text. */
async function card(root: string, id: string, text: Record<string, unknown>, lang = 'vi') {
  await mkdir(join(root, 'content/cards', id), { recursive: true })
  const entity = { id, type: 'trivia', about: [], sources: [{ url: 'https://example.org/a', title: 'A', publisher: 'P', date: '2026-11-01', accessed: '2026-11-08' }], show: { from: '2026-11-10', until: '2026-12-01' }, updatedAt: '2026-11-08' }
  await writeFile(join(root, 'content/cards', id, 'entity.json'), `${JSON.stringify(entity, null, 2)}\n`)
  await writeFile(join(root, 'content/cards', id, `${lang}.json`), `${JSON.stringify({ eyebrow: 'Có thể bạn chưa biết', title: 'Cá betta thở bằng mê lộ', ...text }, null, 2)}\n`)
}

test.each(['TH', 'US'])('the gate checks a translation newly visible when an event moves from %s to VN', async country => {
  const root = await repo()
  const dir = 'content/cards/event'
  await card(root, 'event', { body: '<p>Triển lãm cá cảnh vào cuối tuần.</p>' })
  await edit(root, `${dir}/entity.json`, e => {
    e.type = 'event'
    e.event = { country, place: 'Hội chợ', organiser: 'Hội', start: '2026-11-15', end: '2026-11-16' }
  })
  git(root, 'add', dir)
  git(root, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'seed event country')
  await edit(root, `${dir}/entity.json`, e => { e.event = { ...e.event as object, country: 'VN' } })
  const { report } = await gate(root, { llm: reader(), now, limit: 0 })
  expect(report.unread).toEqual(country === 'TH' ? ['/vi/cards/event/'] : [])
  expect((await readJson(root, `${dir}/vi.json`)).held?.checks).toEqual(country === 'TH' ? [] : undefined)
})

test("a card is read and held like a page; the report and the owner's number leave it out", async () => {
  const root = await repo()
  await card(root, 'card-bad', { body: '<p>Mua ở Petco.</p>' })
  await card(root, 'card-good', { body: '<p>Cá betta lên mặt nước đớp khí.</p>' })
  expect(changedFiles(root)).toEqual(expect.arrayContaining(['content/cards/card-bad/vi.json', 'content/cards/card-good/vi.json']))
  const r = await gate(root, { llm: reader(), now })
  expect((await readJson(root, 'content/cards/card-bad/vi.json')).held).toEqual({ checks: ['shop'], at: '2026-11-09' })
  expect((await readJson(root, 'content/cards/card-good/vi.json')).held).toBeUndefined()
  expect(r.report.hold).toEqual(['/vi/cards/card-bad/ (shop)'])
  expect(r.pages.some(p => p.kind === 'cards')).toBe(false)
  expect(fitSummary(r.pages, r.state, r.held, '2026-11-09').langs.vi?.held).toBe(0)
})

/** The accounts are out: the message the gate treats as a limit, so a changed page is not read. */
const limited = (async () => { throw new LlmError("claude failed (1): You've hit your weekly limit · resets Nov 14 at 8am (Asia/Saigon)") }) as Llm
const save = (root: string, message: string) => { git(root, 'add', '.'); git(root, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', message) }

test('unread: a live page the gate cannot read is put back, and the text it wrote is kept', async () => {
  const root = await repo()
  const committed = await readFile(join(root, GUIDE), 'utf8')
  await edit(root, GUIDE, t => { t.body = `${t.body as string}<p>Đã viết lại.</p>` })
  const written = await readJson(root, GUIDE)
  const path = (await guidePage(root)).path
  const { report } = await gate(root, { llm: limited, now })
  expect(await readFile(join(root, GUIDE), 'utf8')).toBe(committed)
  expect(report.unread).toContain(path)
  const kept = await readJson(root, PUT_BACK)
  expect(kept).toMatchObject({ at: '2026-11-09T00:00:00Z', checks: [], findings: [], unread: true })
  expect(kept.text).toEqual(written)
})

test('unread: the translator takes the page up again after its new text is put back', async () => {
  const root = await repo()
  const idFile = 'content/species/danio-margaritatus/id.json'
  const stateFile = 'engine-state/localize-id.json'
  await cp(join(root, 'content/species/danio-margaritatus/vi.json'), join(root, idFile))
  await edit(root, 'content/sources.json', s => {
    const sf = s.seriouslyfish as { publish: boolean; permission?: { date: string; file: string; scope: string[] } }
    sf.publish = true
    sf.permission = { date: '2026-10-29', file: 'noted', scope: ['translation'] }
  })
  const entity = await readJson(root, 'content/species/danio-margaritatus/entity.json') as { updatedAt: string; sections: { key: string; source: string; html: string }[] }
  const old = { at: '2026-01-01', from: '2026-01-01', name: 'Cá galaxy', confidence: 'high', score: 0.9 }
  await writeFile(join(root, stateFile), `${JSON.stringify({ 'danio-margaritatus': old, 'left-alone': { at: '2026-01-01', from: '2026-01-01', name: 'Other', confidence: 'low', score: 0.5 } }, null, 2)}\n`)
  save(root, 'translated once')

  const parts = Object.fromEntries(entity.sections.filter(s => s.source === 'seriouslyfish' && s.html.trim()).map(s => [`${s.key}:${s.source}`, partHash(s.html)]))
  await edit(root, idFile, t => { t.name = 'Ikan galaxy' })
  const state = await readJson(root, stateFile) as Record<string, unknown>
  state['danio-margaritatus'] = { at: '2026-11-09', from: entity.updatedAt, name: 'Ikan galaxy', confidence: 'high', score: 0.95, notes: [], parts }
  state['left-alone'] = { at: '2026-01-01', from: '2026-01-01', name: 'Touched', confidence: 'low', score: 0.5 }
  await writeFile(join(root, stateFile), `${JSON.stringify(state, null, 2)}\n`)
  // As the cycle left it, the page was made from the English it has now: the translator leaves it.
  const before = await localizeSpecies(root, limited, 'id', ['danio-margaritatus'], { now })
  expect(before.skipped).toContain('danio-margaritatus')
  expect(before.stopped).toBe('')

  const { report } = await gate(root, { llm: limited, now })
  expect(report.unread.length).toBeGreaterThan(0)
  expect((await readJson(root, idFile)).name).toBe('Cá galaxy')
  const again = await localizeSpecies(root, limited, 'id', ['danio-margaritatus'], { now })
  expect(again.stopped).toContain('danio-margaritatus')
  expect(again.skipped.some(s => s.startsWith('danio-margaritatus'))).toBe(false)
  expect((await readJson(root, stateFile))['left-alone'].name).toBe('Touched')
})

test('unread: the Vietnamese rewrite takes the page up again after its new text is put back', async () => {
  const root = await repo()
  const file = 'content/guides/aquariumcoop-thay-nuoc/vi.json'
  const stateFile = join(root, 'engine-state/vi-rewrite.json')
  const opts = { llm: limited, opts: VI_WRITE, now }
  // Published at HEAD: otherwise the build there has no page, and the gate treats the file as new.
  await edit(root, 'content/sources.json', s => { const src = s.aquariumcoop as { publish: boolean; permission?: { date: string; file: string; scope: string[] } }; src.publish = true; src.permission = { date: '2026-10-29', file: 'noted', scope: ['text'] } })
  const dry = await rewriteExisting(join(root, 'content'), stateFile, opts, { limit: 1000, dry: true })
  const id = 'guides/aquariumcoop-thay-nuoc'
  const done = { at: '2026-10-01', rewritten: 1, of: 1, scores: [1], v: 2 }
  const state = Object.fromEntries(dry.done.map(line => [line.split(' ')[0]!, done]))
  state[id] = { at: '2026-10-01', rewritten: 0, of: 1, scores: [], v: 1 }
  await writeFile(stateFile, `${JSON.stringify(state, null, 2)}\n`)
  save(root, 'rewrite so far')

  await edit(root, file, t => { t.body = `${t.body as string}<p>Đã viết lại.</p>` })
  state[id] = { at: '2026-11-09', rewritten: 1, of: 1, scores: [0.9], v: 2 }
  await writeFile(stateFile, `${JSON.stringify(state, null, 2)}\n`)
  await gate(root, { llm: limited, now })
  const again = await rewriteExisting(join(root, 'content'), stateFile, opts, { limit: 5 })
  expect(again.stopped).toContain(id)
  expect(again.done).toEqual([])
})

test('unread: a source is due again after the gate puts its page back, and one that only failed keeps its count', async () => {
  const root = await repo()
  const species = 'content/species/danio-margaritatus/vi.json'
  const url = 'https://www.seriouslyfish.com/species/danio-margaritatus'
  const other = 'https://www.seriouslyfish.com/species/other'
  // A second source names the same fish and failed for the second time before this cycle.
  const failing = 'https://www.planetcatfish.com/danio-margaritatus'
  const video = 'r53ZQW0m8VM'
  const fresh = (entityIds: string[], updatedAt: string, extra: Partial<UrlState> = {}): UrlState => ({ status: 'processed', entityIds, attempts: 0, updatedAt, ...extra })
  await writeFile(join(root, 'engine-state/seriouslyfish.json'), `${JSON.stringify({
    [url]: fresh(['species/danio-margaritatus'], '2026-01-01T00:00:00.000Z', { lastmod: '2026-01-01' }),
    [other]: fresh(['species/other'], '2026-01-01T00:00:00.000Z', { hash: 'old' }),
  }, null, 2)}\n`)
  await writeFile(join(root, 'engine-state/planetcatfish.json'), `${JSON.stringify({ [failing]: fresh(['species/danio-margaritatus'], '2026-11-08T00:00:00.000Z', { status: 'error', attempts: 2, error: 'HTTP 500' }) }, null, 2)}\n`)
  await writeFile(join(root, 'engine-state/youtube.json'), `${JSON.stringify({ [video]: fresh([`youtube-${video}`], '2025-01-01T00:00:00.000Z') }, null, 2)}\n`)
  await edit(root, 'content/sources.json', s => { const src = s.seriouslyfish as { publish: boolean; permission?: { date: string; file: string; scope: string[] } }; src.publish = true; src.permission = { date: '2026-10-29', file: 'noted', scope: ['text'] } })
  save(root, 'fetched once')

  // This cycle: Seriously Fish wrote the fish's page again, the other source failed a third time and wrote nothing, and a
  // step that keeps no record of its own changed a video guide.
  await edit(root, species, t => { t.name = `${t.name as string} mới` })
  await edit(root, GUIDE, t => { t.body = `${t.body as string}<p>Đã viết lại.</p>` })
  const doneFish = fresh(['species/danio-margaritatus'], '2026-11-09T00:00:00.000Z', { lastmod: '2026-10-28', hash: 'new', processedHash: 'new' })
  const third = fresh(['species/danio-margaritatus'], '2026-11-09T00:00:00.000Z', { status: 'error', attempts: 3, error: 'HTTP 500' })
  const touchedVideo = fresh([`youtube-${video}`], '2026-11-09T00:00:00.000Z', { hash: 'new' })
  await writeFile(join(root, 'engine-state/seriouslyfish.json'), `${JSON.stringify({
    [url]: doneFish,
    [other]: fresh(['species/other'], '2026-11-09T00:00:00.000Z', { hash: 'touched' }),
  }, null, 2)}\n`)
  await writeFile(join(root, 'engine-state/planetcatfish.json'), `${JSON.stringify({ [failing]: third }, null, 2)}\n`)
  await writeFile(join(root, 'engine-state/youtube.json'), `${JSON.stringify({ [video]: touchedVideo }, null, 2)}\n`)
  expect(needsFetch(doneFish, '2026-10-28', now())).toBe(false)

  const { report } = await gate(root, { llm: limited, now })
  expect(report.unread).toHaveLength(2)
  const fish = await readJson(root, 'engine-state/seriouslyfish.json')
  expect(needsFetch(fish[url], '2026-10-28', now())).toBe(true)
  expect(fish[other].hash).toBe('touched')
  // The failure wrote nothing, so it isn't undone: put back, each cycle would take a failure off its three attempts.
  expect((await readJson(root, 'engine-state/planetcatfish.json'))[failing]).toEqual(third)
  // A video is taken once (youtube.ts), so its record isn't what would have the guide written again: left as it is.
  expect((await readJson(root, 'engine-state/youtube.json'))[video]).toEqual(touchedVideo)
})

// Planting writes the plant's entity.json and its Vietnamese page, and passes over a plant whose entity has its section.
// With the page put back and the entity left, the advice would never be on the page.
test('unread: planting advice the gate puts back is written again: its section leaves the entity, and its record goes', async () => {
  const root = await repo()
  const id = 'cryptocoryne-wendtii'
  const entityFile = `content/plants/${id}/entity.json`, pageFile = `content/plants/${id}/vi.json`
  const without = async () => (await plantsWithoutPlanting(join(root, 'content'))).map(p => p.id)
  await edit(root, 'content/sources.json', s => {
    for (const k of ['tropica', '2hraquarist', 'aquatome']) { const src = s[k] as { publish: boolean; permission?: { date: string; file: string; scope: string[] } }; src.publish = true; src.permission = { date: '2026-10-29', file: 'noted', scope: ['text'] } }
  })
  save(root, 'the plant page is live')
  expect(await without()).toContain(id)
  const advice = '<p>Vùi rễ xuống nền, để hở cổ rễ.</p>'
  await edit(root, entityFile, e => { (e.sections as unknown[]).push({ key: 'maintenance', source: 'aquatome', sourceUrl: 'https://aquatome.com/vi/gioi-thieu/', html: advice }); e.updatedAt = '2026-11-09' })
  await edit(root, pageFile, t => { t.sections = { ...(t.sections as object), 'maintenance:aquatome': advice } })
  await writeFile(join(root, 'engine-state/_planting.json'), `${JSON.stringify({ [id]: { at: '2026-11-09', score: 0.9, kept: true } }, null, 2)}\n`)
  expect(await without()).not.toContain(id)

  const { report } = await gate(root, { llm: limited, now })
  expect(report.unread).toHaveLength(1)
  expect((await readJson(root, pageFile)).sections['maintenance:aquatome']).toBeUndefined()
  expect((await readJson(root, putBackFile({ kind: 'plants', id, lang: 'vi' }))).text.sections['maintenance:aquatome']).toBe(advice)
  expect((await readJson(root, entityFile)).sections.some((x: { source: string }) => x.source === 'aquatome')).toBe(false)
  expect((await readJson(root, 'engine-state/_planting.json'))[id]).toBeUndefined()
  expect(await without()).toContain(id)
})

test('unread: a page put back for a check keeps the writer\'s record the cycle left', async () => {
  const root = await repo()
  const file = 'content/guides/aquariumcoop-thay-nuoc/vi.json'
  const stateFile = join(root, 'engine-state/vi-rewrite.json')
  const opts = { llm: limited, opts: VI_WRITE, now }
  await edit(root, 'content/sources.json', s => { const src = s.aquariumcoop as { publish: boolean; permission?: { date: string; file: string; scope: string[] } }; src.publish = true; src.permission = { date: '2026-10-29', file: 'noted', scope: ['text'] } })
  const dry = await rewriteExisting(join(root, 'content'), stateFile, opts, { limit: 1000, dry: true })
  const id = 'guides/aquariumcoop-thay-nuoc'
  const state = Object.fromEntries(dry.done.map(line => [line.split(' ')[0]!, { at: '2026-10-01', rewritten: 1, of: 1, scores: [1], v: 2 }]))
  state[id] = { at: '2026-10-01', rewritten: 0, of: 1, scores: [], v: 1 }
  await writeFile(stateFile, `${JSON.stringify(state, null, 2)}\n`)
  save(root, 'rewrite so far')

  await edit(root, file, t => { t.body = `${t.body as string}<p>Mua ở Petco.</p>` })
  state[id] = { at: '2026-11-09', rewritten: 1, of: 1, scores: [0.9], v: 2 }
  await writeFile(stateFile, `${JSON.stringify(state, null, 2)}\n`)
  const { report } = await gate(root, { llm: reader(), now })
  expect(report.revert).toHaveLength(1)
  expect(report.unread).toEqual([])
  const kept = await readJson(root, putBackFile({ kind: 'guides', id: 'aquariumcoop-thay-nuoc', lang: 'vi' }))
  expect(kept.checks).toEqual(['shop'])
  expect(kept.unread).toBeUndefined()
  expect((await readJson(root, 'engine-state/vi-rewrite.json'))[id].rewritten).toBe(1)
  const again = await rewriteExisting(join(root, 'content'), stateFile, opts, { limit: 5 })
  expect(again.stopped).toBe('')
  expect(again.done).toEqual([])
})

// A failure of the gate's own on one page isn't the accounts being out: the same failure next cycle would have the writer
// write the page again every cycle. The text is kept and the failure listed, for a person.
test('unread: a page the gate itself fails on keeps its text and the record the cycle left', async () => {
  const root = await repo()
  const file = 'content/guides/aquariumcoop-thay-nuoc/vi.json'
  const stateFile = join(root, 'engine-state/vi-rewrite.json')
  const opts = { llm: limited, opts: VI_WRITE, now }
  await edit(root, 'content/sources.json', s => { const src = s.aquariumcoop as { publish: boolean; permission?: { date: string; file: string; scope: string[] } }; src.publish = true; src.permission = { date: '2026-10-29', file: 'noted', scope: ['text'] } })
  const dry = await rewriteExisting(join(root, 'content'), stateFile, opts, { limit: 1000, dry: true })
  const id = 'guides/aquariumcoop-thay-nuoc'
  const state = Object.fromEntries(dry.done.map(line => [line.split(' ')[0]!, { at: '2026-10-01', rewritten: 1, of: 1, scores: [1], v: 2 }]))
  state[id] = { at: '2026-10-01', rewritten: 0, of: 1, scores: [], v: 1 }
  await writeFile(stateFile, `${JSON.stringify(state, null, 2)}\n`)
  save(root, 'rewrite so far')
  const committed = await readFile(join(root, file), 'utf8')

  await edit(root, file, t => { t.body = `${t.body as string}<p>Mua ở Petco.</p>` })
  const written = await readJson(root, file)
  state[id] = { at: '2026-11-09', rewritten: 1, of: 1, scores: [0.9], v: 2 }
  await writeFile(stateFile, `${JSON.stringify(state, null, 2)}\n`)
  // Both texts are read, the new one is worse, and the gate fails once as it goes to keep it.
  const calls: string[] = []
  let failed = false
  const failing = () => { if (calls.length === 2 && !failed) { failed = true; throw new Error('boom') } return now() }
  const { report } = await gate(root, { llm: reader(calls), now: failing })
  expect(report.failed).toEqual([`vi/${id}: boom`])
  expect(report.unread).toHaveLength(1)
  expect(await readFile(join(root, file), 'utf8')).toBe(committed)
  const kept = await readJson(root, putBackFile({ kind: 'guides', id: 'aquariumcoop-thay-nuoc', lang: 'vi' }))
  expect(kept.unread).toBe(true)
  expect(kept.text).toEqual(written)
  expect((await readJson(root, 'engine-state/vi-rewrite.json'))[id].rewritten).toBe(1)
  const again = await rewriteExisting(join(root, 'content'), stateFile, opts, { limit: 5 })
  expect(again.stopped).toBe('')
  expect(again.done).toEqual([])
})

test('unread: a new page the gate cannot read waits held, and its text and records stay', async () => {
  const root = await repo()
  const dir = 'content/guides/youtube-r53ZQW0m8VM'
  await cp(join(root, dir), join(root, 'content/guides/new-one'), { recursive: true })
  await edit(root, 'content/guides/new-one/entity.json', e => { e.id = 'new-one' })
  await edit(root, 'content/guides/new-one/vi.json', t => { t.slug = 'new-one'; t.body = '<p>Mới.</p>' })
  const url = 'https://example.invalid/new-one'
  await writeFile(join(root, 'engine-state/seriouslyfish.json'), `${JSON.stringify({ [url]: { status: 'processed', entityIds: ['guides/new-one'], attempts: 0, updatedAt: '2026-11-09T00:00:00.000Z' } }, null, 2)}\n`)
  const { report } = await gate(root, { llm: limited, now })
  const page = await readJson(root, 'content/guides/new-one/vi.json')
  expect(page.body).toBe('<p>Mới.</p>')
  expect(page.held).toEqual({ checks: [], at: '2026-11-09' })
  expect(report.unread).toHaveLength(1)
  expect(existsSync(join(root, 'engine-state/put-back/guides/new-one.vi.json'))).toBe(false)
  expect((await readJson(root, 'engine-state/seriouslyfish.json'))[url].status).toBe('processed')
})

test('a held card that passes now is let out: the gate sees held cards, which the build leaves out', async () => {
  const root = await repo()
  await card(root, 'card-held', { body: '<p>Cá betta lên mặt nước đớp khí.</p>', held: { checks: ['shop'], at: '2026-11-08' } })
  git(root, 'add', '.'); git(root, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'a held card')
  const r = await gate(root, { llm: reader(), now })
  expect((await readJson(root, 'content/cards/card-held/vi.json')).held).toBeUndefined()
  expect(r.report.release).toEqual(['/vi/cards/card-held/'])
})

test('a page held for units alone is let out, with no read, once its saved read\'s only figures are its English\'s own', async () => {
  const held = async (en: string) => {
    const root = await repo()
    const dir = 'content/species/danio-margaritatus'
    await edit(root, 'content/sources.json', s => { const sf = s.seriouslyfish as { publish: boolean; permission?: { date: string; file: string; scope: string[] } }; sf.publish = true; sf.permission = { date: '2026-10-29', file: 'noted', scope: ['translation'] } })
    await edit(root, `${dir}/entity.json`, e => { (e.sections as { key: string; source: string; html: string }[]).find(s => s.key === 'habitat' && s.source === 'seriouslyfish')!.html = en })
    await edit(root, `${dir}/vi.json`, t => { (t.sections as Record<string, string>)['habitat:seriouslyfish'] = '<p>Nuôi được trong bể chỉ 38 lít.</p>'; t.held = { checks: ['units'], at: '2026-11-09' } })
    const p = (await loadPages(join(root, 'content'), ['vi'])).find(x => x.id === 'danio-margaritatus')!
    const state: FitState = { [fitKey(p)]: { at: '2026-11-09', hash: fitText(p).hash, model: 'm', products: [], findings: [], checklist: 3 } }
    await writeFile(join(root, 'engine-state/_fit.json'), `${JSON.stringify(state)}\n`)
    git(root, 'add', '.'); git(root, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'held for units')
    const calls: string[] = []
    const { report } = await gate(root, { llm: reader(calls), now })
    return { report, calls, held: (await readJson(root, `${dir}/vi.json`)).held }
  }
  // The English gives 38 litres itself: the rules find nothing now, and the saved read is of this text.
  const own = await held('<p>Kept in tanks as small as 38 litres.</p>')
  expect(own.held).toBeUndefined()
  expect(own.report.release).toEqual(['/vi/ca/ca-galaxy/'])
  expect(own.calls).toEqual([])
  // The English gives gallons: "38 lít" is the writer's conversion, and the page stays held.
  const converted = await held('<p>Kept in tanks as small as 10 gallons.</p>')
  expect(converted.held).toEqual({ checks: ['units'], at: '2026-11-09' })
  expect(converted.report.release).toEqual([])
  expect(converted.calls).toEqual([])
})

// The chief of staff, 14 Nov 2026: 15 of 15 new video guides were held, for the video's own build told as if the reader
// had watched it. A new video guide goes through its editor at birth, and the held ones 12 a run, each read again after.
const editor = (root: string, sent: string[] = []) => async (p: Page, fs: FitFinding[]) => {
  sent.push(`${p.id}: ${fs.map(f => f.check).join(', ')}`)
  return cutter(root, [], `content/guides/${p.id}/vi.json`)(p, fs)
}
test('a new video guide held only for what its editor fixes goes to it first, and out once its text passes; one held for a kit waits', async () => {
  const root = await repo()
  const dir = 'content/guides/youtube-r53ZQW0m8VM'
  for (const id of ['youtube-new-shop', 'youtube-new-kit']) {
    await cp(join(root, dir), join(root, `content/guides/${id}`), { recursive: true })
    await edit(root, `content/guides/${id}/entity.json`, e => { e.id = id })
  }
  await edit(root, 'content/guides/youtube-new-shop/vi.json', t => { t.slug = 'new-shop'; t.body = '<p>Mua lọc ở Petco.</p><p>Lọc vi sinh hợp bể nhỏ.</p>' })
  await edit(root, 'content/guides/youtube-new-kit/vi.json', t => { t.slug = 'new-kit'; t.body = '<p>Cả bể dựng theo bộ Aqueon.</p>' })
  await safetyReadAs(root, 'content/guides/youtube-new-shop/vi.json', t => { t.body = '<p>Lọc vi sinh hợp bể nhỏ.</p>' })
  const sent: string[] = []
  const { report } = await gate(root, { llm: reader(), now, mend: editor(root, sent), jobs: 1 })
  expect(sent).toEqual(['youtube-new-shop: shop'])
  expect(report.mended).toEqual(['/vi/huong-dan/new-shop/ (shop)'])
  expect((await readJson(root, 'content/guides/youtube-new-shop/vi.json')).held).toBeUndefined()
  expect((await readJson(root, 'content/guides/youtube-new-shop/vi.json')).body).toBe('<p>Lọc vi sinh hợp bể nhỏ.</p>')
  expect((await readJson(root, 'content/guides/youtube-new-kit/vi.json')).held).toEqual({ checks: ['kit'], at: '2026-11-09' })
})

test('a video guide held already goes to its editor only within the run\'s held mends, and is let out once its text passes', async () => {
  const root = await repo()
  await edit(root, GUIDE, t => { t.body = `${t.body as string}<p>Mua ở Petco.</p>`; t.held = { checks: ['shop'], at: '2026-11-08' } })
  save(root, 'held')
  const sent: string[] = []
  const none = await gate(root, { llm: reader(), now, mend: editor(root, sent) })
  expect(sent).toEqual([])
  expect(none.report.mended).toEqual([])
  expect((await readJson(root, GUIDE)).held).toEqual({ checks: ['shop'], at: '2026-11-08' })
  await safetyReadAs(root, GUIDE, t => { t.body = (t.body as string).replace('<p>Mua ở Petco.</p>', '') })
  const r = await gate(root, { llm: reader(), now, mend: editor(root, sent), heldMends: 1 })
  expect(sent).toEqual(['youtube-r53ZQW0m8VM: shop'])
  expect(r.report.release).toHaveLength(1)
  expect((await readJson(root, GUIDE)).held).toBeUndefined()
  expect((await readJson(root, GUIDE)).body).not.toContain('Petco')
})

// The chief of staff, 15 Nov 2026: the cloud's gate sent 12 held video guides a cycle to their editor, and each failed on its
// transcript (GitHub's runners have no yt-dlp) before any model call: a run's mend and a log line each, for nothing.
test('the gate on GitHub\'s runners has no video mender: a held guide is sent nowhere and logs no failure; the Mac\'s gate sends it', async () => {
  const root = await repo()
  await edit(root, GUIDE, t => { t.body = `${t.body as string}<p>Mua ở Petco.</p>`; t.held = { checks: ['shop'], at: '2026-11-08' } })
  save(root, 'held')
  const asked: string[] = []
  const fetch = async (id: string): Promise<string | null> => { asked.push(id); throw new Error('yt-dlp: command not found') }
  const yt = { transcript: fetch, transcribe: fetch }
  const cloud = await gate(root, { llm: reader(), now, mend: gateMend(root, { llm: reader(), yt }, 'github'), heldMends: 1 })
  expect(asked).toEqual([])
  expect(cloud.report.failed).toEqual([])
  expect((await readJson(root, GUIDE)).held).toEqual({ checks: ['shop'], at: '2026-11-08' })
  const mac = await gate(root, { llm: reader(), now, mend: gateMend(root, { llm: reader(), yt }, 'mac'), heldMends: 1 })
  expect(asked).toEqual(['r53ZQW0m8VM'])
  expect(mac.report.failed).toEqual([expect.stringContaining('mend: yt-dlp: command not found')])
})

// The chief of staff, 15 Nov 2026: two rounds' 83 held mends went to 27 guides; 11 were refused every time and took the
// slots again each run, ahead of the rest.
test('a held guide its mend didn\'t let out waits on that text, and the run\'s held mend goes to the next; after MEND_AGAIN_DAYS it is sent again', async () => {
  const root = await repo()
  const second = 'content/guides/youtube-held-second'
  await cp(join(root, 'content/guides/youtube-r53ZQW0m8VM'), join(root, second), { recursive: true })
  await edit(root, `${second}/entity.json`, e => { e.id = 'youtube-held-second' })
  for (const f of [GUIDE, `${second}/vi.json`]) await edit(root, f, t => { t.body = `${t.body as string}<p>Mua ở Petco.</p>`; t.held = { checks: ['shop'], at: '2026-11-08' } })
  await edit(root, `${second}/vi.json`, t => { t.slug = 'held-second' })
  save(root, 'held')
  const sent: string[] = []
  const refuse = async (p: Page) => { sent.push(p.id); return { refused: 'a sentence no finding names was changed' } }
  const run = (day = now) => gate(root, { llm: reader(), now: day, mend: refuse, heldMends: 1 })
  const first = await run()
  expect(sent).toHaveLength(1)
  expect(first.report.refused).toHaveLength(1)
  expect((await readJson(root, 'engine-state/_fit.json'))[`vi/guides/${sent[0]}`].mendTried).toBe('2026-11-09')
  // The next run's one held mend is the other guide's; the one after has none to send.
  await run()
  expect(new Set(sent)).toEqual(new Set(['youtube-r53ZQW0m8VM', 'youtube-held-second']))
  await run()
  expect(sent).toHaveLength(2)
  // Both still held, their text as it was.
  for (const f of [GUIDE, `${second}/vi.json`]) expect((await readJson(root, f)).held).toEqual({ checks: ['shop'], at: '2026-11-08' })
  // MEND_AGAIN_DAYS on, each is sent again.
  await run(() => new Date(now().getTime() + MEND_AGAIN_DAYS * 86_400_000))
  expect(sent).toHaveLength(3)
})

test('a held guide whose mend leaves it held waits too; a page with no editor for it, and a mend the accounts stopped, don\'t', async () => {
  const root = await repo()
  await edit(root, GUIDE, t => { t.body = `${t.body as string}<p>Mua ở Petco.</p><p>Mua thêm ở Petco.</p>`; t.held = { checks: ['shop'], at: '2026-11-08' } })
  save(root, 'held')
  const mark = async () => (await readJson(root, 'engine-state/_fit.json'))['vi/guides/youtube-r53ZQW0m8VM']?.mendTried
  // No editor called (no transcript): no mark, sent again next run.
  let calls = 0
  await gate(root, { llm: reader(), now, mend: async () => { calls++; return undefined }, heldMends: 1 })
  await gate(root, { llm: reader(), now, mend: async () => { calls++; return undefined }, heldMends: 1 })
  expect(calls).toBe(2)
  expect(await mark()).toBeUndefined()
  // The accounts out: no mark.
  await gate(root, { llm: reader(), now, mend: async () => { throw new LlmError('usage limit reached') }, heldMends: 1 })
  expect(await mark()).toBeUndefined()
  // Mended but one shop left: still held, its new text kept and marked, and not sent again on it.
  const sent: string[] = []
  const once = async (p: Page, fs: FitFinding[]) => {
    sent.push(p.id)
    await edit(root, GUIDE, t => { t.body = (t.body as string).replace('<p>Mua ở Petco.</p>', '') })
    return true
  }
  const r = await gate(root, { llm: reader(), now, mend: once, heldMends: 1 })
  expect(r.report.mended).toHaveLength(1)
  expect((await readJson(root, GUIDE)).held?.checks).toContain('shop')
  expect(await mark()).toBe('2026-11-09')
  await gate(root, { llm: reader(), now, mend: once, heldMends: 1 })
  expect(sent).toHaveLength(1)
})

// Astra's read of 14 Nov 2026: a guide held for harm, read now with a shop only, went to its editor and out.
test('a guide held for harm, a kit or a dose never goes to its editor, and stays held for it, though its read now finds only a shop', async () => {
  const root = await repo()
  await edit(root, GUIDE, t => { t.body = `${t.body as string}<p>Mua ở Petco.</p>`; t.held = { checks: ['harm'], at: '2026-11-08' } })
  save(root, 'held')
  const sent: string[] = []
  const r = await gate(root, { llm: reader(), now, mend: editor(root, sent), heldMends: 1 })
  expect(sent).toEqual([])
  expect(r.report.mended).toEqual([])
  expect(r.report.release).toEqual([])
  expect((await readJson(root, GUIDE)).held).toEqual({ checks: ['harm', 'shop'], at: '2026-11-09' })
  expect((await readJson(root, GUIDE)).body).toContain('Petco')
  // Its read clean, it goes out as before.
  await edit(root, GUIDE, t => { t.body = (t.body as string).replace('<p>Mua ở Petco.</p>', '') })
  await safetyRead(root, GUIDE)
  expect((await gate(root, { llm: reader(), now, mend: editor(root, sent), heldMends: 1 })).report.release).toHaveLength(1)
  expect(sent).toEqual([])
})

// Astra's read of 14 Nov 2026: a mend whose text couldn't be read again stayed in the file, beside the old text's read.
test('a mended text that can\'t be read again is put back, so the file and the run\'s read are of one text', async () => {
  const root = await repo()
  await cp(join(root, 'content/guides/youtube-r53ZQW0m8VM'), join(root, 'content/guides/youtube-new-shop'), { recursive: true })
  await edit(root, 'content/guides/youtube-new-shop/entity.json', e => { e.id = 'youtube-new-shop' })
  const body = '<p>Mua lọc ở Petco.</p><p>Lọc vi sinh hợp bể nhỏ.</p>'
  await edit(root, 'content/guides/youtube-new-shop/vi.json', t => { t.slug = 'new-shop'; t.body = body })
  // The read after the mend fails.
  const llm = (async (a: { prompt: string }) => {
    if (a.prompt.includes('Lọc vi sinh hợp bể nhỏ') && !a.prompt.includes('Petco')) throw new Error('read failed')
    return reader()(a as Parameters<Llm>[0])
  }) as Llm
  const sent: string[] = []
  const r = await gate(root, { llm, now, mend: editor(root, sent), jobs: 1 })
  expect(sent).toEqual(['youtube-new-shop: shop'])
  expect(r.report.mended).toEqual([])
  const t = await readJson(root, 'content/guides/youtube-new-shop/vi.json')
  expect(t.body).toBe(body)
  expect(t.held).toEqual({ checks: ['shop'], at: '2026-11-09' })
})

// The chief of staff, 14 Nov 2026: three of the night's seven new video guides were held for the source talking and units
// together, which no editor took; one also for the video's own dose. The editor takes source and units together, never
// units alone, and a dose it may take (video-mend.ts decides); a held dose goes to it only while the read still finds it.
const dosed = (calls: string[] = []): Llm => (async (a: { prompt: string }) => {
  const r = await reader(calls)(a as Parameters<Llm>[0]) as { findings: object[] }
  return { ...r, findings: [...r.findings, ...(a.prompt.includes('4 nắp') ? [{ check: 'dose', part: 'P1', quote: 'bể này dùng khoảng 4 nắp', why: 'an amount', fix: '', product: '' }] : [])] }
}) as Llm
const dropper = (root: string, sent: string[]) => async (p: Page, fs: FitFinding[]) => {
  sent.push(`${p.id}: ${[...new Set(fs.map(f => f.check))].sort().join(', ')}`)
  await edit(root, `content/guides/${p.id}/vi.json`, t => { t.body = (t.body as string).replace(/<p>[^<]*(?:Petco|4 nắp)[^<]*<\/p>/g, '') })
  return true
}
test('a new video guide held for a source line and units goes to its editor; units alone doesn\'t', async () => {
  const root = await repo()
  const dir = 'content/guides/youtube-r53ZQW0m8VM'
  for (const id of ['youtube-new-both', 'youtube-new-units']) {
    await cp(join(root, dir), join(root, `content/guides/${id}`), { recursive: true })
    await edit(root, `content/guides/${id}/entity.json`, e => { e.id = id })
  }
  await edit(root, 'content/guides/youtube-new-both/vi.json', t => { t.slug = 'new-both'; t.body = '<p>Mua lọc ở Petco.</p><p>Bể 10 gallon là đủ.</p>' })
  await edit(root, 'content/guides/youtube-new-units/vi.json', t => { t.slug = 'new-units'; t.body = '<p>Bể 10 gallon là đủ.</p>' })
  const sent: string[] = []
  await gate(root, { llm: reader(), now, mend: dropper(root, sent), jobs: 1 })
  expect(sent).toEqual(['youtube-new-both: shop, units'])
})

test('a guide held for the video\'s own dose goes to its editor while the read finds it, and stays held for it when the read doesn\'t', async () => {
  const root = await repo()
  await edit(root, GUIDE, t => { t.body = `${t.body as string}<p>Châm vi sinh ngay, bể này dùng khoảng 4 nắp.</p>`; t.held = { checks: ['dose'], at: '2026-11-08' } })
  save(root, 'held')
  await safetyReadAs(root, GUIDE, t => { t.body = (t.body as string).replace('<p>Châm vi sinh ngay, bể này dùng khoảng 4 nắp.</p>', '') })
  const sent: string[] = []
  const r = await gate(root, { llm: dosed(), now, mend: dropper(root, sent), heldMends: 1 })
  expect(sent).toEqual(['youtube-r53ZQW0m8VM: dose'])
  expect(r.report.release).toHaveLength(1)
  expect((await readJson(root, GUIDE)).body).not.toContain('4 nắp')
  // Held for a dose the read no longer finds, beside a shop: not sent, and held for the dose still.
  const again = await repo()
  await edit(again, GUIDE, t => { t.body = `${t.body as string}<p>Mua ở Petco.</p>`; t.held = { checks: ['dose'], at: '2026-11-08' } })
  save(again, 'held')
  const none: string[] = []
  await gate(again, { llm: dosed(), now, mend: dropper(again, none), heldMends: 1 })
  expect(none).toEqual([])
  expect((await readJson(again, GUIDE)).held).toEqual({ checks: ['dose', 'shop'], at: '2026-11-09' })
})

// The chief of staff, 20 Nov 2026: the guard on a body a person fixed (bodyFixed) stops the writers and the menders, never
// the gate. A guarded guide is read like any other: held, it stays held while its read finds a fault; live, harm found on
// it holds it.
// The chief of staff, 20 Nov 2026: a page a person changed by hand is read first (fit-front.json read), and what that read
// finds goes to the chief of staff. Only harm holds it until the chief of staff says; off the list, a kit holds it.
test('a page on the read list is held for harm on its read, not for a kit until the chief of staff says', async () => {
  const kit = async (handRead: ReadonlySet<string>, check: 'kit' | 'harm') => {
    const root = await repo()
    const page = await guidePage(root)
    await saveState(root, { [fitKey(page)]: { at: '2026-11-09', hash: fitText(page).hash, model: 'opus', checklist: 3, findings: [{ check, part: 'P1', quote: 'Lọc', why: 'x', by: 'model' }], products: [] } })
    await gate(root, { llm: reader(), now, handRead })
    return (await readJson(root, GUIDE)).held
  }
  const listed = new Set(['vi/guides/youtube-r53ZQW0m8VM'])
  expect(await kit(listed, 'kit')).toBeUndefined()
  expect(await kit(listed, 'harm')).toEqual({ checks: ['harm'], at: '2026-11-09' })
  expect(await kit(new Set(), 'kit')).toEqual({ checks: ['kit'], at: '2026-11-09' })
})

// The chief of staff, 21 Nov 2026: the pass over the open pages no read covers (fit-pass.ts) holds a page only for harm,
// in every language. Its reads are marked; a kit one of them finds stays in the record, and the same read without the mark
// holds the page as any read does.
test('a page the pass read is held for harm in every language, and for no kit', async () => {
  const sweep = async (check: 'kit' | 'harm', pass: boolean) => {
    const root = await repo()
    const th = GUIDE.replace('/vi.json', '/th.json')
    await writeFile(join(root, th), await readFile(join(root, GUIDE), 'utf8'))
    git(root, '-c', 'user.name=t', '-c', 'user.email=t@t', 'add', '.'); git(root, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'th')
    const page = await guidePage(root)
    await saveState(root, { [fitKey(page)]: { at: '2026-11-23', hash: fitText(page).hash, model: 'opus', checklist: 3, findings: [{ check, part: 'P1', quote: 'Lọc', why: 'x', by: 'model' }], products: [], ...(pass ? { pass: true } : {}) } })
    const calls: string[] = []
    await gate(root, { llm: reader(calls), now, handRead: new Set() })
    expect(calls).toHaveLength(0)
    return [(await readJson(root, GUIDE)).held, (await readJson(root, th)).held]
  }
  expect(await sweep('kit', true)).toEqual([undefined, undefined])
  expect(await sweep('harm', true)).toEqual([{ checks: ['harm'], at: '2026-11-09' }, { checks: ['harm'], at: '2026-11-09' }])
  expect((await sweep('kit', false))[0]).toEqual({ checks: ['kit'], at: '2026-11-09' })
})

// The same for a guide a cycle changed (#1718's reader): a kit its old text carried, or the old text put back with its kit,
// waits for the chief of staff when the guide is on the list; harm holds it all the same.
test('a guide on the read list that a cycle changed is held for harm, not for a kit its old text had', async () => {
  const listed = new Set(['vi/guides/youtube-r53ZQW0m8VM'])
  const kit = { checks: ['kit'], at: '2026-11-09' }
  // Changed beside it: the new text keeps the old text's sentence.
  const carried = async (handRead: ReadonlySet<string>, sentence: string) => {
    const root = await repo()
    await edit(root, GUIDE, t => { t.body = `<p>${sentence}</p>${t.body as string}` })
    commit(root, 'old text')
    await edit(root, GUIDE, t => { t.body = `${t.body as string}<p>Thay nước mỗi tuần.</p>` })
    await gate(root, { llm: reader(), now, handRead })
    return (await readJson(root, GUIDE)).held
  }
  expect(await carried(listed, 'Bể Aqueon.')).toBeUndefined()
  expect(await carried(new Set(), 'Bể Aqueon.')).toEqual(kit)
  expect(await carried(listed, 'Cứ tắt lọc qua đêm.')).toEqual({ checks: ['harm'], at: '2026-11-09' })
  // Put back: the new text brings a shop, so the old text goes back, with its kit.
  const back = async (handRead: ReadonlySet<string>) => {
    const root = await repo()
    await edit(root, GUIDE, t => { t.body = `<p>Bể Aqueon.</p>${t.body as string}` })
    commit(root, 'kit')
    await edit(root, GUIDE, t => { t.body = (t.body as string).replace('<p>Bể Aqueon.</p>', '<p>Mua ở Petco.</p>') })
    const r = await gate(root, { llm: reader(), now, handRead })
    expect(r.report.revert).toHaveLength(1)
    return readJson(root, GUIDE)
  }
  const listedBack = await back(listed)
  expect(listedBack.body).toContain('Bể Aqueon')
  expect(listedBack.held).toBeUndefined()
  expect((await back(new Set())).held).toEqual(kit)
})

// #1718's second reader: a guide on the list held already for harm and a kit stayed held for the kit once the harm was
// gone, since a held page's kit waits for a person (WAITS). On the list, the kit holds it on no path.
test('a guide on the read list held for harm and a kit is let out once its harm is gone; off the list the kit holds it', async () => {
  const cleared = async (handRead: ReadonlySet<string>) => {
    const root = await repo()
    await edit(root, GUIDE, t => { t.body = `<p>Cứ tắt lọc qua đêm.</p><p>Bể Aqueon.</p>${t.body as string}`; t.held = { checks: ['harm', 'kit'], at: '2026-11-08' } })
    commit(root, 'held for harm and a kit')
    await edit(root, GUIDE, t => { t.body = (t.body as string).replace('<p>Cứ tắt lọc qua đêm.</p>', '') })
    await safetyRead(root, GUIDE)
    await gate(root, { llm: reader(), now, handRead })
    return (await readJson(root, GUIDE)).held as { checks: string[] } | undefined
  }
  expect(await cleared(new Set(['vi/guides/youtube-r53ZQW0m8VM']))).toBeUndefined()
  expect((await cleared(new Set()))?.checks).toContain('kit')
})

// #1718's third reader: leaving the kit out let a listed guide held for a kit and a dose's caution go on a read that found
// the kit alone. The caution waits for a person, so it keeps the guide held; the kit isn't among its reasons.
test('a guide on the read list held for a kit and a dose caution stays held for the caution when its read finds the kit', async () => {
  const held = async (handRead: ReadonlySet<string>, checks = ['dose-caution', 'kit']) => {
    const root = await repo()
    await edit(root, GUIDE, t => { t.body = `<p>Bể Aqueon.</p>${t.body as string}`; t.held = { checks, at: '2026-11-08' } })
    commit(root, 'held for a kit and a caution')
    await edit(root, GUIDE, t => { t.body = `${t.body as string}<p>Thay nước mỗi tuần.</p>` })
    await gate(root, { llm: reader(), now, handRead })
    return ((await readJson(root, GUIDE)).held as { checks: string[] } | undefined)?.checks
  }
  expect(await held(new Set(['vi/guides/youtube-r53ZQW0m8VM']))).toEqual(['dose-caution'])
  expect(await held(new Set())).toEqual(['dose-caution', 'kit'])
  // The fifth read: held besides for harm and a dose the read no longer finds, it isn't held for them again.
  expect(await held(new Set(['vi/guides/youtube-r53ZQW0m8VM']), ['dose', 'dose-caution', 'harm', 'kit'])).toEqual(['dose-caution'])
})

test('a body a person fixed is read and held like any other: the guard stops only the writers and menders', async () => {
  const root = await repo()
  await edit(root, GUIDE, t => { t.bodyFixed = true; t.held = { checks: ['shop'], at: '2026-11-08' } })
  commit(root, 'held, fixed by hand')
  await edit(root, GUIDE, t => { t.body = '<p>Lọc mua ở Petco là được.</p>' })
  const calls: string[] = []
  await gate(root, { llm: reader(calls), now })
  expect(calls).toHaveLength(1)
  expect((await readJson(root, GUIDE)).held.checks).toEqual(['shop'])

  const live = await repo()
  await edit(live, GUIDE, t => { t.bodyFixed = true })
  commit(live, 'fixed by hand')
  const page = await guidePage(live)
  await saveState(live, { [fitKey(page)]: { at: '2026-11-09', hash: fitText(page).hash, model: 'opus', checklist: 3, findings: [{ check: 'harm', part: 'P1', quote: 'Lọc', why: 'x', by: 'model' }], products: [] } })
  await gate(live, { llm: reader(), now })
  expect((await readJson(live, GUIDE)).held).toEqual({ checks: ['harm'], at: '2026-11-09' })
})
