import { readFileSync } from 'node:fs'
import { mkdtemp, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test } from 'vitest'
import { phonePhotos, REFUSED_IN_A_ROW } from '../src/phone-photos'

const ours = (name: string) => `https://media.aquatome.com/processed/${name}.webp`
const repaired = [{ method: 'mark-removal' as const, date: '2026-12-01', originalHash: 'a'.repeat(64) }]
const store = (refuses: Record<string, string> = {}) => {
  const asked: string[] = [], stored: string[] = []
  return {
    asked, stored, refuses,
    get: async (u: string) => { asked.push(u); return new TextEncoder().encode(u) },
    putPhone: async (key: string, bytes: Uint8Array) => {
      const why = refuses[new TextDecoder().decode(bytes)]
      if (why) throw new Error(why)
      stored.push(key)
      return 800
    },
  }
}
const recordFile = async () => join(await mkdtemp(join(tmpdir(), 'aq-phone-')), '_photo-phone.json')
const read = async (f: string) => JSON.parse(await readFile(f, 'utf8')) as Record<string, number>

test('a head wider than the copy gets one, and a repaired head at any width; each photo once, a few a run', async () => {
  const record = await recordFile(), d = store()
  const heads = [
    { url: ours('wide'), width: 1200 }, { url: ours('narrow'), width: 800 }, { url: ours('repaired'), width: 640, altered: repaired },
    { url: ours('wide'), width: 1200 }, // two pages share it
    { url: 'https://images.unsplash.com/photo-1?w=1080', width: 1080 }, { url: ours('wide-2'), width: 900 },
  ]
  expect(await phonePhotos(heads, record, d, { limit: 2 })).toEqual({ made: 2, left: 1, failed: [] })
  expect(d.stored).toEqual(['processed/wide-800.webp', 'processed/repaired-800.webp'])
  expect(await read(record)).toEqual({ [ours('wide')]: 800, [ours('repaired')]: 800 })
  expect(await phonePhotos(heads, record, d, { limit: 2 })).toEqual({ made: 1, left: 0, failed: [] })
  expect(await phonePhotos(heads, record, d, { limit: 2 })).toEqual({ made: 0, left: 0, failed: [] })
  expect(d.asked).toEqual([ours('wide'), ours('repaired'), ours('wide-2')])
})

test('a photo that fails is not recorded and is tried again; a store asked too often ends the run, what was stored kept', async () => {
  const record = await recordFile()
  const heads = ['a', 'b', 'c', 'd'].map(n => ({ url: ours(n), width: 1200 }))
  const d = store({ [ours('b')]: 'R2 upload 500: no', [ours('c')]: 'R2 upload 429: too many' })
  const r = await phonePhotos(heads, record, d, { limit: 10 })
  expect(r).toEqual({ made: 1, left: 1, failed: [`${ours('b')}: R2 upload 500: no`, `${ours('c')}: R2 upload 429: too many`] })
  expect(d.asked).not.toContain(ours('d'))
  expect(await read(record)).toEqual({ [ours('a')]: 800 })
  expect(await phonePhotos(heads, record, store(), { limit: 10 })).toEqual({ made: 3, left: 0, failed: [] })
})

test('a run cut short keeps what it made; one where the store refuses every copy ends early', async () => {
  const record = await recordFile(), heads = Array.from({ length: 50 }, (_, i) => ({ url: ours(`p${i}`), width: 1200 }))
  const d = store(), kept: string[][] = []
  await phonePhotos(heads, record, { ...d, get: async u => { kept.push(Object.keys(await read(record).catch(() => ({})))); return d.get(u) } }, { limit: 3 })
  expect(kept).toEqual([[], [ours('p0')], [ours('p0'), ours('p1')]])
  const no = store(Object.fromEntries(heads.map(h => [h.url, 'R2 upload 403: no'])))
  expect(await phonePhotos(heads, await recordFile(), no, { limit: 50 })).toMatchObject({ made: 0, left: 50 - REFUSED_IN_A_ROW })
  expect(no.asked).toHaveLength(REFUSED_IN_A_ROW)
  // Photos that can't be read, first in line every run, never keep the rest from theirs; nor do copies refused here and there.
  const some = store(Object.fromEntries(heads.filter((_, i) => i % 2).map(h => [h.url, 'R2 upload 400: no'])))
  const unread = { ...some, get: async (u: string) => { if (heads.findIndex(h => h.url === u) < 25) throw new Error('HTTP 404'); return some.get(u) } }
  expect(await phonePhotos(heads, await recordFile(), unread, { limit: 50 })).toMatchObject({ made: 12, left: 0 })
})

// Three parts of a cycle run the photo steps side by side: in each, every copy would be made three times over.
test('the cycle makes the copies in its photos part alone', () => {
  const cycle = readFileSync(fileURLToPath(new URL('../../../scripts/engine-cycle.sh', import.meta.url)), 'utf8')
  expect(cycle.match(/^.*pnpm engine phone-photos.*$/gm)).toEqual([expect.stringMatching(/^ {2}if part photos; then pnpm engine phone-photos /)])
})
