import { SECTION_ORDER, type SpeciesEntity } from '@aq/schema'
import { expect, test } from 'vitest'
import { withOldParts } from '../src/old-parts'

type Part = SpeciesEntity['sections'][number]
const part = (id: string, html = `<p>${id}</p>`): Part => {
  const [key, source] = id.split(':') as [Part['key'], Part['source']]
  return { key, source, sourceUrl: `https://${source}/x`, html }
}
const ids = (xs: Part[]) => xs.map(s => `${s.key}:${s.source}${s.was ? ' was' : ''}`)
const texts = (...keys: string[]) => Object.fromEntries(keys.map(k => [k, '<p>…</p>']))

// Hemigrammus rubrostriatus, 17 Nov 2026: Glaser's newer page gave three new parts, the gate put the old Vietnamese back
// for a line about the dealer's batch, and the old part's English was gone: the page answered with no text.
test('an old part stays while a language has its text and lacks one of its source\'s new parts', () => {
  const before = [part('habitat:seriouslyfish'), part('notes:glaser')]
  const now = [part('quickFacts:glaser'), part('habitat:seriouslyfish'), part('waterConditions:glaser')]
  const kept = withOldParts(now, before, [texts('notes:glaser', 'habitat:seriouslyfish')])
  expect(ids(kept)).toEqual(['quickFacts:glaser', 'habitat:seriouslyfish', 'waterConditions:glaser', 'notes:glaser was'])
  expect(ids(kept)).toEqual(ids([...kept].sort((a, b) => SECTION_ORDER.indexOf(a.key) - SECTION_ORDER.indexOf(b.key))))
  // One of two languages still has the old text: the part stays for it.
  expect(ids(withOldParts(now, before, [texts('quickFacts:glaser', 'waterConditions:glaser'), texts('notes:glaser')]))).toContain('notes:glaser was')
  // The next run, the commit holding the part as it was kept: it stays, once.
  expect(ids(withOldParts(kept, kept, [texts('notes:glaser')]))).toEqual(ids(kept))
})

test('an old part of our own loses its refs: they number the pages of a research since replaced', () => {
  const old = { ...part('notes:aquatome'), refs: [3] }
  const [kept] = withOldParts([part('quickFacts:aquatome')], [old], [texts('notes:aquatome')]).filter(s => s.was)
  expect(kept).toEqual({ ...part('notes:aquatome'), was: true })
})

test('an old part goes once every language with its text has all its source\'s new parts, or none has its text', () => {
  const now = [part('quickFacts:glaser')], old = { ...part('notes:glaser'), was: true as const }
  expect(ids(withOldParts([...now, old], [...now, old], [texts('quickFacts:glaser')]))).toEqual(['quickFacts:glaser'])
  expect(ids(withOldParts([...now, old], [...now, old], [texts('quickFacts:glaser', 'notes:glaser')]))).toEqual(['quickFacts:glaser'])
})

test('a part taken off on purpose doesn\'t come back: its source has no new part, or its text went in every language', () => {
  const before = [part('habitat:seriouslyfish'), part('notes:glaser')]
  const now = [part('habitat:seriouslyfish')]
  expect(withOldParts(now, before, [texts('habitat:seriouslyfish', 'notes:glaser')])).toBe(now)
  expect(withOldParts([part('quickFacts:glaser')], before, [texts()])).toHaveLength(1)
})

test('a page no read changed is left as it is', () => {
  const now = [part('habitat:seriouslyfish'), part('notes:glaser')]
  expect(withOldParts(now, now, [texts('habitat:seriouslyfish')])).toBe(now)
})
