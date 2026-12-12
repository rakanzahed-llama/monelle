/**
 * The example household for demo mode ("Sarah"), matching the prototype, built
 * around today's date so the month always looks current. Lives only in memory.
 */
import { addDays, daysInMonth, mondayOf, monthStart, type IsoDate } from '../finance'
import type { HouseholdData, Row } from '../household-data'

export const DEMO_USER_ID = 'demo'
/** Checklist tasks Sarah has already done. */
export const DEMO_CHECKLIST_DONE = ['u1', 'u2', 'u4', 't1']

/** Fixed, valid UUIDs, so demo ids pass the same checks as real ones. */
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`

const CATS: [string, string, Row<'budget_categories'>['bucket'], number, number | null, Row<'budget_categories'>['owner'], number | null][] = [
  ['rent', 'Rent', 'fixed', 900, 1, 'mine', null],
  ['util', 'Utilities', 'fixed', 140, 12, 'mine', null],
  ['ins', 'Insurance', 'fixed', 120, 15, 'mine', null],
  ['phone', 'Phone & subscriptions', 'fixed', 80, 20, 'joint', 50],
  // The car loan (120) and credit card (40) minimums, kept in step with her debts like a real account.
  ['mins', 'Minimum debt payments', 'fixed', 160, 22, 'mine', null],
  ['groc', 'Groceries', 'variable', 450, null, 'mine', null],
  ['trans', 'Transport', 'variable', 200, null, 'mine', null],
  ['dine', 'Dining out', 'flexible', 180, null, 'mine', null],
  ['kids', "Kids' activities", 'flexible', 150, null, 'mine', null],
  ['cloth', 'Clothing', 'flexible', 120, null, 'mine', null],
  ['care', 'Personal care', 'flexible', 100, null, 'mine', null],
  ['other', 'Gifts & other', 'flexible', 150, null, 'mine', null],
]

/** Spending spread through the month: [category, share of the month, amount, note]. */
const SEED_TX: [string, number, number, string][] = [
  ['groc', 0.05, 92, 'Weekly shop'],
  ['trans', 0.1, 60, 'Transit pass'],
  ['kids', 0.08, 85, 'Swim lessons'],
  ['dine', 0.2, 34, 'Lunch with Maya'],
  ['groc', 0.25, 104, 'Weekly shop'],
  ['other', 0.3, 25, 'Birthday card & gift wrap'],
  ['cloth', 0.35, 64, 'School shoes'],
  ['trans', 0.4, 45, 'Gas'],
  ['groc', 0.45, 88, 'Weekly shop'],
  ['dine', 0.5, 48, 'Pizza night'],
  ['care', 0.55, 38, 'Haircut'],
  ['kids', 0.6, 30, 'Art club'],
  ['groc', 0.65, 96, 'Weekly shop'],
  ['trans', 0.7, 40, 'Gas'],
  ['dine', 0.75, 62, 'Dinner out'],
  ['other', 0.8, 45, 'Teacher gift'],
  ['groc', 0.85, 40, 'Top-up shop'],
]

export function buildDemoHousehold(today: IsoDate): HouseholdData {
  const U = DEMO_USER_ID
  const first = monthStart(today)
  const day = Number(today.slice(8, 10))
  const dim = daysInMonth(today)
  const onDay = (d: number) => `${first.slice(0, 8)}${String(d).padStart(2, '0')}`
  const created = `${first}T00:00:00.000Z`
  const catId = new Map(CATS.map(([key], i) => [key, id(100 + i)]))
  /** First day of the month `n` months before this one. */
  const monthsAgo = (n: number) => {
    const y = Number(first.slice(0, 4))
    const m = Number(first.slice(5, 7)) - 1 - n
    const date = new Date(Date.UTC(y, m, 1))
    return date.toISOString().slice(0, 10)
  }
  const receipt = (n: number, month: IsoDate, status: string, amount: number, on: IsoDate): Row<'support_receipts'> => ({
    id: id(n),
    user_id: U,
    income_source_id: id(2),
    month,
    status,
    amount,
    expected_amount: 600,
    received_on: on,
    note: null,
    bank_item_id: null,
    created_at: created,
  })

  const categories: Row<'budget_categories'>[] = CATS.map(([key, name, bucket, limit, due, owner, split], i) => ({
    id: catId.get(key)!,
    user_id: U,
    name,
    bucket,
    monthly_limit: limit,
    due_day: due, day_checked: true, every_months: 1, bill_amount: null, next_due_on: null,
    owner,
    split_pct: split,
    sort_order: i,
    archived: false,
    system_key: key === 'mins' ? 'debt_minimums' : null,
    created_at: created,
  }))

  const transactions: Row<'transactions'>[] = []
  let n = 200
  for (const [key, , bucket, limit, due] of CATS)
    if (bucket === 'fixed' && due && due <= day)
      transactions.push({ id: id(n++), user_id: U, category_id: catId.get(key)!, amount: limit, spent_on: onDay(due), note: 'Paid automatically', payment_method: null, source: 'manual', created_at: created })
  for (const [key, share, amount, note] of SEED_TX) {
    const d = Math.max(1, Math.round(share * dim))
    if (d <= day) transactions.push({ id: id(n++), user_id: U, category_id: catId.get(key)!, amount, spent_on: onDay(d), note, payment_method: null, source: 'manual', created_at: `${onDay(d)}T12:00:00.000Z` })
  }
  transactions.sort((a, b) => b.spent_on.localeCompare(a.spent_on) || b.created_at.localeCompare(a.created_at))

  // The three months before this one: about $120 of flexible spending a week, so a
  // typical Sunday leftover of about $40 (her weekly budget is $161.54), and every
  // month inside her plan.
  const thisMonday = mondayOf(today)
  const recentTransactions: Row<'transactions'>[] = []
  const weekSpend: [string, number, number, string][] = [
    ['dine', 1, 45, 'Lunch out'],
    ['kids', 3, 40, 'Art club'],
    ['other', 5, 35, 'Birthday present'],
  ]
  for (let w = 1; w <= 15; w++)
    for (const [key, offset, amount, note] of weekSpend) {
      const date = addDays(thisMonday, -7 * w + offset)
      if (date < first && date >= monthsAgo(3)) recentTransactions.push({ id: id(n++), user_id: U, category_id: catId.get(key)!, amount, spent_on: date, note, payment_method: null, source: 'manual', created_at: `${date}T12:00:00.000Z` })
    }

  // $25 toward summer camp every Friday for the last four weeks: "4 weeks in a row".
  const contributions: Row<'goal_contributions'>[] = []
  for (let w = 4; w >= 1; w--) {
    const date = addDays(thisMonday, -7 * w + 4)
    contributions.push({ id: id(70 + w), user_id: U, goal_id: id(31), amount: 25, contributed_on: date, source: 'plan', created_at: `${date}T12:00:00.000Z` })
  }
  // She started "Weekend by the sea" with $30 last Friday. Last week's Sunday check-in is still waiting.
  contributions.push({ id: id(76), user_id: U, goal_id: id(32), amount: 30, contributed_on: addDays(thisMonday, -3), source: 'manual', created_at: `${addDays(thisMonday, -3)}T18:00:00.000Z` })
  const started = `${monthsAgo(4)}T00:00:00.000Z`

  return {
    month: first,
    profile: {
      user_id: U,
      first_name: 'Sarah',
      situation: 'separated',
      involvement: 'partner',
      shares_child_costs: true,
      has_children: true, has_former_partner: null,
      child_cost_share_pct: 50,
      auto_include_known_vendors: false,
      discreet_mode: false, notify_bills: true, notify_support: true, notify_arrangements: true, notify_review: true,
      created_at: started,
      onboarded_at: started,
      no_debts: false,
      // She has seen "You're steady" already, so the example opens on Home, in Growing.
      steady_seen_at: started,
      checkin_week: null,
      notify_checkin: false,
    },
    income: [
      { id: id(1), user_id: U, name: 'Salary, Riverside Clinic', amount: 2400, frequency: 'monthly', pay_day: 1, owner: 'mine', is_support: false, support_since: null, pay_amount: null, next_pay_on: null, day_checked: true, created_at: created },
      { id: id(2), user_id: U, name: 'Child support', amount: 600, frequency: 'monthly', pay_day: 5, owner: 'former_partner', is_support: true, support_since: monthsAgo(4), pay_amount: null, next_pay_on: null, day_checked: true, created_at: created },
    ],
    categories,
    accounts: [
      { id: id(10), user_id: U, name: 'Everyday checking', institution: 'First Harbor Bank', account_type: 'checking', balance: 2200, owner: 'mine', updated_at: created },
      { id: id(11), user_id: U, name: 'Emergency savings', institution: 'First Harbor Bank', account_type: 'savings', balance: 4500, owner: 'mine', updated_at: created },
      { id: id(12), user_id: U, name: 'Retirement (IRA)', institution: 'Meridian Invest', account_type: 'retirement', balance: 4000, owner: 'mine', updated_at: created },
      { id: id(13), user_id: U, name: 'Joint savings', institution: 'Coastline Credit Union', account_type: 'savings', balance: 4000, owner: 'joint', updated_at: created },
    ],
    debts: [
      { id: id(20), user_id: U, name: 'Credit card', lender: 'First Harbor Visa', balance: 1500, interest_rate: 22.9, minimum_payment: 40, payment_checked: true, owner: 'mine', note: null, updated_at: created },
      { id: id(21), user_id: U, name: 'Car loan', lender: 'AutoLend', balance: 2000, interest_rate: 6.4, minimum_payment: 120, payment_checked: true, owner: 'mine', note: null, updated_at: created },
      { id: id(22), user_id: U, name: 'Joint credit card', lender: 'Coastline Mastercard', balance: 1200, interest_rate: 19.9, minimum_payment: 35, payment_checked: true, owner: 'joint', note: 'Former partner currently pays the minimum', updated_at: created },
    ],
    transactions,
    recentTransactions,
    goals: [
      { id: id(30), user_id: U, title: 'Safety cushion', is_emergency_fund: true, target_amount: null, current_amount: 0, monthly_contribution: 150, kind: 'feeling_safe', cadence: 'month', sunday_leftovers: false, created_at: started },
      { id: id(31), user_id: U, title: 'Summer camp', is_emergency_fund: false, target_amount: 1200, current_amount: 300, monthly_contribution: 100, kind: 'kids', cadence: 'month', sunday_leftovers: false, created_at: started },
      { id: id(32), user_id: U, title: 'Weekend by the sea', is_emergency_fund: false, target_amount: 600, current_amount: 30, monthly_contribution: 0, kind: 'freedom', cadence: 'month', sunday_leftovers: true, created_at: `${addDays(thisMonday, -3)}T12:00:00.000Z` },
    ],
    contributions,
    checklistDone: [...DEMO_CHECKLIST_DONE],
    childCosts: [
      { id: id(42), user_id: U, name: 'Winter coats', amount: 160, her_share_pct: 50, paid_by: 'me', incurred_on: `${monthsAgo(1).slice(0, 8)}14`, settled: false, kind: 'cost', note: null },
      { id: id(43), user_id: U, name: 'Toward the coats', amount: 50, her_share_pct: 50, paid_by: 'former_partner', incurred_on: `${monthsAgo(1).slice(0, 8)}28`, settled: false, kind: 'repayment', note: null },
      { id: id(40), user_id: U, name: 'Swim lessons', amount: 85, her_share_pct: 50, paid_by: 'me', incurred_on: first, settled: false, kind: 'cost', note: null },
      { id: id(41), user_id: U, name: 'School supplies', amount: 40, her_share_pct: 50, paid_by: 'former_partner', incurred_on: first, settled: true, kind: 'cost', note: null },
    ],
    // Support history: on time, partial, late, then this month (shown on Home).
    receipts: [
      receipt(50, monthsAgo(4), 'received', 600, `${monthsAgo(4).slice(0, 8)}05`),
      receipt(51, monthsAgo(3), 'received', 600, `${monthsAgo(3).slice(0, 8)}06`),
      receipt(52, monthsAgo(2), 'partial', 350, `${monthsAgo(2).slice(0, 8)}09`),
      receipt(53, monthsAgo(1), 'late', 600, `${monthsAgo(1).slice(0, 8)}16`),
    ],
    arrangements: [
      { id: id(60), user_id: U, title: 'Phone plan', payer: 'former_partner', her_share_pct: 0, category_id: catId.get('phone')!, debt_id: null, start_date: monthsAgo(4), notes: 'Your former partner agreed to keep paying the family phone plan until the divorce is final.', created_at: created },
      { id: id(61), user_id: U, title: 'Joint credit card minimum', payer: 'former_partner', her_share_pct: 0, category_id: null, debt_id: id(22), start_date: monthsAgo(4), notes: null, created_at: created },
      { id: id(62), user_id: U, title: 'Kids’ activities and school costs', payer: 'split', her_share_pct: 50, category_id: null, debt_id: null, start_date: monthsAgo(4), notes: 'Split 50/50. Receipts shared by message.', created_at: created },
    ],
    arrangementPayments: [],
    bigSums: [],
    bankItems: [],
    bankRules: [],
    reviewCount: 0,
  }
}
