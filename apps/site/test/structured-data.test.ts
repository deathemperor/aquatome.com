import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { ChangelogEntry } from '@aq/schema'
import { parse } from 'node-html-parser'
import { expect, test } from 'vitest'
import { getContent } from '../src/lib/content'
import { LANG, LANGS, langOf, localizePath, served } from '../src/lib/i18n'
import { OFF_LIST_GROUPS } from '../src/lib/format'
import { equipmentDateFile, lastChanged, pageDateFiles } from '../src/lib/page-dates'
import { articleLd, breadcrumbLd, firstPublished, guideCitations, webApplicationLd } from '../src/lib/structured-data'
import { DIST, page, sitemapText } from './dist'

const SITE = new URL('https://aquatome.com/')
const PUBLISHER = { '@type': 'Organization', name: 'AquaTome', url: SITE.href, logo: new URL('/favicon.png', SITE).href }

test('the Article names only AquaTome and uses a retained new date where known', () => {
  const entries: ChangelogEntry[] = [
    { kind: 'guide', id: 'g', action: 'updated', date: '2026-11-23', source: 'aquatome' },
    { kind: 'guide', id: 'g', action: 'new', date: '2026-11-21', source: 'aquatome' },
    { kind: 'guide', id: 'g', action: 'new', date: '2026-11-20', source: 'seriouslyfish' },
    { kind: 'guide', id: 'g', action: 'new', date: 'unknown', source: 'aquatome' },
  ]
  const datePublished = firstPublished(entries, 'vi', 'guide', 'g')
  expect(datePublished).toBe('2026-11-20')
  expect(firstPublished(entries, 'id', 'guide', 'g')).toBeUndefined()
  expect(firstPublished(entries, 'vi', 'plant', 'g')).toBeUndefined()
  const article = articleLd(SITE, 'vi', '/vi/huong-dan/g/', { headline: 'Guide', datePublished, dateModified: '2026-11-23' })
  expect(article).toMatchObject({ datePublished: '2026-11-20', dateModified: '2026-11-23', mainEntityOfPage: 'https://aquatome.com/huong-dan/g/', publisher: PUBLISHER })
  expect(article).not.toHaveProperty('author')
  expect(articleLd(SITE, 'vi', '/', { headline: 'Guide', datePublished, dateModified: '2026-11-19' }))
    .toMatchObject({ datePublished: undefined, dateModified: '2026-11-19' })
})

test('the Article uses the last change to its entity, its own translation or its Vietnamese summary', () => {
  const dates = {
    'species/x/entity.json': '2026-11-19 000000000001',
    'species/x/th.json': '2026-11-20 000000000002',
    'species/x/vi.json': '2026-11-21 000000000003',
    'summaries/x.json': '2026-11-22 000000000004',
  }
  const date = (lang: 'vi' | 'th' | 'id') => lastChanged(dates, pageDateFiles('species', 'x', lang))
  expect(date('vi')).toBe('2026-11-22')
  expect(date('th')).toBe('2026-11-20')
  expect(date('id')).toBe('2026-11-19')
  expect(lastChanged(dates, pageDateFiles('guides', 'x', 'vi'))).toBeUndefined()
})

test('articleLd keeps external citations once in order and drops empty or same-site URLs', () => {
  const withCites = articleLd(SITE, 'vi', '/vi/ca/x/', {
    headline: 'X',
    citation: [
      ' https://www.seriouslyfish.com/species/a/ ',
      '',
      'https://aquatome.com/vi/gioi-thieu/',
      'https://www.aquatome.com/gioi-thieu/',
      'https://www.seriouslyfish.com/species/a/',
      'https://fishbase.se/summary/1',
    ],
  })
  expect(withCites.citation).toEqual(['https://www.seriouslyfish.com/species/a/', 'https://fishbase.se/summary/1'])
  const onLocal = articleLd(new URL('http://localhost:4321/'), 'vi', '/vi/ca/x/', {
    headline: 'X',
    citation: ['http://localhost:4321/gioi-thieu/', 'https://aquatome.com/vi/gioi-thieu/', 'https://tropica.com/en/plants/a/'],
  })
  expect(onLocal.citation).toEqual(['https://tropica.com/en/plants/a/'])
  const none = articleLd(SITE, 'vi', '/vi/ca/x/', { headline: 'X', citation: ['', 'https://aquatome.com/vi/gioi-thieu/'] })
  expect(none).not.toHaveProperty('citation')
})

