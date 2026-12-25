import { spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test } from 'vitest'

const ROOT = fileURLToPath(new URL('../../..', import.meta.url))
const CHECK_PERF = join(ROOT, 'apps/ios/scripts/check-perf.py')

/** Runs of the fling, each its five peaks in kB, saved as xcresulttool's metrics; then `check-perf.py --paired` on them. */
function paired(...runs: number[][]) {
  const dir = mkdtempSync(join(tmpdir(), 'aq-perf-'))
  const files = runs.map((measurements, i) => {
    const file = join(dir, `run-${i + 1}.json`)
    writeFileSync(file, JSON.stringify([{
      testIdentifier: 'PerformanceTests/testFlingingThroughTheFish()',
      testRuns: [{ metrics: [{ identifier: 'com.apple.dt.XCTMetric_Memory-com.aquatome.app.physical_peak', measurements }] }],
    }]))
    return file
  })
  const r = spawnSync('python3', [CHECK_PERF, '--paired', ...files], { encoding: 'utf8' })
  return { status: r.status, out: r.stdout + r.stderr }
}

// The reminders' first pair on 2026-12-20 (main, the change, main, the change), which sent them back for a trim. Main
// with their code compiled in and never called read higher still: the build, not the code.
const A1 = [72796.584, 72927.656, 73025.96, 73042.344, 72944.04]
const B1 = [73894.312, 73976.232, 74058.152, 73943.464, 74041.768]
const A2 = [73271.72, 73501.096, 73484.712, 73402.792, 73501.096]
const B2 = [73845.184, 74090.944, 74222.016, 74238.4, 74238.4]
const plus = (run: number[], kb: number) => run.map(v => v + kb)

test('a rise under about 1 MB is no rise shown, however clean the pair', () => {
  const r = paired(A1, B1, A2, B2)
  expect(r.status).toBe(0)
  expect(r.out).toContain('NO RISE SHOWN: +885 kB on average, under the floor of 1,000 kB')
})

test('a rise past the floor, past main’s own spread and with no overlap is shown, to be proven by its cause', () => {
  const r = paired(A1, plus(A1, 1500), plus(A1, 100), plus(A1, 1600))
  expect(r.status).toBe(0)
  expect(r.out).toContain("A RISE OF +1,500 kB SHOWN (main's spread 100 kB, no overlap): show its cause by taking the code out")
})

