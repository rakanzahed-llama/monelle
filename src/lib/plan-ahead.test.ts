/** Plan ahead: the three-month look-ahead and "what if". Written before the UI. */
import { describe, expect, it } from 'vitest'
import { applyWhatIf, lookAhead, monthSpending, outlook, spendableBalance, sumMoney, tightReason, whatIf } from './finance'
import { SARAH_TODAY, sarah } from './fixtures/sarah'
import { whatIfAnswer } from './what-if-answer'
import type { WhatIfChanges } from './finance'

// Sarah, Wednesday 18 November 2026: pay (2,400) on the 1st, support (600) on the 5th.
const h = sarah()

describe('look ahead', () => {
  const start = spendableBalance(h.accounts)
  const la = lookAhead(h, SARAH_TODAY, start)

  it('starts from her own checking accounts only', () => {
    expect(start).toBe(2200)
    expect(la.startBalance).toBe(2200)
  })

  it('covers about three months in Monday-to-Sunday weeks', () => {
    expect(la.weeks[0]).toMatchObject({ start: '2026-11-16', end: '2026-11-22' })
    expect(la.weeks.at(-1)!.end >= '2027-02-15').toBe(true)
    expect(la.weeks.length).toBe(14)
  })

  it('puts pay, support, bills and savings on their days', () => {
    const nov = la.weeks[0]!.events.map((e) => [e.date, e.name, e.amount])
    expect(nov).toEqual([
      ['2026-11-20', 'Phone & subscriptions', -80],
      ['2026-11-22', 'Credit card minimum', -40],
    ])
    const dec1 = la.weeks.flatMap((w) => w.events).filter((e) => e.date === '2026-12-01')
    expect(dec1.map((e) => [e.kind, e.amount])).toEqual([
      ['income', 2400],
      ['bill', -900],
      ['saving', -250],
    ])
    expect(la.weeks.flatMap((w) => w.events).find((e) => e.date === '2026-12-05')).toMatchObject({ kind: 'support', amount: 600 })
  })

  it('spreads everyday spending at her pace and adds up exactly', () => {
    const s = monthSpending(h, SARAH_TODAY)
    const variableLeft = sumMoney(s.categories.filter((c) => c.bucket === 'variable').map((c) => Math.max(0, c.left)))
    const november = sumMoney([variableLeft, s.leftThisMonth])
    // Rest of November, then December and January in full (650 + 700), then 16 of February's 28 days.
    const expected = sumMoney([november, 1350, 1350, Math.round((1350 * 16 * 100) / 28) / 100])
    const everyday = sumMoney(la.weeks.map((w) => w.everyday))
    expect(Math.abs(everyday - expected)).toBeLessThanOrEqual(0.01)
    // The balance follows from the start, money in and out.
    const events = sumMoney(la.weeks.flatMap((w) => w.events.map((e) => e.amount)))
    expect(la.weeks.at(-1)!.endBalance).toBe(sumMoney([2200, events, -everyday]))
  })

  it('flags the weeks where the balance would go below zero', () => {
    const empty = lookAhead(h, SARAH_TODAY, 0)
    expect(empty.firstShortDate).toBe('2026-11-18')
    expect(empty.weeks[0]!.tight).toBe(true)
    const plenty = lookAhead(h, SARAH_TODAY, 10_000)
    expect(plenty.firstShortDate).toBeNull()
    expect(plenty.weeks.every((w) => !w.tight)).toBe(true)
  })
})

