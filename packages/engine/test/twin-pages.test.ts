import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { auditPictures } from '../src/audit'
import { DIFFERENT_FISH, pageWaits, twinOf, twinsOnFile, WAITING_PAGES, waitingPages } from '../src/twin-pages'

/** A site with these fish, and GBIF's other names for some. */
async function site(fish: Record<string, string>, synonyms: Record<string, string[]> = {}) {
  const root = await mkdtemp(join(tmpdir(), 'twins-'))
  for (const [scientificName, family] of Object.entries(fish)) {
    const dir = join(root, 'content/species', scientificName.toLowerCase().replace(/ /g, '-'))
    await mkdir(dir, { recursive: true })
    await writeFile(join(dir, 'entity.json'), JSON.stringify({ scientificName, family }))
  }
  await mkdir(join(root, 'engine-state'))
  await writeFile(join(root, 'engine-state/_gbif-synonyms.json'), JSON.stringify(synonyms))
  return root
}
// GBIF moved another of our catfish from Pseudobagrus to Tachysurus.
const MOVED = { 'Tachysurus fulvidraco': ['Pelteobagrus fulvidraco', 'Pseudobagrus fulvidraco'] }

test('a fish on file under another genus GBIF moves our fish to or from, with its epithet in either Latin ending, is the new page\'s', async () => {
  const root = await site({ 'Tachysurus trilineatus': 'Bagridae', 'Corydoras trilineatus': 'Callichthyidae' }, MOVED)
  expect(await twinOf(root, { canonicalName: 'Pseudobagrus trilineatus', family: 'Bagridae' })).toBe('tachysurus-trilineatus')
  expect(await twinOf(root, { canonicalName: 'Pseudobagrus trilineatum', family: 'Bagridae' })).toBe('tachysurus-trilineatus')
  // "-er" and "-era" are one word in two genders, as "-us" and "-um" are.
  const fin = await site({ 'Tachysurus velifer': 'Bagridae' }, MOVED)
  expect(await twinOf(fin, { canonicalName: 'Pseudobagrus velifera', family: 'Bagridae' })).toBe('tachysurus-velifer')
  // Another epithet, another family, its own page, or a genus GBIF moves none of our fish from: another fish.
  expect(await twinOf(root, { canonicalName: 'Pseudobagrus tokiensis', family: 'Bagridae' })).toBeUndefined()
  expect(await twinOf(root, { canonicalName: 'Pseudobagrus trilineatus', family: 'Siluridae' })).toBeUndefined()
  expect(await twinOf(root, { canonicalName: 'Tachysurus trilineatus', family: 'Bagridae' })).toBeUndefined()
  expect(await twinOf(root, { canonicalName: 'Mystus trilineatus', family: 'Bagridae' })).toBeUndefined()
})

test('a source that gives the page on file as a synonym says they are one, whatever GBIF has; a synonym with another epithet says nothing', async () => {
  const root = await site({ 'Pseudobagrus trilineatus': 'Bagridae', 'Amphilius platychir': 'Amphiliidae' })
  expect(await twinOf(root, { canonicalName: 'Tachysurus trilineatus', family: 'Bagridae' }, ['Leiocassis trilineatus', 'Pseudobagrus trilineatus'])).toBe('pseudobagrus-trilineatus')
  expect(await twinOf(root, { canonicalName: 'Amphilius uranoscopus', family: 'Amphiliidae' }, ['Amphilius platychir'])).toBeUndefined()
})

test('a pair a person read as two fish stays two pages', async () => {
  const synonyms = { 'Hyphessobrycon simulans': ['Paracheirodon simulans'] }
  const root = await site({ 'Paracheirodon axelrodi': 'Characidae', 'Paracheirodon sterbai': 'Characidae' }, synonyms)
  expect(DIFFERENT_FISH).toContainEqual(['Hyphessobrycon axelrodi', 'Paracheirodon axelrodi'])
  expect(await twinOf(root, { canonicalName: 'Hyphessobrycon axelrodi', family: 'Characidae' })).toBeUndefined()
  expect(await twinOf(root, { canonicalName: 'Hyphessobrycon sterbai', family: 'Characidae' })).toBe('paracheirodon-sterbai')
})

