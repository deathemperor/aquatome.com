import { expect, test } from 'vitest'
import { keepMarked, markedQueries } from '../src/scripts/search-marks'

const nfc = (s: string) => s.normalize('NFC')

test('the words typed with their tone are asked for as written; the rest let their marks go', () => {
  expect(markedQueries('rồng')).toEqual(['rồng'])
  expect(markedQueries('cá lóc')).toEqual(['cá lóc'])
  expect(markedQueries('betta rồng')).toEqual(['rồng'])
  // Still being typed, or typed without marks: the old search alone.
  for (const q of ['nươc', 'đia', 'bê', 'rong', 'loc', 'neon 60', '']) expect(markedQueries(q), q).toEqual([])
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
})

test('only pages written with the marks stay; all toned, in the exact search\'s order; none, the marks let go', () => {
  // Live, 18 December: "rồng" listed the algae ("rong") between the arowanas.
  const normal = ['arowana', 'rong-duoi-chon', 'vuoc-mieng-rong', 'rong-uc', 'arowana-uc'].map(id => ({ id }))
  const exact = [['arowana-uc', 'arowana', 'ma-ca-rong'].map(id => ({ id }))]
  expect(keepMarked('rồng', normal, exact).map(r => r.id)).toEqual(['arowana-uc', 'arowana'])
  // "betta" has no tone: the exact search never weighed it, so the normal order stands.
  expect(keepMarked('betta rồng', normal, exact).map(r => r.id)).toEqual(['arowana', 'arowana-uc'])
  // No page has the words as typed ("lõc"): as before.
  expect(keepMarked('lõc', normal, [[]])).toBe(normal)
})
