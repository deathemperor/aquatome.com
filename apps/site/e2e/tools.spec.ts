import { expect, test } from './fixtures'
import { sourcePages } from './pages'

test('tank volume: the default tank, then a new length, with the result shareable in the address', async ({ page }) => {
  await page.addInitScript(() => {
    let last = ''
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async (text: string) => { last = text }, readText: async () => last },
    })
  })
  await page.goto('/cong-cu/the-tich-be/')
  await expect(page.locator('#vf-out .big')).toContainText('64,8 lít')
  await page.locator('#vf-fields input[name=l]').fill('100')
  await expect(page.locator('#vf-out .big')).toContainText('108 lít')
  await expect(page).toHaveURL(/l=100/)
  await page.locator('.copy-link [data-copy-link]').click()
  await expect(page.locator('.copy-link [role=status]')).toHaveText('Đã chép')
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(page.url())
  await page.locator('#vf-fields input[name=l]').fill('')
  await expect(page.locator('.copy-link')).toBeHidden()
})

// The tank-mates checker's page (E2E_TM_PATH: another address, e.g. the old tools page, to see these fail there).
const TM = process.env.E2E_TM_PATH ?? '/cong-cu/nuoi-chung/'

test('tank-mates: "neon" suggests the neon tetras and adds nothing until one is picked', async ({ page, errors }) => {
  await page.goto(TM)
  const input = page.locator('#tm-input')
  await input.fill('neon')
  const options = page.locator('#tm-list [role=option]')
  await expect(options.first()).toBeVisible()
  await expect(options).toContainText(['Cá neon xanh', 'Cá neon vua'])
  await expect(input).toHaveAttribute('aria-expanded', 'true')
  // A partial name is never picked for the reader.
  await page.locator('#tm-form button[type=submit]').click()
  await expect(page.locator('#tm-chosen li')).toHaveCount(0)
  await expect(page.locator('#tm-msg')).toContainText('chọn một loài')
  // The keyboard: down to the first suggestion, Enter adds it.
  await input.press('ArrowDown')
  await expect(input).toHaveAttribute('aria-activedescendant', 'tm-opt-0')
  await input.press('Enter')
  await expect(page.locator('#tm-chosen li')).toHaveCount(1)
  await expect(page.locator('#tm-chosen li').first()).toContainText('Cá neon xanh')
  await expect(input).toHaveValue('')
  // A tap on a suggestion adds that one (a real tap on a phone: touch events, not a mouse click).
  await input.fill('neon')
  const vua = options.filter({ hasText: 'Cá neon vua' })
  if (test.info().project.name === 'phone') await vua.tap(); else await vua.click()
  await expect(page.locator('#tm-chosen li')).toHaveCount(2)
  await expect(page).toHaveURL(/ca=ca-neon-xanh:\d+,ca-neon-vua:\d+/)
  // Escape closes the list.
  await input.fill('ca')
  await input.press('Escape')
  await expect(input).toHaveAttribute('aria-expanded', 'false')
  // Once picked or cleared, the box has no suggestions: ↓ doesn't bring back the last query's list.
  await input.press('Escape')
  await expect(input).toHaveValue('')
  await input.press('ArrowDown')
  await expect(input).toHaveAttribute('aria-expanded', 'false')
  await input.press('Enter')
  await expect(page.locator('#tm-chosen li')).toHaveCount(2)
  expect(errors).toEqual([])
})

test('tank-mates: a name with no match says so and keeps what was typed', async ({ page }) => {
  await page.goto(TM)
  const input = page.locator('#tm-input')
  await input.fill('xyzq')
  await page.locator('#tm-form button[type=submit]').click()
  await expect(page.locator('#tm-msg')).toHaveText('Không thấy “xyzq”. Thử tên khoa học.')
  await expect(page.locator('#tm-chosen li')).toHaveCount(0)
  await expect(input).toHaveValue('xyzq')
})

