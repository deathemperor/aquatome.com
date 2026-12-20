import { execFileSync, spawnSync } from 'node:child_process'
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test } from 'vitest'
import { slow } from '@aq/schema/test-time'
import { loadPages } from '../src/pages'
import { holdCheck, holdCheckReport } from '../src/hold-check'
import { handRelease, NEW_GUIDES_READ_FIRST, SAFETY_EDGE, SAFETY_READ, safetyHash } from '../src/safety-read'

const FIXTURE = fileURLToPath(new URL('../../../apps/site/test/fixture-content', import.meta.url))
const SCRIPT = fileURLToPath(new URL('../scripts/hold-check.ts', import.meta.url))
const TSX = fileURLToPath(new URL('../node_modules/tsx/dist/cli.mjs', import.meta.url))
const ID = 'youtube-r53ZQW0m8VM'
const FILE = `content/guides/${ID}/vi.json`

// The chief of staff, 19 Dec 2026: the gate lets a held guide out, or a new language file out at birth, only at a text read
// whole for the safety edge. A pull request that does either by hand goes round the gate, so its check holds it to the same.
test('a pull request that takes a hold off, or puts a new text out unheld, is told apart from one that keeps it', () => {
  const held = { held: { checks: ['safety-read'], at: '2026-12-19' } }
  expect(handRelease(held, {}, 'vi')).toBe('released')
  expect(handRelease(held, { held: { checks: ['off'], at: '2026-12-20' } }, 'vi')).toBeUndefined()
  expect(handRelease(held, undefined, 'vi')).toBeUndefined()
  expect(handRelease({}, {}, 'vi')).toBeUndefined()
  expect(handRelease(undefined, {}, 'th')).toBe('born')
  expect(handRelease(undefined, held, 'th')).toBeUndefined()
  expect(handRelease(undefined, {}, 'th', { ...NEW_GUIDES_READ_FIRST, th: false })).toBeUndefined()
})

test('the check fails a hold taken off by hand until the text\'s safety read comes with it', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'aq-hold-check-'))
  try {
    await cp(FIXTURE, join(dir, 'content'), { recursive: true })
    await mkdir(join(dir, 'engine-state'))
    const git = (...a: string[]) => execFileSync('git', a, { cwd: dir, encoding: 'utf8' })
    // In this process, but for one run of the script itself: seven of them beside the gate's tests were load enough that a
    // gate test's own git failed (2 runs in 16, the chief of staff's ruling of 20 Dec 2026).
    const check = async (base: string) => { const r = holdCheckReport(await holdCheck(dir, base)); return { status: r.code, stdout: r.out.join('\n') } }
    git('init', '-q', '-b', 'main'); git('config', 'user.email', 'test@example.invalid'); git('config', 'user.name', 'test')
    const path = join(dir, FILE)
    const text = JSON.parse(await readFile(path, 'utf8')) as Record<string, unknown>
    await writeFile(path, `${JSON.stringify({ ...text, held: { checks: ['safety-read'], at: '2026-12-19' } }, null, 2)}\n`)
    git('add', '-A'); git('commit', '-q', '-m', 'base: the guide is held')
    const base = git('rev-parse', 'HEAD').trim()

    // A pull request that changes the held text and keeps the hold passes.
    await writeFile(path, `${JSON.stringify({ ...text, name: `${String(text.name)} `, held: { checks: ['safety-read'], at: '2026-12-19' } }, null, 2)}\n`)
    git('commit', '-q', '-am', 'a mend under the hold')
    expect((await check(base)).status).toBe(0)

    // Taken off by hand, unread: the script fails and names the file.
    await writeFile(path, `${JSON.stringify(text, null, 2)}\n`)
    git('commit', '-q', '-am', 'the hold taken off')
    const off = spawnSync(process.execPath, [TSX, SCRIPT, base], { cwd: dir, encoding: 'utf8' })
    expect(off.status).toBe(1)
    expect(off.stdout).toContain(`UNREAD ${FILE}: its hold is taken off`)
    expect(off.stderr).toContain('1 guide text(s) go on the site with no safety read')

    // A read of another text, or against another edge, counts for nothing.
    const page = (await loadPages(join(dir, 'content'), ['vi'], { publication: true })).find(p => p.kind === 'guides' && p.id === ID)!
    const entry = (o: object) => writeFile(join(dir, SAFETY_READ), JSON.stringify({ [FILE]: { hash: safetyHash(page), edge: SAFETY_EDGE, at: '2026-12-20', ...o } }))
    await entry({ hash: '0000000000000000' }); git('add', '-A'); git('commit', '-q', '-m', 'a read of another text')
    const other = await check(base)
    expect(other.status).toBe(1)
    expect(other.stdout).toContain(`UNREAD ${FILE}`)
    await entry({ edge: '2026-12-18:000000000000' }); git('commit', '-q', '-am', 'a read against an older edge')
    const older = await check(base)
    expect(older.status).toBe(1)
    expect(older.stdout).toContain(`UNREAD ${FILE}`)

    // With the read of this very text, it passes.
    await entry({}); git('commit', '-q', '-am', 'the read')
    const read = await check(base)
    expect(read.status).toBe(0)
    expect(read.stdout).toContain(`read   ${FILE}: its hold is taken off`)

    // A new language file with no hold fails the same way; with a hold it passes.
    const th = join(dir, `content/guides/${ID}/th.json`)
    await writeFile(th, `${JSON.stringify({ ...text, slug: `${String(text.slug)}-th` }, null, 2)}\n`)
    git('add', '-A'); git('commit', '-q', '-m', 'a Thai text, unheld')
    const born = await check(base)
    expect(born.status).toBe(1)
    expect(born.stdout).toContain(`UNREAD content/guides/${ID}/th.json: a new text with no hold`)
    await writeFile(th, `${JSON.stringify({ ...text, slug: `${String(text.slug)}-th`, held: { checks: ['safety-read'], at: '2026-12-20' } }, null, 2)}\n`)
    git('commit', '-q', '-am', 'the Thai text held')
    expect((await check(base)).status).toBe(0)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}, slow(60_000))
