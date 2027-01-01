import { upsertProducts } from './affiliate/admin'
import { runChecks } from './affiliate/check'
import { fromOurPage, parseGo, recordClick, resolveGo } from './affiliate/go'
import { searchTarget, type AffEnv } from './affiliate/networks'
import { applyDecisions, listComments, moderationQueue, postComment, purgeRemoved, type CommentsEnv } from './comments/api'
import { postCommentWithPhoto, sweepCommentPhotos } from './comments/photo'
import { isBot } from './bots'
import { apiCatalog, DISCOVERY_LINK } from './agents'
import { adminRoute, bearerOk as dashBearer } from './dashboard'
import { dashboardHostRoute } from './dashboard-host'
import { changesRoute, dailyReportRoute } from './daily/api'
import { feedbackQueue, sendFeedback } from './feedback'
import { ownerApi } from './owner-api'
import { probeRoute } from './probe'
import { readSiteFile, siteFileGroup, SITE_FILES_ROUTE, siteFilesRoute } from './site-files'
import { ourNetworkRoute, usLinkRoute, whoIs, type Who } from './us'
import { APP_STORE_FROM } from './readers'
import { searchConsoleRoute } from './admin/quality'
import { recordSnapshot } from './admin/content'
import { ownReferrer, parseEvent, toDataPoint, visitorOf } from './events'
import { VISITOR_STATS } from './stats-switch'
import { redirectFor } from './redirects'
import { DASHBOARD_HOST, galleryParent, isViPage, listParent, withoutVi } from './paths'
import { appPageClosed } from './app-switch'
import { gonePage, isHidden, pagePath } from './hidden'
import { prefersMarkdown } from './markdown'
import { browserHeaders, CSP_REPORT_PATH, cspReport } from './browser-headers'
import { deleteRoute, listPhotos, minePhotos, photosAdmin, postPhoto } from './photos'
import { reportRoute } from './report'
import { accounts, depsFor, type AccountDeps, type AccountsEnv } from './accounts/api'
import { APP_SITE_ASSOCIATION } from './accounts/passkey'
import { purgeExpired } from './accounts/ratelimit'
import { wantedRoute } from './wanted'
import { chat, type ChatEnv } from './chat/api'
import { chatPast } from './chat/past'
import { fishId, type FishIdDeps, type FishIdEnv } from './fishid/api'
import { appEventsRoute } from './telemetry/events'
import { appDiagnosticsRoute } from './telemetry/diagnostics'
import { countryOf } from './telemetry/shared'
import { asksLang, chooserEvent, chooserPage, langCookie, langPoint, pickedLang, pickResponse } from './lang-ask'
import { homeOf, LANGS, langOfCountry, langOfTag, prefixedLang, type Lang } from '@aq/schema/langs'
import { sweepRetries } from './chat/store'
import { sweepKept } from './fishid/kept'
import { sweepRuns } from './fishid/transcript'

