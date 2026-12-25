import { spawn, spawnSync, unlowered, withSimRunTurn } from './sim-run-turn'
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { setPriority, tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test } from 'vitest'
import { slow } from '@aq/schema/test-time'

const ROOT = fileURLToPath(new URL('../../..', import.meta.url))
const SIM_RUN = join(ROOT, 'apps/ios/scripts/sim-run.py')
// sim-run.py as it was on main until 2026-12-19, before a waiting run kept its place: each checkout queues with its own
// copy, so the two share the queue until every branch has the newer one.
const OLD_SIM_RUN = join(ROOT, 'packages/engine/test/fixtures/sim-run-before-places/sim-run.py')
const HOOK = join(ROOT, '.claude/hooks/sim-run-only.sh')
const NEXT_TURN = join(ROOT, 'scripts/next-turn.py')
const CHECKS = join(ROOT, 'scripts/checks.sh')
const hasLockf = spawnSync('sh', ['-c', 'command -v lockf']).status === 0

const until = async (ok: () => boolean) => { while (!ok()) await new Promise(r => setTimeout(r, 25)) }
const wait = (ms: number) => new Promise(r => setTimeout(r, ms))
const home = () => mkdtempSync(join(tmpdir(), 'aq-load-'))

test('a simulator run waits for the one before it, across checkouts', async () => {
  const dir = home()
  const env = { ...process.env, HOME: dir }
  const first = spawn(SIM_RUN, ['sh', '-c', `touch ${dir}/first; for i in $(seq 1200); do [ -f ${dir}/release ] && break; sleep 0.05; done`], { env, stdio: 'ignore' })
  // Each run's end, heard from its start: the second can finish before node has seen the first close (CI, 2026-11-08).
  const firstEnd = new Promise(r => first.on('close', r))
  await until(() => existsSync(`${dir}/first`))
  const second = spawn(SIM_RUN, ['sh', '-c', `touch ${dir}/second`], { env, stdio: 'ignore' })
  const secondEnd = new Promise(r => second.on('close', r))
  await wait(500)
  expect(existsSync(`${dir}/second`)).toBe(false)
  writeFileSync(`${dir}/release`, '')
  expect(await secondEnd).toBe(0)
  expect(await firstEnd).toBe(0)
}, slow(30_000))

test("a job's stop reaches the command, and the turn passes on", async () => {
  const dir = home()
  const env = { ...process.env, HOME: dir }
  const run = spawn(SIM_RUN, ['sh', '-c', `trap 'touch ${dir}/stopped; exit 7' TERM; touch ${dir}/up; while :; do sleep 0.05; done`], { env, stdio: 'ignore' })
  await until(() => existsSync(`${dir}/up`))
  run.kill('SIGTERM')
  expect(await new Promise(r => run.on('close', r))).toBe(7)
  expect(existsSync(`${dir}/stopped`)).toBe(true)
  expect(spawnSync(SIM_RUN, ['true'], { env }).status).toBe(0)
}, slow(30_000))

// The photos cycle of 2026-11-08, under load: the stop came while Popen was still returning, before this script knew its
// command, so it ended alone (143) and left the command running with no parent. Here the stop comes at that moment on
// purpose: Popen is wrapped so the signal lands after the command is up and before Popen has returned.
test('a stop that comes while the command is starting still reaches it', () => {
  const dir = home()
  const harness = `
import importlib.util, os, signal, subprocess, sys, time
spec = importlib.util.spec_from_file_location("sim_run", ${JSON.stringify(SIM_RUN)})
sim_run = importlib.util.module_from_spec(spec); spec.loader.exec_module(sim_run)
real = subprocess.Popen
def starting(argv, *a, **k):
    if argv[:1] != ["sh"]:  # sim-run's own calls (ps), not the command
        return real(argv, *a, **k)
    p = real(argv, *a, **k)
    open(${JSON.stringify(`${dir}/pid`)}, "w").write(str(p.pid))
    while not os.path.exists(${JSON.stringify(`${dir}/up`)}): time.sleep(0.01)
    os.kill(os.getpid(), signal.SIGTERM)
    time.sleep(0.2)
    return p
sim_run.subprocess.Popen = starting
sys.argv = ["sim-run.py", "sh", "-c", ${JSON.stringify(`trap 'touch ${dir}/stopped; exit 7' TERM; touch ${dir}/up; while :; do sleep 0.05; done`)}]
sim_run.main()
`
  const r = spawnSync('python3', ['-I', '-c', harness], { env: { ...process.env, HOME: dir }, encoding: 'utf8', timeout: slow(20_000) })
  const left = Number(readFileSync(`${dir}/pid`, 'utf8'))
  const running = spawnSync('kill', ['-0', String(left)]).status === 0
  if (running) spawnSync('kill', ['-9', String(left)])
  expect(running).toBe(false)
  expect(r.status, r.stderr).toBe(7)
  expect(existsSync(`${dir}/stopped`)).toBe(true)
}, slow(30_000))

// On 2026-12-20 a run's turn outlived it by moments, and the next one waited. The likely cause: a process this script was
// starting (quiet's ps) shares its descriptors, the lock's too, between its fork and its exec. Here one is caught there on
// purpose and stays.
test('the turn passes on when the command ends, whatever this script was starting', () => {
  const dir = home()
  const harness = `
import importlib.util, os, sys, time
spec = importlib.util.spec_from_file_location("sim_run", ${JSON.stringify(SIM_RUN)})
sim_run = importlib.util.module_from_spec(spec); spec.loader.exec_module(sim_run)
def forked():
    if os.fork() == 0:
        with open(${JSON.stringify(`${dir}/pid.new`)}, "w") as f: f.write(str(os.getpid()))
        os.rename(${JSON.stringify(`${dir}/pid.new`)}, ${JSON.stringify(`${dir}/pid`)})
        time.sleep(60)
        os._exit(0)
sim_run.quiet = forked
sys.argv = ["sim-run.py", "sh", "-c", ${JSON.stringify(`until [ -f ${dir}/pid ]; do sleep 0.02; done`)}]
sim_run.main()
`
  const r = spawnSync('python3', ['-I', '-c', harness], { env: { ...process.env, HOME: dir }, stdio: 'ignore', timeout: slow(20_000) })
  const left = readFileSync(`${dir}/pid`, 'utf8')
  const alive = spawnSync('kill', ['-0', left]).status === 0
  const free = spawnSync('python3', ['-I', '-c', 'import fcntl, sys; fcntl.flock(open(sys.argv[1]), fcntl.LOCK_EX | fcntl.LOCK_NB)', `${dir}/.cache/aquatome/sim.lock`]).status === 0
  if (alive) spawnSync('kill', ['-9', left])
  expect(r.status).toBe(0)
  expect(alive).toBe(true)
  expect(free).toBe(true)
}, slow(30_000))

