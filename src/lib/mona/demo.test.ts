import { describe, expect, it } from 'vitest'
import { emergencyFund, monthSpending, plan, position } from '../finance'
import { buildDemoHousehold } from '../fixtures/demo'
import { toHousehold } from '../household-data'
import { demoReply } from './demo'

const TODAY = '2026-11-18'
const d = buildDemoHousehold(TODAY)
let n = 0
const ask = (q: string) => demoReply(q, d, TODAY, () => `p${++n}`)

describe('demo household', () => {
  it('matches the Sarah acceptance numbers', () => {
    const h = toHousehold(d)
    expect(plan(h)).toMatchObject({ income: 3000, fixed: 1400, variable: 650, essentials: 2050, savings: 250, flexibleAllowance: 700 })
    expect(position(h)).toMatchObject({ assets: 10700, debts: 3500, net: 7200, jointAssets: 4000, jointDebts: 1200 })
    expect(emergencyFund(h).target).toBe(6150)
  })

  it('only has spending up to today, all within this month', () => {
    expect(d.transactions.every((t) => t.spent_on >= '2026-11-01' && t.spent_on <= TODAY)).toBe(true)
    expect(monthSpending(toHousehold(d), TODAY).leftThisMonth).toBeLessThan(700)
  })

  it('works on the 1st of a month too', () => {
    const first = buildDemoHousehold('2026-12-01')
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

  it('says what it can do otherwise', () => {
    expect(ask('Tell me a joke').text).toContain('Create an account')
  })
})
