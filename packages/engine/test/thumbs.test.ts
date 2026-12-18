import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { backfillThumbs, phoneHeads } from '../src/thumbs'

test('makes missing thumbs for R2 photos, records them on every page, leaves failures unmarked', async () => {
  const root = await mkdtemp(join(tmpdir(), 'th-'))
  await mkdir(join(root, 'species', 'a'), { recursive: true })
  await mkdir(join(root, 'guides', 'g'), { recursive: true })
  const M = 'https://media.aquatome.com/seriouslyfish/'
  await writeFile(join(root, 'species', 'a', 'entity.json'), JSON.stringify({ photos: [{ url: `${M}1.webp` }, { url: `${M}2.webp` }, { url: 'https://thumb.wikimedia.org/x/960px-F.jpg' }] }))
  await writeFile(join(root, 'guides', 'g', 'entity.json'), JSON.stringify({ photos: [{ url: `${M}1.webp` }, { url: `${M}3.webp` }] }))
  const put: string[] = []
  const r = await backfillThumbs(root, {
    exists: async u => u.endsWith('2-480.webp'),
    get: async u => { if (u.endsWith('3.webp')) throw new Error('404'); return new Uint8Array([1]) },
    putThumb: async k => { put.push(k) },
  })
  expect(r).toMatchObject({ checked: 3, made: 1 })
  expect(put).toEqual(['seriouslyfish/1.webp'])
  expect(r.failed[0]).toContain('3.webp')
  const a = JSON.parse(await readFile(join(root, 'species', 'a', 'entity.json'), 'utf8'))
  expect(a.photos.map((p: { thumb?: string }) => p.thumb)).toEqual([`${M}1-480.webp`, `${M}2-480.webp`, 'https://thumb.wikimedia.org/x/500px-F.jpg'])
  const g = JSON.parse(await readFile(join(root, 'guides', 'g', 'entity.json'), 'utf8'))
  expect(g.photos.map((p: { thumb?: string }) => p.thumb)).toEqual([`${M}1-480.webp`, undefined])
})

test('each page\'s head photo gets its phone copy once, so many a run; a new head gets its own; no other photo does', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ph-'))
  const M = 'https://media.aquatome.com/'
  const page = async (kind: string, id: string, photos: object[]) => { await mkdir(join(root, kind, id), { recursive: true }); await writeFile(join(root, kind, id, 'entity.json'), JSON.stringify({ photos })) }
  const photos = async (kind: string, id: string) => (JSON.parse(await readFile(join(root, kind, id, 'entity.json'), 'utf8')) as { photos: { phone?: string }[] }).photos.map(p => p.phone)
  await page('species', 'a', [{ url: `${M}commons/1.webp` }, { url: `${M}commons/2.webp` }])
  await page('species', 'b', [{ url: `${M}processed/3.webp`, phone: `${M}commons/old-800.webp` }]) // repaired since: the old photo's copy
  await page('species', 'c', [])
  await page('plants', 'd', [{ url: `${M}commons/4.webp` }])
  await page('breeds', 'e', [{ url: 'https://images.unsplash.com/photo-1?w=1080' }]) // not ours to store
  await page('breeds', 'f', [{ url: `${M}commons/1.webp` }]) // the photo page a leads with
  const put: string[] = []
  const d = { exists: async () => false, get: async (u: string) => { if (u.endsWith('4.webp')) throw new Error('HTTP 404'); return new Uint8Array([1]) }, putPhone: async (k: string) => { put.push(k) } }
  expect(await phoneHeads(root, d, 1)).toEqual({ made: 1, left: 2, failed: [] }) // page f takes the copy made for page a
  expect(put).toEqual(['commons/1-800.webp'])
  expect(await photos('species', 'b')).toEqual([`${M}commons/old-800.webp`])
  const second = await phoneHeads(root, d, 10)
  expect(second).toMatchObject({ made: 1, left: 0 })
  expect(second.failed).toEqual([`${M}commons/4.webp: HTTP 404`])
  expect(put).toEqual(['commons/1-800.webp', 'processed/3-800.webp'])
  expect(await photos('species', 'a')).toEqual([`${M}commons/1-800.webp`, undefined])
  expect(await photos('species', 'b')).toEqual([`${M}processed/3-800.webp`])
  expect(await photos('breeds', 'f')).toEqual([`${M}commons/1-800.webp`])
  expect([await photos('plants', 'd'), await photos('breeds', 'e')]).toEqual([[undefined], [undefined]])
  expect(await phoneHeads(root, { ...d, get: async () => new Uint8Array([1]) }, 10)).toEqual({ made: 1, left: 0, failed: [] }) // the failed one alone
  // Made by another part of the cycle meanwhile: recorded, not made again.
  await page('species', 'g', [{ url: `${M}commons/5.webp` }])
  expect(await phoneHeads(root, { ...d, exists: async () => true }, 10)).toMatchObject({ made: 1 })
  expect(put).not.toContain('commons/5-800.webp')
})
