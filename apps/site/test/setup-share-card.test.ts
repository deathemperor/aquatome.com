import { expect, test } from 'vitest'
import { LANGS, translator } from '../src/lib/i18n'
import type { MateItem } from '../src/scripts/tankmates'
import { SHAPES, type ShapeId } from '../src/scripts/volume'
import {
  buildTankMatesCardModel,
  buildTankVolumeCardModel,
  cleanSharePath,
  computeTankMatesVerticalLayout,
  ellipsize,
  segmentGraphemes,
  tankMatesFilename,
  tankVolumeFilename,
  wrapLines,
} from '../src/scripts/setup-share-model'

const sp = (name: string, scientificName: string, o: Partial<MateItem> = {}): MateItem => ({
  slug: scientificName.toLowerCase().replace(/\s+/g, '-'),
  name,
  scientificName,
  group: 'tetras',
  ...o,
})

test('cleanSharePath strips protocol, trailing slash, and query parameters across all four languages', () => {
  expect(cleanSharePath('/cong-cu/nuoi-chung/')).toBe('aquatome.com/cong-cu/nuoi-chung')
  expect(cleanSharePath('/id/alat/volume-akuarium/?hinh=chu-nhat&l=60')).toBe('aquatome.com/id/alat/volume-akuarium')
  expect(cleanSharePath('/th/tools/tank-mates/?ca=ca-neon-xanh:10')).toBe('aquatome.com/th/tools/tank-mates')
  expect(cleanSharePath('/ms/alat/isi-padu-tangki/')).toBe('aquatome.com/ms/alat/isi-padu-tangki')
})

test('sanitized ASCII filenames follow the spec for both calculators', () => {
  expect(tankMatesFilename({ l: 60, w: 30, h: 36 })).toBe('aquatome-nuoi-chung-60x30x36.png')
  expect(tankMatesFilename({ l: 60.5, w: 30, h: 36 })).toBe('aquatome-nuoi-chung-61x30x36.png')
  expect(tankMatesFilename({ l: 0, w: 30, h: 36 })).toBe('aquatome-nuoi-chung.png')
  expect(tankMatesFilename(undefined)).toBe('aquatome-nuoi-chung.png')
  expect(tankVolumeFilename('chu-nhat')).toBe('aquatome-the-tich-chu-nhat.png')
  expect(tankVolumeFilename('luc-giac-lung')).toBe('aquatome-the-tich-luc-giac-lung.png')
})

test('wrapLines breaks spaceless Thai text at word boundaries and respects maxLines', () => {
  const measure = (s: string) => s.length * 10
  const thai = 'ประมาณจากขนาดปลาโตเต็มวัยสำหรับตู้ที่มีระบบกรองและเปลี่ยนน้ำสม่ำเสมอ'
  const lines = wrapLines(thai, 220, measure, 'th', 3)
  expect(lines.length).toBeGreaterThanOrEqual(2)
  expect(lines.length).toBeLessThanOrEqual(3)
  for (const line of lines) expect(measure(line)).toBeLessThanOrEqual(220)
  // Capped line count appends ellipsis when truncated.
  const capped = wrapLines(thai, 150, measure, 'th', 1)
  expect(capped).toHaveLength(1)
  expect(capped[0]!.endsWith('…')).toBe(true)
  expect(measure(capped[0]!)).toBeLessThanOrEqual(150)
})

