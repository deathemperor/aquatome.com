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