test('guideCitations includes a video URL or translated source URL before listed references', () => {
  expect(guideCitations('2hraquarist', 'https://example.invalid/a', undefined, [
    { url: 'https://example.invalid/b' },
    { url: 'https://example.invalid/a' },
  ])).toEqual(['https://example.invalid/a', 'https://example.invalid/b'])
  expect(guideCitations('youtube', 'https://www.youtube.com/watch?v=abc', 'https://www.youtube.com/watch?v=abc', [
    { url: 'https://example.invalid/ref' },
  ])).toEqual(['https://www.youtube.com/watch?v=abc', 'https://example.invalid/ref'])
  expect(guideCitations('aquatome', 'https://aquatome.com/vi/huong-dan/x/', undefined, [
    { url: 'https://example.invalid/ref1' },
  ])).toEqual(['https://example.invalid/ref1'])
})

test('equipmentDateFile matches the sitemap path for Vietnamese and translated equipment guides', () => {
  expect(equipmentDateFile('loc', 'vi')).toBe('equipment/loc.json')
  expect(equipmentDateFile('loc', 'id')).toBe('equipment/id/loc.json')
  expect(equipmentDateFile('loc', 'th')).toBe('equipment/th/loc.json')
  expect(equipmentDateFile('loc', 'ms')).toBe('equipment/ms/loc.json')
  expect(lastChanged(
    { 'equipment/loc.json': '2026-11-07 000000000001', 'equipment/id/loc.json': '2026-11-08 000000000002' },
    [equipmentDateFile('loc', 'id')],
  )).toBe('2026-11-08')
})

test('breadcrumbs keep their order, use local addresses and fall back to an existing hub', () => {
  const trail = breadcrumbLd(SITE, 'th', [['/vi/video/', 'Video'], ['/vi/huong-dan/a/', 'Guide']])
  expect(trail.itemListElement.map(x => [x.position, x.item])).toEqual([
    [1, 'https://aquatome.com/video/'], [2, 'https://aquatome.com/th/guides/a/'],
  ])
})

const ld = (html: string) => [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)].map(m => JSON.parse(m[1]!))

const standaloneTools = [
  '/vi/cong-cu/the-tich-be/',
  '/vi/cong-cu/nuoi-chung/',
  '/vi/cong-cu/du-toan-be/',
  '/vi/cong-cu/den-chihiros/',
  '/vi/cong-cu/nhan-dien-ca/',
  '/vi/cong-cu/be-cua-toi/',
] as const
const faqTools = new Map<string, number>([
  ['/vi/cong-cu/the-tich-be/', 4],
  ['/vi/cong-cu/den-chihiros/', 6],
])
const localizedTools = LANGS.flatMap(lang => standaloneTools.filter(tool => served(lang, tool)).map(tool => [lang, tool] as const))
const localizedFaqTools = LANGS.flatMap(lang => [...faqTools.entries()].map(([tool, count]) => [lang, tool, count] as const))

test('webApplicationLd keeps the page URL, heading, description and HTML language', () => {
  expect(webApplicationLd(new URL('/th/tools/fish-id/', SITE), 'th', 'นี่คือปลาอะไร?', 'Desc')).toEqual({
    '@context': 'https://schema.org', '@type': 'WebApplication',
    name: 'นี่คือปลาอะไร?', description: 'Desc',
    url: 'https://aquatome.com/th/tools/fish-id/', inLanguage: 'th',
  })
})

