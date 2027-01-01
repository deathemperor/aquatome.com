import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, test } from 'vitest'
import { atOnce, buildShort, countOf, inTurns, load, localManifest, planDelete, planPut, readingPaths, UNKNOWN, type LoadOptions, type Manifest, type Stored } from '../../scripts/site-files-load'
import { keyOf, MANIFEST_KEY, MANIFEST_STATUS, siteFilesRoute, STORED_STATUS } from '../site-files'

test("the build's files of the three groups, and none other", () => {
  const dist = mkdtempSync(join(tmpdir(), 'site-files-'))
  try {
    const files: Record<string, string> = { 'index.md': '# home', 'index.html': '<p>', 'ca/betta/index.md': '# betta', 'ca/betta/index.html': '<p>',
      'pagefind/pagefind-entry.json': '{}', 'pagefind/fragment/vi_1.pf_fragment': 'f', 'app/range/1-ab.png': 'png', 'app/range/1-ab.json': 'no', '_astro/a.js': 'js' }
    for (const [p, b] of Object.entries(files)) { mkdirSync(join(dist, p, '..'), { recursive: true }); writeFileSync(join(dist, p), b) }
    const m = localManifest(dist)
    expect(Object.keys(m).sort()).toEqual(['/app/range/1-ab.png', '/ca/betta/index.md', '/index.md', '/pagefind/fragment/vi_1.pf_fragment', '/pagefind/pagefind-entry.json'])
    expect(m['/index.md']![1]).toBe(6)
    expect(m['/index.md']![0]).toMatch(/^[0-9a-f]{64}$/)
  } finally { rmSync(dist, { recursive: true, force: true }) }
})

// 2 Jan ((sj)(e)): the files of /pagefind/ a browser runs or compiles stay in the deploy: the load never names or sends them.
test('the build\'s files a browser runs are not the load\'s: Pagefind\'s scripts, style sheets and WebAssembly modules', async () => {
  const runs = ['pagefind/pagefind.js', 'pagefind/pagefind-worker.js', 'pagefind/pagefind-ui.js', 'pagefind/pagefind-modular-ui.js',
    'pagefind/pagefind-component-ui.js', 'pagefind/pagefind-highlight.js', 'pagefind/pagefind-ui.css', 'pagefind/pagefind-modular-ui.css',
    'pagefind/pagefind-component-ui.css', 'pagefind/wasm.unknown.pagefind', 'pagefind/wasm.id.pagefind']
  const d = mkdtempSync(join(tmpdir(), 'site-files-'))
  try {
    for (const p of [...runs, 'pagefind/pagefind-entry.json', 'pagefind/fragment/vi_1.pf_fragment']) { mkdirSync(join(d, p, '..'), { recursive: true }); writeFileSync(join(d, p), p) }
    expect(Object.keys(localManifest(d)).sort()).toEqual(['/pagefind/fragment/vi_1.pf_fragment', '/pagefind/pagefind-entry.json'])
  } finally { rmSync(d, { recursive: true, force: true }) }
})

test('a put sends the new and changed files, the entry file last, and keeps the old entries until the delete', () => {
  const remote: Manifest = { '/index.md': ['a', 1], '/pagefind/pagefind-entry.json': ['old', 2], '/pagefind/fragment/old.pf_fragment': ['o', 3] }
  const local: Manifest = { '/index.md': ['a', 1], '/pagefind/pagefind-entry.json': ['new', 2], '/pagefind/fragment/new.pf_fragment': ['n', 3], '/ca/x/index.md': ['x', 4] }
  const { send, pending, manifest } = planPut(local, remote)
  expect(send).toEqual(['/ca/x/index.md', '/pagefind/fragment/new.pf_fragment', '/pagefind/pagefind-entry.json'])
  // Written first: the old manifest, with what is about to be sent named under no sha.
  expect(pending).toEqual({ '/index.md': ['a', 1], '/pagefind/fragment/old.pf_fragment': ['o', 3], '/pagefind/pagefind-entry.json': UNKNOWN, '/pagefind/fragment/new.pf_fragment': UNKNOWN, '/ca/x/index.md': UNKNOWN })
  expect(Object.keys(manifest).sort()).toEqual(['/ca/x/index.md', '/index.md', '/pagefind/fragment/new.pf_fragment', '/pagefind/fragment/old.pf_fragment', '/pagefind/pagefind-entry.json'])
  expect(manifest['/pagefind/pagefind-entry.json']).toEqual(['new', 2])
  const { gone, pending: deleting, manifest: after } = planDelete(local, manifest)
  expect(gone).toEqual(['/pagefind/fragment/old.pf_fragment'])
  expect(deleting).toEqual({ ...local, '/pagefind/fragment/old.pf_fragment': UNKNOWN })
  expect(after).toEqual(local)
  expect(planPut(local, local).send).toEqual([])
  // An entry the route could never have written is named, not sent.
  const odd = planDelete(local, { ...manifest, '/owner-feedback/r1.json': ['z', 1] })
  expect(odd.gone).toEqual(['/pagefind/fragment/old.pf_fragment'])
  expect(odd.foreign).toEqual(['/owner-feedback/r1.json'])
})

