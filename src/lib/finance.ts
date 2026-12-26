/**
 * Monelle's financial model: the single source of truth for every money figure.
 *
 * Pure functions only. No I/O, no clocks (callers pass `today`), no UI.
 * The UI, Ask Monelle's tools and exports all call this module.
 * See CLAUDE.md "Financial model" for the rules implemented here.
 *
 * Money is accepted and returned in dollars, but summed internally in whole
 * cents so 0.1 + 0.2 is exactly 0.3. Dates are ISO `YYYY-MM-DD` strings.
 */

// ---------------------------------------------------------------- types

export type Owner = 'mine' | 'joint' | 'former_partner'
export type Bucket = 'fixed' | 'variable' | 'flexible'
export type AccountType = 'checking' | 'savings' | 'retirement' | 'investment' | 'property' | 'other'
export type IsoDate = string

export interface Category {
  id: string
  name: string
  bucket: Bucket
  /** Her share of the monthly amount. For a joint bill this is already her share (rule 10). */
  monthlyLimit: number
  /** Fixed bills only. */
  dueDay?: number | null
  /** False while the due day is only a guess from setup (rule 16). */
  dayChecked?: boolean
  /** Bills only: how many months apart it comes. Left out: every month (rule 17). */
  everyMonths?: number
  /** Not every month: the whole bill each time (her share), and one of its due dates to count from. */
  billAmount?: number | null
  nextDueOn?: IsoDate | null
  owner: Owner
  /** Display only. Never used in sums (rule 10). */
  splitPct?: number | null
}

export interface IncomeSource {
  id: string
  name: string
  /** Monthly amount. */
  amount: number
  owner: Owner
  payDay?: number
  isSupport?: boolean
  /** How often it arrives. Left out: monthly. Support is always monthly (rule 12). */
  payEvery?: PayEvery
  /** Weekly or every two weeks: what arrives each time, and one of the pay days to count from. */
  payAmount?: number | null
  nextPayOn?: IsoDate | null
  /** False while the day is only a guess from setup (rule 16). */
  dayChecked?: boolean
}

export type PayEvery = 'monthly' | 'two_weeks' | 'weekly'

export interface Account {
  id: string
  name: string
  type: AccountType
  balance: number
  owner: Owner
}

export interface Debt {
  id: string
  name: string
  balance: number
  minimumPayment: number
  /** False when she hasn't said what she pays each month, so `minimumPayment` is 0 only because it's blank (rule 18). */
  paymentChecked?: boolean
  owner: Owner
  interestRate?: number | null
}

export interface Transaction {
  id: string
  categoryId: string
  amount: number
  spentOn: IsoDate
}

export interface SavingsGoal {
  id: string
  title: string
  isEmergencyFund: boolean
  /** Null for the safety cushion (emergency fund): its target is computed (rule 9). */
  targetAmount: number | null
  currentAmount: number
  monthlyContribution: number
}

export interface Household {
  income: IncomeSource[]
  categories: Category[]
  accounts: Account[]
  debts: Debt[]
  goals: SavingsGoal[]
  transactions: Transaction[]
}

// ---------------------------------------------------------------- money helpers

const toCents = (dollars: number): number => Math.round(dollars * 100)
const fromCents = (cents: number): number => cents / 100

/** Round to whole cents. */
export function roundMoney(dollars: number): number {
  return fromCents(toCents(dollars))
}

/** Exact sum of dollar amounts (summed in cents). */
export function sumMoney(amounts: readonly number[]): number {
  let cents = 0
  for (const a of amounts) cents += toCents(a)
  return fromCents(cents)
}

const sumBy = <T>(items: readonly T[], pick: (item: T) => number): number => sumMoney(items.map(pick))

// ---------------------------------------------------------------- date helpers

interface Ymd {
  y: number
  m: number // 1-12
  d: number
}

function parseIso(iso: IsoDate): Ymd {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  if (!match) throw new RangeError(`Expected a YYYY-MM-DD date, got "${iso}"`)
  return { y: Number(match[1]), m: Number(match[2]), d: Number(match[3]) }
}

