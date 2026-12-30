import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { localManifest, planDelete, planPut, type Manifest } from '../../scripts/site-files-load'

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
  const { send, manifest } = planPut(local, remote)
  expect(send).toEqual(['/ca/x/index.md', '/pagefind/fragment/new.pf_fragment', '/pagefind/pagefind-entry.json'])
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
