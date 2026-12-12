/**
 * Her household data, as loaded from Supabase, and the mapping to finance.ts.
 * No React here, so the server (Ask Monelle's tools) can use it too.
 */
import { addDays, mondayOf, monthEnd, monthStart, type Arrangement, type BigSum, type BigSumDone, type BigSumKind, type Contribution, type GoalKind, type ArrangementPayment, type Household, type IsoDate, type PayEvery, type SupportRecord, type SupportSource } from './finance'
import { todayIso } from './dates'
import type { Supabase } from './supabase/client'
import type { Database } from './supabase/database.types'

type T = Database['public']['Tables']
export type Row<K extends keyof T> = T[K]['Row']

export interface HouseholdData {
  month: IsoDate
  profile: Row<'profiles'>
  income: Row<'income_sources'>[]
  categories: Row<'budget_categories'>[]
  accounts: Row<'financial_accounts'>[]
  debts: Row<'debts'>[]
  transactions: Row<'transactions'>[]
  /**
   * Spending from before this month started (read-only): the three months before it,
   * or four weeks if that reaches further back. For Sunday leftovers and "3 months in
   * a row inside your plan". Kept apart so this month's lists and sums are unchanged.
   */
  recentTransactions: Row<'transactions'>[]
  /** Ticked tasks (Action checklist and credit report check), read-only here. */
  checklistDone: string[]
  goals: Row<'savings_goals'>[]
  /** Money she recorded putting toward her goals, oldest first. */
  contributions: Row<'goal_contributions'>[]
  childCosts: Row<'shared_child_costs'>[]
  /** Every support payment she has recorded, all months. */
  receipts: Row<'support_receipts'>[]
  arrangements: Row<'arrangements'>[]
  arrangementPayments: Row<'arrangement_payments'>[]
  /** Big sums she received (a settlement, insurance, an inheritance) and her plan for each. */
  bigSums: Row<'big_sums'>[]
  /** This month's bank items, plus anything older still waiting for review. */
  bankItems: Row<'bank_items'>[]
  bankRules: Row<'bank_rules'>[]
  reviewCount: number
}

/** The lists the mutation path can change, and the table each lives in. */
export const TABLE = {
  income: 'income_sources',
  categories: 'budget_categories',
  accounts: 'financial_accounts',
  debts: 'debts',
  transactions: 'transactions',
  goals: 'savings_goals',
  contributions: 'goal_contributions',
  childCosts: 'shared_child_costs',
  receipts: 'support_receipts',
  arrangements: 'arrangements',
  arrangementPayments: 'arrangement_payments',
  bigSums: 'big_sums',
  bankItems: 'bank_items',
  bankRules: 'bank_rules',
} as const
export type ListKey = keyof typeof TABLE
export type ListRow<K extends ListKey> = HouseholdData[K][number]

export const householdKey = (userId: string) => ['household', userId] as const

export function must<D>(res: { data: D | null; error: { message: string; code?: string } | null }): D {
  if (res.error || res.data === null) throw Object.assign(new Error(res.error?.message ?? 'No data'), { code: res.error?.code })
  return res.data
}

/** For writes, which return no rows. */
export function check(res: { error: { message: string; code?: string } | null }): void {
  if (res.error) throw Object.assign(new Error(res.error.message), { code: res.error.code })
}

/**
 * Every query names her user id, so this is also safe with the service role (the daily
 * reminders job), which isn't limited by Row-Level Security.
 */
