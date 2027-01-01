import { describe, expect, it } from 'vitest'
import { emergencyFund, monthSpending, plan, position } from '../finance'
import { buildDemoHousehold, buildTestHousehold } from '../fixtures/demo'
import { toHousehold } from '../household-data'
import { demoReply } from './demo'

const TODAY = '2026-11-18'
const d = buildTestHousehold(TODAY)
let n = 0
const ask = (q: string) => demoReply(q, d, TODAY, () => `p${++n}`)

describe('demo household', () => {
  it('matches the Sarah acceptance numbers', () => {
    const h = toHousehold(d)
    expect(plan(h)).toMatchObject({ income: 3000, fixed: 1400, variable: 650, essentials: 2050, savings: 250, flexibleAllowance: 700 })
    expect(position(h)).toMatchObject({ assets: 10700, debts: 3500, net: 7200, jointAssets: 4000, jointDebts: 1200 })
    expect(emergencyFund(h).target).toBe(6150)
  })

  it('the example people see adds up, with money left and the payments on her debts in step', () => {
    for (const today of ['2026-11-18', '2027-01-19', '2027-02-28', '2027-03-01']) {
      const e = buildDemoHousehold(today)
      const h = toHousehold(e)
      expect(plan(h)).toMatchObject({ income: 5500, fixed: 2450, variable: 850, essentials: 3300, savings: 700, flexibleAllowance: 1500 })
      expect(position(h)).toMatchObject({ assets: 69500, debts: 3900, net: 65600 })
      expect(emergencyFund(h).target).toBe(15000)
      expect(plan(h).flexiblePlanned).toBe(1500)
      const mins = e.debts.filter((x) => x.owner === 'mine').reduce((t, x) => t + (x.minimum_payment ?? 0), 0)
      expect(e.categories.find((c) => c.system_key === 'debt_minimums')?.monthly_limit).toBe(mins)
      const s = monthSpending(h, today)
      expect(s.leftThisWeek).toBeGreaterThan(0)
      expect(s.categories.every((c) => c.spent <= c.limit)).toBe(true)
      const byMonth = new Map<string, number>()
      for (const t of e.recentTransactions) byMonth.set(t.spent_on.slice(0, 7), (byMonth.get(t.spent_on.slice(0, 7)) ?? 0) + t.amount)
      expect([...byMonth.values()].every((v) => v <= 1500)).toBe(true)
    }
  })

  it('only has spending up to today, all within this month', () => {
    expect(d.transactions.every((t) => t.spent_on >= '2026-11-01' && t.spent_on <= TODAY)).toBe(true)
    expect(monthSpending(toHousehold(d), TODAY).leftThisMonth).toBeLessThan(700)
  })

  it('works on the 1st of a month too', () => {
    const first = buildTestHousehold('2026-12-01')
    expect(first.transactions.every((t) => t.spent_on === '2026-12-01')).toBe(true)
  })
})

