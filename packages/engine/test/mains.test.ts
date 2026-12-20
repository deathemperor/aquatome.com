import { readFileSync } from 'node:fs'
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import type { Llm } from '../src/claude'
import { writeForReader } from '../src/for-reader'
import { MAINS, mainsSteps, withMains } from '../src/mains'
import { processPage } from '../src/process'
import { reviewRewrite, reviewTranslation } from '../src/quality'
import { checkGuide, localizeTopic, makeTopic } from '../src/topics'
import { rewriteVi, VI_WRITE } from '../src/vi-rewrite'
import { editDraft, fixDraft, reviewDraft, writeDraft, type Draft, type VideoMeta } from '../src/youtube'
import oldSteps from './mains-old-steps.json'

// Two guides taught a stranger to wire 220 V beside a tank (the chief of staff, 18 Dec 2026). Every writer of a guide is
// told not to, and every reviewer that holds a guide to its source is told the missing steps are right.
const draft: Draft = { relevant: true, kind: 'setup', viTitle: 'Châm nước tự động', summary: ['Phao bật bơm.'], body: `<p>${'Phao bật bơm khi nước tụt. '.repeat(12)}</p>`, faq: [], chapters: [] }
const guide = { name: 'Châm nước tự động', summary: ['Phao bật bơm.'], body: '<p>Phao bật bơm.</p>', faq: [] }
const video = { id: 'v', title: 'Auto top off', channel: 'x', channelUrl: '', durationSec: 60, description: '', chapters: [] } as unknown as VideoMeta
/** The first thing asked of the model, system and prompt: the stand-in then stops the step. */
const asked = async (run: (llm: Llm) => Promise<unknown>, nth = 1) => {
  const said: string[] = []
  const llm = (async (a: { system?: string; prompt: string; schema?: { properties?: Record<string, unknown> } }) => {
    said.push(`${a.system ?? ''}\n${a.prompt}`)
    if (said.length >= nth) throw new Error('stop')
    return { topic: 'x', facts: [{ section: 'steps', fact: 'A float switch turns the pump on.' }], products: [], problems: [], findings: [], ...guide }
  }) as unknown as Llm
  await run(llm).catch(e => { if ((e as Error).message !== 'stop') throw e })
  return said.at(-1)!
}

test('every writer of a guide is told never to say how to wire mains power', async () => {
  const root = await mkdtemp(join(tmpdir(), 'mains-'))
  for (const d of ['content/guides/aquatome-x', 'engine-state/topics']) await mkdir(join(root, d), { recursive: true })
  const facts = { found: true, facts: [0, 1, 2, 3].map(source => ({ section: 'steps', fact: `A float switch turns pump ${source} on.`, source })), sources: [0, 1, 2, 3].map(n => ({ url: `https://site-${n}.org/a`, title: 'a', kind: 'keeper' })) }
  await writeFile(join(root, 'content/guides/aquatome-x/vi.json'), JSON.stringify({ name: 'Châm nước tự động' }))
  await writeFile(join(root, 'content/guides/aquatome-x/entity.json'), JSON.stringify({ id: 'aquatome-x', kind: 'setup', refs: facts.sources }))
  await writeFile(join(root, 'engine-state/_sources.json'), '{}')
  await writeFile(join(root, 'engine-state/topics/aquatome-x.json'), JSON.stringify(facts))
  expect(await asked(llm => writeDraft(llm, video, 'cut the cord'))).toContain(MAINS.vi)
  expect(await asked(llm => fixDraft(llm, 'cut the cord', draft, ['x']))).toContain(MAINS.vi)
  expect(await asked(llm => writeForReader({ llm }, 'g', 'cut the cord'), 2)).toContain(MAINS.vi)
  expect(await asked(llm => processPage(llm, { source: 'aquariumcoop', url: 'https://example.org', title: 'x', outline: 'x', glossary: [] }))).toContain(MAINS.en)
  // It writes Vietnamese, so it has the Vietnamese form too (the chief of staff, 19 Dec), and so does the editor that rewrites a video guide's wording.
  expect(await asked(llm => processPage(llm, { source: 'aquariumcoop', url: 'https://example.org', title: 'x', outline: 'x', glossary: [] }))).toContain(MAINS.vi)
  expect(await asked(llm => editDraft(llm, draft))).toContain(MAINS.vi)
  expect(await asked(llm => localizeTopic(root, llm, 'aquatome-x', 'id'))).toContain(MAINS.en)
  // Every translated guide goes through this one after its translation, against the English that has the steps.
  expect(await asked(llm => rewriteVi(llm, [{ id: 'body', en: 'Cut the cord.', vi: 'Nhờ thợ điện.' }], VI_WRITE))).toContain(MAINS.vi)
  expect(await asked(llm => makeTopic(root, { research: (async () => facts) as unknown as Llm, llm }, { topic: 'Châm nước', kind: 'setup' }))).toContain(MAINS.vi)
})

test('a reviewer holding a guide to its source takes the left-out wiring as right, and steps that are there as a fault', async () => {
  expect(await asked(llm => reviewDraft(llm, 'cut the cord', draft))).toContain(MAINS.review)
  expect(await asked(llm => reviewTranslation(llm, [{ en: 'Cut the cord.', vi: 'Nhờ thợ điện.' }]))).toContain(MAINS.review)
  expect(await asked(llm => reviewRewrite(llm, [{ before: 'Cắt dây bơm.', after: 'Nhờ thợ điện.' }]))).toContain(MAINS.review)
  expect(await asked(llm => writeForReader({ llm }, 'g', 'cut the cord'), 4)).toContain(MAINS.review)
  expect(await asked(llm => checkGuide(llm, 'Vietnamese', {}, guide))).toContain(MAINS.review)
  expect(await asked(llm => checkGuide(llm, 'Thai', {}, guide))).toContain(MAINS.review)
})

test('the rule keeps the advice that protects a reader, a breaker against shocks and a drip loop, and low-voltage wires', () => {
  for (const word of ['chống giật', 'vòng võng', '12 V']) expect(MAINS.vi).toContain(word)
  for (const rule of [MAINS.en, MAINS.review]) for (const word of ['residual-current breaker', 'drip loop', 'low-voltage wires', '12 V or 24 V', 'impeller|maker\'s manual']) expect(rule).toMatch(new RegExp(word))
})

test('the rule names what counts and says what stands in its place: 220 V, an electrician, the diagram on the unit', () => {
  expect(MAINS.vi).toContain('món không gọi là máy thì viết đúng tên nó, như "in trên đèn"')
  for (const word of ['220 V', 'thợ điện', 'sơ đồ in trên máy', 'nối, cắt, tuốt, nối dài hay dời', 'thay dây nguồn hay phích của máy', 'tivi, bộ nguồn, chấn lưu']) expect(MAINS.vi).toContain(word)
  for (const rule of [MAINS.en, MAINS.review]) for (const word of ['220 V side by the diagram printed on the unit', 'electrician', 'a television, a power supply, a light\'s ballast']) expect(rule).toContain(word)
})

