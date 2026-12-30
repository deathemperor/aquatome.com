// The load of the three groups the bucket holds (worker/site-files.ts): the markdown copies, Pagefind's files and the
// range maps of the build in dist/, sent to the Worker's route one file a request. Run by deploy.yml only, never by hand:
//   node scripts/site-files-load.ts put      after wrangler's upload: every new or changed file, then the manifest
//   node scripts/site-files-load.ts delete   after the put: every file the manifest names that the build no longer has
//   --dry-run                                 reads the manifest and prints what it would do; writes nothing
// AB_DASH_TOKEN is the route's bearer. Before a put sends a file or a delete takes one away, the manifest names it under
// no sha (UNKNOWN); each file's address, sha256 and size go in only once every file is in. So a load cut off halfway leaves
// every entry with a sha matching its bucket copy, names every file the bucket may hold, and the next load sends the rest.
// Pagefind's entry file names the set's other files, so it goes last: a search never reads an entry whose files aren't in.
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { siteFileGroup, SITE_FILES_ROUTE, STORED_STATUS } from '../worker/site-files.ts'

export type Manifest = Record<string, [sha256: string, bytes: number]>
/** Read last within a load: the files that name others. */
export const LAST = ['/pagefind/pagefind-entry.json']
/**
 * A manifest entry whose bucket copy isn't known: written for each file before it is sent or deleted, so a load cut off
 * halfway leaves the file named (the next delete can still take it away) under a sha no build has (the next put sends it).
 */
export const UNKNOWN: [string, number] = ['', 0]
/** Sent in this order: the files no other names first, then Pagefind's own unhashed files at the folder's top, the entry last. */
const rank = (a: string) => (LAST.includes(a) ? 2 : /^\/pagefind\/[^/]+$/.test(a) && !a.endsWith('.pf_meta') ? 1 : 0)

/** The build's files of the three groups, by address. */
export function localManifest(dist: string): Manifest {
  const out: Manifest = {}
  const walk = (dir: string) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name)
      if (e.isDirectory()) walk(p)
      else if (e.isFile()) {
        const address = `/${relative(dist, p).split(sep).join('/')}`
        if (!siteFileGroup(address)) continue
        const b = readFileSync(p)
        out[address] = [createHash('sha256').update(b).digest('hex'), b.length]
      }
    }
  }
  walk(dist)
  return out
}

/**
 * What a put sends, in order; the manifest it writes FIRST, naming each file it is about to send as UNKNOWN; and the one it
 * leaves once every file is in: the old one's entries kept for the delete.
 */
export function planPut(local: Manifest, remote: Manifest) {
  const send = Object.keys(local).filter(a => remote[a]?.[0] !== local[a]![0]).sort((a, b) => rank(a) - rank(b) || (a < b ? -1 : 1))
  const pending: Manifest = { ...remote, ...Object.fromEntries(send.map(a => [a, UNKNOWN])) }
  return { send, pending, manifest: { ...remote, ...local } }
}
/**
 * What a delete removes, after a whole put; the manifest it writes first, naming those as UNKNOWN; and the one it leaves:
 * the build's alone. An entry outside the three groups (the route never wrote one) is named in the log and dropped, never
 * sent: the route would refuse it.
 */
export function planDelete(local: Manifest, remote: Manifest) {
  const foreign = Object.keys(remote).filter(a => !siteFileGroup(a)).sort()
  const gone = Object.keys(remote).filter(a => !(a in local) && siteFileGroup(a)).sort()
  return { gone, foreign, pending: { ...local, ...Object.fromEntries(gone.map(a => [a, UNKNOWN])) } as Manifest, manifest: local }
}
/**
 * A delete is refused for a build that holds none of a group whose files would go, or fewer than two thirds as many as
 * would go: a dist/ without Pagefind's files would otherwise take about 13,000 from the bucket. It counts what would go
 * against what the build holds, not the manifest's names: the manifest after a put holds the last build's files and this
 * one's, and Pagefind renames its files whenever their text changes, so a deploy can replace nearly every one of them.
 * Entries already UNKNOWN don't count: an earlier load was taking them away. Returns why, or '' when the delete may go on.
 */
export function deleteRefused(local: Manifest, remote: Manifest, gone: string[]): string {
  const count = (keys: string[]) => {
    const n: Record<string, number> = {}
    for (const a of keys) { const g = siteFileGroup(a); if (g) n[g] = (n[g] ?? 0) + 1 }
    return n
  }
  const going = count(gone.filter(a => remote[a]?.[0] !== UNKNOWN[0]))
  const has = count(Object.keys(local))
  return Object.entries(going).filter(([g, n]) => n > (has[g] ?? 0) * 1.5).map(([g, n]) => `${n} ${g} files would go, the build has ${has[g] ?? 0}`).join('; ')
}
/** How many sends at a time: SITE_FILES_AT_ONCE when it is a whole number from 1 to 32 (an unset variable reads ''), else 12. */
export const atOnce = (v: string | undefined) => (/^\d+$/.test(v ?? '') && Number(v) >= 1 && Number(v) <= 32 ? Number(v) : 12)

