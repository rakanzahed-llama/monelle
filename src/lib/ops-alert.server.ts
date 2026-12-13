/**
 * Reads the last week's error reports and Ask Monelle's cost, and emails whoever runs Monelle
 * through Resend when something needs a look (see ops-alert.ts for what's in it).
 * Server only, with the service role: called by the /api/cron/alerts job, never by a user.
 */
import { buildAlert, type AlertInput } from './ops-alert'
import { LOCAL_RELEASE, releaseName, serverEnv } from './server-env.server'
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

/** `errors` is how many the live site logged in the last 24 hours, whether or not they were worth an email. */
export type AlertRun = { sent: boolean; configured: boolean; missing?: string[]; errors: number }

export async function runDailyAlert(now = new Date()): Promise<AlertRun> {
  const env = serverEnv()
  const db = getServiceSupabase()
  const ago = (days: number) => new Date(now.getTime() - days * 24 * 60 * 60 * 1000).toISOString()
  const dayAgo = ago(1)
  const monthStart = `${now.toISOString().slice(0, 7)}-01T00:00:00Z`

  // Errors from tests and local runs are in the log too, but only the live site's are worth an email.
  // A week of them, to tell a one-off from something that keeps happening.
  const [errors, aiDay, aiMonth] = await Promise.all([
    all<{ created_at: string; source: string; route: string | null; message: string; release: string | null }>((a, b) =>
      db.from('error_reports').select('created_at, source, route, message, release').gte('created_at', ago(7)).or(`release.is.null,release.neq.${LOCAL_RELEASE}`).order('id').range(a, b),
    ),
    all<{ cost_usd: number }>((a, b) => db.from('ai_usage').select('cost_usd').gte('created_at', dayAgo).order('id').range(a, b)),
    all<{ cost_usd: number }>((a, b) => db.from('ai_usage').select('cost_usd').gte('created_at', monthStart).order('id').range(a, b)),
  ])
  const sum = (rows: { cost_usd: number }[]) => rows.reduce((t, r) => t + Number(r.cost_usd), 0)
  const lastDay = errors.filter((e) => Date.parse(e.created_at) >= Date.parse(dayAgo)).length

  const input: AlertInput = {
    now,
    release: releaseName(),
    errors: errors.map((e) => ({ at: e.created_at, source: e.source === 'server' ? 'server' : 'client', route: e.route, message: e.message, release: e.release })),
    aiDay: { questions: aiDay.length, cost: sum(aiDay) },
    aiMonthCost: sum(aiMonth),
    aiDailyLimit: env.ALERT_AI_DAILY_USD,
    aiMonthlyLimit: env.ALERT_AI_MONTHLY_USD,
  }
  const email = buildAlert(input)
  // Names only, never values: which settings are missing or mistyped.
  const missing = (['RESEND_API_KEY', 'ALERT_EMAIL_TO', 'ALERT_EMAIL_FROM'] as const).filter((k) => !env[k])
  const configured = missing.length === 0
  if (!configured) console.warn(`Alert email is off: check ${missing.join(', ')} in the host's settings`)
  if (!email || !configured) return { sent: false, configured, ...(configured ? {} : { missing }), errors: lastDay }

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
  return { sent: true, configured, errors: lastDay }
}