// A stand-in for macOS's sysctl: a 16-core Mac, and the cores it leaves to work, one reading a call, the last one kept.
const hot = (masks: number[]) => {
  const dir = home()
  writeFileSync(join(dir, 'masks'), masks.join('\n') + '\n')
  writeFileSync(join(dir, 'sysctl'), `#!/bin/sh
[ "$2" = hw.ncpu ] && { echo 16; exit 0; }
n=$(cat "${dir}/calls" 2>/dev/null || echo 0); n=$((n + 1)); echo $n > "${dir}/calls"
mask=$(sed -n "\${n}p" "${dir}/masks"); [ -n "$mask" ] || mask=$(tail -1 "${dir}/masks")
echo $mask
`)
  chmodSync(join(dir, 'sysctl'), 0o755)
  const calls = () => (existsSync(join(dir, 'calls')) ? Number(readFileSync(join(dir, 'calls'), 'utf8')) : 0)
  const run = (env: Record<string, string>) => spawnSync(SIM_RUN, ['true'], { env: { ...process.env, HOME: dir, PATH: `${dir}:${process.env.PATH}`, SIM_RUN_COOL_PAUSE: '0', ...env }, encoding: 'utf8' })
  return { run, calls }
}

// Main's iOS runs back on this Mac (2026-11-08) wait while macOS has taken cores away, as the engine's runs do. Its heat
// level alone said less: heavy with all 16 cores at work. Leads' runs don't wait here, nor do pull requests' jobs on
// GitHub's Macs, which run sim-run too.
test("this Mac's runner's simulator run waits while cores are taken away, and a lead's or GitHub's Macs' doesn't", () => {
  const all = 0xffff
  const runner = hot([0x41f, 0xc3f, 0x7fff, all]) // 6, 8, then 15 of 16 cores, then all
  const r = runner.run({ GITHUB_ACTIONS: 'true', RUNNER_ENVIRONMENT: 'self-hosted' })
  expect(r.status).toBe(0)
  expect(runner.calls()).toBe(4)
  expect(r.stdout).toContain('10 of its cores taken away')
  expect(hot([all]).run({ RUNNER_ENVIRONMENT: 'self-hosted' }).stdout).not.toContain('hot')
  for (const env of [{ GITHUB_ACTIONS: '', RUNNER_ENVIRONMENT: '' }, { GITHUB_ACTIONS: 'true', RUNNER_ENVIRONMENT: 'github-hosted' }]) {
    const other = hot([0x41f])
    expect(other.run({ ...env, SIM_RUN_COOL_MINUTES: '0.0001' }).status).toBe(0) // a short wait, should it wrongly wait
    expect(other.calls()).toBe(0)
  }
  // Still taken away at the end of the wait: it goes on.
  const stuck = hot([0x41f])
  const s = stuck.run({ GITHUB_ACTIONS: 'true', RUNNER_ENVIRONMENT: 'self-hosted', SIM_RUN_COOL_MINUTES: '0.0001' })
  expect(s.status).toBe(0)
  expect(s.stdout).toContain('went on after')
}, slow(30_000))

// 2026-11-12: a lead's simulator run lowered the photos cycle's stand-in 0.2 s after it started, and the cycle didn't
// publish. A real run (no SIM_RUN_QUIET_ROOT) lowers a simulator's daemons wherever its runtime is mounted, and leaves the
// system temp folder alone, under any of its names: tests make their stand-ins there, and no simulator runs from it. A
// test's run lowers its own stand-ins only.
test("a real run leaves the tests' stand-ins in the system temp folder alone; a test's run lowers only its own", () => {
  const sim = 'Library/Developer/CoreSimulator/Profiles/Runtimes/iOS 27.2.simruntime/Contents/Resources/RuntimeRoot/System/Library/PrivateFrameworks/'
  const media = `${sim}MediaAnalysis.framework/mediaanalysisd`
  const photo = `${sim}PhotoAnalysis.framework/Support/photoanalysisd`
  const lowered = (paths: string[], env: Record<string, string> = {}) => {
    const r = spawnSync('python3', ['-I', '-c', 'import runpy, sys; m = runpy.run_path(sys.argv[1]); print(" ".join(str(m["lowered"](a)).lower() for a in sys.argv[2:]))', SIM_RUN, ...paths], {
      encoding: 'utf8', env: { PATH: process.env.PATH, TMPDIR: process.env.TMPDIR ?? '', ...env },
    })
    expect(r.stderr).toBe('')
    return r.stdout.trim().split(' ').map(w => w === 'true')
  }
  const real = [
    `/Library/Developer/CoreSimulator/Volumes/iOS_23F77/${media}`,
    `/private/var/run/com.apple.security.cryptexd/mnt/com.apple.iPhoneOS.SimulatorRuntime-v24.2.8117.0.ygaeG3/${photo}`,
    `/Users/someone/Library/Developer/CoreSimulator/Volumes/iOS_23F77/${media} --flag`,
  ]
  const stand = 'CoreSimulator/Volumes/iOS/RuntimeRoot/System/Library/PrivateFrameworks/MediaAnalysis.framework/mediaanalysisd'
  const tests = [
    join(tmpdir(), 'aq-load-x', stand),
    `/private/var/folders/5z/abc/T/aq-load-y/${stand}`,
    `/var/folders/5z/abc/T/aq-load-y/${stand}`,
    `/tmp/aq/${stand}`,
    `/private/tmp/aq/${stand}`,
  ]
  const mac = ['/System/Library/PrivateFrameworks/PhotoAnalysis.framework/Versions/A/Support/photoanalysisd']
  // A real run: every simulator's daemon, none of the tests' stand-ins, never the Mac's own.
  expect(lowered([...real, ...tests, ...mac])).toEqual([true, true, true, false, false, false, false, false, false])
  // A test's run: its own stand-ins only, not another test's or a real simulator's.
  expect(lowered([...real, ...tests, ...mac], { SIM_RUN_QUIET_ROOT: join(tmpdir(), 'aq-load-x') })).toEqual([false, false, false, true, false, false, false, false, false])
})

