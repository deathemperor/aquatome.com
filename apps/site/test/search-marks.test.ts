import { expect, test } from 'vitest'
import { keepMarked, markedQueries, writtenQuery } from '../src/scripts/search-marks'

const nfc = (s: string) => s.normalize('NFC')

test('the words typed with their tone are asked for as written; the rest let their marks go', () => {
  expect(markedQueries('rồng')).toEqual(['rồng'])
  expect(markedQueries('cá lóc')).toEqual(['cá lóc'])
  expect(markedQueries('betta rồng')).toEqual(['rồng'])
  // Still being typed, or typed without marks: the old search alone.
  for (const q of ['nươc', 'đia', 'bê', 'rong', 'loc', 'neon 60', '']) expect(markedQueries(q), q).toEqual([])
  // "cá" is on nearly every page: asked alone it costs seconds and leaves nothing out.
  for (const q of ['cá neon', 'Cá', 'cá'.normalize('NFD')]) expect(markedQueries(q), q).toEqual([])
  expect(markedQueries('thức ăn cho cá')).toEqual(['thức'])
  // However the letters are stored.
  expect(markedQueries('rồng'.normalize('NFD'))).toEqual([nfc('rồng')])
})

test('a tone written on either vowel is asked for both ways; "quý" has one', () => {
  expect(markedQueries('thuỷ sinh')).toEqual([nfc('thuỷ'), nfc('thủy')])
  expect(markedQueries('thủy sinh')).toEqual([nfc('thủy'), nfc('thuỷ')])
  expect(markedQueries('hoà')).toEqual([nfc('hoà'), nfc('hòa')])
  expect(markedQueries('khoẻ')).toEqual([nfc('khoẻ'), nfc('khỏe')])
  expect(markedQueries('quý')).toEqual([nfc('quý')])
  expect(markedQueries('của')).toEqual([nfc('của')])
  // Two such words, however each was typed: every mix, as the pages write "hòa" and "thủy". Eight searches at most.
  expect(markedQueries('hoà tan thủy sinh').sort()).toEqual(['hoà thủy', 'hòa thủy', 'hoà thuỷ', 'hòa thuỷ'].map(nfc).sort())
  expect(markedQueries('hoà thuỷ khoẻ loá')).toHaveLength(8)
  // A tone before those two vowels isn't theirs to move.
  expect(markedQueries('cáhoa')).toEqual([nfc('cáhoa')])
})

test('a word is cut where Pagefind cuts it: a hyphen joins, a space parts', () => {
  expect(markedQueries('vi-rút')).toEqual([nfc('virút')])
  expect(markedQueries('"cá lóc",')).toEqual([nfc('cá lóc')])
})

test('only pages written with the marks stay; all toned, in the exact search\'s order; none, the marks let go', () => {
  // Live, 18 December: "rồng" listed the algae ("rong") between the arowanas.
  const normal = ['arowana', 'rong-duoi-chon', 'vuoc-mieng-rong', 'rong-uc', 'arowana-uc'].map(id => ({ id }))
  const exact = [['arowana-uc', 'arowana', 'ma-ca-rong'].map((id, i) => ({ id, score: 9 - i }))]
  expect(keepMarked('rồng', normal, exact).map(r => r.id)).toEqual(['arowana-uc', 'arowana'])
  // "betta" has no tone: the exact search never weighed it, so the normal order stands.
  expect(keepMarked('betta rồng', normal, exact).map(r => r.id)).toEqual(['arowana', 'arowana-uc'])
  // No page has the words as typed ("lõc"): as before.
  expect(keepMarked('lõc', normal, [[]])).toBe(normal)
})

test('a word found in both its spellings: the best pages first, whichever spelling they have', () => {
  const normal = ['nhac-qua', 'oxy-hoa-tan', 'khac'].map(id => ({ id }))
  const exact = [[{ id: 'nhac-qua', score: 1 }], [{ id: 'oxy-hoa-tan', score: 17 }, { id: 'nhac-qua', score: 2 }]]
  expect(keepMarked('hoà', normal, exact).map(r => r.id)).toEqual(['oxy-hoa-tan', 'nhac-qua'])
})

test('words of which only some have their tone are ranked by the words as typed, but for "cá"', () => {
  for (const [q, as] of [['cá sống chung', 'sống chung'], ['thức ăn', 'thức ăn'], ['cá ăn rêu', 'ăn rêu'], ['rêu', 'rêu'], ['bể thuỷ sinh', 'bể thuỷ sinh']] as const) expect(writtenQuery(q), q).toBe(nfc(as))
  expect(writtenQuery('thức ăn'.normalize('NFD'))).toBe(nfc('thức ăn'))
  // All with their tone: ranked so already. None with a mark, or "cá" and one word more: the normal order.
  for (const q of ['cá cảnh', 'neon', 'thuc an cho ca', 'cá neon', 'nuôi cá', 'ตู้ปลา', '']) expect(writtenQuery(q), q).toBeUndefined()
})

test('the pages with the words as typed come first, unless they are fewer than half: then a word lacks its marks', () => {
  // Live, 19 December: "cá sống chung" (fish that live together) opened on river fish, "sông".
  const normal = ['ca-chach-song', 'ca-ro-song', 'ca-nuoi-chung', 'betta-chung'].map(id => ({ id })), found = (...ids: string[]) => ids.map((id, i) => ({ id, score: 9 - i }))
  const exact = [found('ca-ro-song', 'ca-nuoi-chung', 'betta-chung', 'ca-chach-song')]
  expect(keepMarked('cá sống chung', normal, exact, found('betta-chung', 'ca-nuoi-chung')).map(r => r.id)).toEqual(['betta-chung', 'ca-nuoi-chung', 'ca-chach-song', 'ca-ro-song'])
  // As in "thức an cho cá", its "ăn" without the mark: "an" is another word, on a fifth of the pages found.
  expect(keepMarked('cá sống chung', normal, exact, found('betta-chung'))).toEqual(normal)
  expect(keepMarked('cá sống chung', normal, exact)).toEqual(normal)
  // Found by the words as typed, but held back by the toned ones: such a page doesn't count towards the half.
  expect(keepMarked('cá sống chung', normal, exact, found('betta-chung', 'a-list', 'another'))).toEqual(normal)
  // All with their tone: the exact searches' own order, whatever else is asked.
  expect(keepMarked('sống', normal, exact, found('ca-chach-song', 'ca-ro-song')).map(r => r.id)).toEqual(['ca-ro-song', 'ca-nuoi-chung', 'betta-chung', 'ca-chach-song'])
  // A page without the toned word stays out, wherever the words as typed have it.
  expect(keepMarked('cá sống chung', normal, [found('ca-nuoi-chung')], found('betta-chung', 'ca-nuoi-chung')).map(r => r.id)).toEqual(['ca-nuoi-chung'])
})
