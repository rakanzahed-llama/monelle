/**
 * Your path (DESIGN.md section 4.3): Stage 1 Steady, then Stage 2 Growing.
 * Every step is worked out from her own data; nothing is ticked by hand except
 * "I don't have any debts" and the credit report check. Pure: no React, no database.
 * Numbers come from finance.ts.
 */
import { emergencyFund, monthSpending, monthStart, plan, roundMoney, addDays, type Household, type IsoDate, type SupportRecord, type SupportSource } from './finance'

export type Stage = 'steady' | 'growing'

export type StepKey =
  // Steady
  | 'bills_covered'
  | 'own_account'
  | 'one_month'
  | 'own_and_owe'
  | 'support_record'
  | 'credit_check'
  // Growing
  | 'full_cushion'
  | 'first_goal'
  | 'three_months'

export interface JourneyStep {
  key: StepKey
  stage: Stage
  done: boolean
  /** How far along, when it can be counted: amounts or months. */
  progress: { done: number; of: number } | null
}

export interface Journey {
  /** Steady until all its steps are done, then Growing. */
  stage: Stage
  steady: JourneyStep[]
  growing: JourneyStep[]
  /** The first open step in her current stage; null when everything is done. */
  next: JourneyStep | null
  /** All Steady steps done. */
  steadyDone: boolean
  growingDone: boolean
  /** The goal (not the cushion) nearest to done, for "Reach your first goal". */
  nearestGoal: string | null
}

export interface JourneyInput {
  /**
   * Her household. For "3 months in a row inside your plan", `transactions` should
   * include the three months before this one (see toHouseholdWithRecent).
   */
  household: Household
  today: IsoDate
  /** The day she started with Monelle: months before it don't count. */
  startedOn: IsoDate
  /** She ticked "I don't have any debts" on What's mine. */
  noDebts: boolean
  support: { sources: readonly SupportSource[]; records: readonly SupportRecord[] }
  /** Every step of the guided credit report check, or the checklist task, is done. */
  creditCheckDone: boolean
  /** How many credit check steps are done, and how many there are. */
  creditProgress?: { done: number; of: number }
}

/** Support payments recorded for this many months (Steady step 5). */
export const SUPPORT_MONTHS = 3
/** Months in a row inside her plan (Growing step 3). */
export const PLAN_MONTHS = 3

/** The months before this one, newest first. */
function previousMonths(today: IsoDate, n: number): IsoDate[] {
  const out: IsoDate[] = []
  let m = monthStart(today)
  for (let i = 0; i < n; i++) {
    m = monthStart(addDays(m, -1))
    out.push(m)
  }
  return out
}

/**
 * Finished months in a row, counting back from last month, where her flexible spending
 * (with variable overspill) stayed inside her flexible money. Uses today's plan for each
 * month. Months that started before she did don't count.
 */
export function monthsInsidePlan(h: Household, today: IsoDate, startedOn: IsoDate, max = PLAN_MONTHS): number {
  const allowance = plan(h).flexibleAllowance
  if (allowance < 0) return 0
  let n = 0
  for (const m of previousMonths(today, max)) {
    if (m < monthStart(startedOn)) break
    if (monthSpending(h, m).flexibleSpent > allowance) break
    n++
  }
  return n
}

export function journey(input: JourneyInput): Journey {
  const { household: h, today, startedOn, noDebts, support, creditCheckDone } = input
  const p = plan(h)
  const ef = emergencyFund(h)

  const own = (k: StepKey, done: boolean, progress: JourneyStep['progress'] = null): JourneyStep => ({ key: k, stage: 'steady', done, progress })
  const grow = (k: StepKey, done: boolean, progress: JourneyStep['progress'] = null): JourneyStep => ({ key: k, stage: 'growing', done, progress })

  const recordedMonths = new Set(support.records.filter((r) => support.sources.some((s) => s.id === r.incomeSourceId)).map((r) => r.month)).size
  const step5 = support.sources.length
    ? own('support_record', recordedMonths >= SUPPORT_MONTHS, { done: Math.min(recordedMonths, SUPPORT_MONTHS), of: SUPPORT_MONTHS })
    : own('credit_check', creditCheckDone, input.creditProgress ?? null)

  const steady: JourneyStep[] = [
    own('bills_covered', p.flexibleAllowance >= 0),
    own(
      'own_account',
      h.accounts.some((a) => a.owner === 'mine' && a.type === 'checking'),
    ),
    own('one_month', p.essentials > 0 ? ef.current >= p.essentials : ef.current > 0, { done: Math.min(ef.current, p.essentials), of: p.essentials }),
    own('own_and_owe', h.accounts.length > 0 && (h.debts.length > 0 || noDebts)),
    step5,
  ]

  const goals = h.goals.filter((g) => !g.isEmergencyFund && (g.targetAmount ?? 0) > 0)
  const best = goals.reduce<{ done: number; of: number; title: string } | null>((b, g) => {
    const t = g.targetAmount ?? 0
    const share = Math.min(1, g.currentAmount / t)
    return !b || share > b.done / b.of ? { done: roundMoney(Math.min(g.currentAmount, t)), of: t, title: g.title } : b
  }, null)
  const inPlan = monthsInsidePlan(h, today, startedOn)
  const growing: JourneyStep[] = [
    grow('full_cushion', ef.reached && ef.target > 0, { done: Math.min(ef.current, ef.target), of: ef.target }),
    grow('first_goal', goals.some((g) => g.currentAmount >= (g.targetAmount ?? 0)), best && { done: best.done, of: best.of }),
    grow('three_months', inPlan >= PLAN_MONTHS, { done: inPlan, of: PLAN_MONTHS }),
  ]

  const steadyDone = steady.every((s) => s.done)
  const growingDone = growing.every((s) => s.done)
  const stage: Stage = steadyDone ? 'growing' : 'steady'
  const next = (stage === 'steady' ? steady : growing).find((s) => !s.done) ?? null
  return { stage, steady, growing, next, steadyDone, growingDone, nearestGoal: best?.title ?? null }
}

