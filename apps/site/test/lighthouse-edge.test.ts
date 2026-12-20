import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { endpoints, loadPolicy, monitorPolicy, onlyMonitorBreaks, OWN_REPORT_ONLY, ownCanStand, policyNames, scoreWith, type Issues, type Lhr } from '../e2e/lighthouse-edge'
import { documentHeaders } from '../e2e/lighthouse-headers'
import { browserHeaders } from '../worker/browser-headers'

// Live checks 43558404985 and 43564278975, 14 Nov 2026: on loads Cloudflare's script monitor sampled, every script file
// and request of a page broke the monitor's report-only policy, Chrome logged each, and best-practices read 96 against a
// budget of 100. The fish ID page failed all three tries on one response. The site sent no policy of its own then (it has
// since 26 Nov: the tests of OWN_REPORT_ONLY below).
const MONITOR = "script-src 'unsafe-inline' 'unsafe-eval'; connect-src 'none'; report-uri https://csp-reporting.cloudflare.com/cdn-cgi/script_monitor/report?m=zone-key&s=sample"
const CUT = "script-src 'unsafe-inline' 'unsafe-eval'; connect-src 'none'; report-uri https://csp-reporting.cloudflare.com/cdn-cgi/script_monitor/report"
const PAGE = 'https://aquatome.com/cong-cu/nhan-dien-ca/'
const response = (requestId: string, url: string, type: string, headers: Record<string, string>, status = 200) =>
  ({ method: 'Network.responseReceived', params: { requestId, type, response: { url, status, headers } } })
const extra = (requestId: string, statusCode: number, headers: Record<string, string>) =>
  ({ method: 'Network.responseReceivedExtraInfo', params: { requestId, statusCode, headers } })

test("the main document's headers are read from Lighthouse's log: its own response, not a frame's or a script's", () => {
  const log = [
    { method: 'Network.requestWillBeSent', params: { requestId: '1' } },
    response('1', PAGE, 'Document', { 'Content-Type': 'text/html', 'CF-Cache-Status': 'HIT' }),
    extra('1', 200, { 'content-security-policy-report-only': MONITOR }),
    response('2', 'https://challenges.cloudflare.com/cdn-cgi/challenge-platform/x', 'Document', { 'content-security-policy': "default-src 'none'" }),
    response('3', 'https://aquatome.com/_astro/fish-id-client.js', 'Script', { 'content-type': 'text/javascript' }),
  ]
  expect(documentHeaders(log, PAGE)).toEqual({ 'content-type': 'text/html', 'cf-cache-status': 'HIT', 'content-security-policy-report-only': MONITOR })
  expect(documentHeaders(log, 'https://aquatome.com/other/')).toEqual({})
  // Two documents at the page's address: which one is the page's isn't certain, so neither is read.
  expect(documentHeaders([...log, response('4', PAGE, 'Document', {})], PAGE)).toEqual({})
})

test("a redirect's headers, logged under the same request, aren't taken for the page's", () => {
  // The old address answers 301 with the monitor's policy; the page itself answers 200 with none.
  const log = [
    { method: 'Network.requestWillBeSent', params: { requestId: '1' } },
    extra('1', 301, { location: PAGE, 'content-security-policy-report-only': MONITOR }),
    { method: 'Network.requestWillBeSent', params: { requestId: '1', redirectResponse: { status: 301 } } },
    response('1', PAGE, 'Document', { 'content-type': 'text/html' }),
    extra('1', 200, { 'content-type': 'text/html', 'cf-cache-status': 'HIT' }),
  ]
  expect(documentHeaders(log, PAGE)).toEqual({ 'content-type': 'text/html', 'cf-cache-status': 'HIT' })
  expect(monitorPolicy(documentHeaders(log, PAGE), PAGE)).toBeUndefined()
})

