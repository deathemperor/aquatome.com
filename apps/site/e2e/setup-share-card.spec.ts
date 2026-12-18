import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { Page } from '@playwright/test'
import { expect, test } from './fixtures'
import { LIVE } from './pages'

const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

function assertPng1080(buf: Buffer, label: string) {
  expect(buf.length, `${label}: non-empty PNG`).toBeGreaterThan(15_000)
  expect(buf.subarray(0, 8).equals(PNG_SIG), `${label}: PNG signature`).toBe(true)
  expect(buf.subarray(12, 16).toString('ascii'), `${label}: IHDR chunk`).toBe('IHDR')
  expect(buf.readUInt32BE(16), `${label}: width`).toBe(1080)
  expect(buf.readUInt32BE(20), `${label}: height`).toBe(1080)
}

async function clickAndDownloadPng(page: Page): Promise<{ filename: string; bytes: Buffer }> {
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('.copy-link [data-share-image]').click(),
  ])
  const p = await download.path()
  expect(p, 'downloaded PNG temp path').toBeTruthy()
  return { filename: download.suggestedFilename(), bytes: await readFile(p!) }
}

const VOL_PATHS = {
  vi: '/cong-cu/the-tich-be/',
  id: '/id/alat/volume-akuarium/',
  th: '/th/tools/tank-volume/',
  ms: '/ms/alat/isi-padu-tangki/',
} as const

const TM_PATHS = {
  vi: '/cong-cu/nuoi-chung/',
  id: '/id/alat/kecocokan-ikan/',
  th: '/th/tools/tank-mates/',
  ms: '/ms/alat/rakan-setangki/',
} as const

async function captureBand(page: Page, fromSel: string, toSel: string, outPath: string, width: number) {
  const rect = await page.evaluate(([a, b]) => {
    const elA = document.querySelector(a)
    const elB = document.querySelector(b)
    if (!elA || !elB) return null
    const ra = elA.getBoundingClientRect()
    const rb = elB.getBoundingClientRect()
    const top = Math.max(0, Math.floor(ra.top + window.scrollY) - 16)
    const bottom = Math.min(document.documentElement.scrollHeight, Math.ceil(rb.bottom + window.scrollY) + 20)
    return { y: top, height: Math.max(120, Math.min(900, bottom - top)) }
  }, [fromSel, toSel] as const)
  if (!rect) return
  await page.screenshot({
    path: outPath,
    fullPage: true,
    scale: 'css',
    clip: { x: 0, y: rect.y, width, height: rect.height },
  })
}

test('tank-mates share picture: lazy-loaded on click, downloads 1080x1080 PNG, clears status on input', async ({ page, errors }) => {
  const scripts: string[] = []
  page.on('request', req => { if (req.resourceType() === 'script') scripts.push(req.url()) })

  await page.goto('/cong-cu/nuoi-chung/')
  await expect(page.locator('.copy-link')).toBeHidden()
  expect(scripts.some(u => u.includes('setup-share-card'))).toBe(false)

  const pair = await page.locator('#tm-form').evaluate(async el => {
    const all = await (await fetch((el as HTMLElement).dataset.src!)).json() as { slug: string; scientificName: string }[]
    return [
      all.find(i => i.scientificName === 'Paracheirodon innesi')!,
      all.find(i => i.scientificName === 'Paracheirodon axelrodi')!,
    ]
  })
  await page.goto(`/cong-cu/nuoi-chung/?ca=${pair[0]!.slug}:10,${pair[1]!.slug}:8&l=60&w=30&h=36&flow=600`)
  await expect(page.locator('#tm-chosen li')).toHaveCount(2)
  const btn = page.locator('.copy-link [data-share-image]')
  await expect(btn).toBeVisible()
  const box = (await btn.boundingBox())!
  expect(box.height).toBeGreaterThanOrEqual(44)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
  expect(scripts.some(u => u.includes('setup-share-card'))).toBe(false)
  const scriptsBefore = scripts.length

  const { filename, bytes } = await clickAndDownloadPng(page)
  expect(scripts.length).toBeGreaterThan(scriptsBefore)
  expect(filename).toBe('aquatome-nuoi-chung-60x30x36.png')
  assertPng1080(bytes, filename)
  await expect(page.locator('.copy-link [role=status]')).toHaveText('Đã lưu ảnh')

  await page.locator('#vol-form input[name=l]').fill('80')
  await expect(page.locator('.copy-link [role=status]')).toHaveText('')
  expect(errors).toEqual([])
})

