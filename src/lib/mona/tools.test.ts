import { describe, expect, it } from 'vitest'
import { affordCheck, childCostLedger, lookAhead, position, spendableBalance, supportSummary } from '../finance'
import { toChildCosts, toHousehold, toSupportRecords, toSupportSources } from '../household-data'
import type { HouseholdData, Row } from '../household-data'
import { TOOLS, ToolInputError, outcomeNote, runTool, type Proposal } from './tools'

const U = 'u1'
const TODAY = '2026-11-18'
const cat = (id: string, name: string, bucket: Row<'budget_categories'>['bucket'], limit: number, extra: Partial<Row<'budget_categories'>> = {}): Row<'budget_categories'> => ({
  id,
  user_id: U,
  name,
  bucket,
  monthly_limit: limit,
  due_day: bucket === 'fixed' ? 1 : null, day_checked: true, every_months: 1, bill_amount: null, next_due_on: null,
  owner: 'mine',
  split_pct: null,
  sort_order: 0,
  archived: false,
  system_key: null,
  created_at: '',
  ...extra,
})

function household(): HouseholdData {
  return {
    month: '2026-11-01',
    profile: { user_id: U, first_name: 'Ana', situation: null, involvement: null, shares_child_costs: false, has_children: null, has_former_partner: null, child_cost_share_pct: 50, auto_include_known_vendors: false, discreet_mode: false, notify_bills: true, notify_support: true, notify_arrangements: true, notify_review: true, created_at: '', onboarded_at: '', no_debts: false, steady_seen_at: null, checkin_week: null, notify_checkin: false },
    income: [
      { id: 'pay', user_id: U, name: 'Pay', amount: 2400, frequency: 'monthly', pay_day: 1, owner: 'mine', is_support: false, support_since: null, pay_amount: null, next_pay_on: null, day_checked: true, created_at: '' },
      { id: 'sup', user_id: U, name: 'Child support', amount: 600, frequency: 'monthly', pay_day: 5, owner: 'former_partner', is_support: true, support_since: null, pay_amount: null, next_pay_on: null, day_checked: true, created_at: '' },
    ],
    categories: [
      cat('rent', 'Rent', 'fixed', 1400),
      cat('min', 'Minimum debt payments', 'fixed', 0, { system_key: 'debt_minimums', due_day: 22 }),
      cat('groc', 'Groceries', 'variable', 450),
      cat('trans', 'Transport', 'variable', 200),
      cat('dine', 'Dining out', 'flexible', 180),
    ],
    accounts: [
      { id: 'a1', user_id: U, name: 'Savings', institution: null, account_type: 'savings', balance: 4500, owner: 'mine', updated_at: '' },
      { id: 'a2', user_id: U, name: 'Joint', institution: null, account_type: 'savings', balance: 4000, owner: 'joint', updated_at: '' },
    ],
    debts: [],
    transactions: [{ id: 't1', user_id: U, category_id: 'dine', amount: 80, spent_on: '2026-11-17', note: 'Pizza', payment_method: null, source: 'manual', created_at: '' }],
    goals: [{ id: 'ef', user_id: U, title: 'Emergency fund', is_emergency_fund: true, target_amount: null, current_amount: 0, monthly_contribution: 250, kind: 'feeling_safe', cadence: 'month', sunday_leftovers: false, created_at: '' }],
    childCosts: [],
    receipts: [],
    arrangements: [],
    arrangementPayments: [],
    bigSums: [],
    contributions: [],
    recentTransactions: [
      { id: 'r1', user_id: U, category_id: 'dine', amount: 150, spent_on: '2026-10-20', note: 'Birthday dinner', payment_method: null, source: 'manual', created_at: '' },
      { id: 'r2', user_id: U, category_id: 'dine', amount: 60, spent_on: '2026-10-03', note: null, payment_method: null, source: 'manual', created_at: '' },
    ],
    checklistDone: [],
    bankItems: [],
    bankRules: [],
    reviewCount: 0,
  }
}

let n = 0
const run = (name: string, input: unknown = {}) => runTool(name, input, household(), TODAY, () => `p${++n}`)