test('a build short of a fifth of a group the last whole load had is refused; none before the first', () => {
  const build = (n: number, tag = '') => Object.fromEntries([...Array(n).keys()].flatMap(i => [[`/ca/p${i}/index.md`, ['m', 1]], [`/pagefind/f/${i}${tag}.pf_fragment`, ['f', 1]]])) as Manifest
  const last = countOf(build(10))
  expect(last).toEqual({ md: 10, pagefind: 10 })
  const noSearch = Object.fromEntries(Object.entries(build(10)).filter(([a]) => a.endsWith('.md')))
  expect(buildShort(noSearch, last)).toBe('the build has 0 pagefind files, the last whole load 10')
  expect(buildShort(build(7), last)).toBe('the build has 7 md files, the last whole load 10; the build has 7 pagefind files, the last whole load 10')
  // Every fragment renamed, and a fifth of the pages gone.
  expect(buildShort(build(8, 'b'), last)).toBe('')
  expect(buildShort(noSearch)).toBe('')
})

test('sends at a time: an unset, empty, zero or odd variable is 12, and none is refused; every item is done or it throws', async () => {
  for (const v of [undefined, '', '0', '-3', 'x', '1.5', '99']) expect(atOnce(v), String(v)).toBe(12)
  expect(atOnce('4')).toBe(4)
  await expect(inTurns([1, 2], 0, async () => {})).rejects.toThrow(/0 at a time/)
  const seen: number[] = []
  await inTurns([1, 2, 3, 4, 5], 2, async n => { seen.push(n) })
  expect(seen.sort()).toEqual([1, 2, 3, 4, 5])
  let started = 0
  await expect(inTurns([1, 2, 3, 4, 5, 6], 1, async n => { started++; if (n === 2) throw new Error('refused') })).rejects.toThrow('refused')
  expect(started).toBe(2)
})

// The load against the route itself, over a bucket held in memory: what a load cut off halfway leaves, and what the next does.
const store = new Map<string, Buffer>()
const sha = (b: Buffer | string) => createHash('sha256').update(b).digest('hex')
const bucket = {
  async get(k: string) { const b = store.get(k); return b ? { body: new Response(b).body } : null },
  async put(k: string, body: ReadableStream, o: { sha256: string }) {
    const b = Buffer.from(await new Response(body).arrayBuffer())
    if (sha(b) !== o.sha256) throw new Error('sha256')
    store.set(k, b)
  },
  async delete(k: string) { store.delete(k) },
}
const dists: string[] = []
afterEach(() => { store.clear(); for (const d of dists.splice(0)) rmSync(d, { recursive: true, force: true }) })
const dist = (files: Record<string, string>) => {
  const d = mkdtempSync(join(tmpdir(), 'site-files-load-'))
  dists.push(d)
  for (const [p, b] of Object.entries(files)) { mkdirSync(join(d, p, '..'), { recursive: true }); writeFileSync(join(d, p), b) }
  return d
}
const sent: string[] = []
/** Every answer the route gave, by method and address: what the loader was answered, from the route's own code. */
const answers: string[] = []
/** The route, refusing (400) the requests `refuse` names, each after `slow` milliseconds. */
const run = (mode: 'put' | 'delete', d: string, refuse: (method: string, path: string) => boolean = () => false, token = 't', more: Partial<LoadOptions> = {}, slow: (method: string, path: string) => number = () => 0) =>
  load(mode, {
    dist: d, base: 'https://aquatome.com', token, atOnce: 1, wait: async () => {}, log: () => {}, ...more,
    fetch: (async (input: string, init?: RequestInit) => {
      const req = new Request(input, init)
      const path = new URL(req.url).pathname.replace('/_ab/site-files', '')
      const ms = slow(req.method, path)
      if (ms) await new Promise(r => setTimeout(r, ms))
      if (refuse(req.method, path)) return new Response('refused', { status: 400 })
      if (req.method === 'PUT' && path !== '/.manifest') sent.push(path)
      const res = await siteFilesRoute(req, new URL(req.url), { UPLOADS: bucket as never }, r => r.headers.get('authorization') === 'Bearer t')
      answers.push(`${req.method} ${path === '/.manifest' ? path : 'file'} ${res.status}`)
      return res
    }) as typeof fetch,
  })