test('tank-size share picture: lazy-loaded on click, box and non-box shapes, hidden when invalid, absent on du-toan-be', async ({ page, errors }, info) => {
  await page.goto('/cong-cu/du-toan-be/')
  await expect(page.locator('.copy-link [data-copy-link]')).toBeVisible()
  await expect(page.locator('.copy-link [data-share-image]')).toHaveCount(0)

  if (info.project.name === 'phone') {
    await page.setViewportSize({ width: 360, height: 800 })
    for (const path of Object.values(VOL_PATHS)) {
      await page.goto(path)
      const copyBtn = page.locator('.copy-link [data-copy-link]')
      const imgBtn = page.locator('.copy-link [data-share-image]')
      await expect(copyBtn, path).toBeVisible()
      await expect(imgBtn, path).toBeVisible()
      expect((await copyBtn.boundingBox())!.height, `${path} copy height`).toBeGreaterThanOrEqual(44)
      expect((await imgBtn.boundingBox())!.height, `${path} image height`).toBeGreaterThanOrEqual(44)
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), `${path} no overflow`).toBe(true)
    }
  }

  const scripts: string[] = []
  page.on('request', req => { if (req.resourceType() === 'script') scripts.push(req.url()) })
  await page.goto('/cong-cu/the-tich-be/')
  await expect(page.locator('.copy-link [data-share-image]')).toBeVisible()
  expect(scripts.some(u => u.includes('setup-share-card'))).toBe(false)
  const scriptsBefore = scripts.length

  const boxPng = await clickAndDownloadPng(page)
  expect(scripts.length).toBeGreaterThan(scriptsBefore)
  expect(boxPng.filename).toBe('aquatome-the-tich-chu-nhat.png')
  assertPng1080(boxPng.bytes, boxPng.filename)
  await expect(page.locator('.copy-link [role=status]')).toHaveText('Đã lưu ảnh')

  await page.locator('label.shape:has(input[value="luc-giac-lung"])').click()
  await page.locator('#vf-fields input[name=l]').fill('80')
  await page.locator('#vf-fields input[name=w]').fill('40')
  await page.locator('#vf-fields input[name=h]').fill('45')
  await page.locator('#vf-fields input[name=f]').fill('50')
  await page.locator('#vf-fields input[name=e]').fill('22')
  const hexPng = await clickAndDownloadPng(page)
  expect(hexPng.filename).toBe('aquatome-the-tich-luc-giac-lung.png')
  assertPng1080(hexPng.bytes, hexPng.filename)

  await page.locator('#vf-fields input[name=l]').fill('')
  await expect(page.locator('.copy-link')).toBeHidden()
  expect(errors).toEqual([])
})

