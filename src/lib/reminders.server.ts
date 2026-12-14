import { fetchHousehold } from './household-data'
import { allRows } from './all-rows'
import { logServerError } from './errors.server'
import { errorCode } from './failures'
import { REMINDERS_OFF } from './ops-alert'
import { sendReminder, type StoredSubscription } from './push.server'
import { pickReminder, prefsFrom } from './reminders'
import { isHosted } from './server-env.server'
import { getServiceSupabase } from './supabase/service.server'

export interface ReminderRun {
  users: number
  sent: number
  removed: number
  failed: number
  /** Not sent because this isn't the live site. */
  skipped: number
}

const ERROR_REPORT_DAYS = 90

/** The settings for reminders are missing on the server. Worth telling us only if someone has reminders on. */
export async function noteRemindersOff(): Promise<void> {
  const { count, error } = await getServiceSupabase().from('push_subscriptions').select('id', { count: 'exact', head: true })
  if (error || count) await logServerError('/api/cron/reminders', new Error(REMINDERS_OFF))
}

/**
 * The daily job: for each person with reminders on, pick at most one reminder and
 * send it to her devices. Runs with the service role, so every query names the user.
 * Also deletes error reports older than 90 days.
 */
export async function runDailyReminders(today: string): Promise<ReminderRun> {
  const db = getServiceSupabase()
  const run: ReminderRun = { users: 0, sent: 0, removed: 0, failed: 0, skipped: 0 }

  const old = await db
    .from('error_reports')
    .delete()
    .lt('created_at', new Date(Date.now() - ERROR_REPORT_DAYS * 86_400_000).toISOString())
  // Our privacy page says they go after 90 days, so we need to know if they didn't.
  if (old.error) await logServerError('old-reports', new Error(`Not deleted (${old.error.code})`))

  const subs = await allRows((a, b) =>
    db.from('push_subscriptions').select('id, user_id, endpoint, p256dh, auth, last_sent_on').or(`last_sent_on.is.null,last_sent_on.lt.${today}`).order('id').range(a, b),
  ).catch((e: unknown) => {
    throw new Error(`Could not load subscriptions: ${errorCode(e)}`)
  })

  const byUser = new Map<string, (StoredSubscription & { user_id: string })[]>()
  for (const s of subs) byUser.set(s.user_id, [...(byUser.get(s.user_id) ?? []), s])

  for (const [userId, devices] of byUser) {
    try {
      const d = await fetchHousehold(db, userId, today)
      // Her two-step setting and her account still exist; skip anyone without a profile.
      if (!d.profile) continue
      const kind = pickReminder(d, today, prefsFrom(d.profile))
      if (!kind) continue
      run.users++
      // Tests and local runs see real people's devices: work out the reminder, but never send it.
      if (!isHosted()) {
        run.skipped += devices.length
        continue
      }
      for (const device of devices) {
        const outcome = await sendReminder(device, kind, d.profile.discreet_mode)
        if (outcome === 'sent') {
          run.sent++
          const noted = await db.from('push_subscriptions').update({ last_sent_on: today }).eq('id', device.id).eq('user_id', userId)
          if (noted.error) await logServerError('/api/cron/reminders', new Error(`Sent, but not noted (${noted.error.code})`), userId)
        } else if (outcome === 'gone') {
          run.removed++
          await db.from('push_subscriptions').delete().eq('id', device.id).eq('user_id', userId)
        } else run.failed++
      }
    } catch (e) {
      run.failed++
      await logServerError('/api/cron/reminders', e, userId)
    }
  }
  return run
}
