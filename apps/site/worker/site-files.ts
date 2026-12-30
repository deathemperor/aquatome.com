// Three groups of build files kept in a bucket, so that the deploy holds fewer than Workers Free's 20,000 files a version
// (the chief of staff's ruling (rm), Wed 30 Dec: no fold; the markdown copies, the search files and the range maps go into
// a bucket the site already has, uploaded through our own Worker, read by the Worker at the same addresses):
//   md        each page's markdown copy, /<page>/index.md (about 12,600)
//   pagefind  Pagefind's files, /pagefind/* (about 13,000), fetched only by the search page
//   range     the app's range maps, /app/range/<id>-<hash>.png (about 2,800)
// They live under one prefix of the private bucket (no public address of its own, so no second address for a page), and
// nothing here reads or writes a key outside it. The upload route takes one file a request, its body streamed into the
// bucket unread, so its CPU stays near the floor under Free's 10 ms; deploy.yml runs the load (scripts/site-files-load.mjs).
// While the deploy still holds its static copies (SITE_FILES_IN_DEPLOY, wrangler.jsonc), a file the bucket doesn't answer
// is served from them; once they've left, a missing file is a 404 and a failed read a 503, never an empty 200.
export const SITE_FILES_PREFIX = 'site-files'
export const SITE_FILES_ROUTE = '/_ab/site-files'
/** The manifest the load keeps beside the files: each file's address, sha256 and size. */
export const MANIFEST_KEY = `${SITE_FILES_PREFIX}/.manifest.json`

export type SiteFileGroup = 'md' | 'pagefind' | 'range'
const GROUPS: [SiteFileGroup, RegExp][] = [
  ['md', /^\/(?:[a-z0-9][a-z0-9-]*\/)*index\.md$/],
  ['pagefind', /^\/pagefind\/(?:[A-Za-z0-9_][A-Za-z0-9_.-]*\/)*[A-Za-z0-9_][A-Za-z0-9_.-]*$/],
  ['range', /^\/app\/range\/[A-Za-z0-9_][A-Za-z0-9_.-]*\.png$/],
]
/** Which group an address is in, or null. Only plain addresses: each segment starts with a letter, a digit or '_', so no '.' or '..' segment, no empty one ('//'), no escape ('%'). */
export function siteFileGroup(path: string): SiteFileGroup | null {
  for (const [g, re] of GROUPS) if (re.test(path)) return g
  return null
}
/** The bucket key of one file of the three groups: always under the prefix, and nothing else is ever made into a key. */
export function keyOf(path: string): string {
  if (!siteFileGroup(path)) throw new Error(`not an address of the three groups: ${path.slice(0, 80)}`)
  return `${SITE_FILES_PREFIX}${path}`
}

const TYPES: Record<string, string> = {
  md: 'text/markdown; charset=utf-8', js: 'text/javascript; charset=utf-8', json: 'application/json', css: 'text/css; charset=utf-8',
  wasm: 'application/wasm', png: 'image/png',
}
/** The content type the static file had (Cloudflare's assets by extension); Pagefind's own index files are bytes. */
export const typeOf = (path: string) => TYPES[path.slice(path.lastIndexOf('.') + 1)] ?? 'application/octet-stream'
/** What Cloudflare's static assets answer today (read 31 Dec on /pagefind/pagefind-entry.json): the same here, so nothing a reader gets changes. */
const CACHE = 'public, max-age=0, must-revalidate'

export type SiteFilesEnv = { UPLOADS?: R2Bucket; ASSETS?: Fetcher; AB_DASH_TOKEN?: string; SITE_FILES_IN_DEPLOY?: string }
/** The deploy still holds the static copies unless wrangler.jsonc says they've gone. */
const staticKept = (env: SiteFilesEnv) => env.SITE_FILES_IN_DEPLOY !== 'no'
const failed = () => new Response('This file could not be read just now. Try again in a minute.', {
  status: 503, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'retry-after': '60' },
})

/**
 * One file of the three groups, as its address answers it. `x-site-file` says where it came from: 'bucket', or 'static'
 * (the deploy's copy, while it has one). The probe (probe.ts) counts only an answer from the bucket.
 */
