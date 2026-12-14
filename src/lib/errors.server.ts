import { scrub, scrubRoute } from './scrub'
import { releaseName } from './server-env.server'
import { getServiceSupabase } from './supabase/service.server'

/** Per signed-in user, and for everyone signed out together, per hour. */
const PER_USER_PER_HOUR = 30
const ANONYMOUS_PER_HOUR = 300

export interface ErrorReport {
  source: 'client' | 'server'
  message: string
  stack?: string | null
  route?: string | null
  userAgent?: string | null
}

/**
 * Saves a scrubbed error to the private error_reports table. Never throws: a
 * failure to log must not turn into a second error for her.
 */
export async function logError(r: ErrorReport, userId: string | null): Promise<void> {
  try {
    const db = getServiceSupabase()
    const since = new Date(Date.now() - 3_600_000).toISOString()
    const recent = userId
      ? db.from('error_reports').select('id', { count: 'exact', head: true }).eq('user_id', userId).gte('created_at', since)
      : db.from('error_reports').select('id', { count: 'exact', head: true }).is('user_id', null).gte('created_at', since)
    const { count } = await recent
    if ((count ?? 0) >= (userId ? PER_USER_PER_HOUR : ANONYMOUS_PER_HOUR)) return
    const { error } = await db.from('error_reports').insert({
      user_id: userId,
      source: r.source,
      message: scrub(r.message || 'Unknown error', 500),
      stack: r.stack ? scrub(r.stack, 4000) : null,
      route: r.route ? scrubRoute(r.route) : null,
      release: releaseName(),
      user_agent: r.userAgent ? r.userAgent.slice(0, 300) : null,
    })
    // The daily alert checks the log can be written to, so this doesn't go unnoticed.
    if (error) console.error('Could not save an error report', error.code)
  } catch {
    console.error('Could not save an error report')
  }
}

/** For server code: log an unexpected error with where it happened. */
export function logServerError(route: string, e: unknown, userId: string | null = null): Promise<void> {
  const err = e instanceof Error ? e : new Error(String(e))
  console.error(`${route}:`, scrub(err.message, 300))
  return logError({ source: 'server', message: `${err.name}: ${err.message}`, stack: err.stack ?? null, route }, userId)
}