const both = async (d: string) => { await run('put', d); await run('delete', d) }
const stored = (): Stored => JSON.parse(store.get(MANIFEST_KEY)!.toString())
const manifest = () => stored().files
/** Every entry with a sha matches its bucket copy, and every file the bucket holds is named. */
const holds = () => {
  const m = manifest()
  for (const [a, [s]] of Object.entries(m)) if (s) expect(store.has(keyOf(a)) && sha(store.get(keyOf(a))!) === s, a).toBe(true)
  for (const k of store.keys()) if (k !== MANIFEST_KEY) expect(Object.keys(m).map(keyOf), k).toContain(k)
}
const first = {
  'index.md': '# home', 'ca/a/index.md': '# a', 'ca/x/index.md': '# x', 'app/range/1.png': 'png',
  'pagefind/filter/vi_f.pf_filter': 'fi', 'pagefind/pagefind.vi_1.pf_meta': 'meta', 'pagefind/fragment/vi_a.pf_fragment': 'fa', 'pagefind/pagefind-entry.json': '{}',
}

test('a first load sends every file, the entry last, and leaves the manifest naming the build', async () => {
  sent.length = 0
  const d = dist(first)
  await both(d)
  expect(sent.slice(-2)).toEqual(['/pagefind/pagefind.vi_1.pf_meta', '/pagefind/pagefind-entry.json'])
  expect(sent).toHaveLength(8)
  expect(stored()).toEqual({ files: localManifest(d), built: { md: 3, pagefind: 4, range: 1 } })
  holds()
  sent.length = 0
  await both(d)
  expect(sent).toEqual([])
})

test('a put cut off halfway leaves every entry true to the bucket, and the next load sends what changed and takes away what went', async () => {
  await both(dist(first))
  const second = { ...first, 'ca/a/index.md': '# a, changed', 'ca/b/index.md': '# b', 'pagefind/fragment/vi_b.pf_fragment': 'fb' }
  // In order: /app/…, /ca/a, /ca/b, then the fragment, which is refused.
  await expect(run('put', dist(second), (m, p) => m === 'PUT' && p === '/pagefind/fragment/vi_b.pf_fragment')).rejects.toThrow(/400 refused/)
  holds()
  expect(manifest()['/ca/a/index.md']).toEqual(UNKNOWN)
  expect(stored().built).toEqual({ md: 3, pagefind: 4, range: 1 })
  expect(store.get(keyOf('/ca/a/index.md'))!.toString()).toBe('# a, changed')
  // The next build is the first again: /ca/a goes back to its old text, and /ca/b, in the bucket, is no longer built.
  const again = dist(first)
  await both(again)
  holds()
  expect(manifest()).toEqual(localManifest(again))
  expect(store.get(keyOf('/ca/a/index.md'))!.toString()).toBe('# a')
  expect(store.has(keyOf('/ca/b/index.md'))).toBe(false)
})

test('a delete cut off halfway: a file it took away that comes back unchanged is sent again', async () => {
  await both(dist(first))
  const { ['ca/x/index.md']: _x, ['app/range/1.png']: _r, ...rest } = first
  const d = dist({ ...rest, 'app/range/2.png': 'png 2', 'ca/y/index.md': '# y' })
  await run('put', d)
  // One at a time, in order: /app/range/1.png is taken away, then /ca/x/index.md is refused.
  await expect(run('delete', d, (m, p) => m === 'DELETE' && p === '/ca/x/index.md')).rejects.toThrow(/400 refused/)
  holds()
  expect(store.has(keyOf('/app/range/1.png'))).toBe(false)
  await both(dist(first))
  holds()
  expect(store.get(keyOf('/app/range/1.png'))!.toString()).toBe('png')
})

test('a refused token, or a build without Pagefind, stops the load before it writes anything', async () => {
  await both(dist(first))
  const before = new Map(store)
  await expect(run('put', dist(first), undefined, 'wrong')).rejects.toThrow(/the manifest answered 404, four times: not the route yet, nothing sent/)
  const noSearch = Object.fromEntries(Object.entries(first).filter(([p]) => !p.startsWith('pagefind/')))
  await expect(run('put', dist(noSearch))).rejects.toThrow(/no load: the build has 0 pagefind files, the last whole load 4/)
  expect(store).toEqual(before)
})