describe('Ask Monelle tools', () => {
  it('defines the read, document and write tools, in a fixed order', () => {
    expect(TOOLS.map((t) => t.name)).toEqual(['get_money_overview', 'list_budgets', 'list_recent_spending', 'get_month_spending', 'list_bills', 'list_arrangements', 'check_afford', 'list_accounts_and_debts', 'get_support_history', 'get_child_costs', 'get_plan_ahead', 'what_if', 'list_goals', 'list_bank_inbox', 'get_big_sum_plan', 'list_documents', 'ask_document', 'record_support_payment', 'add_to_goal', 'add_child_cost', 'mark_arrangement_paid', 'include_bank_payment', 'skip_bank_payment', 'update_balance', 'add_bill', 'add_goal', 'add_spending', 'set_budget'])
  })

  it('reads the overview through finance.ts, keeping joint items out of her net position', () => {
    const r = run('get_money_overview').result as Record<string, unknown>
    expect(r).toMatchObject({
      income: 3000,
      essentials: 2050,
      savings_per_month: 250,
      flexible_allowance: 700,
      left_to_spend_this_month: 620,
      weekly_flexible_budget: 161.54,
      net_position_hers: 4500,
      joint_assets_not_counted: 4000,
    })
    expect(r.your_path).toMatchObject({ stage: 'Part 1, Cover the basics', steps_done: '2 of 5' })
    expect((r.your_path as { next_step: { title: string } }).next_step.title).toBe('A bank account in your own name')
    expect(r.support_payments).toEqual([{ name: 'Child support', amount: 600, usual_day: 5, status: 'late', unpaid_to_date: 0 }])
  })

  it('lists goals with milestones, ready-by dates and the streak', () => {
    const d = household()
    d.goals.push({ id: 'camp', user_id: U, title: 'Summer camp', is_emergency_fund: false, target_amount: 1200, current_amount: 300, monthly_contribution: 100, kind: 'kids', cadence: 'month', sunday_leftovers: false, created_at: '' })
    d.contributions = ['2026-11-16', '2026-11-12', '2026-11-03'].map((date, i) => ({ id: `c${i}`, user_id: U, goal_id: 'camp', amount: 25, contributed_on: date, source: 'plan', created_at: '' }))
    const r = runTool('list_goals', {}, d, TODAY, () => 'p').result as { weeks_in_a_row_adding_to_goals: number; goals: Record<string, unknown>[] }
    expect(r.weeks_in_a_row_adding_to_goals).toBe(3)
    expect(r.goals[0]).toMatchObject({ title: 'Emergency fund', safety_cushion: true, months_of_bills_covered: 2, target: 6150, saved: 4500 })
    expect(r.goals[1]).toMatchObject({
      title: 'Summer camp',
      for: 'For my kids',
      saved: 300,
      target: 1200,
      plan: { per_month: 100 },
      ready_by: '2027-08-19',
      next_milestone: { name: 'Halfway', amount: 600, expected_by: '2027-02-18' },
      weeks_in_a_row: 3,
    })
    expect((r.goals[1]!.milestones as { reached: boolean }[]).map((m) => m.reached)).toEqual([true, true, false, false])
  })

  it('lists budgets and recent spending', () => {
    const b = run('list_budgets').result as { id: string; spent: number; left: number }[]
    expect(b.find((x) => x.id === 'dine')).toMatchObject({ spent: 80, left: 100 })
    expect(run('list_recent_spending', { limit: 5 }).result).toEqual([{ date: '2026-11-17', amount: 80, category: 'Dining out', note: 'Pizza', from_bank: false }])
  })

  it('reads a past month of spending, with what went over', () => {
    const r = run('get_month_spending', { month: '2026-10' }).result as Record<string, unknown>
    expect(r).toMatchObject({ month: '2026-10', finished: true, total_recorded: 210, payments_recorded: 2, counted_against_spending_money: 210 })
    expect(r.went_over).toEqual([{ name: 'Dining out', kind: 'flexible', over_by: 30, note: undefined }])
    expect((r.biggest_payments as { amount: number }[]).map((p) => p.amount)).toEqual([150, 60])
    // This month uses this month's spending only.
    expect(run('get_month_spending', { month: '2026-11' }).result).toMatchObject({ finished: false, total_recorded: 80 })
    expect(run('get_month_spending', { month: '2026-08' }).result).toMatchObject({ payments_recorded: 0, note: 'Nothing was recorded that month.' })
    expect(() => run('get_month_spending', { month: '2026-07' })).toThrow(ToolInputError)
    expect(() => run('get_month_spending', { month: '2026-12' })).toThrow(ToolInputError)
    expect(() => run('get_month_spending', { month: 'November' })).toThrow(ToolInputError)
  })

  it('add_spending only proposes, with the budget impact', () => {
    const { proposal, result } = run('add_spending', { amount: 45, category_id: 'dine', note: 'Lunch' })
    expect(result).toMatchObject({ status: 'awaiting_her_confirmation' })
    expect(proposal).toMatchObject({
      kind: 'add_spending',
      status: 'pending',
      amount: 45,
      categoryName: 'Dining out',
      date: TODAY,
      note: 'Lunch',
      impact: { categoryLeft: { before: 100, after: 55 }, monthLeft: { before: 620, after: 575 } },
    })
  })

  it('keeps dates inside this month and not in the future', () => {
    expect(run('add_spending', { amount: 5, category_id: 'dine', date: '2026-11-03' }).proposal).toMatchObject({ date: '2026-11-03' })
    expect(run('add_spending', { amount: 5, category_id: 'dine', date: '2026-10-30' }).proposal).toMatchObject({ date: TODAY })
    expect(run('add_spending', { amount: 5, category_id: 'dine', date: '2026-11-25' }).proposal).toMatchObject({ date: TODAY })
  })

  it('set_budget proposes the change and shows the effect on flexible money', () => {
    expect(run('set_budget', { category_id: 'groc', new_limit: 500 }).proposal).toMatchObject({
      kind: 'set_budget',
      from: 450,
      to: 500,
      impact: { allowance: { before: 700, after: 650 } },
    })
  })

  it('rejects bad input so the model can correct itself', () => {
    expect(() => run('add_spending', { amount: -5, category_id: 'dine' })).toThrow(ToolInputError)
    expect(() => run('add_spending', { amount: 5, category_id: 'rent' })).toThrow(/fixed bill/)
    expect(() => run('add_spending', { amount: 5, category_id: 'nope' })).toThrow(ToolInputError)
    expect(() => run('set_budget', { category_id: 'min', new_limit: 10 })).toThrow(/set automatically/)
    expect(() => run('list_recent_spending', { limit: 500 })).toThrow(ToolInputError)
    expect(() => run('delete_everything')).toThrow(ToolInputError)
  })

  it('tells Monelle what she decided', () => {
    const p = run('add_spending', { amount: 20.5, category_id: 'dine' }).proposal as Proposal
    expect(outcomeNote({ ...p, status: 'confirmed' })).toBe(`(She tapped Confirm: $20.50 added to Dining out on ${TODAY}.)`)
    expect(outcomeNote({ ...p, status: 'cancelled' })).toBe(`(She tapped Cancel on the card for $20.50 added to Dining out on ${TODAY}; nothing changed.)`)
    expect(outcomeNote(p)).toBeNull()
  })
})

