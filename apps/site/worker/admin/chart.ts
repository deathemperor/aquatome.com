/**
 * The admin pages' figures, drawn on the server as HTML and CSS, so text stays at its real size on a phone: columns over
 * days, ranked bars, KPI tiles, meters and the overview's small columns. No library. Each chart carries its own text: a
 * readout line that gives the period's totals and, once a day is tapped (shell.ts's script), that day's; a summary for
 * screen readers; and the numbers as a table under it.
 *
 * Series colours (shell.ts, --s1..--s3): moss, water, rust, in that order, stepped for each mode and checked with the
 * dataviz skill's validator against the panel they sit on (each adjacent pair clears the colour-blind target and the
 * normal-vision floor). A stack draws them bottom-up in that order; one that is only context takes the muted one
 * (`mute`). A series is never the status colours: those mean what waits on the owner, and faults.
 */
import { localDay } from './time'

export const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
/** The dashboard's numbers, in English: 1,234 and 12.5. */
export const fmt = (n: number, d = 0) => n.toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d })
const REGIONS = new Intl.DisplayNames('en', { type: 'region', fallback: 'none' })
export const countryLabel = (cc: string) => /^[A-Z]{2}$/.test(cc) ? REGIONS.of(cc) ?? cc : cc === '??' ? 'Unknown' : cc
/** USD: cents from a dollar up, four places below a cent (one identification costs about $0.01). */
export const usd = (n: number) => `$${fmt(n, n !== 0 && Math.abs(n) < 0.01 ? 4 : 2)}`
const MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
/** 2026-11-02 → 2 Nov */
export const dayLabel = (day: string) => `${+day.slice(8, 10)} ${MONTH[+day.slice(5, 7) - 1]}`
export const SHORT_DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
export const weekdayOf = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay()
/** 2026-11-04 → Wed 4 Nov */
export const dayName = (day: string) => `${SHORT_DAY[weekdayOf(day)]} ${dayLabel(day)}`

/** The `n` days ending with the day it is at `now` in `tz` (the viewer's, admin/time.ts), oldest first. */
export function lastDays(now: Date, n: number, tz = 'UTC'): string[] {
  const end = Date.parse(`${localDay(now, tz)}T00:00:00Z`)
  return Array.from({ length: n }, (_, i) => new Date(end - (n - 1 - i) * 86_400_000).toISOString().slice(0, 10))
}

/** A round top for an axis: 1, 2, 2.5 or 5 times a power of ten, at least `max`. */
export function niceTop(max: number): number {
  if (!(max > 0)) return 1
  const p = 10 ** Math.floor(Math.log10(max))
  return [1, 2, 2.5, 5, 10].map(m => m * p).find(v => v >= max - 1e-12)!
}
/** The decimals that write `n` exactly, up to 4: an axis at $0.025 says so, not $0.03. */
const places = (n: number) => [0, 1, 2, 3, 4].find(d => Math.abs(Math.round(n * 10 ** d) - n * 10 ** d) < 1e-6) ?? 4
/** Axis numbers: in full under 10,000, then 12k. */
const tick = (n: number) => (n >= 10_000 ? `${fmt(n / 1000, places(n / 1000))}k` : fmt(n, places(n)))
const f2 = (v: number) => +v.toFixed(2)
/** A value that can be drawn: null, undefined and NaN are days not recorded. */
const known = (v: number | null | undefined): v is number => typeof v === 'number' && Number.isFinite(v)

