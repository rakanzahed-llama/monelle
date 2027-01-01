/** Rule 21: a type of spending with no amount shares her spending money, so it's never over, late or "$0". */
import { describe, expect, it } from 'vitest'
import { buildDemoHousehold } from './fixtures/demo'
import { affordCheck, monthSpending, noAmountSet, overspendCauses, plan, splitLeft } from './finance'
import { toHousehold, type HouseholdData } from './household-data'
import { cardView } from './mona/cards'
import { runTool } from './mona/tools'
import { lawyerSummary } from './reports'

const TODAY = '2026-11-18'
const unsplit = (): HouseholdData => {
  const d = buildDemoHousehold(TODAY)
  return { ...d, categories: d.categories.map((c) => (c.bucket === 'flexible' ? { ...c, monthly_limit: 0 } : c)) }
}
const dining = (d: HouseholdData) => d.categories.find((c) => c.name === 'Dining out')!

describe('spending money that isn’t split', () => {
  it('only a type of spending can have no amount', () => {
    expect(noAmountSet('flexible', 0)).toBe(true)
    expect(noAmountSet('flexible', 50)).toBe(false)
    expect(noAmountSet('variable', 0)).toBe(false)
    expect(noAmountSet('fixed', 0)).toBe(false)
  })

  it('what’s left to split, to the cent, and below 0 when it’s too much', () => {
    expect(splitLeft(350, [100, 50, 0])).toBe(200)
    expect(splitLeft(0.3, [0.1, 0.2])).toBe(0)
    expect(splitLeft(350, [400])).toBe(-50)
  })

  it('the numbers that matter are the same, split or not', () => {
    const a = toHousehold(buildDemoHousehold(TODAY))
    const b = toHousehold(unsplit())
    expect(plan(b).flexibleAllowance).toBe(plan(a).flexibleAllowance)
    const x = monthSpending(a, TODAY)
    const y = monthSpending(b, TODAY)
    expect([y.leftThisMonth, y.leftThisWeek, y.weekly]).toEqual([x.leftThisMonth, x.leftThisWeek, x.weekly])
  })

  it('Can I afford it? never says it goes past a plan she didn’t make', () => {
    const d = unsplit()
    expect(affordCheck(toHousehold(d), TODAY, 5, dining(d).id).verdict).not.toBe('over_category')
  })

  it('isn’t named as the reason a month ran over', () => {
    const d = unsplit()
    const ids = d.categories.filter((c) => c.bucket === 'flexible').map((c) => c.id)
    expect(overspendCauses(toHousehold(d), TODAY).categories.filter((c) => ids.includes(c.categoryId))).toEqual([])
  })

  it('Ask Monelle sees no amount, not $0, and its card leaves that line out', () => {
    const d = unsplit()
    const list = runTool('list_budgets', {}, d, TODAY, () => 'x').result as { name: string; monthly_limit: number | null; left: number | null }[]
    expect(list.find((c) => c.name === 'Dining out')).toMatchObject({ monthly_limit: null, left: null })
    expect(list.find((c) => c.name === 'Groceries')?.monthly_limit).toBe(450)
    const { proposal } = runTool('add_spending', { amount: 20, category_id: dining(d).id }, d, TODAY, () => 'x')
    expect(proposal).toMatchObject({ impact: { categoryLeft: null } })
    expect(JSON.stringify(cardView(proposal!))).not.toContain('Dining out left')
  })

  it('the lawyer summary shows the total, and no made-up amounts', () => {
    const t = lawyerSummary(unsplit(), TODAY).sections.find((s) => s.heading === 'Monthly expenses')!.blocks.flatMap((b) => (b.kind === 'table' ? [b.table] : []))[2]!
    expect(t.rows.every((r) => r[3] === 'No set amount')).toBe(true)
    expect(t.total?.[3]).toBe('$700.00')
  })
})
