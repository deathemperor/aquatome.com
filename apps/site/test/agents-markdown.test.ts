import { readFileSync } from 'node:fs'
import { LANG, OTHER_LANGS } from '@aq/schema/langs'
import { expect, test } from 'vitest'
import { toMarkdown } from '../scripts/markdown'
import { llmsTxt, openApi, sha256, skillMd, skillsIndex } from '../src/lib/agents'

test('every translated page reaches the Worker for Markdown negotiation', () => {
  const config = JSON.parse(readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8').replace(/^\s*\/\/.*$/gm, ''))
  for (const lang of OTHER_LANGS) expect(config.assets.run_worker_first, lang).toContain(`${LANG[lang].prefix}/*`)
})

test('a Markdown copy drops the hidden note for an old address and keeps the fish text', () => {
  const md = toMarkdown('<main><h1>Cá neon xanh</h1><p class="redirected" hidden>(Chuyển hướng từ <b>Cá neon xanh</b>)</p><p>Paracheirodon innesi</p></main>')
  expect(md).toBe('# Cá neon xanh\n\nParacheirodon innesi\n')
})

test('a Markdown copy drops hidden interactive states and keeps visible page content', () => {
  const md = toMarkdown(`<main>
    <h1>Bể của tôi</h1>
    <p class="redirected" hidden>(Chuyển hướng từ <b>Bể cá</b>)</p>
    <p id="mt-gone" hidden>Bể này vừa bị xóa ở một thẻ khác nên thay đổi chưa được lưu.</p>
    <p>Lưu ngay trên máy này.</p>
    <table><tbody>
      <tr><th>Bể kính</th><td>510 nghìn ₫</td></tr>
      <tr data-part="co2" hidden><th>Bộ CO₂</th><td>2 triệu ₫</td></tr>
    </tbody></table>
    <section id="tai-khoan" hidden><h2>Đồng bộ</h2><p>Xóa tài khoản</p></section>
  </main>`)
  expect(md).toContain('# Bể của tôi')
  expect(md).toContain('Lưu ngay trên máy này.')
  expect(md).toContain('Bể kính')
  expect(md).not.toContain('Chuyển hướng từ')
  expect(md).not.toContain('vừa bị xóa ở một thẻ khác')
  expect(md).not.toContain('Bộ CO₂')
  expect(md).not.toContain('Xóa tài khoản')
})

test('a Markdown copy has a photo row\'s photo once, not its blurred ground', () => {
  const md = toMarkdown('<main><h1>Cá la hán</h1><ul><li><a href="https://x/a.webp"><img src="https://x/a-480.webp" alt="Cá la hán"><img src="https://x/a-480.webp" alt="" aria-hidden="true"></a></li></ul></main>')
  expect(md).toContain('![Cá la hán](https://x/a-480.webp)')
  expect(md).not.toContain('![](')
})

test('a Markdown copy prefers data-full-description over a clipped search snippet', () => {
  const full = 'Điều khiển đèn thủy sinh Chihiros qua Bluetooth trên Chrome: đặt lịch bật tắt có sáng dần, tối dần, chỉnh độ sáng từng màu, lịch mẫu cho bể mới và bể bị rêu.'
  const clipped = 'Điều khiển đèn thủy sinh Chihiros qua Bluetooth trên Chrome: đặt lịch bật tắt'
  const md = toMarkdown(`<html lang="vi"><head>
    <title>Đèn Chihiros — AquaTome</title>
    <meta name="description" content="${clipped}" data-full-description="${full}">
    <link rel="canonical" href="https://aquatome.com/cong-cu/den-chihiros/">
  </head><body><main><h1>Đèn Chihiros</h1></main></body></html>`)
  expect(md).toContain(`description: ${JSON.stringify(full)}\n`)
  const unclipped = toMarkdown(`<html lang="vi"><head>
    <title>Bể của tôi — AquaTome</title>
    <meta name="description" content="Sổ bể cá miễn phí.">
  </head><body><main><h1>Bể của tôi</h1></main></body></html>`)
  expect(unclipped).toContain('description: "Sổ bể cá miễn phí."\n')
})

test('a Markdown copy names its language and links its citations back to the canonical page', () => {
  const canonical = 'https://aquatome.com/id/ikan/neon/'
  const md = toMarkdown(`<html lang="id"><head><title>Ikan neon</title><link rel="canonical" href="${canonical}"></head>
    <body><main><h1>Ikan neon</h1><nav>Pilih bahasa</nav><p>Paracheirodon innesi</p>
    <p>[<a href="#nguon-1">1</a>]</p><details><summary>Sumber</summary>
    <ol><li id="nguon-1"><a href="https://example.com/fish/neon">Fish reference</a></li></ol>
    </details></main></body></html>`)
  expect(md).toContain(`url: "${canonical}"\nlang: "id"\n`)
  expect(md).toContain('# Ikan neon\n\nParacheirodon innesi')
  expect(md).toContain(`[1](${canonical}#nguon-1)`)
  expect(md).toContain('[Fish reference](https://example.com/fish/neon)')
  expect(md).not.toContain('Pilih bahasa')
})

test('llms.txt lists the four served languages, their localized entry points and all six standalone tools', () => {
  const site = 'https://aquatome.com'
  const out = llmsTxt(site)
  const languages = out.split('\n## Languages\n')[1]?.split('\n## ')[0] ?? ''
  const lines = languages.split('\n').filter(line => line.startsWith('- '))
  const expected = [
    ['Tiếng Việt', '/', '/ca/', '/cay/', '/huong-dan/', '/thiet-bi/', '/cong-cu/', '/thuat-ngu/'],
    ['Bahasa Indonesia', '/id/', '/id/ikan/', '/id/tanaman/', '/id/panduan/', '/id/peralatan/', '/id/alat/', '/id/istilah/'],
    ['ภาษาไทย', '/th/', '/th/fish/', '/th/plants/', '/th/guides/', '/th/equipment/', '/th/tools/', '/th/glossary/'],
    ['Bahasa Melayu', '/ms/', '/ms/ikan/', '/ms/tumbuhan/', '/ms/panduan/', '/ms/peralatan/', '/ms/alat/', '/ms/istilah/'],
  ]
  expect(lines.map(line => Array.from(line.matchAll(/\[([^\]]+)\]\(([^)]+)\)/g), match => match[2]))).toEqual(
    expected.map(([, ...paths]) => paths.map(path => site + path)),
  )
  expected.forEach(([name], i) => expect(lines[i]).toContain(`[${name}](`))
  const sections = out.split('\n## Vietnamese sections and tools\n')[1]?.split('\n## ')[0] ?? ''
  for (const path of ['/video/', '/cong-cu/nhan-dien-ca/', '/cong-cu/nuoi-chung/', '/cong-cu/the-tich-be/', '/cong-cu/du-toan-be/', '/cong-cu/den-chihiros/', '/cong-cu/be-cua-toi/']) {
    expect(sections, path).toContain(`(${site}${path})`)
  }
})

