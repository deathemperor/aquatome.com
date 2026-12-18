/**
 * Thai is written without spaces between words, so a search cuts it into words twice: the page's text when the index is
 * made, the reader's words in the browser. Pagefind cuts the first by a word list of its own and the second as the browser
 * does (Intl.Segmenter), and a page is found only where the two agree: on 18 December over 500 of the 1,307 fish and plants
 * with a Thai name weren't found by it. So the build cuts the text itself, as browsers do, and Pagefind is told nothing is left
 * to cut (scripts/search-index.ts).
 *
 * Both halves are here, as they must agree: `cutThai` puts a space between the words for the index, and a word joiner by
 * itself where the page has a space of its own; `uncutThai` gives a result's text back as the page has it. The page as
 * served is never touched.
 */
const OWN_SPACE = '\u2060'
const THAI = /[\u0E00-\u0E7F]/, WORD = /[\p{L}\p{M}\p{N}]/u
/** Whether two characters that meet would be one run of Thai: letters or digits both, one at least Thai. */
const oneRun = (a: string, b: string) => WORD.test(a) && WORD.test(b) && (THAI.test(a) || THAI.test(b))

/** Tags Pagefind puts a space for where the page has none, any with an id among them. At others (a button's) the words meet. */
const SPACED = /^<(?:(?:article|br|div|h[1-6]|li|p|section|td|ul)\b|[^/].*?\sid=)/is
/** Tags it ends a sentence at, with a full stop after a word: nothing after one meets what came before. */
const ENDS = /^<\/(?:article|div|h[1-6]|li|p|section|td|ul)\b/i
/** A script or a style whole, a comment, a tag with its attributes, or the text between. */
const PARTS = /<(script|style)\b[\s\S]*?<\/\1\s*>|<!--[\s\S]*?-->|<[/!?a-z](?:"[^"]*"|'[^']*'|[^'">])*>|[^<]+|</gi

/** A page's HTML with its Thai cut into words, in its text and its attributes, for the index alone. */
export function cutThai(html: string): string {
  const words = new Intl.Segmenter('th', { granularity: 'word' })
  const cut = (run: string) => {
    let out = ''
    // Thai by itself: with a number or a Latin word against it, a browser cuts none of it ("ตู้60ลิตร").
    for (const piece of run.match(/[\u0E00-\u0E7F]+|[^\u0E00-\u0E7F]+/g) ?? []) {
      for (const segment of THAI.test(piece) ? Array.from(words.segment(piece), x => x.segment) : [piece]) out += (out && oneRun(out.at(-1)!, segment[0]!) ? ' ' : '') + segment
    }
    return out
  }
  const out: string[] = []
  // The last letter before here and, if a space came since, where it is in `out`: a word may go on past a tag.
  let last = '', space = -1
  const text = (s: string) => {
    for (const part of s.split(/((?:\s|&nbsp;)+)/).filter(Boolean)) {
      if (/^(?:\s|&nbsp;)/.test(part)) { if (space < 0) space = out.length; out.push(part); continue }
      if (last && oneRun(last, part[0]!)) { if (space < 0) out.push(' '); else out[space] = ` ${OWN_SPACE} ` }
      out.push(THAI.test(part) ? cut(part) : part)
      last = part.at(-1)!; space = -1
    }
  }
  for (const [part, raw] of html.matchAll(PARTS)) {
    if (raw || part.startsWith('<!')) out.push(part)
    else if (part[0] !== '<' || part === '<') text(part)
    else {
      const before = [last, space] as const
      last = ''; space = -1
      if (THAI.test(part)) text(part); else out.push(part)
      ;[last, space] = before
      if (space < 0 && SPACED.test(part)) { space = out.length; out.push('') }
      if (space < 0 && ENDS.test(part)) last = ''
    }
  }
  return out.join('')
}

/** A result's text as its page has it: the spaces `cutThai` put in taken out, Pagefind's <mark>s left where they are. */
export function uncutThai(text: string): string {
  let out = '', last = '', own = false
  for (const word of text.split(' ')) {
    if (word === OWN_SPACE) { own = true; continue }
    const bare = word.replace(/<[^>]*>/g, '')
    if (out && (own || !oneRun(last, bare[0] ?? ''))) out += ' '
    out += word
    last = bare.at(-1) ?? last; own = false
  }
  return out
}
