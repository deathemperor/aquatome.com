import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { handle, type Env } from '../index'
import { probeRoute, PROBE_STATUS } from '../probe'
import { keyOf, MANIFEST_KEY, MANIFEST_STATUS, readSiteFile, SITE_FILES_PREFIX, siteFileGroup, siteFilesRoute, staticOnly, STORED_STATUS, typeOf } from '../site-files'
import { testD1 } from './d1'

const hex = (b: Uint8Array | string) => createHash('sha256').update(b).digest('hex')
const bytesOf = async (body: ReadableStream | string | ArrayBuffer | Uint8Array | null) =>
  body == null ? new Uint8Array(0) : typeof body === 'string' ? new TextEncoder().encode(body) : body instanceof ReadableStream ? new Uint8Array(await new Response(body).arrayBuffer()) : new Uint8Array(body instanceof Uint8Array ? body : new Uint8Array(body))

/** A bucket in memory that reads a streamed body, checks a sha256 as R2 does, and can be told to fail its reads. */
function bucket() {
  const m = new Map<string, { bytes: Uint8Array; contentType?: string }>()
  let failing = false
  const b = {
    put: async (key: string, body: ReadableStream | string, o: { sha256?: string; httpMetadata?: { contentType?: string } } = {}) => {
      const bytes = await bytesOf(body)
      if (o.sha256 && o.sha256 !== hex(bytes)) throw new Error('put: The SHA-256 checksum you specified did not match what we received.')
      m.set(key, { bytes, contentType: o.httpMetadata?.contentType })
    },
    get: async (key: string, opts: { onlyIf?: Headers } = {}) => {
      if (failing) throw new Error('get: We encountered an internal error. Please try again.')
      const o = m.get(key)
      if (!o) return null
      const httpEtag = `"${hex(o.bytes).slice(0, 32)}"`
      // R2's onlyIf: an If-None-Match that names the object gives it back with no body.
      if (opts.onlyIf?.get('if-none-match') === httpEtag) return { key, size: o.bytes.length, httpEtag }
      return { key, size: o.bytes.length, httpEtag, body: new Blob([o.bytes]).stream() }
    },
    delete: async (key: string) => { m.delete(key) },
  } as unknown as R2Bucket
  return { b, m, fail: (on: boolean) => { failing = on } }
}
/** The deploy's static copies, as Cloudflare's assets answer them: an If-None-Match that names one is a 304. */
const assets = (files: Record<string, string>) => ({
  fetch: async (r: Request) => {
    const p = new URL(r.url).pathname
    if (!(p in files)) return new Response('nf', { status: 404 })
    const etag = `"static-${hex(files[p]!).slice(0, 8)}"`
    if (r.headers.get('if-none-match') === etag) return new Response(null, { status: 304, headers: { etag } })
    return new Response(files[p], { headers: { 'content-type': typeOf(p), etag } })
  },
}) as unknown as Fetcher
const URL0 = new URL('https://x.test/')
const ok = (r: Request) => r.headers.get('authorization') === 'Bearer tok'
const put = (path: string, body: string, headers: Record<string, string> = {}) =>
  new Request(`https://x.test/_ab/site-files${path}`, { method: 'PUT', body, headers: { authorization: 'Bearer tok', 'content-length': String(new TextEncoder().encode(body).length), 'x-sha256': hex(body), ...headers } })

test('only the three groups, by plain addresses', () => {
  for (const [p, g] of [['/index.md', 'md'], ['/ca/ca-betta/index.md', 'md'], ['/id/ikan/cupang/index.md', 'md'], ['/pagefind/pagefind.js', 'pagefind'],
    ['/pagefind/pagefind-entry.json', 'pagefind'], ['/pagefind/fragment/vi_3f2a.pf_fragment', 'pagefind'], ['/pagefind/index/vi_0a.pf_index', 'pagefind'],
    ['/app/range/1234-0a1b2c3d4e.png', 'range']] as const) expect(siteFileGroup(p), p).toBe(g)
  for (const p of ['/ca/../_ab/index.md', '/pagefind/../owner-feedback/x', '//pagefind/x', '/pagefind/%2e%2e/x', '/pagefind/', '/pagefind/.hidden',
    '/ca/x/index.html', '/ca/X/index.md', '/app/range/x.json', '/app/range/a/b.png', '/site-files/x', '/owner-feedback/a.json', '/.manifest', ''])
    expect(siteFileGroup(p), p).toBeNull()
})

