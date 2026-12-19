import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { robotsTxt } from '../src/lib/seo'
import { createHash } from 'node:crypto'
import { parse } from 'node-html-parser'
import { DIST, page, sitemapText } from './dist'
import { missingAddresses, unlinkedSitemapPages } from '../scripts/check-addresses'
import { VI_SECTIONS } from '../worker/paths'
import { LANGS } from '@aq/schema/langs'
import { APP_PAGES, APP_STATE } from '../src/lib/app'
import { getContent } from '../src/lib/content'
import { OFF_LIST_GROUPS } from '../src/lib/format'
import { localizePath } from '../src/lib/i18n'
import { sitemapEntries } from '../src/lib/sitemap'
import { CATALOGUE_PATH } from '../src/lib/catalogue'

const htmlFiles = (dir: string): string[] =>
  readdirSync(dir).flatMap(f => { const p = join(dir, f); return statSync(p).isDirectory() ? htmlFiles(p) : p.endsWith('.html') ? [p] : [] })
/** A language's built pages: Vietnamese ones are the home page and its sections, at the root. */
const langFiles = (l: string) => (l === 'vi' ? [join(DIST, 'index.html'), ...VI_SECTIONS.flatMap(s => (existsSync(join(DIST, s)) ? htmlFiles(join(DIST, s)) : []))] : existsSync(join(DIST, l)) ? htmlFiles(join(DIST, l)) : [])

test('every vi page has exactly one canonical and a vi hreflang', () => {
  const files = langFiles('vi')
  expect(files.length).toBeGreaterThan(50)
  for (const f of files) {
    const html = readFileSync(f, 'utf8')
    expect(html.match(/rel="canonical"/g)?.length, f).toBe(1)
    expect(html, f).toContain('hreflang="vi"')
  }
})
test('every page has one non-empty h1', () => {
  // Every language's pages (not the redirects: /go/…).
  const bad = LANGS.flatMap(langFiles).filter(f => {
    const h1 = readFileSync(f, 'utf8').match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/g) ?? []
    return h1.length !== 1 || !h1[0]!.replace(/<[^>]+>/g, '').trim()
  })
  expect(bad.map(f => f.slice(DIST.length))).toEqual([])
})

test('search descriptions fit 160 characters in all served languages', () => {
  for (const file of LANGS.flatMap(langFiles)) {
    const dom = parse(readFileSync(file, 'utf8'))
    const description = dom.querySelector('meta[name="description"]')?.getAttribute('content')
    if (description) expect([...description].length, file).toBeLessThanOrEqual(160)
  }
})

test('sitemap lists indexable pages and omits noindex ones', () => {
  const xml = sitemapText()
  expect(xml).toContain('/ca/ca-neon-vua/')
  expect(xml).not.toContain('/ca/ca-boraras-do/')
})

test('the Vietnamese Fish ID tool is in the canonical manifest used by IndexNow', async () => {
  const { readIndexNowManifest } = await import('../scripts/indexnow.mjs')
  const path = '/cong-cu/nhan-dien-ca/'
  const canonical = page(path).dom.querySelector('link[rel="canonical"]')?.getAttribute('href')
  expect(canonical).toBeDefined()
  const url = new URL(canonical!)
  expect(url.pathname).toBe(path)
  expect(readIndexNowManifest(DIST, url.origin)[url.href]).toMatch(/^[a-f0-9]{64}$/)
})

test('the sitemap lists the fish groups offered to search in each language', async () => {
  const entries = await sitemapEntries()
  const paths = new Set(entries.filter(e => e.kind === 'other').map(e => e.path))
  for (const lang of LANGS) {
    const content = await getContent(lang)
    for (const group of OFF_LIST_GROUPS) expect(paths.has(localizePath(lang, `/vi/nhom/${group}/`))).toBe(false)
    for (const group of new Set(content.species.map(s => s.group))) {
      const path = localizePath(lang, `/vi/nhom/${group}/`)
      expect(paths.has(path), path).toBe(!OFF_LIST_GROUPS.includes(group))
    }
  }
  expect(paths.has('/phan-loai/')).toBe(true)
  expect(paths.has('/nguon-goc/')).toBe(true)
})
const sheet = (kind: string) => readFileSync(join(DIST, `sitemap-${kind}.xml`), 'utf8')
const dateIn = (xml: string, path: string) => new RegExp(`<loc>https?://[^/]+${path}</loc>(?:<lastmod>([^<]+)</lastmod>)?`).exec(xml)

