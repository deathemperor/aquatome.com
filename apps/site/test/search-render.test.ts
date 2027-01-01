import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { excerptRuns, ownPath, picture } from '../src/scripts/search-render'

// 2 Jan (the chief of staff's (sj)(e), the read of the draft): the search index's fragments are read from the storage bucket
// once the deploy's own copies have gone, and the write route's bearer is the dashboard's token. A fragment's excerpt went to
// innerHTML and its url to a link: a stored fragment could run code on the site. Each field is now taken as data.
const O = 'https://aquatome.com'

test('a result links only to a page of this site', () => {
  expect(ownPath('/ca/betta/', O)).toBe('/ca/betta/')
  expect(ownPath('https://aquatome.com/th/fish/x/?a=1#b', O)).toBe('/th/fish/x/?a=1#b')
  for (const u of ['javascript:alert(1)', 'JAVASCRIPT:alert(1)', 'https://evil.test/', '//evil.test/x', 'data:text/html,<b>x</b>', 'http://aquatome.com/ca/',
    '/.\\/evil.test/', '/.//evil.test/', '/\\/evil.test/', '/./\\evil.test/'])
    expect(ownPath(u, O), u).toBeUndefined()
})

test('a result shows only an https picture', () => {
  expect(picture('https://media.aquatome.com/p/1.webp', O)).toBe('https://media.aquatome.com/p/1.webp')
  expect(picture('https://upload.wikimedia.org/a.jpg', O)).toBe('https://upload.wikimedia.org/a.jpg')
  expect(picture('/img/a.webp', O)).toBe('https://aquatome.com/img/a.webp')
  for (const u of ['javascript:alert(1)', 'data:image/svg+xml,<svg onload=alert(1)>', 'http://x.test/a.png']) expect(picture(u, O), u).toBeUndefined()
})

test("the excerpt is text with its marks: Pagefind's own escaped text reads as it did, and a tag in a tampered one stays text", () => {
  expect(excerptRuns('Cá <mark>betta</mark> &amp; cá &lt;7 cm&gt; &quot;nhỏ&quot; &#39;x&#39;')).toEqual([
    { text: 'Cá ', mark: false }, { text: 'betta', mark: true }, { text: ' & cá <7 cm> "nhỏ" \'x\'', mark: false }])
  expect(excerptRuns('a &constructor; &toString; b')).toEqual([{ text: 'a &constructor; &toString; b', mark: false }])
  const bad = excerptRuns('<img src=x onerror=alert(1)><mark onmouseover=alert(1)>x</mark><script>alert(1)</script>')
  expect(bad.every(r => !r.mark)).toBe(true)
  // All of it is text (the bare </mark> only ends a mark that never began): no element, no handler, no script.
  expect(bad.map(r => r.text).join('')).toBe('<img src=x onerror=alert(1)><mark onmouseover=alert(1)>x<script>alert(1)</script>')
})

test('the search page writes no HTML from the index: its results are built from text and elements alone', () => {
  const page = readFileSync(new URL('../src/pages/tim-kiem/index.astro', import.meta.url), 'utf8')
  expect(page).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML|document\.write|\.href = d\.url|\.src = meta\./)
  expect(page).toContain("from '../../scripts/search-render'")
})
