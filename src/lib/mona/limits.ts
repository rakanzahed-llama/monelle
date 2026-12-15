/**
 * Ask Monelle limits, counted from the usage log. Every question she sends adds one row
 * (Confirm and Cancel taps never reach the server, so they don't count). A question
 * that failed on our side doesn't use up one of her monthly questions.
 * Takes the service-role client on the server; tests pass their own.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '~/lib/supabase/database.types'
import { dayStartUtc, monthStartUtc, type LimitReason } from './usage'

type Db = SupabaseClient<Database>

export interface Limits {
  perMinute: number
  perMonth: number
  /** US dollars a month. */
  costCap: number
}

/** Questions she has sent this calendar month (UTC), not counting ones that failed. */
export async function questionsThisMonth(db: Db, userId: string, now = new Date()): Promise<number> {
  const { count, error } = await db.from('ai_usage').select('id', { count: 'exact', head: true }).eq('user_id', userId).gte('created_at', monthStartUtc(now)).neq('status', 'failed')
  if (error) throw new Error('usage lookup failed')
  return count ?? 0
}

/** Why she can't ask right now, or null. */
export async function overLimit(db: Db, userId: string, limits: Limits, now = new Date()): Promise<LimitReason | null> {
  const [minute, month, used] = await Promise.all([
    db.from('ai_usage').select('id', { count: 'exact', head: true }).eq('user_id', userId).gte('created_at', new Date(now.getTime() - 60_000).toISOString()),
    db.from('ai_usage').select('cost_usd').eq('user_id', userId).gte('created_at', monthStartUtc(now)),
    questionsThisMonth(db, userId, now),
  ])
  if (minute.error || month.error) throw new Error('usage lookup failed')
  if ((minute.count ?? 0) >= limits.perMinute) return 'per_minute'
  if (used >= limits.perMonth) return 'per_month'
  const spent = (month.data ?? []).reduce((t, r) => t + Number(r.cost_usd), 0)
  if (spent >= limits.costCap) return 'monthly_cap'
  return null
}

/** Ask Monelle's stop for everyone together, in US dollars (all users' questions added up). */
export interface AppLimits {
  perDay: number
  perMonth: number
}

/**
 * Whether Ask Monelle has stopped for everyone: what all questions cost today (UTC) or this
 * month reached the stop. Per-user limits can't catch someone with many free accounts; this can.
 * Throws if it can't check, so the question isn't sent (we'd rather pause than overspend).
 */
export async function appOverLimit(db: Db, limits: AppLimits, now = new Date()): Promise<'app_day' | 'app_month' | null> {
  const [day, month] = await Promise.all([db.rpc('ai_cost_since', { p_since: dayStartUtc(now) }), db.rpc('ai_cost_since', { p_since: monthStartUtc(now) })])
  if (day.error || month.error) throw new Error(`app usage lookup failed (${(day.error ?? month.error)?.code})`)
  if (Number(month.data) >= limits.perMonth) return 'app_month'
  if (Number(day.data) >= limits.perDay) return 'app_day'
  return null
}

/** Monelle Plus is active for her right now (read with the service role, so it can't be faked). */
export async function isPlusUser(db: Db, userId: string, now = new Date()): Promise<boolean> {
  const { data, error } = await db.from('plus_redemptions').select('plus_until').eq('user_id', userId).gt('plus_until', now.toISOString()).limit(1)
  // Never hold a Plus member to the free limits because we couldn't check.
  if (error) throw new Error(`Plus lookup failed (${error.code})`)
  return data.length > 0
}
