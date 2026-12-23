/** What Monelle doesn't know: support days, debt payments, bills that aren't monthly, old balances, and no income. */
import { describe, expect, it } from 'vitest'
import { verdictText } from './afford-text'
import { agoWords, checkBalancesOps, checkedWords, oldBalances } from './balances'
import { checkDaysOps, daysToCheck } from './days'
import { debtPaymentOps } from './debts'
import {
  affordCheck,
  arrangementChecks,
  billDueIn,
  billOn,
  debtsWithoutPayment,
  lookAhead,
  matchSupportDeposits,
  monthlyFromBill,
  nextBillDate,
  plan,
  supportStatusFor,
  supportSummary,
  upcoming,
  type Category,
} from './finance'
import { buildDemoHousehold } from './fixtures/demo'
import { toArrangementPayments, toArrangements, toHousehold, type HouseholdData } from './household-data'
import { applyOps } from './household'
import { cardOps, cardView } from './mona/cards'
import { aboutHer } from './mona/prompt'
import { runTool } from './mona/tools'
import { Answers, buildStartingPlan, onboardingRows, previewPlan, type AnswersInput } from './onboarding'
import { pathFor } from './path'
import { pickReminder } from './reminders'
import { supportHistoryReport, lawyerSummary } from './reports'
import { moodDetail, moodLine, weekView } from './week'
import { formatMoney } from './format'

const NONE = { bills: false, support: false, arrangements: false, review: false, checkin: false }
const run = (name: string, input: unknown, d: HouseholdData, today: string) => runTool(name, input, d, today, () => 'p')
const sarah = (today: string, edit: (d: HouseholdData) => void = () => {}) => {
  const d = buildDemoHousehold(today)
  edit(d)
  return d
}
const guessSupport = (d: HouseholdData) => {
  d.income = d.income.map((i) => (i.is_support ? { ...i, day_checked: false } : i))
}

describe('a support day she hasn’t confirmed', () => {
  const src = { id: 's', name: 'Support', amount: 600, payDay: 28, since: '2026-09-01', dayChecked: false }

  it('never makes a payment late', () => {
    expect(supportStatusFor(600, 600, '2026-11-20', '2026-11-05')).toBe('late')
    expect(supportStatusFor(600, 600, '2026-11-20', '2026-11-05', false)).toBe('received')
    expect(supportStatusFor(600, 200, '2026-11-20', '2026-11-05', false)).toBe('partial')
  })
  it('waits for the month to end before calling it unrecorded', () => {
    const s = supportSummary(src, [], '2026-11-30')
    expect(s.entries.map((e) => e.status)).toEqual(['unmarked', 'unmarked', 'due'])
    expect(s.entries.every((e) => !e.dayChecked)).toBe(true)
  })
  it('matches a deposit on any day of the month, as received', () => {
    const [m] = matchSupportDeposits([src], [], [{ id: 'd', amount: 600, postedOn: '2026-11-03' }], '2026-11-10')
    expect(m).toMatchObject({ month: '2026-11-01', status: 'received' })
  })
  it('sends no reminder', () => {
    for (let day = 1; day <= 30; day++) {
      const t = `2026-11-${String(day).padStart(2, '0')}`
      const d = sarah(t, (x) => {
        guessSupport(x)
        x.receipts = []
      })
      expect(pickReminder(d, t, { ...NONE, support: true })).toBeNull()
    }
  })
  it('is never printed as fact', () => {
    const text = JSON.stringify(supportHistoryReport(sarah('2026-11-18', guessSupport), '2026-11-18'))
    expect(text).not.toContain('due on the')
    expect(text).toContain('not confirmed')
    expect(JSON.stringify(supportHistoryReport(sarah('2026-11-18'), '2026-11-18'))).toContain('due on the 5th')
  })
  it('is marked as a guess for Ask Monelle', () => {
    const r = run('get_support_history', {}, sarah('2026-11-18', guessSupport), '2026-11-18').result as Record<string, unknown>[]
    expect(r[0]).toMatchObject({ day_not_checked: true })
    expect(r[0]).not.toHaveProperty('usual_day')
  })
})

