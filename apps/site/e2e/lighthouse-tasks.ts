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
/** An address without its query (a report address's is the zone's, as in lighthouse-headers.ts), and not too long. */
const address = (url: string) => { const u = url.replace(/\?.*/s, '?…'); return u.length > 120 ? `${u.slice(0, 119)}…` : u }

/**
 * The tasks over `over` ms on the page's main thread (the one that logs the page's last navigation, as Lighthouse takes
 * it), from Lighthouse's trace (`artifacts.Trace.traceEvents`), the ten longest at most, in the order they ran: when each
 * started after the navigation, how long it ran, and its longest steps, a script's address and line (as the trace gives
 * it) where it has them. Times are as measured: Lighthouse slows a phone's processor four times over in its blocking
 * time, so the spec asks for the tasks over 50 ms once slowed.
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
        const { url, lineNumber, functionName, type } = e.args?.data ?? {}
        const where = typeof url === 'string' && url ? ` ${address(url)}${typeof lineNumber === 'number' ? `:${lineNumber}` : ''}` : ''
        return `${e.name}${where}${typeof functionName === 'string' && functionName ? ` ${functionName}` : ''}${typeof type === 'string' ? ` (${type})` : ''} ${ms(e.dur!)} ms`
      })
    return `${ms(task.dur!)} ms at ${ms(task.ts - nav.ts)} ms: ${steps.join(', ') || 'no step of 1 ms or more'}`
  })
}
