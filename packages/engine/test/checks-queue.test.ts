import { spawn, spawnSync, type ChildProcess } from 'node:child_process'
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, test } from 'vitest'
import { slow } from '@aq/schema/test-time'

// A run waiting in the checks queue (scripts/checks.sh) keeps its place while the chief of staff keeps a turn for another
// (scripts/next-turn.py). On 2026-12-18 the simulator's queue lost them: each kept turn sent every waiting run to the back,
// and runs waiting since 19:31 still waited at 01:50, behind runs that had asked hours after them (#2038). The checks queue
// stepped back the same way.
const ROOT = fileURLToPath(new URL('../../..', import.meta.url))
const CHECKS = join(ROOT, 'scripts/checks.sh')
// checks.sh and the next-turn.py beside it as they were on main until 2026-12-19, before a waiting run kept its place:
// each checkout queues with its own copy, so the two share the queue until every branch has the newer one.
const OLD_CHECKS = join(ROOT, 'packages/engine/test/fixtures/checks-before-places/checks.sh')
const hasLockf = spawnSync('sh', ['-c', 'command -v lockf']).status === 0

const until = async (ok: () => boolean) => { while (!ok()) await new Promise(r => setTimeout(r, 25)) }
const BACK = 'steps back'

const homes: string[] = []
afterEach(() => { for (const home of homes.splice(0)) rmSync(home, { recursive: true, force: true }) })

/** A queue of its own (HOME), its turn taken until `release`. */
async function queue() {
  const dir = mkdtempSync(join(tmpdir(), 'aq-checks-')), state = join(dir, '.cache/aquatome')
  homes.push(dir)
  const env = { ...process.env, HOME: dir, AQ_SHARED_LOCKS: '' }
  const lines = (file: string) => (existsSync(file) ? readFileSync(file, 'utf8').trim().split('\n').filter(Boolean) : [])
  const order = () => lines(join(dir, 'order'))
  /** The runs that wait for the lock: their lockf's pids, by the process table. */
  const inLine = () => spawnSync('pgrep', ['-f', `^lockf -k ${state}/checks.lock`], { encoding: 'utf8' }).stdout.split('\n').filter(Boolean).map(Number)
  const places = () => (existsSync(join(state, 'checks.waiting')) ? readdirSync(join(state, 'checks.waiting')).filter(n => n[0] !== '.') : [])
  /**
   * A run by either copy of the script, once it waits for the lock. `pause`: how long it stays out of the lock's line when
   * it steps back, in seconds; with a long one, the turn frees while it is out. `then`: what it does with its turn.
   */
  const run = async (word: string, { copy = CHECKS, pause = 0.1, then = '', waits = true } = {}) => {
    const before = inLine().length
    const p: ChildProcess = spawn(copy, ['sh', '-c', `echo ${word} >> "${dir}/order"; ${then}`], { env: { ...env, CHECKS_NEXT_PAUSE: String(pause) }, cwd: dir, stdio: ['ignore', 'ignore', 'pipe'] })
    let said = ''
    p.stderr!.on('data', d => { said += d })
    const end = new Promise<number | null>(r => p.on('close', r))
    if (waits) await until(() => inLine().length > before)
    return { p, end, says: (words: string) => until(() => said.includes(words)), said: () => said }
  }
  const keep = (who: string, seconds = 600) => writeFileSync(join(state, 'checks.next'), `${Date.now() / 1000 + seconds} ${who}`)
  const hold = (name: string) => `for i in $(seq 2400); do [ -f "${dir}/${name}" ] && break; sleep 0.05; done`
  const go = (name: string) => writeFileSync(join(dir, name), '')
  const first = await run('first-turn', { then: hold('release') })
  await until(() => order().length === 1)
  return { dir, state, env, run, keep, hold, go, inLine, places, order: () => order().slice(1), release: () => go('release'), first }
}

