import { describe, expect, it } from 'vitest'
import {
  affordCheck,
  childCostBalance,
  childCostsNet,
  nextOnDay,
  supportState,
  upcoming,
  defaultFlexibleCategories,
  emergencyFund,
  fullBillAmount,
  goalProgress,
  minimumDebtPayments,
  mondayOf,
  monthSpending,
  monthsToReach,
  paceStatus,
  plan,
  planShortfallMessage,
  position,
  shortfallWarning,
  sumMoney,
  weekEnd,
  weekMood,
  weekStart,
  weeklyBudget,
  type Household,
  type Transaction,
} from './finance'
import { formatMoney } from './format'
import { SARAH_TODAY, sarah } from './fixtures/sarah'

const withTx = (h: Household, ...tx: Omit<Transaction, 'id'>[]): Household => ({
  ...h,
  transactions: [...h.transactions, ...tx.map((t, i) => ({ ...t, id: `x${i}` }))],
})

describe('Sarah acceptance numbers', () => {
  const h = sarah()
  const p = plan(h)
  const pos = position(h)
  const ef = emergencyFund(h)

  it('plan', () => {
    expect(p.income).toBe(3000)
    expect(p.fixed).toBe(1400)
    expect(p.variable).toBe(650)
    expect(p.essentials).toBe(2050)
    expect(p.savings).toBe(250)
    expect(p.flexibleAllowance).toBe(700)
    expect(p.shortfall).toBe(0)
    expect(shortfallWarning(p)).toBeNull()
  })

  it('weekly flexible budget', () => {
    expect(weeklyBudget(p.flexibleAllowance)).toBe(161.54)
  })

  it('net position counts only items marked mine', () => {
    expect(pos.assets).toBe(10700)
    expect(pos.debts).toBe(3500)
    expect(pos.net).toBe(7200)
  })

  it('joint items are tracked but excluded', () => {
    expect(pos.jointAssets).toBe(4000)
    expect(pos.jointDebts).toBe(1200)
  })

  it('emergency fund target is 3 x essentials', () => {
    expect(ef.target).toBe(6150)
  })
})

describe('month spending (Sarah, Wed 18 Nov 2026)', () => {
  const s = monthSpending(sarah(), SARAH_TODAY)

  it('left to spend this month = allowance - flexible spending', () => {
    expect(s.flexibleSpent).toBe(324)
    expect(s.leftThisMonth).toBe(376)
  })

  it('left this week counts flexible spending since Monday', () => {
    expect(s.weekStart).toBe('2026-11-16')
    expect(s.weekly).toBe(161.54)
    expect(s.weekSpent).toBe(116)
    expect(s.leftThisWeek).toBe(45.54)
  })

  it('ignores transactions from other months', () => {
    const dine = s.categories.find((c) => c.categoryId === 'dine')
    expect(dine?.spent).toBe(82)
    expect(dine?.left).toBe(98)
  })

  it('fixed and variable spending within limits never touch flexible money', () => {
    const groc = s.categories.find((c) => c.categoryId === 'groc')
    expect(groc).toMatchObject({ spent: 284, left: 166, overspill: 0 })
  })

  it('left this week is never more than what is left for the month', () => {
    const big = withTx(sarah(), { categoryId: 'cloth', amount: 350, spentOn: '2026-11-03' })
    const r = monthSpending(big, SARAH_TODAY)
    expect(r.leftThisMonth).toBe(26)
    expect(r.leftThisWeek).toBe(26)
  })
})

