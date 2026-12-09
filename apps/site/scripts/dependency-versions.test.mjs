import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

test('the workspace lockfile has no unpatched ws 8 version', () => {
  const lock = readFileSync(new URL('../../../pnpm-lock.yaml', import.meta.url), 'utf8')
  const versions = [...lock.matchAll(/^ {2}ws@(8\.(\d+)\.\d+)(?:-(?:[^ :(]+))?(?=[:(])/gm)]
  const affected = new Set(versions.filter(([, , minor]) => Number(minor) < 23).map(([, version]) => version))
  // GHSA-37g9-w4hg-h9qr is fixed in ws 8.23.0 and later in the 8.x line.
  assert.deepEqual([...affected], [])
})
