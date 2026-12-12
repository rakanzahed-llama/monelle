/**
 * Her path from her saved data: used by Home, /path and Ask Monelle, so they agree.
 * The steps themselves are worked out in journey.ts.
 */
import { checklistFor } from './content'
import { supportLabel, type FitsHer } from './kids'
import { CREDIT_KEYS } from './credit'
import { formatMoney } from './format'
import { plan, type IsoDate } from './finance'
import { journey, stepWords, type Journey, type JourneyStep, type StepWords } from './journey'
import { startedOn, toHousehold, toHouseholdWithRecent, toSupportRecords, toSupportSources, type HouseholdData } from './household-data'

/** The checklist task "Check your credit report". */
const CREDIT_TASK = 'u4'

export interface PathView {
  journey: Journey
  words: (s: JourneyStep) => StepWords
}

export function pathFor(d: HouseholdData, today: IsoDate, done: ReadonlySet<string> = new Set(d.checklistDone)): PathView {
  const creditDone = [...done].filter((k) => CREDIT_KEYS.has(k)).length
  const sources = toSupportSources(d)
  const j = journey({
    household: toHouseholdWithRecent(d),
    today,
    startedOn: startedOn(d),
    noDebts: d.profile.no_debts,
    support: { sources, records: toSupportRecords(d) },
    creditCheckDone: creditDone === CREDIT_KEYS.size || done.has(CREDIT_TASK),
    creditProgress: { done: creditDone, of: CREDIT_KEYS.size },
  })
  const { flexibleAllowance: allowance, income } = plan(toHousehold(d))
  return {
    journey: j,
    words: (s) =>
      stepWords(s, {
        fmt: formatMoney,
        supportName: sources[0]?.name,
        supportScreen: supportLabel(d),
        shortBy: allowance < 0 ? -allowance : undefined,
        noIncome: income <= 0,
        hasAccounts: d.accounts.length > 0,
        nearestGoal: j.nearestGoal ?? undefined,
      }),
  }
}

/** Each step as something to do, for "Your next step" on Home. */
export const STEP_TODO: Record<JourneyStep['key'], string> = {
  bills_covered: 'Make sure all your bills are covered',
  own_account: 'Open a bank account in your own name',
  one_month: 'Put one month of bills aside',
  own_and_owe: 'Write down what you own and owe',
  support_record: 'Record each support payment',
  credit_check: 'Check your credit report',
  full_cushion: 'Build your full safety cushion',
  first_goal: 'Reach your first goal',
  three_months: 'Stay inside your plan for 3 months',
}

/** Where each step's next action is. */
export const STEP_LINK: Record<JourneyStep['key'], '/budget' | '/money' | '/goals' | '/child-support' | '/credit' | '/goals/new'> = {
  bills_covered: '/budget',
  own_account: '/money',
  one_month: '/money',
  own_and_owe: '/money',
  support_record: '/child-support',
  credit_check: '/credit',
  full_cushion: '/goals',
  first_goal: '/goals',
  three_months: '/budget',
}

/** Phase order for "Things to sort": the calls to make first if she is widowed, then separating first if she ran the money before. */
function phaseOrder(involvement: string | null): string[] {
  return involvement === 'me' ? ['w', 't', 'u', 's', 'p'] : ['w', 'u', 't', 's', 'p']
}

export interface ThingsToSort {
  done: number
  total: number
  /** The next task to suggest, or null when all are done. */
  next: string | null
  /** The group that task is in, to open it and keep the rest folded. */
  nextGroup: string | null
}

export function thingsToSort(done: ReadonlySet<string>, involvement: string | null, her: FitsHer): ThingsToSort {
  const list = checklistFor(her)
  const keys = new Set(list.flatMap((p) => p.tasks.map((t) => t.key)))
  const n = [...done].filter((k) => keys.has(k)).length
  let next: string | null = null
  let nextGroup: string | null = null
  for (const key of phaseOrder(involvement)) {
    const task = list.find((p) => p.key === key)?.tasks.find((t) => !done.has(t.key))
    if (task) {
      next = task.text
      nextGroup = key
      break
    }
  }
  return { done: n, total: keys.size, next, nextGroup }
}
