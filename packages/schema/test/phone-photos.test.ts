import { cp, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test } from 'vitest'
import { loadAll, PHONE_PHOTOS_FILE, pictureOf } from '../src/index'

const fixture = fileURLToPath(new URL('./fixtures/store', import.meta.url))
const ours = (name: string) => `https://media.aquatome.com/commons/${name}.webp`

test("a fish page's photo carries its phone copy once the engine's record says the copy is stored, never before", async () => {
  const site = await mkdtemp(join(tmpdir(), 'aq-phone-'))
  const store = join(site, 'content')
  await cp(fixture, store, { recursive: true })
  const file = join(store, 'species', 'alpha', 'entity.json')
  const e = JSON.parse(await readFile(file, 'utf8'))
  const photo = (url: string) => ({ url, width: 1200, height: 800, licence: 'CC BY 4.0', author: 'A', sourceUrl: `https://x/${url.length}` })
  e.photos = [photo(ours('made')), photo(ours('not-yet')), photo('https://images.unsplash.com/photo-1?w=1080')]
  await writeFile(file, JSON.stringify(e))
  const phones = async () => (await loadAll({ root: store, lang: 'vi', publicBuild: false })).species.find(s => s.id === 'alpha')!.photos.map(p => p.phone)
  expect(await phones()).toEqual([undefined, undefined, undefined])
  await mkdir(join(site, 'engine-state'))
  await writeFile(join(site, 'engine-state', PHONE_PHOTOS_FILE), JSON.stringify({ [ours('made')]: 800, 'https://images.unsplash.com/photo-1?w=1080': 800 }))
  expect(await phones()).toEqual([{ url: 'https://media.aquatome.com/commons/made-800.webp', width: 800 }, undefined, undefined])
})

test("a phone copy is the same picture as its photo, so a page that shows one doesn't show the other again", () => {
  const url = ours('a')
  expect(pictureOf(url.replace('.webp', '-800.webp'), {}).key).toBe(url)
  expect(pictureOf(url.replace('.webp', '-800.webp'), { [url]: '0123456789abcdef' }).hash).toBe('0123456789abcdef')
})
