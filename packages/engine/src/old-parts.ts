import { execFileSync } from 'node:child_process'
import { readdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { SECTION_ORDER, type SpeciesEntity } from '@aq/schema'

type Part = SpeciesEntity['sections'][number]
const keyOf = (s: Part) => `${s.key}:${s.source}`
const order = (s: Part) => SECTION_ORDER.indexOf(s.key)

/**
 * A page's English parts, with the ones an older read of a source gave for as long as a language's text is still that
 * read's (schemas.ts Section.was). Reading a source again replaces its English parts whole, and each language's text only
 * once it is written and passes: one the gate refuses goes back to the old text (gate.ts), one under the translation's bar
 * stays the old text (localize.ts). Under parts the page no longer had, that text matched nothing and didn't show: on 18 Dec
 * 2026, 105 parts on 80 language pages, and no text at all on four.
 *
 * `before`: the page's parts as committed. `texts`: each language's parts. An old part stays while some language has its
 * text and lacks one of its source's new parts, and goes once none does. Its `refs` go: they number the pages the species
 * was researched from then, and a new research numbers its own.
 */
export function withOldParts(sections: Part[], before: Part[], texts: Record<string, string>[]): Part[] {
  const has = (t: Record<string, string>, k: string) => !!t[k]?.trim()
  const now = sections.filter(s => !s.was), keys = new Set(now.map(keyOf))
  const behind = (t: Record<string, string>, source: string) => now.some(s => s.source === source && s.html.trim() && !has(t, keyOf(s)))
  const old = new Map([...before, ...sections.filter(s => s.was)].filter(s => s.html.trim() && !keys.has(keyOf(s))).map(s => [keyOf(s), s]))
  const kept = [...old.values()].filter(s => texts.some(t => has(t, keyOf(s)) && behind(t, s.source))).map(({ refs: _, ...s }) => ({ ...s, was: true as const }))
  return kept.length || now.length < sections.length ? [...now, ...kept].sort((a, b) => order(a) - order(b)) : sections
}

/** withOldParts on each fish and plant page among `changed` (the files a cycle changed, from the repository's root), against the commit. Returns the pages written. */
export async function keepOldParts(root: string, changed: string[]): Promise<string[]> {
  const out: string[] = []
  for (const dir of new Set(changed.flatMap(f => /^content\/(?:species|plants)\/[^/]+(?=\/)/.exec(f) ?? []))) {
    const file = join(root, dir, 'entity.json')
    const raw = await readFile(file, 'utf8').catch(() => null)
    if (!raw) continue
    let before: Part[]
    try { before = (JSON.parse(execFileSync('git', ['show', `HEAD:${dir}/entity.json`], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] })) as { sections: Part[] }).sections } catch { continue } // a new page
    const e = JSON.parse(raw) as { sections: Part[] }
    const texts = await Promise.all((await readdir(join(root, dir))).filter(f => /^[a-z]{2}\.json$/.test(f)).map(async f => (JSON.parse(await readFile(join(root, dir, f), 'utf8')) as { sections?: Record<string, string> }).sections ?? {}))
    const sections = withOldParts(e.sections, before, texts)
    if (sections === e.sections) continue
    await writeFile(file, `${JSON.stringify({ ...e, sections }, null, 2)}\n`)
    out.push(dir.slice('content/'.length))
  }
  return out
}