function toIso({ y, m, d }: Ymd): IsoDate {
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

function utc(iso: IsoDate): Date {
  const { y, m, d } = parseIso(iso)
  return new Date(Date.UTC(y, m - 1, d))
}

export function daysInMonth(today: IsoDate): number {
  const { y, m } = parseIso(today)
  return new Date(Date.UTC(y, m, 0)).getUTCDate()
}

export function monthStart(today: IsoDate): IsoDate {
  const { y, m } = parseIso(today)
  return toIso({ y, m, d: 1 })
}

export function monthEnd(today: IsoDate): IsoDate {
  const { y, m } = parseIso(today)
  return toIso({ y, m, d: daysInMonth(today) })
}

/** The Monday on or before `today`. */
export function mondayOf(today: IsoDate): IsoDate {
  const date = utc(today)
  const sinceMonday = (date.getUTCDay() + 6) % 7
  date.setUTCDate(date.getUTCDate() - sinceMonday)
  return date.toISOString().slice(0, 10)
}

/** Start of "this week" for budgeting: Monday, or the 1st if the month began later (rule 6). */
export function weekStart(today: IsoDate): IsoDate {
  const monday = mondayOf(today)
  const first = monthStart(today)
  return monday < first ? first : monday
}

/** Last day of "this week" for budgeting: Sunday, or the end of the month if that comes first. */
export function weekEnd(today: IsoDate): IsoDate {
  const date = utc(mondayOf(today))
  date.setUTCDate(date.getUTCDate() + 6)
  const sunday = date.toISOString().slice(0, 10)
  const last = monthEnd(today)
  return sunday > last ? last : sunday
}

/** Days left in the month, counting today. */
export function daysLeftInMonth(today: IsoDate): number {
  return daysInMonth(today) - parseIso(today).d + 1
}

const inMonth = (date: IsoDate, today: IsoDate): boolean => date >= monthStart(today) && date <= monthEnd(today)

// ---------------------------------------------------------------- plan (rules 1-5, 11)

export interface Plan {
  income: number
  fixed: number
  variable: number
  essentials: number
  savings: number
  flexibleAllowance: number
  /** Sum of the limits she has given her flexible categories. */
  flexiblePlanned: number
  /** Flexible limits minus the allowance. Positive means the categories ask for more than is available. */
  flexibleOverAssigned: number
  /** Positive when the plan is short each month (rule 11), otherwise 0. */
  shortfall: number
}

/** Total monthly money in. All income sources count, including support paid by a former partner. */
export function totalIncome(income: readonly IncomeSource[]): number {
  return sumBy(income, (i) => i.amount)
}

export function bucketTotal(categories: readonly Category[], bucket: Bucket): number {
  return sumBy(
    categories.filter((c) => c.bucket === bucket),
    (c) => c.monthlyLimit,
  )
}

export function totalSavings(goals: readonly SavingsGoal[]): number {
  return sumBy(goals, (g) => g.monthlyContribution)
}

export function plan(h: Pick<Household, 'income' | 'categories' | 'goals'>): Plan {
  const income = totalIncome(h.income)
  const fixed = bucketTotal(h.categories, 'fixed')
  const variable = bucketTotal(h.categories, 'variable')
  const essentials = sumMoney([fixed, variable])
  const savings = totalSavings(h.goals)
  const flexibleAllowance = sumMoney([income, -essentials, -savings])
  const flexiblePlanned = bucketTotal(h.categories, 'flexible')
  return {
    income,
    fixed,
    variable,
    essentials,
    savings,
    flexibleAllowance,
    flexiblePlanned,
    flexibleOverAssigned: sumMoney([flexiblePlanned, -flexibleAllowance]),
    shortfall: flexibleAllowance < 0 ? -flexibleAllowance : 0,
  }
}

export interface ShortfallWarning {
  shortfall: number
  income: number
  essentials: number
  savings: number
}

/** Data for the rule-11 warning, or null when the plan balances. Wording lives in `planShortfallMessage`. */
export function shortfallWarning(p: Plan): ShortfallWarning | null {
  if (p.shortfall <= 0) return null
  return { shortfall: p.shortfall, income: p.income, essentials: p.essentials, savings: p.savings }
}

export function planShortfallMessage(w: ShortfallWarning, fmt: (n: number) => string): string {
  return (
    `Your plan is ${fmt(w.shortfall)} short each month. ` +
    `Money in: ${fmt(w.income)}. Bills and essentials: ${fmt(w.essentials)}. Saving: ${fmt(w.savings)}. ` +
    `More is going out than coming in. Lowering savings for now is a fine first step.`
  )
}

/** Weekly flexible budget (rule 6): max(0, allowance) x 12 / 52, to the cent. */
export function weeklyBudget(flexibleAllowance: number): number {
  return fromCents(Math.round((Math.max(0, toCents(flexibleAllowance)) * 12) / 52))
}

// ---------------------------------------------------------------- spending (rules 5-7)

export interface CategorySpending {
  categoryId: string
  bucket: Bucket
  limit: number
  spent: number
  /** limit - spent. Negative when over. */
  left: number
  /** For variable categories: the part past the limit, which comes out of flexible money (rule 7). */
  overspill: number
}

/** A dated amount that counts against flexible money. */
interface FlexibleCharge {
  date: IsoDate
  amount: number
}

/**
 * Flexible-money charges for the month: every flexible transaction, plus the
 * part of each variable transaction that pushed its category past its limit.
 * The overspill is dated to the transaction that caused it, so it lands in the
 * right week. Each dollar is counted exactly once.
 */
function flexibleCharges(categories: readonly Category[], monthTx: readonly Transaction[]): FlexibleCharge[] {
  const byId = new Map(categories.map((c) => [c.id, c]))
  const charges: FlexibleCharge[] = []
  const runningVariable = new Map<string, number>() // cents spent so far, per variable category

  const ordered = [...monthTx].sort((a, b) => a.spentOn.localeCompare(b.spentOn) || a.id.localeCompare(b.id))
  for (const t of ordered) {
    const c = byId.get(t.categoryId)
    if (!c) continue
    if (c.bucket === 'flexible') {
      charges.push({ date: t.spentOn, amount: t.amount })
    } else if (c.bucket === 'variable') {
      const limit = toCents(c.monthlyLimit)
      const before = runningVariable.get(c.id) ?? 0
      const after = before + toCents(t.amount)
      runningVariable.set(c.id, after)
      const spill = Math.max(0, after - Math.max(before, limit))
      if (spill > 0) charges.push({ date: t.spentOn, amount: fromCents(spill) })
    }
  }
  return charges
}

export interface MonthSpending {
  plan: Plan
  categories: CategorySpending[]
  /** Flexible-category spending plus variable overspill, this month. */
  flexibleSpent: number
  /** Headline number: flexibleAllowance - flexibleSpent (rule 5). */
  leftThisMonth: number
  weekly: number
  weekStart: IsoDate
  weekSpent: number
  /** weekly - weekSpent, never more than leftThisMonth (rule 6). */
  leftThisWeek: number
}

export function monthTransactions(transactions: readonly Transaction[], today: IsoDate): Transaction[] {
  return transactions.filter((t) => inMonth(t.spentOn, today))
}

export function monthSpending(h: Household, today: IsoDate): MonthSpending {
  const p = plan(h)
  const tx = monthTransactions(h.transactions, today)

  const categories: CategorySpending[] = h.categories.map((c) => {
    const spent = sumBy(
      tx.filter((t) => t.categoryId === c.id),
      (t) => t.amount,
    )
    const left = sumMoney([c.monthlyLimit, -spent])
    return {
      categoryId: c.id,
      bucket: c.bucket,
      limit: c.monthlyLimit,
      spent,
      left,
      overspill: c.bucket === 'variable' && left < 0 ? -left : 0,
    }
  })

  const charges = flexibleCharges(h.categories, tx)
  const flexibleSpent = sumBy(charges, (x) => x.amount)
  const leftThisMonth = sumMoney([p.flexibleAllowance, -flexibleSpent])

  const start = weekStart(today)
  const weekSpent = sumBy(
    charges.filter((x) => x.date >= start && x.date <= today),
    (x) => x.amount,
  )
  const weekly = weeklyBudget(p.flexibleAllowance)
  const leftThisWeek = Math.min(sumMoney([weekly, -weekSpent]), leftThisMonth)

  return { plan: p, categories, flexibleSpent, leftThisMonth, weekly, weekStart: start, weekSpent, leftThisWeek }
}

export type PaceStatus = 'ok' | 'ahead' | 'over'

/**
 * How this week is going, for Home's headline. over: she has spent more than this
 * week's share. tight: under 20% of the week's share is left. Otherwise on_track.
 */
export type WeekMood = 'on_track' | 'tight' | 'over'
export function weekMood(s: Pick<MonthSpending, 'weekly' | 'weekSpent' | 'leftThisWeek'>): WeekMood {
  if (toCents(s.weekSpent) > toCents(s.weekly)) return 'over'
  if (toCents(s.leftThisWeek) * 5 < toCents(s.weekly) || s.leftThisWeek <= 0) return 'tight'
  return 'on_track'
}

/** Where even spending would be today, as a share of the month (0-1). */
export function evenPace(today: IsoDate): number {
  return parseIso(today).d / daysInMonth(today)
}

/** On track / ahead of pace / over, for a category progress bar. "Ahead" allows 8 points of slack. */
export function paceStatus(spent: number, limit: number, today: IsoDate): PaceStatus {
  if (spent > limit) return 'over'
  if (limit > 0 && spent / limit > evenPace(today) + 0.08) return 'ahead'
  return 'ok'
}

/** Under this share of the budget left counts as "almost used up". */
export const CLOSE_SHARE = 0.2

export type SpendState = 'ok' | 'close' | 'spent' | 'over'

export interface SpendStatus {
  /** Which number tells the story: the month when it's used up or over, otherwise this week. */
  scope: 'week' | 'month'
  state: SpendState
  /** What's left in that scope, never below 0. */
  left: number
  /** How far past it she went, or 0. */
  overBy: number
  /** The budget for that scope: the weekly budget, or the month's flexible money. */
  budget: number
  /** How the month itself stands, even when the week tells the story. */
  month: SpendState
}

function stateOf(left: number, budget: number): SpendState {
  const l = toCents(left)
  if (l < 0) return 'over'
  if (l === 0) return 'spent'
  if (l < toCents(budget) * CLOSE_SHARE) return 'close'
  return 'ok'
}

/**
 * Where her spending money stands, for Home and My month. The month comes first: once the
 * month's flexible money is used up or over, that's the story, not the week. Otherwise the
 * week: over its share, used up, almost used up (under 20% left) or fine. A plan that is
 * short each month (rule 11) has its own warning, so this only looks at spending.
 */
export function spendStatus(s: Pick<MonthSpending, 'plan' | 'leftThisMonth' | 'weekly' | 'weekSpent' | 'leftThisWeek'>): SpendStatus {
  const allowance = Math.max(0, s.plan.flexibleAllowance)
  const month = stateOf(s.leftThisMonth, allowance)
  if (month === 'over' || month === 'spent') return { scope: 'month', state: month, left: Math.max(0, s.leftThisMonth), overBy: Math.max(0, -s.leftThisMonth), budget: allowance, month }
  const weekLeft = sumMoney([s.weekly, -s.weekSpent])
  const week = stateOf(weekLeft, s.weekly)
  // When the month has less left than the week's share, the month's number is the honest one.
  const left = Math.min(Math.max(0, weekLeft), s.leftThisMonth)
  return { scope: 'week', state: week === 'ok' && month === 'close' ? 'close' : week, left, overBy: Math.max(0, -weekLeft), budget: s.weekly, month }
}

export interface OverspendCause {
  categoryId: string
  bucket: Bucket
  spent: number
  limit: number
  /** Past its own budget: flexible categories by their limit, groceries or transport by their overspill. */
  overBy: number
}

export interface OverspendCauses {
  /** Categories past their own budget, most over first. */
  categories: OverspendCause[]
  /** Her everyday choices ask for more than the flexible money there is (their limits add up to more). */
  planOverBy: number
  /** The biggest flexible payments this month, to check they're right (a bill or a transfer counted by mistake). */
  biggest: Transaction[]
}

/** Why the month's flexible money ran low or over: which budgets went past their limit, and the biggest payments. */
export function overspendCauses(h: Household, today: IsoDate, n = 3): OverspendCauses {
  const s = monthSpending(h, today)
  const categories = s.categories
    .map((c) => ({ categoryId: c.categoryId, bucket: c.bucket, spent: c.spent, limit: c.limit, overBy: c.bucket === 'variable' ? c.overspill : c.bucket === 'flexible' ? Math.max(0, sumMoney([c.spent, -c.limit])) : 0 }))
    .filter((c) => c.overBy > 0)
    .sort((a, b) => b.overBy - a.overBy)
  const flexIds = new Set(h.categories.filter((c) => c.bucket === 'flexible').map((c) => c.id))
  const biggest = monthTransactions(h.transactions, today)
    .filter((t) => flexIds.has(t.categoryId))
    .sort((a, b) => b.amount - a.amount || b.spentOn.localeCompare(a.spentOn))
    .slice(0, n)
  return { categories, planOverBy: Math.max(0, s.plan.flexibleOverAssigned), biggest }
}

// ---------------------------------------------------------------- ownership (rule 8)

export interface Position {
  /** Assets owned `mine`. */
  assets: number
  /** Debts owned `mine`. */
  debts: number
  /** Her net position: assets - debts, `mine` only. */
  net: number
  /** Joint items: tracked separately, never in `net`. */
  jointAssets: number
  jointDebts: number
  /** Former partner's items: reference only. */
  formerPartnerAssets: number
  formerPartnerDebts: number
}

export function position(h: Pick<Household, 'accounts' | 'debts'>): Position {
  const owned = <T extends { owner: Owner }>(xs: readonly T[], o: Owner) => xs.filter((x) => x.owner === o)
  const assets = sumBy(owned(h.accounts, 'mine'), (a) => a.balance)
  const debts = sumBy(owned(h.debts, 'mine'), (d) => d.balance)
  return {
    assets,
    debts,
    net: sumMoney([assets, -debts]),
    jointAssets: sumBy(owned(h.accounts, 'joint'), (a) => a.balance),
    jointDebts: sumBy(owned(h.debts, 'joint'), (d) => d.balance),
    formerPartnerAssets: sumBy(owned(h.accounts, 'former_partner'), (a) => a.balance),
    formerPartnerDebts: sumBy(owned(h.debts, 'former_partner'), (d) => d.balance),
  }
}

/** Minimums on debts that are hers become the fixed bill "Minimum debt payments" (onboarding step 8). */
export function minimumDebtPayments(debts: readonly Debt[]): number {
  return sumBy(
    debts.filter((d) => d.owner === 'mine'),
    (d) => d.minimumPayment,
  )
}

/** Her own debts with no monthly payment filled in. Until it is, spending money looks higher than it really is (rule 18). */
export function debtsWithoutPayment<T extends Pick<Debt, 'owner' | 'balance' | 'paymentChecked'>>(debts: readonly T[]): T[] {
  return debts.filter((d) => d.owner === 'mine' && d.balance > 0 && d.paymentChecked === false)
}

/** Full amount of a joint bill, for display only (rule 10). Her share stays the limit. */
export function fullBillAmount(herShare: number, splitPct: number | null | undefined): number {
  if (!splitPct || splitPct <= 0) return herShare
  return roundMoney((herShare * 100) / splitPct)
}

// ---------------------------------------------------------------- goals (rule 9)

/** Months until `remaining` is covered at `monthly` a month. 0 if already there, null if no monthly amount. */
export function monthsToReach(remaining: number, monthly: number): number | null {
  if (remaining <= 0) return 0
  if (monthly <= 0) return null
  return Math.ceil(toCents(remaining) / toCents(monthly))
}

export interface EmergencyFund {
  /** Her own target if she set one, otherwise the automatic one (3 x essentials). */
  target: number
  /** 3 x essentials. */
  automaticTarget: number
  /** True when she chose her own target. */
  customTarget: boolean
  /** Balances of `savings` accounts owned `mine`. */
  current: number
  remaining: number
  monthly: number
  /** 0 when reached, null when no monthly amount is set. */
  monthsToTarget: number | null
  /** 0-1, capped at 1. */
  progress: number
  reached: boolean
}

export function emergencyFund(h: Pick<Household, 'income' | 'categories' | 'goals' | 'accounts'>): EmergencyFund {
  const { essentials } = plan(h)
  const automaticTarget = fromCents(toCents(essentials) * 3)
  const goal = h.goals.find((g) => g.isEmergencyFund)
  // Rule 9, with her say: a target she typed in wins; otherwise 3 months of essentials.
  const custom = goal?.targetAmount != null && goal.targetAmount > 0 ? roundMoney(goal.targetAmount) : null
  const target = custom ?? automaticTarget
  const current = sumBy(
    h.accounts.filter((a) => a.owner === 'mine' && a.type === 'savings'),
    (a) => a.balance,
  )
  const remaining = Math.max(0, sumMoney([target, -current]))
  const monthly = goal?.monthlyContribution ?? 0
  return {
    target,
    automaticTarget,
    customTarget: custom !== null,
    current,
    remaining,
    monthly,
    monthsToTarget: monthsToReach(remaining, monthly),
    progress: target > 0 ? Math.min(1, current / target) : 1,
    reached: current >= target,
  }
}

export interface GoalProgress {
  id: string
  target: number
  current: number
  remaining: number
  monthsToTarget: number | null
  progress: number
  reached: boolean
}

/** Progress for a custom (non-emergency) goal. */
export function goalProgress(g: SavingsGoal): GoalProgress {
  const target = g.targetAmount ?? 0
  const remaining = Math.max(0, sumMoney([target, -g.currentAmount]))
  return {
    id: g.id,
    target,
    current: g.currentAmount,
    remaining,
    monthsToTarget: monthsToReach(remaining, g.monthlyContribution),
    progress: target > 0 ? Math.min(1, g.currentAmount / target) : 1,
    reached: g.currentAmount >= target,
  }
}

// ---------------------------------------------------------------- afford check

export type AffordVerdict =
  | 'enter_amount'
  /** Fits this week, the month and the category. */
  | 'fits'
  /** Fits the month, but more than this week's share. */
  | 'over_week'
  /** Fits, but takes the category past its plan. */
  | 'over_category'
  /** Flexible money doesn't cover it; the rest would come from savings. */
  | 'dips_into_savings'
  /** No money is coming in, so it comes out of her own money: see `own`. */
  | 'no_income'

export interface BeforeAfter {
  before: number
  after: number
}

export interface AffordResult {
  verdict: AffordVerdict
  amount: number
  categoryId: string
  /** How much of the amount comes out of flexible money. */
  flexibleHit: number
  /** How much flexible money can't cover, and would come from savings. */
  fromSavings: number
  week: BeforeAfter
  month: BeforeAfter
  category: BeforeAfter
  /**
   * How many weeks later the safety cushion would be reached.
   * 0 = no change. null = it would use savings, but there's no monthly amount to measure a delay against.
   */
  emergencyDelayWeeks: number | null
  daysLeftInMonth: number
  /** Only when nothing is coming in: her own checking and savings, and the whole months of costs they cover (null without costs). */
  own: { before: number; after: number; monthsAfter: number | null } | null
}

const WEEKS_PER_MONTH = 52 / 12

/**
 * "Can I afford it?" for a flexible or variable category.
 * Variable spending only touches flexible money once the category is past its limit (rule 7).
 */
export function affordCheck(h: Household, today: IsoDate, amount: number, categoryId: string): AffordResult {
  const category = h.categories.find((c) => c.id === categoryId)
  if (!category) throw new RangeError(`Unknown category "${categoryId}"`)
  if (category.bucket === 'fixed') throw new RangeError('The afford check is for flexible and variable categories')

  const s = monthSpending(h, today)
  const cs = s.categories.find((c) => c.categoryId === categoryId)
  const categoryLeft = cs ? cs.left : category.monthlyLimit
  const amt = Math.max(0, roundMoney(amount))

  const flexibleHit =
    category.bucket === 'flexible' ? amt : Math.max(0, sumMoney([amt, -Math.max(categoryLeft, 0)]))
  const fromSavings = Math.max(0, sumMoney([flexibleHit, -Math.max(s.leftThisMonth, 0)]))

  const week = { before: s.leftThisWeek, after: sumMoney([s.leftThisWeek, -flexibleHit]) }
  const month = { before: s.leftThisMonth, after: sumMoney([s.leftThisMonth, -flexibleHit]) }
  const cat = { before: categoryLeft, after: sumMoney([categoryLeft, -amt]) }

  const efMonthly = h.goals.find((g) => g.isEmergencyFund)?.monthlyContribution ?? 0
  const emergencyDelayWeeks =
    fromSavings <= 0 ? 0 : efMonthly > 0 ? Math.max(1, Math.round((fromSavings / efMonthly) * WEEKS_PER_MONTH)) : null

  let verdict: AffordVerdict
  if (amt <= 0) verdict = 'enter_amount'
  else if (s.plan.income <= 0) verdict = 'no_income'
  else if (fromSavings > 0) verdict = 'dips_into_savings'
  else if (week.after < 0) verdict = 'over_week'
  else if (cat.after < 0) verdict = 'over_category'
  else verdict = 'fits'

  const money = ownSpendable(h.accounts)
  const ownAfter = sumMoney([money, -amt])
  const own =
    s.plan.income > 0 ? null : { before: money, after: ownAfter, monthsAfter: s.plan.essentials > 0 ? Math.max(0, Math.floor(toCents(ownAfter) / toCents(s.plan.essentials))) : null }

  return {
    verdict,
    amount: amt,
    categoryId,
    flexibleHit,
    fromSavings,
    week,
    month,
    category: cat,
    emergencyDelayWeeks,
    daysLeftInMonth: daysLeftInMonth(today),
    own,
  }
}

// ---------------------------------------------------------------- onboarding defaults

export interface FlexibleSplit {
  name: string
  monthlyLimit: number
}

/**
 * Starting flexible categories from the allowance (SPEC onboarding):
 * Dining out 25%, Kids' activities 20% (if children), Clothing 15%, Personal care 15%, Fun and hobbies 10%,
 * Gifts & other the remainder. Whole dollars; the remainder absorbs rounding so the
 * categories add up to the allowance exactly.
 */
export function defaultFlexibleCategories(flexibleAllowance: number, hasChildren: boolean): FlexibleSplit[] {
  const total = Math.max(0, Math.floor(flexibleAllowance))
  const shares: [string, number][] = [
    ['Dining out', 0.25],
    ...(hasChildren ? ([["Kids' activities", 0.2]] as [string, number][]) : []),
    ['Clothing', 0.15],
    ['Personal care', 0.15],
    ['Fun and hobbies', 0.1],
  ]
  const out = shares.map(([name, pct]) => ({ name, monthlyLimit: Math.floor(total * pct) }))
  const used = out.reduce((t, c) => t + c.monthlyLimit, 0)
  out.push({ name: 'Gifts & other', monthlyLimit: total - used })
  return out
}

// ---------------------------------------------------------------- calendar: bills and support

/** The next date on or after `today` that falls on `day` of a month (days are 1-28, so every month has one). */
export function nextOnDay(day: number, today: IsoDate): IsoDate {
  const t = parseIso(today)
  if (day >= t.d) return toIso({ y: t.y, m: t.m, d: day })
  return t.m === 12 ? toIso({ y: t.y + 1, m: 1, d: day }) : toIso({ y: t.y, m: t.m + 1, d: day })
}

/** Whole days from `from` to `to`. */
export function daysBetween(from: IsoDate, to: IsoDate): number {
  return Math.round((utc(to).getTime() - utc(from).getTime()) / 86_400_000)
}

/** The monthly amount for pay that arrives weekly (52 a year) or every two weeks (26 a year). */
export function monthlyFromPay(amount: number, every: PayEvery): number {
  return every === 'monthly' ? roundMoney(amount) : fromCents(Math.round((toCents(amount) * (every === 'weekly' ? 52 : 26)) / 12))
}

/**
 * What arrives from this source on a date, or 0. Weekly and two-weekly pay counts from
 * a pay day she gave; until she gives one, the monthly amount lands on its monthly day.
 */
export function payOn(i: IncomeSource, date: IsoDate): number {
  const step = i.payEvery === 'weekly' ? 7 : i.payEvery === 'two_weeks' ? 14 : 0
  if (step && i.nextPayOn && i.payAmount) return daysBetween(i.nextPayOn, date) % step === 0 ? i.payAmount : 0
  return (i.payDay ?? 1) === parseIso(date).d ? i.amount : 0
}

/** The monthly amount to set aside for a bill that comes every few months or once a year. */
export function monthlyFromBill(amount: number, everyMonths: number): number {
  return fromCents(Math.round(toCents(amount) / Math.max(1, everyMonths)))
}

type BillTiming = Pick<Category, 'monthlyLimit' | 'dueDay' | 'everyMonths' | 'billAmount' | 'nextDueOn'>
const notMonthly = (c: BillTiming) => (c.everyMonths ?? 1) > 1

/** The date a bill is due in the month of `date`, or null if it isn't due that month (or the date isn't known). */
export function billDueIn(c: BillTiming, date: IsoDate): IsoDate | null {
  if (!notMonthly(c)) return c.dueDay ? dueDateIn(monthStart(date), c.dueDay) : null
  if (!c.nextDueOn) return null
  const a = parseIso(c.nextDueOn)
  const t = parseIso(date)
  if ((t.y * 12 + t.m - (a.y * 12 + a.m)) % c.everyMonths! !== 0) return null
  return toIso({ y: t.y, m: t.m, d: Math.min(a.d, daysInMonth(date)) })
}

/** The next date a bill is due, today or later. Null when the date isn't known. */
export function nextBillDate(c: BillTiming, today: IsoDate): IsoDate | null {
  for (let i = 0; i <= (c.everyMonths ?? 1); i++) {
    const on = billDueIn(c, addMonths(monthStart(today), i))
    if (on && on >= today) return on
  }
  return null
}

/** What she pays when the bill comes: the whole bill, not the monthly share of it. */
export const billPayment = (c: BillTiming): number => (notMonthly(c) && c.nextDueOn && c.billAmount ? c.billAmount : c.monthlyLimit)

/** What leaves for this bill on a date, or 0. A bill whose date isn't known yet is spread: its monthly amount each month. */
export function billOn(c: BillTiming, date: IsoDate): number {
  if (notMonthly(c) && c.nextDueOn && c.billAmount) return billDueIn(c, date) === date ? c.billAmount : 0
  return (c.dueDay ?? 1) === parseIso(date).d ? c.monthlyLimit : 0
}

export interface UpcomingItem {
  kind: 'bill' | 'incoming'
  id: string
  name: string
  amount: number
  date: IsoDate
  daysAway: number
  owner: Owner
  /** False while the day is only a guess from setup. */
  dayChecked: boolean
  /** Bills: months between payments (1: every month). */
  everyMonths: number
}

/** Fixed bills and incoming support payments due within `withinDays` of today, soonest first. */
export function upcoming(h: Pick<Household, 'categories' | 'income'>, today: IsoDate, withinDays = 30): UpcomingItem[] {
  const items: UpcomingItem[] = []
  for (const c of h.categories) {
    if (c.bucket !== 'fixed' || !c.dueDay || c.monthlyLimit <= 0) continue
    const date = nextBillDate(c, today)
    if (!date) continue
    items.push({ kind: 'bill', id: c.id, name: c.name, amount: billPayment(c), date, daysAway: daysBetween(today, date), owner: c.owner, dayChecked: c.dayChecked !== false, everyMonths: c.everyMonths ?? 1 })
  }
  for (const i of h.income) {
    if (!i.isSupport || i.amount <= 0) continue
    const date = nextOnDay(i.payDay ?? 1, today)
    items.push({ kind: 'incoming', id: i.id, name: i.name, amount: i.amount, date, daysAway: daysBetween(today, date), owner: i.owner, dayChecked: i.dayChecked !== false, everyMonths: 1 })
  }
  return items.filter((x) => x.daysAway <= withinDays).sort((a, b) => a.daysAway - b.daysAway || a.name.localeCompare(b.name))
}

export type SupportState = 'received' | 'expected' | 'late'

/** Whether this month's support payment has arrived, is still to come, or is past its usual day. Never late when the day is a guess. */
export function supportState(payDay: number, today: IsoDate, receivedThisMonth: boolean, dayChecked = true): SupportState {
  if (receivedThisMonth) return 'received'
  if (!dayChecked) return 'expected'
  return parseIso(today).d >= payDay ? 'late' : 'expected'
}

// ---------------------------------------------------------------- shared child costs

export interface ChildCost {
  amount: number
  /** Her share, 0-100. Ignored for repayments. */
  herSharePct: number
  /** For a cost: who paid the bill. For a repayment: who handed the money over. */
  paidBy: 'me' | 'former_partner'
  settled: boolean
  /** A shared cost (default), or money one of them paid the other to settle up. */
  kind?: 'cost' | 'repayment'
}

/**
 * Who owes whom for one shared child cost or repayment.
 * Positive: her former partner owes her. Negative: she owes her former partner. 0 once settled.
 */
export function childCostBalance(c: ChildCost): number {
  if (c.settled) return 0
  const cents = toCents(Math.max(0, c.amount))
  // `0 - x` rather than `-x`, so nothing owed is 0 and never -0.
  if (c.kind === 'repayment') return c.paidBy === 'former_partner' ? 0 - fromCents(cents) : fromCents(cents)
  const pct = Math.min(100, Math.max(0, c.herSharePct))
  return c.paidBy === 'me' ? fromCents(Math.round((cents * (100 - pct)) / 100)) : 0 - fromCents(Math.round((cents * pct) / 100))
}

/** Net of all unsettled shared child costs and repayments, in the same sign as `childCostBalance`. */
export function childCostsNet(costs: readonly ChildCost[]): number {
  return sumBy(costs, childCostBalance)
}

export interface LedgerEntry<T> {
  item: T
  /** This entry's effect on the balance. */
  change: number
  /** Balance after this entry. Positive: owed to her. Negative: she owes. */
  running: number
}

export interface ChildCostLedger<T> {
  /** Oldest first. */
  entries: LedgerEntry<T>[]
  /** Positive: her former partner owes her. Negative: she owes. */
  net: number
  owedToHer: number
  sheOwes: number
}

/** Shared child costs in date order with a running "owed to you / you owe" balance. */
export function childCostLedger<T extends ChildCost & { id: string; date: IsoDate }>(costs: readonly T[]): ChildCostLedger<T> {
  const ordered = [...costs].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))
  let cents = 0
  const entries = ordered.map((item) => {
    const change = childCostBalance(item)
    cents += toCents(change)
    return { item, change, running: fromCents(cents) }
  })
  const net = fromCents(cents)
  return { entries, net, owedToHer: Math.max(0, net), sheOwes: Math.max(0, -net) }
}