// 2026-11-12: a lead's simulator run lowered the photos cycle's stand-in 0.2 s after it started, and the cycle didn't
// publish. A real run (no SIM_RUN_QUIET_ROOT) lowers a simulator's daemons wherever its runtime is mounted, and leaves the
// system temp folder alone, under any of its names: tests make their stand-ins there, and no simulator runs from it. A
// test's run lowers its own stand-ins only.
test("a real run leaves the tests' stand-ins in the system temp folder alone; a test's run lowers only its own", () => {
  const sim = 'Library/Developer/CoreSimulator/Profiles/Runtimes/iOS 27.2.simruntime/Contents/Resources/RuntimeRoot/System/Library/PrivateFrameworks/'
  const media = `${sim}MediaAnalysis.framework/mediaanalysisd`
  const photo = `${sim}PhotoAnalysis.framework/Support/photoanalysisd`
  const lowered = (paths: string[], env: Record<string, string> = {}) => {
    const r = spawnSync('python3', ['-I', '-c', 'import runpy, sys; m = runpy.run_path(sys.argv[1]); print(" ".join(str(m["lowered"](a)).lower() for a in sys.argv[2:]))', SIM_RUN, ...paths], {
      encoding: 'utf8', env: { PATH: process.env.PATH, TMPDIR: process.env.TMPDIR ?? '', ...env },
    })
    expect(r.stderr).toBe('')
    return r.stdout.trim().split(' ').map(w => w === 'true')
  }
  const real = [
    `/Library/Developer/CoreSimulator/Volumes/iOS_23F77/${media}`,
    `/private/var/run/com.apple.security.cryptexd/mnt/com.apple.iPhoneOS.SimulatorRuntime-v24.2.8117.0.ygaeG3/${photo}`,
    `/Users/someone/Library/Developer/CoreSimulator/Volumes/iOS_23F77/${media} --flag`,
  ]
  const stand = 'CoreSimulator/Volumes/iOS/RuntimeRoot/System/Library/PrivateFrameworks/MediaAnalysis.framework/mediaanalysisd'
  const tests = [
    join(tmpdir(), 'aq-load-x', stand),
    `/private/var/folders/5z/abc/T/aq-load-y/${stand}`,
    `/var/folders/5z/abc/T/aq-load-y/${stand}`,
    `/tmp/aq/${stand}`,
    `/private/tmp/aq/${stand}`,
  ]
  const mac = ['/System/Library/PrivateFrameworks/PhotoAnalysis.framework/Versions/A/Support/photoanalysisd']
  // A real run: every simulator's daemon, none of the tests' stand-ins, never the Mac's own.
  expect(lowered([...real, ...tests, ...mac])).toEqual([true, true, true, false, false, false, false, false, false])
  // A test's run: its own stand-ins only, not another test's or a real simulator's.
  expect(lowered([...real, ...tests, ...mac], { SIM_RUN_QUIET_ROOT: join(tmpdir(), 'aq-load-x') })).toEqual([false, false, false, true, false, false, false, false, false])
})

// 2026-11-08: after main's simulator booted, its mediaanalysisd took 3.4 cores at normal priority for 8 min, and a 0.4 s job
// on the Mac took up to 23 s. Stand-ins, named as the daemons are, inside a simulator's runtime and outside it. macOS's
// alone, as simulators and taskpolicy are (and nice goes to 20 there, 19 on Linux): CI's Linux skips it, the Mac's cycles run it.
test.skipIf(process.platform !== 'darwin')("while a run has its turn, its simulator's photo and media analysis runs in the background, and the Mac's own doesn't", async () => {
  // The turn covers the stand-ins, not only the scan: quiet-recording's sim-run was lowering this stand-in
  // before the two priorities had been read (2026-11-11).
  await withSimRunTurn(async () => {
    const dir = home()
    const daemon = (path: string) => {
      mkdirSync(dirname(join(dir, path)), { recursive: true })
      symlinkSync('/bin/sleep', join(dir, path))
      return () => spawn(join(dir, path), ['30'], { stdio: 'ignore' })
    }
    const startSim = daemon('CoreSimulator/Volumes/iOS/RuntimeRoot/System/Library/PrivateFrameworks/MediaAnalysis.framework/mediaanalysisd')
    const mac = daemon('System/Library/PrivateFrameworks/PhotoAnalysis.framework/Versions/A/Support/photoanalysisd')()
    const nice = (pid?: number) => Number(spawnSync('ps', ['-o', 'nice=', '-p', String(pid)], { encoding: 'utf8' }).stdout.trim())
    let sim: ReturnType<typeof startSim> | undefined
    try {
      await wait(200)
      const before = nice(mac.pid)
      // Unlowered before this run's own scan, whatever a live simulator run's scan did to an earlier one (unlowered).
      sim = await unlowered(startSim, nice, before)
      expect(nice(sim.pid)).toBe(before)
      // The run lasts until the stand-in is in the background, or 20 s: a fixed second ran out on a busy Mac, at nice 10,
      // before sim-run had looked once (2026-11-08).
      const until = `i=0; until [ "$(ps -o nice= -p ${sim.pid} | tr -d ' ')" = 20 ] || [ $i -ge 400 ]; do sleep 0.05; i=$((i + 1)); done`
      expect(spawnSync(SIM_RUN, ['sh', '-c', until], { env: { ...process.env, HOME: dir, SIM_RUN_QUIET_PAUSE: '0.1', SIM_RUN_QUIET_ROOT: dir } }).status).toBe(0)
      expect(nice(sim.pid)).toBe(20)
      expect(nice(mac.pid)).toBe(before)
    } finally {
      sim?.kill()
      mac.kill()
    }
  })
}, slow(30_000))

// The stand-in above is named as a simulator's daemon, so a live simulator run's scan lowers it as well (2026-11-12).
test("a stand-in someone else's scan lowered before it was read is started afresh, three times at most", async () => {
  const started: { pid: number; killed: boolean; kill: () => void }[] = []
  const start = () => {
    const c = { pid: 100 + started.length, killed: false, kill: () => { c.killed = true } }
    started.push(c)
    return c
  }
  // The first two were lowered by another run's scan before they were read; the third wasn't.
  const got = await unlowered(start, pid => (pid === 100 || pid === 101 ? 20 : 10), 10, { settle: 0 })
  expect(got.pid).toBe(102)
  expect(started.map(c => c.killed)).toEqual([true, true, false])
  // One not lowered is kept as it is, and none is started after it.
  expect((await unlowered(start, () => 10, 10, { settle: 0 })).pid).toBe(103)
  expect(started).toHaveLength(4)
  // Lowered every time: the third is handed back as it is, for the test's own check to fail on.
  const always = await unlowered(start, () => 20, 10, { settle: 0 })
  expect(always).toMatchObject({ pid: 106, killed: false })
  expect(started).toHaveLength(7)
})

