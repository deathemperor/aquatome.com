import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { Lang } from '@aq/schema'
import { fitText } from './fit'
import { MAINS } from './mains'
import { publicationPage, type Page } from './pages'

/**
 * The safety read (the chief of staff, 19 Dec 2026). A guide's text leaves `held`, and a new guide's first text goes out,
 * only at a text a reader has read whole against the safety edge with nothing left to mend: a hand that takes out, opens or
 * washes a device with its own plug, or puts media into it, on a running tank (the unplug line); the water taken down past
 * a heater, a pump or a filter; and the six mains uses (mains.ts). The writers' rule (MAINS) says how to write those lines,
 * but the gate's checklist doesn't look for a missing one, so a held text the gate passes would go out unread. This waits.
 *
 * - engine-state/safety-read.json is written by hand only, after the read: one entry per language file read, keyed by the
 *   file (`content/guides/<id>/<lang>.json`), with the hash of the text as the site would show it (`safetyHash`, printed by
 *   scripts/safety-hash.ts in the checkout the reader read), the edge it was read against and the day. One read covers both
 *   kinds, the unplug line and the mains uses.
 * - It fails closed: no file, a file that doesn't parse, no entry, an entry for another text or one read against an older
 *   edge lets nothing out. The page stays held, for `SAFETY_CHECK`.
 * - It moves no score and touches no page on the site: only a held guide being let out, and a guide whose language file is
 *   new, wait for it. A live page's new text is the gate's as before.
 */
export const SAFETY_READ = 'engine-state/safety-read.json'
/** The day the edge's scope was last set by hand: a change to what a read covers that the rule's own text doesn't carry. */
export const SAFETY_EDGE_DAY = '2026-12-19'
/**
 * The edge the reads are of: that day, and the writers' rule on mains power as its text stands (mains.ts, MAINS), hashed. A
 * read taken under another rule no longer counts once the rule changes, with nobody bumping a value by hand (the chief of
 * staff, 19 Dec 2026).
 */
export const safetyEdge = (rule: { vi: string; en: string; review: string } = MAINS, day = SAFETY_EDGE_DAY) =>
  `${day}:${createHash('sha1').update(`${rule.vi}\n${rule.en}\n${rule.review}`).digest('hex').slice(0, 12)}`
export const SAFETY_EDGE = safetyEdge()
/** What a guide waiting for the read is held for. Not one of the checklist's checks: no reader looks for it, no editor mends it. */
export const SAFETY_CHECK = 'safety-read'
/**
 * New guides wait for the read at birth, language by language. Lifting a language is one line: its `true` to `false`
 * (the chief of staff's word first). A held guide being let out waits whatever this says.
 */
export const NEW_GUIDES_READ_FIRST: Record<Lang, boolean> = { vi: true, th: true, id: true, ms: true }

export type SafetyEntry = { hash: string; edge: string; at: string }
export type SafetyReads = Record<string, SafetyEntry>

const fileOf = (p: Pick<Page, 'kind' | 'id' | 'lang'>) => `content/${p.kind}/${p.id}/${p.lang}.json`

/**
 * The text a reader read, as the language file gives the site: the title, the body (AquaTome's note goes first in it, as
 * the loader puts it: @aq/schema load.ts, withLocalNote), the summary, the questions and answers, and a video's chapter
 * titles, the words over its thumbnail (`cover`), and the titles of the page's source links and its note's. Not the words in
 * entity.json (photo captions), which no writer of a language file changes.
 */
export function safetyHash(p: Page) {
  const part = (name: string, lines?: string[]) => (lines?.length ? `\n\n[${name}]\n${lines.join('\n')}` : '')
  const text = `${fitText(publicationPage(p)).text}${part('CHAPTERS', p.chapters)}${part('COVER', p.cover ? [p.cover] : [])}${part('SOURCES', p.refTitles)}`
  return createHash('sha1').update(text).digest('hex').slice(0, 16)
}

/** The hand-written reads. Missing: none. Unreadable: none, and why, for the run's report. */
export async function loadSafetyReads(root: string): Promise<{ entries: SafetyReads; error?: string }> {
  let raw: string
  try { raw = await readFile(join(root, SAFETY_READ), 'utf8') } catch { return { entries: {} } }
  try {
    const t: unknown = JSON.parse(raw)
    if (!t || typeof t !== 'object' || Array.isArray(t)) throw new Error('not a map of files to reads')
    return { entries: t as SafetyReads }
  } catch (e) {
    return { entries: {}, error: (e as Error).message.slice(0, 200) }
  }
}

/** Read whole, at this text, against this edge. */
export const safetyRead = (p: Page, entries: SafetyReads) => {
  const e = entries[fileOf(p)]
  return !!e && typeof e === 'object' && e.edge === SAFETY_EDGE && e.hash === safetyHash(p)
}

/**
 * Whether the gate's call would put a guide's text out that no one has read for the edge: a held one let out, or a new
 * language file passed at birth in a language whose new guides wait. Every other call, and every other kind, is the gate's.
 */
export function safetyBlocks(p: Page, action: 'pass' | 'hold' | 'release' | 'revert', o: { atHead: boolean; entries: SafetyReads; newFirst?: Record<Lang, boolean> }) {
  if (p.kind !== 'guides') return false
  const goingOut = action === 'release' || (action === 'pass' && !o.atHead && (o.newFirst ?? NEW_GUIDES_READ_FIRST)[p.lang])
  return goingOut && !safetyRead(p, o.entries)
}

/**
 * A pull request that does by hand what the gate does only at a read text (the chief of staff, 19 Dec 2026): takes `held`
 * off a guide's language file (`released`), or adds a language file with no hold in a language whose new guides wait
 * (`born`). `before` is the file at the commit the PR merges into (undefined: the PR adds it), `after` at its head
 * (undefined: the PR deletes it). scripts/hold-check.ts lets either through only at a text read for the edge.
 */
export function handRelease(before: { held?: unknown } | undefined, after: { held?: unknown } | undefined, lang: Lang, newFirst: Record<Lang, boolean> = NEW_GUIDES_READ_FIRST): 'released' | 'born' | undefined {
  if (!after || after.held) return undefined
  if (!before) return newFirst[lang] ? 'born' : undefined
  return before.held ? 'released' : undefined
}