test.each(localizedTools)('%s tool %s has localized WebApplication and BreadcrumbList data', (lang, tool) => {
  const path = localizePath(lang, tool)
  const { html, dom } = page(path)
  const canonical = dom.querySelector('link[rel="canonical"]')?.getAttribute('href')
  const description = dom.querySelector('meta[name="description"]')
  const heading = dom.querySelector('main h1')!.text.trim()
  const nodes = ld(html)
  const apps = nodes.filter(node => node['@type'] === 'WebApplication')
  const crumbs = nodes.filter(node => node['@type'] === 'BreadcrumbList')
  const hub = dom.querySelector('nav.crumb a')
  expect(new URL(canonical!).pathname).toBe(path)
  expect(dom.querySelector('html')?.getAttribute('lang')).toBe(LANG[lang].html)
  expect(apps, path).toEqual([{
    '@context': 'https://schema.org', '@type': 'WebApplication',
    name: heading,
    description: description?.getAttribute('data-full-description') ?? description!.getAttribute('content'),
    url: canonical, inLanguage: LANG[lang].html,
  }])
  expect(crumbs, path).toEqual([{
    '@context': 'https://schema.org', '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: hub!.text.trim(), item: new URL(localizePath(lang, '/vi/cong-cu/'), canonical).href },
      { '@type': 'ListItem', position: 2, name: heading, item: canonical },
    ],
  }])
  if (!faqTools.has(tool)) expect(nodes.filter(node => node['@type'] === 'FAQPage'), path).toEqual([])
})

test.each(localizedFaqTools)('%s tool %s FAQ markup matches its %i rendered answers', (lang, tool, count) => {
  const { html, dom } = page(localizePath(lang, tool))
  const questions = dom.querySelectorAll('section[aria-labelledby="faq-h"] details').map(item => ({
    '@type': 'Question', name: item.querySelector('summary')!.text.trim(),
    acceptedAnswer: { '@type': 'Answer', text: item.querySelector('p')!.text.trim() },
  }))
  const faqs = ld(html).filter(node => node['@type'] === 'FAQPage')
  expect(questions).toHaveLength(count)
  expect(faqs).toEqual([{ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: questions }])
})

test('tools directory pages have localized BreadcrumbList, no WebApplication markup, and Malay omits the unserved setup budget', () => {
  expect(localizedTools).toHaveLength(23)
  expect(served('ms', '/vi/cong-cu/du-toan-be/')).toBe(false)
  expect(existsSync(join(DIST, 'ms/alat/bajet-tangki/index.html'))).toBe(false)
  for (const lang of LANGS) {
    const path = localizePath(lang, '/vi/cong-cu/')
    const { html, dom } = page(path)
    const nodes = ld(html)
    const canonical = dom.querySelector('link[rel="canonical"]')?.getAttribute('href')
    expect(nodes.some(node => node['@type'] === 'WebApplication'), path).toBe(false)
    expect(nodes.filter(node => node['@type'] === 'BreadcrumbList'), path).toEqual([{
      '@context': 'https://schema.org', '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'AquaTome', item: new URL(localizePath(lang, '/vi/'), canonical).href },
        { '@type': 'ListItem', position: 2, name: dom.querySelector('main h1')!.text.trim(), item: canonical },
      ],
    }])
  }
})

const externalUrls = (urls: string[], site: URL) => {
  const own = site.hostname.toLowerCase().replace(/^www\./, '')
  return [...new Set(urls.map(u => u.trim()).filter(u => {
    try {
      const parsed = new URL(u)
      const host = parsed.hostname.toLowerCase().replace(/^www\./, '')
      return (parsed.protocol === 'http:' || parsed.protocol === 'https:') && host !== own && host !== 'aquatome.com'
    } catch { return false }
  }))]
}

