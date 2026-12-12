/**
 * A big sum: a settlement, life insurance, an inheritance, a home sale or a share of
 * retirement savings. The words, recording what she did, and the adviser questions PDF.
 * The plan's numbers come from bigSumPlan() in finance.ts.
 *
 * Monelle never moves money and never names an investment. Every step says what to do in
 * her bank; tapping "I've done it" only records it. General information, not advice.
 */
import { bigSumPlan, sumMoney, type BigSum, type BigSumDone, type BigSumKind, type BigSumPlan, type BigSumStep, type IsoDate } from './finance'
import { formatMoney } from './format'
import { putAsideOps } from './goal-actions'
import { BIG_SUM_KINDS, toBigSum, toHousehold, type HouseholdData, type Row } from './household-data'
import type { Op } from './household'
import type { Json } from './supabase/database.types'
import { REPORT_FOOTER, reportDate, type Report, type ReportBlock } from './reports'

// ---------------------------------------------------------------- words

/** For "What is it?" */
export const KIND_LABEL: Record<BigSumKind, string> = {
  settlement: 'A divorce or separation settlement',
  life_insurance: 'Life insurance',
  inheritance: 'An inheritance',
  house_sale: 'Money from selling a home',
  retirement_split: 'A share of retirement savings',
  other: 'Something else',
}

/** The kinds in the order that fits her: a settlement comes first only when there is a former partner. */
export const kindsFor = (partner: boolean): BigSumKind[] =>
  partner ? [...BIG_SUM_KINDS] : [...BIG_SUM_KINDS.filter((k) => k !== 'settlement' && k !== 'other'), 'settlement', 'other']

/** A big sum in a few words, for menus and headings. */
export const bigSumExamples = (partner: boolean) => (partner ? 'A settlement, insurance or an inheritance' : 'Insurance, an inheritance or a home sale')

/** For "your settlement". */
export const KIND_SHORT: Record<BigSumKind, string> = {
  settlement: 'settlement',
  life_insurance: 'life insurance',
  inheritance: 'inheritance',
  house_sale: 'home sale',
  retirement_split: 'retirement share',
  other: 'big sum',
}

/** The name of a new account for it on What's mine. */
export const KIND_ACCOUNT: Record<BigSumKind, string> = {
  settlement: 'Settlement',
  life_insurance: 'Life insurance',
  inheritance: 'Inheritance',
  house_sale: 'Home sale',
  retirement_split: 'Retirement share',
  other: 'Big sum',
}

const CHECK_TAX = 'Check with a tax professional or a free tax help service before you spend it.'

/** General information about tax, by kind. Never a figure. */
export const TAX_NOTE: Record<BigSumKind, string> = {
  settlement: `Money or property divided in a divorce is often not taxed when you receive it, but rules differ by country, and support payments can be treated differently. ${CHECK_TAX}`,
  life_insurance: `Life insurance paid because someone died is usually not taxed, though interest added to it can be. ${CHECK_TAX}`,
  inheritance: `Some countries tax inheritances, and often the estate pays before you receive anything. ${CHECK_TAX}`,
  house_sale: `Selling a home can mean tax on the gain in some cases, depending on where you live and how long it was your home. ${CHECK_TAX}`,
  retirement_split: `Taking retirement money out as cash can mean tax and early-withdrawal charges. Keeping it in a retirement account in your name usually avoids that. ${CHECK_TAX}`,
  other: `Whether tax is due depends on what the money is and where you live. ${CHECK_TAX}`,
}

/** Stage 1: pause first. Ticked by her; no money moves. */
export const PAUSE_STEPS: { key: string; title: string; body: string }[] = [
  {
    key: 'pause:account',
    title: 'Keep it in an account in your name only',
    body: 'Not a joint account. A savings account at your own bank is fine for now. It doesn’t need to earn much yet.',
  },
  {
    key: 'pause:wait',
    title: 'Give yourself time',
    body: 'You don’t need to decide anything big for a few weeks. Selling, buying, lending or investing can all wait.',
  },
  {
    key: 'pause:careful',
    title: 'Be careful who you tell',
    body: 'People may ask to borrow, or offer you an investment. It’s fine to say “I’m not deciding anything yet.” A good adviser never rushes you.',
  },
  { key: 'pause:tax', title: 'Find out if tax is due', body: '' },
]

export const ADVISER_KEY = 'adviser'

/** The step's title, e.g. "Pay off Credit card". */
export function stepTitle(s: BigSumStep, extraMonths: number): string {
  if (s.kind === 'tax') return 'Keep money for tax'
  if (s.kind === 'cushion') return 'Fill your safety cushion'
  if (s.kind === 'debt') return s.amount >= s.need || s.done ? `Pay off ${s.name}` : `Pay down ${s.name}`
  if (s.kind === 'extra') return `Keep ${extraMonths} more month${extraMonths === 1 ? '' : 's'} of bills, groceries and transport ready`
  return s.amount >= s.need || s.done ? `Finish ${s.name}` : `Put toward ${s.name}`
}

