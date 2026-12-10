import { describe, expect, it } from 'vitest'
import { arrangementChecks, childCostLedger, plan, position, supportSummary, whatIf, type IsoDate } from '../finance'
import { buildDemoHousehold } from '../fixtures/demo'
import { applyOps } from '../household'
import { toArrangementPayments, toArrangements, toChildCosts, toHousehold, toSupportRecords, toSupportSources, type HouseholdData } from '../household-data'
import { cardOps, cardView } from './cards'
import { WRITE_TOOLS, coveredBy, outcomeNote, runTool, type Proposal } from './tools'

const TODAY: IsoDate = '2026-12-10'
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const SUMMER_CAMP = id(31)
const CUSHION = id(30)
const PHONE = id(60)
const JOINT_CARD = id(61)
const SPLIT = id(62)

function propose(d: HouseholdData, name: string, input: unknown): Proposal {
  const r = runTool(name, input, d, TODAY, () => 'p1')
  expect(r.proposal, `${name} should propose`).toBeDefined()
  return r.proposal!
}

/** What tapping Confirm saves. */
function confirm(d: HouseholdData, p: Proposal): HouseholdData {
  const plan = cardOps(d, p, TODAY)
  if (typeof plan === 'string') throw new Error(plan)
  return applyOps(d, plan.ops, 'u')
}

const supportNow = (d: HouseholdData) => supportSummary(toSupportSources(d)[0]!, toSupportRecords(d), TODAY)

describe('Ask Monelle write tools only propose', () => {
  it('are all marked as write tools', () => {
    for (const n of ['record_support_payment', 'add_to_goal', 'add_child_cost', 'mark_arrangement_paid', 'add_spending', 'set_budget']) expect(WRITE_TOOLS.has(n)).toBe(true)
  })

  it.each([
    ['record_support_payment', { amount_arrived: 600 }],
    ['add_to_goal', { goal_id: SUMMER_CAMP, amount: 30 }],
    ['add_child_cost', { kind: 'cost', what: 'Swim lessons', amount: 60, paid_by: 'her' }],
    ['mark_arrangement_paid', { arrangement_id: PHONE }],
  ])('%s changes nothing until she taps Confirm', (name, input) => {
    const d = buildDemoHousehold(TODAY)
    const before = JSON.stringify(d)
    const r = runTool(name, input, d, TODAY, () => 'p1')
    expect(JSON.stringify(d)).toBe(before)
    expect(r.result).toMatchObject({ status: 'awaiting_her_confirmation' })
    expect(r.proposal?.status).toBe('pending')
  })
})

describe('record_support_payment', () => {
  it('works out received, late, partial or missed the same way as Child support', () => {
    const d = buildDemoHousehold(TODAY)
    const kind = (input: object) => (propose(d, 'record_support_payment', input) as Extract<Proposal, { kind: 'record_support' }>).supportStatus
    expect(kind({ amount_arrived: 600, received_on: '2026-12-05' })).toBe('received')
    expect(kind({ amount_arrived: 600, received_on: '2026-12-09' })).toBe('late')
    expect(kind({ amount_arrived: 300, received_on: '2026-12-05' })).toBe('partial')
    expect(kind({ amount_arrived: 0 })).toBe('missed')
    expect(propose(d, 'record_support_payment', {})).toMatchObject({ amount: 600, receivedOn: TODAY })
  })

  it('on Confirm, the record and the unpaid total match the Child support screen', () => {
    const d = buildDemoHousehold(TODAY)
    const before = supportNow(d)
    const p = propose(d, 'record_support_payment', { amount_arrived: 350, received_on: '2026-12-09' })
    if (p.kind !== 'record_support') throw new Error()
    expect(p.impact.unpaid.before).toBe(before.arrears)
    const after = supportNow(confirm(d, p))
    expect(after.arrears).toBe(p.impact.unpaid.after)
    expect(after.arrears).toBe(before.arrears + 250)
    expect(after.entries.find((m) => m.month === '2026-12-01')).toMatchObject({ status: 'partial', received: 350 })
  })

  it('can fix an earlier month and says it replaces what was there', () => {
    const d = buildDemoHousehold(TODAY)
    const p = propose(d, 'record_support_payment', { amount_arrived: 600, received_on: '2026-10-20', month: '2026-10' })
    if (p.kind !== 'record_support') throw new Error()
    expect(p.replaces).toBe('partial')
    expect(cardView(p).note).toMatch(/replaces/)
    expect(supportNow(confirm(d, p)).entries.find((m) => m.month === '2026-10-01')?.status).toBe('late')
  })

  it('refuses a future date or a month that hasn’t started', () => {
    const d = buildDemoHousehold(TODAY)
    expect(() => runTool('record_support_payment', { amount_arrived: 600, received_on: '2026-12-20' }, d, TODAY, () => 'p')).toThrow()
    expect(() => runTool('record_support_payment', { amount_arrived: 600, month: '2027-01' }, d, TODAY, () => 'p')).toThrow()
  })
})

