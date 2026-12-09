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

test('llms.txt lists the four served languages and their localized public entry points', () => {
  const site = 'https://aquatome.com'
  const out = llmsTxt(site)
  const languages = out.split('\n## Languages\n')[1]?.split('\n## ')[0] ?? ''
  const lines = languages.split('\n').filter(line => line.startsWith('- '))
  const expected = [
    ['Tiếng Việt', '/', '/ca/', '/cay/', '/huong-dan/', '/cong-cu/'],
    ['Bahasa Indonesia', '/id/', '/id/ikan/', '/id/tanaman/', '/id/panduan/', '/id/alat/'],
    ['ภาษาไทย', '/th/', '/th/fish/', '/th/plants/', '/th/guides/', '/th/tools/'],
    ['Bahasa Melayu', '/ms/', '/ms/ikan/', '/ms/tumbuhan/', '/ms/panduan/', '/ms/alat/'],
  ]
  expect(lines.map(line => Array.from(line.matchAll(/\[([^\]]+)\]\(([^)]+)\)/g), match => match[2]))).toEqual(
    expected.map(([, ...paths]) => paths.map(path => site + path)),
  )
  expected.forEach(([name], i) => expect(lines[i]).toContain(`[${name}](`))
})

test('the agent skill identifies the neon tetra at its existing address', () => {
  expect(skillMd('https://aquatome.com/')).toContain('`ca-neon-xanh` for cá neon xanh, the neon tetra Paracheirodon innesi')
})
