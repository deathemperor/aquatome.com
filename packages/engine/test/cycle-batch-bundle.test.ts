import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test } from 'vitest'
import { slow } from '@aq/schema/test-time'

const checks = fileURLToPath(new URL('../../../scripts/cycle-checks.sh', import.meta.url))

function fixture() {
  const home = realpathSync(mkdtempSync(join(tmpdir(), 'aq-batch-bundle-')))
  const repo = join(home, '.local/share/aquatome/engine-pages')
  const origin = join(home, 'origin.git')
  const archive = join(home, '.cache/aquatome/engine-batch-bundles')
  const env = { ...process.env, HOME: home, GITHUB_ACTIONS: '' }
  const git = (...args: string[]) => execFileSync('git', args, { env, encoding: 'utf8' }).trim()
  const inRepo = (...args: string[]) => git('-C', repo, ...args)
  mkdirSync(join(repo, '..'), { recursive: true })
  git('init', '-q', '--bare', '-b', 'main', origin)
  git('clone', '-q', origin, repo)
  inRepo('config', 'user.name', 'Fixture')
  inRepo('config', 'user.email', 'fixture@example.com')
  inRepo('commit', '-qm', 'main', '--allow-empty')
  inRepo('push', '-qu', 'origin', 'main')
  writeFileSync(join(repo, 'page.json'), '{"draft":true}\n')
  inRepo('add', 'page.json')
  inRepo('commit', '-qm', 'held page')
  const work = inRepo('rev-parse', 'HEAD')
  const cycle = (command: string) => execFileSync('bash', ['-c', `
    set -euo pipefail
    log() { echo "$*"; }
    source "$1"
    eval "$2"
  `, 'fixture', checks, command], { env, cwd: repo, encoding: 'utf8' }).trim()
  const remove = () => rmSync(home, { recursive: true, force: true, maxRetries: 3 })
  return { home, repo, origin, archive, git, inRepo, work, cycle, remove }
}

test.each([
  ['held', 'keep_unpublished pages'],
  ['kept', 'TIMED_OUT=1 keep_unpublished pages'],
  ['kept', 'keep_lost_push pages'],
])('the %s batch is recoverable after its Mac checkout disappears (%s)', (lane, command) => {
  const f = fixture()
  try {
    f.cycle(command)
    const branch = f.inRepo('for-each-ref', '--format=%(refname:short)', `refs/heads/${lane}/pages/`)
    expect(branch).toMatch(new RegExp(`^${lane}/pages/`))
    expect(f.git('--git-dir', f.origin, 'for-each-ref', '--format=%(refname:short)', 'refs/heads')).toBe('main')
    const bundle = join(f.archive, branch, `${f.work}.bundle`)
    renameSync(f.repo, join(f.home, 'displaced-engine'))
    f.git('clone', '-q', '--no-local', f.origin, f.repo)
    f.inRepo('bundle', 'verify', bundle)
    f.inRepo('fetch', '-q', bundle, `refs/heads/${branch}`)
    expect(f.inRepo('rev-parse', 'FETCH_HEAD')).toBe(f.work)
    expect(f.inRepo('show', 'FETCH_HEAD:page.json')).toBe('{"draft":true}')
  } finally {
    f.remove()
  }
}, slow(30_000))

test('an unavailable bundle store prevents acknowledging a new held batch', () => {
  const f = fixture()
  try {
    mkdirSync(join(f.archive, '..'), { recursive: true })
    writeFileSync(f.archive, 'blocks the bundle directory')
    expect(f.cycle('keep_unpublished pages')).toMatch(/could not archive held\/pages\//)
    expect(f.inRepo('for-each-ref', '--format=%(refname:short)', 'refs/heads/held/')).toBe('')
    expect(f.inRepo('rev-parse', 'HEAD')).toBe(f.work)
    expect(f.inRepo('for-each-ref', '--format=%(objectname)', 'refs/aquatome/unarchived/held/pages/')).toBe(f.work)
  } finally {
    f.remove()
  }
}, slow(30_000))

test('moving a saved batch to held archives the tested commit and queue name', () => {
  const f = fixture()
  try {
    const kept = 'kept/pages/20261130T000000-out1'
    const held = 'held/pages/20261130T000000'
    f.cycle(`keep_branch ${kept}`)
    writeFileSync(join(f.repo, 'page.json'), '{"tested":true}\n')
    f.inRepo('commit', '-qam', 'tested on main')
    const tested = f.inRepo('rev-parse', 'HEAD')
    f.cycle(`move_branch ${kept} ${held}`)
    expect(f.inRepo('for-each-ref', '--format=%(refname:short)', 'refs/heads/kept', 'refs/heads/held')).toBe(held)
    const bundle = join(f.archive, held, `${tested}.bundle`)
    renameSync(f.repo, join(f.home, 'displaced-engine'))
    f.git('clone', '-q', '--no-local', f.origin, f.repo)
    f.inRepo('fetch', '-q', bundle, `refs/heads/${held}`)
    expect(f.inRepo('rev-parse', 'FETCH_HEAD')).toBe(tested)
    expect(f.inRepo('show', 'FETCH_HEAD:page.json')).toBe('{"tested":true}')
  } finally {
    f.remove()
  }
}, slow(30_000))
