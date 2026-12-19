/**
 * The entries a reader's safety read goes into engine-state/safety-read.json with (src/safety-read.ts): for each guide's
 * language file named, the hash of its text as the site would show it, the edge and the day. Run it after the read and its
 * mends, in a checkout at the commit the reader read, named with --at: it refuses when HEAD is another commit or a named
 * file differs from it, so a hash is never of a text other than the one read. It writes nothing; a person pastes the lines
 * in, for the files read whole with nothing left to mend.
 *
 *   pnpm --filter @aq/engine exec tsx scripts/safety-hash.ts --at <commit> content/guides/<id>/<lang>.json …
 */
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { LANGS, type Lang } from '@aq/schema'
import { loadPages } from '../src/pages'
import { safetyHash, SAFETY_EDGE } from '../src/safety-read'

const root = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim()
const git = (...a: string[]) => execFileSync('git', a, { cwd: root, encoding: 'utf8' }).trim()
const args = process.argv.slice(2)
const at = args[0] === '--at' ? args[1] : undefined
const files = at ? args.slice(2) : args
const FILE = /^content\/guides\/([^/]+)\/([a-z]+)\.json$/
const bad = files.filter(f => !FILE.test(f) || !(LANGS as readonly string[]).includes(FILE.exec(f)![2]!))
if (!at || !/^[0-9a-f]{7,40}$/.test(at) || !files.length || bad.length) {
  console.error(`usage: safety-hash.ts --at <the commit's sha, as the reader read it> content/guides/<id>/<lang>.json …${bad.length ? `\nnot a guide's language file: ${bad.join(', ')}` : ''}`)
  process.exit(1)
}
const head = git('rev-parse', 'HEAD')
let read: string
try { read = git('rev-parse', '--verify', `${at}^{commit}`) } catch { console.error(`--at ${at}: no such commit here`); process.exit(1) }
if (read !== head) { console.error(`HEAD is ${head}, not the commit read (${read}): check out that commit first`); process.exit(1) }
const changed = git('status', '--porcelain', '--', ...files)
if (changed) { console.error(`these files differ from the commit read, so their hashes wouldn't be of the text read:\n${changed}`); process.exit(1) }
const langs = [...new Set(files.map(f => FILE.exec(f)![2] as Lang))]
const pages = await loadPages(join(root, 'content'), langs, { publication: true })
const day = new Date().toISOString().slice(0, 10)
const out: Record<string, { hash: string; edge: string; at: string }> = {}
for (const f of files) {
  const [, id, lang] = FILE.exec(f)!
  const p = pages.find(x => x.kind === 'guides' && x.id === id && x.lang === lang)
  if (!p) { console.error(`${f}: no such guide page at ${head}`); process.exitCode = 1; continue }
  out[f] = { hash: safetyHash(p), edge: SAFETY_EDGE, at: day }
}
console.error(`read at ${head}`)
console.log(JSON.stringify(out, null, 1))
