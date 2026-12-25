import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { expect, test, vi } from 'vitest'
import { handle, type Env } from '../index'
import { adminRoute, loadContentPage, loadScoreboard, loadToday, type AdminEnv } from '../dashboard'
import { contentPage } from '../admin/content-page'
import { scoreboardPage } from '../admin/scoreboard'
import { todayPage } from '../admin/today'
import { dashboardJson } from '../owner-api'
import { probeRoute, PROBE_STATUS } from '../probe'
import { PACK_BYTES, PACK_DIR, packOf, readPacked, type PackTable } from '../probe-pack'
import { testD1 } from './d1'
import { memoryR2 } from './r2'

const NOW = new Date('2026-12-26T03:00:00Z')
const bytes = (n: number, fill: number) => new Uint8Array(n).fill(fill)
const FILES: [string, Uint8Array][] = [['/app/range/a.png', bytes(5, 1)], ['/app/range/b.png', bytes(9000, 2)], ['/app/range/c.png', bytes(3, 3)]]
const PACK = packOf(FILES)
/** A body in chunks of `size` bytes, as a stream reads it. */
const stream = (b: Uint8Array, size: number) => {
  let at = 0
  return new ReadableStream<Uint8Array>({ pull(c) { if (at >= b.length) c.close(); else { c.enqueue(b.slice(at, at + size)); at += size } } })
}

test('a pack gives back each of its files whole, whatever the chunks, and nothing when it is short or has no such file', async () => {
  for (const size of [1, 7, 4096, PACK.length]) {
    for (const [i, [name, b]] of FILES.entries()) expect(await readPacked(stream(PACK, size), names => names[i]), `${name} in ${size}`).toEqual(b)
  }
  expect(await readPacked(stream(PACK, 64), () => '/app/range/none.png')).toBeUndefined()
  expect(await readPacked(stream(PACK.slice(0, PACK.length - 1), 64), names => names.at(-1))).toBeUndefined()
})

test('a pack stops being read once its file is in', async () => {
  let pulled = 0
  const body = new ReadableStream<Uint8Array>({ pull(c) { pulled++; c.enqueue(PACK.slice((pulled - 1) * 16, pulled * 16)) } })
  expect(await readPacked(body, names => names[0])).toEqual(FILES[0]![1])
  expect(pulled).toBeLessThan(PACK.length / 16)
})

function env(over: Partial<Env> = {}) {
  const seen: string[] = []
  const e = {
    ASSETS: { fetch: async (r: Request) => {
      const path = new URL(r.url).pathname
      seen.push(path)
      return path === `${PACK_DIR}0.5.pack` ? new Response(PACK) : new Response('nf', { status: 404 })
    } },
    AB: { get: async () => null, put: async () => {}, list: async () => ({ keys: [], list_complete: true, cursor: '' }) },
    DB: testD1(), STAGING: '1', AB_DASH_TOKEN: 'tok', ...over,
  } as unknown as Env
  return { e, seen }
}
const get = (path: string, headers: Record<string, string> = {}, method = 'GET') => new Request(`https://x.test${path}`, { method, headers })
const BEARER = { authorization: 'Bearer tok' }

test('the probe answers the dashboard token alone, and its packs nobody', async () => {
  const { e } = env()
  const asks = ['/_ab/probe/floor', '/_ab/probe/fold?pack=0.5&at=last', '/_ab/probe/route?r=app', '/_ab/probe/nothing']
  for (const h of [{}, { authorization: 'Bearer nope' }, { cookie: 'aq_owner=1' }] as Record<string, string>[]) {
    for (const p of asks) expect((await handle(get(p, h), e)).status, `${p} ${JSON.stringify(h)}`).toBe(404)
  }
  for (const p of asks) expect((await handle(get(p, BEARER, 'POST'), e)).status, p).toBe(404)
  // The packs are build files under /_ab/: the Worker answers first, and never with them, the token or not.
  for (const h of [{}, BEARER]) expect((await handle(get(`${PACK_DIR}0.5.pack`, h), e)).status).toBe(404)
})

test('with the token: 226 for a whole run, 400 for a bad ask, 503 when it fails, never 226 but for a whole run', async () => {
  const { e, seen } = env()
  const floor = await handle(get('/_ab/probe/floor', BEARER), e)
  expect([floor.status, floor.headers.get('cache-control'), await floor.text()]).toEqual([PROBE_STATUS, 'no-store', ''])
  for (const [at, i] of [['first', 0], ['middle', 1], ['last', 2]] as const) {
    const r = await handle(get(`/_ab/probe/fold?pack=0.5&at=${at}`, BEARER), e)
    expect([r.status, new Uint8Array(await r.arrayBuffer())], at).toEqual([PROBE_STATUS, FILES[i]![1]])
  }
  expect(seen).toEqual([`${PACK_DIR}0.5.pack`, `${PACK_DIR}0.5.pack`, `${PACK_DIR}0.5.pack`])
  for (const p of ['/_ab/probe/fold?pack=9&at=last', '/_ab/probe/fold?pack=0.5&at=end', '/_ab/probe/fold', '/_ab/probe/route?r=/_ab/noi-dung/', '/_ab/probe/route?r=app:noi-dung', '/_ab/probe/route?r=toString', '/_ab/probe/route', '/_ab/probe/nothing']) {
    expect((await handle(get(p, BEARER), e)).status, p).toBe(400)
  }
  // A pack this build lacks, no ASSETS, a load that throws: 503.
  expect((await handle(get('/_ab/probe/fold?pack=1.5&at=first', BEARER), e)).status).toBe(503)
  expect((await handle(get('/_ab/probe/fold?pack=0.5&at=first', BEARER), env({ ASSETS: undefined }).e)).status).toBe(503)
  const broken = env({ ASSETS: { fetch: async () => { throw new Error('down') } } as unknown as Fetcher }).e
  expect((await handle(get('/_ab/probe/fold?pack=0.5&at=first', BEARER), broken)).status).toBe(503)
})

