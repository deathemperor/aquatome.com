// The load of the three groups the bucket holds (worker/site-files.ts): the markdown copies, Pagefind's files and the
// range maps of the build in dist/, sent to the Worker's route one file a request. Run by deploy.yml only, never by hand:
//   node scripts/site-files-load.ts put      after wrangler's upload: every new or changed file, then the manifest
//   node scripts/site-files-load.ts delete   after the put: every file the manifest names that the build no longer has
//   --dry-run                                 reads the manifest and prints what it would do; writes nothing
// AB_DASH_TOKEN is the route's bearer. Before a put sends a file or a delete takes one away, the manifest names it under
// no sha (UNKNOWN); a file's sha256 and size go in only once the route has stored it, written every 2,000 files and at the
// end, and a file leaves the manifest only once it has gone. So a load cut off at any point leaves every entry with a sha
// matching its bucket copy, names every file the bucket may hold, keeps its progress, and the next load does the rest.
// The manifest also keeps each group's count of files in the last build whose put went through whole, and a build more than
// a fifth short of any is refused before anything is written, unless a run started by hand asks for it (deploy.yml).
// SITE_FILES_UNTIL (seconds since 1970, set by deploy.yml inside the step's limit): a put or a delete that reaches it sends
// nothing more, writes what it has done and ends without an error, so a load too long for one deploy goes on in the next.
// A delete takes nothing away while the manifest doesn't name every file of the build under its sha (a put not finished).
// SITE_FILES_REPORT (a path, set by deploy.yml): each mode keeps one line of what it has done in <path>.put and
// <path>.delete (sent, left, a failure's first failing status, and the requests tried again by the answer each got, never
// an answer's text), which the workflow shows as an annotation. The load can't fail the deploy run (deploy.yml): that
// annotation is where a failed or part load says so.
// Pagefind's entry file names the set's other files, so it goes last: a search never reads an entry whose files aren't in.
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { MANIFEST_STATUS, siteFileGroup, SITE_FILES_ROUTE, STORED_STATUS, type SiteFileGroup } from '../worker/site-files.ts'

export type Manifest = Record<string, [sha256: string, bytes: number]>
/** Each group's count of files in the last build whose put went through whole. */
export type Counts = Partial<Record<SiteFileGroup, number>>
/** What the route keeps at site-files/.manifest.json: the files the bucket may hold, and the last whole build's counts. */
export type Stored = { files: Manifest; built?: Counts }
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
 * What a put sends, in order; the manifest it writes FIRST, naming each file it is about to send as UNKNOWN (its progress
 * writes name each one stored under its sha); and the one it leaves once every file is in: the old one's entries kept for
 * the delete.
 */
export function planPut(local: Manifest, remote: Manifest) {
  const send = Object.keys(local).filter(a => remote[a]?.[0] !== local[a]![0]).sort((a, b) => rank(a) - rank(b) || (a < b ? -1 : 1))
  const pending: Manifest = { ...remote, ...Object.fromEntries(send.map(a => [a, UNKNOWN])) }
  return { send, pending, manifest: { ...remote, ...local } }
}
/**
 * What a delete removes, after a whole put (whose check of the build stands for it too); the manifest it writes first, naming those as UNKNOWN; and the one it leaves:
 * the build's alone. An entry outside the three groups (the route never wrote one) is named in the log and dropped, never
 * sent: the route would refuse it.
 */
export function planDelete(local: Manifest, remote: Manifest) {
  const foreign = Object.keys(remote).filter(a => !siteFileGroup(a)).sort()
  const gone = Object.keys(remote).filter(a => !(a in local) && siteFileGroup(a)).sort()
  return { gone, foreign, pending: { ...local, ...Object.fromEntries(gone.map(a => [a, UNKNOWN])) } as Manifest, manifest: local }
}
const sameCounts = (a: Counts, b: Counts = {}) => JSON.stringify(Object.entries(a).sort()) === JSON.stringify(Object.entries(b).sort())
export function countOf(m: Manifest): Counts {
  const n: Counts = {}
  for (const a of Object.keys(m)) { const g = siteFileGroup(a); if (g) n[g] = (n[g] ?? 0) + 1 }
  return n
}
/**
 * A build with under four fifths of a group's files the last whole load had is not loaded: a dist/ without Pagefind's
 * files would otherwise have the delete take about 13,000 from the bucket. It is checked before the put writes anything,
 * against counts only a whole put writes, so a refused or a cut-off load leaves the next healthy build nothing to fail on.
 * A group cut by more than a fifth on purpose loads in a run started by hand with deploy.yml's files_shrink. Returns why,
 * or '' when it may go on.
 */