test("the script monitor's policy is told from any other: the whole header, directive for directive, to Cloudflare or the page's host", () => {
  expect(monitorPolicy({ 'content-security-policy-report-only': MONITOR }, PAGE)).toBe(CUT)
  // Reports to the site's own host, as Cloudflare offers; directives in another order, with a trailing semicolon.
  expect(monitorPolicy({ 'content-security-policy-report-only': "connect-src 'none'; script-src 'unsafe-eval' 'unsafe-inline'; report-uri https://aquatome.com/cdn-cgi/script_monitor/report?x;" }, PAGE))
    .toBe("script-src 'unsafe-inline' 'unsafe-eval'; connect-src 'none'; report-uri https://aquatome.com/cdn-cgi/script_monitor/report")
  // Not the monitor's: none; one of the site's own; the monitor's beside one of ours, joined; a policy enforced beside it.
  expect(monitorPolicy({}, PAGE)).toBeUndefined()
  expect(monitorPolicy({ 'content-security-policy-report-only': "script-src 'self'; report-uri /csp" }, PAGE)).toBeUndefined()
  expect(monitorPolicy({ 'content-security-policy-report-only': `${MONITOR}\nscript-src 'self'; report-uri /csp` }, PAGE)).toBeUndefined()
  expect(monitorPolicy({ 'content-security-policy-report-only': `${MONITOR}, script-src 'self'` }, PAGE)).toBeUndefined()
  expect(monitorPolicy({ 'content-security-policy-report-only': MONITOR, 'content-security-policy': "script-src 'self'" }, PAGE)).toBeUndefined()
  // The monitor's report address on a policy that isn't its own: another directive, another source, one left out, or
  // the address on another host, another path or plain http.
  for (const other of [
    `${MONITOR}; img-src 'none'`,
    MONITOR.replace("'unsafe-eval'", "'self'"),
    MONITOR.replace("connect-src 'none'; ", ''),
    MONITOR.replace("connect-src 'none'", "connect-src 'none' https://aquatome.com"),
    MONITOR.replace('csp-reporting.cloudflare.com', 'reports.example.com'),
    MONITOR.replace('/cdn-cgi/script_monitor/report', '/csp/cdn-cgi/script_monitor/report'),
    MONITOR.replace('https://', 'http://'),
    `${MONITOR}; report-uri https://csp-reporting.cloudflare.com/cdn-cgi/script_monitor/report`,
    // Whitespace CSP doesn't split on (Codex's read of 950192592): Chrome reads `'unsafe-inline' 'unsafe-eval'` joined by
    // a no-break space as one invalid source; and any character past printable ASCII.
    MONITOR.replace("'unsafe-inline' 'unsafe-eval'", "'unsafe-inline'\u00a0'unsafe-eval'"),
    MONITOR.replace("connect-src 'none'", "connect-src\u2003'none'"),
    MONITOR.replace('zone-key', 'zoné'),
    MONITOR.replace('; connect-src', ';\rconnect-src'),
  ]) expect(monitorPolicy({ 'content-security-policy-report-only': other }, PAGE), other).toBeUndefined()
})

// Live check 43963219496, 16 Nov 2026, /ca/ on a phone (best-practices 96): the monitor's header as the live site sends
// it, one directive more than Cloudflare's page documents, and the group's address in `reporting-endpoints`. The
// queries here are made up.
const LIVE = `${MONITOR}; report-to cf-csp-endpoint`
const ENDPOINTS = 'cf-csp-endpoint="https://csp-reporting.cloudflare.com/cdn-cgi/script_monitor/report?m=zone-key&s=sample"'

