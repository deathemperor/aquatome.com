// The meter by route (the chief of staff, 26 Dec): an address for this Mac's hit script, behind the dashboard token, that
// answers 226, a status nothing else of ours answers, so Cloudflare's invocations by status show its CPU apart from every
// other request. GET /_ab/probe/<kind>:
//   floor                                          nothing: the route's own cost
//   fold?pack=0.5|1.5|5.1&at=first|middle|last     one range map out of a pack, read as a fold would serve it (probe-pack.ts);
//                                                  x-pack-bytes says the pack's size, which a build with few maps keeps short
//   route?r=content|overview|app|scoreboard|quality   that route's own loads and render (TWINS); it answers the length
//                                                  alone, never the page
//   bucket?path=<address>                          one file of the three groups the bucket holds (site-files.ts), read by
//                                                  the code its address uses, from the bucket alone (never the static copy)
// 226 only for a whole run: a bad ask answers 400, and a run with a part that failed, or that throws, 503.
import { adminRoute, bearerOk, loadContentPage, loadScoreboard, loadToday, SECTIONS, type AdminEnv } from './dashboard'
import { contentPage } from './admin/content-page'
import { scoreboardPage } from './admin/scoreboard'
import { isFailed } from './admin/shell'
import { HOME_TZ } from './admin/time'
import { todayPage } from './admin/today'
import { dashboardJson } from './owner-api'
import { PACK_BYTES, PACK_DIR, readPacked } from './probe-pack'
import { readSiteFile, siteFileGroup, type SiteFilesEnv } from './site-files'

export const PROBE_STATUS = 226
const PLACES = { first: () => 0, middle: (n: number) => Math.floor(n / 2), last: (n: number) => n - 1 }
const HEADERS = { 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow' }
const answer = (body: BodyInit | null, extra: Record<string, string> = {}) => new Response(body, { status: PROBE_STATUS, headers: { ...HEADERS, ...extra } })
const refuse = (status: 400 | 503, why: string) => new Response(why, { status, headers: HEADERS })

/** The names of a load's parts that failed (each part fails on its own, and the page draws a box for it). */
const failedOf = (d: object) => Object.entries(d).flatMap(([k, v]) => (isFailed(v) ? [k] : []))
type Run = { text: string; failed: string[] }
/**
 * The dashboard's five routes the meter registers (26 Dec), each as its route runs it: the overview's page, the app's
 * overview (GET /api/owner/dashboard), the content page, the scoreboard's page, and quality.json, the writers' rewrite
 * queue. Left out: the owner's sign-in check, which the token stands in for, and, on the dashboard's own host once Access
 * guards it, Access's check and the pass that rewrites the page's links (dashboard-host.ts).
 */
const TWINS: Record<string, (req: Request, env: AdminEnv, origin: string, now: Date) => Promise<Run>> = {
  overview: async (_req, env, origin, now) => {
    const t = await loadToday(env, new URL('/_ab/', origin), now, HOME_TZ)
    return { text: todayPage(t), failed: failedOf(t) }
  },
  // The reply whole, as owner-api.ts sends it.
  app: async (_req, env, origin, now) => {
    const t = await loadToday(env, new URL('/api/owner/dashboard', origin), now, HOME_TZ)
    return { text: JSON.stringify({ tz: HOME_TZ, ...dashboardJson(t), sections: SECTIONS.map(({ key, name }) => ({ key, name })) }), failed: failedOf(t) }
  },
  content: async (_req, env, origin, now) => {
    const d = await loadContentPage(env, new URL('/_ab/noi-dung/', origin), now, HOME_TZ)
    return { text: contentPage(d), failed: failedOf(d) }
  },
  scoreboard: async (_req, env, origin, now) => {
    const s = await loadScoreboard(env, new URL('/_ab/thanh-cong/', origin), now)
    return { text: scoreboardPage(s, HOME_TZ), failed: Object.keys(s.failed) }
  },
  // The route itself, with the probe's own token.
  quality: async (req, env, origin, now) => {
    const u = new URL('/_ab/noi-dung/quality.json', origin)
    const res = await adminRoute(new Request(u, { headers: { authorization: req.headers.get('authorization') ?? '' } }), u, env, now)
    return { text: await res.text(), failed: res.status === 200 ? [] : [`quality.json answered ${res.status}`] }
  },
}

export async function probeRoute(req: Request, url: URL, env: AdminEnv, now = new Date()): Promise<Response> {
  if (req.method !== 'GET' || !bearerOk(req, env.AB_DASH_TOKEN)) return new Response('Not found', { status: 404 })
  const kind = url.pathname.slice('/_ab/probe/'.length)
  const q = url.searchParams
  try {
    if (kind === 'floor') return answer(null)
    if (kind === 'fold') {
      const pack = q.get('pack') ?? ''
      const at = q.get('at') ?? ''
      if (!Object.hasOwn(PACK_BYTES, pack) || !Object.hasOwn(PLACES, at)) return refuse(400, '?pack=0.5|1.5|5.1&at=first|middle|last')
      if (!env.ASSETS) return refuse(503, 'no ASSETS')
      const res = await env.ASSETS.fetch(new Request(new URL(`${PACK_DIR}${pack}.pack`, url.origin)))
      if (!res.ok || !res.body) return refuse(503, `the pack answered ${res.status}`)
      const file = await readPacked(res.body, names => names[PLACES[at as keyof typeof PLACES](names.length)])
      return file ? answer(file, { 'x-pack-bytes': res.headers.get('content-length') ?? 'unknown' }) : refuse(503, 'the pack has no such file')
    }
    if (kind === 'route') {
      const r = q.get('r') ?? ''
      if (!Object.hasOwn(TWINS, r)) return refuse(400, `?r=${Object.keys(TWINS).join('|')}`)
      const run = await TWINS[r]!(req, env, url.origin, now)
      if (run.failed.length) return refuse(503, `failed: ${run.failed.join(', ')}`)
      return answer(String(new TextEncoder().encode(run.text).length))
    }
    if (kind === 'bucket') {
      const path = q.get('path') ?? ''
      if (!siteFileGroup(path)) return refuse(400, '?path=<an address of the markdown copies, /pagefind/ or /app/range/>')
      // SITE_FILES_IN_DEPLOY 'no': the read as it runs once the static copies have gone, so a miss can't fall back to one.
      const res = await readSiteFile(path, url, { ...(env as SiteFilesEnv), SITE_FILES_IN_DEPLOY: 'no' })
      if (res.status !== 200 || res.headers.get('x-site-file') !== 'bucket') return refuse(503, `the bucket answered ${res.status}`)
      return answer(res.body, { 'content-type': res.headers.get('content-type') ?? 'application/octet-stream' })
    }
    return refuse(400, 'kinds: floor, fold, route, bucket')
  } catch {
    return refuse(503, 'the probe failed')
  }
}
