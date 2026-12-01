import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import type { Page } from '@playwright/test'
import { lastDays } from '../worker/admin/chart'
import { contentPage } from '../worker/admin/content-page'
import { summariseFishId } from '../worker/admin/fishid'
import { accountsPage, affiliatePage, fishIdPage, NEED_TITLE_MAX, photosPage, readersPage } from '../worker/admin/pages'
import { scoreboardPage, summariseScoreboard, weeksTo } from '../worker/admin/scoreboard'
import { viewerZone } from '../worker/admin/time'
import { todayJson, todayPage } from '../worker/admin/today'
import { AFF, CLICKS, CONTENT, FISH, LOW_CONTENT, READERS, SCOREBOARD, SPENDING, STATS, TODAY } from '../worker/test/owner-sample'
import { expect, test } from './fixtures'
import { LIVE } from './pages'

// The owner's dashboard pages, drawn by the Worker's own functions from sample counts (no sign-in: the page is served
// in place of /_ab/ here). On the live site the dashboard opens only to the owner, so these run locally.
const NOW = new Date('2026-11-04T09:00:00Z')
const days = lastDays(NOW, 30, 'Asia/Ho_Chi_Minh')
const ACCOUNTS = { days, users: 40, newUsers: days.map((_, i) => (i === 28 ? 3 : i % 4 === 0 ? 1 : 0)), synced: 9, openSessions: 12, credentials: [{ kind: 'google', n: 30 }], comments: [{ status: 'approved', n: 20 }], newComments: days.map((_, i) => i % 3) }
const PHOTO = { id: 'p', entity_ref: 'species:x', name: 'A', thumb: '/favicon.png', created_at: '2026-11-04T08:34:00.000Z' }

/** Serves `path` as the Worker draws it, in the zone the request's cookie names (as the dashboard does). */
async function serve(page: Page, path: string, html: (tz: string) => string) {
  await page.route(url => url.pathname === path, async route => {
    const tz = viewerZone(new Request(route.request().url(), { headers: await route.request().allHeaders() }))
    await route.fulfill({ contentType: 'text/html; charset=utf-8', body: html(tz) })
  })
}

/** A scoreboard over the weeks after the readers' count began, drawn from sample rows as the Worker draws it. */
const SCORE_NOW = new Date('2026-11-18T05:00:00Z')
const scoreboard = () => summariseScoreboard({
  now: SCORE_NOW, owners: [], clicks: { days: [], clicks: [] }, app: { sessions: [], actions: [], crashes: [] }, content: { failed: 'x' }, snapshots: [], checks: [],
  community: { tanks: [], comments: [], photos: [] },
  beacon: weeksTo(SCORE_NOW).slice(-3).flatMap((monday, w) => Array.from({ length: 3 * (w + 1) }, (_, i) => [
    { sid: `s${w}-${i}`, t: 'view', p: '/ca/ca-betta/', ref: 'www.google.com', cc: 'VN', first: `${monday} 03:00:00`, v: 1, n: 1 },
    { sid: `s${w}-${i}`, t: 'time', p: '/ca/ca-betta/', ref: '', cc: 'VN', first: `${monday} 03:00:30`, v: 30, n: 1 },
  ]).flat()),
})

