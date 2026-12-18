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
import { fixDraft, reviewDraft, writeDraft, type Draft, type VideoMeta } from '../src/youtube'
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
  for (const word of ['220 V', 'thợ điện', 'sơ đồ in trên máy', 'nối, cắt, tuốt, nối dài hay dời', 'tivi, bộ nguồn, chấn lưu']) expect(MAINS.vi).toContain(word)
  for (const rule of [MAINS.en, MAINS.review]) for (const word of ['220 V side by the diagram printed on the unit', 'electrician', 'a television, a power supply, a light\'s ballast']) expect(rule).toContain(word)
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