describe('why money looks tight', () => {
  it('is null when it never goes below zero', () => {
    expect(tightReason(lookAhead(h, SARAH_TODAY, 10_000), h, SARAH_TODAY)).toBeNull()
  })

  it('says what goes out before the next pay, and what would cover it', () => {
    const la = lookAhead(h, SARAH_TODAY, 600)
    const r = tightReason(la, h, SARAH_TODAY)!
    expect(r.shortBy).toBe(-la.lowest)
    // The plan adds up each month: it's the timing.
    expect(r.timing).toBe(true)
    // The lowest day is just before money comes in, and money in comes next.
    expect(r.nextIn!.amount).toBeGreaterThan(0)
    expect(r.nextIn!.date > r.lowestOn).toBe(true)
    // What goes out from the last money in to the lowest day adds up to the drop.
    const before = la.days.find((d) => d.date === r.from)
    const dayBefore = la.days[la.days.indexOf(before!) - 1]
    const startOfWindow = r.from === SARAH_TODAY ? la.startBalance : dayBefore!.balance + sumMoney(la.weeks.flatMap((w) => w.events).filter((e) => e.date === r.from && e.amount > 0).map((e) => e.amount))
    const out = sumMoney([...r.bills.map((b) => -b.amount), r.saving, r.everyday])
    expect(Math.abs(sumMoney([startOfWindow, -out]) - la.lowest)).toBeLessThanOrEqual(0.01)
    expect(Math.abs(r.startAmount - startOfWindow)).toBeLessThanOrEqual(0.01)
    // Biggest bill first.
    expect(r.bills.every((b, i) => i === 0 || r.bills[i - 1]!.amount <= b.amount)).toBe(true)
    expect(r.perWeekLess * Math.ceil((la.days.findIndex((d) => d.date === r.lowestOn) + 1) / 7)).toBeGreaterThanOrEqual(r.shortBy)
  })

  it('is not timing when the plan itself is short each month', () => {
    const short = whatIf(h, { supportStops: true, newMonthlyCost: 300 })
    expect(short.after.plan.flexibleAllowance).toBeLessThan(0)
    const h2 = { ...h, income: h.income.filter((i) => !i.isSupport), categories: [...h.categories, { id: 'x', name: 'New', bucket: 'fixed' as const, monthlyLimit: 300, dueDay: 15, owner: 'mine' as const }] }
    const r = tightReason(lookAhead(h2, SARAH_TODAY, 600), h2, SARAH_TODAY)!
    expect(r.timing).toBe(false)
  })
})

describe('what if', () => {
  it('support stops', () => {
    const r = whatIf(h, { supportStops: true })
    expect(r.before.plan.flexibleAllowance).toBe(700)
    expect(r.after.plan).toMatchObject({ income: 2400, flexibleAllowance: 100 })
    expect(r.after.weekly).toBe(23.08)
    expect(r.change).toMatchObject({ income: -600, flexibleAllowance: -600, weekly: -138.46 })
  })

  it('her own income changes (support stays)', () => {
    const r = whatIf(h, { ownIncome: 3000 })
    expect(r.after.plan).toMatchObject({ income: 3600, flexibleAllowance: 1300 })
  })

  it('a bill changes, for example keeping the house with a bigger mortgage', () => {
    const r = whatIf(h, { billChange: { categoryId: 'rent', amount: 1200 } })
    expect(r.after.plan).toMatchObject({ essentials: 2350, flexibleAllowance: 400 })
    expect(r.after.emergency.target).toBe(7050)
  })

  it('a new monthly cost, and a one-off amount such as a settlement', () => {
    expect(whatIf(h, { newMonthlyCost: 100 }).after.plan.flexibleAllowance).toBe(600)
    const r = whatIf(h, { oneOff: 5000 })
    expect(r.after.net).toBe(12_200)
    expect(r.after.emergency).toMatchObject({ current: 9500, reached: true })
    expect(r.change.net).toBe(5000)
  })

  it('a plan that would be short shows the shortfall', () => {
    const r = whatIf(h, { supportStops: true, newMonthlyCost: 300 })
    expect(r.after.plan.shortfall).toBe(200)
  })

  it('never changes her real data', () => {
    const before = JSON.stringify(h)
    whatIf(h, { supportStops: true, ownIncome: 1, billChange: { categoryId: 'rent', amount: 0 }, newMonthlyCost: 5, oneOff: -50 })
    expect(JSON.stringify(h)).toBe(before)
  })
})