test('share picture Web Share API: uses files+url when supported, ignores AbortError, falls back on error, resets error styling', async ({ page, errors }) => {
  await page.addInitScript(() => {
    const win = window as unknown as {
      __shareMode: 'ok' | 'abort' | 'fail'
      __shared: { name: string; type: string; size: number; hasUrl: boolean }[]
    }
    win.__shareMode = 'ok'
    win.__shared = []
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async () => {} },
    })
    Object.defineProperty(navigator, 'canShare', {
      configurable: true,
      value: (data: { files?: File[] }) => Array.isArray(data?.files) && data.files.length === 1,
    })
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: async (data: { files?: File[]; url?: string }) => {
        if (win.__shareMode === 'abort') throw new DOMException('cancelled', 'AbortError')
        if (win.__shareMode === 'fail') throw new DOMException('blocked', 'NotAllowedError')
        const f = data.files![0]!
        win.__shared.push({ name: f.name, type: f.type, size: f.size, hasUrl: typeof data.url === 'string' && data.url.length > 0 })
      },
    })
  })

  await page.goto('/cong-cu/the-tich-be/')
  await page.locator('.copy-link [data-share-image]').click()
  await expect.poll(() => page.evaluate(() => (window as unknown as { __shared: unknown[] }).__shared.length)).toBe(1)
  const shared = await page.evaluate(() => (window as unknown as { __shared: { name: string; type: string; size: number; hasUrl: boolean }[] }).__shared[0]!)
  expect(shared.name).toBe('aquatome-the-tich-chu-nhat.png')
  expect(shared.type).toBe('image/png')
  expect(shared.size).toBeGreaterThan(15_000)
  expect(shared.hasUrl).toBe(true)

  // AbortError is silent (no error message, no download).
  await page.evaluate(() => { (window as unknown as { __shareMode: string }).__shareMode = 'abort' })
  await page.locator('.copy-link [data-share-image]').click()
  await expect(page.locator('.copy-link [data-share-image]')).toBeEnabled()
  await expect(page.locator('.copy-link [role=status]')).toHaveText('')
  await expect(page.locator('.copy-link [role=status]')).not.toHaveClass(/\berror\b/)

  // Non-AbortError falls back to direct download.
  await page.evaluate(() => { (window as unknown as { __shareMode: string }).__shareMode = 'fail' })
  const dl = await clickAndDownloadPng(page)
  assertPng1080(dl.bytes, dl.filename)
  await expect(page.locator('.copy-link [role=status]')).toHaveText('Đã lưu ảnh')

  // Canvas failure announces error in --c-cardinal, and subsequent Copy link clears `.error`.
  await page.evaluate(() => {
    HTMLCanvasElement.prototype.toBlob = function (cb) { cb(null) }
  })
  await page.locator('.copy-link [data-share-image]').click()
  const status = page.locator('.copy-link [role=status]')
  await expect(status).toHaveText('Không tạo được ảnh.')
  await expect(status).toHaveClass(/\berror\b/)
  await page.locator('.copy-link [data-copy-link]').click()
  await expect(status).toHaveText('Đã chép')
  await expect(status).not.toHaveClass(/\berror\b/)
  expect(errors).toEqual([])
})

const LOCALIZED_FIXTURE_NAMES: Record<'id' | 'th' | 'ms', Record<string, string>> = {
  id: {
    'Paracheirodon innesi': 'Neon Tetra',
    'Paracheirodon axelrodi': 'Kardinal Tetra',
    'Boraras brigittae': 'Chili Rasbora',
    'Danio margaritatus': 'Galaxy Rasbora',
    'Symphysodon aequifasciatus': 'Ikan Diskus',
    'Apistogramma cacatuoides': 'Apistogramma Kakaktua',
  },
  th: {
    'Paracheirodon innesi': 'ปลานีออน',
    'Paracheirodon axelrodi': 'ปลาคาร์ดินัลเตตร้า',
    'Boraras brigittae': 'ปลาซิวหนูแดง',
    'Danio margaritatus': 'ปลาซิวกาแล็กซี่',
    'Symphysodon aequifasciatus': 'ปลาปอมปาดัวร์',
    'Apistogramma cacatuoides': 'ปลาหมอแคระคาคาทอย',
  },
  ms: {
    'Paracheirodon innesi': 'Tetra Neon',
    'Paracheirodon axelrodi': 'Tetra Kardinal',
    'Boraras brigittae': 'Rasbora Cili',
    'Danio margaritatus': 'Rasbora Galaksi',
    'Symphysodon aequifasciatus': 'Ikan Diskus',
    'Apistogramma cacatuoides': 'Apistogramma Kakaktua',
  },
}