test('the agent skill, skills index and OpenAPI cover all four served languages and Markdown front matter', () => {
  const site = 'https://aquatome.com/'
  const md = skillMd(site)
  expect(md).toContain('`ca-neon-xanh` for cá neon xanh, the neon tetra Paracheirodon innesi')
  for (const needle of [
    'Vietnamese, Indonesian, Thai and Malay',
    'https://aquatome.com/ca/',
    'https://aquatome.com/cay/',
    'https://aquatome.com/cong-cu/nuoi-chung/',
    'https://aquatome.com/id/ikan/',
    'https://aquatome.com/id/tanaman/',
    'https://aquatome.com/id/alat/kecocokan-ikan/',
    'https://aquatome.com/th/fish/',
    'https://aquatome.com/th/plants/',
    'https://aquatome.com/th/tools/tank-mates/',
    'https://aquatome.com/ms/ikan/',
    'https://aquatome.com/ms/tumbuhan/',
    'https://aquatome.com/ms/alat/rakan-setangki/',
    '`url`',
    '`lang`',
    "that language's own species slug",
  ]) {
    expect(md, needle).toContain(needle)
  }
  const index = skillsIndex(site)
  expect(index.skills[0]!.description).toContain('Vietnamese, Indonesian, Thai and Malay')
  expect(index.skills[0]!.digest).toBe(sha256(md))
  const api = openApi(site)
  expect(api.info.description).toContain('Vietnamese, Indonesian, Thai and Malay')
  expect(api.paths['/{path}/'].get.summary).toContain('Vietnamese, Indonesian, Thai or Malay')
  expect(api.paths['/.well-known/agent-skills/index.json']).toBeDefined()
})