test('tank-mates: an incompatible pair answers in one sentence first, then the warnings, then a table that fits', async ({ page }) => {
  await page.goto(TM)
  // A whole name typed out, common or scientific, is added without a pick. Two species both the fixture and aquatome.com
  // have; the discus's name and address are read from the page's own list, so a rename on aquatome.com ("Cá đĩa nâu",
  // ca-dia-nau, until 2026-11-07) doesn't break it.
  const discus = await page.locator('#tm-form').evaluate(async el => ((await (await fetch((el as HTMLElement).dataset.src!)).json()) as { slug: string; name: string; scientificName: string }[]).find(i => i.scientificName === 'Symphysodon aequifasciatus')!)
  for (const name of [discus.scientificName, 'Cá neon xanh']) {
    await page.locator('#tm-input').fill(name)
    await page.locator('#tm-input').press('Enter')
  }
  await expect(page.locator('#tm-chosen li')).toHaveCount(2)
  const verdict = page.locator('#tm-verdict')
  // The first reason; the others depend on each site's figures (the fixture's temperatures don't overlap).
  await expect(verdict).toHaveText(new RegExp(`^Không nên nuôi chung: ${discus.name} có thể ăn Cá neon xanh[;.]`))
  const top = async (sel: string) => (await page.locator(sel).first().boundingBox())!.y
  expect(await top('#tm-verdict')).toBeLessThan(await top('#tm-detail .warn'))
  expect(await top('#tm-detail .warn')).toBeLessThan(await top('#tm-detail table'))
  // Every value shows without a sideways scroll: 2 species and the shared row, 5 values each.
  const box = page.locator('#tm-detail .scroll')
  expect(await box.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
  await expect(page.locator('#tm-detail td:visible')).toHaveCount(15)
  await expect(page).toHaveURL(new RegExp(`ca=${discus.slug}:\\d+,ca-neon-xanh:\\d+`))
})

test('tank-mates: the species\' file coming late keeps the fish in the address, and what was typed gets its suggestions', async ({ page, errors }) => {
  let release!: () => void
  const held = new Promise<void>(r => { release = r })
  await page.route('**/data/*/tank-mates.json', async route => { await held; await route.continue() })
  await page.goto(`${TM}?ca=ca-neon-xanh:12`)
  const input = page.locator('#tm-input')
  await input.fill('neon')
  // Nothing claims there's no such fish while the list is on its way, and the address keeps its fish.
  await expect(page.locator('#tm-msg')).toHaveText('')
  expect(page.url()).toContain('ca=ca-neon-xanh:12')
  release()
  await expect(page.locator('#tm-chosen li')).toHaveCount(1)
  await expect(page.locator('#tm-chosen li').first()).toContainText('Cá neon xanh')
  await expect(page.locator('#tm-chosen input').first()).toHaveValue('12')
  await expect(page.locator('#tm-list [role=option]').first()).toBeVisible()
  expect(page.url()).toContain('ca=ca-neon-xanh:12')
  expect(errors).toEqual([])
})

// A name entered before the species' file came waited for it, then read the box: a second name typed in the meantime
// was read twice and the first was lost (the incompatible-pair check above lost its discus on the live site twice on
// 20 December, the file late on a busy runner).
test('tank-mates: two names entered before the species\' file comes are both added, in the order entered', async ({ page, errors }) => {
  let release!: () => void
  const held = new Promise<void>(r => { release = r })
  await page.route('**/data/*/tank-mates.json', async route => { await held; await route.continue() })
  await page.goto(TM)
  for (const name of ['Symphysodon aequifasciatus', 'Cá neon xanh']) {
    await page.locator('#tm-input').fill(name)
    await page.locator('#tm-input').press('Enter')
  }
  release()
  await expect(page.locator('#tm-chosen li')).toHaveCount(2)
  await expect(page.locator('#tm-chosen li').nth(0)).not.toContainText('Cá neon xanh')
  await expect(page.locator('#tm-chosen li').nth(1)).toContainText('Cá neon xanh')
  expect(errors).toEqual([])
})

// The six-fish limit held only where the box is shut: an add waiting for the species' file landed past it (six by the
// address and a seventh entered in the wait gave seven, and so did seven entered in the wait). Each way, a seventh is
// refused and the reader sees the same: six fish, the box shut and empty, its line saying the list is full.
test('tank-mates: a seventh species is refused whichever way it comes, and the page shows it the same way', async ({ page, errors }) => {
  await page.goto(TM)
  const src = await page.locator('#tm-form').getAttribute('data-src')
  const all = (await (await page.request.get(src!)).json()) as { slug: string; name: string; scientificName: string }[]
  // Seven species a name entered picks without doubt: a plain two-word scientific name no other species shares.
  const low = (s?: string) => (s ?? '').toLowerCase()
  const seven = all.filter(i => /^[A-Z][a-z]+ [a-z]+$/.test(i.scientificName ?? '') && all.filter(j => low(j.scientificName) === low(i.scientificName) || low(j.name) === low(i.scientificName)).length === 1).slice(0, 7)
  expect(seven).toHaveLength(7)
  // Soft, so each way that lets a seventh past shows on its own.
  const full = async (how: string) => {
    await expect.soft(page.locator('#tm-chosen li'), how).toHaveCount(6)
    await expect.soft(page.locator('#tm-input'), how).toBeDisabled()
    await expect.soft(page.locator('#tm-input'), how).toHaveValue('')
    await expect.soft(page.locator('#tm-input'), how).toHaveAttribute('placeholder', 'Đã đủ 6 loài: bỏ bớt một loài để thêm.')
    await expect.soft(page.locator('#tm-list'), how).toBeHidden()
    await expect.soft(page.locator('#tm-msg'), how).toHaveText('')
  }
  const address = (n: number) => `${TM}?ca=${seven.slice(0, n).map(i => i.slug).join(',')}`
  // By the address; and with six, a seventh can't be typed once the file is in (the box is shut).
  await page.goto(address(7))
  await full('seven by the address')
  await page.goto(address(6))
  await full('six by the address, the file in')
  // Entered while the file is on its way.
  // Five by the address and two in the wait: the sixth goes in, only the seventh is refused.
  for (const [how, start, typed] of [['seven entered in the wait', TM, seven], ['five by the address and two entered in the wait', address(5), seven.slice(5)], ['six by the address and a seventh entered in the wait', address(6), seven.slice(6)]] as const) {
    let release!: () => void
    const held = new Promise<void>(r => { release = r })
    await page.route('**/data/*/tank-mates.json', async route => { await held; await route.continue() })
    await page.goto(start)
    for (const s of typed) {
      await page.locator('#tm-input').fill(s.scientificName)
      await page.locator('#tm-input').press('Enter')
    }
    release()
    await full(how)
    await page.unroute('**/data/*/tank-mates.json')
  }
  expect(errors).toEqual([])
})

test('tank-mates: links to the old place on the tools page open the checker with the same species', async ({ page }) => {
  await page.goto('/cong-cu/?ca=ca-neon-vua:10,ca-dia#nuoi-chung')
  await expect(page).toHaveURL(/\/cong-cu\/nuoi-chung\/\?ca=ca-neon-vua:10,ca-dia:\d+$/)
  await expect(page.locator('#tm-chosen li')).toHaveCount(2)
  await expect(page.locator('#tm-chosen input').first()).toHaveValue('10')
})

test('tank-mates: tank size and filter flow sync into the shareable address and copy cleanly', async ({ page, errors }) => {
  await page.addInitScript(() => {
    let last = ''
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async (text: string) => { last = text }, readText: async () => last },
    })
  })
  await page.goto(`${TM}?ca=ca-neon-xanh:10`)
  await expect(page.locator('#tm-chosen li')).toHaveCount(1)
  await expect(page.locator('.copy-link')).toBeVisible()
  await expect(page).toHaveURL(/\?ca=ca-neon-xanh:10$/)

  await page.locator('#vol-form input[name=l]').fill('100')
  await page.locator('#vol-form input[name=w]').fill('40')
  await page.locator('#vol-form input[name=h]').fill('45')
  await page.locator('#vol-form input[name=flow]').fill('800')
  await expect(page).toHaveURL(/\?ca=ca-neon-xanh:10&l=100&w=40&h=45&flow=800$/)
  await page.locator('.copy-link [data-copy-link]').click()
  await expect(page.locator('.copy-link [role=status]')).toHaveText('Đã chép')
  const shared = await page.evaluate(() => navigator.clipboard.readText())
  expect(shared).toBe(page.url())

  await page.locator('#vol-form input[name=l]').fill('120')
  await expect(page).toHaveURL(/\?ca=ca-neon-xanh:10&l=120&w=40&h=45&flow=800$/)
  await expect(page.locator('.copy-link [role=status]')).toHaveText('')

  await page.goto(shared)
  await expect(page.locator('#vol-form input[name=l]')).toHaveValue('100')
  await expect(page.locator('#vol-form input[name=w]')).toHaveValue('40')
  await expect(page.locator('#vol-form input[name=h]')).toHaveValue('45')
  await expect(page.locator('#vol-form input[name=flow]')).toHaveValue('800')
  await expect(page.locator('#st-out')).toContainText('100 × 40 × 45 cm')
  expect(errors).toEqual([])
})