test('share picture parity captures from the checked fixture', async ({ page, isMobile }) => {
  const directory = process.env.SHARE_CARD_SHOTS
  test.skip(LIVE || !directory, 'captures run only when the share picture changes in CI')
  test.setTimeout(180_000)
  await mkdir(directory!, { recursive: true })

  const form = isMobile ? 'phone' : 'desktop'
  const viewW = isMobile ? 390 : 1280
  await page.setViewportSize({ width: viewW, height: isMobile ? 844 : 900 })

  // Read the fixture's species list once from /data/vi/tank-mates.json (fixture-content has all 9 species in vi, 1 in ms,
  // and 0 in id/th). For non-vi parity captures we serve the exact same fixture records with localized species names.
  await page.goto(VOL_PATHS.vi)
  const viFixture = await page.evaluate(async () =>
    (await (await fetch('/data/vi/tank-mates.json')).json()) as (Record<string, unknown> & { slug: string; name: string; scientificName: string })[],
  )
  const bySci = (sci: string) => viFixture.find(i => i.scientificName === sci)!.slug
  const fixtureFor = (lang: 'vi' | 'id' | 'th' | 'ms', enrichCompat = false) =>
    viFixture.map(item => {
      const next: Record<string, unknown> = { ...item }
      if (lang !== 'vi') {
        const local = LOCALIZED_FIXTURE_NAMES[lang][item.scientificName]
        if (local) next.name = local
      }
      if (enrichCompat && (item.scientificName === 'Paracheirodon innesi' || item.scientificName === 'Boraras brigittae' || item.scientificName === 'Danio margaritatus')) {
        next.gh = { min: 1, max: 10 }
        next.temperament = 'peaceful'
      }
      return next
    })
  const mockNonVi = async (lang: 'vi' | 'id' | 'th' | 'ms', enrichCompat = false) => {
    if (lang === 'vi' && !enrichCompat) return
    await page.route(`**/data/${lang}/tank-mates.json`, async route => {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(fixtureFor(lang, enrichCompat)) })
    })
  }
  const unmock = async (lang: 'vi' | 'id' | 'th' | 'ms') => {
    await page.unroute(`**/data/${lang}/tank-mates.json`)
  }

  const pairQuery = `${bySci('Paracheirodon innesi')}:10,${bySci('Paracheirodon axelrodi')}:8`

  // 1. On-page controls: Light & Dark across all four languages, both calculators.
  for (const lang of ['vi', 'id', 'th', 'ms'] as const) {
    await mockNonVi(lang, false)
    for (const theme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: theme })

      // Tank-size action bar (with Đã lưu ảnh shown).
      await page.goto(VOL_PATHS[lang])
      await page.evaluate(t => { document.documentElement.dataset.theme = t }, theme)
      await page.evaluate(() => document.fonts.ready)
      await clickAndDownloadPng(page)
      await captureBand(page, '#vf-out', '.save-tank', join(directory!, `page-vol-${lang}-${theme}-${form}.png`), viewW)

      // Fish-mates action bar (with 2 chosen fixture species + Đã lưu ảnh shown).
      await page.goto(`${TM_PATHS[lang]}?ca=${pairQuery}&l=60&w=30&h=36&flow=600`)
      await page.evaluate(t => { document.documentElement.dataset.theme = t }, theme)
      await expect(page.locator('#tm-chosen li')).toHaveCount(2)
      await page.evaluate(() => document.fonts.ready)
      await clickAndDownloadPng(page)
      await captureBand(page, '#mat-do', '.save-tank', join(directory!, `page-tm-${lang}-${theme}-${form}.png`), viewW)
    }
    await unmock(lang)
  }

  // 2. Exported 1080×1080 PNG captures (viewport-independent; run once on desktop).
  if (isMobile) return
  await page.emulateMedia({ colorScheme: 'light' })

  const sixQuery = [
    `${bySci('Symphysodon aequifasciatus')}:2`,
    `${bySci('Apistogramma cacatuoides')}:2`,
    `${bySci('Paracheirodon innesi')}:10`,
    `${bySci('Paracheirodon axelrodi')}:8`,
    `${bySci('Boraras brigittae')}:10`,
    `${bySci('Danio margaritatus')}:8`,
  ].join(',')
  const compatQuery = [
    `${bySci('Paracheirodon innesi')}:10`,
    `${bySci('Boraras brigittae')}:10`,
    `${bySci('Danio margaritatus')}:8`,
  ].join(',')

  for (const lang of ['vi', 'id', 'th', 'ms'] as const) {
    // Tank-size: box 60×30×36 with custom water line 32 cm (Panel 4).
    await page.goto(`${VOL_PATHS[lang]}?hinh=chu-nhat&l=60&w=30&h=36&fill=32`)
    await page.evaluate(() => document.fonts.ready)
    const boxFill = await clickAndDownloadPng(page)
    assertPng1080(boxFill.bytes, `card-vol-box-fill-${lang}`)
    await writeFile(join(directory!, `card-vol-box-fill-${lang}.png`), boxFill.bytes)

    // Tank-size: non-box flat-back hexagon 80×40×45, f=50, e=22 (Panel 5).
    await page.goto(`${VOL_PATHS[lang]}?hinh=luc-giac-lung&l=80&w=40&h=45&f=50&e=22`)
    await page.evaluate(() => document.fonts.ready)
    const hexBack = await clickAndDownloadPng(page)
    assertPng1080(hexBack.bytes, `card-vol-hex-back-${lang}`)
    await writeFile(join(directory!, `card-vol-hex-back-${lang}.png`), hexBack.bytes)

    // Fish-mates: 6-species conflict & overstocked (unmodified fixture in vi; localized fixture records in id/th/ms).
    await mockNonVi(lang, false)
    await page.goto(`${TM_PATHS[lang]}?ca=${sixQuery}&l=60&w=30&h=36`)
    await expect(page.locator('#tm-chosen li')).toHaveCount(6)
    await page.evaluate(() => document.fonts.ready)
    const sixPng = await clickAndDownloadPng(page)
    assertPng1080(sixPng.bytes, `card-tm-conflict-6sp-${lang}`)
    await writeFile(join(directory!, `card-tm-conflict-6sp-${lang}.png`), sixPng.bytes)

    // Fish-mates: 1-species stocking card (Panel 3).
    await page.goto(`${TM_PATHS[lang]}?ca=${bySci('Paracheirodon axelrodi')}:15&l=60&w=30&h=36&flow=500`)
    await expect(page.locator('#tm-chosen li')).toHaveCount(1)
    await page.evaluate(() => document.fonts.ready)
    const onePng = await clickAndDownloadPng(page)
    assertPng1080(onePng.bytes, `card-tm-single-1sp-${lang}`)
    await writeFile(join(directory!, `card-tm-single-1sp-${lang}.png`), onePng.bytes)
    await unmock(lang)

    // Fish-mates: compatible 3-species `yes` verdict (enriches fixture 3-species GH/temperament so `yes` moss banner renders in all 4 languages).
    await mockNonVi(lang, true)
    await page.goto(`${TM_PATHS[lang]}?ca=${compatQuery}&l=60&w=30&h=36&flow=600`)
    await expect(page.locator('#tm-chosen li')).toHaveCount(3)
    await page.evaluate(() => document.fonts.ready)
    const compatPng = await clickAndDownloadPng(page)
    assertPng1080(compatPng.bytes, `card-tm-compat-3sp-${lang}`)
    await writeFile(join(directory!, `card-tm-compat-3sp-${lang}.png`), compatPng.bytes)
    await unmock(lang)
  }

  // Extra edge-case Vietnamese cards required by spec §5:
  // (a) Box > 19 mm glass warning.
  await page.goto('/cong-cu/the-tich-be/?hinh=chu-nhat&l=250&w=80&h=100')
  await page.evaluate(() => document.fonts.ready)
  const over19 = await clickAndDownloadPng(page)
  assertPng1080(over19.bytes, 'card-vol-box-over19-vi')
  await writeFile(join(directory!, 'card-vol-box-over19-vi.png'), over19.bytes)

  // (b) Non-box shapes (cylinder, corner pentagon, L-shape, octagon, half-cylinder, quarter-circle, corner triangle, ellipse).
  for (const [name, query] of [
    ['card-vol-cylinder-vi', 'hinh=tru&d=40&h=50'],
    ['card-vol-pentagon-vi', 'hinh=goc-ngu-giac&a=60&b=25&h=50'],
    ['card-vol-lshape-vi', 'hinh=chu-l&l1=100&w1=35&l2=80&w2=35&h=45'],
    ['card-vol-octagon-vi', 'hinh=bat-giac&l=80&w=40&h=45&f=50&e=20'],
    ['card-vol-halfcyl-vi', 'hinh=nua-tru&d=60&h=45'],
    ['card-vol-quarter-vi', 'hinh=goc-tron&r=50&h=45'],
    ['card-vol-triangle-vi', 'hinh=goc-tam-giac&a=60&b=60&h=45'],
    ['card-vol-ellipse-vi', 'hinh=elip&l=80&w=40&h=45'],
  ] as const) {
    await page.goto(`/cong-cu/the-tich-be/?${query}`)
    await page.evaluate(() => document.fonts.ready)
    const png = await clickAndDownloadPng(page)
    assertPng1080(png.bytes, name)
    await writeFile(join(directory!, `${name}.png`), png.bytes)
  }

  // (c) Inch unit switch (reset localStorage after so later captures stay metric cm).
  await page.goto('/cong-cu/the-tich-be/?hinh=chu-nhat&l=60.96&w=30.48&h=35.56')
  await page.locator('#vf select[name=unit]').selectOption('in')
  await page.evaluate(() => document.fonts.ready)
  const inchPng = await clickAndDownloadPng(page)
  assertPng1080(inchPng.bytes, 'card-vol-inch-vi')
  await writeFile(join(directory!, 'card-vol-inch-vi.png'), inchPng.bytes)
  await page.evaluate(() => localStorage.removeItem('units'))

  // (d) Fish-mates invalid-dimensions fallback (no 0% or NaN).
  const viSlugs = await page.evaluate(async () => {
    const all = await (await fetch('/data/vi/tank-mates.json')).json() as { slug: string; scientificName: string }[]
    return [
      all.find(i => i.scientificName === 'Paracheirodon innesi')!.slug,
      all.find(i => i.scientificName === 'Paracheirodon axelrodi')!.slug,
    ]
  })
  await page.goto(`/cong-cu/nuoi-chung/?ca=${viSlugs[0]}:10,${viSlugs[1]}:8`)
  await expect(page.locator('#tm-chosen li')).toHaveCount(2)
  await page.locator('#vol-form input[name=l]').fill('')
  await page.evaluate(() => document.fonts.ready)
  const noDims = await clickAndDownloadPng(page)
  assertPng1080(noDims.bytes, 'card-tm-invalid-dims-vi')
  await writeFile(join(directory!, 'card-tm-invalid-dims-vi.png'), noDims.bytes)

  // (e) Fish-mates unsized-fish fallback (valid tank dims, zero species with sizeCm → muted note, no 0%/NaN, no cm in roster).
  await page.route('**/data/vi/tank-mates.json', async route => {
    const unsized = viFixture.map(item => {
      const next: Record<string, unknown> = { ...item }
      delete next.sizeCm
      return next
    })
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(unsized) })
  })
  await page.goto(`/cong-cu/nuoi-chung/?ca=${viSlugs[0]}:10,${viSlugs[1]}:8&l=60&w=30&h=36`)
  await expect(page.locator('#tm-chosen li')).toHaveCount(2)
  await page.evaluate(() => document.fonts.ready)
  const unsizedPng = await clickAndDownloadPng(page)
  assertPng1080(unsizedPng.bytes, 'card-tm-unsized-vi')
  await writeFile(join(directory!, 'card-tm-unsized-vi.png'), unsizedPng.bytes)
  await page.unroute('**/data/vi/tank-mates.json')

  // (f) Dense live-length 6-species stress shots (vi, th, id): long live species names + 2-line verdict headline + missing GH + 2 wrapped stocking warnings + overstocked 6-species grid.
  const stressConfigs = [
    {
      lang: 'vi' as const,
      file: 'card-tm-stress-6sp-vi',
      names: [
        ['l93-pleco', 'Cá lau kiếng vây xanh Isorineloricaria acuarius L93', 'Isorineloricaria acuarius', 18, 120, true],
        ['lda72-pleco', 'Cá lau kiếng sừng (Horned Bristlenose Pleco) LDA72', 'Ancistrus triradiatus', 14, 100, true],
        ['bary-pleco', 'Cá tỳ bà đốm vàng Baryancistrus longipinnis L081', 'Baryancistrus longipinnis', 16, 120, false],
        ['cory-sterbai', 'Cá chuột Sterbai sọc vây cam (Corydoras sterbai)', 'Hoplisoma sterbai', 7, 80, false],
        ['apist-borellii', 'Cá cảnh dòng Apistogramma borellii mắt xanh', 'Apistogramma borellii', 7, 60, false],
        ['tetra-congo', 'Cá tetra Congo vây đuôi dài ánh cầu vồng', 'Phenacogrammus interruptus', 8, 90, true],
      ] as const,
    },
    {
      lang: 'th' as const,
      file: 'card-tm-stress-6sp-th',
      names: [
        ['alto-comp', 'อัลโตแลมโปรโลกัส คอมเพรสซิเซปส์', 'Altolamprologus compressiceps', 15, 120, true],
        ['bary-long', 'ปลาซักเกอร์ Baryancistrus longipinnis', 'Baryancistrus longipinnis', 16, 120, true],
        ['aphy-loenn', 'อะไฟโอซีเมียน เลินน์เบอร์กิอาย', 'Aphyosemion loennbergii', 7, 60, false],
        ['cory-sterbai', 'ปลาแพะสเตอร์ไบครีบส้มลายจุดขาว', 'Hoplisoma sterbai', 7, 80, false],
        ['congo-tetra', 'ปลาคองโกเตตร้าหางพริ้วสีรุ้งแอฟริกา', 'Phenacogrammus interruptus', 8, 90, false],
        ['ancistrus-lda', 'ปลาซักเกอร์หนวดเขายาว LDA72 พันธุ์แคระ', 'Ancistrus triradiatus', 13, 100, true],
      ] as const,
    },
    {
      lang: 'id' as const,
      file: 'card-tm-stress-6sp-id',
      names: [
        ['l93-pleco', 'Ikan Sapu-Sapu Sirip Biru Isorineloricaria L93', 'Isorineloricaria acuarius', 18, 120, true],
        ['lda72-pleco', 'Ikan Sapu-Sapu Tanduk Bristlenose Pleco LDA72', 'Ancistrus triradiatus', 14, 100, true],
        ['bary-pleco', 'Ikan Sapu-Sapu Bintik Emas Baryancistrus L081', 'Baryancistrus longipinnis', 16, 120, false],
        ['cory-sterbai', 'Corydoras Sterbai Sirip Oranye Bintik Putih', 'Hoplisoma sterbai', 7, 80, false],
        ['apist-borellii', 'Apistogramma Borellii Cichlid Kerdil Biru', 'Apistogramma borellii', 7, 60, false],
        ['tetra-congo', 'Congo Tetra Sirip Panjang Pelangi Afrika', 'Phenacogrammus interruptus', 8, 90, true],
      ] as const,
    },
  ]
  for (const cfg of stressConfigs) {
    const payload = cfg.names.map(([slug, name, scientificName, sizeCm, tankCm, missGh], idx) => ({
      slug,
      name,
      scientificName,
      group: 'catfish',
      tempC: { min: 24, max: 27 },
      ph: { min: 6.2, max: 7.4 },
      ...(missGh ? {} : { gh: { min: 3, max: 12 } }),
      sizeCm,
      tankCm,
      temperament: 'peaceful',
      schoolMin: idx >= 3 ? 6 : undefined,
    }))
    await page.route(`**/data/${cfg.lang}/tank-mates.json`, async route => {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(payload) })
    })
    const q = cfg.names.map(([slug]) => `${slug}:3`).join(',')
    await page.goto(`${TM_PATHS[cfg.lang]}?ca=${q}&l=60&w=30&h=36`)
    await expect(page.locator('#tm-chosen li')).toHaveCount(6)
    await page.evaluate(() => document.fonts.ready)
    const png = await clickAndDownloadPng(page)
    assertPng1080(png.bytes, cfg.file)
    await writeFile(join(directory!, `${cfg.file}.png`), png.bytes)
    await page.unroute(`**/data/${cfg.lang}/tank-mates.json`)
  }

  // (g) Dark-mode exports still use fixed light archival paper palette (both calculators).
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.goto('/cong-cu/the-tich-be/?hinh=chu-nhat&l=60&w=30&h=36&fill=32')
  await page.evaluate(() => { document.documentElement.dataset.theme = 'dark' })
  await page.evaluate(() => document.fonts.ready)
  const darkExport = await clickAndDownloadPng(page)
  assertPng1080(darkExport.bytes, 'card-vol-from-dark-vi')
  await writeFile(join(directory!, 'card-vol-from-dark-vi.png'), darkExport.bytes)

  await page.goto(`/cong-cu/nuoi-chung/?ca=${pairQuery}&l=60&w=30&h=36&flow=600`)
  await page.evaluate(() => { document.documentElement.dataset.theme = 'dark' })
  await expect(page.locator('#tm-chosen li')).toHaveCount(2)
  await page.evaluate(() => document.fonts.ready)
  const darkTmExport = await clickAndDownloadPng(page)
  assertPng1080(darkTmExport.bytes, 'card-tm-from-dark-vi')
  await writeFile(join(directory!, 'card-tm-from-dark-vi.png'), darkTmExport.bytes)
})