describe('variable overspend spills into flexible money', () => {
  it('only the part past the limit counts, in the week it happened', () => {
    const h = withTx(sarah(), { categoryId: 'groc', amount: 200, spentOn: '2026-11-17' })
    const s = monthSpending(h, SARAH_TODAY)
    const groc = s.categories.find((c) => c.categoryId === 'groc')
    expect(groc).toMatchObject({ spent: 484, left: -34, overspill: 34 })
    expect(s.flexibleSpent).toBe(358)
    expect(s.leftThisMonth).toBe(342)
    expect(s.weekSpent).toBe(150)
    expect(s.leftThisWeek).toBe(11.54)
  })

  it('is never double counted', () => {
    const h = withTx(sarah(), { categoryId: 'groc', amount: 200, spentOn: '2026-11-17' })
    const s = monthSpending(h, SARAH_TODAY)
    const totalOut = sumMoney(
      h.transactions.filter((t) => t.spentOn >= '2026-11-01').map((t) => t.amount),
    )
    const nonFlexibleWithinLimits = sumMoney(
      s.categories.filter((c) => c.bucket !== 'flexible').map((c) => Math.min(c.spent, c.limit)),
    )
    expect(sumMoney([s.flexibleSpent, nonFlexibleWithinLimits])).toBe(totalOut)
  })

  it('is dated to the transaction that crossed the limit', () => {
    // 92 + 104 + 200 (10 Nov) = 396, then 88 on 14 Nov crosses 450: spill of 34 dated 14 Nov, before this week.
    const h = withTx(sarah(), { categoryId: 'groc', amount: 200, spentOn: '2026-11-10' })
    const s = monthSpending(h, SARAH_TODAY)
    expect(s.flexibleSpent).toBe(358)
    expect(s.weekSpent).toBe(116)
  })

  it('adds up across several transactions past the limit', () => {
    const h = withTx(
      sarah(),
      { categoryId: 'groc', amount: 150, spentOn: '2026-11-16' }, // 434, no spill
      { categoryId: 'groc', amount: 50, spentOn: '2026-11-17' }, // 484, spill 34
      { categoryId: 'groc', amount: 20, spentOn: '2026-11-18' }, // 504, spill 20
    )
    const s = monthSpending(h, SARAH_TODAY)
    expect(s.flexibleSpent).toBe(324 + 54)
    expect(s.weekSpent).toBe(116 + 54)
  })
})

describe('negative allowance', () => {
  const h: Household = {
    ...sarah(),
    income: [{ id: 'sal', name: 'Salary', amount: 2000, owner: 'mine' }],
  }
  const p = plan(h)

  it('reports the shortfall and a weekly budget of 0', () => {
    expect(p.flexibleAllowance).toBe(-300)
    expect(p.shortfall).toBe(300)
    expect(weeklyBudget(p.flexibleAllowance)).toBe(0)
  })

  it('left figures go negative, and the week is capped by the month', () => {
    const s = monthSpending(h, SARAH_TODAY)
    expect(s.leftThisMonth).toBe(-624)
    expect(s.leftThisWeek).toBe(-624)
  })

  it('has a plain-language warning', () => {
    const w = shortfallWarning(p)
    expect(w).not.toBeNull()
    expect(planShortfallMessage(w!, (n) => formatMoney(n))).toBe(
      'Your plan is $300 short each month. Money in: $2,000. Bills and essentials: $2,050. Saving: $250. ' +
        'More is going out than coming in. Lowering savings for now is a fine first step.',
    )
  })

  it('any purchase in a flexible category would dip into savings', () => {
    const r = affordCheck(h, SARAH_TODAY, 10, 'dine')
    expect(r.verdict).toBe('dips_into_savings')
    expect(r.fromSavings).toBe(10)
  })
})

describe('zero savings', () => {
  const h: Household = { ...sarah(), goals: [] }

  it('everything after essentials is flexible', () => {
    const p = plan(h)
    expect(p.savings).toBe(0)
    expect(p.flexibleAllowance).toBe(950)
    expect(weeklyBudget(p.flexibleAllowance)).toBe(219.23)
  })

  it('emergency fund has no timeline without a monthly amount', () => {
    const ef = emergencyFund(h)
    expect(ef.monthly).toBe(0)
    expect(ef.monthsToTarget).toBeNull()
    expect(ef.target).toBe(6150)
  })

  it('dipping into savings has no measurable delay', () => {
    const r = affordCheck(h, SARAH_TODAY, 1000, 'cloth')
    expect(r.verdict).toBe('dips_into_savings')
    expect(r.emergencyDelayWeeks).toBeNull()
  })
})