// The same with real processes and ps, a scan's lowering played by this test: nice 19 on the first stand-in (Node's
// lowest; sim-run.py's scan sets 20 and a background policy). Any nice but the test's own is a lowered one here.
test.skipIf(process.platform !== 'darwin')("a real stand-in lowered before it was read is replaced by one that isn't", async () => {
  const kids: ReturnType<typeof spawn>[] = []
  const nice = (pid?: number) => Number(spawnSync('ps', ['-o', 'nice=', '-p', String(pid)], { encoding: 'utf8' }).stdout.trim())
  const base = nice(process.pid)
  const start = () => {
    const c = spawn('/bin/sleep', ['30'], { stdio: 'ignore' })
    kids.push(c)
    if (kids.length === 1) setPriority(c.pid!, 19)
    return c
  }
  try {
    const got = await unlowered(start, nice, base)
    expect(kids).toHaveLength(2)
    expect(got).toBe(kids[1])
    expect(nice(got.pid)).toBe(base)
    expect(kids[0]!.killed).toBe(true)
  } finally {
    for (const c of kids) c.kill()
  }
}, slow(30_000))

// The two files start sim-run.py, whose scan sees every analysis daemon. Dropping either file's import, or the
// turn itself, lets those scans overlap again. The check uses its own file: the suite's turn is the one
// quiet-recording holds, and waiting that out ran past 30 s (2026-11-11).
test('sim-run and quiet-recording take one turn, so their scans cannot overlap', async () => {
  const here = readFileSync(fileURLToPath(new URL('./sim-run.test.ts', import.meta.url)), 'utf8')
  const turn = readFileSync(fileURLToPath(new URL('./sim-run-turn.ts', import.meta.url)), 'utf8')
  expect(here).toContain('await withSimRunTurn(')
  expect(turn).toContain("endsWith('/sim-run.py')")
  expect(turn).toContain("endsWith('/quiet-recording.py')")
  for (const name of ['sim-run.test.ts', 'quiet-recording.test.ts']) {
    const imports = readFileSync(fileURLToPath(new URL(`./${name}`, import.meta.url)), 'utf8').split('\n').filter(l => l.startsWith('import '))
    expect(imports.some(l => /\{[^}]*\bspawn\b[^}]*\} from '\.\/sim-run-turn'/.test(l)), name).toBe(true)
    expect(imports.some(l => l.includes('node:child_process')), name).toBe(false)
  }
  // Its own file, not the suite's turn: quiet-recording holds that one for longer than this test's limit.
  const lock = join(home(), 'turn.lock')
  await withSimRunTurn(() => {
    const taken = spawnSync('python3', ['-c', `import os, sys
try:
    os.open(sys.argv[1], os.O_CREAT | os.O_EXCL | os.O_RDWR)
except FileExistsError:
    raise SystemExit(0)
raise SystemExit(1)
`, lock])
    expect(taken.status).toBe(0)
  }, lock)
  expect(existsSync(lock)).toBe(false)
})

test("the runner's second ask ends the command, so nothing is left running when the turn passes on", async () => {
  const dir = home()
  const run = spawn(SIM_RUN, ['sh', '-c', `trap '' INT TERM; touch ${dir}/up; while :; do sleep 0.05; done`], { env: { ...process.env, HOME: dir }, stdio: 'ignore' })
  await until(() => existsSync(`${dir}/up`))
  run.kill('SIGINT')
  await wait(100)
  run.kill('SIGTERM')
  expect(await new Promise(r => run.on('close', r))).toBe(137)
}, slow(30_000))

test('at most two copies of a simulator', () => {
  const dir = home()
  writeFileSync(join(dir, 'fake'), '#!/bin/sh\necho "$@"\n', { mode: 0o755 })
  // Each call its own home, so none waits in another's queue and prints that before the arguments.
  const args = (...a: string[]) => spawnSync(SIM_RUN, [join(dir, 'fake'), ...a], { env: { ...process.env, HOME: home() }, encoding: 'utf8' }).stdout.trim()
  expect(args('test', '-parallel-testing-worker-count', '3')).toBe('test -parallel-testing-worker-count 2')
  expect(args('test', '-parallel-testing-worker-count', '1')).toBe('test -parallel-testing-worker-count 1')
  expect(args('test', '-maximum-parallel-testing-workers', '8')).toBe('test -maximum-parallel-testing-workers 2')
  expect(args('test', '-parallel-testing-enabled', 'YES')).toBe('test -parallel-testing-enabled YES -parallel-testing-worker-count 2')
  expect(args('test', '-parallel-testing-enabled', 'NO')).toBe('test -parallel-testing-enabled NO')
})

test('a session starts a simulator run only through sim-run.py', () => {
  const blocked = (command: string) => spawnSync(HOOK, { input: JSON.stringify({ tool_input: { command } }), encoding: 'utf8' }).status === 2
  for (const c of [
    'xcodebuild test -project a -scheme b',
    'cd apps/ios && xcodebuild test -project a',
    'nice -n 10 xcodebuild test-without-building -xctestrun x',
    'lockf -k ~/.cache/aquatome/checks.lock sh -c "xcodebuild test"',
    'lockf -k ~/.cache/aquatome/checks.lock xcodebuild test',
    'NSUnbufferedIO=YES xcodebuild test',
    'env FOO=1 xcodebuild test',
    '/usr/bin/xcodebuild test',
    'xcrun xcodebuild test',
    'nohup xcodebuild test &',
    'time xcodebuild test',
    'xcodebuild test; echo done',
    'xcodebuild test|xcpretty',
    'if xcodebuild test; then echo ok; fi',
    'for s in a b; do xcodebuild test -scheme "$s"; done',
    'xcodebuild -quiet test',
    'cat apps/ios/scripts/sim-run.py; xcodebuild test',
  ]) expect(blocked(c), c).toBe(true)
  for (const c of [
    'apps/ios/scripts/sim-run.py xcodebuild test -project a',
    'nice -n 10 scripts/sim-run.py xcodebuild test -project a',
    'lockf -k ~/.cache/aquatome/checks.lock xcodebuild build-for-testing -project a',
    'xcodebuild -list',
    'lockf -k "$HOME/.cache/aquatome/checks.lock" xcodebuild -scheme test build',
    'xcodebuild -list\npnpm exec vitest run test/foo.test.ts',
    'xcodebuild -version\nswift test --filter a',
    "cat > x.sh <<'EOF'\nxcodebuild test -project a\nEOF",
    "git commit -m \"$(cat <<'EOF'\nxcodebuild test\nEOF\n)\"",
    "gh pr create --body 'ran (xcodebuild test -project a)'",
    "rg 'foo|xcodebuild test ' apps/ios",
    'grep -n "xcodebuild test" apps/ios/README.md',
    'swift test --filter ChatTests',
    'ls',
    'echo "unbalanced',
  ]) expect(blocked(c), c).toBe(false)
  // Words elsewhere in the call don't count.
  expect(spawnSync(HOOK, { input: JSON.stringify({ tool_input: { command: 'ls', description: '(xcodebuild test -project a)' } }), encoding: 'utf8' }).status).toBe(0)
})

