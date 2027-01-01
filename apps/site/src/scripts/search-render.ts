// A search result's fields come from the index's files, which the storage bucket answers once the deploy's own copies have
// gone (worker/site-files.ts), so each is taken as data here: a link goes to a page of this site, a picture is an https
// address, and the excerpt is text with its marks, never parsed as HTML.

/**
 * A result's link: the path, query and hash of a page of this site, or undefined for any other address. A path that begins
 * with two slashes ('/.//x.test/' parses to one) would be read as another host's address, so it is none of this site's.
 */
export function ownPath(u: string, origin: string): string | undefined {
  try { const x = new URL(u, origin); return x.origin === origin && !x.pathname.startsWith('//') ? x.pathname + x.search + x.hash : undefined } catch { return undefined }
}
/** A result's picture: an https address (the site's own or its photos' hosts), or undefined. */
export function picture(u: string, origin: string): string | undefined {
  try { const x = new URL(u, origin); return x.protocol === 'https:' ? x.href : undefined } catch { return undefined }
}
const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }
const decode = (s: string) => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
  const n = e[0] === '#' ? Number(e[1] === 'x' || e[1] === 'X' ? `0x${e.slice(2)}` : e.slice(1)) : NaN
  return Number.isInteger(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : (Object.hasOwn(ENTITIES, e.toLowerCase()) ? ENTITIES[e.toLowerCase()] : m)
})
/**
 * Pagefind's excerpt (the page's text, HTML-escaped, with <mark> around the matches) as runs of text, each marked or not.
 * Only a bare <mark> and </mark> count; any other tag stays as the text it is.
 */
export function excerptRuns(html: string): { text: string; mark: boolean }[] {
  const out: { text: string; mark: boolean }[] = []
  let mark = false
  for (const part of html.split(/(<\/?mark>)/)) {
    if (part === '<mark>') mark = true
    else if (part === '</mark>') mark = false
    else if (part) out.push({ text: decode(part), mark })
  }
  return out
}
