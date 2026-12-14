import { readFileSync } from 'node:fs'
import { LANG, OTHER_LANGS } from '@aq/schema/langs'
import { expect, test } from 'vitest'
import { toMarkdown } from '../scripts/markdown'
import { llmsTxt, skillMd } from '../src/lib/agents'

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
  for (const tool of ['/cong-cu/nhan-dien-ca/', '/cong-cu/nuoi-chung/', '/cong-cu/the-tich-be/', '/cong-cu/du-toan-be/', '/cong-cu/den-chihiros/', '/cong-cu/be-cua-toi/']) {
    expect(sections, tool).toContain(`(${site}${tool})`)
  }
})

test('the agent skill identifies the neon tetra at its existing address', () => {
  expect(skillMd('https://aquatome.com/')).toContain('`ca-neon-xanh` for cá neon xanh, the neon tetra Paracheirodon innesi')
})
