import { describe, expect, it } from 'vitest'
import { buildTestHousehold } from './fixtures/demo'
import type { HouseholdData } from './household-data'
import { pickReminder, type ReminderPrefs } from './reminders'

const ALL: ReminderPrefs = { bills: true, support: true, arrangements: true, review: true, checkin: true }
const NONE: ReminderPrefs = { bills: false, support: false, arrangements: false, review: false, checkin: false }

/** Sarah's demo household on a given day, without the demo's ready-made arrangements. */
function sarah(today: string, edit: (d: HouseholdData) => void = () => {}): HouseholdData {
  const d = buildTestHousehold(today)
  d.arrangements = []
  d.transactions = []
  edit(d)
  return d
}

describe('daily reminders', () => {
  it('support that hasn’t arrived: the day after it was due, and three days later, not every day', () => {
    // Child support is due on the 5th.
    const kinds = ['2026-11-05', '2026-11-06', '2026-11-07', '2026-11-09', '2026-11-10'].map((t) => pickReminder(sarah(t), t, { ...NONE, support: true }))
    expect(kinds).toEqual([null, 'support_check', null, 'support_check', null])
  })

  it('no support reminder once it’s recorded', () => {
    const d = sarah('2026-11-06', (x) => {
      x.receipts.push({ ...x.receipts[0]!, id: 'r', month: '2026-11-01', status: 'received' })
    })
    expect(pickReminder(d, '2026-11-06', { ...NONE, support: true })).toBeNull()
  })

  it('a bill due today or tomorrow with nothing recorded yet', () => {
    // Insurance is due on the 15th.
    expect(pickReminder(sarah('2026-11-14'), '2026-11-14', { ...NONE, bills: true })).toBe('bill_due')
    const paid = sarah('2026-11-14', (x) => {
      const ins = x.categories.find((c) => c.name === 'Insurance')!
      x.transactions.push({ id: 't', user_id: 'demo', category_id: ins.id, amount: 120, spent_on: '2026-11-13', note: null, payment_method: null, source: 'manual', created_at: '' })
    })
    expect(pickReminder(paid, '2026-11-14', { ...NONE, bills: true })).toBeNull()
    expect(pickReminder(sarah('2026-11-10'), '2026-11-10', { ...NONE, bills: true })).toBeNull()
  })

  it('an arrangement with no payment, nudged after its due date', () => {
    const withArr = (t: string) =>
      sarah(t, (x) => {
        const phone = x.categories.find((c) => c.name.startsWith('Phone'))!
        x.arrangements = [{ id: 'a', user_id: 'demo', title: 'Phone', payer: 'former_partner', her_share_pct: 0, category_id: phone.id, debt_id: null, start_date: '2026-09-01', notes: null, created_at: '' }]
      })
    // Phone & subscriptions is due on the 20th.
    expect(pickReminder(withArr('2026-11-20'), '2026-11-20', { ...NONE, arrangements: true })).toBeNull()
    expect(pickReminder(withArr('2026-11-21'), '2026-11-21', { ...NONE, arrangements: true })).toBe('arrangement_check')
    expect(pickReminder(withArr('2026-11-24'), '2026-11-24', { ...NONE, arrangements: true })).toBe('arrangement_check')
  })

  it('bank review only on Mondays', () => {
    const withItems = (t: string) => sarah(t, (x) => void (x.reviewCount = 3))
    expect(pickReminder(withItems('2026-11-23'), '2026-11-23', { ...NONE, review: true })).toBe('bank_review') // Monday
    expect(pickReminder(withItems('2026-11-24'), '2026-11-24', { ...NONE, review: true })).toBeNull()
  })

  it('one at a time, most important first, and only the kinds she chose', () => {
    expect(pickReminder(sarah('2026-11-06', (x) => void (x.reviewCount = 2)), '2026-11-06', ALL)).toBe('support_check')
    expect(pickReminder(sarah('2026-11-06'), '2026-11-06', NONE)).toBeNull()
  })

  it('the Sunday check-in: only on Sunday, only if she turned it on, and not once it’s done', () => {
    const on = { ...NONE, checkin: true }
    expect(pickReminder(sarah('2026-11-29'), '2026-11-29', on)).toBe('weekly_checkin')
    expect(pickReminder(sarah('2026-11-29'), '2026-11-29', NONE)).toBeNull()
    expect(pickReminder(sarah('2026-11-30'), '2026-11-30', on)).toBeNull() // Monday
    const done = sarah('2026-11-29', (x) => {
      x.profile.checkin_week = '2026-11-23'
    })
    expect(pickReminder(done, '2026-11-29', on)).toBeNull()
  })
})
