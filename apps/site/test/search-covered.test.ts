import { expect, test } from 'vitest'
import { covered } from '../src/scripts/search-covered'

test('a word counts as far as the known words spell it, whichever fit', () => {
  expect(covered('neon', ['neon'])).toBe(1)
  expect(covered('neo', ['neon'])).toBe(1)
  expect(covered('renangnya', ['renang'])).toBeCloseTo(6 / 9)
  expect(covered('xyzzyq', ['xy', 'x', 'y'])).toBeCloseTo(2 / 6)
  // The electric blue ram's Thai name, marks let go: "แรม" first leads nowhere, "แร" and "มอ" spell it on.
  expect(covered('แรมอเลกทรกบล', ['แรม', 'แร', 'มอ', 'เลก', 'ทร', 'กบล'])).toBe(1)
  expect(covered('neon', [])).toBe(0)
})
