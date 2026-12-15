/**
 * Reads the last week's error reports and Ask Monelle's cost, and emails whoever runs Monelle
 * through Resend when something needs a look (see ops-alert.ts for what's in it).
 * Server only, with the service role: called by the /api/cron/alerts job, never by a user.
 */
import { allRows } from './all-rows'
import { errorCode } from './failures'
import { LOG_CHECK, buildAlert, logBrokenAlert, type AlertEmail, type AlertInput } from './ops-alert'
import { LOCAL_RELEASE, releaseName, serverEnv } from './server-env.server'
import { getServiceSupabase } from './supabase/service.server'

const DAY = 24 * 60 * 60 * 1000

type Env = ReturnType<typeof serverEnv>

/** Writes one line to the error log and takes it out again. Throws if it can't: then real errors aren't being saved either. */
async function checkLogWorks(): Promise<void> {
  const db = getServiceSupabase()
  const { data, error } = await db.from('error_reports').insert({ source: 'server', route: '/api/cron/alerts', message: LOG_CHECK, release: releaseName() }).select('id').single()
  if (error) throw error
  const gone = await db.from('error_reports').delete().eq('id', data.id)
  if (gone.error) throw gone.error
}

async function sendEmail(env: Env, email: AlertEmail): Promise<void> {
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
}

/** `errors` is how many the live site logged in the last 24 hours, whether or not they were worth an email. */
export type AlertRun = { sent: boolean; configured: boolean; missing?: string[]; errors: number }

export async function runDailyAlert(now = new Date()): Promise<AlertRun> {
  const env = serverEnv()
  // Names only, never values: which settings are missing or mistyped.
  const missing = (['RESEND_API_KEY', 'ALERT_EMAIL_TO', 'ALERT_EMAIL_FROM'] as const).filter((k) => !env[k])
  const configured = missing.length === 0
  if (!configured) console.warn(`Alert email is off: check ${missing.join(', ')} in the host's settings`)

  let input: AlertInput
  try {
    await checkLogWorks()
    input = await readDay(env, now)
  } catch (e) {
    // It can't go in the log, so this email is the only way to hear about it.
    console.error('The error log check failed', errorCode(e))
    if (!configured) throw e
    await sendEmail(env, logBrokenAlert(errorCode(e)))
    return { sent: true, configured, errors: 0 }
  }
  const lastDay = input.errors.filter((e) => Date.parse(e.at) >= now.getTime() - DAY).length
  const email = buildAlert(input)
  if (!email || !configured) return { sent: false, configured, ...(configured ? {} : { missing }), errors: lastDay }
  await sendEmail(env, email)
  return { sent: true, configured, errors: lastDay }
}

async function readDay(env: Env, now: Date): Promise<AlertInput> {
  const db = getServiceSupabase()
  const ago = (days: number) => new Date(now.getTime() - days * DAY).toISOString()
  const monthStart = `${now.toISOString().slice(0, 7)}-01T00:00:00Z`

  // Errors from tests and local runs are in the log too, but only the live site's are worth an email.
  // A week of them, to tell a one-off from something that keeps happening.
  const [errors, aiDay, aiMonth] = await Promise.all([
    allRows((a, b) =>
      db.from('error_reports').select('created_at, source, route, message, release').gte('created_at', ago(7)).neq('message', LOG_CHECK).or(`release.is.null,release.neq.${LOCAL_RELEASE}`).order('id').range(a, b),
    ),
    allRows((a, b) => db.from('ai_usage').select('cost_usd').gte('created_at', ago(1)).order('id').range(a, b)),
    allRows((a, b) => db.from('ai_usage').select('cost_usd').gte('created_at', monthStart).order('id').range(a, b)),
  ])
  const sum = (rows: { cost_usd: number }[]) => rows.reduce((t, r) => t + Number(r.cost_usd), 0)
  return {
    now,
    release: releaseName(),
    errors: errors.map((e) => ({ at: e.created_at, source: e.source === 'server' ? 'server' : 'client', route: e.route, message: e.message, release: e.release })),
    aiDay: { questions: aiDay.length, cost: sum(aiDay) },
    aiMonthCost: sum(aiMonth),
    aiDailyLimit: env.ALERT_AI_DAILY_USD,
    aiMonthlyLimit: env.ALERT_AI_MONTHLY_USD,
    aiDailyStop: env.MONA_APP_DAILY_CAP_USD,
    aiMonthlyStop: env.MONA_APP_MONTHLY_CAP_USD,
  }
}
