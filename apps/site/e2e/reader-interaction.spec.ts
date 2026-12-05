import type { Page } from '@playwright/test'
import { expect, test } from './fixtures'
import { sourcePages } from './pages'

test.beforeEach(async ({ page }) => {
  await page.route(url => url.pathname === '/_c', route => route.fulfill({ json: { comments: [], sitekey: 'x', verification: 'phone' } }))
  await page.route(url => url.pathname === '/_p', route => route.fulfill({ json: { photos: [], sitekey: 'x', verification: 'phone' } }))
})

function readerRequests(page: Page) {
  const requests: string[] = []
  page.on('request', request => {
    const { pathname } = new URL(request.url())
    if (pathname === '/_c' || pathname === '/_p') requests.push(pathname)
  })
  return requests
}

for (const trigger of ['keyboard', 'scroll', 'touch'] as const) {
  test(`reader photos and comments wait for ${trigger} and fetch once`, async ({ page }, info) => {
    test.skip(trigger === 'touch' && !info.project.use.hasTouch, 'a touch browser is needed')
    const fish = sourcePages().find(path => /^\/ca\/[^/]+\/$/.test(path))!
    const requests = readerRequests(page)
    await page.goto(fish)
    await expect(page.locator('main h1')).toBeVisible()
    expect(requests).toEqual([])
    if (trigger === 'keyboard') await page.keyboard.press('Tab')
    else if (trigger === 'scroll') await page.mouse.wheel(0, 120)
    else await page.touchscreen.tap(2, 2)
    await expect(page.locator('#rp-h')).toBeVisible()
    await expect(page.locator('#comments-h')).toBeVisible()
    await page.keyboard.press('Tab')
    await page.mouse.wheel(0, 300)
    expect(requests.toSorted()).toEqual(['/_c', '/_p'])
  })
}

for (const [fragment, expected] of [['rp-h', ['/_p']], ['comments-h', ['/_c']], ['nguon', []]] as const) {
  test(`a link to #${fragment} only loads the widget it opens`, async ({ page }) => {
    const fish = sourcePages().find(path => /^\/ca\/[^/]+\/$/.test(path))!
    const requests = readerRequests(page)
    await page.goto(`${fish}#${fragment}`)
    await expect(page.locator(`#${fragment}`)).toBeInViewport()
    // Run past the scroll event before asserting that loading one widget didn't load the other.
    await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
    expect(requests).toEqual(expected)
  })
}