describe('add_to_goal', () => {
  it('on Confirm, adds to the goal the way I put money aside does, and never moves money', () => {
    const d = buildDemoHousehold(TODAY)
    const p = propose(d, 'add_to_goal', { goal_id: SUMMER_CAMP, amount: 30 })
    if (p.kind !== 'add_to_goal') throw new Error()
    expect(p.impact.saved).toEqual({ before: 300, after: 330 })
    expect(cardView(p).note).toMatch(/doesn’t move money/)
    const after = confirm(d, p)
    expect(after.goals.find((g) => g.id === SUMMER_CAMP)?.current_amount).toBe(330)
    expect(after.contributions.length).toBe(d.contributions.length + 1)
  })

  it('adds safety cushion money to her savings account, as the goal page does', () => {
    const d = buildDemoHousehold(TODAY)
    const savings = () => d.accounts.filter((a) => a.owner === 'mine' && a.account_type === 'savings')
    const total = (x: HouseholdData) => x.accounts.filter((a) => a.owner === 'mine' && a.account_type === 'savings').reduce((s, a) => s + a.balance, 0)
    expect(savings().length).toBeGreaterThan(0)
    const p = propose(d, 'add_to_goal', { goal_id: CUSHION, amount: 50 })
    expect(total(confirm(d, p))).toBe(total(d) + 50)
  })

  it('refuses a goal that isn’t hers', () => {
    expect(() => runTool('add_to_goal', { goal_id: 'nope', amount: 30 }, buildDemoHousehold(TODAY), TODAY, () => 'p')).toThrow(/list_goals/)
  })
})

describe('add_child_cost', () => {
  it('on Confirm, the balance matches Costs shared with your former partner', () => {
    const d = buildDemoHousehold(TODAY)
    const p = propose(d, 'add_child_cost', { kind: 'cost', what: 'Swim lessons', amount: 60, paid_by: 'her' })
    if (p.kind !== 'add_child_cost') throw new Error()
    expect(p.herSharePct).toBe(50)
    const after = confirm(d, p)
    expect(childCostLedger(toChildCosts(after)).net).toBe(p.impact.balance.after)
    expect(p.impact.balance.after).toBe(p.impact.balance.before + 30)
  })

  it('a payment between them moves the balance by its full amount', () => {
    const d = buildDemoHousehold(TODAY)
    const p = propose(d, 'add_child_cost', { kind: 'payment', amount: 40, paid_by: 'former_partner' })
    if (p.kind !== 'add_child_cost') throw new Error()
    expect(p.impact.balance.after).toBe(p.impact.balance.before - 40)
    expect(childCostLedger(toChildCosts(confirm(d, p))).net).toBe(p.impact.balance.after)
    expect(cardView(p).rows.find((r) => r.label === 'Who paid')?.value).toBe('Your former partner paid you')
  })

  it('needs to know what a cost was for', () => {
    expect(() => runTool('add_child_cost', { kind: 'cost', amount: 60, paid_by: 'her' }, buildDemoHousehold(TODAY), TODAY, () => 'p')).toThrow()
  })
})