test('the load writes one file of the three groups a request, under its own prefix alone, with R2 checking its sha256', async () => {
  const { b, m } = bucket()
  const env = { UPLOADS: b }
  const route = (r: Request) => siteFilesRoute(r, new URL(r.url), env, ok)
  expect((await route(put('/pagefind/fragment/vi_1.pf_fragment', 'x', { authorization: 'Bearer no' }))).status).toBe(404)
  expect((await route(put('/owner-feedback/a.json', '{}'))).status).toBe(400)
  expect((await route(put('/ca/x/index.html', 'x'))).status).toBe(400)
  expect((await route(put('/_ab/../owner-feedback/a.json', '{}'))).status).toBe(400) // the address resolves its dots first
  expect((await route(put('/pagefind/fragment/vi_1.pf_fragment', 'x', { 'x-sha256': 'nope' }))).status).toBe(400)
  expect((await route(put('/pagefind/fragment/vi_1.pf_fragment', 'x', { 'x-sha256': hex('y') }))).status).toBe(502)
  expect(m.size).toBe(0)
  expect((await route(put('/ca/ca-betta/index.md', '# Betta'))).status).toBe(STORED_STATUS)
  expect((await route(put('/app/range/1-ab.png', 'png'))).status).toBe(STORED_STATUS)
  expect([...m.keys()]).toEqual([keyOf('/ca/ca-betta/index.md'), keyOf('/app/range/1-ab.png')])
  expect([...m.keys()].every(k => k.startsWith(`${SITE_FILES_PREFIX}/`))).toBe(true)
  expect(m.get(keyOf('/ca/ca-betta/index.md'))!.contentType).toBe('text/markdown; charset=utf-8')
  const del = new Request('https://x.test/_ab/site-files/app/range/1-ab.png', { method: 'DELETE', headers: { authorization: 'Bearer tok' } })
  expect((await route(del)).status).toBe(204)
  expect(m.has(keyOf('/app/range/1-ab.png'))).toBe(false)
  expect((await route(new Request('https://x.test/_ab/site-files/ca/ca-betta/index.md', { headers: { authorization: 'Bearer tok' } }))).status).toBe(405)
})

test('the manifest: none before the first load, then the bytes the load put last, streamed and checked like any file', async () => {
  const { b, m } = bucket()
  const route = (r: Request) => siteFilesRoute(r, new URL(r.url), { UPLOADS: b }, ok)
  const at = 'https://x.test/_ab/site-files/.manifest'
  const auth = { authorization: 'Bearer tok' }
  const body = '{"/index.md":["ab",3]}'
  const len = { 'content-length': String(body.length) }
  expect((await route(new Request(at, { headers: auth }))).status).toBe(404)
  expect((await route(new Request(at, { method: 'PUT', body, headers: { ...auth, ...len } }))).status).toBe(400) // no sha256
  expect((await route(new Request(at, { method: 'PUT', body, headers: { ...auth, ...len, 'x-sha256': hex('other') } }))).status).toBe(502)
  expect((await route(new Request(at, { method: 'DELETE', headers: auth }))).status).toBe(405)
  expect(m.size).toBe(0)
  expect((await route(new Request(at, { method: 'PUT', body, headers: { ...auth, ...len, 'x-sha256': hex(body) } }))).status).toBe(MANIFEST_STATUS)
  expect([...m.keys()]).toEqual([MANIFEST_KEY])
  const got = await route(new Request(at, { headers: auth }))
  expect(got.status).toBe(200)
  expect(await got.json()).toEqual({ '/index.md': ['ab', 3] })
  expect((await route(new Request(at))).status).toBe(404) // no token
})

