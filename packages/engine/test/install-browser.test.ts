import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test } from 'vitest'

// scripts/install-browser.sh rewrites Ubuntu's three package hosts when a runner cannot resolve them.
// The test calls that rewrite on a temp copy, with no sudo and no browser install.

const SCRIPT = fileURLToPath(new URL('../../../scripts/install-browser.sh', import.meta.url))
const MIRROR = 'https://mirrors.edge.kernel.org/ubuntu/'

const deb822 = `\
Types: deb
URIs: http://azure.archive.ubuntu.com/ubuntu/
Suites: resolute resolute-updates resolute-backports
Components: main universe restricted multiverse
Signed-By: /usr/share/keyrings/ubuntu-archive-keyring.gpg

Types: deb
URIs: http://archive.ubuntu.com/ubuntu
Suites: resolute-updates
Components: main
Signed-By: /usr/share/keyrings/ubuntu-archive-keyring.gpg

Types: deb
URIs: https://security.ubuntu.com/ubuntu/
Suites: resolute-security
Components: main universe restricted multiverse
Signed-By: /usr/share/keyrings/ubuntu-archive-keyring.gpg
`

const other = `\
Types: deb
URIs: mirror+file:/etc/apt/apt-mirrors.txt
Suites: resolute resolute-updates resolute-backports resolute-security
Components: main universe restricted multiverse
Signed-By: /usr/share/keyrings/ubuntu-archive-keyring.gpg
URIs: https://packages.microsoft.com/repos/edge
URIs: http://us.archive.ubuntu.com/ubuntu/
URIs: http://archive.ubuntu.com/ubuntu-ports
`

// ubuntu-26.04's list, as images/ubuntu/scripts/build/configure-apt-sources.sh writes it. A tab, then priority.
const mirrors = 'http://azure.archive.ubuntu.com/ubuntu/\tpriority:1\nhttps://archive.ubuntu.com/ubuntu/\tpriority:2\nhttps://security.ubuntu.com/ubuntu/\tpriority:3\n'
const mirrorsExpected = `https://mirrors.edge.kernel.org/ubuntu/\tpriority:1
https://mirrors.edge.kernel.org/ubuntu/\tpriority:2
https://mirrors.edge.kernel.org/ubuntu/\tpriority:3
`

const sourcesList = `\
deb http://azure.archive.ubuntu.com/ubuntu resolute main restricted
deb http://archive.ubuntu.com/ubuntu/ resolute-updates main
deb https://security.ubuntu.com/ubuntu resolute-security main
deb https://deb.nodesource.com/node_22 nodistro main
`

test("the three Ubuntu hosts point at the second mirror", () => {
  const dir = mkdtempSync(join(tmpdir(), 'aq-apt-'))
  const listDir = join(dir, 'sources.list.d')
  mkdirSync(listDir)
  const sources = join(listDir, 'ubuntu.sources')
  const untouched = join(listDir, 'other.sources')
  const list = join(dir, 'sources.list')
  const mirrorList = join(dir, 'apt-mirrors.txt')
  const originalOther = Buffer.from(other)
  writeFileSync(sources, deb822)
  writeFileSync(untouched, originalOther)
  writeFileSync(list, sourcesList)
  writeFileSync(mirrorList, mirrors)
  execFileSync('bash', [SCRIPT, '--rewrite', dir], { stdio: 'pipe' })

  const out = readFileSync(sources, 'utf8')
  const expected = deb822.split('\n').map(line => line.startsWith('URIs: ') ? `URIs: ${MIRROR}` : line).join('\n')
  expect(out).toBe(expected)
  expect(out.split('\n').filter(line => line.startsWith('Suites:') || line.startsWith('Components:') || line.startsWith('Signed-By:')))
    .toEqual(deb822.split('\n').filter(line => line.startsWith('Suites:') || line.startsWith('Components:') || line.startsWith('Signed-By:')))
  expect(readFileSync(untouched).equals(originalOther)).toBe(true)
  expect(readFileSync(mirrorList, 'utf8')).toBe(mirrorsExpected)
  expect(readFileSync(list, 'utf8')).toBe(`\
deb ${MIRROR} resolute main restricted
deb ${MIRROR} resolute-updates main
deb ${MIRROR} resolute-security main
deb https://deb.nodesource.com/node_22 nodistro main
`)
})

