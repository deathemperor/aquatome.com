import {
  buildTankMatesCardModel,
  buildTankVolumeCardModel,
  computeTankMatesVerticalLayout,
  ellipsize,
  tankMatesFilename,
  tankVolumeFilename,
  wrapLines,
  type TankMatesCardInput,
  type TankMatesCardModel,
  type TankVolumeCardInput,
  type TankVolumeCardModel,
} from './setup-share-model'

export type RenderedShareImage = { blob: Blob; filename: string }

const SIZE = 1080
const PAD_X = 48
const MEASURE = SIZE - PAD_X * 2 // 984
const PAD_TOP = 44
const HEADER_H = 68
const FOOTER_H = 58
const PAD_BOTTOM = 36
const FOOTER_TOP = SIZE - PAD_BOTTOM - FOOTER_H // 986
const GAP = 22

const C = {
  paper: '#f3eee3',
  plate: '#fbf8f1',
  rule: '#d9d0bd',
  divider: '#e7e0cf',
  ink: '#1d2a22',
  inkSoft: '#4d5a52',
  inkFaint: '#5f6b63',
  blackwater: '#0a1a1d',
  teal: '#1d5b60',
  moss: '#2f6b4f',
  mossFill: 'rgba(47, 107, 79, 0.09)',
  mossBorder: 'rgba(47, 107, 79, 0.36)',
  fullBar: '#c9a227',
  fullText: '#7d5b04',
  cardinal: '#a0522d',
  cardinalFill: 'rgba(160, 82, 45, 0.09)',
  cardinalBorder: 'rgba(160, 82, 45, 0.38)',
  cardinalParamBorder: 'rgba(160, 82, 45, 0.42)',
  unsureFill: 'rgba(77, 90, 82, 0.08)',
  waterFill: 'rgba(29, 91, 96, 0.16)',
  planTint: 'rgba(29, 91, 96, 0.08)',
  substrate: 'rgba(160, 126, 76, 0.22)',
  grid: 'rgba(29, 42, 34, 0.05)',
  seam: 'rgba(29, 42, 34, 0.35)',
  trackBg: 'rgba(29, 42, 34, 0.08)',
} as const

const DISPLAY = "'Newsreader Variable', Georgia, 'Noto Serif Thai', 'Noto Sans Thai', Thonburi, 'Leelawadee UI', serif"
const TH_DISPLAY = "'Noto Sans Thai', Thonburi, 'Leelawadee UI', 'Be Vietnam Pro', system-ui, sans-serif"
const SANS = "'Be Vietnam Pro', 'Noto Sans Thai', Thonburi, 'Leelawadee UI', system-ui, sans-serif"

const displayFont = (size: number, lang = 'vi', weight: 700 = 700, style: 'normal' | 'italic' = 'normal') => `${style} ${weight} ${size}px ${lang === 'th' ? TH_DISPLAY : DISPLAY}`
const sansFont = (size: number, weight: 400 | 500 | 600 = 400, style: 'normal' | 'italic' = 'normal') => `${style} ${weight} ${size}px ${SANS}`

function rrect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rad = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + rad, y)
  ctx.arcTo(x + w, y, x + w, y + h, rad)
  ctx.arcTo(x + w, y + h, x, y + h, rad)
  ctx.arcTo(x, y + h, x, y, rad)
  ctx.arcTo(x, y, x + w, y, rad)
  ctx.closePath()
}

function fillStrokeRRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fill: string,
  stroke?: string,
  lineWidth = 1,
) {
  rrect(ctx, x, y, w, h, r)
  ctx.fillStyle = fill
  ctx.fill()
  if (stroke) {
    ctx.strokeStyle = stroke
    ctx.lineWidth = lineWidth
    ctx.stroke()
  }
}

function fitFontSize(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  makeFont: (size: number) => string,
  startSize: number,
  minSize: number,
): number {
  let size = startSize
  while (size > minSize) {
    ctx.font = makeFont(size)
    if (ctx.measureText(text).width <= maxWidth) return size
    size -= 1
  }
  ctx.font = makeFont(minSize)
  return minSize
}