test('an empty file is stored, with or without a body', async () => {
  const { b, m } = bucket()
  const route = (r: Request) => siteFilesRoute(r, new URL(r.url), { UPLOADS: b }, ok)
  const headers = { authorization: 'Bearer tok', 'content-length': '0', 'x-sha256': hex('') }
  expect((await route(new Request('https://x.test/_ab/site-files/ca/e/index.md', { method: 'PUT', headers }))).status).toBe(STORED_STATUS)
  expect((await route(new Request('https://x.test/_ab/site-files/ca/f/index.md', { method: 'PUT', headers, body: '' }))).status).toBe(STORED_STATUS)
  expect(m.get(keyOf('/ca/e/index.md'))!.bytes).toHaveLength(0)
  expect(m.get(keyOf('/ca/f/index.md'))!.bytes).toHaveLength(0)
})

test('a put without its length, or over 25 MiB, is refused; a bucket that fails is a 502, never a thrown error', async () => {
  const { b, m } = bucket()
  const route = (r: Request) => siteFilesRoute(r, new URL(r.url), { UPLOADS: b }, ok)
  const noLength = new Request('https://x.test/_ab/site-files/pagefind/fragment/vi_1.pf_fragment', { method: 'PUT', body: 'js', headers: { authorization: 'Bearer tok', 'x-sha256': hex('js') } })
  noLength.headers.delete('content-length')
  expect((await route(noLength)).status).toBe(400)
  expect((await route(put('/pagefind/fragment/vi_1.pf_fragment', 'js', { 'content-length': String(26 * 1024 * 1024) }))).status).toBe(400)
  expect((await route(put('/pagefind/fragment/vi_1.pf_fragment', 'js', { 'content-length': '-1' }))).status).toBe(400)
  expect(m.size).toBe(0)
  const broken = { ...b, get: async () => { throw new Error('down') }, delete: async () => { throw new Error('down') }, put: async () => { throw new Error('down') } } as unknown as R2Bucket
  const down = (r: Request) => siteFilesRoute(r, new URL(r.url), { UPLOADS: broken }, ok)
  expect((await down(new Request('https://x.test/_ab/site-files/.manifest', { headers: { authorization: 'Bearer tok' } }))).status).toBe(502)
  expect((await down(new Request('https://x.test/_ab/site-files/app/range/1-ab.png', { method: 'DELETE', headers: { authorization: 'Bearer tok' } }))).status).toBe(502)
  expect((await down(put('/app/range/1-ab.png', 'png'))).status).toBe(502)
})

test('a file the bucket holds is answered from it, as the static file was', async () => {
  const { b } = bucket()
  await b.put(keyOf('/pagefind/index/vi_1.pf_index'), '{"v":1}')
  const res = await readSiteFile('/pagefind/index/vi_1.pf_index', URL0, { UPLOADS: b, ASSETS: assets({}) })
  expect(res.status).toBe(200)
  expect(await res.text()).toBe('{"v":1}')
  expect(res.headers.get('content-type')).toBe('application/octet-stream')
  expect(res.headers.get('cache-control')).toBe('public, max-age=0, must-revalidate')
  expect(res.headers.get('x-site-file')).toBe('bucket')
  expect(res.headers.get('etag')).toMatch(/^"[0-9a-f]{32}"$/)
})

test('while the deploy holds its copies, a file the bucket misses or fails is the static copy', async () => {
  const { b, fail } = bucket()
  const env = { UPLOADS: b, ASSETS: assets({ '/app/range/1-ab.png': 'static png' }) }
  const miss = await readSiteFile('/app/range/1-ab.png', URL0, env)
  expect([miss.status, await miss.text(), miss.headers.get('x-site-file')]).toEqual([200, 'static png', 'static'])
  fail(true)
  const err = await readSiteFile('/app/range/1-ab.png', URL0, env)
  expect([err.status, await err.text(), err.headers.get('x-site-file')]).toEqual([200, 'static png', 'static'])
  // In neither: missing is a 404; a failed read with no copy to give is a 503.
  fail(false)
  expect((await readSiteFile('/app/range/2-cd.png', URL0, env)).status).toBe(404)
  fail(true)
  expect((await readSiteFile('/app/range/2-cd.png', URL0, env)).status).toBe(503)
})

