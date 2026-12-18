import sharp from 'sharp'
import { setTimeout as delay } from 'node:timers/promises'
import { PHONE_WIDTH, THUMB_WIDTH } from '@aq/schema'
import type { Media } from './source-photos'

const thumbKey = (key: string) => key.replace(/\.webp$/, `-${THUMB_WIDTH}.webp`)
const thumb = (bytes: Uint8Array) => sharp(bytes).rotate().resize({ width: THUMB_WIDTH, withoutEnlargement: true }).webp({ quality: 75 }).toBuffer()

/** A head photo for a phone: the note in a repaired photo's file that says so (image-publication.ts) goes with its copy. */
const phone = (bytes: Uint8Array) => sharp(bytes).rotate().resize({ width: PHONE_WIDTH, withoutEnlargement: true }).webp({ quality: 75 }).keepXmp().toBuffer({ resolveWithObject: true })

/** A picture as `put` stores it: WebP, at most 1200 px across. */
export const asStored = (bytes: Uint8Array) => sharp(bytes).rotate().resize({ width: 1200, withoutEnlargement: true }).webp({ quality: 80 })

/** Cloudflare R2 bucket behind a public custom domain; images are normalised to ≤1200px WebP plus a 480px card thumb, cached a year (a key is never reused for other content). */
export function r2Media(opts: { accountId: string; token: string; bucket: string; publicBase: string }): Media & { putThumb: (key: string, bytes: Uint8Array) => Promise<void>; putPhone: (key: string, bytes: Uint8Array) => Promise<number>; putRaw: (key: string, bytes: Uint8Array, contentType: string, signal?: AbortSignal) => Promise<string>; putLarge: (key: string, bytes: Uint8Array, width: number) => Promise<{ url: string; width: number; height: number }> } {
  const urlFor = (key: string) => `${opts.publicBase}/${key}`
  async function upload(key: string, data: Uint8Array, contentType = 'image/webp', signal?: AbortSignal) {
    const put = () => fetch(`https://api.cloudflare.com/client/v4/accounts/${opts.accountId}/r2/buckets/${opts.bucket}/objects/${key}`, {
      ...(signal ? { signal: AbortSignal.any([signal, AbortSignal.timeout(30_000)]) } : {}),
      method: 'PUT', headers: { authorization: `Bearer ${opts.token}`, 'content-type': contentType, 'cache-control': 'public, max-age=31536000, immutable' }, body: new Uint8Array(data),
    })
    let r = await put()
    for (let i = 1; i <= 3 && r.status >= 500; i++) { // Cloudflare API hiccups (e.g. 10500) are transient
      await delay(2000 * i, undefined, { signal })
      r = await put()
    }
    if (!r.ok) throw new Error(`R2 upload ${r.status}: ${(await r.text()).slice(0, 200)}`)
  }
  return {
    urlFor,
    async put(key, bytes) {
      const { data, info } = await asStored(bytes).toBuffer({ resolveWithObject: true })
      await upload(key, data)
      await upload(thumbKey(key), await thumb(bytes))
      return { url: urlFor(key), thumb: urlFor(thumbKey(key)), width: info.width, height: info.height }
    },
    /** The app's large copy, `width` across (large-photos.ts largeSize), with no thumb. */
    async putLarge(key, bytes, width) {
      const { data, info } = await sharp(bytes).rotate().resize({ width, withoutEnlargement: true }).webp({ quality: 80 }).toBuffer({ resolveWithObject: true })
      await upload(key, data)
      return { url: urlFor(key), width: info.width, height: info.height }
    },
    /** Backfill: the thumb for an already-stored photo. */
    putThumb: async (key, bytes) => upload(thumbKey(key), await thumb(bytes)),
    /** The phone's copy of a stored head photo, at the copy's own key (schema thumb.ts phoneOf); returns its width. */
    putPhone: async (key, bytes) => {
      const { data, info } = await phone(bytes)
      await upload(key, data, 'image/webp', AbortSignal.timeout(120_000))
      return info.width
    },
    /** An original as it came (Facebook originals for later rewriting): no resize, no thumb. */
    putRaw: async (key, bytes, contentType, signal) => { await upload(key, bytes, contentType, signal); return urlFor(key) },
  }
}
