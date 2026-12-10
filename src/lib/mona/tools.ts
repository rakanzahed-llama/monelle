/**
 * Ask Monelle's tools. Read tools answer from her data through finance.ts. Write
 * tools never write: they return a pending proposal that the app shows as a
 * card, and nothing changes until she taps Confirm.
 *
 * Pure: give it her household and today's date. Used on the server.
 */
import type Anthropic from '@anthropic-ai/sdk'
import { z } from 'zod'
import {
  affordCheck,
  daysLeftInMonth,
  emergencyFund,
  monthSpending,
  monthlyToWeekly,
  monthStart,
  plan,
  position,
  roundMoney,
  supportState,
  upcoming,
  type IsoDate,
  arrangementChecks,
  supportSummary,
  childCostLedger,
  lookAhead,
  supportStatusFor,
  dueDateIn,
  addDays,
  sumMoney,
  type SupportStatus,
  spendableBalance,
  type BigSumStep,
} from '../finance'
import { ADVISER_KEY, KIND_LABEL, PAUSE_STEPS, bigSumView, stepTitle } from '../big-sum'
import { MILESTONE_LABEL, goalsSummary, kindInfo } from '../goals'
import { pathFor } from '../path'
import { toArrangementPayments, toArrangements, toChildCosts, toHousehold, toSupportRecords, toSupportSources, type HouseholdData } from '../household-data'
import { verdictText } from '../afford-text'

type Tool = Anthropic.Beta.BetaTool

const noInput = { type: 'object' as const, properties: {}, additionalProperties: false, required: [] as string[] }

