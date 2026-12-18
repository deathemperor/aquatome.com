import { test as base, expect, type Locator, type Page, type Request } from '@playwright/test'
import { loadLine, pathOf, waitingLines } from './edge'

/**
 * Every check runs offline from third parties (ads, analytics, video, photo hosts): only the site itself loads, so a
 * slow outside server can't fail a check. `errors` holds the page's uncaught exceptions and console errors (failed
 * loads of the blocked requests aside); a test can assert it is empty. On a live run, each page the check opens prints
 * the edge that served it, the cache's answer and the time to its first byte (edge.ts); a local run prints nothing.
 */
export const test = base.extend<{ errors: string[]; liveLoads: void }>({
  liveLoads: [async ({ page, context, baseURL }, use, testInfo) => {
    if (!process.env.E2E_BASE_URL) return use()
    const own = new URL(baseURL!).origin
    // The page's own documents: a navigation of its main frame to the site, not a frame's or a script's request.
    const ours = (r: Request) => { try { return r.isNavigationRequest() && r.frame() === page.mainFrame() && new URL(r.url()).origin === own } catch { return false } }
    page.on('response', res => { if (ours(res.request())) console.log(loadLine({ path: pathOf(res.url()), status: res.status(), headers: res.headers(), firstByte: res.request().timing().responseStart })) })
    page.on('requestfailed', req => { if (ours(req)) console.log(loadLine({ path: pathOf(req.url()), failure: req.failure()?.errorText ?? '' })) })
    // The requests still open, for a check that runs out of time: what its pages were waiting on (edge.ts waitingLines).
    // Every page of the check's own browser context; a check that opens a context of its own isn't seen.
    const open = new Map<Request, number>()
    context.on('request', req => open.set(req, Date.now()))
    context.on('requestfinished', req => open.delete(req))
    context.on('requestfailed', req => open.delete(req))
    await use()
    if (testInfo.status === 'timedOut' || testInfo.errors.some(e => /Timeout \d+ms exceeded|timeout of \d+ms exceeded/i.test(e.message ?? '')))
      for (const line of waitingLines([...open].map(([req, at]) => ({ url: req.url(), type: req.resourceType(), ms: Date.now() - at })), own)) console.log(line)
  }, { auto: true }],
  errors: [async ({ page, baseURL }, use) => {
    const own = new URL(baseURL!).origin
    // The site's own visit beacon too: a check is not a reader.
    await page.route(url => url.origin !== own || url.pathname === '/_e', route => route.abort())
    const errors: string[] = []
    page.on('pageerror', e => errors.push(`exception: ${e.message}`))
    // WebKit words a blocked beacon its own way.
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|net::ERR_FAILED|^Beacon API cannot load \S+\/_e\b/.test(m.text())) errors.push(`console: ${m.text()}`) })
    await use(errors)
  }, { auto: true }],
})
export { expect }

/** Text written in Vietnamese: letters only Vietnamese uses (lib/i18n isVietnamese, as a pattern). */
export const VIETNAMESE = /[ạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹđơư]/i
/** Vietnamese that belongs on other languages' pages: a decree's official number. */
export const VIETNAMESE_ALLOWED = [/\d+\/\d{4}\/NĐ-CP/g, /Tiếng Việt/g]

/** A fish page's full data card, open: a phone has it closed under the key facts ("Xem đủ bảng"); a computer, open. */
export async function openCard(page: Page) {
  const fold = page.locator('.facts details.full')
  if (await fold.count() && !(await fold.evaluate(d => (d as HTMLDetailsElement).open))) await fold.locator(':scope > summary').click()
}

/** The page wider than the screen, and the first thing past its edge; null when it fits. */
export const sideways = (page: Page) => page.evaluate(() => {
  const w = document.documentElement.clientWidth
  if (document.documentElement.scrollWidth <= w + 1) return null
  const wide = [...document.querySelectorAll<HTMLElement>('body *')].find(el => { const r = el.getBoundingClientRect(); return r.right > w + 1 && getComputedStyle(el).position !== 'fixed' })
  return `${document.documentElement.scrollWidth}px > ${w}px: ${wide ? `<${wide.tagName.toLowerCase()} class="${wide.className}">` : '?'}`
})