// ---------------------------------------------------------------- support payment record

export type SupportStatus = 'received' | 'partial' | 'late' | 'missed'
/** `due`: not due yet this month. `unmarked`: past its due date with nothing recorded. */
export type SupportEntryStatus = SupportStatus | 'due' | 'unmarked'

export interface SupportSource {
  id: string
  name: string
  /** Expected each month. */
  amount: number
  payDay: number
  /** False while she hasn't said which day it's due. Nothing is called late until she has (rule 16). */
  dayChecked?: boolean
  /** First month a payment was expected (any day in that month). */
  since: IsoDate
}

export interface SupportRecord {
  incomeSourceId: string
  /** First day of the month the payment is for. */
  month: IsoDate
  status: SupportStatus
  receivedOn: IsoDate | null
  /** What arrived. Missed means 0. */
  amount: number | null
  /** What was expected that month, kept so a later change to the support amount doesn't rewrite history. */
  expectedAmount: number | null
}

export interface SupportEntry {
  incomeSourceId: string
  month: IsoDate
  dueDate: IsoDate
  /** False when `dueDate` is only a guess, so it must not be shown as fact. */
  dayChecked: boolean
  expected: number
  received: number
  status: SupportEntryStatus
  receivedOn: IsoDate | null
  /** expected - received for months she has recorded; 0 otherwise. Can be negative (catch-up payment). */
  difference: number
}