/** Tool definitions. Stable and in a fixed order, so the request prefix can be cached. */
export const TOOLS: Tool[] = [
  {
    name: 'get_money_overview',
    description:
      'Her month at a glance: income, essentials, savings, flexible allowance, flexible spent and left this month, weekly budget and left this week, her own net position (joint and former-partner items shown separately), safety cushion (emergency fund), support payment status, any monthly shortfall, and her path (stage Steady or Growing, steps done, the next step and what to do).',
    input_schema: noInput,
  },
  {
    name: 'list_budgets',
    description: 'Every budget category with its id, bucket (fixed, variable or flexible), monthly limit, spent and left this month, owner, and due day for fixed bills. Use the ids with add_spending and set_budget.',
    input_schema: noInput,
  },
  {
    name: 'list_recent_spending',
    description: 'Her most recent spending this month, newest first.',
    input_schema: {
      type: 'object',
      properties: { limit: { type: 'integer', minimum: 1, maximum: 30, description: 'How many to return (default 10).' } },
      additionalProperties: false,
      required: [],
    },
  },
  {
    name: 'list_bills',
    description: 'Fixed bills and incoming support payments due in the next 35 days, soonest first, with days until due.',
    input_schema: noInput,
  },
  {
    name: 'list_arrangements',
    description:
      'Who agreed to pay what for now, from Costs shared with your former partner (including the list of children’s costs): for each, what it is, who pays (her, her former partner, or split with her share), the bill or debt it is linked to, since when, and any note she wrote. For things her former partner pays that are linked to a bill or debt, it also says this month: payment shows, not due yet, or no payment shows. Monelle only knows about payments recorded in Monelle: spending added to that bill, or her tapping It’s paid. Read only.',
    input_schema: noInput,
  },
  {
    name: 'check_afford',
    description:
      'The app’s own "Can I afford it?" check, the same as the Can I afford it? screen. Use it whenever she asks whether she can afford something; never work it out yourself. Give the amount and a variable or flexible category_id from list_budgets (pick the closest; ask her if unsure). Returns the verdict in plain words, what is left this week, this month and in that category before and after, any part that would come from savings, and how much later her safety cushion would be full. Nothing is saved.',
    input_schema: {
      type: 'object',
      properties: { amount: { type: 'number', description: 'Dollars, positive.' }, category_id: { type: 'string', description: 'A variable or flexible id from list_budgets.' } },
      additionalProperties: false,
      required: ['amount', 'category_id'],
    },
  },
  {
    name: 'list_accounts_and_debts',
    description:
      'Every account and debt on What’s mine, one by one: name, kind, whose it is (hers, joint, or her former partner’s), balance; for debts the lender, interest rate and the least she must pay each month. Joint and former-partner items never count as hers. Also the totals of what she owns and owes.',
    input_schema: noInput,
  },
  {
    name: 'get_support_history',
    description:
      'Her child or spousal support record, month by month for each support payment: what was expected, what arrived, when, and whether it was received, late (more than 3 days after the due date), partial, missed, not recorded yet, or not due yet. Also unpaid support to date (from the months she recorded; catch-up payments count) and months she has not recorded. Months not recorded are never counted as unpaid.',
    input_schema: noInput,
  },
  {
    name: 'get_child_costs',
    description:
      'Shared costs for the children and payments between her and her former partner, oldest first, with how much each one changes the balance and the running balance after it. Positive means her former partner owes her; negative means she owes. Settled items are listed but do not count. Includes what is owed now.',
    input_schema: noInput,
  },
  {
    name: 'get_plan_ahead',
    description:
      'The next three months, week by week, the same as the Plan ahead screen: money coming in, bills, everyday spending at her planned pace, saving, and the balance at the end of each week, starting from what is in her own everyday accounts (or a starting amount she gives). Says the first day money could run out, if it does, and the lowest point. A guess based on her plan, not a promise; support only counts once it arrives.',
    input_schema: {
      type: 'object',
      properties: { start_balance: { type: 'number', description: 'Optional. What she has today, if she tells you. Defaults to her own everyday accounts.' } },
      additionalProperties: false,
      required: [],
    },
  },
  {
    name: 'list_goals',
    description:
      'Her goals, safety cushion first (the emergency fund; its target is 3 x monthly essentials unless she set her own). For each: what it is for, saved and target, her plan, ready-by date, milestones (first $100, a quarter, halfway, there) and the next one, weeks in a row she added money, and ideas to get there sooner. Recording money toward a goal never moves money.',
    input_schema: noInput,
  },
  {
    name: 'list_bank_inbox',
    description: 'Bank transactions waiting for her to include or skip on the Bank payments page. They do not count in her budget yet.',
    input_schema: noInput,
  },
  {
    name: 'get_big_sum_plan',
    description:
      'Big sums she recorded (a settlement, life insurance, an inheritance, a home sale or a share of retirement savings) and her plan for each, safest first: money kept for tax if she chose an amount, filling her safety cushion, paying off her own debts (highest interest first), extra months of essentials kept ready, then her goals, and what is left to decide on with a professional. Shows which steps she has done, the pause steps (keep it in her own account, take time, be careful who she tells, check tax), joint debts left out (talk to a lawyer first) and low-rate debts (ask an adviser). Monelle never moves money or names investments; retirement money gets no money steps.',
    input_schema: noInput,
  },
  {
    name: 'list_documents',
    description: 'Documents she has saved in Monelle (agreements, court orders, receipts, statements, letters): id, name, type, date and what each is about. Use the id with ask_document.',
    input_schema: noInput,
  },
  {
    name: 'ask_document',
    description:
      'Reads one of her saved documents and answers a question about it, quoting the relevant words. Use it when she asks what a document says. It reports what the document says, not legal advice: for what it means for her, suggest a lawyer or legal aid. Monelle Plus only.',
    input_schema: {
      type: 'object',
      properties: {
        document_id: { type: 'string', description: 'From list_documents.' },
        question: { type: 'string', description: 'What to find out, in plain words.' },
      },
      additionalProperties: false,
      required: ['document_id', 'question'],
    },
  },
  {
    name: 'record_support_payment',
    description:
      'Propose recording one month of her support payment: what arrived and when. Shows her a card with Confirm and Cancel; nothing is saved until she confirms. Whether it counts as received, late (more than 3 days after the due date), partial or missed is worked out from the amount and date. Use 0 if nothing arrived. support_id from get_support_history; needed only if she has more than one.',
    eager_input_streaming: true,
    input_schema: {
      type: 'object',
      properties: {
        amount_arrived: { type: 'number', description: 'Dollars that arrived. 0 only if she says nothing came. Leave out if she didn’t say how much: the usual amount is used.' },
        received_on: { type: 'string', description: 'YYYY-MM-DD it arrived, not in the future. Defaults to today. Leave out if nothing came.' },
        month: { type: 'string', description: 'YYYY-MM the payment is for. Defaults to this month.' },
        support_id: { type: 'string' },
      },
      additionalProperties: false,
      required: [],
    },
  },
  {
    name: 'add_to_goal',
    description:
      'Propose recording money she put aside (or is about to) for a goal or her safety cushion. Shows her a card with Confirm and Cancel; nothing is saved until she confirms. This never moves money: she moves it in her bank app herself. goal_id from list_goals.',
    eager_input_streaming: true,
    input_schema: {
      type: 'object',
      properties: {
        goal_id: { type: 'string' },
        amount: { type: 'number', description: 'Dollars, positive.' },
        date: { type: 'string', description: 'YYYY-MM-DD, not in the future. Defaults to today.' },
      },
      additionalProperties: false,
      required: ['goal_id', 'amount'],
    },
  },
  {
    name: 'add_child_cost',
    description:
      'Propose adding a shared cost for the children (kind cost: who paid it and her share), or a payment between her and her former partner (kind payment: who paid whom). Shows her a card with the new balance, and Confirm and Cancel; nothing is saved until she confirms.',
    eager_input_streaming: true,
    input_schema: {
      type: 'object',
      properties: {
        kind: { type: 'string', enum: ['cost', 'payment'] },
        what: { type: 'string', description: 'For a cost, what it was, like "Swim lessons". For a payment, an optional note.' },
        amount: { type: 'number', description: 'Dollars, positive.' },
        paid_by: { type: 'string', enum: ['her', 'former_partner'], description: 'For a cost, who paid it. For a payment, who paid the other.' },
        her_share_pct: { type: 'number', description: 'For a cost: her share, 0-100. Defaults to her usual split.' },
        date: { type: 'string', description: 'YYYY-MM-DD, not in the future. Defaults to today.' },
      },
      additionalProperties: false,
      required: ['kind', 'amount', 'paid_by'],
    },
  },
  {
    name: 'mark_arrangement_paid',
    description:
      'Propose marking this month’s payment as made, for something her former partner agreed to pay (the It’s paid button on Costs shared with your former partner). Use only when she says it was paid. Shows her a card with Confirm and Cancel; nothing is saved until she confirms. arrangement_id from list_arrangements.',
    eager_input_streaming: true,
    input_schema: {
      type: 'object',
      properties: { arrangement_id: { type: 'string' } },
      additionalProperties: false,
      required: ['arrangement_id'],
    },
  },
  {
    name: 'add_spending',
    description:
      'Propose logging something she spent. Shows her a card with Confirm and Cancel; nothing is saved until she confirms. category_id must be a variable or flexible category id from list_budgets.',
    eager_input_streaming: true,
    input_schema: {
      type: 'object',
      properties: {
        amount: { type: 'number', description: 'Dollars, positive.' },
        category_id: { type: 'string' },
        note: { type: 'string', description: 'Short description, optional.' },
        date: { type: 'string', description: 'YYYY-MM-DD within this month, not in the future. Defaults to today.' },
      },
      additionalProperties: false,
      required: ['amount', 'category_id'],
    },
  },
  {
    name: 'set_budget',
    description: 'Propose changing a category’s monthly limit. Shows her a card with Confirm and Cancel; nothing changes until she confirms. category_id from list_budgets.',
    eager_input_streaming: true,
    input_schema: {
      type: 'object',
      properties: { category_id: { type: 'string' }, new_limit: { type: 'number', description: 'New monthly limit in dollars.' } },
      additionalProperties: false,
      required: ['category_id', 'new_limit'],
    },
  },
]