describe('a guessed day on a bill the former partner pays', () => {
  it('sends no reminder and shows no date', () => {
    for (const t of ['2026-11-05', '2026-11-08', '2026-11-16', '2026-11-19']) {
      const d = sarah(t, (x) => {
        x.transactions = []
        x.arrangementPayments = []
        const ins = x.categories.find((c) => c.name === 'Insurance')!
        x.arrangements = [{ ...x.arrangements[0]!, payer: 'former_partner', category_id: ins.id, debt_id: null, start_date: '2026-09-01' }]
      })
      const guessed = { ...d, categories: d.categories.map((c) => ({ ...c, day_checked: false })) }
      expect(pickReminder(guessed, t, { ...NONE, arrangements: true })).toBeNull()
      expect(arrangementChecks(toHousehold(guessed), toArrangements(guessed), toArrangementPayments(guessed), t)[0]).toMatchObject({ dueDate: null, dayChecked: false })
      if (t === '2026-11-16') expect(pickReminder(d, t, { ...NONE, arrangements: true })).toBe('arrangement_check')
    }
  })
})

describe('no income, beyond Home', () => {
  const t = '2026-11-12'
  const broke = sarah(t, (d) => {
    d.income = []
  })
  const ask = (amount: number, name = 'Groceries', d = broke) => {
    const c = d.categories.find((x) => x.name === name)!
    return verdictText(affordCheck(toHousehold(d), t, amount, c.id), name, c.monthly_limit, c.bucket === 'variable')
  }
  it('Can I afford it? talks about her own money, never a minus amount', () => {
    for (const name of ['Groceries', 'Dining out']) {
      const v = ask(20, name)
      expect(v.title).toBe('Only if you need it')
      expect(v.body).toContain('No money is coming in right now')
      expect(v.body).not.toMatch(/−|-\$|savings|fits this month/)
    }
    expect(ask(1_000_000)).toMatchObject({ tone: 'over', title: 'You don’t have enough for this' })
    expect(ask(20, 'Groceries', { ...broke, accounts: [] }).body).toContain('add your accounts')
    expect(ask(0)).toMatchObject({ tone: 'empty', title: 'Enter an amount' })
  })
  it('the check-in says what she spent and how long her money lasts', () => {
    const v = weekView(broke, '2026-11-15')!
    expect(moodLine(v, formatMoney)).toMatch(/^This week you spent/)
    expect(moodDetail(v, 'November', formatMoney)).toMatch(/That covers .* of costs/)
  })
  it('Ask Monelle gets no shortfall, and the first step isn’t scary', () => {
    const o = JSON.stringify(run('get_money_overview', {}, broke, t).result)
    expect(o).toContain('no_income')
    expect(o).not.toMatch(/shortfall|short each month|":-/)
    const { journey, words } = pathFor(broke, t)
    expect(words(journey.steady[0]!).detail).not.toContain('short')
  })
})

const base: AnswersInput = {
  firstName: 'Ana', situation: 'separated', involvement: 'new', sharesChildCosts: false, hasChildren: false, childSharePct: 50,
  pay: 2000, support: null, rent: 900, utilities: 0, insurance: 1200, phone: 0, groceries: 300, transport: 0, accounts: [], emergencyMonthly: 0, goal: null,
  debts: [{ name: 'Card', balance: 4000, rate: null, minimum: 0, minimumChecked: false, owner: 'mine' }],
}
const parse = (x: Partial<AnswersInput> = {}) => Answers.parse({ ...base, ...x })

describe('a debt with no monthly payment filled in', () => {
  it('is flagged in setup and saved as not checked', () => {
    expect(previewPlan(parse()).debtsToCheck).toEqual(['Card'])
    expect(onboardingRows(parse()).p_debts[0]).toMatchObject({ minimum_payment: 0, payment_checked: false })
  })
  it('0 is an answer, and other people’s debts don’t count', () => {
    const debt = base.debts[0]!
    expect(previewPlan(parse({ debts: [{ ...debt, minimumChecked: true }] })).debtsToCheck).toEqual([])
    expect(debtsWithoutPayment([{ owner: 'joint', balance: 10, paymentChecked: false }, { owner: 'mine', balance: 0, paymentChecked: false }])).toEqual([])
  })
  it('an empty box stays unknown; a number or 0 is saved', () => {
    expect(debtPaymentOps([{ id: 'a' }, { id: 'b' }, { id: 'c' }], { a: '', b: 0, c: 120 })).toEqual([
      { kind: 'update', list: 'debts', id: 'b', patch: { minimum_payment: 0, payment_checked: true } },
      { kind: 'update', list: 'debts', id: 'c', patch: { minimum_payment: 120, payment_checked: true } },
    ])
  })
  it('Ask Monelle knows, and the PDF doesn’t say $0', () => {
    const d = sarah('2026-11-18', (x) => {
      x.debts = x.debts.map((y) => (y.owner === 'mine' ? { ...y, minimum_payment: 0, payment_checked: false } : y))
    })
    expect(aboutHer(d).join(' ')).toContain('tap Add what I pay')
    expect(JSON.stringify(run('list_accounts_and_debts', {}, d, '2026-11-18').result)).toContain('payment_not_checked')
    expect(JSON.stringify(lawyerSummary(d, '2026-11-18'))).toContain('Not given')
  })
})

describe('bills that don’t come every month', () => {
  const car: Category = { id: 'car', name: 'Car insurance', bucket: 'fixed', monthlyLimit: 100, dueDay: 14, everyMonths: 12, billAmount: 1200, nextDueOn: '2027-01-14', owner: 'mine' }
  const water: Category = { ...car, id: 'water', name: 'Water', everyMonths: 3, billAmount: 90, monthlyLimit: 30, nextDueOn: '2026-08-31' }

  it('works out the monthly amount', () => {
    expect(monthlyFromBill(1200, 12)).toBe(100)
    expect(monthlyFromBill(100, 3)).toBe(33.33)
  })
  it('finds each due date, before and after the one she gave, at the end of short months too', () => {
    expect(nextBillDate(car, '2026-12-12')).toBe('2027-01-14')
    expect(nextBillDate(car, '2027-01-15')).toBe('2028-01-14')
    expect(billDueIn(car, '2026-12-12')).toBeNull()
    expect(billDueIn(car, '2026-01-01')).toBe('2026-01-14')
    expect(nextBillDate(water, '2026-09-01')).toBe('2026-11-30')
    expect(nextBillDate(water, '2026-12-01')).toBe('2027-02-28')
    expect(nextBillDate({ ...car, nextDueOn: null }, '2026-12-12')).toBeNull()
  })
  it('Plan ahead shows the whole bill once, or the monthly share while the date isn’t known', () => {
    const h = { income: [], goals: [], transactions: [], categories: [car] }
    const bills = (c: Category) => lookAhead({ ...h, categories: [c] }, '2026-12-12', 5000).weeks.flatMap((w) => w.events).filter((e) => e.kind === 'bill')
    expect(bills(car)).toEqual([{ date: '2027-01-14', kind: 'bill', name: 'Car insurance', amount: -1200 }])
    expect(bills({ ...car, nextDueOn: null }).map((e) => e.amount)).toEqual([-100, -100, -100])
    expect(billOn(car, '2027-02-14')).toBe(0)
    expect(plan(h).fixed).toBe(100)
  })
  it('is due soon only when it is', () => {
    expect(upcoming({ income: [], categories: [car] }, '2026-12-12', 30)).toEqual([])
    expect(upcoming({ income: [], categories: [car] }, '2026-12-20', 30)[0]).toMatchObject({ amount: 1200, date: '2027-01-14', everyMonths: 12 })
  })
  it('an agreement about it isn’t flagged in a month with no bill', () => {
    const a = { id: 'x', title: 'Car', payer: 'former_partner' as const, herSharePct: 0, categoryId: 'car', debtId: null, startDate: '2026-01-01' }
    const check = (today: string, c = car) => arrangementChecks({ categories: [c], debts: [], transactions: [] }, [a], [], today)[0]!
    expect(check('2026-12-12')).toMatchObject({ state: 'due', dueDate: '2027-01-14', amount: 1200 })
    expect(check('2027-01-20')).toMatchObject({ state: 'missing' })
    expect(check('2026-12-12', { ...car, nextDueOn: null }).state).toBe('none')
  })
  it('setup saves the whole bill and its date, or asks for the date later', () => {
    const rows = (x: Partial<AnswersInput>) => onboardingRows(parse({ billEvery: { insurance: 12 }, ...x })).p_categories.find((c) => c.name === 'Insurance')
    expect(rows({ billNext: { insurance: '2027-03-31' } })).toMatchObject({ monthly_limit: 100, bill_amount: 1200, every_months: 12, next_due_on: '2027-03-31', due_day: 28, day_checked: true })
    expect(rows({})).toMatchObject({ monthly_limit: 100, next_due_on: null, day_checked: false })
    expect(plan(buildStartingPlan(parse({ billEvery: { insurance: 12 } })).household).fixed).toBe(1000)
  })
  it('its date can be filled in from Check the days', () => {
    const d = sarah('2026-12-12', (x) => {
      x.categories = x.categories.map((c) => (c.name === 'Insurance' ? { ...c, every_months: 12, bill_amount: 1440, day_checked: false } : c))
    })
    const [item] = daysToCheck(d)
    expect(item).toMatchObject({ name: 'Insurance', needsDate: true })
    const after = applyOps(d, checkDaysOps([item!], { [item!.key]: '2027-02-10' }), 'demo')
    expect(after.categories.find((c) => c.name === 'Insurance')).toMatchObject({ next_due_on: '2027-02-10', due_day: 10, day_checked: true })
  })
  it('Ask Monelle can add one, and the card saves what it shows', () => {
    const d = sarah('2026-12-12')
    const { proposal } = run('add_bill', { name: 'Car tax', amount: 240, every_months: 12, next_due_on: '2027-04-02' }, d, '2026-12-12')
    expect(JSON.stringify(cardView(proposal!))).toMatch(/\$240 a year.*\$20.*Apr 2, 2027/)
    const ops = cardOps(d, proposal!, '2026-12-12')
    if (typeof ops === 'string') throw new Error(ops)
    const after = applyOps(d, ops.ops, 'demo')
    expect(after.categories.find((c) => c.name === 'Car tax')).toMatchObject({ monthly_limit: 20, bill_amount: 240, every_months: 12, next_due_on: '2027-04-02' })
    expect(JSON.stringify(run('list_bills', {}, after, '2026-12-12').result)).toContain('"comes":"a year"')
    const id = after.categories.find((c) => c.name === 'Car tax')!.id
    expect(() => run('set_budget', { category_id: id, new_limit: 5 }, after, '2026-12-12')).toThrow(/My month/)
  })
})

describe('old balances', () => {
  const t = '2026-12-12'
  const aged = (on: string) =>
    sarah(t, (d) => {
      d.accounts = d.accounts.map((a) => ({ ...a, updated_at: `${on}T10:00:00Z` }))
      d.debts = d.debts.map((x) => ({ ...x, updated_at: `${on}T10:00:00Z` }))
    })
  it('says how long ago, once it matters', () => {
    expect(checkedWords('2026-12-05T00:00:00Z', t)).toBeNull()
    expect(checkedWords('2026-09-05T00:00:00Z', t)).toBe('Checked 3 months ago')
    expect([1, 5, 20, 59, 61, 800].map(agoWords)).toEqual(['yesterday', '5 days ago', '2 weeks ago', '8 weeks ago', '2 months ago', '2 years ago'])
  })
  it('asks about everyday money after 5 weeks, and slow things after 6 months', () => {
    expect(oldBalances(aged('2026-12-01'), t)).toEqual([])
    const types = oldBalances(aged('2026-10-01'), t).map((x) => x.type)
    expect(types).toContain('checking')
    expect(types).not.toContain('retirement')
    expect(oldBalances(aged('2026-10-01'), t, 'checking').every((x) => x.type === 'checking')).toBe(true)
    expect(aboutHer(aged('2026-10-01'), t).join(' ')).toContain('when it was last checked')
  })
  it('leaving an amount as it was still counts as checked; an empty box doesn’t', () => {
    const items = oldBalances(aged('2026-10-01'), t).slice(0, 2)
    const ops = checkBalancesOps(items, { [items[0]!.key]: items[0]!.balance, [items[1]!.key]: '' }, '2026-12-12T09:00:00Z')
    expect(ops).toHaveLength(1)
    expect(ops[0]).toMatchObject({ id: items[0]!.id, patch: { balance: items[0]!.balance, updated_at: '2026-12-12T09:00:00Z' } })
  })
})