// 2 Jan (the chief of staff's (sj)(a)): a load that stopped or failed leaves the bucket a build behind for the files it
// didn't send, with a green run. While the deploy holds its copies, a visitor gets the deploy's own, never the bucket's.
test('while the deploy holds its copies, a stale bucket copy beside a fresh static one is never what a visitor gets', async () => {
  const { b } = bucket()
  const fresh = { '/ca/betta/index.md': '# Betta, this build', '/pagefind/index/vi_1.pf_index': '{"v":"this build"}', '/app/range/1-ab.png': 'png, this build' }
  for (const p of Object.keys(fresh)) await b.put(keyOf(p), `stale: ${p}`)
  const env = probeEnv(b, fresh)
  for (const [p, body] of Object.entries(fresh)) {
    const res = await handle(new Request(`https://x.test${p}`), env)
    expect([p, res.status, await res.text(), res.headers.get('x-site-file')]).toEqual([p, 200, body, 'static'])
  }
  const md = await handle(new Request('https://x.test/ca/betta/', { headers: { accept: 'text/markdown' } }), env)
  expect([md.status, await md.text()]).toEqual([200, '# Betta, this build'])
  // A tag the bucket's stale copy had is no 304 while the static copy answers: the reader gets this build's bytes.
  const staleTag = (await b.get(keyOf('/pagefind/index/vi_1.pf_index')) as R2Object).httpEtag
  const revalidated = await handle(new Request('https://x.test/pagefind/index/vi_1.pf_index', { headers: { 'if-none-match': staleTag } }), env)
  expect([revalidated.status, await revalidated.text()]).toEqual([200, '{"v":"this build"}'])
  // A static copy that fails is a 503, never the bucket's copy in its place.
  const broken = { ...env, ASSETS: { fetch: async () => new Response('err', { status: 500 }) } } as unknown as Env
  expect((await handle(new Request('https://x.test/app/range/1-ab.png'), broken)).status).toBe(503)
  // Once the copies have gone, the bucket is what answers.
  const gone = { ...env, SITE_FILES_IN_DEPLOY: 'no' } as Env
  expect(await (await handle(new Request('https://x.test/app/range/1-ab.png'), gone)).text()).toBe('stale: /app/range/1-ab.png')
})

// 2 Jan (the chief of staff's (sj)(e)): the files of /pagefind/ a browser runs or compiles, as the build of 2 Jan emitted them
// (Pagefind 1.6.0, the fixture build), and a name a later Pagefind could add. The write route's bearer is the dashboard's token:
// none of them is ever stored, so none can be served from the bucket.
// The entry and the metadata go with them: their names choose which module pagefind.js compiles and which files it reads.
const RUNS = ['/pagefind/pagefind.js', '/pagefind/pagefind-worker.js', '/pagefind/pagefind-ui.js', '/pagefind/pagefind-modular-ui.js',
  '/pagefind/pagefind-component-ui.js', '/pagefind/pagefind-highlight.js', '/pagefind/pagefind-ui.css', '/pagefind/pagefind-modular-ui.css',
  '/pagefind/pagefind-component-ui.css', '/pagefind/wasm.unknown.pagefind', '/pagefind/wasm.id.pagefind', '/pagefind/pagefind-next.mjs',
  '/pagefind/pagefind-entry.json', '/pagefind/pagefind.vi_638d3cd7d2.pf_meta']
const DATA = ['/pagefind/fragment/vi_1a.pf_fragment', '/pagefind/index/vi_2b.pf_index', '/pagefind/filter/vi_3c.pf_filter', '/ca/betta/index.md', '/app/range/1-ab.png']