export const WRITE_TOOLS = new Set(['record_support_payment', 'add_to_goal', 'add_child_cost', 'mark_arrangement_paid', 'add_spending', 'set_budget'])
/** Run on the server with her session (they read storage and call the model), not by runTool. */
export const DOCUMENT_TOOLS = new Set(['list_documents', 'ask_document'])

// ---------------------------------------------------------------- proposals

export type ProposalStatus = 'pending' | 'confirmed' | 'cancelled' | 'failed'

export type Proposal =
  | {
      id: string
      kind: 'add_spending'
      status: ProposalStatus
      amount: number
      categoryId: string
      categoryName: string
      date: IsoDate
      note: string
      impact: { categoryLeft: { before: number; after: number }; monthLeft: { before: number; after: number } }
      /** Set once the app has told Monelle what happened. */
      noted?: boolean
    }
  | {
      id: string
      kind: 'set_budget'
      status: ProposalStatus
      categoryId: string
      categoryName: string
      from: number
      to: number
      impact: { allowance: { before: number; after: number } }
      noted?: boolean
    }
  | {
      id: string
      kind: 'record_support'
      status: ProposalStatus
      incomeSourceId: string
      sourceName: string
      /** First day of the month the payment is for. */
      month: IsoDate
      supportStatus: SupportStatus
      expected: number
      amount: number
      receivedOn: IsoDate | null
      /** What she had recorded for that month before, if anything. */
      replaces: SupportStatus | null
      impact: { unpaid: { before: number; after: number } }
      noted?: boolean
    }
  | {
      id: string
      kind: 'add_to_goal'
      status: ProposalStatus
      goalId: string
      goalTitle: string
      isCushion: boolean
      amount: number
      date: IsoDate
      impact: { saved: { before: number; after: number }; target: number }
      noted?: boolean
    }
  | {
      id: string
      kind: 'add_child_cost'
      status: ProposalStatus
      costKind: 'cost' | 'payment'
      what: string
      amount: number
      paidBy: 'me' | 'former_partner'
      herSharePct: number
      date: IsoDate
      /** Positive: her former partner owes her. */
      impact: { balance: { before: number; after: number } }
      noted?: boolean
    }
  | {
      id: string
      kind: 'arrangement_paid'
      status: ProposalStatus
      arrangementId: string
      title: string
      month: IsoDate
      noted?: boolean
    }