/**
 * A fish page's photo column on a computer (pages/ca/[slug].astro), scrolled through the range where it's pinned beside
 * the facts: the furthest any of it (its box, the photo, a thumbnail its list doesn't clip) is drawn outside the page's
 * top (`.top`), and where; null when it stays inside, or the page has no such column (a phone shows it in the page's flow).
 */
export const columnSpill = (page: Page) => page.evaluate(async () => {
  const top = document.querySelector<HTMLElement>('.top:has(> .side)'), side = top?.querySelector<HTMLElement>(':scope > .side')
  if (!top || !side || getComputedStyle(side).display === 'contents') return null
  const list = side.querySelector('ul'), frame = () => new Promise(done => requestAnimationFrame(done))
  const drawn = () => {
    const clip = list && getComputedStyle(list).overflowY !== 'visible' ? list.getBoundingClientRect() : undefined
    const thumbs = [...side.querySelectorAll('li')].map(li => li.getBoundingClientRect()).filter(r => r.height && (!clip || r.top < clip.bottom))
      .map(r => ({ top: r.top, bottom: clip ? Math.min(r.bottom, clip.bottom) : r.bottom }))
    return [side.getBoundingClientRect(), ...[...side.querySelectorAll('.gallery')].map(g => g.getBoundingClientRect()), ...thumbs]
  }
  let worst = 0, at = 0
  const end = top.getBoundingClientRect().bottom + scrollY
  for (let y = 0; y <= end; y += Math.round(innerHeight / 4)) {
    scrollTo({ top: y, behavior: 'instant' })
    await frame()
    const t = top.getBoundingClientRect(), parts = drawn()
    const out = Math.max(...parts.map(r => r.bottom - t.bottom), ...parts.map(r => t.top - r.top))
    if (out > worst) { worst = out; at = scrollY }
  }
  scrollTo({ top: 0, behavior: 'instant' })
  return worst > 1 ? `${Math.round(worst)} px outside the page's top, scrolled to ${Math.round(at)} px` : null
})

/** Every picture on the page as one that didn't load:its alt text in its place, as when the media host refuses it or is down. */
export async function photosMissing(page: Page) {
  await page.evaluate(() => {
    document.querySelectorAll('picture source').forEach(s => s.remove())
    for (const img of document.querySelectorAll('img')) { img.removeAttribute('srcset'); img.loading = 'eager'; img.src = 'data:,' }
  })
  await page.waitForFunction(() => [...document.images].every(i => i.complete))
}

/** Whether the head's whole picture shows: drawn to fit inside its box, or a box of the picture's own shape. */
export const shownWhole = (img: Locator) => img.evaluate(i => {
  const r = i.getBoundingClientRect(), own = Number(i.getAttribute('width')) / Number(i.getAttribute('height'))
  const fit = getComputedStyle(i).objectFit
  return fit === 'contain' || fit === 'scale-down' || Math.abs(r.width / r.height - own) / own < 0.01
})

/** The pictures a reader is shown: not the blurred ground under a whole one, the same file again (GalleryStrip.astro). */
export const PICTURE = 'img:not([aria-hidden="true"])'

/** Whether a thumbnail's whole photo is painted over its blurred ground, and the ground over the frame, where both show. */
export const overItsGround = (img: Locator) => img.evaluate(i => {
  i.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' })
  const r = i.getBoundingClientRect(), frame = i.parentElement!
  const layers = document.elementsFromPoint(r.x + r.width / 2, r.y + r.height / 2)
  // Hit in the order they're painted, but a frame before what its own stacking holds behind its content: so against its <li>.
  const [photo, ground, outside] = [i, frame.querySelector('.ground')!, frame.parentElement!].map(e => layers.indexOf(e)) as [number, number, number]
  return photo >= 0 && photo < ground && ground < outside
})
