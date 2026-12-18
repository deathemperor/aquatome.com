import { expect, test } from 'vitest'
import { countContradictions, groupRepeats, quotedWhole, repeatedTurns, repeatReview } from '../scripts/chat-repeat-lib'

const inputHash = '0123456789abcdef'
const page = '/vi/cay/rong-duoi-chon/'
const noRoots = 'Rong đuôi chồn không có rễ thật.'
const hasRoots = 'Rong đuôi chồn lấy chất dinh dưỡng qua rễ.'
const noAnswer = 'Bạn đo lại nước và xem lá có rụng không.'
const row = (id: string, text?: string) => ({ id, post: id, form: 'post', inputHash, text })
const arm = (name: string, ...rows: unknown[]) => ({ name, turns: repeatedTurns.parse(rows) })
const claim = (value: string, quote: string) => ({ value, quote })

test('three answers must be complete and come from the same post, form and input', () => {
  const repeats = groupRepeats([
    arm('one', row('ok', noRoots), row('failed', noRoots), row('changed', noRoots), row('old', noRoots), row('form', noRoots)),
    arm('two', row('ok', hasRoots), { ...row('failed'), failed: 'out of time' }, row('changed', hasRoots), row('old', hasRoots), { ...row('form', hasRoots), form: 'tank' }),
    arm('three', { ...row('ok', noAnswer), named: [page] }, { ...row('changed', noAnswer), inputHash: 'fedcba9876543210' }, { ...row('old', noAnswer), inputHash: undefined }, row('form', noAnswer)),
  ])
  expect(repeats.complete).toEqual([{
    id: 'ok', post: 'ok', form: 'post', inputHash,
    answers: [{ text: noRoots, named: [] }, { text: hasRoots, named: [] }, { text: noAnswer, named: [page] }],
  }])
  expect(repeats.incomplete.map(c => [c.id, c.reason])).toEqual([
    ['changed', 'missing or different input fingerprints'],
    ['failed', 'missing or failed answer'],
    ['form', 'different post or question form'],
    ['old', 'missing or different input fingerprints'],
  ])
  expect(repeats.incomplete.find(c => c.id === 'failed')!.arms).toEqual(['two', 'three'])
})

test('the report counts a conflicting answer once per category and keeps omitted claims and unreviewed cases visible', () => {
  const repeats = groupRepeats([
    arm('one', row('roots', noRoots), row('unreviewed', noRoots), row('page-only', hasRoots)),
    arm('two', row('roots', hasRoots), row('unreviewed', noRoots), row('page-only', hasRoots)),
    arm('three', row('roots', noAnswer), row('unreviewed', noRoots), row('page-only', noAnswer)),
  ])
  const reference = { ...claim('no', noRoots), path: page }
  const roots = { fact: 'true roots', answers: [claim('no', noRoots), claim('yes', hasRoots), null], page: reference }
  const review = repeatReview.parse([
    { id: 'roots', facts: [roots, { ...roots, fact: 'second recorded claim' }] },
    { id: 'page-only', facts: [{ ...roots, answers: [claim('yes', hasRoots), claim('yes', hasRoots), null] }] },
  ])
  const report = countContradictions(repeats, review, { [page]: `Mô tả.\n${noRoots}\nCách trồng.` })
  expect(report).toMatchObject({
    arms: ['one', 'two', 'three'], completeCases: 3, reviewedCases: 2, reviewedAnswers: 6,
    unreviewed: ['unreviewed'], betweenAnswers: 2, againstPage: 3, either: 4,
  })
  expect(report.findings).toContainEqual({ id: 'roots', fact: 'true roots', between: [['one', 'two']], againstPage: ['two'], page })
  expect(report.findings).toContainEqual({ id: 'page-only', fact: 'true roots', between: [], againstPage: ['one', 'two'], page })
})

test('only a complete set and quotes from the actual records can support a review', () => {
  const a = arm('one', row('roots', noRoots))
  const b = arm('two', row('roots', hasRoots))
  const c = arm('three', row('roots', noAnswer))
  const repeats = groupRepeats([a, b, c])
  const facts = [{ fact: 'true roots', answers: [claim('no', noRoots), null, null], page: { ...claim('no', noRoots), path: page } }]
  const review = repeatReview.parse([{ id: 'roots', facts }])
  expect(() => groupRepeats([a, a, c])).toThrow('three distinct arms')
  expect(() => groupRepeats([arm('one', row('roots', noRoots), row('roots', noRoots)), b, c])).toThrow('Duplicate turn')
  expect(() => countContradictions(groupRepeats([a, b, arm('three')]), review, {})).toThrow('No complete set')
  expect(() => countContradictions(repeats, review, { [page]: 'Wrong snapshot.' })).toThrow("doesn't contain the quote")
  const mistaken = repeatReview.parse([{ id: 'roots', facts: [{ ...facts[0], answers: [claim('yes', hasRoots), null, null] }] }])
  expect(() => countContradictions(repeats, mistaken, { [page]: noRoots })).toThrow("Answer 1 doesn't contain the quote")
})

