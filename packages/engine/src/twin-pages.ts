import { existsSync } from 'node:fs'
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { slugify } from '@aq/schema'
import { MISMATCHED, mismatchedKey } from './gbif'

/**
 * One fish never gets a second page. GBIF files some fish under two names and accepts both: ScotCat's "Tachysurus
 * trilineatus" and Glaser's "Pseudobagrus trilineatus" are one catfish on two pages, each with half the sources (the chief
 * of staff, 18 Dec 2026). So a new page doesn't open (run.ts, species-research.ts) when a page on file is likely its fish:
 * - its source gives that page's scientific name as a synonym, with the same epithet; or
 * - both are in one family with one epithet (its Latin ending aside: trilineatum, trilineatus), in two genera GBIF has
 *   moved another of our fish between.
 * Its source page waits in WAITING_PAGES, and the audit (audit.ts) lists it with the pairs already on file. A person settles
 * each: another fish goes in DIFFERENT_FISH; the same one gets its name a row in gbif.ts MISMATCHED (and page-folds.ts
 * FOLDS, when it has a page). Then its source page is read again: `pnpm engine run --sources <source> --only <url> --force`.
 *
 * On the same list, with no `twin`: a page from research that waits for a Vietnamese name (species-research.ts).
 */
export const WAITING_PAGES = 'engine-state/_waiting-pages.json'

/** Two fish that the rule takes for one, each pair read against its pages (18 Dec 2026). */
export const DIFFERENT_FISH: readonly (readonly [string, string])[] = [
  ['Aphyocharax anisitsi', 'Hyphessobrycon anisitsi'],
  ['Apistogramma steindachneri', 'Geophagus steindachneri'],
  ['Barilius malabaricus', 'Devario malabaricus'],
  ['Betta ocellata', 'Macropodus ocellatus'],
  ['Hyphessobrycon axelrodi', 'Paracheirodon axelrodi'],
  ['Hypostomus cochliodon', 'Panaque cochliodon'],
]

type Fish = { canonicalName: string; family?: string }
type OnFile = { id: string; name: string; family?: string }
type Synonyms = Record<string, string[]>
/** A new page that waits for a person: its species, and the page on file that is likely its fish. */
export type Waiting = { name: string; twin?: string; at: string }

const read = async <T>(file: string, none: T) => JSON.parse(await readFile(file, 'utf8').catch(() => JSON.stringify(none))) as T
const parts = (name: string) => { const [genus = '', ...rest] = name.trim().split(/\s+/); return { genus, stem: stem(rest.join('-').toLowerCase()) } }
const stem = (epithet: string) => epithet.replace(/(?:us|um|is|ii|a|e|i)$/, '').replace(/er$/, 'r')
const different = (a: string, b: string) => DIFFERENT_FISH.some(p => p.includes(a) && p.includes(b))

/** GBIF gives one of our fish a name in each of the two genera, with one epithet. */
const swapped = (synonyms: Synonyms, a: string, b: string) => Object.entries(synonyms).some(([name, others]) => {
  const n = parts(name)
  if (n.genus !== a && n.genus !== b) return false
  return others.some(o => { const p = parts(o); return p.genus === (n.genus === a ? b : a) && p.stem === n.stem })
})

const isTwin = (fish: Fish, page: OnFile, synonyms: Synonyms, sourceSays: string[]) => {
  const [a, b] = [parts(fish.canonicalName), parts(page.name)]
  if (fish.canonicalName === page.name || a.stem !== b.stem || different(fish.canonicalName, page.name)) return false
  if (sourceSays.some(s => s.trim().toLowerCase() === page.name.toLowerCase())) return true
  return a.genus !== b.genus && !!fish.family && fish.family === page.family && swapped(synonyms, a.genus, b.genus)
}

async function onFile(root: string, wanted: (id: string) => boolean): Promise<OnFile[]> {
  const ids = (await readdir(join(root, 'content/species')).catch(() => [] as string[])).filter(wanted).sort()
  const all = await Promise.all(ids.map(async id => ({ id, e: await read<{ scientificName?: string; family?: string } | null>(join(root, 'content/species', id, 'entity.json'), null) })))
  return all.flatMap(({ id, e }) => (e?.scientificName ? [{ id, name: e.scientificName, ...(e.family ? { family: e.family } : {}) }] : []))
}
const gbifSynonyms = (root: string) => read<Synonyms>(join(root, 'engine-state/_gbif-synonyms.json'), {})

/** The page on file that is likely a new page's fish, by id; undefined when there is none. `sourceSays`: the synonyms its source gives. */
export async function twinOf(root: string, fish: Fish, sourceSays: string[] = []): Promise<string | undefined> {
  const of = parts(fish.canonicalName).stem
  const pages = await onFile(root, id => stem(id.split('-').slice(1).join('-')) === of)
  if (!pages.length) return undefined
  const synonyms = await gbifSynonyms(root)
  return pages.find(p => isTwin(fish, p, synonyms, sourceSays))?.id
}

/** The pairs of pages on file that are likely one fish each, for a person to settle. */
export async function twinsOnFile(root: string): Promise<[string, string][]> {
  const [pages, synonyms] = [await onFile(root, () => true), await gbifSynonyms(root)]
  return pages.flatMap((a, i) => pages.slice(i + 1).filter(b => isTwin({ canonicalName: a.name, family: a.family }, b, synonyms, [])).map((b): [string, string] => [a.id, b.id]))
}

/**
 * The list without what research asked for and is settled: its fish has a page now, whoever opened it, or waits under the
 * name a person gave it since (gbif.ts MISMATCHED). A source's page stays until a read of
 * it finishes without holding it (run.ts).
 */
const stillWaits = (root: string, list: Record<string, Waiting>) => Object.fromEntries(Object.entries(list).filter(([key, w]) => {
  if (key !== w.name) return true
  const fish = MISMATCHED[mismatchedKey(key) ?? ''] ?? key
  return !(fish !== key && fish in list) && !existsSync(join(root, 'content/species', slugify(fish), 'entity.json'))
}))
const listed = (root: string) => read<Record<string, Waiting>>(join(root, WAITING_PAGES), {})
export const waitingPages = async (root: string) => stillWaits(root, await listed(root))

/** Puts a new page on the list (by its source page's address, or its name where it comes from research); with null, takes it off. */
export async function pageWaits(root: string, key: string, page: Waiting | null) {
  const before = await listed(root), next = { ...before }
  if (!page) delete next[key]
  else if (next[key]?.name !== page.name || next[key].twin !== page.twin) next[key] = page
  const all = stillWaits(root, next)
  if (JSON.stringify(all) === JSON.stringify(before)) return
  await mkdir(dirname(join(root, WAITING_PAGES)), { recursive: true })
  await writeFile(join(root, WAITING_PAGES), `${JSON.stringify(Object.fromEntries(Object.entries(all).sort(([a], [b]) => a.localeCompare(b))), null, 2)}\n`)
}