test('/sitemap.xml is the index of one sitemap per kind of page, and a page is in one of them, once', () => {
  const index = readFileSync(join(DIST, 'sitemap.xml'), 'utf8')
  expect(index).toContain('<sitemapindex')
  expect(index).not.toContain('<urlset')
  const kinds = [...index.matchAll(/\/sitemap-([a-z-]+)\.xml<\/loc>/g)].map(m => m[1])
  expect(kinds).toEqual(expect.arrayContaining(['fish', 'plants', 'guides', 'videos', 'glossary', 'equipment', 'products', 'other']))
  // The photo pages' two went with the pages on 18 Nov: an album opens over its fish's or plant's page.
  expect(kinds.filter(k => k!.endsWith('photos'))).toEqual([])
  const locs = [...sitemapText().matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1])
  expect(locs.length).toBeGreaterThan(30)
  expect(locs.filter((l, i) => locs.indexOf(l) !== i)).toEqual([])
  expect(sheet('videos')).toContain('/huong-dan/bon-phan-cho-cay-thuy-sinh/</loc>')
  expect(sheet('guides')).not.toContain('/huong-dan/bon-phan-cho-cay-thuy-sinh/</loc>')
  expect(sheet('guides')).toContain('/huong-dan/setup-be-thuy-sinh-dau-tien/</loc>')
})

// Live checks of 14 Nov: the sitemap listed a plant's photo page the build never made (test/photo-pages.test.ts). The
// build stops on it (scripts/check-addresses.ts); this holds the fixture build to it too.
test('every page a sitemap lists, and every redirect target, is a page the build wrote', () => {
  expect(sitemapText().match(/<loc>/g)!.length).toBeGreaterThan(30)
  expect(missingAddresses(DIST)).toEqual({ sitemap: [], redirects: [] })
})

test('every sitemap address has an ordinary link from the HTML catalogue', () => {
  expect(unlinkedSitemapPages(DIST)).toEqual([])
})

test('the fish list links to the HTML catalogue in its page content in every language', () => {
  for (const lang of LANGS) {
    const path = localizePath(lang, '/vi/ca/')
    const link = page(path).dom.querySelector(`main a[href="${CATALOGUE_PATH}"]`)
    expect(link?.text.trim(), path).toBeTruthy()
  }
})

// The dates are the fixture's page-dates.json, all in the past: a page's own files, the latest of them.
test('a page\'s last-changed date is the latest of its own files, never the build\'s; a page with no files of its own has none', () => {
  expect(dateIn(sheet('fish'), '/ca/ca-neon-vua/')?.[1], 'entity, vi and summary: the summary is the latest').toBe('2026-11-04')
  expect(dateIn(sheet('guides'), '/huong-dan/setup-be-thuy-sinh-dau-tien/')?.[1]).toBe('2026-10-31')
  const tools = dateIn(sheet('other'), '/cong-cu/')
  expect(tools, 'the tools page is listed').not.toBeNull()
  expect(tools?.[1], 'a fixed page').toBeUndefined()
  const dates = new Set([...sitemapText().matchAll(/<lastmod>([^<]+)<\/lastmod>/g)].map(m => m[1]))
  // (2026-11-03 was a photo page's: its gallery and names. The photo pages went on 18 Nov.)
  expect([...dates].sort()).toEqual(['2026-10-31', '2026-11-04'])
})