test('tools page: a card for every tool; the calculators below by anchor', async ({ page }) => {
  await page.goto('/cong-cu/')
  await expect(page.locator('.tools a')).toHaveCount(9)
  await expect(page.locator('.tools a[href="/cong-cu/nhan-dien-ca/"]')).toBeVisible()
  await page.locator('.tools a[href="#suoi"]').click()
  await expect(page.locator('#suoi')).toBeInViewport()
  await page.locator('.tools a[href="/cong-cu/nuoi-chung/"]').click()
  await expect(page).toHaveURL(/\/cong-cu\/nuoi-chung\/$/)
})

test('Chihiros page without Bluetooth: says which browsers work; the schedule form still works', async ({ page }) => {
  await page.addInitScript(() => { delete (Navigator.prototype as { bluetooth?: unknown }).bluetooth })
  await page.goto('/cong-cu/den-chihiros/')
  await expect(page.locator('#ch-unsupported')).toBeVisible()
  await expect(page.locator('#ch-connect')).toBeDisabled()
  await expect(page.locator('#ch-write')).toBeDisabled()
  await page.locator('.preset').nth(1).click()
  await expect(page.locator('#ch-hours')).toHaveText(/8 tiếng/)
  await page.locator('input[name=off]').fill('10:00')
  await expect(page.locator('#ch-hours')).toHaveText(/Giờ tắt phải sau giờ bật/)
})