// 2026-11-08: Astro builds, test suites, e2e and xcodebuild builds side by side took the Mac to heavy thermal pressure, and
// a 0.4 s job took up to 54 s. A session's go through the checks queue; one test file needs no turn.
test('a session runs heavy work only in the checks queue', () => {
  const hook = (command: string) => spawnSync(HOOK, { input: JSON.stringify({ tool_input: { command } }), encoding: 'utf8' })
  const sentToQueue = (command: string) => { const r = hook(command); return r.status === 2 && r.stderr.includes('checks.lock') }
  for (const c of [
    'pnpm test',
    'pnpm -r --no-bail --if-present test',
    'pnpm test:content',
    'pnpm --filter @aq/engine test:content',
    'cd apps/site && pnpm build',
    'pnpm --filter site build',
    'pnpm -C apps/site test',
    'pnpm --filter site e2e',
    'pnpm run e2e:live',
    'npm test',
    'corepack pnpm@12.4.1 test',
    'CONTENT_ROOT=x pnpm exec astro build',
    'npx astro build',
    'node_modules/.bin/astro build',
    'pnpm exec playwright test e2e/a.spec.ts',
    'cd packages/engine && pnpm exec vitest run',
    'nice -n 15 sh -c "pnpm typecheck; pnpm test"',
    'xcodebuild build-for-testing -project a -scheme b',
    'xcodebuild -project a -scheme b',
    'xcodebuild archive -scheme b -archivePath x',
    'lockf -k ~/.cache/aquatome/other.lock pnpm test',
  ]) expect(sentToQueue(c), c).toBe(true)
  for (const c of [
    'lockf -k ~/.cache/aquatome/checks.lock pnpm test',
    'lockf -k "$HOME/.cache/aquatome/checks.lock" nice -n 10 pnpm -r --if-present test',
    'lockf -t 600 -k ~/.cache/aquatome/checks.lock pnpm --filter site build',
    'lockf -k ~/.cache/aquatome/checks.lock nice -n 15 sh -c "pnpm typecheck > a.log; pnpm test > b.log"',
    'lockf -k ~/.cache/aquatome/checks.lock nice -n 10 xcodebuild build-for-testing -project a',
    'apps/ios/scripts/sim-run.py xcodebuild test -project a',
    'pnpm exec vitest run test/sim-run.test.ts',
    'pnpm --filter @aq/engine exec vitest run test/a.test.ts -t name',
    'pnpm typecheck',
    'pnpm install --frozen-lockfile',
    'pnpm engine sweep',
    'xcodebuild -list',
    'xcodebuild -showBuildSettings -scheme b',
    'xcodebuild clean -project a',
    'swift test --filter ChatTests',
    'git commit -m "pnpm test passes"',
    'rg "pnpm build" AGENTS.md',
    "cat > x.sh <<'EOF'\npnpm test\nEOF",
    'gh pr create --body "ran (pnpm test)"',
  ]) expect(hook(c).status, c).toBe(0)
  // A simulator run in the checks queue is still the simulator queue's.
  expect(hook('lockf -k ~/.cache/aquatome/checks.lock xcodebuild test').stderr).toContain('sim-run.py')
})

// Simulator.app's window is WindowServer's to draw every frame, on top of the simulator's own rendering (2026-11-08: the
// screen's compositing was a third of the GPU through a heavy thermal hour). Simulators run headless.
test('a session boots simulators headless, never in Simulator.app', () => {
  // No simulators up: whether this Mac is at its cap just now isn't this test's business.
  const dir = home()
  mkdirSync(join(dir, 'bin'))
  writeFileSync(join(dir, 'bin/xcrun'), '#!/bin/sh\necho \'{"devices": {}}\'\n')
  chmodSync(join(dir, 'bin/xcrun'), 0o755)
  const hook = (command: string) => spawnSync(HOOK, { input: JSON.stringify({ tool_input: { command } }), encoding: 'utf8', env: { ...process.env, PATH: `${dir}/bin:${process.env.PATH}` } })
  for (const c of [
    'open -a Simulator',
    'open -a Simulator.app',
    'open /Applications/Xcode.app/Contents/Developer/Applications/Simulator.app',
    'xcrun simctl boot "iPhone 17" && open -a Simulator',
  ]) {
    const r = hook(c)
    expect(r.status, c).toBe(2)
    expect(r.stderr, c).toContain('headless')
  }
  for (const c of ['xcrun simctl boot "iPhone 17"', 'open https://aquatome.com', 'open -a Preview shot.png', 'rg "open -a Simulator" docs']) {
    expect(hook(c).status, c).toBe(0)
  }
})

