/**
 * Wording for every notification Monelle sends (push reminders).
 *
 * Notifications can be seen on a locked screen or by someone else holding the phone,
 * so they never include amounts, names, payees or account details. Discreet mode goes
 * further: it doesn't mention money at all and uses the neutral app name.
 */
import { NEUTRAL_NAME } from './discreet'

export type NotificationKind = 'bill_due' | 'support_check' | 'arrangement_check' | 'bank_review' | 'weekly_checkin' | 'test'

const PLAIN: Record<NotificationKind, string> = {
  bill_due: 'A bill is coming up soon. Open Monelle to see it.',
  support_check: 'Time to check a payment you’re expecting.',
  arrangement_check: 'Something in your arrangements may need a look.',
  bank_review: 'New items are waiting for you to check.',
  weekly_checkin: 'Your Sunday check-in is ready. It takes about a minute.',
  test: 'Reminders are on. They’ll never show amounts or details.',
}

export function notificationText(kind: NotificationKind, discreet: boolean): { title: string; body: string } {
  if (discreet) return { title: NEUTRAL_NAME, body: 'You have a new reminder.' }
  return { title: 'Monelle', body: PLAIN[kind] }
}