export function buildShort(local: Manifest, built: Counts = {}): string {
  const has = countOf(local)
  return Object.entries(built).filter(([g, n]) => (has[g as SiteFileGroup] ?? 0) < n * 0.8).map(([g, n]) => `the build has ${has[g as SiteFileGroup] ?? 0} ${g} files, the last whole load ${n}`).join('; ')
}
/**
 * For the CPU reading: each group's median file by size and its largest (the first by address among equals), keyed as the
 * measuring run's --paths takes them ('bucket:<group>:median', 'bucket:<group>:largest').
 */
export function readingPaths(m: Manifest): Record<string, string> {
  const out: Record<string, string> = {}
  for (const g of ['md', 'pagefind', 'range'] as const) {
    const by = Object.keys(m).filter(a => siteFileGroup(a) === g).sort((a, b) => m[a]![1] - m[b]![1] || (a < b ? -1 : 1))
    if (!by.length) continue
    out[`bucket:${g}:median`] = by[Math.floor((by.length - 1) / 2)]!
    out[`bucket:${g}:largest`] = by.filter(a => m[a]![1] === m[by.at(-1)!]![1]).sort()[0]!
  }
  return out
}
/** How many sends at a time: SITE_FILES_AT_ONCE when it is a whole number from 1 to 32 (an unset variable reads ''), else 12. */
export const atOnce = (v: string | undefined) => (/^\d+$/.test(v ?? '') && Number(v) >= 1 && Number(v) <= 32 ? Number(v) : 12)

const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms))
/** The status an answer had, or a network error's name: an error's cause, so the report can say it without the answer's text. */
const statusOf = (e: unknown) => (e as { cause?: unknown })?.cause
/** The requests a load tried again, by the answer each got (a status, or a network error's name). */
type Tally = Record<string, number>
const tally = (t: Tally) => `tried again: ${Object.entries(t).map(([s, n]) => `${n} on ${s}`).join(', ') || 'none'}`
/**
 * One request, tried four times in all on a network error, a 429, a 5xx, or a PUT's 404 (an edge still on the version
 * before the upload, which has no route; a refused token's 404 fails after its tries); any other answer stops the load.
 */
async function call(o: LoadOptions, url: string, init: RequestInit, ok: number[], again: Tally): Promise<void> {
  for (let i = 0; ; i++) {
    let why = ''
    let status = ''
    try {
      const res = await (o.fetch ?? fetch)(url, { ...init, signal: AbortSignal.timeout(60_000) })
      if (ok.includes(res.status)) return
      status = String(res.status)
      why = `${res.status} ${(await res.text()).slice(0, 120)}`
      if (res.status !== 429 && !(res.status === 404 && init.method === 'PUT') && res.status < 500) throw new Error(`${init.method} ${url}: ${why}`, { cause: status })
    } catch (e) {
      if (String(e).includes(`${init.method} ${url}:`)) throw e
      status ||= e instanceof Error ? e.name : 'error'
      why = String(e)
    }
    if (i === 3) throw new Error(`${init.method} ${url}: ${why}, four times`, { cause: status })
    again[status] = (again[status] ?? 0) + 1
    await (o.wait ?? sleep)(2000 * 2 ** i)
  }
}
/**
 * The load's first request: only the route's own answers are taken, a 200 with a manifest or its 404 'no manifest yet'
 * before the first load. Any other answer (an edge still on the version before the upload, a challenge page, a refused
 * token) is not the route yet: tried four times as a failed request is, then the load stops with nothing sent.
 */