test('buildTankMatesCardModel: compatible 3-species setup with filter produces 1-column moss card', () => {
  const ct = translator('vi')
  const neon = sp('Cá neon xanh', 'Paracheirodon innesi', { tempC: { min: 20, max: 26 }, ph: { min: 5.5, max: 7.5 }, gh: { min: 1, max: 10 }, sizeCm: 3, tankCm: 60, temperament: 'peaceful', schoolMin: 6 })
  const panda = sp('Cá chuột gấu trúc', 'Corydoras panda', { tempC: { min: 22, max: 25 }, ph: { min: 6, max: 7.4 }, gh: { min: 1, max: 12 }, sizeCm: 5, tankCm: 60, temperament: 'peaceful', schoolMin: 6 })
  const espei = sp('Cá rasbora espei', 'Trigonostigma espei', { tempC: { min: 23, max: 28 }, ph: { min: 5.5, max: 7.5 }, gh: { min: 1, max: 12 }, sizeCm: 3, tankCm: 45, temperament: 'peaceful', schoolMin: 8 })

  const m = buildTankMatesCardModel({
    species: [{ item: neon, count: 10 }, { item: panda, count: 6 }, { item: espei, count: 8 }],
    tank: { l: 60, w: 30, h: 36, flow: 600 },
    lang: 'vi',
    pathname: '/cong-cu/nuoi-chung/',
    ct,
  })
  expect(m.verdict.tone).toBe('yes')
  expect(m.verdict.head).toBe('Nuôi chung được')
  expect(m.verdict.bullets).toHaveLength(1)
  expect(m.verdict.moreCount).toBe(0)
  expect(m.params.map(p => ({ field: p.field, state: p.state, value: p.value }))).toEqual([
    { field: 'tempC', state: 'ok', value: '23–25 °C' },
    { field: 'ph', state: 'ok', value: '6–7,4' },
    { field: 'gh', state: 'ok', value: '1–10' },
  ])
  expect(m.stocking.kind).toBe('meter')
  if (m.stocking.kind === 'meter') {
    expect(m.stocking.level).toBe('ok')
    expect(m.stocking.filterPrefix).toContain('600')
    expect(m.stocking.filterWarn).toBe(false)
  }
  expect(m.rosterLayout).toBe('list')
  expect(m.totalCount).toBe(24)
  expect(m.footerPath).toBe('aquatome.com/cong-cu/nuoi-chung')
})

test('buildTankMatesCardModel: 6 conflicting overstocked species use 2-column grid, capped warnings, and missing-data note', () => {
  const ct = translator('vi')
  const species = [
    { item: sp('Cá betta (cá xiêm)', 'Betta splendens', { tempC: { min: 24, max: 28 }, ph: { min: 6, max: 7.5 }, gh: { min: 2, max: 10 }, sizeCm: 7, tankCm: 30, temperament: 'aggressive' }), count: 1 },
    { item: sp('Cá tứ vân', 'Puntigrus tetrazona', { tempC: { min: 22, max: 26 }, ph: { min: 6, max: 7.5 }, gh: { min: 2, max: 12 }, sizeCm: 6, tankCm: 80, temperament: 'semi-aggressive', finNipper: true, schoolMin: 6 }), count: 8 },
    { item: sp('Cá neon xanh', 'Paracheirodon innesi', { tempC: { min: 20, max: 25 }, ph: { min: 5.5, max: 7 }, gh: { min: 1, max: 8 }, sizeCm: 3, tankCm: 60, temperament: 'peaceful', schoolMin: 6 }), count: 10 },
    { item: sp('Cá chuột gấu trúc', 'Corydoras panda', { tempC: { min: 21, max: 25 }, ph: { min: 6, max: 7.4 }, gh: { min: 1, max: 10 }, sizeCm: 5, tankCm: 60, temperament: 'peaceful', schoolMin: 6 }), count: 6 },
    { item: sp('Cá đĩa', 'Symphysodon aequifasciatus', { tempC: { min: 28, max: 31 }, ph: { min: 5, max: 7 }, gh: { min: 1, max: 5 }, sizeCm: 14, tankCm: 120, temperament: 'peaceful', schoolMin: 5 }), count: 2 },
    { item: sp('Cá otocinclus thường LDA23', 'Otocinclus vittatus', { tempC: { min: 22, max: 26 }, ph: { min: 6, max: 7.5 }, sizeCm: 3.3, tankCm: 45, temperament: 'peaceful', schoolMin: 6 }), count: 6 },
  ]
  const m = buildTankMatesCardModel({
    species,
    tank: { l: 60, w: 30, h: 36 },
    lang: 'vi',
    pathname: '/cong-cu/nuoi-chung/',
    ct,
  })
  expect(m.verdict.tone).toBe('no')
  expect(m.verdict.bullets).toHaveLength(2)
  expect(m.verdict.moreCount).toBeGreaterThan(0)
  expect(m.verdict.moreSuffix).toContain(String(m.verdict.moreCount))
  expect(m.params[0]).toMatchObject({ field: 'tempC', state: 'conflict', value: 'Không có' })
  expect(m.params[2]).toMatchObject({ field: 'gh', state: 'ok', missingNote: 'Thiếu 1 loài' })
  expect(m.stocking.kind).toBe('meter')
  if (m.stocking.kind === 'meter') {
    expect(m.stocking.level).toBe('over')
    expect(m.stocking.warnings.length).toBeGreaterThan(0)
    expect(m.stocking.warnings.length).toBeLessThanOrEqual(2)
  }
  expect(m.rosterLayout).toBe('grid')
  expect(m.roster[0]!.sci).toBe('Betta splendens')
  expect(m.roster[0]!.detail).toBe('7 cm')
  expect(m.totalCount).toBe(33)
})