test("the monitor's policy as the live site sends it: a report-to group whose address is Cloudflare's report address too", () => {
  const live = (policy: string, endpoints?: string) =>
    monitorPolicy({ 'content-security-policy-report-only': policy, ...(endpoints === undefined ? {} : { 'reporting-endpoints': endpoints }) }, PAGE)
  expect(live(LIVE, ENDPOINTS)).toBe(`${CUT}; report-to cf-csp-endpoint`)
  // Among other groups (Cloudflare's network-error group), by commas.
  expect(live(LIVE, `cf-nel="https://a.nel.cloudflare.com/report/v4?s=x", ${ENDPOINTS}`)).toBe(`${CUT}; report-to cf-csp-endpoint`)
  // Not the monitor's: the group named nowhere, named twice, on another host, path or plain http, or on another host
  // than its report-uri's; two groups; the group without a name; a group alone, without the documented report-uri.
  for (const [policy, endpoints] of [
    [LIVE, undefined],
    [LIVE, 'other="https://csp-reporting.cloudflare.com/cdn-cgi/script_monitor/report?x"'],
    [LIVE, `${ENDPOINTS}, ${ENDPOINTS}`],
    [LIVE, ENDPOINTS.replace('csp-reporting.cloudflare.com', 'reports.example.com')],
    [LIVE, ENDPOINTS.replace('/cdn-cgi/script_monitor/report', '/csp')],
    [LIVE, ENDPOINTS.replace('https://', 'http://')],
    [LIVE, ENDPOINTS.replace('csp-reporting.cloudflare.com', 'aquatome.com')],
    [`${MONITOR}; report-to cf-csp-endpoint other`, ENDPOINTS],
    [`${MONITOR}; report-to`, ENDPOINTS],
    [`${MONITOR}; report-to cf-csp-endpoint; report-to cf-csp-endpoint`, ENDPOINTS],
    [`script-src 'unsafe-inline' 'unsafe-eval'; connect-src 'none'; report-to cf-csp-endpoint`, ENDPOINTS],
    // Codex's read of 8d0b99747: named again, with a parameter, the later address (which would win) elsewhere.
    [LIVE, `${ENDPOINTS}, cf-csp-endpoint="https://reports.example/r";p=1`],
    [LIVE, `cf-csp-endpoint="https://reports.example/r";p=1, ${ENDPOINTS}`],
    // A field that can't be read whole: a comma left at its end, a quote left open, an escape a string can't have, an
    // address that isn't a string.
    [LIVE, `${ENDPOINTS}, `],
    [LIVE, ENDPOINTS.slice(0, -1)],
    [LIVE, `other="a\\x", ${ENDPOINTS}`],
    [LIVE, 'cf-csp-endpoint=https'],
    // Any parameter, valid or not (Codex's reads of 825cf2c25 and bb58fbba8: `?2`, a decimal too long, base64 that isn't,
    // a tab in a string), or a word run on: the field isn't in the live site's shape.
    [LIVE, `${ENDPOINTS};p=?2`],
    [LIVE, `${ENDPOINTS};p=1x`],
    [LIVE, `${ENDPOINTS};p=(1 2)`],
    [LIVE, `${ENDPOINTS};p=1234567890123.1`],
    [LIVE, `${ENDPOINTS};p=:===:`],
    [LIVE, `${ENDPOINTS};p="\t"`],
    [LIVE, `${ENDPOINTS};p=1`],
    [LIVE, `other="https://reports.example/a\\"b", ${ENDPOINTS}`],
  ] as const) expect(live(policy, endpoints), `${policy} | ${endpoints}`).toBeUndefined()
  // In the live shape, the monitor's group is found: beside a member whose address holds a comma, and in two fields the
  // log joins by a new line.
  for (const endpoints of [`other="https://reports.example/a,b", ${ENDPOINTS}`, `cf-nel="https://a.nel.cloudflare.com/r"\n${ENDPOINTS}`])
    expect(live(LIVE, endpoints), endpoints).toBe(`${CUT}; report-to cf-csp-endpoint`)
})

test("reporting-endpoints is read only in the live site's shape: name=\"address\" members, nothing else", () => {
  expect(endpoints('a="https://x/1", b="https://x/2,3"\nc=""')).toEqual([['a', 'https://x/1'], ['b', 'https://x/2,3'], ['c', '']])
  expect(endpoints('')).toEqual([])
  // A new line left at the end (an empty second field): JavaScript's `$` is the end of the text, not of a line.
  for (const bad of ['a="x",', 'a="x', 'A="x"', 'a="x" b="y"', 'a=x', 'a', 'a="x";p', 'a="\\n"', 'a="\t"', 'a="é"', 'a="x"\n']) expect(endpoints(bad), bad).toBeUndefined()
})