/** Over halfway on a step that can be counted: "Almost there". */
export function almostThere(s: JourneyStep): boolean {
  return !s.done && !!s.progress && s.progress.of > 0 && s.progress.done / s.progress.of >= 0.5 && s.progress.done > 0
}

// ---------------------------------------------------------------- words

export interface StepWords {
  title: string
  /** For the next step: where she is and what to do, in plain words. */
  detail: string
}

export interface WordsContext {
  fmt: (n: number) => string
  /** Her support source's name, for "Log child support for 3 months". */
  supportName?: string
  /** The support record's name in her menu: Child support or Support payments. */
  supportScreen?: string
  /** Her plan's shortfall, for step 1. */
  shortBy?: number
  /** Nothing is coming in right now. */
  noIncome?: boolean
  hasAccounts: boolean
  /** The goal nearest to done, for "first goal". */
  nearestGoal?: string
}

const lowerFirst = (s: string) => (/^[A-Z][a-z]/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s)

export function stepWords(s: JourneyStep, c: WordsContext): StepWords {
  const almost = almostThere(s) ? ' Almost there.' : ''
  const count = s.progress ? `${s.progress.done} of ${s.progress.of}` : ''
  const money = s.progress ? `${c.fmt(s.progress.done)} of ${c.fmt(s.progress.of)}` : ''
  switch (s.key) {
    case 'bills_covered':
      return {
        title: 'All your bills are covered',
        detail: c.noIncome ? 'This gets ticked when the money coming in covers your bills. When some starts, open What’s mine and tap Add income.' : c.shortBy ? `Your plan is ${c.fmt(c.shortBy)} short each month. Open My month to look at your bills, groceries, transport and saving.` : 'Open My month to check your money in and your bills.',
      }
    case 'own_account':
      return { title: 'A bank account in your own name', detail: 'Open an account in your name only. Then open What’s mine, tap Add an account and choose Checking.' }
    case 'one_month':
      return { title: 'One month of bills put aside', detail: `${money} put aside.${almost} It counts your own savings accounts on What’s mine.` }
    case 'own_and_owe':
      return {
        title: 'You know what you own and owe',
        detail: c.hasAccounts ? 'Open What’s mine and add your debts, or tick I don’t have any debts.' : 'Open What’s mine and add your accounts and debts.',
      }
    case 'support_record':
      return { title: `Log ${lowerFirst(c.supportName ?? 'support')} for ${SUPPORT_MONTHS} months`, detail: `${count} done.${almost} Open More, tap ${c.supportScreen ?? 'Support payments'}, then record each month.` }
    case 'credit_check':
      return { title: 'Check your credit report', detail: s.progress ? `${count} steps done.${almost} A guided check, one step at a time.` : 'A guided check, one step at a time.' }
    case 'full_cushion':
      return { title: 'Your full safety cushion', detail: `${money}.${almost}` }
    case 'first_goal':
      return {
        title: 'Reach your first goal',
        detail: s.progress && c.nearestGoal ? `${c.nearestGoal} is ${Math.floor((s.progress.done / s.progress.of) * 100)}% there.${almost}` : 'Open Goals and tap Add a goal.',
      }
    case 'three_months':
      return { title: `${PLAN_MONTHS} months in a row inside your plan`, detail: `${count} months so far.${almost}` }
  }
}