describe('ownership: joint and former-partner items are excluded', () => {
  const base = sarah()
  const h: Household = {
    ...base,
    accounts: [
      ...base.accounts,
      { id: 'j2', name: 'Joint brokerage', type: 'investment', balance: 50000, owner: 'joint' },
      { id: 'x1', name: "Former partner's savings", type: 'savings', balance: 20000, owner: 'former_partner' },
    ],
    debts: [...base.debts, { id: 'x2', name: "Former partner's loan", balance: 9999, minimumPayment: 200, owner: 'former_partner' }],
  }
  const pos = position(h)

  it('net position is unchanged', () => {
    expect(pos.net).toBe(7200)
    expect(pos.assets).toBe(10700)
    expect(pos.debts).toBe(3500)
  })

  it('joint and former-partner totals are kept separately', () => {
    expect(pos.jointAssets).toBe(54000)
    expect(pos.jointDebts).toBe(1200)
    expect(pos.formerPartnerAssets).toBe(20000)
    expect(pos.formerPartnerDebts).toBe(9999)
  })

  it('only her own savings accounts count toward the emergency fund', () => {
    expect(emergencyFund(h).current).toBe(4500)
  })

  it('only her own debts become minimum debt payments', () => {
    expect(minimumDebtPayments(h.debts)).toBe(160)
  })

  it('a joint bill is entered as her share; split is display only', () => {
    expect(plan(h).fixed).toBe(1400)
    expect(fullBillAmount(80, 50)).toBe(160)
    expect(fullBillAmount(80, null)).toBe(80)
  })
})

describe('emergency fund and goal timelines', () => {
  it('Sarah reaches her emergency fund in 11 months', () => {
    const ef = emergencyFund(sarah())
    expect(ef.current).toBe(4500)
    expect(ef.remaining).toBe(1650)
    expect(ef.monthly).toBe(150)
    expect(ef.monthsToTarget).toBe(11)
    expect(ef.reached).toBe(false)
  })

  it('uses the automatic target (3 x essentials) unless she sets her own', () => {
    expect(emergencyFund(sarah())).toMatchObject({ target: 6150, automaticTarget: 6150, customTarget: false })
    const base = sarah()
    const mine = { ...base, goals: base.goals.map((g) => (g.isEmergencyFund ? { ...g, targetAmount: 9000 } : g)) }
    expect(emergencyFund(mine)).toMatchObject({ target: 9000, automaticTarget: 6150, customTarget: true, remaining: 4500, monthsToTarget: 30, progress: 0.5 })
    // A blank or zero target means automatic.
    const zero = { ...base, goals: base.goals.map((g) => (g.isEmergencyFund ? { ...g, targetAmount: 0 } : g)) }
    expect(emergencyFund(zero)).toMatchObject({ target: 6150, customTarget: false })
  })

  it('reports 0 months once reached', () => {
    const base = sarah()
    const h = { ...base, accounts: base.accounts.map((a) => (a.id === 'ef' ? { ...a, balance: 7000 } : a)) }
    const ef = emergencyFund(h)
    expect(ef).toMatchObject({ reached: true, monthsToTarget: 0, remaining: 0, progress: 1 })
  })

  it('custom goal timeline', () => {
    const camp = sarah().goals.find((g) => g.id === 'camp')!
    expect(goalProgress(camp)).toMatchObject({ remaining: 900, monthsToTarget: 9, progress: 0.25 })
  })

  it('monthsToReach rounds up partial months', () => {
    expect(monthsToReach(100, 30)).toBe(4)
    expect(monthsToReach(0, 30)).toBe(0)
    expect(monthsToReach(100, 0)).toBeNull()
  })
})

