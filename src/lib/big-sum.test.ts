import { describe, expect, it } from 'vitest'
import { ADVISER_QUESTIONS, PAUSE_STEPS, adviserReport, bigSumView, nextBigSumStep, recordBigSumOps, stepOps, tickOps, type KeptIn } from './big-sum'
import { buildTestHousehold } from './fixtures/demo'
import { emergencyFund } from './finance'
import { REPORT_FOOTER } from './reports'
import { applyOps, invertOps, toHousehold, type HouseholdData } from './household'

// The example household (Sarah's numbers): cushion 4,500 of 6,150, credit card 1,500 at 22.9%,
// car loan 2,000 at 6.4%, Summer camp 300 of 1,200, Weekend by the sea 30 of 600.
const TODAY = '2026-12-05'
const USER = 'demo'

function withSum(keptIn: KeptIn, amount = 25000, kind: 'settlement' | 'retirement_split' = 'settlement') {
  const d0 = buildTestHousehold(TODAY)
  const { ops, id } = recordBigSumOps({ kind, amount, receivedOn: '2026-12-01', keptIn })
  const d = applyOps(d0, ops, USER)
  return { d, row: () => d.bigSums.find((s) => s.id === id)!, id }
}
const view = (d: HouseholdData, id: string) => bigSumView(d, d.bigSums.find((s) => s.id === id)!)
const step = (d: HouseholdData, id: string, key: string) => {
  const v = view(d, id)
  return [...v.plan.steady, ...v.plan.grow].find((s) => s.key === key)!
}

describe('adding a big sum', () => {
  it('as a new savings account on What’s mine: it counts once, not twice', () => {
    const { d, id } = withSum({ kind: 'new', name: 'Settlement', type: 'savings' })
    const acct = d.accounts.find((a) => a.name === 'Settlement')!
    expect(acct).toMatchObject({ account_type: 'savings', balance: 25000, owner: 'mine' })
    expect(emergencyFund(toHousehold(d)).reached).toBe(true)
    const v = view(d, id)
    expect(v.plan.keptInCushion).toBe(true)
    expect(v.plan.steady.map((s) => [s.key, s.amount])).toEqual([
      ['cushion', 1650],
      [expect.stringMatching(/^debt:/), 1500],
      [expect.stringMatching(/^debt:/), 2000],
      ['extra', 6150],
    ])
    expect(v.plan.grow.map((s) => [s.name, s.amount])).toEqual([
      ['Summer camp', 900],
      ['Weekend by the sea', 570],
    ])
  })

  it('in an account already on What’s mine: nothing else is added', () => {
    const d0 = buildTestHousehold(TODAY)
    const { ops } = recordBigSumOps({ kind: 'inheritance', amount: 5000, receivedOn: TODAY, keptIn: { kind: 'existing', accountId: d0.accounts[0]!.id } })
    expect(ops).toHaveLength(1)
    expect(ops[0]).toMatchObject({ kind: 'insert', list: 'bigSums', row: { account_id: d0.accounts[0]!.id, kind: 'inheritance' } })
  })
})