export interface Env {
  ASSETS: Fetcher
  AB: KVNamespace
  /** Optional until Analytics Engine is enabled on the account; events are accepted and dropped without it. */
  EVENTS?: AnalyticsEngineDataset
  /** The iOS app's events and MetricKit summaries (worker/telemetry); without it the app's routes answer 503. */
  APP_EVENTS?: AnalyticsEngineDataset
  STAGING?: string
  /** Production host; any other host (www, the old staging domain) but the dashboard's own 301s here. */
  CANONICAL_HOST?: string
  /** Cloudflare Access in front of the dashboard's own host (access.ts): while either is empty, that host refuses everything. */
  ACCESS_TEAM_DOMAIN?: string
  ACCESS_AUD?: string
  AB_DASH_TOKEN?: string
  /** The owner's account ids, comma-separated (a secret): the dashboard opens only to them (dashboard.ts visitor). */
  OWNER_ACCOUNTS?: string
  AE_API_TOKEN?: string
  CF_ACCOUNT_ID?: string
  /** Hidden pages when deployed (scripts/deploy.sh), space-separated: what an isolate goes by until it has read KV. */
  HIDDEN_PAGES?: string
  /** 'no' once the deploy no longer holds the markdown copies, the search files and the range maps (site-files.ts). */
  SITE_FILES_IN_DEPLOY?: string
  /** Affiliate catalog, click counts and comments; optional until D1 is provisioned (links go to search, comments stay off). */
  DB?: D1Database
  /** Reader photos: raw uploads (private) and the public media bucket (media.aquatome.com) the screened copies go to. */
  UPLOADS?: R2Bucket
  MEDIA?: R2Bucket
  /** Who the daily report goes to (a secret, worker/daily): never logged, stored or answered. */
  REPORT_TO?: string
  /** The APNs auth key (.p8 contents) and its id (secrets, worker/daily/push.ts): without them the report's push is skipped. */
  APNS_KEY?: string
  APNS_KEY_ID?: string
}
type FullEnv = Env & AffEnv & CommentsEnv & AccountsEnv & FishIdEnv & ChatEnv
const MAX_EVENT_BYTES = 4096

function finish(res: Response, env: Env, extra: Record<string, string> = {}): Response {
  const out = new Response(res.body, res)
  for (const [k, v] of Object.entries(extra)) out.headers.append(k, v)
  if (env.STAGING === '1') out.headers.set('X-Robots-Tag', 'noindex, nofollow')
  return out
}

/** Beacon intake: same-origin only, bots (our checks among them) dropped, small bodies only; us marked, not dropped (us.ts). */
async function events(req: Request, url: URL, env: FullEnv): Promise<Response> {
  if (req.method === 'GET') return usLinkRoute(url) ?? new Response(null, { status: 405 })
  if (req.method !== 'POST') return new Response(null, { status: 405 })
  if (Number(req.headers.get('content-length') ?? 0) > MAX_EVENT_BYTES) return new Response(null, { status: 413 })
  const origin = req.headers.get('origin')
  const site = req.headers.get('sec-fetch-site')
  if ((origin && origin !== new URL(req.url).origin) || (site && site !== 'same-origin')) return new Response(null, { status: 403 })
  if (isBot(req.headers.get('user-agent'), req.headers.get('accept-language'))) return new Response(null, { status: 204 })
  const body = (await req.text()).slice(0, MAX_EVENT_BYTES + 1)
  const country = String((req as { cf?: { country?: string } }).cf?.country ?? '')
  const chooser = chooserEvent(body)
  if (chooser) {
    env.EVENTS?.writeDataPoint(langPoint(chooser, country, await whoIs(req, env)))
    return new Response(null, { status: 204 })
  }
  const e = parseEvent(body)
  if (!e) return new Response(null, { status: 400 })
  env.EVENTS?.writeDataPoint(toDataPoint(visitorOf(ownReferrer(e, url.hostname), req, VISITOR_STATS), country, await whoIs(req, env)))
  return new Response(null, { status: 204 })
}

