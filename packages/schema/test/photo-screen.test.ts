import { expect, test } from 'vitest'
import { photoRejections, reviewedPhotoVersion } from '../src/index'

// Two addresses of one photo (a source's and its copy's) can be two crops: each answers for a dead fish by its own look.
const at = 'https://live.staticflickr.com/123/456_abc.jpg', copy = 'https://media.aquatome.com/flickr/456.webp'
test.each([
  ['a dead fish', 'dead: x', { [copy]: { dead: false } }, false],
  ['a dead fish, the copy never looked at', 'dead: x', {}, true],
  ['a dead fish, the copy dead too', 'dead: x', { [copy]: { dead: true } }, true],
  ['a person', 'people: x', { [copy]: { dead: false } }, true],
  ['a mark', 'watermark: x', { [copy]: { dead: false } }, true],
  ['a credit', 'rejected: x', { [copy]: { dead: false } }, true],
  ['a wait for a dead fish', 'waiting: x', { [copy]: { dead: false } }, false, 'dead: x'],
  ['a wait for a person', 'waiting: x', { [copy]: { dead: false } }, true, 'people: x'],
])("a refusal for %s at one address of a photo and the other address's own look", (_, why, screen, refused, waitsFor?: string) => {
  const looks = waitsFor ? { [at]: { why: waitsFor, off: true } } : {}
  const listed = photoRejections({ [at]: why }, {}, reviewedPhotoVersion(looks, {}, {}, screen))
  expect(!!listed(at)).toBe(true)
  expect(!!listed(copy)).toBe(refused)
})
