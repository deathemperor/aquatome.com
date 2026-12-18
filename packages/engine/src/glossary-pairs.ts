import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { sentences } from './glossary-facts'

/**
 * A glossary entry names a fish or plant the site has a page for as "page name (scientific name)" at its first mention,
 * then by the page name alone (the chief of staff's ruling of 22 Nov 2026, way (b), on the Writing Lead's answers: "no
 * matcher; 'page name (scientific name)' at an entry's first mention of a fish or plant with a page, the scientific name
 * exactly as the page stores it, then the page name alone; the pair checked exactly by code"). The fact check had stopped
 * Đặc hữu twice on "Cá neon Việt Nam", the page's name for Tanichthys micagemmae, which no fact writes; the way that
 * matched the facts' names to the pages (#1809) was closed unmerged.
 *
 * The Writing Lead's exceptions: a heading, a pointer to another page and link text that only points take no pair; a
 * group isn't a page; a page named by its Latin name needs none; a page name with its own bracket takes its first part.
 */

/** A fish's or plant's page: its own name as the page has it, and its scientific name as the page stores it. */
export type SpeciesPage = { name: string; scientific: string }

/** Every species and plant page with a scientific name. */
export async function speciesPages(root: string): Promise<SpeciesPage[]> {
  const out: SpeciesPage[] = []
  for (const kind of ['species', 'plants']) {
    const base = join(root, 'content', kind)
    for (const x of (await readdir(base).catch(() => [] as string[])).sort()) {
      const v = await readFile(join(base, x, 'vi.json'), 'utf8').then(JSON.parse).catch(() => null) as { name?: string } | null
      const e = await readFile(join(base, x, 'entity.json'), 'utf8').then(JSON.parse).catch(() => null) as { scientificName?: string } | null
      const scientific = e?.scientificName?.normalize('NFC').trim()
      if (v?.name && scientific) out.push({ name: v.name.normalize('NFC').trim(), scientific })
    }
  }
  return out
}