test('what waits is kept once by its source page and leaves the list when settled; the audit lists it beside the pairs on file', async () => {
  const root = await site({ 'Tachysurus trilineatus': 'Bagridae', 'Pseudobagrus trilineatus': 'Bagridae' }, MOVED)
  const url = 'https://example.com/leiocassis-trilineatus'
  await pageWaits(root, url, null) // nothing to take off: no file is made
  await expect(readFile(join(root, WAITING_PAGES), 'utf8')).rejects.toThrow()
  await pageWaits(root, url, { name: 'Leiocassis trilineatus', twin: 'tachysurus-trilineatus', at: '2026-12-18' })
  await pageWaits(root, url, { name: 'Leiocassis trilineatus', twin: 'tachysurus-trilineatus', at: '2026-12-19' })
  expect(await waitingPages(root)).toEqual({ [url]: { name: 'Leiocassis trilineatus', twin: 'tachysurus-trilineatus', at: '2026-12-18' } })
  await pageWaits(root, 'Elassoma gilberti', { name: 'Elassoma gilberti', at: '2026-12-18' })
  const pairs = await twinsOnFile(root)
  expect(pairs).toEqual([['pseudobagrus-trilineatus', 'tachysurus-trilineatus']])
  const { markdown } = await auditPictures(join(root, 'content'), undefined, undefined, { pairs, waiting: await waitingPages(root) })
  expect(markdown).toContain('## One fish, two pages? (1)\n\n- species/pseudobagrus-trilineatus and species/tachysurus-trilineatus\n')
  expect(markdown).toContain(`## No second page opened: its fish likely has one (1)\n\n- Leiocassis trilineatus — likely the fish on species/tachysurus-trilineatus: ${url}\n`)
  expect((await auditPictures(join(root, 'content'), undefined, undefined, { pairs, waiting: { 'Leiocassis trilineatus': { name: 'Leiocassis trilineatus', twin: 'tachysurus-trilineatus', at: '2026-12-18' } } })).markdown).toContain('species/tachysurus-trilineatus: asked for from research\n')
  expect(markdown).toContain('## New pages that wait for a Vietnamese name (1)\n\n- Elassoma gilberti: `pnpm engine species "Elassoma gilberti" --vi-name "Cá …" --redo`\n')
  await pageWaits(root, url, null)
  await pageWaits(root, 'Elassoma gilberti', null)
  expect(await waitingPages(root)).toEqual({})
})

// The reads of #1993: such an entry stayed on the list for good once its page was there by another way.
test('what research asked for leaves the list once its fish has a page, whoever opened it, or waits under the name a person gave it; a source page stays', async () => {
  const root = await site({ 'Corydoras arcuatus': 'Callichthyidae', 'Elassoma gilberti': 'Elassomatidae' })
  const waits = (name: string, twin?: string) => ({ name, ...(twin ? { twin } : {}), at: '2026-12-18' })
  const url = 'https://example.com/elassoma-gilberti', source = { [url]: waits('Elassoma gilberti', 'elassoma-okatie') }
  const stored = async () => JSON.parse(await readFile(join(root, WAITING_PAGES), 'utf8'))
  // gbif.ts MISMATCHED: "Brochis arcuatus" is Corydoras arcuatus, "Megalamphodus rosaceus" is Hyphessobrycon rosaceus, and
  // "Liobagrus chengduensis" is itself, only not in GBIF's backbone.
  const itself = { 'Liobagrus chengduensis': waits('Liobagrus chengduensis') }
  await writeFile(join(root, WAITING_PAGES), JSON.stringify({
    ...source, ...itself, 'Elassoma gilberti': waits('Elassoma gilberti'), 'Brochis arcuatus': waits('Brochis arcuatus', 'corydoras-arcuatus'), 'Megalamphodus rosaceus': waits('Megalamphodus rosaceus'),
  }))
  expect(await waitingPages(root)).toEqual({ ...source, ...itself, 'Megalamphodus rosaceus': waits('Megalamphodus rosaceus') })
  await pageWaits(root, 'Hyphessobrycon rosaceus', waits('Hyphessobrycon rosaceus'))
  expect(await stored()).toEqual({ ...source, ...itself, 'Hyphessobrycon rosaceus': waits('Hyphessobrycon rosaceus') })
  await pageWaits(root, url, null)
  expect(await stored()).toEqual({ ...itself, 'Hyphessobrycon rosaceus': waits('Hyphessobrycon rosaceus') })
})
