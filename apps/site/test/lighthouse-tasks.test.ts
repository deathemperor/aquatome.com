import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { blockingLog, longTasks } from '../e2e/lighthouse-tasks'

// 20 Dec: every phone try over its blocking-time budget on the live site had one long task just after the document came
// in, and the saved reports keep no trace to tell which script ran in it. A try over the budget now prints its long tasks.
const PAGE = 'https://aquatome.com/ca/'
const at = (ms: number) => 1_000_000 + ms * 1000
const nav = (pid: number, tid: number, url = PAGE, main = true, start = 0) =>
  ({ name: 'navigationStart', ph: 'R', ts: at(start), pid, tid, args: { data: { isLoadingMainFrame: main, documentLoaderURL: url } } })
const x = (name: string, start: number, dur: number, data?: Record<string, unknown>, pid = 1, tid = 1) =>
  ({ name, ph: 'X', ts: at(start), dur: dur * 1000, pid, tid, ...(data ? { args: { data } } : {}) })

test("a long task on the page's main thread prints when it began, how long it ran and its longest steps", () => {
  const events = [
    nav(1, 1),
    x('RunTask', 334, 867),
    x('ParseHTML', 334, 866, { url: PAGE }),
    x('EvaluateScript', 340, 850, { url: PAGE, lineNumber: 12, columnNumber: 615 }),
    x('v8.compile', 340, 0.5, { url: PAGE }),
    x('RunTask', 1300, 40),
    x('RunTask', 2001, 60),
    x('FunctionCall', 2002, 55, { url: 'https://aquatome.com/_astro/filter-list.js', lineNumber: 3, functionName: 'load' }),
    x('EventDispatch', 2058, 2, { type: 'scroll' }),
  ]
  expect(longTasks(events)).toEqual([
    `867 ms at 334 ms: ParseHTML ${PAGE} 866 ms, EvaluateScript ${PAGE}:12:615 850 ms`,
    '60 ms at 2001 ms: FunctionCall https://aquatome.com/_astro/filter-list.js:3 load 55 ms, EventDispatch (scroll) 2 ms',
  ])
  expect(longTasks(events, 1000)).toEqual([])
})

// 20 Dec 14:43Z (GitHub): the log named /cay/ line 11, the page's last, which holds four inline scripts; the column tells
// them apart. A column with no line means nothing, so it prints only with one.
test("a script's step prints its column after its line, and no column without a line", () => {
  const events = [
    nav(1, 1),
    x('RunTask', 180, 210),
    x('EvaluateScript', 180, 204, { url: PAGE, lineNumber: 9, columnNumber: 3088 }),
    x('RunTask', 400, 60),
    x('EvaluateScript', 400, 55, { url: PAGE, columnNumber: 3088 }),
  ]
  expect(longTasks(events)).toEqual([
    `210 ms at 180 ms: EvaluateScript ${PAGE}:9:3088 204 ms`,
    `60 ms at 400 ms: EvaluateScript ${PAGE} 55 ms`,
  ])
})

test("only the page's own main thread counts: not a frame's, another process's, or the blank page before it", () => {
  const events = [
    nav(1, 1, 'about:blank'),
    nav(2, 9, 'https://challenges.cloudflare.com/x', false),
    nav(1, 1),
    x('RunTask', 100, 200, undefined, 2, 9),
    x('RunTask', 100, 200, undefined, 3, 1),
    x('RunTask', 100, 200, undefined, 1, 2),
    x('RunTask', 300, 80),
  ]
  expect(longTasks(events)).toEqual(['80 ms at 300 ms: no step of 1 ms or more'])
  // No navigation of the page in the trace: nothing to print.
  expect(longTasks(events.filter(e => e.name !== 'navigationStart'))).toEqual([])
})

test("the page's last navigation, as Lighthouse takes it: its process and thread, its time, nothing before it", () => {
  const events = [
    nav(1, 1, 'http://aquatome.com/ca/'),
    x('RunTask', 50, 300),
    nav(4, 1, PAGE, true, 1000),
    x('RunTask', 900, 300, undefined, 4, 1),
    x('ThreadControllerImpl::RunTask', 1100, 70, undefined, 4, 1),
    { name: 'RunTask', ph: 'X', ts: at(1200), pid: 4, tid: 1 },
    x('RunTask', 1300, 80, undefined, 4, 1),
    { name: 'EvaluateScript', ph: 'X', ts: at(1301), pid: 4, tid: 1, args: { data: { url: PAGE } } },
  ]
  expect(longTasks(events)).toEqual(['70 ms at 100 ms: no step of 1 ms or more', '80 ms at 300 ms: no step of 1 ms or more'])
  // No trace at all, as a run without one would give: nothing printed, nothing thrown.
  expect(longTasks(undefined)).toEqual([])
})

