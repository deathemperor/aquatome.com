// Three groups of build files kept in a bucket, so that the deploy holds fewer than Workers Free's 20,000 files a version
// (the chief of staff's ruling (rm), Wed 30 Dec: no fold; the markdown copies, the search files and the range maps go into
// a bucket the site already has, uploaded through our own Worker, read by the Worker at the same addresses):
//   md        each page's markdown copy, /<page>/index.md (about 12,600)
//   pagefind  Pagefind's files, /pagefind/* (about 13,000), fetched only by the search page
//   range     the app's range maps, /app/range/<id>-<hash>.png (about 2,800)
// They live under one prefix of the private bucket (no public address of its own, so no second address for a page), and
// nothing here reads or writes a key outside it. The upload route takes one file a request, its body streamed into the
// bucket unread, so its CPU stays near the floor under Free's 10 ms; deploy.yml runs the load (scripts/site-files-load.ts).
// While the deploy still holds its static copies (SITE_FILES_IN_DEPLOY, wrangler.jsonc), they answer first and the bucket
// only a file they don't have, so a load that stopped or failed leaves no visitor a stale copy; once they've left, a
// missing file is a 404 and a failed read a 503, never an empty 200.
export const SITE_FILES_PREFIX = 'site-files'
export const SITE_FILES_ROUTE = '/_ab/site-files'
/**
 * A stored file's answer: a status no other route of the Worker answers (a test holds it), so Cloudflare's invocations by
 * status show the load's own requests apart, their CPU read over the first load's window (the chief of staff's (rq)(3)).
 */
export const STORED_STATUS = 227
/** The manifest stored: a status of its own too, so the CPU reading can list the manifest's writes apart. */
export const MANIFEST_STATUS = 228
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
/**
 * Pagefind's files the bucket may hold: the fragments, indexes and filters, gzip bytes its WebAssembly reads, found by the
 * names the entry and metadata files give (pagefind.js builds each address from them). Every other file of /pagefind/ stays
 * in the deploy's static copy alone: what a browser runs or compiles (in the build of 2 Jan: pagefind.js, pagefind-worker.js,
 * the three UI scripts, pagefind-highlight.js, their three style sheets, and the WebAssembly modules wasm.<language>.pagefind,
 * which don't end in .wasm), the entry and the metadata, whose names choose which module is compiled and which files are read,
 * and any file a later Pagefind adds, until it is named here. The markdown copies and the range maps are read, not run. A
 * fragment's excerpt, address and picture still reach the search page (pages/tim-kiem/index.astro), which today sets the
 * excerpt as markup: the copies leave only once the search page takes a result's fields as data (the chief of staff's ruling
 * of 2 Jan). (The chief of staff's (sj)(e): the write route's bearer is the dashboard's token.)
 */
const PAGEFIND_DATA = /^\/pagefind\/(?:fragment\/[^/]+\.pf_fragment|index\/[^/]+\.pf_index|filter\/[^/]+\.pf_filter)$/
/** A file of the three groups that only the deploy's static copy ever answers: the load doesn't send it, the route doesn't store it. */
export const staticOnly = (path: string) => siteFileGroup(path) === 'pagefind' && !PAGEFIND_DATA.test(path)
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
const missing = () => new Response('Not found', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'public, max-age=60' } })
const failed = () => new Response('This file could not be read just now. Try again in a minute.', {
  status: 503, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'retry-after': '60' },
})

/**
 * One file of the three groups, as its address answers it. `x-site-file` says where it came from: 'static' (the deploy's
 * copy, first while it has one) or 'bucket'. The probe (probe.ts) counts only an answer from the bucket. Given the reader's
 * request, an If-None-Match that names the copy answering is a 304 (R2 sends no body then).
 */