test('the scoreboard reads a week off its chart, and fits a 320 px screen', async ({ page, errors, isMobile }) => {
  test.skip(LIVE, 'the live dashboard opens only to the owner')
  await serve(page, '/_ab/thanh-cong/', tz => scoreboardPage(scoreboard(), tz))
  await page.goto('/_ab/thanh-cong/')
  await expect(page.getByRole('heading', { level: 1, name: 'Scoreboard' })).toBeVisible()
  await expect(page.locator('.day-pick .readout')).toHaveCount(2)
  const chart = page.locator('figure[aria-labelledby="w-star-t"]')
  await expect(chart.locator('.readout')).toHaveCSS('display', 'flex')
  await expect(chart.locator('.readout')).toHaveCSS('margin-top', '4px')
  await expect(chart.locator('.readout .when')).toHaveText('Week of 16 Nov · so far')
  await expect(chart.locator('.readout b')).toHaveText('9')
  await expect(chart.locator('.cols .on > i').first()).toBeVisible()
  const column = chart.locator('.cols li').nth(10)
  if (isMobile) await column.tap()
  else await column.hover()
  await expect(chart.locator('.readout .when')).toHaveText('Week of 9 Nov')
  await expect(chart.locator('.readout b')).toHaveText('6')
  // A week before the count began says so instead of a zero.
  await expect(chart.locator('.cols li').first()).toHaveClass(/\bmiss\b/)
  for (const width of [320, 412, 800, 1280]) {
    await page.setViewportSize({ width, height: 800 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${width} px`).toBeLessThanOrEqual(0)
  }
  expect(errors).toEqual([])
})

test('a tap on any small column on the scoreboard shows its day and value and stays on the page', async ({ page, errors, isMobile }) => {
  test.skip(LIVE, 'the live dashboard opens only to the owner')
  // The owner (2026-11-07): a tap on a bar gave no number. The overview's columns sat inside their row's link, and
  // neither page's small columns said their values. The overview has no tappable columns since 19 Nov: its cards'
  // seven days have no readout, and the whole card opens its page (Design's board2).
  await serve(page, '/_ab/thanh-cong/', tz => scoreboardPage(scoreboard(), tz))
  for (const [path, least] of [['/_ab/thanh-cong/', 4]] as const) {
    await page.goto(path)
    const sparks = await page.locator('[data-spark]').all()
    expect(sparks.length, path).toBeGreaterThanOrEqual(least)
    for (const s of sparks) {
      const days = (await s.getAttribute('data-d'))!.split('|')
      const values = (await s.getAttribute('data-v'))!.split('|')
      // The day (or week) before the last one counted: a week's days still to come have no value.
      const i = values.findLastIndex(v => v !== '—') - 1
      await s.scrollIntoViewIfNeeded()
      const box = (await s.locator('svg').boundingBox())!
      const [x, y] = [box.x + (box.width * (i + 0.5)) / days.length, box.y + box.height / 2]
      if (isMobile) await page.touchscreen.tap(x, y)
      else await page.mouse.move(x, y)
      await expect(s.locator('.so')).toBeVisible()
      await expect(s.locator('.so')).toHaveText(`${days[i]}: ${values[i]}`)
      expect(new URL(page.url()).pathname).toBe(path)
    }
  }
  expect(errors).toEqual([])
})

test('what needs you: each title on one line on a 390 px phone, on any font; a name too long is cut, whole in the line under it', async ({ page, errors }) => {
  test.skip(LIVE, 'the live dashboard opens only to the owner')
  // The Design Lead (2026-11-08): a need's title is the thing, on one line at regular size; its detail goes under it.
  // A title can carry a source's name, and systems set the same face differently: GitHub's Linux runner set the titles
  // about 3% wider than a Mac and wrapped "2Hr Aquarist needs a browser check" (2026-11-09). So a title never wraps: a
  // name too long is cut ("…") and the line under it names it whole; our own wording fits whole with room to spare.
  const failed = { failed: 'down' }
  const content = TODAY.content as typeof STATS
  // A source's name as wide as a title allows (NEED_TITLE_MAX): too wide for a phone on any font.
  const wide = { ...TODAY, content: { ...content, engine: { ...content.engine!, sources: content.engine!.sources.map(x => ({ ...x, name: 'W'.repeat(14) })) } } }
  const late = { ...TODAY, waiting: { comments: 2, photos: 1, oldest: '2026-11-02T20:00:00.000Z' } }
  const two = { ...TODAY, content: { ...content, engine: { ...content.engine!, needsHuman: [...content.engine!.needsHuman, { source: 'x', since: '2026-11-03T22:00:00.000Z' }] } } }
  const all = [TODAY, SPENDING, wide, late, two, { ...TODAY, keys: failed }, { ...TODAY, keys: undefined },
    { ...TODAY, beacon: failed, held: failed, waitingPhotos: failed, kept: failed, crashes: failed, lastReport: failed, changes: failed, fish: failed, readers: failed, clicks: failed, photos: failed, waiting: failed, wanted: failed, accounts: failed, hidden: failed, content: failed, snapshots: failed }]
  expect(todayJson(wide).needs.find(x => x.kind === 'engine')!.text).toHaveLength(NEED_TITLE_MAX)
  await page.setViewportSize({ width: 390, height: 844 })
  for (const [i, t] of all.entries()) {
    await serve(page, `/_ab/${i}/`, () => todayPage(t))
    await page.goto(`/_ab/${i}/`)
    await page.evaluate(() => document.fonts.ready)
    const needs = todayJson(t).needs
    const rows = page.locator('section.needs .nrows > li')
    await expect(rows).toHaveCount(needs.length)
    if (needs.length > 3) await page.locator('section.needs details.more > summary').click()
    // The web shows faults first, then what waits (a source behind a browser check among them; the Design Lead, 20 Nov),
    // so a row is matched to its need by its title, not by where the data has it.
    const left = [...needs]
    for (const row of await rows.all()) {
      const title = (await row.locator('b').textContent()) ?? ''
      const at = left.findIndex(n => n.text === title)
      expect(at, title).toBeGreaterThanOrEqual(0)
      const x = left.splice(at, 1)[0]!
      const m = await row.locator('b').evaluate(b => {
        const cs = getComputedStyle(b)
        const r = document.createRange()
        r.selectNodeContents(b)
        return {
          height: b.getBoundingClientRect().height, line: parseFloat(cs.lineHeight) || 1.5 * parseFloat(cs.fontSize),
          // The text's own width, cut or not, and the line's.
          text: r.getBoundingClientRect().width, room: b.clientWidth, ellipsis: cs.textOverflow === 'ellipsis' && cs.overflowX === 'hidden',
          // Measured in the dashboard's face at the title's weight, not a system font standing in while it loads.
          face: [...document.fonts].some(f => f.family.replace(/["']/g, '') === 'Be Vietnam Pro' && f.weight === cs.fontWeight && f.status === 'loaded'),
        }
      })
      expect(m.face, x.text).toBe(true)
      expect(m.height, x.text).toBeLessThan(1.5 * m.line)
      const name = x.kind === 'engine' ? /^(.+) needs a browser check$/.exec(x.text)?.[1] : undefined
      if (name) {
        // A source's name: whole in the line under the title, cut in the title or not.
        await expect(row.locator('.sub')).toContainText(name)
        if (t === wide) expect([m.text > m.room, m.ellipsis], x.text).toEqual([true, true])
      } else {
        // Our own wording: whole, with a twentieth of the line to spare.
        expect(m.text, x.text).toBeLessThanOrEqual(0.95 * m.room)
      }
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
  }
  expect(errors).toEqual([])
})

test('the first screen: the app\'s five cards, two columns on a desktop and one on a phone; each card opens its page, and what needs you shows three then the rest', async ({ page, errors }) => {
  test.skip(LIVE, 'the live dashboard opens only to the owner')
  // Design's answers (18 Nov): the app's cards (board2) in the web's frame; two columns on a desktop, Needs you and New
  // pages on the left, Readers, Shipped and the cost on the right; one column on a phone in the board's order.
  await serve(page, '/_ab/', () => todayPage(TODAY))
  await serve(page, '/_ab/doc-gia/', () => '<main><h1>Readers</h1></main>')
  const needs = todayJson(TODAY).needs
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/_ab/')
    const box = async (id: string) => (await page.locator(`section.card[aria-labelledby="${id}"]`).boundingBox())!
    const [n, c, r, s, k] = await Promise.all(['needs', 'content', 'readers', 'shipped', 'cost'].map(box))
    // Readers beside Shipped at both widths, as the board has them; the cost under them.
    expect(Math.abs(r!.y - s!.y), `${width} px`).toBeLessThan(1)
    expect(r!.x + r!.width, `${width} px`).toBeLessThanOrEqual(s!.x)
    expect(k!.y, `${width} px`).toBeGreaterThan(r!.y + r!.height - 1)
    if (width === 1280) {
      // Two columns: Needs you over New pages on the left, Readers and Shipped at the top of the right.
      expect(c!.y).toBeGreaterThan(n!.y + n!.height - 1)
      expect(r!.x).toBeGreaterThan(n!.x + n!.width)
      expect(Math.abs(r!.y - n!.y)).toBeLessThan(1)
    } else {
      // One column, in the board's order.
      for (const [a, b] of [[n, c], [c, r], [s, k]] as const) expect(b!.y).toBeGreaterThan(a!.y + a!.height - 1)
    }
    // Three needs, then "2 more", which opens the rest in the same card; each row its own link.
    const rows = page.locator('section.needs .nrows > li')
    await expect(rows.filter({ visible: true })).toHaveCount(3)
    await page.locator('section.needs details.more > summary').click()
    await expect(rows.filter({ visible: true })).toHaveCount(needs.length)
    for (const [i, row] of (await rows.all()).entries()) await expect(row.locator('a'), `${width} px, ${needs[i]!.text}`).toHaveAttribute('href', /^\/_ab\//)
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${width} px`).toBeLessThanOrEqual(0)
    // A card is one link (its heading's link covers it): a tap where its figure is opens its page.
    const fig = (await page.locator('section.card[aria-labelledby="readers"] .fig').boundingBox())!
    await page.mouse.click(fig.x + fig.width / 2, fig.y + fig.height / 2)
    await expect(page).toHaveURL(/\/_ab\/doc-gia\/$/)
  }
  for (const width of [320, 412, 800]) {
    await page.setViewportSize({ width, height: 800 })
    await page.goto('/_ab/')
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${width} px`).toBeLessThanOrEqual(0)
  }
  expect(errors).toEqual([])
})

test('the Fish ID chart shows the current day and reads every column at phone and desktop widths', async ({ page, errors, isMobile }) => {
  test.skip(LIVE, 'the live dashboard opens only to the owner')
  await serve(page, '/_ab/nhan-dien-ca/', tz => fishIdPage({ ...FISH, tz }))
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/_ab/nhan-dien-ca/')
    const card = page.locator('.fish-lead')
    const chart = card.locator('figure.bare')
    await expect(chart).toHaveCount(1)
    await expect(chart.locator('.yax span')).toHaveCount(0)
    await expect(chart.locator('.legend span')).toHaveCount(3)
    await expect(chart.locator('.readout b')).toHaveText(['17', '0', '0'])
    await expect(chart.locator('.cols li.today.on i.cap')).toBeVisible()
    const bars = chart.locator('.cols li')
    const n = await bars.count()
    await expect(chart.locator('.xax span')).toHaveCount(n)
    await chart.scrollIntoViewIfNeeded()
    for (const i of [0, Math.floor(n / 2), n - 1]) {
      const bar = bars.nth(i)
      if (isMobile) await bar.tap()
      else await bar.hover()
      await expect(bar).toHaveClass(/\bon\b/)
      await expect(chart.locator('.readout .when')).toHaveText((await bar.getAttribute('data-d'))!)
      await expect(chart.locator('.readout b')).toHaveText((await bar.getAttribute('data-v'))!.split('|'))
      const readout = (await chart.locator('.readout').boundingBox())!
      const cardBox = (await card.boundingBox())!
      expect(readout.x, `${width} px, bar ${i}`).toBeGreaterThanOrEqual(cardBox.x - 0.5)
      expect(readout.x + readout.width, `${width} px, bar ${i}`).toBeLessThanOrEqual(cardBox.x + cardBox.width + 0.5)
    }
  }
  expect(errors).toEqual([])
})

test('Fish ID\'s periods: a menu button on a 390 px phone, a segmented control from a tablet\'s width up', async ({ page, errors, isMobile }) => {
  test.skip(LIVE, 'the live dashboard opens only to the owner')
  await serve(page, '/_ab/nhan-dien-ca/', tz => fishIdPage({ ...FISH, tz }))
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/_ab/nhan-dien-ca/')
  const nav = page.locator('nav.periods')
  const segment = nav.locator('.seg a')
  const n = await segment.count()
  expect(n).toBeGreaterThanOrEqual(2)
  const button = nav.locator('.pmenu summary')
  await expect(button).toBeVisible()
  await expect(button).toHaveText(await nav.locator('.seg a[aria-current="page"]').textContent() ?? '')
  await expect(segment.first()).toBeHidden()
  const items = nav.locator('.pmenu div a')
  await expect(items.first()).toBeHidden()
  if (isMobile) await button.tap()
  else await button.click()
  await expect(items).toHaveCount(n)
  for (const a of await items.all()) await expect(a).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
  for (const width of [600, 1280]) {
    await page.setViewportSize({ width, height: 900 })
    await expect(button, `${width} px`).toBeHidden()
    for (const a of await segment.all()) await expect(a, `${width} px`).toBeVisible()
  }
  expect(errors).toEqual([])
})

test('the content page\'s pages out of search: a page\'s notes open on a tap or a click, and the list fits a 320 px screen', async ({ page, errors, isMobile }) => {
  test.skip(LIVE, 'the live dashboard opens only to the owner')
  await serve(page, '/_ab/noi-dung/', tz => contentPage({ ...LOW_CONTENT, tz }))
  await page.goto('/_ab/noi-dung/')
  const low = page.locator('section.low')
  await expect(low.getByRole('heading', { level: 3, name: 'Out of search for a low score' })).toBeVisible()
  // The video guide's three notes: the first, cut to two lines, and how many there are; the rest once opened.
  const why = low.locator('tbody tr').nth(2).locator('td.why')
  const summary = why.locator('summary')
  const first = summary.locator('span')
  const line = await first.evaluate(e => parseFloat(getComputedStyle(e).lineHeight))
  expect((await first.boundingBox())!.height).toBeLessThanOrEqual(2 * line + 1)
  await expect(why.locator('ul li').first()).toBeHidden()
  if (isMobile) await summary.tap()
  else await summary.click()
  await expect(why.locator('ul li')).toHaveCount(2)
  await expect(why.locator('ul li').first()).toBeVisible()
  expect((await first.boundingBox())!.height).toBeGreaterThan(2 * line + 1)
  for (const width of [320, 412, 800, 1280]) {
    await page.setViewportSize({ width, height: 800 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${width} px`).toBeLessThanOrEqual(0)
  }
  expect(errors).toEqual([])
})

