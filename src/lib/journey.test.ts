import { describe, expect, it } from 'vitest'
import type { Household, SupportRecord, SupportSource } from './finance'
import { SARAH_TODAY, sarah } from './fixtures/sarah'
import { almostThere, journey, monthsInsidePlan, stepWords, type JourneyInput } from './journey'
import { formatMoney } from './format'

const SUPPORT: SupportSource = { id: 'cs', name: 'Child support', amount: 600, payDay: 5, since: '2026-07-01' }
const rec = (month: string): SupportRecord => ({ incomeSourceId: 'cs', month, status: 'received', receivedOn: null, amount: 600, expectedAmount: 600 })

function input(over: Partial<JourneyInput> = {}, h: Household = sarah()): JourneyInput {
  return {
    household: h,
    today: SARAH_TODAY,
    startedOn: '2026-07-01',
    noDebts: false,
    support: { sources: [SUPPORT], records: [rec('2026-09-01'), rec('2026-10-01')] },
    creditCheckDone: false,
    ...over,
  }
}

const keys = (steps: { key: string; done: boolean }[]) => Object.fromEntries(steps.map((s) => [s.key, s.done]))

describe('Steady', () => {
  it('Sarah is steady 4 of 5: support recorded for 2 of 3 months, almost there', () => {
    const j = journey(input())
    expect(keys(j.steady)).toEqual({ bills_covered: true, own_account: true, one_month: true, own_and_owe: true, support_record: false })
    expect(j.stage).toBe('steady')
    expect(j.next?.key).toBe('support_record')
    expect(j.next?.progress).toEqual({ done: 2, of: 3 })
    expect(almostThere(j.next!)).toBe(true)
    expect(stepWords(j.next!, { fmt: formatMoney, supportName: 'Child support', supportScreen: 'Child support', hasAccounts: true })).toEqual({
      title: 'Log child support for 3 months',
      detail: '2 of 3 done. Almost there. Open More, tap Child support, then record each month.',
    })
  })

  it('counts each recorded month once, for her own support sources only', () => {
    const records = [rec('2026-09-01'), rec('2026-09-01'), { ...rec('2026-10-01'), status: 'missed' as const }, { ...rec('2026-11-01'), incomeSourceId: 'other' }]
    expect(journey(input({ support: { sources: [SUPPORT], records } })).next?.progress).toEqual({ done: 2, of: 3 })
  })

  it('becomes Growing when every Steady step is done', () => {
    const j = journey(input({ support: { sources: [SUPPORT], records: [rec('2026-09-01'), rec('2026-10-01'), rec('2026-11-01')] } }))
    expect(j.steadyDone).toBe(true)
    expect(j.stage).toBe('growing')
    expect(j.next?.stage).toBe('growing')
  })

  it('without support income, step 5 is the credit report check', () => {
    const j = journey(input({ support: { sources: [], records: [] }, creditProgress: { done: 3, of: 12 } }))
    expect(j.steady.at(-1)).toEqual({ key: 'credit_check', stage: 'steady', done: false, progress: { done: 3, of: 12 } })
    expect(journey(input({ support: { sources: [], records: [] }, creditCheckDone: true })).steadyDone).toBe(true)
  })

  it('bills: not covered when the plan is short', () => {
    const h = sarah()
    h.income = h.income.map((i) => ({ ...i, amount: i.amount / 2 }))
    const j = journey(input({}, h))
    expect(j.steady[0]).toMatchObject({ key: 'bills_covered', done: false })
    expect(j.next?.key).toBe('bills_covered')
    expect(stepWords(j.next!, { fmt: formatMoney, shortBy: 800, hasAccounts: true }).detail).toMatch(/^Your plan is \$800 short each month/)
  })

  it('own account: only a checking account marked Mine counts', () => {
    const h = sarah()
    h.accounts = h.accounts.map((a) => (a.type === 'checking' ? { ...a, owner: 'joint' as const } : a))
    expect(journey(input({}, h)).steady[1]!.done).toBe(false)
  })

  it('one month of bills: her own savings against essentials (2,050)', () => {
    const h = sarah()
    h.accounts = h.accounts.map((a) => (a.id === 'ef' ? { ...a, balance: 1500 } : a))
    const step = journey(input({}, h)).steady[2]!
    expect(step).toMatchObject({ done: false, progress: { done: 1500, of: 2050 } })
    expect(almostThere(step)).toBe(true)
    expect(stepWords(step, { fmt: formatMoney, hasAccounts: true }).detail).toBe('$1,500 of $2,050 put aside. Almost there. It counts your own savings accounts on What’s mine.')
  })

  it('own and owe: accounts, and debts or "I don’t have any debts"', () => {
    const h = { ...sarah(), debts: [] }
    expect(journey(input({}, h)).steady[3]!.done).toBe(false)
    expect(journey(input({ noDebts: true }, h)).steady[3]!.done).toBe(true)
    expect(journey(input({ noDebts: true }, { ...h, accounts: [] })).steady[3]!.done).toBe(false)
  })
})