// A queue of its own (HOME) whose project thread is "cos", with a first run on the simulator until `release`; runs that
// write their word to `order` when their turn comes; and the chief of staff's scripts/next-turn.py.
function keptQueue(via: string[] = [SIM_RUN]) {
  const dir = home()
  mkdirSync(join(dir, '.config/aquatome'), { recursive: true })
  writeFileSync(join(dir, '.config/aquatome/owner-report-thread'), 'cos\n')
  const env = { ...process.env, HOME: dir, SIM_RUN_NEXT_PAUSE: '0.1', CHECKS_NEXT_PAUSE: '0.1', T3CODE_THREAD_ID: 'cos' }
  const [queue, ...queueArgs] = via as [string, ...string[]]
  const first = spawn(queue, [...queueArgs, 'sh', '-c', `touch ${dir}/up; for i in $(seq 1200); do [ -f ${dir}/release ] && break; sleep 0.05; done`], { env, stdio: 'ignore' })
  const firstEnd = new Promise(r => first.on('close', r))
  const run = (word: string, cwd = dir) => { const p = spawn(queue, [...queueArgs, 'sh', '-c', `echo ${word} >> ${dir}/order`], { env, cwd, stdio: 'ignore' }); return new Promise(r => p.on('close', r)) }
  const next = (thread: string, ...args: string[]) => spawnSync(NEXT_TURN, args, { env: { ...env, T3CODE_THREAD_ID: thread }, encoding: 'utf8' })
  const order = () => (existsSync(`${dir}/order`) ? readFileSync(`${dir}/order`, 'utf8').trim().split('\n') : [])
  return { dir, env, run, next, order, up: () => until(() => existsSync(`${dir}/up`)), release: () => writeFileSync(`${dir}/release`, ''), firstEnd }
}

// 2026-11-09: the chief of staff gave the photo grid's flows the next turn, ahead of main's job and a lead's run, and the
// queue, first come first served, had no way to.
test("the chief of staff keeps the next turn for a run, which goes ahead of the runs that queued before it", async () => {
  const q = keptQueue()
  await q.up()
  const other = q.run('other')
  await wait(300)
  const grid = q.run('photo-grid')
  await wait(300)
  expect(q.next('cos', 'photo-grid').status).toBe(0)
  q.release()
  expect(await grid).toBe(0)
  expect(await other).toBe(0)
  expect(q.order()).toEqual(['photo-grid', 'other'])
  expect(existsSync(`${q.dir}/.cache/aquatome/sim.next`)).toBe(false) // taken, so the turn after is anyone's
  expect(await q.firstEnd).toBe(0)
}, slow(30_000))

test('a turn kept for a run that has not queued yet waits for it, and a pid names one too', async () => {
  const q = keptQueue()
  await q.up()
  const other = q.run('other')
  await wait(300)
  q.next('cos', 'late-run')
  q.release()
  await wait(1000)
  expect(q.order()).toEqual([])
  expect(await q.run('late-run')).toBe(0)
  expect(await other).toBe(0)
  expect(q.order()).toEqual(['late-run', 'other'])

  const r = keptQueue()
  await r.up()
  const a = r.run('a')
  await wait(300)
  const b = spawn(SIM_RUN, ['sh', '-c', `echo b >> ${r.dir}/order`], { env: { ...process.env, HOME: r.dir, SIM_RUN_NEXT_PAUSE: '0.1' }, stdio: 'ignore' })
  await wait(300)
  r.next('cos', String(b.pid))
  r.release()
  await new Promise(res => b.on('close', res))
  await a
  expect(r.order()).toEqual(['b', 'a'])
}, slow(30_000))

test("only the chief of staff's thread keeps a turn, and a kept turn lapses with its minutes or its run", async () => {
  const q = keptQueue()
  for (const thread of ['a-lead', '']) {
    const r = q.next(thread, 'grid')
    expect(r.status).toBe(1)
    expect(r.stderr).toContain('only the chief of staff')
  }
  expect(existsSync(`${q.dir}/.cache/aquatome/sim.next`)).toBe(false)
  await q.up()
  const other = q.run('other')
  await wait(300)
  q.next('cos', 'nobody', '0.01')
  q.release()
  expect(await other).toBe(0) // after the 0.6 s
  expect(q.order()).toEqual(['other'])
  // A pid that isn't a process keeps nothing, and a number too large to be one, left in the file, lets every run go.
  expect(q.next('cos', '999999').stderr).toContain('no process 999999')
  expect(await q.run('after')).toBe(0)
  writeFileSync(`${q.dir}/.cache/aquatome/sim.next`, `${Date.now() / 1000 + 600} 42551258011`)
  expect(await q.run('large')).toBe(0)
  expect(q.order()).toEqual(['other', 'after', 'large'])
  // Minutes have a cap, and a pid keeps the turn in its own queue alone.
  expect(q.next('cos', 'x', '100000').stdout).toContain('for up to 120 min')
  const sleeper = spawn('sleep', ['30'])
  expect(q.next('cos', String(sleeper.pid)).stdout).toContain('the next checks turn kept')
  expect(existsSync(`${q.dir}/.cache/aquatome/sim.next`)).toBe(true) // the word's, from before
  expect(readFileSync(`${q.dir}/.cache/aquatome/checks.next`, 'utf8')).toContain(String(sleeper.pid))
  sleeper.kill()
}, slow(30_000))

// A run in q's queue, by either copy of the script. `pause` is how long it stays out of the lock's line when it steps back,
// in seconds: with a long one, the turn frees while it is out. `says` resolves once it has printed those words.
function queued(q: ReturnType<typeof keptQueue>, word: string, { copy = SIM_RUN, pause = 0.1, then = '' } = {}) {
  const p = spawn(copy, ['sh', '-c', `echo ${word} >> ${q.dir}/order; ${then}`], { env: { ...q.env, SIM_RUN_NEXT_PAUSE: String(pause) }, stdio: ['ignore', 'pipe', 'ignore'] })
  let out = ''
  p.stdout!.on('data', d => { out += d })
  return { p, end: new Promise(r => p.on('close', r)), says: (words: string) => until(() => out.includes(words)) }
}
const ASKED = 'waiting for the simulator run'
const BACK = 'steps back'
const places = (q: ReturnType<typeof keptQueue>) => readdirSync(`${q.dir}/.cache/aquatome/sim.waiting`)

// 2026-12-18: the chief of staff kept turns through the evening, and each one sent every waiting run to the back of the
// queue. Runs waiting since 19:31 still waited at 01:50, behind runs that had asked hours after them.
test('once the run a turn was kept for has had it, the waiting runs go in the order they first asked', async () => {
  const q = keptQueue()
  await q.up()
  const first = queued(q, 'first', { pause: 3 })
  await first.says(ASKED)
  const second = queued(q, 'second')
  await second.says(ASKED)
  q.next('cos', 'kept-run')
  q.release()
  await first.says(BACK)
  const kept = queued(q, 'kept-run', { then: `for i in $(seq 1200); do [ -f ${q.dir}/go-on ] && break; sleep 0.05; done` })
  await until(() => q.order().length === 1)
  const third = queued(q, 'third') // it asks while the first is out of the lock's line
  await third.says(ASKED)
  writeFileSync(`${q.dir}/go-on`, '')
  expect(await Promise.all([first, second, third, kept].map(r => r.end))).toEqual([0, 0, 0, 0])
  expect(q.order()).toEqual(['kept-run', 'first', 'second', 'third'])
  expect(places(q)).toEqual([])
}, slow(30_000))

