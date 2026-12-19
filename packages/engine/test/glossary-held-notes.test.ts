import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { droppedInRewrite } from '../src/glossary-facts'

// The three entries held since 22 Nov 2026 (Tanin, Nước mềm, Nước đen) go live only once a revise makes the changes the
// Writing Lead ordered, and the drop check lets one take a saved sentence out only on the term's `free` list. Each
// sentence below is copied from its held draft. Held here: the notes order the new sentence word for word, free the old one,
// and the drop check passes that change, and only with the free line.
const ASKS = JSON.parse(readFileSync(new URL('../src/glossary-asks.json', import.meta.url), 'utf8')) as Record<string, { write?: string[]; free?: string[] }>
const KH = 'nước máy có KH dưới 3–4 dKH thì tanin có thể đẩy pH xuống nhanh hơn dự tính.'
const CARBON = 'than hoạt tính có thể làm nước trong lại trong vòng 24–48 giờ và thường hết tác dụng sau 3–4 tuần.'
const CRASH = 'Trong bể nước chua, nitrat và axit hữu cơ tích lại, nước không có đệm thì pH có thể tụt nhanh, thường xuống'
const HELD: { term: string; was: string; to: string; fact: string }[] = [
  { term: 'tanin', was: `Một trang ghi: ${KH}`, to: `Một nguồn ghi: ${KH}`, fact: 'In tap water under 3-4 dKH tannins can lower pH faster than expected' },
  { term: 'tanin', was: `Một nguồn ghi ${CARBON}`, to: `Nguồn nói về KH ở trên cũng ghi: ${CARBON}`, fact: 'Activated carbon can clear the water within 24-48 hours and is usually spent after 3-4 weeks' },
  { term: 'nuoc-mem', was: 'Tiệm thứ hai ghi: pha nước mưa vào nước cứng cũng làm nước mềm đi.', to: '', fact: 'Mixing rainwater into hard water softens it' },
  { term: 'nuoc-den', was: `${CRASH} khoảng 4,0 đến 6,0.`, to: `${CRASH} còn 4,0 đến 6,0.`, fact: 'With no buffer the pH can drop fast, often into the 4.0 to 6.0 range' },
  { term: 'nuoc-den', was: 'Một tiệm ghi Betta, cá tetra và cá rasbora hợp với nước ngả màu tanin.', to: 'Một tiệm ghi cá betta, cá tetra và cá rasbora hợp với nước ngả màu tanin.', fact: 'Bettas, tetras and rasboras respond well to tannin-stained water' },
]

test('the held entries\' ordered changes: each new sentence is in the notes word for word, its old one free, and the drop check passes it', () => {
  for (const { term, was, to, fact } of HELD) {
    const { write = [], free = [] } = ASKS[term]!
    expect(free, term).toContain(was)
    if (to) expect(write.some(l => l.includes(to)), `${term}: ${to}`).toBe(true)
    const entry = (t: string) => ({ definition: 'Một định nghĩa.', body: `<h3>Trong bể của bạn</h3><p>Nước cần sạch.</p>${t ? `<p>${t}</p>` : ''}` })
    expect(droppedInRewrite(entry(was), entry(to), { facts: [{ fact }] }, [], ['Cá betta'], free), `${term}: ${was}`).toEqual([])
  }
  // Tên đồng nghĩa's lakes ("hồ" and "Lake" say the same) are no held entry's, but its next revise needs its free phrase too.
  const lakes = (x: string) => ({ definition: 'Một định nghĩa.', body: `<p>Tên hay đổi ở cichlid ${x}, nhất là cichlid hồ Malawi.</p>` })
  const lake = (free: string[]) => droppedInRewrite(lakes('các hồ Rift Lake châu Phi'), lakes('các hồ Rift ở châu Phi'), { facts: [{ fact: 'Names change often in African Rift Lake cichlids, Malawi cichlids above all' }] }, [], [], free)
  expect(lake(ASKS['dong-danh']!.free!)).toEqual([])
  expect(lake([])).toHaveLength(1)
  // Without its free line the cut is refused.
  const rain = HELD[2]!
  const cut = (free: string[]) => droppedInRewrite({ definition: 'Một định nghĩa.', body: `<p>${rain.was}</p>` }, { definition: 'Một định nghĩa.', body: '' }, { facts: [{ fact: rain.fact }] }, [], [], free)
  expect(cut([])).toHaveLength(1)
})

test('no note still orders a sentence the Writing Lead replaced, or keeps one word for word that another note changes', () => {
  const says = (term: string, words: string) => ASKS[term]!.write!.filter(l => l.includes(words))
  expect(says('tanin', `Một nguồn ghi ${CARBON}`)).toEqual([])
  expect(says('nuoc-den', 'the sentence under it stays word for word')).toEqual([])
  expect(says('nuoc-den', 'thường xuống khoảng 4,0 đến 6,0" sentence among them')).toEqual([])
  // The rivers' sentence stays, with "sông" (the Writing Lead, 18 Dec 2026), and Bể biotope is a related term.
  expect(says('nuoc-den', 'the rivers\' sentence among them')).toHaveLength(1)
  expect(ASKS['nuoc-den']!.free!.some(x => x.includes('Orinoco'))).toBe(false)
  expect(says('nuoc-den', '"biotope" is in its related list')).toHaveLength(1)
})

test('every term with the group-name line also has the one for a group named only in English, right after it', () => {
  for (const [term, { write = [] }] of Object.entries(ASKS)) {
    const i = write.findIndex(l => l.startsWith('A group of fish is named by a name the site has a page for'))
    if (i >= 0) expect(write[i + 1], term).toMatch(/^A fish group a source names only by its English common name/)
  }
})
