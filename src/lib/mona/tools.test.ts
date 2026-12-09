import { describe, expect, it } from 'vitest'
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
  due_day: bucket === 'fixed' ? 1 : null,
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
    profile: { user_id: U, first_name: 'Ana', situation: null, involvement: null, shares_child_costs: false, child_cost_share_pct: 50, auto_include_known_vendors: false, discreet_mode: false, notify_bills: true, notify_support: true, notify_arrangements: true, notify_review: true, created_at: '', onboarded_at: '', no_debts: false, steady_seen_at: null, checkin_week: null, notify_checkin: false },
    income: [
      { id: 'pay', user_id: U, name: 'Pay', amount: 2400, frequency: 'monthly', pay_day: 1, owner: 'mine', is_support: false, support_since: null, created_at: '' },
      { id: 'sup', user_id: U, name: 'Child support', amount: 600, frequency: 'monthly', pay_day: 5, owner: 'former_partner', is_support: true, support_since: null, created_at: '' },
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
    recentTransactions: [],
    checklistDone: [],
    bankItems: [],
    bankRules: [],
    reviewCount: 0,
  }
}

let n = 0
const run = (name: string, input: unknown = {}) => runTool(name, input, household(), TODAY, () => `p${++n}`)

describe('Ask Monelle tools', () => {
  it('defines the read tools, the two document tools and the two write tools, in a fixed order', () => {
    expect(TOOLS.map((t) => t.name)).toEqual(['get_money_overview', 'list_budgets', 'list_recent_spending', 'list_bills', 'list_goals', 'list_bank_inbox', 'get_big_sum_plan', 'list_documents', 'ask_document', 'add_spending', 'set_budget'])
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
    expect(outcomeNote({ ...p, status: 'confirmed' })).toBe(`(She tapped Confirm: $20.50 logged to Dining out on ${TODAY}.)`)
    expect(outcomeNote({ ...p, status: 'cancelled' })).toBe('(She tapped Cancel on the spending card; nothing changed.)')
    expect(outcomeNote(p)).toBeNull()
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