export interface SupportSummary {
  /** Oldest first, from the first expected month to this month. */
  entries: SupportEntry[]
  /** Expected across the months she has recorded. */
  expectedRecorded: number
  received: number
  /** Unpaid support to date, from her records: never below 0. Catch-up payments count against it. */
  arrears: number
  /** Past-due months with nothing recorded. Not counted in arrears. */
  unmarked: number
  unmarkedAmount: number
}

/** A late payment is one that arrived more than this many days after its due date. */
export const SUPPORT_LATE_GRACE_DAYS = 3
/** At most ten years of monthly entries. */
const MAX_SUPPORT_MONTHS = 120

function addMonths(month: IsoDate, n: number): IsoDate {
  const { y, m } = parseIso(month)
  const total = y * 12 + (m - 1) + n
  return toIso({ y: Math.floor(total / 12), m: (total % 12) + 1, d: 1 })
}

export const dueDateIn = (month: IsoDate, payDay: number): IsoDate => toIso({ ...parseIso(month), d: Math.min(28, Math.max(1, payDay)) })

/** Received, late or partial from what arrived and when. Nothing arrived means missed. Never late when the due day is a guess. */
export function supportStatusFor(expected: number, amount: number, receivedOn: IsoDate | null, dueDate: IsoDate, dayChecked = true): SupportStatus {
  if (toCents(amount) <= 0) return 'missed'
  if (toCents(amount) < toCents(expected)) return 'partial'
  if (dayChecked && receivedOn && daysBetween(dueDate, receivedOn) > SUPPORT_LATE_GRACE_DAYS) return 'late'
  return 'received'
}

/** Every expected monthly support payment for one source, with what she recorded, and the arrears to date. */
export function supportSummary(source: SupportSource, records: readonly SupportRecord[], today: IsoDate): SupportSummary {
  const mine = new Map(records.filter((r) => r.incomeSourceId === source.id).map((r) => [monthStart(r.month), r]))
  const thisMonth = monthStart(today)
  let first = monthStart(source.since)
  if (first > thisMonth) first = thisMonth
  if (addMonths(first, MAX_SUPPORT_MONTHS - 1) < thisMonth) first = addMonths(thisMonth, -(MAX_SUPPORT_MONTHS - 1))

  const dayChecked = source.dayChecked !== false
  const entries: SupportEntry[] = []
  let expectedCents = 0
  let receivedCents = 0
  let unmarked = 0
  let unmarkedCents = 0
  for (let month = first; month <= thisMonth; month = addMonths(month, 1)) {
    const dueDate = dueDateIn(month, source.payDay)
    const r = mine.get(month)
    if (r) {
      const expected = roundMoney(r.expectedAmount ?? source.amount)
      const received = r.status === 'missed' ? 0 : roundMoney(r.amount ?? (r.status === 'partial' ? 0 : expected))
      expectedCents += toCents(expected)
      receivedCents += toCents(received)
      entries.push({ incomeSourceId: source.id, month, dueDate, dayChecked, expected, received, status: r.status, receivedOn: r.receivedOn, difference: sumMoney([expected, -received]) })
    } else {
      const expected = roundMoney(source.amount)
      // Without a real due day, a month is only past once it's over.
      const past = dayChecked ? dueDate < today : month < thisMonth
      if (past) {
        unmarked++
        unmarkedCents += toCents(expected)
      }
      entries.push({ incomeSourceId: source.id, month, dueDate, dayChecked, expected, received: 0, status: past ? 'unmarked' : 'due', receivedOn: null, difference: 0 })
    }
  }
  return {
    entries,
    expectedRecorded: fromCents(expectedCents),
    received: fromCents(receivedCents),
    arrears: fromCents(Math.max(0, expectedCents - receivedCents)),
    unmarked,
    unmarkedAmount: fromCents(unmarkedCents),
  }
}

/** Has this month's support payment been recorded? */
export function supportRecordedThisMonth(sourceId: string, records: readonly SupportRecord[], today: IsoDate): SupportRecord | null {
  const month = monthStart(today)
  return records.find((r) => r.incomeSourceId === sourceId && monthStart(r.month) === month) ?? null
}

export interface Deposit {
  id: string
  /** Money in, as a positive amount. */
  amount: number
  postedOn: IsoDate
}