test('buildTankMatesCardModel: single species never fabricates compatibility; invalid dims and unsized fish never emit 0% or NaN', () => {
  const ct = translator('vi')
  const cardinal = sp('Cá neon vua', 'Paracheirodon axelrodi', { tempC: { min: 23, max: 29 }, ph: { min: 3.5, max: 7.5 }, gh: { min: 1, max: 12 }, sizeCm: 3.5, tankCm: 60, temperament: 'peaceful', schoolMin: 8 })
  const single = buildTankMatesCardModel({
    species: [{ item: cardinal, count: 15 }],
    tank: { l: 60, w: 30, h: 36 },
    lang: 'vi',
    pathname: '/cong-cu/nuoi-chung/',
    ct,
  })
  expect(single.verdict.tone).toBe('single')
  expect(single.verdict.head).toBe('Mật độ bể · 1 loài')
  expect(single.verdict.bullets[0]).toContain('15')
  expect(single.verdict.bullets[0]).toContain('Cá neon vua')
  expect(single.roster[0]!.sci).toBe('Paracheirodon axelrodi')
  expect(single.roster[0]!.detail).toContain('Đàn từ 8 con')
  expect(single.roster[0]!.detail).toContain('Bể từ 60 cm')
  expect(single.roster[0]!.detail).not.toContain('Paracheirodon')
  expect(single.singleFootnote).toBeTruthy()
  if (single.stocking.kind === 'meter') {
    expect(single.stocking.filterPrefix).toBeUndefined()
  }

  const noDims = buildTankMatesCardModel({
    species: [{ item: cardinal, count: 10 }],
    tank: { l: 0, w: 30, h: 36 },
    lang: 'vi',
    pathname: '/cong-cu/nuoi-chung/',
    ct,
  })
  expect(noDims.stocking).toEqual({ kind: 'note', text: 'Chưa nhập kích thước bể' })

  const unsized = buildTankMatesCardModel({
    species: [{ item: sp('Cá mới', 'Nova sp.'), count: 5 }],
    tank: { l: 60, w: 30, h: 36 },
    lang: 'vi',
    pathname: '/cong-cu/nuoi-chung/',
    ct,
  })
  expect(unsized.stocking).toEqual({ kind: 'note', text: 'Chưa có kích thước cá để ước mật độ' })
})

