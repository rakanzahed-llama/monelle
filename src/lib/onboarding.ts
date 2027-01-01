/**
 * Onboarding answers -> her starting plan. Pure: used for the live preview in the
 * browser and again on the server when she finishes, so both always agree.
 * Every amount is worked out by finance.ts.
 */
import { dueDayOf } from './days'
import { z } from 'zod'
import {
  startingSpendingTypes,
  emergencyFund,
  minimumDebtPayments,
  monthlyFromPay,
  noIncomeCover,
  debtsWithoutPayment,
  monthlyFromBill,
  plan,
  roundMoney,
  weeklyBudget,
  type Bucket,
  type Category,
  type Household,
  type IncomeSource,
  type Owner,
  type SavingsGoal,
} from './finance'

const Money = z.number().finite().min(0).max(10_000_000).transform(roundMoney)
const Day = z.number().int().min(1).max(28)
const Name = z.string().trim().max(60)

export const SITUATIONS = ['separated', 'divorced', 'widowed', 'starting_fresh', 'prefer_not_to_say'] as const
export const INVOLVEMENTS = ['me', 'shared', 'partner', 'new'] as const
export const ONBOARDING_ACCOUNT_TYPES = ['checking', 'savings', 'retirement', 'other'] as const

/** The bills asked about on the bills step. */
export const BILL_KEYS = ['rent', 'utilities', 'insurance', 'phone', 'streaming', 'childcare', 'supportPaid'] as const
export type BillKey = (typeof BILL_KEYS)[number]

export const Answers = z.object({
  firstName: z.string().trim().max(80),
  situation: z.enum(SITUATIONS),
  involvement: z.enum(INVOLVEMENTS),
  sharesChildCosts: z.boolean(),
  /** She has children (whether or not she shares their costs). Left out: same as sharesChildCosts. */
  hasChildren: z.boolean().optional(),
  childSharePct: z.number().int().min(0).max(100),
  /** Shares money, bills or children with a former partner. Asked only for "Starting fresh" and "Prefer not to say". */
  hasFormerPartner: z.boolean().nullable().default(null),
  /** What arrives each time she is paid: monthly, weekly or every two weeks. 0 when nothing is coming in. */
  pay: Money,
  payEvery: z.enum(['monthly', 'two_weeks', 'weekly']).default('monthly'),
  /** The day of the month (monthly), or her next pay day (weekly, two weeks). Null: not sure yet. */
  payDay: Day.nullable().default(null),
  nextPayOn: z.iso.date().nullable().default(null),
  support: z.object({ amount: Money, day: Day.nullable() }).nullable(),
  rent: Money,
  utilities: Money,
  insurance: Money,
  phone: Money,
  /** Child costs, asked only when she has children. Left out: 0. */
  childcare: Money.default(0),
  supportPaid: Money.default(0),
  streaming: Money.default(0),
  groceries: Money,
  transport: Money,
  kidsCosts: Money.default(0),
  /** "Anything else you pay for?" Left out: 0. */
  health: Money.default(0),
  household: Money.default(0),
  pets: Money.default(0),
  legal: Money.default(0),
  /** The day each bill is due. Left out: not sure yet. */
  billDays: z.partialRecord(z.enum(BILL_KEYS), Day).default({}),
  /** Bills that don't come every month: months between payments. The amount above is then the whole bill each time. */
  billEvery: z.partialRecord(z.enum(BILL_KEYS), z.union([z.literal(3), z.literal(6), z.literal(12)])).default({}),
  /** Those bills: the next date each is due. Left out: not sure yet. */
  billNext: z.partialRecord(z.enum(BILL_KEYS), z.iso.date()).default({}),
  accounts: z
    .array(z.object({ name: Name, type: z.enum(ONBOARDING_ACCOUNT_TYPES), balance: z.number().finite().min(-10_000_000).max(100_000_000).transform(roundMoney), owner: z.enum(['mine', 'joint']) }))
    .max(30),
  debts: z
    .array(
      z.object({
        name: Name,
        balance: Money,
        rate: z.number().finite().min(0).max(100).nullable(),
        minimum: Money,
        /** False when she left it empty: not sure what she pays yet. */
        minimumChecked: z.boolean().default(true),
        owner: z.enum(['mine', 'joint', 'former_partner']),
      }),
    )
    .max(30),
  emergencyMonthly: Money,
  goal: z.object({ title: Name.min(1), target: Money, monthly: Money }).nullable(),
})
export type Answers = z.infer<typeof Answers>
export type AnswersInput = z.input<typeof Answers>

