import { describe, expect, it } from 'vitest'
import { SARAH_TODAY, sarah } from './fixtures/sarah'
import { monthSpending, overspendCauses, spendStatus, type Household, type Transaction } from './finance'

// Sarah: flexible money 700 a month, 161.54 a week. On 18 Nov she has spent 324 this month, 116 this week.
const withTx = (extra: Transaction[]): Household => ({ ...sarah(), transactions: [...sarah().transactions, ...extra] })
const status = (h: Household) => spendStatus(monthSpending(h, SARAH_TODAY))
const tx = (id: string, categoryId: string, amount: number, spentOn = SARAH_TODAY): Transaction => ({ id, categoryId, amount, spentOn })

describe('spendStatus: where her spending money stands', () => {
  it('fine: shows what is left this week', () => {
    expect(status(sarah())).toEqual({ scope: 'week', state: 'ok', left: 45.54, overBy: 0, budget: 161.54, month: 'ok' })
  })

  it('almost used up: under 20% of the week left', () => {
    expect(status(withTx([tx('a', 'dine', 20)]))).toMatchObject({ scope: 'week', state: 'close', left: 25.54 })
  })

  it('used up: exactly nothing left this week', () => {
    expect(status(withTx([tx('a', 'dine', 45.54)]))).toMatchObject({ scope: 'week', state: 'spent', left: 0, overBy: 0 })
  })

  it('over this week: by how much, and never a negative number to show', () => {
    expect(status(withTx([tx('a', 'dine', 100)]))).toMatchObject({ scope: 'week', state: 'over', left: 0, overBy: 54.46, month: 'ok' })
  })

  it('the month comes first once it is used up or over', () => {
    expect(status(withTx([tx('a', 'dine', 376)]))).toMatchObject({ scope: 'month', state: 'spent', left: 0, overBy: 0 })
    expect(status(withTx([tx('a', 'dine', 500)]))).toEqual({ scope: 'month', state: 'over', left: 0, overBy: 124, budget: 700, month: 'over' })
  })

  it('almost used up for the month shows as close, even when the week looks fine', () => {
    // 310 more earlier in the month: 66 left of 700, under 20%. The week is untouched.
    const s = status(withTx([tx('a', 'cloth', 310, '2026-11-05')]))
    expect(s).toMatchObject({ scope: 'week', state: 'close', month: 'close', left: 45.54 })
  })

  it('groceries past their budget count too (rule 7)', () => {
    // Groceries 284 of 450: 600 more spills 434 into flexible money, leaving -58 for the month.
    expect(status(withTx([tx('a', 'groc', 600)]))).toMatchObject({ scope: 'month', state: 'over', overBy: 58 })
  })
})

describe('overspendCauses: why the money ran over', () => {
  it('lists budgets past their limit, most over first, and the biggest payments', () => {
    const h = withTx([tx('a', 'dine', 400), tx('b', 'groc', 250), tx('c', 'cloth', 70)])
    const c = overspendCauses(h, SARAH_TODAY)
    expect(c.categories).toEqual([
      { categoryId: 'dine', bucket: 'flexible', spent: 482, limit: 180, overBy: 302 },
      { categoryId: 'groc', bucket: 'variable', spent: 534, limit: 450, overBy: 84 },
      { categoryId: 'cloth', bucket: 'flexible', spent: 134, limit: 120, overBy: 14 },
    ])
    expect(c.biggest.map((t) => [t.id, t.amount])).toEqual([
      ['a', 400],
      ['t10', 85],
      ['c', 70],
    ])
    expect(c.planOverBy).toBe(0)
  })

  it('says when her everyday budgets add up to more than the flexible money', () => {
    const h: Household = { ...sarah(), categories: sarah().categories.map((c) => (c.id === 'dine' ? { ...c, monthlyLimit: 280 } : c)) }
    expect(overspendCauses(h, SARAH_TODAY).planOverBy).toBe(100)
  })

  it('has nothing to list in a calm month', () => {
    expect(overspendCauses(sarah(), SARAH_TODAY).categories).toEqual([])
  })
})