export interface SupportMatch {
  depositId: string
  incomeSourceId: string
  month: IsoDate
  dueDate: IsoDate
  expected: number
  amount: number
  postedOn: IsoDate
  /** Days after (positive) or before (negative) the due date. */
  daysFromDue: number
  /** What recording it would mark the month as. */
  status: SupportStatus
}

/** How close to the expected amount a deposit must be (10% either way). */
export const SUPPORT_MATCH_TOLERANCE = 0.1
/** How many days either side of the due date a deposit can land. */
export const SUPPORT_MATCH_WINDOW_DAYS = 7

/**
 * Deposits that look like a support payment: within 10% of the expected amount and
 * within a week of the due date (any day that month when the due day isn't known), for a month with nothing recorded yet. Each deposit
 * and each month is suggested at most once, closest amount (then closest date) first.
 */
export function matchSupportDeposits(sources: readonly SupportSource[], records: readonly SupportRecord[], deposits: readonly Deposit[], today: IsoDate): SupportMatch[] {
  const candidates: (SupportMatch & { amountGap: number })[] = []
  for (const s of sources) {
    if (s.amount <= 0) continue
    const open = supportSummary(s, records, today).entries.filter((e) => e.status === 'due' || e.status === 'unmarked')
    // The window can reach into next month's due date from late in this month.
    const next = addMonths(monthStart(today), 1)
    const nextRecorded = records.some((r) => r.incomeSourceId === s.id && monthStart(r.month) === next)
    if (!nextRecorded) open.push({ incomeSourceId: s.id, month: next, dueDate: dueDateIn(next, s.payDay), dayChecked: s.dayChecked !== false, expected: roundMoney(s.amount), received: 0, status: 'due', receivedOn: null, difference: 0 })
    for (const e of open) {
      const expected = toCents(e.expected)
      for (const d of deposits) {
        const amount = toCents(d.amount)
        if (amount <= 0 || d.postedOn > today) continue
        const amountGap = Math.abs(amount - expected)
        if (amountGap > Math.round(expected * SUPPORT_MATCH_TOLERANCE)) continue
        const daysFromDue = daysBetween(e.dueDate, d.postedOn)
        if (e.dayChecked ? Math.abs(daysFromDue) > SUPPORT_MATCH_WINDOW_DAYS : monthStart(d.postedOn) !== e.month) continue
        candidates.push({
          depositId: d.id,
          incomeSourceId: s.id,
          month: e.month,
          dueDate: e.dueDate,
          expected: e.expected,
          amount: fromCents(amount),
          postedOn: d.postedOn,
          daysFromDue,
          status: supportStatusFor(e.expected, fromCents(amount), d.postedOn, e.dueDate),
          amountGap,
        })
      }
    }
  }
  candidates.sort((a, b) => a.amountGap - b.amountGap || Math.abs(a.daysFromDue) - Math.abs(b.daysFromDue) || a.depositId.localeCompare(b.depositId))
  const usedDeposits = new Set<string>()
  const usedMonths = new Set<string>()
  const out: SupportMatch[] = []
  for (const c of candidates) {
    const monthKey = `${c.incomeSourceId}|${c.month}`
    if (usedDeposits.has(c.depositId) || usedMonths.has(monthKey)) continue
    usedDeposits.add(c.depositId)
    usedMonths.add(monthKey)
    out.push({ depositId: c.depositId, incomeSourceId: c.incomeSourceId, month: c.month, dueDate: c.dueDate, expected: c.expected, amount: c.amount, postedOn: c.postedOn, daysFromDue: c.daysFromDue, status: c.status })
  }
  return out.sort((a, b) => a.postedOn.localeCompare(b.postedOn))
}

// ---------------------------------------------------------------- arrangements

export type ArrangementPayer = 'me' | 'former_partner' | 'split'

export interface Arrangement {
  id: string
  title: string
  payer: ArrangementPayer
  /** Her share when split, 0-100. */
  herSharePct: number
  categoryId: string | null
  debtId: string | null
  startDate: IsoDate
}

export interface ArrangementPayment {
  arrangementId: string
  month: IsoDate
}

/**
 * `not_started`: starts later. `none`: nothing to check (she pays, or it isn't linked to a bill or debt).
 * `paid`: a payment is recorded this month. `due`: not due yet. `missing`: her former partner agreed to pay, and nothing shows this month.
 */
export type ArrangementState = 'not_started' | 'none' | 'paid' | 'due' | 'missing'

export interface ArrangementCheck {
  id: string
  state: ArrangementState
  /** The linked bill's due date this month, if it has one. */
  dueDate: IsoDate | null
  /** False when the linked bill's due day is only a guess: no date is shown and no reminder sent. */
  dayChecked: boolean
  /** Months between payments of the linked bill (1: every month). */
  everyMonths: number
  /** The linked bill's amount or the debt's minimum payment. */
  amount: number | null
  /** Her part of `amount`, from who pays. */
  herPart: number | null
  linkedName: string | null
}

/**
 * Checks each arrangement this month. Bills and debts her former partner agreed to pay
 * are flagged when no payment shows: no spending recorded in the linked bill this month
 * and no "paid" mark from her. Without a due day (or with a guessed one), a missing payment is
 * flagged straight away. A bill that isn't due this month is "due" with its next date.
 */
export function arrangementChecks(h: Pick<Household, 'categories' | 'debts' | 'transactions'>, arrangements: readonly Arrangement[], payments: readonly ArrangementPayment[], today: IsoDate): ArrangementCheck[] {
  const month = monthStart(today)
  const tx = monthTransactions(h.transactions, today)
  return arrangements.map((a) => {
    const cat = a.categoryId ? h.categories.find((c) => c.id === a.categoryId) : undefined
    const debt = a.debtId ? h.debts.find((d) => d.id === a.debtId) : undefined
    const amount = cat ? billPayment(cat) : debt && debt.paymentChecked !== false ? debt.minimumPayment : null
    const pct = a.payer === 'me' ? 100 : a.payer === 'former_partner' ? 0 : Math.min(100, Math.max(0, a.herSharePct))
    const herPart = amount === null ? null : fromCents(Math.round((toCents(amount) * pct) / 100))
    const dayChecked = cat?.dayChecked !== false
    const everyMonths = cat?.nextDueOn ? (cat.everyMonths ?? 1) : 1
    const dueDate = cat && dayChecked ? (billDueIn(cat, month) ?? nextBillDate(cat, today)) : null
    const base = { id: a.id, dueDate, dayChecked, everyMonths, amount, herPart, linkedName: cat?.name ?? debt?.name ?? null }
    if (a.startDate > today) return { ...base, state: 'not_started' as const }
    // A bill that isn't monthly, with no date yet: there's no month to check.
    if (a.payer !== 'former_partner' || (!cat && !debt) || (cat && notMonthly(cat) && !cat.nextDueOn)) return { ...base, state: 'none' as const }
    const paid = payments.some((p) => p.arrangementId === a.id && monthStart(p.month) === month) || (!!cat && tx.some((t) => t.categoryId === cat.id))
    if (paid) return { ...base, state: 'paid' as const }
    if (dueDate && today < dueDate) return { ...base, state: 'due' as const }
    return { ...base, state: 'missing' as const }
  })
}

// ---------------------------------------------------------------- look ahead (free)

