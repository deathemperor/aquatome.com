import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { expect, test } from 'vitest'
import { adultCm, cutTankLine, shortTanks } from '../src/tank-fit'

// 2026-12-18: 22 of Seriously Fish's big fish said "needs a tank at least 2 m long", the Mekong giant catfish (3 m) among
// them: the card hides a tank under twice the adult, and the text gave it.
test('the line giving a tank under twice the adult fish goes, in every language, and the rating before it stays', () => {
  const cut = { en: [
    ['<li>Difficulty: 6 of 8 (difficult, because it needs a tank at least 2 m long)</li>', '<li>Difficulty: 6 of 8 (difficult)</li>'],
    ['<li>Difficulty: 6 of 8, rated difficult because it needs a tank at least 2 m long</li>', '<li>Difficulty: 6 of 8</li>'],
    ['<li>Difficulty: Difficult – it needs a tank at least 2 m long.</li>', '<li>Difficulty: Difficult.</li>'],
    ['<p>Suitable only for public installations. The tank needs to be at least 2 m long.</p>', '<p>Suitable only for public installations.</p>'],
    ['<li>Difficulty: 6 of 8 (difficult), rated so because it needs a tank at least 2 m long. Needs a well-established tank.</li>', '<li>Difficulty: 6 of 8 (difficult). Needs a well-established tank.</li>'],
  ], vi: [
    ['<li>Độ khó: 6/8 (được xếp là khó vì cần bể dài ít nhất 2 m)</li>', '<li>Độ khó: 6/8</li>'],
    ['<li>Độ khó: 6/8 (khó), vì cá cần bể dài ít nhất 2 m</li>', '<li>Độ khó: 6/8 (khó)</li>'],
    ['<p>Độ khó: 6/8 (khó). Được xếp loại khó vì cần bể dài ít nhất 2 m.</p>', '<p>Độ khó: 6/8 (khó).</p>'],
    ['<p>Chỉ hợp với bể trưng bày. Bể phải dài ít nhất 2 m.</p>', '<p>Chỉ hợp với bể trưng bày.</p>'],
    ['<li>Độ khó: 6/8 (Khó). Được đánh giá là khó vì cần bể dài ít nhất 2 m.</li>', '<li>Độ khó: 6/8 (Khó).</li>'],
    ['<li>Loài này được xếp mức khó vì cần bể dài ít nhất 2 m.</li>', ''],
  ], id: [
    ['<li>Tingkat kesulitan: 6 dari 8 (sulit); dinilai sulit karena butuh akuarium dengan panjang minimal 2 m.</li>', '<li>Tingkat kesulitan: 6 dari 8 (sulit).</li>'],
    ['<li>Tingkat kesulitan: 6 dari 8 (sulit), dinilai begitu karena butuh akuarium dengan panjang minimal 2 m.</li>', '<li>Tingkat kesulitan: 6 dari 8 (sulit).</li>'],
    ['<li>Tingkat kesulitannya tergolong sulit karena butuh akuarium dengan panjang minimal 2 m.</li>', ''],
  ], ms: [
    ['<li>Tahap kesukaran: 6 daripada 8 (sukar), kerana ikan ini memerlukan tangki yang panjangnya sekurang-kurangnya 2 m</li>', '<li>Tahap kesukaran: 6 daripada 8 (sukar)</li>'],
    ['<li>Tahap kesukaran: 6 daripada 8 (Sukar) – dikira sukar kerana ia memerlukan tangki sekurang-kurangnya 2 m panjang.</li>', '<li>Tahap kesukaran: 6 daripada 8 (Sukar).</li>'],
    ['<li>Tahap kesukaran: dikira sukar kerana ikan ini memerlukan tangki yang panjangnya sekurang-kurangnya 2 m.</li>', ''],
  ], th: [
    ['<li>ระดับความยาก: 6 จาก 8 (จัดว่ายากเพราะต้องใช้ตู้ยาวอย่างน้อย 2 เมตร)</li>', '<li>ระดับความยาก: 6 จาก 8</li>'],
    ['<p>ระดับความยาก: 6 จาก 8 (ยาก) ที่จัดว่ายากเพราะต้องใช้ตู้ยาวอย่างน้อย 2 ม.</p>', '<p>ระดับความยาก: 6 จาก 8 (ยาก)</p>'],
  ] } as const
  for (const lang of ['en', 'vi', 'id', 'ms', 'th'] as const) for (const [from, to] of cut[lang]) expect(cutTankLine(from, lang, 150)).toBe(to)
})