test.describe('in Vietnam', () => {
  test.use({ timezoneId: 'Asia/Ho_Chi_Minh' })

  test('growth and translation rows share one selected day and retain their totals', async ({ page, errors }) => {
    test.skip(LIVE, 'the live dashboard opens only to the owner')
    await serve(page, '/_ab/noi-dung/', tz => contentPage({ ...CONTENT, tz }))
    await page.goto('/_ab/noi-dung/')
    for (const id of ['n-added', 'n-langs']) {
      const plot = page.locator(`figure[aria-labelledby="${id}-t"] .lanes`)
      const totals = await plot.locator('.lane-totals b').allTextContents()
      expect(totals).toHaveLength(3)
      await expect(plot.locator('li.on')).toHaveClass(/\btoday\b/)
      await plot.focus()
      await page.keyboard.press('ArrowLeft')
      await expect(plot.locator('li.on')).not.toHaveClass(/\btoday\b/)
      await expect(plot.locator('li.on .lane')).toHaveCount(3)
      expect(await plot.locator('.lane-totals b').allTextContents()).toEqual(totals)
      await page.keyboard.press('Escape')
      await expect(plot.locator('li.on')).toHaveClass(/\btoday\b/)
    }
    expect(errors).toEqual([])
  })

  test('the video guide chart keeps the day picked by click or tap', async ({ page, isMobile }) => {
    test.skip(LIVE, 'the live dashboard opens only to the owner')
    await serve(page, '/_ab/noi-dung/', tz => contentPage({ ...CONTENT, tz }))
    await page.goto('/_ab/noi-dung/')
    const chart = page.locator('figure[aria-labelledby="n-videos-t"]')
    const when = chart.locator('.readout .when')
    await expect(when).toHaveText('Today 4 Nov · so far')
    const yesterday = chart.locator('.cols li').nth(28)
    if (isMobile) await yesterday.tap()
    else {
      await yesterday.click()
      await page.mouse.move(0, 0)
    }
    await expect(when).toHaveText('Yesterday 3 Nov')
    await expect(yesterday).toHaveClass(/\bon\b/)
    await chart.locator('[data-plot]').focus()
    await page.keyboard.press('Escape')
    await expect(when).toHaveText('Today 4 Nov · so far')
  })

  test('a chart previews on hover, keeps the day picked by tap, click or arrow key, and resets on Escape', async ({ page, errors, isMobile }) => {
    test.skip(LIVE, 'the live dashboard opens only to the owner')
    await serve(page, '/_ab/tai-khoan/', tz => accountsPage(ACCOUNTS, NOW, tz))
    await page.goto('/_ab/tai-khoan/')
    const chart = page.locator('figure[aria-labelledby="u-daily-t"]')
    const when = chart.locator('.readout .when')
    const values = chart.locator('.readout b')
    const today = 'Today 4 Nov · so far'
    await expect(when).toHaveText(today)
    await expect(values).toHaveText(['0', '3'])
    await expect(chart.locator('.cols li.today.on .zero-mark')).toBeVisible()
    const top = () => chart.locator('[data-plot]').evaluate(p => p.getBoundingClientRect().top + scrollY)
    await page.evaluate(() => document.fonts.ready)
    const before = await top()
    const yesterday = chart.locator('.cols li').nth(28)
    if (isMobile) await yesterday.tap()
    else await yesterday.hover()
    await expect(when).toHaveText('Yesterday 3 Nov')
    await expect(values).toHaveText(['3', '0'])
    await expect(yesterday).toHaveClass(/\bon\b/)
    expect(await top()).toBe(before)
    if (!isMobile) {
      await page.mouse.move(0, 0)
      await expect(when).toHaveText(today)
      await yesterday.click()
      await chart.locator('.cols li').nth(27).hover()
      await expect(when).toHaveText('Mon 2 Nov')
      await page.mouse.move(0, 0)
    }
    await expect(when).toHaveText('Yesterday 3 Nov')
    await chart.locator('[data-plot]').focus()
    await page.keyboard.press('ArrowLeft')
    await expect(when).toHaveText('Mon 2 Nov')
    await page.keyboard.press('Escape')
    await expect(when).toHaveText(today)
    const touch = (type: string, index: number) => chart.locator('.area').evaluate((a, { type, index }) => {
      const r = a.getBoundingClientRect()
      const n = a.querySelectorAll('.cols li').length
      a.dispatchEvent(new PointerEvent(type, {
        pointerType: 'touch', pointerId: 1, clientX: r.left + r.width * (index + 0.5) / n, clientY: r.top + 10, bubbles: true,
      }))
    }, { type, index })
    await touch('pointerdown', 28)
    await expect(when).toHaveText('Yesterday 3 Nov')
    await touch('pointermove', 27)
    await expect(when).toHaveText('Mon 2 Nov')
    // A drag that turns into a scroll restores the previous selection.
    await touch('pointercancel', 27)
    await expect(when).toHaveText(today)
    await touch('pointerdown', 27)
    await touch('pointermove', 28)
    await touch('pointerup', 28)
    await expect(when).toHaveText('Yesterday 3 Nov')
    await touch('pointerdown', 26)
    await touch('pointercancel', 26)
    await expect(when).toHaveText('Yesterday 3 Nov')
    expect(errors).toEqual([])
  })
})