test('buildTankVolumeCardModel: box with water line, >19 mm glass warning, non-box 2-card strip, inch conversion, and all 12 shapes', () => {
  const ct = translator('vi')

  const boxFill = buildTankVolumeCardModel({
    shape: 'chu-nhat',
    cm: { l: 60, w: 30, h: 36, fill: 32 },
    unit: 'cm',
    lang: 'vi',
    pathname: '/cong-cu/the-tich-be/',
    ct,
  })
  expect(boxFill.heroLitres).toBe('64,8 lít')
  expect(boxFill.heroSecondaryAccent).toBe(true)
  expect(boxFill.heroSecondary).toContain('32 cm')
  expect(boxFill.heroSecondary).toContain('57,6 lít')
  expect(boxFill.metrics).toHaveLength(3)
  expect(boxFill.metrics[0]!.value).toBe('~49 lít')
  expect(boxFill.metrics[1]!.value).toBe('5 mm')
  expect(boxFill.metrics[2]!.value).toBe('~75 kg')
  expect(boxFill.elevation.fillFraction).toBeCloseTo(32 / 36, 5)
  expect(boxFill.elevation.fillLabel).toBe('32 cm')

  const bigBox = buildTankVolumeCardModel({
    shape: 'chu-nhat',
    cm: { l: 250, w: 80, h: 100 },
    unit: 'cm',
    lang: 'vi',
    pathname: '/cong-cu/the-tich-be/',
    ct,
  })
  expect(bigBox.metrics).toHaveLength(3)
  expect(bigBox.metrics[1]).toMatchObject({ value: '> 19 mm', warn: true })
  expect(bigBox.metrics[2]!.kicker).toBe('Kích thước lòng bể')

  const hexBack = buildTankVolumeCardModel({
    shape: 'luc-giac-lung',
    cm: { l: 80, w: 40, h: 45, f: 50, e: 22 },
    unit: 'cm',
    lang: 'vi',
    pathname: '/cong-cu/the-tich-be/',
    ct,
  })
  expect(hexBack.metrics).toHaveLength(2)
  expect(hexBack.plan.wallBacked).toBe(true)
  expect(hexBack.elevation.fillFraction).toBeCloseTo(0.94, 5)
  expect(hexBack.elevation.seams.length).toBeGreaterThan(0)
  expect(hexBack.disclaimer).toContain('không phải hình hộp')

  const inches = buildTankVolumeCardModel({
    shape: 'chu-nhat',
    cm: { l: 24 * 2.54, w: 12 * 2.54, h: 14 * 2.54 },
    unit: 'in',
    lang: 'vi',
    pathname: '/cong-cu/the-tich-be/',
    ct,
  })
  expect(inches.plan.dims.top).toBe('24 in')
  expect(inches.plan.dims.right).toBe('12 in')
  expect(inches.elevation.heightLabel).toContain('14\u00a0in')
  expect(inches.heroSecondary).toContain('288 in²')

  // Extreme aspect ratio is clamped to [0.25, 4.0] in plan and [0.35, 2.5] in elevation while preserving exact labels.
  const extreme = buildTankVolumeCardModel({
    shape: 'chu-nhat',
    cm: { l: 300, w: 20, h: 20 },
    unit: 'cm',
    lang: 'vi',
    pathname: '/cong-cu/the-tich-be/',
    ct,
  })
  expect(extreme.plan.aspect).toBeLessThanOrEqual(4.0)
  expect(extreme.plan.aspect).toBeGreaterThanOrEqual(0.25)
  expect(extreme.elevation.aspect).toBeLessThanOrEqual(2.5)
  expect(extreme.plan.dims.top).toBe('300 cm')
  expect(extreme.plan.dims.right).toBe('20 cm')

  // Every one of the 12 ShapeId values renders cleanly with valid finite geometry.
  const samples: Record<ShapeId, Record<string, number>> = {
    'chu-nhat': { l: 60, w: 30, h: 36 },
    'lap-phuong': { l: 45 },
    'luc-giac': { l: 80, w: 40, h: 45, f: 50 },
    'bat-giac': { l: 80, w: 40, h: 45, f: 50, e: 20 },
    'luc-giac-lung': { l: 80, w: 40, h: 45, f: 50, e: 22 },
    tru: { d: 40, h: 50 },
    'nua-tru': { d: 60, h: 45 },
    'goc-tron': { r: 50, h: 45 },
    elip: { l: 80, w: 40, h: 45 },
    'goc-ngu-giac': { a: 60, b: 25, h: 50 },
    'chu-l': { l1: 100, w1: 35, l2: 80, w2: 35, h: 45 },
    'goc-tam-giac': { a: 60, b: 60, h: 45 },
  }
  for (const id of Object.keys(SHAPES) as ShapeId[]) {
    const model = buildTankVolumeCardModel({
      shape: id,
      cm: samples[id],
      unit: 'cm',
      lang: 'vi',
      pathname: '/cong-cu/the-tich-be/',
      ct,
    })
    expect(model.plan.aspect, id).toBeGreaterThanOrEqual(0.25)
    expect(model.plan.aspect, id).toBeLessThanOrEqual(4.0)
    expect(model.metrics.length, id).toBeGreaterThanOrEqual(2)
    expect(model.heroLitres, id).not.toContain('NaN')
    if (id === 'goc-ngu-giac') {
      expect(model.plan.dims.rightSpan).toEqual([0, 25 / 60])
      expect(model.plan.dims.leftSpan).toBeUndefined()
    }
    if (id === 'chu-l') {
      expect(model.plan.dims.rightSpan).toEqual([0, 35 / 80])
      expect(model.plan.dims.bottomSpan).toEqual([0, 35 / 100])
      expect(model.metrics[1]!.sub).toBe('Rộng nhánh 1: 35 cm · Rộng nhánh 2: 35 cm')
    }
    if (id === 'goc-tam-giac') {
      expect(model.metrics[1]!.sub).toBe('Cạnh 1: 60 cm · Cạnh 2: 60 cm')
    }
    if (id === 'elip') {
      expect(model.metrics[1]!.sub).toBe('Dài 80 cm · Rộng 40 cm')
    }
  }
})