describe('Growing', () => {
  const steady = { support: { sources: [SUPPORT], records: [rec('2026-09-01'), rec('2026-10-01'), rec('2026-11-01')] } }

  it('Sarah: cushion 4,500 of 6,150, summer camp 25% there', () => {
    const j = journey(input(steady))
    expect(j.growing[0]).toMatchObject({ key: 'full_cushion', done: false, progress: { done: 4500, of: 6150 } })
    expect(j.growing[1]).toMatchObject({ key: 'first_goal', done: false, progress: { done: 300, of: 1200 } })
    expect(j.nearestGoal).toBe('Kids summer camp')
    expect(stepWords(j.growing[1]!, { fmt: formatMoney, hasAccounts: true, nearestGoal: j.nearestGoal! }).detail).toBe('Kids summer camp is 25% there.')
    expect(j.next?.key).toBe('full_cushion')
  })

  it('first goal: any goal (not the cushion) reached', () => {
    const h = sarah()
    h.goals = h.goals.map((g) => (g.id === 'camp' ? { ...g, currentAmount: 1200 } : g))
    expect(journey(input(steady, h)).growing[1]!.done).toBe(true)
  })

  it('all done', () => {
    const h = sarah()
    h.accounts = h.accounts.map((a) => (a.id === 'ef' ? { ...a, balance: 7000 } : a))
    h.goals = h.goals.map((g) => (g.id === 'camp' ? { ...g, currentAmount: 1200 } : g))
    h.transactions = h.transactions.filter((t) => t.id !== 't00')
    const j = journey(input(steady, h))
    expect(j.growingDone).toBe(true)
    expect(j.next).toBeNull()
  })
})

describe('months inside the plan', () => {
  it('counts finished months back from last month, stopping at one over plan', () => {
    const h = sarah() // October has 999 of dining out, more than the 700 of flexible money
    expect(monthsInsidePlan(h, SARAH_TODAY, '2026-01-01')).toBe(0)
    h.transactions = h.transactions.filter((t) => t.id !== 't00')
    expect(monthsInsidePlan(h, SARAH_TODAY, '2026-01-01')).toBe(3)
    h.transactions.push({ id: 'aug', categoryId: 'cloth', amount: 800, spentOn: '2026-08-20' })
    expect(monthsInsidePlan(h, SARAH_TODAY, '2026-01-01')).toBe(2)
  })

  it('counts overspill on essentials too', () => {
    const h = { ...sarah(), transactions: [{ id: 'g', categoryId: 'groc', amount: 1200, spentOn: '2026-10-10' }] } // 750 over the 450 limit
    expect(monthsInsidePlan(h, SARAH_TODAY, '2026-01-01')).toBe(0)
  })

  it('leaves out months before she started', () => {
    const h = { ...sarah(), transactions: [] }
    expect(monthsInsidePlan(h, SARAH_TODAY, '2026-10-15')).toBe(1)
    expect(monthsInsidePlan(h, SARAH_TODAY, '2026-11-02')).toBe(0)
  })
})
