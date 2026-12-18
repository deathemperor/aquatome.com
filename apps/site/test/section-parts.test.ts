import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { expect, test } from 'vitest'
import { checkPage, loadFacts } from '../scripts/page-check'
import { getContent } from '../src/lib/content'
import { farFromCard, sectionParts } from '../src/lib/section-parts'

test('a note only for a figure as far from the card as its dot asks', () => {
  const temp = { min: 24, max: 28 }
  expect(farFromCard([{ field: 'tempC', own: { min: 24, max: 30 }, card: { min: 22, max: 30 } }])).toEqual([]) // the betta's: it overlaps
  expect(farFromCard([{ field: 'tempC', own: { min: 18, max: 22 }, card: temp }])).toEqual([{ field: 'tempC', card: temp }])
  expect(farFromCard([{ field: 'sizeCm', own: 4, card: 3.5 }])).toEqual([]) // rounding
  expect(farFromCard([{ field: 'sizeCm', own: 20, card: 8 }])).toEqual([{ field: 'sizeCm', card: 8 }])
})

// The owner, 10 Nov: one page gave two waters. A part that sends a keeper well outside the card's range says so, though the
// two overlap; one that gives a narrower range inside it is advice, not a contradiction.
test('a note for water that reaches 2 °C or 0.5 pH outside the card, never for a narrower range inside it', () => {
  const temp = { min: 18, max: 24 }, ph = { min: 5, max: 7 }
  expect(farFromCard([{ field: 'tempC', own: { min: 18, max: 28 }, card: temp }])).toEqual([{ field: 'tempC', card: temp }]) // 4 °C warmer
  expect(farFromCard([{ field: 'tempC', own: { min: 16, max: 24 }, card: temp }])).toEqual([{ field: 'tempC', card: temp }]) // 2 °C colder
  expect(farFromCard([{ field: 'tempC', own: { min: 17, max: 25 }, card: temp }])).toEqual([]) // rounding
  expect(farFromCard([{ field: 'tempC', own: { min: 21, max: 22 }, card: { min: 10, max: 28 } }])).toEqual([])
  expect(farFromCard([{ field: 'tempC', own: 28, card: { min: 10, max: 28 } }])).toEqual([])
  expect(farFromCard([{ field: 'ph', own: { min: 6, max: 7.5 }, card: ph }])).toEqual([{ field: 'ph', card: ph }])
  expect(farFromCard([{ field: 'ph', own: { min: 4.6, max: 7.2 }, card: ph }])).toEqual([]) // half a pH is the least
  expect(farFromCard([{ field: 'ph', own: { min: 6, max: 6.5 }, card: ph }])).toEqual([])
  // Both sides of each limit, at both ends.
  const says = (field: 'tempC' | 'ph', min: number, max: number) => farFromCard([{ field, own: { min, max }, card: field === 'ph' ? ph : temp }]).length
  expect([says('tempC', 16, 22), says('tempC', 16.1, 22), says('tempC', 20, 26), says('tempC', 20, 25.9)]).toEqual([1, 0, 1, 0])
  expect([says('ph', 4.5, 6), says('ph', 4.6, 6), says('ph', 6, 7.5), says('ph', 6, 7.4)]).toEqual([1, 0, 1, 0])
  // A range measured in tenths: 6.8 is 0.5 past 6.3 as a reader counts, though the sum in floating point falls short.
  expect(farFromCard([{ field: 'ph', own: { min: 6, max: 6.8 }, card: { min: 5, max: 6.3 } }])).toHaveLength(1)
})

