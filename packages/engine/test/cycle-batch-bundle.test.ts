import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs'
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

test('saving a batch again replaces a truncated bundle even when its header is intact', () => {
  const f = fixture()
  try {
    const branch = 'kept/pages/20261130T000000'
    const ref = `refs/heads/${branch}`
    const bundle = join(f.archive, branch, `${f.work}.bundle`)
    f.cycle(`keep_branch ${branch}`)
    const bytes = readFileSync(bundle)
    const pack = bytes.indexOf('\n\n') + 2
    expect(bytes.subarray(pack, pack + 4).toString()).toBe('PACK')
    writeFileSync(bundle, bytes.subarray(0, pack + 4))
    expect(f.inRepo('bundle', 'list-heads', bundle, ref)).toBe(`${f.work} ${ref}`)

    f.cycle(`keep_branch ${branch}`)
    renameSync(f.repo, join(f.home, 'displaced-engine'))
    f.git('clone', '-q', '--no-local', f.origin, f.repo)
    f.inRepo('fetch', '-q', bundle, ref)
    expect(f.inRepo('rev-parse', 'FETCH_HEAD')).toBe(f.work)
    expect(f.inRepo('show', 'FETCH_HEAD:page.json')).toBe('{"draft":true}')
  } finally {
    f.remove()
  }
}, slow(30_000))

function whileBundling(change: string) {
  return `git() {
    command git "$@" || return
    if [ "$#" -ge 4 ] && [ "$1" = -C ] && [ "$3" = bundle ] && [ "$4" = create ]; then ${change}; fi
  }`
}

test('a move queues the tested commit even when HEAD advances while archiving it', () => {
  const f = fixture()
  try {
    const kept = 'kept/pages/20261130T000000-out1'
    const held = 'held/pages/20261130T000000'
    f.cycle(`keep_branch ${kept}`)
    f.inRepo('commit', '-qm', 'concurrent work', '--allow-empty')
    const concurrent = f.inRepo('rev-parse', 'HEAD')
    f.inRepo('reset', '-q', '--hard', f.work)
    const race = whileBundling(`command git reset -q --hard ${concurrent}`)
    f.cycle(`${race}; move_branch ${kept} ${held}`)
    expect(f.inRepo('rev-parse', 'HEAD')).toBe(concurrent)
    expect(f.inRepo('rev-parse', held)).toBe(f.work)
    expect(f.inRepo('bundle', 'list-heads', join(f.archive, held, `${f.work}.bundle`)))
      .toBe(`${f.work} refs/heads/${held}`)
  } finally {
    f.remove()
  }
}, slow(30_000))

test.each(['move_branch', 'rename_branch'])('%s leaves a concurrently replaced source branch alone', action => {
  const f = fixture()
  try {
    const source = 'kept/pages/20261130T000000-out1'
    const target = 'kept/pages/20261130T000000-out2'
    f.cycle(`keep_branch ${source}`)
    f.inRepo('commit', '-qm', 'concurrent work', '--allow-empty')
    const concurrent = f.inRepo('rev-parse', 'HEAD')
    f.inRepo('reset', '-q', '--hard', f.work)
    const race = whileBundling(`command git update-ref refs/heads/${source} ${concurrent}`)
    expect(f.cycle(`${race}; ${action} ${source} ${target} 2>/dev/null || echo refused`)).toBe('refused')
    expect(f.inRepo('rev-parse', source)).toBe(concurrent)
    expect(f.inRepo('for-each-ref', '--format=%(refname)', `refs/heads/${target}`)).toBe('')
  } finally {
    f.remove()
  }
}, slow(30_000))

