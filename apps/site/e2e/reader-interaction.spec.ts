import { expect, test } from './fixtures'
import { sourcePages } from './pages'

test.beforeEach(async ({ page }) => {
  await page.route(url => url.pathname === '/_c', route => route.fulfill({ json: { comments: [], sitekey: 'x', verification: 'phone' } }))
  await page.route(url => url.pathname === '/_p', route => route.fulfill({ json: { photos: [], sitekey: 'x', verification: 'phone' } }))
})

for (const trigger of ['keyboard', 'scroll', 'touch'] as const) {
  test(`reader photos and comments wait for ${trigger} and fetch once`, async ({ page }, info) => {
    test.skip(trigger === 'touch' && !info.project.use.hasTouch, 'a touch browser is needed')
    const fish = sourcePages().find(path => /^\/ca\/[^/]+\/$/.test(path))!
    const requests: string[] = []
    page.on('request', request => {
      const { pathname } = new URL(request.url())
      if (pathname === '/_c' || pathname === '/_p') requests.push(pathname)
    })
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

for (const fragment of ['rp-h', 'comments-h']) {
  test(`a link to #${fragment} reveals the heading in view`, async ({ page }) => {
    const fish = sourcePages().find(path => /^\/ca\/[^/]+\/$/.test(path))!
    await page.goto(`${fish}#${fragment}`)
    await expect(page.locator(`#${fragment}`)).toBeInViewport()
  })
}