test('a file a browser runs is answered by the deploy\'s static copy alone, even after the copies have gone; never by the bucket', async () => {
  const { b } = bucket()
  for (const p of RUNS) await b.put(keyOf(p), `bucket: ${p}`)
  const env = { ...probeEnv(b, Object.fromEntries(RUNS.map(p => [p, `static: ${p}`]))), SITE_FILES_IN_DEPLOY: 'no' } as Env
  for (const p of RUNS) {
    const res = await handle(new Request(`https://x.test${p}`), env)
    expect([p, res.status, await res.text(), res.headers.get('x-site-file')]).toEqual([p, 200, `static: ${p}`, 'static'])
  }
  // No static copy: a 404, not the bucket's; a static copy that fails: a 503.
  const none = { ...env, ASSETS: assets({}) } as Env
  expect((await handle(new Request('https://x.test/pagefind/pagefind.js'), none)).status).toBe(404)
  const broken = { ...env, ASSETS: { fetch: async () => new Response('err', { status: 500 }) } } as unknown as Env
  expect((await handle(new Request('https://x.test/pagefind/wasm.unknown.pagefind'), broken)).status).toBe(503)
  // The search's data files are read from the bucket once the copies have gone, as before.
  await b.put(keyOf('/pagefind/index/vi_1.pf_index'), '{"v":"bucket"}')
  expect(await (await handle(new Request('https://x.test/pagefind/index/vi_1.pf_index'), none)).text()).toBe('{"v":"bucket"}')
})

test('the route stores no file a browser runs, and can still take a stored one away; the data files go in', async () => {
  const { b, m } = bucket()
  const route = (r: Request) => siteFilesRoute(r, new URL(r.url), { UPLOADS: b }, ok)
  for (const p of RUNS) {
    const res = await route(put(p, 'x'))
    expect([p, res.status, await res.text()]).toEqual([p, 400, 'a file a browser runs stays in the deploy'])
  }
  expect(m.size).toBe(0)
  for (const p of DATA) expect([p, (await route(put(p, 'x'))).status]).toEqual([p, STORED_STATUS])
  await b.put(keyOf('/pagefind/pagefind.js'), 'stored before')
  const del = new Request('https://x.test/_ab/site-files/pagefind/pagefind.js', { method: 'DELETE', headers: { authorization: 'Bearer tok' } })
  expect((await route(del)).status).toBe(204)
  expect(m.has(keyOf('/pagefind/pagefind.js'))).toBe(false)
  expect(RUNS.filter(p => !staticOnly(p))).toEqual([])
  expect(DATA.filter(staticOnly)).toEqual([])
})

test('once the copies have gone, a missing file is a 404 and a failed read a 503 with a body, never an empty 200', async () => {
  const { b, fail } = bucket()
  const env = { UPLOADS: b, ASSETS: assets({ '/ca/x/index.md': 'stale' }), SITE_FILES_IN_DEPLOY: 'no' }
  const missing = await readSiteFile('/ca/x/index.md', URL0, env)
  expect(missing.status).toBe(404)
  fail(true)
  const failed = await readSiteFile('/ca/x/index.md', URL0, env)
  expect(failed.status).toBe(503)
  expect(failed.headers.get('retry-after')).toBe('60')
  expect(failed.headers.get('cache-control')).toBe('no-store')
  expect((await failed.text()).length).toBeGreaterThan(0)
  expect((await readSiteFile('/ca/x/index.md', URL0, { ...env, UPLOADS: undefined })).status).toBe(503)
  expect((await readSiteFile('/_ab/secret', URL0, env)).status).toBe(404)
})

function probeEnv(b: R2Bucket, files: Record<string, string> = {}) {
  return { UPLOADS: b, ASSETS: assets(files), AB: { get: async () => null }, DB: testD1(), AB_DASH_TOKEN: 'tok' } as unknown as Env
}
const probe = (q: string, auth = 'Bearer tok') => new Request(`https://x.test/_ab/probe/bucket?${q}`, { headers: { authorization: auth } })

test('the probe reads one file from the bucket alone and answers 226; a file only the static copies hold is no reading', async () => {
  const { b } = bucket()
  await b.put(keyOf('/pagefind/fragment/vi_1.pf_fragment'), 'frag')
  const env = probeEnv(b, { '/pagefind/fragment/vi_2.pf_fragment': 'static only' })
  const hit = await probeRoute(probe('path=/pagefind/fragment/vi_1.pf_fragment'), new URL(probe('path=/pagefind/fragment/vi_1.pf_fragment').url), env)
  expect([hit.status, await hit.text()]).toEqual([PROBE_STATUS, 'frag'])
  const stat = probe('path=/pagefind/fragment/vi_2.pf_fragment')
  expect((await probeRoute(stat, new URL(stat.url), env)).status).toBe(503)
  const bad = probe('path=/owner-feedback/a.json')
  expect((await probeRoute(bad, new URL(bad.url), env)).status).toBe(400)
  const anon = probe('path=/pagefind/fragment/vi_1.pf_fragment', 'Bearer no')
  expect((await probeRoute(anon, new URL(anon.url), env)).status).toBe(404)
})