export async function fetchHousehold(db: Supabase, userId: string, today: IsoDate = todayIso()): Promise<HouseholdData> {
  const month = monthStart(today)
  const fourWeeks = addDays(mondayOf(today), -28)
  const threeMonths = monthStart(addDays(monthStart(addDays(monthStart(addDays(month, -1)), -1)), -1))
  const recentFrom = fourWeeks < threeMonths ? fourWeeks : threeMonths
  const [profile, income, categories, accounts, debts, transactions, goals, childCosts, receipts, bankItems, bankRules, arrangements, arrangementPayments, contributions, recent, checklist, bigSums] = await Promise.all([
    db.from('profiles').select('*').eq('user_id', userId).single(),
    db.from('income_sources').select('*').eq('user_id', userId).order('created_at'),
    db.from('budget_categories').select('*').eq('user_id', userId).eq('archived', false).order('sort_order').order('created_at'),
    db.from('financial_accounts').select('*').eq('user_id', userId).order('updated_at'),
    db.from('debts').select('*').eq('user_id', userId).order('updated_at'),
    db.from('transactions').select('*').eq('user_id', userId).gte('spent_on', month).lte('spent_on', monthEnd(today)).order('spent_on', { ascending: false }).order('created_at', { ascending: false }),
    db.from('savings_goals').select('*').eq('user_id', userId).order('created_at'),
    db.from('shared_child_costs').select('*').eq('user_id', userId).order('incurred_on', { ascending: false }),
    db.from('support_receipts').select('*').eq('user_id', userId).order('month'),
    db.from('bank_items').select('*').eq('user_id', userId).or(`posted_on.gte.${month},status.eq.review`).order('posted_on', { ascending: false }).order('created_at'),
    db.from('bank_rules').select('*').eq('user_id', userId).order('created_at'),
    db.from('arrangements').select('*').eq('user_id', userId).order('created_at'),
    db.from('arrangement_payments').select('*').eq('user_id', userId).order('month'),
    db.from('goal_contributions').select('*').eq('user_id', userId).order('contributed_on').order('created_at'),
    recentFrom < month
      ? db.from('transactions').select('*').eq('user_id', userId).gte('spent_on', recentFrom).lt('spent_on', month).order('spent_on', { ascending: false })
      : Promise.resolve({ data: [] as Row<'transactions'>[], error: null }),
    db.from('checklist_progress').select('task_key').eq('user_id', userId),
    db.from('big_sums').select('*').eq('user_id', userId).order('received_on').order('created_at'),
  ])
  const items = must(bankItems)
  return {
    month,
    profile: must(profile),
    income: must(income),
    categories: must(categories),
    accounts: must(accounts),
    debts: must(debts),
    transactions: must(transactions),
    goals: must(goals),
    contributions: must(contributions),
    recentTransactions: must(recent),
    checklistDone: must(checklist).map((r) => r.task_key),
    childCosts: must(childCosts),
    receipts: must(receipts),
    bankItems: items,
    bankRules: must(bankRules),
    arrangements: must(arrangements),
    arrangementPayments: must(arrangementPayments),
    bigSums: must(bigSums),
    reviewCount: items.filter((i) => i.status === 'review').length,
  }
}

const payEvery = (f: string): PayEvery => (f === 'weekly' || f === 'two_weeks' ? f : 'monthly')

/** Rows -> the shapes finance.ts works with. */
export function toHousehold(d: HouseholdData): Household {
  return {
    income: d.income.map((i) => ({ id: i.id, name: i.name, amount: i.amount, owner: i.owner, payDay: i.pay_day, isSupport: i.is_support, payEvery: payEvery(i.frequency), payAmount: i.pay_amount, nextPayOn: i.next_pay_on, dayChecked: i.day_checked })),
    categories: d.categories.map((c) => ({ id: c.id, name: c.name, bucket: c.bucket, monthlyLimit: c.monthly_limit, dueDay: c.due_day, dayChecked: c.day_checked, everyMonths: c.every_months, billAmount: c.bill_amount, nextDueOn: c.next_due_on, owner: c.owner, splitPct: c.split_pct })),
    accounts: d.accounts.map((a) => ({ id: a.id, name: a.name, type: a.account_type as Household['accounts'][number]['type'], balance: a.balance, owner: a.owner })),
    debts: d.debts.map((x) => ({ id: x.id, name: x.name, balance: x.balance, minimumPayment: x.minimum_payment, paymentChecked: x.payment_checked, owner: x.owner, interestRate: x.interest_rate })),
    goals: d.goals.map((g) => ({ id: g.id, title: g.title, isEmergencyFund: g.is_emergency_fund, targetAmount: g.target_amount, currentAmount: g.current_amount, monthlyContribution: g.monthly_contribution })),
    transactions: d.transactions.map((t) => ({ id: t.id, categoryId: t.category_id, amount: t.amount, spentOn: t.spent_on })),
  }
}

/** Her household with the weeks before this month too, for recentWeeks() (Sunday leftovers). */
export function toHouseholdWithRecent(d: HouseholdData): Household {
  const h = toHousehold(d)
  const seen = new Set(d.transactions.map((t) => t.id))
  const earlier = d.recentTransactions.filter((t) => !seen.has(t.id)).map((t) => ({ id: t.id, categoryId: t.category_id, amount: t.amount, spentOn: t.spent_on }))
  return { ...h, transactions: [...h.transactions, ...earlier] }
}

