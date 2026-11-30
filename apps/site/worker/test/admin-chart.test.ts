import { expect, test } from 'vitest'
import { barWords, chipOf, dayChart, deltaHtml, deltaOf, lastDays, meter, niceTop, rankTable, spark, tiles, usd } from '../admin/chart'

const days = (n: number) => lastDays(new Date('2026-11-02T10:00:00Z'), n)
/** Each column's data: its readout's day, and the values it reads out. */
const cols = (html: string) => [...html.matchAll(/<li(?: class="([^"]*)")? data-d="([^"]*)" data-v="([^"]*)">/g)].map(m => ({ cls: m[1] ?? '', d: m[2]!, v: m[3]!.split('|') }))
/** The marks of each column: tone and classes, bottom and height in % of the plot. */
const marks = (html: string) => [...html.matchAll(/<li[^>]*>(.*?)<\/li>/g)].map(m => [...m[1]!.matchAll(/<i class="([^"]+)" style="--b:([-\d.]+);--h:([\d.]+)"><\/i>/g)].map(x => ({ cls: x[1]!, b: Number(x[2]), h: Number(x[3]) })))
const ticks = (html: string) => [...html.matchAll(/<div class="yax"[^>]*>(.*?)<\/div>/g)].flatMap(m => [...m[1]!.matchAll(/<span style="--y:([\d.]+)">([^<]+)<\/span>/g)].map(x => [Number(x[1]), x[2]]))

test('days: the n days ending today, oldest first; today is the viewer\'s', () => {
  expect(days(3)).toEqual(['2026-10-31', '2026-11-01', '2026-11-02'])
  expect(lastDays(new Date('2026-03-01T23:59:00Z'), 2)).toEqual(['2026-02-28', '2026-03-01'])
  // 23:30 UTC on the 3rd is the 4th in Vietnam, and still the 3rd in New York.
  expect(lastDays(new Date('2026-11-03T23:30:00Z'), 2, 'Asia/Ho_Chi_Minh')).toEqual(['2026-11-03', '2026-11-04'])
  expect(lastDays(new Date('2026-11-04T02:30:00Z'), 1, 'America/New_York')).toEqual(['2026-11-03'])
})

test('axis tops are round: 1, 2, 2.5, 5 times a power of ten', () => {
  expect([0, 0.37, 3, 7, 12, 260, 1001].map(niceTop)).toEqual([1, 0.5, 5, 10, 20, 500, 2000])
})

test('a chart with no days, only zeros or only missing days says so, with no plot', () => {
  for (const [d, v] of [[[], []], [days(30), days(30).map(() => 0)], [days(5), days(5).map(() => null)]] as [string[], (number | null)[]][]) {
    const html = dayChart({ id: 'c', title: 'Clicks', days: d, series: [{ label: 'Clicks', values: v }], empty: 'No clicks yet.' })
    expect(html).toContain('No clicks yet.')
    expect(html).not.toContain('data-plot')
    expect(html).toContain('<h3 id="c-t">Clicks</h3>')
  }
})

test('a selectable weekly chart describes only recorded weeks as having a peak', () => {
  const weeks = ['2026-10-26', '2026-11-02']
  const chart = (values: (number | null)[]) => dayChart({
    id: 'w', title: 'Readers', days: weeks, period: 'week', selectDay: true, series: [{ label: 'Readers', values }],
  })
  const missing = chart([null, null])
  expect(missing).toContain('No weeks recorded.')
  expect(missing).not.toContain('Highest:')
  const recorded = chart([null, 0])
  expect(recorded).toContain('Highest: the week of 2 Nov.')
  expect(recorded).toContain('1 week not recorded.')
})

test('the growth peak uses the same signed total as the selected day', () => {
  const html = dayChart({
    id: 'g', title: 'Growth', days: days(2), lanes: 'growth',
    series: [{ label: 'Fish', values: [10, 5] }, { label: 'Plants', values: [-9, 0] }],
  })
  expect(cols(html).map(column => column.v)).toEqual([['1'], ['5']])
  expect(html).toContain('Highest: 2 Nov.')
})

test('one day: one column centred, its readout and table row; the period total reads first', () => {
  const html = dayChart({ id: 'one', title: 'One day', days: days(1), series: [{ label: 'Calls', values: [7] }] })
  expect(cols(html)).toEqual([{ cls: '', d: 'Mon 2 Nov', v: ['7'] }])
  expect(marks(html)).toEqual([[{ cls: 's1 cap', b: 0, h: 70 }]])
  expect(html).toContain('<span class="when">1 day</span><span class="v"><b>7</b></span>')
  expect(html).toContain('<tr><th>2 Nov</th><td>7</td></tr>')
  expect(html).toContain('<span style="--x:50">2 Nov</span>')
  expect(html).toContain('1 day, from 2 Nov to 2 Nov.')
  expect(html).toContain('data-plot role="group" tabindex="0"')
  expect(html).toContain('aria-labelledby="one-t" aria-describedby="one-d"')
})

test('thirty days: today lighter and said so, every seventh day back from today labelled, a table newest first, the peak in the summary', () => {
  const vals = days(30).map((_, i) => i)
  const html = dayChart({ id: 'm', title: 'Thirty days', days: days(30), series: [{ label: 'Readers', values: vals }], partialLast: true })
  const c = cols(html)
  expect(c).toHaveLength(30)
  // Day 0 is 0: no mark drawn for it.
  expect(marks(html).filter(m => m.length)).toHaveLength(29)
  expect(c[29]).toEqual({ cls: 'today', d: 'Today 2 Nov · so far', v: ['29'] })
  expect(c[28]!.d).toBe('Yesterday 1 Nov')
  expect(c[0]!.d).toBe('Sun 4 Oct')
  expect([...html.matchAll(/<span(?: class="(s|e)")? style="--x:[\d.]+">(\d+ [A-Z][a-z]{2})<\/span>/g)].map(m => [m[1] ?? 'mid', m[2]])).toEqual([['s', '5 Oct'], ['mid', '12 Oct'], ['mid', '19 Oct'], ['mid', '26 Oct'], ['e', '2 Nov']])
  expect(html.indexOf('<th>2 Nov (today)</th>')).toBeLessThan(html.indexOf('<th>4 Oct</th>'))
  expect(html).toContain('30 days, from 4 Oct to 2 Nov. Readers: 435 in all. Highest: 2 Nov.')
  expect(html).toContain('<b>435</b>') // 0 + 1 + … + 29
  // One series: no key, the title names it.
  expect(html).not.toContain('class="key')
})

test('stacked parts: keyed in the readout, a 2px gap above each lower part, one round top; a context series is muted', () => {
  const html = dayChart({ id: 's', title: 'By outcome', days: days(3), series: [{ label: 'Yes', values: [2, 0, 1] }, { label: 'No', values: [1, 0, 0] }, { label: 'Stopped', values: [0, 4, 1], tone: 'mute' }] })
  expect(html).toContain('<span class="v"><i class="key s1"></i><b>3</b> Yes</span><span class="v"><i class="key s2"></i><b>1</b> No</span><span class="v"><i class="key mute"></i><b>5</b> Stopped</span>')
  expect(cols(html)[0]).toMatchObject({ d: 'Sat 31 Oct', v: ['2', '1', '0'] })
  // Top 5: day one is 2 of moss from 0, then 1 of water on it with the gap and the round top.
  expect(marks(html)[0]).toEqual([{ cls: 's1', b: 0, h: 40 }, { cls: 's2 up cap', b: 40, h: 20 }])
  expect(marks(html)[1]).toEqual([{ cls: 'mute cap', b: 0, h: 80 }])
  expect(ticks(html).map(t => t[1])).toEqual(['0', '5'])
})

test('a whole behind its part: sessions pale, readers on them, both read out', () => {
  const html = dayChart({ id: 'w', title: 'Tabs and readers', days: days(2), series: [{ label: 'Readers', values: [3, 4] }], whole: { label: 'Tabs', values: [8, 10] } })
  expect(marks(html)[1]).toEqual([{ cls: 'whole', b: 0, h: 100 }, { cls: 's1 cap', b: 0, h: 40 }])
  expect(cols(html)[1]!.v).toEqual(['4', '10'])
  expect(html).toContain('<i class="key whole"></i><b>18</b> Tabs')
  expect(html).toContain('<th>Readers</th><th>Tabs</th>')
})

test('a negative day hangs below a zero line, its own tick under it; a missing day is marked, not drawn as zero', () => {
  const html = dayChart({ id: 'n', title: 'Items added', days: days(4), series: [{ label: 'Fish', values: [6, -2, null, 3] }, { label: 'Plants', values: [0, -1, null, 1] }], missing: 'not saved that day' })
  // Top 10, bottom 5: zero sits a third of the way up.
  expect(ticks(html)).toEqual([[0, '−5'], [33.33, '0'], [100, '10']])
  expect(html).toContain('<b class="zero" style="--y:33.33">')
  expect(marks(html)[1]).toEqual([{ cls: 's1 neg', b: 20, h: 13.33 }, { cls: 's2 neg dn cap', b: 13.33, h: 6.67 }])
  expect(cols(html)[2]).toEqual({ cls: 'miss', d: 'Sun 1 Nov · not saved that day', v: ['—', '—'] })
  expect(marks(html)[2]).toEqual([])
  expect(html).toContain('<tr><th>1 Nov</th><td>—</td><td>—</td></tr>')
  expect(html).toContain('1 day not recorded.')
  // Totals leave the missing day out rather than count it as 0.
  expect(html).toContain('<b>7</b> Fish')
})

test('a count axis never shows a half: 0 and 5, not 2,5; money keeps its middle and its $', () => {
  const counts = dayChart({ id: 'k', title: 'Count', days: days(3), series: [{ label: 'Accounts', values: [1, 3, 5] }] })
  expect(ticks(counts).map(t => t[1])).toEqual(['0', '5'])
  const money = dayChart({ id: 'u', title: 'Cost', days: days(3), series: [{ label: 'Cost', values: [0.1, 0.3, 0.45] }], format: usd, tickPrefix: '$' })
  expect(ticks(money).map(t => t[1])).toEqual(['$0', '$0.25', '$0.5'])
  expect(money).toContain('<b>$0.85</b>')
  // Under a cent, each line says its own amount.
  const cents = dayChart({ id: 'v', title: 'Cost', days: days(2), series: [{ label: 'Cost', values: [0.004, 0.01] }], format: usd, tickPrefix: '$' })
  expect(ticks(cents).map(t => t[1])).toEqual(['$0', '$0.005', '$0.01'])
  // The axis gutter is as wide as its longest number.
  expect(cents).toContain('--gut:6')
})

test('labels are escaped wherever they appear; a long one stays whole', () => {
  const long = 'Guides, video guides, translations and the pages the engine rewrote this week, every one of them'
  const html = dayChart({ id: 'x', title: '<b>t</b>', days: days(2), series: [{ label: '<i>a</i>', values: [1, 2] }, { label: long, values: [1, 1] }] })
  expect(html).not.toContain('<b>t</b>')
  expect(html).not.toContain('<i>a</i>')
  expect(html).toContain('&lt;i&gt;a&lt;/i&gt;')
  expect(html).toContain(`<b>2</b> ${long}</span>`)
})

test('ranked bars: each under its label from one baseline, numbers in their own column; a part inside; negatives left of a zero mark', () => {
  const t = rankTable([{ label: 'google', value: 50, cells: ['10'] }, { label: 'facebook', value: 25 }], ['Source', 'Tabs', 'Readers'])
  expect(t).toContain('<th><span class="lb">google</span><span class="track" aria-hidden="true"><span class="bar" style="--x:0;--w:100"></span></span></th><td>50</td><td>10</td>')
  expect(t).toContain('style="--x:0;--w:50"')
  expect(rankTable([], ['A', 'B'])).toContain('None yet.')
  // All zero: rows, no bars.
  expect(rankTable([{ label: 'a', value: 0 }], ['A', 'B'])).not.toContain('class="bar')
  const parts = rankTable([{ label: 'google', value: 40, part: 10, cells: ['10'] }], ['Source', 'Tabs', 'Readers'], undefined, { part: 'Readers' })
  expect(parts).toContain('<span class="bar parts" style="--x:0;--w:100"><i style="--p:25"></i></span>')
  expect(parts).toContain('<caption><span><i class="key s1"></i>Readers</span><span><i class="key whole"></i>Tabs</span></caption>')
  const signed = rankTable([{ label: 'a', value: 30 }, { label: 'b', value: -10 }], ['Source', 'Items added'], n => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n)}`)
  expect(signed).toContain('<span class="track signed" style="--z:25" aria-hidden="true"><span class="bar" style="--x:25;--w:75"></span></span>')
  expect(signed).toContain('<span class="bar neg" style="--x:0;--w:25"></span>')
  expect(signed).toContain('<td>−10</td>')
})

test('tiles, meters and changes', () => {
  expect(deltaHtml({ now: 112, before: 100, vs: 'the 7 days before', good: 'up' })).toBe('<span class="delta good">+12% vs the 7 days before</span>')
  expect(deltaHtml({ now: 92, before: 100, vs: 'x', good: 'up' })).toContain('class="delta bad">−8%')
  expect(deltaHtml({ now: 150, before: 100, vs: 'x' })).toContain('class="delta flat">+50%')
  expect(deltaHtml({ now: 5, before: 0, vs: 'the period before' })).toContain('the period before: 0')
  expect(deltaHtml({ now: 0, before: 0, vs: 'the period before' })).toContain('same as the period before')
  expect(tiles([{ label: 'Readers', value: '1,234', href: '/_ab/doc-gia/' }])).toContain('<a href="/_ab/doc-gia/">Readers</a>')
  expect([usd(0), usd(0.0084), usd(1.5), usd(1234.5)]).toEqual(['$0.00', '$0.0084', '$1.50', '$1,234.50'])
  // A share is held to 0–100%; one that can't be worked out draws nothing.
  expect(meter(0.69)).toBe('<span class="meter" aria-hidden="true"><span style="--w:69"></span></span>')
  expect(meter(1.4, 'warn')).toContain('class="meter warn"')
  expect(meter(1.4)).toContain('--w:100')
  expect(meter(-1)).toContain('--w:0')
  expect(meter(NaN)).toBe('')
  expect(tiles([{ label: 'With a photo', value: '89%', meter: 0.89 }])).toContain('<dd><span class="meter"')
  expect(tiles([{ label: 'With a photo', value: '—', meter: NaN }])).not.toContain('meter')
})

test('a row\'s small columns: the last seven dark, the seven before pale, the rest faint; nothing for one day or all zeros', () => {
  const html = spark(Array.from({ length: 30 }, () => 2))
  expect(html.match(/class="now"/g)).toHaveLength(7)
  expect(html.match(/class="was"/g)).toHaveLength(7)
  expect(html.match(/class="old"/g)).toHaveLength(16)
  // A small value still shows; a missing or zero day draws nothing.
  const small = spark([100, 1, 0, null])
  expect(small.match(/<rect/g)).toHaveLength(2)
  expect(small).toMatch(/height="1.5"/)
  expect(spark([5])).toBe('')
  expect(spark([0, 0, 0])).toBe('')
  expect(spark([null, null])).toBe('')
})

test('each bar\'s words for the app: an axis label, then its figure, its day and the other series; today and the days after it said so', () => {
  const c = { id: 'f', title: 'By outcome', days: days(3), series: [{ label: 'Named', values: [21, null, 4] }, { label: 'Stopped', values: [1, null, 0], tone: 'mute' as const }], partialLast: true }
  expect(barWords(c)).toEqual({
    labels: ['Sat', 'Sun', 'Today'],
    readouts: [
      { title: '21 named', detail: 'Sat 31 Oct · 1 stopped' },
      { title: 'named: not recorded', detail: 'Sun 1 Nov · stopped: not recorded' },
      { title: '4 named', detail: 'Mon 2 Nov, so far · 0 stopped' },
    ],
  })
  // A week, Monday to Sunday: today on Thursday, the days after it still to come; money as dollars.
  const week = ['2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05', '2026-11-06', '2026-11-07', '2026-11-08']
  const w = barWords({ id: 'a', title: 'Found an answer', days: week, today: 3, series: [{ label: 'Found an answer', values: [3, 1, 0, 21, null, null, null] }], whole: { label: 'Readers', values: [5, 2, 1, 29, null, null, null] } })
  expect(w.labels).toEqual(['Mon', 'Tue', 'Wed', 'Today', 'Fri', 'Sat', 'Sun'])
  expect(w.readouts[3]).toEqual({ title: '21 found an answer', detail: 'Thu 5 Nov, so far · 29 readers' })
  expect(w.readouts[4]).toEqual({ title: 'Still to come', detail: 'Fri 6 Nov' })
  expect(barWords({ id: 'u', title: 'Cost', days: week.slice(0, 2), series: [{ label: 'Cost', values: [1234.5, 0.004] }], unit: 'usd' }).readouts.map(r => r.title)).toEqual(['$1,234.50 cost', '$0.0040 cost'])
  // Weeks: each its Monday.
  expect(barWords({ id: 'k', title: 'Readers', days: ['2026-10-26', '2026-11-02'], period: 'week', partialLast: true, series: [{ label: 'Readers', values: [80, 40] }] }))
    .toEqual({ labels: ['26 Oct', '2 Nov'], readouts: [{ title: '80 readers', detail: 'Week of 26 Oct' }, { title: '40 readers', detail: 'Week of 2 Nov, so far' }] })
  // More than a week of days: dates, not weekdays.
  expect(barWords({ id: 'm', title: 'x', days: days(8), series: [{ label: 'x', values: Array(8).fill(1) }] }).labels[0]).toBe('26 Oct')
})

test('a last day kept by a nightly save, not by the clock: its own words, and no "today" or "yesterday" around it', () => {
  const c = { id: 'n', title: 'Items', days: days(3), partialLast: true, lastSays: 'closes at 03:17', series: [{ label: 'Fish', values: [1, 2, 3] }] }
  const html = dayChart(c)
  expect(cols(html).map(x => x.d)).toEqual(['Sat 31 Oct', 'Sun 1 Nov', 'Mon 2 Nov · closes at 03:17'])
  expect(cols(html)[2]!.cls).toBe('today')
  expect(html).toContain('<th>2 Nov (closes at 03:17)</th>')
  expect(html).not.toContain('Today')
  const words = barWords(c)
  expect(words.labels[2]).toBe('Mon')
  expect(words.readouts[2]).toEqual({ title: '3 fish', detail: 'Mon 2 Nov · closes at 03:17' })
  // Without it, the last day is today, as before.
  const { lastSays: _, ...today } = c
  expect(cols(dayChart(today))[2]!.d).toBe('Today 2 Nov · so far')
  expect(barWords(today).labels[2]).toBe('Today')
})

test('a change is coloured only past 5%', () => {
  expect(deltaOf({ now: 105, before: 100, vs: 'x', good: 'up' }).tone).toBe('flat')
  expect(deltaOf({ now: 106, before: 100, vs: 'x', good: 'up' }).tone).toBe('good')
  expect(deltaOf({ now: 94, before: 100, vs: 'x', good: 'up' }).tone).toBe('bad')
  expect(chipOf(105, 100, 'x', 'up')?.tone).toBe('plain')
  expect(chipOf(4, 1, 'x', 'up')?.tone).toBe('good')
  expect(chipOf(1, 0, 'x', 'up')?.tone).toBe('good')
})