describe.skipIf(!hasLockf)('a waiting run keeps its place', () => {
  test('once the run a turn was kept for has had it, the waiting runs go in the order they first asked', async () => {
    const q = await queue()
    const one = await q.run('one', { pause: 3 })
    const two = await q.run('two')
    q.keep('kept-run')
    q.release()
    await one.says(BACK)
    const kept = await q.run('kept-run', { then: q.hold('go-on'), waits: false })
    await until(() => q.order().length === 1)
    const three = await q.run('three') // it asks while the first is out of the lock's line
    q.go('go-on')
    expect(await Promise.all([one, two, three, kept].map(r => r.end))).toEqual([0, 0, 0, 0])
    expect(q.order()).toEqual(['kept-run', 'one', 'two', 'three'])
    expect(q.places()).toEqual([])
    expect(one.said()).toContain('checks.sh: this one steps back until kept-run has had its turn')
  }, slow(60_000))

  test('a kept turn that lapses unused gives the run it was for no head start', async () => {
    const q = await queue()
    const one = await q.run('one', { pause: 4 })
    const two = await q.run('two', { pause: 4 })
    q.keep('late-run')
    q.release()
    await Promise.all([one.says(BACK), two.says(BACK)])
    q.keep('late-run', -1) // its minutes are over
    const late = await q.run('late-run', { waits: false }) // the lock is free: both the others are out of its line
    expect(await Promise.all([one, two, late].map(r => r.end))).toEqual([0, 0, 0])
    expect(q.order()).toEqual(['one', 'two', 'late-run'])
    expect(q.places()).toEqual([])
  }, slow(60_000))

  test.each([['this copy', CHECKS], ['the older copy', OLD_CHECKS]])('old and new copies share the queue, the kept run on %s: it goes first, and the new ones keep their order', async (_, copy) => {
    const q = await queue()
    const runs = [await q.run('new-1', { pause: 2 }), await q.run('old-1', { copy: OLD_CHECKS }), await q.run('new-2'), await q.run('old-2', { copy: OLD_CHECKS }), await q.run('new-3')]
    q.keep('kept-run')
    q.release()
    await runs[0]!.says(BACK)
    const kept = await q.run('kept-run', { copy, waits: false })
    expect(await Promise.all([...runs, kept].map(r => r.end))).toEqual([0, 0, 0, 0, 0, 0])
    expect(q.order()[0]).toBe('kept-run')
    expect(q.order().filter(w => w.startsWith('new'))).toEqual(['new-1', 'new-2', 'new-3'])
    expect(q.order()).toHaveLength(6)
    expect(q.places()).toEqual([])
  }, slow(60_000))

  // A run reads checks.sh once and next-turn.py at each turn, so a merge or a checkout under a waiting run pairs one copy's
  // script with the other's next-turn.py. A kept run that isn't known by the pair steps back for itself, and everyone with it.
  const PAIRS: [string, string, string][] = [['an older', OLD_CHECKS, CHECKS], ['a newer', CHECKS, OLD_CHECKS]]
  test.each(PAIRS.flatMap(p => (['pid', 'word'] as const).map(by => [...p, by] as const)))('%s script whose next-turn.py changed while it waited still takes the turn kept for it', async (_, from, to, by) => {
    const q = await queue()
    const own = join(q.dir, 'scripts'), copy = join(own, 'checks.sh'), nextTurn = (checks: string) => copyFileSync(join(dirname(checks), 'next-turn.py'), join(own, 'next-turn.py'))
    mkdirSync(own)
    copyFileSync(from, copy)
    nextTurn(from)
    const one = await q.run('one')
    const kept = await q.run('kept-run', { copy })
    nextTurn(to)
    q.keep(by === 'pid' ? String(kept.p.pid) : 'kept-run')
    q.release()
    expect(await Promise.all([one.end, kept.end])).toEqual([0, 0])
    expect(q.order()).toEqual(['kept-run', 'one'])
    expect(q.places()).toEqual([])
  }, slow(60_000))

  test('an older script with the newer next-turn.py beside it has no place, and steps back for no one else\'s', async () => {
    const q = await queue()
    const own = join(q.dir, 'scripts')
    mkdirSync(own)
    copyFileSync(OLD_CHECKS, join(own, 'checks.sh'))
    copyFileSync(join(ROOT, 'scripts/next-turn.py'), join(own, 'next-turn.py'))
    const old = await q.run('old', { copy: join(own, 'checks.sh') })
    const one = await q.run('one')
    q.release()
    expect(await Promise.all([old.end, one.end])).toEqual([0, 0])
    expect(q.order()).toEqual(['old', 'one'])
    expect(old.said()).toBe('')
  }, slow(60_000))
})