test('robots: named search crawlers share the public rules, staging blocks everything', () => {
  const publicRules = ['Content-Signal: ai-train=no, search=yes, ai-input=yes', 'Allow: /', 'Disallow: /go/']
  expect(robotsTxt(false, 'https://example.com')).toBe([
    'User-agent: *', ...publicRules, '',
    'User-agent: Claude-SearchBot', 'User-agent: DuckAssistBot',
    'User-agent: OAI-SearchBot', 'User-agent: PerplexityBot', ...publicRules, '',
    'Sitemap: https://example.com/sitemap.xml', '',
  ].join('\n'))
  expect(robotsTxt(true, 'https://x.huuloc.com')).toBe('User-agent: *\nDisallow: /\n')
  expect(readFileSync(join(DIST, 'robots.txt'), 'utf8')).toContain('Sitemap:')
})

test('only the content-hashed Astro directory gets immutable caching', () => {
  const rules = readFileSync(new URL('../public/_headers', import.meta.url), 'utf8').trim().split(/\r?\n\r?\n/)
  expect(rules.filter(rule => /\bimmutable\b/.test(rule))).toEqual([
    '/_astro/*\n  Cache-Control: public, max-age=31536000, immutable',
  ])
})

test('the immutable Astro directory is reserved for generated files', () => {
  expect(existsSync(new URL('../public/_astro', import.meta.url)), 'public/_astro would bypass content hashing').toBe(false)
})

