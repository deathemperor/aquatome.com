import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test } from 'vitest'
import { GUIDE_SUBJECTS } from '../src/guide-subject'
import { GUIDE_LEGACY_USES_FILE, guideUseKey, readGuideLegacyUses } from '../src/photo-screen'

test('the list of guide photos that stay up on an older answer is the closed one of 26 Nov', async () => {
  // A new guide photo needs its own answer, so no line is ever added. None need be taken out: an answered one counts for
  // nothing. Once the build's log says none rests on an older answer, the file, its reader and this test go together.
  const content = join(fileURLToPath(new URL('../../../', import.meta.url)), 'content')
  const uses = await readGuideLegacyUses(content)
  expect(new Set(uses.map(use => guideUseKey(...use))).size).toBe(699)
  expect(uses.filter(([, subject]) => !GUIDE_SUBJECTS.has(subject))).toEqual([])
  expect(createHash('sha256').update(await readFile(join(content, GUIDE_LEGACY_USES_FILE))).digest('hex'), `${GUIDE_LEGACY_USES_FILE} changed`)
    .toBe('279208673cb65c11434a1a4d0c2e8d7552c9fd999a143a2d873b32f3c526c519')
})
