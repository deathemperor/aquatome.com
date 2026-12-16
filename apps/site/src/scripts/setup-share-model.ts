import { sciBeside } from '../lib/sci'
import type { T } from '../lib/i18n'
import { tankVolume, WATER_SHARE } from './calc'
import { stocking, type Level } from './stocking'
import { LEVEL } from './tank-check'
import { checkTankmates, verdictOf, type MateItem, type Verdict } from './tankmates'
import { SHAPES, glassKg, glassThickness, shapeVolume, type ShapeId } from './volume'

/** Clean localized address without protocol, trailing slash, or query string (spec §1). */
export function cleanSharePath(pathname: string): string {
  const clean = pathname.split(/[?#]/, 1)[0]!.replace(/\/+$/, '')
  return `aquatome.com${clean}`
}

const positive = (n: number | undefined): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0

/** Sanitized ASCII filename for the fish-mates share PNG (spec §4). */
export function tankMatesFilename(tank?: { l?: number; w?: number; h?: number }): string {
  if (tank && positive(tank.l) && positive(tank.w) && positive(tank.h)) {
    return `aquatome-nuoi-chung-${Math.round(tank.l)}x${Math.round(tank.w)}x${Math.round(tank.h)}.png`
  }
  return 'aquatome-nuoi-chung.png'
}

/** Sanitized ASCII filename for the tank-size share PNG (spec §4). */
export function tankVolumeFilename(shape: ShapeId): string {
  const slug = shape.replace(/[^a-z0-9-]/gi, '')
  return `aquatome-the-tich-${slug || 'be'}.png`
}

const BREAK_SPACE = /^[ \t\r\n]+$/
const OPEN_PUNCT = /^[([“«~]+$/
const CLOSE_PUNCT = /^[)\].,;:!?”»%°]+$/

/** Segment text into word-like tokens using Intl.Segmenter so spaceless Thai wraps at word boundaries without orphaning punctuation or non-breaking spaces. */
function segmentTokens(text: string, lang: string): string[] {
  let raw: string[]
  const Segmenter = (Intl as unknown as {
    Segmenter?: new (locale: string, opts: { granularity: 'word' }) => { segment(s: string): Iterable<{ segment: string }> }
  }).Segmenter
  if (typeof Segmenter === 'function') {
    try {
      const seg = new Segmenter(lang || 'vi', { granularity: 'word' })
      raw = Array.from(seg.segment(text), s => s.segment)
    } catch {
      raw = text.split(/([ \t\r\n]+)/).filter(Boolean)
    }
  } else {
    raw = text.split(/([ \t\r\n]+)/).filter(Boolean)
  }

  // Pass 1: glue non-breaking spaces (\u00a0) with surrounding tokens and attach closing punctuation to preceding token.
  const pass1: string[] = []
  for (let i = 0; i < raw.length; i++) {
    const tok = raw[i]!
    if (tok === '\u00a0') {
      const next = raw[i + 1]
      if (pass1.length && !BREAK_SPACE.test(pass1.at(-1)!)) {
        pass1[pass1.length - 1] += tok + (next && !BREAK_SPACE.test(next) ? (i++, next) : '')
      } else if (next && !BREAK_SPACE.test(next)) {
        i++
        pass1.push(tok + next)
      } else {
        pass1.push(tok)
      }
    } else if (CLOSE_PUNCT.test(tok) && pass1.length && !BREAK_SPACE.test(pass1.at(-1)!)) {
      pass1[pass1.length - 1] += tok
    } else {
      pass1.push(tok)
    }
  }

  // Pass 2: attach opening punctuation (`(`, `[`, `~`, quotes) to the following non-space token.
  const out: string[] = []
  for (let i = 0; i < pass1.length; i++) {
    const tok = pass1[i]!
    if (OPEN_PUNCT.test(tok) && i + 1 < pass1.length && !BREAK_SPACE.test(pass1[i + 1]!)) {
      pass1[i + 1] = tok + pass1[i + 1]!
    } else {
      out.push(tok)
    }
  }
  return out
}

/** Split text into grapheme clusters so Thai/Vietnamese combining marks are never separated from their base character. */
export function segmentGraphemes(text: string, lang = 'vi'): string[] {
  const Segmenter = (Intl as unknown as {
    Segmenter?: new (locale: string, opts: { granularity: 'grapheme' }) => { segment(s: string): Iterable<{ segment: string }> }
  }).Segmenter
  if (typeof Segmenter === 'function') {
    try {
      return Array.from(new Segmenter(lang || 'vi', { granularity: 'grapheme' }).segment(text), s => s.segment)
    } catch { /* fall through */ }
  }
  return Array.from(text)
}

const cleanEllipsisEdge = (s: string) => s.trimEnd().replace(/[,;:\s([—–-]+$/, '')

/**
 * Truncate a single line with trailing ellipsis so `measure(result) <= maxWidth`.
 * Always respects grapheme clusters; when `opts.wordBoundary` is true, prefers trimming at the last word/segment
 * boundary via `Intl.Segmenter` and strips trailing `,`/`;`/`:` before `…`.
 */
export function ellipsize(
  text: string,
  maxWidth: number,
  measure: (s: string) => number,
  lang = 'vi',
  opts?: { wordBoundary?: boolean },
): string {
  const trimmed = text.trim()
  if (measure(trimmed) <= maxWidth) return trimmed

  if (opts?.wordBoundary) {
    const tokens = segmentTokens(trimmed, lang)
    let acc = ''
    let best = ''
    for (const tok of tokens) {
      const next = acc + tok
      if (BREAK_SPACE.test(tok)) {
        acc = next
        continue
      }
      const base = cleanEllipsisEdge(next)
      if (!base) { acc = next; continue }
      const cand = `${base}…`
      if (measure(cand) <= maxWidth) {
        acc = next
        if (!/^[•\-–—]+$/.test(base)) best = cand
      } else {
        break
      }
    }
    if (best) return best
  }

  const clusters = segmentGraphemes(trimmed, lang)
  let lo = 0, hi = clusters.length
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    const base = cleanEllipsisEdge(clusters.slice(0, mid).join(''))
    const cand = base ? `${base}…` : '…'
    if (measure(cand) <= maxWidth) lo = mid
    else hi = mid - 1
  }
  const base = lo > 0 ? cleanEllipsisEdge(clusters.slice(0, lo).join('')) : ''
  return base ? `${base}…` : '…'
}

/**
 * Wrap text into lines fitting `maxWidth`, breaking at word boundaries via `Intl.Segmenter`
 * and falling back to grapheme-cluster breaks for single tokens wider than `maxWidth`.
 */
export function wrapLines(
  text: string,
  maxWidth: number,
  measure: (s: string) => number,
  lang = 'vi',
  maxLines?: number,
): string[] {
  const clean = text.replace(/[ \t\r\n]+/g, ' ').trim()
  if (!clean) return []
  const tokens = segmentTokens(clean, lang)
  const lines: string[] = []
  let cur = ''

  const pushToken = (tok: string) => {
    const isSpace = BREAK_SPACE.test(tok)
    if (!cur && isSpace) return
    const next = cur + tok
    if (measure(next.trimEnd()) <= maxWidth) {
      cur = next
      return
    }
    if (cur.trim()) {
      lines.push(cur.trimEnd())
      cur = isSpace ? '' : tok
      if (measure(cur.trimEnd()) <= maxWidth) return
    }
    // Single token wider than maxWidth: break by grapheme clusters so combining marks stay attached.
    const clusters = segmentGraphemes(cur.trimStart(), lang)
    cur = ''
    for (const ch of clusters) {
      if (cur && measure(cur + ch) > maxWidth) {
        lines.push(cur)
        cur = ch
      } else {
        cur += ch
      }
    }
  }

  for (const tok of tokens) pushToken(tok)
  if (cur.trim()) lines.push(cur.trimEnd())

  if (maxLines && lines.length > maxLines) {
    const kept = lines.slice(0, maxLines)
    const rest = lines.slice(maxLines - 1).join(' ')
    kept[maxLines - 1] = ellipsize(rest, maxWidth, measure, lang, { wordBoundary: true })
    return kept
  }
  return lines
}

/**
 * Compute vertical metrics for the fish-mates card so worst-case dense 6-species setups
 * (2-line verdict headline + 2 bullets + missing-data note + 2-line stocking warnings)
 * compact spacing cleanly and keep grid cells >= 78 px tall with comfortable diacritic line-height.
 */
export function computeTankMatesVerticalLayout(params: {
  headLines: number
  bodyLines: number
  hasMissingNote: boolean
  stockingKind: 'meter' | 'note'
  metaLines: number
  rosterLayout: 'list' | 'grid'
  rosterCount: number
  hasFootnote: boolean
}) {
  const HEADER_BOTTOM = 44 + 68 // 112
  const FOOTER_TOP = 986
  const rows = params.rosterLayout === 'grid' ? Math.ceil(params.rosterCount / 2) : params.rosterCount

  const calc = (compact: boolean) => {
    const secGap = compact ? 14 : 22
    const vPadY = compact ? 16 : 22
    const headLineH = compact ? 35 : 38
    const bodyGap = compact ? 6 : 8
    const bodyLineH = compact ? 27 : 30
    const vHeight = vPadY * 2 + params.headLines * headLineH + (params.bodyLines ? bodyGap + params.bodyLines * bodyLineH : 0)

    const pH = params.hasMissingNote ? (compact ? 114 : 124) : (compact ? 104 : 108)

    const stPadY = compact ? 16 : 22
    const trackOffset = compact ? 38 : 46
    const trackH = compact ? 16 : 18
    const tickLabelOffset = compact ? 18 : 20
    const metaOffset = compact ? 38 : 46
    const metaLineH = compact ? 25 : 28
    const stH = params.stockingKind === 'note'
      ? (compact ? 68 : 76)
      : compact
        ? stPadY * 2 + trackOffset + trackH + metaOffset + Math.max(0, params.metaLines - 1) * metaLineH + 6
        : stPadY * 2 + 34 + 16 + trackH + tickLabelOffset + 10 + params.metaLines * metaLineH

    const rosterHeadH = compact ? 26 : 30
    const gGapY = compact ? 10 : 12
    const rosterTop = HEADER_BOTTOM + secGap + vHeight + secGap + pH + secGap + stH + secGap + rosterHeadH
    const maxRosterBottom = FOOTER_TOP - secGap - (params.hasFootnote ? 34 : 0)
    const availH = Math.max(96, maxRosterBottom - rosterTop)
    const cellH = params.rosterLayout === 'grid'
      ? Math.min(86, Math.floor((availH - gGapY * Math.max(0, rows - 1)) / Math.max(1, rows)))
      : Math.min(92, Math.floor(availH / Math.max(1, rows)))
    return {
      compact, secGap, vPadY, headLineH, bodyGap, bodyLineH, vHeight,
      pH, stPadY, trackOffset, trackH, tickLabelOffset, metaOffset, metaLineH, stH,
      rosterHeadH, gGapY, availH, cellH,
    }
  }

  const std = calc(false)
  if (params.rosterLayout === 'grid' && rows === 3 && std.availH < 282) return calc(true)
  return std
}

const cap = (s: string, lang: string) => (!s || /^pH\b/.test(s) ? s : s.charAt(0).toLocaleUpperCase(lang || 'vi') + s.slice(1))
const withPeriod = (s: string, lang: string) => (lang === 'th' || /[.!?…]$/.test(s) ? s : `${s}.`)

export type TankMatesCardInput = {
  species: readonly { item: MateItem; count: number }[]
  tank?: { l?: number; w?: number; h?: number; flow?: number }
  lang: string
  pathname: string
  ct: T
}

export type ParamCardModel = {
  field: 'tempC' | 'ph' | 'gh'
  label: string
  state: 'ok' | 'conflict' | 'missing'
  value: string
  missingNote?: string
}

export type StockingModel =
  | {
    kind: 'meter'
    percent: number
    level: Level
    headline: string
    tankSummary: string
    fillRatio: number
    warnings: string[]
    filterPrefix?: string
    filterWarn: boolean
    advice: string
  }
  | { kind: 'note'; text: string }

export type RosterEntry = {
  name: string
  sci: string
  detail: string
  size: string
  countLabel: string
}

export type TankMatesCardModel = {
  lang: string
  kicker: string
  footerPath: string
  footerTagline: string
  verdict: {
    tone: Verdict['level'] | 'single'
    head: string
    bullets: string[]
    moreCount: number
    moreSuffix: string
  }
  params: ParamCardModel[]
  stocking: StockingModel
  rosterLayout: 'list' | 'grid'
  rosterHeading: string
  rosterTotalLabel: string
  totalCount: number
  roster: RosterEntry[]
  singleFootnote?: string
}

export function buildTankMatesCardModel(input: TankMatesCardInput): TankMatesCardModel {
  const { species, tank, lang, pathname, ct } = input
  const fmt = (n: number, d = 1) => new Intl.NumberFormat(lang, { maximumFractionDigits: d }).format(n)
  const rng = (r: { min: number; max: number }) => (r.min === r.max ? fmt(r.min) : `${fmt(r.min)}–${fmt(r.max)}`)
  const items = species.map(s => s.item)
  const report = checkTankmates(items, ct)

  let verdict: TankMatesCardModel['verdict']
  if (species.length === 1) {
    const only = species[0]!
    verdict = {
      tone: 'single',
      head: ct('Mật độ bể · 1 loài'),
      bullets: [ct('{count} con {name} · Thêm loài thứ 2 trên web để so nuôi chung.', {
        count: fmt(only.count, 0),
        name: only.item.name,
      })],
      moreCount: 0,
      moreSuffix: '',
    }
  } else {
    const v = verdictOf(items, report, ct)
    if (v.level === 'yes') {
      verdict = {
        tone: 'yes',
        head: v.head,
        bullets: [withPeriod(cap(v.reasons[0] ?? '', lang), lang)],
        moreCount: 0,
        moreSuffix: '',
      }
    } else {
      // Priority order: predation → parameter clash → bad/warn temperament & fin nipping → data gaps.
      const warnShorts = report.notes.filter(n => n.level === 'warn').map(n => n.short ?? n.text)
      const ordered = [...v.reasons, ...warnShorts, ...v.gaps]
      const unique: string[] = []
      const seen = new Set<string>()
      for (const line of ordered) {
        const key = line.trim().toLowerCase()
        if (key && !seen.has(key)) {
          seen.add(key)
          unique.push(cap(line.trim(), lang))
        }
      }
      const moreCount = Math.max(0, unique.length - 2)
      const bullets = unique.slice(0, 2).map((line, i) => (i === 1 && moreCount > 0 ? line.replace(/\.$/, '') : withPeriod(line, lang)))
      verdict = {
        tone: v.level,
        head: v.head,
        bullets,
        moreCount,
        moreSuffix: moreCount > 0 ? ct('(+ {n} lưu ý trên web)', { n: moreCount }) : '',
      }
    }
  }

  const paramLabels = { tempC: ct('Nhiệt độ'), ph: 'pH', gh: ct('Độ cứng (dGH)') } as const
  const params: ParamCardModel[] = report.params.map(p => {
    const label = paramLabels[p.field]
    if (p.shared) {
      const value = p.field === 'tempC' ? `${rng(p.shared)} °C` : rng(p.shared)
      const missingNote = p.missing.length > 0 && items.length - p.missing.length >= 1
        ? ct('Thiếu {n} loài', { n: p.missing.length })
        : undefined
      return { field: p.field, label, state: 'ok', value, ...(missingNote ? { missingNote } : {}) }
    }
    if (items.length - p.missing.length >= 2) {
      return { field: p.field, label, state: 'conflict', value: ct('Không có') }
    }
    return { field: p.field, label, state: 'missing', value: '—' }
  })

  let stockingModel: StockingModel
  if (!tank || !positive(tank.l) || !positive(tank.w) || !positive(tank.h)) {
    stockingModel = { kind: 'note', text: ct('Chưa nhập kích thước bể') }
  } else if (!items.some(i => positive(i.sizeCm))) {
    stockingModel = { kind: 'note', text: ct('Chưa có kích thước cá để ước mật độ') }
  } else {
    const vol = tankVolume(tank.l, tank.w, tank.h)
    const flow = positive(tank.flow) ? tank.flow : undefined
    const st = stocking(
      species.map(s => ({
        name: s.item.name,
        count: s.count,
        sizeCm: s.item.sizeCm,
        schoolMin: s.item.schoolMin,
        tankCm: s.item.tankCm,
      })),
      vol.water,
      { tankCm: tank.l, filterLph: flow, grossLitres: vol.litres },
    )
    const [lvlRaw, advRaw] = LEVEL[st.level]
    const percent = Math.round(st.percent)
    const warnings = [
      ...st.tooShort.map(x => ct('{name} cần bể dài từ {n} cm', { name: x.name, n: fmt(x.tankCm) })),
      ...st.school.map(x => ct('{name} nên nuôi từ {min} con', { name: x.name, min: x.min })),
    ].slice(0, 2)
    const filterPrefix = warnings.length === 0 && st.turnover !== undefined && flow !== undefined
      ? ct('Lọc {flow} L/h ({turnover}×/giờ)', { flow: fmt(flow, 0), turnover: fmt(st.turnover, 1) })
      : undefined
    const filterWarn = st.turnover !== undefined && (st.turnover < 4 || st.turnover > 10)
    stockingModel = {
      kind: 'meter',
      percent,
      level: st.level,
      headline: `${fmt(percent, 0)}% · ${ct(lvlRaw)}`,
      tankSummary: ct('Bể {l} × {w} × {h} cm · ~{water} lít nước', {
        l: fmt(tank.l),
        w: fmt(tank.w),
        h: fmt(tank.h),
        water: fmt(vol.water, 0),
      }),
      fillRatio: Math.min(1, st.percent / 150),
      warnings,
      ...(filterPrefix ? { filterPrefix } : {}),
      filterWarn,
      advice: cap(ct(advRaw).replace(/\.$/, ''), lang),
    }
  }

  const rosterLayout = species.length <= 3 ? 'list' : 'grid'
  const totalCount = species.reduce((acc, s) => acc + s.count, 0)
  const roster: RosterEntry[] = species.map(({ item, count }) => {
    const sci = sciBeside(item.name, item.scientificName) ? item.scientificName : ''
    const size = positive(item.sizeCm) ? `${fmt(item.sizeCm)} cm` : ''
    let detail = ''
    if (species.length === 1) {
      detail = [
        item.schoolMin ? ct('Đàn từ {n} con', { n: item.schoolMin }) : '',
        item.tankCm ? ct('Bể từ {n} cm', { n: fmt(item.tankCm) }) : '',
      ].filter(Boolean).join(' · ')
    } else if (rosterLayout === 'grid') {
      detail = size
    }
    return {
      name: item.name,
      sci,
      detail,
      size: rosterLayout === 'list' ? size : '',
      countLabel: `×${fmt(count, 0)}`,
    }
  })

  return {
    lang,
    kicker: ct('Kiểm tra cá nuôi chung'),
    footerPath: cleanSharePath(pathname),
    footerTagline: ct('Cẩm nang cá cảnh & thủy sinh'),
    verdict,
    params,
    stocking: stockingModel,
    rosterLayout,
    rosterHeading: ct('Loài trong bể ({n})', { n: species.length }),
    rosterTotalLabel: ct('{n} con', { n: fmt(totalCount, 0) }),
    totalCount,
    roster,
    ...(species.length === 1 ? { singleFootnote: ct('Ước theo kích thước cá trưởng thành, cho bể có lọc.') } : {}),
  }
}

export type PlanGeometry =
  | { kind: 'polygon'; points: [number, number][] }
  | { kind: 'circle' }
  | { kind: 'ellipse' }
  | { kind: 'semicircle' }
  | { kind: 'quarter-circle' }

export type MetricCardModel = {
  kicker: string
  value: string
  sub: string
  warn?: boolean
}

export type TankVolumeCardInput = {
  shape: ShapeId
  cm: Record<string, number>
  unit: 'cm' | 'in'
  lang: string
  pathname: string
  ct: T
}

export type TankVolumeCardModel = {
  lang: string
  kicker: string
  shapeName: string
  footerPath: string
  footerTagline: string
  plan: {
    title: string
    wallBacked: boolean
    aspect: number
    geometry: PlanGeometry
    dims: { top?: string; right?: string; bottom?: string; left?: string; leftSpan?: [number, number]; rightSpan?: [number, number]; bottomSpan?: [number, number] }
    caption: string
  }
  elevation: {
    title: string
    aspect: number
    fillFraction: number
    hasCustomFill: boolean
    fillLabel?: string
    heightLabel: string
    caption: string
    seams: number[]
  }
  heroLitres: string
  heroGallons: string
  heroSecondary: string
  heroSecondaryAccent: boolean
  metrics: MetricCardModel[]
  disclaimer: string
}

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))

export function buildTankVolumeCardModel(input: TankVolumeCardInput): TankVolumeCardModel {
  const { shape, cm, unit, lang, pathname, ct } = input
  const fmt = (n: number, d = 1) => new Intl.NumberFormat(lang, { maximumFractionDigits: d }).format(n)
  const k = unit === 'in' ? 1 / 2.54 : 1
  const disp = (cmVal: number) => fmt(Math.round(cmVal * k * 10) / 10, 1)
  const u = unit
  const areaUnit = unit === 'in' ? 'in²' : 'cm²'

  const v = shapeVolume(shape, cm, ct)
  if ('error' in v) throw new Error(v.error)

  const shapeDef = SHAPES[shape]
  const shapeName = ct(shapeDef.name)
  const heightCm = shapeDef.height?.(cm) ?? cm.h!
  const fillCm = v.filled !== undefined ? cm.fill! : undefined
  const areaCm2 = shapeDef.area(cm)
  const areaDisp = fmt(Math.round(areaCm2 * k * k), 0)
  const water = (v.filled ?? v.litres) * WATER_SHARE
  const box = shape === 'chu-nhat' || shape === 'lap-phuong'

  // Build proportional plan geometry (wall-backed flat edge always at y = 0).
  let wallBacked = false
  let rawPlanAspect = 1
  let geometry: PlanGeometry = { kind: 'polygon', points: [[0, 0], [1, 0], [1, 1], [0, 1]] }
  let dims: TankVolumeCardModel['plan']['dims'] = {}
  let planCaption = ''
  let frontWidthCm = cm.l ?? cm.d ?? cm.r ?? cm.a ?? cm.l1 ?? heightCm
  let seams: number[] = []
  let primaryDims = ''
  let secondaryDims = ''

  switch (shape) {
    case 'chu-nhat': {
      rawPlanAspect = cm.l! / cm.w!
      dims = { top: `${disp(cm.l!)} ${u}`, right: `${disp(cm.w!)} ${u}` }
      planCaption = ct('Đáy {l} × {w} {unit} ({area} {areaUnit})', { l: disp(cm.l!), w: disp(cm.w!), unit: u, area: areaDisp, areaUnit })
      primaryDims = `${disp(cm.l!)} × ${disp(cm.w!)} × ${disp(cm.h!)} ${u}`
      break
    }
    case 'lap-phuong': {
      rawPlanAspect = 1
      dims = { top: `${disp(cm.l!)} ${u}`, right: `${disp(cm.l!)} ${u}` }
      planCaption = ct('Đáy {l} × {w} {unit} ({area} {areaUnit})', { l: disp(cm.l!), w: disp(cm.l!), unit: u, area: areaDisp, areaUnit })
      primaryDims = `${disp(cm.l!)} × ${disp(cm.l!)} × ${disp(cm.l!)} ${u}`
      break
    }
    case 'luc-giac': {
      rawPlanAspect = cm.l! / cm.w!
      const dx = clamp((cm.l! - cm.f!) / (2 * cm.l!), 0.06, 0.44)
      geometry = { kind: 'polygon', points: [[dx, 0], [1 - dx, 0], [1, 0.5], [1 - dx, 1], [dx, 1], [0, 0.5]] }
      dims = { top: `${disp(cm.l!)} ${u}`, right: `${disp(cm.w!)} ${u}`, bottom: `${disp(cm.f!)} ${u}`, bottomSpan: [dx, 1 - dx] }
      planCaption = `${ct('Kính trước')} ${disp(cm.f!)} ${u} · ${areaDisp} ${areaUnit}`
      seams = [dx, 1 - dx]
      primaryDims = `${disp(cm.l!)} × ${disp(cm.w!)} × ${disp(cm.h!)} ${u}`
      secondaryDims = `${ct('Kính trước')} ${disp(cm.f!)} ${u}`
      break
    }
    case 'bat-giac': {
      rawPlanAspect = cm.l! / cm.w!
      const dx = clamp((cm.l! - cm.f!) / (2 * cm.l!), 0.06, 0.42)
      const dy = clamp((cm.w! - cm.e!) / (2 * cm.w!), 0.06, 0.42)
      geometry = { kind: 'polygon', points: [[dx, 0], [1 - dx, 0], [1, dy], [1, 1 - dy], [1 - dx, 1], [dx, 1], [0, 1 - dy], [0, dy]] }
      dims = { top: `${disp(cm.l!)} ${u}`, right: `${disp(cm.w!)} ${u}`, bottom: `${disp(cm.f!)} ${u}`, bottomSpan: [dx, 1 - dx], left: `${disp(cm.e!)}`, leftSpan: [dy, 1 - dy] }
      planCaption = `${ct('Kính hông')} ${disp(cm.e!)} ${u} · ${ct('Kính trước')} ${disp(cm.f!)} ${u}`
      seams = [dx, 1 - dx]
      primaryDims = `${disp(cm.l!)} × ${disp(cm.w!)} × ${disp(cm.h!)} ${u}`
      secondaryDims = `${ct('Kính trước')} ${disp(cm.f!)} ${u} · ${ct('Kính hông')} ${disp(cm.e!)} ${u}`
      break
    }
    case 'luc-giac-lung': {
      wallBacked = true
      rawPlanAspect = cm.l! / cm.w!
      const dx = clamp((cm.l! - cm.f!) / (2 * cm.l!), 0.06, 0.44)
      const ey = clamp(cm.e! / cm.w!, 0.08, 0.92)
      geometry = { kind: 'polygon', points: [[0, 0], [1, 0], [1, ey], [1 - dx, 1], [dx, 1], [0, ey]] }
      dims = { top: `${disp(cm.l!)} ${u}`, right: `${disp(cm.w!)} ${u}`, bottom: `${disp(cm.f!)} ${u}`, bottomSpan: [dx, 1 - dx], left: `${disp(cm.e!)}`, leftSpan: [0, ey] }
      planCaption = `${ct('Kính hông')} ${disp(cm.e!)} ${u} · ${ct('Kính trước')} ${disp(cm.f!)} ${u}`
      seams = [dx, 1 - dx]
      primaryDims = `${disp(cm.l!)} × ${disp(cm.w!)} × ${disp(cm.h!)} ${u}`
      secondaryDims = `${ct('Kính trước')} ${disp(cm.f!)} ${u} · ${ct('Kính hông')} ${disp(cm.e!)} ${u}`
      break
    }
    case 'tru': {
      rawPlanAspect = 1
      geometry = { kind: 'circle' }
      dims = { top: `Ø ${disp(cm.d!)} ${u}` }
      planCaption = `${ct('Đường kính')} ${disp(cm.d!)} ${u} (${areaDisp} ${areaUnit})`
      primaryDims = `Ø ${disp(cm.d!)} × ${disp(cm.h!)} ${u}`
      secondaryDims = `${ct('Đường kính')} ${disp(cm.d!)} ${u} · ${ct('Cao')} ${disp(cm.h!)} ${u}`
      break
    }
    case 'nua-tru': {
      wallBacked = true
      rawPlanAspect = 2
      geometry = { kind: 'semicircle' }
      dims = { top: `${disp(cm.d!)} ${u}` }
      planCaption = `${ct('Dài (lưng phẳng)')} ${disp(cm.d!)} ${u} (${areaDisp} ${areaUnit})`
      primaryDims = `${disp(cm.d!)} × ${disp(cm.h!)} ${u}`
      secondaryDims = `${ct('Dài (lưng phẳng)')} ${disp(cm.d!)} ${u}`
      break
    }
    case 'goc-tron': {
      wallBacked = true
      rawPlanAspect = 1
      geometry = { kind: 'quarter-circle' }
      dims = { top: `${disp(cm.r!)} ${u}`, left: `${disp(cm.r!)} ${u}` }
      planCaption = `${ct('Cạnh áp tường')} ${disp(cm.r!)} ${u} (${areaDisp} ${areaUnit})`
      primaryDims = `${disp(cm.r!)} × ${disp(cm.r!)} × ${disp(cm.h!)} ${u}`
      secondaryDims = `${ct('Cạnh áp tường')} ${disp(cm.r!)} ${u}`
      break
    }
    case 'elip': {
      rawPlanAspect = cm.l! / cm.w!
      geometry = { kind: 'ellipse' }
      dims = { top: `${disp(cm.l!)} ${u}`, right: `${disp(cm.w!)} ${u}` }
      planCaption = ct('Đáy {l} × {w} {unit} ({area} {areaUnit})', { l: disp(cm.l!), w: disp(cm.w!), unit: u, area: areaDisp, areaUnit })
      primaryDims = `${disp(cm.l!)} × ${disp(cm.w!)} × ${disp(cm.h!)} ${u}`
      secondaryDims = `${ct('Dài')} ${disp(cm.l!)} ${u} · ${ct('Rộng')} ${disp(cm.w!)} ${u}`
      break
    }
    case 'goc-ngu-giac': {
      wallBacked = true
      rawPlanAspect = 1
      const br = clamp(cm.b! / cm.a!, 0.08, 0.92)
      geometry = { kind: 'polygon', points: [[0, 0], [1, 0], [1, br], [br, 1], [0, 1]] }
      dims = { top: `${disp(cm.a!)} ${u}`, left: `${disp(cm.a!)} ${u}`, right: `${disp(cm.b!)} ${u}`, rightSpan: [0, br] }
      planCaption = `${ct('Cạnh áp tường')} ${disp(cm.a!)} ${u} · ${ct('Cạnh ngắn')} ${disp(cm.b!)} ${u}`
      seams = [br]
      primaryDims = `${disp(cm.a!)} × ${disp(cm.a!)} × ${disp(cm.h!)} ${u}`
      secondaryDims = `${ct('Cạnh áp tường')} ${disp(cm.a!)} ${u} · ${ct('Cạnh ngắn')} ${disp(cm.b!)} ${u}`
      break
    }
    case 'chu-l': {
      wallBacked = true
      rawPlanAspect = cm.l1! / cm.l2!
      const rx = clamp(cm.w2! / cm.l1!, 0.1, 0.9)
      const ry = clamp(cm.w1! / cm.l2!, 0.1, 0.9)
      geometry = { kind: 'polygon', points: [[0, 0], [1, 0], [1, ry], [rx, ry], [rx, 1], [0, 1]] }
      dims = { top: `${disp(cm.l1!)} ${u}`, left: `${disp(cm.l2!)} ${u}`, right: `${disp(cm.w1!)}`, rightSpan: [0, ry], bottom: `${disp(cm.w2!)}`, bottomSpan: [0, rx] }
      planCaption = `${disp(cm.l1!)} × ${disp(cm.w1!)} · ${disp(cm.l2!)} × ${disp(cm.w2!)} ${u} (${areaDisp} ${areaUnit})`
      primaryDims = `${disp(cm.l1!)} × ${disp(cm.l2!)} × ${disp(cm.h!)} ${u}`
      secondaryDims = `${ct('Rộng nhánh 1')}: ${disp(cm.w1!)} ${u} · ${ct('Rộng nhánh 2')}: ${disp(cm.w2!)} ${u}`
      break
    }
    case 'goc-tam-giac': {
      wallBacked = true
      rawPlanAspect = cm.a! / cm.b!
      geometry = { kind: 'polygon', points: [[0, 0], [1, 0], [0, 1]] }
      dims = { top: `${disp(cm.a!)} ${u}`, left: `${disp(cm.b!)} ${u}` }
      planCaption = `${ct('Cạnh 1')}: ${disp(cm.a!)} · ${ct('Cạnh 2')}: ${disp(cm.b!)} ${u} (${areaDisp} ${areaUnit})`
      primaryDims = `${disp(cm.a!)} × ${disp(cm.b!)} × ${disp(cm.h!)} ${u}`
      secondaryDims = `${ct('Cạnh 1')}: ${disp(cm.a!)} ${u} · ${ct('Cạnh 2')}: ${disp(cm.b!)} ${u}`
      break
    }
  }

  const hasCustomFill = fillCm !== undefined
  const waterRounded = fmt(Math.round(water), 0)
  let metrics: MetricCardModel[]
  if (box) {
    const [lCm, wCm, hCm] = shape === 'lap-phuong' ? [cm.l!, cm.l!, cm.l!] : [cm.l!, cm.w!, cm.h!]
    const glass = glassThickness(Math.max(lCm, wCm), fillCm ?? hCm)
    if (glass.order !== null) {
      const glassMass = glassKg(lCm, wCm, hCm, glass.order)
      // Matches the-tich-be.astro:38 ready-made table weight formula.
      const totalKg = Math.round((water + glassMass + v.litres * 0.15 * 1.6) / 5) * 5
      metrics = [
        {
          kicker: ct('Nước thực tế'),
          value: ct('~{n} lít', { n: waterRounded }),
          sub: ct('~{n} kg nước · 85% sau nền & đá lũa', { n: waterRounded }),
        },
        {
          kicker: ct('Kính đề xuất'),
          value: `${glass.order} mm`,
          sub: ct('Tối thiểu {min} mm · Kính ~{kg} kg', { min: fmt(glass.min, 1), kg: fmt(Math.round(glassMass), 0) }),
        },
        {
          kicker: ct('Nặng khi đầy'),
          value: ct('~{n} kg', { n: fmt(totalKg, 0) }),
          sub: ct('Nước, kính & ~15% nền (chưa tủ)'),
        },
      ]
    } else {
      metrics = [
        {
          kicker: ct('Nước thực tế'),
          value: ct('~{n} lít', { n: waterRounded }),
          sub: ct('~{n} kg nước · 85% sau nền & đá lũa', { n: waterRounded }),
        },
        {
          kicker: ct('Kính đề xuất'),
          value: '> 19 mm',
          sub: ct('Tối thiểu {min} mm · Để thợ tính', { min: fmt(glass.min, 1) }),
          warn: true,
        },
        {
          kicker: ct('Kích thước lòng bể'),
          value: primaryDims,
          sub: ct('Cần kính dán nhiều lớp hoặc giằng'),
        },
      ]
    }
  } else {
    metrics = [
      {
        kicker: ct('Nước thực tế'),
        value: ct('~{n} lít', { n: waterRounded }),
        sub: ct('~{n} kg nước · 85% sau nền, đá lũa và chừa mép', { n: waterRounded }),
      },
      {
        kicker: ct('Kích thước lòng bể'),
        value: primaryDims,
        sub: secondaryDims || shapeName,
      },
    ]
  }

  return {
    lang,
    kicker: ct('Thể tích bể cá'),
    shapeName,
    footerPath: cleanSharePath(pathname),
    footerTagline: ct('Cẩm nang cá cảnh & thủy sinh'),
    plan: {
      title: wallBacked ? ct('Mặt bằng (lưng áp tường ở trên)') : ct('Mặt bằng (nhìn từ trên)'),
      wallBacked,
      aspect: clamp(rawPlanAspect, 0.25, 4.0),
      geometry,
      dims,
      caption: planCaption,
    },
    elevation: {
      title: hasCustomFill ? ct('Mặt đứng (mực nước)') : ct('Mặt đứng (đầy bể)'),
      aspect: clamp(frontWidthCm / heightCm, 0.35, 2.5),
      fillFraction: hasCustomFill ? clamp(fillCm! / heightCm, 0.04, 0.98) : 0.94,
      hasCustomFill,
      ...(hasCustomFill ? { fillLabel: `${disp(fillCm!)} ${u}` } : {}),
      heightLabel: ct('Cao {h} {unit}', { h: disp(heightCm), unit: u }).replace(/ (\S+)$/, '\u00a0$1'),
      caption: hasCustomFill
        ? ct('Mực nước {fill} / {h} {unit}', { fill: disp(fillCm!), h: disp(heightCm), unit: u })
        : ct('Mực nước đầy ({h} {unit})', { h: disp(heightCm), unit: u }),
      seams,
    },
    heroLitres: ct('{n} lít', { n: fmt(v.litres, 1) }),
    heroGallons: `(${ct('{n} gallon Mỹ', { n: fmt(v.gallons, 1) })})`,
    heroSecondary: hasCustomFill
      ? ct('Tới mực nước {fill} {unit}: {litres} lít', { fill: disp(fillCm!), unit: u, litres: fmt(v.filled!, 1) })
      : ct('{shape} · Diện tích đáy {area} {areaUnit}', { shape: shapeName, area: areaDisp, areaUnit }),
    heroSecondaryAccent: hasCustomFill,
    metrics,
    disclaimer: box
      ? ct('Đo lòng bể (trừ độ dày kính) · Kính thường (kính nổi), hệ số an toàn 3,8.')
      : ct('Đo lòng bể (trừ độ dày kính) · Bể không phải hình hộp cần hỏi thợ về độ dày kính.'),
  }
}
