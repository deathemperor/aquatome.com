import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { LANGS, type Lang } from '@aq/schema'
import { loadPages } from './pages'
import { handRelease, loadSafetyReads, SAFETY_READ, safetyRead } from './safety-read'

/**
 * A pull request's check (ci.yml; scripts/hold-check.ts runs it; the chief of staff, 19 Dec 2026): a guide's hold taken off
 * by hand, or a guide's new language file put out with no hold, goes only at a text a reader read whole for the safety edge,
 * as the gate's own release does (safety-read.ts, handRelease and safetyRead). Its entry in engine-state/safety-read.json,
 * from scripts/safety-hash.ts, comes in the same pull request. `root` is the checkout of the PR's head merged into main,
 * `base` the commit it merges into.
 */
export type HoldCheck = { changed: number; found: { file: string; how: 'released' | 'born'; read: boolean }[]; error?: string }

const FILE = /^content\/guides\/([^/]+)\/([a-z]+)\.json$/

export async function holdCheck(root: string, base: string): Promise<HoldCheck> {
  const git = (...a: string[]) => execFileSync('git', a, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 })
  const files = git('diff', '-z', '--name-only', '--no-renames', base, 'HEAD', '--', 'content/guides').split('\0')
    .filter(f => FILE.test(f) && (LANGS as readonly string[]).includes(FILE.exec(f)![2]!))
  const at = (f: string) => { try { return JSON.parse(git('show', `${base}:${f}`)) as { held?: unknown } } catch { return undefined } }
  const going = files.flatMap(file => {
    const after = existsSync(join(root, file)) ? JSON.parse(readFileSync(join(root, file), 'utf8')) as { held?: unknown } : undefined
    const [, id, lang] = FILE.exec(file)!
    const how = handRelease(at(file), after, lang as Lang)
    return how ? [{ file, id: id!, lang: lang as Lang, how }] : []
  })
  if (!going.length) return { changed: files.length, found: [] }
  const { entries, error } = await loadSafetyReads(root)
  const pages = await loadPages(join(root, 'content'), [...new Set(going.map(x => x.lang))], { publication: true })
  const found = going.map(x => {
    const p = pages.find(q => q.kind === 'guides' && q.id === x.id && q.lang === x.lang)
    return { file: x.file, how: x.how, read: !!p && safetyRead(p, entries) }
  })
  return { changed: files.length, found, ...(error ? { error } : {}) }
}

/** What the check prints, and its exit code: 1 when any text goes out unread. */
export function holdCheckReport(r: HoldCheck): { out: string[]; err: string[]; code: 0 | 1 } {
  if (!r.found.length) return { out: [`No guide's hold taken off by hand, and no new guide text put out unheld (${r.changed} guide files changed).`], err: [], code: 0 }
  const out = r.found.map(x => `${x.read ? 'read  ' : 'UNREAD'} ${x.file}: ${x.how === 'released' ? 'its hold is taken off' : 'a new text with no hold'}`)
  const err = r.error ? [`${SAFETY_READ} doesn't parse (${r.error}): no read counts.`] : []
  const unread = r.found.filter(x => !x.read).length
  if (!unread) return { out, err, code: 0 }
  return { out, err: [...err, `\n${unread} guide text(s) go on the site with no safety read. Keep the hold (or add one), or have a reader read the text whole for the safety edge, mend it, and put scripts/safety-hash.ts's line for it into ${SAFETY_READ} in this pull request.`], code: 1 }
}
