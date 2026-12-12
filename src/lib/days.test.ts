/** Pay days, bill days, weekly pay, no income, and no former partner. */
import { describe, expect, it } from 'vitest'
import { buildDemoHousehold } from './fixtures/demo'
import { checkDaysOps, dayValue, daysToCheck, readDay } from './days'
import { lookAhead, monthlyFromPay, noIncomeCover, payOn, plan, upcoming, type IncomeSource } from './finance'
import { toHousehold, type HouseholdData } from './household-data'
import { Answers, buildStartingPlan, onboardingRows, previewPlan, type AnswersInput } from './onboarding'
import { pickReminder } from './reminders'
import { checklistFor } from './content'
import { creditGroupsFor } from './credit'
import { fitsHer, hasFormerPartner, showsAgreements, showsFormerPartnerItems } from './kids'
import { lessonGroupsFor } from './lessons'
import { aboutHer } from './mona/prompt'
import { runTool } from './mona/tools'
import { cardView } from './mona/cards'
import { kindsFor } from './big-sum'

const TODAY = '2026-12-10'
const base: AnswersInput = {
  firstName: 'Ana', situation: 'starting_fresh', involvement: 'new', sharesChildCosts: false, hasChildren: false, childSharePct: 50,
  pay: 2000, support: null, rent: 900, utilities: 100, insurance: 0, phone: 40, groceries: 300, transport: 60, accounts: [], debts: [], emergencyMonthly: 0, goal: null,
}
const build = (x: Partial<AnswersInput>) => buildStartingPlan(Answers.parse({ ...base, ...x }))

describe('weekly and two-weekly pay', () => {
  it('works out the monthly amount from 52 or 26 pays a year', () => {
    expect(monthlyFromPay(600, 'weekly')).toBe(2600)
    expect(monthlyFromPay(1000, 'two_weeks')).toBe(2166.67)
    expect(monthlyFromPay(2400, 'monthly')).toBe(2400)
  })

  const weekly: IncomeSource = { id: 'w', name: 'Pay', amount: 2600, owner: 'mine', payEvery: 'weekly', payAmount: 600, nextPayOn: '2026-12-11', payDay: 1 }
  it('lands on each pay day, before and after the date she gave', () => {
    expect(payOn(weekly, '2026-12-04')).toBe(600)
    expect(payOn(weekly, '2026-12-11')).toBe(600)
    expect(payOn(weekly, '2026-12-12')).toBe(0)
    expect(payOn(weekly, '2027-01-01')).toBe(600)
    const two = { ...weekly, payEvery: 'two_weeks' as const }
    expect([payOn(two, '2026-12-18'), payOn(two, '2026-12-25')]).toEqual([0, 600])
  })
  it('uses the monthly amount on its monthly day until she gives a pay day', () => {
    const later = { ...weekly, nextPayOn: null }
    expect([payOn(later, '2027-01-01'), payOn(later, '2026-12-11')]).toEqual([2600, 0])
  })
  it('Plan ahead counts every pay', () => {
    const la = lookAhead({ income: [weekly], categories: [], goals: [], transactions: [] }, TODAY, 0, 14)
    expect(la.weeks.flatMap((w) => w.events).map((e) => [e.date, e.amount])).toEqual([['2026-12-11', 600], ['2026-12-18', 600]])
  })
})

