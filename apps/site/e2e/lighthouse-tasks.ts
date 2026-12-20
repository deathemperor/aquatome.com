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

/**
 * Each task over `over` ms on the page's main thread (the one that logs its navigation), from Lighthouse's trace
 * (`artifacts.Trace.traceEvents`): when it started after the navigation, how long it ran, and the longest steps inside
 * it, a script's address and line where the trace has them. Times are as measured, not as Lighthouse simulates a phone.
 */
export function longTasks(events: readonly Event[], over = 50): string[] {
  const nav = events.find(e => e.name === 'navigationStart' && e.args?.data?.isLoadingMainFrame === true && /^https?:/.test(String(e.args.data.documentLoaderURL ?? '')))
  if (!nav) return []
  const thread = events.filter(e => e.pid === nav.pid && e.tid === nav.tid && e.ph === 'X' && e.ts >= nav.ts)
  return thread.filter(e => TASK.has(e.name) && (e.dur ?? 0) > over * 1000).map(task => {
    const end = task.ts + task.dur!
    const steps = thread.filter(e => e !== task && !TASK.has(e.name) && e.ts >= task.ts && e.ts + (e.dur ?? 0) <= end && (e.dur ?? 0) >= 1000)
      .sort((a, b) => b.dur! - a.dur!).slice(0, 6).map(e => {
        const { url, lineNumber, functionName, type } = e.args?.data ?? {}
        const where = typeof url === 'string' && url ? ` ${url}${typeof lineNumber === 'number' ? `:${lineNumber}` : ''}` : ''
        return `${e.name}${where}${typeof functionName === 'string' && functionName ? ` ${functionName}` : ''}${typeof type === 'string' ? ` (${type})` : ''} ${ms(e.dur!)} ms`
      })
    return `${ms(task.dur!)} ms at ${ms(task.ts - nav.ts)} ms: ${steps.join(', ') || 'no step of 1 ms or more'}`
  })
}
