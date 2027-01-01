import { gunzipSync } from 'node:zlib'
import { expect, test } from './fixtures'

// 2 Jan (the chief of staff's ruling on the search page's part): Pagefind's data files are to come from the storage bucket
// once the deploy's own copies have gone, so what a fragment says reaches the search page from a store the dashboard's
// token can write. The page takes a result's fields as data. Here each field is altered on its way to the browser, through
// the real pagefind.js on the fixture build; nothing is stored anywhere.
const SIGNATURE = 'pagefind_dcd'
type Fragment = { url: string; raw_url?: string; content: string; raw_content?: string; meta: Record<string, string | undefined> }

/** Every fragment the page reads, altered by `change` after the real one is read; a description is taken away, so the page shows the excerpt. */
async function alter(page: import('@playwright/test').Page, change: (f: Fragment) => void) {
  await page.route(/\/pagefind\/fragment\/[^/]+\.pf_fragment$/, async route => {
    const res = await route.fetch()
    const bytes = gunzipSync(Buffer.from(await res.body()))
    const f = JSON.parse(bytes.subarray(SIGNATURE.length).toString('utf8')) as Fragment
    delete f.meta.description
    change(f)
    await route.fulfill({ response: res, body: Buffer.concat([Buffer.from(SIGNATURE), Buffer.from(JSON.stringify(f))]) })
  })
}
/** The search, its results shown; every request the page made. */
async function search(page: import('@playwright/test').Page) {
  const asked: string[] = []
  page.on('request', r => asked.push(r.url()))
  await page.goto('/tim-kiem/?q=neon')
  await expect(page.locator('[data-hits] li').first()).toBeVisible()
  return asked
}
const OFF = 'https://elsewhere.invalid'

test("a fragment's text that holds markup is shown as text: no element but the page's own marks, nothing run", async ({ page }) => {
  // Pagefind builds the excerpt from the fragment's raw_content when it has one, without escaping it.
  await alter(page, f => {
    const words = f.content.split(/\s+/)
    f.raw_content = words.map(() => '<img/src="/nothing.png"/onerror="window.__ran=true">').join(' ')
  })
  await search(page)
  const tags = await page.$$eval('[data-hits] li p *', els => [...new Set(els.map(e => e.tagName))])
  expect(tags.filter(t => t !== 'MARK'), 'elements in an excerpt').toEqual([])
  await expect(page.locator('[data-hits] li p').first()).toContainText('<img')
  expect(await page.evaluate(() => (window as { __ran?: boolean }).__ran ?? false), 'a script the fragment carried').toBe(false)
})

test("a fragment's address that is a script is no link", async ({ page }) => {
  await alter(page, f => { f.url = f.raw_url = 'javascript:window.__ran=true' })
  await search(page)
  const hrefs = await page.$$eval('[data-hits] li a', as => as.map(a => a.getAttribute('href')))
  expect(hrefs.length).toBeGreaterThan(0)
  for (const h of hrefs) expect(h ?? '', 'a result link').not.toMatch(/^\s*javascript:/i)
})

test("a fragment's address off this site is no link there, in either form", async ({ page }) => {
  let n = 0
  await alter(page, f => { f.url = f.raw_url = n++ % 2 ? `${OFF}/ca/` : '//elsewhere.invalid/ca/' })
  await search(page)
  const own = new URL(page.url()).origin
  const links = await page.$$eval('[data-hits] li a', as => as.map(a => (a as HTMLAnchorElement).href))
  expect(links.length).toBeGreaterThan(1)
  for (const l of links) if (l) expect(new URL(l).origin, 'a result link').toBe(own)
})

test("a fragment's picture off this site is not shown, and not asked for", async ({ page }) => {
  await alter(page, f => { f.meta.image = `${OFF}/photo.jpg` })
  const asked = await search(page)
  const own = new URL(page.url()).origin
  const srcs = await page.$$eval('[data-hits] li img', imgs => imgs.map(i => (i as HTMLImageElement).src))
  for (const s of srcs) expect(new URL(s).origin, 'a result picture').toBe(own)
  expect(asked.filter(u => u.startsWith(OFF)), 'requests off this site').toEqual([])
})