describe('afford check', () => {
  const h = sarah()

  it('fits comfortably', () => {
    const r = affordCheck(h, SARAH_TODAY, 45, 'dine')
    expect(r.verdict).toBe('fits')
    expect(r.week).toEqual({ before: 45.54, after: 0.54 })
    expect(r.month).toEqual({ before: 376, after: 331 })
    expect(r.category).toEqual({ before: 98, after: 53 })
    expect(r.emergencyDelayWeeks).toBe(0)
  })

  it('more than this week’s share', () => {
    const r = affordCheck(h, SARAH_TODAY, 60, 'dine')
    expect(r.verdict).toBe('over_week')
    expect(r.week.after).toBe(-14.46)
    expect(r.daysLeftInMonth).toBe(13)
  })

  it('variable spending within its limit does not touch flexible money', () => {
    const r = affordCheck(h, SARAH_TODAY, 100, 'groc')
    expect(r.verdict).toBe('fits')
    expect(r.flexibleHit).toBe(0)
    expect(r.week).toEqual({ before: 45.54, after: 45.54 })
    expect(r.category).toEqual({ before: 166, after: 66 })
  })

  it('past the category plan: only the overspill hits flexible', () => {
    const r = affordCheck(h, SARAH_TODAY, 200, 'groc')
    expect(r.verdict).toBe('over_category')
    expect(r.flexibleHit).toBe(34)
    expect(r.week.after).toBe(11.54)
    expect(r.category.after).toBe(-34)
  })

  it('would dip into savings and delay the emergency fund', () => {
    const r = affordCheck(h, SARAH_TODAY, 500, 'cloth')
    expect(r.verdict).toBe('dips_into_savings')
    expect(r.fromSavings).toBe(124)
    expect(r.month.after).toBe(-124)
    // 124 / 150 a month x 52/12 weeks a month = 3.58 -> about 4 weeks
    expect(r.emergencyDelayWeeks).toBe(4)
  })

  it('asks for an amount when it is zero', () => {
    expect(affordCheck(h, SARAH_TODAY, 0, 'dine').verdict).toBe('enter_amount')
  })

  it('rejects fixed bills and unknown categories', () => {
    expect(() => affordCheck(h, SARAH_TODAY, 10, 'rent')).toThrow(RangeError)
    expect(() => affordCheck(h, SARAH_TODAY, 10, 'nope')).toThrow(RangeError)
  })
})

describe('weeks', () => {
  it('weeks start on Monday', () => {
    expect(mondayOf('2026-11-18')).toBe('2026-11-16') // Wednesday
    expect(mondayOf('2026-11-16')).toBe('2026-11-16') // Monday
    expect(mondayOf('2026-11-22')).toBe('2026-11-16') // Sunday
  })

  it('a week that began last month starts on the 1st', () => {
    expect(weekStart('2026-12-02')).toBe('2026-12-01') // Monday was 30 Nov
    expect(weekStart('2026-11-18')).toBe('2026-11-16')
  })

  it('crosses year boundaries', () => {
    expect(mondayOf('2027-01-01')).toBe('2026-12-28')
    expect(weekStart('2027-01-01')).toBe('2027-01-01')
  })

  it('early in a month, last month’s spending does not count this week', () => {
    const h = withTx(sarah(), { categoryId: 'dine', amount: 40, spentOn: '2026-12-01' })
    const s = monthSpending(h, '2026-12-02')
    expect(s.weekStart).toBe('2026-12-01')
    expect(s.flexibleSpent).toBe(40)
    expect(s.weekSpent).toBe(40)
    expect(s.leftThisWeek).toBe(121.54)
  })
})

describe('helpers', () => {
  it('sums money exactly', () => {
    expect(sumMoney([0.1, 0.2])).toBe(0.3)
    expect(sumMoney([19.99, 0.01, -5])).toBe(15)
  })

  it('pace status uses the even-pace marker', () => {
    // 18 Nov: 60% through the month
    expect(paceStatus(284, 450, SARAH_TODAY)).toBe('ok')
    expect(paceStatus(400, 450, SARAH_TODAY)).toBe('ahead')
    expect(paceStatus(460, 450, SARAH_TODAY)).toBe('over')
  })

  it('default flexible categories add up to the allowance', () => {
    const withKids = defaultFlexibleCategories(700, true)
    expect(withKids.map((c) => c.monthlyLimit)).toEqual([175, 140, 105, 105, 70, 105])
    const noKids = defaultFlexibleCategories(700, false)
    expect(noKids.map((c) => c.name)).not.toContain("Kids' activities")
    expect(noKids.reduce((t, c) => t + c.monthlyLimit, 0)).toBe(700)
    expect(defaultFlexibleCategories(-50, true).every((c) => c.monthlyLimit === 0)).toBe(true)
  })

  it('formats money like the prototype', () => {
    expect(formatMoney(1234)).toBe('$1,234')
    expect(formatMoney(161.54)).toBe('$161.54')
    expect(formatMoney(-300)).toBe('−$300')
  })
})