/** Measure/draw uppercase tracked kickers safely: never split Thai clusters that carry combining marks. */
function drawKicker(
  ctx: CanvasRenderingContext2D,
  raw: string,
  x: number,
  y: number,
  lang: string,
  align: 'left' | 'right',
  maxWidth?: number,
) {
  const text = lang === 'th' ? raw : raw.toLocaleUpperCase(lang || 'vi')
  const useTracking = lang !== 'th' && 'letterSpacing' in ctx
  ctx.save()
  ctx.textBaseline = 'alphabetic'
  ctx.textAlign = align
  if (useTracking) (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = '0.07em'
  const out = maxWidth ? ellipsize(text, maxWidth, s => ctx.measureText(s).width, lang) : text
  ctx.fillText(out, x, y)
  ctx.restore()
}

let cachedMark: HTMLImageElement | undefined

async function loadMark(): Promise<HTMLImageElement | null> {
  if (cachedMark) return cachedMark
  try {
    const img = await new Promise<HTMLImageElement | null>(resolve => {
      const el = new Image()
      const timer = setTimeout(() => resolve(null), 600)
      el.onload = () => { clearTimeout(timer); resolve(el.naturalWidth > 0 ? el : null) }
      el.onerror = () => { clearTimeout(timer); resolve(null) }
      el.src = '/favicon.png'
    })
    if (img) cachedMark = img
    return img
  } catch {
    return null
  }
}

function drawFallbackMark(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
  fillStrokeRRect(ctx, x, y, size, size, 12, C.teal)
  ctx.save()
  ctx.translate(x + size / 2, y + size / 2)
  ctx.fillStyle = C.paper
  ctx.beginPath()
  ctx.moveTo(-14, 0)
  ctx.quadraticCurveTo(-2, -12, 10, -2)
  ctx.lineTo(16, -8)
  ctx.lineTo(16, 8)
  ctx.lineTo(10, 2)
  ctx.quadraticCurveTo(-2, 12, -14, 0)
  ctx.closePath()
  ctx.fill()
  ctx.fillStyle = C.teal
  ctx.beginPath()
  ctx.arc(-6, -1.5, 2.2, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}

async function waitForFonts() {
  if (typeof document === 'undefined' || !document.fonts?.ready) return
  await Promise.race([
    document.fonts.ready,
    new Promise<void>(resolve => setTimeout(resolve, 400)),
  ])
}

function drawFrame(
  ctx: CanvasRenderingContext2D,
  mark: HTMLImageElement | null,
  lang: string,
  kicker: string,
  footerPath: string,
  footerTagline: string,
  shapePill?: string,
) {
  // Paper ground + 1px inset border.
  ctx.fillStyle = C.paper
  ctx.fillRect(0, 0, SIZE, SIZE)
  ctx.strokeStyle = C.rule
  ctx.lineWidth = 1
  ctx.strokeRect(0.5, 0.5, SIZE - 1, SIZE - 1)

  // Header: mark + AquaTome wordmark left, kicker (+ optional shape pill) right.
  const markSize = 48
  const markY = PAD_TOP
  if (mark) {
    ctx.save()
    rrect(ctx, PAD_X, markY, markSize, markSize, 12)
    ctx.clip()
    ctx.drawImage(mark, PAD_X, markY, markSize, markSize)
    ctx.restore()
  } else {
    drawFallbackMark(ctx, PAD_X, markY, markSize)
  }

  const wordY = markY + 37
  ctx.textBaseline = 'alphabetic'
  ctx.textAlign = 'left'
  ctx.font = displayFont(38)
  ctx.fillStyle = C.blackwater
  ctx.fillText('Aqua', PAD_X + markSize + 14, wordY)
  const aquaW = ctx.measureText('Aqua').width
  ctx.fillStyle = C.teal
  ctx.fillText('Tome', PAD_X + markSize + 14 + aquaW, wordY)
  const wordEndX = PAD_X + markSize + 14 + aquaW + ctx.measureText('Tome').width

  let rightEdge = PAD_X + MEASURE
  if (shapePill) {
    ctx.font = sansFont(18, 600)
    const pillPadX = 16
    const maxPillW = Math.min(300, rightEdge - wordEndX - 180)
    const label = ellipsize(shapePill, Math.max(80, maxPillW - pillPadX * 2), s => ctx.measureText(s).width, lang)
    const pillW = Math.ceil(ctx.measureText(label).width) + pillPadX * 2
    const pillH = 38
    const pillX = rightEdge - pillW
    const pillY = markY + 5
    fillStrokeRRect(ctx, pillX, pillY, pillW, pillH, 19, C.plate, C.rule, 1)
    ctx.fillStyle = C.ink
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(label, pillX + pillW / 2, pillY + pillH / 2 + 1)
    rightEdge = pillX - 14
  }

  ctx.font = sansFont(18, 600)
  ctx.fillStyle = C.inkSoft
  const maxKickerW = Math.max(120, rightEdge - wordEndX - 20)
  drawKicker(ctx, kicker, rightEdge, markY + 31, lang, 'right', maxKickerW)

  // Header bottom rule.
  const headerRuleY = PAD_TOP + HEADER_H
  ctx.strokeStyle = C.rule
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(PAD_X, headerRuleY + 0.5)
  ctx.lineTo(PAD_X + MEASURE, headerRuleY + 0.5)
  ctx.stroke()

  // Footer top rule + clean path left + handbook descriptor right.
  ctx.strokeStyle = C.rule
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(PAD_X, FOOTER_TOP + 0.5)
  ctx.lineTo(PAD_X + MEASURE, FOOTER_TOP + 0.5)
  ctx.stroke()

  const footerY = FOOTER_TOP + 38
  ctx.textBaseline = 'alphabetic'
  ctx.font = sansFont(20, 400)
  ctx.fillStyle = C.inkFaint
  ctx.textAlign = 'right'
  const tagText = ellipsize(footerTagline, MEASURE * 0.45, s => ctx.measureText(s).width, lang)
  const tagW = ctx.measureText(tagText).width
  ctx.fillText(tagText, PAD_X + MEASURE, footerY)

  ctx.font = sansFont(22, 600)
  ctx.fillStyle = C.moss
  ctx.textAlign = 'left'
  const pathText = ellipsize(footerPath, MEASURE - tagW - 24, s => ctx.measureText(s).width, lang)
  ctx.fillText(pathText, PAD_X, footerY)
}

function drawVerdictIcon(ctx: CanvasRenderingContext2D, tone: TankMatesCardModel['verdict']['tone'], cx: number, cy: number, color: string) {
  ctx.save()
  ctx.strokeStyle = color
  ctx.fillStyle = color
  ctx.lineWidth = 2.6
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'

  if (tone === 'yes') {
    ctx.beginPath()
    ctx.arc(cx, cy, 13, 0, Math.PI * 2)
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(cx - 5.5, cy + 0.5)
    ctx.lineTo(cx - 1.5, cy + 4.5)
    ctx.lineTo(cx + 6, cy - 4)
    ctx.stroke()
  } else if (tone === 'no') {
    ctx.beginPath()
    ctx.arc(cx, cy, 13, 0, Math.PI * 2)
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(cx - 4.8, cy - 4.8)
    ctx.lineTo(cx + 4.8, cy + 4.8)
    ctx.moveTo(cx + 4.8, cy - 4.8)
    ctx.lineTo(cx - 4.8, cy + 4.8)
    ctx.stroke()
  } else if (tone === 'care') {
    ctx.beginPath()
    ctx.moveTo(cx, cy - 12.5)
    ctx.lineTo(cx - 13.5, cy + 11)
    ctx.lineTo(cx + 13.5, cy + 11)
    ctx.closePath()
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(cx, cy - 4)
    ctx.lineTo(cx, cy + 3)
    ctx.stroke()
    ctx.beginPath()
    ctx.arc(cx, cy + 7.2, 1.4, 0, Math.PI * 2)
    ctx.fill()
  } else if (tone === 'unsure') {
    ctx.beginPath()
    ctx.arc(cx, cy, 13, 0, Math.PI * 2)
    ctx.stroke()
    ctx.beginPath()
    ctx.arc(cx, cy - 2.8, 3.6, Math.PI, Math.PI * 0.2, false)
    ctx.lineTo(cx, cy + 2.8)
    ctx.stroke()
    ctx.beginPath()
    ctx.arc(cx, cy + 7, 1.4, 0, Math.PI * 2)
    ctx.fill()
  } else {
    // Fish silhouette matching FISH icon on nuoi-chung.astro.
    ctx.beginPath()
    ctx.moveTo(cx - 14, cy)
    ctx.quadraticCurveTo(cx - 2, cy - 10, cx + 8, cy)
    ctx.quadraticCurveTo(cx - 2, cy + 10, cx - 14, cy)
    ctx.moveTo(cx + 8, cy)
    ctx.lineTo(cx + 14, cy - 5.5)
    ctx.lineTo(cx + 14, cy + 5.5)
    ctx.closePath()
    ctx.stroke()
    ctx.beginPath()
    ctx.arc(cx - 7, cy - 1.2, 1.6, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.restore()
}

function drawTankMatesCard(ctx: CanvasRenderingContext2D, m: TankMatesCardModel, mark: HTMLImageElement | null) {
  drawFrame(ctx, mark, m.lang, m.kicker, m.footerPath, m.footerTagline)

  // Measure verdict & stocking line counts up front so dense 6-species cards compact spacing cleanly.
  const vStyle = m.verdict.tone === 'yes'
    ? { fill: C.mossFill, border: C.mossBorder, head: C.moss, icon: C.moss }
    : m.verdict.tone === 'no' || m.verdict.tone === 'care'
      ? { fill: C.cardinalFill, border: C.cardinalBorder, head: C.cardinal, icon: C.cardinal }
      : m.verdict.tone === 'unsure'
        ? { fill: C.unsureFill, border: C.rule, head: C.ink, icon: C.inkSoft }
        : { fill: C.plate, border: C.rule, head: C.ink, icon: C.teal }

  const vPadX = 28
  const textX = PAD_X + vPadX + 32 + 14
  const textMaxW = PAD_X + MEASURE - vPadX - textX

  ctx.font = displayFont(31, m.lang)
  const headLines = wrapLines(m.verdict.head, textMaxW, s => ctx.measureText(s).width, m.lang, 2)

  ctx.font = sansFont(21, 400)
  const bodyLines: { text: string; suffix?: string }[] = []
  if (m.verdict.tone === 'yes' || m.verdict.tone === 'single') {
    for (const l of wrapLines(m.verdict.bullets[0] ?? '', textMaxW, s => ctx.measureText(s).width, m.lang, 2)) {
      bodyLines.push({ text: l })
    }
  } else {
    const bulletCount = m.verdict.bullets.length
    if (bulletCount === 1) {
      for (const l of wrapLines(`• ${m.verdict.bullets[0]!}`, textMaxW, s => ctx.measureText(s).width, m.lang, 2)) {
        bodyLines.push({ text: l })
      }
    } else if (bulletCount >= 2) {
      bodyLines.push({ text: ellipsize(`• ${m.verdict.bullets[0]!}`, textMaxW, s => ctx.measureText(s).width, m.lang, { wordBoundary: true }) })
      const suffix = m.verdict.moreSuffix ? ` ${m.verdict.moreSuffix}` : ''
      const suffixW = suffix ? ctx.measureText(suffix).width : 0
      const line2 = ellipsize(`• ${m.verdict.bullets[1]!}`, Math.max(120, textMaxW - suffixW), s => ctx.measureText(s).width, m.lang, { wordBoundary: true })
      bodyLines.push({ text: line2, ...(suffix ? { suffix } : {}) })
    }
  }

  const hasMissingNote = m.params.some(p => p.missingNote)
  const stPadX = 26
  const innerW = MEASURE - stPadX * 2
  let metaLines: string[] = []
  if (m.stocking.kind === 'meter') {
    const st = m.stocking
    const metaText = st.warnings.length
      ? st.warnings.join(' · ')
      : st.filterPrefix
        ? `${st.filterPrefix} · ${st.advice}`
        : st.advice
    ctx.font = sansFont(19, 400)
    metaLines = wrapLines(metaText, innerW, s => ctx.measureText(s).width, m.lang, 2)
  }

  const L = computeTankMatesVerticalLayout({
    headLines: headLines.length,
    bodyLines: bodyLines.length,
    hasMissingNote,
    stockingKind: m.stocking.kind,
    metaLines: metaLines.length,
    rosterLayout: m.rosterLayout,
    rosterCount: m.roster.length,
    hasFootnote: Boolean(m.singleFootnote),
  })

  let y = PAD_TOP + HEADER_H + L.secGap

  // 1. Verdict banner.
  fillStrokeRRect(ctx, PAD_X, y, MEASURE, L.vHeight, 20, vStyle.fill, vStyle.border, 1.5)
  drawVerdictIcon(ctx, m.verdict.tone, PAD_X + vPadX + 16, y + L.vPadY + 18, vStyle.icon)

  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  ctx.font = displayFont(31, m.lang)
  ctx.fillStyle = vStyle.head
  headLines.forEach((line, i) => ctx.fillText(line, textX, y + L.vPadY + 28 + i * L.headLineH))

  ctx.font = sansFont(21, 400)
  const bodyStartY = y + L.vPadY + headLines.length * L.headLineH + (L.compact ? 25 : 28)
  bodyLines.forEach((line, i) => {
    const ly = bodyStartY + i * L.bodyLineH
    ctx.fillStyle = C.ink
    ctx.fillText(line.text, textX, ly)
    if (line.suffix) {
      const w = ctx.measureText(line.text).width
      ctx.fillStyle = C.inkFaint
      ctx.fillText(line.suffix, textX + w, ly)
    }
  })

  y += L.vHeight + L.secGap

  // 2. Shared water parameters strip (3 equal cards).
  const pGap = 16
  const pW = (MEASURE - pGap * 2) / 3
  const pH = L.pH

  m.params.forEach((p, idx) => {
    const px = PAD_X + idx * (pW + pGap)
    const border = p.state === 'conflict' ? C.cardinalParamBorder : C.rule
    fillStrokeRRect(ctx, px, y, pW, pH, 16, C.plate, border, p.state === 'conflict' ? 1.5 : 1)

    ctx.font = sansFont(16, 600)
    ctx.fillStyle = C.inkFaint
    drawKicker(ctx, p.label, px + 22, y + (L.compact ? 32 : 36), m.lang, 'left', pW - 44)

    const valColor = p.state === 'ok' ? C.moss : p.state === 'conflict' ? C.cardinal : C.inkFaint
    fitFontSize(ctx, p.value, pW - 44, s => sansFont(s, 600), 28, 20)
    ctx.fillStyle = valColor
    ctx.textAlign = 'left'
    ctx.textBaseline = 'alphabetic'
    ctx.fillText(p.value, px + 22, y + (L.compact ? 70 : 78))

    if (p.missingNote) {
      ctx.font = sansFont(17, 400)
      ctx.fillStyle = C.inkFaint
      ctx.fillText(ellipsize(p.missingNote, pW - 44, s => ctx.measureText(s).width, m.lang), px + 22, y + (L.compact ? 98 : 106))
    }
  })

  y += pH + L.secGap

  // 3. Stocking meter panel.
  if (m.stocking.kind === 'note') {
    const stH = L.stH
    fillStrokeRRect(ctx, PAD_X, y, MEASURE, stH, 20, C.plate, C.rule, 1)
    ctx.font = sansFont(21, 400)
    ctx.fillStyle = C.inkFaint
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    ctx.fillText(ellipsize(m.stocking.text, MEASURE - 52, s => ctx.measureText(s).width, m.lang), PAD_X + 26, y + stH / 2 + 1)
    y += stH + L.secGap
  } else {
    const st = m.stocking
    const stH = L.stH

    fillStrokeRRect(ctx, PAD_X, y, MEASURE, stH, 20, C.plate, C.rule, 1)

    const toneColor = st.level === 'over' ? C.cardinal : st.level === 'full' ? C.fullText : C.moss
    const barColor = st.level === 'over' ? C.cardinal : st.level === 'full' ? C.fullBar : C.moss

    ctx.textBaseline = 'alphabetic'
    ctx.font = sansFont(27, 600)
    ctx.fillStyle = toneColor
    ctx.textAlign = 'left'
    const headStr = ellipsize(st.headline, innerW * 0.52, s => ctx.measureText(s).width, m.lang)
    const headW = ctx.measureText(headStr).width
    ctx.fillText(headStr, PAD_X + stPadX, y + L.stPadY + (L.compact ? 22 : 24))

    ctx.font = sansFont(20, 400)
    ctx.fillStyle = C.inkSoft
    ctx.textAlign = 'right'
    const sumStr = ellipsize(st.tankSummary, innerW - headW - 20, s => ctx.measureText(s).width, m.lang)
    ctx.fillText(sumStr, PAD_X + MEASURE - stPadX, y + L.stPadY + (L.compact ? 21 : 23))

    // Meter bar + 100% benchmark tick at 66.67%.
    const trackX = PAD_X + stPadX
    const trackY = y + L.stPadY + L.trackOffset
    const trackH = L.trackH
    fillStrokeRRect(ctx, trackX, trackY, innerW, trackH, trackH / 2, C.trackBg, C.rule, 1)

    const fillW = st.fillRatio > 0 ? Math.max(trackH, innerW * st.fillRatio) : 0
    if (fillW > 0) {
      fillStrokeRRect(ctx, trackX, trackY, Math.min(innerW, fillW), trackH, trackH / 2, barColor)
    }

    const tickX = trackX + innerW * (2 / 3)
    ctx.fillStyle = C.ink
    ctx.fillRect(Math.round(tickX - 2), trackY - 4, 4, trackH + 8)
    ctx.font = sansFont(15, 500)
    ctx.fillStyle = C.inkSoft
    ctx.textAlign = 'center'
    ctx.textBaseline = 'alphabetic'
    ctx.fillText('100%', tickX, trackY + trackH + L.tickLabelOffset)

    // Meta line(s).
    const metaY = trackY + trackH + L.metaOffset
    ctx.font = sansFont(19, 400)
    ctx.textAlign = 'left'
    if (st.warnings.length) {
      ctx.fillStyle = C.cardinal
      metaLines.forEach((line, i) => ctx.fillText(line, trackX, metaY + i * L.metaLineH))
    } else if (st.filterPrefix && metaLines.length > 0 && metaLines[0]!.startsWith(st.filterPrefix)) {
      ctx.fillStyle = st.filterWarn ? C.cardinal : C.inkSoft
      ctx.fillText(st.filterPrefix, trackX, metaY)
      const pw = ctx.measureText(st.filterPrefix).width
      ctx.fillStyle = C.inkSoft
      const tail0 = metaLines[0]!.slice(st.filterPrefix.length)
      if (tail0) ctx.fillText(tail0, trackX + pw, metaY)
      for (let i = 1; i < metaLines.length; i++) ctx.fillText(metaLines[i]!, trackX, metaY + i * L.metaLineH)
    } else {
      ctx.fillStyle = C.inkSoft
      metaLines.forEach((line, i) => ctx.fillText(line, trackX, metaY + i * L.metaLineH))
    }

    y += stH + L.secGap
  }

  // 4. Chosen species roster.
  ctx.font = sansFont(17, 600)
  ctx.fillStyle = C.inkFaint
  drawKicker(ctx, m.rosterHeading, PAD_X, y + 17, m.lang, 'left', MEASURE * 0.7)

  ctx.font = sansFont(20, 500)
  ctx.fillStyle = C.inkSoft
  ctx.textAlign = 'right'
  ctx.textBaseline = 'alphabetic'
  ctx.fillText(m.rosterTotalLabel, PAD_X + MEASURE, y + 17)

  y += L.rosterHeadH

  if (m.rosterLayout === 'list') {
    const rowH = L.cellH
    const plateH = rowH * m.roster.length
    fillStrokeRRect(ctx, PAD_X, y, MEASURE, plateH, 20, C.plate, C.rule, 1)

    m.roster.forEach((entry, idx) => {
      const ry = y + idx * rowH
      if (idx > 0) {
        ctx.strokeStyle = C.divider
        ctx.lineWidth = 1
        ctx.beginPath()
        ctx.moveTo(PAD_X + 24, ry + 0.5)
        ctx.lineTo(PAD_X + MEASURE - 24, ry + 0.5)
        ctx.stroke()
      }

      // Count pill right.
      ctx.font = sansFont(22, 600)
      const pillW = Math.max(66, Math.ceil(ctx.measureText(entry.countLabel).width) + 28)
      const pillH = 40
      const pillX = PAD_X + MEASURE - 24 - pillW
      const pillY = ry + Math.round((rowH - pillH) / 2)
      fillStrokeRRect(ctx, pillX, pillY, pillW, pillH, 14, C.paper, C.divider, 1)
      ctx.fillStyle = C.moss
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(entry.countLabel, pillX + pillW / 2, pillY + pillH / 2 + 1)

      let rightBound = pillX - 18
      if (entry.size) {
        ctx.font = sansFont(20, 400)
        ctx.fillStyle = C.inkSoft
        ctx.textAlign = 'right'
        ctx.textBaseline = 'middle'
        ctx.fillText(entry.size, rightBound, ry + rowH / 2 + 1)
        rightBound -= ctx.measureText(entry.size).width + 20
      }

      const nameMaxW = Math.max(140, rightBound - (PAD_X + 24))
      const hasSub = Boolean(entry.sci || entry.detail)
      ctx.textAlign = 'left'
      ctx.textBaseline = 'alphabetic'
      ctx.font = sansFont(24, 600)
      ctx.fillStyle = C.ink
      const nameY = hasSub ? ry + Math.round(rowH * 0.44) : ry + Math.round(rowH * 0.58)
      ctx.fillText(ellipsize(entry.name, nameMaxW, s => ctx.measureText(s).width, m.lang), PAD_X + 24, nameY)

      if (hasSub) {
        drawRosterSubline(ctx, entry.sci, entry.detail, PAD_X + 24, ry + Math.round(rowH * 0.77), nameMaxW, 19, m.lang)
      }
    })

    if (m.singleFootnote) {
      ctx.font = sansFont(18, 400)
      ctx.fillStyle = C.inkFaint
      ctx.textAlign = 'left'
      ctx.textBaseline = 'alphabetic'
      ctx.fillText(ellipsize(m.singleFootnote, MEASURE, s => ctx.measureText(s).width, m.lang), PAD_X, y + plateH + 28)
    }
  } else {
    // 2-column × up to 3-row card grid (4–6 species).
    const gGapX = 16
    const gGapY = L.gGapY
    const cellW = (MEASURE - gGapX) / 2 // 484
    const cellH = L.cellH

    m.roster.forEach((entry, idx) => {
      const col = idx % 2
      const row = Math.floor(idx / 2)
      const cx = PAD_X + col * (cellW + gGapX)
      const cy = y + row * (cellH + gGapY)
      fillStrokeRRect(ctx, cx, cy, cellW, cellH, 16, C.plate, C.rule, 1)

      ctx.font = sansFont(20, 600)
      const pillW = Math.max(56, Math.ceil(ctx.measureText(entry.countLabel).width) + 22)
      const pillH = Math.min(38, Math.max(28, cellH - 16))
      const pillX = cx + cellW - 18 - pillW
      const pillY = cy + Math.round((cellH - pillH) / 2)
      fillStrokeRRect(ctx, pillX, pillY, pillW, pillH, 14, C.paper, C.divider, 1)
      ctx.fillStyle = C.moss
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(entry.countLabel, pillX + pillW / 2, pillY + pillH / 2 + 1)

      const maxW = Math.max(120, pillX - 14 - (cx + 20))
      const hasSub = Boolean(entry.sci || entry.detail)
      ctx.textAlign = 'left'
      ctx.textBaseline = 'alphabetic'
      ctx.font = sansFont(21, 600)
      ctx.fillStyle = C.ink
      const nameY = hasSub ? cy + Math.round(cellH * 0.43) : cy + Math.round(cellH * 0.58)
      ctx.fillText(ellipsize(entry.name, maxW, s => ctx.measureText(s).width, m.lang), cx + 20, nameY)

      if (hasSub) {
        drawRosterSubline(ctx, entry.sci, entry.detail, cx + 20, cy + Math.round(cellH * 0.78), maxW, 17, m.lang)
      }
    })
  }
}

function drawRosterSubline(
  ctx: CanvasRenderingContext2D,
  sci: string,
  detail: string,
  x: number,
  y: number,
  maxW: number,
  fontSize: number,
  lang: string,
) {
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  ctx.fillStyle = C.inkFaint
  if (sci && detail) {
    ctx.font = sansFont(fontSize, 400, 'normal')
    const sep = ' · '
    const sepW = ctx.measureText(sep).width
    const fullDetailW = ctx.measureText(detail).width
    ctx.font = sansFont(fontSize, 400, 'italic')
    const fullSciW = ctx.measureText(sci).width
    if (fullSciW + sepW + fullDetailW <= maxW) {
      ctx.fillText(sci, x, y)
      ctx.font = sansFont(fontSize, 400, 'normal')
      ctx.fillText(`${sep}${detail}`, x + fullSciW, y)
    } else {
      const detailBudget = Math.min(fullDetailW, Math.max(60, maxW * 0.55 - sepW))
      const sciBudget = Math.max(60, maxW - sepW - detailBudget)
      const sciOut = ellipsize(sci, sciBudget, s => ctx.measureText(s).width, lang)
      const sciW = ctx.measureText(sciOut).width
      ctx.fillText(sciOut, x, y)
      ctx.font = sansFont(fontSize, 400, 'normal')
      const detOut = ellipsize(detail, Math.max(40, maxW - sciW - sepW), s => ctx.measureText(s).width, lang)
      ctx.fillText(`${sep}${detOut}`, x + sciW, y)
    }
  } else if (sci) {
    ctx.font = sansFont(fontSize, 400, 'italic')
    ctx.fillText(ellipsize(sci, maxW, s => ctx.measureText(s).width, lang), x, y)
  } else if (detail) {
    ctx.font = sansFont(fontSize, 400, 'normal')
    ctx.fillText(ellipsize(detail, maxW, s => ctx.measureText(s).width, lang), x, y)
  }
}

function drawDimH(ctx: CanvasRenderingContext2D, x1: number, x2: number, y: number, label: string, above: boolean) {
  ctx.save()
  ctx.strokeStyle = C.inkFaint
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.moveTo(x1, y)
  ctx.lineTo(x2, y)
  ctx.moveTo(x1, y - 5)
  ctx.lineTo(x1, y + 5)
  ctx.moveTo(x2, y - 5)
  ctx.lineTo(x2, y + 5)
  ctx.stroke()

  ctx.font = sansFont(18, 500)
  ctx.fillStyle = C.ink
  ctx.textAlign = 'center'
  ctx.textBaseline = above ? 'bottom' : 'top'
  ctx.fillText(label, (x1 + x2) / 2, above ? y - 7 : y + 7)
  ctx.restore()
}

function drawDimV(ctx: CanvasRenderingContext2D, x: number, y1: number, y2: number, label: string, side: 'left' | 'right', lang: string, maxW = 92) {
  ctx.save()
  ctx.strokeStyle = C.inkFaint
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.moveTo(x, y1)
  ctx.lineTo(x, y2)
  ctx.moveTo(x - 5, y1)
  ctx.lineTo(x + 5, y1)
  ctx.moveTo(x - 5, y2)
  ctx.lineTo(x + 5, y2)
  ctx.stroke()

  ctx.font = sansFont(17, 500)
  ctx.fillStyle = C.ink
  ctx.textAlign = side === 'right' ? 'left' : 'right'
  ctx.textBaseline = 'middle'
  const lines = wrapLines(label, maxW, s => ctx.measureText(s).width, lang, 2)
  const lh = 22
  const midY = (y1 + y2) / 2
  const tx = side === 'right' ? x + 10 : x - 10
  lines.forEach((line, i) => {
    const offset = (i - (lines.length - 1) / 2) * lh
    ctx.fillText(line, tx, midY + offset)
  })
  ctx.restore()
}

function drawTankVolumeCard(ctx: CanvasRenderingContext2D, m: TankVolumeCardModel, mark: HTMLImageElement | null) {
  drawFrame(ctx, mark, m.lang, m.kicker, m.footerPath, m.footerTagline, m.shapeName)

  const plateY = PAD_TOP + HEADER_H + GAP // 134
  const plateH = 408
  const splitX = PAD_X + Math.round(MEASURE * 0.54) // 579

  // 1. Blueprint diagram plate with clipped 24px engineering grid.
  fillStrokeRRect(ctx, PAD_X, plateY, MEASURE, plateH, 20, C.plate, C.rule, 1)
  ctx.save()
  rrect(ctx, PAD_X + 1, plateY + 1, MEASURE - 2, plateH - 2, 19)
  ctx.clip()
  ctx.strokeStyle = C.grid
  ctx.lineWidth = 1
  for (let gx = PAD_X + 24; gx < PAD_X + MEASURE; gx += 24) {
    ctx.beginPath()
    ctx.moveTo(gx + 0.5, plateY)
    ctx.lineTo(gx + 0.5, plateY + plateH)
    ctx.stroke()
  }
  for (let gy = plateY + 24; gy < plateY + plateH; gy += 24) {
    ctx.beginPath()
    ctx.moveTo(PAD_X, gy + 0.5)
    ctx.lineTo(PAD_X + MEASURE, gy + 0.5)
    ctx.stroke()
  }
  ctx.restore()

  // Dashed vertical divider between plan and elevation.
  ctx.save()
  ctx.strokeStyle = C.rule
  ctx.lineWidth = 1.5
  ctx.setLineDash([6, 6])
  ctx.beginPath()
  ctx.moveTo(splitX + 0.5, plateY + 20)
  ctx.lineTo(splitX + 0.5, plateY + plateH - 20)
  ctx.stroke()
  ctx.restore()

  // Left pane: Plan view.
  const planPaneW = splitX - PAD_X // 531
  ctx.font = sansFont(15, 600)
  ctx.fillStyle = C.inkFaint
  drawKicker(ctx, m.plan.title, PAD_X + 24, plateY + 34, m.lang, 'left', planPaneW - 44)

  // Fit proportional plan bounding box inside safe margins (≥24px clearance for dimension ticks on all sides).
  const safeLeft = PAD_X + (m.plan.dims.left ? 84 : 52)
  const safeRight = splitX - (m.plan.dims.right ? 94 : 44)
  const safeTop = plateY + (m.plan.dims.top ? 104 : 68)
  const safeBottom = plateY + plateH - (m.plan.dims.bottom ? 108 : 66)
  const boxAvailW = Math.max(80, safeRight - safeLeft)
  const boxAvailH = Math.max(80, safeBottom - safeTop)

  let drawW = boxAvailW
  let drawH = drawW / m.plan.aspect
  if (drawH > boxAvailH) {
    drawH = boxAvailH
    drawW = drawH * m.plan.aspect
  }
  const px = safeLeft + (boxAvailW - drawW) / 2
  const py = safeTop + (boxAvailH - drawH) / 2

  ctx.save()
  ctx.fillStyle = C.planTint
  ctx.strokeStyle = C.ink
  ctx.lineWidth = 4
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  ctx.beginPath()
  const g = m.plan.geometry
  if (g.kind === 'polygon') {
    g.points.forEach(([nx, ny], i) => {
      const vx = px + nx * drawW
      const vy = py + ny * drawH
      if (i === 0) ctx.moveTo(vx, vy)
      else ctx.lineTo(vx, vy)
    })
    ctx.closePath()
  } else if (g.kind === 'circle') {
    const r = Math.min(drawW, drawH) / 2
    ctx.arc(px + drawW / 2, py + drawH / 2, r, 0, Math.PI * 2)
  } else if (g.kind === 'ellipse') {
    ctx.ellipse(px + drawW / 2, py + drawH / 2, drawW / 2, drawH / 2, 0, 0, Math.PI * 2)
  } else if (g.kind === 'semicircle') {
    const r = drawW / 2
    ctx.moveTo(px, py)
    ctx.lineTo(px + drawW, py)
    ctx.arc(px + r, py, r, 0, Math.PI, false)
    ctx.closePath()
  } else if (g.kind === 'quarter-circle') {
    const r = Math.min(drawW, drawH)
    ctx.moveTo(px, py)
    ctx.lineTo(px + r, py)
    ctx.arc(px, py, r, 0, Math.PI / 2, false)
    ctx.closePath()
  }
  ctx.fill()
  ctx.stroke()
  ctx.restore()

  // External plan dimension ticks (≥24px outside glass stroke).
  const CLEAR = 24
  if (m.plan.dims.top) drawDimH(ctx, px, px + drawW, py - CLEAR, m.plan.dims.top, true)
  if (m.plan.dims.right) {
    const [r0, r1] = m.plan.dims.rightSpan ?? [0, 1]
    drawDimV(ctx, px + drawW + CLEAR, py + r0 * drawH, py + r1 * drawH, m.plan.dims.right, 'right', m.lang, splitX - (px + drawW + CLEAR + 14))
  }
  if (m.plan.dims.bottom) {
    const [b0, b1] = m.plan.dims.bottomSpan ?? [0, 1]
    drawDimH(ctx, px + b0 * drawW, px + b1 * drawW, py + drawH + CLEAR, m.plan.dims.bottom, false)
  }
  if (m.plan.dims.left) {
    const [l0, l1] = m.plan.dims.leftSpan ?? [0, 1]
    drawDimV(ctx, px - CLEAR, py + l0 * drawH, py + l1 * drawH, m.plan.dims.left, 'left', m.lang, px - CLEAR - PAD_X - 14)
  }

  ctx.font = sansFont(17, 400)
  ctx.fillStyle = C.inkFaint
  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'
  ctx.fillText(ellipsize(m.plan.caption, planPaneW - 36, s => ctx.measureText(s).width, m.lang), PAD_X + planPaneW / 2, plateY + plateH - 22)

  // Right pane: Front elevation.
  const elevPaneX = splitX
  const elevPaneW = PAD_X + MEASURE - splitX // 453
  ctx.font = sansFont(15, 600)
  ctx.fillStyle = C.inkFaint
  drawKicker(ctx, m.elevation.title, elevPaneX + 26, plateY + 34, m.lang, 'left', elevPaneW - 44)

  const eSafeLeft = elevPaneX + (m.elevation.hasCustomFill ? 112 : 68)
  const eSafeRight = PAD_X + MEASURE - 114
  const eSafeTop = plateY + 84
  const eSafeBottom = plateY + plateH - 70
  const eAvailW = Math.max(80, eSafeRight - eSafeLeft)
  const eAvailH = Math.max(80, eSafeBottom - eSafeTop)

  let eW = eAvailW
  let eH = eW / m.elevation.aspect
  if (eH > eAvailH) {
    eH = eAvailH
    eW = eH * m.elevation.aspect
  }
  const ex = eSafeLeft + (eAvailW - eW) / 2
  const ey = eSafeTop + (eAvailH - eH) / 2

  // Inside elevation: substrate band (bottom 15%), translucent teal water fill, meniscus line, facet seams, 4px glass outline.
  const subH = Math.round(eH * 0.15)
  const waterH = Math.round(eH * m.elevation.fillFraction)
  const waterY = ey + eH - waterH

  ctx.fillStyle = C.waterFill
  ctx.fillRect(ex + 2, waterY, eW - 4, waterH - 2)
  ctx.fillStyle = C.substrate
  ctx.fillRect(ex + 2, ey + eH - subH, eW - 4, subH - 2)

  // Teal meniscus line (3.5px).
  ctx.strokeStyle = C.teal
  ctx.lineWidth = 3.5
  ctx.beginPath()
  ctx.moveTo(ex + 2, waterY)
  ctx.lineTo(ex + eW - 2, waterY)
  ctx.stroke()

  // Vertical facet seams for polygonal angled fronts.
  if (m.elevation.seams.length) {
    ctx.strokeStyle = C.seam
    ctx.lineWidth = 2
    for (const s of m.elevation.seams) {
      const sx = ex + s * eW
      ctx.beginPath()
      ctx.moveTo(sx, ey + 2)
      ctx.lineTo(sx, ey + eH - 2)
      ctx.stroke()
    }
  }

  // Outer glass outline (4px).
  ctx.strokeStyle = C.ink
  ctx.lineWidth = 4
  ctx.strokeRect(ex, ey, eW, eH)

  // Left teal dashed fill callout when fill < height (never crosses right total-height callout).
  if (m.elevation.hasCustomFill && m.elevation.fillLabel) {
    ctx.save()
    ctx.strokeStyle = C.teal
    ctx.lineWidth = 2
    ctx.setLineDash([4, 4])
    ctx.beginPath()
    ctx.moveTo(ex - 26, waterY)
    ctx.lineTo(ex - 4, waterY)
    ctx.stroke()
    ctx.setLineDash([])
    ctx.font = sansFont(17, 600)
    ctx.fillStyle = C.teal
    ctx.textAlign = 'right'
    ctx.textBaseline = 'middle'
    ctx.fillText(m.elevation.fillLabel, ex - 30, waterY)
    ctx.restore()
  }

  // Right total height callout (≥24px clearance).
  drawDimV(ctx, ex + eW + CLEAR, ey, ey + eH, m.elevation.heightLabel, 'right', m.lang, PAD_X + MEASURE - (ex + eW + CLEAR + 14))

  ctx.font = sansFont(17, 400)
  ctx.fillStyle = C.inkFaint
  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'
  ctx.fillText(ellipsize(m.elevation.caption, elevPaneW - 36, s => ctx.measureText(s).width, m.lang), elevPaneX + elevPaneW / 2, plateY + plateH - 22)

  // 2. Hero volume lockup.
  const heroY = plateY + plateH + 74 // 616
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  const heroSize = fitFontSize(ctx, m.heroLitres, MEASURE * 0.62, s => displayFont(s, m.lang), 66, 42)
  ctx.font = displayFont(heroSize, m.lang)
  ctx.fillStyle = C.ink
  ctx.fillText(m.heroLitres, PAD_X, heroY)
  const litresW = ctx.measureText(m.heroLitres).width

  const galMaxW = MEASURE - litresW - 18
  const galSize = fitFontSize(ctx, m.heroGallons, galMaxW, s => sansFont(s, 400), 28, 18)
  ctx.font = sansFont(galSize, 400)
  ctx.fillStyle = C.inkSoft
  ctx.fillText(m.heroGallons, PAD_X + litresW + 18, heroY)

  ctx.font = m.heroSecondaryAccent ? sansFont(24, 600) : sansFont(22, 400)
  ctx.fillStyle = m.heroSecondaryAccent ? C.teal : C.inkFaint
  ctx.fillText(ellipsize(m.heroSecondary, MEASURE, s => ctx.measureText(s).width, m.lang), PAD_X, heroY + 40)

  // 3. Adaptive metrics strip (3 equal cards for box, 2 equal cards for non-box).
  const mY = heroY + 66 // 682
  const mGap = 16
  const mCount = m.metrics.length
  const mW = (MEASURE - mGap * (mCount - 1)) / mCount
  const mH = 200

  m.metrics.forEach((card, idx) => {
    const cx = PAD_X + idx * (mW + mGap)
    const border = card.warn ? C.cardinalParamBorder : C.rule
    fillStrokeRRect(ctx, cx, mY, mW, mH, 16, C.plate, border, card.warn ? 1.5 : 1)

    ctx.font = sansFont(15, 600)
    ctx.fillStyle = C.inkFaint
    drawKicker(ctx, card.kicker, cx + 22, mY + 34, m.lang, 'left', mW - 44)

    const valMaxW = mW - 44
    const valSize = fitFontSize(ctx, card.value, valMaxW, s => sansFont(s, 600), 34, 21)
    ctx.font = sansFont(valSize, 600)
    ctx.fillStyle = card.warn ? C.cardinal : C.ink
    ctx.textAlign = 'left'
    ctx.textBaseline = 'alphabetic'
    ctx.fillText(card.value, cx + 22, mY + 84)

    ctx.font = sansFont(18, 400)
    ctx.fillStyle = C.inkSoft
    const subLines = wrapLines(card.sub, valMaxW, s => ctx.measureText(s).width, m.lang, 3)
    subLines.forEach((line, i) => ctx.fillText(line, cx + 22, mY + 120 + i * 25))
  })

  // 4. Micro-disclaimer above footer rule.
  const discY = mY + mH + 34
  ctx.font = sansFont(18, 400)
  ctx.fillStyle = C.inkFaint
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  const discLines = wrapLines(m.disclaimer, MEASURE, s => ctx.measureText(s).width, m.lang, 2)
  discLines.forEach((line, i) => ctx.fillText(line, PAD_X, discY + i * 24))
}

async function canvasToPng(canvas: HTMLCanvasElement, filename: string): Promise<RenderedShareImage> {
  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/png'))
  if (!blob || blob.size === 0) throw new Error('PNG export returned an empty blob')
  return { blob, filename }
}

function makeCanvas(): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas')
  canvas.width = SIZE
  canvas.height = SIZE
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas 2D context unavailable')
  return [canvas, ctx]
}

export async function exportTankMatesCard(input: TankMatesCardInput): Promise<RenderedShareImage> {
  const model = buildTankMatesCardModel(input)
  const [, mark] = await Promise.all([waitForFonts(), loadMark()])
  const [canvas, ctx] = makeCanvas()
  drawTankMatesCard(ctx, model, mark)
  return canvasToPng(canvas, tankMatesFilename(input.tank))
}

export async function exportTankVolumeCard(input: TankVolumeCardInput): Promise<RenderedShareImage> {
  const model = buildTankVolumeCardModel(input)
  const [, mark] = await Promise.all([waitForFonts(), loadMark()])
  const [canvas, ctx] = makeCanvas()
  drawTankVolumeCard(ctx, model, mark)
  return canvasToPng(canvas, tankVolumeFilename(input.shape))
}
