/**
 * Reads the last day's error reports and Ask Monelle usage, and emails whoever runs Monelle
 * through Resend when something needs a look (see ops-alert.ts for what's in it).
 * Server only, with the service role: called by the /api/cron/alerts job, never by a user.
 */
import { buildAlert, type AlertInput } from './ops-alert'
import { LOCAL_RELEASE, serverEnv } from './server-env.server'
import { getServiceSupabase } from './supabase/service.server'

const PAGE = 1000

/** Every row, a page at a time (the database returns at most 1,000 per request). */
async function all<T>(query: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = []
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await query(from, from + PAGE - 1)
    if (error) throw new Error(`alert query failed: ${error.message}`)
    out.push(...(data ?? []))
    if (!data || data.length < PAGE) return out
  }
}

export type AlertRun = { sent: boolean; configured: boolean; missing?: string[]; errors: number }

export async function runDailyAlert(now = new Date()): Promise<AlertRun> {
  const env = serverEnv()
  const db = getServiceSupabase()
  const dayAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString()
  const monthStart = `${now.toISOString().slice(0, 7)}-01T00:00:00Z`

  // Errors from tests and local runs are in the log too, but only the live site's are worth an email.
  const [errors, aiDay, aiMonth] = await Promise.all([
    all<{ source: string; route: string | null }>((a, b) => db.from('error_reports').select('source, route').gte('created_at', dayAgo).or(`release.is.null,release.neq.${LOCAL_RELEASE}`).order('id').range(a, b)),
    all<{ status: string; cost_usd: number }>((a, b) => db.from('ai_usage').select('status, cost_usd').gte('created_at', dayAgo).order('id').range(a, b)),
    all<{ cost_usd: number }>((a, b) => db.from('ai_usage').select('cost_usd').gte('created_at', monthStart).order('id').range(a, b)),
  ])

  const input: AlertInput = {
    today: now.toISOString().slice(0, 10),
    errors: errors.map((e) => ({ source: e.source === 'server' ? 'server' : 'client', route: e.route })),
    aiLastDay: aiDay.map((r) => ({ status: r.status === 'failed' ? 'failed' : r.status === 'done' ? 'done' : 'started', cost: Number(r.cost_usd) })),
    aiMonthCost: aiMonth.reduce((t, r) => t + Number(r.cost_usd), 0),
    aiDailyLimit: env.ALERT_AI_DAILY_USD,
    aiMonthlyLimit: env.ALERT_AI_MONTHLY_USD,
  }
  const email = buildAlert(input)
  // Names only, never values: which settings are missing or mistyped.
  const missing = (['RESEND_API_KEY', 'ALERT_EMAIL_TO', 'ALERT_EMAIL_FROM'] as const).filter((k) => !env[k])
  const configured = missing.length === 0
  if (!configured) console.warn(`Alert email is off: check ${missing.join(', ')} in the host's settings`)
  if (!email || !configured) return { sent: false, configured, ...(configured ? {} : { missing }), errors: errors.length }

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: env.ALERT_EMAIL_FROM, to: [env.ALERT_EMAIL_TO], subject: email.subject, text: email.text }),
  })
  if (!res.ok) {
    // Resend's reason is about our own settings (sender, domain, key), never about a user.
    const reason = ((await res.json().catch(() => null)) as { message?: string } | null)?.message ?? ''
    throw new Error(`Resend ${res.status}: ${reason.slice(0, 200)}`)
  }
  return { sent: true, configured, errors: errors.length }
}
