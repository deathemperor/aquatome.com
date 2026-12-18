import { isNonCommercial } from '@aq/schema/licence'
import type { Photo, SourceId, SourceInfo } from '@aq/schema'
import type { T } from './i18n'

/**
 * A licence's deed page: the credits list links each licence's name to it (the licences ask for that link), and
 * structured data names it (Google Images shows "Licensable" with it). Every CC licence by its elements ("CC BY-NC-SA
 * 2.0" → by-nc-sa/2.0/) and a country's version by its code ("CC BY-SA 3.0 de" → by-sa/3.0/de/); with no version, 4.0.
 * None for a photo a source let us use.
 */
export function licenceUrl(licence: string): string | undefined {
  const l = licence.toLowerCase()
  if (/cc0/.test(l)) return 'https://creativecommons.org/publicdomain/zero/1.0/'
  if (/public domain/.test(l)) return 'https://creativecommons.org/publicdomain/mark/1.0/'
  if (/unsplash/.test(l)) return 'https://unsplash.com/license'
  const by = l.match(/\bby((?:[- ](?:nc|nd|sa)\b)*)/)
  if (!by) return undefined
  const kind = ['by', ...by[1]!.split(/[- ]/).filter(Boolean)].join('-')
  const v = l.match(/\d\.\d/)?.[0] ?? '4.0'
  const country = l.match(/\d\.\d\s+([a-z]{2})\b/)?.[1]
  return `https://creativecommons.org/licenses/${kind}/${v}/${country ? `${country}/` : ''}`
}

/**
 * The picture a fish's page offers to shares and search (`og:image`, its Article's image): its head, but never a
 * non-commercial one, which shows only on its own page and card; the site's own default stands in (the chief of staff's
 * rule, 17 Nov).
 */
export const shareImage = (photos: Pick<Photo, 'url' | 'licence'>[]): string | undefined => {
  const head = photos[0]
  return head && !isNonCommercial(head.licence) ? head.url : undefined
}

/**
 * A licence's page as the credits list links it: Unsplash's with AquaTome's UTM, as Unsplash asks of every link to it
 * (unsplash.ts); the others as licenceUrl. Structured data names the page itself.
 */
export const creditLicenceUrl = (licence: string): string | undefined => {
  const url = licenceUrl(licence)
  return url === 'https://unsplash.com/license' ? `${url}?utm_source=aquatome&utm_medium=referral` : url
}

/** A CC BY deed (any BY variant) requires saying the work was changed. CC0 and public domain use the public-domain deeds, not /licenses/. */
export const ccRequiresChangeNote = (licence: string) => licenceUrl(licence)?.includes('/licenses/') === true

/**
 * The words a credit adds when a photo was altered. A mark-crop alone adds none, unless the licence requires saying the
 * work was changed, which then uses the plain edited notice. Every other alteration keeps that plain notice.
 */
export function alterationNotice(p: Pick<Photo, 'licence' | 'altered'>): 'Ảnh đã chỉnh sửa' | undefined {
  if (!p.altered?.length) return
  if (p.altered.every(a => a.method === 'mark-crop') && !ccRequiresChangeNote(p.licence)) return
  return 'Ảnh đã chỉnh sửa'
}
/** One distinct album photo can open the viewer over its page. */
export const GALLERY_MIN = 1
/**
 * The app's album shows from six photos, as before 20 Nov 2026: the site's strip went to one, and the app keeps its six
 * (Design, 20 Nov 2026).
 */
export const APP_GALLERY_MIN = 6
/** Whether the app shows an album: a photo at least, and six with the videos after them (docs/design/album-videos.md). */
export const inAppAlbum = (photos: number, videos = 0) => photos > 0 && photos + videos >= APP_GALLERY_MIN
/** Photos shown in the strip on the species page. */
export const GALLERY_STRIP = 8
/** Thumbnails at most in a fish page's photo column on a tall computer screen: the strip's, then the gallery's next ones. */
export const GALLERY_COLUMN = 40

/**
 * "Xem tất cả" under a strip of an album of `photos` (GalleryStrip.astro; the Design Lead, 18 Nov): there unless the
 * strip shows every photo, each a thumb or one the page shows already (null in `shown` or `more`, at its place).
 * A strip that shows them all measures its own row instead (scripts/album.ts): "Xem tất cả" shows while a thumb is out of
 * view, at any width (the strip's reader, 21 Nov: a row of eight at 700 px hid its last ones with no button). `fit`: in a
 * column with `more` thumbs, which a tall screen shows as many of as fit, the places of the photos the page shows
 * already, for the album's script to hide it when the column shows the rest (scripts/album.ts).
 */
export function seeAll(photos: number, shown: readonly unknown[], more: readonly unknown[], column: boolean) {
  const slots = [...shown, ...more]
  const every = Array.from({ length: photos }, (_, i) => i < shown.length || (i < slots.length && !slots[i])).every(Boolean)
  const all = !every
  const fit = all && column && more.some(Boolean) ? slots.flatMap((p, i) => (p ? [] : [i])).join(' ') : undefined
  return { all, fit }
}

/** Photo sites by the address of a photo's own page. */
const SITES: [RegExp, string][] = [[/(^|\.)inaturalist\.org$/, 'iNaturalist'], [/(^|\.)unsplash\.com$/, 'Unsplash'], [/(^|\.)flickr\.com$/, 'Flickr'], [/(^|\.)gbif\.org$/, 'GBIF'], [/(^|\.)wikimedia\.org$/, 'Wikimedia Commons']]

/** Where a gallery's photos come from, each once in first-seen order: the photo site, or the source that let us use them. */
export function photoFrom(photos: Photo[], sources: Partial<Record<SourceId, SourceInfo>>): string[] {
  return [...new Set(photos.filter(p => !p.generated).map(p => {
    if (p.source) return sources[p.source]?.name ?? p.source
    const host = new URL(p.sourceUrl).host
    return SITES.find(([re]) => re.test(host))?.[1] ?? host.replace(/^www\./, '')
  }))]
}

const fromWords = (t: T, photos: Photo[], sources: Partial<Record<SourceId, SourceInfo>>) =>
  photoFrom(photos, sources).join(', ').replace(/, ([^,]*)$/, ` ${t('và')} $1`)

/**
 * The app's line about a gallery's photos: how many, from which sites, and that they are under open licences when all
 * are (a gallery with photos a source let us use names the source, and no more).
 */
export function galleryNote(t: T, photos: Photo[], sources: Partial<Record<SourceId, SourceInfo>>): string {
  if (photos.every(p => p.generated) && photos.length) return t('{n} ảnh do AI tạo.', { n: photos.length })
  if (photos.some(p => p.generated)) return t('{n} ảnh, gồm ảnh thật từ {from} và ảnh do AI tạo.', { n: photos.length, from: fromWords(t, photos, sources) })
  // "Open licence" only where every photo has one: not a source's permission, nor a non-commercial licence.
  const open = photos.every(p => !p.source && !isNonCommercial(p.licence))
  return t(open ? '{n} ảnh từ {from}, giấy phép mở.' : '{n} ảnh từ {from}.', { n: photos.length, from: fromWords(t, photos, sources) })
}

