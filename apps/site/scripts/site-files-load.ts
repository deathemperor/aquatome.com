// The load of the three groups the bucket holds (worker/site-files.ts): the markdown copies, Pagefind's files and the
// range maps of the build in dist/, sent to the Worker's route one file a request. Run by deploy.yml only, never by hand:
//   node scripts/site-files-load.ts put      after wrangler's upload: every new or changed file, then the manifest
//   node scripts/site-files-load.ts delete   after the put: every file the manifest names that the build no longer has
//   --dry-run                                 reads the manifest and prints what it would do; writes nothing
// AB_DASH_TOKEN is the route's bearer. Before it sends, a put writes the manifest without the files it is about to send;
// the whole manifest (each file's address, sha256 and size) is written only once every file it names is in. So a load cut
// off halfway leaves a manifest naming only files whose bucket copy matches it, and the next load sends the rest.
// Pagefind's entry file names the set's other files, so it goes last: a search never reads an entry whose files aren't in.
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { siteFileGroup, SITE_FILES_ROUTE, STORED_STATUS } from '../worker/site-files.ts'

export type Manifest = Record<string, [sha256: string, bytes: number]>
/** Read last within a load: the files that name others. */
export const LAST = ['/pagefind/pagefind-entry.json']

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
 * What a put sends, in order (the entry file last); the manifest it writes FIRST, without the files it is about to send, so
 * that a load cut off halfway never leaves an entry whose bucket copy may differ from it; and the manifest it leaves: the
 * old one's entries kept until the delete.
 */
export function planPut(local: Manifest, remote: Manifest) {
  const send = Object.keys(local).filter(a => remote[a]?.[0] !== local[a]![0]).sort((a, b) => Number(LAST.includes(a)) - Number(LAST.includes(b)) || (a < b ? -1 : 1))
  const pending = Object.fromEntries(Object.entries(remote).filter(([a]) => !send.includes(a)))
  return { send, pending, manifest: { ...remote, ...local } }
}
/** What a delete removes, and the manifest it leaves: the build's alone. A manifest entry outside the three groups (the
 * route never wrote one) is named and left alone, never sent: the route would refuse it. */
export function planDelete(local: Manifest, remote: Manifest) {
  const foreign = Object.keys(remote).filter(a => !siteFileGroup(a)).sort()
  return { gone: Object.keys(remote).filter(a => !(a in local) && siteFileGroup(a)).sort(), foreign, manifest: local }
}
/**
 * A build with under four fifths of a group's files the manifest names is not deleted against: a dist/ without Pagefind's
 * files would otherwise take about 13,000 from the bucket. Counts, not names: Pagefind renames its files whenever their
 * text changes, so a deploy that changes many pages replaces many files without the build being short of any.
 * Returns why, or '' when the delete may go on.
 */
export function deleteRefused(local: Manifest, remote: Manifest): string {
  const count = (m: Manifest) => {
    const n: Record<string, number> = {}
    for (const a of Object.keys(m)) { const g = siteFileGroup(a); if (g) n[g] = (n[g] ?? 0) + 1 }
    return n
  }
  const had = count(remote)
  const has = count(local)
  return Object.entries(had).filter(([g, n]) => (has[g] ?? 0) < n * 0.8).map(([g, n]) => `the build has ${has[g] ?? 0} ${g} files, the manifest ${n}`).join('; ')
}
/** How many sends at a time: SITE_FILES_AT_ONCE when it is a whole number from 1 to 32 (an unset variable reads ''), else 12. */
export const atOnce = (v: string | undefined) => (/^\d+$/.test(v ?? '') && Number(v) >= 1 && Number(v) <= 32 ? Number(v) : 12)

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))
/** One request, tried four times in all on a network error, a 429 or a 5xx; any other answer stops the load. */
async function call(url: string, init: RequestInit, ok: number[]): Promise<void> {
  for (let i = 0; ; i++) {
    let why = ''
    try {
      const res = await fetch(url, init)
      if (ok.includes(res.status)) return
      why = `${res.status} ${(await res.text()).slice(0, 120)}`
      if (res.status !== 429 && res.status < 500) throw new Error(`${init.method} ${url}: ${why}`)
    } catch (e) {
      if (String(e).includes(`${init.method} ${url}:`)) throw e
      why = String(e)
    }
    if (i === 3) throw new Error(`${init.method} ${url}: ${why}, four times`)
    await sleep(2000 * 2 ** i)
  }
}
/** Runs `n` at a time; the first failure stops what hasn't started, and is thrown once the started ones end. Every item done, or it throws. */
export async function inTurns<T>(items: T[], n: number, f: (t: T) => Promise<void>) {
  if (!Number.isInteger(n) || n < 1) throw new Error(`inTurns: ${n} at a time`)
  let at = 0
  let done = 0
  let failed: unknown
  const worker = async () => { while (!failed && at < items.length) { const t = items[at++]!; await f(t).then(() => { done++ }, e => { failed ??= e }) } }
  await Promise.all(Array.from({ length: n }, worker))
  if (failed) throw failed
  if (done !== items.length) throw new Error(`inTurns: ${done} of ${items.length} done`)
}