/** A series is never orange or red (those mean waits on the owner, and a fault): s1–s3 by position, mute for context. */
export type Tone = 's1' | 's2' | 's3' | 'mute'
/** A value per day; null where the day wasn't recorded (drawn as such, and said in its readout). */
export type Series = { label: string; values: (number | null)[]; tone?: Tone }
export type DayChart = {
  /** Unique on the page: the readout, the summary and the table hang off it. */
  id: string
  title: string
  days: string[]
  /** Up to three, stacked from the baseline in this order (a negative value hangs below it). One series needs no key: the title names it. */
  series: Series[]
  /** A total the series are parts of (sessions, of which readers): a pale column behind them, read out after them. */
  whole?: Series
  format?: (n: number) => string
  /** Before each axis number ('$' for money). */
  tickPrefix?: string
  /** 'usd': money, written as `usd` writes it with '$' before each axis number (format and tickPrefix in one, as data). */
  unit?: 'usd'
  /** The last day is today and not over yet: drawn lighter, said in its readout. */
  partialLast?: boolean
  /** With partialLast, when the last day closes at a set time and isn't today by the viewer's clock: said of it in place of "today" and "not over yet". */
  lastSays?: string
  /** Today's bar when the chart runs past it (a week, Monday to Sunday): drawn lighter, and the days after it are still to come (null). */
  today?: number
  /** 'week': each of `days` is a week's Monday, and the chart says so. */
  period?: 'week'
  /** What to say when every value is 0 or missing, or there are no days. */
  empty?: string
  /** Why a day has no value, said in its readout ("not saved that day"). */
  missing?: string
  /** Figures said with each day (on a tap, and in the table) but not drawn: readers beside the answers. */
  also?: Series[]
  /**
   * A section's main chart, drawn as docs/design/img/dash-web.png: no axis and no totals line, a day's name under each
   * bar (a week's seven: Mon … Sun, "Today"), and a tap, the pointer or the arrow keys show that day over the bars. A
   * stack keeps its key, without totals (the figures above the chart give them).
   */
  bare?: boolean
  /** Show the active day instead of period totals in the web chart’s readout. */
  selectDay?: boolean
  /** The content page gives each series its own row and shares one selected day across the rows. */
  lanes?: 'growth' | 'translations'
}

/**
 * A chart over days as a <figure>: the title, a readout line (the period's totals, each series keyed by its colour; a
 * day's values once one is tapped or picked with the arrow keys), the columns on a zero baseline, every seventh day
 * labelled back from the last, and the numbers as a table.
 */