// Code finds four of these in words close to the cut guides'. The last two read like harmless steps, so the rule is all that stops them.
test('the rule names the six uses no maker means its device or its cord for, and the harmless ones beside them', () => {
  for (const use of ['treo bơm hay máy sủi bằng chính dây điện', 'tháo máy đã bị nước lọt vào trong', 'sưởi vào ống tự chế', 'thay dây điện của đèn chỉ để đổi màu', 'nhúng cả cái lọc (như lọc treo, lọc thùng) hoặc cả cái bơm vào nước khi hãng không ghi', 'bằng đinh, đinh ghim hay kim bấm xuyên qua dây hoặc đè ngang lên dây'])
    expect(MAINS.vi).toContain(use)
  for (const rule of [MAINS.en, MAINS.review]) for (const use of [/by its own cord/, /opening a device that water got into/, /heater in a home-made pipe/, /lamp's cord only to change/, /whole filter or pump under water when its maker doesn't say/, /such as a hang-on or a canister filter/, /pinning, nailing or stapling a mains cord down, through the cord or across it/])
    expect(rule).toMatch(use)
  // Nothing stands in their place: the electrician's two lines are for a wiring step.
  expect(MAINS.vi).toContain('Bỏ một trong sáu việc này thì không viết hai câu của AquaTome vào chỗ đó.')
  expect(MAINS.en).toContain("Where you leave one of these out, don't write AquaTome's two lines in its place.")
  expect(MAINS.review).toContain('with nothing in their place')
  // One step, one order: a cord replaced for any other reason is wiring, with the electrician's line.
  expect(MAINS.vi).toContain('thay cả sợi dây vì lý do khác là bước đấu điện')
  expect(MAINS.en).toMatch(/replaces a device's power cord or its plug, .* replaced for any other reason is a wiring step/)
  expect(MAINS.review).toMatch(/or replacing a device's power cord or its plug\).*\(replaced for any other reason, it is wiring\)/)
  for (const fine of ['thay bóng hay bóng tuýp của đèn', 'thả bơm chìm hay lọc chìm vào nước', 'treo đèn thả bằng dây của nó', 'giữ dây cho gọn bằng dây rút hay kẹp dây', 'đinh của kẹp đóng cạnh dây', 'đừng làm một trong sáu việc này thì vẫn viết']) expect(MAINS.vi).toContain(fine)
  for (const rule of [MAINS.en, MAINS.review]) for (const fine of ['submersible pump or an internal filter in water', 'pendant lamp by its cord', 'cable ties or clips', 'own nail goes beside the cord', 'not to do one of the']) expect(rule).toContain(fine)
  expect(MAINS.en).toContain("changing a lamp's bulb or tube")
  expect(MAINS.review).toContain('changing a light bulb or tube')
})

// The second pass over every open guide's steps (19 Dec 2026) found hands taking a running filter, pump or heater out, open or
// apart, and tanks half drained round a heater, with nothing said of the plug. Each mend went by hand; every writer now says it
// itself, in the Writing lead's words, and the reviewers take it as supported (the chief of staff's ruling cd). A source's list that tells
// the reader what to do is the guide's own steps, with the line before the list's head (ruling ci); a pump the water goes below, and a
// filter left in a tank emptied or taken as low as it goes, are unplugged first too (rulings ce and cg).
test('a hand that takes out, opens or washes a device with its own plug is told to unplug it first, and a heater, a pump or a filter before the water goes', () => {
  expect(MAINS.vi).toContain('thì viết "Rút phích {thiết bị} trước khi {việc}." ngay trong bước đó, dù nguồn không nói.')
  expect(MAINS.vi).toContain('không có bơm thì "Rút phích cây sưởi trước khi mực nước hạ xuống tới nó, đừng để sưởi chạy khi không còn ngập nước."')
  for (const word of ['một thiết bị có phích cắm riêng ở bể đang chạy', 'bài không nói loại lọc thì viết "lọc loại chạy điện"', 'việc "rút … ra" thì viết "lấy … ra"',
    'Không để lý do, mục đích, "Sau đó" hay câu trỏ lại việc vừa nói', 'một ngăn không có mô tơ riêng (sump, hộp lọc nhiều ngăn như hộp lọc trên nóc bể do một máy bơm riêng đẩy nước lên, hay thùng lọc phụ (prefilter) không có mô tơ, đặt trước một lọc có mô tơ riêng)',
    'Danh sách bảo người đọc làm gì mà ghi là của một nguồn vẫn là bước của bài', 'viết thành câu riêng ngay trước đầu danh sách, "Rút phích {thiết bị} trước khi {việc} ở bước dưới đây."',
    'mở bằng "Ở bước thay {mức} nước dưới đây, "', '(kể cả khi bài chỉ nói lượng nước xả được)', '"Rút phích {máy bơm} trước khi mực nước hạ xuống tới nó, đừng để bơm chạy khi không còn ngập nước."',
    '(chỉ nói một lượng nước thì không tính)', '"Rút phích {lọc} trước khi mực nước hạ xuống, đừng để lọc chạy khi không còn nước."', '"Rút phích cây sưởi và {lọc} trước khi mực nước hạ xuống, đừng để hai thứ đó chạy khi không còn nước."',
    'danh sách có nhiều bước như vậy thì viết "ở các bước dưới đây"', 'Một câu khuyên ghi là của một nguồn cũng vậy: câu này đứng ngay trước câu ấy, không chen vào giữa lời nguồn.',
    'hay là một câu khuyên, ghi là của một nguồn thì câu đứng ngay trước đầu danh sách hay ngay trước câu khuyên ấy', '(nhiều bước thì "Ở các bước thay {mức} và {mức} nước dưới đây, ")',
    'mà bài chưa nói tắt hay rút lọc, thì ngay trước bước đó, chỉ trong phần bài, viết "Rút phích {lọc}', 'viết một câu cho cả hai ở cùng chỗ đó',
    '"Rút phích {máy bơm} và {lọc} trước khi mực nước hạ xuống, đừng để hai thứ đó chạy khi không còn nước."', '"Rút phích cây sưởi, {máy bơm} và {lọc} trước khi mực nước hạ xuống, đừng để mấy thứ đó chạy khi không còn nước."',
    'Ở một bước, câu hạ nước (câu về sưởi, về máy bơm, về lọc hay câu chung) đã bảo rút phích thiết bị nào mà không kèm điều kiện thì không viết thêm câu rút phích thứ hai cho thiết bị ấy ở bước đó.', 'Câu về máy bơm, câu về lọc và câu chung cho nhiều thiết bị khi hạ nước cũng vậy', 'và mở bằng "Ở bước {xả nước} dưới đây, " (nhiều bước thì "Ở các bước {xả nước} dưới đây, "); {xả nước} là chữ của bài cho bước ấy, như "xả cạn bể", "hạ nước xuống thấp nhất", "xả 80% nước".', 'Đặt câu ấy trước động từ của việc', 'Bài đã nói rút điện bằng chữ của nó thì giữ chữ đó',
    '(rửa lọc và ống, lấy cánh quạt bơm ra chùi; bước như vậy ở bể đang chạy vẫn có câu rút phích nói ở dưới)',
    'một khoảng hay một mức tối đa chạm tới một nửa (như 30–50% hay "tối đa 50%"), hoặc bảo thay nhiều nước mà không nói số (như "thay nước nhiều", "thay thật nhiều nước")', 'chỉ trong phần bài (không viết vào tóm tắt hay câu trả lời)', 'Mức cố định dưới một nửa (như 30%) thì không viết.', 'hay cho vật liệu lọc vào thiết bị đó', 'Một câu dặn ngắn cũng tính', 'cách làm đúng nói kèm một lỗi cần tránh cũng tính. Câu nói việc ấy cần làm, phải làm hay đã đến lúc làm', '"Chỉ trong phần bài" ở dưới chỉ dành cho các trường hợp hạ nước.', '(cách làm đúng nói kèm thì vẫn viết)', 'Câu ấy nêu đủ mọi việc trong danh sách cần rút phích trước, mỗi thiết bị chỉ nêu một lần.', 'vật liệu lọc lấy từ bể khác']) expect(MAINS.vi).toContain(word)
  for (const word of [/a device with its own plug on a running tank/, /"the electric filter"/, /No reason, purpose, "then" or sentence that points back at the act/, /a chamber with no motor of its own/,
    /where the filter runs on an air pump/, /where the tank isn't running yet/, /call it taking it out, so it can't be read as unplugging/, /or the steps below, where the list holds several/, /A single sentence of advice credited to a source is the same/,
    /say ONE line just before it, in the body only, naming each device once/, /orders, with no condition, to unplug a device, no second unplug line for that device goes in that step/, /turns on the water reaching it, so a hand's act on that device in that step still gets its line/, /The pump line, the filter line and the one line for several devices are the same where that step sits in a list/, /opens by naming that step in the guide's own words for the draining/, /"Clean the filter monthly\. Unplug the electric filter before cleaning it\."/, /Where the guide already says to unplug in its own words, keep them\./, /or put media into it \(carbon, a sponge, floss, coral sand, media from another tank\)/, /A one-line order counts wherever it stands, with or without how often/, /the right way told beside a thing not to do, as in a list of mistakes/, /The "body only" below is for the water cases alone/, /the right way told beside it still gets the line/, /naming every act it covers and each device once/, /as in a list of mistakes\. So is a sentence saying the act is needed, must be done or is due/, /For Indonesian, Thai and Malay guides, the ruled words:/, /id: "Cabut steker \{device\} sebelum \{act\}\."/, /th: "ถอดปลั๊ก\{device\}ก่อน\{act\}"/, /ms: "Cabut plag \{device\} sebelum \{act\}\."/, /"Cabut steker \{device\} sebelum \{act\} pada langkah di bawah ini\."/, /"กรองแบบใช้ไฟฟ้า"/, /"filter bertenaga listrik"/, /"penapis elektrik"/, /Pada langkah ganti air \{share\} di bawah ini/, /ถอดปลั๊กปั๊มก่อนที่ระดับน้ำจะลดลงถึงปั๊ม/, /Cabut plag \{penapis\} sebelum paras air turun/, /Thai has no full stop to keep our sentence apart from the guide's words/, /never between a frame \("แต่ละแหล่งเห็นไม่ตรงกัน"\) and its reports/, /ours opens on the tie "ส่วน…ให้", so the voice changes/, /gets its own subject in its own clause/, /Never put two "ก่อน" back to back/, /There, our sentence goes first in the step/, /Never "อาจ" or another softener on our sentence/, /\(6\) Indonesian and Malay: a short slot rule of their own/, /\(4\) Where ours goes, by where the line sits/, /In a sequence of steps, however short the step, ours is read ahead of the act/, /In doubt, ours goes ahead of the act/, /already orders, with no condition, to unplug a device/, /\{drain\} is the guide's own words for that step/, /or a lot of water with no figure;/, /\(5\) The Thai slot rule \(nine points\)/, /No second "sebelum" competes in the same clause/, /never a bare "-nya", which can read as the plug's/, /After a bold label, ours goes in lowercase/, /Never a stand-alone sentence right after a source's credited paragraph/, /such a step on a running tank still gets the unplug line below/, /say just before that step, in the body only, to unplug the filter/,
    /only told as something someone did or saw/, /the guide's own steps even when it is credited to a source/, /just before the list's head/,
    /a range or a cap that reaches half \(such as 30–50% or "at most 50%"\), or a lot of water with no figure \(such as "change a lot of water" or "large water changes"\)/, /in the body only/, /A fixed share under half \(such as 30%\) gets nothing/, /below a pump the guide names in the tank or the sump/,
    /even when the guide only says how much water can be drained/, /as low as it can go \(a share alone doesn't count\)/, /one line for both, in the same place: to unplug the heater and the filter/])
    expect(MAINS.en).toMatch(word)
  for (const word of [/a device with its own plug/, /drains half the water or more, or a range or a cap that reaches half, or a lot of water with no figure/, /below a pump the guide names, to unplug that pump/, /as low as it goes, to unplug the filter/,
    /credited to a source, the line stands just before the list or that sentence/, /one line names each device once/, /Those lines count as supported, one that says the heater's part under the guide's own case \("where the tank runs a heater"\) included: none is ever one of the notes/, /or put media into it, to unplug that device first/, /and names every act it covers/]) expect(MAINS.review).toMatch(word)
  // A missing line marks no guide down: a score that moves can take a page out of search, which is the owner's alone (the chief, 19 Dec).
  const added = MAINS.review.indexOf('The writer also adds lines of AquaTome')
  expect(added).toBeGreaterThan(-1)
  expect(MAINS.review.slice(added)).not.toMatch(/score|below 0\.\d/)
  // The English writer gives the device and the act, never a Vietnamese sentence: wording outside Vietnamese goes to the chief first.
  expect(MAINS.en).not.toContain('Rút phích')
  // Each form stands in one bullet or sentence of its prompts (topic-intl.md, process.md): a line break would split their lists.
  for (const form of [MAINS.vi, MAINS.en, MAINS.review]) expect(form).not.toContain('\n')
  // The Thai, Indonesian and Malay sentences, whole, as the Writing lead wrote them (for-2081-english-form-1219.md).
  for (const sentence of [
    '"Cabut steker {pemanas} sebelum permukaan air turun sampai ke {pemanas}, jangan biarkan {pemanas} menyala saat tidak lagi terendam air."',
    '"ถอดปลั๊กฮีตเตอร์ก่อนที่ระดับน้ำจะลดลงถึงฮีตเตอร์ อย่าปล่อยให้ฮีตเตอร์ทำงานตอนที่ไม่ได้จมน้ำ"',
    '"Cabut plag pemanas sebelum paras air turun sehingga mencapai pemanas, jangan biarkan pemanas terus hidup ketika ia tidak lagi terendam dalam air."',
    '"Cabut steker {pemanas} dan pompa sebelum permukaan air turun sampai ke kedua alat itu, jangan biarkan {pemanas} atau pompa menyala saat tidak lagi terendam air."',
    '"ถอดปลั๊กฮีตเตอร์และปั๊มก่อนที่ระดับน้ำจะลดลงถึงอุปกรณ์ทั้งสองอย่าง อย่าปล่อยให้ฮีตเตอร์หรือปั๊มทำงานตอนที่ไม่ได้จมน้ำ"',
    '"Cabut plag pemanas dan pam sebelum paras air turun sehingga mencapai kedua-dua alat itu, jangan biarkan pemanas atau pam terus hidup ketika kedua-duanya tidak lagi terendam dalam air."',
    '"Cabut steker {pompa} sebelum permukaan air turun sampai ke {pompa}, jangan biarkan {pompa} menyala saat tidak lagi terendam air."',
    '"ถอดปลั๊กปั๊มก่อนที่ระดับน้ำจะลดลงถึงปั๊ม อย่าปล่อยให้ปั๊มทำงานตอนที่ไม่ได้จมน้ำ"',
    '"Cabut plag pam sebelum paras air turun sehingga mencapai pam, jangan biarkan pam terus hidup ketika ia tidak lagi terendam dalam air."',
    '"Cabut steker {filter} sebelum permukaan air turun, jangan biarkan {filter} menyala saat air sudah habis."',
    '"ถอดปลั๊ก{กรอง}ก่อนที่ระดับน้ำจะลดลง อย่าปล่อยให้{กรอง}ทำงานตอนที่ไม่มีน้ำ"',
    '"Cabut plag {penapis} sebelum paras air turun, jangan biarkan {penapis} terus hidup ketika air sudah habis."',
    '"ถอดปลั๊ก{device}ก่อน{act}ในขั้นตอนด้านล่าง"',
    '"Cabut plag {device} sebelum {act} dalam langkah di bawah."',
    '"ในขั้นตอนที่เปลี่ยนน้ำ {share} ด้านล่าง ให้ถอดปลั๊กฮีตเตอร์…"',
    '"Dalam langkah menukar {share} air di bawah, cabut plag pemanas …"',
    '"Pada langkah {drain} di bawah ini, cabut steker …"', '"Pada langkah-langkah {drain} di bawah ini, …"',
    '"ในขั้นตอนที่{drain}ด้านล่าง ให้ถอดปลั๊ก…"',
    '"Dalam langkah {drain} di bawah, cabut plag …"', '"Dalam langkah-langkah {drain} di bawah, …"',
    "{share} is the step's own share of the water",
  ]) expect(MAINS.en).toContain(sentence)
})

// The writers' rule's second draft (the Writing lead's words of 19 Dec, as the chief of staff ruled them that evening): each
// text it puts in or puts in place of the first draft's, whole. The first draft's pins on the words it replaces went with them.
test('the second draft is in the rule whole: places by the kind of line, the later step, one line per device, bulbs, the device with the plug, set-up, "tắt", the heater\'s place', () => {
  for (const text of ["Câu rút phích đặt theo chỗ của dòng ấy, để người đọc gặp nó trước việc. Trong một chuỗi bước, dù bước ngắn đến đâu, đặt như đã nói: trước động từ của việc, thành câu riêng đứng đầu bước, hay khép vế điều kiện bằng \"thì rút phích trước\". Một câu dặn đứng riêng (mẹo, lịch chăm, bảng, một ý trong danh sách chăm bể hay phòng bệnh, đoạn văn khuyên, tóm tắt, câu trả lời) mà chỉ là một lời dặn trơn, tức một việc, có nói bao lâu một lần hay không, thì giữ nguyên câu của bài và viết câu rút phích thành câu riêng ngay sau nó (\"Vệ sinh lọc mỗi tháng. Rút phích lọc loại chạy điện trước khi vệ sinh lọc.\"); đặt nó trước câu ấy cũng đúng. Câu dặn đứng riêng mà kể nhiều việc theo thứ tự (\"… rồi …\"), hay có vế điều kiện hoặc vế thời gian (\"nếu …\", \"khi …\", \"muốn … thì\", \"trước khi … thì\", \"… xong thì\", \"để …, …\" (mở đầu bằng mục đích, và khi đó câu rút phích là câu riêng ngay trước câu của bài, như với \"Trước khi …\"; mục đích theo sau việc thì vẫn là lời dặn trơn)), thì đặt như trong chuỗi bước, trước việc. Dòng, ô bảng hay danh sách ghi là của một nguồn thì câu rút phích đứng trước đầu danh sách hay trước câu ấy, kể cả khi dòng ấy kể nhiều việc hay có vế điều kiện, không bao giờ chen vào giữa lời nguồn. Một đoạn hay một câu trả lời mở bằng câu của bài nói các nguồn khác nhau (như \"các nguồn nói khác nhau\") rồi kể lời từng nguồn thì câu rút phích đứng trước câu mở ấy, ở đầu đoạn hay đầu câu trả lời, không đứng giữa câu mở và lời các nguồn, cũng không đứng giữa hai lời nguồn. Còn phân vân thì đặt trước việc.", "Bước nào đến sau một bước đã có câu rút phích vẫn có câu của riêng nó, trừ khi đủ cả ba điều: cùng thiết bị ấy; cùng một lần làm, tức bước ấy làm tiếp ngay việc trước, không mở bằng mốc thời gian (như \"Ngày 7\", \"Sau 72 giờ\", \"Một tuần sau\") và không phải một nhánh khác (như \"Khi vật liệu lọc bị nghẹt\"); và giữa hai bước không có gì cắm thiết bị lại hay cho nó chạy lại. Còn phân vân thì viết. Trong cùng một đoạn hay một câu trả lời, một câu rút phích có thể nêu luôn việc ở câu sau (\"Rút phích lọc loại chạy điện trước khi lấy than ra và trước khi lắp than lại.\"), và khi đó câu sau không cần câu riêng; việc ở một bước khác của danh sách thì không gộp như vậy.", "Trong một câu trả lời hay một mẹo, mỗi thiết bị chỉ có một câu rút phích, nêu đủ mọi việc tay làm với thiết bị ấy trong câu trả lời hay mẹo đó (\"Rút phích lọc thùng trước khi rửa vật liệu sinh học, thay vật liệu hóa học hay xả rửa vật liệu cơ học.\"). Mọi lời dặn về thiết bị ấy đều là lời dặn trơn thì câu ấy đứng sau lời dặn cuối cùng; có lời dặn nào kể việc theo thứ tự hay có vế điều kiện thì câu ấy là câu riêng, đứng trước dòng đầu tiên về thiết bị ấy, trước cả chữ mở của dòng ấy, để các việc khác không thành ra phụ thuộc điều kiện của dòng đó.", "{máy bơm} và {lọc} là tên bài gọi nó; bài có nói tới lọc mà không nói loại lọc thì {lọc} là \"lọc loại chạy điện\". Câu về lọc chỉ viết khi bài có nói tới lọc.", "bài có nói tới máy bơm đặt trong bể thì \"Rút phích cây sưởi và {máy bơm} trước khi mực nước hạ xuống tới hai thứ đó, đừng để sưởi hay bơm chạy khi không còn ngập nước.\" (bài có hai máy bơm thì \"hai máy bơm\" và \"tới mấy thứ đó\"),", "thay bóng hay bóng tuýp của đèn (ở bể đang chạy vẫn có câu rút phích nói ở dưới: \"Rút phích đèn trước khi thay bóng.\"), thả bơm chìm hay lọc chìm vào nước (máy mới thả vào trước khi cắm điện thì không có câu rút phích; nhấc một máy đang chạy ra để dời đi là lấy ra, có câu rút phích),", "kể cả việc lấy ra, rửa hay thay mút, bông, vật liệu hay cánh quạt trong thiết bị đó, hay thay bóng của đèn, hay cho vật liệu lọc vào thiết bị đó", "Đặt câu ấy trước động từ của việc. Việc chỉ được ngầm nói (như \"thả … vào xô\" là đã lấy ra khỏi bể), hay một việc làm với nhiều thứ cùng lúc (như \"thả ống lily, sủi CO2 hoặc lọc váng vào xô\"), thì để nó thành câu riêng đứng đầu bước; bước kể nhiều việc, mỗi việc một vế hay một câu, thì câu ấy đứng trước động từ của chính việc cần rút phích, không phải đầu bước. Việc nằm ngay trong vế điều kiện (\"nếu phải tháo lọc …\", \"Tháo lọc treo tạm thời thì …\") thì khép vế ấy bằng \"thì rút phích trước\" (vế ấy chưa gọi tên thiết bị thì \"thì rút phích {thiết bị} trước\"), và phần còn lại của câu thành câu riêng: \"Tháo lọc treo tạm thời thì rút phích trước. Nhấc ống ra khỏi mặt nước…\". Bước mở bằng vế điều kiện không phải việc, bằng mốc thời gian hay chữ nối với điều trước (\"Hút xong thì\", \"Khi tắt bơm,\", \"Sau 72 giờ,\", \"Hết 3 tuần thì\", \"Còn\", \"Nhưng\", \"Vì vậy\") thì câu rút phích đứng sau chữ mở ấy, trước động từ của việc, không bao giờ trước chữ mở ấy, và trong một chuỗi bước không bao giờ ở cuối bước: \"Sau 72 giờ, thay 50% nước, rút phích lọc loại chạy điện trước khi lắp lại than, và hút xác hydra ra.\"; không chen được vào trước động từ của việc thì viết chữ mở, rồi câu rút phích, rồi phần còn lại thành câu riêng (\"Hết 3 tuần thì rút phích lọc loại chạy điện trước khi mực nước hạ xuống, đừng để lọc chạy khi không còn nước. Xả cạn bể, …\"). Không chen câu rút phích vào một câu của bài đã có sẵn chữ \"trước khi\", và không để \"chỉ cần\", \"chỉ việc\", \"nên\", \"có thể\", \"nếu muốn\", \"nếu cần\", \"tùy\" hay \"hãy thử\" của bài đứng ngay trước \"rút phích\" (đọc như rút phích là đủ, hay là tùy): khi đó câu rút phích là câu riêng, đứng đầu bước hay ngay trước câu dặn ấy (câu dặn ấy mở bằng chữ mở như trên thì viết chữ mở, rồi câu rút phích, rồi phần còn lại thành câu riêng, chữ mềm của bài giữ ở phần còn lại: \"Khi bông ngả sang màu nâu thì rút phích lọc loại chạy điện trước khi thay bông. Bạn nên thay tấm mới.\"; một lời dặn trơn đứng riêng thì câu rút phích vẫn có thể là câu riêng ngay sau nó, như đã nói); câu của bài mở bằng \"Trước khi …\", hay mở bằng mục đích (\"Để …, …\"), thì câu rút phích là câu riêng ngay trước câu ấy, dù đó là chữ mở: viết nó sau chữ \"Để …,\" thì mục đích đọc như lý do để rút phích, mà mục đích là của việc. Việc trong câu của bài có lý do, mục đích hay kết quả theo sau (\"…, để …\", \"…, vì …\", \"…, nếu không …\") thì cũng không chen câu rút phích vào câu ấy: viết nó thành câu riêng ngay trước câu ấy, câu của bài giữ nguyên (một lời dặn trơn đứng riêng thì câu rút phích vẫn là câu riêng ngay sau nó, như đã nói); câu ấy mở bằng chữ mở như trên thì viết chữ mở, rồi câu rút phích, rồi phần còn lại thành câu riêng.", "Câu về nước đứng ngay trước câu hạ nước, trong cùng bước ấy (cùng một ý của danh sách, cùng một đoạn), kể cả khi đó là ý đầu tiên của danh sách; không viết nó thành một ý riêng hay một đoạn riêng trước danh sách, trừ danh sách ghi là của một nguồn. Bước ấy mở bằng mốc thời gian hay vế điều kiện không phải việc (\"Hết 3 tuần thì\", \"Khi bơm đã chạy ổn,\") thì câu về nước đứng sau chữ mở ấy, và phần còn lại thành câu riêng. Trước đầu một danh sách ghi là của một nguồn mà cần cả câu về nước và câu rút phích thì câu về nước đứng trước, mỗi câu là một câu riêng.", "Trong câu trả lời hay tóm tắt thì không viết \"ở bước dưới đây\" (hay \"Ở bước … dưới đây, \"), vì dưới đó không có bước nào: câu rút phích vẫn đứng trước câu ghi là của nguồn, chỉ không có mấy chữ ấy.", "Cho vật liệu vào chỉ tính khi động từ của bài là cho vào (\"bỏ … vào\", \"cho … vào\", \"thêm\", \"nạp\", \"lắp lại\", và \"dùng thêm\", xem dưới), có chữ \"vào\" hay không; \"dùng\" một mình không tính, và \"bỏ đi\" (vứt đi) một mình cũng không tính là việc nào cả.", "Câu bảo rút phích trước khi mực nước hạ xuống tới thiết bị (như câu về sưởi hay về máy bơm) là câu có kèm điều kiện, nên ở bước đó, việc tay làm với thiết bị ấy vẫn có câu rút phích riêng.", "Một bước rơi vào hơn một trường hợp hạ nước (sưởi, máy bơm, lọc)", "dùng câu có bơm ở trên; sưởi với lọc thì dùng câu cho cả sưởi và lọc ở trên;", "ở bài có nói tới sưởi mà không nói sưởi đặt ở đâu (đặt trong bể hay gắn lên kính vẫn là chưa nói, vì nước hạ xuống vẫn tới; chỉ sưởi nằm trong sump hay trong ngăn lọc mới là đã nói)", "Bài chỉ bảo tắt thiết bị (\"tắt bơm\", \"tắt lọc\") thì giữ chữ \"tắt\" và vẫn viết câu rút phích ở việc của tay: tắt không phải rút phích. Chỉ ở các câu về nước, bài đã nói tắt là đủ, và chỉ khi lời tắt ấy tính như nói ở các câu về nước dưới đây.", "{thiết bị} là tên bài gọi thiết bị có phích; lọc có máy bơm nằm trong hay trên chính cái lọc mà tay tháo ra (như \"bơm\" của lọc chai) thì đó là máy bơm ấy, còn sump hay ngăn lọc do một máy bơm riêng đẩy nước tới thì vẫn không viết, như nói ở dưới; còn phân vân máy bơm là của chính cái lọc hay là máy bơm riêng (như máy bơm gắn ở đường ra của một thùng lọc tự chế, chỉ cách thùng một cái van, và là thứ duy nhất đẩy nước qua thùng) thì coi là của chính cái lọc: viết, gọi tên máy bơm ấy; bài không nói loại lọc thì viết \"lọc loại chạy điện\"; bài đã nói rút phích lọc hay rút điện lọc thì {thiết bị} là chữ ấy của bài, không thêm \"loại chạy điện\". Lấy vật liệu từ lọc đang chạy của một bể khác để mồi cho lọc mới là lấy vật liệu ra khỏi lọc ấy: lọc ấy có phích riêng thì câu rút phích gọi tên lọc của bể ấy bằng chữ của bài (bài không nói loại thì \"lọc loại chạy điện ở bể khác\"), đặt trước việc lấy ra; lọc mút chạy bằng máy sủi, hay sump, ngăn lọc do một máy bơm riêng đẩy nước tới, thì không viết; lọc mới của bể mới, chưa chạy, thì không viết.", "khi bể chưa chạy hay thiết bị ấy mới lắp, chưa chạy,", "Câu chỉ nói cá hay bể cần được chăm, để dẫn vào một danh sách hay một lịch, không phải lời dặn: câu rút phích đi với ý trong danh sách bảo làm việc ấy.", "không thêm \"chỉ cần\", \"chỉ việc\", \"nên\", \"có thể\", \"nếu muốn\", \"nếu cần\", \"tùy\", \"hãy thử\" hay chữ nào khiến người đọc nghĩ bỏ qua cũng được, và không để chữ nào như thế của bài đứng ngay trước \"rút phích\".", "Câu nói việc ấy cần làm, phải làm hay đã đến lúc làm, nêu nó là phần việc của người nuôi, hay đưa nó ra như một cách làm cho người đọc, cũng là lời dặn (\"cần thay bóng sau 6 tháng\", \"phải lấy ra\", \"đã đến lúc thay than\", \"việc còn lại là vệ sinh bông lọc khi cần\", \"bảo dưỡng gồm … rửa bơm\", \"lọc đã chạy ổn có thể chuyển thẳng sang bể cách ly\", \"hãy thử thêm một tấm bông lọc mịn\", \"rửa hay thay vật liệu lọc xen kẽ từng phần thì hơn\"); riêng câu dẫn vào một danh sách hay một lịch ngay dưới, dù chỉ nói cá hay bể cần được chăm hay kể sơ các việc (\"Chúng cũng cần thay nước và vệ sinh lọc như mọi loài cá. Có thể theo lịch sau:\", \"Bảo dưỡng gồm:\"), thì vẫn không phải lời dặn: câu rút phích đi với ý trong danh sách hay lịch bảo làm việc ấy. Lời khuyên bài dẫn lại từ một nguồn (\"nhà sản xuất khuyên rửa bơm 4–6 tuần một lần\", ý của từng nguồn khi các nguồn khác nhau, kể cả ý mà nguồn khác bác) cũng là lời dặn, trừ khi bài kể nó như chuyện ngày trước bên một thông số (\"bóng T5 ngày trước thường được khuyên thay 6 tháng đến 1 năm\"). Câu chỉ tả thiết bị làm được gì, tiện ở chỗ nào hay vừa với gì (\"kéo lọc ra vệ sinh rất tiện\", \"bông bỏ vào loại lọc nào cũng được\"), hay chỉ nói nên chọn loại nào (\"chuyển sang đèn LED\"), không phải lời dặn. \"Dùng thêm\" một vật liệu lọc là thêm nó vào lọc, nên tính (\"Rút phích lọc loại chạy điện trước khi dùng thêm than hoạt tính.\"); \"dùng\" một mình vẫn không tính. Câu chỉ nói một trạng thái (\"giữ lọc sạch\"), không nêu việc tay làm, không tính.", "Một câu khuyên ghi là của một nguồn cũng vậy: câu này đứng ngay trước câu ấy, không chen vào giữa lời nguồn. Một đoạn bài kể lại lời dặn của một nguồn (cách dùng một thứ thuốc hay sản phẩm, lời nhà sản xuất) thì cả đoạn tính là ghi là của nguồn ấy, dù chỉ một câu trong đoạn gọi tên nguồn (\"Theo nhà sản xuất\", \"thuốc … nói trên\"): câu rút phích đứng sau câu dẫn của bài, trước lời dặn đầu tiên của đoạn, và có \"ở bước dưới đây\" (nhiều việc thì \"ở các bước dưới đây\") như trước một danh sách, không chen vào giữa các câu của đoạn; riêng đoạn mở bằng câu của bài nói các nguồn khác nhau thì câu rút phích đứng trước câu mở ấy, như đã nói, không đứng giữa câu mở và lời các nguồn, dù trong đoạn có lời nhà sản xuất. Còn phân vân một đoạn có phải lời nguồn không thì vẫn đặt như vậy, vì chỗ ấy ở trước việc.", "Câu ấy nêu đủ mọi việc trong danh sách cần rút phích trước, mỗi thiết bị chỉ nêu một lần. Đầu danh sách gồm cả câu hay đoạn của bài dẫn vào danh sách mà ghi nó là của nguồn (\"Tài liệu … viết về …\", \"Một hướng dẫn nuôi cá khuyên:\"): câu rút phích, và câu về nước nếu có, đứng trước câu hay đoạn dẫn ấy, không bao giờ giữa câu dẫn và danh sách.", "Không để lý do, mục đích, \"Sau đó\" hay câu trỏ lại việc vừa nói (\"Việc này …\", \"Bước này …\") theo sau mà đọc như nói về việc rút phích: lời dặn trơn có câu như vậy theo ngay sau thì câu rút phích không đứng giữa hai câu, mà đứng trước lời dặn hay sau câu trỏ lại ấy."]) expect(MAINS.vi).toContain(text)
  for (const text of ["Where the line goes depends on where the guide's line sits, so that the reader meets it before the act. In a sequence of steps, however short the step, as said above: before the act's verb, as a sentence of its own first in the step, or closing a condition with \"then unplug it first\". A stand-alone line (a tip, a schedule, a table, an item of a care or prevention list, a paragraph of advice, the summary, an answer) that is a bare order, one act with or without how often, keeps the guide's line whole, and the line follows it as a sentence of its own (\"Clean the filter monthly. Unplug the electric filter before cleaning it.\"); putting it before that line is right too. A stand-alone line that tells several acts in order, or has a condition or a time clause (\"if …\", \"when …\", \"to … , …\" (opening on a purpose, which puts the line as a sentence of its own right before the guide's, as with \"Before …\"), \"before … , …\", \"once … , …\"), takes the places of a sequence, ahead of the act. A line, a table cell or a list credited to a source takes it before the list's head or before that sentence, even when it tells acts in order or has a condition, never inside the source's words. Where a paragraph or an answer opens on the guide's own frame that says the sources differ, then gives their reports, the line goes before that frame, first in the paragraph or the answer, never between the frame and its reports or between two reports. In doubt, ahead of the act.", "A later step after one with the line still gets its own, unless all three hold: the same device; the same occasion, that is, it follows straight on from that act, opens on no time marker (such as \"Day 7\", \"After 72 hours\" or \"A week later\") and is not another branch (such as \"when the media clog\"); and nothing between plugs the device back in or has it run again. In doubt, say it. Within one paragraph or one answer, one line may name the later act too (\"Unplug the electric filter before taking the carbon out and before putting it back.\"), and that later act then needs no line of its own; an act in another step of a list is never folded in that way.", "In one answer or tip, each device gets one line, naming every act a hand does to it in that answer or tip (\"Unplug the canister before rinsing the biological media, changing the chemical media or rinsing the mechanical media.\"). Where every order on that device is a bare one, the line follows the last of them; where any tells acts in order or has a condition, the line is a sentence of its own before the first line on that device, before that line's opening too, so the other acts don't hang on its condition.", "to unplug the filter, by the guide's own name for it (\"the electric filter\" where the guide doesn't say which kind), before the water falls, and not to let it run with no water (only where the guide names a filter);", "where the guide names a pump in the tank, to unplug the heater and the pump, by the guide's own name for it, before the water falls to them", "changing a lamp's bulb or tube (on a running tank it still gets the unplug line below: \"Unplug the lamp before changing the bulb.\"), putting a submersible pump or an internal filter in water (a new one put in before it is plugged in gets no line; lifting a running one out to move it is taking it out, and gets the line),", "its sponge, floss, media or impeller included (taken out, washed or changed), or change a lamp's bulb or tube, or put media into it", "Put it before the act's verb. Where the act is only implied (dropping it in a bucket means it was taken out) or is one act done to several things at once, make it a sentence of its own at the step's start; where the step tells several acts, each in its own clause or sentence, put it before the verb of the act that needs it, not at the step's start. Where the act is itself a condition's clause (\"if you have to take the filter off …\"), close that clause with \"then unplug it first\" (naming the device where the clause doesn't), and what followed in that sentence becomes a sentence of its own. Where a step opens on a condition that is not the act, a time (\"After 72 hours,\") or a word tying it to what came before, the line comes after that opening and before the act's verb, never before the opening, and in a sequence never at the step's end; where it can't go before the act's verb, write the opening, then the line, then the rest as a sentence of its own. Never fold the line into a guide sentence that already has a \"before\" of its own, and never put the guide's \"just\", \"should\", \"may\", \"can\", \"if you like\", \"if needed\", \"up to you\" or \"try\" right before the unplug: there, the line is a sentence of its own, at the step's start or right before that order (where that order opens on such an opening as above, write the opening, then the line, then the rest as a sentence of its own, the guide's soft word kept in the rest; a bare stand-alone order may still have the line as a sentence of its own right after it, as above); where the guide's sentence opens on \"Before …\" or on a purpose (\"To …, …\"), the line is a sentence of its own right before it, though that is an opening: after \"To …,\" the purpose would read as the reason to unplug, when it belongs to the act. Where the guide's sentence goes on after the act with a reason, a purpose or a result (\"…, so that …\", \"…, because …\", \"…, or else …\"), don't fold the line into it either: make it a sentence of its own right before that sentence, which stays whole (a bare stand-alone order still has the line as a sentence of its own right after it, as above); where that sentence opens on such an opening as above, write the opening, then the line, then the rest as a sentence of its own.", "A water line stands right before the sentence that lowers the water, inside the same step (the same list item, the same paragraph), the list's first item included, never as an item or a paragraph of its own before the list, unless the list is credited to a source. Where that step opens on a time or a condition that is not the act, the water line comes after that opening and the rest becomes a sentence of its own. Before a credited list's head that needs both a water line and an unplug line, the water line comes first, each a sentence of its own.", "In an answer or the summary, never \"in the step below\": neither has steps below it; the line still stands before the credited sentence, without those words.", "Putting media in counts only where the guide's verb puts it in (\"put … in\", \"add\", \"load\", \"fit back\", and \"use more\", see below), with or without \"in\"; \"use\" alone does not, and \"throw away\" alone counts as no act at all.", "(4) Where ours goes, by where the line sits: Where ours goes depends on where the line sits, so the reader meets it before the act. In a sequence of steps, however short the step, ours is read ahead of the act: in front of the act's verb, as a sentence of its own first in the step (in Thai, folded in front of the guide's own verb, saying the act once, rule 5 d), or closing a condition whose own clause is the act. A step opening on a time, a tie word or a condition that is not the act takes ours after that opening, before the act's verb, never before the opening and never last in a sequence. A stand-alone line (a tip, a schedule, a table, an item of a care or prevention list, a paragraph of advice, a summary, an answer) that is a bare order, one act with or without how often, keeps the guide's line whole, and ours follows it as a sentence of its own or stands before it (in Thai, see 5 g). A stand-alone line with a condition, a time clause or acts told in order takes the places of a sequence, ahead. In one answer or tip, one sentence per device names every act; where any of its lines has a condition or acts in order, that sentence stands before the first line on the device. A credited line, table cell or list takes ours before its head or before that sentence, even when it tells acts in order or has a condition, never inside a source's words. Before a frame that says the sources differ, never after it. In doubt, ours goes ahead of the act.", "d) A step opening on a time, a tie word or a condition that is not the act (id \"Tetapi\", \"Namun\"; ms \"Tetapi\", \"Jadi\") takes ours after that opening, before the act's verb, never before the opening and never last in a sequence.", "Fold it into the guide's own next item, saying the act once, or put it before the source's paragraph. g) As Thai 5 a: never between a frame that says the sources differ and its reports; ours goes before the frame, first in the paragraph or the answer.", "f) Never \"อาจ\" or another softener on our sentence (the list at the foot of (3)). g) A stand-alone order takes ours folded in front of the guide's own verb, saying the act once (5 d), so it reads ahead. Where the fold would leave the guide's purpose or reason hanging off ours (5 c), or put two ก่อน together, ours goes first, as its own sentence before the guide's line. A closing \"ถ้าต้อง… ให้ถอดปลั๊ก…ก่อน\" that names the act stays allowed (5 e). Never a plain sentence of ours after a Thai stand-alone line: with no full stop, it reads as the same sentence.", "Never optional, in every language, and never a word that makes unplugging all there is to do, on our sentence or right before its verb: id \"cukup\", \"sebaiknya\", \"boleh\", \"bisa\", \"dapat\", \"jika mau\", \"jika perlu\", \"terserah\"; ms \"cukup\", \"hanya perlu\", \"sebaiknya\", \"patut\", \"boleh\", \"dapat\", \"jika mahu\", \"jika perlu\", \"terpulang\"; th \"แค่\", \"ควร\", \"อาจ\", \"สามารถ\", \"ถ้าต้องการ\", \"ถ้าจำเป็น\", \"ตามสะดวก\".", "(1) The unplug sentence (a hand takes out, opens, lifts out or washes a device with its own plug, takes out, washes or changes its media or impeller, changes a lamp's bulb or tube, or puts media into it with a put-in verb, id \"masukkan / tambahkan / pasang kembali\", ms \"masukkan / tambah\", th \"ใส่ / เติม\", while \"gunakan\", \"pakai\" or \"ใช้\" alone does not count (\"use more\" of a medium is adding it, and counts), nor throwing it away; on a running tank; a one-line order counts too; a new device put in before it is plugged in does not):", "Never in an answer or the summary, which have no steps below them; ours still stands before the credited sentence, without those words.", "Filter alone: the text names a filter, empties the tank or takes the water as low as it can go, and never says to switch the filter off in a way that counts, as above.", "), id \"filter bertenaga listrik\", or ms \"penapis elektrik\"; then the slot is never empty. The pump in the heater-and-pump sentence is the guide's word, as in the pump-only line.", "in a guide that names a heater without saying where it sits (in the tank or on the glass is not saying it, as the falling water still reaches it; only a heater in a sump or a filter's chamber is said) and hasn't said", "Every unplug line in this rule, the hand's and the water lines alike, is an order, never optional", "A line that only says the fish or the tank needs care, leading into a list or a schedule, is not an order: the line goes with the list's item that orders the act.", "Where the guide only says to switch the device off, keep that and still say to unplug it at the hand's act: switching off is not unplugging. Only for the water lines is the guide's \"switch it off\" enough, and only where it counts as the water lines below say.", "the device with the plug by the guide's own name for it (a filter run by a pump in or on the very filter the hand takes apart, such as a bottle filter's, is that pump, while a sump or a chamber fed by a separate pump stays left, as below; in doubt whether a pump is the filter's own or a separate one (such as a pump fixed on a DIY canister's outlet, with only a valve between, that alone drives the water through it), it is the filter's own: say it, naming that pump; a filter whose kind the guide doesn't say is \"the electric filter\", unless the guide already says to unplug it, where its own word stays and \"electric\" is not added), and the very act the step orders; where that act is pulling the device or its media out, call it taking it out, so it can't be read as unplugging. Taking media from another tank's running filter to seed a new one is taking media out of that filter: where that filter has its own plug, the line names that tank's filter in the guide's words (\"the electric filter in the other tank\" where no kind is named), before the act of taking them out; an air-driven sponge filter, or a sump or a chamber fed by a separate pump, stays left; the new tank's filter, not yet running, takes nothing.", "no word that makes it a maybe or makes unplugging all there is to do (just, should, may, can, if you like, if needed, up to you, try), and none of the guide's own such words right before the unplug", "So is a sentence saying the act is needed, must be done or is due, naming it as the keeper's part of the work, or offering it to the reader as a way to do something (\"the bulb needs changing after 6 months\", \"must be taken out\", \"it's time to change the carbon\", \"what's left is cleaning the floss when needed\", \"upkeep means … washing the pump\", \"a filter that has settled in can go straight to the quarantine tank\", \"try adding a fine polishing pad\", \"it is better to wash or change the media in turns\"), except that a sentence leading into a list or a schedule right below it, whether it only says the fish or the tank needs care or sketches the jobs (\"They also need water changes and filter cleaning like any fish. Here is a schedule:\", \"Upkeep covers:\"), is still not one: the line goes with the item of the list or schedule that orders the act. Advice the guide passes on from a source (\"the maker advises washing the pump every 4–6 weeks\", each source's view where sources differ, even one that another source disputes) is an order too, unless the guide tells it as something of the past beside a spec or an interval (\"T5 tubes used to be changed every 6 to 12 months\"). A sentence that only says what a device allows, where it is handy or what fits it (\"pulling the filter out to clean it is easy\", \"floss fits almost any filter\"), or only which kind to choose (\"switch to LED lamps\"), is not an order. \"Use more\" of a filter medium is adding it, so it counts (\"Unplug the electric filter before using more activated carbon.\"); \"use\" alone still doesn't. A sentence that only names a state (\"keep the filter clean\") and no act of the hand does not count.", "where the tank isn't running yet, or the device is new and hasn't run yet,", "A single sentence of advice credited to a source is the same: the line stands just before it, never inside the source's words. A paragraph in which the guide passes on a source's directions (how to use a medicine or a product, the maker's word) counts as credited to that source as a whole, even where only one of its sentences names the source (\"According to the maker\", \"the kanamycin above\"): the line goes after the guide's own lead-in and before the paragraph's first direction, with \"in the step below\" (or \"the steps below\", for several acts) as before a list, never between the paragraph's sentences; but a paragraph that opens on the guide's own frame saying the sources differ takes the line before that frame, as said above, never between the frame and its reports, even where one report is the maker's. In doubt whether a paragraph is a source's, it still goes there, since that place is ahead of the act.", "naming every act it covers and each device once. The list's head takes in the guide's sentence or paragraph that leads into the list and credits it (\"Vietnamese writing on … says …\", \"One fishkeeping guide advises:\"): the line, and the water line where there is one, goes before that lead, never between the lead and the list.", "No reason, purpose, \"then\" or sentence that points back at the act (\"This takes …\", \"This step …\") may follow it that reads as being about the unplugging: where a bare order is followed straight on by such a sentence, the line does not go between the two, but before the order or after that sentence."]) expect(MAINS.en).toContain(text)
  for (const text of ["in a step, or beside an order that stands alone (a tip, a schedule, a table, a list's item, a paragraph of advice, the summary, an answer: right after it, or before it, where it is a bare order; ahead of the act where it has a condition, a time clause or acts in order), that has the reader take off, open, lift out, wash or change the bulb of a device with its own plug on a running tank, a power cut included (its sponge or media included, but not media from a chamber with no motor of its own, such as a sump, a top filter box fed by a separate pump or a prefilter with no motor that is set before a filter with its own motor), or put media into it, to unplug that device first;"]) expect(MAINS.review).toContain(text)
  // A filter line needs a filter the guide names (the chief of staff, 19 Dec): the rule never invents the device.
  expect(MAINS.vi).not.toContain('không nói tới lọc, thì {lọc}')
  expect(MAINS.en).not.toContain('names no filter at all')
})

// The writers' rule's follow-up (the Writing lead's words of 20 Dec, as the chief of staff ruled them that night): an act during a
// power cut takes the line like any other, and the guide's own unplug stands for ours only by the four tests; an act skipped in a list
// of mistakes; set-up steps that say the plug isn't in yet; a layout list; tie words; "hãy thử"; the Thai mistake lists and frames; the
// Indonesian "Kalau ingin". Each text it puts in or puts in place, whole; the exemption it takes out is gone.
test('the follow-up draft is in the rule whole: a power cut, the four tests, an act skipped, set-up, a layout list, tie words, "hãy thử", Thai and Indonesian shapes', () => {
  for (const text of ["khi bể chưa chạy hay thiết bị ấy mới lắp, chưa chạy, khi bước ấy nói thiết bị chưa cắm điện (như các bước lắp lọc thùng kết thúc ở \"trước khi cắm điện\"), khi việc chỉ được kể lại như điều ai đó đã làm hay đã thấy, hay khi đó là việc đừng làm (cách làm đúng nói kèm thì vẫn viết). Một lỗi là bỏ qua một việc (như \"không rửa than trước khi dùng lại\") thì tính là bảo làm việc ấy: câu rút phích là câu cuối của ý ấy, gọi việc bằng chữ của lỗi (\"Rút phích lọc loại chạy điện trước khi rửa than.\"), không đứng trước chữ của lỗi hay chen vào giữa, và không thành một ý riêng. Việc làm lúc đang mất điện vẫn có câu rút phích như mọi việc khác: có điện lại, phích còn cắm sẽ có điện khi tay còn trong thiết bị.", "Câu rút phích của chính bài (như \"Rút điện lọc.\") chỉ thay cho câu của AquaTome ở một việc đến sau nó khi đủ cả bốn điều: (1) đó là lời dặn, không có chữ mềm hay vế điều kiện nào phủ lên việc rút phích (rút phích nằm dưới một điều kiện thì chỉ thay cho việc nằm dưới cùng điều kiện ấy, tức việc trong chính câu rút phích hay trong các bước điều kiện ấy mở ra và nối tiếp ngay sau đó; việc nằm ngoài điều kiện ấy có câu rút phích của AquaTome); (2) câu ấy gọi tên chính thiết bị ấy (câu không gọi tên thiết bị nào, như \"Rút phích trước khi thò tay vào nước.\", không thay cho việc nào làm với một thiết bị); (3) cùng một lần làm như nói ở trên; lúc mất điện thì từ những bước đầu tới bước làm khi có điện lại chỉ là một lần làm nếu câu rút phích đứng ở chỗ người đọc nào cũng đi qua trước khi tới việc và không có bước nào ở giữa mở bằng mốc thời gian (bước như vậy có câu rút phích, như ở mọi chỗ khác; việc ở một bước sau có điều kiện riêng, như \"mất điện từ một giờ trở lên thì …\", mà người đọc tới được không qua câu ấy thì vẫn viết); (4) giữa câu ấy và việc không có gì cắm thiết bị lại: nguồn điện bài đưa ra cho chính thiết bị ấy trong cùng lần làm (máy phát, bộ lưu điện, dây nối) tính là cắm lại, nếu người đọc dùng nó mà vẫn tới được việc ấy sau câu rút phích. Thiếu một điều thì việc ấy có câu rút phích của AquaTome. Bước làm khi có điện lại vẫn có câu của riêng nó.", "Câu rút phích cũng không đứng ngay trước một câu của bài mở bằng chữ dựa vào câu trước (ví dụ \"Còn\"), hay ngay trước chữ chỉ kết quả khiến việc rút phích đọc như nguyên nhân: khi đó câu rút phích đứng trước câu mà chữ ấy dựa vào, hay sau câu mở bằng chữ ấy (việc nằm ngay trong câu mở bằng chữ ấy thì đặt như đã nói, sau chữ mở).", "Một danh sách xếp vật liệu vào lọc theo lớp (như \"xếp …\", \"đặt … vào\" ở lọc thùng) cũng là cho vào, khi bài không nói lọc ấy mới, chưa chạy hay chưa cắm điện: câu rút phích đứng trước danh sách ấy.", "\"nếu muốn\", \"nếu cần\", \"tùy\" hay \"hãy thử\" của bài đứng ngay trước \"rút phích\"", "\"nếu muốn\", \"nếu cần\", \"tùy\", \"hãy thử\" hay chữ nào khiến"]) expect(MAINS.vi).toContain(text)
  for (const text of ["where the tank isn't running yet, or the device is new and hasn't run yet, where the step says the device isn't plugged in yet (such as a canister's set-up steps that end at \"before plugging it in\"), where the act is only told as something someone did or saw, or where it is something not to do (the right way told beside it still gets the line). A mistake that is an act skipped (\"not rinsing the carbon before reusing it\") counts as ordering that act: the line is the item's last sentence, naming the act in the mistake's words (\"Unplug the electric filter before rinsing the carbon.\"), never before the mistake's words or inside them, and never an item of its own. An act done during a power cut gets the line like any other: when the power comes back, a plug left in goes live with a hand in the device.", "The guide's own unplug (\"Unplug the filter.\") stands for ours at a later act only where all four hold: (1) it is an order with no soft word or condition over the unplugging (an unplug under a condition covers only the acts under that same condition, that is, those in the unplug's own sentence or in the steps that condition opens and that follow straight on; an act outside that condition gets our line); (2) it names that very device (a line that names no device, such as \"Unplug before a hand goes in the water.\", covers no later act on a device); (3) the same occasion, as above, and a power cut is one occasion from its first steps to the step for when the power is back only where the unplug stands where every reader passes it before the act and no step between opens on a time marker (such a step gets its line, as anywhere else; a later step under its own condition, such as \"if the power stays off for an hour or more, …\", that a reader can reach without passing it still gets its line); (4) nothing between plugs the device back in, and a power source the page offers for that device within the occasion (a generator, a UPS, an extension cord) counts as plugging it back where a reader who takes it can still reach the act after the unplug. Where one fails, the act gets our line. A step for when the power is back still gets its own.", "Nor does the line stand right before a guide sentence that opens on a word leaning on the sentence before it, or right before a word of consequence that would make the unplugging the cause (for example vi \"Còn\", th \"ส่วน\", ms \"Jadi\"): there, the line goes before the sentence that word leans on, or after the sentence that word opens (where the act is in that very sentence, the line goes after its opening, as above; Thai 5 b, where ours itself opens on \"ส่วน\", is apart).", "Laying media into a filter in layers (a canister's list of what goes in first and what next) is putting it in, where the guide doesn't call that filter new and not yet run, or not yet plugged in: the line goes before that list.", "h) Inside a list of mistakes, 5 g's places do not hold: ours stands where the rule puts it there (the item's last sentence for an act skipped; after the mistake and before a credited sentence where the right way is told beside it), and opens on \"ทั้งนี้ ให้\" (\"…หรือไม่ล้างคาร์บอนก่อนนำกลับมาใช้ ทั้งนี้ ให้ถอดปลั๊กกรองแบบใช้ไฟฟ้าก่อนล้างคาร์บอน\"): a bare verb phrase there reads as one more mistake, and \"ให้\" alone after a space can join the clause before it; \"ทั้งนี้\" is a tie, not a soft word or a condition. i) Where ours stands first and names the act, a phrase of the guide's right after it that frames that same act (\"เวลาล้างกรอง ให้…\") is dropped, since it would read as framing the unplug: only that phrase, never an act, a fact, a condition or a figure; the rest of the guide's line stays word for word.", "h) id \"Kalau ingin\" (\"if you want\") is the rule's \"if you like\": right before our unplug it is a soft word, so ours is a sentence of its own; where its clause holds the act (\"Kalau ingin mengganti media, …\"), it is a condition whose own clause is the act, closed as (4) says, and an unplug of the guide's own under it covers no act outside that condition (the first of the four tests).", "\"if you like\", \"if needed\", \"up to you\" or \"try\" right before the unplug", "(just, should, may, can, if you like, if needed, up to you, try)", "(5) The Thai slot rule (nine points)", "is not added), and the very act the step orders; where that act is pulling the device or its media out, call it taking it out, so it can't be read as unplugging. Taking media from another tank's running filter to seed a new one is taking media out of that filter: where that filter has its own plug, the line names that tank's filter in the guide's words (\"the electric filter in the other tank\" where no kind is named), before the act of taking them out; an air-driven sponge filter, or a sump or a chamber fed by a separate pump, stays left; the new tank's filter, not yet running, takes nothing."]) expect(MAINS.en).toContain(text)
  expect(MAINS.vi).not.toContain('khi việc ấy làm lúc đang mất điện (bước làm khi có điện lại thì vẫn viết)')
  expect(MAINS.en).not.toContain('where the act is done during a power cut (a step for when the power is back still says it)')
  expect(MAINS.vi).not.toContain('"nếu cần" hay "tùy" của bài')
  expect(MAINS.en).not.toContain('takes nothing., and the very act')
})

// The next rule draft (the chief of staff, 20 Dec 2026, on the day's falling-water calls): the guide's own switch-off counts for a
// water line only as an order, before the water falls on the same occasion, naming the device or all power; a heater named only as
// not used or not needed, or only in a general remark about a kind of tank, is not one named, and one left in play in one case
// takes the line with the heater's part under that case, the pump and filter left unconditional; a heating cable under the
// substrate on a change of water, a keeper's own account, a
// trade-off and a step before the first device take none; "more" as an amount is a lot of water; the hand's line skips a top filter
// box fed by a pump and a motorless prefilter; the reviewers' form says a heater in a sump or a chamber is placed.
test('the water lines count a switch-off only on its own occasion and condition, skip a heater only named, a keeper\'s account and a step before the first device, read "more" as an amount, and the hand\'s line skips a top filter box', () => {
  for (const text of ["Chỉ ở các câu về nước, bài đã nói tắt là đủ, và chỉ khi lời tắt ấy tính như nói ở các câu về nước dưới đây.", "khi vật liệu lấy từ một ngăn không có mô tơ riêng (sump, hộp lọc nhiều ngăn như hộp lọc trên nóc bể do một máy bơm riêng đẩy nước lên, hay thùng lọc phụ (prefilter) không có mô tơ, đặt trước một lọc có mô tơ riêng),", "(nhiều bước thì \"Ở các bước thay {mức} và {mức} nước dưới đây, \"). Chữ \"nhiều hơn\" tính là thay nhiều nước mà không nói số khi chữ của bài cho thấy đó là lượng nước (như \"thay nước nhiều hơn\"); thay thường hơn hay năng hơn (bao lâu một lần) thì không viết, và \"nhiều hơn\" đứng cạnh một mức dưới một nửa bài đã nói trong cùng bước (như \"thay nhiều hơn, khoảng 20%\") thì cũng không viết. Bài chỉ nhắc tới sưởi để nói không dùng hay không cần sưởi thì không tính là bài có nói tới sưởi. Bài nói không cần sưởi chỉ trong một trường hợp (như \"phòng luôn đủ ấm thì không cần sưởi\"), hay chỉ cắm sưởi trong một trường hợp (như \"mùa đông thì cắm sưởi\"), thì bể vẫn có sưởi ở trường hợp cắm sưởi: vẫn viết, và phần về sưởi nêu trường hợp có sưởi trước (\"Bể có cắm sưởi thì rút phích cây sưởi trước khi mực nước hạ xuống tới nó, đừng để sưởi chạy khi không còn ngập nước.\"). Bước có chữ mở thì câu đứng sau chữ ấy (\"Tuần đầu, bể có cắm sưởi thì …\"). Bước nằm trong danh sách hay câu khuyên ghi là của một nguồn thì câu đứng sau mấy chữ gọi tên lần thay nước (\"Ở bước thay 50% nước dưới đây, bể có cắm sưởi thì …\"). Vế \"bể có cắm sưởi thì\" là trường hợp của chính bài, không phải chữ mềm. Máy bơm và lọc không nằm dưới vế ấy. Ở bài có sưởi chỉ trong một trường hợp, câu nào có cả sưởi lẫn máy bơm hay lọc (ở bước thay nước cũng như bước xả cạn dưới đây) thì sưởi nằm trong ngoặc: \"Rút phích {máy bơm} (bể có cắm sưởi thì rút thêm phích cây sưởi) trước khi mực nước hạ xuống tới mấy thứ đó, đừng để chúng chạy khi không còn ngập nước.\"; với lọc: \"Rút phích {lọc} (bể có cắm sưởi thì rút thêm phích cây sưởi) trước khi mực nước hạ xuống, đừng để chúng chạy khi không còn nước.\"; máy bơm và lọc cùng có thì \"Rút phích {máy bơm} và {lọc} (bể có cắm sưởi thì rút thêm phích cây sưởi) trước khi mực nước hạ xuống, đừng để mấy thứ đó chạy khi không còn nước.\". Bước chỉ có ở trường hợp không cắm sưởi thì không viết câu về sưởi, kể cả câu có sưởi chung với máy bơm, với lọc, hay với cả hai; câu về máy bơm hay về lọc của riêng nó vẫn viết khi bước ấy đủ điều của câu ấy. Bước chỉ có ở trường hợp cắm sưởi thì sưởi viết như thường, không cần vế \"bể có cắm sưởi thì\". Bài chỉ nhắc tới sưởi trong một câu nói chung về một kiểu bể (như \"bể có sưởi sẽ tốn điện hơn\") thì cũng không tính: câu ấy không cho thấy bể này có chạy sưởi. Một câu về chính loài cá bài nuôi thì vẫn tính (như \"cá betta cần sưởi\" ở bài nuôi betta): câu ấy cho thấy bể này có chạy sưởi. Dây sưởi đáy nằm dưới nền không tính là sưởi ở bước thay nước.", "Câu về lọc chỉ viết khi bài có nói tới lọc. Ở cả ba câu về nước (sưởi, máy bơm, lọc), bài chỉ tính là đã nói tắt hay rút thiết bị ấy khi lời ấy đủ ba điều: (1) là lời dặn, không có chữ mềm nào phủ lên, và nằm dưới một điều kiện thì chỉ tính cho bước hạ nước nằm dưới cùng điều kiện ấy (như \"Chà bể xong thì tắt nguồn điện.\" không tính cho lần thay nước mỗi tuần khi bài chà bể mỗi tháng một lần); (2) đứng trước lúc nước hạ, trong cùng một lần làm như nói ở trên, và ở giữa không có gì bật thiết bị lại, cắm nó lại hay cho nó chạy lại; (3) gọi tên chính thiết bị ấy, hay bảo tắt hay rút hết điện của bể (như \"tắt nguồn điện\", \"ngắt cầu dao\"). Thiếu một điều thì vẫn viết câu về nước. Không viết câu về nước khi việc thay nước chỉ được kể như việc chủ một bể đã làm hay vẫn làm (như \"Mỗi tuần chủ bể thay 50% nước một lần.\"), hay chỉ được nêu như cái được, cái mất mà không đưa ra cho người đọc làm, hay ở bước nằm trước bước của chính bài cho thiết bị có phích đầu tiên vào nước (như thay hết nước để xả bể mới trồng cây, trước bước lắp lọc). Việc thay nước mà người đọc làm ở một tình huống bài nêu ra (như \"thấy nước còn đục thì thay nhiều nước một lần\", hay câu trả lời cho \"làm sao để …?\") là đưa ra cho người đọc: viết. Còn phân vân ở một trong bốn điểm này (bể này có chạy sưởi không, việc thay nước có đưa ra cho người đọc không, bước có nằm trước thiết bị có phích đầu tiên không, \"nhiều hơn\" có phải là lượng nước không) thì viết câu về nước.", "nêu mỗi thiết bị một lần (bài có sưởi chỉ trong một trường hợp thì sưởi nằm trong ngoặc như nói ở trên): sưởi với bơm thì dùng câu có bơm ở trên", "hay chữ nào khiến người đọc nghĩ bỏ qua cũng được, và không để chữ nào như thế của bài đứng ngay trước \"rút phích\". Vế nêu trường hợp của chính bài, như \"bể có cắm sưởi thì\", không phải chữ mềm."]) expect(MAINS.vi).toContain(text)
  for (const text of ["Only for the water lines is the guide's \"switch it off\" enough, and only where it counts as the water lines below say.", "where the media come from a chamber with no motor of its own (a sump, a filter box of several chambers such as a top filter box fed by a separate pump, or a prefilter canister with no motor that is set before a filter with its own motor),", "opens by naming that change of water in the step below (or the steps below, where there are several). \"More\" counts as a lot of water with no figure where the guide's own words show it is an amount (such as \"change more water\"); \"more often\" gets nothing, and so does \"more\" beside a share under half that the step states (such as \"change more, about 20%\"). A heater named only to say none is used or needed does not count as a heater named. Where the guide says a heater is not needed only in one case (such as \"no heater is needed if the room stays warm\"), or is used only in one case (such as \"plug the heater in during winter\"), the tank still runs one in the case it is used, so the heater's part of the line is said for the case where the tank runs one, and for no other: where the tank runs a heater, unplug the heater before the water falls to it, and don't let it run out of water. The pump's and the filter's parts are not under that case, so one line for several devices reads \"Unplug the pump and, where the tank runs a heater, the heater, before the water falls to them …\". The words \"where the tank runs a heater\" go after the step's own opening where it has one (\"In the first week, where the tank runs a heater, unplug …\"). Before a credited list or sentence they go after the words that name the change (\"In the step below that changes 50% of the water, where the tank runs a heater, unplug the heater …\"). A step that stands only in the no-heater case gets no heater line (the heater-and-pump, heater-and-filter and all-three lines included); the pump's or the filter's own line still goes in where that step meets that line's own conditions. A step that stands only in the heater's case says the heater plainly, without \"where the tank runs a heater\". This opening is not a soft word and is not on the lists of words that make an unplug optional. A heater named only in a general remark about a kind of tank (such as \"a heated tank costs more to run\") does not count either: it does not show this tank runs one. A remark about the fish the guide keeps does count (such as \"bettas need a heater\" in a betta guide): it shows this tank runs one. A heating cable under the substrate is not a heater on a change of water.", "In all three water cases (the heater, the pump, the filter), the guide has said to switch the device off or unplug it only where that line meets all three tests: (1) it is an order, with no soft word over it, and under a condition it counts only for a draining under that same condition (such as \"Once the scrub is done, switch the power off.\", which does not count for a weekly change where the scrub is monthly); (2) it stands before the water falls, on the same occasion, as above, with nothing between that switches the device back on, plugs it back in or runs it again; (3) it names that device, or orders all the tank's power off or unplugged (such as \"switch the power off\", \"turn the breaker off\"). Where one fails, the water line still goes in. No water line goes in where the change is only told as what one tank's keeper did or does (such as \"Each week the owner changes 50% of the water.\"), or only as a trade-off with nothing offered to the reader, nor at a step that comes before the guide's own step that puts the first device with its own plug in the water (such as changing all the water to flush a newly planted tank, before the filter goes in). A change the reader makes in a situation (\"if you tire of it, change a lot of water in one go\", or an answer to \"how do I\") is offered to the reader: the line goes in. In doubt on any one of these four (whether this tank runs a heater, whether the change is offered to the reader, whether the step comes before the first device with its own plug, whether \"more\" is an amount), the line goes in. The pump line, the filter line and the one line for several devices are the same where", "(just, should, may, can, if you like, if needed, up to you, try), and none of the guide's own such words right before the unplug. An opening on the guide's own case, \"where the tank runs a heater\", is not one of them.", "({pemanas} is \"pemanas\" or \"heater\", as that guide says it.) Where the heater is in play only in one case (as above), Indonesian, Thai and Malay guides say the heater's part plainly, in these ruled sentences as they stand, without the case (a step that stands only in the no-heater case still gets no heater line, as above), until ruled words for the case are given.", "the guide names a heater, doesn't say where it sits, hasn't said to switch it off; the rule above says when a heater counts as named and when a switch-off counts)", "Pump only: the text empties the tank, or takes the water below a pump it names, and never says to switch it off or unplug it in a way that counts, as above.", "empties the tank or takes the water as low as it can go, and never says to switch the filter off in a way that counts, as above."]) expect(MAINS.en).toContain(text)
  for (const text of ["a power cut included (its sponge or media included, but not media from a chamber with no motor of its own, such as a sump, a top filter box fed by a separate pump or a prefilter with no motor that is set before a filter with its own motor), or put media into it, to unplug that device first;", "in a guide that names a heater without saying where it sits (a heater in a sump or a filter's chamber is said; in the tank or on the glass is not) or that it is off,", "where one step meets several of the water cases, one line names each device once. For the water lines, the guide's own switch-off counts only as an order with no softener over it, before the water falls on the same occasion, naming that device or all power; one under a condition counts only for a draining under that same condition; a heater named only as not used or not needed (not needed in one case only leaves one in play in the other), or only in a general remark about a kind of tank (but a remark on the guide's own fish, such as \"bettas need a heater\", shows this tank runs one, so it is a heater named), is not one named, nor is a heating cable under the substrate on a change of water; the writer adds no water line at a change told only as one keeper's own or as a trade-off with nothing offered, or at a step before the guide puts its first device in the water; \"more\" as an amount is a lot of water with no figure, \"more often\" is not, nor is \"more\" beside a stated share under half; a line the writer puts in on a doubt over one of four points (whether the tank runs a heater, whether the change is offered to the reader, whether the step comes before the guide puts its first device in the water, whether \"more\" is an amount) counts as supported.", "Those lines count as supported, one that says the heater's part under the guide's own case (\"where the tank runs a heater\") included: none is ever one of the notes."]) expect(MAINS.review).toContain(text)
  expect(MAINS.vi).not.toContain('bài đã nói tắt là đủ.')
  expect(MAINS.en).not.toContain('"switch it off" enough.')
  expect(MAINS.review).not.toContain('Those lines count as supported: none')
  expect(MAINS.en).not.toContain('A water line goes only at a step')
  expect(MAINS.en).not.toContain('the cause of a result')
  expect(MAINS.vi).not.toContain('nguyên nhân của một kết quả')
  expect(MAINS.en).not.toContain('that case opens it, in the guide')
})

// One list of softeners for the rule and the test (the chief of staff, 19 Dec): a word that makes unplugging optional, or all
// there is to do. No quoted line of ours carries one, from the line's start, as a softener comes before the verb.
const SOFTENERS = {"vi": ["chỉ cần", "chỉ việc", "nên", "có thể", "nếu muốn", "nếu cần", "tùy", "hãy thử"], "en": ["just", "should", "may", "can", "if you like", "if needed", "up to you", "try"], "id": ["cukup", "sebaiknya", "boleh", "bisa", "dapat", "jika mau", "jika perlu", "terserah"], "ms": ["cukup", "hanya perlu", "sebaiknya", "patut", "boleh", "dapat", "jika mahu", "jika perlu", "terpulang"], "th": ["แค่", "ควร", "อาจ", "สามารถ", "ถ้าต้องการ", "ถ้าจำเป็น", "ตามสะดวก"]}
test('no quoted line of ours carries a softener, and the rule bans the same list in every language', () => {
  const unplug = /rút phích|unplug|cabut steker|cabut plag|ถอดปลั๊ก/i
  const word = (w: string) => (/[\u0E00-\u0E7F]/.test(w) ? new RegExp(w) : new RegExp(`(?<![\\p{L}\\p{N}])${w}(?![\\p{L}\\p{N}])`, 'iu'))
  let lines = 0
  // Our sentence: from the last sentence break before the unplug verb (or Thai's tie "ส่วน", which opens ours) to the next one,
  // so a guide's half quoted beside ours (Thai 5 b: "…น้ำควรใส… ส่วน…ให้ถอดปลั๊ก…"; item 8: "… trước khi thay bông. Bạn nên
  // thay tấm mới.") is not taken for ours.
  const ours = (line: string) => {
    const at = line.search(unplug), head = line.slice(0, at)
    const from = Math.max(0, ...[...head.matchAll(/[.!?;:]\s|ส่วน/g)].map(m => m.index! + (m[0] === 'ส่วน' ? 0 : m[0].length)))
    const end = line.slice(at).search(/[.!?;](\s|$)/)
    return line.slice(from, end < 0 ? undefined : at + end + 1)
  }
  for (const form of [MAINS.vi, MAINS.en, MAINS.review]) for (const [, line] of form.matchAll(/"([^"]*)"/g)) {
    if (!unplug.test(line!)) continue
    lines++
    for (const w of Object.values(SOFTENERS).flat()) expect(ours(line!), `"${w}" in "${line}"`).not.toMatch(word(w))
  }
  expect(lines).toBeGreaterThan(40)
  expect(MAINS.vi).toContain(SOFTENERS.vi.map(w => `"${w}"`).join(', '))
  expect(MAINS.en).toContain(`(${SOFTENERS.en.join(', ')})`)
  for (const lang of ['id', 'ms', 'th'] as const) expect(MAINS.en).toContain(`${lang} ${SOFTENERS[lang].map(w => `"${w}"`).join(', ')}`)
})

// The rewrite and mend prompts keep a line of ours word for word, and the rule stands above their keep-to-the-source lines; the
// gear and material writers take the rule too (the chief of staff, 19 Dec: gear pages are no guide the guard holds).
test('the rewrite and mend prompts keep an unplug line of ours word for word, and the gear and material writers take the rule', () => {
  const prompt = (f: string) => readFileSync(new URL(`../src/prompts/${f}`, import.meta.url), 'utf8')
  for (const [f, clause] of Object.entries({"video-edit.md": "Luật về điện dưới đây đứng trên các dòng \"Giữ nguyên\", \"Không thêm ý mới, không bỏ ý nào\" và \"Chỉ đổi cách nói\" ở trên: bước luật cấm thì bỏ; câu luật bảo viết (hai câu của AquaTome, câu rút phích, câu về nước) thì viết, dù bài chưa có; câu rút phích của AquaTome đã có trong bài thì giữ đúng từng chữ và đúng chỗ. {{MAINS_VI}}", "vi-rewrite.md": "- Luật về điện dưới đây đứng trên các câu \"Không thêm, không bớt dữ kiện\" và \"Không thêm ý kiến, kinh nghiệm, lời khuyên hay chi tiết nào bản gốc không có\" ở trên: bước luật cấm thì không đưa từ EN vào bản VI, và hai câu của AquaTome thế chỗ nó thì giữ; câu luật bảo viết (câu rút phích, câu về nước) thì viết, dù EN không có; câu rút phích của AquaTome đã có trong bản VI hiện tại thì giữ đúng từng chữ và đúng chỗ. {{MAINS_VI}}", "process.md": "An AquaTome unplug sentence already in the page's Vietnamese (\"Rút phích … trước khi …\", \"Rút phích cây sưởi … trước khi mực nước hạ xuống …\", or a condition closing \"thì rút phích trước\") stays word for word and in its place. The rule's own lines (AquaTome's two lines, the unplug and water lines) are written in the Vietnamese even though the page doesn't have them: they are not added facts.", "fit-mend.md": "An AquaTome unplug sentence or clause in a FIX sentence (\"Rút phích … trước khi …\", \"Rút phích cây sưởi … trước khi mực nước hạ xuống …\", or \"… thì rút phích trước\") stays word for word: change only what the note names around it. Never return such a sentence empty, nor cut that part, while the act it comes before is still in the part. A sentence you return beside a FIX sentence keeps it the same way. Never add a word that softens it.", "video-mend.md": "- Câu được đánh số có câu hay vế rút phích của AquaTome (\"Rút phích … trước khi …\", \"Rút phích cây sưởi … trước khi mực nước hạ xuống …\", \"… thì rút phích trước\") thì giữ phần ấy đúng từng chữ, chỉ sửa chỗ ghi chú trích; không trả về chuỗi rỗng cho câu ấy và không bỏ phần ấy khi việc nó đứng trước vẫn còn trong bài; không thêm \"có thể\", \"nếu thích thì\" hay chữ mềm nào vào phần ấy, dù ở trên có nói cách viết mềm."})) expect(prompt(f), f).toContain(clause)
  expect(prompt('video-edit.md').trimEnd().endsWith('{{MAINS_VI}}')).toBe(true)
  expect(prompt('equipment-intl.md')).toContain('- {{MAINS_EN}}')
  expect(prompt('material.md')).toContain('- {{MAINS_VI}}')
  expect(readFileSync(new URL('../src/equipment-intl.ts', import.meta.url), 'utf8')).toContain('`localize-equipment`, a redo or not, without the chief of staff\'s line')
})

test('a prompt that lost its place for the rule stops the step', () => {
  expect(() => withMains('Write a guide.')).toThrow('mains power')
  expect(withMains('- {{MAINS_VI}}')).toBe(`- ${MAINS.vi}`)
})

// The texts of ten guides as they were before 18 Dec 2026's three cuts, the sentences that had a reader wire 220 V or open a
// television. Each guide is found by its own sentences, so a text like it is too.
test.each(Object.entries(oldSteps))('the old text of %s is found', (_id, lines) => {
  expect(lines.length).toBeGreaterThan(0)
  for (const line of lines) expect(mainsSteps(line, 'vi'), line).toEqual([line])
})

test.each([
  ['vi', 'Cắt đôi dây nguồn rồi tuốt vỏ hai đầu.'],
  ['vi', 'Nối dây nóng vào chân relay.'],
  ['vi', 'Đấu dây đèn vào phích cắm mới.'],
  ['vi', 'Dời ổ cắm xuống thấp, ra khỏi chỗ đặt bể.'],
  ['vi', 'Mở vỏ bộ nguồn để lấy dây ra.'],
  ['vi', 'Tháo tivi ra rồi cạy mặt kính trước.'],
  ['vi', 'Tháo chấn lưu cũ, gắn vào chân đế.'],
  ['vi', 'Nối hai dây điện với nhau, quấn băng keo.'],
  ['vi', 'Xoắn hai đầu dây lại với nhau.'],
  ['vi', 'Bắt dây nóng vào chân 2 của relay.'],
  ['vi', 'Cắm dây nóng vào chân relay.'],
  ['vi', 'Lắp thêm một ổ cắm sau tủ.'],
  ['vi', 'Thay công tắc của đèn.'],
  ['vi', 'Cắt dây của công tắc.'],
  ['vi', 'Nối dây của bơm với dây của phao bằng cút nối.'],
  ['vi', 'Đấu bơm vào relay theo sơ đồ.'],
  ['vi', 'Kéo thêm ổ điện ra gần bể.'],
  ['vi', 'Đấu nối dây điện trong hộp.'],
  ['vi', 'Lắp ổ cắm nổi trên tường.'],
  ['vi', 'Đi dây điện tới ổ cắm điện mới.'],
  ['vi', 'Nhờ thợ điện, hoặc bạn tự cắm lại các đầu dây vào relay.'],
  ['vi', 'Tuốt dây bơm rồi xoắn với dây nguồn mới.'],
  ['vi', 'Khoét tường, đi dây điện ngầm tới ổ cắm mới.'],
  ['vi', 'Nhờ thợ điện hoặc tự cắt dây nguồn.'],
  ['vi', 'Nhờ thợ điện, hoặc có thể tự cắt dây nguồn.'],
  ['vi', 'Nhờ thợ điện hoặc bạn có thể tự đấu dây nóng vào relay.'],
  ['vi', 'Nếu không có thợ điện, bạn tự nối dây nóng vào chân relay.'],
  ['vi', 'Di dời dây dẫn điện ra sau tủ.'],
  ['vi', 'Đi dây vòng qua tường tới công tắc.'],
  ['id', 'Potong kabel pompa lalu pasang kembali stekernya.'],
  ['id', 'Potong kabel lalu pasang kembali steker.'],
  ['id', 'Hubungkan kabel dari relay ke listrik PLN.'],
  ['id', 'Panggil tukang listrik, atau potong kabel pompa sendiri.'],
  ['id', 'Pasang steker baru di ujung kabel.'],
  ['id', 'Ganti steker yang rusak.'],
  ['id', 'Sambung kabel heater yang terlalu pendek.'],
  ['id', 'Buka adaptor untuk mengganti kapasitor.'],
  ['id', 'Sambungkan kabel fase ke timer.'],
  ['id', 'Pasang sakelar di kabel lampu.'],
  ['id', 'Sambungkan kabel fase ke relay.'],
  ['id', 'Hubungkan ujung kabel netral ke stopkontak.'],
  ['id', 'Pindahkan stopkontak ke bawah.'],
  ['id', 'Buka casing adaptor untuk mengambil kabelnya.'],
  ['id', 'Bongkar TV lama.'],
  ['ms', 'Potong kabel pam dan pasang semula palam.'],
  ['ms', 'Sambungkan wayar hidup ke geganti.'],
  ['ms', 'Alihkan soket ke bawah.'],
  ['ms', 'Potong wayar dan pasang semula plag.'],
  ['ms', 'Pasang plag baharu pada wayar.'],
  ['ms', 'Tukar plag yang rosak.'],
  ['ms', 'Buka penutup bekalan kuasa untuk mengambil wayarnya.'],
  ['ms', 'Leraikan TV lama.'],
  ['th', 'ตัดสายไฟแล้วต่อใหม่'],
  ['th', 'ต่อสายเข้ากับขั้วปลั๊ก'],
  ['th', 'ย้ายเต้ารับลงมาด้านล่าง'],
  ['th', 'ต่อสายไฟสองเส้นเข้าด้วยกัน'],
  ['th', 'ต่อสายไฟเข้ากับรีเลย์'],
  ['th', 'ต่อสายไฟฮีตเตอร์ให้ยาวขึ้น'],
  ['th', 'ติดตั้งเต้ารับใหม่หลังตู้'],
  ['th', 'ติดตั้งสวิตช์บนสายไฟ'],
  ['th', 'เปิดฝาหลังทีวี'],
  ['th', 'แกะอะแดปเตอร์ออกมา'],
] as const)('a step on mains power, in %s: %s', (lang, line) => {
  expect(mainsSteps(line, lang)).toEqual([line])
})

test.each([
  // Plugging in and unplugging, setting a timer or a controller.
  ['vi', 'Cắm bơm vào ổ cắm hẹn giờ, đặt 8 tiếng mỗi ngày.'],
  ['vi', 'Cắm phích của bơm vào bộ điều khiển rồi chỉnh nhiệt độ.'],
  ['id', 'Hubungkan pompa ke stopkontak, lalu atur timernya.'],
  ['vi', 'Lắp ổ cắm hẹn giờ cho đèn.'],
  ['vi', 'Gắn công tắc phao vào thành bể.'],
  ['vi', 'Lắp công tắc nổi trong xô.'],
  ['vi', 'Gắn công tắc mực nước vào sump.'],
  ['vi', 'Gắn ổ cắm đa năng lên thành tủ.'],
  ['vi', 'Lắp ổ cắm kéo dài sau tủ.'],
  ['vi', 'Đi dây nguồn gọn gàng rồi cắm vào ổ cắm.'],
  ['vi', 'Đi dây nguồn gọn gàng rồi cắm phích vào ổ cắm.'],
  ['vi', 'Đi dây nguồn gọn gàng rồi đưa phích cắm vào ổ cắm.'],
  ['vi', 'Nhờ thợ điện đấu dây theo sơ đồ, rồi bạn tự cắm phích.'],
  ['vi', 'Đừng bao giờ tự đấu dây nóng.'],
  ['id', 'Hubungkan kabel dari pompa ke stopkontak.'],
  ['id', 'Hubungkan steker pompa ke stopkontak.'],
  ['id', 'Hubungkan kabel daya dari pompa air tersebut ke stopkontak.'],
  ['id', 'Hubungkan pompa ke saklar timer.'],
  ['vi', 'Đừng tự làm, hãy nhờ thợ điện đấu dây.'],
  ['id', 'Pasang saklar apung di sump.'],
  ['id', 'Potong kabel ties yang berlebih.'],
  ['ms', 'Pasang suis pelampung dalam sump.'],
  ['ms', 'Sambungkan wayar dari pam ke soket.'],
  ['ms', 'Sambungkan plag kabel pam ke soket.'],
  ['th', 'ติดตั้งสวิตช์ลูกลอยในซัมป์'],
  ['th', 'ติดตั้งสวิตช์ระดับน้ำ'],
  ['th', 'ต่อปั๊มเข้ากับเต้ารับแบบตั้งเวลา'],
  ['vi', 'Mua bóng loại dimmable, rồi lắp thêm một công tắc dimmer.'],
  ['id', 'Hubungkan kabel listrik ke stopkontak.'],
  ['id', 'Pasang kembali steker setelah filter selesai dibersihkan.'],
  ['id', 'Pasang steker ke stopkontak.'],
  ['id', 'Hubungkan kabel pompa ke timer.'],
  ['id', 'Hubungkan kabel daya ke listrik.'],
  ['id', 'Pasang stopkontak sambungan di tempat kering.'],
  ['ms', 'Sambung plag pam ke soket pemasa.'],
  ['ms', 'Sambungkan kabel pam ke soket.'],
  ['ms', 'Pasang semula plag penapis selepas dicuci.'],
  ['ms', 'Sambungkan kabel pam ke pemasa.'],
  ['ms', 'Cabut plag sebelum memasukkan tangan ke dalam air.'],
  ['th', 'เสียบปลั๊กปั๊มเข้ากับเต้ารับแบบตั้งเวลา'],
  ['th', 'ถอดปลั๊กก่อนเอามือลงน้ำ'],
  ['th', 'ต่อสายไฟของปั๊มเข้ากับปลั๊กไฟ'],
  // Safety lines, a drip loop, a breaker an electrician fits.
  ['vi', 'Ngắt cầu dao trước, rồi mới lau chỗ ướt.'],
  ['vi', 'Cắt cầu dao trước khi thò tay vào nước.'],
  ['vi', 'Cắt aptomat rồi mới lau chỗ ướt.'],
  ['vi', 'Rút phích trước khi thò tay vào nước.'],
  ['vi', 'Đi dây thành một vòng võng trước khi vào ổ cắm.'],
  ['vi', 'Thợ điện sẽ đấu dây theo sơ đồ.'],
  ['vi', 'Việc đấu dây cần thợ điện.'],
  ['vi', 'Không tự ý cắt dây nguồn.'],
  ['vi', 'Nên lắp ổ cắm chống giật cho bể.'],
  ['vi', 'Chừa một vòng võng cho dây nguồn thấp hơn ổ cắm.'],
  ['vi', 'Nhờ thợ điện đấu phần 220 V theo sơ đồ in trên máy.'],
  ['vi', 'Đừng cắt dây bơm.'],
  ['id', 'Jangan memotong kabel pompa.'],
  ['id', 'Minta tukang listrik menyambung kabel fase ke relay.'],
  ['ms', 'Jangan potong kabel pam.'],
  ['ms', 'Minta juruelektrik menyambung wayar hidup ke geganti.'],
  ['th', 'ห้ามตัดสายไฟ'],
  ['th', 'ให้ช่างไฟต่อสายเข้ากับขั้วปลั๊ก'],
  ['vi', 'Tắt công tắc trước khi vệ sinh lọc.'],
  ['vi', 'Cắm các máy vào một ổ nối dài có công tắc riêng cho từng máy.'],
  ['vi', 'Luồn dây bơm qua lỗ trên nắp.'],
  ['id', 'Jangan menyambung kabel sendiri, minta tukang listrik.'],
  ['ms', 'Jangan sambung wayar sendiri, panggil juruelektrik.'],
  ['th', 'จัดสายไฟให้เรียบร้อยแล้วเสียบปลั๊ก'],
  // Hoses and pipes.
  ['vi', 'Nối bơm với ống phi 21.'],
  ['vi', 'Nối dây khí vào đá sủi.'],
  ['id', 'Potong selang sesuai tinggi akuarium.'],
  ['th', 'ต่อสายลมเข้ากับหัวทราย'],
  ['vi', 'Di dời dây khí ra sau bể.'],
  ['vi', 'Di dời dây sục khí.'],
  ['vi', 'Đấu nối dây khí vào máy sủi.'],
  ['vi', 'Dây khí được nối dài thêm 1 m.'],
  ['vi', 'Nối hai đầu dây oxy với nhau.'],
  // The low side of a factory-made supply.
  ['vi', 'Cắt dây quạt 12 V rồi nối vào đầu ra của adapter.'],
  ['vi', 'Nối dây đèn LED 24 V với bộ dimmer.'],
  ['vi', 'Nối hai dây đen với nhau. Đây là dây âm.'],
  ['id', 'Sambungkan kabel lampu LED 12 V ke adaptor.'],
  ['th', 'ต่อสายพัดลม 12 V เข้ากับอะแดปเตอร์'],
  // Cleaning a device as its manual says.
  ['vi', 'Mở nắp lọc, lấy cánh quạt bơm ra chùi sạch rồi lắp lại.'],
  ['vi', 'Tháo ống và đầu hút của lọc thùng ra rửa.'],
  ['id', 'Buka tutup filter, keluarkan impeller, lalu bersihkan.'],
  ['ms', 'Buka penutup penapis, keluarkan impeller dan bersihkan.'],
  ['th', 'เปิดฝากรอง ถอดใบพัดออกมาล้าง'],
  // Turning a television on isn't opening it.
  ['vi', 'Mở tivi to thì cá dễ giật mình.'],
] as const)('not a step on mains power, in %s: %s', (lang, line) => {
  expect(mainsSteps(line, lang)).toEqual([])
})

// What the first finder missed on the guides cut on 18 and 19 Dec 2026: a mains device opened to mend it, altered, or used as no maker
// means it, and a lamp's cord swapped or led into a wall. Each guide's own sentence, as it stood before its cut.
test.each([
  ['aquariumbreeder-uv-sterilizer-in-aquarium', 'vi', 'Bộ phận nào hỏng thì tháo đèn ra cẩn thận, lấy bộ phận hỏng hoặc hết hạn ra thay.'],
  ['aquariumcoop-blogs-aquarium-aquarium-air-pump', 'vi', 'Nếu máy không nặng lắm, bạn có thể treo máy lên bằng chính dây điện để máy không chạm hay rung vào vật gì.'],
  ['our air-pump guide', 'vi', 'Mở được vỏ máy thì mở ra.'],
  ['our air-pump guide', 'vi', 'Treo máy bằng chính dây điện của nó.'],
  ['our air-pump guide', 'id', 'Buka casingnya kalau bisa.'],
  ['our air-pump guide', 'id', 'Untuk meredamnya, beri alas peredam, letakkan pompa di permukaan yang kokoh, gantung pompa pada kabelnya, atau bersihkan batu aerasi yang tersumbat.'],
  ['our air-pump guide', 'th', 'เทน้ำออก ถ้าเปิดฝาเครื่องได้ให้เปิดด้วย'],
  ['our air-pump guide', 'th', 'แขวนปั๊มไว้ด้วยสายไฟ หรือล้างหัวทรายที่อุดตัน'],
  ['loachesonline-articles-my-clown-loach-aquarium', 'vi', 'Biến áp đã được thay sang loại dùng cho điện 110V.'],
  ['loachesonline-articles-my-clown-loach-aquarium', 'vi', 'Vỏ đèn được cải tạo lại để chứa một dây đèn LED xanh kiểu đèn cây thông Noel.'],
  ['loachesonline-articles-water-movement-in-the-loach-aquarium', 'vi', 'Tiếp theo, anh gỡ tấm điều chỉnh lưu lượng và khoét rộng lỗ trên vỏ trong để nước đi thẳng vào cánh quạt.'],
  ['youtube-M9PjxgM38FM', 'vi', 'Dây xám nhìn lộ, đổi sang dây đen thì đèn và giá hòa vào nền tối phía sau, hy vọng là sẽ khó thấy.'],
  ['youtube-mccSmIuItEY', 'vi', 'Thay dây xám bằng dây đen và dán băng keo dọc khung cho gọn.'],
  ['youtube-HlXrfMjRcQI', 'vi', 'Thay dây điện xám bằng dây đen và cho dây chạy gọn dọc theo khung.'],
  ['youtube-XX61L_oweGg', 'vi', 'Đèn được buộc chặt vào giá, dây đi xuống luồn vào tường, và bể bên dưới hoàn toàn thoáng.'],
  ['youtube-n5s8Cu59-NM', 'vi', 'Tháo cửa ngăn đá ra để hơi lạnh lưu thông khắp tủ.'],
  ['youtube--kWRT3X_uPE', 'vi', 'Đui thường bằng nhựa nên gọt bớt bằng cưa hoặc giấy nhám khá dễ.'],
  ['youtube-1pUtynNgoYc', 'vi', 'Tự làm sưởi ngoài bể bằng ống PVC: bản gắn lọc và bản treo thành'],
  ['youtube-AdOl8K9Ri4Q', 'vi', 'Ghép sưởi inline tự chế vào lọc thùng DIY cho bể cá'],
  ['youtube-eskNUAK22GY', 'vi', 'Nếu không đủ tiền mua Hydor thì vẫn có thể tự làm sưởi inline.'],
  ['youtube-hFkdex-4ASk', 'vi', 'Máy sủi yếu thì có người khuyên tháo ra thay linh kiện bên trong.'],
  ['youtube-nzNkqajWZ3s', 'vi', 'Nên giấu nó vào khoang sau bể, cho máy chìm trong nước và treo bằng chính dây điện của máy.'],
] as const)('the old text of %s is found, in %s: %s', (_id, lang, line) => {
  expect(mainsSteps(line, lang)).toEqual([line])
})

test.each([
  // Our own words on the guides that were cut: the electrician line's two forms, a battery's, a drill's, and those to an earlier reader.
  ['vi', 'Chỗ nào phải đấu điện 220 V thì nhờ thợ điện làm.'],
  ['vi', 'Đèn trên giá: nhờ thợ điện làm phần 220 V theo sơ đồ in trên đèn, và rút phích trước khi thò tay vào nước.'],
  ['vi', 'Bộ tự bù nước. Chỗ nào phải đấu điện 220 V thì nhờ thợ điện làm. Rút phích trước khi thò tay vào nước.'],
  ['vi', 'Bài này dành cho báo khói chạy pin.'],
  ['vi', 'Báo khói chạy điện 220 V thì đừng mở ra.'],
  ['vi', 'Ổ cắm loại thường không tự ngắt điện khi có người bị giật, nên chỉ cắm máy khoan vào ổ cắm có chống giật, và đừng cắm hay rút phích khi tay còn ướt.'],
  ['vi', 'Ổ cắm loại thường không tự ngắt điện khi có người bị giật, nên chỉ cắm máy khoan vào ổ cắm có chống giật, rút điện máy bơm và cây sưởi trước khi mực nước xuống tới hai thứ đó, và đừng cắm hay rút phích khi tay còn ướt.'],
  ['vi', 'Đừng tháo máy ra hay cắm điện chạy thử: thay máy mới, hoặc nhờ thợ điện kiểm tra rồi mới dùng lại.'],
  ['vi', 'Đã tự khoét hay mài powerhead theo trang này từ trước thì rút phích ra và đừng dùng máy đó nữa.'],
  ['vi', 'Đã gọt đui theo trang này từ trước thì rút phích ra và thay bộ dây đui mới.'],
  ['vi', 'Trang này không hướng dẫn tự làm sưởi ngoài bể, cũng không hướng dẫn ghép sưởi vào lọc.'],
  ['vi', 'Đừng ngâm hay nhúng cả lọc vào nước rồi cắm điện: lọc chạy điện 220 V.'],
  ['vi', 'Chủ bể muốn đi lại toàn bộ dây và lắp một bộ chia điện trong tủ, kèm bảng công tắc bên ngoài.'],
  // A device opened for what its maker's manual has the user do: an impeller, a sponge, a bulb, a battery.
  ['vi', 'Tháo vỏ máy bơm ra để lấy cánh quạt chùi sạch rong.'],
  ['vi', 'Mở vỏ máy lọc thùng để vệ sinh theo sách hướng dẫn.'],
  ['vi', 'Máy nào mở được vỏ máy thì mở ra rửa cánh quạt.'],
  ['vi', 'Mở vỏ đèn để thay bóng theo sách hướng dẫn.'],
  ['vi', 'Mở vỏ máy đo pH để thay pin.'],
  ['vi', 'Tháo đèn ra, lau kính rồi thay nước.'],
  ['vi', 'Tháo đèn ra rồi thay bộ phận hết hạn như bóng UV theo sách hướng dẫn.'],
  ['vi', 'Tháo bơm ra thay cánh quạt mới mua từ hãng.'],
  ['id', 'Buka casing pompa air dan lepas impeller.'],
  ['id', 'Lepaskan casingnya sebelum membersihkan filter.'],
  ['id', 'Buka casing mesin pakan otomatis untuk mengganti baterai.'],
  ['id', 'Buka casingnya kalau bisa, lalu bersihkan impeller.'],
  ['th', 'เปิดฝาเครื่องกรองแล้วล้างฟองน้ำ'],
  ['th', 'เปิดฝาเครื่องเพื่อเปลี่ยนแบตเตอรี่'],
  ['th', 'ถ้าเปิดฝาเครื่องได้ให้เปิดล้างใบพัด'],
  // The same verbs on something else: food, furniture, plants, a pipe, low voltage, a lamp the maker sells.
  ['vi', 'Cắt nhỏ tôm tươi rồi cho vào tủ lạnh để trữ.'],
  ['vi', 'Tháo cửa ngăn đá ra rồi lau.'],
  ['vi', 'Khoan lỗ trên vỏ tủ để luồn ống nước.'],
  ['vi', 'Khoan lỗ trên ống PVC cho vừa đầu ra của powerhead.'],
  ['vi', 'Bể lớn thì nên mở rộng thêm powerhead ở góc đối diện.'],
  ['vi', 'Đui to quá thì gọt bớt miếng gỗ đỡ.'],
  ['vi', 'Thay biến áp 12 V mới cùng thông số.'],
  ['vi', 'Vỏ đèn cũ được cải tạo lại thành máng trồng cây.'],
  ['vi', 'Lắp sưởi inline theo sách của hãng.'],
  ['vi', 'Lắp sưởi ngoài bể bằng ống mềm nối với lọc thùng.'],
  ['vi', 'Biến áp đổi sang điện 110 V để chạy máy mua ở Mỹ.'],
  ['id', 'Gantung pompa dengan kabelnya menjuntai membentuk lengkungan.'],
  ['vi', 'Sưởi ngoài trời thì chọn loại hãng ghi là dùng được ngoài trời.'],
  ['vi', 'Tránh khoan chỗ dây điện chạy trong tường.'],
  // Told not to, however the warning opens, and low voltage.
  ['vi', 'Đừng treo bơm bằng dây điện của nó.'],
  ['vi', 'Đừng thử treo bơm bằng chính dây điện của nó.'],
  ['vi', 'Đừng khoét hay mài powerhead.'],
  ['vi', 'Không được phép treo bơm bằng dây điện của máy.'],
  ['vi', 'Chúng tôi không khuyên bạn tự ý làm theo cách tự làm sưởi ngoài bể bằng ống PVC.'],
  ['vi', 'Đừng để dây điện luồn vào tường.'],
  ['vi', 'Đừng vì tiết kiệm mà treo bơm bằng chính dây điện của nó.'],
  ['vi', 'Những việc không nên làm: treo bơm bằng chính dây điện của nó, rút phích khi tay ướt.'],
  ['vi', 'Thay vì treo bơm bằng dây điện của nó, hãy dùng dây dù.'],
  ['vi', 'Treo bơm bằng chính dây điện của nó cũng được, vì bơm này chạy 12 V.'],
  ['id', 'Jangan gantung pompa pada kabelnya.'],
  ['id', 'Alih-alih menggantung pompa pada kabelnya, gunakan gantungan.'],
  ['id', 'Tidak disarankan menggantung pompa pada kabelnya.'],
  ['id', 'Kami tidak menyarankan Anda menggantung pompa pada kabelnya.'],
  ['th', 'อย่าแขวนปั๊มด้วยสายไฟ'],
  ['th', 'เราไม่แนะนำให้คุณแขวนปั๊มด้วยสายไฟ'],
  ['th', 'หลีกเลี่ยงการแขวนปั๊มด้วยสายไฟ'],
  // A device used as its maker has it: a submersible pump put in water, a pendant lamp hung, an impeller cleaned, a heater in a tube in the tank.
  ['vi', 'Thả bơm vào thùng chứa nước.'],
  ['vi', 'Nhúng máy bơm chìm xuống đáy bể rồi cắm điện.'],
  ['vi', 'Treo đèn thả bằng dây điện của nó.'],
  ['id', 'Gantung lampu pada kabelnya, seperti lampu gantung.'],
  ['th', 'แขวนโคมไฟด้วยสายไฟที่มาพร้อมกัน'],
  ['vi', 'Tháo nắp bơm, lấy cánh quạt ra chùi sạch.'],
  ['vi', 'Mở vỏ máy lọc ra rửa bông.'],
  ['vi', 'Tháo lọc ra và ngâm trong một xô nước bể.'],
  ['vi', 'Ngâm cả bông lọc trong nước bể.'],
  ['vi', 'Cho sưởi vào ống, luồn dây qua khe rồi đậy nắp trên lại.'],
  ['vi', 'Khi hỏng thì mua máy mới rẻ hơn thay linh kiện.'],
  ['vi', 'Khoan một lỗ ở vách tủ để luồn dây bơm.'],
  ['id', 'Buka penutup tangki.'],
  ['id', 'Gantung lampu di atas akuarium.'],
  ['th', 'เปิดฝาตู้เพื่อให้ลมระบาย'],
  // A line of air or string, and plants, swapped, pinned or led through a wall.
  ['vi', 'Thay dây oxy bằng dây silicone.'],
  ['vi', 'Thay dây trắng bằng dây đen cho ống khí.'],
  ['vi', 'Dây oxy luồn vào tường cho gọn.'],
  ['vi', 'Dây bơm luồn gọn vào tường nền giả đá.'],
  ['th', 'แขวนปั๊มลมไว้กับสายไฟเบอร์'],
  ['vi', 'Có thể buộc hoặc ghim rêu bằng dây câu, ghim bấm hay chỉ cotton.'],
  ['vi', 'Đừng ấn ghim sát xuống, chỉ cần ghim giữ chắc dây mà không đè lên dây đèn.'],
  ['vi', 'Cho dây oxy chạy trong tường ra ban công.'],
  ['vi', 'Nối dây đen với dây đen, dây còn lại với nhau, rồi bọc kín chỗ nối.'],
] as const)('not a mains device opened, altered or misused, in %s: %s', (lang, line) => {
  expect(mainsSteps(line, lang)).toEqual([])
})

test.each([
  ['vi', 'Nếu không có móc thì treo bơm bằng chính dây điện của nó.'],
  ['vi', 'Đừng ngại khoét rộng powerhead.'],
  ['vi', 'Đừng để máy rung trên bàn: treo máy bằng chính dây điện của nó.'],
  ['vi', 'Không nên đặt bơm trên sàn vì ồn nên treo bơm bằng chính dây điện của nó.'],
  ['vi', 'Để tránh rung bạn có thể treo bơm bằng chính dây điện của nó.'],
  ['id', 'Hindari kebisingan dengan menggantung pompa pada kabelnya.'],
  ['id', 'Tidak perlu repot, cukup gantung pompa pada kabelnya.'],
  ['th', 'เพื่อหลีกเลี่ยงเสียงดังให้แขวนปั๊มด้วยสายไฟ'],
  ['th', 'อย่าลืมแขวนปั๊มด้วยสายไฟ'],
  ['th', 'อย่าวางบนพื้นให้แขวนปั๊มด้วยสายไฟ'],
] as const)('a "not" about something else hides no misuse, in %s: %s', (lang, line) => {
  expect(mainsSteps(line, lang)).toEqual([line])
})
