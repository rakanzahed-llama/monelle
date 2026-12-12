import { describe, expect, it } from 'vitest'
import { readStatement } from './bank'
import { importOps } from './bank-actions'
import { supportSummary } from './finance'
import { applyOps, invertOps, type HouseholdData, type Op } from './household'
import { toSupportRecords, toSupportSources } from './household-data'
import { markArrangementPaidOps, recordMatchOps, recordSupportOps, supportMatches } from './support-actions'

const USER = 'u1'
const TODAY = '2026-11-18'

function household(): HouseholdData {
  return {
    month: '2026-11-01',
    profile: { user_id: USER, first_name: 'Ana', situation: null, involvement: null, shares_child_costs: true, has_children: true, has_former_partner: null, child_cost_share_pct: 50, auto_include_known_vendors: false, discreet_mode: false, notify_bills: true, notify_support: true, notify_arrangements: true, notify_review: true, created_at: '', onboarded_at: '', no_debts: false, steady_seen_at: null, checkin_week: null, notify_checkin: false },
    income: [
      { id: 'sal', user_id: USER, name: 'Salary', amount: 2400, frequency: 'monthly', pay_day: 1, owner: 'mine', is_support: false, support_since: null, pay_amount: null, next_pay_on: null, day_checked: true, created_at: '2026-09-01T00:00:00Z' },
      { id: 'sup', user_id: USER, name: 'Child support', amount: 600, frequency: 'monthly', pay_day: 5, owner: 'former_partner', is_support: true, support_since: '2026-10-01', pay_amount: null, next_pay_on: null, day_checked: true, created_at: '2026-09-01T00:00:00Z' },
    ],
    categories: [],
    accounts: [],
    debts: [],
    transactions: [],
    goals: [],
    childCosts: [],
    receipts: [],
    arrangements: [],
    arrangementPayments: [],
    bigSums: [],
    contributions: [],
    recentTransactions: [],
    checklistDone: [],
    bankItems: [],
    bankRules: [],
    reviewCount: 0,
  }
}

const run = (d: HouseholdData, ops: Op[] | string) => {
  if (typeof ops === 'string') throw new Error(ops)
  return applyOps(d, ops, USER)
}
const summary = (d: HouseholdData) => supportSummary(toSupportSources(d)[0]!, toSupportRecords(d), TODAY)

const CSV = `Date,Description,Amount
2026-11-03,Payroll Riverside,2400.00
2026-11-06,Zelle from J Smith,580.00
2026-11-07,Corner Cafe,-34`

describe('support payments from a statement', () => {
  it('suggests the deposit, records it, takes it out of the inbox, and can be undone', () => {
    const r = readStatement(CSV, 'nov.csv', TODAY)
    if (!r.ok) throw new Error('bad csv')
    const imported = run(household(), importOps(household(), r.rows).ops)
    expect(imported.reviewCount).toBe(3)

    const matches = supportMatches(imported, TODAY)
    // Payroll (2,400) is nowhere near 600; the 580 deposit is within 10%.
    expect(matches).toHaveLength(1)
    expect(matches[0]).toMatchObject({ incomeSourceId: 'sup', month: '2026-11-01', amount: 580, status: 'partial', daysFromDue: 1 })

    const ops = recordMatchOps(imported, matches[0]!)
    const after = run(imported, ops)
    expect(after.receipts).toHaveLength(1)
    expect(after.receipts[0]).toMatchObject({ month: '2026-11-01', status: 'partial', amount: 580, expected_amount: 600, received_on: '2026-11-06' })
    const deposit = after.bankItems.find((i) => i.description.includes('Zelle'))!
    expect(deposit).toMatchObject({ status: 'skipped', reason: 'Recorded as Child support' })
    expect(after.reviewCount).toBe(2)
    expect(supportMatches(after, TODAY)).toEqual([])
    // October was never recorded; November is 20 short.
    expect(summary(after)).toMatchObject({ arrears: 20, unmarked: 1 })

    const undone = run(after, invertOps(imported, ops as Op[]))
    expect(undone.receipts).toEqual([])
    expect(undone.bankItems.find((i) => i.description.includes('Zelle'))?.status).toBe('review')
  })
})

describe('recording a month by hand', () => {
  it('replaces the month’s record rather than adding a second one', () => {
    const d1 = run(household(), recordSupportOps(household(), { incomeSourceId: 'sup', month: '2026-10-14', status: 'missed', amount: 600, receivedOn: '2026-10-05' }))
    expect(d1.receipts[0]).toMatchObject({ month: '2026-10-01', status: 'missed', amount: 0, received_on: null })
    expect(summary(d1).arrears).toBe(600)
    const d2 = run(d1, recordSupportOps(d1, { incomeSourceId: 'sup', month: '2026-10-01', status: 'late', amount: 600, receivedOn: '2026-10-20' }))
    expect(d2.receipts).toHaveLength(1)
    expect(d2.receipts[0]?.id).toBe(d1.receipts[0]?.id)
    expect(summary(d2).arrears).toBe(0)
  })

  it('rejects things that don’t make sense', () => {
    expect(recordSupportOps(household(), { incomeSourceId: 'sal', month: '2026-10-01', status: 'received', amount: 600, receivedOn: null })).toBeTypeOf('string')
    expect(recordSupportOps(household(), { incomeSourceId: 'sup', month: '2026-10-01', status: 'partial', amount: 0, receivedOn: null })).toBeTypeOf('string')
    expect(recordSupportOps(household(), { incomeSourceId: 'sup', month: '2026-10-01', status: 'received', amount: -5, receivedOn: null })).toBeTypeOf('string')
  })
})

describe('arrangements', () => {
  it('marks a bill paid once a month', () => {
    const d = household()
    const ops = markArrangementPaidOps(d, 'a1', TODAY)
    expect(ops).toHaveLength(1)
    const after = run(d, ops)
    expect(after.arrangementPayments[0]).toMatchObject({ arrangement_id: 'a1', month: '2026-11-01', paid_on: TODAY })
    expect(markArrangementPaidOps(after, 'a1', '2026-11-30')).toEqual([])
  })
})
