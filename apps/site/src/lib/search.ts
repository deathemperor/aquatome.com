import type { Translation } from '@aq/schema'

/**
 * The other names a species, breed or plant page is found by: its scientific name and a plant's former ones
 * (`synonyms`), its other names, the names of its old addresses, and, for names with đ, the name with d: "Cá dĩa" for
 * "Cá đĩa", as the South writes it, its tone kept for a word typed with it (scripts/search-marks.ts), and what "ca dia"
 * finds, as Pagefind matches every letter without its accents but đ. Set on the page's h1 as Pagefind `aka` metadata, which
 * is searched (ranked like the title, see the search page) but never shown in a result's excerpt.
 */
export const searchAliases = (t: Pick<Translation, 'name' | 'altNames' | 'redirectFrom'>, scientificName?: string, synonyms: string[] = []) => {
  // A renamed page may keep its old name as another name too ("Cá đĩa nâu"): each name once.
  const names = [...new Set([t.name, ...t.altNames, ...(t.redirectFrom ?? []).map(r => r.name).filter(Boolean)])]
  const former = synonyms.filter(s => !names.some(n => n.toLowerCase() === s.toLowerCase()))
  return [...(scientificName ? [scientificName] : []), ...former, ...names.slice(1), ...names.filter(n => /đ/i.test(n)).map(n => n.replaceAll('đ', 'd').replaceAll('Đ', 'D'))].join(', ')
}