test("the monitor's policy is the load's only when no other response of it has a report-only policy of its own", () => {
  const page = [
    { method: 'Network.requestWillBeSent', params: { requestId: '1' } },
    response('1', PAGE, 'Document', { 'content-type': 'text/html' }),
    extra('1', 200, { 'content-security-policy-report-only': MONITOR }),
    response('3', 'https://aquatome.com/_astro/fish-id-client.js', 'Script', { 'content-type': 'text/javascript' }),
  ]
  expect(loadPolicy(page, PAGE)).toBe(CUT)
  // A frame whose own report-only policy Chrome's issues could be breaking (they don't say which policy): nothing, from
  // either the frame's response or the headers logged beside it. The same for a worker's script.
  const frame = 'https://widget.example/frame/'
  expect(loadPolicy([...page, response('2', frame, 'Document', { 'content-security-policy-report-only': "connect-src 'self'; report-uri /csp" })], PAGE)).toBeUndefined()
  expect(loadPolicy([...page, response('2', frame, 'Document', {}), extra('2', 200, { 'Content-Security-Policy-Report-Only': "connect-src 'self'" })], PAGE)).toBeUndefined()
  expect(loadPolicy([...page, response('4', 'https://aquatome.com/worker.js', 'Script', { 'content-security-policy-report-only': "connect-src 'self'" })], PAGE)).toBeUndefined()
  // A frame of the site's that the monitor sampled too, a frame with an enforced policy only (whose breaks aren't
  // report-only, so they're never excused), and a redirect before the page with a policy of its own: still the monitor's.
  expect(loadPolicy([...page, response('2', 'https://aquatome.com/embed/', 'Document', { 'content-security-policy-report-only': MONITOR })], PAGE)).toBe(CUT)
  // The live site's form, on the page and on such a frame: the same.
  const live = [page[0]!, page[1]!, extra('1', 200, { 'content-security-policy-report-only': LIVE, 'reporting-endpoints': ENDPOINTS }), page[3]!]
  expect(loadPolicy(live, PAGE)).toBe(`${CUT}; report-to cf-csp-endpoint`)
  expect(loadPolicy([...live, response('2', 'https://aquatome.com/embed/', 'Document', { 'content-security-policy-report-only': LIVE, 'reporting-endpoints': ENDPOINTS })], PAGE)).toBe(`${CUT}; report-to cf-csp-endpoint`)
  // Such a frame's headers split between its response and those logged beside it (Codex's read of 8d0b99747): read
  // together, as the page's are. A hop before it, at another status, is read alone.
  const split = [response('2', 'https://aquatome.com/embed/', 'Document', { 'content-security-policy-report-only': LIVE }), extra('2', 200, { 'reporting-endpoints': ENDPOINTS })]
  expect(loadPolicy([...live, ...split], PAGE)).toBe(`${CUT}; report-to cf-csp-endpoint`)
  expect(loadPolicy([...live, extra('2', 302, { 'content-security-policy-report-only': LIVE }), ...split], PAGE)).toBeUndefined()
  // Two responses under one id: each is read, the first's policy too (Codex's read of 825cf2c25), and when both are at
  // the same status beside headers with the monitor's policy (Codex's read of bb58fbba8).
  expect(loadPolicy([...live, response('2', frame, 'Document', { 'content-security-policy-report-only': "connect-src 'self'" }), response('2', frame, 'Document', {})], PAGE)).toBeUndefined()
  expect(loadPolicy([...live, response('2', frame, 'Document', { 'content-security-policy-report-only': "connect-src 'self'" }), response('2', frame, 'Document', { 'content-security-policy-report-only': LIVE }), extra('2', 200, { 'content-security-policy-report-only': LIVE, 'reporting-endpoints': ENDPOINTS })], PAGE)).toBeUndefined()
  // A frame's response with the live policy and group, and beside it another address for that group (Codex's read of
  // c377661b0): the browser could have used either, so it isn't the monitor's.
  expect(loadPolicy([...live, response('2', 'https://aquatome.com/embed/', 'Document', { 'content-security-policy-report-only': LIVE, 'reporting-endpoints': ENDPOINTS }), extra('2', 200, { 'reporting-endpoints': 'cf-csp-endpoint="https://reports.example/r"' })], PAGE)).toBeUndefined()
  // The page's own response with a policy that isn't the monitor's, the headers beside it the monitor's: each is judged.
  expect(loadPolicy([page[0]!, response('1', PAGE, 'Document', { 'content-security-policy-report-only': "connect-src 'self'" }), extra('1', 200, { 'content-security-policy-report-only': MONITOR }), page[3]!], PAGE)).toBeUndefined()
  expect(loadPolicy([...page, response('2', frame, 'Document', { 'content-security-policy': "default-src 'none'" })], PAGE)).toBe(CUT)
  expect(loadPolicy([page[0]!, extra('1', 301, { location: PAGE, 'content-security-policy-report-only': "connect-src 'self'" }), ...page.slice(1)], PAGE)).toBe(CUT)
  // Under the page's own request, headers at another status that aren't a redirect's hop (a 304; a 301 with no location)
  // are judged (Codex's sweep of 4b5d1ad94).
  expect(loadPolicy([...page, extra('1', 304, { 'content-security-policy-report-only': "script-src 'self'; report-uri /csp" })], PAGE)).toBeUndefined()
  expect(loadPolicy([page[0]!, extra('1', 301, { 'content-security-policy-report-only': "connect-src 'self'" }), ...page.slice(1)], PAGE)).toBeUndefined()
  // No monitor on the page: nothing, whatever else the load has.
  expect(loadPolicy(page.filter(e => e.method !== 'Network.responseReceivedExtraInfo'), PAGE)).toBeUndefined()
})