describe('mark_arrangement_paid', () => {
  it('on Confirm, the bill no longer shows "No payment shows"', () => {
    const d = buildDemoHousehold(TODAY)
    const today = TODAY
    const status = (x: HouseholdData) => arrangementChecks(toHousehold(x), toArrangements(x), toArrangementPayments(x), today).find((c) => c.id === JOINT_CARD)?.state
    expect(status(d)).toBe('missing')
    const r = runTool('mark_arrangement_paid', { arrangement_id: JOINT_CARD }, d, today, () => 'p')
    const plan = cardOps(d, r.proposal!, today)
    if (typeof plan === 'string') throw new Error(plan)
    expect(status(applyOps(d, plan.ops, 'u'))).toBe('paid')
  })

  it('only for something her former partner agreed to pay', () => {
    expect(() => runTool('mark_arrangement_paid', { arrangement_id: SPLIT }, buildDemoHousehold(TODAY), TODAY, () => 'p')).toThrow(/former partner/)
  })
})

describe('the cards', () => {
  it('use plain words and never say category, log, ex, he or she', () => {
    const d = buildDemoHousehold(TODAY)
    const spending = d.categories.find((c) => c.bucket === 'flexible')!
    const cards = [
      propose(d, 'record_support_payment', { amount_arrived: 0 }),
      propose(d, 'add_to_goal', { goal_id: SUMMER_CAMP, amount: 30 }),
      propose(d, 'add_child_cost', { kind: 'cost', what: 'Coats', amount: 90, paid_by: 'former_partner' }),
      propose(d, 'add_child_cost', { kind: 'payment', amount: 20, paid_by: 'her' }),
      propose(d, 'mark_arrangement_paid', { arrangement_id: PHONE }),
      propose(d, 'add_spending', { amount: 12, category_id: spending.id }),
      propose(d, 'set_budget', { category_id: spending.id, new_limit: 100 }),
    ]
    for (const p of cards) {
      const v = cardView(p)
      const text = [v.label, v.title, v.note ?? '', ...v.rows.flatMap((r) => [r.label, r.value])].join(' ')
      expect(text).not.toMatch(/\b(categor\w*|log\w*|ex|he|she|his|hers)\b|!/i)
      const done = outcomeNote({ ...p, status: 'confirmed' } as Proposal)
      expect(done).toMatch(/^\(She tapped Confirm: /)
      expect(outcomeNote({ ...p, status: 'cancelled' } as Proposal)).toMatch(/nothing changed/)
    }
  })

  it('show a card as failed if what it was for has been deleted', () => {
    const d = buildDemoHousehold(TODAY)
    const p = propose(d, 'add_to_goal', { goal_id: SUMMER_CAMP, amount: 30 })
    expect(typeof cardOps({ ...d, goals: d.goals.filter((g) => g.id !== SUMMER_CAMP) }, p, TODAY)).toBe('string')
  })
})

// ---------------------------------------------------------------- bank, balances, bills, goals, What if, Undo

const bankItem = (id: string, description: string, amount: number, categoryId: string | null = null) =>
  ({
    id,
    user_id: 'u',
    connection_id: null,
    external_id: null,
    description,
    amount,
    posted_on: '2026-12-08',
    account_name: null,
    status: 'review',
    suggested_category_id: categoryId,
    suggest_skip: false,
    reason: null,
    skipped_by_rule: false,
    auto_included: false,
    transaction_id: null,
    created_at: '',
  }) as unknown as HouseholdData['bankItems'][number]

function withBank(): HouseholdData {
  const d = buildDemoHousehold(TODAY)
  const dining = d.categories.find((c) => c.name === 'Dining out')!.id
  d.bankItems = [bankItem('b1', 'TRATTORIA ROMA 0423', 54, dining), bankItem('b2', 'NETFLIX.COM 1', 15.99), bankItem('b3', 'NETFLIX.COM 2', 15.99), bankItem('b4', 'PAYROLL RIVERSIDE', -2400)]
  return d
}

describe('bank payments', () => {
  it('include_bank_payment: on Confirm it counts once, like Include on Bank payments', () => {
    const d = withBank()
    const p = propose(d, 'include_bank_payment', { item_id: 'b1' })
    if (p.kind !== 'bank_include') throw new Error()
    expect(p).toMatchObject({ categoryName: 'Dining out', amount: 54, description: 'Trattoria Roma 0423' })
    const after = confirm(d, p)
    expect(after.bankItems.find((i) => i.id === 'b1')?.status).toBe('included')
    expect(after.transactions.length).toBe(d.transactions.length + 1)
  })

  it('never includes money coming in', () => {
    expect(() => runTool('include_bank_payment', { item_id: 'b4' }, withBank(), TODAY, () => 'p')).toThrow(/money coming in/)
  })

  it('skip_bank_payment: skips one, or always skips the vendor and the others waiting', () => {
    const d = withBank()
    const one = propose(d, 'skip_bank_payment', { item_id: 'b2' })
    const a1 = confirm(d, one)
    expect(a1.bankItems.find((i) => i.id === 'b2')?.status).toBe('skipped')
    expect(a1.bankItems.find((i) => i.id === 'b3')?.status).toBe('review')
    const all = propose(d, 'skip_bank_payment', { item_id: 'b2', always_skip_vendor: true })
    if (all.kind !== 'bank_skip') throw new Error()
    expect(all.alsoSkips).toBe(1)
    const a2 = confirm(d, all)
    expect(a2.bankItems.filter((i) => i.id === 'b2' || i.id === 'b3').every((i) => i.status === 'skipped')).toBe(true)
    expect(a2.bankRules).toHaveLength(1)
    expect(a2.transactions.length).toBe(d.transactions.length)
  })
})

describe('update_balance', () => {
  it('on Confirm, What’s mine and the owns-minus-owes figure match the card', () => {
    const d = buildDemoHousehold(TODAY)
    const p = propose(d, 'update_balance', { kind: 'debt', id: id(20), new_balance: 1200 })
    if (p.kind !== 'update_balance') throw new Error()
    expect(p.impact.net).toEqual({ before: 7200, after: 7500 })
    expect(position(toHousehold(confirm(d, p))).net).toBe(7500)
  })

  it('a joint account changes, but not what counts as hers', () => {
    const d = buildDemoHousehold(TODAY)
    const p = propose(d, 'update_balance', { kind: 'account', id: id(13), new_balance: 3000 })
    if (p.kind !== 'update_balance') throw new Error()
    expect(p.counted).toBe(false)
    expect(p.impact.net.after).toBe(p.impact.net.before)
    expect(cardView(p).note).toMatch(/isn’t counted as yours/)
  })
})

describe('add_bill and add_goal', () => {
  it('add_bill: spending money goes down by the bill, the same as My month', () => {
    const d = buildDemoHousehold(TODAY)
    const p = propose(d, 'add_bill', { name: 'Childcare', amount: 120, due_day: 12 })
    if (p.kind !== 'add_bill') throw new Error()
    expect(p.impact.allowance).toEqual({ before: 700, after: 580 })
    expect(plan(toHousehold(confirm(d, p))).flexibleAllowance).toBe(580)
    expect(() => runTool('add_bill', { name: 'Rent', amount: 900 }, d, TODAY, () => 'p')).toThrow(/already has/)
  })

  it('add_goal: weekly amounts become monthly, and the ready-by date is shown', () => {
    const d = buildDemoHousehold(TODAY)
    const p = propose(d, 'add_goal', { title: 'Laptop', target: 500, amount: 25, every: 'week', kind: 'other' })
    if (p.kind !== 'add_goal') throw new Error()
    expect(p.monthly).toBe(108.33)
    expect(p.readyBy).not.toBeNull()
    const after = confirm(d, p)
    expect(after.goals.find((g) => g.title === 'Laptop')).toMatchObject({ target_amount: 500, cadence: 'week', monthly_contribution: 108.33, sunday_leftovers: false })
    expect(plan(toHousehold(after)).flexibleAllowance).toBe(p.impact.allowance.after)
  })
})

describe('what_if', () => {
  it('gives the What if numbers and saves nothing', () => {
    const d = buildDemoHousehold(TODAY)
    const rent = d.categories.find((c) => c.name === 'Rent')!
    const before = JSON.stringify(d)
    const r = runTool('what_if', { bill_id: rent.id, bill_new_amount: rent.monthly_limit + 150 }, d, TODAY, () => 'p')
    expect(r.proposal).toBeUndefined()
    expect(JSON.stringify(d)).toBe(before)
    const want = whatIf(toHousehold(d), { billChange: { categoryId: rent.id, amount: rent.monthly_limit + 150 } })
    expect(r.result).toMatchObject({ change: { spending_money_each_month: want.change.flexibleAllowance }, with_the_change: { spending_money_each_month: 550 } })
    const stops = runTool('what_if', { support_stops: true }, d, TODAY, () => 'p').result as { plan_short_each_month: number | null }
    expect(stops.plan_short_each_month).toBe(whatIf(toHousehold(d), { supportStops: true }).after.plan.flexibleAllowance < 0 ? 100 : null)
    expect(() => runTool('what_if', {}, d, TODAY, () => 'p')).toThrow()
  })
})

describe('Undo after Confirm', () => {
  it('tells Monelle it was taken back', () => {
    const p = propose(buildDemoHousehold(TODAY), 'add_to_goal', { goal_id: SUMMER_CAMP, amount: 30 })
    expect(outcomeNote({ ...p, status: 'undone' })).toBe('(She tapped Confirm, then Undo: $30 recorded toward Summer camp was taken back, so nothing changed.)')
  })
})

describe('the new cards', () => {
  it('use plain words too', () => {
    const d = withBank()
    const cards = [
      propose(d, 'include_bank_payment', { item_id: 'b1' }),
      propose(d, 'skip_bank_payment', { item_id: 'b2', always_skip_vendor: true }),
      propose(d, 'update_balance', { kind: 'account', id: id(11), new_balance: 4700 }),
      propose(d, 'update_balance', { kind: 'debt', id: id(22), new_balance: 1000 }),
      propose(d, 'add_bill', { name: 'Childcare', amount: 120, due_day: 12 }),
      propose(d, 'add_goal', { title: 'Laptop', target: 500 }),
    ]
    for (const p of cards) {
      const v = cardView(p)
      const text = [v.label, v.title, v.note ?? '', ...v.rows.flatMap((r) => [r.label, r.value])].join(' ')
      expect(text, p.kind).not.toMatch(/\b(categor\w*|log\w*|transaction\w*|inbox|ex|he|she|his|hers)\b|!/i)
      expect(outcomeNote({ ...p, status: 'confirmed' } as Proposal)).toMatch(/^\(She tapped Confirm: /)
    }
  })
})

describe('one card per change', () => {
  it('a second always-skip for the same vendor, or the same change twice, is covered by the first card', () => {
    const d = withBank()
    let n = 0
    const make = (name: string, input: unknown) => runTool(name, input, d, TODAY, () => `c${++n}`).proposal!
    const first = make('skip_bank_payment', { item_id: 'b2', always_skip_vendor: true })
    expect(coveredBy(make('skip_bank_payment', { item_id: 'b3', always_skip_vendor: true }), [first])?.id).toBe(first.id)
    expect(coveredBy(make('include_bank_payment', { item_id: 'b2', category_id: d.categories.find((c) => c.name === 'Dining out')!.id }), [first])?.id).toBe(first.id)
    const goal = make('add_to_goal', { goal_id: SUMMER_CAMP, amount: 30 })
    expect(coveredBy(make('add_to_goal', { goal_id: SUMMER_CAMP, amount: 30 }), [goal])?.id).toBe(goal.id)
    expect(coveredBy(make('add_to_goal', { goal_id: SUMMER_CAMP, amount: 40 }), [goal])).toBeUndefined()
    expect(coveredBy(make('skip_bank_payment', { item_id: 'b3' }), [first, goal])).toBeUndefined()
  })
})
