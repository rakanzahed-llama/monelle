/**
 * Which reminder (if any) to send her today. At most one a day, never with amounts
 * (the wording is in notifications.ts). Pure, so it can be tested; the daily job in
 * reminders.server.ts calls it. Figures come from finance.ts.
 */
import { arrangementChecks, daysBetween, monthStart, monthTransactions, supportState, upcoming, type IsoDate } from './finance'
import { toArrangementPayments, toArrangements, toHousehold, type HouseholdData } from './household-data'
import type { NotificationKind } from './notifications'
import { checkinDue } from './week'

export interface ReminderPrefs {
  bills: boolean
  support: boolean
  arrangements: boolean
  review: boolean
  /** The Sunday check-in. Off until she turns it on. */
  checkin: boolean
}

export const prefsFrom = (p: HouseholdData['profile']): ReminderPrefs => ({ bills: p.notify_bills, support: p.notify_support, arrangements: p.notify_arrangements, review: p.notify_review, checkin: p.notify_checkin })

/** Nudges about something late come the day after, and once more three days later. Never every day. */
const NUDGE_DAYS = new Set([1, 4])
const dayOf = (iso: IsoDate) => Number(iso.slice(8, 10))
const isMonday = (iso: IsoDate) => new Date(`${iso}T00:00:00Z`).getUTCDay() === 1
const isSunday = (iso: IsoDate) => new Date(`${iso}T00:00:00Z`).getUTCDay() === 0

export function pickReminder(d: HouseholdData, today: IsoDate, prefs: ReminderPrefs): NotificationKind | null {
  const h = toHousehold(d)
  const month = monthStart(today)

  // 1. A support payment that hasn't arrived.
  if (prefs.support)
    for (const i of d.income) {
      if (!i.is_support || i.amount <= 0) continue
      const recorded = d.receipts.some((r) => r.income_source_id === i.id && r.month === month && r.status !== 'missed')
      // Never from a day she hasn't confirmed.
      if (i.day_checked === false) continue
      if (supportState(i.pay_day, today, recorded) !== 'late') continue
      if (NUDGE_DAYS.has(dayOf(today) - Math.min(28, i.pay_day))) return 'support_check'
    }

  // 2. A bill her former partner agreed to pay, with no payment showing.
  if (prefs.arrangements)
    for (const c of arrangementChecks(h, toArrangements(d), toArrangementPayments(d), today)) {
      if (c.state !== 'missing' || !c.dayChecked) continue
      const after = c.dueDate ? daysBetween(c.dueDate, today) : dayOf(today) - 4
      if (NUDGE_DAYS.has(after)) return 'arrangement_check'
    }

  // 3. One of her bills is due today or tomorrow and nothing is recorded for it yet.
  //    Never from a day setup only guessed.
  if (prefs.bills) {
    const tx = monthTransactions(h.transactions, today)
    const due = upcoming(h, today, 1).filter((x) => x.kind === 'bill' && x.dayChecked && x.owner !== 'former_partner')
    if (due.some((b) => !tx.some((t) => t.categoryId === b.id))) return 'bill_due'
  }

  // 4. The Sunday check-in, if she hasn't done it yet: Sundays only.
  if (prefs.checkin && isSunday(today) && checkinDue(d, today)) return 'weekly_checkin'

  // 5. Bank items waiting for review: Mondays only.
  if (prefs.review && d.reviewCount > 0 && isMonday(today)) return 'bank_review'

  return null
}