// Live check 50582224143, 20 Dec 2026 11:43, /th/ on a phone: best-practices 96 on two tries in a row, the third
// passing. The site has sent its own report-only policy on every response since 26 Nov (#1874), so a load the monitor
// sampled carries both, on two lines of the header; Chrome logged breaks of /_e, Cloudflare's beacon and its rum
// address, which only the monitor's could make. 28 of 28 tries that failed on `inspector-issues` on 19 and 20 Dec were
// such loads.
const BOTH = `${OWN_REPORT_ONLY}\n${LIVE}`

test("the site's own report-only policy is the one the worker and the static pages send", async () => {
  const sent = browserHeaders(new Response('<!doctype html>', { headers: { 'Content-Type': 'text/html; charset=utf-8' } }), true)
  expect(sent.headers.get('Content-Security-Policy-Report-Only')).toBe(OWN_REPORT_ONLY)
  const statics = readFileSync(new URL('../public/_headers', import.meta.url), 'utf8')
  expect(statics.split('\n').filter(l => /^\s*Content-Security-Policy-Report-Only:/i.test(l)).map(l => l.replace(/^[^:]*:\s*/, '').trim())).toEqual([OWN_REPORT_ONLY])
})

test("the monitor's policy beside the site's own is still the monitor's: the two joined as the log or a fetch joins them", () => {
  const read = (header: string) => monitorPolicy({ 'content-security-policy-report-only': header, 'reporting-endpoints': ENDPOINTS }, PAGE)
  for (const header of [BOTH, `${OWN_REPORT_ONLY}, ${LIVE}`, `${LIVE}\n${OWN_REPORT_ONLY}`, `${LIVE}, ${OWN_REPORT_ONLY}`]) expect(read(header), header).toBe(`${CUT}; report-to cf-csp-endpoint`)
  expect(monitorPolicy({ 'content-security-policy-report-only': `${OWN_REPORT_ONLY}\n${MONITOR}` }, PAGE)).toBe(CUT)
  // Not the monitor's: the site's own alone, or twice; a third policy beside the two; a policy like the site's but not
  // it (one directive more, a trailing semicolon, another report address); the two joined another way; an enforced one.
  for (const header of [
    OWN_REPORT_ONLY,
    `${OWN_REPORT_ONLY}\n${OWN_REPORT_ONLY}`,
    `${BOTH}\nscript-src 'self'; report-uri /csp`,
    `${OWN_REPORT_ONLY}\nscript-src 'self'; report-uri /csp\n${LIVE}`,
    `${OWN_REPORT_ONLY.replace("object-src 'none'", "object-src 'none'; script-src 'self'")}\n${LIVE}`,
    `${OWN_REPORT_ONLY};\n${LIVE}`,
    `${OWN_REPORT_ONLY.replace('/api/csp-report', '/csp')}\n${LIVE}`,
    `${OWN_REPORT_ONLY},${LIVE}`,
    `${OWN_REPORT_ONLY}\n\n${LIVE}`,
    `${OWN_REPORT_ONLY} \n${LIVE}`,
    // The site's own off by one byte, or the monitor's changed.
    `${OWN_REPORT_ONLY.replace("'self'", "'selF'")}\n${LIVE}`,
    `${OWN_REPORT_ONLY}\n${LIVE.replace("connect-src 'none'", "connect-src 'self'")}`,
    `${OWN_REPORT_ONLY}\n${LIVE.replace("'unsafe-eval'", "'self'")}`,
    `${OWN_REPORT_ONLY}\n${LIVE}; img-src 'none'`,
  ]) expect(read(header), header).toBeUndefined()
  expect(monitorPolicy({ 'content-security-policy-report-only': BOTH, 'reporting-endpoints': ENDPOINTS, 'content-security-policy': "script-src 'self'" }, PAGE)).toBeUndefined()
})