test('every supported built page has the expected structured data in its own language', async () => {
  const covered = new Set<string>()
  const datedLocales = new Set<string>()
  const lastmod = new Map([...sitemapText().matchAll(/<url><loc>([^<]+)<\/loc>(?:<lastmod>([^<]+)<\/lastmod>)?<\/url>/g)]
    .map(([, url, date]) => [new URL(url!).pathname, date]))
  const articles = ['ca', 'cay', 'thuat-ngu', 'huong-dan', 'nhom']
  const hubs = ['ca', 'cay', 'thuat-ngu', 'huong-dan', 'kham-pha', 'cong-cu', 'thiet-bi', 'video']
  for (const file of readdirSync(DIST, { recursive: true }) as string[]) {
    if (!file.endsWith('index.html')) continue
    const path = `/${file.replace(/index\.html$/, '')}`
    const lang = langOf(path)
    const section = (key: string) => localizePath(lang, `/vi/${key}/`)
    const articleKind = articles.find(key => path.startsWith(section(key)) && /^[^/]+\/$/.test(path.slice(section(key).length)))
    const home = path === localizePath(lang, '/vi/')
    const hub = hubs.some(key => path === section(key)) || ['phan-loai', 'nguon-goc'].some(key => path.startsWith(section(key)))
    const videoChannel = localizePath(lang, '/vi/video/kenh/_/').replace(/_\/$/, '')
    const trailed =
      ['cong-cu', 'thiet-bi', 'san-pham', 'video'].find(key => path.startsWith(section(key)) && /^[^/]+\/$/.test(path.slice(section(key).length)))
      ?? (path.startsWith(videoChannel) && /^[^/]+\/$/.test(path.slice(videoChannel.length)) ? 'video-channel' : undefined)
    if (!articleKind && !home && !hub && !trailed) continue
    const html = readFileSync(join(DIST, file), 'utf8')
    const data = ld(html)
    if (articleKind === 'nhom' && OFF_LIST_GROUPS.includes(path.slice(section('nhom').length, -1))) {
      expect(data, path).toHaveLength(0)
      continue
    }
    const canonical = html.match(/<link rel="canonical" href="([^"]+)"/)?.[1]
    expect(canonical, path).toBeDefined()
    const site = new URL(canonical!)
    expect(site.pathname, path).toBe(path)
    const publisher = { ...PUBLISHER, url: new URL('/', site).href, logo: new URL('/favicon.png', site).href }
    const nodeOf = (kind: string) => data.find(x => x['@type'] === kind)
    const article = nodeOf('Article')
    if (articleKind) {
      expect(article, path).toMatchObject({ inLanguage: lang, mainEntityOfPage: canonical, publisher })
      expect(article, path).not.toHaveProperty('author')
      if (lastmod.has(path)) {
        expect(article.dateModified, path).toBe(lastmod.get(path))
        if (lastmod.get(path)) datedLocales.add(lang)
      }
      covered.add(articleKind)
      const dom = parse(html)
      const isBreed = articleKind === 'ca' && dom.querySelector('section.sources') !== null
      if (articleKind === 'ca') {
        const meta = dom.querySelector('meta[name="description"]')
        const expectedDesc = meta?.getAttribute('data-full-description') ?? meta?.getAttribute('content')
        if (isBreed) {
          if (expectedDesc) {
            expect(article.description, path).toBe(expectedDesc)
            covered.add('desc:breed')
          } else {
            expect(article, path).not.toHaveProperty('description')
            covered.add('desc:breed-empty')
          }
        } else {
          expect(expectedDesc, path).toBeTruthy()
          expect(article.description, path).toBe(expectedDesc)
          covered.add('desc:species')
        }
      }
      if (articleKind !== 'nhom') {
        const rawCitations = isBreed
          ? dom.querySelectorAll('section.sources ol a[href]').map(a => a.getAttribute('href') ?? '')
          : articleKind === 'huong-dan'
            ? dom.querySelectorAll('p.credit a[href^="http"], #nguon a[data-ev="src"]').map(a => a.getAttribute('href') ?? '')
            : dom.querySelectorAll('#nguon ol a[data-ev="src"]').map(a => a.getAttribute('href') ?? '')
        const expectedCitations = externalUrls(rawCitations, site)
        if (expectedCitations.length > 0) {
          expect(article.citation, path).toEqual(expectedCitations)
          if (isBreed) covered.add('cite:breed')
          else if (articleKind === 'huong-dan') {
            if (nodeOf('VideoObject')) covered.add('cite:video')
            else covered.add(dom.querySelector('p.credit a[href^="http"]') ? 'cite:guide-translated' : 'cite:guide-researched')
          } else covered.add(`cite:${articleKind}`)
        } else {
          expect(article, path).not.toHaveProperty('citation')
        }
      }
    }
    if (trailed === 'thiet-bi') {
      const dom = parse(html)
      if (dom.querySelector('header.hero')) {
        const meta = dom.querySelector('meta[name="description"]')
        const expectedDesc = meta?.getAttribute('data-full-description') ?? meta?.getAttribute('content')
        expect(article, path).toMatchObject({
          headline: dom.querySelector('main h1')!.text.trim(),
          description: expectedDesc,
          inLanguage: lang,
          mainEntityOfPage: canonical,
          publisher,
        })
        expect(article, path).not.toHaveProperty('author')
        expect(typeof article.image, path).toBe('string')
        if (lastmod.has(path)) {
          expect(article.dateModified, path).toBe(lastmod.get(path))
          if (lastmod.get(path)) covered.add('date:thiet-bi')
        }
        covered.add('article:thiet-bi')
      } else {
        expect(article, path).toBeUndefined()
      }
    }
    if (home) {
      expect(nodeOf('WebSite'), path).toMatchObject({ name: 'AquaTome', url: canonical, inLanguage: lang, publisher })
      covered.add('home')
    } else {
      const breadcrumbNodes = data.filter(x => x['@type'] === 'BreadcrumbList')
      expect(breadcrumbNodes, path).toHaveLength(1)
      const crumbs = breadcrumbNodes[0]?.itemListElement as { position: number; item: string }[]
      expect(crumbs, path).toBeDefined()
      expect(crumbs.length, path).toBeGreaterThanOrEqual(2)
      expect(crumbs.map(c => c.position), path).toEqual(crumbs.map((_, i) => i + 1))
      for (const crumb of crumbs) {
        const url = new URL(crumb.item)
        expect(url.origin, path).toBe(site.origin)
        expect(url.pathname, path).not.toMatch(/^\/vi(?:\/|$)/)
      }
      expect(crumbs.at(-1)!.item, path).toBe(canonical)
      for (const key of ['cong-cu', 'thiet-bi', 'video']) if (path === section(key)) covered.add(`hub:${key}`)
      if (trailed) covered.add(`sub:${trailed}`)
    }
    if (articleKind === 'cay') expect(article.about?.['@type'], path).toBe('Taxon')
    if (articleKind === 'thuat-ngu') expect(article.about?.['@type'], path).toBe('DefinedTerm')
    const videoObject = nodeOf('VideoObject')
    if (videoObject) {
      expect(article, path).toBeDefined()
      const slug = path.slice(section('huong-dan').length, -1)
      const video = (await getContent(lang)).guides.find(guide => guide.t.slug === slug)?.video
      expect(video, path).toBeDefined()
      expect(videoObject.author, path).toEqual({ '@type': 'Person', name: video!.channel, url: video!.channelUrl })
      covered.add('video')
    }
    expect(JSON.stringify(data), path).not.toContain('"@type":"HowTo"')
  }
  expect([...datedLocales]).toEqual(expect.arrayContaining(['vi', 'ms']))
  expect([...covered]).toEqual(expect.arrayContaining([
    ...articles, 'home', 'video',
    'desc:species', 'desc:breed', 'desc:breed-empty', 'cite:ca', 'cite:breed', 'cite:cay', 'cite:thuat-ngu',
    'cite:guide-translated', 'cite:guide-researched', 'cite:video', 'article:thiet-bi', 'date:thiet-bi',
    'hub:cong-cu', 'hub:thiet-bi', 'hub:video',
    'sub:cong-cu', 'sub:thiet-bi', 'sub:san-pham', 'sub:video', 'sub:video-channel',
  ]))
  const guide = ld(page('/huong-dan/setup-be-thuy-sinh-dau-tien/').html).find(x => x['@type'] === 'Article')
  expect(guide.datePublished).toBe('2026-10-27')
})
