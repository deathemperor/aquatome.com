/** Staging builds (e.g. a huuloc.com subdomain) must never be indexed. */
export const isStaging = () => process.env.STAGING === '1'

/** contentsignals.org: search and AI answers that cite us are welcome (traffic); model training is not (much of the content is licensed from third parties). */
export const CONTENT_SIGNAL = 'ai-train=no, search=yes, ai-input=yes'

const AI_SEARCH_CRAWLERS = ['Claude-SearchBot', 'DuckAssistBot', 'OAI-SearchBot', 'PerplexityBot']

export function robotsTxt(staging: boolean, site: string): string {
  if (staging) return 'User-agent: *\nDisallow: /\n'

  // Named crawlers use their own group in place of the wildcard group.
  const publicRules = `Content-Signal: ${CONTENT_SIGNAL}\nAllow: /\nDisallow: /go/`
  const namedCrawlers = AI_SEARCH_CRAWLERS.map(name => `User-agent: ${name}`).join('\n')
  return `User-agent: *\n${publicRules}\n\n${namedCrawlers}\n${publicRules}\n\nSitemap: ${new URL('/sitemap.xml', site).href}\n`
}
