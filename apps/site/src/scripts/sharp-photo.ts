/**
 * A fish page's photo on a phone: the 480-px copy first, then the full file in its place (the Design Lead, 18 December).
 * Full files reach 876 KB, and shown first they put a heavy page's largest paint at 7.3 s on Lighthouse's phone, past its
 * 5 s budget; behind the copy it is 2.6 s. The full file is asked for after the page's load and shown only once it is
 * decoded, in one step and in the same box, and only where the screen draws more pixels than the copy has. A reader
 * saving data, or on 2G, keeps the copy. The phone downloads both, until the engine makes a phone's copy of each photo.
 * A page loaded wider than a phone has its full file, and keeps it when a tablet is turned or a window narrowed.
 */
type Link = { saveData?: boolean; effectiveType?: string }

/** Whether a photo drawn `css` px wide at this pixel ratio shows more than its copy has (`has` px), on a link that can take it. */
export const needsFull = (css: number, ratio: number, has: number, link?: Link): boolean =>
  css * ratio > has && !link?.saveData && !/2g$/.test(link?.effectiveType ?? '')

/** The page's `<source data-has>` (PhotoGallery.astro): its photo sharpened once the page has loaded. */
export function sharpenHead() {
  const source = document.querySelector<HTMLSourceElement>('source[data-has]')
  const img = source?.parentElement?.querySelector('img')
  if (!source || !img) return
  const sharpen = () => {
    if (!matchMedia(source.media).matches) return source.remove()
    const link = (navigator as Navigator & { connection?: Link }).connection
    if (!needsFull(img.clientWidth, devicePixelRatio, Number(source.dataset.has), link)) return
    const full = new Image()
    full.src = img.src
    // A file that doesn't come, or can't be read: the copy stays.
    full.decode().then(() => { source.srcset = img.src }, () => {})
  }
  if (document.readyState === 'complete') sharpen()
  else addEventListener('load', sharpen, { once: true })
}
