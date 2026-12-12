/** Whether she has children, and the names that follow. */
import { describe, expect, it } from 'vitest'
import { buildDemoHousehold } from './fixtures/demo'
import { agreementsLabel, getsSupport, hasChildren, supportLabel } from './kids'
import type { HouseholdData } from './household-data'

const sarah = buildDemoHousehold('2026-12-10')
/** Someone who set up before has_children was saved, with nothing about children. */
const blank = (over: Partial<HouseholdData> = {}): HouseholdData => ({
  ...sarah,
  profile: { ...sarah.profile, has_children: null, has_former_partner: null, shares_child_costs: false },
  categories: sarah.categories.filter((c) => !/kid|child|school/i.test(c.name)),
  income: sarah.income.map((i) => (i.is_support ? { ...i, name: 'Support payment' } : i)),
  childCosts: [],
  arrangements: [],
  ...over,
})

describe('has children', () => {
  it('uses her answer when she gave one', () => {
    expect(hasChildren({ ...sarah, profile: { ...sarah.profile, has_children: false } })).toBe(false)
    expect(hasChildren(blank({ profile: { ...sarah.profile, has_children: true, has_former_partner: null, shares_child_costs: false } }))).toBe(true)
  })

  it('works it out for people who set up before the answer was saved', () => {
    expect(hasChildren(blank())).toBe(false)
    expect(hasChildren(blank({ profile: { ...sarah.profile, has_children: null, has_former_partner: null, shares_child_costs: true } }))).toBe(true)
    expect(hasChildren(blank({ childCosts: sarah.childCosts }))).toBe(true)
    // She named her income "Child support".
    expect(hasChildren(blank({ income: sarah.income }))).toBe(true)
    expect(hasChildren(blank({ categories: [...blank().categories, { ...sarah.categories[0]!, name: 'Childcare' }] }))).toBe(true)
  })

  it('support alone doesn’t mean children: it can be spousal support', () => {
    const spousal = blank()
    expect(getsSupport(spousal)).toBe(true)
    expect(hasChildren(spousal)).toBe(false)
    expect(supportLabel(spousal)).toBe('Support payments')
    expect(agreementsLabel(spousal)).toBe('Agreements with your former partner')
    expect(getsSupport(blank({ income: sarah.income.filter((i) => !i.is_support), receipts: [] }))).toBe(false)
  })

  it('Sarah has children', () => {
    expect(supportLabel(sarah)).toBe('Child support')
    expect(agreementsLabel(sarah)).toBe('Costs shared with your former partner')
  })
})
