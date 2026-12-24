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

test('the workspace lockfile has no affected css-what versions', () => {
  const lock = readFileSync(new URL('../../../pnpm-lock.yaml', import.meta.url), 'utf8')
  const versions = [...lock.matchAll(/^ {2}css-what@((\d+)\.(\d+)\.\d+(?:-[^ :(]+)?)(?=[:(])/gm)]
  // Dependabot alerts 28–30 are fixed in css-what 8.1.0.
  const affected = new Set(versions
    .filter(([, , major, minor]) => Number(major) < 8 || (Number(major) === 8 && Number(minor) < 1))
    .map(([, version]) => version))
  assert.deepEqual([...affected], [])
})

test('the workspace lockfile has no affected domutils versions', () => {
  const lock = readFileSync(new URL('../../../pnpm-lock.yaml', import.meta.url), 'utf8')
  const versions = [...lock.matchAll(/^ {2}domutils@((\d+)\.(\d+)\.\d+(?:-[^ :(]+)?)(?=[:(])/gm)]
  // Dependabot alert 33 (GHSA-qx47-vpjg-465w) is fixed in domutils 4.1.0.
  const affected = new Set(versions
    .filter(([, , major, minor]) => Number(major) < 4 || (Number(major) === 4 && Number(minor) < 1))
    .map(([, version]) => version))
  assert.deepEqual([...affected], [])
})