const AddSpending = z.object({
  amount: z.number().finite().positive().max(100_000),
  category_id: z.string().min(1).max(64),
  note: z.string().max(200).optional(),
  date: z.string().optional(),
})
const SetBudget = z.object({ category_id: z.string().min(1).max(64), new_limit: z.number().finite().min(0).max(1_000_000) })
const Afford = z.object({ amount: z.number().finite().positive().max(1_000_000), category_id: z.string().min(1).max(64) })
const PlanAhead = z.object({ start_balance: z.number().finite().min(-1_000_000).max(10_000_000).optional() })
const OWNER_WORDS = { mine: 'Hers', joint: 'Joint (not counted as hers)', former_partner: 'Her former partner’s (for reference only)' } as const
const SUPPORT_WORDS = { received: 'Received', late: 'Late', partial: 'Partial', missed: 'Missed', unmarked: 'Not recorded', due: 'Not due yet' } as const
const ACCOUNT_WORDS: Record<string, string> = { checking: 'Everyday account', savings: 'Savings', retirement: 'Retirement or pension', investment: 'Investment', property: 'Property', other: 'Other' }
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
const RecordSupport = z.object({
  amount_arrived: z.number().finite().min(0).max(1_000_000).optional(),
  received_on: day.optional(),
  month: z.string().regex(/^\d{4}-\d{2}$/).optional(),
  support_id: z.string().min(1).max(64).optional(),
})
const AddToGoal = z.object({ goal_id: z.string().min(1).max(64), amount: z.number().finite().positive().max(1_000_000), date: day.optional() })
const AddChildCost = z.object({
  kind: z.enum(['cost', 'payment']),
  what: z.string().max(60).optional(),
  amount: z.number().finite().positive().max(100_000),
  paid_by: z.enum(['her', 'former_partner']),
  her_share_pct: z.number().finite().min(0).max(100).optional(),
  date: day.optional(),
})
const MarkPaid = z.object({ arrangement_id: z.string().min(1).max(64) })
const Recent = z.object({ limit: z.number().int().min(1).max(30).optional() })

export class ToolInputError extends Error {}

export interface ToolOutcome {
  /** What the model sees. */
  result: unknown
  proposal?: Proposal
}

