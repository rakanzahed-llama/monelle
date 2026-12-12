import { describe, expect, it } from 'vitest'
import { readStatement } from './bank'
import { acceptAllOps, addRuleOps, alwaysSkipOps, importOps, includeOps, includeThisOneOps, reopenOps } from './bank-actions'
import { applyOps, invertOps, type HouseholdData, type Op, type Row } from './household'

const USER = 'u1'
const cat = (id: string, name: string, bucket: Row<'budget_categories'>['bucket']): Row<'budget_categories'> => ({
  id,
  user_id: USER,
  name,
  bucket,
  monthly_limit: 100,
  every_months: 1, bill_amount: null, next_due_on: null, due_day: bucket === 'fixed' ? 1 : null, day_checked: true,
  owner: 'mine',
  split_pct: null,
  sort_order: 0,
  archived: false,
  system_key: null,
  created_at: '2026-11-01T00:00:00Z',
})

function household(auto = false): HouseholdData {
  return {
    month: '2026-11-01',
    profile: { user_id: USER, first_name: 'Ana', situation: null, involvement: null, shares_child_costs: false, has_children: null, has_former_partner: null, child_cost_share_pct: 50, auto_include_known_vendors: auto, discreet_mode: false, notify_bills: true, notify_support: true, notify_arrangements: true, notify_review: true, created_at: '', onboarded_at: '', no_debts: false, steady_seen_at: null, checkin_week: null, notify_checkin: false },
    income: [],
    categories: [cat('rent', 'Rent or mortgage', 'fixed'), cat('groc', 'Groceries', 'variable'), cat('dine', 'Dining out', 'flexible'), cat('other', 'Gifts & other', 'flexible')],
    accounts: [],
    debts: [],
    transactions: [{ id: 't0', user_id: USER, category_id: 'dine', amount: 34, spent_on: '2026-11-06', note: 'Lunch', payment_method: null, source: 'manual', created_at: '' }],
    goals: [],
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

const CSV = `Date,Description,Amount
2026-11-02,Fresh Market #214,-41.20
2026-11-03,Payroll Riverside Clinic,2400.00
2026-11-04,Transfer to savings,-150
2026-11-05,Harbor Property Mgmt rent,-900
2026-11-06,Corner Cafe,-34
2026-11-07,Venmo payment to M. Reyes,-40
2026-11-08,Luigi's Trattoria,-54
2026-11-09,Fresh Market #214,-22.10`

const rows = () => {
  const r = readStatement(CSV, 'nov.csv', '2026-11-18')
  if (!r.ok) throw new Error('bad csv')
  return r.rows
}
const run = (d: HouseholdData, ops: Op[]) => applyOps(d, ops, USER)
const byDesc = (d: HouseholdData, text: string) => d.bankItems.filter((i) => i.description.includes(text))

describe('bank inbox', () => {
  it('imports everything into review with suggestions and reasons; nothing counts yet', () => {
    const d0 = household()
    const plan = importOps(d0, rows())
    const d = run(d0, plan.ops)
    expect(plan.added).toBe(8)
    expect(d.bankItems.every((i) => i.status === 'review')).toBe(true)
    expect(d.transactions).toHaveLength(1)
    expect(byDesc(d, 'Payroll')[0]).toMatchObject({ suggest_skip: true, reason: 'Money in, not spending' })
    expect(byDesc(d, 'Transfer')[0]).toMatchObject({ suggest_skip: true, reason: 'Looks like a move between your own accounts' })
    expect(byDesc(d, 'Property')[0]).toMatchObject({ suggest_skip: true, reason: 'Already counted as a bill in your budget' })
    expect(byDesc(d, 'Corner Cafe')[0]).toMatchObject({ suggest_skip: true, reason: 'Looks like something you already logged' })
    expect(byDesc(d, 'Fresh Market')[0]).toMatchObject({ suggest_skip: false, suggested_category_id: 'groc', reason: null })
    expect(d.reviewCount).toBe(8)
  })

  it('links rows from a live bank connection to it, and fetching again adds nothing new', () => {
    const d = run(household(), importOps(household(), rows(), 'conn-1').ops)
    expect(d.bankItems.every((i) => i.connection_id === 'conn-1' && i.status !== 'included')).toBe(true)
    expect(importOps(d, rows(), 'conn-1')).toMatchObject({ added: 0, ops: [] })
  })

  it('does not import the same statement twice', () => {
    const d = run(household(), importOps(household(), rows()).ops)
    expect(importOps(d, rows())).toMatchObject({ added: 0, alreadyImported: 8 })
  })

  it('Include creates one transaction, learns the vendor, and undo removes both', () => {
    const d1 = run(household(), importOps(household(), rows()).ops)
    const item = byDesc(d1, 'Trattoria')[0]!
    const ops = includeOps(d1, item, 'dine')!
    const d2 = run(d1, ops)
    const inc = byDesc(d2, 'Trattoria')[0]!
    expect(inc.status).toBe('included')
    const tx = d2.transactions.find((t) => t.id === inc.transaction_id)
    expect(tx).toMatchObject({ amount: 54, category_id: 'dine', spent_on: '2026-11-08', source: 'csv' })
    expect(d2.bankRules).toEqual([expect.objectContaining({ match_text: 'luigi’s trattoria'.replace('’', "'"), display_name: "Luigi's Trattoria", action: 'categorize', category_id: 'dine', learned: true })])

    const back = run(d2, invertOps(d1, ops))
    expect(back.transactions).toHaveLength(1)
    expect(back.bankRules).toHaveLength(0)
    expect(byDesc(back, 'Trattoria')[0]!.status).toBe('review')
  })

  it('needs a category to include', () => {
    const d1 = run(household(), importOps(household(), rows()).ops)
    expect(includeOps(d1, byDesc(d1, 'Trattoria')[0]!, 'rent')).toBeNull()
    expect(includeOps(d1, byDesc(d1, 'Trattoria')[0]!, null)).toBeNull()
  })

  it('Always skip this vendor skips what is waiting and every later import, with a way back', () => {
    const d1 = run(household(), importOps(household(), rows()).ops)
    const r = alwaysSkipOps(d1, byDesc(d1, 'Venmo')[0]!)!
    expect(r.name).toBe('Venmo')
    const d2 = run(d1, r.ops)
    expect(byDesc(d2, 'Venmo')[0]).toMatchObject({ status: 'skipped', skipped_by_rule: true, reason: 'Payments to this place are always skipped.' })

    const later = readStatement('Date,Description,Amount\n2026-11-12,Venmo payment to J. Doe,-25', 'dec.csv', '2026-11-18')
    if (!later.ok) throw new Error()
    const plan = importOps(d2, later.rows)
    expect(plan.skippedByRule).toBe(1)
    const d3 = run(d2, plan.ops)
    const j = byDesc(d3, 'J. Doe')[0]!
    expect(j.status).toBe('skipped')

    // "Include this one" brings it back to review with a category; the rule stays.
    const d4 = run(d3, includeThisOneOps(d3, j))
    expect(byDesc(d4, 'J. Doe')[0]).toMatchObject({ status: 'review', suggest_skip: false, reason: null, suggested_category_id: 'other' })
    expect(d4.bankRules.filter((x) => x.action === 'skip')).toHaveLength(1)
  })

  it('auto-includes vendors she has included before, only when the toggle is on', () => {
    const d1 = run(household(), importOps(household(), rows()).ops)
    const d2 = run(d1, includeOps(d1, byDesc(d1, 'Fresh Market')[0]!, 'groc')!)
    const more = readStatement('Date,Description,Amount\n2026-11-15,Fresh Market #77,-18\n2026-11-15,New Place,-9', 'x.csv', '2026-11-18')
    if (!more.ok) throw new Error()

    const off = run(d2, importOps(d2, more.rows).ops)
    expect(byDesc(off, 'Fresh Market #77')[0]!.status).toBe('review')

    const on = { ...d2, profile: { ...d2.profile, auto_include_known_vendors: true } }
    const plan = importOps(on, more.rows)
    const d3 = run(on, plan.ops)
    expect(plan.autoIncluded).toBe(1)
    const auto = byDesc(d3, 'Fresh Market #77')[0]!
    expect(auto).toMatchObject({ status: 'included', auto_included: true })
    expect(d3.transactions.some((t) => t.id === auto.transaction_id && t.amount === 18)).toBe(true)
    expect(byDesc(d3, 'New Place')[0]!.status).toBe('review')

    // Undo the whole import.
    const undone = run(d3, invertOps(on, plan.ops))
    expect(byDesc(undone, 'Fresh Market #77')).toHaveLength(0)
    expect(undone.transactions).toHaveLength(on.transactions.length)
  })

  it('Accept all applies every suggestion, and undo puts them all back', () => {
    const d1 = run(household(), importOps(household(), rows()).ops)
    const all = acceptAllOps(d1)
    expect(all).toMatchObject({ included: 4, skipped: 4 })
    const d2 = run(d1, all.ops)
    expect(d2.reviewCount).toBe(0)
    expect(d2.transactions.filter((t) => t.source === 'csv').map((t) => t.amount).sort((a, b) => a - b)).toEqual([22.1, 40, 41.2, 54])
    // Two Fresh Market items learn one rule.
    expect(d2.bankRules.filter((r) => r.match_text === 'fresh market')).toHaveLength(1)

    const back = run(d2, invertOps(d1, all.ops))
    expect(back.reviewCount).toBe(8)
    expect(back.transactions).toHaveLength(1)
    expect(back.bankRules).toHaveLength(0)
  })

  it('Move back to review removes the transaction', () => {
    const d1 = run(household(), importOps(household(), rows()).ops)
    const d2 = run(d1, includeOps(d1, byDesc(d1, 'Trattoria')[0]!, 'dine')!)
    const d3 = run(d2, reopenOps(byDesc(d2, 'Trattoria')[0]!))
    expect(byDesc(d3, 'Trattoria')[0]).toMatchObject({ status: 'review', transaction_id: null })
    expect(d3.transactions).toHaveLength(1)
  })

  it('manual rules skip or categorize what is waiting', () => {
    const d1 = run(household(), importOps(household(), rows()).ops)
    expect(addRuleOps(d1, 'x', 'skip', null)).toBe('Enter a word or vendor name.')
    expect(addRuleOps(d1, 'cafe', 'categorize', 'rent')).toBe('Choose a category.')
    const skip = addRuleOps(d1, '  Trattoria ', 'skip', null)
    if (typeof skip === 'string') throw new Error(skip)
    const d2 = run(d1, skip)
    expect(d2.bankRules[0]).toMatchObject({ match_text: 'trattoria', display_name: 'Trattoria', action: 'skip', learned: false })
    expect(byDesc(d2, 'Trattoria')[0]!.status).toBe('skipped')

    const cat = addRuleOps(d2, 'fresh', 'categorize', 'other')
    if (typeof cat === 'string') throw new Error(cat)
    const d3 = run(d2, cat)
    expect(byDesc(d3, 'Fresh Market').map((i) => i.suggested_category_id)).toEqual(['other', 'other'])
  })
})
