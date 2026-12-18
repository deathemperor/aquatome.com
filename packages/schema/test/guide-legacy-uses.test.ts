import { spawnSync } from 'node:child_process'
import { access, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test } from 'vitest'
import { guidePhotoWaits, guideUseKey, keepGuideLegacyUses, readGuideLegacyUses } from '../src/photo-screen'

test('the checked-in legacy guide baseline may only shrink', async () => {
  const root = fileURLToPath(new URL('../../../', import.meta.url))
  const file = 'content/guide-legacy-photo-uses.json'
  await access(new URL(`../../../${file}`, import.meta.url))
  const content = join(root, 'content')
  const current = await readGuideLegacyUses(content)
  const keys = current.map(use => guideUseKey(...use))
  expect(keys.length).toBeLessThanOrEqual(699)
  expect(new Set(keys).size).toBe(keys.length)
  const looks = JSON.parse(await readFile(join(root, 'engine-state', '_photo-guides.json'), 'utf8')) as Record<string, unknown>
  const { pendingLegacy } = await guidePhotoWaits(content, looks)
  expect(keys.filter(key => !pendingLegacy.has(key)), `These lines of ${file} no longer stand, so take them out. The guide lost the photo, the photo has its ` +
    "answer, or the guide's new title is about another kind (then the photo waits off the site for the guides' own look: keep the old title's kind to keep it up)").toEqual([])
  const command = (args: string[]) => spawnSync('git', args, { cwd: root, encoding: 'utf8' })
  // Where this branch or run left main, not main's tip: the engine may have taken lines out there since.
  const main = command(['merge-base', 'HEAD', 'refs/remotes/origin/main']).stdout.trim()
  for (const base of new Set(['HEAD', process.env.AQ_GUIDE_BASELINE_REF || main || 'HEAD'])) {
    const prior = command(['show', `${base}:${file}`])
    if (prior.status !== 0) {
      expect(command(['cat-file', '-t', base]).stdout.trim()).toBe('commit')
      expect(prior.stderr).toMatch(/does not exist in|exists on disk, but not in/)
      continue
    }
    const previous = new Set<string>((JSON.parse(prior.stdout) as string[][]).map(use => JSON.stringify(use)))
    expect(keys.filter(key => !previous.has(key))).toEqual([])
  }
})

test('pruning a legacy baseline cannot add a new guide use', () => {
  const retained: [string, string, string] = ['g', 'platy', 'https://media.example/old.webp']
  expect(keepGuideLegacyUses([retained, ['done', 'platy', retained[2]]],
    new Set([guideUseKey(...retained), guideUseKey('new', 'platy', retained[2])]))).toEqual([retained])
})