const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms))
/** One request, tried four times in all on a network error, a 429 or a 5xx; any other answer stops the load. */
async function call(o: LoadOptions, url: string, init: RequestInit, ok: number[]): Promise<void> {
  for (let i = 0; ; i++) {
    let why = ''
    try {
      const res = await (o.fetch ?? fetch)(url, init)
      if (ok.includes(res.status)) return
      why = `${res.status} ${(await res.text()).slice(0, 120)}`
      if (res.status !== 429 && res.status < 500) throw new Error(`${init.method} ${url}: ${why}`)
    } catch (e) {
      if (String(e).includes(`${init.method} ${url}:`)) throw e
      why = String(e)
    }
    if (i === 3) throw new Error(`${init.method} ${url}: ${why}, four times`)
    await (o.wait ?? sleep)(2000 * 2 ** i)
  }
}
/** Runs `n` at a time (a whole number from 1); the first failure stops what hasn't started, and is thrown once the started ones end. */
export async function inTurns<T>(items: T[], n: number, f: (t: T) => Promise<void>) {
  if (!Number.isInteger(n) || n < 1) throw new Error(`inTurns: ${n} at a time`)
  let at = 0
  let failed: unknown
  const worker = async () => { while (!failed && at < items.length) { const t = items[at++]!; await f(t).catch(e => { failed ??= e }) } }
  await Promise.all(Array.from({ length: n }, worker))
  if (failed) throw failed
}

export type LoadOptions = {
  dist: string
  base: string
  token: string
  dry?: boolean
  atOnce?: number
  fetch?: typeof fetch
  wait?: (ms: number) => Promise<void>
  log?: (line: string) => void
}
/** One put or delete of the build in `dist` against the route at `base`. */
export async function load(mode: 'put' | 'delete', o: LoadOptions) {
  const log = o.log ?? console.log
  const auth = { authorization: `Bearer ${o.token}` }
  const route = `${o.base}${SITE_FILES_ROUTE}`
  const t0 = Date.now()
  const local = localManifest(o.dist)
  const res = await (o.fetch ?? fetch)(`${route}/.manifest`, { headers: auth })
  const said = res.status === 200 ? '' : await res.text()
  // The route's own 404 before the first load says so; any other answer (a refused token is a 404 too) stops the load.
  if (res.status !== 200 && !(res.status === 404 && said === 'no manifest yet')) throw new Error(`the manifest answered ${res.status} ${said.slice(0, 80)}`)
  const remote: Manifest = res.status === 200 ? await res.json() : {}
  const bytes = (m: Manifest, keys = Object.keys(m)) => keys.reduce((s, k) => s + (m[k]?.[1] ?? 0), 0)
  const mb = (n: number) => `${(n / 1e6).toFixed(1)} MB`
  const putManifest = (m: Manifest) => {
    const body = Buffer.from(JSON.stringify(m))
    return call(o, `${route}/.manifest`, { method: 'PUT', headers: { ...auth, 'content-type': 'application/json', 'content-length': String(body.length), 'x-sha256': createHash('sha256').update(body).digest('hex') }, body }, [201])
  }
  if (mode === 'put') {
    const { send, pending, manifest } = planPut(local, remote)
    log(`site files: the build has ${Object.keys(local).length} (${mb(bytes(local))}); the bucket's manifest ${Object.keys(remote).length}; to send ${send.length} (${mb(bytes(local, send))})${o.dry ? ', dry run' : ''}`)
    if (o.dry || !send.length) return
    const first = send.filter(a => !rank(a))
    const last = send.filter(a => rank(a))
    let done = 0
    const one = async (a: string) => {
      const body = readFileSync(join(o.dist, a.slice(1)))
      await call(o, `${route}${a}`, { method: 'PUT', headers: { ...auth, 'x-sha256': local[a]![0], 'content-length': String(body.length) }, body }, [STORED_STATUS])
      if (++done % 2000 === 0) log(`  ${done} of ${send.length}, ${Math.round((Date.now() - t0) / 1000)} s`)
    }
    await putManifest(pending)
    await inTurns(first, o.atOnce ?? 12, one)
    for (const a of last) await one(a)
    await putManifest(manifest)
    log(`site files: sent ${send.length} in ${Math.round((Date.now() - t0) / 1000)} s; the manifest names ${Object.keys(manifest).length}`)
  } else {
    const { gone, foreign, pending, manifest } = planDelete(local, remote)
    log(`site files: ${gone.length} no longer in the build${o.dry ? ', dry run' : ''}`)
    if (foreign.length) log(`site files: the manifest named ${foreign.length} addresses outside the three groups, dropped: ${foreign.slice(0, 3).join(', ')}`)
    const refused = deleteRefused(local, remote, gone)
    if (refused) throw new Error(`no delete: ${refused}`)
    if (o.dry) return
    if (gone.length) await putManifest(pending)
    await inTurns(gone, 12, a => call(o, `${route}${a}`, { method: 'DELETE', headers: auth }, [204]))
    if (gone.length || foreign.length) await putManifest(manifest)
    log(`site files: deleted ${gone.length} in ${Math.round((Date.now() - t0) / 1000)} s; the manifest names ${Object.keys(manifest).length}`)
  }
}

async function main() {
  const [mode, ...flags] = process.argv.slice(2)
  if (mode !== 'put' && mode !== 'delete') throw new Error('usage: site-files-load.ts put|delete [--dry-run]')
  const token = process.env.AB_DASH_TOKEN
  if (!token) throw new Error('AB_DASH_TOKEN is not set')
  await load(mode, {
    dist: fileURLToPath(new URL('../dist/', import.meta.url).href),
    base: process.env.SITE_FILES_BASE ?? 'https://aquatome.com',
    token,
    dry: flags.includes('--dry-run'),
    atOnce: atOnce(process.env.SITE_FILES_AT_ONCE),
  })
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(e => { console.error(`site files: ${e instanceof Error ? e.message : e}`); process.exit(1) })
}
