import type { Content, Photo, PictureSet } from '@aq/schema'
import { albumWords } from '@aq/schema/text'
import { breedGallery, type Breed } from './breeds'
import { GALLERY_MIN, GALLERY_STRIP } from './gallery'
import { isVietnameseTitle } from './i18n'
import { distinctPhotos, pagePictures } from './pictures'

/**
 * The one rule for a fish's or a plant's album (the chief of staff, 14 Nov 2026): the photos the viewer over its page
 * steps through (GalleryStrip.astro, scripts/album.ts), each picture once (a gallery can keep two files of one photo), a
 * species' or a plant's gallery, a breed's own photos after its first and then its gallery. `lead`, the page's big photo,
 * is its first whatever the gallery says, as a tap on that photo opens the viewer on it (the Design Lead, 19 Dec 2026:
 * most galleries hadn't it, and others had it in the middle); the app's copy of an album goes without. The strip omits
 * the lead while retaining each photo's position in the viewer. The standalone album page was retired on 18 Nov.
 */
type Albums = Pick<Content, 'galleries' | 'pictureHashes' | 'captions'>
export function albumOf(c: Albums, kind: 'breeds', x: Breed, lead?: Photo): Photo[]
export function albumOf(c: Albums, kind: 'species' | 'plants', x: { id: string }, lead?: Photo): Photo[]
export function albumOf(c: Albums, kind: 'species' | 'breeds' | 'plants', x: Breed | { id: string }, lead?: Photo): Photo[] {
  const photos = (kind === 'breeds' ? breedGallery(c, x as Breed) : (c.galleries[x.id] ?? [])).map(p => ourWords(c, p))
  return distinctPhotos(c, lead ? [inWords(c, lead, photos), ...photos] : photos)
}

/**
 * An album's photo with our caption in the page's language, or with none: its credit stands alone then, as under the big
 * photo. A partner's comes with the partner's words, and one of ours may wait for its translation. The content keeps them
 * all: the engine's sweep reads what a source says of its fish (content-rules.ts, captionFlaw).
 */
function ourWords(c: Albums, p: Photo): Photo {
  if (!p.caption || (c.captions ? c.captions.has(p.caption) : albumWords(p))) return p
  const { caption: _theirs, ...rest } = p
  return rest
}

/**
 * The big photo with the words the viewer shows under it: the album's for the same picture, else its own, the first that
 * is ours in the page's language. Its own are mostly its source's, in English, and no page showed them before that photo
 * opened (the Design Lead, 19 Dec 2026: 49 fish lost a Vietnamese caption to them).
 */
function inWords(c: Albums, { caption: own, ...lead }: Photo, photos: Photo[]): Photo {
  const pics = pagePictures(c)
  pics.add(lead.url)
  const same = [...photos.filter(p => p.url === lead.url), ...photos.filter(p => pics.has(p.url))].find(p => p.caption)
  const caption = same?.caption ?? (own && ours(c, own) ? own : undefined)
  return caption ? { ...lead, caption } : lead
}

/** Whether a photo's caption is ours, in the page's language: written in Vietnamese, or translated from that. */
export const ours = (c: Pick<Content, 'captions'>, caption: string) => (c.captions ? c.captions.has(caption) : isVietnameseTitle(caption))

/** The album's first photos, as a strip under `lead` shows them: that one's place empty (null), then eight the page doesn't show yet. */
export const stripOf = (pics: PictureSet, album: Photo[], lead?: Photo): (Photo | null)[] =>
  album.slice(0, GALLERY_STRIP + (lead ? 1 : 0)).map(p => pics.take([p]) ?? null)

/** Whether an album (albumOf) holds enough pictures to show as one. */
export const hasAlbum = (album: readonly Photo[]) => album.length >= GALLERY_MIN
