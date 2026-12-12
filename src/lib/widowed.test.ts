/** Someone widowed sees nothing about a former partner, unless she entered it herself. */
import { describe, expect, it } from 'vitest'
import { moreGroups } from '~/components/nav'
import { CHECKLIST_KEYS, checklistFor } from './content'
import { CREDIT_KEYS, creditGroupsFor } from './credit'
import { buildDemoHousehold } from './fixtures/demo'
import { goalKindsFor } from './goals'
import { sectionsFor } from './helpers'
import type { HouseholdData } from './household-data'
import { fitsHer } from './kids'
import { lessonGroupsFor, lessonPlace } from './lessons'
import { aboutHer } from './mona/prompt'
import { thingsToSort } from './path'
import { lawyerSummary } from './reports'

const TODAY = '2026-12-10'
const sarah = buildDemoHousehold(TODAY)
const widow: HouseholdData = {
  ...sarah,
  profile: { ...sarah.profile, situation: 'widowed', has_children: false, has_former_partner: null, shares_child_costs: false },
  income: sarah.income.filter((i) => !i.is_support),
  receipts: [],
  childCosts: [],
  arrangements: [],
  accounts: sarah.accounts.filter((a) => a.owner !== 'former_partner'),
  debts: sarah.debts.filter((x) => x.owner !== 'former_partner').map((x) => ({ ...x, note: null })),
}
const FORMER = /former partner|separat|divorce|support payment/i
const rows = (d: HouseholdData) => moreGroups(d).flatMap((g) => g.items.map((i) => i.to))

describe('widowed', () => {
  it('has no support or agreements in the menu, until she enters some', () => {
    expect(rows(widow)).not.toContain('/agreements')
    expect(rows(widow)).not.toContain('/child-support')
    expect(rows({ ...widow, arrangements: sarah.arrangements })).toContain('/agreements')
    expect(rows({ ...widow, income: sarah.income })).toContain('/child-support')
    expect(rows(sarah)).toEqual(expect.arrayContaining(['/agreements', '/child-support']))
  })

  it('gets to-dos that fit, with the calls to make first', () => {
    const list = checklistFor(fitsHer(widow))
    expect(list[0]!.title).toBe('First calls to make')
    expect(JSON.stringify(list)).not.toMatch(FORMER)
    expect(JSON.stringify(list)).not.toMatch(/children|!/)
    for (const t of list.flatMap((p) => p.tasks)) expect(CHECKLIST_KEYS.has(t.key)).toBe(true)
    expect(thingsToSort(new Set(), 'me', fitsHer(widow)).nextGroup).toBe('w')
    // Ticks on to-dos she no longer sees don't count.
    expect(thingsToSort(new Set(['t5', 's4', 'u1']), null, fitsHer(widow)).done).toBe(1)
  })

  it('reads a credit check without a former partner, with the same steps to tick', () => {
    const steps = creditGroupsFor(true).flatMap((g) => g.steps)
    expect(steps.map((s) => s.key)).toEqual([...CREDIT_KEYS])
    expect(JSON.stringify(steps)).not.toMatch(FORMER)
  })

  it('sees only lessons that fit, and the next lesson is one of them', () => {
    const groups = lessonGroupsFor(fitsHer(widow))
    const slugs = groups.flatMap((g) => g.lessons.map((l) => l.slug))
    expect(groups.map((g) => g.group)).toEqual(['Budgeting on one income', 'Paperwork', 'Credit and rebuilding', 'A big sum'])
    expect(slugs).not.toContain('tracking-support-payments')
    for (const s of slugs) {
      const next = lessonPlace(s, fitsHer(widow))!.next
      if (next) expect(slugs).toContain(next.slug)
    }
    expect(lessonPlace('splitting-child-costs-fairly', fitsHer(widow))).toBeNull()
  })

  it('has a PDF and helper choices without a former partner', () => {
    const r = lawyerSummary(widow, TODAY)
    expect(r.sections.map((s) => s.heading)).toEqual(['Income', 'Monthly expenses', 'Assets and debts'])
    expect(JSON.stringify(r)).not.toMatch(/former partner/i)
    expect(sectionsFor(widow).map(([k]) => k)).toEqual(['budget', 'accounts', 'documents'])
    // A section she already shares stays, so she can untick it.
    expect(sectionsFor(widow, ['support']).map(([k]) => k)).toContain('support')
  })

  it('is told to Monelle', () => {
    expect(aboutHer(widow).join(' ')).toMatch(/widowed/)
    expect(aboutHer(sarah)).toEqual([])
  })
})

describe('not widowed', () => {
  it('keeps the to-dos, and support only when she gets it', () => {
    const keys = (d: HouseholdData) => checklistFor(fitsHer(d)).flatMap((p) => p.tasks.map((t) => t.key))
    expect(keys(sarah)).toHaveLength(22)
    expect(keys({ ...sarah, income: widow.income, receipts: [] })).not.toContain('s4')
  })

  it('without children: no goal for the kids (unless it is one already), no empty child costs in the PDF', () => {
    expect(goalKindsFor(false).map((k) => k.kind)).not.toContain('kids')
    expect(goalKindsFor(false, 'kids').map((k) => k.kind)).toContain('kids')
    const d = { ...sarah, profile: { ...sarah.profile, has_children: false }, childCosts: [] }
    expect(lawyerSummary(d, TODAY).sections.map((s) => s.heading)).not.toContain('Shared child costs')
  })
})
