import { readFile, readdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { HTMLElement, type Node, parse, TextNode } from 'node-html-parser'
import { figuresOffCard, headingRoles, imperialLeft, LANGS, ownNumber, readsAgainst, WRITTEN_LANGS, type DataCardField, type Lang, type WrittenLang } from '@aq/schema'
import { tidyName } from './alt-names'
import { showsLNumber, withLNumber } from './l-numbers'
import { onlyAName, titleKey } from './guide-titles'
import { METRIC_KINDS } from './metric'
import { BOUNDS } from './process'
import { dropEmptyBlocks, fishThaiLai, tidyHeadings, tidyHtml, unescapePlain, unescapeTwice, viWording, wordingSlips } from './sanitize'
import { LANG_NAME, pageUrl, type Page, type PageKind } from './pages'
import { FISH_NAMES, renamings, SWAPPED } from './names'
import { PHRASES, phraseSlips } from './phrases'
import { adultCm, cutTankLine, shortTanks } from './tank-fit'
import { unfitCommons } from './photos'

/**
 * Rules every published page is checked against, every cycle, in each language (`pnpm engine audit`). Each is a small
 * function from a page to what it found there. A rule never holds a page back. What it can fix safely is fixed whenever
 * the engine writes a page (sanitize.ts tidyHtml, unescapePlain), and on every page each cycle before the build
 * (`pnpm engine sweep`, sweep.ts: the rules in RATCHETED, which the real-content test holds at zero); the rest is listed
 * in docs/review/content-rules.md. A mistake found by hand once becomes a rule here, so it is caught on every page from
 * then on.
 */
export type Rule = {
  id: string
  title: string
  /** What the rule looks for, for the report. */
  about: string
  check: (p: Page, ctx: Ctx) => string[]
  /**
   * The report counts each finding across pages instead of listing every page: a finding reads `"<words>" ×<n> → …`
   * (×1 left out), and the report gives each one's pages and times, most pages first.
   */
  tally?: true
}
/** `genera`: every genus the site has a page in; `species`: every Latin name with a page, lower case. */
/** `titles`: how many guides in a language have each title (guide-titles.ts titleKey), keyed "<lang>\t<title>". */
export type Ctx = { genera: Set<string>; species: Set<string>; titles?: Map<string, number> }
export type Finding = { rule: string; page: Page; detail: string }

const YEAR = /\b(1[789]\d\d|20[0-2]\d)\b/
/** A heading over the sources' list of papers and books. */
const REFS_HEADING = /^(tài liệu tham khảo|tham khảo|nguồn tham khảo|references?|bibliography|referensi|daftar pustaka|rujukan|bibliografi|เอกสารอ้างอิง|อ้างอิง)\s*:?$/i
/**
 * The innermost blocks of some HTML (headings, paragraphs, list items, table cells) as text, in order. `refs`: a block of
 * a reference list (under a "Tài liệu tham khảo" heading, or a list whose items carry years), written in the papers' own
 * language.
 */
export function blocks(html: string, { includeLooseText = false, tableRows = false } = {}): { tag: string; text: string; refs: boolean }[] {
  const root = parse(html)
  const refLists = root.querySelectorAll('ul, ol').filter(l => l.querySelectorAll('li').filter(li => YEAR.test(li.text)).length >= 2)
  const inside = (el: Node, l: HTMLElement) => { for (let n: Node | null = el; n; n = n.parentNode) if (n === l) return true; return false }
  let underRefs = false
  const elements = root.querySelectorAll(tableRows ? 'h3, p, li, tr' : 'h3, p, li, td, th')
    .filter(el => el.rawTagName === 'tr' ||
      ((!tableRows || !el.closest('tr')) && !el.querySelector('h3, p, li, td, th, ul, ol')))
  const parts: { node: Node; tag: string; text: string }[] = []
  const cellText = (cell: HTMLElement) => {
    if (!cell.querySelector('table')) return cell.text
    const outer = parse(cell.innerHTML)
    outer.querySelectorAll('table').forEach(table => table.remove())
    return outer.text
  }
  const addElement = (node: HTMLElement) => {
    const tag = node.rawTagName
    const text = tag === 'tr'
      ? node.querySelectorAll('td, th').filter(cell => cell.closest('tr') === node)
        .map(cell => cellText(cell).replace(/\s+/g, ' ').trim()).join(' | ')
      : node.text
    parts.push({ node, tag, text })
  }
  if (includeLooseText) {
    const marked = new Set(elements)
    let first: TextNode | undefined, text = ''
    const flush = () => {
      if (first) parts.push({ node: first, tag: '', text })
      first = undefined
      text = ''
    }
    const read = (node: Node) => {
      if (node instanceof TextNode) {
        first ??= node
        text += node.text
      } else if (node instanceof HTMLElement && !/^(script|style|template|noscript)$/i.test(node.rawTagName)) {
        if (marked.has(node)) {
          flush()
          addElement(node)
          // The outer row excludes nested tables. Check their captions and rows separately.
          if (node.rawTagName === 'tr') node.querySelectorAll('caption, tr').forEach(addElement)
          return
        }
        // Inline markup does not divide words or numbers. Block boundaries still separate their text.
        const boundary = /^(h[1-6]|p|div|ul|ol|li|dl|dt|dd|br|hr|table|tr|td|th|caption|address|article|aside|blockquote|details|figure|figcaption|footer|header|main|nav|pre|section|summary)$/i.test(node.rawTagName)
        if (boundary) flush()
        node.childNodes.forEach(read)
        if (boundary) flush()
      }
    }
    read(root)
    flush()
  } else {
    elements.forEach(addElement)
  }
  return parts.map(({ node, tag, text }) => {
    const t = text.replace(/\s+/g, ' ').trim()
    if (tag === 'h3') underRefs = REFS_HEADING.test(t)
    return { tag, text: t, refs: underRefs || refLists.some(l => inside(node, l)) }
  }).filter(b => b.text)
}
/** A field's text, one block a line. */
const lines = (html: string) => blocks(html).map(b => b.text).join('\n')
const clip = (s: string, n = 90) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s)
/** The page's own text, without the sources' reference sections (titles of papers, in their own language). */
const prose = (p: Page) => p.fields.filter(f => !f.field.startsWith('sections.references'))
const headings = (html: string) => parse(html).childNodes.filter((n): n is HTMLElement => n instanceof HTMLElement && n.rawTagName === 'h3')

/** Numbered headings in order, split into runs: a run ends where the numbers start again from 1. Each run's length is its highest number. */
export function numberedRuns(hs: string[]): number[] {
  const runs: number[] = []
  let cur = 0
  for (const n of hs.map(ownNumber)) {
    if (n === undefined) continue
    if (n === 1 && cur) { runs.push(cur); cur = 1 } else cur = Math.max(cur, n)
  }
  if (cur) runs.push(cur)
  return runs.filter(n => n > 1)
}

/** "2 → 4", "3 twice": a number missing or repeated in a run of numbered headings counting up (1, 2, 3…). */
export function numberSlips(hs: string[]): string[] {
  const nums = hs.map(ownNumber).filter((n): n is number => n !== undefined)
  const out: string[] = []
  for (let i = 1; i < nums.length; i++) {
    const [a, b] = [nums[i - 1]!, nums[i]!]
    if (b === 1 || b < a - 1 || b === a - 1) continue // a new run, or a countdown
    if (b === a) out.push(`${a} twice`)
    else if (b > a + 1) out.push(`${a} → ${b}`)
  }
  return out
}

const COUNT_NOUN = 'loại|loài|cách|mẹo|bước|lý do|sai lầm|dấu hiệu|cây|cá|điều|thứ|ý tưởng|câu hỏi|nguyên nhân|lưu ý|bí quyết|jenis|cara|tips?|langkah|alasan|kesalahan|tanda|ikan|tanaman|hal|sebab|punca|kesilapan|petua|tumbuhan|perkara|ชนิด|วิธี|ข้อ|เคล็ดลับ|สัญญาณ|สายพันธุ์|ขั้นตอน|ways|types|species|signs|reasons|mistakes|steps'
const COUNT = new RegExp(`(?<![\\d.,])(\\d{1,2})\\s*(?=(?:${COUNT_NOUN})(?![\\p{L}]))`, 'iu')
const TOP = /\btop\s?(\d{1,2})\b/i
/** "Hơn 50 loại…", "lebih dari 30 jenis": a title promising more than its count, the word right before the count's own number and noun ("Bể trên 100 lít: 5 loài…" isn't one). */
const MORE_THAN = new RegExp(`(?:hơn|trên|over|more than|lebih dari(?:pada)?)\\s+(?=\\d{1,2}\\s*(?:${COUNT_NOUN})(?![\\p{L}]))`, 'iu')
/** "10 loại cây…", "Top 7…", "7 Jenis…", "ไม้น้ำ 10 ชนิด": the number of things a title promises, if it promises one. */
export function titleCount(title: string): number | undefined {
  const m = title.match(COUNT) ?? title.match(TOP)
  const n = m ? Number(m[1]) : undefined
  return n && n > 1 ? n : undefined
}

/**
 * A title without the count it promises, when the text doesn't have that many items ("10 cách xử lý rêu hại…" →
 * "Cách xử lý rêu hại…"): what the sweep does when a rewrite of the title isn't kept. Only the title: the page keeps its
 * address.
 */
export function stripCount(title: string): string {
  let t = title
  for (let i = 0; i < 3 && titleCount(t); i++) {
    t = t.replace(MORE_THAN, '')
    const atStart = /^\s*(?:top\s?)?\d/i.test(t)
    t = t.replace(/\s*\d{1,2}\s*(?:ชนิด|สายพันธุ์|ข้อ)(?=\s|$)/u, '').replace(TOP, '').replace(COUNT, '').replace(/\s*:\s*:/, ':').replace(/^\s*:\s*/, '').replace(/\s{2,}/g, ' ').trim()
    if (atStart) t = t.charAt(0).toLocaleUpperCase() + t.slice(1)
  }
  return t
}

/**
 * "<strong>Mẹo 3:</strong> …", "Sai lầm 9: …", "เคล็ดลับที่ 2:": a block's numbered label (its word, lower case, and
 * number). Not a range or a decimal: "Cách 1–2 ngày: cho ăn" is every one to two days.
 */
const LABEL = /^(sai lầm|lỗi|mẹo|cách|bước|lý do|nguyên nhân|dấu hiệu|ý tưởng|lưu ý|kesalahan|tips?|cara|langkah|alasan|penyebab|tanda|kesilapan|petua|sebab|punca|ข้อผิดพลาด(?:ที่)?|เคล็ดลับ(?:ที่)?|วิธี(?:ที่)?|ขั้นตอน(?:ที่)?|สาเหตุ(?:ที่)?|mistake|step|tip|reason|sign|way)\s*(\d{1,2})\s*(?:[:)]|[.–-](?!\s*\d))/iu
type Label = { el: HTMLElement; word: string; n: number }
const labelsOf = (root: HTMLElement): Label[] => root.querySelectorAll('h3, p, li').filter(el => !el.querySelector('p, li')).flatMap(el => {
  const m = el.text.trim().match(LABEL)
  return m ? [{ el, word: m[1]!.toLowerCase(), n: Number(m[2]) }] : []
})
/** Each label word's numbers in order, split into runs where they start again from 1. */
function labelRuns(labels: Label[]): Label[][] {
  const runs: Label[][] = []
  for (const word of new Set(labels.map(l => l.word))) {
    let cur: Label[] = []
    for (const l of labels.filter(x => x.word === word)) {
      if (l.n === 1 && cur.length) { runs.push(cur); cur = [] }
      cur.push(l)
    }
    if (cur.length) runs.push(cur)
  }
  return runs
}
/** A run out of order: its numbers all different, neither counting up nor counting down ("Sai lầm 1, 9, 2, 3…"). */
const outOfOrder = (run: Label[]) => {
  const ns = run.map(l => l.n)
  return ns.length > 1 && new Set(ns).size === ns.length && ns.some((n, i) => i > 0 && n < ns[i - 1]!) && ns.some((n, i) => i > 0 && n > ns[i - 1]!)
}
/** Numbered labels out of order in a text: `"sai lầm" 1, 9, 2, 3…`. */
export const labelSlips = (html: string) => labelRuns(labelsOf(parse(html))).filter(outOfOrder).map(r => `"${r[0]!.word}" ${r.map(l => l.n).join(', ')}`)
/** Labels out of order numbered again in the order they appear, from the run's lowest number ("Sai lầm 1, 9, 2…" → 1, 2, 3…). */
export function renumberLabels(html: string): string {
  if (!/\d/.test(html)) return html
  const root = parse(html)
  const bad = labelRuns(labelsOf(root)).filter(outOfOrder)
  if (!bad.length) return html
  for (const run of bad) {
    const from = Math.min(...run.map(l => l.n))
    run.forEach((l, i) => {
      // The label as the check reads it, in the HTML: a tag or a no-break space may sit between word and number.
      const re = new RegExp(`(${l.word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:\\s|&nbsp;|&#160;|&#xa0;|<[^>]*>)*)${l.n}(?!\\d)`, 'iu')
      l.el.set_content(l.el.innerHTML.replace(re, (_, pre: string) => `${pre}${from + i}`))
    })
  }
  return root.toString()
}

/** Vietnamese numbers in words, two to ninety-nine: "sáu", "mười", "mười hai", "hai mươi tám", "ba mươi mốt". */
const VI_DIGIT: Record<string, number> = { một: 1, mốt: 1, hai: 2, ba: 3, bốn: 4, tư: 4, năm: 5, lăm: 5, sáu: 6, bảy: 7, tám: 8, chín: 9 }
const VI_NUMBER = '(?:(?:hai|ba|bốn|năm|sáu|bảy|tám|chín)\\s+mươi(?:\\s+(?:mốt|một|hai|ba|bốn|tư|lăm|năm|sáu|bảy|tám|chín))?|mười(?:\\s+(?:một|hai|ba|bốn|lăm|năm|sáu|bảy|tám|chín))?|hai|ba|bốn|năm|sáu|bảy|tám|chín)'
function viNumber(words: string): number {
  const w = words.toLowerCase().split(/\s+/)
  if (w[0] === 'mười') return 10 + (w[1] ? VI_DIGIT[w[1]]! : 0)
  if (w[1] === 'mươi') return VI_DIGIT[w[0]!]! * 10 + (w[2] ? VI_DIGIT[w[2]]! : 0)
  return VI_DIGIT[w[0]!]!
}
/** The noun a title counts ("10 loài cá…" → "loài"), if it names one. */
const titleNoun = (title: string) => title.match(new RegExp(`(?<![\\d.,])\\d{1,2}\\s*(${COUNT_NOUN})(?![\\p{L}])`, 'iu'))?.[1]?.toLowerCase()
/** The numbers a text gives with a noun, in digits or Vietnamese words: "10 loài", "mười loài", "hơn 50 loại", "sáu loại". */
function statedCounts(text: string, noun: string): number[] {
  const re = new RegExp(`(?<![\\p{L}\\d.,])(?:(\\d{1,2})|(${VI_NUMBER}))\\s+${noun.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}])`, 'giu')
  return [...text.matchAll(re)].map(m => (m[1] ? Number(m[1]) : viNumber(m[2]!)))
}
/** A video guide's opening and closing chapters, as a whole chapter's title ("Mục lục", "Mở đầu", "Kết", "Lời cuối"): not items. */
const CHAPTER_FRAME = /^(?:mục lục|mở đầu|mở bài|lời mở đầu|giới thiệu|tổng quan|kết|kết luận|kết thúc|kết bài|lời kết|lời cuối|lời cảm ơn|tổng kết|nhận xét cuối|intro(?:duction)?|outro|pendahuluan|pengenalan|kesimpulan|penutup|บทนำ|สรุป)\s*[.:]?$/iu
/** Each table's rows of data (a row with a cell that isn't a heading). */
const tableRows = (root: HTMLElement) => root.querySelectorAll('table').map(t => t.querySelectorAll('tr').filter(r => r.querySelector('td')).length)

