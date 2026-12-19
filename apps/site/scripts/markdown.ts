// Post-build: write index.md beside every page's index.html so the Worker can answer `Accept: text/markdown`.
// Front matter describes the source page; the body is <main> minus chrome.
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { HTMLElement as ParsedElement, parse } from 'node-html-parser'
import TurndownService from 'turndown'
import { APP_PAGES, appState } from '../worker/app-switch.ts'

// Readers' photos load live, [hidden] elements hold inactive client states, and disclosure/modal bars are UI chrome only.
const DROP = 'script, style, noscript, template, svg, form, button, nav, .comments, .kit, [data-shop-pick], .app-invite, [data-reader-photos], [hidden], details.full > summary, details.why > summary .q, section.refs > details > summary .n, dialog.k-view .kv-bar'
const escHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const cleanText = (el?: ParsedElement | null) => el?.text.replace(/\s+/g, ' ').trim() ?? ''
const inListItem = (node: Node) => {
  for (let p = node.parentNode; p; p = p.parentNode) if (p.nodeName === 'LI') return true
  return false
}
const td = new TurndownService({ headingStyle: 'atx', bulletListMarker: '-', codeBlockStyle: 'fenced' })
// Card links (an <a> wrapping a heading and labels) become one line: "[heading](href) · label · label" (prefixed "- " outside a list).
td.addRule('card', {
  filter: node => node.nodeName === 'A' && !!node.querySelector('h1, h2, h3, h4, h5, h6'),
  replacement: (_, node) => {
    const a = node as HTMLAnchorElement
    const words = (el: Element) => el.textContent!.replace(/\s+/g, ' ').trim()
    const h = a.querySelector('h1, h2, h3, h4, h5, h6')!
    // Every innermost element outside the heading is one label.
    const rest = Array.from(a.getElementsByTagName('*')).filter(el => !el.firstElementChild && !h.contains(el)).map(words).filter(Boolean)
    const line = `[${words(h)}](${a.getAttribute('href')})${rest.map(r => ` · ${r}`).join('')}`
    return inListItem(node) ? line : `\n- ${line}\n`
  },
})

function rewriteLink(a: ParsedElement, title: string, tail: string) {
  const href = a.getAttribute('href')
  if (!href || !title) return
  a.replaceWith(`<a href="${escHtml(href)}">${escHtml(title)}</a>${escHtml(tail)}`)
}