test('a kept turn that lapses unused gives the run it was for no head start: every run goes in the order it first asked', async () => {
  const q = keptQueue()
  await q.up()
  const first = queued(q, 'first', { pause: 4 })
  await first.says(ASKED)
  const second = queued(q, 'second', { pause: 4 })
  await second.says(ASKED)
  q.next('cos', 'late-run')
  q.release()
  await Promise.all([first.says(BACK), second.says(BACK)])
  writeFileSync(`${q.dir}/.cache/aquatome/sim.next`, `${Date.now() / 1000 - 1} late-run`) // its minutes are over
  const late = queued(q, 'late-run') // the lock is free: both the others are out of its line
  expect(await Promise.all([first, second, late].map(r => r.end))).toEqual([0, 0, 0])
  expect(q.order()).toEqual(['first', 'second', 'late-run'])
  expect(places(q)).toEqual([])
}, slow(30_000))

// An older copy has no place to show, and takes the turn when it reaches the front, as it always did.
test.each([['the older copy', OLD_SIM_RUN], ['this one', SIM_RUN]])('with both copies in one queue, the kept run goes first (%s), this copy\'s runs keep their order, and all of them run', async (_, copy) => {
  const q = keptQueue()
  await q.up()
  const first = queued(q, 'first', { pause: 3 })
  await first.says(ASKED)
  const older = queued(q, 'older', { copy: OLD_SIM_RUN })
  await older.says(ASKED)
  const second = queued(q, 'second')
  await second.says(ASKED)
  const oldest = queued(q, 'older-still-out', { copy: OLD_SIM_RUN, pause: 3 })
  await oldest.says(ASKED)
  q.next('cos', 'kept-run')
  q.release()
  await first.says(BACK)
  const kept = queued(q, 'kept-run', { copy })
  expect(await Promise.all([first, older, second, oldest, kept].map(r => r.end))).toEqual([0, 0, 0, 0, 0])
  const order = q.order()
  expect(order[0]).toBe('kept-run')
  expect(order.filter(w => w === 'first' || w === 'second')).toEqual(['first', 'second'])
  expect([...order].sort()).toEqual(['first', 'kept-run', 'older', 'older-still-out', 'second'])
  expect(places(q)).toEqual([])
}, slow(30_000))

// A lead's tool ends a wait at its time limit: that run's place mustn't hold up the ones after it.
test('a run killed while it waits gives its place up', async () => {
  const q = keptQueue()
  await q.up()
  const killed = queued(q, 'killed')
  await killed.says(ASKED)
  const next = queued(q, 'next')
  await next.says(ASKED)
  expect(places(q).length).toBe(2)
  killed.p.kill('SIGKILL')
  await killed.end
  q.release()
  expect(await next.end).toBe(0)
  expect(q.order()).toEqual(['next'])
  expect(places(q)).toEqual([])
}, slow(30_000))

test('runs whose places were cleared while they waited still run', async () => {
  const q = keptQueue()
  await q.up()
  const runs = ['one', 'two'].map(word => queued(q, word))
  await Promise.all(runs.map(r => r.says(ASKED)))
  rmSync(`${q.dir}/.cache/aquatome/sim.waiting`, { recursive: true })
  q.release()
  expect(await Promise.all(runs.map(r => r.end))).toEqual([0, 0])
  expect(q.order().sort()).toEqual(['one', 'two'])
}, slow(30_000))

// Durable caches can put test homes under /Users. They must never acquire the real Mac's queue.
test.skipIf(!hasLockf)('a nested test home never links into the shared Mac queue', () => {
  const dir = home(), nested = join(dir, 'nested-home')
  mkdirSync(nested)
  const r = spawnSync(CHECKS, ['true'], { env: { ...process.env, HOME: nested, AQ_SHARED_LOCKS: '' } })
  expect(r.status).toBe(0)
  expect(lstatSync(join(nested, '.cache/aquatome/checks.lock')).isSymbolicLink()).toBe(false)
})

// The checks queue: the grid's build waited behind two engine cycles, and its command says nothing of the grid: its folder does.
test.skipIf(!hasLockf)("in the checks queue too, the run the turn is kept for goes first, named by its folder, and a plain lockf job by its pid", async () => {
  const q = keptQueue([CHECKS])
  await q.up()
  const other = q.run('other')
  await wait(300)
  mkdirSync(join(q.dir, 'wt-grid'))
  const grid = q.run('grid', join(q.dir, 'wt-grid'))
  await wait(300)
  expect(q.next('cos', 'wt-grid').status).toBe(0)
  q.release()
  expect(await grid).toBe(0)
  expect(await other).toBe(0)
  expect(q.order()).toEqual(['grid', 'other'])
  expect(await q.firstEnd).toBe(0)

  const r = keptQueue([CHECKS])
  await r.up()
  const a = r.run('a')
  await wait(300)
  const plain = spawn('lockf', ['-k', `${r.dir}/.cache/aquatome/checks.lock`, 'sh', '-c', `echo plain >> ${r.dir}/order`], { stdio: 'ignore' })
  await wait(300)
  r.next('cos', String(plain.pid))
  r.release()
  await new Promise(res => plain.on('close', res))
  await a
  expect(r.order()).toEqual(['plain', 'a'])
  // The command's own status comes back, and a step back isn't one.
  expect(spawnSync(CHECKS, ['sh', '-c', 'exit 7'], { env: r.env }).status).toBe(7)

  // A checks.sh run named by the pid ps shows waiting, its lockf's, is that run.
  const t = keptQueue([CHECKS])
  await t.up()
  const b = t.run('b')
  await wait(300)
  const named = spawn(CHECKS, ['sh', '-c', `echo named >> ${t.dir}/order`], { env: t.env, stdio: 'ignore' })
  // On a busy Mac checks.sh takes more than a moment to reach its lockf: a fixed wait read no pid, and kept nothing (2026-11-09).
  let waiting = ''
  await until(() => (waiting = spawnSync('pgrep', ['-P', String(named.pid), 'lockf'], { encoding: 'utf8' }).stdout.trim()) !== '')
  // A name that came back blank keeps nothing, and says so.
  expect(t.next('cos', '').status).not.toBe(0)
  expect(t.next('cos', waiting).status).toBe(0)
  t.release()
  await new Promise(res => named.on('close', res))
  await b
  expect(t.order()).toEqual(['named', 'b'])
}, slow(30_000))