test('a Markdown copy separates fact-card conflict notes, care-needs rows and trust legends', () => {
  const md = toMarkdown(`<html lang="vi"><head><link rel="canonical" href="https://aquatome.com/ca/ca-neon-vua/"></head><body><main>
    <h1>Cá neon vua</h1>
    <dl class="keyfacts">
      <div><dt>Độ khó<span class="mark" title="Các nguồn ghi khác nhau"><span class="visually-hidden">Các nguồn ghi khác nhau</span></span></dt><dd>Dễ</dd></div>
    </dl>
    <div class="datacard">
      <dl class="card">
        <div><dt><a class="gl" href="/gioi-thieu/bang-du-lieu/#kich-thuoc">Kích thước</a><span class="mark" title="Các nguồn ghi khác nhau"><span class="visually-hidden">Các nguồn ghi khác nhau</span></span></dt><dd>3,5 cm</dd></div>
        <div><dt><a class="gl" href="/gioi-thieu/bang-du-lieu/#do-kho">Độ khó</a></dt><dd>
          <details class="why">
            <summary>Dễ <span class="n">2/8</span> <span class="q">Vì sao?</span></summary>
            <div class="needs">
              <ul>
                <li data-need="space" data-level="easy"><span class="nm">Không gian</span><span class="lv easy">Dễ</span><span class="fx">bể từ 60 cm, cá dài 3,5 cm</span></li>
                <li data-need="water" data-level="easy"><span class="nm">Nước</span><span class="lv easy">Dễ</span><span class="fx">pH 3,5–7,5, 1–12 dGH</span></li>
              </ul>
            </div>
          </details>
        </dd></div>
      </dl>
      <details class="trust">
        <summary><span class="label">Nguồn và độ tin cậy</span><span class="legend" aria-hidden="true"><span class="mark"></span>Các nguồn ghi khác nhau</span></summary>
        <dl class="by">
          <div><dt>Kích thước<span class="mark" aria-hidden="true"></span></dt><dd><ul><li>Seriously Fish: 3,5 cm</li></ul></dd></div>
        </dl>
      </details>
    </div>
    <p>Lưu ý <span class="mark">không đổi</span> trong đoạn văn.</p>
  </main></body></html>`)!
  expect(md).toContain('**Độ khó (Các nguồn ghi khác nhau):** Dễ')
  expect(md).toContain('**[Độ khó](https://aquatome.com/gioi-thieu/bang-du-lieu/#do-kho):** Dễ 2/8')
  expect(md).not.toContain('Vì sao?')
  expect(md).toContain('**[Kích thước](https://aquatome.com/gioi-thieu/bang-du-lieu/#kich-thuoc) (Các nguồn ghi khác nhau):** 3,5 cm')
  expect(md).toContain('**Không gian:** Dễ — bể từ 60 cm, cá dài 3,5 cm')
  expect(md).toContain('**Nước:** Dễ — pH 3,5–7,5, 1–12 dGH')
  expect(md).toContain('Nguồn và độ tin cậy — Các nguồn ghi khác nhau')
  expect(md).toContain('**Kích thước:**')
  expect(md).toContain('Lưu ý không đổi trong đoạn văn.')
  expect(md).not.toContain('Lưu ý (không đổi)')
  expect(md).not.toContain('Độ khóCác nguồn')
  expect(md).not.toContain('Kích thước](https://aquatome.com/gioi-thieu/bang-du-lieu/#kich-thuoc)Các nguồn')
  expect(md).not.toContain('Không gianDễ')
  expect(md).not.toContain('tin cậyCác nguồn')
  expect(md).not.toContain('Kích thước ()')
})

