import { expect, test } from 'vitest'
import { needsFull } from '../src/scripts/sharp-photo'

// The Design Lead's conditions, 18 December: the full file only where the screen draws more than the 480 copy has, and
// never for a reader saving data or on 2G.
test('a phone asks for the full photo only where its screen shows more than the copy has', () => {
  expect(needsFull(326, 3, 480)).toBe(true)
  expect(needsFull(348, 1.75, 480)).toBe(true)
  expect(needsFull(326, 1.4, 480)).toBe(false) // 456 px: the copy has it all
  expect(needsFull(160, 3, 480)).toBe(false) // exactly the copy's own
})

test('a reader saving data, or on 2G, keeps the copy; a browser that says nothing of its link gets the full photo', () => {
  expect(needsFull(326, 3, 480, { saveData: true, effectiveType: '4g' })).toBe(false)
  expect(needsFull(326, 3, 480, { saveData: false, effectiveType: '2g' })).toBe(false)
  expect(needsFull(326, 3, 480, { effectiveType: 'slow-2g' })).toBe(false)
  expect(needsFull(326, 3, 480, { saveData: false, effectiveType: '3g' })).toBe(true)
  expect(needsFull(326, 3, 480, {})).toBe(true)
  expect(needsFull(326, 3, 480, undefined)).toBe(true)
})