/**
 * A title promises N things; does the text have N? It does when the text says so with the title's own noun ("10 loài",
 * "mười loài"), or has a run of numbered headings or labels, a list, a table or a chapters list of N, N bold leads, or
 * enough headings. It doesn't when the text says a larger number of the same thing, has that many, and never says N ("8
 * lý do" over a text that says "10 lý do" and has ten chapters: the chief of staff, 16 Nov 2026). "Hơn 50 loại…" wants
 * more than 50 of any of them.
 */
export function countMismatch(title: string, html: string, chapters: readonly string[] = []): string | undefined {
  const want = titleCount(title)
  if (!want) return undefined
  const more = MORE_THAN.test(title)
  const root = parse(html)
  const noun = titleNoun(title)
  const said = noun ? statedCounts(root.text.replace(/\s+/g, ' '), noun) : []
  if (said.includes(want)) return undefined
  const hs = headings(html).map(h => h.text.trim())
  const runs = numberedRuns(hs)
  const lists = root.querySelectorAll('ul, ol').map(l => l.childNodes.filter(n => n instanceof HTMLElement && n.rawTagName === 'li').length)
  const labels = labelRuns(labelsOf(root)).map(r => Math.max(...r.map(l => l.n)))
  const leads = root.querySelectorAll('p, li').filter(el => { const f = el.childNodes.find(n => n.text.trim()); return f instanceof HTMLElement && f.rawTagName === 'strong' }).length
  const tables = tableRows(root)
  const marks = chapters.filter(c => !CHAPTER_FRAME.test(c.trim())).length
  const counts = [...runs, ...lists, ...labels, leads, ...tables, ...(chapters.length ? [marks] : [])]
  // A larger number of the same thing the text both says and has: the title undersells it ("8 lý do" over ten). One it
  // only mentions ("20 loài" Otocinclus in a guide to 5 catfish) doesn't count against the title.
  const larger = Math.max(0, ...said.filter(n => n > want && counts.includes(n)))
  if (larger && !more) return `title promises ${want}; the text says ${larger} ${noun} and has that many`
  if (more ? counts.some(n => n > want) || said.some(n => n > want) : counts.includes(want)) return undefined
  if (!runs.length && hs.length >= want) return undefined // unnumbered headings, enough of them to hold the items
  const sizes = [...new Set(lists)].sort((a, b) => a - b)
  return `title promises ${more ? 'more than ' : ''}${want}; ${runs.length ? `numbered headings run to ${runs.join(' and ')}` : `${hs.length} headings, none numbered`}${sizes.length ? `, lists of ${sizes.join(', ')}` : ''}${tables.length ? `, tables of ${tables.join(', ')}` : ''}${chapters.length ? `, ${marks} chapters` : ''}`
}

/** What the text says of its count, for a model writing the title again: the rule's own evidence (countMismatch). */
export function countEvidence(title: string, html: string, chapters: readonly string[] = []): string {
  const root = parse(html)
  const noun = titleNoun(title)
  const said = noun ? [...new Set(statedCounts(root.text.replace(/\s+/g, ' '), noun))] : []
  const tables = tableRows(root)
  const marks = chapters.filter(c => !CHAPTER_FRAME.test(c.trim()))
  return [
    ...(said.length ? [`The text says: ${said.map(n => `${n} ${noun}`).join(', ')}`] : []),
    ...(tables.length ? [`Its tables have ${tables.join(', ')} rows`] : []),
    ...(marks.length ? [`Its chapters (${marks.length}): ${marks.join('; ')}`] : []),
  ].join('\n')
}

/**
 * Headings with nothing under them (@aq/schema headingRoles, as the site and its built-page check read them): the last
 * block of a text, or a heading over one that isn't its sub-section ("Ngày 16 tháng 11" over "Ngày 26 tháng 11"). A
 * heading straight over its sub-sections is a group ("Lựa chọn loài" over one heading a species, "Sản phẩm" over two
 * products), and stays: the site shows it a level above them.
 */
const emptyHeadings = (root: HTMLElement) => headingRoles(root).filter(h => h.role === 'empty')
const elements = (root: HTMLElement) => root.childNodes.filter((n): n is HTMLElement => n instanceof HTMLElement)
/** Headings with nothing under them. */
export function emptySections(html: string): string[] {
  return emptyHeadings(parse(html)).map(h => h.text)
}
/** The text without its empty headings. */
export function dropEmptyHeadings(html: string): string {
  if (!html.includes('<h3>')) return html
  const root = parse(html)
  let changed = false
  // Again until none is left: two headings at the end both go.
  for (let empty = emptyHeadings(root); empty.length; empty = emptyHeadings(root)) {
    for (const h of empty) h.el.remove()
    changed = true
  }
  return changed ? root.toString() : html
}

/** Markdown or HTML a writer left in the text: **bold**, a "## heading", [a link](…), `code`, a tag written out. */
export function leftoverMarkup(t: string): string[] {
  return [
    ...t.matchAll(/(?<![\p{L}\p{N}*])\*\*(?=[\p{L}\p{N}])[^*\n]{1,80}(?<=[\p{L}\p{N}.!?])\*\*(?![\p{L}\p{N}*])/gu),
    ...t.matchAll(/(?:^|\s)#{1,4} \p{L}[^.\n]{0,40}/gmu),
    ...t.matchAll(/\[[^\]\n]{1,80}\]\((?:https?:|\/)[^)\s]*\)/g),
    ...t.matchAll(/`[^`\s][^`\n]{0,40}`/g),
    ...t.matchAll(/<\/?(?:p|br|h\d|li|ul|strong|em|div|span)\b[^>]{0,20}>/gi),
  ].map(m => m[0].trim())
}