test("a session other than the chief of staff's can't keep a turn, whatever its command says its thread is", () => {
  const dir = home()
  mkdirSync(join(dir, '.config/aquatome'), { recursive: true })
  writeFileSync(join(dir, '.config/aquatome/owner-report-thread'), 'cos\n')
  const hook = (command: string, thread: string) => spawnSync(HOOK, { input: JSON.stringify({ tool_input: { command } }), encoding: 'utf8', env: { ...process.env, HOME: dir, T3CODE_THREAD_ID: thread } })
  for (const c of ['scripts/next-turn.py wt-grid', 'T3CODE_THREAD_ID=cos scripts/next-turn.py wt-grid', 'python3 scripts/next-turn.py --sim 123']) {
    const r = hook(c, 'a-lead')
    expect(r.status, c).toBe(2)
    expect(r.stderr, c).toContain('Only the chief of staff')
  }
  expect(hook('scripts/next-turn.py wt-grid', 'cos').status).toBe(0)
  expect(hook('scripts/next-turn.py --kept checks 1 x', 'a-lead').status).toBe(0)
  expect(hook('scripts/next-turn.py --help', 'a-lead').status).toBe(0)
})

// 2026-11-10: `next-turn.py --help` took "--help" for a run's name and kept both queues' next turns for it.
test('a name that starts with a dash keeps nothing, and --help prints the usage for any thread', () => {
  const q = keptQueue()
  const kept = () => ['sim', 'checks'].filter(queue => existsSync(`${q.dir}/.cache/aquatome/${queue}.next`))
  for (const args of [['--bogus'], ['-x'], ['--sim', '--help'], ['--checks', '-h'], ['-5']]) {
    const r = q.next('cos', ...args)
    expect(r.status, args.join(' ')).toBe(1)
    expect(r.stderr, args.join(' ')).toContain('scripts/next-turn.py [--sim | --checks]')
  }
  for (const [thread, flag] of [['cos', '--help'], ['cos', '-h'], ['a-lead', '--help']] as const) {
    const r = q.next(thread, flag)
    expect(r.status).toBe(0)
    expect(r.stdout).toContain('scripts/next-turn.py [--sim | --checks]')
  }
  expect(kept()).toEqual([])
  // A good name after all that still keeps both.
  expect(q.next('cos', 'wt-grid').status).toBe(0)
  expect(kept()).toEqual(['sim', 'checks'])
  q.release()
})

test('the checks queue through scripts/checks.sh is the queue, for the hook and the engine', () => {
  const hook = (command: string) => spawnSync(HOOK, { input: JSON.stringify({ tool_input: { command } }), encoding: 'utf8' }).status
  for (const c of ['scripts/checks.sh nice -n 10 pnpm test', 'cd apps/ios && ../../scripts/checks.sh nice -n 10 xcodebuild build-for-testing -project a',
    '"$(git rev-parse --show-toplevel)/scripts/checks.sh" pnpm --filter site build']) expect(hook(c), c).toBe(0)
  expect(hook('scripts/checks.sh nice -n 10 xcodebuild test -project a')).toBe(2) // a simulator run is still sim-run's
  const cycle = readFileSync(join(ROOT, 'scripts/cycle-checks.sh'), 'utf8')
  expect(cycle).toMatch(/\nturn\(\) \{ "\$CHECKS_SH" "\$@"; \}\nchecks\(\) \{[^\n]*else turn bash -c "\$1"/)
})

test('a session kills only by pid, and a lockf on a queue keeps the lock', () => {
  const hook = (command: string) => spawnSync(HOOK, { input: JSON.stringify({ tool_input: { command } }), encoding: 'utf8' })
  const refused = (command: string, why: string) => {
    const r = hook(command)
    expect(r.status, command).toBe(2)
    expect(r.stderr, command).toContain(why)
  }
  for (const c of [
    'pkill -f "sleep 25"',
    'killall Simulator',
    '/usr/bin/pkill -9 node',
    'cd x && sudo pkill foo; echo done',
    'sh -c "pkill -f foo"',
    "bash -lc 'killall foo'",
    'x=$(pkill foo)',
    'echo foo | xargs pkill -f',
    'kill $(pgrep -f foo)',
    'kill -9 $(pgrep -f foo | head -1)',
    'kill "$(pgrep -f foo)"',
    'kill `pgrep -f foo`',
    'sudo kill $(/usr/bin/pgrep foo)',
    'pgrep -f foo | xargs kill',
    'pgrep -f foo | head -1 | xargs -n1 kill -9',
    "pgrep foo | xargs -I{} sh -c 'kill {}'",
    'pgrep -f foo 2>&1 | xargs kill',
    'pgrep -f foo |\n  xargs kill',
    'kill $(\npgrep foo)',
    'pgrep foo | xargs -r sudo kill',
    'pgrep foo | xargs -I {} kill {}',
  ]) refused(c, 'a pid you started')
  for (const c of [
    'lockf -t 0 $HOME/.cache/aquatome/checks.lock true',
    'lockf ~/.cache/aquatome/checks.lock pnpm test',
    'nice -n 10 lockf -n /Users/Shared/aquatome/sim.lock true',
    "sh -c 'lockf -t 0 ~/.cache/aquatome/checks.lock true'",
  ]) refused(c, 'needs -k')
  for (const c of [
    'kill 12345',
    'kill -TERM $!',
    'kill $(cat my.pid)',
    'kill 1; pgrep foo',
    'pgrep -f foo',
    'pgrep -f foo | wc -l',
    'echo $(pgrep -f foo)',
    'cat my.pids | xargs kill',
    'git ls-files | xargs grep -ln pkill',
    'rg -l killall | xargs grep -n killall',
    'pgrep foo | xargs echo kill',
    'pgrep foo; cat my.pids | xargs kill',
    'git log --grep pkill',
    'grep -rn "pkill" scripts',
    'echo "do not pkill"',
    'git commit -m "kill $(pgrep foo) is refused"',
    'lockf -k ~/.cache/aquatome/checks.lock true',
    'lockf -k -t 0 ~/.cache/aquatome/checks.lock true',
    'lockf -kn ~/.cache/aquatome/sim.lock true',
    'lockf -t 5 ~/some/other.lock true',
  ]) expect(hook(c).status, c).toBe(0)
})