test("a load the monitor sampled beside the site's own policy: its breaks are excused, and a break of the site's own isn't", () => {
  const load = [
    { method: 'Network.requestWillBeSent', params: { requestId: '1' } },
    response('1', 'https://aquatome.com/th/', 'Document', { 'content-type': 'text/html' }),
    extra('1', 200, { 'content-security-policy-report-only': BOTH, 'reporting-endpoints': ENDPOINTS }),
    // Every script file of the site carries the site's own policy too (public/_headers).
    response('2', 'https://aquatome.com/_astro/ct.js', 'Script', { 'content-security-policy-report-only': OWN_REPORT_ONLY }),
    extra('2', 200, { 'content-security-policy-report-only': OWN_REPORT_ONLY }),
  ]
  const policy = loadPolicy(load, 'https://aquatome.com/th/')
  expect(policy).toBe(`${CUT}; report-to cf-csp-endpoint`)
  const breaks = [
    { isReportOnly: true, violatedDirective: 'connect-src', contentSecurityPolicyViolationType: 'kURLViolation', blockedURL: 'https://aquatome.com/_e' },
    { isReportOnly: true, violatedDirective: 'script-src-elem', contentSecurityPolicyViolationType: 'kURLViolation', blockedURL: 'https://static.cloudflareinsights.com/beacon.min.js' },
    { isReportOnly: true, violatedDirective: 'connect-src', contentSecurityPolicyViolationType: 'kURLViolation', blockedURL: 'https://cloudflareinsights.com/cdn-cgi/rum' },
  ]
  expect(onlyMonitorBreaks({ contentSecurityPolicyIssue: breaks }, policy)).toBe(true)
  // A break of the site's own policy beside them (an <object>, a <base>) is the page's; so is a script break a policy
  // enforced made, and an issue of any other kind Lighthouse counts.
  expect(onlyMonitorBreaks({ contentSecurityPolicyIssue: [...breaks, { ...breaks[0], violatedDirective: 'object-src' }] }, policy)).toBe(false)
  expect(onlyMonitorBreaks({ contentSecurityPolicyIssue: [...breaks, { ...breaks[0], violatedDirective: 'base-uri' }] }, policy)).toBe(false)
  expect(onlyMonitorBreaks({ contentSecurityPolicyIssue: [...breaks, { ...breaks[1], isReportOnly: false }] }, policy)).toBe(false)
  for (const kind of ['mixedContentIssue', 'cookieIssue', 'blockedByResponseIssue', 'heavyAdIssue']) {
    expect(onlyMonitorBreaks({ contentSecurityPolicyIssue: breaks, [kind]: [{}] }, policy), kind).toBe(false)
  }
  // A script or a frame with a policy that isn't the site's own alone: nothing.
  expect(loadPolicy([...load, response('3', 'https://aquatome.com/_astro/b.js', 'Script', { 'content-security-policy-report-only': `${OWN_REPORT_ONLY}\nconnect-src 'self'` })], 'https://aquatome.com/th/')).toBeUndefined()
  expect(loadPolicy([...load, response('3', 'https://widget.example/frame/', 'Document', { 'content-security-policy-report-only': OWN_REPORT_ONLY.replace('base-uri', 'script-src') })], 'https://aquatome.com/th/')).toBeUndefined()
})