test('the Worker routes the load to the bucket with the token, and is a 404 without it', async () => {
  const { b, m } = bucket()
  const env = probeEnv(b)
  expect((await handle(put('/pagefind/fragment/vi_1.pf_fragment', 'js', { authorization: '' }), env)).status).toBe(404)
  expect(m.size).toBe(0)
  expect((await handle(put('/pagefind/fragment/vi_1.pf_fragment', 'js'), env)).status).toBe(STORED_STATUS)
  expect(new TextDecoder().decode(m.get(keyOf('/pagefind/fragment/vi_1.pf_fragment'))!.bytes)).toBe('js')
})

// The private bucket's other keys (every prefix the Worker writes there, read from the code 31 Dec): the owner's reports
// and their images, the chat's conversations, turns, transcripts, reports and imports, the handbook's clashes, reader
// photos waiting, kept fish-ID photos and runs, the app's diagnostics, the owner's asks.
const OTHERS = ['owner-feedback/r1.json', 'owner-feedback-images/r1', 'chat-conv/acc/c1.json', 'chat-turn/acc/k.json', 'chat-run/acc/c1/1.json',
  'chat-report/acc/c1.json', 'chat-import/acc/done', 'handbook-clash/ab.json', 'pending/p1', 'fish-id/acc/f1', 'fish-id-runs/2026-12-30/r.json',
  'diagnostics/d1.json', 'owner-asks/list.json']
/** Each of those keys as an address could be written to reach it: plain, with dot segments, encoded slashes and dots, doubled slashes. */
const reaching = (k: string) => [`/${k}`, `/pagefind/../${k}`, `/pagefind/%2e%2e/${k}`, `/pagefind/..%2F${k.replaceAll('/', '%2F')}`,
  `/%2F${k}`, `//${k}`, `/pagefind//../../${k}`, `/pagefind/%252e%252e/${k}`, `/ca/x/..%5C..%5C${k}`, `/app/range/../../${k}`]

/** A bucket that records every key it is asked for, of any kind. */
function spy() {
  const keys: string[] = []
  const b = {
    get: async (k: string) => { keys.push(k); return null },
    put: async (k: string) => { keys.push(k) },
    delete: async (k: string | string[]) => { keys.push(...[k].flat()) },
    head: async (k: string) => { keys.push(k); return null },
    list: async (o: { prefix?: string }) => { keys.push(`list:${o?.prefix ?? ''}`); return { objects: [], truncated: false } },
  } as unknown as R2Bucket
  return { b, keys }
}

test("no address reaches a key of the bucket's other prefixes, by upload, delete, read or probe, in any encoding", async () => {
  const { b, keys } = spy()
  const env = probeEnv(b)
  for (const k of OTHERS) {
    for (const a of reaching(k)) {
      for (const method of ['PUT', 'DELETE']) {
        const r = new Request(`https://x.test/_ab/site-files${a}`, { method, body: method === 'PUT' ? '{}' : undefined,
          headers: { authorization: 'Bearer tok', 'content-length': '2', 'x-sha256': hex('{}') } })
        expect([400, 404, 405], `${method} ${a}`).toContain((await handle(r, env)).status)
      }
      expect((await readSiteFile(a, URL0, { UPLOADS: b, ASSETS: assets({}) })).status, `read ${a}`).toBe(404)
      expect((await readSiteFile(a, URL0, { UPLOADS: b, ASSETS: assets({}), SITE_FILES_IN_DEPLOY: 'no' })).status, `read ${a}`).toBe(404)
      const p = probe(`path=${encodeURIComponent(a)}`)
      expect((await probeRoute(p, new URL(p.url), env)).status, `probe ${a}`).toBe(400)
      expect(() => keyOf(a), a).toThrow()
    }
  }
  expect(keys).toEqual([])
})