/** Support she pays a former partner, child or spousal. */
export const SUPPORT_PAID_NAME = 'Support I pay'

/** Fixed bills, with the day used until she tells Monelle the real one. */
const FIXED_BILLS: readonly [BillKey, string, number][] = [
  ['rent', 'Rent or mortgage', 1],
  ['utilities', 'Utilities', 12],
  ['insurance', 'Insurance', 15],
  ['phone', 'Phone', 20],
  ['streaming', 'Streaming and apps', 15],
  ['childcare', 'Childcare', 1],
  ['supportPaid', SUPPORT_PAID_NAME, 1],
]
/** "Anything else you pay for?": needed every month, so set aside like groceries. */
export const OTHER_COSTS = [
  ['health', 'Health'],
  ['household', 'Household'],
  ['pets', 'Pets'],
  ['legal', 'Legal and moving'],
] as const
/** The everyday child costs from step 6: uniforms, school things, clothes. */
export const KIDS_COSTS_NAME = 'School and kids’ clothes'
const DEBT_MINIMUMS_DAY = 22
export const DEBT_MINIMUMS_NAME = 'Minimum debt payments'

/** Until she says when support arrives: the end of the month, so it's never called late too early. */
const SUPPORT_DAY_NOT_SURE = 28

export interface PlannedCategory extends Category {
  systemKey: 'debt_minimums' | null
}

export interface StartingPlan {
  household: Household
  categories: PlannedCategory[]
}

/** Builds the household from her answers. Flexible categories are split from what's left. */
export function buildStartingPlan(a: Answers): StartingPlan {
  const accounts = a.accounts
    .filter((x) => x.name !== '')
    .map((x, i) => ({ id: `a${i}`, name: x.name, type: x.type, balance: x.balance, owner: x.owner as Owner }))
  const debts = a.debts
    .filter((x) => x.name !== '')
    .map((x, i) => ({ id: `d${i}`, name: x.name, balance: x.balance, minimumPayment: x.minimum, paymentChecked: x.minimumChecked, interestRate: x.rate, owner: x.owner }))

  const cat = (id: string, name: string, bucket: Bucket, monthlyLimit: number, dueDay: number | null = null, systemKey: PlannedCategory['systemKey'] = null): PlannedCategory => ({
    id,
    name,
    bucket,
    monthlyLimit,
    dueDay,
    owner: 'mine',
    systemKey,
  })

  const categories: PlannedCategory[] = []
  for (const [key, name, day] of FIXED_BILLS) {
    if (!(a[key] > 0)) continue
    const every = a.billEvery[key]
    const next = a.billNext[key]
    categories.push(
      every
        ? { ...cat(key, name, 'fixed', monthlyFromBill(a[key], every), next ? dueDayOf(next) : day), dayChecked: next !== undefined, everyMonths: every, billAmount: a[key], nextDueOn: next ?? null }
        : { ...cat(key, name, 'fixed', a[key], a.billDays[key] ?? day), dayChecked: a.billDays[key] !== undefined },
    )
  }
  const minimums = minimumDebtPayments(debts)
  if (minimums > 0) categories.push({ ...cat('debtmin', DEBT_MINIMUMS_NAME, 'fixed', minimums, DEBT_MINIMUMS_DAY, 'debt_minimums'), dayChecked: false })
  categories.push(cat('groc', 'Groceries', 'variable', a.groceries), cat('trans', 'Transport', 'variable', a.transport))
  if (a.kidsCosts > 0) categories.push(cat('kids', KIDS_COSTS_NAME, 'variable', a.kidsCosts))
  for (const [key, name] of OTHER_COSTS) if (a[key] > 0) categories.push(cat(key, name, 'variable', a[key]))

  const income: IncomeSource[] = []
  const monthly = a.payEvery === 'monthly'
  if (a.pay > 0)
    income.push({
      id: 'pay',
      name: 'Pay, pension or benefits',
      amount: monthlyFromPay(a.pay, a.payEvery),
      owner: 'mine',
      payDay: (monthly && a.payDay) || 1,
      payEvery: a.payEvery,
      payAmount: monthly ? null : a.pay,
      nextPayOn: monthly ? null : a.nextPayOn,
      dayChecked: monthly ? a.payDay !== null : a.nextPayOn !== null,
    })
  if (a.support && a.support.amount > 0)
    income.push({ id: 'sup', name: 'Support payment', amount: a.support.amount, owner: 'former_partner', payDay: a.support.day ?? SUPPORT_DAY_NOT_SURE, isSupport: true, dayChecked: a.support.day !== null })

  const goals: SavingsGoal[] = [{ id: 'ef', title: 'Safety cushion', isEmergencyFund: true, targetAmount: null, currentAmount: 0, monthlyContribution: a.emergencyMonthly }]
  if (a.goal && a.goal.target > 0)
    goals.push({ id: 'goal', title: a.goal.title, isEmergencyFund: false, targetAmount: a.goal.target, currentAmount: 0, monthlyContribution: a.goal.monthly })

  const before: Household = { income, categories, accounts, debts, goals, transactions: [] }
  // No amounts: her spending money is one total until she chooses to split it on My month.
  startingSpendingTypes(a.hasChildren ?? a.sharesChildCosts).forEach((name, i) => categories.push(cat(`flex${i}`, name, 'flexible', 0)))

  return { household: { ...before, categories }, categories }
}