test('a quote is whole lines: a part that drops a negation, or a bare mark, backs no claim', () => {
  const listed = `Gợi ý:\n- ${noRoots}\n- Thay nước.`
  const repeats = groupRepeats([arm('one', row('roots', noRoots)), arm('two', row('roots', listed)), arm('three', row('roots', noAnswer))])
  const review = (quote: string) => repeatReview.parse([{ id: 'roots', facts: [{ fact: 'true roots', answers: [claim('yes', quote), claim('no', noRoots), null] }] }])
  // "có rễ thật." is in "Rong đuôi chồn không có rễ thật." but says the opposite.
  expect(() => countContradictions(repeats, review('có rễ thật.'), {})).toThrow('as whole lines')
  expect(() => repeatReview.parse([{ id: 'roots', facts: [{ fact: 'true roots', answers: [claim('yes', '.'), null, null] }] }])).toThrow()
  // A whole line, with or without its full stop, and one in a list, back a claim.
  expect(countContradictions(repeats, review('Rong đuôi chồn không có rễ thật'), {}).betweenAnswers).toBe(2)
  for (const [text, quote] of [
    ['Không làm: thay 100% nước.', 'thay 100% nước.'],
    ['Không nuôi C. demersum ở 32 °C.', 'demersum ở 32 °C.'],
    ['Không nuôi Hypancistrus sp. L333 dưới 26 °C.', 'L333 dưới 26 °C.'],
    ['Không nuôi Hypancistrus sp. L333 dưới 26 °C.', 'Không nuôi Hypancistrus sp.'],
    ['Nuôi Otocinclus sp. **không** hợp bể mới.', 'Nuôi Otocinclus sp.'],
  ] as const) expect(quotedWhole(text, quote), `${quote} in ${text}`).toBe(false)
  for (const [text, quote] of [
    ['**Câu một.** Câu hai.', '**Câu một.** Câu hai.'],
    ['**Không thay hết nước.**\nThêm đèn.', 'Không thay hết nước.'],
    ['Nhiệt độ 24–28 °C. pH giữ 6.5–7.5.', 'Nhiệt độ 24–28 °C. pH giữ 6.5–7.5'],
    ['## Nước\n1. Nhiệt độ 24 °C.\n2. [Rong đuôi chồn](/vi/cay/rong-duoi-chon/) ưa mát.', '[Rong đuôi chồn](/vi/cay/rong-duoi-chon/) ưa mát.'],
    ['- Thay 30% nước.\n- Đo nitrit.\n- Bớt cho ăn.', 'Thay 30% nước.\n- Đo nitrit.'],
  ] as const) expect(quotedWhole(text, quote), `${quote} in ${text}`).toBe(true)
})

test('values alike but for case, spacing, dashes and the degree sign are one value', () => {
  const warm = 'Nhiệt độ 24–28 °C là hợp.'
  const repeats = groupRepeats([arm('one', row('heat', warm)), arm('two', row('heat', warm)), arm('three', row('heat', warm))])
  const facts = [{ fact: 'temperature', answers: [claim('24-28 C', warm), claim('24–28 °C', warm), claim(' 24 – 28°c', warm)] }]
  expect(countContradictions(repeats, repeatReview.parse([{ id: 'heat', facts }]), {})).toMatchObject({ betweenAnswers: 0, either: 0 })
})

test('a case read with no claim to compare is listed apart, out of the denominator, and a claim no answer makes is refused', () => {
  const repeats = groupRepeats([
    arm('one', row('roots', noRoots), row('empty', noRoots)),
    arm('two', row('roots', hasRoots), row('empty', noRoots)),
    arm('three', row('roots', noAnswer), row('empty', noRoots)),
  ])
  const roots = { fact: 'true roots', answers: [claim('no', noRoots), claim('yes', hasRoots), null] }
  const report = countContradictions(repeats, repeatReview.parse([{ id: 'roots', facts: [roots] }, { id: 'empty', facts: [] }]), {})
  expect(report).toMatchObject({ reviewedCases: 1, reviewedAnswers: 3, noClaims: ['empty'], unreviewed: [], betweenAnswers: 2 })
  expect(report.omitted).toEqual([{ id: 'roots', fact: 'true roots', arms: ['three'] }])
  expect(() => repeatReview.parse([{ id: 'roots', facts: [{ fact: 'true roots', answers: [null, null, null] }] }])).toThrow('at least one answer')
})