// On a phone the tank's picture moved as the page's script arrived (live, 18 December: a layout shift of 0.103, over the
// budget of 0.1): the card for a browser without Bluetooth took the other one's place, and the time of day, written in
// front of the caption's sentence, pushed it 214 px along.
test('Chihiros page: what shows before its script stays where it is: the card for this browser, the caption\'s sentence', async ({ page }) => {
  await page.addInitScript(() => { delete (Navigator.prototype as { bluetooth?: unknown }).bluetooth })
  const sentence = () => page.locator('#tank-cap .soft').evaluate(async el => {
    await document.fonts.ready
    const r = el.getClientRects()[0]!, c = el.parentElement!.getBoundingClientRect()
    return [Math.round(r.x - c.x), Math.round(r.y - c.y)]
  })
  await page.route(/\/_astro\/.*\.js/, r => r.abort())
  await page.goto('/cong-cu/den-chihiros/')
  await expect(page.locator('#ch-unsupported')).toBeVisible()
  await expect(page.locator('#ch-idle')).toBeHidden()
  await expect(page.locator('#ch-now'), 'the page\'s script has not run').toBeEmpty()
  const before = await sentence()
  await page.unroute(/\/_astro\/.*\.js/)
  // By day the light is on, at night off, which takes more words.
  for (const at of ['2026-12-18T15:00:00', '2026-12-18T07:00:00']) {
    await page.clock.setFixedTime(new Date(at))
    await page.reload()
    await expect(page.locator('#ch-now')).not.toBeEmpty()
    expect(await sentence(), `the caption's sentence at ${at.slice(11, 16)}, from where it was first shown`).toEqual(before)
  }
})