/** The fixture build's own files under /_ab/ (scripts/content-stats.ts), as ASSETS serves them, so the twins run whole. */
const DIST = new URL('../../dist/', import.meta.url).pathname
const built = { fetch: async (r: Request) => {
  const path = new URL(r.url).pathname
  return path.startsWith('/_ab/') && path.endsWith('.json') && existsSync(`${DIST}${path.slice(1)}`)
    ? new Response(readFileSync(`${DIST}${path.slice(1)}`), { headers: { 'content-type': 'application/json' } })
    : new Response('nf', { status: 404 })
} } as unknown as Fetcher
const WHOLE = { ASSETS: built, AE_API_TOKEN: 't', CF_ACCOUNT_ID: 'a', UPLOADS: memoryR2().bucket, MEDIA: memoryR2().bucket, TURNSTILE_SECRET: 's', TURNSTILE_SITEKEY: 'k', COMMENT_HMAC_KEY: 'h' } as Partial<Env>

test("a twin runs its route's own loads and render, answers their length alone, and 503 when a part failed", async () => {
  // Analytics Engine and GitHub (the scoreboard's checks) answer empty.
  vi.stubGlobal('fetch', async (u: RequestInfo | URL) => Response.json(String(u instanceof Request ? u.url : u).startsWith('https://api.github.com/') ? [] : { data: [], meta: [], rows: 0 }))
  try {
    const a = env(WHOLE).e as unknown as AdminEnv
    const length = (s: string) => String(new TextEncoder().encode(s).length)
    const ask = async (r: string, e = a) => {
      const res = await probeRoute(get(`/_ab/probe/route?r=${r}`, BEARER), new URL(`https://x.test/_ab/probe/route?r=${r}`), e, NOW)
      return [res.status, await res.text()]
    }
    const tz = 'Asia/Ho_Chi_Minh'
    const today = await loadToday(a, new URL('https://x.test/_ab/'), NOW, tz)
    const quality = await adminRoute(get('/_ab/noi-dung/quality.json', BEARER), new URL('https://x.test/_ab/noi-dung/quality.json'), a, NOW)
    expect(quality.status).toBe(200)
    const want = {
      overview: todayPage(today),
      app: JSON.stringify(dashboardJson(today)),
      content: contentPage(await loadContentPage(a, new URL('https://x.test/_ab/noi-dung/'), NOW, tz)),
      scoreboard: scoreboardPage(await loadScoreboard(a, new URL('https://x.test/_ab/thanh-cong/'), NOW), tz),
      quality: await quality.text(),
    }
    for (const [r, text] of Object.entries(want)) expect(await ask(r), r).toEqual([PROBE_STATUS, length(text)])
    // Without Analytics Engine, each of the five has a part that failed: never 226.
    const noAe = env({ ...WHOLE, AE_API_TOKEN: undefined }).e as unknown as AdminEnv
    for (const r of Object.keys(want)) expect((await ask(r, noAe))[0], r).toBe(503)
    expect(await ask('overview', noAe)).toEqual([503, expect.stringMatching(/^failed: .*readers/)])
  } finally {
    vi.unstubAllGlobals()
  }
})

test("the build's three packs: its range maps end to end, in name order, as many as fit each size", () => {
  const dist = DIST
  const maps = readdirSync(`${dist}app/range`).filter(f => f.endsWith('.png')).sort()
  expect(maps.length).toBeGreaterThan(0)
  for (const [name, most] of Object.entries(PACK_BYTES)) {
    const path = `${dist}${PACK_DIR.slice(1)}${name}.pack`
    expect(existsSync(path), path).toBe(true)
    const b = new Uint8Array(readFileSync(path))
    const hl = new DataView(b.buffer, b.byteOffset).getUint32(0)
    const table = JSON.parse(new TextDecoder().decode(b.subarray(4, 4 + hl))) as PackTable
    const names = Object.keys(table)
    expect(names, name).toEqual(maps.slice(0, names.length).map(f => `/app/range/${f}`))
    let size = 0
    for (const [n, [off, len]] of Object.entries(table)) {
      expect(off, n).toBe(size)
      expect(b.subarray(4 + hl + off, 4 + hl + off + len), n).toEqual(new Uint8Array(readFileSync(`${dist}${n.slice(1)}`)))
      size += len
    }
    expect(4 + hl + size, name).toBe(b.length)
    expect(size, name).toBeLessThanOrEqual(most)
    if (names.length < maps.length) expect(size + readFileSync(`${dist}app/range/${maps[names.length]}`).length, name).toBeGreaterThan(most)
  }
})
