/**
 * A pull request's check (ci.yml, the chief of staff, 19 Dec 2026): a guide's hold taken off by hand, or a guide's new
 * language file put out with no hold, goes only at a text a reader read whole for the safety edge, as the gate's own release
 * does (src/safety-read.ts, handRelease and safetyRead). Its entry in engine-state/safety-read.json, from
 * scripts/safety-hash.ts, comes in the same pull request. Run in the checkout of the PR's head merged into main, naming the
 * commit it merges into:
 *
 *   pnpm --filter @aq/engine exec tsx scripts/hold-check.ts <the base commit>
 */
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { LANGS, type Lang } from '@aq/schema'
import { loadPages } from '../src/pages'
import { handRelease, loadSafetyReads, SAFETY_READ, safetyRead } from '../src/safety-read'

const root = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim()
const git = (...a: string[]) => execFileSync('git', a, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 })
const base = process.argv[2]
if (!base) { console.error('usage: hold-check.ts <the commit the pull request merges into>'); process.exit(2) }
const FILE = /^content\/guides\/([^/]+)\/([a-z]+)\.json$/
const files = git('diff', '-z', '--name-only', '--no-renames', base, 'HEAD', '--', 'content/guides').split('\0')
  .filter(f => FILE.test(f) && (LANGS as readonly string[]).includes(FILE.exec(f)![2]!))
const at = (f: string) => { try { return JSON.parse(git('show', `${base}:${f}`)) as { held?: unknown } } catch { return undefined } }
const found = files.flatMap(f => {
  const after = existsSync(join(root, f)) ? JSON.parse(readFileSync(join(root, f), 'utf8')) as { held?: unknown } : undefined
  const [, id, lang] = FILE.exec(f)!
  const how = handRelease(at(f), after, lang as Lang)
  return how ? [{ f, id: id!, lang: lang as Lang, how }] : []
})
if (!found.length) { console.log(`No guide's hold taken off by hand, and no new guide text put out unheld (${files.length} guide files changed).`); process.exit(0) }
const { entries, error } = await loadSafetyReads(root)
if (error) console.error(`${SAFETY_READ} doesn't parse (${error}): no read counts.`)
const pages = await loadPages(join(root, 'content'), [...new Set(found.map(x => x.lang))], { publication: true })
const unread = found.filter(x => {
  const p = pages.find(q => q.kind === 'guides' && q.id === x.id && q.lang === x.lang)
  return !p || !safetyRead(p, entries)
})
for (const x of found) console.log(`${unread.includes(x) ? 'UNREAD' : 'read  '} ${x.f}: ${x.how === 'released' ? 'its hold is taken off' : 'a new text with no hold'}`)
if (unread.length) {
  console.error(`\n${unread.length} guide text(s) go on the site with no safety read. Keep the hold (or add one), or have a reader read the text whole for the safety edge, mend it, and put scripts/safety-hash.ts's line for it into ${SAFETY_READ} in this pull request.`)
  process.exit(1)
}
