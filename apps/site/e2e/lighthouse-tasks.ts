/**
 * What ran in a load's long tasks, for the log of a load over its blocking-time budget (lighthouse.spec.ts). On 20 Dec
 * every phone try over it on the live site (five, in watch runs 50566142005, 50568934838 and 50579813327) had one task,
 * of 70 to 867 ms, starting 55 to 90 ms after the document had come in, its time spent running script Lighthouse puts on
 * the page itself; each page's last try had none. The saved reports keep no trace to tell which script it was. The check
 * itself doesn't read this.
 */
type Event = { name: string; ph: string; ts: number; dur?: number; pid: number; tid: number; args?: { data?: Record<string, unknown> } }

const ms = (us: number) => Math.round(us / 1000)
/** A top-level task on a thread, by the name the trace gives it in this Chrome and in older ones. */
const TASK = new Set(['RunTask', 'ThreadControllerImpl::RunTask'])
/** At most `n` characters. */
const cap = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s)
/**
 * An address without its query or fragment (a report address's query is the zone's, as in lighthouse-headers.ts), or a
 * name and password before its host.
 */
const address = (url: string) => cap(url.replace(/\/\/[^/@]*@/g, '//').replace(/([?#]).*/s, '$1…'), 120)

/**
 * The tasks over `over` ms on the page's main thread (the one that logs the page's last navigation, as Lighthouse takes
 * it), from Lighthouse's trace (`artifacts.Trace.traceEvents`), the ten longest at most, in the order they ran: when each
 * started after the navigation, how long it ran, and its longest steps, a script's address, line and column (as the trace
 * gives them: one line can hold several inline scripts) where it has them. Times are as measured: Lighthouse slows a
 * phone's processor four times over in its blocking time, so the spec asks for the tasks over 50 ms once slowed.
 */
export function longTasks(events: readonly Event[] = [], over = 50): string[] {
  const nav = events.findLast(e => e.name === 'navigationStart' && e.args?.data?.isLoadingMainFrame === true && /^https?:/.test(String(e.args.data.documentLoaderURL ?? '')))
  if (!nav) return []
  const thread = events.filter(e => e.pid === nav.pid && e.tid === nav.tid && e.ph === 'X' && e.ts >= nav.ts && (e.dur ?? 0) > 0)
  const tasks = thread.filter(e => TASK.has(e.name) && e.dur! > over * 1000).sort((a, b) => b.dur! - a.dur!).slice(0, 10).sort((a, b) => a.ts - b.ts)
  return tasks.map(task => {
    const end = task.ts + task.dur!
    const steps = thread.filter(e => !TASK.has(e.name) && e.ts >= task.ts && e.ts + e.dur! <= end && e.dur! >= 1000)
      .sort((a, b) => b.dur! - a.dur!).slice(0, 6).map(e => {
        const { url, lineNumber, columnNumber, functionName, type } = e.args?.data ?? {}
        const line = typeof lineNumber === 'number' ? `:${lineNumber}${typeof columnNumber === 'number' ? `:${columnNumber}` : ''}` : ''
        const where = typeof url === 'string' && url ? ` ${address(url)}${line}` : ''
        return `${cap(e.name, 60)}${where}${typeof functionName === 'string' && functionName ? ` ${cap(functionName, 60)}` : ''}${typeof type === 'string' ? ` (${cap(type, 30)})` : ''} ${ms(e.dur!)} ms`
      })
    return `${ms(task.dur!)} ms at ${ms(task.ts - nav.ts)} ms: ${steps.join(', ') || 'no step of 1 ms or more'}`
  })
}

/**
 * The log's lines for a try over its blocking-time budget (`head` names it): its long tasks from Lighthouse's trace
 * (`artifacts.Trace`), those over 50 ms once slowed by the try's own `slowdown`, eleven lines at most. Whatever the trace
 * holds, or if there is none, this returns a line and never throws: the try has already missed its budget, and nothing
 * here may change what the check decides.
 */
export function blockingLog(head: string, trace: unknown, slowdown: unknown): string {
  try {
    const over = 50 / (typeof slowdown === 'number' && slowdown > 0 ? slowdown : 1)
    const events = (trace as { traceEvents?: unknown } | null | undefined)?.traceEvents
    if (!Array.isArray(events)) return `${head}: no trace to read`
    const tasks = longTasks(events as Event[], over)
    return `${head}, its tasks over ${over} ms as measured\n${tasks.map(t => `  ${t}`).join('\n') || '  (none in the trace)'}`
  } catch (e) {
    let why = 'no reason given'
    try { why = address(String(e).replace(/\s+/g, ' ')) } catch { /* an error that can't be told: the line says so */ }
    return `${head}: the trace couldn't be read (${why})`
  }
}