async function readManifest(o: LoadOptions, url: string, auth: Record<string, string>, again: Tally): Promise<Stored> {
  for (let i = 0; ; i++) {
    let status = ''
    try {
      const res = await (o.fetch ?? fetch)(url, { headers: auth, signal: AbortSignal.timeout(60_000) })
      const text = await res.text()
      status = String(res.status)
      if (res.status === 404 && text === 'no manifest yet') return { files: {} }
      if (res.status === 200) {
        let m: Stored | undefined
        try { m = JSON.parse(text) } catch { /* not the route's manifest */ }
        if (m && typeof m.files === 'object' && m.files !== null) return m
        status = '200 without a manifest'
      }
    } catch (e) {
      status ||= e instanceof Error ? e.name : 'error'
    }
    if (i === 3) throw new Error(`the manifest answered ${status}, four times: not the route yet, nothing sent`, { cause: status })
    again[status] = (again[status] ?? 0) + 1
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
  /** Files sent or taken away between two writes of the manifest; 2,000. */
  every?: number
  /** Load a build short of the last whole load's counts (a group cut on purpose). */
  shrink?: boolean
  /** The time (ms since 1970) past which nothing more is sent or taken away; none by default. */
  until?: number
  now?: () => number
  /** Where the load keeps one line of what it has done, `<report>.put` and `<report>.delete`, for deploy.yml's annotation. */
  report?: string
}
/** Thrown by a send that finds the time past `until`: the load writes what it has done and ends without an error. */
class OutOfTime extends Error {}
/** What a load has done so far, and the one line it keeps of it (SITE_FILES_REPORT) for deploy.yml's annotation. */
type Kept = { done: () => string; say: (line: string) => void; again: Tally }
/** One put or delete of the build in `dist` against the route at `base`. */
export async function load(mode: 'put' | 'delete', o: LoadOptions) {
  // Kept as it goes, in <report>.put and <report>.delete: a load stopped by the step's hard stop leaves its last count.
  const kept: Kept = {
    done: () => mode === 'put' ? 'nothing sent' : 'nothing taken away',
    say: line => { if (o.report) writeFileSync(`${o.report}.${mode}`, `${mode}: ${`${line}; ${tally(kept.again)}`.replace(/[\r\n]+/g, ' ')}\n`) },
    again: {},
  }
  kept.say(kept.done())
  try {
    await loadOnce(mode, o, kept)
  } catch (e) {
    // The answer's status alone (an error's cause: a request's last try), never its text; an error of the load's own says its
    // own words.
    const status = statusOf(e)
    kept.say(`${kept.done()}; failed: ${status !== undefined ? `the first failing request answered ${status}` : e instanceof Error ? e.message.slice(0, 160) : 'error'}`)
    throw e
  }
}
async function loadOnce(mode: 'put' | 'delete', o: LoadOptions, kept: Kept) {
  const log = o.log ?? console.log
  const auth = { authorization: `Bearer ${o.token}` }
  const route = `${o.base}${SITE_FILES_ROUTE}`
  const t0 = Date.now()
  const late = () => o.until !== undefined && (o.now ?? Date.now)() >= o.until
  const local = localManifest(o.dist)
  const stored = await readManifest(o, `${route}/.manifest`, auth, kept.again)
  const remote = stored.files
  const bytes = (m: Manifest, keys = Object.keys(m)) => keys.reduce((s, k) => s + (m[k]?.[1] ?? 0), 0)
  const mb = (n: number) => `${(n / 1e6).toFixed(1)} MB`
  const putManifest = (files: Manifest, built = stored.built) => {
    const body = Buffer.from(JSON.stringify({ files, built } satisfies Stored))
    return call(o, `${route}/.manifest`, { method: 'PUT', headers: { ...auth, 'content-type': 'application/json', 'content-length': String(body.length), 'x-sha256': createHash('sha256').update(body).digest('hex') }, body }, [MANIFEST_STATUS], kept.again)
  }
  if (mode === 'put') {
    const short = buildShort(local, stored.built)
    if (short && !o.shrink) throw new Error(`no load: ${short}`)
    if (short) log(`site files: ${short}; loaded anyway, as the run asked`)
    const { send, pending, manifest } = planPut(local, remote)
    const built = countOf(local)
    log(`site files: the build has ${Object.keys(local).length} (${mb(bytes(local))}); the bucket's manifest ${Object.keys(remote).length}; to send ${send.length} (${mb(bytes(local, send))})${o.dry ? ', dry run' : ''}`)
    log(`site files: the reading's paths ${JSON.stringify(readingPaths(local))}`)
    if (o.dry) return
    if (!send.length) {
      if (!sameCounts(built, stored.built)) await putManifest(remote, built)
      kept.say('all sent (nothing new)')
      return
    }
    const first = send.filter(a => !rank(a))
    const last = send.filter(a => rank(a))
    const finished: string[] = []
    kept.done = () => `sent ${finished.length} of ${send.length}, left ${send.length - finished.length}`
    kept.say(kept.done())
    // One write of the manifest at a time, in order; each names under its sha only files already in.
    let saving = Promise.resolve()
    const one = async (a: string) => {
      if (late()) throw new OutOfTime()
      const body = readFileSync(join(o.dist, a.slice(1)))
      await call(o, `${route}${a}`, { method: 'PUT', headers: { ...auth, 'x-sha256': local[a]![0], 'content-length': String(body.length) }, body }, [STORED_STATUS], kept.again)
      finished.push(a)
      if (finished.length % (o.every ?? 2000)) return
      log(`  ${finished.length} of ${send.length}, ${Math.round((Date.now() - t0) / 1000)} s`)
      kept.say(kept.done())
      const files: Manifest = { ...pending, ...Object.fromEntries(finished.map(f => [f, local[f]!])) }
      await (saving = saving.then(() => putManifest(files)))
    }
    await putManifest(pending)
    try {
      await inTurns(first, o.atOnce ?? 12, one)
      for (const a of last) await one(a)
    } catch (e) {
      if (!(e instanceof OutOfTime)) throw e
      await saving
      await putManifest({ ...pending, ...Object.fromEntries(finished.map(f => [f, local[f]!])) })
      log(`::warning title=Site files::out of time: sent ${finished.length} of ${send.length} in ${Math.round((Date.now() - t0) / 1000)} s; the next deploy sends the other ${send.length - finished.length}`)
      kept.say(`out of time: ${kept.done()}`)
      return
    }
    await saving
    await putManifest(manifest, built)
    log(`site files: sent ${send.length} in ${Math.round((Date.now() - t0) / 1000)} s; the manifest names ${Object.keys(manifest).length}`)
    kept.say(`all sent, ${send.length}`)
  } else {
    const { gone, foreign, pending, manifest } = planDelete(local, remote)
    log(`site files: ${gone.length} no longer in the build${o.dry ? ', dry run' : ''}`)
    if (foreign.length) log(`site files: the manifest named ${foreign.length} addresses outside the three groups, dropped: ${foreign.slice(0, 3).join(', ')}`)
    const unsent = Object.keys(local).filter(a => remote[a]?.[0] !== local[a]![0]).length
    if (unsent) { log(`site files: the put has not sent ${unsent} of the build's files yet, so nothing is taken away`); kept.say(`nothing taken away: ${unsent} not sent yet`); return }
    if (o.dry || !gone.length && !foreign.length) { kept.say('nothing to take away'); return }
    if (late()) { log('::warning title=Site files::out of time before the delete: nothing taken away; the next deploy does it'); kept.say('out of time: nothing taken away'); return }
    if (gone.length) await putManifest(pending)
    const removed = new Set<string>()
    kept.done = () => `took away ${removed.size} of ${gone.length}`
    let saving = Promise.resolve()
    const left = () => Object.fromEntries(Object.entries(pending).filter(([f]) => !removed.has(f))) as Manifest
    try {
      await inTurns(gone, o.atOnce ?? 12, async a => {
        if (late()) throw new OutOfTime()
        await call(o, `${route}${a}`, { method: 'DELETE', headers: auth }, [204], kept.again)
        removed.add(a)
        if (removed.size % (o.every ?? 2000)) return
        const files = left()
        await (saving = saving.then(() => putManifest(files)))
      })
    } catch (e) {
      if (!(e instanceof OutOfTime)) throw e
      await saving
      await putManifest(left())
      log(`::warning title=Site files::out of time: took away ${removed.size} of ${gone.length}; the next deploy takes the other ${gone.length - removed.size}`)
      kept.say(`out of time: ${kept.done()}`)
      return
    }
    await saving
    await putManifest(manifest)
    log(`site files: deleted ${gone.length} in ${Math.round((Date.now() - t0) / 1000)} s; the manifest names ${Object.keys(manifest).length}`)
    kept.say(`all taken away, ${gone.length}`)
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
    shrink: process.env.SITE_FILES_SHRINK === 'yes',
    until: /^\d{10}$/.test(process.env.SITE_FILES_UNTIL ?? '') ? Number(process.env.SITE_FILES_UNTIL) * 1000 : undefined,
    report: process.env.SITE_FILES_REPORT || undefined,
    atOnce: atOnce(process.env.SITE_FILES_AT_ONCE),
  })
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(e => { console.error(`site files: ${e instanceof Error ? e.message : e}`); process.exit(1) })
}
