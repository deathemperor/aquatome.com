import type { ChangelogEntry } from '@aq/schema'
import { LANG, localizePath, served, type Lang } from './i18n'

const CONTEXT = 'https://schema.org'
const publisher = (site: URL) => ({
  '@type': 'Organization', name: 'AquaTome', url: new URL('/', site).href, logo: new URL('/favicon.png', site).href,
})

const pageUrl = (site: URL, lang: Lang, path: string) => new URL(localizePath(served(lang, path) ? lang : 'vi', path), site).href

/** The engine's changelog records a new entity, and does not date individual translations. */
export function firstPublished(entries: ChangelogEntry[], lang: Lang, kind: ChangelogEntry['kind'], id: string): string | undefined {
  if (lang !== 'vi') return undefined
  return entries.filter(e => e.kind === kind && e.id === id && e.action === 'new' && /^\d{4}-\d{2}-\d{2}$/.test(e.date))
    .map(e => e.date).sort()[0]
}

type Article = {
  headline: string
  alternativeHeadline?: string
  datePublished?: string
  dateModified?: string
  image?: string
  description?: string
  about?: object
  citation?: string[]
}

function isExternalCitation(url: string, site: URL): boolean {
  try {
    const parsed = new URL(url)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '')
    const own = site.hostname.toLowerCase().replace(/^www\./, '')
    return host !== own && host !== 'aquatome.com'
  } catch {
    return false
  }
}

/** Visible external source URLs for a guide page: the video or original article first, then its listed references. */
export function guideCitations(source: string, sourceUrl: string | undefined, videoUrl: string | undefined, refs: readonly { url: string }[] = []): string[] {
  const primary = videoUrl ? [videoUrl] : source !== 'aquatome' && sourceUrl ? [sourceUrl] : []
  return [...new Set([...primary, ...refs.map(r => r.url)].map(u => u.trim()).filter(Boolean))]
}

export function articleLd(site: URL, lang: Lang, path: string, { dateModified, datePublished, citation, ...article }: Article) {
  const published = datePublished && (!dateModified || datePublished <= dateModified) ? datePublished : undefined
  const citations = [...new Set((citation ?? []).map(u => u.trim()).filter(u => isExternalCitation(u, site)))]
  return {
    '@context': CONTEXT, '@type': 'Article', ...article,
    ...(citations.length ? { citation: citations } : ({} as { citation?: string[] })),
    datePublished: published, dateModified,
    inLanguage: lang, mainEntityOfPage: pageUrl(site, lang, path), publisher: publisher(site),
  }
}

export const taxonLd = (scientificName: string, commonName: string, alt: string[]) => ({
  '@type': 'Taxon', name: scientificName, taxonRank: 'species', alternateName: [commonName, ...alt],
})

export function websiteLd(site: URL, lang: Lang, path: string) {
  return { '@context': CONTEXT, '@type': 'WebSite', name: 'AquaTome', url: pageUrl(site, lang, path), inLanguage: lang, publisher: publisher(site) }
}

export function webApplicationLd(url: URL, lang: Lang, name: string, description: string) {
  return { '@context': CONTEXT, '@type': 'WebApplication', name, description, url: url.href, inLanguage: LANG[lang].html }
}

export function breadcrumbLd(site: URL, lang: Lang, trail: readonly (readonly [path: string, name: string])[]) {
  return {
    '@context': CONTEXT, '@type': 'BreadcrumbList',
    itemListElement: trail.map(([path, name], i) => ({ '@type': 'ListItem', position: i + 1, name, item: pageUrl(site, lang, path) })),
  }
}