test('a line that says nothing else goes whole, and a list left empty goes with it', () => {
  expect(cutTankLine('<p>Cá to.</p><ul><li>Cần bể dài tối thiểu 2 m</li></ul>', 'vi', 250)).toBe('<p>Cá to.</p>')
  expect(cutTankLine('<ul><li>pH: 6–7</li><li>Loài này xếp vào mức khó vì cần bể dài ít nhất 2 m.</li></ul>', 'vi', 120)).toBe('<ul><li>pH: 6–7</li></ul>')
  expect(cutTankLine('<ul><li>Difficulty: needs a tank at least 2 m long</li></ul>', 'en', 120)).toBe('')
})

test("a tank's length at the end of a sentence of the page's own isn't cut to a stub: it stays, and is listed", () => {
  for (const [lang, html, said] of [
    ['vi', '<p>Nuôi theo đàn. Chúng bơi nhiều nên bể phải dài tối thiểu 90 cm. Cá hiền.</p>', 'Chúng bơi nhiều nên bể phải dài tối thiểu 90 cm'],
    ['vi', '<p>Muốn nuôi cá trưởng thành, bạn cần bể dài ít nhất 2 m.</p>', 'Muốn nuôi cá trưởng thành, bạn cần bể dài ít nhất 2 m'],
    ['th', '<p>ปลาว่ายน้ำตลอดเวลา จึงต้องใช้ตู้ยาวอย่างน้อย 1 เมตร</p>', 'ปลาว่ายน้ำตลอดเวลา จึงต้องใช้ตู้ยาวอย่างน้อย 1 เมตร'],
  ] as const) {
    expect(cutTankLine(html, lang, 150)).toBe(html)
    expect(shortTanks(html, lang, 150)).toEqual([said])
    expect(shortTanks(html, lang, 40)).toEqual([])
  }
  expect(cutTankLine('<p>It grows to 60 cm, and it needs a tank of at least 1 m. Mild-mannered.</p>', 'en', 150)).toContain('at least 1 m')
})

test('a tank twice the adult or within 5% of it stays, and so does a length that is no tank', () => {
  const line = '<li>Độ khó: 6/8 (khó), vì cần bể dài ít nhất 2 m</li>'
  for (const adult of [60, 100, 105]) expect(cutTankLine(line, 'vi', adult)).toBe(line)
  expect(cutTankLine(line, 'vi', 106)).not.toBe(line)
  for (const [lang, html] of [['vi', '<p>Cá rất to. Lúc còn nhỏ, cá cần bể dài ít nhất 1 m.</p>'], ['en', '<p>A juvenile needs a tank at least 1 m long.</p>']] as const) expect(cutTankLine(html, lang, 250)).toBe(html)
  for (const html of ['<p>Cá dài ít nhất 2 m.</p>', '<p>Bể dài 3 m, cá dài tới 2 m.</p>', '<p>Cần bể dài ít nhất 6 m.</p>']) expect(cutTankLine(html, 'vi', 250)).toBe(html)
})

test("the adult is the card's: Seriously Fish's length when it gives one, else the longest", () => {
  const size = (source: string, value: number) => ({ field: 'sizeCm' as const, source, value })
  expect(adultCm([size('glaser', 200), size('seriouslyfish', 180), { field: 'tankCm', source: 'seriouslyfish', value: 400 }])).toBe(180)
  expect(adultCm([size('glaser', 90), size('aquainfo', 125)])).toBe(125)
  expect(adultCm([])).toBeUndefined()
})