test('every key the route, the read and the probe ask the bucket for is under the prefix', async () => {
  const { b, keys } = spy()
  const env = probeEnv(b)
  await handle(put('/ca/ca-betta/index.md', '# Betta'), env)
  await handle(new Request('https://x.test/_ab/site-files/pagefind/fragment/vi_1.pf_fragment', { method: 'DELETE', headers: { authorization: 'Bearer tok' } }), env)
  await handle(new Request('https://x.test/_ab/site-files/.manifest', { headers: { authorization: 'Bearer tok' } }), env)
  await readSiteFile('/app/range/1-ab.png', URL0, { UPLOADS: b, ASSETS: assets({}) })
  const p = probe('path=/pagefind/index/vi_1.pf_index')
  await probeRoute(p, new URL(p.url), env)
  expect(keys.length).toBe(5)
  for (const k of keys) expect(k.startsWith(`${SITE_FILES_PREFIX}/`), k).toBe(true)
})

test("a stored file's status and the manifest's are ones no other route of the Worker answers, and not the probe's", () => {
  expect(STORED_STATUS).toBe(227)
  expect(MANIFEST_STATUS).toBe(228)
  expect(new Set([STORED_STATUS, MANIFEST_STATUS, PROBE_STATUS]).size).toBe(3)
  const root = new URL('..', import.meta.url).pathname
  const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap(e =>
    e.isDirectory() ? (e.name === 'test' || e.name === 'node_modules' ? [] : files(join(dir, e.name))) : e.name.endsWith('.ts') ? [join(dir, e.name)] : [])
  const using = (re: RegExp) => files(root).filter(f => re.test(readFileSync(f, 'utf8'))).map(f => f.slice(root.length))
  expect(using(/\b227\b|STORED_STATUS/)).toEqual(['site-files.ts'])
  expect(using(/\b228\b|MANIFEST_STATUS/)).toEqual(['site-files.ts'])
})

test('the addresses answer through the Worker: the files, a 304, the markdown answer, and after the copies have gone', async () => {
  const { b } = bucket()
  await b.put(keyOf('/pagefind/index/vi_1.pf_index'), '{"v":2}')
  await b.put(keyOf('/ca/betta/index.md'), '# Betta from the bucket')
  const env = { ...probeEnv(b, { '/app/range/1-ab.png': 'static png', '/pagefind/fragment/vi_1.pf_fragment': 'frag' }) } as Env
  const get = (path: string, headers: Record<string, string> = {}, e: Env = env) => handle(new Request(`https://x.test${path}`, { headers }), e)
  const entry = await get('/pagefind/index/vi_1.pf_index')
  expect([entry.status, await entry.text(), entry.headers.get('x-site-file')]).toEqual([200, '{"v":2}', 'bucket'])
  const again = await get('/pagefind/index/vi_1.pf_index', { 'if-none-match': entry.headers.get('etag')! })
  expect([again.status, again.headers.get('etag')]).toEqual([304, entry.headers.get('etag')])
  // The static copy's own tag is a 304 from the static copy.
  const frag = await get('/pagefind/fragment/vi_1.pf_fragment')
  const fragAgain = await get('/pagefind/fragment/vi_1.pf_fragment', { 'if-none-match': frag.headers.get('etag')! })
  expect([fragAgain.status, fragAgain.headers.get('etag'), fragAgain.headers.get('x-site-file')]).toEqual([304, frag.headers.get('etag'), 'static'])
  const map = await get('/app/range/1-ab.png')
  expect([map.status, await map.text(), map.headers.get('x-site-file')]).toEqual([200, 'static png', 'static'])
  const md = await get('/ca/betta/', { accept: 'text/markdown' })
  expect([md.status, await md.text(), md.headers.get('content-type')]).toEqual([200, '# Betta from the bucket', 'text/markdown; charset=utf-8'])
  const direct = await get('/ca/betta/index.md')
  expect([direct.status, await direct.text()]).toEqual([200, '# Betta from the bucket'])
  const gone = { ...env, SITE_FILES_IN_DEPLOY: 'no' } as Env
  expect((await handle(new Request('https://x.test/app/range/1-ab.png'), gone)).status).toBe(404)
})