describe('calendar', () => {
  it('finds the next due date, rolling into next month and next year', () => {
    expect(nextOnDay(20, '2026-11-18')).toBe('2026-11-20')
    expect(nextOnDay(18, '2026-11-18')).toBe('2026-11-18')
    expect(nextOnDay(1, '2026-11-18')).toBe('2026-12-01')
    expect(nextOnDay(5, '2026-12-30')).toBe('2027-01-05')
  })

  it('lists Sarah’s bills and support for the next 30 days, soonest first', () => {
    const list = upcoming(sarah(), SARAH_TODAY)
    expect(list.map((x) => [x.id, x.daysAway])).toEqual([
      ['phone', 2],
      ['card', 4],
      ['rent', 13],
      ['sup', 17],
      ['car', 20],
      ['util', 24],
      ['ins', 27],
    ])
    expect(list.find((x) => x.id === 'sup')?.kind).toBe('incoming')
    expect(list.find((x) => x.id === 'phone')?.owner).toBe('joint')
  })

  it('leaves out anything further than the window', () => {
    expect(upcoming(sarah(), SARAH_TODAY, 7).map((x) => x.id)).toEqual(['phone', 'card'])
  })

  it('knows when support is late', () => {
    expect(supportState(5, SARAH_TODAY, false)).toBe('late')
    expect(supportState(20, SARAH_TODAY, false)).toBe('expected')
    expect(supportState(5, SARAH_TODAY, true)).toBe('received')
  })
})

describe('shared child costs', () => {
  it('works out who owes whom', () => {
    expect(childCostBalance({ amount: 85, herSharePct: 50, paidBy: 'me', settled: false })).toBe(42.5)
    expect(childCostBalance({ amount: 40, herSharePct: 50, paidBy: 'former_partner', settled: false })).toBe(-20)
    expect(childCostBalance({ amount: 100, herSharePct: 60, paidBy: 'me', settled: false })).toBe(40)
    expect(childCostBalance({ amount: 100, herSharePct: 60, paidBy: 'me', settled: true })).toBe(0)
  })

  it('nets them out', () => {
    expect(
      childCostsNet([
        { amount: 85, herSharePct: 50, paidBy: 'me', settled: false },
        { amount: 40, herSharePct: 50, paidBy: 'former_partner', settled: false },
      ]),
    ).toBe(22.5)
  })
})

describe('this week, for Home', () => {
  it('ends on Sunday, or at the end of the month if that comes first', () => {
    expect(weekEnd('2026-12-03')).toBe('2026-12-06')
    expect(weekEnd('2026-12-06')).toBe('2026-12-06')
    expect(weekEnd('2026-12-29')).toBe('2026-12-31')
    expect(weekEnd('2026-11-30')).toBe('2026-11-30')
  })

  it('is on track, tight (under 20% left) or over', () => {
    expect(weekMood({ weekly: 161.54, weekSpent: 50, leftThisWeek: 111.54 })).toBe('on_track')
    expect(weekMood({ weekly: 161.54, weekSpent: 130, leftThisWeek: 31.54 })).toBe('tight')
    expect(weekMood({ weekly: 161.54, weekSpent: 161.54, leftThisWeek: 0 })).toBe('tight')
    expect(weekMood({ weekly: 161.54, weekSpent: 170, leftThisWeek: 0 })).toBe('over')
    // The month's remainder can cap the week: little left counts as tight.
    expect(weekMood({ weekly: 161.54, weekSpent: 10, leftThisWeek: 20 })).toBe('tight')
  })
})