// 21 Dec 2026: Microsoft's package source, which comes with GitHub's runner image, answered 403 twice in a day. apt-get
// update stops on a source that fails, so the browser install stopped too. The whole script runs here on a made-up apt
// folder: `pnpm` (the install), `getent` and `sudo` are stand-ins, so nothing is installed and nobody's server is asked.
const microsoftList = `\
# See https://learn.example.com/linux-packages
deb [arch=amd64,arm64 signed-by=/usr/share/keyrings/made-up.gpg] https://packages.microsoft.com/ubuntu/26.04/prod resolute main
`
const microsoftSources = `\
Types: deb
URIs: https://packages.microsoft.com/repos/made-up/
Suites: resolute
Components: main
Signed-By: /usr/share/keyrings/made-up.gpg
`

function install(files: Record<string, string> | null, { runner = 'github-hosted', code = 0 }: { runner?: string; code?: number } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'aq-apt-'))
  const bin = join(dir, 'bin')
  const apt = join(dir, 'apt')
  const listDir = join(apt, 'sources.list.d')
  mkdirSync(bin)
  if (files) {
    mkdirSync(listDir, { recursive: true })
    for (const [name, text] of Object.entries(files)) writeFileSync(join(listDir, name), text)
  }
  const stub = (name: string, body: string) => writeFileSync(join(bin, name), `#!/bin/sh\n${body}\n`, { mode: 0o755 })
  stub('pnpm', `echo "$@" > "${dir}/asked"; ls "${listDir}" > "${dir}/seen" 2>/dev/null; exit ${code}`)
  stub('getent', 'exit 0')
  stub('sudo', `touch "${dir}/sudo"; exit 1`)
  const env: NodeJS.ProcessEnv = { ...process.env, PATH: `${bin}:${process.env.PATH}`, INSTALL_BROWSER_APT: apt, RUNNER_ENVIRONMENT: runner }
  if (!runner) delete env.RUNNER_ENVIRONMENT
  const { status } = spawnSync('bash', [SCRIPT, 'chromium'], { env, stdio: 'pipe' })
  return {
    status,
    asked: readFileSync(join(dir, 'asked'), 'utf8').trim(),
    // The files apt reads: it takes only these two endings.
    read: readFileSync(join(dir, 'seen'), 'utf8').split('\n').filter(name => /\.(list|sources)$/.test(name)),
    left: files ? Object.fromEntries(readdirSync(listDir).map(name => [name, readFileSync(join(listDir, name), 'utf8')])) : null,
    apt: existsSync(apt),
    sudo: existsSync(join(dir, 'sudo')),
  }
}

test("on GitHub's machine the install runs without Microsoft's source, and with every other one", () => {
  const kept = { 'ubuntu.sources': deb822, 'both.sources': other, 'node.list': 'deb https://deb.nodesource.com/node_22 nodistro main\n' }
  const run = install({ ...kept, 'made-up.list': microsoftList, 'made-up-too.sources': microsoftSources })
  expect(run.read).toEqual(['both.sources', 'node.list', 'ubuntu.sources'])
  expect(run.left).toMatchObject(kept)
  expect(run).toMatchObject({ status: 0, asked: '--filter site exec playwright install --with-deps chromium', sudo: false })
})

test("nothing is touched without that source, without apt, or on a machine that isn't GitHub's", () => {
  const clean = { 'ubuntu.sources': deb822 }
  expect(install(clean)).toMatchObject({ status: 0, left: clean, sudo: false })
  expect(install(null)).toMatchObject({ status: 0, apt: false, sudo: false })
  const own = { ...clean, 'made-up.list': microsoftList }
  for (const runner of ['', 'self-hosted']) {
    const run = install(own, { runner })
    expect(run).toMatchObject({ status: 0, sudo: false })
    expect(run.left).toEqual(own)
  }
})

test('an install that fails still fails, with the source there and without', () => {
  expect(install({ 'ubuntu.sources': deb822, 'made-up.list': microsoftList }, { code: 100 }).status).toBe(100)
  expect(install({ 'ubuntu.sources': deb822 }, { code: 100 }).status).toBe(100)
})