test('verdict bullets preserve leading lowercase pH', () => {
  const ct = translator('vi')
  const a = sp('Cá A', 'Alpha alpha', { tempC: { min: 22, max: 26 }, ph: { min: 5, max: 6 }, gh: { min: 1, max: 6 }, sizeCm: 4, temperament: 'peaceful' })
  const b = sp('Cá B', 'Beta beta', { tempC: { min: 22, max: 26 }, ph: { min: 7.5, max: 8.5 }, gh: { min: 1, max: 6 }, sizeCm: 4, temperament: 'peaceful' })
  const m = buildTankMatesCardModel({
    species: [{ item: a, count: 5 }, { item: b, count: 5 }],
    tank: { l: 60, w: 30, h: 36 },
    lang: 'vi',
    pathname: '/cong-cu/nuoi-chung/',
    ct,
  })
  expect(m.verdict.bullets[0]).toMatch(/^pH /)
})

test('all four served languages translate share-card strings cleanly without missing keys', () => {
  const neon = sp('Neon', 'Paracheirodon innesi', { tempC: { min: 20, max: 26 }, ph: { min: 5.5, max: 7.5 }, gh: { min: 1, max: 10 }, sizeCm: 3, tankCm: 60, temperament: 'peaceful', schoolMin: 6 })
  const panda = sp('Panda', 'Corydoras panda', { tempC: { min: 22, max: 25 }, ph: { min: 6, max: 7.4 }, gh: { min: 1, max: 12 }, sizeCm: 5, tankCm: 60, temperament: 'peaceful', schoolMin: 6 })
  for (const lang of LANGS) {
    const ct = translator(lang)
    const tm = buildTankMatesCardModel({
      species: [{ item: neon, count: 10 }, { item: panda, count: 6 }],
      tank: { l: 60, w: 30, h: 36, flow: 600 },
      lang,
      pathname: lang === 'vi' ? '/cong-cu/nuoi-chung/' : `/${lang}/tools/tank-mates/`,
      ct,
    })
    const tv = buildTankVolumeCardModel({
      shape: 'chu-nhat',
      cm: { l: 60, w: 30, h: 36, fill: 32 },
      unit: 'cm',
      lang,
      pathname: lang === 'vi' ? '/cong-cu/the-tich-be/' : `/${lang}/tools/tank-volume/`,
      ct,
    })
    if (lang !== 'vi') {
      expect(tm.kicker, lang).not.toBe('Kiểm tra cá nuôi chung')
      expect(tv.kicker, lang).not.toBe('Thể tích bể cá')
      expect(tv.metrics[0]!.kicker, lang).not.toBe('Nước thực tế')
    }
  }
})