// On a desktop the page's script, painting the day's timeline, slid its two handles 343 and 572 px from the timeline's
// edge to their hours, and its line of hours, empty until then, pushed the fields down. A frame's layout shift is the
// area that moved times the farthest move in it, so a font swap's 27 px landing in that frame counted the whole block
// from the presets down at 0.42 of the screen (live, 20 December: 0.128 twice, over the budget of 0.1).
test('Chihiros page: its script, let in once the page is drawn, moves nothing on the first screen, in every language', async ({ page }) => {
  test.slow() // eight loads: four languages, by day and at night
  // By day the light is on, at night off, which takes more words in the caption the script writes.
  for (const at of ['2026-12-18T15:00:00', '2026-12-18T07:00:00']) for (const path of ['/cong-cu/den-chihiros/', '/id/alat/lampu-chihiros/', '/th/tools/chihiros-light/', '/ms/alat/lampu-chihiros/']) {
    await page.clock.setFixedTime(new Date(at))
    let letIn!: () => void
    const held = new Promise<void>(r => (letIn = r))
    await page.route(/\/_astro\/.*\.js/, async r => { await held; await r.continue() })
    await page.goto(path, { waitUntil: 'commit' })
    await page.evaluate(async () => {
      // Drawn: the first paint, through an observer (page.clock stands in for performance's own list, empty then).
      await new Promise<void>(r => new PerformanceObserver(l => { if (l.getEntriesByName('first-contentful-paint').length) r() }).observe({ type: 'paint', buffered: true }))
      await document.fonts.ready
      await new Promise(r => setTimeout(() => requestAnimationFrame(() => requestAnimationFrame(r)), 500))
      const w = window as unknown as { shift: number }
      w.shift = 0
      new PerformanceObserver(list => { for (const e of list.getEntries() as unknown as { value: number; hadRecentInput: boolean }[]) if (!e.hadRecentInput) w.shift += e.value }).observe({ type: 'layout-shift' })
    })
    const hours = await page.locator('#ch-hours').textContent()
    letIn()
    await expect(page.locator('#ch-now'), `${path} at ${at.slice(11, 16)}: the page's script has run`).not.toBeEmpty()
    await expect(page.locator('#tl-on')).toBeVisible()
    await page.evaluate(() => new Promise(r => setTimeout(() => requestAnimationFrame(() => requestAnimationFrame(r)), 300)))
    await expect(page.locator('#ch-hours'), `${path} at ${at.slice(11, 16)}: the script writes the line of hours the page came with`).toHaveText(hours!)
    expect(await page.evaluate(() => (window as unknown as { shift: number }).shift), `${path} at ${at.slice(11, 16)}: layout shift once the script has run`).toBe(0)
    await page.unroute(/\/_astro\/.*\.js/)
  }
})

test('tank volume: the ready-made tank table fits a small phone in every language, glass column included', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'only a phone is narrow enough')
  await page.setViewportSize({ width: 360, height: 800 })
  for (const path of ['/cong-cu/the-tich-be/', '/id/alat/volume-akuarium/', '/th/tools/tank-volume/', '/ms/alat/isi-padu-tangki/']) {
    await page.goto(path)
    const table = await page.locator('.scroll').first().evaluate(el => ({ fits: el.scrollWidth <= el.clientWidth, hint: getComputedStyle(el).backgroundImage }))
    expect(table.fits, `${path}: the table is wider than a 360 px phone`).toBe(true)
    expect(table.hint, `${path}: should it ever grow wider, a shadow at the edge says there is more to see`).toContain('gradient')
  }
})

test('wide tables on a phone show that they scroll sideways', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'only a phone is narrow enough')
  // A comparison table in a guide's text. The guide comes from the site's own pages: the fixture's guides and
  // aquatome.com's are different ones (a fixed fixture path timed out on aquatome.com, #193). The first guide whose
  // table is wider than a phone (the fixture has one); aquatome.com's tables may all fit, then the first guide's table.
  // Either way it must scroll inside itself, with the shadow hint, and stay within the screen.
  type Table = { path: string, wide: boolean, overflow: string, hint: string, right: number }
  let found: Table | undefined
  let tried = 0
  for (const path of sourcePages().filter(p => /^\/huong-dan\/[^/]+\/$/.test(p))) {
    if (tried >= 15) break
    if (!/<table/.test(await (await page.request.get(path)).text())) continue
    tried++
    await page.goto(path)
    const tables = await page.locator('.prose table').evaluateAll(els => els.map(el => ({
      wide: el.scrollWidth > el.clientWidth,
      overflow: getComputedStyle(el).overflowX,
      hint: getComputedStyle(el).backgroundImage,
      right: el.getBoundingClientRect().right,
    })))
    const table = tables.find(t => t.wide) ?? (found ? undefined : tables[0])
    if (table) found = { path, ...table }
    if (found?.wide) break
  }
  expect(found, 'a guide with a table in its text').toBeTruthy()
  const { path, overflow, hint, right } = found!
  expect(overflow, `${path}: the table scrolls inside itself`).toBe('auto')
  expect(hint, `${path}: a shadow at the edge that has more to see`).toContain('gradient')
  expect(right, `${path}: the table stays within the screen`).toBeLessThanOrEqual(page.viewportSize()!.width)
})
