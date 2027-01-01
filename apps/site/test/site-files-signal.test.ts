import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, test } from 'vitest'
import { load, localManifest, type LoadOptions } from '../scripts/site-files-load'
import { siteFilesRoute } from '../worker/site-files'
import { filesState, UPLOAD_STEP } from '../../../scripts/site-watch.mjs'

// 2 Jan (the chief of staff's word on one head): the signal after the deploy (scripts/site-watch.mjs files) reads the line
// the loader keeps, as deploy.yml's step "Say what the load did" puts it in the deploy job's output. Here that line is made
// by the loader's own code against the route's own code, and by that step's own shell, never typed; the signal's own reader
// reads it. A change to the loader's words, the step or the reader that parts them fails here.
const yml = readFileSync(new URL('../../../.github/workflows/deploy.yml', import.meta.url), 'utf8')
const SAY = (() => {
  const step = yml.slice(yml.indexOf('      - name: Say what the load did\n'))
  const body = step.slice(step.indexOf('        run: |\n') + '        run: |\n'.length).split('\n')
  return body.slice(0, body.findIndex(l => !l.startsWith('          '))).map(l => l.slice(10)).join('\n')
})()

const store = new Map<string, Buffer>()
const sha = (b: Buffer) => createHash('sha256').update(b).digest('hex')
const bucket = {
  async get(k: string) { const b = store.get(k); return b ? { body: new Response(new Uint8Array(b)).body } : null },
  async put(k: string, body: ReadableStream, o: { sha256: string }) {
    const b = Buffer.from(await new Response(body).arrayBuffer())
    if (sha(b) !== o.sha256) throw new Error('sha256')
    store.set(k, b)
  },
  async delete(k: string) { store.delete(k) },
}
const dirs: string[] = []
afterEach(() => { store.clear(); for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }) })
const temp = (name: string) => { const d = mkdtempSync(join(tmpdir(), name)); dirs.push(d); return d }
const build = { 'index.md': '# home', 'ca/a/index.md': '# a', 'app/range/1.png': 'png', 'pagefind/index/vi_i.pf_index': 'ix', 'pagefind/fragment/vi_a.pf_fragment': 'fa', 'pagefind/filter/vi_f.pf_filter': 'fi' }
const dist = temp('site-files-signal-')
for (const [p, b] of Object.entries(build)) { mkdirSync(join(dist, p, '..'), { recursive: true }); writeFileSync(join(dist, p), b) }

/** A load through the route, refusing (400) the PUTs `refuse` names. */
const run = (mode: 'put' | 'delete', report: string, more: Partial<LoadOptions> = {}, refuse: (method: string, path: string) => boolean = () => false) =>
  load(mode, {
    dist, base: 'https://aquatome.com', token: 't', atOnce: 1, wait: async () => {}, log: () => {}, report, ...more,
    fetch: (async (input: string, init?: RequestInit) => {
      const req = new Request(input, init)
      if (refuse(req.method, new URL(req.url).pathname.replace('/_ab/site-files', ''))) return new Response('refused', { status: 400 })
      return siteFilesRoute(req, new URL(req.url), { UPLOADS: bucket as never }, r => r.headers.get('authorization') === 'Bearer t')
    }) as typeof fetch,
  })
/** The load's step (put && delete, as deploy.yml runs it), then the step that says what it did; the signal's state for its line. */
const signalOf = async (more: Partial<LoadOptions> = {}, refuse?: (method: string, path: string) => boolean) => {
  const d = temp('site-files-said-'), report = join(d, 'site-files'), out = join(d, 'output')
  writeFileSync(out, '')
  const outcome = await run('put', report, more, refuse).then(() => run('delete', report, more)).then(() => 'success', () => 'failure')
  execFileSync('sh', ['-c', SAY], { env: { PATH: process.env.PATH, OUTCOME: outcome, REPORT: report, GITHUB_OUTPUT: out }, stdio: 'ignore' })
  const line = /^line=(.*)$/m.exec(readFileSync(out, 'utf8'))?.[1] ?? ''
  return { line, ...filesState([{ name: UPLOAD_STEP, conclusion: 'success' }], line) }
}

test("the loader's own line, as the deploy's step writes it, reads in the signal as all sent, files left, and failed", async () => {
  expect(SAY).toContain('echo "line=outcome $OUTCOME; $put; $del" >> "$GITHUB_OUTPUT"')
  expect(yml).toContain("sh -c 'node scripts/site-files-load.ts put && node scripts/site-files-load.ts delete'")
  const files = Object.keys(localManifest(dist)).length
  expect(await signalOf()).toMatchObject({ state: 'success', line: `outcome success; put: all sent, ${files}; tried again: none; delete: nothing to take away; tried again: none` })
  store.clear()
  let t = 0
  const left = await signalOf({ until: 2, now: () => t++ })
  expect(left.state, left.line).toBe('pending')
  expect(left.left).toBeGreaterThan(0)
  expect(left.line).toMatch(/^outcome success; put: out of time: sent \d+ of \d+, left [1-9]\d*; tried again: none; delete: nothing taken away: [1-9]\d* not sent yet; tried again: none$/)
  store.clear()
  let i = 0
  const failed = await signalOf({}, (method, path) => method === 'PUT' && path !== '/.manifest' && ++i > 2)
  expect(failed).toMatchObject({ state: 'failure', line: `outcome failure; put: sent 2 of ${files}, left ${files - 2}; failed: the first failing request answered 400; tried again: none; delete: not run` })
})