/** An entity in plain text (a title, a summary point, an FAQ): the site escapes plain text itself, so readers see "&amp;". */
export const plainEntities = (s: string) => [...s.matchAll(/&(?:amp|lt|gt|quot|apos|nbsp|#\d+|#x[0-9a-f]+);/gi)].map(m => m[0])

/**
 * The source site's page furniture left in a text: its readers' comments ("4 bình luận về…", "7 ý kiến về…", "12
 * thoughts on…", "Bình luận của độc giả"), its comment form ("Để lại bình luận", "Leave a Reply"), its related posts
 * ("Bài viết liên quan:" and the list after it). The pages carried readers' names and replies from another site. As a
 * heading, or as a paragraph of its own, and only in the shape the comment plugins write: a count of comments on the
 * quoted post title ("7 ý kiến về “…”"), the readers' comments by name ("Bình luận của độc giả"), the form's or the
 * list's label and nothing else. A heading of the text's own ("Một suy nghĩ cuối cùng", "Bình luận của Ken Childs" in a
 * text of letters, "Gửi phản hồi cho nhà sản xuất") stays.
 */
const COMMENT = 'bình luận|phản hồi|ý kiến|suy nghĩ|comments?|responses?|thoughts?|repl(y|ies)|komentar|tanggapan|komen|ulasan|ความคิดเห็น'
const COMMENTS = new RegExp(`^((\\d+|một|one) (${COMMENT})(\\s(về|on|to|untuk|pada|tentang|mengenai)|\\s*เกี่ยวกับ)\\s*["“”'‘’«]|((\\d+|một|one) (${COMMENT})|(bình luận|ý kiến) của (độc giả|bạn đọc)|readers?'? comments|reader's comments|komentar pembaca|komen pembaca|ความคิดเห็นของผู้อ่าน)(\\s*\\([^)]*\\))?\\s*:?$)`, 'i')
const FORM = /^((để lại|gửi) (một )?(bình luận|phản hồi|ý kiến)( của bạn)?|leave a (reply|comment)( to [^.]{1,40}?)?|tinggalkan (balasan|komentar|komen|ulasan)|แสดงความคิดเห็น)(\s*(hủy (trả lời|phản hồi)|cancel reply|batalkan balasan|batal balas))?\s*:?$/i
const RELATED = /^(bài (viết )?liên quan|nội dung liên quan|related (posts|articles|content)|artikel terkait|artikel berkaitan|kandungan berkaitan|บทความที่เกี่ยวข้อง)\s*:?$/i
type Furniture = 'comments' | 'form' | 'related'
function furnitureOf(el: HTMLElement): Furniture | undefined {
  if (el.rawTagName !== 'h3' && el.rawTagName !== 'p') return undefined
  const t = el.text.replace(/\s+/g, ' ').trim()
  if (COMMENTS.test(t)) return 'comments'
  if (FORM.test(t)) return 'form'
  // A paragraph may carry the first related post after the label: "Bài viết liên quan: Cách nuôi…".
  if (RELATED.test(t) || (el.rawTagName === 'p' && RELATED.test(t.split(':')[0]!))) return 'related'
  return undefined
}
/** The blocks cutFurniture cuts (furniture and what goes with it), and whether that is more than half the text. */
function furnitureCut(html: string) {
  const root = parse(html)
  const els = elements(root)
  const cut: HTMLElement[] = []
  const found = els.filter(el => furnitureOf(el)).map(el => el.text.replace(/\s+/g, ' ').trim())
  for (let i = 0; i < els.length; i++) {
    const kind = furnitureOf(els[i]!)
    if (!kind) continue
    cut.push(els[i]!)
    const listsOnly = kind === 'related' // as a heading too: a paragraph of the text's own may follow its list
    while (els[i + 1] && els[i + 1]!.rawTagName !== 'h3' && (!listsOnly || ['ul', 'ol'].includes(els[i + 1]!.rawTagName))) cut.push(els[++i]!)
  }
  return { root, cut, found, tooMuch: cut.reduce((n, e) => n + e.text.length, 0) > root.text.length / 2 }
}
/** The furniture the sweep cuts from a text. */
export const furniture = (html: string) => { const f = furnitureCut(html); return f.tooMuch ? [] : f.found }
/** Furniture longer than the rest of its text: left for a person (a short text with a long comment thread under it). */
export const longFurniture = (html: string) => { const f = furnitureCut(html); return f.tooMuch ? f.found : [] }
/**
 * The text without its furniture: related posts with the lists after them, comments and a comment form with everything
 * up to the next heading. Never more than half a text: such a text is left as it is, and listed (longFurniture).
 */
export function cutFurniture(html: string): string {
  const { root, cut, tooMuch } = furnitureCut(html)
  if (!cut.length || tooMuch) return html
  for (const e of cut) e.remove()
  return root.toString().trim()
}

/**
 * A sentence that only says a text is translated, adapted or used with permission, as a source writes it under an
 * article it reprints ("Được Loaches Online chuyển thể với sự cho phép.", "Diterjemahkan dengan izin dari …",
 * "แปลโดยได้รับอนุญาตจาก …"). The site never says it (owner, 2026-11-05): a page's sources' list says where its text
 * comes from. Only a sentence whose whole point is that note: what it says is done with permission is translating,
 * adapting, reprinting or using it, with at most who did it and whose permission; "Chỉ bắt cá với sự cho phép của cơ quan
 * quản lý." and "Hãy dùng thuốc với sự cho phép của bác sĩ." stay.
 */
const PERMISSION_NOTE = [
  /^(?:(?:bài(?: viết)?|nội dung|ảnh)(?: này)?\s+)?(?:được\s+(?:[^\s.!?]+\s+){0,5}?)?(?:chuyển thể|biên dịch|dịch|đăng lại|in lại|sử dụng|dùng)(?:\s+lại)?\s+với sự cho phép(?:\s+của\s+[^.!?,;:]{1,60})?$/i,
  /^(?:(?:artikel|tulisan|konten|foto)(?: ini)?\s+)?(?:diterjemahkan|diadaptasi|digunakan|dipakai|dicetak ulang|diterbitkan ulang|dimuat ulang)(?:\s+oleh\s+[^.!?,;:]{1,60}?)?\s+(?:dengan|atas)\s+(?:se)?izin(?:\s+[^.!?,;:]{1,60})?$/i,
  /^(?:(?:บทความ|เนื้อหา|ภาพ)(?:นี้)?\s*)?(?:ได้รับการ)?(?:แปล|ดัดแปลง|เรียบเรียง|นำมาใช้|ใช้|เผยแพร่ซ้ำ|ตีพิมพ์ซ้ำ)(?:โดย\s*[^.!?]{1,40}?\s*)?โดยได้รับอนุญาต(?:จาก\s*[^.!?]{1,60})?$/,
]
export const isPermissionNote = (sentence: string) => {
  const s = sentence.replace(/\s+/g, ' ').trim().replace(/[.!]$/, '').trim()
  return PERMISSION_NOTE.some(re => re.test(s))
}
/** The text without its permission notes (isPermissionNote): the sentence, or its paragraph when it is all there is. */
export function dropPermissionNotes(html: string): string {
  if (!/với sự cho phép|izin|โดยได้รับอนุญาต/i.test(html)) return html
  const root = parse(html)
  let changed = false
  for (const p of root.querySelectorAll('p')) {
    const notes = p.text.replace(/\s+/g, ' ').trim().split(/(?<=[.!?])\s+/).filter(isPermissionNote)
    let inner = p.innerHTML
    // A note written with markup inside it (a link, an entity) is left: only its plain words are cut.
    for (const n of notes) {
      const i = inner.lastIndexOf(n)
      if (i < 0) continue
      const before = inner.slice(0, i).trimEnd(), after = inner.slice(i + n.length).trimStart()
      inner = before && after ? `${before} ${after}` : before || after
    }
    if (inner === p.innerHTML) continue
    changed = true
    if (parse(inner).text.trim()) p.set_content(inner)
    else p.remove()
  }
  return changed ? root.toString() : html
}

/** The innermost paragraphs, list items and divs of a text, outside a figure (a caption there belongs to its image). */
const leafBlocks = (root: HTMLElement) => root.querySelectorAll('p, li, div').filter(el => {
  if (el.querySelector('p, li, div, ul, ol, table, figure, img')) return false
  for (let n: HTMLElement | null = el.parentNode; n; n = n.parentNode) if (n.rawTagName === 'figure') return false
  return true
})
const textOf = (el: HTMLElement) => el.text.replace(/\s+/g, ' ').trim()
const wordCount = (s: string) => s.split(' ').filter(Boolean).length
/** Every leaf block of a text that `is` says goes, cut: the text as it was when there is none. */
function cutBlocks(html: string, is: (text: string) => boolean): string {
  const root = parse(html)
  const cut = leafBlocks(root).filter(el => is(textOf(el)))
  if (!cut.length) return html
  for (const el of cut) el.remove()
  return dropEmptyBlocks(root.toString()).trim()
}
const foundBlocks = (html: string, is: (text: string) => boolean) => leafBlocks(parse(html)).map(textOf).filter(is)

/**
 * A source's photo caption or credit left in a text as a block of its own, the photo it went with not there: "Ảnh:
 * <name>", "Hình: Staurogyne repens.", "Foto: …", "ภาพ: …", "Hình 1. …", or a caption ending in its photographer's
 * "© <name>". A page's photos carry their own captions and credits, and a caption whose photo the page doesn't show reads
 * as a stray line. Only a whole block of that shape: a label (50 words at most) needs its colon right after it ("Ảnh
 * hưởng của pH:", "ภาพรวม:", "Fotosintesis:" stay); a "©" must be the block's end, with at most a name after it, in a
 * block of 100 words at most (the longest caption on 12 Nov had 89, of a meeting's photo); a sentence about taking
 * photos stays. A caption inside a <figure> belongs to its image, and stays.
 */
const CAPTION_LABEL = /^\(?\s*(?:(?:chú thích ảnh|nguồn ảnh|hình ảnh|ảnh|hình|photo(?:graph)?s?(?: credits?)?|image|picture|foto|gambar|sumber foto|kredit foto|ภาพถ่าย|ภาพประกอบ|ภาพ|รูปภาพ|รูป|ที่มาภาพ|เครดิตภาพ)\s*:|(?:hình|ảnh|figure|fig\.|gambar|ภาพที่)\s*\d{1,2}\s*[:.](?=\s))/iu
export const isPhotoCaption = (text: string) => {
  if (!text) return false
  if (CAPTION_LABEL.test(text)) return wordCount(text) <= 50
  // The credit at the end: after the last "©", a name and nothing else (eight words at most, no sentence after it).
  const at = text.lastIndexOf('©')
  if (at < 0 || wordCount(text) > 100) return false
  const after = text.slice(at + 1).trim()
  return after.length > 0 && after.length <= 60 && wordCount(after) <= 8 && !/[.!?]\s+\p{Ll}/u.test(after)
}
/** The orphan photo captions in a text (isPhotoCaption). */
export const photoCaptions = (html: string) => (/©|:|\d[.:]/.test(html) ? foundBlocks(html, isPhotoCaption) : [])

/**
 * What a caption says once its label and its credits are off. Many of a source's captions carry a fact or advice found
 * nowhere else on the page ("Dù một số người có nói gì đi nữa, không nên thả cá sống vào cho đến khi bể đã hoàn tất chu
 * trình.", "P. partipentazona khá dễ nhận ra."), and those stay, without the label and the credits (two stand-in reads,
 * 15 Nov 2026): more than eight words, a year, or a sentence of four words or more. A caption only of what the photo
 * shows (a fish's or plant's name: "Staurogyne repens.", "Dạng vây đỏ của Y. modesta") or a list of credits goes whole.
 */
// A credit's own lead word only after a stop or a bracket ("… hồ Malawi. Ảnh ©"), never a sentence's last word ("Cá trong ảnh ©").
const CREDIT_LEAD = /(?:(?<=(?:^|[.!?(\[–—|/])\s*)(?:ảnh|hình|nguồn|photo|foto|credit)\s*:?)?[\s(\[–—|/-]*$/iu
const CREDIT_LABELS = /(?:ảnh|hình|photos?|foto|gambar|ภาพ)[^.:;]{0,30}:/giu
const CAPTION_YEAR = /(?<!\d)(?:1[89]|20)\d\d(?!\d)/
const letterWords = (s: string) => s.split(/\s+/).filter(w => /\p{L}/u.test(w)).length
/** Where a caption's trailing credits start ("… © A", "… © A © B"): its length when it has none. */
const creditStart = (text: string) => {
  let end = text.length
  for (let at = text.lastIndexOf('©'); at >= 0; at = end > 0 ? text.lastIndexOf('©', end - 1) : -1) {
    const after = text.slice(at + 1, end).trim()
    if (after.length > 60 || wordCount(after) > 8 || /[.!?]\s+\p{Ll}/u.test(after)) break
    end = at
  }
  return end
}
const captionSays = (text: string) => {
  const label = CAPTION_LABEL.exec(text)?.[0].length ?? 0
  return text.slice(label, Math.max(label, creditStart(text))).replace(CREDIT_LEAD, '').replace(/^\s*[)\]]?\s*/u, '').trim()
}
const saysSomething = (text: string) => {
  if ((text.match(CREDIT_LABELS) ?? []).length >= 2) return false
  const said = captionSays(text), n = letterWords(said)
  // Starting in lowercase once its label goes, it is the photo's list, not a sentence ("Ảnh: hai cá đực (…), một cá cái
  // (…)"; a stand-in read of 15 Nov 2026).
  if (/^[^\p{L}]*\p{Ll}/u.test(said)) return false
  return n > 8 || CAPTION_YEAR.test(said) || (n >= 4 && /[.!?…]["'”’)]*$/u.test(said))
}
/** The block's own words without the caption's label and credit: only words change, never a tag. */
function keepSaid(el: HTMLElement) {
  const nodes = textNodes(el)
  const text = nodes.map(t => t.rawText).join('')
  const lead = /^\s*/.exec(text)![0].length
  const label = CAPTION_LABEL.exec(text.slice(lead))?.[0].length ?? 0
  const end = text.slice(0, creditStart(text)).replace(CREDIT_LEAD, '').trimEnd().length
  // The label's opening bracket closes at the end: "(Ảnh: …)" keeps neither.
  const open = /^\(/.test(text.slice(lead)) && /\)\s*$/.test(text.slice(0, end)) ? 1 : 0
  let from = lead + label
  while (/\s/.test(text[from] ?? '')) from++
  const to = end - open
  let pos = 0
  for (const t of nodes) {
    const a = pos, b = pos + t.rawText.length
    pos = b
    t.rawText = t.rawText.slice(Math.max(0, Math.min(from, b) - a), Math.max(0, Math.min(to, b) - a))
  }
}
/** The text without its orphan captions: one only of what its photo shows goes, one that says something keeps that. */
export function dropPhotoCaptions(html: string): string {
  if (!/©|:|\d[.:]/.test(html)) return html
  const root = parse(html)
  const found = leafBlocks(root).filter(el => isPhotoCaption(textOf(el)))
  if (!found.length) return html
  for (const el of found) if (saysSomething(textOf(el))) keepSaid(el); else el.remove()
  return dropEmptyBlocks(root.toString()).trim()
}

/**
 * A source's thanks to the people or shops who helped it, as a block of its own: "Cảm ơn <name>.", "Xin cảm ơn <name> đã
 * góp ý", "Terima kasih kepada <name>.", "Penghargaan kepada <name>.", "ขอบคุณ <name>", "Thanks to <name> for the
 * photos". Not ours to say (PRODUCT.md: never the author on a page): the page's sources' list says whose text it is.
 * Every sentence of the block is a thanks to names (capitalised, not "Bạn" or "Anda"; Thai names only in Latin letters,
 * since Thai script has no capitals to tell a name by), and after the names comes nothing, or a reason that is help with
 * the text: "đã góp ý", "vì những bức ảnh", "atas izinnya", "for the photos". A block with any other sentence stays, as
 * does a thanks inside care advice ("Cảm ơn Seachem Prime giúp khử clo" has no reason word after the name), a figure, and
 * "cảm ơn" anywhere but a sentence's start.
 */
const THANKS_WORD = /^(?:xin\s+)?(?:(?:chân thành|đặc biệt|rất|gửi lời|xin gửi lời)\s+)?(?:cảm ơn|cám ơn)(?:\s+(?:chân thành|rất nhiều|đặc biệt))?(?:\s+(?:tới|đến))?\s+|^(?:(?:ucapan|jutaan)\s+)?(?:terima\s+kasih|penghargaan|berterima\s+kasih)(?:\s+(?:banyak|khusus|juga))?\s+(?:kepada|buat|untuk)\s+|^(?:ขอ)?ขอบคุณ(?:มาก)?(?:\s*(?:แก่|ถึง|คุณ))?\s*|^(?:(?:many|special|our)\s+)?thanks\s+(?:also\s+)?(?:go\s+)?(?:to\s+)|^(?:we\s+(?:would\s+like\s+to\s+)?)?thank(?:s)?\s+(?:you\s+)?(?:to\s+)?/iu
const NOT_A_NAME = /^(?:bạn|anda|kamu|awak|you|quý|everyone|all)(?!\p{L})/iu
/** A word of a name: capitalised, an initial, a site's name with its domain, or a word inside one ("De la", "van", "Tiến sĩ"). */
const NAME_WORD = /^(?:\p{Lu}[\p{L}\p{M}'’.-]*|de|da|del|der|den|la|le|van|von|dos|do|du|bin|binti|sĩ)$/u
const JOIN = /^(?:và|cùng|and|&|dan|serta|และ)$/iu
/** Words for a group among the names: "và các cộng tác viên thường xuyên <names>", "our regular contributors". */
const GROUP = /^(?:các|những|cộng|tác|viên|thường|xuyên|nhóm|para|rekan|kontributor|tetap|the|our|regular|contributors|team)$/iu
const REASON_START = /^(?:đã|vì|về|cho|for|atas|karena|kerana|yang|untuk|ที่|สำหรับ)$/iu
const THANKS_FOR = /(?<!\p{L})(?:góp ý|bổ sung|ảnh|hình|cho phép|giúp|chia sẻ|thông tin|hỗ trợ|cung cấp|biên tập|hiệu đính|nhận xét|gợi ý|đóng góp|tư liệu|mẫu vật|bantuan|foto|gambar|izin|informasi|maklumat|masukan|saran|koreksi|komentar|membantu|sumbangan|help|photos?|photographs?|images?|pictures?|permission|information|comments?|review|assistance|input|suggestions?|specimens?|ภาพ|รูป|ข้อมูล|ความช่วยเหลือ|อนุญาต|คำแนะนำ)(?!\p{L})/iu
const isThanksSentence = (s: string) => {
  const m = s.match(THANKS_WORD)
  if (!m) return false
  const rest = s.slice(m[0].length).replace(/[.!]+$/, '').trim()
  if (!/^\p{Lu}/u.test(rest) || NOT_A_NAME.test(rest) || /\d|[:;]/.test(rest)) return false
  const ws = rest.replace(/,/g, ' ').split(' ').filter(Boolean)
  const at = ws.findIndex(w => !NAME_WORD.test(w) && !JOIN.test(w) && !GROUP.test(w))
  if (at < 0) return ws.length <= 30
  const reason = ws.slice(at)
  return REASON_START.test(reason[0]!) && reason.length <= 20 && THANKS_FOR.test(reason.join(' '))
}
export const isThanks = (text: string) => {
  if (!text || !/cảm ơn|cám ơn|terima kasih|penghargaan|ขอบคุณ|thank/iu.test(text)) return false
  // Sentences end at a stop before a space; an initial's stop ("J. D. Example") is no end.
  const sentences = text.split(/(?<=[.!?])(?<!(?:^|\s)\p{Lu}\.)\s+/u).filter(Boolean)
  return sentences.length > 0 && sentences.every(isThanksSentence)
}
/** The thanks lines in a text (isThanks). */
export const thanksLines = (html: string) => (/cảm ơn|cám ơn|terima kasih|penghargaan|ขอบคุณ|thank/iu.test(html) ? foundBlocks(html, isThanks) : [])
/** The text without them. */
export const dropThanks = (html: string) => (/cảm ơn|cám ơn|terima kasih|penghargaan|ขอบคุณ|thank/iu.test(html) ? cutBlocks(html, isThanks) : html)

/**
 * An email address. The repository is public and an address belongs to a person, so no page prints one (the chief of
 * staff, 16 Nov 2026): a source's letters had printed their author's in each header ("Từ: <name> (<address>)"). A file
 * name with a scale mark or a frame rate ("ảnh@2x.PNG", "1080p@60fps.mov") isn't one: a picture, video, sound or code
 * file's extension, any case, is no address's end. Before the "@", Latin letters with their accents, digits and "._%+-",
 * as videos.ts reads a video's title: Thai and Chinese run their words together, and a wider class would take the words
 * beside an address with it. An address ends where no Latin letter or digit follows, nor a file's extension
 * ("logo@2x.min.js" is a file; "1080p@60fps.movไทย" too), and a link's user ("https://user@host", "https://user:pass@host") is no person's address. Each part is held to an
 * address's own limits (64 letters before the "@", 63 a part), and a match starts only where an address can, so no
 * string, however long, makes it slow: the sweep reads every file each cycle.
 */
const LETTER = String.raw`\p{Script=Latin}\p{Nd}\u0300-\u036f`
const FILE = '3gp|aac|asf|ass|avi|avif|bmp|css|dng|flac|flv|gif|hdr|heic|heif|ico|jfif|jpe?g|js|m2ts|m4a|m4v|mkv|mov|mp3|mp4|mpe?g|mts|mxf|ogg|ogv|opus|pdf|png|raw|rmvb|srt|svg|tiff?|ts|vob|vtt|wav|webm|webp|wmv|zip'
const EMAIL = String.raw`(?<![${LETTER}._%+-])(?<!\/\/[^\s/@]{0,64})(?:mailto:)?[${LETTER}._%+-]{1,64}(?:['’&=][${LETTER}._%+-]{1,64}){0,3}@[${LETTER}-]{1,63}(?:\.[${LETTER}-]{1,63}){0,8}\.(?!(?:${FILE})(?![\p{Script=Latin}\p{N}\p{M}]))\p{Script=Latin}{2,24}(?![\p{Script=Latin}\p{N}\p{M}]|\.(?:${FILE})(?![\p{Script=Latin}\p{N}\p{M}]))`
/**
 * An address written out so a program won't read it, which video titles and letters do ("someone [at] example [dot] org",
 * "Email: someone at example dot com", a full-width "＠", "&#64;"): its to catch too (the chief of staff, 16 Nov). A mark
 * touches both words ("Line ＠example.com" is a handle). The word "at" counts only after a word that says an address
 * follows and with the dots written out too, so "available at example.com" and "Find us at example dot com" are sentences;
 * the last part is a known ending, so "(at) home (dot) X" isn't one.
 */
const AT_MARK = String.raw`(?:\s*[\[({<]\s*at\s*[\])}>]\s*|＠|&#0*64;|&#x0*40;)`
const DOT_MARK = String.raw`\s*[\[({<]\s*dot\s*[\])}>]\s*`
const ENDING = 'com|org|net|edu|gov|mil|info|biz|io|co|me|vn|uk|de|fr|nl|be|ch|at|it|es|pt|pl|cz|ru|ua|se|no|dk|fi|ie|jp|kr|cn|tw|hk|sg|my|id|th|ph|in|au|nz|ca|us|mx|br|ar|za'
const PART = String.raw`[${LETTER}-]{1,63}`
const SPELLED_END = String.raw`(?![\p{Script=Latin}\p{N}\p{M}]|${DOT_MARK}${PART}|\s+dot\s+${PART}|\.[${LETTER}])`
// The plain word "at" only after a word that says an address follows ("Email:", "liên hệ", "surel"), so "Find us at
// example dot com" stays a sentence; each address with its own word, so a cut takes every one in a pass.
const CUE = String.raw`(?:e-?mail|mail|thư|liên\s hệ|contact|surel|emel|อีเมล)(?:\s{0,3}[:：]\s{0,3}|\s{1,3})`
const SPELLED = String.raw`(?:(?<![${LETTER}._%+-])[${LETTER}._%+-]{1,64}${AT_MARK}${PART}(?:(?:${DOT_MARK}|\s+dot\s+|\.)${PART}){0,4}(?:${DOT_MARK}|\s+dot\s+|\.)(?:${ENDING})${SPELLED_END}|(?<=${CUE})(?<![${LETTER}._%+-])[${LETTER}._%+-]{1,64}\s+at\s+${PART}(?:(?:${DOT_MARK}|\s+dot\s+)${PART}){0,4}(?:${DOT_MARK}|\s+dot\s+)(?:${ENDING})${SPELLED_END})`
/** Something in a text that may be an address, either way: the check and the cut read a file only when it has one. */
export const mayHoldEmail = (text: string) => /@|＠|&#0*64;|&#x0*40;|[\[({<]\s*at\s*[\])}>]|\sdot\s|[\[({<]\s*dot\s*[\])}>]/iu.test(text)
const ANY_EMAIL = new RegExp(EMAIL, 'iu')
const ANY_SPELLED = new RegExp(SPELLED, 'iu')
const BRACKETED_EMAIL = new RegExp(String.raw`(?<!\s)\s*(?:\(|\[|&lt;|<)\s*(?:${EMAIL}|${SPELLED})\s*(?:\)|\]|&gt;|>)`, 'giu')
const BARE_EMAIL = new RegExp(String.raw`(?<!\s)\s*(?:${EMAIL}|${SPELLED})`, 'giu')
const MAILTO_LINK = /<a\b[^>]*\bhref\s*=\s*["']mailto:[^"']*["'][^>]*>([\s\S]*?)<\/a>/giu
export const hasEmail = (text: string) => (text.includes('@') && ANY_EMAIL.test(text)) || (mayHoldEmail(text) && ANY_SPELLED.test(text))
/**
 * The text without its email addresses: a link to one keeps its words, and an address goes with the brackets round it and
 * the space before it. What hasEmail finds, this cuts, so the sweep mends every hit the real-content test can have.
 */
export const dropEmails = (html: string) => {
  let out = html
  for (let i = 0; i < 3 && hasEmail(out); i++) out = out.replace(MAILTO_LINK, '$1').replace(BRACKETED_EMAIL, '').replace(BARE_EMAIL, '')
  return out
}
/** A string that is one link and nothing else ("https://example.net/?mail=…"): the check and the cut leave it whole. */
export const isLink = (s: string) => /^(?:https?|ftp):\/\/\S+$/iu.test(s)
/** A picture or a video, which the check and the cut don't read. */
export const isMediaFile = (f: string) => /\.(?:png|jpe?g|gif|webp|avif|ico|mp4|webm|mov)$/iu.test(f)
/**
 * A stored file's data with the email addresses cut from every string, its keys too (dropEmails): the captions' translations
 * are keyed by the Vietnamese caption, which then reads as its photo's does. A string that is one link stays whole
 * (isLink). Its shape stays.
 */
export const dropEmailsDeep = <T>(v: T): T => (typeof v === 'string' ? (isLink(v) ? v : dropEmails(v))
  : Array.isArray(v) ? v.map(dropEmailsDeep)
  : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [dropEmails(k), dropEmailsDeep(x)]))
  : v) as T

/**
 * "© <name>" in a fish page's references, after a work's title ("The ETYFish Project Fish Name Etymology Database ©
 * <name>."): its compiler's name, which a page doesn't print. The "©" and the name go; the work's title, its link and the
 * stop after stay. Only one name ending its citation (a stop, a comma, the end): a "©" with a year, two names, or more of
 * the citation after the name is left as it is.
 */
// A stop inside a name only before small letters (a site's domain); a stop after the surname ends the citation.
const REF_NAME = String.raw`(?:\p{Lu}\.|\p{Lu}[\p{L}\p{M}'’-]*(?:\.\p{Ll}+)*)`
const REF_PARTICLE = String.raw`(?:de|da|del|der|den|la|le|van|von|dos|do|du)`
const REF_CREDIT = new RegExp(String.raw`\s*©\s*${REF_NAME}(?:\s+(?:${REF_PARTICLE}\s+)*${REF_NAME}){0,3}(?=\s*(?:[.,;)]|$))`, 'gu')
/** A text's own words, a text node at a time: what the references fix reads and changes. */
const textNodes = (n: HTMLElement): TextNode[] => n.childNodes.flatMap(c => (c instanceof HTMLElement ? textNodes(c) : c instanceof TextNode ? [c] : []))
/** The "© <name>" credits in a references text, as written. */
export const refCredits = (html: string) => (html.includes('©') ? textNodes(parse(html)).flatMap(t => [...t.rawText.matchAll(REF_CREDIT)].map(m => m[0].trim())) : [])
/** The references text without them: only its words change, never a tag or a link. */
export function dropRefCredits(html: string): string {
  if (!html.includes('©')) return html
  const root = parse(html)
  let changed = false
  for (const t of textNodes(root)) {
    // A name ending in an initial takes the citation's stop with it: the stop stays.
    const now = t.rawText.replace(REF_CREDIT, m => (m.endsWith('.') ? '.' : ''))
    if (now !== t.rawText) { t.rawText = now; changed = true }
  }
  return changed ? dropEmptyBlocks(root.toString()).trim() : html
}

/**
 * The later copies of a page's paragraphs (60 characters or more), in reading order across its texts: field index →
 * paragraph indexes. Within one text, a short line (under 120 characters) with no other copy beside it is the text's
 * own: a list that repeats it under each item ("Cây dễ chăm và nhân giống bằng cách cắt ngọn hoặc tách chồi bên." under
 * two plants of the nitrate guide). A copy in another text (Seriously Fish's distribution again as its habitat) or a
 * run of copies (a block pasted twice) is a repeat.
 */
export function laterCopies(fields: { field: string; html: string }[]): Map<number, Set<number>> {
  const first = new Map<string, number>()
  const out = new Map<number, Set<number>>()
  fields.forEach((f, fi) => {
    if (f.field.startsWith('sections.references')) return
    const ps = parse(f.html).querySelectorAll('p').map(x => x.text.replace(/\s+/g, ' ').trim())
    const from = ps.map(t => { if (t.length < 60) return undefined; const at = first.get(t); if (at === undefined) first.set(t, fi); return at })
    const copy = (i: number) => from[i] !== undefined
    const keep = new Set(ps.flatMap((t, i) => (copy(i) && (from[i] !== fi || t.length >= 120 || copy(i - 1) || copy(i + 1)) ? [i] : [])))
    if (keep.size) out.set(fi, keep)
  })
  return out
}
/** A page's texts without the later copies of its paragraphs (laterCopies). */
export function dropRepeats<F extends { field: string; html: string }>(fields: F[]): F[] {
  const copies = laterCopies(fields)
  return fields.map((f, fi) => {
    const drop = copies.get(fi)
    if (!drop) return f
    const root = parse(f.html)
    root.querySelectorAll('p').forEach((p, i) => { if (drop.has(i)) p.remove() })
    return { ...f, html: dropEmptyBlocks(root.toString()).trim() }
  })
}

/**
 * "Trang lưu ý rằng…", "Trang cũng nêu…": the translator writing what "the page" (the source) says, instead of saying it.
 * No safe fix (who says it matters): the reader's writer rewrites it, kept only when its reviewer passes it.
 */
// Not "ghi": a guide about websites says what a site lists ("trang ghi đủ các mục sau").
const SOURCE_PAGE = /(?<!\p{L})(?:[Tt]rang (?:này )?(?:cũng )?(?:lưu ý|nêu|cho biết|khuyên|nhấn mạnh)|(?:[Hh]alaman|[Ll]aman) (?:ini )?(?:juga )?(?:menyebutkan|menyebut|mencatat|menyatakan|menekankan))(?!\p{L})|หน้า(?:นี้|เว็บ(?:นี้)?)(?:ยัง)?(?:ระบุ|กล่าว|แนะนำ)/u
/** Where a page says "the page notes…": the field and the sentence. */
export function sourcePagePhrases(p: Page): { field: string; quote: string }[] {
  return prose(p).flatMap(f => blocks(f.html).filter(b => SOURCE_PAGE.test(b.text)).map(b => ({
    field: f.field, quote: b.text.split(/(?<=[.!?])\s+/).find(s => SOURCE_PAGE.test(s)) ?? b.text,
  })))
}

/**
 * Text written from a video talking about the video or who made it. Not "kênh" alone (a light's "kênh màu") nor a name a
 * sentence could carry another way: "bài review" is the summary's own word for its sources.
 */
const VIDEO_TALK = /(?<!\p{L})(?:trong video|video này|theo video|người làm video|người review|người đánh giá|reviewer|youtuber|tác giả|kênh youtube|kênh này|anh ấy|chị ấy|cô ấy|ông ấy|bạn ấy|in this video|the reviewer|the youtuber)(?!\p{L})/iu
/**
 * What a text says of the video or the channel it comes from (PRODUCT.md: never on a page): the words, and each channel's
 * name, capitals as the channel writes them: "Cá Cảnh" is a channel, "cá cảnh" the hobby.
 */
export function namesSource(text: string, channels: string[]): string[] {
  const words = [...text.matchAll(new RegExp(VIDEO_TALK.source, 'giu'))].map(m => m[0].toLowerCase())
  const names = channels.map(c => c.trim()).filter(c => c.length >= 3 && new RegExp(`(?<![\\p{L}\\p{N}])${c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'u').test(text))
  return [...new Set([...words, ...names])]
}
/** Text saying AquaTome controls a product: only a product it controls (@aq/schema controlOf) may have it. */
const CONTROL_CLAIM = /aquatome[^.!?\n]{0,60}(?:điều khiển|hỗ trợ|bật tắt|kết nối|hẹn giờ)|(?:điều khiển|bật tắt|hẹn giờ)[^.!?\n]{0,60}(?:bằng|qua|trên|với|trong)\s+(?:ứng dụng\s+|trang\s+)?aquatome/iu
export const claimsControl = (text: string) => CONTROL_CLAIM.test(text)

const VI_LETTER = /[ăâđêôơưàáạảãèéẹẻẽìíịỉĩòóọỏõùúụủũỳýỵỷỹấầẩẫậắằẳẵặếềểễệốồổỗộớờởỡợứừửữự]/i
const VI_ONLY = /[ạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹđơư]/i
/** Vietnamese that belongs on any page (as the browser checks allow it): a decree's number, the language's own name. */
const VI_ALLOWED = [/\d+\/\d{4}\/NĐ-CP/g, /Tiếng Việt/g]
const EN_WORDS = new Set('the and of is are was were with to for this that these those it its be been can from on as or by their they will should when which have has not but into than more most such also only very there would could about after before while'.split(' '))
/** A citation: a year, authors or a journal's numbers, or a taxonomic group in brackets ("(Teleostei: Cyprinidae)"). */
const CITATION = /\b(1[789]\d\d|20[0-2]\d)\b|\(\p{Lu}\p{Ll}+:|\b(vol|pp|et al|doi|isbn)\b|journal|bulletin|proceedings|zootaxa|ichthyolog|\d+\s?:\s?\d+[-–]\d+/iu

/** Sentences in English on a Vietnamese, Indonesian or Thai page: no letters of the page's language, and English's small words. */
export function englishSentences(html: string, lang: Lang): string[] {
  return blocks(html).filter(b => !b.refs && !CITATION.test(b.text)).flatMap(b => b.text.replace(/[“"‘][^”"’]{0,300}[”"’]/g, ' ').split(/(?<=[.!?])\s+/)).filter(s => {
    const words = s.split(/\s+/).filter(Boolean)
    if (words.length < 6) return false
    if ((lang === 'vi' && VI_LETTER.test(s)) || (lang === 'th' && /[฀-๿]/.test(s))) return false
    const small = words.filter(w => EN_WORDS.has(w.toLowerCase().replace(/[^a-z]/g, ''))).length
    return small >= 3 && small / words.length >= 0.2
  }).map(s => clip(s.trim()))
}

/** Vietnamese left on an Indonesian or Thai page, outside the names the site marks as Vietnamese (lang="vi"). */
export function vietnameseLeft(s: string): string | undefined {
  const plain = VI_ALLOWED.reduce((t, re) => t.replace(re, ' '), s.replace(/<span lang="vi">[\s\S]*?<\/span>/g, ' '))
  return parse(plain).text.replace(/\s+/g, ' ').match(new RegExp(`.{0,30}${VI_ONLY.source}.{0,30}`, 'i'))?.[0]?.trim()
}

const IMPERIAL = /°\s?F\b|(?<=\d\s?)(?:inch(?:es)?|inci|นิ้ว)|(?<!\p{L})(?:gallons?|galon|gelen|gal)(?!\p{L})|แกลลอน|(?<=\d\s?)(?:ft|feet|foot|kaki|ฟุต)\b|(?<=\d\s?)(?:lbs?|pounds?|paun|ปอนด์)\b/giu
const METRIC = /°\s?C|\d\s?(?:cm|mm|m|km|l|lít|lit|liter|litre|ml|kg|g)\b|ซม|มม|ลิตร|เมตร|กก|องศาเซลเซียส/iu
const UNIT: [RegExp, string][] = [[/°/, '°F'], [/inch|inci|นิ้ว/i, 'inch'], [/gal|gelen|แกลลอน/i, 'gallon'], [/ft|feet|foot|kaki|ฟุต/i, 'feet'], [/lb|pound|paun|ปอนด์/i, 'pound']]
const unitOf = (m: string) => UNIT.find(([re]) => re.test(m))?.[1] ?? m
/** Imperial units in a text: those with no metric figure beside them (`alone`, with a little of the text), and the units of those with one. */
export function imperialUnits(t: string): { alone: string[]; beside: string[] } {
  const out = { alone: [] as string[], beside: [] as string[] }
  for (const m of t.matchAll(IMPERIAL)) {
    if (METRIC.test(t.slice(Math.max(0, m.index - 30), m.index + m[0].length + 30))) out.beside.push(unitOf(m[0]))
    else out.alone.push(clip(t.slice(Math.max(0, m.index - 30), m.index + m[0].length + 10).replace(/\s+/g, ' ').trim(), 60))
  }
  return out
}

/** Two spellings of one epithet: an ending changed with the genus ("aequifasciata", "aequifasciatus") or a letter or two off ("serverus"). */
function sameEpithet(a: string, b: string): boolean {
  const stem = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '').replace(/(us|um|a|is|e|i|ii|ae)$/, '')
  const [x, y] = [stem(a), stem(b)]
  if (x === y) return true
  const d: number[] = Array.from({ length: y.length + 1 }, (_, j) => j)
  for (let i = 1; i <= x.length; i++) {
    let prev = d[0]!
    d[0] = i
    for (let j = 1; j <= y.length; j++) { const t = d[j]!; d[j] = Math.min(d[j]! + 1, d[j - 1]! + 1, prev + (x[i - 1] === y[j - 1] ? 0 : 1)); prev = t }
  }
  return d[y.length]! <= (Math.min(x.length, y.length) >= 6 ? 2 : 1)
}
/** Words that follow a genus in a caption without being its species ("Corydoras resting", "Botia species are…"). */
const NOT_EPITHET = new Set('species are is was were has have had resting swimming feeding fry juvenile juveniles male males female females adult adults pair pairs group school shoal inflorescence flower flowers leaf leaves plant plants fish specimen specimens eggs young wild close head tail body with from and the in at on of by for showing sp spp cf aff var ssp subsp'.split(' '))
const LATIN = /(?:a|ae|us|um|is|i|ii|ensis|ense|oides|atus|ata|ens|ix|ops|ax|or|on|es|ei|ys|yx|ma|na)$/

/**
 * A photo caption that names a fish other than the page's ("Manduba (Ageneiosus inermis)" on Ageneiosus marmoratus): a
 * Latin name, in a genus the site has, that is another page's species or looks like one, in a caption that doesn't name
 * the page's species too (a spelling of it, one of its other names, a cultivar's name, "syn. O. vittatus"). In a caption
 * the engine wrote in Vietnamese, only another page's species counts ("Riccardia chia thùy" is Vietnamese).
 */
export function otherFish(caption: string, sci: string, others: string[], ctx: Ctx, strict = false): string | undefined {
  const clean = caption.replace(/['‘’"]/g, '')
  const genus = sci.split(/\s+/)[0]!
  const ownWords = [sci, ...others].flatMap(n => n.replace(/['‘’"]/g, '').split(/\s+/).slice(1)).filter(w => /^[a-z]{4,}$/i.test(w))
  // Every Latin name in the caption, abbreviated ones too ("O. vittatus"): one of the page's own means the photo is its.
  const all = [...clean.matchAll(/\b([A-Z][a-z]{2,}|[A-Z]\.) ([a-z]{4,})\b/g)]
  if (all.some(m => ownWords.some(w => sameEpithet(m[2]!, w)))) return undefined
  const vietnamese = VI_LETTER.test(caption)
  const other = all.filter(m => !m[1]!.endsWith('.') && !NOT_EPITHET.has(m[2]!) && !/(?:syn\.?|synonym|formerly|previously|referred to as|known as|traded as|sold as|=)\s*\(?$/i.test(clean.slice(Math.max(0, m.index - 30), m.index)))
    .find(m => ctx.species.has(`${m[1]} ${m[2]}`.toLowerCase()) || (!strict && !vietnamese && (ctx.genera.has(m[1]!) || m[1] === genus) && LATIN.test(m[2]!)))
  return other ? `${other[1]} ${other[2]}` : undefined
}

/**
 * A photo the sweep takes off the page: its caption names another species the site has a page for, and nothing in it
 * says the fish is still the page's: "imported as a contaminant in a batch of wild Garra flavatra" (on Garra
 * rakhinica), "Here with Garra flavatra", "among a shipment of Rasboroides vaterifloris", "known at the time as…".
 */
export function wrongFish(caption: string, sci: string, others: string[], ctx: Ctx): string | undefined {
  const other = otherFish(caption, sci, others, ctx, true)
  if (!other) return undefined
  const before = caption.slice(0, caption.indexOf(other.split(' ')[0]!))
  if (/(?<!\p{L})(with|among|batch|shipment|contaminant|mixed|cùng|với|bersama|dengan)(?!\p{L})/iu.test(before.slice(-40))) return undefined
  if (/\b(known\b[^.]{0,20}?\bas|formerly|previously|referred to as|mistaken|confused|misidentified|hybrid)\b/i.test(caption)) return undefined
  return other
}
/** A caption saying the photo is a map. */
export const isMap = (caption: string) => MAP.test(caption)
/**
 * What a Wikimedia Commons photo's own words say it is when it is no photo of the living fish or plant: a paper's plate,
 * a microscope picture, a drawing, a map, a dish (photos.ts `unfitCommons`, the screen a new photo passes, on the file's
 * name and the start of its description, which is a page photo's caption until a look writes another). The search for a
 * fish's name finds the papers about its parasites and bones, and photos from before a word was screened for stay: found
 * 2026-11-11 by the owner, on a page whose only photo was a parasite paper's plate. Not the screen's "other" (a
 * description that says "misidentified"): "first misidentified as …" is said of a photo of the right fish too, and only a look tells.
 */
export const notAlive = (c: { caption: string; file?: string }) => {
  const why = c.file ? unfitCommons({ title: c.file, description: c.caption }) : undefined
  return why?.startsWith('other') ? undefined : why
}
/**
 * What a source's own caption says is wrong with the fish in a photo, on a fish's or a breed's page (the chief of staff,
 * 2026-11-11, after a sick betta and three unwell fish were found on pages by eye; no model reads a caption).
 * - "unwell": dead, thin, wounded, sick or deformed, or damaged in a fight. The photo comes off a page that has another
 *   photo of its own (`unwellOff`, sweep.ts). Where it is the page's only photo it stays, never on a card.
 * - "blemish": a split or damaged fin said in passing of an ordinary specimen. The photo stays and counts as not
 *   typical, so a typical photo leads (photo-check.ts) and it is never on a card (curation.ts `cardWorthy`).
 * English only: a caption with Vietnamese letters is one we wrote, not the source's words. Not for plants, and not for
 * guides, where a guide on a disease shows a sick fish. A first, wider list hit 21 of 14,615 captions, 7 of them wrongly:
 * a shipwreck ornament, "dead corals", "physical damage is rare", breeding tubercules twice, an owner's story of a fish
 * that died years after the photo, and a caption of ours.
 * "Unwell" takes a photo off for good with nobody looking, so the lists lean to missing one (two readers' probes,
 * 2026-11-11): damage or injuries said to be rare are none, and nothing a sentence denies ("no signs of infection");
 * damage is weighed in its own sentence, so a later one on how the fish behaves doesn't make it a fight's; a fight or
 * a degree counts only where it is said of the damage ("torn in a fight", "badly torn"), so a fighting fish's name or
 * a heavily planted tank is none, and only another fish causes a fight's damage, not transport; a place named before the damage is what was damaged ("habitat
 * heavily damaged"); an infection, fin rot or a fungus counts only where the caption says the fish has it; and on a
 * breed's page a deformity or a growth is not asked, since it can be the breed's own shape (a balloon molly's spine, an
 * oranda's cap). Kept on purpose: a fish "feeding on a dead fish" has a dead fish in the picture, which no page shows.
 */
const UNWELL = /\b(?:deceased|dead (?:specimens?|fish|individuals?|males?|females?|juveniles?|adults?)|skinny|emaciated|underweight|starv(?:ed|ing)|wounded|injured|missing an? (?:eye|fin)|diseased|infected|(?:with|has|have|having|shows?|showing|suffering from) (?:an? )?(?:[a-z-]+ ){0,2}(?:infections?|fin[- ]?rot|fungus)|fungus on (?:its|his|her)|tumou?rs?|ulcers?|lesions?|dropsy|deform(?:ed|ity|ities)|sick|moribund)\b/gi
const BREED_SHAPE = /^(?:deform|tumou?r)/i
const DAMAGE = /\b(?:damaged?|injur(?:y|ies)|torn|split (?:caudal|dorsal|anal|pectoral|pelvic|tail)?[- ]?fins?)\b(?! (?:is|are) rare)/i
/**
 * Damage with a fight behind it, or more than slight: not a blemish. Each is said of the damage, not found anywhere in
 * the sentence: a "Siamese fighting fish", a "fighter", an "aggressive species" or a "heavily planted tank" is none.
 */
const FOUGHT = /\b(?:caused by (?:(?:an?other|an?|rival|dominant|conspecific) )?(?:males?|females?|fish|individuals?|conspecifics?|tank ?mates?|specimens?)|(?:in|during|after|from|by|due to|result of) (?:an? |the )?(?:[a-z-]+ ){0,2}(?:fights?|fighting(?! fish)|attacks?|aggression|bites?|biting|sparring)|fought|bitten|attacked)\b/i
const SEVERE = /\b(?:badly|severely|heavily|seriously)[ -](?:damaged|torn|split|injured)\b|\b(?:severe|serious|heavy|bad) (?:[a-z-]+ ){0,2}(?:damage|injur(?:y|ies))\b/i
const PLACE = /\b(?:habitats?|localit(?:y|ies)|rivers?|streams?|creeks?|lakes?|swamps?|forests?|reefs?|sites?)\b/i
const DENIED = /\b(?:no|not|without|never|none|free (?:of|from)|lack(?:s|ing)?|absence of)\b/i
/** What a sentence says before a word: the caption up to it, from the last full stop or semicolon. */
const before = (text: string, at: number) => text.slice(0, at).split(/[.;]/).pop()!
export function captionFlaw(caption: string | undefined, breed = false): { kind: 'unwell' | 'blemish'; word: string } | undefined {
  if (!caption || VI_LETTER.test(caption)) return undefined
  const unwell = [...caption.matchAll(UNWELL)].find(m => !(breed && BREED_SHAPE.test(m[0])) && !DENIED.test(before(caption, m.index)))
  if (unwell) return { kind: 'unwell', word: unwell[0].toLowerCase() }
  let blemish: { kind: 'blemish'; word: string } | undefined
  for (const sentence of caption.split(/[.;]+/)) {
    const damage = DAMAGE.exec(sentence)
    // A place named before the damage is what was damaged, not a fish.
    if (!damage || DENIED.test(sentence.slice(0, damage.index)) || PLACE.test(sentence.slice(0, damage.index))) continue
    if (FOUGHT.test(sentence) || SEVERE.test(sentence)) return { kind: 'unwell', word: damage[0].toLowerCase() }
    blemish ??= { kind: 'blemish', word: damage[0].toLowerCase() }
  }
  return blemish
}
/**
 * The photos of a fish's or a breed's page that come off as unwell: every one, its gallery's too, but the first of the
 * page's own where no other photo of its own would be left (`gone`: the photos another rule takes off in the same run).
 * A page left with no photo of its own shows its gallery, so there the gallery's first is kept the same way where no
 * other would be left (last-photo.ts: a page's last photo doesn't come off on an automatic word alone).
 * A head a person picked is not taken off by a caption's words (the chief of staff, 2026-11-11): a pick is a person's
 * look at the photo, a caption word a guess. It stays, off every card, and is listed until a person says it goes.
 */
export function unwellOff(p: Pick<Page, 'kind' | 'captions' | 'album' | 'own' | 'gallery' | 'picked'>, gone: ReadonlySet<string> = new Set()): { off: { url: string; word: string }[]; kept?: { url: string; word: string }; picked?: { url: string; word: string } } {
  if (p.kind !== 'species' && p.kind !== 'breeds') return { off: [] }
  // Once a photo: one that is the page's own and in its gallery too (a head picked from the gallery keeps its copy
  // there) is one photo, kept or taken off as one.
  const seen = new Set<string>()
  const unwell = [...p.captions, ...(p.album ?? [])].flatMap(c => {
    const f = seen.has(c.url) ? undefined : captionFlaw(c.caption, p.kind === 'breeds')
    if (f?.kind !== 'unwell') return []
    seen.add(c.url)
    return [{ url: c.url, word: f.word }]
  })
  const bad = new Set(unwell.map(x => x.url))
  const own = (p.own ?? []).filter(u => !gone.has(u))
  const shown = own.length ? own : [...new Set(p.gallery ?? [])].filter(u => !gone.has(u))
  // A pick another rule takes off in this run shields nothing: the page's other photo is then the one to keep.
  const picked = unwell.find(x => x.url === p.picked && !gone.has(x.url))
  const kept = picked || shown.some(u => !bad.has(u)) ? undefined : unwell.find(x => x.url === shown.find(u => bad.has(u)))
  return { off: unwell.filter(x => x !== kept && x !== picked), ...(kept ? { kept } : {}), ...(picked ? { picked } : {}) }
}
/**
 * Water set out for mosquitoes to lay in, as fish food: mosquitoes or their larvae, a container and outdoors in two
 * sentences running (Thai, which ends no sentence with a mark: in one paragraph), or waiting for mosquitoes to come. Words
 * side by side, not what they say: a line on fish eating the larvae in an outdoor tub is found too.
 */
const MOSQUITO: Record<WrittenLang, { larvae: RegExp; container: RegExp; outside: RegExp; wait: RegExp }> = {
  vi: { larvae: /lo?ăng quăng|bọ gậy|muỗi/iu, container: /(?<!\p{L})(?:xô|chậu|thùng|thau|lu)(?!\p{L})/iu, outside: /ngoài (?:trời|sân|vườn)/iu, wait: /chờ (?:cho )?muỗi/iu },
  id: { larvae: /jentik|nyamuk/iu, container: /(?<!\p{L})(?:ember|baskom|bak|tong|wadah)(?!\p{L})/iu, outside: /(?:di|ke) luar|halaman/iu, wait: /(?:tunggu|menunggu)(?: sampai)? nyamuk/iu },
  ms: { larvae: /jentik|nyamuk/iu, container: /(?<!\p{L})(?:baldi|besen|tong|bekas)(?!\p{L})/iu, outside: /(?:di|ke) luar|halaman/iu, wait: /(?:tunggu|menunggu)(?: sehingga)? nyamuk/iu },
  th: { larvae: /ลูกน้ำ|ยุง/u, container: /ถัง|กะละมัง|อ่าง/u, outside: /กลางแจ้ง|นอกบ้าน|ข้างนอก/u, wait: /รอ(?:ให้)?ยุง/u },
}
export function mosquitoWater(text: string, lang: WrittenLang): string[] {
  const { larvae, container, outside, wait } = MOSQUITO[lang]
  return !larvae.test(text) ? [] : text.split('\n').flatMap(line => {
    const said = line.split(/(?<=[.!?])\s+/u)
    const i = said.findIndex((x, n) => { const two = `${said[n - 1] ?? ''} ${x}`; return wait.test(x) || [larvae, container, outside].every(r => r.test(two)) })
    return i < 0 ? [] : [said.slice(Math.max(0, i - 1), i + 1).join(' ')]
  })
}

/**
 * A water's salinity in percent, several times the sea's (about 3.5%): the source typed "%" where it means "‰", so what
 * lives in it would die ("độ mặn 34,0–35,0%"). Salinity, then a figure of 5% or more in the same sentence, unless it's a
 * share of seawater, a change (of the salinity or the water), or the sentence gives the sea's own percentage.
 */
const SALINITY_IN: Record<WrittenLang, RegExp> = {
  vi: /độ mặn|nước lợ(?=\s*\()/iu, id: /salinitas|air payau(?=\s*\()/iu, ms: /kemasinan|saliniti|air payau(?=\s*\()/iu, th: /ความเค็ม|น้ำกร่อย(?=\s*\()/u,
}
const SALT_CHANGE = /thay|đổi|giảm|hạ|tăng|ganti|turun|naik|tukar|kurang|เปลี่ยน|ลด|เพิ่ม/iu
export function salinityPercent(text: string, lang: WrittenLang): string[] {
  return text.split(/\n|(?<=[.!?])\s+/u).filter(x => {
    const at = x.search(SALINITY_IN[lang])
    if (at < 0 || /3[.,]5\s*%/.test(x)) return false
    const m = /^([^%]*?)(\d+(?:[.,]\d+)?)\s*%(?!\s*(?:độ mặn|của|nước|dari|daripada|air laut|ของ|น้ำ))/iu.exec(x.slice(at))
    const n = m ? Number(m[2]!.replace(',', '.')) : 0
    return !!m && n >= 5 && n < 100 && m[1]!.length <= 60 && !SALT_CHANGE.test(m[1]!)
  })
}

/** An ad video's title as a photo's caption ("video of: African Chop"): its poster, taken from an ad player in a source's article. */
export const isAdPoster = (caption: string) => /^video of:/i.test(caption.trim())

/** A caption saying the picture is a map ("Belontia signata map", "bản đồ phân bố"). */
const MAP = /(?<!\p{L})(map|range map|bản đồ|peta|แผนที่)(?!\p{L})/iu

const range = (v: number | { min: number; max: number }) => (typeof v === 'number' ? `${v}` : `${v.min}–${v.max}`)

type Figure = number | { min: number; max: number }
/**
 * The card figures to keep off the page, each with why: outside the bounds the engine keeps when it reads a page, upside
 * down, or a minimum tank shorter than twice the largest adult fish the card gives (the tank, not the fish: a size is
 * measured, a tank is advice, and too small a tank is the harmful one).
 */
export function cardSlips<V extends { field: DataCardField; value: Figure }>(card: V[]): { v: V; why: string }[] {
  const out = card.flatMap(v => {
    const [lo, hi] = BOUNDS[v.field]
    const x = v.value
    if (typeof x !== 'number' && x.min > x.max) return [{ v, why: 'upside down' }]
    const [a, b] = typeof x === 'number' ? [x, x] : [x.min, x.max]
    return a < lo || b > hi ? [{ v, why: `outside ${lo}–${hi}` }] : []
  })
  const sizes = card.filter(v => v.field === 'sizeCm' && typeof v.value === 'number' && !out.some(o => o.v === v)).map(v => v.value as number)
  const fish = sizes.length ? Math.max(...sizes) : 0
  for (const v of card) if (v.field === 'tankCm' && typeof v.value === 'number' && v.value < 2 * fish && !out.some(o => o.v === v)) out.push({ v, why: `shorter than twice the fish (${fish} cm)` })
  return out
}
/**
 * Seriously Fish heads its rating "Difficulty 7 of 8 measures": the 7 is how many measures it could rate, and the rating is
 * the word under it (process.ts sfDifficulty). The card reads the word, but a quick-facts line written from that heading can
 * keep the count, as "Độ khó: 7/8 (khó)" beside a card and summary of 6/8. How each language labels that line:
 */
const DIFFICULTY_LABEL: Record<WrittenLang | 'en', string> = { en: 'difficulty', vi: 'độ khó', id: '(?:tingkat )?kesulitan', ms: '(?:tahap )?(?:kesukaran|kesulitan)', th: '(?:ระดับ)?ความยาก(?:ในการเลี้ยง)?' }
/** Seriously Fish quick-facts text with the card's difficulty where its count of measures stood. The word and the reason around it stay. */
export const sfScoreFixed = (html: string, lang: WrittenLang | 'en', score: number) =>
  html.replace(new RegExp(`((?:${DIFFICULTY_LABEL[lang]})(?:</strong>)?\\s*:?\\s*(?:</strong>)?[^.<]{0,40}?)(?<![\\d.,])\\d(\\s*(?:of|/|dari|daripada|จาก)\\s*8)(?![\\d.,]*\\d)(?:\\s*(?:measures|tiêu chí|ด้าน))?`, 'giu'), (_, a: string, b: string) => `${a}${score}${b}`)
const firstFew = (xs: string[], n = 3) => [...xs.slice(0, n).map(s => `"${s}"`), ...(xs.length > n ? [`and ${xs.length - n} more`] : [])]

/** The kinds of page named for what they are about: a species, a plant, a breed (the sweep's name fix, alt-names.ts tidyName). */
export const NAMED_KINDS: readonly PageKind[] = ['species', 'plants', 'breeds']
/** The kinds of page whose stored text the sweep fixes (sweep.ts): an equipment page is written whole by its own step. */
export const SWEPT_KINDS: readonly PageKind[] = ['species', 'plants', 'guides', 'breeds', 'glossary', 'products']
/**
 * The rules whose defects a step fixes on every page each cycle, before the build, and the kinds of page it fixes them
 * on: the sweep (sweep.ts), and `pnpm engine metric` for units. The real-content test holds these at zero; a check here
 * must find only what its fix can change, or one page the fix can't mend stops every cycle. Another kind's are listed.
 */
export const RATCHETED: Readonly<Record<string, readonly PageKind[]>> = {
  furniture: SWEPT_KINDS, headings: SWEPT_KINDS, repeated: SWEPT_KINDS, labels: SWEPT_KINDS,
  // A guide's title is written; a breed's or product's is its name (a person may have fixed it: nameFixed), listed only.
  'title-count': ['guides'],
  name: NAMED_KINDS,
  wording: SWEPT_KINDS,
  caption: ['species', 'plants'], unwell: ['species', 'breeds'], card: ['species', 'breeds'], imperial: METRIC_KINDS as readonly PageKind[],
  'sf-count': ['species'], 'tank-line': ['species'], 'l-number': ['species'],
}
/** The findings the real-content test holds at zero. */
export const ratcheted = (findings: Finding[]) => findings.filter(f => RATCHETED[f.rule]?.includes(f.page.kind))

export const RULES: Rule[] = [
  {
    id: 'numbering', title: 'Numbered headings broken or miscounted',
    about: 'A heading with no number between two numbered ones that follow each other ("#3 …", "Xtreme Betta Pellets", "#4 …") becomes its item\'s bold lead line when the engine writes the page (listed until then); a number skipped or repeated is listed.',
    check: p => prose(p).flatMap(f => {
      const hs = headings(f.html).map(h => h.text.trim())
      const tidied = tidyHeadings(f.html)
      const kept = new Set(tidied === f.html ? hs : headings(tidied).map(h => h.text.trim()))
      return [...hs.filter(h => !kept.has(h)).map(h => `"${clip(h, 60)}" sits inside a numbered run`), ...numberSlips(hs).map(s => `numbers go ${s}`)]
    }),
  },
  {
    id: 'title-count', title: 'Title promises a count the text doesn\'t have',
    about: 'A title with a number ("10 loại cây…", "Top 5…") whose text doesn\'t say that number with the title\'s noun and has no run of numbered headings or labels, no list, table, chapters list or bold leads of that many, and not enough headings for that many items; or a smaller number than the text both says and has ("8 lý do" over ten). The sweep has the title rewritten (reviewer-gated), else drops the number from it; the address stays. A title a person fixed is left.',
    check: p => p.nameFixed ? [] : p.fields.filter(f => f.field === 'body').flatMap(f => countMismatch(p.title, f.html, p.chapters) ?? []),
  },
  {
    id: 'guide-title', title: 'Two guides with one title, or a title that is only a name',
    about: 'A guide whose title another guide in its language has, so a list of guides shows the same row twice, or whose title is only a name ("Dou Mok", four tanks by one aquascaper in a row: the owner, 2026-11-11). The sweep has the title written again (guide-titles.ts), the name kept as the credit.',
    check: (p, ctx) => {
      if (p.kind !== 'guides') return []
      const n = ctx.titles?.get(`${p.lang}\t${titleKey(p.title)}`) ?? 1
      return [...(n > 1 ? [`"${p.title}" is the title of ${n} guides`] : []), ...(onlyAName(p.title, p.lang) ? [`"${p.title}" is only a name`] : [])]
    },
  },
  {
    id: 'name', title: 'A name not as hobbyists write it',
    about: 'A species\', plant\'s or breed\'s Vietnamese name with a place in lower case ("Rêu java" beside "Dương xỉ Java"), or a plant\'s name with "Cây thủy sinh" before it, which a list of plants says already ("Cây thủy sinh Vallisneria (cỏ lươn)"). The sweep writes it as hobbyists do (alt-names.ts tidyName) and keeps the address; a name a person fixed is left.',
    check: p => {
      const tidy = p.lang === 'vi' && !p.nameFixed && NAMED_KINDS.includes(p.kind) ? tidyName(p.title, p.kind) : p.title
      return tidy === p.title ? [] : [`"${p.title}" → "${tidy}"`]
    },
  },
  {
    id: 'headings', title: 'Empty headings and blocks',
    about: 'A heading at the end of its text or over one that isn\'t its sub-section (an empty one, a group, or its peer: "Ngày 16…" over "Ngày 26…", "2. …" over "3. …"), an empty block: the sweep drops them. A heading straight over its sub-sections is a group, and stays: the site shows it a level above them.',
    check: p => [
      ...prose(p).flatMap(f => emptySections(f.html)).map(h => `nothing under "${clip(h, 60)}"`),
      ...prose(p).filter(f => dropEmptyBlocks(f.html) !== f.html).map(f => `an empty block in ${f.field}`),
    ],
  },
  {
    id: 'repeated-headings', title: 'A heading twice on a page',
    about: 'The same heading twice on one page. Listed: which of the two sections to keep is a person\'s call.',
    check: p => {
      const all = prose(p).flatMap(f => headings(f.html).map(h => h.text.trim().toLowerCase())).filter(Boolean)
      return [...new Set(all.filter((h, i) => all.indexOf(h) !== i))].map(h => `"${clip(h, 60)}" twice`)
    },
  },
  {
    id: 'furniture', title: 'The source site\'s comments or related posts',
    about: 'The source page\'s furniture, as a heading or a paragraph of its own ("4 bình luận về…", "7 ý kiến về…", "Để lại bình luận", "Leave a Reply", "Bài viết liên quan:"): other readers\' names and replies, a comment form, links to the source\'s other posts. The sweep cuts it, with the list of related posts or everything up to the next heading (more than half a text is listed under the next rule).',
    check: p => [...new Set(prose(p).flatMap(f => furniture(f.html)))].map(h => `"${clip(h, 70)}"`),
  },
  {
    id: 'furniture-long', title: 'Comments longer than the text',
    about: 'The source page\'s comments or related posts, more than half of a text: the sweep leaves such a text as it is. Cut by hand, or the text written again.',
    check: p => [...new Set(prose(p).flatMap(f => longFurniture(f.html)))].map(h => `"${clip(h, 70)}"`),
  },
  {
    id: 'labels', title: 'Numbered labels out of order',
    about: 'Labels such as "Sai lầm 1", "Mẹo 2", "Bước 3" whose numbers neither count up nor down ("Sai lầm 1, 9, 2, 3…"): the sweep numbers them again in the order they appear.',
    check: p => [...new Set(prose(p).flatMap(f => labelSlips(f.html)))],
  },
  {
    id: 'source-page', title: 'Text that reports what "the page" says',
    about: '"Trang lưu ý…", "Trang cũng nêu…" (and the Indonesian and Thai): the translator writing what the source page says instead of saying it. The reader\'s writer rewrites it on Vietnamese pages, kept only when its reviewer passes it; listed otherwise.',
    check: p => sourcePagePhrases(p).map(x => `"${clip(x.quote, 80)}"`),
  },
  {
    id: 'names-source', title: 'Text naming a video, a channel or a reviewer',
    about: 'A page written from videos (a video guide, a product\'s reviews) whose text names one of its channels or talks about the video or who made it ("trong video", "người review", "theo tác giả"): the page\'s source list carries that. Listed; a product\'s review summary never publishes with one (product-reviews.ts).',
    check: p => (!p.credited ? [] : [...new Set([...prose(p).map(f => lines(f.html)), ...p.lines.map(l => l.text)].flatMap(t => namesSource(t, p.credited!)))].map(s => `"${s}"`)),
  },
  {
    id: 'control-claim', title: 'A product AquaTome doesn\'t control, said to be controlled',
    about: 'A product page saying AquaTome controls it, when the code doesn\'t (@aq/schema controlOf: the Chihiros lines the light tool drives, the plug makers the app switches). The page\'s control block comes from the code; running text doesn\'t get to promise it.',
    check: p => (p.kind !== 'products' || p.control !== false ? [] : [...prose(p).map(f => lines(f.html)), ...p.lines.map(l => l.text)].filter(claimsControl).map(t => `"${clip(t, 80)}"`)),
  },
  {
    id: 'markup', title: 'Markdown, HTML or entities left in the text',
    about: '**bold**, "## heading", [link](…), `code` or a tag written out as text; "&amp;" in a title, summary or FAQ, or an entity escaped twice in the text (both fixed when the engine writes the page, listed until then).',
    check: p => [
      ...[...prose(p).map(f => lines(f.html)), ...p.lines.map(l => l.text), p.title].flatMap(leftoverMarkup).map(m => `"${clip(m, 60)}"`),
      ...[...new Set([p.title, ...p.lines.map(l => l.text)].flatMap(plainEntities))].map(e => `"${e}" in plain text`),
      ...prose(p).filter(f => unescapeTwice(f.html) !== f.html).map(f => `an entity escaped twice in ${f.field}`),
    ],
  },
  {
    id: 'repeated', title: 'A paragraph repeated on the page',
    about: 'The same paragraph (60 characters or more) twice on one page: in two of its texts, as a run of copies, or 120 characters or more (a short line a list repeats under each item is the text\'s own). The sweep drops the later copy.',
    check: p => {
      const fields = prose(p)
      const copies = [...laterCopies(fields)].flatMap(([fi, is]) => parse(fields[fi]!.html).querySelectorAll('p').filter((_, i) => is.has(i)).map(x => x.text.replace(/\s+/g, ' ').trim()))
      return [...new Set(copies)].map(s => `"${clip(s, 70)}"`)
    },
  },
  {
    id: 'wording', title: 'Words Vietnamese readers write another way',
    about: '"Phi châu" for "châu Phi" ("cá rô phi châu Phi", African tilapia, stays), "setup bể" for "set bể", "và/hoặc" for "hoặc", "trùn chỉ đỏ" or "trùng chỉ đỏ" for "trùng huyết", "nửa tá" for "6 con", "thủng lỗ đầu" or "lủng lỗ đầu" for "lủng đầu". The sweep writes each the readers\' way (sanitize.ts viWording) in a page\'s name, other names, text, summary and FAQ, in the fish summaries, and in a page\'s shop searches (real-content.test.ts holds those).',
    check: p => [...new Set([p.title, ...p.fields.map(f => f.html), ...p.lines.filter(l => /^(summary|faq)\./.test(l.field)).map(l => l.text)].flatMap(wordingSlips))],
  },
  {
    id: 'glued', title: 'Two Vietnamese words written as one',
    about: 'A word on a Vietnamese page that reads as two syllables ("que thử đa chỉtiêu", "Sống bầy đàn: cóMức độ hoạt động"): two words a translation ran together, or a list whose items lost what separated them. Listed: a person adds the word to the sweep\'s wording fixes (sanitize.ts WORDING), or has the text written again. Loanwords written as one word ("nitơ") are left.',
    check: p => (p.lang !== 'vi' ? [] : [...new Set([p.title, ...prose(p).map(f => f.html.replace(/<[^>]+>/g, ' ')), ...p.lines.map(l => l.text)].flatMap(gluedSyllables))].map(w => `"${w}"`)),
  },
  {
    id: 'swapped-name', title: 'A fish called by the name it no longer has',
    about: 'A sentence that gives a fish\'s old name beside its genus or its English name ("cá bút chì (Nannostomus)"). Since 2026-11-07 "cá bút chì" is the Siamese algae eater and the pencilfish "cá chì", the flat hillstream loaches "cá tỳ bà bướm", and Jordanella floridae has no "cá cờ" in its name. Since 2026-11-13 the blue-eyes (Pseudomugil) are "cá mắt xanh", never the rainbowfish\'s "cầu vồng". Only where the old name stands as that fish\'s name: the nearest fish to it, with no clause\'s end between, and right beside it when the sentence also names a fish the old name is now ("cá bút chì (Crossocheilus)"); not said not to be it or likened to it ("không phải cá cầu vồng", "như cá cầu vồng"). A sentence that also has the new name may be right and isn\'t listed. The sweep writes the name when the sentence says which fish it is (renameSwapped); what it leaves is listed, and the real-content test holds it at zero: the page is written again with the name in process.md\'s list.',
    check: p => (p.lang !== 'vi' ? [] : [...new Set([p.title, ...prose(p).map(f => f.html), ...p.lines.map(l => l.text)].flatMap(swappedNames))]),
  },
  {
    id: 'fish-words', title: 'A fish called "thài lài"',
    about: 'No Vietnamese keeper calls a fish "thài lài" (the owner, 2026-11-11: "Cá thài lài doesn\'t exist in Vietnamese"; the plant, the dayflower, keeps it). The sweep writes the fish the word named by their names, and a gourami otherwise "cá sặc" (sanitize.ts WORDING); what it leaves ("họ thài lài", "nuôi thài lài") is listed, and the real-content test holds every page and caption at zero: the page is written again. Plant pages aren\'t read.',
    check: p => (p.lang !== 'vi' || p.kind === 'plants' ? [] : [...new Set([p.title, ...prose(p).map(f => lines(f.html)), ...p.lines.map(l => l.text), ...p.captions.map(c => c.caption)].flatMap(fishThaiLai))]),
  },
  {
    id: 'l-number', title: 'A pleco without its L number in its name',
    about: 'A Loricariidae fish with an L or LDA number on record whose name in a language gives none of them (the owner, 2026-11-11: "Pleco must always include L number on name"). The sweep puts the first on record after the name, written "L46" (l-numbers.ts withLNumber), on every language\'s page, so the cards, lists, search and the app read it too. A fish with no number on record is left as it is.',
    check: p => (p.kind !== 'species' || showsLNumber(p.title, p.family, p.lNumber) ? [] : [`"${p.title}" → "${withLNumber(p.title, p.family, p.lNumber)}"`]),
  },
  {
    id: 'mosquito-water', title: 'Water that may be set out for mosquitoes to breed in',
    about: 'Mosquitoes or their larvae, a container and outdoors said together: a page never tells a reader to set out water for mosquitoes to lay in, as live food (they carry dengue where our readers live; the chief of staff, 2026-11-20). Four guides did until 2026-12-18. Listed, for a person to read: a line on fish that eat the larvae in an outdoor tub is found too, and is fine.',
    check: p => [...prose(p).map(f => lines(f.html)), ...p.lines.map(l => l.text)].flatMap(t => mosquitoWater(t, p.lang)).map(s => `"${clip(s, 120)}"`),
  },
  {
    id: 'salinity-percent', title: 'A salinity in percent that can only be per mille',
    about: 'A water\'s salinity given as 5% or more, when the sea is about 3.5%: the source typed "%" for "‰", and a reader who mixes it kills what lives in it. Three open pages and two held ones said so on 2026-12-18. Listed, for a person to read against the source: the figure comes out or takes the source\'s own right unit.',
    check: p => [...prose(p).map(f => lines(f.html)), ...p.lines.map(l => l.text)].flatMap(t => salinityPercent(t, p.lang)).map(s => `"${clip(s, 120)}"`),
  },
  {
    id: 'phrasing', title: 'Words hobbyists rarely write',
    about: 'Words and turns the engine writes far more often than the language\'s hobbyists do, each with what they write instead (packages/engine/src/phrases.ts; docs/review/phrases.md has the counts). The writers\' prompts carry the list, and the style rewrite takes the pages that have them up a batch a cycle. Counted, never held: only a model can mend one in its sentence.',
    tally: true,
    check: p => (!PHRASES[p.lang]?.length ? [] : phraseSlips([p.title, ...prose(p).map(f => lines(f.html)), ...p.lines.filter(l => /^(summary|faq)\./.test(l.field)).map(l => l.text)].join('\n'), p.lang)),
  },
  {
    id: 'english', title: 'Sentences left in English',
    about: 'A sentence with no word of the page\'s language and English\'s small words (the, and, of…), outside reference lists, citations and quotes.',
    check: p => [...new Set([...prose(p).map(f => f.html), ...p.lines.map(l => `<p>${l.text}</p>`)].flatMap(h => englishSentences(h, p.lang)))].map(s => `"${s}"`),
  },
  {
    id: 'vietnamese', title: 'Vietnamese left on Indonesian and Thai pages',
    about: 'Letters only Vietnamese uses, outside the Vietnamese names the site marks as such.',
    check: p => (p.lang === 'vi' ? [] : [...new Set([p.title, ...prose(p).map(f => f.html), ...p.lines.map(l => l.text), ...p.captions.map(c => c.caption)].flatMap(s => vietnameseLeft(s) ?? []))].map(s => `"${s}"`)),
  },
  {
    // One detector with the metric test's (@aq/schema imperialLeft): a figure in °F, inches, feet, gallons or pounds.
    // A unit named with no figure ("tính bằng gallon Mỹ", "Aturan satu galon per inci") is no figure to convert.
    id: 'imperial', title: 'Imperial figures',
    about: 'A figure in °F, inches, feet, gallons or pounds (`pnpm engine metric` converts fish, plant, breed and guide pages before each build). Imperial figures beside a metric one are counted at the top.',
    check: p => {
      const left = [...new Set([...prose(p).map(f => lines(f.html)), ...p.lines.map(l => l.text)].flatMap(imperialLeft))]
      return left.length ? [firstFew(left).join('; ')] : []
    },
  },
  {
    id: 'unwell', title: 'A photo of a fish its source calls unwell, on a page with another photo',
    about: 'A fish or breed photo whose own English caption says the fish is dead, thin, wounded, sick or deformed, or damaged in a fight, on a page that has another photo of its own. The sweep takes it off and it is never picked again. Where it is the page\'s only photo it stays, off every card, and is not counted here. A split or slightly damaged fin said in passing is no failure: that photo stays, as not typical.',
    check: p => (p.lang !== 'vi' ? [] : unwellOff(p).off.map(x => `${x.word}: "${clip([...p.captions, ...(p.album ?? [])].find(c => c.url === x.url)!.caption, 80)}"`)),
  },
  {
    // The photos are the same in every language: checked on the Vietnamese page.
    id: 'caption', title: "A photo caption naming another fish, a map, a paper's plate or an ad video's poster",
    about: 'A species or plant photo whose caption names another species the site has a page for, and not the page\'s, with nothing saying the fish is still the page\'s; or says it is a map, or is an ad video\'s title ("video of: …"); or a Wikimedia Commons photo whose file name or description says it is a paper\'s plate, a microscope picture, a drawing, a map or a dish. The sweep takes the photo off the page; a map, a plate or an ad\'s poster leaves every page (engine-state/_photo-rejected.json), a photo of another fish only this one, so it may still join that fish\'s page. Checked on the Vietnamese page; the photos are the same in every language.',
    check: (p, ctx) => (!p.sci || p.lang !== 'vi' ? [] : [...new Set(p.captions.flatMap(c => {
      const other = wrongFish(c.caption, p.sci!, p.latinNames, ctx)
      // Found by the reader's eye (2026-11-01): "Pterophyllum scalare map" shown as a photo of the fish.
      return [...(other ? [`${other}: "${clip(c.caption, 80)}"`] : []), ...(isMap(c.caption) ? [`a map, not the fish: "${clip(c.caption, 80)}"`] : []),
        ...(isAdPoster(c.caption) ? [`an ad video's poster, not the fish: "${clip(c.caption, 80)}"`] : []),
        ...(notAlive(c) ? [`${notAlive(c)}, not the fish: "${clip(c.caption, 80)}"`] : [])]
    }))]),
  },
  {
    id: 'caption-unsure', title: 'A photo caption that may name another fish',
    about: 'A caption naming a Latin name in a genus the site has, that no page has, or another page\'s species with words saying the fish may still be the page\'s ("in a batch of", "here with"). Listed, not removed: `pnpm engine check-photos --only <id>` looks again. Checked on the Vietnamese page.',
    check: (p, ctx) => (!p.sci || p.lang !== 'vi' ? [] : [...new Set(p.captions.flatMap(c => {
      const other = otherFish(c.caption, p.sci!, p.latinNames, ctx)
      return other && !wrongFish(c.caption, p.sci!, p.latinNames, ctx) ? [`${other}: "${clip(c.caption, 80)}"`] : []
    }))]),
  },
  {
    // The card is the same in every language: checked on the Vietnamese page.
    id: 'card', title: 'Data card values outside sane bounds',
    about: 'A figure outside the bounds the engine keeps when it reads a page (temperature 4–40 °C, pH 2–10.5, GH 0–50, size 0.3–300 cm, tank 10–1000 cm, difficulty 1–8, lifespan 0.2–150 years), a range upside down, or a minimum tank shorter than twice the adult fish. The sweep hides the figure from the card (kept in the page\'s file, marked `hidden` with why). Checked on the Vietnamese page; the card is the same in every language.',
    check: p => {
      if (p.lang !== 'vi') return []
      const slips = cardSlips(p.card)
      const out = slips.filter(s => !s.why.startsWith('shorter')).map(({ v, why }) => `${v.field} ${range(v.value)} (${v.source}): ${why}`)
      const tanks = slips.filter(s => s.why.startsWith('shorter')).map(s => s.v.value as number)
      const sizes = p.card.filter(c => c.field === 'sizeCm' && typeof c.value === 'number').map(c => c.value as number)
      if (tanks.length) out.push(`minimum tank ${Math.min(...tanks)} cm for a fish of ${Math.max(...sizes)} cm (less than twice its length)`)
      return out
    },
  },
  {
    id: 'sf-count', title: 'A count of measures written as a difficulty',
    about: 'A Seriously Fish quick-facts line giving a difficulty other than the card\'s ("Độ khó: 7/8" over a card of 6/8): the 7 counts the measures Seriously Fish could rate. The sweep writes the card\'s figure there, in English and every language.',
    check: p => {
      const score = p.card.find(c => c.field === 'difficulty' && c.source === 'seriouslyfish')?.value
      const f = p.fields.find(x => x.field === 'sections.quickFacts:seriouslyfish')
      return typeof score === 'number' && f && sfScoreFixed(f.html, p.lang, score) !== f.html ? [`the line's count against the card's ${score}/8`] : []
    },
  },
  {
    id: 'tank-line', title: 'A tank under twice the adult fish given as what it needs',
    about: 'A fish page\'s line saying the fish needs a tank at least so long ("khó, vì cần bể dài ít nhất 2 m", a line Seriously Fish gives a 1.2 m fish and a 3 m one alike) when that is under twice the adult length its card shows; up to 5% short is let stand. The sweep cuts the line, in English and every language, and leaves the rating before it.',
    check: p => {
      const adult = p.kind === 'species' ? adultCm(p.card) : undefined
      return adult === undefined ? [] : p.fields.filter(f => cutTankLine(f.html, p.lang, adult) !== f.html).map(f => `${f.field.replace('sections.', '')}: for a fish of ${adult} cm`)
    },
  },
  {
    id: 'tank-size', title: 'A source\'s own tank size, under twice the adult fish, given as what it needs',
    about: 'A fish page\'s sentence giving a tank by its sides ("Bể tối thiểu 180 × 60 × 60 cm") as a need, when the longest is more than 5% under twice the adult length its card shows; a line for young fish is left out. Listed, not mended: a person writes the sentence again as what one source gives, beside the adult\'s length, and fixes the part.',
    check: p => {
      const adult = p.kind === 'species' ? adultCm(p.card) : undefined
      return adult === undefined ? [] : p.fields.flatMap(f => shortTanks(f.html, p.lang, adult)).map(s => `for a fish of ${adult} cm: "${clip(s, 120)}"`)
    },
  },
  {
    id: 'water-off-card', title: 'A part whose water reads against the card',
    about: 'A fish page\'s part giving its source\'s temperature or pH where that reaches 2 °C or 0.5 pH past either end of the card\'s, or stands more than 1 °C or 0.3 pH clear of it: two waters on one page (the owner, 10 Nov). The page says so under the part ("Thông số ở đầu trang ghi khác đoạn này"), so nothing is held: the count is here to be watched, and one that jumps is an engine fault or another fish\'s page. The quick facts drop such a line by themselves.',
    check: p => p.kind !== 'species' ? [] : p.fields.flatMap(f => {
      const [key, source] = f.field.replace(/^sections\./, '').split(':')
      if (!source || key === 'quickFacts' || key === 'references' || p.offPage?.includes(f.field)) return []
      const card = Object.fromEntries((['tempC', 'ph'] as const).map(field => [field, p.card.filter(v => v.field === field)]))
      return figuresOffCard(card, source, f.html).filter(o => readsAgainst(o.field, o.own, o.card))
        .map(o => `${key}:${source}: ${o.field === 'ph' ? 'pH' : '°C'} ${range(o.own)}, the card ${range(o.card)}`)
    }),
  },
]

/** Loanwords Vietnamese writes as one word though they read as two syllables: not two words run together. */
const ONE_WORD = new Set(['nitơ', 'nơron'])
const TONE = /[\u0300\u0301\u0303\u0309\u0323]/gu
const SYLLABLE = /^(?:ngh|ng|nh|ch|gh|gi|kh|ph|qu|th|tr|[bcdđghklmnprstvx])?[aăâeêioôơuưy]{1,3}(ch|ng|nh|[cmnpt])?$/u
/** One Vietnamese syllable: an onset, one to three vowels, an ending, one tone at most; after -c, -ch, -p or -t, sắc or nặng. */
function syllable(s: string) {
  const d = s.toLowerCase().normalize('NFD')
  const tones = d.match(TONE) ?? []
  const m = d.replace(TONE, '').normalize('NFC').match(SYLLABLE)
  if (!m || tones.length > 1) return false
  return !['c', 'ch', 'p', 't'].includes(m[1] ?? '') || tones[0] === '\u0301' || tones[0] === '\u0323'
}
/** Marks only Vietnamese writes (đ, ă, ơ, ư, a hook or dot below, a tone on â ê ô, a tilde on i u y): the word is Vietnamese. */
const VI_MARKS = /đ|\u0306|\u031b|\u0309|\u0323|\u0302[\u0300\u0301\u0303]|[iuy]\u0303/u
/**
 * Vietnamese words that read as two syllables, so two words run together ("chỉtiêu", "cóMức"): a word with marks only
 * Vietnamese writes that isn't one syllable but splits into two. Other languages' words and loanwords (ONE_WORD) aside.
 */
export const gluedSyllables = (text: string) => [...new Set((text.normalize('NFC').match(/\p{L}+/gu) ?? []).filter(w => {
  if (ONE_WORD.has(w.toLowerCase()) || !VI_MARKS.test(w.toLowerCase().normalize('NFD')) || syllable(w)) return false
  for (let i = 1; i < w.length; i++) if (syllable(w.slice(0, i)) && syllable(w.slice(i))) return true
  return false
}))]

export { SWAPPED, type SwappedName } from './names'
const word = (w: string) => `(?<!\\p{L})${w}(?!\\p{L})`
const TAG = /<[^>]+>/g
// Not after a genus cut to its letter ("P. luminatus"); after a capital that ends a sentence ("vitamin A. Ngoài ra"), yes.
const SENTENCE_END = /(?<=[.!?])(?!(?<=(?:^|[\s(])[A-Z]\.)\s+[a-z])\s+|\n/
const SWAPS = SWAPPED.map(r => {
  const fish = `(?:${r.fish.join('|')})`
  // Tags may stand in the way: the sweep reads this in HTML, the rule in plain text.
  const inBrackets = r.brackets ? `(?=(?:[^.,;:()<]|<[^>]+>){0,24}\\((?:\\s|<[^>]+>)*${fish}\\b)` : ''
  // The new name's own words after the old name go with it: "cá bám đá bướm" is "cá tỳ bà bướm", not "… bướm bướm", and
  // "cầu vồng mắt xanh" is "mắt xanh".
  const tail = r.now.split(' ').filter((w, i) => i > 0 || w.toLowerCase() !== 'cá')
  const again = `(?:${tail.map((_, i) => `\\s+${word(tail.slice(i).join('\\s+'))}`).join('|')})?`
  return { ...r, old: new RegExp(word(r.was.replace(/ /g, '\\s+')) + again + inBrackets, 'giu'), named: new RegExp(fish, 'giu'), nowSaid: new RegExp(word(r.now.replace(/ /g, '\\s+')), 'iu'), stays: r.stillFor && new RegExp(r.stillFor.join('|'), 'giu') }
})
/** How far, in the words a reader sees, the old name may stand from the fish it names; and right beside it. */
const TIE = 40
const BESIDE = /^[\s()]*(?:(?:là|chi|loài|giống)[\s()]*)?$/iu
/**
 * Words that set two fish apart, or one beside another: "không phải", "khác", "như", "họ hàng", "cùng", "và", "với",
 * "hoặc", "hơn", "nhưng". Between a fish and the old name, the old name is another fish's.
 */
const APART = /(?<!\p{L})(?:không|chẳng|chả|khác|như|giống|họ\s+hàng|cùng|và|với|hoặc|hơn|lẫn|nhưng|trong\s+khi)(?!\p{L})/iu
/** "cá cầu vồng khác": other fish of the kind. */
const OTHERS_AFTER = /^\s*(?:khác|nói\s+chung)(?!\p{L})/iu
const seen = (s: string) => s.replace(/\s+/g, ' ').length
/**
 * Where a row's old name stands in a sentence as the name of the row's fish. It is tied to a mention of the fish when
 * they touch, or stand within TIE of the words a reader sees with no clause's end and nothing that sets two fish apart
 * between (APART); and to an old name already tied, the same way ("cá bút chì gậy hockey hay cá bút chì đuôi cúp"). In a
 * sentence that also names a fish the old name still belongs to, only right beside the row's fish ("cá cầu vồng chi
 * Pseudomugil"). Never "cá cầu vồng khác". A sentence that has the new name too may be right under the new names (the
 * Writing Lead, 2026-11-08), the new name read outside the old one: "cầu vồng mắt xanh" doesn't say "mắt xanh" apart
 * from it. Each place apart: "P. luminatus là cá cầu vồng mắt xanh; cá cầu vồng khác…" names one.
 */
const placesIn = (r: (typeof SWAPS)[number], sentence: string) => {
  const olds = [...sentence.matchAll(r.old)].filter(o => !OTHERS_AFTER.test(sentence.slice(o.index! + o[0].length)))
  if (!olds.length || r.nowSaid.test(sentence.replace(r.old, ' '))) return []
  const own = [...sentence.matchAll(r.named)]
  if (!own.length) return []
  const others = r.stays ? [...sentence.matchAll(r.stays)] : []
  /** The words between two mentions, '' when they touch; undefined across a clause's end. */
  const between = (o: RegExpMatchArray, m: RegExpMatchArray) => {
    const [a, b] = m.index! >= o.index! + o[0].length ? [o.index! + o[0].length, m.index!] : [m.index! + m[0].length, o.index!]
    if (b <= a) return ''
    const s = sentence.slice(a, b)
    return /[;:!?]/.test(s) ? undefined : s
  }
  const tied = (o: RegExpMatchArray, m: RegExpMatchArray) => {
    const s = between(o, m)
    return s !== undefined && (BESIDE.test(s) || (!others.length && seen(s) <= TIE && !APART.test(s)))
  }
  const found = new Set(olds.filter(o => own.some(m => tied(o, m))))
  if (others.length) return [...found]
  for (let more = true; more;) {
    const next = olds.filter(o => !found.has(o) && [...found].some(f => tied(o, f)))
    next.forEach(o => found.add(o))
    more = next.length > 0
  }
  return olds.filter(o => found.has(o))
}
const swapsIn = (sentence: string) => SWAPS.filter(r => placesIn(r, sentence).length)
// A fish page's old name (names.ts FISH_NAMES) is that fish's alone: written anywhere, it is the fish's name now, unless
// another scientific name stands in brackets beside it ("Cá madtom đốm (Noturus nocturnus)"). A row that keeps its name
// renames nothing.
// A longer name it begins ("cá cầu vồng đỏ cá hồi", Salmon red rainbowfish translated) is another name, left as written.
// An old name may hold brackets ("Cá cuvieri (Boulengerella cuvieri)"): its words are matched as written, a tag inside
// its brackets read as a space ("(<em>Gabon lyretail</em>)"). Its words never run across a block's edge (visibleText's
// line break): "Chọn mua cá</h3><p>Platy…" is no "cá platy".
const literal = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '[^\\S\\n]+')
  .replace(/\\\(/g, '\\([^\\S\\n]*').replace(/\\\)/g, '[^\\S\\n]*\\)')
const RENAMES = FISH_NAMES.flatMap(r => renamings(r).map(({ was, name, kindless }) => {
  const rests = (r.longer ?? []).filter(n => n.toLowerCase().startsWith(`${was.toLowerCase()} `)).map(n => literal(n.slice(was.length).trim()))
  return { ...r, was, name, kindless, old: new RegExp(word(literal(was)), 'giu'), longer: rests.length ? new RegExp(`^\\s+(?:${rests.join('|')})(?!\\p{L})`, 'iu') : undefined }
}))
/** An English name's last word, which no scientific name ends in: "Red rainbowfish", "Congo tetra". */
const ENGLISH = /(?:fish|tetra|barb|danio|rasbora|molly|platy|guppy|cory|corydoras|pleco|loach|gourami|cichlid|eyes?|killi|goby|shrimp|snail|crab|rainbow)$/
/**
 * The scientific names in a stretch of text: a capitalised word, or its first letter and a full stop ("G. incisus"), and a
 * lowercase one, not an English name.
 */
const binomials = (s: string) => [...s.matchAll(/(?<![\p{L}])(?:([A-Z][a-z]+)\s+|([A-Z]\.)\s*)([a-z]+)(?![\p{L}])/gu)].filter(m => !ENGLISH.test(m[3]!)).map(m => `${m[1] ?? m[2]} ${m[3]}`)
/** One species whichever ending its second word takes ("Glossolepis incisa" is G. incisus), its genus whole or as "G.". */
const stem = (w: string) => w.toLowerCase().replace(/(?:us|a|um)$/, '')
const sameSpecies = (a: string, sci: string) => {
  const [g = '', e = ''] = a.split(' '), [G = '', E = ''] = sci.split(' ')
  return (g === G || (g.endsWith('.') && G.startsWith(g.slice(0, -1)))) && stem(e) === stem(E)
}
/** Its second word under any genus: the fish moved ("Hoplisoma panda" for Corydoras panda) or its genus misspelt ("Xiphorphorus"). */
const itsEpithet = (a: string, sci: string) => stem(a.split(' ')[1] ?? '') === stem(sci.split(' ')[1] ?? '')
/** In brackets right after the old name, or right before it with a bracket or a dash between (-, – or —). */
const BRACKET_AFTER = /^\s*\(([^()]{0,80})\)/
const BINOMIAL_BEFORE = /((?:[A-Z][a-z]+\s+|[A-Z]\.\s*)[a-z]+)\s*[(),:—–-]\s*\(?\s*$/
/**
 * "cá" right before a name, a tag between read as spaces ("cá <strong>sặc lùn</strong>"): the whole name, which its own
 * pass renamed or left ("Trichopsis pumila (cá sặc lùn)").
 */
const KIND_BEFORE = /(?<!\p{L})cá[^\S\n]+$/iu
const renamesIn = (r: (typeof RENAMES)[number], text: string) => [...text.matchAll(r.old)].filter(m => {
  const end = m.index! + m[0].length
  if (r.longer?.test(text.slice(end))) return false
  if (r.kindless && KIND_BEFORE.test(text.slice(0, m.index!))) return false
  const named = [...binomials(BRACKET_AFTER.exec(text.slice(end, end + 90))?.[1] ?? ''), ...binomials(BINOMIAL_BEFORE.exec(text.slice(Math.max(0, m.index! - 60), m.index!))?.[1] ?? '')]
  return !named.length || named.some(n => itsEpithet(n, r.sci))
})
/**
 * A new name that holds the scientific name takes that name in brackets right after it along: "Hến Corbicula fluminea",
 * never "Hến Corbicula fluminea (Corbicula fluminea)". The bracket's length, or 0.
 */
const ownBracket = (r: (typeof RENAMES)[number], after: string) => {
  if (!r.name.toLowerCase().includes(r.sci.toLowerCase())) return 0
  // In the same block: "<h2>Trai nước ngọt Corbicula</h2><p>(Corbicula fluminea) là…" keeps the paragraph's.
  const b = /^[^\S\n]*\(([^()\n]{0,80})\)/.exec(after)
  const inside = b?.[1]?.replace(/\s+/g, ' ').trim() ?? ''
  const named = binomials(inside)
  return b && named.length === 1 && named[0] === inside && sameSpecies(inside, r.sci) ? b[0].length : 0
}
/** Each fish page's old name (FISH_NAMES) written as its name. */
const renameAll = (was: string) => RENAMES.reduce((s, r) => {
  const seen = visibleText(s)
  return splice(s, renamesIn(r, seen).map(m => ({ index: m.index!, length: m[0].length + ownBracket(r, seen.slice(m.index! + m[0].length)), to: asWritten(m[0], r.name) })))
}, was)
/** Text with each fish page's old name (FISH_NAMES) written as its name, as renameSwapped does first: a photo's caption. */
export const renameFishNames = (text: string) => {
  const was = text.normalize('NFC')
  const out = renameAll(was)
  return out === was ? text : out
}
const asWritten = (m: string, name: string) => (m[0] === m[0]!.toLowerCase() ? name[0]!.toLowerCase() : name[0]!.toUpperCase()) + name.slice(1)
/**
 * What a reader sees, at the same offsets: a tag between blocks (a paragraph's, a list item's, a heading's, a line break)
 * ends a sentence, one inside a sentence (<em>) is a space. The rule reads HTML this way too.
 */
const BLOCK = /<\/?(?:p|li|ul|ol|h[1-6]|td|th|tr|table|br|div|blockquote|section|figure|figcaption|dt|dd)\b[^>]*>/gi
export const visibleText = (html: string) => html.replace(BLOCK, t => `\n${' '.repeat(t.length - 1)}`).replace(TAG, t => ' '.repeat(t.length))
/** Each sentence that gives a fish a name it no longer has, with the name it has now. */
export const swappedNames = (text: string) => visibleText(text.normalize('NFC')).split(SENTENCE_END).flatMap(s => [
  ...RENAMES.filter(r => renamesIn(r, s).length).map(r => `should be "${r.name}": ${clip(s)}`),
  ...swapsIn(s).map(r => `should be "${r.now}": ${clip(s)}`)])

/** The tags of a stretch of HTML that don't open and close inside it, in order: kept when its words are rewritten. */
const OPENS = /^<([a-z][\w-]*)\b[^>]*>$/i
const CLOSES = /^<\/([a-z][\w-]*)\s*>$/i
const openTags = (span: string) => (span.match(TAG) ?? []).reduce<string[]>((out, t) => {
  const c = CLOSES.exec(t)?.[1]?.toLowerCase()
  const i = c ? out.findLastIndex(x => OPENS.exec(x)?.[1]?.toLowerCase() === c) : -1
  return i >= 0 ? out.filter((_, j) => j !== i) : [...out, t]
}, [])
/** `raw` with each stretch replaced, its words by `to`, its tags that don't close inside it kept after them. */
const splice = (raw: string, at: { index: number; length: number; to: string }[]) => [...at].sort((x, y) => y.index - x.index)
  .reduce((out, a) => out.slice(0, a.index) + a.to + openTags(out.slice(a.index, a.index + a.length)).join('') + out.slice(a.index + a.length), raw)

/**
 * Text (plain or HTML) with a fish page's old name written as its name, wherever it is, then a fish's old name written as
 * its name where it stands beside the fish (placesIn). The words are read as a reader sees them, across inline tags
 * ("Cá cầu vồng neon đỏ <em>mắt xanh</em>"), and the tags are kept. Left for the swapped-name rule to list: one old name
 * for two fish named, or a group. The page's old name first: the kind's word inside it would otherwise go alone ("Cá cầu
 * vồng neon đỏ mắt xanh (Pseudomugil luminatus)" isn't "Cá mắt xanh neon đỏ mắt xanh").
 */
export function renameSwapped(text: string) {
  const was = text.normalize('NFC')
  const renamed = renameAll(was)
  const seenText = visibleText(renamed)
  const at: { index: number; length: number; to: string }[] = []
  let from = 0
  for (const part of seenText.split(new RegExp(`(${SENTENCE_END.source})`))) {
    const swaps = swapsIn(part).filter(r => !r.group)
    for (const r of swaps) {
      if (swaps.some(o => o !== r && o.was === r.was)) continue
      for (const m of placesIn(r, part)) at.push({ index: from + m.index!, length: m[0].length, to: m[0][0] === m[0][0]!.toLowerCase() ? r.now : r.now[0]!.toUpperCase() + r.now.slice(1) })
    }
    from += part.length
  }
  // A tag the name ran across, left with nothing in it.
  const out = splice(renamed, at).replace(/<(em|strong|i|b|u|span)\b[^>]*>(\s*)<\/\1>/gi, '$2')
  return out === was ? text : out
}

/** The same, on every string in a value. */
export const renameSwappedIn = <V>(v: V): V => (typeof v === 'string' ? renameSwapped(v) as V
  : Array.isArray(v) ? v.map(renameSwappedIn) as V
    : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, renameSwappedIn(x)])) as V : v)

/**
 * A stored Vietnamese page with old names renamed in what its reader reads and the rule checks: its name (one a person
 * fixed stays), text, summary, FAQ, a video's chapters, and a product's reviews and tests. Its other names (searches find it by them) and the
 * sources' references stay. The same object when nothing changes.
 */
export function renameStored<T extends { name?: string; nameFixed?: boolean; sections?: Record<string, string> }>(t: T): T {
  const next = {
    ...t,
    ...(t.name !== undefined && !t.nameFixed ? { name: renameSwapped(t.name) } : {}),
    ...(t.sections ? { sections: Object.fromEntries(Object.entries(t.sections).map(([k, v]) => [k, k.startsWith('references') ? v : renameSwapped(v)])) } : {}),
    ...Object.fromEntries(['body', 'definition', 'summary', 'faq', 'chapters', 'reviews', 'tested'].flatMap(k => (k in t ? [[k, renameSwappedIn((t as Record<string, unknown>)[k])]] : []))),
  }
  return JSON.stringify(next) === JSON.stringify(t) ? t : next
}

/** The genera and species the site has pages for. */
export const ctxOf = (pages: Page[]): Ctx => ({
  genera: new Set(pages.flatMap(p => (p.sci ? [p.sci.split(' ')[0]!] : []))),
  species: new Set(pages.flatMap(p => (p.sci ? [p.sci.split(/\s+/).slice(0, 2).join(' ').toLowerCase()] : []))),
  titles: pages.filter(p => p.kind === 'guides').reduce((m, p) => m.set(`${p.lang}\t${titleKey(p.title)}`, (m.get(`${p.lang}\t${titleKey(p.title)}`) ?? 0) + 1), new Map<string, number>()),
})

/** Every rule on every page; a rule that throws on a page is reported as such and the others still run. */
export function checkPages(pages: Page[], rules: Rule[] = RULES): { findings: Finding[]; errors: string[] } {
  const ctx = ctxOf(pages)
  const findings: Finding[] = []
  const errors: string[] = []
  for (const page of pages) for (const rule of rules) {
    try { for (const detail of rule.check(page, ctx)) findings.push({ rule: rule.id, page, detail }) }
    catch (e) { errors.push(`${rule.id} on ${page.path}: ${(e as Error).message.slice(0, 200)}`) }
  }
  return { findings, errors }
}

const md = (s: string) => s.replace(/([[\]|*_`<>\\])/g, '\\$1')

/** A tallied rule's findings, one line each, per language: on how many pages, how many times, most pages first. */
function tallied(findings: Finding[]): string[] {
  const by = new Map<string, { pages: number; times: number }>()
  for (const f of findings) {
    const m = /^(.*?) ×(\d+)( → .*)$/.exec(f.detail)
    const key = `${f.page.lang} · ${m ? `${m[1]}${m[3]}` : f.detail}`
    const e = by.get(key) ?? { pages: 0, times: 0 }
    by.set(key, { pages: e.pages + 1, times: e.times + (m ? Number(m[2]) : 1) })
  }
  return [...by].sort((a, b) => b[1].pages - a[1].pages || a[0].localeCompare(b[0])).map(([k, n]) => `- ${md(k)}: ${n.pages} pages, ${n.times} times`)
}

/** docs/review/content-rules.md: one section per rule, each page once with what was found there, in a stable order. */
export function rulesReport(pages: Page[], r: { findings: Finding[]; errors: string[] }, rules: Rule[] = RULES): string {
  const per = (lang: Lang) => pages.filter(p => p.lang === lang).length
  const beside = new Map<string, number>()
  for (const p of pages) for (const f of prose(p)) for (const u of imperialUnits(lines(f.html)).beside) beside.set(u, (beside.get(u) ?? 0) + 1)
  const sections = rules.map(rule => {
    const byPage = new Map<string, { page: Page; details: string[] }>()
    for (const f of r.findings.filter(f => f.rule === rule.id)) {
      const e = byPage.get(f.page.path) ?? { page: f.page, details: [] }
      e.details.push(f.detail)
      byPage.set(f.page.path, e)
    }
    const rows = rule.tally ? tallied(r.findings.filter(f => f.rule === rule.id)) : [...byPage.values()].sort((a, b) => a.page.path.localeCompare(b.page.path))
      .map(({ page, details }) => `- [${page.lang} · ${md(page.title)}](${pageUrl(page)}) — ${details.map(md).join('; ')}`)
    return `## ${rule.title} (${byPage.size})\n\n${rule.about}\n\n${rows.join('\n') || '- none'}\n`
  })
  return `# Content rules

Generated by \`pnpm engine audit\` every engine cycle: rules every published page is checked against, in every language
the site serves (\`packages/engine/src/content-rules.ts\`, docs/governance.md). A rule never holds a page back. What
a rule can fix safely is fixed whenever the engine writes a page, and on every page each cycle before the build
(\`pnpm engine sweep\`; the real-content test holds those rules at zero); the rest is listed here, each page once per rule.

Pages checked: ${pages.length} (${LANGS.map(l => `${LANG_NAME[l]} ${per(l)}`).join(', ')}). Imperial units
beside a metric figure: ${[...beside].sort().map(([u, n]) => `${u} ${n}`).join(', ') || 'none'}.
${r.errors.length ? `\nRules that failed on a page (fix the rule):\n\n${r.errors.map(e => `- ${md(e)}`).join('\n')}\n` : ''}
${sections.join('\n')}`
}

type Stored = { name?: string; altNames?: string[]; linkNames?: string[]; sections?: Record<string, string>; body?: string; definition?: string; summary?: string[]; faq?: { q: string; a: string }[] }
/**
 * The fixes made on write (tidyHtml on its HTML, unescapePlain on its plain text) and, on both, the words Vietnamese
 * readers write another way (viWording), on one stored translation.
 */
export function fixTranslation(t: Stored): Stored {
  const plain = (s: string) => viWording(unescapePlain(s))
  const html = (s: string) => viWording(tidyHtml(s))
  return {
    ...t,
    ...(t.name !== undefined ? { name: plain(t.name) } : {}),
    ...(t.altNames ? { altNames: t.altNames.map(plain) } : {}),
    ...(t.linkNames ? { linkNames: t.linkNames.map(plain) } : {}),
    ...(t.sections ? { sections: Object.fromEntries(Object.entries(t.sections).map(([k, v]) => [k, html(v)])) } : {}),
    ...(t.body !== undefined ? { body: html(t.body) } : {}),
    ...(t.definition !== undefined ? { definition: html(t.definition) } : {}),
    ...(t.summary ? { summary: t.summary.map(plain) } : {}),
    ...(t.faq ? { faq: t.faq.map(f => ({ q: plain(f.q), a: plain(f.a) })) } : {}),
  }
}

/** The fixes made on write, applied to the translations already stored, in every language the engine writes. Returns the files changed. */
export async function fixStored(contentRoot: string): Promise<string[]> {
  const changed: string[] = []
  for (const kind of ['species', 'plants', 'guides', 'breeds', 'glossary', 'products']) {
    for (const id of (await readdir(join(contentRoot, kind)).catch(() => [] as string[])).sort()) {
      for (const lang of WRITTEN_LANGS) {
        const file = join(contentRoot, kind, id, `${lang}.json`)
        const raw = await readFile(file, 'utf8').catch(() => null)
        if (!raw) continue
        const before = JSON.parse(raw) as Stored
        const after = fixTranslation(before)
        if (JSON.stringify(after) !== JSON.stringify(before)) { await writeFile(file, `${JSON.stringify(after, null, 2)}\n`); changed.push(`${kind}/${id}/${lang}.json`) }
      }
    }
  }
  return changed
}