describe.skipIf(!hasLockf)('no place outlives its run, which would hold up everyone after it', () => {
  test('a run stopped while it waits gives its place up, its script and its lockf both', async () => {
    const q = await queue()
    const before = q.inLine()
    const stopped = await q.run('stopped')
    const lockf = q.inLine().find(pid => !before.includes(pid))!
    const next = await q.run('next')
    expect(q.places()).toHaveLength(2)
    stopped.p.kill('SIGKILL')
    process.kill(lockf, 'SIGKILL')
    await stopped.end
    q.release()
    expect(await next.end).toBe(0)
    expect(q.order()).toEqual(['next'])
    expect(q.places()).toEqual([])
  }, slow(60_000))

  test('a run whose script alone is stopped still waits with its lockf, and goes in its turn', async () => {
    const q = await queue()
    const orphan = await q.run('orphan')
    const next = await q.run('next')
    orphan.p.kill('SIGKILL')
    q.release()
    expect(await next.end).toBe(0)
    expect(q.order()).toEqual(['orphan', 'next'])
    expect(q.places()).toEqual([])
  }, slow(60_000))

  test('a run stopped while it steps back gives its place up at once, not when its pause ends', async () => {
    const q = await queue()
    const stopped = await q.run('stopped', { pause: 20 })
    q.keep('kept-run')
    q.release()
    await stopped.says(BACK)
    expect(q.places()).toHaveLength(1)
    q.keep('kept-run', -1)
    stopped.p.kill('SIGKILL')
    await new Promise(r => stopped.p.once('exit', r)) // its end comes later: its pause still has its stderr
    const next = await q.run('next', { waits: false })
    expect(await next.end).toBe(0)
    expect(next.said()).toBe('')
    expect(q.places()).toEqual([])
  }, slow(60_000))

  test('a run that has had its turn has no place left, whatever its command leaves running', async () => {
    const q = await queue()
    const one = await q.run('one', { then: `sleep 600 >/dev/null 2>&1 & echo $! > "${q.dir}/left"` })
    const two = await q.run('two')
    q.release()
    expect(await Promise.all([one.end, two.end])).toEqual([0, 0])
    const left = Number(readFileSync(join(q.dir, 'left'), 'utf8'))
    const held = spawnSync('lsof', ['-p', String(left)], { encoding: 'utf8' }).stdout
    process.kill(left)
    expect(held).toContain('sleep')
    expect(held).not.toContain('checks.waiting')
    expect(q.order()).toEqual(['one', 'two'])
    expect(q.places()).toEqual([])
  }, slow(60_000))

  test('places cleared while runs wait, and one this user can\'t open, hold no one up', async () => {
    const q = await queue()
    const one = await q.run('one')
    rmSync(join(q.state, 'checks.waiting'), { recursive: true })
    const two = await q.run('two') // its place makes the folder again
    const locked = join(q.state, 'checks.waiting/1-1')
    writeFileSync(locked, '')
    chmodSync(locked, 0)
    q.release()
    expect(await Promise.all([one.end, two.end])).toEqual([0, 0])
    expect(q.order()).toEqual(['one', 'two'])
    expect(q.places()).toEqual(['1-1'])
  }, slow(60_000))

  test.each([['the folder of places can\'t be written', 'folder'], ['a file stands where it should be', 'file']])('when %s, a run goes in the lock\'s own order', async (_, what) => {
    const q = await queue()
    const waiting = join(q.state, 'checks.waiting')
    rmSync(waiting, { recursive: true, force: true })
    if (what === 'folder') mkdirSync(waiting, { mode: 0o555 })
    else writeFileSync(waiting, '')
    const runs = [await q.run('one'), await q.run('two')]
    q.release()
    expect(await Promise.all(runs.map(r => r.end))).toEqual([0, 0])
    expect(q.order()).toEqual(['one', 'two'])
  }, slow(60_000))

  test('with no turn kept, the runs go first come, first served, and no one steps back', async () => {
    const q = await queue()
    const runs = [await q.run('one'), await q.run('two'), await q.run('three')]
    q.release()
    expect(await Promise.all(runs.map(r => r.end))).toEqual([0, 0, 0])
    expect(q.order()).toEqual(['one', 'two', 'three'])
    expect(runs.map(r => r.said())).toEqual(['', '', ''])
    expect(await q.first.end).toBe(0)
  }, slow(60_000))
})