/** The day she started with Monelle, for counting finished weeks. */
export function startedOn(d: Pick<HouseholdData, 'profile' | 'month'>): IsoDate {
  const at = d.profile.onboarded_at ?? d.profile.created_at
  return typeof at === 'string' && /^\d{4}-\d{2}-\d{2}/.test(at) ? at.slice(0, 10) : d.month
}

export const GOAL_KIND_VALUES = ['feeling_safe', 'home', 'kids', 'freedom', 'future', 'other'] as const satisfies readonly GoalKind[]

export function goalKind(g: Pick<Row<'savings_goals'>, 'kind' | 'is_emergency_fund'>): GoalKind {
  if (g.is_emergency_fund) return 'feeling_safe'
  return GOAL_KIND_VALUES.find((k) => k === g.kind) ?? 'other'
}

export function toContributions(d: Pick<HouseholdData, 'contributions'>): Contribution[] {
  return d.contributions.map((c) => ({
    goalId: c.goal_id,
    amount: c.amount,
    date: c.contributed_on,
    source: c.source === 'sunday_leftover' || c.source === 'plan' ? c.source : 'manual',
  }))
}


/** Support income sources, for the support payment record. */
export function toSupportSources(d: Pick<HouseholdData, 'income' | 'month'>): SupportSource[] {
  // Without a start month, payments are expected from the month she added the source.
  const since = (i: Row<'income_sources'>) => i.support_since ?? (/^\d{4}-\d{2}-\d{2}/.test(i.created_at) ? monthStart(i.created_at.slice(0, 10)) : d.month)
  return d.income.filter((i) => i.is_support).map((i) => ({ id: i.id, name: i.name, amount: i.amount, payDay: i.pay_day, dayChecked: i.day_checked, since: since(i) }))
}

export function toSupportRecords(d: Pick<HouseholdData, 'receipts'>): SupportRecord[] {
  return d.receipts.map((r) => ({
    incomeSourceId: r.income_source_id,
    month: r.month,
    status: (['received', 'partial', 'late', 'missed'] as const).find((s) => s === r.status) ?? 'received',
    receivedOn: r.received_on,
    amount: r.amount,
    expectedAmount: r.expected_amount,
  }))
}

export function toArrangements(d: Pick<HouseholdData, 'arrangements'>): Arrangement[] {
  return d.arrangements.map((a) => ({
    id: a.id,
    title: a.title,
    payer: a.payer === 'me' || a.payer === 'former_partner' ? a.payer : 'split',
    herSharePct: a.her_share_pct,
    categoryId: a.category_id,
    debtId: a.debt_id,
    startDate: a.start_date,
  }))
}

export function toArrangementPayments(d: Pick<HouseholdData, 'arrangementPayments'>): ArrangementPayment[] {
  return d.arrangementPayments.map((p) => ({ arrangementId: p.arrangement_id, month: p.month }))
}

export function toChildCosts(d: Pick<HouseholdData, 'childCosts'>) {
  return d.childCosts.map((c) => ({
    id: c.id,
    date: c.incurred_on,
    name: c.name,
    amount: c.amount,
    herSharePct: c.her_share_pct,
    paidBy: c.paid_by === 'former_partner' ? ('former_partner' as const) : ('me' as const),
    settled: c.settled,
    kind: c.kind === 'repayment' ? ('repayment' as const) : ('cost' as const),
    note: c.note,
  }))
}

export const BIG_SUM_KINDS = ['settlement', 'life_insurance', 'inheritance', 'house_sale', 'retirement_split', 'other'] as const satisfies readonly BigSumKind[]

/** The steps she has done, from the row's JSON. Anything malformed is left out. */
export function bigSumDone(json: unknown): BigSumDone[] {
  if (!Array.isArray(json)) return []
  return json.flatMap((x): BigSumDone[] => {
    if (!x || typeof x !== 'object') return []
    const { key, amount, on } = x as Record<string, unknown>
    if (typeof key !== 'string' || typeof on !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(on)) return []
    const n = typeof amount === 'number' && Number.isFinite(amount) && amount >= 0 ? amount : 0
    return [{ key, amount: n, on }]
  })
}

export function toBigSum(r: Row<'big_sums'>): BigSum {
  return {
    id: r.id,
    kind: BIG_SUM_KINDS.find((k) => k === r.kind) ?? 'other',
    amount: r.amount,
    receivedOn: r.received_on,
    accountId: r.account_id,
    extraMonths: r.extra_months,
    taxSetAside: r.tax_set_aside,
    done: bigSumDone(r.done),
  }
}