export async function readSiteFile(path: string, url: URL, env: SiteFilesEnv, req?: Request): Promise<Response> {
  const g = siteFileGroup(path)
  if (!g) return new Response('Not found', { status: 404 })
  const asked = req?.headers.get('if-none-match')
  // The deploy's own copy first: a bucket copy can be a load behind. Only a file it doesn't have reads the bucket, and a file a
  // browser runs never does, whatever SITE_FILES_IN_DEPLOY says.
  const only = staticOnly(path)
  if ((only || staticKept(env)) && env.ASSETS) {
    const res = await env.ASSETS.fetch(new Request(new URL(path, url), asked ? { headers: { 'if-none-match': asked } } : {})).catch(() => undefined)
    if (res && (res.ok || res.status === 304)) { const h = new Headers(res.headers); h.set('x-site-file', 'static'); return new Response(res.body, { status: res.status, headers: h }) }
    if (res?.status !== 404) return failed()
    if (only) return missing()
  }
  if (only) return failed()
  let obj: R2ObjectBody | R2Object | null | undefined
  try { obj = env.UPLOADS ? await env.UPLOADS.get(keyOf(path), asked ? { onlyIf: new Headers({ 'if-none-match': asked }) } : {}) : undefined } catch { obj = undefined }
  if (obj && !('body' in obj)) return new Response(null, { status: 304, headers: { etag: obj.httpEtag, 'cache-control': CACHE, 'x-site-file': 'bucket' } })
  if (obj) {
    return new Response(obj.body, { headers: {
      'content-type': typeOf(path), 'cache-control': CACHE, etag: obj.httpEtag, 'x-site-file': 'bucket',
    } })
  }
  return obj === null ? missing() : failed()
}

/** A sha256 in hex, as the load sends it. */
const SHA256 = /^[0-9a-f]{64}$/
const MAX_BYTES = 25 * 1024 * 1024 // a static file's own cap
/**
 * The load's route, the dashboard token only (anything else: 404, as the rest of /_ab):
 *   PUT    /_ab/site-files/<address>   one file (227, STORED_STATUS)
 *   PUT    /_ab/site-files/.manifest   the manifest: the files the bucket may hold and the last whole load's counts (228, MANIFEST_STATUS)
 *   DELETE /_ab/site-files/<address>   one file gone (204)
 *   GET    /_ab/site-files/.manifest   the manifest the last load left (404 before the first)
 * A PUT needs Content-Length (at most 25 MiB) and x-sha256, and its body is streamed into the bucket unread, the
 * manifest's too, so no request parses anything: R2 checks the sha256 against the bytes it stored. Any other address:
 * 400, so nothing outside the three groups is ever written, under the prefix or beside it. A bucket that fails: 502.
 */
export async function siteFilesRoute(req: Request, url: URL, env: SiteFilesEnv, bearerOk: (req: Request) => boolean): Promise<Response> {
  if (!bearerOk(req)) return new Response('Not found', { status: 404 })
  const bucket = env.UPLOADS
  if (!bucket) return new Response('no bucket', { status: 503 })
  const path = url.pathname.slice(SITE_FILES_ROUTE.length)
  const plain = { 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow' }
  const say = (status: number, text: string | null = null) => new Response(text, { status, headers: plain })
  const manifest = path === '/.manifest'
  if (!manifest && !siteFileGroup(path)) return say(400, 'not one of the three groups')
  // A file a browser runs is never stored; a copy stored before this can still be taken away.
  if (req.method === 'PUT' && staticOnly(path)) return say(400, 'a file a browser runs stays in the deploy')
  const key = manifest ? MANIFEST_KEY : keyOf(path)
  try {
    if (req.method === 'GET' && manifest) {
      const m = await bucket.get(key)
      return m ? new Response(m.body, { headers: { ...plain, 'content-type': 'application/json' } }) : say(404, 'no manifest yet')
    }
    if (req.method === 'DELETE' && !manifest) { await bucket.delete(key); return say(204) }
    if (req.method !== 'PUT') return say(405)
    const sha256 = req.headers.get('x-sha256') ?? ''
    const length = req.headers.get('content-length') ?? ''
    if (!SHA256.test(sha256)) return say(400, "x-sha256: the file's sha256 in hex")
    // An empty file is a file: its request may come with no body at all.
    if (!/^\d{1,9}$/.test(length) || Number(length) > MAX_BYTES || (!req.body && length !== '0')) return say(400, 'Content-Length, at most 25 MiB')
    await bucket.put(key, req.body ?? '', { sha256, httpMetadata: { contentType: manifest ? 'application/json' : typeOf(path) } })
    return say(manifest ? MANIFEST_STATUS : STORED_STATUS)
  } catch {
    return say(502, 'the bucket failed or refused the file (its sha256)')
  }
}
