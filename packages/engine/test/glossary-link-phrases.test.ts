import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { linkTerms, toneKey } from '@aq/schema'
import { expect, test } from 'vitest'

// A term's saved link phrases agree with its notes: none its notes take off, and each its notes give is on it and on no
// other term (the chief of staff, 20 Nov 2026: "lớp nền" linked fish pages to Nền cát; it and "vật liệu nền" name any bed,
// so they are Nền bể's; "lớp nền cát" is sand's). A read of the names that put one back fails here.
const ROOT = fileURLToPath(new URL('../../..', import.meta.url))
const DIR = join(ROOT, 'content/glossary')
const ASKS = JSON.parse(readFileSync(join(ROOT, 'packages/engine/src/glossary-asks.json'), 'utf8')) as Record<string, { notNames?: string[]; linkNames?: string[] }>
type Names = { slug: string; name: string; altNames: string[]; linkNames?: string[] }
const terms = readdirSync(DIR).filter(id => existsSync(join(DIR, id, 'vi.json')))
const vi = (id: string) => JSON.parse(readFileSync(join(DIR, id, 'vi.json'), 'utf8')) as Names
const holds = (t: Names, n: string) => [t.name, ...t.altNames, ...(t.linkNames ?? [])].some(x => toneKey(x) === toneKey(n))

test('no term keeps an other name or link phrase its notes take off, and each link phrase its notes give is its own and no other term\'s', () => {
  const wrong: string[] = []
  for (const id of terms) {
    const t = vi(id), off = new Set((ASKS[id]?.notNames ?? []).map(toneKey))
    for (const n of [...t.altNames, ...(t.linkNames ?? [])]) if (off.has(toneKey(n))) wrong.push(`${id} keeps "${n}"`)
    for (const n of ASKS[id]?.linkNames ?? []) {
      if (!(t.linkNames ?? []).some(x => toneKey(x) === toneKey(n))) wrong.push(`${id} lacks "${n}"`)
      for (const o of terms) if (o !== id && holds(vi(o), n)) wrong.push(`${o} holds "${n}", ${id}'s`)
    }
  }
  expect(wrong).toEqual([])
})

// The site links each page's text by every term's names and link phrases, the longest first (mentions.ts, link-terms.ts).
test('a page links "lớp nền cát" to Nền cát and a bare "lớp nền" or "vật liệu nền" to Nền bể', () => {
  const targets = terms.map(id => { const t = vi(id); return { key: id, href: `/vi/thuat-ngu/${t.slug}/`, names: [t.name, ...t.altNames, ...(t.linkNames ?? [])] } })
  const to = (html: string) => linkTerms(html, targets, 'gl').keys
  expect(to('<p>lớp nền cát</p>')).toEqual(['nen-cat'])
  expect(to('<p>lớp nền</p>')).toEqual(['nen-be'])
  expect(to('<p>vật liệu nền</p>')).toEqual(['nen-be'])
})

// The chief of staff, 21 Nov 2026: "oxy" linked "oxy già" (hydrogen peroxide) to Oxy hòa tan on live guides, and "đốm trắng"
// linked a fish's white spots to Bệnh đốm trắng. Both are off; the terms' own names still link.
test('a page links neither "oxy già" nor a fish\'s white spots, and still links each term by its name', () => {
  const targets = terms.map(id => { const t = vi(id); return { key: id, href: `/vi/thuat-ngu/${t.slug}/`, names: [t.name, ...t.altNames, ...(t.linkNames ?? [])] } })
  const to = (html: string) => linkTerms(html, targets, 'gl').keys
  expect(to('<p>Rửa bể bằng oxy già (hydrogen peroxide).</p>')).toEqual([])
  expect(to('<p>Thân màu nâu, phủ đầy đốm trắng óng như ngọc trai.</p>')).toEqual([])
  expect(to('<p>Giữ oxy hòa tan ở mức cao.</p>')).toEqual(['oxy-hoa-tan'])
  expect(to('<p>Cá dễ bị bệnh đốm trắng khi nước lạnh đột ngột.</p>')).toEqual(['dom-trang'])
})

// The Writing Lead, 22 Nov 2026: "ký sinh" linked brood parasitism and a parasitic catfish to Ký sinh trùng, parasites of fish.
test('a page links neither brood parasitism nor a parasitic catfish to Ký sinh trùng, and still links it by its name', () => {
  const targets = terms.map(id => { const t = vi(id); return { key: id, href: `/vi/thuat-ngu/${t.slug}/`, names: [t.name, ...t.altNames, ...(t.linkNames ?? [])] } })
  const to = (html: string) => linkTerms(html, targets, 'gl').keys
  expect(to('<p>Loài này có tập tính ký sinh ấp trứng.</p>')).toEqual([])
  expect(to('<p>Đây là một loài cá da trơn ký sinh.</p>')).toEqual([])
  expect(to('<p>Cá mới bắt về hay mang ký sinh trùng.</p>')).toEqual(['ky-sinh-trung'])
})

// The Writing Lead, 22 Nov 2026: pages write "tubifex" for Trùng chỉ far more than its other name, "giun ống". A save adds no
// one-word name the writer offers (the read of #1971, 18 Dec 2026), so it is a link phrase, on the term and in its notes.
test('a page that writes "tubifex" links Trùng chỉ', () => {
  const targets = terms.map(id => { const t = vi(id); return { key: id, href: `/vi/thuat-ngu/${t.slug}/`, names: [t.name, ...t.altNames, ...(t.linkNames ?? [])] } })
  expect(linkTerms('<p>Cho ăn Tubifex đông lạnh.</p>', targets, 'gl').keys).toContain('trung-chi')
})