async function main() {
  const [mode, ...flags] = process.argv.slice(2)
  if (mode !== 'put' && mode !== 'delete') throw new Error('usage: site-files-load.ts put|delete [--dry-run]')
  const dry = flags.includes('--dry-run')
  const base = process.env.SITE_FILES_BASE ?? 'https://aquatome.com'
  const token = process.env.AB_DASH_TOKEN
  if (!token) throw new Error('AB_DASH_TOKEN is not set')
  const auth = { authorization: `Bearer ${token}` }
  const dist = fileURLToPath(new URL('../dist/', import.meta.url).href)
  const t0 = Date.now()
  const local = localManifest(dist)
  const res = await fetch(`${base}${SITE_FILES_ROUTE}/.manifest`, { headers: auth })
  const said = res.status === 200 ? '' : await res.text()
  // The route's own 404 before the first load says so; any other answer (a refused token is a 404 too) stops the load.
  if (res.status !== 200 && !(res.status === 404 && said === 'no manifest yet')) throw new Error(`the manifest answered ${res.status} ${said.slice(0, 80)}`)
  const remote: Manifest = res.status === 200 ? await res.json() : {}
  const bytes = (m: Manifest, keys = Object.keys(m)) => keys.reduce((s, k) => s + (m[k]?.[1] ?? 0), 0)
  const mb = (n: number) => `${(n / 1e6).toFixed(1)} MB`
  const putManifest = (m: Manifest) => {
    const body = Buffer.from(JSON.stringify(m))
    return call(`${base}${SITE_FILES_ROUTE}/.manifest`, { method: 'PUT', headers: { ...auth, 'content-type': 'application/json', 'content-length': String(body.length), 'x-sha256': createHash('sha256').update(body).digest('hex') }, body }, [201])
  }
  if (mode === 'put') {
    const { send, pending, manifest } = planPut(local, remote)
    console.log(`site files: the build has ${Object.keys(local).length} (${mb(bytes(local))}); the bucket's manifest ${Object.keys(remote).length}; to send ${send.length} (${mb(bytes(local, send))})${dry ? ', dry run' : ''}`)
    if (dry || !send.length) return
    const first = send.filter(a => !LAST.includes(a))
    const last = send.filter(a => LAST.includes(a))
    let done = 0
    const one = async (a: string) => {
      const body = readFileSync(join(dist, a.slice(1)))
      await call(`${base}${SITE_FILES_ROUTE}${a}`, { method: 'PUT', headers: { ...auth, 'x-sha256': local[a]![0], 'content-length': String(body.length) }, body }, [STORED_STATUS])
      if (++done % 2000 === 0) console.log(`  ${done} of ${send.length}, ${Math.round((Date.now() - t0) / 1000)} s`)
    }
    if (Object.keys(pending).length !== Object.keys(remote).length) await putManifest(pending)
    await inTurns(first, atOnce(process.env.SITE_FILES_AT_ONCE), one)
    for (const a of last) await one(a)
    if (done !== send.length) throw new Error(`${done} of ${send.length} sent`)
    await putManifest(manifest)
    console.log(`site files: sent ${send.length} in ${Math.round((Date.now() - t0) / 1000)} s; the manifest names ${Object.keys(manifest).length}`)
  } else {
    const { gone, foreign, manifest } = planDelete(local, remote)
    console.log(`site files: ${gone.length} no longer in the build${dry ? ', dry run' : ''}`)
    if (foreign.length) console.log(`site files: the manifest named ${foreign.length} addresses outside the three groups, left alone: ${foreign.slice(0, 3).join(', ')}`)
    const refused = deleteRefused(local, remote)
    if (refused) throw new Error(`no delete: ${refused}`)
    if (dry) return
    await inTurns(gone, 12, a => call(`${base}${SITE_FILES_ROUTE}${a}`, { method: 'DELETE', headers: auth }, [204]))
    await putManifest(manifest)
    console.log(`site files: deleted ${gone.length} in ${Math.round((Date.now() - t0) / 1000)} s; the manifest names ${Object.keys(manifest).length}`)
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(e => { console.error(`site files: ${e instanceof Error ? e.message : e}`); process.exit(1) })
}
