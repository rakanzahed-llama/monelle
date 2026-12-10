import { describe, expect, it } from 'vitest'
import { arrangementChecks, childCostLedger, supportSummary, type IsoDate } from '../finance'
import { buildDemoHousehold } from '../fixtures/demo'
import { applyOps } from '../household'
import { toArrangementPayments, toArrangements, toChildCosts, toHousehold, toSupportRecords, toSupportSources, type HouseholdData } from '../household-data'
import { cardOps, cardView } from './cards'
import { WRITE_TOOLS, outcomeNote, runTool, type Proposal } from './tools'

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
