import { describe, expect, it } from 'vitest'
import { Answers, buildStartingPlan, onboardingRows, previewPlan, type AnswersInput } from './onboarding'

/** Sarah's answers, as she'd type them in onboarding. */
const sarahAnswers: AnswersInput = {
  firstName: 'Sarah',
  situation: 'separated',
  involvement: 'partner',
  sharesChildCosts: true,
  childSharePct: 50,
  pay: 2400,
  support: { amount: 600, day: 5 },
  rent: 900,
  utilities: 140,
  insurance: 120,
  phone: 80,
  groceries: 450,
  transport: 200,
  accounts: [
    { name: 'Everyday checking', type: 'checking', balance: 2200, owner: 'mine' },
    { name: 'Emergency savings', type: 'savings', balance: 4500, owner: 'mine' },
    { name: 'Joint savings', type: 'savings', balance: 4000, owner: 'joint' },
    { name: '', type: 'checking', balance: 0, owner: 'mine' },
  ],
  debts: [
    { name: 'Credit card', balance: 1500, rate: 22.9, minimum: 40, owner: 'mine' },
    { name: 'Car loan', balance: 2000, rate: 6.4, minimum: 120, owner: 'mine' },
    { name: 'Joint credit card', balance: 1200, rate: 19.9, minimum: 35, owner: 'joint' },
  ],
  emergencyMonthly: 150,
  goal: { title: 'Kids summer camp', target: 1200, monthly: 100 },
}

describe('onboarding', () => {
  const a = Answers.parse(sarahAnswers)

  it('previews the Sarah acceptance numbers', () => {
    expect(previewPlan(a)).toEqual({
      income: 3000,
      essentials: 2050,
      savings: 250,
      flexibleAllowance: 700,
      weekly: 161.54,
      shortfall: 0,
      emergencyTarget: 6150,
      emergencyMonths: 11,
      emergencyReached: false,
      covered: null,
      debtsToCheck: [],
    })
  })

  it('turns minimums on her own debts into one fixed bill, leaving joint ones out', () => {
    const min = buildStartingPlan(a).categories.find((c) => c.systemKey === 'debt_minimums')
    expect(min).toMatchObject({ name: 'Minimum debt payments', bucket: 'fixed', monthlyLimit: 160, dueDay: 22 })
  })

  it('splits the flexible allowance into starting categories that add up exactly', () => {
    const flex = buildStartingPlan(a).categories.filter((c) => c.bucket === 'flexible')
    expect(flex.map((c) => [c.name, c.monthlyLimit])).toEqual([
      ['Dining out', 175],
      ["Kids' activities", 140],
      ['Clothing', 105],
      ['Personal care', 105],
      ['Fun and hobbies', 70],
      ['Gifts & other', 105],
    ])
  })

  it('a Kids’ activities category for anyone with children, even when costs aren’t shared', () => {
    const kids = (over: Partial<AnswersInput>) =>
      buildStartingPlan(Answers.parse({ ...sarahAnswers, ...over }))
        .categories.filter((c) => c.bucket === 'flexible')
        .some((c) => c.name === "Kids' activities")
    expect(kids({ sharesChildCosts: false, hasChildren: true })).toBe(true)
    expect(kids({ sharesChildCosts: false, hasChildren: false })).toBe(false)
    expect(kids({ sharesChildCosts: false })).toBe(false) // older answers without hasChildren
  })

  it('adds childcare, support she pays and school costs as their own categories', () => {
    const plan = buildStartingPlan(Answers.parse({ ...sarahAnswers, childcare: 400, supportPaid: 250, kidsCosts: 80 }))
    const byName = (n: string) => plan.categories.find((c) => c.name === n)
    expect(byName('Childcare')).toMatchObject({ bucket: 'fixed', monthlyLimit: 400, dueDay: 1 })
    expect(byName('Support I pay')).toMatchObject({ bucket: 'fixed', monthlyLimit: 250 })
    expect(byName('School and kids’ clothes')).toMatchObject({ bucket: 'variable', monthlyLimit: 80 })
    // Left out (older answers) or 0: no categories, and Sarah's numbers don't move.
    expect(buildStartingPlan(a).categories.map((c) => c.name)).not.toContain('Childcare')
    expect(previewPlan(Answers.parse({ ...sarahAnswers, childcare: 0, supportPaid: 0, kidsCosts: 0 })).flexibleAllowance).toBe(700)
  })

  it('leaves out blank bills and unnamed accounts', () => {
    const rows = onboardingRows(Answers.parse({ ...sarahAnswers, insurance: 0 }))
    expect(rows.p_categories.map((c) => c.name)).not.toContain('Insurance')
    expect(rows.p_accounts).toHaveLength(3)
  })

  it('shows a shortfall when the plan does not balance', () => {
    const p = previewPlan(Answers.parse({ ...sarahAnswers, pay: 1000 }))
    expect(p.flexibleAllowance).toBe(-700)
    expect(p.shortfall).toBe(700)
    expect(p.weekly).toBe(0)
  })

  it('rejects nonsense', () => {
    expect(Answers.safeParse({ ...sarahAnswers, pay: -5 }).success).toBe(false)
    expect(Answers.safeParse({ ...sarahAnswers, situation: 'other' }).success).toBe(false)
    expect(Answers.safeParse({ ...sarahAnswers, support: { amount: 600, day: 31 } }).success).toBe(false)
  })
})