// The note as a page gets it, from the part's own words: Seriously Fish's figures are the card's, the second source's aren't.
test('a page\'s second water part gets the note from the figures its text states, and only from its source\'s own', async () => {
  const content = await getContent('vi')
  const fish = content.species.find(s => s.id === 'paracheirodon-innesi')!
  const card = {
    tempC: [{ source: 'seriouslyfish' as const, value: { min: 18, max: 24 } }, { source: 'glaser' as const, value: { min: 18, max: 28 } }],
    ph: [{ source: 'seriouslyfish' as const, value: { min: 5, max: 7 } }, { source: 'glaser' as const, value: { min: 8, max: 8 } }],
  }
  const sections = (['seriouslyfish', 'glaser'] as const).map(source => ({ ...fish.sections[0]!, key: 'waterConditions' as const, source, html: '' }))
  const off = (glaser: string) => {
    const t = { ...fish.t, sections: { 'waterConditions:seriouslyfish': '<p>Nhiệt độ: 18–24°C, pH 5,0–7,0.</p>', 'waterConditions:glaser': glaser } }
    return sectionParts('vi', content, { sections, t, card }).groups[0]!.blocks.map(b => b.off.map(o => o.field))
  }
  expect(off('<p>Cá này không cần sưởi, nuôi ở 18 đến 28°C và pH 8.</p>')).toEqual([[], ['tempC', 'ph']])
  expect(off('<p>pH quanh trung tính, độ cứng 8 dGH.</p>')).toEqual([[], []]) // the hardness is no pH
  expect(off('<p>Mùa đông nước xuống 10°C cá vẫn chịu được.</p>')).toEqual([[], []]) // told in passing: no figure the source gives as its own
})

test('a tank in litres is read as the ready-made tank that holds it, and the card\'s tank is given once', () => {
  expect(farFromCard([{ field: 'tankL', own: 8, card: 45 }])).toEqual([{ field: 'tankCm', card: 45 }]) // a 30 cm tank
  expect(farFromCard([{ field: 'tankL', own: 19, card: 45 }])).toEqual([]) // a 40 cm tank: near enough
  expect(farFromCard([{ field: 'tankL', own: 8, card: 45 }, { field: 'tankL', own: { min: 5, max: 10 }, card: 45 }])).toEqual([{ field: 'tankCm', card: 45 }])
})

test('the plant page and the app\'s copy both give the sections the plant\'s CO₂, so the row that reads against the card goes from both', () => {
  const page = readFileSync(new URL('../src/pages/cay/[slug].astro', import.meta.url), 'utf8')
  const app = readFileSync(new URL('../src/lib/app-page.ts', import.meta.url), 'utf8')
  expect(page).toContain('co2: p.co2')
  expect(app).toContain('co2: p.co2')
})

test('extra fish photos wait for the first care section on the web page', async () => {
  const content = await getContent('vi')
  const fish = content.species.find(s => s.id === 'paracheirodon-innesi')!
  const keys = ['quickFacts', 'beforeYouBuy', 'waterConditions', 'diet', 'habitat'] as const
  const sections = keys.map(key => ({ ...fish.sections[0]!, key }))
  const t = { ...fish.t, sections: Object.fromEntries(sections.map(s => [`${s.key}:${s.source}`, '<p>Fish care.</p>'])) }
  const figures = keys.slice(1).map((key, i) => ({ photo: { ...fish.photos[0]!, url: `https://example.com/${key}-${i}.webp` } }))
  const props = { sections, t, figures }
  const web = sectionParts('vi', content, props, { figuresAfterCare: true })
  expect([...web.figAfter.keys()]).toEqual([2, 3])
  expect([...web.figAfter.values()].flat()).toEqual(figures)
  expect([...sectionParts('vi', content, props).figAfter.keys()]).toEqual([0, 1, 2, 3])
})

test('the built-page check catches an inline photo before the first care section', async () => {
  const facts = await loadFacts(fileURLToPath(new URL('./fixture-content', import.meta.url)))
  const intro = '<section id="muc-quickFacts"></section><section id="muc-beforeYouBuy"></section>'
  const photo = '<figure class="inl"></figure>'
  const care = '<section id="muc-waterConditions"></section>'
  const problems = (body: string) => checkPage('/ca/ca-neon-xanh/', `<main><div class="body">${body}</div></main>`, facts)
  expect(problems(intro + photo + care)).toEqual([{ check: 'early-figure', detail: 'photo before #muc-waterConditions' }])
  expect(problems(intro + care + photo)).toEqual([])
  expect(problems(intro + photo)).toEqual([])
})
