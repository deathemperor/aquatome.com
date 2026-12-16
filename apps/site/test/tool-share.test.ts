import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { toMarkdown } from '../scripts/markdown'
import { DEFAULT_TANK, tankMatesSearch } from '../src/scripts/tool-share'

test('tankMatesSearch keeps default tank URLs clean and syncs non-default dimensions and filter flow', () => {
  const fish = [{ slug: 'ca-neon-vua', count: 10 }, { slug: 'ca-dia', count: 6 }]
  expect(tankMatesSearch('', [], DEFAULT_TANK)).toBe('')
  expect(tankMatesSearch('', fish, DEFAULT_TANK)).toBe('?ca=ca-neon-vua:10,ca-dia:6')
  expect(tankMatesSearch('?ca=ca-neon-vua:10&l=80&w=35&h=40', fish, DEFAULT_TANK)).toBe('?ca=ca-neon-vua:10,ca-dia:6')
  expect(tankMatesSearch('', fish, { l: 100, w: 40, h: 45 })).toBe('?ca=ca-neon-vua:10,ca-dia:6&l=100&w=40&h=45')
  expect(tankMatesSearch('', fish, { l: 100, w: 40, h: 45, flow: 800 })).toBe('?ca=ca-neon-vua:10,ca-dia:6&l=100&w=40&h=45&flow=800')
  expect(tankMatesSearch('', fish, { ...DEFAULT_TANK, flow: 600 })).toBe('?ca=ca-neon-vua:10,ca-dia:6&flow=600')
  expect(tankMatesSearch('?l=100&w=40&h=45', [], { l: 100, w: 40, h: 45 })).toBe('?l=100&w=40&h=45')
  expect(tankMatesSearch('?ca=old:1&utm_source=forum', fish, { l: 90, w: 45, h: 45 })).toBe('?ca=ca-neon-vua:10,ca-dia:6&l=90&w=45&h=45&utm_source=forum')
  expect(tankMatesSearch('', fish, { l: Number.NaN, w: 0, h: -5, flow: 0 })).toBe('?ca=ca-neon-vua:10,ca-dia:6')
  expect(tankMatesSearch('', fish, { l: 0, w: 45, h: 36, flow: Number.NaN })).toBe('?ca=ca-neon-vua:10,ca-dia:6&w=45&h=36')
})

test('all three shareable calculator pages wire CopyLink, only fish-mates and tank-size opt into lazy shareImage, and Markdown stays free of button chrome', () => {
  for (const file of ['nuoi-chung.astro', 'the-tich-be.astro', 'du-toan-be.astro']) {
    const src = readFileSync(new URL(`../src/pages/cong-cu/${file}`, import.meta.url), 'utf8')
    expect(src, file).toContain('<CopyLink')
    expect(src, file).toContain('initCopyLink')
    if (file === 'du-toan-be.astro') {
      expect(src, file).not.toContain('shareImage')
      expect(src, file).not.toContain('setup-share-card')
    } else {
      expect(src, file).toMatch(/<CopyLink[^>]*\bshareImage\b/)
      expect(src, file).toContain('initShareImage')
      // Lazy-loaded on click via dynamic import only (never a static top-level import).
      expect(src, file).toContain("import('../../scripts/setup-share-card')")
      expect(src, file).not.toMatch(/^\s*import\s+[^('"]*['"]\.\.\/\.\.\/scripts\/setup-share-card['"]/m)
    }
  }
  const md = toMarkdown(`<main><h1>Bể bao nhiêu lít?</h1><p>64,8 lít</p>
    <div class="copy-link"><button type="button" data-copy-link><span>Chép link</span></button><button type="button" data-share-image><span>Lưu ảnh</span></button><span class="copied" role="status"></span></div>
  </main>`)
  expect(md).toBe('# Bể bao nhiêu lít?\n\n64,8 lít\n')
})