test('wrapLines glues parentheses/punctuation and preserves non-breaking spaces for height labels', () => {
  const w = (s: string) => s.length
  const vi = wrapLines('Nước, kính & ~15% nền (chưa tủ)', 30, w, 'vi', 3)
  expect(vi.every(line => !line.startsWith(')') && !line.endsWith('('))).toBe(true)

  const id = wrapLines('Air, kaca & ~15% substrat (tanpa kabinet)', 27, w, 'id', 3)
  expect(id).toEqual(['Air, kaca & ~15% substrat', '(tanpa kabinet)'])

  const elev = wrapLines('Cao 36\u00a0cm', 6, w, 'vi', 2)
  expect(elev).toEqual(['Cao', '36\u00a0cm'])
})

test('ellipsize preserves grapheme clusters, trims verdict bullets at word boundaries, and omits Western period on Thai', () => {
  const w = (s: string) => s.length
  const idBullet = '• Ikan Diskus bisa memangsa Kardinal Tetra, Neon Tetra, Galaxy Rasbora, Chili Rasbora.'
  const trimmed = ellipsize(idBullet, 62, w, 'id', { wordBoundary: true })
  expect(trimmed).toBe('• Ikan Diskus bisa memangsa Kardinal Tetra, Neon Tetra…')
  expect(trimmed).not.toMatch(/[,;:]…$/)

  // Grapheme-safe truncation never detaches Thai combining marks from their base consonant.
  const thaiLong = 'อัลโตแลมโปรโลกัส คอมเพรสซิเซปส์'
  const originalClusters = segmentGraphemes(thaiLong, 'th')
  for (let max = 6; max < originalClusters.length; max++) {
    const out = ellipsize(thaiLong, max, s => segmentGraphemes(s, 'th').length, 'th')
    expect(out.endsWith('…')).toBe(true)
    const body = out.slice(0, -1)
    expect(body).not.toMatch(/^[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E]/)
    const keptClusters = segmentGraphemes(body, 'th')
    expect(keptClusters).toEqual(originalClusters.slice(0, keptClusters.length))
  }

  // Thai verdict bullets never append a trailing Western period.
  const thCt = translator('th')
  const a = sp('ปลานีออน', 'Paracheirodon innesi', { tempC: { min: 20, max: 26 }, ph: { min: 6, max: 7 }, gh: { min: 1, max: 10 }, sizeCm: 4, temperament: 'peaceful' })
  const b = sp('ปลาซิวหนูแดง', 'Boraras brigittae', { tempC: { min: 22, max: 26 }, ph: { min: 6, max: 7 }, gh: { min: 1, max: 10 }, sizeCm: 2, temperament: 'peaceful' })
  const thYes = buildTankMatesCardModel({ species: [{ item: a, count: 10 }, { item: b, count: 10 }], tank: { l: 60, w: 30, h: 36 }, lang: 'th', pathname: '/th/tools/tank-mates/', ct: thCt })
  expect(thYes.verdict.bullets[0]!.endsWith('.')).toBe(false)
})

test('computeTankMatesVerticalLayout compacts worst-case dense 6-species setups so cells stay >= 78 px tall', () => {
  const worst = computeTankMatesVerticalLayout({
    headLines: 2,
    bodyLines: 2,
    hasMissingNote: true,
    stockingKind: 'meter',
    metaLines: 2,
    rosterLayout: 'grid',
    rosterCount: 6,
    hasFootnote: false,
  })
  expect(worst.compact).toBe(true)
  expect(worst.cellH).toBeGreaterThanOrEqual(78)

  const normal = computeTankMatesVerticalLayout({
    headLines: 1,
    bodyLines: 2,
    hasMissingNote: true,
    stockingKind: 'meter',
    metaLines: 1,
    rosterLayout: 'grid',
    rosterCount: 6,
    hasFootnote: false,
  })
  expect(normal.compact).toBe(false)
  expect(normal.cellH).toBe(86)
})
