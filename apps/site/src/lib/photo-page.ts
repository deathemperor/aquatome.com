import type { Content, Photo, PictureSet } from '@aq/schema'
import { breedGallery, type Breed } from './breeds'
import { GALLERY_MIN, GALLERY_STRIP } from './gallery'
import { distinctPhotos } from './pictures'

/**
 * The one rule for a fish's or a plant's album (the chief of staff, 14 Nov 2026): the photos the viewer over its page
 * steps through (GalleryStrip.astro, scripts/album.ts), each picture once (a gallery can keep two files of one photo), a
 * species' or a plant's gallery, a breed's own photos after its first and then its gallery. `lead`, the page's big photo,
 * is its first whatever the gallery says, as a tap on that photo opens the viewer on it (the Design Lead, 19 Dec 2026:
 * most galleries hadn't it, and others had it in the middle); the app's copy of an album goes without. The strip omits
 * the lead while retaining each photo's position in the viewer. The standalone album page was retired on 18 Nov.
 */
type Albums = Pick<Content, 'galleries' | 'pictureHashes'>
export function albumOf(c: Albums, kind: 'breeds', x: Breed, lead?: Photo): Photo[]
export function albumOf(c: Albums, kind: 'species' | 'plants', x: { id: string }, lead?: Photo): Photo[]
export function albumOf(c: Albums, kind: 'species' | 'breeds' | 'plants', x: Breed | { id: string }, lead?: Photo): Photo[] {
  return distinctPhotos(c, [...(lead ? [lead] : []), ...(kind === 'breeds' ? breedGallery(c, x as Breed) : (c.galleries[x.id] ?? []))])
}

/** The album's first photos, as a strip under `lead` shows them: that one's place empty (null), then eight the page doesn't show yet. */
export const stripOf = (pics: PictureSet, album: Photo[], lead?: Photo): (Photo | null)[] =>
  album.slice(0, GALLERY_STRIP + (lead ? 1 : 0)).map(p => pics.take([p]) ?? null)

/** Whether an album (albumOf) holds enough pictures to show as one. */
export const hasAlbum = (album: readonly Photo[]) => album.length >= GALLERY_MIN
