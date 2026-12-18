import { readFile } from 'node:fs/promises'
import { PHONE_WIDTH, phoneOf, type Photo } from '@aq/schema'
import { writeRecord } from './localize'

/** `putPhone`: stores a photo's copy at this key (media.ts), and says how wide it came out. */
export type PhoneDeps = { get: (url: string) => Promise<Uint8Array>; putPhone: (key: string, bytes: Uint8Array) => Promise<number> }

/**
 * A photo a phone's copy makes lighter: one of ours wider than the copy, or a repaired one at any width, whose file is
 * kept lossless (image-publication.ts). Another narrower photo would only be the same picture made again.
 */
const wantsCopy = (p: Pick<Photo, 'url' | 'width' | 'altered'>) => !!phoneOf(p.url) && (p.width > PHONE_WIDTH || !!p.altered?.length)

/** Copies the store turned down one after another: it or its key is at fault, not a photo (400 a run, several runs a day). */
export const REFUSED_IN_A_ROW = 20

/**
 * A phone's copy, at most 800 px across, of each fish page's head photo (`heads`, as the site's loader shows them: a
 * stored photo reaches 900 KB, and a phone's first screen waits on that one file). Each photo once, by address, into
 * `recordFile` (engine-state/_photo-phone.json, the copy's width; the loader adds the copy to the photo as `phone`),
 * as soon as its copy is stored: no page names a copy that isn't there, and a run cut short keeps what it made. `limit`
 * photos a run. One that fails isn't recorded and is tried again next run. A store that says it's asked too often (429),
 * or turns down REFUSED_IN_A_ROW, ends the run there; photos that can't be read never do.
 */
export async function phonePhotos(heads: Pick<Photo, 'url' | 'width' | 'altered'>[], recordFile: string, d: PhoneDeps, o: { limit: number }): Promise<{ made: number; left: number; failed: string[] }> {
  const record: Record<string, number> = JSON.parse(await readFile(recordFile, 'utf8').catch(() => '{}'))
  const todo = [...new Set(heads.filter(wantsCopy).map(p => p.url))].filter(u => !(u in record))
  const save = () => writeRecord(recordFile, `${JSON.stringify(Object.fromEntries(Object.entries(record).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))), null, 2)}\n`)
  const failed: string[] = []
  let made = 0, refused = 0
  for (const url of todo.slice(0, Math.max(0, o.limit))) {
    try {
      const bytes = await d.get(url)
      refused++ // until it's stored
      record[url] = await d.putPhone(new URL(phoneOf(url)!).pathname.slice(1), bytes)
      refused = 0
      await save()
      made++
    } catch (err) {
      const why = (err as Error).message
      failed.push(`${url}: ${why.slice(0, 120)}`)
      if (/\b429\b/.test(why) || refused === REFUSED_IN_A_ROW) break
    }
  }
  return { made, left: todo.length - made - failed.length, failed }
}