/** /go/:network/?k=&c=&e= → 302 to the best affiliate target; a reader's click on one of our pages counted after the response. */
async function goRoute(req: Request, url: URL, env: FullEnv, wait: (p: Promise<unknown>) => void): Promise<Response> {
  const p = parseGo(url)
  if (!p) return finish(new Response('Not found', { status: 404 }), env)
  const now = new Date()
  let target = { location: searchTarget(p.network, p.keyword, env), productId: 'search' }
  // The catalog is an upgrade, never a dependency: any D1 problem falls back to the search link.
  if (env.DB) target = await resolveGo(p, env.DB, env, now).catch(() => target)
  const { location, productId } = target
  const click = req.method === 'GET' && fromOurPage(req) && !isBot(req.headers.get('user-agent'), req.headers.get('accept-language'))
  // A reader's click only, as the readers page counts them (us.ts): not ours, and not the app's until it is on the App Store.
  const theirs = (who: Who) => who === '' || (who === 'app' && APP_STORE_FROM !== null && now.getTime() >= Date.parse(APP_STORE_FROM))
  const db = env.DB
  if (db && click) wait(whoIs(req, env).then(who => (theirs(who) ? recordClick(db, p, productId, now) : undefined)).catch(() => {}))
  return finish(new Response(null, { status: 302, headers: { location, 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' } }), env)
}

const bearerOk = (req: Request, env: Env) => dashBearer(req, env.AB_DASH_TOKEN)

/** POST /_aff/products (Bearer dashboard token): upsert concrete listings once network accounts exist. */
async function affAdmin(req: Request, env: FullEnv): Promise<Response> {
  if (req.method !== 'POST' || !bearerOk(req, env)) return new Response('Not found', { status: 404 })
  if (!env.DB) return new Response('D1 not configured', { status: 503 })
  const body = await req.json().catch(() => null)
  if (!Array.isArray(body) || body.length > 500) return new Response('expected a JSON array (≤500)', { status: 400 })
  return Response.json(await upsertProducts(env.DB, body, new Date()))
}

/** /_c/admin/{queue,decisions} (Bearer dashboard token): the daily Claude moderation pass on the home machine. */
async function commentsAdmin(req: Request, url: URL, env: FullEnv): Promise<Response> {
  const route = url.pathname === '/_c/admin/queue' && req.method === 'GET' ? 'queue' : url.pathname === '/_c/admin/decisions' && req.method === 'POST' ? 'decisions' : null
  if (!route || !bearerOk(req, env)) return new Response('Not found', { status: 404 })
  if (!env.DB) return Response.json({ error: 'comments_off' }, { status: 503 })
  if (route === 'queue') return Response.json(await moderationQueue(env.DB, new Date()), { headers: { 'cache-control': 'no-store' } })
  const body = await req.json().catch(() => null)
  if (!Array.isArray(body) || body.length > 500) return new Response('expected a JSON array (≤500)', { status: 400 })
  const r = await applyDecisions(env.DB, body, new Date())
  // A comment removed takes its photo with it.
  await sweepCommentPhotos(env, new Date())
  return Response.json(r)
}

/** A page's address in any language: Vietnamese ones at the root, the others under their prefix (/id/, /th/). */
const isPage = (path: string) => isViPage(path) || !!prefixedLang(path)

/**
 * Keep the reader's query and let the browser carry any #aN through the redirect. An `album` the query has already goes,
 * however its name is written ("%61lbum" is "album" to the page): the page's script reads the first, so "?album=0" would
 * win over ours and the viewer wouldn't open (the strip's readers, 21 Nov).
 */
const queryName = (part: string) => {
  const name = part.split('=')[0]!.replace(/\+/g, ' ')
  try { return decodeURIComponent(name) } catch { return name }
}
function albumLocation(path: string, search: string) {
  const kept = search.replace(/^\?/, '').split('&').filter(part => part && queryName(part) !== 'album').join('&')
  return `${path}?${kept ? `${kept}&` : ''}album=1`
}

/**
 * An old Vietnamese address (/vi/…, before the pages moved to the root) → 301 to its page, in one hop: the path without
 * /vi, with its trailing slash (force-trailing-slash would add a second hop), through redirects.json when the page was
 * renamed since, the query kept.
 */
async function fromVi(url: URL, env: Env): Promise<Response> {
  // One leading slash: "/vi//evil.test/" must not become "//evil.test/", another site's address.
  let path = withoutVi(url.pathname).replace(/^[/\\]+/, '/')
  if (!path.endsWith('/') && !/\.[a-z0-9]+$/i.test(path)) path += '/'
  const renamed = await redirectFor(env.ASSETS, url.origin, path)
  // An old photo page's address goes straight to its page too (galleryParent), not to its root form first.
  const album = galleryParent(path)
  const location = album ? albumLocation(renamed ?? album, url.search) : !renamed ? `${path}${url.search}` : url.search ? `${renamed}${renamed.includes('?') ? '&' : '?'}${url.search.slice(1)}` : renamed
  return new Response(null, { status: 301, headers: { location } })
}

/** The site language a browser ranks highest among ours (Accept-Language, q order), if it asks for any. */
export function askedLang(header: string | null): Lang | undefined {
  const ranked = (header ?? '').split(',').map((part, i) => {
    const [tag, ...params] = part.trim().toLowerCase().split(';')
    const q = Number(params.find(p => p.trim().startsWith('q='))?.split('=')[1] ?? 1)
    return { lang: langOfTag(tag!.split('-')[0]!), q: Number.isFinite(q) ? q : 0, i }
  }).filter(x => x.q > 0).sort((a, b) => b.q - a.q || a.i - b.i)
  return ranked.find(x => x.lang)?.lang
}

/**
 * The browser's language among ours (askedLang). When it asks for none of them (a phone set to English, common in
 * Indonesia and Thailand), the country Cloudflare places it in, by the language table's countries: Indonesia's
 * Indonesian, Thailand's Thai (`country`, empty for a crawler). Vietnamese otherwise.
 */
export const rootLang = (header: string | null, country = ''): Lang =>
  askedLang(header) ?? langOfCountry(country) ?? 'vi'

const CHOSEN = new RegExp(`(?:^|;\\s*)aq_lang=(${LANGS.join('|')})(?:;|$)`)
/** The language a reader picked in the language menu (cookie aq_lang, LangMenu.astro), if any. */
export function chosenLang(cookie: string | null): Lang | undefined {
  return CHOSEN.exec(cookie ?? '')?.[1] as Lang | undefined
}

export async function handle(req: Request, env: FullEnv, wait: (p: Promise<unknown>) => void = p => void p, accountDeps?: AccountDeps, fishDeps?: FishIdDeps): Promise<Response> {
  const url = new URL(req.url)
  if (url.hostname === DASHBOARD_HOST) return dashboardHostRoute(req, url, env)
  if (env.CANONICAL_HOST && url.hostname !== env.CANONICAL_HOST) {
    return new Response(null, { status: 301, headers: { location: `https://${env.CANONICAL_HOST}${url.pathname}${url.search}` } })
  }
  if (url.pathname === '/vi' || url.pathname.startsWith('/vi/')) return finish(await fromVi(url, env), env)
  // The app's page before the store launch: the owner's only (app-switch.ts). Anyone else gets the site's 404 page.
  if (appPageClosed(url.pathname, req.headers.get('cookie'))) {
    const page = await env.ASSETS.fetch(new Request(new URL('/404/', url)))
    return finish(new Response(page.body, { status: 404, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'private, max-age=0' } }), env)
  }
  // Pages taken down from the dashboard: 410 for HTML, markdown and index.* alike (see isHidden for how soon).
  if (isPage(url.pathname)) {
    const p = pagePath(url.pathname)
    if (p && isHidden(env.AB, p, env.HIDDEN_PAGES, wait)) return finish(gonePage(), env)
  }
  // Agents asking for text/markdown get the build-time index.md (the root: the Vietnamese home page's); no cookie.
  if (isPage(url.pathname) && url.pathname.endsWith('/') && prefersMarkdown(req.headers.get('accept'))) {
    // The deploy's static copy while it holds one, else the bucket's (site-files.ts).
    const at = `${url.pathname}index.md`
    const md = siteFileGroup(at) ? await readSiteFile(at, url, env) : await env.ASSETS.fetch(new Request(new URL(at, url)))
    if (md.ok) {
      const text = await md.text()
      return finish(new Response(text, { headers: {
        'content-type': 'text/markdown; charset=utf-8', vary: 'Accept', 'cache-control': 'public, max-age=3600',
        'x-markdown-tokens': String(Math.ceil(text.length / 4)), // rough estimate: ~4 characters per token
      } }), env)
    }
  }
  if (url.pathname === '/.well-known/api-catalog') return finish(apiCatalog(url.origin), env)
  if (url.pathname === '/.well-known/apple-app-site-association') return finish(new Response(JSON.stringify(APP_SITE_ASSOCIATION), { headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=3600' } }), env)
  // The root is the Vietnamese home page. A reader who picked Indonesian or Thai in the language menu goes to that
  // language's (302), and so does a browser that prefers one of them (Accept-Language) when its reader picked none, or
  // one that asks for none of ours from Indonesia or Thailand. A browser that asks for none of ours from elsewhere gets
  // the language chooser (worker/lang-ask.ts; owner, 2026-11-06), whose links (?lang=) remember the pick as the menu
  // does: Indonesian and Thai by a 302 to their home, Vietnamese by this page itself (a 302 back to / would loop to the
  // chooser where the cookie isn't kept). Everyone else, crawlers included, gets the page (below).
  let remember: string | undefined
  if (url.pathname === '/') {
    const al = req.headers.get('accept-language')
    const country = isBot(req.headers.get('user-agent'), al) ? '' : countryOf(req)
    const picked = pickedLang(url)
    if (picked && picked !== 'vi') return finish(pickResponse(picked, url.searchParams), env)
    if (picked) remember = langCookie(picked)
    const chosen = picked ?? chosenLang(req.headers.get('cookie'))
    if (!chosen && !askedLang(al) && asksLang(country)) return finish(chooserPage(url.searchParams), env)
    const lang = chosen ?? rootLang(al, country)
    if (lang !== 'vi') return finish(new Response(null, { status: 302, headers: { location: `${homeOf(lang)}${url.search}`, link: DISCOVERY_LINK, vary: 'Accept-Language, Cookie', 'cache-control': 'private, no-store' } }), env)
  }
  if (url.pathname === '/_e') return events(req, url, env)
  if (url.pathname === CSP_REPORT_PATH) return cspReport(req, env.EVENTS)
  // Names readers keep that have no page (worker/wanted.ts): open to everyone, signed in or not, accounts on or off.
  if (url.pathname === '/api/v1/wanted' || url.pathname === '/api/v1/wanted/') return finish(await wantedRoute(req, env, new Date()), env)
  // Readers report a comment or photo (worker/report.ts): signed in or not, accounts on or off.
  if (url.pathname === '/api/v1/report') return finish(await reportRoute(req, env, new Date()), env)
  if (url.pathname === '/api/fish-id' || url.pathname === '/api/fish-id/') return finish(await fishId(req, url, env, new Date(), fishDeps, wait), env)
  // The chat (worker/chat/api.ts, protocols/chat.openapi.json): signed-in readers only, off unless CHAT is "1".
  if (url.pathname === '/api/chat' || url.pathname === '/api/chat/') return finish(await chat(req, url, env, new Date(), {}, wait), env)
  // Its Stop and its past conversations (worker/chat/past.ts): behind the same gate.
  if (url.pathname === '/api/chat/cancel' || url.pathname.startsWith('/api/chat/conversations')) return finish(await chatPast(req, url, env, new Date()), env)
  // A reader's own photos, sent from the app (worker/photos.ts): listed or taken back with its account's bearer.
  if (url.pathname.startsWith('/api/v1/talk/photos/mine')) return finish(await minePhotos(req, url, env, new Date()), env)
  // The iOS app's anonymous events and crash and performance reports (worker/telemetry): no account, no cookie.
  if (url.pathname === '/api/v1/app/events') return finish(await appEventsRoute(req, env, new Date()), env)
  if (url.pathname === '/api/v1/app/diagnostics') return finish(await appDiagnosticsRoute(req, env, new Date()), env)
  // The owner's dashboard as JSON, for the iOS app (worker/owner-api.ts): the owner's app session only.
  if (url.pathname === '/api/owner' || url.pathname.startsWith('/api/owner/')) return finish(await ownerApi(req, url, env), env)
  // What the owner sends from a page or an app screen (worker/feedback.ts): the owner's signed-in account only.
  if (url.pathname === '/api/feedback' || url.pathname.startsWith('/api/feedback/')) return finish(await sendFeedback(req, url, env, new Date()), env)
  if (url.pathname.startsWith('/api/')) return finish(await accounts(req, url, env, new Date(), accountDeps ?? depsFor(env)), env)
  if (url.pathname.startsWith('/go/')) return goRoute(req, url, env, wait)
  if (url.pathname === '/_aff/products') return affAdmin(req, env)
  // A comment with its photo comes as multipart (comments/photo.ts); without one, as JSON.
  if (url.pathname === '/_c') return finish(req.method === 'POST' ? await (req.headers.get('content-type')?.startsWith('multipart/form-data') ? postCommentWithPhoto : postComment)(req, env, new Date()) : req.method === 'GET' ? await listComments(url, env) : new Response(null, { status: 405 }), env)
  if (url.pathname.startsWith('/_c/admin/')) return commentsAdmin(req, url, env)
  if (url.pathname === '/_p') return finish(req.method === 'POST' ? await postPhoto(req, env, new Date()) : req.method === 'GET' ? await listPhotos(url, env) : new Response(null, { status: 405 }), env)
  if (url.pathname === '/_p/xoa/' || url.pathname === '/_p/xoa') return finish(await deleteRoute(req, url, env, new Date()), env)
  if (url.pathname.startsWith('/_p/admin/')) return bearerOk(req, env) ? photosAdmin(req, url, env, new Date()) : new Response('Not found', { status: 404 })
  // The daily report's GitHub half, from daily-report.yml (worker/daily): the dashboard token only.
  if (url.pathname === '/_ab/our-network') return ourNetworkRoute(req, env)
  if (url.pathname === '/_ab/search-console') return searchConsoleRoute(req, env.AB, bearerOk(req, env))
  if (url.pathname === '/_ab/report') return dailyReportRoute(req, url, env)
  if (url.pathname === '/_ab/changelog') return changesRoute(req, env)
  // The owner's reports waiting for the Mac (worker/feedback.ts): the dashboard token only.
  if (url.pathname === '/_ab/feedback' || url.pathname.startsWith('/_ab/feedback/')) return finish(await feedbackQueue(req, url, env), env)
  // The load of the three groups the bucket holds (worker/site-files.ts): the dashboard token only, from deploy.yml.
  if (url.pathname === SITE_FILES_ROUTE || url.pathname.startsWith(`${SITE_FILES_ROUTE}/`)) return siteFilesRoute(req, url, env, r => bearerOk(r, env))
  // The meter by route (worker/probe.ts): the dashboard token only, for the Mac's hit script; it answers 226.
  if (url.pathname.startsWith('/_ab/probe/')) return probeRoute(req, url, env)
  // The owner's dashboard (worker/dashboard.ts): every /_ab path, each behind the token.
  if (url.pathname === '/_ab' || url.pathname.startsWith('/_ab/')) return adminRoute(req, url, env)
  // The markdown copies, Pagefind's files and the range maps: the deploy's static copy while it holds one, else the private
  // bucket (site-files.ts). /pagefind/* and /app/range/* run the Worker first for this alone (wrangler.jsonc); the copies'
  // page folders already did.
  if (siteFileGroup(url.pathname) && (req.method === 'GET' || req.method === 'HEAD')) return finish(await readSiteFile(url.pathname, url, env, req), env)

  // HTML is never cached by the browser (a hidden page must turn 410 soon): no revalidation against the static ETag.
  const plain = new Request(req)
  plain.headers.delete('if-none-match')
  plain.headers.delete('if-modified-since')
  const t = Date.now()
  const res = await env.ASSETS.fetch(plain)
  const assetMs = Date.now() - t // Server-Timing: a cold edge fetches the page from storage (0.3–2 s), a warm one ~10 ms
  // The static assets router uses 307 for a canonical slash. Keep its destination and the reader's query.
  if (res.status === 307 && (req.method === 'GET' || req.method === 'HEAD') && !url.pathname.endsWith('/')) {
    const slash = `${url.pathname}/`
    const to = slash + url.search
    const location = res.headers.get('location')
    const path = location?.startsWith(`${url.origin}/`) ? location.slice(url.origin.length) : location
    if (isPage(slash) && (path === slash || path === to)) return finish(new Response(null, { status: 301, headers: { location: to } }), env)
  }
  if (res.status === 404 && isPage(url.pathname)) {
    const to = await redirectFor(env.ASSETS, url.origin, url.pathname)
    // An album's address for good (it has no page of its own since 18 Nov), a list's numbered page for now (it can come back).
    const album = galleryParent(url.pathname)
    if (to) return finish(new Response(null, { status: 301, headers: { location: album ? albumLocation(to, url.search) : to } }), env)
    const parent = album ?? listParent(url.pathname)
    if (parent && (await env.ASSETS.fetch(new Request(`${url.origin}${parent}`))).ok) {
      return finish(new Response(null, { status: album ? 301 : 302, headers: { location: album ? albumLocation(parent, url.search) : parent + url.search } }), env)
    }
  }
  if (!res.headers.get('content-type')?.includes('text/html')) return finish(res, env)
  const extra: Record<string, string> = { Vary: 'Accept', 'Server-Timing': `asset;dur=${assetMs}` }
  // The design A/B test is over: clear its cookie from returning visitors.
  if (/(?:^|;\s*)skin=/.test(req.headers.get('cookie') ?? '')) extra['Set-Cookie'] = 'skin=; Path=/; Max-Age=0; SameSite=Lax; Secure'
  if (url.pathname === '/') Object.assign(extra, { Link: DISCOVERY_LINK, Vary: 'Accept, Accept-Language, Cookie' })
  const out = finish(res, env, extra)
  if (remember) out.headers.append('Set-Cookie', remember)
  out.headers.set('Cache-Control', 'private, max-age=0, must-revalidate')
  out.headers.delete('etag')
  out.headers.delete('last-modified')
  return out
}

/** Durable Object classes the config binds (wrangler.jsonc). */
export { FishIdRelay } from './fishid/relay'
export { FishIdLedger } from './fishid/ledger'

export default {
  async fetch(req: Request, env: FullEnv, ctx: ExecutionContext) {
    const response = await handle(req, env, p => ctx.waitUntil(p))
    return browserHeaders(response, new URL(req.url).hostname !== DASHBOARD_HOST)
  },

  /**
   * Daily: the affiliate checker, the removed-comment purge, expired sign-in data, kept fish-ID photos past their 6
   * months (fishid/kept.ts), fish-ID transcripts past their year (fishid/transcript.ts), the chat's retries' answers past a day (chat/store.ts) and the day's content totals (KV stats:YYYY-MM-DD, admin/content.ts) — independent, so one
   * failing never blocks the others.
   */
  async scheduled(_: ScheduledController, env: FullEnv): Promise<void> {
    const results = await Promise.allSettled([
      env.DB ? runChecks(env.DB, env, new Date()) : Promise.resolve(),
      env.DB ? purgeRemoved(env.DB, new Date()) : Promise.resolve(),
      env.DB ? purgeExpired(env.DB, new Date()) : Promise.resolve(),
      env.UPLOADS ? sweepKept(env.UPLOADS, new Date()) : Promise.resolve(),
      env.UPLOADS ? sweepRuns(env.UPLOADS, new Date()) : Promise.resolve(),
      env.UPLOADS ? sweepRetries(env.UPLOADS, new Date()) : Promise.resolve(),
      recordSnapshot(env.AB, env.ASSETS, `https://${env.CANONICAL_HOST ?? 'aquatome.com'}`, new Date()),
    ])
    for (const r of results) if (r.status === 'rejected') console.error('scheduled task failed:', r.reason)
  },
} satisfies ExportedHandler<FullEnv>