describe('days she hasn’t checked', () => {
  it('setup marks skipped days as not checked, and keeps the ones she gave', () => {
    const p = build({ billDays: { rent: 5 }, payDay: 15 })
    const bill = (n: string) => p.categories.find((c) => c.name === n)
    expect(bill('Rent or mortgage')).toMatchObject({ dueDay: 5, dayChecked: true })
    expect(bill('Phone')).toMatchObject({ dueDay: 20, dayChecked: false })
    expect(p.household.income[0]).toMatchObject({ payDay: 15, dayChecked: true })
    expect(build({}).household.income[0]).toMatchObject({ dayChecked: false })
  })
  it('a support day she skips is the end of the month, so it’s never called late too early', () => {
    expect(build({ support: { amount: 500, day: null } }).household.income.find((i) => i.isSupport)).toMatchObject({ payDay: 28, dayChecked: false })
  })
  it('saves the new values', () => {
    const rows = onboardingRows(Answers.parse({ ...base, pay: 600, payEvery: 'weekly', nextPayOn: '2026-12-11', hasFormerPartner: false }))
    expect(rows.p_income).toEqual([{ name: 'Pay, pension or benefits', amount: 2600, pay_day: 1, owner: 'mine', is_support: false, frequency: 'weekly', pay_amount: 600, next_pay_on: '2026-12-11', day_checked: true }])
    expect(rows.p_profile.has_former_partner).toBe(false)
  })

  const guessed = (): HouseholdData => {
    const d = buildDemoHousehold(TODAY)
    return { ...d, categories: d.categories.map((c) => (c.bucket === 'fixed' ? { ...c, due_day: 11, day_checked: false } : c)), transactions: [], income: d.income.map((i) => (i.is_support ? i : { ...i, day_checked: false })) }
  }
  it('never sends a bill reminder from a guessed day', () => {
    const prefs = { bills: true, support: false, arrangements: false, review: false, checkin: false }
    const d = guessed()
    expect(pickReminder(d, TODAY, prefs)).toBeNull()
    expect(pickReminder({ ...d, categories: d.categories.map((c) => ({ ...c, day_checked: true })) }, TODAY, prefs)).toBe('bill_due')
    expect(upcoming(toHousehold(d), TODAY, 5).every((b) => !b.dayChecked)).toBe(true)
  })
  it('lists them to check, and saves only the days she gives', () => {
    const items = daysToCheck(guessed())
    expect(items[0]?.kind).toBe('income')
    expect(daysToCheck(buildDemoHousehold(TODAY))).toEqual([])
    const ops = checkDaysOps(items, { [items[0]!.key]: '15', [items[1]!.key]: '' })
    expect(ops).toEqual([{ kind: 'update', list: 'income', id: items[0]!.id, patch: { pay_day: 15, day_checked: true } }])
    expect([readDay(''), readDay('29'), readDay('28'), dayValue(12, false), dayValue(12, true)]).toEqual([null, null, 28, '', '12'])
  })
  it('Ask Monelle is told which days are guesses, and doesn’t make one up for a new bill', () => {
    const d = guessed()
    expect(aboutHer(d).join(' ')).toContain('tap Check the days')
    expect(JSON.stringify(runTool('list_bills', {}, d, TODAY, () => 'p').result)).toContain('day_not_checked')
    const p = runTool('add_bill', { name: 'Gym', amount: 20 }, d, TODAY, () => 'p').proposal!
    expect(cardView(p).rows.find((r) => r.label === 'Due on')?.value).toBe('Not sure yet')
  })
})

describe('no money coming in', () => {
  it('setup works with nothing coming in', () => {
    const a = Answers.parse({ ...base, pay: 0, accounts: [{ name: 'Everyday', type: 'checking', balance: 3000, owner: 'mine' }, { name: 'Shared', type: 'savings', balance: 9000, owner: 'joint' }] })
    expect(buildStartingPlan(a).household.income).toEqual([])
    expect(previewPlan(a)).toMatchObject({ income: 0, essentials: 1400, covered: { money: 3000, months: 2 } })
  })
  it('only counts while nothing is coming in', () => {
    const d = buildDemoHousehold(TODAY)
    expect(noIncomeCover(toHousehold(d))).toBeNull()
    const none = { ...d, income: [] }
    expect(noIncomeCover(toHousehold(none))).toMatchObject({ months: 3 })
    expect(plan(toHousehold(none)).income).toBe(0)
    expect(aboutHer(none).join(' ')).toContain('no money coming in')
  })
})

describe('no former partner', () => {
  const d = (patch: Partial<HouseholdData['profile']>, bare = true): HouseholdData => {
    const x = buildDemoHousehold(TODAY)
    return { ...x, ...(bare ? { arrangements: [], childCosts: [], receipts: [], income: x.income.filter((i) => !i.is_support), accounts: x.accounts.filter((a) => a.owner !== 'former_partner'), debts: x.debts.filter((a) => a.owner !== 'former_partner') } : {}), profile: { ...x.profile, ...patch } }
  }
  const fresh = d({ situation: 'starting_fresh', has_former_partner: false, has_children: false })
  it('hides those parts when she says no, but never what she entered or anyone not asked', () => {
    expect([hasFormerPartner(fresh), showsAgreements(fresh), showsFormerPartnerItems(fresh)]).toEqual([false, false, false])
    expect(hasFormerPartner(d({ situation: 'starting_fresh', has_former_partner: null }))).toBe(true)
    expect(hasFormerPartner(d({ situation: 'widowed', has_former_partner: null }))).toBe(false)
    expect(showsAgreements(d({ has_former_partner: false }, false))).toBe(true)
  })
  it('to-dos, credit steps and lessons don’t mention one', () => {
    const her = fitsHer(fresh)
    const text = JSON.stringify([checklistFor(her), creditGroupsFor(false, false), lessonGroupsFor(her).map((g) => [g.group, g.lessons.map((l) => l.title)])])
    expect(text).not.toMatch(/former partner|separat|your partner/i)
    expect(aboutHer(fresh).join(' ')).toContain('no former partner')
    expect(kindsFor(false).slice(-2)).toEqual(['settlement', 'other'])
    expect(kindsFor(true)[0]).toBe('settlement')
  })
})
