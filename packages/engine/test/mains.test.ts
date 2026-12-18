import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import type { Llm } from '../src/claude'
import { writeForReader } from '../src/for-reader'
import { MAINS, withMains } from '../src/mains'
import { processPage } from '../src/process'
import { reviewTranslation } from '../src/quality'
import { checkGuide, localizeTopic, makeTopic } from '../src/topics'
import { fixDraft, reviewDraft, writeDraft, type Draft, type VideoMeta } from '../src/youtube'

// Two guides taught a stranger to wire 220 V beside a tank (the chief of staff, 18 Dec 2026). Every writer of a guide is
// told not to, and every reviewer that holds a guide to its source is told the missing steps are right.
const draft: Draft = { relevant: true, kind: 'setup', viTitle: 'Châm nước tự động', summary: ['Phao bật bơm.'], body: `<p>${'Phao bật bơm khi nước tụt. '.repeat(12)}</p>`, faq: [], chapters: [] }
const guide = { name: 'Châm nước tự động', summary: ['Phao bật bơm.'], body: '<p>Phao bật bơm.</p>', faq: [] }
const video = { id: 'v', title: 'Auto top off', channel: 'x', channelUrl: '', durationSec: 60, description: '', chapters: [] } as unknown as VideoMeta
/** The first thing asked of the model, system and prompt: the stand-in then stops the step. */
const asked = async (run: (llm: Llm) => Promise<unknown>, nth = 1) => {
  const said: string[] = []
  const llm = (async (a: { system?: string; prompt: string; schema?: { properties?: Record<string, unknown> } }) => {
    said.push(`${a.system ?? ''}\n${a.prompt}`)
    if (said.length >= nth) throw new Error('stop')
    return { topic: 'x', facts: [{ section: 'steps', fact: 'A float switch turns the pump on.' }], products: [], problems: [], findings: [], ...guide }
  }) as unknown as Llm
  await run(llm).catch(e => { if ((e as Error).message !== 'stop') throw e })
  return said.at(-1)!
}

test('every writer of a guide is told never to say how to wire mains power', async () => {
  const root = await mkdtemp(join(tmpdir(), 'mains-'))
  for (const d of ['content/guides/aquatome-x', 'engine-state/topics']) await mkdir(join(root, d), { recursive: true })
  const facts = { found: true, facts: [0, 1, 2, 3].map(source => ({ section: 'steps', fact: `A float switch turns pump ${source} on.`, source })), sources: [0, 1, 2, 3].map(n => ({ url: `https://site-${n}.org/a`, title: 'a', kind: 'keeper' })) }
  await writeFile(join(root, 'content/guides/aquatome-x/vi.json'), JSON.stringify({ name: 'Châm nước tự động' }))
  await writeFile(join(root, 'content/guides/aquatome-x/entity.json'), JSON.stringify({ id: 'aquatome-x', kind: 'setup', refs: facts.sources }))
  await writeFile(join(root, 'engine-state/_sources.json'), '{}')
  await writeFile(join(root, 'engine-state/topics/aquatome-x.json'), JSON.stringify(facts))
  expect(await asked(llm => writeDraft(llm, video, 'cut the cord'))).toContain(MAINS.vi)
  expect(await asked(llm => fixDraft(llm, 'cut the cord', draft, ['x']))).toContain(MAINS.vi)
  expect(await asked(llm => writeForReader({ llm }, 'g', 'cut the cord'), 2)).toContain(MAINS.vi)
  expect(await asked(llm => processPage(llm, { source: 'aquariumcoop', url: 'https://example.org', title: 'x', outline: 'x', glossary: [] }))).toContain(MAINS.en)
  expect(await asked(llm => localizeTopic(root, llm, 'aquatome-x', 'id'))).toContain(MAINS.en)
  expect(await asked(llm => makeTopic(root, { research: (async () => facts) as unknown as Llm, llm }, { topic: 'Châm nước', kind: 'setup' }))).toContain(MAINS.vi)
})

test('a reviewer holding a guide to its source takes the left-out wiring as right, and steps that are there as a fault', async () => {
  expect(await asked(llm => reviewDraft(llm, 'cut the cord', draft))).toContain(MAINS.review)
  expect(await asked(llm => reviewTranslation(llm, [{ en: 'Cut the cord.', vi: 'Nhờ thợ điện.' }]))).toContain(MAINS.review)
  expect(await asked(llm => writeForReader({ llm }, 'g', 'cut the cord'), 4)).toContain(MAINS.review)
  expect(await asked(llm => checkGuide(llm, 'Vietnamese', {}, guide))).toContain(MAINS.review)
  expect(await asked(llm => checkGuide(llm, 'Thai', {}, guide))).toContain(MAINS.review)
})

test('the rule keeps the advice that protects a reader, a breaker against shocks and a drip loop, and low-voltage wires', () => {
  for (const word of ['chống giật', 'vòng võng', '12 V']) expect(MAINS.vi).toContain(word)
  for (const rule of [MAINS.en, MAINS.review]) for (const word of ['residual-current breaker', 'drip loop', 'ow-voltage wires']) expect(rule).toContain(word)
})

test('a prompt that lost its place for the rule stops the step', () => {
  expect(() => withMains('Write a guide.')).toThrow('mains power')
  expect(withMains('- {{MAINS_VI}}')).toBe(`- ${MAINS.vi}`)
})