export function addDays(iso: IsoDate, n: number): IsoDate {
  const d = utc(iso)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

export interface LookAheadEvent {
  date: IsoDate
  kind: 'income' | 'support' | 'bill' | 'saving'
  name: string
  /** Positive = money in, negative = money out. */
  amount: number
}

export interface LookAheadWeek {
  /** Monday. */
  start: IsoDate
  end: IsoDate
  moneyIn: number
  bills: number
  /** Groceries, transport and flexible spending, at her planned pace. */
  everyday: number
  saving: number
  /** Projected balance at the end of the week. */
  endBalance: number
  /** Lowest projected balance during the week. */
  lowest: number
  /** True when the balance is projected to go below 0 at some point this week. */
  tight: boolean
  events: LookAheadEvent[]
}

export interface LookAhead {
  startBalance: number
  weeks: LookAheadWeek[]
  /** First day the projected balance goes below 0, if it does. */
  firstShortDate: IsoDate | null
  lowest: number
  /** The day the balance is lowest (the first, if it ties). */
  lowestDate: IsoDate
  /** The projected balance at the end of each day, and that day's everyday spending. */
  days: { date: IsoDate; balance: number; everyday: number }[]
}

/**
 * The next ~3 months, week by week: pay and support arriving, bills on their due days,
 * savings moved on the 1st, and everyday spending (essentials plus flexible) spread
 * evenly at her planned pace. Starts from the balance she has now (usually her own
 * checking accounts). A projection from her plan, not a promise.
 */
export function lookAhead(h: Pick<Household, 'income' | 'categories' | 'goals' | 'transactions'>, today: IsoDate, startBalance: number, days = 91): LookAhead {
  const p = plan(h)
  const s = monthSpending({ ...h, accounts: [], debts: [] }, today)
  const end = addDays(today, days - 1)
  const events: LookAheadEvent[] = []
  for (let d = today; d <= end; d = addDays(d, 1)) {
    const day = parseIso(d).d
    for (const i of h.income) {
      const amount = payOn(i, d)
      if (amount > 0) events.push({ date: d, kind: i.isSupport ? 'support' : 'income', name: i.name, amount })
    }
    for (const c of h.categories) if (c.bucket === 'fixed' && c.monthlyLimit > 0 && billOn(c, d) > 0) events.push({ date: d, kind: 'bill', name: c.name, amount: -billOn(c, d) })
    if (day === 1 && d !== today && p.savings > 0) events.push({ date: d, kind: 'saving', name: 'Savings', amount: -p.savings })
  }
  // Everyday spending per day: this month, what's left of her plan over the days left; later months, the full plan spread evenly.
  const variableLeft = sumMoney(s.categories.filter((c) => c.bucket === 'variable').map((c) => Math.max(0, c.left)))
  const thisMonthDaily = toCents(sumMoney([variableLeft, Math.max(0, s.leftThisMonth)])) / daysLeftInMonth(today)
  const daily = (d: IsoDate) => (monthStart(d) === monthStart(today) ? thisMonthDaily : toCents(sumMoney([p.variable, Math.max(0, p.flexibleAllowance)])) / daysInMonth(d))

  let balance = toCents(startBalance)
  let lowestAll = balance
  let firstShort: IsoDate | null = null
  let lowestDate = today
  const dayList: LookAhead['days'] = []
  const weeks: LookAheadWeek[] = []
  let week: LookAheadWeek | null = null
  let everydayCarry = 0 // fractions of a cent carried between days, so totals stay exact
  for (let d = today; d <= end; d = addDays(d, 1)) {
    if (!week || mondayOf(d) !== week.start) {
      week = { start: mondayOf(d), end: addDays(mondayOf(d), 6), moneyIn: 0, bills: 0, everyday: 0, saving: 0, endBalance: 0, lowest: fromCents(balance), tight: false, events: [] }
      weeks.push(week)
    }
    const todays = events.filter((e) => e.date === d)
    for (const e of todays) {
      balance += toCents(e.amount)
      if (e.kind === 'bill') week.bills = sumMoney([week.bills, -e.amount])
      else if (e.kind === 'saving') week.saving = sumMoney([week.saving, -e.amount])
      else week.moneyIn = sumMoney([week.moneyIn, e.amount])
      week.events.push(e)
    }
    const exact = daily(d) + everydayCarry
    const cents = Math.round(exact)
    everydayCarry = exact - cents
    balance -= cents
    week.everyday = fromCents(toCents(week.everyday) + cents)
    week.lowest = Math.min(week.lowest, fromCents(balance))
    week.endBalance = fromCents(balance)
    if (balance < 0) {
      week.tight = true
      firstShort ??= d
    }
    if (balance < lowestAll) lowestDate = d
    lowestAll = Math.min(lowestAll, balance)
    dayList.push({ date: d, balance: fromCents(balance), everyday: fromCents(cents) })
  }
  return { startBalance: fromCents(toCents(startBalance)), weeks, firstShortDate: firstShort, lowest: fromCents(lowestAll), lowestDate, days: dayList }
}

/** ok: enough. careful: above 0, but less than a usual week of everyday spending left. short: below 0. */
export type WeekLevel = 'ok' | 'careful' | 'short'

export interface OutlookWeek {
  /** The first day shown: Monday, or today in the first week. */
  from: IsoDate
  to: IsoDate
  level: WeekLevel
  /** The least she has at the end of any day this week, and that day. */
  lowest: number
  lowestOn: IsoDate
  week: LookAheadWeek
}

export interface Outlook {
  level: WeekLevel
  weeks: OutlookWeek[]
  /** The weeks that aren't ok, in order. */
  tight: OutlookWeek[]
  /** The weeks grouped by the month they start in. */
  months: { month: IsoDate; level: WeekLevel; weeks: OutlookWeek[] }[]
  /** First day below 0, if there is one. */
  shortOn: IsoDate | null
  /** The last day it looks at. */
  until: IsoDate
}

const worst = (levels: WeekLevel[]): WeekLevel => (levels.includes('short') ? 'short' : levels.includes('careful') ? 'careful' : 'ok')

/** Which weeks and months look tight: the one question Plan ahead answers. */
export function outlook(la: LookAhead, h: Pick<Household, 'income' | 'categories' | 'goals' | 'transactions'>): Outlook {
  const p = plan(h)
  const usualWeek = weeklyBudget(sumMoney([p.variable, Math.max(0, p.flexibleAllowance)]))
  const weeks = la.weeks.map((week): OutlookWeek => {
    const days = la.days.filter((d) => d.date >= week.start && d.date <= week.end)
    const low = days.reduce((x, d) => (d.balance < x.balance ? d : x))
    return { from: days[0]!.date, to: days.at(-1)!.date, level: low.balance < 0 ? 'short' : low.balance < usualWeek ? 'careful' : 'ok', lowest: low.balance, lowestOn: low.date, week }
  })
  const months = [...new Set(weeks.map((w) => monthStart(w.from)))].map((month) => {
    const own = weeks.filter((w) => monthStart(w.from) === month)
    return { month, level: worst(own.map((w) => w.level)), weeks: own }
  })
  return { level: worst(weeks.map((w) => w.level)), weeks, tight: weeks.filter((w) => w.level !== 'ok'), months, shortOn: la.firstShortDate, until: la.days.at(-1)!.date }
}

export interface TightReason {
  /** How far below 0 it gets. */
  shortBy: number
  /** First day below 0, and the lowest day. */
  shortOn: IsoDate
  lowestOn: IsoDate
  /** What goes out from the last money in (or today) up to the lowest day. */
  from: IsoDate
  /** What she has on that first day, after any money in. */
  startAmount: number
  bills: LookAheadEvent[]
  saving: number
  everyday: number
  /** The next money in after the lowest day. Support only counts once it arrives. */
  nextIn: LookAheadEvent | null
  /** The plan adds up each month, so it's when money comes and goes, not how much. */
  timing: boolean
  /** How many different months go below 0. */
  months: number
  /** Spending this much less each week from today to the lowest day would cover it (whole dollars, rounded up). */
  perWeekLess: number
}

/** Why the look-ahead goes below 0, in figures she can act on. Null when it doesn't. */
export function tightReason(la: LookAhead, h: Pick<Household, 'income' | 'categories' | 'goals' | 'transactions'>, today: IsoDate): TightReason | null {
  if (!la.firstShortDate || la.lowest >= 0) return null
  const events = la.weeks.flatMap((w) => w.events)
  const lowestOn = la.lowestDate
  const lastIn = events.filter((e) => e.amount > 0 && e.date <= lowestOn).at(-1)
  const from = lastIn?.date ?? today
  const inWindow = events.filter((e) => e.date >= from && e.date <= lowestOn)
  const shortBy = -la.lowest
  const weeks = Math.max(1, Math.ceil((daysBetween(today, lowestOn) + 1) / 7))
  const bills = inWindow.filter((e) => e.kind === 'bill').sort((a, b) => a.amount - b.amount)
  const saving = sumMoney(inWindow.filter((e) => e.kind === 'saving').map((e) => -e.amount))
  const everyday = sumMoney(la.days.filter((d) => d.date >= from && d.date <= lowestOn).map((d) => d.everyday))
  return {
    shortBy,
    shortOn: la.firstShortDate,
    lowestOn,
    from,
    startAmount: sumMoney([la.lowest, ...bills.map((b) => -b.amount), saving, everyday]),
    bills,
    saving,
    everyday,
    nextIn: events.find((e) => e.amount > 0 && e.date > lowestOn) ?? null,
    timing: plan(h).flexibleAllowance >= 0,
    months: new Set(la.days.filter((d) => d.balance < 0).map((d) => monthStart(d.date))).size,
    perWeekLess: Math.ceil(shortBy / weeks),
  }
}

/** What she has to start the look-ahead with: her own checking accounts. */
export function spendableBalance(accounts: readonly Account[]): number {
  return sumBy(
    accounts.filter((a) => a.owner === 'mine' && a.type === 'checking'),
    (a) => a.balance,
  )
}

/** Her own checking and savings: what she lives on when nothing is coming in. Never below 0. */
const ownSpendable = (accounts: readonly Account[]): number =>
  Math.max(0, sumBy(accounts.filter((a) => a.owner === 'mine' && (a.type === 'checking' || a.type === 'savings')), (a) => a.balance))

/**
 * When nothing is coming in: the whole months of bills, groceries and transport that
 * her own checking and savings would cover. Null when she has some income or no costs.
 */
export function noIncomeCover(h: Pick<Household, 'income' | 'categories' | 'goals' | 'accounts'>): { money: number; months: number } | null {
  const p = plan(h)
  if (p.income > 0 || p.essentials <= 0) return null
  const money = ownSpendable(h.accounts)
  return { money, months: Math.floor(toCents(money) / toCents(p.essentials)) }
}

// ---------------------------------------------------------------- what if (free)

export interface WhatIfChanges {
  /** Her own monthly income (not support) becomes this. */
  ownIncome?: number | null
  /** Support payments stop. */
  supportStops?: boolean
  /** A fixed bill (for example rent or mortgage) becomes this amount. */
  billChange?: { categoryId: string; amount: number } | null
  /** A new monthly cost, added to fixed bills. */
  newMonthlyCost?: number | null
  /** A one-off amount added to (or taken from) her savings, such as a settlement. */
  oneOff?: number | null
}

export interface WhatIfSide {
  plan: Plan
  weekly: number
  net: number
  emergency: Pick<EmergencyFund, 'target' | 'current' | 'monthsToTarget' | 'reached'>
}

export interface WhatIfResult {
  before: WhatIfSide
  after: WhatIfSide
  /** after - before, for the headline figures. */
  change: { flexibleAllowance: number; weekly: number; net: number; essentials: number; income: number }
}

/** Applies the changes to a copy of her household. Her real data never changes. */
export function applyWhatIf(h: Household, c: WhatIfChanges): Household {
  let income = [...h.income]
  if (c.supportStops) income = income.filter((i) => !i.isSupport)
  if (c.ownIncome != null) {
    const own = income.filter((i) => !i.isSupport)
    const first = own[0]
    const total = sumMoney(own.map((i) => i.amount))
    income = income.filter((i) => i.isSupport)
    if (c.ownIncome > 0) {
      // One source: it keeps arriving as it does now (weekly pay stays weekly), with the new amount.
      const pay = own.length === 1 && total > 0 && first!.payAmount ? { payEvery: first!.payEvery, nextPayOn: first!.nextPayOn, payAmount: roundMoney((first!.payAmount * c.ownIncome) / total) } : {}
      income.push({ id: 'whatif-income', name: 'Income (what if)', amount: roundMoney(c.ownIncome), owner: 'mine', payDay: first?.payDay ?? 1, ...pay })
    }
  }
  let categories = h.categories.map((cat) => (c.billChange && cat.id === c.billChange.categoryId ? { ...cat, monthlyLimit: Math.max(0, roundMoney(c.billChange.amount)), everyMonths: 1 } : cat))
  if (c.newMonthlyCost && c.newMonthlyCost > 0) categories = [...categories, { id: 'whatif-cost', name: 'New cost (what if)', bucket: 'fixed', monthlyLimit: roundMoney(c.newMonthlyCost), dueDay: 1, owner: 'mine' }]
  const accounts = c.oneOff ? [...h.accounts, { id: 'whatif-oneoff', name: 'One-off (what if)', type: 'savings' as const, balance: roundMoney(c.oneOff), owner: 'mine' as const }] : h.accounts
  return { ...h, income, categories, accounts }
}

function side(h: Household): WhatIfSide {
  const p = plan(h)
  const ef = emergencyFund(h)
  return { plan: p, weekly: weeklyBudget(p.flexibleAllowance), net: position(h).net, emergency: { target: ef.target, current: ef.current, monthsToTarget: ef.monthsToTarget, reached: ef.reached } }
}

/** Her plan now, and with the changes, side by side. */
export function whatIf(h: Household, c: WhatIfChanges): WhatIfResult {
  const before = side(h)
  const after = side(applyWhatIf(h, c))
  return {
    before,
    after,
    change: {
      flexibleAllowance: sumMoney([after.plan.flexibleAllowance, -before.plan.flexibleAllowance]),
      weekly: sumMoney([after.weekly, -before.weekly]),
      net: sumMoney([after.net, -before.net]),
      essentials: sumMoney([after.plan.essentials, -before.plan.essentials]),
      income: sumMoney([after.plan.income, -before.plan.income]),
    },
  }
}

// ---------------------------------------------------------------- goals tab (DESIGN.md 4.2)

export type GoalKind = 'feeling_safe' | 'home' | 'kids' | 'freedom' | 'future' | 'other'
export type ContributionSource = 'manual' | 'sunday_leftover' | 'plan'

/** Money she put toward a goal. A note of what she did in her bank: Monelle never moves money. */
export interface Contribution {
  goalId: string
  amount: number
  date: IsoDate
  source: ContributionSource
}

/** Average days in a month, for "ready by" estimates. */
const DAYS_PER_MONTH = 365 / 12

/** Whole calendar months from `from`'s month to `to`'s month (negative if `to` is earlier). */
export function monthsBetween(from: IsoDate, to: IsoDate): number {
  const a = parseIso(from)
  const b = parseIso(to)
  return (b.y - a.y) * 12 + (b.m - a.m)
}

/** The monthly amount of a weekly plan (52 weeks in 12 months). */
export function weeklyToMonthly(weekly: number): number {
  return fromCents(Math.round((toCents(weekly) * 52) / 12))
}

/** The weekly amount of a monthly plan. */
export function monthlyToWeekly(monthly: number): number {
  return fromCents(Math.round((toCents(monthly) * 12) / 52))
}

/** Days until `remaining` is put aside at `perMonth` a month. 0 if already there, null if nothing goes in. */
export function daysToReach(remaining: number, perMonth: number): number | null {
  if (toCents(remaining) <= 0) return 0
  if (toCents(perMonth) <= 0) return null
  return Math.ceil((toCents(remaining) / toCents(perMonth)) * DAYS_PER_MONTH)
}

/** The day `remaining` is put aside at `perMonth` a month, or null if nothing goes in. */
export function readyBy(remaining: number, perMonth: number, today: IsoDate): IsoDate | null {
  const days = daysToReach(remaining, perMonth)
  return days === null ? null : addDays(today, days)
}

export type MilestoneKey = 'first_100' | 'quarter' | 'half' | 'done'
export interface Milestone {
  key: MilestoneKey
  amount: number
  reached: boolean
}

/** The first stop on every goal. */
export const FIRST_STOP = 100

/**
 * Milestones on a goal: the first $100, a quarter, halfway and done. The first $100 is
 * left out when it isn't before the quarter mark (small goals).
 */
export function goalMilestones(current: number, target: number): Milestone[] {
  if (toCents(target) <= 0) return []
  const t = toCents(target)
  const stops: [MilestoneKey, number][] = [
    ['first_100', toCents(FIRST_STOP)],
    ['quarter', Math.round(t / 4)],
    ['half', Math.round(t / 2)],
    ['done', t],
  ]
  const quarter = Math.round(t / 4)
  return stops
    .filter(([key, cents]) => key !== 'first_100' || cents < quarter)
    .map(([key, cents]) => ({ key, amount: fromCents(cents), reached: toCents(current) >= cents }))
}

/** Flexible charges across every month in `h.transactions`. Overspill is worked out within each month. */
function allFlexibleCharges(h: Household): FlexibleCharge[] {
  const months = [...new Set(h.transactions.map((t) => monthStart(t.spentOn)))]
  return months.flatMap((m) => flexibleCharges(h.categories, monthTransactions(h.transactions, m)))
}

export interface WeekLeftover {
  /** Monday. */
  weekStart: IsoDate
  /** Flexible spending that week (with variable overspill, rule 7). */
  spent: number
  /** What was left of the weekly budget, never below 0. */
  leftover: number
}

/**
 * The finished Monday-to-Sunday weeks before this one (newest first, at most `weeks`),
 * with what was left of the weekly flexible budget. Weeks that started before `since`
 * (before she used Monelle) are left out, since there's no spending recorded for them.
 * `h.transactions` must cover those weeks, across months if needed.
 */
export function recentWeeks(h: Household, today: IsoDate, since: IsoDate, weeks = 4): WeekLeftover[] {
  const weekly = weeklyBudget(plan(h).flexibleAllowance)
  const charges = allFlexibleCharges(h)
  const out: WeekLeftover[] = []
  for (let i = 1; i <= weeks; i++) {
    const start = addDays(mondayOf(today), -7 * i)
    if (start < since) break
    const end = addDays(start, 6)
    const spent = sumBy(
      charges.filter((c) => c.date >= start && c.date <= end),
      (c) => c.amount,
    )
    out.push({ weekStart: start, spent, leftover: Math.max(0, sumMoney([weekly, -spent])) })
  }
  return out
}

/** A typical Sunday leftover: the average over recent weeks, or 0 with no finished weeks yet. */
export function typicalLeftover(weeks: readonly WeekLeftover[]): number {
  if (!weeks.length) return 0
  return fromCents(Math.floor(toCents(sumBy(weeks, (w) => w.leftover)) / weeks.length))
}

export interface Streak {
  /** Weeks in a row (Monday to Sunday) with at least one amount added. */
  weeks: number
  /** True when something was added this week already. */
  thisWeek: boolean
}

/**
 * The weekly streak. This week counts once something is added; until then the
 * streak runs to last week, so it only breaks once a whole week passes with nothing.
 */
export function goalStreak(contributions: readonly Pick<Contribution, 'date'>[], today: IsoDate): Streak {
  const weeks = new Set(contributions.filter((c) => c.date <= today).map((c) => mondayOf(c.date)))
  const monday = mondayOf(today)
  const thisWeek = weeks.has(monday)
  let cursor = thisWeek ? monday : addDays(monday, -7)
  let count = 0
  while (weeks.has(cursor)) {
    count++
    cursor = addDays(cursor, -7)
  }
  return { weeks: count, thisWeek }
}

export interface GoalPlanInput {
  current: number
  target: number
  /** Fixed amount each month (a weekly plan is stored as its monthly amount). */
  monthly: number
  /** She adds her Sunday leftovers. */
  sundayLeftovers: boolean
}

export interface GoalOutlook {
  current: number
  target: number
  remaining: number
  /** 0-1, capped at 1. */
  progress: number
  reached: boolean
  /** What goes in each month: the fixed amount plus typical leftovers if she chose them. */
  perMonth: number
  readyBy: IsoDate | null
  milestones: Milestone[]
  next: Milestone | null
  /** When the next milestone is reached at perMonth. */
  nextBy: IsoDate | null
}

/** Everything a goal card shows, from her plan and a typical weekly leftover. */
export function goalOutlook(g: GoalPlanInput, weeklyLeftover: number, today: IsoDate): GoalOutlook {
  const remaining = Math.max(0, sumMoney([g.target, -g.current]))
  const perMonth = sumMoney([g.monthly, g.sundayLeftovers ? weeklyToMonthly(weeklyLeftover) : 0])
  const milestones = goalMilestones(g.current, g.target)
  const next = milestones.find((m) => !m.reached) ?? null
  return {
    current: g.current,
    target: g.target,
    remaining,
    progress: g.target > 0 ? Math.min(1, g.current / g.target) : 1,
    reached: toCents(g.current) >= toCents(g.target),
    perMonth,
    readyBy: readyBy(remaining, perMonth, today),
    milestones,
    next,
    nextBy: next ? readyBy(sumMoney([next.amount, -g.current]), perMonth, today) : null,
  }
}

export interface SoonerIdea {
  key: 'leftovers' | 'plus_10'
  /** What would go in each month with this idea. */
  perMonth: number
  readyBy: IsoDate | null
  /** Months sooner than now, when there's a ready-by date to compare with. */
  monthsSooner: number | null
}

/** "Get there sooner": add Sunday leftovers (if she isn't already and there are some), or $10 more a month. */
export function getThereSooner(g: GoalPlanInput, weeklyLeftover: number, today: IsoDate): SoonerIdea[] {
  const now = goalOutlook(g, weeklyLeftover, today)
  if (now.reached) return []
  const idea = (key: SoonerIdea['key'], changed: GoalPlanInput): SoonerIdea => {
    const o = goalOutlook(changed, weeklyLeftover, today)
    return { key, perMonth: o.perMonth, readyBy: o.readyBy, monthsSooner: now.readyBy && o.readyBy ? monthsBetween(o.readyBy, now.readyBy) : null }
  }
  const ideas: SoonerIdea[] = []
  if (!g.sundayLeftovers && toCents(weeklyLeftover) > 0) ideas.push(idea('leftovers', { ...g, sundayLeftovers: true }))
  ideas.push(idea('plus_10', { ...g, monthly: sumMoney([g.monthly, 10]) }))
  return ideas
}

/**
 * A weekly amount to suggest for a new goal: about six months, rounded up to $5, at least $5.
 * With `weekly` (her weekly flexible budget), never more than half of it, so the plan fits.
 */
export function suggestedWeekly(target: number, weekly?: number): number {
  if (toCents(target) <= 0) return 5
  const sixMonths = Math.ceil(target / 26 / 5) * 5
  const cap = weekly === undefined ? Infinity : Math.floor(weekly / 2 / 5) * 5
  return Math.max(5, Math.min(sixMonths, cap))
}

/** Whole months of essentials the cushion covers. */
export function monthsCovered(current: number, essentials: number): number {
  if (toCents(essentials) <= 0) return 0
  return Math.floor(toCents(current) / toCents(essentials))
}

// ---------------------------------------------------------------- Sunday check-in (DESIGN.md 4.4)

const isSunday = (iso: IsoDate) => utc(iso).getUTCDay() === 0

/**
 * The week a check-in looks at: on Sunday, this week (Monday to today); on any
 * other day, last week. Returns its Monday.
 */
export function checkinWeekStart(today: IsoDate): IsoDate {
  const monday = mondayOf(today)
  return isSunday(today) ? monday : addDays(monday, -7)
}

export interface WeekCheckin {
  /** Monday. */
  weekStart: IsoDate
  /** Sunday. */
  weekEnd: IsoDate
  /** The weekly flexible budget (rule 6). */
  budget: number
  /** Flexible spending that week, with variable overspill (rule 7). */
  spent: number
  /** How far past the budget she went, or 0. */
  overBy: number
  /**
   * What she could put toward a goal: what was left of the week's budget, never
   * more than what is left of the month's flexible money (so it never makes the month short).
   */
  leftover: number
}

/**
 * Last week's spending, weekly budget and leftover, for the Sunday check-in.
 * Null when the week started before she began using Monelle (`since`), as nothing was
 * recorded for all of it. `h.transactions` must cover the week, across months if needed.
 */
export function weekCheckin(h: Household, today: IsoDate, since: IsoDate): WeekCheckin | null {
  const start = checkinWeekStart(today)
  if (start < since) return null
  const end = addDays(start, 6)
  const upTo = end < today ? end : today
  const budget = weeklyBudget(plan(h).flexibleAllowance)
  const spent = sumBy(
    allFlexibleCharges(h).filter((c) => c.date >= start && c.date <= upTo),
    (c) => c.amount,
  )
  const left = Math.max(0, sumMoney([budget, -spent]))
  const monthLeft = Math.max(0, monthSpending(h, upTo).leftThisMonth)
  return { weekStart: start, weekEnd: end, budget, spent, overBy: Math.max(0, sumMoney([spent, -budget])), leftover: Math.min(left, monthLeft) }
}

// ---------------------------------------------------------------- a big sum (settlement, insurance, inheritance)

export type BigSumKind = 'settlement' | 'life_insurance' | 'inheritance' | 'house_sale' | 'retirement_split' | 'other'

/** A step of her plan she has done, with the amount she used (0 for steps without money). */
export interface BigSumDone {
  key: string
  amount: number
  on: IsoDate
}

export interface BigSum {
  id: string
  kind: BigSumKind
  amount: number
  receivedOn: IsoDate
  /** The account in What's mine where she keeps it, if she said. */
  accountId: string | null
  /** Months of essentials to keep ready on top of the safety cushion. */
  extraMonths: number
  /** An amount she chose to keep for tax. Monelle never works out tax. */
  taxSetAside: number | null
  done: BigSumDone[]
}

export type BigSumStepKind = 'tax' | 'cushion' | 'debt' | 'extra' | 'goal'

export interface BigSumStep {
  /** 'tax', 'cushion', 'debt:<id>', 'extra' or 'goal:<id>'. */
  key: string
  kind: BigSumStepKind
  /** The debt's or goal's id and name. */
  id?: string
  name?: string
  /** What the step uses: the amount she recorded when done, otherwise the suggestion. */
  amount: number
  /** The whole need (a debt's balance, the cushion's gap), which may be more than `amount`. */
  need: number
  done: boolean
  doneOn: IsoDate | null
  /** Debts: the interest rate, if known. */
  interestRate?: number | null
  /** Debts: the amount pays it off, freeing its minimum payment each month. */
  clears?: boolean
  freesMonthly?: number
}

export interface BigSumPlan {
  amount: number
  /** Used by steps she has done. */
  used: number
  /** Not yet used by a step she has done. */
  notUsed: number
  /** Stage 2 (make it steady): tax, the cushion, her own debts, extra months. In order. */
  steady: BigSumStep[]
  /** Stage 3 (then grow): her goals. */
  grow: BigSumStep[]
  /** What's left after every step: hers to decide on, ideally with a professional. */
  toDecide: number
  /** The first step not done yet that has money for it. */
  next: BigSumStep | null
  /** Her debts with a low interest rate: worth asking an adviser before paying early. */
  lowRateDebts: { id: string; name: string; balance: number; interestRate: number }[]
  /** Joint debts: never planned, as paying them can help her former partner. Talk to a lawyer first. */
  jointDebts: { id: string; name: string; balance: number }[]
  /** About how many months of essentials the sum covers. */
  monthsOfEssentials: number | null
  /** Freed each month by debts the plan pays off. */
  freesMonthly: number
  /** The account she keeps it in counts toward her safety cushion (a savings account marked Mine). */
  keptInCushion: boolean
  /** The end of the pause: two weeks after it arrived. */
  pauseUntil: IsoDate
}

/** Debts at or above this interest rate are worth paying off from a big sum. */
export const BIG_SUM_HIGH_RATE = 5
/** Days to wait before big decisions. */
export const BIG_SUM_PAUSE_DAYS = 14

/**
 * Her plan for a big sum, safest first: money kept for tax (if she chose an amount),
 * then filling her safety cushion, then paying off her own debts (highest interest first),
 * then extra months of essentials kept ready, then her goals. What's left is hers to decide
 * on, ideally with a professional. Monelle never moves money or names an investment.
 *
 * Steps she has done keep the amount she recorded; the rest are worked out from her data
 * now, with what's left of the sum. Money kept in a savings account marked Mine would
 * otherwise count toward the cushion twice, so the part of the sum still there is left
 * out of the cushion's progress.
 */
export function bigSumPlan(h: Household, s: BigSum): BigSumPlan {
  const doneBy = new Map<string, BigSumDone>()
  for (const d of s.done) if (!doneBy.has(d.key)) doneBy.set(d.key, d)
  const used = sumBy(s.done, (d) => d.amount)
  let left = Math.max(0, sumMoney([s.amount, -used]))
  const notUsed = left

  const holding = s.accountId ? h.accounts.find((a) => a.id === s.accountId) : undefined
  const keptInCushion = !!holding && holding.owner === 'mine' && holding.type === 'savings'

  const step = (key: string, kind: BigSumStepKind, need: number, extra: Partial<BigSumStep> = {}): BigSumStep => {
    const d = doneBy.get(key)
    if (d) return { key, kind, amount: roundMoney(d.amount), need: roundMoney(need), done: true, doneOn: d.on, ...extra }
    const amount = Math.min(left, Math.max(0, roundMoney(need)))
    left = sumMoney([left, -amount])
    return { key, kind, amount, need: Math.max(0, roundMoney(need)), done: false, doneOn: null, ...extra }
  }
  const keep = (x: BigSumStep) => x.done || x.amount > 0

  const steady: BigSumStep[] = []
  if (s.taxSetAside && s.taxSetAside > 0) steady.push(step('tax', 'tax', s.taxSetAside))
  else if (doneBy.has('tax') && (doneBy.get('tax')?.amount ?? 0) > 0) steady.push(step('tax', 'tax', 0))

  // The cushion, leaving out what's still sitting there from this sum.
  const ef = emergencyFund(h)
  const movedOut = sumBy(
    s.done.filter((d) => d.key.startsWith('debt:')),
    (d) => d.amount,
  )
  const stillThere = keptInCushion ? Math.max(0, Math.min(holding!.balance, sumMoney([s.amount, -movedOut]))) : 0
  steady.push(step('cushion', 'cushion', sumMoney([ef.target, -Math.max(0, sumMoney([ef.current, -stillThere]))])))

  // Her own debts, highest interest first (unknown rates after known ones), then smallest first.
  const mine = h.debts.filter((d) => d.owner === 'mine')
  const planned = mine
    .filter((d) => doneBy.has(`debt:${d.id}`) || (d.balance > 0 && (d.interestRate == null || d.interestRate >= BIG_SUM_HIGH_RATE)))
    .sort((a, b) => (b.interestRate ?? -1) - (a.interestRate ?? -1) || a.balance - b.balance)
  let freesMonthly = 0
  for (const d of planned) {
    const x = step(`debt:${d.id}`, 'debt', d.balance, { id: d.id, name: d.name, interestRate: d.interestRate ?? null })
    if (!x.done) {
      x.clears = x.amount > 0 && x.amount >= d.balance
      x.freesMonthly = x.clears ? d.minimumPayment : 0
      freesMonthly = sumMoney([freesMonthly, x.freesMonthly])
    }
    steady.push(x)
  }

  const { essentials } = plan(h)
  steady.push(step('extra', 'extra', fromCents(toCents(essentials) * Math.max(0, s.extraMonths))))

  const grow = h.goals
    .filter((g) => !g.isEmergencyFund && g.targetAmount != null && (doneBy.has(`goal:${g.id}`) || g.targetAmount > g.currentAmount))
    .map((g) => step(`goal:${g.id}`, 'goal', sumMoney([g.targetAmount ?? 0, -g.currentAmount]), { id: g.id, name: g.title }))

  const steadyKept = steady.filter(keep)
  const growKept = grow.filter(keep)
  return {
    amount: s.amount,
    used,
    notUsed,
    steady: steadyKept,
    grow: growKept,
    toDecide: left,
    next: [...steadyKept, ...growKept].find((x) => !x.done && x.amount > 0) ?? null,
    lowRateDebts: mine
      .filter((d) => d.balance > 0 && d.interestRate != null && d.interestRate < BIG_SUM_HIGH_RATE && !doneBy.has(`debt:${d.id}`))
      .map((d) => ({ id: d.id, name: d.name, balance: d.balance, interestRate: d.interestRate! })),
    jointDebts: h.debts.filter((d) => d.owner === 'joint' && d.balance > 0).map((d) => ({ id: d.id, name: d.name, balance: d.balance })),
    monthsOfEssentials: essentials > 0 ? Math.floor(s.amount / essentials) : null,
    freesMonthly,
    keptInCushion,
    pauseUntil: addDays(s.receivedOn, BIG_SUM_PAUSE_DAYS),
  }
}