test("a source's own tank under twice the adult is found where it is given as a need; a young fish's, a list of figures and a fitting tank are not", () => {
  for (const [lang, s] of [
    ['vi', 'Bể 180 × 60 × 60 cm, khoảng 650 lít, là mức tối thiểu, không thể nhỏ hơn.'], ['vi', 'Một con trưởng thành cần bể 180 x 60 x 60 cm.'],
    ['vi', 'Cá dài tới 130 cm, bể ít nhất 180 × 60 × 60 cm.'],
    ['id', 'Butuh akuarium berukuran minimal 180 × 60 × 60 cm.'], ['ms', 'Memerlukan tangki 180 × 60 × 60 cm.'], ['th', 'ต้องใช้ตู้ปลาขนาดอย่างน้อย 180 × 60 × 60 ซม.'],
  ] as const) expect(shortTanks(`<p>${s}</p>`, lang, 130), s).toHaveLength(1)
  for (const s of [
    'Với cá chưa trưởng thành, bể tối thiểu phải 150 × 60 × 60 cm.', 'Chiều dài chuẩn: 130 cm SL. Đáy bể: 180 × 75 cm.', 'Cần bể 260 × 90 × 90 cm.',
    'Có tài liệu nêu cỡ bể 180 × 60 × 60 cm, nhưng cá trưởng thành cần rộng hơn thế nhiều, vì chúng dài tới 130 cm.',
    'Có tài liệu nêu cỡ bể 180 × 75 × 75 cm cho một con, nhưng cá trưởng thành dài tới 130 cm.', 'Mỗi khu tối thiểu khoảng 30 × 30 cm.',
  ]) expect(shortTanks(`<p>${s}</p>`, 'vi', 130), s).toEqual([])
})

// Seriously Fish gives these ten a tank of its own under twice the adult, which its pages called the minimum (18 Dec 2026).
// Written again by hand as what one source gives, beside the adult's length, and fixed, so no rewrite calls it a need again.
test("ten big fish's own tank size stands as what one source gives, beside the adult's length, in each language written by hand", () => {
  const dir = fileURLToPath(new URL('../../../content/species', import.meta.url))
  const three = ['vi', 'id', 'th'] as const, vi = ['vi'] as const
  for (const [fish, adult, langs] of [
    ['electrophorus-electricus', 250, three], ['wallago-attu', 240, three], ['neoceratodus-forsteri', 170, vi], ['heterobranchus-longifilis', 150, vi], ['protopterus-dolloi', 130, vi],
    ['protopterus-annectens', 100, vi], ['belodontichthys-dinema', 100, three], ['mastacembelus-erythrotaenia', 100, three], ['mastacembelus-armatus', 91, three], ['erpetoichthys-calabaricus', 90, three],
  ] as const) {
    const e = JSON.parse(readFileSync(`${dir}/${fish}/entity.json`, 'utf8')) as { sections: { key: string; source: string; html: string; fixed?: boolean }[] }
    const en = e.sections.find(s => s.key === 'aquariumSize' && s.source === 'seriouslyfish')
    expect(en?.fixed, fish).toBe(true)
    // A language the engine writes later from the fixed English is its own wording: the rule reads it, not this test.
    for (const lang of langs) {
      const html = (JSON.parse(readFileSync(`${dir}/${fish}/${lang}.json`, 'utf8')) as { sections: Record<string, string> }).sections['aquariumSize:seriouslyfish']!
      expect(shortTanks(html, lang, adult), `${lang}/${fish}`).toEqual([])
      // One sentence, or two side by side: the tank, then the adult.
      expect(html.replace(/<[^>]+>/g, ' '), `${lang}/${fish}`).toMatch(new RegExp(`[×x] \\d+ (?:cm|ซม).{0,140}(?<!\\d)${adult} (?:cm|ซม)`, 'u'))
    }
  }
})