test('deletes that never ran, then every Pagefind file renamed twice: the next healthy deploys still load, and take the leftovers away', async () => {
  const fragments = (tag: string) => Object.fromEntries([0, 1, 2, 3].map(i => [`pagefind/fragment/vi_${i}${tag}.pf_fragment`, `f${i}${tag}`]))
  const { ['pagefind/fragment/vi_a.pf_fragment']: _f, ...rest } = first
  const build = (tag: string) => ({ ...rest, ...fragments(tag) })
  await both(dist(build('a')))
  // Two deploys whose delete never got the manifest: each renames all four fragments, and the old ones stay named.
  for (const tag of ['b', 'c']) {
    const d = dist(build(tag))
    await run('put', d)
    await expect(run('delete', d, (m, p) => m === 'GET' && p === '/.manifest')).rejects.toThrow(/the manifest answered 400, four times/)
  }
  // Twelve fragments would go against a build of seven Pagefind files: more than one and a half times.
  expect(Object.keys(manifest()).filter(a => a.startsWith('/pagefind/fragment/'))).toHaveLength(12)
  const d = dist(build('d'))
  await both(d)
  holds()
  expect(stored().files).toEqual(localManifest(d))
  expect([...store.keys()].filter(k => k.includes('/fragment/')).sort()).toEqual(Object.keys(fragments('d')).map(p => keyOf(`/${p}`)).sort())
})