/** What to do in her bank, and what the button says. */
export function stepAction(s: BigSumStep, p: Pick<BigSumPlan, 'keptInCushion'>, fmt: (n: number) => string): { how: string; button: string; ask: string } {
  const amt = fmt(s.amount)
  if (s.kind === 'debt') return { how: `Pay ${amt} to ${s.name} in your bank app or on the lender’s website.`, button: 'I’ve paid it', ask: `How much did you pay to ${s.name}?` }
  if (s.kind === 'cushion' && !p.keptInCushion) return { how: `Move ${amt} to your savings account in your bank app.`, button: 'I’ve moved it', ask: 'How much did you move to savings?' }
  if (s.kind === 'cushion') return { how: 'It’s already in your savings account, so there’s nothing to move.', button: 'Count it', ask: 'How much of it is for your cushion?' }
  if (s.kind === 'tax') return { how: 'Leave it where it is until you know what’s due.', button: 'I’ve set it aside', ask: 'How much are you keeping for tax?' }
  if (s.kind === 'extra') return { how: 'Leave it in savings, ready for a job change, a move or a repair. Nothing to move.', button: 'I’ve set it aside', ask: 'How much are you keeping ready?' }
  return { how: 'Leave it in savings for now. It’s for this goal.', button: 'I’ve set it aside', ask: `How much are you setting aside for ${s.name}?` }
}

// ---------------------------------------------------------------- view

export interface BigSumView {
  row: Row<'big_sums'>
  sum: BigSum
  plan: BigSumPlan
  /** Where it's kept, if she said. */
  account: Row<'financial_accounts'> | null
  ticked: Set<string>
  /** Retirement money: Monelle plans no money steps (moving it can cost tax). */
  retirement: boolean
}

export function bigSumView(d: HouseholdData, row: Row<'big_sums'>): BigSumView {
  const sum = toBigSum(row)
  return {
    row,
    sum,
    plan: bigSumPlan(toHousehold(d), sum),
    account: d.accounts.find((a) => a.id === row.account_id) ?? null,
    ticked: new Set(sum.done.map((x) => x.key)),
    retirement: sum.kind === 'retirement_split',
  }
}

/** The step to show on Home: a pause step first, then the plan's next one. Null when there's nothing to do. */
export function nextBigSumStep(v: BigSumView): { kind: 'pause'; title: string } | { kind: 'step'; step: BigSumStep; title: string } | null {
  const pause = PAUSE_STEPS.find((p) => !v.ticked.has(p.key))
  if (pause) return { kind: 'pause', title: pause.title }
  if (v.retirement) return v.ticked.has(ADVISER_KEY) ? null : { kind: 'pause', title: 'Talk to an adviser before you move it' }
  return v.plan.next ? { kind: 'step', step: v.plan.next, title: stepTitle(v.plan.next, v.sum.extraMonths) } : null
}

// ---------------------------------------------------------------- recording

export type KeptIn = { kind: 'new'; name: string; type: 'savings' | 'checking' } | { kind: 'existing'; accountId: string } | { kind: 'none' }

export interface NewBigSum {
  kind: BigSumKind
  amount: number
  receivedOn: IsoDate
  keptIn: KeptIn
}

/** Adding a big sum: the sum, and a new account on What's mine if she chose one. */
export function recordBigSumOps(n: NewBigSum): { ops: Op[]; id: string } {
  const id = crypto.randomUUID()
  const ops: Op[] = []
  let accountId: string | null = null
  if (n.keptIn.kind === 'new') {
    accountId = crypto.randomUUID()
    ops.push({ kind: 'insert', list: 'accounts', row: { id: accountId, name: n.keptIn.name, account_type: n.keptIn.type, balance: n.amount, owner: 'mine' } })
  } else if (n.keptIn.kind === 'existing') accountId = n.keptIn.accountId
  ops.push({ kind: 'insert', list: 'bigSums', row: { id, kind: n.kind, amount: n.amount, received_on: n.receivedOn, account_id: accountId, done: [] } })
  return { ops, id }
}

/** The done list as the row's JSON. */
const asJson = (done: BigSumDone[]): Json[] => done.map((x) => ({ key: x.key, amount: x.amount, on: x.on }))

const withDone = (row: Row<'big_sums'>, key: string, amount: number, on: IsoDate): Op => ({
  kind: 'update',
  list: 'bigSums',
  id: row.id,
  patch: { done: asJson([...toBigSum(row).done.filter((x) => x.key !== key), { key, amount, on }]) },
})

