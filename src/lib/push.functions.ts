import { createServerFn } from '@tanstack/react-start'
import { logServerError } from './errors.server'
import { errorCode } from './failures'
import { verifiedUserId } from './mfa.server'
import { REMINDERS_OFF } from './ops-alert'
import { pushConfigured, sendReminder, type PushOutcome } from './push.server'
import { getServerSupabase } from './supabase/supabase.server'

/** `none`: no device of hers gets reminders any more. `failed`: our side, or the phone company's. Both are logged. */
export type TestResult = 'sent' | 'none' | 'failed' | 'signed_out'

/** "Send a test": a reminder to each of her devices, so she can see what they look like. */
export const sendTestReminder = createServerFn({ method: 'POST' }).handler(async (): Promise<{ result: TestResult }> => {
  const db = getServerSupabase()
  const userId = await verifiedUserId(db)
  if (!userId) return { result: 'signed_out' }
  if (!pushConfigured()) {
    await logServerError('/api/cron/reminders', new Error(REMINDERS_OFF), userId)
    return { result: 'failed' }
  }
  // Her own devices and settings, read as her (Row-Level Security applies).
  const [subs, profile] = await Promise.all([db.from('push_subscriptions').select('id, endpoint, p256dh, auth').eq('user_id', userId), db.from('profiles').select('discreet_mode').eq('user_id', userId).single()])
  // Without her settings we can't know whether to use the neutral name, so nothing is sent.
  const problem = subs.error ?? profile.error
  if (problem) {
    await logServerError('reminders', new Error(`Could not load her devices (${errorCode(problem)})`), userId)
    return { result: 'failed' }
  }
  const outcomes: PushOutcome[] = []
  for (const s of subs.data ?? []) {
    const outcome = await sendReminder(s, 'test', !!profile.data?.discreet_mode)
    outcomes.push(outcome)
    if (outcome === 'gone') await db.from('push_subscriptions').delete().eq('id', s.id)
  }
  return { result: outcomes.includes('sent') ? 'sent' : outcomes.includes('failed') ? 'failed' : 'none' }
})