test('a Markdown copy keeps every definition in a multi-dd definition list', () => {
  const md = toMarkdown(`<main>
    <h1>Đèn mẫu</h1>
    <dl class="differ">
      <dt>Độ sáng</dt>
      <dd>Đủ mạnh cho cây thảm.</dd>
      <dd>Cần giảm công suất với bể nông.</dd>
    </dl>
    <dl class="facts"><div><dt>Công suất</dt><dd>33 W</dd></div></dl>
  </main>`)!
  expect(md).toContain('**Độ sáng:**')
  expect(md).toContain('Đủ mạnh cho cây thảm.')
  expect(md).toContain('Cần giảm công suất với bể nông.')
  expect(md).toMatch(/^-\s+\*\*Công suất:\*\* 33 W$/m)
})

test('a Markdown copy strips decorative link thumbnails, separates companion avoid reasons and keeps gallery images', () => {
  const md = toMarkdown(`<html lang="vi"><head><link rel="canonical" href="https://aquatome.com/ca/ca-neon-vua/"></head><body><main>
    <section class="mates">
      <div class="row">
        <h4>Hợp với</h4>
        <ul><li><a href="/ca/ca-neon-xanh/"><img src="https://media.aquatome.com/a.webp" alt="" width="32" height="32" /><span class="nm">Cá neon xanh</span></a></li></ul>
      </div>
      <div class="row avoid">
        <h4>Tránh</h4>
        <ul><li><a href="/ca/ca-betta/"><img src="https://media.aquatome.com/b.webp" alt="" width="32" height="32" /><span class="nm">Cá betta (cá xiêm)<span class="why" data-reason="aggressive">Hung dữ, thường phải nuôi riêng</span></span></a></li></ul>
      </div>
    </section>
    <ul><li><a href="https://media.aquatome.com/full.webp"><img src="https://media.aquatome.com/thumb.webp" alt="Đàn cá neon vua" /></a></li></ul>
  </main></body></html>`)!
  expect(md).toContain('[Cá neon xanh](https://aquatome.com/ca/ca-neon-xanh/)')
  expect(md).toContain('[Cá betta (cá xiêm)](https://aquatome.com/ca/ca-betta/) — Hung dữ, thường phải nuôi riêng')
  expect(md).toContain('[![Đàn cá neon vua](https://media.aquatome.com/thumb.webp)](https://media.aquatome.com/full.webp)')
  expect(md).not.toContain('![](https://media.aquatome.com/')
  expect(md).not.toContain('cá xiêm)Hung dữ')
})

