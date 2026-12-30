import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { atOnce, deleteRefused, inTurns, localManifest, planDelete, planPut, type Manifest } from '../../scripts/site-files-load'

test("the build's files of the three groups, and none other", () => {
  const dist = mkdtempSync(join(tmpdir(), 'site-files-'))
  try {
    const files: Record<string, string> = { 'index.md': '# home', 'index.html': '<p>', 'ca/betta/index.md': '# betta', 'ca/betta/index.html': '<p>',
      'pagefind/pagefind-entry.json': '{}', 'pagefind/fragment/vi_1.pf_fragment': 'f', 'app/range/1-ab.png': 'png', 'app/range/1-ab.json': 'no', '_astro/a.js': 'js' }
    for (const [p, b] of Object.entries(files)) { mkdirSync(join(dist, p, '..'), { recursive: true }); writeFileSync(join(dist, p), b) }
    const m = localManifest(dist)
    expect(Object.keys(m).sort()).toEqual(['/app/range/1-ab.png', '/ca/betta/index.md', '/index.md', '/pagefind/fragment/vi_1.pf_fragment', '/pagefind/pagefind-entry.json'])
    expect(m['/index.md']![1]).toBe(6)
    expect(m['/index.md']![0]).toMatch(/^[0-9a-f]{64}$/)
  } finally { rmSync(dist, { recursive: true, force: true }) }
})

test('a put sends the new and changed files, the entry file last, and keeps the old entries until the delete', () => {
  const remote: Manifest = { '/index.md': ['a', 1], '/pagefind/pagefind-entry.json': ['old', 2], '/pagefind/fragment/old.pf_fragment': ['o', 3] }
  const local: Manifest = { '/index.md': ['a', 1], '/pagefind/pagefind-entry.json': ['new', 2], '/pagefind/fragment/new.pf_fragment': ['n', 3], '/ca/x/index.md': ['x', 4] }
  const { send, pending, manifest } = planPut(local, remote)
  expect(send).toEqual(['/ca/x/index.md', '/pagefind/fragment/new.pf_fragment', '/pagefind/pagefind-entry.json'])
  // Written first: the old manifest without what is about to be sent.
  expect(pending).toEqual({ '/index.md': ['a', 1], '/pagefind/fragment/old.pf_fragment': ['o', 3] })
  expect(Object.keys(manifest).sort()).toEqual(['/ca/x/index.md', '/index.md', '/pagefind/fragment/new.pf_fragment', '/pagefind/fragment/old.pf_fragment', '/pagefind/pagefind-entry.json'])
  expect(manifest['/pagefind/pagefind-entry.json']).toEqual(['new', 2])
  const { gone, manifest: after } = planDelete(local, manifest)
  expect(gone).toEqual(['/pagefind/fragment/old.pf_fragment'])
  expect(after).toEqual(local)
  expect(planPut(local, local).send).toEqual([])
  // An entry the route could never have written is named, not sent.
  const odd = planDelete(local, { ...manifest, '/owner-feedback/r1.json': ['z', 1] })
  expect(odd.gone).toEqual(['/pagefind/fragment/old.pf_fragment'])
  expect(odd.foreign).toEqual(['/owner-feedback/r1.json'])
})

test('a delete is refused when the build is short of a fifth of a group, and not when files are only renamed', () => {
  const remote: Manifest = Object.fromEntries([...Array(10).keys()].flatMap(i => [[`/ca/p${i}/index.md`, ['m', 1]], [`/pagefind/f/${i}.pf_fragment`, ['f', 1]]]))
  const noSearch = Object.fromEntries(Object.entries(remote).filter(([a]) => a.endsWith('.md')))
  expect(deleteRefused(noSearch, remote)).toBe('the build has 0 pagefind files, the manifest 10')
  expect(deleteRefused(Object.fromEntries(Object.entries(remote).slice(0, 16)), remote)).toBe('')
  expect(deleteRefused(Object.fromEntries(Object.entries(remote).slice(0, 10)), remote)).toMatch(/5 md files.*5 pagefind files/)
  const renamed = Object.fromEntries(Object.entries(remote).map(([a, v]) => [a.replace('.pf_fragment', 'b.pf_fragment'), v]))
  expect(planDelete(renamed, remote).gone).toHaveLength(10)
  expect(deleteRefused(renamed, remote)).toBe('')
  expect(deleteRefused(remote, {})).toBe('')
})

test('sends at a time: an unset, empty, zero or odd variable is 12, and every item is done or it throws', async () => {
  for (const v of [undefined, '', '0', '-3', 'x', '1.5', '99']) expect(atOnce(v), String(v)).toBe(12)
  expect(atOnce('4')).toBe(4)
  await expect(inTurns([1, 2], 0, async () => {})).rejects.toThrow(/0 at a time/)
  const seen: number[] = []
  await inTurns([1, 2, 3, 4, 5], 2, async n => { seen.push(n) })
  expect(seen.sort()).toEqual([1, 2, 3, 4, 5])
  let started = 0
  await expect(inTurns([1, 2, 3, 4, 5, 6], 1, async n => { started++; if (n === 2) throw new Error('refused') })).rejects.toThrow('refused')
  expect(started).toBe(2)
})