test("the site's own policy stands beside the monitor's only while it names no directive an excused break is of or falls back to", () => {
  expect(ownCanStand(OWN_REPORT_ONLY)).toBe(true)
  // Worked out from the policy: one naming any of them, in any case, leaves the monitor's breaks beside it unexcused.
  for (const name of ['default-src', 'script-src', 'script-src-elem', 'worker-src', 'child-src', 'connect-src', 'Script-Src']) {
    const own = `${OWN_REPORT_ONLY.replace('; report-uri', `; ${name} 'self'; report-uri`)}`
    expect(ownCanStand(own), name).toBe(false)
    const headers = { 'content-security-policy-report-only': `${own}\n${LIVE}`, 'reporting-endpoints': ENDPOINTS }
    expect(monitorPolicy(headers, PAGE, own), name).toBeUndefined()
    const load = [response('1', PAGE, 'Document', { 'content-type': 'text/html' }), extra('1', 200, headers)]
    expect(loadPolicy(load, PAGE, own), name).toBeUndefined()
  }
  // Nothing, two policies, or a character past printable ASCII: none may stand.
  for (const own of ['', `${OWN_REPORT_ONLY}\n${OWN_REPORT_ONLY}`, `${OWN_REPORT_ONLY}, img-src 'none'`, OWN_REPORT_ONLY.replace(' ', '\u00a0')]) expect(ownCanStand(own), own).toBe(false)
})

test("a report-only policy is logged by its directives' names: nothing of a report address, its query split by a comma or not", () => {
  expect(policyNames(MONITOR)).toBe('script-src connect-src report-uri')
  const header = "script-src 'self'; report-uri https://reports.example/r?example=first,second&key=fictional;secret=1; img-src x"
  expect(policyNames(header)).toBe('script-src report-uri ? img-src')
  for (const word of ['example', 'first', 'second', 'fictional', 'secret', 'reports']) expect(policyNames(header)).not.toContain(word)
})

const scriptBreak = { isReportOnly: true, violatedDirective: 'script-src-elem', contentSecurityPolicyViolationType: 'kURLViolation', blockedURL: 'https://aquatome.com/_astro/a.js' }
const requestBreak = { isReportOnly: true, violatedDirective: 'connect-src', contentSecurityPolicyViolationType: 'kURLViolation', blockedURL: 'https://aquatome.com/pagefind/pagefind.js' }

test("only the monitor's own breaks are excused: report-only, of what its policy covers, and no issue of another kind", () => {
  const policy = monitorPolicy({ 'content-security-policy-report-only': MONITOR }, PAGE)
  const issues = (csp: readonly object[], more: Issues = {}): Issues => ({ mixedContentIssue: [], cookieIssue: [], contentSecurityPolicyIssue: csp, ...more })
  expect(onlyMonitorBreaks(issues([scriptBreak, requestBreak]), policy)).toBe(true)
  // The same breaks with no monitor on the document; or nothing logged.
  expect(onlyMonitorBreaks(issues([scriptBreak]), undefined)).toBe(false)
  expect(onlyMonitorBreaks(issues([]), policy)).toBe(false)
  expect(onlyMonitorBreaks(undefined, policy)).toBe(false)
  // A cookie issue beside them is the page's.
  expect(onlyMonitorBreaks(issues([scriptBreak], { cookieIssue: [{ cookieWarningReasons: ['WarnSameSiteUnspecifiedCrossSiteContext'] }] }), policy)).toBe(false)
  // A policy enforced, as one in the page's own <meta> would be, broken beside the monitor's: the page's.
  expect(onlyMonitorBreaks(issues([scriptBreak, { ...scriptBreak, isReportOnly: false }]), policy)).toBe(false)
  // Breaks the monitor's policy can't make: an image (it has no img-src), an inline script or eval (it allows both).
  expect(onlyMonitorBreaks(issues([{ ...scriptBreak, violatedDirective: 'img-src' }]), policy)).toBe(false)
  expect(onlyMonitorBreaks(issues([{ ...scriptBreak, contentSecurityPolicyViolationType: 'kInlineViolation' }]), policy)).toBe(false)
  expect(onlyMonitorBreaks(issues([{ ...scriptBreak, isReportOnly: undefined }]), policy)).toBe(false)
})

