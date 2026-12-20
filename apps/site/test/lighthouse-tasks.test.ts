import { expect, test } from 'vitest'
import { longTasks } from '../e2e/lighthouse-tasks'

// 20 Dec: every phone try over its blocking-time budget on the live site had one long task just after the document came
// in, and the saved reports keep no trace to tell which script ran in it. A try over the budget now prints its long tasks.
const PAGE = 'https://aquatome.com/ca/'
const at = (ms: number) => 1_000_000 + ms * 1000
const nav = (pid: number, tid: number, url = PAGE, main = true) =>
  ({ name: 'navigationStart', ph: 'R', ts: at(0), pid, tid, args: { data: { isLoadingMainFrame: main, documentLoaderURL: url } } })
const x = (name: string, start: number, dur: number, data?: Record<string, unknown>, pid = 1, tid = 1) =>
  ({ name, ph: 'X', ts: at(start), dur: dur * 1000, pid, tid, ...(data ? { args: { data } } : {}) })

test("a long task on the page's main thread prints when it began, how long it ran and its longest steps", () => {
  const events = [
    nav(1, 1),
    x('RunTask', 334, 867),
    x('ParseHTML', 334, 866, { url: PAGE }),
    x('EvaluateScript', 340, 850, { url: PAGE, lineNumber: 12 }),
    x('v8.compile', 340, 0.5, { url: PAGE }),
    x('RunTask', 1300, 40),
    x('RunTask', 2001, 60),
    x('FunctionCall', 2002, 55, { url: 'https://aquatome.com/_astro/filter-list.js', lineNumber: 3, functionName: 'load' }),
    x('EventDispatch', 2058, 2, { type: 'scroll' }),
  ]
  expect(longTasks(events)).toEqual([
    `867 ms at 334 ms: ParseHTML ${PAGE} 866 ms, EvaluateScript ${PAGE}:12 850 ms`,
    '60 ms at 2001 ms: FunctionCall https://aquatome.com/_astro/filter-list.js:3 load 55 ms, EventDispatch (scroll) 2 ms',
  ])
  expect(longTasks(events, 1000)).toEqual([])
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