test("at most ten tasks, the longest, in the order they ran, six steps each; an address's query isn't printed", () => {
  const events = [
    nav(1, 1),
    ...Array.from({ length: 12 }, (_, i) => x('RunTask', 1000 * i, 51 + i)),
    ...Array.from({ length: 8 }, (_, i) => x('FunctionCall', 11_000 + i, 2 + i, { url: i % 2 ? `https://static.example/s.js?zone=${'z'.repeat(200)}` : 'https://static.example/s.js?zone=z#frag', lineNumber: i })),
    x('RunTask', 20_000, 70),
    x('EvaluateScript', 20_000, 60, { url: `https://static.example/${'p'.repeat(300)}#frag`, functionName: 'f'.repeat(300) }),
  ]
  const printed = longTasks(events)
  expect(printed.map(t => t.split(':')[0])).toEqual(['54 ms at 3000 ms', '55 ms at 4000 ms', '56 ms at 5000 ms', '57 ms at 6000 ms', '58 ms at 7000 ms', '59 ms at 8000 ms', '60 ms at 9000 ms', '61 ms at 10000 ms', '62 ms at 11000 ms', '70 ms at 20000 ms'])
  expect(printed.at(-2)).toBe(`62 ms at 11000 ms: ${[7, 6, 5, 4, 3, 2].map(i => `FunctionCall https://static.example/s.js?…:${i} ${i + 2} ms`).join(', ')}`)
  // A long address and a long name are cut, the address at its fragment too.
  expect(printed.at(-1)).toBe(`70 ms at 20000 ms: EvaluateScript https://static.example/${'p'.repeat(96)}… ${'f'.repeat(59)}… 60 ms`)
  expect(printed.join('\n')).not.toMatch(/zone=|frag/)
})

test('the log never throws, whatever the trace holds, and says what it could read', () => {
  const head = 'phone /ca/: blocking time 3522 ms'
  const bad = { name: 'navigationStart', ph: 'R', ts: 1, pid: 1, tid: 1, get args(): never { throw new Error('bad trace at https://reports.example/r?key=fictional#f') } }
  // An error that can't be told: its own toString throws.
  const unspeakable = { traceEvents: [{ get name(): never { throw { toString: () => { throw new Error('no') } } } }] }
  for (const trace of [undefined, null, 'trace', 7, {}, { traceEvents: null }, { traceEvents: 'x' }, { traceEvents: [null] }, { traceEvents: [1, 'a', {}] }, { traceEvents: [bad] }, unspeakable]) {
    const line = blockingLog(head, trace, 4)
    expect(line.startsWith(head), String(line)).toBe(true)
    expect(line).not.toMatch(/key=|fictional|#f\b|secret/)
  }
  expect(blockingLog(head, { traceEvents: [bad] }, 4)).toBe(`${head}: the trace couldn't be read (Error: bad trace at https://reports.example/r?…)`)
  expect(blockingLog(head, unspeakable, 4)).toBe(`${head}: the trace couldn't be read (no reason given)`)
  // An error over several lines prints on one; an address's name and password don't print.
  const multiline = { traceEvents: [{ get name(): never { throw new Error('one\ntwo https://user:secret@reports.example/r') } }] }
  expect(blockingLog(head, multiline, 4)).toBe(`${head}: the trace couldn't be read (Error: one two https://reports.example/r)`)
  // Taken out before the line is cut, so a cut can't leave part of one; every one, not only the first.
  const thrown = (m: string) => ({ traceEvents: [{ get name(): never { throw new Error(m) } }] })
  const long = blockingLog(head, thrown(`${'x'.repeat(60)} https://${'u'.repeat(250)}:p?w#d@reports.example/r`), 4)
  expect(long).toBe(`${head}: the trace couldn't be read (Error: ${'x'.repeat(60)} https://reports.example/r)`)
  expect(blockingLog(head, thrown('https://a:secret@one.example/ and https://b:secret@two.example/'), 4)).toBe(`${head}: the trace couldn't be read (Error: https://one.example/ and https://two.example/)`)
  expect(blockingLog(head, undefined, 4)).toBe(`${head}: no trace to read`)
  // Over 50 ms once slowed by the try's own setting: a phone's is 4, a computer's 1; anything else counts as 1.
  const events = [nav(1, 1), x('RunTask', 300, 20)]
  expect(blockingLog(head, { traceEvents: events }, 4)).toBe(`${head}, its tasks over 12.5 ms as measured\n  20 ms at 300 ms: no step of 1 ms or more`)
  for (const slowdown of [1, undefined, 0, -4, '4']) expect(blockingLog(head, { traceEvents: events }, slowdown)).toBe(`${head}, its tasks over 50 ms as measured\n  (none in the trace)`)
})

test("the spec prints the log only for a try already over its budget, after the budget's own check", () => {
  const spec = readFileSync(new URL('../e2e/lighthouse.spec.ts', import.meta.url), 'utf8')
  const calls = spec.split('\n').filter(l => l.includes('blockingLog('))
  expect(calls.map(l => l.trim().replace(/blockingLog\(.*/, ''))).toEqual(['if (got.tbt > budget.tbt) console.log('])
  expect(spec.indexOf('expect.soft(got.tbt')).toBeGreaterThan(0)
  expect(spec.indexOf('expect.soft(got.tbt')).toBeLessThan(spec.indexOf('console.log(blockingLog('))
})