test.describe('on a phone set to Berlin', () => {
  test.use({ timezoneId: 'Europe/Berlin' })

  test('times follow the device\'s zone: the page keeps it in a cookie and loads once more in it', async ({ page, context, errors }) => {
    test.skip(LIVE, 'the live dashboard opens only to the owner')
    await serve(page, '/_ab/anh-ban-doc/', tz => photosPage([PHOTO], [], NOW, tz))
    await page.goto('/_ab/anh-ban-doc/')
    // 08:34 UTC: 15:34 in Vietnam, where the first answer was drawn; 09:34 in Berlin.
    await expect(page.locator('td time')).toHaveText(/^Wed 4 Nov(?: 2026)?, 9:34$/)
    await expect(page.locator('html')).toHaveAttribute('data-tz', 'Europe/Berlin')
    expect((await context.cookies()).find(c => c.name === 'aq_tz')?.value).toBe('Europe%2FBerlin')
    expect(errors).toEqual([])
  })
})

test('the dashboard detail screens supply parity captures from the checked fixture', async ({ page, isMobile }) => {
  const directory = process.env.DASHBOARD_SHOTS
  test.skip(LIVE || !directory, 'captures run only when the dashboard changes in CI')
  test.setTimeout(90_000)
  await mkdir(directory!, { recursive: true })
  const width = isMobile ? 390 : 1280
  await page.setViewportSize({ width, height: isMobile ? 844 : 900 })
  const screens = [
    ['readers', '/_ab/doc-gia/', (tz: string) => readersPage(NOW, READERS, tz)],
    ['scoreboard', '/_ab/thanh-cong/', (tz: string) => scoreboardPage(SCOREBOARD, tz)],
    ['content', '/_ab/noi-dung/', (tz: string) => contentPage({ ...CONTENT, tz })],
    ['fish-id', '/_ab/nhan-dien-ca/', (tz: string) => fishIdPage({ ...FISH, tz })],
    ['fish-id-empty', '/_ab/nhan-dien-ca/empty/', (tz: string) => fishIdPage({ ...FISH, tz, stats: summariseFishId([], [], [], NOW, tz) })],
    ['affiliate', '/_ab/affiliate/', (tz: string) => affiliatePage(CLICKS, AFF, NOW, tz)],
    ['accounts', '/_ab/tai-khoan/', (tz: string) => accountsPage(ACCOUNTS, NOW, tz)],
  ] as const
  for (const [name, path, html] of screens) await serve(page, path, html)
  for (const look of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: look })
    for (const [name, path] of screens) {
      await page.goto(path)
      await page.evaluate(() => document.fonts.ready)
      if (name === 'scoreboard') {
        await expect(page.locator('#w-star-t + .readout b')).toHaveText('12')
        await expect(page.locator('#w-readers-t + .readout b')).toHaveText(['21', '33'])
        await expect(page.locator('figure.day-pick .today.on i.cap').filter({ visible: true })).toHaveCount(2)
      }
      if (name === 'fish-id-empty') {
        const chart = page.locator('figure[aria-labelledby="f-calls-t"]')
        await expect(chart.locator('.empty')).toHaveText('No calls in this period yet.')
        await expect(chart.locator('.readout b')).toHaveText(['0', '0', '0'])
      }
      if (name === 'affiliate') {
        await expect(page.locator('section[aria-labelledby="product-links"] tbody td')).toHaveText(['40', '2'])
      }
      await page.screenshot({ path: join(directory!, `${name}-${width}-${look}.png`), fullPage: true, scale: 'css' })
      if (look === 'light' && (name === 'fish-id' || name === 'content')) {
        const id = name === 'fish-id' ? 'f-calls' : 'n-added'
        const chart = page.locator(`figure[aria-labelledby="${id}-t"]`)
        const columns = chart.locator('.cols li')
        const day = columns.nth(name === 'fish-id' ? 0 : (await columns.count()) - 2)
        if (isMobile) await day.tap()
        else {
          await day.hover()
          await page.screenshot({ path: join(directory!, `${name}-hover.png`), fullPage: true, scale: 'css' })
          await day.click()
          await page.mouse.move(0, 0)
        }
        await expect(day).toHaveClass(/\bon\b/)
        await expect(chart.locator('.readout .when')).toHaveText((await day.getAttribute('data-d'))!)
        await expect(chart.locator('.readout b')).toHaveText((await day.getAttribute('data-v'))!.split('|'))
        await page.screenshot({ path: join(directory!, `${name}-selected-${width}.png`), fullPage: true, scale: 'css' })
      }
    }
  }
})