/** A page's name as an entry writes it: the part before its own bracket ("Cá betta" of "Cá betta (cá xiêm)"). */
export const ownName = (p: { name: string }) => p.name.replace(/\s*\(.*$/s, '').trim()
/**
 * Named by its Latin name: its name holds its whole scientific name, in any case ("Cá Abbottina rivularis", "Cây crinum
 * calamistratum"). It needs no bracket, since the name says it.
 */
const latinNamed = (p: SpeciesPage) => ownName(p).toLowerCase().includes(p.scientific.toLowerCase())
/** The same name but for its first letter's case: mid-sentence a page's name starts in lower case ("như cá neon vua"). */
const same = (a: string, b: string) => a.length === b.length && a.slice(1) === b.slice(1) && a[0]!.toLowerCase() === b[0]!.toLowerCase()
const escape = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/** Whether a text ends with a name, as whole words. */
const endsWith = (text: string, name: string) => {
  const t = text.trimEnd()
  return t.length >= name.length && same(t.slice(-name.length), name) && !/[\p{L}\p{M}\p{N}]$/u.test(t.slice(0, -name.length))
}
/** A name as whole words anywhere in a text, its first letter in either case. */
const nameIn = (text: string, name: string) => new RegExp(`(?<![\\p{L}\\p{M}\\p{N}])(?:${escape(name[0]!.toLowerCase())}|${escape(name[0]!.toUpperCase())})${escape(name.slice(1))}(?![\\p{L}\\p{M}\\p{N}])`, 'u').test(text)
/**
 * A bracket written as a scientific or an English name is: a genus's initial, or a capitalised word and a lower-case word, a
 * cultivar's quote, "×" ("Paracheirodon innesi", "P. innesi", "Micranthemum 'Monte Carlo'", "Neon tetra"). Not a gloss in
 * Vietnamese ("con non"), a place ("Rio Negro") or a reading ("pH 6"): the rules read judges what this leaves, two capitalised
 * words ("Neon Tetra", written as a place is) among it.
 */
const NAME_LIKE = /^[A-Z]\.\s|^[A-Z][A-Za-z-]*\.?\s+(?:['"‘’“”×]|[a-z]+\.?(?![\p{L}\p{N}]))/u
/** The entry's words in a note, their own quotation marks written \", so what the note quotes reads back whole (`quotes`). */
const quoted = (text: string) => `"${text.replace(/["“”]/g, '\\$&')}"`
/** A bracket and the last few words before it, quoted. */
const lead = (before: string, inside: string) => quoted(`${before.trimEnd().split(/\s+/).slice(-6).join(' ')} (${inside})`)

export type PairCheck = {
  /** Notes for the rewrite: a pair that isn't the page's name and its scientific name exactly stops (rule 6); a mention before its pair, a pair written again and one a page's name makes needless are advice (rule 16). */
  notes: string[]
  /** "page name = scientific name", one a page the entry pairs exactly, for the fact check: never a name or a scientific name two pages share. */
  pairs: string[]
}

/**
 * The pairs an entry writes, each checked against the site's pages exactly. A bracket that is a page's scientific name as
 * stored must follow that page's name (its first part, the first letter's case aside), and no longer page's name that ends
 * the same way ("Cây Vallisneria" is not the page "Vallisneria"); a bracket written as a name (NAME_LIKE) after a page's
 * name must be that page's scientific name as stored. Either break stops the save (rule 6). A page's name written before its
 * first pair, outside headings and the house forms (`pass`), and a page paired twice are advice (rule 16): code can't tell a
 * page's name from the same words used of a group, so a missing pair is never a stop. Nor is a genus in brackets after words
 * that are no page's name ("cá đòng đong (Puntius)"), though a page stores that genus alone. Nothing here looks for a page's
 * name the entry doesn't pair. What a bracket here isn't judged on, the rules read judges: rule 6 leaves it only the exact
 * pair. The read's verdict on whether the facts carry the species stays the read's: the pairs only say which species a name
 * means.
 */
export function pairCheck(e: { definition: string; body: string }, pages: SpeciesPage[], pass: (text: string) => boolean = () => false): PairCheck {
  const bySci = new Map<string, SpeciesPage[]>()
  const byName = new Map<string, SpeciesPage[]>()
  for (const p of pages) {
    if (!ownName(p)) continue
    bySci.set(p.scientific, [...(bySci.get(p.scientific) ?? []), p])
    const k = ownName(p).toLowerCase()
    byName.set(k, [...(byName.get(k) ?? []), p])
  }
  // The pages whose name a text ends with, in any case, as whole words (as endsWith: after a space, "/" or a dash), the
  // longest name only ("Cây Vallisneria", not "Vallisneria").
  const longestName = Math.max(0, ...[...byName.keys()].map(k => k.length))
  const named = (before: string): SpeciesPage[] => {
    const t = before.trimEnd().toLowerCase()
    for (let i = Math.max(0, t.length - longestName); i < t.length; i++) {
      const ps = /[\p{L}\p{M}\p{N}]$/u.test(t.slice(0, i)) ? undefined : byName.get(t.slice(i))
      if (ps) return ps
    }
    return []
  }
  const notes: string[] = []
  const first = new Map<SpeciesPage, { at: number; offset: number; text: string }>()
  const list = sentences(e).map(s => ({ ...s, text: s.text.normalize('NFC') }))
  list.forEach((s, at) => {
    for (const m of s.text.matchAll(/\(([^()]+)\)/g)) {
      const inside = m[1]!.trim(), before = s.text.slice(0, m.index)
      const exact = bySci.get(inside)
      const longest = named(before)
      if (exact) {
        const p = exact.find(q => endsWith(before, ownName(q)) && longest.includes(q))
        if (!p) {
          // A page that stores a genus alone: the genus after a group's words is the group's, not that page's.
          if (!inside.includes(' ') && !longest.length) continue
          const n = ownName(exact[0]!)
          notes.push(`Rule 6: ${lead(before, inside)}: the site's page for ${inside} is named "${n}": ${latinNamed(exact[0]!) ? `write "${n}", with no brackets: the name holds its scientific name` : `write "${n} (${inside})" at its first mention, then "${n}" alone`}.`)
          continue
        }
        // A heading takes no pair, so one there is no first mention.
        if (s.head) continue
        if (latinNamed(p)) notes.push(`Rule 16: "${ownName(p)} (${inside})": the name already holds its scientific name: write "${ownName(p)}" alone.`)
        else if (first.has(p)) notes.push(`Rule 16: "${ownName(p)} (${inside})" again: after its first mention, write "${ownName(p)}" alone.`)
        if (!first.has(p)) first.set(p, { at, offset: m.index, text: s.text })
        continue
      }
      const p = longest[0]
      // The page's own bracket ("Cây tiền xu bò (Creeping Jenny)") is its name as the page has it.
      if (!p || latinNamed(p) || longest.some(q => q.name.toLowerCase().startsWith(`${ownName(q)} (${inside})`.toLowerCase()))) continue
      // Two names in one bracket are no pair: the rules read's.
      if (/,|\svà\s/u.test(inside)) continue
      if (NAME_LIKE.test(inside) || inside.toLowerCase() === p.scientific.toLowerCase()) notes.push(`Rule 6: ${lead(before, inside)}: the page "${ownName(p)}" stores its scientific name as "${p.scientific}": write "${ownName(p)} (${p.scientific})", the scientific name exactly as the page stores it.`)
    }
  })
  for (const [p, f] of first) {
    if (latinNamed(p)) continue
    const n = ownName(p)
    // Another page's longer name that holds this one ("Cá betta Mahachai") is that page's, not a mention of this.
    const longer = [...byName.keys()].filter(k => k.length > n.length && k.includes(n.toLowerCase())).sort((a, b) => b.length - a.length)
    const mentions = (t: string) => nameIn(longer.reduce((x, k) => x.replace(new RegExp(`(?<![\\p{L}\\p{M}\\p{N}])${escape(k)}(?![\\p{L}\\p{M}\\p{N}])`, 'giu'), ' '), t), n)
    // In a sentence before it, or earlier in its own (the pair's own name taken off the end).
    const own = f.text.slice(0, f.offset).trimEnd().slice(0, -n.length)
    const earlier = list.slice(0, f.at).find(s => !s.head && !pass(s.text) && mentions(s.text))?.text ?? (mentions(own) ? f.text : undefined)
    if (earlier) notes.push(`Rule 16: "${n}" stands in ${quoted(earlier)} before "${n} (${p.scientific})": write the pair at its first mention outside headings, and "${n}" alone after it.`)
  }
  const pairs = [...first.keys()].filter(p => bySci.get(p.scientific)!.length === 1 && byName.get(ownName(p).toLowerCase())!.length === 1).map(p => `${ownName(p)} = ${p.scientific}`)
  return { notes, pairs }
}