describe('list_arrangements', () => {
  const arr = (id: string, title: string, payer: 'me' | 'former_partner' | 'split', extra: Partial<HouseholdData['arrangements'][number]> = {}): HouseholdData['arrangements'][number] => ({
    id, user_id: U, title, payer, her_share_pct: payer === 'split' ? 40 : payer === 'me' ? 100 : 0, category_id: null, debt_id: null, start_date: '2026-09-01', notes: null, created_at: '', ...extra,
  })
  function withArrangements(): HouseholdData {
    const d = household()
    d.categories = [...d.categories, cat('elec', 'Electric', 'fixed', 120, { due_day: 25 })]
    d.arrangements = [
      arr('x1', 'Rent', 'former_partner', { category_id: 'rent', notes: 'Agreed until the house is sold.' }),
      arr('x2', 'Electric', 'former_partner', { category_id: 'elec' }),
      arr('x3', 'School trips', 'split'),
      arr('x4', 'Car insurance', 'me', { start_date: '2027-01-01' }),
    ]
    return d
  }

  it('says who pays what, and whether a payment shows this month', () => {
    const r = runTool('list_arrangements', {}, withArrangements(), TODAY, () => 'p').result as Record<string, unknown>[]
    expect(r).toEqual([
      expect.objectContaining({ what: 'Rent', who_pays: 'Her former partner pays', linked_to: 'Rent', amount: 1400, how_often: 'a month', her_part: 0, note: 'Agreed until the house is sold.', this_month: 'No payment shows' }),
      expect.objectContaining({ what: 'Electric', who_pays: 'Her former partner pays', linked_to: 'Electric', due_date: '2026-11-25', this_month: 'Not due yet' }),
      expect.objectContaining({ what: 'School trips', who_pays: 'Split: her share is 40%', linked_to: null, this_month: null }),
      expect.objectContaining({ what: 'Car insurance', who_pays: 'She pays', this_month: 'Starts later' }),
    ])
  })

  it('shows a payment once she taps It’s paid', () => {
    const d = withArrangements()
    d.arrangementPayments = [{ id: 'ap1', user_id: U, arrangement_id: 'x1', month: '2026-11-01', paid_on: null, created_at: '' }]
    const r = runTool('list_arrangements', {}, d, TODAY, () => 'p').result as { what: string; this_month: string | null }[]
    expect(r.find((x) => x.what === 'Rent')?.this_month).toBe('Payment shows')
  })

  it('only reads: nothing is proposed or changed', () => {
    const d = withArrangements()
    const before = JSON.stringify(d)
    const out = runTool('list_arrangements', {}, d, TODAY, () => 'p')
    expect(out.proposal).toBeUndefined()
    expect(JSON.stringify(d)).toBe(before)
  })
})