describe('demo Monelle', () => {
  it('answers from the example numbers', () => {
    const left = monthSpending(toHousehold(d), TODAY).leftThisMonth
    expect(ask('How much can I spend this week?').text).toContain(`**$${left}**`)
    expect(ask('Why is joint savings not in my net worth?').text).toContain('**$7,200**')
    expect(ask('How is my safety cushion doing?').text).toContain('of $6,150')
  })

  it('makes a card for spending instead of logging it', () => {
    const r = ask('I just spent $23 on gas')
    expect(r.text).toContain('**$23**')
    expect(r.proposal).toMatchObject({ kind: 'add_spending', amount: 23, categoryName: 'Transport', status: 'pending' })
    expect(ask('I spent $20 on lunch').proposal).toMatchObject({ categoryName: 'Dining out' })
  })

  it('makes a card for a budget change', () => {
    expect(ask('Set my groceries budget to $500').proposal).toMatchObject({ kind: 'set_budget', from: 450, to: 500 })
  })

  it('checks whether she can afford something', () => {
    expect(ask('Can I afford dinner out tonight?').text).toMatch(/assumed about \$45/)
    expect(ask('Can I afford $500 on clothing?').text).toContain('dip into savings')
    // One full stop after the verdict, whether or not its title already has one.
    expect(ask('Can I afford $10 on lunch?').text).toMatch(/^\*\*Yes, you can\.\*\* It/)
    expect(ask('Can I afford $500 on clothing?').text).toMatch(/^\*\*This would dip into savings\.\*\* /)
    // Every suggested prompt gets a real answer in the example.
    expect(ask('Can I afford $60 on clothes?').text).toContain('Clothing')
    expect(ask('What bills are due soon?').text).not.toContain('Create an account')
  })

  it('is kind when support is late', () => {
    expect(ask('My support payment hasn’t arrived this month. What should I do?').text).toMatch(/^I’m sorry, that’s stressful/)
  })

  it('makes cards for support, goals, shared costs and agreed bills, saving nothing', () => {
    const before = JSON.stringify(d)
    expect(ask('The child support came today').proposal).toMatchObject({ kind: 'record_support', amount: 600, supportStatus: 'late' })
    expect(ask('Only $350 of the support arrived').proposal).toMatchObject({ kind: 'record_support', amount: 350, supportStatus: 'partial' })
    expect(ask('The support didn’t come this month').proposal).toMatchObject({ kind: 'record_support', amount: 0, supportStatus: 'missed' })
    expect(ask('I put $30 aside for summer camp').proposal).toMatchObject({ kind: 'add_to_goal', amount: 30, goalTitle: 'Summer camp' })
    expect(ask('I paid $60 for swim lessons, we split it').proposal).toMatchObject({ kind: 'add_child_cost', costKind: 'cost', what: 'Swim lessons', paidBy: 'me', amount: 60 })
    expect(ask('My former partner paid me back $40').proposal).toMatchObject({ kind: 'add_child_cost', costKind: 'payment', paidBy: 'former_partner', amount: 40 })
    expect(ask('My former partner paid the phone bill').proposal).toMatchObject({ kind: 'arrangement_paid', title: 'Phone plan' })
    expect(JSON.stringify(d)).toBe(before)
  })

  it('answers questions without making a card', () => {
    for (const q of ['Did he pay the phone bill?', 'Has my support arrived?', 'My support hasn’t arrived yet', 'Does my former partner owe me anything for the kids?', 'How much do I owe on the car loan?']) expect(ask(q).proposal, q).toBeUndefined()
    expect(ask('Does my former partner owe me anything for the kids?').text).toMatch(/owes you \*\*\$/)
    expect(ask('Which months was the support late or short?').text).toMatch(/: short, \$350 of \$600 arrived/)
    expect(ask('How much do I owe on the car loan?').text).toContain('**$2,000**')
    expect(ask('Which debt should I pay off first?').text).toMatch(/credit card/)
    expect(ask('Will I have enough money next month?').text).toMatch(/Plan ahead/)
  })

  it('never says he, she or ex about her former partner', () => {
    for (const q of ['Did he pay the phone bill?', 'Does my ex owe me for the kids?', 'He paid me back $40', 'Which months was the support late?'])
      expect(ask(q).text, q).not.toMatch(/\b(he|him|his|she|her|hers|ex)\b/i)
  })

  it('answers what if, and makes cards for a balance, a bill and a goal', () => {
    const before = JSON.stringify(d)
    expect(ask('What if my rent goes up $150?').text).toMatch(/\*\*\$550\*\* a month/)
    expect(ask('What if the support stops?').text).toMatch(/spending money|short each month/)
    expect(ask('My credit card is down to $1,200').proposal).toMatchObject({ kind: 'update_balance', name: 'Credit card', to: 1200 })
    expect(ask('I have a new childcare bill, $120 on the 12th').proposal).toMatchObject({ kind: 'add_bill', name: 'Childcare', amount: 120, dueDay: 12 })
    expect(ask('I want to save $500 for a laptop').proposal).toMatchObject({ kind: 'add_goal', title: 'Laptop', target: 500 })
    expect(JSON.stringify(d)).toBe(before)
  })

  it('gives options, not just the record, when support is behind', () => {
    const t = ask('My support payments are behind. What are my options?').text
    expect(t).toMatch(/unpaid so far/)
    expect(t).toMatch(/child support agency/)
    expect(t).toMatch(/legal aid/)
    expect(t).toMatch(/Payment history \(PDF\)/)
    expect(t).not.toMatch(/\b(he|him|his|she|her|ex)\b|!/i)
  })

  it('answers every question the app’s own buttons ask', () => {
    const qs = {
      low: ask('My spending money for November ran low. Can you help me see why?').text,
      word: ask('Can you explain a money word for me in plain language?').text,
      arrears: ask('What does arrears mean?').text,
      change: ask('I’m thinking through a change: rent goes up to $1,050. My spending money would go from $700 to $550 a month. Can you help me think it through?').text,
      agreed: ask('My former partner agreed to pay Joint credit card minimum, but no payment shows this month. What should I do?').text,
    }
    expect(qs.low).toMatch(/Your spending money for November is \*\*\$700\*\*/)
    expect(ask('My spending money ran low last month. Can you help me see why?').text).toMatch(/Your spending money for October was \*\*\$700\*\*, and \$[\d,.]+ counted against it/)
    expect(qs.low).toMatch(/Where it went:/)
    expect(qs.word).toMatch(/Which word\?/)
    expect(qs.arrears).toMatch(/^\*\*Arrears\*\*/i)
    expect(ask('What does compound interest mean?').text).toMatch(/^\*\*Compound interest\*\*/)
    expect(qs.change).toMatch(/go down by \*\*\$150\*\* a month/)
    expect(qs.agreed).toMatch(/written reminder/)
    for (const t of Object.values(qs)) expect(t).not.toMatch(/\b(he|him|his|she|her|ex)\b|!/i)
  })

  it('says what it can do otherwise', () => {
    expect(ask('Tell me a joke').text).toContain('Create an account')
  })
})