/** Runs one tool. Throws ToolInputError for input the model should fix. */
export function runTool(name: string, input: unknown, d: HouseholdData, today: IsoDate, newId: () => string): ToolOutcome {
  const h = toHousehold(d)
  const catName = (id: string) => d.categories.find((c) => c.id === id)?.name ?? 'Unknown'
  const parse = <S extends z.ZodType>(schema: S, v: unknown): z.infer<S> => {
    const r = schema.safeParse(v ?? {})
    if (!r.success) throw new ToolInputError(`Invalid input: ${r.error.issues.map((i) => `${i.path.join('.') || 'input'} ${i.message}`).join('; ')}`)
    return r.data
  }

  switch (name) {
    case 'get_money_overview': {
      const s = monthSpending(h, today)
      const pos = position(h)
      const ef = emergencyFund(h)
      return {
        result: {
          today,
          days_left_in_month: daysLeftInMonth(today),
          income: s.plan.income,
          essentials: s.plan.essentials,
          savings_per_month: s.plan.savings,
          flexible_allowance: s.plan.flexibleAllowance,
          flexible_spent_this_month: s.flexibleSpent,
          left_to_spend_this_month: s.leftThisMonth,
          weekly_flexible_budget: s.weekly,
          week_started: s.weekStart,
          left_this_week: s.leftThisWeek,
          monthly_shortfall: s.plan.shortfall,
          net_position_hers: pos.net,
          her_assets: pos.assets,
          her_debts: pos.debts,
          joint_assets_not_counted: pos.jointAssets,
          joint_debts_not_counted: pos.jointDebts,
          emergency_fund: { target: ef.target, her_own_target: ef.customTarget, current: ef.current, monthly: ef.monthly, months_to_target: ef.monthsToTarget },
          support_payments: d.income
            .filter((i) => i.is_support)
            .map((i) => ({
              name: i.name,
              amount: i.amount,
              usual_day: i.pay_day,
              status: supportState(i.pay_day, today, d.receipts.some((r) => r.income_source_id === i.id && r.month === d.month && r.status !== 'missed')),
              // From the months she has recorded; unrecorded months are not counted.
              unpaid_to_date: (() => {
                const src = toSupportSources(d).find((x) => x.id === i.id)
                return src ? supportSummary(src, toSupportRecords(d), today).arrears : 0
              })(),
            })),
          your_path: (() => {
            const { journey: j, words } = pathFor(d, today)
            const steps = j.stage === 'steady' ? j.steady : j.growing
            return {
              stage: j.stage === 'steady' ? 'Part 1, Cover the basics' : 'Part 2, Save for what’s next',
              steps_done: `${steps.filter((x) => x.done).length} of ${steps.length}`,
              done: steps.filter((x) => x.done).map((x) => words(x).title),
              next_step: j.next ? { title: words(j.next).title, detail: words(j.next).detail } : null,
            }
          })(),
          arrangements_without_payment_this_month: arrangementChecks(h, toArrangements(d), toArrangementPayments(d), today)
            .filter((c) => c.state === 'missing')
            .map((c) => ({ arrangement: d.arrangements.find((a) => a.id === c.id)?.title, bill_or_debt: c.linkedName, amount: c.amount })),
        },
      }
    }
    case 'list_budgets': {
      const s = monthSpending(h, today)
      return {
        result: d.categories.map((c) => {
          const cs = s.categories.find((x) => x.categoryId === c.id)
          return {
            id: c.id,
            name: c.name,
            bucket: c.bucket,
            monthly_limit: c.monthly_limit,
            spent: cs?.spent ?? 0,
            left: cs?.left ?? c.monthly_limit,
            owner: c.owner,
            ...(c.bucket === 'fixed' ? { due_day: c.due_day } : {}),
            ...(c.system_key === 'debt_minimums' ? { note: 'Set automatically from her debts; cannot be changed here.' } : {}),
          }
        }),
      }
    }
    case 'list_recent_spending': {
      const { limit = 10 } = parse(Recent, input)
      return {
        result: d.transactions.slice(0, limit).map((t) => ({
          date: t.spent_on,
          amount: t.amount,
          category: catName(t.category_id),
          note: t.note,
          from_bank: t.source === 'csv' || t.source === 'bank',
        })),
      }
    }
    case 'list_bills':
      return { result: upcoming(h, today, 35).map((b) => ({ kind: b.kind, name: b.name, amount: b.amount, date: b.date, days_away: b.daysAway, owner: b.owner })) }
    case 'list_arrangements': {
      const checks = arrangementChecks(h, toArrangements(d), toArrangementPayments(d), today)
      const THIS_MONTH = { not_started: 'Starts later', paid: 'Payment shows', due: 'Not due yet', missing: 'No payment shows' } as const
      return {
        result: d.arrangements.map((a) => {
          const c = checks.find((x) => x.id === a.id)
          return {
            id: a.id,
            what: a.title,
            who_pays: a.payer === 'me' ? 'She pays' : a.payer === 'former_partner' ? 'Her former partner pays' : `Split: her share is ${a.her_share_pct}%`,
            linked_to: c?.linkedName ?? null,
            monthly_amount: c?.amount ?? null,
            her_part: c?.herPart ?? null,
            due_date: c?.dueDate ?? null,
            since: a.start_date,
            note: a.notes,
            this_month: c && c.state !== 'none' ? THIS_MONTH[c.state] : null,
          }
        }),
      }
    }
    case 'check_afford': {
      const a = parse(Afford, input)
      const cat = d.categories.find((c) => c.id === a.category_id)
      if (!cat || cat.bucket === 'fixed') throw new ToolInputError('Unknown category_id, or it is a fixed bill. Use a variable or flexible id from list_budgets.')
      const r = affordCheck(h, today, a.amount, cat.id)
      const v = verdictText(r, cat.name, cat.monthly_limit, cat.bucket === 'variable')
      return {
        result: {
          answer: v.title,
          in_words: v.body,
          amount: r.amount,
          what_for: cat.name,
          left_this_week: r.week,
          left_this_month: r.month,
          left_in_this_part_of_plan: r.category,
          from_savings: r.fromSavings,
          safety_cushion_later_by_weeks: r.emergencyDelayWeeks,
          days_left_in_month: r.daysLeftInMonth,
        },
      }
    }
    case 'list_accounts_and_debts': {
      const pos = position(h)
      return {
        result: {
          accounts: d.accounts.map((a) => ({ name: a.name, kind: ACCOUNT_WORDS[a.account_type] ?? a.account_type, whose: OWNER_WORDS[a.owner], balance: a.balance, at: a.institution, counts_toward_safety_cushion: a.owner === 'mine' && a.account_type === 'savings' })),
          debts: d.debts.map((x) => ({ name: x.name, whose: OWNER_WORDS[x.owner], owed: x.balance, lender: x.lender, interest_rate_pct: x.interest_rate, least_to_pay_each_month: x.minimum_payment })),
          hers: { owns: pos.assets, owes: pos.debts, owns_minus_owes: pos.net },
          joint_not_counted: { owns: pos.jointAssets, owes: pos.jointDebts },
        },
      }
    }
    case 'get_support_history': {
      const records = toSupportRecords(d)
      return {
        result: toSupportSources(d).map((src) => {
          const s = supportSummary(src, records, today)
          return {
            id: src.id,
            name: src.name,
            expected_each_month: src.amount,
            usual_day: src.payDay,
            months: s.entries.map((e) => ({ month: e.month.slice(0, 7), due: e.dueDate, expected: e.expected, arrived: e.received, arrived_on: e.receivedOn, status: SUPPORT_WORDS[e.status] })),
            unpaid_to_date: s.arrears,
            months_not_recorded: s.unmarked,
          }
        }),
      }
    }
    case 'get_child_costs': {
      const l = childCostLedger(toChildCosts(d))
      return {
        result: {
          items: l.entries.map((e) => ({
            date: e.item.date,
            what: e.item.kind === 'repayment' ? `Payment between you${e.item.name ? `: ${e.item.name}` : ''}` : e.item.name,
            amount: e.item.amount,
            paid_by: e.item.paidBy === 'me' ? 'Her' : 'Her former partner',
            her_share_pct: e.item.kind === 'repayment' ? null : e.item.herSharePct,
            settled: e.item.settled,
            changes_balance_by: e.change,
            balance_after: e.running,
          })),
          former_partner_owes_her: l.owedToHer,
          she_owes_former_partner: l.sheOwes,
        },
      }
    }
    case 'get_plan_ahead': {
      const a = parse(PlanAhead, input)
      const start = a.start_balance ?? spendableBalance(h.accounts)
      const la = lookAhead(h, today, start)
      return {
        result: {
          starting_from: la.startBalance,
          starting_from_is: a.start_balance === undefined ? 'Her own everyday accounts on What’s mine' : 'The amount she gave',
          first_day_money_could_run_out: la.firstShortDate,
          lowest_point: la.lowest,
          weeks: la.weeks.map((w) => ({ from: w.start, to: w.end, money_in: w.moneyIn, bills: w.bills, everyday_spending: w.everyday, saving: w.saving, balance_at_end: w.endBalance, tight: w.tight })),
        },
      }
    }
    case 'list_goals': {
      const g = goalsSummary(d, today)
      return {
        result: {
          weeks_in_a_row_adding_to_goals: g.streak.weeks,
          added_something_this_week: g.streak.thisWeek,
          typical_sunday_leftover: g.weeklyLeftover,
          goals: g.goals.map((v) => ({
            id: v.id,
            title: v.title,
            for: kindInfo(v.kind).label,
            ...(v.isCushion ? { safety_cushion: true, months_of_bills_covered: v.monthsCovered } : {}),
            target: v.outlook.target,
            saved: v.outlook.current,
            plan: v.cadence === 'week' ? { per_week: monthlyToWeekly(v.monthly) } : { per_month: v.monthly },
            adds_sunday_leftovers: v.sundayLeftovers,
            ready_by: v.outlook.readyBy,
            milestones: v.outlook.milestones.map((m) => ({ name: MILESTONE_LABEL[m.key], amount: m.amount, reached: m.reached })),
            next_milestone: v.outlook.next ? { name: MILESTONE_LABEL[v.outlook.next.key], amount: v.outlook.next.amount, expected_by: v.outlook.nextBy } : null,
            weeks_in_a_row: v.streak.weeks,
            ideas_to_get_there_sooner: v.ideas.map((i) => ({ idea: i.key === 'leftovers' ? 'Add Sunday leftovers' : 'Add $10 more a month', ready_by: i.readyBy, months_sooner: i.monthsSooner })),
          })),
        },
      }
    }
    case 'list_bank_inbox':
      return {
        result: d.bankItems
          .filter((i) => i.status === 'review')
          .map((i) => ({
            date: i.posted_on,
            description: i.description,
            amount: i.amount,
            money_in: i.amount < 0,
            suggested_category: i.suggested_category_id ? catName(i.suggested_category_id) : null,
            suggested_skip: i.suggest_skip,
            reason: i.reason,
          })),
      }
    case 'get_big_sum_plan':
      return {
        result: d.bigSums.map((row) => {
          const v = bigSumView(d, row)
          const step = (x: BigSumStep) => ({ step: stepTitle(x, v.sum.extraMonths), amount: x.amount, done: x.done, ...(x.kind === 'debt' ? { interest_rate: x.interestRate ?? null, pays_it_off: x.done ? undefined : x.clears, frees_each_month: x.freesMonthly } : {}) })
          return {
            what: KIND_LABEL[v.sum.kind],
            amount: v.sum.amount,
            received_on: v.sum.receivedOn,
            kept_in: v.account?.name ?? null,
            pause_steps: PAUSE_STEPS.map((p) => ({ step: p.title, done: v.ticked.has(p.key) })),
            ...(v.retirement
              ? { note: 'Retirement money: no money steps. Leave it where it is and talk to an adviser before moving it, as taking it out can cost tax.' }
              : {
                  make_it_steady: v.plan.steady.map(step),
                  then_grow: v.plan.grow.map(step),
                  left_to_decide_with_a_professional: v.plan.toDecide,
                  next_step: v.plan.next ? stepTitle(v.plan.next, v.sum.extraMonths) : null,
                  joint_debts_not_planned: v.plan.jointDebts.map((j) => ({ name: j.name, balance: j.balance })),
                  low_rate_debts_ask_an_adviser: v.plan.lowRateDebts.map((j) => ({ name: j.name, balance: j.balance, interest_rate: j.interestRate })),
                }),
            talked_to_adviser: v.ticked.has(ADVISER_KEY),
          }
        }),
      }
    case 'record_support_payment': {
      const a = parse(RecordSupport, input)
      const sources = toSupportSources(d)
      if (!sources.length) throw new ToolInputError('She has no support payment set up. Tell her to open More, then What’s mine, and add it under Money coming in.')
      const src = a.support_id ? sources.find((x) => x.id === a.support_id) : sources.length === 1 ? sources[0] : undefined
      if (!src) throw new ToolInputError(`Which support payment? Use support_id from get_support_history: ${sources.map((x) => `${x.id} (${x.name})`).join(', ')}.`)
      const month = a.month ? `${a.month}-01` : monthStart(today)
      if (month > monthStart(today)) throw new ToolInputError('That month hasn’t started yet.')
      if (month < monthStart(src.since)) throw new ToolInputError(`Her record for ${src.name} starts in ${src.since.slice(0, 7)}.`)
      const records = toSupportRecords(d)
      const existing = records.find((r) => r.incomeSourceId === src.id && monthStart(r.month) === month)
      const expected = roundMoney(existing?.expectedAmount ?? src.amount)
      const amount = roundMoney(a.amount_arrived ?? expected)
      const receivedOn = amount > 0 ? (a.received_on ?? today) : null
      if (receivedOn && receivedOn > today) throw new ToolInputError('received_on can’t be in the future.')
      const supportStatus = supportStatusFor(expected, amount, receivedOn, dueDateIn(month, src.payDay))
      const next = [...records.filter((r) => r !== existing), { incomeSourceId: src.id, month, status: supportStatus, receivedOn, amount, expectedAmount: expected }]
      const proposal: Proposal = {
        id: newId(),
        kind: 'record_support',
        status: 'pending',
        incomeSourceId: src.id,
        sourceName: src.name,
        month,
        supportStatus,
        expected,
        amount,
        receivedOn,
        replaces: existing?.status ?? null,
        impact: { unpaid: { before: supportSummary(src, records, today).arrears, after: supportSummary(src, next, today).arrears } },
      }
      return {
        proposal,
        result: { status: 'awaiting_her_confirmation', note: 'A card is now shown to her with Confirm and Cancel. Nothing has been saved.', proposal_id: proposal.id, will_be_recorded_as: SUPPORT_WORDS[supportStatus], unpaid_to_date_after: proposal.impact.unpaid.after },
      }
    }
    case 'add_to_goal': {
      const a = parse(AddToGoal, input)
      const g = goalsSummary(d, today).goals.find((x) => x.id === a.goal_id)
      if (!g) throw new ToolInputError('Unknown goal_id. Use an id from list_goals. If she has no safety cushion yet, tell her to open Goals and tap Safety cushion to set it up.')
      const date = a.date ?? today
      if (date > today || date < addDays(today, -366)) throw new ToolInputError('date must be within the last year and not in the future.')
      const amount = roundMoney(a.amount)
      const proposal: Proposal = {
        id: newId(),
        kind: 'add_to_goal',
        status: 'pending',
        goalId: g.id,
        goalTitle: g.title,
        isCushion: g.isCushion,
        amount,
        date,
        impact: { saved: { before: g.outlook.current, after: sumMoney([g.outlook.current, amount]) }, target: g.outlook.target },
      }
      return {
        proposal,
        result: { status: 'awaiting_her_confirmation', note: 'A card is now shown to her with Confirm and Cancel. Nothing has been saved, and Monelle never moves money: remind her to move it in her bank app if she hasn’t.', proposal_id: proposal.id },
      }
    }
    case 'add_child_cost': {
      const a = parse(AddChildCost, input)
      const date = a.date ?? today
      if (date > today) throw new ToolInputError('date can’t be in the future.')
      const what = (a.what ?? '').trim().slice(0, 60)
      if (a.kind === 'cost' && !what) throw new ToolInputError('Say what the cost was for, in "what".')
      const herSharePct = a.kind === 'cost' ? Math.round(a.her_share_pct ?? d.profile.child_cost_share_pct ?? 50) : 50
      const paidBy = a.paid_by === 'her' ? ('me' as const) : ('former_partner' as const)
      const amount = roundMoney(a.amount)
      const costs = toChildCosts(d)
      const added = { id: 'new', date, name: what, amount, herSharePct, paidBy, settled: false, kind: a.kind === 'payment' ? ('repayment' as const) : ('cost' as const), note: null }
      const proposal: Proposal = {
        id: newId(),
        kind: 'add_child_cost',
        status: 'pending',
        costKind: a.kind,
        what,
        amount,
        paidBy,
        herSharePct,
        date,
        impact: { balance: { before: childCostLedger(costs).net, after: childCostLedger([...costs, added]).net } },
      }
      return {
        proposal,
        result: { status: 'awaiting_her_confirmation', note: 'A card is now shown to her with Confirm and Cancel. Nothing has been saved. Balance: positive means her former partner owes her.', proposal_id: proposal.id, balance_after: proposal.impact.balance.after },
      }
    }
    case 'mark_arrangement_paid': {
      const a = parse(MarkPaid, input)
      const arr = d.arrangements.find((x) => x.id === a.arrangement_id)
      if (!arr) throw new ToolInputError('Unknown arrangement_id. Use an id from list_arrangements.')
      if (arr.payer !== 'former_partner') throw new ToolInputError('Only things her former partner agreed to pay can be marked paid.')
      const month = monthStart(today)
      if (d.arrangementPayments.some((x) => x.arrangement_id === arr.id && x.month === month)) throw new ToolInputError('It is already marked paid this month.')
      const proposal: Proposal = { id: newId(), kind: 'arrangement_paid', status: 'pending', arrangementId: arr.id, title: arr.title, month }
      return { proposal, result: { status: 'awaiting_her_confirmation', note: 'A card is now shown to her with Confirm and Cancel. Nothing has been saved.', proposal_id: proposal.id } }
    }
    case 'add_spending': {
      const a = parse(AddSpending, input)
      const cat = d.categories.find((c) => c.id === a.category_id)
      if (!cat || cat.bucket === 'fixed') throw new ToolInputError('Unknown category_id, or it is a fixed bill. Use a variable or flexible id from list_budgets.')
      const amount = roundMoney(a.amount)
      const first = monthStart(today)
      const date = a.date && /^\d{4}-\d{2}-\d{2}$/.test(a.date) && a.date >= first && a.date <= today ? a.date : today
      const check = affordCheck(h, today, amount, cat.id)
      const proposal: Proposal = {
        id: newId(),
        kind: 'add_spending',
        status: 'pending',
        amount,
        categoryId: cat.id,
        categoryName: cat.name,
        date,
        note: (a.note ?? '').trim().slice(0, 80),
        impact: { categoryLeft: check.category, monthLeft: check.month },
      }
      return { proposal, result: { status: 'awaiting_her_confirmation', note: 'A card is now shown to her with Confirm and Cancel. Nothing has been saved.', proposal_id: proposal.id } }
    }
    case 'set_budget': {
      const a = parse(SetBudget, input)
      const cat = d.categories.find((c) => c.id === a.category_id)
      if (!cat) throw new ToolInputError('Unknown category_id. Use list_budgets.')
      if (cat.system_key === 'debt_minimums') throw new ToolInputError('This bill is set automatically from her debts. She can change debt minimums on What’s mine.')
      const to = roundMoney(a.new_limit)
      const before = plan(h).flexibleAllowance
      const after = plan({ ...h, categories: h.categories.map((c) => (c.id === cat.id ? { ...c, monthlyLimit: to } : c)) }).flexibleAllowance
      const proposal: Proposal = {
        id: newId(),
        kind: 'set_budget',
        status: 'pending',
        categoryId: cat.id,
        categoryName: cat.name,
        from: cat.monthly_limit,
        to,
        impact: { allowance: { before, after } },
      }
      return { proposal, result: { status: 'awaiting_her_confirmation', note: 'A card is now shown to her with Confirm and Cancel. Nothing has changed.', proposal_id: proposal.id } }
    }
    default:
      throw new ToolInputError(`Unknown tool ${name}`)
  }
}

