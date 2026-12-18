import { existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import type { APIRequestContext } from '@playwright/test'
import { DIST, LIVE, recheckPages, samplePages, sourcePages } from './pages'
import { VIETNAMESE, VIETNAMESE_ALLOWED, columnSpill, expect, overItsGround, photosMissing, shownWhole, sideways, test } from './fixtures'
import { checkPage, loadFacts } from '../scripts/page-check'
import { isViPage } from '../worker/paths'
import { prefixedLang } from '@aq/schema/langs'

// The page checks read the content the build was made from: the fixture's for a local build, the checkout's (the live
// version's commit, in watch.yml) for a live site; CONTENT_ROOT for another build (E2E_DIST). Read once a worker, by its
// first page check: every language's content, over 20 s with the live site's, so a worker with none doesn't read it.
let facts: ReturnType<typeof loadFacts> | undefined
const factsOnce = () => (facts ??= loadFacts(resolve(process.env.CONTENT_ROOT ?? (LIVE ? '../../content' : 'test/fixture-content'))))

// What every page must do, on a phone and a computer, checked on a sample of each kind of page (pages.ts).
const known = new Set(sourcePages())
const pages = [...new Set([...samplePages([...known]), ...recheckPages()])]

// Does this site path lead to a page? A build: its file. A live site: in the sitemap, else asked once per worker
// (pages left out of the sitemap, like photo galleries, still answer 200). Only a clear "not here" (404, 410) counts as
// missing: a timeout or a "slow down" (429) says nothing about the page.
const answered = new Map<string, Promise<boolean>>()
const exists = (path: string, request: APIRequestContext) => {
  if (!LIVE) return Promise.resolve(existsSync(join(DIST, path, path.endsWith('/') ? 'index.html' : '')))
  if (known.has(path)) return Promise.resolve(true)
  if (!answered.has(path)) answered.set(path, request.get(path, { maxRedirects: 3 }).then(r => ![404, 410].includes(r.status()), () => true))
  return answered.get(path)!
}

for (const path of pages) {
  test(`page ${path}`, { tag: '@invariants' }, async ({ page, request, errors }, info) => {
    const res = await page.goto(path, { waitUntil: 'load' })
    expect(res?.status(), 'status').toBe(200)

    // A title and exactly one heading, visible on the first screen (not hidden under the header).
    expect((await page.title()).trim(), 'title').not.toMatch(/^(|undefined|null)( — AquaTome)?$/)
    const h1 = page.locator('h1')
    await expect(h1, 'one h1').toHaveCount(1)
    await expect(h1).toBeVisible()
    const box = (await h1.boundingBox())!
    expect(box.y + box.height, 'h1 on the first screen').toBeLessThanOrEqual(page.viewportSize()!.height)

    // Nothing wider than the screen: a sideways scroll on a phone means something broke out of the layout.
    expect(await sideways(page), 'sideways scroll').toBeNull()

    // Source marks side by side are one group (lib/cite.ts citeGroup), whose tap areas reach away from each other
    // (global.css). Outside a group each centres its 44 px, so the second's lies over the first and a tap on one opens the
    // other: a fish's range line until 15 Nov 2026 (Fable's read). Words between two marks keep them apart.
    const loose = await page.$$eval('a.cite', as => as.filter(a => {
      let n = a.previousSibling
      while (n?.nodeType === Node.TEXT_NODE && !n.textContent!.trim()) n = n.previousSibling
      return n instanceof Element && n.matches('a.cite') && !a.parentElement!.matches('.marks')
    }).map(a => a.parentElement!.outerHTML.slice(0, 160)))
    expect(loose, 'source marks side by side outside a group').toEqual([])

    // Pictures keep their space while loading (width and height), and carry alt text (empty when decorative). An empty
    // <img> a script fills later (the gallery's viewer) is not a picture yet.
    const badImgs = await page.$$eval('img[src]', imgs => imgs.filter(i => !i.getAttribute('width') || !i.getAttribute('height') || !i.hasAttribute('alt')).map(i => i.outerHTML.slice(0, 120)))
    expect(badImgs, 'img without width/height/alt').toEqual([])

    // A photo row's thumbnail that shows its photo whole (GalleryStrip.astro) isn't cut to its frame, nor its photo hidden
    // by the blurred ground, nor the ground by the frame. (Which photos show whole: fish-frames.spec.ts.)
    for (const thumb of await page.locator('section.strip img.whole').all()) expect(await shownWhole(thumb), 'a whole thumbnail is cut').toBe(true)
    const grounded = page.locator('section.strip li:not(.more) img.whole:has(+ .ground)')
    if (await grounded.count()) expect(await overItsGround(grounded.first()), 'a whole thumbnail: the photo over its blurred ground, the ground over the frame').toBe(true)

    // A head marked to show whole (`headFit: "contain"`) is never cut to the page's frame (head-fit.spec.ts), nor one the
    // fish's box shows whole at this screen's frame (PhotoGallery.astro: 4:3, a species page's 16:9 on a phone), nor a
    // whole fish tile (SpeciesCard.astro, fish-frames.spec.ts).
    const phone = await page.evaluate(() => matchMedia('(max-width: 860px)').matches)
    const framed = phone ? '.plate:not(.phone) > img[data-wide="whole"], .plate.phone > img[data-phone="whole"]' : '.plate > img[data-wide="whole"]'
    for (const head of await page.locator(`img[data-fit="contain"], ${framed}, .whole > img:not(.ground)`).all()) expect(await shownWhole(head), 'a whole-photo head or tile is cut').toBe(true)

    // Links to this site's pages lead to pages that exist: Vietnamese ones at the root, and any old /vi/ one (none is built).
    const hrefs = await page.$$eval('a[href^="/"]', as => [...new Set(as.map(a => a.getAttribute('href')!))])
    const paths = [...new Set(hrefs.map(h => h.replace(/[?#].*$/, '')).filter(h => isViPage(h) || /^\/vi\//.test(h) || !!prefixedLang(h)))]
    const broken = (await Promise.all(paths.map(async h => ((await exists(h, request)) ? null : h)))).filter(Boolean)
    expect(broken, 'links to missing pages').toEqual([])

    // Indonesian and Thai pages show no Vietnamese. Left out: a quoted Vietnamese title (lang="vi") and the photo credits
    // (people's names, which can be Vietnamese on any page): the list, and an Unsplash photo's line under it (.pic-by).
    if (prefixedLang(path)) {
      const text = await page.evaluate(() => {
        const body = document.body.cloneNode(true) as HTMLElement
        body.querySelectorAll('[lang="vi"], #photo-credits, .pic-by, script, style, template').forEach(el => el.remove())
        return body.textContent ?? ''
      })
      const plain = VIETNAMESE_ALLOWED.reduce((t, re) => t.replace(re, ''), text)
      const hit = plain.match(new RegExp(`.{0,30}${VIETNAMESE.source}.{0,30}`, 'i'))?.[0]
      expect(hit?.replace(/\s+/g, ' '), 'Vietnamese on a non-Vietnamese page').toBeUndefined()
    }

    // A guide card with no picture draws a cover in its picture's slot (GuideCard.astro): its kind's cloth and mark, never
    // the empty box 98 cards of the guide list had (the chief of staff and the Design Lead, 15 Nov 2026).
    const uncovered = await page.$$eval('.gc .img:not(:has(img))', els => els.filter(e => (e as HTMLElement).offsetParent !== null).flatMap(e => {
      const s = getComputedStyle(e), mark = getComputedStyle(e, '::after')
      const cloth = !/^(transparent|rgba\(0, 0, 0, 0\))$/.test(s.backgroundColor)
      const masked = [mark.getPropertyValue('mask-image'), mark.getPropertyValue('-webkit-mask-image')].some(m => m && m !== 'none')
      return e.classList.contains('cover') && cloth && masked && s.getPropertyValue('--x1') ? [] : [e.closest('a')?.getAttribute('href') ?? e.outerHTML.slice(0, 120)]
    }))
    expect(uncovered, 'a guide card with no picture and no cover').toEqual([])

    expect(errors, 'script errors').toEqual([])

    // A fish's photo column on a computer, pinned beside the facts, never drawn past the page's top onto what follows: the
    // owner's fault of 13 November, a tall photo's two rows of thumbnails over the jump chips (photo-column.spec.ts). After
    // the errors, as it scrolls the page.
    expect(await columnSpill(page), 'the photo column outside the page top').toBeNull()

    // Nor when its photos don't load: each shows its alt text in its place, which mustn't widen the page either. Checked on
    // the live site, which loads no photo here (the media host is another origin, fixtures.ts), the Malay Bucephalandra
    // page's strip of three thumbnails took 418 px of a 412 px phone (13 November, GalleryStrip.astro); a build's own
    // photos load, so they're made to fail. Last, as it changes the page.
    await photosMissing(page)
    expect(await sideways(page), 'sideways scroll with the photos missing').toBeNull()
    info.annotations.push({ type: 'checked', description: path })
  })
}

// What only the page as built shows (scripts/page-check.ts): a picture twice, a wrong fish or link, a fish's section without
// its photo, contents that disagree with the headings, an empty section. The HTML alone, once (not per screen size); on
// the fixture build in CI and on the live site in watch.yml, where a problem becomes an issue like any other.
for (const path of pages) {
  test(`page checks ${path}`, { tag: '@page-checks' }, async ({ request }, info) => {
    test.skip(info.project.name !== 'phone', 'the HTML is the same on every screen')
    // The worker's first page check reads the content first, and a failed test starts a new worker that reads it again:
    // on 8 November a page check after each failure ran out of the 30 s waiting for it.
    test.setTimeout(120_000)
    const res = await request.get(path, { headers: { accept: 'text/html' } })
    expect(res.status(), 'status').toBe(200)
    expect(checkPage(path, await res.text(), await factsOnce())).toEqual([])
  })
}

// Every crab's, shrimp's and snail's page, its photos', its group's and its lines', in every language, not a sample:
// nothing of the site's own calls it a fish, its trail ("Loài cá", the owner's report of 15 Nov, the fiddler crab's
// page; about 100 species) or any line (the range's "có thể là cá do người thả ra", the Writing Lead, 17 Nov). Live on
// 17 Nov, before the fix: 1,373 on 408 pages. A page a language doesn't have (404) is skipped; a dropped connection is
// asked once more.
test('no crab\'s, shrimp\'s or snail\'s page calls it a fish', { tag: '@page-checks' }, async ({ request }, info) => {
  test.skip(info.project.name !== 'phone', 'the HTML is the same on every screen')
  // The content's facts, four languages, are read first when this worker hasn't yet: on this Mac with heat taking cores
  // (17 Nov) that read took 238 s, and the ~420 pages 70 s more, past 300 s.
  test.setTimeout(600_000)
  const facts = await factsOnce()
  const paths = [...facts.notFish], read: string[] = [], found: string[] = []
  for (let i = 0; i < paths.length; i += 8) {
    await Promise.all(paths.slice(i, i + 8).map(async path => {
      const get = () => request.get(path, { headers: { accept: 'text/html' } })
      const res = await get().catch(get)
      if ([404, 410].includes(res.status())) return
      expect(res.status(), path).toBe(200)
      read.push(path)
      found.push(...checkPage(path, await res.text(), facts).filter(p => p.check === 'not-fish').map(p => `${path} ${p.detail}`))
    }))
  }
  expect(read.length, 'pages read').toBeGreaterThan(0)
  expect(found).toEqual([])
})
