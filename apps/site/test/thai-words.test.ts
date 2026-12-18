import { expect, test } from 'vitest'
import { cutThai, uncutThai } from '../src/scripts/thai-words'

const J = '\u2060'

test('Thai is cut into words as browsers cut it, in text and attributes; the page\'s own spaces are marked', () => {
  expect(cutThai('<p>ปลาคาร์ปเป็นปลาตัวใหญ่ จึงต้องมีน้ำลึก</p>')).toBe(`<p>ปลา คาร์ป เป็น ปลา ตัว ใหญ่ ${J} จึง ต้อง มี น้ำ ลึก</p>`)
  expect(cutThai('<h1 data-aka="ปลานีออน, Neon tetra">ปลานีออน</h1>')).toBe('<h1 data-aka="ปลา นีออน, Neon tetra">ปลา นีออน</h1>')
  // Beside letters and numbers, and through a link in the middle of a sentence.
  expect(cutThai('<p>ตู้60ลิตร pH 7</p>')).toBe(`<p>ตู้ 60 ลิตร ${J} pH 7</p>`)
  expect(cutThai('<p>เลี้ยง<a href="/th/fish/x/">ปลานีออน</a>และกุ้ง</p>')).toBe('<p>เลี้ยง<a href="/th/fish/x/"> ปลา นีออน</a> และ กุ้ง</p>')
  expect(cutThai('<p>เลี้ยง <b>ปลานีออน</b> และกุ้ง</p>')).toBe(`<p>เลี้ยง ${J} <b>ปลา นีออน</b> ${J} และ กุ้ง</p>`)
  // A space of the page's own between two tags, and one Pagefind puts for a tag: a line break, not a button. A cell's end is a
  // full stop.
  expect(cutThai('<td>ไฟ<br>น้ำ</td><td>ตู้</td>')).toBe(`<td>ไฟ<br> ${J} น้ำ</td><td>ตู้</td>`)
  expect(cutThai('<button>น้ำ</button><button>ไฟ</button><button id="x">ตู้</button>')).toBe(`<button>น้ำ</button><button> ไฟ</button><button id="x"> ${J} ตู้</button>`)
  expect(cutThai('<button>คัดลอก</button> <button>บันทึก</button>')).toBe(`<button>คัด ลอก</button> ${J} <button>บันทึก</button>`)
})

test('what isn\'t Thai text stays as it was: other words, marks, entities, scripts', () => {
  for (const s of ['<p>Neon tetra, 24–26 °C</p>', '<script>const a = "ปลาทอง" < 2</script>', '<p>(น้ำ) &amp; "ไฟ"</p>', '<!-- ปลาทอง --><p>น้ำ</p>', '<a title="a > b" href="#">x</a>', '<p>pH < 7 isn\'t bad</p><script>// don\'t\nconst a = "ปลาคาร์ป"</script>']) expect(cutThai(s)).toBe(s)
})

test('a result reads as its page does, with the words found still marked', () => {
  for (const s of ['ปลาคาร์ปเป็นปลาตัวใหญ่ จึงต้องมีน้ำลึก', 'ปลานีออน, Neon tetra', 'ตู้60ลิตร pH 7 (น้ำจืด) และ Neon tetra 5 ตัว', 'Neon tetra']) expect(uncutThai(cutThai(s))).toBe(s)
  expect(uncutThai(`<mark>ปลา</mark> <mark>คาร์ป</mark> เป็น ${J} ปลา <mark>pH</mark> 7`)).toBe('<mark>ปลา</mark><mark>คาร์ป</mark>เป็น ปลา<mark>pH</mark> 7')
  // An excerpt cut out of the page's middle.
  expect(uncutThai(`${J} ปลา คาร์ป ${J}`)).toBe('ปลาคาร์ป')
})