test('a copy uses the same source commit for the bundle and destination', () => {
  const f = fixture()
  try {
    const source = 'kept/pages/20261130T000000-out1'
    const target = 'kept/pages/20261130T000000'
    f.cycle(`keep_branch ${source}`)
    f.inRepo('commit', '-qm', 'concurrent work', '--allow-empty')
    const concurrent = f.inRepo('rev-parse', 'HEAD')
    const race = whileBundling(`command git update-ref refs/heads/${source} ${concurrent}`)
    f.cycle(`${race}; copy_branch ${source} ${target}`)
    expect(f.inRepo('rev-parse', source)).toBe(concurrent)
    expect(f.inRepo('rev-parse', target)).toBe(f.work)
    expect(f.inRepo('bundle', 'list-heads', join(f.archive, target, `${f.work}.bundle`)))
      .toBe(`${f.work} refs/heads/${target}`)
  } finally {
    f.remove()
  }
}, slow(30_000))

test('a migration archive failure reports the emergency ref instead of promising a retry', () => {
  const f = fixture()
  try {
    mkdirSync(join(f.archive, '..'), { recursive: true })
    writeFileSync(f.archive, 'blocks the bundle directory')
    const report = f.cycle('FAILED=; MIGRATE_FAILED=1; keep_unpublished pages; echo "FAILED=$FAILED"')
      .split('\n').find(line => line.startsWith('FAILED='))
    const ref = f.inRepo('for-each-ref', '--format=%(refname)', 'refs/aquatome/unarchived/kept/pages/')
    expect(ref).toMatch(/^refs\/aquatome\/unarchived\/kept\/pages\//)
    expect(f.inRepo('rev-parse', ref)).toBe(f.work)
    expect(report).toContain(ref)
    expect(report).not.toContain('for the next run')
  } finally {
    f.remove()
  }
}, slow(30_000))

test('a symbolic queue ref cannot move or delete the branch it names', () => {
  const f = fixture()
  try {
    const source = 'kept/pages/20261130T000000-out1'
    const target = 'held/pages/20261130T000000'
    const from = `refs/heads/${source}`
    f.inRepo('symbolic-ref', from, 'refs/heads/main')
    expect(f.cycle(`move_branch ${source} ${target} 2>/dev/null || echo refused`)).toBe('refused')
    expect(f.inRepo('rev-parse', 'refs/heads/main')).toBe(f.work)
    expect(f.inRepo('symbolic-ref', from)).toBe('refs/heads/main')
    expect(f.inRepo('for-each-ref', '--format=%(refname)', `refs/heads/${target}`)).toBe('')
  } finally {
    f.remove()
  }
}, slow(30_000))

test.each(['rebase', 'bisect'])('a move leaves a branch in use by a paused %s alone', operation => {
  const f = fixture()
  try {
    const source = 'kept/pages/20261130T000000-out1'
    const target = 'held/pages/20261130T000000'
    const reading = join(f.home, 'reading')
    f.inRepo('commit', '-qm', 'later work', '--allow-empty')
    const saved = f.inRepo('rev-parse', 'HEAD')
    f.cycle(`keep_branch ${source}`)
    f.inRepo('worktree', 'add', '-q', reading, source)
    if (operation === 'rebase') {
      const editor = join(f.home, 'pause-rebase')
      writeFileSync(editor, '#!/bin/sh\nprintf "\\nbreak\\n" >> "$1"\n', { mode: 0o700 })
      f.git('-C', reading, '-c', `sequence.editor=${editor}`, 'rebase', '-i', 'origin/main')
    } else {
      f.git('-C', reading, 'bisect', 'start', 'HEAD', 'origin/main')
    }
    expect(f.inRepo('worktree', 'list', '--porcelain')).toContain('\ndetached')
    expect(f.cycle(`move_branch ${source} ${target} 2>/dev/null || echo refused`)).toBe('refused')
    expect(f.inRepo('rev-parse', source)).toBe(saved)
    expect(f.inRepo('for-each-ref', '--format=%(refname)', `refs/heads/${target}`)).toBe('')
  } finally {
    f.remove()
  }
}, slow(30_000))
