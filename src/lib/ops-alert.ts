/**
 * The daily "something needs a look" email for whoever runs Monelle (not for users).
 * Pure: takes counts, returns the email or null when everything is quiet.
 * It only ever contains counts, page addresses and dollar totals for AI usage:
 * never a user id, a message, an amount of hers or anything else about a person.
 */

export interface AlertInput {
  /** The day the job runs (UTC), YYYY-MM-DD. */
  today: string
  /** Error reports from the last 24 hours: where they happened. */
  errors: { source: 'client' | 'server'; route: string | null }[]
  /** Ask Monelle requests from the last 24 hours. */
  aiLastDay: { status: 'started' | 'done' | 'failed'; cost: number }[]
  /** Ask Monelle cost so far this calendar month (UTC), in US dollars. */
  aiMonthCost: number
  /** Send an alert when a day's AI cost is above this. */
  aiDailyLimit: number
  /** Send an alert when the month's AI cost is above this. */
  aiMonthlyLimit: number
}

export interface AlertEmail {
  subject: string
  text: string
}

const usd = (n: number) => `$${n.toFixed(2)}`

export function buildAlert(a: AlertInput): AlertEmail | null {
  const failed = a.aiLastDay.filter((r) => r.status === 'failed').length
  const dayCost = a.aiLastDay.reduce((t, r) => t + r.cost, 0)
  const overDay = dayCost > a.aiDailyLimit
  const overMonth = a.aiMonthCost > a.aiMonthlyLimit
  if (!a.errors.length && !failed && !overDay && !overMonth) return null

  const byRoute = new Map<string, number>()
  for (const e of a.errors) {
    const key = `${e.source === 'server' ? 'Server' : 'Browser'} · ${e.route || 'unknown page'}`
    byRoute.set(key, (byRoute.get(key) ?? 0) + 1)
  }
  const routes = [...byRoute].sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0]))

  const lines: string[] = [`Monelle, last 24 hours (to ${a.today}).`, '']
  if (a.errors.length) {
    lines.push(`Errors: ${a.errors.length}`)
    for (const [where, n] of routes.slice(0, 15)) lines.push(`  ${n} × ${where}`)
    if (routes.length > 15) lines.push(`  and ${routes.length - 15} more places`)
    lines.push('Details: Supabase → Table Editor → error_reports.', '')
  }
  lines.push(`Ask Monelle: ${a.aiLastDay.length} question${a.aiLastDay.length === 1 ? '' : 's'}, ${failed} failed, ${usd(dayCost)} today, ${usd(a.aiMonthCost)} this month.`)
  if (overDay) lines.push(`Today's AI cost is over your ${usd(a.aiDailyLimit)} daily alert.`)
  if (overMonth) lines.push(`This month's AI cost is over your ${usd(a.aiMonthlyLimit)} monthly alert.`)
  lines.push('', 'This email only has counts. It never includes anything a user wrote or entered.')

  const parts = [
    a.errors.length ? `${a.errors.length} error${a.errors.length === 1 ? '' : 's'}` : null,
    failed ? `${failed} failed Ask Monelle` : null,
    overDay || overMonth ? 'AI cost alert' : null,
  ].filter(Boolean)
  return { subject: `Monelle: ${parts.join(', ')}`, text: lines.join('\n') }
}
