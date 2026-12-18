import { PREFIX, type Wanted } from '../wanted'
import { lastDays } from './chart'
import { HIDDEN_BY_OWNER, SHOWN_BY_OWNER } from './comments'
import type { OwnerAct } from './today'
import { dayStart, HOME_TZ, sqlOffset } from './time'

/** The dashboard's reads from D1 and KV: small, read-only, on the tables and keys that exist. Days are the viewer's (`tz`), except where a table keeps its own. */

const align = (days: string[], rows: { d: string; n: number }[]) => {
  const m = new Map(rows.map(r => [r.d, Number(r.n) || 0]))
  return days.map(d => m.get(d) ?? 0)
}

/** Affiliate clicks per day, `n` days ending today. clicks_daily keeps Vietnam's days (affiliate/go.ts vnDate), so these are too. */
export async function clicksByDay(db: D1Database, now: Date, n = 30): Promise<{ days: string[]; clicks: number[] }> {
  const days = lastDays(now, n, HOME_TZ)
  const { results } = await db.prepare('SELECT date AS d, SUM(n) AS n FROM clicks_daily WHERE date >= ? GROUP BY date').bind(days[0]).all<{ d: string; n: number }>()
  return { days, clicks: align(days, results) }
}

export async function livePhotos(db: D1Database): Promise<number> {
  return (await db.prepare("SELECT COUNT(*) AS n FROM photos WHERE status = 'approved'").first<{ n: number }>())?.n ?? 0
}

export type AccountStats = {
  days: string[]
  users: number
  newUsers: number[]
  synced: number
  openSessions: number
  credentials: { kind: string; n: number }[]
  comments: { status: string; n: number }[]
  newComments: number[]
}
/** Accounts (migration 0004) and comments (0002): counts, and per day for 30 days of `tz`'s (created_at is UTC ISO, shifted by the zone's offset). */
export async function accountStats(db: D1Database, now: Date, tz = 'UTC'): Promise<AccountStats> {
  const days = lastDays(now, 30, tz)
  const shift = sqlOffset(tz, now)
  const since = dayStart(days[0]!, tz)
  const [users, perDay, synced, open, credentials, comments, commentsPerDay] = await Promise.all([
    db.prepare('SELECT COUNT(*) AS n FROM users').first<{ n: number }>(),
    db.prepare('SELECT date(created_at, ?) AS d, COUNT(*) AS n FROM users WHERE created_at >= ? GROUP BY d').bind(shift, since).all<{ d: string; n: number }>(),
    db.prepare("SELECT COUNT(DISTINCT user_id) AS n FROM tank_records WHERE kind = 'tank' AND deleted = 0").first<{ n: number }>(),
    db.prepare('SELECT COUNT(*) AS n FROM sessions WHERE expires_at > ?').bind(now.toISOString()).first<{ n: number }>(),
    db.prepare('SELECT kind, COUNT(DISTINCT user_id) AS n FROM credentials GROUP BY kind ORDER BY n DESC').all<{ kind: string; n: number }>(),
    db.prepare('SELECT status, COUNT(*) AS n FROM comments GROUP BY status ORDER BY n DESC').all<{ status: string; n: number }>(),
    db.prepare('SELECT date(created_at, ?) AS d, COUNT(*) AS n FROM comments WHERE created_at >= ? GROUP BY d').bind(shift, since).all<{ d: string; n: number }>(),
  ])
  return {
    days, users: users?.n ?? 0, newUsers: align(days, perDay.results), synced: synced?.n ?? 0, openSessions: open?.n ?? 0,
    credentials: credentials.results, comments: comments.results, newComments: align(days, commentsPerDay.results),
  }
}

/** Every name readers want (worker/wanted.ts), from the keys' metadata: one list call per 1000, at most 5, most readers first. */
export async function listWanted(kv: KVNamespace): Promise<{ names: Wanted[]; more: boolean }> {
  const names: Wanted[] = []
  let cursor: string | undefined
  for (let page = 0; page < 5; page++) {
    const r = await kv.list<Wanted>({ prefix: PREFIX, ...(cursor ? { cursor } : {}) })
    for (const k of r.keys) if (k.metadata && typeof k.metadata.readers === 'number') names.push(k.metadata)
    if (r.list_complete) return { names: sortWanted(names), more: false }
    cursor = r.cursor
  }
  return { names: sortWanted(names), more: true }
}
const sortWanted = (xs: Wanted[]) => xs.sort((a, b) => b.readers - a.readers || b.last.localeCompare(a.last) || a.name.localeCompare(b.name))

export type Waiting = { comments: number; photos: number; oldest: string | null }
/** What the hourly moderation (moderate.yml) hasn't looked at yet: comments without a decision, photos still pending. */
export async function moderationWaiting(db: D1Database): Promise<Waiting> {
  const [c, p] = await Promise.all([
    db.prepare("SELECT COUNT(*) AS n, MIN(created_at) AS oldest FROM comments WHERE status != 'removed' AND decided_at IS NULL").first<{ n: number; oldest: string | null }>(),
    db.prepare("SELECT COUNT(*) AS n, MIN(created_at) AS oldest FROM photos WHERE status = 'pending'").first<{ n: number; oldest: string | null }>(),
  ])
  const oldest = [c?.oldest, p?.oldest].filter((x): x is string => Boolean(x)).sort()[0] ?? null
  return { comments: c?.n ?? 0, photos: p?.n ?? 0, oldest }
}

/**
 * The owner's newest decisions kept with their time: the comment last shown or hidden (admin/comments.ts writes its
 * reason and decided_at), and, where readers' photos are on, the photo last approved (the moderation publishes it with
 * the owner's reason, packages/engine/src/reader-photos.ts) or removed.
 */
export async function ownerActs(db: D1Database, photos: boolean): Promise<OwnerAct[]> {
  type Row = { ref: string; reason: string; at: string }
  const [c, p] = await Promise.all([
    db.prepare('SELECT entity_ref AS ref, reason, decided_at AS at FROM comments WHERE reason IN (?, ?) AND decided_at IS NOT NULL ORDER BY decided_at DESC LIMIT 1')
      .bind(SHOWN_BY_OWNER, HIDDEN_BY_OWNER).first<Row>(),
    photos ? db.prepare("SELECT entity_ref AS ref, reason, decided_at AS at FROM photos WHERE reason IN ('approved by owner', 'removed by owner') AND decided_at IS NOT NULL ORDER BY decided_at DESC LIMIT 1").first<Row>() : null,
  ])
  return [
    ...(c ? [{ kind: c.reason === SHOWN_BY_OWNER ? 'comment-shown' as const : 'comment-hidden' as const, at: c.at, ref: c.ref }] : []),
    ...(p ? [{ kind: p.reason === 'approved by owner' ? 'photo-approved' as const : 'photo-removed' as const, at: p.at, ref: p.ref }] : []),
  ]
}
