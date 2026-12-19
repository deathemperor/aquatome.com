/**
 * The entries a reader's safety read goes into engine-state/safety-read.json with (src/safety-read.ts): for each guide's
 * language file named, the hash of its text as the site would show it, the edge and the day. Run it in the checkout at the
 * commit the reader read, after the read and its mends: it reads the files there, and says the commit. It writes nothing;
 * a person pastes the lines in, for the files read whole with nothing left to mend.
 *
 *   pnpm --filter @aq/engine exec tsx scripts/safety-hash.ts content/guides/<id>/<lang>.json …
 */
import { execFileSync } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { LANGS, type Lang } from '@aq/schema'
import { loadPages } from '../src/pages'
import { noteOf, safetyHash, SAFETY_EDGE } from '../src/safety-read'

const root = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim()
const files = process.argv.slice(2)
const FILE = /^content\/guides\/([^/]+)\/([a-z]+)\.json$/
const bad = files.filter(f => !FILE.test(f) || !(LANGS as readonly string[]).includes(FILE.exec(f)![2]!))
if (!files.length || bad.length) {
  console.error(`usage: safety-hash.ts content/guides/<id>/<lang>.json …${bad.length ? `\nnot a guide's language file: ${bad.join(', ')}` : ''}`)
  process.exit(1)
}
const changed = execFileSync('git', ['status', '--porcelain', '--', ...files], { cwd: root, encoding: 'utf8' }).trim()
if (changed) console.error(`these files differ from the commit; the hashes are of the files as they are:\n${changed}`)
const langs = [...new Set(files.map(f => FILE.exec(f)![2] as Lang))]
const pages = await loadPages(join(root, 'content'), langs, { publication: true })
const day = new Date().toISOString().slice(0, 10)
const out: Record<string, { hash: string; edge: string; at: string }> = {}
for (const f of files) {
  const [, id, lang] = FILE.exec(f)!
  const p = pages.find(x => x.kind === 'guides' && x.id === id && x.lang === lang)
  if (!p) { console.error(`${f}: no such guide page in this checkout`); process.exitCode = 1; continue }
  out[f] = { hash: safetyHash(p, noteOf(JSON.parse(await readFile(join(root, f), 'utf8')))), edge: SAFETY_EDGE, at: day }
}
console.error(`commit ${execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim()}`)
console.log(JSON.stringify(out, null, 1))
