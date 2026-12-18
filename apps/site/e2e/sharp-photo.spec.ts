import type { Page } from '@playwright/test'
import sharp from 'sharp'
import { expect, test } from './fixtures'
import { LIVE } from './pages'

// A fish page opens on its photo on a phone (18 December). Full files reach 876 KB, and first they put the largest paint
// past its budget: the 480-px copy comes first, the full file after the page's load, decoded, in the same box, where the
// screen needs it (src/scripts/sharp-photo.ts; the Design Lead's conditions, #1955). The photos are stood in for: noise,
// as a flat colour is never a largest paint.
const FISH = '/ca/ca-ong-tien/' // the fixture's fish whose photo is ours, with its copy
const photo = (width: number, height: number) =>
  sharp({ create: { width, height, channels: 3, background: '#000', noise: { type: 'gaussian', mean: 128, sigma: 40 } } }).webp({ quality: 60 }).toBuffer()
const head = (page: Page) => page.locator('#anh .gallery img')
const shown = (page: Page) => head(page).evaluate(i => (i as HTMLImageElement).currentSrc)

/**
 * The page, loaded, with its head photo's two files answered and the full one held until `release`. The page's load waits
 * for every photo asked for before it, so a full file asked for too early never lets this return.
 */
async function open(page: Page) {
  await page.goto(FISH)
  const full = (await head(page).getAttribute('src'))!
  const [copy, large] = [await photo(480, 360), await photo(960, 720)]
  let release = () => {}, asked = false
  const held = new Promise<void>(r => { release = r })
  await page.route(url => url.hostname === 'media.aquatome.com', async route => {
    const isFull = route.request().url() === full
    if (isFull) { asked = true; await held }
    await route.fulfill({ contentType: 'image/webp', headers: { 'timing-allow-origin': '*' }, body: isFull ? large : copy })
  })
  await page.reload()
  return { full, copy: full.replace(/\.webp$/, '-480.webp'), release, asked: () => asked }
}

test('a fish page on a phone: the photo\'s copy first, the full file in the same box once the page has loaded', async ({ page, errors }, info) => {
  test.skip(LIVE || info.project.name !== 'phone', 'a phone, with the photos stood in for')
  const { full, copy, release, asked } = await open(page)
  await expect.poll(asked, 'the full file asked for').toBe(true)
  expect(await shown(page), 'the copy until the full file is here').toBe(copy)
  expect(await head(page).evaluate(i => (i as HTMLImageElement).naturalWidth)).toBe(480)
  const box = await head(page).boundingBox()
  release()
  await expect.poll(() => shown(page), 'then the full file').toBe(full)
  await expect.poll(() => head(page).evaluate(i => (i as HTMLImageElement).naturalWidth)).toBe(960)
  expect(await head(page).boundingBox(), 'in the same box').toEqual(box)
  // Every largest paint of the page, the swap's included: the copy is the last.
  await page.waitForTimeout(300)
  const paints = await page.evaluate(() => new Promise<string[]>(done => {
    new PerformanceObserver(l => done(l.getEntries().map(e => (e as PerformanceEntry & { url?: string }).url ?? ''))).observe({ type: 'largest-contentful-paint', buffered: true })
  }))
  expect(paints.at(-1), `the largest paints: ${paints.join(', ')}`).toBe(copy)
  expect(errors).toEqual([])
})

test('a fish page on a phone: a reader saving data keeps the copy', async ({ page, errors }, info) => {
  test.skip(LIVE || info.project.name !== 'phone', 'a phone, with the photos stood in for')
  await page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'connection', { get: () => ({ saveData: true, effectiveType: '4g' }) }))
  const { copy, release, asked } = await open(page)
  release()
  await page.waitForTimeout(1000)
  expect(asked(), 'the full file asked for').toBe(false)
  expect(await shown(page)).toBe(copy)
  expect(errors).toEqual([])
})

test('a fish page on a computer: the full photo at once', async ({ page }, info) => {
  test.skip(LIVE || info.project.name !== 'desktop', 'a computer, reading the fixture\'s photo')
  await page.goto(FISH)
  expect(await shown(page)).toBe(await head(page).getAttribute('src'))
})