export function dayChart(c: DayChart): string {
  const money = c.unit === 'usd'
  const weekly = c.period === 'week'
  const per = weekly ? 'week' : 'day'
  const format = c.format ?? (money ? usd : (n: number) => fmt(n))
  const prefix = c.tickPrefix ?? (money ? '$' : '')
  const n = c.days.length
  const series = c.series.slice(0, 3)
  const all = c.whole ? [...series, c.whole] : series
  const listed = [...all, ...(c.also ?? [])]
  const selectDay = Boolean(c.selectDay || c.bare || c.lanes)
  const at = (s: Series, i: number) => (known(s.values[i]) ? s.values[i]! : null)
  const laneMax = c.lanes ? series.map(s => Math.max(1, ...s.values.map(v => known(v) ? Math.abs(v) : 0))) : []
  const head = `<h3 id="${c.id}-t">${esc(c.title)}</h3>`
  const empty = `<p class="empty">${esc(c.empty ?? 'No figures in this period yet.')}</p>`
  const hasFigures = all.some(s => c.days.some((_, i) => c.lanes ? at(s, i) !== null : Boolean(at(s, i))))
  if (!n || (!hasFigures && !selectDay)) return `<figure class="chart" aria-labelledby="${c.id}-t"><figcaption>${head}</figcaption>${empty}</figure>`

  // The scale: zero, the round top above the tallest stack (or whole), and as far below as a negative day reaches.
  const sum = (i: number, sign: 1 | -1) => series.reduce((t, s) => t + Math.max(0, sign * (at(s, i) ?? 0)), 0)
  const whole = c.days.map((_, i) => (c.whole ? at(c.whole, i) ?? 0 : 0))
  const up = c.days.map((_, i) => sum(i, 1))
  const down = c.days.map((_, i) => sum(i, -1))
  const nice = (m: number) => (m > 0 ? niceTop(m) : 0)
  const top = nice(Math.max(...up, ...whole))
  const bottom = nice(Math.max(...down, ...whole.map(w => -w)))
  const pct = (v: number) => (100 * v) / (top + bottom || 1)
  const zero = pct(bottom)
  // Counts (no format given) never get a half-way tick of 2.5; a chart with a negative side keeps to its ends.
  const half = top && !bottom && (c.format || money || (top / 2) % 1 === 0) ? [top / 2] : []
  const ticks = [...(bottom ? [-bottom] : []), 0, ...half, ...(top ? [top] : [])]
  const tickText = (t: number) => `${t < 0 ? '−' : ''}${prefix}${tick(Math.abs(t))}`
  const bare = Boolean(c.bare)
  const gutter = bare ? 0 : Math.max(...ticks.map(t => tickText(t).length))
  const yAxis = bare ? '' : ticks.map(t => `<span style="--y:${f2(pct(t + bottom))}">${esc(tickText(t))}</span>`).join('')
  const grid = (bare ? [0] : ticks).map(t => `<b${t === 0 ? ' class="zero"' : ''} style="--y:${f2(pct(t + bottom))}"></b>`).join('')

  const last = n - 1
  const dm = (i: number) => dayLabel(c.days[i]!)
  // Today's bar: the last when it isn't over, or `today` on a chart that runs past it (a week, Monday to Sunday), whose
  // later days are still to come. A chart kept by a nightly save says its own words for its last day (`lastSays`).
  const now = todayOf(c)
  const start = selectDay ? (now >= 0 ? now : last) : -1
  const isToday = (i: number) => i === now && !c.lastSays
  const toCome = (i: number) => now >= 0 && i > now
  const named = (i: number) =>
    weekly ? `Week of ${dm(i)}` : isToday(i) ? `Today ${dm(i)}` : i === now - 1 && !c.lastSays ? `Yesterday ${dm(i)}` : dayName(c.days[i]!)
  const unrecorded = (i: number) => all.every(s => at(s, i) === null)
  const when = (i: number) => `${named(i)}${i === now ? ` · ${c.lastSays ?? 'so far'}` : ''}${toCome(i) ? ' · still to come' : unrecorded(i) ? ` · ${c.missing ?? 'not recorded'}` : ''}`
  const shown = (v: number | null) => (v === null ? '—' : format(v))

  const words = bare ? barWords(c) : undefined
  const totalAt = (i: number) => all.reduce((sum, s) => sum + (at(s, i) ?? 0), 0)
  const valuesAt = (i: number) => c.lanes
    ? [shown(unrecorded(i) ? null : totalAt(i))]
    : (selectDay ? listed : all).map(s => shown(at(s, i)))
  const seg = (cls: string[], b: number, h: number) => `<i class="${cls.join(' ')}" style="--b:${f2(b)};--h:${f2(h)}"></i>`
  const cols = c.days.map((_, i) => {
    const vals = series.map(s => at(s, i))
    const lastUp = vals.reduce<number>((t, v, k) => (v !== null && v > 0 ? k : t), -1)
    const lastDown = vals.reduce<number>((t, v, k) => (v !== null && v < 0 ? k : t), -1)
    let marks = whole[i]! > 0 ? seg(['whole'], zero, pct(whole[i]!)) : ''
    let above = 0
    let below = 0
    vals.forEach((v, k) => {
      if (c.lanes) {
        const height = v === null ? 0 : f2(100 * Math.abs(v) / laneMax[k]!)
        marks += `<span class="lane">${v === null ? '' : `<i class="${v < 0 ? 'negative' : ''}" style="--size:${height}%"></i>`}</span>`
        return
      }
      if (!v) return
      const cls: string[] = [series[k]!.tone ?? `s${k + 1}`]
      // A part above (or below) another keeps 2px of the panel between them; the outermost part has the round end.
      if (v > 0) {
        if (above) cls.push('up')
        if (k === lastUp) cls.push('cap')
        marks += seg(cls, zero + pct(above), pct(v))
        above += v
      } else {
        cls.push('neg')
        if (below) cls.push('dn')
        if (k === lastDown) cls.push('cap')
        marks += seg(cls, zero - pct(below - v), pct(-v))
        below -= v
      }
    })
    if (selectDay && !c.lanes && !unrecorded(i) && !marks) marks = seg(['zero-mark'], zero, 0)
    const cls = [i === now ? 'today' : '', i === start ? 'on' : '', unrecorded(i) && !toCome(i) ? 'miss' : ''].filter(Boolean).join(' ')
    return `<li${cls ? ` class="${cls}"` : ''} data-d="${esc(when(i))}" data-v="${esc(valuesAt(i).join('|'))}">${marks}</li>`
  }).join('')

  // Every seventh day back from the last (the overview's weeks), or every fourth week, and the first when it stands clear of them.
  const labelled = new Set<number>()
  for (let i = last; i >= 0; i -= weekly ? 4 : 7) labelled.add(i)
  if (Math.min(...labelled) >= 3) labelled.add(0)
  const named7 = bare && n <= 7
  const xAxis = named7 ? words!.labels.map((l, i) => `<span${i === now ? ' class="now"' : ''} style="--x:${f2((100 * (i + 0.5)) / n)}">${esc(l)}</span>`).join('') : [...labelled].sort((a, b) => a - b).map(i => {
    const mid = (100 * (i + 0.5)) / n
    const [x, cls] = n > 1 && mid < 7 ? [(100 * i) / n, ' class="s"'] : n > 1 && mid > 93 ? [(100 * (i + 1)) / n, ' class="e"'] : [mid, '']
    return `<span${cls} style="--x:${f2(x)}">${esc(dm(i))}</span>`
  }).join('')

  const totals = all.map(s => c.days.reduce((t, _, i) => t + (at(s, i) ?? 0), 0))
  const key = (s: Series, k: number) => (all.length > 1 ? `<i class="key ${s === c.whole ? 'whole' : s.tone ?? `s${k + 1}`}"></i>` : '')
  const initialValues = selectDay ? valuesAt(start) : totals.map(value => format(value))
  const readSeries = selectDay ? listed : all
  const readValues = c.lanes
    ? `<span class="v"><b>${esc(initialValues[0]!)}</b> ${c.lanes === 'translations' ? 'translated' : 'added'}</span>`
    : readSeries.map((s, k) => `<span class="v">${selectDay ? '' : key(s, k)}<b>${esc(initialValues[k]!)}</b>${selectDay || readSeries.length > 1 ? ` ${esc(selectDay ? lowerFirst(s.label) : s.label)}` : ''}</span>`).join('')
  const periodLabel = `${n} ${per}${n === 1 ? '' : 's'}`
  const readout = `<p class="readout${readSeries.length > 1 && !c.lanes ? ' multi' : ''}${weekly ? ' wk' : ''}" aria-live="polite"><span class="when">${esc(selectDay ? when(start) : periodLabel)}</span>${readValues}<span class="hint" aria-hidden="true"></span></p>`
  const periodTotal = c.lanes ? `<p class="fig">${esc(format(totals.reduce((sum, value) => sum + value, 0)))} <small>${c.lanes === 'translations' ? 'translations' : 'new items'} in ${periodLabel}</small></p>` : ''

  const heights = c.lanes ? c.days.map((_, i) => totalAt(i)) : c.whole ? whole : up
  const peak = heights.reduce((best, height, i) => {
    if (toCome(i) || unrecorded(i)) return best
    return best < 0 || height > heights[best]! ? i : best
  }, -1)
  const gaps = c.days.filter((_, i) => !toCome(i) && unrecorded(i)).length
  const figures = peak < 0
    ? `No ${per}s recorded.`
    : `${all.map((s, k) => `${s.label}: ${format(totals[k]!)} in all`).join('; ')}. Highest: ${weekly ? `the week of ${dm(peak)}` : dm(peak)}.${gaps ? ` ${fmt(gaps)} ${per}${gaps === 1 ? '' : 's'} not recorded.` : ''}`
  const desc = `${periodLabel}, from ${dm(0)} to ${dm(last)}. ${figures} The arrow keys read each ${per}.`
  const plot = c.lanes
    ? `<div class="plot lanes" data-plot role="group" tabindex="0" data-start="${start}" style="--n:${n};--lanes:${series.length}" aria-labelledby="${c.id}-t" aria-describedby="${c.id}-d"><div class="lane-labels" aria-hidden="true">${series.map(s => `<span>${esc(s.label)}</span>`).join('')}</div><div class="area" aria-hidden="true"><ol class="cols">${cols}</ol></div><div class="lane-totals" aria-hidden="true">${totals.map(v => `<b>${esc(format(v))}</b>`).join('')}</div><div class="xax" aria-hidden="true">${xAxis}</div></div>`
    : `<div class="plot${named7 ? ' named' : ''}" data-plot role="group" tabindex="0" data-start="${start}" style="--n:${n};--gut:${gutter}" aria-labelledby="${c.id}-t" aria-describedby="${c.id}-d"><div class="yax" aria-hidden="true">${yAxis}</div><div class="area" aria-hidden="true"><div class="grid">${grid}</div><ol class="cols">${cols}</ol></div><div class="xax" aria-hidden="true">${xAxis}</div></div>`

  const rows = c.days.map((d, i) => [d, i] as const).reverse().filter(([, i]) => !toCome(i)).map(([d, i]) => `<tr><th>${esc(dayLabel(d))}${i === now ? (c.lastSays ? ` (${esc(c.lastSays)})` : weekly ? ' (this week)' : ' (today)') : ''}</th>${listed.map(s => `<td>${esc(shown(at(s, i)))}</td>`).join('')}</tr>`).join('')
  const table = `<details><summary>The figures</summary><div class="scroll"><table><thead><tr><th>${weekly ? 'Week' : 'Day'}</th>${listed.map(s => `<th>${esc(s.label)}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div></details>`
  // Bare: a stack's key under the bars, without totals; one series needs none (the title, or the figure above, names it).
  const legend = selectDay && !c.lanes && all.length > 1 ? `<p class="legend" aria-hidden="true">${all.map((s, k) => `<span>${key(s, k)}${esc(s.label)}</span>`).join('')}</p>` : ''
  return `<figure class="chart${bare ? ' bare' : ''}${selectDay ? ' day-pick' : ''}" aria-labelledby="${c.id}-t"><figcaption>${head}${periodTotal}${!hasFigures && bare ? empty : ''}${readout}</figcaption>${plot}<p class="vh" id="${c.id}-d">${esc(desc)}</p>${legend}${table}</figure>`
}

export type Readout = { title: string; detail: string }
const lowerFirst = (s: string) => s.charAt(0).toLocaleLowerCase() + s.slice(1)
/** Today's bar: `today`, or the last one when it isn't over (-1: today isn't on the chart). */
export const todayOf = (c: Pick<DayChart, 'days' | 'today' | 'partialLast'>) => c.today ?? (c.partialLast ? c.days.length - 1 : -1)

/**
 * Each bar's words, as the app shows them: its axis label ("Thu", "Today"; a week, its Monday), and what a tap on it
 * shows: the first series' figure ("21 named"), then its day and the other series ("Thu 5 Nov · 3 no answer"). Days
 * after today are still to come. `also`: figures said with each bar but not drawn.
 */
export function barWords(c: DayChart, also: Series[] = c.also ?? []): { labels: string[]; readouts: Readout[] } {
  const format = c.format ?? (c.unit === 'usd' ? usd : (n: number) => fmt(n))
  const weekly = c.period === 'week'
  const today = todayOf(c)
  const all = [...c.series.slice(0, 3), ...(c.whole ? [c.whole] : []), ...also]
  const label = (d: string, i: number) => (i === today && !weekly && !c.lastSays ? 'Today' : weekly || c.days.length > 7 ? dayLabel(d) : SHORT_DAY[weekdayOf(d)]!)
  const so = (i: number) => (i === today ? (c.lastSays ? ` · ${c.lastSays}` : ', so far') : '')
  const day = (d: string, i: number) => (weekly ? `Week of ${dayLabel(d)}` : dayName(d)) + so(i)
  const missing = c.missing ?? 'not recorded'
  // One of a thing is one: "1 shop click".
  const noun = (s: Series, v: number) => lowerFirst(v === 1 && /[^s]s$/.test(s.label) ? s.label.slice(0, -1) : s.label)
  const said = (s: Series, i: number) => (known(s.values[i]) ? `${format(s.values[i]!)} ${noun(s, s.values[i]!)}` : `${lowerFirst(s.label)}: ${missing}`)
  return {
    labels: c.days.map(label),
    readouts: c.days.map((d, i) => (today >= 0 && i > today
      ? { title: 'Still to come', detail: day(d, i) }
      : { title: said(all[0]!, i), detail: [day(d, i), ...all.slice(1).map(s => said(s, i))].join(' · ') })),
  }
}

/** A share of a whole (0–1) as a thin bar on a track, for the eye only: the text beside it says the figure. */
export function meter(share: number, tone?: 'warn'): string {
  if (!Number.isFinite(share)) return ''
  return `<span class="meter${tone ? ` ${tone}` : ''}" aria-hidden="true"><span style="--w:${f2(100 * Math.min(1, Math.max(0, share)))}"></span></span>`
}

export type Ranked = { label: string; value: number; cells?: string[]; /** The part of `value` drawn darker inside its bar (the readers among a source's sessions). */ part?: number }
/**
 * A ranked list as a table, each label over its bar: the bars share the label column's width and one baseline, and the
 * numbers line up in their own column. A negative value draws to the left of a zero mark. `label` and `cells` are HTML,
 * escaped by the caller; `head`: the label's column, the value's, then one per cell; `part` names what `part` counts.
 */
export function rankTable(rows: Ranked[], head: string[], format: (n: number) => string = n => fmt(n), opts: { part?: string; shareOf?: number; stackOnPhone?: boolean } = {}): string {
  const vals = rows.map(r => r.value).filter(Number.isFinite)
  const hi = Math.max(0, ...vals)
  const lo = Math.min(0, ...vals)
  const span = hi - lo
  const zero = span ? (100 * -lo) / span : 0
  const bar = (r: Ranked) => {
    if (!span || !r.value || !Number.isFinite(r.value)) return ''
    const w = (100 * Math.abs(r.value)) / span
    const part = known(r.part) && r.value > 0 ? `<i style="--p:${f2(100 * Math.min(1, Math.max(0, r.part / r.value)))}"></i>` : ''
    return `<span class="bar${r.value < 0 ? ' neg' : ''}${part ? ' parts' : ''}" style="--x:${f2(r.value < 0 ? zero - w : zero)};--w:${f2(w)}">${part}</span>`
  }
  const track = (r: Ranked) => `<span class="track${lo < 0 ? ' signed' : ''}"${lo < 0 ? ` style="--z:${f2(zero)}"` : ''} aria-hidden="true">${bar(r)}</span>`
  const labelAttr = (i: number) => opts.stackOnPhone ? ` data-label="${esc(head[i] ?? '')}"` : ''
  const body = rows.map(r => {
    const share = opts.shareOf ? ` class="share" style="--share:${f2(100 * Math.min(1, Math.max(0, r.value / opts.shareOf)))}%"` : ''
    return `<tr${share}><th><span class="lb">${r.label}</span>${share ? '' : track(r)}</th><td${labelAttr(1)}>${esc(format(r.value))}</td>${(r.cells ?? []).map((c, i) => `<td${labelAttr(i + 2)}>${c}</td>`).join('')}</tr>`
  }).join('')
  const key = !opts.shareOf && opts.part && rows.some(r => known(r.part)) ? `<caption><span><i class="key s1"></i>${esc(opts.part)}</span><span><i class="key whole"></i>${esc(head[1] ?? '')}</span></caption>` : ''
  return `<div class="scroll"><table class="rank${opts.stackOnPhone ? ' stack-narrow' : ''}">${key}<thead><tr>${head.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${body || `<tr><td colspan="${head.length}" class="none">None yet.</td></tr>`}</tbody></table></div>`
}

/**
 * A change against an earlier figure. 'up': more is better (readers, clicks): coloured. `points`: `now` and `before` are
 * shares (0–1), and the change is in percentage points ("+5 pts").
 */
export type Delta = { now: number; before: number; vs: string; good?: 'up'; points?: boolean }
/** A change in words: "+12% vs the 7 days before", signed with a real minus; its tone (none when there was nothing before). */
export function deltaOf(d: Delta): { text: string; tone?: 'good' | 'bad' | 'flat' } {
  const sign = (p: number) => (p > 0 ? '+' : p < 0 ? '−' : '±')
  // Coloured only past 5 (per cent, or points), and only where more is plainly better.
  const toneOf = (p: number) => (Math.abs(p) <= 5 ? 'flat' : d.good === 'up' ? (p > 0 ? 'good' : 'bad') : 'flat')
  if (d.points) {
    const p = Math.round(100 * (d.now - d.before))
    return { text: `${sign(p)}${fmt(Math.abs(p))} pts vs ${d.vs}`, tone: toneOf(p) }
  }
  if (!d.before) return { text: d.now ? `${d.vs}: 0` : `same as ${d.vs}` }
  const p = Math.round(((d.now - d.before) / d.before) * 100)
  return { text: `${sign(p)}${fmt(Math.abs(p))}% vs ${d.vs}`, tone: toneOf(p) }
}
/** "+12% vs the 7 days before", coloured only where more is plainly better. */
export function deltaHtml(d: Delta): string {
  const { text, tone } = deltaOf(d)
  return `<span class="delta${tone ? ` ${tone}` : ''}">${esc(text)}</span>`
}

export type Tile = { label: string; value: string; unit?: string; sub?: string; delta?: Delta; href?: string; /** A share of a whole, 0–1, drawn as a meter under the figure. */ meter?: number }
/** KPI tiles: a label, the figure, its meter, then its change or a note. */
export function tiles(xs: Tile[]): string {
  return `<dl class="kpis">${xs.map(t => {
    const label = t.href ? `<a href="${esc(t.href)}">${esc(t.label)}</a>` : esc(t.label)
    const value = t.unit ? `<span class="number">${esc(t.value)}</span> <small>${esc(t.unit)}</small>` : esc(t.value)
    const bar = t.meter !== undefined && Number.isFinite(t.meter) ? `<dd>${meter(t.meter)}</dd>` : ''
    return `<div class="kpi"><dt>${label}</dt><dd class="v">${value}</dd>${bar}${t.delta ? `<dd>${deltaHtml(t.delta)}</dd>` : ''}${t.sub ? `<dd class="sub">${esc(t.sub)}</dd>` : ''}</div>`
  }).join('')}</dl>`
}

/** The measures and, when present, their chart in one dashboard panel. */
export function detailCard(measures: Tile[], chart = ''): string {
  return `<div class="card detail-card">${tiles(measures)}${chart}</div>`
}

/**
 * A row's whole days as small columns: the last `recent` days, which the figure counts, in moss; the `recent` before
 * them, which the chip compares with, paler; the rest faint. A missing day (null) draws nothing. With `labels` (one a
 * column), a tap on a column, a finger sliding across or the pointer over it shows that column's day and value beside
 * the chart (`format`, the page's script), and a tap there doesn't follow the row's link: the owner (2026-11-07)
 * couldn't read a column's number by touch.
 */
export function spark(values: (number | null)[], recent = 7, o: { labels?: string[]; format?: (v: number) => string; today?: number } = {}): string {
  const n = values.length
  const max = Math.max(0, ...values.map(v => (known(v) ? v : 0)))
  if (n < 2 || !(max > 0)) return ''
  const w = 104
  const h = 30
  const band = w / n
  const bars = values.map((v, i) => {
    if (!known(v) || v <= 0) return ''
    const bh = Math.max(1.5, (v / max) * (h - 2))
    // Today's column, not over yet, lighter (`today`, on a week whose later days are still to come).
    const cls = i === o.today ? 'now today' : i >= n - recent ? 'now' : i >= n - 2 * recent ? 'was' : 'old'
    return `<rect class="${cls}" data-i="${i}" x="${f2(i * band + 0.5)}" y="${f2(h - 1 - bh)}" width="${f2(Math.max(1, band - 1))}" height="${f2(bh)}" rx=".8"/>`
  }).join('')
  const svg = `<svg class="spark" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true"><line x1="0" x2="${w}" y1="${h - 0.5}" y2="${h - 0.5}"/>${bars}</svg>`
  if (o.labels?.length !== n) return svg
  const shown = values.map(v => (known(v) ? (o.format ?? fmt)(v) : '—'))
  return `<span class="spk" data-spark data-d="${esc(o.labels.join('|'))}" data-v="${esc(shown.join('|'))}">${svg}<span class="so" aria-hidden="true"></span></span>`
}

/**
 * A change as a chip: "+18%", or the difference itself while the counts are small ("+4"). Coloured only where more is
 * plainly better (`good: 'up'`); `vs` is read out after it. As data: its text, its tone (`plain` unless more is plainly
 * better and it changed), and what it compares with; chipHtml draws it.
 */
export type Chip = { text: string; tone: 'good' | 'bad' | 'plain'; vs: string }
export function chipOf(now: number, before: number, vs: string, good?: 'up'): Chip | undefined {
  if (!now && !before) return undefined
  const d = now - before
  const small = before < 10 || now < 10
  const v = small ? Math.abs(d) : Math.round((Math.abs(d) / before) * 100)
  // Coloured only past 5% (anything from nothing is past it).
  const tone = !d || !v || (before && Math.abs(d) / before <= 0.05) ? 'plain' : good === 'up' ? (d > 0 ? 'good' : 'bad') : 'plain'
  return { text: `${d > 0 ? '+' : d < 0 ? '−' : '±'}${fmt(v)}${small ? '' : '%'}`, tone, vs }
}
export const chipHtml = (c: Chip | undefined) =>
  c ? `<span class="chip${c.tone === 'plain' ? '' : ` ${c.tone}`}">${esc(c.text)}<span class="vh"> vs ${esc(c.vs)}</span></span>` : ''