test('a put or a delete cut off keeps what it had done: the next sends and takes away only the rest', async () => {
  const pages = (n: number) => Object.fromEntries([...Array(n).keys()].map(i => [`ca/p${i}/index.md`, `# ${i}`]))
  await both(dist({ ...first, ...pages(10) }))
  const changed = Object.fromEntries(Object.entries(pages(10)).map(([p, b]) => [p, `${b}, changed`]))
  const d = dist({ ...first, ...changed })
  // In order, one at a time, the manifest written again after every second file: the fifth is refused.
  await expect(run('put', d, (m, p) => m === 'PUT' && p === '/ca/p4/index.md', 't', { every: 2 })).rejects.toThrow(/400 refused/)
  holds()
  expect(Object.keys(changed).filter(p => manifest()[`/${p}`]?.[0])).toEqual(['ca/p0/index.md', 'ca/p1/index.md', 'ca/p2/index.md', 'ca/p3/index.md'])
  sent.length = 0
  await run('put', d, undefined, 't', { every: 2 })
  expect(sent).toEqual(['/ca/p4/index.md', '/ca/p5/index.md', '/ca/p6/index.md', '/ca/p7/index.md', '/ca/p8/index.md', '/ca/p9/index.md'])
  // Nine of the ten pages go; the delete is refused at the seventh, after writing the manifest at the second, fourth and sixth.
  const fewer = dist({ ...first, ...Object.fromEntries(Object.entries(changed).slice(0, 1)), ...Object.fromEntries([...Array(9).keys()].map(i => [`ca/q${i}/index.md`, `# q${i}`])) })
  await run('put', fewer)
  await expect(run('delete', fewer, (m, p) => m === 'DELETE' && p === '/ca/p7/index.md', 't', { every: 2 })).rejects.toThrow(/400 refused/)
  holds()
  expect(Object.keys(manifest()).filter(a => /^\/ca\/p\d\//.test(a))).toEqual(['/ca/p0/index.md', '/ca/p7/index.md', '/ca/p8/index.md', '/ca/p9/index.md'])
})

test('a put with nothing to send still writes the counts of a smaller build; a run that asks loads one cut by over a fifth', async () => {
  const pages = (n: number) => Object.fromEntries([...Array(n).keys()].map(i => [`ca/p${i}/index.md`, `# ${i}`]))
  await both(dist({ ...first, ...pages(10) }))
  await both(dist({ ...first, ...pages(9) }))
  expect(stored().built).toEqual({ md: 12, pagefind: 4, range: 1 })
  const noSearch = dist(Object.fromEntries(Object.entries({ ...first, ...pages(9) }).filter(([p]) => !p.startsWith('pagefind/'))))
  await expect(run('put', noSearch)).rejects.toThrow(/no load/)
  await run('put', noSearch, undefined, 't', { shrink: true })
  await run('delete', noSearch)
  holds()
  expect(stored().built).toEqual({ md: 12, range: 1 })
  expect([...store.keys()].some(k => k.includes('/pagefind/'))).toBe(false)
})

test('twelve at a time: the progress writes land one after another, before the last, and a refused one stops the load', async () => {
  const pages = (n: number, tag = '') => Object.fromEntries([...Array(n).keys()].map(i => [`ca/p${i}/index.md`, `# ${i}${tag}`]))
  await both(dist({ ...first, ...pages(40) }))
  // Each progress write is slow and the sends are fast, so without the chain the last write would land first.
  let writes = 0
  const slowWrites = (m: string, p: string) => (m === 'PUT' && p === '/.manifest' && ++writes > 1 ? 30 : 0)
  const d = dist({ ...first, ...pages(40, ', changed') })
  await run('put', d, undefined, 't', { atOnce: 12, every: 5 }, slowWrites)
  expect(writes).toBe(10)
  expect(stored()).toEqual({ files: localManifest(d), built: { md: 43, pagefind: 4, range: 1 } })
  holds()
  // The third write (the second of progress) is refused: the load stops, and what the bucket holds is still named true.
  let n = 0
  const e = dist({ ...first, ...pages(40, ', again') })
  await expect(run('put', e, (m, p) => m === 'PUT' && p === '/.manifest' && ++n === 3, 't', { atOnce: 12, every: 5 }, (m, p) => (m === 'PUT' && p === '/.manifest' ? 10 : 0))).rejects.toThrow(/400 refused/)
  holds()
  await run('put', e, undefined, 't', { atOnce: 12, every: 5 })
  await run('delete', e)
  expect(stored()).toEqual({ files: localManifest(e), built: { md: 43, pagefind: 4, range: 1 } })
  holds()
})

test("the loader's manifest PUT is answered by the route's own code with 228, and a file's with 227, and the load goes through", async () => {
  answers.length = 0
  const d = dist(first)
  await both(d)
  expect([...new Set(answers)].sort()).toEqual(['GET /.manifest 200', 'GET /.manifest 404', `PUT /.manifest ${MANIFEST_STATUS}`, `PUT file ${STORED_STATUS}`])
  expect(MANIFEST_STATUS).toBe(228)
  expect(stored().files).toEqual(localManifest(d))
})

test('out of time: a put sends nothing more, writes what it sent, leaves the entry for the next, and ends without an error; a delete then takes nothing away', async () => {
  const pages = (n: number, tag = '') => Object.fromEntries([...Array(n).keys()].map(i => [`ca/p${i}/index.md`, `# ${i}${tag}`]))
  await both(dist({ ...first, ...pages(10) }))
  // Each file sent moves the clock a second; the time runs out after the fourth.
  let clock = 0
  const tick = (m: string, p: string) => { if (m === 'PUT' && p !== '/.manifest') clock += 1000; return 0 }
  const lines: string[] = []
  const changed: Record<string, string> = { ...first, ...pages(10, ', changed') }
  const { ['ca/p9/index.md']: _p9, ...rest } = changed
  const d = dist({ ...rest, 'pagefind/pagefind-entry.json': '{"v":2}' })
  await run('put', d, undefined, 't', { now: () => clock, until: 4000, log: l => lines.push(l) }, tick)
  expect(lines.at(-1)).toMatch(/^::warning title=Site files::out of time: sent 4 of 10 in \d+ s; the next deploy sends the other 6$/)
  holds()
  expect(Object.entries(manifest()).filter(([a, [h]]) => /^\/ca\/p\d\//.test(a) && h === localManifest(d)[a]?.[0]).map(([a]) => a)).toEqual(['/ca/p0/index.md', '/ca/p1/index.md', '/ca/p2/index.md', '/ca/p3/index.md'])
  expect(store.get(keyOf('/pagefind/pagefind-entry.json'))!.toString()).toBe('{}')
  expect(stored().built).toEqual({ md: 13, pagefind: 4, range: 1 })
  // The put didn't finish, so /ca/p9 (no longer built) stays, and nothing is taken away.
  lines.length = 0
  await run('delete', d, undefined, 't', { log: l => lines.push(l) })
  expect(lines).toEqual(["site files: 1 no longer in the build", "site files: the put has not sent 6 of the build's files yet, so nothing is taken away"])
  expect(store.has(keyOf('/ca/p9/index.md'))).toBe(true)
  // The next deploy sends the rest, the entry last, then takes /ca/p9 away.
  sent.length = 0
  await both(d)
  expect(sent).toEqual(['/ca/p4/index.md', '/ca/p5/index.md', '/ca/p6/index.md', '/ca/p7/index.md', '/ca/p8/index.md', '/pagefind/pagefind-entry.json'])
  expect(stored()).toEqual({ files: localManifest(d), built: { md: 12, pagefind: 4, range: 1 } })
  expect(store.has(keyOf('/ca/p9/index.md'))).toBe(false)
  holds()
})

// 2 Jan (the chief of staff's (sj)(d)): the state the load of 31 Dec 18:58Z left and the next one started from. A first put
// that fails after a few files leaves the manifest naming every file of the build under no sha and no counts, beside a
// bucket holding those few; the next put is cut off by its time; the one after sends the rest.
test('from a manifest naming every file under no sha, a few stored: the put sends them all again, and cut off by time, the next sends only the rest', async () => {
  const pages = Object.fromEntries([...Array(10).keys()].map(i => [`ca/p${i}/index.md`, `# ${i}`]))
  const d = dist({ ...first, ...pages })
  const order = ['/app/range/1.png', '/ca/a/index.md', ...[...Array(10).keys()].map(i => `/ca/p${i}/index.md`), '/ca/x/index.md', '/index.md',
    '/pagefind/filter/vi_f.pf_filter', '/pagefind/fragment/vi_a.pf_fragment', '/pagefind/pagefind.vi_1.pf_meta', '/pagefind/pagefind-entry.json']
  // The first load: its fourth file is refused, after three were stored.
  await expect(run('put', d, (m, p) => m === 'PUT' && p === '/ca/p1/index.md')).rejects.toThrow(/400 refused/)
  expect(Object.keys(manifest()).sort()).toEqual([...order].sort())
  expect(Object.values(manifest()).every(e => e[0] === UNKNOWN[0])).toBe(true)
  expect(stored().built).toBeUndefined()
  expect([...store.keys()].filter(k => k !== MANIFEST_KEY).sort()).toEqual(['/app/range/1.png', '/ca/a/index.md', '/ca/p0/index.md'].map(keyOf))
  holds()
  // The second: every file is sent, the three stored ones too, in the same order, until its time runs out after the eighth.
  let clock = 0
  const tick = (m: string, p: string) => { if (m === 'PUT' && p !== '/.manifest') clock += 1000; return 0 }
  const lines: string[] = []
  sent.length = 0
  await run('put', d, undefined, 't', { now: () => clock, until: 8000, log: l => lines.push(l) }, tick)
  expect(sent).toEqual(order.slice(0, 8))
  expect(lines.at(-1)).toMatch(/^::warning title=Site files::out of time: sent 8 of 18 in \d+ s; the next deploy sends the other 10$/)
  expect(Object.entries(manifest()).filter(([, [h]]) => h).map(([a]) => a).sort()).toEqual(order.slice(0, 8).sort())
  expect(stored().built).toBeUndefined()
  holds()
  lines.length = 0
  await run('delete', d, undefined, 't', { log: l => lines.push(l) })
  expect(lines.at(-1)).toBe("site files: the put has not sent 10 of the build's files yet, so nothing is taken away")
  // The third: only the ten left, the entry last; then the manifest names the build under its shas, with its counts.
  sent.length = 0
  await both(d)
  expect(sent).toEqual(order.slice(8))
  expect(stored()).toEqual({ files: localManifest(d), built: { md: 13, pagefind: 4, range: 1 } })
  holds()
})

test('out of time: a delete takes nothing more away, writes what it took, and ends without an error; the next takes the rest', async () => {
  const pages = (n: number) => Object.fromEntries([...Array(n).keys()].map(i => [`ca/p${i}/index.md`, `# ${i}`]))
  await both(dist({ ...first, ...pages(10) }))
  const d = dist({ ...first, ...pages(8), ...Object.fromEntries([...Array(2).keys()].map(i => [`ca/q${i}/index.md`, `# q${i}`])) })
  await run('put', d)
  let clock = 0
  const lines: string[] = []
  await run('delete', d, undefined, 't', { now: () => clock, until: 1000, log: l => lines.push(l) }, (m) => { if (m === 'DELETE') clock += 1000; return 0 })
  expect(lines.at(-1)).toBe('::warning title=Site files::out of time: took away 1 of 2; the next deploy takes the other 1')
  holds()
  expect(Object.keys(manifest()).filter(a => /^\/ca\/p[89]\//.test(a))).toEqual(['/ca/p9/index.md'])
  await run('delete', d)
  holds()
  expect(stored().files).toEqual(localManifest(d))
  await run('delete', d, undefined, 't', { now: () => 5000, until: 1000 })
  expect(stored().files).toEqual(localManifest(d))
})

test("the put prints the reading's paths: each group's median file by size and its largest, from the deploy's own build", async () => {
  const m: Manifest = { '/a/index.md': ['x', 5], '/b/index.md': ['x', 9], '/c/index.md': ['x', 1], '/d/index.md': ['x', 9], '/pagefind/p.pf_meta': ['x', 3], '/app/range/1.png': ['x', 2], '/app/range/2.png': ['x', 4] }
  expect(readingPaths(m)).toEqual({
    'bucket:md:median': '/a/index.md', 'bucket:md:largest': '/b/index.md',
    'bucket:pagefind:median': '/pagefind/p.pf_meta', 'bucket:pagefind:largest': '/pagefind/p.pf_meta',
    'bucket:range:median': '/app/range/1.png', 'bucket:range:largest': '/app/range/2.png',
  })
  const lines: string[] = []
  const d = dist(first)
  await run('put', d, undefined, 't', { log: l => lines.push(l) })
  const said = lines.find(l => l.startsWith("site files: the reading's paths "))!
  expect(JSON.parse(said.slice("site files: the reading's paths ".length))).toEqual(readingPaths(localManifest(d)))
})

test('the manifest GET is tried four times like every PUT: a 503 and a network error before it answers do not stop the load', async () => {
  const d = dist(first)
  let gets = 0
  let down = 2
  const waits: number[] = []
  const flaky = (async (input: string, init?: RequestInit) => {
    const req = new Request(input, init)
    if (req.method === 'GET' && ++gets <= down) {
      if (gets % 2) return new Response('down', { status: 503 })
      throw new TypeError('fetch failed')
    }
    return siteFilesRoute(req, new URL(req.url), { UPLOADS: bucket as never }, r => r.headers.get('authorization') === 'Bearer t')
  }) as typeof fetch
  const o = { dist: d, base: 'https://aquatome.com', token: 't', atOnce: 1, wait: async (ms: number) => { waits.push(ms) }, log: () => {}, fetch: flaky }
  await load('put', o)
  expect([gets, waits]).toEqual([3, [2000, 4000]])
  expect(manifest()).toEqual(localManifest(d))
  holds()
  gets = 0
  down = 4
  const before = new Map(store)
  await expect(load('put', o)).rejects.toThrow(/the manifest answered TypeError, four times/)
  expect(gets).toBe(4)
  expect(store).toEqual(before)
})

test("an answer to the first GET that isn't the route's own (the version before, a challenge, a page) is tried four times, then nothing is sent", async () => {
  const d = dist(first)
  const kept = join(mkdtempSync(join(tmpdir(), 'site-files-kept-')), 'site-files')
  dists.push(join(kept, '..'))
  const route = (req: Request) => siteFilesRoute(req, new URL(req.url), { UPLOADS: bucket as never }, r => r.headers.get('authorization') === 'Bearer t')
  const not: Array<() => Response> = [
    () => new Response('Not found', { status: 404 }), // the version before the upload: no route there yet
    () => new Response('<html>Just a moment...</html>', { status: 403, headers: { 'content-type': 'text/html' } }), // a challenge
    () => new Response('<!doctype html><title>AquaTome</title>', { status: 200, headers: { 'content-type': 'text/html' } }), // a page
    () => new Response('{"no":"files"}', { status: 200 }),
  ]
  for (const answer of not) {
    const asked: string[] = []
    const o: LoadOptions = { dist: d, base: 'https://aquatome.com', token: 't', atOnce: 1, wait: async () => {}, log: () => {}, report: kept,
      fetch: (async (input: string, init?: RequestInit) => { asked.push(new Request(input, init).method); return answer() }) as typeof fetch }
    await expect(load('put', o)).rejects.toThrow(/four times: not the route yet, nothing sent/)
    expect(asked).toEqual(['GET', 'GET', 'GET', 'GET'])
    expect(readFileSync(`${kept}.put`, 'utf8')).toMatch(/^put: nothing sent; failed: the first failing request answered (404|403|200 without a manifest); tried again: 3 on \1\n$/)
    await expect(load('delete', o)).rejects.toThrow(/nothing sent/)
    expect(asked).toHaveLength(8)
  }
  expect(store.size).toBe(0)
  // Twice not the route, then the route: the load goes on.
  let n = 0
  const o: LoadOptions = { dist: d, base: 'https://aquatome.com', token: 't', atOnce: 1, wait: async () => {}, log: () => {}, report: kept,
    fetch: (async (input: string, init?: RequestInit) => { const req = new Request(input, init); return req.method === 'GET' && n++ < 2 ? not[n - 1]!() : route(req) }) as typeof fetch }
  await load('put', o)
  expect(manifest()).toEqual(localManifest(d))
  expect(readFileSync(`${kept}.put`, 'utf8')).toBe(`put: all sent, ${Object.keys(localManifest(d)).length}; tried again: 1 on 403, 1 on 404\n`)
  await load('delete', o)
  expect(readFileSync(`${kept}.delete`, 'utf8')).toBe('delete: nothing to take away; tried again: none\n')
})

test("the line the load keeps says its counts and a failure's status, never the answer's text, on one line", async () => {
  const d = dist(first)
  const kept = join(mkdtempSync(join(tmpdir(), 'site-files-kept-')), 'site-files')
  dists.push(join(kept, '..'))
  const at = (n: number) => { let i = 0; return (method: string, path: string) => method === 'PUT' && path !== '/.manifest' && ++i > n }
  // The route refuses the third file with a 400 whose text has a line break: the line keeps the count and the status alone.
  await expect(run('put', d, at(2), 't', { report: kept })).rejects.toThrow(/400 refused/)
  const files = Object.keys(localManifest(d)).length
  expect(readFileSync(`${kept}.put`, 'utf8')).toBe(`put: sent 2 of ${files}, left ${files - 2}; failed: the first failing request answered 400; tried again: none\n`)
  // Out of time: the count left.
  let t = 0
  await run('put', d, undefined, 't', { report: kept, until: 2, now: () => t++ })
  expect(readFileSync(`${kept}.put`, 'utf8')).toMatch(/^put: out of time: sent \d+ of \d+, left [1-9]\d*; tried again: none\n$/)
  // A load error of its own says its own words, cut short.
  const noSearch = Object.fromEntries(Object.entries(first).filter(([p]) => !p.startsWith('pagefind/')))
  await both(d)
  await expect(run('put', dist(noSearch), undefined, 't', { report: kept })).rejects.toThrow(/no load/)
  expect(readFileSync(`${kept}.put`, 'utf8')).toMatch(/^put: nothing sent; failed: no load: the build has 0 pagefind files/)
  // A network error's name, when no answer came.
  const o: LoadOptions = { dist: d, base: 'https://aquatome.com', token: 't', atOnce: 1, wait: async () => {}, log: () => {}, report: kept,
    fetch: (async () => { throw new TypeError('fetch failed\nsecond line') }) as typeof fetch }
  await expect(load('put', o)).rejects.toThrow(/four times/)
  expect(readFileSync(`${kept}.put`, 'utf8')).toBe('put: nothing sent; failed: the first failing request answered TypeError; tried again: 3 on TypeError\n')
})

test("a PUT answered 404 (an edge still on the version before the upload, no route there) is tried again as a 5xx is, and the line counts it; a 403 stays final", async () => {
  const kept = join(mkdtempSync(join(tmpdir(), 'site-files-kept-')), 'site-files')
  dists.push(join(kept, '..'))
  const route = (req: Request) => siteFilesRoute(req, new URL(req.url), { UPLOADS: bucket as never }, r => r.headers.get('authorization') === 'Bearer t')
  /** Each PUT of an address answered `status` its first `times` tries, then by the route; every request asked, by method and address. */
  const before = (times: Record<string, number>, status = 404) => {
    const asked: string[] = []
    const o = (d: string): LoadOptions => ({ dist: d, base: 'https://aquatome.com', token: 't', atOnce: 1, wait: async () => {}, log: () => {}, report: kept,
      fetch: (async (input: string, init?: RequestInit) => {
        const req = new Request(input, init)
        const path = new URL(req.url).pathname.replace('/_ab/site-files', '')
        asked.push(`${req.method} ${path}`)
        if (req.method === 'PUT' && (times[path] ?? 0) > 0) { times[path]!--; return new Response('Not found', { status }) }
        return route(req)
      }) as typeof fetch })
    return { asked, o }
  }
  // The first manifest PUT and one file's each meet the version before twice: both go through, every file stored and named.
  const d = dist(first)
  const files = Object.keys(localManifest(d)).length
  const a = before({ '/.manifest': 2, '/ca/a/index.md': 2 })
  await load('put', a.o(d))
  expect(a.asked.filter(r => r === 'PUT /ca/a/index.md')).toHaveLength(3)
  expect(stored()).toEqual({ files: localManifest(d), built: { md: 3, pagefind: 4, range: 1 } })
  holds()
  expect(readFileSync(`${kept}.put`, 'utf8')).toBe(`put: all sent, ${files}; tried again: 4 on 404\n`)
  // A 404 four times (a refused token's own answer is a 404 too): the load stops, the file is not named under its sha.
  const e = dist({ ...first, 'ca/a/index.md': '# a, changed' })
  const b = before({ '/ca/a/index.md': 4 })
  await expect(load('put', b.o(e))).rejects.toThrow(/404 Not found, four times/)
  expect(b.asked.filter(r => r === 'PUT /ca/a/index.md')).toHaveLength(4)
  expect(manifest()['/ca/a/index.md']).toEqual(UNKNOWN)
  holds()
  expect(readFileSync(`${kept}.put`, 'utf8')).toBe('put: sent 0 of 1, left 1; failed: the first failing request answered 404; tried again: 3 on 404\n')
  // A 403 is final: asked once, nothing tried again.
  const f = dist({ ...first, 'ca/a/index.md': '# a, again' })
  const c = before({ '/ca/a/index.md': 1 }, 403)
  await expect(load('put', c.o(f))).rejects.toThrow(/403 Not found$/)
  expect(c.asked.filter(r => r === 'PUT /ca/a/index.md')).toHaveLength(1)
  expect(manifest()['/ca/a/index.md']).toEqual(UNKNOWN)
  expect(readFileSync(`${kept}.put`, 'utf8')).toBe('put: sent 0 of 1, left 1; failed: the first failing request answered 403; tried again: none\n')
})