describe('doing a step records it, and what it changed', () => {
  it('cushion, kept in a savings account: nothing moves', () => {
    const { d, id, row } = withSum({ kind: 'new', name: 'Settlement', type: 'savings' })
    const ops = stepOps(d, row(), step(d, id, 'cushion'), 1650, TODAY)
    expect(ops).toEqual([{ kind: 'update', list: 'bigSums', id, patch: { done: [{ key: 'cushion', amount: 1650, on: TODAY }] } }])
    const after = applyOps(d, ops, USER)
    expect(view(after, id).plan.steady[0]).toMatchObject({ key: 'cushion', done: true })
    expect(view(after, id).plan.next?.kind).toBe('debt')
  })

  it('cushion, from an everyday account: moved to her savings and counted as a goal contribution', () => {
    const { d, id, row } = withSum({ kind: 'new', name: 'Settlement', type: 'checking' })
    const after = applyOps(d, stepOps(d, row(), step(d, id, 'cushion'), 1650, TODAY), USER)
    expect(after.accounts.find((a) => a.name === 'Settlement')?.balance).toBe(23350)
    expect(after.accounts.find((a) => a.name === 'Emergency savings')?.balance).toBe(6150)
    expect(after.contributions.at(-1)).toMatchObject({ amount: 1650, source: 'plan', contributed_on: TODAY })
    expect(emergencyFund(toHousehold(after)).reached).toBe(true)
    const v = view(after, id)
    expect(v.plan.steady[0]).toMatchObject({ key: 'cushion', amount: 1650, done: true })
    expect(v.plan.toDecide).toBe(view(d, id).plan.toDecide)
  })

  it('a debt paid off: its balance and minimum go to 0, and the money leaves the account', () => {
    const { d, id, row } = withSum({ kind: 'new', name: 'Settlement', type: 'savings' })
    const card = view(d, id).plan.steady.find((s) => s.name === 'Credit card')!
    const ops = stepOps(d, row(), card, 1500, TODAY)
    const after = applyOps(d, ops, USER)
    expect(after.debts.find((x) => x.name === 'Credit card')).toMatchObject({ balance: 0, minimum_payment: 0 })
    expect(after.accounts.find((a) => a.name === 'Settlement')?.balance).toBe(23500)
    // The rest of the plan is unchanged: the cushion still needs 1,650 of the sum.
    const v = view(after, id)
    expect(v.plan.steady.find((s) => s.key === 'cushion')?.amount).toBe(1650)
    expect(v.plan.toDecide).toBe(view(d, id).plan.toDecide)
    // Undo puts every change back.
    expect(applyOps(after, invertOps(d, ops), USER)).toEqual(d)
  })

  it('part of a debt: only the balance goes down', () => {
    const { d, id, row } = withSum({ kind: 'none' }, 2000)
    const card = view(d, id).plan.steady.find((s) => s.name === 'Credit card')!
    const after = applyOps(d, stepOps(d, row(), card, 350, TODAY), USER)
    expect(after.debts.find((x) => x.name === 'Credit card')).toMatchObject({ balance: 1150, minimum_payment: 40 })
  })

  it('a goal: added to the goal, with the plan as the source', () => {
    const { d, id, row } = withSum({ kind: 'new', name: 'Settlement', type: 'savings' })
    const camp = view(d, id).plan.grow[0]!
    const after = applyOps(d, stepOps(d, row(), camp, 900, TODAY), USER)
    expect(after.goals.find((g) => g.title === 'Summer camp')?.current_amount).toBe(1200)
    expect(after.contributions.at(-1)).toMatchObject({ goal_id: camp.id, amount: 900, source: 'plan' })
    expect(view(after, id).plan.grow[0]).toMatchObject({ name: 'Summer camp', done: true, amount: 900 })
  })
})

describe('ticking the pause steps', () => {
  it('ticks and unticks, with no money', () => {
    const { d, id, row } = withSum({ kind: 'none' })
    const on = applyOps(d, tickOps(row(), 'pause:wait', true, TODAY), USER)
    expect(view(on, id).ticked.has('pause:wait')).toBe(true)
    expect(view(on, id).plan.used).toBe(0)
    const off = applyOps(on, tickOps(on.bigSums.find((s) => s.id === id)!, 'pause:wait', false, TODAY), USER)
    expect(view(off, id).ticked.has('pause:wait')).toBe(false)
  })

  it('Home shows a pause step first, then the plan’s next step', () => {
    let { d } = withSum({ kind: 'none' })
    const id = d.bigSums[0]!.id
    expect(nextBigSumStep(view(d, id))).toEqual({ kind: 'pause', title: PAUSE_STEPS[0]!.title })
    for (const p of PAUSE_STEPS) d = applyOps(d, tickOps(d.bigSums[0]!, p.key, true, TODAY), USER)
    expect(nextBigSumStep(view(d, id))).toMatchObject({ kind: 'step', title: 'Fill your safety cushion', step: { amount: 1650 } })
  })

  it('retirement money gets no money steps: talk to an adviser instead', () => {
    let { d } = withSum({ kind: 'none' }, 40000, 'retirement_split')
    const id = d.bigSums[0]!.id
    for (const p of PAUSE_STEPS) d = applyOps(d, tickOps(d.bigSums[0]!, p.key, true, TODAY), USER)
    expect(view(d, id).retirement).toBe(true)
    expect(nextBigSumStep(view(d, id))).toEqual({ kind: 'pause', title: 'Talk to an adviser before you move it' })
  })
})

describe('questions to ask an adviser (PDF)', () => {
  it('has the money, her plan so far, the questions and the footer', () => {
    const { d, id } = withSum({ kind: 'new', name: 'Settlement', type: 'savings' })
    const r = adviserReport(d, view(d, id), TODAY)
    expect(r.title).toBe('Questions to ask an adviser')
    expect(r.footer).toBe(REPORT_FOOTER)
    expect(r.sections.map((s) => s.heading)).toEqual(['The money', 'My plan so far', 'Questions to ask'])
    const plan = r.sections[1]!.blocks[0]!
    expect(plan.kind === 'table' && plan.table.rows[0]).toEqual(['Fill your safety cushion', '$1,650.00', 'Not yet'])
    expect(plan.kind === 'table' && plan.table.total).toEqual(['Left to decide on', '$12,230.00', ''])
    expect(r.sections[1]!.blocks[1]).toEqual({ kind: 'p', text: 'Joint debts not in this plan: Joint credit card ($1,200.00).' })
    expect(r.sections[2]!.blocks).toHaveLength(ADVISER_QUESTIONS.length)
  })
})
