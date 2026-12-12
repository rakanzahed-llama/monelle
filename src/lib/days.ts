/**
 * Pay days and bill days she hasn't told Monelle yet. Setup has to put something in
 * the plan, so a day she skips is a guess: shown as "day not checked", never used for
 * a phone reminder, and collected here so she can check them all in one go.
 */
import type { HouseholdData } from './household-data'
import type { Op } from './household'
import type { IsoDate } from './finance'
import { ordinal, shortDate } from './dates'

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

/** How often a bill comes. The value is months between payments. */
export const BILL_EVERY: [string, string][] = [
  ['1', 'Every month'],
  ['3', 'Every 3 months'],
  ['6', 'Every 6 months'],
  ['12', 'Once a year'],
]
/** Months between payments, from a form. Anything unknown is every month. */
export const readEvery = (v: unknown): number => (BILL_EVERY.some(([k]) => k === String(v)) ? Number(v) : 1)
/** "a month", "every 3 months", "a year": goes after an amount. */
export const everyWords = (months: number): string => (months === 12 ? 'a year' : months > 1 ? `every ${months} months` : 'a month')

/** "Mar 14", or "Mar 14, 2027" when it's in another year. */
export const dateWithYear = (iso: IsoDate, today: IsoDate): string => (iso.slice(0, 4) === today.slice(0, 4) ? shortDate(iso) : `${shortDate(iso)}, ${iso.slice(0, 4)}`)

/** Due days run from 1 to 28, so every month has one. */
export const dueDayOf = (iso: IsoDate): number => Math.min(28, Number(iso.slice(8, 10)))

export interface DayToCheck {
  key: string
  kind: 'income' | 'bill'
  id: string
  name: string
  /** Weekly pay, and bills that don't come every month, need a date, not a day of the month. */
  needsDate: boolean
  /** A support payment. */
  support: boolean
}

/** Every pay day and bill day still to check, money in first. */
export function daysToCheck(d: Pick<HouseholdData, 'income' | 'categories'>): DayToCheck[] {
  return [
    ...d.income.filter((i) => i.amount > 0 && i.day_checked === false).map((i) => ({ key: `i_${i.id}`, kind: 'income' as const, id: i.id, name: i.name, needsDate: i.frequency !== 'monthly', support: i.is_support })),
    ...d.categories
      .filter((c) => c.bucket === 'fixed' && c.monthly_limit > 0 && c.day_checked === false)
      .map((c) => ({ key: `b_${c.id}`, kind: 'bill' as const, id: c.id, name: c.name, needsDate: c.every_months > 1, support: false })),
  ]
}

export const isDate = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)

/** What to save from the "Check your days" form. Days left as "Not sure yet" stay as they are. */
export function checkDaysOps(items: readonly DayToCheck[], v: Record<string, unknown>): Op[] {
  return items.flatMap((x): Op[] => {
    if (x.needsDate) {
      const on = v[x.key]
      if (!isDate(on)) return []
      return x.kind === 'income'
        ? [{ kind: 'update', list: 'income', id: x.id, patch: { next_pay_on: on, day_checked: true } }]
        : [{ kind: 'update', list: 'categories', id: x.id, patch: { next_due_on: on, due_day: dueDayOf(on), day_checked: true } }]
    }
    const day = readDay(v[x.key])
    if (!day) return []
    return x.kind === 'income' ? [{ kind: 'update', list: 'income', id: x.id, patch: { pay_day: day, day_checked: true } }] : [{ kind: 'update', list: 'categories', id: x.id, patch: { due_day: day, day_checked: true } }]
  })
}
