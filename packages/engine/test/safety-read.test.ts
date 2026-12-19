import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { LANGS } from '@aq/schema'
import { laneFirst } from '../src/fit-front'
import { loadPages, type Page } from '../src/pages'
import { loadSafetyReads, NEW_GUIDES_READ_FIRST, noteOf, safetyBlocks, SAFETY_CHECK, SAFETY_EDGE, SAFETY_READ, safetyHash, type SafetyReads } from '../src/safety-read'

const FIXTURE = new URL('../../../apps/site/test/fixture-content', import.meta.url).pathname
const ID = 'youtube-r53ZQW0m8VM'
const FILE = `content/guides/${ID}/vi.json`
const guide = async () => (await loadPages(FIXTURE, ['vi'], { publication: true })).find(p => p.kind === 'guides' && p.id === ID)!
const entry = (p: Page, o: Partial<{ hash: string; edge: string }> = {}): SafetyReads => ({ [`content/guides/${p.id}/${p.lang}.json`]: { hash: safetyHash(p), edge: SAFETY_EDGE, at: '2026-12-19', ...o } })

// The chief of staff, 19 Dec 2026: no guide goes on the site without its safety read, whole, and its mends. The gate lets a
// held page out by itself when its text passes the checklist, which doesn't look for a missing unplug line.
test('a held guide is let out, and a new one goes out at birth, only at a text read against this edge', async () => {
  const p = await guide()
  const none: SafetyReads = {}
  // Let out: never unread, in any language.
  expect(safetyBlocks(p, 'release', { atHead: true, note: undefined, entries: none })).toBe(true)
  expect(safetyBlocks(p, 'release', { atHead: true, note: undefined, entries: entry(p) })).toBe(false)
  // Another text than the one read, or a read against an older edge: as unread.
  expect(safetyBlocks(p, 'release', { atHead: true, note: undefined, entries: entry(p, { hash: '0000000000000000' }) })).toBe(true)
  expect(safetyBlocks(p, 'release', { atHead: true, note: undefined, entries: entry(p, { edge: '2026-12-18' }) })).toBe(true)
  // A note added since the read is text the reader didn't read.
  expect(safetyBlocks(p, 'release', { atHead: true, note: '<p>Ghi chú mới.</p>', entries: entry(p) })).toBe(true)
  // One language's read lets no other language out.
  const th = { ...p, lang: 'th' as const }
  expect(safetyBlocks(th, 'release', { atHead: true, note: undefined, entries: entry(p) })).toBe(true)
  // A new language file waits at birth; a lifted language's new guides don't; a live page's new text is the gate's.
  expect(safetyBlocks(p, 'pass', { atHead: false, note: undefined, entries: none })).toBe(true)
  expect(safetyBlocks(p, 'pass', { atHead: false, note: undefined, entries: none, newFirst: { ...NEW_GUIDES_READ_FIRST, vi: false } })).toBe(false)
  expect(safetyBlocks(p, 'pass', { atHead: true, note: undefined, entries: none })).toBe(false)
  // A hold, a text put back, and every other kind: the gate's as before.
  for (const action of ['hold', 'revert'] as const) expect(safetyBlocks(p, action, { atHead: false, note: undefined, entries: none })).toBe(false)
  expect(safetyBlocks({ ...p, kind: 'species' }, 'release', { atHead: true, note: undefined, entries: none })).toBe(false)
})

test('new guides wait for the read at birth in every served language, until a language is lifted by its own line', () => {
  expect(Object.keys(NEW_GUIDES_READ_FIRST).sort()).toEqual([...LANGS].sort())
  for (const lang of LANGS) expect(NEW_GUIDES_READ_FIRST[lang], lang).toBe(true)
})

test('the hash pins every text the site shows: title, body, summary, a question, an answer and AquaTome\'s note', async () => {
  const fixture = await guide()
  // The fixture guide has no questions: one is added, as a guide's FAQ is loaded.
  const p: Page = { ...fixture, lines: [...fixture.lines, { field: 'faq.0.q', text: 'Có cần rút phích không?' }, { field: 'faq.0.a', text: 'Có.' }] }
  const base = safetyHash(p)
  expect(base).not.toBe(safetyHash(fixture))
  const changed = (q: Page, note?: string) => expect(safetyHash(q, note)).not.toBe(base)
  changed({ ...p, title: `${p.title}!` })
  changed({ ...p, fields: p.fields.map(f => (f.field === 'body' ? { ...f, html: `${f.html}<p>Rút phích lọc.</p>` } : f)), publicFields: undefined })
  for (const field of ['summary.0', 'faq.0.q', 'faq.0.a']) {
    expect(p.lines.some(l => l.field === field), field).toBe(true)
    changed({ ...p, lines: p.lines.map(l => (l.field === field ? { ...l, text: `${l.text} Thêm.` } : l)) })
  }
  changed(p, '<p>Ghi chú của AquaTome.</p>')
  expect(noteOf({ localNote: { html: '<p>x</p>' } })).toBe('<p>x</p>')
  expect(noteOf({})).toBeUndefined()
})

test('the reads file fails closed: missing, unreadable or not a map lets nothing out, and says why', async () => {
  const root = await mkdtemp(join(tmpdir(), 'safety-read-'))
  expect(await loadSafetyReads(root)).toEqual({ entries: {} })
  await mkdir(join(root, 'engine-state'))
  await writeFile(join(root, SAFETY_READ), '{ "content/guides/x/vi.json": ')
  const broken = await loadSafetyReads(root)
  expect(broken.entries).toEqual({})
  expect(broken.error).toBeTruthy()
  await writeFile(join(root, SAFETY_READ), '[]')
  expect((await loadSafetyReads(root)).error).toMatch(/not a map/)
  // The file the repository keeps parses, and holds only reads by hand.
  const kept = JSON.parse(await readFile(new URL(`../../../${SAFETY_READ}`, import.meta.url), 'utf8')) as SafetyReads
  for (const [file, e] of Object.entries(kept)) {
    expect(file).toMatch(/^content\/guides\/[^/]+\/[a-z]+\.json$/)
    expect(e).toEqual({ hash: expect.stringMatching(/^[0-9a-f]{16}$/), edge: expect.any(String), at: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) })
  }
})

test('a guide held for its safety read is no page for the paid rewrite lane: a person reads it', () => {
  const held = new Map([['vi/guides/a', { checks: [SAFETY_CHECK], at: '2026-12-19' }], ['vi/guides/b', { checks: ['shop'], at: '2026-12-19' }]])
  expect(laneFirst([{ lang: 'vi', kind: 'guides', id: 'a' }, { lang: 'vi', kind: 'guides', id: 'b' }], held).map(p => p.id)).toEqual(['b'])
})
