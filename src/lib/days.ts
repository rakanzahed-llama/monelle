/**
 * Pay days and bill days she hasn't told Monelle yet. Setup has to put something in
 * the plan, so a day she skips is a guess: shown as "day not checked", never used for
 * a phone reminder, and collected here so she can check them all in one go.
 */
import type { HouseholdData } from './household-data'
import type { Op } from './household'
import { ordinal } from './dates'

/** Options for "Which day?" The first means she doesn't know yet. */
export const DAY_OPTIONS: [string, string][] = [
  ['', 'Not sure yet'],
  ...Array.from({ length: 27 }, (_, i): [string, string] => [String(i + 1), ordinal(i + 1)]),
  ['28', '28th or later'],
]

/** A day from a form: 1 to 28, or null for "Not sure yet". */
export function readDay(v: unknown): number | null {
  const n = Number(v)
  return v !== '' && v !== null && Number.isInteger(n) && n >= 1 && n <= 28 ? n : null
}

/** The value to show in a day list: blank while the saved day is only a guess. */
export const dayValue = (day: number | null | undefined, checked: boolean) => (checked && day ? String(day) : '')

export interface DayToCheck {
  key: string
  kind: 'income' | 'bill'
  id: string
  name: string
  /** Pay that comes weekly or every two weeks needs a date, not a day of the month. */
  needsDate: boolean
}

/** Every pay day and bill day still to check, money in first. */
export function daysToCheck(d: Pick<HouseholdData, 'income' | 'categories'>): DayToCheck[] {
  return [
    ...d.income.filter((i) => i.amount > 0 && i.day_checked === false).map((i) => ({ key: `i_${i.id}`, kind: 'income' as const, id: i.id, name: i.name, needsDate: i.frequency !== 'monthly' })),
    ...d.categories
      .filter((c) => c.bucket === 'fixed' && c.monthly_limit > 0 && c.day_checked === false)
      .map((c) => ({ key: `b_${c.id}`, kind: 'bill' as const, id: c.id, name: c.name, needsDate: false })),
  ]
}

export const isDate = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)

/** What to save from the "Check your days" form. Days left as "Not sure yet" stay as they are. */
export function checkDaysOps(items: readonly DayToCheck[], v: Record<string, unknown>): Op[] {
  return items.flatMap((x): Op[] => {
    if (x.needsDate) return isDate(v[x.key]) ? [{ kind: 'update', list: 'income', id: x.id, patch: { next_pay_on: v[x.key] as string, day_checked: true } }] : []
    const day = readDay(v[x.key])
    if (!day) return []
    return x.kind === 'income' ? [{ kind: 'update', list: 'income', id: x.id, patch: { pay_day: day, day_checked: true } }] : [{ kind: 'update', list: 'categories', id: x.id, patch: { due_day: day, day_checked: true } }]
  })
}