/** Tick or untick a step with no money (the pause steps, talking to an adviser). */
export function tickOps(row: Row<'big_sums'>, key: string, on: boolean, today: IsoDate): Op[] {
  if (on) return [withDone(row, key, 0, today)]
  return [{ kind: 'update', list: 'bigSums', id: row.id, patch: { done: asJson(toBigSum(row).done.filter((x) => x.key !== key)) } }]
}

/**
 * She did a step with `amount`. Records it, and what it changed on What's mine:
 * - cushion: moved to her savings (unless it's already in a savings account marked Mine),
 * - a debt: its balance goes down (paid off: its minimum too), and so does the account it came from,
 * - a goal: added to the goal,
 * - tax and extra months: nothing moves.
 */
export function stepOps(d: HouseholdData, row: Row<'big_sums'>, step: BigSumStep, amount: number, today: IsoDate): Op[] {
  const v = bigSumView(d, row)
  const ops: Op[] = []
  const holding = v.account && v.account.owner === 'mine' ? v.account : null
  const takeFromHolding = () => {
    if (holding) ops.push({ kind: 'update', list: 'accounts', id: holding.id, patch: { balance: Math.max(0, sumMoney([holding.balance, -amount])) } })
  }
  if (step.kind === 'cushion' && !v.plan.keptInCushion) {
    takeFromHolding()
    const cushion = d.goals.find((g) => g.is_emergency_fund)
    if (cushion) ops.push(...putAsideOps(d, { goalId: cushion.id, isCushion: true, amount, date: today, source: 'plan' }))
    else ops.push({ kind: 'insert', list: 'accounts', row: { id: crypto.randomUUID(), name: 'Savings', account_type: 'savings', balance: amount, owner: 'mine' } })
  } else if (step.kind === 'debt' && step.id) {
    const debt = d.debts.find((x) => x.id === step.id)
    if (debt) {
      const balance = Math.max(0, sumMoney([debt.balance, -amount]))
      ops.push({ kind: 'update', list: 'debts', id: debt.id, patch: balance === 0 ? { balance, minimum_payment: 0 } : { balance } })
    }
    takeFromHolding()
  } else if (step.kind === 'goal' && step.id) {
    ops.push(...putAsideOps(d, { goalId: step.id, isCushion: false, amount, date: today, source: 'plan' }))
  }
  ops.push(withDone(row, step.key, amount, today))
  return ops
}

// ---------------------------------------------------------------- questions for an adviser (PDF)

const p = (text: string): ReportBlock => ({ kind: 'p', text })

export const ADVISER_QUESTIONS = [
  'Are you a fiduciary, legally required to act in my best interest, all the time?',
  'How are you paid: a flat fee, by the hour, a percentage of what I invest, or commission on products you sell?',
  'What will I pay in total each year, in dollars, including fund and account fees?',
  'Is any of this money taxed, and should I keep some aside for tax?',
  'Should I pay off any of my debts early, or keep the cash?',
  'How much should I keep in savings I can reach quickly?',
  'What would you do with the rest, and what are the risks?',
  'Can I take time to think, and can I talk to someone else first?',
  'Who holds the money? Will it be in an account in my own name?',
]

/** One page she can take to an adviser: what she received, her plan so far and the questions. Made on her device. */
export function adviserReport(d: HouseholdData, v: BigSumView, today: IsoDate): Report {
  const money = (n: number) => formatMoney(n, 2)
  const steps = [...v.plan.steady, ...v.plan.grow]
  return {
    title: 'Questions to ask an adviser',
    name: d.profile.first_name.trim() || 'Not given',
    generatedOn: today,
    sections: [
      {
        heading: 'The money',
        blocks: [p(`${KIND_LABEL[v.sum.kind]}: ${money(v.sum.amount)}, received ${reportDate(v.sum.receivedOn)}.`), ...(v.account ? [p(`Kept in: ${v.account.name}.`)] : [])],
      },
      ...(v.retirement || !steps.length
        ? []
        : [
            {
              heading: 'My plan so far',
              blocks: [
                {
                  kind: 'table' as const,
                  table: {
                    columns: ['Step', 'Amount', 'Done'],
                    numeric: [false, true, false],
                    rows: steps.map((s) => [stepTitle(s, v.sum.extraMonths), money(s.amount), s.done && s.doneOn ? reportDate(s.doneOn) : 'Not yet']),
                    total: ['Left to decide on', money(v.plan.toDecide), ''],
                  },
                },
                ...(v.plan.jointDebts.length ? [p(`Joint debts not in this plan: ${v.plan.jointDebts.map((j) => `${j.name} (${money(j.balance)})`).join(', ')}.`)] : []),
              ],
            },
          ]),
      { heading: 'Questions to ask', blocks: ADVISER_QUESTIONS.map((q, i) => p(`${i + 1}. ${q}`)) },
    ],
    footer: REPORT_FOOTER,
  }
}

export const adviserFileName = (today: IsoDate) => `questions-for-an-adviser-${today}.pdf`