describe('the read tools give the same numbers as the screens (finance.ts)', () => {
  function rich(): HouseholdData {
    const d = household()
    d.accounts = [
      ...d.accounts,
      { id: 'a3', user_id: U, name: 'Everyday', institution: 'Bank', account_type: 'checking', balance: 1200, owner: 'mine', updated_at: '' },
    ]
    d.debts = [
      { id: 'd1', user_id: U, name: 'Car loan', lender: 'Auto Co', balance: 3000, interest_rate: 7.5, minimum_payment: 150, payment_checked: true, owner: 'mine', note: null, updated_at: '' },
      { id: 'd2', user_id: U, name: 'Joint card', lender: null, balance: 1200, interest_rate: 22, minimum_payment: 35, payment_checked: true, owner: 'joint', note: null, updated_at: '' },
    ]
    d.receipts = [
      { id: 'r1', user_id: U, income_source_id: 'sup', month: '2026-09-01', status: 'received', amount: 600, expected_amount: 600, received_on: '2026-09-05', bank_item_id: null, note: null, created_at: '' },
      { id: 'r2', user_id: U, income_source_id: 'sup', month: '2026-10-01', status: 'partial', amount: 350, expected_amount: 600, received_on: '2026-10-09', bank_item_id: null, note: null, created_at: '' },
    ]
    d.income = d.income.map((i) => (i.is_support ? { ...i, support_since: '2026-08-01' } : i))
    d.childCosts = [
      { id: 'c1', user_id: U, incurred_on: '2026-10-02', name: 'School shoes', amount: 80, her_share_pct: 50, paid_by: 'me', settled: false, kind: 'cost', note: null },
      { id: 'c2', user_id: U, incurred_on: '2026-10-20', name: 'Swim club', amount: 120, her_share_pct: 50, paid_by: 'me', settled: false, kind: 'cost', note: null },
      { id: 'c3', user_id: U, incurred_on: '2026-11-03', name: '', amount: 30, her_share_pct: 0, paid_by: 'former_partner', settled: false, kind: 'repayment', note: null },
    ]
    return d
  }
  const go = (name: string, input: unknown = {}) => runTool(name, input, rich(), TODAY, () => 'p')

  it('check_afford is the Can I afford it? check, and saves nothing', () => {
    const out = go('check_afford', { amount: 60, category_id: 'dine' })
    const r = affordCheck(toHousehold(rich()), TODAY, 60, 'dine')
    expect(out.proposal).toBeUndefined()
    expect(out.result).toMatchObject({ answer: 'Yes, you can.', amount: 60, what_for: 'Dining out', left_this_week: r.week, left_this_month: r.month, from_savings: r.fromSavings })
    expect(() => go('check_afford', { amount: 60, category_id: 'rent' })).toThrow(ToolInputError)
    expect(() => go('check_afford', { amount: -5, category_id: 'dine' })).toThrow(ToolInputError)
  })

  it('lists accounts and debts one by one, joint never counted as hers', () => {
    const r = go('list_accounts_and_debts').result as { debts: { name: string; whose: string; least_to_pay_each_month: number }[]; hers: { owns: number; owes: number; owns_minus_owes: number } }
    const pos = position(toHousehold(rich()))
    expect(r.hers).toEqual({ owns: pos.assets, owes: pos.debts, owns_minus_owes: pos.net })
    expect(r.debts).toEqual([
      expect.objectContaining({ name: 'Car loan', whose: 'Hers', least_to_pay_each_month: 150 }),
      expect.objectContaining({ name: 'Joint card', whose: 'Joint (not counted as hers)' }),
    ])
  })

  it('gives the support record month by month, unrecorded months never counted as unpaid', () => {
    const [r] = go('get_support_history').result as { months: { month: string; status: string }[]; unpaid_to_date: number; months_not_recorded: number }[]
    const s = supportSummary(toSupportSources(rich())[0]!, toSupportRecords(rich()), TODAY)
    expect(r!.unpaid_to_date).toBe(s.arrears)
    expect(r!.unpaid_to_date).toBe(250)
    expect(r!.months.map((m) => `${m.month} ${m.status}`)).toEqual(['2026-08 Not recorded', '2026-09 Received', '2026-10 Partial', '2026-11 Not recorded'])
    expect(r!.months_not_recorded).toBe(s.unmarked)
  })

  it('gives the shared child costs balance in date order', () => {
    const r = go('get_child_costs').result as { items: { what: string; balance_after: number }[]; former_partner_owes_her: number; she_owes_former_partner: number }
    const l = childCostLedger(toChildCosts(rich()))
    expect(r.former_partner_owes_her).toBe(l.owedToHer)
    expect(r.former_partner_owes_her).toBe(70)
    expect(r.items.map((i) => [i.what, i.balance_after])).toEqual([['School shoes', 40], ['Swim club', 100], ['Payment between you', 70]])
  })

  it('looks three months ahead from her everyday accounts, or an amount she gives', () => {
    const h = toHousehold(rich())
    const r = go('get_plan_ahead').result as { starting_from: number; lowest_point: number; first_day_money_could_run_out: string | null; weeks: unknown[] }
    const la = lookAhead(h, TODAY, spendableBalance(h.accounts))
    expect(r.starting_from).toBe(1200)
    expect(r.lowest_point).toBe(la.lowest)
    expect(r.first_day_money_could_run_out).toBe(la.firstShortDate)
    expect(r.weeks).toHaveLength(la.weeks.length)
    const given = go('get_plan_ahead', { start_balance: 50 }).result as { starting_from: number; lowest_point: number }
    expect(given.starting_from).toBe(50)
    expect(given.lowest_point).toBe(lookAhead(h, TODAY, 50).lowest)
  })
})