// Best practices as Lighthouse 13 weighs it: an audit not applicable doesn't count.
const lhr = (issuesScore: number, more: Lhr['audits'] = {}): Lhr => ({
  categories: { 'best-practices': { auditRefs: [{ id: 'inspector-issues', weight: 1 }, { id: 'errors-in-console', weight: 1 }, { id: 'is-on-https', weight: 5 }, { id: 'deprecations', weight: 5 }, { id: 'charset', weight: 1 }, { id: 'valid-source-maps', weight: 0 }, { id: 'notification-on-start', weight: 1 }, { id: 'image-aspect-ratio', weight: 1 }, { id: 'doctype', weight: 1 }, { id: 'paste-preventing-inputs', weight: 3 }, { id: 'geolocation-on-start', weight: 1 }, { id: 'third-party-cookies', weight: 5 }] } },
  audits: {
    'inspector-issues': { score: issuesScore, scoreDisplayMode: 'binary' },
    'errors-in-console': { score: 1, scoreDisplayMode: 'binary' }, 'is-on-https': { score: 1, scoreDisplayMode: 'binary' },
    deprecations: { score: 1, scoreDisplayMode: 'binary' }, charset: { score: 1, scoreDisplayMode: 'binary' },
    'valid-source-maps': { score: 0, scoreDisplayMode: 'binary' }, 'notification-on-start': { score: 1, scoreDisplayMode: 'binary' },
    'image-aspect-ratio': { score: 1, scoreDisplayMode: 'binary' }, doctype: { score: 1, scoreDisplayMode: 'binary' },
    'paste-preventing-inputs': { score: 1, scoreDisplayMode: 'binary' }, 'geolocation-on-start': { score: 1, scoreDisplayMode: 'binary' },
    'third-party-cookies': { score: null, scoreDisplayMode: 'notApplicable' },
    ...more,
  },
})

test('a score is counted as Lighthouse counts it, with the excused audit taken as passed', () => {
  expect(scoreWith(lhr(0), 'best-practices')).toBe(95)
  expect(scoreWith(lhr(0), 'best-practices', ['inspector-issues'])).toBe(100)
  // Another audit failing still costs the page: 19 of 20 passed.
  expect(scoreWith(lhr(0, { charset: { score: 0, scoreDisplayMode: 'binary' } }), 'best-practices', ['inspector-issues'])).toBe(95)
})

test('an audit that errored leaves the category with no score, as in Lighthouse, even with the issues excused', () => {
  const errored = lhr(0, { 'errors-in-console': { score: null, scoreDisplayMode: 'error' } })
  expect(scoreWith(errored, 'best-practices', ['inspector-issues'])).toBeNull()
  expect(scoreWith(errored, 'best-practices')).toBeNull()
  // The excused audit itself errored, or a weighted audit is missing from the report (Codex's sweep of 4b5d1ad94): no
  // score, not 100.
  expect(scoreWith(lhr(0, { 'inspector-issues': { score: null, scoreDisplayMode: 'error' } }), 'best-practices', ['inspector-issues'])).toBeNull()
  const missing = lhr(0)
  delete missing.audits.charset
  expect(scoreWith(missing, 'best-practices', ['inspector-issues'])).toBeNull()
})
