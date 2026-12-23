import { readFileSync } from 'node:fs'
import { mkdtemp, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test } from 'vitest'
import { phonePhotos, REFUSED_IN_A_ROW } from '../src/phone-photos'

const ours = (name: string) => `https://media.aquatome.com/processed/${name}.webp`
const repaired = [{ method: 'mark-removal' as const, date: '2026-12-01', originalHash: 'a'.repeat(64) }]
/** A store that takes every copy but those it refuses; `bad`: the photos that can't be read as a picture. */
const store = (refuses: Record<string, string> = {}, bad: string[] = []) => {
  const asked: string[] = [], stored: string[] = []
  return {
    asked, stored, refuses,
    get: async (u: string) => { asked.push(u); return new TextEncoder().encode(u) },
    copy: async (bytes: Uint8Array) => {
      if (bad.includes(new TextDecoder().decode(bytes))) throw new Error('Input buffer contains unsupported image format')
      return { data: bytes, width: 800 }
    },
    putPhone: async (key: string, data: Uint8Array) => {
      const why = refuses[new TextDecoder().decode(data)]
      if (why) throw new Error(why)
      stored.push(key)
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
})

// The fourth read of #1972, 18 Dec 2026: a photo at fault counted as the store's refusal, and these heads were too few to
// show a count that never starts again.
test('photos that can\'t be fetched or read never end a run, nor do copies refused here and there', async () => {
  const heads = Array.from({ length: 90 }, (_, i) => ({ url: ours(`p${i}`), width: 1200 })), urls = heads.map(h => h.url)
  const gone = urls.slice(0, 25), bad = urls.slice(25, 50), refused = urls.slice(50).filter((_, i) => i % 4), d = store(Object.fromEntries(refused.map(u => [u, 'R2 upload 400: no'])), bad)
  expect([gone, bad, refused].every(x => x.length > REFUSED_IN_A_ROW)).toBe(true)
  const r = await phonePhotos(heads, await recordFile(), { ...d, get: async u => { if (gone.includes(u)) throw new Error('HTTP 404'); return d.get(u) } }, { limit: 90 })
  expect(r).toMatchObject({ made: 10, left: 0 })
})

test('a record that can\'t be written ends the run: no copy made after it would be known', async () => {
  const d = store(), heads = ['a', 'b'].map(n => ({ url: ours(n), width: 1200 }))
  await expect(phonePhotos(heads, join(await mkdtemp(join(tmpdir(), 'aq-phone-')), 'no-such-folder', '_photo-phone.json'), d, { limit: 10 })).rejects.toThrow()
  expect(d.asked).toEqual([ours('a')])
})

// Three parts of a cycle run the photo steps side by side: in each, every copy would be made three times over.
test('the cycle makes the copies in its photos part alone', () => {
  const cycle = readFileSync(fileURLToPath(new URL('../../../scripts/engine-cycle.sh', import.meta.url)), 'utf8')
  expect(cycle.match(/^.*pnpm engine phone-photos.*$/gm)).toEqual([expect.stringMatching(/^ {2}if part photos; then pnpm engine phone-photos /)])
})