describe('get_big_sum_plan', () => {
  it('gives her plan for a big sum in its safe order, without moving money', async () => {
    const { buildDemoHousehold } = await import('../fixtures/demo')
    const { recordBigSumOps } = await import('../big-sum')
    const { applyOps } = await import('../household')
    const base = buildDemoHousehold(TODAY)
    const d = applyOps(base, recordBigSumOps({ kind: 'settlement', amount: 25000, receivedOn: TODAY, keptIn: { kind: 'none' } }).ops, U)
    const r = runTool('get_big_sum_plan', {}, d, TODAY, () => 'x').result as Record<string, unknown>[]
    expect(r).toHaveLength(1)
    expect(r[0]).toMatchObject({
      what: 'A divorce or separation settlement',
      amount: 25000,
      next_step: 'Fill your safety cushion',
      left_to_decide_with_a_professional: 12230,
      joint_debts_not_planned: [{ name: 'Joint credit card', balance: 1200 }],
      talked_to_adviser: false,
    })
    expect((r[0]!.make_it_steady as { step: string; amount: number }[]).map((s) => [s.step, s.amount])).toEqual([
      ['Fill your safety cushion', 1650],
      ['Pay off Credit card', 1500],
      ['Pay off Car loan', 2000],
      ['Keep 3 more months of bills, groceries and transport ready', 6150],
    ])
    expect(runTool('get_big_sum_plan', {}, { ...d, bigSums: [] }, TODAY, () => 'x').result).toEqual([])
  })
})