test('a Markdown copy separates structured list cards, price rows, video episodes and chip links without nested bullets', () => {
  const md = toMarkdown(`<html lang="vi"><head><link rel="canonical" href="https://aquatome.com/"></head><body><main>
    <ol class="steps">
      <li><a href="/ca/?difficultyMax=3&amp;tankCm=60"><span class="n">1</span><b>Chọn cá hợp bể <span class="go" aria-hidden="true">→</span></b><span class="t">Giữ pH &lt; 7 &amp; chọn loài dễ nuôi.</span></a></li>
    </ol>
    <ul class="tools">
      <li><a href="/cong-cu/nuoi-chung/"><span class="tx"><strong>Nuôi chung</strong><span>Kiểm tra cá có hợp bể không.</span></span></a></li>
    </ul>
    <ul class="equip">
      <li><a href="/thiet-bi/den/"><b>Đèn</b><span>Đèn LED dịu · Đèn cây</span></a></li>
    </ul>
    <section class="prices">
      <ul>
        <li><a href="https://shop.example/1">Thủy Sinh 365</a><span class="v">WRGB 2 30 cm</span><span class="p">2.100.000 ₫</span></li>
        <li><a href="https://shop.example/2">Shop B</a><span class="p">1.900.000 ₫</span></li>
      </ul>
    </section>
    <ol class="parts">
      <li><a href="/huong-dan/v1/"><span class="n">1</span><span class="img"><img src="https://media.aquatome.com/v1.webp" alt="" /><span class="cover">Bể 20L</span><span class="dur">26:38</span></span><span class="txt"><strong>Set bể nano 20 lít</strong><small>Set bể</small><span class="first">Vừa đẹp cho một đàn tép.</span></span></a></li>
    </ol>
    <section class="used">
      <ul class="rows">
        <li><a href="/ca/ca-neon-vua/"><span class="pic"><img src="https://media.aquatome.com/n.webp" alt="" /></span><span class="words"><span class="name">Cá neon vua</span><span class="sub sci">Paracheirodon axelrodi</span></span></a></li>
      </ul>
    </section>
    <p class="picks">Đã tìm hiểu kỹ: <a href="/san-pham/a/">Đèn A</a><a href="/san-pham/b/">Đèn B</a></p>
    <p class="more">Hay tìm: <a href="/go/shopee/?k=a">đèn dịu</a><a href="/go/shopee/?k=b">đèn yếu</a></p>
    <section class="creators"><ul><li><strong>Chihiros</strong> <span class="n">2 video</span> <a href="/huong-dan/v1/">Video 1</a><a href="/huong-dan/v2/">Video 2</a></li></ul></section>
    <ul class="new"><li><article><a href="/huong-dan/v1/"><h3>Video mới</h3><span class="dur">▶ 8:59</span></a></article></li></ul>
    <p>Sáng đều<span class="marks"><a href="#s1">[1]</a><a href="#s2">[2]</a></span>.</p>
  </main></body></html>`)!
  expect(md).toContain('[Chọn cá hợp bể](https://aquatome.com/ca/?difficultyMax=3&tankCm=60) — Giữ pH < 7 & chọn loài dễ nuôi.')
  expect(md).toContain('[Nuôi chung](https://aquatome.com/cong-cu/nuoi-chung/) — Kiểm tra cá có hợp bể không.')
  expect(md).toContain('[Đèn](https://aquatome.com/thiet-bi/den/) — Đèn LED dịu · Đèn cây')
  expect(md).toContain('[Thủy Sinh 365](https://shop.example/1) · WRGB 2 30 cm · 2.100.000 ₫')
  expect(md).toContain('[Shop B](https://shop.example/2) · 1.900.000 ₫')
  expect(md).toContain('[Set bể nano 20 lít](https://aquatome.com/huong-dan/v1/) · 26:38 · Set bể — Vừa đẹp cho một đàn tép.')
  expect(md).toContain('[Cá neon vua](https://aquatome.com/ca/ca-neon-vua/) · Paracheirodon axelrodi')
  expect(md).toContain('[Đèn A](https://aquatome.com/san-pham/a/) · [Đèn B](https://aquatome.com/san-pham/b/)')
  expect(md).toContain('[đèn dịu](https://aquatome.com/go/shopee/?k=a) · [đèn yếu](https://aquatome.com/go/shopee/?k=b)')
  expect(md).toContain('[Video 1](https://aquatome.com/huong-dan/v1/) · [Video 2](https://aquatome.com/huong-dan/v2/)')
  expect(md).toMatch(/^-\s+\[Video mới\]\(https:\/\/aquatome\.com\/huong-dan\/v1\/\) · ▶ 8:59$/m)
  expect(md).not.toMatch(/^-\s+-\s+\[/m)
  expect(md).not.toContain('![](https://media.aquatome.com/')
  expect(md).toContain('[\\[1\\]](https://aquatome.com/#s1)[\\[2\\]](https://aquatome.com/#s2)')
})

test('a Markdown copy strips disclosure toggles, empty details and modal chrome, formats glossary kinds, and keeps video chapters', () => {
  const md = toMarkdown(`<html lang="vi"><head><link rel="canonical" href="https://aquatome.com/thuat-ngu/lua/"></head><body><main>
    <h1>Lũa</h1>
    <p><a href="/kham-pha/muc-luc/">Mục lục</a></p>
    <details class="fbox" open><summary>Lọc theo bể và nước</summary><form><input name="q" /><button type="submit">Lọc</button></form></details>
    <details class="full" open>
      <summary><span class="label">Xem đủ bảng</span><svg viewBox="0 0 16 16"></svg></summary>
      <dl class="card"><div><dt>pH</dt><dd>5,5–7,5</dd></div></dl>
    </details>
    <details class="chapters">
      <summary>Các đoạn trong video (2)</summary>
      <ol>
        <li><button type="button" data-t="0"><span class="t">0:00</span> Giới thiệu</button></li>
        <li><button type="button" data-t="91"><span class="t">1:31</span> Giờ thay nước hợp lý</button></li>
      </ol>
    </details>
    <section class="kinds">
      <h2 id="cac-loai-lua">Các loại lũa</h2>
      <ul class="k-cards">
        <li><a class="k-card" href="#loai-lua-cholla"><span class="k-pic"><img src="https://media.aquatome.com/cholla.webp" alt="Ảnh lũa cholla" /></span><span class="k-name">Lũa cholla</span><span class="k-aka">cholla wood</span><span class="k-line">Thân chết của xương rồng.</span></a></li>
      </ul>
      <ul class="k-words">
        <li><a class="k-card" href="#loai-lua-bonsai"><span class="k-name">Lũa bonsai</span><span class="k-line">Khúc gốc dáng cây bonsai.</span></a></li>
      </ul>
      <dialog class="k-view" id="loai-lua-cholla">
        <div class="kv-bar"><span class="kv-n">1 / 2</span><a class="kv-x" href="#cac-loai-lua" aria-label="Đóng"><svg viewBox="0 0 24 24"></svg></a></div>
        <div class="kv-body">
          <h3>Lũa cholla</h3>
          <div class="kv-text"><p>Lũa nhẹ, nhiều lỗ, tép thích ẩn nấp.</p></div>
        </div>
        <nav class="kv-step"><a href="#loai-lua-bonsai">Lũa bonsai ›</a></nav>
      </dialog>
    </section>
    <details class="all">
      <summary>Gợi ý mua hay gặp (24)</summary>
      <section class="kit"><h3>Gợi ý mua</h3><a href="/go/shopee/?k=loc">Lọc</a></section>
    </details>
    <section class="refs" id="nguon">
      <details>
        <summary><h2 id="nguon-h">Nguồn</h2> <span class="n">3 nguồn và tài liệu tham khảo</span><svg viewBox="0 0 16 16"></svg></summary>
        <ol><li id="nguon-1"><a href="https://example.com/a">Nguồn A</a></li></ol>
      </details>
    </section>
    <section class="refs">
      <h2>Nguồn tham khảo</h2>
      <ol><li><a href="https://example.com/1">Ref 1</a></li></ol>
      <details>
        <summary>Xem cả 7 nguồn</summary>
        <ol start="6"><li><a href="https://example.com/6">Ref 6</a></li></ol>
      </details>
    </section>
  </main></body></html>`)!
  expect(md).toContain('[Mục lục](https://aquatome.com/kham-pha/muc-luc/)')
  expect(md).not.toContain('Lọc theo bể và nước')
  expect(md).not.toContain('Xem đủ bảng')
  expect(md).toContain('**pH:** 5,5–7,5')
  expect(md).toContain('Các đoạn trong video (2)')
  expect(md).toContain('0:00 Giới thiệu')
  expect(md).toContain('1:31 Giờ thay nước hợp lý')
  expect(md).toContain('[Lũa cholla](https://aquatome.com/thuat-ngu/lua/#loai-lua-cholla) (cholla wood) — Thân chết của xương rồng.')
  expect(md).toContain('[Lũa bonsai](https://aquatome.com/thuat-ngu/lua/#loai-lua-bonsai) — Khúc gốc dáng cây bonsai.')
  expect(md).not.toContain('Lũa chollacholla wood')
  expect(md).not.toContain('![Ảnh lũa cholla]')
  expect(md).not.toContain('1 / 2')
  expect(md).not.toContain('[](https://aquatome.com/thuat-ngu/lua/#cac-loai-lua)')
  expect(md).toContain('### Lũa cholla')
  expect(md).toContain('Lũa nhẹ, nhiều lỗ, tép thích ẩn nấp.')
  expect(md).not.toContain('Gợi ý mua hay gặp')
  expect(md).toContain('## Nguồn')
  expect(md).toContain('[Nguồn A](https://example.com/a)')
  expect(md).not.toContain('3 nguồn và tài liệu tham khảo')
  expect(md).not.toContain('Xem cả 7 nguồn')
  expect(md).toContain('[Ref 6](https://example.com/6)')
})