export async function readSiteFile(path: string, url: URL, env: SiteFilesEnv): Promise<Response> {
  const g = siteFileGroup(path)
  if (!g) return new Response('Not found', { status: 404 })
  let obj: R2ObjectBody | null | undefined
  try { obj = env.UPLOADS ? await env.UPLOADS.get(keyOf(path)) : undefined } catch { obj = undefined }
  if (obj) {
    return new Response(obj.body, { headers: {
      'content-type': typeOf(path), 'cache-control': CACHE, etag: obj.httpEtag, 'x-site-file': 'bucket',
    } })
  }
  if (staticKept(env) && env.ASSETS) {
    const res = await env.ASSETS.fetch(new Request(new URL(path, url))).catch(() => undefined)
    if (res?.ok) { const h = new Headers(res.headers); h.set('x-site-file', 'static'); return new Response(res.body, { status: res.status, headers: h }) }
    if (res && res.status === 404 && obj === null) return new Response('Not found', { status: 404 })
    return failed()
  }
  return obj === null ? new Response('Not found', { status: 404, headers: { 'cache-control': 'public, max-age=60' } }) : failed()
}

/** A sha256 in hex, as the load sends it. */
const SHA256 = /^[0-9a-f]{64}$/
const MAX_BYTES = 25 * 1024 * 1024 // a static file's own cap
/**
 * The load's route, the dashboard token only (anything else: 404, as the rest of /_ab):
 *   PUT    /_ab/site-files/<address>   one file, its body streamed into the bucket; Content-Length and x-sha256 required,
 *                                      and R2 checks the sha256 against the bytes it stored (201)
 *   DELETE /_ab/site-files/<address>   one file gone (204)
 *   GET    /_ab/site-files/.manifest   the manifest the last load left (404 before the first)
 *   PUT    /_ab/site-files/.manifest   the manifest, last, once every file it names is in (201)
 * Any other address: 400, so nothing outside the three groups is ever written, under the prefix or beside it.
 */
export async function siteFilesRoute(req: Request, url: URL, env: SiteFilesEnv, bearerOk: (req: Request) => boolean): Promise<Response> {
  if (!bearerOk(req)) return new Response('Not found', { status: 404 })
  const bucket = env.UPLOADS
  if (!bucket) return new Response('no bucket', { status: 503 })
  const path = url.pathname.slice(SITE_FILES_ROUTE.length)
  const plain = { 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow' }
  if (path === '/.manifest') {
    if (req.method === 'GET') {
      const m = await bucket.get(MANIFEST_KEY)
      return m ? new Response(m.body, { headers: { ...plain, 'content-type': 'application/json' } }) : new Response('no manifest yet', { status: 404, headers: plain })
    }
    if (req.method === 'PUT') {
      const text = await req.text()
      try { if (typeof JSON.parse(text) !== 'object') throw new Error() } catch { return new Response('the manifest is not a JSON object', { status: 400, headers: plain }) }
      await bucket.put(MANIFEST_KEY, text, { httpMetadata: { contentType: 'application/json' } })
      return new Response(null, { status: 201, headers: plain })
    }
    return new Response(null, { status: 405, headers: plain })
  }
  if (!siteFileGroup(path)) return new Response('not one of the three groups', { status: 400, headers: plain })
  if (req.method === 'DELETE') { await bucket.delete(keyOf(path)); return new Response(null, { status: 204, headers: plain }) }
  if (req.method !== 'PUT') return new Response(null, { status: 405, headers: plain })
  const sha256 = req.headers.get('x-sha256') ?? ''
  const length = Number(req.headers.get('content-length'))
  if (!SHA256.test(sha256)) return new Response('x-sha256: the file\'s sha256 in hex', { status: 400, headers: plain })
  if (!Number.isInteger(length) || length < 0 || length > MAX_BYTES || !req.body) return new Response('Content-Length, at most 25 MiB', { status: 400, headers: plain })
  try {
    await bucket.put(keyOf(path), req.body, { sha256, httpMetadata: { contentType: typeOf(path) } })
  } catch {
    return new Response('the bucket refused the file (its sha256, or the bucket)', { status: 502, headers: plain })
  }
  return new Response(null, { status: 201, headers: plain })
}