/** What the app tells Monelle after she taps Confirm or Cancel (sent with her next message). */
export function outcomeNote(p: Proposal): string | null {
  const money = (n: number) => `$${n.toLocaleString('en-US', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`
  const what = (): string => {
    switch (p.kind) {
      case 'add_spending':
        return `${money(p.amount)} added to ${p.categoryName} on ${p.date}`
      case 'set_budget':
        return `${p.categoryName} changed from ${money(p.from)} to ${money(p.to)} a month`
      case 'record_support':
        return `${p.sourceName} for ${p.month.slice(0, 7)} recorded as ${SUPPORT_WORDS[p.supportStatus].toLowerCase()} (${money(p.amount)} arrived)`
      case 'add_to_goal':
        return `${money(p.amount)} recorded toward ${p.goalTitle}`
      case 'add_child_cost':
        return p.costKind === 'cost' ? `shared child cost "${p.what}" of ${money(p.amount)} added` : `payment between them of ${money(p.amount)} recorded`
      case 'arrangement_paid':
        return `${p.title} marked paid for ${p.month.slice(0, 7)}`
    }
  }
  if (p.status === 'confirmed') return `(She tapped Confirm: ${what()}.)`
  if (p.status === 'cancelled') return `(She tapped Cancel on the card for ${what()}; nothing changed.)`
  if (p.status === 'failed') return '(The change on the last card could not be saved; nothing changed.)'
  return null
}