test('every file in the Astro asset directory has a content hash in its name', () => {
  const files = readdirSync(join(DIST, '_astro'), { recursive: true, withFileTypes: true }).filter(file => file.isFile())
  expect(files.length).toBeGreaterThan(0)
  expect(files.map(f => f.name).filter(name => !/[.-][A-Za-z0-9_-]{8}\.[a-z0-9]+$/i.test(name))).toEqual([])
})
test('search index is built and a page whose name has đ carries it with d, for who types "cá dĩa" or "ca dia"', () => {
  expect(existsSync(join(DIST, 'pagefind', 'pagefind.js'))).toBe(true)
  const { dom } = page('/ca/ca-dia/')
  expect(dom.querySelector('main[data-pagefind-body]')).not.toBeNull()
  // Searched (Pagefind metadata), never shown in a result's excerpt.
  expect(dom.querySelector('h1[data-pagefind-meta="aka[data-aka]"]')?.getAttribute('data-aka')).toContain('Cá dĩa')
  expect(() => page('/tim-kiem/')).not.toThrow()
})
test('search leaves out reference lists, old names and other names lists', () => {
  const { dom } = page('/ca/ca-neon-xanh/')
  for (const sel of ['section[data-section="references"]', 'section.refs', 'p.alt']) expect(dom.querySelector(sel)?.closest('[data-pagefind-ignore]'), sel).not.toBeNull()
  expect(page('/ca/ca-neon-vua/').dom.querySelector('p.redirected')?.hasAttribute('data-pagefind-ignore')).toBe(true)
})
test('sitemap omits noindex glossary terms', () => {
  expect(sitemapText()).not.toContain('/thuat-ngu/gh/')
})
test('AdSense: ads.txt, account meta, and a loader that waits for the reader\'s first scroll, tap or key', () => {
  expect(readFileSync(join(DIST, 'ads.txt'), 'utf8')).toBe('google.com, pub-3032018142512489, DIRECT, f08c47fec0942fa0\n')
  const { dom } = page('/ca/')
  expect(dom.querySelector('meta[name="google-adsense-account"]')?.getAttribute('content')).toBe('ca-pub-3032018142512489')
  // Not fetched with the page (Google's test cookie is a third-party cookie)…
  expect(dom.querySelector('script[src*="googlesyndication"]')).toBeNull()
  // …but on the first interaction.
  const loader = dom.querySelector('script[data-ads]')?.text ?? ''
  expect(loader).toContain('adsbygoogle.js?client=ca-pub-3032018142512489')
  for (const e of ['scroll', 'pointerdown', 'keydown']) expect(loader).toContain(`'${e}'`)
  // Only the page's own scroll counts: a strip that scrolls itself while loading (scroll-snap) must not load ads.
  const on: { type: string; capture: boolean; fn: () => void }[] = [], off: typeof on = [], head: unknown[] = []
  const capture = (o: unknown) => typeof o === 'boolean' ? o : !!(o as { capture?: boolean })?.capture
  new Function('addEventListener', 'removeEventListener', 'document', loader)(
    (type: string, fn: () => void, o: unknown) => on.push({ type, fn, capture: capture(o) }),
    (type: string, fn: () => void, o: unknown) => off.push({ type, fn, capture: capture(o) }),
    { createElement: () => ({}), head: { appendChild: (s: unknown) => head.push(s) } })
  expect(on.find(l => l.type === 'scroll')?.capture).toBe(false)
  on[0]!.fn()
  expect(head).toHaveLength(1)
  expect(off.map(l => `${l.type}:${l.capture}`).sort()).toEqual(on.map(l => `${l.type}:${l.capture}`).sort())
})
test('security.txt: contact, a future Expires and its canonical URL', () => {
  const txt = readFileSync(join(DIST, '.well-known', 'security.txt'), 'utf8')
  expect(txt).toContain('Contact: mailto:contact@aquatome.com\n')
  expect(txt).toMatch(/\nCanonical: https?:\/\/[^/]+\/\.well-known\/security\.txt\n/)
  expect(Date.parse(txt.match(/Expires: (\S+)/)![1]) - Date.now()).toBeGreaterThan(300 * 864e5)
})
test('markdown for agents: every page has index.md — front matter, headings, fact lines, no HTML or page chrome', () => {
  const md = readFileSync(join(DIST, 'ca', 'ca-dia', 'index.md'), 'utf8')
  expect(md).toMatch(/^---\ntitle: ".+"\ndescription: ".+"/)
  expect(md).toMatch(/^# .+/m)
  expect(md).toMatch(/^## .+/m)
  expect(md).toMatch(/^-\s+\*\*Nhiệt độ:\*\* \d/m)
  expect(md).not.toMatch(/<[a-z][^>]*>/)
  expect(md).not.toContain('Gửi bình luận')
  // Readers' photos load live: the fish's copy hasn't their section.
  expect(md).not.toContain('Ảnh bạn đọc')
  // Nor a fish's album data, which only the viewer over its page reads (GalleryStrip.astro).
  expect(readFileSync(join(DIST, 'ca', 'ca-neon-vua', 'index.html'), 'utf8')).toContain('data-album')
  expect(readFileSync(join(DIST, 'ca', 'ca-neon-vua', 'index.md'), 'utf8')).not.toMatch(/"photos":\[/)
  expect(md).not.toContain('/go/')
  expect(md).toMatch(/\]\(https?:\/\/[^)]+\)/) // links are absolute
  // The app page has none while it's the owner's (worker/app-switch.ts).
  const owners = APP_STATE === 'owner' ? APP_PAGES.map(p => join(DIST, p, 'index.html')) : []
  expect(langFiles('vi').filter(f => !owners.includes(f)).every(f => existsSync(f.replace(/\.html$/, '.md')))).toBe(true)
  // Tool pages' Markdown copies keep their full localized description and drop hidden client states.
  const chihirosMd = readFileSync(join(DIST, 'cong-cu', 'den-chihiros', 'index.md'), 'utf8')
  const chihirosFull = page('/cong-cu/den-chihiros/').dom.querySelector('meta[name="description"]')?.getAttribute('data-full-description')
  expect(chihirosFull).toBeTruthy()
  expect(chihirosMd).toContain(`description: ${JSON.stringify(chihirosFull)}\n`)
  expect(chihirosMd).not.toContain('Trình duyệt này chưa kết nối được đèn')
  expect(chihirosMd).not.toContain('Đang kết nối…')
  const myTanksMd = readFileSync(join(DIST, 'cong-cu', 'be-cua-toi', 'index.md'), 'utf8')
  expect(myTanksMd).not.toContain('Bể này vừa bị xóa ở một thẻ khác')
  expect(myTanksMd).not.toContain('Đang mở các bể đã lưu…')
  expect(myTanksMd).not.toContain('Xóa tài khoản')
  const glossaryMd = readFileSync(join(DIST, 'thuat-ngu', 'index.md'), 'utf8')
  expect(glossaryMd).not.toContain('Không thấy thuật ngữ nào.')
  // Fact cards, care-needs breakdown, companion links, product reviews/prices, video lists and hub cards stay readable.
  const galaxyMd = readFileSync(join(DIST, 'ca', 'ca-galaxy', 'index.md'), 'utf8')
  expect(galaxyMd).toContain('**Bể tối thiểu (Các nguồn ghi khác nhau):**')
  expect(galaxyMd).toContain('Nguồn và độ tin cậy — Các nguồn ghi khác nhau')
  expect(galaxyMd).not.toContain('Bể tối thiểuCác nguồn')
  expect(galaxyMd).not.toContain('tin cậyCác nguồn')
  const neonMd = readFileSync(join(DIST, 'ca', 'ca-neon-vua', 'index.md'), 'utf8')
  expect(neonMd).toMatch(/^\s*-\s+\*\*Không gian:\*\* /m)
  expect(neonMd).not.toContain('![](http')
  // Its photo row has thumbnails shown whole on their blurred ground (fish-frames.spec.ts): the photo once, with its words.
  const laHanMd = readFileSync(join(DIST, 'ca', 'ca-la-han', 'index.md'), 'utf8')
  expect(laHanMd).toMatch(/!\[[^\]]+\]\(https:[^)]*Breed4\.jpg\)/)
  expect(laHanMd).not.toContain('![](http')
  expect(neonMd).not.toContain('Xem đủ bảng')
  expect(neonMd).not.toContain('Vì sao?')
  expect(neonMd).toContain('## Nguồn')
  expect(neonMd).not.toMatch(/^\d+ nguồn(?: và tài liệu tham khảo)?$/m)
  const caMd = readFileSync(join(DIST, 'ca', 'index.md'), 'utf8')
  expect(caMd).toMatch(/^\[Mục lục\]\(https?:\/\/[^)]+\/kham-pha\/muc-luc\/\)$/m)
  expect(caMd).not.toMatch(/Lọc theo bể và nước(?! của bạn)/)
  expect(readFileSync(join(DIST, 'cay', 'index.md'), 'utf8')).not.toContain('Lọc theo bể của bạn')
  expect(readFileSync(join(DIST, 'thiet-bi', 'loc', 'index.md'), 'utf8')).not.toContain('Gợi ý mua hay gặp')
  const caDanMd = readFileSync(join(DIST, 'thuat-ngu', 'ca-dan', 'index.md'), 'utf8')
  expect(caDanMd).toMatch(/\[Cá neon\]\(https?:\/\/[^)]+\/thuat-ngu\/ca-dan\/#loai-ca-neon\) \(neon tetra\) — /)
  expect(caDanMd).toMatch(/\[Cá trân châu\]\(https?:\/\/[^)]+\/thuat-ngu\/ca-dan\/#loai-ca-tran-chau\) \(celestial pearl danio\) — /)
  expect(caDanMd).not.toContain('Cá neonneon tetra')
  expect(caDanMd).not.toContain('1 / 2')
  expect(caDanMd).not.toContain('[](http')
  const luaMd = readFileSync(join(DIST, 'thuat-ngu', 'lua', 'index.md'), 'utf8')
  expect(luaMd).not.toContain('Xem cả 7 nguồn')
  expect(luaMd).toContain('[Preparing driftwood](https://www.thesprucepets.com/driftwood)')
  const videoGuideMd = readFileSync(join(DIST, 'huong-dan', 'cach-han-che-reu-hai-trong-be-thuy-sinh', 'index.md'), 'utf8')
  expect(videoGuideMd).toContain('Các đoạn trong video (3)')
  expect(videoGuideMd).toContain('0:00 Giới thiệu')
  expect(videoGuideMd).toContain('1:31 Giờ thay nước hợp lý')
  const slimMd = readFileSync(join(DIST, 'san-pham', 'chihiros-wrgb-ii-slim', 'index.md'), 'utf8')
  expect(slimMd).toContain('Một bài review thấy gần như không nghe tiếng quạt.')
  expect(slimMd).toContain('Bài còn lại nghe rõ tiếng quạt khi chạy hết công suất trong phòng yên tĩnh.')
  const oaseMd = readFileSync(join(DIST, 'san-pham', 'oase-biomaster-350', 'index.md'), 'utf8')
  expect(oaseMd).toContain('[Shop A](https://shop-a.example/oase-350) · BioMaster 350 · 4.200.000 ₫')
  expect(oaseMd).toContain('[Shop B](https://shop-b.example/oase-350) · 4.550.000 ₫')
  const homeMd = readFileSync(join(DIST, 'index.md'), 'utf8')
  expect(homeMd).not.toMatch(/\[\*\*/)
  expect(homeMd).not.toContain('![](http')
  const toolsMd = readFileSync(join(DIST, 'cong-cu', 'index.md'), 'utf8')
  expect(toolsMd).toMatch(/^-\s+\[[^\]]+\]\(https?:\/\/[^)]+\/cong-cu\/nuoi-chung\/\) — /m)
  const videoMd = readFileSync(join(DIST, 'video', 'index.md'), 'utf8')
  expect(videoMd).not.toMatch(/^-\s+-\s+\[/m)
  const seriesMd = readFileSync(join(DIST, 'video', 'reu-hai-tu-a-den-z', 'index.md'), 'utf8')
  expect(seriesMd).not.toContain('![](http')
  expect(seriesMd).toMatch(/^1\.\s+\[[^\]]+\]\(https?:\/\/[^)]+\/huong-dan\/[^)]+\)/m)
})
test('agent discovery files: llms.txt, OpenAPI, skills index whose digest matches the SKILL.md bytes', () => {
  const llms = readFileSync(join(DIST, 'llms.txt'), 'utf8')
  expect(llms).toMatch(/^# AquaTome\n\n> /)
  const languages = llms.split('\n## Languages\n')[1]?.split('\n## ')[0] ?? ''
  const links = [...languages.matchAll(/\]\(([^)]+)\)/g)].map(m => m[1]!)
  expect(links).toHaveLength(7 * LANGS.length)
  const sections = llms.split('\n## Vietnamese sections and tools\n')[1]?.split('\n## ')[0] ?? ''
  const sectionLinks = [...sections.matchAll(/\]\(([^)]+)\)/g)].map(m => m[1]!)
  expect(sectionLinks.map(href => new URL(href).pathname)).toEqual(expect.arrayContaining([
    '/video/',
    '/cong-cu/nhan-dien-ca/',
    '/cong-cu/be-cua-toi/',
  ]))
  for (const href of [...links, ...sectionLinks]) {
    const path = new URL(href).pathname
    const { dom } = page(path)
    expect(dom.querySelector('link[rel="canonical"]')?.getAttribute('href'), path).toBe(href)
    const md = readFileSync(join(DIST, path, 'index.md'), 'utf8')
    expect(md, path).toContain(`url: ${JSON.stringify(href)}\nlang: ${JSON.stringify(dom.querySelector('html')?.getAttribute('lang'))}\n`)
  }
  const api = JSON.parse(readFileSync(join(DIST, 'openapi.json'), 'utf8'))
  expect(api.openapi).toBe('3.1.0')
  expect(api.info.description).toContain('Vietnamese, Indonesian, Thai and Malay')
  expect(api.paths['/.well-known/agent-skills/index.json']).toBeDefined()
  const index = JSON.parse(readFileSync(join(DIST, '.well-known', 'agent-skills', 'index.json'), 'utf8'))
  expect(index.$schema).toBe('https://schemas.agentskills.io/discovery/0.2.0/schema.json')
  const [skill] = index.skills
  expect(skill).toMatchObject({ name: 'aquatome-species', type: 'skill-md' })
  expect(skill.description).toContain('Vietnamese, Indonesian, Thai and Malay')
  const md = readFileSync(join(DIST, '.well-known', 'agent-skills', 'aquatome-species', 'SKILL.md'))
  expect(skill.digest).toBe(`sha256:${createHash('sha256').update(md).digest('hex')}`)
  expect(skill.url).toMatch(/\/\.well-known\/agent-skills\/aquatome-species\/SKILL\.md$/)
  const skillText = md.toString('utf8')
  const origin = new URL(skill.url).origin
  for (const lang of LANGS) {
    for (const raw of ['/vi/', '/vi/ca/', '/vi/cay/', '/vi/cong-cu/nuoi-chung/']) {
      const path = localizePath(lang, raw)
      const href = new URL(path, origin).href
      expect(skillText, path).toContain(raw === '/vi/' ? `, ${href}):` : href)
      expect(page(path).dom.querySelector('link[rel="canonical"]')?.getAttribute('href'), path).toBe(href)
    }
  }
})
test('about, privacy and contact pages exist, are linked from the footer and listed in the sitemap', () => {
  const xml = sitemapText()
  for (const p of ['/gioi-thieu/', '/chinh-sach-bao-mat/', '/lien-he/']) {
    expect(() => page(p)).not.toThrow()
    expect(page('/').dom.querySelector(`footer a[href="${p}"]`), p).not.toBeNull()
    expect(xml).toContain(p)
  }
  const privacy = page('/chinh-sach-bao-mat/')
  expect(privacy.dom.querySelector('#english[lang="en"]')).not.toBeNull()
  expect(privacy.html).toContain('adssettings.google.com')
  expect(privacy.html).toContain('contact@aquatome.com')
})
test('titles and descriptions match search phrasing; pages carry share previews', () => {
  const sp = page('/ca/ca-neon-vua/').dom
  expect(sp.querySelector('title')?.text).toBe('Cách nuôi cá neon vua (Paracheirodon axelrodi): bể, nước, nuôi chung')
  expect(sp.querySelector('meta[name="description"]')?.getAttribute('content')).toMatch(/^Cá neon vua \(Paracheirodon axelrodi\): nhiệt độ .+°C, pH .+\. Cách nuôi, thức ăn, nuôi chung với cá gì, sinh sản\.$/)
  expect(sp.querySelector('meta[property="og:image"]')?.getAttribute('content')).toMatch(/^https?:\/\//)
  expect(sp.querySelector('meta[property="og:title"]')?.getAttribute('content')).toContain('Cách nuôi cá neon vua')
  expect(page('/thuat-ngu/').dom.querySelector('meta[property="og:image"]')?.getAttribute('content')).toContain('/logo.png')
})
test('glossary title asks the question; its description is the definition', () => {
  const g = page('/thuat-ngu/chu-trinh-nito/').dom
  expect(g.querySelector('title')?.text).toMatch(/ là gì\? — AquaTome$/)
  expect(g.querySelector('meta[name="description"]')?.getAttribute('content')?.length).toBeGreaterThan(20)
})
test('guide description skips captions and credits, and the snippet cuts at a word', async () => {
  const { descriptionForSearch, guideDescription } = await import('../src/lib/meta')
  const html = '<figure><figcaption>Ảnh © Ai đó</figcaption></figure><p>Ngắn.</p><p>Ảnh © Nonn Panitvong, dạng vây đỏ của loài cá chạch này rất hiếm gặp</p><p>Từng bị xem nhẹ như đội dọn dẹp của bể cộng đồng, nhóm cá này thật ra có tập tính xã hội phức tạp và thú vị hơn nhiều người nghĩ, đặc biệt khi nuôi theo đàn lớn.</p>'
  const e = descriptionForSearch('vi', guideDescription(html), 80)
  expect(e.startsWith('Từng bị xem nhẹ')).toBe(true)
  expect(e.endsWith('…')).toBe(false)
  expect(e.length).toBeLessThanOrEqual(80)
})