export interface OnboardingPreview {
  income: number
  essentials: number
  savings: number
  flexibleAllowance: number
  weekly: number
  shortfall: number
  emergencyTarget: number
  emergencyMonths: number | null
  emergencyReached: boolean
  /** When nothing is coming in: what she has, and the whole months of costs it covers. */
  covered: { money: number; months: number } | null
  /** Her debts with no monthly payment filled in, so spending money may look too high. */
  debtsToCheck: string[]
}

export function previewPlan(a: Answers): OnboardingPreview {
  const { household } = buildStartingPlan(a)
  const p = plan(household)
  const ef = emergencyFund(household)
  return {
    income: p.income,
    essentials: p.essentials,
    savings: p.savings,
    flexibleAllowance: p.flexibleAllowance,
    weekly: weeklyBudget(p.flexibleAllowance),
    shortfall: p.shortfall,
    emergencyTarget: ef.target,
    emergencyMonths: ef.monthsToTarget,
    emergencyReached: ef.reached,
    covered: noIncomeCover(household),
    debtsToCheck: debtsWithoutPayment(household.debts).map((x) => x.name),
  }
}

/** Row payloads for complete_onboarding(). */
export function onboardingRows(a: Answers) {
  const { household, categories } = buildStartingPlan(a)
  return {
    p_profile: {
      first_name: a.firstName,
      situation: a.situation,
      involvement: a.involvement,
      shares_child_costs: a.sharesChildCosts,
      has_children: a.hasChildren ?? a.sharesChildCosts,
      has_former_partner: a.hasFormerPartner,
      child_cost_share_pct: a.childSharePct,
    },
    p_income: household.income.map((i) => ({ name: i.name, amount: i.amount, pay_day: i.payDay ?? 1, owner: i.owner, is_support: !!i.isSupport, frequency: i.payEvery ?? 'monthly', pay_amount: i.payAmount ?? null, next_pay_on: i.nextPayOn ?? null, day_checked: i.dayChecked !== false })),
    p_categories: categories.map((c, i) => ({
      name: c.name,
      bucket: c.bucket,
      monthly_limit: c.monthlyLimit,
      due_day: c.dueDay ?? null,
      day_checked: c.dayChecked !== false,
      every_months: c.everyMonths ?? 1,
      bill_amount: c.billAmount ?? null,
      next_due_on: c.nextDueOn ?? null,
      owner: c.owner,
      sort_order: i,
      system_key: c.systemKey,
    })),
    p_accounts: household.accounts.map((x) => ({ name: x.name, account_type: x.type, balance: x.balance, owner: x.owner })),
    p_debts: household.debts.map((d) => ({ name: d.name, balance: d.balance, interest_rate: d.interestRate ?? null, minimum_payment: d.minimumPayment, payment_checked: d.paymentChecked !== false, owner: d.owner })),
    p_goals: household.goals.map((g) => ({
      title: g.title,
      is_emergency_fund: g.isEmergencyFund,
      target_amount: g.targetAmount,
      current_amount: g.currentAmount,
      monthly_contribution: g.monthlyContribution,
    })),
  }
}