test('a rise within main’s own spread in the same turn is no rise shown', () => {
  const r = paired(A1, plus(A1, 2100), plus(A1, 3000), plus(A1, 3000))
  expect(r.out).toMatch(/NO RISE SHOWN: \+1,050 kB on average, within main's own spread of 3,000 kB in this turn; the ranges overlap/)
})

test('a rise whose runs overlap main’s is no rise shown', () => {
  const low = [72800, 72900, 73000, 73100, 73200]
  const r = paired(low, [73150, 74500, 74600, 74700, 74800], low, [73100, 74500, 74600, 74700, 74800])
  expect(r.out).toContain("NO RISE SHOWN: +1,600 kB on average, the ranges overlap (the change's lowest 73,100 kB, main's highest 73,200 kB)")
})

test('a run that crossed the two levels voids the pair', () => {
  // The cover's first run on 2026-12-18: three flings on the low level, two on the high one, its median on neither.
  const crossed = [74205.608, 74320.296, 74467.752, 84560.296, 84855.208]
  const r = paired(A1, crossed, A2, B2)
  expect(r.out).toContain('VOID: crossed the two levels')
  expect(r.out).toContain('run-2.json; read the pair again')
  expect(r.out).not.toContain('RISE')
})

test('a pair needs two runs of each, main first, each with the fling’s peak', () => {
  expect(paired(A1, B1).status).toBe(2)
  expect(paired(A1, B1, A2).status).toBe(2)
  const dir = mkdtempSync(join(tmpdir(), 'aq-perf-'))
  writeFileSync(join(dir, 'empty.json'), '[]')
  const r = spawnSync('python3', [CHECK_PERF, '--paired', ...Array(4).fill(join(dir, 'empty.json'))], { encoding: 'utf8' })
  expect(r.status).toBe(2)
  expect(r.stderr).toContain('no peak memory of PerformanceTests/testFlingingThroughTheFish()')
})

// The budget check (check-perf.py RESULT APP) on a run tried more than once (xcodebuild's -retry-tests-on-failure).
const LAUNCH = ['PerformanceTests/testLaunch()', 'com.apple.dt.XCTMetric_ApplicationLaunch-ApplicationFirstFramePresentationResponsive.duration']
const CPU = ['PerformanceTests/testFlingingThroughTheFish()', 'com.apple.dt.XCTMetric_CPU-com.aquatome.app.time']
const PEAK = ['PerformanceTests/testFlingingThroughTheFish()', 'com.apple.dt.XCTMetric_Memory-com.aquatome.app.physical_peak']
// One run on this Mac (iPhone 17, iOS 26.5), each method made to fail once and passed on its retry, 22 Dec: the first
// attempt's set, then the retry's, as xcresulttool gave them (rounded to the ms).
const LAUNCH_1 = [1.384, 1.425, 1.37, 1.38, 1.375]
const LAUNCH_2 = [1.377, 1.407, 1.375, 1.369, 1.385]
const CPU_1 = [1.407, 1.446, 1.377, 1.399, 1.429]
const CPU_2 = [1.407, 1.37, 1.402, 1.372, 1.398]
const PEAK_1 = [73566.632, 73632.168, 73533.864, 73714.088, 73615.784]
const PEAK_2 = [73533.864, 73697.704, 73796.008, 73697.704, 73697.704]
const FIRST_FAILED: [string, string][] = [['First Run', 'Failed'], ['Retry 1', 'Passed']]

type Method = { test: string; sets: Record<string, number[]>[]; tries?: [string, string][] }

/** Runs the budget check with an empty app (0 kB) on xcresulttool's metrics saved as JSON: alone, as main's check reads
 *  them, or with the tests' tree beside them where an attempt is named. */
function budget(...methods: Method[]) {
  const dir = mkdtempSync(join(tmpdir(), 'aq-perf-'))
  const metrics = methods.map(m => ({
    testIdentifier: m.test,
    testRuns: m.sets.map(set => ({ metrics: Object.entries(set).map(([identifier, measurements]) => ({ identifier, measurements })) })),
  }))
  const cases = methods.filter(m => m.tries).map(m => ({
    nodeType: 'Test Case', nodeIdentifier: m.test, name: m.test.split('/')[1], result: 'Passed',
    children: m.tries!.map(([name, result]) => ({ nodeType: 'Repetition', name, result })),
  }))
  const tests = { testNodes: [{ nodeType: 'Test Plan', children: [{ nodeType: 'UI test bundle', children: [{ nodeType: 'Test Suite', children: cases }] }] }] }
  const file = join(dir, 'perf.json')
  writeFileSync(file, JSON.stringify(cases.length ? { metrics, tests } : metrics))
  const env = { ...process.env }
  delete env.GITHUB_STEP_SUMMARY
  const r = spawnSync('python3', [CHECK_PERF, file, dir], { encoding: 'utf8', env })
  return { status: r.status, out: r.stdout + r.stderr }
}

const launch = (...sets: number[][]): Method => ({ test: LAUNCH[0], sets: sets.map(s => ({ [LAUNCH[1]]: s })) })
const fling = (...sets: [number[], number[]][]): Method => ({ test: CPU[0], sets: sets.map(([cpu, peak]) => ({ [CPU[1]]: cpu, [PEAK[1]]: peak })) })

test('one attempt each, as most runs are: each median budgeted, and no word of attempts', () => {
  const r = budget(launch(LAUNCH_1), fling([CPU_1, PEAK_1]))
  expect(r.status).toBe(0)
  expect(r.out).toContain('| Launch to the first screen answering touches | 1.38 s | 6.1 s | ✔ |')
  expect(r.out).toContain('| Memory at its peak while flinging through 800 fish | 73615.784 kB | 84900 kB | ✔ |')
  expect(r.out).not.toContain('set')
})

test('a method measured in two attempts is budgeted by its worse set, and the check says so', () => {
  // The fling's first attempt on the higher level a hosted runner reaches, over the budget, then its retry as measured:
  // main's check kept the retry's set alone and passed.
  const high = PEAK_1.map(v => v + 11500)
  const r = budget(launch(LAUNCH_1, LAUNCH_2), fling([CPU_1, high], [CPU_2, PEAK_2]))
  expect(r.status).not.toBe(0)
  expect(r.out).toContain('| Memory at its peak while flinging through 800 fish | 85115.784 kB | 84900 kB | ✘ |')
  expect(r.out).toContain('Memory at its peak while flinging through 800 fish: 2 sets, one an attempt, in the order they ran, medians 85115.784, 73697.704 kB: the worse budgeted')
  expect(r.out).toContain('Launch to the first screen answering touches: 2 sets, one an attempt, in the order they ran, medians 1.38, 1.377 s: the worse budgeted')
  expect(r.out).toContain('| Launch to the first screen answering touches | 1.38 s | 6.1 s | ✔ |')
})

test('an attempt that failed before its measurements were kept is named, and the retry’s set budgeted', () => {
  const r = budget(launch(LAUNCH_1), { ...fling([CPU_2, PEAK_2]), tries: FIRST_FAILED })
  expect(r.status).toBe(0)
  expect(r.out).toContain('PerformanceTests/testFlingingThroughTheFish(): 2 attempts (First Run Failed, Retry 1 Passed), 1 set(s) of measurements: First Run (Failed) failed before its measurements were kept')
  expect(r.out).toContain('| Memory at its peak while flinging through 800 fish | 73697.704 kB | 84900 kB | ✔ |')
})

test('a set reading 0 among several fails, as one alone does', () => {
  // Read 0 in the first attempt: main's check kept the retry's set alone and passed.
  const r = budget(launch(LAUNCH_1), fling([[0, 0, 0, 0, 0], PEAK_1], [CPU_2, PEAK_2]))
  expect(r.status).not.toBe(0)
  expect(r.out).toContain('| CPU time flinging through 800 fish | not measured | 4.4 s | ✘ |')
})

test('a paired run with two sets of the peak reads the worse, and says so', () => {
  const dir = mkdtempSync(join(tmpdir(), 'aq-perf-'))
  const file = (name: string, ...sets: number[][]) => {
    writeFileSync(join(dir, name), JSON.stringify([{ testIdentifier: PEAK[0], testRuns: sets.map(measurements => ({ metrics: [{ identifier: PEAK[1], measurements }] })) }]))
    return join(dir, name)
  }
  const r = spawnSync('python3', [CHECK_PERF, '--paired', file('a.json', A1), file('b.json', plus(A1, 2000), B1), file('c.json', plus(A1, 100)), file('d.json', plus(A1, 1600))], { encoding: 'utf8' })
  expect(r.stdout).toContain('b.json: 2 sets of the peak in it (one an attempt): the worse read')
  expect(r.stdout).toContain("A RISE OF +1,750 kB SHOWN")
})