describe('which weeks look tight', () => {
  const at = (start: number) => outlook(lookAhead(h, SARAH_TODAY, start), h)

  it('has none when there is plenty', () => {
    const o = at(10_000)
    expect(o.level).toBe('ok')
    expect(o.tight).toEqual([])
    expect(o.months.map((m) => m.month)).toEqual(['2026-11-01', '2026-12-01', '2027-01-01', '2027-02-01'])
    expect(o.weeks[0]).toMatchObject({ from: SARAH_TODAY, to: '2026-11-22' })
  })

  it('warns before the money runs out: under a usual week of everyday spending is a bit tight', () => {
    const lowest = lookAhead(h, SARAH_TODAY, 10_000).lowest
    // 650 essentials + 700 spending money is about $311.54 a week.
    expect(at(10_000 - lowest + 311.54).level).toBe('ok')
    expect(at(10_000 - lowest + 311.53).level).toBe('careful')
    expect(at(10_000 - lowest).level).toBe('careful')
    expect(at(10_000 - lowest - 0.01).level).toBe('short')
  })

  it('gives every week to one month, and each month its worst week', () => {
    const o = at(600)
    expect(o.months.flatMap((m) => m.weeks)).toEqual(o.weeks)
    expect(o.level).toBe('short')
    for (const w of o.weeks) expect(w.level === 'short').toBe(w.week.tight)
  })
})

describe('what if, in plain words', () => {
  const ask = (c: WhatIfChanges, who = h) => {
    const then = applyWhatIf(who, c)
    return whatIfAnswer(who, c, outlook(lookAhead(then, SARAH_TODAY, 2200), then))
  }

  it('says when it fits, when it needs care and when it is too much', () => {
    expect(ask({ newMonthlyCost: 100 })).toMatchObject({ title: 'You could manage this.', weekly: { now: 161.54, then: 138.46 } })
    expect(ask({ supportStops: true })).toMatchObject({ tone: 'careful', title: 'You could manage this, with care.' })
    const much = ask({ newMonthlyCost: 2000 })
    expect(much).toMatchObject({ tone: 'hard', title: 'Your money wouldn’t stretch to this yet.' })
    expect(much.body).toMatch(/^You’d be \$1,300 short each month\. The money in your everyday account could run out around /)
    expect(ask({ ownIncome: 3000 })).toMatchObject({ tone: 'good', title: 'You’d have more room.' })
  })

  it('answers a one-off from her savings', () => {
    expect(ask({ oneOff: -2000 })).toMatchObject({ tone: 'good', savings: { now: 4500, then: 2500 }, body: 'You’d have $2,500 left in savings.' })
    expect(ask({ oneOff: -5000 })).toMatchObject({ tone: 'hard', body: 'You’d need $500 more. You could ask if you can pay a little each month instead.' })
    expect(ask({ oneOff: 5000 })).toMatchObject({ tone: 'good', savings: { now: 4500, then: 9500 } })
  })

  it('never calls it a shortfall when nothing would be coming in', () => {
    const alone = { ...h, income: h.income.filter((i) => !i.isSupport) }
    const a = ask({ ownIncome: 0 }, alone)
    expect(a.body).toBe('The money you have would cover about 3 months of bills, groceries and transport.')
    expect(JSON.stringify(a)).not.toMatch(/short|−/)
    expect(a.weekly).toBeUndefined()
  })

  it('keeps weekly pay weekly, at the new amount', () => {
    const weekly = { ...h, income: [{ id: 'p', name: 'Pay', amount: 2600, owner: 'mine' as const, payEvery: 'weekly' as const, payAmount: 600, nextPayOn: '2026-11-20' }] }
    const then = applyWhatIf(weekly, { ownIncome: 1300 })
    expect(then.income[0]).toMatchObject({ amount: 1300, payEvery: 'weekly', payAmount: 300, nextPayOn: '2026-11-20' })
  })
})