export function toMarkdown(html: string): string | null {
  const doc = parse(html)
  const main = doc.querySelector('main')
  if (!main) return null
  const meta = (sel: string) => doc.querySelector(sel)?.getAttribute('content')?.trim()
  const base = doc.querySelector('link[rel="canonical"]')?.getAttribute('href')
  // Video chapters are real timestamps and titles stored inside seek buttons: preserve them before DROP removes <button>.
  for (const btn of main.querySelectorAll('details.chapters li > button')) {
    const timeEl = btn.querySelector('.t')
    const time = cleanText(timeEl)
    timeEl?.remove()
    const text = [time, cleanText(btn)].filter(Boolean).join(' ')
    btn.replaceWith(text ? escHtml(text) : '')
  }
  // So is a page's big photo, whose plate is a button (PhotoGallery.astro).
  for (const plate of main.querySelectorAll('button.plate')) plate.replaceWith(plate.innerHTML)
  for (const el of main.querySelectorAll(DROP)) el.remove()
  // Folded "show all N sources" summaries carry no heading; keep summaries that hold a section's <h2>.
  for (const summary of main.querySelectorAll('section.refs details > summary')) {
    if (!summary.querySelector('h2')) summary.remove()
  }
  // Drop any <details> left with only its <summary> after DROP removed its form, buttons or .kit block.
  for (const details of main.querySelectorAll('details').reverse()) {
    const hasContent = details.childNodes.some(node => {
      if (node instanceof ParsedElement) {
        if (node.tagName === 'SUMMARY') return false
        return node.tagName === 'IMG' || Boolean(cleanText(node) || node.querySelector('img'))
      }
      return Boolean(node.text.trim())
    })
    if (!hasContent) details.remove()
  }
  // Absolute links and images: agents read the markdown away from the page, and HTML fragment IDs stay on the source page.
  if (base) for (const el of main.querySelectorAll('[href], [src]')) for (const a of ['href', 'src']) {
    const v = el.getAttribute(a)
    if (v && !/^(mailto:|data:)/.test(v)) el.setAttribute(a, new URL(v, base).href)
  }
  // The blurred ground under a thumbnail shown whole: the same photo again, hidden from readers (GalleryStrip.astro).
  for (const img of main.querySelectorAll('img[aria-hidden="true"]')) img.remove()
  // Decorative thumbnails inside text links add empty `![](...)` noise; image-only links (galleries) stay untouched.
  for (const img of main.querySelectorAll('a img[alt=""]')) {
    if (img.closest('a')?.text.trim()) img.remove()
  }
  // Separate conflict dots, trust legends and care-needs columns that rely on CSS layout rather than punctuation.
  for (const mark of main.querySelectorAll('.keyfacts .mark, .datacard .mark')) {
    const note = cleanText(mark)
    mark.replaceWith(note ? ` (${escHtml(note)})` : '')
  }
  for (const legend of main.querySelectorAll('details.trust summary .legend')) {
    const note = cleanText(legend)
    legend.replaceWith(note ? ` — ${escHtml(note)}` : '')
  }
  for (const li of main.querySelectorAll('.needs li[data-need]')) {
    const name = li.querySelector('.nm')?.innerHTML.trim()
    const level = li.querySelector('.lv')?.innerHTML.trim()
    const detail = li.querySelector('.fx')?.innerHTML.trim()
    if (name) li.innerHTML = `<strong>${name}:</strong> ${[level, detail].filter(Boolean).join(' — ')}`
  }
  // Companion avoid chips put the species name and warning inside one <a>: move the reason outside the link.
  for (const why of main.querySelectorAll('.mates li a .why[data-reason]')) {
    const a = why.closest('a')
    const reason = why.innerHTML.trim()
    why.remove()
    if (a && reason) a.replaceWith(`${a.outerHTML} — ${reason}`)
  }
  // Structured list-item cards whose title is <b>, <strong> or .name rather than a heading.
  for (const a of main.querySelectorAll('ol.steps > li > a')) {
    const heading = a.querySelector('b')
    heading?.querySelector('.go')?.remove()
    const desc = cleanText(a.querySelector('.t'))
    rewriteLink(a, cleanText(heading), desc ? ` — ${desc}` : '')
  }
  for (const a of main.querySelectorAll('ul.tools > li > a')) {
    const title = cleanText(a.querySelector('.tx > strong, .tx > b'))
    const desc = cleanText(a.querySelector('.tx > span'))
    rewriteLink(a, title, desc ? ` — ${desc}` : '')
  }
  for (const a of main.querySelectorAll('ul.equip > li > a')) {
    const title = cleanText(a.querySelector('b'))
    const desc = cleanText(a.querySelector('span'))
    rewriteLink(a, title, desc ? ` — ${desc}` : '')
  }
  for (const a of main.querySelectorAll('ul.groups > li > a')) {
    const title = cleanText(a.querySelector('b'))
    const count = cleanText(a.querySelector('.cnt'))
    rewriteLink(a, title, count ? ` · ${count}` : '')
  }
  for (const a of main.querySelectorAll('ol.parts > li > a')) {
    const title = cleanText(a.querySelector('.txt > strong'))
    const meta = [cleanText(a.querySelector('.dur')), cleanText(a.querySelector('.txt > small'))].filter(Boolean).join(' · ')
    const first = cleanText(a.querySelector('.txt > .first'))
    rewriteLink(a, title, `${meta ? ` · ${meta}` : ''}${first ? ` — ${first}` : ''}`)
  }
  for (const a of main.querySelectorAll('section.used ul.rows > li > a')) {
    const title = cleanText(a.querySelector('.words > .name'))
    const sub = cleanText(a.querySelector('.words > .sub'))
    rewriteLink(a, title, sub ? ` · ${sub}` : '')
  }
  for (const a of main.querySelectorAll('a.k-card')) {
    const name = cleanText(a.querySelector('.k-name'))
    const aka = cleanText(a.querySelector('.k-aka'))
    const line = cleanText(a.querySelector('.k-line'))
    rewriteLink(a, name, `${aka ? ` (${aka})` : ''}${line ? ` — ${line}` : ''}`)
  }
  // Product price list rows concatenate shop link, variant and price with CSS flex gaps.
  for (const li of main.querySelectorAll('.prices li')) {
    const parts = li.childNodes.map(n => n.toString().trim()).filter(Boolean)
    if (parts.length > 1) li.innerHTML = parts.join(' · ')
  }
  // Flex-gap link rows (.picks, .more, .creators) have adjacent <a> siblings with no text separator between them.
  for (const box of main.querySelectorAll('.picks, .more, .creators li')) {
    const kids = box.childNodes
    const sep: ParsedElement[] = []
    for (let i = 0; i < kids.length; i++) {
      const cur = kids[i]
      if (!(cur instanceof ParsedElement) || cur.tagName !== 'A') continue
      let j = i + 1
      while (j < kids.length && !(kids[j] instanceof ParsedElement) && !kids[j]!.text.trim()) j++
      const next = kids[j]
      if (next instanceof ParsedElement && next.tagName === 'A') sep.push(cur)
    }
    for (const a of sep) a.replaceWith(`${a.outerHTML} · `)
  }
  // Fact cards (dl > div > dt + dd) and multi-definition lists (dl > dt + dd+) read as "label: value" lines.
  for (const dl of main.querySelectorAll('dl').reverse()) {
    const items = dl.querySelectorAll('dt').map(dt => {
      const dds: string[] = []
      for (let s = dt.nextElementSibling; s && s.tagName === 'DD'; s = s.nextElementSibling) dds.push(s.innerHTML)
      const value = dds.length > 1 ? `<ul>${dds.map(d => `<li>${d}</li>`).join('')}</ul>` : (dds[0] ?? '')
      return `<li><strong>${dt.innerHTML}:</strong> ${value}</li>`
    })
    dl.replaceWith(`<ul>${items.join('')}</ul>`)
  }
  const descriptionEl = doc.querySelector('meta[name="description"]')
  const description = descriptionEl?.getAttribute('data-full-description')?.trim() || descriptionEl?.getAttribute('content')?.trim() || meta('meta[property="og:description"]')
  const front = Object.entries({
    title: meta('meta[name="title"]') ?? meta('meta[property="og:title"]') ?? doc.querySelector('title')?.text.trim(),
    description,
    image: meta('meta[property="og:image"]'),
    url: base,
    lang: doc.querySelector('html')?.getAttribute('lang'),
  }).filter(([, v]) => v).map(([k, v]) => `${k}: ${JSON.stringify(v)}`)
  const body = td.turndown(main.innerHTML).replace(/\n{3,}/g, '\n\n').trim()
  return `${front.length ? `---\n${front.join('\n')}\n---\n\n` : ''}${body}\n`
}

const pages = (dir: string): string[] =>
  readdirSync(dir).flatMap(f => { const p = join(dir, f); return statSync(p).isDirectory() ? pages(p) : f === 'index.html' ? [p] : [] })

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  let n = 0
  const dist = fileURLToPath(new URL('../dist', import.meta.url))
  // The app page has none until the store launch (worker/app-switch.ts): its page is the owner's only.
  const skip = appState(process.env.APP_INVITE_STATE) === 'on' ? [] : APP_PAGES.map(p => join(dist, p, 'index.html'))
  for (const f of pages(dist).filter(f => !skip.includes(f))) {
    const md = toMarkdown(readFileSync(f, 'utf8'))
    if (md) { writeFileSync(f.replace(/\.html$/, '.md'), md); n++ }
  }
  console.log(`markdown: ${n} pages`)
}
