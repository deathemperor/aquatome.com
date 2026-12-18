import { readdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { MEDIA_HOST, phoneOf, thumbOf } from '@aq/schema'

export type ThumbDeps = { exists: (url: string) => Promise<boolean>; get: (url: string) => Promise<Uint8Array>; putThumb: (key: string, bytes: Uint8Array) => Promise<void> }
type Photo = { url: string; thumb?: string; phone?: string }

/** R2 photos in content without a `thumb`: make the -480 file if missing, then record it on the photo. */
export async function backfillThumbs(contentRoot: string, d: ThumbDeps): Promise<{ checked: number; made: number; failed: string[] }> {
  const done = new Map<string, boolean>() // photo url → thumb now exists (a photo can appear on several pages)
  let checked = 0
  let made = 0
  const failed: string[] = []
  for (const kind of ['species', 'plants', 'guides']) {
    for (const id of await readdir(join(contentRoot, kind)).catch(() => [] as string[])) {
      const file = join(contentRoot, kind, id, 'entity.json')
      const raw = await readFile(file, 'utf8').catch(() => null)
      if (!raw) continue
      const e = JSON.parse(raw) as { photos?: Photo[] }
      let changed = false
      for (const p of e.photos ?? []) {
        if (p.thumb) continue
        const t = thumbOf(p.url)
        if (!t) continue
        // Wikimedia serves its own standard-width thumbs: just record it.
        if (new URL(p.url).host !== MEDIA_HOST) { p.thumb = t; changed = true; continue }
        if (!done.has(p.url)) {
          checked++
          try {
            if (!(await d.exists(t))) { await d.putThumb(new URL(p.url).pathname.slice(1), await d.get(p.url)); made++ }
            done.set(p.url, true)
          } catch (err) {
            done.set(p.url, false)
            failed.push(`${p.url}: ${(err as Error).message.slice(0, 120)}`)
          }
        }
        if (done.get(p.url)) { p.thumb = t; changed = true }
      }
      if (changed) await writeFile(file, `${JSON.stringify(e, null, 2)}\n`)
    }
  }
  return { checked, made, failed }
}

export type PhoneDeps = Pick<ThumbDeps, 'exists' | 'get'> & { putPhone: (key: string, bytes: Uint8Array) => Promise<void> }

/**
 * Each page's head photo (its first) gets a copy for a phone, once: 800 px across, from our own stored file. The stored
 * files reach 900 KB, as a repaired photo is kept lossless, and a phone's first screen waits on this one picture. `limit`
 * photos a run: about 2,600 pages waited on 18 December 2026, and each copy is a call to Cloudflare, which takes 1,200 in
 * five minutes. A new head, or one repaired since, is made its own.
 */
export async function phoneHeads(contentRoot: string, d: PhoneDeps, limit: number): Promise<{ made: number; left: number; failed: string[] }> {
  const done = new Map<string, boolean>() // photo url → its copy exists
  const r = { made: 0, left: 0, failed: [] as string[] }
  for (const kind of ['species', 'plants', 'breeds', 'materials']) {
    for (const id of (await readdir(join(contentRoot, kind)).catch(() => [] as string[])).sort()) {
      const file = join(contentRoot, kind, id, 'entity.json')
      const raw = await readFile(file, 'utf8').catch(() => null)
      if (!raw) continue
      const e = JSON.parse(raw) as { photos?: Photo[] }
      const head = e.photos?.[0], copy = head && phoneOf(head.url)
      if (!head || !copy || head.phone === copy) continue
      if (!done.has(head.url)) {
        if (done.size >= limit) { r.left++; continue }
        try {
          if (!(await d.exists(copy))) await d.putPhone(new URL(copy).pathname.slice(1), await d.get(head.url))
          done.set(head.url, true)
          r.made++
        } catch (err) {
          done.set(head.url, false)
          r.failed.push(`${head.url}: ${(err as Error).message.slice(0, 120)}`)
        }
      }
      if (!done.get(head.url)) continue
      head.phone = copy
      await writeFile(file, `${JSON.stringify(e, null, 2)}\n`)
    }
  }
  return r
}
